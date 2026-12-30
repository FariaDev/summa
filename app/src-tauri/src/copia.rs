// B.11 R3: núcleo confinado do backup — guardas de caminho, realpath
// tolerante, I/O atômico com teto, negativa dura, manifesto, listagem,
// verificação e poda. Espelha backup-files/snapshot fiéis; textos pt-BR do
// locale. Escrita só com caminho absoluto; o runtime é sempre a dir isolada
// da casca (conferido contra `dir_casca`), sem afrouxar listas existentes.


use serde_json::{json, Value};
use std::collections::HashSet;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

pub const SNAPSHOTS_DIR: &str = "snapshots";
/// Subpasta do destino onde a nova guarda as versões e o status dela. A 1.5.3
/// usa o mesmo destino, conta e apaga tudo que estiver em `<destino>/snapshots`
/// e não olha mais nada: dividir a pasta fazia a poda de uma levar as da outra.
pub const PASTA_DA_NOVA: &str = "Summa Nativo";
const PREFIXO_DA_153: &str = "snapshots/";
pub const MANIFEST_NAME: &str = "manifest.json";
pub const EXCLUDED_NAME: &str = "excluded.json";
pub const FORMATO_VERSAO: u64 = 1;

pub fn eh_id_versao(id: &str) -> bool {
    // snap-YYYYMMDDTHHMMSSmmmZ-xxxxxx (backup-files SNAPSHOT_ID_RE fiel)
    let b = id.as_bytes();
    if b.len() != 31 || !id.starts_with("snap-") || b[13] != b'T' || b[23] != b'Z' || b[24] != b'-' {
        return false;
    }
    let digitos = |ini: usize, fim: usize| id[ini..fim].bytes().all(|c| c.is_ascii_digit());
    digitos(5, 13)
        && digitos(14, 20)
        && digitos(20, 23)
        && id[25..31]
            .bytes()
            .all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
}

pub fn eh_id_plano(id: &str) -> bool {
    // plan-<digitos>-<6 hex> (backup-relocate assertPlanId fiel)
    let Some(resto) = id.strip_prefix("plan-") else {
        return false;
    };
    let Some((num, sal)) = resto.rsplit_once('-') else {
        return false;
    };
    !num.is_empty()
        && num.bytes().all(|c| c.is_ascii_digit())
        && sal.len() == 6
        && sal.bytes().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
}

pub fn caminho_absoluto_texto(valor: &str, rotulo: &str) -> Result<PathBuf, String> {
    let caminho = PathBuf::from(valor);
    if !caminho.is_absolute() {
        return Err(format!(
            "{rotulo} inválido: recebido string \"{}\"; esperado caminho absoluto.",
            valor.chars().take(60).collect::<String>()
        ));
    }
    Ok(caminho)
}

/// Realpath tolerante a caminho que ainda não existe (backup-files fiel).
pub fn realpath_tolerante(alvo: &Path) -> PathBuf {
    let mut atual: PathBuf = alvo.to_path_buf();
    let mut cauda: Vec<std::ffi::OsString> = Vec::new();
    loop {
        match crate::caminho::canonico(&atual) {
            Ok(real) => {
                let mut saida = real;
                for parte in cauda {
                    saida.push(parte);
                }
                return saida;
            }
            Err(_) => {
                let Some(nome) = atual.file_name().map(|n| n.to_os_string()) else {
                    return alvo.to_path_buf();
                };
                cauda.insert(0, nome);
                let Some(pai) = atual.parent() else {
                    return alvo.to_path_buf();
                };
                if pai == atual {
                    return alvo.to_path_buf();
                }
                atual = pai.to_path_buf();
            }
        }
    }
}

pub fn relacao_caminho(a: &Path, b: &Path) -> bool {
    let esquerda = realpath_tolerante(a);
    let direita = realpath_tolerante(b);
    esquerda == direita || esquerda.starts_with(&direita) || direita.starts_with(&esquerda)
}

pub const TEXTO_DESTINO_RUNTIME: &str =
    "O destino do backup não pode ser o próprio runtime, uma pasta dentro dele nem uma pasta que o contenha.";

pub fn assert_destino_fora_runtime(runtime: &Path, raiz: &Path) -> Result<(), String> {
    if relacao_caminho(runtime, raiz) {
        return Err(TEXTO_DESTINO_RUNTIME.to_string());
    }
    Ok(())
}

pub fn assert_runtime_eh_casca(runtime: &Path) -> Result<PathBuf, String> {
    let esperado = crate::dir_casca();
    let real_runtime = realpath_tolerante(runtime);
    let real_esperado = realpath_tolerante(Path::new(&esperado));
    if real_runtime != real_esperado {
        return Err(format!(
            "runtime do backup inválido: recebido string \"{}\"; esperado a pasta isolada da casca.",
            runtime.display()
        ));
    }
    Ok(real_runtime)
}

/// Uma operação de backup por vez: criar, podar, conferir, preparar, aplicar e
/// recuperar mexem nas versões guardadas ou no runtime que a cópia percorre. A
/// thread principal serializava isso enquanto os comandos eram síncronos.
static TRAVA_BACKUP: std::sync::Mutex<()> = std::sync::Mutex::new(());

pub(crate) fn trava_backup() -> std::sync::MutexGuard<'static, ()> {
    TRAVA_BACKUP.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

/// Roda o trabalho de disco fora da thread principal, que é a da janela.
pub(crate) async fn fora_da_principal<T: Send + 'static>(
    trabalho: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(trabalho)
        .await
        .map_err(|e| e.to_string())?
}

fn pasta_da_nova(destino: &Path) -> PathBuf {
    destino.join(PASTA_DA_NOVA)
}

/// Onde a nova cria e poda: só as versões dela.
pub fn snapshots_root(destino: &Path) -> PathBuf {
    pasta_da_nova(destino).join(SNAPSHOTS_DIR)
}

/// Pasta de uma versão listada. O id puro é da nova; `snapshots/<id>` é da
/// pasta da 1.5.3, onde também estão as das compilações de teste da nova. O
/// mesmo id pode existir nas duas, então a referência carrega a pasta.
pub fn dir_versao(destino: &Path, referencia: &str) -> Result<PathBuf, String> {
    let (raiz, id) = match referencia.strip_prefix(PREFIXO_DA_153) {
        Some(id) => (destino.join(SNAPSHOTS_DIR), id),
        None => (snapshots_root(destino), referencia),
    };
    if !eh_id_versao(id) {
        return Err(format!("versão inválida: {referencia}"));
    }
    Ok(raiz.join(id))
}

/// A 1.5.3 grava a versão do Node em `host.node`; a nova grava vazio.
pub fn manifesto_da_153(manifesto: &Value) -> bool {
    manifesto
        .get("host")
        .and_then(|h| h.get("node"))
        .and_then(Value::as_str)
        .is_some_and(|n| !n.is_empty())
}

// --- I/O tolerante/atômico confinado ---

pub fn ler_bytes_limitado(caminho: &Path, maximo: u64) -> Option<Vec<u8>> {
    /* Metadata, abertura e leitura dentro da costura de retry: o
       transitório do Windows na troca atômica (arquivo recém-renomeado
       pelo `gravar_atomico`) repete aqui em vez de virar `None` — que
       quem chama (ledger, manifesto) fundiria num default regravado. */
    let leitura = || -> Result<Option<Vec<u8>>, std::io::Error> {
        let meta = fs::metadata(caminho)?;
        if !meta.is_file() || meta.len() > maximo {
            return Ok(None);
        }
        let mut arquivo = fs::File::open(caminho)?;
        let mut dados = Vec::with_capacity(meta.len() as usize);
        arquivo.read_to_end(&mut dados)?;
        if dados.len() as u64 > maximo {
            return Ok(None);
        }
        Ok(Some(dados))
    };
    crate::config::ler_com_retry_costura(
        cfg!(target_os = "windows"),
        &leitura,
        &|d| std::thread::sleep(d),
    )
    .ok()?
}

pub fn ler_json_tolerante(caminho: &Path, maximo: u64) -> Option<Value> {
    let dados = ler_bytes_limitado(caminho, maximo)?;
    let texto = String::from_utf8(dados).ok()?;
    serde_json::from_str(&texto).ok()
}

/// Escrita atômica fiel (json-file `atomicWrite`): cria o pai, escreve em
/// temporário irmão e renomeia. Teto de bytes obrigatório.
pub fn gravar_atomico(caminho: &Path, texto: &str, maximo: usize) -> Result<u64, String> {
    if texto.len() > maximo {
        return Err(format!(
            "texto grande demais para {} ({} bytes; teto {maximo})",
            caminho.display(),
            texto.len()
        ));
    }
    crate::config::gravar_atomico(caminho, texto.as_bytes())
        .map_err(|e| format!("não foi possível gravar {}: {e}", caminho.display()))?;
    Ok(texto.len() as u64)
}

pub fn ler_manifesto(dir_versao: &Path) -> Option<Value> {
    let manifesto = ler_json_tolerante(&dir_versao.join(MANIFEST_NAME), 64 * 1024 * 1024)?;
    if manifesto.get("format").and_then(Value::as_u64) != Some(FORMATO_VERSAO) {
        return None;
    }
    if !manifesto.get("entries").is_some_and(Value::is_array) {
        return None;
    }
    Some(manifesto)
}

pub fn texto_iso(millis: u64) -> String {
    texto_iso_de_millis(millis)
}

fn texto_iso_de_millis(millis: u64) -> String {
    // Sem crate de datas: converte epoch+millis para ISO-8601 UTC à mão.
    let segundos = (millis / 1000) as i64;
    let ms = millis % 1000;
    let dias = segundos.div_euclid(86400);
    let resto = segundos.rem_euclid(86400);
    let (ano, mes, dia) = data_de_dias(dias);
    format!(
        "{ano:04}-{mes:02}-{dia:02}T{:02}:{:02}:{:02}.{ms:03}Z",
        resto / 3600,
        (resto % 3600) / 60,
        resto % 60
    )
}

fn data_de_dias(dias_epoch: i64) -> (i64, u32, u32) {
    // Algoritmo civil a partir dos dias (Howard Hinnant), época 1970-01-01.
    let z = dias_epoch + 719_468;
    let era = z.div_euclid(146097);
    let doe = z.rem_euclid(146097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let ano = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let dia = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let mes = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (if mes <= 2 { ano + 1 } else { ano }, mes, dia)
}

// --- negativa dura (backup-files.cjs fiel; mesma regra nos dois lados) ---

const DENY_NAMES: &[&str] = &[
    "auth.json", "auth.json.bak", "opencode-key.bin", "ggb-bridge.json", "credentials", "credentials.json",
    "credential.json", "token", "token.json", "tokens.json", "secret", "secrets.json", "keychain", "session-env",
    "shell-snapshots", "file-history", "mcp-cache.json", "mcp-npx-cache.json", "models-store.json", "search-keys.json",
    "update.json", "update.lock", "settings.local.json", "cache", "installed-app.json", ".ds_store", "thumbs.db",
    "desktop.ini", "node_modules", ".git", ".cache",
];
const DENY_SUFFIX: &[&str] = &[
    ".log", ".pem", ".key", ".crt", ".p12", ".pfx", ".tmp", ".part", ".swp", ".lock",
];
const DENY_PREFIX: &[&str] = &[".review-draft-", ".mesa-free-staging-", ".tmp-"];

pub fn deny_is_dir_name(lower: &str) -> bool {
    matches!(
        lower,
        "node_modules" | ".git" | "cache" | "caches" | "session-env" | "shell-snapshots" | "file-history"
            | ".cache" | "tmp" | "temp" | ".trash" | "crashpad" | "logs"
    )
}

fn deny_reason(nome: &str, rel: &str, kind: &str) -> Option<String> {
    let lower = nome.to_lowercase();
    if deny_is_dir_name(&lower) {
        return Some("caminho de trabalho/cache".to_string());
    }
    if DENY_NAMES.contains(&lower.as_str()) {
        return Some("nome de credencial/cache".to_string());
    }
    for sufixo in DENY_SUFFIX {
        if lower.ends_with(sufixo) {
            return Some(format!("extensão proibida ({sufixo})"));
        }
    }
    if rotacionado_log(&lower) {
        return Some("log rotacionado".to_string());
    }
    for prefixo in DENY_PREFIX {
        if lower.starts_with(prefixo) {
            return Some("arquivo temporário".to_string());
        }
    }
    if kind == "live" {
        match rel.split('/').next() {
            Some("electron") => return Some("cache do Electron".to_string()),
            Some("claude-workspaces") => {
                return Some("workspace efêmero do Claude (recriado a cada conversa)".to_string())
            }
            Some("opencode") => return Some("cópia do OpenCode da Mesa (o instalador refaz)".to_string()),
            _ => {}
        }
    }
    None
}

fn rotacionado_log(lower: &str) -> bool {
    // /\.log\.\d+$/ fiel
    let Some(pos) = lower.rfind(".log.") else {
        return false;
    };
    let depois = &lower[pos + 5..];
    !depois.is_empty() && depois.bytes().all(|b| b.is_ascii_digit())
}

pub fn runtime_exclusion(rel: &str, kind: &str) -> Option<String> {
    let Some(norm) = crate::zipmin::safe_rel_path(rel) else {
        return Some("caminho inválido".to_string());
    };
    let partes: Vec<&str> = norm.split('/').collect();
    if kind == "live" && partes.len() > 1 && matches!(partes[0], "electron" | "claude-workspaces" | "opencode") {
        return Some(match partes[0] {
            "electron" => "cache do Electron".to_string(),
            "opencode" => "cópia do OpenCode da Mesa".to_string(),
            _ => "workspace efêmero do Claude".to_string(),
        });
    }
    for parte in &partes {
        if kind == "live" && *parte == ".backup" {
            return Some("estado interno do backup (staging/diário)".to_string());
        }
        if deny_is_dir_name(&parte.to_lowercase()) {
            return Some(format!("diretório excluído ({parte})"));
        }
    }
    for (i, parte) in partes.iter().enumerate() {
        if let Some(motivo) = deny_reason(parte, &norm, kind) {
            let _ = i;
            return Some(motivo);
        }
    }
    None
}

pub fn eh_binario_rel(rel: &str) -> bool {
    let lower = rel.rsplit('.').next().unwrap_or("").to_lowercase();
    matches!(
        lower.as_str(),
        "pdf" | "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp" | "tif" | "tiff" | "svg" | "svgz" | "zip"
            | "xopp" | "mp3" | "mp4" | "wav" | "m4a" | "ogg" | "epub" | "doc" | "docx" | "ppt" | "pptx" | "xls"
            | "xlsx"
    )
}

// --- listagem, verificação, poda (backup-snapshot fiel) ---

/// As versões das duas pastas, da mais nova para a mais antiga.
pub fn listar_versoes(destino: &Path) -> Vec<Value> {
    let mut saida = listar_pasta(&snapshots_root(destino), "");
    saida.extend(listar_pasta(&destino.join(SNAPSHOTS_DIR), PREFIXO_DA_153));
    ordenar_da_mais_nova(&mut saida);
    saida
}

fn ordenar_da_mais_nova(versoes: &mut [Value]) {
    let id = |v: &Value| {
        let referencia = v.get("snapshotId").and_then(Value::as_str).unwrap_or("");
        referencia.trim_start_matches(PREFIXO_DA_153).to_string()
    };
    versoes.sort_by_key(|v| std::cmp::Reverse(id(v)));
}

fn listar_pasta(raiz_versoes: &Path, prefixo: &str) -> Vec<Value> {
    if !raiz_versoes.is_dir() {
        return Vec::new();
    }
    let mut saida: Vec<Value> = Vec::new();
    let Ok(leituras) = fs::read_dir(raiz_versoes) else {
        return Vec::new();
    };
    for entrada in leituras.flatten() {
        let nome = entrada.file_name().to_string_lossy().into_owned();
        if !eh_id_versao(&nome) {
            continue;
        }
        let dir = entrada.path();
        let Ok(meta) = fs::metadata(&dir) else { continue };
        if !meta.is_dir() {
            continue;
        }
        let manifesto = ler_manifesto(&dir);
        let criado = manifesto
            .as_ref()
            .and_then(|m| m.get("created").and_then(Value::as_str).map(str::to_string))
            .unwrap_or_else(|| {
                let millis = meta
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                    .map(|d| d.as_millis() as u64)
                    .unwrap_or(0);
                texto_iso_de_millis(millis)
            });
        let contagens = manifesto.as_ref().and_then(|m| m.get("counts"));
        let politica = manifesto.as_ref().and_then(|m| m.get("policy"));
        let na_pasta_da_153 = !prefixo.is_empty();
        let da_153 = na_pasta_da_153 && manifesto.as_ref().is_some_and(manifesto_da_153);
        let versao_do_app = manifesto
            .as_ref()
            .filter(|_| da_153)
            .and_then(|m| m.get("deskVersion").and_then(Value::as_str));
        saida.push(json!({
            "snapshotId": format!("{prefixo}{nome}"),
            "daNova": !na_pasta_da_153 || (manifesto.is_some() && !da_153),
            "appVersion": versao_do_app.unwrap_or(""),
            "path": dir.to_string_lossy(),
            "created": criado,
            "reason": manifesto.as_ref().and_then(|m| m.get("reason").and_then(Value::as_str)).unwrap_or("desconhecido"),
            "label": manifesto.as_ref().and_then(|m| m.get("label").and_then(Value::as_str)).unwrap_or(""),
            "valid": manifesto.is_some(),
            "entries": contagens.and_then(|c| c.get("entries").and_then(Value::as_u64)).unwrap_or(0),
            "bytes": contagens.and_then(|c| c.get("bytes").and_then(Value::as_u64)).unwrap_or(0),
            "excluded": contagens.and_then(|c| c.get("excluded").and_then(Value::as_u64)).unwrap_or(0),
            "binaries": politica.and_then(|p| p.get("binaries").and_then(Value::as_str)).unwrap_or(""),
        }));
    }
    saida
}

pub struct RelatorioVerificacao {
    pub okay: bool,
    pub erros: Vec<String>,
    pub faltando: Vec<String>,
    pub divergente: Vec<Value>,
    pub extras: Vec<String>,
    pub conferidos: u64,
    pub bytes: u64,
}

/// `verifySnapshot` fiel, sem strict: devolve o relatório.
pub fn conferir_versao(dir_versao: &Path) -> RelatorioVerificacao {
    let Some(manifesto) = ler_manifesto(dir_versao) else {
        let nome = dir_versao
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default();
        return RelatorioVerificacao {
            okay: false,
            erros: vec![format!("versão sem manifesto legível: {nome}")],
            faltando: Vec::new(),
            divergente: Vec::new(),
            extras: Vec::new(),
            conferidos: 0,
            bytes: 0,
        };
    };
    let data_dir = dir_versao.join("data");
    let mut faltando: Vec<String> = Vec::new();
    let mut divergente: Vec<Value> = Vec::new();
    let mut conferidos: u64 = 0;
    let mut bytes: u64 = 0;
    let mut esperados: HashSet<String> = HashSet::new();
    let entradas = manifesto.get("entries").and_then(Value::as_array).cloned().unwrap_or_default();
    for entrada in &entradas {
        if entrada.get("stored").and_then(Value::as_bool) == Some(false) {
            continue;
        }
        let Some(rel) = entrada.get("path").and_then(Value::as_str) else {
            continue;
        };
        esperados.insert(rel.to_string());
        let Ok(abs) = crate::zipmin::join_under(&data_dir, rel) else {
            faltando.push(rel.to_string());
            continue;
        };
        if !abs.is_file() {
            faltando.push(rel.to_string());
            continue;
        }
        match crate::zipmin::hash_arquivo(&abs) {
            Ok((sha, tamanho)) => {
                let esperado_sha = entrada.get("sha256").and_then(Value::as_str).unwrap_or("");
                let esperado_bytes = entrada.get("bytes").and_then(Value::as_u64).unwrap_or(0);
                if sha != esperado_sha || tamanho != esperado_bytes {
                    divergente.push(json!({"path": rel, "expected": esperado_sha, "got": sha}));
                } else {
                    conferidos += 1;
                    bytes += tamanho;
                }
            }
            Err(_) => faltando.push(format!("{rel} (ilegível)")),
        }
    }
    let mut extras: Vec<String> = Vec::new();
    fn coletar_extras(dir: &Path, rel: &str, esperados: &HashSet<String>, extras: &mut Vec<String>) {
        let Ok(leituras) = fs::read_dir(dir) else { return };
        for entrada in leituras.flatten() {
            let nome = entrada.file_name().to_string_lossy().into_owned();
            let filho = if rel.is_empty() { nome.clone() } else { format!("{rel}/{nome}") };
            let tipo = entrada.file_type().ok();
            if tipo.is_some_and(|t| t.is_dir()) {
                coletar_extras(&entrada.path(), &filho, esperados, extras);
            } else if !esperados.contains(&filho) {
                extras.push(filho);
            }
        }
    }
    if data_dir.is_dir() {
        coletar_extras(&data_dir, "", &esperados, &mut extras);
    }
    let mut erros: Vec<String> = Vec::new();
    if !faltando.is_empty() {
        erros.push(format!("{} arquivo(s) faltando", faltando.len()));
    }
    if !divergente.is_empty() {
        erros.push(format!("{} arquivo(s) com hash diferente", divergente.len()));
    }
    RelatorioVerificacao {
        okay: erros.is_empty(),
        erros,
        faltando,
        divergente,
        extras,
        conferidos,
        bytes,
    }
}

/// Mantém as `keep` versões mais novas da nova. As da pasta da 1.5.3 não
/// contam nem saem, inclusive as que uma compilação de teste deixou lá.
pub fn podar_versoes(destino: &Path, keep: u64, proteger: &[String]) -> Vec<String> {
    let mut todas = listar_pasta(&snapshots_root(destino), "");
    ordenar_da_mais_nova(&mut todas);
    let mut protegidos: HashSet<String> = HashSet::new();
    if keep > 0 {
        for item in todas.iter().take(keep as usize) {
            if let Some(id) = item.get("snapshotId").and_then(Value::as_str) {
                protegidos.insert(id.to_string());
            }
        }
    }
    for id in proteger {
        protegidos.insert(id.clone());
    }
    /* Confina pelo caminho real: um atalho em qualquer ponto de
       `Summa Nativo/snapshots/<id>` levaria a poda para fora da pasta da nova. */
    let raiz_real = snapshots_root(&realpath_tolerante(destino));
    let mut removidas: Vec<String> = Vec::new();
    for item in &todas {
        let Some(id) = item.get("snapshotId").and_then(Value::as_str) else {
            continue;
        };
        if protegidos.contains(id) {
            continue;
        }
        let Ok(dir) = dir_versao(destino, id) else { continue };
        if realpath_tolerante(&dir) == raiz_real.join(id) && fs::remove_dir_all(&dir).is_ok() {
            removidas.push(id.to_string());
        }
    }
    removidas
}

/// Atividade persistida mais recente (latestActivity fiel).
pub fn atividade_recente(runtime: &Path, ignorar: &Path) -> u64 {
    let ignorar_real = if ignorar.as_os_str().is_empty() {
        PathBuf::new()
    } else {
        realpath_tolerante(ignorar)
    };
    let mut mais_novo: u64 = 0;
    fn caminhar(dir: &Path, runtime: &Path, ignorar: &Path, mais_novo: &mut u64) {
        let Ok(leituras) = fs::read_dir(dir) else { return };
        for entrada in leituras.flatten() {
            let filho = entrada.path();
            if !ignorar.as_os_str().is_empty() {
                let filho_real = realpath_tolerante(&filho);
                if filho_real == *ignorar || filho_real.starts_with(ignorar) {
                    continue;
                }
            }
            let Ok(tipo) = entrada.file_type() else { continue };
            if tipo.is_symlink() {
                continue;
            }
            let Ok(rel) = filho.strip_prefix(runtime) else { continue };
            let rel_texto = rel
                .components()
                .map(|c| c.as_os_str().to_string_lossy().into_owned())
                .collect::<Vec<_>>()
                .join("/");
            if runtime_exclusion(&rel_texto, "live").is_some()
                || matches!(rel_texto.split('/').next(), Some("study-search" | ".study-index"))
            {
                continue;
            }
            if rel_texto.rsplit('/').next() == Some("study-stats.json") {
                if let Some(stats) = ler_json_tolerante(&filho, 4 * 1024 * 1024) {
                    if let Some(ativo) = stats
                        .get("meta")
                        .and_then(|m| m.get("activeAt"))
                        .and_then(Value::as_u64)
                    {
                        if ativo > *mais_novo {
                            *mais_novo = ativo;
                        }
                    }
                }
                continue;
            }
            if tipo.is_dir() {
                if matches!(entrada.file_name().to_string_lossy().as_ref(), "electron" | "node_modules" | ".git" | ".backup") {
                    continue;
                }
                caminhar(&filho, runtime, ignorar, mais_novo);
                continue;
            }
            if let Ok(meta) = fs::metadata(&filho) {
                if let Ok(modificado) = meta.modified() {
                    if let Ok(d) = modificado.duration_since(UNIX_EPOCH) {
                        let ms = d.as_millis() as u64;
                        if ms > *mais_novo {
                            *mais_novo = ms;
                        }
                    }
                }
            }
        }
    }
    caminhar(runtime, runtime, &ignorar_real, &mut mais_novo);
    mais_novo
}

// --- comandos Tauri (B.11 R3) ---

#[tauri::command(async)]
pub fn casca_copia_listar(runtime: String) -> Result<Value, String> {
    let runtime_caminho = caminho_absoluto_texto(&runtime, "runtime")?;
    let runtime_real = assert_runtime_eh_casca(&runtime_caminho)?;
    let destino_caminho = destino_backup_host(&runtime_real)?;
    Ok(json!(listar_versoes(&destino_caminho)))
}

#[tauri::command]
pub async fn casca_copia_conferir(runtime: String, versao_id: String) -> Result<Value, String> {
    fora_da_principal(move || conferir_host(runtime, versao_id)).await
}

fn conferir_host(runtime: String, versao_id: String) -> Result<Value, String> {
    let runtime_caminho = caminho_absoluto_texto(&runtime, "runtime")?;
    let runtime_real = assert_runtime_eh_casca(&runtime_caminho)?;
    let destino_caminho = destino_backup_host(&runtime_real)?;
    let dir = dir_versao(&destino_caminho, &versao_id)?;
    let _trava = trava_backup();
    if !dir.exists() {
        return Err(format!("versão não encontrada: {versao_id}"));
    }
    let relatorio = conferir_versao(&dir);
    Ok(json!({
        "okay": relatorio.okay,
        "errors": relatorio.erros,
        "missing": relatorio.faltando,
        "divergent": relatorio.divergente,
        "extras": relatorio.extras,
        "checked": relatorio.conferidos,
        "bytes": relatorio.bytes,
    }))
}

pub(crate) fn podar_backup_host(
    runtime_real: &Path,
    manter: u64,
    proteger: Vec<String>,
) -> Result<Value, String> {
    let _trava = trava_backup();
    let destino_caminho = destino_backup_host(runtime_real)?;
    let validos: Vec<String> = proteger
        .into_iter()
        .filter(|id| eh_id_versao(id))
        .collect();
    let removidas = podar_versoes(&destino_caminho, manter, &validos);
    Ok(json!({"removed": removidas}))
}

#[tauri::command]
pub async fn casca_copia_podar(
    runtime: String,
    manter: u64,
    proteger: Vec<String>,
) -> Result<Value, String> {
    let runtime_caminho = caminho_absoluto_texto(&runtime, "runtime")?;
    let runtime_real = assert_runtime_eh_casca(&runtime_caminho)?;
    fora_da_principal(move || podar_backup_host(&runtime_real, manter, proteger)).await
}

#[tauri::command(async)]
pub fn casca_copia_atividade(runtime: String) -> Result<u64, String> {
    let runtime_caminho = caminho_absoluto_texto(&runtime, "runtime")?;
    let runtime_real = assert_runtime_eh_casca(&runtime_caminho)?;
    Ok(atividade_recente(&runtime_real, Path::new("")))
}

// --- destino guardado, status e config do backup (B.11 R3) ---

/// Raízes do app para as guardas: as passadas pelo renderer ou, sem elas,
/// a pasta do app (o renderer não conhece o caminho do exe).
/// Vazias, relativas e a raiz do sistema (`/` ou `C:\`) nunca entram: sem
/// isso qualquer destino colidiria com a raiz e seria recusado (M1).
pub fn raizes_app_efetivas(raizes_app: &[String]) -> Vec<String> {
    let dadas: Vec<String> = raizes_app
        .iter()
        .filter_map(|r| {
            let aparado = r.trim();
            let caminho = Path::new(aparado);
            (!aparado.is_empty() && caminho.is_absolute() && caminho.parent().is_some())
                .then(|| aparado.to_string())
        })
        .collect();
    if !dadas.is_empty() {
        return dadas;
    }
    std::env::current_exe()
        .ok()
        .and_then(|exe| pasta_do_app(&exe))
        .map(|pasta| pasta.to_string_lossy().into_owned())
        .into_iter()
        .collect()
}

/// A pasta que é do próprio app: o pacote `.app` no macOS, a do executável nos
/// outros. É o que a 1.5.3 protege (`backup-services.cjs:133`). Subir além
/// disso recusava a pasta pessoal inteira a quem instala em `~/Applications`
/// ou, no Windows, em `AppData\Local`.
fn pasta_do_app(exe: &Path) -> Option<PathBuf> {
    let pasta = exe.parent()?;
    let pacote = pasta
        .ancestors()
        .find(|dir| dir.extension().is_some_and(|extensao| extensao == "app"));
    let raiz = pacote.unwrap_or(pasta);
    raiz.parent().is_some().then(|| raiz.to_path_buf())
}

fn caminho_config_backup(runtime: &Path) -> PathBuf {
    runtime.join("mesa-backup.json")
}

pub(crate) fn config_backup_host(runtime: &Path) -> Value {
    match ler_json_tolerante(&caminho_config_backup(runtime), 1024 * 1024) {
        Some(v @ Value::Object(_)) => v,
        _ => json!({}),
    }
}

/// Destino host-owned do backup: sempre o `destination` já guardado em
/// `mesa-backup.json`, nunca um caminho livre vindo do renderer. Ausente,
/// relativo ou sobreposto ao runtime falha fechado.
pub(crate) fn destino_backup_host(runtime: &Path) -> Result<PathBuf, String> {
    let destino = config_backup_host(runtime)
        .get("destination")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .to_string();
    if destino.is_empty() {
        return Err("Escolha a pasta de backup.".to_string());
    }
    let caminho = caminho_absoluto_texto(&destino, "destino")?;
    assert_destino_fora_runtime(runtime, &caminho)?;
    Ok(caminho)
}

fn validar_destino_backup(
    runtime_real: &Path,
    alvo: &str,
    raizes_app: &[String],
) -> Result<PathBuf, String> {
    if alvo.trim().is_empty() {
        return Err("Escolha a pasta de backup.".to_string());
    }
    let alvo_caminho = caminho_absoluto_texto(alvo, "destino")?;
    if relacao_caminho(&alvo_caminho, runtime_real) {
        return Err(TEXTO_DESTINO_RUNTIME.to_string());
    }
    for raiz in &raizes_app_efetivas(raizes_app) {
        if !raiz.trim().is_empty() && relacao_caminho(&alvo_caminho, Path::new(raiz)) {
            return Err("Escolha uma pasta fora do repositório do aplicativo para o backup.".to_string());
        }
    }
    Ok(alvo_caminho)
}

fn gravar_config_backup_valor(runtime: &Path, valor: &Value) -> Result<(), String> {
    gravar_atomico(
        &caminho_config_backup(runtime),
        &format!("{}\n", serde_json::to_string_pretty(valor).unwrap_or_default()),
        1024 * 1024,
    )?;
    Ok(())
}

fn gravar_destino_no_config_host(runtime: &Path, destino: &Path) -> Result<(), String> {
    let mut config = config_backup_host(runtime);
    if let Some(obj) = config.as_object_mut() {
        obj.insert(
            "destination".to_string(),
            json!(destino.to_string_lossy().into_owned()),
        );
    }
    gravar_config_backup_valor(runtime, &config)
}

fn erro_destination_inventado(recebido: &Value, esperado: &str) -> String {
    format!(
        "configuração do backup inválida: recebido destination {}; esperado {}.",
        recebido.to_string().chars().take(120).collect::<String>(),
        esperado
    )
}

/// Sanitiza a gravação inteira de `mesa-backup.json`: `destination` é uma
/// chave host-owned. Ausente preserva o valor já guardado; igual ao guardado
/// passa; qualquer valor novo/diferente é recusado porque só
/// `casca_copia_guardar_destino` pode trocá-lo.
pub(crate) fn sanitizar_config_backup_host(runtime: &Path, valor: &Value) -> Result<Value, String> {
    let atual = config_backup_host(runtime)
        .get("destination")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let mut gravar = valor.clone();
    match gravar.get("destination").cloned() {
        None if !atual.is_empty() => {
            if let Some(obj) = gravar.as_object_mut() {
                obj.insert("destination".to_string(), json!(atual));
            }
        }
        None => {}
        Some(Value::String(novo)) if novo == atual => {}
        Some(recebido) => {
            let esperado = if atual.is_empty() {
                "destination ausente; use casca_copia_guardar_destino".to_string()
            } else {
                format!("destination igual ao já guardado ({atual}) ou ausente")
            };
            return Err(erro_destination_inventado(&recebido, &esperado));
        }
    }
    Ok(gravar)
}

pub(crate) fn gravar_config_backup_host(runtime: &Path, valor: &Value) -> Result<Value, String> {
    let gravar = sanitizar_config_backup_host(runtime, valor)?;
    gravar_config_backup_valor(runtime, &gravar)?;
    Ok(gravar)
}

/// M1: destino host-owned só via token de uso único do picker nativo (o
/// caminho registrado por `casca_escolher` tipo pasta/pasta-criar) ou o
/// destino já guardado em `mesa-backup.json` (revalidação idempotente do
/// caminho atual). Qualquer outro caminho vindo do renderer é recusado; as
/// raízes do app são derivadas no Rust, nunca recebidas do renderer.
fn guardar_destino_host(
    runtime_real: &Path,
    alvo: &str,
    autorizar_picker: impl FnOnce(&Path) -> bool,
) -> Result<PathBuf, String> {
    if alvo.trim().is_empty() {
        return Err("Escolha a pasta de backup.".to_string());
    }
    let alvo_caminho = caminho_absoluto_texto(alvo, "destino")?;
    let guardado = config_backup_host(runtime_real)
        .get("destination")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .to_string();
    let ja_guardado = !guardado.is_empty()
        && realpath_tolerante(&alvo_caminho) == realpath_tolerante(Path::new(&guardado));
    /* O picker é consultado SEMPRE para consumir/descartar o token de uso
       único também quando o alvo já é o destino guardado; no ramo
       `ja_guardado` o resultado da autorização é ignorado (revalidação
       idempotente), mas o token não pode sobrar no HashSet. */
    let autorizado_pelo_picker = autorizar_picker(&alvo_caminho);
    if !ja_guardado && !autorizado_pelo_picker {
        return Err("Escolha a pasta pelo botão da Summa.".to_string());
    }
    let alvo_caminho = validar_destino_backup(runtime_real, alvo, &[])?;
    gravar_destino_no_config_host(runtime_real, &alvo_caminho)?;
    Ok(alvo_caminho)
}

#[tauri::command]
pub fn casca_copia_guardar_destino(
    concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>,
    runtime: String,
    alvo: String,
) -> Result<String, String> {
    let runtime_caminho = caminho_absoluto_texto(&runtime, "runtime")?;
    let runtime_real = assert_runtime_eh_casca(&runtime_caminho)?;
    let alvo_caminho = guardar_destino_host(&runtime_real, &alvo, |caminho| {
        concessoes.consumir_pasta_backup_escolhida(caminho)
    })?;
    Ok(alvo_caminho.to_string_lossy().into_owned())
}

fn texto_ou(valor: &Value, chave: &str) -> Value {
    match valor.get(chave) {
        Some(v @ Value::String(_)) => v.clone(),
        _ => json!(""),
    }
}

fn status_base_backup() -> Value {
    json!({
        "available": false,
        "lastBackupAt": "",
        "lastSnapshotId": "",
        "lastError": "",
        "lastResult": Value::Null,
        "auto": {"attemptedAt": "", "snapshotId": "", "error": ""},
    })
}

/// O status fica na pasta da nova: no `ledger.json` da raiz, o backup de uma
/// versão adiava o automático da outra, que ficava sem proteção no período.
fn caminho_status_backup(destino: &Path) -> PathBuf {
    pasta_da_nova(destino).join("ledger.json")
}

pub(crate) fn ler_status_backup_host(runtime_real: &Path) -> Result<Value, String> {
    let destino_caminho = destino_backup_host(runtime_real)?;
    let base = status_base_backup();
    let Some(ledger) = ler_json_tolerante(&caminho_status_backup(&destino_caminho), 4 * 1024 * 1024)
    else {
        return Ok(base);
    };
    if !ledger.is_object() {
        return Ok(base);
    }
    let auto = match ledger.get("auto") {
        Some(v @ Value::Object(_)) => v.clone(),
        _ => base["auto"].clone(),
    };
    let ultimo = match ledger.get("lastResult") {
        Some(v @ Value::Object(_)) => v.clone(),
        _ => Value::Null,
    };
    Ok(json!({
        "available": true,
        "lastBackupAt": texto_ou(&ledger, "lastBackupAt"),
        "lastSnapshotId": texto_ou(&ledger, "lastSnapshotId"),
        "lastError": texto_ou(&ledger, "lastError"),
        "lastResult": ultimo,
        "auto": auto,
    }))
}

#[tauri::command]
pub fn casca_copia_status_ler(runtime: String) -> Result<Value, String> {
    let runtime_caminho = caminho_absoluto_texto(&runtime, "runtime")?;
    let runtime_real = assert_runtime_eh_casca(&runtime_caminho)?;
    ler_status_backup_host(&runtime_real)
}

pub(crate) fn gravar_status_backup_host(runtime_real: &Path, patch: Value) -> Result<Value, String> {
    let destino_caminho = destino_backup_host(runtime_real)?;
    if !patch.is_object() {
        return Err(format!(
            "patch do status inválido: recebido {}; esperado objeto JSON.",
            if patch.is_null() { "null".to_string() } else { patch.to_string() }
        ));
    }
    if !destino_caminho.is_dir() {
        return Err(format!(
            "destino do backup não encontrado: recebido {}; esperado pasta já existente escolhida para o backup.",
            destino_caminho.display()
        ));
    }
    let mut proximo = match ler_json_tolerante(&caminho_status_backup(&destino_caminho), 4 * 1024 * 1024) {
        Some(v @ Value::Object(_)) => v,
        _ => json!({}),
    };
    if let (Some(obj), Some(patch_obj)) = (proximo.as_object_mut(), patch.as_object()) {
        for (chave, valor) in patch_obj {
            obj.insert(chave.clone(), valor.clone());
        }
    }
    gravar_atomico(
        &caminho_status_backup(&destino_caminho),
        &format!("{}\n", serde_json::to_string_pretty(&proximo).unwrap_or_default()),
        4 * 1024 * 1024,
    )?;
    Ok(proximo)
}

/// `destination` atual gravado em `<runtime>/mesa-backup.json` pelo host.
///
/// `folder()` fiel (`study-backup-host.cjs:13-15`, sem `gitRoot` no porte):
/// autoriza o `destination` atual do `mesa-backup.json` ou uma pasta escolhida
/// no diálogo de backup (`campo="backup"`). Normaliza os dois lados pela mesma
/// regra tolerante (lexical + ancestral canônico + cauda) e falha fechado.
pub(crate) fn pasta_backup_autorizada(
    runtime: &Path,
    concessoes: &crate::concessoes::EstadoConcessoes,
    bruto: &str,
) -> Option<PathBuf> {
    if bruto.trim().is_empty() || bruto.contains('\0') {
        return None;
    }
    let lexico = crate::concessoes::normalizar_pasta_lexical(bruto)?;
    let normalizado = crate::concessoes::normalizar_pasta_tolerante(bruto)?;
    if concessoes.pasta_fluxo_contem("backup", &normalizado) {
        return Some(lexico);
    }
    let atual = ler_json_tolerante(&runtime.join("mesa-backup.json"), 1024 * 1024)?
        .get("destination")
        .and_then(Value::as_str)
        .map(str::to_string)
        .filter(|destino| !destino.trim().is_empty())?;
    let atual_normalizado = crate::concessoes::normalizar_pasta_tolerante(&atual)?;
    (atual_normalizado == normalizado).then_some(lexico)
}

#[tauri::command]
pub fn casca_copia_status_gravar(runtime: String, patch: Value) -> Result<Value, String> {
    let runtime_caminho = caminho_absoluto_texto(&runtime, "runtime")?;
    let runtime_real = assert_runtime_eh_casca(&runtime_caminho)?;
    gravar_status_backup_host(&runtime_real, patch)
}

#[tauri::command]
pub fn casca_copia_config_ler(runtime: String) -> Result<Value, String> {
    let runtime_caminho = caminho_absoluto_texto(&runtime, "runtime")?;
    let runtime_real = assert_runtime_eh_casca(&runtime_caminho)?;
    Ok(config_backup_host(&runtime_real))
}

/// Núcleo testável do `casca_copia_config_gravar`: valida o `destination` do
/// JSON gravado contra a allowlist de backup (pasta escolhida no diálogo ∪
/// `destination` atual do `mesa-backup.json`), fiel ao `backup-config` +
/// `folder()` da 1.5.3, e grava o restante do arquivo exatamente como veio.
pub(crate) fn gravar_config_em(
    runtime: &Path,
    concessoes: &crate::concessoes::EstadoConcessoes,
    texto: &str,
) -> Result<Value, String> {
    let valor: Value = serde_json::from_str(texto).map_err(|e| {
        format!("configuração do backup inválida: recebido texto não-JSON; esperado objeto JSON: {e}")
    })?;
    if !valor.is_object() {
        return Err("configuração do backup inválida: recebido valor não-objeto; esperado objeto JSON.".to_string());
    }
    let mut gravar = valor;
    /* S2-F (B1): `destination` é chave host-owned; ausente/nula/vazia preserva o
       valor já guardado em `mesa-backup.json` (nunca limpa por config). O F4
       confere a allowlist picked ∪ atual; `casca_copia_guardar_destino` segue o
       único caminho com token de uso único do picker nativo. */
    let atual = config_backup_host(runtime)
        .get("destination")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    match gravar.get("destination").cloned() {
        None | Some(Value::Null) => {
            if !atual.is_empty() {
                if let Some(obj) = gravar.as_object_mut() {
                    obj.insert("destination".to_string(), json!(atual));
                }
            }
        }
        Some(Value::String(texto_destino)) if texto_destino.trim().is_empty() => {
            if !atual.is_empty() {
                if let Some(obj) = gravar.as_object_mut() {
                    obj.insert("destination".to_string(), json!(atual));
                }
            }
        }
        Some(Value::String(texto_destino)) => {
            if pasta_backup_autorizada(runtime, concessoes, &texto_destino).is_none() {
                return Err(format!(
                    "casca_copia_config_gravar: recebido destination {texto_destino:?}; esperado o destination atual do backup ou uma pasta escolhida no diálogo de backup."
                ));
            }
        }
        Some(outro) => {
            let tipo = if outro.is_boolean() { "booleano" }
                else if outro.is_number() { "número" }
                else if outro.is_array() { "lista" }
                else { "objeto" };
            return Err(format!(
                "casca_copia_config_gravar: recebido destination do tipo {tipo}; esperado string de pasta de backup autorizada."
            ));
        }
    }
    gravar_config_backup_valor(runtime, &gravar)?;
    Ok(gravar)
}

#[tauri::command]
pub fn casca_copia_config_gravar(
    webview: tauri::Webview,
    concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>,
    runtime: String,
    texto: String,
) -> Result<Value, String> {
    crate::remetente::garantir_remetente(&webview, "casca_copia_config_gravar")?;
    let runtime_caminho = caminho_absoluto_texto(&runtime, "runtime")?;
    let runtime_real = assert_runtime_eh_casca(&runtime_caminho)?;
    gravar_config_em(&runtime_real, &concessoes, &texto)
}

#[cfg(test)]
mod testes_copia_config {
    use super::*;

    fn dir_temp_canonico(rotulo: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "summa-copia-config-{rotulo}-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0)
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        crate::caminho::canonico(&dir).unwrap()
    }

    #[test]
    fn config_gravar_so_aceita_destination_atual_ou_picked_e_preserva_resto() {
        let base = dir_temp_canonico("allowlist");
        let runtime = base.join("runtime");
        let atual = base.join("atual");
        let escolhida = base.join("escolhida");
        let arbitraria = base.join("arbitraria");
        for dir in [&runtime, &atual, &escolhida, &arbitraria] {
            fs::create_dir_all(dir).unwrap();
        }
        let inicial = json!({
            "destination": atual.to_string_lossy(),
            "keep": 5,
            "auto": false,
            "extra": {"mantido": true},
        });
        fs::write(
            runtime.join("mesa-backup.json"),
            format!("{}\n", serde_json::to_string_pretty(&inicial).unwrap()),
        )
        .unwrap();
        let concessoes = crate::concessoes::EstadoConcessoes::novo();
        assert!(concessoes.conceder_pasta_fluxo("backup", &escolhida).is_some());

        // Pasta atual (destination atual do mesa-backup.json) segue aceita.
        let mesmo = json!({
            "destination": atual.to_string_lossy(),
            "keep": 9,
            "extra": "x",
        });
        assert!(gravar_config_em(&runtime, &concessoes, &mesmo.to_string()).is_ok());
        let lido: Value =
            serde_json::from_str(&fs::read_to_string(runtime.join("mesa-backup.json")).unwrap()).unwrap();
        assert_eq!(lido, mesmo);

        let novo = json!({
            "destination": escolhida.to_string_lossy(),
            "keep": 3,
            "auto": true,
            "extra": {"mantido": true},
        });
        let gravado = gravar_config_em(&runtime, &concessoes, &novo.to_string()).unwrap();
        assert_eq!(gravado, novo);
        let lido: Value =
            serde_json::from_str(&fs::read_to_string(runtime.join("mesa-backup.json")).unwrap()).unwrap();
        assert_eq!(lido, novo, "resto do arquivo inalterado");
        assert_eq!(lido["destination"], json!(escolhida.to_string_lossy()));
        assert_eq!(lido["extra"], json!({"mantido": true}));

        let antes = fs::read(runtime.join("mesa-backup.json")).unwrap();
        for (rotulo, valor) in [
            ("arbitraria", json!({"destination": arbitraria.to_string_lossy(), "keep": 1})),
            ("relativa", json!({"destination": "relativa", "keep": 1})),
            ("tipo", json!({"destination": 42})),
            ("lista", json!({"destination": ["/tmp/x"]})),
        ] {
            let erro = gravar_config_em(&runtime, &concessoes, &valor.to_string()).unwrap_err();
            assert!(erro.contains("casca_copia_config_gravar"), "{rotulo}: {erro}");
            assert!(erro.contains("destination"), "{rotulo}: {erro}");
            assert_eq!(
                fs::read(runtime.join("mesa-backup.json")).unwrap(),
                antes,
                "{rotulo}: negativa dura não toca o arquivo"
            );
        }
        // Sem destination (ou nula/vazia) preserva o destino host-owned atual.
        let sem_destino = gravar_config_em(&runtime, &concessoes, &json!({"destination": null}).to_string()).unwrap();
        assert_eq!(sem_destino["destination"], json!(escolhida.to_string_lossy()));
        fs::write(runtime.join("mesa-backup.json"), &antes).unwrap();

        for texto in ["{", "[]", "\"texto\""] {
            let erro = gravar_config_em(&runtime, &concessoes, texto).unwrap_err();
            assert!(erro.contains("configuração do backup inválida"), "{texto}: {erro}");
            assert_eq!(fs::read(runtime.join("mesa-backup.json")).unwrap(), antes);
        }
        let _ = fs::remove_dir_all(&base);
    }

    #[cfg(unix)]
    #[test]
    fn config_gravar_resolve_symlink_para_allowlist_e_recusa_link_para_fora() {
        use std::os::unix::fs::symlink;
        let base = dir_temp_canonico("symlink");
        let runtime = base.join("runtime");
        let escolhida = base.join("escolhida");
        let fora = base.join("fora");
        for dir in [&runtime, &escolhida, &fora] {
            fs::create_dir_all(dir).unwrap();
        }
        let link_bom = base.join("link-bom");
        let link_mau = base.join("link-mau");
        symlink(&escolhida, &link_bom).unwrap();
        symlink(&fora, &link_mau).unwrap();
        fs::write(
            runtime.join("mesa-backup.json"),
            format!("{}\n", json!({"destination": escolhida.to_string_lossy()})),
        )
        .unwrap();
        let concessoes = crate::concessoes::EstadoConcessoes::novo();
        assert!(concessoes.conceder_pasta_fluxo("backup", &escolhida).is_some());

        let bom = json!({"destination": link_bom.to_string_lossy(), "keep": 2});
        assert!(gravar_config_em(&runtime, &concessoes, &bom.to_string()).is_ok());
        let antes = fs::read(runtime.join("mesa-backup.json")).unwrap();
        let mau = json!({"destination": link_mau.to_string_lossy(), "keep": 2});
        let erro = gravar_config_em(&runtime, &concessoes, &mau.to_string()).unwrap_err();
        assert!(erro.contains("destination"), "{erro}");
        assert_eq!(fs::read(runtime.join("mesa-backup.json")).unwrap(), antes);
        let _ = fs::remove_dir_all(&base);
    }
}

#[cfg(test)]
pub(crate) mod fakes_backup {
    use std::fs;
    use std::path::{Path, PathBuf};

    /// Runtime temporário com a estrutura mínima do backup host-owned.
    pub(crate) struct FakeRuntimeBackup {
        pub(crate) raiz: tempfile::TempDir,
    }

    impl FakeRuntimeBackup {
        pub(crate) fn novo() -> Self {
            Self { raiz: tempfile::tempdir().expect("runtime fake") }
        }

        pub(crate) fn caminho(&self) -> PathBuf {
            self.raiz.path().to_path_buf()
        }
    }

    /// Pasta de destino temporária fora do runtime fake.
    pub(crate) struct FakeDestinoBackup {
        pub(crate) raiz: tempfile::TempDir,
    }

    impl FakeDestinoBackup {
        pub(crate) fn novo() -> Self {
            Self { raiz: tempfile::tempdir().expect("destino fake") }
        }

        pub(crate) fn caminho(&self) -> PathBuf {
            self.raiz.path().to_path_buf()
        }
    }

    /// Gravação controlada de `mesa-backup.json` sem passar pelo renderer.
    pub(crate) struct FakeConfigGuardada;

    impl FakeConfigGuardada {
        pub(crate) fn gravar(runtime: &Path, destino: &Path) {
            let texto = format!(
                "{{\n  \"destination\": {}\n}}\n",
                serde_json::to_string(&destino.to_string_lossy()).expect("destino json")
            );
            fs::write(runtime.join("mesa-backup.json"), texto).expect("config backup fake");
        }
    }
}

#[cfg(test)]
#[path = "copia_convivencia_testes.rs"]
mod testes_convivencia;

#[cfg(test)]
mod testes {
    use super::*;
    use fakes_backup::{FakeConfigGuardada, FakeDestinoBackup, FakeRuntimeBackup};

    #[test]
    fn b1_config_gravar_recusa_destination_inventado() {
        let runtime = FakeRuntimeBackup::novo();
        let destino = FakeDestinoBackup::novo();
        FakeConfigGuardada::gravar(&runtime.caminho(), &destino.caminho());
        let inventado = json!({"destination": "/tmp/destino-inventado-b1", "keep": 3});
        let erro = gravar_config_backup_host(&runtime.caminho(), &inventado).unwrap_err();
        assert!(erro.contains("/tmp/destino-inventado-b1"));
        assert!(erro.contains("destination igual ao já guardado"));
        let gravada = config_backup_host(&runtime.caminho());
        let esperado = destino.caminho().to_string_lossy().into_owned();
        assert_eq!(
            gravada.get("destination").and_then(Value::as_str),
            Some(esperado.as_str())
        );
        assert!(gravada.get("keep").is_none());
    }

    #[test]
    fn b1_status_gravar_nao_cria_diretorio_arbitrario() {
        let runtime = FakeRuntimeBackup::novo();
        let destino = FakeDestinoBackup::novo();
        let ausente = destino.caminho().join("ainda-nao-existe");
        FakeConfigGuardada::gravar(&runtime.caminho(), &ausente);
        let erro = gravar_status_backup_host(&runtime.caminho(), json!({"lastError": "x"})).unwrap_err();
        assert!(erro.contains("destino do backup não encontrado"));
        assert!(!ausente.exists());
    }

    #[test]
    fn b1_podar_sem_destino_confirmado_falha_fechado() {
        let runtime = FakeRuntimeBackup::novo();
        let erro = podar_backup_host(&runtime.caminho(), 1, Vec::new()).unwrap_err();
        assert_eq!(erro, "Escolha a pasta de backup.");
    }

    #[test]
    fn b1_guard_destino_overlap_simetrico() {
        let runtime = FakeRuntimeBackup::novo();
        let dentro = runtime.caminho().join("backup-dentro");
        let erro_dentro = validar_destino_backup(
            &runtime.caminho(),
            dentro.to_str().expect("dentro utf8"),
            &[],
        )
        .unwrap_err();
        assert_eq!(erro_dentro, TEXTO_DESTINO_RUNTIME);
        let pai = runtime.caminho().parent().expect("pai do runtime").to_path_buf();
        let erro_pai = validar_destino_backup(
            &runtime.caminho(),
            pai.to_str().expect("pai utf8"),
            &[],
        )
        .unwrap_err();
        assert_eq!(erro_pai, TEXTO_DESTINO_RUNTIME);

        #[cfg(unix)]
        {
            let atalho = runtime.caminho().with_file_name("atalho-backup-b1");
            std::os::unix::fs::symlink(runtime.caminho(), &atalho).expect("symlink de teste");
            let erro_link = validar_destino_backup(
                &runtime.caminho(),
                atalho.to_str().expect("atalho utf8"),
                &[],
            )
            .unwrap_err();
            assert_eq!(erro_link, TEXTO_DESTINO_RUNTIME);
            let _ = std::fs::remove_file(&atalho);
        }
    }

    #[test]
    fn m1_raizes_app_nao_incluem_raiz_nem_vazia() {
        let destino = FakeDestinoBackup::novo();
        let raiz_valida = destino.caminho().to_string_lossy().into_owned();
        let filtradas = raizes_app_efetivas(&[
            "".to_string(),
            "   ".to_string(),
            "/".to_string(),
            "C:\\".to_string(),
            "relativo".to_string(),
            raiz_valida.clone(),
        ]);
        assert_eq!(filtradas, vec![raiz_valida]);
        for raiz in raizes_app_efetivas(&[]) {
            let caminho = Path::new(&raiz);
            assert!(!raiz.trim().is_empty(), "raiz vazia nunca entra");
            assert!(caminho.is_absolute(), "raiz derivada é absoluta: {raiz}");
            assert!(caminho.parent().is_some(), "raiz do sistema nunca entra: {raiz}");
            assert!(raiz != "/" && raiz != "C:\\", "raiz do sistema filtrada: {raiz}");
        }
    }

    #[test]
    fn app_instalado_na_pasta_pessoal_deixa_o_resto_dela_livre_para_o_backup() {
        let raiz = std::env::temp_dir();
        let casa = raiz.join("ana");
        let destino = casa.join("Documentos").join("Backups");
        for (exe, esperado) in [
            (casa.join("Applications/Summa.app/Contents/MacOS/summa"), casa.join("Applications/Summa.app")),
            (casa.join("AppData/Local/Summa/summa.exe"), casa.join("AppData/Local/Summa")),
        ] {
            let pasta = pasta_do_app(&exe).expect("todo executável instalado tem pasta");
            assert_eq!(pasta, esperado);
            assert!(!relacao_caminho(&destino, &pasta), "{} fica livre", destino.display());
            assert!(relacao_caminho(&pasta.join("copias"), &pasta), "dentro do app continua recusado");
        }
    }

    #[test]
    fn m1_destino_valido_nao_e_recusado_pela_raiz_do_sistema() {
        let runtime = FakeRuntimeBackup::novo();
        let destino = FakeDestinoBackup::novo();
        let alvo = destino.caminho().to_string_lossy().into_owned();
        let caminho = validar_destino_backup(&runtime.caminho(), &alvo, &[])
            .expect("destino temporário fora do runtime e das raízes derivadas");
        assert_eq!(
            realpath_tolerante(&caminho),
            realpath_tolerante(&destino.caminho())
        );
    }

    #[test]
    fn m1_guardar_destino_exige_picker_uso_unico_e_preserva_atual() {
        let runtime = FakeRuntimeBackup::novo();
        let destino = FakeDestinoBackup::novo();
        let alvo = destino.caminho().to_string_lossy().into_owned();
        let concessoes = crate::concessoes::EstadoConcessoes::novo();
        let erro = guardar_destino_host(&runtime.caminho(), &alvo, |caminho| {
            concessoes.consumir_pasta_backup_escolhida(caminho)
        })
        .unwrap_err();
        assert_eq!(erro, "Escolha a pasta pelo botão da Summa.");
        assert!(
            config_backup_host(&runtime.caminho()).get("destination").is_none(),
            "sem picker não grava destino"
        );

        let registrada = concessoes
            .conceder_pasta_backup(&destino.caminho())
            .expect("picker registra a pasta real");
        assert_eq!(
            realpath_tolerante(&registrada),
            realpath_tolerante(&destino.caminho())
        );
        let salvo = guardar_destino_host(&runtime.caminho(), &alvo, |caminho| {
            concessoes.consumir_pasta_backup_escolhida(caminho)
        })
        .unwrap();
        assert_eq!(
            realpath_tolerante(&salvo),
            realpath_tolerante(&destino.caminho())
        );
        assert_eq!(
            config_backup_host(&runtime.caminho())["destination"],
            json!(salvo.to_string_lossy().into_owned())
        );

        assert!(
            !concessoes.consumir_pasta_backup_escolhida(&destino.caminho()),
            "o token do picker é de uso único e foi consumido ao gravar"
        );
        let revalidado = guardar_destino_host(&runtime.caminho(), &alvo, |caminho| {
            concessoes.consumir_pasta_backup_escolhida(caminho)
        })
        .unwrap();
        assert_eq!(
            realpath_tolerante(&revalidado),
            realpath_tolerante(&destino.caminho()),
            "o destino já guardado continua revalidável"
        );
        concessoes
            .conceder_pasta_backup(&destino.caminho())
            .expect("picker registra de novo a mesma pasta");
        let revalidado_com_token = guardar_destino_host(&runtime.caminho(), &alvo, |caminho| {
            concessoes.consumir_pasta_backup_escolhida(caminho)
        })
        .unwrap();
        assert_eq!(
            realpath_tolerante(&revalidado_com_token),
            realpath_tolerante(&destino.caminho())
        );
        assert!(
            !concessoes.consumir_pasta_backup_escolhida(&destino.caminho()),
            "o ramo ja_guardado também consome o token do picker (BAIXO #2)"
        );

        let outro = FakeDestinoBackup::novo();
        let outro_alvo = outro.caminho().to_string_lossy().into_owned();
        let erro_outro = guardar_destino_host(&runtime.caminho(), &outro_alvo, |caminho| {
            concessoes.consumir_pasta_backup_escolhida(caminho)
        })
        .unwrap_err();
        assert_eq!(erro_outro, "Escolha a pasta pelo botão da Summa.");

        let dentro = runtime.caminho().join("backup-dentro");
        std::fs::create_dir_all(&dentro).unwrap();
        concessoes
            .conceder_pasta_backup(&dentro)
            .expect("picker registra pasta existente");
        let dentro_alvo = dentro.to_string_lossy().into_owned();
        let erro_dentro = guardar_destino_host(&runtime.caminho(), &dentro_alvo, |caminho| {
            concessoes.consumir_pasta_backup_escolhida(caminho)
        })
        .unwrap_err();
        assert_eq!(erro_dentro, TEXTO_DESTINO_RUNTIME);
    }
}
