//! Atalho da Summa no menu do Linux para quem abre o AppImage, como a 1.5.3
//! fazia (`desk/linux-desktop.cjs`): `summa.desktop` e o ícone em
//! `XDG_DATA_HOME` (ou `~/.local/share`), conferidos a cada abertura e só
//! regravados quando mudam. Assim o atalho acompanha o arquivo que mudou de
//! pasta; a atualização troca o AppImage no mesmo caminho.
//! Deb e rpm trazem o próprio atalho: fora do AppImage nada é escrito.

use std::ffi::OsString;
use std::path::{Path, PathBuf};

const ICONE: &[u8] = include_bytes!("../../casca-real/assets/app-icon/summa-light-256.png");
/// Classe X11 da janela (nome do binário), para o menu juntar janela e atalho.
const CLASSE: &str = "summa-nativo-tauri";

/// O que o runtime do AppImage deixa no ambiente.
pub struct Ambiente {
    pub appimage: Option<OsString>,
    pub appdir: Option<OsString>,
    pub xdg_data_home: Option<OsString>,
    pub home: Option<OsString>,
    pub extrair_e_rodar: bool,
    pub executavel: PathBuf,
}

fn absoluto(valor: &Option<OsString>) -> Option<PathBuf> {
    valor.as_ref().map(PathBuf::from).filter(|p| p.is_absolute())
}

/// Valor de `Exec=`: aspas e `\` da especificação Desktop Entry, `%` dobrado.
fn exec(arquivo: &str) -> String {
    let mut citado = String::from("\"");
    for c in arquivo.chars() {
        match c {
            '%' => citado.push_str("%%"),
            '\\' | '"' | '`' | '$' => {
                citado.push('\\');
                citado.push(c);
            }
            _ => citado.push(c),
        }
    }
    citado.push('"');
    citado.replace('\\', "\\\\")
}

fn gravar_se_mudou(arquivo: &Path, conteudo: &[u8]) -> std::io::Result<bool> {
    if std::fs::read(arquivo).is_ok_and(|atual| atual == conteudo) {
        return Ok(false);
    }
    if let Some(pasta) = arquivo.parent() {
        std::fs::create_dir_all(pasta)?;
    }
    std::fs::write(arquivo, conteudo)?;
    Ok(true)
}

/// Cria ou atualiza o atalho. Devolve se algo mudou.
pub fn garantir(ambiente: &Ambiente) -> Result<bool, String> {
    let (Some(imagem), Some(montagem)) = (absoluto(&ambiente.appimage), absoluto(&ambiente.appdir)) else {
        return Ok(false);
    };
    /* APPIMAGE herdado de outro programa (um terminal em AppImage) não conta:
       o executável em uso precisa estar dentro da montagem. */
    let real = |p: &Path| crate::caminho::canonico(p).unwrap_or_else(|_| p.to_path_buf());
    if !real(&ambiente.executavel).starts_with(real(&montagem)) {
        return Ok(false);
    }
    let imagem = imagem
        .to_str()
        .filter(|texto| !texto.contains(['\r', '\n']))
        .ok_or_else(|| format!("caminho do AppImage inválido: {imagem:?}; esperado UTF-8 sem quebra de linha"))?;
    let raiz = match absoluto(&ambiente.xdg_data_home) {
        Some(raiz) => raiz,
        None => absoluto(&ambiente.home)
            .ok_or("HOME ausente ou relativo; esperado a pasta do usuário")?
            .join(".local/share"),
    };
    let extrair = ambiente.extrair_e_rodar
        || montagem.file_name().is_some_and(|n| n.to_string_lossy().starts_with("appimage_extracted_"));
    let prefixo = if extrair { "env APPIMAGE_EXTRACT_AND_RUN=1 " } else { "" };
    let entrada = format!(
        "[Desktop Entry]\nType=Application\nName=Summa\nExec={prefixo}{} %U\nTryExec={}\nStartupWMClass={CLASSE}\nIcon=summa\nCategories=Education;\nTerminal=false\n",
        exec(imagem),
        imagem.replace('\\', "\\\\"),
    );
    let erro = |arquivo: &Path, e: std::io::Error| format!("não gravou {}: {e}", arquivo.display());
    let icone = raiz.join("icons/hicolor/256x256/apps/summa.png");
    let atalho = raiz.join("applications/summa.desktop");
    let mudou_icone = gravar_se_mudou(&icone, ICONE).map_err(|e| erro(&icone, e))?;
    let mudou_atalho = gravar_se_mudou(&atalho, entrada.as_bytes()).map_err(|e| erro(&atalho, e))?;
    Ok(mudou_icone || mudou_atalho)
}

/// Na abertura do app. Falha só vai para o stderr: o app abre sem o atalho.
pub fn garantir_no_boot() {
    let Ok(executavel) = std::env::current_exe() else {
        return;
    };
    let ambiente = Ambiente {
        appimage: std::env::var_os("APPIMAGE"),
        appdir: std::env::var_os("APPDIR"),
        xdg_data_home: std::env::var_os("XDG_DATA_HOME"),
        home: std::env::var_os("HOME"),
        extrair_e_rodar: std::env::var_os("APPIMAGE_EXTRACT_AND_RUN").is_some_and(|v| !v.is_empty()),
        executavel,
    };
    if let Err(erro) = garantir(&ambiente) {
        eprintln!("[atalho] {erro}");
    }
}

#[cfg(all(test, unix))]
mod testes {
    use super::*;

    struct Cena(PathBuf);
    impl Cena {
        fn nova(nome: &str) -> Self {
            let raiz = std::env::temp_dir().join(format!("summa-atalho-{nome}-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&raiz);
            std::fs::create_dir_all(raiz.join("montagem/usr/bin")).unwrap();
            std::fs::write(raiz.join("montagem/usr/bin/summa"), "").unwrap();
            Cena(raiz)
        }
        fn ambiente(&self, imagem: &str) -> Ambiente {
            Ambiente {
                appimage: Some(self.0.join(imagem).into()),
                appdir: Some(self.0.join("montagem").into()),
                xdg_data_home: None,
                home: Some(self.0.join("casa").into()),
                extrair_e_rodar: false,
                executavel: self.0.join("montagem/usr/bin/summa"),
            }
        }
        fn atalho(&self) -> String {
            std::fs::read_to_string(self.0.join("casa/.local/share/applications/summa.desktop")).unwrap()
        }
    }
    impl Drop for Cena {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn cria_atalho_e_icone_e_nao_regrava_igual() {
        let cena = Cena::nova("cria");
        let ambiente = cena.ambiente("Apps/Summa.AppImage");
        assert_eq!(garantir(&ambiente), Ok(true));
        let imagem = cena.0.join("Apps/Summa.AppImage");
        assert!(cena.atalho().contains(&format!("\nExec=\"{}\" %U\n", imagem.display())));
        assert!(cena.atalho().contains(&format!("\nTryExec={}\n", imagem.display())));
        assert_eq!(std::fs::read(cena.0.join("casa/.local/share/icons/hicolor/256x256/apps/summa.png")).unwrap(), ICONE);
        // Atualização: o AppImage é trocado no mesmo caminho e nada muda.
        assert_eq!(garantir(&ambiente), Ok(false));
    }

    #[test]
    fn acompanha_o_appimage_que_mudou_de_pasta() {
        let cena = Cena::nova("muda");
        garantir(&cena.ambiente("Downloads/Summa-1.0.0-x86_64.AppImage")).unwrap();
        assert_eq!(garantir(&cena.ambiente("Apps/Summa-1.0.0-x86_64.AppImage")), Ok(true));
        assert!(cena.atalho().contains("/Apps/Summa-1.0.0-x86_64.AppImage"));
        assert!(!cena.atalho().contains("Downloads"));
    }

    #[test]
    fn respeita_xdg_data_home_e_o_modo_extraido() {
        let cena = Cena::nova("xdg");
        let mut ambiente = cena.ambiente("Summa.AppImage");
        ambiente.xdg_data_home = Some(cena.0.join("dados").into());
        ambiente.extrair_e_rodar = true;
        garantir(&ambiente).unwrap();
        let atalho = std::fs::read_to_string(cena.0.join("dados/applications/summa.desktop")).unwrap();
        assert!(atalho.contains("\nExec=env APPIMAGE_EXTRACT_AND_RUN=1 \""));
        assert!(!cena.0.join("casa").exists());
    }

    #[test]
    fn fora_do_appimage_nao_escreve() {
        let cena = Cena::nova("fora");
        let mut sem = cena.ambiente("Summa.AppImage");
        sem.appimage = None;
        assert_eq!(garantir(&sem), Ok(false));
        let mut alheio = cena.ambiente("Outro.AppImage");
        alheio.executavel = "/usr/bin/summa".into();
        assert_eq!(garantir(&alheio), Ok(false));
        assert!(!cena.0.join("casa").exists());
    }

    #[test]
    fn escapa_o_caminho_como_a_153() {
        assert_eq!(exec("/a b/100%/$x.AppImage"), "\"/a b/100%%/\\\\$x.AppImage\"");
    }
}
