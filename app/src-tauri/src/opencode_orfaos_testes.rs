use super::testes_apoio::*;
use super::*;
use std::fs;

#[test]
fn linha_de_comando_aceita_binario_direto_e_script_com_shebang() {
    assert!(eh_serve_mesa(SERVE, BINARY));
    assert!(
        eh_serve_mesa(
            &format!("node {BINARY} serve --hostname 127.0.0.1 --port 0"),
            BINARY
        ),
        "script com shebang"
    );
    assert!(
        eh_serve_mesa(SERVE, ""),
        "sem binário no ledger, o nome opencode serve"
    );
    assert!(!eh_serve_mesa("/usr/bin/python3 servidor.py", BINARY));
    assert!(
        !eh_serve_mesa("/Users/alguem/.opencode/bin/opencode run", BINARY),
        "outro subcomando"
    );
    assert!(
        !eh_serve_mesa("/Users/alguem/.opencode/bin/opencode serve", BINARY),
        "sem os argumentos da Mesa"
    );
    assert!(
        !eh_serve_mesa(
            "/Users/alguem/.opencode/bin/opencode serve --port 5555",
            BINARY
        ),
        "serve do usuário"
    );
    assert!(!eh_serve_mesa("", BINARY));
}

#[test]
fn prova_de_identidade_exige_binario_quando_registro_tem() {
    let comando = format!("node {BINARY} serve --hostname 127.0.0.1 --port 0");
    let info_bom = info(&comando, START);
    let mut e = entrada_base();
    e.binary = BINARY.to_string();
    e.command_line = String::new();
    assert!(esta_anotado_serve(&e, &info_bom), "script com shebang");
    let outro = info(
        "/usr/local/bin/outro-opencode serve --hostname 127.0.0.1 --port 0",
        START,
    );
    assert!(
        !esta_anotado_serve(&e, &outro),
        "mesmo sufixo, outro binário"
    );
    let mut antigo = entrada_base();
    antigo.binary = String::new();
    antigo.command_line = String::new();
    assert!(
        esta_anotado_serve(&antigo, &outro),
        "registro antigo sem binário mantém a regra"
    );
}

#[test]
fn prova_de_identidade_aceita_alvo_do_shim_opencode2() {
    let shim = "/Users/alguem/.opencode/bin/opencode2";
    let comando = format!("node {BINARY} serve --hostname 127.0.0.1 --port 0");
    let info_bom = info(&comando, START);
    let mut e = entrada_base();
    e.binary = shim.to_string();
    e.command_line = comando.clone();
    assert!(
        esta_anotado_serve(&e, &info_bom),
        "o ledger registra a linha real"
    );
    let mut sem_linha = entrada_base();
    sem_linha.binary = shim.to_string();
    sem_linha.command_line = String::new();
    assert!(
        esta_anotado_serve(&sem_linha, &info_bom),
        "o shim executa o opencode irmão"
    );
    let mut outra_hora = sem_linha.clone();
    outra_hora.start_time = "Thu Nov  5 09:00:00 2026".to_string();
    assert!(
        !esta_anotado_serve(&outra_hora, &info_bom),
        "hora diferente não é o mesmo processo"
    );
    let outro = info(
        "/usr/local/bin/outro-opencode serve --hostname 127.0.0.1 --port 0",
        START,
    );
    assert!(
        !esta_anotado_serve(&sem_linha, &outro),
        "outro binário com o mesmo sufixo não é o alvo"
    );
}

#[test]
fn binario_do_serve_devolve_o_alvo_executado_e_cobre_extensoes_windows() {
    assert_eq!(
        binario_do_serve(
            &format!("node {BINARY} serve --hostname 127.0.0.1 --port 0"),
            ""
        ),
        BINARY
    );
    assert_eq!(binario_do_serve(SERVE, "/atalho/opencode2"), BINARY);
    assert_eq!(
        binario_do_serve("node outro.js", "/atalho/opencode2"),
        "/atalho/opencode2"
    );
    for ext in [".exe", ".cmd", ".bat"] {
        let bin = format!("C:\\tools\\opencode{ext}");
        assert!(
            eh_serve_mesa(
                "C:\\tools\\opencode serve --hostname 127.0.0.1 --port 0",
                &bin
            ),
            "{ext}"
        );
    }
}

#[test]
fn ledger_nao_guarda_senha_e_mesmo_json_e_entendido_nos_dois_sentidos() {
    let dir = runtime("formato");
    gravar_entrada(&dir, &entrada_base()).unwrap();
    let bruto = fs::read_to_string(caminho_ledger(&dir)).unwrap();
    let valor: Value = serde_json::from_str(&bruto).unwrap();
    let mut chaves: Vec<&String> = valor.as_object().unwrap().keys().collect();
    chaves.sort();
    assert_eq!(
        chaves,
        [
            "binary",
            "commandLine",
            "ownerPid",
            "ownerStartTime",
            "pgid",
            "pid",
            "startTime",
            "stopping"
        ]
    );
    assert!(!bruto.contains("password") && !bruto.contains("senha"));
    let manual = r#"{"pid":"4242","pgid":1,"binary":"/x/opencode2","commandLine":"node /x/opencode serve --hostname 127.0.0.1 --port 0","startTime":"Wed Nov  4 15:00:00 2026","ownerPid":7000,"ownerStartTime":"Wed Nov  4 14:59:00 2026","stopping":true}"#;
    fs::write(caminho_ledger(&dir), manual).unwrap();
    let lido = ler_entrada(&dir).unwrap();
    assert_eq!(lido.pid, 4242);
    assert_eq!(lido.pgid, 4242, "pgid estragado cai no grupo do pid conferido");
    assert!(lido.stopping);
    let mundo = MundoFalso::novo(
        Some(info(
            "node /x/opencode serve --hostname 127.0.0.1 --port 0",
            START,
        )),
        None,
        true,
    );
    let res = recolher_orfas(&dir, mundo.clone(), 0);
    assert_eq!(
        mundo.sinais(),
        vec![AlvoSinal {
            pid: 4242,
            pgid: 4242,
            sinal: Sinal::Term,
        }]
    );
    assert_eq!(res.killed_len(), 1);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn pid_menor_igual_1_e_recusado_na_leitura_gravacao_e_existencia() {
    let dir = runtime("pid-1");
    fs::create_dir_all(&dir).unwrap();
    fs::write(caminho_ledger(&dir), r#"{"pid":1,"pgid":1}"#).unwrap();
    assert!(ler_entrada(&dir).is_none());
    let mut zero = entrada_base();
    zero.pid = 0;
    let mut um = entrada_base();
    um.pid = 1;
    assert!(gravar_entrada(&dir, &zero).unwrap_err().contains("pid 0"));
    assert!(gravar_entrada(&dir, &um).unwrap_err().contains("pid 1"));
    assert!(!processo_existe(0));
    assert!(!processo_existe(1));
    let mut chamou = false;
    let _ = matar_grupo_com(
        &AlvoSinal {
            pid: 1,
            pgid: 1,
            sinal: Sinal::Kill,
        },
        true,
        |_, _, _| chamou = true,
    );
    assert!(!chamou, "init/grupo 1 ficam fora");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn entrada_do_filho_tenta_duas_vezes_e_usa_relogio_no_dono_sem_ps() {
    let pai = std::process::id();
    let leitura = LeituraFalsa::nova();
    leitura.programar(
        CHILD_PID,
        vec![
            None,
            Some(info(
                &format!("node {BINARY} serve --hostname 127.0.0.1 --port 0"),
                START,
            )),
        ],
    );
    leitura.programar(pai, vec![Some(info("app", OWNER_START))]);
    let e = entrada_do_filho(
        CHILD_PID,
        "/atalho/opencode2",
        &|p| leitura.ler(p),
        &Relogio::default(),
    );
    assert_eq!(e.pid, CHILD_PID);
    assert_eq!(e.pgid, CHILD_PID);
    assert_eq!(e.start_time, START, "a segunda leitura preenche a prova");
    assert_eq!(
        e.command_line,
        format!("node {BINARY} serve --hostname 127.0.0.1 --port 0")
    );
    assert_eq!(e.binary, BINARY);
    assert_eq!(e.owner_pid, pai);
    assert_eq!(e.owner_start_time, OWNER_START);
    assert!(!e.stopping);
    let leitura2 = LeituraFalsa::nova();
    leitura2.programar(CHILD_PID, vec![Some(info(SERVE, START))]);
    leitura2.programar(pai, vec![None]);
    let rel = Relogio {
        boot_start_ms: Some(0.0),
        plataforma: Some(Plataforma::Windows),
        ..Relogio::default()
    };
    let e2 = entrada_do_filho(CHILD_PID, BINARY, &|p| leitura2.ler(p), &rel);
    assert_eq!(
        e2.owner_start_time, "116444736000000000",
        "fallback tira a hora da âncora de boot"
    );
}
