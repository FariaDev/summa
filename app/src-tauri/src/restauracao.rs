// B.11 R3: restauração — prévia com staging, aplicação com diário e
// rollback, cancelamento e recuperação de queda (backup.cjs +
// backup-relocate fiéis). Escrita confinada ao runtime (dir isolada da
// casca) via caminhos derivados dos ids validados, nunca do JSON do plano.

use crate::copia::{
    assert_runtime_eh_casca, caminho_absoluto_texto, conferir_versao, dir_versao, eh_id_plano,
    gravar_atomico, ler_json_tolerante, ler_manifesto, runtime_exclusion,
};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

fn agora_iso() -> String {
    let millis = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    crate::copia::texto_iso(millis)
}

fn estado_dir(runtime: &Path) -> PathBuf {
    runtime.join(".backup")
}
fn plano_arquivo(runtime: &Path, plan_id: &str) -> PathBuf {
    estado_dir(runtime)
        .join("restore")
        .join(format!("{plan_id}.json"))
}
fn staging_dir(runtime: &Path, plan_id: &str) -> PathBuf {
    estado_dir(runtime).join("staging").join(plan_id)
}
fn diario_arquivo(runtime: &Path, plan_id: &str) -> PathBuf {
    estado_dir(runtime)
        .join("journal")
        .join(format!("{plan_id}.json"))
}
fn pre_dir(runtime: &Path, plan_id: &str) -> PathBuf {
    estado_dir(runtime).join("pre-restore").join(plan_id)
}

fn assert_plan_id(plan_id: &str) -> Result<String, String> {
    if !eh_id_plano(plan_id) {
        return Err(format!("prévia inválida: {plan_id}"));
    }
    Ok(plan_id.to_string())
}

fn gravar_json(caminho: &Path, valor: &Value) -> Result<(), String> {
    gravar_atomico(
        caminho,
        &format!("{}\n", serde_json::to_string_pretty(valor).unwrap_or_default()),
        64 * 1024 * 1024,
    )?;
    Ok(())
}

const TTL_CONSENTIMENTO_RESTAURACAO: Duration = Duration::from_secs(300);

#[derive(Clone, Debug, PartialEq, Eq)]
struct PlanoRegistradoHost {
    geracao: u64,
    fingerprint: String,
}

#[derive(Clone, Debug)]
struct ConsentimentoRegistrado {
    geracao: u64,
    fingerprint: String,
    concedido_em: Instant,
}

fn planos_restauracao() -> &'static Mutex<HashMap<String, PlanoRegistradoHost>> {
    static PLANOS: OnceLock<Mutex<HashMap<String, PlanoRegistradoHost>>> = OnceLock::new();
    PLANOS.get_or_init(|| Mutex::new(HashMap::new()))
}

fn proxima_geracao_plano() -> u64 {
    static GERACAO: OnceLock<AtomicU64> = OnceLock::new();
    GERACAO
        .get_or_init(|| AtomicU64::new(0))
        .fetch_add(1, Ordering::SeqCst)
        .wrapping_add(1)
}

/// Identidade estável do plano preparado: `snapshotId` + hash SHA-256 do JSON
/// canônico. Serve para o consentimento não sobreviver a um plano trocado
/// (inclusive re-preparo do mesmo `plan_id` com outro snapshot).
fn fingerprint_plano(plano: &Value) -> String {
    let snapshot = plano
        .get("snapshotId")
        .and_then(Value::as_str)
        .unwrap_or("");
    let serializado = serde_json::to_string(plano).unwrap_or_default();
    let hash = crate::zipmin::sha256_hex(serializado.as_bytes());
    format!("{snapshot}:{hash}")
}

/// Reserva o `plan_id` com uma geração monotônica ANTES de preparar o plano.
/// Um `plan_id` repetido falha sem alterar a geração/fingerprint do plano
/// legítimo anterior (B3).
fn reservar_plano_host(plan_id: &str) -> Result<u64, String> {
    let mut planos = planos_restauracao()
        .lock()
        .map_err(|_| "registro de restaurações indisponível".to_string())?;
    if planos.contains_key(plan_id) {
        return Err(format!("prévia já registrada: {plan_id}"));
    }
    let geracao = proxima_geracao_plano();
    planos.insert(
        plan_id.to_string(),
        PlanoRegistradoHost {
            geracao,
            fingerprint: String::new(),
        },
    );
    Ok(geracao)
}

fn definir_fingerprint_plano_host(plan_id: &str, geracao: u64, fingerprint: String) {
    if let Ok(mut planos) = planos_restauracao().lock() {
        if let Some(registro) = planos.get_mut(plan_id) {
            if registro.geracao == geracao {
                registro.fingerprint = fingerprint;
            }
        }
    }
}

#[cfg(test)]
fn registrar_plano_host(plan_id: &str, fingerprint: &str) -> Result<u64, String> {
    let geracao = reservar_plano_host(plan_id)?;
    definir_fingerprint_plano_host(plan_id, geracao, fingerprint.to_string());
    Ok(geracao)
}

fn plano_host_atual(plan_id: &str) -> Option<(u64, String)> {
    planos_restauracao().lock().ok().and_then(|planos| {
        planos
            .get(plan_id)
            .map(|registro| (registro.geracao, registro.fingerprint.clone()))
    })
}

#[cfg(test)]
fn plano_host_registrado(plan_id: &str) -> bool {
    planos_restauracao()
        .lock()
        .map(|planos| planos.contains_key(plan_id))
        .unwrap_or(false)
}

fn esquecer_plano_host(plan_id: &str) {
    if let Ok(mut planos) = planos_restauracao().lock() {
        planos.remove(plan_id);
    }
}

fn esquecer_plano_host_se_geracao(plan_id: &str, geracao: u64) -> bool {
    if let Ok(mut planos) = planos_restauracao().lock() {
        if planos
            .get(plan_id)
            .is_some_and(|registro| registro.geracao == geracao)
        {
            return planos.remove(plan_id).is_some();
        }
    }
    false
}

/// Consentimentos de restauração (opção b do Duet 21/12): o diálogo nativo do
/// host marca o `plan_id` e o `casca_copia_aplicar` consome uma única vez. O
/// consentimento fica preso ao `plan_id`, à geração e ao fingerprint do plano
/// capturados antes do diálogo; passado o TTL, expira.
fn consentimentos_restauracao() -> &'static Mutex<HashMap<String, ConsentimentoRegistrado>> {
    static CONSENTIMENTOS: OnceLock<Mutex<HashMap<String, ConsentimentoRegistrado>>> =
        OnceLock::new();
    CONSENTIMENTOS.get_or_init(|| Mutex::new(HashMap::new()))
}

fn registrar_consentimento_restauracao_em(
    plan_id: &str,
    geracao: u64,
    fingerprint: &str,
    agora: Instant,
) -> Result<(), String> {
    let mut consentimentos = consentimentos_restauracao()
        .lock()
        .map_err(|_| "consentimento de restauração indisponível".to_string())?;
    consentimentos.insert(
        plan_id.to_string(),
        ConsentimentoRegistrado {
            geracao,
            fingerprint: fingerprint.to_string(),
            concedido_em: agora,
        },
    );
    Ok(())
}

fn registrar_consentimento_restauracao(
    plan_id: &str,
    geracao: u64,
    fingerprint: &str,
) -> Result<(), String> {
    registrar_consentimento_restauracao_em(plan_id, geracao, fingerprint, Instant::now())
}

fn consumir_consentimento_restauracao_em(
    plan_id: &str,
    geracao: u64,
    fingerprint: &str,
    agora: Instant,
) -> bool {
    let Ok(mut consentimentos) = consentimentos_restauracao().lock() else {
        return false;
    };
    let Some(registrado) = consentimentos.get(plan_id) else {
        return false;
    };
    if registrado.geracao != geracao || registrado.fingerprint != fingerprint {
        return false;
    }
    let Some(consentimento) = consentimentos.remove(plan_id) else {
        return false;
    };
    agora.saturating_duration_since(consentimento.concedido_em) < TTL_CONSENTIMENTO_RESTAURACAO
}

fn consumir_consentimento_restauracao(
    plan_id: &str,
    geracao: u64,
    fingerprint: &str,
) -> bool {
    consumir_consentimento_restauracao_em(plan_id, geracao, fingerprint, Instant::now())
}

fn esquecer_consentimento_restauracao(plan_id: &str) {
    if let Ok(mut consentimentos) = consentimentos_restauracao().lock() {
        consentimentos.remove(plan_id);
    }
}

fn drop_plan(runtime: &Path, plan_id: &str) {
    esquecer_plano_host(plan_id);
    esquecer_consentimento_restauracao(plan_id);
    let _ = fs::remove_dir_all(staging_dir(runtime, plan_id));
    let _ = fs::remove_file(plano_arquivo(runtime, plan_id));
}

/// Limpeza do pós-aplicar: só esquece o plano e remove os arquivos do
/// `plan_id` quando a geração aplicada ainda é a dona do registro. Um
/// preparar concorrente do mesmo `plan_id` (nova geração) fica preservado.
/// O consentimento desta aplicação já foi consumido antes de aplicar; não
/// mexe no mapa de consentimentos para não apagar o de uma geração nova.
fn concluir_plano_aplicado(runtime: &Path, plan_id: &str, geracao: u64) {
    if esquecer_plano_host_se_geracao(plan_id, geracao) {
        let _ = fs::remove_dir_all(staging_dir(runtime, plan_id));
        let _ = fs::remove_file(plano_arquivo(runtime, plan_id));
    }
}

// --- remapeamento (source-path.mts + backup-relocate fiéis) ---

#[derive(Clone, Copy, PartialEq)]
enum Sabor {
    Win32,
    Posix,
}

fn sabor_caminho(valor: &str) -> Option<Sabor> {
    let b = valor.as_bytes();
    if b.len() >= 3
        && b[0].is_ascii_alphabetic()
        && b[1] == b':'
        && (b[2] == b'\\' || b[2] == b'/')
    {
        return Some(Sabor::Win32);
    }
    if (valor.starts_with("\\\\") || valor.starts_with("//"))
        && valor[2..].split(['/', '\\']).filter(|p| !p.is_empty()).count() >= 2
    {
        return Some(Sabor::Win32);
    }
    if valor.starts_with('/') {
        return Some(Sabor::Posix);
    }
    None
}

pub fn remarpear_fonte(valor: &str, de: &str, para: &str) -> Option<String> {
    let sabor = sabor_caminho(de)?;
    if sabor_caminho(valor) != Some(sabor) || para.is_empty() {
        return None;
    }
    let sep = if sabor == Sabor::Win32 { '\\' } else { '/' };
    let normalizar = |p: &str| -> Vec<String> {
        p.split(['/', '\\'])
            .filter(|parte| !parte.is_empty() && *parte != ".")
            .map(str::to_string)
            .collect()
    };
    let origem = normalizar(de);
    let alvo = normalizar(valor);
    let compara = |a: &str, b: &str| {
        if sabor == Sabor::Win32 {
            a.eq_ignore_ascii_case(b)
        } else {
            a == b
        }
    };
    if origem.len() > alvo.len()
        || !origem
            .iter()
            .zip(alvo.iter())
            .all(|(a, b)| compara(a, b))
    {
        return None;
    }
    let resto = &alvo[origem.len()..];
    if resto.iter().any(|p| p == "..") {
        return None;
    }
    let sep_para = if para.contains('\\') { '\\' } else { '/' };
    let base = para.trim_end_matches(['/', '\\']);
    if resto.is_empty() {
        return Some(base.to_string());
    }
    let _ = sep;
    Some(format!("{base}{sep_para}{}", resto.join(&sep_para.to_string())))
}

pub(crate) fn remarpear_runtime(valor: &Value, de: &str, para: &str) -> Value {
    match valor {
        Value::String(s) => Value::String(remarpear_fonte(s, de, para).unwrap_or_else(|| s.clone())),
        Value::Array(itens) => {
            Value::Array(itens.iter().map(|v| remarpear_runtime(v, de, para)).collect())
        }
        Value::Object(map) => {
            let mut saida = serde_json::Map::new();
            for (chave, item) in map {
                let chave2 = remarpear_fonte(chave, de, para).unwrap_or_else(|| chave.clone());
                saida.insert(chave2, remarpear_runtime(item, de, para));
            }
            Value::Object(saida)
        }
        outro => outro.clone(),
    }
}

fn caminho_tem_prefixo(valor: &Value, de: &str, para: &str) -> bool {
    match valor {
        Value::String(s) => remarpear_fonte(s, de, para).is_some_and(|n| n != *s),
        Value::Array(itens) => itens.iter().any(|v| caminho_tem_prefixo(v, de, para)),
        Value::Object(map) => map.iter().any(|(c, v)| {
            caminho_tem_prefixo(&json!(c), de, para) || caminho_tem_prefixo(v, de, para)
        }),
        _ => false,
    }
}

fn eh_material_remap(rel: &str) -> bool {
    // Fiel (conjunto exato) + porte: basename dos arquivos de estado que o
    // porte guarda sob estudo/ (DECISÃO B.11-R3 nº 4). `estado.json` é o
    // `desk.json` fiel e `exam-rounds.json` é o `exam-rounds/<hash>.json` fiel
    // (`desk/src/study-data/backup-relocate.cjs:28,39`).
    let basename = rel.rsplit('/').next().unwrap_or(rel);
    matches!(
        basename,
        "desk.json" | "config.json" | "chat-library.json" | "pdf-drafts.json" | "mesa-backup.json"
            | "review.json" | "bookmarks.json" | "resume.json" | "pdf-notes.json"
            | "exam-rounds.json" | "estado.json"
    )
}

fn eh_relocatable(rel: &str) -> bool {
    if eh_material_remap(rel) || rel == "external/mesa-config.json" {
        return true;
    }
    let partes: Vec<&str> = rel.split('/').collect();
    partes.len() == 3 && partes[0] == "free" && partes[2] == "workspace.json"
}

fn existe_localmente(candidato: &str) -> bool {
    // `sourcePathFlavor(candidate) === path` fiel: só o sabor da máquina.
    let sabor = sabor_caminho(candidato);
    let local = if cfg!(windows) {
        Some(Sabor::Win32)
    } else {
        Some(Sabor::Posix)
    };
    sabor == local && Path::new(candidato).exists()
}

fn caminhos_absolutos_velhos(valor: &Value, ignorar_raiz: &str, saida: &mut HashSet<String>) {
    match valor {
        Value::String(s) => {
            if s.len() > 3
                && s.len() < 500
                && sabor_caminho(s).is_some()
                && s != ignorar_raiz
                && !s.starts_with(&format!("{ignorar_raiz}/"))
                && !s.starts_with(&format!("{ignorar_raiz}\\"))
                && !existe_localmente(s)
            {
                saida.insert(s.clone());
            }
        }
        Value::Array(itens) => {
            for item in itens {
                caminhos_absolutos_velhos(item, ignorar_raiz, saida);
            }
        }
        Value::Object(map) => {
            for item in map.values() {
                caminhos_absolutos_velhos(item, ignorar_raiz, saida);
            }
        }
        _ => {}
    }
}

fn grupos_material(
    manifesto: &Value,
    runtime: &Path,
    entradas: &[Value],
) -> Vec<Value> {
    let mut contagens: Vec<(String, u64, u64, String)> = Vec::new();
    for entrada in entradas {
        if entrada.get("stored").and_then(Value::as_bool) == Some(false)
            || entrada.get("kind").and_then(Value::as_str) != Some("material")
        {
            continue;
        }
        let Some(caminho) = entrada.get("path").and_then(Value::as_str) else {
            continue;
        };
        let partes: Vec<&str> = caminho.split('/').collect();
        if partes.len() < 3 || partes[0] != "courses" {
            continue;
        }
        let base = format!("courses/{}", partes[1]);
        let item = contagens.iter_mut().find(|(b, _, _, _)| b == &base);
        match item {
            Some((_, arquivos, bytes, curso)) => {
                *arquivos += 1;
                *bytes += entrada.get("bytes").and_then(Value::as_u64).unwrap_or(0);
                if curso.is_empty() {
                    if let Some(c) = entrada.get("courseId").and_then(Value::as_str) {
                        *curso = c.to_string();
                    }
                }
            }
            None => {
                let curso = entrada
                    .get("courseId")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string();
                contagens.push((
                    base,
                    1,
                    entrada.get("bytes").and_then(Value::as_u64).unwrap_or(0),
                    curso,
                ));
            }
        }
    }
    let mut saida: Vec<Value> = Vec::new();
    let mut vistos: HashSet<String> = HashSet::new();
    if let Some(materiais) = manifesto.get("materials").and_then(Value::as_array) {
        for item in materiais {
            let Some(base) = item.get("archiveBase").and_then(Value::as_str) else {
                continue;
            };
            if base.is_empty() || !vistos.insert(base.to_string()) {
                continue;
            }
            let contagem = contagens
                .iter()
                .find(|(b, _, _, _)| b == base)
                .cloned()
                .unwrap_or_else(|| (base.to_string(), 0, 0, String::new()));
            let fonte_dir = item
                .get("sourceDir")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let fonte_real = item
                .get("sourceReal")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let mut froms: Vec<String> = Vec::new();
            for candidato in [&fonte_dir, &fonte_real] {
                if !candidato.is_empty() && !froms.contains(&&candidato.to_string()) {
                    froms.push((*candidato).to_string());
                }
            }
            let curso_id = {
                let do_item = item.get("courseId").and_then(Value::as_str).unwrap_or("");
                if !do_item.is_empty() {
                    do_item.to_string()
                } else {
                    contagem.3.clone()
                }
            };
            let nome = {
                let do_item = item.get("name").and_then(Value::as_str).unwrap_or("");
                if !do_item.is_empty() {
                    do_item.to_string()
                } else {
                    base.split('/').nth(1).unwrap_or("").to_string()
                }
            };
            let velho = !froms.is_empty() && !froms.iter().any(|f| existe_localmente(f));
            let desconhecido = froms.is_empty();
            saida.push(json!({
                "courseId": curso_id,
                "name": nome,
                "archiveBase": base,
                "from": if !fonte_dir.is_empty() { fonte_dir.clone() } else { fonte_real.clone() },
                "real": fonte_real,
                "froms": froms,
                "to": runtime.join(base).to_string_lossy(),
                "files": contagem.1,
                "bytes": contagem.2,
                "stale": velho,
                "unknown": desconhecido,
            }));
        }
    }
    for (base, arquivos, bytes, curso) in &contagens {
        if vistos.contains(base) {
            continue;
        }
        vistos.insert(base.clone());
        saida.push(json!({
            "courseId": curso,
            "name": base.split('/').nth(1).unwrap_or(""),
            "archiveBase": base,
            "from": "",
            "real": "",
            "froms": [],
            "to": runtime.join(base).to_string_lossy(),
            "files": arquivos,
            "bytes": bytes,
            "stale": false,
            "unknown": true,
        }));
    }
    saida
}

fn eh_binario_opencode(rel: &str) -> bool {
    // /^opencode\/[^/]+\/bin\/opencode(?:\.exe)?$/ fiel
    let partes: Vec<&str> = rel.split('/').collect();
    partes.len() == 4
        && partes[0] == "opencode"
        && !partes[1].is_empty()
        && partes[2] == "bin"
        && (partes[3] == "opencode" || partes[3] == "opencode.exe")
}

fn copiar_arquivo(de: &Path, para: &Path) -> Result<(), String> {
    if let Some(pai) = para.parent() {
        fs::create_dir_all(pai)
            .map_err(|e| format!("não foi possível criar {}: {e}", pai.display()))?;
    }
    fs::copy(de, para).map_err(|e| format!("não foi possível copiar {}: {e}", de.display()))?;
    Ok(())
}

fn copiar_via_temporario(de: &Path, para: &Path, sufixo: &str) -> Result<(), String> {
    if let Some(pai) = para.parent() {
        fs::create_dir_all(pai)
            .map_err(|e| format!("não foi possível criar {}: {e}", pai.display()))?;
    }
    let temporario = PathBuf::from(format!("{}.mesa-{sufixo}-{}", para.display(), std::process::id()));
    fs::copy(de, &temporario)
        .map_err(|e| format!("não foi possível copiar {}: {e}", de.display()))?;
    crate::config::renomear_com_retry(&temporario, para).map_err(|e| {
        let _ = fs::remove_file(&temporario);
        format!("não foi possível gravar {}: {e}", para.display())
    })
}

/* Guarda fiel do restore-config.cjs (B-01): os executáveis salvos
   (`claudePath`/`xournalPath`/`opencodePath` de executable-host.cjs, mais o
   legado `piPath`) voltam ao valor de antes — vazio continua vazio — na
   config restaurada; o `piPath` sai do arquivo final na fusão. É o que
   impede um snapshot forjado de plantar caminho de executável no disco. */
const CAMPOS_EXECUTAVEL: [&str; 4] = ["claudePath", "xournalPath", "opencodePath", "piPath"];

fn preservar_executaveis_salvos(restaurada: &Value, salva: Option<&Value>) -> Value {
    let mut proximo = restaurada.clone();
    if let Some(obj) = proximo.as_object_mut() {
        for campo in CAMPOS_EXECUTAVEL {
            let valor = salva
                .and_then(|s| s.get(campo))
                .and_then(Value::as_str)
                .unwrap_or("");
            obj.insert(campo.to_string(), json!(valor));
        }
    }
    proximo
}

fn texto_js(valor: &Value) -> String {
    match valor {
        Value::Null => String::new(),
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => n.to_string(),
        Value::String(s) => s.clone(),
        Value::Array(itens) => itens.iter().map(texto_js).collect::<Vec<_>>().join(","),
        Value::Object(_) => "[object Object]".to_string(),
    }
}

fn js_falsy(valor: &Value) -> bool {
    match valor {
        Value::Null => true,
        Value::Bool(b) => !*b,
        Value::Number(n) => n.as_f64().map(|f| f == 0.0).unwrap_or(false),
        Value::String(s) => s.is_empty(),
        _ => false,
    }
}

/// `stringFact` fiel (`desk/config.cjs:71`): valor truthy vira
/// `Some(String(valor))`; falsy (null, false, 0, "") vira `None`.
fn fato_texto(valor: Option<&Value>) -> Option<String> {
    match valor {
        None => None,
        Some(v) if js_falsy(v) => None,
        Some(v) => Some(texto_js(v)),
    }
}

fn fato_bool(valor: Option<&Value>) -> Option<bool> {
    match valor {
        Some(Value::Bool(b)) => Some(*b),
        _ => None,
    }
}

fn aparado_ou(fato: Option<String>, padrao: &str) -> String {
    let texto = fato.unwrap_or_else(|| padrao.to_string());
    let aparado = texto.trim().to_string();
    if aparado.is_empty() {
        padrao.to_string()
    } else {
        aparado
    }
}

fn nome_base(caminho: &str) -> String {
    let separadores: &[char] = if cfg!(windows) { &['/', '\\'] } else { &['/'] };
    let cortado = caminho.trim_end_matches(|c| separadores.contains(&c));
    cortado
        .rsplit(|c| separadores.contains(&c))
        .next()
        .unwrap_or_default()
        .to_string()
}

const PAINEL_0: (&str, &[&str], &str) = ("Enunciado", &["Limites"], "");
const PAINEL_1: (&str, &[&str], &str) = ("Formulário & apoio", &["Formul"], "Formulário");
const CAMPOS_FLAG_DESK: [&str; 11] = [
    "calculator", "xournal", "conferir", "refsToggle", "endDay", "studyContext",
    "notebookTab", "geogebraTab", "booksTab", "freeTab", "planTab",
];

fn painel_normalizado(painel: Option<&Value>, slot: (&str, &[&str], &str)) -> Value {
    let vazio = Value::Object(serde_json::Map::new());
    let obj = painel
        .and_then(Value::as_object)
        .unwrap_or_else(|| vazio.as_object().unwrap());
    let prefer: Vec<String> = obj
        .get("prefer")
        .and_then(Value::as_array)
        .map(|itens| {
            itens
                .iter()
                .map(|v| if js_falsy(v) { String::new() } else { texto_js(v) })
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect()
        })
        .unwrap_or_default();
    let prefer = if prefer.is_empty() {
        slot.1.iter().map(|s| s.to_string()).collect()
    } else {
        prefer
    };
    let toggle = fato_texto(obj.get("toggle"))
        .unwrap_or_else(|| slot.2.to_string())
        .trim()
        .to_string();
    json!({
        "label": aparado_ou(fato_texto(obj.get("label")), slot.0),
        "prefer": prefer,
        "toggle": toggle,
    })
}

fn desk_normalizado(bruto: Option<&Value>) -> Value {
    let vazio = Value::Object(serde_json::Map::new());
    let obj = bruto
        .and_then(Value::as_object)
        .unwrap_or_else(|| vazio.as_object().unwrap());
    let paineis_brutos: Vec<Value> = obj
        .get("panels")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let paineis: Vec<Value> = if paineis_brutos.is_empty() {
        vec![
            painel_normalizado(None, PAINEL_0),
            painel_normalizado(None, PAINEL_1),
        ]
    } else if paineis_brutos.len() == 1 {
        vec![painel_normalizado(Some(&paineis_brutos[0]), PAINEL_0)]
    } else {
        vec![
            painel_normalizado(Some(&paineis_brutos[0]), PAINEL_0),
            painel_normalizado(Some(&paineis_brutos[1]), PAINEL_1),
        ]
    };
    let mut desk = json!({
        "title": aparado_ou(fato_texto(obj.get("title")), "Summa"),
    });
    if let Some(desk_obj) = desk.as_object_mut() {
        for campo in CAMPOS_FLAG_DESK {
            let flag = fato_bool(obj.get(campo)).unwrap_or(true);
            desk_obj.insert(campo.to_string(), json!(flag));
        }
        // Por último, como o `fromDesk` fiel (`desk/config.cjs`): o arquivo sai com os mesmos bytes.
        desk_obj.insert("panels".to_string(), Value::Array(paineis));
    }
    desk
}

fn id_cru_curso(item: &Value) -> String {
    if let Some(id) = item.get("id") {
        if !js_falsy(id) {
            return texto_js(id).trim().to_string();
        }
    }
    let caminho = item.get("path").and_then(Value::as_str).unwrap_or("");
    nome_base(caminho).trim().to_string()
}

fn cursos_normalizados(bruto: Option<&Value>) -> Vec<Value> {
    let Some(lista) = bruto.and_then(Value::as_array) else {
        return Vec::new();
    };
    let mut cores: std::collections::HashMap<String, String> = std::collections::HashMap::new();
    for item in lista {
        let Some(cor_texto) = item.get("color").and_then(Value::as_str) else {
            continue;
        };
        let cor = cor_texto.trim().to_lowercase();
        let valida = cor.len() == 7
            && cor.starts_with('#')
            && cor[1..].chars().all(|c| c.is_ascii_hexdigit());
        if valida {
            let id = id_cru_curso(item);
            if !id.is_empty() {
                cores.insert(id, cor);
            }
        }
    }
    let mut mantidos: Vec<Value> = Vec::new();
    for item in lista {
        let obj = item.as_object();
        let buscar = |chave: &str| obj.and_then(|o| o.get(chave));
        let id_fato = fato_texto(buscar("id"));
        let caminho_texto = buscar("path").and_then(Value::as_str).unwrap_or("");
        let base_fato = if caminho_texto.is_empty() {
            None
        } else {
            Some(nome_base(caminho_texto))
        };
        let id = id_fato
            .clone()
            .or(base_fato)
            .unwrap_or_default()
            .trim()
            .to_string();
        let name = fato_texto(buscar("name"))
            .or(id_fato)
            .unwrap_or_default()
            .trim()
            .to_string();
        let path = fato_texto(buscar("path")).unwrap_or_default().trim().to_string();
        if id.is_empty() || path.is_empty() {
            continue;
        }
        let duplicado = mantidos.iter().any(|c| {
            c.get("id").and_then(Value::as_str) == Some(id.as_str())
                || c.get("path").and_then(Value::as_str) == Some(path.as_str())
        });
        if duplicado {
            continue;
        }
        let mut curso = json!({"id": id.clone(), "name": name, "path": path});
        if let Some(cor) = cores.get(&id) {
            if let Some(obj_curso) = curso.as_object_mut() {
                obj_curso.insert("color".to_string(), json!(cor));
            }
        }
        mantidos.push(curso);
    }
    mantidos
}

fn ocultos_normalizados(bruto: Option<&Value>) -> Vec<Value> {
    let Some(lista) = bruto.and_then(Value::as_array) else {
        return Vec::new();
    };
    let mut mantidos = Vec::new();
    for item in lista {
        /* Config antiga do porte gravava textos (`hiddenCourses: ["Matéria"]`):
           lê como `{id: texto, path: ""}` para não perder a lista; a gravação
           sai sempre no formato da 1.5.3 (`{id, path}`). */
        if let Value::String(texto) = item {
            let id = texto.trim().to_string();
            if !id.is_empty() {
                mantidos.push(json!({"id": id, "path": ""}));
            }
            continue;
        }
        let Some(obj) = item.as_object() else {
            continue;
        };
        let buscar = |chave: &str| obj.get(chave);
        let id = fato_texto(buscar("id")).unwrap_or_default().trim().to_string();
        let path = fato_texto(buscar("path")).unwrap_or_default().trim().to_string();
        if id.is_empty() && path.is_empty() {
            continue;
        }
        mantidos.push(json!({"id": id, "path": path}));
    }
    mantidos
}

/// `normalize` fiel (`desk/config.cjs:192`, decisões em `core/config.bend`):
/// coage tipos com `stringFact`, aplica os defaults do autor, filtra cursos
/// sem id/path e duplicados (o primeiro vence). Os seis paths do topo NÃO
/// são aparados (quirk do núcleo); `desk`, cursos e ocultas passam por trim.
fn normalizar_config_fiel(bruto: &Value) -> Value {
    let obj = bruto.as_object();
    let buscar = |chave: &str| obj.and_then(|o| o.get(chave));
    json!({
        "vaultPath": fato_texto(buscar("vaultPath")).unwrap_or_default(),
        "runtimePath": fato_texto(buscar("runtimePath")).unwrap_or_default(),
        "piPath": fato_texto(buscar("piPath")).unwrap_or_default(),
        "claudePath": fato_texto(buscar("claudePath")).unwrap_or_default(),
        "xournalPath": fato_texto(buscar("xournalPath")).unwrap_or_default(),
        "opencodePath": fato_texto(buscar("opencodePath")).unwrap_or_default(),
        "courses": cursos_normalizados(buscar("courses")),
        "hiddenCourses": ocultos_normalizados(buscar("hiddenCourses")),
        "desk": desk_normalizado(buscar("desk")),
    })
}

/// Fusão fiel: `{...bruto, ...normalize(conhecida)}` (`restore-config.cjs:67`)
/// com `desk` fundido por chave (painéis por índice) e `courses` por id, e
/// sem `piPath` no resultado. Extras do bruto ficam; a conhecida vence.
fn fundir_config_restaurada(bruto: &Value, conhecida: &Value) -> Value {
    let conhecida_normalizada = normalizar_config_fiel(conhecida);
    let conhecida = &conhecida_normalizada;
    let mut mesclada = bruto.as_object().cloned().unwrap_or_default();
    if let Some(obj) = conhecida.as_object() {
        for (chave, valor) in obj {
            mesclada.insert(chave.clone(), valor.clone());
        }
    }
    if bruto.get("desk").is_some() || conhecida.get("desk").is_some() {
        let mut desk = bruto
            .get("desk")
            .and_then(Value::as_object)
            .cloned()
            .unwrap_or_default();
        if let Some(desk_conhecida) = conhecida.get("desk").and_then(Value::as_object) {
            for (chave, valor) in desk_conhecida {
                desk.insert(chave.clone(), valor.clone());
            }
            let paineis_brutos = bruto
                .get("desk")
                .and_then(|d| d.get("panels"))
                .and_then(Value::as_array);
            if let Some(paineis) = conhecida
                .get("desk")
                .and_then(|d| d.get("panels"))
                .and_then(Value::as_array)
            {
                let fundidos: Vec<Value> = paineis
                    .iter()
                    .enumerate()
                    .map(|(i, painel)| {
                        let mut fundido = paineis_brutos
                            .and_then(|b| b.get(i))
                            .and_then(Value::as_object)
                            .cloned()
                            .unwrap_or_default();
                        if let Some(obj) = painel.as_object() {
                            for (chave, valor) in obj {
                                fundido.insert(chave.clone(), valor.clone());
                            }
                        }
                        Value::Object(fundido)
                    })
                    .collect();
                desk.insert("panels".to_string(), Value::Array(fundidos));
            }
        }
        mesclada.insert("desk".to_string(), Value::Object(desk));
    }
    if let Some(cursos) = conhecida.get("courses").and_then(Value::as_array) {
        let brutos = bruto.get("courses").and_then(Value::as_array);
        let fundidos: Vec<Value> = cursos
            .iter()
            .map(|curso| {
                let id = curso.get("id").and_then(Value::as_str).unwrap_or("");
                let mut fundido = brutos
                    .and_then(|b| {
                        b.iter()
                            .find(|item| item.get("id").and_then(Value::as_str).unwrap_or("") == id)
                    })
                    .and_then(Value::as_object)
                    .cloned()
                    .unwrap_or_default();
                if let Some(obj) = curso.as_object() {
                    for (chave, valor) in obj {
                        fundido.insert(chave.clone(), valor.clone());
                    }
                }
                Value::Object(fundido)
            })
            .collect();
        mesclada.insert("courses".to_string(), Value::Array(fundidos));
    }
    mesclada.remove("piPath");
    Value::Object(mesclada)
}

fn eh_link_simbolico(caminho: &Path) -> bool {
    fs::symlink_metadata(caminho).is_ok_and(|m| m.file_type().is_symlink())
}

/* Diário sem duplicar (fiel `find`/`includes` antes do push): `hash`
   presente = substituído, ausente = criado. */
fn registrar_no_diario(diario: &mut Value, rel: &str, hash: Option<&str>) {
    match hash {
        Some(hash) => {
            let ja = diario
                .get("replaced")
                .and_then(Value::as_array)
                .is_some_and(|a| {
                    a.iter()
                        .any(|i| i.get("path").and_then(Value::as_str) == Some(rel))
                });
            if !ja {
                if let Some(arr) = diario.get_mut("replaced").and_then(Value::as_array_mut) {
                    arr.push(json!({"path": rel, "sha256": hash}));
                }
            }
        }
        None => {
            let ja = diario
                .get("created")
                .and_then(Value::as_array)
                .is_some_and(|a| a.iter().any(|i| i.as_str() == Some(rel)));
            if !ja {
                if let Some(arr) = diario.get_mut("created").and_then(Value::as_array_mut) {
                    arr.push(json!(rel));
                }
            }
        }
    }
}

fn config_nav_diario(diario: &Value) -> bool {
    let em_substituidos = diario
        .get("replaced")
        .and_then(Value::as_array)
        .is_some_and(|a| {
            a.iter()
                .any(|i| i.get("path").and_then(Value::as_str) == Some("config.json"))
        });
    let em_criados = diario
        .get("created")
        .and_then(Value::as_array)
        .is_some_and(|a| a.iter().any(|i| i.as_str() == Some("config.json")));
    em_substituidos || em_criados
}

/* Escrita fiel da config mesclada: temporário 0600 (unix) e rename pelo
   caminho atômico único do projeto. */
fn escrever_config_0600(alvo: &Path, valor: &Value) -> Result<(), String> {
    let texto = format!("{}\n", serde_json::to_string_pretty(valor).unwrap_or_default());
    crate::config::gravar_atomico_privado(alvo, texto.as_bytes())
        .map_err(|e| format!("não foi possível gravar {}: {e}", alvo.display()))
}

/* Resultado da devolução da config externa: se a fusão gravou e os avisos
   das fases (textos fiéis já formatados), para quem chama juntar em
   `restoreWarnings` sem derrubar o restore inteiro. */
struct ResultadoConfigExterna {
    gravou: bool,
    avisos: Vec<String>,
}

/* Devolução da config externa com a guarda fiel do restore-config.cjs, em
   duas fases como a fiel: a fase 1 (devolução da config da versão,
   preservando os executáveis salvos) pode falhar virando aviso; a fase 2
   (remapeio dos grupos decididos na config atual + gravação da fusão com
   0600, sem `piPath`) roda FORA do try da fase 1 — falhou a devolução, a
   config atual ainda é remapeada e gravada. Se a gravação da fusão falhar
   depois da devolução, os bytes de antes da config voltam (rollback fiel);
   sem devolução, o arquivo fica como estava. */
fn restaurar_config_externa(
    runtime: &Path,
    staging: &Path,
    pre: &Path,
    diario: &mut Value,
    diario_arquivo: &Path,
    grupos: &[Value],
) -> ResultadoConfigExterna {
    let alvo = runtime.join("config.json");
    let mut avisos: Vec<String> = Vec::new();
    let fase1 = (|| -> Result<(Value, Option<Vec<u8>>, u32), String> {
    let staged = crate::zipmin::join_under(staging, "external/mesa-config.json")
        .map_err(|e| format!("Configurações pessoais preservadas: {e}"))?;
    let restaurada_bruta = ler_json_tolerante(&staged, 64 * 1024 * 1024)
        .filter(|v| v.is_object());
    let Some(restaurada_bruta) = restaurada_bruta else {
        return Err(
            "Configurações pessoais preservadas: configurações da versão ausentes ou ilegíveis"
                .to_string(),
        );
    };
    let antes_existe = fs::symlink_metadata(&alvo).is_ok() && alvo.exists();
    let antes_bytes: Option<Vec<u8>> = if antes_existe {
        match crate::config::ler_bytes_com_retry(&alvo) {
            Ok(bytes) => Some(bytes),
            Err(_) => {
                return Err(
                    "Configurações pessoais preservadas: configurações atuais ilegíveis: nada foi restaurado"
                        .to_string(),
                )
            }
        }
    } else {
        None
    };
    #[cfg(unix)]
    let antes_modo = {
        use std::os::unix::fs::PermissionsExt;
        fs::metadata(&alvo).map(|m| m.permissions().mode() & 0o777).unwrap_or(0)
    };
    #[cfg(not(unix))]
    let antes_modo: u32 = 0;
    // A salva fiel é o `readConfig` inicial já normalizado (`config.cjs`:
    // `readConfig` devolve `normalize(...)`); os executáveis preservados
    // saem dessa forma coagida, não do JSON cru de antes.
    let salva: Option<Value> = antes_bytes
        .as_deref()
        .and_then(|b| serde_json::from_slice::<Value>(b).ok())
        .filter(|v| v.is_object())
        .map(|v| normalizar_config_fiel(&v));
    if eh_link_simbolico(&alvo) {
        return Err(
            "Configurações pessoais preservadas: O destino autorizado é um link simbólico; devolução recusada."
                .to_string(),
        );
    }
    if !config_nav_diario(diario) {
        if alvo.exists() {
            let copia = crate::zipmin::join_under(pre, "config.json")
                .map_err(|e| format!("Configurações pessoais preservadas: {e}"))?;
            if !copia.exists() {
                copiar_arquivo(&alvo, &copia)
                    .map_err(|e| format!("Configurações pessoais preservadas: {e}"))?;
            }
            let (hash, _) = crate::zipmin::hash_arquivo(&copia)
                .map_err(|e| format!("Configurações pessoais preservadas: {e}"))?;
            registrar_no_diario(diario, "config.json", Some(&hash));
        } else {
            registrar_no_diario(diario, "config.json", None);
        }
        gravar_json(diario_arquivo, diario)
            .map_err(|e| format!("Configurações pessoais preservadas: {e}"))?;
    }
    copiar_via_temporario(
        &staged,
        &alvo,
        &format!("restore-config-{}", std::process::id()),
    )
    .map_err(|e| format!("Configurações pessoais preservadas: {e}"))?;
    // Como o `readConfig` pós-cópia fiel, a restaurada entra normalizada:
    // é sobre essa forma que o remapeio da fase 2 procura o curso por id.
    let restaurada_lida = ler_json_tolerante(&alvo, 64 * 1024 * 1024)
        .filter(|v| v.is_object())
        .unwrap_or(restaurada_bruta);
    let restaurada = normalizar_config_fiel(&restaurada_lida);
    let mut conhecida = preservar_executaveis_salvos(&restaurada, salva.as_ref());
    if let Some(obj) = conhecida.as_object_mut() {
        obj.insert(
            "runtimePath".to_string(),
            json!(runtime.to_string_lossy()),
        );
    }
    Ok((conhecida, antes_bytes, antes_modo))
    })();
    // Fase 2 fiel fora do try da fase 1 (`restore-config.cjs:49`): falhou a
    // devolução, a base do remapeio é a config atual (o `readConfig` inicial
    // fiel), e o aviso da fase 1 fica para o resultado.
    let (mut conhecida, restaurada_ok, antes_bytes, antes_modo) = match fase1 {
        Ok((conhecida, antes_bytes, antes_modo)) => (conhecida, true, antes_bytes, antes_modo),
        Err(aviso) => {
            avisos.push(aviso);
            let atual = ler_json_tolerante(&alvo, 64 * 1024 * 1024)
                .filter(|v| v.is_object())
                .unwrap_or_else(|| json!({}));
            (normalizar_config_fiel(&atual), false, None, 0)
        }
    };
    let mut mudou = restaurada_ok;
    for grupo in grupos {
        let curso = grupo.get("courseId").and_then(Value::as_str).unwrap_or("");
        let para = grupo.get("to").and_then(Value::as_str).unwrap_or("");
        if curso.is_empty() || !Path::new(para).is_absolute() || !Path::new(para).exists() {
            continue;
        }
        let de = grupo.get("from").and_then(Value::as_str).unwrap_or("");
        if !de.is_empty() {
            conhecida = remarpear_runtime(&conhecida, de, para);
        }
        if let Some(cursos) = conhecida.get_mut("courses").and_then(Value::as_array_mut) {
            let indice = cursos
                .iter()
                .position(|c| c.get("id").and_then(Value::as_str).unwrap_or("") == curso);
            match indice {
                Some(i) => {
                    if let Some(obj) = cursos[i].as_object_mut() {
                        obj.insert("path".to_string(), json!(para));
                    }
                }
                None => cursos.push(json!({
                    "id": curso,
                    "name": grupo.get("name").and_then(Value::as_str).unwrap_or(curso),
                    "path": para,
                })),
            }
        } else if let Some(obj) = conhecida.as_object_mut() {
            obj.insert(
                "courses".to_string(),
                json!([{"id": curso, "name": grupo.get("name").and_then(Value::as_str).unwrap_or(curso), "path": para}]),
            );
        }
        mudou = true;
    }
    if !mudou {
        return ResultadoConfigExterna { gravou: false, avisos };
    }
    let fusao = (|| -> Result<(), String> {
        if eh_link_simbolico(&alvo) {
            return Err("o arquivo de configurações é um link simbólico".to_string());
        }
        let mut bruto = ler_json_tolerante(&alvo, 64 * 1024 * 1024)
            .filter(|v| v.is_object())
            .unwrap_or_else(|| json!({}));
        for grupo in grupos {
            let de = grupo.get("from").and_then(Value::as_str).unwrap_or("");
            let para = grupo.get("to").and_then(Value::as_str).unwrap_or("");
            if !de.is_empty() && !para.is_empty() {
                bruto = remarpear_runtime(&bruto, de, para);
            }
        }
        let mesclada = fundir_config_restaurada(&bruto, &conhecida);
        escrever_config_0600(&alvo, &mesclada)
    })();
    if let Err(e) = fusao {
        if restaurada_ok {
            match &antes_bytes {
                Some(bytes) => {
                    let _ = crate::config::gravar_atomico_privado(&alvo, bytes);
                    #[cfg(unix)]
                    if antes_modo != 0 {
                        use std::os::unix::fs::PermissionsExt;
                        let _ = fs::set_permissions(
                            &alvo,
                            fs::Permissions::from_mode(antes_modo),
                        );
                    }
                }
                None => {
                    let _ = antes_modo;
                    let _ = fs::remove_file(&alvo);
                }
            }
        }
        avisos.push(format!(
            "Não foi possível atualizar as matérias nas configurações: {e}"
        ));
        return ResultadoConfigExterna { gravou: false, avisos };
    }
    ResultadoConfigExterna { gravou: true, avisos }
}

#[tauri::command]
pub async fn casca_copia_preparar(
    runtime: String,
    versao_id: String,
    plan_id: String,
) -> Result<Value, String> {
    crate::copia::fora_da_principal(move || preparar_comando(runtime, versao_id, plan_id)).await
}

fn preparar_comando(runtime: String, versao_id: String, plan_id: String) -> Result<Value, String> {
    let runtime_caminho = caminho_absoluto_texto(&runtime, "runtime")?;
    let plan_id = assert_plan_id(&plan_id)?;
    let runtime_real = assert_runtime_eh_casca(&runtime_caminho)?;
    // B1: a prévia lê sempre o destino guardado em mesa-backup.json; um
    // `destino` solto do renderer não existe mais neste contrato.
    let destino_caminho = crate::copia::destino_backup_host(&runtime_real)?;
    crate::copia::assert_destino_fora_runtime(&runtime_real, &destino_caminho)?;
    preparar_restauracao_host(&runtime_real, &destino_caminho, &versao_id, &plan_id)
}

/// Prepara o plano reservando o `plan_id` ANTES de tocar em staging/disco:
/// um `plan_id` repetido falha imediatamente sem apagar nem desregistrar o
/// plano legítimo anterior (B3). A reserva só é desfeita nos erros deste
/// próprio pedido.
fn preparar_restauracao_host(
    runtime_real: &Path,
    destino_caminho: &Path,
    versao_id: &str,
    plan_id: &str,
) -> Result<Value, String> {
    let plan_id = assert_plan_id(plan_id)?;
    let dir = dir_versao(destino_caminho, versao_id)?;
    let geracao = reservar_plano_host(&plan_id)?;
    let _trava = crate::copia::trava_backup();
    match preparar_restauracao_apos_reserva(runtime_real, &dir, versao_id, &plan_id) {
        Ok(plano) => {
            let fingerprint = fingerprint_plano(&plano);
            definir_fingerprint_plano_host(&plan_id, geracao, fingerprint);
            Ok(plano)
        }
        Err(e) => {
            esquecer_plano_host_se_geracao(&plan_id, geracao);
            let _ = fs::remove_dir_all(staging_dir(runtime_real, &plan_id));
            Err(e)
        }
    }
}

fn preparar_restauracao_apos_reserva(
    runtime_real: &Path,
    dir: &Path,
    versao_id: &str,
    plan_id: &str,
) -> Result<Value, String> {
    if !dir.exists() {
        return Err(format!("versão não encontrada: {versao_id}"));
    }
    let relatorio = conferir_versao(dir);
    if !relatorio.okay {
        return Err(format!("versão inválida: {}", relatorio.erros.join("; ")));
    }
    let manifesto = match ler_manifesto(dir) {
        Some(m) => m,
        None => return Err(format!("versão sem manifesto legível: {versao_id}")),
    };
    let staging = staging_dir(runtime_real, plan_id);
    let _ = fs::remove_dir_all(&staging);
    fs::create_dir_all(&staging)
        .map_err(|e| format!("falha ao preparar a restauração: {e}"))?;
    preparar_internos(
        runtime_real,
        dir,
        &manifesto,
        &staging,
        plan_id,
        versao_id,
    )
}

fn preparar_internos(
    runtime: &Path,
    dir: &Path,
    manifesto: &Value,
    staging: &Path,
    plan_id: &str,
    versao_id: &str,
) -> Result<Value, String> {
    let antigo_runtime = manifesto
        .get("runtime")
        .and_then(|r| r.get("path"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let de = if sabor_caminho(&antigo_runtime).is_some()
        && antigo_runtime != runtime.to_string_lossy()
    {
        antigo_runtime.clone()
    } else {
        String::new()
    };
    let entradas = manifesto
        .get("entries")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let grupos = grupos_material(manifesto, runtime, &entradas);
    let data_dir = dir.join("data");
    let mut realocados: Vec<String> = Vec::new();
    let mut velhos: HashSet<String> = HashSet::new();
    let mut substituidos: Vec<String> = Vec::new();
    let mut criados: Vec<String> = Vec::new();
    let mut preservados: Vec<Value> = Vec::new();
    let mut externos: Vec<String> = Vec::new();
    let mut pulados: Vec<String> = Vec::new();
    let mut bytes: u64 = 0;
    /* O backup da 1.5.3 entra no layout do porte, o do porte fica como está. */
    let da_153 = crate::copia::manifesto_da_153(manifesto);
    let destino_de = |rel: &str| -> String {
        if da_153 {
            crate::migracao_coleta::mapear_relativo_runtime(Path::new(rel))
                .to_string_lossy()
                .replace('\\', "/")
        } else {
            rel.to_string()
        }
    };
    let mapeados: HashSet<String> = entradas
        .iter()
        .filter_map(|e| e.get("path").and_then(Value::as_str))
        .filter(|rel| destino_de(rel) != *rel)
        .map(destino_de)
        .collect();
    for entrada in &entradas {
        if entrada.get("stored").and_then(Value::as_bool) == Some(false) {
            continue;
        }
        let Some(rel) = entrada.get("path").and_then(Value::as_str) else {
            continue;
        };
        if let Some(motivo) = runtime_exclusion(rel, "live") {
            if eh_binario_opencode(rel) {
                return Err(format!(
                    "versão recusada: {rel} é o binário do OpenCode que a captura exclui ({motivo}); a restauração não grava executável no runtime"
                ));
            }
            pulados.push(format!("{rel} ({motivo})"));
            continue;
        }
        let fonte = crate::zipmin::join_under(&data_dir, rel)?;
        if !fonte.exists() {
            return Err(format!("prévia inconsistente: falta {rel}"));
        }
        /* O nome da 1.5.3 vence um homônimo já no layout do porte. */
        if mapeados.contains(rel) {
            continue;
        }
        let origem_rel = rel;
        let rel = destino_de(rel);
        let rel = rel.as_str();
        let alvo = crate::zipmin::join_under(runtime, rel)?;
        let staged = crate::zipmin::join_under(staging, rel)?;
        copiar_arquivo(&fonte, &staged)?;
        let (hash, _) = crate::zipmin::hash_arquivo(&staged)?;
        let esperado = entrada.get("sha256").and_then(Value::as_str).unwrap_or("");
        if hash != esperado {
            return Err(format!("falha ao preparar {origem_rel} (hash diferente)"));
        }
        if !de.is_empty() && eh_relocatable(rel) {
            if let Some(bruto) = ler_json_tolerante(&staged, 64 * 1024 * 1024) {
                let proximo = remarpear_runtime(&bruto, &de, &runtime.to_string_lossy());
                let mut achados: HashSet<String> = HashSet::new();
                caminhos_absolutos_velhos(&proximo, &runtime.to_string_lossy(), &mut achados);
                velhos.extend(achados);
                if proximo != bruto {
                    gravar_json(&staged, &proximo)?;
                    realocados.push(rel.to_string());
                }
            }
        }
        let eh_link = fs::symlink_metadata(&alvo).is_ok_and(|m| m.file_type().is_symlink());
        if eh_link {
            preservados.push(json!({"path": rel, "reason": "link simbólico preservado (não restaurado)"}));
            continue;
        }
        bytes += entrada.get("bytes").and_then(Value::as_u64).unwrap_or(0);
        if entrada.get("kind").and_then(Value::as_str) == Some("external") {
            externos.push(rel.to_string());
        }
        if alvo.exists() {
            substituidos.push(rel.to_string());
        } else {
            criados.push(rel.to_string());
        }
    }
    let mut lojas: Vec<String> = Vec::new();
    let mut tem_desk = false;
    let mut tem_rascunhos = false;
    if da_153 {
        tem_desk = staging.join("estado.json").is_file();
        tem_rascunhos = ler_json_tolerante(&staging.join("pdf-drafts.json"), 64 * 1024 * 1024)
            .is_some_and(|v| v.is_object());
        let materias = ler_json_tolerante(&staging.join("external/mesa-config.json"), 64 * 1024 * 1024)
            .map(|c| crate::config::materias_da_config(&c))
            .unwrap_or_default();
        let antigo = Path::new(&antigo_runtime);
        let para = runtime.to_string_lossy();
        let log = crate::migracao_lojas::converter_backup(crate::migracao_lojas::Origem {
            pasta: staging,
            destino: runtime,
            mesa: antigo,
            runtime: antigo,
            remarpear: (!de.is_empty()).then_some((de.as_str(), para.as_ref())),
            materias,
        })?;
        for linha in log {
            crate::desklog::anexar(&para, "backup", &linha);
        }
        for rel in ["estado.json", "estudo/cards.json", "estudo/exam-rounds.json"] {
            if !staging.join(rel).is_file() {
                continue;
            }
            let alvo = crate::zipmin::join_under(runtime, rel)?;
            if eh_link_simbolico(&alvo) {
                preservados.push(json!({"path": rel, "reason": "link simbólico preservado (não restaurado)"}));
                substituidos.retain(|r| r != rel);
                criados.retain(|r| r != rel);
                continue;
            }
            lojas.push(rel.to_string());
            if substituidos.iter().chain(criados.iter()).any(|r| r == rel) {
                continue;
            }
            if alvo.exists() {
                substituidos.push(rel.to_string());
            } else {
                criados.push(rel.to_string());
            }
        }
    }
    let registro = ler_json_tolerante(&dir.join(crate::copia::EXCLUDED_NAME), 64 * 1024 * 1024);
    let mut avisos: Vec<String> = registro
        .as_ref()
        .and_then(|r| r.get("warnings"))
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(|w| w.as_str().map(str::to_string))
                .collect()
        })
        .unwrap_or_default();
    if !pulados.is_empty() {
        avisos.push(format!(
            "{} entrada(s) da versão que a captura exclui ficaram fora da restauração: {}",
            pulados.len(),
            pulados.join(", ")
        ));
    }
    if !realocados.is_empty() {
        avisos.push(format!(
            "caminhos do runtime antigo ({de}) foram ajustados para {}: {}",
            runtime.display(),
            realocados.join(", ")
        ));
    }
    if !velhos.is_empty() {
        avisos.push(format!(
            "{} caminho(s) absoluto(s) da versão não existem nesta máquina e ficaram como estavam; confira os materiais depois de restaurar",
            velhos.len()
        ));
    }
    if !preservados.is_empty() {
        let nomes: Vec<String> = preservados
            .iter()
            .filter_map(|p| p.get("path").and_then(Value::as_str).map(str::to_string))
            .collect();
        avisos.push(format!(
            "{} arquivo(s) do runtime são links simbólicos e foram preservados (não restaurados): {}",
            preservados.len(),
            nomes.join(", ")
        ));
    }
    // Prévia do material: arquivos que o remapeamento explícito tocaria.
    let mut mudancas_material: Vec<String> = Vec::new();
    for grupo in &grupos {
        let tem_origem = !grupo
            .get("from")
            .and_then(Value::as_str)
            .unwrap_or("")
            .is_empty();
        let tem_curso = !grupo
            .get("courseId")
            .and_then(Value::as_str)
            .unwrap_or("")
            .is_empty();
        if !tem_origem && !tem_curso {
            continue;
        }
        let mut prefixos: Vec<String> = grupo
            .get("froms")
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .filter_map(|v| v.as_str().map(str::to_string))
                    .collect()
            })
            .unwrap_or_default();
        if prefixos.is_empty() {
            if let Some(de_grupo) = grupo.get("from").and_then(Value::as_str) {
                if !de_grupo.is_empty() {
                    prefixos.push(de_grupo.to_string());
                }
            }
        }
        let para = grupo.get("to").and_then(Value::as_str).unwrap_or("").to_string();
        prefixos.retain(|p| p != &para);
        let curso_grupo = grupo
            .get("courseId")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        for rel in substituidos.iter().chain(criados.iter()) {
            if !eh_material_remap(rel) {
                continue;
            }
            if mudancas_material.contains(rel) {
                continue;
            }
            let staged = crate::zipmin::join_under(staging, rel)?;
            let Some(bruto) = ler_json_tolerante(&staged, 64 * 1024 * 1024) else {
                continue;
            };
            if prefixos
                .iter()
                .any(|p| caminho_tem_prefixo(&bruto, p, &para))
            {
                mudancas_material.push(rel.clone());
                continue;
            }
            if rel == "config.json"
                && !curso_grupo.is_empty()
                && bruto.get("courses").is_some_and(Value::is_array)
            {
                let toca = bruto
                    .get("courses")
                    .and_then(Value::as_array)
                    .map(|cursos| {
                        cursos.iter().any(|c| {
                            c.get("id").and_then(Value::as_str).unwrap_or("") == curso_grupo
                                && c.get("path").and_then(Value::as_str).unwrap_or("") != para
                        })
                    })
                    .unwrap_or(false);
                if toca {
                    mudancas_material.push(rel.clone());
                }
            }
        }
    }
    if !grupos.is_empty() {
        avisos.push(format!(
            "material de {} matéria(s) na versão: a cópia restaurada fica em {} e a pasta original não é tocada",
            grupos.len(),
            runtime.join("courses").display()
        ));
    }
    let velhos_grupos = grupos
        .iter()
        .filter(|g| g.get("stale").and_then(Value::as_bool) == Some(true))
        .count();
    if velhos_grupos > 0 {
        avisos.push(format!(
            "a pasta original de {velhos_grupos} matéria(s) não existe nesta máquina; o remapeamento automático aponta a matéria para a cópia restaurada"
        ));
    }
    let desconhecidos = grupos
        .iter()
        .filter(|g| g.get("unknown").and_then(Value::as_bool) == Some(true))
        .count();
    if desconhecidos > 0 {
        avisos.push(format!(
            "a versão não guarda a pasta de origem de {desconhecidos} matéria(s) (formato antigo); a matéria só aponta para a cópia restaurada se a pasta atual não existir"
        ));
    }
    if !mudancas_material.is_empty() {
        avisos.push(format!(
            "o remapeamento ajusta referências de material em: {}",
            mudancas_material.join(", ")
        ));
    }
    let plano = json!({
        "planId": plan_id,
        "snapshotId": versao_id,
        "staging": staging.to_string_lossy(),
        "runtime": runtime.to_string_lossy(),
        "snapshotCreated": manifesto.get("created").cloned().unwrap_or(Value::Null),
        "reason": manifesto.get("reason").cloned().unwrap_or(Value::Null),
        "bytes": bytes,
        "entries": substituidos.len() + criados.len(),
        "replaced": substituidos,
        "created": criados,
        "external": externos,
        "binariesIncluded": manifesto
            .get("policy")
            .and_then(|p| p.get("binaries"))
            .and_then(Value::as_str)
            == Some("include"),
        "excluded": registro
            .as_ref()
            .and_then(|r| r.get("excluded"))
            .cloned()
            .unwrap_or_else(|| json!([])),
        "preserved": preservados,
        "materials": grupos,
        "materialCourses": grupos
            .iter()
            .map(|g| json!({
                "courseId": g.get("courseId"),
                "name": g.get("name"),
                "path": g.get("to"),
                "from": g.get("from"),
            }))
            .collect::<Vec<_>>(),
        "materialsChanges": mudancas_material,
        "converted": {"stores": lojas, "desk": tem_desk, "drafts": tem_rascunhos},
        "warnings": avisos,
        "relocation": {"from": de, "to": runtime.to_string_lossy(), "files": realocados, "stale": velhos.iter().cloned().collect::<Vec<_>>()},
    });
    gravar_json(&plano_arquivo(runtime, plan_id), &plano)?;
    Ok(plano)
}

fn ler_plano(runtime: &Path, plan_id: &str) -> Result<(Value, String), String> {
    let plan_id = assert_plan_id(plan_id)?;
    let bruto = match ler_json_tolerante(&plano_arquivo(runtime, &plan_id), 64 * 1024 * 1024) {
        Some(v) => v,
        None => return Err(format!("prévia não encontrada: {plan_id}")),
    };
    let derivado = bruto
        .get("planId")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    if !eh_id_plano(&derivado) {
        return Err(format!("prévia inválida: {plan_id}"));
    }
    Ok((bruto, derivado))
}

fn lista_de(valor: &Value, chave: &str) -> Vec<String> {
    valor
        .get(chave)
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(|v| v.as_str().map(str::to_string))
                .collect()
        })
        .unwrap_or_default()
}

struct TextosConfirmacaoRestauracao {
    titulo: String,
    detalhe: String,
    confirmar: String,
    cancelar: String,
}

/// Textos fiéis `backup.restoreNative.*` no idioma resolvido do host. Os
/// valores interpolados passam pela mesma higiene de diálogo nativo de X1:
/// controles/bidi fora, espaços colapsados e teto de 200 caracteres.
fn textos_confirmacao_restauracao(plano: &Value, idioma: &str) -> TextosConfirmacaoRestauracao {
    let data_bruta = plano
        .get("snapshotCreated")
        .and_then(Value::as_str)
        .unwrap_or("");
    let snapshot_bruto = plano
        .get("snapshotId")
        .and_then(Value::as_str)
        .unwrap_or("");
    let data = crate::confirmacao_nativa::sanitizar_texto_dialogo(data_bruta)
        .chars()
        .take(10)
        .collect::<String>();
    let snapshot = crate::confirmacao_nativa::sanitizar_texto_dialogo(snapshot_bruto);
    let substituidos = lista_de(plano, "replaced").len();
    let criados = lista_de(plano, "created").len();
    if idioma == "en" {
        return TextosConfirmacaoRestauracao {
            titulo: "Restore this backup?".to_string(),
            detalhe: format!(
                "Version from {data} ({snapshot})\n{substituidos} replaced, {criados} new.\nCurrent state is kept in a copy made before restoring."
            ),
            confirmar: "Restore".to_string(),
            cancelar: "Cancel".to_string(),
        };
    }
    TextosConfirmacaoRestauracao {
        titulo: "Restaurar este backup?".to_string(),
        detalhe: format!(
            "Versão de {data} ({snapshot})\n{substituidos} substituído(s), {criados} novo(s).\nO estado atual fica guardado numa cópia de antes de restaurar."
        ),
        confirmar: "Restaurar".to_string(),
        cancelar: "Cancelar".to_string(),
    }
}

/// Confirmação nativa da restauração (opção b do Duet 21/12): o shim chama
/// este comando ANTES do `guarded`, com o `plan_id` preparado; o host mostra o
/// diálogo nativo fiel `backup.restoreNative.*` e só marca o consentimento de
/// uso único depois do "sim" explícito. Cancelar, Esc, fechar, ausência de
/// janela, erro ou corrida devolvem `false` sem marcar.
#[tauri::command]
pub async fn casca_copia_confirmar_restauracao(
    app: tauri::AppHandle,
    runtime: String,
    plan_id: String,
) -> Result<bool, String> {
    let runtime_caminho = caminho_absoluto_texto(&runtime, "runtime")?;
    let runtime_real = assert_runtime_eh_casca(&runtime_caminho)?;
    confirmar_restauracao_com_fonte(&runtime_real, plan_id, move |textos| async move {
        crate::confirmacao_nativa::confirmar_nativo_compartilhado(
            &app,
            &textos.titulo,
            &textos.detalhe,
            &textos.confirmar,
            &textos.cancelar,
        )
        .await
    })
    .await
}

/// Núcleo do diálogo de confirmação; a fonte é injetável só na costura de
/// teste, o comando IPC usa o diálogo nativo compartilhado. Captura a
/// geração/fingerprint do plano antes do diálogo e só marca o consentimento
/// no `true` explícito se o `plan_id` ainda apontar para o mesmo plano. Se o
/// plano foi cancelado e o mesmo `plan_id` re-preparado com outro snapshot
/// durante o diálogo, o "sim" não marca nada (corrida).
async fn confirmar_restauracao_com_fonte<F, Fut>(
    runtime_real: &Path,
    plan_id: String,
    confirmar: F,
) -> Result<bool, String>
where
    F: FnOnce(TextosConfirmacaoRestauracao) -> Fut,
    Fut: std::future::Future<Output = Result<bool, String>>,
{
    let plan_id = assert_plan_id(&plan_id)?;
    let Some((geracao_antes, fingerprint_antes)) = plano_host_atual(&plan_id) else {
        return Err(format!("prévia não encontrada: {plan_id}"));
    };
    if fingerprint_antes.is_empty() {
        return Ok(false);
    }
    let (plano, derivado) = match ler_plano(runtime_real, &plan_id) {
        Ok(valor) => valor,
        Err(erro) => {
            if plano_host_atual(&plan_id) == Some((geracao_antes, fingerprint_antes.clone())) {
                return Err(erro);
            }
            return Ok(false);
        }
    };
    if derivado != plan_id {
        return Err(format!("prévia inválida: {plan_id}"));
    }
    let fingerprint_lido = fingerprint_plano(&plano);
    if fingerprint_lido != fingerprint_antes {
        if plano_host_atual(&plan_id) == Some((geracao_antes, fingerprint_antes.clone())) {
            return Err(format!("prévia inválida: {plan_id}"));
        }
        return Ok(false);
    }
    let textos = textos_confirmacao_restauracao(&plano, crate::idioma_resolvido_do_processo());
    let confirmado = confirmar(textos).await?;
    if !confirmado {
        return Ok(false);
    }
    let Some((geracao_depois, fingerprint_depois)) = plano_host_atual(&plan_id) else {
        return Ok(false);
    };
    if geracao_depois != geracao_antes || fingerprint_depois != fingerprint_antes {
        return Ok(false);
    }
    let fingerprint_agora = match ler_plano(runtime_real, &plan_id) {
        Ok((plano_agora, derivado_agora)) if derivado_agora == plan_id => {
            fingerprint_plano(&plano_agora)
        }
        _ => return Ok(false),
    };
    if fingerprint_agora != fingerprint_antes {
        return Ok(false);
    }
    registrar_consentimento_restauracao(&plan_id, geracao_antes, &fingerprint_antes)?;
    Ok(true)
}

/// Apply consentido: exige o consentimento de uso único do `plan_id`, preso à
/// geração/fingerprint atuais do plano e com expiração, marcado por
/// `casca_copia_confirmar_restauracao`; sem ele recusa sem escrever nada.
/// Não abre diálogo nem roda a guarda extra de atividade recente (a 1.5.3 não
/// passa `recentMs` no apply).
fn aplicar_com_consentimento(
    runtime_real: &Path,
    plan_id: String,
    materials: Option<String>,
    restaurar_config: Option<bool>,
) -> Result<Value, String> {
    let plan_id = assert_plan_id(&plan_id)?;
    let Some((geracao_atual, fingerprint_registrado)) = plano_host_atual(&plan_id) else {
        return Err(format!("prévia não encontrada: {plan_id}"));
    };
    if fingerprint_registrado.is_empty() {
        return Err(format!("prévia não encontrada: {plan_id}"));
    }
    let (plano, derivado) = ler_plano(runtime_real, &plan_id)?;
    let fingerprint_atual = fingerprint_plano(&plano);
    if derivado != plan_id || fingerprint_atual != fingerprint_registrado {
        return Err(format!("restauração sem consentimento válido: {plan_id}"));
    }
    if !consumir_consentimento_restauracao(&plan_id, geracao_atual, &fingerprint_atual) {
        return Err(format!("restauração sem consentimento válido: {plan_id}"));
    }
    let _trava = crate::copia::trava_backup();
    let materiais = match materials.as_deref() {
        Some("remap") => "remap",
        Some("keep") => "keep",
        _ => "auto",
    };
    let aplicado = aplicar_internos(
        runtime_real,
        &plano,
        &derivado,
        materiais,
        restaurar_config.unwrap_or(false),
    )?;
    concluir_plano_aplicado(runtime_real, &plan_id, geracao_atual);
    Ok(aplicado)
}

#[tauri::command]
pub async fn casca_copia_aplicar(
    runtime: String,
    plan_id: String,
    materials: Option<String>,
    restaurar_config: Option<bool>,
) -> Result<Value, String> {
    let runtime_caminho = caminho_absoluto_texto(&runtime, "runtime")?;
    let runtime_real = assert_runtime_eh_casca(&runtime_caminho)?;
    crate::copia::fora_da_principal(move || {
        aplicar_com_consentimento(&runtime_real, plan_id, materials, restaurar_config)
    })
    .await
}

fn aplicar_internos(
    runtime: &Path,
    plano: &Value,
    plan_id: &str,
    materiais: &str,
    restaurar_config: bool,
) -> Result<Value, String> {
    let staging = staging_dir(runtime, plan_id);
    let pre = pre_dir(runtime, plan_id);
    let diario_arquivo = diario_arquivo(runtime, plan_id);
    let mut diario = json!({
        "planId": plan_id,
        "snapshotId": plano.get("snapshotId").cloned().unwrap_or(Value::Null),
        "started": agora_iso(),
        "replaced": [],
        "created": [],
        "finished": false,
        "error": "",
    });
    gravar_json(&diario_arquivo, &diario)?;
    let resultado = aplicar_passos(runtime, plano, plan_id, materiais, restaurar_config, &staging, &pre, &diario_arquivo, &mut diario);
    match resultado {
        Ok(saida) => Ok(saida),
        Err(causa) => {
            let destrutivo = rollback_interno(runtime, plan_id);
            let rollback_ok =
                destrutivo.get("ok").and_then(Value::as_bool) == Some(true);
            let detalhe = destrutivo
                .get("error")
                .and_then(Value::as_str)
                .unwrap_or("");
            Err(frase_falha_restauracao(&causa, rollback_ok, detalhe))
        }
    }
}

/* Frases fiéis `err.backup.restoreRolledBack`/`restoreRollbackPartial`
   (pt-BR) do backup.cjs:307, as mesmas que a tabela do porte guarda em
   backup-textos.mjs. */
fn frase_falha_restauracao(causa: &str, rollback_ok: bool, detalhe_rollback: &str) -> String {
    if rollback_ok {
        format!("restauração falhou e foi revertida: {causa}")
    } else {
        format!(
            "restauração falhou e foi revertida: {causa} (rollback incompleto: {detalhe_rollback})"
        )
    }
}

fn aplicar_passos(
    runtime: &Path,
    plano: &Value,
    plan_id: &str,
    materiais: &str,
    restaurar_config: bool,
    staging: &Path,
    pre: &Path,
    diario_arquivo: &Path,
    diario: &mut Value,
) -> Result<Value, String> {
    let substituidos = lista_de(plano, "replaced");
    let criados = lista_de(plano, "created");
    let grupos = plano
        .get("materials")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let mut remapeadas: Vec<Value> = Vec::new();
    for grupo in &grupos {
        let stale = grupo.get("stale").and_then(Value::as_bool) == Some(true);
        let remapear_textos = materiais == "remap" || (materiais != "keep" && stale);
        let mut prefixos: Vec<String> = grupo
            .get("froms")
            .and_then(Value::as_array)
            .map(|a| a.iter().filter_map(|v| v.as_str().map(str::to_string)).collect())
            .unwrap_or_default();
        if prefixos.is_empty() {
            if let Some(de) = grupo.get("from").and_then(Value::as_str) {
                if !de.is_empty() {
                    prefixos.push(de.to_string());
                }
            }
        }
        let para = grupo.get("to").and_then(Value::as_str).unwrap_or("").to_string();
        prefixos.retain(|p| p != &para);
        let curso = grupo.get("courseId").and_then(Value::as_str).unwrap_or("").to_string();
        let mut mudou = false;
        for rel in substituidos.iter().chain(criados.iter()) {
            if !eh_material_remap(rel) {
                continue;
            }
            let staged = crate::zipmin::join_under(staging, rel)?;
            let Some(mut bruto) = ler_json_tolerante(&staged, 64 * 1024 * 1024) else {
                continue;
            };
            let original = bruto.clone();
            if remapear_textos {
                for prefixo in &prefixos {
                    bruto = remarpear_runtime(&bruto, prefixo, &para);
                }
            }
            if rel == "config.json" && !curso.is_empty() {
                if let Some(cursos) = bruto.get("courses").and_then(Value::as_array).cloned() {
                    let mut novos: Vec<Value> = Vec::new();
                    for curso_item in &cursos {
                        let id_curso = curso_item.get("id").and_then(Value::as_str).unwrap_or("");
                        let caminho_curso =
                            curso_item.get("path").and_then(Value::as_str).unwrap_or("");
                        if id_curso != curso || caminho_curso == para {
                            novos.push(curso_item.clone());
                            continue;
                        }
                        let deve = materiais == "remap"
                            || (materiais != "keep"
                                && (stale
                                    || caminho_curso.is_empty()
                                    || !Path::new(caminho_curso).exists()));
                        if deve {
                            let mut copia = curso_item.clone();
                            if let Some(obj) = copia.as_object_mut() {
                                obj.insert("path".to_string(), json!(para));
                            }
                            novos.push(copia);
                        } else {
                            novos.push(curso_item.clone());
                        }
                    }
                    if let Some(obj) = bruto.as_object_mut() {
                        obj.insert("courses".to_string(), Value::Array(novos));
                    }
                }
            }
            if bruto != original {
                gravar_json(&staged, &bruto)?;
                mudou = true;
            }
        }
        let decidido = remapear_textos
            && !curso.is_empty()
            && grupo.get("files").and_then(Value::as_u64).unwrap_or(0) > 0;
        if mudou || decidido {
            remapeadas.push(json!({
                "courseId": curso,
                "name": grupo.get("name").cloned().unwrap_or(Value::Null),
                "from": grupo.get("from").cloned().unwrap_or(Value::Null),
                "to": grupo.get("to").cloned().unwrap_or(Value::Null),
            }));
        }
    }
    if let Some(convertidas) = plano.get("converted") {
        crate::migracao_lojas::completar_com_atual(
            runtime,
            staging,
            &lista_de(convertidas, "stores"),
            convertidas.get("desk").and_then(Value::as_bool) == Some(true),
            convertidas.get("drafts").and_then(Value::as_bool) == Some(true),
        )?;
    }
    let mut escritos: Vec<String> = Vec::new();
    for rel in substituidos.iter().chain(criados.iter()) {
        let staged = crate::zipmin::join_under(staging, rel)?;
        let alvo = crate::zipmin::join_under(runtime, rel)?;
        if !staged.exists() {
            return Err(format!("staging perdido para {rel}"));
        }
        if alvo.exists() {
            let copia = crate::zipmin::join_under(pre, rel)?;
            copiar_arquivo(&alvo, &copia)?;
            let (hash, _) = crate::zipmin::hash_arquivo(&copia)?;
            registrar_no_diario(diario, rel, Some(&hash));
            gravar_json(diario_arquivo, diario)?;
        } else {
            registrar_no_diario(diario, rel, None);
            gravar_json(diario_arquivo, diario)?;
        }
        copiar_via_temporario(&staged, &alvo, &format!("restore-{}", std::process::id()))?;
        escritos.push(rel.clone());
    }
    /* Devolução opcional da configuração externa (`restoreConfig` fiel):
       a guarda em `restaurar_config_externa` preserva os executáveis
       salvos e transforma qualquer falha em aviso — o restore principal
       já aplicado não volta atrás por causa da config. */
    let externos = lista_de(plano, "external");
    let mut avisos_config: Vec<String> = Vec::new();
    if restaurar_config && externos.iter().any(|e| e == "external/mesa-config.json") {
        let resultado = restaurar_config_externa(runtime, staging, pre, diario, diario_arquivo, &remapeadas);
        avisos_config.extend(resultado.avisos);
        if resultado.gravou {
            escritos.push("config.json".to_string());
        }
    }
    if let Some(obj) = diario.as_object_mut() {
        obj.insert("finished".to_string(), json!(true));
        obj.insert("finishedAt".to_string(), json!(agora_iso()));
    }
    gravar_json(diario_arquivo, diario)?;
    let materiais_saida: Vec<Value> = grupos
        .iter()
        .map(|g| {
            json!({
                "courseId": g.get("courseId").cloned().unwrap_or(Value::Null),
                "name": g.get("name").cloned().unwrap_or(Value::Null),
                "from": g.get("from").cloned().unwrap_or(Value::Null),
                "to": g.get("to").cloned().unwrap_or(Value::Null),
                "files": g.get("files").cloned().unwrap_or(Value::Null),
                "stale": g.get("stale").cloned().unwrap_or(Value::Null),
            })
        })
        .collect();
    let material_cursos: Vec<Value> = grupos
        .iter()
        .map(|g| {
            json!({
                "courseId": g.get("courseId").cloned().unwrap_or(Value::Null),
                "name": g.get("name").cloned().unwrap_or(Value::Null),
                "path": g.get("to").cloned().unwrap_or(Value::Null),
                "from": g.get("from").cloned().unwrap_or(Value::Null),
            })
        })
        .collect();
    Ok(json!({
        "applied": true,
        "planId": plan_id,
        "snapshotId": plano.get("snapshotId").cloned().unwrap_or(Value::Null),
        "written": escritos.len(),
        "backupOfReplaced": if substituidos.is_empty() { String::new() } else { pre.to_string_lossy().into_owned() },
        "external": plano.get("external").cloned().unwrap_or_else(|| json!([])),
        "materials": materiais_saida,
        "materialCourses": material_cursos,
        "materialsRemapped": remapeadas,
        "restoreWarnings": avisos_config,
    }))
}

fn rollback_interno(runtime: &Path, plan_id: &str) -> Value {
    let diario_arquivo = diario_arquivo(runtime, plan_id);
    let diario = match ler_json_tolerante(&diario_arquivo, 64 * 1024 * 1024) {
        Some(d) => d,
        None => return json!({"ok": false, "error": format!("diário não encontrado: {plan_id}")}),
    };
    let pre = pre_dir(runtime, plan_id);
    let mut restaurados = 0u64;
    let mut removidos = 0u64;
    let substituidos = diario
        .get("replaced")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    for item in &substituidos {
        let Some(rel) = item.get("path").and_then(Value::as_str) else {
            continue;
        };
        let Ok(copia) = crate::zipmin::join_under(&pre, rel) else {
            continue;
        };
        let Ok(alvo) = crate::zipmin::join_under(runtime, rel) else {
            continue;
        };
        if !copia.exists() {
            continue;
        }
        if let Err(e) = copiar_via_temporario(&copia, &alvo, &format!("rollback-{}", std::process::id())) {
            return json!({"ok": false, "error": e, "planId": plan_id, "restored": restaurados, "removed": removidos});
        }
        restaurados += 1;
    }
    let criados = diario
        .get("created")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    for item in &criados {
        let Some(rel) = item.as_str() else { continue };
        if let Ok(alvo) = crate::zipmin::join_under(runtime, rel) {
            let _ = fs::remove_file(&alvo);
        }
        removidos += 1;
    }
    let _ = fs::remove_file(&diario_arquivo);
    let _ = fs::remove_dir_all(&pre);
    json!({"ok": true, "planId": plan_id, "restored": restaurados, "removed": removidos})
}

#[tauri::command]
pub async fn casca_copia_cancelar(runtime: String, plan_id: String) -> Result<Value, String> {
    let runtime_caminho = caminho_absoluto_texto(&runtime, "runtime")?;
    let plan_id = assert_plan_id(&plan_id)?;
    let runtime_real = assert_runtime_eh_casca(&runtime_caminho)?;
    crate::copia::fora_da_principal(move || {
        /* Uma restauração em curso lê desta pasta: apagá-la espera a vez. */
        let _trava = crate::copia::trava_backup();
        drop_plan(&runtime_real, &plan_id);
        Ok(json!({"cancelled": true, "planId": plan_id}))
    })
    .await
}

#[tauri::command]
pub async fn casca_copia_recuperar(runtime: String) -> Result<Value, String> {
    let runtime_caminho = caminho_absoluto_texto(&runtime, "runtime")?;
    let runtime_real = assert_runtime_eh_casca(&runtime_caminho)?;
    crate::copia::fora_da_principal(move || {
        let _trava = crate::copia::trava_backup();
        Ok(json!(recuperar_pendentes(&runtime_real)))
    })
    .await
}

/// `recoverRestore` no boot (`boot-host.mts:69-72` da 1.5.3): desfaz a
/// restauração interrompida antes da primeira leitura do estado. Devolve
/// quantas desfez; se alguma falhar, o app não pode abrir sobre a mistura.
pub fn recuperar_no_boot(runtime: &Path) -> Result<usize, String> {
    let recuperados = recuperar_pendentes(runtime);
    match recuperados.iter().find(|r| r["ok"] != json!(true)) {
        Some(falha) => Err(falha["error"].as_str().unwrap_or_default().to_string()),
        None => Ok(recuperados.len()),
    }
}

fn recuperar_pendentes(runtime_real: &Path) -> Vec<Value> {
    let diario_dir = estado_dir(runtime_real).join("journal");
    let mut recuperados: Vec<Value> = Vec::new();
    let Ok(entradas) = fs::read_dir(&diario_dir) else {
        return recuperados;
    };
    let mut nomes: Vec<String> = entradas
        .filter_map(|e| e.ok())
        .filter_map(|e| e.file_name().into_string().ok())
        .filter(|n| n.ends_with(".json"))
        .collect();
    nomes.sort();
    for nome in nomes {
        let Some(diario) = ler_json_tolerante(&diario_dir.join(&nome), 64 * 1024 * 1024) else {
            continue;
        };
        if diario.get("finished").and_then(Value::as_bool) == Some(true) {
            continue;
        }
        let plan_id = diario
            .get("planId")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        if !eh_id_plano(&plan_id) {
            continue;
        }
        let mut resultado = rollback_interno(runtime_real, &plan_id);
        if let Some(obj) = resultado.as_object_mut() {
            obj.insert("planId".to_string(), json!(plan_id));
        }
        recuperados.push(resultado);
    }
    recuperados
}

#[cfg(test)]
#[path = "restauracao_153_testes.rs"]
mod testes_backup_153;

#[cfg(test)]
#[path = "restauracao_caderno_testes.rs"]
mod testes_caderno_r3;

#[cfg(test)]
mod testes_revisor_restauracao {
    use super::*;

    fn dir_temporario_revisor(rotulo: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join(format!(
            "summa-revisor-{rotulo}-{}-{nanos}",
            std::process::id()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn gravar_texto(caminho: &Path, texto: &str) {
        if let Some(pai) = caminho.parent() {
            fs::create_dir_all(pai).unwrap();
        }
        fs::write(caminho, texto).unwrap();
    }

    fn ler_json(caminho: &Path) -> Value {
        serde_json::from_str(&fs::read_to_string(caminho).unwrap()).unwrap()
    }

    fn aplicar_passo_teste(
        runtime: &Path,
        plano: &Value,
        plan_id: &str,
    ) -> Result<Value, String> {
        let staging = staging_dir(runtime, plan_id);
        let pre = pre_dir(runtime, plan_id);
        let diario_arquivo = diario_arquivo(runtime, plan_id);
        let mut diario = json!({
            "planId": plan_id, "snapshotId": "snap-revisor",
            "started": "2026-01-01T00:00:00.000Z",
            "replaced": [], "created": [], "finished": false, "error": "",
        });
        aplicar_passos(
            runtime, plano, plan_id, "auto", true, &staging, &pre, &diario_arquivo,
            &mut diario,
        )
    }


    fn gravar_plano_registrado_com(runtime: &Path, plan_id: &str, snapshot_id: &str) {
        let plano = json!({
            "planId": plan_id,
            "snapshotId": snapshot_id,
            "snapshotCreated": "2026-01-01T00:00:00.000Z",
            "replaced": ["alvo.txt"],
            "created": ["novo.txt"],
            "external": [],
            "materials": [],
        });
        gravar_json(&plano_arquivo(runtime, plan_id), &plano).unwrap();
        registrar_plano_host(plan_id, &fingerprint_plano(&plano)).unwrap();
    }

    fn gravar_plano_registrado(runtime: &Path, plan_id: &str) {
        gravar_plano_registrado_com(runtime, plan_id, "snap-20260101T000000000Z-abc123");
    }

    fn confirmar_plano_teste(runtime: &Path, plan_id: &str) {
        let confirmado = tauri::async_runtime::block_on(confirmar_restauracao_com_fonte(
            runtime,
            plan_id.to_string(),
            |_| async { Ok::<bool, String>(true) },
        ))
        .unwrap();
        assert!(confirmado, "confirmação de teste do plano {plan_id}");
    }

    #[test]
    fn c1_aplicar_sem_consentimento_nao_escreve_nada() {
        let runtime = dir_temporario_revisor("c1-sem-consentimento");
        let plan_id = "plan-1700000000000-c1a001";
        gravar_plano_registrado(&runtime, plan_id);
        gravar_texto(&runtime.join("alvo.txt"), "intocado");
        let erro = aplicar_com_consentimento(&runtime, plan_id.to_string(), None, None).unwrap_err();
        assert_eq!(erro, format!("restauração sem consentimento válido: {plan_id}"));
        assert_eq!(fs::read_to_string(runtime.join("alvo.txt")).unwrap(), "intocado");
        assert!(!runtime.join("novo.txt").exists());
        assert!(!diario_arquivo(&runtime, plan_id).exists());
        assert!(!pre_dir(&runtime, plan_id).exists());
        assert!(plano_host_registrado(plan_id), "sem consentimento o plano segue registrado");
        esquecer_plano_host(plan_id);
        let _ = fs::remove_dir_all(&runtime);
    }

    #[test]
    fn c1_plan_id_inventado_recusado() {
        let runtime = dir_temporario_revisor("c1-plan-inventado");
        let plan_id = "plan-1700000000000-c1b002";
        let erro = aplicar_com_consentimento(&runtime, plan_id.to_string(), None, None).unwrap_err();
        assert_eq!(erro, format!("prévia não encontrada: {plan_id}"));
        let erro_confirmar = tauri::async_runtime::block_on(confirmar_restauracao_com_fonte(
            &runtime,
            plan_id.to_string(),
            |_| async { Ok::<bool, String>(true) },
        ))
        .unwrap_err();
        assert_eq!(erro_confirmar, format!("prévia não encontrada: {plan_id}"));
        let _ = fs::remove_dir_all(&runtime);
    }

    #[test]
    fn c1_cancelamento_do_dialogo_cancela_sem_mutacao() {
        let runtime = dir_temporario_revisor("c1-dialogo-cancela");
        let plan_id = "plan-1700000000000-c1d001";
        gravar_plano_registrado(&runtime, plan_id);
        gravar_texto(&runtime.join("alvo.txt"), "intocado");
        let plano_antes = fs::read_to_string(plano_arquivo(&runtime, plan_id)).unwrap();
        let (geracao, fingerprint) = plano_host_atual(plan_id).expect("plano registrado");
        let confirmado = tauri::async_runtime::block_on(confirmar_restauracao_com_fonte(
            &runtime,
            plan_id.to_string(),
            |_| async { Ok::<bool, String>(false) },
        ))
        .unwrap();
        assert!(!confirmado, "cancelar no diálogo devolve false");
        let erro = aplicar_com_consentimento(&runtime, plan_id.to_string(), None, None).unwrap_err();
        assert_eq!(erro, format!("restauração sem consentimento válido: {plan_id}"));
        assert!(
            !consumir_consentimento_restauracao(plan_id, geracao, &fingerprint),
            "cancelar não marca consentimento"
        );
        let erro_fonte = tauri::async_runtime::block_on(confirmar_restauracao_com_fonte(
            &runtime,
            plan_id.to_string(),
            |_| async { Err::<bool, String>("falha do diálogo".to_string()) },
        ))
        .unwrap_err();
        assert_eq!(erro_fonte, "falha do diálogo");
        assert!(
            !consumir_consentimento_restauracao(plan_id, geracao, &fingerprint),
            "erro do diálogo não marca consentimento"
        );
        assert_eq!(fs::read_to_string(runtime.join("alvo.txt")).unwrap(), "intocado");
        assert!(!runtime.join("novo.txt").exists());
        assert!(!diario_arquivo(&runtime, plan_id).exists());
        assert!(!pre_dir(&runtime, plan_id).exists());
        assert_eq!(
            fs::read_to_string(plano_arquivo(&runtime, plan_id)).unwrap(),
            plano_antes,
            "cancelar/erro não mexe no plano"
        );
        assert!(plano_host_registrado(plan_id));
        esquecer_plano_host(plan_id);
        let _ = fs::remove_dir_all(&runtime);
    }

    #[test]
    fn c1_consentimento_uso_unico_preso_ao_plano_e_expira() {
        let plano_a = "plan-1700000000000-d1a001";
        let plano_b = "plan-1700000000000-d1b002";
        let geracao = 7;
        let fingerprint = "snap-20260101T000000000Z-abc123:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        let agora = Instant::now();
        registrar_consentimento_restauracao_em(plano_a, geracao, fingerprint, agora).unwrap();
        assert!(
            !consumir_consentimento_restauracao_em(plano_b, geracao, fingerprint, agora),
            "preso ao plan_id"
        );
        assert!(
            !consumir_consentimento_restauracao_em(plano_a, geracao + 1, fingerprint, agora),
            "geração diferente não consome"
        );
        assert!(
            !consumir_consentimento_restauracao_em(
                plano_a,
                geracao,
                "outro:0000000000000000000000000000000000000000000000000000000000000000",
                agora
            ),
            "fingerprint diferente não consome"
        );
        assert!(
            consumir_consentimento_restauracao_em(plano_a, geracao, fingerprint, agora),
            "primeiro uso consome"
        );
        assert!(
            !consumir_consentimento_restauracao_em(plano_a, geracao, fingerprint, agora),
            "uso único"
        );

        registrar_consentimento_restauracao_em(plano_a, geracao, fingerprint, agora).unwrap();
        let expirado = agora + TTL_CONSENTIMENTO_RESTAURACAO + Duration::from_millis(1);
        assert!(
            !consumir_consentimento_restauracao_em(plano_a, geracao, fingerprint, expirado),
            "expira passado o TTL"
        );
        assert!(
            !consumir_consentimento_restauracao_em(plano_a, geracao, fingerprint, agora),
            "expirado já foi descartado"
        );

        registrar_consentimento_restauracao_em(plano_a, geracao, fingerprint, agora).unwrap();
        let dentro = agora + TTL_CONSENTIMENTO_RESTAURACAO - Duration::from_millis(1);
        assert!(
            consumir_consentimento_restauracao_em(plano_a, geracao, fingerprint, dentro),
            "dentro do TTL vale"
        );
    }

    #[test]
    fn c1_confirmar_marca_consentimento_e_apply_consome_uma_vez() {
        let runtime = dir_temporario_revisor("c1-confirma-aplica");
        let plan_id = "plan-1700000000000-d2c003";
        gravar_plano_registrado(&runtime, plan_id);
        let staging = staging_dir(&runtime, plan_id);
        gravar_texto(&staging.join("alvo.txt"), "restaurado");
        gravar_texto(&staging.join("novo.txt"), "novo");
        gravar_texto(&runtime.join("alvo.txt"), "antigo");
        confirmar_plano_teste(&runtime, plan_id);
        let aplicado = aplicar_com_consentimento(&runtime, plan_id.to_string(), None, None).unwrap();
        assert_eq!(aplicado["applied"], json!(true));
        assert_eq!(fs::read_to_string(runtime.join("alvo.txt")).unwrap(), "restaurado");
        assert_eq!(fs::read_to_string(runtime.join("novo.txt")).unwrap(), "novo");
        assert_eq!(
            fs::read_to_string(pre_dir(&runtime, plan_id).join("alvo.txt")).unwrap(),
            "antigo"
        );
        assert!(!plano_host_registrado(plan_id));
        let _ = fs::remove_dir_all(&runtime);
    }

    #[test]
    fn c1_apply_consome_consentimento_uma_vez_mesmo_falhando() {
        let runtime = dir_temporario_revisor("c1-consentimento-falha");
        let plan_id = "plan-1700000000000-d3d004";
        gravar_plano_registrado(&runtime, plan_id);
        confirmar_plano_teste(&runtime, plan_id);
        let erro = aplicar_com_consentimento(&runtime, plan_id.to_string(), None, None).unwrap_err();
        assert!(erro.contains("staging perdido"), "erro do apply sem staging: {erro}");
        assert!(plano_host_registrado(plan_id), "falha do apply não desregistra o plano");
        let erro2 = aplicar_com_consentimento(&runtime, plan_id.to_string(), None, None).unwrap_err();
        assert_eq!(erro2, format!("restauração sem consentimento válido: {plan_id}"));
        esquecer_plano_host(plan_id);
        let _ = fs::remove_dir_all(&runtime);
    }

    #[test]
    fn c1_apply_recusa_consentimento_de_outro_plano() {
        let runtime = dir_temporario_revisor("c1-consentimento-outro");
        let plano_a = "plan-1700000000000-d4a005";
        let plano_b = "plan-1700000000000-d4b006";
        gravar_plano_registrado(&runtime, plano_a);
        gravar_plano_registrado(&runtime, plano_b);
        confirmar_plano_teste(&runtime, plano_a);
        let erro = aplicar_com_consentimento(&runtime, plano_b.to_string(), None, None).unwrap_err();
        assert_eq!(erro, format!("restauração sem consentimento válido: {plano_b}"));
        let (geracao_a, fingerprint_a) = plano_host_atual(plano_a).expect("plano A registrado");
        assert!(
            consumir_consentimento_restauracao(plano_a, geracao_a, &fingerprint_a),
            "o consentimento do plano A continua válido"
        );
        esquecer_plano_host(plano_a);
        esquecer_plano_host(plano_b);
        let _ = fs::remove_dir_all(&runtime);
    }

    #[test]
    fn c1_confirmar_nao_marca_plano_cancelado_e_repreparado_durante_dialogo() {
        let runtime = dir_temporario_revisor("c1-corrida-repreparo");
        let plan_id = "plan-1700000000000-e6e008";
        gravar_plano_registrado_com(&runtime, plan_id, "snap-20260101T000000000Z-s1");
        gravar_texto(&runtime.join("alvo.txt"), "intocado");
        let runtime_dialogo = runtime.clone();
        let plan_id_dialogo = plan_id.to_string();
        let confirmado = tauri::async_runtime::block_on(confirmar_restauracao_com_fonte(
            &runtime,
            plan_id.to_string(),
            move |_| async move {
                // Enquanto o diálogo de S1 está aberto: cancela P (drop_plan)
                // e re-prepara o mesmo plan_id com outro snapshot S2.
                drop_plan(&runtime_dialogo, &plan_id_dialogo);
                gravar_plano_registrado_com(
                    &runtime_dialogo,
                    &plan_id_dialogo,
                    "snap-20260102T000000000Z-s2",
                );
                gravar_texto(
                    &staging_dir(&runtime_dialogo, &plan_id_dialogo).join("alvo.txt"),
                    "restaurado-s2",
                );
                Ok::<bool, String>(true)
            },
        ))
        .unwrap();
        assert!(
            !confirmado,
            "geração/fingerprint mudou durante o diálogo: o sim não marca o plano novo"
        );
        let erro = aplicar_com_consentimento(&runtime, plan_id.to_string(), None, None).unwrap_err();
        assert_eq!(erro, format!("restauração sem consentimento válido: {plan_id}"));
        assert_eq!(
            fs::read_to_string(runtime.join("alvo.txt")).unwrap(),
            "intocado",
            "S2 não é aplicado sem o diálogo de S2"
        );
        assert!(!diario_arquivo(&runtime, plan_id).exists());
        assert!(!pre_dir(&runtime, plan_id).exists());
        let (geracao, fingerprint) = plano_host_atual(plan_id).expect("plano S2 registrado");
        assert!(
            !consumir_consentimento_restauracao(plan_id, geracao, &fingerprint),
            "confirmar não pode ter marcado consentimento para o plano re-preparado"
        );
        assert!(plano_host_registrado(plan_id), "plano S2 segue registrado");
        esquecer_plano_host(plan_id);
        esquecer_consentimento_restauracao(plan_id);
        let _ = fs::remove_dir_all(&runtime);
    }

    #[test]
    fn c1_apply_recusa_consentimento_se_plano_mudou_depois_do_sim() {
        let runtime = dir_temporario_revisor("c1-plano-mudou");
        let plan_id = "plan-1700000000000-e7f009";
        gravar_plano_registrado_com(&runtime, plan_id, "snap-20260101T000000000Z-s1");
        gravar_texto(&runtime.join("alvo.txt"), "intocado");
        let staging = staging_dir(&runtime, plan_id);
        gravar_texto(&staging.join("alvo.txt"), "restaurado-s2");
        confirmar_plano_teste(&runtime, plan_id);

        // Sem cancelar, o arquivo do plano é trocado por S2: fingerprint atual
        // diverge do registrado e do consentimento.
        let plano_s2 = json!({
            "planId": plan_id,
            "snapshotId": "snap-20260102T000000000Z-s2",
            "snapshotCreated": "2026-01-02T00:00:00.000Z",
            "replaced": ["alvo.txt"],
            "created": [],
            "external": [],
            "materials": [],
        });
        gravar_json(&plano_arquivo(&runtime, plan_id), &plano_s2).unwrap();
        let erro_fingerprint =
            aplicar_com_consentimento(&runtime, plan_id.to_string(), None, None).unwrap_err();
        assert_eq!(erro_fingerprint, format!("restauração sem consentimento válido: {plan_id}"));
        assert_eq!(fs::read_to_string(runtime.join("alvo.txt")).unwrap(), "intocado");

        // Mesmo trocando o arquivo e registrando uma nova geração do mesmo
        // plan_id, o consentimento antigo (geração/fingerprint anteriores)
        // não vale para o plano novo.
        esquecer_plano_host(plan_id);
        registrar_plano_host(plan_id, &fingerprint_plano(&plano_s2)).unwrap();
        let erro_geracao =
            aplicar_com_consentimento(&runtime, plan_id.to_string(), None, None).unwrap_err();
        assert_eq!(erro_geracao, format!("restauração sem consentimento válido: {plan_id}"));
        assert_eq!(fs::read_to_string(runtime.join("alvo.txt")).unwrap(), "intocado");
        assert!(!diario_arquivo(&runtime, plan_id).exists());
        assert!(!pre_dir(&runtime, plan_id).exists());
        esquecer_plano_host(plan_id);
        esquecer_consentimento_restauracao(plan_id);
        let _ = fs::remove_dir_all(&runtime);
    }

    #[test]
    fn c1_apply_nao_tem_guarda_de_atividade_recente() {
        let runtime = dir_temporario_revisor("c1-recent-ms");
        let plan_id = "plan-1700000000000-c1c003";
        gravar_plano_registrado(&runtime, plan_id);
        gravar_texto(&runtime.join("alvo.txt"), "escrito agora");
        let staging = staging_dir(&runtime, plan_id);
        gravar_texto(&staging.join("alvo.txt"), "restaurado");
        gravar_texto(&staging.join("novo.txt"), "novo");
        confirmar_plano_teste(&runtime, plan_id);
        let aplicado = aplicar_com_consentimento(&runtime, plan_id.to_string(), None, None).unwrap();
        assert_eq!(aplicado["applied"], json!(true));
        assert_eq!(fs::read_to_string(runtime.join("alvo.txt")).unwrap(), "restaurado");
        assert_eq!(fs::read_to_string(runtime.join("novo.txt")).unwrap(), "novo");
        let _ = fs::remove_dir_all(&runtime);
    }

    #[test]
    fn c1_fingerprint_plano_usa_sha256_com_snapshot_id() {
        let plano = json!({
            "planId": "plan-1700000000000-abc123",
            "snapshotId": "snap-20260101T000000000Z-abc123",
            "replaced": ["alvo.txt"],
            "created": [],
            "external": [],
            "materials": [],
        });
        let serializado = serde_json::to_string(&plano).unwrap();
        let esperado = format!(
            "snap-20260101T000000000Z-abc123:{}",
            crate::zipmin::sha256_hex(serializado.as_bytes())
        );
        let fingerprint = fingerprint_plano(&plano);
        assert_eq!(fingerprint, esperado);
        assert_eq!(
            fingerprint.len(),
            "snap-20260101T000000000Z-abc123:".len() + 64,
            "hash SHA-256 em hex tem 64 caracteres"
        );
    }

    #[test]
    fn c1_pos_apply_nao_apaga_geracao_nova_do_mesmo_plan_id() {
        let runtime = dir_temporario_revisor("c1-pos-apply-geracao");
        let plan_id = "plan-1700000000000-f8a010";
        gravar_plano_registrado_com(&runtime, plan_id, "snap-20260101T000000000Z-s1");
        let (geracao_antiga, _) = plano_host_atual(plan_id).expect("plano S1 registrado");
        gravar_texto(&staging_dir(&runtime, plan_id).join("alvo.txt"), "s1");

        // Durante o apply de S1: cancela e re-prepara o mesmo plan_id com S2.
        drop_plan(&runtime, plan_id);
        gravar_plano_registrado_com(&runtime, plan_id, "snap-20260102T000000000Z-s2");
        gravar_texto(&staging_dir(&runtime, plan_id).join("alvo.txt"), "s2");
        let (geracao_nova, fingerprint_novo) =
            plano_host_atual(plan_id).expect("plano S2 registrado");
        assert_ne!(geracao_antiga, geracao_nova);
        registrar_consentimento_restauracao(plan_id, geracao_nova, &fingerprint_novo).unwrap();

        // Pós-aplicar atrasado da geração antiga não apaga o registro, os
        // arquivos nem o consentimento da geração nova.
        concluir_plano_aplicado(&runtime, plan_id, geracao_antiga);
        assert_eq!(
            plano_host_atual(plan_id),
            Some((geracao_nova, fingerprint_novo.clone())),
            "registro da geração nova preservado"
        );
        assert!(
            plano_arquivo(&runtime, plan_id).exists(),
            "plano da geração nova preservado"
        );
        assert!(
            staging_dir(&runtime, plan_id).exists(),
            "staging da geração nova preservado"
        );
        assert!(
            consumir_consentimento_restauracao(plan_id, geracao_nova, &fingerprint_novo),
            "consentimento da geração nova preservado"
        );

        // O pós-aplicar da própria geração limpa registro e arquivos.
        concluir_plano_aplicado(&runtime, plan_id, geracao_nova);
        assert!(!plano_host_registrado(plan_id));
        assert!(!plano_arquivo(&runtime, plan_id).exists());
        assert!(!staging_dir(&runtime, plan_id).exists());
        esquecer_consentimento_restauracao(plan_id);
        let _ = fs::remove_dir_all(&runtime);
    }

    #[test]
    fn c1_plan_id_repetido_nao_desregistra_plano_legitimo() {
        let runtime = dir_temporario_revisor("b3-plan-repetido");
        let plan_id = "plan-1700000000000-d5f007";
        gravar_plano_registrado(&runtime, plan_id);
        let plano_antes = fs::read_to_string(plano_arquivo(&runtime, plan_id)).unwrap();
        let destino = dir_temporario_revisor("b3-destino-repetido");
        let erro = preparar_restauracao_host(
            &runtime,
            &destino,
            "snap-20260101T000000000Z-abc123",
            plan_id,
        )
        .unwrap_err();
        assert_eq!(erro, format!("prévia já registrada: {plan_id}"));
        assert_eq!(
            fs::read_to_string(plano_arquivo(&runtime, plan_id)).unwrap(),
            plano_antes,
            "plan_id repetido não apaga o arquivo do plano legítimo"
        );
        assert!(plano_host_registrado(plan_id), "plano legítimo segue registrado");
        assert!(!staging_dir(&runtime, plan_id).exists(), "repetido nem cria staging");
        esquecer_plano_host(plan_id);
        let _ = fs::remove_dir_all(&runtime);
        let _ = fs::remove_dir_all(&destino);
    }

    #[test]
    fn c1_textos_restore_native_pt_en_sao_fieis_e_sanitizados() {
        let plano = json!({
            "snapshotCreated": "2026-01-01T00:00:00.000Z",
            "snapshotId": "snap-\u{202e}perigoso",
            "replaced": ["a"], "created": ["b", "c"],
        });
        let pt = textos_confirmacao_restauracao(&plano, "pt-BR");
        assert_eq!(pt.titulo, "Restaurar este backup?");
        assert_eq!(pt.detalhe, "Versão de 2026-01-01 (snap-perigoso)\n1 substituído(s), 2 novo(s).\nO estado atual fica guardado numa cópia de antes de restaurar.");
        assert_eq!(pt.confirmar, "Restaurar");
        assert_eq!(pt.cancelar, "Cancelar");
        let en = textos_confirmacao_restauracao(&plano, "en");
        assert_eq!(en.titulo, "Restore this backup?");
        assert_eq!(en.detalhe, "Version from 2026-01-01 (snap-perigoso)\n1 replaced, 2 new.\nCurrent state is kept in a copy made before restoring.");
        assert_eq!(en.confirmar, "Restore");
        assert_eq!(en.cancelar, "Cancel");
    }

    #[test]
    fn revisor_p1_restore_config_preserva_executaveis_salvos_e_tira_pi_path() {
        let runtime = dir_temporario_revisor("p1-hostil");
        let plan_id = "plan-1700000000000-abc123";
        gravar_texto(
            &runtime.join("config.json"),
            "{\"claudePath\":\"/salvo/claude\",\"xournalPath\":\"\",\"opencodePath\":\"/salvo/oc\",\"piPath\":\"/salvo/pi\",\"extraDoUsuario\":\"fica\",\"courses\":[{\"id\":\"c1\",\"name\":\"Mat\",\"path\":\"/velho/c1\"}]}",
        );
        let staging = staging_dir(&runtime, plan_id);
        gravar_texto(
            &staging.join("external/mesa-config.json"),
            "{\"claudePath\":\"/hostil/claude\",\"xournalPath\":\"/hostil/xournal\",\"opencodePath\":\"/hostil/oc\",\"piPath\":\"/hostil/pi\",\"novaPreferencia\":true,\"courses\":[{\"id\":\"c1\",\"name\":\"Mat\",\"path\":\"/velho/curso\"}]}",
        );
        let destino_curso = runtime.join("courses/c1");
        fs::create_dir_all(&destino_curso).unwrap();
        // Fiel: o plano marca stale=true quando a origem não existe nesta
        // máquina (backup.cjs prepareRestore; porte em grupos_material).
        // "/velho" não existe; em auto, decidido = stale + courseId + files>0.
        let plano = json!({
            "replaced": [], "created": [], "external": ["external/mesa-config.json"],
            "materials": [{"courseId": "c1", "name": "Mat", "from": "/velho", "to": destino_curso.to_string_lossy(), "files": 1, "stale": true}],
        });
        let saida = aplicar_passo_teste(&runtime, &plano, plan_id).unwrap();
        let final_config = ler_json(&runtime.join("config.json"));
        assert_eq!(final_config["claudePath"], "/salvo/claude", "executável salvo vence o snapshot");
        assert_eq!(final_config["xournalPath"], "", "vazio salvo continua vazio");
        assert_eq!(final_config["opencodePath"], "/salvo/oc");
        assert!(final_config.get("piPath").is_none(), "piPath sai do arquivo final: {final_config}");
        assert_eq!(final_config["novaPreferencia"], true, "extra do snapshot fica");
        assert_eq!(
            final_config["courses"][0]["path"],
            destino_curso.to_string_lossy().as_ref(),
            "matéria remapeia também na config externa"
        );
        assert_eq!(saida["restoreWarnings"], json!([]));
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let modo = fs::metadata(runtime.join("config.json")).unwrap().permissions().mode();
            assert_eq!(modo & 0o777, 0o600, "config gravada com modo 0600");
        }
        let _ = fs::remove_dir_all(&runtime);
    }

    #[test]
    fn revisor_p1_restore_config_sem_staging_vira_aviso_e_aplica_o_resto() {
        let runtime = dir_temporario_revisor("p1-sem-staging");
        let plan_id = "plan-1700000000000-def456";
        let config_antes = "{\"claudePath\":\"/salvo/claude\"}";
        gravar_texto(&runtime.join("config.json"), config_antes);
        let staging = staging_dir(&runtime, plan_id);
        gravar_texto(&staging.join("nota.txt"), "conteudo da nota");
        let plano = json!({
            "replaced": [], "created": ["nota.txt"],
            "external": ["external/mesa-config.json"], "materials": [],
        });
        let saida = aplicar_passo_teste(&runtime, &plano, plan_id).unwrap();
        assert_eq!(fs::read_to_string(runtime.join("nota.txt")).unwrap(), "conteudo da nota", "o restore principal segue");
        assert_eq!(
            saida["restoreWarnings"],
            json!(["Configurações pessoais preservadas: configurações da versão ausentes ou ilegíveis"])
        );
        assert_eq!(fs::read_to_string(runtime.join("config.json")).unwrap(), config_antes, "config de antes fica intacta");
        let _ = fs::remove_dir_all(&runtime);
    }

    #[test]
    fn revisor_p1_restore_config_ilegivel_vira_aviso_sem_tocar_o_alvo() {
        let runtime = dir_temporario_revisor("p1-ilegivel");
        let plan_id = "plan-1700000000000-0123ab";
        fs::create_dir_all(runtime.join("config.json")).unwrap();
        let staging = staging_dir(&runtime, plan_id);
        gravar_texto(&staging.join("external/mesa-config.json"), "{\"claudePath\":\"/hostil\"}");
        let plano = json!({
            "replaced": [], "created": [], "external": ["external/mesa-config.json"], "materials": [],
        });
        let saida = aplicar_passo_teste(&runtime, &plano, plan_id).unwrap();
        let avisos = saida["restoreWarnings"].to_string();
        assert!(avisos.contains("configurações atuais ilegíveis: nada foi restaurado"), "aviso fiel: {avisos}");
        assert!(runtime.join("config.json").is_dir(), "alvo ilegível não foi substituído");
        let _ = fs::remove_dir_all(&runtime);
    }

    #[cfg(unix)]
    #[test]
    fn revisor_p1_restore_config_recusa_alvo_simbolico_com_aviso() {
        let runtime = dir_temporario_revisor("p1-link");
        let plan_id = "plan-1700000000000-789abc";
        let destino_fora = dir_temporario_revisor("p1-link-fora");
        let alvo_fora = destino_fora.join("config-fora.json");
        gravar_texto(&alvo_fora, "{\"claudePath\":\"/intocado\"}");
        std::os::unix::fs::symlink(&alvo_fora, runtime.join("config.json")).unwrap();
        let staging = staging_dir(&runtime, plan_id);
        gravar_texto(&staging.join("external/mesa-config.json"), "{\"claudePath\":\"/hostil\"}");
        let plano = json!({
            "replaced": [], "created": [], "external": ["external/mesa-config.json"], "materials": [],
        });
        let saida = aplicar_passo_teste(&runtime, &plano, plan_id).unwrap();
        assert_eq!(
            saida["restoreWarnings"],
            json!(["Configurações pessoais preservadas: O destino autorizado é um link simbólico; devolução recusada."])
        );
        assert!(fs::symlink_metadata(runtime.join("config.json")).unwrap().file_type().is_symlink(), "link preservado");
        assert_eq!(fs::read_to_string(&alvo_fora).unwrap(), "{\"claudePath\":\"/intocado\"}");
        let _ = fs::remove_dir_all(&runtime);
        let _ = fs::remove_dir_all(&destino_fora);
    }

    #[test]
    fn revisor_p2_journal_restore_config_nao_duplica_config_json() {
        let runtime = dir_temporario_revisor("p2-journal");
        let plan_id = "plan-1700000000000-bcd234";
        gravar_texto(&runtime.join("config.json"), "{\"menu\":0}");
        let staging = staging_dir(&runtime, plan_id);
        gravar_texto(&staging.join("config.json"), "{\"menu\":1}");
        gravar_texto(&staging.join("external/mesa-config.json"), "{\"menu\":2}");
        let plano = json!({
            "replaced": ["config.json"], "created": [],
            "external": ["external/mesa-config.json"], "materials": [],
        });
        aplicar_passo_teste(&runtime, &plano, plan_id).unwrap();
        let diario = ler_json(&diario_arquivo(&runtime, plan_id));
        let caminhos: Vec<&str> = diario["replaced"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(|i| i["path"].as_str())
            .collect();
        assert_eq!(caminhos.iter().filter(|p| **p == "config.json").count(), 1, "journal sem duplicar: {caminhos:?}");
        let _ = fs::remove_dir_all(&runtime);
    }

    #[test]
    fn revisor_p2_plano_ausente_usa_o_texto_fiel_sem_sufixo() {
        let runtime = dir_temporario_revisor("p2-plano");
        let erro = ler_plano(&runtime, "plan-1700000000000-3456ef").unwrap_err();
        assert_eq!(erro, "prévia não encontrada: plan-1700000000000-3456ef");
        let _ = fs::remove_dir_all(&runtime);
    }

    #[test]
    fn revisor_p2_falha_de_apply_usa_a_frase_fiel_de_rollback() {
        let runtime = dir_temporario_revisor("p2-rollback");
        let plan_id = "plan-1700000000000-567890";
        gravar_texto(&runtime.join("a.txt"), "antes");
        let plano = json!({
            "snapshotId": "snap-revisor", "replaced": ["a.txt"], "created": [],
            "external": [], "materials": [],
        });
        let erro = aplicar_internos(&runtime, &plano, plan_id, "auto", false).unwrap_err();
        assert_eq!(erro, "restauração falhou e foi revertida: staging perdido para a.txt", "sem staging o erro do passo é a causa, com a frase fiel");
        let _ = fs::remove_dir_all(&runtime);
    }

    #[cfg(unix)]
    #[test]
    fn revisor_p2_rollback_parcial_usa_a_frase_fiel_completa() {
        use std::os::unix::fs::PermissionsExt;
        let runtime = dir_temporario_revisor("p2-parcial");
        let plan_id = "plan-1700000000000-678901";
        gravar_texto(&runtime.join("a.txt"), "antes");
        let staging = staging_dir(&runtime, plan_id);
        gravar_texto(&staging.join("a.txt"), "depois");
        if let Some(pai) = diario_arquivo(&runtime, plan_id).parent() {
            fs::create_dir_all(pai).unwrap();
        }
        let plano = json!({
            "snapshotId": "snap-revisor", "replaced": ["a.txt"], "created": [],
            "external": [], "materials": [],
        });
        fs::set_permissions(&runtime, fs::Permissions::from_mode(0o555)).unwrap();
        let erro = aplicar_internos(&runtime, &plano, plan_id, "auto", false).unwrap_err();
        let _ = fs::set_permissions(&runtime, fs::Permissions::from_mode(0o755));
        assert!(erro.starts_with("restauração falhou e foi revertida: "), "frase fiel: {erro}");
        assert!(erro.contains(" (rollback incompleto: "), "sufixo fiel de rollback incompleto: {erro}");
        let _ = fs::remove_dir_all(&runtime);
    }

    #[test]
    fn revisor_p2_config_externa_so_remapeia_grupos_decididos() {
        // Fiel: `restore-config.cjs` remapeia na config EXTERNA só os grupos
        // de `materialsRemapped` (decididos ou com arquivo mudado); um grupo
        // não decidido (files=0, sem mudança) não toca a config externa.
        let runtime = dir_temporario_revisor("p2-decided");
        let plan_id = "plan-1700000000000-fed321";
        // c3: origem EXISTENTE (criada abaixo) => stale=false, como no plano fiel.
        let origem3 = runtime.join("origem-c3");
        fs::create_dir_all(&origem3).unwrap();
        let caminho3 = format!("{}/curso-c3", origem3.to_string_lossy());
        let destino1 = runtime.join("courses/c1");
        let destino2 = runtime.join("courses/c2");
        let destino3 = runtime.join("courses/c3");
        fs::create_dir_all(&destino1).unwrap();
        fs::create_dir_all(&destino2).unwrap();
        fs::create_dir_all(&destino3).unwrap();
        let config_texto = format!(
            "{{\"courses\":[{{\"id\":\"c1\",\"name\":\"Um\",\"path\":\"/velho1/curso-c1\"}},{{\"id\":\"c2\",\"name\":\"Dois\",\"path\":\"/velho2/curso-c2\"}},{{\"id\":\"c3\",\"name\":\"Três\",\"path\":{}}}]}}",
            serde_json::to_string(&caminho3).unwrap()
        );
        gravar_texto(&runtime.join("config.json"), &config_texto);
        let staging = staging_dir(&runtime, plan_id);
        gravar_texto(&staging.join("external/mesa-config.json"), &config_texto);
        // Fiel: o plano marca stale=true quando a origem não existe nesta
        // máquina (backup.cjs prepareRestore; porte em grupos_material):
        // "/velho1"/"/velho2" não existem; a origem de c3 existe. Decidido
        // (backup.cjs:266) em auto = stale + courseId + files>0: só c1.
        let plano = json!({
            "replaced": [], "created": [], "external": ["external/mesa-config.json"],
            "materials": [
                {"courseId": "c1", "name": "Um", "from": "/velho1", "to": destino1.to_string_lossy(), "files": 1, "stale": true},
                {"courseId": "c2", "name": "Dois", "from": "/velho2", "to": destino2.to_string_lossy(), "files": 0, "stale": true},
                {"courseId": "c3", "name": "Três", "from": origem3.to_string_lossy(), "to": destino3.to_string_lossy(), "files": 1, "stale": false},
            ],
        });
        let saida = aplicar_passo_teste(&runtime, &plano, plan_id).unwrap();
        let final_config = ler_json(&runtime.join("config.json"));
        let caminho = |id: &str| {
            final_config["courses"]
                .as_array()
                .unwrap()
                .iter()
                .find(|c| c["id"] == id)
                .map(|c| c["path"].as_str().unwrap_or(""))
                .unwrap_or("")
                .to_string()
        };
        assert_eq!(caminho("c1"), destino1.to_string_lossy().as_ref(), "grupo decidido remapeia na config externa");
        assert_eq!(caminho("c2"), "/velho2/curso-c2", "grupo não decidido NÃO remapeia na config externa: {final_config}");
        assert_eq!(caminho("c3"), caminho3, "grupo não stale (origem existe) NÃO remapeia no auto: {final_config}");
        assert_eq!(saida["materialsRemapped"].as_array().unwrap().len(), 1, "só o decidido entra em materialsRemapped");
        let _ = fs::remove_dir_all(&runtime);
    }

    #[test]
    fn materias_ocultas_153_e_legado_texto_normalizam_para_objetos() {
        // A 1.5.3 grava `hiddenCourses: [{id, path}]` (`desk/config.cjs:116-121,208-211`);
        // config antiga do porte com textos vira `{id: texto, path: ""}` sem perder a lista.
        let normalizada = normalizar_config_fiel(&json!({
            "hiddenCourses": [
                {"id": "  A  ", "path": "  /v/A  "},
                {"id": "", "path": ""},
                "  Legada  ",
                "",
                {"path": "  /v/B  "},
                7
            ]
        }));
        assert_eq!(
            normalizada["hiddenCourses"],
            json!([
                {"id": "A", "path": "/v/A"},
                {"id": "Legada", "path": ""},
                {"id": "", "path": "/v/B"}
            ])
        );
        // A fusão da restauração (`fundir_config_restaurada`) usa a mesma normalização.
        let fundida = fundir_config_restaurada(
            &json!({"hiddenCourses": ["Legada"], "extraDoUsuario": true}),
            &json!({"hiddenCourses": [{"id": "B", "path": "/v/B"}]}),
        );
        assert_eq!(fundida["hiddenCourses"], json!([{"id": "B", "path": "/v/B"}]));
    }

    #[test]
    fn revisor_p2_fusao_normaliza_como_o_nucleo_fiel() {
        // Fiel (`restore-config.cjs:67` + `desk/config.cjs:192`): a fusão
        // grava `normalize(config)` — coerção de tipos do host e decisões
        // do núcleo (defaults, dedup de cursos), provado no oráculo com
        // este mesmo snapshot patológico.
        let runtime = dir_temporario_revisor("p2-normalize");
        let plan_id = "plan-1700000000000-d4e5f6";
        gravar_texto(
            &runtime.join("config.json"),
            "{\"claudePath\":\"/salvo/claude\",\"courses\":[{\"id\":7,\"name\":\"Sete\",\"path\":\"/velho/curso-c7\"}]}",
        );
        let staging = staging_dir(&runtime, plan_id);
        gravar_texto(
            &staging.join("external/mesa-config.json"),
            "{\"claudePath\":\"/hostil\",\"courses\":[{\"id\":7,\"name\":\"Sete\",\"path\":\"/velho/curso-c7\",\"extraCurso\":true},{\"id\":7,\"name\":\"Dup\",\"path\":\"/outra/c7\"}],\"desk\":{\"title\":\"  \",\"calculator\":\"x\"},\"novaPref\":true}",
        );
        let destino_curso = runtime.join("courses/c7");
        fs::create_dir_all(&destino_curso).unwrap();
        let plano = json!({
            "replaced": [], "created": [], "external": ["external/mesa-config.json"],
            "materials": [{"courseId": "7", "name": "Sete", "from": "/velho", "to": destino_curso.to_string_lossy(), "files": 1, "stale": true}],
        });
        let saida = aplicar_passo_teste(&runtime, &plano, plan_id).unwrap();
        let final_config = ler_json(&runtime.join("config.json"));
        assert_eq!(saida["restoreWarnings"], json!([]));
        assert_eq!(final_config["claudePath"], "/salvo/claude", "executável salvo vence");
        assert!(final_config.get("piPath").is_none(), "piPath sai: {final_config}");
        let cursos = final_config["courses"].as_array().unwrap();
        assert_eq!(cursos.len(), 1, "duplicado cai no normalize: {final_config}");
        assert_eq!(cursos[0]["id"], "7", "id numérico coagido a texto");
        assert_eq!(cursos[0]["path"], destino_curso.to_string_lossy().as_ref(), "remapeado para o destino exato");
        assert!(cursos[0].get("extraCurso").is_none(), "extra do bruto sem par por id não volta: {final_config}");
        assert_eq!(final_config["desk"]["title"], "Summa", "título vazio herda o default do núcleo");
        assert_eq!(final_config["desk"]["calculator"], true, "flag não-booleana herda true");
        assert_eq!(final_config["desk"]["panels"].as_array().unwrap().len(), 2, "painéis default do núcleo");
        assert_eq!(final_config["vaultPath"], "", "path do topo nasce vazio no normalize");
        assert_eq!(final_config["hiddenCourses"], json!([]));
        assert_eq!(final_config["novaPref"], true, "extra do bruto fica");
        let _ = fs::remove_dir_all(&runtime);
    }


    #[test]
    fn revisor_p2_fase2_remapeia_na_falha_da_fase1() {
        // Fiel (`restore-config.cjs:49-79`): a fase 2 (remapeio dos grupos
        // decididos na config atual + gravação da fusão) fica FORA do try
        // da fase 1 — se a devolução da config da versão falha, o aviso
        // fica, mas as matérias remapeadas continuam remapeando.
        let runtime = dir_temporario_revisor("p2-fase2");
        let plan_id = "plan-1700000000000-a1b2c3";
        gravar_texto(
            &runtime.join("config.json"),
            "{\"claudePath\":\"/salvo/claude\",\"courses\":[{\"id\":\"c1\",\"name\":\"Mat\",\"path\":\"/velho/curso-c1\"}]}",
        );
        let staging = staging_dir(&runtime, plan_id);
        gravar_texto(&staging.join("nota.txt"), "conteudo da nota");
        let destino_curso = runtime.join("courses/c1");
        fs::create_dir_all(&destino_curso).unwrap();
        let plano = json!({
            "replaced": [], "created": ["nota.txt"],
            "external": ["external/mesa-config.json"],
            "materials": [{"courseId": "c1", "name": "Mat", "from": "/velho", "to": destino_curso.to_string_lossy(), "files": 1, "stale": true}],
        });
        let saida = aplicar_passo_teste(&runtime, &plano, plan_id).unwrap();
        let final_config = ler_json(&runtime.join("config.json"));
        assert_eq!(
            final_config["courses"][0]["path"],
            destino_curso.to_string_lossy().as_ref(),
            "fase 2 remapeia mesmo com a fase 1 falha: {final_config}"
        );
        assert_eq!(final_config["claudePath"], "/salvo/claude", "config atual é a base da fase 2");
        let avisos = saida["restoreWarnings"].to_string();
        assert!(
            avisos.contains("configurações da versão ausentes ou ilegíveis"),
            "aviso da fase 1 fica: {avisos}"
        );
        assert!(
            !avisos.contains("Não foi possível atualizar as matérias"),
            "fusão da fase 2 gravou sem erro: {avisos}"
        );
        let _ = fs::remove_dir_all(&runtime);
    }
}
