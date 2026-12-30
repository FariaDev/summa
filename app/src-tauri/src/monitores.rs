//! Reação em runtime aos eventos de monitor do SO (remoção de tela, troca de
//! escala/DPI e de área útil): porte fiel de `desk/window-display-host.cjs:45-66`
//! (janela principal), `desk/mini-mode-host.cjs:210-216` (modo mini) e
//! `desk/sidechat-window-host.cjs:220-234` (chat lateral solto) da 1.5.3. A
//! geometria pura mora em `geometria.rs`; aqui ficam a costura de evento (na
//! fiel os três hosts escutam os mesmos `display-removed` e
//! `display-metrics-changed`) e o adaptador para as janelas do Tauri.

use crate::geometria::{self, AreaUtil, Limites};
use crate::janela::{EstadoEncaixe, EstadoMini, ROTULO_LATERAL, ROTULO_PRINCIPAL};
use tauri::{AppHandle, Manager};

/// O que o reconciliador precisa do sistema (telas e janelas): o mesmo
/// contrato dos fakes de `desk/tests/window-display-host.test.mjs` e
/// `fake-main-window.mjs`, exercitado pelo teste de costura sem abrir janela.
pub trait SuperficieMonitor {
    /// Áreas úteis agora e a primária (o `getAllDisplays`/`getPrimaryDisplay`).
    fn areas(&self) -> (Vec<AreaUtil>, Option<AreaUtil>);
    /// A janela com este rótulo está viva (o `isDestroyed()` fiel).
    fn viva(&self, rotulo: &str) -> bool;
    /// O mini está ligado nesta janela (o `miniMode.isOn()` do `skip` fiel).
    fn mini_ligado(&self, rotulo: &str) -> bool;
    /// O tamanho do mini antes da mudança de telas; `None` = desconhecido.
    fn tamanho_do_mini(&self, rotulo: &str) -> Option<(f64, f64)>;
    /// Os limites da Mesa antes da mudança e o encaixe em vigor.
    fn encaixe(&self) -> (Option<Limites>, Option<(Limites, Limites)>);
    /// Guarda o que a pessoa tinha, para quando a tela maior voltar.
    fn lembrar_encaixe(&mut self, aplicado: Limites, guardado: Option<Limites>);
    /// Os limites lógicos atuais da janela (o `getBounds()`; `None` = ilegível).
    fn limites(&self, rotulo: &str) -> Option<Limites>;
    /// Aplica os limites (o `setBounds` fiel).
    fn aplicar(&mut self, rotulo: &str, limites: Limites);
    /// A linha do log fiel da janela principal resgatada
    /// (`window-display-host.cjs:53`).
    fn registrar_resgate_normal(&mut self, limites: Limites);
}

/// Reage a um evento de tela (`display-removed`/`display-metrics-changed`)
/// como os três hosts da 1.5.3. Devolve `true` quando alguma janela se mexeu.
pub fn reconciliar_evento<S: SuperficieMonitor + ?Sized>(superficie: &mut S) -> bool {
    let (areas, primaria) = superficie.areas();
    let mut mexeu = false;
    if superficie.viva(ROTULO_PRINCIPAL) {
        let mini = superficie.mini_ligado(ROTULO_PRINCIPAL);
        let atuais = superficie.limites(ROTULO_PRINCIPAL);
        let novos = if mini {
            geometria::resgatar_mini_com_tamanho(atuais, superficie.tamanho_do_mini(ROTULO_PRINCIPAL), &areas, primaria)
        } else {
            let (antes, ajuste) = superficie.encaixe();
            geometria::encaixar_mesa(atuais, antes, ajuste, &areas, primaria).map(|(alvo, guardado)| {
                superficie.lembrar_encaixe(alvo, guardado);
                alvo
            })
        };
        if let Some(limites) = novos {
            superficie.aplicar(ROTULO_PRINCIPAL, limites);
            if !mini {
                superficie.registrar_resgate_normal(limites);
            }
            mexeu = true;
        }
    }
    if superficie.viva(ROTULO_LATERAL) {
        let atuais = superficie.limites(ROTULO_LATERAL);
        if let Some(limites) = geometria::resgatar_lateral_runtime(atuais, &areas, primaria) {
            superficie.aplicar(ROTULO_LATERAL, limites);
            mexeu = true;
        }
    }
    mexeu
}

/// Um número como o template literal do JS imprime (`1500`, não `1500.0`).
fn numero_js(valor: f64) -> String {
    if valor.is_finite() && valor.fract() == 0.0 && valor.abs() < 9_007_199_254_740_992.0 {
        format!("{}", valor as i64)
    } else {
        format!("{valor}")
    }
}

/// A linha que o `keepWindowOnDisplays` fiel grava
/// (`window-display-host.cjs:53`: `janela fora da tela; voltou para a primária
/// (${placed.width}×${placed.height})`) — área `janela`, nível `info`.
pub(crate) fn mensagem_resgate_normal(limites: Limites) -> String {
    format!(
        "janela fora da tela; voltou para a primária ({}×{})",
        numero_js(limites.width),
        numero_js(limites.height)
    )
}

struct SuperficieTauri<'a> {
    app: &'a AppHandle,
    dir: String,
}

fn limites_de_moldura(janela: &tauri::WebviewWindow) -> Option<Limites> {
    let posicao = janela.outer_position().ok()?;
    let tamanho = janela.outer_size().ok()?;
    let escala = janela.scale_factor().unwrap_or(1.0);
    if !escala.is_finite() || escala <= 0.0 || tamanho.width == 0 || tamanho.height == 0 {
        return None;
    }
    Some(Limites {
        x: posicao.x as f64 / escala,
        y: posicao.y as f64 / escala,
        width: tamanho.width as f64 / escala,
        height: tamanho.height as f64 / escala,
    })
}

fn delta_da_moldura_lateral(janela: &tauri::WebviewWindow) -> u32 {
    let externa = janela.outer_size().map(|t| t.height).unwrap_or(0);
    let interna = janela.inner_size().map(|t| t.height).unwrap_or(0);
    externa.saturating_sub(interna)
}

fn escala_do_alvo(app: &AppHandle, janela: &tauri::WebviewWindow) -> f64 {
    let da_primaria = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|monitor| monitor.scale_factor())
        .filter(|escala| escala.is_finite() && *escala > 0.0);
    da_primaria.unwrap_or_else(|| {
        let da_janela = janela.scale_factor().unwrap_or(1.0);
        if da_janela.is_finite() && da_janela > 0.0 {
            da_janela
        } else {
            1.0
        }
    })
}

/// Aplica limites de moldura (o `setBounds` fiel) à janela: lógicos no macOS
/// (com a faixa opaca descontada do conteúdo), físicos pela escala do monitor
/// alvo nos outros SOs. A lateral com moldura nativa desconta a diferença
/// externa−interna da própria janela em todas as plataformas.
fn aplicar_limites_do_resgate(
    janela: &tauri::WebviewWindow,
    lateral: bool,
    limites: Limites,
    escala_do_alvo: f64,
) {
    let delta_fisico = if lateral {
        delta_da_moldura_lateral(janela)
    } else {
        crate::delta_da_moldura(janela)
    };
    match geometria::posicao_para_aplicar(std::env::consts::OS, limites.x, limites.y, escala_do_alvo) {
        geometria::PosicaoJanela::Logica(x, y) => {
            let escala_janela = janela.scale_factor().unwrap_or(1.0);
            let delta_logico = if escala_janela.is_finite() && escala_janela > 0.0 {
                delta_fisico as f64 / escala_janela
            } else {
                0.0
            };
            let altura = (limites.height - delta_logico).max(1.0);
            let _ = janela.set_size(tauri::LogicalSize::new(limites.width, altura));
            let _ = janela.set_position(tauri::LogicalPosition::new(x, y));
        }
        geometria::PosicaoJanela::Fisica(x, y) => {
            let largura = (limites.width * escala_do_alvo) as u32;
            let altura = ((limites.height * escala_do_alvo) as u32).saturating_sub(delta_fisico);
            let _ = janela.set_size(tauri::PhysicalSize::new(largura, altura));
            let _ = janela.set_position(tauri::PhysicalPosition::new(x, y));
        }
    }
}

impl SuperficieMonitor for SuperficieTauri<'_> {
    fn areas(&self) -> (Vec<AreaUtil>, Option<AreaUtil>) {
        crate::janela::areas_e_primaria(self.app)
    }

    fn viva(&self, rotulo: &str) -> bool {
        self.app.get_webview_window(rotulo).is_some()
    }

    fn mini_ligado(&self, rotulo: &str) -> bool {
        self.app
            .try_state::<std::sync::Arc<EstadoMini>>()
            .is_some_and(|estado| estado.ligado(rotulo))
    }

    fn tamanho_do_mini(&self, rotulo: &str) -> Option<(f64, f64)> {
        self.app.try_state::<std::sync::Arc<EstadoMini>>()?.tamanho_valendo(rotulo)
    }

    fn encaixe(&self) -> (Option<Limites>, Option<(Limites, Limites)>) {
        self.app
            .try_state::<EstadoEncaixe>()
            .map_or((None, None), |estado| (estado.antes(), estado.ajuste()))
    }

    fn lembrar_encaixe(&mut self, aplicado: Limites, guardado: Option<Limites>) {
        if let Some(estado) = self.app.try_state::<EstadoEncaixe>() {
            estado.lembrar(aplicado, guardado);
        }
    }

    fn limites(&self, rotulo: &str) -> Option<Limites> {
        let janela = self.app.get_webview_window(rotulo)?;
        if rotulo == ROTULO_LATERAL {
            limites_de_moldura(&janela)
        } else {
            crate::limites_logicos_da_janela(&janela.as_ref().window())
        }
    }

    fn aplicar(&mut self, rotulo: &str, limites: Limites) {
        let Some(janela) = self.app.get_webview_window(rotulo) else { return };
        let escala = escala_do_alvo(self.app, &janela);
        aplicar_limites_do_resgate(&janela, rotulo == ROTULO_LATERAL, limites, escala);
        /* O throttle pode ter gravado o tamanho errado que o SO aplicou. */
        if let Some(estado) = self.app.try_state::<std::sync::Arc<EstadoMini>>() {
            if estado.ligado(rotulo) {
                let _ = estado.lembrar_bounds(&janela, &self.dir);
            }
        }
    }

    fn registrar_resgate_normal(&mut self, limites: Limites) {
        let linha = mensagem_resgate_normal(limites);
        crate::desklog::anexar_entrada(&self.dir, "janela", "info", &linha);
    }
}

/// Reconciliador do porte, chamado pela costura de evento de cada SO.
pub(crate) fn reconciliar_no_evento(app: &AppHandle) {
    let mut superficie = SuperficieTauri { app, dir: crate::dir_casca() };
    let _ = reconciliar_evento(&mut superficie);
}

/// Agenda a reconciliação na thread principal (`run_on_main_thread` executa na
/// hora quando já está nela, como nos avisos de tela do SO).
fn agendar_reconciliacao(app: &AppHandle) {
    let app_evento = app.clone();
    let _ = app.run_on_main_thread(move || reconciliar_no_evento(&app_evento));
    /* O macOS pode mexer na janela depois do aviso: confere outra vez quando
       as telas assentam. */
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(700));
        let app_depois = app.clone();
        let _ = app.run_on_main_thread(move || reconciliar_no_evento(&app_depois));
    });
}

/// Liga a escuta de eventos de tela do SO (equivalente aos eventos `screen`
/// do Electron: `display-removed` e `display-metrics-changed`).
pub(crate) fn instalar(app: AppHandle) {
    #[cfg(target_os = "macos")]
    instalar_macos(app);
    #[cfg(target_os = "windows")]
    instalar_windows(app);
    #[cfg(target_os = "linux")]
    instalar_linux(app);
    #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
    let _ = app;
}

/// macOS: `NSApplicationDidChangeScreenParametersNotification` (AppKit) é a
/// notificação de mudança de telas — cobre desconexão, resolução, arranjo e
/// escala (o `display-removed`/`display-metrics-changed` do Electron). Usa só
/// crates já no Cargo.toml (`objc2-app-kit`, `objc2-foundation`, `block2`),
/// como o observador de ciclo de estudo em `lib.rs`.
#[cfg(target_os = "macos")]
fn instalar_macos(app: AppHandle) {
    use block2::RcBlock;
    use objc2_app_kit::NSApplicationDidChangeScreenParametersNotification;
    use objc2_foundation::{NSNotification, NSNotificationCenter};
    use std::ptr::NonNull;

    let centro = NSNotificationCenter::defaultCenter();
    let bloco = RcBlock::new(move |_notificacao: NonNull<NSNotification>| {
        agendar_reconciliacao(&app);
    });
    let observador = unsafe {
        centro.addObserverForName_object_queue_usingBlock(
            Some(NSApplicationDidChangeScreenParametersNotification),
            None,
            None,
            &bloco,
        )
    };
    /* O centro mantém o observador vivo enquanto o app roda; descartar o
       token o removeria (mesma costura do ciclo de estudo). A janela
       principal destruída encerra o processo (`casca_fechar_janela`/
       `RunEvent::Exit`), então o observador vive o mesmo tempo da janela. */
    std::mem::forget(observador);
}

/// Windows: `WM_DISPLAYCHANGE` (mudança de resolução/arranjo/DPI, enviado a
/// todas as janelas de topo) e `WM_SETTINGCHANGE` com `SPI_SETWORKAREA`
/// (área útil, ex.: barra de tarefas) na janela principal, via subclasse da
/// WndProc que devolve todas as mensagens à WndProc anterior e a restaura em
/// `WM_NCDESTROY` ao destruir a janela. Sem handler global nem crate nova: as
/// mensagens chegam na thread do evento do Tauri.
#[cfg(target_os = "windows")]
fn instalar_windows(app: AppHandle) {
    use std::sync::atomic::{AtomicIsize, AtomicPtr, Ordering};
    use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{
        CallWindowProcW, SetWindowLongPtrW, GWLP_WNDPROC, SPI_SETWORKAREA, WM_DISPLAYCHANGE,
        WM_NCDESTROY, WM_SETTINGCHANGE,
    };

    type Procedimento = unsafe extern "system" fn(HWND, u32, WPARAM, LPARAM) -> LRESULT;

    static ANTERIOR: AtomicIsize = AtomicIsize::new(0);
    /* Contexto e procedimento ficam vivos enquanto a janela existe, como no
       callback de energia em `lib.rs`; a subclasse é removida em
       `WM_NCDESTROY`, que solta o `AppHandle` encaixotado. */
    static APP: AtomicPtr<AppHandle> = AtomicPtr::new(std::ptr::null_mut());

    unsafe extern "system" fn ao_evento_de_tela(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        if msg == WM_NCDESTROY {
            let anterior = ANTERIOR.swap(0, Ordering::SeqCst);
            let ponteiro = APP.swap(std::ptr::null_mut(), Ordering::SeqCst);
            if !ponteiro.is_null() {
                drop(unsafe { Box::from_raw(ponteiro) });
            }
            if anterior == 0 {
                return LRESULT(0);
            }
            unsafe {
                let _ = SetWindowLongPtrW(hwnd, GWLP_WNDPROC, anterior);
                let procedimento: Procedimento = std::mem::transmute(anterior);
                return CallWindowProcW(Some(procedimento), hwnd, msg, wparam, lparam);
            }
        }
        if msg == WM_DISPLAYCHANGE
            || (msg == WM_SETTINGCHANGE && wparam.0 == SPI_SETWORKAREA.0 as usize)
        {
            let ponteiro = APP.load(Ordering::SeqCst);
            if !ponteiro.is_null() {
                agendar_reconciliacao(unsafe { &*ponteiro });
            }
        }
        let anterior = ANTERIOR.load(Ordering::SeqCst);
        if anterior == 0 {
            return LRESULT(0);
        }
        let procedimento: Procedimento = unsafe { std::mem::transmute(anterior) };
        unsafe { CallWindowProcW(Some(procedimento), hwnd, msg, wparam, lparam) }
    }

    if !APP.load(Ordering::SeqCst).is_null() {
        return;
    }
    let Some(janela) = app.get_webview_window(ROTULO_PRINCIPAL) else { return };
    let Ok(hwnd) = janela.hwnd() else { return };
    let procedimento: Procedimento = ao_evento_de_tela;
    let anterior = unsafe {
        SetWindowLongPtrW(hwnd, GWLP_WNDPROC, procedimento as *const () as isize)
    };
    if anterior == 0 {
        diag!("[casca-monitor] SetWindowLongPtrW falhou; sem eventos de tela no Windows");
        return;
    }
    ANTERIOR.store(anterior, Ordering::SeqCst);
    APP.store(Box::into_raw(Box::new(app)), Ordering::SeqCst);
}

/// Linux: sinais do GDK (`GdkDisplay::monitor-added`/`monitor-removed` desde a
/// 3.22 e `GdkScreen::monitors-changed`) — o equivalente GTK dos eventos
/// `display-removed`/`display-metrics-changed` do Electron. O crate `gtk` já é
/// dependência do SO e reexporta `gdk`; os handlers rodam no laço principal e
/// ficam ligados ao `GdkDisplay` padrão até o processo encerrar (a janela
/// principal destruída encerra o app; `casca_fechar_janela`/`RunEvent::Exit`),
/// vivendo o mesmo tempo da janela.
#[cfg(target_os = "linux")]
fn instalar_linux(app: AppHandle) {
    use gtk::gdk;

    let Some(display) = gdk::Display::default() else { return };
    let app_adicionado = app.clone();
    display.connect_monitor_added(move |_, _| agendar_reconciliacao(&app_adicionado));
    let app_removido = app.clone();
    display.connect_monitor_removed(move |_, _| agendar_reconciliacao(&app_removido));
    let app_metricas = app;
    let screen = display.default_screen();
    screen.connect_monitors_changed(move |_| agendar_reconciliacao(&app_metricas));
}

#[cfg(test)]
mod testes {
    use super::*;
    use std::collections::{HashMap, HashSet};

    fn lim(x: f64, y: f64, w: f64, h: f64) -> Limites {
        Limites { x, y, width: w, height: h }
    }

    fn area(x: f64, y: f64, w: f64, h: f64) -> AreaUtil {
        AreaUtil { x, y, width: w, height: h }
    }

    struct SuperficieFake {
        areas: Vec<AreaUtil>,
        primaria: Option<AreaUtil>,
        janelas: HashMap<String, Option<Limites>>,
        mini: HashSet<String>,
        tamanho: Option<(f64, f64)>,
        antes: Option<Limites>,
        ajuste: Option<(Limites, Limites)>,
        aplicadas: Vec<(String, Limites)>,
        resgates_normais: Vec<Limites>,
    }

    impl SuperficieFake {
        fn nova(areas: Vec<AreaUtil>, primaria: Option<AreaUtil>) -> Self {
            Self {
                areas,
                primaria,
                janelas: HashMap::new(),
                mini: HashSet::new(),
                tamanho: None,
                antes: None,
                ajuste: None,
                aplicadas: Vec::new(),
                resgates_normais: Vec::new(),
            }
        }
        fn com(mut self, rotulo: &str, limites: Option<Limites>) -> Self {
            self.janelas.insert(rotulo.to_string(), limites);
            self
        }
        fn com_mini(mut self, rotulo: &str) -> Self {
            self.mini.insert(rotulo.to_string());
            self
        }
        fn mudar_displays(&mut self, areas: Vec<AreaUtil>, primaria: Option<AreaUtil>) {
            self.areas = areas;
            self.primaria = primaria;
        }
    }

    impl SuperficieMonitor for SuperficieFake {
        fn areas(&self) -> (Vec<AreaUtil>, Option<AreaUtil>) {
            (self.areas.clone(), self.primaria)
        }
        fn viva(&self, rotulo: &str) -> bool {
            self.janelas.contains_key(rotulo)
        }
        fn mini_ligado(&self, rotulo: &str) -> bool {
            self.mini.contains(rotulo)
        }
        fn tamanho_do_mini(&self, _rotulo: &str) -> Option<(f64, f64)> {
            self.tamanho
        }
        fn encaixe(&self) -> (Option<Limites>, Option<(Limites, Limites)>) {
            (self.antes, self.ajuste)
        }
        fn lembrar_encaixe(&mut self, aplicado: Limites, guardado: Option<Limites>) {
            self.ajuste = guardado.map(|g| (aplicado, g));
        }
        fn limites(&self, rotulo: &str) -> Option<Limites> {
            self.janelas.get(rotulo).copied().flatten()
        }
        fn aplicar(&mut self, rotulo: &str, limites: Limites) {
            self.janelas.insert(rotulo.to_string(), Some(limites));
            self.aplicadas.push((rotulo.to_string(), limites));
        }
        fn registrar_resgate_normal(&mut self, limites: Limites) {
            self.resgates_normais.push(limites);
        }
    }

    #[test]
    fn remocao_do_monitor_resgata_principal_e_lateral_para_a_primaria() {
        let interna = area(0.0, 0.0, 2560.0, 1664.0);
        let externa = area(-1920.0, -292.0, 1920.0, 1080.0);
        let mut sup = SuperficieFake::nova(vec![interna, externa], Some(interna))
            .com(ROTULO_PRINCIPAL, Some(lim(-1900.0, -272.0, 1500.0, 900.0)))
            .com(ROTULO_LATERAL, Some(lim(-1900.0, 100.0, 400.0, 800.0)));
        // Com o externo ainda ligado, display-metrics-changed não mexe em ninguém.
        assert!(!reconciliar_evento(&mut sup));
        assert!(sup.aplicadas.is_empty());
        assert!(sup.resgates_normais.is_empty());
        // display-removed: o externo sumiu; principal e lateral voltam à primária.
        sup.mudar_displays(vec![interna], Some(interna));
        assert!(reconciliar_evento(&mut sup));
        assert_eq!(
            sup.aplicadas,
            vec![
                (ROTULO_PRINCIPAL.to_string(), lim(20.0, 20.0, 1500.0, 900.0)),
                (ROTULO_LATERAL.to_string(), lim(-280.0, 100.0, 400.0, 800.0)),
            ]
        );
        assert_eq!(sup.resgates_normais, vec![lim(20.0, 20.0, 1500.0, 900.0)]);
    }

    #[test]
    fn mudanca_de_escala_e_metricas_recolhe_pela_area_nova() {
        let interna = area(0.0, 0.0, 2560.0, 1664.0);
        let mut sup = SuperficieFake::nova(vec![interna], Some(interna))
            .com(ROTULO_PRINCIPAL, Some(lim(1500.0, 0.0, 1000.0, 900.0)))
            .com(ROTULO_LATERAL, Some(lim(1500.0, 50.0, 400.0, 800.0)));
        assert!(!reconciliar_evento(&mut sup));
        // display-metrics-changed (escala/DPI 150%): a área útil lógica vira 1600×900.
        let nova = area(0.0, 0.0, 1600.0, 900.0);
        sup.mudar_displays(vec![nova], Some(nova));
        assert!(reconciliar_evento(&mut sup));
        assert_eq!(
            sup.aplicadas,
            vec![
                (ROTULO_PRINCIPAL.to_string(), lim(20.0, 20.0, 1000.0, 860.0)),
                (ROTULO_LATERAL.to_string(), lim(1480.0, 50.0, 400.0, 800.0)),
            ]
        );
        assert_eq!(sup.resgates_normais, vec![lim(20.0, 20.0, 1000.0, 860.0)]);
    }

    #[test]
    fn evento_normal_nao_mexe_quando_ja_esta_visivel() {
        let interna = area(0.0, 25.0, 1920.0, 1055.0);
        let mut sup = SuperficieFake::nova(vec![interna], Some(interna))
            .com(ROTULO_PRINCIPAL, Some(lim(120.0, 80.0, 1600.0, 1020.0)))
            .com(ROTULO_LATERAL, Some(lim(120.0, 80.0, 400.0, 800.0)));
        assert!(!reconciliar_evento(&mut sup));
        assert!(sup.aplicadas.is_empty());
        assert!(sup.resgates_normais.is_empty());
    }

    #[test]
    fn mini_ligado_resgata_o_mini_para_o_canto_e_nao_a_mesa() {
        let primaria = area(0.0, 0.0, 1920.0, 1040.0);
        let mut sup = SuperficieFake::nova(vec![primaria], Some(primaria))
            .com_mini(ROTULO_PRINCIPAL)
            .com(ROTULO_PRINCIPAL, Some(lim(9000.0, 9000.0, 360.0, 480.0)));
        assert!(reconciliar_evento(&mut sup));
        assert_eq!(
            sup.aplicadas,
            vec![(ROTULO_PRINCIPAL.to_string(), lim(1544.0, 544.0, 360.0, 480.0))]
        );
        assert!(sup.resgates_normais.is_empty(), "o resgate da Mesa não roda com o mini ligado");
    }

    #[test]
    fn mesa_maior_que_a_tela_que_sobrou_cabe_nela_e_volta_com_a_tela_grande() {
        let interna = area(0.0, 25.0, 1280.0, 775.0);
        let tv = area(1280.0, 0.0, 1920.0, 1080.0);
        let na_tv = lim(1400.0, 60.0, 1440.0, 900.0);
        let mut sup = SuperficieFake::nova(vec![interna], Some(interna))
            /* O macOS já empurrou a janela para a tela que ficou. */
            .com(ROTULO_PRINCIPAL, Some(lim(-160.0, 29.0, 1440.0, 900.0)));
        sup.antes = Some(na_tv);
        assert!(reconciliar_evento(&mut sup));
        let encaixada = lim(20.0, 45.0, 1240.0, 735.0);
        assert_eq!(sup.limites(ROTULO_PRINCIPAL), Some(encaixada));
        assert_eq!(sup.ajuste, Some((encaixada, na_tv)));
        sup.antes = Some(encaixada);
        assert!(!reconciliar_evento(&mut sup), "a segunda conferência não mexe");
        sup.mudar_displays(vec![interna, tv], Some(interna));
        assert!(reconciliar_evento(&mut sup));
        assert_eq!(sup.limites(ROTULO_PRINCIPAL), Some(na_tv));
        assert_eq!(sup.ajuste, None);
    }

    #[test]
    fn mesa_que_a_pessoa_redimensionou_depois_do_encaixe_nao_salta() {
        let interna = area(0.0, 25.0, 1280.0, 775.0);
        let tv = area(1280.0, 0.0, 1920.0, 1080.0);
        let dela = lim(100.0, 60.0, 900.0, 700.0);
        let mut sup = SuperficieFake::nova(vec![interna, tv], Some(interna)).com(ROTULO_PRINCIPAL, Some(dela));
        sup.antes = Some(dela);
        sup.ajuste = Some((lim(20.0, 45.0, 1240.0, 735.0), lim(1400.0, 60.0, 1440.0, 900.0)));
        assert!(!reconciliar_evento(&mut sup));
    }

    #[test]
    fn mini_que_o_sistema_devolveu_grande_volta_ao_tamanho_de_antes() {
        let primaria = area(0.0, 0.0, 1470.0, 890.0);
        let mut sup = SuperficieFake::nova(vec![primaria], Some(primaria))
            .com_mini(ROTULO_PRINCIPAL)
            .com(ROTULO_PRINCIPAL, Some(lim(60.0, 60.0, 1100.0, 700.0)));
        sup.tamanho = Some((400.0, 500.0));
        assert!(reconciliar_evento(&mut sup));
        assert_eq!(sup.aplicadas, vec![(ROTULO_PRINCIPAL.to_string(), lim(1054.0, 374.0, 400.0, 500.0))]);
        /* A segunda conferência não mexe no que já está certo. */
        assert!(!reconciliar_evento(&mut sup));
    }

    #[test]
    fn mini_ja_no_canto_e_lateral_ausente_nao_geram_acao() {
        let primaria = area(0.0, 0.0, 1920.0, 1040.0);
        let mut sup = SuperficieFake::nova(vec![primaria], Some(primaria))
            .com_mini(ROTULO_PRINCIPAL)
            .com(ROTULO_PRINCIPAL, Some(lim(1544.0, 544.0, 360.0, 480.0)));
        assert!(!reconciliar_evento(&mut sup));
        assert!(sup.aplicadas.is_empty());
    }

    #[test]
    fn linha_do_resgate_normal_e_a_do_host_fiel() {
        assert_eq!(
            mensagem_resgate_normal(lim(20.0, 20.0, 1500.0, 900.0)),
            "janela fora da tela; voltou para a primária (1500×900)"
        );
        assert_eq!(
            mensagem_resgate_normal(lim(20.0, 20.0, 1000.0, 860.0)),
            "janela fora da tela; voltou para a primária (1000×860)"
        );
    }

    #[test]
    fn eventos_de_monitor_ligados_nas_tres_plataformas() {
        let fonte = include_str!("monitores.rs");
        for marca in [
            "NSApplicationDidChangeScreenParametersNotification",
            "WM_DISPLAYCHANGE",
            "SPI_SETWORKAREA",
            "WM_NCDESTROY",
            "SetWindowLongPtrW(hwnd, GWLP_WNDPROC, anterior)",
            "CallWindowProcW(Some(procedimento), hwnd, msg, wparam, lparam)",
            "connect_monitor_added",
            "connect_monitor_removed",
            "connect_monitors_changed",
            "monitores::instalar(",
        ] {
            let onde = if marca == "monitores::instalar(" { include_str!("lib.rs") } else { fonte };
            assert!(onde.contains(marca), "falta a costura {marca}");
        }
    }
}
