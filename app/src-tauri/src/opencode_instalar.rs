//! O botão "Instalar o OpenCode": baixa o pacote npm da versão testada, confere
//! a integridade publicada pelo registro e guarda o programa em
//! `<runtime>/opencode/<versão>/bin`, onde a detecção já procura. Nada toca em
//! `~/.opencode`, que é da pessoa. O OpenCode é MIT (github.com/anomalyco/opencode)
//! e vem direto do registro; o app não o redistribui.
//! A troca é por `rename` na mesma pasta: um `opencode serve` pode estar rodando
//! do arquivo antigo.

use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::Serialize;
use sha2::{Digest, Sha512};
use std::fs::File;
use std::io::{BufReader, ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::{AppHandle, Emitter};

const REGISTRO: &str = "https://registry.npmjs.org";

/// `codigo` escolhe a tela do app; `chave` é o texto de `err.opencode.install.*`;
/// `causa` só vai para o registro do app.
#[derive(Debug)]
struct Falha {
    codigo: &'static str,
    chave: &'static str,
    causa: String,
}

fn falha(codigo: &'static str, chave: &'static str, causa: impl ToString) -> Falha {
    Falha { codigo, chave, causa: causa.to_string() }
}

fn falha_do_disco(erro: std::io::Error) -> Falha {
    let codigo = match erro.kind() {
        ErrorKind::StorageFull => "space",
        ErrorKind::PermissionDenied => "permission",
        _ => "place",
    };
    falha(codigo, "place", erro)
}

/// O pacote npm deste computador; `None` onde o OpenCode não publica um.
fn alvo() -> Option<String> {
    let so = match std::env::consts::OS {
        "macos" => "darwin",
        so @ ("linux" | "windows") => so,
        _ => return None,
    };
    let cpu = match std::env::consts::ARCH {
        "x86_64" => "x64",
        "aarch64" => "arm64",
        _ => return None,
    };
    #[cfg(target_arch = "x86_64")]
    let basico = if std::is_x86_feature_detected!("avx2") { "" } else { "-baseline" };
    #[cfg(not(target_arch = "x86_64"))]
    let basico = "";
    let musl = if so == "linux" && Path::new("/etc/alpine-release").exists() { "-musl" } else { "" };
    Some(format!("{so}-{cpu}{basico}{musl}"))
}

/// Com o registro em https, nem o pacote nem um redirecionamento saem dele.
fn cliente(prazo: Duration, registro: &str) -> Result<reqwest::Client, Falha> {
    crate::garantir_provedor_rustls();
    reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(20))
        .timeout(prazo)
        .user_agent("Summa")
        .https_only(registro.starts_with("https://"))
        .build()
        .map_err(|e| falha("failed", "failed", e))
}

struct Pacote {
    tarball: String,
    sha512: Vec<u8>,
}

async fn achar_pacote(registro: &str, alvo: &str, versao: &str) -> Result<Pacote, Falha> {
    let url = format!("{registro}/@opencode%2fcli-{alvo}/{versao}");
    let resposta = cliente(Duration::from_secs(30), registro)?.get(&url).send().await
        .map_err(|e| falha("network", "network", e))?;
    if resposta.status().as_u16() == 404 {
        return Err(falha("version", "versionMissing", format!("{versao} para {alvo}: HTTP 404")));
    }
    if !resposta.status().is_success() {
        return Err(falha("network", "network", format!("HTTP {}", resposta.status())));
    }
    let bytes = resposta.bytes().await.map_err(|e| falha("network", "network", e))?;
    let meta: serde_json::Value = serde_json::from_slice(&bytes)
        .map_err(|e| falha("integrity", "noIntegrity", e))?;
    let sha512 = meta["dist"]["integrity"].as_str()
        .and_then(|sri| sri.strip_prefix("sha512-"))
        .and_then(|b64| STANDARD.decode(b64).ok())
        .filter(|hash| hash.len() == 64);
    match (sha512, meta["dist"]["tarball"].as_str()) {
        (Some(sha512), Some(tarball)) => Ok(Pacote { tarball: tarball.to_string(), sha512 }),
        _ => Err(falha("integrity", "noIntegrity", "registro sem sha512 ou sem tarball")),
    }
}

async fn baixar(registro: &str, pacote: &Pacote, destino: &Path, avisar: &(dyn Fn(&str, i64) + Send + Sync)) -> Result<(), Falha> {
    let recusa = |e: String| falha("network", "download", e);
    let mut resposta = cliente(Duration::from_secs(600), registro)?.get(&pacote.tarball).send().await
        .map_err(|e| recusa(e.to_string()))?;
    if !resposta.status().is_success() {
        return Err(recusa(format!("HTTP {}", resposta.status())));
    }
    let total = resposta.content_length().unwrap_or(0);
    let mut arquivo = File::create(destino).map_err(falha_do_disco)?;
    let mut hash = Sha512::new();
    let (mut recebido, mut ultimo) = (0u64, -1i64);
    while let Some(parte) = resposta.chunk().await.map_err(|e| recusa(e.to_string()))? {
        hash.update(&parte);
        arquivo.write_all(&parte).map_err(falha_do_disco)?;
        recebido += parte.len() as u64;
        let agora = if total > 0 { (recebido * 100 / total).min(99) as i64 } else { -1 };
        if agora != ultimo {
            ultimo = agora;
            avisar("download", agora);
        }
    }
    if hash.finalize().as_slice() != pacote.sha512.as_slice() {
        return Err(falha("integrity", "integrity", format!("sha512 diferente em {recebido} bytes")));
    }
    Ok(())
}

const NOME: &str = if cfg!(windows) { "opencode.exe" } else { "opencode" };

/// Só o programa sai do pacote: nenhum outro caminho do tar chega ao disco.
fn extrair(tgz: &Path, destino: &Path) -> Result<(), Falha> {
    let ilegivel = |e: std::io::Error| falha("extract", "extract", e);
    let arquivo = File::open(tgz).map_err(falha_do_disco)?;
    let mut tar = tar::Archive::new(flate2::read::GzDecoder::new(BufReader::new(arquivo)));
    for entrada in tar.entries().map_err(ilegivel)? {
        let mut entrada = entrada.map_err(ilegivel)?;
        let e_o_programa = entrada.header().entry_type().is_file()
            && entrada.path().is_ok_and(|p| p == Path::new("package/bin").join(NOME));
        if !e_o_programa { continue; }
        let mut saida = File::create(destino).map_err(falha_do_disco)?;
        std::io::copy(&mut entrada, &mut saida).map_err(|e| match e.kind() {
            ErrorKind::StorageFull => falha_do_disco(e),
            _ => ilegivel(e),
        })?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(destino, std::fs::Permissions::from_mode(0o755)).map_err(falha_do_disco)?;
        }
        return saida.sync_all().map_err(falha_do_disco);
    }
    Err(falha("binary", "binary", "o pacote não tem o programa"))
}

/// No Windows um programa em uso não aceita outro por cima, mas aceita mudar de
/// nome; se o novo não entrar, o antigo volta.
fn colocar(novo: &Path, final_: &Path) -> Result<(), Falha> {
    #[cfg(windows)]
    {
        let ocupado = |e: std::io::Error| falha("busy", "busy", e);
        let antigo = final_.with_extension(format!("exe.old-{}", std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis())));
        let tinha = final_.exists();
        if tinha { std::fs::rename(final_, &antigo).map_err(ocupado)?; }
        if let Err(erro) = std::fs::rename(novo, final_) {
            if tinha { let _ = std::fs::rename(&antigo, final_); }
            return Err(ocupado(erro));
        }
        let _ = std::fs::remove_file(antigo);
        Ok(())
    }
    #[cfg(not(windows))]
    std::fs::rename(novo, final_).map_err(falha_do_disco)
}

/// Apaga o que sobrou do download em qualquer saída.
struct Temporarios([PathBuf; 2]);

impl Drop for Temporarios {
    fn drop(&mut self) {
        for arquivo in &self.0 { let _ = std::fs::remove_file(arquivo); }
    }
}

async fn instalar(
    registro: &str, alvo: &str, versao: &str, runtime: &Path, avisar: &(dyn Fn(&str, i64) + Send + Sync),
) -> Result<PathBuf, Falha> {
    avisar("prepare", -1);
    let pacote = achar_pacote(registro, alvo, versao).await?;
    let pasta = runtime.join("opencode").join(versao).join("bin");
    std::fs::create_dir_all(&pasta).map_err(falha_do_disco)?;
    let id = std::process::id();
    let tgz = pasta.join(format!(".opencode-baixando-{id}.tgz"));
    let novo = pasta.join(format!(".opencode-novo-{id}{}", std::env::consts::EXE_SUFFIX));
    let _limpeza = Temporarios([tgz.clone(), novo.clone()]);
    avisar("download", 0);
    baixar(registro, &pacote, &tgz, avisar).await?;
    avisar("extract", -1);
    let instalado = pasta.join(NOME);
    let (para, esperada) = (instalado.clone(), versao.to_string());
    /* A versão é conferida antes da troca: um programa que não abre não toma o
       lugar de um que abria. */
    tauri::async_runtime::spawn_blocking(move || {
        extrair(&tgz, &novo)?;
        /* A primeira abertura pode esbarrar no antivírus, ou num `fork` de outra
           parte do app que ainda segura o arquivo: vale uma segunda. */
        let versao_do = || crate::opencode_processo::versao_do(&novo, Duration::from_secs(20));
        match versao_do().or_else(versao_do) {
            Some(lida) if lida == esperada => {}
            Some(lida) => return Err(falha("version", "version", format!("{lida} != {esperada}"))),
            None => return Err(falha("verify", "verify", "sem resposta a --version")),
        }
        colocar(&novo, &para)
    }).await.map_err(|e| falha("failed", "failed", e))??;
    avisar("done", 100);
    Ok(instalado)
}

#[derive(Serialize)]
pub struct Resultado {
    ok: bool,
    binary: String,
    version: String,
    code: String,
    chave: String,
}

#[tauri::command]
pub fn casca_opencode_instalavel() -> bool {
    alvo().is_some()
}

/// Instala e devolve o caminho e a versão, ou o código da falha. O progresso
/// sai em `casca-opencode-instalar`, `{phase, percent}`.
#[tauri::command]
pub async fn casca_opencode_instalar(app: AppHandle) -> Resultado {
    static UMA_POR_VEZ: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
    let _vez = UMA_POR_VEZ.lock().await;
    let versao = crate::opencode_processo::versao_testada();
    let dir = crate::dir_casca();
    let runtime = crate::opencode_processo::raiz_runtime(Path::new(&dir), &crate::opencode_processo::arquivo_config(Path::new(&dir)));
    let avisar = move |fase: &str, percent: i64| {
        let _ = app.emit_to("principal", "casca-opencode-instalar", serde_json::json!({"phase": fase, "percent": percent}));
    };
    let desfecho = match alvo() {
        Some(alvo) => instalar(REGISTRO, &alvo, &versao, &runtime, &avisar).await,
        None => Err(falha("unsupported", "unsupported", format!("{}/{}", std::env::consts::OS, std::env::consts::ARCH))),
    };
    match desfecho {
        Ok(binario) => Resultado { ok: true, binary: binario.to_string_lossy().into_owned(), version: versao, code: String::new(), chave: String::new() },
        Err(erro) => {
            diag!("[opencode-instalar] {}: {}", erro.codigo, erro.causa);
            Resultado { ok: false, binary: String::new(), version: String::new(), code: erro.codigo.into(), chave: format!("err.opencode.install.{}", erro.chave) }
        }
    }
}

#[cfg(all(test, unix))]
#[path = "opencode_instalar_testes.rs"]
mod testes;
