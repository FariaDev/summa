//! Documentos efêmeros da impressão nativa servidos pelo esquema interno
//! `mesa-print`. A página embrulho nasce só no comando `casca_mesa_imprimir`,
//! fica endereçada por token aleatório de 128 bits e sai do registro ao fim da
//! captura; isto substitui a navegação `data:` sem ligar `webview-data-url`
//! para nenhuma webview do aplicativo.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

#[cfg(any(not(target_os = "macos"), test))]
const MAX_DOCUMENTOS_IMPRESSAO: usize = 4;

/// Páginas embrulho da impressão em memória, endereçadas por token de
/// 128 bits e servidas só pelo esquema interno `mesa-print`.
#[derive(Clone, Default)]
pub(crate) struct DocumentosImpressao {
    paginas: Arc<Mutex<HashMap<String, String>>>,
}

impl DocumentosImpressao {
    pub fn novo() -> Self {
        Self::default()
    }

    /// Guarda a página e devolve o host aleatório do documento. O token
    /// mantém o documento inatingível pela janela principal, que não tem
    /// comando para criar nem enumerar estes hosts.
    #[cfg(any(not(target_os = "macos"), test))]
    pub fn guardar(&self, pagina: String) -> Result<String, String> {
        let mut bytes = [0u8; 16];
        getrandom::fill(&mut bytes).map_err(|_| {
            "casca_mesa_imprimir: não foi possível gerar o token da página.".to_string()
        })?;
        let token: String = bytes.iter().map(|byte| format!("{byte:02x}")).collect();
        let mut paginas = self.paginas.lock().map_err(|_| {
            "casca_mesa_imprimir: trava envenenada; esperado registro íntegro.".to_string()
        })?;
        if paginas.len() >= MAX_DOCUMENTOS_IMPRESSAO {
            return Err(format!(
                "casca_mesa_imprimir: recebido {} documentos simultâneos; \
                 esperado no máximo {MAX_DOCUMENTOS_IMPRESSAO}.",
                paginas.len()
            ));
        }
        paginas.insert(token.clone(), pagina);
        Ok(token)
    }

    fn ler(&self, token: &str) -> Option<String> {
        self.paginas.lock().ok()?.get(token).cloned()
    }

    #[cfg(any(not(target_os = "macos"), test))]
    pub(crate) fn remover(&self, token: &str) {
        if let Ok(mut paginas) = self.paginas.lock() {
            paginas.remove(token);
        }
    }
}

/// Remove o documento mesmo quando a captura falha, panica ou o future é
/// cancelado: o token aleatório não pode virar lixo permanente na memória.
#[cfg(any(not(target_os = "macos"), test))]
pub(crate) struct RemocaoImpressao {
    documentos: DocumentosImpressao,
    token: String,
}

#[cfg(any(not(target_os = "macos"), test))]
impl RemocaoImpressao {
    pub(crate) fn novo(documentos: DocumentosImpressao, token: String) -> Self {
        Self { documentos, token }
    }
}

#[cfg(any(not(target_os = "macos"), test))]
impl Drop for RemocaoImpressao {
    fn drop(&mut self) {
        self.documentos.remover(&self.token);
    }
}

fn token_impressao_valido(token: &str) -> bool {
    token.len() == 32
        && token
            .bytes()
            .all(|byte| byte.is_ascii_hexdigit() && !byte.is_ascii_uppercase())
}

#[cfg(any(not(target_os = "macos"), test))]
pub(crate) fn url_documento_impressao(token: &str) -> String {
    format!("mesa-print://{token}/index.html")
}

/// O manipulador do esquema `mesa-print`: serve uma página embrulho já
/// validada pelo comando da impressão. Diferente de ligar `webview-data-url`,
/// isto não autoriza navegação `data:` em nenhuma webview; o CSP fecha o
/// documento para script, rede, objetos e formulários.
const CSP_IMPRESSAO: &str = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; \
    script-src 'none'; connect-src 'none'; object-src 'none'; base-uri 'none'; \
    form-action 'none'; frame-ancestors 'none'";

fn resposta_impressao(
    status: tauri::http::StatusCode,
    tipo: &'static str,
    corpo: Vec<u8>,
) -> tauri::http::Response<Vec<u8>> {
    tauri::http::Response::builder()
        .status(status)
        .header(tauri::http::header::CONTENT_TYPE, tipo)
        .header(tauri::http::header::X_CONTENT_TYPE_OPTIONS, "nosniff")
        .header(tauri::http::header::CONTENT_SECURITY_POLICY, CSP_IMPRESSAO)
        .body(corpo)
        .expect("resposta vazia do protocolo mesa-print")
}

fn erro_impressao(status: tauri::http::StatusCode, texto: &str) -> tauri::http::Response<Vec<u8>> {
    resposta_impressao(status, "text/plain; charset=utf-8", texto.as_bytes().to_vec())
}

pub(crate) fn responder_impressao(
    documentos: &DocumentosImpressao,
    pedido: tauri::http::Request<Vec<u8>>,
) -> tauri::http::Response<Vec<u8>> {
    if pedido.method() != tauri::http::Method::GET {
        return erro_impressao(tauri::http::StatusCode::METHOD_NOT_ALLOWED, "método não permitido");
    }
    let uri = pedido.uri();
    let host = uri.host().unwrap_or("");
    let autoridade_exata = uri.authority().map(|autoridade| autoridade.as_str()) == Some(host);
    let pagina = if uri.scheme_str() == Some("mesa-print")
        && token_impressao_valido(host)
        && autoridade_exata
        && uri.query().is_none()
        && (uri.path() == "/index.html" || uri.path() == "/")
    {
        documentos.ler(host)
    } else {
        None
    };
    match pagina {
        Some(html) => resposta_impressao(
            tauri::http::StatusCode::OK,
            "text/html; charset=utf-8",
            html.into_bytes(),
        ),
        None => erro_impressao(tauri::http::StatusCode::NOT_FOUND, "não encontrado"),
    }
}

#[cfg(test)]
mod test_impressao_documentos {
    use super::{
        responder_impressao, url_documento_impressao, DocumentosImpressao, RemocaoImpressao,
        MAX_DOCUMENTOS_IMPRESSAO,
    };

    #[test]
    fn url_da_impressao_usa_protocolo_interno_nunca_data_url() {
        let token = "0123456789abcdef0123456789abcdef";
        let url = url_documento_impressao(token);
        assert_eq!(url, "mesa-print://0123456789abcdef0123456789abcdef/index.html");
        assert!(!url.starts_with("data:"), "regressão R4-12: sem data URL: {url}");
        let url_parseada: tauri::Url = url.parse().expect("URL de protocolo customizado válida");
        assert_eq!(url_parseada.scheme(), "mesa-print");
        assert_eq!(url_parseada.host_str(), Some(token));
    }

    #[test]
    fn protocolo_impressao_serve_so_o_token_guardado_e_com_csp_fechado() {
        let documentos = DocumentosImpressao::novo();
        let token = documentos
            .guardar("<html>embrulho</html>".to_string())
            .expect("token aleatório do sistema");
        assert_eq!(token.len(), 32);
        assert!(token.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase()));

        let pedido = tauri::http::Request::builder()
            .uri(url_documento_impressao(&token))
            .body(Vec::new())
            .expect("pedido do protocolo");
        let resposta = responder_impressao(&documentos, pedido);
        assert_eq!(resposta.status(), tauri::http::StatusCode::OK);
        assert_eq!(resposta.body().as_slice(), b"<html>embrulho</html>");
        let csp = resposta
            .headers()
            .get(tauri::http::header::CONTENT_SECURITY_POLICY)
            .and_then(|valor| valor.to_str().ok())
            .expect("CSP da página de impressão");
        assert!(csp.contains("default-src 'none'"), "{csp}");
        assert!(csp.contains("img-src data:"), "{csp}");
        assert!(csp.contains("script-src 'none'"), "{csp}");
        assert_eq!(
            resposta.headers().get(tauri::http::header::X_CONTENT_TYPE_OPTIONS),
            Some(&tauri::http::HeaderValue::from_static("nosniff")),
            "o protocolo nunca deixa o navegador reclassificar o documento"
        );

        documentos.remover(&token);
        let pedido = tauri::http::Request::builder()
            .uri(url_documento_impressao(&token))
            .body(Vec::new())
            .expect("pedido depois da remoção");
        assert_eq!(
            responder_impressao(&documentos, pedido).status(),
            tauri::http::StatusCode::NOT_FOUND,
            "documento efêmero sai do registro depois da captura"
        );
    }


    fn pedido_de(uri: &str) -> tauri::http::Request<Vec<u8>> {
        tauri::http::Request::builder()
            .uri(uri)
            .body(Vec::new())
            .expect("pedido de regressão do protocolo")
    }

    #[test]
    fn protocolo_impressao_exige_get_e_autoridade_limpa_sem_query() {
        let documentos = DocumentosImpressao::novo();
        let token = documentos
            .guardar("<html>embrulho</html>".to_string())
            .expect("token aleatório do sistema");
        let base = url_documento_impressao(&token);

        let post = tauri::http::Request::builder()
            .method(tauri::http::Method::POST)
            .uri(base.as_str())
            .body(Vec::new())
            .expect("pedido POST de regressão");
        let negado = responder_impressao(&documentos, post);
        assert_eq!(negado.status(), tauri::http::StatusCode::METHOD_NOT_ALLOWED);
        assert_eq!(
            negado.headers().get(tauri::http::header::CONTENT_TYPE),
            Some(&tauri::http::HeaderValue::from_static("text/plain; charset=utf-8")),
            "erro 405 é texto puro, nunca HTML sniffado"
        );
        assert_eq!(
            negado.headers().get(tauri::http::header::X_CONTENT_TYPE_OPTIONS),
            Some(&tauri::http::HeaderValue::from_static("nosniff"))
        );

        for uri in [
            format!("mesa-print://u:p@{token}/index.html"),
            format!("mesa-print://{token}:80/index.html"),
            format!("{base}?x=1"),
        ] {
            let negado = responder_impressao(&documentos, pedido_de(&uri));
            assert_eq!(
                negado.status(),
                tauri::http::StatusCode::NOT_FOUND,
                "{uri} não pode endereçar o documento"
            );
            assert_eq!(
                negado.headers().get(tauri::http::header::CONTENT_TYPE),
                Some(&tauri::http::HeaderValue::from_static("text/plain; charset=utf-8")),
                "{uri}"
            );
            assert_eq!(
                negado.headers().get(tauri::http::header::X_CONTENT_TYPE_OPTIONS),
                Some(&tauri::http::HeaderValue::from_static("nosniff")),
                "{uri}"
            );
        }
    }

    #[test]
    fn protocolo_impressao_exige_esquema_mesa_print_mesmo_com_token_guardado() {
        let documentos = DocumentosImpressao::novo();
        let token = documentos
            .guardar("<html>embrulho</html>".to_string())
            .expect("token aleatório do sistema");
        for esquema in ["https", "tauri"] {
            let uri = format!("{esquema}://{token}/index.html");
            assert_eq!(
                responder_impressao(&documentos, pedido_de(&uri)).status(),
                tauri::http::StatusCode::NOT_FOUND,
                "{uri} não pode sair do esquema interno mesa-print"
            );
        }
    }

    #[test]
    fn teto_de_documentos_e_guarda_raii_remove_a_entrada() {
        let documentos = DocumentosImpressao::novo();
        let mut guardas = Vec::new();
        for _ in 0..MAX_DOCUMENTOS_IMPRESSAO {
            let token = documentos
                .guardar("<html>simultâneo</html>".to_string())
                .expect("documento dentro do teto");
            guardas.push(RemocaoImpressao::novo(documentos.clone(), token));
        }
        let erro = documentos
            .guardar("<html>quinto</html>".to_string())
            .expect_err("a quinta página simultânea passa do teto");
        assert!(erro.contains("documentos simultâneos"), "{erro}");
        assert!(erro.contains("no máximo 4"), "{erro}");

        let primeiro = guardas[0].token.clone();
        assert!(documentos.ler(&primeiro).is_some());
        drop(guardas.remove(0));
        assert!(
            documentos.ler(&primeiro).is_none(),
            "o Drop da guarda remove a entrada mesmo sem o caminho feliz"
        );
    }

    #[test]
    fn protocolo_impressao_recusa_host_desconhecido_malformado_e_caminho_fora_do_indice() {
        let documentos = DocumentosImpressao::novo();
        for uri in [
            "mesa-print://00000000000000000000000000000000/index.html",
            "mesa-print://0123456789abcdef0123456789abcde/index.html",
            "mesa-print://0123456789abcdef0123456789abcdef/outra.html",
        ] {
            let pedido = tauri::http::Request::builder()
                .uri(uri)
                .body(Vec::new())
                .expect("pedido de recusa");
            assert_eq!(
                responder_impressao(&documentos, pedido).status(),
                tauri::http::StatusCode::NOT_FOUND,
                "{uri}"
            );
        }
    }
}
