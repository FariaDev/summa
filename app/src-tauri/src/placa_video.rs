//! Computador sem placa de vídeo (máquina virtual, driver que não carregou).
//!
//! O WebKitGTK junta as camadas da página com OpenGL. Sem placa, quem faz as
//! contas do OpenGL é o processador, e rolar um PDF cai para uns 15 quadros por
//! segundo; sem o compositor, a mesma rolagem fica em 60. WebGL (GeoGebra 3D)
//! funciona dos dois jeitos.

use std::path::Path;

const VARIAVEL: &str = "WEBKIT_DISABLE_COMPOSITING_MODE";

/// `true` só quando nada em `/dev` indica placa: na dúvida, o WebKit decide.
fn sem_placa(dev: &Path) -> bool {
    if ["nvidiactl", "dxg", "mali0", "pvr_sync"].iter().any(|nome| dev.join(nome).exists()) {
        return false;
    }
    let Ok(itens) = std::fs::read_dir(dev.join("dri")) else {
        return true;
    };
    !itens.flatten().any(|item| item.file_name().to_string_lossy().starts_with("renderD"))
}

/// Chamada antes de qualquer janela ou thread. Quem já definiu a variável manda.
pub(crate) fn preparar() {
    if std::env::var_os(VARIAVEL).is_none() && sem_placa(Path::new("/dev")) {
        std::env::set_var(VARIAVEL, "1");
    }
}

#[cfg(test)]
mod testes {
    use super::sem_placa;

    #[test]
    fn so_sem_nenhum_sinal_de_placa() {
        let dev = tempfile::tempdir().unwrap();
        assert!(sem_placa(dev.path()), "sem /dev/dri");
        std::fs::create_dir(dev.path().join("dri")).unwrap();
        std::fs::write(dev.path().join("dri/card0"), "").unwrap();
        assert!(sem_placa(dev.path()), "só a saída de vídeo, sem quem desenhe");
        std::fs::write(dev.path().join("dri/renderD128"), "").unwrap();
        assert!(!sem_placa(dev.path()));
    }

    #[test]
    fn driver_da_nvidia_sem_dri_conta_como_placa() {
        let dev = tempfile::tempdir().unwrap();
        std::fs::write(dev.path().join("nvidiactl"), "").unwrap();
        assert!(!sem_placa(dev.path()));
    }
}
