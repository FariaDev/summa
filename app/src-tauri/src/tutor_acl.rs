//! Allowlist estrita do transporte loopback do tutor (T1/Duet-4 opção 1).
//!
//! O renderer ainda usa `casca_tutor_http` como transporte temporário, mas
//! método, rota, query, corpo e prazo passam por esta tabela antes de qualquer
//! byte sair ao OpenCode. O registro MCP mutável fica fora da tabela de
//! propósito: ele é comando host (`casca_mesa_mcp_registrar`).

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::time::Duration;

mod corpos;

/// Maior uso legítimo medido nos shims (`POST /prompt`, retry e tinta): 120 s.
pub(crate) const PRAZO_MAXIMO_HTTP: Duration = Duration::from_secs(120);
pub(crate) const PRAZO_PADRAO_HTTP: Duration = Duration::from_secs(30);

/* O orçamento fiel de envio (`attachments.bend`) é de 28 MiB crus no total
   (`maxTotalBytes`; cada imagem reduzida ainda respeita `maxSendBytes`). Em
   base64 isso vira pouco mais de 37 MiB; 40 MiB cobrem JSON/texto sem abrir
   corpo ilimitado. Rotas simples ficam em tetos bem menores. */
const CORPO_MAX_PROMPT: usize = 40 * 1024 * 1024;
const CORPO_MAX_MENSAGEM: usize = 1024 * 1024;
const CORPO_MAX_SESSAO: usize = 8 * 1024;
const CORPO_MAX_SIMPLES: usize = 16 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum RotaPermitida {
    Modelos,
    ModeloDefault,
    Comandos,
    SessaoCriar,
    SessaoLer,
    SessaoApagar,
    SessaoModelo,
    MensagensLer,
    MensagemCriar,
    Prompt,
    Compactar,
    Interromper,
    PermissaoResponder,
    RevertStage,
    RevertApagar,
    Integracoes,
    IntegracaoKey,
    OAuthIniciar,
    OAuthLer,
    OAuthCancelar,
    OAuthConcluir,
    InstrucoesLer,
    InstrucaoGravar,
    InstrucaoApagar,
    McpLer,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct ParametroConsulta {
    chave: String,
    valor: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct RotaAnalisada {
    segmentos: Vec<String>,
    consulta: Vec<ParametroConsulta>,
}

fn erro_rota(rota: &str, esperado: &str) -> String {
    format!("casca_tutor_http: recebido rota {rota:?}; esperado {esperado}.")
}

fn hex_valor(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        b'A'..=b'F' => Some(byte - b'A' + 10),
        _ => None,
    }
}

fn decodificar_percentual(texto: &str, rota: &str) -> Result<String, String> {
    let bytes = texto.as_bytes();
    let mut saida = Vec::with_capacity(bytes.len());
    let mut at = 0usize;
    while at < bytes.len() {
        if bytes[at] != b'%' {
            saida.push(bytes[at]);
            at += 1;
            continue;
        }
        if at + 2 >= bytes.len() {
            return Err(erro_rota(rota, "percent-encoding completo `%XX`"));
        }
        let Some(alto) = hex_valor(bytes[at + 1]) else {
            return Err(erro_rota(rota, "percent-encoding completo `%XX`"));
        };
        let Some(baixo) = hex_valor(bytes[at + 2]) else {
            return Err(erro_rota(rota, "percent-encoding completo `%XX`"));
        };
        saida.push((alto << 4) | baixo);
        at += 3;
    }
    String::from_utf8(saida).map_err(|_| erro_rota(rota, "percent-encoding UTF-8"))
}

/// Analisa caminho e query sem normalização ambígua: o path aceito é o path
/// literal da rota legítima. `%` não é válido em segmentos porque todos os ids
/// permitidos são ASCII seguros e `encodeURIComponent` os deixa intactos.
pub(crate) fn analisar_rota(rota: &str) -> Result<RotaAnalisada, String> {
    if rota.is_empty() || rota.len() > 4096 || !rota.starts_with('/') {
        return Err(erro_rota(rota, "caminho `/api/...` de até 4096 bytes"));
    }
    if rota.contains("://") || rota.contains('#') || rota.contains('\\') || rota.contains('@')
        || rota.bytes().any(|b| b.is_ascii_control() || b.is_ascii_whitespace() || !b.is_ascii())
    {
        return Err(erro_rota(rota, "caminho relativo ASCII sem scheme/host/userinfo, fragmento, barra invertida ou controles"));
    }
    let partes: Vec<&str> = rota.splitn(2, '?').collect();
    let caminho = partes[0];
    let consulta_bruta = partes.get(1).copied();
    if consulta_bruta.is_some_and(|q| q.contains('?')) {
        return Err(erro_rota(rota, "no máximo um separador `?`"));
    }
    if caminho.contains('%') {
        return Err(erro_rota(rota, "path literal, sem percent-encoding"));
    }
    let segmentos: Vec<String> = caminho.split('/').skip(1).map(str::to_string).collect();
    if segmentos.iter().any(|s| s.is_empty() || s.contains("..")) {
        return Err(erro_rota(rota, "segmentos não vazios, sem `//` e sem `..`"));
    }
    let mut consulta = Vec::new();
    let mut chaves = BTreeSet::new();
    if let Some(bruta) = consulta_bruta {
        if bruta.is_empty() {
            return Err(erro_rota(rota, "query ausente após `?` ou query nomeada completa"));
        }
        for par in bruta.split('&') {
            let Some((chave, valor)) = par.split_once('=') else {
                return Err(erro_rota(rota, "parâmetros de query `chave=valor`"));
            };
            if chave.is_empty() || valor.is_empty() || chave.contains('%') || !chaves.insert(chave.to_string()) {
                return Err(erro_rota(rota, "chaves de query literais, não vazias e sem duplicata"));
            }
            let valor = decodificar_percentual(valor, rota)?;
            if valor.bytes().any(|b| b.is_ascii_control()) {
                return Err(erro_rota(rota, "valores de query sem caracteres de controle"));
            }
            consulta.push(ParametroConsulta { chave: chave.to_string(), valor });
        }
    }
    Ok(RotaAnalisada { segmentos, consulta })
}

fn mesmo(seg: &str, esperado: &str) -> bool {
    seg == esperado
}

fn sessao_valida(seg: &str) -> bool {
    seg.starts_with("ses")
        && seg.len() > 3
        && seg.len() <= 83
        && seg[3..].bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
}

fn id_opaco(seg: &str, maximo: usize) -> bool {
    !seg.is_empty()
        && seg.len() <= maximo
        && seg.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-' | b'.'))
        && !seg.contains("..")
}

fn chave_instrucao(seg: &str) -> bool {
    if seg == "mesa" {
        return true;
    }
    let Some(numero) = seg.strip_prefix("mesa.") else { return false };
    !numero.is_empty()
        && numero.len() <= 3
        && numero.bytes().all(|b| b.is_ascii_digit())
        && numero.parse::<u16>().is_ok_and(|n| (1..=512).contains(&n))
        && numero.trim_start_matches('0') == numero
}

fn rota_e(segmentos: &[String], esperado: &[&str]) -> bool {
    segmentos.len() == esperado.len() && segmentos.iter().zip(esperado).all(|(a, b)| mesmo(a, b))
}

fn classificar_rota(metodo: &str, segmentos: &[String]) -> Option<RotaPermitida> {
    if metodo == "GET" && rota_e(segmentos, &["api", "model"]) { return Some(RotaPermitida::Modelos); }
    if metodo == "GET" && rota_e(segmentos, &["api", "model", "default"]) { return Some(RotaPermitida::ModeloDefault); }
    if metodo == "GET" && rota_e(segmentos, &["api", "command"]) { return Some(RotaPermitida::Comandos); }
    if metodo == "GET" && rota_e(segmentos, &["api", "integration"]) { return Some(RotaPermitida::Integracoes); }
    if metodo == "GET" && rota_e(segmentos, &["api", "mcp"]) { return Some(RotaPermitida::McpLer); }
    if metodo == "POST" && rota_e(segmentos, &["api", "session"]) { return Some(RotaPermitida::SessaoCriar); }

    if segmentos.len() >= 3 && mesmo(&segmentos[0], "api") && mesmo(&segmentos[1], "session") && sessao_valida(&segmentos[2]) {
        if segmentos.len() == 3 {
            if metodo == "GET" { return Some(RotaPermitida::SessaoLer); }
            if metodo == "DELETE" { return Some(RotaPermitida::SessaoApagar); }
        }
        if segmentos.len() == 4 {
            let acao = segmentos[3].as_str();
            if metodo == "POST" && acao == "model" { return Some(RotaPermitida::SessaoModelo); }
            if metodo == "GET" && acao == "message" { return Some(RotaPermitida::MensagensLer); }
            if metodo == "POST" && acao == "message" { return Some(RotaPermitida::MensagemCriar); }
            if metodo == "POST" && acao == "prompt" { return Some(RotaPermitida::Prompt); }
            if metodo == "POST" && acao == "compact" { return Some(RotaPermitida::Compactar); }
            if metodo == "POST" && acao == "interrupt" { return Some(RotaPermitida::Interromper); }
            if metodo == "DELETE" && acao == "revert" { return Some(RotaPermitida::RevertApagar); }
        }
        if metodo == "POST" && segmentos.len() == 5 && mesmo(&segmentos[3], "revert") && mesmo(&segmentos[4], "stage") {
            return Some(RotaPermitida::RevertStage);
        }
        if metodo == "POST" && segmentos.len() == 6 && mesmo(&segmentos[3], "permission")
            && id_opaco(&segmentos[4], 200) && mesmo(&segmentos[5], "reply")
        {
            return Some(RotaPermitida::PermissaoResponder);
        }
    }

    if segmentos.len() >= 2 && mesmo(&segmentos[0], "api") && mesmo(&segmentos[1], "integration") {
        if segmentos.len() == 5 && id_opaco(&segmentos[2], 100) && mesmo(&segmentos[3], "connect") {
            if metodo == "POST" && mesmo(&segmentos[4], "key") { return Some(RotaPermitida::IntegracaoKey); }
            if metodo == "POST" && mesmo(&segmentos[4], "oauth") { return Some(RotaPermitida::OAuthIniciar); }
        }
        if segmentos.len() == 6 && id_opaco(&segmentos[2], 100) && mesmo(&segmentos[3], "connect")
            && mesmo(&segmentos[4], "oauth") && id_opaco(&segmentos[5], 120)
        {
            if metodo == "GET" { return Some(RotaPermitida::OAuthLer); }
            if metodo == "DELETE" { return Some(RotaPermitida::OAuthCancelar); }
        }
        if metodo == "POST" && segmentos.len() == 7 && id_opaco(&segmentos[2], 100) && mesmo(&segmentos[3], "connect")
            && mesmo(&segmentos[4], "oauth") && id_opaco(&segmentos[5], 120) && mesmo(&segmentos[6], "complete")
        {
            return Some(RotaPermitida::OAuthConcluir);
        }
    }

    if segmentos.len() >= 6 && mesmo(&segmentos[0], "api") && mesmo(&segmentos[1], "experimental")
        && mesmo(&segmentos[2], "session") && sessao_valida(&segmentos[3])
        && mesmo(&segmentos[4], "instructions") && mesmo(&segmentos[5], "entries")
    {
        if metodo == "GET" && segmentos.len() == 6 { return Some(RotaPermitida::InstrucoesLer); }
        if segmentos.len() == 7 && chave_instrucao(&segmentos[6]) {
            if metodo == "PUT" { return Some(RotaPermitida::InstrucaoGravar); }
            if metodo == "DELETE" { return Some(RotaPermitida::InstrucaoApagar); }
        }
    }
    None
}

fn percentual_decodificado_para_mcp(rota: &str) -> String {
    let caminho = rota.split(['?', '#']).next().unwrap_or("").replace('\\', "/");
    let decodificado = decodificar_percentual(&caminho, rota).unwrap_or_else(|_| caminho.clone()).replace('\\', "/");
    let mut normal = String::new();
    let mut anterior_barra = false;
    for caractere in decodificado.chars() {
        let barra = caractere == '/';
        if barra && anterior_barra { continue; }
        anterior_barra = barra;
        normal.push(caractere.to_ascii_lowercase());
    }
    normal.trim_end_matches('/').to_string()
}

/// A rota mutável de MCP é proibida no transporte genérico mesmo com
/// percent-encoding, caixa diferente, `//` ou barra final. Rotas ambíguas
/// continuam fora da allowlist mesmo quando esta sonda não as reconhece.
pub(crate) fn rota_mcp_mutavel_proibida(metodo: &str, rota: &str) -> bool {
    if metodo != "PUT" && metodo != "DELETE" {
        return false;
    }
    let normal = percentual_decodificado_para_mcp(rota);
    normal == "/api/experimental/mcp" || normal.starts_with("/api/experimental/mcp/")
}

fn consulta_vazia(analisada: &RotaAnalisada, rota: &str) -> Result<(), String> {
    if analisada.consulta.is_empty() {
        Ok(())
    } else {
        Err(erro_rota(rota, "rota sem query"))
    }
}

fn workspace_valido(runtime: &Path, pasta: &str, permitir_tinta: bool) -> Result<PathBuf, String> {
    crate::opencode_processo::pasta_workspace_de_caminho(runtime, pasta, permitir_tinta)
}

fn consulta_location(analisada: &RotaAnalisada, rota: &str, runtime: &Path, permitir_tinta: bool) -> Result<(), String> {
    if analisada.consulta.len() != 1 || analisada.consulta[0].chave != "location[directory]" {
        return Err(erro_rota(rota, "exatamente a query `location[directory]`"));
    }
    workspace_valido(runtime, &analisada.consulta[0].valor, permitir_tinta).map(|_| ())
}

fn consulta_mensagens(analisada: &RotaAnalisada, rota: &str) -> Result<(), String> {
    for par in &analisada.consulta {
        match par.chave.as_str() {
            "order" if par.valor == "asc" || par.valor == "desc" => {}
            "limit" if par.valor.parse::<u16>().is_ok_and(|n| (1..=200).contains(&n)) => {}
            "cursor" if !par.valor.is_empty() && par.valor.len() <= 512
                && par.valor.bytes().all(|b| b.is_ascii() && !b.is_ascii_control() && !b.is_ascii_whitespace() && !matches!(b, b'&' | b'#' | b'?')) => {}
            _ => return Err(erro_rota(rota, "query de mensagens só com `order=asc/desc`, `limit` 1..200 ou `cursor` opaco")),
        }
    }
    Ok(())
}

fn validar_consulta(rota: RotaPermitida, analisada: &RotaAnalisada, original: &str, runtime: &Path) -> Result<(), String> {
    match rota {
        RotaPermitida::MensagensLer => consulta_mensagens(analisada, original),
        RotaPermitida::Interromper => {
            if analisada.consulta.is_empty()
                || (analisada.consulta.len() == 1 && analisada.consulta[0].chave == "resume" && analisada.consulta[0].valor == "true")
            {
                Ok(())
            } else {
                Err(erro_rota(original, "interrupt sem query ou somente `resume=true`"))
            }
        }
        RotaPermitida::SessaoApagar => consulta_location(analisada, original, runtime, true),
        RotaPermitida::McpLer => consulta_location(analisada, original, runtime, false),
        _ => consulta_vazia(analisada, original),
    }
}

/// Valida método, template, query e schema antes de falar com o serve.
/// Devolve a rota classificada para os testes e para depuração estruturada.
pub(crate) fn validar_pedido(
    metodo: &str,
    rota_original: &str,
    corpo: Option<&str>,
    runtime: &Path,
) -> Result<RotaPermitida, String> {
    if rota_mcp_mutavel_proibida(metodo, rota_original) {
        return Err(format!(
            "casca_tutor_http: recebido {metodo} {rota_original:?}; esperado registro MCP pelo comando host casca_mesa_mcp_registrar, nunca pelo transporte genérico."
        ));
    }
    let analisada = analisar_rota(rota_original)?;
    let classificada = classificar_rota(metodo, &analisada.segmentos).ok_or_else(|| format!(
        "casca_tutor_http: recebido {metodo} {rota_original:?}; esperado somente um par método/rota da allowlist do tutor."
    ))?;
    validar_consulta(classificada, &analisada, rota_original, runtime)?;
    corpos::validar_corpo(classificada, corpo, rota_original, runtime)?;
    Ok(classificada)
}

/// Prazo pedido pelo renderer limitado pelo host: ausente vira 30 s e qualquer
/// valor acima do maior uso legítimo é truncado a 120 s, nunca rejeitado.
pub(crate) fn prazo_limitado(timeout_ms: Option<u64>) -> Duration {
    timeout_ms
        .map(|ms| Duration::from_millis(ms.min(PRAZO_MAXIMO_HTTP.as_millis() as u64)))
        .unwrap_or(PRAZO_PADRAO_HTTP)
}

/// Codificação de componente de query equivalente ao necessário para a pasta
/// (`encodeURIComponent` aceita mais literais; percentual estrito também é
/// válido e não muda o valor decodificado pelo servidor).
pub(crate) fn codificar_componente_query(texto: &str) -> String {
    let mut saida = String::new();
    for byte in texto.as_bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
            saida.push(*byte as char);
        } else {
            saida.push_str(&format!("%{byte:02X}"));
        }
    }
    saida
}

pub(crate) fn runtime_da_casca() -> PathBuf {
    let dir = crate::dir_casca();
    crate::opencode_processo::raiz_runtime(
        Path::new(&dir),
        &crate::opencode_processo::arquivo_config(Path::new(&dir)),
    )
}

#[cfg(test)]
mod testes;
