#[cfg(windows)]
use std::os::windows::process::CommandExt;
use std::process::Command;
#[cfg(windows)]
use windows::Win32::System::Threading::CREATE_NO_WINDOW;

/// Todo programa de fora sai por aqui: sem janela de console no Windows e, no
/// AppImage, com o ambiente do sistema.
pub(crate) fn externo(comando: &mut Command) -> &mut Command {
    #[cfg(windows)]
    comando.creation_flags(CREATE_NO_WINDOW.0);
    #[cfg(target_os = "linux")]
    appimage::limpar(comando);
    comando
}

/// O AppRun aponta `LD_LIBRARY_PATH`, `PATH`, `PYTHONHOME`, `GTK_*` e outras para
/// dentro da montagem. Isso serve ao app e ao WebKit dele; num programa do sistema,
/// troca bibliotecas novas pelas do AppImage. O Node do Arch, por exemplo, nem
/// inicia com o `libcrypto` do Ubuntu 22.04, e o tutor ficava sem as ferramentas.
#[cfg(target_os = "linux")]
mod appimage {
    use std::collections::BTreeMap;
    use std::ffi::{OsStr, OsString};
    use std::path::Path;
    use std::process::Command;

    /// Variáveis do próprio AppImage, que não são lista de caminhos.
    const DELE: [&str; 5] = ["APPDIR", "APPIMAGE", "ARGV0", "OWD", "PYTHONDONTWRITEBYTECODE"];

    /// O que muda no ambiente de um programa de fora: `None` remove.
    pub(super) fn mudancas(ambiente: &BTreeMap<OsString, OsString>, executavel: &Path) -> BTreeMap<OsString, Option<OsString>> {
        let mut saida = BTreeMap::new();
        let Some(montagem) = ambiente.get(OsStr::new("APPDIR")).map(Path::new).filter(|p| p.is_absolute() && *p != Path::new("/")) else {
            return saida;
        };
        /* Herdado de um terminal em AppImage: o ambiente não é nosso. */
        let real = |p: &Path| crate::caminho::canonico(p).unwrap_or_else(|_| p.to_path_buf());
        if !real(executavel).starts_with(real(montagem)) {
            return saida;
        }
        for (nome, valor) in ambiente {
            if DELE.iter().any(|dele| nome == dele) {
                saida.insert(nome.clone(), None);
                continue;
            }
            /* O gancho do GTK força o Adwaita; o tema da pessoa volta a valer. */
            if nome == "GTK_THEME" && valor.to_string_lossy().starts_with("Adwaita:") {
                saida.insert(nome.clone(), None);
                continue;
            }
            let partes: Vec<_> = std::env::split_paths(valor).collect();
            if !partes.iter().any(|p| p.starts_with(montagem)) {
                continue;
            }
            let mut fora: Vec<_> = partes.into_iter().filter(|p| !p.as_os_str().is_empty() && !p.starts_with(montagem)).collect();
            /* O gancho acrescenta `/usr/share` mesmo sem a variável existir antes:
               sozinha, ela esconderia `/usr/local/share`. */
            if nome == "XDG_DATA_DIRS" && fora.iter().all(|p| p == Path::new("/usr/share")) {
                fora.clear();
            }
            let limpo = std::env::join_paths(fora).ok().filter(|v| !v.is_empty());
            saida.insert(nome.clone(), limpo);
        }
        saida
    }

    /// Vale também para o que já foi posto no comando, como o `PATH` montado antes.
    pub(super) fn limpar(comando: &mut Command) {
        if std::env::var_os("APPDIR").is_none() {
            return;
        }
        let Ok(executavel) = std::env::current_exe() else { return };
        let mut ambiente: BTreeMap<OsString, OsString> = std::env::vars_os().collect();
        for (nome, valor) in comando.get_envs() {
            match valor {
                Some(valor) => ambiente.insert(nome.to_owned(), valor.to_owned()),
                None => ambiente.remove(nome),
            };
        }
        for (nome, valor) in mudancas(&ambiente, &executavel) {
            match valor {
                Some(valor) => comando.env(nome, valor),
                None => comando.env_remove(nome),
            };
        }
    }
}

#[cfg(all(test, target_os = "linux"))]
mod testes_appimage {
    use super::appimage::mudancas;
    use std::collections::BTreeMap;
    use std::ffi::OsString;
    use std::path::Path;

    const EXE: &str = "/tmp/.mount_SummaX/usr/bin/summa-nativo-tauri";

    fn ambiente(pares: &[(&str, &str)]) -> BTreeMap<OsString, OsString> {
        pares.iter().map(|(n, v)| (n.into(), v.into())).collect()
    }

    fn texto(mudou: &BTreeMap<OsString, Option<OsString>>, nome: &str) -> Option<Option<String>> {
        mudou.get(std::ffi::OsStr::new(nome)).map(|v| v.as_ref().map(|v| v.to_string_lossy().into_owned()))
    }

    #[test]
    fn programa_de_fora_nao_herda_as_bibliotecas_do_appimage() {
        let dentro = "/tmp/.mount_SummaX";
        let mudou = mudancas(&ambiente(&[
            ("APPDIR", dentro),
            ("APPIMAGE", "/home/ana/Summa.AppImage"),
            ("LD_LIBRARY_PATH", &format!("{dentro}/usr/lib/:{dentro}/usr/lib/x86_64-linux-gnu/:")),
            ("PATH", &format!("{dentro}/usr/bin/:/home/ana/.local/bin:/usr/bin")),
            ("PYTHONHOME", &format!("{dentro}/usr/")),
            ("GTK_PATH", &format!("{dentro}//usr/lib/gtk-3.0")),
            ("GTK_THEME", "Adwaita:light"),
            ("XDG_DATA_DIRS", &format!("{dentro}/usr/share:/usr/share:")),
            ("HOME", "/home/ana"),
            ("OPENCODE_PASSWORD", "segredo"),
        ]), Path::new(EXE));
        for nome in ["APPDIR", "APPIMAGE", "LD_LIBRARY_PATH", "PYTHONHOME", "GTK_PATH", "GTK_THEME", "XDG_DATA_DIRS"] {
            assert_eq!(texto(&mudou, nome), Some(None), "{nome} sai");
        }
        assert_eq!(texto(&mudou, "PATH"), Some(Some("/home/ana/.local/bin:/usr/bin".into())));
        assert_eq!(texto(&mudou, "HOME"), None);
        assert_eq!(texto(&mudou, "OPENCODE_PASSWORD"), None);
    }

    #[test]
    fn o_que_a_pessoa_ja_tinha_fica() {
        let dentro = "/tmp/.mount_SummaX";
        let mudou = mudancas(&ambiente(&[
            ("APPDIR", dentro),
            ("LD_LIBRARY_PATH", &format!("{dentro}/usr/lib:/opt/cuda/lib")),
            ("XDG_DATA_DIRS", &format!("{dentro}/usr/share:/usr/share:/var/lib/flatpak/exports/share:/usr/share")),
            ("GTK_THEME", "Nordic"),
        ]), Path::new(EXE));
        assert_eq!(texto(&mudou, "LD_LIBRARY_PATH"), Some(Some("/opt/cuda/lib".into())));
        assert_eq!(texto(&mudou, "XDG_DATA_DIRS"), Some(Some("/usr/share:/var/lib/flatpak/exports/share:/usr/share".into())));
        assert_eq!(texto(&mudou, "GTK_THEME"), None);
    }

    #[test]
    fn sem_appimage_ou_com_o_de_outro_programa_nada_muda() {
        let herdado = ambiente(&[("APPDIR", "/tmp/.mount_Terminal"), ("LD_LIBRARY_PATH", "/tmp/.mount_Terminal/usr/lib")]);
        assert!(mudancas(&herdado, Path::new("/usr/bin/summa-nativo-tauri")).is_empty());
        assert!(mudancas(&ambiente(&[("LD_LIBRARY_PATH", "/opt/lib")]), Path::new(EXE)).is_empty());
    }
}

#[cfg(all(test, windows))]
mod testes {
    use super::{externo, Command};
    use std::os::windows::process::CommandExt;
    use windows::Win32::System::Console::GetConsoleWindow;
    use windows::Win32::System::Threading::CREATE_NEW_CONSOLE;

    const SONDA: &str = "SUMMA_TESTE_SONDA_CONSOLE";
    const MARCADOR: &str = "sonda: sem console";

    fn executar_sonda(comando: &mut Command, etapa: &str) {
        let saida = comando
            .args([
                "--exact",
                "processo::testes::processo_sem_console_no_windows",
                "--nocapture",
            ])
            .env(SONDA, etapa)
            .output()
            .expect("executar sonda de console");
        let stdout = String::from_utf8_lossy(&saida.stdout);
        let stderr = String::from_utf8_lossy(&saida.stderr);
        assert!(
            saida.status.success() && stdout.contains(MARCADOR),
            "a sonda não confirmou a ausência de console ({})\nstdout: {stdout}\nstderr: {stderr}",
            saida.status
        );
    }

    #[test]
    fn processo_sem_console_no_windows() {
        let etapa = std::env::var(SONDA);
        if etapa.as_deref() == Ok("filho") {
            assert!(
                unsafe { GetConsoleWindow() }.0.is_null(),
                "o subprocesso recebeu uma janela de console"
            );
            println!("{MARCADOR}");
            return;
        }

        let mut comando = Command::new(std::env::current_exe().expect("binário de teste"));
        if etapa.as_deref() == Ok("pai-com-console") {
            assert!(
                !unsafe { GetConsoleWindow() }.0.is_null(),
                "o pai de controle precisa ter uma janela de console para o filho herdar"
            );
            executar_sonda(externo(&mut comando), "filho");
            println!("{MARCADOR}");
        } else {
            executar_sonda(
                comando.creation_flags(CREATE_NEW_CONSOLE.0),
                "pai-com-console",
            );
        }
    }
}
