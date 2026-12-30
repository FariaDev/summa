use super::testes_apoio::*;
use super::*;
use std::fs;

#[test]
fn servidor_do_ledger_e_encerrado_com_sigterm_e_o_registro_some() {
    let dir = runtime("sigterm");
    let mundo = MundoFalso::novo(Some(info(SERVE, START)), None, true);
    gravar_entrada(&dir, &entrada_base()).unwrap();
    let res = recolher_orfas(&dir, mundo.clone(), 0);
    assert_eq!(
        res.recolhidos,
        vec![Recolhido {
            pid: CHILD_PID,
            pgid: CHILD_PID,
        }]
    );
    assert_eq!(
        mundo.sinais(),
        vec![AlvoSinal {
            pid: CHILD_PID,
            pgid: CHILD_PID,
            sinal: Sinal::Term,
        }]
    );
    mundo.disparar();
    assert!(
        ler_entrada(&dir).is_none(),
        "o registro é apagado depois da recolha"
    );
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn sigterm_nao_bastou_escala_para_sigkill_depois_da_carencia() {
    let dir = runtime("escala");
    let mundo = MundoFalso::novo(Some(info(SERVE, START)), None, false);
    gravar_entrada(&dir, &entrada_base()).unwrap();
    let res = recolher_orfas(&dir, mundo.clone(), 0);
    assert_eq!(res.recolhidos.len(), 1);
    assert_eq!(mundo.sinais().len(), 1, "SIGTERM sai antes da carência");
    mundo.disparar();
    let sinais: Vec<_> = mundo.sinais().into_iter().map(|a| a.sinal).collect();
    assert_eq!(sinais, vec![Sinal::Term, Sinal::Kill]);
    assert!(ler_entrada(&dir).is_none());
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn escalada_atrasada_nao_apaga_ledger_de_servidor_novo() {
    let dir = runtime("escala-nova");
    let mundo = MundoFalso::novo(Some(info(SERVE, START)), None, false);
    gravar_entrada(&dir, &entrada_base()).unwrap();
    let _ = recolher_orfas(&dir, mundo.clone(), 0);
    let nova = Entrada {
        pid: 5151,
        pgid: 5151,
        start_time: "Wed Nov  4 16:00:00 2026".to_string(),
        ..entrada_base()
    };
    gravar_entrada(&dir, &nova).unwrap();
    mundo.disparar();
    assert_eq!(
        ler_entrada(&dir).unwrap().pid,
        5151,
        "o registro do servidor novo fica"
    );
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn linha_que_nao_e_serve_da_mesa_nao_e_tocada() {
    let dir = runtime("nao-serve");
    let mundo = MundoFalso::novo(
        Some(info("/usr/bin/python3 meu-servidor.py", START)),
        None,
        true,
    );
    gravar_entrada(&dir, &entrada_base()).unwrap();
    let res = recolher_orfas(&dir, mundo.clone(), 0);
    assert!(mundo.sinais().is_empty());
    assert_eq!(
        res.skipped_reason(),
        Some("a linha de comando ou a hora de início não é o serve da Mesa")
    );
    assert!(ler_entrada(&dir).is_none());
    let dir2 = runtime("nao-serve-2");
    let mundo2 = MundoFalso::novo(Some(info(USER_SERVE, START)), None, true);
    gravar_entrada(&dir2, &entrada_base()).unwrap();
    let _ = recolher_orfas(&dir2, mundo2.clone(), 0);
    assert!(
        mundo2.sinais().is_empty(),
        "serve do usuário continua vivo"
    );
    assert!(ler_entrada(&dir2).is_none());
    let _ = fs::remove_dir_all(&dir);
    let _ = fs::remove_dir_all(&dir2);
}

#[test]
fn pid_reutilizado_com_mesma_linha_e_hora_diferente_nao_basta() {
    let dir = runtime("pid-reutilizado");
    let mundo = MundoFalso::novo(
        Some(info(SERVE, "Thu Nov  5 09:00:00 2026")),
        None,
        true,
    );
    gravar_entrada(&dir, &entrada_base()).unwrap();
    let res = recolher_orfas(&dir, mundo.clone(), 0);
    assert!(mundo.sinais().is_empty());
    assert!(res.skipped_reason().unwrap().contains("hora de início"));
    assert!(ler_entrada(&dir).is_none());
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn mesa_irma_viva_nao_e_tocada_e_o_ledger_fica() {
    let dir = runtime("dona-viva");
    let mundo = MundoFalso::novo(
        Some(info(SERVE, START)),
        Some(info("electron .", OWNER_START)),
        true,
    );
    gravar_entrada(&dir, &entrada_base()).unwrap();
    let res = recolher_orfas(&dir, mundo.clone(), 0);
    assert!(mundo.sinais().is_empty());
    assert!(res
        .skipped_reason()
        .unwrap()
        .contains("dona do servidor ainda está viva"));
    assert!(ler_entrada(&dir).is_some());
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn marcando_encerrando_so_vale_para_o_mesmo_pid_e_hora_e_recolhe_com_dono_morto() {
    let dir = runtime("encerrando");
    gravar_entrada(&dir, &entrada_base()).unwrap();
    let chave = Chave {
        pid: CHILD_PID,
        start_time: START.to_string(),
    };
    assert!(marcar_parando(&dir, &chave));
    assert!(ler_entrada(&dir).unwrap().stopping);
    let nova = Entrada {
        pid: 5151,
        pgid: 5151,
        start_time: "Wed Nov  4 16:00:00 2026".to_string(),
        ..entrada_base()
    };
    gravar_entrada(&dir, &nova).unwrap();
    assert!(
        !marcar_parando(&dir, &chave),
        "registro de outra Mesa não é tocado"
    );
    assert_eq!(ler_entrada(&dir).unwrap().pid, 5151);
    assert!(!ler_entrada(&dir).unwrap().stopping);
    gravar_entrada(
        &dir,
        &Entrada {
            stopping: true,
            ..entrada_base()
        },
    )
    .unwrap();
    let mundo = MundoFalso::novo(Some(info(SERVE, START)), None, true);
    let res = recolher_orfas(&dir, mundo.clone(), 0);
    assert_eq!(
        res.recolhidos.len(),
        1,
        "encerrando com dono morto é recolhido"
    );
    mundo.disparar();
    assert!(ler_entrada(&dir).is_none());
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn encerrando_com_dono_vivo_e_nao_tocado() {
    let dir = runtime("encerrando-vivo");
    gravar_entrada(
        &dir,
        &Entrada {
            stopping: true,
            ..entrada_base()
        },
    )
    .unwrap();
    let mundo = MundoFalso::novo(
        Some(info(SERVE, START)),
        Some(info("electron .", OWNER_START)),
        true,
    );
    let res = recolher_orfas(&dir, mundo.clone(), 0);
    assert!(mundo.sinais().is_empty());
    assert!(res
        .skipped_reason()
        .unwrap()
        .contains("dona do servidor ainda está viva"));
    assert!(ler_entrada(&dir).unwrap().stopping);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn dono_com_pid_reutilizado_por_outro_programa_nao_conta_como_vivo() {
    let dir = runtime("dono-reutilizado");
    gravar_entrada(&dir, &entrada_base()).unwrap();
    let mundo = MundoFalso::novo(
        Some(info(SERVE, START)),
        Some(info("outro programa", "Thu Nov  5 08:00:00 2026")),
        true,
    );
    let res = recolher_orfas(&dir, mundo.clone(), 0);
    assert_eq!(res.killed_len(), 1);
    assert_eq!(mundo.sinais()[0].sinal, Sinal::Term);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn registro_sem_hora_ou_ps_estourado_nao_mata_e_mantem_registro() {
    let dir = runtime("sem-prova");
    gravar_entrada(
        &dir,
        &Entrada {
            command_line: String::new(),
            start_time: String::new(),
            ..entrada_base()
        },
    )
    .unwrap();
    let mundo = MundoFalso::novo(Some(info(SERVE, START)), None, true);
    let res = recolher_orfas(&dir, mundo.clone(), 0);
    assert!(mundo.sinais().is_empty());
    assert!(res.skipped_reason().unwrap().contains("sem hora de início"));
    assert!(ler_entrada(&dir).is_some());
    let dir2 = runtime("ps-estourado");
    gravar_entrada(&dir2, &entrada_base()).unwrap();
    let mundo2 = MundoFalso::novo(None, None, true);
    let res2 = recolher_orfas(&dir2, mundo2.clone(), 0);
    assert!(mundo2.sinais().is_empty());
    assert!(res2.skipped_reason().unwrap().contains("sem prova"));
    assert!(ler_entrada(&dir2).is_some());
    let _ = fs::remove_dir_all(&dir);
    let _ = fs::remove_dir_all(&dir2);
}

#[test]
fn pid_inexistente_limpa_ledger_e_ledger_corrompido_ou_ausente_nao_le_processo() {
    let dir = runtime("inexistente");
    let mundo = MundoFalso::novo(None, None, true);
    mundo.definir_filho(None, false);
    gravar_entrada(&dir, &entrada_base()).unwrap();
    let res = recolher_orfas(&dir, mundo.clone(), 0);
    assert!(mundo.sinais().is_empty());
    assert_eq!(res.skipped_reason(), Some("processo não existe mais"));
    assert!(ler_entrada(&dir).is_none());
    fs::create_dir_all(&dir).unwrap();
    fs::write(caminho_ledger(&dir), "{\"pid\": 4242, \"startTime\":").unwrap();
    let mundo2 = MundoFalso::novo(Some(info(SERVE, START)), None, true);
    let res2 = recolher_orfas(&dir, mundo2.clone(), 0);
    assert_eq!(res2, Recolha::default());
    assert!(mundo2.leituras().is_empty());
    let dir2 = runtime("ausente");
    let mundo3 = MundoFalso::novo(Some(info(SERVE, START)), None, true);
    assert_eq!(recolher_orfas(&dir2, mundo3.clone(), 0), Recolha::default());
    assert!(
        mundo3.leituras().is_empty(),
        "sem registro, nem se procura processo"
    );
    let _ = fs::remove_dir_all(&dir);
    let _ = fs::remove_dir_all(&dir2);
}

#[test]
fn log_de_recolha_usa_so_as_frases_da_153_e_falha_nao_lanca() {
    let mut linhas = Vec::new();
    let res = logar_recolha(
        || {
            Ok(Recolha {
                recolhidos: vec![Recolhido {
                    pid: 11,
                    pgid: 11,
                }],
                pulados: vec![Pulado {
                    pid: 12,
                    motivo: "processo não existe mais".into(),
                }],
                entrada: None,
            })
        },
        &mut |linha| linhas.push(linha.to_string()),
    );
    assert_eq!(res.recolhidos.len(), 1);
    assert_eq!(
        linhas,
        vec![
            "servidor órfão da Mesa recolhido (pid 11)".to_string(),
            "registro velho não recolhido (pid 12: processo não existe mais)".to_string(),
        ]
    );
    let mut linhas = Vec::new();
    let falha = logar_recolha(
        || Err("falha falsa".to_string()),
        &mut |linha| linhas.push(linha.to_string()),
    );
    assert_eq!(falha, Recolha::default());
    assert_eq!(
        linhas,
        vec!["recolha de órfãos falhou: falha falsa".to_string()]
    );
}

#[test]
fn recolher_e_logar_com_fake_loga_as_frases_exatas() {
    let dir = runtime("log");
    gravar_entrada(&dir, &entrada_base()).unwrap();
    let mundo = MundoFalso::novo(
        Some(info(SERVE, START)),
        Some(info("electron .", OWNER_START)),
        true,
    );
    let mut linhas = Vec::new();
    let res = recolher_e_logar(&dir, mundo.clone(), 0, &mut |l| {
        linhas.push(l.to_string())
    });
    assert_eq!(res.skipped_len(), 1);
    assert_eq!(
        linhas,
        vec![format!(
            "registro velho não recolhido (pid {CHILD_PID}: a Mesa dona do servidor ainda está viva)"
        )]
    );
    let _ = fs::remove_dir_all(&dir);
}
