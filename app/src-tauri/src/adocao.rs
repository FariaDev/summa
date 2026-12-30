//! Adoção de pacote importado (`desk/src/study-data/adopt-package.cjs` e
//! `desk/main.cjs:280-285` da 1.5.3): o I/O confinado da adoção mora aqui.
//! O módulo JS (`casca-real/adocao-pacote.mjs`) decide a mescla por matéria
//! (review, bookmarks, resume, pdf-notes), o recorte de `resume.xopp` e as
//! conversas; o Rust guarda os backups em memória, grava atômico (0600),
//! cria as conversas nativas em `<casca>/conversations/` e, em falha (inclusive
//! a gravação da config, que é o último passo), devolve os bytes de antes e
//! apaga as conversas criadas. Os caminhos de escrita são resolvidos pelo
//! host a partir de `dir_casca` e de uma lista fechada de nomes; nunca vêm da
//! webview.
//!
//! Layout atual do porte: `review.json` e `pdf-notes.json` moram em
//! `estudo/` (o caminho fechado de `casca_estudo_*`); `bookmarks.json` e
//! `resume.json` ficam na raiz do runtime; as conversas nativas continuam em
//! `conversations/(claude|opencode)-<uuid>.json`.

use crate::pacote::EstadoPacote;
use serde::Serialize;
use serde_json::Value;
use std::fs;
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;

pub const LOJAS: [&str; 4] = ["review.json", "bookmarks.json", "resume.json", "pdf-notes.json"];
pub const MAX_LOJA_BYTES: usize = 8 * 1024 * 1024;
/// Teto da conversa lida do pacote importado para adoção (descritor JSON de
/// transcrição). 64 MiB cobre o teto de exportação do porte (32 MiB no
/// descritor, `entradas_conversas`) e entradas de zip aceitas no import.
pub const MAX_CONVERSA_PACOTE_BYTES: usize = 64 * 1024 * 1024;

#[derive(Debug, PartialEq, Serialize)]
pub struct LeituraLocal {
    pub tipo: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub texto: Option<String>,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct LeituraPacote {
    pub existe: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub texto: Option<String>,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct CaminhoCriado {
    pub caminho: String,
}

/// Estado da transação de adoção: bytes originais das lojas (na ordem em que
/// foram escritas, como o `Map` fiel) e nomes das conversas criadas.
#[derive(Default)]
pub(crate) struct EstadoAdocao {
    pub(crate) ativa: bool,
    pub(crate) backups: Vec<(String, Option<Vec<u8>>)>,
    pub(crate) criadas: Vec<String>,
}

static ADOCAO: Mutex<EstadoAdocao> = Mutex::new(EstadoAdocao {
    ativa: false,
    backups: Vec::new(),
    criadas: Vec::new(),
});

fn trava() -> Result<std::sync::MutexGuard<'static, EstadoAdocao>, String> {
    ADOCAO
        .lock()
        .map_err(|_| "casca_adocao: trava envenenada; esperado estado íntegro.".to_string())
}

fn nome_valido(nome: &str) -> bool {
    LOJAS.contains(&nome)
}

fn caminho_loja(dir: &Path, nome: &str) -> Result<PathBuf, String> {
    if !nome_valido(nome) {
        return Err(format!(
            "casca_adocao: recebido nome {nome:?}; esperado um de {LOJAS:?}."
        ));
    }
    Ok(match nome {
        "review.json" | "pdf-notes.json" => dir.join("estudo").join(nome),
        _ => dir.join(nome),
    })
}

/// `readLocal` fiel: `lstat` sem seguir link; link simbólico, arquivo que não
/// é objeto e JSON ilegível são decididos pelo JS a partir deste resultado.
pub(crate) fn ler_local(dir: &Path, nome: &str) -> Result<LeituraLocal, String> {
    let caminho = caminho_loja(dir, nome)?;
    let meta = match fs::symlink_metadata(&caminho) {
        Ok(meta) => meta,
        Err(_) => {
            return Ok(LeituraLocal {
                tipo: "ausente",
                texto: None,
            })
        }
    };
    if meta.file_type().is_symlink() {
        return Ok(LeituraLocal {
            tipo: "link",
            texto: None,
        });
    }
    if !meta.is_file() {
        return Ok(LeituraLocal {
            tipo: "nao_arquivo",
            texto: None,
        });
    }
    if meta.len() as usize > MAX_LOJA_BYTES {
        return Ok(LeituraLocal {
            tipo: "ilegivel",
            texto: None,
        });
    }
    match fs::read(&caminho) {
        Ok(bytes) => Ok(LeituraLocal {
            tipo: "texto",
            texto: Some(String::from_utf8_lossy(&bytes).into_owned()),
        }),
        Err(_) => Ok(LeituraLocal {
            tipo: "ilegivel",
            texto: None,
        }),
    }
}

pub(crate) fn iniciar(estado: &mut EstadoAdocao) {
    estado.ativa = true;
    estado.backups.clear();
    estado.criadas.clear();
}

fn garantir_ativa(estado: &mut EstadoAdocao) {
    if !estado.ativa {
        iniciar(estado);
    }
}

/// `put` fiel: guarda os bytes originais uma vez por loja e grava atômico.
pub(crate) fn gravar_loja(
    dir: &Path,
    estado: &mut EstadoAdocao,
    nome: &str,
    texto: &str,
) -> Result<(), String> {
    let caminho = caminho_loja(dir, nome)?;
    if texto.len() > MAX_LOJA_BYTES {
        return Err(format!(
            "casca_adocao_gravar_loja: recebido {} bytes em {nome:?}; esperado no máximo {MAX_LOJA_BYTES} bytes.",
            texto.len()
        ));
    }
    serde_json::from_str::<Value>(texto).map_err(|e| {
        format!(
            "casca_adocao_gravar_loja: recebido JSON inválido ({e}) em {nome:?}; esperado JSON válido."
        )
    })?;
    garantir_ativa(estado);
    if !estado.backups.iter().any(|(item, _)| item == nome) {
        let backup = match fs::symlink_metadata(&caminho) {
            Ok(meta) if meta.file_type().is_symlink() => {
                return Err(format!(
                    "casca_adocao_gravar_loja: recebido {nome:?} como link simbólico; esperado arquivo regular."
                ))
            }
            Ok(meta) if meta.is_file() => Some(fs::read(&caminho).map_err(|e| {
                format!("casca_adocao_gravar_loja: leitura de {nome:?} falhou: {e}.")
            })?),
            Ok(_) => {
                return Err(format!(
                    "casca_adocao_gravar_loja: recebido {nome:?} ocupado por algo que não é arquivo."
                ))
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
            Err(e) => {
                return Err(format!(
                    "casca_adocao_gravar_loja: metadados de {nome:?} falharam: {e}."
                ))
            }
        };
        estado.backups.push((nome.to_string(), backup));
    }
    crate::config::gravar_atomico_privado(&caminho, texto.as_bytes())
}

/// Rollback fiel: devolve cada loja aos bytes de antes (ou remove se não
/// existia) e apaga só as conversas criadas nesta adoção. Falhas de cada
/// arquivo são engolidas como no `catch {}` da 1.5.3.
pub(crate) fn desfazer(dir: &Path, estado: &mut EstadoAdocao) {
    for (nome, backup) in &estado.backups {
        if let Ok(caminho) = caminho_loja(dir, nome) {
            match backup {
                None => {
                    let _ = fs::remove_file(&caminho);
                }
                Some(bytes) => {
                    let _ = crate::config::gravar_atomico_privado(&caminho, bytes);
                }
            }
        }
    }
    for nome in &estado.criadas {
        let _ = crate::anexos_conversa::remover_conversa(dir, nome);
    }
    estado.ativa = false;
    estado.backups.clear();
    estado.criadas.clear();
}

pub(crate) fn confirmar(estado: &mut EstadoAdocao) {
    estado.ativa = false;
    estado.backups.clear();
    estado.criadas.clear();
}

/// Cria o descritor nativo da conversa em `<runtime>/conversations/` a partir
/// do JSON validado pelo JS; o nome do arquivo sai do próprio descritor
/// (`<engine>-<id>.json`), nunca da webview.
pub(crate) fn criar_conversa(
    dir: &Path,
    estado: &mut EstadoAdocao,
    texto: &str,
) -> Result<CaminhoCriado, String> {
    let valor: Value = serde_json::from_str(texto).map_err(|e| {
        format!("casca_adocao_criar_conversa: recebido JSON inválido ({e}); esperado descritor JSON válido.")
    })?;
    let obj = valor.as_object().ok_or_else(|| {
        "casca_adocao_criar_conversa: recebido descritor que não é objeto; esperado descritor JSON válido."
            .to_string()
    })?;
    let engine = obj.get("engine").and_then(Value::as_str).unwrap_or("");
    if engine != "claude" && engine != "opencode" {
        return Err(format!(
            "casca_adocao_criar_conversa: recebido engine {engine:?}; esperado \"claude\" ou \"opencode\"."
        ));
    }
    let id = obj.get("id").and_then(Value::as_str).unwrap_or("");
    if !crate::conversas::uuid_valido(id) {
        return Err(format!(
            "casca_adocao_criar_conversa: recebido id {id:?}; esperado uuid minúsculo."
        ));
    }
    let nome = format!("{engine}-{id}.json");
    let caminho = dir.join("conversations").join(&nome);
    if fs::symlink_metadata(&caminho).is_ok() {
        return Err(format!(
            "casca_adocao_criar_conversa: recebido {nome:?}; esperado arquivo livre (já existe)."
        ));
    }
    let caminho = crate::conversas::gravar_conversa(dir, &nome, texto)?;
    garantir_ativa(estado);
    estado.criadas.push(nome);
    Ok(CaminhoCriado {
        caminho: caminho.to_string_lossy().into_owned(),
    })
}

fn import_id_valido(import_id: &str) -> bool {
    import_id.len() == 32
        && import_id
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

/// Resolve o destino canônico do import pelo token opaco do host. Formato
/// inválido ou id desconhecido falham fechado sem tocar no disco.
fn resolver_destino_pacote(
    estado_pacote: &EstadoPacote,
    import_id: &str,
    comando: &str,
) -> Result<PathBuf, String> {
    if !import_id_valido(import_id) {
        return Err(format!(
            "{comando}: importId inválido; esperado 32 caracteres hexadecimais minúsculos."
        ));
    }
    let destino = estado_pacote.destino_do_import(import_id).ok_or_else(|| {
        format!(
            "{comando}: importId desconhecido; esperado o importId devolvido por casca_pacote_importar."
        )
    })?;
    let base = PathBuf::from(&destino);
    if !base.is_absolute() {
        return Err(format!(
            "{comando}: destino registrado inválido; esperado caminho absoluto."
        ));
    }
    crate::caminho::canonico(&base)
        .map_err(|e| format!("{comando}: destino do import indisponível: {e}."))
}

fn dentro_de(base: &Path, alvo: &Path) -> bool {
    alvo != base && alvo.starts_with(base)
}

/// Lê um arquivo regular já canonicalizado com teto antes e depois da
/// leitura; um arquivo maior que o teto é recusado sem abrir/ler o corpo.
fn ler_arquivo_com_teto(
    caminho: &Path,
    maximo: usize,
    comando: &str,
    rotulo: &str,
) -> Result<Vec<u8>, String> {
    let meta = fs::symlink_metadata(caminho).map_err(|e| {
        format!("{comando}: metadados de {rotulo:?} falharam: {e}.")
    })?;
    if meta.file_type().is_symlink() {
        return Err(format!(
            "{comando}: recebido {rotulo:?} como link simbólico; esperado arquivo regular."
        ));
    }
    if !meta.is_file() {
        return Err(format!(
            "{comando}: recebido {rotulo:?}; esperado arquivo regular."
        ));
    }
    if meta.len() > maximo as u64 {
        return Err(format!(
            "{comando}: {rotulo:?} excede o teto de {maximo} bytes; recusado sem ler o conteúdo."
        ));
    }
    let mut arquivo = fs::File::open(caminho).map_err(|e| {
        format!("{comando}: leitura de {rotulo:?} falhou: {e}.")
    })?;
    let meta_aberto = arquivo.metadata().map_err(|e| {
        format!("{comando}: metadados de {rotulo:?} falharam: {e}.")
    })?;
    if !meta_aberto.is_file() {
        return Err(format!(
            "{comando}: recebido {rotulo:?}; esperado arquivo regular."
        ));
    }
    if meta_aberto.len() > maximo as u64 {
        return Err(format!(
            "{comando}: {rotulo:?} excede o teto de {maximo} bytes; recusado sem ler o conteúdo."
        ));
    }
    let mut bytes = Vec::with_capacity(meta_aberto.len() as usize);
    (&mut arquivo)
        .take(maximo as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| format!("{comando}: leitura de {rotulo:?} falhou: {e}."))?;
    if bytes.len() > maximo {
        return Err(format!(
            "{comando}: {rotulo:?} excede o teto de {maximo} bytes; recusado sem ler o conteúdo."
        ));
    }
    Ok(bytes)
}

/// Lê uma loja do pacote importado em `<destino>/mesa/<nome>` (a partição do
/// import), com o destino resolvido pelo `importId` do host; ausente é
/// `existe: false`, como o `existsSync` fiel.
pub(crate) fn ler_loja_pacote(
    estado_pacote: &EstadoPacote,
    import_id: &str,
    nome: &str,
) -> Result<LeituraPacote, String> {
    let comando = "casca_adocao_ler_loja_pacote";
    if !nome_valido(nome) {
        return Err(format!(
            "{comando}: recebido nome {nome:?}; esperado um de {LOJAS:?}."
        ));
    }
    let base = resolver_destino_pacote(estado_pacote, import_id, comando)?;
    let mesa_dir = base.join("mesa");
    match fs::symlink_metadata(&mesa_dir) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            return Ok(LeituraPacote {
                existe: false,
                texto: None,
            })
        }
        Err(e) => {
            return Err(format!(
                "{comando}: metadados de mesa/ falharam: {e}."
            ))
        }
        Ok(meta) if meta.file_type().is_symlink() => {
            return Err(format!(
                "{comando}: recebido mesa/ como link simbólico; esperado diretório dentro do pacote."
            ))
        }
        Ok(meta) if !meta.is_dir() => {
            return Err(format!(
                "{comando}: recebido mesa/ ocupado por algo que não é diretório."
            ))
        }
        Ok(_) => {}
    }
    let mesa_canon = crate::caminho::canonico(&mesa_dir).map_err(|e| {
        format!("{comando}: pasta mesa/ indisponível: {e}.")
    })?;
    if mesa_canon != mesa_dir {
        return Err(format!(
            "{comando}: pasta mesa/ fora do destino do pacote; esperado diretório regular dentro do pacote."
        ));
    }
    let origem = mesa_dir.join(nome);
    let meta = match fs::symlink_metadata(&origem) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            return Ok(LeituraPacote {
                existe: false,
                texto: None,
            })
        }
        Err(e) => {
            return Err(format!(
                "{comando}: metadados de {nome:?} falharam: {e}."
            ))
        }
        Ok(meta) => meta,
    };
    if meta.file_type().is_symlink() {
        return Err(format!(
            "{comando}: recebido {nome:?} como link simbólico; esperado arquivo regular em mesa/."
        ));
    }
    if !meta.is_file() {
        return Err(format!(
            "{comando}: recebido {nome:?}; esperado arquivo regular em mesa/."
        ));
    }
    if meta.len() > MAX_LOJA_BYTES as u64 {
        return Err(format!(
            "{comando}: {nome:?} excede o teto de {MAX_LOJA_BYTES} bytes; recusado sem ler o conteúdo."
        ));
    }
    let origem_canon = crate::caminho::canonico(&origem).map_err(|e| {
        format!("{comando}: caminho de {nome:?} indisponível: {e}.")
    })?;
    if !dentro_de(&mesa_canon, &origem_canon) {
        return Err(format!(
            "{comando}: {nome:?} fora de mesa/ do pacote; esperado arquivo dentro de mesa/."
        ));
    }
    let bytes = ler_arquivo_com_teto(
        &origem_canon,
        MAX_LOJA_BYTES,
        comando,
        nome,
    )?;
    Ok(LeituraPacote {
        existe: true,
        texto: Some(String::from_utf8_lossy(&bytes).into_owned()),
    })
}

fn normalizar_lexico(caminho: &Path) -> PathBuf {
    let mut saida = PathBuf::new();
    for componente in caminho.components() {
        match componente {
            Component::CurDir => {}
            Component::ParentDir => {
                saida.pop();
            }
            outro => saida.push(outro.as_os_str()),
        }
    }
    saida
}

fn absolutizar(caminho: &Path) -> PathBuf {
    if caminho.is_absolute() {
        caminho.to_path_buf()
    } else {
        std::env::current_dir()
            .unwrap_or_default()
            .join(caminho)
    }
}

/// `path.resolve` fiel: resolve relativo contra `base` (ou o cwd) e normaliza
/// `.`/`..` sem tocar no disco.
pub(crate) fn resolver_node(base: &str, rel: &str) -> PathBuf {
    let alvo = Path::new(rel);
    let base_abs = absolutizar(Path::new(base));
    let resolvido = if rel.is_empty() {
        base_abs
    } else if alvo.is_absolute() {
        alvo.to_path_buf()
    } else {
        base_abs.join(alvo)
    };
    normalizar_lexico(&resolvido)
}

pub(crate) fn resolver_caminho(base: &str, caminho: &str) -> String {
    resolver_node(base, caminho)
        .to_string_lossy()
        .into_owned()
}

/// `path.isAbsolute` fiel (no Windows, `\x`, `/x` e `C:\x` são absolutos;
/// `C:x` não, como no Node).
pub(crate) fn eh_absoluto_node(caminho: &str) -> bool {
    let bytes = caminho.as_bytes();
    if bytes.is_empty() {
        return false;
    }
    if bytes[0] == b'/' || bytes[0] == b'\\' {
        return true;
    }
    if cfg!(windows) {
        return bytes.len() > 2
            && bytes[0].is_ascii_alphabetic()
            && bytes[1] == b':'
            && (bytes[2] == b'/' || bytes[2] == b'\\');
    }
    false
}

/// `insideRoots` fiel: `path.resolve(file)` igual a uma raiz ou começando por
/// `raiz + path.sep` (as raízes também resolvidas).
pub(crate) fn dentro_raizes(caminho: &str, raizes: &[String]) -> bool {
    let valor = resolver_node("", caminho).to_string_lossy().into_owned();
    let sep = if cfg!(windows) { '\\' } else { '/' };
    raizes.iter().any(|raiz| {
        let base = resolver_node("", raiz).to_string_lossy().into_owned();
        valor == base || valor.starts_with(&format!("{base}{sep}"))
    })
}

enum CandidatoConversa {
    Valido(PathBuf),
    Fora,
    AcimaDoTeto,
}

/// `path.resolve(result.destination, entry.file)` dentro de
/// `path.resolve(result.conversationsDir) + path.sep`, com canonicalização
/// real de `conversas/` e do candidato, recusa de link simbólico e teto.
fn resolver_candidato_conversa(
    estado_pacote: &EstadoPacote,
    import_id: &str,
    arquivo: &str,
    comando: &str,
) -> Result<CandidatoConversa, String> {
    let base = resolver_destino_pacote(estado_pacote, import_id, comando)?;
    if Path::new(arquivo).is_absolute() || eh_absoluto_node(arquivo) {
        return Ok(CandidatoConversa::Fora);
    }
    let base_texto = base.to_string_lossy().into_owned();
    let fonte = resolver_node(&base_texto, arquivo);
    let conversas = resolver_node(&base_texto, "conversas");
    if fonte == conversas || !fonte.starts_with(&conversas) {
        return Ok(CandidatoConversa::Fora);
    }
    let conversas_dir = base.join("conversas");
    match fs::symlink_metadata(&conversas_dir) {
        Ok(meta) if !meta.file_type().is_symlink() && meta.is_dir() => {}
        _ => return Ok(CandidatoConversa::Fora),
    }
    let Ok(conversas_canon) = crate::caminho::canonico(&conversas_dir) else {
        return Ok(CandidatoConversa::Fora);
    };
    if conversas_canon != conversas_dir {
        return Ok(CandidatoConversa::Fora);
    }
    let meta = match fs::symlink_metadata(&fonte) {
        Ok(meta) => meta,
        Err(_) => return Ok(CandidatoConversa::Fora),
    };
    if meta.file_type().is_symlink() || !meta.is_file() {
        return Ok(CandidatoConversa::Fora);
    }
    if meta.len() > MAX_CONVERSA_PACOTE_BYTES as u64 {
        return Ok(CandidatoConversa::AcimaDoTeto);
    }
    let Ok(canon) = crate::caminho::canonico(&fonte) else {
        return Ok(CandidatoConversa::Fora);
    };
    if !dentro_de(&conversas_canon, &canon) {
        return Ok(CandidatoConversa::Fora);
    }
    let Ok(meta_canon) = fs::symlink_metadata(&canon) else {
        return Ok(CandidatoConversa::Fora);
    };
    if meta_canon.file_type().is_symlink() || !meta_canon.is_file() {
        return Ok(CandidatoConversa::Fora);
    }
    if meta_canon.len() > MAX_CONVERSA_PACOTE_BYTES as u64 {
        return Ok(CandidatoConversa::AcimaDoTeto);
    }
    Ok(CandidatoConversa::Valido(canon))
}

pub(crate) fn conversa_dentro(
    estado_pacote: &EstadoPacote,
    import_id: &str,
    arquivo: &str,
) -> Result<bool, String> {
    let candidato = resolver_candidato_conversa(
        estado_pacote,
        import_id,
        arquivo,
        "casca_adocao_conversa_dentro",
    )?;
    Ok(matches!(candidato, CandidatoConversa::Valido(_)))
}

pub(crate) fn ler_conversa_pacote(
    estado_pacote: &EstadoPacote,
    import_id: &str,
    arquivo: &str,
) -> Result<String, String> {
    let comando = "casca_adocao_ler_conversa_pacote";
    match resolver_candidato_conversa(estado_pacote, import_id, arquivo, comando)? {
        CandidatoConversa::Valido(canon) => {
            let bytes = ler_arquivo_com_teto(
                &canon,
                MAX_CONVERSA_PACOTE_BYTES,
                comando,
                arquivo,
            )?;
            Ok(String::from_utf8_lossy(&bytes).into_owned())
        }
        CandidatoConversa::AcimaDoTeto => Err(format!(
            "{comando}: conversa {arquivo:?} excede o teto de {MAX_CONVERSA_PACOTE_BYTES} bytes; recusada sem ler o conteúdo."
        )),
        CandidatoConversa::Fora => Err(
            "casca_adocao_ler_conversa_pacote: conversa fora da pasta do pacote (conversas/)."
                .to_string(),
        ),
    }
}

fn dir_casca() -> PathBuf {
    PathBuf::from(crate::dir_casca())
}

#[tauri::command]
pub fn casca_adocao_iniciar() -> Result<(), String> {
    let mut estado = trava()?;
    iniciar(&mut estado);
    Ok(())
}

#[tauri::command]
pub fn casca_adocao_ler_local(nome: String) -> Result<LeituraLocal, String> {
    ler_local(&dir_casca(), &nome)
}

#[tauri::command]
pub fn casca_adocao_gravar_loja(nome: String, texto: String) -> Result<(), String> {
    let mut estado = trava()?;
    gravar_loja(&dir_casca(), &mut estado, &nome, &texto)
}

#[tauri::command]
pub fn casca_adocao_confirmar() -> Result<(), String> {
    let mut estado = trava()?;
    confirmar(&mut estado);
    Ok(())
}

#[tauri::command]
pub fn casca_adocao_desfazer() -> Result<(), String> {
    let mut estado = trava()?;
    desfazer(&dir_casca(), &mut estado);
    Ok(())
}

#[tauri::command]
pub fn casca_adocao_ler_loja_pacote(
    estado_pacote: tauri::State<'_, EstadoPacote>,
    webview: tauri::Webview,
    import_id: String,
    nome: String,
) -> Result<LeituraPacote, String> {
    crate::remetente::garantir_remetente(&webview, "casca_adocao_ler_loja_pacote")?;
    ler_loja_pacote(&estado_pacote, &import_id, &nome)
}

#[tauri::command]
pub fn casca_adocao_conversa_dentro(
    estado_pacote: tauri::State<'_, EstadoPacote>,
    webview: tauri::Webview,
    import_id: String,
    arquivo: String,
) -> Result<bool, String> {
    crate::remetente::garantir_remetente(&webview, "casca_adocao_conversa_dentro")?;
    conversa_dentro(&estado_pacote, &import_id, &arquivo)
}

#[tauri::command]
pub fn casca_adocao_ler_conversa_pacote(
    estado_pacote: tauri::State<'_, EstadoPacote>,
    webview: tauri::Webview,
    import_id: String,
    arquivo: String,
) -> Result<String, String> {
    crate::remetente::garantir_remetente(&webview, "casca_adocao_ler_conversa_pacote")?;
    ler_conversa_pacote(&estado_pacote, &import_id, &arquivo)
}

#[tauri::command]
pub fn casca_adocao_criar_conversa(texto: String) -> Result<CaminhoCriado, String> {
    let mut estado = trava()?;
    criar_conversa(&dir_casca(), &mut estado, &texto)
}

#[tauri::command]
pub fn casca_adocao_resolver_caminho(base: String, caminho: String) -> Result<String, String> {
    Ok(resolver_caminho(&base, &caminho))
}

#[tauri::command]
pub fn casca_adocao_eh_absoluto(caminho: String) -> bool {
    eh_absoluto_node(&caminho)
}

#[tauri::command]
pub fn casca_adocao_dentro_raizes(caminho: String, raizes: Vec<String>) -> bool {
    dentro_raizes(&caminho, &raizes)
}

#[cfg(test)]
#[path = "adocao_testes.rs"]
mod testes_adocao;
