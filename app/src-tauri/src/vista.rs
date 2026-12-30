//! Captura da vista inteira do applet GeoGebra sem permissão (GGB-03):
//! o equivalente porteado do `capturePage` da WebContentsView fiel
//! (`desk/geogebra-host.cjs` 1.5.3, handlers `ggb-shot`/`screenshot`),
//! que rasteriza a página do quadro inteira — painel Álgebra incluído —
//! sem pedir Gravação de Tela. No macOS é o `takeSnapshot` do WKWebView
//! já usado pela impressão (`impressao.rs`), com o retângulo do iframe
//! na configuração; no Windows é o `CapturePreview` do WebView2 e no
//! Linux o snapshot do WebKitGTK, os dois da webview inteira com
//! recorte puro em `recortar_png`. Nenhum dos três consulta permissão
//! do sistema: são a própria superfície da webview, não a janela no
//! WindowServer (o caminho ScreenCaptureKit segue em `janela.rs` como
//! reserva só para quem já autorizou, sem pedir nada).
//!
//! A geometria é autocalibrável pela largura: o retângulo CSS do
//! renderer vira pontos/pixels pela razão entre a largura do quadro
//! da webview e `window.innerWidth`. A altura não serve — com a barra
//! de título transparente o quadro lógico tem 32pt a mais que o
//! viewport CSS (medido na prova GGB-03: zoom 1,05 espúrio) — e a
//! largura não tem inset nenhum.

use std::io::Read as _;
use std::time::Duration;

/// O fator entre pontos da webview e pixels CSS do viewport: zoom da
/// acessibilidade (90–150%) mais folga de guarda, derivado pela
/// largura (quadro lógico ÷ `window.innerWidth`). Entrada inválida
/// (viewport zerado/negativo ou conteúdo zerado) vale 1.
pub fn fator_zoom(largura_conteudo_logica: f64, largura_viewport_css: f64) -> f64 {
    if largura_conteudo_logica.is_finite()
        && largura_viewport_css.is_finite()
        && largura_conteudo_logica > 0.0
        && largura_viewport_css > 0.0
    {
        (largura_conteudo_logica / largura_viewport_css).clamp(0.25, 4.0)
    } else {
        1.0
    }
}

/// O retângulo CSS (x, y, largura, altura) em pixels de uma imagem de
/// `largura_imagem`×`altura_imagem` cuja largura lógica é
/// `largura_viewport_css`: escala pela razão imagem/viewport (a largura,
/// sem o inset da barra de título), arredonda as duas bordas e prende
/// dentro da imagem. `None` quando o retângulo
/// é inválido, vazio ou cai inteiro fora da imagem.
pub fn retangulo_em_pixels(
    retangulo_css: (f64, f64, f64, f64),
    largura_viewport_css: f64,
    largura_imagem: u32,
    altura_imagem: u32,
) -> Option<(u32, u32, u32, u32)> {
    let (x, y, largura, altura) = retangulo_css;
    if !(x.is_finite() && y.is_finite() && largura.is_finite() && altura.is_finite())
        || largura <= 0.0
        || altura <= 0.0
        || !(largura_viewport_css.is_finite() && largura_viewport_css > 0.0)
        || largura_imagem == 0
        || altura_imagem == 0
    {
        return None;
    }
    let razao = largura_imagem as f64 / largura_viewport_css;
    let limite = |valor: f64, teto: u32| (valor * razao).round().clamp(0.0, teto as f64) as u32;
    let x0 = limite(x, largura_imagem);
    let y0 = limite(y, altura_imagem);
    let x1 = limite(x + largura, largura_imagem);
    let y1 = limite(y + altura, altura_imagem);
    (x1 > x0 && y1 > y0).then_some((x0, y0, x1 - x0, y1 - y0))
}

/// `largura`×`altura` declaradas no IHDR de um PNG (sem decodificar).
pub fn dimensoes_png(bytes: &[u8]) -> Result<(u32, u32), String> {
    let erro = || {
        format!(
            "vista: recebido PNG de {} bytes sem IHDR legível; esperado um PNG válido.",
            bytes.len()
        )
    };
    if bytes.len() < 33 || &bytes[..8] != b"\x89PNG\r\n\x1a\n" || &bytes[12..16] != b"IHDR" {
        return Err(erro());
    }
    let largura = u32::from_be_bytes(bytes[16..20].try_into().map_err(|_| erro())?);
    let altura = u32::from_be_bytes(bytes[20..24].try_into().map_err(|_| erro())?);
    Ok((largura, altura))
}

/// Uma imagem RGBA decodificada (o intermediário do recorte puro).
pub(crate) struct ImagemRgba {
    pub(crate) largura: u32,
    pub(crate) altura: u32,
    pub(crate) pixels: Vec<u8>,
}

/// Decodifica um PNG de 8 bits sem entrelaçamento (cinza, RGB, paleta,
/// cinza+alfa ou RGBA) para RGBA; o resto é recusado com o nomeado.
pub(crate) fn decodificar_png(bytes: &[u8]) -> Result<ImagemRgba, String> {
    let recusa = |o_que: &str| {
        format!("vista: PNG recebido {o_que}; esperado PNG de 8 bits sem entrelaçamento para recortar.")
    };
    if bytes.len() < 8 || &bytes[..8] != b"\x89PNG\r\n\x1a\n" {
        return Err(recusa("sem a assinatura PNG"));
    }
    let (mut largura, mut altura, mut cor) = (0u32, 0u32, 6u8);
    let mut profundidade = 0u8;
    let (mut paleta, mut comprimido) = (Vec::new(), Vec::new());
    let mut posicao = 8usize;
    while posicao + 12 <= bytes.len() {
        let tamanho = u32::from_be_bytes(bytes[posicao..posicao + 4].try_into().unwrap()) as usize;
        let inicio = posicao + 8;
        if inicio + tamanho > bytes.len() {
            return Err(recusa("com chunk cortado"));
        }
        let dados = &bytes[inicio..inicio + tamanho];
        match &bytes[posicao + 4..posicao + 8] {
            b"IHDR" if dados.len() >= 13 => {
                largura = u32::from_be_bytes(dados[0..4].try_into().unwrap());
                altura = u32::from_be_bytes(dados[4..8].try_into().unwrap());
                profundidade = dados[8];
                cor = dados[9];
                if profundidade != 8 || dados[12] != 0 {
                    return Err(recusa("entrelaçado ou fora do formato PNG corrente"));
                }
            }
            b"PLTE" => paleta = dados.to_vec(),
            b"IDAT" => comprimido.extend_from_slice(dados),
            b"IEND" => break,
            _ => {}
        }
        posicao = inicio + tamanho + 4;
    }
    canais_png(cor).ok_or_else(|| recusa(&format!("com tipo de cor {cor} desconhecido")))?;
    expandir_rgba(largura, altura, cor, &paleta, &descomprimir(&comprimido, &recusa)?)
        .ok_or_else(|| recusa("curto demais para as dimensões declaradas"))
}

/// Canais por pixel de cada tipo de cor PNG aceito (com alfa implícito).
fn canais_png(tipo_de_cor: u8) -> Option<usize> {
    match tipo_de_cor {
        0 | 3 => Some(1),
        2 => Some(3),
        4 => Some(2),
        6 => Some(4),
        _ => None,
    }
}

/// Infla o fluxo IDAT (zlib) inteiro.
fn descomprimir(comprimido: &[u8], recusa: &dyn Fn(&str) -> String) -> Result<Vec<u8>, String> {
    let mut saida = Vec::new();
    flate2::read::ZlibDecoder::new(comprimido)
        .read_to_end(&mut saida)
        .map_err(|erro| recusa(&format!("que não infla ({erro})")))?;
    Ok(saida)
}

/// Desfaz os filtros por linha e expande cada tipo de cor para RGBA.
fn expandir_rgba(
    largura: u32,
    altura: u32,
    tipo_de_cor: u8,
    paleta: &[u8],
    cru: &[u8],
) -> Option<ImagemRgba> {
    let canais = canais_png(tipo_de_cor)?;
    let largura_linha = largura as usize * canais;
    if cru.len() < altura as usize * (1 + largura_linha) {
        return None;
    }
    let mut anterior = vec![0u8; largura_linha];
    let mut pixels = Vec::with_capacity(largura as usize * altura as usize * 4);
    for linha in 0..altura as usize {
        let inicio = linha * (1 + largura_linha);
        let mut atual = cru[inicio + 1..inicio + 1 + largura_linha].to_vec();
        desfazer_filtro(cru[inicio], &mut atual, &anterior, canais);
        expandir_linha(&atual, tipo_de_cor, paleta, &mut pixels)?;
        anterior = atual;
    }
    Some(ImagemRgba { largura, altura, pixels })
}

/// Expande uma linha já sem filtro para RGBA no destino.
fn expandir_linha(
    linha: &[u8],
    tipo_de_cor: u8,
    paleta: &[u8],
    destino: &mut Vec<u8>,
) -> Option<()> {
    match tipo_de_cor {
        6 => destino.extend_from_slice(linha),
        2 => {
            for pixel in linha.chunks_exact(3) {
                destino.extend_from_slice(&[pixel[0], pixel[1], pixel[2], 255]);
            }
        }
        0 => {
            for &cinza in linha {
                destino.extend_from_slice(&[cinza, cinza, cinza, 255]);
            }
        }
        4 => {
            for pixel in linha.chunks_exact(2) {
                destino.extend_from_slice(&[pixel[0], pixel[0], pixel[0], pixel[1]]);
            }
        }
        3 => {
            for &indice in linha {
                let base = indice as usize * 3;
                if base + 2 >= paleta.len() {
                    return None;
                }
                destino.extend_from_slice(&paleta[base..base + 3]);
                destino.push(255);
            }
        }
        _ => return None,
    }
    Some(())
}

/// Um filtro de linha PNG (0–4) sobre a linha corrente, com o vizinho
/// esquerdo já reconstruído e a linha anterior inteira.
fn desfazer_filtro(filtro: u8, atual: &mut [u8], anterior: &[u8], canais: usize) {
    for i in 0..atual.len() {
        let esquerda = if i >= canais { atual[i - canais] } else { 0 };
        let cima = anterior[i];
        let canto = if i >= canais { anterior[i - canais] } else { 0 };
        let prever = match filtro {
            0 => 0u8,
            1 => esquerda,
            2 => cima,
            3 => ((esquerda as u16 + cima as u16) / 2) as u8,
            4 => paeth(esquerda, cima, canto),
            _ => 0,
        };
        atual[i] = atual[i].wrapping_add(prever);
    }
}

/// O previsor Paeth do filtro 4.
fn paeth(esquerda: u8, cima: u8, canto: u8) -> u8 {
    let (a, b, c) = (esquerda as i32, cima as i32, canto as i32);
    let p = a + b - c;
    let (pa, pb, pc) = ((p - a).abs(), (p - b).abs(), (p - c).abs());
    if pa <= pb && pa <= pc {
        esquerda
    } else if pb <= pc {
        cima
    } else {
        canto
    }
}

/// Recorta um PNG nos pixels dados e devolve o PNG do recorte (RGBA).
/// Recorte fora ou vazio é recusado com o recebido e o esperado.
pub fn recortar_png(
    bytes: &[u8],
    x: u32,
    y: u32,
    largura: u32,
    altura: u32,
) -> Result<Vec<u8>, String> {
    let imagem = decodificar_png(bytes)?;
    let dentro = largura > 0
        && altura > 0
        && x.saturating_add(largura) <= imagem.largura
        && y.saturating_add(altura) <= imagem.altura;
    if !dentro {
        return Err(format!(
            "vista: recebido recorte {x},{y} {largura}x{altura} numa imagem de {}x{}; \
             esperado recorte não vazio dentro da imagem capturada.",
            imagem.largura, imagem.altura
        ));
    }
    let mut pixels = Vec::with_capacity(largura as usize * altura as usize * 4);
    for linha in y..y + altura {
        let inicio = (linha * imagem.largura + x) as usize * 4;
        pixels.extend_from_slice(&imagem.pixels[inicio..inicio + largura as usize * 4]);
    }
    Ok(codificar_png(largura, altura, &pixels))
}

/// Codifica RGBA como PNG (filtro 0 por linha, zlib num IDAT só).
pub(crate) fn codificar_png(largura: u32, altura: u32, pixels: &[u8]) -> Vec<u8> {
    let mut saida = b"\x89PNG\r\n\x1a\n".to_vec();
    let mut ihdr = Vec::with_capacity(13);
    ihdr.extend_from_slice(&largura.to_be_bytes());
    ihdr.extend_from_slice(&altura.to_be_bytes());
    ihdr.extend_from_slice(&[8, 6, 0, 0, 0]);
    escrever_chunk(&mut saida, b"IHDR", &ihdr);
    let largura_linha = largura as usize * 4;
    let mut cru = Vec::with_capacity((largura_linha + 1) * altura as usize);
    for linha in pixels.chunks_exact(largura_linha) {
        cru.push(0);
        cru.extend_from_slice(linha);
    }
    use std::io::Write as _;
    let mut comprimido = Vec::new();
    let mut encoder = flate2::write::ZlibEncoder::new(&mut comprimido, flate2::Compression::default());
    let _ = encoder.write_all(&cru);
    let _ = encoder.finish();
    escrever_chunk(&mut saida, b"IDAT", &comprimido);
    escrever_chunk(&mut saida, b"IEND", &[]);
    saida
}

/// Um chunk PNG completo (tamanho, tipo, dados, CRC32 de tipo+dados).
fn escrever_chunk(saida: &mut Vec<u8>, tipo: &[u8; 4], dados: &[u8]) {
    saida.extend_from_slice(&(dados.len() as u32).to_be_bytes());
    let inicio_crc = saida.len();
    saida.extend_from_slice(tipo);
    saida.extend_from_slice(dados);
    saida.extend_from_slice(&crc32(&saida[inicio_crc..]).to_be_bytes());
}

/// CRC32 de um cluster PNG (polinômio 0xEDB88320, tabela na hora).
fn crc32(dados: &[u8]) -> u32 {
    let mut tabela = [0u32; 256];
    for (indice, entrada) in tabela.iter_mut().enumerate() {
        let mut valor = indice as u32;
        for _ in 0..8 {
            valor = if valor & 1 != 0 { 0xEDB8_8320 ^ (valor >> 1) } else { valor >> 1 };
        }
        *entrada = valor;
    }
    let mut crc = 0xFFFF_FFFFu32;
    for &byte in dados {
        crc = tabela[((crc ^ byte as u32) & 0xFF) as usize] ^ (crc >> 8);
    }
    crc ^ 0xFFFF_FFFF
}

/// O snapshot da vista inteira sem permissão, como PNG: macOS tira o
/// retângulo direto do WKWebView; Windows e Linux fotografam a webview
/// inteira e recortam aqui. `conteudo_logico` é o tamanho lógico do
/// conteúdo da janela (para o zoom e a trava do retângulo no macOS).
pub async fn capturar_snapshot_vista(
    janela: &tauri::WebviewWindow,
    retangulo_css: (f64, f64, f64, f64),
    largura_viewport_css: f64,
    conteudo_logico: (f64, f64),
) -> Result<Vec<u8>, String> {
    #[cfg(target_os = "macos")]
    {
        capturar_snapshot_macos(janela, retangulo_css, largura_viewport_css, conteudo_logico)
    }
    #[cfg(target_os = "windows")]
    {
        let bytes = capturar_snapshot_windows(janela).await?;
        recortar_para_vista(&bytes, retangulo_css, largura_viewport_css)
    }
    #[cfg(target_os = "linux")]
    {
        let bytes = capturar_snapshot_linux(janela)?;
        recortar_para_vista(&bytes, retangulo_css, largura_viewport_css)
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
    {
        let _ = (retangulo_css, largura_viewport_css, conteudo_logico);
        Err("vista: snapshot sem permissão só implementado no macOS, no Windows e no Linux; \
             esperado o canvas do applet como reserva."
            .to_string())
    }
}

/// Recorta a foto inteira no retângulo CSS da vista (Windows/Linux).
#[cfg(any(target_os = "windows", target_os = "linux"))]
fn recortar_para_vista(
    bytes: &[u8],
    retangulo_css: (f64, f64, f64, f64),
    largura_viewport_css: f64,
) -> Result<Vec<u8>, String> {
    let (largura_imagem, altura_imagem) = dimensoes_png(bytes)?;
    let (x, y, largura, altura) = retangulo_em_pixels(
        retangulo_css,
        largura_viewport_css,
        largura_imagem,
        altura_imagem,
    )
    .ok_or_else(|| {
        format!(
            "vista: recebido retângulo CSS {retangulo_css:?} com viewport {largura_viewport_css} \
             numa imagem de {largura_imagem}x{altura_imagem}; esperado retângulo dentro da \
             imagem capturada."
        )
    })?;
    recortar_png(bytes, x, y, largura, altura)
}

/// O `takeSnapshot` do WKWebView principal no retângulo do iframe
/// (pontos da webview = CSS × zoom): o `capturePage` da 1.5.3 sem
/// WindowServer, sem permissão e sem casar janela por tamanho.
#[cfg(target_os = "macos")]
fn capturar_snapshot_macos(
    janela: &tauri::WebviewWindow,
    retangulo_css: (f64, f64, f64, f64),
    largura_viewport_css: f64,
    conteudo_logico: (f64, f64),
) -> Result<Vec<u8>, String> {
    use std::sync::mpsc;
    let (x, y, largura, altura) = retangulo_css;
    let zoom = fator_zoom(conteudo_logico.0, largura_viewport_css);
    let (px, py) = (x * zoom, y * zoom);
    let (pw, ph) = (
        (largura * zoom).min((conteudo_logico.0 - px).max(0.0)),
        (altura * zoom).min((conteudo_logico.1 - py).max(0.0)),
    );
    if !(pw > 0.0 && ph > 0.0) {
        return Err(format!(
            "vista: recebido retângulo CSS {retangulo_css:?} (zoom {zoom:.2}) num conteúdo de \
             {:?}; esperado retângulo dentro do conteúdo da janela.",
            conteudo_logico
        ));
    }
    diag!("[ggb-vista] via=snapshot rect-css={x:.0},{y:.0} {largura:.0}x{altura:.0} zoom={zoom:.2}");
    let (tx_foto, rx_foto) = mpsc::channel::<Result<Vec<u8>, String>>();
    janela
        .with_webview(move |pv| {
            let webview: &objc2_web_kit::WKWebView =
                unsafe { &*pv.inner().cast::<objc2_web_kit::WKWebView>() };
            let mtm = objc2::MainThreadMarker::new()
                .expect("vista: o snapshot roda fora da main thread.");
            let configuracao = unsafe { objc2_web_kit::WKSnapshotConfiguration::new(mtm) };
            unsafe {
                configuracao.setRect(objc2_core_foundation::CGRect {
                    origin: objc2_core_foundation::CGPoint { x: px, y: py },
                    size: objc2_core_foundation::CGSize { width: pw, height: ph },
                });
                configuracao.setAfterScreenUpdates(true);
            }
            let bloco = block2::RcBlock::new(
                move |imagem: *mut objc2_app_kit::NSImage,
                      erro: *mut objc2_foundation::NSError| {
                    let _ = tx_foto.send(crate::impressao::imagem_para_png_bytes(
                        imagem, erro, "vista",
                    ));
                },
            );
            unsafe {
                webview.takeSnapshotWithConfiguration_completionHandler(
                    Some(&configuracao),
                    &bloco,
                )
            };
        })
        .map_err(|erro| format!("vista: o snapshot não iniciou ({erro})."))?;
    rx_foto
        .recv_timeout(Duration::from_secs(15))
        .map_err(|_| "vista: o snapshot não voltou em 15 s.".to_string())?
}

/// O `CapturePreview` do WebView2 (PNG da webview inteira no stream):
/// o `capturePage` da 1.5.3 no Windows, sem permissão do sistema.
#[cfg(windows)]
pub(crate) async fn capturar_snapshot_windows(
    janela: &tauri::WebviewWindow,
) -> Result<Vec<u8>, String> {
    use webview2_com::{Microsoft::Web::WebView2::Win32::*, *};
    use windows::Win32::{
        Foundation::HGLOBAL, System::Com::StructuredStorage::CreateStreamOnHGlobal,
    };
    // `Result` qualificado: o glob do webview2_com sombreia o `Result`
    // padrão com o alias deles de 1 parâmetro (`webview2_com::Result<T>`,
    // CI Windows 49047668851/49048666510, E0107 no turbofish).
    let (tx_foto, rx_foto) =
        std::sync::mpsc::channel::<std::result::Result<Vec<u8>, String>>();
    let tx_no_handler = tx_foto.clone();
    // O stream e o handler nascem DENTRO do `with_webview`: o `IStream`
    // não é `Send` (`NonNull<c_void>` dentro do `IUnknown`) e o closure
    // do `with_webview` exige `Send` (CI Windows 49049621870, E0277).
    // O `CapturePreview` registra o handler no WebView2, que o mantém
    // vivo por refcount até completar — criá-lo aqui dentro não o
    // encurta.
    janela
        .with_webview(move |pv| {
            let stream = match unsafe {
                CreateStreamOnHGlobal(HGLOBAL(std::ptr::null_mut()), true)
            } {
                Ok(stream) => stream,
                Err(erro) => {
                    let _ = tx_foto.send(Err(format!(
                        "vista: o stream da captura não abriu ({erro})."
                    )));
                    return;
                }
            };
            let stream_no_handler = stream.clone();
            let handler = CapturePreviewCompletedHandler::create(Box::new(
                move |erro: windows::core::Result<()>| {
                    let resultado = erro
                        .map_err(|erro| {
                            format!("vista: a captura do WebView2 falhou ({erro}).")
                        })
                        .and_then(|()| ler_stream_todo(&stream_no_handler));
                    let _ = tx_no_handler.send(resultado);
                    Ok(())
                },
            ));
            let webview = unsafe { pv.controller().CoreWebView2() };
            let iniciada = webview.and_then(|webview| {
                unsafe {
                    webview.CapturePreview(
                        COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG,
                        &stream,
                        &handler,
                    )
                }
            });
            if let Err(erro) = iniciada {
                let _ = tx_foto.send(Err(format!(
                    "vista: a captura do WebView2 não iniciou ({erro})."
                )));
            }
        })
        .map_err(|erro| format!("vista: a captura do WebView2 não iniciou ({erro})."))?;
    rx_foto
        .recv_timeout(Duration::from_secs(15))
        .map_err(|_| "vista: a captura do WebView2 não voltou em 15 s.".to_string())?
}

/// Lê um `IStream` do começo ao fim (depois do `CapturePreview`).
#[cfg(windows)]
fn ler_stream_todo(stream: &windows::Win32::System::Com::IStream) -> Result<Vec<u8>, String> {
    use windows::Win32::System::Com::STREAM_SEEK_SET;
    unsafe { stream.Seek(0, STREAM_SEEK_SET, None) }
        .map_err(|erro| format!("vista: o stream da captura não voltou ao início ({erro})."))?;
    let mut saida = Vec::new();
    let mut buffer = [0u8; 8192];
    loop {
        let mut lidos = 0u32;
        unsafe {
            stream.Read(
                buffer.as_mut_ptr().cast::<std::ffi::c_void>(),
                buffer.len() as u32,
                Some(&mut lidos),
            )
        }
        .ok()
        .map_err(|erro| format!("vista: a leitura do stream da captura falhou ({erro})."))?;
        if lidos == 0 {
            return Ok(saida);
        }
        saida.extend_from_slice(&buffer[..lidos as usize]);
    }
}

/// O snapshot do WebKitGTK (PNG da área visível via arquivo temporário
/// apagado ao fim): o `capturePage` da 1.5.3 no Linux, sem permissão.
#[cfg(target_os = "linux")]
pub(crate) fn capturar_snapshot_linux(janela: &tauri::WebviewWindow) -> Result<Vec<u8>, String> {
    use std::sync::mpsc;
    use webkit2gtk::{SnapshotOptions, SnapshotRegion, WebViewExt};
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duracao| duracao.as_nanos())
        .unwrap_or(0);
    let caminho_temp = std::env::temp_dir().join(format!(
        "summa-ggb-vista-{}-{nanos}.png",
        std::process::id()
    ));
    let (tx_foto, rx_foto) = mpsc::channel::<Result<Vec<u8>, String>>();
    let caminho_no_callback = caminho_temp.clone();
    janela
        .with_webview(move |pv| {
            pv.inner().snapshot(
                SnapshotRegion::Visible,
                SnapshotOptions::NONE,
                None::<&webkit2gtk::gio::Cancellable>,
                move |resultado| {
                    let foto = resultado
                        .map_err(|erro| format!("vista: o snapshot do WebKitGTK falhou ({erro})."))
                        .and_then(|superficie| {
                            // `write_to_png` do cairo-rs 0.22 escreve num
                            // `Write` (atrás da feature `png`, CI Linux
                            // 49047668851 E0599): arquivo temporário, fecha
                            // antes de reler.
                            {
                                let mut arquivo =
                                    std::fs::File::create(&caminho_no_callback).map_err(
                                        |erro| {
                                            format!(
                                                "vista: o arquivo do snapshot não criou ({erro})."
                                            )
                                        },
                                    )?;
                                superficie.write_to_png(&mut arquivo).map_err(|erro| {
                                    format!("vista: o snapshot não virou PNG ({erro}).")
                                })?;
                            }
                            std::fs::read(&caminho_no_callback).map_err(|erro| {
                                format!("vista: o PNG do snapshot não leu de volta ({erro}).")
                            })
                        });
                    let _ = tx_foto.send(foto);
                },
            );
        })
        .map_err(|erro| format!("vista: o snapshot do WebKitGTK não iniciou ({erro})."))?;
    let bytes = rx_foto
        .recv_timeout(Duration::from_secs(15))
        .map_err(|_| "vista: o snapshot do WebKitGTK não voltou em 15 s.".to_string())?;
    let _ = std::fs::remove_file(&caminho_temp);
    bytes
}

#[cfg(test)]
mod test_vista {
    use super::{
        codificar_png, decodificar_png, dimensoes_png, fator_zoom, recortar_png,
        retangulo_em_pixels,
    };

    /// Pixels sintéticos conhecidos: 4×3, cada pixel com valor próprio.
    fn imagem_sintetica() -> Vec<u8> {
        let mut pixels = Vec::new();
        for indice in 0..12u8 {
            pixels.extend_from_slice(&[indice * 10, indice * 10 + 1, indice * 10 + 2, 255]);
        }
        codificar_png(4, 3, &pixels)
    }

    #[test]
    fn zoom_vem_do_conteudo_sobre_o_viewport_com_trava() {
        assert_eq!(fator_zoom(668.0, 668.0), 1.0);
        assert_eq!(fator_zoom(1002.0, 668.0), 1.5);
        assert_eq!(fator_zoom(668.0, 0.0), 1.0, "viewport zerado vale 1");
        assert_eq!(fator_zoom(f64::NAN, 668.0), 1.0, "NaN vale 1");
        assert_eq!(fator_zoom(100_000.0, 1.0), 4.0, "teto de guarda");
        assert_eq!(fator_zoom(1.0, 100_000.0), 0.25, "piso de guarda");
    }

    #[test]
    fn retangulo_css_vira_pixels_pela_razao_com_bordas_arredondadas() {
        // Imagem 1540x924 sobre viewport de largura 1100: razão 1,4.
        let recorte = retangulo_em_pixels((100.0, 50.0, 200.0, 100.0), 1100.0, 1540, 924);
        assert_eq!(recorte, Some((140, 70, 280, 140)), "{recorte:?}");
    }

    #[test]
    fn retangulo_fora_vazio_ou_invalido_e_none_e_borda_prende() {
        assert_eq!(retangulo_em_pixels((5000.0, 0.0, 100.0, 100.0), 1100.0, 1540, 924), None);
        assert_eq!(retangulo_em_pixels((0.0, 0.0, 0.0, 100.0), 1100.0, 1540, 924), None);
        assert_eq!(retangulo_em_pixels((f64::NAN, 0.0, 10.0, 10.0), 1100.0, 1540, 924), None);
        assert_eq!(retangulo_em_pixels((0.0, 0.0, 10.0, 10.0), 0.0, 1540, 924), None);
        // Ultrapassa a direita: prende na borda da imagem.
        let recorte = retangulo_em_pixels((900.0, 0.0, 500.0, 100.0), 1100.0, 1540, 924);
        assert_eq!(recorte.map(|(x, _, w, _)| (x, w)), Some((1260, 280)), "{recorte:?}");
    }

    #[test]
    fn recorte_preserva_os_pixels_e_as_dimensoes() {
        let png = imagem_sintetica();
        assert_eq!(dimensoes_png(&png).unwrap(), (4, 3));
        let recortado = recortar_png(&png, 1, 1, 2, 1).unwrap();
        assert_eq!(dimensoes_png(&recortado).unwrap(), (2, 1));
        let imagem = decodificar_png(&recortado).unwrap();
        // Linha y=1, colunas x=1..3 são os pixels sintéticos de índice 5 e 6.
        assert_eq!(imagem.pixels, vec![50, 51, 52, 255, 60, 61, 62, 255]);
    }

    #[test]
    fn recorte_fora_da_imagem_recusa_nomeando_o_recebido() {
        let png = imagem_sintetica();
        let erro = recortar_png(&png, 3, 0, 2, 1).unwrap_err();
        assert!(erro.contains("3,0 2x1") && erro.contains("4x3"), "{erro}");
        let erro_vazio = recortar_png(&png, 0, 0, 0, 1).unwrap_err();
        assert!(erro_vazio.contains("esperado recorte não vazio"), "{erro_vazio}");
    }

    #[test]
    fn png_que_nao_e_png_recusa_nomeando_o_esperado() {
        let erro = recortar_png(b"isto nao e png", 0, 0, 1, 1).unwrap_err();
        assert!(erro.contains("esperado PNG de 8 bits"), "{erro}");
        let erro_dim = dimensoes_png(b"curto").unwrap_err();
        assert!(erro_dim.contains("esperado um PNG válido"), "{erro_dim}");
    }
}
