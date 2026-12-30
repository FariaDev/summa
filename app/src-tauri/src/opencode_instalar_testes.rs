//! O instalador contra um registro npm local: o pacote é um script inventado
//! que responde `--version`.
use super::*;
use std::io::{BufRead, Read};
use std::sync::{Arc, Mutex};

fn pacote(versao: &str) -> Vec<u8> {
    let corpo = format!("#!/bin/sh\necho {versao}\n");
    let mut tar = tar::Builder::new(flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::fast()));
    for (nome, dados) in [("package/package.json", "{}"), ("package/bin/opencode", corpo.as_str())] {
        let mut cabecalho = tar::Header::new_gnu();
        cabecalho.set_size(dados.len() as u64);
        cabecalho.set_mode(0o644);
        cabecalho.set_cksum();
        tar.append_data(&mut cabecalho, nome, dados.as_bytes()).unwrap();
    }
    tar.into_inner().unwrap().finish().unwrap()
}

/// Um registro que só conhece `linux-x64` 2.4.6. `hash` é o publicado.
fn registro(tgz: Vec<u8>, hash: Vec<u8>) -> String {
    let escuta = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", escuta.local_addr().unwrap());
    let meta = serde_json::json!({"dist": {
        "integrity": format!("sha512-{}", STANDARD.encode(hash)), "tarball": format!("{base}/p.tgz"),
    }}).to_string().into_bytes();
    std::thread::spawn(move || for conexao in escuta.incoming() {
        let mut conexao = conexao.unwrap();
        let mut linhas = BufReader::new(conexao.try_clone().unwrap()).lines();
        let pedido = linhas.next().unwrap().unwrap();
        while linhas.next().is_some_and(|l| !l.unwrap().is_empty()) {}
        let (status, corpo) = if pedido.contains("/@opencode%2fcli-linux-x64/2.4.6 ") { ("200 OK", &meta[..]) }
            else if pedido.contains("/p.tgz ") { ("200 OK", &tgz[..]) } else { ("404 Not Found", &b"{}"[..]) };
        write!(conexao, "HTTP/1.1 {status}\r\ncontent-length: {}\r\nconnection: close\r\n\r\n", corpo.len()).unwrap();
        conexao.write_all(corpo).unwrap();
        let _ = conexao.shutdown(std::net::Shutdown::Write);
        let _ = conexao.read(&mut [0; 1]);
    });
    base
}

type Fases = Arc<Mutex<Vec<(String, i64)>>>;

fn rodar(base: &str, alvo: &str, runtime: &Path) -> (Result<PathBuf, Falha>, Vec<(String, i64)>) {
    let fases = Fases::default();
    let guarda = fases.clone();
    let avisar = move |fase: &str, percent: i64| guarda.lock().unwrap().push((fase.to_string(), percent));
    let desfecho = tauri::async_runtime::block_on(instalar(base, alvo, "2.4.6", runtime, &avisar));
    let fases = fases.lock().unwrap().clone();
    (desfecho, fases)
}

fn arquivos(runtime: &Path) -> Vec<String> {
    let pasta = runtime.join("opencode/2.4.6/bin");
    std::fs::read_dir(pasta).map(|itens| itens.map(|i| i.unwrap().file_name().into_string().unwrap()).collect()).unwrap_or_default()
}

#[test]
fn instala_onde_a_deteccao_procura_e_sem_sobras() {
    let dir = tempfile::tempdir().unwrap();
    let tgz = pacote("2.4.6");
    let base = registro(tgz.clone(), Sha512::digest(&tgz).to_vec());
    let (binario, fases) = rodar(&base, "linux-x64", dir.path());
    let binario = binario.unwrap();
    assert_eq!(binario, dir.path().join("opencode/2.4.6/bin/opencode"));
    assert_eq!(crate::opencode_processo::versao_do(&binario, Duration::from_secs(5)).as_deref(), Some("2.4.6"));
    assert_eq!(arquivos(dir.path()), ["opencode"]);
    assert_eq!(fases.first().unwrap().0, "prepare");
    assert_eq!(fases.last().unwrap(), &("done".to_string(), 100));
    /* De novo, por cima do que já está lá. */
    assert!(rodar(&base, "linux-x64", dir.path()).0.is_ok());
}

#[test]
fn pacote_trocado_ou_versao_errada_nao_tomam_o_lugar_do_que_funciona() {
    let dir = tempfile::tempdir().unwrap();
    let bom = pacote("2.4.6");
    rodar(&registro(bom.clone(), Sha512::digest(&bom).to_vec()), "linux-x64", dir.path()).0.unwrap();
    let antes = std::fs::read(dir.path().join("opencode/2.4.6/bin/opencode")).unwrap();
    let outro = pacote("9.9.9");
    for (hash, codigo) in [(vec![7; 64], "integrity"), (Sha512::digest(&outro).to_vec(), "version")] {
        let erro = rodar(&registro(outro.clone(), hash), "linux-x64", dir.path()).0.unwrap_err();
        assert_eq!(erro.codigo, codigo, "{}", erro.causa);
        assert_eq!(std::fs::read(dir.path().join("opencode/2.4.6/bin/opencode")).unwrap(), antes);
        assert_eq!(arquivos(dir.path()), ["opencode"]);
    }
}

#[test]
fn sem_rede_sem_versao_e_sem_permissao_dizem_o_que_houve() {
    let dir = tempfile::tempdir().unwrap();
    assert_eq!(rodar("http://127.0.0.1:1", "linux-x64", dir.path()).0.unwrap_err().codigo, "network");
    let tgz = pacote("2.4.6");
    let base = registro(tgz.clone(), Sha512::digest(&tgz).to_vec());
    assert_eq!(rodar(&base, "linux-riscv64", dir.path()).0.unwrap_err().chave, "versionMissing");
    std::fs::write(dir.path().join("arquivo"), "").unwrap();
    assert_eq!(rodar(&base, "linux-x64", &dir.path().join("arquivo")).0.unwrap_err().chave, "place");
}

/// O caminho real, no registro de verdade: `cargo test -- --ignored registro_npm`.
#[test]
#[ignore = "baixa ~80 MB do registro npm"]
fn registro_npm_de_verdade() {
    let dir = tempfile::tempdir().unwrap();
    let avisar = |fase: &str, percent: i64| if percent % 25 == 0 { eprintln!("{fase} {percent}") };
    let versao = crate::opencode_processo::versao_testada();
    let binario = tauri::async_runtime::block_on(instalar(REGISTRO, &alvo().unwrap(), &versao, dir.path(), &avisar)).unwrap();
    assert!(binario.is_file());
}
