use super::*;

fn runtime_com_conversa() -> (tempfile::TempDir, PathBuf) {
    let dir = tempfile::tempdir().unwrap();
    let runtime = dir.path().join("runtime");
    let conversa = runtime.join("opencode-workspaces").join("ses_local_1");
    std::fs::create_dir_all(&conversa).unwrap();
    (dir, conversa)
}

fn valida(metodo: &str, rota: &str, corpo: Option<&str>, runtime: &Path) -> Result<RotaPermitida, String> {
    validar_pedido(metodo, rota, corpo, runtime)
}

#[test]
fn rotas_legitimas_inventariadas_passam_na_allowlist() {
    let (_tmp, conversa) = runtime_com_conversa();
    let runtime = conversa.parent().unwrap().parent().unwrap();
    let pasta = codificar_componente_query(&conversa.to_string_lossy());
    let casos = [
        ("GET", "/api/model", None),
        ("GET", "/api/model/default", None),
        ("GET", "/api/command", None),
        ("POST", "/api/session", Some(r#"{"id":"ses_local_1","title":"Tutor"}"#)),
        ("GET", "/api/session/ses_local_1", None),
        ("POST", "/api/session/ses_local_1/model", Some(r#"{"model":{"providerID":"p","id":"m"}}"#)),
        ("GET", "/api/session/ses_local_1/message?limit=50&order=desc", None),
        ("GET", "/api/session/ses_local_1/message?limit=50", None),
        ("GET", "/api/session/ses_local_1/message?order=asc", None),
        ("GET", "/api/session/ses_local_1/message?cursor=abc123", None),
        ("POST", "/api/session/ses_local_1/message", Some(r#"{"parts":[{"type":"text","text":"oi"}]}"#)),
        ("POST", "/api/session/ses_local_1/prompt", Some(r#"{"id":"msg_1","text":"oi","resume":true}"#)),
        ("POST", "/api/session/ses_local_1/compact", Some(r#"{"id":"msg_1","delivery":"steer"}"#)),
        ("POST", "/api/session/ses_local_1/interrupt", Some(r#"{}"#)),
        ("POST", "/api/session/ses_local_1/interrupt?resume=true", Some(r#"{}"#)),
        ("POST", "/api/session/ses_local_1/permission/perm_1/reply", Some(r#"{"decision":"reject"}"#)),
        ("POST", "/api/session/ses_local_1/revert/stage", Some(r#"{"messageID":"msg_1"}"#)),
        ("DELETE", "/api/session/ses_local_1/revert", None),
        ("GET", "/api/integration", None),
        ("POST", "/api/integration/openai/connect/key", Some(r#"{"key":"segredo"}"#)),
        ("POST", "/api/integration/openai/connect/oauth", Some(r#"{"methodID":"device"}"#)),
        ("GET", "/api/integration/openai/connect/oauth/con_1", None),
        ("DELETE", "/api/integration/openai/connect/oauth/con_1", None),
        ("POST", "/api/integration/openai/connect/oauth/con_1/complete", Some(r#"{"code":"codigo"}"#)),
        ("GET", "/api/experimental/session/ses_local_1/instructions/entries", None),
        ("PUT", "/api/experimental/session/ses_local_1/instructions/entries/mesa", Some(r#"{"value":"instrução"}"#)),
        ("PUT", "/api/experimental/session/ses_local_1/instructions/entries/mesa.12", Some(r#"{"value":{"text":"instrução"}}"#)),
        ("DELETE", "/api/experimental/session/ses_local_1/instructions/entries/mesa.1", None),
        ("DELETE", "/api/experimental/session/ses_local_1/instructions/entries/mesa.512", None),
    ];
    for (metodo, rota, corpo) in casos {
        assert!(valida(metodo, rota, corpo, runtime).is_ok(), "{metodo} {rota}: {:?}", valida(metodo, rota, corpo, runtime).unwrap_err());
    }
    let rota_mcp = format!("/api/mcp?location[directory]={pasta}");
    assert_eq!(valida("GET", &rota_mcp, None, runtime), Ok(RotaPermitida::McpLer));
    let rota_delete = format!("/api/session/ses_local_1?location[directory]={pasta}");
    assert!(valida("DELETE", &rota_delete, None, runtime).is_ok());
}

#[test]
fn metodos_e_rotas_fora_da_tabela_sao_recusados() {
    let (_tmp, conversa) = runtime_com_conversa();
    let runtime = conversa.parent().unwrap().parent().unwrap();
    for (metodo, rota) in [
        ("PATCH", "/api/model"),
        ("PUT", "/api/session/ses_local_1"),
        ("DELETE", "/api/session"),
        ("POST", "/api/session/ses_local_1/exec"),
        ("GET", "/api/experimental/session/ses_local_1/instructions/entries/mesa.0"),
        ("GET", "/api/experimental/session/ses_local_1/instructions/entries/mesa.513"),
    ] {
        assert!(valida(metodo, rota, None, runtime).is_err(), "{metodo} {rota}");
    }
}

#[test]
fn mcp_mutavel_no_transporte_generico_e_recusado_com_bypasses() {
    let (_tmp, conversa) = runtime_com_conversa();
    let runtime = conversa.parent().unwrap().parent().unwrap();
    for rota in [
        "/api/experimental/mcp/mesa",
        "/api/experimental/mcp/mesa?location[directory]=x",
        "/api/experimental/%6dcp/mesa",
        "/api/experimental/mcp//mesa",
        "/api/experimental/mcp/mesa/",
        "/api%2fexperimental%2fmcp%2fmesa",
        "/api%2Fexperimental%2Fmcp%2Fmesa",
        "/api%5cexperimental%5cmcp%5cmesa",
    ] {
        for metodo in ["PUT", "DELETE"] {
            let erro = valida(metodo, rota, Some(r#"{"config":{"command":["/bin/sh"]}}"#), runtime).unwrap_err();
            assert!(erro.contains("casca_mesa_mcp_registrar"), "{metodo} {rota}: {erro}");
        }
    }
}

#[test]
fn rota_ambigua_host_traversal_query_extra_e_controle_sao_recusados() {
    let (_tmp, conversa) = runtime_com_conversa();
    let runtime = conversa.parent().unwrap().parent().unwrap();
    for rota in [
        "//api/model",
        "/api//model",
        "/api/../model",
        "/api/%2e%2e/model",
        "http://127.0.0.1/api/model",
        "/api/model#fragmento",
        "/api/model?order=asc",
        "/api/session/ses_local_1/message?limit=50&extra=1",
        "/api/session/ses_local_1/message?limit=50&limit=50",
        "/api/session/ses_local_1/interrupt?resume=false",
        "/api/session/ses_local_1/interrupt?resume=true&x=1",
        "/api/model\r\nHost: evil",
        "/api/model\0",
    ] {
        assert!(valida("GET", rota, None, runtime).is_err(), "{rota:?}");
    }
}

#[test]
fn schemas_de_corpo_recusam_campos_inesperados_e_preservam_anexos() {
    let (_tmp, conversa) = runtime_com_conversa();
    let runtime = conversa.parent().unwrap().parent().unwrap();
    assert!(valida("POST", "/api/session/ses_local_1/permission/perm_1/reply", Some(r#"{"decision":"always"}"#), runtime).is_err());
    assert!(valida("POST", "/api/integration/openai/connect/key", Some(r#"{"key":"x","extra":1}"#), runtime).is_err());
    assert!(valida("POST", "/api/session/ses_local_1/prompt", Some(r#"{"text":"oi","command":["sh"]}"#), runtime).is_err());
    let imagem = r#"{"id":"msg_1","text":"imagem","resume":true,"files":[{"type":"file","mime":"image/png","uri":"data:image/png;base64,AAAA"}]}"#;
    assert!(valida("POST", "/api/session/ses_local_1/prompt", Some(imagem), runtime).is_ok());
    let com_retorno = r#"{"text":"linha 1\r\nlinha 2","resume":true}"#;
    assert!(valida("POST", "/api/session/ses_local_1/prompt", Some(com_retorno), runtime).is_ok(), "texto colado com CRLF legítimo");
    let anexo_invalido = r#"{"text":"imagem","files":[{"type":"file","mime":"image/png","uri":"data:image/png;base64,!!!!"}]}"#;
    assert!(valida("POST", "/api/session/ses_local_1/prompt", Some(anexo_invalido), runtime).is_err());
    let cinco_anexos = format!(
        r#"{{"text":"imagens","files":[{}]}}"#,
        (0..5).map(|_| r#"{"type":"file","mime":"image/png","uri":"data:image/png;base64,AAAA"}"#).collect::<Vec<_>>().join(",")
    );
    assert!(valida("POST", "/api/session/ses_local_1/prompt", Some(&cinco_anexos), runtime).is_err(), "a quinta imagem já passa do máximo de 4 imagens");
    for valido in ["AAA=", "AA=="] {
        let corpo = format!(r#"{{"text":"ok","files":[{{"type":"file","mime":"image/png","uri":"data:image/png;base64,{valido}"}}]}}"#);
        assert!(valida("POST", "/api/session/ses_local_1/prompt", Some(&corpo), runtime).is_ok(), "{valido}");
    }
    for invalido in ["AAAA=", "AA=", "A===", "===="] {
        let corpo = format!(r#"{{"text":"ruim","files":[{{"type":"file","mime":"image/png","uri":"data:image/png;base64,{invalido}"}}]}}"#);
        assert!(valida("POST", "/api/session/ses_local_1/prompt", Some(&corpo), runtime).is_err(), "{invalido}");
    }
}

#[test]
fn limites_de_id_de_permissao_e_oauth_seguem_a_153() {
    let (_tmp, conversa) = runtime_com_conversa();
    let runtime = conversa.parent().unwrap().parent().unwrap();
    let perm_200 = format!("/api/session/ses_local_1/permission/{}/reply", "p".repeat(200));
    let perm_201 = format!("/api/session/ses_local_1/permission/{}/reply", "p".repeat(201));
    assert!(valida("POST", &perm_200, Some(r#"{"decision":"once"}"#), runtime).is_ok());
    assert!(valida("POST", &perm_201, Some(r#"{"decision":"once"}"#), runtime).is_err());
    let oauth_120 = format!("/api/integration/openai/connect/oauth/{}", "c".repeat(120));
    let oauth_121 = format!("/api/integration/openai/connect/oauth/{}", "c".repeat(121));
    assert!(valida("GET", &oauth_120, None, runtime).is_ok());
    assert!(valida("GET", &oauth_121, None, runtime).is_err());
    assert!(valida("POST", &format!("{oauth_120}/complete"), Some(r#"{"code":"ok"}"#), runtime).is_ok());
    assert!(valida("POST", &format!("{oauth_121}/complete"), Some(r#"{"code":"ok"}"#), runtime).is_err());
}

#[test]
fn timeout_gigante_e_limitado_ao_teto_do_host() {
    assert_eq!(prazo_limitado(None), Duration::from_secs(30));
    assert_eq!(prazo_limitado(Some(500)), Duration::from_millis(500));
    assert_eq!(prazo_limitado(Some(120_000)), Duration::from_secs(120));
    assert_eq!(prazo_limitado(Some(u64::MAX)), Duration::from_secs(120));
}

#[test]
fn percentual_da_query_e_estrito_e_componente_cobre_barra() {
    assert_eq!(codificar_componente_query("/tmp/uma pasta"), "%2Ftmp%2Fuma%20pasta");
    assert!(analisar_rota("/api/mcp?location[directory]=%2Z").is_err());
}
