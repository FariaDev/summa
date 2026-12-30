//! Hora de início do dono do ledger do `opencode serve` (porte de
//! `desk/src/agents/opencode-owner-time.cjs` da 1.5.3: âncora de boot, formato
//! `ps -o lstart` em locale C/hora local no POSIX, FileTime UTC no Windows e
//! tolerância de 3000 ms para o erro real do `ps`).

use std::sync::OnceLock;

const TOLERANCIA_MS: f64 = 3000.0;
const OFFSET_WINDOWS_MS: f64 = 11_644_473_600_000.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Plataforma {
    Posix,
    Windows,
}

#[derive(Debug, Clone, Default)]
pub(crate) struct Relogio {
    pub agora_ms: Option<f64>,
    pub uptime_ms: Option<f64>,
    pub boot_start_ms: Option<f64>,
    pub plataforma: Option<Plataforma>,
}

static ANCORA_BOOT_MS: OnceLock<i64> = OnceLock::new();

fn agora_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// Mede a âncora de parede no boot (`BOOT_START_MS`, `opencode-owner-time.cjs:54`);
/// chamar uma vez no arranque (`lib.rs::run`).
pub(crate) fn marcar_inicio() {
    let _ = ANCORA_BOOT_MS.set(agora_ms());
}

fn ancora_boot() -> i64 {
    *ANCORA_BOOT_MS.get_or_init(agora_ms)
}

#[cfg(unix)]
#[repr(C)]
struct Tm {
    sec: i32,
    min: i32,
    hour: i32,
    mday: i32,
    mon: i32,
    year: i32,
    wday: i32,
    yday: i32,
    isdst: i32,
    gmtoff: std::ffi::c_long,
    zone: *const std::ffi::c_char,
}

#[cfg(unix)]
extern "C" {
    fn localtime_r(t: *const i64, tm: *mut Tm) -> *mut Tm;
    fn mktime(tm: *mut Tm) -> i64;
}

#[cfg(unix)]
fn partes_locais(ms: i64) -> (i64, i32, i32, i32, i32, i32, i32) {
    let mut tm: Tm = unsafe { std::mem::zeroed() };
    let t = ms.div_euclid(1000);
    if unsafe { !localtime_r(&t, &mut tm).is_null() } {
        (
            tm.year as i64 + 1900,
            tm.mon + 1,
            tm.mday,
            tm.hour,
            tm.min,
            tm.sec,
            tm.wday,
        )
    } else {
        (1970, 1, 1, 0, 0, 0, 4)
    }
}

#[cfg(not(unix))]
fn partes_locais(ms: i64) -> (i64, i32, i32, i32, i32, i32, i32) {
    let dias = ms.div_euclid(86_400_000);
    let resto = ms.rem_euclid(86_400_000) / 1000;
    let z = dias + 719_468;
    let era = (if z >= 0 { z } else { z - 146_096 }) / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let dia = doy - (153 * mp + 2) / 5 + 1;
    let mes = if mp < 10 { mp + 3 } else { mp - 9 };
    let ano = yoe + era * 400 + i64::from(mes <= 2);
    (
        ano,
        mes as i32,
        dia as i32,
        (resto / 3600) as i32,
        ((resto % 3600) / 60) as i32,
        (resto % 60) as i32,
        (dias + 4).rem_euclid(7) as i32,
    )
}

fn formatar_lstart(ms: i64) -> String {
    let (ano, mes, dia, hora, min, seg, wday) = partes_locais(ms);
    let dias = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    let meses = [
        "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ];
    format!(
        "{} {} {:2} {:02}:{:02}:{:02} {}",
        dias[wday.rem_euclid(7) as usize],
        meses[(mes - 1).rem_euclid(12) as usize],
        dia,
        hora,
        min,
        seg,
        ano
    )
}

/// `processStartTime` (`opencode-owner-time.cjs:74-85`) sem consultar `ps`/CIM.
pub(crate) fn process_start_time(relogio: &Relogio) -> String {
    let plataforma = relogio.plataforma.unwrap_or(if cfg!(windows) {
        Plataforma::Windows
    } else {
        Plataforma::Posix
    });
    let start_ms = match relogio.boot_start_ms {
        Some(b) => b,
        None if relogio.agora_ms.is_none() && relogio.uptime_ms.is_none() => ancora_boot() as f64,
        None => {
            relogio.agora_ms.unwrap_or_else(|| agora_ms() as f64)
                - relogio.uptime_ms.unwrap_or(0.0)
        }
    };
    if plataforma == Plataforma::Windows {
        return format!(
            "{:.0}",
            ((start_ms + OFFSET_WINDOWS_MS) * 10_000.0).round()
        );
    }
    formatar_lstart(((start_ms / 1000.0).round() * 1000.0) as i64)
}

pub(crate) fn relogio_do_boot() -> Relogio {
    let plataforma = if cfg!(windows) {
        Plataforma::Windows
    } else {
        Plataforma::Posix
    };
    Relogio {
        boot_start_ms: Some(ancora_boot() as f64),
        plataforma: Some(plataforma),
        ..Relogio::default()
    }
}

fn nome_mes(token: &str) -> Option<i64> {
    let m = [
        "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec",
    ];
    m.iter()
        .position(|x| *x == token.to_ascii_lowercase())
        .map(|i| i as i64 + 1)
}

fn start_time_ms(valor: &str) -> Option<f64> {
    let texto = valor.trim();
    if texto.is_empty() {
        return None;
    }
    if texto.len() >= 15 && texto.bytes().all(|b| b.is_ascii_digit()) {
        let ft: f64 = texto.parse().ok()?;
        return ft
            .is_finite()
            .then(|| ft / 10_000.0 - OFFSET_WINDOWS_MS);
    }
    let tokens: Vec<&str> = texto.split_whitespace().collect();
    let (mes_tok, dia_tok, hora_tok, ano_tok) = match tokens.len() {
        5 if tokens[0].len() == 3
            && tokens[0].bytes().all(|b| b.is_ascii_alphabetic()) =>
        {
            (tokens[1], tokens[2], tokens[3], tokens[4])
        }
        4 => (tokens[0], tokens[1], tokens[2], tokens[3]),
        _ => return None,
    };
    let mes = nome_mes(mes_tok)?;
    let dia: i32 = dia_tok.parse().ok()?;
    let ano: i64 = ano_tok.parse().ok()?;
    let partes: Vec<&str> = hora_tok.split(':').collect();
    if partes.len() != 3 || !(1..=31).contains(&dia) || !(1000..=9999).contains(&ano) {
        return None;
    }
    let hora: i32 = partes[0].parse().ok()?;
    let min: i32 = partes[1].parse().ok()?;
    let seg: i32 = partes[2].parse().ok()?;
    if !(0..=23).contains(&hora) || !(0..=59).contains(&min) || !(0..=59).contains(&seg) {
        return None;
    }
    #[cfg(unix)]
    {
        let mut tm: Tm = unsafe { std::mem::zeroed() };
        tm.sec = seg;
        tm.min = min;
        tm.hour = hora;
        tm.mday = dia;
        tm.mon = (mes - 1) as i32;
        tm.year = (ano - 1900) as i32;
        tm.isdst = -1;
        let s = unsafe { mktime(&mut tm) };
        return (s != -1).then(|| s as f64 * 1000.0);
    }
    #[cfg(not(unix))]
    {
        let y = if mes <= 2 { ano - 1 } else { ano };
        let era = (if y >= 0 { y } else { y - 399 }) / 400;
        let yoe = y - era * 400;
        let doy = (153 * ((mes + 9) % 12) + 2) / 5 + i64::from(dia) - 1;
        let dias = era * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719_468;
        Some(
            (dias * 86_400_000
                + i64::from(hora) * 3_600_000
                + i64::from(min) * 60_000
                + i64::from(seg) * 1000) as f64,
        )
    }
}

/// `startTimesMatch` (`opencode-owner-time.cjs:106-111`), tolerância de 3000 ms.
pub(crate) fn start_times_match(left: &str, right: &str) -> bool {
    if left == right {
        return true;
    }
    match (start_time_ms(left), start_time_ms(right)) {
        (Some(l), Some(r)) => (l - r).abs() <= TOLERANCIA_MS,
        _ => false,
    }
}

#[cfg(test)]
#[path = "opencode_dono_hora_testes.rs"]
mod testes_dono_hora;
