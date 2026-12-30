//! Fronteiras compartilhadas dos protocolos customizados `mesa-ggb` e
//! `mesa-activity`: validação da autoridade canônica recebida pelo handler
//! (o wry reverte o workaround do Windows antes de chamar o Rust) e o
//! prelude mínimo que tenta cortar as bridges do Tauri em documentos de
//! conteúdo não confiável. O prelude é defesa em profundidade até a child
//! webview isolada; ele não substitui CSP nem o spike de isolamento.

use tauri::http::Uri;

/// Prelude mínimo, sempre inserido pelo host antes do HTML servido. Cada
/// passo tem `try/catch`: algumas bridges são não configuráveis conforme o
/// webview, e `postMessage` precisa continuar intacto para a ponte do quadro.
/// Por isso o lockdown também mata a bridge subjacente (`chrome.webview` e
/// `webkit.messageHandlers.ipc`): o `window.ipc` congelado do wry consulta
/// essa cadeia a cada chamada. `postMessage` e
/// `postMessageWithAdditionalObjects` são sombreados na instância e no
/// prototype (`Object.getPrototypeOf`, quando configurável/gravável) — método
/// herdado não escapa por `.call(objeto, …)`; descriptor não
/// configurável/não gravável continua documentado como limite da defesa em
/// profundidade (a ACL local/remote e a CSP seguem fechando a invocação). O
/// iframe filho `about:blank` síncrono continua sendo mitigação residual até
/// o spike `Duet-1` opção 1 (child webview sem capability).
pub const TAURI_LOCKDOWN_HTML: &str = r##"<script data-mesa-tauri-lockdown="1">(()=>{'use strict';try{if(window.__MESA_TAURI_LOCKDOWN__===true)return;Object.defineProperty(window,'__MESA_TAURI_LOCKDOWN__',{value:true,writable:false,configurable:false});}catch(e){}
const morto=function(){throw new Error('bridge do Tauri indisponível neste documento');};
const neutro=function(alvo,nome){try{if(!alvo)return;const d=Object.getOwnPropertyDescriptor(alvo,nome);if(!d)return;if(d.configurable){Object.defineProperty(alvo,nome,{value:undefined,writable:false,configurable:false});}else if(d.writable){alvo[nome]=undefined;}}catch(e){}};
const metodoMorto=function(alvo,nome){try{if(!alvo)return;const d=Object.getOwnPropertyDescriptor(alvo,nome);if(d&&d.configurable){Object.defineProperty(alvo,nome,{value:morto,writable:false,configurable:false});}else if(d&&d.writable){alvo[nome]=morto;}else if(!d){Object.defineProperty(alvo,nome,{value:morto,writable:false,configurable:false});}}catch(e){}};
const protoMorto=function(alvo,nomes){for(const nome of nomes){try{if(!alvo)continue;const proto=Object.getPrototypeOf(alvo);if(!proto)continue;const d=Object.getOwnPropertyDescriptor(proto,nome);if(!d)continue;if(d.configurable){Object.defineProperty(proto,nome,{value:morto,writable:false,configurable:false});}else if(d.writable){proto[nome]=morto;}}catch(e){}}};
try{const interno=window.__TAURI_INTERNALS__;neutro(window,'__TAURI__');neutro(window,'__TAURI_INTERNALS__');if(interno){for(const nome of ['invoke','ipc','postMessage','convertFileSrc','runCallback'])metodoMorto(interno,nome);}}catch(e){}
try{const ipc=window.ipc;neutro(window,'ipc');if(ipc)metodoMorto(ipc,'postMessage');}catch(e){}
try{const chrome=window.chrome;const webview=chrome&&chrome.webview;if(webview){metodoMorto(webview,'postMessage');metodoMorto(webview,'postMessageWithAdditionalObjects');protoMorto(webview,['postMessage','postMessageWithAdditionalObjects']);metodoMorto(webview,'addEventListener');metodoMorto(webview,'removeEventListener');}if(chrome)neutro(chrome,'webview');}catch(e){}
try{const webkit=window.webkit;const handlers=webkit&&webkit.messageHandlers;const manipulador=handlers&&handlers.ipc;if(manipulador){metodoMorto(manipulador,'postMessage');metodoMorto(manipulador,'postMessageWithAdditionalObjects');protoMorto(manipulador,['postMessage','postMessageWithAdditionalObjects']);}if(handlers)neutro(handlers,'ipc');if(webkit)neutro(webkit,'messageHandlers');neutro(window,'webkit');}catch(e){}
})();</script>"##;

/// Autoridade canônica sem userinfo nem porta, ou `None` fora do esquema ou
/// com userinfo/porta. O fragmento (`#…`) é descartado já no parse de
/// `http::Uri` e nunca chega à autoridade; a igualdade entre `Authority::as_str`
/// e `Authority::host` é a prova estrita da forma canônica, porque `host` não
/// inclui userinfo nem porta.
pub fn autoridade_custom<'a>(uri: &'a Uri, esquema: &str) -> Option<&'a str> {
    if uri.scheme_str() != Some(esquema) {
        return None;
    }
    let autoridade = uri.authority()?;
    (autoridade.as_str() == autoridade.host()).then_some(autoridade.as_str())
}

/// A autoridade canônica é exatamente a esperada, byte a byte e minúscula.
pub fn autoridade_custom_canonica(uri: &Uri, esquema: &str, esperada: &str) -> bool {
    autoridade_custom(uri, esquema) == Some(esperada)
}

/// Posição logo depois do doctype inicial, preservando a declaração para
/// não derrubar o documento legítimo para quirks mode; sem doctype, zero.
/// O BOM UTF-8 (`U+FEFF`) e espaços iniciais antes do doctype são
/// preservados antes do prelude.
fn depois_doctype(html: &str) -> usize {
    let sem_bom = html.strip_prefix('\u{feff}').unwrap_or(html);
    let inicio = html.len() - sem_bom.trim_start().len();
    let resto = &html[inicio..];
    let prefixo = resto.get(..9).unwrap_or("");
    if prefixo.len() < 9 || !prefixo.eq_ignore_ascii_case("<!doctype") {
        return 0;
    }
    resto.find('>').map(|fim| inicio + fim + 1).unwrap_or(0)
}

/// O documento servido com `prelude` antes de qualquer marca de conteúdo,
/// depois do doctype quando ele existe (ou no byte zero). Inserir assim não
/// depende de parsear HTML arbitrário para achar `<head>` real. O prelude
/// precisa ser HTML curto e confiável do host — nunca conteúdo do renderer.
pub fn html_com_prelude(html: &str, prelude: &str) -> Vec<u8> {
    let pos = depois_doctype(html);
    let mut saida = Vec::with_capacity(html.len() + prelude.len());
    saida.extend_from_slice(html[..pos].as_bytes());
    saida.extend_from_slice(prelude.as_bytes());
    saida.extend_from_slice(html[pos..].as_bytes());
    saida
}

/// O documento servido com o prelude antes de qualquer marca de conteúdo.
/// Inserir depois do doctype (ou no byte zero) garante ordem mesmo quando o
/// HTML cru tem `<head>` falso em comentário: não dependemos de parsear o
/// documento arbitrário para encontrar a tag real.
pub fn html_com_lockdown_tauri(html: &str) -> Vec<u8> {
    html_com_prelude(html, TAURI_LOCKDOWN_HTML)
}

#[cfg(test)]
mod testes_protocolo_custom {
    use super::{autoridade_custom, autoridade_custom_canonica, html_com_lockdown_tauri};

    fn uri(texto: &str) -> tauri::http::Uri {
        texto.parse().expect("uri de teste")
    }

    #[test]
    fn autoridade_exige_esquema_host_sem_credencial_porta_e_descarta_fragmento() {
        assert!(autoridade_custom_canonica(&uri("mesa-ggb://app/ggb.html"), "mesa-ggb", "app"));
        for bruta in [
            "mesa-ggb://evil/ggb.html",
            "mesa-ggb://user@app/ggb.html",
            "mesa-ggb://app:443/ggb.html",
            "https://app/ggb.html",
            "mesa-ggb://evil/ggb.html#hash",
            "mesa-ggb://user@app/ggb.html#hash",
            "mesa-ggb://app:443/ggb.html#hash",
            "https://app/ggb.html#hash",
        ] {
            assert!(!autoridade_custom_canonica(&uri(bruta), "mesa-ggb", "app"), "{bruta}");
        }
        let com_fragmento = uri("mesa-ggb://app/ggb.html#hash");
        assert_eq!(com_fragmento.to_string(), "mesa-ggb://app/ggb.html", "http::Uri descarta o fragmento no parse");
        assert_eq!(com_fragmento.path(), "/ggb.html");
        assert!(autoridade_custom_canonica(&com_fragmento, "mesa-ggb", "app"), "fragmento descartado preserva a autoridade canônica");
        assert_eq!(autoridade_custom(&uri("mesa-activity://act-abc--v2/index.html"), "mesa-activity"), Some("act-abc--v2"));
    }

    #[test]
    fn lockdown_sombra_postmessage_e_additional_objects_na_instancia_e_no_prototipo() {
        for marcador in [
            "postMessageWithAdditionalObjects",
            "Object.getPrototypeOf",
            "protoMorto",
        ] {
            assert!(super::TAURI_LOCKDOWN_HTML.contains(marcador), "marcador ausente: {marcador}");
        }
    }

    #[test]
    fn lockdown_entra_depois_do_doctype_e_antes_do_conteudo() {
        let html = html_com_lockdown_tauri("<!doctype html><html><head><script>1</script></head></html>");
        let texto = String::from_utf8(html).unwrap();
        assert!(texto.starts_with("<!doctype html><script data-mesa-tauri-lockdown"));
        assert!(texto.find("data-mesa-tauri-lockdown").unwrap() < texto.find("<script>1</script>").unwrap());
        let cru = String::from_utf8(html_com_lockdown_tauri("<html><body>x</body></html>")).unwrap();
        assert!(cru.starts_with("<script data-mesa-tauri-lockdown"));
        let unicode = String::from_utf8(html_com_lockdown_tauri("áéíóúçãõ<html><body>x</body></html>")).unwrap();
        assert!(unicode.starts_with("<script data-mesa-tauri-lockdown"), "html não ASCII não pode derrubar a resposta");
    }

    #[test]
    fn lockdown_preserva_doctype_maiusculo_espacos_e_bom_e_entra_no_inicio_sem_doctype() {
        for (html, prefixo) in [
            (
                "<!DOCTYPE html><html><head><script>1</script></head></html>",
                "<!DOCTYPE html><script data-mesa-tauri-lockdown",
            ),
            (
                "  \n\t<!doctype html><html><body>x</body></html>",
                "  \n\t<!doctype html><script data-mesa-tauri-lockdown",
            ),
            (
                "\u{feff}<!DOCTYPE html><html><body>x</body></html>",
                "\u{feff}<!DOCTYPE html><script data-mesa-tauri-lockdown",
            ),
            (
                "\u{feff} \n<!doctype html><html><body>x</body></html>",
                "\u{feff} \n<!doctype html><script data-mesa-tauri-lockdown",
            ),
        ] {
            let texto = String::from_utf8(html_com_lockdown_tauri(html)).unwrap();
            assert!(texto.starts_with(prefixo), "{html:?} -> {texto:?}");
            let lockdown = texto.find("<script data-mesa-tauri-lockdown").unwrap();
            assert!(texto[..lockdown].to_ascii_lowercase().ends_with("<!doctype html>"), "{html:?} -> {texto:?}");
            assert!(lockdown < texto.find("<html>").unwrap(), "{html:?} -> {texto:?}");
        }
        for html in [
            "<html><body>x</body></html>",
            " \n\t<html><body>x</body></html>",
            "\u{feff}<html><body>x</body></html>",
        ] {
            let texto = String::from_utf8(html_com_lockdown_tauri(html)).unwrap();
            assert!(texto.starts_with("<script data-mesa-tauri-lockdown"), "{html:?} -> {texto:?}");
            assert!(texto.find("<script data-mesa-tauri-lockdown").unwrap() < texto.find("<html>").unwrap(), "{html:?} -> {texto:?}");
        }
    }
}
