//! Encerrar pelo Dock ou desligando o Mac (`applicationShouldTerminate:`).
//!
//! O tao não responde a esse pedido, e o AppKit encerrava na hora: o que ainda
//! não estava no disco se perdia. Aqui ele espera a mesma gravação do ⌘Q
//! (`casca-save-flush`) e só então encerra. `NSTerminateLater`, e não cancelar
//! e sair depois, para não interromper o desligamento do Mac.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::OnceLock;

use objc2::ffi::class_addMethod;
use objc2::runtime::{AnyObject, Imp, Sel};
use objc2::{msg_send, sel, MainThreadMarker};
use objc2_app_kit::NSApplication;

const JA: usize = 1;
const DEPOIS: usize = 2;

static APP: OnceLock<tauri::AppHandle> = OnceLock::new();
static ESPERANDO: AtomicBool = AtomicBool::new(false);

extern "C-unwind" fn deve_encerrar(_: *mut AnyObject, _: Sel, _: *mut AnyObject) -> usize {
    let Some(app) = APP.get() else { return JA };
    if !crate::gravar_antes_de_sair(app) {
        return JA;
    }
    if !ESPERANDO.swap(true, Ordering::SeqCst) {
        let alvo = app.clone();
        std::thread::spawn(move || {
            if crate::fechamento::ESPERA.venceu(|| !ESPERANDO.load(Ordering::SeqCst)) {
                diag!("[casca-janela] teto do flush estourou; encerrando à força");
                let _ = alvo.run_on_main_thread(|| { gravado(); });
            }
        });
    }
    DEPOIS
}

/// A gravação acabou: solta o encerramento que esperava. `false` se ninguém
/// tinha pedido por aqui.
pub(crate) fn gravado() -> bool {
    let Some(marca) = MainThreadMarker::new() else { return false };
    if !ESPERANDO.swap(false, Ordering::SeqCst) {
        return false;
    }
    NSApplication::sharedApplication(marca).replyToApplicationShouldTerminate(true);
    true
}

pub(crate) fn instalar(app: &tauri::AppHandle) {
    let Some(marca) = MainThreadMarker::new() else { return };
    let _ = APP.set(app.clone());
    let aplicacao = NSApplication::sharedApplication(marca);
    unsafe {
        let delegado: *mut AnyObject = msg_send![&*aplicacao, delegate];
        let Some(delegado) = delegado.as_ref() else { return };
        let classe = std::ptr::from_ref(delegado.class()).cast_mut();
        let metodo: extern "C-unwind" fn(*mut AnyObject, Sel, *mut AnyObject) -> usize = deve_encerrar;
        let metodo: Imp = std::mem::transmute(metodo);
        let novo = class_addMethod(classe, sel!(applicationShouldTerminate:), metodo, c"Q@:@".as_ptr());
        if !novo.as_bool() {
            diag!("[casca-janela] applicationShouldTerminate: já existia; o Dock encerra sem esperar a gravação");
        }
    }
}
