//! Gestos de janela do shim B.6: título sincronizado com a matéria (o
//! `document.title` do renderer não vira título nativo no WKWebView como
//! virava no Electron), zoom da acessibilidade, selo do Dock, abertura de
//! link externo validado e o diálogo nativo de arquivo do "Abrir PDF…"
//! (plugin de diálogo do Tauri, fechando a DECISÃO B.2 nº 1).

use crate::geometria;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};

/// Escalas que a acessibilidade aceita (`applyAccessibility` da 1.5.3:
/// 90/100/110/125/150%).
pub const ESCALAS: [f64; 5] = [0.9, 1.0, 1.1, 1.25, 1.5];

/// A sonda de prova do chat lateral (B.11 fatia 5), da rodada da
/// prova (B.11 fatia 6), da passividade com mtime (B.11 fatia 10), da
/// recusa de rodada (B.11 fatia 10), do atalho/menu do GeoGebra
/// (B.11 fatia 14), da peça publicada (B.11 fatia 12), do executor
/// (B.11 fatia 11), dos gestos do leitor (B.11 fatia 15) e da auditoria
/// de acessibilidade (B.11 fatia 16), da captura do diálogo de exportar
/// (B.11 export-where), do par visual do openImage (B.11 capturas), das
/// capturas porte do modo mini e do quadro (B.11 capturas porte), do
/// popover do celular (B.11 D23 capturas) e da mesa do tutor
/// (tutor-mesa-correcao): o valor de
/// `SUMMA_NATIVO_LADO_PROVA` (`lado`, `detach`, `passividade`, `prova`,
/// `passividade2`, `rodada`, `ggb`, `peca12`, `pecainspect`, `figura11`,
/// `revisao11`, `leitor`, `leitor-sel`, `acess16`, `exportpend`, `fimpar`,
/// `histpar`, `notaguard`, `notapar`, `openimagepar`,
/// `attachpar`, `attachparimg`, `minipend`, `quadropend`, `backuppar`,
/// `phonepop`, `ladoestrutura` ou `mesaestrutura`), ou vazio fora de
/// prova. O shim clica os botões reais da casca nesse modo.
#[cfg(any(feature = "prova-sondas", feature = "prova-phone", debug_assertions))]
#[tauri::command]
pub fn casca_lado_prova() -> String {
    lado_prova_de(crate::prova_envs::lado_prova())
}

/// Os modos de prova aceitos por `casca_lado_prova`. Modo novo entra só
/// aqui: o teste de `lib.rs` itera esta lista. Os modos da sonda do celular
/// (`phonepop`, `phonepare`, `phonesonda`) só entram com a feature
/// `prova-phone` ou em build debug; o release normal recusa os três.
pub const MODOS_PROVA: &[&str] = &[
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "lado",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "detach",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "passividade",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "prova",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "passividade2",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "rodada",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "ggb",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "peca12",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "pecainspect",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "figura11",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "revisao11",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "leitor",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "leitor-sel",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "acess16",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "d2d3",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "exportpend",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "fimpar",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "histpar",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "notaguard",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "notapar",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "openimagepar",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "attachpar",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "attachparimg",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "backuppar",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "minipend",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "quadropend",
    #[cfg(any(feature = "prova-phone", debug_assertions))]
    "phonepop",
    #[cfg(any(feature = "prova-phone", debug_assertions))]
    "phonepare",
    #[cfg(any(feature = "prova-phone", debug_assertions))]
    "phonesonda",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "modelosrolagem",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "estrutura",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "pdfescala",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "ladoestrutura",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "mesaestrutura",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "mesacorrecao",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "xournale2e",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "acessmac",
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    "catalogo",
];

/// O modo de prova de um valor já lido da env: só os modos de
/// `MODOS_PROVA` passam; ausente ou qualquer outro valor vale vazio
/// (fora de prova, produção). Pura para o teste de costura inerte.
pub fn lado_prova_de(valor: Option<String>) -> String {
    let valor = valor.unwrap_or_default();
    let valor = valor.trim();
    if MODOS_PROVA.contains(&valor) {
        return valor.to_string();
    }
    /* Probe anti-loopback (G1/AT1): a porta efêmera do listener externo
       viaja no próprio modo (`antiloopback-<1..65535>`), sem comando novo
       nem superfície de invoke além da costura de prova já existente. */
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    {
        if let Some(porta) = valor.strip_prefix("antiloopback-") {
            let canonica = porta.parse::<u16>().ok().filter(|n| *n > 0).map(|n| n.to_string());
            if canonica.as_deref() == Some(porta) {
                return valor.to_string();
            }
        }
    }
    String::new()
}

/// A porta do modo de prova anti-loopback (`SUMMA_NATIVO_LADO_PROVA=antiloopback-<porta>`).
/// Pura para teste: só o modo dinâmico canônico de `lado_prova_de` vira porta.
/// Compatibilidade S1-E/F: após o merge de `S1-E/F`, este ramo (e o protocolo
/// `mesa-prova`/janela auxiliar abaixo) deve ficar atrás de
/// `#[cfg(any(feature = "prova-sondas", debug_assertions))]`, e o step do CI
/// deve rodar contra o build com `--features prova-harness`, nunca o release
/// limpo.
#[cfg(any(feature = "prova-sondas", debug_assertions))]
pub fn porta_antiloopback_de(valor: Option<String>) -> Option<u16> {
    let modo = lado_prova_de(valor);
    let porta = modo.strip_prefix("antiloopback-")?.parse::<u16>().ok()?;
    (porta > 0).then_some(porta)
}

/// Porta efêmera do listener externo quando o processo está em modo de prova
/// anti-loopback; `None` em produção e nos demais modos de prova.
#[cfg(any(feature = "prova-sondas", debug_assertions))]
pub fn porta_prova_antiloopback_ativa() -> Option<u16> {
    porta_antiloopback_de(crate::prova_envs::lado_prova())
}

/// Protocolo exclusivo da janela de prova anti-loopback (G1/AT1). Só responde
/// quando o processo está em modo `antiloopback-<porta>`; fora dele devolve
/// 404. A página não tem CSP (`connect-src`/`frame-src`): é justamente a CSP
/// da casca que mascararia fetch e iframes antes de chegarem ao wry/rede.
#[cfg(any(feature = "prova-sondas", debug_assertions))]
pub const PROTOCOLO_PROVA_ANTILOOPBACK: &str = "mesa-prova";
/// Rótulo da janela auxiliar criada no modo de prova.
#[cfg(any(feature = "prova-sondas", debug_assertions))]
pub const ROTULO_PROVA_ANTILOOPBACK: &str = "anti-loopback-prova";
#[cfg(any(feature = "prova-sondas", debug_assertions))]
const SCRIPT_PROVA_ANTILOOPBACK: &str = include_str!("../../casca-real/antiloopback-prova.mjs");

/// URL da janela de prova: forma canônica fora do Windows e o workaround
/// `http://mesa-prova.localhost` (revertido pelo wry) no Windows. O `modo`
/// viaja na query para o script da prova validar a porta com o mesmo padrão.
#[cfg(any(feature = "prova-sondas", debug_assertions))]
pub fn url_janela_prova_antiloopback_de(porta: u16, windows: bool) -> String {
    let modo = format!("antiloopback-{porta}");
    if windows {
        format!("http://mesa-prova.localhost/index.html?modo={modo}")
    } else {
        format!("mesa-prova://localhost/index.html?modo={modo}")
    }
}

/// URL da janela de prova na plataforma corrente.
#[cfg(any(feature = "prova-sondas", debug_assertions))]
pub fn url_janela_prova_antiloopback(porta: u16) -> String {
    url_janela_prova_antiloopback_de(porta, cfg!(windows))
}

/// Script clássico da prova: o módulo ESM vira script inline (linhas `export `
/// removidas) e inicia a sonda ao carregar. Qualquer `export` restante
/// quebraria o script; o teste garante que sobrou nenhum.
#[cfg(any(feature = "prova-sondas", debug_assertions))]
fn script_prova_antiloopback() -> String {
    let mut saida = String::with_capacity(SCRIPT_PROVA_ANTILOOPBACK.len() + 64);
    for linha in SCRIPT_PROVA_ANTILOOPBACK.lines() {
        saida.push_str(linha.strip_prefix("export ").unwrap_or(linha));
        saida.push('\n');
    }
    saida.push_str("\niniciarProvaAntiLoopbackJanela();\n");
    saida
}

#[cfg(any(feature = "prova-sondas", debug_assertions))]
fn pagina_prova_antiloopback() -> String {
    format!(
        "<!doctype html><html lang=\"pt-BR\"><head><meta charset=\"utf-8\"><title>Prova anti-loopback</title></head><body><script>\n{}\n</script></body></html>",
        script_prova_antiloopback()
    )
}

#[cfg(any(feature = "prova-sondas", debug_assertions))]
fn resposta_prova_antiloopback(
    status: tauri::http::StatusCode,
    tipo: &'static str,
    corpo: Vec<u8>,
) -> tauri::http::Response<Vec<u8>> {
    tauri::http::Response::builder()
        .status(status)
        .header(tauri::http::header::CONTENT_TYPE, tipo)
        .header(tauri::http::header::CACHE_CONTROL, "no-store")
        .header(tauri::http::header::X_CONTENT_TYPE_OPTIONS, "nosniff")
        .body(corpo)
        .expect("resposta vazia do protocolo mesa-prova")
}

/// Manipulador do protocolo `mesa-prova`, separado para o teste puro com
/// `ativo=false` (produção) e `ativo=true` (modo de prova).
#[cfg(any(feature = "prova-sondas", debug_assertions))]
pub(crate) fn responder_prova_antiloopback_com(
    ativo: bool,
    pedido: tauri::http::Request<Vec<u8>>,
) -> tauri::http::Response<Vec<u8>> {
    if !ativo {
        return resposta_prova_antiloopback(
            tauri::http::StatusCode::NOT_FOUND,
            "text/plain; charset=utf-8",
            "não encontrado".as_bytes().to_vec(),
        );
    }
    if pedido.method() != tauri::http::Method::GET {
        return resposta_prova_antiloopback(
            tauri::http::StatusCode::METHOD_NOT_ALLOWED,
            "text/plain; charset=utf-8",
            "método não permitido".as_bytes().to_vec(),
        );
    }
    match pedido.uri().path() {
        "/index.html" => resposta_prova_antiloopback(
            tauri::http::StatusCode::OK,
            "text/html; charset=utf-8",
            pagina_prova_antiloopback().into_bytes(),
        ),
        "/antiloopback-prova.mjs" => resposta_prova_antiloopback(
            tauri::http::StatusCode::OK,
            "text/javascript; charset=utf-8",
            script_prova_antiloopback().into_bytes(),
        ),
        _ => resposta_prova_antiloopback(
            tauri::http::StatusCode::NOT_FOUND,
            "text/plain; charset=utf-8",
            "não encontrado".as_bytes().to_vec(),
        ),
    }
}

/// Abre a janela auxiliar de prova anti-loopback; só é chamada quando
/// `porta_prova_antiloopback_ativa()` é `Some`. Carrega o documento do
/// protocolo `mesa-prova`, sem a CSP da casca que mascararia as sondas.
#[cfg(any(feature = "prova-sondas", debug_assertions))]
pub fn abrir_janela_prova_antiloopback(
    app: &tauri::AppHandle,
    porta: u16,
) -> Result<tauri::WebviewWindow, String> {
    let url = tauri::Url::parse(&url_janela_prova_antiloopback(porta))
        .map_err(|erro| format!("anti-loopback: URL da janela de prova inválida ({erro})"))?;
    let construtor = tauri::webview::WebviewWindowBuilder::new(
        app,
        ROTULO_PROVA_ANTILOOPBACK,
        tauri::WebviewUrl::External(url),
    )
    .title("Prova anti-loopback")
    .inner_size(320.0, 180.0);
    let construtor = crate::isolamento_webview::aplicar(construtor);
    construtor
        .build()
        .map_err(|erro| format!("anti-loopback: janela de prova não abriu ({erro})"))
}

/// O relógio congelado da prova de captura (harness-relogio): o valor
/// de `SUMMA_NATIVO_RELOGIO_PROVA` (ms desde a época, decimal), ou
/// `None` fora de prova. Com ele, o `agora` do estudo no shim devolve
/// sempre esse instante — os dois lados do par de Estatísticas
/// calculam o mesmo resumo em vez de acumularem tempo vivo. Sem a
/// env (ou com valor inválido), `None`: o relógio real manda, como em
/// produção. Pura para o teste de costura inerte.
#[cfg(any(feature = "prova-relogio", debug_assertions))]
#[tauri::command]
pub fn casca_relogio_prova() -> Option<i64> {
    relogio_prova_de(crate::prova_envs::relogio_prova())
}

/// Um valor já lido da env de relógio: só decimal de dígitos com
/// magnitude de instante plausível (2001–2286 em ms) passa; ausente,
/// vazio ou qualquer outra coisa vale `None`.
pub fn relogio_prova_de(valor: Option<String>) -> Option<i64> {
    let texto = valor.unwrap_or_default();
    let texto = texto.trim();
    if texto.is_empty() || !texto.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    match texto.parse::<i64>() {
        Ok(ms) if (1_000_000_000_000..=9_999_999_999_999).contains(&ms) => Some(ms),
        _ => None,
    }
}

/// A sonda de persistência do fix-isolamento: o valor de
/// `SUMMA_NATIVO_STORAGE_PROVA` (`ler <chave>`, `soltarler <chave>`
/// ou `gravar <chave> <valor>`), ou vazio fora de prova. O shim da
/// casca executa a operação no `localStorage` da própria janela e
/// publica o resultado no log — é como a prova do app real lê e
/// escreve a chave sem driver. Só os dois verbos e chave/valor de
/// um token passam; qualquer outra coisa vale vazio. Pura para o
/// teste de costura inerte.
#[cfg(any(feature = "prova-sondas", debug_assertions))]
#[tauri::command]
pub fn casca_storage_prova() -> String {
    storage_prova_de(crate::prova_envs::storage_prova())
}

/// Um valor já lido da env de sonda: `ler <chave>`, `soltarler <chave>` ou
/// `gravar <chave> <valor>`, com chave e valor de um token só
/// (sem espaço nem quebra de linha).
pub fn storage_prova_de(valor: Option<String>) -> String {
    let valor = valor.unwrap_or_default();
    let mut partes = valor.split_whitespace();
    let verbo = partes.next().unwrap_or("");
    let chave = partes.next().unwrap_or("");
    let eh_token = |t: &str| !t.is_empty() && t.len() <= 200 && !t.contains('"');
    match verbo {
        "ler" | "soltarler" if eh_token(chave) && partes.next().is_none() => {
            format!("{verbo} {chave}")
        }
        "gravar" if eh_token(chave) => match partes.next() {
            Some(valor2) if eh_token(valor2) && partes.next().is_none() => {
                format!("gravar {chave} {valor2}")
            }
            _ => String::new(),
        },
        _ => String::new(),
    }
}

/// O `mtime` (ms desde a época, como o `mtimeMs` do host fiel) de um
/// arquivo `.xopp`: espelho do `notebookMtime` de `passivity-host.cjs`
/// (extensão `.xopp` e arquivo regular; qualquer falha vale `null`).
/// Só lê metadados: nunca escreve, nunca cria e nunca erra para o
/// renderer — ausente ou ilegível devolve `None`. A autorização do
/// caminho mora no shim (o estado restaurado, como no host fiel).
pub fn mtime_de_arquivo(caminho: &str) -> Option<f64> {
    let caminho = caminho.trim();
    if caminho.is_empty()
        || !Path::new(caminho)
            .extension()
            .is_some_and(|ext| ext.eq_ignore_ascii_case("xopp"))
    {
        return None;
    }
    let meta = std::fs::metadata(caminho).ok()?;
    if !meta.is_file() {
        return None;
    }
    let modificado = meta.modified().ok()?;
    match modificado.duration_since(std::time::UNIX_EPOCH) {
        Ok(duracao) => Some(duracao.as_secs_f64() * 1000.0),
        Err(antes) => Some(-(antes.duration().as_secs_f64() * 1000.0)),
    }
}

/// Stat de leitura do caderno para os fatos de passividade (DECISÃO
/// B.11 nº 27): devolve o `mtime` em ms ou `null`.
#[tauri::command]
pub fn casca_xopp_mtime(caminho: String) -> Option<f64> {
    mtime_de_arquivo(&caminho)
}

/// O caminho canônico (`realpath`) de um arquivo `.xopp` existente:
/// espelho do `fs.realpathSync.native` do `authorizeXopp` fiel
/// (`desk/xopp-authorization.cjs`). Aparar, extensão `.xopp` sem
/// distinguir caixa, arquivo regular; qualquer falha vale `None` e o
/// shim não autoriza nada. A admissão completa (cru + canônico no
/// conjunto) mora no JS, que decide quando chamar.
pub fn canonico_de_xopp(caminho: &str) -> Option<String> {
    let caminho = caminho.trim();
    if caminho.is_empty()
        || !Path::new(caminho)
            .extension()
            .is_some_and(|ext| ext.eq_ignore_ascii_case("xopp"))
    {
        return None;
    }
    let canonico = crate::caminho::canonico(caminho).ok()?;
    if !canonico.is_file() {
        return None;
    }
    Some(canonico.to_string_lossy().into_owned())
}

/// Canonicalização do caderno para a autorização no shim (B.11 fatia 13,
/// plano §B3): devolve o caminho canônico ou `null`.
#[tauri::command]
pub fn casca_xopp_canonico(caminho: String) -> Option<String> {
    canonico_de_xopp(&caminho)
}

/// O sempre-no-topo do chat lateral desanexado (B.11 fatia 5): vale para a
/// janela `mesa-sidechat` quando ela existe; devolve se achou alguma janela
/// lateral para aplicar (ainda não aberta = false, sem erro).
#[tauri::command]
pub fn casca_sidechat_sempre_topo(app: AppHandle, ligado: bool) -> Result<bool, String> {
    let lateral = app
        .get_webview_window("mesa-sidechat")
        .or_else(|| {
            app.webview_windows()
                .into_iter()
                .find(|(rotulo, _)| rotulo != "principal")
                .map(|(_, janela)| janela)
        });
    match lateral {
        Some(janela) => {
            janela.set_always_on_top(ligado).map_err(|e| {
                format!("casca_sidechat_sempre_topo: recebido ligado={ligado}; esperado janela aceitando: {e}")
            })?;
            Ok(true)
        }
        None => Ok(false),
    }
}

/// O que a janela solta do chat lateral pode mudar no estado da Mesa: a
/// principal é a única que grava o `estado.json` e recebe só estes campos.
fn mudanca_da_lateral(rotulo: &str, campo: &str, valor: serde_json::Value) -> Result<serde_json::Value, String> {
    let aceito = match campo {
        "sidechatAlwaysOnTop" => valor.is_boolean(),
        "conferirApp" => valor.is_null() || valor.is_object(),
        "modeloNaLista" => {
            ["engine", "provider", "id"].iter().all(|nome| {
                valor.get(nome).and_then(|v| v.as_str()).is_some_and(|v| !v.is_empty() && v.len() <= 400)
            }) && valor.get("list").and_then(|v| v.as_str()).is_some_and(|v| v == "recents" || v == "favorites")
                && valor.get("on").is_some_and(|v| v.is_boolean())
        }
        _ => false,
    };
    if rotulo != ROTULO_LATERAL || !aceito {
        return Err(format!(
            "casca_sidechat_estado: recebido campo {campo:?} da janela {rotulo:?}; esperado sidechatAlwaysOnTop (booleano), conferirApp (objeto ou nulo) ou modeloNaLista (lista, motor, provedor, id e on) da janela {ROTULO_LATERAL:?}."
        ));
    }
    Ok(serde_json::json!({"campo": campo, "valor": valor}))
}

#[tauri::command]
pub fn casca_sidechat_estado(webview: tauri::Webview, campo: String, valor: serde_json::Value) -> Result<(), String> {
    use tauri::Emitter;
    let mudanca = mudanca_da_lateral(webview.label(), &campo, valor)?;
    webview.emit_to("principal", "casca-sidechat-estado", mudanca)
        .map_err(|e| format!("casca_sidechat_estado: a janela principal não recebeu {campo}: {e}"))
}

/// Um pedido da janela solta à principal, que o executa e responde.
fn pedido_da_lateral(rotulo: &str, id: &str, acao: &str, dados: serde_json::Value) -> Result<serde_json::Value, String> {
    let texto = |campo: &str, maximo: usize| {
        dados.get(campo).and_then(|v| v.as_str()).is_some_and(|v| !v.trim().is_empty() && v.len() <= maximo)
    };
    let aceito = match acao {
        "tutor" => texto("texto", 1_000_000),
        "aviso" => texto("texto", 8_000),
        "peca" => texto("pecaId", 200) && dados.get("passo").is_some_and(|v| v.is_number()),
        "guia" => dados.get("secao").and_then(|v| v.as_str()).is_some_and(|v| v.len() <= 40),
        "ferramenta" => texto("id", 200) && dados.get("assumir").is_some_and(|v| v.is_boolean()),
        "ocupado" => {
            dados.get("pergunta").and_then(|v| v.as_str()).is_some_and(id_de_pedido)
                && dados.get("ocupado").is_some_and(|v| v.is_boolean())
        }
        "contexto" | "turno" | "voltar" => dados.is_null(),
        _ => false,
    };
    if rotulo != ROTULO_LATERAL || !id_de_pedido(id) || !aceito {
        return Err(format!(
            "casca_sidechat_pedir: recebido {acao:?} da janela {rotulo:?}; esperado um pedido conhecido, com dados válidos, da janela {ROTULO_LATERAL:?}."
        ));
    }
    Ok(serde_json::json!({"id": id, "acao": acao, "dados": dados}))
}

fn id_de_pedido(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
}

#[tauri::command]
pub fn casca_sidechat_pedir(webview: tauri::Webview, id: String, acao: String, dados: serde_json::Value) -> Result<(), String> {
    use tauri::Emitter;
    let pedido = pedido_da_lateral(webview.label(), &id, &acao, dados)?;
    webview.emit_to("principal", "casca-sidechat-pedido", pedido)
        .map_err(|e| format!("casca_sidechat_pedir: a janela principal não recebeu {acao}: {e}"))
}

/// A resposta da principal: sem ela, a lateral trata o pedido como perdido.
#[tauri::command]
pub fn casca_sidechat_responder(webview: tauri::Webview, id: String, ok: bool, valor: serde_json::Value) -> Result<(), String> {
    use tauri::Emitter;
    crate::remetente::garantir_remetente(&webview, "casca_sidechat_responder")?;
    if !id_de_pedido(&id) {
        return Err("casca_sidechat_responder: recebido id de pedido inválido.".into());
    }
    webview.emit_to(ROTULO_LATERAL, "casca-sidechat-resposta", serde_json::json!({"id": id, "ok": ok, "valor": valor}))
        .map_err(|e| format!("casca_sidechat_responder: a janela lateral não recebeu a resposta: {e}"))
}

/// O que a principal conta à janela solta: outra conversa aberta, outra
/// aparência (atributos do `<html>` e classes do corpo) ou outra escolha do
/// tutor (idioma, busca na web e app do Conferir). Também pergunta se há
/// resposta em andamento lá e conta que o tutor foi religado.
fn aviso_a_lateral(assunto: &str, dados: serde_json::Value) -> Result<serde_json::Value, String> {
    let curto = |v: &serde_json::Value| v.as_str().is_some_and(|v| v.len() <= 4096);
    let aceito = match assunto {
        "conversa" => ["path", "courseId"].iter().all(|campo| dados.get(*campo).is_some_and(curto)),
        "aparencia" => {
            dados.get("atributos").and_then(|v| v.as_object()).is_some_and(|atributos| {
                atributos.len() <= 64
                    && atributos.iter().all(|(nome, valor)| (nome == "lang" || nome.starts_with("data-")) && curto(valor))
            }) && dados.get("classes").and_then(|v| v.as_array()).is_some_and(|v| v.len() <= 8 && v.iter().all(curto))
        }
        "preferencias" => {
            dados.get("tutorLanguage").is_some_and(curto)
                && dados.get("webSearch").is_some_and(|v| v.is_boolean())
                && dados.get("conferirApp").is_some_and(|v| v.is_null() || v.is_object())
        }
        "tutorOcupado" => dados.get("pergunta").and_then(|v| v.as_str()).is_some_and(id_de_pedido),
        "tutorReligado" => dados.as_object().is_some_and(|v| v.is_empty()),
        _ => false,
    };
    if !aceito {
        return Err(format!(
            "casca_sidechat_avisar: recebido {assunto:?}; esperado conversa (path e courseId), aparencia (atributos e classes), preferencias (tutorLanguage, webSearch e conferirApp), tutorOcupado (pergunta) ou tutorReligado (vazio)."
        ));
    }
    Ok(serde_json::json!({"assunto": assunto, "dados": dados}))
}

#[tauri::command]
pub fn casca_sidechat_avisar(webview: tauri::Webview, assunto: String, dados: serde_json::Value) -> Result<(), String> {
    use tauri::Emitter;
    crate::remetente::garantir_remetente(&webview, "casca_sidechat_avisar")?;
    let aviso = aviso_a_lateral(&assunto, dados)?;
    webview.emit_to(ROTULO_LATERAL, "casca-sidechat-aviso", aviso)
        .map_err(|e| format!("casca_sidechat_avisar: a janela lateral não recebeu {assunto}: {e}"))
}

/// Rótulo da janela desanexada do chat lateral (o nome fixo fiel).
pub const ROTULO_LATERAL: &str = "mesa-sidechat";

/// A URL da casca na lateral, já no idioma resolvido (P2-5): sem o
/// `?lang=`, o virgem em sistema `en` pintava os fallbacks PT na janela
/// solta (o redirect da principal já montava o parâmetro).
fn url_da_lateral(idioma: &str) -> String {
    format!("casca.html?lang={idioma}")
}

fn titulo_inicial_da_lateral(idioma: &str) -> &'static str {
    if idioma == "en" {
        "Side chat"
    } else {
        "Conversa à parte"
    }
}

fn sempre_topo_inicial_da_lateral(sempre_topo: Option<bool>) -> bool {
    sempre_topo.unwrap_or(false)
}

/// Solta o chat lateral numa janela Tauri própria (B.11 fatia 5): o
/// `window.open` fiel não cria janela no WKWebView do Tauri (medido na
/// prova da fatia: o clique de soltar não abria nada), então o shim abre
/// esta janela com a própria casca e, nela, esconde tudo menos o painel
/// lateral. Idempotente: janela viva é mostrada e focada.
/// No Windows, o WebView2 não pode criar a filha dentro do IPC síncrono.
#[tauri::command]
pub async fn casca_sidechat_soltar(
    app: AppHandle,
    largura: Option<f64>,
    altura: Option<f64>,
    x: Option<f64>,
    y: Option<f64>,
    sempre_topo: Option<bool>,
) -> Result<bool, String> {
    if let Some(janela) = app.get_webview_window(ROTULO_LATERAL) {
        crate::memoria_webview::preparar_visivel(&janela);
        let _ = janela.show();
        let _ = janela.set_focus();
        return Ok(true);
    }
    /* Tamanho e posição fiéis (B.11 fatia 13, plano §7): espelho do
       `resolveSidechatPlacement` da 1.5.3 — salvo visível limitado,
       fora da tela encosta à direita do primário, sem salvo encosta à
       direita da tela da janela principal. Os bounds do JS só valem
       completos e finitos (o `asBounds` fiel). */
    let areas: Vec<geometria::AreaUtil> = app
        .available_monitors()
        .map(|monitores| monitores.iter().map(crate::area_util).collect())
        .unwrap_or_default();
    let indice_de = |alvo: Option<geometria::AreaUtil>| {
        alvo.and_then(|area| areas.iter().position(|util| *util == area))
    };
    let primario = indice_de(
        app.primary_monitor()
            .ok()
            .flatten()
            .map(|monitor| crate::area_util(&monitor)),
    );
    let preferida = indice_de(
        app.get_webview_window("principal")
            .and_then(|janela| janela.current_monitor().ok().flatten())
            .map(|monitor| crate::area_util(&monitor)),
    );
    let guardados = match (largura, altura, x, y) {
        (Some(largura), Some(altura), Some(pos_x), Some(pos_y))
            if largura.is_finite()
                && altura.is_finite()
                && pos_x.is_finite()
                && pos_y.is_finite()
                && largura > 0.0
                && altura > 0.0 =>
        {
            Some(geometria::Limites { x: pos_x, y: pos_y, width: largura, height: altura })
        }
        _ => None,
    };
    let colocada = geometria::resolver_lateral(&areas, primario, preferida, guardados);
    let largura = colocada.width;
    let altura = colocada.height;
    /* O NVDA pode anunciar a janela antes de o shim publicar o título
       do painel. Antecipar o fallback do documento no mesmo idioma. */
    let idioma = crate::idioma_resolvido_do_processo();
    use tauri::webview::WebviewWindowBuilder;
    /* Mesmo perfil da principal na base isolada (fix-isolamento):
       a lateral vê o mesmo localStorage; sem a base, intacta. */
    let mut construtor = crate::isolamento_webview::aplicar(WebviewWindowBuilder::new(
        &app,
        ROTULO_LATERAL,
        tauri::WebviewUrl::App(url_da_lateral(idioma).into()),
    ))
    .title(titulo_inicial_da_lateral(idioma))
    .inner_size(largura, altura)
    .min_inner_size(240.0, 240.0);
    if let (Some(pos_x), Some(pos_y)) = (colocada.x, colocada.y) {
        construtor = construtor.position(pos_x, pos_y);
    }
    /* A barra da conversa é a barra da janela: título, por cima e trazer de volta. */
    #[cfg(target_os = "macos")]
    {
        construtor = construtor
            .title_bar_style(tauri::TitleBarStyle::Overlay)
            .hidden_title(true)
            .traffic_light_position(tauri::LogicalPosition::new(14.0, 25.0));
    }
    if sempre_topo_inicial_da_lateral(sempre_topo) {
        construtor = construtor.always_on_top(true);
    }
    let janela_solta = construtor.build().map_err(|e| {
        format!(
            "casca_sidechat_soltar: recebido largura={largura} altura={altura}; esperado janela lateral nova: {e}"
        )
    })?;
    #[cfg(target_os = "windows")]
    crate::menu::instalar_f11_webview(&janela_solta);
    /* Espelho de `autoHideMenuBar`/`setMenuBarVisibility(false)` da 1.5.3:
       no Windows/Linux a barra nasce escondida mantendo o menu/atalhos
       ligados (o Alt isolado mostra e esconde de novo, máquina `AltMenu`
       em menu.rs); no macOS o menu é global do app e não é alterado. */
    #[cfg(any(target_os = "windows", target_os = "linux"))]
    {
        let _ = janela_solta.hide_menu();
        crate::menu::registrar_janela_oculta(ROTULO_LATERAL);
    }
    /* O frame é o que a foto mede (e o `dockRight` fiel entrega): o
       conteúdo pedido vira janela maior pela barra de título — mede a
       diferença já criada e encolhe o conteúdo para o frame bater. */
    if let Ok(escala) = janela_solta.scale_factor() {
        if escala > 0.0 {
            if let Ok(externa) = janela_solta.outer_size() {
                let delta = externa.height as f64 / escala - altura;
                if delta > 0.0 && altura > delta {
                    let _ = janela_solta.set_size(tauri::LogicalSize::new(largura, altura - delta));
                }
            }
        }
    }
    #[cfg(target_os = "macos")]
    let _ = janela_solta.set_focus();
    Ok(true)
}

#[tauri::command]
pub async fn casca_sidechat_focar_webview(janela: tauri::WebviewWindow) -> Result<bool, String> {
    if janela.label() != ROTULO_LATERAL {
        return Ok(false);
    }
    let (tx, mut rx) = tauri::async_runtime::channel(1);
    let lateral = janela.clone();
    janela
        .run_on_main_thread(move || {
            let focou =
                lateral_em_primeiro_plano(&lateral) && lateral.as_ref().set_focus().is_ok();
            let _ = tx.try_send(focou);
        })
        .map_err(|e| format!("casca_sidechat_focar_webview: {e}"))?;
    Ok(rx.recv().await.unwrap_or(false))
}

#[cfg(target_os = "windows")]
fn lateral_em_primeiro_plano(janela: &tauri::WebviewWindow) -> bool {
    use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    janela.hwnd().is_ok_and(|hwnd| hwnd == unsafe { GetForegroundWindow() })
}

#[cfg(not(target_os = "windows"))]
fn lateral_em_primeiro_plano(janela: &tauri::WebviewWindow) -> bool {
    janela.is_focused().unwrap_or(false)
}

/// Fecha a janela lateral desanexada, se houver (o "Trazer de volta").
#[tauri::command]
pub fn casca_sidechat_fechar(app: AppHandle) -> Result<bool, String> {
    match app.get_webview_window(ROTULO_LATERAL) {
        Some(janela) => {
            janela.close().map_err(|e| {
                format!("casca_sidechat_fechar: recebido pedido de fechar; esperado janela fechando: {e}")
            })?;
            Ok(true)
        }
        None => Ok(false),
    }
}

/// Pedido do modo mini (o `{on?, alwaysOnTop?}` do canal `mini-mode` fiel,
/// `desk/mini-mode-host.cjs`): campo ausente não mexe no estado.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PedidoMini {
    pub on: Option<bool>,
    pub always_on_top: Option<bool>,
    /// Altura do conteúdo com a conversa recolhida; 0 devolve a de antes.
    #[serde(default)]
    pub height: Option<f64>,
}

/// Os mesmos limites com outra altura, sem mexer na borda de baixo.
fn com_a_base_fixa(limites: geometria::Limites, altura: f64) -> geometria::Limites {
    geometria::Limites { y: limites.y + limites.height - altura, height: altura, ..limites }
}

/// "Recolher a sessão" no mini: a janela fica do tamanho do cabeçalho e da
/// caixa, presa pela borda de baixo; pedir 0 a devolve à altura de antes.
fn recolher_mini(alvo: &tauri::WebviewWindow, estado: &EstadoMini, pedida: f64) -> Result<(), String> {
    let rotulo = alvo.label().to_string();
    let Some(agora) = crate::limites_logicos_da_janela(&alvo.as_ref().window()) else { return Ok(()) };
    let (altura, minima) = {
        let mut abertas = estado.aberta.lock().unwrap_or_else(|e| e.into_inner());
        if pedida > 0.0 {
            let aberta = *abertas.entry(rotulo).or_insert(agora.height);
            let altura = pedida.clamp(80.0, aberta.max(80.0));
            (altura, altura)
        } else {
            (abertas.remove(&rotulo).unwrap_or(agora.height), geometria::MINI_MIN_ALTURA)
        }
    };
    let novos = com_a_base_fixa(agora, altura);
    estado.fixar_tamanho(alvo.label(), (novos.width, novos.height));
    let escala = alvo.scale_factor().unwrap_or(1.0);
    let interna = ((novos.height * escala) as u32).saturating_sub(crate::delta_da_moldura(alvo));
    let falha = |e: tauri::Error| format!("casca_mini_modo: recebido height={pedida}; esperado a janela aceitar {altura}: {e}");
    alvo.set_min_size(Some(tauri::LogicalSize::new(geometria::MINI_MIN_LARGURA, minima))).map_err(falha)?;
    alvo.set_size(tauri::PhysicalSize::new((novos.width * escala) as u32, interna)).map_err(falha)?;
    alvo.set_position(tauri::PhysicalPosition::new((novos.x * escala) as i32, (novos.y * escala) as i32)).map_err(falha)
}

/// Estado devolvido ao renderer (o `{on, alwaysOnTop}` fiel).
#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EstadoMiniResposta {
    pub on: bool,
    pub always_on_top: bool,
}

/// A foto da janela antes do mini (o `before` do host fiel): bounds
/// normais, maximizada, tela cheia e sempre-no-topo. O tamanho mínimo
/// não tem getter no Tauri: a restauração usa os defaults da
/// configuração e do builder (`minimo_padrao`), únicos mínimos que
/// este app define fora do mini.
pub(crate) struct AntesMini {
    bounds: geometria::Limites,
    maximizada: bool,
    tela_cheia: bool,
    sempre_topo: bool,
}

/// Tempo para uma medida nova da janela valer: o que muda junto com as telas
/// chega um instante antes do aviso e não pode passar por escolha da pessoa.
const ASSENTA: Duration = Duration::from_secs(2);

/// A medida que está valendo e a que acabou de aparecer.
struct Assentada<T> {
    firme: Option<T>,
    nova: Option<(T, Instant)>,
}

impl<T> Default for Assentada<T> {
    fn default() -> Self {
        Self { firme: None, nova: None }
    }
}

impl<T: Copy + PartialEq> Assentada<T> {
    fn firmar(&mut self, agora: Instant) {
        if let Some((medida, desde)) = self.nova {
            if self.firme.is_none() || agora.duration_since(desde) >= ASSENTA {
                self.firme = Some(medida);
                self.nova = None;
            }
        }
    }

    fn notar(&mut self, medida: T, agora: Instant) {
        self.firmar(agora);
        self.nova = (self.firme != Some(medida)).then_some((medida, agora));
        self.firmar(agora);
    }

    fn valendo(&mut self, agora: Instant) -> Option<T> {
        self.firmar(agora);
        self.firme
    }
}

/// O encaixe da Mesa numa tela menor que ela: os limites que a pessoa tinha
/// ficam guardados, inclusive em disco, até a tela maior voltar ou ela mexer
/// na janela.
#[derive(Default)]
pub struct EstadoEncaixe(Mutex<Encaixe>);

#[derive(Default)]
struct Encaixe {
    limites: Assentada<geometria::Limites>,
    /// (o que foi aplicado, o que a pessoa tinha).
    ajuste: Option<(geometria::Limites, geometria::Limites)>,
}

impl EstadoEncaixe {
    fn dados(&self) -> std::sync::MutexGuard<'_, Encaixe> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn notar(&self, limites: geometria::Limites) {
        self.dados().limites.notar(limites, Instant::now());
    }

    pub fn antes(&self) -> Option<geometria::Limites> {
        self.dados().limites.valendo(Instant::now())
    }

    pub fn ajuste(&self) -> Option<(geometria::Limites, geometria::Limites)> {
        self.dados().ajuste
    }

    pub fn lembrar(&self, aplicado: geometria::Limites, guardado: Option<geometria::Limites>) {
        self.dados().ajuste = guardado.map(|g| (aplicado, g));
    }

    /// O que salvar em disco: com o encaixe intacto, os limites da pessoa.
    pub fn para_salvar(&self, atuais: geometria::Limites) -> geometria::Limites {
        match self.dados().ajuste {
            Some((aplicado, guardado)) if geometria::quase_iguais(aplicado, atuais) => guardado,
            _ => atuais,
        }
    }
}

/// Estado do modo mini por janela: ligado (com a foto do antes) ou não,
/// e o instante do último lembrete dos bounds do mini em disco.
pub struct EstadoMini {
    antes: Mutex<HashMap<String, AntesMini>>,
    ultimo_lembrete: Mutex<HashMap<String, Instant>>,
    /// Altura de antes de recolher a conversa, por janela.
    aberta: Mutex<HashMap<String, f64>>,
    tamanho: Mutex<HashMap<String, Assentada<(f64, f64)>>>,
}

impl EstadoMini {
    pub fn novo() -> Self {
        Self {
            antes: Mutex::new(HashMap::new()),
            ultimo_lembrete: Mutex::new(HashMap::new()),
            aberta: Mutex::new(HashMap::new()),
            tamanho: Mutex::new(HashMap::new()),
        }
    }

    /// O mini está ligado nesta janela (a foto do antes existe).
    pub fn ligado(&self, rotulo: &str) -> bool {
        self.antes.lock().unwrap_or_else(|e| e.into_inner()).contains_key(rotulo)
    }

    /// O tamanho do mini antes da mudança de telas em curso.
    pub(crate) fn tamanho_valendo(&self, rotulo: &str) -> Option<(f64, f64)> {
        self.tamanho.lock().unwrap_or_else(|e| e.into_inner()).get_mut(rotulo)?.valendo(Instant::now())
    }

    fn fixar_tamanho(&self, rotulo: &str, tamanho: (f64, f64)) {
        self.tamanho
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(rotulo.to_string(), Assentada { firme: Some(tamanho), nova: None });
    }

    /// Os bounds normais fotografados, quando o mini está ligado: é o
    /// que o save do estado funde em `bounds` com o mini ligado (o
    /// `windowBounds()` fiel), para o mini não virar a tamanho da Mesa.
    pub fn limites_normais(&self, rotulo: &str) -> Option<geometria::Limites> {
        self.antes
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(rotulo)
            .map(|foto| foto.bounds)
    }

    /// Tira a foto da janela e desliga o mini dela (o `leave` desmonta
    /// o `before` antes de restaurar, como no host fiel).
    pub fn encerrar(&self, rotulo: &str) -> Option<AntesMini> {
        let foto = self
            .antes
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(rotulo);
        self.ultimo_lembrete
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(rotulo);
        self.tamanho.lock().unwrap_or_else(|e| e.into_inner()).remove(rotulo);
        foto
    }

    /// Guarda os bounds atuais (do mini) em `miniBounds` no estado: o
    /// `remember()` fiel ao sair/fechar e, durante o gesto, no máximo
    /// uma vez a cada 350 ms (o debounce de 350 ms do host fiel virou
    /// throttle aqui; ao sair/fechar a gravação é sempre feita).
    pub fn lembrar_bounds(
        &self,
        janela: &tauri::WebviewWindow,
        dir: &str,
    ) -> Result<(), String> {
        match crate::limites_logicos_da_janela(&janela.as_ref().window()) {
            Some(bounds) => {
                let aberta = self.aberta.lock().unwrap_or_else(|e| e.into_inner()).get(janela.label()).copied();
                gravar_mini(dir, Some(com_a_base_fixa(bounds, aberta.unwrap_or(bounds.height))), None)
            }
            None => Ok(()),
        }
    }

    /// Lembra os bounds do mini se o último lembrete faz 350 ms ou mais.
    pub fn lembrar_se_devido(&self, janela: &tauri::WebviewWindow, dir: &str) {
        let rotulo = janela.label();
        if let Some(b) = crate::limites_logicos_da_janela(&janela.as_ref().window()) {
            self.tamanho
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .entry(rotulo.to_string())
                .or_default()
                .notar((b.width, b.height), Instant::now());
        }
        let devido = {
            let mut mapa = self.ultimo_lembrete.lock().unwrap_or_else(|e| e.into_inner());
            let agora = Instant::now();
            match mapa.get(rotulo) {
                Some(ultimo) if agora.duration_since(*ultimo) < Duration::from_millis(350) => false,
                _ => {
                    mapa.insert(rotulo.to_string(), agora);
                    true
                }
            }
        };
        if devido {
            let _ = self.lembrar_bounds(janela, dir);
        }
    }
}

/// O mínimo fora do mini por janela: a config da principal (720×650) e
/// o builder da lateral solta (240×240) — os únicos valores que este
/// app passa a `set_min_size`/`min_inner_size` fora do modo mini.
fn minimo_padrao(rotulo: &str) -> (f64, f64) {
    if rotulo == ROTULO_LATERAL {
        (240.0, 240.0)
    } else {
        (720.0, 650.0)
    }
}

/// Áreas úteis e primária agora (as entradas do `resolver_mini` fiel e do
/// reconciliador de eventos de monitor em runtime).
pub(crate) fn areas_e_primaria(app: &AppHandle) -> (Vec<geometria::AreaUtil>, Option<geometria::AreaUtil>) {
    let areas: Vec<geometria::AreaUtil> = app
        .available_monitors()
        .map(|monitores| monitores.iter().map(crate::area_util).collect())
        .unwrap_or_default();
    let primaria = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|monitor| crate::area_util(&monitor));
    (areas, primaria)
}

/// Os campos mini persistidos no `estado.json` da casca (as chaves
/// `miniBounds`/`miniAlwaysOnTop` do `saveState` fiel): o topo vale
/// ligado por padrão — só o `false` explícito desliga (`!== false`).
fn mini_salvo(dir: &str) -> (Option<geometria::Limites>, bool) {
    let Ok(texto) = crate::config::ler_texto_com_retry(Path::new(&format!("{dir}/estado.json"))) else {
        return (None, true);
    };
    let (bounds, topo) = geometria::mini_do_estado(&texto);
    (bounds, topo != Some(false))
}

/// Grava `miniBounds` e/ou `miniAlwaysOnTop` no `estado.json` sem tocar
/// o resto (o `state = {...state, ...patch}; persist()` fiel), pela mesma
/// escrita atômica do save do renderer.
fn gravar_mini(
    dir: &str,
    bounds: Option<geometria::Limites>,
    topo: Option<bool>,
) -> Result<(), String> {
    let _vez = crate::config_corrompida::trava_estado();
    let caminho = format!("{dir}/estado.json");
    /* Erro de leitura que não seja NotFound recusa o save: fingir "{}"
       aqui regravava o estado só com o mini, apagando o resto — o
       transitório do Windows na troca atômica virava perda de dados. */
    let texto = match crate::config::ler_texto_com_retry(Path::new(&caminho)) {
        Ok(texto) => texto,
        Err(erro) if erro.kind() == std::io::ErrorKind::NotFound => "{}".to_string(),
        Err(erro) => {
            return Err(format!(
                "casca_mini_modo: recebido miniBounds={bounds:?} miniAlwaysOnTop={topo:?}; esperado ler o estado em {caminho:?} antes de gravar: {erro}"
            ));
        }
    };
    let fundido = geometria::mesclar_mini_no_estado(&texto, bounds, topo)?;
    crate::config::gravar_atomico(Path::new(&caminho), fundido.as_bytes()).map_err(|e| {
        format!(
            "casca_mini_modo: recebido miniBounds={bounds:?} miniAlwaysOnTop={topo:?}; esperado estado gravando em {caminho}: {e}"
        )
    })
}

fn numero_json_js(valor: f64) -> serde_json::Value {
    if valor.is_finite() && valor.fract() == 0.0 && valor.abs() < 9_007_199_254_740_992.0 {
        serde_json::Value::from(valor as i64)
    } else {
        serde_json::json!(valor)
    }
}

fn area_json_js(area: geometria::AreaUtil) -> serde_json::Value {
    serde_json::json!({
        "x": numero_json_js(area.x),
        "y": numero_json_js(area.y),
        "width": numero_json_js(area.width),
        "height": numero_json_js(area.height),
    })
}

fn alvo_mini_json(colocada: &geometria::MiniColocada) -> serde_json::Value {
    match (colocada.x, colocada.y) {
        (Some(x), Some(y)) => serde_json::json!({
            "x": numero_json_js(x),
            "y": numero_json_js(y),
            "width": numero_json_js(colocada.width),
            "height": numero_json_js(colocada.height),
        }),
        _ => serde_json::json!({
            "width": numero_json_js(colocada.width),
            "height": numero_json_js(colocada.height),
        }),
    }
}

/// A entrada fiel do modo mini (`mini-mode-host.cjs:174` → `main.cjs:211`):
/// área `janela`, nível `info`, frase e o campo `miniPlacement` com o alvo e
/// a área útil em JSON compacto como o `JSON.stringify` fiel.
fn entrada_mini_ligado(
    colocada: &geometria::MiniColocada,
    work_area: Option<geometria::AreaUtil>,
) -> (&'static str, &'static str, String, Vec<crate::desklog::CampoLog>) {
    let work_area_json = match work_area {
        Some(area) => area_json_js(area),
        None => serde_json::Value::Null,
    };
    let placement = serde_json::json!({
        "target": alvo_mini_json(colocada),
        "workArea": work_area_json,
    })
    .to_string();
    (
        "janela",
        "info",
        format!("modo mini ligado ({}×{})", colocada.width, colocada.height),
        vec![crate::desklog::CampoLog {
            nome: "miniPlacement".to_string(),
            valor: serde_json::Value::String(placement),
        }],
    )
}

fn registrar_mini_ligado(
    dir: &str,
    colocada: &geometria::MiniColocada,
    work_area: Option<geometria::AreaUtil>,
) {
    let (area_log, level_log, mensagem_log, campos_log) = entrada_mini_ligado(colocada, work_area);
    crate::desklog::anexar_entrada_com_campos(dir, area_log, level_log, &mensagem_log, &campos_log);
}

/// A saída fiel do modo mini (`mini-mode-host.cjs:203` → `main.cjs:211`).
fn entrada_mini_desligado() -> (&'static str, &'static str, &'static str) {
    ("janela", "info", "modo mini desligado")
}

pub(crate) fn registrar_mini_desligado(dir: &str) {
    let (area_log, level_log, mensagem_log) = entrada_mini_desligado();
    crate::desklog::anexar_entrada(dir, area_log, level_log, mensagem_log);
}

/// Entra no mini (o `runEnter` fiel): sai de tela cheia/maximizada,
/// fotografa os bounds normais, baixa o mínimo para 300×360 ANTES do
/// tamanho novo e encolhe para o `resolver_mini` com o topo persistido.
fn entrar_no_mini(
    app: &AppHandle,
    alvo: &tauri::WebviewWindow,
    rotulo: &str,
    salvo: Option<geometria::Limites>,
    topo: bool,
    estado: &EstadoMini,
) -> Result<(), String> {
    if estado.ligado(rotulo) {
        return Ok(());
    }
    let maximizada = alvo.is_maximized().unwrap_or(false);
    let tela_cheia = alvo.is_fullscreen().unwrap_or(false);
    let topo_antes = alvo.is_always_on_top().unwrap_or(false);
    if tela_cheia {
        alvo.set_fullscreen(false).map_err(|e| {
            format!("casca_mini_modo: recebido pedido de ligar na janela {rotulo} em tela cheia; esperado sair da tela cheia: {e}")
        })?;
    }
    /* No macOS sair do ampliado é uma animação que termina depois e desfaz o
       tamanho do mini; mudar o tamanho já basta para deixar de ser ampliada. */
    if maximizada && !cfg!(target_os = "macos") {
        alvo.unmaximize().map_err(|e| {
            format!("casca_mini_modo: recebido pedido de ligar na janela {rotulo} maximizada; esperado desmaximizar: {e}")
        })?;
    }
    let Some(bounds) = crate::limites_logicos_da_janela(&alvo.as_ref().window()) else {
        return Err(format!(
            "Modo mini: a janela não tem limites válidos (recebido posição/tamanho ilegíveis da janela {rotulo}; esperado outer_position/inner_size legíveis com tamanho positivo)."
        ));
    };
    let (areas, primaria) = areas_e_primaria(app);
    let colocada = geometria::resolver_mini(&areas, primaria, Some(bounds), salvo);
    let escala = alvo.scale_factor().unwrap_or(1.0);
    /* O mínimo cai antes do tamanho: com 720×650 a janela não encolhia. */
    alvo.set_min_size(Some(tauri::LogicalSize::new(
        geometria::MINI_MIN_LARGURA,
        geometria::MINI_MIN_ALTURA,
    )))
    .map_err(|e| {
        format!("casca_mini_modo: recebido pedido de ligar na janela {rotulo}; esperado mínimo 300×360 aceito: {e}")
    })?;
    /* `colocada` é de moldura; com a faixa opaca do macOS o
       `set_size` (conteúdo) desconta a delta da moldura. */
    let altura_interna = ((colocada.height * escala) as u32)
        .saturating_sub(crate::delta_da_moldura(alvo));
    alvo.set_size(tauri::PhysicalSize::new(
        (colocada.width * escala) as u32,
        altura_interna,
    ))
    .map_err(|e| {
        format!("casca_mini_modo: recebido pedido de ligar na janela {rotulo} com tamanho {}×{}; esperado tamanho aceito: {e}", colocada.width as i32, colocada.height as i32)
    })?;
    if let (Some(x), Some(y)) = (colocada.x, colocada.y) {
        alvo.set_position(tauri::PhysicalPosition::new(
            (x * escala) as i32,
            (y * escala) as i32,
        ))
        .map_err(|e| {
            format!("casca_mini_modo: recebido pedido de ligar na janela {rotulo} em ({x}, {y}); esperado posição aceita: {e}")
        })?;
    }
    alvo.set_always_on_top(topo).map_err(|e| {
        format!("casca_mini_modo: recebido pedido de ligar na janela {rotulo} com sempre-no-topo={topo}; esperado topo aceito: {e}")
    })?;
    /* A foto é a da pessoa: ampliada, vale o último tamanho normal; encaixada
       numa tela menor, o que ela tinha antes. */
    let bounds = if maximizada && cfg!(target_os = "macos") {
        geometria::ler_guardados(&crate::dir_casca()).unwrap_or(bounds)
    } else if rotulo == ROTULO_PRINCIPAL {
        app.try_state::<EstadoEncaixe>().map_or(bounds, |encaixe| encaixe.para_salvar(bounds))
    } else {
        bounds
    };
    estado
        .antes
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .insert(
            rotulo.to_string(),
            AntesMini { bounds, maximizada, tela_cheia, sempre_topo: topo_antes },
        );
    estado.fixar_tamanho(rotulo, (colocada.width, colocada.height));
    /* main.cjs:211 → mini-mode-host.cjs:174: a entrada no mini vai ao log fiel. */
    let work_area = salvo
        .and_then(|g| geometria::maior_interseccao(g, &areas))
        .or_else(|| geometria::area_escolhida(Some(bounds), &areas, primaria));
    registrar_mini_ligado(&crate::dir_casca(), &colocada, work_area);
    diag!("[casca-mini] modo mini ligado ({}×{})", colocada.width as i32, colocada.height as i32);
    Ok(())
}

/// Sai do mini (o `leave` fiel): lembra os bounds do mini, devolve a
/// janela à foto de antes (com o resgate de tela do `resgatar_normais`)
/// e restaura topo, mínimo, maximizada e tela cheia nessa ordem.
fn sair_do_mini(
    app: &AppHandle,
    alvo: &tauri::WebviewWindow,
    rotulo: &str,
    dir: &str,
    estado: &EstadoMini,
) -> Result<(), String> {
    let Some(antes) = estado.encerrar(rotulo) else {
        return Ok(());
    };
    /* O lembrete não impede a volta: disco cheio não segura a janela. */
    let _ = estado.lembrar_bounds(alvo, dir);
    estado.aberta.lock().unwrap_or_else(|e| e.into_inner()).remove(rotulo);
    let (areas, primaria) = areas_e_primaria(app);
    let restaurados = geometria::caber_na_tela(geometria::resgatar_normais(antes.bounds, &areas, primaria), &areas);
    if let Some(encaixe) = app.try_state::<EstadoEncaixe>().filter(|_| rotulo == ROTULO_PRINCIPAL) {
        let mudou = !geometria::quase_iguais(restaurados, antes.bounds);
        encaixe.lembrar(restaurados, mudou.then_some(antes.bounds));
    }
    let escala = alvo.scale_factor().unwrap_or(1.0);
    alvo.set_always_on_top(antes.sempre_topo).map_err(|e| {
        format!("casca_mini_modo: recebido pedido de desligar na janela {rotulo}; esperado restaurar sempre-no-topo={}: {e}", antes.sempre_topo)
    })?;
    /* `restaurados` é de moldura (a foto de antes); com a faixa
       opaca do macOS o `set_size` (conteúdo) desconta a delta. */
    let altura_interna = ((restaurados.height * escala) as u32)
        .saturating_sub(crate::delta_da_moldura(alvo));
    alvo.set_size(tauri::PhysicalSize::new(
        (restaurados.width * escala) as u32,
        altura_interna,
    ))
    .map_err(|e| {
        format!("casca_mini_modo: recebido pedido de desligar na janela {rotulo} com tamanho {}×{}; esperado tamanho aceito: {e}", restaurados.width as i32, restaurados.height as i32)
    })?;
    alvo.set_position(tauri::PhysicalPosition::new(
        (restaurados.x * escala) as i32,
        (restaurados.y * escala) as i32,
    ))
    .map_err(|e| {
        format!("casca_mini_modo: recebido pedido de desligar na janela {rotulo} em ({}, {}); esperado posição aceita: {e}", restaurados.x as i32, restaurados.y as i32)
    })?;
    let (min_largura, min_altura) = minimo_padrao(rotulo);
    alvo.set_min_size(Some(tauri::LogicalSize::new(min_largura, min_altura)))
        .map_err(|e| {
            format!("casca_mini_modo: recebido pedido de desligar na janela {rotulo}; esperado mínimo {min_largura}×{min_altura} aceito: {e}")
        })?;
    if antes.maximizada {
        alvo.maximize().map_err(|e| {
            format!("casca_mini_modo: recebido pedido de desligar na janela {rotulo} maximizada; esperado remaximizar: {e}")
        })?;
    }
    if antes.tela_cheia {
        alvo.set_fullscreen(true).map_err(|e| {
            format!("casca_mini_modo: recebido pedido de desligar na janela {rotulo} em tela cheia; esperado voltar à tela cheia: {e}")
        })?;
    }
    /* main.cjs:211 → mini-mode-host.cjs:203: a saída do mini vai ao log fiel. */
    registrar_mini_desligado(dir);
    diag!("[casca-mini] modo mini desligado");
    Ok(())
}

/// O modo mini da janela que chamou (R6): espelho do canal `mini-mode`
/// do host fiel — `{on?, alwaysOnTop?}` liga/desliga/alterna o pino e
/// devolve `{on, alwaysOnTop}` sempre estruturado (nunca vazio: é o
/// vazio que fazia o renderer acreditar no mini fantasma). O pino é
/// persistido antes de ligar, como no fiel.
#[tauri::command]
pub fn casca_mini_modo(
    app: AppHandle,
    janela: tauri::Window,
    estado: tauri::State<'_, std::sync::Arc<EstadoMini>>,
    pedido: Option<PedidoMini>,
) -> Result<EstadoMiniResposta, String> {
    let alvo = janela_do_comando(&app, janela.label())?;
    let rotulo = alvo.label().to_string();
    let dir = crate::dir_casca();
    let (salvo_bounds, salvo_topo) = mini_salvo(&dir);
    let pedido = pedido.unwrap_or(PedidoMini { on: None, always_on_top: None, height: None });
    let mut topo = salvo_topo;
    if let Some(valor) = pedido.always_on_top {
        gravar_mini(&dir, None, Some(valor))?;
        if estado.ligado(&rotulo) {
            alvo.set_always_on_top(valor).map_err(|e| {
                format!("casca_mini_modo: recebido alwaysOnTop={valor} com o mini ligado na janela {rotulo}; esperado topo aceito: {e}")
            })?;
        }
        topo = valor;
    }
    match pedido.on {
        Some(true) => entrar_no_mini(&app, &alvo, &rotulo, salvo_bounds, topo, estado.inner())?,
        Some(false) => sair_do_mini(&app, &alvo, &rotulo, &dir, estado.inner())?,
        None => {}
    }
    if let Some(altura) = pedido.height.filter(|valor| valor.is_finite() && estado.ligado(&rotulo)) {
        recolher_mini(&alvo, estado.inner(), altura)?;
    }
    Ok(EstadoMiniResposta { on: estado.ligado(&rotulo), always_on_top: topo })
}

/// Rótulo da janela principal da casca.
pub const ROTULO_PRINCIPAL: &str = "principal";

/// A janela que um comando de casca deve afetar, dado o rótulo de quem
/// chamou (B.11 fatia 16): o título e o zoom são por janela, como o
/// `webFrame.setZoomFactor` e o título da página são por webContents
/// na 1.5.3 — a lateral solta é a única outra janela viva, e comando
/// dela não pode pintar na principal. Qualquer outro chamador vale a
/// principal (o comportamento anterior a esta fatia).
pub fn rotulo_para_comando(rotulo_chamador: &str) -> &'static str {
    if rotulo_chamador == ROTULO_LATERAL {
        ROTULO_LATERAL
    } else {
        ROTULO_PRINCIPAL
    }
}

/// A janela afetada pelo comando: a do chamador quando ela é a lateral
/// solta; senão a principal (com o fallback de `janela_principal`).
fn janela_do_comando(
    app: &AppHandle,
    rotulo_chamador: &str,
) -> Result<tauri::WebviewWindow, String> {
    if let Some(janela) = app.get_webview_window(rotulo_para_comando(rotulo_chamador)) {
        return Ok(janela);
    }
    janela_principal(app)
}

/// A janela da casca: a rotulada `principal` ou a primeira que existir.
fn janela_principal(app: &AppHandle) -> Result<tauri::WebviewWindow, String> {
    if let Some(janela) = app.get_webview_window("principal") {
        return Ok(janela);
    }
    app.webview_windows()
        .into_values()
        .next()
        .ok_or_else(|| "casca_janela: nenhuma janela aberta; esperado a janela principal.".to_string())
}

/// Título nativo da janela (o texto que o Dock e `Cmd+Tab` mostram).
/// Vale para a janela que chamou (B.11 fatia 16): a lateral solta
/// recebe o título do painel dela, a principal o "Summa — matéria".
#[tauri::command]
pub fn casca_titulo(app: AppHandle, janela: tauri::Window, titulo: String) -> Result<(), String> {
    let limpo = titulo.trim();
    if limpo.is_empty() || limpo.len() > 200 {
        return Err(format!(
            "casca_titulo: recebido título de {} caracteres; esperado texto de 1 a 200 caracteres.",
            limpo.len()
        ));
    }
    janela_do_comando(&app, janela.label())?
        .set_title(limpo)
        .map_err(|e| format!("casca_titulo: recebido título {limpo:?}; esperado janela aceitando: {e}"))
}

/// Rasteriza o recorte CSS da janela principal como PNG (data URL):
/// o `capturePage` da vista do applet no host fiel, que entregava a
/// página inteira do quadro GeoGebra (painel Álgebra incluído) sem
/// permissão nenhuma. Primeiro o snapshot da própria webview
/// (`vista.rs`: takeSnapshot/CapturePreview/WebKitGTK, sem WindowServer
/// nem pedido de Gravação de Tela); se ele falhar, a reserva
/// ScreenCaptureKit do Conferir — só com a permissão já concedida,
/// nunca pedindo — e, por fim, erro nomeado para o chamador cair no
/// canvas do applet. Retângulo inválido é recusado com o recebido e
/// o esperado.
#[tauri::command]
pub async fn casca_ggb_capturar_vista(
    app: AppHandle,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    viewport_height: f64,
    viewport_width: f64,
) -> Result<String, String> {
    let (x, y, width, height) = retangulo_da_vista_valido(x, y, width, height)?;
    if !viewport_height.is_finite() || viewport_height <= 0.0 {
        return Err(format!(
            "casca_ggb_capturar_vista: recebido viewportHeight={viewport_height}; esperado número finito maior que zero (window.innerHeight do renderer)."
        ));
    }
    if !viewport_width.is_finite() || viewport_width <= 0.0 {
        return Err(format!(
            "casca_ggb_capturar_vista: recebido viewportWidth={viewport_width}; esperado número finito maior que zero (window.innerWidth do renderer). \
             A largura deriva o zoom do snapshot sem o inset da barra de título transparente."
        ));
    }
    let janela = janela_principal(&app)?;
    let escala = janela.scale_factor().unwrap_or(1.0);
    if !escala.is_finite() || escala <= 0.0 {
        return Err(format!(
            "casca_ggb_capturar_vista: recebido fator de escala {escala}; esperado número finito maior que zero."
        ));
    }
    let tamanho = janela
        .outer_size()
        .map_err(|erro| format!("casca_ggb_capturar_vista: tamanho da janela falhou: {erro}"))?;
    let conteudo = janela
        .inner_size()
        .map_err(|erro| format!("casca_ggb_capturar_vista: tamanho do conteúdo falhou: {erro}"))?;
    let largura_logica = tamanho.width as f64 / escala;
    let altura_logica = tamanho.height as f64 / escala;
    // O retângulo CSS nasce no topo do viewport; a imagem capturada é
    // a superfície do frame (com a barra de título do sistema no
    // topo). O deslocamento entre os dois espaços é a altura da barra
    // — e quem a mede, na captura, é a diferença entre a altura lógica
    // da imagem e a do viewport que o renderer mandou (`innerHeight`):
    // medida na prova, são 32 pt; as geometrias do Tauri e do AppKit
    // não enxergam o inset (moldura, conteúdo e webview iguais).
    let recorte = (x, y, width, height);
    let conteudo_logico = (
        conteudo.width as f64 / escala,
        conteudo.height as f64 / escala,
    );
    diag!("[ggb-vista] rect-css={x:.0},{y:.0} {width:.0}x{height:.0} viewport={viewport_height:.0}x{viewport_width:.0} outer={} inner={} escala={escala:.2}", tamanho.height, conteudo.height);
    // GGB-03: primeiro o snapshot da própria webview, sem permissão
    // (o `capturePage` fiel); a reserva ScreenCaptureKit só entra com
    // a permissão já concedida e nunca pede a do sistema.
    let bytes = match crate::vista::capturar_snapshot_vista(
        &janela,
        recorte,
        viewport_width,
        conteudo_logico,
    )
    .await
    {
        Ok(bytes) => bytes,
        Err(erro_snapshot) => {
            diag!("[ggb-vista] snapshot falhou: {erro_snapshot}");
            capturar_via_sck_se_autorizado(
                escala,
                largura_logica,
                altura_logica,
                viewport_height,
                recorte,
            )
            .await
            .map_err(|erro_sck| {
                format!(
                    "casca_ggb_capturar_vista: snapshot falhou ({erro_snapshot}); \
                     reserva ScreenCaptureKit: {erro_sck}"
                )
            })?
        }
    };
    crate::conferir::validar_png(&bytes, "casca_ggb_capturar_vista: a captura não virou PNG válido")?;
    Ok(format!("data:image/png;base64,{}", crate::base64_codificar(&bytes)))
}

/// A reserva ScreenCaptureKit do shot (GGB-03): no macOS, só com a
/// permissão já concedida (sem pedir — o `capturePage` fiel não pedia
/// e o snapshot é o caminho normal); fora dele, erro nomeado para o
/// chamador cair no canvas do applet.
async fn capturar_via_sck_se_autorizado(
    escala: f64,
    largura_logica: f64,
    altura_logica: f64,
    viewport_height: f64,
    recorte: (f64, f64, f64, f64),
) -> Result<Vec<u8>, String> {
    #[cfg(target_os = "macos")]
    {
        if !crate::conferir::mundo::permissao_ja_concedida() {
            return Err(
                "sem permissão de Gravação de Tela já concedida; esperado o snapshot \
                 da webview ou o canvas do applet."
                    .to_string(),
            );
        }
        tauri::async_runtime::spawn_blocking(move || {
            capturar_recorte_da_vista(
                escala,
                largura_logica,
                altura_logica,
                viewport_height,
                recorte,
            )
        })
        .await
        .map_err(|erro| {
            format!("casca_ggb_capturar_vista: a tarefa de captura falhou: {erro}")
        })?
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (escala, largura_logica, altura_logica, viewport_height, recorte);
        Err("reserva ScreenCaptureKit só existe no macOS; esperado o snapshot da \
             webview ou o canvas do applet."
            .to_string())
    }
}

/// O retângulo CSS da vista (x/y/width/height) como o chamador mandou,
/// ou o erro com o recebido e o esperado (NaN, infinito e tamanho
/// zerado/negativo não rasterizam nada).
pub fn retangulo_da_vista_valido(
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<(f64, f64, f64, f64), String> {
    if x.is_finite() && y.is_finite() && width.is_finite() && height.is_finite() && width > 0.0 && height > 0.0 {
        Ok((x, y, width, height))
    } else {
        Err(format!(
            "casca_ggb_capturar_vista: recebido x={x} y={y} width={width} height={height}; esperado retângulo CSS finito com width/height > 0 (o retângulo do quadro do applet)."
        ))
    }
}

#[cfg(target_os = "macos")]
fn capturar_recorte_da_vista(
    escala: f64,
    largura_logica: f64,
    altura_logica: f64,
    altura_viewport_logica: f64,
    recorte: (f64, f64, f64, f64),
) -> Result<Vec<u8>, String> {
    crate::conferir::mundo::capturar_recorte_proprio(
        escala,
        largura_logica,
        altura_logica,
        altura_viewport_logica,
        recorte,
    )
}

#[cfg(not(target_os = "macos"))]
fn capturar_recorte_da_vista(
    _escala: f64,
    _largura_logica: f64,
    _altura_logica: f64,
    _altura_viewport_logica: f64,
    _recorte: (f64, f64, f64, f64),
) -> Result<Vec<u8>, String> {
    Err("casca_ggb_capturar_vista: a reserva ScreenCaptureKit só existe no macOS; esperado o snapshot da webview ou o canvas do applet.".to_string())
}

/// Valida a escala pedida (uma das cinco da acessibilidade).
pub fn escala_valida(escala: f64) -> Result<f64, String> {
    if ESCALAS.iter().any(|e| (e - escala).abs() < f64::EPSILON) {
        Ok(escala)
    } else {
        Err(format!(
            "casca_zoom: recebido escala {escala}; esperado uma de {ESCALAS:?}."
        ))
    }
}

#[tauri::command]
pub fn casca_zoom(app: AppHandle, janela: tauri::Window, escala: f64) -> Result<f64, String> {
    let escala = escala_valida(escala)?;
    janela_do_comando(&app, janela.label())?
        .set_zoom(escala)
        .map_err(|e| format!("casca_zoom: recebido escala {escala}; esperado webview aceitando: {e}"))?;
    Ok(escala)
}

#[tauri::command]
pub fn casca_badge(app: AppHandle, n: i64) -> Result<(), String> {
    if n < 0 {
        return Err(format!(
            "casca_badge: recebido contagem {n}; esperado inteiro maior ou igual a zero."
        ));
    }
    let contagem = if n == 0 { None } else { Some(n) };
    janela_principal(&app)?
        .set_badge_count(contagem)
        .map_err(|e| format!("casca_badge: recebido contagem {n}; esperado janela aceitando: {e}"))
}

fn esquema_permitido(url: &str) -> bool {
    url.starts_with("https://")
}

/* `TEST_MODE` da 1.5.3 é exatamente `DESK_TEST=1` no processo principal
   (`main.cjs:90`); o renderer não tem IPC que o ligue. Como nela, a
   dispensa vale só para o `open-external` genérico — link do applet confirma
   mesmo em teste (`link-confirm-host.cjs` + `main.cjs:339-346`). */
fn modo_teste_link_externo_de(valor: Option<&str>) -> bool {
    valor == Some("1")
}

#[cfg(debug_assertions)]
fn modo_teste_link_externo() -> bool {
    modo_teste_link_externo_de(std::env::var("DESK_TEST").ok().as_deref())
}

#[cfg(not(debug_assertions))]
fn modo_teste_link_externo() -> bool {
    false
}

#[tauri::command]
pub async fn casca_abrir_externo(
    janela: tauri::WebviewWindow,
    url: String,
    label: Option<String>,
    applet: Option<bool>,
) -> Result<(), String> {
    let modo_teste = modo_teste_link_externo();
    abrir_externo_confirmado(
        &url, label.as_deref(), applet == Some(true), modo_teste,
        |detalhe| confirmar_link_nativo(&janela, detalhe),
        |url| {
            if janela.app_handle().get_webview_window(janela.label()).is_some() {
                abrir_url_externa(url)?;
            }
            Ok(())
        },
    ).await
}

fn validar_url_externa(url: &str) -> Result<reqwest::Url, String> {
    if url.len() <= 2048 && esquema_permitido(url) {
        if let Ok(parsed) = reqwest::Url::parse(url) {
            return Ok(parsed);
        }
    }
    Err("casca_abrir_externo: esperado URL https:// de até 2048 caracteres.".to_string())
}

fn destino_conhecido(url: &reqwest::Url) -> bool {
    if url.scheme() != "https" || !url.username().is_empty() || url.password().is_some() {
        return false;
    }
    let caminho = url.path().to_ascii_lowercase();
    if ["%2f", "%5c", "%2e"].iter().any(|escape| caminho.contains(escape)) {
        return false;
    }
    matches!(url.as_str(),
        "https://github.com/xournalpp/xournalpp/releases/latest"
        | "https://opencode.ai/console"
        | "https://opencode.ai/v2/docs/"
    ) || (url.host_str() == Some("github.com") && url.port().is_none()
        && url.path().starts_with("/FariaDev/summa/releases/"))
}

fn detalhe_link(url: &reqwest::Url, label: Option<&str>) -> String {
    let mut host = url.host_str().unwrap_or_default().to_string();
    if let Some(porta) = url.port() {
        host.push_str(&format!(":{porta}"));
    }
    let caminho = url.query().map_or_else(|| url.path().to_string(), |q| format!("{}?{q}", url.path()));
    let caminho = crate::texto_js::trecho_utf16(&caminho, 200);
    let mut detalhe = format!("{host}\n{caminho}");
    let limpo: String = label.unwrap_or_default().chars().filter(|c| {
        !c.is_control() && !matches!(c, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
    }).collect();
    let limpo = crate::texto_js::trecho_utf16(&crate::texto_js::normalizar_espacos_js(&limpo), 200);
    if !limpo.is_empty() {
        detalhe.push('\n');
        detalhe.push_str(&limpo);
    }
    detalhe
}

async fn abrir_externo_confirmado<F: std::future::Future<Output = bool>>(
    url: &str,
    label: Option<&str>,
    applet: bool,
    modo_teste: bool,
    confirmar: impl FnOnce(String) -> F,
    abrir: impl FnOnce(&str) -> Result<(), String>,
) -> Result<(), String> {
    let parsed = validar_url_externa(url)?;
    let dispensa_confirmacao = !applet && (modo_teste || destino_conhecido(&parsed));
    if !dispensa_confirmacao && !confirmar(detalhe_link(&parsed, label)).await {
        return Ok(());
    }
    /* Endurecimento sobre `open-external-host.mts:103,105`: abre `parsed.as_str()`
       para que o SO/navegador receba exatamente a URL normalizada e exibida. */
    abrir(parsed.as_str())
}

async fn confirmar_link_nativo(janela: &tauri::WebviewWindow, detalhe: String) -> bool {
    let (titulo, cancelar, abrir) = if crate::idioma_resolvido_do_processo() == "en" {
        ("Open this link?", "Cancel", "Open")
    } else {
        ("Abrir este link?", "Cancelar", "Abrir")
    };
    let resultado = dialogo_confirmar_nativo(titulo.into(), detalhe, cancelar.into(), abrir.into(), Some(janela.clone())).await;
    interpretar_clique_confirmacao(rotulo_do_resultado_confirmacao(&resultado), abrir)
}

#[tauri::command]
pub fn casca_opencode_abrir_console() -> Result<(), String> {
    abrir_url_externa("https://opencode.ai/auth")
}

fn abrir_url_externa(url: &str) -> Result<(), String> {
    crate::abrir_so::abrir_url(url)
        .map_err(|e| format!("casca_abrir_externo: esperado abertura pelo sistema: {e}"))
}

/// O resultado de um diálogo de arquivo: o caminho escolhido (ou `null` ao
/// cancelar) e se ele veio do painel nativo ou da costura de prova
/// (`SUMMA_NATIVO_CASCA_ESCOLHA`, o caminho configurado dos harnesses).
#[derive(Debug, Serialize)]
pub struct Escolha {
    pub caminho: Option<String>,
    pub nativo: bool,
}

/// Valida a costura de prova para o tipo pedido: mesmo arquivo que o
/// diálogo devolveria, sem abrir painel (só nos harnesses, por ambiente).
fn escolha_da_costura(tipo: &str) -> Option<Option<String>> {
    let bruto = crate::prova_envs::casca_escolha()
        .filter(|v| !v.trim().is_empty())?;
    let caminho = Path::new(&bruto);
    let ext = caminho.extension().and_then(|x| x.to_str()).unwrap_or("");
    let valido = match tipo {
        "pdf" => caminho.is_file() && ext.eq_ignore_ascii_case("pdf"),
        "xopp" => caminho.is_file() && ext.eq_ignore_ascii_case("xopp"),
        "pasta" | "pasta-criar" => caminho.is_dir(),
        "executavel" => caminho.is_file(),
        // Salvar: o alvo ainda não existe (é o arquivo a gravar); vale o
        // caminho absoluto `.md` ou `.txt` que o `casca_exportar_chat` gravaria.
        "salvar" => caminho.is_absolute() && crate::estudo::extensao_de_exportacao(caminho),
        "mesa-materia" => caminho.is_file() && ext.eq_ignore_ascii_case("mesa-materia"),
        _ => false,
    };
    diag!("[casca-dialogo] tipo={tipo} via=costura caminho={bruto} valido={valido}");
    Some(if valido { Some(bruto) } else { None })
}

/* Rótulo fiel do filtro `.mesa-materia` (`backup.fileFilter` do locale):
   quem chama passa o texto do locale vigente; sem rótulo, vale o pt-BR. */
fn rotulo_filtro_materia(rotulo: Option<&str>) -> String {
    match rotulo {
        Some(texto) if !texto.trim().is_empty() => texto.to_string(),
        _ => "Matéria da Summa".to_string(),
    }
}

/* Só o tipo de pasta do backup nasce com criar-pasta-nova, como o
   `createDirectory` fiel do `backup-pick-folder`. */
fn dialogo_permite_criar_pasta(tipo: &str) -> bool {
    tipo == "pasta-criar"
}

/// Abre o painel nativo do tipo pedido e devolve o caminho (ou `null`).
fn escolher_nativo(
    app: &AppHandle,
    tipo: &str,
    titulo: Option<&str>,
    filtro: Option<&str>,
) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let dialogo = app.dialog().file();
    let dialogo = match titulo.filter(|t| !t.trim().is_empty()) {
        Some(t) => dialogo.set_title(t),
        None => dialogo,
    };
    let escolhido = match tipo {
        "pdf" => dialogo.add_filter("PDF", &["pdf"]).blocking_pick_file(),
        "xopp" => dialogo.add_filter("Xournal++", &["xopp"]).blocking_pick_file(),
        "pasta" => dialogo.blocking_pick_folder(),
        "pasta-criar" => {
            let dialogo = if dialogo_permite_criar_pasta(tipo) {
                dialogo.set_can_create_directories(true)
            } else {
                dialogo
            };
            dialogo.blocking_pick_folder()
        }
        "executavel" => dialogo.blocking_pick_file(),
        "salvar" => dialogo.add_filter("Markdown", &["md"]).blocking_save_file(),
        "mesa-materia" => dialogo
            .add_filter(rotulo_filtro_materia(filtro), &["mesa-materia"])
            .blocking_pick_file(),
        _ => {
            return Err(format!(
                "casca_escolher: recebido tipo {tipo:?}; esperado \"pdf\", \"xopp\", \"pasta\", \"pasta-criar\", \"executavel\", \"salvar\" ou \"mesa-materia\"."
            ))
        }
    };
    Ok(escolhido.map(|p| match p {
        tauri_plugin_dialog::FilePath::Path(caminho) => caminho.to_string_lossy().into_owned(),
        tauri_plugin_dialog::FilePath::Url(url) => url.to_string(),
    }))
}

pub(crate) fn registrar_concessao_escolha(
    concessoes: &crate::concessoes::EstadoConcessoes,
    tipo: &str,
    campo: Option<&str>,
    caminho: Option<&str>,
    nativo: bool,
) {
    let Some(caminho) = caminho.filter(|c| !c.trim().is_empty()) else {
        return;
    };
    if tipo == "pasta" && campo == Some("primeira") {
        /* Picker nativo é a única fonte que pode entregar a pasta da
           primeira abertura: a costura de prova não cria pasta via
           `casca_primeira_preparar` (mesma regra M1 do backup). */
        if nativo {
            concessoes.entregar_pasta_primeira(caminho);
        }
        return;
    }
    if tipo == "pasta-criar" && campo == Some("backup") {
        if nativo {
            /* Picker nativo de backup alimenta a allowlist durável do fluxo
               (`pacote.rs`/F4) e o token de uso único de `casca_copia_guardar_destino`
               (S2-F/M1); a costura de prova (`nativo=false`) não autoriza nenhum dos dois. */
            concessoes.conceder_pasta_fluxo("backup", caminho);
            concessoes.conceder_pasta_backup(caminho);
        }
        return;
    }
    if tipo == "mesa-materia" && campo == Some("pacote") {
        if nativo {
            concessoes.conceder_pacote(caminho);
        }
        return;
    }
    if tipo == "pasta" && campo == Some("promocao") {
        if nativo {
            /* Só o diálogo nativo entrega a pasta-mãe da promoção (F6a/A2);
               a costura de prova não autoriza escrita no host. */
            concessoes.conceder_pasta_fluxo("promocao", caminho);
        }
        return;
    }
    if tipo == "xopp" {
        concessoes.conceder_xopp(caminho);
        return;
    }
    if tipo == "pasta" || tipo == "pasta-criar" {
        /* Token de destino de backup só do picker nativo (M1/BAIXO #3):
           a costura de prova `SUMMA_NATIVO_CASCA_ESCOLHA` não pode virar
           autorização de escrita no host. */
        if nativo {
            concessoes.conceder_pasta_backup(caminho);
        }
        return;
    }
    if tipo != "pdf" {
        return;
    }
    if campo == Some("chat") {
        concessoes.conceder_candidato_chat_pdf(caminho);
    } else {
        concessoes.conceder_avulso_pdf(caminho);
    }
}

fn campo_executavel(campo: Option<&str>) -> Option<&'static str> {
    match campo {
        Some("xournal") => Some("xournalPath"),
        Some("opencode") => Some("opencodePath"),
        _ => None,
    }
}

fn lembrar_executavel_escolhido(
    executaveis: &crate::executaveis::EstadoExecutaveis,
    tipo: &str,
    campo: Option<&str>,
    caminho: Option<&str>,
) {
    if tipo != "executavel" {
        return;
    }
    let Some(campo) = campo_executavel(campo) else {
        return;
    };
    if let Some(caminho) = caminho.filter(|caminho| !caminho.is_empty()) {
        executaveis.lembrar(campo, caminho);
    }
}

/// Fluxo comum do diálogo sem `State` de Tauri: chamadores internos (como o
/// "Abrir PDF…" da casca) não fabricam estado gerenciado só para reutilizar
/// o comando IPC.
pub(crate) fn escolher_interno(
    app: &AppHandle,
    concessoes: &crate::concessoes::EstadoConcessoes,
    tipo: &str,
    titulo: Option<&str>,
    filtro: Option<&str>,
    campo: Option<&str>,
) -> Result<Escolha, String> {
    let escolha = if let Some(caminho) = escolha_da_costura(tipo) {
        Escolha { caminho, nativo: false }
    } else {
        let caminho = escolher_nativo(app, tipo, titulo, filtro)?;
        diag!("[casca-dialogo] tipo={tipo} via=nativo caminho={}", caminho.as_deref().unwrap_or("<cancelado>"));
        Escolha { caminho, nativo: true }
    };
    registrar_concessao_escolha(
        concessoes,
        tipo,
        campo,
        escolha.caminho.as_deref(),
        escolha.nativo,
    );
    Ok(escolha)
}

#[tauri::command]
pub async fn casca_escolher(
    app: AppHandle,
    concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>,
    executaveis: tauri::State<'_, crate::executaveis::EstadoExecutaveis>,
    tipo: String,
    titulo: Option<String>,
    filtro: Option<String>,
    campo: Option<String>,
) -> Result<Escolha, String> {
    let escolha = escolher_interno(
        &app,
        &concessoes,
        &tipo,
        titulo.as_deref(),
        filtro.as_deref(),
        campo.as_deref(),
    )?;
    lembrar_executavel_escolhido(&executaveis, &tipo, campo.as_deref(), escolha.caminho.as_deref());
    Ok(escolha)
}

/// Confirmação destrutiva nativa (o `confirmDestructive` do host fiel):
/// os dois botões do aviso, [cancelar, confirmar] (P2-13, DECISÃO B.11
/// nº 33 / DECISÃO nº 35: na fiel o primeiro botão é o padrão
/// (`defaultId: 0`, `cancelId: 0`) e o cancelamento, então Enter cancela
/// em vez de confirmar). A costura de prova
/// (`SUMMA_NATIVO_CASCA_CONFIRMAR=sim|nao`) responde sem painel, só nos
/// harnesses — o padrão sem a variável é sempre o painel de verdade.
///
/// Fala com o `rfd` 0.18 direto, não com o `blocking_show_with_result`
/// do `tauri-plugin-dialog 2.9.0`: lá (`desktop.rs:236-239`) o
/// `rfd::MessageDialogResult::Cancel` (o que Esc e fechar devolvem nos
/// 3 SO) é remapeado para `Custom(2º botão)` — com a ordem fiel, o 2º é
/// `Custom(confirmar)`: Esc/fechar confirmava o destrutivo. O resultado
/// continua vindo pelo rótulo clicado: só `Custom(texto_confirmar)`
/// confirma; o clique no cancelar, Esc/fechar (`Cancel` → `None`) e
/// qualquer recusa nunca confirmam. Os dois textos iguais não ocorrem
/// nos chamadores.
#[tauri::command]
pub async fn casca_confirmar(
    janela: tauri::WebviewWindow,
    titulo: String,
    mensagem: String,
    confirmar: String,
    cancelar: Option<String>,
) -> Result<bool, String> {
    if let Some(resposta) = crate::prova_envs::casca_confirmar() {
        let resposta = resposta.trim().to_ascii_lowercase();
        if resposta == "sim" || resposta == "nao" {
            diag!("[casca-confirmar] via=costura resposta={resposta}");
            return Ok(resposta == "sim");
        }
    }
    let texto_cancelar = cancelar.unwrap_or_else(|| "Cancelar".to_string());
    // O diálogo GTK precisa da janela que pediu; nos outros sistemas ele segue solto.
    let pai = cfg!(target_os = "linux").then_some(janela);
    let resultado = dialogo_confirmar_nativo(titulo, mensagem, texto_cancelar, confirmar.clone(), pai).await;
    let rotulo = rotulo_do_resultado_confirmacao(&resultado);
    let confirmado = interpretar_clique_confirmacao(rotulo, &confirmar);
    diag!("[casca-confirmar] via=nativo rotulo={rotulo:?} confirmado={confirmado}");
    Ok(confirmado)
}

/// Rótulo do botão clicado no diálogo nativo de confirmação; `None` para
/// Esc/fechar e qualquer resposta que não seja um clique (`Cancel`, a
/// resposta do rfd 0.18 a Esc/fechar nos 3 SO). Pura para a matriz dos
/// 3 SO junto com `interpretar_clique_confirmacao`.
fn rotulo_do_resultado_confirmacao(resultado: &rfd::MessageDialogResult) -> Option<&str> {
    match resultado {
        rfd::MessageDialogResult::Custom(texto) => Some(texto.as_str()),
        _ => None,
    }
}

/// Diálogo de confirmação nativo no macOS e no Windows: o
/// `AsyncMessageDialog` do rfd 0.18 devolve `Custom(rótulo)` no clique
/// de cada botão e `MessageDialogResult::Cancel` em Esc/fechar (macOS
/// `UserAlert`: `user_alert.rs:112-152`; Windows `TaskDialogIndirect`:
/// `IDCANCEL` → `Cancel`, `win_cid/message_dialog.rs:181-191`).
#[cfg(any(target_os = "macos", target_os = "windows"))]
async fn dialogo_confirmar_nativo(
    titulo: String,
    mensagem: String,
    texto_cancelar: String,
    confirmar: String,
    janela: Option<tauri::WebviewWindow>,
) -> rfd::MessageDialogResult {
    use rfd::{AsyncMessageDialog, MessageButtons, MessageLevel};
    let botoes = MessageButtons::OkCancelCustom(texto_cancelar, confirmar.clone());
    let dialogo = AsyncMessageDialog::new()
        .set_title(titulo)
        .set_description(mensagem)
        .set_level(MessageLevel::Warning)
        .set_buttons(botoes);
    let dialogo = match janela.as_ref() {
        Some(janela) => dialogo.set_parent(janela),
        None => dialogo,
    };
    dialogo.show().await
}

/// No Linux o diálogo é o GTK da thread principal (`confirmacao_nativa.rs`): o
/// `rfd` 0.18 abre o dele em outra thread, e o assíncrono devolve `Cancel`
/// tanto no 2º botão quanto em Esc/fechar.
#[cfg(target_os = "linux")]
async fn dialogo_confirmar_nativo(
    titulo: String,
    mensagem: String,
    texto_cancelar: String,
    confirmar: String,
    janela: Option<tauri::WebviewWindow>,
) -> rfd::MessageDialogResult {
    let Some(janela) = janela else { return rfd::MessageDialogResult::Cancel };
    crate::confirmacao_nativa::dialogo_gtk(titulo, mensagem, texto_cancelar, confirmar, janela).await
}

/// Diz se o clique do diálogo destrutivo foi o botão de confirmar, pelo
/// rótulo (P2-13): só o rótulo de confirmar confirma; o de cancelar, o
/// Esc/fechar sem botão e o diálogo recusa­do valem como cancelamento —
/// a direção segura, como o `response === 1` fiel. Pura para a matriz.
fn interpretar_clique_confirmacao(rotulo: Option<&str>, texto_confirmar: &str) -> bool {
    rotulo == Some(texto_confirmar)
}

/// O desfecho da exportação da conversa, no contrato que o renderer fiel
/// consome (`desk/src/main.mjs:294`): `{saved:true,file}` ao gravar,
/// `{saved:false}` quando a pessoa cancela o diálogo de salvar.
#[derive(Debug, Serialize)]
pub struct ResultadoExportacao {
    pub saved: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub file: Option<String>,
}

/// Revela o arquivo salvo no gerenciador, como o `shell.showItemInFolder` fiel.
fn revelar_exportacao(caminho: &Path) {
    match crate::abrir_so::revelar(caminho) {
        Ok(()) => diag!("[casca-exportar] revelado: {}", caminho.display()),
        Err(e) => diag!("[casca-exportar] revelar {} falhou: {e}", caminho.display()),
    }
}

/// Pasta inicial do diálogo de exportar, espelho do `dir` fiel
/// (`desk/chat-export-host.cjs:69`): `<vaultPath>/Summa` quando o cofre
/// configurado existe em disco, senão `<casca_dir>/exported` (o
/// `runtime/exported` fiel). `vault_path` é o `vaultPath` do
/// `config.json` isolado (`config::vault_path_do_dir`); vazio, ausente
/// ou inexistente cai no `exported` da casca, como o `existsSync` fiel
/// cai no runtime. Pura sobre o caminho já lido, para o teste nomeado
/// `pasta_sugerida_exportacao_espelha_a_fiel` provar o default sem abrir
/// diálogo nenhum.
fn pasta_sugerida_exportacao(dir_casca: &Path, vault_path: Option<&str>) -> std::path::PathBuf {
    if let Some(cofre) = vault_path.filter(|v| !v.trim().is_empty()) {
        let caminho_cofre = Path::new(cofre);
        if caminho_cofre.exists() {
            return caminho_cofre.join("Summa");
        }
    }
    dir_casca.join("exported")
}

/// Exportação da conversa ativa (P0 da revisão da biblioteca): o espelho
/// do host fiel (`desk/chat-export-host.cjs:69-80`) no porte — sugere
/// `pasta_sugerida_exportacao` (a mesma regra do `dir` fiel), abre o diálogo
/// nativo de salvar com esse nome, cancela sem gravar nada e, ao salvar,
/// grava atômico via `estudo::gravar_exportacao` e revela o arquivo.
/// A costura `SUMMA_NATIVO_CASCA_ESCOLHA` (nos harnesses) vale como o
/// runtime de teste fiel: grava direto no caminho configurado, sem
/// diálogo nem revelação; costura presente mas inválida é erro nomeado.
#[tauri::command]
pub async fn casca_exportar_chat(
    app: AppHandle,
    nome: String,
    texto: String,
) -> Result<ResultadoExportacao, String> {
    if !crate::estudo::nome_exportacao_valido(&nome) {
        return Err(format!(
            "casca_exportar_chat: recebido nome {nome:?}; esperado nome de arquivo .md ou .txt puro (sem caminho), como `Mesa — <curso> — <data> <hora.mm>.md`."
        ));
    }
    #[cfg(any(feature = "prova-dialogos", debug_assertions))]
    if let Some(alvo) = escolha_da_costura("salvar") {
        let Some(bruto) = alvo else {
            return Err(format!(
                "casca_exportar_chat: recebido SUMMA_NATIVO_CASCA_ESCOLHA inválido; esperado caminho absoluto de arquivo .md ou .txt."
            ));
        };
        let caminho = Path::new(&bruto).to_path_buf();
        crate::estudo::gravar_exportacao(&caminho, &texto)?;
        diag!("[casca-exportar] via=costura caminho={bruto}");
        return Ok(ResultadoExportacao {
            saved: true,
            file: Some(bruto),
        });
    }
    let dir_casca = crate::dir_casca();
    let vault_path = crate::config::vault_path_do_dir(&dir_casca);
    let dir_sugerido = pasta_sugerida_exportacao(Path::new(&dir_casca), vault_path.as_deref());
    diag!("[casca-exportar] pasta sugerida={}", dir_sugerido.display());
    std::fs::create_dir_all(&dir_sugerido).map_err(|e| {
        format!(
            "casca_exportar_chat: criar {} falhou: {e}",
            dir_sugerido.display()
        )
    })?;
    use tauri_plugin_dialog::DialogExt;
    let (rotulo, extensao) = if nome.to_ascii_lowercase().ends_with(".txt") { ("Anki", "txt") } else { ("Markdown", "md") };
    let escolhido = app
        .dialog()
        .file()
        .add_filter(rotulo, &[extensao])
        .set_directory(&dir_sugerido)
        .set_file_name(&nome)
        .blocking_save_file();
    let Some(escolhido) = escolhido else {
        diag!("[casca-exportar] via=nativo cancelado");
        return Ok(ResultadoExportacao {
            saved: false,
            file: None,
        });
    };
    let caminho = match escolhido {
        tauri_plugin_dialog::FilePath::Path(caminho) => caminho,
        tauri_plugin_dialog::FilePath::Url(url) => url
            .to_file_path()
            .map_err(|_| format!("casca_exportar_chat: recebido caminho {url:?}; esperado caminho de arquivo."))?,
    };
    crate::estudo::gravar_exportacao(&caminho, &texto)?;
    let arquivo = caminho.to_string_lossy().into_owned();
    diag!("[casca-exportar] via=nativo caminho={arquivo}");
    revelar_exportacao(&caminho);
    Ok(ResultadoExportacao {
        saved: true,
        file: Some(arquivo),
    })
}

/// Abre uma pasta no gerenciador (o `backup-open-folder` fiel via
/// `shell.openPath`, que devolve `""` no sucesso). Só caminho absoluto de
/// pasta existente; a costura `SUMMA_NATIVO_CASCA_SEM_ABRIR=1` pula o
/// `open` nos harnesses, como em `casca_abrir_log`.
#[tauri::command]
pub fn casca_abrir_pasta(caminho: String) -> Result<String, String> {
    let alvo = Path::new(&caminho);
    if !alvo.is_absolute() || !alvo.is_dir() {
        return Err(format!(
            "casca_abrir_pasta: recebido caminho {caminho:?}; esperado caminho absoluto de pasta existente."
        ));
    }
    if crate::prova_envs::casca_sem_abrir() {
        diag!("[casca-abrir-pasta] sem abrir caminho={caminho}");
        return Ok(String::new());
    }
    crate::abrir_so::abrir_pasta(alvo)
        .map_err(|e| format!("casca_abrir_pasta: recebido caminho {caminho:?}; esperado abertura pelo sistema: {e}"))?;
    diag!("[casca-abrir-pasta] aberto caminho={caminho}");
    Ok(String::new())
}

/// Resultado da validação de um PDF solto na janela (B.9): o mesmo
/// `{name, path}` que o `open-dropped-pdf` fiel devolve fora do Livre.
#[derive(Debug, Serialize)]
pub struct SoltoValidado {
    pub name: String,
    pub path: String,
}

/// Valida o caminho solto como o `validateDroppedPdf` fiel: absoluto, `.pdf`,
/// arquivo (não pasta) e cabeçalho `%PDF-x.y` nos primeiros 1024 bytes.
/// Os textos são os do catálogo pt-BR da 1.5.3 (`err.drop.*`).
pub fn validar_pdf_solto(caminho: &str) -> Result<SoltoValidado, String> {
    let formato = "caminho absoluto de arquivo .pdf existente (string de até 4096 caracteres)";
    if caminho.trim().is_empty()
        || caminho.len() > 4096
        || !Path::new(caminho).is_absolute()
        || !caminho.to_ascii_lowercase().ends_with(".pdf")
    {
        return Err(format!(
            "Solte um arquivo PDF local neste leitor. (casca_pdf_soltado_validar: recebido {caminho:?}; esperado {formato}.)"
        ));
    }
    let mut arq = crate::concessoes::abrir_arquivo_sem_seguir(Path::new(caminho)).map_err(|e| {
        #[cfg(windows)]
        if e.kind() == std::io::ErrorKind::PermissionDenied && Path::new(caminho).is_dir() {
            return "Solte um arquivo PDF, não uma pasta.".to_string();
        }
        format!("Solte um arquivo PDF local neste leitor. (recebido {caminho:?}: {e}; esperado {formato}.)")
    })?;
    let meta = arq.metadata().map_err(|e| {
        format!("Solte um arquivo PDF local neste leitor. (recebido {caminho:?}: {e}; esperado {formato}.)")
    })?;
    if !meta.is_file() {
        return Err("Solte um arquivo PDF, não uma pasta.".to_string());
    }
    let mut cabeca = [0u8; 1024];
    let lidos = crate::concessoes::ler_inicio_arquivo(&mut arq, &mut cabeca).map_err(|e| {
        format!("O arquivo não contém um cabeçalho PDF válido. (recebido {caminho:?}: {e}; esperado arquivo legível.)")
    })?;
    if !crate::concessoes::tem_cabecalho_pdf(&cabeca[..lidos]) {
        return Err("O arquivo não contém um cabeçalho PDF válido.".to_string());
    }
    let nome = Path::new(caminho)
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| caminho.to_string());
    Ok(SoltoValidado { name: nome, path: caminho.to_string() })
}

pub(crate) fn validar_pdf_solto_com_concessao(
    caminho: &str,
    concessoes: &crate::concessoes::EstadoConcessoes,
    promover_leitor: bool,
) -> Result<SoltoValidado, String> {
    if !concessoes.consumir_solto_real(Path::new(caminho)) {
        return Err(format!(
            "Solte um arquivo PDF local neste leitor. (casca_pdf_soltado_validar: recebido {caminho:?} sem evento real de arrastar e soltar; esperado arquivo PDF solto pelo usuário.)"
        ));
    }
    let validado = validar_pdf_solto(caminho)?;
    if promover_leitor {
        concessoes.conceder_avulso_pdf(&validado.path);
    }
    Ok(validado)
}

#[tauri::command]
pub fn casca_pdf_soltado_validar(
    concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>,
    caminho: String,
    promover_leitor: Option<bool>,
) -> Result<SoltoValidado, String> {
    validar_pdf_solto_com_concessao(&caminho, &concessoes, promover_leitor.unwrap_or(true))
}

#[cfg(test)]
mod testes_janela {
    use super::*;

    #[test]
    fn clique_no_confirmar_e_o_unico_que_confirma() {
        /* P2-13: pelo rótulo, a direção segura — cancelar, Esc/fechar sem
           botão (`None`) nunca confirmam. */
        assert!(interpretar_clique_confirmacao(Some("Remover"), "Remover"));
        assert!(!interpretar_clique_confirmacao(Some("Cancelar"), "Remover"));
        assert!(!interpretar_clique_confirmacao(None, "Remover"));
        assert!(!interpretar_clique_confirmacao(Some("Remover "), "Remover"));
    }

    #[cfg(not(any(feature = "prova-sondas", feature = "prova-phone", debug_assertions)))]
    #[test]
    fn release_negativo_recusa_todos_os_modos_de_prova() {
        for modo in [
            "lado", "detach", "passividade", "prova", "passividade2", "rodada", "ggb",
            "peca12", "pecainspect", "figura11", "revisao11", "leitor", "leitor-sel",
            "acess16", "d2d3", "exportpend", "fimpar", "histpar", "notaguard", "notapar",
            "openimagepar", "attachpar", "attachparimg", "backuppar", "minipend", "quadropend",
            "modelosrolagem", "estrutura", "pdfescala", "ladoestrutura", "mesaestrutura",
            "mesacorrecao", "xournale2e", "acessmac", "catalogo",
            "phonepop", "phonepare", "phonesonda",
        ] {
            assert_eq!(
                lado_prova_de(Some(modo.to_string())),
                "",
                "release sem prova-sondas/prova-phone recusa o modo {modo}"
            );
        }
        assert!(MODOS_PROVA.is_empty(), "release negativo não compila modo nenhum");
    }

    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    #[test]
    fn prova_sondas_aceita_os_35_modos_comuns() {
        for modo in [
            "lado", "detach", "passividade", "prova", "passividade2", "rodada", "ggb",
            "peca12", "pecainspect", "figura11", "revisao11", "leitor", "leitor-sel",
            "acess16", "d2d3", "exportpend", "fimpar", "histpar", "notaguard", "notapar",
            "openimagepar", "attachpar", "attachparimg", "backuppar", "minipend", "quadropend",
            "modelosrolagem", "estrutura", "pdfescala", "ladoestrutura", "mesaestrutura",
            "mesacorrecao", "xournale2e", "acessmac", "catalogo",
        ] {
            assert_eq!(
                lado_prova_de(Some(modo.to_string())),
                modo,
                "build com prova-sondas/debug aceita o modo {modo}"
            );
        }
    }

    #[cfg(all(feature = "prova-sondas", not(feature = "prova-phone"), not(debug_assertions)))]
    #[test]
    fn prova_sondas_sem_phone_recusa_os_modos_do_celular() {
        for modo in ["phonepop", "phonepare", "phonesonda"] {
            assert_eq!(
                lado_prova_de(Some(modo.to_string())),
                "",
                "prova-sondas sem prova-phone recusa o modo {modo}"
            );
        }
        assert_eq!(
            lado_prova_de(Some("lado".to_string())),
            "lado",
            "os modos comuns seguem aceitos com prova-sondas"
        );
    }

    #[cfg(any(feature = "prova-phone", debug_assertions))]
    #[test]
    fn prova_phone_aceita_os_modos_da_sonda_do_celular() {
        for modo in ["phonepop", "phonepare", "phonesonda"] {
            assert_eq!(
                lado_prova_de(Some(modo.to_string())),
                modo,
                "build de prova/debug aceita o modo {modo}"
            );
        }
    }

    #[cfg(all(feature = "prova-phone", not(feature = "prova-sondas"), not(debug_assertions)))]
    #[test]
    fn prova_phone_sozinha_so_compila_os_tres_modos_do_celular() {
        assert_eq!(
            MODOS_PROVA.len(),
            3,
            "com prova-phone sozinha a lista contém somente os 3 modos phone, nunca os 35 comuns"
        );
        for modo in ["phonepop", "phonepare", "phonesonda"] {
            assert!(MODOS_PROVA.contains(&modo), "modo phone esperado: {modo}");
            assert_eq!(lado_prova_de(Some(modo.to_string())), modo);
        }
        for modo in ["lado", "prova", "pdfescala", "xournale2e", "catalogo"] {
            assert_eq!(
                lado_prova_de(Some(modo.to_string())),
                "",
                "prova-phone sozinha não aceita o modo comum {modo}"
            );
        }
    }

    #[test]
    fn relogio_prova_so_aceita_instante_decimal_plausivel() {
        /* Costura inerte do harness-relogio: sem env ou com lixo o
           relógio real manda (`None`); só ms decimal plausível
           congela o `agora` do estudo no shim. */
        assert_eq!(relogio_prova_de(Some("1734188400000".to_string())), Some(1734188400000));
        assert_eq!(relogio_prova_de(Some(" 1797311706522 ".to_string())), Some(1797311706522));
        assert_eq!(relogio_prova_de(None), None);
        assert_eq!(relogio_prova_de(Some(String::new())), None);
        assert_eq!(relogio_prova_de(Some("abc".to_string())), None);
        assert_eq!(relogio_prova_de(Some("-1797311706522".to_string())), None);
        assert_eq!(relogio_prova_de(Some("1797311706522.5".to_string())), None);
        assert_eq!(relogio_prova_de(Some("123".to_string())), None);
    }

    #[test]
    fn botoes_do_confirmar_nascem_cancelar_primeiro() {
        /* P2-13 (DECISÃO nº 33 executada): a ordem fiel [cancelar,
           confirmar] no código que monta o diálogo. */
        let fonte = include_str!("janela.rs");
        let inicio = fonte.find("OkCancelCustom(texto_cancelar, confirmar.clone())");
        assert!(inicio.is_some(), "OkCancelCustom(cancelar, confirmar) presente");
    }

    #[test]
    fn casca_confirmar_nao_passa_pelo_remap_do_plugin_que_esc_e_fechar_confirmariam() {
        /* Causa raiz confirmada: o `tauri-plugin-dialog 2.9.0`
           (`desktop.rs:236-239`) remapeia `rfd::MessageDialogResult::Cancel`
           — o que Esc e fechar devolvem nos 3 SO — para `Custom(2º botão)`
           em `OkCancelCustom`. Com a ordem fiel [cancelar, confirmar] o 2º
           botão é `Custom(confirmar)`, então `blocking_show_with_result`
           transformava Esc/fechar em confirmação nos 3 SO.
           `casca_confirmar` deve falar com o `rfd` direto e só confirmar no
           clique cujo rótulo é o texto do confirmar. */
        let fonte = include_str!("janela.rs").replace("\r\n", "\n");
        let (_, comando) = fonte
            .split_once("pub async fn casca_confirmar(")
            .expect("casca_confirmar presente");
        let corpo = &comando[..comando.find("\n}\n").expect("fim de casca_confirmar")];
        assert!(
            !corpo.contains("blocking_show_with_result"),
            "casca_confirmar não pode usar o `blocking_show_with_result` do tauri-plugin-dialog 2.9.0: o remap OkCancelCustom dele torna Esc/fechar = Custom(confirmar)"
        );
        assert!(
            !corpo.contains("tauri_plugin_dialog::") && !corpo.contains("MessageDialogButtons"),
            "casca_confirmar não pode montar o aviso pelo plugin de diálogo (remap Cancel -> Custom(2º botão))"
        );
        assert!(
            corpo.contains("dialogo_confirmar_nativo("),
            "casca_confirmar deve usar o provedor direto, sem o plugin, nos 3 SO"
        );
        let provedores = &fonte[fonte
            .find("async fn dialogo_confirmar_nativo(")
            .expect("provedor rfd presente")..];
        let provedores = &provedores[..provedores
            .find("fn interpretar_clique_confirmacao(")
            .expect("fim dos provedores")];
        assert!(
            provedores.contains("AsyncMessageDialog"),
            "macOS/Windows usam rfd::AsyncMessageDialog: clique devolve Custom(rótulo), Esc/fechar devolve Cancel"
        );
        assert!(
            provedores.contains("confirmacao_nativa::dialogo_gtk(") && !provedores.contains("spawn_blocking"),
            "Linux usa o GtkMessageDialog na thread principal: o rfd abre o dele em outra thread, e o async dele colapsa clique do 2º botão e Esc/fechar em Cancel"
        );
        assert_eq!(
            provedores.matches("OkCancelCustom(texto_cancelar, confirmar.clone())").count(),
            1,
            "ordem fiel [cancelar, confirmar] preservada no macOS e no Windows (Enter = cancelar)"
        );
        let mapeador = &fonte[fonte
            .find("fn rotulo_do_resultado_confirmacao(")
            .expect("mapeador rfd presente")..];
        let mapeador = &mapeador[..mapeador.find("\n}\n").expect("fim do mapeador")];
        assert!(
            mapeador.contains("MessageDialogResult::Custom(texto) => Some(texto.as_str())")
                && mapeador.contains("_ => None"),
            "só Custom(rótulo) vira rótulo; Cancel (Esc/fechar) e o resto ficam None e nunca confirmam"
        );
    }

    #[test]
    fn resultado_do_rfd_so_confirma_no_clique_do_confirmar_nos_tres_so() {
        /* Matriz dos 3 SO com o resultado cru do rfd 0.18 que cada
           provedor devolve — clique no 1º botão (cancelar) e clique no 2º
           (confirmar) são `Custom(rótulo)`; Esc e fechar são `Cancel`:
           - macOS: UserAlert (`user_alert.rs:112-152`) devolve `Custom`
             no default/alternate e `Cancel` em cancel/Esc/fechar;
           - Windows: TaskDialogIndirect (`win_cid/message_dialog.rs`)
             devolve `Custom` nos botões custom e `Cancel` em `IDCANCEL`
             (Esc/fechar);
           - Linux: `resultado_da_resposta_gtk` (`confirmacao_nativa.rs`)
             devolve `Custom` nos dois botões e `Cancel` em Esc/fechar.
           Só `Custom(texto_confirmar)` confirma; nos 3 SO Esc, fechar e
           o clique em Cancelar nunca confirmam. */
        use rfd::MessageDialogResult;
        let cancelar = MessageDialogResult::Custom("Cancelar".to_string());
        let confirmar = MessageDialogResult::Custom("Restaurar".to_string());
        let casos = [
            ("macOS", "clique em Cancelar", cancelar.clone(), false),
            ("macOS", "clique em Confirmar", confirmar.clone(), true),
            ("macOS", "Esc", MessageDialogResult::Cancel, false),
            ("macOS", "fechar", MessageDialogResult::Cancel, false),
            ("Windows", "clique em Cancelar", cancelar.clone(), false),
            ("Windows", "clique em Confirmar", confirmar.clone(), true),
            ("Windows", "Esc", MessageDialogResult::Cancel, false),
            ("Windows", "fechar", MessageDialogResult::Cancel, false),
            ("Linux GTK3", "clique em Cancelar", cancelar.clone(), false),
            ("Linux GTK3", "clique em Confirmar", confirmar.clone(), true),
            ("Linux GTK3", "Esc", MessageDialogResult::Cancel, false),
            ("Linux GTK3", "fechar", MessageDialogResult::Cancel, false),
            ("qualquer SO", "diálogo recusado/falhou", MessageDialogResult::Cancel, false),
        ];
        for (so, acao, resultado, esperado) in casos {
            let rotulo = rotulo_do_resultado_confirmacao(&resultado);
            let confirmado = interpretar_clique_confirmacao(rotulo, "Restaurar");
            assert_eq!(confirmado, esperado, "SO={so} ação={acao} resultado={resultado:?} rótulo={rotulo:?}");
        }
    }

    #[test]
    fn lateral_nasce_com_lang_e_sem_titulo_fixo() {
        /* P2-5/P2-14: a lateral abre com o `?lang=` resolvido e sem
           título PT fixo. */
        assert_eq!(url_da_lateral("en"), "casca.html?lang=en");
        assert_eq!(url_da_lateral("pt-BR"), "casca.html?lang=pt-BR");
        let fonte = include_str!("janela.rs");
        assert!(!fonte.contains(".title(\"Chat lateral\")"), "sem título PT fixo na lateral");
    }

    #[test]
    fn lateral_nasce_com_titulo_localizado_antes_do_bootstrap() {
        assert_eq!(titulo_inicial_da_lateral("pt-BR"), "Conversa à parte");
        assert_eq!(titulo_inicial_da_lateral("en"), "Side chat");
        let fonte = include_str!("janela.rs");
        let (_, comando) = fonte.split_once("pub async fn casca_sidechat_soltar(").unwrap();
        let (construtor, _) = comando.split_once(".build()").unwrap();
        assert!(construtor.contains("let idioma = crate::idioma_resolvido_do_processo();"));
        assert!(construtor.contains("url_da_lateral(idioma)"));
        assert!(construtor.contains(".title(titulo_inicial_da_lateral(idioma))"));
    }

    #[test]
    fn comando_de_soltar_lateral_e_assincrono_para_webview2() {
        fn exige_async<Fut>(
            _: impl Fn(
                AppHandle,
                Option<f64>,
                Option<f64>,
                Option<f64>,
                Option<f64>,
                Option<bool>,
            ) -> Fut,
        ) where
            Fut: std::future::Future<Output = Result<bool, String>>,
        {
        }
        exige_async(casca_sidechat_soltar);
    }

    #[test]
    fn lateral_so_manda_a_principal_os_campos_que_muda() {
        use serde_json::json;
        assert_eq!(
            mudanca_da_lateral(ROTULO_LATERAL, "sidechatAlwaysOnTop", json!(true)),
            Ok(json!({"campo": "sidechatAlwaysOnTop", "valor": true}))
        );
        assert!(mudanca_da_lateral(ROTULO_LATERAL, "conferirApp", json!(null)).is_ok());
        assert!(mudanca_da_lateral(ROTULO_LATERAL, "conferirApp", json!({"app": "A", "key": "a"})).is_ok());
        assert!(mudanca_da_lateral(ROTULO_LATERAL, "sidechatAlwaysOnTop", json!("sim")).is_err());
        assert!(mudanca_da_lateral(ROTULO_LATERAL, "free", json!({})).is_err());
        let estrela = json!({"list": "favorites", "engine": "opencode", "provider": "a", "id": "b", "on": true});
        assert!(mudanca_da_lateral(ROTULO_LATERAL, "modeloNaLista", estrela).is_ok());
        assert!(mudanca_da_lateral(ROTULO_LATERAL, "modeloNaLista", json!({"list": "favorites"})).is_err());
        assert!(mudanca_da_lateral("principal", "sidechatAlwaysOnTop", json!(true)).is_err());
    }

    #[test]
    fn pedido_da_lateral_so_passa_com_acao_dados_e_janela_certos() {
        use serde_json::json;
        let pedir = |acao: &str, dados| pedido_da_lateral(ROTULO_LATERAL, "a1-2", acao, dados);
        assert_eq!(
            pedir("tutor", json!({"texto": "oi"})),
            Ok(json!({"id": "a1-2", "acao": "tutor", "dados": {"texto": "oi"}}))
        );
        assert!(pedir("tutor", json!({"texto": "  "})).is_err());
        assert!(pedir("tutor", json!({"texto": 3})).is_err());
        assert!(pedir("tutor", json!({"texto": "x".repeat(1_000_001)})).is_err());
        assert!(pedir("contexto", json!(null)).is_ok());
        assert!(pedir("contexto", json!({"refs": []})).is_err());
        assert!(pedir("aviso", json!({"texto": "pronto"})).is_ok());
        assert!(pedir("peca", json!({"pecaId": "act-1", "passo": 3})).is_ok());
        assert!(pedir("peca", json!({"pecaId": "act-1"})).is_err());
        assert!(pedir("guia", json!({"secao": "lateral"})).is_ok());
        /* O nome é o que a página manda em "Trazer de volta". */
        assert!(pedir("voltar", json!(null)).is_ok());
        assert!(pedir("turno", json!(null)).is_ok());
        assert!(pedir("turno", json!({"id": "x"})).is_err());
        assert!(pedir("ferramenta", json!({"id": "7", "assumir": true})).is_ok());
        assert!(pedir("ferramenta", json!({"id": "7"})).is_err());
        assert!(pedir("ocupado", json!({"pergunta": "o1", "ocupado": false})).is_ok());
        assert!(pedir("ocupado", json!({"pergunta": "o1"})).is_err());
        assert!(pedir("apagar", json!({"texto": "oi"})).is_err());
        assert!(pedido_da_lateral("principal", "a1", "tutor", json!({"texto": "oi"})).is_err());
        assert!(pedido_da_lateral(ROTULO_LATERAL, "a 1", "tutor", json!({"texto": "oi"})).is_err());
    }

    #[test]
    fn aviso_a_lateral_so_leva_os_assuntos_conhecidos() {
        use serde_json::json;
        assert!(aviso_a_lateral("conversa", json!({"path": "a", "courseId": ""})).is_ok());
        assert!(aviso_a_lateral("conversa", json!({"path": "a"})).is_err());
        assert!(aviso_a_lateral("aparencia", json!({"atributos": {"lang": "en", "data-theme": "dark"}, "classes": ["dense"]})).is_ok());
        assert!(aviso_a_lateral("aparencia", json!({"atributos": {"onclick": "x"}, "classes": []})).is_err());
        assert!(aviso_a_lateral("aparencia", json!({"atributos": {}, "classes": [1]})).is_err());
        assert!(aviso_a_lateral("preferencias", json!({"tutorLanguage": "en", "webSearch": true, "conferirApp": null})).is_ok());
        assert!(aviso_a_lateral("preferencias", json!({"tutorLanguage": "en", "webSearch": "sim", "conferirApp": null})).is_err());
        assert!(aviso_a_lateral("tutorOcupado", json!({"pergunta": "o1"})).is_ok());
        assert!(aviso_a_lateral("tutorOcupado", json!({})).is_err());
        assert!(aviso_a_lateral("tutorReligado", json!({})).is_ok());
        assert!(aviso_a_lateral("tutorReligado", json!({"x": 1})).is_err());
        assert!(aviso_a_lateral("outro", json!({})).is_err());
    }

    #[test]
    fn lateral_nasce_com_sempre_topo_opcional_e_menu_oculto_em_win_linux() {
        assert!(!sempre_topo_inicial_da_lateral(None));
        assert!(!sempre_topo_inicial_da_lateral(Some(false)));
        assert!(sempre_topo_inicial_da_lateral(Some(true)));
        let fonte = include_str!("janela.rs");
        let (_, comando) = fonte.split_once("pub async fn casca_sidechat_soltar(").unwrap();
        let (construtor, apos_build) = comando.split_once(".build()").unwrap();
        let (corpo_apos_build, _) = apos_build.split_once("#[tauri::command]").unwrap();
        assert!(construtor.contains("sempre_topo_inicial_da_lateral(sempre_topo)"));
        assert!(construtor.contains(".always_on_top(true)"));
        assert!(corpo_apos_build.contains("#[cfg(any(target_os = \"windows\", target_os = \"linux\"))]"));
        assert!(corpo_apos_build.contains("janela_solta.hide_menu()"));
    }

    #[test]
    fn comando_de_titulo_e_zoom_respeita_a_janela_chamadora() {
        /* B.11 fatia 16: título/zoom são por janela (como na 1.5.3);
           só a lateral solta desvia da principal. */
        assert_eq!(rotulo_para_comando(ROTULO_LATERAL), ROTULO_LATERAL);
        assert_eq!(rotulo_para_comando(ROTULO_PRINCIPAL), ROTULO_PRINCIPAL);
        assert_eq!(rotulo_para_comando("outra-janela"), ROTULO_PRINCIPAL);
        assert_eq!(rotulo_para_comando(""), ROTULO_PRINCIPAL);
    }

    #[test]
    fn retangulo_da_vista_exige_finito_e_tamanho_positivo() {
        assert_eq!(
            retangulo_da_vista_valido(600.0, 120.0, 1192.0, 763.0),
            Ok((600.0, 120.0, 1192.0, 763.0))
        );
        for (x, y, w, h) in [
            (0.0, 0.0, 0.0, 763.0),
            (0.0, 0.0, 1192.0, -1.0),
            (f64::NAN, 0.0, 1192.0, 763.0),
            (0.0, f64::INFINITY, 1192.0, 763.0),
        ] {
            let erro = retangulo_da_vista_valido(x, y, w, h).unwrap_err();
            assert!(erro.contains("esperado retângulo CSS finito"), "erro nomeia o esperado: {erro}");
            assert!(erro.contains("width="), "erro nomeia o recebido: {erro}");
        }
    }

    #[test]
    fn escala_so_aceita_as_cinco_da_acessibilidade() {
        for escala in ESCALAS {
            assert_eq!(escala_valida(escala), Ok(escala));
        }
        assert!(escala_valida(1.2).unwrap_err().contains("1.2"));
        assert!(escala_valida(0.0).is_err());
    }

    #[test]
    fn pdf_solto_exige_cabeca_e_rejeita_pasta_e_texto() {
        let dir = std::env::temp_dir().join(format!("summa-solto-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&dir);
        let bom = dir.join("sintetico.pdf");
        std::fs::write(&bom, b"%PDF-1.7\nconteudo").unwrap();
        let ok = validar_pdf_solto(&bom.to_string_lossy()).unwrap();
        assert_eq!(ok.name, "sintetico.pdf");
        let falso = dir.join("falso.pdf");
        std::fs::write(&falso, b"isto nao eh pdf").unwrap();
        assert!(validar_pdf_solto(&falso.to_string_lossy())
            .unwrap_err()
            .contains("cabeçalho PDF"));
        assert!(validar_pdf_solto(&dir.to_string_lossy())
            .unwrap_err()
            .contains("Solte um arquivo PDF local"));
        assert!(validar_pdf_solto("relativo.pdf").is_err());
    }

    #[test]
    fn mtime_de_xopp_presente_e_somente_leitura() {
        let dir = std::env::temp_dir().join(format!("summa-mtime-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&dir);
        let arq = dir.join("caderno-teste.xopp");
        std::fs::write(&arq, b"conteudo-sintetico").unwrap();
        let caminho = arq.to_string_lossy().into_owned();
        let antes = mtime_de_arquivo(&caminho).expect("arquivo presente devolve mtime");
        assert!(antes > 0.0, "mtime positivo esperado, recebido {antes}");
        /* O stat é somente leitura: conteúdo e mtime ficam intactos. */
        assert_eq!(std::fs::read(&arq).unwrap(), b"conteudo-sintetico");
        let depois = mtime_de_arquivo(&caminho).unwrap();
        assert_eq!(depois, antes);
        /* Extensão maiúscula também vale, como no host fiel. */
        let maiusculo = dir.join("outro.XOPP");
        std::fs::write(&maiusculo, b"x").unwrap();
        assert!(mtime_de_arquivo(&maiusculo.to_string_lossy()).is_some());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn mtime_ausente_ou_errado_devolve_none() {
        let dir = std::env::temp_dir().join(format!("summa-mtime2-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&dir);
        let ausente = dir.join("nao-existe.xopp");
        assert_eq!(mtime_de_arquivo(&ausente.to_string_lossy()), None);
        let pdf = dir.join("material.pdf");
        std::fs::write(&pdf, b"%PDF-1.7").unwrap();
        assert_eq!(mtime_de_arquivo(&pdf.to_string_lossy()), None);
        assert_eq!(mtime_de_arquivo(&dir.to_string_lossy()), None);
        assert_eq!(mtime_de_arquivo(""), None);
        assert_eq!(mtime_de_arquivo("  "), None);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn canonico_de_xopp_exige_arquivo_xopp_existente() {
        let dir = std::env::temp_dir().join(format!("summa-canonico-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&dir);
        let arq = dir.join("caderno-teste.xopp");
        std::fs::write(&arq, b"conteudo-sintetico").unwrap();
        /* Presente: o canônico é o `canonicalize` do SO, como o
           `realpath` fiel; espaços ao redor são aparados. */
        let esperado = crate::caminho::canonico(&arq).unwrap().to_string_lossy().into_owned();
        assert_eq!(canonico_de_xopp(&format!("  {}  ", arq.to_string_lossy())), Some(esperado.clone()));
        /* Ausente, extensão errada e diretório `.xopp` (o ramo
           `!is_file` do irmão `mtime_de_arquivo` também): `None`. */
        assert_eq!(canonico_de_xopp(&dir.join("nao-existe.xopp").to_string_lossy()), None);
        let pdf = dir.join("material.pdf");
        std::fs::write(&pdf, b"%PDF-1.7").unwrap();
        assert_eq!(canonico_de_xopp(&pdf.to_string_lossy()), None);
        let pasta_xopp = dir.join("pasta.xopp");
        std::fs::create_dir_all(&pasta_xopp).unwrap();
        assert_eq!(canonico_de_xopp(&pasta_xopp.to_string_lossy()), None);
        assert_eq!(mtime_de_arquivo(&pasta_xopp.to_string_lossy()), None);
        assert_eq!(canonico_de_xopp(""), None);
        #[cfg(unix)]
        {
            /* Link para o arquivo: o canônico é o do alvo. */
            let link = dir.join("atalho.xopp");
            std::os::unix::fs::symlink(&arq, &link).unwrap();
            assert_eq!(canonico_de_xopp(&link.to_string_lossy()), Some(esperado));
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn mini_topo_padrao_ligado_e_minimo_por_janela() {
        /* Sem estado em disco: sem bounds salvos e topo ligado por
           padrão (o `miniAlwaysOnTop !== false` fiel). */
        assert_eq!(mini_salvo("/inexistente-summa-mini"), (None, true));
        assert_eq!(minimo_padrao(ROTULO_PRINCIPAL), (720.0, 650.0));
        assert_eq!(minimo_padrao(ROTULO_LATERAL), (240.0, 240.0));
        let estado = EstadoMini::novo();
        assert!(!estado.ligado(ROTULO_PRINCIPAL));
        assert_eq!(estado.limites_normais(ROTULO_PRINCIPAL), None);
        assert_eq!(estado.encerrar(ROTULO_PRINCIPAL).is_none(), true);
    }

    #[test]
    fn recolher_o_mini_prende_a_borda_de_baixo_e_volta() {
        let aberto = geometria::Limites { x: 1544.0, y: 544.0, width: 360.0, height: 480.0 };
        let recolhido = com_a_base_fixa(aberto, 140.0);
        assert_eq!((recolhido.y, recolhido.height), (884.0, 140.0));
        assert_eq!(com_a_base_fixa(recolhido, 480.0), aberto);
    }

    #[test]
    fn mini_gravar_e_reler_bounds_e_topo_no_estado() {
        let dir = std::env::temp_dir().join(format!("summa-mini-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&dir);
        let dir = dir.to_string_lossy().into_owned();
        std::fs::write(format!("{dir}/estado.json"), r#"{"theme":"dark"}"#).unwrap();
        let bounds = geometria::Limites { x: 1544.0, y: 544.0, width: 360.0, height: 480.0 };
        gravar_mini(&dir, Some(bounds), Some(false)).unwrap();
        /* O resto do estado fica; bounds e topo voltam como gravados. */
        let texto = std::fs::read_to_string(format!("{dir}/estado.json")).unwrap();
        assert!(texto.contains("\"theme\":\"dark\""), "o resto do estado fica: {texto}");
        assert_eq!(mini_salvo(&dir), (Some(bounds), false));
        gravar_mini(&dir, None, Some(true)).unwrap();
        assert_eq!(mini_salvo(&dir), (Some(bounds), true));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn externo_so_aceita_https() {
        assert!(esquema_permitido("https://opencode.ai/auth"));
        assert!(!esquema_permitido("file:///etc/passwd"));
        assert!(!esquema_permitido("javascript:alert(1)"));
        assert!(!esquema_permitido("HTTPS://opencode.ai/auth"));
        assert!(validar_url_externa("").is_err());
        assert!(validar_url_externa(&format!("https://example.test/{}", "a".repeat(2048))).is_err());
    }

    #[test]
    fn externo_so_abre_o_mesmo_destino_depois_de_confirmar() {
        let url = "https://summa-validation.test/confirm?origem=nota";
        for confirmar in [false, true] {
            let mut abertas = Vec::new();
            tauri::async_runtime::block_on(abrir_externo_confirmado(
                url, Some("Guia\u{202e}   da nota"), false, false,
                |detalhe| {
                    assert_eq!(detalhe, "summa-validation.test\n/confirm?origem=nota\nGuia da nota");
                    std::future::ready(confirmar)
                },
                |destino| { abertas.push(destino.to_string()); Ok(()) },
            )).unwrap();
            assert_eq!(abertas, if confirmar { vec![url] } else { vec![] });
        }
        // Normaliza tab/backslash/segmentos `.` antes de entregar ao SO.
        let mut abertas = Vec::new();
        tauri::async_runtime::block_on(abrir_externo_confirmado(
            "https://summa-validation.test/a/../b\\c\td", None, false, false,
            |_| std::future::ready(true),
            |destino| { abertas.push(destino.to_string()); Ok(()) },
        )).unwrap();
        assert_eq!(abertas, vec!["https://summa-validation.test/b/cd"]);
    }

    #[test]
    fn externo_detalhe_limpa_controle_e_bidi_do_rotulo() {
        let parsed = reqwest::Url::parse("https://exemplo.com/guia").unwrap();
        let detalhe = detalhe_link(&parsed, Some("guia\u{202e}\u{0007}com\u{2066}moc\u{0085}"));
        assert_eq!(detalhe, "exemplo.com\n/guia\nguiacommoc");
    }

    #[test]
    fn externo_respeita_excecoes_do_host_e_confirma_sempre_no_applet() {
        let conhecido = "https://github.com/FariaDev/summa/releases/tag/v1.5.3";
        for (url, applet, pergunta, abre) in [
            (conhecido, false, false, true),
            (conhecido, true, true, false),
            ("https://github.com/FariaDev/summa/releases/%2foutra", false, true, false),
            ("https://github.com:444/FariaDev/summa/releases/tag/v1", false, true, false),
            ("https://opencode.ai/auth", false, true, false),
            ("http://summa-validation.test/confirm", false, false, false),
        ] {
            let mut perguntou = false;
            let mut abriu = false;
            let resultado = tauri::async_runtime::block_on(abrir_externo_confirmado(
                url, None, applet, false,
                |_| { perguntou = true; std::future::ready(false) },
                |_| { abriu = true; Ok(()) },
            ));
            assert_eq!(resultado.is_ok(), url.starts_with("https://"));
            assert_eq!((perguntou, abriu), (pergunta, abre), "{url}");
        }
    }

    #[test]
    fn externo_modo_teste_so_reconhece_desk_test_1_exato() {
        for (valor, esperado) in [
            (Some("1"), true),
            (Some("0"), false),
            (Some("01"), false),
            (Some("sim"), false),
            (None, false),
        ] {
            assert_eq!(modo_teste_link_externo_de(valor), esperado, "{valor:?}");
        }
    }

    #[test]
    fn externo_modo_teste_dispensa_so_o_open_external_generico() {
        for (applet, pergunta, abre) in [(false, false, true), (true, true, false)] {
            let mut perguntou = false;
            let mut abriu = false;
            tauri::async_runtime::block_on(abrir_externo_confirmado(
                "https://summa-validation.test/confirm", None, applet, true,
                |_| { perguntou = true; std::future::ready(false) },
                |_| { abriu = true; Ok(()) },
            )).unwrap();
            assert_eq!((perguntou, abriu), (pergunta, abre), "applet={applet}");
        }
    }

    #[test]
    fn externo_lista_conhecida_eh_exatamente_a_da_153() {
        for (url, conhecido) in [
            ("https://github.com/FariaDev/summa/releases/latest", true),
            ("https://github.com/FariaDev/summa/releases/tag/v1", true),
            ("https://github.com:443/FariaDev/summa/releases/tag/v1", true),
            ("https://github.com/xournalpp/xournalpp/releases/latest", true),
            ("https://opencode.ai/console", true),
            ("https://opencode.ai:443/console", true),
            ("https://opencode.ai/v2/docs/", true),
            ("https://github.com/FariaDev/summa", false),
            ("https://github.com/Atacante/summa/releases/tag/v1", false),
            ("https://opencode.ai.evil.com/console", false),
            ("https://opencode.ai/auth", false),
            ("http://opencode.ai/console", false),
            ("https://github.com:444/FariaDev/summa/releases/tag/v1", false),
            ("https://github.com/FariaDev/summa/releases/..%2f..%2fevil", false),
            ("https://github.com/FariaDev/summa/releases/..%5c..%5cevil", false),
            ("https://github.com/FariaDev/summa/releases/%2e%2e/evil", false),
            ("https://evil.com:foo@github.com/FariaDev/summa/releases/tag/v1", false),
            ("https://user@github.com/FariaDev/summa/releases/tag/v1", false),
        ] {
            let parsed = reqwest::Url::parse(url).unwrap();
            assert_eq!(destino_conhecido(&parsed), conhecido, "{url}");
        }
    }

    #[test]
    fn externo_generico_recusa_esquemas_que_a_fiel_nao_abre() {
        let permitidos = ["http://example.test/", "mailto:aluno@example.test"]
            .into_iter()
            .filter(|url| esquema_permitido(url))
            .collect::<Vec<_>>();
        assert!(permitidos.is_empty(), "esquemas extras: {permitidos:?}");
    }

    #[test]
    fn pasta_sugerida_exportacao_espelha_a_fiel() {
        /* B.11 export-where (DECISÃO nº 1 das capturas-porte): a pasta
           inicial do diálogo de salvar é a MESMA regra do host fiel
           (`chat-export-host.cjs:69`) — `<vaultPath>/Summa` se o cofre
           existe, senão `<runtime>/exported`. Aqui o cofre é a pasta
           sintética do teste e o runtime é a casca isolada. */
        let base = std::env::temp_dir().join(format!(
            "summa-export-where-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0)
        ));
        let casca = base.join("casca");
        let cofre = base.join("vault-sintetico");
        std::fs::create_dir_all(&casca).unwrap();
        std::fs::create_dir_all(&cofre).unwrap();
        let cofre_txt = cofre.to_string_lossy().into_owned();
        /* Cofre existente: sugere `<vault>/Summa`, como a fiel no par. */
        assert_eq!(
            pasta_sugerida_exportacao(&casca, Some(&cofre_txt)),
            cofre.join("Summa"),
            "cofre existente sugere Summa (o Where da fiel)"
        );
        /* Cofre configurado mas inexistente: cai no exported da casca,
           como o `existsSync` fiel cai no runtime/exported. */
        let sumiu = base.join("vault-que-nao-existe");
        let sumiu_txt = sumiu.to_string_lossy().into_owned();
        assert_eq!(
            pasta_sugerida_exportacao(&casca, Some(&sumiu_txt)),
            casca.join("exported")
        );
        /* Sem vaultPath (None) ou vazio: o exported da casca. */
        assert_eq!(pasta_sugerida_exportacao(&casca, None), casca.join("exported"));
        assert_eq!(pasta_sugerida_exportacao(&casca, Some("")), casca.join("exported"));
        assert_eq!(pasta_sugerida_exportacao(&casca, Some("  ")), casca.join("exported"));
        /* E o vaultPath sai do config.json isolado, não de env nova. */
        std::fs::write(
            casca.join("config.json"),
            format!(r#"{{"vaultPath":{:?}}}"#, cofre_txt),
        )
        .unwrap();
        assert_eq!(crate::config::vault_path_do_dir(&casca.to_string_lossy()), Some(cofre_txt));
        std::fs::write(casca.join("config.json"), r#"{"vaultPath":""}"#).unwrap();
        assert_eq!(crate::config::vault_path_do_dir(&casca.to_string_lossy()), None);
        let _ = std::fs::remove_dir_all(&base);
    }
    #[test]
    fn log_fiel_do_modo_mini_tem_area_nivel_frase_e_campo_mini_placement() {
        let dir = std::env::temp_dir().join(format!(
            "summa-mini-log-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0)
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let dir_txt = dir.to_string_lossy().into_owned();
        *crate::desklog::TAMANHO_LOG.lock().unwrap() = u64::MAX;
        let area = geometria::AreaUtil { x: 0.0, y: 31.0, width: 1024.0, height: 674.0 };
        let colocada = geometria::MiniColocada { x: Some(648.0), y: Some(209.0), width: 360.0, height: 480.0 };
        registrar_mini_ligado(&dir_txt, &colocada, Some(area));
        registrar_mini_desligado(&dir_txt);
        let lido = std::fs::read_to_string(dir.join("desk.log")).unwrap();
        let _ = std::fs::remove_dir_all(&dir);
        let linhas: Vec<serde_json::Value> =
            lido.lines().map(|l| serde_json::from_str(l).unwrap()).collect();
        assert_eq!(linhas.len(), 2, "duas linhas fiéis: {lido}");
        assert_eq!(linhas[0]["area"], "janela");
        assert_eq!(linhas[0]["level"], "info");
        assert_eq!(linhas[0]["msg"], "modo mini ligado (360×480)");
        assert_eq!(
            linhas[0]["miniPlacement"],
            "{\"target\":{\"x\":648,\"y\":209,\"width\":360,\"height\":480},\"workArea\":{\"x\":0,\"y\":31,\"width\":1024,\"height\":674}}"
        );
        assert_eq!(linhas[1]["area"], "janela");
        assert_eq!(linhas[1]["level"], "info");
        assert_eq!(linhas[1]["msg"], "modo mini desligado");
        assert!(linha_sem_campo(&linhas[1]), "saída não leva miniPlacement: {lido}");
    }

    fn linha_sem_campo(linha: &serde_json::Value) -> bool {
        linha.get("miniPlacement").is_none()
    }
}

#[cfg(test)]
mod testes_revisor_janela {
    use super::*;

    struct GuardaEnvEscolha {
        anterior: Option<std::ffi::OsString>,
    }

    impl GuardaEnvEscolha {
        fn substituir(caminho: &Path) -> Self {
            let anterior = std::env::var_os("SUMMA_NATIVO_CASCA_ESCOLHA");
            std::env::set_var("SUMMA_NATIVO_CASCA_ESCOLHA", caminho);
            Self { anterior }
        }
    }

    impl Drop for GuardaEnvEscolha {
        fn drop(&mut self) {
            match &self.anterior {
                Some(valor) => std::env::set_var("SUMMA_NATIVO_CASCA_ESCOLHA", valor),
                None => std::env::remove_var("SUMMA_NATIVO_CASCA_ESCOLHA"),
            }
        }
    }

    #[cfg(any(feature = "prova-dialogos", debug_assertions))]
    #[test]
    fn costura_de_pasta_nao_concede_token_de_backup_so_o_picker_nativo() {
        let dir = std::env::temp_dir().join(format!(
            "summa-token-backup-costura-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0)
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let caminho = dir.to_string_lossy().into_owned();
        let concessoes = crate::concessoes::EstadoConcessoes::novo();
        registrar_concessao_escolha(&concessoes, "pasta", None, Some(&caminho), false);
        assert!(
            !concessoes.consumir_pasta_backup_escolhida(&dir),
            "escolha vinda da costura SUMMA_NATIVO_CASCA_ESCOLHA não vira token de backup"
        );
        registrar_concessao_escolha(&concessoes, "pasta", None, Some(&caminho), true);
        assert!(
            concessoes.consumir_pasta_backup_escolhida(&dir),
            "picker nativo concede o token de uso único"
        );
        assert!(
            !concessoes.consumir_pasta_backup_escolhida(&dir),
            "token é de uso único"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(any(feature = "prova-dialogos", debug_assertions))]
    #[test]
    fn revisor_p2_costura_aceita_pasta_criar_como_pasta() {
        let _trava = crate::prova_envs::TRAVA_ENV_TESTES
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        let dir = std::env::temp_dir().join(format!(
            "summa-revisor-pasta-criar-{}",
            std::process::id()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let _guarda = GuardaEnvEscolha::substituir(&dir);
        let via_criar = escolha_da_costura("pasta-criar");
        let via_pasta = escolha_da_costura("pasta");
        assert_eq!(via_pasta, Some(Some(dir.to_string_lossy().into_owned())));
        assert_eq!(
            via_criar,
            Some(Some(dir.to_string_lossy().into_owned())),
            "o diálogo de pasta com criar-pasta-nova usa a mesma costura do tipo pasta"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(any(feature = "prova-dialogos", debug_assertions))]
    #[test]
    fn costura_executavel_com_campo_xournal_lembra_e_sem_campo_nao_lembra() {
        let _trava = crate::prova_envs::TRAVA_ENV_TESTES
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        let dir = std::env::temp_dir().join(format!(
            "summa-campo-executavel-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0)
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let executavel = dir.join("xournalpp-falso");
        std::fs::write(&executavel, b"#!/bin/sh\n").unwrap();
        let _guarda = GuardaEnvEscolha::substituir(&executavel);
        let escolhido = escolha_da_costura("executavel").flatten();
        let caminho = executavel.to_string_lossy().into_owned();
        assert_eq!(escolhido.as_deref(), Some(caminho.as_str()));

        let com_campo = crate::executaveis::EstadoExecutaveis::novo();
        lembrar_executavel_escolhido(&com_campo, "executavel", Some("xournal"), escolhido.as_deref());
        assert!(com_campo.aceita("xournalPath", &caminho, ""));
        assert!(!com_campo.aceita("opencodePath", &caminho, ""), "campo xournal não libera opencodePath");

        let sem_campo = crate::executaveis::EstadoExecutaveis::novo();
        lembrar_executavel_escolhido(&sem_campo, "executavel", None, escolhido.as_deref());
        assert!(!sem_campo.aceita("xournalPath", &caminho, ""), "sem campo conhecido não lembra");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(not(any(feature = "prova-dialogos", debug_assertions)))]
    #[test]
    fn release_negativo_ignora_a_costura_escolha_mesmo_com_env_posta() {
        let _trava = crate::prova_envs::TRAVA_ENV_TESTES
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        let dir = std::env::temp_dir().join(format!(
            "summa-escolha-inerte-{}",
            std::process::id()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let _guarda = GuardaEnvEscolha::substituir(&dir);
        assert_eq!(
            escolha_da_costura("pasta"),
            None,
            "release sem prova-dialogos não lê a costura de escolha"
        );
        assert_eq!(escolha_da_costura("salvar"), None);
        assert_eq!(escolha_da_costura("executavel"), None);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn lembrar_executavel_escolhido_recusa_campo_invalido_e_tipo_errado() {
        let caminho = Some("/escolhido/binario");
        for campo in ["claude", "xournalPath", "opencodePath", ""] {
            let estado = crate::executaveis::EstadoExecutaveis::novo();
            lembrar_executavel_escolhido(&estado, "executavel", Some(campo), caminho);
            assert!(!estado.aceita("xournalPath", "/escolhido/binario", ""), "{campo} não libera xournal");
            assert!(!estado.aceita("opencodePath", "/escolhido/binario", ""), "{campo} não libera opencode");
            assert!(!estado.aceita("claudePath", "/escolhido/binario", ""), "{campo} não libera claude");
        }

        let tipo_errado = crate::executaveis::EstadoExecutaveis::novo();
        lembrar_executavel_escolhido(&tipo_errado, "pdf", Some("xournal"), caminho);
        assert!(!tipo_errado.aceita("xournalPath", "/escolhido/binario", ""), "tipo não-executável não lembra");

        let opencode = crate::executaveis::EstadoExecutaveis::novo();
        lembrar_executavel_escolhido(&opencode, "executavel", Some("opencode"), caminho);
        assert!(opencode.aceita("opencodePath", "/escolhido/binario", ""), "campo opencode lembra opencodePath");
        assert!(!opencode.aceita("xournalPath", "/escolhido/binario", ""), "campo opencode não libera xournalPath");
    }

    #[test]
    fn revisor_p2_rotulo_do_filtro_da_materia_vem_do_locale_com_default_pt() {
        assert_eq!(rotulo_filtro_materia(Some("Summa course")), "Summa course");
        assert_eq!(rotulo_filtro_materia(Some("Matéria da Summa")), "Matéria da Summa");
        assert_eq!(rotulo_filtro_materia(None), "Matéria da Summa");
        assert_eq!(rotulo_filtro_materia(Some("  ")), "Matéria da Summa");
        assert!(dialogo_permite_criar_pasta("pasta-criar"));
        assert!(!dialogo_permite_criar_pasta("pasta"));
    }

    #[test]
    fn storage_prova_aceita_so_ler_e_gravar_de_um_token() {
        /* Fix-isolamento: a sonda do localStorage é inerte fora dos
           dois verbos com chave/valor de um token. */
        assert_eq!(storage_prova_de(None), "");
        assert_eq!(storage_prova_de(Some(String::new())), "");
        assert_eq!(
            storage_prova_de(Some("ler chave-prova".to_string())),
            "ler chave-prova"
        );
        assert_eq!(
            storage_prova_de(Some("gravar chave-prova valor-1".to_string())),
            "gravar chave-prova valor-1"
        );
        assert_eq!(
            storage_prova_de(Some("soltarler chave-prova".to_string())),
            "soltarler chave-prova"
        );
        assert_eq!(storage_prova_de(Some("apagar chave".to_string())), "");
        assert_eq!(storage_prova_de(Some("ler".to_string())), "");
        assert_eq!(storage_prova_de(Some("ler chave extra".to_string())), "");
        assert_eq!(storage_prova_de(Some("gravar chave".to_string())), "");
        assert_eq!(storage_prova_de(Some("gravar chave v1 v2".to_string())), "");
    }

    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    #[test]
    fn porta_antiloopback_de_so_aceita_modo_dinamico_canonico() {
        assert_eq!(porta_antiloopback_de(None), None);
        assert_eq!(porta_antiloopback_de(Some("lado".to_string())), None);
        assert_eq!(porta_antiloopback_de(Some("antiloopback-49152".to_string())), Some(49152));
        assert_eq!(porta_antiloopback_de(Some("antiloopback-1".to_string())), Some(1));
        assert_eq!(porta_antiloopback_de(Some("antiloopback-65535".to_string())), Some(65535));
        for invalido in [
            "antiloopback-0", "antiloopback-0001", "antiloopback-65536", "antiloopback-", "antiloopback-12x",
        ] {
            assert_eq!(porta_antiloopback_de(Some(invalido.to_string())), None, "{invalido}");
        }
    }

    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    #[test]
    fn janela_prova_antiloopback_url_e_protocolo_sem_csp() {
        assert_eq!(
            url_janela_prova_antiloopback_de(49152, false),
            "mesa-prova://localhost/index.html?modo=antiloopback-49152"
        );
        assert_eq!(
            url_janela_prova_antiloopback_de(49152, true),
            "http://mesa-prova.localhost/index.html?modo=antiloopback-49152"
        );
        let pedido = |caminho: &str, metodo: tauri::http::Method| {
            tauri::http::Request::builder()
                .method(metodo)
                .uri(format!("mesa-prova://localhost{caminho}"))
                .body(Vec::new())
                .expect("pedido do protocolo mesa-prova")
        };
        let inativo = responder_prova_antiloopback_com(false, pedido("/index.html", tauri::http::Method::GET));
        assert_eq!(inativo.status(), tauri::http::StatusCode::NOT_FOUND);
        let pagina = responder_prova_antiloopback_com(true, pedido("/index.html", tauri::http::Method::GET));
        assert_eq!(pagina.status(), tauri::http::StatusCode::OK);
        assert_eq!(
            pagina.headers().get(tauri::http::header::CONTENT_TYPE).and_then(|v| v.to_str().ok()),
            Some("text/html; charset=utf-8")
        );
        assert!(
            pagina.headers().get(tauri::http::header::CONTENT_SECURITY_POLICY).is_none(),
            "página de prova não leva CSP mascaradora"
        );
        let html = String::from_utf8_lossy(pagina.body()).to_string();
        assert!(html.contains("iniciarProvaAntiLoopbackJanela"));
        assert!(html.contains("alvosProvaAntiLoopback"));
        let script = responder_prova_antiloopback_com(true, pedido("/antiloopback-prova.mjs", tauri::http::Method::GET));
        assert_eq!(script.status(), tauri::http::StatusCode::OK);
        let js = String::from_utf8_lossy(script.body()).to_string();
        assert!(!js.lines().any(|linha| linha.starts_with("export ")), "script clássico não pode manter export");
        assert!(js.contains("iniciarProvaAntiLoopbackJanela();"));
        let metodo = responder_prova_antiloopback_com(true, pedido("/index.html", tauri::http::Method::POST));
        assert_eq!(metodo.status(), tauri::http::StatusCode::METHOD_NOT_ALLOWED);
        let ausente = responder_prova_antiloopback_com(true, pedido("/outra", tauri::http::Method::GET));
        assert_eq!(ausente.status(), tauri::http::StatusCode::NOT_FOUND);
    }
}

#[cfg(test)]
mod testes_tamanho_mini {
    use super::*;

    #[test]
    fn tamanho_que_chega_com_a_mudanca_de_telas_nao_passa_por_escolha() {
        let inicio = Instant::now();
        let mut mini = Assentada { firme: Some((360.0, 480.0)), nova: None };
        mini.notar((1100.0, 700.0), inicio);
        assert_eq!(mini.valendo(inicio + Duration::from_millis(600)), Some((360.0, 480.0)));
        /* Reaplicado o certo, o errado não fica esperando a vez. */
        mini.notar((360.0, 480.0), inicio + Duration::from_millis(700));
        assert_eq!(mini.valendo(inicio + Duration::from_secs(9)), Some((360.0, 480.0)));
    }

    #[test]
    fn tamanho_que_a_pessoa_deu_passa_a_valer() {
        let inicio = Instant::now();
        let mut mini = Assentada { firme: Some((360.0, 480.0)), nova: None };
        mini.notar((420.0, 560.0), inicio);
        assert_eq!(mini.valendo(inicio + ASSENTA), Some((420.0, 560.0)));
    }
}
