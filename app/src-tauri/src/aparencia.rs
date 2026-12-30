//! Cor de fundo da janela e ícone do app, no boot e ao salvar o estado.
//!
//! As duas coisas seguem só o tema: a cor da matéria nunca muda o ícone. No
//! macOS o Dock recebe `summa-light-dock.png` no claro; no escuro e no modo
//! tingido ou transparente do sistema fica o ícone do pacote. No Windows a
//! janela recebe `summa-<tema>-256.png`; no Linux nada muda depois do boot.

use std::io::Cursor;
use std::sync::Mutex;
use tauri::Manager;

/// Ícones do pacote usados na criação da janela.
const MESA_ICO: &[u8] = include_bytes!("../../casca-real/assets/mesa.ico");
const MESA_1024_PNG: &[u8] = include_bytes!("../../casca-real/assets/mesa-1024.png");

/// O `--bg` escuro e claro de `casca-real/style.css`.
pub const COR_FUNDO_ESCURA: (u8, u8, u8) = (0x16, 0x16, 0x16);
pub const COR_FUNDO_CLARA: (u8, u8, u8) = (0xff, 0xff, 0xff);
/// O `applied` do `createAppIcon` fiel (`app-icon-host.cjs:96`): vazio,
/// `package` ou o id da variante aplicada.
const ICONE_VAZIO: &str = "";
const ICONE_PACOTE: &str = "package";
static ICONE_APLICADO: Mutex<String> = Mutex::new(String::new());
/// O último tema aplicado no boot ou no save: é o que se reaplica quando o
/// tema do sistema muda.
static TEMA_ATUAL: Mutex<Option<String>> = Mutex::new(None);

/// As duas variantes do ícone.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VarianteIcone {
    Light,
    Dark,
}

impl VarianteIcone {
    /// O trecho do nome do arquivo (`summa-<id>-dock.png` / `-256.png`).
    pub fn id(self) -> &'static str {
        match self {
            VarianteIcone::Light => "light",
            VarianteIcone::Dark => "dark",
        }
    }
}

/// O que o `appIcon.apply` fiel faz numa chamada (`app-icon-host.cjs:98-116`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AcaoIcone {
    Nenhuma,
    AplicarNoDock(VarianteIcone),
    RestaurarPacoteNoDock,
    AplicarNaJanela(VarianteIcone),
}

/// O ícone da janela na criação (`startupWindowIcon` fiel,
/// `app-icon-host.cjs:23-30`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum IconeInicial {
    MesaIco,
    SummaDark256,
    Mesa1024,
}

/// O `startupWindowIcon` fiel (`app-icon-host.cjs:23-30`): Windows usa
/// `mesa.ico`; Linux usa a variante compacta `summa-dark-256.png`
/// quando existe; sem ela e nas demais plataformas, `mesa-1024.png`.
pub fn startup_icone(plataforma: &str, compacto_existe: bool) -> IconeInicial {
    if matches!(plataforma, "win32" | "windows") {
        return IconeInicial::MesaIco;
    }
    if plataforma == "linux" && compacto_existe {
        return IconeInicial::SummaDark256;
    }
    IconeInicial::Mesa1024
}

/// Tema efetivo do estado já interpretado no boot, com o tema forçado do harness por cima.
pub fn tema_do_boot_valor(estado: Option<&serde_json::Value>, tema_forcado: Option<&str>) -> String {
    let tema_salvo = estado
        .and_then(|valor| valor.get("theme"))
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let tema = match tema_salvo {
        "light" | "dark" | "auto" => tema_salvo,
        _ => "auto",
    };
    let tema = match tema_forcado {
        Some("claro") => "light",
        Some("escuro") => "dark",
        _ => tema,
    };
    tema.to_string()
}

/// Tema efetivo do estado salvo no boot (`desk/src/boot-host.mts:113-121`,
/// `desk/state-adapter.cjs:92-96`), com o tema forçado do harness por cima.
pub fn tema_do_boot(estado_json: Option<&str>, tema_forcado: Option<&str>) -> String {
    let valor = estado_json.and_then(|texto| serde_json::from_str::<serde_json::Value>(texto).ok());
    tema_do_boot_valor(valor.as_ref(), tema_forcado)
}

/// O `setBackgroundColor` fiel (`desk-state-host.cjs:49`): só `'dark'` é escuro.
pub fn cor_de_fundo(theme: &str) -> (u8, u8, u8) {
    if theme == "dark" {
        COR_FUNDO_ESCURA
    } else {
        COR_FUNDO_CLARA
    }
}

/// `'auto'`/`'system'` seguem o tema do sistema; qualquer outro que não seja
/// `'dark'` é claro.
pub fn variante_icone(theme: &str, system_dark: bool) -> VarianteIcone {
    if theme == "dark" || ((theme == "auto" || theme == "system") && system_dark) {
        VarianteIcone::Dark
    } else {
        VarianteIcone::Light
    }
}

/// O `tintedIconMode` fiel (`app-icon-host.cjs:54-57`).
pub fn modo_tingido_icones(icon_theme: &str) -> bool {
    icon_theme.starts_with("Tinted") || icon_theme.starts_with("Clear")
}

/// A decisão pura do `appIcon.apply` fiel (`app-icon-host.cjs:98-116`):
/// `aplicado` é o estado guardado entre chamadas (vazio, `package` ou o id
/// da última variante aplicada). Devolve a ação e o novo estado.
pub fn decisao_icone(
    plataforma: &str,
    theme: &str,
    system_dark: bool,
    icon_theme: &str,
    aplicado: &str,
    janela_viva: bool,
) -> (AcaoIcone, String) {
    let macos = matches!(plataforma, "macos" | "darwin");
    let windows = matches!(plataforma, "windows" | "win32");
    let variante = variante_icone(theme, system_dark);
    /* `:103-107`: no macOS o pacote (escuro) e o modo tingido ou
       transparente do sistema ficam no ícone do bundle; vindo de uma
       variante própria, a imagem vazia restaura o pacote. */
    if macos && (modo_tingido_icones(icon_theme) || variante == VarianteIcone::Dark) {
        if aplicado == ICONE_PACOTE {
            return (AcaoIcone::Nenhuma, aplicado.to_string());
        }
        let acao = if aplicado.is_empty() {
            AcaoIcone::Nenhuma
        } else {
            AcaoIcone::RestaurarPacoteNoDock
        };
        return (acao, ICONE_PACOTE.to_string());
    }
    let id = variante.id();
    if aplicado == id {
        return (AcaoIcone::Nenhuma, aplicado.to_string());
    }
    if macos {
        return (AcaoIcone::AplicarNoDock(variante), id.to_string());
    }
    if !windows || !janela_viva {
        return (AcaoIcone::Nenhuma, aplicado.to_string());
    }
    (AcaoIcone::AplicarNaJanela(variante), id.to_string())
}

fn hex_cor((r, g, b): (u8, u8, u8)) -> String {
    format!("{r:02x}{g:02x}{b:02x}")
}

struct ImagemRgba {
    largura: u32,
    altura: u32,
    rgba: Vec<u8>,
}

fn decodificar_png(bytes: &[u8]) -> Result<ImagemRgba, String> {
    let imagem = ico::IconImage::read_png(Cursor::new(bytes))
        .map_err(|erro| format!("casca_aparencia_janela: PNG inválido: {erro}"))?;
    let largura = imagem.width();
    let altura = imagem.height();
    Ok(ImagemRgba { largura, altura, rgba: imagem.into_rgba_data() })
}

/// Decodifica a maior entrada do ICO fiel (`mesa.ico`, 16..256) para o
/// `tauri::image::Image` RGBA que `Window::set_icon` recebe (`startupWindowIcon`,
/// `app-icon-host.cjs:24`). A entrada de 256 é o mesmo PNG da variante
/// `summa-dark-256.png` (`app-icon-host.cjs:26`).
fn decodificar_ico(bytes: &[u8]) -> Result<ImagemRgba, String> {
    let diretorio = ico::IconDir::read(Cursor::new(bytes))
        .map_err(|erro| format!("startupWindowIcon: ICO inválido: {erro}"))?;
    let entrada = diretorio
        .entries()
        .iter()
        .max_by_key(|entrada| (entrada.width(), entrada.height()))
        .ok_or_else(|| "startupWindowIcon: ICO sem imagens; esperado ao menos 16x16.".to_string())?;
    let imagem = entrada.decode().map_err(|erro| {
        format!(
            "startupWindowIcon: ICO {}x{} ilegível: {erro}",
            entrada.width(),
            entrada.height()
        )
    })?;
    Ok(ImagemRgba { largura: imagem.width(), altura: imagem.height(), rgba: imagem.into_rgba_data() })
}

#[cfg(any(target_os = "macos", test))]
fn bytes_dock(variante: VarianteIcone) -> &'static [u8] {
    match variante {
        VarianteIcone::Light => include_bytes!("../../casca-real/assets/app-icon/summa-light-dock.png"),
        VarianteIcone::Dark => include_bytes!("../../casca-real/assets/app-icon/summa-dark-dock.png"),
    }
}

fn bytes_janela(variante: VarianteIcone) -> &'static [u8] {
    match variante {
        VarianteIcone::Light => include_bytes!("../../casca-real/assets/app-icon/summa-light-256.png"),
        VarianteIcone::Dark => include_bytes!("../../casca-real/assets/app-icon/summa-dark-256.png"),
    }
}

fn imagem_do_icone_inicial(escolha: IconeInicial) -> Result<ImagemRgba, String> {
    match escolha {
        IconeInicial::MesaIco => decodificar_ico(MESA_ICO),
        IconeInicial::SummaDark256 => decodificar_png(bytes_janela(VarianteIcone::Dark)),
        IconeInicial::Mesa1024 => decodificar_png(MESA_1024_PNG),
    }
}

/// O `icon: startupWindowIcon(...)` da `BrowserWindow` fiel (`main.cjs:181`;
/// `app-icon-host.cjs:23-30`). No macOS o Electron ignora o `icon` da janela
/// (o Dock é o `appIcon.apply`); no Windows/Linux o ícone inicial entra na
/// janela principal antes da primeira pintura.
fn aplicar_icone_inicial(
    janela: &tauri::WebviewWindow,
    plataforma: &str,
    compacto_existe: bool,
) -> Result<(), String> {
    if matches!(plataforma, "macos" | "darwin") {
        return Ok(());
    }
    let escolha = startup_icone(plataforma, compacto_existe);
    let imagem = imagem_do_icone_inicial(escolha)?;
    let icone = tauri::image::Image::new_owned(imagem.rgba, imagem.largura, imagem.altura);
    janela.set_icon(icone).map_err(|erro| {
        format!("startupWindowIcon: ícone inicial {escolha:?} recusado em {plataforma}: {erro}")
    })?;
    diag!("[casca-aparencia] startupWindowIcon={escolha:?} plataforma={plataforma}");
    Ok(())
}

#[cfg(target_os = "macos")]
fn tema_icones_do_sistema() -> String {
    use objc2_foundation::{ns_string, NSUserDefaults};
    NSUserDefaults::standardUserDefaults()
        .stringForKey(ns_string!("AppleIconAppearanceTheme"))
        .map(|valor| valor.to_string())
        .unwrap_or_default()
}

#[cfg(not(target_os = "macos"))]
fn tema_icones_do_sistema() -> String {
    String::new()
}

fn aplicar_cor_de_fundo(janela: &tauri::WebviewWindow, theme: &str) -> Result<(), String> {
    let (r, g, b) = cor_de_fundo(theme);
    let cor = tauri::window::Color(r, g, b, 255);
    /* No macOS o conteúdo vai até o topo da janela (`barra_titulo.rs`); o
       fundo do tema vai só para a camada da webview, como o conteúdo atrás
       do webContents no Electron. Nas demais plataformas vale o
       `WebviewWindow::set_background_color` inteiro. */
    #[cfg(target_os = "macos")]
    let resultado = {
        let webview: &tauri::Webview<tauri::Wry> = janela.as_ref();
        webview.set_background_color(Some(cor))
    };
    #[cfg(not(target_os = "macos"))]
    let resultado = janela.set_background_color(Some(cor));
    resultado.map_err(|erro| {
        format!(
            "casca_aparencia_janela: fundo #{} recusado para tema {theme:?}: {erro}",
            hex_cor((r, g, b))
        )
    })
}

#[cfg(target_os = "macos")]
fn aplicar_dock(variante: Option<VarianteIcone>) -> Result<(), String> {
    use objc2::{AllocAnyThread, MainThreadMarker};
    use objc2_app_kit::{NSApplication, NSImage};
    use objc2_foundation::NSData;
    let Some(mtm) = MainThreadMarker::new() else {
        return Err("casca_aparencia_janela: ícone do Dock exige a thread principal.".to_string());
    };
    let app = NSApplication::sharedApplication(mtm);
    let Some(variante) = variante else {
        /* Imagem vazia/nil do fiel (`app-icon-host.cjs:32-37`): o bundle volta. */
        unsafe { app.setApplicationIconImage(None) };
        return Ok(());
    };
    let data = NSData::with_bytes(bytes_dock(variante));
    let imagem = NSImage::initWithData(NSImage::alloc(), &data)
        .ok_or_else(|| format!("casca_aparencia_janela: NSImage não decodificou a variante {}", variante.id()))?;
    unsafe { app.setApplicationIconImage(Some(&imagem)) };
    Ok(())
}

#[cfg(not(target_os = "macos"))]
fn aplicar_dock(_variante: Option<VarianteIcone>) -> Result<(), String> {
    Ok(())
}

fn aplicar_icone(janela: &tauri::WebviewWindow, theme: &str) -> Result<(), String> {
    let sistema_escuro = janela.theme().map(|tema| tema == tauri::Theme::Dark).unwrap_or(false);
    let tema_icones = tema_icones_do_sistema();
    let aplicado = ICONE_APLICADO
        .lock()
        .map(|guardado| guardado.clone())
        .unwrap_or_else(|_| ICONE_VAZIO.to_string());
    let (acao, novo) = decisao_icone(
        std::env::consts::OS,
        theme,
        sistema_escuro,
        &tema_icones,
        &aplicado,
        true,
    );
    match acao {
        AcaoIcone::Nenhuma => {}
        AcaoIcone::AplicarNoDock(variante) => aplicar_dock(Some(variante))?,
        AcaoIcone::RestaurarPacoteNoDock => aplicar_dock(None)?,
        AcaoIcone::AplicarNaJanela(variante) => {
            let imagem = decodificar_png(bytes_janela(variante))?;
            let icone = tauri::image::Image::new_owned(imagem.rgba, imagem.largura, imagem.altura);
            janela.set_icon(icone).map_err(|erro| {
                format!(
                    "casca_aparencia_janela: ícone da janela {} recusado: {erro}",
                    variante.id()
                )
            })?;
        }
    }
    if let Ok(mut guardado) = ICONE_APLICADO.lock() {
        *guardado = novo;
    }
    Ok(())
}

fn guardar_tema_atual(theme: &str) {
    if let Ok(mut atual) = TEMA_ATUAL.lock() {
        *atual = Some(theme.to_string());
    }
}

/// O tema da janela para o SO: o escolhido na Summa, ou `None` para seguir o
/// sistema quando a escolha é "Sistema".
pub fn tema_da_janela(theme: &str) -> Option<tauri::Theme> {
    match theme {
        "dark" => Some(tauri::Theme::Dark),
        "light" => Some(tauri::Theme::Light),
        _ => None,
    }
}

/// Botões, menus e janelas do macOS seguem o tema da Summa, inclusive a janela
/// solta. Vem antes do ícone, que no `auto` lê o tema do sistema.
fn aplicar_tema_da_janela(janela: &tauri::WebviewWindow, theme: &str) {
    if cfg!(target_os = "macos") {
        janela.app_handle().set_theme(tema_da_janela(theme));
        crate::barra_titulo::repor_luzes_depois(janela.app_handle());
    }
}

fn aplicar_aparencia(janela: &tauri::WebviewWindow, theme: &str) -> Result<(), String> {
    aplicar_tema_da_janela(janela, theme);
    let (r, g, b) = cor_de_fundo(theme);
    if let Err(erro) = aplicar_cor_de_fundo(janela, theme) {
        diag!("{erro}");
    }
    aplicar_icone(janela, theme)?;
    diag!(
        "[casca-aparencia] fundo=#{} tema={theme:?}",
        hex_cor((r, g, b))
    );
    Ok(())
}

/// O `backgroundColor` da `BrowserWindow` fiel na criação (`desk/main.cjs:181`):
/// o tema salvo (com o override do harness) escolhe a cor antes de a janela
/// nascer, sem tocar no `nativeTheme.themeSource` (a fiel não o define).
pub fn configurar_fundo_inicial(
    contexto: &mut tauri::Context<tauri::Wry>,
    estado: Option<&serde_json::Value>,
) {
    let tema_forcado = crate::prova_envs::tema();
    let theme = tema_do_boot_valor(estado, tema_forcado.as_deref());
    let (r, g, b) = cor_de_fundo(&theme);
    let cor = tauri::utils::config::Color(r, g, b, 255);
    for janela in contexto.config_mut().app.windows.iter_mut() {
        if janela.label == "principal" {
            janela.background_color = Some(cor);
        }
    }
    diag!(
        "[casca-aparencia] boot fundo inicial=#{} tema={theme:?}",
        hex_cor((r, g, b))
    );
}

/// O boot fiel (`desk/main.cjs:175-181,196-203`): cor do estado salvo, icone
/// inicial de `startupWindowIcon` na janela e `appIcon.apply` com o tema e o
/// saneado. No macOS a cor vai só à camada da webview.
pub fn aplicar_no_boot(app: &tauri::AppHandle, estado: Option<&serde_json::Value>) {
    let tema_forcado = crate::prova_envs::tema();
    let theme = tema_do_boot_valor(estado, tema_forcado.as_deref());
    guardar_tema_atual(&theme);
    let Some(janela) = app.get_webview_window("principal") else {
        diag!("[casca-aparencia] boot sem janela principal; tema={theme:?}");
        return;
    };
    if let Err(erro) = aplicar_icone_inicial(&janela, std::env::consts::OS, true) {
        diag!("[casca-aparencia] boot: {erro}");
    }
    if let Err(erro) = aplicar_aparencia(&janela, &theme) {
        diag!("[casca-aparencia] boot: {erro}");
    }
}

/// O tema do sistema mudou: reaplica o ícone com o último tema
/// aplicados quando o tema do sistema muda (afeta `auto`/`system`); o fundo
/// e o `themeSource` não mudam (a fiel não define `themeSource`).
pub fn reaplicar_icone_no_tema_do_sistema(app: &tauri::AppHandle) {
    let Some(janela) = app.get_webview_window("principal") else { return };
    let par = TEMA_ATUAL.lock().ok().and_then(|guardado| guardado.clone());
    let Some(theme) = par else { return };
    match aplicar_icone(&janela, &theme) {
        Ok(()) => diag!(
            "[casca-aparencia] nativeTheme updated: ícone reaplicado tema={theme:?}"
        ),
        Err(erro) => diag!("[casca-aparencia] nativeTheme updated: {erro}"),
    }
}

/// Aplicação do `save-state` fiel (`desk-state-host.cjs:49-50`): cor de fundo
/// e ícone pelo tema (com o sistema no `auto`), antes do
/// `persist()`; não altera o estado persistido. É também o comando único que
/// o boot do shim chama com o estado saneado (`desk/main.cjs:175-181,196-203`).
#[tauri::command]
pub fn casca_aparencia_janela(
    app: tauri::AppHandle,
    theme: String,
) -> Result<(), String> {
    guardar_tema_atual(&theme);
    let Some(janela) = app.get_webview_window("principal") else {
        diag!("[casca-aparencia] sem janela principal; tema={theme:?}");
        return Ok(());
    };
    aplicar_aparencia(&janela, &theme)
}

#[cfg(test)]
#[path = "aparencia_testes.rs"]
mod testes_aparencia;
