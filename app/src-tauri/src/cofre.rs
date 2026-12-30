//! O cofre da chave do Zen (B.6): a chave do OpenCode guardada no cofre do
//! sistema (nunca em claro no disco, nunca devolvida ao renderer — só a
//! máscara do núcleo `freemodels` sai daqui), fechando a DECISÃO B.3 nº 14
//! no que ela pediu: guardar, ler para testar, apagar; o `save`/`test`/
//! `remove` do host fiel têm o mesmo contrato.
//!
//! O item é um generic password com serviço derivado da pasta isolada da
//! casca (o dispatch é por ambiente, como os demais destinos B.6): cada
//! runtime de prova tem o seu item, e o remover apaga o dele.

use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::Duration;

/// Estado que a tela lê (`opencode-status` fiel, sem a chave):
/// guardada?, legível agora?, máscara (`sk-` + 4 últimos, ou só pontos).
#[derive(Debug, Serialize)]
pub struct CofreStatus {
    pub saved: bool,
    pub readable: bool,
    pub masked: String,
}

/// A forma que o núcleo aceita como chave digitada: 20 a 200 caracteres de
/// `[0-9A-Za-z_-]` (`typedKey` do `freemodels.core.js`, espelhado).
pub fn chave_valida(chave: &str) -> bool {
    let total = chave.chars().count();
    (20..=200).contains(&total)
        && chave.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// A máscara do núcleo: inválida vira só pontos; válida mostra o começo.
/// @example mascara("sk-abcdef0123456789abcd") == "sk-••••abcd"
pub fn mascara(chave: &str) -> String {
    if !chave_valida(chave) {
        return "••••".to_string();
    }
    let comeco: String = chave.chars().take(3).collect();
    let fim: String = chave.chars().rev().take(4).collect::<String>().chars().rev().collect();
    format!("{comeco}••••{fim}")
}

/// O desfecho do teste pelo código HTTP (o `outcomeStatus` do núcleo).
pub fn desfecho(status: i64) -> &'static str {
    match status {
        200 => "ok",
        401 => "invalid",
        402 | 403 => "billing",
        _ => "unexpected",
    }
}

/// Nome das builds anteriores à publicação: a chave salva nele continua valendo.
const SERVICO_ANTIGO: &str = "dev.fariaexperiments.summa-nativo-tauri";

/// Serviço do item no cofre: derivado da pasta isolada (fnv1a), para
/// cada prova guardar a sua chave sem tocar a de outra.
fn servico(dir: &str) -> String {
    servico_com(env!("SUMMA_IDENTIFICADOR"), dir)
}

fn servico_antigo(dir: &str) -> String {
    servico_com(SERVICO_ANTIGO, dir)
}

fn servico_com(prefixo: &str, dir: &str) -> String {
    let mut hash: u32 = 0x811c_9dc5;
    for byte in dir.bytes() {
        hash ^= u32::from(byte);
        hash = hash.wrapping_mul(0x0100_0193);
    }
    format!("{prefixo}-{hash:08x}")
}

const CONTA: &str = "opencode-zen-key";

#[cfg(target_os = "linux")]
#[path = "cofre/linux.rs"]
mod chaveiro;

#[cfg(target_os = "windows")]
#[path = "cofre/windows.rs"]
mod chaveiro;

#[cfg(target_os = "macos")]
mod chaveiro {
    use std::ffi::CString;

    pub type Cf = *const std::ffi::c_void;
    const COD_UTF8: u32 = 0x0800_0100;
    const SUCESSO: i32 = 0;
    const NAO_ACHOU: i32 = -25300;
    const DUPLICADO: i32 = -25299;

    #[link(name = "Security", kind = "framework")]
    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFStringCreateWithCString(alloc: Cf, texto: *const i8, cod: u32) -> Cf;
        fn CFDataCreate(alloc: Cf, bytes: *const u8, tamanho: usize) -> Cf;
        fn CFDataGetLength(dados: Cf) -> isize;
        fn CFDataGetBytePtr(dados: Cf) -> *const u8;
        fn CFDictionaryCreateMutable(alloc: Cf, cap: isize, chaves: Cf, valores: Cf) -> Cf;
        fn CFDictionarySetValue(dicionario: Cf, chave: Cf, valor: Cf);
        fn CFRelease(referencia: Cf);
        static kCFBooleanTrue: Cf;
        fn SecItemAdd(consulta: Cf, resultado: *mut Cf) -> i32;
        fn SecItemCopyMatching(consulta: Cf, resultado: *mut Cf) -> i32;
        fn SecItemDelete(consulta: Cf) -> i32;
        static kSecClass: Cf;
        static kSecClassGenericPassword: Cf;
        static kSecAttrService: Cf;
        static kSecAttrAccount: Cf;
        static kSecValueData: Cf;
        static kSecReturnData: Cf;
        static kSecReturnAttributes: Cf;
        static kSecMatchLimit: Cf;
        static kSecMatchLimitOne: Cf;
        static kCFTypeDictionaryKeyCallBacks: std::ffi::c_void;
        static kCFTypeDictionaryValueCallBacks: std::ffi::c_void;
    }

    /// Texto como `CFString` novo (+1, quem chamou libera).
    unsafe fn texto_cf(texto: &str) -> Result<Cf, String> {
        let c = CString::new(texto).map_err(|_| "texto com byte nulo".to_string())?;
        let ponteiro = unsafe { CFStringCreateWithCString(std::ptr::null(), c.as_ptr(), COD_UTF8) };
        if ponteiro.is_null() {
            return Err("CFStringCreateWithCString devolveu nulo".into());
        }
        Ok(ponteiro)
    }

    /// Consulta base (classe + serviço + conta), já montada e retida.
    unsafe fn consulta(servico: &str) -> Result<Cf, String> {
        unsafe {
            let dicionario = CFDictionaryCreateMutable(
                std::ptr::null(),
                0,
                &raw const kCFTypeDictionaryKeyCallBacks as Cf,
                &raw const kCFTypeDictionaryValueCallBacks as Cf,
            );
            if dicionario.is_null() {
                return Err("CFDictionaryCreateMutable devolveu nulo".into());
            }
            let resultado = (|| {
                let classe = kSecClassGenericPassword;
                let valor_classe = kSecClass;
                CFDictionarySetValue(dicionario, valor_classe, classe);
                let servico_cf = texto_cf(servico)?;
                CFDictionarySetValue(dicionario, kSecAttrService, servico_cf);
                CFRelease(servico_cf);
                let conta_cf = texto_cf(super::CONTA)?;
                CFDictionarySetValue(dicionario, kSecAttrAccount, conta_cf);
                CFRelease(conta_cf);
                Ok(())
            })();
            if resultado.is_err() {
                CFRelease(dicionario);
            }
            resultado.map(|()| dicionario)
        }
    }

    /// Guarda (substituindo se já houver) a chave como generic password.
    pub fn gravar(servico: &str, chave: &str) -> Result<(), String> {
        unsafe {
            let consulta = consulta(servico)?;
            let dados = CFDataCreate(std::ptr::null(), chave.as_ptr(), chave.len());
            if dados.is_null() {
                CFRelease(consulta);
                return Err("CFDataCreate devolveu nulo".into());
            }
            let dono = (|| {
                CFDictionarySetValue(consulta, kSecValueData, dados);
                match SecItemAdd(consulta, std::ptr::null_mut()) {
                    SUCESSO => Ok(()),
                    DUPLICADO => {
                        SecItemDelete(consulta);
                        match SecItemAdd(consulta, std::ptr::null_mut()) {
                            SUCESSO => Ok(()),
                            codigo => Err(format!("SecItemAdd devolveu {codigo}")),
                        }
                    }
                    codigo => Err(format!("SecItemAdd devolveu {codigo}")),
                }
            })();
            CFRelease(dados);
            CFRelease(consulta);
            dono
        }
    }

    /// Lê a chave guardada; `None` quando não há item.
    pub fn ler(servico: &str) -> Result<Option<String>, String> {
        unsafe {
            let consulta = consulta(servico)?;
            let dono = (|| {
                CFDictionarySetValue(consulta, kSecReturnData, kCFBooleanTrue);
                CFDictionarySetValue(consulta, kSecMatchLimit, kSecMatchLimitOne);
                let mut achado: Cf = std::ptr::null();
                match SecItemCopyMatching(consulta, &mut achado) {
                    SUCESSO => {
                        let tamanho = CFDataGetLength(achado).max(0) as usize;
                        let ponteiro = CFDataGetBytePtr(achado);
                        let bytes = std::slice::from_raw_parts(ponteiro, tamanho);
                        let texto = String::from_utf8(bytes.to_vec()).ok();
                        CFRelease(achado);
                        Ok(texto)
                    }
                    NAO_ACHOU => Ok(None),
                    codigo => Err(format!("SecItemCopyMatching devolveu {codigo}")),
                }
            })();
            CFRelease(consulta);
            dono
        }
    }

    /// Só sabe se o item existe (atributos, sem ler a chave) — o estado
    /// da tela não lê segredo, como o `has()` fiel em vez do `load()`.
    pub fn existe(servico: &str) -> Result<bool, String> {
        unsafe {
            let consulta = consulta(servico)?;
            let dono = (|| {
                CFDictionarySetValue(consulta, kSecReturnAttributes, kCFBooleanTrue);
                CFDictionarySetValue(consulta, kSecMatchLimit, kSecMatchLimitOne);
                let mut achado: Cf = std::ptr::null();
                match SecItemCopyMatching(consulta, &mut achado) {
                    SUCESSO => {
                        CFRelease(achado);
                        Ok(true)
                    }
                    NAO_ACHOU => Ok(false),
                    codigo => Err(format!("SecItemCopyMatching devolveu {codigo}")),
                }
            })();
            CFRelease(consulta);
            dono
        }
    }

    /// Apaga o item; devolve se havia algo para apagar.
    pub fn apagar(servico: &str) -> Result<bool, String> {
        unsafe {
            let consulta = consulta(servico)?;
            let codigo = SecItemDelete(consulta);
            CFRelease(consulta);
            match codigo {
                SUCESSO => Ok(true),
                NAO_ACHOU => Ok(false),
                outro => Err(format!("SecItemDelete devolveu {outro}")),
            }
        }
    }
}

/// O achado no nome atual vale; sem ele, procura no antigo.
#[cfg_attr(
    not(any(target_os = "macos", target_os = "windows", target_os = "linux")),
    allow(dead_code)
)]
fn ou_antigo<T>(
    atual: Option<T>,
    antigo: impl FnOnce() -> Result<Option<T>, String>,
) -> Result<Option<T>, String> {
    match atual {
        Some(achado) => Ok(Some(achado)),
        None => antigo(),
    }
}

#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
fn cofre_gravar(dir: &str, chave: &str) -> Result<(), String> {
    chaveiro::gravar(&servico(dir), chave)?;
    /* A nova já vale; sobra da antiga não impede salvar. */
    let _ = chaveiro::apagar(&servico_antigo(dir));
    Ok(())
}
#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
fn cofre_gravar(_dir: &str, _chave: &str) -> Result<(), String> {
    Err("cofre indisponível nesta plataforma".into())
}

#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
fn cofre_ler(dir: &str) -> Result<Option<String>, String> {
    ou_antigo(chaveiro::ler(&servico(dir))?, || chaveiro::ler(&servico_antigo(dir)))
}
#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
fn cofre_ler(_dir: &str) -> Result<Option<String>, String> {
    Err("cofre indisponível nesta plataforma".into())
}

#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
fn cofre_apagar(dir: &str) -> Result<bool, String> {
    let nova = chaveiro::apagar(&servico(dir))?;
    let antiga = chaveiro::apagar(&servico_antigo(dir))?;
    Ok(nova || antiga)
}
#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
fn cofre_apagar(_dir: &str) -> Result<bool, String> {
    Err("cofre indisponível nesta plataforma".into())
}

/// Arquivo-marcador vazio no diretório da casca com o papel do
/// `opencode-key.bin` fiel (`opencode-key-store.cjs:84-86`): só diz que há
/// chave salva, sem chave, máscara nem tamanho. O nome é próprio do porte
/// porque a migração copia `opencode-key.bin` da 1.5.3.
const MARCADOR_CHAVE: &str = "opencode-key.salva";

fn caminho_marcador(dir: &str) -> PathBuf {
    Path::new(dir).join(MARCADOR_CHAVE)
}

/// Marca a chave salva com arquivo vazio (`opencode-key-store.cjs:86,160-163`).
/// Falha só sai no diagnóstico de `SUMMA_NATIVO_DEBUG=1` e não desfaz a chave.
fn marcar_chave_salva(dir: &str) {
    if let Err(erro) = std::fs::write(caminho_marcador(dir), b"") {
        diag!("[cofre] marcador {MARCADOR_CHAVE} não gravado: {erro}");
    }
}

/// Remove o marcador depois de `cofre_apagar` ter sucesso; falha só sai no
/// diagnóstico de `SUMMA_NATIVO_DEBUG=1`.
fn desmarcar_chave_salva(dir: &str) {
    match std::fs::remove_file(caminho_marcador(dir)) {
        Ok(()) => {}
        Err(erro) if erro.kind() == std::io::ErrorKind::NotFound => {}
        Err(erro) => diag!("[cofre] marcador {MARCADOR_CHAVE} não removido: {erro}"),
    }
}

/// O `has()` fiel (`opencode-key-store.cjs:86`): existe o arquivo-marcador?
fn tem_marcador_chave(dir: &str) -> bool {
    caminho_marcador(dir).exists()
}

/// Completa o marcador numa leitura boa de chave guardada antes do marcador
/// existir (ou com ele apagado à mão): a chave está salva, então o arquivo
/// vazio nasce agora (`opencode-key-store.cjs:86,177-178`, `stillSaved =
/// has()`). Não manda linha ao `desk.log`; falha só sai no diagnóstico de
/// `SUMMA_NATIVO_DEBUG=1` (`marcar_chave_salva`).
fn marcar_chave_lida(dir: &str) {
    if !tem_marcador_chave(dir) {
        marcar_chave_salva(dir);
    }
}

/// Grava a chave e só então cria o marcador (`opencode-key-store.cjs:105-113`):
/// falha ao marcar não desfaz a chave salva; falha ao gravar não marca.
fn guardar_chave_com(
    dir: &str,
    chave: &str,
    gravar: impl FnOnce(&str, &str) -> Result<(), String>,
) -> Result<(), String> {
    gravar(dir, chave)?;
    marcar_chave_salva(dir);
    Ok(())
}

/// O desfecho de guardar a chave no cofre (`casca_cofre_gravar`): `outcome`
/// estável (`ok`, `badKey` ou `vaultUnavailable`) no lugar das mensagens
/// `err.opencode.*` que o `keyStore.save` da 1.5.3 lança
/// (`desk/opencode-key-store.cjs:107-110`) e o `accept` grava no `desk.log`
/// (`desk/opencode-host.cjs:203`). O shim mapeia o código para a
/// mensagem-cabo fiel, sem ler texto de erro do keyring.
#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct CofreGravacao {
    pub outcome: String,
    pub masked: String,
}

/// Guarda a chave no cofre e classifica a recusa: chave vazia ou fora do
/// contrato de entrada vira `badKey` (`opencode-key-store.cjs:107`); falha do
/// keyring vira `vaultUnavailable` (`:108`). O texto do erro do keyring e a
/// chave nunca saem daqui (`:106`).
fn gravar_chave_no_cofre(
    dir: &str,
    chave: &str,
    gravar: impl FnOnce(&str, &str) -> Result<(), String>,
) -> CofreGravacao {
    let limpa = chave.trim();
    let masked = mascara(limpa);
    if limpa.is_empty() || chave.len() > 400 {
        return CofreGravacao { outcome: "badKey".to_string(), masked };
    }
    match guardar_chave_com(dir, limpa, gravar) {
        Ok(()) => CofreGravacao { outcome: "ok".to_string(), masked },
        Err(erro) => {
            diag!("[cofre] chave não guardada: {erro}");
            CofreGravacao { outcome: "vaultUnavailable".to_string(), masked }
        }
    }
}

/// A gravação da chave pela thread do cofre: falha de execução da própria
/// tarefa também é cofre indisponível, nunca texto de erro no contrato.
async fn gravar_chave_com_cofre(
    dir: String,
    chave: String,
    gravar: impl FnOnce(&str, &str) -> Result<(), String> + Send + 'static,
) -> CofreGravacao {
    let mascara_falha = mascara(chave.trim());
    no_cofre(move || Ok::<CofreGravacao, String>(gravar_chave_no_cofre(&dir, &chave, gravar)))
        .await
        .unwrap_or(CofreGravacao {
            outcome: "vaultUnavailable".to_string(),
            masked: mascara_falha,
        })
}

/// Apaga a chave e, só com sucesso, remove o marcador
/// (`opencode-key-store.cjs:189-194`): falha do cofre preserva o marcador.
fn apagar_chave_com(
    dir: &str,
    apagar: impl FnOnce(&str) -> Result<bool, String>,
) -> Result<bool, String> {
    let apagou = apagar(dir)?;
    desmarcar_chave_salva(dir);
    Ok(apagou)
}

/// Consulta de existência para `chave_para_serve`/`testar_chave`: `Err` é o
/// cofre indisponível (a existência não pôde ser consultada), distinto de
/// `Ok(saved:false)` (sem registro). O comando da tela continua tratando o
/// erro como `saved:false` em `status_de_existe` (achado A3).
fn status_do_cofre(dir: &str) -> Result<CofreStatus, String> {
    #[cfg(target_os = "linux")]
    return match ou_antigo(chaveiro::estado_do_item(&servico(dir))?, || {
        chaveiro::estado_do_item(&servico_antigo(dir))
    })? {
        Some(readable) => Ok(CofreStatus { readable, ..status_de_existe(Ok(true)) }),
        None => Ok(status_de_existe(Ok(false))),
    };
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    return chaveiro::existe(&servico(dir))
        .and_then(|existe| Ok(existe || chaveiro::existe(&servico_antigo(dir))?))
        .map(|existe| status_de_existe(Ok(existe)));
    #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
    Err("cofre indisponível nesta plataforma".into())
}

/// A mensagem do fiel `message('err.opencode.keyUnreadable')`
/// (`opencode-host.cjs:187,296`; `desk/src/i18n.mjs`).
const ERRO_CHAVE_NAO_LIDA: &str = "\u{E000}err.opencode.keyUnreadable";

/// Resolve a chave guardada para o `serve` sobre as operações de cofre
/// recebidas. O `keyEnv` fiel (`opencode-host.cjs:292-299`) grava
/// `opencode/info` quando há chave salva ilegível (`:295`) ou o cofre está
/// indisponível (`:295`, só se o marcador existe), e lança
/// `err.opencode.keyUnreadable` (`:296`); sem item salvo o cofre nem é lido
/// (`opencode-key-store.cjs:159-167`). Sem marcador, cofre indisponível é
/// "sem arquivo" da fiel: `Ok(None)`, sem linha.
fn chave_para_serve_com(
    dir: &str,
    status: impl FnOnce(&str) -> Result<CofreStatus, String>,
    ler: impl FnOnce(&str) -> Result<Option<String>, String>,
) -> Result<Option<String>, String> {
    let estado = match status(dir) {
        Ok(estado) => estado,
        Err(_) if tem_marcador_chave(dir) => {
            crate::desklog::anexar_entrada(
                dir,
                "opencode",
                "info",
                "chave guardada não lida: cofre indisponível",
            );
            return Err(ERRO_CHAVE_NAO_LIDA.to_string());
        }
        Err(_) => return Ok(None),
    };
    if !estado.saved {
        return Ok(None);
    }
    match ler(dir) {
        Ok(Some(chave)) if !chave.is_empty() => {
            marcar_chave_lida(dir);
            Ok(Some(chave))
        }
        Ok(_) | Err(_) => {
            crate::desklog::anexar_entrada(
                dir,
                "opencode",
                "info",
                "chave guardada ilegível: o cofre recusou a leitura",
            );
            Err(ERRO_CHAVE_NAO_LIDA.to_string())
        }
    }
}

pub(crate) fn chave_para_serve(dir: &str) -> Result<Option<String>, String> {
    chave_para_serve_com(dir, status_do_cofre, cofre_ler)
}

fn dir_da_casca(estado: &tauri::State<'_, crate::EstadoConfig>) -> String {
    estado.0.lock().map(|c| c.casca_dir.clone()).unwrap_or_default()
}

/// Monta o status a partir da consulta ao cofre. O ramo de erro devolve
/// readable:false como a fiel (desk/opencode-key-store.cjs:162,166):
/// fingir readable:true sem chave faz a tela suprimir o prompt de
/// configuração (achado A3).
fn status_de_existe(resultado: Result<bool, String>) -> CofreStatus {
    match resultado {
        Ok(true) => CofreStatus {
            saved: true,
            readable: true,
            masked: "••••".to_string(),
        },
        Ok(false) => CofreStatus { saved: false, readable: false, masked: String::new() },
        Err(_) => CofreStatus { saved: false, readable: false, masked: String::new() },
    }
}

#[tauri::command]
pub async fn casca_cofre_status(estado: tauri::State<'_, crate::EstadoConfig>) -> Result<CofreStatus, String> {
    let dir = dir_da_casca(&estado);
    no_cofre(move || Ok(status_do_cofre(&dir).unwrap_or_else(|erro| status_de_existe(Err(erro))))).await
}

async fn no_cofre<T: Send + 'static>(
    operacao: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(operacao)
        .await
        .map_err(|_| "falha na operação do cofre".to_string())?
}

#[tauri::command]
pub async fn casca_cofre_gravar(
    estado: tauri::State<'_, crate::EstadoConfig>,
    chave: String,
) -> Result<CofreGravacao, String> {
    let dir = dir_da_casca(&estado);
    Ok(gravar_chave_com_cofre(dir, chave, cofre_gravar).await)
}

#[tauri::command]
pub async fn casca_cofre_apagar(estado: tauri::State<'_, crate::EstadoConfig>) -> Result<bool, String> {
    let dir = dir_da_casca(&estado);
    no_cofre(move || apagar_chave_com(&dir, cofre_apagar)).await
}

const URL_MODELOS_ZEN: &str = "https://opencode.ai/inference/v1/models";

async fn sondar_zen(chave: &str) -> Option<i64> {
    sondar_zen_em(URL_MODELOS_ZEN, chave).await
}

async fn sondar_zen_em(url: &str, chave: &str) -> Option<i64> {
    crate::garantir_provedor_rustls();
    let cliente = reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .ok()?;
    let resposta = cliente
        .get(url)
        .bearer_auth(chave)
        .header(reqwest::header::ACCEPT, "application/json")
        .send()
        .await
        .ok()?;
    Some(i64::from(resposta.status().as_u16()))
}

/// O desfecho de uma sondagem com a máscara já no contrato do renderer.
#[derive(Debug, Serialize)]
pub struct CofreTeste {
    pub outcome: String,
    pub masked: String,
}

/// Testa a chave digitada (ou a guardada, sem argumento) e devolve o
/// desfecho do núcleo, sem devolver a chave ao renderer.
#[tauri::command]
pub async fn casca_cofre_testar(
    estado: tauri::State<'_, crate::EstadoConfig>,
    chave: Option<String>,
) -> Result<CofreTeste, String> {
    let dir = dir_da_casca(&estado);
    testar_chave(dir, chave).await
}

/// A chave guardada para o teste sem chave digitada
/// (`opencode-host.cjs:179-190`): sem registro o cofre nem é lido (`:184`,
/// `opencode-key-store.cjs:159-167`); item vazio, cofre que recusa a leitura
/// ou cofre indisponível com marcador grava `opencode/info` (`:186`) e vira
/// `Err` (o chamador devolve `outcome:'unreadable'`, `:187`, sem o `teste da
/// chave` de `:193`). Sem marcador, cofre indisponível vira `Ok(None)` →
/// `shape`.
fn testar_chave_guardada_com(
    dir: &str,
    status: impl FnOnce(&str) -> Result<CofreStatus, String>,
    ler: impl FnOnce(&str) -> Result<Option<String>, String>,
) -> Result<Option<String>, String> {
    let estado = match status(dir) {
        Ok(estado) => estado,
        Err(_) if tem_marcador_chave(dir) => {
            crate::desklog::anexar_entrada(
                dir,
                "opencode",
                "info",
                "chave guardada não lida: cofre indisponível",
            );
            return Err(ERRO_CHAVE_NAO_LIDA.to_string());
        }
        Err(_) => return Ok(None),
    };
    if !estado.saved {
        return Ok(None);
    }
    match ler(dir) {
        Ok(Some(chave)) if !chave.is_empty() => {
            marcar_chave_lida(dir);
            Ok(Some(chave))
        }
        Ok(_) | Err(_) => {
            crate::desklog::anexar_entrada(
                dir,
                "opencode",
                "info",
                "chave guardada ilegível: o cofre recusou a leitura",
            );
            Err(ERRO_CHAVE_NAO_LIDA.to_string())
        }
    }
}

/// O desfecho do teste sem chave digitada (`opencode-host.cjs:184-189`):
/// leitura boa vira a chave; sem registro vira `shape`; ilegível vira
/// `unreadable` (`:187`, antes do `teste da chave` de `:193`).
fn chave_guardada_para_teste(resultado: Result<Option<String>, String>) -> Result<String, CofreTeste> {
    match resultado {
        Ok(Some(chave)) => Ok(chave),
        Ok(None) => Err(CofreTeste { outcome: "shape".into(), masked: mascara("") }),
        Err(_) => Err(CofreTeste { outcome: "unreadable".into(), masked: "••••".into() }),
    }
}

async fn testar_chave(dir: String, chave: Option<String>) -> Result<CofreTeste, String> {
    let digitada = chave.map(|c| c.trim().to_string()).filter(|c| !c.is_empty());
    let resolvida = match digitada {
        Some(c) => c,
        None => {
            let guardada = no_cofre(move || testar_chave_guardada_com(&dir, status_do_cofre, cofre_ler)).await;
            match chave_guardada_para_teste(guardada) {
                Ok(c) => c,
                Err(teste) => return Ok(teste),
            }
        }
    };
    let mascara_resolvida = mascara(&resolvida);
    if !chave_valida(&resolvida) {
        return Ok(CofreTeste { outcome: "shape".into(), masked: mascara_resolvida });
    }
    let outcome = sondar_zen(&resolvida).await.map(desfecho).unwrap_or("network");
    Ok(CofreTeste { outcome: outcome.into(), masked: mascara_resolvida })
}

/// O `auth.json` do OpenCode desta máquina (o `authFile` fiel): sob
/// `XDG_DATA_HOME/opencode` ou `~/.local/share/opencode`.
fn caminho_auth() -> Option<PathBuf> {
    let dados = match std::env::var_os("XDG_DATA_HOME").filter(|v| !v.is_empty()) {
        Some(xdg) => PathBuf::from(xdg),
        None => std::env::home_dir()
            .filter(|casa| !casa.as_os_str().is_empty())?
            .join(".local")
            .join("share"),
    };
    Some(dados.join("opencode").join("auth.json"))
}

/// O caminho como a tela mostra (o `displayPath` fiel: a pasta pessoal vira `~`).
fn caminho_auth_tela(caminho: &Path) -> String {
    let texto = caminho.to_string_lossy();
    if let Some(casa) = std::env::home_dir().filter(|casa| !casa.as_os_str().is_empty()) {
        if let Some(relativo) = texto.strip_prefix(casa.to_string_lossy().as_ref()) {
            return format!("~{relativo}");
        }
    }
    texto.into_owned()
}

/// O que a tela lê sobre o `auth.json`: existe?, e o caminho para mostrar.
#[derive(Debug, Serialize)]
pub struct AuthInfo {
    pub exists: bool,
    pub display: String,
}

#[tauri::command]
pub fn casca_auth_info() -> AuthInfo {
    match caminho_auth() {
        Some(caminho) => AuthInfo {
            exists: caminho.is_file(),
            display: caminho_auth_tela(&caminho),
        },
        None => AuthInfo {
            exists: false,
            display: String::new(),
        },
    }
}

/// O desfecho de usar o auth.json, já com a chave do catálogo.
#[derive(Debug, Serialize)]
pub struct AuthUso {
    pub ok: bool,
    pub outcome: String,
    pub message: String,
    pub masked: String,
    /// Código do erro de leitura (ENOENT/EACCES) para o log fiel
    /// (`error.code || 'ilegível'`); vazio quando não há código.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub code: String,
}

fn mensagem_desfecho(outcome: &str) -> &'static str {
    match outcome {
        "ok" => "freeModels.test.ok",
        "invalid" => "freeModels.test.invalid",
        "billing" => "freeModels.test.billing",
        "network" => "freeModels.test.network",
        "shape" => "freeModels.test.shape",
        "authFile" => "freeModels.authFile.unreadable",
        "noKey" => "freeModels.authFile.noKey",
        "vault" => "freeModels.save.noVault",
        _ => "freeModels.test.unexpected",
    }
}

fn uso_falha(outcome: &str) -> AuthUso {
    uso_falha_com_codigo(outcome, "")
}

fn uso_falha_com_codigo(outcome: &str, code: &str) -> AuthUso {
    AuthUso {
        ok: false,
        outcome: outcome.to_string(),
        message: mensagem_desfecho(outcome).to_string(),
        masked: if outcome == "shape" { mascara("") } else { "••••".to_string() },
        code: code.to_string(),
    }
}

/// Usa a chave do `auth.json`: lê, testa e guarda no cofre, tudo no Rust; a chave não
/// sai daqui, nem para o shim.
#[tauri::command]
pub async fn casca_auth_usar(estado: tauri::State<'_, crate::EstadoConfig>) -> Result<AuthUso, String> {
    let dir = dir_da_casca(&estado);
    Ok(usar_auth(dir).await)
}

async fn usar_auth(dir: String) -> AuthUso {
    let Some(caminho) = caminho_auth() else {
        return uso_falha("authFile");
    };
    let texto = match no_cofre(move || {
        std::fs::read_to_string(caminho).map_err(|e| match e.kind() {
            std::io::ErrorKind::NotFound => "ENOENT".to_string(),
            std::io::ErrorKind::PermissionDenied => "EACCES".to_string(),
            _ => String::new(),
        })
    })
    .await
    {
        Ok(t) => t,
        Err(codigo) => return uso_falha_com_codigo("authFile", &codigo),
    };
    let dados: serde_json::Value = match serde_json::from_str(&texto) {
        Ok(v) => v,
        Err(_) => return uso_falha("authFile"),
    };
    let entrada = dados.get("opencode");
    let chave = entrada
        .filter(|e| e.get("type").and_then(|v| v.as_str()) == Some("api"))
        .and_then(|e| e.get("key"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if chave.is_empty() {
        return uso_falha("noKey");
    }
    if !chave_valida(&chave) {
        return uso_falha("shape");
    }
    let mascara_chave = mascara(&chave);
    let outcome = sondar_zen(&chave).await.map(desfecho).unwrap_or("network");
    if outcome != "ok" {
        return AuthUso {
            ok: false,
            outcome: outcome.to_string(),
            message: mensagem_desfecho(outcome).to_string(),
            masked: mascara_chave,
            code: String::new(),
        };
    }
    match no_cofre(move || guardar_chave_com(&dir, &chave, cofre_gravar)).await {
        Ok(()) => AuthUso {
            ok: true,
            outcome: "ok".to_string(),
            message: mensagem_desfecho("ok").to_string(),
            masked: mascara_chave,
            code: String::new(),
        },
        Err(_) => {
            let mut falha = uso_falha("vault");
            falha.masked = mascara_chave;
            falha
        }
    }
}

#[cfg(test)]
mod testes_cofre {
    use super::*;

    fn processo_do_teste(nome: &str) -> std::process::Command {
        let (_, modulo) = module_path!().split_once("::").unwrap();
        let mut filho = std::process::Command::new(std::env::current_exe().unwrap());
        filho.args(["--exact", &format!("{modulo}::{nome}")]);
        filho.env_remove("HOME").env_remove("XDG_DATA_HOME");
        filho
    }

    #[test]
    fn auth_info_perfil_sintetico() {
        const PERFIL: &str = "SUMMA_TESTE_AUTH_PERFIL";
        if let Some(perfil) = std::env::var_os(PERFIL) {
            let perfil = PathBuf::from(perfil);
            let pasta = if std::env::var_os("XDG_DATA_HOME").is_some() {
                perfil.join("xdg-data")
            } else {
                perfil.join(".local").join("share")
            };
            let arquivo = pasta.join("opencode").join("auth.json");
            let info = casca_auth_info();
            assert!(info.exists, "{info:?}");
            let relativo = arquivo.strip_prefix(perfil).unwrap();
            assert_eq!(
                info.display,
                format!("~{}{}", std::path::MAIN_SEPARATOR, relativo.display())
            );
            return;
        }

        let perfil = tempfile::tempdir().unwrap();
        let xdg = perfil.path().join("xdg-data");
        for base in [perfil.path().join(".local").join("share"), xdg.clone()] {
            let pasta = base.join("opencode");
            std::fs::create_dir_all(&pasta).unwrap();
            std::fs::write(pasta.join("auth.json"), "{}").unwrap();
        }
        for xdg_definido in [false, true] {
            let mut filho = processo_do_teste("auth_info_perfil_sintetico");
            filho.env(PERFIL, perfil.path());
            filho.env(
                if cfg!(windows) { "USERPROFILE" } else { "HOME" },
                perfil.path(),
            );
            if xdg_definido {
                filho.env("XDG_DATA_HOME", &xdg);
            }
            assert!(filho.status().unwrap().success());
        }
    }

    #[cfg(unix)]
    #[test]
    fn auth_usa_home_do_sistema_quando_home_nao_esta_definido() {
        const FILHO: &str = "SUMMA_TESTE_AUTH_SEM_HOME";
        if std::env::var_os(FILHO).is_some() {
            let casa = std::env::home_dir().expect("usuário do teste tem casa no sistema");
            let esperado = casa
                .join(".local")
                .join("share")
                .join("opencode")
                .join("auth.json");
            assert!(
                caminho_auth() == Some(esperado),
                "não usou a casa do sistema"
            );
            return;
        }
        let status = processo_do_teste("auth_usa_home_do_sistema_quando_home_nao_esta_definido")
            .env(FILHO, "1")
            .status()
            .unwrap();
        assert!(status.success());
    }

    #[test]
    fn mascara_espelha_o_nucleo() {
        assert_eq!(mascara("sk-abcdef0123456789abcd"), "sk-••••abcd");
        assert_eq!(mascara("curta"), "••••");
    }

    #[test]
    fn chave_valida_tem_tamanho_e_caracteres_do_nucleo() {
        assert!(chave_valida("sk-abcdef0123456789ab"));
        assert!(!chave_valida("sk-abcdef0123456789"));
        assert!(!chave_valida("sk-abc def0123456789ab"));
        assert!(chave_valida(&"a".repeat(200)));
        assert!(!chave_valida(&"a".repeat(201)));
    }

    #[test]
    fn desfecho_pelo_status() {
        assert_eq!(desfecho(200), "ok");
        assert_eq!(desfecho(401), "invalid");
        assert_eq!(desfecho(402), "billing");
        assert_eq!(desfecho(500), "unexpected");
    }

    #[test]
    fn cofre_sonda_zen_envia_o_bearer() {
        use std::io::{BufRead, Write};
        let servidor = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", servidor.local_addr().unwrap());
        let fake = std::thread::spawn(move || {
            let (mut conexao, _) = servidor.accept().unwrap();
            conexao.set_read_timeout(Some(Duration::from_secs(2))).unwrap();
            let cabecalhos = std::io::BufReader::new(&conexao)
                .lines()
                .map(Result::unwrap)
                .take_while(|linha| !linha.is_empty())
                .collect::<Vec<_>>();
            let resposta = if cabecalhos[0] == "GET /inference/v1/models HTTP/1.1"
                && cabecalhos.iter().filter_map(|linha| linha.split_once(':')).any(|(nome, valor)| {
                    nome.eq_ignore_ascii_case("Authorization") && valor.trim() == "Bearer chave-sintetica"
                })
            {
                "200 OK"
            } else {
                "401 Unauthorized"
            };
            write!(conexao, "HTTP/1.1 {resposta}\r\nContent-Length: 0\r\n\r\n").unwrap();
        });
        let url = format!("{base}/inference/v1/models");
        assert_eq!(tauri::async_runtime::block_on(sondar_zen_em(&url, "chave-sintetica")), Some(200));
        fake.join().unwrap();
    }

    #[test]
    fn status_erro_nao_finge_chave_legivel() {
        let erro = status_de_existe(Err("cofre indisponível nesta plataforma".into()));
        assert!(
            !erro.saved && !erro.readable && erro.masked.is_empty(),
            "erro do cofre não pode parecer chave salva/legível como a fiel nunca produz: {erro:?}"
        );
        let salvo = status_de_existe(Ok(true));
        assert!(salvo.saved && salvo.readable && !salvo.masked.is_empty(), "com chave: {salvo:?}");
        let vazio = status_de_existe(Ok(false));
        assert!(!vazio.saved && !vazio.readable && vazio.masked.is_empty(), "sem chave: {vazio:?}");
    }

    #[test]
    #[cfg(any(target_os = "windows", target_os = "linux"))]
    #[ignore = "toca o cofre do sistema; ligar com SUMMA_TESTE_COFRE_REAL=1"]
    fn cofre_real_grava_substitui_le_apaga() {
        assert_eq!(std::env::var("SUMMA_TESTE_COFRE_REAL").as_deref(), Ok("1"));
        let mut nonce = [0_u8; 16];
        getrandom::fill(&mut nonce).expect("nonce para o serviço de teste");
        let dir = format!("cofre-a3-teste-{nonce:?}");
        let outro = format!("{dir}-outro");
        let chave = "sk-teste-a3-0123456789abcd";
        let nova_chave = "sk-teste-a3-0123456789wxyz";
        assert_eq!(cofre_ler(&dir).expect("item ausente"), None);
        assert!(!status_do_cofre(&dir).expect("status do cofre real").saved);
        assert!(!cofre_apagar(&dir).expect("apagar item ausente"));

        let resultado = std::panic::catch_unwind(|| {
            cofre_gravar(&dir, chave).expect("gravar chave sintética");
            assert!(cofre_ler(&dir).expect("ler item").as_deref() == Some(chave));
            assert_eq!(cofre_ler(&outro).expect("item de outro runtime"), None);
            let salvo = status_do_cofre(&dir).expect("status do cofre real");
            assert!(salvo.saved && salvo.readable && salvo.masked == "••••");
            cofre_gravar(&dir, nova_chave).expect("substituir item");
            assert!(cofre_ler(&dir).expect("ler item substituído").as_deref() == Some(nova_chave));
            assert!(cofre_apagar(&dir).expect("apagar item"));
            assert_eq!(cofre_ler(&dir).expect("confirmar remoção"), None);
            assert!(!status_do_cofre(&dir).expect("status do cofre real").saved);
            println!("cofre_real: ausência, gravação, leitura, isolamento, substituição e remoção comprovados");
        });
        if let Err(falha) = resultado {
            let _ = cofre_apagar(&dir);
            std::panic::resume_unwind(falha);
        }
    }

    /// Prova real do FFI do Keychain (B.6, fecha a DECISÃO B.3 nº 14):
    /// grava, lê de volta, apaga — num serviço derivado de um dir de teste,
    /// nunca o da casca real. Ignorado por padrão porque toca o Keychain do
    /// usuário; ligar com SUMMA_TESTE_COFRE_REAL=1 e --ignored.
    #[test]
    #[cfg(target_os = "macos")]
    #[ignore = "toca o Keychain real; ligar com SUMMA_TESTE_COFRE_REAL=1"]
    fn cofre_real_grava_le_apaga() {
        use super::chaveiro;
        if std::env::var("SUMMA_TESTE_COFRE_REAL").as_deref() != Ok("1") {
            return;
        }
        let servico_teste = servico("cofre-teste-b6");
        let chave = "sk-teste-b6-cofre-real-0123456789abcdef";
        let _ = chaveiro::apagar(&servico_teste);
        chaveiro::gravar(&servico_teste, chave).expect("gravar no Keychain de teste");
        assert!(chaveiro::existe(&servico_teste).expect("existe após gravar"));
        assert_eq!(chaveiro::ler(&servico_teste).expect("ler").as_deref(), Some(chave));
        assert!(chaveiro::apagar(&servico_teste).expect("apagar"));
        assert!(!chaveiro::existe(&servico_teste).expect("existe após apagar"));
    }

    #[test]
    fn nome_do_cofre_segue_o_identificador_e_ainda_acha_o_antigo() {
        use super::{ou_antigo, servico, servico_antigo};
        assert!(servico("d").starts_with(concat!(env!("SUMMA_IDENTIFICADOR"), "-")));
        assert_eq!(servico_antigo("d"), servico("d").replace(env!("SUMMA_IDENTIFICADOR"), super::SERVICO_ANTIGO));
        assert_eq!(ou_antigo(None, || Ok(Some("velha"))), Ok(Some("velha")));
        assert_eq!(ou_antigo(Some("nova"), || panic!("não consulta o antigo")), Ok(Some("nova")));
    }

    fn status_falso(saved: bool, readable: bool) -> CofreStatus {
        CofreStatus {
            saved,
            readable,
            masked: if saved { "••••".to_string() } else { String::new() },
        }
    }

    fn completar_desk_log_do_teste() {
        if let Ok(mut tamanho) = crate::desklog::TAMANHO_LOG.lock() {
            *tamanho = u64::MAX;
        }
    }

    fn linhas_do_desk_log(dir: &Path) -> Vec<serde_json::Value> {
        std::fs::read_to_string(dir.join("desk.log"))
            .unwrap_or_default()
            .lines()
            .filter(|linha| !linha.trim().is_empty())
            .map(|linha| serde_json::from_str(linha).expect("linha JSON do desk.log"))
            .collect()
    }

    fn criar_marcador_do_teste(dir: &str) {
        std::fs::write(caminho_marcador(dir), b"").unwrap();
        assert!(tem_marcador_chave(dir));
    }

    #[test]
    fn chave_para_serve_grava_ilegivel_quando_cofre_recusa_leitura() {
        let pasta = tempfile::tempdir().unwrap();
        let dir = pasta.path().to_string_lossy().into_owned();
        completar_desk_log_do_teste();
        let resultado = chave_para_serve_com(
            &dir,
            |_| Ok(status_falso(true, true)),
            |_| Err("leitura recusada pelo fake".to_string()),
        );
        assert_eq!(resultado.unwrap_err(), ERRO_CHAVE_NAO_LIDA);
        let linhas = linhas_do_desk_log(pasta.path());
        assert_eq!(linhas.len(), 1, "{linhas:?}");
        assert_eq!(linhas[0]["area"], "opencode");
        assert_eq!(linhas[0]["level"], "info");
        assert_eq!(linhas[0]["msg"], "chave guardada ilegível: o cofre recusou a leitura");
    }

    #[test]
    fn chave_para_serve_nao_grava_sem_chave_ou_com_leitura_boa() {
        let pasta = tempfile::tempdir().unwrap();
        let dir = pasta.path().to_string_lossy().into_owned();
        completar_desk_log_do_teste();
        let mut consultou = false;
        let sem_chave = chave_para_serve_com(
            &dir,
            |_| Ok(status_falso(false, false)),
            |_| {
                consultou = true;
                Ok(None)
            },
        );
        assert_eq!(sem_chave.unwrap(), None);
        assert!(!consultou, "sem chave salva o cofre nem é lido");
        let lida = chave_para_serve_com(
            &dir,
            |_| Ok(status_falso(true, true)),
            |_| Ok(Some("sk-sintetica-0123456789abcdef".to_string())),
        );
        assert_eq!(lida.unwrap().as_deref(), Some("sk-sintetica-0123456789abcdef"));
        assert!(linhas_do_desk_log(pasta.path()).is_empty(), "leitura boa não gera linha");
    }

    #[test]
    fn chave_para_serve_grava_ilegivel_quando_item_vazio() {
        for vazio in [None, Some(String::new())] {
            let pasta = tempfile::tempdir().unwrap();
            let dir = pasta.path().to_string_lossy().into_owned();
            completar_desk_log_do_teste();
            let resultado = chave_para_serve_com(
                &dir,
                |_| Ok(status_falso(true, true)),
                |_| Ok(vazio),
            );
            assert_eq!(resultado.unwrap_err(), ERRO_CHAVE_NAO_LIDA);
            let linhas = linhas_do_desk_log(pasta.path());
            assert_eq!(linhas.len(), 1, "{linhas:?}");
            assert_eq!(linhas[0]["area"], "opencode");
            assert_eq!(linhas[0]["level"], "info");
            assert_eq!(linhas[0]["msg"], "chave guardada ilegível: o cofre recusou a leitura");
        }
    }

    #[test]
    fn chave_para_serve_grava_nao_lida_quando_cofre_indisponivel() {
        let pasta = tempfile::tempdir().unwrap();
        let dir = pasta.path().to_string_lossy().into_owned();
        completar_desk_log_do_teste();
        criar_marcador_do_teste(&dir);
        let mut consultou = false;
        let resultado = chave_para_serve_com(
            &dir,
            |_| Err("cofre indisponível no fake".to_string()),
            |_| {
                consultou = true;
                Ok(None)
            },
        );
        assert_eq!(resultado.unwrap_err(), ERRO_CHAVE_NAO_LIDA);
        assert!(!consultou, "cofre indisponível não chega a ler");
        assert!(tem_marcador_chave(&dir), "marcador fica com a chave salva");
        let linhas = linhas_do_desk_log(pasta.path());
        assert_eq!(linhas.len(), 1, "{linhas:?}");
        assert_eq!(linhas[0]["area"], "opencode");
        assert_eq!(linhas[0]["level"], "info");
        assert_eq!(linhas[0]["msg"], "chave guardada não lida: cofre indisponível");
    }

    #[test]
    fn cofre_indisponivel_sem_marcador_sobe_sem_chave_no_serve() {
        let pasta = tempfile::tempdir().unwrap();
        let dir = pasta.path().to_string_lossy().into_owned();
        completar_desk_log_do_teste();
        assert!(!tem_marcador_chave(&dir));
        let mut consultou = false;
        let resultado = chave_para_serve_com(
            &dir,
            |_| Err("cofre indisponível no fake".to_string()),
            |_| {
                consultou = true;
                Ok(None)
            },
        );
        assert_eq!(resultado.unwrap(), None, "sem marcador o serve sobe sem chave");
        assert!(!consultou, "cofre indisponível sem marcador não lê");
        assert!(linhas_do_desk_log(pasta.path()).is_empty(), "nenhuma linha de chave guardada");
    }

    #[test]
    fn teste_de_chave_guardada_grava_ilegivel_quando_cofre_recusa_leitura() {
        let pasta = tempfile::tempdir().unwrap();
        let dir = pasta.path().to_string_lossy().into_owned();
        completar_desk_log_do_teste();
        let resultado = testar_chave_guardada_com(
            &dir,
            |_| Ok(status_falso(true, false)),
            |_| Err("leitura recusada pelo fake".to_string()),
        );
        assert_eq!(resultado.unwrap_err(), ERRO_CHAVE_NAO_LIDA);
        let linhas = linhas_do_desk_log(pasta.path());
        assert_eq!(linhas.len(), 1, "{linhas:?}");
        assert_eq!(linhas[0]["area"], "opencode");
        assert_eq!(linhas[0]["level"], "info");
        assert_eq!(linhas[0]["msg"], "chave guardada ilegível: o cofre recusou a leitura");
    }

    #[test]
    fn teste_de_chave_guardada_grava_ilegivel_quando_item_vazio() {
        for vazio in [None, Some(String::new())] {
            let pasta = tempfile::tempdir().unwrap();
            let dir = pasta.path().to_string_lossy().into_owned();
            completar_desk_log_do_teste();
            let resultado = testar_chave_guardada_com(
                &dir,
                |_| Ok(status_falso(true, false)),
                |_| Ok(vazio),
            );
            assert_eq!(resultado.unwrap_err(), ERRO_CHAVE_NAO_LIDA);
            let linhas = linhas_do_desk_log(pasta.path());
            assert_eq!(linhas.len(), 1, "{linhas:?}");
            assert_eq!(linhas[0]["area"], "opencode");
            assert_eq!(linhas[0]["level"], "info");
            assert_eq!(linhas[0]["msg"], "chave guardada ilegível: o cofre recusou a leitura");
        }
    }

    #[test]
    fn teste_de_chave_guardada_grava_nao_lida_quando_cofre_indisponivel() {
        let pasta = tempfile::tempdir().unwrap();
        let dir = pasta.path().to_string_lossy().into_owned();
        completar_desk_log_do_teste();
        criar_marcador_do_teste(&dir);
        let mut consultou = false;
        let resultado = testar_chave_guardada_com(
            &dir,
            |_| Err("cofre indisponível no fake".to_string()),
            |_| {
                consultou = true;
                Ok(None)
            },
        );
        assert_eq!(resultado.unwrap_err(), ERRO_CHAVE_NAO_LIDA);
        assert!(!consultou, "cofre indisponível não chega a ler");
        let linhas = linhas_do_desk_log(pasta.path());
        assert_eq!(linhas.len(), 1, "{linhas:?}");
        assert_eq!(linhas[0]["area"], "opencode");
        assert_eq!(linhas[0]["level"], "info");
        assert_eq!(linhas[0]["msg"], "chave guardada não lida: cofre indisponível");
    }

    #[test]
    fn cofre_indisponivel_sem_marcador_vira_shape_no_teste() {
        let pasta = tempfile::tempdir().unwrap();
        let dir = pasta.path().to_string_lossy().into_owned();
        completar_desk_log_do_teste();
        assert!(!tem_marcador_chave(&dir));
        let mut consultou = false;
        let guardada = testar_chave_guardada_com(
            &dir,
            |_| Err("cofre indisponível no fake".to_string()),
            |_| {
                consultou = true;
                Ok(None)
            },
        );
        assert!(!consultou, "cofre indisponível sem marcador não lê");
        let teste = chave_guardada_para_teste(guardada).unwrap_err();
        assert_eq!(teste.outcome, "shape");
        assert_eq!(teste.masked, "••••");
        assert!(linhas_do_desk_log(pasta.path()).is_empty(), "nenhuma linha de chave guardada");
    }

    #[test]
    fn teste_sem_chave_digitada_manda_ilegivel_para_unreadable_e_vazio_para_shape() {
        assert_eq!(ERRO_CHAVE_NAO_LIDA, "\u{E000}err.opencode.keyUnreadable");
        let chave = chave_guardada_para_teste(Ok(Some("sk-sintetica-0123456789abcdef".to_string())))
            .unwrap();
        assert_eq!(chave, "sk-sintetica-0123456789abcdef");
        let ilegivel = chave_guardada_para_teste(Err(ERRO_CHAVE_NAO_LIDA.to_string())).unwrap_err();
        assert_eq!(ilegivel.outcome, "unreadable");
        assert_eq!(ilegivel.masked, "••••");
        let shape = chave_guardada_para_teste(Ok(None)).unwrap_err();
        assert_eq!(shape.outcome, "shape");
        assert_eq!(shape.masked, "••••");
    }

    #[test]
    fn leitura_boa_sem_marcador_cria_marcador_vazio_sem_linha() {
        let chave = "sk-sintetica-0123456789abcdef";
        for no_serve in [true, false] {
            let pasta = tempfile::tempdir().unwrap();
            let dir = pasta.path().to_string_lossy().into_owned();
            completar_desk_log_do_teste();
            assert!(!tem_marcador_chave(&dir), "começa sem marcador");
            let lida = if no_serve {
                chave_para_serve_com(&dir, |_| Ok(status_falso(true, true)), |_| Ok(Some(chave.to_string())))
            } else {
                testar_chave_guardada_com(&dir, |_| Ok(status_falso(true, true)), |_| Ok(Some(chave.to_string())))
            };
            assert_eq!(lida.unwrap().as_deref(), Some(chave));
            assert!(tem_marcador_chave(&dir), "leitura boa sem marcador cria o marcador (serve={no_serve})");
            assert_eq!(
                std::fs::metadata(caminho_marcador(&dir)).unwrap().len(),
                0,
                "marcador com 0 byte (serve={no_serve})"
            );
            assert!(
                std::fs::read(caminho_marcador(&dir)).unwrap().is_empty(),
                "marcador vazio, sem chave/máscara/tamanho (serve={no_serve})"
            );
            assert!(
                linhas_do_desk_log(pasta.path()).is_empty(),
                "leitura boa não gera linha no desk.log (serve={no_serve})"
            );
        }
    }

    #[test]
    fn leitura_ruim_ou_status_sem_chave_nao_cria_marcador() {
        let chave = "sk-sintetica-0123456789abcdef";
        for no_serve in [true, false] {
            for vazio in [None, Some(String::new())] {
                let pasta = tempfile::tempdir().unwrap();
                let dir = pasta.path().to_string_lossy().into_owned();
                completar_desk_log_do_teste();
                let resultado = if no_serve {
                    chave_para_serve_com(&dir, |_| Ok(status_falso(true, true)), |_| Ok(vazio.clone()))
                } else {
                    testar_chave_guardada_com(&dir, |_| Ok(status_falso(true, true)), |_| Ok(vazio.clone()))
                };
                assert_eq!(resultado.unwrap_err(), ERRO_CHAVE_NAO_LIDA);
                assert!(!tem_marcador_chave(&dir), "item vazio não cria marcador (serve={no_serve})");
            }
            let pasta = tempfile::tempdir().unwrap();
            let dir = pasta.path().to_string_lossy().into_owned();
            completar_desk_log_do_teste();
            let resultado = if no_serve {
                chave_para_serve_com(&dir, |_| Ok(status_falso(true, true)), |_| Err("leitura recusada".into()))
            } else {
                testar_chave_guardada_com(&dir, |_| Ok(status_falso(true, true)), |_| Err("leitura recusada".into()))
            };
            assert_eq!(resultado.unwrap_err(), ERRO_CHAVE_NAO_LIDA);
            assert!(!tem_marcador_chave(&dir), "erro de leitura não cria marcador (serve={no_serve})");

            let pasta = tempfile::tempdir().unwrap();
            let dir = pasta.path().to_string_lossy().into_owned();
            completar_desk_log_do_teste();
            let resultado = if no_serve {
                chave_para_serve_com(&dir, |_| Err("cofre indisponível".into()), |_| Ok(Some(chave.to_string())))
            } else {
                testar_chave_guardada_com(&dir, |_| Err("cofre indisponível".into()), |_| Ok(Some(chave.to_string())))
            };
            assert_eq!(resultado.unwrap(), None);
            assert!(!tem_marcador_chave(&dir), "status Err não cria marcador (serve={no_serve})");

            let pasta = tempfile::tempdir().unwrap();
            let dir = pasta.path().to_string_lossy().into_owned();
            completar_desk_log_do_teste();
            let resultado = if no_serve {
                chave_para_serve_com(&dir, |_| Ok(status_falso(false, false)), |_| Ok(Some(chave.to_string())))
            } else {
                testar_chave_guardada_com(&dir, |_| Ok(status_falso(false, false)), |_| Ok(Some(chave.to_string())))
            };
            assert_eq!(resultado.unwrap(), None);
            assert!(!tem_marcador_chave(&dir), "saved:false não cria marcador (serve={no_serve})");
        }
    }

    #[test]
    fn marcador_criado_na_leitura_boa_ativa_cofre_indisponivel() {
        let chave = "sk-sintetica-0123456789abcdef";
        for no_serve in [true, false] {
            let pasta = tempfile::tempdir().unwrap();
            let dir = pasta.path().to_string_lossy().into_owned();
            completar_desk_log_do_teste();
            assert!(!tem_marcador_chave(&dir));
            let lida = if no_serve {
                chave_para_serve_com(&dir, |_| Ok(status_falso(true, true)), |_| Ok(Some(chave.to_string())))
            } else {
                testar_chave_guardada_com(&dir, |_| Ok(status_falso(true, true)), |_| Ok(Some(chave.to_string())))
            };
            assert_eq!(lida.unwrap().as_deref(), Some(chave));
            assert!(tem_marcador_chave(&dir), "leitura boa criou o marcador");
            assert!(linhas_do_desk_log(pasta.path()).is_empty(), "leitura boa não gera linha");
            let mut consultou = false;
            let depois = if no_serve {
                chave_para_serve_com(&dir, |_| Err("cofre indisponível".into()), |_| {
                    consultou = true;
                    Ok(None)
                })
            } else {
                testar_chave_guardada_com(&dir, |_| Err("cofre indisponível".into()), |_| {
                    consultou = true;
                    Ok(None)
                })
            };
            assert_eq!(depois.as_ref().unwrap_err(), ERRO_CHAVE_NAO_LIDA, "serve={no_serve}");
            assert!(!consultou, "cofre indisponível não lê (serve={no_serve})");
            if !no_serve {
                let teste = chave_guardada_para_teste(depois).unwrap_err();
                assert_eq!(teste.outcome, "unreadable");
                assert_eq!(teste.masked, "••••");
            }
            let linhas = linhas_do_desk_log(pasta.path());
            assert_eq!(linhas.len(), 1, "{linhas:?}");
            assert_eq!(linhas[0]["area"], "opencode");
            assert_eq!(linhas[0]["level"], "info");
            assert_eq!(linhas[0]["msg"], "chave guardada não lida: cofre indisponível");
        }
    }

    /// A chave nunca vai ao `desk.log`, ao erro devolvido nem ao marcador:
    /// nem lida com sucesso, nem item vazio, nem quando a recusa/
    /// indisponibilidade traz a chave dentro do texto do erro.
    #[test]
    fn desk_log_nunca_traz_a_chave_guardada() {
        let pasta = tempfile::tempdir().unwrap();
        let dir = pasta.path().to_string_lossy().into_owned();
        completar_desk_log_do_teste();
        let chave = "sk-sintetica-0123456789abcdef";
        let marcador = caminho_marcador(&dir);
        assert!(!marcador.exists());
        guardar_chave_com(&dir, chave, |_, _| Ok(())).unwrap();
        assert!(marcador.exists(), "marcador criado depois de gravar");
        let bytes_marcador = std::fs::read(&marcador).unwrap();
        assert!(bytes_marcador.is_empty(), "marcador sem chave, máscara ou tamanho");
        assert_eq!(std::fs::metadata(&marcador).unwrap().len(), 0);
        let mut erros: Vec<String> = Vec::new();
        let boa = |_: &str| Ok(Some(chave.to_string()));
        let _ = chave_para_serve_com(&dir, |_| Ok(status_falso(true, true)), boa);
        let _ = testar_chave_guardada_com(&dir, |_| Ok(status_falso(true, true)), boa);
        assert!(linhas_do_desk_log(pasta.path()).is_empty(), "leitura boa não gera linha");
        erros.push(chave_para_serve_com(&dir, |_| Ok(status_falso(true, true)), |_| Err(format!("leitura recusada do item {chave}"))).unwrap_err());
        erros.push(testar_chave_guardada_com(&dir, |_| Ok(status_falso(true, false)), |_| Err(format!("leitura recusada do item {chave}"))).unwrap_err());
        for vazio in [None, Some(String::new())] {
            erros.push(chave_para_serve_com(&dir, |_| Ok(status_falso(true, true)), |_| Ok(vazio.clone())).unwrap_err());
            erros.push(testar_chave_guardada_com(&dir, |_| Ok(status_falso(true, false)), |_| Ok(vazio)).unwrap_err());
        }
        erros.push(chave_para_serve_com(&dir, |_| Err(format!("cofre indisponível: {chave}")), |_| Ok(None)).unwrap_err());
        erros.push(testar_chave_guardada_com(&dir, |_| Err(format!("cofre indisponível: {chave}")), |_| Ok(None)).unwrap_err());
        let bruto = std::fs::read_to_string(pasta.path().join("desk.log")).unwrap();
        println!("desk.log gravado:\n{bruto}");
        let linhas = linhas_do_desk_log(pasta.path());
        assert_eq!(linhas.len(), 8, "uma linha por recusa, item vazio e indisponível");
        for linha in &linhas {
            assert_eq!(linha["area"], "opencode");
            assert_eq!(linha["level"], "info");
        }
        let marcador_texto = String::from_utf8_lossy(&bytes_marcador).into_owned();
        for trecho in [chave, "sintetica", "0123456789", "sk-"] {
            assert!(!bruto.contains(trecho), "desk.log contém {trecho:?}: {bruto}");
            assert!(!marcador_texto.contains(trecho), "marcador contém {trecho:?}");
            for erro in &erros {
                assert!(!erro.contains(trecho), "erro devolvido contém {trecho:?}: {erro}");
            }
        }
        let pasta2 = tempfile::tempdir().unwrap();
        let dir2 = pasta2.path().to_string_lossy().into_owned();
        completar_desk_log_do_teste();
        assert!(!tem_marcador_chave(&dir2), "começa sem marcador");
        chave_para_serve_com(&dir2, |_| Ok(status_falso(true, true)), boa).unwrap();
        testar_chave_guardada_com(&dir2, |_| Ok(status_falso(true, true)), boa).unwrap();
        assert!(tem_marcador_chave(&dir2), "leitura boa criou o marcador");
        let bytes_marcador2 = std::fs::read(caminho_marcador(&dir2)).unwrap();
        assert!(bytes_marcador2.is_empty(), "marcador da leitura vazia, sem chave/máscara/tamanho");
        assert!(
            linhas_do_desk_log(pasta2.path()).is_empty(),
            "leitura boa sem marcador não gera linha no desk.log"
        );
    }

    #[test]
    fn marcador_criado_depois_de_gravar_com_sucesso_e_sempre_vazio() {
        let pasta = tempfile::tempdir().unwrap();
        let dir = pasta.path().to_string_lossy().into_owned();
        let marcador = caminho_marcador(&dir);
        assert!(!marcador.exists());
        let mut gravou = false;
        guardar_chave_com(&dir, "sk-sintetica-0123456789abcdef", |_, _| {
            gravou = true;
            assert!(!marcador.exists(), "marcador nasce só depois de gravar");
            Ok(())
        })
        .unwrap();
        assert!(gravou);
        assert!(marcador.exists(), "marcador criado após gravar");
        assert_eq!(std::fs::metadata(&marcador).unwrap().len(), 0, "marcador tem 0 byte");
        assert!(std::fs::read(&marcador).unwrap().is_empty(), "marcador vazio, sem chave/máscara/tamanho");
        std::fs::write(&marcador, b"lixo").unwrap();
        guardar_chave_com(&dir, "sk-sintetica-0123456789abcdef", |_, _| Ok(())).unwrap();
        assert_eq!(std::fs::metadata(&marcador).unwrap().len(), 0, "marcador sempre com 0 byte");
    }

    #[test]
    fn falha_ao_gravar_nao_cria_marcador() {
        let pasta = tempfile::tempdir().unwrap();
        let dir = pasta.path().to_string_lossy().into_owned();
        let erro = guardar_chave_com(&dir, "sk-sintetica-0123456789abcdef", |_, _| Err("gravar recusado".into()))
            .unwrap_err();
        assert_eq!(erro, "gravar recusado");
        assert!(!tem_marcador_chave(&dir), "sem chave salva, sem marcador");
    }

    #[test]
    fn gravar_chave_no_cofre_devolve_outcome_estavel_e_nao_vaza_chave_nem_erro() {
        let chave = "sk-sintetica-0123456789abcdef";
        let pasta = tempfile::tempdir().unwrap();
        let dir = pasta.path().to_string_lossy().into_owned();
        let ok = gravar_chave_no_cofre(&dir, chave, |_, _| Ok(()));
        assert_eq!(
            ok,
            CofreGravacao { outcome: "ok".into(), masked: "sk-••••cdef".into() }
        );
        assert!(tem_marcador_chave(&dir), "gravação boa cria o marcador");

        let pasta = tempfile::tempdir().unwrap();
        let dir = pasta.path().to_string_lossy().into_owned();
        let recusa = gravar_chave_no_cofre(&dir, chave, |_, _| {
            Err(format!("SecItemAdd devolveu -25308 com {chave}"))
        });
        assert_eq!(
            recusa,
            CofreGravacao { outcome: "vaultUnavailable".into(), masked: "sk-••••cdef".into() }
        );
        assert!(!tem_marcador_chave(&dir), "recusa do cofre não cria marcador");
        assert_eq!(
            serde_json::to_value(&recusa).unwrap(),
            serde_json::json!({"outcome": "vaultUnavailable", "masked": "sk-••••cdef"})
        );
        let json = serde_json::to_string(&recusa).unwrap();
        assert!(!json.contains(chave), "chave fora do desfecho: {json}");
        assert!(!json.contains("SecItemAdd") && !json.contains("-25308"), "erro do keyring fora do desfecho: {json}");
    }

    #[test]
    fn gravar_chave_no_cofre_vazia_ou_longa_vira_bad_key_sem_chamar_o_keyring() {
        let pasta = tempfile::tempdir().unwrap();
        let dir = pasta.path().to_string_lossy().into_owned();
        for entrada in ["", "   ", &"x".repeat(401)] {
            let mut tocou = false;
            let resultado = gravar_chave_no_cofre(&dir, entrada, |_, _| {
                tocou = true;
                Ok(())
            });
            assert_eq!(
                resultado,
                CofreGravacao { outcome: "badKey".into(), masked: "••••".into() },
                "entrada de {} bytes",
                entrada.len()
            );
            assert!(!tocou, "chave inválida/vazia não chega ao keyring");
        }
        assert!(!tem_marcador_chave(&dir), "badKey não cria marcador");
        let mut tocou = false;
        let valida = gravar_chave_no_cofre(&dir, &"a".repeat(400), |_, _| {
            tocou = true;
            Ok(())
        });
        assert_eq!(valida.outcome, "ok");
        assert!(tocou, "o teto de 400 bytes ainda grava");
    }

    #[test]
    fn gravar_chave_com_cofre_falha_da_tarefa_vira_vault_unavailable() {
        let pasta = tempfile::tempdir().unwrap();
        let dir = pasta.path().to_string_lossy().into_owned();
        let resultado = tauri::async_runtime::block_on(gravar_chave_com_cofre(
            dir,
            "sk-sintetica-0123456789abcdef".to_string(),
            |_, _| panic!("falha sintética do keyring"),
        ));
        assert_eq!(
            resultado,
            CofreGravacao { outcome: "vaultUnavailable".into(), masked: "sk-••••cdef".into() }
        );
    }

    #[test]
    fn falha_ao_criar_marcador_nao_desfaz_chave_salva() {
        let pasta = tempfile::tempdir().unwrap();
        let dir = pasta.path().join("sem-pasta");
        let dir = dir.to_string_lossy().into_owned();
        let mut gravou = false;
        guardar_chave_com(&dir, "sk-sintetica-0123456789abcdef", |_, _| {
            gravou = true;
            Ok(())
        })
        .unwrap();
        assert!(gravou);
        assert!(!tem_marcador_chave(&dir), "marcador não criado no diretório ausente");
        assert!(!pasta.path().join("desk.log").exists(), "falha do marcador não vai ao desk.log");
    }

    #[test]
    fn apagar_com_sucesso_remove_marcador() {
        for apagou in [true, false] {
            let pasta = tempfile::tempdir().unwrap();
            let dir = pasta.path().to_string_lossy().into_owned();
            criar_marcador_do_teste(&dir);
            let resultado = apagar_chave_com(&dir, |_| Ok(apagou)).unwrap();
            assert_eq!(resultado, apagou);
            assert!(!tem_marcador_chave(&dir), "apagar com sucesso remove o marcador");
        }
    }

    #[test]
    fn falha_ao_apagar_preserva_marcador() {
        let pasta = tempfile::tempdir().unwrap();
        let dir = pasta.path().to_string_lossy().into_owned();
        criar_marcador_do_teste(&dir);
        let erro = apagar_chave_com(&dir, |_| Err("cofre recusou".into())).unwrap_err();
        assert_eq!(erro, "cofre recusou");
        assert!(tem_marcador_chave(&dir), "chave pode seguir salva: marcador fica");
    }

    #[test]
    fn falha_ao_remover_marcador_nao_desfaz_apagar() {
        let pasta = tempfile::tempdir().unwrap();
        let dir = pasta.path().to_string_lossy().into_owned();
        std::fs::create_dir(caminho_marcador(&dir)).unwrap();
        let resultado = apagar_chave_com(&dir, |_| Ok(true)).unwrap();
        assert!(resultado);
        assert!(tem_marcador_chave(&dir), "falha ao remover o marcador só sai no diagnóstico");
    }

    #[test]
    fn cofre_disponivel_ignora_marcador() {
        let pasta = tempfile::tempdir().unwrap();
        let dir = pasta.path().to_string_lossy().into_owned();
        completar_desk_log_do_teste();
        criar_marcador_do_teste(&dir);
        let mut consultou = false;
        let sem_chave = chave_para_serve_com(
            &dir,
            |_| Ok(status_falso(false, false)),
            |_| {
                consultou = true;
                Ok(Some("sk-sintetica-0123456789abcdef".to_string()))
            },
        );
        assert_eq!(sem_chave.unwrap(), None, "consulta real manda: sem chave");
        assert!(!consultou, "consulta real sem chave não lê");
        let sem_chave_teste = testar_chave_guardada_com(
            &dir,
            |_| Ok(status_falso(false, false)),
            |_| {
                consultou = true;
                Ok(Some("sk-sintetica-0123456789abcdef".to_string()))
            },
        );
        assert_eq!(sem_chave_teste.unwrap(), None);
        assert!(!consultou, "consulta real sem chave não lê no teste");
        assert!(linhas_do_desk_log(pasta.path()).is_empty(), "consulta real disponível não gera linha");

        let pasta2 = tempfile::tempdir().unwrap();
        let dir2 = pasta2.path().to_string_lossy().into_owned();
        completar_desk_log_do_teste();
        assert!(!tem_marcador_chave(&dir2));
        let com_chave = chave_para_serve_com(
            &dir2,
            |_| Ok(status_falso(true, true)),
            |_| Ok(Some("sk-sintetica-0123456789abcdef".to_string())),
        );
        assert_eq!(com_chave.unwrap().as_deref(), Some("sk-sintetica-0123456789abcdef"));
        let com_chave_teste = testar_chave_guardada_com(
            &dir2,
            |_| Ok(status_falso(true, true)),
            |_| Ok(Some("sk-sintetica-0123456789abcdef".to_string())),
        );
        assert_eq!(com_chave_teste.unwrap().as_deref(), Some("sk-sintetica-0123456789abcdef"));
        assert!(linhas_do_desk_log(pasta2.path()).is_empty(), "consulta real disponível com chave não gera linha");
    }

    #[test]
    fn teste_de_chave_guardada_nao_grava_sem_item_ou_quando_le() {
        let pasta = tempfile::tempdir().unwrap();
        let dir = pasta.path().to_string_lossy().into_owned();
        completar_desk_log_do_teste();
        let mut consultou = false;
        let sem_item = testar_chave_guardada_com(
            &dir,
            |_| Ok(status_falso(false, false)),
            |_| {
                consultou = true;
                Ok(None)
            },
        );
        assert_eq!(sem_item.unwrap(), None);
        assert!(!consultou, "sem registro o cofre nem é lido");
        let lida = testar_chave_guardada_com(
            &dir,
            |_| Ok(status_falso(true, true)),
            |_| Ok(Some("sk-sintetica-0123456789abcdef".to_string())),
        );
        assert_eq!(lida.unwrap().as_deref(), Some("sk-sintetica-0123456789abcdef"));
        assert!(linhas_do_desk_log(pasta.path()).is_empty(), "sem item salvo ou leitura boa não gera linha");
    }
}
