use super::*;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

fn script_falso() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("testes-fakes")
        .join("fake-opencode.mjs")
}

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

#[test]
fn ajudante_dono_falso() {
    let Ok(dir) = std::env::var("SUMMA_TESTE_ORFAOS_DONO") else {
        return;
    };
    let fake = std::env::var("SUMMA_TESTE_ORFAOS_FAKE").expect("fake");
    let (filho, _base, _senha) =
        crate::opencode_processo::iniciar(Path::new(&dir), Some(&fake)).expect("subir fake");
    println!("ORFAO_PID {}", filho.pid());
    let _ = std::io::stdout().flush();
    loop {
        std::thread::sleep(Duration::from_secs(60));
    }
}

struct GuardaOrfao {
    dir: PathBuf,
    pid: u32,
    marcador: String,
    dono: Option<std::process::Child>,
    vizinho: Option<std::process::Child>,
}

impl Drop for GuardaOrfao {
    fn drop(&mut self) {
        if let Some(mut dono) = self.dono.take() {
            let _ = dono.kill();
            let _ = dono.wait();
        }
        if let Some(mut vizinho) = self.vizinho.take() {
            let _ = vizinho.kill();
            let _ = vizinho.wait();
        }
        if self.pid > 1 && processo_existe(self.pid) {
            let runtime = self.dir.join("runtime");
            let provado = ler_entrada(&runtime).is_some_and(|e| e.pid == self.pid)
                || ler_info_processo(self.pid).is_some_and(|i| {
                    i.command_line.contains(&self.marcador) && tem_args_mesa(&i.command_line)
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

fn subir_dono_falso(dir: &Path, fake: &Path, sem_tarefa: bool) -> (std::process::Child, u32) {
    let exe = std::env::current_exe().unwrap();
    let (_, modulo) = module_path!().split_once("::").unwrap();
    let nome = format!("{modulo}::ajudante_dono_falso");
    let mut comando = Command::new(exe);
    if sem_tarefa {
        comando.env("SUMMA_TESTE_SEM_TAREFA", "1");
    }
    let mut dono = comando
        .args(["--exact", &nome, "--nocapture"])
        .env("SUMMA_TESTE_ORFAOS_DONO", dir)
        .env("SUMMA_TESTE_ORFAOS_FAKE", fake)
        .env("FAKE_OPENCODE_IGNORE_PARENT_DEATH", "1")
        .env_remove("LEARNING_DESK_RUNTIME")
        .env_remove("MESA_TEST_OWNER_PID")
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit())
        .spawn()
        .unwrap();
    let mut leitor = BufReader::new(dono.stdout.take().unwrap());
    let mut linha = String::new();
    let pid: u32 = loop {
        linha.clear();
        let lido = leitor.read_line(&mut linha).unwrap_or(0);
        if lido == 0 {
            let _ = dono.kill();
            let _ = dono.wait();
            panic!("o pai falso terminou sem anunciar o servidor: {linha:?}");
        }
        if let Some(resto) = linha.trim().strip_prefix("ORFAO_PID ") {
            match resto.parse() {
                Ok(pid) => break pid,
                Err(_) => {
                    let _ = dono.kill();
                    let _ = dono.wait();
                    panic!("pid inválido do pai falso: {linha:?}");
                }
            }
        }
    };
    (dono, pid)
}

fn matar_dono_e_esperar(guarda: &mut GuardaOrfao) {
    if let Some(mut dono) = guarda.dono.take() {
        dono.kill().unwrap();
        let _ = dono.wait();
    }
}

/// No Windows a queda da dona já leva o servidor, sem esperar a próxima abertura.
#[cfg(windows)]
#[test]
fn queda_da_dona_leva_o_servidor_no_windows() {
    let tmp = tempfile::tempdir().unwrap();
    let (dono, pid) = subir_dono_falso(tmp.path(), &script_falso(), false);
    let mut guarda = GuardaOrfao {
        dir: tmp.path().to_path_buf(),
        pid,
        marcador: "fake-opencode.mjs".into(),
        dono: Some(dono),
        vizinho: None,
    };
    assert!(processo_existe(pid), "o servidor está vivo antes da queda");
    matar_dono_e_esperar(&mut guarda);
    assert!(esperar_ate(|| !processo_existe(pid), Duration::from_secs(10)), "o servidor sobreviveu à dona");
}

#[test]
fn partida_seguinte_recolhe_so_o_orfao_do_ledger_e_preserva_o_vizinho() {
    let fake = script_falso();
    let mut cena = None;
    for tentativa in 0..4 {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().to_path_buf();
        let (dono, pid) = subir_dono_falso(&dir, &fake, true);
        let vizinho = Command::new("node")
            .arg(&fake)
            .args(ARGS_SERVE)
            .env("FAKE_OPENCODE_IGNORE_PARENT_DEATH", "1")
            .env_remove("MESA_TEST_OWNER_PID")
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        let vizinho_pid = vizinho.id();
        let guarda = GuardaOrfao {
            dir: dir.clone(),
            pid,
            marcador: "fake-opencode.mjs".into(),
            dono: Some(dono),
            vizinho: Some(vizinho),
        };
        let runtime = dir.join("runtime");
        let entrada = ler_entrada(&runtime).expect("ledger gravado no runtime do teste");
        if !entrada.start_time.is_empty() {
            cena = Some((tmp, dir, runtime, guarda, entrada, pid, vizinho_pid));
            break;
        }
        drop(guarda);
        if tentativa == 3 {
            panic!("a hora de início foi anotada (4 tentativas; CIM/PowerShell não respondeu em 2 s sob carga)");
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    let (_tmp, dir, runtime, mut guarda, entrada, pid, vizinho_pid) =
        cena.expect("cenário montado");
    assert!(runtime.starts_with(&dir), "ledger fica dentro da casca isolada");
    assert_eq!(entrada.pid, pid);
    assert_eq!(entrada.owner_pid, guarda.dono.as_ref().unwrap().id());
    assert!(!entrada.start_time.is_empty(), "a hora de início foi anotada");
    assert!(processo_existe(pid), "o fake está vivo antes da queda");
    assert!(esperar_ate(
        || ler_info_processo(vizinho_pid)
            .is_some_and(|i| i.command_line.contains("fake-opencode.mjs")),
        Duration::from_secs(10),
    ));
    let vizinho_info = ler_info_processo(vizinho_pid).unwrap();
    assert_eq!(
        vizinho_info.command_line, entrada.command_line,
        "o vizinho tem a mesma linha de comando"
    );
    assert_ne!(vizinho_pid, pid);
    assert!(
        esperar_ate(
            || ler_info_processo(pid)
                .is_some_and(|i| esta_anotado_serve(&entrada, &i)),
            Duration::from_secs(10),
        ),
        "a leitura real do SO prova a identidade antes da queda"
    );
    matar_dono_e_esperar(&mut guarda);
    assert!(
        processo_existe(pid),
        "o serve sobrou vivo depois do SIGKILL no dono"
    );
    /* ps/PowerShell podem estourar sob carga: sem prova, a recolha guarda o
       registro para a próxima abertura; o atributo prova que ele é nosso. */
    let dir_txt = dir.to_str().unwrap();
    let mut recolha = recolher_na_partida(dir_txt);
    let limite = Instant::now() + Duration::from_secs(10);
    while recolha.recolhidos.is_empty()
        && Instant::now() < limite
        && !recolha.pulados.is_empty()
        && recolha
            .pulados
            .iter()
            .all(|p| p.motivo.contains("sem prova") || p.motivo.contains("dona"))
    {
        std::thread::sleep(Duration::from_millis(500));
        recolha = recolher_na_partida(dir_txt);
    }
    assert_eq!(
        recolha.recolhidos,
        vec![Recolhido {
            pid,
            pgid: pid,
        }],
        "recolha={recolha:?}"
    );
    assert!(recolha.pulados.is_empty(), "recolha={recolha:?}");
    assert!(
        esperar_ate(
            || !processo_existe(pid) && ler_entrada(&runtime).is_none(),
            Duration::from_secs(12),
        ),
        "a partida seguinte recolhe o órfão e limpa o ledger"
    );
    assert!(
        processo_existe(vizinho_pid),
        "o vizinho fora do ledger continua vivo"
    );
    let log = fs::read_to_string(dir.join("desk.log")).unwrap_or_default();
    let linhas: Vec<Value> = log
        .lines()
        .filter_map(|l| serde_json::from_str(l).ok())
        .collect();
    let opencode: Vec<&Value> = linhas
        .iter()
        .filter(|l| l["area"] == "opencode")
        .collect();
    assert_eq!(
        opencode.len(),
        1,
        "só a linha da recolha no log do opencode: {log}"
    );
    assert_eq!(
        opencode[0]["msg"].as_str(),
        Some(format!("servidor órfão da Mesa recolhido (pid {pid})").as_str())
    );
}

#[cfg(unix)]
#[test]
fn partida_seguinte_escala_para_sigkill_num_servidor_que_ignora_sigterm() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = tmp.path().to_path_buf();
    let fake = dir.join("orfao-ignora-sigterm.cjs");
    let marcador = dir.join("sigterm-recebido");
    let caminho_marcador = serde_json::to_string(marcador.to_string_lossy().as_ref()).unwrap();
    fs::write(
        &fake,
        format!(
            "const fs=require('fs');process.on('SIGTERM',()=>fs.writeFileSync({caminho_marcador},'1'));process.on('SIGINT',()=>{{}});process.stdout.write('server listening on http://127.0.0.1:43210\\n');setInterval(()=>{{}},1<<30);\n"
        ),
    )
    .unwrap();
    let (dono, pid) = subir_dono_falso(&dir, &fake, true);
    let mut guarda = GuardaOrfao {
        dir: dir.clone(),
        pid,
        marcador: "orfao-ignora-sigterm.cjs".into(),
        dono: Some(dono),
        vizinho: None,
    };
    let runtime = dir.join("runtime");
    assert!(ler_entrada(&runtime).is_some());
    assert!(processo_existe(pid));
    matar_dono_e_esperar(&mut guarda);
    assert!(processo_existe(pid), "o serve teimoso sobrou vivo");
    let recolha = recolher_na_partida(dir.to_str().unwrap());
    assert_eq!(recolha.recolhidos.len(), 1);
    assert!(
        esperar_ate(|| marcador.exists(), Duration::from_millis(1500)),
        "o SIGTERM chegou e o teimoso o ignorou"
    );
    assert!(
        processo_existe(pid),
        "SIGTERM sozinho não derruba o teimoso"
    );
    assert!(ler_entrada(&runtime).is_some(), "ledger fica até a escalada");
    assert!(
        esperar_ate(
            || !processo_existe(pid) && ler_entrada(&runtime).is_none(),
            Duration::from_secs(12),
        ),
        "depois da carência o SIGKILL recolhe e limpa o ledger"
    );
}
