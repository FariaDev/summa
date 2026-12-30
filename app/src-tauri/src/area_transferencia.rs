//! Copiar e colar imagem no Linux. O `navigator.clipboard` do WebKitGTK diz que copiou mesmo
//! quando o compositor recusa a troca (no Wayland, o GTK 3 depende do número do
//! último clique). Aqui a cópia sai por uma conexão própria (`data-control` no
//! Wayland, X11 no resto), sem depender do foco, e só vale depois de lida de
//! volta pelo GTK. Se ela falhar, o GTK tenta por conta dele.
use tauri::AppHandle;

/// `true` só quando o texto (ou a imagem) está mesmo na área de transferência.
#[tauri::command]
pub async fn casca_area_copiar(app: AppHandle, texto: Option<String>, png: Option<String>) -> Result<bool, String> {
    #[cfg(target_os = "linux")]
    return tauri::async_runtime::spawn_blocking(move || linux::copiar(&app, texto, png))
        .await
        .map_err(|e| format!("casca_area_copiar: a tarefa caiu ({e}); esperado copiar e conferir."))?;
    #[cfg(not(target_os = "linux"))]
    {
        let _ = (app, texto, png);
        Err("casca_area_copiar: recebido fora do Linux; esperado `navigator.clipboard`.".to_string())
    }
}

/// O que a pessoa colou: o texto vence a imagem; sem nenhum dos dois, tudo vazio.
#[derive(Default, serde::Serialize)]
pub struct Colado {
    texto: Option<String>,
    /// PNG em base64.
    png: Option<String>,
}

/// Colar no Linux: com uma imagem na área, o WebKitGTK entrega o evento sem ela e
/// sem o texto que veio junto. Aqui se lê o que ele escondeu.
#[tauri::command]
pub async fn casca_area_colar(app: AppHandle) -> Result<Colado, String> {
    #[cfg(target_os = "linux")]
    return tauri::async_runtime::spawn_blocking(move || linux::ler(&app))
        .await
        .map_err(|e| format!("casca_area_colar: a tarefa caiu ({e}); esperado ler a área."));
    #[cfg(not(target_os = "linux"))]
    {
        let _ = app;
        Err("casca_area_colar: recebido fora do Linux; esperado `clipboardData`.".to_string())
    }
}

#[cfg(target_os = "linux")]
mod linux {
    use std::sync::{mpsc, Mutex};
    use std::time::Duration;

    use base64::{engine::general_purpose::STANDARD, Engine};
    use tauri::AppHandle;

    enum Conteudo {
        Texto(String),
        Imagem { largura: usize, altura: usize, rgba: Vec<u8> },
    }

    fn conteudo(texto: Option<String>, png: Option<String>) -> Result<Conteudo, String> {
        if let Some(texto) = texto {
            /* Um NUL faria o GTK entrar em pânico. */
            return Ok(Conteudo::Texto(texto.replace('\0', "")));
        }
        let bytes = STANDARD.decode(png.unwrap_or_default())
            .map_err(|e| format!("casca_area_copiar: recebida imagem inválida ({e}); esperado PNG em base64."))?;
        let imagem = image::load_from_memory_with_format(&bytes, image::ImageFormat::Png)
            .map_err(|e| format!("casca_area_copiar: recebida imagem ilegível ({e}); esperado PNG."))?
            .to_rgba8();
        let (largura, altura) = (imagem.width() as usize, imagem.height() as usize);
        Ok(Conteudo::Imagem { largura, altura, rgba: imagem.into_raw() })
    }

    /// Quem copia no X11 e no Wayland precisa continuar vivo para entregar o texto.
    static AREA: Mutex<Option<arboard::Clipboard>> = Mutex::new(None);

    fn escrever_por_fora(conteudo: &Conteudo) -> Result<(), arboard::Error> {
        let mut area = AREA.lock().unwrap_or_else(|e| e.into_inner());
        if area.is_none() {
            *area = Some(arboard::Clipboard::new()?);
        }
        let Some(aberta) = area.as_mut() else { return Ok(()) };
        let escrito = match conteudo {
            Conteudo::Texto(texto) => aberta.set_text(texto.as_str()),
            Conteudo::Imagem { largura, altura, rgba } => aberta.set_image(arboard::ImageData {
                width: *largura, height: *altura, bytes: rgba.as_slice().into(),
            }),
        };
        /* Uma conexão que caiu não volta: a próxima cópia abre outra. */
        if escrito.is_err() { *area = None; }
        escrito
    }

    fn area_gtk() -> gtk::Clipboard {
        gtk::Clipboard::get(&gtk::gdk::SELECTION_CLIPBOARD)
    }

    /// Roda na thread principal e espera a resposta. O prazo cobre um dono da área
    /// que não responde.
    fn na_principal<T: Send + 'static>(app: &AppHandle, tarefa: impl FnOnce(mpsc::Sender<T>) + Send + 'static) -> Option<T> {
        na_principal_ate(app, Duration::from_secs(2), tarefa)
    }

    fn na_principal_ate<T: Send + 'static>(app: &AppHandle, prazo: Duration, tarefa: impl FnOnce(mpsc::Sender<T>) + Send + 'static) -> Option<T> {
        let (envio, resposta) = mpsc::channel();
        app.run_on_main_thread(move || tarefa(envio)).ok()?;
        resposta.recv_timeout(prazo).ok()
    }

    /// Quem cola tem o foco, então o GTK enxerga a área no X11 e no Wayland.
    pub(super) fn ler(app: &AppHandle) -> super::Colado {
        let texto = na_principal::<Option<String>>(app, |envio| {
            area_gtk().request_text(move |_, lido| { let _ = envio.send(lido.map(str::to_owned)); });
        }).flatten().filter(|t| !t.is_empty());
        if texto.is_some() {
            return super::Colado { texto, png: None };
        }
        let png = ler_png(app);
        super::Colado { texto: None, png: (!png.is_empty()).then(|| STANDARD.encode(png)) }
    }

    /// O PNG original passa sem mexer; outro formato (BMP, JPEG) é convertido. O prazo é
    /// maior porque o programa de captura pode montar o PNG só na hora do pedido.
    fn ler_png(app: &AppHandle) -> Vec<u8> {
        na_principal_ate(app, Duration::from_secs(8), |envio| {
            area_gtk().request_contents(&gtk::gdk::Atom::intern("image/png"), move |area, lido| {
                let png = lido.data();
                if !png.is_empty() {
                    let _ = envio.send(png);
                    return;
                }
                area.request_image(move |_, imagem| {
                    let _ = envio.send(imagem.and_then(|i| i.save_to_bufferv("png", &[]).ok()).unwrap_or_default());
                });
            });
        }).unwrap_or_default()
    }

    fn esta_na_area(app: &AppHandle, conteudo: &Conteudo) -> bool {
        match conteudo {
            Conteudo::Texto(texto) => na_principal::<Option<String>>(app, |envio| {
                area_gtk().request_text(move |_, lido| { let _ = envio.send(lido.map(str::to_owned)); });
            }).flatten().as_deref() == Some(texto.as_str()),
            Conteudo::Imagem { largura, altura, .. } => na_principal::<Option<(i32, i32)>>(app, |envio| {
                area_gtk().request_image(move |_, lida| { let _ = envio.send(lida.map(|i| (i.width(), i.height()))); });
            }).flatten() == Some((*largura as i32, *altura as i32)),
        }
    }

    /// O compositor avisa o GTK da troca um instante depois.
    fn chegou(app: &AppHandle, conteudo: &Conteudo) -> bool {
        (0..6).any(|_| {
            std::thread::sleep(Duration::from_millis(40));
            esta_na_area(app, conteudo)
        })
    }

    fn escrever_pelo_gtk(app: &AppHandle, conteudo: &Conteudo) {
        match conteudo {
            Conteudo::Texto(texto) => {
                let texto = texto.clone();
                na_principal(app, move |envio| { area_gtk().set_text(&texto); let _ = envio.send(()); });
            }
            Conteudo::Imagem { largura, altura, rgba } => {
                let (bytes, l, a) = (gtk::glib::Bytes::from(rgba), *largura as i32, *altura as i32);
                na_principal(app, move |envio| {
                    area_gtk().set_image(&gtk::gdk_pixbuf::Pixbuf::from_bytes(
                        &bytes, gtk::gdk_pixbuf::Colorspace::Rgb, true, 8, l, a, l * 4,
                    ));
                    let _ = envio.send(());
                });
            }
        }
    }

    pub(super) fn copiar(app: &AppHandle, texto: Option<String>, png: Option<String>) -> Result<bool, String> {
        let conteudo = conteudo(texto, png)?;
        match escrever_por_fora(&conteudo) {
            Ok(()) if chegou(app, &conteudo) => return Ok(true),
            Ok(()) => diag!("[copiar] a área não recebeu a cópia; tentando pelo GTK"),
            Err(erro) => diag!("[copiar] sem acesso direto à área ({erro}); tentando pelo GTK"),
        }
        escrever_pelo_gtk(app, &conteudo);
        Ok(chegou(app, &conteudo))
    }
}
