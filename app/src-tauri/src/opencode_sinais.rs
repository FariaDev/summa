//! Tratamento POSIX de SIGHUP/SIGINT/SIGTERM com paridade com o Electron da
//! 1.5.3 (`shell/browser/electron_browser_main_parts_posix.cc`): o handler
//! async-signal-safe só marca o átomo e escreve o número do sinal no pipe;
//! uma thread normal lê o pipe e executa a parada do servidor antes de pedir a
//! saída ao Tauri (`AppHandle::exit`), passando pelo `RunEvent::Exit` de
//! sempre. Cada sinal restaura só o próprio default: repetir o mesmo derruba na
//! hora; um diferente (SIGHUP e depois SIGTERM, no logout) não corta a parada.

use std::ffi::c_void;
use std::sync::atomic::{AtomicBool, AtomicI32, Ordering};
use std::time::Duration;

const SIGHUP: i32 = 1;
const SIGINT: i32 = 2;
const SIGTERM: i32 = 15;
const SIG_DFL: usize = 0;
const SIG_ERR: usize = usize::MAX;

extern "C" {
    fn signal(signum: i32, handler: usize) -> usize;
    fn pipe(fds: *mut i32) -> i32;
    fn read(fd: i32, buf: *mut c_void, count: usize) -> isize;
    fn write(fd: i32, buf: *const c_void, count: usize) -> isize;
    fn close(fd: i32) -> i32;
}

static PIPE_ESCRITA: AtomicI32 = AtomicI32::new(-1);
static INSTALADO: AtomicBool = AtomicBool::new(false);

extern "C" fn ao_receber_sinal(sinal: i32) {
    /* Um tiro de graça, como o GracefulShutdownHandler do Electron. */
    unsafe {
        signal(sinal, SIG_DFL);
    }
    let fd = PIPE_ESCRITA.load(Ordering::SeqCst);
    if fd >= 0 {
        let byte = sinal as u8;
        unsafe {
            write(fd, &byte as *const u8 as *const c_void, 1);
        }
    }
}

/// Instala o pipe, a thread de trabalho e os handlers de SIGHUP/SIGINT/SIGTERM
/// (POSIX). A thread chama `quando_encerrar` uma única vez por sinal.
pub(crate) fn instalar<F>(quando_encerrar: F) -> bool
where
    F: FnOnce() + Send + 'static,
{
    if INSTALADO.swap(true, Ordering::SeqCst) {
        return false;
    }
    let mut fds = [0i32; 2];
    if unsafe { pipe(fds.as_mut_ptr()) } != 0 {
        INSTALADO.store(false, Ordering::SeqCst);
        return false;
    }
    PIPE_ESCRITA.store(fds[1], Ordering::SeqCst);
    let leitura = fds[0];
    let thread = std::thread::Builder::new()
        .name("opencode-sinal".to_string())
        .spawn(move || {
            let mut byte = 0u8;
            let lido = unsafe { read(leitura, &mut byte as *mut u8 as *mut c_void, 1) };
            unsafe {
                close(leitura);
            }
            if lido == 1 {
                quando_encerrar();
            }
        });
    if thread.is_err() {
        PIPE_ESCRITA.store(-1, Ordering::SeqCst);
        unsafe {
            close(fds[0]);
            close(fds[1]);
        }
        INSTALADO.store(false, Ordering::SeqCst);
        return false;
    }
    let handler = ao_receber_sinal as extern "C" fn(i32) as usize;
    let ok_term = unsafe { signal(SIGTERM, handler) } != SIG_ERR;
    let ok_int = unsafe { signal(SIGINT, handler) } != SIG_ERR;
    let ok_hup = unsafe { signal(SIGHUP, handler) } != SIG_ERR;
    if !(ok_term && ok_int && ok_hup) {
        unsafe {
            signal(SIGTERM, SIG_DFL);
            signal(SIGINT, SIG_DFL);
            signal(SIGHUP, SIG_DFL);
        }
        PIPE_ESCRITA.store(-1, Ordering::SeqCst);
        unsafe {
            close(fds[1]);
        }
        INSTALADO.store(false, Ordering::SeqCst);
        return false;
    }
    true
}

/// Prazo total do `before-quit` fiel (`desk/main.cjs:465`): 3 s para a parada
/// do servidor antes de pedir a saída ao Tauri.
pub(crate) const PRAZO_SAIDA: Duration = Duration::from_secs(3);

#[cfg(test)]
#[path = "opencode_sinais_testes.rs"]
mod testes_sinais;
