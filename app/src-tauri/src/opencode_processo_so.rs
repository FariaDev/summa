//! Leitura, existência e sinal de processo do `opencode serve` (porte de
//! `opencode-orphans.cjs:293-386` e `opencode-serve-stop.cjs:19-27` da 1.5.3):
//! `ps -o lstart= -o command=` com `LC_ALL=C`, PowerShell/CIM no Windows,
//! `kill(pid,0)`, `kill` de grupo e `taskkill /PID /T /F` com prazos.

use std::io::Read;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use serde_json::Value;

const PRAZO_INFO_MS: u64 = 2000;
/// O PowerShell frio, com antivírus, passa dos 2 s da 1.5.3; sem a leitura o
/// registro sai sem prova e o servidor órfão nunca é recolhido.
const PRAZO_INFO_WINDOWS_MS: u64 = 5000;
const PRAZO_TASKKILL_MS: u64 = 3000;

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct InfoProcesso {
    pub command_line: String,
    pub start_time: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Sinal {
    Term,
    Kill,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct AlvoSinal {
    pub pid: u32,
    pub pgid: u32,
    pub sinal: Sinal,
}

struct SaidaComando {
    sucesso: bool,
    stdout: Vec<u8>,
}

type Executor<'a> =
    dyn Fn(&str, &[&str], &[(&str, &str)], Duration) -> Option<SaidaComando> + 'a;

fn sinalizavel(v: i64) -> bool {
    v > 1 && v <= i32::MAX as i64
}

fn ler_tudo<R: Read + Send + 'static>(mut r: R) -> std::thread::JoinHandle<Vec<u8>> {
    std::thread::spawn(move || {
        let mut b = Vec::new();
        let _ = r.read_to_end(&mut b);
        b
    })
}

fn executar_com_prazo(
    programa: &str,
    args: &[&str],
    ambiente: &[(&str, &str)],
    prazo: Duration,
) -> Option<SaidaComando> {
    let mut comando = Command::new(programa);
    comando
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    for (nome, valor) in ambiente {
        comando.env(nome, valor);
    }
    crate::processo::externo(&mut comando);
    let mut filho = comando.spawn().ok()?;
    let out = ler_tudo(filho.stdout.take()?);
    let err = ler_tudo(filho.stderr.take()?);
    let limite = Instant::now() + prazo;
    let status = loop {
        match filho.try_wait() {
            Ok(Some(status)) => break Some(status),
            Ok(None) if Instant::now() < limite => {
                std::thread::sleep(Duration::from_millis(5));
            }
            _ => {
                let _ = filho.kill();
                let _ = filho.wait();
                break None;
            }
        }
    };
    let stdout = out.join().unwrap_or_default();
    let _ = err.join();
    status.map(|status| SaidaComando {
        sucesso: status.success(),
        stdout,
    })
}

/// O PowerShell 5.1 escreve na página de código do console (850 no Brasil):
/// sem o UTF-8, um acento no caminho do usuário chega trocado.
fn script_powershell(pid: u32) -> String {
    format!(
        "try{{[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)}}catch{{}};$p=Get-CimInstance Win32_Process -Filter \"ProcessId={pid}\"; if($p){{[pscustomobject]@{{commandLine=$p.CommandLine;startTime=[string]$p.CreationDate.ToFileTimeUtc()}}|ConvertTo-Json -Compress}}"
    )
}

fn interpretar_ps(bruto: &str) -> Option<InfoProcesso> {
    let mut linha = bruto;
    if let Some(sem) = linha.strip_suffix('\n') {
        linha = sem.strip_suffix('\r').unwrap_or(sem);
    }
    let bytes = linha.as_bytes();
    if bytes.len() < 25 {
        return None;
    }
    let b = &bytes[..24];
    let maius = |c: u8| c.is_ascii_uppercase();
    let minus = |c: u8| c.is_ascii_lowercase();
    let dig = |c: u8| c.is_ascii_digit();
    let digits4 = |s: &[u8]| s.iter().all(|c| dig(*c));
    let ok = maius(b[0])
        && minus(b[1])
        && minus(b[2])
        && b[3] == b' '
        && maius(b[4])
        && minus(b[5])
        && minus(b[6])
        && b[7] == b' '
        && (b[8] == b' ' || dig(b[8]))
        && dig(b[9])
        && b[10] == b' '
        && dig(b[11])
        && dig(b[12])
        && b[13] == b':'
        && dig(b[14])
        && dig(b[15])
        && b[16] == b':'
        && dig(b[17])
        && dig(b[18])
        && b[19] == b' '
        && digits4(&b[20..24]);
    if !ok || !bytes[24].is_ascii_whitespace() {
        return None;
    }
    let command_line = linha[24..].trim();
    if command_line.is_empty() {
        return None;
    }
    Some(InfoProcesso {
        command_line: command_line.to_string(),
        start_time: linha[..24].to_string(),
    })
}

fn interpretar_powershell(bruto: &str) -> Option<InfoProcesso> {
    let texto = bruto.trim();
    if texto.is_empty() {
        return None;
    }
    let parsed: Value = serde_json::from_str(texto).ok()?;
    let command_line = parsed.get("commandLine")?.as_str()?;
    let start_time = match parsed.get("startTime")? {
        Value::String(s) if !s.is_empty() => s.clone(),
        Value::Number(n) if n.as_f64().unwrap_or(0.0) != 0.0 => n.to_string(),
        _ => return None,
    };
    Some(InfoProcesso {
        command_line: command_line.trim().to_string(),
        start_time,
    })
}

fn ler_info_com(pid: u32, windows: bool, executar: &Executor<'_>) -> Option<InfoProcesso> {
    if pid == 0 {
        return None;
    }
    let prazo = Duration::from_millis(if windows { PRAZO_INFO_WINDOWS_MS } else { PRAZO_INFO_MS });
    if windows {
        let script = script_powershell(pid);
        let saida = executar(
            "powershell",
            &["-NoProfile", "-Command", &script],
            &[],
            prazo,
        )?;
        if !saida.sucesso {
            return None;
        }
        return interpretar_powershell(&String::from_utf8_lossy(&saida.stdout));
    }
    let alvo = pid.to_string();
    let saida = executar(
        "ps",
        &["-p", &alvo, "-o", "lstart=", "-o", "command="],
        &[("LC_ALL", "C")],
        prazo,
    )?;
    if !saida.sucesso {
        return None;
    }
    interpretar_ps(&String::from_utf8_lossy(&saida.stdout))
}

pub(crate) fn ler_info_processo(pid: u32) -> Option<InfoProcesso> {
    ler_info_com(pid, cfg!(windows), &executar_com_prazo)
}

#[cfg(unix)]
extern "C" {
    fn kill(pid: i32, sig: i32) -> i32;
}

#[cfg(unix)]
fn existe_no_so(pid: u32) -> bool {
    let Ok(p) = i32::try_from(pid) else {
        return false;
    };
    if unsafe { kill(p, 0) } == 0 {
        return true;
    }
    std::io::Error::last_os_error().raw_os_error() == Some(1)
}

#[cfg(windows)]
#[link(name = "kernel32")]
extern "system" {
    fn OpenProcess(acesso: u32, herdar: i32, pid: u32) -> *mut std::ffi::c_void;
    fn CloseHandle(h: *mut std::ffi::c_void) -> i32;
    fn GetLastError() -> u32;
    fn GetExitCodeProcess(h: *mut std::ffi::c_void, codigo: *mut u32) -> i32;
    fn WaitForSingleObject(h: *mut std::ffi::c_void, ms: u32) -> u32;
}

#[cfg(windows)]
fn existe_no_so(pid: u32) -> bool {
    let h = unsafe { OpenProcess(0x0010_1000, 0, pid) };
    if h.is_null() {
        return unsafe { GetLastError() == 5 };
    }
    let mut codigo = 0u32;
    let vivo = unsafe { GetExitCodeProcess(h, &mut codigo) != 0 }
        && codigo == 259
        && unsafe { WaitForSingleObject(h, 0) } == 258;
    unsafe { CloseHandle(h) };
    vivo
}

pub(crate) fn processo_existe(pid: u32) -> bool {
    sinalizavel(pid as i64) && existe_no_so(pid)
}

pub(crate) fn matar_grupo(alvo: &AlvoSinal) -> Result<(), String> {
    matar_grupo_com(alvo, cfg!(windows), |prog, args, prazo| {
        let mut comando = Command::new(prog);
        comando
            .args(args)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        crate::processo::externo(&mut comando);
        if let Ok(mut filho) = comando.spawn() {
            let limite = Instant::now() + prazo;
            loop {
                if matches!(filho.try_wait(), Ok(Some(_))) {
                    break;
                }
                if Instant::now() >= limite {
                    let _ = filho.kill();
                    let _ = filho.wait();
                    break;
                }
                std::thread::sleep(Duration::from_millis(10));
            }
        }
    })
}

pub(crate) fn matar_grupo_com<F>(alvo: &AlvoSinal, windows: bool, taskkill: F) -> Result<(), String>
where
    F: FnOnce(&str, &[&str], Duration),
{
    let pid = alvo.pid;
    if !sinalizavel(pid as i64) {
        return Ok(());
    }
    let pgid = if sinalizavel(alvo.pgid as i64) {
        alvo.pgid
    } else {
        pid
    };
    if windows {
        let _ = (pgid, alvo.sinal);
        let pid_txt = pid.to_string();
        taskkill(
            "taskkill",
            &["/PID", &pid_txt, "/T", "/F"],
            Duration::from_millis(PRAZO_TASKKILL_MS),
        );
        return Ok(());
    }
    #[cfg(unix)]
    {
        let Ok(g) = i32::try_from(pgid) else {
            return Ok(());
        };
        let sig = match alvo.sinal {
            Sinal::Term => 15,
            Sinal::Kill => 9,
        };
        if unsafe { kill(-g, sig) } == 0 {
            return Ok(());
        }
        let erro = std::io::Error::last_os_error();
        if erro.raw_os_error() == Some(3) {
            Ok(())
        } else {
            Err(erro.to_string())
        }
    }
    #[cfg(not(unix))]
    {
        let _ = (pgid, alvo.sinal);
        Ok(())
    }
}

/// `signalServeChild` sem prova (`opencode-serve-stop.cjs:19-27`): POSIX no pid;
/// Windows `taskkill /T /F` pela mesma função de grupo.
pub(crate) fn sinalizar_direto(pid: u32, sinal: Sinal) {
    if !sinalizavel(pid as i64) {
        return;
    }
    #[cfg(windows)]
    {
        let _ = matar_grupo(&AlvoSinal {
            pid,
            pgid: pid,
            sinal,
        });
    }
    #[cfg(unix)]
    {
        let Ok(p) = i32::try_from(pid) else {
            return;
        };
        let sig = match sinal {
            Sinal::Term => 15,
            Sinal::Kill => 9,
        };
        unsafe { kill(p, sig) };
    }
}

#[cfg(test)]
#[path = "opencode_processo_so_testes.rs"]
mod testes_processo_so;
