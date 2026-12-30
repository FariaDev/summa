//! Caminho canônico do porte.
//!
//! `std::fs::canonicalize` devolve `\\?\C:\…` no Windows; a 1.5.3 (realpath do
//! Node) devolve `C:\…`. O prefixo chegava à tela, à configuração e aos
//! programas externos (CI 49409207121). Todo o porte usa esta função.

use std::path::{Path, PathBuf};

/// O caminho real, com os links resolvidos, na forma usual do sistema.
pub fn canonico(caminho: impl AsRef<Path>) -> std::io::Result<PathBuf> {
    dunce::canonicalize(caminho)
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn caminho_canonico_existe_e_nao_tem_o_prefixo_do_windows() {
        let pasta = tempfile::tempdir().unwrap();
        let arquivo = pasta.path().join("aula.pdf");
        std::fs::write(&arquivo, b"%PDF").unwrap();
        let real = canonico(pasta.path().join(".").join("aula.pdf")).unwrap();
        assert!(real.is_absolute() && real.ends_with("aula.pdf"), "{real:?}");
        assert!(!real.to_string_lossy().starts_with(r"\\?\"), "{real:?}");
        assert!(canonico(pasta.path().join("ausente.pdf")).is_err());
    }
}
