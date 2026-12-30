//! Anexos da conversa em arquivo próprio, como a fiel 1.5.3
//! (`src/agents/conversation-attachments.cjs`): cada imagem externalizada
//! vira `<casca>/conversations/attachments/<opencode|claude>-<uuid>/<sha256>.<ext>`,
//! endereçada por conteúdo e gravada só quando ainda não existe. Nome fora do
//! padrão, base64 inválido, hash divergente do nome e link para fora da pasta
//! são recusados com o recebido e o esperado; a escrita é atômica.

use std::path::{Path, PathBuf};

use crate::conversas::uuid_valido;

/// Teto de uma imagem do descritor (`MAX_IMAGE_BYTES` fiel: 8 MiB).
pub const MAX_ANEXO_BYTES: usize = 8 * 1024 * 1024;
const PASTA_CONVERSAS: &str = "conversations";
const PASTA_ANEXOS: &str = "attachments";

/// `opencode-<uuid>` / `claude-<uuid>` a partir do nome do descritor
/// (`<engine>-<uuid>.json`), recusando `.turn` e qualquer outro nome.
fn id_conversa_do_nome(nome: &str) -> Option<&str> {
    let base = nome.strip_suffix(".json")?;
    let uuid = base
        .strip_prefix("opencode-")
        .or_else(|| base.strip_prefix("claude-"))?;
    if uuid_valido(uuid) {
        Some(base)
    } else {
        None
    }
}

/// Nome endereçado por conteúdo: 64 hex minúsculos + `.` + 1..8 alfanuméricos
/// minúsculos (`ATTACHMENT_NAME_RE` fiel).
fn anexo_valido(anexo: &str) -> bool {
    let Some((hash, extensao)) = anexo.split_once('.') else {
        return false;
    };
    hash.len() == 64
        && hash
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
        && (1..=8).contains(&extensao.len())
        && extensao
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit())
}

fn pasta_anexos_da_conversa(dir: &Path, nome: &str, anexo: &str) -> Result<PathBuf, String> {
    let id = id_conversa_do_nome(nome).ok_or_else(|| {
        format!(
            "casca_conversa_anexo_gravar: recebido nome {nome:?}; esperado (opencode|claude)-<uuid>.json."
        )
    })?;
    if !anexo_valido(anexo) {
        return Err(format!(
            "casca_conversa_anexo_gravar: recebido anexo {anexo:?}; esperado <sha256 64 hex>.<ext 1..8 [a-z0-9]>."
        ));
    }
    let pai = dir.join(PASTA_CONVERSAS).join(PASTA_ANEXOS);
    let pasta = pai.join(id);
    std::fs::create_dir_all(&pasta).map_err(|e| {
        format!(
            "casca_conversa_anexo_gravar: criar pasta {:?} falhou: {e}; esperado pasta de anexos dentro de {PASTA_CONVERSAS}/{PASTA_ANEXOS}/.",
            pasta.display()
        )
    })?;
    let dir_real = crate::caminho::canonico(dir).map_err(|e| {
        format!("casca_conversa_anexo_gravar: raiz {:?} inacessível: {e}.", dir.display())
    })?;
    let pasta_real = crate::caminho::canonico(&pasta).map_err(|e| {
        format!("casca_conversa_anexo_gravar: pasta {:?} inacessível: {e}.", pasta.display())
    })?;
    let dentro = dir_real.join(PASTA_CONVERSAS).join(PASTA_ANEXOS);
    if !pasta_real.starts_with(&dentro) || pasta_real == dentro {
        return Err(format!(
            "casca_conversa_anexo_gravar: recebido nome {nome:?}; esperado anexo dentro de {PASTA_CONVERSAS}/{PASTA_ANEXOS}/ (link para fora recusado)."
        ));
    }
    Ok(pasta)
}

/// Grava o anexo em `dir/conversations/attachments/<id>/<anexo>` (atômico,
/// só se ainda não existe). Confere o sha256 do conteúdo contra o nome.
pub fn gravar_anexo(dir: &Path, nome: &str, anexo: &str, base64_texto: &str) -> Result<PathBuf, String> {
    let pasta = pasta_anexos_da_conversa(dir, nome, anexo)?;
    let bytes = crate::estudo::base64_decodificar(base64_texto).map_err(|e| {
        format!(
            "casca_conversa_anexo_gravar: recebido base64 inválido ({e}) para {anexo:?}; esperado base64 dos bytes da imagem."
        )
    })?;
    if bytes.is_empty() || bytes.len() > MAX_ANEXO_BYTES {
        return Err(format!(
            "casca_conversa_anexo_gravar: recebido {} bytes em {anexo:?}; esperado 1..={MAX_ANEXO_BYTES} bytes.",
            bytes.len()
        ));
    }
    let hash = crate::zipmin::sha256_hex(&bytes);
    let hash_do_nome = anexo.split_once('.').map(|(parte, _)| parte).unwrap_or("");
    if hash_do_nome != hash {
        return Err(format!(
            "casca_conversa_anexo_gravar: recebido anexo {anexo:?}; esperado {hash}.<ext> (nome endereçado por conteúdo)."
        ));
    }
    let alvo = pasta.join(anexo);
    if alvo.exists() {
        return Ok(alvo);
    }
    crate::config::gravar_atomico(&alvo, &bytes)?;
    Ok(alvo)
}

/// Grava um anexo da conversa em `<casca>/conversations/attachments/...` e
/// devolve o caminho absoluto.
#[tauri::command(async)]
pub fn casca_conversa_anexo_gravar(nome: String, anexo: String, base64: String) -> Result<String, String> {
    let dir = PathBuf::from(crate::dir_casca());
    let caminho = gravar_anexo(&dir, &nome, &anexo, &base64)?;
    Ok(caminho.to_string_lossy().into_owned())
}

/// Resultado de `removeConversation` fiel: `descriptor` só é true quando o
/// descritor existia; `attachments`, quando a pasta de anexos existia.
#[derive(Debug, serde::Serialize, PartialEq, Eq)]
pub struct ConversaRemovida {
    pub descriptor: bool,
    pub attachments: bool,
}

/// `removeConversation` fiel (`conversation-attachments.cjs:274-296`): apaga
/// a pasta de anexos da conversa, depois o descritor e o sidecar `.turn`,
/// ignorando `ENOENT`. Nome é `<engine>-<uuid>.json`; a pasta de anexos só
/// sai se o caminho real estiver dentro de `conversations/attachments/<id>`
/// (link para fora recusado antes de qualquer remoção).
pub fn remover_conversa(dir: &Path, nome: &str) -> Result<ConversaRemovida, String> {
    let Some(id) = id_conversa_do_nome(nome) else {
        return Err(format!(
            "casca_conversa_remover: recebido nome {nome:?}; esperado (opencode|claude)-<uuid>.json."
        ));
    };
    let dir_real = match crate::caminho::canonico(dir) {
        Ok(real) => real,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            return Ok(ConversaRemovida { descriptor: false, attachments: false });
        }
        Err(e) => return Err(format!("casca_conversa_remover: raiz {:?} inacessível: {e}.", dir.display())),
    };
    let raiz = dir_real.join(PASTA_CONVERSAS);
    let raiz_real = match crate::caminho::canonico(&raiz) {
        Ok(real) => real,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            return Ok(ConversaRemovida { descriptor: false, attachments: false });
        }
        Err(e) => return Err(format!("casca_conversa_remover: pasta {:?} inacessível: {e}.", raiz.display())),
    };
    if raiz_real != raiz {
        return Err(format!(
            "casca_conversa_remover: recebido nome {nome:?}; esperado conversa dentro de {PASTA_CONVERSAS}/ (link para fora recusado)."
        ));
    }
    let mut attachments = false;
    let pasta_anexos = raiz_real.join(PASTA_ANEXOS).join(id);
    match std::fs::symlink_metadata(&pasta_anexos) {
        Ok(meta) => {
            if meta.file_type().is_symlink() || !meta.is_dir() {
                return Err(format!(
                    "casca_conversa_remover: recebido nome {nome:?}; esperado pasta de anexos regular em {PASTA_CONVERSAS}/{PASTA_ANEXOS}/ (link ou arquivo recusado)."
                ));
            }
            let anexos_real = crate::caminho::canonico(&pasta_anexos).map_err(|e| {
                format!("casca_conversa_remover: pasta de anexos de {nome:?} inacessível: {e}.")
            })?;
            if anexos_real != raiz_real.join(PASTA_ANEXOS).join(id) {
                return Err(format!(
                    "casca_conversa_remover: recebido nome {nome:?}; esperado anexos dentro de {PASTA_CONVERSAS}/{PASTA_ANEXOS}/ (link para fora recusado)."
                ));
            }
            std::fs::remove_dir_all(&pasta_anexos).map_err(|e| {
                format!("casca_conversa_remover: remoção da pasta de anexos de {nome:?} falhou: {e}.")
            })?;
            attachments = true;
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => {
            return Err(format!(
                "casca_conversa_remover: metadados da pasta de anexos de {nome:?} falharam: {e}."
            ));
        }
    }
    let mut descriptor = false;
    for (alvo, eh_descritor) in [
        (raiz_real.join(nome), true),
        (raiz_real.join(format!("{nome}.turn")), false),
    ] {
        match std::fs::remove_file(&alvo) {
            Ok(()) => {
                if eh_descritor {
                    descriptor = true;
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => {
                return Err(format!(
                    "casca_conversa_remover: remoção de {} falhou: {e}.",
                    alvo.display()
                ));
            }
        }
    }
    Ok(ConversaRemovida { descriptor, attachments })
}

/// Remove o descritor, o sidecar `.turn` e a pasta de anexos da conversa em
/// `<casca>/conversations/`, como `removeConversation` fiel.
#[tauri::command]
pub fn casca_conversa_remover(nome: String) -> Result<ConversaRemovida, String> {
    let dir = PathBuf::from(crate::dir_casca());
    remover_conversa(&dir, &nome)
}

#[cfg(test)]
mod testes {
    use super::*;
    use std::fs;
    use std::sync::atomic::{AtomicU64, Ordering};

    static CONTADOR: AtomicU64 = AtomicU64::new(0);
    const NOME: &str = "opencode-0123abcd-1234-4234-8234-1234567890ab.json";

    fn raiz_temporaria(rotulo: &str) -> PathBuf {
        let n = CONTADOR.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!(
            "summa-anexos-conversa-{}-{rotulo}-{n}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("conversations")).unwrap();
        dir
    }

    #[test]
    fn grava_no_caminho_da_fiel_e_nao_sobrescreve_o_mesmo_conteudo() {
        let dir = raiz_temporaria("ida-volta");
        let bytes = b"PNG-SINTETICO";
        let hash = crate::zipmin::sha256_hex(bytes);
        let anexo = format!("{hash}.png");
        let base64_texto = crate::base64_codificar(bytes);
        let caminho = gravar_anexo(&dir, NOME, &anexo, &base64_texto).unwrap();
        assert_eq!(
            caminho,
            dir.join("conversations/attachments/opencode-0123abcd-1234-4234-8234-1234567890ab").join(&anexo)
        );
        assert_eq!(fs::read(&caminho).unwrap(), bytes);
        let sobras: Vec<_> = fs::read_dir(caminho.parent().unwrap())
            .unwrap()
            .flatten()
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .filter(|nome| nome.contains(".tmp-"))
            .collect();
        assert!(sobras.is_empty(), "gravação atômica não deixa temporário: {sobras:?}");
        fs::write(&caminho, b"SENTINELA").unwrap();
        let de_novo = gravar_anexo(&dir, NOME, &anexo, &base64_texto).unwrap();
        assert_eq!(de_novo, caminho);
        assert_eq!(fs::read(&caminho).unwrap(), b"SENTINELA", "dedupe não reescreve arquivo existente");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn recusa_nome_anexo_base64_hash_e_tamanho_com_o_valor() {
        let dir = raiz_temporaria("recusa");
        let hash = crate::zipmin::sha256_hex(b"imagem");
        let anexo = format!("{hash}.png");
        let base64_texto = crate::base64_codificar(b"imagem");
        for nome in ["../estado.json", "opencode-x.json", "opencode-0123ABCD-1234-4234-8234-1234567890ab.json", "opencode-0123abcd-1234-4234-8234-1234567890ab.json.turn", ""] {
            let erro = gravar_anexo(&dir, nome, &anexo, &base64_texto).unwrap_err();
            assert!(erro.contains("esperado (opencode|claude)-<uuid>.json"), "{nome}: {erro}");
        }
        let errado = format!("{}.png", "a".repeat(64));
        for anexo_ruim in [
            "../../escape.png".to_string(),
            format!("{hash}.extensao9"),
            format!("{hash}.PNG"),
            hash.clone(),
            String::new(),
        ] {
            let erro = gravar_anexo(&dir, NOME, &anexo_ruim, &base64_texto).unwrap_err();
            assert!(erro.contains("esperado <sha256 64 hex>"), "{anexo_ruim}: {erro}");
        }
        let erro = gravar_anexo(&dir, NOME, &anexo, "@@@").unwrap_err();
        assert!(erro.contains("base64 inválido") && erro.contains(anexo.as_str()), "{erro}");
        let erro = gravar_anexo(&dir, NOME, &anexo, "").unwrap_err();
        assert!(erro.contains("recebido 0 bytes") && erro.contains(anexo.as_str()), "{erro}");
        let erro = gravar_anexo(&dir, NOME, &errado, &base64_texto).unwrap_err();
        assert!(erro.contains("endereçado por conteúdo") && erro.contains(hash.as_str()), "{erro}");
        let _ = fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn recusa_link_para_fora_da_pasta_de_anexos() {
        let dir = raiz_temporaria("link");
        let fora = dir.join("fora");
        fs::create_dir_all(&fora).unwrap();
        std::os::unix::fs::symlink(&fora, dir.join("conversations/attachments")).unwrap();
        let hash = crate::zipmin::sha256_hex(b"imagem");
        let erro = gravar_anexo(&dir, NOME, &format!("{hash}.png"), &crate::base64_codificar(b"imagem")).unwrap_err();
        assert!(erro.contains("link para fora recusado"), "{erro}");
        assert!(!fora.join(format!("{hash}.png")).exists());
        let _ = fs::remove_dir_all(&dir);
    }

    const OUTRO_NOME: &str = "claude-11111111-1111-4111-8111-111111111111.json";

    #[test]
    fn remover_conversa_apaga_descritor_turno_e_anexos_so_dela() {
        let dir = raiz_temporaria("remover-tudo");
        let conversas = dir.join("conversations");
        let anexos = conversas.join("attachments");
        fs::create_dir_all(anexos.join("opencode-0123abcd-1234-4234-8234-1234567890ab")).unwrap();
        fs::create_dir_all(anexos.join("claude-11111111-1111-4111-8111-111111111111")).unwrap();
        fs::write(conversas.join(NOME), "{}").unwrap();
        fs::write(conversas.join(format!("{NOME}.turn")), "{}").unwrap();
        fs::write(anexos.join("opencode-0123abcd-1234-4234-8234-1234567890ab").join("a.png"), "imagem A").unwrap();
        fs::write(conversas.join(OUTRO_NOME), "{}").unwrap();
        fs::write(anexos.join("claude-11111111-1111-4111-8111-111111111111").join("f.png"), "sem referência").unwrap();
        let sentinela = dir.join("fora.txt");
        fs::write(&sentinela, "fora").unwrap();

        assert_eq!(remover_conversa(&dir, NOME).unwrap(), ConversaRemovida { descriptor: true, attachments: true });
        assert!(!conversas.join(NOME).exists(), "descritor alvo sai");
        assert!(!conversas.join(format!("{NOME}.turn")).exists(), "sidecar .turn alvo sai");
        assert!(!anexos.join("opencode-0123abcd-1234-4234-8234-1234567890ab").exists(), "pasta de anexos alvo sai");
        assert!(conversas.join(OUTRO_NOME).exists(), "outra conversa fica");
        assert!(anexos.join("claude-11111111-1111-4111-8111-111111111111").join("f.png").exists(), "anexo de outra conversa fica");
        assert!(sentinela.exists(), "fora de conversations/ fica");
        assert_eq!(remover_conversa(&dir, NOME).unwrap(), ConversaRemovida { descriptor: false, attachments: false });
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn remover_conversa_parcial_devolve_o_que_existia() {
        let dir = raiz_temporaria("remover-parcial");
        let conversas = dir.join("conversations");
        fs::create_dir_all(conversas.join("attachments/opencode-0123abcd-1234-4234-8234-1234567890ab")).unwrap();
        fs::write(conversas.join("attachments/opencode-0123abcd-1234-4234-8234-1234567890ab/b.png"), "só anexo").unwrap();
        fs::write(conversas.join(format!("{OUTRO_NOME}.turn")), "{}").unwrap();
        assert_eq!(remover_conversa(&dir, NOME).unwrap(), ConversaRemovida { descriptor: false, attachments: true });
        assert_eq!(remover_conversa(&dir, OUTRO_NOME).unwrap(), ConversaRemovida { descriptor: false, attachments: false });
        assert!(!conversas.join(format!("{OUTRO_NOME}.turn")).exists(), "sidecar .turn sai mesmo sem descritor");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn remover_conversa_recusa_nome_malicioso_com_o_valor() {
        let dir = raiz_temporaria("remover-recusa");
        let conversas = dir.join("conversations");
        fs::create_dir_all(conversas.join("attachments/opencode-0123abcd-1234-4234-8234-1234567890ab")).unwrap();
        fs::write(conversas.join(NOME), "{}").unwrap();
        let sentinela = dir.join("escape.json");
        fs::write(&sentinela, "fora").unwrap();
        let nome_turno = format!("{NOME}.turn");
        for nome in ["../escape.json", "../../escape.json", "opencode-../escape.json", nome_turno.as_str(), "conversations/opencode-x.json", ""] {
            let erro = remover_conversa(&dir, nome).unwrap_err();
            assert!(erro.contains("recebido nome") && erro.contains(nome), "{nome}: {erro}");
            assert!(erro.contains("esperado (opencode|claude)-<uuid>.json"), "{nome}: {erro}");
        }
        assert!(sentinela.exists(), "arquivo fora de conversations/ intacto");
        assert!(conversas.join(NOME).exists(), "conversa válida intacta");
        let _ = fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn remover_conversa_recusa_link_de_anexos_para_fora_sem_apagar_nada() {
        let dir = raiz_temporaria("remover-link");
        let fora = dir.join("fora");
        fs::create_dir_all(&fora).unwrap();
        fs::write(fora.join("preso.png"), "fora").unwrap();
        fs::create_dir_all(dir.join("conversations/attachments")).unwrap();
        std::os::unix::fs::symlink(&fora, dir.join("conversations/attachments/opencode-0123abcd-1234-4234-8234-1234567890ab")).unwrap();
        let descritor = dir.join("conversations").join(NOME);
        fs::write(&descritor, "{}").unwrap();
        let erro = remover_conversa(&dir, NOME).unwrap_err();
        assert!(erro.contains("link para fora recusado") || erro.contains("link ou arquivo recusado"), "{erro}");
        assert!(fora.join("preso.png").exists(), "pasta fora de conversations/ intacta");
        assert!(descritor.exists(), "falha antes de apagar o descritor, como a ordem fiel");
        let _ = fs::remove_dir_all(&dir);
    }
}
