//! Diário da promoção Livre (B.11 D3): o disco de
//! `desk/free-promotion.cjs` da 1.5.3 morando em
//! `<casca_host>/free-promotions/<token>/` — `journal.json` atômico com a fase
//! e os backups byte a byte dos arquivos de estado/config do host, para a
//! recuperação pós-crash restaurar ou concluir como no fiel. A decisão de
//! fase e o recibo moram no registro da sessão (shim JS); aqui ficam só o
//! backup, a marcação, a restauração e a listagem fechada a erros.
//!
//! F3/A1: os comandos não recebem `dirCasca` nem caminho livre do renderer.
//! O diretório vem do estado do host (`casca_dir_do_estado`), os rótulos são
//! fechados em `{desk, config}` e derivam `<casca_host>/estado.json` e
//! `<casca_host>/config.json`; o `journal.json` lido é reconferido item a
//! item (rótulo, caminho derivado normalizado, `existed` e `backup` só
//! `null` ou `"backups/<rotulo>"`) antes de qualquer leitura/escrita.

use serde_json::Value;
use std::path::{Path, PathBuf};

use crate::promocao::{token_valido, RotuloDiario};

/// Pasta dos diários dentro da casca isolada (host-owned).
const PASTA_DIARIO: &str = "free-promotions";
/// Subpasta do plano host da promoção (A2/F6), limpa no `concluir`.
const PASTA_PLANOS: &str = "planos";
/// Fases que o diário aceita marcar (as do `markTransaction` fiel).
const FASES: [&str; 4] = ["prepared", "applying", "committing", "committed"];
/// Teto de leitura do backup: os arquivos do host são ≤ ~1 MB (`config.rs`
/// `MAX_JSON_BYTES`/`casca_gravar_estado`); o diário nunca lê acima disso.
const MAX_BACKUP_BYTES: usize = 16 * 1024 * 1024;
/// Teto do próprio `journal.json`.
const MAX_JOURNAL_BYTES: usize = 1_000_000;

/// Arquivo do host protegido por cada rótulo fechado do diário.
fn arquivo_do_rotulo(rotulo: &str) -> Option<&'static str> {
    match rotulo {
        "desk" => Some("estado.json"),
        "config" => Some("config.json"),
        _ => None,
    }
}

/// Caminho derivado do rótulo dentro do diretório do host.
fn caminho_do_rotulo(dir_host: &Path, rotulo: &str) -> Option<PathBuf> {
    arquivo_do_rotulo(rotulo).map(|nome| dir_host.join(nome))
}

/// Nome relativo do backup de um rótulo (`backups/<rotulo>`).
fn backup_do_rotulo(rotulo: &str) -> String {
    format!("backups/{rotulo}")
}

/// Normalização lexical (resolve `.`/`..` sem tocar no disco), para comparar
/// o caminho do journal com o derivado do host.
fn normalizar_lexico(caminho: &Path) -> PathBuf {
    let mut saida = PathBuf::new();
    for componente in caminho.components() {
        match componente {
            std::path::Component::CurDir => {}
            std::path::Component::ParentDir => {
                saida.pop();
            }
            outro => saida.push(outro.as_os_str()),
        }
    }
    saida
}

fn eh_pasta_comum(caminho: &Path) -> bool {
    std::fs::symlink_metadata(caminho)
        .is_ok_and(|meta| meta.is_dir() && !meta.file_type().is_symlink())
}

fn eh_arquivo_comum(caminho: &Path) -> bool {
    std::fs::symlink_metadata(caminho)
        .is_ok_and(|meta| meta.is_file() && !meta.file_type().is_symlink())
}

/// Diretório do diário de um token, conferido contra o host (absoluto e não
/// vazio) e com token de 16 a 64 hex minúsculos.
fn dir_diario(dir_host: &Path, token: &str, comando: &str) -> Result<PathBuf, String> {
    if !token_valido(token) {
        return Err(format!(
            "{comando}: recebido token {token:?}; esperado hex minúsculo de 16 a 64 caracteres."
        ));
    }
    if dir_host.as_os_str().is_empty() || !dir_host.is_absolute() {
        return Err(format!(
            "{comando}: recebido caminho da casca {:?}; esperado a pasta isolada do host absoluta.",
            dir_host.display()
        ));
    }
    Ok(dir_host.join(PASTA_DIARIO).join(token))
}

/// Grava o arquivo do diário pelo caminho atômico único do projeto.
fn gravar_atomico(caminho: &Path, bytes: &[u8], comando: &str) -> Result<(), String> {
    crate::config::gravar_atomico(caminho, bytes)
        .map_err(|e| format!("{comando}: {e}"))
}

/// O caminho gravado no journal confere com o derivado do host para o rótulo
/// (comparação normalizada, sem NUL e absoluto).
fn caminho_do_journal_confere(dir_host: &Path, rotulo: &str, caminho_txt: &str) -> bool {
    if caminho_txt.contains('\0') || !Path::new(caminho_txt).is_absolute() {
        return false;
    }
    let Some(esperado) = caminho_do_rotulo(dir_host, rotulo) else {
        return false;
    };
    normalizar_lexico(Path::new(caminho_txt)) == normalizar_lexico(&esperado)
}

/// Lê e confere o `journal.json` de um token (o `validJournal` fiel em
/// `free-promotion.cjs:86-97`, endurecido em F3/A1): versão, token do
/// diretório, fase conhecida, arquivos presentes e válidos (rótulo fechado
/// `{desk, config}`, sem repetição/NUL, `caminho` igual ao derivado do host,
/// `existed` booleano e `backup` só `null` ou `"backups/<rotulo>"`) e
/// registro com sessão, matéria e pasta absoluta. Falha de leitura ou parse
/// também é inválido; o diário inválido fica preservado no disco.
fn ler_journal(dir: &Path, dir_host: &Path, comando: &str) -> Result<Value, String> {
    let caminho = dir.join("journal.json");
    let token = dir.file_name().and_then(|n| n.to_str()).unwrap_or("");
    let raiz = dir_host.join(PASTA_DIARIO);
    if !eh_pasta_comum(&raiz) {
        return Err(format!(
            "{comando}: journal {} é inválido; esperado a raiz de diários {} como pasta comum do host.",
            caminho.display(),
            raiz.display()
        ));
    }
    if !eh_pasta_comum(dir) {
        return Err(format!(
            "{comando}: journal {} é inválido; esperado o diário como pasta comum dentro de {}.",
            caminho.display(),
            raiz.display()
        ));
    }
    let meta = std::fs::symlink_metadata(&caminho).map_err(|e| {
        format!("{comando}: journal {} não lê: {e}", caminho.display())
    })?;
    if meta.file_type().is_symlink() || !meta.is_file() {
        return Err(format!(
            "{comando}: journal {} é inválido; esperado arquivo comum (sem link simbólico).",
            caminho.display()
        ));
    }
    if meta.len() > MAX_JOURNAL_BYTES as u64 {
        return Err(format!(
            "{comando}: journal {} tem {} bytes; esperado no máximo {MAX_JOURNAL_BYTES} bytes.",
            caminho.display(),
            meta.len()
        ));
    }
    let texto = crate::config::ler_texto_com_retry(&caminho).map_err(|e| {
        format!("{comando}: journal {} não lê: {e}", caminho.display())
    })?;
    if texto.len() > MAX_JOURNAL_BYTES {
        return Err(format!(
            "{comando}: journal {} tem {} bytes; esperado no máximo {MAX_JOURNAL_BYTES} bytes.",
            caminho.display(),
            texto.len()
        ));
    }
    let valor: Value = serde_json::from_str(&texto).map_err(|e| {
        format!("{comando}: journal {} é inválido ({e}).", caminho.display())
    })?;
    let versao_ok = valor.get("versao").and_then(Value::as_u64) == Some(1);
    let token_ok = valor.get("token").and_then(Value::as_str) == Some(token);
    let fase_ok = valor
        .get("fase")
        .and_then(Value::as_str)
        .is_some_and(|fase| FASES.contains(&fase));
    let arquivos = valor
        .get("arquivos")
        .and_then(Value::as_array)
        .filter(|a| !a.is_empty());
    let texto_em = |ponteiro: &str| valor.pointer(ponteiro).and_then(Value::as_str).unwrap_or("");
    let sessao = texto_em("/registro/sessaoId");
    let materia = texto_em("/registro/courseId");
    let pasta = texto_em("/registro/plano/folderPath");
    let registro_ok = !sessao.is_empty()
        && !materia.is_empty()
        && !sessao.contains('\0')
        && !materia.contains('\0')
        && !pasta.contains('\0')
        && Path::new(pasta).is_absolute();
    let (Some(arquivos), true) = (arquivos, valor.is_object() && versao_ok && token_ok && fase_ok && registro_ok) else {
        return Err(format!(
            "{comando}: journal {} é inválido; esperado versão 1, token do diretório, fase conhecida, arquivos e registro com sessão, matéria e pasta absoluta.",
            caminho.display()
        ));
    };
    let mut rotulos: Vec<&str> = Vec::new();
    for arquivo in arquivos {
        let Some(objeto) = arquivo.as_object() else {
            return Err(format!(
                "{comando}: journal {} é inválido; cada arquivo precisa ser objeto com rótulo fechado.",
                caminho.display()
            ));
        };
        let rotulo = objeto.get("rotulo").and_then(Value::as_str).unwrap_or("");
        if arquivo_do_rotulo(rotulo).is_none() || rotulo.contains('\0') {
            return Err(format!(
                "{comando}: journal {} é inválido: recebido rotulo {rotulo:?}; esperado um de [\"desk\", \"config\"].",
                caminho.display()
            ));
        }
        if rotulos.contains(&rotulo) {
            return Err(format!(
                "{comando}: journal {} é inválido: rotulo {rotulo:?} repetido.",
                caminho.display()
            ));
        }
        let caminho_txt = objeto.get("caminho").and_then(Value::as_str).unwrap_or("");
        if !caminho_do_journal_confere(dir_host, rotulo, caminho_txt) {
            return Err(format!(
                "{comando}: journal {} é inválido: arquivo {rotulo} com caminho {caminho_txt:?}; esperado o caminho derivado do host.",
                caminho.display()
            ));
        }
        let Some(existed) = objeto.get("existed").and_then(Value::as_bool) else {
            return Err(format!(
                "{comando}: journal {} é inválido: arquivo {rotulo} sem existed booleano.",
                caminho.display()
            ));
        };
        let backup_esperado = backup_do_rotulo(rotulo);
        let backup_ok = match (existed, objeto.get("backup")) {
            (true, Some(Value::String(texto))) => texto == &backup_esperado,
            (false, Some(Value::Null)) => true,
            _ => false,
        };
        if !backup_ok {
            return Err(format!(
                "{comando}: journal {} é inválido: arquivo {rotulo} com backup {:?}; esperado null (existed=false) ou \"{backup_esperado}\" (existed=true).",
                caminho.display(),
                objeto.get("backup")
            ));
        }
        rotulos.push(rotulo);
    }
    Ok(valor)
}

/// Grava o journal atomicamente como pretty JSON.
fn gravar_journal(dir: &Path, journal: &Value, comando: &str) -> Result<(), String> {
    let texto = serde_json::to_string_pretty(journal)
        .map_err(|e| format!("{comando}: serializar o journal falhou: {e}"))?;
    gravar_atomico(&dir.join("journal.json"), texto.as_bytes(), comando)
}

/// Abre o diário: backup de cada arquivo protegido pelo rótulo derivado do
/// host e journal `prepared` (o `beginTransaction` fiel). Diário existente
/// recusa; rótulo fora de `{desk, config}`, repetido, NUL ou vazio recusa
/// antes de tocar no disco.
pub(crate) fn abrir_em(
    dir_host: &Path,
    token: &str,
    arquivos: &[RotuloDiario],
    registro: Value,
) -> Result<(), String> {
    let comando = "casca_livre_diario_abrir";
    let dir = dir_diario(dir_host, token, comando)?;
    if let Some(pai) = dir.parent() {
        match std::fs::symlink_metadata(pai) {
            Ok(meta) if meta.is_dir() && !meta.file_type().is_symlink() => {}
            Ok(_) => {
                return Err(format!(
                    "{comando}: {} não é pasta comum; esperado a raiz dos diários do host.",
                    pai.display()
                ));
            }
            Err(e)
                if matches!(
                    e.kind(),
                    std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory
                ) => {}
            Err(e) => {
                return Err(format!(
                    "{comando}: conferir {} falhou: {e}",
                    pai.display()
                ));
            }
        }
    }
    if dir.symlink_metadata().is_ok() {
        return Err(format!(
            "{comando}: diário {} já existe; esperado token de promoção novo.",
            dir.display()
        ));
    }
    if arquivos.is_empty() || arquivos.len() > 8 {
        return Err(format!(
            "{comando}: recebido {} arquivos; esperado 1..=8 arquivos protegidos.",
            arquivos.len()
        ));
    }
    let mut rotulos: Vec<&str> = Vec::new();
    for arquivo in arquivos {
        let rotulo = arquivo.rotulo.as_str();
        if arquivo_do_rotulo(rotulo).is_none() || rotulo.contains('\0') || rotulos.contains(&rotulo) {
            return Err(format!(
                "{comando}: recebido rotulo {:?}; esperado um rótulo único de [\"desk\", \"config\"].",
                arquivo.rotulo
            ));
        }
        rotulos.push(rotulo);
    }
    let backups = dir.join("backups");
    if let Err(e) = std::fs::create_dir_all(&backups) {
        let _ = std::fs::remove_dir_all(&dir);
        return Err(format!(
            "{comando}: criar {} falhou: {e}",
            backups.display()
        ));
    }
    let mut entradas = Vec::new();
    for arquivo in arquivos {
        let rotulo = arquivo.rotulo.as_str();
        let Some(alvo) = caminho_do_rotulo(dir_host, rotulo) else {
            let _ = std::fs::remove_dir_all(&dir);
            return Err(format!(
                "{comando}: recebido rotulo {:?}; esperado um de [\"desk\", \"config\"].",
                arquivo.rotulo
            ));
        };
        let (existed, backup) = match std::fs::symlink_metadata(&alvo) {
            Ok(meta) if meta.is_file() && !meta.file_type().is_symlink() => {
                if meta.len() > MAX_BACKUP_BYTES as u64 {
                    let _ = std::fs::remove_dir_all(&dir);
                    return Err(format!(
                        "{comando}: arquivo {} tem {} bytes; esperado no máximo {MAX_BACKUP_BYTES} bytes para backup.",
                        alvo.display(),
                        meta.len()
                    ));
                }
                let bytes = match std::fs::read(&alvo) {
                    Ok(bytes) => bytes,
                    Err(e) => {
                        let _ = std::fs::remove_dir_all(&dir);
                        return Err(format!(
                            "{comando}: ler {} para backup falhou: {e}",
                            alvo.display()
                        ));
                    }
                };
                if bytes.len() > MAX_BACKUP_BYTES {
                    let _ = std::fs::remove_dir_all(&dir);
                    return Err(format!(
                        "{comando}: arquivo {} tem {} bytes; esperado no máximo {MAX_BACKUP_BYTES} bytes para backup.",
                        alvo.display(),
                        bytes.len()
                    ));
                }
                let destino = backups.join(rotulo);
                if let Err(erro) = gravar_atomico(&destino, &bytes, comando) {
                    let _ = std::fs::remove_dir_all(&dir);
                    return Err(erro);
                }
                (true, Some(backup_do_rotulo(rotulo)))
            }
            Ok(_) => {
                let _ = std::fs::remove_dir_all(&dir);
                return Err(format!(
                    "{comando}: recebido caminho {}; esperado arquivo comum ou ausente.",
                    alvo.display()
                ));
            }
            Err(e)
                if matches!(
                    e.kind(),
                    std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory
                ) =>
            {
                (false, None)
            }
            Err(e) => {
                let _ = std::fs::remove_dir_all(&dir);
                return Err(format!("{comando}: conferir {} falhou: {e}", alvo.display()));
            }
        };
        entradas.push(serde_json::json!({
            "rotulo": rotulo,
            "caminho": alvo.to_string_lossy().into_owned(),
            "existed": existed,
            "backup": backup,
        }));
    }
    let journal = serde_json::json!({
        "versao": 1,
        "token": token,
        "fase": "prepared",
        "arquivos": entradas,
        "registro": registro,
    });
    if let Err(erro) = gravar_journal(&dir, &journal, comando) {
        let _ = std::fs::remove_dir_all(&dir);
        return Err(erro);
    }
    Ok(())
}

/// Abre o diário do token usando o diretório do host; sem `dirCasca` nem
/// caminho livre do renderer.
#[tauri::command]
pub fn casca_livre_diario_abrir(
    estado: tauri::State<'_, crate::EstadoConfig>,
    webview: tauri::Webview,
    token: String,
    arquivos: Vec<RotuloDiario>,
    registro: Value,
) -> Result<(), String> {
    let comando = "casca_livre_diario_abrir";
    crate::remetente::garantir_remetente(&webview, comando)?;
    let dir_host = crate::casca_dir_do_estado(&estado, comando)?;
    abrir_em(Path::new(&dir_host), &token, &arquivos, registro)
}

/// Avança a fase do journal (prepared → applying → committing → committed).
pub(crate) fn marcar_em(dir_host: &Path, token: &str, fase: &str) -> Result<(), String> {
    let comando = "casca_livre_diario_marcar";
    if !FASES.contains(&fase) {
        return Err(format!(
            "{comando}: recebido fase {fase:?}; esperado uma de {FASES:?}."
        ));
    }
    let dir = dir_diario(dir_host, token, comando)?;
    let mut journal = ler_journal(&dir, dir_host, comando)?;
    journal["fase"] = Value::String(fase.to_string());
    gravar_journal(&dir, &journal, comando)
}

/// Marca a fase do diário do token no diretório do host.
#[tauri::command]
pub fn casca_livre_diario_marcar(
    estado: tauri::State<'_, crate::EstadoConfig>,
    webview: tauri::Webview,
    token: String,
    fase: String,
) -> Result<(), String> {
    let comando = "casca_livre_diario_marcar";
    crate::remetente::garantir_remetente(&webview, comando)?;
    let dir_host = crate::casca_dir_do_estado(&estado, comando)?;
    marcar_em(Path::new(&dir_host), &token, &fase)
}

/// O backup do estado com os registros Livre de agora. Na 1.5.3 cada registro
/// fica em `workspace.json`, fora do diário; no porte ele mora no
/// `estado.json`. Voltar o registro a `prepared` faria uma queda logo depois
/// desligar a pasta já renomeada da promoção que a criou.
fn estado_com_registros_atuais(backup: Vec<u8>, atual: &Path) -> Vec<u8> {
    let ler = |bytes: &[u8]| serde_json::from_slice::<Value>(bytes).ok();
    let Some(mut estado) = ler(&backup) else { return backup };
    let registros = std::fs::read(atual)
        .ok()
        .and_then(|bytes| ler(&bytes))
        .and_then(|valor| valor.pointer("/free/workspaces").cloned());
    let (Some(registros), Some(alvo)) = (registros, estado.pointer_mut("/free/workspaces")) else {
        return backup;
    };
    if *alvo == registros {
        return backup;
    }
    *alvo = registros;
    serde_json::to_vec(&estado).unwrap_or(backup)
}

/// Restaura os bytes do backup (ou apaga o arquivo do host que não existia),
/// mantendo o journal para a recuperação concluir por cima (o
/// `rollbackJournal` fiel). Usa sempre o caminho derivado do rótulo e
/// `dir/backups/<rotulo>`; link simbólico ou tamanho acima do teto recusam.
pub(crate) fn restaurar_em(dir_host: &Path, token: &str) -> Result<(), String> {
    let comando = "casca_livre_diario_restaurar";
    let dir = dir_diario(dir_host, token, comando)?;
    let journal = ler_journal(&dir, dir_host, comando)?;
    let arquivos = journal
        .get("arquivos")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let backups_dir = dir.join("backups");
    for arquivo in &arquivos {
        let rotulo = arquivo.get("rotulo").and_then(Value::as_str).unwrap_or("");
        let Some(caminho) = caminho_do_rotulo(dir_host, rotulo) else {
            return Err(format!(
                "{comando}: arquivo com rótulo {rotulo:?}; esperado [\"desk\", \"config\"]."
            ));
        };
        let pai = caminho.parent().ok_or_else(|| {
            format!("{comando}: caminho {} sem pasta pai.", caminho.display())
        })?;
        std::fs::create_dir_all(pai).map_err(|e| {
            format!(
                "{comando}: criar pasta pai de {rotulo} ({}) falhou: {e}",
                pai.display()
            )
        })?;
        if arquivo.get("existed").and_then(Value::as_bool) == Some(true) {
            let backup = backups_dir.join(rotulo);
            let nome_arquivo = caminho
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_default();
            if !eh_pasta_comum(&backups_dir) || !eh_arquivo_comum(&backup) {
                return Err(format!(
                    "backup ausente de {nome_arquivo}: esperado arquivo em {rotulo}"
                ));
            }
            let meta_backup = std::fs::symlink_metadata(&backup).map_err(|e| {
                format!("{comando}: backup de {rotulo} não lê: {e}")
            })?;
            if meta_backup.len() > MAX_BACKUP_BYTES as u64 {
                return Err(format!(
                    "{comando}: backup de {rotulo} tem {} bytes; esperado no máximo {MAX_BACKUP_BYTES} bytes.",
                    meta_backup.len()
                ));
            }
            let bytes = std::fs::read(&backup)
                .map_err(|_| format!("backup ausente de {rotulo}: não foi possível ler"))?;
            if bytes.len() > MAX_BACKUP_BYTES {
                return Err(format!(
                    "{comando}: backup de {rotulo} tem {} bytes; esperado no máximo {MAX_BACKUP_BYTES} bytes.",
                    bytes.len()
                ));
            }
            match std::fs::symlink_metadata(&caminho) {
                Ok(meta) if meta.file_type().is_symlink() => {
                    return Err(format!(
                        "{comando}: destino {} é link simbólico; esperado arquivo comum do host.",
                        caminho.display()
                    ));
                }
                Ok(meta) if !meta.is_file() => {
                    return Err(format!(
                        "{comando}: destino {} não é arquivo comum; esperado estado/config do host.",
                        caminho.display()
                    ));
                }
                Ok(_) => {}
                Err(e)
                    if matches!(
                        e.kind(),
                        std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory
                    ) => {}
                Err(e) => {
                    return Err(format!("{comando}: conferir {} falhou: {e}", caminho.display()));
                }
            }
            let bytes = if rotulo == "desk" {
                estado_com_registros_atuais(bytes, &caminho)
            } else {
                bytes
            };
            crate::config::gravar_atomico(&caminho, &bytes)
                .map_err(|e| format!("{comando}: gravar {} falhou: {e}", caminho.display()))?;
        } else {
            match std::fs::symlink_metadata(&caminho) {
                Ok(meta) if meta.is_dir() => {
                    return Err(format!(
                        "apagar {} (criado na transação) falhou: é uma pasta",
                        caminho.display()
                    ));
                }
                Ok(meta) if meta.file_type().is_symlink() => {
                    return Err(format!(
                        "{comando}: apagar {} (criado na transação) recusado: é um link simbólico.",
                        caminho.display()
                    ));
                }
                Ok(meta) if !meta.is_file() => {
                    return Err(format!(
                        "{comando}: apagar {} (criado na transação) recusado: não é arquivo comum.",
                        caminho.display()
                    ));
                }
                Ok(_) => {
                    std::fs::remove_file(&caminho).map_err(|e| {
                        format!(
                            "{comando}: apagar {} (criado na transação) falhou: {e}",
                            caminho.display()
                        )
                    })?;
                }
                Err(e)
                    if matches!(
                        e.kind(),
                        std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory
                    ) => {}
                Err(e) => {
                    return Err(format!("{comando}: conferir {} falhou: {e}", caminho.display()));
                }
            }
        }
    }
    Ok(())
}

/// Restaura os arquivos do host a partir do diário do token.
#[tauri::command]
pub fn casca_livre_diario_restaurar(
    estado: tauri::State<'_, crate::EstadoConfig>,
    webview: tauri::Webview,
    token: String,
) -> Result<(), String> {
    let comando = "casca_livre_diario_restaurar";
    crate::remetente::garantir_remetente(&webview, comando)?;
    let dir_host = crate::casca_dir_do_estado(&estado, comando)?;
    restaurar_em(Path::new(&dir_host), &token)
}

/// Gancho de limpeza do plano host da promoção (A2/F6): o plano mora em
/// `<casca_host>/free-promotions/planos/<token>.json`; quando o `concluir`
/// roda, o arquivo do token sai se existir (pasta comum, sem seguir link).
pub(crate) fn remover_plano_host(dir_host: &Path, token: &str, comando: &str) -> Result<(), String> {
    if !token_valido(token) {
        return Err(format!(
            "{comando}: recebido token {token:?}; esperado hex minúsculo de 16 a 64 caracteres."
        ));
    }
    let raiz = dir_host.join(PASTA_DIARIO);
    match std::fs::symlink_metadata(&raiz) {
        Ok(meta) if meta.is_dir() && !meta.file_type().is_symlink() => {}
        Ok(_) => {
            return Err(format!(
                "{comando}: {} não é pasta comum; esperado a raiz de promoções do host.",
                raiz.display()
            ));
        }
        Err(e)
            if matches!(
                e.kind(),
                std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory
            ) =>
        {
            return Ok(());
        }
        Err(e) => {
            return Err(format!(
                "{comando}: conferir {} falhou: {e}",
                raiz.display()
            ));
        }
    }
    let planos = raiz.join(PASTA_PLANOS);
    match std::fs::symlink_metadata(&planos) {
        Ok(meta) if meta.is_dir() && !meta.file_type().is_symlink() => {}
        Ok(_) => {
            return Err(format!(
                "{comando}: {} não é pasta comum; esperado a pasta de planos do host.",
                planos.display()
            ));
        }
        Err(e)
            if matches!(
                e.kind(),
                std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory
            ) =>
        {
            return Ok(());
        }
        Err(e) => return Err(format!("{comando}: conferir {} falhou: {e}", planos.display())),
    }
    let plano = planos.join(format!("{token}.json"));
    match std::fs::symlink_metadata(&plano) {
        Ok(meta) if meta.is_file() && !meta.file_type().is_symlink() => {
            std::fs::remove_file(&plano).map_err(|e| {
                format!("{comando}: apagar plano {} falhou: {e}", plano.display())
            })
        }
        Ok(_) => Err(format!(
            "{comando}: plano {} não é arquivo comum; nada foi apagado.",
            plano.display()
        )),
        Err(e)
            if matches!(
                e.kind(),
                std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory
            ) =>
        {
            Ok(())
        }
        Err(e) => Err(format!("{comando}: conferir {} falhou: {e}", plano.display())),
    }
}

/// Apaga o diário inteiro após a transação concluir ou ser desfeita (e o
/// plano host do token, se A2/F6 já tiver gravado).
pub(crate) fn concluir_em(dir_host: &Path, token: &str) -> Result<(), String> {
    let comando = "casca_livre_diario_concluir";
    let dir = dir_diario(dir_host, token, comando)?;
    let _ = ler_journal(&dir, dir_host, comando)?;
    remover_plano_host(dir_host, token, comando)?;
    std::fs::remove_dir_all(&dir)
        .map_err(|e| format!("{comando}: apagar {} falhou: {e}", dir.display()))
}

/// Conclui o diário do token no diretório do host.
#[tauri::command]
pub fn casca_livre_diario_concluir(
    estado: tauri::State<'_, crate::EstadoConfig>,
    webview: tauri::Webview,
    token: String,
) -> Result<(), String> {
    let comando = "casca_livre_diario_concluir";
    crate::remetente::garantir_remetente(&webview, comando)?;
    let dir_host = crate::casca_dir_do_estado(&estado, comando)?;
    concluir_em(Path::new(&dir_host), &token)
}

/// Lista os diários abertos em `<casca_host>/free-promotions` com o journal
/// lido (a varredura do `recover` fiel); journal inválido é marcado
/// `invalido: true` e preservado, sem tocar no disco.
pub(crate) fn listar_em(dir_host: &Path) -> Result<Value, String> {
    let comando = "casca_livre_diarios_listar";
    if dir_host.as_os_str().is_empty() || !dir_host.is_absolute() {
        return Err(format!(
            "{comando}: recebido caminho da casca {:?}; esperado a pasta isolada do host absoluta.",
            dir_host.display()
        ));
    }
    let raiz = dir_host.join(PASTA_DIARIO);
    let meta_raiz = match std::fs::symlink_metadata(&raiz) {
        Ok(meta) => meta,
        Err(e)
            if matches!(
                e.kind(),
                std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory
            ) =>
        {
            return Ok(Value::Array(vec![]));
        }
        Err(e) => return Err(format!("{comando}: listar {} falhou: {e}", raiz.display())),
    };
    if meta_raiz.file_type().is_symlink() || !meta_raiz.is_dir() {
        return Err(format!(
            "{comando}: {} não é pasta comum; esperado a raiz dos diários do host.",
            raiz.display()
        ));
    }
    let mut tokens: Vec<String> = Vec::new();
    for entrada in std::fs::read_dir(&raiz)
        .map_err(|e| format!("{comando}: listar {} falhou: {e}", raiz.display()))?
    {
        let entrada =
            entrada.map_err(|e| format!("{comando}: listar {} falhou: {e}", raiz.display()))?;
        let nome = entrada.file_name().to_string_lossy().into_owned();
        if token_valido(&nome) {
            tokens.push(nome);
        }
    }
    tokens.sort();
    let mut diarios = Vec::new();
    for token in tokens {
        let dir = raiz.join(&token);
        match ler_journal(&dir, dir_host, comando) {
            Ok(journal) => diarios.push(serde_json::json!({"token": token, "journal": journal})),
            Err(_erro) => {
                /* free-promotion.cjs:302-312: diário inválido é preservado e o
                   próximo token segue; o JS loga a linha :311 no lugar e ordem. */
                diarios.push(serde_json::json!({"token": token, "invalido": true}));
            }
        }
    }
    Ok(Value::Array(diarios))
}

/// Lista os diários abertos no diretório do host, marcando inválidos.
#[tauri::command]
pub fn casca_livre_diarios_listar(
    estado: tauri::State<'_, crate::EstadoConfig>,
    webview: tauri::Webview,
) -> Result<Value, String> {
    let comando = "casca_livre_diarios_listar";
    crate::remetente::garantir_remetente(&webview, comando)?;
    let dir_host = crate::casca_dir_do_estado(&estado, comando)?;
    listar_em(Path::new(&dir_host))
}

#[cfg(test)]
mod testes {
    use super::*;

    fn dir_temporario(rotulo: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "summa-diario-{rotulo}-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0)
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn registro_sintetico() -> Value {
        let pasta = std::env::temp_dir().join("Fisica");
        serde_json::json!({"sessaoId": "s1", "courseId": "curso-1", "plano": {"folderPath": pasta}})
    }

    fn rotulo(rotulo: &str) -> RotuloDiario {
        RotuloDiario { rotulo: rotulo.to_string() }
    }

    fn escrever_journal(dir: &Path, journal: &Value) {
        std::fs::create_dir_all(dir).unwrap();
        std::fs::write(
            dir.join("journal.json"),
            serde_json::to_string_pretty(journal).unwrap(),
        )
        .unwrap();
    }

    fn journal_forjado(token: &str, arquivos: Value) -> Value {
        serde_json::json!({
            "versao": 1,
            "token": token,
            "fase": "prepared",
            "arquivos": arquivos,
            "registro": registro_sintetico(),
        })
    }

    #[test]
    fn diario_sem_sessao_materia_ou_pasta_nao_restaura_nada() {
        for (campo, valor) in [("/sessaoId", ""), ("/courseId", ""), ("/plano/folderPath", "relativa")] {
            let casca = tempfile::tempdir().unwrap();
            let host = casca.path();
            let config = host.join("config.json");
            std::fs::write(&config, b"antigo").unwrap();
            let token = "0123456789abcdef".to_string();
            let mut registro = registro_sintetico();
            *registro.pointer_mut(campo).unwrap() = valor.into();
            abrir_em(host, &token, &[rotulo("config")], registro).unwrap();
            std::fs::write(&config, b"atual do aluno").unwrap();
            let lista = listar_em(host).unwrap();
            assert_eq!(lista[0]["invalido"], true, "{campo}");
            assert!(restaurar_em(host, &token).is_err(), "{campo}");
            assert_eq!(std::fs::read(&config).unwrap(), b"atual do aluno", "{campo}");
            assert!(host.join(PASTA_DIARIO).join(&token).join("journal.json").is_file());
        }
    }

    #[test]
    fn restaurar_o_estado_mantem_os_registros_livre_atuais() {
        let casca = tempfile::tempdir().unwrap();
        let host = casca.path();
        let estado = host.join("estado.json");
        let texto = |curso: &str, status: &str| {
            format!(r#"{{"courseId":"{curso}","free":{{"activeId":"s1","workspaces":{{"s1":{{"promotion":{{"status":"{status}"}}}}}}}},"zoom":1.5}}"#)
        };
        std::fs::write(&estado, texto("mesa-free", "prepared")).unwrap();
        let token = "0123456789abcdef".to_string();
        abrir_em(host, &token, &[rotulo("desk")], registro_sintetico()).unwrap();
        std::fs::write(&estado, texto("curso-1", "committing")).unwrap();
        restaurar_em(host, &token).unwrap();
        assert_eq!(std::fs::read_to_string(&estado).unwrap(), texto("mesa-free", "committing"));
        std::fs::write(&estado, b"{ilegivel").unwrap();
        restaurar_em(host, &token).unwrap();
        assert_eq!(std::fs::read_to_string(&estado).unwrap(), texto("mesa-free", "prepared"), "sem estado atual, vale o backup");
    }

    #[test]
    fn diario_abre_marca_restaura_e_conclui() {
        let casca = dir_temporario("ciclo");
        let config = casca.join("config.json");
        std::fs::write(&config, b"{\"original\":true}").unwrap();
        let desk = casca.join("estado.json");
        let token = "0123456789abcdef0123456789abcdef".to_string();
        abrir_em(
            &casca,
            &token,
            &[rotulo("config"), rotulo("desk")],
            registro_sintetico(),
        )
        .unwrap();
        let journal: Value =
            serde_json::from_str(&std::fs::read_to_string(casca.join(PASTA_DIARIO).join(&token).join("journal.json")).unwrap()).unwrap();
        let config_txt = config.to_string_lossy().into_owned();
        let desk_txt = desk.to_string_lossy().into_owned();
        assert_eq!(journal["arquivos"][0]["rotulo"], "config");
        assert_eq!(journal["arquivos"][0]["caminho"], config_txt.as_str());
        assert_eq!(journal["arquivos"][0]["existed"], true);
        assert_eq!(journal["arquivos"][0]["backup"], "backups/config");
        assert_eq!(journal["arquivos"][1]["rotulo"], "desk");
        assert_eq!(journal["arquivos"][1]["caminho"], desk_txt.as_str());
        assert_eq!(journal["arquivos"][1]["existed"], false);
        assert!(journal["arquivos"][1]["backup"].is_null());
        assert_eq!(
            std::fs::read(casca.join(PASTA_DIARIO).join(&token).join("backups").join("config")).unwrap(),
            b"{\"original\":true}"
        );
        // A transação mexe nos arquivos; a restauração volta os bytes.
        std::fs::write(&config, b"{\"mudou\":true}").unwrap();
        std::fs::write(&desk, b"{\"criado\":true}").unwrap();
        marcar_em(&casca, &token, "applying").unwrap();
        restaurar_em(&casca, &token).unwrap();
        assert_eq!(std::fs::read(&config).unwrap(), b"{\"original\":true}");
        assert!(!desk.exists());
        let lista = listar_em(&casca).unwrap();
        assert_eq!(lista.as_array().unwrap().len(), 1);
        assert_eq!(lista[0]["journal"]["fase"], "applying");
        concluir_em(&casca, &token).unwrap();
        let lista = listar_em(&casca).unwrap();
        assert_eq!(lista.as_array().unwrap().len(), 0);
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn diario_recusa_token_invalido_e_fase_desconhecida() {
        let casca = dir_temporario("recusa");
        let erro = marcar_em(&casca, "../fora", "applying").unwrap_err();
        assert!(erro.contains("token"), "{erro}");
        let erro = marcar_em(&casca, "0123456789abcdef", "voando").unwrap_err();
        assert!(erro.contains("fase"), "{erro}");
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn diario_invalido_fica_preservado_e_e_listado_como_invalido() {
        let casca = dir_temporario("invalido-log");
        let token = "0123456789abcdef0123456789abcdef";
        let dir_diario = casca.join(PASTA_DIARIO).join(token);
        std::fs::create_dir_all(&dir_diario).unwrap();
        let journal = dir_diario.join("journal.json");
        std::fs::write(&journal, "{quebrado").unwrap();
        let lista = listar_em(&casca).unwrap();
        let itens = lista.as_array().unwrap();
        assert_eq!(itens.len(), 1);
        assert_eq!(itens[0]["token"], token);
        assert_eq!(itens[0]["invalido"], true);
        assert!(itens[0].get("journal").is_none());
        assert!(journal.is_file(), "o diário inválido fica preservado");
        assert!(!casca.join("desk.log").exists(), "a linha de inválido é do JS da recuperação");
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn listar_diario_valido_nao_marca_invalido_e_nao_loga() {
        let casca = dir_temporario("valido-sem-log");
        if let Ok(mut tamanho) = crate::desklog::TAMANHO_LOG.lock() {
            *tamanho = u64::MAX;
        }
        let token = "abcdef0123456789abcdef0123456789";
        let dir_diario = casca.join(PASTA_DIARIO).join(token);
        let caminho = casca.join("config.json");
        std::fs::create_dir_all(&dir_diario).unwrap();
        std::fs::write(
            dir_diario.join("journal.json"),
            serde_json::json!({
                "versao": 1, "token": token, "fase": "prepared", "registro": registro_sintetico(),
                "arquivos": [{"rotulo": "config", "caminho": caminho.to_string_lossy().into_owned(), "existed": false, "backup": null}],
            }).to_string(),
        )
        .unwrap();
        let lista = listar_em(&casca).unwrap();
        let itens = lista.as_array().unwrap();
        assert_eq!(itens.len(), 1);
        assert_eq!(itens[0]["token"], token);
        assert!(itens[0]["invalido"].is_null());
        assert_eq!(itens[0]["journal"]["fase"], "prepared");
        assert!(!casca.join("desk.log").exists(), "diário válido não grava linha");
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn listar_devolve_tokens_em_ordem_com_invalidos_marcados() {
        let casca = dir_temporario("ordem-mistos");
        let token_a = "11111111111111111111111111111111";
        let token_b = "22222222222222222222222222222222";
        let token_c = "33333333333333333333333333333333";
        let dir_a = casca.join(PASTA_DIARIO).join(token_a);
        let dir_b = casca.join(PASTA_DIARIO).join(token_b);
        let dir_c = casca.join(PASTA_DIARIO).join(token_c);
        for dir in [&dir_a, &dir_b, &dir_c] {
            std::fs::create_dir_all(dir).unwrap();
        }
        std::fs::write(dir_a.join("journal.json"), "{quebrado").unwrap();
        std::fs::write(
            dir_b.join("journal.json"),
            serde_json::json!({
                "versao": 1, "token": token_b, "fase": "applying", "registro": registro_sintetico(),
                "arquivos": [{"rotulo": "desk", "caminho": casca.join("estado.json").to_string_lossy().into_owned(), "existed": false, "backup": null}],
            }).to_string(),
        )
        .unwrap();
        std::fs::write(dir_c.join("journal.json"), serde_json::json!({"versao": 1, "token": token_c}).to_string()).unwrap();
        let lista = listar_em(&casca).unwrap();
        let itens = lista.as_array().unwrap();
        assert_eq!(itens.len(), 3);
        assert_eq!(itens[0]["token"], token_a);
        assert_eq!(itens[0]["invalido"], true);
        assert_eq!(itens[1]["token"], token_b);
        assert_eq!(itens[1]["journal"]["fase"], "applying");
        assert_eq!(itens[2]["token"], token_c);
        assert_eq!(itens[2]["invalido"], true);
        assert!(dir_a.join("journal.json").is_file() && dir_c.join("journal.json").is_file());
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn falha_no_rename_do_journal_preserva_destino_e_limpa_temporario() {
        let dir = dir_temporario("journal-falha");
        std::fs::create_dir(dir.join("journal.json")).unwrap();
        let erro = gravar_journal(
            &dir,
            &serde_json::json!({"arquivos": [{"rotulo": "config"}]}),
            "teste",
        )
        .unwrap_err();
        assert!(dir.join("journal.json").is_dir(), "destino preservado");
        assert!(erro.contains("recebido") && erro.contains("esperado"), "{erro}");
        let sobras: Vec<String> = std::fs::read_dir(&dir)
            .unwrap()
            .flatten()
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .filter(|nome| nome.contains(".tmp"))
            .collect();
        assert!(sobras.is_empty(), "temporários sobrando: {sobras:?}");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn abrir_recusa_rotulo_fora_do_conjunto_repetido_vazio_ou_com_nul_sem_tocar_disco() {
        let casca = tempfile::tempdir().unwrap();
        let host = casca.path();
        for rotulos in [
            vec!["descritor"],
            vec!["../desk"],
            vec!["desk/../config"],
            vec![""],
            vec!["DESK"],
            vec!["desk\0"],
            vec!["desk", "desk"],
            vec!["desk", "config", "descritor"],
        ] {
            let arquivos: Vec<RotuloDiario> = rotulos.iter().map(|r| rotulo(r)).collect();
            let erro = abrir_em(host, "0123456789abcdef", &arquivos, registro_sintetico()).unwrap_err();
            assert!(erro.contains("rotulo"), "rótulos {rotulos:?}: {erro}");
            assert!(!host.join(PASTA_DIARIO).exists(), "rótulos {rotulos:?} não podem criar a raiz de diários");
        }
        let erro = abrir_em(host, "0123456789abcdef", &[], registro_sintetico()).unwrap_err();
        assert!(erro.contains("arquivos"), "{erro}");
        std::fs::create_dir_all(host.join("fora")).unwrap();
        let erro = abrir_em(
            host,
            "../fora",
            &[rotulo("desk")],
            registro_sintetico(),
        )
        .unwrap_err();
        assert!(erro.contains("token"), "{erro}");
        assert_eq!(std::fs::read_dir(host.join("fora")).unwrap().count(), 0);
        assert!(!host.join(PASTA_DIARIO).exists());
        let erro = abrir_em(Path::new("relativo"), "0123456789abcdef", &[rotulo("desk")], registro_sintetico()).unwrap_err();
        assert!(erro.contains("caminho da casca"), "{erro}");
        let erro = abrir_em(Path::new(""), "0123456789abcdef", &[rotulo("desk")], registro_sintetico()).unwrap_err();
        assert!(erro.contains("caminho da casca"), "{erro}");
    }

    #[test]
    fn abrir_ignora_caminho_extra_do_renderer_e_usa_o_derivado_do_host() {
        let casca = tempfile::tempdir().unwrap();
        let host = casca.path();
        let fora = casca.path().parent().unwrap().join(format!("summa-fora-{}", std::process::id()));
        std::fs::create_dir_all(&fora).unwrap();
        let fora_arquivo = fora.join("estado.json");
        std::fs::write(&fora_arquivo, b"nao pode ser lido").unwrap();
        let host_estado = host.join("estado.json");
        std::fs::write(&host_estado, b"estado do host").unwrap();
        let extra: RotuloDiario = serde_json::from_value(
            serde_json::json!({"rotulo": "desk", "caminho": fora_arquivo.to_string_lossy().into_owned()}),
        )
        .unwrap();
        assert_eq!(extra.rotulo, "desk");
        let token = "0123456789abcdef";
        abrir_em(host, token, &[extra], registro_sintetico()).unwrap();
        let journal: Value = serde_json::from_str(
            &std::fs::read_to_string(host.join(PASTA_DIARIO).join(token).join("journal.json")).unwrap(),
        )
        .unwrap();
        let host_estado_txt = host_estado.to_string_lossy().into_owned();
        assert_eq!(journal["arquivos"][0]["caminho"], host_estado_txt.as_str());
        assert_eq!(
            std::fs::read(host.join(PASTA_DIARIO).join(token).join("backups").join("desk")).unwrap(),
            b"estado do host"
        );
        assert_eq!(std::fs::read(&fora_arquivo).unwrap(), b"nao pode ser lido");
        std::fs::remove_dir_all(&fora).ok();
    }

    #[test]
    fn journal_forjado_fica_invalido_e_restaurar_recusa_sem_tocar_fora() {
        let token = "0123456789abcdef0123456789abcdef";
        let casca = tempfile::tempdir().unwrap();
        let host = casca.path();
        let host_estado = host.join("estado.json");
        let host_config = host.join("config.json");
        let fora = host.parent().unwrap().join(format!("summa-diario-fora-{}", std::process::id()));
        std::fs::create_dir_all(&fora).unwrap();
        let fora_estado = fora.join("estado.json");
        let fora_config = fora.join("config.json");
        let bom_estado = host_estado.to_string_lossy().into_owned();
        let bom_config = host_config.to_string_lossy().into_owned();
        let mau_estado = fora_estado.to_string_lossy().into_owned();
        let traversal_estado = format!("{}/../{}/estado.json", host.display(), fora.file_name().unwrap().to_string_lossy());
        let casos: Vec<(&str, Value)> = vec![
            ("backup traversal", serde_json::json!([{
                "rotulo": "desk", "caminho": bom_estado.as_str(), "existed": true, "backup": "../../x",
            }])),
            ("backup de outro rotulo", serde_json::json!([{
                "rotulo": "desk", "caminho": bom_estado.as_str(), "existed": true, "backup": "backups/config",
            }])),
            ("backup absoluto", serde_json::json!([{
                "rotulo": "desk", "caminho": bom_estado.as_str(), "existed": true, "backup": mau_estado.as_str(),
            }])),
            ("caminho fora do host", serde_json::json!([{
                "rotulo": "desk", "caminho": mau_estado.as_str(), "existed": false, "backup": null,
            }])),
            ("caminho com traversal", serde_json::json!([{
                "rotulo": "desk", "caminho": traversal_estado.as_str(), "existed": false, "backup": null,
            }])),
            ("rotulo desconhecido", serde_json::json!([{
                "rotulo": "descritor", "caminho": bom_config.as_str(), "existed": false, "backup": null,
            }])),
            ("rotulo com traversal", serde_json::json!([{
                "rotulo": "../desk", "caminho": bom_estado.as_str(), "existed": false, "backup": null,
            }])),
            ("rotulo vazio", serde_json::json!([{
                "rotulo": "", "caminho": bom_estado.as_str(), "existed": false, "backup": null,
            }])),
            ("rotulo com NUL", serde_json::json!([{
                "rotulo": "desk\u{0000}", "caminho": bom_estado.as_str(), "existed": false, "backup": null,
            }])),
            ("caminho com NUL", serde_json::json!([{
                "rotulo": "desk", "caminho": format!("{bom_estado}\u{0000}"), "existed": false, "backup": null,
            }])),
            ("backup com NUL", serde_json::json!([{
                "rotulo": "desk", "caminho": bom_estado.as_str(), "existed": true, "backup": format!("backups/desk\u{0000}"),
            }])),
            ("rotulo repetido", serde_json::json!([
                {"rotulo": "desk", "caminho": bom_estado.as_str(), "existed": false, "backup": null},
                {"rotulo": "desk", "caminho": bom_estado.as_str(), "existed": false, "backup": null},
            ])),
            ("existed true sem backup", serde_json::json!([{
                "rotulo": "desk", "caminho": bom_estado.as_str(), "existed": true, "backup": null,
            }])),
            ("existed false com backup", serde_json::json!([{
                "rotulo": "desk", "caminho": bom_estado.as_str(), "existed": false, "backup": "backups/desk",
            }])),
            ("existed não booleano", serde_json::json!([{
                "rotulo": "desk", "caminho": bom_estado.as_str(), "existed": "true", "backup": "backups/desk",
            }])),
            ("arquivo com backup ausente", serde_json::json!([{
                "rotulo": "desk", "caminho": bom_estado.as_str(), "existed": true,
            }])),
        ];
        for (nome, arquivos) in casos {
            let _ = std::fs::remove_dir_all(host.join(PASTA_DIARIO));
            std::fs::write(&host_estado, b"estado atual").unwrap();
            std::fs::write(&host_config, b"config atual").unwrap();
            std::fs::write(&fora_estado, b"fora estado").unwrap();
            std::fs::write(&fora_config, b"fora config").unwrap();
            let dir = host.join(PASTA_DIARIO).join(token);
            escrever_journal(&dir, &journal_forjado(token, arquivos));
            let lista = listar_em(host).unwrap();
            assert_eq!(lista[0]["invalido"], true, "{nome}: listar deveria marcar inválido");
            assert!(dir.join("journal.json").is_file(), "{nome}: diário inválido fica preservado");
            let erro = restaurar_em(host, token).unwrap_err();
            assert!(!erro.is_empty(), "{nome}");
            assert_eq!(std::fs::read(&host_estado).unwrap(), b"estado atual", "{nome}: estado do host intacto");
            assert_eq!(std::fs::read(&host_config).unwrap(), b"config atual", "{nome}: config do host intacta");
            assert_eq!(std::fs::read(&fora_estado).unwrap(), b"fora estado", "{nome}: nada fora do host foi tocado");
            assert_eq!(std::fs::read(&fora_config).unwrap(), b"fora config", "{nome}: nada fora do host foi tocado");
        }
        std::fs::remove_dir_all(&fora).ok();
    }

    #[test]
    fn listar_ignora_planos_e_concluir_remove_so_o_plano_do_token() {
        let casca = tempfile::tempdir().unwrap();
        let host = casca.path();
        let token = "0123456789abcdef";
        let outro = "fedcba9876543210";
        abrir_em(host, token, &[rotulo("config")], registro_sintetico()).unwrap();
        abrir_em(host, outro, &[rotulo("desk")], registro_sintetico()).unwrap();
        let planos = host.join(PASTA_DIARIO).join(PASTA_PLANOS);
        std::fs::create_dir_all(&planos).unwrap();
        let plano_token = planos.join(format!("{token}.json"));
        let plano_outro = planos.join(format!("{outro}.json"));
        std::fs::write(&plano_token, b"{\"token\":\"x\"}").unwrap();
        std::fs::write(&plano_outro, b"{\"token\":\"y\"}").unwrap();
        let lista = listar_em(host).unwrap();
        let itens = lista.as_array().unwrap();
        assert_eq!(itens.len(), 2, "planos/ não é diário e não entra na listagem");
        assert!(itens.iter().all(|item| item.get("invalido").is_none()));
        concluir_em(host, token).unwrap();
        assert!(!host.join(PASTA_DIARIO).join(token).exists());
        assert!(!plano_token.exists(), "plano host do token sai no concluir");
        assert!(plano_outro.is_file(), "plano de outro token fica");
        assert!(host.join(PASTA_DIARIO).join(outro).is_dir());
        let erro = concluir_em(host, "aaaaaaaaaaaaaaaa").unwrap_err();
        assert!(erro.contains("token") || erro.contains("journal"), "{erro}");
    }

    #[test]
    fn restaurar_recusa_backup_e_destino_acima_do_teto_e_backup_ausente() {
        let token = "0123456789abcdef";
        let casca = tempfile::tempdir().unwrap();
        let host = casca.path();
        let estado = host.join("estado.json");
        std::fs::write(&estado, b"estado atual").unwrap();
        abrir_em(host, token, &[rotulo("desk")], registro_sintetico()).unwrap();
        let dir = host.join(PASTA_DIARIO).join(token);
        // Backup esparso acima do teto: restaurar recusa sem gravar no host.
        let backup = dir.join("backups").join("desk");
        let arquivo = std::fs::OpenOptions::new().write(true).open(&backup).unwrap();
        arquivo.set_len((MAX_BACKUP_BYTES as u64) + 1).unwrap();
        drop(arquivo);
        std::fs::write(&estado, b"estado atual").unwrap();
        let erro = restaurar_em(host, token).unwrap_err();
        assert!(erro.contains("teto") || erro.contains("bytes"), "{erro}");
        assert_eq!(std::fs::read(&estado).unwrap(), b"estado atual");
        // Backup ausente: recusa sem apagar nem criar o host.
        std::fs::remove_file(&backup).unwrap();
        let erro = restaurar_em(host, token).unwrap_err();
        assert!(erro.contains("backup ausente"), "{erro}");
        assert_eq!(std::fs::read(&estado).unwrap(), b"estado atual");
        // Arquivo do host acima do teto não entra em backup.
        let token2 = "1111111111111111";
        let _ = std::fs::OpenOptions::new()
            .create(true)
            .write(true)
            .open(&estado)
            .unwrap()
            .set_len((MAX_BACKUP_BYTES as u64) + 1);
        let erro = abrir_em(host, token2, &[rotulo("desk")], registro_sintetico()).unwrap_err();
        assert!(erro.contains("bytes"), "{erro}");
        assert!(!host.join(PASTA_DIARIO).join(token2).exists(), "palco do diário limpo na recusa");
        assert_eq!(std::fs::metadata(&estado).unwrap().len(), (MAX_BACKUP_BYTES as u64) + 1);
    }

    #[test]
    fn listar_recusa_raiz_symlink_ou_nao_pasta_e_nao_le_fora() {
        let casca = tempfile::tempdir().unwrap();
        let host = casca.path();
        let fora = host.parent().unwrap().join(format!("summa-raiz-fora-{}", std::process::id()));
        std::fs::create_dir_all(&fora).unwrap();
        let raiz = host.join(PASTA_DIARIO);
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(&fora, &raiz).unwrap();
            let resultado = listar_em(host);
            assert!(resultado.is_err(), "raiz symlink não é varrida");
            std::fs::remove_file(&raiz).unwrap();
        }
        std::fs::write(&raiz, b"nao e pasta").unwrap();
        let resultado = listar_em(host);
        assert!(resultado.is_err(), "raiz que não é pasta comum recusa");
        std::fs::remove_dir_all(&fora).ok();
    }

    #[cfg(unix)]
    #[test]
    fn abrir_recusa_symlink_no_arquivo_do_host() {
        use std::os::unix::fs::symlink;
        let casca = tempfile::tempdir().unwrap();
        let host = casca.path();
        let fora = host.parent().unwrap().join(format!("summa-link-fora-{}", std::process::id()));
        std::fs::create_dir_all(&fora).unwrap();
        let alvo = fora.join("config.json");
        std::fs::write(&alvo, b"fora").unwrap();
        symlink(&alvo, host.join("config.json")).unwrap();
        let token = "0123456789abcdef";
        let erro = abrir_em(host, token, &[rotulo("config")], registro_sintetico()).unwrap_err();
        assert!(erro.contains("arquivo comum ou ausente"), "{erro}");
        assert!(!host.join(PASTA_DIARIO).join(token).exists(), "diário parcial limpo");
        assert_eq!(std::fs::read(&alvo).unwrap(), b"fora");
        std::fs::remove_dir_all(&fora).ok();
    }

    #[cfg(unix)]
    #[test]
    fn restaurar_recusa_symlink_no_backup_no_destino_e_no_journal() {
        use std::os::unix::fs::symlink;
        let casca = tempfile::tempdir().unwrap();
        let host = casca.path();
        let fora = host.parent().unwrap().join(format!("summa-restaura-fora-{}", std::process::id()));
        std::fs::create_dir_all(&fora).unwrap();
        let fora_config = fora.join("config.json");
        std::fs::write(&fora_config, b"conteudo de fora").unwrap();

        // Backup virando symlink para fora: restaurar recusa e não copia bytes de fora.
        let token = "0123456789abcdef";
        let host_config = host.join("config.json");
        std::fs::write(&host_config, b"config atual").unwrap();
        abrir_em(host, token, &[rotulo("config")], registro_sintetico()).unwrap();
        let dir = host.join(PASTA_DIARIO).join(token);
        let backup = dir.join("backups").join("config");
        std::fs::remove_file(&backup).unwrap();
        symlink(&fora_config, &backup).unwrap();
        let erro = restaurar_em(host, token).unwrap_err();
        assert!(erro.contains("backup ausente"), "{erro}");
        assert_eq!(std::fs::read(&host_config).unwrap(), b"config atual");
        assert_eq!(std::fs::read(&fora_config).unwrap(), b"conteudo de fora");

        // Destino do host virando symlink para fora: restaurar recusa sem seguir.
        let token2 = "1111111111111111";
        std::fs::remove_dir_all(&dir).unwrap();
        abrir_em(host, token2, &[rotulo("config")], registro_sintetico()).unwrap();
        std::fs::remove_file(&host_config).unwrap();
        symlink(&fora_config, &host_config).unwrap();
        let erro = restaurar_em(host, token2).unwrap_err();
        assert!(erro.contains("link simbólico"), "{erro}");
        assert_eq!(std::fs::read(&fora_config).unwrap(), b"conteudo de fora");

        // Journal virando symlink para fora: listar marca inválido e restaurar recusa.
        let token3 = "2222222222222222";
        let dir3 = host.join(PASTA_DIARIO).join(token3);
        std::fs::create_dir_all(dir3.join("backups")).unwrap();
        let journal_fora = fora.join("journal.json");
        std::fs::write(
            &journal_fora,
            journal_forjado(token3, serde_json::json!([{
                "rotulo": "config", "caminho": fora_config.to_string_lossy().into_owned(), "existed": true, "backup": "backups/config",
            }]))
            .to_string(),
        )
        .unwrap();
        symlink(&journal_fora, dir3.join("journal.json")).unwrap();
        let lista = listar_em(host).unwrap();
        let item = lista
            .as_array()
            .unwrap()
            .iter()
            .find(|i| i["token"].as_str() == Some(token3))
            .unwrap();
        assert_eq!(item["invalido"], true);
        assert!(restaurar_em(host, token3).is_err());
        assert_eq!(std::fs::read(&fora_config).unwrap(), b"conteudo de fora");

        // Pasta backups virando symlink: restaurar recusa sem ler fora.
        let token4 = "3333333333333333";
        std::fs::remove_file(&host_config).unwrap();
        std::fs::write(&host_config, b"config atual 4").unwrap();
        abrir_em(host, token4, &[rotulo("config")], registro_sintetico()).unwrap();
        let dir4 = host.join(PASTA_DIARIO).join(token4);
        std::fs::remove_dir_all(dir4.join("backups")).unwrap();
        symlink(&fora, dir4.join("backups")).unwrap();
        let erro = restaurar_em(host, token4).unwrap_err();
        assert!(erro.contains("backup ausente"), "{erro}");
        assert_eq!(std::fs::read(&host_config).unwrap(), b"config atual 4");
        std::fs::remove_dir_all(&fora).ok();
    }

    #[cfg(unix)]
    #[test]
    fn restaurar_existed_false_recusa_nao_arquivo_comum() {
        let casca = tempfile::tempdir().unwrap();
        let host = casca.path();
        let token = "4444444444444444";
        abrir_em(host, token, &[rotulo("desk")], registro_sintetico()).unwrap();
        let alvo = host.join("estado.json");
        let listener = std::os::unix::net::UnixListener::bind(&alvo).unwrap();
        let erro = restaurar_em(host, token).unwrap_err();
        assert!(erro.contains("não é arquivo comum"), "{erro}");
        assert!(
            alvo.symlink_metadata().is_ok(),
            "socket do host não pode ser removido por existed=false"
        );
        drop(listener);
    }

    #[test]
    fn ler_journal_aceita_caminho_equivalente_ao_derivado_normalizado() {
        let casca = tempfile::tempdir().unwrap();
        let host = casca.path();
        let token = "0123456789abcdef";
        let dir = host.join(PASTA_DIARIO).join(token);
        let normalizado = host.join("subpasta").join("..").join("config.json");
        escrever_journal(
            &dir,
            &journal_forjado(token, serde_json::json!([{
                "rotulo": "config",
                "caminho": normalizado.to_string_lossy().into_owned(),
                "existed": false,
                "backup": null,
            }])),
        );
        let lista = listar_em(host).unwrap();
        assert!(lista[0]["invalido"].is_null());
        assert_eq!(lista[0]["journal"]["fase"], "prepared");
        marcar_em(host, token, "applying").unwrap();
        let lista = listar_em(host).unwrap();
        assert_eq!(lista[0]["journal"]["fase"], "applying");
    }
}
