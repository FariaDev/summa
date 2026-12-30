//! M9: comando que copia, percorre pastas, lê arquivo inteiro ou espera processo
//! não pode responder na thread de quem chamou, que no app é a da janela.

use std::sync::mpsc;
use std::time::Duration;
use tauri::ipc::{CallbackFn, InvokeBody};
use tauri::test::{mock_builder, mock_context, noop_assets, INVOKE_KEY};
use tauri::webview::{InvokeRequest, WebviewWindowBuilder};

/* Fora da origem local do SO o Tauri recusa o pedido antes do comando, e a
   resposta sai na thread de quem chamou. */
const ORIGEM_LOCAL: &str = if cfg!(windows) { "http://tauri.localhost" } else { "tauri://localhost" };

/* Sem argumentos nem estado gerido, todo comando que os pede responde erro: o
   que se mede é em que thread a resposta sai. */
#[test]
fn comando_pesado_responde_fora_da_thread_de_quem_chamou() {
    let app = mock_builder()
        .invoke_handler(tauri::generate_handler![
            crate::copiacria::casca_copia_criar,
            crate::copia::casca_copia_atividade,
            crate::copia::casca_copia_conferir,
            crate::copia::casca_copia_podar,
            crate::copia::casca_copia_listar,
            crate::restauracao::casca_copia_preparar,
            crate::restauracao::casca_copia_aplicar,
            crate::restauracao::casca_copia_recuperar,
            crate::config::casca_config_ler,
            crate::config::casca_bookmarks_ler,
            crate::config::casca_cursos_descobrir,
            crate::config::casca_listar_pdfs,
            crate::estudo::casca_estudo_ler,
            crate::estudo::casca_curso_pdfs_listar,
            crate::estudo::casca_curso_notas_listar,
            crate::estudo::casca_curso_obsidian,
            crate::estudo::casca_livro_ler,
            crate::estudo::casca_pdf_resolver,
            crate::estudo::ler_xopp,
            crate::estudo::casca_caderno_exportar,
            crate::ggb_cache::casca_ggb_cache_ler,
            crate::pending::casca_pending_ler,
            crate::casca_rotulos_get,
            crate::midia::casca_midia_imagem_ler,
            crate::sobre::casca_xournal_versao,
            crate::tutor::casca_tutor_perfil,
            crate::ler_pdf,
            crate::anexos_conversa::casca_conversa_anexo_gravar,
            crate::conversas::casca_conversa_ler,
            crate::legado::casca_legado_ler_base64,
            crate::midia::casca_midia_historico_ler,
        ])
        .build(mock_context(noop_assets()))
        .expect("app de teste");
    let janela = crate::isolamento_webview::aplicar(WebviewWindowBuilder::new(
        &app,
        "principal",
        Default::default(),
    ))
        .build()
        .expect("janela de teste");
    let chamadora = std::thread::current().id();
    let mut na_principal = Vec::new();
    for comando in [
        "casca_conversa_anexo_gravar",
        "casca_conversa_ler",
        "casca_legado_ler_base64",
        "casca_midia_historico_ler",
        "casca_copia_criar",
        "casca_copia_atividade",
        "casca_copia_conferir",
        "casca_copia_podar",
        "casca_copia_listar",
        "casca_copia_preparar",
        "casca_copia_aplicar",
        "casca_copia_recuperar",
        "casca_config_ler",
        "casca_bookmarks_ler",
        "casca_cursos_descobrir",
        "casca_listar_pdfs",
        "casca_estudo_ler",
        "casca_curso_pdfs_listar",
        "casca_curso_notas_listar",
        "casca_curso_obsidian",
        "casca_livro_ler",
        "casca_pdf_resolver",
        "ler_xopp",
        "casca_caderno_exportar",
        "casca_ggb_cache_ler",
        "casca_pending_ler",
        "casca_rotulos_get",
        "casca_midia_imagem_ler",
        "casca_xournal_versao",
        "casca_tutor_perfil",
        "ler_pdf",
    ] {
        let (envia, recebe) = mpsc::channel();
        janela.as_ref().clone().on_message(
            InvokeRequest {
                cmd: comando.to_string(),
                callback: CallbackFn(0),
                error: CallbackFn(1),
                url: ORIGEM_LOCAL.parse().expect("url"),
                body: InvokeBody::default(),
                headers: Default::default(),
                invoke_key: INVOKE_KEY.to_string(),
            },
            Box::new(move |_, _, _, _, _| {
                let _ = envia.send(std::thread::current().id());
            }),
        );
        let respondeu = recebe.recv_timeout(Duration::from_secs(10)).expect(comando);
        if respondeu == chamadora {
            na_principal.push(comando);
        }
    }
    assert!(na_principal.is_empty(), "respondem na thread principal: {na_principal:?}");
}
