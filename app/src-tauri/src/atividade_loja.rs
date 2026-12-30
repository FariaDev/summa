//! Loja de atividades no layout da 1.5.3 (`desk/activity-store.cjs:5-10,311`):
//! `<casca>/activities/<sha256(identidade)[0:24]>/{index.json,state.json,docs/<id>-v<versao>.json}`.
//! Aqui mora só o I/O confinado e a escrita atômica (`gravar_atomico`, que usa
//! `renomear_com_retry`); a forma dos arquivos e as regras de publicação são
//! do shim JS (porte de `activity-store.cjs`).

use std::path::{Path, PathBuf};

use serde_json::Value;

use crate::config::{gravar_atomico, ler_bytes_com_retry};

/// Teto de escrita de um arquivo da loja (o estado da 1.5.3 soma no máximo ~4,3 MiB).
/// A leitura não tem teto e decodifica UTF-8 de forma tolerante, como o
/// `fs.readFileSync(file, 'utf8')` da 1.5.3: bytes inválidos viram U+FFFD e o
/// `JSON.parse` do shim devolve o `ActivityStoreError('CORRUPT')` do catálogo
/// (`err.activity.corruptFile`), nunca um erro cru deste comando.
pub const MAX_ARQUIVO_ATIVIDADE_BYTES: usize = 8 * 1024 * 1024;
/// Teto da versão (o mesmo `normalizeVersion` de `activity-store.cjs:200-206`).
pub const MAX_VERSAO_ATIVIDADE: u64 = 1_000_000;

fn validar_pasta(pasta: &str) -> Result<(), String> {
    if pasta.len() != 24
        || !pasta
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
    {
        return Err(format!(
            "casca_atividade_loja: recebido pasta {pasta:?}; esperado 24 caracteres hex minúsculos (sha256[:24] da identidade da conversa)."
        ));
    }
    Ok(())
}

fn eh_alnum_minusculo(b: u8) -> bool {
    b.is_ascii_digit() || b.is_ascii_lowercase()
}

fn validar_id(id: &str) -> Result<(), String> {
    let bytes = id.as_bytes();
    let formato_ok = (7..=68).contains(&bytes.len())
        && bytes.starts_with(b"act-")
        && eh_alnum_minusculo(bytes[4])
        && bytes[5..]
            .iter()
            .all(|b| eh_alnum_minusculo(*b) || *b == b'-');
    if !formato_ok {
        return Err(format!(
            "casca_atividade_loja: recebido id {id:?}; esperado id de atividade opaco act-[a-z0-9][a-z0-9-]{{2,63}}."
        ));
    }
    Ok(())
}

fn validar_versao(versao: u64) -> Result<(), String> {
    if versao == 0 || versao > MAX_VERSAO_ATIVIDADE {
        return Err(format!(
            "casca_atividade_loja: recebido versão {versao}; esperado inteiro de 1 a {MAX_VERSAO_ATIVIDADE}."
        ));
    }
    Ok(())
}

fn caminho_dir_pasta(dir: &Path, pasta: &str) -> Result<PathBuf, String> {
    validar_pasta(pasta)?;
    Ok(dir.join("activities").join(pasta))
}

fn caminho_index(dir: &Path, pasta: &str) -> Result<PathBuf, String> {
    Ok(caminho_dir_pasta(dir, pasta)?.join("index.json"))
}

fn caminho_state(dir: &Path, pasta: &str) -> Result<PathBuf, String> {
    Ok(caminho_dir_pasta(dir, pasta)?.join("state.json"))
}

fn caminho_doc(dir: &Path, pasta: &str, id: &str, versao: u64) -> Result<PathBuf, String> {
    validar_id(id)?;
    validar_versao(versao)?;
    Ok(caminho_dir_pasta(dir, pasta)?
        .join("docs")
        .join(format!("{id}-v{versao}.json")))
}

fn ler_texto(caminho: &Path, comando: &str, etiqueta: &str) -> Result<Option<String>, String> {
    match ler_bytes_com_retry(caminho) {
        Ok(bytes) => Ok(Some(String::from_utf8_lossy(&bytes).into_owned())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("{comando}: leitura de {etiqueta} falhou: {e}")),
    }
}

fn gravar_texto(caminho: &Path, texto: &str, comando: &str, etiqueta: &str) -> Result<(), String> {
    if texto.len() > MAX_ARQUIVO_ATIVIDADE_BYTES {
        return Err(format!(
            "{comando}: recebido {} bytes em {etiqueta}; esperado no máximo {MAX_ARQUIVO_ATIVIDADE_BYTES}.",
            texto.len()
        ));
    }
    serde_json::from_str::<Value>(texto).map_err(|e| {
        format!("{comando}: recebido JSON inválido em {etiqueta} ({e}); esperado JSON válido.")
    })?;
    gravar_atomico(caminho, texto.as_bytes())
        .map_err(|e| format!("{comando}: escrita de {etiqueta} falhou: {e}"))
}

pub fn ler_index_atividade(dir: &Path, pasta: &str) -> Result<Option<String>, String> {
    let caminho = caminho_index(dir, pasta)?;
    ler_texto(&caminho, "casca_atividade_loja_ler_index", "index.json")
}

pub fn gravar_index_atividade(dir: &Path, pasta: &str, texto: &str) -> Result<(), String> {
    let caminho = caminho_index(dir, pasta)?;
    gravar_texto(
        &caminho,
        texto,
        "casca_atividade_loja_gravar_index",
        "index.json",
    )
}

pub fn ler_state_atividade(dir: &Path, pasta: &str) -> Result<Option<String>, String> {
    let caminho = caminho_state(dir, pasta)?;
    ler_texto(&caminho, "casca_atividade_loja_ler_state", "state.json")
}

pub fn gravar_state_atividade(dir: &Path, pasta: &str, texto: &str) -> Result<(), String> {
    let caminho = caminho_state(dir, pasta)?;
    gravar_texto(
        &caminho,
        texto,
        "casca_atividade_loja_gravar_state",
        "state.json",
    )
}

pub fn ler_doc_atividade(
    dir: &Path,
    pasta: &str,
    id: &str,
    versao: u64,
) -> Result<Option<String>, String> {
    let caminho = caminho_doc(dir, pasta, id, versao)?;
    let etiqueta = format!("docs/{id}-v{versao}.json");
    ler_texto(&caminho, "casca_atividade_loja_ler_doc", &etiqueta)
}

pub fn gravar_doc_atividade(
    dir: &Path,
    pasta: &str,
    id: &str,
    versao: u64,
    texto: &str,
) -> Result<(), String> {
    let caminho = caminho_doc(dir, pasta, id, versao)?;
    let etiqueta = format!("docs/{id}-v{versao}.json");
    gravar_texto(&caminho, texto, "casca_atividade_loja_gravar_doc", &etiqueta)
}

/// Lista os diretórios de conversa (`activities/<24-hex>`) para a varredura de
/// identidade portátil do `locateDir` fiel (`activity-store.cjs:379-392`).
pub fn listar_pastas_atividade(dir: &Path) -> Result<Vec<String>, String> {
    let base = dir.join("activities");
    let entradas = match std::fs::read_dir(&base) {
        Ok(entradas) => entradas,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => {
            return Err(format!(
                "casca_atividade_loja_listar_pastas: leitura de activities falhou: {e}"
            ))
        }
    };
    let mut pastas = Vec::new();
    for entrada in entradas.flatten() {
        let Ok(tipo) = entrada.file_type() else { continue };
        if !tipo.is_dir() {
            continue;
        }
        let nome = entrada.file_name().to_string_lossy().into_owned();
        if validar_pasta(&nome).is_ok() {
            pastas.push(nome);
        }
    }
    pastas.sort();
    Ok(pastas)
}

fn dir_casca() -> PathBuf {
    PathBuf::from(crate::dir_casca())
}

#[tauri::command]
pub fn casca_atividade_loja_ler_index(pasta: String) -> Result<Option<String>, String> {
    ler_index_atividade(&dir_casca(), &pasta)
}

#[tauri::command]
pub fn casca_atividade_loja_gravar_index(pasta: String, texto: String) -> Result<(), String> {
    gravar_index_atividade(&dir_casca(), &pasta, &texto)
}

#[tauri::command]
pub fn casca_atividade_loja_ler_state(pasta: String) -> Result<Option<String>, String> {
    ler_state_atividade(&dir_casca(), &pasta)
}

#[tauri::command]
pub fn casca_atividade_loja_gravar_state(pasta: String, texto: String) -> Result<(), String> {
    gravar_state_atividade(&dir_casca(), &pasta, &texto)
}

#[tauri::command]
pub fn casca_atividade_loja_ler_doc(
    pasta: String,
    id: String,
    versao: u64,
) -> Result<Option<String>, String> {
    ler_doc_atividade(&dir_casca(), &pasta, &id, versao)
}

#[tauri::command]
pub fn casca_atividade_loja_gravar_doc(
    pasta: String,
    id: String,
    versao: u64,
    texto: String,
) -> Result<(), String> {
    gravar_doc_atividade(&dir_casca(), &pasta, &id, versao, &texto)
}

#[tauri::command]
pub fn casca_atividade_loja_listar_pastas() -> Result<Vec<String>, String> {
    listar_pastas_atividade(&dir_casca())
}

#[cfg(test)]
mod testes {
    use super::*;

    fn dir_teste(nome: &str) -> PathBuf {
        let unico = format!(
            "summa-atividade-loja-{nome}-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        );
        let dir = std::env::temp_dir().join(unico);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn pasta_ok() -> String {
        "a".repeat(24)
    }

    #[test]
    fn grava_e_le_index_doc_e_state_no_layout_fiel() {
        let dir = dir_teste("layout");
        let pasta = pasta_ok();
        assert_eq!(ler_index_atividade(&dir, &pasta).unwrap(), None);
        assert_eq!(ler_state_atividade(&dir, &pasta).unwrap(), None);
        gravar_index_atividade(&dir, &pasta, r#"{"schema":1,"items":[]}"#).unwrap();
        gravar_state_atividade(&dir, &pasta, r#"{"schema":1,"items":{}}"#).unwrap();
        gravar_doc_atividade(&dir, &pasta, "act-abc123", 2, r#"{"schema":1,"hash":"h","spec":{}}"#)
            .unwrap();
        assert_eq!(
            ler_index_atividade(&dir, &pasta).unwrap().as_deref(),
            Some(r#"{"schema":1,"items":[]}"#)
        );
        assert_eq!(
            ler_state_atividade(&dir, &pasta).unwrap().as_deref(),
            Some(r#"{"schema":1,"items":{}}"#)
        );
        assert_eq!(
            ler_doc_atividade(&dir, &pasta, "act-abc123", 2)
                .unwrap()
                .as_deref(),
            Some(r#"{"schema":1,"hash":"h","spec":{}}"#)
        );
        assert_eq!(ler_doc_atividade(&dir, &pasta, "act-abc123", 1).unwrap(), None);
        assert!(dir
            .join("activities")
            .join(&pasta)
            .join("index.json")
            .is_file());
        assert!(dir
            .join("activities")
            .join(&pasta)
            .join("state.json")
            .is_file());
        assert!(dir
            .join("activities")
            .join(&pasta)
            .join("docs")
            .join("act-abc123-v2.json")
            .is_file());
        assert_eq!(listar_pastas_atividade(&dir).unwrap(), vec![pasta]);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn le_utf8_invalido_como_node_e_sem_teto_de_leitura() {
        let dir = dir_teste("utf8");
        let pasta = pasta_ok();
        let arquivo = dir.join("activities").join(&pasta).join("index.json");
        std::fs::create_dir_all(arquivo.parent().unwrap()).unwrap();
        /* `fs.readFileSync(file, 'utf8')` da 1.5.3 decodifica com U+FFFD e o
           JSON.parse do shim vira ActivityStoreError CORRUPT corruptFile; não
           pode virar erro cru do comando Rust. */
        std::fs::write(&arquivo, [b'{', 0xff, b'}']).unwrap();
        assert_eq!(
            ler_index_atividade(&dir, &pasta).unwrap().as_deref(),
            Some("{\u{FFFD}}")
        );
        let grande = "a".repeat(MAX_ARQUIVO_ATIVIDADE_BYTES + 16);
        std::fs::write(&arquivo, &grande).unwrap();
        assert_eq!(
            ler_index_atividade(&dir, &pasta).unwrap().as_deref(),
            Some(grande.as_str())
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn validacao_recusa_pasta_id_versao_e_json_ruins() {
        let dir = dir_teste("validacao");
        let pasta = pasta_ok();
        let maiusculas = "A".repeat(24);
        let curta = "a".repeat(23);
        let longa = "a".repeat(25);
        for ruim in ["abc", maiusculas.as_str(), curta.as_str(), longa.as_str(), "../x"] {
            let erro = ler_index_atividade(&dir, ruim).unwrap_err();
            assert!(erro.contains("pasta"), "{erro}");
        }
        let id_longo = "a".repeat(69);
        for id in ["../etc", "act-", id_longo.as_str(), "act-A123", "act-a_b"] {
            let erro = gravar_doc_atividade(&dir, &pasta, id, 1, "{}").unwrap_err();
            assert!(erro.contains("id"), "{erro}");
        }
        let id = "act-abc123";
        for versao in [0, MAX_VERSAO_ATIVIDADE + 1] {
            assert!(gravar_doc_atividade(&dir, &pasta, id, versao, "{}")
                .unwrap_err()
                .contains("versão"));
        }
        assert!(gravar_index_atividade(&dir, &pasta, "{não é json")
            .unwrap_err()
            .contains("JSON inválido"));
        assert!(gravar_doc_atividade(&dir, &pasta, id, 1, "{}").is_ok());
        assert!(dir.join("activities").join(&pasta).join("docs").is_dir());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn escrita_atomica_substitui_e_nao_deixa_temporario() {
        let dir = dir_teste("atomico");
        let pasta = pasta_ok();
        gravar_index_atividade(&dir, &pasta, r#"{"schema":1,"items":[1]}"#).unwrap();
        gravar_index_atividade(&dir, &pasta, r#"{"schema":1,"items":[2]}"#).unwrap();
        assert_eq!(
            ler_index_atividade(&dir, &pasta).unwrap().as_deref(),
            Some(r#"{"schema":1,"items":[2]}"#)
        );
        let entradas: Vec<String> = std::fs::read_dir(dir.join("activities").join(&pasta))
            .unwrap()
            .flatten()
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .collect();
        assert_eq!(entradas, vec!["index.json"]);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn listar_pastas_ignora_arquivo_solto_e_nome_invalido() {
        let dir = dir_teste("listar");
        let valida = pasta_ok();
        std::fs::create_dir_all(dir.join("activities").join(&valida)).unwrap();
        std::fs::create_dir_all(dir.join("activities").join("nao-hex")).unwrap();
        std::fs::write(dir.join("activities").join("arquivo.txt"), b"x").unwrap();
        assert_eq!(listar_pastas_atividade(&dir).unwrap(), vec![valida]);
        assert!(listar_pastas_atividade(&dir.join("inexistente"))
            .unwrap()
            .is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
