use std::ffi::OsStr;
use std::path::Path;

#[cfg(any(windows, test))]
fn argumento_explorer(pasta: &OsStr) -> std::ffi::OsString {
    let mut caminho = pasta.to_string_lossy().into_owned();
    let raiz_de_drive = {
        let bytes = caminho.as_bytes();
        bytes.len() == 3
            && bytes[0].is_ascii_alphabetic()
            && bytes[1] == b':'
            && (bytes[2] == b'\\' || bytes[2] == b'/')
    };
    if !raiz_de_drive {
        let sem_finais = caminho.trim_end_matches(|c| c == '\\' || c == '/');
        if !sem_finais.is_empty() {
            caminho.truncate(sem_finais.len());
        }
    }
    let mut argumento = std::ffi::OsString::from("\"");
    argumento.push(&caminho);
    if caminho.ends_with('\\') {
        argumento.push("\\");
    }
    argumento.push("\"");
    argumento
}

pub fn abrir_caminho(caminho: &Path) -> Result<(), String> {
    #[cfg(windows)]
    return windows::abrir(&windows::caminho_shell(caminho));
    #[cfg(not(windows))]
    abrir_caminho_unix(caminho, false)
}

/// Abre uma pasta no gerenciador de arquivos. No Mac um `.app` também é pasta, e
/// o `open` puro o executaria; pelo Finder ele só aparece.
pub fn abrir_pasta(caminho: &Path) -> Result<(), String> {
    #[cfg(windows)]
    return windows::abrir_pasta(caminho);
    #[cfg(not(windows))]
    {
        let caminho = std::path::absolute(caminho).map_err(|e| e.to_string())?;
        executar(comando_pasta_unix(caminho.as_os_str()))
    }
}

#[cfg(not(windows))]
fn comando_pasta_unix(alvo: &OsStr) -> std::process::Command {
    if !cfg!(target_os = "macos") {
        return comando_unix(alvo, false);
    }
    let mut comando = std::process::Command::new("/usr/bin/open");
    comando.args([OsStr::new("-a"), OsStr::new("Finder"), OsStr::new("--"), alvo]);
    comando
}

pub fn abrir_url(url: &str) -> Result<(), String> {
    #[cfg(windows)]
    return windows::abrir(OsStr::new(url));
    #[cfg(not(windows))]
    executar(comando_unix(OsStr::new(url), false))
}

pub fn revelar(caminho: &Path) -> Result<(), String> {
    #[cfg(windows)]
    return windows::revelar(caminho);
    #[cfg(not(windows))]
    abrir_caminho_unix(caminho, true)
}

#[cfg(not(windows))]
fn abrir_caminho_unix(caminho: &Path, revelar: bool) -> Result<(), String> {
    let caminho = std::path::absolute(caminho).map_err(|e| e.to_string())?;
    executar(comando_unix(caminho.as_os_str(), revelar))
}

#[cfg(not(windows))]
fn comando_unix(alvo: &OsStr, revelar: bool) -> std::process::Command {
    if cfg!(target_os = "macos") {
        let mut comando = std::process::Command::new("/usr/bin/open");
        if revelar {
            comando.arg("-R");
        }
        comando.args([OsStr::new("--"), alvo]);
        comando
    } else {
        let mut comando = std::process::Command::new("xdg-open");
        let alvo = if revelar {
            Path::new(alvo)
                .parent()
                .filter(|pai| !pai.as_os_str().is_empty())
                .unwrap_or_else(|| Path::new("."))
                .as_os_str()
        } else {
            alvo
        };
        comando.arg(alvo);
        comando
    }
}

#[cfg(not(windows))]
fn executar(mut comando: std::process::Command) -> Result<(), String> {
    let programa = comando.get_program().to_string_lossy().into_owned();
    let mut filho = crate::processo::externo(&mut comando)
        .spawn()
        .map_err(|e| format!("{programa} falhou ao lançar: {e}"))?;
    std::thread::spawn(move || match filho.wait() {
        Ok(status) if status.success() => {}
        Ok(status) => diag!("{programa} saiu com {status}"),
        Err(e) => diag!("{programa}: espera pelo processo falhou: {e}"),
    });
    Ok(())
}

/// Abre o Ambitus pelo registro do sistema (LaunchServices, `.desktop` ou App
/// Paths). `false` quando o sistema não o conhece.
pub fn abrir_ambitus() -> bool {
    #[cfg(windows)]
    return windows::programa_registrado("ambitus.exe").is_some_and(|programa| windows::abrir(programa.as_os_str()).is_ok());
    #[cfg(not(windows))]
    crate::processo::externo(&mut comando_ambitus())
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .is_ok_and(|status| status.success())
}

#[cfg(not(windows))]
fn comando_ambitus() -> std::process::Command {
    let (programa, argumentos): (_, &[&str]) = if cfg!(target_os = "macos") {
        ("/usr/bin/open", &["-a", "Ambitus"])
    } else {
        ("gtk-launch", &["io.github.fariadev.Ambitus"])
    };
    let mut comando = std::process::Command::new(programa);
    comando.args(argumentos);
    comando
}

pub fn obsidian_disponivel() -> bool {
    #[cfg(windows)]
    return windows::obsidian_disponivel();
    #[cfg(target_os = "macos")]
    return Path::new("/Applications/Obsidian.app").is_dir()
        || std::env::var_os("HOME")
            .is_some_and(|casa| Path::new(&casa).join("Applications/Obsidian.app").is_dir());
    #[cfg(not(any(windows, target_os = "macos")))]
    crate::processo::externo(&mut std::process::Command::new("xdg-mime"))
        .args(["query", "default", "x-scheme-handler/obsidian"])
        .output()
        .is_ok_and(|saida| {
            saida.status.success() && !String::from_utf8_lossy(&saida.stdout).trim().is_empty()
        })
}

#[cfg(windows)]
mod windows {
    use std::ffi::{OsStr, OsString};
    use std::os::windows::ffi::{OsStrExt, OsStringExt};
    use std::os::windows::process::CommandExt;
    use std::path::{Component, Path, PathBuf, Prefix};
    use std::process::Command;
    use std::ptr;
    use windows::core::{w, PCWSTR};
    use windows::Win32::Foundation::RPC_E_CHANGED_MODE;
    use windows::Win32::System::Com::{
        CoInitializeEx, CoTaskMemFree, CoUninitialize, COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::System::Registry::{
        RegGetValueW, HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ,
    };
    use windows::Win32::System::SystemInformation::GetSystemWindowsDirectoryW;
    use windows::Win32::UI::Shell::{
        AssocQueryStringW, SHOpenFolderAndSelectItems, SHParseDisplayName, ShellExecuteW,
        ASSOCF_IS_PROTOCOL, ASSOCSTR_EXECUTABLE,
    };
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    fn utf16(alvo: &OsStr) -> Result<Vec<u16>, String> {
        let mut texto: Vec<_> = alvo.encode_wide().collect();
        if texto.contains(&0) {
            return Err("caminho ou URL contém um caractere NUL".into());
        }
        texto.push(0);
        Ok(texto)
    }

    pub(super) fn caminho_shell(caminho: &Path) -> OsString {
        let mut partes = caminho.components();
        let Some(Component::Prefix(prefixo)) = partes.next() else {
            return caminho.as_os_str().to_owned();
        };
        let mut normal = match prefixo.kind() {
            Prefix::VerbatimDisk(disco) => OsString::from(format!("{}:", char::from(disco))),
            Prefix::VerbatimUNC(servidor, compartilhamento) => {
                let mut unc = OsString::from(r"\\");
                unc.push(servidor);
                unc.push(r"\");
                unc.push(compartilhamento);
                unc
            }
            _ => return caminho.as_os_str().to_owned(),
        };
        normal.push(r"\");
        for (i, parte) in partes
            .filter(|parte| *parte != Component::RootDir)
            .enumerate()
        {
            if i > 0 {
                normal.push(r"\");
            }
            normal.push(parte.as_os_str());
        }
        normal
    }

    pub(super) fn abrir(alvo: &OsStr) -> Result<(), String> {
        let alvo = utf16(alvo)?;
        let retorno = com_apartamento(|| unsafe {
            ShellExecuteW(
                None,
                w!("open"),
                PCWSTR(alvo.as_ptr()),
                PCWSTR::null(),
                PCWSTR::null(),
                SW_SHOWNORMAL,
            )
        })?;
        let codigo = retorno.0 as isize;
        if codigo > 32 {
            Ok(())
        } else {
            Err(format!(
                "ShellExecuteW recusou a abertura (código {codigo})"
            ))
        }
    }

    /// O caminho completo que o instalador gravou em App Paths. Só pelo nome, o
    /// Windows procuraria antes na pasta atual e no `PATH`.
    pub(super) fn programa_registrado(nome: &str) -> Option<PathBuf> {
        [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE]
            .into_iter()
            .filter_map(|raiz| app_path(raiz, nome))
            .find(|programa| programa.is_absolute() && programa.is_file())
    }

    fn app_path(raiz: HKEY, nome: &str) -> Option<PathBuf> {
        let chave = utf16(OsStr::new(&format!(
            r"Software\Microsoft\Windows\CurrentVersion\App Paths\{nome}"
        )))
        .ok()?;
        let mut texto = [0u16; 1024];
        let mut bytes = std::mem::size_of_val(&texto) as u32;
        let lido = unsafe {
            RegGetValueW(
                raiz,
                PCWSTR(chave.as_ptr()),
                PCWSTR::null(),
                RRF_RT_REG_SZ,
                None,
                Some(texto.as_mut_ptr().cast()),
                Some(&mut bytes),
            )
        };
        if lido.is_err() {
            return None;
        }
        let fim = texto.iter().position(|&unidade| unidade == 0)?;
        let caminho = OsString::from_wide(&texto[..fim]);
        Some(PathBuf::from(caminho.to_string_lossy().trim().trim_matches('"')))
    }

    pub(super) fn abrir_pasta(caminho: &Path) -> Result<(), String> {
        let absoluto = std::path::absolute(caminho).map_err(|e| e.to_string())?;
        let pasta = caminho_shell(&absoluto);
        if pasta.encode_wide().any(|c| c == 0 || c == u16::from(b'"')) {
            return Err("caminho contém um caractere NUL ou aspas".into());
        }
        let mut diretorio = [0; 260];
        let tamanho = unsafe { GetSystemWindowsDirectoryW(Some(&mut diretorio)) } as usize;
        if tamanho == 0 || tamanho >= diretorio.len() {
            return Err("não foi possível localizar o diretório do Windows".into());
        }
        let explorer = PathBuf::from(OsString::from_wide(&diretorio[..tamanho])).join("explorer.exe");
        let argumento = super::argumento_explorer(&pasta);
        Command::new(explorer)
            .raw_arg(argumento)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Explorer falhou ao lançar: {e}"))
    }

    pub(super) fn revelar(caminho: &Path) -> Result<(), String> {
        let alvo = utf16(&caminho_shell(caminho))?;
        com_apartamento(|| unsafe {
            let mut item = ptr::null_mut();
            let resultado = SHParseDisplayName(PCWSTR(alvo.as_ptr()), None, &mut item, 0, None)
                .and_then(|()| SHOpenFolderAndSelectItems(item, None, 0));
            CoTaskMemFree(Some(item.cast()));
            resultado
        })?
        .map_err(|e| format!("Explorer não revelou o item: {e}"))
    }

    fn com_apartamento<T>(operacao: impl FnOnce() -> T) -> Result<T, String> {
        let com = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) };
        if com != RPC_E_CHANGED_MODE {
            com.ok()
                .map_err(|e| format!("inicialização do shell do Windows falhou: {e}"))?;
        }
        let resultado = operacao();
        if com.is_ok() {
            unsafe { CoUninitialize() };
        }
        Ok(resultado)
    }

    pub(super) fn obsidian_disponivel() -> bool {
        let mut tamanho = 0;
        let consulta = unsafe {
            AssocQueryStringW(
                ASSOCF_IS_PROTOCOL,
                ASSOCSTR_EXECUTABLE,
                w!("obsidian"),
                PCWSTR::null(),
                None,
                &mut tamanho,
            )
        };
        consulta.is_ok() && tamanho > 1
    }

    #[cfg(test)]
    mod testes {
        use super::*;

        #[test]
        fn so_abre_programa_que_o_windows_registrou() {
            assert_eq!(programa_registrado("summa-nao-existe-7f3a.exe"), None);
            /* O PowerShell vem registrado em todo Windows. */
            let achado = programa_registrado("powershell.exe").expect("App Paths do PowerShell");
            assert!(achado.is_absolute() && achado.is_file(), "{achado:?}");
        }

        #[test]
        fn caminhos_canonicos_chegam_ao_shell_sem_prefixo_verbatim() {
            for (origem, esperado) in [
                (
                    r"\\?\C:\Notas\Álgebra & cálculo.md",
                    r"C:\Notas\Álgebra & cálculo.md",
                ),
                (
                    r"\\?\UNC\servidor\pasta\nota.md",
                    r"\\servidor\pasta\nota.md",
                ),
            ] {
                assert_eq!(caminho_shell(Path::new(origem)), OsStr::new(esperado));
            }
        }
    }
}

#[cfg(test)]
mod testes_explorer {
    use super::*;

    #[test]
    fn argumento_do_explorer_nao_quebra_com_separador_final() {
        for (entrada, esperado) in [
            (r"C:\pasta", r#""C:\pasta""#),
            (r"C:\pasta\", r#""C:\pasta""#),
            (r"C:\pasta com espaco\", r#""C:\pasta com espaco""#),
            (r"\\srv\share\", r#""\\srv\share""#),
            (r"\\srv\share\pasta com espaco\", r#""\\srv\share\pasta com espaco""#),
            (r"C:\", r#""C:\\""#),
        ] {
            assert_eq!(
                argumento_explorer(OsStr::new(entrada)),
                OsStr::new(esperado)
            );
        }
    }
}

#[cfg(all(test, not(windows)))]
mod testes {
    use super::*;
    use std::os::fd::OwnedFd;
    use std::os::unix::net::UnixStream;
    use std::process::{Command, Stdio};
    use std::sync::mpsc;
    use std::time::Duration;

    #[test]
    fn abertura_retorna_antes_do_processo_encerrar() {
        let (leitura, escrita) = UnixStream::pair().unwrap();
        let mut comando = Command::new("/bin/cat");
        comando.stdin(Stdio::from(OwnedFd::from(leitura)));
        let (envia, recebe) = mpsc::channel();
        let chamada = std::thread::spawn(move || envia.send(executar(comando)).unwrap());

        let resultado = recebe.recv_timeout(Duration::from_secs(5));
        drop(escrita);
        chamada.join().unwrap();
        assert_eq!(
            resultado.expect("abertura esperou o processo encerrar"),
            Ok(())
        );
    }

    #[test]
    fn abertura_e_revelacao_usam_o_alvo_correto_sem_shell() {
        let arquivo = OsStr::new("/curso sintético/Notas/Álgebra & cálculo.md");
        let url = OsStr::new("https://example.org/?a=1&b=2");
        let (programa, abrir, externo, revelar) = if cfg!(target_os = "macos") {
            (
                "/usr/bin/open",
                vec![OsStr::new("--"), arquivo],
                vec![OsStr::new("--"), url],
                vec![OsStr::new("-R"), OsStr::new("--"), arquivo],
            )
        } else {
            (
                "xdg-open",
                vec![arquivo],
                vec![url],
                vec![OsStr::new("/curso sintético/Notas")],
            )
        };
        for (alvo, selecionar, argumentos) in [
            (arquivo, false, abrir),
            (url, false, externo),
            (arquivo, true, revelar),
        ] {
            let comando = comando_unix(alvo, selecionar);
            assert_eq!(comando.get_program(), programa);
            assert_eq!(comando.get_args().collect::<Vec<_>>(), argumentos);
        }
    }

    #[test]
    fn pasta_abre_no_gerenciador_e_nunca_executa_um_app() {
        let pasta = OsStr::new("/curso sintético/Pasta.app");
        let comando = comando_pasta_unix(pasta);
        let esperado = if cfg!(target_os = "macos") {
            vec![OsStr::new("-a"), OsStr::new("Finder"), OsStr::new("--"), pasta]
        } else {
            vec![pasta]
        };
        assert_eq!(comando.get_args().collect::<Vec<_>>(), esperado);
    }
}
