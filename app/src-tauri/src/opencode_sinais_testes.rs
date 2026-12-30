use crate::opencode_orfaos::{
    esta_anotado_serve, ler_entrada, ler_info_processo, matar_grupo, processo_existe, AlvoSinal,
    Sinal,
};
use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, ExitStatus, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

extern "C" {
    fn kill(pid: i32, sig: i32) -> i32;
}

const SIGTERM: i32 = 15;
const SIGINT: i32 = 2;
const SIGHUP: i32 = 1;

fn esperar_ate(cond: impl Fn() -> bool, prazo: Duration) -> bool {
    let limite = Instant::now() + prazo;
    while Instant::now() < limite {
        if cond() {
            return true;
        }
        std::thread::sleep(Duration::from_millis(25));
    }
    cond()
}

fn esperar_status(filho: &mut Child, prazo: Duration) -> Option<ExitStatus> {
    let limite = Instant::now() + prazo;
    loop {
        match filho.try_wait() {
            Ok(Some(status)) => return Some(status),
            Ok(None) => {}
            Err(_) => return None,
        }
        if Instant::now() >= limite {
            return None;
        }
        std::thread::sleep(Duration::from_millis(25));
    }
}

fn script_falso() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("testes-fakes")
        .join("fake-opencode.mjs")
}

fn subir_ajudante_sinal(dir: &Path, fake: &Path) -> (Child, u32) {
    let exe = std::env::current_exe().unwrap();
    let (_, modulo) = module_path!().split_once("::").unwrap();
    let nome = format!("{modulo}::ajudante_sinal");
    let mut filho = Command::new(exe)
        .args(["--exact", &nome, "--nocapture"])
        .env("SUMMA_TESTE_SINAIS_DIR", dir)
        .env("SUMMA_TESTE_SINAIS_FAKE", fake)
        .env("FAKE_OPENCODE_IGNORE_PARENT_DEATH", "1")
        .env_remove("LEARNING_DESK_RUNTIME")
        .env_remove("MESA_TEST_OWNER_PID")
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit())
        .spawn()
        .unwrap();
    let mut leitor = BufReader::new(filho.stdout.take().unwrap());
    let mut linha = String::new();
    let pid: u32 = loop {
        linha.clear();
        let lido = leitor.read_line(&mut linha).unwrap_or(0);
        if lido == 0 {
            let _ = filho.kill();
            let _ = filho.wait();
            panic!("o ajudante de sinal terminou sem anunciar o servidor: {linha:?}");
        }
        if let Some(resto) = linha.trim().strip_prefix("SINAL_PID ") {
            match resto.parse() {
                Ok(pid) => break pid,
                Err(_) => {
                    let _ = filho.kill();
                    let _ = filho.wait();
                    panic!("pid inválido do ajudante de sinal: {linha:?}");
                }
            }
        }
    };
    (filho, pid)
}

struct GuardaSinal {
    dir: PathBuf,
    pid: u32,
    marcador: String,
    ajudante: Option<Child>,
    vizinho: Option<Child>,
}

impl Drop for GuardaSinal {
    fn drop(&mut self) {
        if let Some(mut ajudante) = self.ajudante.take() {
            let _ = ajudante.kill();
            let _ = ajudante.wait();
        }
        if let Some(mut vizinho) = self.vizinho.take() {
            let _ = vizinho.kill();
            let _ = vizinho.wait();
        }
        if self.pid > 1 && processo_existe(self.pid) {
            let runtime = self.dir.join("runtime");
            let provado = ler_entrada(&runtime).is_some_and(|e| e.pid == self.pid)
                || ler_info_processo(self.pid).is_some_and(|i| {
                    i.command_line.contains(&self.marcador)
                        && i.command_line.contains("serve --hostname 127.0.0.1 --port 0")
                });
            if provado {
                let _ = matar_grupo(&AlvoSinal {
                    pid: self.pid,
                    pgid: self.pid,
                    sinal: Sinal::Kill,
                });
            }
        }
    }
}

#[test]
fn ajudante_sinal() {
    let Ok(dir) = std::env::var("SUMMA_TESTE_SINAIS_DIR") else {
        return;
    };
    let fake = std::env::var("SUMMA_TESTE_SINAIS_FAKE").expect("fake");
    let (filho, _base, _senha) =
        crate::opencode_processo::iniciar(Path::new(&dir), Some(&fake)).expect("subir fake");
    let pid = filho.pid();
    let guarda = Arc::new(Mutex::new(Some(filho)));
    let para_parar = Arc::clone(&guarda);
    let _ = crate::opencode_sinais::instalar(move || {
        let filho = {
            let mut guarda = para_parar.lock().expect("trava do filho");
            guarda.take()
        };
        drop(filho);
        std::process::exit(0);
    });
    println!("SINAL_PID {pid}");
    let _ = std::io::stdout().flush();
    loop {
        std::thread::sleep(Duration::from_secs(60));
    }
}

fn rodar_cenario(fake: &Path, marcador: &str, sinal: i32, nome: &str) -> (ExitStatus, Duration) {
    let tmp = tempfile::tempdir().unwrap();
    let dir = tmp.path().to_path_buf();
    let (ajudante, pid) = subir_ajudante_sinal(&dir, fake);
    let vizinho = Command::new("node")
        .arg(fake)
        .args(["serve", "--hostname", "127.0.0.1", "--port", "0"])
        .env("FAKE_OPENCODE_IGNORE_PARENT_DEATH", "1")
        .env_remove("MESA_TEST_OWNER_PID")
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .unwrap();
    let vizinho_pid = vizinho.id();
    let mut guarda = GuardaSinal {
        dir: dir.clone(),
        pid,
        marcador: marcador.to_string(),
        ajudante: Some(ajudante),
        vizinho: Some(vizinho),
    };
    let runtime = dir.join("runtime");
    assert!(runtime.starts_with(&dir), "{nome}: ledger dentro da casca isolada");
    let entrada = ler_entrada(&runtime).expect("ledger gravado no runtime do teste");
    assert_eq!(entrada.pid, pid, "{nome}: pid do ledger");
    assert!(
        esperar_ate(
            || ler_info_processo(pid).is_some_and(|i| esta_anotado_serve(&entrada, &i)),
            Duration::from_secs(10),
        ),
        "{nome}: identidade real do servidor fake"
    );
    assert!(processo_existe(vizinho_pid), "{nome}: vizinho vivo antes");
    assert!(processo_existe(pid), "{nome}: servidor vivo antes");
    let pid_ajudante = guarda.ajudante.as_ref().unwrap().id();
    assert!(pid_ajudante > 1);
    let pid_ajudante = i32::try_from(pid_ajudante).unwrap();
    let inicio = Instant::now();
    let enviado = unsafe { kill(pid_ajudante, sinal) };
    assert_eq!(enviado, 0, "{nome}: sinal enviado só ao pid do ajudante");
    let status = esperar_status(guarda.ajudante.as_mut().unwrap(), Duration::from_secs(10))
        .unwrap_or_else(|| panic!("{nome}: ajudante não saiu no prazo"));
    let decorrido = inicio.elapsed();
    guarda.ajudante = None;
    assert!(
        !processo_existe(pid),
        "{nome}: servidor deveria ter sido encerrado; status={status:?}"
    );
    assert!(
        ler_entrada(&runtime).is_none(),
        "{nome}: ledger deveria estar limpo; status={status:?}"
    );
    assert_eq!(
        status.code(),
        Some(0),
        "{nome}: código de saída fiel ao before-quit é 0; status={status:?}"
    );
    assert!(
        processo_existe(vizinho_pid),
        "{nome}: vizinho não anotado deveria sobreviver"
    );
    assert!(
        decorrido <= Duration::from_secs(3),
        "{nome}: prazo de 3 s do before-quit estourou: {decorrido:?}"
    );
    (status, decorrido)
}

#[test]
fn sinais_posix_encerram_servidor_ledger_e_saem_zero_com_vizinho_vivo() {
    let fake = script_falso();
    for (nome, sinal) in [
        ("SIGTERM", SIGTERM),
        ("SIGINT", SIGINT),
        ("SIGHUP", SIGHUP),
    ] {
        let (status, _) = rodar_cenario(&fake, "fake-opencode.mjs", sinal, nome);
        assert_eq!(status.code(), Some(0), "{nome}");
    }
}

#[test]
fn sinal_term_em_servidor_teimoso_espera_carencia_mata_e_sai_zero() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = tmp.path().to_path_buf();
    let fake = dir.join("orfao-ignora-sigterm.cjs");
    fs::write(
        &fake,
        "process.on('SIGTERM',()=>{});process.on('SIGINT',()=>{});process.stdout.write('server listening on http://127.0.0.1:43210\\n');setInterval(()=>{},1<<30);\n",
    )
    .unwrap();
    let (status, decorrido) = rodar_cenario(&fake, "orfao-ignora-sigterm.cjs", SIGTERM, "SIGTERM teimoso");
    assert_eq!(status.code(), Some(0));
    assert!(
        decorrido >= Duration::from_millis(1900),
        "espera a carência de 2 s antes do SIGKILL: {decorrido:?}"
    );
}

#[test]
fn segundo_sinal_durante_encerramento_nao_trava() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = tmp.path().to_path_buf();
    let fake = dir.join("orfao-ignora-sigterm.cjs");
    fs::write(
        &fake,
        "process.on('SIGTERM',()=>{});process.on('SIGINT',()=>{});process.stdout.write('server listening on http://127.0.0.1:43211\\n');setInterval(()=>{},1<<30);\n",
    )
    .unwrap();
    let (ajudante, pid) = subir_ajudante_sinal(&dir, &fake);
    let mut guarda = GuardaSinal {
        dir: dir.clone(),
        pid,
        marcador: "orfao-ignora-sigterm.cjs".to_string(),
        ajudante: Some(ajudante),
        vizinho: None,
    };
    let runtime = dir.join("runtime");
    assert!(ler_entrada(&runtime).is_some());
    let pid_ajudante = i32::try_from(guarda.ajudante.as_ref().unwrap().id()).unwrap();
    let inicio = Instant::now();
    assert_eq!(unsafe { kill(pid_ajudante, SIGTERM) }, 0);
    std::thread::sleep(Duration::from_millis(20));
    assert_eq!(unsafe { kill(pid_ajudante, SIGTERM) }, 0);
    let _status = esperar_status(guarda.ajudante.as_mut().unwrap(), Duration::from_secs(3))
        .expect("segundo sinal durante o encerramento não pode travar o app");
    guarda.ajudante = None;
    assert!(
        inicio.elapsed() < Duration::from_secs(2),
        "segundo sinal derruba logo: {:?}",
        inicio.elapsed()
    );
}

/// No logout o sistema manda SIGHUP e logo SIGTERM: o segundo não pode cortar a
/// parada e deixar o servidor vivo (cada handler do Electron só restaura o próprio sinal).
#[test]
fn sinal_diferente_durante_encerramento_nao_corta_a_parada() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = tmp.path().to_path_buf();
    let fake = dir.join("orfao-ignora-sigterm.cjs");
    fs::write(
        &fake,
        "process.on('SIGTERM',()=>{});process.on('SIGINT',()=>{});process.stdout.write('server listening on http://127.0.0.1:43212\\n');setInterval(()=>{},1<<30);\n",
    )
    .unwrap();
    let (ajudante, pid) = subir_ajudante_sinal(&dir, &fake);
    let mut guarda = GuardaSinal {
        dir: dir.clone(),
        pid,
        marcador: "orfao-ignora-sigterm.cjs".to_string(),
        ajudante: Some(ajudante),
        vizinho: None,
    };
    let pid_ajudante = i32::try_from(guarda.ajudante.as_ref().unwrap().id()).unwrap();
    assert_eq!(unsafe { kill(pid_ajudante, SIGHUP) }, 0);
    std::thread::sleep(Duration::from_millis(20));
    assert_eq!(unsafe { kill(pid_ajudante, SIGTERM) }, 0);
    let status = esperar_status(guarda.ajudante.as_mut().unwrap(), Duration::from_secs(10))
        .expect("o app sai depois da parada");
    guarda.ajudante = None;
    assert_eq!(status.code(), Some(0), "saída pelo caminho normal: {status:?}");
    assert!(!processo_existe(pid), "o servidor não pode ficar vivo");
    assert!(ler_entrada(&dir.join("runtime")).is_none(), "ledger limpo");
}
