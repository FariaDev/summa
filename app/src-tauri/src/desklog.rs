//! O `desk.log` da casca (B.9): uma linha JSON por entrada com rotação em
//! 256 KB, como o `desk-log.cjs` fiel, mais a versão legível que o "Ver o
//! log" do Sobre abre no editor (o `open-log` fiel do `update-host.cjs`).

use serde::{Deserialize, Serialize};
use std::sync::Mutex;

const ROTATE_BYTES: u64 = 262_144;
const NIVEIS_LOG: [&str; 4] = ["debug", "info", "warn", "error"];
const MAX_LOG_MSG: usize = 4000;
const MAX_FIELD_TEXT: usize = 400;
const MAX_FIELDS: usize = 12;

pub(crate) static TAMANHO_LOG: Mutex<u64> = Mutex::new(u64::MAX);

/// `SUMMA_NATIVO_DEBUG=1`: a mesma flag que liga `config.debug` e
/// `window.__SUMMA_DEBUG__` no renderer (`src/main.js:41`). Fonte única do
/// gate de diagnóstico (stderr e `desk.log`).
pub fn debug_ligado() -> bool {
    crate::prova_envs::debug()
}

fn caminho_log(dir: &str) -> String {
    format!("{dir}/desk.log")
}

fn tamanho_inicial(dir: &str) -> u64 {
    std::fs::metadata(caminho_log(dir)).map(|m| m.len()).unwrap_or(0)
}

/// Um campo extra da linha do log (`{reason:'tooBig', size:..., limit:...}`).
#[derive(Debug, Clone, Deserialize)]
pub struct CampoLog {
    pub nome: String,
    pub valor: serde_json::Value,
}

fn eh_word_ascii(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

fn redigir_sk(texto: &str) -> String {
    let bytes = texto.as_bytes();
    let mut out = String::with_capacity(texto.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b's'
            && i + 3 <= bytes.len()
            && &bytes[i..i + 3] == b"sk-"
            && (i == 0 || !eh_word_ascii(bytes[i - 1]))
        {
            let mut j = i + 3;
            while j < bytes.len() && (bytes[j].is_ascii_alphanumeric() || bytes[j] == b'_' || bytes[j] == b'-') {
                j += 1;
            }
            if j - (i + 3) >= 16 {
                out.push_str("[oculto]");
                i = j;
                continue;
            }
        }
        let ch = texto[i..].chars().next().expect("índice em fronteira UTF-8");
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

fn redigir_bearer(texto: &str) -> String {
    let bytes = texto.as_bytes();
    let mut out = String::with_capacity(texto.len());
    let mut i = 0;
    while i < bytes.len() {
        if i + 6 <= bytes.len()
            && bytes[i..i + 6].eq_ignore_ascii_case(b"Bearer")
            && (i == 0 || !eh_word_ascii(bytes[i - 1]))
        {
            let mut j = i + 6;
            let espaco_inicio = j;
            while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                j += 1;
            }
            if j > espaco_inicio {
                let valor_inicio = j;
                while j < bytes.len()
                    && (bytes[j].is_ascii_alphanumeric()
                        || matches!(bytes[j], b'.' | b'_' | b'~' | b'+' | b'/' | b'=' | b'-'))
                {
                    j += 1;
                }
                if j - valor_inicio >= 8 {
                    out.push_str("[oculto]");
                    i = j;
                    continue;
                }
            }
        }
        let ch = texto[i..].chars().next().expect("índice em fronteira UTF-8");
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

fn tamanho_palavra_segredo(bytes: &[u8], i: usize) -> Option<usize> {
    let igual = |inicio: usize, alvo: &[u8]| {
        bytes.len() >= inicio + alvo.len()
            && bytes[inicio..inicio + alvo.len()].eq_ignore_ascii_case(alvo)
    };
    if igual(i, b"password") {
        return Some(8);
    }
    if igual(i, b"api") {
        if igual(i + 3, b"_key") || igual(i + 3, b"-key") {
            return Some(7);
        }
        if igual(i + 3, b"key") {
            return Some(6);
        }
    }
    if igual(i, b"token") {
        return Some(5);
    }
    if igual(i, b"senha") {
        return Some(5);
    }
    if igual(i, b"secret") {
        return Some(6);
    }
    None
}

fn redigir_chave_valor(texto: &str) -> String {
    let bytes = texto.as_bytes();
    let mut out = String::with_capacity(texto.len());
    let mut i = 0;
    while i < bytes.len() {
        if i == 0 || !bytes[i - 1].is_ascii_alphabetic() {
            if let Some(tam) = tamanho_palavra_segredo(bytes, i) {
                let mut j = i + tam;
                if j < bytes.len() && (bytes[j] == b'"' || bytes[j] == b'\'') {
                    j += 1;
                }
                while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                    j += 1;
                }
                if j < bytes.len() && (bytes[j] == b':' || bytes[j] == b'=') {
                    j += 1;
                    while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                        j += 1;
                    }
                    if j < bytes.len() && (bytes[j] == b'"' || bytes[j] == b'\'') {
                        j += 1;
                    }
                    let valor_inicio = j;
                    while j < bytes.len()
                        && !bytes[j].is_ascii_whitespace()
                        && !matches!(bytes[j], b'"' | b'\'' | b',' | b';' | b'&')
                    {
                        j += 1;
                    }
                    if j - valor_inicio >= 4 {
                        out.push_str(&texto[i..valor_inicio]);
                        out.push_str("[oculto]");
                        i = j;
                        continue;
                    }
                }
            }
        }
        let ch = texto[i..].chars().next().expect("índice em fronteira UTF-8");
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

fn redigir_segredos(texto: &str) -> String {
    let passo1 = redigir_sk(texto);
    let passo2 = redigir_bearer(&passo1);
    redigir_chave_valor(&passo2)
}

fn valor_do_campo(valor: &serde_json::Value) -> Option<serde_json::Value> {
    match valor {
        serde_json::Value::Null => Some(serde_json::Value::Null),
        serde_json::Value::Bool(b) => Some(serde_json::Value::Bool(*b)),
        serde_json::Value::Number(n) => Some(serde_json::Value::Number(n.clone())),
        serde_json::Value::String(s) => {
            let cortado: String = s.chars().take(MAX_FIELD_TEXT).collect();
            Some(serde_json::Value::String(redigir_segredos(&cortado)))
        }
        _ => None,
    }
}

fn limpar_campos(campos: &[CampoLog]) -> Vec<(String, serde_json::Value)> {
    let mut out = Vec::new();
    for campo in campos.iter().take(MAX_FIELDS) {
        if matches!(campo.nome.as_str(), "ts" | "level" | "area" | "msg") {
            continue;
        }
        let Some(valor) = valor_do_campo(&campo.valor) else {
            continue;
        };
        out.push((campo.nome.clone(), valor));
    }
    out
}

/// Grava uma linha JSON no `desk.log` com área/nível/campos dados; nunca lança
/// (como o gravador fiel). O instante é ISO UTC com milissegundos, como o
/// `now.toISOString()` de `logEntryLine` (`log-entry.mjs:76-81`). Os campos
/// opcionais entram depois de `msg`, na ordem recebida, com as regras de
/// `logEntryLine` (`log-entry.mjs`).
pub fn anexar_entrada_com_campos(
    dir: &str,
    area: &str,
    level: &str,
    mensagem: &str,
    campos: &[CampoLog],
) {
    /* `logEntryLine` fiel (`log-entry.mjs:76-81`): a frase também é cortada e
       mascarada, não só os campos; erro de chave pode trazer a chave. */
    let cortada: String = mensagem.trim_end().chars().take(MAX_LOG_MSG).collect();
    let mensagem = redigir_segredos(&cortada);
    if mensagem.is_empty() {
        return;
    }
    let level = if NIVEIS_LOG.contains(&level) { level } else { "info" };
    let area = if area.is_empty() { "-" } else { area };
    let agora_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let mut mapa = serde_json::Map::new();
    mapa.insert(
        "ts".to_string(),
        serde_json::Value::from(crate::copia::texto_iso(agora_ms)),
    );
    mapa.insert("level".to_string(), serde_json::Value::from(level));
    mapa.insert("area".to_string(), serde_json::Value::from(area));
    mapa.insert("msg".to_string(), serde_json::Value::from(mensagem));
    for (nome, valor) in limpar_campos(campos) {
        mapa.insert(nome, valor);
    }
    let entrada = serde_json::Value::Object(mapa).to_string();
    let mut tamanho = TAMANHO_LOG.lock().unwrap_or_else(|e| e.into_inner());
    if *tamanho == u64::MAX {
        *tamanho = tamanho_inicial(dir);
    }
    if *tamanho > ROTATE_BYTES {
        let _ = std::fs::rename(caminho_log(dir), format!("{}/desk.log.1", dir));
        *tamanho = 0;
    }
    use std::io::Write;
    if let Ok(mut arquivo) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(caminho_log(dir))
    {
        if arquivo.write_all(format!("{entrada}\n").as_bytes()).is_ok() {
            *tamanho += entrada.len() as u64 + 1;
        }
    }
}

/// Grava uma linha JSON no `desk.log` com área/nível dados; nunca lança
/// (como o gravador fiel). O instante é ISO UTC com milissegundos, como o
/// `ts` do formato fiel.
pub fn anexar_entrada(dir: &str, area: &str, level: &str, mensagem: &str) {
    anexar_entrada_com_campos(dir, area, level, mensagem, &[]);
}

/// Grava uma linha JSON no `desk.log`; nunca lança (como o gravador fiel).
pub fn anexar(dir: &str, area: &str, mensagem: &str) {
    anexar_entrada(dir, area, "info", mensagem);
}

/// Entrada do `registrar_log` já classificada para o `desk.log`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EntradaRegistro {
    pub area: &'static str,
    pub level: &'static str,
    pub mensagem: String,
}

/// Contrapartida 1.5.3: o renderer (`window.desk.logError`) chega ao main
/// pelo canal `desk-log` e vira `appendLog('renderer', line, {level:'error'})`
/// (`desk/src/boot-ipc-host.mts:89`), sem gate de debug. O resto que chega
/// pelo `registrar_log` é diagnóstico do porte (`SUMMA_CASCA REAL/STUB`,
/// `SUMMA_TESTE_ESTADO`, `SUMMA_ATUALIZADOR`) e só grava com
/// `SUMMA_NATIVO_DEBUG=1`.
pub fn entrada_do_registro(mensagem: &str, debug: bool) -> Option<EntradaRegistro> {
    if let Some(resto) = mensagem.strip_prefix("SUMMA_CASCA_ERRO ") {
        return Some(EntradaRegistro {
            area: "renderer",
            level: "error",
            mensagem: resto.to_string(),
        });
    }
    if !mensagem.starts_with("SUMMA_") {
        return Some(EntradaRegistro {
            area: "renderer",
            level: "error",
            mensagem: mensagem.to_string(),
        });
    }
    debug.then(|| EntradaRegistro {
        area: "casca",
        level: "info",
        mensagem: mensagem.to_string(),
    })
}

/// Gate único do `registrar_log`: stderr de diagnóstico e escrita no
/// `desk.log`. O `stderr` é injetado para o teste usar um fake nomeado.
pub fn registrar_mensagem(
    dir: &str,
    mensagem: &str,
    debug: bool,
    casca_real: bool,
    mut escrever_stderr: impl FnMut(&str),
) {
    if debug {
        escrever_stderr(&format!(
            "[summa-nativo-tauri] {}",
            mensagem.chars().take(500).collect::<String>()
        ));
    }
    if let Some(entrada) = entrada_do_registro(mensagem, debug) {
        if casca_real {
            anexar_entrada(dir, entrada.area, entrada.level, &entrada.mensagem);
        }
    }
}

fn ler_se_existe(caminho: &str) -> String {
    std::fs::read_to_string(caminho).unwrap_or_default()
}

/// O `appendLog` da 1.5.3 para os eventos que já existem no porte: grava
/// área, nível e frase no `desk.log` da casca, sem gate de debug (a 1.5.3
/// grava sempre). Nunca lança.
#[tauri::command]
pub fn casca_desk_log(
    area: String,
    level: String,
    mensagem: String,
    campos: Option<Vec<CampoLog>>,
) {
    anexar_entrada_com_campos(
        &crate::dir_casca(),
        &area,
        &level,
        &mensagem,
        campos.as_deref().unwrap_or(&[]),
    );
}

fn numero_js(n: &serde_json::Number) -> String {
    if let Some(i) = n.as_i64() {
        return i.to_string();
    }
    if let Some(u) = n.as_u64() {
        return u.to_string();
    }
    if let Some(f) = n.as_f64() {
        if f.is_finite() && f.fract() == 0.0 && f.abs() < 1e21 {
            return format!("{f:.0}");
        }
        return n.to_string();
    }
    n.to_string()
}

/// O `String(valor)` do JS para os tipos que chegam de uma linha JSON.
fn js_string(valor: Option<&serde_json::Value>) -> String {
    match valor {
        None => "undefined".to_string(),
        Some(serde_json::Value::Null) => "null".to_string(),
        Some(serde_json::Value::Bool(b)) => b.to_string(),
        Some(serde_json::Value::Number(n)) => numero_js(n),
        Some(serde_json::Value::String(s)) => s.clone(),
        Some(serde_json::Value::Array(itens)) => itens
            .iter()
            .map(|item| {
                if item.is_null() {
                    String::new()
                } else {
                    js_string(Some(item))
                }
            })
            .collect::<Vec<_>>()
            .join(","),
        Some(serde_json::Value::Object(_)) => "[object Object]".to_string(),
    }
}

fn js_string_ou(valor: Option<&serde_json::Value>, padrao: &str) -> String {
    match valor {
        None => padrao.to_string(),
        Some(v) => js_string(Some(v)),
    }
}

/// O `JSON.stringify` compacto do JS para os campos extras.
fn json_js(valor: &serde_json::Value) -> String {
    match valor {
        serde_json::Value::Null => "null".to_string(),
        serde_json::Value::Bool(b) => b.to_string(),
        serde_json::Value::Number(n) => numero_js(n),
        serde_json::Value::String(s) => serde_json::to_string(s).unwrap_or_else(|_| format!("\"{s}\"")),
        serde_json::Value::Array(itens) => format!(
            "[{}]",
            itens.iter().map(json_js).collect::<Vec<_>>().join(",")
        ),
        serde_json::Value::Object(mapa) => format!(
            "{{{}}}",
            mapa.iter()
                .map(|(k, v)| format!("{}:{}", serde_json::to_string(k).unwrap_or_default(), json_js(v)))
                .collect::<Vec<_>>()
                .join(",")
        ),
    }
}

fn ts_legivel(valor: Option<&serde_json::Value>) -> String {
    match valor {
        None | Some(serde_json::Value::Null) => String::new(),
        Some(serde_json::Value::Bool(false)) => String::new(),
        Some(serde_json::Value::String(s)) if s.is_empty() => String::new(),
        Some(serde_json::Value::Number(n)) => {
            let millis = n
                .as_u64()
                .or_else(|| n.as_f64().filter(|f| f.is_finite() && *f >= 0.0).map(|f| f.round() as u64));
            match millis {
                Some(ms) => crate::copia::texto_iso(ms),
                None => numero_js(n),
            }
        }
        Some(outro) => js_string(Some(outro)),
    }
}

fn quando_legivel(ts: &str) -> String {
    if ts.is_empty() {
        return "—".to_string();
    }
    let mut s = ts.replacen('T', " ", 1);
    if let Some(sem_z) = s.strip_suffix('Z') {
        if let Some(pos) = sem_z.rfind('.') {
            let fracao = &sem_z[pos + 1..];
            if !fracao.is_empty() && fracao.chars().all(|c| c.is_ascii_digit()) {
                s = format!("{}Z", &sem_z[..pos]);
            }
        }
    }
    s
}

fn campos_extras<'a>(
    pares: impl Iterator<Item = (&'a String, &'a serde_json::Value)>,
) -> Vec<(String, String)> {
    let mut extras = Vec::new();
    for (nome, valor) in pares {
        if matches!(nome.as_str(), "ts" | "level" | "area" | "msg") {
            continue;
        }
        let texto = match valor {
            serde_json::Value::String(s) => s.clone(),
            outro => json_js(outro),
        };
        extras.push((nome.clone(), texto));
    }
    extras
}

fn linha_legivel(raw: &str) -> String {
    let (ts, level, area, msg, extras) = match serde_json::from_str::<serde_json::Value>(raw) {
        Ok(serde_json::Value::Object(mapa)) => {
            if mapa.contains_key("msg") {
                let ts = ts_legivel(mapa.get("ts"));
                let level = js_string(mapa.get("level"));
                let area = js_string(mapa.get("area"));
                let msg = js_string(mapa.get("msg"));
                let extras = campos_extras(mapa.iter());
                (ts, level, area, msg, extras)
            } else {
                let ts = js_string_ou(mapa.get("t"), "");
                let area = js_string_ou(mapa.get("src"), "-");
                let msg = js_string_ou(mapa.get("line"), "");
                let extras = campos_extras(
                    mapa.iter()
                        .filter(|(nome, _)| !matches!(nome.as_str(), "t" | "src" | "line")),
                );
                (ts, "info".to_string(), area, msg, extras)
            }
        }
        _ => (
            String::new(),
            "info".to_string(),
            "-".to_string(),
            raw.to_string(),
            Vec::new(),
        ),
    };
    let quando = quando_legivel(&ts);
    let cauda = if extras.is_empty() {
        String::new()
    } else {
        format!(
            " ({})",
            extras
                .iter()
                .map(|(nome, valor)| format!("{nome}={valor}"))
                .collect::<Vec<_>>()
                .join(", ")
        )
    };
    format!("{quando} {} [{area}] {msg}{cauda}", level.to_uppercase())
}

/// O texto legível do log (o `readableLog` fiel de `log-entry.mjs`): cada
/// linha vira `data NÍVEL [área] frase (campos)`; aceita o formato antigo
/// `{t, src, line}`, texto solto e o `ts` numérico que o porte já gravou
/// (convertido para data ISO). Texto vazio devolve `""`; quem grava o
/// arquivo troca por `(log vazio)\n` como `writeReadableLog` (`desk-log.cjs:69`).
pub fn texto_legivel(junta: &str) -> String {
    let mut linhas: Vec<String> = Vec::new();
    for linha in junta.split('\n') {
        let raw = linha.trim_matches(|c: char| c.is_whitespace() || c == '\u{feff}');
        if raw.is_empty() {
            continue;
        }
        linhas.push(linha_legivel(raw));
    }
    if linhas.is_empty() {
        String::new()
    } else {
        format!("{}\n", linhas.join("\n"))
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResultadoLog {
    pub ok: bool,
    pub caminho: String,
}

fn conteudo_legivel(junta: &str) -> String {
    let texto = texto_legivel(junta);
    if texto.is_empty() {
        "(log vazio)\n".to_string()
    } else {
        texto
    }
}

fn gravar_log_legivel(dir_casca: &str) -> Result<String, String> {
    let junta = format!(
        "{}{}",
        ler_se_existe(&format!("{dir_casca}/desk.log.1")),
        ler_se_existe(&caminho_log(dir_casca))
    );
    let legivel = format!("{dir_casca}/desk-legivel.log");
    std::fs::write(&legivel, conteudo_legivel(&junta))
        .map_err(|e| format!("casca_abrir_log: recebido log em {dir_casca:?}; esperado escrita em {legivel:?}: {e}"))?;
    Ok(legivel)
}

/// O `open-log` fiel: junta `desk.log.1` + `desk.log` na versão legível ao
/// lado e abre no editor padrão do SO, como o `shell.openPath`.
/// `SUMMA_NATIVO_CASCA_LOG_SEM_ABRIR=1` só grava (costura das provas).
#[tauri::command]
pub fn casca_abrir_log() -> Result<ResultadoLog, String> {
    let legivel = gravar_log_legivel(&crate::dir_casca())?;
    if crate::prova_envs::casca_log_sem_abrir() {
        diag!("[casca-log] legivel gravado sem abrir caminho={legivel}");
        return Ok(ResultadoLog { ok: true, caminho: legivel });
    }
    crate::abrir_so::abrir_caminho(std::path::Path::new(&legivel)).map_err(|e| {
        format!("casca_abrir_log: recebido caminho {legivel:?}; esperado abertura no editor padrão: {e}")
    })?;
    diag!("[casca-log] legivel aberto caminho={legivel}");
    Ok(ResultadoLog { ok: true, caminho: legivel })
}

fn abrir_xournal_alvo(alvo: &str) -> Result<(), String> {
    if alvo.trim().is_empty() {
        return Err(format!(
            "casca_abrir_caminho: recebido {alvo:?}; esperado caminho não vazio para abrir"
        ));
    }
    #[cfg(target_os = "linux")]
    let resultado = crate::processo::externo(&mut std::process::Command::new(alvo))
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string());
    #[cfg(not(target_os = "linux"))]
    let resultado = crate::abrir_so::abrir_caminho(std::path::Path::new(alvo));
    resultado.map_err(|e| {
        format!("casca_abrir_caminho: recebido caminho {alvo:?}; esperado abertura aceita pelo sistema: {e}")
    })
}

/// O `open-xournal` fiel sem caminho vindo do renderer: o alvo sai do
/// `config.json` isolado, da autodetecção do Linux ou do `.app` padrão do
/// macOS. Manter o nome do IPC evita uma migração fora do escopo; o campo
/// `caminho` que versões antigas enviavam passa a ser ignorado.
#[tauri::command]
pub fn casca_abrir_caminho(
    estado: tauri::State<'_, crate::EstadoConfig>,
    executaveis: tauri::State<'_, crate::executaveis::EstadoExecutaveis>,
) -> Result<(), String> {
    let dir = estado.0.lock().map(|c| c.casca_dir.clone()).unwrap_or_default();
    let alvo = crate::executaveis::resolver_xournal_alvo_do_dir(&dir, &executaveis);
    if alvo.is_empty() {
        return Err(
            "casca_abrir_caminho: Xournal++ não configurado; esperado xournalPath válido ou /Applications/Xournal++.app"
                .to_string(),
        );
    }
    abrir_xournal_alvo(&alvo)
}

#[cfg(test)]
mod testes_desklog {
    use super::*;

    #[test]
    fn abrir_log_nao_recebe_raiz_e_grava_so_na_pasta_do_log() {
        let _: fn() -> Result<ResultadoLog, String> = casca_abrir_log;
        let instancia = tempfile::tempdir().unwrap();
        let outra = tempfile::tempdir().unwrap();
        std::fs::write(instancia.path().join("desk.log"), "instância\n").unwrap();
        std::fs::write(outra.path().join("desk.log"), "outro diretório\n").unwrap();
        let saida = gravar_log_legivel(instancia.path().to_str().unwrap()).unwrap();
        assert_eq!(std::path::Path::new(&saida), instancia.path().join("desk-legivel.log"));
        assert_eq!(std::fs::read_to_string(saida).unwrap(), "— INFO [-] instância\n");
        assert!(!outra.path().join("desk-legivel.log").exists());
    }

    #[test]
    fn gravar_log_legivel_em_pasta_vazia_e_com_destino_invalido() {
        let instancia = tempfile::tempdir().unwrap();
        let dir = instancia.path().to_str().unwrap();
        let saida = gravar_log_legivel(dir).unwrap();
        assert_eq!(std::fs::read_to_string(saida).unwrap(), "(log vazio)\n");
        std::fs::remove_file(instancia.path().join("desk-legivel.log")).unwrap();
        std::fs::create_dir(instancia.path().join("desk-legivel.log")).unwrap();
        assert!(gravar_log_legivel(dir).is_err());
    }

    #[test]
    fn texto_legivel_segue_parse_e_readable_do_log_entry() {
        let junta = concat!(
            "{\"ts\":\"2026-10-19T14:03:22.120Z\",\"level\":\"error\",\"area\":\"pi\",\"msg\":\"caiu\",\"code\":7,\"file\":\"a.pdf\"}\n",
            "{\"t\":\"2026-01-01T00:00:00.000Z\",\"src\":\"update\",\"line\":\"ok\"}\n",
            "linha antiga sem JSON\n",
            "{\"ts\":\"2026-01-01T00:00:00.000Z\",\"level\":\"warn\",\"area\":\"x\",\"msg\":\"m\",\"ok\":false,\"nulo\":null,\"texto\":\"oi\"}\n",
            "   \n"
        );
        assert_eq!(
            texto_legivel(junta),
            "2026-10-19 14:03:22Z ERROR [pi] caiu (code=7, file=a.pdf)\n\
             2026-01-01 00:00:00Z INFO [update] ok\n\
             — INFO [-] linha antiga sem JSON\n\
             2026-01-01 00:00:00Z WARN [x] m (ok=false, nulo=null, texto=oi)\n"
        );
    }

    #[test]
    fn texto_legivel_aceita_ts_numerico_ja_gravado_como_data() {
        let junta = "{\"ts\":7,\"level\":\"warn\",\"area\":\"casca\",\"msg\":\"oi\"}\n\
                     {\"ts\":1797118798617,\"level\":\"info\",\"area\":\"x\",\"msg\":\"antigo\"}\n";
        assert_eq!(
            texto_legivel(junta),
            "1970-01-01 00:00:00Z WARN [casca] oi\n\
             2026-12-12 23:39:58Z INFO [x] antigo\n"
        );
    }

    #[test]
    fn log_vazio_igual_a_153_e_arquivo_legivel_usa_log_vazio() {
        assert_eq!(texto_legivel(""), "");
        assert_eq!(texto_legivel("\n  \n"), "");
        assert_eq!(conteudo_legivel(""), "(log vazio)\n");
        assert_eq!(conteudo_legivel("linha solta\n"), "— INFO [-] linha solta\n");
    }

    #[test]
    fn anexar_grava_ts_iso_utc_com_milissegundos() {
        let dir = dir_do_teste("ts-iso");
        anexar_entrada(&dir, "casca", "info", "hora iso");
        let lido = ler_se_existe(&caminho_log(&dir));
        let _ = std::fs::remove_dir_all(&dir);
        let linha: serde_json::Value =
            serde_json::from_str(lido.lines().next().expect("linha JSON")).expect("JSON válido");
        let ts = linha["ts"].as_str().expect("ts é string ISO, não número");
        let bytes = ts.as_bytes();
        assert_eq!(bytes.len(), 24, "ts ISO: {ts}");
        assert_eq!(&ts[4..5], "-");
        assert_eq!(&ts[7..8], "-");
        assert_eq!(&ts[10..11], "T");
        assert_eq!(&ts[13..14], ":");
        assert_eq!(&ts[16..17], ":");
        assert_eq!(&ts[19..20], ".");
        assert_eq!(&ts[23..24], "Z");
        for (i, b) in bytes.iter().enumerate() {
            if matches!(i, 4 | 7 | 10 | 13 | 16 | 19 | 23) {
                continue;
            }
            assert!(b.is_ascii_digit(), "dígito em {i} de {ts}");
        }
    }

    #[test]
    fn anexa_e_rele_pelo_arquivo() {
        let dir = std::env::temp_dir().join(format!("summa-desklog-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&dir);
        let dir = dir.to_string_lossy().into_owned();
        *TAMANHO_LOG.lock().unwrap() = u64::MAX;
        anexar(&dir, "casca", "mensagem de teste");
        let lido = ler_se_existe(&caminho_log(&dir));
        assert!(lido.contains("\"msg\":\"mensagem de teste\""), "lido: {lido}");
        assert!(texto_legivel(&lido).contains("mensagem de teste"));
    }

    #[test]
    fn anexar_entrada_grava_area_e_nivel_fieis() {
        let dir = dir_do_teste("warn-ggb");
        anexar_entrada(
            &dir,
            "ggb",
            "warn",
            "construção não salva: 400001 caracteres passam do teto de 400000",
        );
        let lido = ler_se_existe(&caminho_log(&dir));
        assert!(lido.contains("\"area\":\"ggb\""), "lido: {lido}");
        assert!(lido.contains("\"level\":\"warn\""), "lido: {lido}");
        assert!(
            lido.contains("\"msg\":\"construção não salva: 400001 caracteres passam do teto de 400000\""),
            "lido: {lido}"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn anexar_entrada_com_campos_mantem_ordem_e_regras_do_log_entry() {
        let dir = dir_do_teste("campos-ordem");
        let campos = vec![
            CampoLog { nome: "reason".into(), valor: serde_json::json!("tooBig") },
            CampoLog { nome: "size".into(), valor: serde_json::json!(400001) },
            CampoLog { nome: "limit".into(), valor: serde_json::json!(400000) },
        ];
        anexar_entrada_com_campos(
            &dir,
            "ggb",
            "warn",
            "construção não salva: 400001 caracteres passam do teto de 400000",
            &campos,
        );
        let lido = ler_se_existe(&caminho_log(&dir));
        assert!(
            lido.contains("\"msg\":\"construção não salva: 400001 caracteres passam do teto de 400000\",\"reason\":\"tooBig\",\"size\":400001,\"limit\":400000}"),
            "ordem e campos fiéis: {lido}"
        );
        let _ = std::fs::remove_dir_all(&dir);

        let dir = dir_do_teste("campos-regras");
        let mut muitos = vec![
            CampoLog { nome: "level".into(), valor: serde_json::json!("ignorado") },
            CampoLog { nome: "objeto".into(), valor: serde_json::json!({"a": 1}) },
            CampoLog { nome: "nulo".into(), valor: serde_json::json!(null) },
            CampoLog { nome: "texto".into(), valor: serde_json::json!("x".repeat(450)) },
            CampoLog { nome: "segredo".into(), valor: serde_json::json!("sk-abcdefghijklmnop123456") },
        ];
        for i in 5..13 {
            muitos.push(CampoLog { nome: format!("c{i}"), valor: serde_json::json!(i) });
        }
        anexar_entrada_com_campos(&dir, "ggb", "info", "linha", &muitos);
        let lido = ler_se_existe(&caminho_log(&dir));
        assert!(!lido.contains("\"level\":\"ignorado\""), "reservado não vira campo: {lido}");
        assert!(!lido.contains("\"objeto\""), "não-primitivo não entra: {lido}");
        assert!(lido.contains("\"nulo\":null"), "null é primitivo: {lido}");
        assert!(lido.contains(&format!("\"texto\":\"{}\"", "x".repeat(400))), "texto cortado em 400: {lido}");
        assert!(lido.contains("\"segredo\":\"[oculto]\""), "segredo redigido: {lido}");
        assert!(!lido.contains("\"c12\""), "só os 12 primeiros campos entram: {lido}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn mensagem_segue_o_log_entry_mascara_segredo_corta_e_normaliza() {
        let dir = dir_do_teste("msg-regras");
        anexar_entrada(&dir, "opencode", "info", "chave não guardada: sk-abcdefghijklmnop123456 recusada");
        anexar_entrada(&dir, "opencode", "info", "falhou com OPENCODE_API_KEY=abcd1234 e Bearer abcdefgh12345");
        anexar_entrada(&dir, "", "fatal", &"x".repeat(4100));
        let lido = ler_se_existe(&caminho_log(&dir));
        let _ = std::fs::remove_dir_all(&dir);
        let linhas: Vec<serde_json::Value> =
            lido.lines().map(|l| serde_json::from_str(l).expect("linha JSON do desk.log")).collect();
        assert_eq!(linhas[0]["msg"], "chave não guardada: [oculto] recusada");
        assert_eq!(linhas[1]["msg"], "falhou com OPENCODE_API_KEY=[oculto] e [oculto]");
        assert_eq!(linhas[2]["msg"].as_str().map(str::len), Some(4000), "teto de MAX_LOG_MSG");
        assert_eq!(linhas[2]["level"], "info", "nível desconhecido vira info");
        assert_eq!(linhas[2]["area"], "-", "área vazia vira -");
    }

    /// Fake nomeado do stderr do `registrar_log` nos testes do gate.
    struct StderrFake {
        linhas: Vec<String>,
    }

    impl StderrFake {
        fn novo() -> Self {
            Self { linhas: Vec::new() }
        }

        fn escrever(&mut self, linha: &str) {
            self.linhas.push(linha.to_string());
        }
    }

    fn dir_do_teste(nome: &str) -> String {
        let dir = std::env::temp_dir().join(format!("summa-desklog-{}-{nome}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let _ = std::fs::create_dir_all(&dir);
        *TAMANHO_LOG.lock().unwrap() = u64::MAX;
        dir.to_string_lossy().into_owned()
    }

    #[test]
    fn sem_debug_registrar_real_sem_contrapartida_nao_grava_desk_log_nem_stderr() {
        let dir = dir_do_teste("real-sem-debug");
        let mut stderr = StderrFake::novo();
        registrar_mensagem(
            &dir,
            "SUMMA_CASCA REAL desk.openSession sessao=ses_123",
            false,
            true,
            |linha| stderr.escrever(linha),
        );
        assert!(!std::path::Path::new(&caminho_log(&dir)).exists(), "sem debug não cria desk.log");
        assert!(stderr.linhas.is_empty(), "sem debug não escreve stderr: {:?}", stderr.linhas);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn com_debug_registrar_real_grava_desk_log_e_stderr() {
        let dir = dir_do_teste("real-com-debug");
        let mut stderr = StderrFake::novo();
        registrar_mensagem(
            &dir,
            "SUMMA_CASCA REAL desk.openSession sessao=ses_123",
            true,
            true,
            |linha| stderr.escrever(linha),
        );
        let lido = ler_se_existe(&caminho_log(&dir));
        assert!(lido.contains("\"area\":\"casca\""), "lido: {lido}");
        assert!(lido.contains("\"level\":\"info\""), "lido: {lido}");
        assert!(lido.contains("\"msg\":\"SUMMA_CASCA REAL desk.openSession sessao=ses_123\""), "lido: {lido}");
        assert_eq!(
            stderr.linhas,
            vec!["[summa-nativo-tauri] SUMMA_CASCA REAL desk.openSession sessao=ses_123".to_string()]
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn linha_do_renderer_da_153_continua_sem_debug_com_area_e_nivel_fieis() {
        let dir = dir_do_teste("renderer-sem-debug");
        let mut stderr = StderrFake::novo();
        registrar_mensagem(
            &dir,
            "SUMMA_CASCA_ERRO PDF não abriu: falha sintética",
            false,
            true,
            |linha| stderr.escrever(linha),
        );
        let lido = ler_se_existe(&caminho_log(&dir));
        assert!(lido.contains("\"area\":\"renderer\""), "lido: {lido}");
        assert!(lido.contains("\"level\":\"error\""), "lido: {lido}");
        assert!(lido.contains("\"msg\":\"PDF não abriu: falha sintética\""), "lido: {lido}");
        assert!(stderr.linhas.is_empty(), "renderer não espelha stderr do porte: {:?}", stderr.linhas);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn diagnostico_do_porte_sem_prefixo_tambem_so_sai_com_debug() {
        assert_eq!(entrada_do_registro("SUMMA_TESTE_ESTADO {}", false), None);
        assert_eq!(entrada_do_registro("SUMMA_ATUALIZADOR verificando", false), None);
        assert_eq_area_renderer(entrada_do_registro("erro cru do renderer", false));
    }

    fn assert_eq_area_renderer(entrada: Option<EntradaRegistro>) {
        let entrada = entrada.expect("erro cru do renderer tem contrapartida 1.5.3");
        assert_eq!(entrada.area, "renderer");
        assert_eq!(entrada.level, "error");
        assert_eq!(entrada.mensagem, "erro cru do renderer");
    }

    #[test]
    fn abrir_caminho_vazio_recusa_nomeado() {
        let erro = abrir_xournal_alvo("").unwrap_err();
        assert!(erro.contains("esperado caminho não vazio"), "erro: {erro}");
        let erro_espacos = abrir_xournal_alvo("   ").unwrap_err();
        assert!(erro_espacos.contains("esperado caminho não vazio"), "erro: {erro_espacos}");
    }
}
