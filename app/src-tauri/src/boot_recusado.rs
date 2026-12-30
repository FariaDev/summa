//! Abertura recusada: a pasta de dados não pode ser usada (migração,
//! restauração interrompida ou config sem leitura) e o app só mostra o aviso.
//!
//! O `blocking_show` do plugin de diálogo não pode rodar na thread principal,
//! onde o `setup` roda; o `show` dele pode, nos três sistemas, mas precisa que
//! o `setup` termine e o laço de eventos gire. Enquanto o aviso está aberto a
//! janela fica escondida e nenhum comando da casca é atendido: a página já
//! carregada não lê nem grava a pasta. Fechado o aviso, o processo sai.

use std::sync::atomic::{AtomicBool, Ordering};

static RECUSADO: AtomicBool = AtomicBool::new(false);

pub(crate) struct Recusa {
    pub titulo: &'static str,
    pub mensagem: String,
}

pub(crate) fn recusado() -> bool {
    RECUSADO.load(Ordering::SeqCst)
}

pub(crate) fn recusar(app: &tauri::AppHandle, recusa: Recusa) {
    use tauri::Manager;
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
    RECUSADO.store(true, Ordering::SeqCst);
    if let Some(janela) = app.get_webview_window("principal") {
        let _ = janela.hide();
    }
    app.dialog()
        .message(recusa.mensagem)
        .title(recusa.titulo)
        .kind(MessageDialogKind::Error)
        .buttons(MessageDialogButtons::Ok)
        .show(|_| std::process::exit(1));
}

/// Os comandos da casca atrás da recusa.
pub(crate) fn com_guarda(
    comandos: impl Fn(tauri::ipc::Invoke<tauri::Wry>) -> bool + Send + Sync + 'static,
) -> impl Fn(tauri::ipc::Invoke<tauri::Wry>) -> bool + Send + Sync + 'static {
    guardar(recusado, |pedido| pedido.resolver.reject("abertura recusada: a pasta de dados não está disponível"), comandos)
}

fn guardar<P>(
    recusado: impl Fn() -> bool + Send + Sync + 'static,
    recusar: impl Fn(P) + Send + Sync + 'static,
    comandos: impl Fn(P) -> bool + Send + Sync + 'static,
) -> impl Fn(P) -> bool + Send + Sync + 'static {
    move |pedido| {
        if recusado() {
            recusar(pedido);
            return true;
        }
        comandos(pedido)
    }
}

#[cfg(test)]
mod testes {
    use super::*;
    use std::sync::{Arc, Mutex};

    #[test]
    fn com_a_abertura_recusada_nenhum_comando_e_atendido() {
        let fechado = Arc::new(AtomicBool::new(false));
        let vistos = Arc::new(Mutex::new(Vec::new()));
        let (f, recusas, atendidos) = (fechado.clone(), vistos.clone(), vistos.clone());
        let tratar = guardar(
            move || f.load(Ordering::SeqCst),
            move |p: &str| recusas.lock().unwrap().push(format!("recusado {p}")),
            move |p: &str| {
                atendidos.lock().unwrap().push(format!("atendido {p}"));
                p != "desconhecido"
            },
        );
        assert!(tratar("casca_config"));
        assert!(!tratar("desconhecido"));
        fechado.store(true, Ordering::SeqCst);
        assert!(tratar("casca_gravar_estado"));
        assert_eq!(
            *vistos.lock().unwrap(),
            ["atendido casca_config", "atendido desconhecido", "recusado casca_gravar_estado"]
        );
    }
}
