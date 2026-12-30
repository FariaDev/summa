//! Geração do PDF do material da aba Livre (B.11 D2): a janela Electron
//! oculta do fiel imprimia com `printToPDF` (`desk/material-pdf.cjs`);
//! aqui uma janela escondida do porte carrega a página de impressão fiel
//! (`material-print.html`, que usa o mesmo `template.mjs` do renderer).
//! No macOS a página alta é paginada por recorte (`re W n`) do stream
//! único; no Windows o WebView2 e no Linux o WebKitGTK imprimem a PDF.

use serde_json::Value;
use std::time::Duration;

/// Rótulo da janela escondida da impressão do material (distinto do da
/// Mesa: as duas podem existir sem colidir).
pub const ROTULO_JANELA: &str = "summa-material-impressao";
/// Teto de caracteres do Markdown do material (o do host fiel:
/// `core.maxDraftChars()` em `material-pdf.cjs:64`, comparado contra
/// `markdown.length` — unidades UTF-16, não escalares Unicode).
pub const MAXIMO_CARACTERES: usize = 262_144;
/// Teto de bytes do Markdown do material (o fiel: 4x o teto de caracteres,
/// `material-pdf.cjs:65`).
pub const MAXIMO_BYTES: usize = MAXIMO_CARACTERES * 4;
/// Janela escondida em px CSS (794×1123 da fiel): a captura alta do
/// WKWebView sai 1 unidade = 1 px CSS; a conversão para pt é ×72/96.
const LARGURA_FOLHA_PX: f64 = 794.0;
const ALTURA_JANELA_PX: f64 = 1123.0;
/// Folha A4 em pt, igual ao MediaBox medido da fiel (594,96×841,92 pt do
/// `printToPDF` A4; decisão nº 37 — antes o porte emitia 794×1123 pt,
/// tratando px CSS como pt).
const LARGURA_FOLHA_PT: f64 = 594.96;
const ALTURA_FOLHA_PT: f64 = 841.92;
/// Escala px CSS → pt (96 dpi → 72 dpi).
const ESCALA_PX_PARA_PT: f64 = 0.75;
/// Esperas dos passos da janela escondida (carga, render, PDF).
const ESPERA_CARGA: Duration = Duration::from_secs(30);
const ESPERA_PRONTO: Duration = Duration::from_secs(20);
const ESPERA_RENDER: Duration = Duration::from_secs(60);
const ESPERA_PDF: Duration = Duration::from_secs(60);
const INTERVALO: Duration = Duration::from_millis(120);

/// O script que dispara o render na página de impressão com a carga útil
/// embutida como literal JSON (o `serde_json` escapa aspas e controles; os
/// separadores U+2028/U+2029 viram `\\u2028`/`\\u2029` para o literal ser
/// JS válido em qualquer motor).
pub fn script_gerar(carga: &Value) -> String {
    let texto = serde_json::to_string(carga).unwrap_or_else(|_| "{}".to_string());
    let texto = texto.replace('\u{2028}', "\\u2028").replace('\u{2029}', "\\u2029");
    format!("window.__summaGerarMaterialPdf({texto});")
}

/// Traduz o resultado da página em retorno do comando (sem os bytes):
/// falha reportada volta como está; transbordo bloqueia como `OVERFLOW`,
/// como no `material-pdf.cjs` fiel.
pub fn traduzir_resultado(texto: &str) -> Result<Value, String> {
    let valor: Value = serde_json::from_str(texto).map_err(|erro| {
        format!(
            "casca_material_gerar_pdf: recebido resultado da página {texto:?}; \
             esperado JSON do render do material: {erro}"
        )
    })?;
    if valor.get("ok").and_then(Value::as_bool) != Some(true) {
        return Ok(valor);
    }
    let transbordos = valor.get("transbordos").cloned().unwrap_or_else(|| Value::Array(vec![]));
    if transbordos.as_array().is_some_and(|lista| !lista.is_empty()) {
        return Ok(serde_json::json!({
            "ok": false,
            "codigo": "OVERFLOW",
            "diagnosticos": valor.get("diagnosticos").cloned().unwrap_or_else(|| Value::Array(vec![])),
            "transbordos": transbordos,
        }));
    }
    Ok(valor)
}

/// Valida o pedido antes de abrir janela: Markdown presente e dentro dos
/// dois tetos fiéis (`material-pdf.cjs:192-195`) — só espaços (o `trim` da
/// fiel, que também apara U+FEFF) recusa como vazio antes dos tetos; o teto
/// de caracteres conta unidades UTF-16 como o `markdown.length` fiel e o de
/// bytes conta bytes UTF-8, cada um com o seu limite na mensagem.
pub fn validar_pedido(markdown: &str) -> Result<(), String> {
    if markdown
        .trim_matches(|c: char| c.is_whitespace() || c == '\u{FEFF}')
        .is_empty()
    {
        return Err(
            "casca_material_gerar_pdf: recebido Markdown vazio; esperado conteúdo não vazio."
                .to_string(),
        );
    }
    let caracteres = markdown.encode_utf16().count();
    if caracteres > MAXIMO_CARACTERES {
        return Err(format!(
            "casca_material_gerar_pdf: recebido Markdown de {caracteres} caracteres; esperado no máximo {MAXIMO_CARACTERES}."
        ));
    }
    if markdown.len() > MAXIMO_BYTES {
        return Err(format!(
            "casca_material_gerar_pdf: recebido Markdown de {} bytes; esperado no máximo {MAXIMO_BYTES}.",
            markdown.len()
        ));
    }
    Ok(())
}

#[cfg(target_os = "macos")]
mod nativo {
    use super::*;
    use objc2::runtime::AnyObject;
    use objc2::{msg_send, MainThreadMarker};
    use objc2_foundation::{NSError, NSString};
    use objc2_web_kit::{WKPDFConfiguration, WKWebView};
    use std::ffi::CStr;
    use std::sync::mpsc;
    use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};
    use block2::RcBlock;

    /// Copia o texto de um resultado JS (NSString) sem reter o objeto.
    fn texto_de_resultado(objeto: *mut AnyObject) -> Option<String> {
        if objeto.is_null() {
            return None;
        }
        unsafe {
            let cstr: *const std::ffi::c_char = msg_send![objeto, UTF8String];
            if cstr.is_null() {
                return None;
            }
            Some(CStr::from_ptr(cstr).to_string_lossy().into_owned())
        }
    }

    /// Avalia um script que devolve texto na janela escondida.
    fn avaliar_texto(janela: &tauri::WebviewWindow, script: &str) -> Option<String> {
        let (enviar, receber) = mpsc::channel::<Option<String>>();
        let enviar = std::sync::Mutex::new(Some(enviar));
        let script_txt = script.to_string();
        let _ = janela.with_webview(move |webview| {
            let script_ns = NSString::from_str(&script_txt);
            let wk: &WKWebView = unsafe { &*webview.inner().cast::<WKWebView>() };
            let bloco = RcBlock::new(move |resultado: *mut AnyObject, _erro: *mut NSError| {
                let texto = texto_de_resultado(resultado);
                if let Some(canal) = enviar.lock().ok().and_then(|mut guarda| guarda.take()) {
                    let _ = canal.send(texto);
                }
            });
            unsafe {
                wk.evaluateJavaScript_completionHandler(&script_ns, Some(&*bloco));
            }
        });
        receber.recv_timeout(Duration::from_secs(10)).ok().flatten()
    }

    /// Espera a carga da página terminar (o laço `isLoading` da impressão
    /// da Mesa), com o teto da costura.
    fn esperar_carga(janela: &tauri::WebviewWindow) -> Result<(), String> {
        let inicio = std::time::Instant::now();
        loop {
            if inicio.elapsed() > ESPERA_CARGA {
                return Err(
                    "casca_material_gerar_pdf: a página de impressão não carregou a tempo."
                        .to_string(),
                );
            }
            let (enviar_carga, receber_carga) = mpsc::channel::<bool>();
            let _ = janela.with_webview(move |webview| {
                let wk: &WKWebView = unsafe { &*webview.inner().cast::<WKWebView>() };
                let _ = enviar_carga.send(unsafe { wk.isLoading() });
            });
            let carregando = receber_carga.recv_timeout(Duration::from_secs(5)).unwrap_or(true);
            if !carregando {
                return Ok(());
            }
            std::thread::sleep(INTERVALO);
        }
    }

    /// Espera a página sinalizar `__summaMaterialPronto` (módulo e estilos
    /// prontos para renderizar).
    fn esperar_pronto(janela: &tauri::WebviewWindow) -> Result<(), String> {
        let inicio = std::time::Instant::now();
        loop {
            if inicio.elapsed() > ESPERA_PRONTO {
                return Err(
                    "casca_material_gerar_pdf: a página de impressão não ficou pronta a tempo."
                        .to_string(),
                );
            }
            let pronto = avaliar_texto(janela, "window.__summaMaterialPronto ? 'sim' : 'nao'");
            if pronto.as_deref() == Some("sim") {
                return Ok(());
            }
            std::thread::sleep(INTERVALO);
        }
    }

    /// Script do render no macOS: marca o documento para suprimir a barra
    /// de rolagem no layout de tela (onde `createPDFWithConfiguration:`
    /// captura), impedindo que `AppleShowScrollBars=Always` encolha a
    /// viewport CSS de 794 px e desloque a margem esquerda do PDF.
    fn script_gerar_macos(carga: &Value) -> String {
        format!(
            "document.documentElement.dataset.semBarraRolagem = '';{}",
            script_gerar(carga)
        )
    }

    /// Dispara o render (sem esperar o retorno: o resultado volta como
    /// texto em `window.__summaMaterialResultado`).
    fn disparar_render(janela: &tauri::WebviewWindow, carga: &Value) {
        let script_txt = script_gerar_macos(carga);
        let _ = janela.with_webview(move |webview| {
            let script = NSString::from_str(&script_txt);
            let wk: &WKWebView = unsafe { &*webview.inner().cast::<WKWebView>() };
            unsafe {
                wk.evaluateJavaScript_completionHandler(&script, None::<&block2::DynBlock<dyn Fn(*mut AnyObject, *mut NSError)>>);
            }
        });
    }

    /// Busca o resultado do render até a página publicá-lo.
    fn esperar_resultado(janela: &tauri::WebviewWindow) -> Result<String, String> {
        let inicio = std::time::Instant::now();
        loop {
            if inicio.elapsed() > ESPERA_RENDER {
                return Err(
                    "casca_material_gerar_pdf: o render do material não terminou a tempo."
                        .to_string(),
                );
            }
            let texto = avaliar_texto(janela, "window.__summaMaterialResultado || ''");
            if let Some(texto) = texto.filter(|t| !t.is_empty()) {
                return Ok(texto);
            }
            std::thread::sleep(INTERVALO);
        }
    }



    /// Gera o PDF da página já renderizada e medida, paginado em
    /// folhas A4: o `createPDFWithConfiguration:` do WKWebView captura o
    /// documento inteiro num retângulo só (medido na prova D2D3), mas o
    /// resultado é uma página alta única em px CSS como pt — e a operação
    /// de impressão do AppKit paginava A4, porém saía em branco nesta
    /// janela. Então o PDF alto é fatiado aqui: cada folha vira uma
    /// página A4 em pt (594,96×841,92, como o `printToPDF` fiel) com cópia
    /// do stream escalada (×72/96) e deslocada sob recorte (`re W n`) da
    /// caixa cheia, compartilhando fontes e recursos. Os cortes caem nas
    /// bordas dos elementos (ver `medir_folhas`).
    fn criar_pdf(janela: &tauri::WebviewWindow) -> Result<Vec<u8>, String> {
        let Folhas { alto: altura, folhas } = medir_folhas(janela)?;
        let alto = criar_fatia(janela, 0.0, altura)?;
        let bytes = paginar_pdf(&alto, &folhas)?;
        diag!(
            "[casca-material-pdf] folhas={} bytes={}",
            folhas.len(),
            bytes.len()
        );
        Ok(bytes)
    }

    /// Um trecho da página alta (`y`, altura `h`) e a distância do topo da
    /// folha onde ele cai (`em`), tudo em px CSS.
    #[derive(Clone, Copy, Debug, serde::Deserialize)]
    struct Trecho {
        y: f64,
        h: f64,
        em: f64,
    }

    /// A altura a capturar e os trechos de cada folha: conteúdo e, nos
    /// modelos, cabeçalho e rodapé.
    #[derive(Debug, serde::Deserialize)]
    struct Folhas {
        alto: f64,
        folhas: Vec<Vec<Trecho>>,
    }

    /// Os cortes saem da página (`material-folhas.mjs`): nenhuma questão,
    /// parágrafo ou linha de tabela partida, e o gabarito em folha nova
    /// quando pedido. Sem resposta válida é erro: um palpite aqui poderia
    /// entregar o PDF cortado.
    fn medir_folhas(janela: &tauri::WebviewWindow) -> Result<Folhas, String> {
        let texto = avaliar_texto(janela, "window.__summaMedirFolhas()").unwrap_or_default();
        ler_folhas(&texto)
    }

    fn ler_folhas(texto: &str) -> Result<Folhas, String> {
        let lido = serde_json::from_str::<Folhas>(texto).ok().filter(|f| {
            f.alto > 0.0 && !f.folhas.is_empty() && f.folhas.iter().all(|t| !t.is_empty())
        });
        lido.ok_or_else(|| {
            format!(
                "casca_material_gerar_pdf: recebida a medida das folhas {texto:?}; \
                 esperado {{alto, folhas: [[{{y, h, em}}]]}} com ao menos uma folha."
            )
        })
    }

    /// Uma página do documento via `createPDFWithConfiguration:` com o
    /// retângulo pedido (origem `y`, altura dada).
    fn criar_fatia(janela: &tauri::WebviewWindow, y: f64, altura: f64) -> Result<Vec<u8>, String> {
        let (enviar, receber) = mpsc::channel::<Result<Vec<u8>, String>>();
        let enviar = std::sync::Mutex::new(Some(enviar));
        let _ = janela.with_webview(move |webview| {
            let wk: &WKWebView = unsafe { &*webview.inner().cast::<WKWebView>() };
            let mtm = MainThreadMarker::new().expect("createPDF na thread principal");
            let configuracao = unsafe { WKPDFConfiguration::new(mtm) };
            let retangulo = objc2_core_foundation::CGRect::new(
                objc2_core_foundation::CGPoint::new(0.0, y),
                objc2_core_foundation::CGSize::new(LARGURA_FOLHA_PX, altura),
            );
            unsafe {
                configuracao.setRect(retangulo);
            }
            let bloco = RcBlock::new(move |dados: *mut objc2_foundation::NSData, erro: *mut NSError| {
                let resultado = if !erro.is_null() {
                    Err(format!(
                        "casca_material_gerar_pdf: o WebKit recusou gerar o PDF: {}",
                        texto_erro(erro)
                    ))
                } else {
                    Ok(copiar_dados(dados))
                };
                if let Some(canal) = enviar.lock().ok().and_then(|mut guarda| guarda.take()) {
                    let _ = canal.send(resultado);
                }
            });
            unsafe {
                wk.createPDFWithConfiguration_completionHandler(Some(&configuracao), &*bloco);
            }
        });
        let bytes = receber
            .recv_timeout(ESPERA_PDF)
            .map_err(|_| "casca_material_gerar_pdf: o WebKit não devolveu o PDF a tempo.".to_string())??;
        if !bytes.starts_with(b"%PDF-") {
            return Err(format!(
                "casca_material_gerar_pdf: recebido PDF de {} bytes sem a assinatura %PDF-; \
                 esperado um PDF válido do WebKit.",
                bytes.len()
            ));
        }
        Ok(bytes)
    }

    /// Um objeto de PDF fatiado: o id e o corpo entre `obj` e `endobj`
    /// (o stream, quando há, fica dentro do corpo, byte a byte).
    struct ObjetoPdf {
        id: u32,
        corpo: Vec<u8>,
    }

    /// Pagina o PDF alto único em folhas A4 pt: para cada folha, uma
    /// página nova cujo stream é uma cópia do original com a escala
    /// (×72/96, px CSS → pt) e o deslocamento da fatia num `cm` no começo
    /// (as fontes continuam compartilhadas via `/Resources`; o stream de
    /// operadores é pequeno e comprimido). Os cortes vêm de
    /// `medir_folhas` em coordenadas CSS (origem no topo); no PDF a
    /// origem é embaixo, então a folha de topo é a última faixa de Y.
    /// Cada folha ocupa a caixa A4 cheia (594,96×841,92 pt, como a fiel),
    /// com o conteúdo recuado pela margem de topo do `@page`.
    fn paginar_pdf(alto: &[u8], folhas: &[Vec<Trecho>]) -> Result<Vec<u8>, String> {
        let mut objetos = analisar_objetos(alto)?;
        let id_pagina = encontrar_objeto(&objetos, b"/Type /Page ")
            .or_else(|| encontrar_objeto(&objetos, b"/Type/Page "))
            .ok_or_else(|| "casca_material_gerar_pdf: PDF alto sem página.".to_string())?;
        let id_paginas_antigo = encontrar_objeto(&objetos, b"/Type /Pages")
            .ok_or_else(|| "casca_material_gerar_pdf: PDF alto sem o nó /Pages.".to_string())?;
        let pagina = objetos
            .iter()
            .find(|o| o.id == id_pagina)
            .ok_or_else(|| "casca_material_gerar_pdf: página sumiu ao fatiar.".to_string())?;
        let altura_total = ler_mediabox_altura(&pagina.corpo)
            .ok_or_else(|| "casca_material_gerar_pdf: MediaBox da página não lido.".to_string())?;
        let id_conteudo = ler_referencia_apos(&pagina.corpo, b"/Contents ")
            .ok_or_else(|| "casca_material_gerar_pdf: /Contents da página não lido.".to_string())?;
        let mut catalogo = 0u32;
        let mut info = 0u32;
        for objeto in &objetos {
            if buscar(&objeto.corpo, b"/Type /Catalog").is_some() {
                catalogo = objeto.id;
            }
            if buscar(&objeto.corpo, b"/Producer").is_some() {
                info = objeto.id;
            }
        }
        if catalogo == 0 {
            return Err("casca_material_gerar_pdf: PDF alto sem catálogo.".to_string());
        }
        let corpo_pagina = pagina.corpo.clone();
        let corpo_conteudo = objetos
            .iter()
            .find(|o| o.id == id_conteudo)
            .map(|o| o.corpo.clone())
            .ok_or_else(|| "casca_material_gerar_pdf: stream de conteúdo sumiu ao fatiar.".to_string())?;
        let (stream_cru, comprimido) = extrair_stream(&corpo_conteudo)?;
        let stream_plano = if comprimido {
            descomprimir_zlib(&stream_cru)?
        } else {
            stream_cru
        };
        objetos.retain(|o| o.id != id_pagina && o.id != id_paginas_antigo && o.id != id_conteudo);
        let mut proximo_id = objetos.iter().map(|o| o.id).max().unwrap_or(0) + 1;
        let mut ids_paginas: Vec<u32> = Vec::new();
        for trechos in folhas {
            let mut corpo_stream: Vec<u8> = Vec::new();
            for trecho in trechos {
                /* Coordenadas do PDF alto: origem embaixo, unidades px CSS. O
                   topo do trecho cai a `em` px do topo da folha; daí sai a
                   translação `delta_y` que soma ao `f` escalado de cada `cm`. */
                let base_px = altura_total as f64 - trecho.y - trecho.h;
                let delta_y = ALTURA_FOLHA_PT - ESCALA_PX_PARA_PT * (trecho.em + trecho.h + base_px);
                /* Cópia do stream sob o recorte da caixa A4 e o do próprio trecho
                   (sem ele, o fim de uma folha aparece na margem da outra) e um `cm` no começo dela:
                   vale para o texto e para o que o Quartz desenha sem `cm`
                   próprio (bordas, quadros, recortes). O `q`/`Q` impede que o
                   recorte de um trecho esconda o seguinte. */
                corpo_stream.extend_from_slice(format!(
                    "q\n0 0 {largura} {} re W n\n0 {} {largura} {} re W n\n{escala} 0 0 {escala} 0 {} cm\n",
                    formatar_numero(ALTURA_FOLHA_PT),
                    formatar_numero(delta_y + ESCALA_PX_PARA_PT * base_px),
                    formatar_numero(ESCALA_PX_PARA_PT * trecho.h),
                    formatar_numero(delta_y),
                    largura = formatar_numero(LARGURA_FOLHA_PT),
                    escala = formatar_numero(ESCALA_PX_PARA_PT)
                ).as_bytes());
                corpo_stream.extend_from_slice(&stream_plano);
                corpo_stream.extend_from_slice(b"\nQ\n");
            }
            let corpo_stream_final = if comprimido {
                let comprimido_folha = comprimir_zlib(&corpo_stream)?;
                let mut corpo = format!(
                    "<< /Length {} /Filter /FlateDecode >>\nstream\n",
                    comprimido_folha.len()
                )
                .into_bytes();
                corpo.extend_from_slice(&comprimido_folha);
                corpo.extend_from_slice(b"endstream");
                corpo
            } else {
                let mut corpo =
                    format!("<< /Length {} >>\nstream\n", corpo_stream.len()).into_bytes();
                corpo.extend_from_slice(&corpo_stream);
                corpo.extend_from_slice(b"endstream");
                corpo
            };
            let id_stream_folha = proximo_id;
            proximo_id += 1;
            objetos.push(ObjetoPdf { id: id_stream_folha, corpo: corpo_stream_final });
            let mut corpo_folha = substituir_mediabox(&corpo_pagina);
            corpo_folha = substituir_fora_de_stream(
                &corpo_folha,
                &format!("/Contents {id_conteudo} 0 R").into_bytes(),
                &format!("/Contents {id_stream_folha} 0 R").into_bytes(),
            );
            corpo_folha = substituir_fora_de_stream(
                &corpo_folha,
                &format!("/Parent {id_paginas_antigo} 0 R").into_bytes(),
                b"/Parent 4294967295 0 R",
            );
            let id_folha = proximo_id;
            proximo_id += 1;
            ids_paginas.push(id_folha);
            objetos.push(ObjetoPdf { id: id_folha, corpo: corpo_folha });
        }
        let id_paginas = proximo_id;
        let criancas = ids_paginas
            .iter()
            .map(|id| format!("{id} 0 R"))
            .collect::<Vec<_>>()
            .join(" ");
        objetos.push(ObjetoPdf {
            id: id_paginas,
            corpo: format!("<< /Type /Pages /Kids [ {criancas} ] /Count {} >>", ids_paginas.len()).into_bytes(),
        });
        /* O catálogo também apontava para o nó antigo: troca pela
           sentinela junto com os `/Parent` das folhas. */
        let ref_paginas_antigo = format!("/Pages {id_paginas_antigo} 0 R").into_bytes();
        let ref_sentinela = b"/Pages 4294967295 0 R".to_vec();
        for objeto in &mut objetos {
            if buscar(&objeto.corpo, &ref_paginas_antigo).is_some() {
                objeto.corpo = substituir_fora_de_stream(&objeto.corpo, &ref_paginas_antigo, &ref_sentinela);
            }
        }
        for objeto in &mut objetos {
            if buscar(&objeto.corpo, b"4294967295 0 R").is_some() {
                objeto.corpo = substituir_fora_de_stream(
                    &objeto.corpo,
                    b"4294967295 0 R",
                    &format!("{id_paginas} 0 R").into_bytes(),
                );
            }
        }
        let mut cabeca = alto.iter().copied().take_while(|b| *b != b'\n').collect::<Vec<u8>>();
        cabeca.push(b'\n');
        let mut id_trailer: Vec<u8> = Vec::new();
        if let Some(pular) = buscar(alto, b"/ID [") {
            let mut fim = pular;
            while fim < alto.len() && alto[fim] != b']' {
                fim += 1;
            }
            if fim < alto.len() {
                id_trailer = alto[pular..=fim].to_vec();
            }
        }
        montar_pdf(objetos, catalogo, info, &cabeca, &id_trailer)
    }

    /// Os bytes do stream de um corpo e se ele vem FlateDecode. O
    /// `/Length` direto é a fronteira exata (binário pode conter
    /// `endstream`); comprimento indireto ou ausente recusa com nome.
    fn extrair_stream(corpo: &[u8]) -> Result<(Vec<u8>, bool), String> {
        let erro = |m: &str| format!("casca_material_gerar_pdf: {m}");
        let pos_length = buscar(corpo, b"/Length").ok_or_else(|| erro("stream sem /Length."))?;
        let mut i = pos_length + "/Length".len();
        while i < corpo.len() && corpo[i].is_ascii_whitespace() {
            i += 1;
        }
        let mut numero = String::new();
        while i < corpo.len() && corpo[i].is_ascii_digit() {
            numero.push(corpo[i] as char);
            i += 1;
        }
        let comprimento: usize = numero
            .parse()
            .map_err(|_| erro("/Length do stream não é inteiro direto."))?;
        let comprimido = buscar(corpo, b"FlateDecode").is_some();
        let pos_stream = buscar(corpo, b"stream").ok_or_else(|| erro("stream sem início."))?;
        let mut inicio = pos_stream + "stream".len();
        if corpo.get(inicio) == Some(&b'\r') {
            inicio += 1;
        }
        if corpo.get(inicio) == Some(&b'\n') {
            inicio += 1;
        }
        let fim = inicio + comprimento;
        if fim > corpo.len() {
            return Err(erro("stream maior que o objeto."));
        }
        Ok((corpo[inicio..fim].to_vec(), comprimido))
    }

    fn descomprimir_zlib(dados: &[u8]) -> Result<Vec<u8>, String> {
        use std::io::Read;
        let mut saida = Vec::new();
        flate2::read::ZlibDecoder::new(dados)
            .read_to_end(&mut saida)
            .map_err(|e| format!("casca_material_gerar_pdf: stream FlateDecode não abre: {e}"))?;
        Ok(saida)
    }

    fn comprimir_zlib(dados: &[u8]) -> Result<Vec<u8>, String> {
        use std::io::Write;
        let mut encoder = flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::best());
        encoder
            .write_all(dados)
            .map_err(|e| format!("casca_material_gerar_pdf: stream não comprime: {e}"))?;
        encoder
            .finish()
            .map_err(|e| format!("casca_material_gerar_pdf: stream não fecha: {e}"))
    }

    fn formatar_numero(valor: f64) -> String {
        if valor.fract() == 0.0 && valor.abs() <= 9.0e15 {
            return (valor as i64).to_string();
        }
        let bruto = format!("{valor:.5}");
        bruto.trim_end_matches('0').trim_end_matches('.').to_string()
    }

    /// A altura (4º número) do `/MediaBox [0 0 W H]` de um corpo.
    fn ler_mediabox_altura(corpo: &[u8]) -> Option<i64> {
        let mut i = buscar(corpo, b"/MediaBox [")? + b"/MediaBox [".len();
        let mut numeros: Vec<i64> = Vec::new();
        let mut atual = String::new();
        while i < corpo.len() {
            let c = corpo[i];
            if c == b']' {
                break;
            }
            if c.is_ascii_digit() || c == b'-' || c == b'.' {
                atual.push(c as char);
            } else if !atual.is_empty() {
                numeros.push(atual.parse::<f64>().ok()? as i64);
                atual.clear();
                if numeros.len() == 4 {
                    return Some(numeros[3]);
                }
            }
            i += 1;
        }
        if numeros.len() == 3 && !atual.is_empty() {
            return atual.parse::<f64>().ok().map(|v| v as i64);
        }
        None
    }

    /// Troca o `/MediaBox [...]` inteiro do corpo pelo da folha A4 em
    /// pt (594,96×841,92, como a fiel), qualquer que seja o espaçamento
    /// que o WebKit tenha escrito.
    fn substituir_mediabox(corpo: &[u8]) -> Vec<u8> {
        let Some(inicio) = buscar(corpo, b"/MediaBox [") else {
            return corpo.to_vec();
        };
        let Some(rel_fim) = buscar(&corpo[inicio..], b"]") else {
            return corpo.to_vec();
        };
        let fim = inicio + rel_fim + 1;
        let mut saida: Vec<u8> = Vec::with_capacity(corpo.len());
        saida.extend_from_slice(&corpo[..inicio]);
        saida.extend_from_slice(
            format!(
                "/MediaBox [0 0 {} {}]",
                formatar_numero(LARGURA_FOLHA_PT),
                formatar_numero(ALTURA_FOLHA_PT)
            )
            .as_bytes(),
        );
        saida.extend_from_slice(&corpo[fim..]);
        saida
    }

    /// A referência `N 0 R` que segue um marcador (`/Contents 4 0 R`).
    fn ler_referencia_apos(corpo: &[u8], marcador: &[u8]) -> Option<u32> {
        let em = buscar(corpo, marcador)? + marcador.len();
        let mut id: u32 = 0;
        let mut digitos = 0;
        let mut i = em;
        while i < corpo.len() && corpo[i].is_ascii_digit() {
            id = id.saturating_mul(10).saturating_add((corpo[i] - b'0') as u32);
            i += 1;
            digitos += 1;
        }
        if digitos > 0 { Some(id) } else { None }
    }

    /// Monta o PDF final: objetos ordenados, xref clássica e trailer
    /// com o catálogo, o Info e o ID da folha original.
    fn montar_pdf(
        mut objetos: Vec<ObjetoPdf>,
        catalogo: u32,
        info: u32,
        cabeca: &[u8],
        id_trailer: &[u8],
    ) -> Result<Vec<u8>, String> {
        objetos.sort_by_key(|o| o.id);
        let maior = objetos.iter().map(|o| o.id).max().unwrap_or(0);
        let mut saida: Vec<u8> = cabeca.to_vec();
        let mut deslocamentos: Vec<usize> = vec![0; (maior + 1) as usize];
        for objeto in &objetos {
            deslocamentos[objeto.id as usize] = saida.len();
            saida.extend_from_slice(format!("{} 0 obj\n", objeto.id).as_bytes());
            saida.extend_from_slice(&objeto.corpo);
            saida.extend_from_slice(b"\nendobj\n");
        }
        let inicio_xref = saida.len();
        saida.extend_from_slice(format!("xref\n0 {}\n", maior + 1).as_bytes());
        saida.extend_from_slice(b"0000000000 65535 f \n");
        for id in 1..=maior {
            let onde = deslocamentos[id as usize];
            if onde == 0 {
                saida.extend_from_slice(b"0000000000 65535 f \n");
            } else {
                saida.extend_from_slice(format!("{onde:010} 00000 n \n").as_bytes());
            }
        }
        saida.extend_from_slice(b"trailer\n<< ");
        saida.extend_from_slice(format!("/Size {} /Root {} 0 R", maior + 1, catalogo).as_bytes());
        if info > 0 {
            saida.extend_from_slice(format!(" /Info {info} 0 R").as_bytes());
        }
        if !id_trailer.is_empty() {
            /* id_trailer já começa com "/ID". */
            saida.extend_from_slice(b" ");
            saida.extend_from_slice(id_trailer);
        }
        saida.extend_from_slice(b" >>\nstartxref\n");
        saida.extend_from_slice(format!("{inicio_xref}\n%%EOF\n").as_bytes());
        Ok(saida)
    }

    /// Fatiar um PDF do WebKit em objetos: cada `N 0 obj` até o
    /// `endobj` correspondente, pulando os bytes do stream pelo
    /// `/Length` declarado para não confundir conteúdo com sintaxe.
    fn analisar_objetos(bytes: &[u8]) -> Result<Vec<ObjetoPdf>, String> {
        let mut objetos = Vec::new();
        let mut pos = 0usize;
        while let Some(inicio) = achar_cabeca_obj(bytes, pos) {
            let (id, corpo_inicio) = inicio;
            let corpo_fim = fim_do_objeto(bytes, corpo_inicio).ok_or_else(|| {
                format!("casca_material_gerar_pdf: objeto {id} do PDF sem endobj.")
            })?;
            objetos.push(ObjetoPdf {
                id,
                corpo: bytes[corpo_inicio..corpo_fim].to_vec(),
            });
            pos = corpo_fim + 7;
        }
        if objetos.is_empty() {
            return Err("casca_material_gerar_pdf: o PDF do WebKit não tem objetos.".to_string());
        }
        Ok(objetos)
    }

    /// Acha a próxima linha `N 0 obj\n` a partir de `desde`.
    fn achar_cabeca_obj(bytes: &[u8], desde: usize) -> Option<(u32, usize)> {
        let mut i = desde;
        while i + 6 < bytes.len() {
            if i == 0 || bytes[i - 1] == b'\n' {
                let mut j = i;
                let mut id: u32 = 0;
                let mut digitos = 0;
                while j < bytes.len() && bytes[j].is_ascii_digit() {
                    id = id.saturating_mul(10).saturating_add((bytes[j] - b'0') as u32);
                    j += 1;
                    digitos += 1;
                }
                if digitos > 0
                    && bytes.get(j..j + 6) == Some(b" 0 obj".as_slice())
                {
                    let mut corpo = j + 6;
                    if bytes.get(corpo) == Some(&b'\n') {
                        corpo += 1;
                    }
                    return Some((id, corpo));
                }
            }
            i += 1;
        }
        None
    }

    /// O fim do corpo: pula o stream pelo `/Length` quando há um;
    /// senão vai até o próximo `\nendobj`. O `stream` só conta se vier
    /// antes do `endobj` deste objeto (senão é o stream do próximo).
    fn fim_do_objeto(bytes: &[u8], corpo_inicio: usize) -> Option<usize> {
        let resto = &bytes[corpo_inicio..];
        let fim_obj = buscar(resto, b"\nendobj")?;
        if let Some(rel) = buscar(resto, b"stream\n") {
            if rel < fim_obj {
                let stream_em = corpo_inicio + rel;
                let dict = &bytes[corpo_inicio..stream_em];
                let comprimento = ler_inteiro_apos(dict, b"/Length ")?;
                let mut fim_stream = stream_em + 7 + comprimento;
                if bytes.get(fim_stream) == Some(&b'\n') {
                    fim_stream += 1;
                }
                if bytes.get(fim_stream..fim_stream + 9) != Some(b"endstream".as_slice()) {
                    return None;
                }
                return Some(fim_stream + 9);
            }
        }
        Some(corpo_inicio + fim_obj)
    }

    /// O inteiro que segue um marcador ASCII simples (`/Length 916`).
    fn ler_inteiro_apos(bytes: &[u8], marcador: &[u8]) -> Option<usize> {
        let em = buscar(bytes, marcador)? + marcador.len();
        let mut valor: usize = 0;
        let mut digitos = 0;
        let mut i = em;
        while i < bytes.len() && bytes[i].is_ascii_digit() {
            valor = valor.saturating_mul(10).saturating_add((bytes[i] - b'0') as usize);
            i += 1;
            digitos += 1;
        }
        if digitos > 0 { Some(valor) } else { None }
    }

    /// Aplica a função aos trechos fora de `stream…endstream`,
    /// preservando os bytes do stream intactos.
    fn mapear_fora_de_stream(corpo: &[u8], f: impl Fn(&[u8]) -> Vec<u8>) -> Vec<u8> {
        let mut saida: Vec<u8> = Vec::with_capacity(corpo.len());
        let mut pos = 0usize;
        while pos < corpo.len() {
            match buscar(&corpo[pos..], b"stream\n") {
                Some(rel) => {
                    let em = pos + rel;
                    saida.extend_from_slice(&f(&corpo[pos..em]));
                    let fim_stream = match buscar(&corpo[em..], b"endstream") {
                        Some(d) => em + d + 9,
                        None => corpo.len(),
                    };
                    saida.extend_from_slice(&corpo[em..fim_stream]);
                    pos = fim_stream;
                }
                None => {
                    saida.extend_from_slice(&f(&corpo[pos..]));
                    break;
                }
            }
        }
        saida
    }

    /// Substitui um padrão ASCII nos trechos fora de stream.
    fn substituir_fora_de_stream(corpo: &[u8], padrao: &[u8], substituto: &[u8]) -> Vec<u8> {
        mapear_fora_de_stream(corpo, |trecho| {
            let mut saida: Vec<u8> = Vec::with_capacity(trecho.len());
            let mut pos = 0usize;
            while let Some(rel) = buscar(&trecho[pos..], padrao) {
                saida.extend_from_slice(&trecho[pos..pos + rel]);
                saida.extend_from_slice(substituto);
                pos += rel + padrao.len();
            }
            saida.extend_from_slice(&trecho[pos..]);
            saida
        })
    }

    /// Copia os bytes de um `NSData` do WebKit para um `Vec`.
    fn copiar_dados(dados: *mut objc2_foundation::NSData) -> Vec<u8> {
        if dados.is_null() {
            return Vec::new();
        }
        let tamanho: usize = unsafe { msg_send![dados, length] };
        let bruto: *const u8 = unsafe { msg_send![dados, bytes] };
        if bruto.is_null() || tamanho == 0 {
            return Vec::new();
        }
        unsafe { std::slice::from_raw_parts(bruto, tamanho).to_vec() }
    }

    /// O texto da descrição de um `NSError` do WebKit.
    fn texto_erro(erro: *mut NSError) -> String {
        if erro.is_null() {
            return "erro sem descrição".to_string();
        }
        let descricao: *mut AnyObject = unsafe { msg_send![erro, localizedDescription] };
        if descricao.is_null() {
            return "erro sem descrição".to_string();
        }
        let texto: *const NSString = unsafe { msg_send![descricao, UTF8String] };
        if texto.is_null() {
            return "erro sem descrição".to_string();
        }
        unsafe { std::ffi::CStr::from_ptr(texto as *const std::ffi::c_char) }
            .to_string_lossy()
            .into_owned()
    }

    /// Acha uma subsequência de bytes e devolve o deslocamento.
    fn buscar(bytes: &[u8], padrao: &[u8]) -> Option<usize> {
        if padrao.is_empty() || bytes.len() < padrao.len() {
            return None;
        }
        bytes.windows(padrao.len()).position(|janela| janela == padrao)
    }

    /// O primeiro objeto cujo corpo contém o marcador.
    fn encontrar_objeto(objetos: &[ObjetoPdf], marcador: &[u8]) -> Option<u32> {
        objetos
            .iter()
            .find(|o| buscar(&o.corpo, marcador).is_some())
            .map(|o| o.id)
    }


    fn fechar(app: &AppHandle) {
        if let Some(janela) = app.get_webview_window(ROTULO_JANELA) {
            let _ = janela.close();
        }
    }

    /// O fluxo completo: janela escondida -> página pronta -> render ->
    /// medição -> `createPDF` (ou o bloqueio que a página reportou).
    pub fn gerar(app: &AppHandle, carga: Value) -> Result<Value, String> {
        if app.get_webview_window(ROTULO_JANELA).is_some() {
            return Err(
                "casca_material_gerar_pdf: já há uma impressão de material em andamento."
                    .to_string(),
            );
        }
        /* Mesmo perfil da principal na base isolada (fix-isolamento). */
        let janela = crate::isolamento_webview::aplicar(WebviewWindowBuilder::new(
            app,
            ROTULO_JANELA,
            WebviewUrl::App("material-print.html".into()),
        ))
        .visible(false)
        .title("Summa — material")
        .inner_size(LARGURA_FOLHA_PX, ALTURA_JANELA_PX)
        .skip_taskbar(true)
        .resizable(false)
        .build()
        .map_err(|erro| {
            format!("casca_material_gerar_pdf: a janela de impressão não abriu: {erro}")
        })?;
        let resultado = (|| {
            esperar_carga(&janela)?;
            esperar_pronto(&janela)?;
            disparar_render(&janela, &carga);
            let texto = esperar_resultado(&janela)?;
            let pagina = traduzir_resultado(&texto)?;
            if pagina.get("ok").and_then(Value::as_bool) != Some(true) {
                return Ok(pagina);
            }
            let bytes = criar_pdf(&janela)?;
            let mut pronto = pagina;
            pronto["ok"] = Value::Bool(true);
            pronto["pdfBase64"] = Value::String(crate::base64_codificar(&bytes));
            pronto["bytes"] = serde_json::json!(bytes.len());
            Ok(pronto)
        })();
        fechar(app);
        resultado
    }
    #[cfg(test)]
    mod testes_paginacao {
        use super::*;

        /// PDF alto sintético montado pela própria `montar_pdf`:
        /// página única 794×`altura` (unidades px CSS da captura) com
        /// stream de conteúdo simples (`f` do `cm` em `altura - 246`).
        fn pdf_alto_sintetico(altura: i64) -> Vec<u8> {
            let conteudo = format!("60 744 m 733 744 l h f q 1 0 0 -1 60 {} cm BT /F1 12 Tf (ola) Tj ET Q", altura - 246);
            let caixa = format!("/MediaBox [0 0 794 {altura}]");
            let pagina = format!(
                "<< /Type /Page /Parent 2 0 R /Resources 3 0 R /Contents 4 0 R {caixa} >>"
            )
            .into_bytes();
            let paginas = format!("<< /Type /Pages {caixa} /Count 1 /Kids [ 1 0 R ] >>").into_bytes();
            let mut objetos = vec![
                ObjetoPdf { id: 1, corpo: pagina },
                ObjetoPdf { id: 2, corpo: paginas },
                ObjetoPdf {
                    id: 3,
                    corpo: b"<< /Font << /F1 5 0 R >> >>".to_vec(),
                },
                ObjetoPdf {
                    id: 4,
                    corpo: format!("<< /Length {} >>\nstream\n{}endstream", conteudo.len(), conteudo).into_bytes(),
                },
                ObjetoPdf {
                    id: 5,
                    corpo: b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>".to_vec(),
                },
                ObjetoPdf {
                    id: 6,
                    corpo: b"<< /Type /Catalog /Pages 2 0 R >>".to_vec(),
                },
                ObjetoPdf {
                    id: 7,
                    corpo: b"<< /Producer (teste) >>".to_vec(),
                },
            ];
            objetos.sort_by_key(|o| o.id);
            montar_pdf(
                objetos,
                6,
                7,
                b"%PDF-1.3\n%\xc4\xe5\xf2\xe5\xeb\n",
                b"/ID [ <abababababababababababababababab>\n<abababababababababababababababab> ]",
            )
            .expect("PDF sintético monta")
        }

        /// O `cm` de cada folha composto com o do conteúdo: onde o texto cai.
        fn cms_compostos(texto: &str) -> Vec<[f64; 6]> {
            operandos_cm(texto)
                .chunks(2)
                .map(|par| {
                    let ([a, _, _, d, e, f], m) = (par[0], par[1]);
                    [m[0] * a, m[1] * d, m[2] * a, m[3] * d, m[4] * a + e, m[5] * d + f]
                })
                .collect()
        }

        /// Os operandos dos `cm` do PDF saído, na ordem em que aparecem.
        fn operandos_cm(texto: &str) -> Vec<[f64; 6]> {
            let tokens: Vec<&str> = texto.split_whitespace().collect();
            let mut achados = Vec::new();
            for i in 6..tokens.len() {
                if tokens[i] != "cm" {
                    continue;
                }
                let mut valores = [0.0f64; 6];
                let mut ok = true;
                for (slot, token) in valores.iter_mut().zip(&tokens[i - 6..i]) {
                    match token.parse::<f64>() {
                        Ok(valor) => *slot = valor,
                        Err(_) => ok = false,
                    }
                }
                if ok {
                    achados.push(valores);
                }
            }
            achados
        }

        fn assert_perto(recebido: f64, esperado: f64, rotulo: &str) {
            assert!(
                (recebido - esperado).abs() < 0.01,
                "{rotulo}: recebido {recebido}; esperado {esperado} (±0,01)"
            );
        }

        #[test]
        fn paginar_cria_folhas_a4_com_cm_escalado_recorte_e_trailer_valido() {
            let alto = pdf_alto_sintetico(2246);
            let saida = paginar_pdf(
                &alto,
                &[livre(0.0, 978.9), livre(978.9, 978.9), livre(1957.8, 288.2)],
            )
            .expect("paginação do sintético");
            let texto = String::from_utf8_lossy(&saida);
            assert!(texto.contains("/Count 3"), "três páginas: {texto}");
            assert_eq!(texto.matches("/Type /Page ").count(), 3, "três folhas: {texto}");
            /* Cada folha é a caixa A4 cheia da fiel, em pt (decisão nº 37). */
            assert_eq!(
                texto.matches("/MediaBox [0 0 594.96 841.92]").count(),
                3,
                "MediaBox A4 nas três folhas: {texto}"
            );
            assert_eq!(
                texto.matches("0 0 594.96 841.92 re W n").count(),
                3,
                "recorte da caixa A4 nas três folhas: {texto}"
            );
            /* `cm` original `1 0 0 -1 60 2000`: escala ×0,75 e `f` com a
               translação da fatia (topo na margem de 18 mm da folha). */
            let cms = cms_compostos(&texto);
            assert_eq!(cms.len(), 3, "um cm por folha: {texto}");
            for matriz in &cms {
                assert_perto(matriz[0], 0.75, "a escalado");
                assert_perto(matriz[1], 0.0, "b escalado");
                assert_perto(matriz[2], 0.0, "c escalado");
                assert_perto(matriz[3], -0.75, "d escalado");
                assert_perto(matriz[4], 45.0, "e escalado");
            }
            assert_perto(cms[0][5], 606.4, "f da 1ª folha");
            assert_perto(cms[1][5], 1340.575, "f da 2ª folha");
            assert_perto(cms[2][5], 2074.75, "f da 3ª folha");
            /* O quadro é desenhado sem `cm` próprio: a escala tem de vir antes dele. */
            for folha in texto.split("re W n\n").skip(1).filter(|parte| parte.starts_with("0.75")) {
                let (escala, quadro) = (folha.find("0.75 0 0 0.75 0 "), folha.find("60 744 m"));
                assert!(escala == Some(0) && quadro > escala, "quadro fora da escala: {folha}");
            }
            assert!(!texto.contains("//ID"), "trailer sem barra dupla: {texto}");
            assert!(!texto.contains("/Pages 2 0 R"), "catálogo sem o nó antigo: {texto}");
            assert_eq!(texto.matches("/ID [").count(), 1, "um só /ID");
            let inicio = texto.rfind("startxref").expect("startxref");
            let alvo: usize = texto[inicio + 9..]
                .trim_start()
                .trim_start_matches("startxref")
                .trim()
                .split_whitespace()
                .next()
                .and_then(|n| n.parse().ok())
                .expect("alvo do startxref");
            assert_eq!(&saida[alvo..alvo + 4], b"xref", "startxref aponta para o xref");
        }

        /// Uma folha do Livre: só conteúdo, a 18 mm (51,02 pt) do topo.
        fn livre(y: f64, h: f64) -> Vec<Trecho> {
            vec![Trecho { y, h, em: 51.02 / 0.75 }]
        }

        /// Com `SUMMA_FOLHAS_DIR` (pares `<nome>-alto.pdf` e `<nome>.json` do
        /// WKWebView), grava o PDF em folhas para olhar sem abrir o app.
        #[test]
        fn paginar_capturas_reais_quando_pedido() {
            let Ok(dir) = std::env::var("SUMMA_FOLHAS_DIR") else { return };
            for arquivo in std::fs::read_dir(&dir).expect("pasta das capturas").flatten() {
                let nome = arquivo.file_name().to_string_lossy().into_owned();
                let Some(base) = nome.strip_suffix("-alto.pdf") else { continue };
                let medida = std::fs::read_to_string(format!("{dir}/{base}.json")).expect("medida");
                let folhas = ler_folhas(&medida).expect("medida válida").folhas;
                let saida = paginar_pdf(&std::fs::read(arquivo.path()).expect("alto"), &folhas).expect("folhas");
                std::fs::write(format!("{dir}/{base}-folhas.pdf"), saida).expect("gravar");
            }
        }

        #[test]
        fn cabecalho_e_rodape_entram_na_folha_com_recorte_proprio() {
            let alto = pdf_alto_sintetico(1000);
            let folha = vec![
                Trecho { y: 0.0, h: 900.0, em: 100.0 },
                Trecho { y: 920.0, h: 20.0, em: 60.0 },
                Trecho { y: 950.0, h: 20.0, em: 1040.0 },
            ];
            let texto = String::from_utf8_lossy(&paginar_pdf(&alto, &[folha]).expect("folha")).into_owned();
            assert!(texto.contains("/Count 1"), "uma página: {texto}");
            assert_eq!(texto.matches("q\n0 0 594.96 841.92 re W n").count(), 3, "um recorte por trecho: {texto}");
            /* A faixa de 20 px que começa a 60 px do topo ocupa de 781,92 a 796,92 pt. */
            assert!(texto.contains("0 781.92 594.96 15 re W n"), "cabeçalho no lugar: {texto}");
        }

        #[test]
        fn medida_invalida_e_erro_com_o_valor_recebido() {
            for ruim in ["", "{}", "{\"alto\":10,\"folhas\":[]}"] {
                let erro = ler_folhas(ruim).expect_err("medida inválida");
                assert!(erro.contains(&format!("{ruim:?}")) && erro.contains("esperado"), "{erro}");
            }
        }

        #[test]
        fn paginar_folha_unica_tambem_sai_a4() {
            /* Documento curto: uma folha só, ainda assim A4 cheia em pt
               (antes do nº 37 a folha única voltava com a caixa px crua). */
            let alto = pdf_alto_sintetico(500);
            let saida = paginar_pdf(&alto, &[livre(0.0, 500.0)]).expect("folha única");
            let texto = String::from_utf8_lossy(&saida);
            assert!(texto.contains("/Count 1"), "uma página: {texto}");
            assert_eq!(
                texto.matches("/MediaBox [0 0 594.96 841.92]").count(),
                1,
                "MediaBox A4 na folha única: {texto}"
            );
            let cms = cms_compostos(&texto);
            assert_eq!(cms.len(), 1, "um cm: {texto}");
            assert_perto(cms[0][0], 0.75, "a escalado");
            assert_perto(cms[0][3], -0.75, "d escalado");
            /* f original 254 escalado, mais o delta da folha única. */
            assert_perto(cms[0][5], 254.0 * 0.75 + (841.92 - 51.02 - 375.0), "f da folha única");
        }

        #[test]
        fn script_macos_marca_sem_barra_rolagem_antes_do_render() {
            let carga = serde_json::json!({"title": "Teste", "markdown": "# Oi"});
            let script = script_gerar_macos(&carga);
            let idx_attr = script
                .find("document.documentElement.dataset.semBarraRolagem = '';")
                .expect("marca semBarraRolagem no macOS");
            let idx_chamada = script
                .find("window.__summaGerarMaterialPdf(")
                .expect("chamada do render");
            assert!(idx_attr < idx_chamada, "atributo deve ser definido antes do render: {script}");
        }
    }

}

#[cfg(target_os = "macos")]
pub use nativo::gerar;

#[cfg(any(windows, target_os = "linux"))]
mod nativo_impresso {
    use super::*;
    use std::sync::mpsc;
    use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

    /// Avalia um script que devolve texto; o callback do Tauri entrega o
    /// resultado serializado em JSON (a string volta com aspas).
    fn avaliar_texto(janela: &tauri::WebviewWindow, script: &str) -> Option<String> {
        let (enviar, receber) = mpsc::channel::<Option<String>>();
        janela
            .eval_with_callback(script.to_string(), move |resultado| {
                let texto = serde_json::from_str::<Value>(&resultado)
                    .ok()
                    .and_then(|valor| match valor {
                        Value::String(texto) => Some(texto),
                        Value::Null => None,
                        outro => Some(outro.to_string()),
                    });
                let _ = enviar.send(texto);
            })
            .ok()?;
        receber.recv_timeout(Duration::from_secs(10)).ok().flatten()
    }

    /// Espera a carga terminar (`readyState` completo), com o teto da costura.
    fn esperar_carga(janela: &tauri::WebviewWindow) -> Result<(), String> {
        let inicio = std::time::Instant::now();
        loop {
            if inicio.elapsed() > ESPERA_CARGA {
                return Err(
                    "casca_material_gerar_pdf: a página de impressão não carregou a tempo."
                        .to_string(),
                );
            }
            if avaliar_texto(janela, "document.readyState").as_deref() == Some("complete") {
                return Ok(());
            }
            std::thread::sleep(INTERVALO);
        }
    }

    /// Espera a página sinalizar `__summaMaterialPronto`.
    fn esperar_pronto(janela: &tauri::WebviewWindow) -> Result<(), String> {
        let inicio = std::time::Instant::now();
        loop {
            if inicio.elapsed() > ESPERA_PRONTO {
                return Err(
                    "casca_material_gerar_pdf: a página de impressão não ficou pronta a tempo."
                        .to_string(),
                );
            }
            let pronto = avaliar_texto(janela, "window.__summaMaterialPronto ? 'sim' : 'nao'");
            if pronto.as_deref() == Some("sim") {
                return Ok(());
            }
            std::thread::sleep(INTERVALO);
        }
    }

    /// Dispara o render (sem esperar: o resultado volta em
    /// `window.__summaMaterialResultado`).
    fn disparar_render(janela: &tauri::WebviewWindow, carga: &Value) {
        let script = script_gerar(carga);
        #[cfg(target_os = "linux")]
        let script = format!("document.documentElement.dataset.margensNoFluxo = '';{script}");
        let _ = janela.eval(script);
    }

    /// Busca o resultado do render até a página publicá-lo.
    fn esperar_resultado(janela: &tauri::WebviewWindow) -> Result<String, String> {
        let inicio = std::time::Instant::now();
        loop {
            if inicio.elapsed() > ESPERA_RENDER {
                return Err(
                    "casca_material_gerar_pdf: o render do material não terminou a tempo."
                        .to_string(),
                );
            }
            let texto = avaliar_texto(janela, "window.__summaMaterialResultado || ''");
            if let Some(texto) = texto.filter(|t| !t.is_empty()) {
                return Ok(texto);
            }
            std::thread::sleep(INTERVALO);
        }
    }

    /// O PDF do documento via `PrintToPdf` a arquivo temporário (lido e
    /// apagado ao fim, sucesso ou erro).
    #[cfg(windows)]
    fn criar_pdf(janela: &tauri::WebviewWindow) -> Result<Vec<u8>, String> {
        use webview2_com::{Microsoft::Web::WebView2::Win32::*, *};
        use windows::core::{HSTRING, Interface as _};

        let caminho = std::env::temp_dir()
            .join(format!("summa-material-{}.pdf", std::process::id()));
        let caminho_w = HSTRING::from(caminho.as_os_str());
        let (tx, rx) = mpsc::channel::<std::result::Result<(), String>>();
        let tx_handler = tx.clone();
        let impresso = janela.with_webview(move |pv| unsafe {
            let montado: std::result::Result<(), String> = (|| {
                let ambiente: ICoreWebView2Environment6 = pv.environment().cast().map_err(|erro| {
                    format!(
                        "casca_material_gerar_pdf: o ambiente do WebView2 não expôs os ajustes de impressão ({erro})."
                    )
                })?;
                let ajustes = ambiente.CreatePrintSettings().map_err(|erro| {
                    format!("casca_material_gerar_pdf: os ajustes de impressão não abriram ({erro}).")
                })?;
                /* A4 e margens do `@page` fiel (18/16/20 mm) explícitos:
                   o WebView2 não tem o `preferCSSPageSize` da opção fiel. */
                let mm = |milimetros: f64| milimetros / 25.4;
                let aplicar = |resultado: windows::core::Result<()>| {
                    resultado.map_err(|erro| {
                        format!("casca_material_gerar_pdf: o ajuste de impressão não valeu ({erro}).")
                    })
                };
                aplicar(ajustes.SetPageWidth(mm(210.0)))?;
                aplicar(ajustes.SetPageHeight(mm(297.0)))?;
                aplicar(ajustes.SetMarginTop(mm(18.0)))?;
                aplicar(ajustes.SetMarginBottom(mm(20.0)))?;
                aplicar(ajustes.SetMarginLeft(mm(16.0)))?;
                aplicar(ajustes.SetMarginRight(mm(16.0)))?;
                aplicar(ajustes.SetScaleFactor(1.0))?;
                aplicar(ajustes.SetShouldPrintBackgrounds(true))?;
                aplicar(ajustes.SetShouldPrintHeaderAndFooter(false))?;
                let nucleo: ICoreWebView2_7 = pv
                    .controller()
                    .CoreWebView2()
                    .map_err(|erro| {
                        format!("casca_material_gerar_pdf: o núcleo do WebView2 não abriu ({erro}).")
                    })?
                    .cast()
                    .map_err(|erro| {
                        format!("casca_material_gerar_pdf: este WebView2 não expõe a impressão a PDF ({erro}).")
                    })?;
                let handler = PrintToPdfCompletedHandler::create(Box::new(
                    move |resultado: windows::core::Result<()>, sucesso: bool| {
                        let _ = tx_handler.send(match resultado {
                            Ok(()) if sucesso => Ok(()),
                            Ok(()) => Err(
                                "casca_material_gerar_pdf: o WebView2 terminou sem gerar o PDF."
                                    .to_string(),
                            ),
                            Err(erro) => Err(format!(
                                "casca_material_gerar_pdf: o WebView2 recusou gerar o PDF ({erro})."
                            )),
                        });
                        Ok(())
                    },
                ));
                nucleo.PrintToPdf(&caminho_w, &ajustes, &handler).map_err(|erro| {
                    format!("casca_material_gerar_pdf: o PDF não iniciou ({erro}).")
                })?;
                Ok(())
            })();
            if let Err(erro) = montado {
                let _ = tx.send(Err(erro));
            }
        });
        let iniciou = match impresso {
            Ok(()) => rx.recv_timeout(ESPERA_PDF).map_err(|_| {
                "casca_material_gerar_pdf: o WebView2 não devolveu o PDF a tempo.".to_string()
            })?,
            Err(erro) => {
                return Err(format!(
                    "casca_material_gerar_pdf: a janela de impressão não atendeu ({erro})."
                ))
            }
        };
        let lidos = iniciou.and_then(|()| {
            std::fs::read(&caminho).map_err(|erro| {
                format!("casca_material_gerar_pdf: o PDF temporário não foi lido ({erro}).")
            })
        });
        let _ = std::fs::remove_file(&caminho);
        let bytes = lidos?;
        if !bytes.starts_with(b"%PDF-") {
            return Err(format!(
                "casca_material_gerar_pdf: recebido PDF de {} bytes sem a assinatura %PDF-; \
                 esperado um PDF válido do WebView2.",
                bytes.len()
            ));
        }
        diag!("[casca-material-pdf] bytes={}", bytes.len());
        Ok(bytes)
    }

    #[cfg(target_os = "linux")]
    fn criar_pdf(janela: &tauri::WebviewWindow) -> Result<Vec<u8>, String> {
        use std::sync::Arc;
        use webkit2gtk::glib;

        let pasta = Arc::new(tempfile::Builder::new().prefix("summa-material-").tempdir()
            .map_err(|erro| format!("casca_material_gerar_pdf: não abriu a pasta temporária ({erro})."))?);
        let caminho = pasta.path().join("material.pdf");
        let uri = glib::filename_to_uri(&caminho, None)
            .map_err(|erro| format!("casca_material_gerar_pdf: não abriu a URI do PDF ({erro})."))?;
        let (tx, rx) = mpsc::channel();
        janela.with_webview(move |pv| imprimir_linux(&pv.inner(), uri.as_str(), pasta, tx))
            .map_err(|erro| format!("casca_material_gerar_pdf: a janela de impressão não atendeu ({erro})."))?;
        let _pasta = rx.recv_timeout(ESPERA_PDF).map_err(|_| {
            "casca_material_gerar_pdf: o WebKitGTK não devolveu o PDF a tempo.".to_string()
        })??;
        let bytes = ler_pdf_linux(&caminho)?;
        diag!("[casca-material-pdf] bytes={}", bytes.len());
        Ok(bytes)
    }

    #[cfg(target_os = "linux")]
    fn imprimir_linux(
        webview: &webkit2gtk::WebView,
        uri: &str,
        pasta: std::sync::Arc<tempfile::TempDir>,
        tx: mpsc::Sender<Result<std::sync::Arc<tempfile::TempDir>, String>>,
    ) {
        use std::{cell::RefCell, rc::Rc};
        use webkit2gtk::{glib, PrintOperation, PrintOperationExt};

        let ajustes = gtk::PrintSettings::new();
        ajustes.set_printer(glib::dgettext(Some("gtk30"), "Print to File").as_str());
        ajustes.set(gtk::PRINT_SETTINGS_OUTPUT_URI, Some(uri));
        ajustes.set(gtk::PRINT_SETTINGS_OUTPUT_FILE_FORMAT, Some("pdf"));

        let folha = gtk::PageSetup::new();
        folha.set_paper_size(&gtk::PaperSize::new(Some(gtk::PAPER_NAME_A4)));
        folha.set_top_margin(18.0, gtk::Unit::Mm);
        folha.set_bottom_margin(20.0, gtk::Unit::Mm);
        folha.set_left_margin(16.0, gtk::Unit::Mm);
        folha.set_right_margin(16.0, gtk::Unit::Mm);

        let operacao = PrintOperation::new(webview);
        operacao.set_print_settings(&ajustes);
        operacao.set_page_setup(&folha);
        let erro = Rc::new(RefCell::new(None));
        let erro_da_impressao = Rc::clone(&erro);
        operacao.connect_failed(move |_, causa| {
            erro_da_impressao.replace(Some(format!(
                "casca_material_gerar_pdf: o WebKitGTK recusou gerar o PDF ({causa})."
            )));
        });
        // O WebKitGTK emite finished mesmo após failed.
        operacao.connect_finished(move |_| {
            let _ = tx.send(erro.take().map_or_else(|| Ok(pasta.clone()), Err));
        });
        operacao.print();
    }

    #[cfg(target_os = "linux")]
    fn ler_pdf_linux(caminho: &std::path::Path) -> Result<Vec<u8>, String> {
        let bytes = std::fs::read(caminho).map_err(|erro| {
            format!("casca_material_gerar_pdf: o PDF temporário não foi lido ({erro}).")
        })?;
        if !bytes.starts_with(b"%PDF-") {
            return Err(format!(
                "casca_material_gerar_pdf: recebido PDF de {} bytes sem a assinatura %PDF-; \
                 esperado um PDF válido do WebKitGTK.",
                bytes.len()
            ));
        }
        Ok(bytes)
    }

    #[cfg(all(test, target_os = "linux"))]
    #[test]
    fn pdf_linux_exige_a_assinatura_do_arquivo() {
        let pasta = tempfile::tempdir().unwrap();
        let caminho = pasta.path().join("material.pdf");
        assert!(ler_pdf_linux(&caminho).unwrap_err().contains("não foi lido"));
        std::fs::write(&caminho, b"").unwrap();
        assert!(ler_pdf_linux(&caminho).unwrap_err().contains("sem a assinatura %PDF-"));
        std::fs::write(&caminho, b"%PDF-1.4\n").unwrap();
        assert_eq!(ler_pdf_linux(&caminho).unwrap(), b"%PDF-1.4\n");
    }

    fn fechar(app: &AppHandle) {
        if let Some(janela) = app.get_webview_window(ROTULO_JANELA) {
            let _ = janela.close();
        }
    }

    /// Janela escondida -> página pronta -> render -> PDF silencioso.
    pub fn gerar(app: &AppHandle, carga: Value) -> Result<Value, String> {
        if app.get_webview_window(ROTULO_JANELA).is_some() {
            return Err(
                "casca_material_gerar_pdf: já há uma impressão de material em andamento."
                    .to_string(),
            );
        }
        /* Mesmo perfil da principal na base isolada (fix-isolamento). */
        let janela = crate::isolamento_webview::aplicar(WebviewWindowBuilder::new(
            app,
            ROTULO_JANELA,
            WebviewUrl::App("material-print.html".into()),
        ))
        .visible(false)
        .title("Summa — material")
        .inner_size(LARGURA_FOLHA_PX, ALTURA_JANELA_PX)
        .skip_taskbar(true)
        .resizable(false)
        .build()
        .map_err(|erro| {
            format!("casca_material_gerar_pdf: a janela de impressão não abriu: {erro}")
        })?;
        let resultado = (|| {
            esperar_carga(&janela)?;
            esperar_pronto(&janela)?;
            disparar_render(&janela, &carga);
            let texto = esperar_resultado(&janela)?;
            let pagina = traduzir_resultado(&texto)?;
            if pagina.get("ok").and_then(Value::as_bool) != Some(true) {
                return Ok(pagina);
            }
            let bytes = criar_pdf(&janela)?;
            let mut pronto = pagina;
            pronto["ok"] = Value::Bool(true);
            pronto["pdfBase64"] = Value::String(crate::base64_codificar(&bytes));
            pronto["bytes"] = serde_json::json!(bytes.len());
            Ok(pronto)
        })();
        fechar(app);
        resultado
    }
}

/// Gera o PDF do material na janela escondida (ver o módulo). Devolve o
/// objeto do relatório da página acrescido de `pdfBase64`/`bytes` no
/// sucesso; nos bloqueios fiéis (`MATH`, `OVERFLOW`, `TOO_BIG`) devolve
/// `ok:false` com o código para o shim levantar o erro nomeado.
#[tauri::command]
pub async fn casca_material_gerar_pdf(
    app: tauri::AppHandle,
    titulo: String,
    markdown: String,
    modelo: Option<String>,
    opcoes_json: Option<String>,
    contexto: Option<String>,
) -> Result<Value, String> {
    validar_pedido(&markdown)?;
    let opcoes: Value = match opcoes_json.as_deref().filter(|t| !t.trim().is_empty()) {
        Some(texto) => serde_json::from_str(texto).map_err(|erro| {
            format!(
                "casca_material_gerar_pdf: recebido opcoes_json {texto:?} inválido: {erro}; \
                 esperado um objeto JSON de opções do modelo."
            )
        })?,
        None => Value::Null,
    };
    let carga = serde_json::json!({
        "title": titulo,
        "markdown": markdown,
        "model": modelo,
        "options": opcoes,
        "context": contexto.unwrap_or_default(),
    });
    #[cfg(target_os = "macos")]
    {
        /* `gerar` bloqueia em canais enquanto a thread principal atende o
           `with_webview`: comando síncrono rodaria na principal e
           travaria (medido na prova D2D3: carga nunca assentava). */
        tauri::async_runtime::spawn_blocking(move || gerar(&app, carga))
            .await
            .map_err(|erro| format!("casca_material_gerar_pdf: a geração foi interrompida: {erro}"))?
    }
    #[cfg(any(windows, target_os = "linux"))]
    {
        /* Mesmo custo do macOS: `gerar` bloqueia em canais enquanto a
           thread principal atende o `with_webview`. */
        tauri::async_runtime::spawn_blocking(move || nativo_impresso::gerar(&app, carga))
            .await
            .map_err(|erro| format!("casca_material_gerar_pdf: a geração foi interrompida: {erro}"))?
    }
    #[cfg(not(any(target_os = "macos", windows, target_os = "linux")))]
    {
        let _ = &app;
        let _ = carga;
        Err("casca_material_gerar_pdf: a geração de PDF ainda não tem motor silencioso \
             nesta plataforma; recebido pedido de geração."
            .to_string())
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn script_gerar_embute_a_carga_como_json() {
        let carga = serde_json::json!({"title": "A \"B\"", "markdown": "x\u{2028}y"});
        let script = script_gerar(&carga);
        assert!(script.starts_with("window.__summaGerarMaterialPdf({"));
        assert!(script.contains("\\u2028"), "separador de linha escapado: {script}");
        assert!(script.contains("A \\\"B\\\""), "aspas escapadas: {script}");
    }

    #[test]
    fn traduzir_resultado_bloqueia_transbordo_e_preserva_falha() {
        let transbordo = traduzir_resultado(
            r#"{"ok":true,"diagnosticos":[],"transbordos":[{"scale":0.5}]}"#,
        )
        .expect("resultado válido");
        assert_eq!(transbordo["codigo"], "OVERFLOW");
        let falha = traduzir_resultado(r#"{"ok":false,"codigo":"MATH","mensagem":"m"}"#)
            .expect("resultado válido");
        assert_eq!(falha["codigo"], "MATH");
        let ok = traduzir_resultado(r#"{"ok":true,"transbordos":[],"modelo":"livre"}"#)
            .expect("resultado válido");
        assert_eq!(ok["ok"], true);
    }

    #[test]
    fn validar_pedido_recusa_vazio_e_acima_do_teto() {
        assert!(validar_pedido("").is_err());
        assert!(validar_pedido(&"a".repeat(MAXIMO_CARACTERES + 1)).is_err());
        assert!(validar_pedido("conteúdo").is_ok());
    }

    #[test]
    fn validar_pedido_conta_caracteres_e_bytes_no_multibyte_como_o_fiel() {
        // Fiel (`material-pdf.cjs:193-195`): teto de caracteres do núcleo
        // (262144) E teto de bytes de 4x esse número (1048576). O porte
        // media só bytes contra 262144 (R2-16): o texto acentuado
        // legítimo abaixo era recusado dizendo "caracteres" por bytes.
        let acentuado = "é".repeat(MAXIMO_CARACTERES);
        assert_eq!(acentuado.len(), MAXIMO_CARACTERES * 2);
        assert!(
            validar_pedido(&acentuado).is_ok(),
            "262144 caracteres acentuados (524288 bytes) cabem nos dois tetos fiéis"
        );
        let acima = "é".repeat(MAXIMO_CARACTERES + 1);
        let erro = validar_pedido(&acima).unwrap_err();
        let recebidos = format!("{} caracteres", MAXIMO_CARACTERES + 1);
        assert!(erro.contains(&recebidos), "{erro}");
        assert!(erro.contains(&MAXIMO_CARACTERES.to_string()), "{erro}");
        // Astral: a fiel conta `markdown.length` (unidades UTF-16,
        // `material-pdf.cjs:193`); 262144 emojis são 524288 unidades e a
        // fiel recusa pelo teto de caracteres, embora os bytes fechem.
        let astral = "\u{1F600}".repeat(MAXIMO_CARACTERES);
        assert_eq!(astral.len(), MAXIMO_CARACTERES * 4);
        let erro_astral = validar_pedido(&astral).unwrap_err();
        assert!(
            erro_astral.contains(&format!("{} caracteres", MAXIMO_CARACTERES * 2)),
            "fiel recusa pelo teto UTF-16: {erro_astral}"
        );
    }

    #[test]
    fn validar_pedido_recusa_markdown_so_com_espacos_como_o_trim_fiel() {
        // Fiel: `markdown.trim() === ''` recusa (`material-pdf.cjs:192`) —
        // só espaços/nova linha ou só BOM (o `trim` JS apara U+FEFF) é vazio.
        assert!(validar_pedido("   \n\t ").is_err(), "só espaços recusa");
        assert!(validar_pedido("\u{FEFF}").is_err(), "só BOM recusa, como o trim JS");
        assert!(validar_pedido(" \u{00A0} ").is_err(), "só NBSP recusa");
        assert!(validar_pedido("  conteúdo  ").is_ok(), "espaço nas pontas com conteúdo passa");
    }

    #[test]
    fn validar_pedido_conta_utf16_como_o_length_fiel() {
        // Fronteira UTF-16 da fiel (`material-pdf.cjs:193`): 131072 emojis
        // são 262144 unidades (teto exato, aceitos); um a mais recusa com
        // o recebido em unidades, na mensagem.
        let no_teto = "\u{1F600}".repeat(MAXIMO_CARACTERES / 2);
        assert!(validar_pedido(&no_teto).is_ok(), "262144 unidades UTF-16 cabem");
        let acima = "\u{1F600}".repeat(MAXIMO_CARACTERES / 2 + 1);
        let erro = validar_pedido(&acima).unwrap_err();
        assert!(erro.contains("262146 caracteres"), "{erro}");
        assert!(erro.contains(&MAXIMO_CARACTERES.to_string()), "{erro}");
    }
}
