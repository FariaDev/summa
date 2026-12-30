//! Barra de título própria no Windows/Linux (B.11, B9#3), porte do
//! `desk/title-bar-host.cjs` fiel: a moldura do sistema some
//! (`decorations` desligadas) e os botões minimizar/maximizar/fechar
//! ficam sobre a faixa das abas, com a cor e a altura que o renderer
//! manda (o `titleBarOverlay` fiel); o botão ≡ abre o menu do app na
//! posição (`titleBarMenu` fiel). No macOS e com
//! `SUMMA_SYSTEM_TITLEBAR=1` vale a barra do sistema, como no fiel.
//!
//! Diferença de mecanismo, nomeada na DECISÃO B.11 nº 19: o Electron
//! desenha os botões do sistema sobre o conteúdo (`titleBarOverlay`);
//! o Tauri não tem essa API, então os três botões são DOM do shim
//! (desenhados com a cor/altura do overlay) e a janela perde as
//! decorações do SO — o arrasto é o `data-tauri-drag-region` na faixa.
//!
//! No macOS (redesenho, fatia 5) a faixa é transparente e o conteúdo vai
//! até o topo da janela: os três botões do sistema ficam sobre a lateral,
//! ou antes da primeira aba no Minimal, na posição que o shim manda
//! (`casca_luzes`). A aparência da janela é a do tema escolhido na Summa
//! (`aparencia::aplicar_tema_da_janela`); só no tema "Sistema" ela segue o
//! macOS.

use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::Manager;

/// As cores e a altura dos botões, como o `TITLE_BAR_DEFAULTS` fiel
/// (`title-bar-host.cjs:11`): a faixa do tema claro até o renderer
/// mandar a do tema em uso.
#[derive(Debug, Clone, PartialEq)]
pub struct OverlayTitulo {
    pub color: String,
    pub symbol_color: String,
    pub height: i64,
}

pub fn overlay_padrao() -> OverlayTitulo {
    OverlayTitulo {
        color: "#f7f7f7".to_string(),
        symbol_color: "#1f1f1f".to_string(),
        height: 44,
    }
}

/// O overlay corrente mandado pelo renderer (o estado que o
/// `setTitleBarOverlay` fiel guardava no SO). Começa no padrão fiel.
static OVERLAY_ATUAL: Mutex<Option<OverlayTitulo>> = Mutex::new(None);

/// O último overlay aceito (ou o padrão fiel, antes do primeiro).
pub fn overlay_atual() -> OverlayTitulo {
    OVERLAY_ATUAL
        .lock()
        .ok()
        .and_then(|guardado| guardado.clone())
        .unwrap_or_else(overlay_padrao)
}

/// Diz se a janela principal usa a barra própria (o
/// `usesOverlayTitleBar` fiel, `title-bar-host.cjs:21`): nunca no
/// macOS; `sistema` é o `SUMMA_SYSTEM_TITLEBAR=1` do ambiente.
pub fn usa_overlay(plataforma: &str, sistema: bool) -> bool {
    if matches!(plataforma, "macos" | "darwin") {
        return false;
    }
    !sistema
}

/// Diz se a janela desta plataforma guarda a moldura do SO: só no macOS.
/// Com o conteúdo até o topo a moldura e o conteúdo têm a mesma altura, e
/// `delta_da_moldura` mede 0; a conta continua para a barra do sistema.
pub fn moldura_do_sistema(plataforma: &str) -> bool {
    matches!(plataforma, "macos" | "darwin")
}

/// A altura que a moldura soma ao conteúdo, em pixels físicos
/// (externa − interna, nunca negativa): com uma faixa do sistema acima
/// dele a moldura cresce esta altura sobre o conteúdo, e quem recebe
/// bounds de moldura mas chama `set_size` (conteúdo) desconta a
/// delta para a janela cair no tamanho da moldura pedida.
pub fn altura_extra_da_moldura(externa: u32, interna: u32) -> u32 {
    externa.saturating_sub(interna)
}

/// A decisão pela plataforma e pelo ambiente correntes.
pub fn usa_overlay_agora() -> bool {
    let sistema = std::env::var("SUMMA_SYSTEM_TITLEBAR").as_deref() == Ok("1");
    usa_overlay(std::env::consts::OS, sistema)
}

/// O modo como o renderer o lê (`titleBarMode` do preload fiel):
/// `"overlay"` ou `"system"`.
pub fn modo_agora() -> &'static str {
    if usa_overlay_agora() {
        "overlay"
    } else {
        "system"
    }
}

fn cor_valida(cor: &str) -> bool {
    cor.len() == 7
        && cor.starts_with('#')
        && cor[1..].chars().all(|c| c.is_ascii_hexdigit())
}

/// Confere cor, cor dos botões e altura que o renderer manda (o
/// `titleBarOverlayFrom` fiel, `title-bar-host.cjs:44`): `#rrggbb` e
/// inteiro de 24 a 80. Erro diz o recebido e o esperado, como o fiel.
pub fn overlay_de(color: &str, symbol_color: &str, height: i64) -> Result<OverlayTitulo, String> {
    if !cor_valida(color) {
        return Err(format!(
            "Barra de título: cor inválida (recebido {color:?}; esperado #rrggbb)"
        ));
    }
    if !cor_valida(symbol_color) {
        return Err(format!(
            "Barra de título: cor dos botões inválida (recebido {symbol_color:?}; esperado #rrggbb)"
        ));
    }
    if !(24..=80).contains(&height) {
        return Err(format!(
            "Barra de título: altura inválida (recebido {height}; esperado inteiro de 24 a 80)"
        ));
    }
    Ok(OverlayTitulo {
        color: color.to_string(),
        symbol_color: symbol_color.to_string(),
        height,
    })
}

/// A resposta `{ok}` dos handlers fiéis da barra (`registerTitleBar`).
#[derive(Debug, Serialize)]
pub struct ValorBarra {
    pub ok: bool,
}

fn janela_principal(app: &tauri::AppHandle) -> Option<tauri::WebviewWindow> {
    app.get_webview_window("principal")
}

/// A posição pedida pelos três botões, para reaplicar quando o AppKit os
/// devolve ao lugar dele (tamanho, tela cheia, tema, foco).
#[cfg(target_os = "macos")]
static LUZES: Mutex<(f64, f64, Option<f64>)> = Mutex::new((20.0, 26.0, None));

/// A distância do sistema entre um botão e outro, lida antes de movê-los.
#[cfg(target_os = "macos")]
static PASSO_DO_SISTEMA: std::sync::OnceLock<f64> = std::sync::OnceLock::new();

/// Onde começa a faixa e onde fica cada botão, com `y` o centro deles a
/// partir do topo da janela: (altura da faixa, y do botão dentro dela).
pub fn geometria_das_luzes(y: f64, altura_botao: f64) -> (f64, f64) {
    let faixa = (y * 2.0).max(altura_botao);
    (faixa, (faixa - altura_botao) / 2.0)
}

/// Leva o conteúdo até o topo da janela principal e deixa a faixa
/// transparente, sem título nem linha. Roda no `setup` (thread principal),
/// antes do `colocar_janela`, que já mede a moldura final.
#[cfg(target_os = "macos")]
fn aplicar_barra_mac(app: &tauri::AppHandle) {
    let Some(janela) = janela_principal(app) else {
        diag!("[casca-barra] mac sem janela principal; faixa nao aplicada");
        return;
    };
    let Ok(ponteiro) = janela.ns_window() else {
        diag!("[casca-barra] mac sem NSWindow para configurar a faixa");
        return;
    };
    let ns_window: &objc2_app_kit::NSWindow =
        unsafe { &*ponteiro.cast::<objc2_app_kit::NSWindow>() };
    ns_window.setStyleMask(ns_window.styleMask() | objc2_app_kit::NSWindowStyleMask::FullSizeContentView);
    ns_window.setTitlebarAppearsTransparent(true);
    ns_window.setTitleVisibility(objc2_app_kit::NSWindowTitleVisibility::Hidden);
    ns_window.setTitlebarSeparatorStyle(objc2_app_kit::NSTitlebarSeparatorStyle::None);
    colocar_luzes(ns_window);
    diag!("[casca-barra] mac conteudo ate o topo, faixa transparente");
}

/// Fora do macOS não há faixa do sistema para configurar.
#[cfg(not(target_os = "macos"))]
fn aplicar_barra_mac(_app: &tauri::AppHandle) {}

/// Move os três botões para a posição guardada. A faixa (o avô dos botões)
/// cresce até o dobro do centro, para o clique cair neles inteiro.
#[cfg(target_os = "macos")]
fn colocar_luzes(ns_window: &objc2_app_kit::NSWindow) {
    use objc2_app_kit::{NSWindowButton, NSWindowStyleMask};
    if ns_window.styleMask().contains(NSWindowStyleMask::FullScreen) {
        return;
    }
    let (x, y, pedido) = LUZES.lock().map(|guardado| *guardado).unwrap_or((20.0, 26.0, None));
    let botoes = [NSWindowButton::CloseButton, NSWindowButton::MiniaturizeButton, NSWindowButton::ZoomButton]
        .map(|tipo| ns_window.standardWindowButton(tipo));
    let [Some(fechar), Some(minimizar), Some(ampliar)] = botoes else { return };
    let Some(faixa) = (unsafe { fechar.superview().and_then(|pai| pai.superview()) }) else { return };
    let botao = fechar.frame();
    let (altura, dentro) = geometria_das_luzes(y, botao.size.height);
    let mut quadro = faixa.frame();
    quadro.size.height = altura;
    quadro.origin.y = ns_window.frame().size.height - altura;
    faixa.setFrame(quadro);
    let do_sistema = *PASSO_DO_SISTEMA.get_or_init(|| minimizar.frame().origin.x - botao.origin.x);
    let passo = pedido.unwrap_or(do_sistema);
    for (indice, vista) in [fechar, minimizar, ampliar].iter().enumerate() {
        let mut origem = vista.frame().origin;
        origem.x = x + passo * indice as f64;
        origem.y = dentro;
        vista.setFrameOrigin(origem);
    }
}

/// Reaplica a posição dos botões na janela principal (thread principal).
#[cfg(target_os = "macos")]
pub fn repor_luzes(janela: &tauri::Window) {
    if janela.label() != "principal" {
        return;
    }
    if let Ok(ponteiro) = janela.ns_window() {
        colocar_luzes(unsafe { &*ponteiro.cast::<objc2_app_kit::NSWindow>() });
    }
}

#[cfg(not(target_os = "macos"))]
pub fn repor_luzes(_janela: &tauri::Window) {}

/// Trocar o tema do app refaz a faixa: os botões voltam ao lugar do AppKit e
/// precisam ser postos de novo na volta seguinte da thread principal.
pub fn repor_luzes_depois(app: &tauri::AppHandle) {
    if let Some(janela) = janela_principal(app) {
        let alvo = janela.as_ref().window();
        let _ = janela.run_on_main_thread(move || repor_luzes(&alvo));
    }
}

/// O shim diz onde os três botões do macOS ficam: `x` do primeiro e `y` do
/// centro, em px da janela; `passo` é a distância entre eles (sem ele, a do
/// sistema). Fora do macOS, `{ok:false}`.
#[tauri::command]
pub fn casca_luzes(app: tauri::AppHandle, x: f64, y: f64, passo: Option<f64>) -> Result<ValorBarra, String> {
    if !(0.0..=200.0).contains(&x) || !(8.0..=100.0).contains(&y) {
        return Err(format!(
            "casca_luzes: recebido x={x}, y={y}; esperado x de 0 a 200 e y de 8 a 100"
        ));
    }
    if passo.is_some_and(|valor| !(16.0..=40.0).contains(&valor)) {
        return Err(format!("casca_luzes: recebido passo={passo:?}; esperado de 16 a 40"));
    }
    #[cfg(target_os = "macos")]
    if let Some(janela) = janela_principal(&app) {
        if let Ok(mut guardado) = LUZES.lock() {
            *guardado = (x, y, passo);
        }
        let alvo = janela.clone();
        janela
            .run_on_main_thread(move || {
                if let Ok(ponteiro) = alvo.ns_window() {
                    colocar_luzes(unsafe { &*ponteiro.cast::<objc2_app_kit::NSWindow>() });
                }
            })
            .map_err(|erro| format!("casca_luzes: {erro}"))?;
        return Ok(ValorBarra { ok: true });
    }
    let _ = app;
    Ok(ValorBarra { ok: false })
}

/// Desliga as decorações do SO quando a barra própria vale (o
/// `titleBarStyle: 'hidden'` fiel); no macOS leva o
/// conteúdo até o topo da janela e com `SUMMA_SYSTEM_TITLEBAR=1`
/// fora dele nada muda. Chamado no `setup` da casca real, antes da
/// primeira pintura.
pub fn aplicar_decoracoes(app: &tauri::AppHandle) {
    if moldura_do_sistema(std::env::consts::OS) {
        aplicar_barra_mac(app);
        return;
    }
    if !usa_overlay_agora() {
        diag!("[casca-barra] modo=system (barra do SO mantida)");
        return;
    }
    match janela_principal(app) {
        Some(janela) => match janela.set_decorations(false) {
            Ok(()) => diag!("[casca-barra] modo=overlay decoracoes=off"),
            Err(erro) => diag!("[casca-barra] decoracoes=off recusado: {erro}"),
        },
        None => diag!("[casca-barra] modo=overlay sem janela principal"),
    }
}

/// O modo da barra para o shim (`--mesa-titlebar=` do preload fiel):
/// o shim o lê antes de o renderer ligar a faixa própria.
#[tauri::command]
pub fn casca_barra_modo() -> &'static str {
    modo_agora()
}

/// `title-bar-overlay` fiel: confere e guarda a cor/altura dos botões.
/// Com a barra do sistema ou sem janela, devolve `{ok:false}` sem
/// conferir (o `enabled` do handler fiel); inválido, o erro fiel.
#[tauri::command]
pub fn casca_barra_overlay(
    app: tauri::AppHandle,
    color: String,
    symbol_color: String,
    height: i64,
) -> Result<ValorBarra, String> {
    if !usa_overlay_agora() || janela_principal(&app).is_none() {
        return Ok(ValorBarra { ok: false });
    }
    let overlay = overlay_de(&color, &symbol_color, height)?;
    diag!(
        "[casca-barra] overlay cor={} simbolos={} altura={}",
        overlay.color, overlay.symbol_color, overlay.height
    );
    if let Ok(mut guardado) = OVERLAY_ATUAL.lock() {
        *guardado = Some(overlay);
    }
    Ok(ValorBarra { ok: true })
}

/// Impede reentrada no `popup_menu_at` enquanto um popup já está aberto:
/// no Linux, `muda::Menu::show_context_menu_for_gtk_window` segura
/// `RefCell<PlatformMenu>::borrow_mut()` durante o loop
/// `gtk::main_iteration()`, então qualquer segunda entrada no mesmo
/// `Menu` (outro clique no ≡, tecla Alt ou `app.set_menu`) dispara
/// panic `RefCell already borrowed` no trampoline FFI do WebKitGTK e
/// aborta o processo.
static MENU_POPUP_ABERTO: AtomicBool = AtomicBool::new(false);

struct GuardaMenuPopup {
    flag: &'static AtomicBool,
}

impl GuardaMenuPopup {
    fn tentar_entrar() -> Option<Self> {
        Self::tentar_entrar_em(&MENU_POPUP_ABERTO)
    }

    fn tentar_entrar_em(flag: &'static AtomicBool) -> Option<Self> {
        flag.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .ok()
            .map(|_| Self { flag })
    }
}

impl Drop for GuardaMenuPopup {
    fn drop(&mut self) {
        self.flag.store(false, Ordering::Release);
    }
}

/// Diz se `casca_barra_menu` está dentro do loop modal de popup.
pub fn menu_popup_aberto() -> bool {
    MENU_POPUP_ABERTO.load(Ordering::Acquire)
}

#[cfg(target_os = "linux")]
fn menus_do_popup(menu: gtk::Menu) -> Vec<gtk::Menu> {
    use gtk::prelude::*;
    let mut menus = vec![menu];
    let mut indice = 0;
    while let Some(menu) = menus.get(indice) {
        let submenus = menu.children().into_iter().filter_map(|item| {
            item.downcast::<gtk::MenuItem>().ok()?.submenu()?.downcast::<gtk::Menu>().ok()
        });
        menus.extend(submenus);
        indice += 1;
    }
    menus
}

#[cfg(target_os = "linux")]
fn popup_gtk(
    janela: &tauri::WebviewWindow,
    menu: &tauri::menu::Menu<tauri::Wry>,
    posicao: tauri::Position,
) -> (tauri::Result<()>, bool) {
    use gtk::prelude::*;
    use std::{cell::{Cell, RefCell}, rc::Rc};

    let recarregar = Rc::new(Cell::new(false));
    let conexoes = Rc::new(RefCell::new(Vec::new()));
    if let Ok(gtk) = janela.gtk_window() {
        let conexoes = Rc::downgrade(&conexoes);
        let recarregar = Rc::clone(&recarregar);
        // O muda anexa o GtkMenu à janela antes de entrar no loop modal.
        gtk::glib::idle_add_local_once(move || {
            let Some(conexoes) = conexoes.upgrade() else { return };
            let Some(raiz) = gtk::Menu::for_attach_widget(&gtk).into_iter()
                .filter_map(|widget| widget.downcast::<gtk::Menu>().ok())
                .find(|menu| menu.is_mapped()) else { return };
            for menu in menus_do_popup(raiz.clone()) {
                let raiz = raiz.downgrade();
                let recarregar = Rc::clone(&recarregar);
                let id = menu.connect_key_press_event(move |_, tecla| {
                    use gtk::glib::Propagation;
                    if crate::menu::acao_do_evento_gtk(tecla) != Some("menu:reload") {
                        return Propagation::Proceed;
                    }
                    let Some(raiz) = raiz.upgrade() else { return Propagation::Proceed };
                    recarregar.set(true);
                    raiz.cancel();
                    Propagation::Stop
                });
                conexoes.borrow_mut().push((menu, id));
            }
        });
    }
    let resultado = janela.popup_menu_at(menu, posicao);
    for (menu, id) in conexoes.take() {
        menu.disconnect(id);
    }
    (resultado, recarregar.get())
}

/// `title-bar-menu` fiel: abre o menu do app na posição do ≡ (CSS px
/// da viewport, relativos ao canto da janela). Sem menu, sem janela ou
/// com outro popup já aberto, `{ok:false}`; as coordenadas são
/// arredondadas e presas em zero, como o `popup` fiel
/// (`title-bar-host.cjs:71`).
#[tauri::command]
pub fn casca_barra_menu(app: tauri::AppHandle, x: f64, y: f64) -> Result<ValorBarra, String> {
    let Some(guarda) = GuardaMenuPopup::tentar_entrar() else {
        diag!("[casca-barra] menu já aberto; abertura reentrante ignorada");
        return Ok(ValorBarra { ok: false });
    };
    let Some(janela) = janela_principal(&app) else {
        return Ok(ValorBarra { ok: false });
    };
    let Some(menu) = app.menu() else {
        return Ok(ValorBarra { ok: false });
    };
    let posicao = tauri::Position::Logical(tauri::LogicalPosition::new(
        x.round().max(0.0),
        y.round().max(0.0),
    ));
    #[cfg(target_os = "linux")]
    let (resultado, recarregar) = popup_gtk(&janela, &menu, posicao);
    #[cfg(not(target_os = "linux"))]
    let resultado = janela.popup_menu_at(&menu, posicao);
    drop(guarda);
    crate::menu::aplicar_atualizacao_pendente(&app);
    resultado.map_err(|erro| format!("casca_barra_menu: o menu recusou abrir em ({x}, {y}): {erro}"))?;
    diag!("[casca-barra] menu aberto em x={} y={}", x.round(), y.round());
    #[cfg(target_os = "linux")]
    if recarregar {
        crate::menu::tratar_clique(&app, "menu:reload");
    }
    Ok(ValorBarra { ok: true })
}

/// O que a barra própria mostra do estado da janela. `janela` diz de qual delas
/// se trata: a escuta do renderer recebe os avisos das duas.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EstadoJanela {
    pub janela: String,
    pub maximizada: bool,
    pub tela_cheia: bool,
    pub focada: bool,
}

/// O último estado avisado de cada janela, para não repetir o aviso a cada
/// passo de um redimensionamento.
static ESTADOS: Mutex<Vec<EstadoJanela>> = Mutex::new(Vec::new());

/// Guarda o estado e diz se ele mudou desde o último aviso da mesma janela.
fn estado_mudou(guardados: &mut Vec<EstadoJanela>, novo: &EstadoJanela) -> bool {
    if guardados.contains(novo) {
        return false;
    }
    guardados.retain(|antigo| antigo.janela != novo.janela);
    guardados.push(novo.clone());
    true
}

/// Avisa o renderer quando a janela maximiza, entra em tela cheia ou troca de
/// foco, venha isso do botão, de um atalho ou do arraste até a borda.
pub fn avisar_estado(janela: &tauri::Window, foco: Option<bool>) {
    use tauri::Emitter;
    let estado = EstadoJanela {
        janela: janela.label().to_string(),
        maximizada: janela.is_maximized().unwrap_or(false),
        tela_cheia: janela.is_fullscreen().unwrap_or(false),
        focada: foco.unwrap_or_else(|| janela.is_focused().unwrap_or(true)),
    };
    let mudou = ESTADOS.lock().map(|mut guardados| estado_mudou(&mut guardados, &estado)).unwrap_or(true);
    if mudou {
        let _ = janela.emit_to(janela.label(), "casca-janela-estado", estado);
    }
}

/// O estado de agora: no começo, e no fim de um redimensionamento, porque há
/// sistema que avisa o tamanho antes de marcar a janela como maximizada.
#[tauri::command]
pub fn casca_janela_estado(janela: tauri::Window) -> EstadoJanela {
    EstadoJanela {
        janela: janela.label().to_string(),
        maximizada: janela.is_maximized().unwrap_or(false),
        tela_cheia: janela.is_fullscreen().unwrap_or(false),
        focada: janela.is_focused().unwrap_or(true),
    }
}

/// Os três botões da barra própria (o SO os desenhava no overlay
/// fiel). `fechar` pede o fechamento normal — o `CloseRequested`
/// dispara o flush da UI antes, como o botão do SO.
#[tauri::command]
pub fn casca_janela_controle(app: tauri::AppHandle, acao: String) -> Result<(), String> {
    let janela = janela_principal(&app)
        .ok_or_else(|| "casca_janela_controle: nenhuma janela principal; esperado a janela aberta.".to_string())?;
    match acao.as_str() {
        "minimizar" => {
            janela
                .minimize()
                .map_err(|erro| format!("casca_janela_controle: minimizar recusado: {erro}"))?;
            crate::memoria_webview::sincronizar_webview(&janela);
            Ok(())
        }
        "maximizar" => {
            let maximizada = janela
                .is_maximized()
                .map_err(|erro| format!("casca_janela_controle: ler maximizada recusado: {erro}"))?;
            let resultado = if maximizada {
                janela.unmaximize()
            } else {
                janela.maximize()
            };
            resultado.map_err(|erro| format!("casca_janela_controle: maximizar recusado: {erro}"))
        }
        "fechar" => janela
            .close()
            .map_err(|erro| format!("casca_janela_controle: fechar recusado: {erro}")),
        outra => Err(format!(
            "casca_janela_controle: recebido ação {outra:?}; esperado \"minimizar\", \"maximizar\" ou \"fechar\"."
        )),
    }
}

#[cfg(test)]
mod testes_barra_titulo {
    use super::*;

    #[test]
    fn overlay_no_windows_e_linux_sistema_no_mac_e_no_escape() {
        // Espelho de `title-bar-host.test.mjs` da 1.5.3.
        assert!(usa_overlay("win32", false));
        assert!(usa_overlay("windows", false));
        assert!(usa_overlay("linux", false));
        assert!(!usa_overlay("darwin", false));
        assert!(!usa_overlay("macos", false));
        assert!(!usa_overlay("linux", true));
        assert!(!usa_overlay("windows", true));
    }

    #[test]
    fn estado_so_avisa_quando_muda_e_cada_janela_tem_o_seu() {
        let estado = |janela: &str, maximizada| EstadoJanela {
            janela: janela.into(), maximizada, tela_cheia: false, focada: true,
        };
        let mut guardados = Vec::new();
        assert!(estado_mudou(&mut guardados, &estado("principal", false)));
        assert!(!estado_mudou(&mut guardados, &estado("principal", false)));
        assert!(estado_mudou(&mut guardados, &estado("sidechat", false)));
        assert!(estado_mudou(&mut guardados, &estado("principal", true)));
        assert!(!estado_mudou(&mut guardados, &estado("sidechat", false)));
        assert!(estado_mudou(&mut guardados, &estado("principal", false)));
    }

    #[test]
    fn moldura_do_sistema_so_no_macos() {
        assert!(moldura_do_sistema("macos"));
        assert!(moldura_do_sistema("darwin"));
        assert!(!moldura_do_sistema("windows"));
        assert!(!moldura_do_sistema("linux"));
    }

    #[test]
    fn luzes_ficam_centradas_no_y_pedido() {
        // Lateral: centro a 26 px do topo, botão de 14 px.
        assert_eq!(geometria_das_luzes(26.0, 14.0), (52.0, 19.0));
        assert_eq!(geometria_das_luzes(36.0, 14.0), (72.0, 29.0));
        // Pedido menor que o botão não dá posição negativa.
        assert_eq!(geometria_das_luzes(4.0, 14.0), (14.0, 0.0));
    }

    #[test]
    fn altura_extra_da_moldura_e_a_diferenca_sem_negativo() {
        // 795pt de moldura × 763pt de conteúdo a 2× = 64 px de faixa.
        assert_eq!(altura_extra_da_moldura(1590, 1526), 64);
        assert_eq!(altura_extra_da_moldura(1526, 1526), 0);
        assert_eq!(altura_extra_da_moldura(1526, 1590), 0);
    }

    #[test]
    fn modo_agora_reflete_a_plataforma() {
        let esperado = if cfg!(target_os = "macos") { "system" } else { "overlay" };
        assert_eq!(modo_agora(), esperado);
    }

    #[test]
    fn overlay_valido_passa_e_borda_tambem() {
        assert_eq!(
            overlay_de("#191919", "#EEEEEE", 43).unwrap(),
            OverlayTitulo {
                color: "#191919".to_string(),
                symbol_color: "#EEEEEE".to_string(),
                height: 43,
            }
        );
        assert!(overlay_de("#abcdef", "#ABCDEF", 24).is_ok());
        assert!(overlay_de("#abcdef", "#ABCDEF", 80).is_ok());
    }

    #[test]
    fn overlay_invalido_recusa_com_o_recebido_e_o_esperado() {
        let erro = overlay_de("red", "#000000", 43).unwrap_err();
        assert!(erro.contains("cor inválida") && erro.contains("\"red\""), "erro: {erro}");
        let erro = overlay_de("#000000", "#000", 43).unwrap_err();
        assert!(erro.contains("cor dos botões inválida"), "erro: {erro}");
        let erro = overlay_de("#000000", "#000000", 400).unwrap_err();
        assert!(erro.contains("altura inválida") && erro.contains("400"), "erro: {erro}");
        assert!(overlay_de("#000000", "#000000", 23).is_err());
        assert!(overlay_de("#000000", "#000000", 81).is_err());
        assert!(overlay_de("", "#000000", 43).is_err());
        assert!(overlay_de("#00000g", "#000000", 43).is_err());
    }

    #[test]
    fn padrao_fiel_ate_o_renderer_mandar() {
        let padrao = overlay_padrao();
        assert_eq!((padrao.color.as_str(), padrao.symbol_color.as_str(), padrao.height), ("#f7f7f7", "#1f1f1f", 44));
        assert_eq!(overlay_atual(), padrao);
    }

    #[test]
    fn guarda_popup_bloqueia_reentrada_e_libera_ao_sair() {
        static FLAG: AtomicBool = AtomicBool::new(false);
        let primeira = GuardaMenuPopup::tentar_entrar_em(&FLAG);
        assert!(primeira.is_some());
        assert!(FLAG.load(Ordering::Acquire));
        assert!(GuardaMenuPopup::tentar_entrar_em(&FLAG).is_none());
        drop(primeira);
        assert!(!FLAG.load(Ordering::Acquire));
        assert!(GuardaMenuPopup::tentar_entrar_em(&FLAG).is_some());
        assert!(!FLAG.load(Ordering::Acquire));
    }

    #[test]
    fn guarda_popup_libera_mesmo_em_unwind() {
        static FLAG: AtomicBool = AtomicBool::new(false);
        let res = std::panic::catch_unwind(|| {
            let _guarda = GuardaMenuPopup::tentar_entrar_em(&FLAG).unwrap();
            assert!(FLAG.load(Ordering::Acquire));
            panic!("falha simulada dentro do popup");
        });
        assert!(res.is_err());
        assert!(!FLAG.load(Ordering::Acquire));
        assert!(GuardaMenuPopup::tentar_entrar_em(&FLAG).is_some());
    }
}
