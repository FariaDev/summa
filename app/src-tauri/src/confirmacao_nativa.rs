// S2-F: confirmação nativa destrutiva compartilhada (o `confirmDestructive`
// da 1.5.3). A máquina de diálogo é a mesma já provada em `janela.rs` —
// rfd direto para que Esc/fechar nunca vire confirmação — isolada aqui para
// backup nesta fatia e para atualização/link no merge de integração.
//
// Costura headless de prova: SÓ existe com a feature opcional `prova-dialogos`
// (harness). O build normal/release não lê `SUMMA_NATIVO_CASCA_CONFIRMAR` nem
// embute o nome da variável: `resposta_costura_headless` devolve `None` e o
// helper segue para o diálogo nativo (M3 do Duet 21/12).

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Manager};

static CONFIRMACAO_ABERTA: AtomicBool = AtomicBool::new(false);

/// Só o clique explícito no rótulo de confirmar confirma; cancelar, Esc,
/// fechamento e qualquer resposta sem botão valem recusa (fail-closed).
pub(crate) fn interpretar_clique_confirmacao(rotulo: Option<&str>, texto_confirmar: &str) -> bool {
    rotulo == Some(texto_confirmar)
}

/// Limpa um valor interpolado em diálogo nativo: remove controles C0/C1 e
/// bidi, colapsa espaços e limita em 200 caracteres. Quebras de linha do
/// molde não passam por aqui; elas pertencem ao texto resolvido no host.
pub(crate) fn sanitizar_texto_dialogo(texto: &str) -> String {
    let sem_controle: String = texto
        .chars()
        .filter(|c| {
            !c.is_control() && !matches!(c, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
        })
        .collect();
    sem_controle
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(200)
        .collect()
}

/// Interpreta a resposta da costura headless (`1`/`true`/`sim` confirma;
/// todo o resto cancela).
#[allow(dead_code)]
pub(crate) fn interpretar_resposta_costura(resposta: Option<&str>) -> bool {
    matches!(
        resposta.map(|v| v.trim().to_ascii_lowercase()).as_deref(),
        Some("1") | Some("true") | Some("sim")
    )
}

/// Lê a costura headless só quando a feature `prova-dialogos` foi compilada;
/// sem ela a função é inerte e não contém a leitura nem o nome da env.
#[cfg(feature = "prova-dialogos")]
fn resposta_costura_headless() -> Option<bool> {
    std::env::var("SUMMA_NATIVO_CASCA_CONFIRMAR")
        .ok()
        .map(|resposta| interpretar_resposta_costura(Some(&resposta)))
}

#[cfg(not(feature = "prova-dialogos"))]
fn resposta_costura_headless() -> Option<bool> {
    None
}

fn rotulo_do_resultado_confirmacao(resultado: &rfd::MessageDialogResult) -> Option<&str> {
    match resultado {
        rfd::MessageDialogResult::Custom(texto) => Some(texto.as_str()),
        _ => None,
    }
}

#[cfg(any(target_os = "macos", target_os = "windows"))]
async fn dialogo_confirmar_nativo(
    titulo: String,
    mensagem: String,
    texto_cancelar: String,
    confirmar: String,
    janela: tauri::WebviewWindow,
) -> rfd::MessageDialogResult {
    use rfd::{AsyncMessageDialog, MessageButtons, MessageLevel};
    let botoes = MessageButtons::OkCancelCustom(texto_cancelar, confirmar);
    AsyncMessageDialog::new()
        .set_title(titulo)
        .set_description(mensagem)
        .set_level(MessageLevel::Warning)
        .set_buttons(botoes)
        .set_parent(&janela)
        .show()
        .await
}

/// O que cada resposta do diálogo GTK quer dizer: só o clique nos botões leva
/// rótulo; Esc, fechar e o resto são `Cancel`.
#[cfg(target_os = "linux")]
fn resultado_da_resposta_gtk(
    resposta: gtk::ResponseType,
    texto_cancelar: &str,
    confirmar: &str,
) -> rfd::MessageDialogResult {
    match resposta {
        gtk::ResponseType::Accept => rfd::MessageDialogResult::Custom(confirmar.to_string()),
        gtk::ResponseType::Cancel => rfd::MessageDialogResult::Custom(texto_cancelar.to_string()),
        _ => rfd::MessageDialogResult::Cancel,
    }
}

#[cfg(target_os = "linux")]
fn abrir_dialogo_gtk(
    janela: &tauri::WebviewWindow,
    titulo: &str,
    mensagem: &str,
    texto_cancelar: String,
    confirmar: String,
    resposta: tokio::sync::oneshot::Sender<rfd::MessageDialogResult>,
) {
    use gtk::prelude::*;
    let pai = janela.gtk_window().ok();
    let dialogo = gtk::MessageDialog::new(
        pai.as_ref(),
        gtk::DialogFlags::MODAL | gtk::DialogFlags::DESTROY_WITH_PARENT,
        gtk::MessageType::Warning,
        gtk::ButtonsType::None,
        titulo,
    );
    dialogo.set_title(titulo);
    dialogo.set_secondary_text(Some(mensagem));
    dialogo.add_button(&texto_cancelar, gtk::ResponseType::Cancel);
    dialogo.add_button(&confirmar, gtk::ResponseType::Accept);
    dialogo.set_default_response(gtk::ResponseType::Cancel);
    let resposta = std::cell::Cell::new(Some(resposta));
    dialogo.connect_response(move |dialogo, clique| {
        if let Some(resposta) = resposta.take() {
            let _ = resposta.send(resultado_da_resposta_gtk(clique, &texto_cancelar, &confirmar));
        }
        unsafe { dialogo.destroy() };
    });
    dialogo.show_all();
}

/// Confirmação no Linux: o diálogo nasce na thread principal, a única que pode
/// chamar o GTK, e a resposta volta pelo canal, sem laço aninhado. Não dá para
/// pôr o `rfd` lá: o `show()` dele passa o diálogo a uma thread GTK própria e
/// espera, e a principal, parada com o contexto do GLib na mão, trancaria as
/// duas. Janela pai fechada solta o canal, e vale como recusa.
#[cfg(target_os = "linux")]
pub(crate) async fn dialogo_gtk(
    titulo: String,
    mensagem: String,
    texto_cancelar: String,
    confirmar: String,
    janela: tauri::WebviewWindow,
) -> rfd::MessageDialogResult {
    // Um NUL no texto faria o GTK entrar em pânico na thread principal.
    let [titulo, mensagem, texto_cancelar, confirmar] =
        [titulo, mensagem, texto_cancelar, confirmar].map(|texto| texto.replace('\0', ""));
    let (envio, resposta) = tokio::sync::oneshot::channel();
    let pai = janela.clone();
    let agendado = janela.run_on_main_thread(move || {
        abrir_dialogo_gtk(&pai, &titulo, &mensagem, texto_cancelar, confirmar, envio);
    });
    if agendado.is_err() {
        return rfd::MessageDialogResult::Cancel;
    }
    resposta.await.unwrap_or(rfd::MessageDialogResult::Cancel)
}

#[cfg(target_os = "linux")]
use dialogo_gtk as dialogo_confirmar_nativo;

/// Trava RAII de `CONFIRMACAO_ABERTA`: soltar o guard (fim normal, cancelamento,
/// drop do futuro ou panic) sempre devolve a flag para `false` (B4).
struct TravaConfirmacao<'a> {
    estado: &'a AtomicBool,
}

impl Drop for TravaConfirmacao<'_> {
    fn drop(&mut self) {
        self.estado.store(false, Ordering::SeqCst);
    }
}

fn adquirir_trava_confirmacao(estado: &AtomicBool) -> Option<TravaConfirmacao<'_>> {
    estado
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .ok()
        .map(|_| TravaConfirmacao { estado })
}

async fn confirmar_com_fonte<Fut>(estado: &AtomicBool, fonte: impl FnOnce() -> Fut) -> bool
where
    Fut: std::future::Future<Output = bool>,
{
    let Some(_trava) = adquirir_trava_confirmacao(estado) else {
        return false;
    };
    fonte().await
}

/// Confirmação nativa compartilhada: um diálogo por vez no processo,
/// parentado à janela `principal`; a segunda chamada e qualquer ausência de
/// janela/diálogo recusam sem confirmar. A costura headless só existe no
/// build com `prova-dialogos`.
pub(crate) async fn confirmar_nativo_compartilhado(
    app: &AppHandle,
    titulo: &str,
    detalhe: &str,
    confirmar: &str,
    cancelar: &str,
) -> Result<bool, String> {
    if let Some(confirmado) = resposta_costura_headless() {
        return Ok(confirmado);
    }
    let Some(janela) = app.get_webview_window("principal") else {
        return Ok(false);
    };
    let titulo = titulo.to_string();
    let detalhe = detalhe.to_string();
    let confirmar_texto = confirmar.to_string();
    let cancelar = cancelar.to_string();
    let confirmar_esperado = confirmar_texto.clone();
    let confirmado = confirmar_com_fonte(&CONFIRMACAO_ABERTA, move || async move {
        let resultado = dialogo_confirmar_nativo(
            titulo,
            detalhe,
            cancelar,
            confirmar_texto,
            janela,
        )
        .await;
        interpretar_clique_confirmacao(
            rotulo_do_resultado_confirmacao(&resultado),
            &confirmar_esperado,
        )
    })
    .await;
    Ok(confirmado)
}

#[cfg(test)]
mod testes {
    use super::*;
    use std::sync::atomic::AtomicUsize;

    #[test]
    fn helper_cancelamento_erro_e_fechamento_sao_falso() {
        assert!(!interpretar_clique_confirmacao(None, "Restaurar"));
        assert!(!interpretar_clique_confirmacao(Some("Cancelar"), "Restaurar"));
        assert!(!interpretar_clique_confirmacao(Some("Restaurar "), "Restaurar"));
        assert!(interpretar_clique_confirmacao(Some("Restaurar"), "Restaurar"));
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn dialogo_gtk_so_confirma_no_clique_do_botao() {
        let confirma = |resposta| {
            let resultado = resultado_da_resposta_gtk(resposta, "Cancelar", "Restaurar");
            interpretar_clique_confirmacao(rotulo_do_resultado_confirmacao(&resultado), "Restaurar")
        };
        assert!(confirma(gtk::ResponseType::Accept));
        for resposta in [gtk::ResponseType::Cancel, gtk::ResponseType::DeleteEvent, gtk::ResponseType::None] {
            assert!(!confirma(resposta), "{resposta:?} não pode confirmar");
        }
    }

    #[test]
    fn c1_segundo_dialogo_simultaneo_recusa() {
        let estado = AtomicBool::new(true);
        let chamadas = AtomicUsize::new(0);
        let resultado = tauri::async_runtime::block_on(confirmar_com_fonte(&estado, || {
            chamadas.fetch_add(1, Ordering::SeqCst);
            async { true }
        }));
        assert!(!resultado);
        assert_eq!(chamadas.load(Ordering::SeqCst), 0);
    }

    #[test]
    fn b4_trava_raii_libera_no_drop_e_no_panico() {
        let estado = AtomicBool::new(false);
        {
            let _trava = adquirir_trava_confirmacao(&estado).expect("primeira trava");
            assert!(adquirir_trava_confirmacao(&estado).is_none(), "segunda trava recusa");
        }
        assert!(!estado.load(Ordering::SeqCst), "drop da trava libera CONFIRMACAO_ABERTA");
        let panico = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let _trava = adquirir_trava_confirmacao(&estado).expect("trava antes do panico");
            panic!("falha simulada para provar o RAII");
        }));
        assert!(panico.is_err());
        assert!(!estado.load(Ordering::SeqCst), "panic não deixa CONFIRMACAO_ABERTA presa");
        assert!(adquirir_trava_confirmacao(&estado).is_some(), "trava volta a ficar livre");
    }

    #[test]
    fn b4_confirmar_com_fonte_libera_a_trava_apos_resultado() {
        let estado = AtomicBool::new(false);
        assert!(tauri::async_runtime::block_on(confirmar_com_fonte(&estado, || async { true })));
        assert!(!estado.load(Ordering::SeqCst));
        assert!(!tauri::async_runtime::block_on(confirmar_com_fonte(&estado, || async { false })));
        assert!(!estado.load(Ordering::SeqCst));
    }

    #[test]
    fn sanitizar_texto_dialogo_remove_controles_bidi_colapsa_e_limita() {
        let longo = "x".repeat(230);
        assert_eq!(sanitizar_texto_dialogo("  a\u{202e}b\u{7}c   d\t e  "), "abc d e");
        assert_eq!(sanitizar_texto_dialogo(&longo).chars().count(), 200);
    }

    #[test]
    fn interpretar_resposta_costura_so_confirma_verdadeiros_explicitos() {
        assert!(interpretar_resposta_costura(Some(" 1 ")));
        assert!(interpretar_resposta_costura(Some("TRUE")));
        assert!(interpretar_resposta_costura(Some("sim")));
        assert!(!interpretar_resposta_costura(Some("0")));
        assert!(!interpretar_resposta_costura(Some("nao")));
        assert!(!interpretar_resposta_costura(None));
    }

    #[test]
    fn helper_headless_respeita_costura_so_com_feature() {
        let _trava = crate::prova_envs::TRAVA_ENV_TESTES
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        let anterior = std::env::var_os("SUMMA_NATIVO_CASCA_CONFIRMAR");
        std::env::set_var("SUMMA_NATIVO_CASCA_CONFIRMAR", "sim");
        let sim = resposta_costura_headless();
        std::env::set_var("SUMMA_NATIVO_CASCA_CONFIRMAR", "nao");
        let nao = resposta_costura_headless();
        std::env::set_var("SUMMA_NATIVO_CASCA_CONFIRMAR", "lixo");
        let lixo = resposta_costura_headless();
        match anterior {
            Some(valor) => std::env::set_var("SUMMA_NATIVO_CASCA_CONFIRMAR", valor),
            None => std::env::remove_var("SUMMA_NATIVO_CASCA_CONFIRMAR"),
        }
        #[cfg(feature = "prova-dialogos")]
        {
            assert_eq!(sim, Some(true));
            assert_eq!(nao, Some(false));
            assert_eq!(lixo, Some(false));
        }
        #[cfg(not(feature = "prova-dialogos"))]
        {
            assert_eq!(sim, None, "sem a feature prova-dialogos a costura headless fica inerte");
            assert_eq!(nao, None, "sem a feature prova-dialogos a costura headless fica inerte");
            assert_eq!(lixo, None, "sem a feature prova-dialogos a costura headless fica inerte");
        }
    }
}
