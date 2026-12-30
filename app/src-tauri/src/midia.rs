//! Mídia local do histórico/conversa (R8 da revisão geral B.11), porte de
//! `desk/prompt-images.cjs` (`readableImage`), `desk/lib.cjs`
//! (`imageCandidates`), `desk/pdf-host.cjs` (canal `read-image`) e
//! `desk/history-media-host.cjs` (canal `history-media-read`) da 1.5.3.
//!
//! Abertura no sistema (`openImage`): o mesmo `readableImage` resolve o
//! caminho real; sem hit ou com SVG o erro sai codificado
//! (`IMAGEM_NAO_ENCONTRADA`/`IMAGEM_SVG`) para o shim trocar pelos textos
//! localizados fiéis; o acerto abre no aplicativo padrão e devolve nada.
//!
//! Duas leituras, duas formas fiéis:
//! - imagem por caminho (`readImage`): candidato sob a raiz permitida,
//!   extensão de imagem, arquivo real sob a raiz, teto de 25 MiB; acerto
//!   devolve `{name, dataUrl}`, qualquer recusa devolve `null` (o host fiel
//!   nunca lança neste canal — quem chama troca pelo fallback quebrado).
//! - mídia do histórico por id opaco (`historyMediaRead`): o id
//!   `hm-<32 hex>` é a única porta; a resolução sai do registro
//!   `history-media.json` da pasta isolada, nunca de um caminho mandado
//!   pelo renderer. Id malformado ou fora do registro recusa com o
//!   recebido e o esperado, como o `invalidRequest` fiel.
//!
//! DECISÃO R8-D1: a raiz permitida do porte é a pasta isolada da casca
//! (`dirCasca`, a mesma do `casca_dir`), no papel da `learningRoot` fiel;
//! as raízes de candidatos relativos são `[pasta-pai, pasta]` no papel de
//! `[dirname(deskDir), deskDir, runtime]` (sem runtime separado no porte).
//! O registro do histórico mora em disco (`history-media.json`) porque o
//! porte não tem um host de sessão residente: quem o popula, a cada
//! abertura da conversa, é `casca_midia_historico_gravar` em `midia_registro.rs` (o `register`
//! fiel, com os tetos `MAX_ENTRIES`/`MAX_TOTAL_BYTES`), alimentado pelo
//! markerize do shim (`criarMarkerizadorHistorico` em `midia-shim.mjs`)
//! sobre o payload do connect/openSession. Cada abertura substitui o
//! registro — o papel do `resetIfSessionChanged` fiel; o id embute a
//! sessão no hash, então o arquivo não guarda campo de sessão.

use serde::Serialize;
use std::path::{Component, Path, PathBuf};

/// Teto do `readableImage` fiel: 25 MiB.
const MAX_IMAGEM_BYTES: u64 = 25 * 1024 * 1024;
/// Tetos do `history-media-host` fiel.
const MAX_IMAGE_BYTES: u64 = 8 * 1024 * 1024;
const MAX_TOOL_OUTPUT_BYTES: u64 = 4 * 400000;
pub(crate) const MAX_RESPONSE_CHARS: usize = 12 * 1024 * 1024;
/// `imageCandidates` fiel corta a entrada em 4096 caracteres.
const MAX_ENTRADA_CHARS: usize = 4096;
const MAX_ID_CHARS: usize = 80;

/// `{name, dataUrl}` do canal `read-image` fiel.
#[derive(Debug, Serialize)]
pub struct ImagemLida {
    pub name: String,
    #[serde(rename = "dataUrl")]
    pub data_url: String,
}

/// Resposta do canal `history-media-read` fiel (`read` do host).
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MidiaHistorico {
    pub id: String,
    pub kind: String,
    pub mime: String,
    pub bytes: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub width: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub height: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
}

fn mime_da_extensao(extensao: &str) -> Option<&'static str> {
    match extensao.to_ascii_lowercase().as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "gif" => Some("image/gif"),
        "webp" => Some("image/webp"),
        "svg" => Some("image/svg+xml"),
        _ => None,
    }
}

/// O `LOCAL_IMAGE_PREFIX` + `IMAGE_EXT` do `lib.cjs` fiel: nem caminho
/// nu (`nome.png` sem barra) nem nome sem extensão de imagem passa.
fn entrada_de_imagem(bruto: &str) -> bool {
    let minusculo = bruto.to_ascii_lowercase();
    let extensao_ok = ["png", "jpg", "jpeg", "gif", "webp", "svg"]
        .iter()
        .any(|ext| minusculo.ends_with(&format!(".{ext}")));
    if !extensao_ok {
        return false;
    }
    bruto.starts_with("file://")
        || bruto.starts_with("./")
        || bruto.starts_with("../")
        || bruto.starts_with('/')
        || bruto.starts_with('\\')
        || minusculo.starts_with("desk/")
        || minusculo.starts_with("desk\\")
        || bruto.as_bytes().get(1) == Some(&b':') && bruto.as_bytes().get(2) == Some(&b'\\')
        || bruto.as_bytes().get(1) == Some(&b':') && bruto.as_bytes().get(2) == Some(&b'/')
}

/// Decodifica `%XX` como o `decodeURIComponent` fiel: qualquer escape
/// malformado ou UTF-8 inválido mantém a entrada crua (o `catch{}` fiel).
fn decodificar_percentual(texto: &str) -> String {
    let bytes = texto.as_bytes();
    let mut saida: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            let par = bytes.get(i + 1..i + 3).and_then(|p| std::str::from_utf8(p).ok());
            let valor = par.and_then(|p| u8::from_str_radix(p, 16).ok());
            match valor {
                Some(v) => {
                    saida.push(v);
                    i += 3;
                }
                None => return texto.to_string(),
            }
        } else {
            saida.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(saida).unwrap_or_else(|_| texto.to_string())
}

/// Normaliza `.`/`..` sem tocar o disco (o `path.resolve` fiel), sempre
/// absoluto: relativo ancora no diretório corrente.
fn resolver_lexical(caminho: &Path) -> PathBuf {
    let absoluto = if caminho.is_absolute() {
        caminho.to_path_buf()
    } else {
        std::env::current_dir()
            .unwrap_or_else(|_| PathBuf::from("/"))
            .join(caminho)
    };
    let mut saida = PathBuf::new();
    for componente in absoluto.components() {
        match componente {
            Component::RootDir => saida.push("/"),
            Component::CurDir => {}
            Component::ParentDir => {
                saida.pop();
            }
            Component::Normal(nome) => saida.push(nome),
            Component::Prefix(prefixo) => saida.push(prefixo.as_os_str()),
        }
    }
    saida
}

fn sob_a_raiz(caminho: &Path, base: &Path) -> bool {
    caminho != base && caminho.starts_with(base)
}

/// Candidatos do `imageCandidates` fiel sobre as raízes do porte.
fn candidatos_imagem(entrada: &str, base: &Path, raizes: &[PathBuf]) -> Vec<PathBuf> {
    if entrada.chars().count() > MAX_ENTRADA_CHARS {
        return Vec::new();
    }
    let mut bruto = entrada.trim().to_string();
    if bruto.starts_with('<') && bruto.ends_with('>') && bruto.len() >= 2 {
        bruto = bruto[1..bruto.len() - 1].to_string();
    }
    if bruto.to_ascii_lowercase().starts_with("file://") {
        bruto = bruto[7..].to_string();
        bruto = bruto.split(['?', '#']).next().unwrap_or("").to_string();
        bruto = decodificar_percentual(&bruto);
        if cfg!(windows) && bruto.starts_with('/') && bruto.as_bytes().get(2) == Some(&b':') {
            bruto = bruto[1..].to_string();
        }
    }
    if bruto.is_empty() || !entrada_de_imagem(&bruto) {
        return Vec::new();
    }
    let base_resolvida = resolver_lexical(base);
    if base_resolvida.as_os_str().is_empty() {
        return Vec::new();
    }
    let caminho_bruto = PathBuf::from(&bruto);
    let crus: Vec<PathBuf> = if caminho_bruto.is_absolute() {
        vec![resolver_lexical(&caminho_bruto)]
    } else {
        raizes
            .iter()
            .map(|raiz| resolver_lexical(&raiz.join(&caminho_bruto)))
            .collect()
    };
    crus.into_iter()
        .filter(|c| sob_a_raiz(c, &base_resolvida))
        .filter(|c| {
            c.extension()
                .and_then(|e| e.to_str())
                .is_some_and(|e| mime_da_extensao(e).is_some())
        })
        .collect()
}

/// Um candidato aprovado como o `readableImage` fiel: o caminho real
/// (`canonicalize`) sob a raiz, arquivo de imagem dentro do teto, com o
/// mime da extensão. Sem os bytes — quem lê é `ler_imagem`, quem só abre
/// no sistema é `abrir_imagem`.
fn candidato_legivel(candidato: &Path, base: &Path) -> Option<(PathBuf, &'static str)> {
    let real = crate::caminho::canonico(&candidato).ok()?;
    if !sob_a_raiz(&real, base) {
        return None;
    }
    let stat = std::fs::metadata(&real).ok()?;
    if !stat.is_file() || stat.len() > MAX_IMAGEM_BYTES {
        return None;
    }
    let mime = real
        .extension()
        .and_then(|e| e.to_str())
        .and_then(mime_da_extensao)?;
    Some((real, mime))
}

/// Os candidatos aprovados do `readableImage` fiel sobre a pasta isolada,
/// na ordem dos candidatos (sem ler os bytes).
fn imagens_legiveis(dir: &Path, entrada: &str) -> Vec<(PathBuf, &'static str)> {
    let Ok(base) = crate::caminho::canonico(&dir) else { return Vec::new() };
    let pai = dir.parent().map(Path::to_path_buf).unwrap_or_else(|| dir.to_path_buf());
    let raizes = [pai, dir.to_path_buf()];
    candidatos_imagem(entrada, dir, &raizes)
        .iter()
        .filter_map(|c| candidato_legivel(c, &base))
        .collect()
}

/// O `readableImage` fiel sobre a pasta isolada: acerto → `{name, dataUrl}`,
/// recusa → `None` (o canal devolve `null`, nunca lança).
pub fn ler_imagem(dir: &Path, entrada: &str) -> Option<ImagemLida> {
    for (real, mime) in imagens_legiveis(dir, entrada) {
        let Ok(bytes) = std::fs::read(&real) else { continue };
        let nome = real
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| real.to_string_lossy().into_owned());
        return Some(ImagemLida {
            name: nome,
            data_url: format!("data:{mime};base64,{}", crate::base64_codificar(&bytes)),
        });
    }
    None
}

/// Código do `open-image` fiel sem hit (`err.pdf.imageGone`): o shim o
/// troca pelo texto localizado que o chamador mostra no toast.
const CODIGO_IMAGEM_NAO_ENCONTRADA: &str = "IMAGEM_NAO_ENCONTRADA";
/// Código do `open-image` fiel com SVG (`err.pdf.svgOnly`), idem.
const CODIGO_IMAGEM_SVG: &str = "IMAGEM_SVG";

/// Abre `caminho` no aplicativo padrão do sistema, como o
/// `shell.openPath` fiel. Falha de abertura vira erro com o recebido e o
/// esperado — o texto que o toast do chamador mostra. A costura de prova
/// `prova_envs::casca_midia_sem_abrir` só registra (a das provas, como
/// a do log em `desklog.rs`): nenhum app é lançado.
fn abrir_com_aplicativo_padrao(caminho: &Path) -> Result<(), String> {
    if crate::prova_envs::casca_midia_sem_abrir() {
        diag!("[casca-midia] imagem aberta (costura sem abrir) caminho={}", caminho.display());
        return Ok(());
    }
    crate::abrir_so::abrir_caminho(caminho).map_err(|erro| {
        format!(
            "open-image: recebido caminho {caminho:?}; esperado abertura no aplicativo padrão do sistema: {erro}."
        )
    })
}

/// O canal `open-image` fiel (`desk/pdf-host.cjs:95`): resolve como o
/// `readableImage`; sem hit recusa com `CODIGO_IMAGEM_NAO_ENCONTRADA`, SVG
/// recusa com `CODIGO_IMAGEM_SVG` (o shim troca os dois pelos textos
/// localizados `err.pdf.imageGone`/`err.pdf.svgOnly`, como o `uiMsg`
/// fiel) e o acerto abre o caminho real no aplicativo padrão do sistema,
/// devolvendo nada — como o host fiel, que só lança.
pub fn abrir_imagem(dir: &Path, entrada: &str) -> Result<(), String> {
    let Some((real, mime)) = imagens_legiveis(dir, entrada).into_iter().next() else {
        return Err(format!(
            "{CODIGO_IMAGEM_NAO_ENCONTRADA}: recebido caminho {entrada:?}; esperado arquivo de imagem sob a raiz isolada (png/jpg/jpeg/gif/webp/svg de até {} MiB).",
            MAX_IMAGEM_BYTES / 1024 / 1024
        ));
    };
    if mime == "image/svg+xml" {
        return Err(format!(
            "{CODIGO_IMAGEM_SVG}: recebido caminho {entrada:?}; esperado imagem não-SVG para abrir no aplicativo padrão do sistema."
        ));
    }
    abrir_com_aplicativo_padrao(&real)
}

/// O `MARKER_ID` fiel: `hm-` + 32 hex minúsculos, conferidos em ASCII.
pub fn id_historico_valido(id: &str) -> bool {
    id.len() == 35
        && id.starts_with("hm-")
        && id[3..].bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

fn erro_id(recebido: &str) -> String {
    format!(
        "history-media-read: recebido id {recebido:?}; esperado id no formato \"hm-<32 hex>\" (string de até {MAX_ID_CHARS} caracteres)."
    )
}

/// Lê o registro `history-media.json` da pasta isolada (mapa id → entrada
/// na forma do `HistoryMediaEntry` fiel). Arquivo ausente ou quebrado
/// vale como registro vazio — quem chama recusa o id como fora do registro.
fn registro_historico(dir: &Path) -> serde_json::Map<String, serde_json::Value> {
    let texto = crate::config::ler_texto_com_retry(&dir.join("history-media.json")).unwrap_or_default();
    serde_json::from_str::<serde_json::Value>(&texto)
        .ok()
        .and_then(|v| match v {
            serde_json::Value::Object(mapa) => Some(mapa),
            _ => None,
        })
        .unwrap_or_default()
}

/// O `read(id)` do `history-media-host` fiel sobre o registro em disco:
/// forma do id, presença no registro, tetos de bytes e de resposta.
pub fn ler_midia_historico(dir: &Path, id: &str) -> Result<MidiaHistorico, String> {
    if id.chars().count() > MAX_ID_CHARS || !id_historico_valido(id) {
        return Err(erro_id(id));
    }
    let registro = registro_historico(dir);
    let Some(entrada) = registro.get(id).filter(|e| e.is_object()) else {
        return Err(format!(
            "history-media-read: recebido id {id:?}; esperado id de mídia do registro do histórico."
        ));
    };
    let kind = entrada.get("kind").and_then(|v| v.as_str()).unwrap_or("");
    let mime = entrada.get("mime").and_then(|v| v.as_str()).unwrap_or("");
    let bytes = entrada.get("bytes").and_then(|v| v.as_u64()).unwrap_or(0);
    let teto = match kind {
        "image" => MAX_IMAGE_BYTES,
        "tool-output" => MAX_TOOL_OUTPUT_BYTES,
        outro => {
            return Err(format!(
                "history-media-read: recebido tipo de mídia {outro:?} para o id {id:?}; esperado \"image\" ou \"tool-output\"."
            ))
        }
    };
    if bytes > teto {
        return Err(format!(
            "history-media-read: recebido bytes {bytes} para o id {id:?}; esperado um inteiro de 0 a {teto}."
        ));
    }
    let largura = entrada.get("width").and_then(|v| v.as_u64()).filter(|w| *w > 0);
    let altura = entrada.get("height").and_then(|v| v.as_u64()).filter(|h| *h > 0);
    let base = MidiaHistorico {
        id: id.to_string(),
        kind: kind.to_string(),
        mime: mime.to_string(),
        bytes,
        width: largura,
        height: altura,
        data_url: None,
        text: None,
    };
    if kind == "image" {
        let data_url = entrada.get("dataUrl").and_then(|v| v.as_str()).unwrap_or("");
        if data_url.is_empty() || data_url.chars().count() > MAX_RESPONSE_CHARS || !data_url.starts_with("data:image/") {
            return Err(format!(
                "history-media-read: recebido dataUrl de {} caracteres para o id {id:?}; esperado string(1..{MAX_RESPONSE_CHARS}) começando com \"data:image/\".",
                data_url.chars().count()
            ));
        }
        return Ok(MidiaHistorico { data_url: Some(data_url.to_string()), ..base });
    }
    let texto = entrada.get("text").and_then(|v| v.as_str()).unwrap_or("");
    if texto.is_empty() || texto.chars().count() > MAX_RESPONSE_CHARS {
        return Err(format!(
            "history-media-read: recebido texto de {} caracteres para o id {id:?}; esperado string(1..{MAX_RESPONSE_CHARS}).",
            texto.chars().count()
        ));
    }
    Ok(MidiaHistorico { text: Some(texto.to_string()), ..base })
}

/* A pasta vem do host. Aceitar a da janela deixaria um conteúdo hostil ler ou
   abrir imagem de qualquer lugar do disco. */

/// `readImage` do shim: o canal `read-image` fiel devolve hit ou `null`.
#[tauri::command(async)]
pub fn casca_midia_imagem_ler(estado: tauri::State<'_, crate::EstadoConfig>, caminho: String) -> Option<ImagemLida> {
    let dir = crate::casca_dir_do_estado(&estado, "casca_midia_imagem_ler").ok()?;
    ler_imagem(Path::new(&dir), &caminho)
}

/// `openImage` do shim: o canal `open-image` fiel abre no sistema.
#[tauri::command]
pub fn casca_midia_imagem_abrir(estado: tauri::State<'_, crate::EstadoConfig>, caminho: String) -> Result<(), String> {
    let dir = crate::casca_dir_do_estado(&estado, "casca_midia_imagem_abrir")?;
    abrir_imagem(Path::new(&dir), &caminho)
}

/// `historyMediaRead` do shim: o canal `history-media-read` fiel.
#[tauri::command(async)]
pub fn casca_midia_historico_ler(estado: tauri::State<'_, crate::EstadoConfig>, id: String) -> Result<MidiaHistorico, String> {
    let dir = crate::casca_dir_do_estado(&estado, "casca_midia_historico_ler")?;
    ler_midia_historico(Path::new(&dir), &id)
}

#[cfg(test)]
mod testes_midia {
    use super::{abrir_imagem, id_historico_valido, ler_imagem, ler_midia_historico};
    use std::path::PathBuf;

    /// Raiz isolada nomeada por teste (o `SUMMA_NATIVO_CASCA_DIR` das provas).
    fn raiz_isolada(nome: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("summa-r8-{}-{nome}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("saida")).expect("criar raiz isolada");
        dir
    }

    /// PNG sintético mínimo (1×1), gerado aqui — o mesmo desenho dos
    /// vetores de `lib.rs`: assinatura + IHDR/IDAT/IEND crus.
    const PNG_SINTETICO: [u8; 8] = [137, 80, 78, 71, 13, 10, 26, 10];

    fn gravar_png(dir: &PathBuf) -> PathBuf {
        let caminho = dir.join("saida").join("figura-r8.png");
        std::fs::write(&caminho, PNG_SINTETICO).expect("gravar PNG sintético");
        caminho
    }

    #[test]
    fn id_do_historico_exige_hm_mais_32_hex_minusculos() {
        assert!(id_historico_valido("hm-0123456789abcdef0123456789abcdef"));
        assert!(!id_historico_valido("hm-0123456789ABCDEF0123456789ABCDEF"));
        assert!(!id_historico_valido("hm-0123"));
        assert!(!id_historico_valido("hm-0123456789abcdef0123456789abcdef0"));
        assert!(!id_historico_valido("0123456789abcdef0123456789abcdef"));
        assert!(!id_historico_valido("hm-0123456789abcdef0123456789abcdeg"));
        assert!(!id_historico_valido("hm-../0123456789abcdef0123456789ab"));
        assert!(!id_historico_valido(""));
    }

    #[test]
    fn imagem_dentro_da_raiz_le_os_bytes_certos() {
        let dir = raiz_isolada("leitura");
        let caminho = gravar_png(&dir);
        let hit = ler_imagem(&dir, caminho.to_str().expect("caminho utf8")).expect("hit absoluto");
        assert_eq!(hit.name, "figura-r8.png");
        assert_eq!(hit.data_url, "data:image/png;base64,iVBORw0KGgo=");

        let relativo = ler_imagem(&dir, "./saida/figura-r8.png").expect("hit relativo pela raiz");
        assert_eq!(relativo.data_url, hit.data_url);

        let via_arquivo = ler_imagem(&dir, &format!("file://{}?consulta=1", caminho.display()))
            .expect("hit file://");
        assert_eq!(via_arquivo.name, "figura-r8.png");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn imagem_fora_da_raiz_ou_sem_extensao_recusa_sem_hit() {
        let dir = raiz_isolada("recusa");
        let _caminho = gravar_png(&dir);
        // `..` lexical sai da raiz antes de tocar o disco.
        assert!(ler_imagem(&dir, "../saida/figura-r8.png").is_none());
        assert!(ler_imagem(&dir, "/etc/passwd.png").is_none());
        // Sem prefixo local nem extensão de imagem: o fiel nem candidata.
        std::fs::write(dir.join("saida/nota.txt"), b"texto").expect("gravar txt");
        assert!(ler_imagem(&dir, "./saida/nota.txt").is_none());
        assert!(ler_imagem(&dir, "figura-r8.png").is_none());
        assert!(ler_imagem(&dir, "./saida/ausente.png").is_none());
        assert!(ler_imagem(&dir, &"a".repeat(5000)).is_none());
        let _ = std::fs::remove_dir_all(&dir);
    }

    fn gravar_registro(dir: &PathBuf, corpo: &str) {
        std::fs::write(dir.join("history-media.json"), corpo).expect("gravar registro");
    }

    #[test]
    fn historico_valido_devolve_a_forma_do_canal_fiel() {
        let dir = raiz_isolada("historico");
        gravar_registro(
            &dir,
            r#"{
              "hm-0123456789abcdef0123456789abcdef": {
                "kind": "image", "mime": "image/png", "bytes": 8,
                "width": 1, "height": 1,
                "dataUrl": "data:image/png;base64,iVBORw0KGgo="
              },
              "hm-fedcba9876543210fedcba9876543210": {
                "kind": "tool-output", "mime": "text/plain", "bytes": 11,
                "text": "saida longa"
              }
            }"#,
        );
        let imagem = ler_midia_historico(&dir, "hm-0123456789abcdef0123456789abcdef").expect("imagem");
        assert_eq!(imagem.kind, "image");
        assert_eq!(imagem.mime, "image/png");
        assert_eq!(imagem.bytes, 8);
        assert_eq!(imagem.width, Some(1));
        assert_eq!(imagem.data_url.as_deref(), Some("data:image/png;base64,iVBORw0KGgo="));
        assert!(imagem.text.is_none());

        let saida = ler_midia_historico(&dir, "hm-fedcba9876543210fedcba9876543210").expect("saída");
        assert_eq!(saida.kind, "tool-output");
        assert_eq!(saida.text.as_deref(), Some("saida longa"));
        assert!(saida.data_url.is_none());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn historico_recusa_id_malformado_desconhecido_e_acima_do_teto() {
        let dir = raiz_isolada("historico-recusa");
        gravar_registro(
            &dir,
            r#"{
              "hm-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa": {
                "kind": "image", "mime": "image/png", "bytes": 99999999,
                "dataUrl": "data:image/png;base64,AAAA"
              },
              "hm-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb": {
                "kind": "image", "mime": "image/png", "bytes": 4,
                "dataUrl": "https://fora.example/x.png"
              }
            }"#,
        );
        let malformado = ler_midia_historico(&dir, "hm-XYZ").unwrap_err();
        assert!(malformado.contains("hm-XYZ") && malformado.contains("hm-<32 hex>"), "erro: {malformado}");
        let desconhecido =
            ler_midia_historico(&dir, "hm-cccccccccccccccccccccccccccccccc").unwrap_err();
        assert!(
            desconhecido.contains("hm-cccccccccccccccccccccccccccccccc")
                && desconhecido.contains("registro do histórico"),
            "erro: {desconhecido}"
        );
        let teto = ler_midia_historico(&dir, "hm-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa").unwrap_err();
        assert!(teto.contains("99999999") && teto.contains("8388608"), "erro: {teto}");
        let sem_prefixo = ler_midia_historico(&dir, "hm-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb").unwrap_err();
        assert!(sem_prefixo.contains("data:image/"), "erro: {sem_prefixo}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    #[test]
    fn abrir_imagem_aceita_png_e_relativo_sob_a_raiz_sem_lancar_app() {
        // Costura das provas: resolve e registra sem lançar aplicativo.
        let _trava = crate::prova_envs::TRAVA_ENV_TESTES
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        std::env::set_var("SUMMA_NATIVO_CASCA_MIDIA_SEM_ABRIR", "1");
        let dir = raiz_isolada("abrir-ok");
        let caminho = gravar_png(&dir);
        assert_eq!(abrir_imagem(&dir, caminho.to_str().expect("caminho utf8")), Ok(()));
        assert_eq!(abrir_imagem(&dir, "./saida/figura-r8.png"), Ok(()));
        std::env::remove_var("SUMMA_NATIVO_CASCA_MIDIA_SEM_ABRIR");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(not(any(feature = "prova-sondas", debug_assertions)))]
    #[test]
    fn release_negativo_ignora_costura_de_midia_sem_abrir() {
        let _trava = crate::prova_envs::TRAVA_ENV_TESTES
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        std::env::set_var("SUMMA_NATIVO_CASCA_MIDIA_SEM_ABRIR", "1");
        let costura = crate::prova_envs::casca_midia_sem_abrir();
        std::env::remove_var("SUMMA_NATIVO_CASCA_MIDIA_SEM_ABRIR");
        assert!(
            !costura,
            "release sem prova-sondas ignora a costura de mídia sem abrir"
        );
    }

    #[test]
    fn abrir_imagem_recusa_svg_com_o_codigo_que_o_shim_localiza() {
        let dir = raiz_isolada("abrir-svg");
        let svg = dir.join("saida/figura.svg");
        std::fs::write(&svg, b"<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>").expect("gravar svg");
        let erro = abrir_imagem(&dir, svg.to_str().expect("caminho utf8")).unwrap_err();
        assert!(erro.starts_with("IMAGEM_SVG:"), "erro: {erro}");
        assert!(erro.contains("figura.svg") && erro.contains("não-SVG"), "erro: {erro}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn abrir_imagem_recusa_ausente_fora_da_raiz_e_acima_do_teto_nomeando_o_recebido() {
        let dir = raiz_isolada("abrir-recusa");
        let _ = gravar_png(&dir);
        // Arquivo esparso acima dos 25 MiB do `readableImage` fiel.
        let grande = dir.join("saida/grande.png");
        std::fs::File::create(&grande)
            .and_then(|f| f.set_len(26 * 1024 * 1024))
            .expect("criar PNG esparso acima do teto");
        for entrada in [
            "/fora/da/raiz.png",
            "../saida/figura-r8.png",
            grande.to_str().expect("caminho utf8"),
            "figura-r8.png",
            "./saida/ausente.png",
        ] {
            let erro = abrir_imagem(&dir, entrada).unwrap_err();
            assert!(erro.starts_with("IMAGEM_NAO_ENCONTRADA:"), "entrada {entrada}: {erro}");
            // O erro cita o caminho como texto entre aspas: `\\` no Windows.
            assert!(erro.contains(&format!("{entrada:?}")), "entrada {entrada} nomeada: {erro}");
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

}
