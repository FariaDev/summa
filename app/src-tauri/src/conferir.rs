//! Conferir (B.5): o mundo da captura de janela no macOS, em Rust próprio.
//!
//! Espelha o host fiel (`desk/conferir-host.cjs` + `desk/capture-mac.cjs` +
//! `visual-check/windows.swift`): listar exige Gravação de Tela (pede e
//! relê), a lista traz só janelas da camada 0 com `id/app/title/bounds`, e
//! capturar devolve PNG validado como data URL. A diferença inevitável é o
//! mecanismo de pixels: o `CGWindowListCreateImage` que o `screencapture -l`
//! usava por baixo foi removido no macOS 15+, então a captura usa o
//! ScreenCaptureKit (`SCScreenshotManager`), que é o caminho suportado.
//! A decisão de qual janela (Bend `core/conferir.bend`) fica no shim JS,
//! como o host fiel fazia sobre o núcleo gerado.

use serde::Serialize;
use std::sync::{Mutex, OnceLock};
use tauri::State;

/// Textos do catálogo pt-BR da 1.5.3 (`desk/src/locales/pt-BR.json`), os
/// mesmos que o host fiel lançava — o toast do renderer mostra a mensagem.
pub const ERRO_PERMISSAO: &str = "Autorize Gravação de Tela para a Summa em Ajustes do Sistema > Privacidade e Segurança > Gravação de Tela. Depois reabra o aplicativo.";
pub const ERRO_NAO_PNG: &str = "A captura não produziu uma imagem PNG válida.";
pub const ERRO_LISTA: &str = "Não foi possível listar as janelas abertas.";
/* Texto fiel restaurado quando a captura Windows foi portada (fatia
   capturar-Windows): o porte agora captura dos dois lados, como a 1.5.3. */
pub const ERRO_PLATAFORMA: &str = "Conferir está disponível no macOS e no Windows.";
pub const ERRO_JANELA_SUMIU: &str = "Essa janela não está mais aberta. Atualize a lista e escolha de novo.";
/// `err.capture.minimized` / `err.capture.renderFail` / `err.capture.openFirst`
/// do catálogo fiel (`{app}` interpolado na hora, como o `uiMsg` fiel).
pub const ERRO_MINIMIZADA: &str = "A janela do {app} está minimizada. Restaure e tente de novo.";
pub const ERRO_RENDER: &str = "Não foi possível capturar {app}: a janela não desenhou o próprio conteúdo. Nenhum pixel da tela foi capturado. Restaure ou reabra a janela e tente de novo.";
pub const ERRO_ABRIR_PRIMEIRO: &str = "Abra o {app} primeiro: a janela dele não foi encontrada para a captura.";
/// Adendo B5#7: os mesmos textos no catálogo EN fiel (`en.json`,
/// `err.capture.*`/`err.conferir.*`) — com a interface em inglês, o erro
/// do Conferir sai em inglês, como na 1.5.3.
pub const ERRO_PERMISSAO_EN: &str = "Allow Screen Recording for Summa in System Settings > Privacy & Security > Screen Recording. Then reopen the app.";
pub const ERRO_NAO_PNG_EN: &str = "The capture did not produce a valid PNG image.";
pub const ERRO_LISTA_EN: &str = "Could not list the open windows.";
pub const ERRO_PLATAFORMA_EN: &str = "Check is available on macOS and Windows.";
pub const ERRO_JANELA_SUMIU_EN: &str = "That window is no longer open. Refresh the list and pick again.";
pub const ERRO_MINIMIZADA_EN: &str = "The {app} window is minimized. Restore it and try again.";
pub const ERRO_RENDER_EN: &str = "Could not capture {app}: the window did not draw its contents. No screen pixels were captured. Restore or reopen the window and try again.";
pub const ERRO_ABRIR_PRIMEIRO_EN: &str = "Open {app} first: its window was not found to capture.";
pub const ACELERADOR_GLOBAL: &str = "CommandOrControl+Shift+C";

/// Os textos de erro do Conferir no idioma da interface guardada
/// (`uiLanguage` do estado isolado; `en` escolhe o catálogo EN, o resto
/// fica no PT da 1.5.3 — a mesma regra do `idioma_salvo_do_estado`).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct TextosConferir {
    pub permissao: &'static str,
    pub nao_png: &'static str,
    pub lista: &'static str,
    pub plataforma: &'static str,
    pub janela_sumiu: &'static str,
    /// Com `{app}` para interpolar (só o caminho Windows os usa).
    pub minimizada: &'static str,
    pub render: &'static str,
    pub abrir_primeiro: &'static str,
}

impl TextosConferir {
    pub fn do_idioma(idioma: Option<&str>) -> Self {
        if idioma == Some("en") {
            TextosConferir {
                permissao: ERRO_PERMISSAO_EN,
                nao_png: ERRO_NAO_PNG_EN,
                lista: ERRO_LISTA_EN,
                plataforma: ERRO_PLATAFORMA_EN,
                janela_sumiu: ERRO_JANELA_SUMIU_EN,
                minimizada: ERRO_MINIMIZADA_EN,
                render: ERRO_RENDER_EN,
                abrir_primeiro: ERRO_ABRIR_PRIMEIRO_EN,
            }
        } else {
            TextosConferir {
                permissao: ERRO_PERMISSAO,
                nao_png: ERRO_NAO_PNG,
                lista: ERRO_LISTA,
                plataforma: ERRO_PLATAFORMA,
                janela_sumiu: ERRO_JANELA_SUMIU,
                minimizada: ERRO_MINIMIZADA,
                render: ERRO_RENDER,
                abrir_primeiro: ERRO_ABRIR_PRIMEIRO,
            }
        }
    }
}

/// Os textos no idioma guardado no estado isolado (lido na hora: a
/// troca de idioma na casca vale já para a próxima captura).
pub fn textos_salvos() -> TextosConferir {
    /* P2-6: o idioma resolvido (salvo > sistema), como o `ui()` do host
       fiel — antes só o salvo, e o virgem em sistema `en` lia os erros
       do Conferir em PT. */
    TextosConferir::do_idioma(Some(crate::idioma_resolvido_do_processo()))
}

/// A captura nativa compilada para a plataforma é o equivalente do porte
/// à existência do helper `visual-check/windows` na fiel
/// (`boot-host.mts:236,239`): macOS captura pelo ScreenCaptureKit e
/// Windows pelo PrintWindow, ambos no próprio binário; o resto não tem
/// captura. Nenhuma checagem de permissão aqui — a fiel também só olha a
/// existência do helper (`state.mjs:276-316`).
fn captura_nativa_compilada() -> bool {
    cfg!(any(target_os = "macos", target_os = "windows"))
}

/// Decisão pura da disponibilidade da captura de janela com os fatos do
/// ambiente passados por parâmetro:
/// - `SUMMA_NATIVO_CAPTURA_FIXTURE` `"0"`/`"1"` força o estado (costura de
///   teste); outro valor ou ausência cai na regra da fiel;
/// - Windows sempre pode (PowerShell do sistema);
/// - macOS pode quando a captura nativa está compilada (`captura_nativa`,
///   equivalente ao helper `visual-check/windows` da fiel);
/// - demais sistemas não.
pub fn capturar_disponivel_em(
    plataforma: &str,
    fixture: Option<&str>,
    captura_nativa: bool,
) -> bool {
    match fixture {
        Some("0") => false,
        Some("1") => true,
        _ => match plataforma {
            "windows" => true,
            "macos" => captura_nativa,
            _ => false,
        },
    }
}

/// A costura `SUMMA_NATIVO_CAPTURA_FIXTURE` espelha a
/// `LEARNING_DESK_CAPTURE_FIXTURE` da fiel para o harness poder
/// anunciar o mesmo estado da árvore comparada; sem a env, lê a regra
/// da fiel no ambiente real.
pub fn capturar_disponivel() -> bool {
    capturar_disponivel_de(crate::prova_envs::captura_fixture().as_deref())
}

/// O valor anunciado pela costura de fixture: `"0"` força
/// indisponível, `"1"` força disponível; qualquer outro valor (ou a
/// ausência dela) vale a regra da fiel no ambiente real.
pub fn capturar_disponivel_de(fixture: Option<&str>) -> bool {
    let plataforma = std::env::consts::OS;
    let captura_nativa = captura_nativa_compilada();
    capturar_disponivel_em(plataforma, fixture, captura_nativa)
}

/// O registro do atalho global só vale com os três simultâneos: a chave
/// ligada pelo usuário, a captura disponível e a flag `desk.conferir`
/// ligada (o interruptor único do `desk-menu.cjs:75-78` fiel).
pub fn deve_registrar_global(enabled: bool, disponivel: bool, desk_conferir: bool) -> bool {
    enabled && disponivel && desk_conferir
}

/// Limites de uma janela crua, com as chaves do helper fiel
/// (`Width`/`Height`/`X`/`Y` do `kCGWindowBounds`).
#[derive(Debug, Clone, Serialize)]
pub struct LimitesJanela {
    #[serde(rename = "X")]
    pub x: f64,
    #[serde(rename = "Y")]
    pub y: f64,
    #[serde(rename = "Width")]
    pub width: f64,
    #[serde(rename = "Height")]
    pub height: f64,
}

/// Uma janela aberta como o helper `visual-check/windows` devolvia.
#[derive(Debug, Clone, Serialize)]
pub struct JanelaBruta {
    pub id: u32,
    pub app: String,
    pub title: String,
    pub bounds: LimitesJanela,
}

/// Resposta do mundo de listagem, no formato do helper fiel:
/// `{permission, windows}` — o shim relê a permissão como o
/// `capture-mac.cjs` relia.
#[derive(Debug, Serialize)]
pub struct ListaMundo {
    pub permission: bool,
    pub windows: Vec<JanelaBruta>,
}

/// Põe na ordem RGBA, opacos, os pixels que o `GetDIBits` devolve em BGRX: o
/// GDI não usa o 4º byte e o deixa em 0, que no PNG seria imagem transparente.
#[cfg_attr(not(windows), allow(dead_code))]
fn bgrx_para_rgba_opaco(pixels: &mut [u8]) {
    for pixel in pixels.chunks_exact_mut(4) {
        pixel.swap(0, 2);
        pixel[3] = 255;
    }
}

/// O nome do programa sem o `.exe`, em qualquer caixa (`XOURNALPP.EXE`).
#[cfg_attr(not(windows), allow(dead_code))]
fn nome_sem_exe(base: &str) -> &str {
    let corte = base.len().saturating_sub(4);
    match base.get(corte..) {
        Some(fim) if fim.eq_ignore_ascii_case(".exe") => &base[..corte],
        _ => base,
    }
}

/// PNG de verdade: ao menos 100 bytes e a assinatura `\x89PNG` — a mesma
/// guarda que o host fiel aplicava ao arquivo do `screencapture`.
pub fn validar_png(bytes: &[u8], nao_png: &str) -> Result<(), String> {
    const ASSINATURA: [u8; 4] = [0x89, b'P', b'N', b'G'];
    if bytes.len() < 100 || bytes[..4] != ASSINATURA {
        return Err(format!(
            "casca_capturar_janela: recebido PNG de {} bytes sem a assinatura PNG; \
             esperado PNG válido com 100+ bytes ({nao_png})",
            bytes.len()
        ));
    }
    Ok(())
}

/// Lista as janelas visíveis (camada 0), pedindo Gravação de Tela antes —
/// o `listWindowsMac` fiel, com o pedido feito pelo processo do app.
#[tauri::command]
pub fn casca_capturar_listar() -> Result<ListaMundo, String> {
    let textos = textos_salvos();
    #[cfg(target_os = "macos")]
    {
        mundo::listar(&textos)
    }
    #[cfg(target_os = "windows")]
    {
        nativo_win::listar(&textos)
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        Err(textos.plataforma.to_string())
    }
}

/// Captura UMA janela (`id` do sistema) e devolve a data URL PNG —
/// o `captureWindow` fiel, sem arquivo temporário de `screencapture`.
/// O erro carrega a mensagem do catálogo, que o renderer mostra em toast.
#[tauri::command]
pub async fn casca_capturar_janela(
    app: tauri::AppHandle,
    id: u32,
) -> Result<String, String> {
    #[cfg(target_os = "macos")]
    {
        let textos = textos_salvos();
        let escala = escala_da_janela(&app);
        let bytes = tauri::async_runtime::spawn_blocking(move || mundo::capturar(id, escala, textos))
        .await
        .map_err(|erro| format!("casca_capturar_janela: a captura foi cancelada: {erro}"))??;
        validar_png(&bytes, textos.nao_png)?;
        Ok(format!(
            "data:image/png;base64,{}",
            crate::base64_codificar(&bytes)
        ))
    }
    #[cfg(target_os = "windows")]
    {
        let _ = &app;
        let textos = textos_salvos();
        let bytes = tauri::async_runtime::spawn_blocking(move || nativo_win::capturar(id, textos))
            .await
            .map_err(|erro| format!("casca_capturar_janela: a captura foi cancelada: {erro}"))??;
        validar_png(&bytes, textos.nao_png)?;
        Ok(format!(
            "data:image/png;base64,{}",
            crate::base64_codificar(&bytes)
        ))
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = (app, id);
        Err(textos_salvos().plataforma.to_string())
    }
}

/// Fator de escala da janela principal (Retina = 2.0), para dimensionar a
/// captura do ScreenCaptureKit em pixels, como o `screencapture -l` fazia.
#[cfg(target_os = "macos")]
fn escala_da_janela(app: &tauri::AppHandle) -> f64 {
    use tauri::Manager;
    app.get_webview_window("principal")
        .and_then(|janela| janela.scale_factor().ok())
        .filter(|escala| *escala > 0.0)
        .unwrap_or(2.0)
}

/// Captura do Windows, porte do `capture-win.cjs` fiel: listar os
/// processos com janela (EnumWindows visíveis com título; `id` é o
/// PID, como no listing do PowerShell fiel) e renderizar a janela
/// principal do PID com `PrintWindow(PW_RENDERFULLCONTENT)` — sem
/// ler pixels da tela. DPI-aware como o script fiel (o retângulo
/// bate com os pixels físicos). Os erros seguem as situações do
/// script: sem janela → abrir primeiro (processo vivo) ou janela
/// sumiu (processo morto); minimizada → o texto do catálogo com o
/// nome do processo; `PrintWindow` recusou → render do catálogo.
#[cfg(target_os = "windows")]
mod nativo_win {
    use super::{bgrx_para_rgba_opaco, nome_sem_exe, JanelaBruta, LimitesJanela, ListaMundo, TextosConferir};
    use std::sync::OnceLock;
    use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM, RECT};
    use windows::Win32::Graphics::Gdi::{
        CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC, GetDIBits,
        ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, DIB_RGB_COLORS,
    };
    use windows::Win32::Storage::Xps::{PrintWindow, PRINT_WINDOW_FLAGS};
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowRect, GetWindowTextLengthW, GetWindowTextW,
        GetWindowThreadProcessId, IsIconic, IsWindowVisible, SetProcessDPIAware,
    };
    use windows::core::BOOL;

    struct Achada {
        hwnd: HWND,
        pid: u32,
        titulo: String,
        rect: RECT,
    }

    fn dpi_uma_vez() {
        static FEITO: OnceLock<()> = OnceLock::new();
        FEITO.get_or_init(|| {
            let _ = unsafe { SetProcessDPIAware() };
        });
    }

    fn texto_da_janela(hwnd: HWND) -> String {
        unsafe {
            let n = GetWindowTextLengthW(hwnd);
            if n <= 0 {
                return String::new();
            }
            let mut buf = vec![0u16; n as usize + 1];
            let copiados = GetWindowTextW(hwnd, &mut buf);
            if copiados <= 0 {
                return String::new();
            }
            String::from_utf16_lossy(&buf[..copiados as usize])
        }
    }

    unsafe extern "system" fn coletar(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let coleta = unsafe { &mut *(lparam.0 as *mut Vec<Achada>) };
        if unsafe { IsWindowVisible(hwnd).as_bool() } {
            let mut pid = 0u32;
            unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
            let mut rect = RECT::default();
            if unsafe { GetWindowRect(hwnd, &mut rect) }.is_ok() {
                coleta.push(Achada {
                    hwnd,
                    pid,
                    titulo: texto_da_janela(hwnd),
                    rect,
                });
            }
        }
        BOOL(1)
    }

    fn enumerar() -> Result<Vec<Achada>, ()> {
        dpi_uma_vez();
        let mut achadas: Vec<Achada> = Vec::new();
        let ponteiro = LPARAM(&mut achadas as *mut Vec<Achada> as isize);
        unsafe { EnumWindows(Some(coletar), ponteiro) }.map_err(|_| ())?;
        Ok(achadas)
    }

    fn nome_processo(pid: u32) -> String {
        let handle = match unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) } {
            Ok(handle) => handle,
            Err(_) => return String::new(),
        };
        let mut buf = vec![0u16; 1024];
        let mut tamanho = buf.len() as u32;
        let ok = unsafe {
            QueryFullProcessImageNameW(
                handle,
                PROCESS_NAME_WIN32,
                windows::core::PWSTR(buf.as_mut_ptr()),
                &mut tamanho,
            )
            .is_ok()
        };
        let _ = unsafe { CloseHandle(handle) };
        if !ok {
            return String::new();
        }
        let caminho = String::from_utf16_lossy(&buf[..tamanho as usize]);
        let base = caminho.rsplit(['\\', '/']).next().unwrap_or(&caminho);
        nome_sem_exe(base).to_owned()
    }

    fn processo_vivo(pid: u32) -> bool {
        match unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) } {
            Ok(handle) => {
                let _ = unsafe { CloseHandle(handle) };
                true
            }
            Err(_) => false,
        }
    }

    fn rotulo(pid: u32) -> String {
        let nome = nome_processo(pid);
        if nome.is_empty() {
            format!("processo {pid}")
        } else {
            nome
        }
    }

    /// Renderiza o HWND com PrintWindow e devolve os pixels RGBA.
    fn renderizar(hwnd: HWND, largura: i32, altura: i32) -> Option<Vec<u8>> {
        renderizar_com(hwnd, largura, altura, 2)
    }

    fn renderizar_com(hwnd: HWND, largura: i32, altura: i32, flags: u32) -> Option<Vec<u8>> {
        let (w, h) = (largura as usize, altura as usize);
        unsafe {
            let tela = GetDC(None);
            if tela.is_invalid() {
                return None;
            }
            let bitmap = CreateCompatibleBitmap(tela, largura, altura);
            let _ = ReleaseDC(None, tela);
            if bitmap.is_invalid() {
                return None;
            }
            let dc = CreateCompatibleDC(None);
            if dc.is_invalid() {
                let _ = DeleteObject(bitmap.into());
                return None;
            }
            let previo = SelectObject(dc, bitmap.into());
            /* PW_RENDERFULLCONTENT (2): desenha o conteúdo inteiro da
               janela, não só a parte visível — o mesmo flag do script. */
            let imprimiu = PrintWindow(hwnd, dc, PRINT_WINDOW_FLAGS(flags)).as_bool();
            let mut bmi = BITMAPINFO::default();
            bmi.bmiHeader = BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: largura,
                biHeight: -altura,
                biPlanes: 1,
                biBitCount: 32,
                ..Default::default()
            };
            let mut pixels = vec![0u8; w * h * 4];
            let linhas = if imprimiu {
                GetDIBits(
                    dc,
                    bitmap,
                    0,
                    altura as u32,
                    Some(pixels.as_mut_ptr() as *mut core::ffi::c_void),
                    &mut bmi,
                    DIB_RGB_COLORS,
                )
            } else {
                0
            };
            SelectObject(dc, previo);
            DeleteObject(bitmap.into());
            DeleteDC(dc);
            if linhas == 0 {
                return None;
            }
            bgrx_para_rgba_opaco(&mut pixels);
            Some(pixels)
        }
    }

    pub fn listar(textos: &TextosConferir) -> Result<ListaMundo, String> {
        let achadas = enumerar().map_err(|_| textos.lista.to_string())?;
        Ok(ListaMundo {
            permission: true,
            windows: achadas
                .into_iter()
                .filter(|a| !a.titulo.is_empty())
                .map(|a| JanelaBruta {
                    id: a.pid,
                    app: nome_processo(a.pid),
                    title: a.titulo,
                    bounds: LimitesJanela {
                        x: a.rect.left as f64,
                        y: a.rect.top as f64,
                        width: (a.rect.right - a.rect.left) as f64,
                        height: (a.rect.bottom - a.rect.top) as f64,
                    },
                })
                .collect(),
        })
    }

    pub fn capturar(pid: u32, textos: TextosConferir) -> Result<Vec<u8>, String> {
        let nome = rotulo(pid);
        let achadas = enumerar().map_err(|_| textos.render.replace("{app}", &nome))?;
        let alvo = achadas
            .iter()
            .filter(|a| a.pid == pid)
            .max_by_key(|a| (a.rect.right - a.rect.left) * (a.rect.bottom - a.rect.top));
        let Some(alvo) = alvo else {
            return Err(if processo_vivo(pid) {
                textos.abrir_primeiro.replace("{app}", &nome)
            } else {
                textos.janela_sumiu.to_string()
            });
        };
        let largura = alvo.rect.right - alvo.rect.left;
        let altura = alvo.rect.bottom - alvo.rect.top;
        if unsafe { IsIconic(alvo.hwnd).as_bool() } || largura <= 0 || altura <= 0 {
            return Err(textos.minimizada.replace("{app}", &nome));
        }
        let rgba = renderizar(alvo.hwnd, largura, altura)
            .ok_or_else(|| textos.render.replace("{app}", &nome))?;
        Ok(crate::vista::codificar_png(largura as u32, altura as u32, &rgba))
    }

    #[cfg(test)]
    mod testes {
        use super::*;
        use std::sync::mpsc;
        use std::time::{Duration, Instant};
        use windows::Win32::Foundation::{COLORREF, LRESULT, RECT, WPARAM};
        use windows::Win32::Graphics::Gdi::{
            BeginPaint, CreateSolidBrush, EndPaint, FillRect, HDC, PAINTSTRUCT,
        };
        use windows::Win32::UI::WindowsAndMessaging::{
            CreateWindowExW, DefWindowProcW, DispatchMessageW, GetClientRect, GetMessageW,
            PostMessageW, RegisterClassExW, ShowWindow, TranslateMessage, CS_HREDRAW, CS_VREDRAW,
            MSG, SW_SHOW, WINDOW_EX_STYLE, WINDOW_STYLE, WNDCLASS_STYLES, WNDCLASSEXW, WM_CLOSE,
            WM_PAINT, WM_PRINT, WS_OVERLAPPEDWINDOW,
        };
        use windows::core::w;

        static PINTURAS_PAINT: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
        static PINTURAS_PRINT: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);

        /// Vermelho da janela de prova (COLORREF 0x00BBGGRR: RGB 200,30,30).
        const VERMELHO: COLORREF = COLORREF(0x001e1ec8);

        unsafe extern "system" fn proc_janela(
            hwnd: HWND,
            msg: u32,
            wparam: WPARAM,
            lparam: LPARAM,
        ) -> LRESULT {
            unsafe {
                match msg {
                    WM_PAINT => {
                        PINTURAS_PAINT.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
                        let mut ps = PAINTSTRUCT::default();
                        let dc = BeginPaint(hwnd, &mut ps);
                        let mut rect = RECT::default();
                        let _ = GetClientRect(hwnd, &mut rect);
                        let pincel = CreateSolidBrush(VERMELHO);
                        FillRect(dc, &rect, pincel);
                        DeleteObject(pincel.into());
                        EndPaint(hwnd, &ps);
                        LRESULT(0)
                    }
                    WM_PRINT => {
                        PINTURAS_PRINT.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
                        let dc = HDC(wparam.0 as *mut core::ffi::c_void);
                        let mut rect = RECT::default();
                        let _ = GetClientRect(hwnd, &mut rect);
                        let pincel = CreateSolidBrush(VERMELHO);
                        FillRect(dc, &rect, pincel);
                        DeleteObject(pincel.into());
                        /* Sem DefWindowProcW: ele reenvia ERASE/PAINT ao
                           mesmo DC e apagaria o preenchimento. Quem recebe
                           WM_PRINT desenha no DC e responde 0. */
                        LRESULT(0)
                    }
                    _ => DefWindowProcW(hwnd, msg, wparam, lparam),
                }
            }
        }

        /// Prova de campo (roda no CI Windows): cria uma janela de
        /// verdade pintada de vermelho, lista pelo caminho nativo e
        /// captura com PrintWindow — PNG com assinatura, dimensões do
        /// retângulo e o vermelho presente. Sem isto, "captura no
        /// Windows" seria só compilação (decisão do Duet, 09:25 BRT).
        /// O alvo é uma janela própria porque o Bloco de Notas
        /// empacotado do runner renderiza preto sob PrintWindow
        /// (medido em duas tentativas de CI); o pipeline exercitado
        /// (EnumWindows → PrintWindow → GetDIBits → PNG) é o mesmo.
        #[test]
        #[ignore = "requer desktop Windows real: no runner do CI o PrintWindow devolve true sem pintar nem enviar WM_PRINT (medido jun/2026, ver RESULTADO-B11-CAPTURAR-WINDOWS.md); rodar com --ignored --nocapture numa maquina Windows com tela"]
        fn captura_real_janela_do_sistema() {
            let (tx, rx) = mpsc::channel::<usize>();
            std::thread::spawn(move || {
                unsafe {
                    let nome_classe = w!("SummaProvaCaptura");
                    let classe = WNDCLASSEXW {
                        cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
                        style: WNDCLASS_STYLES(CS_HREDRAW.0 | CS_VREDRAW.0),
                        lpfnWndProc: Some(proc_janela),
                        lpszClassName: nome_classe,
                        ..Default::default()
                    };
                    RegisterClassExW(&classe);
                    let hwnd = CreateWindowExW(
                        WINDOW_EX_STYLE(0),
                        nome_classe,
                        w!("Prova Captura"),
                        WS_OVERLAPPEDWINDOW,
                        100,
                        100,
                        400,
                        300,
                        None,
                        None,
                        None,
                        None,
                    )
                    .unwrap_or_default();
                    ShowWindow(hwnd, SW_SHOW);
                    let _ = tx.send(hwnd.0 as usize);
                    let mut msg = MSG::default();
                    while GetMessageW(&mut msg, None, 0, 0).0 > 0 {
                        let _ = TranslateMessage(&msg);
                        DispatchMessageW(&msg);
                    }
                }
            });
            let hwnd_bits = rx
                .recv_timeout(Duration::from_secs(15))
                .expect("a thread da janela tinha de criá-la");
            let hwnd = HWND(hwnd_bits as *mut core::ffi::c_void);
            assert!(!hwnd.0.is_null(), "CreateWindowExW devolveu janela nula");
            let pid = std::process::id();
            let limite = Instant::now() + Duration::from_secs(30);
            let mut janela = None;
            while Instant::now() < limite {
                janela = enumerar()
                    .unwrap_or_default()
                    .into_iter()
                    .find(|a| {
                        a.hwnd.0 as usize == hwnd_bits
                            && a.rect.right - a.rect.left > 50
                            && a.rect.bottom - a.rect.top > 50
                    });
                if janela.is_some() {
                    break;
                }
                std::thread::sleep(Duration::from_millis(250));
            }
            let janela = janela.expect("a janela de prova não apareceu na enumeração em 30 s");
            let textos = TextosConferir::do_idioma(Some("pt-BR"));
            let lista = listar(&textos).expect("listar pelo caminho nativo não pode falhar");
            assert!(
                lista.windows.iter().any(|j| j.id == pid),
                "o pid {pid} tinha de estar na lista nativa"
            );
            let (largura, altura) = (
                (janela.rect.right - janela.rect.left) as u32,
                (janela.rect.bottom - janela.rect.top) as u32,
            );
            /* A janela pode ser enumerada antes da primeira pintura:
               sonda até o vermelho aparecer. */
            let mut rgba = None;
            let mut flag1_ok = false;
            let limite_render = Instant::now() + Duration::from_secs(15);
            while Instant::now() < limite_render {
                if let Some(pixels) = renderizar(janela.hwnd, largura as i32, altura as i32) {
                    if pixels.chunks_exact(4).any(|p| p[0] > 150 && p[1] < 80 && p[2] < 80) {
                        rgba = Some(pixels);
                        break;
                    }
                }
                /* Sonda do caminho clássico (PW_CLIENTONLY=1): o
                   PW_RENDERFULLCONTENT do runner devolve true sem
                   desenhar nem enviar WM_PRINT (medido); se a flag 1
                   pintar, o log desta corrida mostra. */
                if !flag1_ok {
                    if let Some(pixels) =
                        renderizar_com(janela.hwnd, largura as i32, altura as i32, 1)
                    {
                        flag1_ok = pixels
                            .chunks_exact(4)
                            .any(|p| p[0] > 150 && p[1] < 80 && p[2] < 80);
                        if flag1_ok {
                            eprintln!("captura_real diag: flag1 (PW_CLIENTONLY) pintou o vermelho");
                        }
                    }
                }
                std::thread::sleep(Duration::from_millis(300));
            }
            eprintln!(
                "captura_real diag: wm_paint={} wm_print={}",
                PINTURAS_PAINT.load(std::sync::atomic::Ordering::SeqCst),
                PINTURAS_PRINT.load(std::sync::atomic::Ordering::SeqCst)
            );
            let rgba = rgba.expect("PrintWindow tinha de renderizar o vermelho da janela em 15 s");
            eprintln!(
                "captura_real: retangulo={largura}x{altura} amostra_rgba={:?}",
                &rgba[0..16.min(rgba.len())]
            );
            let png = capturar(pid, textos).expect("capturar pelo pid tinha de devolver PNG");
            assert_eq!(&png[0..8], b"\x89PNG\r\n\x1a\n");
            let ihdr_largura = u32::from_be_bytes(png[16..20].try_into().unwrap());
            let ihdr_altura = u32::from_be_bytes(png[20..24].try_into().unwrap());
            assert_eq!((ihdr_largura, ihdr_altura), (largura, altura));
            let _ = unsafe { PostMessageW(Some(hwnd), WM_CLOSE, WPARAM(0), LPARAM(0)) };
        }
    }
}

/// Estado do atalho global ⌘⇧C (`desk/conferir-global-shortcut.cjs`):
/// desligado por padrão, vale na hora, e o registro pode falhar quando
/// outro programa já tem a combinação (a chave fica ligada e o renderer
/// avisa com `registered: false`).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatusGlobal {
    pub enabled: bool,
    pub registered: bool,
    pub capture_available: bool,
    pub accelerator: String,
}

struct InternoGlobal {
    enabled: bool,
    registered: bool,
    ref_hotkey: usize,
    handler_instalado: bool,
}

pub struct EstadoConferirGlobal(pub Mutex<InternoGlobal>);

impl EstadoConferirGlobal {
    pub fn novo() -> Self {
        EstadoConferirGlobal(Mutex::new(InternoGlobal {
            enabled: false,
            registered: false,
            ref_hotkey: 0,
            handler_instalado: false,
        }))
    }

    fn montar_status(interno: &InternoGlobal) -> StatusGlobal {
        StatusGlobal {
            enabled: interno.enabled,
            registered: interno.registered,
            capture_available: capturar_disponivel(),
            accelerator: ACELERADOR_GLOBAL.to_string(),
        }
    }

    /// Trava o interno sem derrubar quem chama (S2): se um panic anterior
    /// envenenou o mutex, recupera o interior em vez de `expect` — o mesmo
    /// espírito de `desklog.rs`/`pending.rs` (`unwrap_or_else(into_inner)`),
    /// porque estas funções devolvem `StatusGlobal`, não `Result` como o
    /// `mesa.rs` que nomeia a trava envenenada. Um atalho quebrado não pode
    /// matar a thread do Carbon nem a do comando.
    fn travar(&self) -> std::sync::MutexGuard<'_, InternoGlobal> {
        self.0.lock().unwrap_or_else(|erro| erro.into_inner())
    }

    /// Aplica `enabled` como o `apply` fiel: sem captura, com a flag
    /// `desk.conferir` desligada ou desligado, solta o registro; com os
    /// três ligados, registra uma vez (Carbon no macOS, plugin no Windows).
    pub fn aplicar(
        &self,
        app: &tauri::AppHandle,
        enabled: bool,
        desk_conferir: bool,
    ) -> StatusGlobal {
        let mut interno = self.travar();
        interno.enabled = enabled;
        let deve = deve_registrar_global(enabled, capturar_disponivel(), desk_conferir);
        #[cfg(target_os = "macos")]
        {
            if !deve {
                let _ = mundo::soltar_atalho(&mut interno);
            } else if !interno.registered {
                interno.registered = mundo::registrar_atalho(app, &mut interno);
            }
        }
        #[cfg(target_os = "windows")]
        {
            if !deve {
                let _ = atalho_win::soltar_atalho(app, &mut interno);
            } else if !interno.registered {
                interno.registered = atalho_win::registrar_atalho(app);
            }
        }
        #[cfg(not(any(target_os = "macos", target_os = "windows")))]
        let _ = app;
        Self::montar_status(&interno)
    }

    /// O `current` do host fiel (`conferir-global-get`).
    pub fn status(&self) -> StatusGlobal {
        let interno = self.travar();
        Self::montar_status(&interno)
    }
}

#[tauri::command]
pub fn casca_conferir_global_obter(estado: State<'_, EstadoConferirGlobal>) -> StatusGlobal {
    estado.status()
}

#[tauri::command]
pub fn casca_conferir_global_definir(
    app: tauri::AppHandle,
    estado: State<'_, EstadoConferirGlobal>,
    enabled: bool,
    desk_conferir: bool,
) -> StatusGlobal {
    estado.aplicar(&app, enabled, desk_conferir)
}

/// O handle que o tratador Carbon do atalho usa para acordar o renderer:
/// o fiel mandava `menu-check` e mostrava a janela; aqui o evento Tauri
/// `casca-menu-check` faz o mesmo pelo shim.
#[cfg(target_os = "macos")]
static APP_DO_ATALHO: OnceLock<tauri::AppHandle> = OnceLock::new();

/// Acorda o renderer quando o ⌘⇧C global dispara: o evento vai SÓ à
/// janela principal (`main.cjs:403` fiel) — a lateral solta carrega a
/// mesma casca e escuta o mesmo canal, então broadcast a rodaria duas
/// vezes. Depois mostra/foca a principal, como o `onTrigger` fiel.
#[cfg(any(target_os = "macos", target_os = "windows", test))]
fn disparar_se_ligado(app: &tauri::AppHandle) {
    use tauri::{Emitter, Manager};
    let Some(estado) = app.try_state::<EstadoConferirGlobal>() else { return };
    let interno = estado.travar();
    if !(interno.enabled && interno.registered) {
        return;
    }
    drop(interno);
    let _ = app.emit_to("principal", "casca-menu-check", ());
    if let Some(janela) = app.get_webview_window("principal") {
        crate::memoria_webview::preparar_visivel(&janela);
        let _ = janela.unminimize();
        let _ = janela.show();
        let _ = janela.set_focus();
    }
}

#[cfg(target_os = "macos")]
fn disparar_atalho_global() {
    let Some(app) = APP_DO_ATALHO.get() else { return };
    disparar_se_ligado(app);
}

#[cfg(target_os = "macos")]
pub(crate) mod mundo;
#[cfg(any(target_os = "windows", test))]
#[allow(dead_code)]
pub(crate) mod atalho_win;
#[cfg(test)]
mod test_conferir {
    use super::{
        capturar_disponivel_de, capturar_disponivel_em, deve_registrar_global,
        validar_png, EstadoConferirGlobal, StatusGlobal, TextosConferir, ACELERADOR_GLOBAL,
        ERRO_NAO_PNG, ERRO_NAO_PNG_EN, ERRO_PERMISSAO_EN, ERRO_PLATAFORMA_EN,
    };

    /// Regra da fiel (`boot-host.mts:236,239`, `state.mjs:276-316`) com
    /// ambiente fake: no macOS a captura nativa compilada equivale ao helper
    /// `visual-check/windows` da fiel (presente → disponível; ausente →
    /// indisponível); Windows sempre pode; Linux nunca; fixture "0"/"1" manda.
    #[test]
    fn decisao_pura_segue_a_regra_da_fiel() {
        assert!(
            capturar_disponivel_em("macos", None, true),
            "macOS com captura nativa compilada é disponível como a fiel com o helper"
        );
        assert!(
            !capturar_disponivel_em("macos", None, false),
            "macOS sem captura nativa compilada é indisponível como a fiel sem o helper"
        );
        assert!(
            capturar_disponivel_em("windows", None, false),
            "Windows usa o PowerShell do sistema, não o helper do macOS"
        );
        assert!(!capturar_disponivel_em("linux", None, false));
        assert!(!capturar_disponivel_em("linux", None, true));
        assert!(!capturar_disponivel_em("macos", Some("0"), true));
        assert!(capturar_disponivel_em("linux", Some("1"), false));
        assert!(!capturar_disponivel_em("macos", Some("sim"), false));
        assert!(capturar_disponivel_em("macos", Some("sim"), true));
    }

    /// O porte tem captura nativa compilada no macOS e no Windows; no Linux
    /// (e no macOS sem compilação, que a costura de fixture cobre acima) não.
    #[test]
    fn captura_nativa_do_ambiente_segue_a_plataforma() {
        assert_eq!(
            capturar_disponivel_de(None),
            cfg!(any(target_os = "macos", target_os = "windows"))
        );
    }

    /// Fix-pastas-fixture: a costura força o estado anunciado pelo
    /// harness ("0" indisponível, "1" disponível); valor estranho ou
    /// ausente volta à regra da fiel no ambiente.
    #[test]
    fn fixture_forca_o_estado_anunciado() {
        assert!(!capturar_disponivel_de(Some("0")));
        assert!(capturar_disponivel_de(Some("1")));
        assert!(!capturar_disponivel_em("macos", Some("0"), true));
        assert!(capturar_disponivel_em("macos", Some("1"), false));
        assert!(!capturar_disponivel_em("macos", Some("sim"), false));
        assert!(capturar_disponivel_em("macos", Some("sim"), true));
        assert!(!capturar_disponivel_em("windows", Some("0"), false));
        assert!(capturar_disponivel_em("linux", Some("1"), false));
    }

    /// P1-1: o global só registra com chave ligada, captura e flag
    /// `desk.conferir` — qualquer um dos três desligado solta o registro.
    #[test]
    fn global_registra_so_com_os_tres_ligados() {
        assert!(deve_registrar_global(true, true, true));
        assert!(!deve_registrar_global(false, true, true));
        assert!(!deve_registrar_global(true, false, true));
        assert!(!deve_registrar_global(true, true, false));
        assert!(!deve_registrar_global(false, false, false));
    }

    /// P0-1: a combinação do Windows é Ctrl+Shift+C, estável entre chamadas.
    #[cfg(any(target_os = "windows", test))]
    #[test]
    fn atalho_windows_eh_ctrl_shift_c() {
        use super::atalho_win::atalho;
        use tauri_plugin_global_shortcut::{Code, Modifiers, Shortcut};
        assert_eq!(atalho(), atalho());
        assert_ne!(atalho(), Shortcut::new(Some(Modifiers::CONTROL), Code::KeyC));
        assert_ne!(atalho(), Shortcut::new(Some(Modifiers::SHIFT), Code::KeyC));
    }

    #[test]
    fn validar_png_exige_assinatura_e_tamanho_minimo() {
        let mut bom = vec![0u8; 120];
        bom[..4].copy_from_slice(&[0x89, b'P', b'N', b'G']);
        assert!(validar_png(&bom, ERRO_NAO_PNG).is_ok());
        let curto = bom[..40].to_vec();
        assert!(validar_png(&curto, ERRO_NAO_PNG).is_err());
        let mut sem_assinatura = vec![0u8; 120];
        sem_assinatura[0] = 0x89;
        assert!(validar_png(&sem_assinatura, ERRO_NAO_PNG).is_err());
        assert!(validar_png(&[], ERRO_NAO_PNG).is_err());
        /* B5#7: o erro carrega o texto do idioma pedido. */
        let erro_en = validar_png(&[], ERRO_NAO_PNG_EN).unwrap_err();
        assert!(erro_en.contains(ERRO_NAO_PNG_EN), "{erro_en}");
    }

    #[test]
    fn textos_do_conferir_seguem_o_idioma_guardado() {
        let en = TextosConferir::do_idioma(Some("en"));
        assert_eq!(en.permissao, ERRO_PERMISSAO_EN);
        assert_eq!(en.nao_png, ERRO_NAO_PNG_EN);
        assert!(en.janela_sumiu.contains("no longer open"), "{}", en.janela_sumiu);
        /* O texto do catálogo fiel voltou com a captura Windows portada. */
        assert_eq!(en.plataforma, ERRO_PLATAFORMA_EN);
        assert!(en.plataforma.contains("macOS and Windows"), "{}", en.plataforma);
        assert!(en.minimizada.contains("{app}"), "{}", en.minimizada);
        let pt = TextosConferir::do_idioma(Some("pt-BR"));
        assert!(pt.plataforma.contains("macOS e no Windows"), "{}", pt.plataforma);
        assert!(pt.permissao.contains("Gravação de Tela"), "{}", pt.permissao);
        assert_eq!(TextosConferir::do_idioma(None), pt);
        assert_eq!(TextosConferir::do_idioma(Some("es")), pt);
    }

    /// O GDI entrega BGRX com o 4º byte em 0: a captura tem de sair opaca e
    /// comprimida, senão some na bandeja e passa do limite do modelo.
    #[test]
    fn captura_do_gdi_vira_png_opaco_e_comprimido() {
        let (largura, altura) = (640u32, 480u32);
        let mut pixels = [30u8, 20, 200, 0].repeat((largura * altura) as usize);
        super::bgrx_para_rgba_opaco(&mut pixels);
        assert_eq!(pixels[..4], [200, 20, 30, 255]);
        let png = crate::vista::codificar_png(largura, altura, &pixels);
        assert!(png.len() < pixels.len() / 50, "PNG sem compressão: {} bytes", png.len());
        let lida = crate::vista::decodificar_png(&png).unwrap();
        assert_eq!((lida.largura, lida.altura), (largura, altura));
        assert_eq!(lida.pixels, pixels);
    }

    #[test]
    fn nome_do_programa_perde_o_exe_em_qualquer_caixa() {
        assert_eq!(super::nome_sem_exe("xournalpp.exe"), "xournalpp");
        assert_eq!(super::nome_sem_exe("XOURNALPP.EXE"), "XOURNALPP");
        assert_eq!(super::nome_sem_exe("xournalpp"), "xournalpp");
        assert_eq!(super::nome_sem_exe("ção"), "ção");
    }

    #[test]
    fn status_global_serializa_no_formato_do_host() {
        let status = StatusGlobal {
            enabled: true,
            registered: false,
            capture_available: true,
            accelerator: ACELERADOR_GLOBAL.to_string(),
        };
        let texto = serde_json::to_string(&status).unwrap();
        assert!(texto.contains("\"captureAvailable\":true"), "{texto}");
        assert!(texto.contains("\"accelerator\":\"CommandOrControl+Shift+C\""), "{texto}");
    }

    /// S2: trava envenenada (panic segurando o mutex) não vira panic de
    /// novo — `status` lê e `travar` recupera o interior para escrita.
    /// (`aplicar`/`disparar_atalho_global` usam o mesmo `travar`; sem um
    /// `AppHandle` real aqui, a prova é a recuperação compartilhada.)
    #[test]
    fn trava_envenenada_recupera_sem_panic() {
        use std::sync::Arc;
        let estado = Arc::new(EstadoConferirGlobal::novo());
        let venenoso = Arc::clone(&estado);
        let resultado = std::thread::spawn(move || {
            let _guard = venenoso.0.lock().unwrap();
            panic!("envenena de mentira (S2)");
        })
        .join();
        assert!(resultado.is_err());
        let status = estado.status();
        assert!(!status.enabled);
        assert!(!status.registered);
        estado.travar().enabled = true;
        assert!(estado.status().enabled);
    }
}
