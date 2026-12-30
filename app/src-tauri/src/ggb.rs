//! GeoGebra da casca (Etapa B.4): o protocolo `mesa-ggb://` que serve a
//! página do applet e o pacote offline do cache isolado — o `mesa-ggb://`
//! do Electron (`ggb-pack-protocol.cjs`), com a mesma guarda de caminho —
//! e a loja das construções guardadas do tutor (`ggb-kept/<matéria>.kept.json`,
//! o histórico do `ggb-board.cjs`). O pacote não entra no bundle (licença
//! pessoal do GeoGebra, como na 1.5.3): vive fora do bundle, em
//! `<pasta de dados>/geogebra` (R16 — o `runtime/geogebra` da instalada
//! fiel) ou em `SUMMA_NATIVO_GGB_PACK`.

use crate::protocolo_custom::{autoridade_custom_canonica, html_com_lockdown_tauri};
use serde::{Deserialize, Serialize};
use std::path::{Component, Path, PathBuf};

/// Versão fixada do pacote offline (`PACK.version` do `geogebra-pack.cjs`
/// na 1.5.3). DECISÃO B.4 nº 1: a URL fixada da 932.1 (`installers/5.4/
/// geogebra-math-apps-bundle-5-4-932-1.zip`) responde 404 hoje; o pacote
/// oficial corrente é a 5.4.938.0, de mesma estrutura (`GeoGebra/
/// deployggb.js` + `HTML5/5.0/web3d/`). O pin acompanha o upstream.
pub const PACK_VERSION: &str = "5.4.938.0";
/// SHA-256 do zip oficial da versão fixada (calculado no download da
/// prova da B.4; o da 932.1 da 1.5.3 era `c139f3ed…278e96e`).
pub const PACK_SHA256: &str = "b4bd731751d1e60f939481063f791ec5587eca254749d49da0659192660a6979";
/// Arquivo de entrada conferido na leitura do pacote (`ENTRY`).
pub(crate) const PACK_ENTRY: &str = "GeoGebra/deployggb.js";
/// A página do applet (`public/ggb.html`, a mesma da fatia, com a ponte B.4),
/// embutida no binário e servida em `mesa-ggb://app/ggb.html` nos dois modos;
/// o Rust substitui o marcador de modo antes de responder.
const PAGINA_GGB: &str = include_str!("../../public/ggb.html");
/// Teto do base64 de uma construção guardada (`KEPT_MAX_B64` do host).
const KEPT_MAX_B64: usize = 400_000;

/* CSP por modo, servida pelo host em TODA resposta do protocolo. Não há
   `ipc:` nem `http(s)://ipc.localhost` em connect-src: no Windows isso impede
   o transporte fetch preferencial do Tauri e força medir/usar conscientemente
   o fallback de origem. `unsafe-inline` é exigido pela própria `ggb.html` da
   1.5.3; `unsafe-eval` fica de fora até a medição funcional exigir o contrário. */
const CSP_GGB_OFFLINE: &str = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; connect-src 'self' data: blob:; worker-src 'self' blob:; media-src 'self' data: blob:; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'; manifest-src 'none'";
const CSP_GGB_ONLINE: &str = "default-src 'none'; script-src 'self' 'unsafe-inline' https://geogebra.org https://*.geogebra.org; style-src 'self' 'unsafe-inline' https://geogebra.org https://*.geogebra.org; img-src 'self' data: blob: https://geogebra.org https://*.geogebra.org; font-src 'self' data: blob: https://geogebra.org https://*.geogebra.org; connect-src 'self' data: blob: https://geogebra.org https://*.geogebra.org wss://geogebra.org wss://*.geogebra.org; worker-src 'self' blob:; media-src 'self' data: blob: https://geogebra.org https://*.geogebra.org; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'; manifest-src 'none'";

/// A política do modo decidido pelo host (`pack_instalado`), nunca por query.
pub fn csp_ggb(offline: bool) -> &'static str {
    if offline { CSP_GGB_OFFLINE } else { CSP_GGB_ONLINE }
}

/// Página final servida pelo host: modo authoritative + lockdown Tauri antes
/// de qualquer script do applet. O marcador existe uma única vez no fonte.
pub fn pagina_ggb_host(offline: bool) -> Vec<u8> {
    let modo = if offline { "const OFFLINE=true;" } else { "const OFFLINE=false;" };
    let html = PAGINA_GGB.replacen("const OFFLINE=false;", modo, 1);
    html_com_lockdown_tauri(&html)
}

/// A pasta efetiva do pacote: `SUMMA_NATIVO_GGB_PACK` (não vazia) manda;
/// sem ela, `<pasta de dados>/geogebra` — dentro dos dados do usuário,
/// como o `runtime/geogebra` da fiel instalada (R16). Pura para o teste
/// de costura provar os dois defaults.
pub fn diretorio_do_pack_de(env_pack: Option<String>, raiz_casca: &Path) -> PathBuf {
    if let Some(dir) = env_pack.filter(|v| !v.trim().is_empty()) {
        return PathBuf::from(dir);
    }
    raiz_casca.join("geogebra")
}

/// Pasta do pacote offline: a env ou a pasta de dados corrente.
pub fn diretorio_do_pack() -> PathBuf {
    diretorio_do_pack_de(
        crate::prova_envs::ggb_pack(),
        &PathBuf::from(crate::dir_casca_sem_criar()),
    )
}

/// O pacote está instalado e inteiro? (o `readInstalledPack` do host:
/// `pack.json` com versão e hash fixados + arquivo de entrada presente).
pub fn pack_instalado(dir: &Path) -> bool {
    let info = std::fs::read_to_string(dir.join("pack.json"))
        .ok()
        .and_then(|texto| serde_json::from_str::<serde_json::Value>(&texto).ok());
    let confere = matches!(info, Some(ref v)
        if v.get("version").and_then(|x| x.as_str()) == Some(PACK_VERSION)
            && v.get("sha256").and_then(|x| x.as_str()) == Some(PACK_SHA256));
    confere && dir.join(PACK_ENTRY).is_file()
}

/// Decodifica `%XX` (o `decodeURIComponent` do handler Electron); `None`
/// quando o percentual é malformado ou o resultado não é UTF-8.
fn decodificar_percentual(texto: &str) -> Option<String> {
    let bytes = texto.as_bytes();
    let mut saida: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            if i + 2 >= bytes.len() {
                return None;
            }
            let hex = |b: u8| -> Option<u8> {
                match b {
                    b'0'..=b'9' => Some(b - b'0'),
                    b'a'..=b'f' => Some(b - b'a' + 10),
                    b'A'..=b'F' => Some(b - b'A' + 10),
                    _ => None,
                }
            };
            saida.push(hex(bytes[i + 1])? * 16 + hex(bytes[i + 2])?);
            i += 3;
        } else {
            saida.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(saida).ok()
}

/// Resolve um caminho pedido dentro da pasta do pacote (o
/// `resolvePackFile` do host): decodifica, recusa absoluto, `..` e
/// barra invertida, e confere o caminho real sob a raiz.
pub fn resolver_pacote(raiz: &Path, relativo: &str) -> Option<PathBuf> {
    let decodificado = decodificar_percentual(relativo)?;
    if decodificado.is_empty()
        || decodificado.contains('\\')
        || decodificado.contains('\0')
        || Path::new(&decodificado).is_absolute()
    {
        return None;
    }
    if Path::new(&decodificado)
        .components()
        .any(|c| matches!(c, Component::ParentDir | Component::RootDir | Component::Prefix(_)))
    {
        return None;
    }
    let raiz_real = crate::caminho::canonico(&raiz).ok()?;
    let candidato = crate::caminho::canonico(raiz_real.join(&decodificado)).ok()?;
    candidato.starts_with(&raiz_real).then_some(candidato)
}

/// Tipo de conteúdo por extensão (o mapa `TYPES` do handler Electron).
pub fn tipo_mime(caminho: &Path) -> &'static str {
    match caminho
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
        .as_str()
    {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "wasm" => "application/wasm",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" => "image/jpeg",
        "gif" => "image/gif",
        "ico" => "image/x-icon",
        "ttf" => "font/ttf",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "pem" => "application/x-pem-file",
        _ => "application/octet-stream",
    }
}

/// Atende um caminho do protocolo: `/ggb.html` (a página embutida),
/// `/pack/<caminho>` (arquivo do pacote) e 404 no resto — o roteamento do
/// `ggb-pack-protocol.cjs`, sem o host (o Tauri entrega qualquer host).
/// Devolve (status, tipo de conteúdo, corpo).
pub fn atender_pedido(raiz_pack: &Path, caminho: &str) -> (u16, &'static str, Vec<u8>) {
    if caminho == "/ggb.html" {
        return (200, "text/html; charset=utf-8", PAGINA_GGB.as_bytes().to_vec());
    }
    if let Some(relativo) = caminho.strip_prefix("/pack/") {
        let raiz = raiz_pack.join("GeoGebra");
        if let Some(arquivo) = resolver_pacote(&raiz, relativo) {
            if let Ok(corpo) = std::fs::read(&arquivo) {
                return (200, tipo_mime(&arquivo), corpo);
            }
        }
    }
    (404, "text/plain; charset=utf-8", "não encontrado".as_bytes().to_vec())
}

/* ---- Guarda de rede do applet (GGB-05): o `ggbOnlineAllowed` e o
   `blockNetwork` de `ggb-pack-protocol.cjs` da 1.5.3. No Electron a sessão
   própria da view (`webRequest.onBeforeRequest`) recusava antes de sair; no
   porte o iframe divide a janela, então o predicado canônico mora aqui e a
   execução mora no documento do applet (public/ggb.html, os dois modos), com
   o log fiel voltando pela ponte (ggb-shim.mjs). O modo segue o pacote: com o
   pack instalado o applet é offline e nenhuma rede sai; sem ele, online só
   para `geogebra.org`, o próprio app e `data:`/`blob:`/`mesa-ggb:`. */

/// Esquema normalizado e host de uma URL, ou `None` quando ela nem é URL
/// (o `new URL` do host fiel lançando). Parser mínimo para o predicado:
/// esquema `[a-z][a-z0-9+.-]*` antes do primeiro `:`, host entre `//` e o
/// próximo `/`, `?` ou `#`, sem userinfo nem porta, em minúsculas.
fn esquema_e_host(bruta: &str) -> Option<(String, String)> {
    let (esquema, resto) = bruta.split_once(':')?;
    let esquema = esquema.to_ascii_lowercase();
    let esquema_ok = esquema
        .chars()
        .next()
        .is_some_and(|c| c.is_ascii_alphabetic())
        && esquema
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '-' | '.'));
    if !esquema_ok {
        return None;
    }
    let Some(autoridade) = resto.strip_prefix("//") else {
        return Some((esquema, String::new()));
    };
    let fim = autoridade
        .find(['/', '?', '#'])
        .unwrap_or(autoridade.len());
    let mut host = &autoridade[..fim];
    if let Some(arroba) = host.rfind('@') {
        host = &host[arroba + 1..];
    }
    let host = if host.starts_with('[') {
        // IPv6 entre colchetes: o host é o endereço, sem a porta.
        host.split(']').next().unwrap_or(host)
    } else {
        host.split(':').next().unwrap_or(host)
    };
    Some((esquema, host.to_ascii_lowercase()))
}

/// O caminho de um `file:` local (o `fileURLToPath` do host), também com letra
/// de unidade no Windows; com host de rede, `None`.
fn caminho_de_file(bruta: &str) -> Option<PathBuf> {
    tauri::Url::parse(bruta).ok()?.to_file_path().ok()
}

/// O pedido pode sair da sessão online? (o `ggbOnlineAllowed` fiel):
/// `data:`/`blob:` e `mesa-ggb:` passam; http(s)/ws(s)/ftp só de
/// `geogebra.org` ou subdomínio; `file:` só de dentro de `pasta_app`
/// (caminho real, symlink para fora recusado); o resto não sai.
pub fn ggb_online_permitido(bruta: &str, pasta_app: &Path) -> bool {
    let Some((esquema, host)) = esquema_e_host(bruta) else {
        return false;
    };
    match esquema.as_str() {
        "data" | "blob" | "mesa-ggb" => true,
        "http" | "https" | "ws" | "wss" | "ftp" => {
            host == "geogebra.org" || host.ends_with(".geogebra.org")
        }
        "file" => {
            if pasta_app.as_os_str().is_empty() {
                return false;
            }
            let Some(caminho) = caminho_de_file(bruta) else {
                return false;
            };
            let (Ok(arquivo), Ok(base)) = (
                crate::caminho::canonico(caminho),
                crate::caminho::canonico(&pasta_app),
            ) else {
                return false;
            };
            arquivo == base || arquivo.starts_with(&base)
        }
        _ => false,
    }
}

/// No modo offline a rede está fechada? (o predicado do `blockNetwork`
/// fiel): os protocolos de rede recusam, URL inválida recusa, o resto passa.
pub fn rede_offline_bloqueada(bruta: &str) -> bool {
    match esquema_e_host(bruta) {
        Some((esquema, _)) => matches!(esquema.as_str(), "http" | "https" | "ws" | "wss" | "ftp"),
        None => true,
    }
}

/// O pedido pode sair no modo corrente? Offline força sem rede; online
/// segue o `ggbOnlineAllowed`. O modo vem do pacote (`pack_instalado`),
/// como o `offline` que o `geogebra-host.cjs` decide ao criar a view.
pub fn rede_permitida(offline: bool, bruta: &str, pasta_app: &Path) -> bool {
    if offline {
        !rede_offline_bloqueada(bruta)
    } else {
        ggb_online_permitido(bruta, pasta_app)
    }
}

/// O texto do log de recusa, fiel ao `appendLog('ggb', …)` do host: as
/// primeiras 200 unidades da URL (aqui, caracteres) com o modo nomeado.
pub fn texto_rede_recusada(offline: bool, bruta: &str) -> String {
    let modo = if offline { "offline" } else { "online" };
    let url: String = bruta.chars().take(200).collect();
    format!("rede recusada no GeoGebra {modo}: {url}")
}

fn resposta_ggb(
    status: tauri::http::StatusCode,
    offline: bool,
    tipo: &'static str,
    corpo: Vec<u8>,
) -> tauri::http::Response<Vec<u8>> {
    tauri::http::Response::builder()
        .status(status)
        .header(tauri::http::header::CONTENT_TYPE, tipo)
        .header(tauri::http::header::CONTENT_SECURITY_POLICY, csp_ggb(offline))
        .header(tauri::http::header::X_CONTENT_TYPE_OPTIONS, "nosniff")
        .body(corpo)
        .unwrap_or_else(|_| {
            tauri::http::Response::builder()
                .status(tauri::http::StatusCode::INTERNAL_SERVER_ERROR)
                .header(tauri::http::header::CONTENT_TYPE, "text/plain; charset=utf-8")
                .header(tauri::http::header::CONTENT_SECURITY_POLICY, csp_ggb(offline))
                .header(tauri::http::header::X_CONTENT_TYPE_OPTIONS, "nosniff")
                .body(Vec::new())
                .expect("resposta vazia do protocolo mesa-ggb")
        })
}

/// O manipulador do esquema `mesa-ggb`, para `register_uri_scheme_protocol`.
/// O wry reverte o workaround do Windows antes daqui; por isso a autoridade
/// canônica é sempre `mesa-ggb://app`, sem userinfo, porta nem outro host.
/// Força `GET` (`405` nos demais) e manda `X-Content-Type-Options: nosniff`
/// em `200`/`404`/`405`, como o `mesa-activity`.
pub fn responder(
    raiz_pack: &Path,
    pedido: tauri::http::Request<Vec<u8>>,
) -> tauri::http::Response<Vec<u8>> {
    let offline = pack_instalado(raiz_pack);
    if pedido.method() != tauri::http::Method::GET {
        return resposta_ggb(
            tauri::http::StatusCode::METHOD_NOT_ALLOWED,
            offline,
            "text/plain; charset=utf-8",
            "método não permitido".as_bytes().to_vec(),
        );
    }
    let host_valido = autoridade_custom_canonica(pedido.uri(), "mesa-ggb", "app");
    let caminho = pedido.uri().path();
    let (status, tipo, mut corpo) = if host_valido {
        atender_pedido(raiz_pack, caminho)
    } else {
        (404, "text/plain; charset=utf-8", "não encontrado".as_bytes().to_vec())
    };
    if status == 200 && caminho == "/ggb.html" {
        corpo = pagina_ggb_host(offline);
    }
    let codigo = if status == 404 {
        tauri::http::StatusCode::NOT_FOUND
    } else {
        tauri::http::StatusCode::OK
    };
    resposta_ggb(codigo, offline, tipo, corpo)
}

/* ---- Construções guardadas do tutor (`ggb-kept/<chave>.kept.json`) ---- */

/// Uma construção que saiu do quadro e ficou guardada para o "Voltar"
/// (o `KeptConstruction` do host).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConstrucaoGuardada {
    /// `tutor` (o desenho do tutor) ou `student` (o do aluno).
    pub origin: String,
    /// O desenho em base64 (`getBase64` do applet).
    pub b64: String,
    /// Quando guardou (milissegundos).
    pub at: f64,
}

/// O item é guardável? (o `isKept` do host: origem conhecida, base64 não
/// vazio até o teto e carimbo finito).
pub fn construcao_valida(item: &ConstrucaoGuardada) -> bool {
    (item.origin == "tutor" || item.origin == "student")
        && !item.b64.is_empty()
        && item.b64.len() <= KEPT_MAX_B64
        && item.b64
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'+' | b'/' | b'=' | b'\r' | b'\n'))
        && item.at.is_finite()
}

/// O nome do arquivo da matéria (`keptFileName` do host: o que não é
/// `[A-Za-z0-9_.-]` vira `_`; chave vazia é `default`).
pub fn nome_arquivo_guardadas(chave: &str) -> String {
    if chave.is_empty() {
        return "default.kept.json".to_string();
    }
    let limpo: String = chave
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '-') {
                c
            } else {
                '_'
            }
        })
        .collect();
    format!("{limpo}.kept.json")
}

/// A pasta do histórico na config isolada (`<casca>/ggb-kept`).
fn pasta_guardadas() -> PathBuf {
    PathBuf::from(format!("{}/ggb-kept", crate::dir_casca()))
}

/// As guardadas da matéria, da mais recente à mais antiga; arquivo ausente
/// ou estragado vale como nada guardado (o `read` do host).
#[tauri::command]
pub fn casca_ggb_guardados_ler(chave: String) -> Vec<ConstrucaoGuardada> {
    let arquivo = pasta_guardadas().join(nome_arquivo_guardadas(&chave));
    crate::config::ler_texto_com_retry(&arquivo)
        .ok()
        .and_then(|texto| serde_json::from_str::<Vec<ConstrucaoGuardada>>(&texto).ok())
        .map(|itens| itens.into_iter().filter(construcao_valida).collect())
        .unwrap_or_default()
}

/// Grava a lista (vazia apaga o arquivo, como o `write` do host). Item
/// inválido recusa a gravação inteira, com o recebido e o esperado.
#[tauri::command]
pub fn casca_ggb_guardados_gravar(
    chave: String,
    itens: Vec<ConstrucaoGuardada>,
) -> Result<(), String> {
    if let Some((indice, item)) = itens.iter().enumerate().find(|(_, item)| !construcao_valida(item)) {
        return Err(format!(
            "construções guardadas recusadas: item {indice} veio {{origin: {:?}, b64: {} caracteres, at: {}}}; \
             esperado origin \"tutor\" ou \"student\", b64 não vazio em base64 até {KEPT_MAX_B64} caracteres e at finito",
            item.origin,
            item.b64.len(),
            item.at
        ));
    }
    let pasta = pasta_guardadas();
    let arquivo = pasta.join(nome_arquivo_guardadas(&chave));
    if itens.is_empty() {
        let _ = std::fs::remove_file(arquivo);
        return Ok(());
    }
    std::fs::create_dir_all(&pasta)
        .map_err(|erro| format!("pasta das construções guardadas não criada: {erro}"))?;
    let texto = serde_json::to_string(&itens)
        .map_err(|erro| format!("construções guardadas não serializadas: {erro}"))?;
    crate::config::gravar_atomico(&arquivo, texto.as_bytes())
        .map_err(|erro| format!("construções guardadas não gravadas em {}: {erro}", arquivo.display()))
}

#[cfg(test)]
mod test_ggb {
    use super::{
        atender_pedido, construcao_valida, csp_ggb, diretorio_do_pack_de, ggb_online_permitido,
        nome_arquivo_guardadas, pack_instalado, pagina_ggb_host, rede_offline_bloqueada,
        rede_permitida, resolver_pacote, responder, texto_rede_recusada, tipo_mime,
        ConstrucaoGuardada, PACK_SHA256, PACK_VERSION,
    };
    use std::path::PathBuf;

    fn pasta_teste(nome: &str) -> PathBuf {
        let pasta = std::env::temp_dir()
            .join(format!("summa-nativo-ggb-{nome}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&pasta);
        std::fs::create_dir_all(&pasta).expect("pasta de teste");
        pasta
    }

    fn item(origin: &str, b64: &str, at: f64) -> ConstrucaoGuardada {
        ConstrucaoGuardada {
            origin: origin.to_string(),
            b64: b64.to_string(),
            at,
        }
    }

    #[test]
    fn pack_confere_versao_hash_e_entrada() {
        let pasta = pasta_teste("pack");
        assert!(!pack_instalado(&pasta), "sem pack.json não está instalado");
        std::fs::create_dir_all(pasta.join("GeoGebra")).unwrap();
        std::fs::write(pasta.join("GeoGebra/deployggb.js"), "// loader").unwrap();
        let info = format!(r#"{{"version":"{PACK_VERSION}","sha256":"{PACK_SHA256}"}}"#);
        std::fs::write(pasta.join("pack.json"), &info).unwrap();
        assert!(pack_instalado(&pasta), "versão+hash+entrada conferem");
        std::fs::write(pasta.join("pack.json"), r#"{"version":"0","sha256":"x"}"#).unwrap();
        assert!(!pack_instalado(&pasta), "outra versão é recusada");
        let _ = std::fs::remove_dir_all(&pasta);
    }

    #[test]
    fn pacote_recusa_saida_da_raiz() {
        let pasta = pasta_teste("raiz");
        let raiz = pasta.join("GeoGebra");
        std::fs::create_dir_all(raiz.join("sub")).unwrap();
        std::fs::write(raiz.join("sub/arquivo.js"), "js").unwrap();
        std::fs::write(pasta.join("segredo.txt"), "segredo").unwrap();
        assert!(resolver_pacote(&raiz, "sub/arquivo.js").is_some());
        assert!(resolver_pacote(&raiz, "../segredo.txt").is_none(), "sobe um nível");
        assert!(resolver_pacote(&raiz, "%2e%2e/segredo.txt").is_none(), "sobe codificado");
        assert!(resolver_pacote(&raiz, "sub\\arquivo.js").is_none(), "barra invertida");
        assert!(resolver_pacote(&raiz, "/segredo.txt").is_none(), "absoluto");
        assert!(resolver_pacote(&raiz, "nao-existe.js").is_none(), "ausente");
        let _ = std::fs::remove_dir_all(&pasta);
    }

    #[test]
    fn pedido_serve_pagina_pacote_e_404() {
        let pasta = pasta_teste("pedido");
        std::fs::create_dir_all(pasta.join("GeoGebra")).unwrap();
        std::fs::write(pasta.join("GeoGebra/deployggb.js"), "// loader").unwrap();
        let (status, tipo, corpo) = atender_pedido(&pasta, "/ggb.html");
        assert_eq!(status, 200);
        assert!(tipo.starts_with("text/html"));
        assert!(String::from_utf8_lossy(&corpo).contains("summa-ggb-pai"), "a página embutida é a com a ponte");
        let (status, tipo, corpo) = atender_pedido(&pasta, "/pack/deployggb.js");
        assert_eq!(status, 200);
        assert_eq!(tipo, "text/javascript; charset=utf-8");
        assert_eq!(corpo, b"// loader");
        let (status, _, corpo) = atender_pedido(&pasta, "/pack/%2e%2e/pack.json");
        assert_eq!(status, 404);
        assert_eq!(corpo, "não encontrado".as_bytes());
        let (status, _, _) = atender_pedido(&pasta, "/outra");
        assert_eq!(status, 404);
        let _ = std::fs::remove_dir_all(&pasta);
    }

    fn pedido_uri_metodo(bruta: &str, metodo: tauri::http::Method) -> tauri::http::Request<Vec<u8>> {
        tauri::http::Request::builder()
            .method(metodo)
            .uri(bruta)
            .body(Vec::new())
            .expect("pedido de teste do protocolo mesa-ggb")
    }

    fn pedido_uri(bruta: &str) -> tauri::http::Request<Vec<u8>> {
        pedido_uri_metodo(bruta, tauri::http::Method::GET)
    }

    fn instalar_pack_falso(pasta: &std::path::Path) {
        std::fs::create_dir_all(pasta.join("GeoGebra")).unwrap();
        std::fs::write(pasta.join("GeoGebra/deployggb.js"), "// loader").unwrap();
        let info = format!(r#"{{"version":"{PACK_VERSION}","sha256":"{PACK_SHA256}"}}"#);
        std::fs::write(pasta.join("pack.json"), &info).unwrap();
    }

    #[test]
    fn responder_exige_host_canonico_sem_userinfo_nem_porta() {
        let pasta = pasta_teste("host");
        let boa = responder(&pasta, pedido_uri("mesa-ggb://app/ggb.html"));
        assert_eq!(boa.status(), tauri::http::StatusCode::OK);
        assert!(boa.headers().contains_key(tauri::http::header::CONTENT_SECURITY_POLICY));
        assert_eq!(
            boa.headers().get(tauri::http::header::X_CONTENT_TYPE_OPTIONS).and_then(|v| v.to_str().ok()),
            Some("nosniff"),
            "nosniff no 200"
        );
        for bruta in [
            "mesa-ggb://evil/ggb.html",
            "mesa-ggb://user@app/ggb.html",
            "mesa-ggb://app:443/ggb.html",
            "mesa-ggb://app.evil.example/ggb.html",
        ] {
            let resposta = responder(&pasta, pedido_uri(bruta));
            assert_eq!(resposta.status(), tauri::http::StatusCode::NOT_FOUND, "{bruta}");
            assert_eq!(
                resposta.headers().get(tauri::http::header::X_CONTENT_TYPE_OPTIONS).and_then(|v| v.to_str().ok()),
                Some("nosniff"),
                "nosniff no 404: {bruta}"
            );
        }
        let _ = std::fs::remove_dir_all(&pasta);
    }

    #[test]
    fn responder_forca_get_e_erros_tem_csp_e_nosniff() {
        let pasta = pasta_teste("metodos");
        for metodo in [
            tauri::http::Method::POST,
            tauri::http::Method::HEAD,
            tauri::http::Method::PUT,
            tauri::http::Method::OPTIONS,
        ] {
            let resposta = responder(
                &pasta,
                pedido_uri_metodo("mesa-ggb://app/ggb.html", metodo.clone()),
            );
            assert_eq!(resposta.status(), tauri::http::StatusCode::METHOD_NOT_ALLOWED, "{metodo}");
            assert_eq!(
                resposta.headers().get(tauri::http::header::CONTENT_TYPE).and_then(|v| v.to_str().ok()),
                Some("text/plain; charset=utf-8")
            );
            assert_eq!(
                resposta.headers().get(tauri::http::header::CONTENT_SECURITY_POLICY).and_then(|v| v.to_str().ok()),
                Some(csp_ggb(false)),
                "CSP sempre presente no 405"
            );
            assert_eq!(
                resposta.headers().get(tauri::http::header::X_CONTENT_TYPE_OPTIONS).and_then(|v| v.to_str().ok()),
                Some("nosniff"),
                "nosniff sempre presente no 405"
            );
        }
        let _ = std::fs::remove_dir_all(&pasta);
    }

    #[test]
    fn modo_da_pagina_eh_decidido_pelo_pack_nunca_pela_query() {
        let pasta = pasta_teste("modo-host");
        let online = responder(&pasta, pedido_uri("mesa-ggb://app/ggb.html?mode=offline"));
        let texto_online = String::from_utf8_lossy(online.body()).to_string();
        assert!(texto_online.contains("const OFFLINE=false;"), "sem pack o host serve online mesmo com query adulterada");
        assert!(texto_online.find("data-mesa-tauri-lockdown").unwrap() < texto_online.find("loader.src").unwrap());
        instalar_pack_falso(&pasta);
        let offline = responder(&pasta, pedido_uri("mesa-ggb://app/ggb.html?mode=online"));
        let texto_offline = String::from_utf8_lossy(offline.body()).to_string();
        assert!(texto_offline.contains("const OFFLINE=true;"), "com pack o host serve offline mesmo com query adulterada");
        assert!(!texto_offline.contains("const OFFLINE=false;"), "marcador não fica ambíguo");
        let _ = std::fs::remove_dir_all(&pasta);
    }

    #[test]
    fn pagina_servida_tem_lockdown_de_invoke_antes_do_applet() {
        let texto = String::from_utf8_lossy(&pagina_ggb_host(true)).to_string();
        let lockdown = texto.find("data-mesa-tauri-lockdown").expect("lockdown presente");
        let loader = texto.find("loader.src").expect("loader do applet presente");
        assert!(lockdown < loader, "lockdown precisa anteceder qualquer script do applet");
        for marcador in [
            "__TAURI__",
            "__TAURI_INTERNALS__",
            "window.ipc",
            "chrome",
            "webview",
            "webkit",
            "messageHandlers",
            "bridge do Tauri indisponível neste documento",
        ] {
            assert!(texto.contains(marcador), "marcador ausente: {marcador}");
        }
    }

    #[test]
    fn csp_offline_e_online_fecham_ipc_objetos_frames_e_formularios() {
        for csp in [csp_ggb(true), csp_ggb(false)] {
            assert!(csp.contains("object-src 'none'"));
            assert!(csp.contains("frame-src 'none'"));
            assert!(csp.contains("form-action 'none'"));
            assert!(csp.contains("base-uri 'none'"));
            assert!(!csp.contains("ipc:"), "{csp}");
            assert!(!csp.contains("ipc.localhost"), "{csp}");
        }
        assert!(!csp_ggb(true).contains("geogebra.org"), "offline sem rede externa");
        assert!(csp_ggb(false).contains("https://*.geogebra.org"));
        assert!(csp_ggb(false).contains("wss://*.geogebra.org"));
        assert!(!csp_ggb(false).contains("http://geogebra.org"), "online não rebaixa para http");
        assert!(String::from_utf8_lossy(&pagina_ggb_host(true)).contains("const OFFLINE=true;"));
    }

    #[test]
    fn mime_e_nome_e_item_validos() {
        assert_eq!(tipo_mime(PathBuf::from("a/b.WASM").as_path()), "application/wasm");
        assert_eq!(tipo_mime(PathBuf::from("a/b.desconhecido").as_path()), "application/octet-stream");
        assert_eq!(nome_arquivo_guardadas(""), "default.kept.json");
        assert_eq!(nome_arquivo_guardadas("Cálculo I/2026"), "C_lculo_I_2026.kept.json");
        assert!(construcao_valida(&item("tutor", "QUJD", 1.0)));
        assert!(!construcao_valida(&item("outro", "QUJD", 1.0)));
        assert!(!construcao_valida(&item("tutor", "", 1.0)));
        assert!(!construcao_valida(&item("tutor", "QU JD", 1.0)));
        assert!(!construcao_valida(&item("tutor", "QUJD", f64::INFINITY)));
    }

    /// R16: sem a env, o pacote mora em `<dados>/geogebra`; a env manda.
    #[test]
    fn pack_sem_env_mora_na_pasta_de_dados() {
        let raiz = PathBuf::from("/dados");
        assert_eq!(diretorio_do_pack_de(None, &raiz), PathBuf::from("/dados/geogebra"));
        assert_eq!(
            diretorio_do_pack_de(Some("  ".to_string()), &raiz),
            PathBuf::from("/dados/geogebra")
        );
        assert_eq!(
            diretorio_do_pack_de(Some("/pacote-prova".to_string()), &raiz),
            PathBuf::from("/pacote-prova")
        );
    }

    /// GGB-05: a matriz do `ggb-online-filter.test.mjs` fiel — só
    /// `geogebra.org`, o app, `data:`/`blob:` e `mesa-ggb:` passam online.
    #[test]
    fn guarda_online_so_geogebra_e_o_app() {
        let pasta = pasta_teste("rede-online");
        std::fs::write(pasta.join("ggb.html"), "<html></html>").unwrap();
        let dentro = tauri::Url::from_file_path(pasta.join("ggb.html")).unwrap().to_string();
        for (bruta, esperado) in [
            ("https://www.geogebra.org/apps/deployggb.js", true),
            ("https://cdn.geogebra.org/x.js", true),
            ("https://geogebra.org/x", true),
            ("wss://www.geogebra.org/socket", true),
            ("https://geogebra.org.evil.example/x", false),
            ("https://evil.example/p.png?d=DADOS", false),
            ("http://127.0.0.1:9/p.png", false),
            ("ftp://evil.example/x", false),
            ("file:///etc/passwd", false),
            (dentro.as_str(), true),
            ("data:image/png;base64,iVBORw0=", true),
            ("blob:https://www.geogebra.org/x", true),
            ("mesa-ggb://app/pack/deployggb.js", true),
            ("javascript:alert(1)", false),
            ("nem-url", false),
        ] {
            assert_eq!(
                ggb_online_permitido(bruta, &pasta),
                esperado,
                "online: {bruta}"
            );
        }
        assert!(
            !ggb_online_permitido(&dentro, PathBuf::new().as_path()),
            "sem pasta do app, nem o file: de dentro passa"
        );
        let fora = pasta_teste("rede-fora");
        std::fs::write(fora.join("segredo.png"), "png").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(fora.join("segredo.png"), pasta.join("atalho.png")).unwrap();
        #[cfg(unix)]
        assert!(
            !ggb_online_permitido(
                &format!("file://{}/atalho.png", pasta.display()),
                &pasta
            ),
            "symlink dentro do app apontando para fora continua bloqueado"
        );
        let _ = std::fs::remove_dir_all(&pasta);
        let _ = std::fs::remove_dir_all(&fora);
    }

    /// GGB-05: com o pacote instalado o modo é offline e nenhuma rede sai
    /// (nem a do `geogebra.org`); os textos de recusa são os do host fiel.
    #[test]
    fn guarda_offline_forca_sem_rede_e_textos_fieis() {
        let pasta = pasta_teste("rede-offline");
        let app = pasta_teste("rede-app");
        // Sem pacote: online permitido para o `geogebra.org`.
        assert!(!pack_instalado(&pasta), "sem pack.json o modo é online");
        assert!(rede_permitida(false, "https://www.geogebra.org/apps/deployggb.js", &app));
        assert!(!rede_permitida(false, "https://sink.exemplo/p.png?d=DADOS", &app));
        // Com o pacote inteiro: offline forçado, rede nenhuma.
        std::fs::create_dir_all(pasta.join("GeoGebra")).unwrap();
        std::fs::write(pasta.join("GeoGebra/deployggb.js"), "// loader").unwrap();
        let info = format!(r#"{{"version":"{PACK_VERSION}","sha256":"{PACK_SHA256}"}}"#);
        std::fs::write(pasta.join("pack.json"), &info).unwrap();
        let offline = pack_instalado(&pasta);
        assert!(offline, "pacote conferido: o host fiel instala a sessão offline");
        for bruta in [
            "https://www.geogebra.org/apps/deployggb.js",
            "https://sink.exemplo/p.png?d=DADOS",
            "wss://www.geogebra.org/socket",
            "ftp://evil.example/x",
            "nem-url",
        ] {
            assert!(rede_offline_bloqueada(bruta), "offline bloqueia: {bruta}");
            assert!(!rede_permitida(offline, bruta, &app), "offline: {bruta}");
        }
        for bruta in [
            "mesa-ggb://app/ggb.html",
            "mesa-ggb://app/pack/deployggb.js",
            "data:image/png;base64,iVBORw0=",
            "blob:mesa-ggb://app/x",
        ] {
            assert!(!rede_offline_bloqueada(bruta), "offline passa: {bruta}");
            assert!(rede_permitida(offline, bruta, &app), "offline: {bruta}");
        }
        assert_eq!(
            texto_rede_recusada(false, "https://sink.exemplo/p.png?d=DADOS"),
            "rede recusada no GeoGebra online: https://sink.exemplo/p.png?d=DADOS"
        );
        assert_eq!(
            texto_rede_recusada(true, "https://www.geogebra.org/x"),
            "rede recusada no GeoGebra offline: https://www.geogebra.org/x"
        );
        let longa = format!("https://sink.exemplo/{}", "a".repeat(300));
        assert_eq!(
            texto_rede_recusada(false, &longa).chars().count(),
            "rede recusada no GeoGebra online: ".len() + 200
        );
        let _ = std::fs::remove_dir_all(&pasta);
        let _ = std::fs::remove_dir_all(&app);
    }
}
