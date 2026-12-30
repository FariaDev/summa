//! Loja do chat lateral em disco como a fiel 1.5.3 (`sidechat-store.cjs`):
//! um descritor por chat em `<casca>/sidechats/sc-<uuid>.json` e o índice
//! `sidechats/index.json`. Nome fora do padrão é recusado com o valor
//! recebido e o esperado; leitura não segue link simbólico nem sai de
//! `sidechats/`; escrita é atômica (tmp + rename), teto de 20 MiB (o
//! `readDescriptorRaw` fiel). Também lê/remove a loja antiga do porte
//! (`estudo/sidechats.json`) para a migração única no shim.

use std::path::{Path, PathBuf};

use crate::config::{gravar_atomico, ler_bytes_com_retry};
use crate::conversas::uuid_valido;

pub const PASTA_LATERAIS: &str = "sidechats";
pub const MAX_LATERAL_BYTES: usize = 20 * 1024 * 1024;
const NOME_INDICE: &str = "index.json";
const NOME_ANTIGO: &str = "sidechats.json";

fn nome_valido(nome: &str) -> bool {
    if nome == NOME_INDICE {
        return true;
    }
    nome.strip_prefix("sc-")
        .and_then(|resto| resto.strip_suffix(".json"))
        .is_some_and(uuid_valido)
}

fn caminho_lateral(dir: &Path, nome: &str) -> Result<PathBuf, String> {
    if !nome_valido(nome) {
        return Err(format!(
            "casca_lateral: recebido nome {nome:?}; esperado \"index.json\" ou \"sc-<uuid>.json\"."
        ));
    }
    Ok(dir.join(PASTA_LATERAIS).join(nome))
}

fn dentro_de_sidechats(dir: &Path, alvo: &Path) -> bool {
    let base = dir.join(PASTA_LATERAIS);
    let (Ok(base_real), Ok(alvo_real)) = (crate::caminho::canonico(&base), crate::caminho::canonico(alvo)) else {
        return false;
    };
    alvo_real != base_real && alvo_real.starts_with(&base_real)
}

fn listar_laterais(dir: &Path) -> Result<Vec<String>, String> {
    let base = dir.join(PASTA_LATERAIS);
    let leitura = match std::fs::read_dir(&base) {
        Ok(l) => l,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(format!("casca_lateral_listar: leitura de {PASTA_LATERAIS}/ falhou: {e}.")),
    };
    let mut nomes = Vec::new();
    for entrada in leitura.flatten() {
        let Ok(tipo) = entrada.file_type() else { continue };
        if !tipo.is_file() {
            continue;
        }
        let nome = entrada.file_name().to_string_lossy().into_owned();
        if nome_valido(&nome) {
            nomes.push(nome);
        }
    }
    nomes.sort();
    Ok(nomes)
}

fn ler_texto_lateral(caminho: &Path, nome: &str, rotulo: &str) -> Result<Option<String>, String> {
    match std::fs::symlink_metadata(caminho) {
        Ok(meta) if meta.file_type().is_symlink() => {
            return Err(format!(
                "{rotulo}: recebido {nome:?} como link simbólico; esperado arquivo regular em {PASTA_LATERAIS}/."
            ));
        }
        Ok(_) => {}
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(format!("{rotulo}: leitura de {nome:?} falhou: {e}.")),
    }
    let meta = std::fs::metadata(caminho).map_err(|e| format!("{rotulo}: metadados de {nome:?} falharam: {e}."))?;
    if !meta.is_file() {
        return Err(format!(
            "{rotulo}: recebido {nome:?}; esperado arquivo regular em {PASTA_LATERAIS}/."
        ));
    }
    if meta.len() as usize > MAX_LATERAL_BYTES {
        return Err(format!(
            "{rotulo}: recebido {nome:?} com {} bytes; esperado no máximo {MAX_LATERAL_BYTES} bytes.",
            meta.len()
        ));
    }
    match ler_bytes_com_retry(caminho) {
        Ok(bytes) => String::from_utf8(bytes).map(Some).map_err(|_| {
            format!("{rotulo}: recebido {nome:?} não-UTF-8; esperado JSON em texto.")
        }),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("{rotulo}: leitura de {nome:?} falhou: {e}.")),
    }
}

pub fn ler_lateral(dir: &Path, nome: &str) -> Result<Option<String>, String> {
    let caminho = caminho_lateral(dir, nome)?;
    let lido = ler_texto_lateral(&caminho, nome, "casca_lateral_ler")?;
    if lido.is_some() && !dentro_de_sidechats(dir, &caminho) {
        return Err(format!(
            "casca_lateral_ler: recebido {nome:?}; esperado arquivo dentro de {PASTA_LATERAIS}/ (link para fora recusado)."
        ));
    }
    Ok(lido)
}

pub fn gravar_lateral(dir: &Path, nome: &str, texto: &str) -> Result<PathBuf, String> {
    let caminho = caminho_lateral(dir, nome)?;
    if texto.len() > MAX_LATERAL_BYTES {
        return Err(format!(
            "casca_lateral_gravar: recebido {} bytes em {nome:?}; esperado no máximo {MAX_LATERAL_BYTES} bytes.",
            texto.len()
        ));
    }
    serde_json::from_str::<serde_json::Value>(texto).map_err(|e| {
        format!("casca_lateral_gravar: recebido JSON inválido ({e}) em {nome:?}; esperado JSON válido.")
    })?;
    gravar_atomico(&caminho, texto.as_bytes())?;
    Ok(caminho)
}

fn caminho_antigo(dir: &Path) -> PathBuf {
    dir.join("estudo").join(NOME_ANTIGO)
}

pub fn ler_antiga(dir: &Path) -> Result<Option<String>, String> {
    let caminho = caminho_antigo(dir);
    match std::fs::symlink_metadata(&caminho) {
        Ok(meta) if meta.file_type().is_symlink() => {
            return Err(
                "casca_lateral_antiga_ler: recebido estudo/sidechats.json como link simbólico; esperado arquivo regular."
                    .to_string(),
            );
        }
        Ok(_) => {}
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(format!("casca_lateral_antiga_ler: metadados falharam: {e}.")),
    }
    match ler_bytes_com_retry(&caminho) {
        Ok(bytes) => {
            if bytes.len() > MAX_LATERAL_BYTES {
                return Err(format!(
                    "casca_lateral_antiga_ler: recebido estudo/sidechats.json com {} bytes; esperado no máximo {MAX_LATERAL_BYTES} bytes.",
                    bytes.len()
                ));
            }
            String::from_utf8(bytes).map(Some).map_err(|_| {
                "casca_lateral_antiga_ler: estudo/sidechats.json não é UTF-8; esperado JSON em texto."
                    .to_string()
            })
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("casca_lateral_antiga_ler: leitura falhou: {e}.")),
    }
}

pub fn remover_antiga(dir: &Path) -> Result<bool, String> {
    let caminho = caminho_antigo(dir);
    match std::fs::symlink_metadata(&caminho) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(format!("casca_lateral_antiga_remover: metadados falharam: {e}.")),
        Ok(meta) => {
            if meta.file_type().is_dir() {
                return Err(
                    "casca_lateral_antiga_remover: recebido estudo/sidechats.json como pasta; esperado arquivo regular."
                        .to_string(),
                );
            }
            std::fs::remove_file(&caminho)
                .map(|_| true)
                .map_err(|e| format!("casca_lateral_antiga_remover: remoção falhou: {e}."))
        }
    }
}

fn dir_casca() -> PathBuf {
    PathBuf::from(crate::dir_casca())
}

/// Lista os arquivos da loja em `<casca>/sidechats/` (`index.json` e
/// `sc-<uuid>.json` regulares, sem links simbólicos).
#[tauri::command]
pub fn casca_lateral_listar() -> Result<Vec<String>, String> {
    listar_laterais(&dir_casca())
}

/// Lê um arquivo da loja lateral; ausente vira `None`.
#[tauri::command]
pub fn casca_lateral_ler(nome: String) -> Result<Option<String>, String> {
    ler_lateral(&dir_casca(), &nome)
}

/// Grava um arquivo da loja lateral (atômico) e devolve o caminho absoluto.
#[tauri::command]
pub fn casca_lateral_gravar(nome: String, texto: String) -> Result<String, String> {
    let caminho = gravar_lateral(&dir_casca(), &nome, &texto)?;
    Ok(caminho.to_string_lossy().into_owned())
}

/// Lê a loja antiga do porte (`estudo/sidechats.json`) para a migração única.
#[tauri::command]
pub fn casca_lateral_antiga_ler() -> Result<Option<String>, String> {
    ler_antiga(&dir_casca())
}

/// Remove a loja antiga depois de migrada; `false` quando já não existe.
#[tauri::command]
pub fn casca_lateral_antiga_remover() -> Result<bool, String> {
    remover_antiga(&dir_casca())
}

#[cfg(test)]
mod testes {
    use super::*;
    use std::fs;
    use std::sync::atomic::{AtomicU64, Ordering};

    static CONTADOR: AtomicU64 = AtomicU64::new(0);
    const UUID: &str = "0123abcd-1234-4234-8234-1234567890ab";
    const NOME: &str = "sc-0123abcd-1234-4234-8234-1234567890ab.json";

    fn raiz_temporaria(rotulo: &str) -> PathBuf {
        let n = CONTADOR.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!(
            "summa-lateral-{}-{rotulo}-{n}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("sidechats")).unwrap();
        dir
    }

    #[test]
    fn grava_le_lista_no_lugar_e_formato_da_fiel() {
        let dir = raiz_temporaria("ida-volta");
        let payload = format!(
            "{{\"schemaVersion\":1,\"id\":\"sc-{UUID}\",\"engine\":\"opencode\",\"claude\":\"/x/conversations/opencode-{UUID}.json\"}}"
        );
        let caminho = gravar_lateral(&dir, NOME, &payload).unwrap();
        assert_eq!(caminho, dir.join("sidechats").join(NOME));
        assert_eq!(fs::read_to_string(&caminho).unwrap(), payload, "sem newline final");
        assert_eq!(ler_lateral(&dir, NOME).unwrap().as_deref(), Some(payload.as_str()));
        assert_eq!(ler_lateral(&dir, "index.json").unwrap(), None);
        gravar_lateral(&dir, "index.json", "{\"version\":1,\"mapping\":{}}").unwrap();
        assert_eq!(listar_laterais(&dir).unwrap(), vec!["index.json".to_string(), NOME.to_string()]);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn recusa_nome_fora_do_padrao_json_invalido_e_link_simbolico() {
        let dir = raiz_temporaria("recusa");
        for nome in ["../estado.json", "sidechats/sc-x.json", "sc-x.json", "sc-0123ABCD-1234-4234-8234-1234567890ab.json", ""] {
            let erro = ler_lateral(&dir, nome).unwrap_err();
            assert!(erro.contains("esperado \"index.json\" ou \"sc-<uuid>.json\""), "{nome}: {erro}");
            let erro = gravar_lateral(&dir, nome, "{}").unwrap_err();
            assert!(erro.contains("esperado \"index.json\" ou \"sc-<uuid>.json\""), "{nome}: {erro}");
        }
        let erro = gravar_lateral(&dir, NOME, "{quebrado").unwrap_err();
        assert!(erro.contains("esperado JSON válido"), "{erro}");
        let fora = dir.join("fora.json");
        fs::write(&fora, "{}").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(&fora, dir.join("sidechats").join(NOME)).unwrap();
        #[cfg(unix)]
        {
            let erro = ler_lateral(&dir, NOME).unwrap_err();
            assert!(erro.contains("link simbólico"), "{erro}");
            assert!(listar_laterais(&dir).unwrap().is_empty(), "listagem pula link simbólico");
        }
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn le_e_remove_a_loja_antiga_do_porte() {
        let dir = raiz_temporaria("antiga");
        assert_eq!(ler_antiga(&dir).unwrap(), None);
        assert_eq!(remover_antiga(&dir).unwrap(), false);
        fs::create_dir_all(dir.join("estudo")).unwrap();
        let antigo = dir.join("estudo").join("sidechats.json");
        fs::write(&antigo, "{\"mapping\":{},\"descriptors\":{}}").unwrap();
        assert_eq!(ler_antiga(&dir).unwrap().as_deref(), Some("{\"mapping\":{},\"descriptors\":{}}"));
        assert_eq!(remover_antiga(&dir).unwrap(), true);
        assert!(!antigo.exists());
        assert_eq!(ler_antiga(&dir).unwrap(), None);
        assert_eq!(remover_antiga(&dir).unwrap(), false);
        let _ = fs::remove_dir_all(&dir);
    }
}
