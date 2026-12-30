//! Menu nativo do SO (B.9), porte do `desk/desk-menu.cjs` da 1.5.3: os
//! mesmos itens, na mesma ordem, com os accelerators remapeados pelo editor
//! de atalhos (o mapa `menu` do `setKeymap` do renderer). Cada item custom
//! emite o mesmo evento que o `webContents.send` fiel emitia, e o shim liga
//! esses eventos aos `onMenu*` que o renderer copiado escuta.
//!
//! B.11 N36: no Windows e no Linux a barra do menu nasce escondida e o Alt
//! isolado (apertado e solto sem outra tecla no meio) alterna mostrar/esconder,
//! como o `autoHideMenuBar` do Electron (`mainWindowMenuBar` fiel em
//! `desk-menu.cjs:122`; a janela filha do sidechat em
//! `sidechat-window-host.cjs:121,198`). O Tauri não entrega teclado ao Rust
//! (`WindowEvent` sem variante de tecla), então o shim escuta `keydown`/`keyup`
//! e o clique no conteúdo do webview e chama `casca_menu_alt`; a decisão é a
//! máquina de estados pura [`AltMenu`] (`on_key_down`/`on_key_up`/`on_blur`/
//! `on_click`) e a aplicação é `hide_menu`/`show_menu` da janela chamadora.
//! Perder o foco chega pelo `WindowEvent::Focused(false)` da janela. No macOS
//! o menu fica sempre visível (e as funções de menu do Tauri são no-op lá).

use serde::Deserialize;
use std::collections::HashMap;
use std::sync::Mutex;

/// Padrões dos accelerators que existem no menu nativo (o `MENU_ACCEL` fiel).
pub const ACCEL_PADRAO: [(&str, Option<&str>); 7] = [
    ("command-palette", Some("CmdOrCtrl+K")),
    ("check", Some("CmdOrCtrl+Shift+C")),
    ("ggb-check", Some("CmdOrCtrl+Shift+G")),
    ("chat-toggle", Some("CmdOrCtrl+\\")),
    ("help", Some("CmdOrCtrl+/")),
    ("settings", Some("CmdOrCtrl+,")),
    ("stop", None),
];

const MODS_ACCEL: [&str; 11] = [
    "CmdOrCtrl", "Cmd", "Command", "Ctrl", "Control", "Alt", "Option", "AltGr", "Shift", "Super", "Meta",
];

/// Diz se um accelerator do Electron é aceitável (o `validAccelerator` fiel):
/// até 3 modificadores conhecidos, sem repetir, e uma tecla válida.
pub fn accelerator_valido(valor: &str) -> bool {
    /* O comprimento fiel conta caracteres (o `length` JS), não bytes: um
       accelerator com tecla multibyte como `CmdOrCtrl+ç` vale (P2-8). */
    if valor.is_empty() || valor.chars().count() > 40 {
        return false;
    }
    let partes: Vec<&str> = valor.split('+').collect();
    let Some(tecla) = partes.last() else { return false };
    if !tecla_valida(tecla) {
        return false;
    }
    let mods = &partes[..partes.len() - 1];
    if mods.len() > 3 {
        return false;
    }
    let mut vistos: Vec<&str> = Vec::new();
    mods.iter().all(|m| MODS_ACCEL.contains(m) && {
        if vistos.contains(m) {
            false
        } else {
            vistos.push(m);
            true
        }
    })
}

fn tecla_valida(tecla: &str) -> bool {
    /* Um caractere, não um byte (P2-8): a regex fiel aceita qualquer
       caractere não-espaço que não seja `+` (`desk-menu.cjs:19`). */
    if tecla.chars().count() == 1 {
        return !tecla.chars().next().is_some_and(|c| c.is_whitespace()) && tecla != "+";
    }
    match tecla {
        "Plus" | "Space" | "Enter" | "Return" | "Escape" | "Esc" | "Tab" | "Backspace" | "Delete" | "Up"
        | "Down" | "Left" | "Right" | "Home" | "End" | "PageUp" | "PageDown" => true,
        _ => {
            // F1..F24
            tecla
                .strip_prefix('F')
                .and_then(|n| n.parse::<u32>().ok())
                .is_some_and(|n| (1..=24).contains(&n) && n.to_string() == tecla[1..])
        }
    }
}

/// Limpa o mapa vindo do renderer (o `normalizeKeymap` fiel): só ids do menu,
/// accelerator válido ou `null` (sem atalho), até 40 chaves. O mapa chega
/// como objeto JSON com a ordem de envio do shim (feature `preserve_order`
/// do serde_json): o corte em 40 segue a ordem de inserção, como o
/// `Object.entries` fiel (P2-9) — antes era `HashMap`, cuja ordem de hash
/// escolhia quais chaves caíam na borda.
pub fn normalizar_mapa_menu(
    bruto: &serde_json::Map<String, serde_json::Value>,
) -> HashMap<String, Option<String>> {
    let mut limpo = HashMap::new();
    for (id, valor) in bruto.iter().take(40) {
        if !ACCEL_PADRAO.iter().any(|(padrao, _)| padrao == id) {
            continue;
        }
        match valor {
            serde_json::Value::Null => {
                limpo.insert(id.clone(), None);
            }
            serde_json::Value::String(texto) if accelerator_valido(texto) => {
                limpo.insert(id.clone(), Some(texto.clone()));
            }
            _ => {}
        }
    }
    limpo
}

/// Diz se o menu nasce escondido nesta plataforma (o
/// `mainWindowMenuBar` fiel, `desk-menu.cjs:122`: `autoHideMenuBar` fora
/// do macOS). Aceita os nomes do `process.platform` fiel (`win32`,
/// `linux`, `darwin`) e os do `std::env::consts::OS` do Tauri
/// (`windows`, `linux`, `macos`).
pub fn menu_nasce_escondido(plataforma: &str) -> bool {
    !matches!(plataforma, "macos" | "darwin")
}

/// Ação que a máquina do Alt manda aplicar à janela: mostrar a barra,
/// escondê-la ou não tocar nela.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AcaoMenu {
    Nada,
    Mostrar,
    Esconder,
}

/// Máquina de estados pura do `autoHideMenuBar` (Windows/Linux): a barra
/// nasce escondida; um Alt isolado (apertado e solto sem outra tecla no meio)
/// alterna mostrar/esconder; qualquer outra tecla no meio desarma; perder o
/// foco ou clicar fora esconde se a barra estiver visível.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AltMenu {
    visivel: bool,
    alt_armado: bool,
}

impl AltMenu {
    /// Nasce com a barra escondida (o nascimento do Windows/Linux).
    pub fn oculto() -> Self {
        Self { visivel: false, alt_armado: false }
    }

    /// Nasce com a visibilidade informada (o macOS sempre visível).
    pub fn com_visibilidade(visivel: bool) -> Self {
        Self { visivel, alt_armado: false }
    }

    /// A barra está visível?
    pub fn visivel(&self) -> bool {
        self.visivel
    }

    /// Tecla apertada: só o `Alt` arma o Alt isolado; qualquer outra tecla no
    /// meio desarma. Nunca mexe na barra.
    pub fn on_key_down(&mut self, tecla: &str) -> AcaoMenu {
        self.alt_armado = tecla == "Alt";
        AcaoMenu::Nada
    }

    /// Tecla solta: só o `Alt` armado alterna a barra (oculto→visível→
    /// oculto); o Alt solto sem armação (Alt+X, AltGr, repetição) não faz
    /// nada.
    pub fn on_key_up(&mut self, tecla: &str) -> AcaoMenu {
        if tecla != "Alt" {
            return AcaoMenu::Nada;
        }
        let armado = std::mem::replace(&mut self.alt_armado, false);
        if !armado {
            return AcaoMenu::Nada;
        }
        self.visivel = !self.visivel;
        if self.visivel {
            AcaoMenu::Mostrar
        } else {
            AcaoMenu::Esconder
        }
    }

    /// A janela perdeu o foco: esconde a barra se estava visível e desarma o
    /// Alt em curso.
    pub fn on_blur(&mut self) -> AcaoMenu {
        self.alt_armado = false;
        if self.visivel {
            self.visivel = false;
            AcaoMenu::Esconder
        } else {
            AcaoMenu::Nada
        }
    }

    /// Clique no conteúdo (fora da barra): esconde a barra se estava visível e
    /// desarma o Alt em curso.
    pub fn on_click(&mut self) -> AcaoMenu {
        self.alt_armado = false;
        if self.visivel {
            self.visivel = false;
            AcaoMenu::Esconder
        } else {
            AcaoMenu::Nada
        }
    }
}

/// Estado da máquina do Alt por janela (o que o `autoHideMenuBar` guardava no
/// SO no Electron). Janela sem registro vale o nascimento da plataforma:
/// escondida no Windows/Linux, visível no macOS.
static ALT_MENUS: Mutex<Option<HashMap<String, AltMenu>>> = Mutex::new(None);

fn estado_alt_guardado(rotulo: &str) -> AltMenu {
    let mapa = ALT_MENUS.lock().unwrap_or_else(|e| e.into_inner());
    mapa.as_ref()
        .and_then(|m| m.get(rotulo))
        .copied()
        .unwrap_or_else(|| {
            if menu_nasce_escondido(std::env::consts::OS) {
                AltMenu::oculto()
            } else {
                AltMenu::com_visibilidade(true)
            }
        })
}

fn guardar_estado_alt(rotulo: &str, estado: AltMenu) {
    let mut mapa = ALT_MENUS.lock().unwrap_or_else(|e| e.into_inner());
    mapa.get_or_insert_with(HashMap::new)
        .insert(rotulo.to_string(), estado);
}

/// Guarda uma janela nova que nasce com a barra escondida no Windows/Linux,
/// casando a máquina com o `hide_menu()` aplicado na criação (a filha do
/// sidechat em `janela.rs:casca_sidechat_soltar`).
#[cfg(any(target_os = "windows", target_os = "linux"))]
pub fn registrar_janela_oculta(rotulo: &str) {
    guardar_estado_alt(rotulo, AltMenu::oculto());
}

/// Esquece o estado da janela fechada: reaberta com o mesmo rótulo, ela nasce
/// de novo com o nascimento da plataforma (o chat lateral solto).
pub fn esquecer_janela(rotulo: &str) {
    let mut mapa = ALT_MENUS.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(mapa) = mapa.as_mut() {
        mapa.remove(rotulo);
    }
}

/// Aplica a visibilidade guardada à janela (esconder no Windows/Linux quando
/// ela nasce ou foi escondida pelo Alt; no macOS é no-op do Tauri e a guarda
/// já devolve visível). Chamado ao instalar o menu para a barra renascer
/// escondida a cada remontagem.
fn aplicar_visibilidade_guardada(janela: &tauri::WebviewWindow) {
    if estado_alt_guardado(janela.label()).visivel() {
        return;
    }
    match janela.hide_menu() {
        Ok(()) => diag!("[casca-menu] barra escondida janela={}", janela.label()),
        Err(erro) => diag!(
            "[casca-menu] esconder a barra recusado janela={}: {erro}",
            janela.label()
        ),
    }
}

/// Aplica a ação decidida pela máquina: no Windows/Linux chama
/// `show_menu`/`hide_menu`; no macOS o menu é global e nada muda.
#[cfg(any(target_os = "windows", target_os = "linux"))]
fn aplicar_acao_menu(janela: &tauri::WebviewWindow, acao: AcaoMenu) -> Result<(), String> {
    match acao {
        AcaoMenu::Nada => Ok(()),
        AcaoMenu::Mostrar => janela
            .show_menu()
            .map_err(|erro| format!("mostrar a barra recusado: {erro}")),
        AcaoMenu::Esconder => janela
            .hide_menu()
            .map_err(|erro| format!("esconder a barra recusado: {erro}")),
    }
}

#[cfg(not(any(target_os = "windows", target_os = "linux")))]
fn aplicar_acao_menu(_janela: &tauri::WebviewWindow, _acao: AcaoMenu) -> Result<(), String> {
    Ok(())
}

/// Evento da máquina do Alt reportado pelo shim (o Tauri não entrega teclado
/// nem clique do webview ao Rust): `keydown`/`keyup` do Alt (ou de outra tecla
/// apertada com o Alt armado; qualquer tecla diferente de `Alt` desarma) e
/// `click` no conteúdo, que esconde. Devolve se a barra ficou visível. No
/// macOS o menu é global do app: devolve `true` sem tocar na janela. Enquanto
/// o popup do ≡ está aberto não toca na barra (no Linux `show_menu`/
/// `hide_menu` durante o loop modal do GTK dispara panic).
#[tauri::command]
pub fn casca_menu_alt(
    janela: tauri::WebviewWindow,
    evento: String,
    tecla: Option<String>,
) -> Result<bool, String> {
    if !menu_nasce_escondido(std::env::consts::OS) {
        return Ok(true);
    }
    let rotulo = janela.label().to_string();
    let mut estado = estado_alt_guardado(&rotulo);
    if crate::barra_titulo::menu_popup_aberto() {
        return Ok(estado.visivel());
    }
    let acao = match evento.as_str() {
        "keydown" | "keyup" => {
            let Some(tecla) = tecla.as_deref().map(str::trim).filter(|t| !t.is_empty()) else {
                return Err(format!(
                    "casca_menu_alt: recebido evento {evento:?} sem tecla; esperado nome de tecla (ex.: \"Alt\")."
                ));
            };
            match evento.as_str() {
                "keydown" => estado.on_key_down(tecla),
                _ => estado.on_key_up(tecla),
            }
        }
        "click" => estado.on_click(),
        outro => {
            return Err(format!(
                "casca_menu_alt: recebido evento {outro:?}; esperado keydown, keyup ou click."
            ));
        }
    };
    if acao == AcaoMenu::Nada {
        guardar_estado_alt(&rotulo, estado);
        return Ok(estado.visivel());
    }
    aplicar_acao_menu(&janela, acao).map_err(|erro| {
        format!(
            "casca_menu_alt: evento {evento:?} na janela {rotulo}; esperado menu {}: {erro}",
            if acao == AcaoMenu::Mostrar { "visível" } else { "escondido" }
        )
    })?;
    guardar_estado_alt(&rotulo, estado);
    diag!(
        "[casca-menu] evento={evento} janela={rotulo} acao={acao:?} visivel={}",
        estado.visivel()
    );
    Ok(estado.visivel())
}

/// O foco saiu da janela (`WindowEvent::Focused(false)`): esconde a barra se a
/// máquina a tinha visível, como o `autoHideMenuBar` do Electron. No macOS não
/// faz nada (menu global).
pub fn ao_perder_foco(janela: &tauri::Window) {
    use tauri::Manager;
    if !menu_nasce_escondido(std::env::consts::OS) || crate::barra_titulo::menu_popup_aberto() {
        return;
    }
    let rotulo = janela.label().to_string();
    let mut estado = estado_alt_guardado(&rotulo);
    let acao = estado.on_blur();
    if acao == AcaoMenu::Nada {
        guardar_estado_alt(&rotulo, estado);
        return;
    }
    let Some(alvo) = janela.app_handle().get_webview_window(&rotulo) else {
        guardar_estado_alt(&rotulo, estado);
        return;
    };
    match aplicar_acao_menu(&alvo, acao) {
        Ok(()) => {
            guardar_estado_alt(&rotulo, estado);
            diag!(
                "[casca-menu] foco perdido janela={rotulo} acao={acao:?} visivel={}",
                estado.visivel()
            );
        }
        Err(erro) => diag!(
            "[casca-menu] esconder ao perder foco recusado janela={rotulo}: {erro}"
        ),
    }
}

/// O pedido do shim ao montar o menu: mapa de accelerators, rótulos já no
/// idioma da tela (catálogo do renderer, via shim) e a flag do Conferir.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PedidoMenu {
    /* Objeto JSON na ordem de envio (ver `normalizar_mapa_menu`, P2-9). */
    pub mapa: serde_json::Map<String, serde_json::Value>,
    pub rotulos: HashMap<String, String>,
    pub conferir: bool,
    pub capturar_disponivel: bool,
    pub conferir_app: Option<String>,
}

fn rotulo<'a>(pedido: &'a PedidoMenu, chave: &str, padrao: &'a str) -> &'a str {
    pedido.rotulos.get(chave).map(|s| s.as_str()).unwrap_or(padrao)
}

/// Accelerator do Recarregar (P2-2): o papel `reload` do Electron nasce com
/// `CmdOrCtrl+R` e não é remapeável (fora do `MENU_ACCEL` fiel), então é
/// fixo como na 1.5.3 — antes o item custom nascia sem accelerator nenhum.
pub const ACCEL_RECARREGAR: &str = "CmdOrCtrl+R";

/* Rótulos do menu inicial nos dois idiomas (P2-4): o menu nasce já no
   idioma resolvido em vez dos fallbacks PT, como o `buildMenu` fiel no
   boot. As tabelas espelham `ROTULOS_MENU_PT/EN` do shim e são conferidas
   contra os catálogos em `testes_menu::rotulos_iniciais_iguam_os_catalogos`. */
pub const ROTULOS_MENU_PT_RUST: [(&str, &str); 23] = [
    ("menu.aboutApp", "Sobre a Summa"),
    ("menu.settingsItem", "Configurações…"),
    ("menu.role.quit", "Sair da Summa"),
    ("menu.edit", "Editar"),
    ("menu.role.undo", "Desfazer"),
    ("menu.role.redo", "Refazer"),
    ("menu.role.cut", "Recortar"),
    ("menu.role.copy", "Copiar"),
    ("menu.role.paste", "Colar"),
    ("menu.role.selectAll", "Selecionar tudo"),
    ("chrome.study", "Estudar"),
    ("menu.check", "Conferir {app}"),
    ("menu.checkGeogebra", "Conferir GeoGebra"),
    ("menu.toggleTutor", "Alternar tutor"),
    ("menu.stop", "Parar"),
    ("menu.view", "Visualizar"),
    ("menu.palette", "Buscar…"),
    ("menu.role.reload", "Recarregar"),
    ("menu.role.togglefullscreen", "Tela cheia"),
    ("menu.window", "Janela"),
    ("menu.help", "Ajuda"),
    ("menu.guide", "Guia da Summa"),
    ("menu.about", "Sobre"),
];

pub const ROTULOS_MENU_EN_RUST: [(&str, &str); 23] = [
    ("menu.aboutApp", "About Summa"),
    ("menu.settingsItem", "Settings…"),
    ("menu.role.quit", "Quit Summa"),
    ("menu.edit", "Edit"),
    ("menu.role.undo", "Undo"),
    ("menu.role.redo", "Redo"),
    ("menu.role.cut", "Cut"),
    ("menu.role.copy", "Copy"),
    ("menu.role.paste", "Paste"),
    ("menu.role.selectAll", "Select All"),
    ("chrome.study", "Study"),
    ("menu.check", "Check {app}"),
    ("menu.checkGeogebra", "Check GeoGebra"),
    ("menu.toggleTutor", "Toggle tutor"),
    ("menu.stop", "Stop"),
    ("menu.view", "View"),
    ("menu.palette", "Search…"),
    ("menu.role.reload", "Reload"),
    ("menu.role.togglefullscreen", "Toggle Full Screen"),
    ("menu.window", "Window"),
    ("menu.help", "Help"),
    ("menu.guide", "Summa guide"),
    ("menu.about", "About"),
];

/// Os rótulos do menu inicial no idioma resolvido (`en` escolhe o EN; o
/// resto fica no PT, a mesma regra dos textos do Conferir).
pub fn rotulos_do_idioma(idioma: &str) -> HashMap<String, String> {
    let tabela: &[(&str, &str); 23] = if idioma == "en" {
        &ROTULOS_MENU_EN_RUST
    } else {
        &ROTULOS_MENU_PT_RUST
    };
    tabela.iter().map(|(chave, texto)| ((*chave).to_string(), (*texto).to_string())).collect()
}

/// Accelerator efetivo de um id: o remapeado quando presente, senão o padrão.
fn accel_de(mapa: &HashMap<String, Option<String>>, id: &str) -> Option<String> {
    if id == "reload" {
        return Some(ACCEL_RECARREGAR.to_string());
    }
    if let Some(remap) = mapa.get(id) {
        return remap.clone();
    }
    ACCEL_PADRAO
        .iter()
        .find(|(padrao, _)| *padrao == id)
        .and_then(|(_, accel)| *accel)
        .map(|s| s.to_string())
}

/// Monta o menu nativo completo no padrão fiel e o instala no app.
/// Devolve o número de accelerators aplicados (para o log de prova).
pub fn instalar_menu(app: &tauri::AppHandle, pedido: &PedidoMenu) -> Result<usize, String> {
    instalar_menu_interno(app, pedido).map_err(|e| format!("casca_menu: montar/instalar o menu falhou: {e}"))
}

fn instalar_menu_interno(
    app: &tauri::AppHandle,
    pedido: &PedidoMenu,
) -> Result<usize, tauri::Error> {
    use tauri::menu::{Menu, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder};

    let mapa = normalizar_mapa_menu(&pedido.mapa);
    let mut aplicados = 0usize;
    let mut item = |id: &str, texto: &str, ligado: bool| {
        let mut builder = MenuItemBuilder::new(texto).id(id).enabled(ligado);
        if let Some(accel) = accel_de(&mapa, id.split(':').nth(1).unwrap_or(id)) {
            builder = builder.accelerator(accel);
            aplicados += 1;
        }
        builder.build(app)
    };

    let conferir_rotulo = rotulo(pedido, "menu.check", "Conferir {app}")
        .replace("{app}", pedido.conferir_app.as_deref().unwrap_or("Xournal++"));
    let mut estudar = SubmenuBuilder::new(app, rotulo(pedido, "chrome.study", "Estudar"));
    if pedido.conferir {
        estudar = estudar.item(&item("menu:check", &conferir_rotulo, pedido.capturar_disponivel)?);
    }
    estudar = estudar
        .item(&item("menu:ggb-check", rotulo(pedido, "menu.checkGeogebra", "Conferir GeoGebra"), true)?)
        .item(&item("menu:chat-toggle", rotulo(pedido, "menu.toggleTutor", "Alternar tutor"), true)?)
        .item(&item("menu:stop", rotulo(pedido, "menu.stop", "Parar"), true)?);

    let eh_mac = cfg!(target_os = "macos");

    let mut app_menu = SubmenuBuilder::new(app, "Summa")
        .item(&item("menu:about-app", rotulo(pedido, "menu.aboutApp", "Sobre a Summa"), true)?)
        .item(&item("menu:settings", rotulo(pedido, "menu.settingsItem", "Configurações…"), true)?)
        .item(&PredefinedMenuItem::separator(app)?);
    if eh_mac {
        app_menu = app_menu
            .item(&PredefinedMenuItem::hide(app, None)?)
            .item(&PredefinedMenuItem::hide_others(app, None)?)
            .item(&PredefinedMenuItem::show_all(app, None)?)
            .item(&PredefinedMenuItem::separator(app)?);
    }
    /* Item 4b: o Sair é item custom com `app.exit(0)` em `tratar_clique`, não
       o papel `quit` — o papel vira `terminate:` no macOS e
       `PostQuitMessage(0)` no Windows, os dois pulando o `ExitRequested`
       (freeze + `casca-save-flush`), e no GTK nasce desabilitado. Fora do
       Windows leva o `CmdOrCtrl+Q` (o ⌘Q que o `role: 'quit'` fiel tinha no
       macOS, `desk-menu.cjs:88,94`; no Windows o sistema já usa o Alt+F4). */
    let sair = MenuItemBuilder::new(rotulo(pedido, "menu.role.quit", "Sair da Summa"))
        .id("menu:quit")
        .enabled(true);
    #[cfg(not(target_os = "windows"))]
    let sair = sair.accelerator("CmdOrCtrl+Q");
    app_menu = app_menu.item(&sair.build(app)?);

    let separador = PredefinedMenuItem::separator(app)?;
    let editar = SubmenuBuilder::new(app, rotulo(pedido, "menu.edit", "Editar"))
        .item(&PredefinedMenuItem::undo(app, Some(rotulo(pedido, "menu.role.undo", "Desfazer")))?)
        .item(&PredefinedMenuItem::redo(app, Some(rotulo(pedido, "menu.role.redo", "Refazer")))?)
        .item(&separador)
        /* Ordem fiel do Editar: Recortar, Copiar, Colar (P2-1). */
        .item(&PredefinedMenuItem::cut(app, Some(rotulo(pedido, "menu.role.cut", "Recortar")))?)
        .item(&PredefinedMenuItem::copy(app, Some(rotulo(pedido, "menu.role.copy", "Copiar")))?)
        .item(&PredefinedMenuItem::paste(app, Some(rotulo(pedido, "menu.role.paste", "Colar")))?)
        .item(&PredefinedMenuItem::select_all(
            app,
            Some(rotulo(pedido, "menu.role.selectAll", "Selecionar tudo")),
        )?);

    let mut visual = SubmenuBuilder::new(app, rotulo(pedido, "menu.view", "Visualizar"))
        .item(&item("menu:command-palette", rotulo(pedido, "menu.palette", "Buscar…"), true)?)
        .item(&PredefinedMenuItem::separator(app)?)
        .item(&item("menu:reload", rotulo(pedido, "menu.role.reload", "Recarregar"), true)?);
    #[cfg(not(target_os = "linux"))]
    {
        #[cfg(not(target_os = "windows"))]
        {
            visual = visual.item(&PredefinedMenuItem::fullscreen(
                app,
                Some(rotulo(pedido, "menu.role.togglefullscreen", "Tela cheia")),
            )?);
        }
    }
    if eh_mac || cfg!(target_os = "windows") {
        /* F5: a fiel mostra dois itens no macOS (🌐F e ⌃⌘F). No Windows,
           o papel do Tauri é desabilitado e a fiel só mostra o F11. */
        let tela_cheia = MenuItemBuilder::new(rotulo(pedido, "menu.role.togglefullscreen", "Tela cheia"))
            .id("menu:fullscreen")
            .accelerator(if eh_mac { "Ctrl+Cmd+F" } else { "F11" })
            .enabled(true)
            .build(app)?;
        visual = visual.item(&tela_cheia);
    }
    #[cfg(target_os = "linux")]
    {
        let tela_cheia = MenuItemBuilder::new(rotulo(pedido, "menu.role.togglefullscreen", "Tela cheia"))
            .id("menu:fullscreen")
            .accelerator("F11")
            .build(app)?;
        visual = visual.item(&tela_cheia);
    }

    let app_menu = app_menu.build()?;
    let editar = editar.build()?;
    let estudar = estudar.build()?;
    let visual = visual.build()?;
    let ajuda = SubmenuBuilder::new(app, rotulo(pedido, "menu.help", "Ajuda"))
        .item(&item("menu:help", rotulo(pedido, "menu.guide", "Guia da Summa"), true)?)
        .item(&item("menu:about", rotulo(pedido, "menu.about", "Sobre"), true)?)
        .build()?;

    let janela_menu = if eh_mac {
        Some(
            SubmenuBuilder::new(app, rotulo(pedido, "menu.window", "Janela"))
                .item(&PredefinedMenuItem::minimize(app, None)?)
                .item(&PredefinedMenuItem::zoom(app, None)?)
                /* Sem "Fechar janela": o ⌘W é da aba, e o menu nativo o tomaria antes da tela. */
                .item(&PredefinedMenuItem::separator(app)?)
                .item(&PredefinedMenuItem::bring_all_to_front(app, None)?)
                .build()?,
        )
    } else {
        None
    };

    // Os submenus na ordem fiel; with_items toma referências a eles.
    let mut itens_menu: Vec<&dyn tauri::menu::IsMenuItem<_>> =
        vec![&app_menu, &editar, &estudar, &visual];
    if let Some(janela) = &janela_menu {
        itens_menu.push(janela);
    }
    itens_menu.push(&ajuda);

    let menu = Menu::with_items(app, &itens_menu)?;
    app.set_menu(menu)?;
    /* B.11 N36: remontar o menu pode repintar a barra; a principal e a filha
       do sidechat renascem com a visibilidade guardada (escondidas no
       Windows/Linux até o Alt mostrar). */
    use tauri::Manager;
    for rotulo in ["principal", crate::janela::ROTULO_LATERAL] {
        if let Some(janela) = app.get_webview_window(rotulo) {
            aplicar_visibilidade_guardada(&janela);
        }
    }
    /* O Sair leva o acelerador fixo do papel fiel fora do Windows; conta no
       log de prova como os demais itens com accelerator. */
    #[cfg(not(target_os = "windows"))]
    let aplicados = aplicados + 1;
    #[cfg(target_os = "linux")]
    let aplicados = aplicados + 1;
    Ok(aplicados)
}

/// O evento Tauri de um id de menu custom (o `menu-<nome>` que o send fiel
/// emitia com outro canal); `None` para papéis predefinidos do sistema e
/// para as ações do próprio app (recarregar, tela cheia, sair).
pub fn evento_de(id: &str) -> Option<&'static str> {
    match id {
        "menu:check" => Some("casca-menu-check"),
        "menu:ggb-check" => Some("casca-menu-geogebra"),
        "menu:chat-toggle" => Some("casca-menu-chat-toggle"),
        "menu:stop" => Some("casca-menu-stop"),
        "menu:command-palette" => Some("casca-menu-palette"),
        "menu:help" => Some("casca-menu-help"),
        "menu:about" | "menu:about-app" => Some("casca-menu-about"),
        "menu:settings" => Some("casca-menu-settings"),
        _ => None,
    }
}

#[cfg(target_os = "linux")]
fn acao_atalho_gtk(tecla: gtk::gdk::keys::Key, mods: gtk::gdk::ModifierType) -> Option<&'static str> {
    use gtk::gdk::{keys::constants, ModifierType};
    match tecla {
        constants::F11 if mods.is_empty() => Some("menu:fullscreen"),
        constants::r | constants::R if mods == ModifierType::CONTROL_MASK => Some("menu:reload"),
        constants::q | constants::Q if mods == ModifierType::CONTROL_MASK => Some("menu:quit"),
        _ => None,
    }
}

#[cfg(target_os = "linux")]
pub(crate) fn acao_do_evento_gtk(tecla: &gtk::gdk::EventKey) -> Option<&'static str> {
    let mods = tecla.state() & gtk::accelerator_get_default_mod_mask();
    acao_atalho_gtk(tecla.keyval(), mods)
}

#[cfg(target_os = "linux")]
pub fn instalar_atalhos_gtk(app: &tauri::AppHandle) {
    use gtk::{glib::Propagation, prelude::WidgetExt};
    use tauri::Manager;

    let Some(janela) = app.get_webview_window("principal") else { return };
    let gtk = match janela.gtk_window() {
        Ok(gtk) => gtk,
        Err(erro) => {
            diag!("[casca-menu] janela GTK indisponível para atalhos: {erro}");
            return;
        }
    };
    let app = app.clone();
    // GTK só ativa o acelerador do item enquanto a barra está visível.
    gtk.connect_key_press_event(move |_, tecla| {
        let Some(id) = acao_do_evento_gtk(tecla) else {
            return Propagation::Proceed;
        };
        tratar_clique(&app, id);
        Propagation::Stop
    });
}

/// Trata o clique de um item custom no `on_menu_event` do Builder: emite o
/// evento à janela principal (o shim liga ao `onMenu*` fiel). O recarregar
/// é ação da janela, como o papel `reload` do Electron; o Sair chama
/// `app.exit(0)` e entra no `ExitRequested` (freeze + flush dos saves).
pub fn tratar_clique(app: &tauri::AppHandle, id: &str) {
    use tauri::Emitter;
    use tauri::Manager;
    if id == "menu:quit" {
        /* Item 4b: o Sair/⌘Q entra pelo `ExitRequested` (freeze +
           `casca-save-flush`), como o `before-quit` fiel; o papel `quit`
           pulava esse caminho e só disparava `RunEvent::Exit`. */
        diag!("[casca-menu] sair pelo menu via app.exit(0)");
        app.exit(0);
        return;
    }
    if id == "menu:reload" {
        if let Some(janela) = app.get_webview_window("principal") {
            let _ = janela.eval("location.reload()");
            diag!("[casca-menu] recarregar via=eval");
        }
        return;
    }
    if id == "menu:fullscreen" {
        let alvo = app
            .webview_windows()
            .into_values()
            .find(|janela| janela.is_focused().unwrap_or(false))
            .or_else(|| app.get_webview_window("principal"));
        if let Some(janela) = alvo {
            alternar_tela_cheia(&janela);
        }
        return;
    }
    let Some(evento) = evento_de(id) else { return };
    diag!("[casca-menu] clique id={id} evento={evento}");
    let _ = app.emit_to("principal", evento, ());
}

fn alternar_tela_cheia(janela: &tauri::WebviewWindow) {
    let resultado = janela
        .is_fullscreen()
        .and_then(|atual| janela.set_fullscreen(!atual).map(|()| !atual));
    match resultado {
        Ok(tela_cheia) => diag!("[casca-menu] tela cheia alternada para {tela_cheia}"),
        Err(erro) => diag!("[casca-menu] não alternou tela cheia: {erro}"),
    }
}

#[cfg(any(test, target_os = "windows"))]
fn deve_alternar_tela_cheia_f11(
    tecla: u32,
    pressionada: bool,
    ja_pressionada: bool,
    ctrl: bool,
    alt: bool,
    shift: bool,
) -> bool {
    tecla == 0x7A && pressionada && !ja_pressionada && !ctrl && !alt && !shift
}

#[cfg(target_os = "windows")]
pub(crate) fn instalar_f11_webview(janela: &tauri::WebviewWindow) {
    use webview2_com::{
        AcceleratorKeyPressedEventHandler,
        Microsoft::Web::WebView2::Win32::{
            COREWEBVIEW2_KEY_EVENT_KIND, COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN,
            COREWEBVIEW2_PHYSICAL_KEY_STATUS,
        },
    };
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetKeyState, VK_CONTROL, VK_MENU, VK_SHIFT,
    };

    let alvo = janela.clone();
    if let Err(erro) = janela.with_webview(move |webview| {
        let handler = AcceleratorKeyPressedEventHandler::create(Box::new(move |_, args| {
            let Some(args) = args else { return Ok(()) };
            let mut tecla = 0;
            let mut tipo = COREWEBVIEW2_KEY_EVENT_KIND::default();
            let mut estado = COREWEBVIEW2_PHYSICAL_KEY_STATUS::default();
            unsafe {
                args.VirtualKey(&mut tecla)?;
                args.KeyEventKind(&mut tipo)?;
                args.PhysicalKeyStatus(&mut estado)?;
                if deve_alternar_tela_cheia_f11(
                    tecla,
                    tipo == COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN,
                    estado.WasKeyDown.as_bool(),
                    GetKeyState(i32::from(VK_CONTROL.0)) < 0,
                    GetKeyState(i32::from(VK_MENU.0)) < 0,
                    GetKeyState(i32::from(VK_SHIFT.0)) < 0,
                ) {
                    args.SetHandled(true)?;
                    alternar_tela_cheia(&alvo);
                }
            }
            Ok(())
        }));
        let mut token = 0;
        if let Err(erro) = unsafe {
            webview.controller().add_AcceleratorKeyPressed(&handler, &mut token)
        } {
            diag!("[casca-menu] WebView2 não registrou F11: {erro}");
        }
    }) {
        diag!("[casca-menu] não acessou o WebView2 para F11: {erro}");
    }
}

/// Pedido de `casca_menu_atualizar` adiado enquanto `casca_barra_menu`
/// mantém o popup aberto (no Linux, `app.set_menu` chamaria
/// `remove_for_gtk_window` no `muda::Menu` ainda emprestado pelo popup).
static ATUALIZACAO_PENDENTE: Mutex<Option<PedidoMenu>> = Mutex::new(None);

fn guardar_atualizacao_pendente_em(fila: &Mutex<Option<PedidoMenu>>, pedido: PedidoMenu) {
    if let Ok(mut guardado) = fila.lock() {
        *guardado = Some(pedido);
    }
}

fn tomar_atualizacao_pendente_em(fila: &Mutex<Option<PedidoMenu>>) -> Option<PedidoMenu> {
    fila.lock().ok().and_then(|mut guardado| guardado.take())
}

/// Instala o último `PedidoMenu` adiado durante um popup, se houver.
pub fn aplicar_atualizacao_pendente(app: &tauri::AppHandle) {
    let Some(pedido) = tomar_atualizacao_pendente_em(&ATUALIZACAO_PENDENTE) else {
        return;
    };
    match instalar_menu(app, &pedido) {
        Ok(aplicados) => diag!(
            "[casca-menu] atualização pendente aplicada accelerators={aplicados} conferir={}",
            pedido.conferir
        ),
        Err(erro) => diag!("[casca-menu] atualização pendente falhou: {erro}"),
    }
}

/// Atualiza o menu nativo (chamado pelo shim no boot, a cada `setKeymap`,
/// save de config e troca de idioma — R5, o `onChange: buildMenu` fiel):
/// mapa remapeado + rótulos do idioma corrente.
#[tauri::command]
pub fn casca_menu_atualizar(app: tauri::AppHandle, pedido: PedidoMenu) -> Result<usize, String> {
    if crate::barra_titulo::menu_popup_aberto() {
        guardar_atualizacao_pendente_em(&ATUALIZACAO_PENDENTE, pedido);
        diag!("[casca-menu] atualização adiada enquanto o popup do menu está aberto");
        return Ok(0);
    }
    let aplicados = instalar_menu(&app, &pedido)?;
    diag!("[casca-menu] atualizado accelerators={aplicados} conferir={}", pedido.conferir);
    Ok(aplicados)
}

#[cfg(test)]
mod testes_menu {
    use super::*;

    fn mapa(de: &[(&str, Option<&str>)]) -> serde_json::Map<String, serde_json::Value> {
        de.iter()
            .map(|(k, v)| {
                (
                    k.to_string(),
                    match v {
                        Some(texto) => serde_json::Value::String(texto.to_string()),
                        None => serde_json::Value::Null,
                    },
                )
            })
            .collect()
    }

    #[test]
    fn validacao_espelha_o_fiel() {
        assert!(accelerator_valido("CmdOrCtrl+K"));
        assert!(accelerator_valido("CmdOrCtrl+Shift+C"));
        assert!(accelerator_valido("CmdOrCtrl+\\"));
        assert!(accelerator_valido("CmdOrCtrl+/"));
        assert!(accelerator_valido("CmdOrCtrl+,"));
        assert!(accelerator_valido("F5"));
        assert!(accelerator_valido("K"), "sem modificador também vale no fiel");
        assert!(!accelerator_valido("CmdOrCtrl+CmdOrCtrl+K"));
        assert!(!accelerator_valido("CmdOrCtrl+A+B+C+D"));
        assert!(!accelerator_valido("Inventado+K"));
        assert!(!accelerator_valido(""));
        assert!(!accelerator_valido("CmdOrCtrl+"));
    }

    #[test]
    fn mapa_limpa_ids_desconhecidos_e_invalidos() {
        let limpo = normalizar_mapa_menu(&mapa(&[
            ("help", Some("F1")),
            ("inventado", Some("F2")),
            ("check", Some("lixo")),
            ("stop", None),
        ]));
        assert_eq!(limpo.get("help").cloned().flatten().as_deref(), Some("F1"));
        assert!(!limpo.contains_key("inventado"));
        assert!(!limpo.contains_key("check"));
        assert_eq!(limpo.get("stop"), Some(&None));
    }

    #[test]
    fn remapeado_manda_e_null_tira() {
        let mapa = normalizar_mapa_menu(&mapa(&[("check", Some("CmdOrCtrl+J")), ("stop", None)]));
        assert_eq!(accel_de(&mapa, "check").as_deref(), Some("CmdOrCtrl+J"));
        assert_eq!(accel_de(&mapa, "stop"), None);
        assert_eq!(accel_de(&mapa, "help").as_deref(), Some("CmdOrCtrl+/"));
    }

    #[test]
    fn todo_padrao_do_menu_eh_valido() {
        for (id, accel) in ACCEL_PADRAO {
            if let Some(a) = accel {
                assert!(accelerator_valido(a), "{id}: {a}");
            }
        }
    }

    #[test]
    fn tecla_multibyte_conta_caractere_nao_byte() {
        /* P2-8: a regex fiel aceita um caractere não-ASCII como tecla. */
        assert!(accelerator_valido("CmdOrCtrl+ç"), "ç vale");
        assert!(accelerator_valido("CmdOrCtrl+€"), "€ vale");
        assert!(accelerator_valido("CmdOrCtrl+α"), "α vale");
        assert!(accelerator_valido("ç"), "tecla sozinha multibyte vale");
        assert!(!accelerator_valido("CmdOrCtrl+ "), "espaço não vale");
    }

    #[test]
    fn teto_de_quarenta_segue_a_ordem_de_envio() {
        /* P2-9: o corte em 40 segue a ordem do objeto, como o
           `Object.entries` fiel — não a ordem de hash. */
        let texto_atras = {
            let mut partes: Vec<String> = (0..40).map(|n| format!("\"k{n:02}\":\"F1\"")).collect();
            partes.push("\"help\":\"F2\"".to_string());
            format!("{{{}}}", partes.join(","))
        };
        let atras: serde_json::Map<String, serde_json::Value> =
            serde_json::from_str(&texto_atras).unwrap();
        assert!(normalizar_mapa_menu(&atras).is_empty(), "a 41ª chave cai fora do teto");
        let texto_frente = {
            let mut partes = vec!["\"help\":\"F2\"".to_string()];
            partes.extend((0..44).map(|n| format!("\"k{n:02}\":\"F1\"")));
            format!("{{{}}}", partes.join(","))
        };
        let frente: serde_json::Map<String, serde_json::Value> =
            serde_json::from_str(&texto_frente).unwrap();
        let limpo = normalizar_mapa_menu(&frente);
        assert_eq!(limpo.get("help").cloned().flatten().as_deref(), Some("F2"));
    }

    #[test]
    fn recarregar_tem_accelerator_fixo_do_papel() {
        /* P2-2: `reload` fora do mapa remapeável, `CmdOrCtrl+R` fixo. */
        assert_eq!(accel_de(&HashMap::new(), "reload").as_deref(), Some("CmdOrCtrl+R"));
        let limpo = normalizar_mapa_menu(&mapa(&[("reload", Some("F5"))]));
        assert!(!limpo.contains_key("reload"), "reload não é remapeável, como na fiel");
        assert_eq!(accel_de(&limpo, "reload").as_deref(), Some("CmdOrCtrl+R"));
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn atalhos_gtk_recarrega_so_com_ctrl_r() {
        use gtk::gdk::{keys::constants::{r, R, F11}, ModifierType as Mod};

        let ctrl = Mod::CONTROL_MASK;
        assert_eq!(acao_atalho_gtk(r, ctrl), Some("menu:reload"));
        assert_eq!(acao_atalho_gtk(R, ctrl), Some("menu:reload"));
        for mods in [Mod::empty(), ctrl | Mod::SHIFT_MASK, ctrl | Mod::MOD1_MASK, Mod::SUPER_MASK] {
            assert_eq!(acao_atalho_gtk(r, mods), None);
        }
        assert_eq!(acao_atalho_gtk(F11, Mod::empty()), Some("menu:fullscreen"));
        assert_eq!(acao_atalho_gtk(F11, ctrl), None);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn atalhos_gtk_sai_so_com_ctrl_q() {
        use gtk::gdk::{keys::constants::{q, Q}, ModifierType as Mod};

        let ctrl = Mod::CONTROL_MASK;
        assert_eq!(acao_atalho_gtk(q, ctrl), Some("menu:quit"));
        assert_eq!(acao_atalho_gtk(Q, ctrl), Some("menu:quit"));
        assert_eq!(acao_atalho_gtk(q, Mod::empty()), None);
        assert_eq!(acao_atalho_gtk(Q, ctrl | Mod::SHIFT_MASK), None);
        assert_eq!(acao_atalho_gtk(q, ctrl | Mod::MOD1_MASK), None);
    }

    #[test]
    fn rotulos_iniciais_iguam_os_catalogos() {
        /* P2-4: as tabelas do menu inicial são os textos do catálogo 1.5.3. */
        for (idioma, arquivo, tabela) in [
            ("pt-BR", "pt-BR.json", &ROTULOS_MENU_PT_RUST),
            ("en", "en.json", &ROTULOS_MENU_EN_RUST),
        ] {
            let caminho = concat!(env!("CARGO_MANIFEST_DIR"), "/../casca-real/src/locales/");
            let texto = std::fs::read_to_string(format!("{caminho}{arquivo}"))
                .unwrap_or_else(|e| panic!("ler {arquivo}: {e}"));
            let catalogo: serde_json::Value = serde_json::from_str(&texto).unwrap();
            for (chave, esperado) in tabela.iter() {
                assert_eq!(catalogo.get(*chave).and_then(|v| v.as_str()), Some(*esperado), "{idioma}:{chave}");
            }
        }
        assert_eq!(rotulos_do_idioma("en").get("menu.edit").map(|s| s.as_str()), Some("Edit"));
        assert_eq!(rotulos_do_idioma("pt-BR").get("menu.edit").map(|s| s.as_str()), Some("Editar"));
        assert_eq!(rotulos_do_idioma("fr").get("menu.edit").map(|s| s.as_str()), Some("Editar"));
    }

    #[test]
    fn menu_editar_recorta_antes_de_copiar() {
        /* P2-1: a ordem Recortar/Copiar do Editar fiel (cut,copy,paste). */
        let fonte = include_str!("menu.rs");
        let recortar = fonte.find("PredefinedMenuItem::cut").expect("item cut presente");
        let copiar = fonte.find("PredefinedMenuItem::copy").expect("item copy presente");
        assert!(recortar < copiar, "cut antes de copy no menu Editar");
    }

    #[test]
    fn menu_alt_nasce_escondido_no_windows_e_linux_e_visivel_no_macos() {
        // Espelho do `mainWindowMenuBar` fiel (`desk-menu.test.mjs:94`).
        assert!(menu_nasce_escondido("win32"));
        assert!(menu_nasce_escondido("windows"));
        assert!(menu_nasce_escondido("linux"));
        assert!(!menu_nasce_escondido("darwin"));
        assert!(!menu_nasce_escondido("macos"));
        for plataforma in ["win32", "windows", "linux"] {
            let nasce = !menu_nasce_escondido(plataforma);
            assert!(!nasce, "{plataforma}: o menu nasce escondido");
        }
    }

    #[test]
    fn alt_solto_isolado_mostra_e_esconde_a_barra() {
        // O `autoHideMenuBar` fiel: oculto→visível→oculto no Alt isolado.
        let mut menu = AltMenu::oculto();
        assert!(!menu.visivel());
        assert_eq!(menu.on_key_down("Alt"), AcaoMenu::Nada, "apertar o Alt ainda não mostra");
        assert_eq!(menu.on_key_up("Alt"), AcaoMenu::Mostrar, "soltar o Alt isolado mostra");
        assert!(menu.visivel());
        assert_eq!(menu.on_key_down("Alt"), AcaoMenu::Nada);
        assert_eq!(menu.on_key_up("Alt"), AcaoMenu::Esconder, "Alt de novo esconde");
        assert!(!menu.visivel());
    }

    #[test]
    fn alt_mais_outra_tecla_nao_revela() {
        // Alt+X: a tecla do meio desarma; soltar o Alt não mostra (nem esconde).
        let mut menu = AltMenu::oculto();
        assert_eq!(menu.on_key_down("Alt"), AcaoMenu::Nada);
        assert_eq!(menu.on_key_down("x"), AcaoMenu::Nada);
        assert_eq!(menu.on_key_up("x"), AcaoMenu::Nada);
        assert_eq!(menu.on_key_up("Alt"), AcaoMenu::Nada);
        assert!(!menu.visivel(), "Alt+X não revela a barra");

        let mut visivel = AltMenu::com_visibilidade(true);
        assert_eq!(visivel.on_key_down("Alt"), AcaoMenu::Nada);
        assert_eq!(visivel.on_key_down("x"), AcaoMenu::Nada);
        assert_eq!(visivel.on_key_up("Alt"), AcaoMenu::Nada);
        assert!(visivel.visivel(), "Alt+X também não esconde a barra visível");
    }

    #[test]
    fn blur_esconde_se_visivel() {
        let mut menu = AltMenu::oculto();
        assert_eq!(menu.on_blur(), AcaoMenu::Nada, "já oculta não chama hide_menu");
        menu.on_key_down("Alt");
        assert_eq!(menu.on_key_up("Alt"), AcaoMenu::Mostrar);
        assert_eq!(menu.on_blur(), AcaoMenu::Esconder, "perder o foco esconde");
        assert!(!menu.visivel());
        assert_eq!(menu.on_blur(), AcaoMenu::Nada, "oculta de novo não toca a janela");

        // Alt apertado e foco perdido antes de soltar: desarma e não revela depois.
        let mut armado = AltMenu::oculto();
        assert_eq!(armado.on_key_down("Alt"), AcaoMenu::Nada);
        assert_eq!(armado.on_blur(), AcaoMenu::Nada);
        assert_eq!(armado.on_key_up("Alt"), AcaoMenu::Nada);
        assert!(!armado.visivel());
    }

    #[test]
    fn clique_fora_esconde_se_visivel() {
        let mut menu = AltMenu::oculto();
        assert_eq!(menu.on_click(), AcaoMenu::Nada, "já oculta não chama hide_menu");
        menu.on_key_down("Alt");
        assert_eq!(menu.on_key_up("Alt"), AcaoMenu::Mostrar);
        assert_eq!(menu.on_click(), AcaoMenu::Esconder, "clicar fora esconde");
        assert!(!menu.visivel());
        assert_eq!(menu.on_click(), AcaoMenu::Nada, "oculta de novo não toca a janela");
    }

    #[test]
    fn eventos_cobrem_os_itens_custom() {
        for id in [
            "menu:check",
            "menu:ggb-check",
            "menu:chat-toggle",
            "menu:stop",
            "menu:command-palette",
            "menu:help",
            "menu:about",
            "menu:settings",
        ] {
            assert!(evento_de(id).is_some(), "{id}");
        }
        assert_eq!(evento_de("menu:reload"), None);
        assert_eq!(evento_de("menu:fullscreen"), None);
        assert_eq!(evento_de("menu:quit"), None, "o Sair é ação do app, não evento do shim");
    }

    #[test]
    fn sair_e_item_custom_com_app_exit_e_accelerator_fora_do_windows() {
        /* Item 4b (Duet 20/12): o papel `quit` vira `terminate:` no macOS e
           `PostQuitMessage` no Windows — os dois pulam o `ExitRequested`
           (freeze + casca-save-flush) — e no GTK nasce desabilitado. O Sair
           é item custom `menu:quit` com `app.exit(0)` em `tratar_clique` (o
           caminho do `ExitRequested`) e o CmdOrCtrl+Q do papel fiel fora do
           Windows. */
        let fonte = include_str!("menu.rs");
        let producao = &fonte[..fonte.find("#[cfg(test)]").expect("módulo de testes")];
        assert!(
            !producao.contains("PredefinedMenuItem::quit"),
            "o Sair não pode voltar ao papel quit (bypassa o ExitRequested)"
        );
        assert!(producao.contains("id == \"menu:quit\""), "tratar_clique trata o Sair");
        assert!(producao.contains("app.exit(0)"), "o Sair sai pelo app.exit(0)");
        let linhas: Vec<&str> = producao.lines().map(str::trim).collect();
        let id = linhas
            .iter()
            .position(|l| *l == ".id(\"menu:quit\")")
            .expect("item custom menu:quit");
        let gate = (id..linhas.len())
            .find(|&i| linhas[i] == "#[cfg(not(target_os = \"windows\"))]")
            .expect("cfg(not(windows)) do acelerador do Sair");
        assert_eq!(
            linhas.get(gate + 1).copied(),
            Some("let sair = sair.accelerator(\"CmdOrCtrl+Q\");"),
            "o CmdOrCtrl+Q do Sair só existe na compilação fora do Windows"
        );
    }

    #[test]
    fn f11_alterna_apenas_sem_modificador_no_primeiro_keydown() {
        let f11 = 0x7A;
        assert!(deve_alternar_tela_cheia_f11(f11, true, false, false, false, false));
        assert!(!deve_alternar_tela_cheia_f11(f11, true, true, false, false, false));
        assert!(!deve_alternar_tela_cheia_f11(f11, false, false, false, false, false));
        assert!(!deve_alternar_tela_cheia_f11(f11, true, false, true, false, false));
        assert!(!deve_alternar_tela_cheia_f11(f11, true, false, false, true, false));
        assert!(!deve_alternar_tela_cheia_f11(f11, true, false, false, false, true));
        assert!(!deve_alternar_tela_cheia_f11(0x7B, true, false, false, false, false));
    }

    #[test]
    fn visualizar_tem_dois_tela_cheia_no_macos() {
        /* F5: a fiel no macOS mostra dois "Tela cheia" no Visualizar
           (🌐F do papel + ⌃⌘F); o segundo é o item custom
           menu:fullscreen DEPOIS do PredefinedMenuItem::fullscreen. */
        let fonte = include_str!("menu.rs");
        let papel = fonte
            .find("PredefinedMenuItem::fullscreen")
            .expect("item de papel fullscreen presente");
        let custom = fonte
            .find("\"menu:fullscreen\"")
            .expect("item custom menu:fullscreen presente");
        assert!(papel < custom, "fullscreen custom depois do papel");
    }

    #[test]
    fn visualizar_tem_tela_cheia_custom_com_f11_no_linux() {
        let fonte = include_str!("menu.rs");
        let visual = fonte
            .split_once("let mut visual =")
            .expect("montagem do menu Visualizar")
            .1
            .split_once("let app_menu = app_menu.build()")
            .expect("fim da montagem do menu Visualizar")
            .0;
        let (outros, linux) = visual
            .split_once("#[cfg(target_os = \"linux\")]")
            .expect("item Tela cheia específico do Linux");
        assert!(outros.contains("#[cfg(not(target_os = \"linux\"))]"));
        assert!(outros.contains("PredefinedMenuItem::fullscreen"));
        assert!(!linux.contains("PredefinedMenuItem::fullscreen"));
        assert!(linux.contains(".id(\"menu:fullscreen\")"));
        assert!(linux.contains(".accelerator(\"F11\")"));
    }

    #[test]
    fn atualizacao_pendente_guarda_o_ultimo_pedido_e_drena_uma_vez() {
        let fila: Mutex<Option<PedidoMenu>> = Mutex::new(None);
        assert!(tomar_atualizacao_pendente_em(&fila).is_none());
        guardar_atualizacao_pendente_em(
            &fila,
            PedidoMenu {
                mapa: serde_json::Map::new(),
                rotulos: HashMap::new(),
                conferir: false,
                capturar_disponivel: false,
                conferir_app: None,
            },
        );
        guardar_atualizacao_pendente_em(
            &fila,
            PedidoMenu {
                mapa: serde_json::Map::new(),
                rotulos: HashMap::new(),
                conferir: true,
                capturar_disponivel: true,
                conferir_app: Some("Xournal++".to_string()),
            },
        );
        let drenado = tomar_atualizacao_pendente_em(&fila).expect("pedido pendente");
        assert!(drenado.conferir);
        assert_eq!(drenado.conferir_app.as_deref(), Some("Xournal++"));
        assert!(tomar_atualizacao_pendente_em(&fila).is_none());
    }
}
