use std::ffi::OsStr;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc;
use std::time::{Duration, Instant};

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use serde_json::Value;

const ARGS: [&str; 5] = ["serve", "--hostname", "127.0.0.1", "--port", "0"];
const VERSOES: &str = include_str!("../../casca-real/src/tested-versions.json");

pub(crate) fn raiz_runtime(dir: &Path, config: &Value) -> PathBuf {
    std::env::var_os("LEARNING_DESK_RUNTIME")
        .filter(|valor| !valor.is_empty())
        .map(PathBuf::from)
        .or_else(|| config["runtimePath"].as_str().filter(|p| !p.is_empty()).map(PathBuf::from))
        .unwrap_or_else(|| dir.join("runtime"))
}

fn caminho_absoluto(caminho: &OsStr, home: &Path) -> Option<PathBuf> {
    if caminho.is_empty() {
        return None;
    }
    let caminho = Path::new(caminho);
    match caminho.strip_prefix("~") {
        Ok(relativo) => Some(home.join(relativo)),
        Err(_) => std::path::absolute(caminho).ok(),
    }
}

fn candidatos(
    sobrescrito: &OsStr, configurado: &OsStr, runtime: &Path, home: &Path, windows: bool,
) -> Vec<PathBuf> {
    let nome = if windows { "opencode.exe" } else { "opencode" };
    let mut caminhos: Vec<_> = [sobrescrito, configurado]
        .into_iter().filter_map(|p| caminho_absoluto(p, home)).collect();
    caminhos.push(runtime.join("opencode").join(versao_testada()).join("bin").join(nome));
    if windows {
        caminhos.extend([home.join("AppData/Local/Programs/opencode/opencode.exe"),
            home.join(".opencode/bin/opencode.exe")]);
    }
    caminhos.extend([home.join(".opencode/bin/opencode"), home.join(".local/bin/opencode")]);
    if !windows {
        caminhos.extend([PathBuf::from("/opt/homebrew/bin/opencode"), PathBuf::from("/usr/local/bin/opencode")]);
    }
    caminhos
}

pub(crate) fn arquivo_config(dir: &Path) -> Value {
    std::fs::read(dir.join("config.json")).ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok()).unwrap_or(Value::Null)
}

pub(crate) fn detectar(dir: &Path) -> Option<PathBuf> {
    let config = arquivo_config(dir);
    let home = std::env::home_dir().unwrap_or_default();
    let runtime = raiz_runtime(dir, &config);
    let sobrescrito = std::env::var_os("LEARNING_DESK_OPENCODE").unwrap_or_default();
    let configurado = OsStr::new(config["opencodePath"].as_str().unwrap_or_default());
    let escolhidos: Vec<_> = [&*sobrescrito, configurado].into_iter().filter_map(|p| caminho_absoluto(p, &home)).collect();
    let achado = candidatos(&sobrescrito, configurado, &runtime, &home, cfg!(windows))
        .into_iter().find(|p| p.is_file()).or_else(buscar_na_plataforma);
    /* O que a pessoa escolheu vale sempre; um OpenCode velho demais do sistema
       não esconde o que a 1.5.3 baixou. */
    if achado.as_ref().is_some_and(|p| escolhidos.contains(p)) { return achado; }
    let da_153 = || {
        /* Pasta de teste não olha a instalação da pessoa. */
        if std::env::var_os("SUMMA_NATIVO_CASCA_DIR").is_some_and(|v| !v.is_empty()) { return None; }
        let mesa = crate::dir_legado_de(std::env::var("HOME").ok(), std::env::var("APPDATA").ok(),
            std::env::var("XDG_CONFIG_HOME").ok(), std::env::consts::OS);
        baixado_pela_153(&crate::migracao::runtime_da_mesa(Path::new(&mesa)))
    };
    match (achado, da_153()) {
        (Some(p), Some(outro)) => Some(if velho_demais(&p) { outro } else { p }),
        (achado, outro) => achado.or(outro),
    }
}

/// `versao_antiga` já guarda o resultado enquanto o arquivo não mudar.
fn velho_demais(binario: &Path) -> bool {
    versao_antiga(binario).is_some()
}

/// O OpenCode que a Summa 1.5.3 baixou para dentro da pasta dela. A migração não
/// o copia; quem só tem esse usa o de lá, na versão mais nova.
fn baixado_pela_153(runtime: &Path) -> Option<PathBuf> {
    let nome = if cfg!(windows) { "opencode.exe" } else { "opencode" };
    std::fs::read_dir(runtime.join("opencode")).ok()?.flatten()
        .filter_map(|pasta| {
            let versao: Vec<u32> = pasta.file_name().to_str()?.split('.').map(str::parse).collect::<Result<_, _>>().ok()?;
            let binario = pasta.path().join("bin").join(nome);
            #[cfg(unix)]
            let serve = executavel(&binario);
            #[cfg(windows)]
            let serve = binario.is_file();
            serve.then_some((versao, binario))
        })
        .max().map(|(_, binario)| binario)
}

#[cfg(windows)]
fn buscar_na_plataforma() -> Option<PathBuf> {
    let pathext = std::env::var("PATHEXT").unwrap_or_else(|_| ".COM;.EXE;.BAT;.CMD".into());
    for pasta in std::env::split_paths(&std::env::var_os("PATH")?) {
        for ext in pathext.to_ascii_lowercase().split(';') {
            if matches!(ext, ".exe" | ".cmd" | ".bat" | ".com") {
                let candidato = pasta.join(format!("opencode{ext}"));
                if candidato.is_file() {
                    return std::path::absolute(candidato).ok();
                }
            }
        }
    }
    None
}

#[cfg(unix)]
fn executavel(p: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    std::fs::metadata(p).is_ok_and(|m| m.is_file() && m.permissions().mode() & 0o111 != 0)
}

#[cfg(unix)]
fn buscar_no_path_unix(path_env: Option<&OsStr>) -> Option<PathBuf> {
    for pasta in std::env::split_paths(path_env?) {
        if pasta.as_os_str().is_empty() {
            continue;
        }
        let candidato = pasta.join("opencode");
        if executavel(&candidato) {
            return std::path::absolute(candidato).ok();
        }
    }
    None
}

/// O que o shell de login respondeu. A demora do shell não é um "não tem".
#[cfg(unix)]
enum RespostaDoShell { Achou(PathBuf), NaoTem, Demorou }

/// Abrir o shell de login custa até 3 s: a resposta vale por um tempo. O PATH e
/// as pastas conhecidas continuam conferidos em toda busca.
#[cfg(unix)]
#[derive(Default)]
struct MemoriaDoShell(std::sync::Mutex<Option<(Instant, RespostaDoShell)>>);

#[cfg(unix)]
impl MemoriaDoShell {
    /// A trava cobre a busca: quem chega junto espera a mesma resposta, sem abrir outro shell.
    fn achar(&self, agora: impl Fn() -> Instant, perguntar: impl FnOnce() -> RespostaDoShell) -> Option<PathBuf> {
        let mut guardada = self.0.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        let vale = guardada.as_ref().is_some_and(|(quando, resposta)| {
            let idade = agora().saturating_duration_since(*quando);
            match resposta {
                RespostaDoShell::Achou(p) => idade < Duration::from_secs(600) && executavel(p),
                RespostaDoShell::NaoTem => idade < Duration::from_secs(30),
                RespostaDoShell::Demorou => idade < Duration::from_secs(3),
            }
        });
        if !vale {
            let resposta = perguntar();
            *guardada = Some((agora(), resposta));
        }
        match guardada.as_ref() {
            Some((_, RespostaDoShell::Achou(p))) => Some(p.clone()),
            _ => None,
        }
    }
}

#[cfg(unix)]
fn buscar_na_plataforma() -> Option<PathBuf> {
    static MEMORIA: MemoriaDoShell = MemoriaDoShell(std::sync::Mutex::new(None));
    buscar_no_path_unix(std::env::var_os("PATH").as_deref())
        .or_else(|| MEMORIA.achar(Instant::now, perguntar_ao_shell))
}

#[cfg(unix)]
fn perguntar_ao_shell() -> RespostaDoShell {
    let Some(shell) = [
        std::env::var_os("SHELL").unwrap_or_default(), "/bin/zsh".into(),
        "/bin/bash".into(), "/bin/sh".into(),
    ].into_iter().find(|p| executavel(Path::new(p))) else { return RespostaDoShell::NaoTem };
    let mut comando = Command::new(shell);
    comando.args(["-ilc", "printf '\\n__MESA_OPENCODE__%s__MESA_OPENCODE__\\n' \"$(command -v opencode 2>/dev/null)\""])
        .stdin(Stdio::null()).stderr(Stdio::null()).stdout(Stdio::piped());
    let Ok(mut shell) = FilhoServe::subir(&mut comando) else { return RespostaDoShell::Demorou };
    let linhas = drenar_stdout(&mut shell);
    let limite = Instant::now() + Duration::from_secs(3);
    while let Ok(linha) = linhas.recv_timeout(limite.saturating_duration_since(Instant::now())) {
        let Some(caminho) = linha.strip_prefix("__MESA_OPENCODE__")
            .and_then(|p| p.strip_suffix("__MESA_OPENCODE__")) else { continue };
        let caminho = PathBuf::from(caminho.trim());
        return if caminho.is_absolute() && executavel(&caminho) { RespostaDoShell::Achou(caminho) } else { RespostaDoShell::NaoTem };
    }
    RespostaDoShell::Demorou
}

struct LedgerVivo {
    runtime: PathBuf,
    entrada: crate::opencode_orfaos::Entrada,
}

impl LedgerVivo {
    fn chave(&self) -> crate::opencode_orfaos::Chave {
        crate::opencode_orfaos::Chave { pid: self.entrada.pid, start_time: self.entrada.start_time.clone() }
    }
}

#[derive(PartialEq, Eq)]
enum Identidade {
    Nossa,
    NaoNossa,
    SemProva,
}

pub(crate) struct FilhoServe {
    filho: Child,
    ledger: Option<LedgerVivo>,
    #[cfg(windows)]
    _tarefa: Option<crate::processo_tarefa::Tarefa>,
}

/// O teste do órfão precisa de um servidor que sobreviva à dona, como quando o
/// Windows recusa a tarefa; no app não há como desligar.
#[cfg(windows)]
fn prender_a_tarefa(filho: &Child) -> windows::core::Result<crate::processo_tarefa::Tarefa> {
    #[cfg(test)]
    if std::env::var_os("SUMMA_TESTE_SEM_TAREFA").is_some() {
        return Err(windows::core::Error::from(windows::Win32::Foundation::E_ACCESSDENIED));
    }
    crate::processo_tarefa::prender(filho)
}

impl FilhoServe {
    fn subir(comando: &mut Command) -> std::io::Result<Self> {
        #[cfg(unix)]
        {
            use std::os::unix::process::CommandExt;
            comando.process_group(0);
        }
        let filho = crate::processo::externo(comando).spawn()?;
        Ok(Self {
            #[cfg(windows)]
            _tarefa: prender_a_tarefa(&filho)
                .inspect_err(|erro| diag!("[opencode] servidor sem tarefa do Windows: {erro}"))
                .ok(),
            filho,
            ledger: None,
        })
    }

    fn esta_vivo(&mut self) -> bool {
        matches!(self.filho.try_wait(), Ok(None))
    }

    fn limpar_ledger(&self) {
        if let Some(ledger) = &self.ledger {
            crate::opencode_orfaos::limpar_se_bate(&ledger.runtime, &ledger.chave());
        }
    }

    pub(crate) fn vivo(&mut self) -> bool {
        let vivo = self.esta_vivo();
        if !vivo {
            self.limpar_ledger();
        }
        vivo
    }

    #[cfg(test)]
    pub(crate) fn pid(&self) -> u32 {
        self.filho.id()
    }

    fn identidade(&mut self) -> Identidade {
        if !self.esta_vivo() {
            return Identidade::NaoNossa;
        }
        /* O Windows não reusa o pid enquanto o identificador do filho está
           aberto: a prova já existe, e o PowerShell gastaria os 3 s da saída. */
        if cfg!(windows) {
            return Identidade::Nossa;
        }
        let Some(ledger) = &self.ledger else { return Identidade::Nossa };
        if ledger.entrada.start_time.is_empty() {
            return Identidade::Nossa;
        }
        match crate::opencode_orfaos::ler_info_processo(ledger.entrada.pid) {
            None => Identidade::SemProva,
            Some(info) if crate::opencode_orfaos::esta_anotado_serve(&ledger.entrada, &info) => Identidade::Nossa,
            Some(_) => Identidade::NaoNossa,
        }
    }

    fn sinalizar(&mut self, sinal: crate::opencode_orfaos::Sinal, prova: Identidade) {
        let pid = self.filho.id();
        match prova {
            Identidade::Nossa => {
                let _ = crate::opencode_orfaos::matar_grupo(&crate::opencode_orfaos::AlvoSinal { pid, pgid: pid, sinal });
            }
            Identidade::SemProva => crate::opencode_orfaos::sinalizar_direto(pid, sinal),
            Identidade::NaoNossa => {}
        }
    }
}

fn esperar_saida(filho: &mut Child, prazo: Duration) -> bool {
    let limite = Instant::now() + prazo;
    loop {
        if matches!(filho.try_wait(), Ok(Some(_))) {
            return true;
        }
        if Instant::now() >= limite {
            return false;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
}

/// `stop()` de `opencode-process.cjs:371-406`: marca `stopping`, SIGTERM, carência
/// de 2000 ms, confere identidade e escala para SIGKILL; o ledger só some com a
/// saída confirmada (ou com pid reciclado).
impl Drop for FilhoServe {
    fn drop(&mut self) {
        use crate::opencode_orfaos::{Sinal, CARENCIA_MS};
        if !self.esta_vivo() {
            self.limpar_ledger();
            return;
        }
        if let Some(ledger) = &self.ledger {
            let _ = crate::opencode_orfaos::marcar_parando(&ledger.runtime, &ledger.chave());
        }
        let prova = self.identidade();
        self.sinalizar(Sinal::Term, prova);
        if esperar_saida(&mut self.filho, Duration::from_millis(CARENCIA_MS)) {
            self.limpar_ledger();
            return;
        }
        let prova = self.identidade();
        if prova == Identidade::NaoNossa {
            self.limpar_ledger();
            return;
        }
        self.sinalizar(Sinal::Kill, prova);
        let saiu = esperar_saida(&mut self.filho, Duration::from_millis(500));
        if saiu || self.identidade() == Identidade::NaoNossa {
            self.limpar_ledger();
        }
    }
}

fn drenar_stdout(filho: &mut FilhoServe) -> mpsc::Receiver<String> {
    let stdout = filho.filho.stdout.take().expect("stdout piped");
    let (tx, rx) = mpsc::sync_channel(16);
    std::thread::spawn(move || {
        for linha in BufReader::new(stdout).split(b'\n').map_while(Result::ok) {
            let _ = tx.try_send(String::from_utf8_lossy(&linha).into_owned());
        }
    });
    rx
}

fn base_anunciada(linha: &str) -> Option<String> {
    let (_, base) = linha.split_once("listening on http://127.0.0.1:")?;
    let porta: u16 = base.split_whitespace().next()?.parse().ok()?;
    (porta > 0).then(|| format!("http://127.0.0.1:{porta}"))
}

pub(crate) fn senha_nova() -> Result<String, String> {
    let mut bytes = [0; 32];
    getrandom::fill(&mut bytes).map_err(|_| "Não foi possível gerar a senha do servidor OpenCode.")?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

fn versao_na_linha(linha: &str) -> Option<&str> {
    for token in linha.split(|c: char| !c.is_ascii_digit() && c != '.') {
        let token = token.trim_start_matches('.');
        let mut partes = token.split('.');
        let (Some(principal), Some(secundaria), Some(correcao)) = (partes.next(), partes.next(), partes.next()) else { continue };
        if principal.parse::<u32>().is_err() { continue }
        if secundaria.is_empty() || correcao.is_empty() { continue }
        let tamanho = principal.len() + secundaria.len() + correcao.len() + 2;
        return Some(&token[..tamanho]);
    }
    None
}

pub(crate) fn versao_testada() -> String {
    let versoes: Value = serde_json::from_str(VERSOES).expect("versões testadas da Summa");
    versoes["opencode"].as_str().expect("versão testada do OpenCode").to_string()
}

pub(crate) fn versao_antiga(binario: &Path) -> Option<String> {
    type Cache = std::collections::HashMap<(PathBuf, Option<std::time::SystemTime>, u64), Option<String>>;
    static CACHE: std::sync::Mutex<Option<Cache>> = std::sync::Mutex::new(None);
    let chave = std::fs::metadata(binario)
        .ok()
        .map(|m| (binario.to_path_buf(), m.modified().ok(), m.len()));
    if let Some(ref chave) = chave {
        if let Some(guardada) = CACHE
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .as_ref()
            .and_then(|c| c.get(chave))
            .cloned()
        {
            return guardada;
        }
    }
    let resultado = versao_do(binario, Duration::from_secs(3)).and_then(|versao| {
        let antigo = versao
            .split('.')
            .next()
            .and_then(|p| p.parse::<u32>().ok())
            .is_some_and(|major| major < 2);
        antigo.then_some(versao)
    });
    if let Some(chave) = chave {
        CACHE
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get_or_insert_default()
            .insert(chave, resultado.clone());
    }
    resultado
}

/// O que o programa responde a `--version`; `None` se ele não abre.
pub(crate) fn versao_do(binario: &Path, prazo: Duration) -> Option<String> {
    let mut comando = Command::new(binario);
    comando.arg("--version").stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    let mut filho = FilhoServe::subir(&mut comando).ok()?;
    let linhas = drenar_stdout(&mut filho);
    let limite = Instant::now() + prazo;
    while let Ok(linha) = linhas.recv_timeout(limite.checked_duration_since(Instant::now())?) {
        if let Some(versao) = versao_na_linha(&linha) {
            return Some(versao.to_owned());
        }
    }
    None
}

/// Pasta compartilhada da leitura de tinta (`ambitus-bridge-wiring.cjs:150`):
/// irmã das pastas de conversa, nunca uma conversa.
pub(crate) const PASTA_TINTA: &str = "notebook-ink";
/// Teto do id da conversa na pasta (`UUID`/`ses_`/`sc-<uuid>` cabem folgados).
pub(crate) const MAX_ID_PASTA_CONVERSA: usize = 100;

/// Pasta própria da conversa: `<runtime>/opencode-workspaces/<id do
/// registro>`, a mesma da fiel (`prepareNative`/`prepareSide`,
/// `tutor-engine-host.cjs:230,251`), irmã do `cwd` do `opencode serve`
/// (`opencode-tutor-host.cjs:114`). O id é um único segmento seguro: sem
/// separador, sem `..`, sem o nome reservado da tinta.
pub(crate) fn pasta_conversa(runtime: &Path, id: &str) -> Result<PathBuf, String> {
    let seguro = !id.is_empty()
        && id.len() <= MAX_ID_PASTA_CONVERSA
        && id != "." && id != ".." && !id.contains("..")
        && id != PASTA_TINTA
        && id.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'));
    if !seguro {
        return Err(format!(
            "casca_tutor_pasta_conversa: recebido id {id:?}; esperado um segmento de pasta com letras, dígitos, '-', '_' ou '.', até {MAX_ID_PASTA_CONVERSA} caracteres, sem '..' e diferente de {PASTA_TINTA:?}."
        ));
    }
    Ok(runtime.join("opencode-workspaces").join(id))
}

/// A pasta de trabalho recebida pela fronteira IPC, já canonicalizada e
/// existente: filha direta de `<runtime>/opencode-workspaces`, com id seguro
/// de `pasta_conversa`. `permitir_tinta` só vale para a sessão descartável da
/// leitura de tinta; o MCP `mesa` sempre chama com `false`.
pub(crate) fn pasta_workspace_de_caminho(runtime: &Path, pasta: &str, permitir_tinta: bool) -> Result<PathBuf, String> {
    let workspaces = runtime.join("opencode-workspaces");
    let caminho = Path::new(pasta);
    if pasta.is_empty() || !caminho.is_absolute() {
        return Err(format!(
            "casca_mesa_registro: recebido pasta {pasta:?}; esperado caminho absoluto de pasta de conversa filha direta de {workspaces:?}."
        ));
    }
    let workspaces_real = crate::caminho::canonico(&workspaces).map_err(|e| format!(
        "casca_mesa_registro: recebido pasta {pasta:?}; esperado a raiz de conversas {workspaces:?} existente ({e})."
    ))?;
    let real = crate::caminho::canonico(caminho).map_err(|e| format!(
        "casca_mesa_registro: recebido pasta {pasta:?}; esperado pasta de conversa existente filha direta de {workspaces:?} ({e})."
    ))?;
    if !real.is_dir() {
        return Err(format!(
            "casca_mesa_registro: recebido pasta {pasta:?}; esperado diretório existente filho direto de {workspaces:?}."
        ));
    }
    if real.parent() != Some(workspaces_real.as_path()) {
        return Err(format!(
            "casca_mesa_registro: recebido pasta {pasta:?}; esperado pasta de conversa filha direta canonicalizada de {workspaces:?}."
        ));
    }
    let id = real.file_name().and_then(|nome| nome.to_str()).unwrap_or("");
    if permitir_tinta && id == PASTA_TINTA {
        return Ok(real);
    }
    pasta_conversa(runtime, id).map_err(|_| format!(
        "casca_mesa_registro: recebido pasta {pasta:?}; esperado um segmento de pasta com letras, dígitos, '-', '_' ou '.', até {MAX_ID_PASTA_CONVERSA} caracteres, sem '..' e diferente de {PASTA_TINTA:?}."
    ))?;
    Ok(real)
}

/// A pasta de conversa recebida por um comando de registro (ex.: o cwd do
/// MCP `mesa`): filha direta canonicalizada e existente de
/// `<runtime>/opencode-workspaces`, nunca a pasta da casca nem o workspace
/// compartilhado da tinta.
pub(crate) fn pasta_conversa_de_caminho(runtime: &Path, pasta: &str) -> Result<PathBuf, String> {
    pasta_workspace_de_caminho(runtime, pasta, false)
}

pub(crate) fn iniciar(dir: &Path, fake: Option<&str>) -> Result<(FilhoServe, String, String), String> {
    let senha = senha_nova()?;
    let runtime = raiz_runtime(dir, &arquivo_config(dir));
    let binario: String;
    let mut comando = match fake {
        Some(script) => {
            binario = script.to_string();
            let mut comando = Command::new("node");
            comando.arg(script);
            comando
        }
        None => {
            let caminho = detectar(dir).ok_or("O OpenCode não está instalado.")?;
            if let Some(versao) = versao_antiga(&caminho) {
                return Err(format!("OpenCode {versao} não é compatível. Atualize para a 2: opencode upgrade --major"));
            }
            binario = caminho.to_string_lossy().into_owned();
            let mut comando = Command::new(caminho);
            let workspace = runtime.join("opencode-workspaces");
            std::fs::create_dir_all(&workspace).map_err(|e| format!("Não foi possível preparar o workspace do OpenCode: {e}"))?;
            comando.current_dir(workspace);
            super::opencode_config::configurar(&mut comando, dir, &runtime)?;
            comando
        }
    };
    poupar_loopback_do_proxy(&mut comando);
    comando.args(ARGS).env_remove("OPENCODE_SERVER_PASSWORD").env("OPENCODE_PASSWORD", &senha)
        .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    let mut filho = FilhoServe::subir(&mut comando)
        .map_err(|e| format!("Não foi possível iniciar o OpenCode: {e}"))?;
    let pid = filho.filho.id();
    let entrada = crate::opencode_orfaos::entrada_do_filho(
        pid, &binario, &|p| crate::opencode_orfaos::ler_info_processo(p), &crate::opencode_orfaos::relogio_do_boot(),
    );
    if let Err(erro) = crate::opencode_orfaos::gravar_entrada(&runtime, &entrada) {
        crate::desklog::anexar_entrada(&dir.to_string_lossy(), "opencode", "info", &format!("ledger não gravado: {erro}"));
    }
    filho.ledger = Some(LedgerVivo { runtime, entrada });
    let linhas = drenar_stdout(&mut filho);
    let limite = Instant::now() + Duration::from_secs(30);
    let base = loop {
        match linhas.recv_timeout(limite.saturating_duration_since(Instant::now())) {
            Ok(linha) => if let Some(base) = base_anunciada(&linha) { break base },
            Err(mpsc::RecvTimeoutError::Disconnected) => return Err("O OpenCode fechou antes de anunciar a porta.".into()),
            Err(mpsc::RecvTimeoutError::Timeout) => return Err("O OpenCode não anunciou a porta em 30 s.".into()),
        }
    };
    Ok((filho, base, senha))
}

/// `NO_PROXY` do usuário com o loopback garantido, sem perder o que já havia.
fn sem_proxy_com_loopback(atual: Option<&str>) -> String {
    let mut itens: Vec<&str> = atual.unwrap_or_default().split(',').map(str::trim).filter(|v| !v.is_empty()).collect();
    if itens.contains(&"*") {
        return "*".into();
    }
    for local in ["127.0.0.1", "localhost"] {
        if !itens.iter().any(|v| v.eq_ignore_ascii_case(local)) {
            itens.push(local);
        }
    }
    itens.join(",")
}

/// As ferramentas da Summa chegam ao OpenCode por HTTP no loopback, com um
/// segredo no cabeçalho. Com `HTTP_PROXY` no ambiente, o pedido sairia pelo
/// proxy do usuário: não funcionaria e entregaria o segredo.
fn poupar_loopback_do_proxy(comando: &mut Command) {
    let atual = std::env::var("NO_PROXY").ok().filter(|v| !v.trim().is_empty())
        .or_else(|| std::env::var("no_proxy").ok());
    let valor = sem_proxy_com_loopback(atual.as_deref());
    // No Windows as duas grafias são a mesma variável; nos outros, cada programa lê uma.
    comando.env("NO_PROXY", &valor).env("no_proxy", &valor);
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn no_proxy_ganha_o_loopback_sem_perder_o_do_usuario() {
        assert_eq!(sem_proxy_com_loopback(None), "127.0.0.1,localhost");
        assert_eq!(sem_proxy_com_loopback(Some(" .empresa.com, LOCALHOST ,")), ".empresa.com,LOCALHOST,127.0.0.1");
        assert_eq!(sem_proxy_com_loopback(Some("a.com,*")), "*");
    }

    #[test]
    fn pasta_da_conversa_fica_sob_opencode_workspaces_e_recusa_id_inseguro() {
        let runtime = Path::new("/dados/isolados/runtime");
        assert_eq!(
            pasta_conversa(runtime, "e7972879-610a-4ddf-b122-45dc3520cd4d").unwrap(),
            PathBuf::from("/dados/isolados/runtime/opencode-workspaces/e7972879-610a-4ddf-b122-45dc3520cd4d")
        );
        assert_eq!(pasta_conversa(runtime, "ses_local_1").unwrap(), runtime.join("opencode-workspaces").join("ses_local_1"));
        assert_eq!(pasta_conversa(runtime, "sc-11111111-2222-4333-8444-555555555555").unwrap(), runtime.join("opencode-workspaces").join("sc-11111111-2222-4333-8444-555555555555"));
        let longo = "x".repeat(MAX_ID_PASTA_CONVERSA + 1);
        for id in ["", ".", "..", "../fora", "a/b", "a\\b", "a..b", PASTA_TINTA, "com espaço", "a:b", longo.as_str()] {
            let erro = pasta_conversa(runtime, id).unwrap_err();
            assert!(erro.contains("casca_tutor_pasta_conversa"), "erro nomeia o comando e o recebido: {erro}");
        }
    }

    #[test]
    fn exige_api_v2_se_a_versao_for_reconhecida() {
        assert_eq!(versao_na_linha("opencode v1.19.5-beta"), Some("1.19.5"));
        assert_eq!(versao_na_linha("2.4.6"), Some("2.4.6"));
        assert_eq!(versao_na_linha("versão desconhecida"), None);
    }

    #[test]
    fn opencode_baixado_pela_153_e_achado_na_versao_mais_nova() {
        let dir = tempfile::tempdir().unwrap();
        let nome = if cfg!(windows) { "opencode.exe" } else { "opencode" };
        assert_eq!(baixado_pela_153(dir.path()), None);
        for versao in ["2.4.6", "2.10.0", "parcial"] {
            let bin = dir.path().join("opencode").join(versao).join("bin");
            std::fs::create_dir_all(&bin).unwrap();
            std::fs::write(bin.join(nome), b"").unwrap();
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                std::fs::set_permissions(bin.join(nome), std::fs::Permissions::from_mode(0o755)).unwrap();
            }
        }
        std::fs::create_dir_all(dir.path().join("opencode/3.0.0/bin")).unwrap();
        assert_eq!(baixado_pela_153(dir.path()), Some(dir.path().join("opencode").join("2.10.0").join("bin").join(nome)));
    }

    #[test]
    fn descoberta_prioriza_env_config_runtime_e_instaladores_do_sistema() {
        let dir = tempfile::tempdir().unwrap();
        let home = dir.path().join("pessoa");
        let runtime = dir.path().join("runtime");
        let caminhos = candidatos(OsStr::new("~/env"), OsStr::new("~/cfg"), &runtime, &home, true);
        assert_eq!(&caminhos[..2], &[home.join("env"), home.join("cfg")]);
        assert!(caminhos[2].starts_with(runtime.join("opencode")));
        assert!(caminhos[2].ends_with("bin/opencode.exe"));
        assert_eq!(caminhos[3], home.join("AppData/Local/Programs/opencode/opencode.exe"));
        let posix = candidatos(OsStr::new(""), OsStr::new(""), &runtime, &home, false);
        assert!(posix[0].ends_with("bin/opencode"));
        assert_eq!(&posix[1..3], &[home.join(".opencode/bin/opencode"), home.join(".local/bin/opencode")]);
    }

    #[test]
    fn serve_so_aceita_anuncio_do_loopback_e_usa_porta_dinamica() {
        assert_eq!(ARGS, ["serve", "--hostname", "127.0.0.1", "--port", "0"]);
        assert_eq!(base_anunciada("server listening on http://127.0.0.1:54123").as_deref(), Some("http://127.0.0.1:54123"));
        for linha in ["debug http://127.0.0.1:12", "server listening on http://0.0.0.0:12",
            "server listening on http://127.0.0.1:65536", "server listening on http://127.0.0.1:0"] {
            assert_eq!(base_anunciada(linha), None);
        }
    }

    #[test]
    fn senha_do_serve_aleatoria_de_32_bytes() {
        let a = senha_nova().unwrap();
        let b = senha_nova().unwrap();
        assert_eq!(URL_SAFE_NO_PAD.decode(&a).unwrap().len(), 32);
        assert_ne!(a, b);
    }

    #[cfg(unix)]
    #[test]
    fn busca_no_path_unix_acha_executavel_antes_do_shell() {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().unwrap();
        let bin = dir.path().join("opencode");
        std::fs::write(&bin, b"#!/bin/sh\n").unwrap();
        std::fs::set_permissions(&bin, std::fs::Permissions::from_mode(0o755)).unwrap();
        assert_eq!(buscar_no_path_unix(Some(dir.path().as_os_str())), Some(bin));
        assert_eq!(buscar_no_path_unix(Some(OsStr::new(""))), None);
        assert_eq!(buscar_no_path_unix(None), None);
    }

    #[cfg(unix)]
    #[test]
    fn shell_de_login_nao_abre_a_cada_busca() {
        use std::cell::Cell;
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().unwrap();
        let bin = dir.path().join("opencode");
        std::fs::write(&bin, b"#!/bin/sh\n").unwrap();
        std::fs::set_permissions(&bin, std::fs::Permissions::from_mode(0o755)).unwrap();
        let memoria = MemoriaDoShell::default();
        let inicio = Instant::now();
        let shells = Cell::new(0);
        let buscar = |segundos: u64, achou: bool| memoria.achar(|| inicio + Duration::from_secs(segundos), || {
            shells.set(shells.get() + 1);
            if achou { RespostaDoShell::Achou(bin.clone()) } else { RespostaDoShell::NaoTem }
        });
        assert_eq!(buscar(0, false), None);
        assert_eq!(buscar(29, true), None);
        assert_eq!(shells.get(), 1, "o não achei vale por 30 s");
        assert_eq!(buscar(31, true), Some(bin.clone()), "instalado depois, é achado");
        assert_eq!(buscar(500, false), Some(bin.clone()));
        assert_eq!(shells.get(), 2);
        std::fs::remove_file(&bin).unwrap();
        assert_eq!(buscar(501, false), None, "sumiu do disco: pergunta de novo");
        assert_eq!(shells.get(), 3);
    }

    #[cfg(unix)]
    #[test]
    fn shell_que_demorou_e_perguntado_de_novo_logo() {
        let memoria = MemoriaDoShell::default();
        let inicio = Instant::now();
        assert_eq!(memoria.achar(|| inicio, || RespostaDoShell::Demorou), None);
        assert_eq!(memoria.achar(|| inicio + Duration::from_secs(4), || RespostaDoShell::Achou("/bin/sh".into())), Some("/bin/sh".into()));
    }

    #[cfg(unix)]
    #[test]
    fn buscas_juntas_abrem_um_shell_so() {
        use std::sync::atomic::{AtomicUsize, Ordering};
        let memoria = MemoriaDoShell::default();
        let shells = AtomicUsize::new(0);
        std::thread::scope(|s| for _ in 0..6 {
            s.spawn(|| memoria.achar(Instant::now, || {
                shells.fetch_add(1, Ordering::SeqCst);
                std::thread::sleep(Duration::from_millis(50));
                RespostaDoShell::NaoTem
            }));
        });
        assert_eq!(shells.load(Ordering::SeqCst), 1);
    }
}
