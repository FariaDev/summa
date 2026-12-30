//! Redução de memória do WebView2 no Windows quando a janela é minimizada.
//!
//! Usa `ICoreWebView2_19::SetMemoryUsageTargetLevel`:
//! - `LOW` quando a janela principal (`principal`) ou a lateral solta
//!   (`mesa-sidechat`) é minimizada: o Chromium libera caches e
//!   páginas ociosas da RAM sem suspender JS, SSE do tutor, sons nem
//!   notificações (ao contrário de `TrySuspend`).
//! - `NORMAL` antes de a janela voltar a aparecer (`unminimize`/`show`, foco
//!   ou restauração).
//!
//! Em runtimes WebView2 antigos sem `ICoreWebView2_19`, o `cast` falha em
//! silêncio. Fora do Windows é no-op; a máquina de estados compila e testa em
//! todos os sistemas.

use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

/// Alvo de uso de memória do WebView2.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
pub(crate) enum NivelMemoria {
    Normal,
    Baixo,
}

/// Só a janela principal e a lateral solta têm ciclo de vida de janela do
/// usuário; janelas ocultas de impressão/material ficam fora.
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
pub(crate) fn janela_acompanhada(rotulo: &str) -> bool {
    rotulo == crate::janela::ROTULO_PRINCIPAL || rotulo == crate::janela::ROTULO_LATERAL
}

/// Só minimizada -> `Baixo`. Escondida não conta: a janela nasce escondida, e o
/// nível baixo na partida atrasaria a abertura e podia ficar até o primeiro foco.
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
pub(crate) fn nivel_desejado(minimizada: bool) -> NivelMemoria {
    if minimizada {
        NivelMemoria::Baixo
    } else {
        NivelMemoria::Normal
    }
}

/// Decide o próximo nível diante de um evento da janela. `Focused(true)` força
/// `Normal` imediatamente (sem depender da ordem entre foco e unminimize); nos
/// demais eventos (`Focused(false)`, `Resized`), lê o estado real da janela.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
pub(crate) enum AcaoEvento {
    Aplicar(NivelMemoria),
    Esquecer,
    Ignorar,
}

#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
pub(crate) fn acao_para_evento(
    rotulo: &str,
    evento: &tauri::WindowEvent,
    ler_minimizada: impl FnOnce() -> bool,
) -> AcaoEvento {
    if !janela_acompanhada(rotulo) {
        return AcaoEvento::Ignorar;
    }
    match evento {
        tauri::WindowEvent::Destroyed => AcaoEvento::Esquecer,
        tauri::WindowEvent::Focused(true) => AcaoEvento::Aplicar(NivelMemoria::Normal),
        tauri::WindowEvent::Focused(false) | tauri::WindowEvent::Resized(_) => {
            AcaoEvento::Aplicar(nivel_desejado(ler_minimizada()))
        }
        _ => AcaoEvento::Ignorar,
    }
}

/// Estado por janela, puro e idempotente: o WebView2 nasce em `NORMAL`, então
/// só devolve `Some` quando há mudança real (evita chamadas COM repetidas a
/// cada `Resized`/`Focused` e no arranque).
#[derive(Default)]
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
struct ControleMemoria {
    por_janela: HashMap<String, NivelMemoria>,
}

#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
impl ControleMemoria {
    fn registrar(&mut self, rotulo: &str, desejado: NivelMemoria) -> Option<NivelMemoria> {
        if !janela_acompanhada(rotulo) {
            return None;
        }
        let atual = self
            .por_janela
            .get(rotulo)
            .copied()
            .unwrap_or(NivelMemoria::Normal);
        if atual == desejado {
            return None;
        }
        self.por_janela.insert(rotulo.to_string(), desejado);
        Some(desejado)
    }

    fn esquecer(&mut self, rotulo: &str) {
        self.por_janela.remove(rotulo);
    }
}

#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn controle() -> &'static Mutex<ControleMemoria> {
    static CONTROLE: OnceLock<Mutex<ControleMemoria>> = OnceLock::new();
    CONTROLE.get_or_init(|| Mutex::new(ControleMemoria::default()))
}

#[cfg(target_os = "windows")]
fn aplicar_webview2(janela: &tauri::WebviewWindow, nivel: NivelMemoria) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
    };
    use windows::core::Interface as _;

    let rotulo = janela.label().to_string();
    /* `with_webview` enfileira na thread da UI sem bloquear quem chama, e
       `SetMemoryUsageTargetLevel` é um sinal assíncrono ao Chromium: não
       atrasa o voltar nem pausa JS, SSE do tutor, sons ou notificações. */
    let _ = janela.with_webview(move |pv| {
        let Ok(nucleo) = (unsafe { pv.controller().CoreWebView2() }) else {
            return;
        };
        let Ok(wv19) = nucleo.cast::<ICoreWebView2_19>() else {
            // Runtime WebView2 antigo sem ICoreWebView2_19: falha silenciosa.
            return;
        };
        let alvo = match nivel {
            NivelMemoria::Baixo => COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
            NivelMemoria::Normal => COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
        };
        if let Err(erro) = unsafe { wv19.SetMemoryUsageTargetLevel(alvo) } {
            diag!("[casca-memoria] {rotulo}: SetMemoryUsageTargetLevel({nivel:?}) falhou: {erro}");
        }
    });
}

#[cfg(target_os = "windows")]
fn aplicar_se_mudou(janela: &tauri::WebviewWindow, desejado: NivelMemoria) {
    let mudanca = controle()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .registrar(janela.label(), desejado);
    if let Some(nivel) = mudanca {
        aplicar_webview2(janela, nivel);
    }
}

/// Deve ser chamado ANTES de `unminimize()` / `show()` para devolver o
/// WebView2 a `NORMAL` antes de a janela voltar à tela.
pub(crate) fn preparar_visivel(janela: &tauri::WebviewWindow) {
    #[cfg(target_os = "windows")]
    aplicar_se_mudou(janela, NivelMemoria::Normal);
    #[cfg(not(target_os = "windows"))]
    let _ = janela;
}

/// Sincroniza o nível com a janela minimizada ou não
/// (por exemplo, logo após `janela.minimize()`).
pub(crate) fn sincronizar_webview(janela: &tauri::WebviewWindow) {
    #[cfg(target_os = "windows")]
    {
        let minimizada = janela.is_minimized().unwrap_or(false);
        aplicar_se_mudou(janela, nivel_desejado(minimizada));
    }
    #[cfg(not(target_os = "windows"))]
    let _ = janela;
}

/// Acompanha minimização, restauração e destruição da janela
/// principal e da lateral solta em `on_window_event`.
pub(crate) fn ao_evento_janela(janela: &tauri::Window, evento: &tauri::WindowEvent) {
    #[cfg(target_os = "windows")]
    {
        use tauri::Manager as _;
        match acao_para_evento(janela.label(), evento, || janela.is_minimized().unwrap_or(false)) {
            AcaoEvento::Aplicar(desejado) => {
                if let Some(webview) = janela.app_handle().get_webview_window(janela.label()) {
                    aplicar_se_mudou(&webview, desejado);
                }
            }
            AcaoEvento::Esquecer => {
                controle()
                    .lock()
                    .unwrap_or_else(|e| e.into_inner())
                    .esquecer(janela.label());
            }
            AcaoEvento::Ignorar => {}
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = (janela, evento);
}

#[cfg(test)]
mod testes {
    use super::*;
    use crate::janela::{ROTULO_LATERAL, ROTULO_PRINCIPAL};
    use tauri::{PhysicalSize, WindowEvent};

    #[test]
    fn acompanha_so_principal_e_lateral_solta() {
        assert!(janela_acompanhada(ROTULO_PRINCIPAL));
        assert!(janela_acompanhada(ROTULO_LATERAL));
        assert!(!janela_acompanhada(crate::impressao::ROTULO_JANELA));
        assert!(!janela_acompanhada(crate::material_pdf::ROTULO_JANELA));
        assert!(!janela_acompanhada("outra"));
    }

    #[test]
    fn so_minimizada_pede_nivel_baixo() {
        assert_eq!(nivel_desejado(false), NivelMemoria::Normal);
        assert_eq!(nivel_desejado(true), NivelMemoria::Baixo);
    }

    #[test]
    fn transicoes_sao_idempotentes_e_independentes_entre_principal_e_lateral() {
        let mut c = ControleMemoria::default();

        // Nasce em NORMAL: pedir NORMAL no arranque ou no foco não dispara COM.
        assert_eq!(c.registrar(ROTULO_PRINCIPAL, NivelMemoria::Normal), None);
        assert_eq!(c.registrar(ROTULO_LATERAL, NivelMemoria::Normal), None);

        // Minimizar principal muda para Baixo uma só vez.
        assert_eq!(
            c.registrar(ROTULO_PRINCIPAL, NivelMemoria::Baixo),
            Some(NivelMemoria::Baixo)
        );
        assert_eq!(c.registrar(ROTULO_PRINCIPAL, NivelMemoria::Baixo), None);

        // A lateral solta continua independente.
        assert_eq!(
            c.registrar(ROTULO_LATERAL, NivelMemoria::Baixo),
            Some(NivelMemoria::Baixo)
        );

        // Preparar para reaparecer (antes de unminimize/show) volta para Normal.
        assert_eq!(
            c.registrar(ROTULO_PRINCIPAL, NivelMemoria::Normal),
            Some(NivelMemoria::Normal)
        );
        assert_eq!(c.registrar(ROTULO_PRINCIPAL, NivelMemoria::Normal), None);

        // A lateral ainda está em Baixo e volta para Normal ao reaparecer.
        assert_eq!(
            c.registrar(ROTULO_LATERAL, NivelMemoria::Normal),
            Some(NivelMemoria::Normal)
        );

        // Janela oculta auxiliar nunca dispara transição.
        assert_eq!(
            c.registrar(crate::impressao::ROTULO_JANELA, NivelMemoria::Baixo),
            None
        );
    }

    #[test]
    fn esquecer_janela_destruida_limpa_estado_para_proxima_abertura() {
        let mut c = ControleMemoria::default();
        assert_eq!(
            c.registrar(ROTULO_LATERAL, NivelMemoria::Baixo),
            Some(NivelMemoria::Baixo)
        );
        c.esquecer(ROTULO_LATERAL);
        // Ao reabrir a lateral, ela nasce em NORMAL: pedir NORMAL é no-op e
        // minimizar depois dispara Baixo novamente.
        assert_eq!(c.registrar(ROTULO_LATERAL, NivelMemoria::Normal), None);
        assert_eq!(
            c.registrar(ROTULO_LATERAL, NivelMemoria::Baixo),
            Some(NivelMemoria::Baixo)
        );
    }

    #[test]
    fn eventos_de_janela_mapeiam_foco_redimensionar_e_destruir() {
        // Focused(true) volta para Normal imediatamente sem precisar ler estado.
        assert_eq!(
            acao_para_evento(ROTULO_PRINCIPAL, &WindowEvent::Focused(true), || {
                panic!("não deve consultar estado em Focused(true)")
            }),
            AcaoEvento::Aplicar(NivelMemoria::Normal)
        );

        // Resized com janela minimizada -> Baixo (principal e lateral).
        let resized_zero = WindowEvent::Resized(PhysicalSize::new(0, 0));
        assert_eq!(
            acao_para_evento(ROTULO_PRINCIPAL, &resized_zero, || true),
            AcaoEvento::Aplicar(NivelMemoria::Baixo)
        );
        assert_eq!(
            acao_para_evento(ROTULO_LATERAL, &resized_zero, || true),
            AcaoEvento::Aplicar(NivelMemoria::Baixo)
        );

        // Focused(false) com a janela minimizada -> Baixo; aberta -> Normal.
        assert_eq!(
            acao_para_evento(ROTULO_PRINCIPAL, &WindowEvent::Focused(false), || true),
            AcaoEvento::Aplicar(NivelMemoria::Baixo)
        );
        assert_eq!(
            acao_para_evento(ROTULO_PRINCIPAL, &WindowEvent::Focused(false), || false),
            AcaoEvento::Aplicar(NivelMemoria::Normal)
        );

        // Resized após restaurar (mesmo sem foco) -> Normal.
        let resized_ok = WindowEvent::Resized(PhysicalSize::new(1280, 800));
        assert_eq!(
            acao_para_evento(ROTULO_LATERAL, &resized_ok, || false),
            AcaoEvento::Aplicar(NivelMemoria::Normal)
        );

        // Destroyed -> Esquecer; janelas auxiliares -> Ignorar.
        assert_eq!(
            acao_para_evento(ROTULO_LATERAL, &WindowEvent::Destroyed, || false),
            AcaoEvento::Esquecer
        );
        assert_eq!(
            acao_para_evento(crate::impressao::ROTULO_JANELA, &resized_zero, || true),
            AcaoEvento::Ignorar
        );
    }
}
