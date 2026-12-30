//! Cada janela só alcança os comandos da capability dela. O contexto é o do
//! app, com o manifesto que o `build.rs` gerou; o tratador só anota quem
//! chegou, então nenhum comando roda.

use std::sync::{mpsc, Arc, Mutex};
use std::time::Duration;
use tauri::ipc::{CallbackFn, InvokeBody, InvokeResponse};
use tauri::test::{mock_builder, MockRuntime, INVOKE_KEY};
use tauri::webview::{InvokeRequest, WebviewWindowBuilder};
use tauri::Manager;

include!("../comandos_app.rs");

const ORIGEM_LOCAL: &str = if cfg!(windows) { "http://tauri.localhost" } else { "tauri://localhost" };

struct Mesa {
    app: tauri::App<MockRuntime>,
    chegaram: Arc<Mutex<Vec<String>>>,
}

impl Mesa {
    fn nova() -> Self {
        let chegaram = Arc::new(Mutex::new(Vec::new()));
        let anotados = chegaram.clone();
        let app = mock_builder()
            .invoke_handler(move |pedido| {
                anotados.lock().unwrap().push(pedido.message.command().to_string());
                pedido.resolver.resolve(());
                true
            })
            .build(crate::contexto_do_app())
            .expect("app de teste");
        Mesa { app, chegaram }
    }

    /// Os `comandos` que passam da ACL quando a janela `rotulo` os chama.
    fn alcanca(&self, rotulo: &str, origem: &str, comandos: &[&str]) -> Vec<String> {
        let janela = self.app.get_webview_window(rotulo).unwrap_or_else(|| {
            crate::isolamento_webview::aplicar(WebviewWindowBuilder::new(
                &self.app,
                rotulo,
                Default::default(),
            ))
            .build()
            .expect("janela de teste")
        });
        self.chegaram.lock().unwrap().clear();
        for comando in comandos {
            let (envia, recebe) = mpsc::channel();
            janela.as_ref().clone().on_message(
                InvokeRequest {
                    cmd: comando.to_string(),
                    callback: CallbackFn(0),
                    error: CallbackFn(1),
                    url: origem.parse().expect("url"),
                    body: InvokeBody::default(),
                    headers: Default::default(),
                    invoke_key: INVOKE_KEY.to_string(),
                },
                Box::new(move |_, _, resposta, _, _| {
                    let _ = envia.send(matches!(resposta, InvokeResponse::Ok(_)));
                }),
            );
            let aceito = recebe.recv_timeout(Duration::from_secs(10)).expect(comando);
            let chegou = self.chegaram.lock().unwrap().iter().any(|c| c == comando);
            assert_eq!(aceito, chegou, "{comando} em {rotulo}");
        }
        std::mem::take(&mut *self.chegaram.lock().unwrap())
    }
}

#[test]
fn a_principal_alcanca_todos_os_comandos() {
    assert_eq!(Mesa::nova().alcanca("principal", ORIGEM_LOCAL, COMANDOS), COMANDOS);
}

#[test]
fn a_lateral_alcanca_o_que_usa_e_nada_da_principal() {
    let mesa = Mesa::nova();
    let usados = [
        "casca_config", "casca_tutor_http", "casca_lateral_gravar", "casca_conversa_gravar",
        "casca_mesa_responder", "casca_capturar_janela", "casca_sidechat_pedir", "casca_sidechat_fechar",
    ];
    assert_eq!(mesa.alcanca("mesa-sidechat", ORIGEM_LOCAL, &usados), usados);
    let so_da_principal = [
        "casca_gravar_estado", "casca_config_gravar", "casca_cofre_gravar", "casca_cofre_apagar",
        "casca_copia_aplicar", "casca_pacote_importar", "casca_adocao_iniciar", "casca_livre_promover_commit",
        "casca_curso_material_apagar", "casca_conversa_remover", "instalar_atualizacao", "casca_fechar_janela",
    ];
    assert!(so_da_principal.iter().all(|comando| COMANDOS.contains(comando)));
    assert_eq!(mesa.alcanca("mesa-sidechat", ORIGEM_LOCAL, &so_da_principal), Vec::<String>::new());
    assert_eq!(mesa.alcanca("principal", ORIGEM_LOCAL, &so_da_principal), so_da_principal);
}

#[test]
fn janela_escondida_e_pagina_de_fora_nao_alcancam_nada() {
    let mesa = Mesa::nova();
    for rotulo in ["summa-mesa-impressao", "summa-material-impressao", "janela-nova"] {
        assert_eq!(mesa.alcanca(rotulo, ORIGEM_LOCAL, COMANDOS), Vec::<String>::new(), "{rotulo}");
    }
    assert_eq!(mesa.alcanca("principal", "https://exemplo.com", COMANDOS), Vec::<String>::new());
}

#[test]
fn comando_de_prova_so_passa_no_build_de_prova() {
    let mesa = Mesa::nova();
    let prova = ["casca_lado_prova", "casca_relogio_prova", "casca_storage_prova"];
    let com_prova = cfg!(any(
        feature = "prova-sondas",
        feature = "prova-phone",
        feature = "prova-relogio",
        debug_assertions
    ));
    let esperado = if com_prova { prova.to_vec() } else { Vec::new() };
    for rotulo in ["principal", "mesa-sidechat"] {
        assert_eq!(mesa.alcanca(rotulo, ORIGEM_LOCAL, &prova), esperado, "{rotulo}");
    }
    let registro = if com_prova { vec!["registrar_log"] } else { Vec::new() };
    assert_eq!(
        mesa.alcanca("anti-loopback-prova", ORIGEM_LOCAL, &["registrar_log", "casca_config"]),
        registro
    );
}
