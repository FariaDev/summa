//! Teto do host para o fechar da janela (`renderer-save-host.cjs` da 1.5.3):
//! a página tem 1,5 s para responder ao pedido de save; travada ou caída, a
//! janela fecha mesmo assim, e pedir de novo durante a espera não faz nada.
//!
//! Na 1.5.3 o save é uma chamada só e termina no processo principal mesmo com
//! a janela destruída. Aqui a própria página faz as gravações em sequência:
//! destruí-la cortaria um save que está andando. Por isso a página avisa que
//! começou e, daí, vale o teto dela (3 s, `descarregarEFechar`) além do 1,5 s.

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

const PASSO: Duration = Duration::from_millis(25);

pub(crate) struct EsperaDoSave {
    pedida: AtomicBool,
    em_curso: AtomicBool,
    resposta: Duration,
    teto_da_pagina: Duration,
}

impl EsperaDoSave {
    pub(crate) const fn nova(resposta: Duration, teto_da_pagina: Duration) -> Self {
        Self { pedida: AtomicBool::new(false), em_curso: AtomicBool::new(false), resposta, teto_da_pagina }
    }

    /// `true` só no primeiro pedido: é quem avisa a página e arma o teto.
    pub(crate) fn pedir(&self) -> bool {
        !self.pedida.swap(true, Ordering::SeqCst)
    }

    pub(crate) fn pagina_respondeu(&self) {
        self.em_curso.store(true, Ordering::SeqCst);
    }

    /// Espera a página concluir; `true` quando o prazo venceu sem isso.
    pub(crate) fn venceu(&self, concluido: impl Fn() -> bool) -> bool {
        let inicio = Instant::now();
        loop {
            if concluido() {
                return false;
            }
            let extra = if self.em_curso.load(Ordering::SeqCst) { self.teto_da_pagina } else { Duration::ZERO };
            if inicio.elapsed() >= self.resposta + extra {
                return true;
            }
            std::thread::sleep(PASSO);
        }
    }
}

/// O reinício do atualizador pediu a saída: ela salva e encerra como o Sair, e
/// só no fim o app volta na versão nova (`update-host.cjs`, `app.quit()`).
static REINICIAR: AtomicBool = AtomicBool::new(false);

pub(crate) fn pedir_reinicio() {
    REINICIAR.store(true, Ordering::SeqCst);
}

pub(crate) fn reinicio_pedido() -> bool {
    REINICIAR.load(Ordering::SeqCst)
}

/// Sai de vez, com o save já concluído ou vencido. O `restart` do Tauri na
/// thread principal pula os eventos de saída; o `request_restart` não.
pub(crate) fn sair(app: &tauri::AppHandle) {
    sair_com(reinicio_pedido(), || app.request_restart(), || app.exit(0));
}

fn sair_com(reiniciar: bool, reinicio: impl FnOnce(), saida: impl FnOnce()) {
    if reiniciar {
        reinicio();
    } else {
        saida();
    }
}

pub(crate) static ESPERA: EsperaDoSave =
    EsperaDoSave::nova(Duration::from_millis(1500), Duration::from_millis(3000));

#[cfg(test)]
mod testes {
    use super::*;

    fn espera() -> EsperaDoSave {
        EsperaDoSave::nova(Duration::from_millis(60), Duration::from_millis(400))
    }

    #[test]
    fn pagina_travada_vence_no_prazo_curto() {
        let inicio = Instant::now();
        assert!(espera().venceu(|| false));
        assert!(inicio.elapsed() < Duration::from_millis(400));
    }

    #[test]
    fn save_em_curso_nao_e_cortado_e_ainda_tem_teto() {
        let e = espera();
        e.pagina_respondeu();
        let inicio = Instant::now();
        assert!(!e.venceu(|| inicio.elapsed() >= Duration::from_millis(200)), "terminou depois do prazo curto");
        let inicio = Instant::now();
        assert!(e.venceu(|| false));
        assert!(inicio.elapsed() >= Duration::from_millis(460));
    }

    #[test]
    fn so_o_reinicio_pedido_volta_a_abrir() {
        let destino = |pedido| {
            let fim = std::cell::Cell::new("");
            sair_com(pedido, || fim.set("reiniciou"), || fim.set("saiu"));
            fim.get()
        };
        assert_eq!(destino(false), "saiu");
        assert_eq!(destino(true), "reiniciou");
    }

    #[test]
    fn clicar_de_novo_nao_arma_outro_teto() {
        let e = espera();
        assert!(e.pedir());
        assert!(!e.pedir());
        assert!(!e.pedir());
    }
}
