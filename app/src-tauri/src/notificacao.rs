//! Notificação do SO (B.9), porte do `desk-notify-host.cjs` fiel: título
//! "Summa", corpo de até 200 caracteres numa linha, silenciosa, e só com a
//! janela fora de foco. No macOS sai pelo `UNUserNotificationCenter` (a
//! crate `objc2-user-notifications`, já no grafo via wry) e o clique nela
//! foca a janela (delegate `didReceive`, B.10 — o `on('click')` fiel).
//! No Linux sai direto pelo `notify-rust` (`notificacao_linux.rs`, fatia
//! notificacao-linux-appname) com `appname("Summa")`; no Windows também sai
//! pelo `notify-rust` (toast), com o AUMID do atalho do Iniciar, e o clique no
//! corpo foca a janela — o mesmo `click` fiel (`desk-notify-host.cjs:45`). No
//! Linux o mesmo `default` é acompanhado pelo `notify-rust`.

#[cfg(target_os = "linux")]
use gtk::prelude::GtkWindowExt;
use tauri::Manager;

/// O corpo como o host fiel o aceita: uma linha, até 200 caracteres, não
/// vazio. Erro diz o recebido e o esperado.
pub fn corpo_valido(bruto: &str) -> Result<String, String> {
    let corpo: String = bruto.split_whitespace().collect::<Vec<_>>().join(" ");
    let cortado: String = corpo.chars().take(200).collect();
    if cortado.is_empty() {
        return Err(format!(
            "notify: recebido corpo {bruto:?}; esperado string não vazia (1..200 caracteres numa linha)."
        ));
    }
    Ok(cortado)
}

/// Título do aviso: uma linha de até 80 caracteres; sem um, o nome do app.
pub fn titulo_valido(bruto: Option<&str>) -> String {
    let titulo: String = bruto.unwrap_or_default().split_whitespace().collect::<Vec<_>>().join(" ");
    if titulo.is_empty() {
        return "Summa".to_string();
    }
    titulo.chars().take(80).collect()
}

/// Para onde o clique leva: a janela que avisou e a conversa que ela abre.
#[derive(Clone, Debug, PartialEq)]
pub struct Destino {
    pub janela: String,
    pub conversa: Option<serde_json::Value>,
}

impl Default for Destino {
    fn default() -> Self {
        Self { janela: "principal".to_string(), conversa: None }
    }
}

/// Mostra a notificação quando a Summa está fora de foco (a regra fiel).
/// Devolve `true` quando foi entregue ao centro de notificações. A costura
/// `SUMMA_NATIVO_NOTIFICAR_FORCAR=1` ignora o foco (só nas provas).
pub fn mostrar(app: &tauri::AppHandle, bruto: &str, titulo: Option<&str>, destino: Destino) -> Result<bool, String> {
    let corpo = corpo_valido(bruto)?;
    let janela = app
        .get_webview_window("principal")
        .ok_or_else(|| "notify: nenhuma janela principal; esperado a janela aberta.".to_string())?;
    let forcar = crate::prova_envs::notificar_forcar();
    /* A conversa à parte solta também é a Summa: olhando para ela, sem aviso. */
    let solta_em_foco = || app.get_webview_window(crate::janela::ROTULO_LATERAL).is_some_and(|solta| janela_em_foco(&solta));
    if !forcar && (janela_em_foco(&janela) || solta_em_foco()) {
        diag!("[casca-notify] suprimida: janela em foco");
        return Ok(false);
    }
    entregar(app, &titulo_valido(titulo), &corpo, destino)
}

/// No Windows o Tao exige foco na janela principal, que pode estar em
/// primeiro plano mesmo com o foco no WebView2.
#[cfg(target_os = "windows")]
fn janela_em_foco(janela: &tauri::WebviewWindow) -> bool {
    janela.hwnd().is_ok_and(em_primeiro_plano)
}

#[cfg(target_os = "windows")]
fn em_primeiro_plano(hwnd: windows::Win32::Foundation::HWND) -> bool {
    hwnd == unsafe { windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow() }
}

#[cfg(not(target_os = "windows"))]
fn janela_em_foco(janela: &tauri::WebviewWindow) -> bool {
    janela.is_focused().unwrap_or(false)
}

#[cfg(target_os = "macos")]
fn entregar(_app: &tauri::AppHandle, titulo: &str, corpo: &str, destino: Destino) -> Result<bool, String> {
    use objc2_foundation::NSString;
    use objc2_user_notifications::{
        UNAuthorizationOptions, UNMutableNotificationContent, UNNotificationRequest, UNTimeIntervalNotificationTrigger,
        UNUserNotificationCenter,
    };

    let centro = UNUserNotificationCenter::currentNotificationCenter();
    let conclusao = block2::RcBlock::new(
        |concedida: objc2::runtime::Bool, erro: *mut objc2_foundation::NSError| {
            if !concedida.as_bool() || !erro.is_null() {
                diag!("[casca-notify] autorização não concedida pelo sistema");
            }
        },
    );
    centro.requestAuthorizationWithOptions_completionHandler(UNAuthorizationOptions::Alert, &conclusao);

    let conteudo = UNMutableNotificationContent::new();
    conteudo.setTitle(&NSString::from_str(titulo));
    conteudo.setBody(&NSString::from_str(corpo));
    // Silenciosa, como o `silent: true` fiel: sem som atribuído.

    let disparador = UNTimeIntervalNotificationTrigger::triggerWithTimeInterval_repeats(0.5, false);
    /* O identificador é um só: o aviso novo toma o lugar do anterior, e o destino também. */
    *DESTINO_MAC.lock().unwrap_or_else(std::sync::PoisonError::into_inner) = Some(destino);
    let pedido = UNNotificationRequest::requestWithIdentifier_content_trigger(
        &NSString::from_str("summa-notify"),
        &conteudo,
        Some(&disparador),
    );
    let conclusao_add =
        block2::RcBlock::new(|erro: *mut objc2_foundation::NSError| {
            if erro.is_null() {
                diag!("[casca-notify] entregue ao centro de notificações");
            } else {
                diag!("[casca-notify] entrega recusada pelo sistema");
            }
        });
    centro.addNotificationRequest_withCompletionHandler(&pedido, Some(&conclusao_add));
    Ok(true)
}

/// Linux: entrega direta pelo `notify-rust` com `appname("Summa")`
/// (fatia notificacao-linux-appname; a fiel em `desk/main.cjs:72`).
#[cfg(target_os = "linux")]
fn entregar(_app: &tauri::AppHandle, titulo: &str, corpo: &str, destino: Destino) -> Result<bool, String> {
    crate::notificacao_linux::entregar_notificacao(
        &crate::notificacao_linux::ViaNotifyRust { destino },
        titulo,
        corpo,
    )
}

/// O AUMID com que este exe aparece para o Windows: o do atalho do Iniciar. O
/// `tauri-plugin-notification` manda o toast com o `identifier` do app, que
/// nenhum atalho tem, e o Windows só mostra toast de AUMID registrado. O exe
/// de desenvolvimento não tem atalho e fica sem AUMID (o toast sai em nome do
/// PowerShell).
#[cfg_attr(not(windows), allow(dead_code))]
fn aumid_do_exe(exe: &std::path::Path) -> Option<&'static str> {
    (!exe_em_desenvolvimento(exe)).then_some(AUMID_FIEL)
}

/// Declara o AUMID do processo antes da primeira janela, como o
/// `app.setAppUserModelId` da 1.5.3 (`main.cjs:172`): sem ele a barra de
/// tarefas separa a janela do atalho fixado.
#[cfg(windows)]
pub(crate) fn declarar_aumid_do_processo() {
    use windows::Win32::UI::Shell::SetCurrentProcessExplicitAppUserModelID;
    let Some(aumid) = std::env::current_exe().ok().as_deref().and_then(aumid_do_exe) else { return };
    let aumid = wide_de(aumid);
    if let Err(erro) = unsafe { SetCurrentProcessExplicitAppUserModelID(windows::core::PCWSTR(aumid.as_ptr())) } {
        diag!("[casca-notify] AUMID do processo recusado: {erro}");
    }
}

/// Windows: toast mudo pelo `notify-rust`, numa thread que espera o clique. A
/// recusa do sistema só vai para o diagnóstico, como o `catch` da 1.5.3
/// (`desk-notify-host.cjs:48`).
#[cfg(windows)]
fn entregar(_app: &tauri::AppHandle, titulo: &str, corpo: &str, destino: Destino) -> Result<bool, String> {
    let mut aviso = notify_rust::Notification::new();
    aviso.summary(titulo).body(corpo);
    if let Some(aumid) = std::env::current_exe().ok().as_deref().and_then(aumid_do_exe) {
        aviso.app_id(aumid);
    }
    std::thread::Builder::new()
        .name("summa-notify".into())
        .spawn(move || match aviso.show() {
            Ok(entregue) => {
                diag!("[casca-notify] entregue ao centro de notificações");
                let _ = entregue.wait_for_response(|resposta: &notify_rust::NotificationResponse| {
                    if matches!(resposta, notify_rust::NotificationResponse::Default) {
                        abrir_destino(&destino);
                    }
                });
            }
            Err(erro) => diag!("[casca-notify] entrega recusada pelo sistema: {erro}"),
        })
        .map(|_| true)
        .map_err(|erro| format!("notify: a thread do aviso não abriu: {erro}"))
}

/// AppUserModelID da fiel 1.5.3 (`WINDOWS_APP_ID` em
/// `windows-shortcut.cjs:9`), o mesmo do processo (`main.cjs:73`, chamada
/// na abertura em `main.cjs:172`): é a identidade que o Iniciar, a barra
/// de tarefas e as notificações associam à Summa.
pub const AUMID_FIEL: &str = "br.com.fariadev.mesa-de-estudos";

/// Campos do atalho do Iniciar tal como a fiel os compara
/// (`SHORTCUT_KEYS` em `windows-shortcut.cjs:12`, sem `args`: o porte
/// empacotado não tem caminho de app separado do exe).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DetalhesAtalho {
    pub alvo: std::path::PathBuf,
    pub pasta_trabalho: std::path::PathBuf,
    pub icone: std::path::PathBuf,
    pub indice_icone: i32,
    pub aumid: String,
    pub descricao: String,
}

/// `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Summa.lnk`, o
/// `shortcutFile` fiel (`windows-shortcut.cjs:35`).
pub fn caminho_atalho_iniciar(appdata: &std::path::Path) -> std::path::PathBuf {
    appdata
        .join("Microsoft")
        .join("Windows")
        .join("Start Menu")
        .join("Programs")
        .join("Summa.lnk")
}

/// O atalho que abre este exe instalado: alvo e ícone do próprio exe,
/// pasta de trabalho a do exe, AUMID da fiel, descrição "Summa"
/// (o `shortcutDetails` fiel com `defaultApp=false`).
pub fn detalhes_esperados(exe: &std::path::Path) -> DetalhesAtalho {
    DetalhesAtalho {
        alvo: exe.to_path_buf(),
        pasta_trabalho: exe.parent().map(std::path::Path::to_path_buf).unwrap_or_default(),
        icone: exe.to_path_buf(),
        indice_icone: 0,
        aumid: AUMID_FIEL.to_string(),
        descricao: "Summa".to_string(),
    }
}

/// O atalho fiel só é reescrito quando algum campo muda
/// (`sameShortcut` em `windows-shortcut.cjs:40`).
pub fn mesmo_atalho(atual: &DetalhesAtalho, esperado: &DetalhesAtalho) -> bool {
    atual == esperado
}

/// Exe de desenvolvimento (`target/debug` ou `target/release`): o
/// atalho do Iniciar só faz sentido instalado — em dev ele poluiria o
/// Iniciar com o binário de teste.
pub fn exe_em_desenvolvimento(exe: &std::path::Path) -> bool {
    let Some(pasta) = exe.parent() else { return false };
    let Some(nome) = pasta.file_name().and_then(|n| n.to_str()) else { return false };
    (nome == "debug" || nome == "release")
        && pasta.parent().and_then(|p| p.file_name()).and_then(|n| n.to_str()) == Some("target")
}

/// Garante o atalho do Iniciar do usuário com o AUMID da fiel na
/// abertura — equivalente ao `ensureStartMenuShortcut` fiel
/// (`windows-shortcut.cjs:59`, chamado em `main.cjs:172`): relê o
/// atalho, reescreve só se algum campo divergir, e qualquer falha
/// vira log sem derrubar a abertura. No-op fora do Windows.
/// Decisão C do Duet (2026-12-15): a fiel só publica instalador NSIS
/// por usuário, então só o atalho do usuário é garantido — atalhos
/// comuns (%ProgramData%) nunca são tocados (atualizá-los crashou o
/// app com 0xC0000005 na run 49690424096 do CI Windows).
pub fn garantir_atalho_iniciar() {
    #[cfg(not(target_os = "windows"))]
    {
        // Sem atalho de Iniciar fora do Windows.
    }
    #[cfg(target_os = "windows")]
    garantir_atalho_iniciar_windows();
}

#[cfg(target_os = "windows")]
fn garantir_atalho_iniciar_windows() {
    let Ok(exe) = std::env::current_exe() else {
        diag!("[casca-notify] atalho Iniciar: exe atual indisponível; pulando");
        return;
    };
    if exe_em_desenvolvimento(&exe) {
        diag!("[casca-notify] atalho Iniciar: exe de desenvolvimento; pulando");
        return;
    }
    let Some(appdata) = std::env::var_os("APPDATA").filter(|v| !v.is_empty()) else {
        diag!("[casca-notify] atalho Iniciar: APPDATA ausente (esperado o caminho de %APPDATA%); pulando");
        return;
    };
    let esperado = detalhes_esperados(&exe);
    let caminho_usuario = caminho_atalho_iniciar(std::path::Path::new(&appdata));
    garantir_um_atalho(&caminho_usuario, &esperado);
}

#[cfg(target_os = "windows")]
fn garantir_um_atalho(caminho: &std::path::Path, esperado: &DetalhesAtalho) {
    if let Some(pai) = caminho.parent() {
        if let Err(erro) = std::fs::create_dir_all(pai) {
            diag!("[casca-notify] atalho Iniciar: pasta {} não criada: {erro}", pai.display());
            return;
        }
    }
    if let Some(atual) = ler_detalhes_atalho(caminho) {
        if mesmo_atalho(&atual, esperado) {
            diag!("[casca-notify] atalho Iniciar já confere: {}", caminho.display());
            return;
        }
    }
    match gravar_atalho(caminho, esperado) {
        Ok(()) => diag!("[casca-notify] atalho Iniciar garantido: {} AUMID={AUMID_FIEL}", caminho.display()),
        Err(erro) => diag!("[casca-notify] atalho Iniciar não atualizado: {}: {erro}", caminho.display()),
    }
}

#[cfg(target_os = "windows")]
fn texto_de_buffer(buffer: &[u16]) -> String {
    unsafe { windows::core::PWSTR(buffer.as_ptr() as *mut u16).to_string() }.unwrap_or_default()
}

#[cfg(target_os = "windows")]
fn wide_de(texto: &str) -> Vec<u16> {
    let mut wide: Vec<u16> = texto.encode_utf16().collect();
    wide.push(0);
    wide
}

/// `System.AppUserModel.ID` montada à mão (a constante pronta vive em
/// `Win32::Storage::EnhancedStorage`, fora das features do porte).
#[cfg(target_os = "windows")]
fn chave_aumid() -> windows::Win32::Foundation::PROPERTYKEY {
    windows::Win32::Foundation::PROPERTYKEY {
        fmtid: windows::core::GUID::from_u128(0x9f4c2855_9f79_4b39_a8d0_e1d42de1d5f3),
        pid: 5,
    }
}

#[cfg(target_os = "windows")]
fn ler_detalhes_atalho(caminho: &std::path::Path) -> Option<DetalhesAtalho> {
    use windows::core::Interface;
    use windows::Win32::System::Com::{CLSCTX_INPROC_SERVER, IPersistFile, STGM_READWRITE};
    use windows::Win32::UI::Shell::{IShellLinkW, ShellLink};
    let caminho_wide = wide_de(&caminho.to_string_lossy());
    let link: IShellLinkW = unsafe {
        windows::Win32::System::Com::CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)
    }
    .ok()?;
    let arquivo: IPersistFile = link.cast().ok()?;
    unsafe { arquivo.Load(windows::core::PCWSTR(caminho_wide.as_ptr()), STGM_READWRITE) }.ok()?;
    let mut buffer_alvo = vec![0u16; 1024];
    unsafe { link.GetPath(&mut buffer_alvo, std::ptr::null_mut(), 0) }.ok()?;
    let mut buffer_pasta = vec![0u16; 1024];
    unsafe { link.GetWorkingDirectory(&mut buffer_pasta) }.ok()?;
    let mut buffer_icone = vec![0u16; 1024];
    let mut indice_icone: i32 = 0;
    unsafe { link.GetIconLocation(&mut buffer_icone, &mut indice_icone) }.ok()?;
    let mut buffer_descricao = vec![0u16; 512];
    unsafe { link.GetDescription(&mut buffer_descricao) }.ok()?;
    let loja: windows::Win32::UI::Shell::PropertiesSystem::IPropertyStore = link.cast().ok()?;
    let chave = chave_aumid();
    let mut valor = unsafe { loja.GetValue(&chave) }.ok()?;
    let aumid = unsafe {
        let interno = &valor.Anonymous.Anonymous;
        if interno.vt == windows::Win32::System::Variant::VT_LPWSTR {
            interno.Anonymous.pwszVal.to_string().unwrap_or_default()
        } else if interno.vt == windows::Win32::System::Variant::VT_BSTR {
            interno.Anonymous.bstrVal.to_string()
        } else {
            String::new()
        }
    };
    let _ = unsafe {
        windows::Win32::System::Com::StructuredStorage::PropVariantClear(&mut valor)
    };
    Some(DetalhesAtalho {
        alvo: std::path::PathBuf::from(texto_de_buffer(&buffer_alvo)),
        pasta_trabalho: std::path::PathBuf::from(texto_de_buffer(&buffer_pasta)),
        icone: std::path::PathBuf::from(texto_de_buffer(&buffer_icone)),
        indice_icone,
        aumid,
        descricao: texto_de_buffer(&buffer_descricao),
    })
}

#[cfg(target_os = "windows")]
fn gravar_atalho(caminho: &std::path::Path, detalhes: &DetalhesAtalho) -> Result<(), String> {
    use windows::core::{Interface, PCWSTR};
    use windows::Win32::System::Com::StructuredStorage::PROPVARIANT;
    use windows::Win32::System::Com::{CLSCTX_INPROC_SERVER, CoTaskMemAlloc, IPersistFile};
    use windows::Win32::UI::Shell::{IShellLinkW, ShellLink};
    let link: IShellLinkW = unsafe {
        windows::Win32::System::Com::CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)
    }
    .map_err(|e| format!("criar IShellLinkW: {e}"))?;
    let alvo_wide = wide_de(&detalhes.alvo.to_string_lossy());
    let pasta_wide = wide_de(&detalhes.pasta_trabalho.to_string_lossy());
    let icone_wide = wide_de(&detalhes.icone.to_string_lossy());
    let descricao_wide = wide_de(&detalhes.descricao);
    unsafe { link.SetPath(PCWSTR(alvo_wide.as_ptr())) }.map_err(|e| format!("SetPath: {e}"))?;
    unsafe { link.SetWorkingDirectory(PCWSTR(pasta_wide.as_ptr())) }
        .map_err(|e| format!("SetWorkingDirectory: {e}"))?;
    unsafe { link.SetIconLocation(PCWSTR(icone_wide.as_ptr()), detalhes.indice_icone) }
        .map_err(|e| format!("SetIconLocation: {e}"))?;
    unsafe { link.SetDescription(PCWSTR(descricao_wide.as_ptr())) }
        .map_err(|e| format!("SetDescription: {e}"))?;
    let loja: windows::Win32::UI::Shell::PropertiesSystem::IPropertyStore =
        link.cast().map_err(|e| format!("IPropertyStore: {e}"))?;
    let aumid_wide = wide_de(&detalhes.aumid);
    let copia = unsafe { CoTaskMemAlloc(aumid_wide.len() * 2) };
    if copia.is_null() {
        return Err("CoTaskMemAlloc devolveu nulo para o AUMID".to_string());
    }
    unsafe { std::ptr::copy_nonoverlapping(aumid_wide.as_ptr(), copia as *mut u16, aumid_wide.len()) };
    let mut valor = PROPVARIANT::default();
    unsafe {
        (*valor.Anonymous.Anonymous).vt = windows::Win32::System::Variant::VT_LPWSTR;
        (*valor.Anonymous.Anonymous).Anonymous.pwszVal = windows::core::PWSTR(copia as *mut u16);
    }
    let chave = chave_aumid();
    let resultado = unsafe { loja.SetValue(&chave, &valor) }
        .and_then(|_| unsafe { loja.Commit() });
    resultado.map_err(|e| format!("IPropertyStore.SetValue/Commit: {e}"))?;
    let arquivo: IPersistFile = link.cast().map_err(|e| format!("IPersistFile: {e}"))?;
    let caminho_wide = wide_de(&caminho.to_string_lossy());
    unsafe { arquivo.Save(PCWSTR(caminho_wide.as_ptr()), true) }
        .map_err(|e| format!("IPersistFile.Save: {e}"))?;
    Ok(())
}

/// O clique na notificação foca a janela (o foco que o `Notification`
/// fiel fazia no `click`). Fica no `OnceLock` porque o delegate do centro
/// de notificações chama de volta sem acesso ao `AppHandle`.
static APP_NOTIFICACAO: std::sync::OnceLock<tauri::AppHandle> = std::sync::OnceLock::new();

/// Foca a janela que avisou (ou a principal, se ela fechou) e pede a conversa a ela.
pub(crate) fn abrir_destino(destino: &Destino) {
    use tauri::Emitter;
    let Some(app) = APP_NOTIFICACAO.get() else { return };
    let (rotulo, janela) = match app.get_webview_window(&destino.janela) {
        Some(janela) => (destino.janela.as_str(), janela),
        None => match app.get_webview_window("principal") {
            Some(janela) => ("principal", janela),
            None => return,
        },
    };
    diag!("[casca-notify] clique na notificação; focando a janela {rotulo}");
    if let Some(conversa) = &destino.conversa {
        if let Err(erro) = app.emit_to(rotulo, "casca-notificacao-abrir", conversa.clone()) {
            diag!("[casca-notify] a conversa do aviso não foi pedida: {erro}");
        }
    }

    #[cfg(target_os = "linux")]
    {
        // O Tao ignora set_focus enquanto o GTK ainda informa "minimizada".
        let janela_gtk = janela.clone();
        let resultado = janela.run_on_main_thread(move || match janela_gtk.gtk_window() {
            Ok(gtk) => gtk.present(),
            Err(erro) => diag!("[casca-notify] janela GTK indisponível: {erro}"),
        });
        if let Err(erro) = resultado {
            diag!("[casca-notify] foco não agendado: {erro}");
        }
    }
    #[cfg(not(target_os = "linux"))]
    {
        crate::memoria_webview::preparar_visivel(&janela);
        let _ = janela.unminimize();
        let _ = janela.show();
        let _ = janela.set_focus();
    }
}

#[cfg(target_os = "macos")]
static DESTINO_MAC: std::sync::Mutex<Option<Destino>> = std::sync::Mutex::new(None);

#[cfg(target_os = "macos")]
mod foco {
    use objc2::runtime::NSObject;
    use objc2::define_class;
    use objc2_user_notifications::{
        UNNotificationResponse, UNUserNotificationCenter, UNUserNotificationCenterDelegate,
    };

    define_class!(
        #[unsafe(super(NSObject))]
        pub(super) struct DelegateFoco;

        impl DelegateFoco {
            #[unsafe(method(userNotificationCenter:didReceiveNotificationResponse:withCompletionHandler:))]
            fn did_receive(
                &self,
                _centro: &UNUserNotificationCenter,
                _resposta: &UNNotificationResponse,
                conclusao: &block2::DynBlock<dyn Fn()>,
            ) {
                let destino = super::DESTINO_MAC.lock().unwrap_or_else(std::sync::PoisonError::into_inner).clone();
                super::abrir_destino(&destino.unwrap_or_default());
                conclusao.call(());
            }
        }
    );

    // O método do protocolo mora na classe (dispatch ObjC por seletor); o
    // trait gerado só pede a marca de conformidade (e o `NSObjectProtocol`).
    unsafe impl objc2::runtime::NSObjectProtocol for DelegateFoco {}
    unsafe impl UNUserNotificationCenterDelegate for DelegateFoco {}
}

/// Instala o clique-para-focar no boot da casca. No macOS é o
/// delegate do `UNUserNotificationCenter` (o centro guarda o delegate
/// fraco, então o `Retained` vaza de propósito: vive o processo
/// todo). No Windows e no Linux quem entrega o aviso acompanha o clique
/// (`entregar` e `notificacao_linux.rs`). A sonda de prova
/// `SUMMA_NATIVO_NOTIFICAR_PROVA` agenda uma entrega real pelo `mostrar`
/// (com `SUMMA_NATIVO_NOTIFICAR_FORCAR=1` ela ignora o foco) — costura
/// dos harnesses de foto do banner, como a do FORCAR.
pub fn instalar_foco(app: &tauri::AppHandle) {
    garantir_atalho_iniciar();
    let _ = APP_NOTIFICACAO.set(app.clone());
    #[cfg(target_os = "macos")]
    {
        use objc2::AnyThread;
        use objc2::runtime::ProtocolObject;
        use objc2_user_notifications::UNUserNotificationCenter;
        let centro = UNUserNotificationCenter::currentNotificationCenter();
        let desenhado: objc2::rc::Retained<foco::DelegateFoco> =
            unsafe { objc2::msg_send![foco::DelegateFoco::alloc(), init] };
        centro.setDelegate(Some(ProtocolObject::from_ref(&*desenhado)));
        std::mem::forget(desenhado);
        diag!("[casca-notify] delegate de clique instalado");
    }
    if let Some(corpo) = crate::prova_envs::notificar_prova() {
        if !corpo.trim().is_empty() {
            let app_prova = app.clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(2500));
                diag!("[casca-notify] prova agendada disparando");
                match mostrar(&app_prova, &corpo, None, Destino::default()) {
                    Ok(mostrou) => diag!("[casca-notify] prova entregou={mostrou}"),
                    Err(erro) => diag!("[casca-notify] prova recusada: {erro}"),
                }
            });
            diag!("[casca-notify] prova agendada para daqui a 2,5 s");
        }
    }
}

/// O `notify` do shim: devolve se mostrou (a regra fiel devolve boolean).
#[tauri::command]
pub fn casca_notificar(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    body: String,
    titulo: Option<String>,
    destino: Option<serde_json::Value>,
) -> Result<bool, String> {
    let destino = Destino { janela: webview.label().to_string(), conversa: destino };
    let mostrou = mostrar(&app, &body, titulo.as_deref(), destino)?;
    diag!("[casca-notify] body={body:?} mostrou={mostrou}");
    Ok(mostrou)
}

#[cfg(test)]
mod testes_notificacao {
    use super::*;

    #[test]
    fn titulo_vazio_vira_o_nome_do_app_e_o_longo_eh_cortado() {
        assert_eq!(titulo_valido(None), "Summa");
        assert_eq!(titulo_valido(Some("  \n ")), "Summa");
        assert_eq!(titulo_valido(Some("Cálculo:\n resposta pronta")), "Cálculo: resposta pronta");
        assert_eq!(titulo_valido(Some(&"á".repeat(200))).chars().count(), 80);
    }

    #[test]
    fn corpo_colapsa_espacos_e_corta_em_200() {
        assert_eq!(corpo_valido("  oi\n\t mundo  ").unwrap(), "oi mundo");
        let longo = "a".repeat(300);
        assert_eq!(corpo_valido(&longo).unwrap().len(), 200);
    }

    #[test]
    fn caminho_do_atalho_eh_o_do_iniciar_com_o_nome_da_fiel() {
        let base = std::path::PathBuf::from("roaming");
        let caminho = caminho_atalho_iniciar(&base);
        let esperado = base
            .join("Microsoft")
            .join("Windows")
            .join("Start Menu")
            .join("Programs")
            .join("Summa.lnk");
        assert_eq!(caminho, esperado);
    }

    #[test]
    fn detalhes_esperados_apontam_para_o_exe_com_o_aumid_da_fiel() {
        let exe = std::path::PathBuf::from("apps").join("summa-nativo-tauri.exe");
        let detalhes = detalhes_esperados(&exe);
        assert_eq!(detalhes.aumid, "br.com.fariadev.mesa-de-estudos");
        assert_eq!(detalhes.descricao, "Summa");
        assert_eq!(detalhes.indice_icone, 0);
        assert_eq!(detalhes.alvo, exe);
        assert_eq!(detalhes.icone, exe);
        assert_eq!(detalhes.pasta_trabalho, std::path::PathBuf::from("apps"));
    }

    #[test]
    fn mesmo_atalho_so_quando_todos_os_campos_batem() {
        let exe = std::path::PathBuf::from("apps").join("summa-nativo-tauri.exe");
        let esperado = detalhes_esperados(&exe);
        assert!(mesmo_atalho(&esperado, &esperado));
        let mut identificador = esperado.clone();
        identificador.aumid = "outro.identificador".to_string();
        assert!(!mesmo_atalho(&identificador, &esperado));
        let mut outro_exe = esperado.clone();
        outro_exe.alvo = std::path::PathBuf::from("outro").join("summa-nativo-tauri.exe");
        assert!(!mesmo_atalho(&outro_exe, &esperado));
    }

    #[test]
    fn exe_em_desenvolvimento_so_em_target_debug_ou_release() {
        let dev = std::path::PathBuf::from("projeto")
            .join("target")
            .join("release")
            .join("summa-nativo-tauri.exe");
        assert!(exe_em_desenvolvimento(&dev));
        let instalado = std::path::PathBuf::from("Programas")
            .join("Summa")
            .join("summa-nativo-tauri.exe");
        assert!(!exe_em_desenvolvimento(&instalado));
    }

    #[test]
    fn toast_e_processo_usam_o_aumid_do_atalho() {
        let instalado = std::path::PathBuf::from("Programas").join("Summa").join("summa-nativo-tauri.exe");
        assert_eq!(aumid_do_exe(&instalado), Some(detalhes_esperados(&instalado).aumid.as_str()));
        let dev = std::path::PathBuf::from("target").join("debug").join("summa-nativo-tauri.exe");
        assert_eq!(aumid_do_exe(&dev), None);
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn foco_no_windows_eh_o_primeiro_plano() {
        use windows::core::w;
        use windows::Win32::UI::WindowsAndMessaging::{
            CreateWindowExW, DestroyWindow, GetForegroundWindow, WINDOW_EX_STYLE, WS_OVERLAPPEDWINDOW,
        };
        let frente = unsafe { GetForegroundWindow() };
        if !frente.is_invalid() {
            assert!(em_primeiro_plano(frente));
        }
        let oculta = unsafe {
            CreateWindowExW(
                WINDOW_EX_STYLE(0),
                w!("STATIC"),
                w!("prova-foco"),
                WS_OVERLAPPEDWINDOW,
                0,
                0,
                10,
                10,
                None,
                None,
                None,
                None,
            )
        }
        .expect("janela de teste");
        assert!(!em_primeiro_plano(oculta));
        unsafe { DestroyWindow(oculta) }.expect("destruir janela de teste");
    }

    #[test]
    fn corpo_vazio_ou_so_espacos_eh_erro_com_o_recebido() {
        let erro = corpo_valido("   ").unwrap_err();
        assert!(erro.contains("notify") && erro.contains("esperado"), "erro: {erro}");
        assert!(corpo_valido("").is_err());
    }
}
