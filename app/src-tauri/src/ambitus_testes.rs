//! Testes do ouvinte Ambitus com produtor sintético por TCP cru: o
//! produtor fala HTTP de verdade na porta efêmera; o "WebView" é um canal
//! que recebe os eventos entregues e responde por `responder_pendente`,
//! o mesmo caminho do comando `casca_ambitus_responder`. Nenhum dado real.

use super::*;
use std::io::{Read, Write};
use std::net::TcpStream;
use std::sync::mpsc::{channel, Receiver};
use std::time::{Duration, Instant};

/// O mundo fake do ouvinte: miolo, canais de evento/abort e pasta temporária.
struct MundoFakeAmbitus {
    interno: Arc<InternoAmbitus>,
    eventos: Receiver<PedidoEventoAmbitus>,
    aborts: Receiver<String>,
    dir: PathBuf,
    porta: u16,
}

/// Sobe um ouvinte fake e já marca o pronto (o shim fake já escuta).
fn subir_mundo_fake(nome: &str) -> MundoFakeAmbitus {
    let dir = std::env::temp_dir().join(format!(
        "summa-ambitus-{nome}-{}-{}",
        std::process::id(),
        hex_de(&aleatorios(4).unwrap_or_default())
    ));
    let interno = Arc::new(InternoAmbitus {
        pendentes: Mutex::new(HashMap::new()),
        pronto: Mutex::new(false),
        condicao_pronto: Condvar::new(),
        identidade: Mutex::new(IdentidadeAmbitus {
            token: String::new(),
            porta: 0,
            arquivo: PathBuf::new(),
        }),
    });
    let (tx_evento, rx_evento) = channel::<PedidoEventoAmbitus>();
    let (tx_abort, rx_abort) = channel::<String>();
    let emissor: EmissorAmbitus = Arc::new(move |pedido| {
        let _ = tx_evento.send(pedido);
    });
    let emissor_abort: EmissorAbortAmbitus = Arc::new(move |id| {
        let _ = tx_abort.send(id.to_string());
    });
    let porta = iniciar_com_emissores(interno.clone(), &dir, emissor, emissor_abort, None)
        .expect("ouvinte fake sobe");
    marcar_pronto(&interno);
    MundoFakeAmbitus {
        interno,
        eventos: rx_evento,
        aborts: rx_abort,
        dir,
        porta,
    }
}

impl MundoFakeAmbitus {
    /// O próximo pedido entregue ao shim fake.
    fn proximo_evento(&self) -> PedidoEventoAmbitus {
        self.eventos
            .recv_timeout(Duration::from_secs(5))
            .expect("o ouvinte entrega o pedido ao shim fake")
    }

    /// O token que o ouvinte sorteou (o do arquivo, como o cliente vê).
    fn token(&self) -> String {
        identidade_corrente(&self.interno).0
    }

    fn limpar(self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

/// Decodificador base64 padrão só da prova (confere o corpo entregue).
fn decodificar_base64_padrao(texto: &str) -> Vec<u8> {
    let mut tabela = [255u8; 256];
    for (i, b) in b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
        .iter()
        .enumerate()
    {
        tabela[*b as usize] = i as u8;
    }
    let mut saida = Vec::new();
    let mut acumulador: u32 = 0;
    let mut bits = 0u32;
    for byte in texto.bytes().filter(|b| *b != b'=') {
        acumulador = (acumulador << 6) | tabela[byte as usize] as u32;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            saida.push((acumulador >> bits) as u8);
        }
    }
    saida
}

/// Fala HTTP cru com o ouvinte e lê a resposta até o fechamento.
fn pedir(porta: u16, pedido: &[u8]) -> (u16, String, Duration) {
    let inicio = Instant::now();
    let mut fluxo = TcpStream::connect(("127.0.0.1", porta)).expect("conecta no ouvinte");
    fluxo
        .set_read_timeout(Some(Duration::from_secs(10)))
        .expect("timeout de leitura");
    fluxo.write_all(pedido).expect("escreve o pedido");
    let mut bruto = Vec::new();
    fluxo.read_to_end(&mut bruto).expect("lê a resposta");
    let texto = String::from_utf8_lossy(&bruto).to_string();
    let status: u16 = texto
        .split_whitespace()
        .nth(1)
        .and_then(|s| s.parse().ok())
        .expect("status na primeira linha");
    (status, texto, inicio.elapsed())
}

/// Monta um pedido HTTP com Host/token/content-type como o cliente externo.
fn pedido_http(porta: u16, metodo: &str, caminho: &str, token: &str, content_type: &str, corpo: &[u8]) -> Vec<u8> {
    let mut pedido = format!(
        "{metodo} {caminho} HTTP/1.1\r\nhost: 127.0.0.1:{porta}\r\nx-summa-token: {token}\r\ncontent-type: {content_type}\r\ncontent-length: {}\r\n\r\n",
        corpo.len()
    )
    .into_bytes();
    pedido.extend_from_slice(corpo);
    pedido
}

#[test]
fn concessao_xopp_da_ponte_exige_rota_auth_e_json_validos() {
    let mundo = subir_mundo_fake("concessao-xopp");
    let concessoes = crate::concessoes::EstadoConcessoes::novo();
    let caderno = mundo.dir.join("pagina.xopp");
    std::fs::write(&caderno, b"xopp").unwrap();
    let caminho = caderno.to_string_lossy().into_owned();
    let real = crate::caminho::canonico(&caderno).unwrap();
    let token = mundo.token();
    let porta = mundo.porta;
    let montar = |rota: &str, corpo: Vec<u8>, token_pedido: &str| PedidoHttpAmbitus {
        metodo: "POST".into(),
        caminho: rota.into(),
        host: format!("127.0.0.1:{porta}"),
        token: token_pedido.into(),
        content_type: "application/json".into(),
        corpo,
    };

    let corpo_valido = serde_json::json!({"caminho": caminho, "pagina": 1}).to_string().into_bytes();
    conceder_xopp_de_pedido_ambitus(&montar("/mandar-pagina", corpo_valido.clone(), "token-errado"), &mundo.interno, &concessoes);
    assert!(!concessoes.autorizado_xopp(&real), "token errado não concede");
    conceder_xopp_de_pedido_ambitus(&montar("/ler-tinta", corpo_valido.clone(), &token), &mundo.interno, &concessoes);
    assert!(!concessoes.autorizado_xopp(&real), "rota errada não concede");
    let mut tipo_errado = montar("/mandar-pagina", corpo_valido.clone(), &token);
    tipo_errado.content_type = "application/jsonevil".into();
    conceder_xopp_de_pedido_ambitus(&tipo_errado, &mundo.interno, &concessoes);
    assert!(!concessoes.autorizado_xopp(&real), "content-type fora da forma fiel não concede");
    conceder_xopp_de_pedido_ambitus(&montar("/mandar-pagina", corpo_valido, &token), &mundo.interno, &concessoes);
    assert!(concessoes.autorizado_xopp(&real), "/mandar-pagina autenticado concede");

    let decimal = mundo.dir.join("decimal.xopp");
    std::fs::write(&decimal, b"xopp").unwrap();
    let corpo_decimal = serde_json::json!({"caminho": decimal.to_string_lossy(), "pagina": 1.0}).to_string().into_bytes();
    conceder_xopp_de_pedido_ambitus(&montar("/mandar-pagina", corpo_decimal, &token), &mundo.interno, &concessoes);
    assert!(concessoes.autorizado_xopp(&crate::caminho::canonico(&decimal).unwrap()), "página inteira em forma decimal segue o Number.isInteger fiel");

    let outro = mundo.dir.join("resposta.xopp");
    std::fs::write(&outro, b"xopp").unwrap();
    let real_outro = crate::caminho::canonico(&outro).unwrap();
    let corpo_sem_png = serde_json::json!({
        "pedido": "abc12345", "caminho": outro.to_string_lossy(), "pagina": 1
    })
    .to_string()
    .into_bytes();
    conceder_xopp_de_pedido_ambitus(&montar("/pagina-atual", corpo_sem_png, &token), &mundo.interno, &concessoes);
    assert!(!concessoes.autorizado_xopp(&real_outro), "resposta sem PNG válido não concede");

    let corpo_com_png = serde_json::json!({
        "pedido": "abc12345", "caminho": outro.to_string_lossy(), "pagina": 1,
        "png": "iVBORw0KGgo="
    })
    .to_string()
    .into_bytes();
    conceder_xopp_de_pedido_ambitus(&montar("/pagina-atual", corpo_com_png, &token), &mundo.interno, &concessoes);
    assert!(concessoes.autorizado_xopp(&real_outro), "/pagina-atual completo concede");
    mundo.limpar();
}

#[test]
fn hex_aleatorio_tem_32_digitos_minusculos_e_muda_a_cada_chamada() {
    let gerar = || hex_de(&aleatorios(16).expect("bytes aleatórios do sistema operacional"));
    let primeiro = gerar();
    let segundo = gerar();
    for id in [&primeiro, &segundo] {
        assert_eq!(id.len(), 32);
        assert!(id.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')));
    }
    assert_ne!(primeiro, segundo);
}

#[test]
fn arquivo_da_ponte_tem_identidade_e_modo_0600() {
    let mundo = subir_mundo_fake("arquivo");
    let arquivo = mundo.dir.join("runtime").join(NOME_ARQUIVO_PONTE);
    let texto = std::fs::read_to_string(&arquivo).expect("arquivo da ponte existe");
    let valor: Value = serde_json::from_str(&texto).expect("JSON da ponte");
    assert_eq!(valor.get("version").and_then(Value::as_u64), Some(1));
    assert_eq!(
        valor.get("port").and_then(Value::as_u64),
        Some(mundo.porta as u64)
    );
    let token = valor
        .get("token")
        .and_then(Value::as_str)
        .expect("token no arquivo");
    assert_eq!(token.len(), 43, "32 bytes em base64url sem padding: {token}");
    assert_eq!(
        valor.get("pid").and_then(Value::as_u64),
        Some(std::process::id() as u64)
    );
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let modo = std::fs::metadata(&arquivo)
            .expect("metadados da ponte")
            .permissions()
            .mode()
            & 0o777;
        assert_eq!(modo, 0o600);
    }
    assert_eq!(identidade_corrente(&mundo.interno), (token.to_string(), mundo.porta));
    mundo.limpar();
}

#[test]
fn produtor_sintetico_poll_mandar_e_atual_de_ponta_a_ponta() {
    let mundo = subir_mundo_fake("produtor");
    let token = mundo.token();

    // Poll segurado: a resposta só sai quando o shim fake responde.
    let (tx_poll, rx_poll) = channel();
    let porta_poll = mundo.porta;
    let token_poll = token.clone();
    std::thread::spawn(move || {
        let pedido = pedido_http(porta_poll, "GET", "/pedido-pagina", &token_poll, "", b"");
        tx_poll.send(pedir(porta_poll, &pedido)).expect("devolve o poll");
    });
    let evento_poll = mundo.proximo_evento();
    assert_eq!(evento_poll.metodo, "GET");
    assert_eq!(evento_poll.caminho, "/pedido-pagina");
    assert_eq!(evento_poll.token, token);
    std::thread::sleep(Duration::from_millis(150));
    assert!(responder_pendente(
        &mundo.interno,
        &evento_poll.id,
        RespostaAmbitus {
            status: 200,
            corpo_json: Some(serde_json::json!({"pedido": "abc123"})),
        }
    ));
    let (status_poll, corpo_poll, demora) = rx_poll
        .recv_timeout(Duration::from_secs(5))
        .expect("poll responde");
    assert_eq!(status_poll, 200);
    assert!(corpo_poll.contains("abc123"), "corpo do poll: {corpo_poll}");
    assert!(demora >= Duration::from_millis(150), "poll ficou segurado: {demora:?}");

    // /mandar-pagina: corpo e cabeçalhos chegam intactos ao shim.
    let corpo_mandar = br#"{"caminho":"/tmp/x.xopp","pagina":2}"#;
    let (tx_mandar, rx_mandar) = channel();
    let porta_mandar = mundo.porta;
    let token_mandar = token.clone();
    std::thread::spawn(move || {
        let pedido = pedido_http(
            porta_mandar,
            "POST",
            "/mandar-pagina",
            &token_mandar,
            "application/json",
            corpo_mandar,
        );
        tx_mandar.send(pedir(porta_mandar, &pedido)).expect("devolve o mandar");
    });
    let evento_mandar = mundo.proximo_evento();
    assert_eq!(evento_mandar.metodo, "POST");
    assert_eq!(evento_mandar.caminho, "/mandar-pagina");
    assert_eq!(evento_mandar.content_type, "application/json");
    assert_eq!(
        decodificar_base64_padrao(&evento_mandar.corpo_base64),
        corpo_mandar
    );
    assert!(responder_pendente(
        &mundo.interno,
        &evento_mandar.id,
        RespostaAmbitus {
            status: 200,
            corpo_json: Some(serde_json::json!({"ok": true})),
        }
    ));
    let (status_mandar, corpo_mandar_resp, _) = rx_mandar
        .recv_timeout(Duration::from_secs(5))
        .expect("mandar responde");
    assert_eq!(status_mandar, 200);
    assert!(corpo_mandar_resp.contains("\"ok\":true"), "{corpo_mandar_resp}");

    // /pagina-atual fecha o ciclo do Conferir pela ponte.
    let (tx_atual, rx_atual) = channel();
    let porta_atual = mundo.porta;
    let token_atual = token.clone();
    std::thread::spawn(move || {
        let pedido = pedido_http(
            porta_atual,
            "POST",
            "/pagina-atual",
            &token_atual,
            "application/json",
            br#"{"pedido":"abc123"}"#,
        );
        tx_atual.send(pedir(porta_atual, &pedido)).expect("devolve o atual");
    });
    let evento_atual = mundo.proximo_evento();
    assert_eq!(evento_atual.caminho, "/pagina-atual");
    assert!(responder_pendente(
        &mundo.interno,
        &evento_atual.id,
        RespostaAmbitus {
            status: 200,
            corpo_json: Some(serde_json::json!({"ok": true})),
        }
    ));
    let (status_atual, _, _) = rx_atual
        .recv_timeout(Duration::from_secs(5))
        .expect("atual responde");
    assert_eq!(status_atual, 200);
    mundo.limpar();
}

#[test]
fn ler_tinta_corpo_binario_e_token_errado_atravessam_para_o_shim() {
    let mundo = subir_mundo_fake("tinta");
    let token = mundo.token();

    // Corpo binário com CRLF e zeros: chega byte a byte ao shim.
    let png_fake: &[u8] = b"\x89PNG\r\n\x1a\n\x00\xffcorpo-binario\r\n";
    let (tx, rx) = channel();
    let porta = mundo.porta;
    let token2 = token.clone();
    std::thread::spawn(move || {
        let pedido = pedido_http(porta, "POST", "/ler-tinta", &token2, "image/png", png_fake);
        tx.send(pedir(porta, &pedido)).expect("devolve a tinta");
    });
    let evento = mundo.proximo_evento();
    assert_eq!(evento.caminho, "/ler-tinta");
    assert_eq!(decodificar_base64_padrao(&evento.corpo_base64), png_fake);
    assert!(responder_pendente(
        &mundo.interno,
        &evento.id,
        RespostaAmbitus {
            status: 200,
            corpo_json: Some(serde_json::json!({"text": "lido"})),
        }
    ));
    let (status, corpo, _) = rx.recv_timeout(Duration::from_secs(5)).expect("tinta responde");
    assert_eq!(status, 200);
    assert!(corpo.contains("lido"), "{corpo}");

    // Token errado: o transporte entrega o pedido sem o corpo; quem recusa é o shim
    // (a auth fiel mora nele) — aqui o fake responde 403 e ele atravessa.
    let (tx2, rx2) = channel();
    let porta2 = mundo.porta;
    std::thread::spawn(move || {
        let pedido = pedido_http(porta2, "POST", "/ler-tinta", "token-errado", "image/png", png_fake);
        tx2.send(pedir(porta2, &pedido)).expect("devolve o 403");
    });
    let evento2 = mundo.proximo_evento();
    assert_eq!(evento2.token, "token-errado");
    assert!(evento2.corpo_base64.is_empty(), "sem o token, o corpo não chega à janela");
    assert!(responder_pendente(
        &mundo.interno,
        &evento2.id,
        RespostaAmbitus {
            status: 403,
            corpo_json: Some(serde_json::json!({"reason": "forbidden"})),
        }
    ));
    let (status2, corpo2, _) = rx2.recv_timeout(Duration::from_secs(5)).expect("403 responde");
    assert_eq!(status2, 403);
    assert!(corpo2.contains("forbidden"), "{corpo2}");
    mundo.limpar();
}

#[test]
fn cliente_que_cai_no_poll_aborta_e_resposta_tardia_e_ignorada() {
    let mundo = subir_mundo_fake("queda");
    let token = mundo.token();
    let mut fluxo = TcpStream::connect(("127.0.0.1", mundo.porta)).expect("conecta");
    fluxo
        .write_all(&pedido_http(mundo.porta, "GET", "/pedido-pagina", &token, "", b""))
        .expect("escreve o poll");
    let evento = mundo.proximo_evento();
    drop(fluxo);
    let abortado = mundo
        .aborts
        .recv_timeout(Duration::from_secs(5))
        .expect("a queda vira abort");
    assert_eq!(abortado, evento.id);
    assert!(!responder_pendente(
        &mundo.interno,
        &evento.id,
        RespostaAmbitus {
            status: 204,
            corpo_json: None,
        }
    ));
    assert!(!responder_pendente(
        &mundo.interno,
        "id-que-nao-existe",
        RespostaAmbitus {
            status: 200,
            corpo_json: None,
        }
    ));
    mundo.limpar();
}
