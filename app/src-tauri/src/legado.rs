//! Leitor somente-leitura dos dados legados da 1.5.3 copiados para a raiz
//! de `Summa Nativo/` pela migração (`conversations/`, `sidechats/`,
//! `activities/` e o `estado.json` migrado). É o I/O do leitor JS
//! (`leitor-host.mjs`): aqui mora só a contenção e os tetos — nada escreve
//! arquivo, nada segue link para fora da pasta própria (espelho do
//! `realInside` de `conversations.cjs`). Pi antigo (sessões `.jsonl`)
//! cortado pelo Lucas 18/12: não é listado nem lido; o arquivo fica
//! preservado no disco.
//!
//! Formato recusado devolve o valor recebido e o esperado; arquivo
//! ausente (formato válido) é `None`, que o shim trata como "não tem".

use std::path::{Component, Path, PathBuf};

use base64::{engine::general_purpose::STANDARD, Engine as _};

/// Pastas legadas legíveis (relativo sempre com `/`).
pub const PASTAS_LEGADAS: &[&str] = &["conversations", "sidechats", "activities"];
/// Teto de entradas devolvidas por listagem.
pub const MAX_LISTA_LEGADO: usize = 5000;
/// Teto de um arquivo de texto legado (descritor fiel: 13 MiB; lateral: 20 MiB).
pub const MAX_TEXTO_LEGADO_BYTES: usize = 20 * 1024 * 1024;
/// Teto de um anexo lido em base64.
pub const MAX_BASE64_LEGADO_BYTES: usize = 16 * 1024 * 1024;
/// Teto do caminho relativo aceito.
pub const MAX_RELATIVO_CHARS: usize = 1024;

fn raiz_casca() -> PathBuf {
    PathBuf::from(crate::dir_casca_sem_criar())
}

/// Nome de JSONL do Pi antigo (`conversations/pi-<dígitos>.jsonl`), cortado.
fn eh_pi_legado(relativo: &str) -> bool {
    if !relativo.starts_with("conversations/") {
        return false;
    }
    let Some(base) = relativo.rsplit('/').next() else { return false };
    base.strip_prefix("pi-")
        .and_then(|resto| resto.strip_suffix(".jsonl"))
        .is_some_and(|digitos| !digitos.is_empty() && digitos.bytes().all(|b| b.is_ascii_digit()))
}

/// Valida o formato do relativo e resolve dentro da raiz: `None` é
/// ausente com formato válido; `Err` nomeia recebido/esperado.
fn caminho_legado_em(raiz: &Path, relativo: &str) -> Result<Option<PathBuf>, String> {
    if relativo.is_empty() || relativo.len() > MAX_RELATIVO_CHARS || relativo.contains('\\') || relativo.contains('\0') {
        return Err(format!(
            "casca_legado: recebido relativo {relativo:?}; esperado caminho relativo de até {MAX_RELATIVO_CHARS} caracteres com '/', começando por {:?} ou \"estado.json\".",
            PASTAS_LEGADAS
        ));
    }
    let partes: Vec<&str> = relativo.split('/').collect();
    let formato_ok = relativo == "estado.json"
        || (PASTAS_LEGADAS.contains(&partes[0])
            && partes.iter().all(|p| !p.is_empty() && *p != "." && *p != ".." && !p.contains(':')));
    if !formato_ok {
        return Err(format!(
            "casca_legado: recebido relativo {relativo:?}; esperado caminho relativo começando por {:?} ou \"estado.json\", sem \".\"/\"..\"/\":\" e sem caminho absoluto.",
            PASTAS_LEGADAS
        ));
    }
    if eh_pi_legado(relativo) {
        return Err(format!(
            "casca_legado: recebido relativo {relativo:?}; esperado arquivo legado de conversa nativa (claude/opencode) — Pi antigo (.jsonl) cortado em 18/12 e preservado no disco."
        ));
    }
    let mut alvo = raiz.to_path_buf();
    for parte in &partes {
        alvo.push(parte);
    }
    let raiz_real = match crate::caminho::canonico(raiz) {
        Ok(c) => c,
        Err(_) => return Ok(None),
    };
    let alvo_real = match crate::caminho::canonico(&alvo) {
        Ok(c) => c,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => {
            return Err(format!(
                "casca_legado_ler: recebido relativo {relativo:?}; esperado arquivo legível dentro da pasta própria: {e}."
            ))
        }
    };
    if !alvo_real.starts_with(&raiz_real) {
        return Err(format!(
            "casca_legado_ler: recebido relativo {relativo:?}; esperado arquivo dentro de {} (link para fora recusado).",
            raiz.display()
        ));
    }
    match std::fs::metadata(&alvo_real) {
        Ok(meta) if meta.is_file() => Ok(Some(alvo_real)),
        Ok(_) => Err(format!(
            "casca_legado_ler: recebido relativo {relativo:?}; esperado arquivo regular dentro da pasta própria."
        )),
        Err(e) => Err(format!(
            "casca_legado_ler: recebido relativo {relativo:?}; esperado arquivo legível dentro da pasta própria: {e}."
        )),
    }
}

fn listar_em(raiz: &Path, pasta: &str) -> Result<Vec<String>, String> {
    if !PASTAS_LEGADAS.contains(&pasta) {
        return Err(format!(
            "casca_legado_listar: recebido pasta {pasta:?}; esperado uma de {PASTAS_LEGADAS:?}."
        ));
    }
    let base = raiz.join(pasta);
    if !base.is_dir() {
        return Ok(Vec::new());
    }
    let mut achados: Vec<String> = Vec::new();
    let mut pilha: Vec<PathBuf> = vec![base];
    while let Some(dir) = pilha.pop() {
        let entradas = match std::fs::read_dir(&dir) {
            Ok(e) => e,
            Err(_) => continue,
        };
        for entrada in entradas.flatten() {
            let tipo = match entrada.file_type() {
                Ok(t) => t,
                Err(_) => continue,
            };
            if tipo.is_symlink() {
                continue;
            }
            let caminho = entrada.path();
            if tipo.is_dir() {
                pilha.push(caminho);
            } else if tipo.is_file() {
                if let Ok(rel) = caminho.strip_prefix(raiz) {
                    let texto = rel
                        .components()
                        .filter_map(|c| match c {
                            Component::Normal(s) => Some(s.to_string_lossy().into_owned()),
                            _ => None,
                        })
                        .collect::<Vec<_>>()
                        .join("/");
                    if !texto.is_empty() && !eh_pi_legado(&texto) {
                        achados.push(texto);
                    }
                }
            }
        }
    }
    achados.sort();
    achados.truncate(MAX_LISTA_LEGADO);
    Ok(achados)
}

fn ler_bytes_em(raiz: &Path, relativo: &str, teto: usize, rotulo: &str) -> Result<Option<Vec<u8>>, String> {
    let caminho = match caminho_legado_em(raiz, relativo)? {
        Some(c) => c,
        None => return Ok(None),
    };
    let tamanho = std::fs::metadata(&caminho).map(|m| m.len()).unwrap_or(0);
    if tamanho as usize > teto {
        return Err(format!(
            "{rotulo}: recebido arquivo {relativo:?} com {tamanho} bytes; esperado no máximo {teto} bytes (arquivo preservado no disco)."
        ));
    }
    match std::fs::read(&caminho) {
        Ok(bytes) => Ok(Some(bytes)),
        Err(e) => Err(format!(
            "{rotulo}: recebido relativo {relativo:?}; esperado leitura do arquivo na pasta própria: {e}."
        )),
    }
}

fn ler_texto_em(raiz: &Path, relativo: &str) -> Result<Option<String>, String> {
    match ler_bytes_em(raiz, relativo, MAX_TEXTO_LEGADO_BYTES, "casca_legado_ler")? {
        Some(bytes) => match String::from_utf8(bytes) {
            Ok(texto) => Ok(Some(texto)),
            Err(_) => Err(format!(
                "casca_legado_ler: recebido relativo {relativo:?}; esperado texto UTF-8 válido (arquivo preservado no disco)."
            )),
        },
        None => Ok(None),
    }
}

fn ler_base64_em(raiz: &Path, relativo: &str) -> Result<Option<String>, String> {
    match ler_bytes_em(raiz, relativo, MAX_BASE64_LEGADO_BYTES, "casca_legado_ler_base64")? {
        Some(bytes) => Ok(Some(STANDARD.encode(bytes))),
        None => Ok(None),
    }
}

/// Lista os arquivos legados de uma pasta (relativos com `/`, ordenados).
#[tauri::command]
pub fn casca_legado_listar(pasta: String) -> Result<Vec<String>, String> {
    listar_em(&raiz_casca(), &pasta)
}

/// Lê um arquivo legado como texto UTF-8; ausente vira `None`.
#[tauri::command]
pub fn casca_legado_ler(relativo: String) -> Result<Option<String>, String> {
    ler_texto_em(&raiz_casca(), &relativo)
}

/// Lê um anexo legado em base64; ausente vira `None`.
#[tauri::command(async)]
pub fn casca_legado_ler_base64(relativo: String) -> Result<Option<String>, String> {
    ler_base64_em(&raiz_casca(), &relativo)
}

#[cfg(test)]
mod testes {
    use super::*;
    use std::fs;
    use std::sync::atomic::{AtomicU64, Ordering};

    static CONTADOR: AtomicU64 = AtomicU64::new(0);

    fn raiz_temporaria(rotulo: &str) -> PathBuf {
        let n = CONTADOR.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!(
            "summa-legado-{}-{rotulo}-{n}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("conversations/attachments/claude-x")).unwrap();
        fs::create_dir_all(dir.join("sidechats")).unwrap();
        fs::create_dir_all(dir.join("activities/dir1/docs")).unwrap();
        fs::write(dir.join("conversations/claude-um.json"), "{\"ok\":1}").unwrap();
        fs::write(dir.join("conversations/pi-1.jsonl"), "linha\n").unwrap();
        fs::write(dir.join("conversations/attachments/claude-x/anexo.png"), b"PNGDATA").unwrap();
        fs::write(dir.join("sidechats/index.json"), "{\"version\":1}").unwrap();
        fs::write(dir.join("activities/dir1/index.json"), "{\"schema\":1}").unwrap();
        fs::write(dir.join("estado.json"), "{\"courseStates\":{}}").unwrap();
        dir
    }

    #[test]
    fn listar_e_ler_dentro_da_raiz() {
        let raiz = raiz_temporaria("ok");
        let lista = listar_em(&raiz, "conversations").unwrap();
        assert_eq!(
            lista,
            vec![
                "conversations/attachments/claude-x/anexo.png",
                "conversations/claude-um.json",
            ]
        );
        assert_eq!(ler_texto_em(&raiz, "conversations/claude-um.json").unwrap().as_deref(), Some("{\"ok\":1}"));
        assert_eq!(ler_texto_em(&raiz, "estado.json").unwrap().as_deref(), Some("{\"courseStates\":{}}"));
        assert_eq!(ler_base64_em(&raiz, "conversations/attachments/claude-x/anexo.png").unwrap().as_deref(), Some("UE5HREFUQQ=="));
        assert_eq!(ler_texto_em(&raiz, "conversations/ausente.json").unwrap(), None);
        let _ = fs::remove_dir_all(&raiz);
    }

    #[test]
    fn pi_antigo_nao_lista_nem_le_e_preserva_bytes() {
        let raiz = raiz_temporaria("pi-antigo");
        let caminho_pi = raiz.join("conversations/pi-1.jsonl");
        let antes = fs::read(&caminho_pi).unwrap();
        let lista = listar_em(&raiz, "conversations").unwrap();
        assert!(!lista.iter().any(|r| r.ends_with(".jsonl")), "Pi antigo fora da listagem: {lista:?}");
        let erro_texto = ler_texto_em(&raiz, "conversations/pi-1.jsonl").unwrap_err();
        assert!(erro_texto.contains("Pi antigo") && erro_texto.contains("esperado"), "{erro_texto}");
        let erro_b64 = ler_base64_em(&raiz, "conversations/pi-1.jsonl").unwrap_err();
        assert!(erro_b64.contains("Pi antigo") && erro_b64.contains("esperado"), "{erro_b64}");
        assert_eq!(fs::read(&caminho_pi).unwrap(), antes, "arquivo .jsonl preservado byte a byte");
        let _ = fs::remove_dir_all(&raiz);
    }

    #[test]
    fn recusas_nomeadas_fora_do_formato() {
        let raiz = raiz_temporaria("recusa");
        for rel in ["../estado.json", "conversations/../estado.json", "/absoluto.json", "fora/x.json", "conversations\\x.json", ""] {
            let erro = ler_texto_em(&raiz, rel).unwrap_err();
            assert!(erro.contains("esperado"), "{rel}: {erro}");
        }
        let erro = listar_em(&raiz, "estudo").unwrap_err();
        assert!(erro.contains("estudo") && erro.contains("esperado"), "{erro}");
        let _ = fs::remove_dir_all(&raiz);
    }

    #[test]
    fn texto_nao_utf8_e_teto_recusam_preservando() {
        let raiz = raiz_temporaria("teto");
        fs::write(raiz.join("conversations/binario.json"), [0xff, 0xfe, 0xfd]).unwrap();
        let erro = ler_texto_em(&raiz, "conversations/binario.json").unwrap_err();
        assert!(erro.contains("UTF-8"), "{erro}");
        fs::write(raiz.join("sidechats/grande.json"), vec![b'a'; MAX_TEXTO_LEGADO_BYTES + 1]).unwrap();
        let erro = ler_texto_em(&raiz, "sidechats/grande.json").unwrap_err();
        assert!(erro.contains("bytes"), "{erro}");
        assert!(raiz.join("sidechats/grande.json").exists(), "arquivo preservado");
        let _ = fs::remove_dir_all(&raiz);
    }

    #[cfg(unix)]
    #[test]
    fn link_para_fora_e_pulado_e_recusado() {
        let raiz = raiz_temporaria("link");
        let fora = raiz.parent().unwrap().join(format!("summa-legado-fora-{}", std::process::id()));
        fs::write(&fora, "segredo").unwrap();
        std::os::unix::fs::symlink(&fora, raiz.join("conversations/fuga.json")).unwrap();
        let lista = listar_em(&raiz, "conversations").unwrap();
        assert!(!lista.iter().any(|r| r.contains("fuga")), "{lista:?}");
        let erro = ler_texto_em(&raiz, "conversations/fuga.json").unwrap_err();
        assert!(erro.contains("link para fora"), "{erro}");
        let _ = fs::remove_file(&fora);
        let _ = fs::remove_dir_all(&raiz);
    }
}
