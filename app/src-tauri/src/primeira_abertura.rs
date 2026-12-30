//! O andamento da primeira abertura. O macOS só libera a captura de tela depois
//! de reabrir o app: a pessoa volta ao mesmo ponto, com o que já escolheu.
//!
//! O arquivo `primeira-abertura.json` guarda só escolhas da tela (nome, figura,
//! pasta dos PDFs, conta por nome, onde escreve). Chave e código nunca entram. A
//! pasta das notas volta autorizada só se já estava autorizada quando foi
//! guardada: a tela não concede pasta a si mesma.

use crate::concessoes::EstadoConcessoes;
use serde_json::{Map, Value};
use std::path::Path;

const ARQUIVO: &str = "primeira-abertura.json";
const TETO: usize = 64 * 1024;
const CAMPOS: [&str; 10] = [
    "tela", "nome", "figura", "pasta", "pdfs", "nomes", "fora", "conta", "escrita", "notas",
];

/// Só os campos conhecidos, de tipo simples; a pasta das notas, só se autorizada.
fn limpar(concessoes: &EstadoConcessoes, andamento: &Value) -> Option<Value> {
    let bruto = andamento.as_object()?;
    let mut limpo = Map::new();
    for campo in CAMPOS {
        let Some(valor) = bruto.get(campo) else { continue };
        let simples = match valor {
            Value::String(_) | Value::Number(_) => true,
            Value::Array(itens) => itens.len() <= 8 && itens.iter().all(Value::is_string),
            _ => false,
        };
        let autorizado = campo != "notas"
            || valor.as_str().is_some_and(|p| concessoes.pasta_primeira_normalizada(Path::new(p)).is_some());
        if simples && autorizado {
            limpo.insert(campo.into(), valor.clone());
        }
    }
    Some(Value::Object(limpo))
}

/// Guarda o andamento; `null` tira o arquivo (já há matéria).
pub fn guardar(concessoes: &EstadoConcessoes, dir: &Path, andamento: &Value) -> Result<(), String> {
    let caminho = dir.join(ARQUIVO);
    let Some(limpo) = limpar(concessoes, andamento) else {
        return match std::fs::remove_file(&caminho) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(format!("{ARQUIVO}: {e}")),
            _ => Ok(()),
        };
    };
    let bytes = serde_json::to_vec(&limpo).map_err(|e| format!("{ARQUIVO}: {e}"))?;
    if bytes.len() > TETO {
        return Err(format!("{ARQUIVO}: recebido {} bytes; esperado até {TETO}", bytes.len()));
    }
    crate::config::gravar_atomico_privado(&caminho, &bytes)
}

/// O andamento guardado, ou `null`. Arquivo ilegível vale como nenhum: a tela recomeça.
pub fn retomar(concessoes: &EstadoConcessoes, dir: &Path) -> Value {
    let caminho = dir.join(ARQUIVO);
    let lido = std::fs::metadata(&caminho)
        .ok()
        .filter(|m| m.is_file() && m.len() <= TETO as u64)
        .and_then(|_| std::fs::read(&caminho).ok())
        .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok())
        .filter(Value::is_object);
    let Some(andamento) = lido else { return Value::Null };
    if let Some(notas) = andamento.get("notas").and_then(Value::as_str) {
        concessoes.entregar_pasta_primeira(notas);
    }
    andamento
}

#[tauri::command]
pub fn casca_primeira_guardar(
    webview: tauri::Webview<tauri::Wry>,
    concessoes: tauri::State<'_, EstadoConcessoes>,
    andamento: Value,
) -> Result<(), String> {
    crate::remetente::garantir_remetente(&webview, "casca_primeira_guardar")?;
    guardar(&concessoes, Path::new(&crate::dir_casca()), &andamento)
}

#[tauri::command]
pub fn casca_primeira_retomar(
    webview: tauri::Webview<tauri::Wry>,
    concessoes: tauri::State<'_, EstadoConcessoes>,
) -> Result<Value, String> {
    crate::remetente::garantir_remetente(&webview, "casca_primeira_retomar")?;
    Ok(retomar(&concessoes, Path::new(&crate::dir_casca())))
}

/// Salva, fecha e abre de novo, pelo mesmo caminho do Sair.
#[tauri::command]
pub fn casca_primeira_reabrir(app: tauri::AppHandle, webview: tauri::Webview<tauri::Wry>) -> Result<(), String> {
    crate::remetente::garantir_remetente(&webview, "casca_primeira_reabrir")?;
    crate::fechamento::pedir_reinicio();
    app.exit(0);
    Ok(())
}

/// A captura de janelas já está liberada? Só olha; quem pede é `casca_captura_pedir`.
#[tauri::command]
pub fn casca_captura_liberada() -> bool {
    #[cfg(target_os = "macos")]
    return crate::conferir::mundo::permissao_ja_concedida();
    #[cfg(not(target_os = "macos"))]
    true
}

/// Pede a Gravação de Tela e abre a página dela nos Ajustes do Sistema.
#[tauri::command]
pub fn casca_captura_pedir(webview: tauri::Webview<tauri::Wry>) -> Result<bool, String> {
    crate::remetente::garantir_remetente(&webview, "casca_captura_pedir")?;
    #[cfg(target_os = "macos")]
    {
        if crate::conferir::mundo::permissao_de_tela() {
            return Ok(true);
        }
        std::process::Command::new("/usr/bin/open")
            .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture")
            .status()
            .map_err(|e| format!("casca_captura_pedir: {e}"))?;
        Ok(false)
    }
    #[cfg(not(target_os = "macos"))]
    Ok(true)
}

/// O Xournal++ está neste computador? O mesmo alvo que "Abrir" usa.
#[tauri::command]
pub fn casca_xournal_achado(executaveis: tauri::State<'_, crate::executaveis::EstadoExecutaveis>) -> bool {
    let alvo = crate::executaveis::resolver_xournal_alvo_do_dir(&crate::dir_casca(), &executaveis);
    !alvo.is_empty() && Path::new(&alvo).exists()
}

#[cfg(test)]
mod testes {
    use super::*;
    use serde_json::json;

    fn pasta(nome: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("primeira-{nome}-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        crate::caminho::canonico(&dir).unwrap()
    }

    #[test]
    fn volta_ao_ponto_e_a_pasta_das_notas_continua_autorizada() {
        let dir = pasta("volta");
        let notas = dir.join("Notas").to_string_lossy().into_owned();
        let antes = EstadoConcessoes::default();
        antes.entregar_pasta_primeira(&notas);
        guardar(&antes, &dir, &json!({"tela": "reabre", "nome": "Cálculo I", "notas": notas, "chave": "nao-entra"})).unwrap();

        let depois = EstadoConcessoes::default();
        assert!(depois.pasta_primeira_normalizada(Path::new(&notas)).is_none());
        let lido = retomar(&depois, &dir);
        assert_eq!(lido, json!({"tela": "reabre", "nome": "Cálculo I", "notas": notas}));
        assert!(depois.pasta_primeira_normalizada(Path::new(&notas)).is_some());

        guardar(&depois, &dir, &Value::Null).unwrap();
        assert_eq!(retomar(&depois, &dir), Value::Null);
        guardar(&depois, &dir, &Value::Null).unwrap();
    }

    #[test]
    fn pasta_das_notas_que_ninguem_escolheu_nao_e_guardada() {
        let dir = pasta("alheia");
        let concessoes = EstadoConcessoes::default();
        guardar(&concessoes, &dir, &json!({"tela": "pro", "notas": "/etc"})).unwrap();
        assert_eq!(retomar(&concessoes, &dir), json!({"tela": "pro"}));
        assert!(concessoes.pasta_primeira_normalizada(Path::new("/etc")).is_none());
    }

    #[test]
    fn arquivo_estragado_recomeca() {
        let dir = pasta("estragado");
        std::fs::write(dir.join(ARQUIVO), b"{\"tela\":").unwrap();
        assert_eq!(retomar(&EstadoConcessoes::default(), &dir), Value::Null);
    }
}
