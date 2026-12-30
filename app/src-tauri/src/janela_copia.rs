//! Janela "Copiando seus estudos" da primeira abertura.
//!
//! A cópia da pasta da 1.5.3 (`migracao.rs`) roda numa thread própria, para o
//! laço de eventos girar e a janela responder. A `principal` só nasce depois
//! dela: antes, a página leria uma pasta que ainda não existe. A janela é só
//! enfeite: se não abrir, a cópia segue igual. Cópia curta não a mostra.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::RecvTimeoutError;
use std::sync::Arc;
use std::time::{Duration, Instant};

use tauri::{Manager, WebviewWindowBuilder};

use crate::migracao::Progresso;

pub(crate) const ROTULO: &str = "copia-estudos";

const ESPERA: Duration = Duration::from_millis(500);
const PASSO: Duration = Duration::from_millis(200);

static EM_CURSO: AtomicBool = AtomicBool::new(false);

pub(crate) fn em_curso() -> bool {
    EM_CURSO.load(Ordering::SeqCst)
}

/// Passada a espera, só vale mostrar se, no ritmo de agora, ainda falta mais de
/// um segundo: a janela que mal aparece e some só pisca.
fn vale_mostrar(passou: Duration, parte: f64) -> bool {
    passou >= ESPERA && passou.as_secs_f64() * (1.0 - parte) > parte
}

/// Copia fora da thread principal e entrega o resultado nela.
pub(crate) fn rodar<R: Send + 'static>(
    app: &tauri::AppHandle,
    idioma: String,
    tema: String,
    copiar: impl FnOnce(&Progresso) -> R + Send + 'static,
    depois: impl FnOnce(&tauri::AppHandle, R) + Send + 'static,
) {
    EM_CURSO.store(true, Ordering::SeqCst);
    let progresso = Arc::new(Progresso::default());
    let (enviar, receber) = std::sync::mpsc::channel();
    let da_copia = progresso.clone();
    std::thread::spawn(move || {
        let _ = enviar.send(copiar(&da_copia));
    });
    let app = app.clone();
    std::thread::spawn(move || {
        let inicio = Instant::now();
        let mut pedida = false;
        let resultado = loop {
            match receber.recv_timeout(PASSO) {
                Ok(resultado) => break resultado,
                Err(RecvTimeoutError::Timeout) => {}
                /* A cópia quebrou sem resposta: sair com erro faz a 1.5.4 voltar. */
                Err(RecvTimeoutError::Disconnected) => std::process::exit(1),
            }
            let parte = progresso.parte();
            if !pedida && vale_mostrar(inicio.elapsed(), parte) {
                pedida = true;
                let (alvo, idioma, tema) = (app.clone(), idioma.clone(), tema.clone());
                let _ = app.run_on_main_thread(move || {
                    if let Err(erro) = abrir(&alvo, &idioma, &tema) {
                        eprintln!("[copia] a janela da cópia não abriu: {erro}");
                    }
                });
            }
            if let Some(janela) = app.get_webview_window(ROTULO) {
                let _ = janela.eval(format!("window.progresso?.({parte:.3})"));
            }
        };
        let alvo = app.clone();
        let _ = app.run_on_main_thread(move || {
            EM_CURSO.store(false, Ordering::SeqCst);
            /* A principal nasce antes de esta sair: sem janela nenhuma o app encerra. */
            depois(&alvo, resultado);
            if crate::boot_recusado::recusado() {
                return;
            }
            if let Some(janela) = alvo.get_webview_window(ROTULO) {
                let _ = janela.destroy();
            }
        });
    });
}

fn abrir(app: &tauri::AppHandle, idioma: &str, tema: &str) -> tauri::Result<()> {
    let url = tauri::WebviewUrl::App(format!("copiando.html?lang={idioma}&tema={tema}").into());
    let construtor =
        crate::isolamento_webview::aplicar(WebviewWindowBuilder::new(app, ROTULO, url))
            .title("Summa")
            .inner_size(440.0, 240.0)
            .center()
            .resizable(false)
            .maximizable(false)
            .closable(false)
            /* Escondida até a página pintar (`carregada`), para não abrir em branco. */
            .visible(false)
            .theme(match tema {
                "light" => Some(tauri::Theme::Light),
                "dark" => Some(tauri::Theme::Dark),
                _ => None,
            });
    #[cfg(target_os = "macos")]
    let construtor = construtor
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true);
    construtor.build().map(|_| ())
}

/// A página da cópia terminou de carregar.
pub(crate) fn carregada(webview: &tauri::Webview) {
    if em_curso() {
        let _ = webview.window().show();
    }
}

/// Segunda abertura durante a cópia: traz a janela dela para a frente.
pub(crate) fn mostrar(app: &tauri::AppHandle) {
    if let Some(janela) = app.get_webview_window(ROTULO) {
        let _ = janela.unminimize();
        let _ = janela.set_focus();
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn so_aparece_quando_ainda_falta_mais_de_um_segundo() {
        let ms = Duration::from_millis;
        assert!(!vale_mostrar(ms(400), 0.0), "antes de meio segundo, nunca");
        assert!(vale_mostrar(ms(600), 0.0));
        assert!(vale_mostrar(ms(600), 0.2));
        assert!(!vale_mostrar(ms(600), 0.5), "falta 0,6 s");
        assert!(vale_mostrar(ms(5000), 0.5));
        assert!(!vale_mostrar(ms(5000), 1.0));
    }
}
