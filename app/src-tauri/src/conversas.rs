//! Descritores nativos de conversa da pasta própria do porte
//! (`conversations/opencode-<uuid>.json` e `conversations/claude-<uuid>.json`),
//! no mesmo lugar e formato da fiel 1.5.3 (`src/agents/conversations.cjs`).
//! Nome fora do padrão gerenciado é recusado com o valor recebido e o
//! esperado; leitura não segue link para fora de `conversations/` e escrita
//! é atômica (tmp + rename), como `writeDescriptorAtomic` da fiel.

use std::path::{Path, PathBuf};

use crate::config::{gravar_atomico, ler_bytes_com_retry};

/// Teto do descritor nativo (o `MAX_DESCRIPTOR_BYTES` fiel: 13 MiB).
pub const MAX_CONVERSA_BYTES: usize = 13 * 1024 * 1024;
const MAX_TURNO_BYTES: usize = 3 * 1024 * 1024;
const PASTA_CONVERSAS: &str = "conversations";

pub(crate) fn uuid_valido(texto: &str) -> bool {
    if texto.len() != 36 {
        return false;
    }
    for (indice, byte) in texto.bytes().enumerate() {
        let separador = matches!(indice, 8 | 13 | 18 | 23);
        if separador {
            if byte != b'-' {
                return false;
            }
        } else if !(byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte)) {
            return false;
        }
    }
    true
}

/// Nome gerenciado `(opencode|claude)-<uuid minúsculo>.json` e o sidecar
/// irmão `<nome>.json.turn`; devolve o motor.
fn motor_do_nome(nome: &str) -> Option<&'static str> {
    for motor in ["opencode", "claude"] {
        let prefixo = format!("{motor}-");
        if let Some(resto) = nome.strip_prefix(&prefixo) {
            let uuid = resto
                .strip_suffix(".json.turn")
                .or_else(|| resto.strip_suffix(".json"));
            if let Some(uuid) = uuid {
                if uuid_valido(uuid) {
                    return Some(motor);
                }
            }
        }
    }
    None
}

fn eh_turno(nome: &str) -> bool {
    nome.ends_with(".json.turn")
}

fn caminho_conversa(dir: &Path, nome: &str) -> Result<PathBuf, String> {
    if motor_do_nome(nome).is_none() {
        return Err(format!(
            "casca_conversa: recebido nome {nome:?}; esperado (opencode|claude)-<uuid>.json ou (opencode|claude)-<uuid>.json.turn."
        ));
    }
    Ok(dir.join(PASTA_CONVERSAS).join(nome))
}

fn dentro_de_conversations(dir: &Path, alvo: &Path) -> bool {
    let base = dir.join(PASTA_CONVERSAS);
    let (Ok(base_real), Ok(alvo_real)) = (crate::caminho::canonico(&base), crate::caminho::canonico(alvo)) else {
        return false;
    };
    alvo_real != base_real && alvo_real.starts_with(&base_real)
}

/// Lê um descritor nativo como texto UTF-8; ausente vira `None`.
pub fn ler_conversa(dir: &Path, nome: &str) -> Result<Option<String>, String> {
    let caminho = caminho_conversa(dir, nome)?;
    match std::fs::symlink_metadata(&caminho) {
        Ok(meta) if meta.file_type().is_symlink() => {
            return Err(format!(
                "casca_conversa_ler: recebido {nome:?} como link simbólico; esperado arquivo regular em {PASTA_CONVERSAS}/."
            ));
        }
        Ok(_) => {}
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => {
            return Err(format!(
                "casca_conversa_ler: leitura de {nome:?} falhou: {e}."
            ));
        }
    }
    if !dentro_de_conversations(dir, &caminho) {
        return Err(format!(
            "casca_conversa_ler: recebido {nome:?}; esperado arquivo dentro de {PASTA_CONVERSAS}/ (link para fora recusado)."
        ));
    }
    let meta = std::fs::metadata(&caminho).map_err(|e| {
        format!("casca_conversa_ler: metadados de {nome:?} falharam: {e}.")
    })?;
    if !meta.is_file() {
        return Err(format!(
            "casca_conversa_ler: recebido {nome:?}; esperado arquivo regular em {PASTA_CONVERSAS}/."
        ));
    }
    let limite = if eh_turno(nome) { MAX_TURNO_BYTES } else { MAX_CONVERSA_BYTES };
    if meta.len() as usize > limite {
        return Err(format!(
            "casca_conversa_ler: recebido {nome:?} com {} bytes; esperado no máximo {limite} bytes.",
            meta.len()
        ));
    }
    match ler_bytes_com_retry(&caminho) {
        Ok(bytes) => String::from_utf8(bytes).map(Some).map_err(|_| {
            format!("casca_conversa_ler: recebido {nome:?} não-UTF-8; esperado JSON em texto.")
        }),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!(
            "casca_conversa_ler: leitura de {nome:?} falhou: {e}."
        )),
    }
}

/// Grava um descritor nativo (atômico, JSON válido) e devolve o caminho absoluto.
pub fn gravar_conversa(dir: &Path, nome: &str, texto: &str) -> Result<PathBuf, String> {
    let caminho = caminho_conversa(dir, nome)?;
    let limite = if eh_turno(nome) { MAX_TURNO_BYTES } else { MAX_CONVERSA_BYTES };
    if texto.len() > limite {
        return Err(format!(
            "casca_conversa_gravar: recebido {} bytes em {nome:?}; esperado no máximo {limite} bytes.",
            texto.len()
        ));
    }
    serde_json::from_str::<serde_json::Value>(texto).map_err(|e| {
        format!("casca_conversa_gravar: recebido JSON inválido ({e}) em {nome:?}; esperado JSON válido.")
    })?;
    gravar_atomico(&caminho, texto.as_bytes())?;
    Ok(caminho)
}

fn dir_casca() -> PathBuf {
    PathBuf::from(crate::dir_casca())
}

/// Lê um descritor nativo de `<casca>/conversations/<nome>`; ausente vira `None`.
#[tauri::command(async)]
pub fn casca_conversa_ler(nome: String) -> Result<Option<String>, String> {
    ler_conversa(&dir_casca(), &nome)
}

/// Grava um descritor nativo em `<casca>/conversations/<nome>` (atômico) e
/// devolve o caminho absoluto, como `createNativeConversation` da fiel.
#[tauri::command]
pub fn casca_conversa_gravar(nome: String, texto: String) -> Result<String, String> {
    let caminho = gravar_conversa(&dir_casca(), &nome, &texto)?;
    Ok(caminho.to_string_lossy().into_owned())
}

/// Remove o sidecar `<descritor>.turn` da pasta de conversas; ausente vira `false`.
pub fn remover_turno(dir: &Path, nome: &str) -> Result<bool, String> {
    if motor_do_nome(nome).is_none() || eh_turno(nome) {
        return Err(format!(
            "casca_conversa_turno_remover: recebido nome {nome:?}; esperado (opencode|claude)-<uuid>.json."
        ));
    }
    let caminho = dir.join(PASTA_CONVERSAS).join(format!("{nome}.turn"));
    match std::fs::remove_file(&caminho) {
        Ok(()) => Ok(true),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(format!("casca_conversa_turno_remover: remoção de {nome:?}.turn falhou: {e}.")),
    }
}

/// Remove `<casca>/conversations/<nome>.turn` (o `clearTurnMetadata` fiel).
#[tauri::command]
pub fn casca_conversa_turno_remover(nome: String) -> Result<bool, String> {
    remover_turno(&dir_casca(), &nome)
}

#[cfg(test)]
mod testes {
    use super::*;
    use std::fs;
    use std::sync::atomic::{AtomicU64, Ordering};

    static CONTADOR: AtomicU64 = AtomicU64::new(0);
    const ID: &str = "0123abcd-1234-4234-8234-1234567890ab";
    const NOME: &str = "opencode-0123abcd-1234-4234-8234-1234567890ab.json";

    fn raiz_temporaria(rotulo: &str) -> PathBuf {
        let n = CONTADOR.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!(
            "summa-conversa-{}-{rotulo}-{n}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("conversations")).unwrap();
        dir
    }

    #[test]
    fn grava_e_le_no_lugar_e_formato_da_fiel() {
        let dir = raiz_temporaria("ida-volta");
        let payload = format!(
            "{{\"schemaVersion\":1,\"engine\":\"opencode\",\"id\":\"{ID}\",\"nativeSessionId\":null,\"nativeEstablished\":false,\"courseId\":\"curso-b1\",\"started\":1,\"preview\":\"\"}}"
        );
        let caminho = gravar_conversa(&dir, NOME, &payload).unwrap();
        assert_eq!(caminho, dir.join("conversations").join(NOME));
        assert_eq!(fs::read_to_string(&caminho).unwrap(), payload, "sem newline final, JSON.stringify fiel");
        assert_eq!(ler_conversa(&dir, NOME).unwrap().as_deref(), Some(payload.as_str()));
        assert_eq!(ler_conversa(&dir, "opencode-ffffffff-ffff-4fff-8fff-ffffffffffff.json").unwrap(), None);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn recusa_nome_fora_do_padrao_e_json_invalido() {
        let dir = raiz_temporaria("recusa");
        for nome in ["../estado.json", "conversations/opencode-x.json", "opencode-x.json", "pi-1.jsonl", "opencode-0123ABCD-1234-4234-8234-1234567890ab.json", ""] {
            let erro = ler_conversa(&dir, nome).unwrap_err();
            assert!(erro.contains("esperado (opencode|claude)-<uuid>.json"), "{nome}: {erro}");
            let erro = gravar_conversa(&dir, nome, "{}").unwrap_err();
            assert!(erro.contains("esperado (opencode|claude)-<uuid>.json"), "{nome}: {erro}");
        }
        let erro = gravar_conversa(&dir, NOME, "{quebrado").unwrap_err();
        assert!(erro.contains("esperado JSON válido"), "{erro}");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn aceita_sidecar_turn_no_lugar_e_formato_da_fiel() {
        let dir = raiz_temporaria("turno");
        let nome_turno = format!("{NOME}.turn");
        let payload = "{\"delivery\":{\"id\":\"d1\",\"status\":\"accepted\"}}";
        let caminho = gravar_conversa(&dir, &nome_turno, payload).unwrap();
        assert_eq!(caminho, dir.join("conversations").join(&nome_turno));
        assert_eq!(fs::read_to_string(&caminho).unwrap(), payload, "sidecar JSON sem newline");
        assert_eq!(ler_conversa(&dir, &nome_turno).unwrap().as_deref(), Some(payload));
        assert_eq!(ler_conversa(&dir, "claude-ffffffff-ffff-4fff-8fff-ffffffffffff.json.turn").unwrap(), None);
        let erro = ler_conversa(&dir, &format!("{nome_turno}.turn")).unwrap_err();
        assert!(erro.contains("esperado (opencode|claude)-<uuid>.json ou (opencode|claude)-<uuid>.json.turn"), "{erro}");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn recusa_turno_acima_de_3_mib_com_o_tamanho_recebido() {
        let dir = raiz_temporaria("teto");
        let nome_turno = format!("{NOME}.turn");
        let caminho = dir.join("conversations").join(&nome_turno);
        let teto = 3 * 1024 * 1024;
        fs::write(&caminho, vec![b'a'; teto + 1]).unwrap();
        let erro = ler_conversa(&dir, &nome_turno).unwrap_err();
        assert!(erro.contains(&format!("com {} bytes; esperado no máximo {teto} bytes", teto + 1)), "{erro}");
        let texto = "a".repeat(teto + 1);
        let erro = gravar_conversa(&dir, &nome_turno, &texto).unwrap_err();
        assert!(erro.contains(&format!("recebido {} bytes em {nome_turno:?}", texto.len())), "{erro}");
        assert!(erro.contains(&format!("esperado no máximo {teto} bytes")), "{erro}");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn remove_turno_so_dentro_da_pasta() {
        let dir = raiz_temporaria("remover");
        let nome_turno = format!("{NOME}.turn");
        let lado = dir.join("conversations").join(&nome_turno);
        let fora = dir.join(&nome_turno);
        fs::write(&lado, "{}").unwrap();
        fs::write(dir.join("conversations").join(NOME), "{}").unwrap();
        fs::write(&fora, "{}").unwrap();
        assert_eq!(remover_turno(&dir, NOME).unwrap(), true);
        assert_eq!(lado.exists(), false, "sidecar dentro de conversations/ sai");
        assert_eq!(dir.join("conversations").join(NOME).exists(), true, "descritor fica");
        assert_eq!(fora.exists(), true, "arquivo fora de conversations/ não é tocado");
        assert_eq!(remover_turno(&dir, NOME).unwrap(), false, "ausente vira false");
        for nome in [nome_turno.as_str(), "../fora", "", "opencode-x.json", "claude-0123abcd-1234-4234-8234-1234567890ab.json.turn"] {
            let erro = remover_turno(&dir, nome).unwrap_err();
            assert!(erro.contains("esperado (opencode|claude)-<uuid>.json."), "{nome}: {erro}");
        }
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn recusa_link_simbolico_para_fora() {
        let dir = raiz_temporaria("link");
        let fora = dir.join("fora.json");
        fs::write(&fora, "{}").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(&fora, dir.join("conversations").join(NOME)).unwrap();
        #[cfg(unix)]
        {
            let erro = ler_conversa(&dir, NOME).unwrap_err();
            assert!(erro.contains("link simbólico"), "{erro}");
        }
        let _ = fs::remove_dir_all(&dir);
    }
}
