//! Ledger e recolha do `opencode serve` órfão (porte de
//! `desk/src/agents/opencode-orphans.cjs`, do registro/limpeza de
//! `opencode-process.cjs` e de `sweepAtBoot` de `opencode-serve-owner.cjs` da
//! 1.5.3): só encerra pid anotado no NOSSO ledger, com comando e hora de
//! início ainda batendo e dono morto; nunca por nome, nunca `pkill`, nunca
//! pid/grupo <= 1. Leitura de processo, existência, sinal, relógio e timer
//! entram por parâmetro (`Mundo`, `Relogio`).
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;
use serde_json::Value;
pub(crate) use crate::opencode_dono_hora::{
    marcar_inicio, process_start_time, relogio_do_boot, start_times_match, Plataforma, Relogio,
};
pub(crate) use crate::opencode_processo_so::{
    ler_info_processo, matar_grupo, matar_grupo_com, processo_existe, sinalizar_direto, AlvoSinal,
    InfoProcesso, Sinal,
};
pub(crate) const ARQUIVO_LEDGER: &str = "opencode-servers.json";
pub(crate) const ARGS_SERVE: [&str; 5] = ["serve", "--hostname", "127.0.0.1", "--port", "0"];
pub(crate) const CARENCIA_MS: u64 = 2000;
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub(crate) struct Entrada {
    pub pid: u32,
    pub pgid: u32,
    pub binary: String,
    #[serde(rename = "commandLine")]
    pub command_line: String,
    #[serde(rename = "startTime")]
    pub start_time: String,
    #[serde(rename = "ownerPid")]
    pub owner_pid: u32,
    #[serde(rename = "ownerStartTime")]
    pub owner_start_time: String,
    pub stopping: bool,
}
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Chave {
    pub pid: u32,
    pub start_time: String,
}
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Recolhido {
    pub pid: u32,
    pub pgid: u32,
}
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Pulado {
    pub pid: u32,
    pub motivo: String,
}
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct Recolha {
    pub recolhidos: Vec<Recolhido>,
    pub pulados: Vec<Pulado>,
    pub entrada: Option<Entrada>,
}
fn sinalizavel(v: i64) -> bool {
    v > 1 && v <= i32::MAX as i64
}
fn caminho_ledger(dir: &Path) -> PathBuf {
    dir.join(ARQUIVO_LEDGER)
}
fn texto(v: Option<&Value>) -> String {
    v.and_then(Value::as_str).unwrap_or("").to_string()
}
fn inteiro(v: Option<&Value>) -> Option<i64> {
    let numero = |f: f64| (f.is_finite() && f.fract() == 0.0).then(|| f.clamp(i64::MIN as f64, i64::MAX as f64) as i64);
    match v? {
        Value::Number(n) => n.as_i64().or_else(|| numero(n.as_f64()?)),
        Value::String(s) => {
            let t = s.trim();
            if t.is_empty() {
                Some(0)
            } else {
                numero(t.parse().ok()?)
            }
        }
        Value::Bool(b) => Some(i64::from(*b)),
        _ => None,
    }
}
/// O registro gravado, ou None sem ledger/JSON inválido/pid <= 1
/// (`opencode-orphans.cjs:78-96`).
pub(crate) fn ler_entrada(dir: &Path) -> Option<Entrada> {
    let parsed: Value = serde_json::from_str(&fs::read_to_string(caminho_ledger(dir)).ok()?).ok()?;
    let obj = parsed.as_object()?;
    let pid = inteiro(obj.get("pid"))?;
    if !sinalizavel(pid) {
        return None;
    }
    let pid = pid as u32;
    let pgid = inteiro(obj.get("pgid")).filter(|n| sinalizavel(*n)).map(|n| n as u32).unwrap_or(pid);
    let owner_pid = inteiro(obj.get("ownerPid")).filter(|n| *n > 0 && *n <= i32::MAX as i64).map(|n| n as u32).unwrap_or(0);
    Some(Entrada {
        pid,
        pgid,
        binary: texto(obj.get("binary")),
        command_line: texto(obj.get("commandLine")),
        start_time: texto(obj.get("startTime")),
        owner_pid,
        owner_start_time: texto(obj.get("ownerStartTime")),
        stopping: obj.get("stopping") == Some(&Value::Bool(true)),
    })
}
/// Grava (tmp + rename atômico) na mesma ordem de chaves de `writeEntry`
/// (`opencode-orphans.cjs:107-129`).
pub(crate) fn gravar_entrada(dir: &Path, entrada: &Entrada) -> Result<(), String> {
    if !sinalizavel(entrada.pid as i64) {
        return Err(format!("registro de servidor do OpenCode inválido: pid {}, esperado inteiro maior que 1", entrada.pid));
    }
    let mut record = entrada.clone();
    if !sinalizavel(record.pgid as i64) {
        record.pgid = record.pid;
    }
    let json = serde_json::to_string(&record).map_err(|e| e.to_string())?;
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let file = caminho_ledger(dir);
    let mut tmp = file.as_os_str().to_os_string();
    tmp.push(format!(".{}.tmp", std::process::id()));
    let tmp = PathBuf::from(tmp);
    fs::write(&tmp, json).map_err(|e| e.to_string())?;
    crate::config::renomear_com_retry(&tmp, &file).map_err(|e| e.to_string())
}
pub(crate) fn limpar_entrada(dir: &Path) {
    let _ = fs::remove_file(caminho_ledger(dir));
}
pub(crate) fn limpar_se_bate(dir: &Path, chave: &Chave) -> bool {
    let Some(current) = ler_entrada(dir) else {
        return false;
    };
    if current.pid != chave.pid {
        return false;
    }
    if !chave.start_time.is_empty() && current.start_time != chave.start_time {
        return false;
    }
    limpar_entrada(dir);
    true
}
pub(crate) fn marcar_parando(dir: &Path, chave: &Chave) -> bool {
    let Some(mut current) = ler_entrada(dir) else {
        return false;
    };
    if current.pid != chave.pid || current.start_time != chave.start_time {
        return false;
    }
    current.stopping = true;
    gravar_entrada(dir, &current).is_ok()
}
fn termina_com_ascii(texto: &str, sufixo: &str) -> bool {
    let b = texto.as_bytes();
    let s = sufixo.as_bytes();
    b.len() >= s.len() && b[b.len() - s.len()..].eq_ignore_ascii_case(s)
}
fn nome_base(valor: &str) -> String {
    let limpo = valor.trim_end_matches(['/', '\\']);
    let mut nome = limpo.rsplit(['/', '\\']).next().unwrap_or("");
    for ext in [".exe", ".cmd", ".bat"] {
        if termina_com_ascii(nome, ext) {
            nome = &nome[..nome.len() - 4];
            break;
        }
    }
    nome.to_lowercase()
}
fn normalizar_caminho(valor: &str) -> String {
    let mut v = valor.strip_prefix(['"', '\'']).unwrap_or(valor);
    if v.ends_with('"') || v.ends_with('\'') {
        v = &v[..v.len() - 1];
    }
    let mut out = String::new();
    let mut barra = false;
    for c in v.chars() {
        let c = if c == '\\' { '/' } else { c };
        if c == '/' {
            if !barra {
                out.push('/');
                barra = true;
            }
        } else {
            out.push(c);
            barra = false;
        }
    }
    if out.ends_with('/') {
        out.pop();
    }
    out
}
fn mesmo_caminho(observado: &str, esperado: &str) -> bool {
    !observado.is_empty() && !esperado.is_empty() && normalizar_caminho(observado) == normalizar_caminho(esperado)
}
fn partes_com_args(command_line: &str) -> Option<Vec<&str>> {
    let partes: Vec<&str> = command_line.trim().split_whitespace().collect();
    let n = ARGS_SERVE.len();
    if partes.len() <= n || partes[partes.len() - n..] != ARGS_SERVE {
        return None;
    }
    Some(partes[..partes.len() - n].to_vec())
}
fn tem_args_mesa(command_line: &str) -> bool {
    partes_com_args(command_line).is_some()
}
fn sufixo_cabeca(head: &[&str], target: &str) -> Option<String> {
    if target.is_empty() {
        return None;
    }
    (0..head.len()).find(|i| mesmo_caminho(&head[*i..].join(" "), target)).map(|_| target.to_string())
}
pub(crate) fn binario_do_serve(command_line: &str, fallback: &str) -> String {
    let Some(head) = partes_com_args(command_line) else {
        return fallback.to_string();
    };
    sufixo_cabeca(&head, fallback).or_else(|| head.last().map(|s| (*s).to_string())).unwrap_or_else(|| fallback.to_string())
}
fn eh_serve_mesa(command_line: &str, binary: &str) -> bool {
    let Some(head) = partes_com_args(command_line) else {
        return false;
    };
    let esperado = if binary.is_empty() { "opencode".to_string() } else { nome_base(binary) };
    head.iter().any(|parte| nome_base(parte) == esperado)
}
fn alvo_shim_path(binary: &str) -> String {
    if binary.is_empty() {
        return String::new();
    }
    let unified = binary.replace('\\', "/");
    let nome = unified.rsplit('/').next().unwrap_or("");
    if nome_base(nome) != "opencode2" {
        return String::new();
    }
    let dir = unified.rfind('/').map(|i| &unified[..=i]).unwrap_or("");
    let target = if termina_com_ascii(nome, ".cmd") || termina_com_ascii(nome, ".bat") { "opencode.exe" } else { "opencode" };
    format!("{dir}{target}")
}
fn eh_alvo_shim_serve(command_line: &str, binary: &str) -> bool {
    let Some(head) = partes_com_args(command_line) else {
        return false;
    };
    let target = alvo_shim_path(binary);
    !target.is_empty() && sufixo_cabeca(&head, &target).is_some()
}
/// Prova de identidade (`isAnnotatedServe`, `opencode-orphans.cjs:285-291`):
/// mesma hora E os argumentos/binário do serve da Mesa.
pub(crate) fn esta_anotado_serve(entrada: &Entrada, info: &InfoProcesso) -> bool {
    if entrada.start_time.is_empty() || info.start_time != entrada.start_time {
        return false;
    }
    if !entrada.command_line.is_empty() && info.command_line == entrada.command_line {
        return true;
    }
    if entrada.binary.is_empty() {
        return tem_args_mesa(&info.command_line);
    }
    eh_serve_mesa(&info.command_line, &entrada.binary) || eh_alvo_shim_serve(&info.command_line, &entrada.binary)
}
pub(crate) fn entrada_do_filho(
    filho_pid: u32,
    binario_configurado: &str,
    ler: &dyn Fn(u32) -> Option<InfoProcesso>,
    relogio: &Relogio,
) -> Entrada {
    let duas = |pid| (0..2).find_map(|_| ler(pid));
    let filho = duas(filho_pid);
    let dono = duas(std::process::id());
    let command_line = filho.as_ref().map(|i| i.command_line.clone()).unwrap_or_default();
    let start_time = filho.as_ref().map(|i| i.start_time.clone()).unwrap_or_default();
    let owner_start_time = dono.map(|i| i.start_time).filter(|s| !s.is_empty()).unwrap_or_else(|| process_start_time(relogio));
    Entrada {
        pid: filho_pid,
        pgid: filho_pid,
        binary: binario_do_serve(&command_line, binario_configurado),
        command_line,
        start_time,
        owner_pid: std::process::id(),
        owner_start_time,
        stopping: false,
    }
}
pub(crate) trait Mundo: Send + Sync {
    fn ler(&self, pid: u32) -> Option<InfoProcesso>;
    fn existe(&self, pid: u32) -> bool;
    fn matar(&self, alvo: &AlvoSinal) -> Result<(), String>;
    fn agendar(&self, atraso: Duration, tarefa: Box<dyn FnOnce() + Send>);
}
struct MundoReal;
impl Mundo for MundoReal {
    fn ler(&self, pid: u32) -> Option<InfoProcesso> {
        ler_info_processo(pid)
    }
    fn existe(&self, pid: u32) -> bool {
        processo_existe(pid)
    }
    fn matar(&self, alvo: &AlvoSinal) -> Result<(), String> {
        matar_grupo(alvo)
    }
    fn agendar(&self, atraso: Duration, tarefa: Box<dyn FnOnce() + Send>) {
        let _ = std::thread::Builder::new()
            .name("opencode-orfao".to_string())
            .spawn(move || {
                if !atraso.is_zero() {
                    std::thread::sleep(atraso);
                }
                tarefa();
            });
    }
}
fn dono_vivo(entrada: &Entrada, mundo: &dyn Mundo) -> bool {
    if entrada.owner_pid == 0 {
        return false;
    }
    if entrada.owner_start_time.is_empty() {
        return mundo.existe(entrada.owner_pid);
    }
    mundo.ler(entrada.owner_pid).map_or_else(|| mundo.existe(entrada.owner_pid), |i| start_times_match(&i.start_time, &entrada.owner_start_time))
}
fn descartar(dir: &Path, entrada: &Entrada, motivo: &str) -> Recolha {
    let chave = Chave {
        pid: entrada.pid,
        start_time: entrada.start_time.clone(),
    };
    limpar_se_bate(dir, &chave);
    Recolha {
        pulados: vec![Pulado {
            pid: entrada.pid,
            motivo: motivo.to_string(),
        }],
        entrada: Some(entrada.clone()),
        ..Recolha::default()
    }
}
fn agendar_escalada(dir: PathBuf, entrada: Entrada, mundo: Arc<dyn Mundo>, carencia_ms: u64) {
    let chave = Chave {
        pid: entrada.pid,
        start_time: entrada.start_time.clone(),
    };
    let tarefa_mundo = Arc::clone(&mundo);
    mundo.agendar(
        Duration::from_millis(carencia_ms),
        Box::new(move || match tarefa_mundo.ler(entrada.pid) {
            None => {
                if !tarefa_mundo.existe(entrada.pid) {
                    limpar_se_bate(&dir, &chave);
                }
            }
            Some(info) if esta_anotado_serve(&entrada, &info) => {
                let _ = tarefa_mundo.matar(&AlvoSinal {
                    pid: entrada.pid,
                    pgid: entrada.pid,
                    sinal: Sinal::Kill,
                });
                limpar_se_bate(&dir, &chave);
            }
            Some(_) => {
                limpar_se_bate(&dir, &chave);
            }
        }),
    );
}
/// `sweepOrphans` (`opencode-orphans.cjs:456-492`): manda SIGTERM e volta;
/// o SIGKILL, se preciso, roda no timer depois da carência.
pub(crate) fn recolher_orfas(dir: &Path, mundo: Arc<dyn Mundo>, carencia_ms: u64) -> Recolha {
    let Some(entrada) = ler_entrada(dir) else {
        return Recolha::default();
    };
    if dono_vivo(&entrada, &*mundo) {
        let motivo = "a Mesa dona do servidor ainda está viva".to_string();
        return Recolha {
            pulados: vec![Pulado {
                pid: entrada.pid,
                motivo,
            }],
            entrada: Some(entrada),
            ..Recolha::default()
        };
    }
    let Some(info) = mundo.ler(entrada.pid) else {
        if !mundo.existe(entrada.pid) {
            return descartar(dir, &entrada, "processo não existe mais");
        }
        let motivo = "sem prova de identidade (não foi possível ler o processo); o registro fica para a próxima abertura".to_string();
        return Recolha {
            pulados: vec![Pulado {
                pid: entrada.pid,
                motivo,
            }],
            entrada: Some(entrada),
            ..Recolha::default()
        };
    };
    if entrada.start_time.is_empty() {
        let motivo =
            "registro sem hora de início; sem prova, o registro fica para a próxima abertura"
                .to_string();
        return Recolha {
            pulados: vec![Pulado {
                pid: entrada.pid,
                motivo,
            }],
            entrada: Some(entrada),
            ..Recolha::default()
        };
    }
    if !esta_anotado_serve(&entrada, &info) {
        return descartar(
            dir,
            &entrada,
            "a linha de comando ou a hora de início não é o serve da Mesa",
        );
    }
    let alvo = AlvoSinal {
        pid: entrada.pid,
        pgid: entrada.pid,
        sinal: Sinal::Term,
    };
    if mundo.matar(&alvo).is_err() {
        return descartar(dir, &entrada, "o SIGTERM não pôde ser enviado");
    }
    agendar_escalada(dir.to_path_buf(), entrada.clone(), Arc::clone(&mundo), carencia_ms);
    Recolha {
        recolhidos: vec![Recolhido {
            pid: entrada.pid,
            pgid: entrada.pid,
        }],
        entrada: Some(entrada),
        ..Recolha::default()
    }
}
pub(crate) fn logar_recolha(
    recolher: impl FnOnce() -> Result<Recolha, String>,
    log: &mut dyn FnMut(&str),
) -> Recolha {
    match recolher() {
        Ok(resultado) => {
            for item in &resultado.recolhidos {
                log(&format!(
                    "servidor órfão da Mesa recolhido (pid {})",
                    item.pid
                ));
            }
            for item in &resultado.pulados {
                log(&format!(
                    "registro velho não recolhido (pid {}: {})",
                    item.pid, item.motivo
                ));
            }
            resultado
        }
        Err(erro) => {
            log(&format!("recolha de órfãos falhou: {erro}"));
            Recolha::default()
        }
    }
}
pub(crate) fn recolher_e_logar(
    dir: &Path,
    mundo: Arc<dyn Mundo>,
    carencia_ms: u64,
    log: &mut dyn FnMut(&str),
) -> Recolha {
    logar_recolha(|| Ok(recolher_orfas(dir, mundo, carencia_ms)), log)
}
/// `sweepAtBoot` (`opencode-serve-owner.cjs:402-412`), chamado em
/// `desk/main.cjs:160`; gira uma vez na partida, no runtime do app.
pub(crate) fn recolher_na_partida(dir_casca: &str) -> Recolha {
    let dir = Path::new(dir_casca);
    let runtime = crate::opencode_processo::raiz_runtime(
        dir,
        &crate::opencode_processo::arquivo_config(dir),
    );
    let mundo: Arc<dyn Mundo> = Arc::new(MundoReal);
    let mut log = |linha: &str| crate::desklog::anexar_entrada(dir_casca, "opencode", "info", linha);
    recolher_e_logar(&runtime, mundo, CARENCIA_MS, &mut log)
}
#[cfg(test)]
#[path = "opencode_orfaos_apoio_testes.rs"]
mod testes_apoio;
#[cfg(test)]
#[path = "opencode_orfaos_testes.rs"]
mod testes_orfaos;
#[cfg(test)]
#[path = "opencode_orfaos_recolha_testes.rs"]
mod testes_orfaos_recolha;
#[cfg(test)]
#[path = "opencode_orfaos_integracao_testes.rs"]
mod testes_orfaos_integracao;
