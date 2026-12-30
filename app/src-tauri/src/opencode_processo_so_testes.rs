use super::*;
use std::sync::Mutex;

const START: &str = "Wed Nov  4 15:00:00 2026";

#[test]
fn ler_info_tem_prazo_e_usa_ps_ou_powershell_com_os_mesmos_argumentos() {
    let chamadas = Mutex::new(Vec::new());
    let estouro = |prog: &str,
                   args: &[&str],
                   env: &[(&str, &str)],
                   prazo: Duration|
     -> Option<SaidaComando> {
        chamadas.lock().unwrap().push((
            prog.to_string(),
            args.iter().map(|s| s.to_string()).collect::<Vec<_>>(),
            env.iter()
                .map(|(a, b)| (a.to_string(), b.to_string()))
                .collect::<Vec<_>>(),
            prazo,
        ));
        None
    };
    assert!(ler_info_com(4242, false, &estouro).is_none());
    {
        let c = chamadas.lock().unwrap();
        assert_eq!(c[0].0, "ps");
        assert_eq!(
            c[0].1,
            vec!["-p", "4242", "-o", "lstart=", "-o", "command="]
        );
        assert_eq!(
            c[0].2,
            vec![("LC_ALL".to_string(), "C".to_string())]
        );
        assert!(c[0].3 <= Duration::from_millis(3000) && !c[0].3.is_zero());
    }
    chamadas.lock().unwrap().clear();
    assert!(ler_info_com(4242, true, &estouro).is_none());
    {
        let c = chamadas.lock().unwrap();
        assert_eq!(c[0].0, "powershell");
        assert_eq!(&c[0].1[..2], ["-NoProfile", "-Command"]);
        assert!(c[0].1[2].contains("ProcessId=4242"));
        assert_eq!(c[0].1[2], script_powershell(4242));
        assert!(c[0].1[2].contains("OutputEncoding=[Text.UTF8Encoding]"));
        assert_eq!(c[0].3, Duration::from_millis(5000));
    }
}

#[test]
fn interpretadores_de_ps_e_powershell_precisam_dos_campos() {
    let linha =
        "Wed Nov  4 15:00:00 2026 node /x/opencode serve --hostname 127.0.0.1 --port 0\n";
    let lido = interpretar_ps(linha).unwrap();
    assert_eq!(lido.start_time, START);
    assert_eq!(
        lido.command_line,
        format!("node /x/opencode serve --hostname 127.0.0.1 --port 0")
    );
    assert!(interpretar_ps("lixo\n").is_none());
    assert!(interpretar_ps("Wed Nov  4 15:00:00 2026    \n").is_none());
    let json =
        r#"{"commandLine":"  node /x/opencode serve  ","startTime":"116444736000000000"}"#;
    let lido = interpretar_powershell(json).unwrap();
    assert_eq!(lido.command_line, "node /x/opencode serve");
    assert_eq!(lido.start_time, "116444736000000000");
    assert!(interpretar_powershell(r#"{"commandLine":null,"startTime":"123"}"#).is_none());
    assert!(
        interpretar_powershell(r#"{"commandLine":"x","startTime":""}"#).is_none()
    );
}

#[test]
fn taskkill_windows_leva_prazo_e_argumentos() {
    let mut chamada: Option<(String, Vec<String>, Duration)> = None;
    let res = matar_grupo_com(
        &AlvoSinal {
            pid: 4242,
            pgid: 1,
            sinal: Sinal::Term,
        },
        true,
        |prog, args, prazo| {
            chamada = Some((
                prog.to_string(),
                args.iter().map(|s| s.to_string()).collect(),
                prazo,
            ));
        },
    );
    assert!(res.is_ok());
    let (prog, args, prazo) = chamada.unwrap();
    assert_eq!(prog, "taskkill");
    assert_eq!(args, vec!["/PID", "4242", "/T", "/F"]);
    assert_eq!(prazo, Duration::from_millis(3000));
}

/// Prova de campo no Windows: o acento da linha de comando chega inteiro.
#[cfg(windows)]
#[test]
fn linha_de_comando_com_acento_chega_inteira_do_powershell() {
    let mut filho = Command::new("powershell")
        .args(["-NoProfile", "-Command", "Start-Sleep 60 # João Álgebra"])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .expect("processo de prova");
    let lido = (0..4).find_map(|_| ler_info_processo(filho.id()));
    let _ = filho.kill();
    let _ = filho.wait();
    let linha = lido.expect("leitura do processo de prova").command_line;
    assert!(linha.contains("João Álgebra"), "recebido {linha:?}");
}
