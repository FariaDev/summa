//! `alert`/`confirm` da página síncronos e nativos, como no Electron 1.5.3.
//!
//! O renderer fiel chama `window.confirm` antes de apagar (anotação do PDF,
//! item da revisão, fila, estatísticas...) e espera um `bool` na hora. O init
//! script do `tauri-plugin-dialog` troca `alert`/`confirm` por versões que
//! devolvem Promise pelo IPC; a casca usa o plugin só pelo Rust, então o
//! plugin daqui, registrado antes dele, mantém os nativos da webview
//! (`dialogo-pagina.js`). WebKitGTK e WebView2 já mostram o painel nativo; o
//! WKWebView, sem `WKUIDelegate` para eles, cancelaria tudo calado — no
//! macOS o delegado do wry ganha os dois painéis com `NSAlert`.

use tauri::plugin::{Builder, TauriPlugin};
use tauri::Runtime;

pub const SCRIPT: &str = include_str!("dialogo-pagina.js");

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    let construtor = Builder::new("dialogo-pagina").js_init_script(SCRIPT.to_string());
    #[cfg(target_os = "macos")]
    let construtor = construtor.on_webview_ready(|webview| {
        let _ = webview.with_webview(|pv| macos::instalar_paineis(pv.inner().cast()));
    });
    construtor.build()
}

#[cfg(target_os = "macos")]
mod macos {
    use block2::Block;
    use objc2::ffi::class_addMethod;
    use objc2::runtime::{AnyClass, AnyObject, Bool, Imp, Sel};
    use objc2::{msg_send, sel, MainThreadMarker};
    use objc2_app_kit::{NSAlert, NSAlertFirstButtonReturn};
    use objc2_foundation::NSString;

    /// Acrescenta ao delegado de UI da webview os painéis de `alert` e
    /// `confirm` que ele não tem (um método que o wry já implemente fica) e o
    /// reatribui à webview.
    pub fn instalar_paineis(webview: *mut AnyObject) {
        if webview.is_null() {
            return;
        }
        let delegado: *mut AnyObject = unsafe { msg_send![webview, UIDelegate] };
        let Some(delegado) = (unsafe { delegado.as_ref() }) else {
            return;
        };
        let classe = delegado.class() as *const AnyClass as *mut AnyClass;
        unsafe {
            let alerta: unsafe extern "C-unwind" fn(_, _, _, _, _, _) = painel_alerta;
            let confirmacao: unsafe extern "C-unwind" fn(_, _, _, _, _, _) = painel_confirmacao;
            class_addMethod(
                classe,
                sel!(webView:runJavaScriptAlertPanelWithMessage:initiatedByFrame:completionHandler:),
                std::mem::transmute::<_, Imp>(alerta),
                c"v@:@@@@?".as_ptr(),
            );
            class_addMethod(
                classe,
                sel!(webView:runJavaScriptConfirmPanelWithMessage:initiatedByFrame:completionHandler:),
                std::mem::transmute::<_, Imp>(confirmacao),
                c"v@:@@@@?".as_ptr(),
            );
            // O WebKit guarda ao receber o delegado quais seletores ele
            // responde; reatribuir faz ele ver os métodos novos. O wry
            // mantém o delegado vivo, então o `nil` intermediário é seguro.
            let _: () = msg_send![webview, setUIDelegate: std::ptr::null_mut::<AnyObject>()];
            let _: () = msg_send![webview, setUIDelegate: delegado];
        }
    }

    /// Mostra o aviso modal; devolve se o primeiro botão foi o clicado.
    fn mostrar(mensagem: &NSString, botoes: &[&str]) -> bool {
        let Some(mtm) = MainThreadMarker::new() else {
            return false;
        };
        let aviso = NSAlert::new(mtm);
        aviso.setMessageText(mensagem);
        for rotulo in botoes {
            aviso.addButtonWithTitle(&NSString::from_str(rotulo));
        }
        aviso.runModal() == NSAlertFirstButtonReturn
    }

    unsafe extern "C-unwind" fn painel_alerta(
        _delegado: &AnyObject,
        _cmd: Sel,
        _webview: *mut AnyObject,
        mensagem: &NSString,
        _quadro: *mut AnyObject,
        concluir: &Block<dyn Fn()>,
    ) {
        mostrar(mensagem, &["OK"]);
        concluir.call(());
    }

    unsafe extern "C-unwind" fn painel_confirmacao(
        _delegado: &AnyObject,
        _cmd: Sel,
        _webview: *mut AnyObject,
        mensagem: &NSString,
        _quadro: *mut AnyObject,
        concluir: &Block<dyn Fn(Bool)>,
    ) {
        let ok = mostrar(mensagem, &["OK", "Cancel"]);
        concluir.call((Bool::new(ok),));
    }
}
