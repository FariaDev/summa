use super::*;

struct FakeServeMcp {
    chamadas: Vec<(String, String, Option<String>)>,
    status_put: u16,
    falhar_delete: bool,
}

impl FakeServeMcp {
    fn novo() -> Self {
        Self { chamadas: Vec::new(), status_put: 200, falhar_delete: false }
    }

    fn enviar(&mut self, metodo: &str, rota: &str, corpo: Option<&str>) -> Result<u16, String> {
        self.chamadas.push((metodo.to_string(), rota.to_string(), corpo.map(str::to_string)));
        if metodo == "DELETE" && self.falhar_delete {
            return Err("DELETE recusado pelo servidor fake".to_string());
        }
        Ok(if metodo == "PUT" { self.status_put } else { 200 })
    }
}

fn registro_falso(pasta: &str) -> RegistroMesaHost {
    let config = montar_config_mcp_host(
        "/usr/local/bin/node".to_string(),
        "/casca/mesa-mcp.mjs".to_string(),
        "/casca/mesa-ponte.json".to_string(),
        "token-host",
        43123,
        "ses_local_1",
        Papel::Principal,
        false,
    );
    RegistroMesaHost { config, pasta: pasta.to_string() }
}

fn local_parts(config: ConfigMcpHost) -> (Vec<String>, BTreeMap<String, String>) {
    match config {
        ConfigMcpHost::Local { command, environment } => (command, environment),
        ConfigMcpHost::Remoto { .. } => panic!("esperado ConfigMcpHost::Local"),
    }
}

#[test]
fn config_host_tem_comando_fixo_e_tokens_sem_entrada_do_renderer() {
    let (command, environment) = local_parts(montar_config_mcp_host(
        "/node".to_string(),
        "/casca/mesa-mcp.mjs".to_string(),
        "/casca/mesa-ponte.json".to_string(),
        "segredo-host",
        40001,
        "e7972879-610a-4ddf-b122-45dc3520cd4d",
        Papel::Principal,
        false,
    ));
    assert_eq!(command, vec!["/node", "/casca/mesa-mcp.mjs"]);
    assert_eq!(environment["SUMMA_MESA_BRIDGE"], "/casca/mesa-ponte.json");
    assert!(environment["LEARNING_DESK_ACTIVITY_BRIDGE"].contains("segredo-host"));
    assert_eq!(environment["LEARNING_DESK_TUTOR_LANGUAGE"], "pt-BR");
    assert_eq!(environment["SUMMA_CONVERSA"], "e7972879-610a-4ddf-b122-45dc3520cd4d");
}

#[test]
fn as_ferramentas_respondem_na_lingua_do_tutor() {
    let env = |ingles| local_parts(montar_config_mcp_host("/node".into(), "/m.mjs".into(), "/p.json".into(), "t", 1, "c", Papel::Principal, ingles)).1;
    assert_eq!(env(true)["LEARNING_DESK_TUTOR_LANGUAGE"], "en");
    assert_eq!(env(false)["LEARNING_DESK_TUTOR_LANGUAGE"], "pt-BR");
}

#[test]
fn conversa_do_livro_so_recebe_as_ferramentas_daquele_livro() {
    let id = "c".repeat(64);
    let env = |papel| local_parts(montar_config_mcp_host("/node".into(), "/m.mjs".into(), "/p.json".into(), "t", 1, "c", papel, false)).1;
    let livro = env(Papel::Livro(&id));
    assert_eq!(livro["SUMMA_BOOK_ONLY"], "1");
    assert_eq!(livro["SUMMA_BOOK_ID"], id);
    assert!(!env(Papel::Principal).contains_key("SUMMA_BOOK_ONLY"));
}

#[test]
fn a_lateral_registra_so_leitura_calculo_e_cartao() {
    let config = |papel| local_parts(montar_config_mcp_host("/node".into(), "/m.mjs".into(), "/p.json".into(), "t", 1, "c", papel, false)).1;
    let (lateral, principal) = (config(Papel::Lateral), config(Papel::Principal));
    assert_eq!(lateral["LEARNING_DESK_PDF_ONLY"], "1");
    for ponte in ["LEARNING_DESK_GGB_BRIDGE", "LEARNING_DESK_MATERIAL_BRIDGE"] {
        assert_eq!(lateral[ponte], "");
        assert!(!principal[ponte].is_empty());
    }
    for ponte in ["LEARNING_DESK_ACTIVITY_BRIDGE", "LEARNING_DESK_CARD_BRIDGE"] {
        assert_eq!(lateral[ponte], principal[ponte]);
    }
    assert!(!principal.contains_key("LEARNING_DESK_PDF_ONLY"));
}

#[test]
fn corpo_put_remoto_usa_http_loopback_com_segredo_em_cabecalho_e_oauth_desligado() {
    let config = montar_config_mcp_remoto("http://127.0.0.1:45678/mcp".to_string(), "segredo-conversa-1");
    let corpo: serde_json::Value = serde_json::from_str(&corpo_config_mcp(&config)).unwrap();
    let cfg = &corpo["config"];
    assert_eq!(cfg["type"], "remote");
    assert_eq!(cfg["url"], "http://127.0.0.1:45678/mcp");
    assert_eq!(cfg["headers"][crate::mesa_mcp_http::CABECALHO_TOKEN_MCP], "segredo-conversa-1");
    assert_eq!(cfg["oauth"], false);
    assert_eq!(cfg["enabled"], true);
    assert_eq!(cfg["codemode"], false);
    assert!(cfg.get("command").is_none());
    assert!(cfg.get("environment").is_none());
    assert_eq!(corpo.as_object().unwrap().keys().cloned().collect::<Vec<_>>(), vec!["config"]);
}

#[test]
fn falha_ao_subir_http_cai_automaticamente_para_o_caminho_local() {
    let remoto = escolher_registro_mcp(
        "/runtime/opencode-workspaces/ses_1",
        || Ok(("http://127.0.0.1:50001/mcp".to_string(), "tok1".to_string())),
        || panic!("não deve usar fallback quando HTTP sobe"),
    ).unwrap();
    assert!(matches!(remoto.config, ConfigMcpHost::Remoto { .. }));

    let reserva = escolher_registro_mcp(
        "/runtime/opencode-workspaces/ses_1",
        || Err("bind recusado".to_string()),
        || Ok(registro_falso("/runtime/opencode-workspaces/ses_1").config),
    ).unwrap();
    assert!(matches!(reserva.config, ConfigMcpHost::Local { .. }));
    let corpo: serde_json::Value = serde_json::from_str(&corpo_config_mcp(&reserva.config)).unwrap();
    assert_eq!(corpo["config"]["type"], "local");
}

#[test]
fn corpo_put_segue_envelope_fiel_e_nao_recebe_campos_do_renderer() {
    let registro = registro_falso("/runtime/opencode-workspaces/ses_local_1");
    let corpo: serde_json::Value = serde_json::from_str(&corpo_config_mcp(&registro.config)).unwrap();
    let config = &corpo["config"];
    assert_eq!(config["type"], "local");
    assert_eq!(config["enabled"], true);
    assert_eq!(config["codemode"], false);
    assert!(config["command"].as_array().is_some());
    assert!(config["environment"].as_object().is_some());
    assert!(config.get("cwd").is_none());
    assert_eq!(corpo.as_object().unwrap().keys().cloned().collect::<Vec<_>>(), vec!["config"]);
}

#[test]
fn replace_faz_delete_best_effort_antes_do_put() {
    let pasta = "/runtime/opencode-workspaces/ses local";
    let registro = registro_falso(pasta);
    let mut fake = FakeServeMcp::novo();
    fake.falhar_delete = true;
    let resultado = executar_registro_mcp(&registro, true, |m, r, c| fake.enviar(m, r, c)).unwrap();
    assert_eq!(resultado, ResultadoRegistroMcp { status: 200, connected: true });
    assert_eq!(fake.chamadas.len(), 2);
    assert_eq!(fake.chamadas[0].0, "DELETE");
    assert_eq!(fake.chamadas[1].0, "PUT");
    assert_eq!(fake.chamadas[0].1, fake.chamadas[1].1);
    assert!(fake.chamadas[0].1.starts_with("/api/experimental/mcp/mesa?location[directory]="));
    assert!(fake.chamadas[0].1.contains("%2Fruntime%2Fopencode-workspaces%2Fses%20local"));
    assert!(fake.chamadas[1].2.as_deref().is_some_and(|corpo| corpo.contains("mesa-mcp.mjs")));
}

#[test]
fn sem_replace_nao_faz_delete_e_status_nao_2xx_nao_conecta() {
    let registro = registro_falso("/runtime/opencode-workspaces/ses_local_1");
    let mut fake = FakeServeMcp::novo();
    fake.status_put = 500;
    let resultado = executar_registro_mcp(&registro, false, |m, r, c| fake.enviar(m, r, c)).unwrap();
    assert_eq!(resultado, ResultadoRegistroMcp { status: 500, connected: false });
    assert_eq!(fake.chamadas.iter().map(|chamada| chamada.0.as_str()).collect::<Vec<_>>(), vec!["PUT"]);
}

#[test]
fn falha_de_transporte_do_put_interrompe_o_registro() {
    let registro = registro_falso("/runtime/opencode-workspaces/ses_local_1");
    let erro = executar_registro_mcp(&registro, false, |_m, _r, _c| Err("servidor fora do ar".to_string())).unwrap_err();
    assert!(erro.contains("servidor fora do ar"), "{erro}");
}

#[test]
fn retorno_publico_nao_expoe_command_nem_environment() {
    let valor = serde_json::to_value(ResultadoRegistroMcp { status: 200, connected: true }).unwrap();
    let objeto = valor.as_object().unwrap();
    assert_eq!(objeto.len(), 2);
    assert!(objeto.contains_key("status") && objeto.contains_key("connected"));
    assert!(!valor.to_string().contains("command"));
    assert!(!valor.to_string().contains("environment"));
}

#[test]
fn pasta_fora_do_runtime_e_recusada_antes_de_montar_config() {
    let dir = tempfile::tempdir().unwrap();
    let runtime = dir.path().join("runtime");
    let conversa = runtime.join("opencode-workspaces").join("ses_local_1");
    std::fs::create_dir_all(&conversa).unwrap();
    let valida = validar_pasta_mcp_no_runtime(&runtime, &conversa.to_string_lossy()).unwrap();
    assert_eq!(valida, crate::caminho::canonico(&conversa).unwrap());
    let casca = runtime.to_string_lossy().into_owned();
    for invalida in ["/tmp/evil", casca.as_str(), ""] {
        let erro = validar_pasta_mcp_no_runtime(&runtime, invalida).unwrap_err();
        assert!(erro.contains("casca_mesa_registro"), "{erro}");
    }
}

#[test]
fn leitura_da_ponte_exige_porta_e_token() {
    let dir = tempfile::tempdir().unwrap();
    let ponte = dir.path().join("mesa-ponte.json");
    std::fs::write(&ponte, r#"{"port":43123,"token":"abc"}"#).unwrap();
    assert_eq!(porta_e_token_da_ponte(&ponte.to_string_lossy()).unwrap(), (43123, "abc".to_string()));
    std::fs::write(&ponte, r#"{"port":43123}"#).unwrap();
    assert!(porta_e_token_da_ponte(&ponte.to_string_lossy()).is_err());
}

#[cfg(unix)]
#[test]
fn symlink_dentro_de_workspaces_nao_escapa_da_raiz_canonica() {
    let dir = tempfile::tempdir().unwrap();
    let runtime = dir.path().join("runtime");
    let workspaces = runtime.join("opencode-workspaces");
    let fora = dir.path().join("fora");
    std::fs::create_dir_all(&workspaces).unwrap();
    std::fs::create_dir_all(&fora).unwrap();
    let link = workspaces.join("ses_link_fuga");
    std::os::unix::fs::symlink(&fora, &link).unwrap();
    let erro = validar_pasta_mcp_no_runtime(&runtime, &link.to_string_lossy()).unwrap_err();
    assert!(erro.contains("filha direta canonicalizada"), "{erro}");
}

#[test]
fn sem_node_as_ferramentas_sobem_pelo_opencode() {
    let node = escolher_motor(Some("/node".into()), || panic!("com Node não procura o OpenCode"));
    assert_eq!(node, Some(Motor::Node("/node".into())));
    let opencode = escolher_motor(None, || Some("/o/opencode".into())).unwrap();
    assert_eq!(opencode, Motor::OpenCode("/o/opencode".into()));
    assert_eq!(escolher_motor(None, || Some("/o/opencode.CMD".into())), None);
    assert_eq!(escolher_motor(None, || None), None);

    let base = registro_falso("/p").config;
    assert!(!local_parts(com_motor(&node.unwrap(), base.clone())).1.contains_key("BUN_BE_BUN"));
    assert_eq!(local_parts(com_motor(&opencode, base)).1["BUN_BE_BUN"], "1");
}

#[cfg(unix)]
#[test]
fn node_quebrado_da_lugar_ao_opencode() {
    use std::os::unix::fs::PermissionsExt;
    let dir = std::env::temp_dir().join(format!("summa-node-serve-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let falso = |nome: &str, corpo: &str| {
        let caminho = dir.join(nome);
        std::fs::write(&caminho, corpo).unwrap();
        std::fs::set_permissions(&caminho, std::fs::Permissions::from_mode(0o755)).unwrap();
        caminho.into_os_string().into_string().unwrap()
    };
    /* 127 é a saída do carregador quando falta uma biblioteca. */
    let quebrado = falso("quebrado", "#!/bin/sh\nexit 127\n");
    let bom = falso("bom", "#!/bin/sh\nexit 0\n");
    assert!(!node_serve(&quebrado));
    assert!(!node_serve(dir.join("nao-existe").to_str().unwrap()));
    assert!(node_serve(&bom));
    let motor = escolher_motor(Some(quebrado).filter(|n| node_serve(n)), || Some("/o/opencode".into()));
    assert_eq!(motor, Some(Motor::OpenCode("/o/opencode".into())));
    std::fs::remove_dir_all(&dir).ok();
}

#[test]
fn o_mcp_copiado_leva_tudo_que_importa() {
    let dir = std::env::temp_dir().join(format!("summa-mcp-copia-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    gravar_arquivos_mcp(&dir).unwrap();
    let mut importados = 0;
    for (nome, _) in ARQUIVOS_MCP {
        let codigo = std::fs::read_to_string(dir.join(nome)).unwrap();
        for resto in codigo.split("from './").skip(1) {
            let alvo = resto.split('\'').next().unwrap();
            assert!(dir.join(alvo).is_file(), "{nome} importa {alvo}, que o Rust não copia");
            importados += 1;
        }
    }
    std::fs::remove_dir_all(&dir).unwrap();
    assert!(importados >= 5, "{importados} importações vistas");
}
