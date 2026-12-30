//! Atalho global Ctrl+Shift+C no Windows (P0-1): o plugin oficial
//! registra a combinação pelo `RegisterHotKey` do sistema, como o
//! Electron fiel registrava nas três plataformas. O tratador acorda só
//! a janela principal (`super::disparar_se_ligado`), igual ao Carbon.
//!
//! Compila também sob `cfg(test)` no macOS para a API do plugin ser
//! conferida pelo `cargo test` local; em produção só entra no Windows.

use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

/// A combinação do Conferir: Ctrl+Shift+C (o `CommandOrControl+Shift+C` fiel).
pub fn atalho() -> Shortcut {
    Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyC)
}

/// Registra a combinação uma vez; `false` quando o sistema recusa
/// (outro programa já tem a combinação) — o `register` fiel.
pub fn registrar_atalho(app: &tauri::AppHandle) -> bool {
    app.global_shortcut()
        .on_shortcut(atalho(), |app, _atalho, evento| {
            if evento.state == ShortcutState::Pressed {
                super::disparar_se_ligado(app);
            }
        })
        .is_ok()
}

/// Solta o registro do atalho (o `unregister` fiel ao desligar).
pub fn soltar_atalho(app: &tauri::AppHandle, interno: &mut super::InternoGlobal) -> bool {
    if !interno.registered {
        return true;
    }
    let soltou = app.global_shortcut().unregister(atalho()).is_ok();
    interno.registered = false;
    soltou
}
