use serde_json::Value;
use std::path::Path;

use super::{erro_rota, id_opaco, sessao_valida, workspace_valido, RotaPermitida, CORPO_MAX_MENSAGEM, CORPO_MAX_PROMPT, CORPO_MAX_SESSAO, CORPO_MAX_SIMPLES};

/* O rascunho do lateral aceita 100.000 caracteres UTF-16 (até ~300 KiB em
   UTF-8) e o prefixo do contrato pode voltar colado quando o canal de
   instruções falha (dois arquivos de até 64 KiB). 512 KiB cobrem essa soma
   com folga sem transformar o corpo em stream ilimitado. */
const TEXTO_MAX_PROMPT: usize = 512 * 1024;
/* Tetos binários do envio fiel (`attachments.bend`): 8 MiB por imagem já
   reduzida (`maxSendBytes`) e 28 MiB somando as imagens do prompt
   (`maxTotalBytes`). */
const ANEXO_MAX_BYTES: usize = 8 * 1024 * 1024;
const ANEXOS_TOTAL_MAX_BYTES: usize = 28 * 1024 * 1024;

fn parse_corpo(corpo: Option<&str>, rota: RotaPermitida, original: &str) -> Result<Option<Value>, String> {
    let maximo = match rota {
        RotaPermitida::Prompt => CORPO_MAX_PROMPT,
        RotaPermitida::MensagemCriar => CORPO_MAX_MENSAGEM,
        RotaPermitida::SessaoCriar => CORPO_MAX_SESSAO,
        _ => CORPO_MAX_SIMPLES,
    };
    let Some(texto) = corpo else { return Ok(None) };
    if texto.len() > maximo {
        return Err(format!(
            "casca_tutor_http: recebido corpo de {} bytes em {original:?}; esperado no máximo {maximo} bytes para esta rota.",
            texto.len()
        ));
    }
    let valor: Value = serde_json::from_str(texto).map_err(|_| erro_rota(original, "corpo JSON objeto da rota"))?;
    if !valor.is_object() {
        return Err(erro_rota(original, "corpo JSON objeto da rota"));
    }
    Ok(Some(valor))
}

fn somente_chaves(objeto: &serde_json::Map<String, Value>, chaves: &[&str]) -> bool {
    objeto.keys().all(|chave| chaves.contains(&chave.as_str()))
}

fn texto_campo<'a>(objeto: &'a serde_json::Map<String, Value>, chave: &str, maximo: usize) -> Option<&'a str> {
    objeto.get(chave)?.as_str().filter(|texto| texto.len() <= maximo && !texto.bytes().any(|b| b.is_ascii_control() && !matches!(b, b'\n' | b'\r' | b'\t')))
}

fn modelo_referencia_valido(valor: &Value) -> bool {
    let Some(objeto) = valor.as_object() else { return false };
    somente_chaves(objeto, &["id", "providerID", "variant"])
        && texto_campo(objeto, "id", 200).is_some_and(|v| !v.is_empty())
        && texto_campo(objeto, "providerID", 100).is_some_and(|v| !v.is_empty())
        && objeto.get("variant").is_none_or(|v| v.as_str().is_some_and(|texto| !texto.is_empty() && texto.len() <= 24))
}

fn validar_location_body(objeto: &serde_json::Map<String, Value>, runtime: &Path) -> Result<(), String> {
    let Some(location) = objeto.get("location") else { return Ok(()) };
    let Some(location) = location.as_object().filter(|loc| somente_chaves(loc, &["directory"])) else {
        return Err("casca_tutor_http: recebido corpo de sessão com `location` fora do formato; esperado `{directory: string}`.".to_string());
    };
    let diretorio = location.get("directory").and_then(Value::as_str).unwrap_or("");
    workspace_valido(runtime, diretorio, true).map(|_| ())
}

fn bytes_base64_decodificados(base64: &str) -> Option<usize> {
    if base64.is_empty()
        || base64.len() % 4 != 0
        || !base64.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'+' | b'/' | b'='))
    {
        return None;
    }
    let padding = if base64.ends_with("==") { 2 } else if base64.ends_with('=') { 1 } else { 0 };
    let len = base64.len() - padding;
    if base64[..len].contains('=') {
        return None;
    }
    let completos = len / 4 * 3;
    match len % 4 {
        0 => Some(completos),
        2 => Some(completos + 1),
        3 => Some(completos + 2),
        _ => None,
    }
}

fn bytes_do_anexo(objeto: &serde_json::Map<String, Value>) -> Option<usize> {
    if !somente_chaves(objeto, &["type", "mime", "uri"]) || objeto.get("type").and_then(Value::as_str) != Some("file") {
        return None;
    }
    let mime = objeto.get("mime").and_then(Value::as_str)?;
    if !matches!(mime, "image/png" | "image/jpeg" | "image/jpg" | "image/webp" | "image/gif") {
        return None;
    }
    let uri = objeto.get("uri").and_then(Value::as_str)?;
    let base64 = uri.strip_prefix(format!("data:{mime};base64,").as_str())?;
    bytes_base64_decodificados(base64).filter(|bytes| *bytes > 0 && *bytes <= ANEXO_MAX_BYTES)
}

fn validar_arquivos_prompt(valor: Option<&Value>) -> bool {
    let Some(valor) = valor else { return true };
    let Some(arquivos) = valor.as_array() else { return false };
    if arquivos.len() > 4 {
        return false;
    }
    let mut total = 0usize;
    for arquivo in arquivos {
        let Some(objeto) = arquivo.as_object() else { return false };
        let Some(bytes) = bytes_do_anexo(objeto) else { return false };
        total = total.saturating_add(bytes);
        if total > ANEXOS_TOTAL_MAX_BYTES {
            return false;
        }
    }
    true
}

pub(super) fn validar_corpo(rota: RotaPermitida, corpo: Option<&str>, original: &str, runtime: &Path) -> Result<(), String> {
    let valor = parse_corpo(corpo, rota, original)?;
    let objeto = valor.as_ref().and_then(Value::as_object);
    match rota {
        RotaPermitida::SessaoCriar => {
            let Some(objeto) = objeto else { return Err(erro_rota(original, "corpo objeto de criação/retomada de sessão")) };
            if !somente_chaves(objeto, &["id", "title", "location", "model"]) {
                return Err(erro_rota(original, "corpo de sessão só com `id`, `title`, `location` e `model`"));
            }
            if objeto.get("id").is_some_and(|v| v.as_str().is_none_or(|id| !sessao_valida(id))) {
                return Err(erro_rota(original, "`id` de sessão no formato `ses[A-Za-z0-9_-]{1,80}`"));
            }
            if objeto.get("title").is_some_and(|v| v.as_str().is_none_or(|titulo| titulo.len() > 200)) {
                return Err(erro_rota(original, "`title` texto de até 200 bytes"));
            }
            if objeto.get("model").is_some_and(|modelo| !modelo_referencia_valido(modelo)) {
                return Err(erro_rota(original, "`model` com `providerID`, `id` e `variant` opcional"));
            }
            validar_location_body(objeto, runtime)
        }
        RotaPermitida::SessaoModelo => {
            let valido = objeto.is_some_and(|obj| somente_chaves(obj, &["model"])
                && obj.get("model").is_some_and(modelo_referencia_valido));
            if valido { Ok(()) } else { Err(erro_rota(original, "corpo `{model:{providerID,id,variant?}}`")) }
        }
        RotaPermitida::MensagemCriar => {
            let valido = objeto.is_some_and(|obj| somente_chaves(obj, &["parts"])
                && obj.get("parts").and_then(Value::as_array).is_some_and(|partes| partes.len() <= 20
                    && partes.iter().all(|parte| parte.as_object().is_some_and(|item| somente_chaves(item, &["type", "text"])
                        && item.get("type").and_then(Value::as_str) == Some("text")
                        && item.get("text").and_then(Value::as_str).is_some_and(|texto| texto.len() <= 80_000)))));
            if valido { Ok(()) } else { Err(erro_rota(original, "corpo `{parts:[{type:'text',text}]}` com até 20 partes")) }
        }
        RotaPermitida::Prompt => {
            let Some(objeto) = objeto else { return Err(erro_rota(original, "corpo objeto de prompt")) };
            let valido = somente_chaves(objeto, &["id", "text", "resume", "files", "delivery", "model", "variant"])
                && texto_campo(objeto, "text", TEXTO_MAX_PROMPT).is_some()
                && objeto.get("id").is_none_or(|v| v.as_str().is_some_and(|id| !id.is_empty() && id.len() <= 100))
                && objeto.get("resume").is_none_or(|v| v.is_boolean())
                && objeto.get("delivery").is_none_or(|v| v.as_str() == Some("steer"))
                && objeto.get("model").is_none_or(|v| v.as_str().is_some_and(|modelo| !modelo.is_empty() && modelo.len() <= 400))
                && objeto.get("variant").is_none_or(|v| v.as_str().is_some_and(|variant| !variant.is_empty() && variant.len() <= 24))
                && validar_arquivos_prompt(objeto.get("files"));
            if valido { Ok(()) } else { Err(erro_rota(original, "corpo de prompt com `text`, anexos de imagem legítimos e campos opcionais conhecidos")) }
        }
        RotaPermitida::Compactar => {
            let valido = objeto.is_some_and(|obj| somente_chaves(obj, &["id", "delivery"])
                && obj.get("id").is_none_or(|v| v.as_str().is_some_and(|id| !id.is_empty() && id.len() <= 100))
                && obj.get("delivery").is_none_or(|v| v.as_str() == Some("steer")));
            if valido { Ok(()) } else { Err(erro_rota(original, "corpo de compactação só com `id` e `delivery:'steer'`")) }
        }
        RotaPermitida::Interromper => {
            if objeto.is_some_and(|obj| obj.is_empty()) { Ok(()) } else { Err(erro_rota(original, "corpo de interrupt `{}`")) }
        }
        RotaPermitida::PermissaoResponder => {
            let valido = objeto.is_some_and(|obj| {
                (obj.len() == 1 && obj.get("decision").and_then(Value::as_str).is_some_and(|v| matches!(v, "reject" | "once")))
                    || (obj.len() == 1 && obj.get("reply").and_then(Value::as_str).is_some_and(|v| matches!(v, "reject" | "allow")))
            });
            if valido { Ok(()) } else { Err(erro_rota(original, "corpo `{decision:'reject'|'once'}` ou `{reply:'reject'|'allow'}`")) }
        }
        RotaPermitida::RevertStage => {
            let valido = objeto.is_some_and(|obj| obj.len() == 1
                && obj.get("messageID").and_then(Value::as_str).is_some_and(|id| !id.is_empty() && id.len() <= 100));
            if valido { Ok(()) } else { Err(erro_rota(original, "corpo `{messageID:string}`")) }
        }
        RotaPermitida::IntegracaoKey => {
            let valido = objeto.is_some_and(|obj| obj.len() == 1
                && obj.get("key").and_then(Value::as_str).is_some_and(|key| !key.is_empty() && key.len() <= 400));
            if valido { Ok(()) } else { Err(erro_rota(original, "corpo `{key:string}` de até 400 bytes")) }
        }
        RotaPermitida::OAuthIniciar => {
            let valido = objeto.is_some_and(|obj| obj.len() == 1
                && obj.get("methodID").and_then(Value::as_str).is_some_and(|id| id_opaco(id, 100)));
            if valido { Ok(()) } else { Err(erro_rota(original, "corpo `{methodID:string}`")) }
        }
        RotaPermitida::OAuthConcluir => {
            let valido = objeto.is_some_and(|obj| obj.len() == 1
                && obj.get("code").and_then(Value::as_str).is_some_and(|code| !code.is_empty() && code.len() <= 4000));
            if valido { Ok(()) } else { Err(erro_rota(original, "corpo `{code:string}` de até 4000 bytes")) }
        }
        RotaPermitida::InstrucaoGravar => {
            let valido = objeto.is_some_and(|obj| obj.len() == 1 && match obj.get("value") {
                Some(Value::String(texto)) => texto.len() <= 7000,
                Some(Value::Object(item)) => item.len() == 1 && item.get("text").and_then(Value::as_str).is_some_and(|texto| texto.len() <= 7000),
                _ => false,
            });
            if valido { Ok(()) } else { Err(erro_rota(original, "corpo `{value:string}` ou `{value:{text:string}}` de até 7000 bytes")) }
        }
        _ => {
            if corpo.is_none() { Ok(()) } else { Err(erro_rota(original, "rota sem corpo")) }
        }
    }
}
