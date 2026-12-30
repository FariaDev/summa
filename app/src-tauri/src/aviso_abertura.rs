//! Aviso de 'abri bem' à Summa antiga (Electron) que instalou esta e a abriu.
//! Ela passa em `SUMMA_APPIMAGE_READY_FILE` (Linux) ou `SUMMA_READY_FILE`
//! (Windows) o caminho de um arquivo, e só dá a passagem por boa quando ele
//! aparece. No Mac a antiga não pede o aviso.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

const VARIAVEL: &str = if cfg!(target_os = "linux") { "SUMMA_APPIMAGE_READY_FILE" } else { "SUMMA_READY_FILE" };

/* Sem o arquivo, a 1.5.3 no Linux mata o processo em 60 s e desfaz a troca
   (`linux-appimage-update.cjs`); a 1.5.4, no Linux e no Windows, volta à antiga
   se este app sair com erro (`src/native-next.mts`). */
/// Os dois fatos que a troca espera, em qualquer ordem: dados abertos e janela
/// principal carregada. Só quem completa o par recebe `true`, uma vez.
struct Partida {
    boot: AtomicBool,
    janela: AtomicBool,
    avisada: AtomicBool,
}

impl Partida {
    const fn nova() -> Self {
        Self { boot: AtomicBool::new(false), janela: AtomicBool::new(false), avisada: AtomicBool::new(false) }
    }

    fn marcar(&self, fato: &AtomicBool) -> bool {
        fato.store(true, Ordering::SeqCst);
        self.boot.load(Ordering::SeqCst)
            && self.janela.load(Ordering::SeqCst)
            && !self.avisada.swap(true, Ordering::SeqCst)
    }
}

static PARTIDA: Partida = Partida::nova();

/// Os dados abriram.
pub fn boot_aceito() {
    if PARTIDA.marcar(&PARTIDA.boot) {
        avisar();
    }
}

/// A janela principal terminou de carregar.
pub fn janela_carregada() {
    if PARTIDA.marcar(&PARTIDA.janela) {
        avisar();
    }
}

fn gravar_sinal(arquivo: &Path) -> std::io::Result<()> {
    use std::io::Write;
    let mut opcoes = std::fs::OpenOptions::new();
    opcoes.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut opcoes, 0o600);
    opcoes.open(arquivo)?.write_all(b"ready")
}

/// Grava o arquivo que a versão antiga pediu, se ela pediu.
fn avisar() {
    let Some(arquivo) = std::env::var_os(VARIAVEL).map(PathBuf::from) else {
        return;
    };
    std::env::remove_var(VARIAVEL);
    if let Err(erro) = gravar_sinal(&arquivo) {
        eprintln!("[abertura] não avisou a versão anterior: {erro}");
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn confirma_a_troca_com_os_dois_fatos_em_qualquer_ordem() {
        for boot_primeiro in [true, false] {
            let partida = Partida::nova();
            let (primeiro, depois) = if boot_primeiro { (&partida.boot, &partida.janela) } else { (&partida.janela, &partida.boot) };
            assert!(!partida.marcar(primeiro));
            assert!(partida.marcar(depois));
            assert!(!partida.marcar(depois), "uma vez só");
        }
    }

    #[test]
    fn grava_o_sinal_sem_escrever_por_cima() {
        let arquivo = std::env::temp_dir().join(format!("summa-abertura-{}", std::process::id()));
        let _ = std::fs::remove_file(&arquivo);
        gravar_sinal(&arquivo).unwrap();
        assert_eq!(std::fs::read(&arquivo).unwrap(), b"ready");
        assert!(gravar_sinal(&arquivo).is_err());
        std::fs::remove_file(&arquivo).unwrap();
    }
}
