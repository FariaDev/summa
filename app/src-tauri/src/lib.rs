//! Protótipo Tauri 2 da fatia da Summa (fase 0).
//!
//! O Rust deste protótipo só faz a fronteira que o main do Electron fazia
//! para a fatia: ler os bytes do PDF (`ler_pdf`, o `readPDF` do preload),
//! guardar a configuração de partida (`--pdf`, `SUMMA_NATIVO_*`) e imprimir
//! os eventos do contrato de medição no stdout. Todo o renderer é webview.

/// `eprintln!` de diagnóstico: só sai com `SUMMA_NATIVO_DEBUG=1` (mesma
/// flag de `desklog::debug_ligado`, que liga `config.debug` e
/// `window.__SUMMA_DEBUG__` no renderer). Exceção: os `[atualizador]` de
/// `lib.rs` espelham o harness do atualizador e não passam por aqui.
macro_rules! diag {
    ($($arg:tt)*) => {
        if $crate::desklog::debug_ligado() {
            eprintln!($($arg)*);
        }
    };
}

mod abrir_so;
mod adocao;
mod area_transferencia;
mod ambitus;
mod aparencia;
#[cfg(target_os = "linux")]
mod atalho_linux;
mod atualizacao_segura;
mod aviso_abertura;
mod barra_titulo;
mod boot_recusado;
mod caderno_fundo;
mod cadernos;
mod caminho;
mod chatpdf;
mod concessoes;
mod confirmacao_nativa;
mod copia;
mod copiacria;
mod pacote;
mod restauracao;
mod cofre;
mod conferir;
mod config;
mod config_corrompida;
mod anexos_conversa;
mod conversas;
mod estudo;
mod executaveis;
#[cfg(target_os = "macos")]
mod encerrar_macos;
mod fechamento;
mod primeira_abertura;
mod atividade_loja;
mod lateral;
mod legado;
mod desklog;
mod dialogo_pagina;
mod geometria;
mod ggb;
mod ggb_cache;
mod ggb_consentimento;
mod ggb_pack;
mod impressao;
mod impressao_documentos;
mod isolamento_webview;
#[cfg(target_os = "linux")]
mod placa_video;
mod janela;
mod janela_copia;
mod zipmin;
mod livre;
mod menu;
mod material_pdf;
mod medicao;
mod memoria_webview;
mod mesa;
mod mesa_mcp;
mod mesa_mcp_http;
mod midia;
mod midia_registro;
mod migracao;
mod migracao_coleta;
mod migracao_lojas;
mod migracao_reescrita;
mod monitores;
mod notificacao;
mod notificacao_linux;
mod processo;
mod protocolo_custom;
mod promocao;
mod prova_envs;
mod promocao_alvos;
mod promocao_diario;
mod pending;
mod phone;
mod relato;
#[cfg(any(feature = "prova-relogio", debug_assertions))]
mod relogio_prova;
mod remetente;
#[cfg(test)]
mod fora_da_principal_testes;
#[cfg(test)]
mod acl_janelas_testes;
mod retomada;
mod sobre;
mod texto_js;
mod tutor;
mod tutor_acl;
mod opencode_config;
mod opencode_dono_hora;
mod opencode_orfaos;
mod opencode_instalar;
mod opencode_processo;
mod opencode_processo_so;
#[cfg(unix)]
mod opencode_sinais;
#[cfg(windows)]
mod processo_tarefa;
mod vista;

use serde::Serialize;
use std::io::Write;
use std::sync::Mutex;
use tauri::State;

/// Configuração de partida lida uma vez dos argumentos e do ambiente.
/// Contrato de `summa-nativo/REGRAS.md`: `--pdf <caminho>`,
/// `SUMMA_NATIVO_MEDIR=1`, `SUMMA_NATIVO_ROLAR=1`,
/// `SUMMA_NATIVO_TEMA=claro|escuro`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigInicial {
    pub pdf: Option<String>,
    pub tema: Option<String>,
    pub medir: bool,
    pub rolar: bool,
    /// Apoio de captura (documentado no README): montar estado sem UI.
    pub captura_aba: Option<String>,
    pub ir_impressa: Option<String>,
    pub buscar: Option<String>,
    /// Harness do updater (A.4 teste / B.10 produção): liga check/update no
    /// boot. Só tem efeito no build com a feature `atualizador` (o
    /// `atualizador-teste` a liga por dependência, com overlay de teste).
    pub atualizador_teste: bool,
    pub atualizar_instalar: bool,
    /// Qual build do updater este binário é ("producao", "teste" ou
    /// "nenhum"), para o espelho do harness distinguir os dois caminhos.
    pub atualizador_build: String,
    /// Versão do bundle em execução, preenchida por `config_inicial` via
    /// AppHandle (o `getVersion` JS exigiria permissão `core:app`, que este
    /// app sem capabilities não concede — ver updater-teste/).
    pub versao_app: String,
    pub debug: bool,
    /// Autoteste explícito do Caderno (`SUMMA_NATIVO_AUTOTESTE_CADERNO=1`):
    /// o shim só clica `#review-tab` e publica `desk.caderno.boot` com este
    /// sinal, `debug` e o relógio de prova congelado. Ausente ou valor
    /// diferente de `1` mantém produção e os demais casos sem o autoteste.
    pub autoteste_caderno: bool,
    /// R16 (transferência): a casca real (`casca.html`) é o default do
    /// binário; só `SUMMA_NATIVO_CASCA=0` explícito abre a página-calço
    /// da fase 0.
    pub casca_real: bool,
    /// Pasta da config da casca (R16: a de produção por default;
    /// `SUMMA_NATIVO_CASCA_DIR` isola nas provas).
    pub casca_dir: String,
    /// B.6: idioma de interface guardado no estado isolado, para o redirect
    /// à casca nascer já no idioma certo (o `--mesa-language` do preload
    /// fiel); `None` sem estado guardado.
    pub idioma_salvo: Option<String>,
    /// B.11 menus/i18n P2-5: idioma resolvido (salvo > sistema, o
    /// `resolveUi` fiel) sempre presente, para o redirect montar o
    /// `?lang=` também no virgem — sem ele, o virgem em sistema `en`
    /// pintava os fallbacks PT antes do catálogo (sem `i18n-pending`).
    pub idioma_resolvido: String,
}

/// Nome da pasta própria de dados do porte, ao lado da antiga nos
/// três sistemas — a 1.5.3 segue dona de `Mesa de Estudos` e o porte
/// só grava na cópia (ver `migracao.rs`).
const PASTA_DE_DADOS: &str = "Summa Nativo";

/// Nome da pasta de dados da 1.5.3 (o `LEGACY_DATA_FOLDER` fiel de
/// `desk/user-data.cjs`): origem da cópia da primeira abertura.
const PASTA_DE_DADOS_153: &str = "Mesa de Estudos";

/// A pasta de dados com o nome dado: `SUMMA_NATIVO_CASCA_DIR` (não
/// vazia) manda quando `env_dir` vem; sem ela, a base de produção da
/// plataforma — a mesma conta de `defaultUserDataDirectory` da 1.5.3
/// (macOS `Library/Application Support`, Windows `%APPDATA%`, demais
/// `XDG_CONFIG_HOME` ou `.config`). Pura para provar os dois defaults
/// sem tocar no ambiente do processo.
fn dir_casca_com_nome(
    env_dir: Option<String>,
    casa: Option<String>,
    appdata: Option<String>,
    xdg_config: Option<String>,
    so: &str,
    nome_pasta: &str,
) -> String {
    if let Some(dir) = env_dir.filter(|v| !v.trim().is_empty()) {
        return dir;
    }
    let casa = casa.filter(|v| !v.trim().is_empty()).unwrap_or_else(|| "/tmp".to_string());
    let base = match so {
        "macos" => std::path::PathBuf::from(casa).join("Library/Application Support"),
        "windows" => appdata
            .filter(|v| !v.trim().is_empty())
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|| std::path::PathBuf::from(casa).join("AppData/Roaming")),
        _ => xdg_config
            .filter(|v| !v.trim().is_empty())
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|| std::path::PathBuf::from(casa).join(".config")),
    };
    base.join(nome_pasta).to_string_lossy().into_owned()
}

/// Pasta própria do porte (`Summa Nativo`); a env manda quando presente.
pub(crate) fn dir_casca_de(
    env_dir: Option<String>,
    casa: Option<String>,
    appdata: Option<String>,
    xdg_config: Option<String>,
    so: &str,
) -> String {
    dir_casca_com_nome(env_dir, casa, appdata, xdg_config, so, PASTA_DE_DADOS)
}

/// Pasta efetiva da 1.5.3 (`Mesa de Estudos`), mesma base da própria.
pub(crate) fn dir_legado_de(
    casa: Option<String>,
    appdata: Option<String>,
    xdg_config: Option<String>,
    so: &str,
) -> String {
    dir_casca_com_nome(None, casa, appdata, xdg_config, so, PASTA_DE_DADOS_153)
}

/// Pasta da casca sem criar nada em disco: para os usos anteriores à
/// migração da primeira abertura (que roda no setup; falha não pode
/// deixar a pasta do porte criada no caminho).
pub(crate) fn dir_casca_sem_criar() -> String {
    dir_casca_de(
        std::env::var("SUMMA_NATIVO_CASCA_DIR").ok(),
        std::env::var("HOME").ok(),
        std::env::var("APPDATA").ok(),
        std::env::var("XDG_CONFIG_HOME").ok(),
        std::env::consts::OS,
    )
}

/// Pasta da casca: `SUMMA_NATIVO_CASCA_DIR` ou a pasta própria do porte.
/// Criada se não existir. Getter puro: a migração da primeira abertura
/// roda uma única vez no setup (`migrar_pasta_propria_uma_vez`), não aqui.
fn dir_casca() -> String {
    let dir = dir_casca_sem_criar();
    let _ = std::fs::create_dir_all(&dir);
    dir
}

/// O idioma guardado na 1.5.3. A janela nasce antes da migração: sem isto, quem
/// usava em inglês abria a primeira vez no idioma do sistema.
fn idioma_da_versao_anterior(mesa: &std::path::Path) -> Option<String> {
    let texto = config::ler_texto_com_retry(&migracao::runtime_da_mesa(mesa).join("desk.json")).ok()?;
    idioma_salvo_do_valor(serde_json::from_str::<serde_json::Value>(&texto).ok().as_ref())
}

/// O tema guardado na 1.5.3, para a janela da cópia.
fn tema_da_versao_anterior() -> String {
    let estado = pastas_da_migracao().and_then(|(_, origem)| {
        let texto = config::ler_texto_com_retry(
            &migracao::runtime_da_mesa(std::path::Path::new(&origem)).join("desk.json")).ok()?;
        serde_json::from_str::<serde_json::Value>(&texto).ok()
    });
    aparencia::tema_do_boot_valor(estado.as_ref(), None)
}

/// O idioma da URL da primeira página: o guardado aqui; na primeira abertura, o da 1.5.3.
fn idioma_da_primeira_pagina(salvo: Option<&str>, resolvido: &str, tem_estado: bool) -> String {
    let pasta_escolhida = std::env::var("SUMMA_NATIVO_CASCA_DIR").is_ok_and(|v| !v.trim().is_empty());
    if salvo.is_some() || tem_estado || pasta_escolhida {
        return resolvido.to_string();
    }
    let origem = dir_legado_de(
        std::env::var("HOME").ok(),
        std::env::var("APPDATA").ok(),
        std::env::var("XDG_CONFIG_HOME").ok(),
        std::env::consts::OS,
    );
    idioma_da_versao_anterior(std::path::Path::new(&origem)).unwrap_or_else(|| resolvido.to_string())
}

/// Destino e origem da cópia da primeira abertura; com a pasta escolhida por
/// `SUMMA_NATIVO_CASCA_DIR`, não há cópia.
fn pastas_da_migracao() -> Option<(String, String)> {
    if std::env::var("SUMMA_NATIVO_CASCA_DIR").is_ok_and(|v| !v.trim().is_empty()) {
        return None;
    }
    let (casa, appdata, xdg) = (
        std::env::var("HOME").ok(),
        std::env::var("APPDATA").ok(),
        std::env::var("XDG_CONFIG_HOME").ok(),
    );
    let destino = dir_casca_de(None, casa.clone(), appdata.clone(), xdg.clone(), std::env::consts::OS);
    Some((destino, dir_legado_de(casa, appdata, xdg, std::env::consts::OS)))
}

/// Migração da primeira abertura, uma vez só, no início do setup
/// (antes de qualquer uso da pasta): com `SUMMA_NATIVO_CASCA_DIR`
/// definida ela nunca roda. Devolve `Ok(true)` só quando arquivos foram
/// copiados da 1.5.3. Falha mostra diálogo nativo ao aluno e encerra o
/// app sem criar a pasta do porte, para não abrir vazio e nunca mais migrar.
fn migrar_pasta_propria_uma_vez(progresso: &migracao::Progresso) -> Result<bool, boot_recusado::Recusa> {
    let Some((destino, origem)) = pastas_da_migracao() else { return Ok(false) };
    match migracao::migrar_para_pasta_propria(
        std::path::Path::new(&destino), std::path::Path::new(&origem), progresso) {
        Ok(res) if !res.copiados.is_empty() => {
            diag!(
                "[summa-nativo] migração da primeira abertura: {} arquivos copiados de {} para {}",
                res.copiados.len(), origem, destino);
            Ok(true)
        }
        Ok(_) => Ok(false),
        Err(erro) => {
            eprintln!("Summa Nativo: a migração dos dados da Summa 1.5.3 falhou e nada foi copiado. {erro}");
            let idioma = idioma_da_versao_anterior(std::path::Path::new(&origem))
                .unwrap_or_else(|| idioma_resolvido_do_processo().to_string());
            Err(aviso_falha_migracao(&erro, &idioma))
        }
    }
}

/// Lojas que o porte lê em outro formato: uma vez, inclusive para quem já
/// tinha migrado antes. Roda depois da restauração interrompida: desfazê-la
/// devolveria o estado de antes da conversão, já marcada como feita.
fn converter_lojas_da_153() {
    if std::env::var("SUMMA_NATIVO_CASCA_DIR").is_ok_and(|v| !v.trim().is_empty()) {
        return;
    }
    let origem = dir_legado_de(
        std::env::var("HOME").ok(),
        std::env::var("APPDATA").ok(),
        std::env::var("XDG_CONFIG_HOME").ok(),
        std::env::consts::OS,
    );
    migracao_lojas::converter_uma_vez(
        std::path::Path::new(&dir_casca_sem_criar()), std::path::Path::new(&origem));
}

/// Diálogo nativo da falha de migração: o que houve e o que fazer,
/// no idioma escolhido na 1.5.3 (sem escolha, o do sistema), sem jargão.
fn aviso_falha_migracao(detalhe: &str, idioma: &str) -> boot_recusado::Recusa {
    let em_ingles = idioma.starts_with("en");
    let (titulo, mensagem) = if em_ingles {
        ("Summa 2: your data could not be copied",
         format!("We could not copy your data from the previous version of Summa. Nothing was deleted: \
                  your old folder is exactly as it was. Please close the previous version if it is open, \
                  check that there is free disk space, and open this app again.\n\n\
                  Technical details (in Portuguese): {detalhe}"))
    } else {
        ("Summa 2: seus dados não foram copiados",
         format!("Não conseguimos copiar seus dados da versão anterior da Summa. Nada foi apagado: \
                  sua pasta antiga continua como estava. Feche a versão anterior se ela estiver aberta, \
                  confira se há espaço em disco e abra este app de novo.\n\n{detalhe}"))
    };
    boot_recusado::Recusa {titulo, mensagem}
}

/// Restauração interrompida por queda volta ao estado anterior antes de
/// qualquer leitura da pasta; se não der, o app não abre, como na 1.5.3
/// (`boot-host.mts:69-72`).
fn recuperar_restauracao_no_boot(dir: &str) -> Result<bool, boot_recusado::Recusa> {
    match restauracao::recuperar_no_boot(std::path::Path::new(dir)) {
        Ok(0) => Ok(false),
        Ok(quantas) => {
            diag!("[backup] restaurações interrompidas desfeitas no boot: {quantas}");
            Ok(true)
        }
        Err(erro) => {
            eprintln!("[backup] a restauração interrompida não foi recuperada: {erro}");
            /* `err.restore.interrupted` do catálogo (`backup-textos.mjs`). */
            let mensagem = if idioma_resolvido_do_processo().starts_with("en") {
                "Could not recover the interrupted restore. The recovery data was kept."
            } else {
                "Não foi possível recuperar a restauração interrompida. Os dados de recuperação foram preservados."
            };
            Err(boot_recusado::Recusa {titulo: "Summa", mensagem: mensagem.to_string()})
        }
    }
}

/// Só a pasta padrão de dados é compartilhada entre aberturas.
fn trava_instancia_unica(casca_dir: Option<&str>) -> bool {
    casca_dir.is_none_or(|dir| dir.trim().is_empty())
}

struct EstadoConfig(Mutex<ConfigInicial>);

/// Valida a pasta da casca lida do estado antes de qualquer IPC de disco.
pub(crate) fn casca_dir_valido(dir: &str, comando: &str) -> Result<String, String> {
    if dir.trim().is_empty() {
        return Err(format!(
            "{comando}: recebido casca_dir {dir:?}; esperado a pasta isolada da casca configurada no host."
        ));
    }
    Ok(dir.to_string())
}

/// Lê `casca_dir` sem fallback para string vazia: lock envenenado ou pasta
/// ausente fecha o IPC com erro nomeado em vez de gravar em caminho relativo.
pub(crate) fn casca_dir_do_estado(
    estado: &State<'_, EstadoConfig>,
    comando: &str,
) -> Result<String, String> {
    let config = estado.0.lock().map_err(|_| {
        format!("{comando}: lock do EstadoConfig falhou; esperado estado íntegro com casca_dir configurado.")
    })?;
    casca_dir_valido(&config.casca_dir, comando)
}

/// `--pdf <caminho>` / `--pdf=<caminho>` dos argumentos (contrato da fase 0).
fn pdf_dos_argumentos() -> Option<String> {
    pdf_dos_argumentos_de(std::env::args().skip(1))
}

/// O `--pdf` de uma lista de argumentos já lida (costura testável sem
/// tocar no ambiente do processo; ver `test_costuras_inertes`).
fn pdf_dos_argumentos_de(args: impl Iterator<Item = String>) -> Option<String> {
    let mut pdf = None;
    let mut args = args.peekable();
    while let Some(arg) = args.next() {
        if arg == "--pdf" {
            pdf = args.next();
        } else if let Some(valor) = arg.strip_prefix("--pdf=") {
            pdf = Some(valor.to_string());
        }
    }
    pdf
}

/// A ordem do PDF de partida: a env `SUMMA_NATIVO_CASCA_PDF` (não vazia)
/// manda; senão o `--pdf` dos argumentos; senão nenhum material — a casca
/// segue vazia como na B.1. Pura para provar a inércia sem a variável.
fn resolver_pdf_casca(env_valor: Option<String>, arg_valor: Option<String>) -> Option<String> {
    env_valor
        .filter(|v| !v.trim().is_empty())
        .or(arg_valor)
}

/// PDF que a casca B.2 abre ao partir: `SUMMA_NATIVO_CASCA_PDF` ou `--pdf`.
/// Fora dessas duas vias, nenhum material — a casca segue vazia como na B.1.
pub(crate) fn pdf_da_casca() -> Option<String> {
    resolver_pdf_casca(
        prova_envs::casca_pdf(),
        pdf_dos_argumentos(),
    )
}

/// Lê e interpreta `estado.json` uma vez só (sem criar a pasta) para o boot.
fn ler_estado_json_do_dir(dir: &str) -> Option<serde_json::Value> {
    let texto = config::ler_texto_com_retry(&std::path::Path::new(dir).join("estado.json")).ok()?;
    serde_json::from_str::<serde_json::Value>(&texto).ok()
}

fn idioma_salvo_do_valor(estado: Option<&serde_json::Value>) -> Option<String> {
    let idioma = estado?.get("uiLanguage").and_then(|v| v.as_str())?;
    matches!(idioma, "pt-BR" | "en").then(|| idioma.to_string())
}

fn ler_config_inicial_com_estado(casca_dir: String, estado: Option<&serde_json::Value>) -> ConfigInicial {
    let pdf = pdf_dos_argumentos();
    let tema_bruto = prova_envs::tema();
    let idioma_salvo = idioma_salvo_do_valor(estado);
    let idioma_resolvido = resolver_idioma_ui(idioma_salvo.as_deref(), &locale_sistema_do_processo()).to_string();
    ConfigInicial {
        pdf,
        tema: tema_bruto.filter(|t| t == "claro" || t == "escuro"),
        medir: std::env::var("SUMMA_NATIVO_MEDIR").as_deref() == Ok("1"),
        rolar: prova_envs::rolar(),
        captura_aba: prova_envs::captura_aba().filter(|v| !v.is_empty()),
        ir_impressa: prova_envs::ir_impressa().filter(|v| !v.is_empty()),
        buscar: prova_envs::buscar().filter(|v| !v.is_empty()),
        atualizador_teste: prova_envs::atualizador(),
        atualizar_instalar: prova_envs::atualizar_instalar(),
        atualizador_build: ATUALIZADOR_BUILD.to_string(),
        versao_app: String::new(),
        debug: desklog::debug_ligado(),
        autoteste_caderno: autoteste_caderno_de(prova_envs::autoteste_caderno()),
        casca_real: casca_real_ligada(),
        casca_dir,
        idioma_salvo,
        idioma_resolvido,
    }
}

/// O `uiLanguage` do `estado.json` isolado, quando é um idioma conhecido
/// (`pt-BR`/`en`); qualquer outra coisa vale como não guardado.
pub(crate) fn idioma_salvo_do_estado() -> Option<String> {
    /* Leitura pura: não pode criar a pasta do porte (nem no caminho de falha
       do diálogo). */
    idioma_salvo_do_valor(ler_estado_json_do_dir(&dir_casca_sem_criar()).as_ref())
}

/// O `resolveUi` fiel (`core/language.bend`, espelhado em JS por
/// `resolverIdiomaUi`): o salvo exato manda; sem ele, o locale do sistema
/// decide — português (`pt`/`PT`/`Pt`/`pT`) vira `pt-BR`, o resto `en`.
/// Pura para os testes de virgem dos dois locales (P2-4/P2-5/P2-6).
pub(crate) fn resolver_idioma_ui(salvo: Option<&str>, locale_sistema: &str) -> &'static str {
    match salvo {
        Some("pt-BR") => "pt-BR",
        Some("en") => "en",
        _ if locale_sistema.starts_with("pt")
            || locale_sistema.starts_with("PT")
            || locale_sistema.starts_with("Pt")
            || locale_sistema.starts_with("pT") =>
        {
            "pt-BR"
        }
        _ => "en",
    }
}

/// A primeira língua preferida não vazia do SO (o `app.getLocale()` fiel
/// lê a lista de preferidas, não o locale único): sem ela, o fallback.
fn primeiro_locale_preferido(preferidas: &[String], fallback: &str) -> String {
    preferidas
        .iter()
        .find(|v| !v.trim().is_empty())
        .cloned()
        .unwrap_or_else(|| fallback.to_string())
}

/// As línguas de uma lista do Windows: textos UTF-16 seguidos, cada um
/// terminado em zero, com um zero a mais no fim (`pt-BR\0en-US\0\0`).
#[cfg(any(windows, test))]
fn linguas_da_lista_windows(lista: &[u16]) -> Vec<String> {
    lista
        .split(|&unidade| unidade == 0)
        .take_while(|lingua| !lingua.is_empty())
        .map(String::from_utf16_lossy)
        .collect()
}

/// As línguas em que o Windows mostra a interface, na ordem de preferência; é
/// a lista que o `app.getLocale()` do Electron lê.
#[cfg(windows)]
fn linguas_da_interface_windows() -> Vec<String> {
    use windows::core::PWSTR;
    use windows::Win32::Globalization::{GetUserPreferredUILanguages, MUI_LANGUAGE_NAME};
    let (mut quantas, mut tamanho) = (0u32, 0u32);
    if unsafe { GetUserPreferredUILanguages(MUI_LANGUAGE_NAME, &mut quantas, None, &mut tamanho) }.is_err() {
        return Vec::new();
    }
    let mut lista = vec![0u16; tamanho as usize];
    let lida = unsafe {
        GetUserPreferredUILanguages(MUI_LANGUAGE_NAME, &mut quantas, Some(PWSTR(lista.as_mut_ptr())), &mut tamanho)
    };
    if lida.is_err() {
        return Vec::new();
    }
    linguas_da_lista_windows(&lista)
}

/// O locale do sistema do processo (o `systemLocale` fiel:
/// `LEARNING_DESK_LOCALE` manda, senão o locale do SO). No macOS sai da
/// primeira língua preferida do Foundation (sem subprocesso); no Windows, da
/// lista de línguas da interface; no Linux, do ambiente da sessão
/// (`locale_do_ambiente`).
fn locale_sistema_do_processo() -> String {
    if let Ok(valor) = std::env::var("LEARNING_DESK_LOCALE") {
        if !valor.trim().is_empty() {
            return valor;
        }
    }
    #[cfg(target_os = "macos")]
    {
        use objc2_foundation::NSLocale;
        let preferidas: Vec<String> = NSLocale::preferredLanguages()
            .iter()
            .map(|idioma| idioma.to_string())
            .collect();
        let identificador = NSLocale::currentLocale().localeIdentifier().to_string();
        let escolhido = primeiro_locale_preferido(&preferidas, &identificador);
        if !escolhido.trim().is_empty() {
            return escolhido;
        }
    }
    #[cfg(windows)]
    {
        let escolhido = primeiro_locale_preferido(&linguas_da_interface_windows(), "");
        if !escolhido.is_empty() {
            return escolhido;
        }
    }
    locale_do_ambiente(|nome| std::env::var(nome).ok())
}

/// O idioma das mensagens numa sessão Linux, na ordem do GLib (a que o
/// `app.getLocale()` da 1.5.3 seguia): `LANGUAGE`, uma lista separada por
/// `:`, vem antes de `LC_ALL`, `LC_MESSAGES` e `LANG`.
fn locale_do_ambiente(ler: impl Fn(&str) -> Option<String>) -> String {
    if let Some(lista) = ler("LANGUAGE") {
        let primeira = lista
            .split(':')
            .map(str::trim)
            .find(|lingua| !matches!(*lingua, "" | "C" | "POSIX"));
        if let Some(lingua) = primeira {
            return lingua.to_string();
        }
    }
    ["LC_ALL", "LC_MESSAGES", "LANG"]
        .iter()
        .filter_map(|nome| ler(nome))
        .find(|valor| !valor.trim().is_empty())
        .unwrap_or_default()
}

/// O idioma da interface resolvido neste processo (salvo > sistema):
/// o que o menu inicial, os erros do Rust e o `?lang=` do redirect usam
/// desde o primeiro instante, como o `ui()` do host fiel (P2-4/P2-5/P2-6).
pub(crate) fn idioma_resolvido_do_processo() -> &'static str {
    resolver_idioma_ui(
        idioma_salvo_do_estado().as_deref(),
        &locale_sistema_do_processo(),
    )
}

/// Traduz `std::env::consts::OS` para o nome `process.platform` do Node/Electron
/// (`darwin`, `win32`, `linux`).
pub fn plataforma_node(os: &str) -> &str {
    match os {
        "macos" => "darwin",
        "windows" => "win32",
        outro => outro,
    }
}

/// Lê a config isolada da casca (B.1): pasta + `estado.json` se existir.
/// B.2: mais o PDF de partida (`pdf_da_casca`) e o `medir` do contrato.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigCasca {
    pub dir: String,
    pub estado_json: Option<String>,
    /// Plataforma real do SO no formato Node/Electron (`darwin`, `win32`, `linux`).
    pub platform: String,
    /// A pasta do usuário, para as Configurações mostrarem `~`; vazia no Windows.
    pub home: String,
    /// O `systemLocale` do processo para a casca (a mesma resolução do
    /// `app.getLocale()` fiel; varredura de locale, 14/12).
    pub system_locale: String,
    pub pdf: Option<String>,
    pub medir: bool,
    /// `SUMMA_NATIVO_DEBUG=1`: liga o espelho de teste da casca no stderr.
    pub debug: bool,
    /// O fake é um modo explícito do harness, não um pré-requisito do tutor.
    pub tutor_fake: bool,
    pub tutor_binario: String,
    pub tutor_real: bool,
    pub tutor_versao_antiga: Option<String>,
    /// B.4: pacote offline do GeoGebra presente no cache isolado (versão e
    /// hash conferidos); sem ele, o applet é o da web, como na 1.5.3.
    pub ggb_pack: bool,
    pub ggb_pack_dir: String,
    /// Apoio de prova da B.4: comando de construção executado uma vez por
    /// documento do applet quando ele fica pronto (`SUMMA_NATIVO_GGB_COMANDO`).
    pub ggb_comando: Option<String>,
    /// B.5: a captura de janela existe nesta plataforma (o mundo Rust do
    /// Conferir substitui o helper `visual-check/windows` da 1.5.3).
    pub capturar_disponivel: bool,
    /// R16: runtime virgem é o default (sem `config.json`, a primeira
    /// abertura nasce do zero como na 1.5.3); só
    /// `SUMMA_NATIVO_CASCA_VIRGEM=0` explícito o desliga.
    pub virgem: bool,
    /// B.10: o plugin do updater está compilado neste binário (feature
    /// `atualizador`); sem ela, os comandos de update recusam nomeados.
    pub atualizador_disponivel: bool,
    /// B.10: o check do boot da casca (o `scheduleUpdateCheck` fiel), que
    /// dispara `onUpdateAvailable`: sempre com a feature do atualizador; sem
    /// ela, só com `SUMMA_NATIVO_ATUALIZADOR=1`.
    pub atualizador_check: bool,
    /// B.10 (destino B.2 nº 7): `SUMMA_NATIVO_CASCA_ROLAR=1` faz o harness
    /// dirigir o scroll real do leitor da casca e emitir `rolagem_fim`.
    pub rolar_casca: bool,
    /// B.11 fatia 19: `SUMMA_NATIVO_CASCA_LIVRE=1` abre a casca direto na
    /// aba Livre (mesma costura de boot das provas), sem tocar o estado salvo.
    pub livre: bool,
}

/// Pré-aquecimento único da detecção do OpenCode no boot: roda numa thread
/// em paralelo à criação da WebView e ao parse do HTML/JS, e é consumido pela
/// primeira chamada `casca_config` (chamadas posteriores redetectam).
struct PreAquecimentoTutor(
    Mutex<Option<(String, std::sync::mpsc::Receiver<(String, Option<String>)>)>>,
);

impl PreAquecimentoTutor {
    fn vazio() -> Self {
        Self(Mutex::new(None))
    }

    fn iniciar(&self, dir: String) {
        if tutor::tutor_fake_ligado() {
            return;
        }
        let (tx, rx) = std::sync::mpsc::channel();
        let dir_thread = dir.clone();
        let criado = std::thread::Builder::new()
            .name("summa-tutor-detect".into())
            .spawn(move || {
                let binario = tutor::binario_detectado(&dir_thread);
                let versao_antiga = (!binario.is_empty())
                    .then(|| opencode_processo::versao_antiga(std::path::Path::new(&binario)))
                    .flatten();
                let _ = tx.send((binario, versao_antiga));
            });
        if criado.is_ok() {
            if let Ok(mut slot) = self.0.lock() {
                *slot = Some((dir, rx));
            }
        }
    }

    fn retirar(&self, dir: &str) -> Option<std::sync::mpsc::Receiver<(String, Option<String>)>> {
        let mut slot = self.0.lock().ok()?;
        match slot.as_ref() {
            Some((d, _)) if d == dir => slot.take().map(|(_, rx)| rx),
            _ => None,
        }
    }
}

#[tauri::command]
async fn casca_config(
    webview: tauri::Webview,
    pre_tutor: State<'_, PreAquecimentoTutor>,
) -> Result<ConfigCasca, String> {
    let da_principal = webview.label() == "principal";
    let dir = dir_casca_sem_criar();
    let pre_rx = if da_principal && !tutor::tutor_fake_ligado() {
        pre_tutor.retirar(&dir)
    } else {
        None
    };
    tauri::async_runtime::spawn_blocking(move || {
        let tutor_pre = pre_rx.and_then(|rx| rx.recv().ok());
        ler_config_casca_com_tutor(da_principal, tutor_pre)
    })
    .await
    .map_err(|e| e.to_string())
}

/// O `scheduleUpdateCheck` fiel roda em toda abertura de quem tem atualizador.
fn verifica_no_boot(com_atualizador: bool, prova: bool) -> bool {
    com_atualizador || prova
}

#[cfg(test)]
fn ler_config_casca(da_principal: bool) -> ConfigCasca {
    ler_config_casca_com_tutor(da_principal, None)
}

fn ler_config_casca_com_tutor(
    da_principal: bool,
    tutor_pre: Option<(String, Option<String>)>,
) -> ConfigCasca {
    let dir = dir_casca();
    /* M3: o ilegível vai para a cópia antes de o renderer abrir vazio; leitura
       que falha bloqueia os saves desta execução. */
    let ler_estado = if da_principal { config_corrompida::estado_para_abrir } else { config_corrompida::estado_para_ler };
    let estado_json = ler_estado(&dir)
        .inspect_err(|erro| eprintln!("[estado] {erro}"))
        .ok()
        .filter(|texto| !texto.is_empty());
    let pack_dir = ggb::diretorio_do_pack();
    let tutor_fake = tutor::tutor_fake_ligado();
    let (tutor_binario, tutor_versao_antiga) = match tutor_pre {
        Some(par) if !tutor_fake => par,
        _ => {
            let binario = tutor::binario_detectado(&dir);
            let versao_antiga = (!tutor_fake && !binario.is_empty())
                .then(|| opencode_processo::versao_antiga(std::path::Path::new(&binario)))
                .flatten();
            (binario, versao_antiga)
        }
    };
    ConfigCasca {
        dir,
        estado_json,
        platform: plataforma_node(std::env::consts::OS).to_string(),
        home: if cfg!(windows) { String::new() } else { std::env::var("HOME").unwrap_or_default() },
        system_locale: locale_sistema_do_processo(),
        pdf: pdf_da_casca(),
        medir: std::env::var("SUMMA_NATIVO_MEDIR").as_deref() == Ok("1"),
        debug: desklog::debug_ligado(),
        tutor_fake,
        tutor_real: !tutor_fake && !tutor_binario.is_empty() && tutor_versao_antiga.is_none(),
        tutor_binario,
        tutor_versao_antiga,
        ggb_pack: ggb::pack_instalado(&pack_dir),
        ggb_pack_dir: pack_dir.to_string_lossy().into_owned(),
        ggb_comando: prova_envs::ggb_comando()
            .filter(|v| !v.trim().is_empty()),
        capturar_disponivel: conferir::capturar_disponivel(),
        virgem: virgem_de(prova_envs::casca_virgem()),
        atualizador_disponivel: cfg!(feature = "atualizador"),
        atualizador_check: verifica_no_boot(cfg!(feature = "atualizador"), prova_envs::atualizador()),
        rolar_casca: prova_envs::casca_rolar(),
        livre: prova_envs::casca_livre(),
    }
}

/// Material do `openPDF` do leitor (B.2/B.6): `{name, path}` como o
/// `open-pdf` da Summa, ou `null` (renderer lê como cancelado). A ordem é
/// a do ambiente de prova: a costura do diálogo, o sintético configurado
/// das provas B.2–B.5 e, sem nenhuma das duas, o diálogo nativo de arquivo
/// (plugin do Tauri) — cada via loga a sua no stdout.
#[derive(Debug, Serialize)]
pub struct InfoPdf {
    pub name: String,
    pub path: String,
}

/// B.10: o fechamento da casca real espera o flush da UI uma vez; depois
/// desta marca o `CloseRequested` passa (ver o braço no `on_window_event`).
static FECHANDO_APOS_FLUSH: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);

/// B.11 menus/i18n P2-10: a saída foi pedida pelo menu (Sair/⌘Q), não pelo
/// fechar da janela — depois do flush, quem sai é o app inteiro (a fiel
/// fechava todas as janelas no `before-quit`), e não só a principal.
static SAINDO_PELO_MENU: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);

/// O pedido de saída precisa do flush da UI antes de valer (P2-10): só na
/// casca real, só na primeira vez — repetido, o `ExitRequested` que a
/// própria saída dispara passa direto. Pura para a matriz em teste.
fn saida_precisa_de_flush(casca_real: bool, flush_concluido: bool, teto_forcado: bool) -> bool {
    casca_real && !flush_concluido && !teto_forcado
}

/// P2-10: o teto de 3 s do `before-quit` fiel estourou sem resposta da UI;
/// a saída passa à força uma vez (o shim já tem o mesmo teto no flush).
static SAIDA_FORCADA: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);

/// Ciclo de estudo da janela principal (fiel `desk/main.cjs:184,195`):
/// minimizou vira `minimize` (o shim grava `hide`); restaurou vira `restore`
/// (o shim grava `show`). O Tauri 2 não tem evento de minimizar/restaurar,
/// então o estado sai de `is_minimized` a cada `Focused`/`Resized` da
/// principal.
static JANELA_MINIMIZADA: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);

/// Transição de minimizada -> evento do ciclo; pura para a matriz em teste.
fn ciclo_minimizada(antes: bool, minimizada: bool) -> Option<&'static str> {
    match (antes, minimizada) {
        (false, true) => Some("minimize"),
        (true, false) => Some("restore"),
        _ => None,
    }
}

/// Converte os segundos de ociosidade do SO em milissegundos; valor ausente,
/// negativo ou não finito vira `None`. Pura para teste.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn ociosidade_ms_de_segundos(segundos: f64) -> Option<u64> {
    if segundos.is_finite() && segundos >= 0.0 {
        Some((segundos * 1000.0).round() as u64)
    } else {
        None
    }
}

/// Códigos de `WM_POWERBROADCAST`/`PowerRegisterSuspendResumeNotification`
/// (os mesmos do `powerMonitor` do Electron no Windows): suspender e retomar.
const PBT_APMSUSPEND: u32 = 4;
const PBT_APMRESUMESUSPEND: u32 = 7;
const PBT_APMRESUMEAUTOMATIC: u32 = 18;

/// Evento de energia do Windows -> ciclo de estudo; pura para teste.
fn evento_power_windows(tipo: u32) -> Option<&'static str> {
    match tipo {
        PBT_APMSUSPEND => Some("suspend"),
        PBT_APMRESUMEAUTOMATIC | PBT_APMRESUMESUSPEND => Some("resume"),
        _ => None,
    }
}

/// `org.freedesktop.login1.Manager.PrepareForSleep(bool)`: `true` é "vai
/// dormir" (`suspend`), `false` é "acordou" (`resume`). Pura para teste.
fn evento_logind_preparar_dormir(vai_dormir: bool) -> Option<&'static str> {
    Some(if vai_dormir { "suspend" } else { "resume" })
}

/// Ociosidade do Windows em ms: `GetLastInputInfo` devolve `dwTime` em ticks
/// de 32 bits; o relógio (`GetTickCount64` truncado) desconta com wrap.
fn ociosidade_windows_ms(agora_ticks32: u32, ultimo_entrada_ticks32: u32) -> u64 {
    agora_ticks32.wrapping_sub(ultimo_entrada_ticks32) as u64
}

/// Emite o evento do ciclo de estudo para a janela principal; o shim o
/// escuta no canal `casca-estudo-ciclo` e a decisão (evento -> ação) mora em
/// `casca-real/estudo-ciclo.mjs`. Usado no que o WebView não avisa:
/// minimizar/restaurar, esconder/mostrar do app no macOS, suspender/acordar
/// e o freeze do fechamento.
fn emitir_ciclo_estudo<R: tauri::Runtime, E: tauri::Emitter<R>>(emissor: &E, tipo: &str) {
    let _ = emissor.emit_to(
        "principal",
        "casca-estudo-ciclo",
        serde_json::json!({"kind": tipo}),
    );
}

/// Ociosidade do sistema em ms para o teto de 120 s do batimento de estudo
/// (`desk/main.cjs:301`). `None` quando o SO não responde; o shim o trata
/// como `Infinity` (`?? Infinity`), ocioso. Roda fora da thread principal
/// porque o D-Bus/X11 podem esperar.
#[tauri::command]
async fn casca_estudo_ocioso() -> Option<u64> {
    tauri::async_runtime::spawn_blocking(ociosidade_sistema_ms)
        .await
        .ok()
        .flatten()
}

#[cfg(target_os = "macos")]
#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGEventSourceSecondsSinceLastEventType(state_id: i32, event_type: u32) -> f64;
}

#[cfg(target_os = "macos")]
fn ociosidade_sistema_ms() -> Option<u64> {
    /* kCGEventSourceStateCombinedSessionState = 0; kCGAnyInputEventType =
       0xFFFFFFFF (`CGEventSource.h`): segundos desde o último evento de
       entrada do usuário na sessão. Mesma leitura do
       `powerMonitor.getSystemIdleTime()` do Electron (main.cjs:301). */
    let segundos = unsafe { CGEventSourceSecondsSinceLastEventType(0, 0xFFFF_FFFF) };
    ociosidade_ms_de_segundos(segundos)
}

#[cfg(target_os = "windows")]
fn ociosidade_sistema_ms() -> Option<u64> {
    use windows::Win32::System::SystemInformation::GetTickCount64;
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    unsafe {
        let mut info = LASTINPUTINFO {
            cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
            dwTime: 0,
        };
        if !GetLastInputInfo(&mut info).as_bool() {
            return None;
        }
        /* Mesma leitura do `powerMonitor.getSystemIdleTime()` do Electron:
           GetLastInputInfo desconta o último evento do relógio de ticks. */
        Some(ociosidade_windows_ms(GetTickCount64() as u32, info.dwTime))
    }
}

/// Ociosidade do Linux: primeiro o `XScreenSaverQueryInfo` (X11/XWayland, a
/// via que o Electron usa no X11), depois o D-Bus da sessão (Mutter
/// IdleMonitor no GNOME/Wayland e Freedesktop ScreenSaver).
#[cfg(target_os = "linux")]
fn ociosidade_sistema_ms() -> Option<u64> {
    ociosidade_linux::x11_ms().or_else(ociosidade_linux::dbus_ms)
}

#[cfg(target_os = "linux")]
mod ociosidade_linux {
    use super::ociosidade_ms_de_segundos;
    use std::ffi::CString;
    use std::os::raw::{c_char, c_int, c_ulong, c_void};
    use std::ptr;
    use std::time::Duration;

    #[link(name = "dl")]
    extern "C" {
        fn dlopen(nome: *const c_char, flag: c_int) -> *mut c_void;
        fn dlsym(manipulador: *mut c_void, simbolo: *const c_char) -> *mut c_void;
        fn dlclose(manipulador: *mut c_void) -> c_int;
    }

    const RTLD_LAZY: c_int = 1;

    #[allow(dead_code)]
    #[repr(C)]
    struct XScreenSaverInfo {
        window: c_ulong,
        state: c_int,
        kind: c_int,
        til_or_since: c_ulong,
        idle: c_ulong,
        event_mask: c_ulong,
    }

    unsafe fn simbolo<F: Copy>(biblioteca: *mut c_void, nome: &str) -> Option<F> {
        let nome_c = CString::new(nome).ok()?;
        let ponteiro = dlsym(biblioteca, nome_c.as_ptr());
        if ponteiro.is_null() {
            None
        } else {
            Some(std::mem::transmute_copy(&ponteiro))
        }
    }

    unsafe fn consultar_x11(x11: *mut c_void, xss: *mut c_void) -> Option<u64> {
        type XOpenDisplay = unsafe extern "C" fn(*const c_char) -> *mut c_void;
        type XDefaultScreen = unsafe extern "C" fn(*mut c_void) -> c_int;
        type XRootWindow = unsafe extern "C" fn(*mut c_void, c_int) -> c_ulong;
        type XCloseDisplay = unsafe extern "C" fn(*mut c_void) -> c_int;
        type XFree = unsafe extern "C" fn(*mut c_void) -> c_int;
        type XScreenSaverAllocInfo = unsafe extern "C" fn() -> *mut XScreenSaverInfo;
        type XScreenSaverQueryInfo =
            unsafe extern "C" fn(*mut c_void, c_ulong, *mut XScreenSaverInfo) -> c_int;

        let abrir_tela: XOpenDisplay = simbolo(x11, "XOpenDisplay")?;
        let tela_padrao: XDefaultScreen = simbolo(x11, "XDefaultScreen")?;
        let janela_raiz: XRootWindow = simbolo(x11, "XRootWindow")?;
        let fechar_tela: XCloseDisplay = simbolo(x11, "XCloseDisplay")?;
        let liberar: XFree = simbolo(x11, "XFree")?;
        let alocar_info: XScreenSaverAllocInfo = simbolo(xss, "XScreenSaverAllocInfo")?;
        let consultar_info: XScreenSaverQueryInfo = simbolo(xss, "XScreenSaverQueryInfo")?;

        let tela = abrir_tela(ptr::null());
        if tela.is_null() {
            return None;
        }
        let info = alocar_info();
        if info.is_null() {
            fechar_tela(tela);
            return None;
        }
        let raiz = janela_raiz(tela, tela_padrao(tela));
        let ocioso = if consultar_info(tela, raiz, info) != 0 {
            Some((*info).idle as u64)
        } else {
            None
        };
        liberar(info as *mut c_void);
        fechar_tela(tela);
        ocioso
    }

    pub fn x11_ms() -> Option<u64> {
        let Ok(nome_x11) = CString::new("libX11.so.6") else {
            return None;
        };
        let Ok(nome_xss) = CString::new("libXss.so.1") else {
            return None;
        };
        unsafe {
            let x11 = dlopen(nome_x11.as_ptr(), RTLD_LAZY);
            if x11.is_null() {
                return None;
            }
            let xss = dlopen(nome_xss.as_ptr(), RTLD_LAZY);
            if xss.is_null() {
                dlclose(x11);
                return None;
            }
            let ocioso = consultar_x11(x11, xss);
            dlclose(xss);
            dlclose(x11);
            ocioso
        }
    }

    pub fn dbus_ms() -> Option<u64> {
        let conexao = dbus::blocking::Connection::new_session().ok()?;
        let proxy_mutter = conexao.with_proxy(
            "org.gnome.Mutter.IdleMonitor",
            "/org/gnome/Mutter/IdleMonitor/Core",
            Duration::from_millis(200),
        );
        let resposta_mutter: Result<(u64,), dbus::Error> = proxy_mutter.method_call(
            "org.gnome.Mutter.IdleMonitor",
            "GetIdletime",
            (),
        );
        if let Ok((ms,)) = resposta_mutter {
            return Some(ms);
        }
        for caminho in ["/org/freedesktop/ScreenSaver", "/ScreenSaver"] {
            let proxy = conexao.with_proxy(
                "org.freedesktop.ScreenSaver",
                caminho,
                Duration::from_millis(200),
            );
            let resposta: Result<(u32,), dbus::Error> =
                proxy.method_call("org.freedesktop.ScreenSaver", "GetSessionIdleTime", ());
            if let Ok((segundos,)) = resposta {
                if let Some(ms) = ociosidade_ms_de_segundos(segundos as f64) {
                    return Some(ms);
                }
            }
        }
        None
    }
}

#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
fn ociosidade_sistema_ms() -> Option<u64> {
    None
}

/// Observa no macOS o que o Tauri/WebView não avisa: esconder/mostrar o app
/// (`NSApplicationDidHide/UnhideNotification` -> `hide`/`show`, fiel
/// `desk/main.cjs:184,195`), minimizar/restaurar a janela principal
/// (`NSWindowDidMiniaturize/DeminiaturizeNotification` -> `minimize`/
/// `restore`) e dormir/acordar o sistema (`NSWorkspaceWillSleep/
/// DidWakeNotification` -> `suspend`/`resume`, fiel
/// `desk/main.cjs:290-294`). Usa só crates já presentes no Cargo.toml
/// (`objc2-app-kit`, `objc2-foundation`, `block2`).
#[cfg(target_os = "macos")]
fn instalar_ciclo_estudo_macos(app: tauri::AppHandle) {
    use block2::RcBlock;
    use objc2_app_kit::{
        NSApplicationDidHideNotification, NSApplicationDidUnhideNotification,
        NSWindowDidDeminiaturizeNotification, NSWindowDidMiniaturizeNotification, NSWorkspace,
        NSWorkspaceDidWakeNotification, NSWorkspaceWillSleepNotification,
    };
    use objc2_foundation::{NSNotification, NSNotificationCenter, NSNotificationName};
    use std::ptr::NonNull;
    use tauri::Manager;

    let registrar = |centro: &NSNotificationCenter, nome: &'static NSNotificationName, tipo: &'static str| {
        let app_evento = app.clone();
        let bloco = RcBlock::new(move |_notificacao: NonNull<NSNotification>| {
            emitir_ciclo_estudo(&app_evento, tipo);
        });
        let observador = unsafe {
            centro.addObserverForName_object_queue_usingBlock(Some(nome), None, None, &bloco)
        };
        /* O centro mantém o observador vivo enquanto o app roda; descartar o
           token o removeria. São poucos observadores por processo. */
        std::mem::forget(observador);
    };

    let centro_app = NSNotificationCenter::defaultCenter();
    registrar(
        &centro_app,
        unsafe { NSApplicationDidHideNotification },
        "hide",
    );
    registrar(
        &centro_app,
        unsafe { NSApplicationDidUnhideNotification },
        "show",
    );
    /* Minimizar/restaurar pela notificação da própria NSWindow principal:
       pega também o gesto em janela sem foco, que não gera `Focused` no
       Tauri. O evento de foco/tamanho em `on_window_event` segue valendo
       para as outras plataformas; o decidor no shim deduplica os dois. */
    if let Some(ponteiro) = app
        .get_webview_window("principal")
        .and_then(|janela| janela.ns_window().ok())
        .map(|ponteiro| ponteiro as usize)
    {
        let registrar_janela = |nome: &'static NSNotificationName, tipo: &'static str| {
            let app_evento = app.clone();
            let bloco = RcBlock::new(move |notificacao: NonNull<NSNotification>| {
                let notificacao = unsafe { notificacao.as_ref() };
                let do_principal = notificacao
                    .object()
                    .map(|objeto| (&*objeto as *const objc2::runtime::AnyObject as usize) == ponteiro)
                    .unwrap_or(false);
                if do_principal {
                    emitir_ciclo_estudo(&app_evento, tipo);
                }
            });
            let observador = unsafe {
                centro_app.addObserverForName_object_queue_usingBlock(
                    Some(nome),
                    None,
                    None,
                    &bloco,
                )
            };
            std::mem::forget(observador);
        };
        registrar_janela(
            unsafe { NSWindowDidMiniaturizeNotification },
            "minimize",
        );
        registrar_janela(
            unsafe { NSWindowDidDeminiaturizeNotification },
            "restore",
        );
    }
    let centro_workspace = unsafe { NSWorkspace::sharedWorkspace().notificationCenter() };
    registrar(
        &centro_workspace,
        unsafe { NSWorkspaceWillSleepNotification },
        "suspend",
    );
    registrar(
        &centro_workspace,
        unsafe { NSWorkspaceDidWakeNotification },
        "resume",
    );
}

/// Observa no Windows dormir/acordar o sistema (`PowerRegisterSuspendResumeNotification`
/// com `DEVICE_NOTIFY_CALLBACK` entrega os mesmos códigos do
/// `WM_POWERBROADCAST`, o `powerMonitor` do Electron): `PBT_APMSUSPEND` ->
/// `suspend`, `PBT_APMRESUMEAUTOMATIC`/`PBT_APMRESUMESUSPEND` -> `resume`
/// (`desk/main.cjs:290-294`). Sem subclasse da janela; o contexto e os
/// parâmetros ficam vivos enquanto o app roda, como os observadores do macOS.
#[cfg(target_os = "windows")]
fn instalar_ciclo_estudo_windows(app: tauri::AppHandle) {
    use std::os::raw::c_void;
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::System::Power::{
        PowerRegisterSuspendResumeNotification, DEVICE_NOTIFY_SUBSCRIBE_PARAMETERS,
    };
    use windows::Win32::UI::WindowsAndMessaging::DEVICE_NOTIFY_CALLBACK;

    unsafe extern "system" fn ao_dormir_acordar(
        contexto: *const c_void,
        tipo: u32,
        _configuracao: *const c_void,
    ) -> u32 {
        if let Some(kind) = evento_power_windows(tipo) {
            if !contexto.is_null() {
                let app = &*(contexto as *const tauri::AppHandle);
                emitir_ciclo_estudo(app, kind);
            }
        }
        0
    }

    let contexto = Box::into_raw(Box::new(app)) as *mut c_void;
    let parametros = Box::into_raw(Box::new(DEVICE_NOTIFY_SUBSCRIBE_PARAMETERS {
        Callback: Some(ao_dormir_acordar),
        Context: contexto,
    }));
    let mut registro: *mut c_void = std::ptr::null_mut();
    let resultado = unsafe {
        PowerRegisterSuspendResumeNotification(
            DEVICE_NOTIFY_CALLBACK,
            HANDLE(parametros as *mut c_void),
            &mut registro,
        )
    };
    if resultado.0 != 0 {
        diag!(
            "[casca-estudo] PowerRegisterSuspendResumeNotification falhou: {}",
            resultado.0
        );
    }
}

/// Observa no Linux dormir/acordar pelo `org.freedesktop.login1.Manager`
/// (`PrepareForSleep(bool)`: true -> `suspend`, false -> `resume`,
/// `desk/main.cjs:290-294`) no barramento do sistema. A assinatura e o laço
/// vivem numa thread própria; o `dbus` já está no Cargo.lock via
/// `dbus-secret-service`.
#[cfg(target_os = "linux")]
fn instalar_ciclo_estudo_linux(app: tauri::AppHandle) {
    use dbus::blocking::Connection;
    use dbus::message::MatchRule;
    use std::time::Duration;

    let criado = std::thread::Builder::new()
        .name("casca-estudo-logind".into())
        .spawn(move || {
            let conexao = match Connection::new_system() {
                Ok(conexao) => conexao,
                Err(erro) => {
                    diag!("[casca-estudo] login1 indisponível: {erro}");
                    return;
                }
            };
            let regra = MatchRule::new_signal(
                "org.freedesktop.login1.Manager",
                "PrepareForSleep",
            )
            .with_path("/org/freedesktop/login1");
            let app_evento = app;
            let assinatura = conexao.add_match::<(bool,), _>(
                regra,
                move |parametro: (bool,), _conexao: &Connection, _mensagem: &dbus::Message| {
                    let (vai_dormir,) = parametro;
                    if let Some(kind) = evento_logind_preparar_dormir(vai_dormir) {
                        emitir_ciclo_estudo(&app_evento, kind);
                    }
                    true
                },
            );
            if let Err(erro) = assinatura {
                diag!("[casca-estudo] PrepareForSleep não assinado: {erro}");
                return;
            }
            loop {
                if let Err(erro) = conexao.process(Duration::from_millis(500)) {
                    diag!("[casca-estudo] login1 encerrado: {erro}");
                    break;
                }
            }
        });
    if let Err(erro) = criado {
        diag!("[casca-estudo] observador login1 não iniciou: {erro}");
    }
}

fn instalar_ciclo_estudo(app: tauri::AppHandle) {
    #[cfg(target_os = "macos")]
    instalar_ciclo_estudo_macos(app);
    #[cfg(target_os = "windows")]
    instalar_ciclo_estudo_windows(app);
    #[cfg(target_os = "linux")]
    instalar_ciclo_estudo_linux(app);
    #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
    let _ = app;
}

/// Resposta ao `casca-save-flush`: os saves da UI terminaram, pode fechar.
/// Na saída pelo menu (P2-10) sai o app; no fechar da janela, só ela. Só a
/// principal confirma, como no `renderer-save-host.cjs`.
#[tauri::command]
fn casca_fechar_janela(app: tauri::AppHandle, webview: tauri::Webview) -> Result<(), String> {
    crate::remetente::garantir_remetente(&webview, "casca_fechar_janela")?;
    fechar_principal(&app)
}

/// A página recebeu o pedido de fechar e começou a salvar.
#[tauri::command]
fn casca_flush_em_curso(webview: tauri::Webview) -> Result<(), String> {
    crate::remetente::garantir_remetente(&webview, "casca_flush_em_curso")?;
    fechamento::ESPERA.pagina_respondeu();
    Ok(())
}

/// Pede à página que grave o que falta. `false` quando não há o que esperar.
#[cfg(target_os = "macos")]
fn gravar_antes_de_sair(app: &tauri::AppHandle) -> bool {
    use std::sync::atomic::Ordering::SeqCst;
    use tauri::{Emitter, Manager};
    if !saida_precisa_de_flush(casca_real_ligada(), FECHANDO_APOS_FLUSH.load(SeqCst), SAIDA_FORCADA.load(SeqCst)) {
        return false;
    }
    let Some(janela) = app.get_webview_window("principal") else { return false };
    if fechamento::ESPERA.pedir() {
        emitir_ciclo_estudo(&janela, "freeze");
        let _ = janela.emit_to("principal", "casca-save-flush", ());
    }
    true
}

/// O fim do fechamento, com o save concluído ou com o teto vencido.
fn fechar_principal(app: &tauri::AppHandle) -> Result<(), String> {
    use tauri::Manager;
    FECHANDO_APOS_FLUSH.store(true, std::sync::atomic::Ordering::SeqCst);
    if let Some(limites) = limites_atuais_da_janela(app) {
        if let Err(erro) = geometria::gravar_bounds_no_estado(&dir_casca(), limites) {
            diag!("[casca-janela] não gravou os bounds no fechamento: {erro}");
        }
    }
    #[cfg(target_os = "macos")]
    if encerrar_macos::gravado() {
        diag!("[casca-janela] flush concluído; encerrando pelo sistema");
        return Ok(());
    }
    if SAINDO_PELO_MENU.load(std::sync::atomic::Ordering::SeqCst) {
        diag!("[casca-janela] flush concluído; saindo pelo menu");
        fechamento::sair(app);
        return Ok(());
    }
    diag!("[casca-janela] flush concluído; fechando");
    /* Fechar no mini lembra os bounds dele e solta a foto (o
       `leave({closing:true})` fiel); a geometria não é restaurada
       porque a janela é destruída logo em seguida. */
    if let Some(estado_mini) = app.try_state::<std::sync::Arc<janela::EstadoMini>>() {
        if let Some(janela_mini) = app.get_webview_window("principal") {
            if estado_mini.ligado(janela_mini.label()) {
                let dir = dir_casca();
                let _ = estado_mini.lembrar_bounds(&janela_mini, &dir);
                if estado_mini.encerrar(janela_mini.label()).is_some() {
                    /* mini-mode-host.cjs:203: fechar no mini também desliga e loga. */
                    janela::registrar_mini_desligado(&dir);
                }
            }
        }
    }
    let janela = app
        .get_webview_window("principal")
        .ok_or_else(|| "casca_fechar_janela: janela `principal` sumiu; esperado a janela aberta.".to_string())?;
    janela
        .destroy()
        .map_err(|e| format!("casca_fechar_janela: destruir falhou: {e}"))
}

fn info_pdf(caminho: String) -> InfoPdf {
    let nome = std::path::Path::new(&caminho)
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| caminho.clone());
    InfoPdf { name: nome, path: caminho }
}

/// Rótulo da origem do "Abrir PDF…" no log (achado 8/P2): SEMPRE o
/// diálogo — a costura de prova (`SUMMA_NATIVO_CASCA_ESCOLHA`, lida
/// dentro do `casca_escolher`) só troca o seletor pelo caminho
/// configurado. O PDF sintético configurado nunca responde sozinho:
/// era o desvio que o devolvia sem o usuário ver diálogo algum.
fn via_abertura_pdf(costura_ligada: bool) -> &'static str {
    if costura_ligada {
        "costura"
    } else {
        "dialogo-nativo"
    }
}

#[tauri::command]
async fn casca_abrir_pdf(app: tauri::AppHandle) -> Option<InfoPdf> {
    use tauri::Manager;
    let costura = prova_envs::casca_escolha()
        .is_some_and(|v| !v.trim().is_empty());
    diag!("[casca] abrir_pdf via={}", via_abertura_pdf(costura));
    let concessoes = app.try_state::<concessoes::EstadoConcessoes>()?;
    match janela::escolher_interno(&app, &concessoes, "pdf", None, None, None) {
        Ok(escolha) => escolha
            .caminho
            .filter(|c| std::path::Path::new(c).is_file())
            .map(info_pdf),
        Err(_) => None,
    }
}

/// Ajuste pessoal de numeração impressa por caminho (B.2), o
/// `state.pdfPageOffsets` da Summa morando em `rotulos-pagina.json` na
/// pasta isolada, com os mesmos tetos do host: `|offset| <= 1_000_000`
/// e no máximo 2000 chaves (o `offsetLimit` do `pdf-host.cjs` fiel).
/// Achado 9/P2: escrita atômica (`gravar_atomico`) e quarentena do
/// arquivo corrompido no salvar — antes, corrupto virava mapa vazio e
/// o próximo salvar apagava os ajustes sem cópia alguma.
const ROTULOS_MAX_ENTRADAS: usize = 2000;

fn caminho_rotulos_em(dir: &std::path::Path) -> std::path::PathBuf {
    dir.join("rotulos-pagina.json")
}

/// Lê os rótulos guardados: `(mapa, corrompido)`. Ausente é vazio
/// limpo; ilegível ou não-objeto é vazio MARCADO para o salvar
/// quarentenar o arquivo antes de escrever por cima.
fn mapa_rotulos_de(dir: &std::path::Path) -> (serde_json::Map<String, serde_json::Value>, bool) {
    let texto = match config::ler_texto_com_retry(&caminho_rotulos_em(dir)) {
        Ok(texto) => texto,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return (serde_json::Map::new(), false),
        Err(_) => return (serde_json::Map::new(), true),
    };
    match serde_json::from_str::<serde_json::Value>(&texto) {
        Ok(serde_json::Value::Object(mapa)) => (mapa, false),
        _ => (serde_json::Map::new(), true),
    }
}

/// Move o arquivo corrompido para `rotulos-pagina.corrupt-<carimbo>.json`
/// (o desenho do `backupCorrupt` fiel, com carimbo próprio do porte).
/// Falha de renomear é engolida como no backup fiel: o salvar segue.
fn quarentenar_rotulos_em(dir: &std::path::Path) -> Option<String> {
    let carimbo = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let bak = dir.join(format!("rotulos-pagina.corrupt-{carimbo}.json"));
    config::renomear_com_retry(&caminho_rotulos_em(dir), &bak).ok()?;
    Some(bak.to_string_lossy().into_owned())
}

/// Os ajustes de numeração da 1.5.3 moram no estado copiado (`pdfPageOffsets`);
/// aqui o arquivo é outro. Só importa enquanto ele não existe: depois, manda o
/// que a pessoa ajustou no app novo.
fn importar_rotulos_do_estado_com(dir: &std::path::Path, estado: Option<&serde_json::Value>) {
    let destino = caminho_rotulos_em(dir);
    if destino.exists() { return; }
    let Some(estado) = estado else { return };
    let mut mapa = serde_json::Map::new();
    for (caminho, valor) in estado["pdfPageOffsets"].as_object().into_iter().flatten() {
        let _ = rotulos_aplicar(&mut mapa, caminho, valor.as_i64());
    }
    if mapa.is_empty() { return; }
    if let Err(erro) = config::gravar_atomico(&destino, serde_json::Value::Object(mapa).to_string().as_bytes()) {
        eprintln!("[rotulos] ajustes da 1.5.3 não importados: {erro}");
    }
}

#[cfg(test)]
fn importar_rotulos_do_estado(dir: &std::path::Path) {
    let estado = ler_estado_json_do_dir(&dir.to_string_lossy());
    importar_rotulos_do_estado_com(dir, estado.as_ref());
}

fn rotulos_validar_caminho(caminho: &str) -> Result<(), String> {
    if caminho.trim().is_empty() || !caminho.to_lowercase().ends_with(".pdf") {
        return Err(format!(
            "casca_rotulos: recebido caminho {caminho:?}; esperado caminho de arquivo .pdf (string não vazia)."
        ));
    }
    Ok(())
}

/// Aplica `(caminho, offset)` ao mapa: `None` apaga, `Some` grava depois de
/// validar inteiro dentro do teto; chave NOVA no teto de entradas recusa
/// (o `offsetLimit` fiel). Erro diz o recebido e o esperado.
fn rotulos_aplicar(
    mapa: &mut serde_json::Map<String, serde_json::Value>,
    caminho: &str,
    offset: Option<i64>,
) -> Result<Option<i64>, String> {
    rotulos_validar_caminho(caminho)?;
    match offset {
        Some(valor) if valor.abs() > 1_000_000 => Err(format!(
            "casca_rotulos: recebido offset {valor} para {caminho:?}; esperado inteiro entre -1000000 e 1000000, ou null (automático)."
        )),
        Some(valor) => {
            if !mapa.contains_key(caminho) && mapa.len() >= ROTULOS_MAX_ENTRADAS {
                return Err(format!(
                    "casca_rotulos: recebido caminho novo {caminho:?} com {} ajustes guardados; esperado no máximo {ROTULOS_MAX_ENTRADAS} chaves (o `offsetLimit` do host).",
                    mapa.len()
                ));
            }
            mapa.insert(caminho.to_string(), serde_json::json!(valor));
            Ok(Some(valor))
        }
        None => {
            mapa.remove(caminho);
            Ok(None)
        }
    }
}

#[derive(Debug, Serialize)]
pub struct RotulosRegistro {
    pub offset: Option<i64>,
}

#[tauri::command(async)]
fn casca_rotulos_get(caminho: String) -> Result<RotulosRegistro, String> {
    rotulos_validar_caminho(&caminho)?;
    let dir = std::path::PathBuf::from(dir_casca());
    let (mapa, _corrompido) = mapa_rotulos_de(&dir);
    let offset = mapa
        .get(&caminho)
        .and_then(|v| v.as_i64())
        .filter(|v| v.abs() <= 1_000_000);
    Ok(RotulosRegistro { offset })
}

#[tauri::command]
fn casca_rotulos_save(caminho: String, offset: Option<i64>) -> Result<RotulosRegistro, String> {
    let dir = std::path::PathBuf::from(dir_casca());
    let (mut mapa, corrompido) = mapa_rotulos_de(&dir);
    let aplicado = rotulos_aplicar(&mut mapa, &caminho, offset)?;
    if corrompido {
        let _ = quarentenar_rotulos_em(&dir);
    }
    let texto = serde_json::Value::Object(mapa).to_string();
    config::gravar_atomico(&caminho_rotulos_em(&dir), texto.as_bytes())?;
    Ok(RotulosRegistro { offset: aplicado })
}

fn janela_em_estado_transitorio(janela: &tauri::Window) -> bool {
    janela.is_minimized().unwrap_or(false)
        || janela.is_maximized().unwrap_or(false)
        || janela.is_fullscreen().unwrap_or(false)
}

/// Os bounds lógicos atuais da janela principal (o `win.getBounds()`
/// fiel), quando a casca real está ligada e a janela existe.
fn limites_atuais_da_janela(app: &tauri::AppHandle) -> Option<geometria::Limites> {
    use tauri::Manager;
    if !casca_real_ligada() {
        return None;
    }
    let janela = app.get_webview_window("principal")?.as_ref().window();
    let transiente = janela_em_estado_transitorio(&janela);
    /* Com o mini ligado, os bounds do save são os normais fotografados
       (o `windowBounds()` fiel), nunca os do mini encolhido. */
    let mini_normais = app
        .try_state::<std::sync::Arc<janela::EstadoMini>>()
        .and_then(|estado_mini| estado_mini.limites_normais("principal"));
    let atuais = if transiente {
        None
    } else {
        limites_logicos_da_janela(&janela).map(|atuais| limites_da_pessoa(app, atuais))
    };
    let espelho = if transiente {
        geometria::ler_guardados(&dir_casca())
    } else {
        None
    };
    geometria::bounds_para_salvar(transiente, mini_normais, atuais, espelho)
}

/// Os limites a guardar: com a Mesa encolhida para caber numa tela menor, os
/// que ela tinha antes (`janela::EstadoEncaixe`).
fn limites_da_pessoa(app: &tauri::AppHandle, atuais: geometria::Limites) -> geometria::Limites {
    use tauri::Manager;
    app.try_state::<janela::EstadoEncaixe>().map_or(atuais, |encaixe| encaixe.para_salvar(atuais))
}

/// A altura física que a moldura soma ao conteúdo nesta janela:
/// a faixa opaca do macOS (`barra_titulo::moldura_do_sistema`), ou 0
/// fora dela. Quem recebe bounds de moldura e chama `set_size`
/// (conteúdo) desconta esta delta para a moldura cair no tamanho
/// pedido.
pub(crate) fn delta_da_moldura(janela: &tauri::WebviewWindow) -> u32 {
    if !barra_titulo::moldura_do_sistema(std::env::consts::OS) {
        return 0;
    }
    let externa = janela.outer_size().map(|t| t.height).unwrap_or(0);
    let interna = janela.inner_size().map(|t| t.height).unwrap_or(0);
    barra_titulo::altura_extra_da_moldura(externa, interna)
}

/// Mesmo espaço de `set_position` (moldura) e `set_size` (conteúdo),
/// com uma exceção: com a faixa opaca do macOS a altura devolvida é
/// a da moldura (o `getBounds` fiel), porque o conteúdo volta a ser
/// menor que a moldura — sem a faixa, os dois eram o mesmo tamanho.
fn limites_logicos_da_janela(janela: &tauri::Window) -> Option<geometria::Limites> {
    let posicao = janela.outer_position().ok()?;
    let tamanho = if barra_titulo::moldura_do_sistema(std::env::consts::OS) {
        janela.outer_size().ok()?
    } else {
        janela.inner_size().ok()?
    };
    let escala = janela.scale_factor().unwrap_or(1.0);
    if !escala.is_finite() || escala <= 0.0 || tamanho.width == 0 || tamanho.height == 0 {
        return None;
    }
    Some(geometria::Limites {
        x: posicao.x as f64 / escala,
        y: posicao.y as f64 / escala,
        width: tamanho.width as f64 / escala,
        height: tamanho.height as f64 / escala,
    })
}

#[cfg(test)]
fn validar_estado_json(estado_json: &str) -> Result<(), String> {
    serde_json::from_str::<serde::de::IgnoredAny>(estado_json).map(drop).map_err(|erro| {
        format!("casca_gravar_estado: recebido {} bytes; esperado JSON válido: {erro}", estado_json.len())
    })
}

/// Grava o estado da casca na pasta isolada (B.1), com escrita atômica
/// (temporário vizinho único + rename, o `atomicWrite` fiel) compartilhada
/// com o `gravar_mini`. Recusa só JSON inválido: sem teto de tamanho, como o
/// `persistDeskPayload` fiel — o estado leva as sessões Livres e as
/// construções do GeoGebra, e recusar o save perdia tudo dali em diante. Com a
/// casca real ligada, o save funde os bounds atuais da janela no estado
/// (o `bounds` do `deskPayload` fiel, calculado a cada `persist`): é um
/// dos gatilhos de gravação da 1.5.3 — os outros são o fechar a janela
/// (o flush do fechamento salva estado antes de destruir) e mover/
/// redimensionar (o espelho `janela-limites.json` da B.9). O resto do
/// save cru do renderer vai intacto. Só a principal grava: a janela solta do
/// chat lateral tem uma cópia velha do estado.
#[tauri::command]
fn casca_gravar_estado(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    concessoes: State<'_, concessoes::EstadoConcessoes>,
    estado_json: String,
) -> Result<(), String> {
    crate::remetente::garantir_remetente(&webview, "casca_gravar_estado")?;
    let estado_json = config_corrompida::sem_substituto_solto(estado_json);
    let mut valor: serde_json::Value = serde_json::from_str(&estado_json).map_err(|erro| {
        format!(
            "casca_gravar_estado: recebido {} bytes; esperado JSON válido: {erro}",
            estado_json.len()
        )
    })?;
    /* O estado anterior alimenta bounds/mini fundidos no save: erro de
       leitura que não seja "ainda não existe" (NotFound) recusa o save
       em vez de fingir estado vazio — senão o transitório do Windows
       apagava mini/bounds ao regravar. */
    config_corrompida::regravar_estado(&dir_casca(), |anterior| {
        let anterior_valor: Option<serde_json::Value> = if anterior.trim().is_empty() {
            None
        } else {
            serde_json::from_str(anterior).ok()
        };
        if let Some(limites) = limites_atuais_da_janela(&app)
            .or_else(|| anterior_valor.as_ref().and_then(geometria::bounds_do_valor))
        {
            let _ = geometria::mesclar_bounds_no_valor(&mut valor, limites);
        }
        /* Os campos mini moram no estado do host, não no save do renderer
           (como no fiel, onde o `persist()` do main os carrega): o que já
           está em disco volta por cima do texto recém-salvo. */
        let (mini_bounds, mini_topo) = anterior_valor
            .as_ref()
            .map(geometria::mini_do_valor)
            .unwrap_or((None, None));
        if mini_bounds.is_some() || mini_topo.is_some() {
            let _ = geometria::mesclar_mini_no_valor(&mut valor, mini_bounds, mini_topo);
        }
        concessoes::filtrar_pdfs_no_valor(&mut valor, anterior_valor.as_ref(), &concessoes);
        concessoes::filtrar_xopps_no_valor(&mut valor, anterior_valor.as_ref(), &concessoes);
        serde_json::to_string(&valor).map_err(|e| {
            format!("casca_gravar_estado: serialização falhou ({e}); esperado estado JSON válido.")
        })
    })
    .map_err(|erro| format!("casca_gravar_estado: {erro}"))
}

#[tauri::command]
fn config_inicial(
    app: tauri::AppHandle,
    estado: State<'_, EstadoConfig>,
) -> Result<ConfigInicial, String> {
    let mut config = estado
        .0
        .lock()
        .map(|c| c.clone())
        .map_err(|_| "config_inicial: trava envenenada; esperado estado íntegro.".to_string())?;
    config.versao_app = app.package_info().version.to_string();
    Ok(config)
}

const ALFABETO_BASE64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/// Codifica em base64 padrão (com preenchimento). O comando `ler_pdf`
/// devolve texto porque o `invoke` serializa a resposta em JSON.
pub fn base64_codificar(bytes: &[u8]) -> String {
    let mut saida = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for bloco in bytes.chunks(3) {
        let b0 = u32::from(bloco[0]);
        let b1 = u32::from(*bloco.get(1).unwrap_or(&0));
        let b2 = u32::from(*bloco.get(2).unwrap_or(&0));
        let triplo = (b0 << 16) | (b1 << 8) | b2;
        saida.push(ALFABETO_BASE64[(triplo >> 18) as usize & 63] as char);
        saida.push(ALFABETO_BASE64[(triplo >> 12) as usize & 63] as char);
        saida.push(if bloco.len() > 1 {
            ALFABETO_BASE64[(triplo >> 6) as usize & 63] as char
        } else {
            '='
        });
        saida.push(if bloco.len() > 2 {
            ALFABETO_BASE64[triplo as usize & 63] as char
        } else {
            '='
        });
    }
    saida
}

/// Limite de leitura por finalidade: o tutor usa o mesmo teto do resolver
/// (80 MB), enquanto a contagem do chat exige cabeçalho de PDF real.
fn limite_pdf_da_finalidade(finalidade: &str) -> (Option<u64>, bool) {
    if finalidade == "chat-contar" {
        (Some(chatpdf::MAX_BYTES), true)
    } else if finalidade == "tutor" {
        (Some(estudo::PDF_MAX_BYTES_RESOLVER), false)
    } else {
        (None, false)
    }
}

/// Bytes crus de um PDF via `tauri::ipc::Response` (ArrayBuffer no WebView,
/// sem base64 nem serialização JSON) — o `readPDF` do preload da Summa.
/// Recusa caminho sem `.pdf` e arquivo inexistente dizendo o que veio.
#[tauri::command(async)]
fn ler_pdf(
    estado: State<'_, EstadoConfig>,
    concessoes: State<'_, concessoes::EstadoConcessoes>,
    caminho: String,
    sessao: Option<String>,
    finalidade: Option<String>,
) -> Result<tauri::ipc::Response, String> {
    let dir = casca_dir_do_estado(&estado, "ler_pdf")?;
    let fin = finalidade.as_deref().unwrap_or("leitor");
    let canonico = concessoes::autorizar_leitura_pdf(
        std::path::Path::new(&dir),
        &concessoes,
        &caminho,
        sessao.as_deref(),
        finalidade.as_deref(),
    )?;
    let (limite_bytes, exigir_cabecalho) = limite_pdf_da_finalidade(fin);
    let bytes = concessoes::ler_bytes_pdf_com_limite(
        &canonico,
        &caminho,
        fin,
        limite_bytes,
        exigir_cabecalho,
    )?;
    Ok(tauri::ipc::Response::new(bytes))
}

/// Abre a leitura do PDF para o leitor: arquivos até 2 MiB voltam inteiros;
/// maiores voltam só com o cabeçalho de tamanho + primeiros bytes para leitura
/// por faixas (`ler_pdf_faixa`). Passa pelo mesmo portão fail-closed de `ler_pdf`.
#[tauri::command(async)]
fn ler_pdf_inicio(
    estado: State<'_, EstadoConfig>,
    concessoes: State<'_, concessoes::EstadoConcessoes>,
    caminho: String,
    limite_inteiro: Option<u64>,
    inicio_bytes: Option<u64>,
) -> Result<tauri::ipc::Response, String> {
    let dir = casca_dir_do_estado(&estado, "ler_pdf_inicio")?;
    let canonico = concessoes::autorizar_leitura_pdf(
        std::path::Path::new(&dir),
        &concessoes,
        &caminho,
        None,
        Some("leitor"),
    )?;
    let bytes = concessoes::ler_inicio_pdf_com_tamanho(
        &canonico,
        &caminho,
        limite_inteiro.unwrap_or(concessoes::PDF_LIMITE_INTEIRO_PADRAO),
        inicio_bytes.unwrap_or(concessoes::PDF_FAIXA_INICIAL_PADRAO),
    )?;
    Ok(tauri::ipc::Response::new(bytes))
}

/// Lê uma faixa `[inicio, fim)` de um PDF autorizado pelo leitor via
/// `tauri::ipc::Response` (ArrayBuffer sem cópia/base64).
#[tauri::command(async)]
fn ler_pdf_faixa(
    estado: State<'_, EstadoConfig>,
    concessoes: State<'_, concessoes::EstadoConcessoes>,
    caminho: String,
    inicio: u64,
    fim: u64,
    total: u64,
    versao: u64,
) -> Result<tauri::ipc::Response, String> {
    let dir = casca_dir_do_estado(&estado, "ler_pdf_faixa")?;
    let canonico = concessoes::autorizar_leitura_pdf(
        std::path::Path::new(&dir),
        &concessoes,
        &caminho,
        None,
        Some("leitor"),
    )?;
    let bytes = concessoes::ler_faixa_pdf(&canonico, &caminho, inicio, fim, (total, versao))?;
    Ok(tauri::ipc::Response::new(bytes))
}

/// Resultado do download do arXiv: PDF em base64 e título do paper (ou None).
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ArxivBaixado {
    pdf_base64: String,
    titulo: Option<String>,
}

const ARXIV_LIMITE_BYTES: usize = 100 * 1024 * 1024;

/// O id já passou pelo `idDoArxiv` do shim; aqui se confere o charset dos dois
/// formatos (novo e antigo) para a URL nascer só desta base com este id.
fn id_arxiv_valido(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 40
        && !id.contains("..")
        && id.chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | ':' | '/' | '-'))
}

/// Percent-encoding mínimo para o id na query da API (o `encodeURIComponent`
/// fiel): não-reservados ficam, o resto vira %XX.
fn codificar_id_query(id: &str) -> String {
    let mut saida = String::with_capacity(id.len());
    for c in id.chars() {
        if c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | '~') {
            saida.push(c);
        } else {
            for byte in c.to_string().as_bytes() {
                saida.push_str(&format!("%{byte:02X}"));
            }
        }
    }
    saida
}

/// Desescapa o XML na ordem fiel (`desescapar` de arxiv.cjs), `&amp;` por último.
fn desescapar_xml(s: &str) -> String {
    s.replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&amp;", "&")
}

/// Título do paper pela resposta da API: o primeiro `<title>` depois do
/// primeiro `<entry>` (o do feed vem antes e não é o do artigo).
fn extrair_titulo_arxiv(xml: &str) -> Option<String> {
    let depois = &xml[xml.find("<entry>")?..];
    let inicio = depois.find("<title>")? + "<title>".len();
    let fim = depois[inicio..].find("</title>")? + inicio;
    let titulo: String = desescapar_xml(&depois[inicio..fim])
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    if titulo.is_empty() || titulo == "Error" {
        None
    } else {
        Some(titulo.chars().take(200).collect())
    }
}

/// Bases do arXiv: `SUMMA_NATIVO_ARXIV_BASE` (costura de prova local, como o
/// `DESK_ARXIV_BASE` fiel) vale para os dois endpoints; sem ela, produção.
fn bases_arxiv() -> (String, String) {
    bases_arxiv_de(prova_envs::arxiv_base())
}

/// As bases de um valor já lido da env: ausente ou vazia vale as públicas
/// de produção (inércia sem a variável); presente, vale para os dois
/// endpoints, sem barra final. Pura para o teste de costura inerte.
fn bases_arxiv_de(base: Option<String>) -> (String, String) {
    match base {
        Some(base) if !base.trim().is_empty() => {
            let base = base.trim().trim_end_matches('/').to_string();
            (base.clone(), base)
        }
        _ => (
            "https://arxiv.org".to_string(),
            "https://export.arxiv.org".to_string(),
        ),
    }
}

pub(crate) fn garantir_provedor_rustls() {
    static PROVEDOR: std::sync::Once = std::sync::Once::new();
    PROVEDOR.call_once(|| {
        if rustls::crypto::CryptoProvider::get_default().is_none() {
            let _ = rustls::crypto::ring::default_provider().install_default();
        }
    });
}

/// Baixa o PDF e o título usando as bases fornecidas: o miolo de
/// `casca_arxiv_baixar` separado da leitura da env, para a fixture local
/// exercitar download e título nos dois passes (positivo e negativo).
async fn baixar_arxiv_de(id: &str, bases: (String, String)) -> Result<ArxivBaixado, String> {
    garantir_provedor_rustls();
    let (pdf_base, api_base) = bases;
    let cliente = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(120))
        .user_agent("Summa")
        .build()
        .map_err(|erro| format!("arxiv: {erro}"))?;
    let mut resposta = cliente
        .get(format!("{pdf_base}/pdf/{id}"))
        .send()
        .await
        .map_err(|erro| format!("arxiv: {erro}"))?;
    if !resposta.status().is_success() {
        return Err(format!("arxiv: HTTP {}", resposta.status().as_u16()));
    }
    let mut partes: Vec<u8> = Vec::new();
    let mut total: usize = 0;
    while let Some(parte) = resposta.chunk().await.map_err(|erro| format!("arxiv: {erro}"))? {
        total += parte.len();
        if total > ARXIV_LIMITE_BYTES {
            return Err("arxiv: PDF grande demais".to_string());
        }
        partes.extend_from_slice(&parte);
    }
    if !partes.starts_with(b"%PDF-") {
        return Err("arxiv: a resposta não é um PDF".to_string());
    }
    let titulo = async {
        let resposta = cliente
            .get(format!(
                "{}/api/query?id_list={}",
                api_base,
                codificar_id_query(id)
            ))
            .timeout(std::time::Duration::from_secs(10))
            .send()
            .await
            .ok()?;
        if !resposta.status().is_success() {
            return None;
        }
        let xml = resposta.text().await.ok()?;
        extrair_titulo_arxiv(&xml)
    }
    .await;
    Ok(ArxivBaixado {
        pdf_base64: base64_codificar(&partes),
        titulo,
    })
}

/// Baixa o PDF do paper e o título pela API (porta de `baixarArxiv` +
/// `tituloArxiv`): recusa HTTP de erro, mais de 100 MB e resposta que não é
/// PDF, com os mesmos erros nomeados do host fiel.
#[tauri::command]
async fn casca_arxiv_baixar(id: String) -> Result<ArxivBaixado, String> {
    if !id_arxiv_valido(&id) {
        return Err(format!(
            "casca_arxiv_baixar: recebido id {id:?}; esperado identificador de arXiv (ex.: 1706.03762)."
        ));
    }
    baixar_arxiv_de(&id, bases_arxiv()).await
}

const EVENTOS_MEDICAO: [&str; 3] = ["primeira_pintura", "primeira_pagina_pdf", "rolagem_fim"];

/// Imprime no stdout uma linha JSON do contrato de medição:
/// `{"evento":"<nome>","epoch_ms":<ms>}`. O instante vem do renderer
/// (`Date.now()` no ponto do evento); aqui só se valida e se imprime.
#[tauri::command]
fn emitir_evento(evento: String, epoch_ms: u64) -> Result<(), String> {
    if !EVENTOS_MEDICAO.contains(&evento.as_str()) {
        return Err(format!(
            "emitir_evento: recebido {evento:?}; esperado um de {EVENTOS_MEDICAO:?}."
        ));
    }
    let linha = format!("{{\"evento\":\"{evento}\",\"epoch_ms\":{epoch_ms}}}");
    println!("{linha}");
    let _ = std::io::stdout().flush();
    Ok(())
}

/// Destino do `logError` do calço e dos registros do shim (stderr do
/// processo e `desk.log` da casca). O gate fica num lugar só
/// (`desklog::registrar_mensagem`): diagnóstico do porte só com
/// `SUMMA_NATIVO_DEBUG=1`; erro do renderer (contrapartida `desk-log` da
/// 1.5.3) continua no `desk.log` sem debug.
#[tauri::command]
fn registrar_log(mensagem: String) {
    let debug = desklog::debug_ligado();
    if casca_real_ligada() {
        desklog::registrar_mensagem(&dir_casca(), &mensagem, debug, true, |linha| eprintln!("{linha}"));
    } else {
        // A fatia de teste não escreve nada em disco.
        desklog::registrar_mensagem("", &mensagem, debug, false, |linha| eprintln!("{linha}"));
    }
}

/// A casca real é o default do binário (R16, transferência): só o
/// `0` explícito (aparado) a desliga e abre a página-calço da fase 0.
/// Ausente, vazia ou qualquer outro valor vale ligada — como na 1.5.3,
/// que não tem gate: o app instalado é sempre a casca. Pura para o
/// teste de costura provar os dois lados sem mutar o ambiente.
fn casca_real_ligada_de(valor: Option<String>) -> bool {
    valor.as_deref().map(str::trim) != Some("0")
}

/// Casca real ligada neste processo (a env do contrato B.1, invertida na R16).
fn casca_real_ligada() -> bool {
    casca_real_ligada_de(prova_envs::casca_real())
}

/// Runtime virgem ligado: o default da R16 é nascer do zero sem
/// `config.json`; só o `0` explícito o desliga. Mesma forma do gate
/// da casca, em env própria.
fn virgem_de(valor: Option<String>) -> bool {
    valor.as_deref().map(str::trim) != Some("0")
}

/// Autoteste do Caderno (`SUMMA_NATIVO_AUTOTESTE_CADERNO=1`): sinal
/// explícito, só o `1` exato liga; ausente, vazio ou qualquer outro valor
/// desliga. Pura para provar a leitura sem mutar o ambiente do processo.
fn autoteste_caderno_de(valor: Option<String>) -> bool {
    valor.as_deref() == Some("1")
}

/// A área útil de um monitor em unidades lógicas (o `workArea` fiel).
pub(crate) fn area_util(monitor: &tauri::Monitor) -> geometria::AreaUtil {
    let escala = monitor.scale_factor();
    let wa = monitor.work_area();
    geometria::AreaUtil {
        x: wa.position.x as f64 / escala,
        y: wa.position.y as f64 / escala,
        width: wa.size.width as f64 / escala,
        height: wa.size.height as f64 / escala,
    }
}

/// Se o monitor é o painel interno (o `internal` do Electron), quando
/// o SO responde. No macOS a sonda é o `CGDisplayIsBuiltin` do
/// CoreGraphics casado com o monitor do Tauri pela posição/tamanho
/// físicos (com e sem o fator de escala); casamento dúbio ou ausente
/// vale `None` e a decisão cai no fallback fiel pelo primário. Nas
/// outras plataformas o Tauri não expõe a marca e ela fica `None`
/// (DECISÃO B.11 nº 17).
#[cfg(target_os = "macos")]
fn interno_do_monitor(monitor: &tauri::Monitor) -> Option<bool> {
    #[repr(C)]
    struct Ponto {
        x: f64,
        y: f64,
    }
    #[repr(C)]
    struct Tamanho {
        width: f64,
        height: f64,
    }
    #[repr(C)]
    struct Retangulo {
        origin: Ponto,
        size: Tamanho,
    }
    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGGetActiveDisplayList(
            max_displays: u32,
            displays: *mut u32,
            count: *mut u32,
        ) -> i32;
        fn CGDisplayIsBuiltin(display: u32) -> u8;
        fn CGDisplayBounds(display: u32) -> Retangulo;
    }
    let mut displays = [0u32; 16];
    let mut count = 0u32;
    // SAFETY: buffers locais válidos para a chamada; retorno != 0 é erro.
    let erro = unsafe {
        CGGetActiveDisplayList(displays.len() as u32, displays.as_mut_ptr(), &mut count)
    };
    if erro != 0 {
        return None;
    }
    let pos = monitor.position();
    let tam = monitor.size();
    let escala = monitor.scale_factor();
    let mut achados: Vec<bool> = Vec::new();
    for id in &displays[..count.min(16) as usize] {
        // SAFETY: ids da lista ativa acima, válidos nesta chamada.
        let limites = unsafe { CGDisplayBounds(*id) };
        for fator in [escala, 1.0] {
            if (limites.origin.x * fator - pos.x as f64).abs() <= 1.5
                && (limites.origin.y * fator - pos.y as f64).abs() <= 1.5
                && (limites.size.width * fator - tam.width as f64).abs() <= 2.5
                && (limites.size.height * fator - tam.height as f64).abs() <= 2.5
            {
                // SAFETY: mesmo id válido acima.
                achados.push(unsafe { CGDisplayIsBuiltin(*id) } != 0);
                break;
            }
        }
    }
    if achados.len() == 1 {
        Some(achados[0])
    } else {
        None
    }
}

/// Fora do macOS o Tauri não expõe a marca de painel interno: `None`
/// sempre, e a decisão usa o fallback fiel pelo primário.
#[cfg(not(target_os = "macos"))]
fn interno_do_monitor(_monitor: &tauri::Monitor) -> Option<bool> {
    None
}

/// Coloca a janela principal como o `placeWindow` fiel (B.9, decisão
/// fina da B.11): externo marcado primeiro, senão o não-primário,
/// senão o interno/primário; bounds guardados só quando a faixa de
/// título aparece na tela alvo.
fn colocar_janela(app: &tauri::AppHandle, dir_casca: &str, estado: Option<&serde_json::Value>) {
    use tauri::Manager;
    let Some(janela) = app.get_webview_window("principal") else { return };
    let Ok(monitores) = app.available_monitors() else { return };
    let primario = app.primary_monitor().ok().flatten();
    let mesma_posicao = |a: &tauri::Monitor, b: &tauri::Monitor| {
        a.position() == b.position() && a.size() == b.size()
    };
    let fichas: Vec<geometria::FichaMonitor> = monitores
        .iter()
        .map(|m| geometria::FichaMonitor {
            primario: primario.as_ref().is_some_and(|p| mesma_posicao(m, p)),
            interno: interno_do_monitor(m),
            area: area_util(m),
        })
        .collect();
    diag!(
        "[casca-janela] monitores={} fichas={:?} alvo={:?}",
        fichas.len(),
        fichas
            .iter()
            .map(|f| (f.interno, f.primario, f.area.x as i32, f.area.y as i32))
            .collect::<Vec<_>>(),
        geometria::indice_alvo(&fichas)
    );
    // Os bounds do estado mandam (a chave `bounds` do `estado.json`, o
    // `state.bounds` do `desk.json` fiel); o arquivo da B.9 fica como
    // reserva para estados nascidos antes da fusão no save.
    let (guardados, fonte) = match estado.and_then(geometria::bounds_do_valor) {
        Some(limites) => (Some(limites), "estado"),
        None => match geometria::ler_guardados(dir_casca) {
            Some(limites) => (Some(limites), "arquivo"),
            None => (None, "nenhum"),
        },
    };
    let indice = geometria::indice_alvo(&fichas);
    let pedido = geometria::colocar_com_fichas(&fichas, guardados);
    let areas: Vec<_> = fichas.iter().map(|f| f.area).collect();
    let posto = geometria::caber_na_tela(pedido, &areas);
    if let Some(encaixe) = tauri::Manager::try_state::<janela::EstadoEncaixe>(&janela) {
        encaixe.lembrar(posto, (!geometria::quase_iguais(posto, pedido)).then_some(pedido));
    }
    /* O físico sai pela escala do monitor alvo, não pela da janela
       (que nasce na primária): com escalas diferentes entre telas, a
       da janela dobraria posição e tamanho no alvo. */
    let escalas_monitores: Vec<f64> = monitores.iter().map(|m| m.scale_factor()).collect();
    let escala = geometria::escala_fisica_do_alvo(
        &escalas_monitores,
        indice,
        janela.scale_factor().unwrap_or(1.0),
    );
    /* Sem monitor alvo a fiel devolve só {width, height} (o Electron
       centraliza): aqui só o tamanho muda, a posição fica a da config. */
    if indice.is_some() {
        let _ = match geometria::posicao_para_aplicar(std::env::consts::OS, posto.x, posto.y, escala) {
            geometria::PosicaoJanela::Logica(x, y) => janela.set_position(tauri::LogicalPosition::new(x, y)),
            geometria::PosicaoJanela::Fisica(x, y) => janela.set_position(tauri::PhysicalPosition::new(x, y)),
        };
    }
    /* Os bounds são de moldura (o `getBounds` fiel); com a faixa
       opaca do macOS o `set_size` (conteúdo) desconta a faixa para
       a moldura cair nos bounds pedidos. Na abertura, a primeira
       passada no tamanho cheio força a divisão moldura/conteúdo
       (medido: logo após o estilo `Transparent`, externa e interna
       ainda liam o mesmo tamanho; só após um `set_size` a interna
       passa a excluir a faixa). */
    let altura_posted = (posto.height * escala) as u32;
    let _ = janela.set_size(tauri::PhysicalSize::new(
        (posto.width * escala) as u32,
        altura_posted,
    ));
    let altura_interna = altura_posted.saturating_sub(delta_da_moldura(&janela));
    if altura_interna != altura_posted {
        let _ = janela.set_size(tauri::PhysicalSize::new(
            (posto.width * escala) as u32,
            altura_interna,
        ));
    }
    diag!(
        "[casca-janela] colocada x={} y={} w={} h={} guardados={} fonte={fonte}",
        posto.x as i32,
        posto.y as i32,
        posto.width as i32,
        posto.height as i32,
        guardados.is_some()
    );
}

/// Guarda os limites atuais quando mudam (o `state.bounds` que o main
/// fiel gravava no `save`): arquivo `janela-limites.json` da casca.
fn guardar_limites_atualizados(janela: &tauri::Window) {
    if !casca_real_ligada() || janela_em_estado_transitorio(janela) {
        return;
    }
    let Some(atuais) = limites_logicos_da_janela(janela) else { return };
    let app = tauri::Manager::app_handle(janela);
    if let Some(encaixe) = tauri::Manager::try_state::<janela::EstadoEncaixe>(app).filter(|_| janela.label() == "principal") {
        encaixe.notar(atuais);
    }
    let atuais = limites_da_pessoa(app, atuais);
    geometria::guardar_quando_parar(&dir_casca(), atuais);
}

/// Resposta de `verificar_atualizacao` para o renderer (harness A.4).
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResultadoVerificacao {
    pub disponivel: bool,
    pub versao: Option<String>,
    pub notas: Option<String>,
    pub versao_atual: String,
}

#[cfg_attr(not(feature = "atualizador"), allow(dead_code))]
const ERRO_SEM_UPDATER: &str = "build sem a feature `atualizador`; \
    esperado build de produção (`--features atualizador` + overlay \
    `tauri.updater.conf.json`) ou de teste (`--features atualizador-teste` \
    + overlay `tauri.updater-teste.conf.json`).";

/// Qual build do updater este binário é (o do espelho `SUMMA_TESTE_ESTADO`).
const ATUALIZADOR_BUILD: &str = if cfg!(feature = "atualizador-teste") {
    "teste"
} else if cfg!(feature = "atualizador") {
    "producao"
} else {
    "nenhum"
};

/// Último resultado/progresso do updater no formato que o painel fiel do
/// Sobre consome (`updateResult`/`updateProgressState` do `update-host.cjs`
/// da 1.5.3): o check guarda `{status, version, current, notes, checkedAt}`,
/// a aplicação guarda `{status: "applied"|"failed", version, reason}` e o
/// progresso guarda `{status, version, received, declared, reason}`.
pub struct EstadoAtualizador(pub std::sync::Arc<Mutex<InternoAtualizador>>);

#[derive(Default)]
pub struct InternoAtualizador {
    pub resultado: Option<serde_json::Value>,
    pub progresso: Option<serde_json::Value>,
    /// Versão já instalada pelo plugin e aguardando o clique de
    /// reiniciar do painel fiel (`ready` → `reiniciar_atualizacao`); o
    /// harness por env reinicia na hora e nem chega a guardar.
    pub instalado_pendente: Option<String>,
    /// No Windows instalar encerra o processo na hora: o pacote já conferido
    /// espera a saída do reinício, como o instalador da 1.5.3.
    #[cfg(feature = "atualizador")]
    pub pacote: Option<(tauri_plugin_updater::Update, Vec<u8>)>,
}

/// Abre o instalador guardado, com o save feito e o tutor parado. No Windows
/// isto termina o processo; se falhar, o app só volta na versão atual.
#[cfg(feature = "atualizador")]
fn instalar_pacote_na_saida(app: &tauri::AppHandle) {
    use tauri::Manager;
    let pacote = app.state::<EstadoAtualizador>().0.lock().ok().and_then(|mut interno| interno.pacote.take());
    if let Some((update, bytes)) = pacote {
        if let Err(erro) = update.install(bytes) {
            eprintln!("[atualizador] a instalação na saída falhou: {erro}");
        }
    }
}

/// Epoch em milissegundos (o `checkedAt` que o painel fiel formata).
fn agora_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Chave do catálogo fiel do motivo de uma falha do updater (o
/// `publishFailure` do `update-host.cjs` da 1.5.3): assinatura →
/// `update.failureSignature`, queda de rede → `update.failureConnection`,
/// resto → `update.failurePrepare`. O renderer traduz a chave no idioma
/// da interface (`text()`), como a fiel traduz o `uiMsg(key)` do host.
#[cfg_attr(not(feature = "atualizador"), allow(dead_code))]
fn chave_motivo_falha_atualizacao(erro: &str) -> &'static str {
    let minusculo = erro.to_lowercase();
    if minusculo.contains("signature") {
        "update.failureSignature"
    } else if [
        "connection",
        "connect",
        "network",
        "timed out",
        "timeout",
        "dns",
        "error sending request",
        "broken pipe",
    ]
    .iter()
    .any(|trecho| minusculo.contains(trecho))
    {
        "update.failureConnection"
    } else {
        "update.failurePrepare"
    }
}

/// A chave no formato do fio de mensagens (`i18n.mjs`: `message(key)`
/// sem argumentos é `MARK + chave`, U+E000).
#[cfg_attr(not(feature = "atualizador"), allow(dead_code))]
fn mensagem_motivo_atualizacao(chave: &str) -> String {
    format!("\u{E000}{chave}")
}

/// O `update-result` fiel: o último resultado conhecido, ou null no boot.
#[tauri::command]
fn atualizador_resultado(
    estado: State<'_, EstadoAtualizador>,
) -> Result<Option<serde_json::Value>, String> {
    let interno = estado
        .0
        .lock()
        .map_err(|_| "atualizador_resultado: trava envenenada; esperado estado íntegro.")?;
    Ok(interno.resultado.clone())
}

/// O `update-progress-state` fiel: o progresso corrente, ou null parado.
#[tauri::command]
fn atualizador_progresso(
    estado: State<'_, EstadoAtualizador>,
) -> Result<Option<serde_json::Value>, String> {
    let interno = estado
        .0
        .lock()
        .map_err(|_| "atualizador_progresso: trava envenenada; esperado estado íntegro.")?;
    Ok(interno.progresso.clone())
}

/// Check do plugin updater (produção B.10; teste A.4 pela mesma feature).
/// Sem a feature, recusa dizendo o que veio e o que se esperava — o build
/// normal não muda. O resultado também fica guardado no formato fiel para o
/// painel do Sobre (`atualizador_resultado`).
#[tauri::command]
async fn verificar_atualizacao(
    app: tauri::AppHandle,
    estado: State<'_, EstadoAtualizador>,
) -> Result<ResultadoVerificacao, String> {
    #[cfg(not(feature = "atualizador"))]
    {
        let _ = (app, estado);
        Err(format!("verificar_atualizacao: recebido pedido; esperado {ERRO_SEM_UPDATER}"))
    }
    #[cfg(feature = "atualizador")]
    {
        use tauri_plugin_updater::UpdaterExt;
        let versao_atual = app.package_info().version.to_string();
        let updater = app
            .updater()
            .map_err(|e| format!("verificar_atualizacao: updater indisponível: {e}"))?;
        let update = match updater.check().await {
            Ok(update) => update,
            Err(erro) => {
                if let Ok(mut interno) = estado.0.lock() {
                    interno.resultado = Some(serde_json::json!({
                        "status": "error",
                        "reason": mensagem_motivo_atualizacao(&chave_motivo_falha_atualizacao(
                            &erro.to_string()
                        )),
                        "checkedAt": agora_ms(),
                    }));
                }
                return Err(format!("verificar_atualizacao: check falhou: {erro}"));
            }
        };
        let (resultado, fiel) = match &update {
            Some(u) => (
                ResultadoVerificacao {
                    disponivel: true,
                    versao: Some(u.version.clone()),
                    notas: u.body.clone(),
                    versao_atual: versao_atual.clone(),
                },
                serde_json::json!({
                    "status": "update", "version": u.version, "notes": u.body,
                    "current": versao_atual, "checkedAt": agora_ms(),
                }),
            ),
            None => (
                ResultadoVerificacao {
                    disponivel: false,
                    versao: None,
                    notas: None,
                    versao_atual: versao_atual.clone(),
                },
                serde_json::json!({
                    "status": "current", "version": "", "current": versao_atual,
                    "checkedAt": agora_ms(),
                }),
            ),
        };
        if let Ok(mut interno) = estado.0.lock() {
            interno.resultado = Some(fiel);
        }
        Ok(resultado)
    }
}

/// Download + install + relaunch (produção B.10; teste A.4 idem). A
/// assinatura é verificada pelo plugin antes de instalar; em falha, devolve
/// o erro e o app segue na versão atual, sem reiniciar. Cada chunk publica
/// o progresso fiel (`casca-update-progress` → `onUpdateProgress` no shim)
/// e guarda o último resultado para o painel do Sobre.
#[tauri::command]
async fn instalar_atualizacao(
    app: tauri::AppHandle,
    estado: State<'_, EstadoAtualizador>,
) -> Result<String, String> {
    #[cfg(not(feature = "atualizador"))]
    {
        let _ = (app, estado);
        Err(format!("instalar_atualizacao: recebido pedido; esperado {ERRO_SEM_UPDATER}"))
    }
    #[cfg(feature = "atualizador")]
    {
        use std::sync::atomic::{AtomicU64, Ordering};
        use tauri::Emitter;
        use tauri_plugin_updater::UpdaterExt;
        /* Dois cliques baixariam e trocariam os mesmos arquivos ao mesmo tempo. */
        let _vez = atualizacao_segura::VezDeInstalar::tomar()
            .ok_or("instalar_atualizacao: já há uma instalação em andamento; esperado o fim dela.")?;
        let versao_atual = app.package_info().version.to_string();
        let updater = app
            .updater()
            .map_err(|e| format!("instalar_atualizacao: updater indisponível: {e}"))?;
        let update = updater
            .check()
            .await
            .map_err(|e| format!("instalar_atualizacao: check falhou: {e}"))?
            .ok_or_else(|| {
                "instalar_atualizacao: nenhuma atualização disponível; \
                 esperado latest.json com versão maior que a atual."
                    .to_string()
            })?;
        let versao = update.version.clone();
        if !atualizacao_segura::is_newer(&versao, &versao_atual) {
            return Err(format!(
                "instalar_atualizacao: recebido {versao:?}; esperado X.Y.Z maior que a instalada ({versao_atual})."
            ));
        }
        eprintln!("[atualizador] baixando {} …", update.download_url);
        let recebidos = std::sync::Arc::new(AtomicU64::new(0));
        let app_progresso = app.clone();
        let estado_progresso = estado.0.clone();
        let versao_progresso = versao.clone();
        let recebidos_verificando = recebidos.clone();
        let app_verificando = app.clone();
        let estado_verificando = estado.0.clone();
        let versao_verificando = versao.clone();
        let baixou = update
            .download(
                move |tamanho_chunk, total| {
                    let soma = recebidos.fetch_add(tamanho_chunk as u64, Ordering::SeqCst)
                        + tamanho_chunk as u64;
                    eprintln!("[atualizador] chunk de {tamanho_chunk} bytes (total {total:?})");
                    let progresso = serde_json::json!({
                        "status": "downloading", "version": versao_progresso,
                        "received": soma, "declared": total,
                    });
                    if let Ok(mut interno) = estado_progresso.lock() {
                        interno.progresso = Some(progresso.clone());
                    }
                    let _ = app_progresso.emit_to(
                        "principal",
                        "casca-update-progress",
                        progresso,
                    );
                },
                move || {
                    /* O `onVerify` fiel: o download acabou, a conferência da
                       assinatura vem a seguir — o painel pinta Conferindo
                       em vez de pular do Baixando para o fim. */
                    eprintln!("[atualizador] download concluído; verificando assinatura…");
                    let progresso = serde_json::json!({
                        "status": "verifying", "version": versao_verificando,
                        "received": recebidos_verificando.load(Ordering::SeqCst),
                    });
                    if let Ok(mut interno) = estado_verificando.lock() {
                        interno.progresso = Some(progresso.clone());
                    }
                    let _ = app_verificando.emit_to(
                        "principal",
                        "casca-update-progress",
                        progresso,
                    );
                },
            )
            .await;
        let instalar_na_saida = cfg!(target_os = "windows") && !prova_envs::atualizar_instalar();
        let instalou = baixou.and_then(|bytes| {
            if instalar_na_saida {
                return Ok(Some((update.clone(), bytes)));
            }
            update.install(bytes).map(|()| None)
        });
        match instalou {
            Ok(pacote) => {
                /* O `ready` fiel: instalado, aguardando o Reiniciar agora
                   do painel. Só o harness por env (`SUMMA_NATIVO_
                   ATUALIZAR_INSTALAR=1`, o calço da A.4) reinicia aqui;
                   na casca quem reinicia é `reiniciar_atualizacao`. */
                let fiel = serde_json::json!({
                    "status": "applied", "version": versao, "at": agora_ms(),
                });
                let pronto = serde_json::json!({
                    "status": "ready", "version": versao,
                });
                if let Ok(mut interno) = estado.0.lock() {
                    interno.resultado = Some(fiel);
                    interno.progresso = Some(pronto.clone());
                    interno.instalado_pendente = Some(versao.clone());
                    interno.pacote = pacote;
                }
                let _ = app.emit_to("principal", "casca-update-progress", pronto);
                eprintln!("[atualizador] instalado {versao}; aguardando reinício…");
                if prova_envs::atualizar_instalar() {
                    app.restart();
                }
                Ok(versao)
            }
            Err(erro) => {
                let motivo = mensagem_motivo_atualizacao(&chave_motivo_falha_atualizacao(
                    &erro.to_string(),
                ));
                if let Ok(mut interno) = estado.0.lock() {
                    interno.resultado = Some(serde_json::json!({
                        "status": "failed", "version": versao, "reason": motivo,
                        "at": agora_ms(),
                    }));
                    interno.progresso = Some(serde_json::json!({
                        "status": "failed", "version": versao, "reason": motivo,
                    }));
                }
                let _ = app.emit_to(
                    "principal",
                    "casca-update-progress",
                    serde_json::json!({
                        "status": "failed", "version": versao, "reason": motivo,
                    }),
                );
                Err(format!(
                    "instalar_atualizacao: download/instalação recusados: {erro}"
                ))
            }
        }
    }
}

/// Reinicia na versão já instalada (o `ready` → Reiniciar agora fiel).
/// Sem pendente, recusa nomeado — o shim traduz para a frase do painel.
#[tauri::command]
fn reiniciar_atualizacao(
    app: tauri::AppHandle,
    estado: State<'_, EstadoAtualizador>,
) -> Result<String, String> {
    let pendente = {
        let mut interno = estado
            .0
            .lock()
            .map_err(|_| "reiniciar_atualizacao: trava envenenada; esperado estado íntegro.")?;
        interno.instalado_pendente.take()
    };
    match pendente {
        Some(versao) => {
            eprintln!("[atualizador] salvando e encerrando para reiniciar na {versao}…");
            /* Na casca, o caminho do Sair: `ExitRequested` adia a saída até o
               save terminar e `fechamento::sair` reinicia no fim. */
            fechamento::pedir_reinicio();
            if casca_real_ligada() {
                app.exit(0);
            } else {
                fechamento::sair(&app);
            }
            Ok(versao)
        }
        None => Err(
            "reiniciar_atualizacao: recebido pedido; esperado instalação concluída \
             aguardando reinício (instale pelo Atualizar e reiniciar do Sobre)."
                .to_string(),
        ),
    }
}

/// O contexto do `tauri.conf.json`, com o manifesto de permissões do `build.rs`.
fn contexto_do_app<R: tauri::Runtime>() -> tauri::Context<R> {
    tauri::generate_context!()
}

/// A janela já nasce no tamanho salvo. O macOS guarda o quadro com que ela
/// aparece em cada tela e o devolve quando outra tela some: nascendo com os
/// 1600×1020 da configuração, ela crescia até a área útil do Mac ao tirar a TV.
fn nascer_no_tamanho_salvo<R: tauri::Runtime>(contexto: &mut tauri::Context<R>, salvos: Option<geometria::Limites>) {
    let Some(salvos) = salvos else { return };
    for janela in &mut contexto.config_mut().app.windows {
        if janela.label == "principal" {
            janela.width = salvos.width.max(janela.min_width.unwrap_or(0.0));
            janela.height = salvos.height.max(janela.min_height.unwrap_or(0.0));
        }
    }
}

/// URL inicial da casca real (`casca.html?lang=<idioma>[&tema=<tema>]`),
/// evitando o carregamento intermediário de `index.html` + `location.replace`.
fn url_da_casca_inicial(idioma: &str, tema: Option<&str>) -> String {
    let mut url = if matches!(idioma, "en" | "pt-BR") {
        format!("casca.html?lang={idioma}")
    } else {
        "casca.html".to_string()
    };
    if let Some(tema) = tema.filter(|t| matches!(*t, "claro" | "escuro")) {
        url.push(if url.contains('?') { '&' } else { '?' });
        url.push_str("tema=");
        url.push_str(tema);
    }
    url
}

/// Abre a janela `principal` diretamente em `casca.html` quando a casca real
/// está ligada (sempre no release; só `SUMMA_NATIVO_CASCA=0` cai em `index.html`).
fn configurar_url_inicial<R: tauri::Runtime>(
    contexto: &mut tauri::Context<R>,
    casca_real: bool,
    idioma: &str,
    tema: Option<&str>,
) {
    if !casca_real {
        return;
    }
    let url = tauri::WebviewUrl::App(url_da_casca_inicial(idioma, tema).into());
    for janela in &mut contexto.config_mut().app.windows {
        if janela.label == "principal" {
            janela.url = url.clone();
        }
    }
}

/// A janela principal fora do nascimento automático, depois da cópia da
/// primeira abertura.
fn criar_principal(app: &tauri::AppHandle) {
    let config = app.config().app.windows.iter().find(|j| j.label == "principal").expect("a principal está na config");
    tauri::WebviewWindowBuilder::from_config(app, config)
        .and_then(|construtor| construtor.build())
        .expect("a janela principal não abriu");
}

/// A partida com a janela principal já criada e os dados no lugar.
fn preparar_partida(
    app: &tauri::AppHandle, migrou: bool, mut estado_boot: Option<serde_json::Value>, mut idioma_boot: String,
) {
    use tauri::Manager as _;
    // `sweepAtBoot` fiel (`desk/main.cjs:160`, `opencode-serve-owner.cjs:402-412`).
    let dir_boot = dir_casca();
    /* Reaproveita o estado já lido; só relê quando a migração copiou a 1.5.3. */
    if migrou {
        estado_boot = ler_estado_json_do_dir(&dir_boot);
        let idioma_salvo = idioma_salvo_do_valor(estado_boot.as_ref());
        idioma_boot = resolver_idioma_ui(idioma_salvo.as_deref(), &locale_sistema_do_processo()).to_string();
        if let Ok(mut config) = app.state::<EstadoConfig>().0.lock() {
            config.idioma_salvo = idioma_salvo;
            config.idioma_resolvido = idioma_boot.clone();
        }
    }
    /* #664/#684: o config ilegível sai para a cópia antes de qualquer
       gravação; o aviso espera o `init` da webview. */
    match config_corrompida::preparar_no_boot(&dir_boot) {
        Ok(Some(aviso)) => {
            if let Ok(mut guardado) = app.state::<config_corrompida::EstadoAvisoConfig>().0.lock() {
                *guardado = Some(aviso);
            }
        }
        Ok(None) => {}
        Err(mensagem) => {
            eprintln!("[config] {mensagem}");
            boot_recusado::recusar(app, boot_recusado::Recusa {titulo: "Summa", mensagem});
            return;
        }
    }
    let recuperou = match recuperar_restauracao_no_boot(&dir_boot) {
        Ok(recuperou) => recuperou,
        Err(recusa) => {
            boot_recusado::recusar(app, recusa);
            return;
        }
    };
    if recuperou {
        estado_boot = ler_estado_json_do_dir(&dir_boot);
        let idioma_salvo = idioma_salvo_do_valor(estado_boot.as_ref());
        idioma_boot = resolver_idioma_ui(idioma_salvo.as_deref(), &locale_sistema_do_processo()).to_string();
        if let Ok(mut config) = app.state::<EstadoConfig>().0.lock() {
            config.idioma_salvo = idioma_salvo;
            config.idioma_resolvido = idioma_boot.clone();
        }
    }
    /* Pré-aquece a detecção/versão do OpenCode em paralelo ao resto do
       setup e ao boot da WebView para não travar o primeiro casca_config. */
    app.state::<PreAquecimentoTutor>().iniciar(dir_boot.clone());
    converter_lojas_da_153();
    importar_rotulos_do_estado_com(std::path::Path::new(&dir_boot), estado_boot.as_ref());
    {
        let dir_orfaos = dir_boot.clone();
        let _ = std::thread::Builder::new()
            .name("summa-orfaos-boot".into())
            .spawn(move || {
                let _ = opencode_orfaos::recolher_na_partida(&dir_orfaos);
            });
    }
    /* G1/AT1: no modo de prova `antiloopback-<porta>`, a sonda roda nesta
       janela auxiliar do protocolo `mesa-prova`, sem a CSP da casca que
       mascararia fetch/iframes; fora desse modo nada é criado. */
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    if let Some(porta) = janela::porta_prova_antiloopback_ativa() {
        if let Err(erro) = janela::abrir_janela_prova_antiloopback(app, porta) {
            eprintln!("[anti-loopback] janela de prova não abriu: {erro}");
        }
    }
    {
        let concessoes = app.state::<concessoes::EstadoConcessoes>();
        concessoes::carregar_do_disco_com_estado(
            &concessoes,
            std::path::Path::new(&dir_boot),
            pdf_da_casca().as_deref(),
            estado_boot.as_ref(),
        );
    }
    // B.11 phone (DECISÃO D23): o host de celular publica os
    // eventos `phone-event` na janela principal (o `send` da fiel).
    app.manage(std::sync::Arc::new(phone::PhoneEstado::producao(
        app.clone(),
    )));
    // B.9: geometria fiel do placeWindow + menu nativo inicial
    // (P2-4: já no idioma resolvido, sem flash PT; o shim
    // sincroniza mapa/rótulos no boot).
    if casca_real_ligada() {
        notificacao::instalar_foco(app);
        /* Ciclo de estudo: no macOS observa esconder/mostrar o app e
           dormir/acordar o sistema; no Windows o broadcast de energia
           e no Linux o logind/DBus (fiel `desk/main.cjs:184,195,
           290-294`). */
        instalar_ciclo_estudo(app.clone());
        // B.11 (B9#3): no Windows/Linux a moldura do SO sai e a
        // barra própria (overlay do renderer) assume; no macOS
        // a decisão devolve "system" e nada muda.
        barra_titulo::aplicar_decoracoes(app);
        // B.11 D27/D28: o ouvinte da ponte Ambitus sobe junto da
        // casca real (só nesse modo o shim escuta os eventos dele).
        // Falha de transporte não derruba o app: loga e segue sem ponte.
        {
            use tauri::Manager;
            let transporte = app.state::<ambitus::TransporteAmbitus>();
            let concessoes_vivas = app.state::<concessoes::EstadoConcessoes>().inner().clone();
            match ambitus::iniciar(&transporte, app, &dir_boot, concessoes_vivas) {
                Ok(porta) => {
                    diag!("[casca-ambitus] ponte no ar porta={porta}")
                }
                Err(erro) => diag!("[casca-ambitus] ponte nao subiu: {erro}"),
            }
        }
        colocar_janela(app, &dir_boot, estado_boot.as_ref());
        // Reação em runtime a remoção/mudança de monitor/escala (fiel
        // `display-removed`/`display-metrics-changed` dos três hosts).
        monitores::instalar(app.clone());
            let inicial = menu::PedidoMenu {
                mapa: Default::default(),
                rotulos: menu::rotulos_do_idioma(&idioma_boot),
                conferir: true,
                capturar_disponivel: conferir::capturar_disponivel(),
                conferir_app: None,
            };
        if let Err(erro) = menu::instalar_menu(app, &inicial) {
            diag!("[casca-menu] menu inicial falhou: {erro}");
        }
        #[cfg(target_os = "windows")]
        if let Some(janela) = app.get_webview_window("principal") {
            menu::instalar_f11_webview(&janela);
        }
        #[cfg(target_os = "linux")]
        menu::instalar_atalhos_gtk(app);
    }
    aparencia::aplicar_no_boot(app, estado_boot.as_ref());
    #[cfg(target_os = "linux")]
    {
        let _ = std::thread::Builder::new()
            .name("summa-atalho-linux".into())
            .spawn(atalho_linux::garantir_no_boot);
    }
    aviso_abertura::boot_aceito();
    medicao::ligar(app);
}

pub fn run() {
    opencode_orfaos::marcar_inicio();
    #[cfg(target_os = "linux")]
    placa_video::preparar();
    #[cfg(windows)]
    notificacao::declarar_aumid_do_processo();
    // Espelho terminal do `npm run geogebra:offline` fiel
    // (GGB-04-consentimento, DECISÃO nº 1): com `--geogebra-offline`,
    // a oferta de consentimento roda antes da janela e o processo sai
    // com o código dela, como o script de terminal da 1.5.3.
    let argumentos: Vec<String> = std::env::args().skip(1).collect();
    if let Some(oferta) = ggb_consentimento::oferta_dos_argumentos(argumentos.iter().map(|a| a.as_str())) {
        std::process::exit(ggb_consentimento::executar_oferta_terminal(&oferta));
    }
    // A migração da primeira abertura roda no início do setup (com o
    // AppHandle para o diálogo de falha); antes daqui nenhum caminho
    // cria a pasta do porte (`dir_casca_sem_criar`).
    let construtor = tauri::Builder::default();
    /* `requestSingleInstanceLock` fiel (`main.cjs:91`): a segunda abertura sai
       e traz a janela existente para a frente; duas sobre a mesma pasta
       apagariam o trabalho uma da outra. Primeiro plugin, para sair antes de
       migrar ou ler. Base isolada não trava, como o `TEST_MODE` da 1.5.3. */
    let construtor = if trava_instancia_unica(std::env::var("SUMMA_NATIVO_CASCA_DIR").ok().as_deref()) {
        construtor.plugin(tauri_plugin_single_instance::init(|app, _argumentos, _pasta| {
            use tauri::Manager as _;
            if boot_recusado::recusado() {
                return;
            }
            if let Some(janela) = app.get_webview_window("principal") {
                memoria_webview::preparar_visivel(&janela);
                let _ = janela.unminimize();
                let _ = janela.show();
                let _ = janela.set_focus();
            } else {
                janela_copia::mostrar(app);
            }
        }))
    } else {
        construtor
    };
    // Plugin updater: produção (B.10, overlay `tauri.updater.conf.json`)
    // e teste (A.4, overlay de teste) pela feature `atualizador`; o build
    // normal nem compila o plugin — ver updater-teste/ e RESULTADO-B10.
    #[cfg(feature = "atualizador")]
    let construtor = construtor.plugin(tauri_plugin_updater::Builder::new().build());
    // Notificação própria em `notificacao.rs` (UNUserNotificationCenter no macOS;
    // notify-rust direto em Linux/Windows): `tauri_plugin_notification` não é usado.
    #[cfg(any(feature = "prova-relogio", debug_assertions))]
    let construtor = construtor.plugin(relogio_prova::init());
    let raiz_pack = ggb::diretorio_do_pack();
    let raiz_estudo = std::path::PathBuf::from(dir_casca_sem_criar());
    let documentos_impressao = impressao_documentos::DocumentosImpressao::novo();
    /* G1/AT1: protocolo da janela de prova anti-loopback; só existe no build
       de prova (prova-sondas/debug), nunca no release limpo. O handler só serve
       quando o processo está em `antiloopback-<porta>`. */
    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    let construtor = {
        let prova_antiloopback = janela::porta_prova_antiloopback_ativa().is_some();
        construtor.register_uri_scheme_protocol(janela::PROTOCOLO_PROVA_ANTILOOPBACK, move |_ctx, pedido| {
            janela::responder_prova_antiloopback_com(prova_antiloopback, pedido)
        })
    };
    /* Isolamento por base (fix-isolamento): com SUMMA_NATIVO_CASCA_DIR
       definida, a janela principal (que nasce da config) precisa do
       perfil próprio ANTES de ser criada — por isso o contexto é
       montado aqui e ajustado em memória, nunca o tauri.conf.json. */
    let mut contexto = contexto_do_app();
    isolamento_webview::preparar_janela_principal(&mut contexto);
    let casca = dir_casca_sem_criar();
    /* Uma única leitura/parse de `estado.json` alimenta fundo, tamanho, URL,
       idioma, concessões, colocação da janela e aparência no boot (antes eram
       até 11 leituras/parses síncronos na thread principal). */
    let estado_boot = ler_estado_json_do_dir(&casca);
    aparencia::configurar_fundo_inicial(&mut contexto, estado_boot.as_ref());
    nascer_no_tamanho_salvo(
        &mut contexto,
        estado_boot.as_ref().and_then(geometria::bounds_do_valor).or_else(|| geometria::ler_guardados(&casca)),
    );
    let do_boot = ler_config_inicial_com_estado(casca, estado_boot.as_ref());
    let idioma_inicial = do_boot.idioma_resolvido.clone();
    let idioma_da_url = idioma_da_primeira_pagina(
        do_boot.idioma_salvo.as_deref(), &do_boot.idioma_resolvido, estado_boot.is_some());
    configurar_url_inicial(
        &mut contexto,
        do_boot.casca_real,
        &idioma_da_url,
        do_boot.tema.as_deref(),
    );
    /* Com estudos a copiar, a principal nasce depois da cópia (`janela_copia`). */
    let com_copia = pastas_da_migracao().is_some_and(|(destino, origem)|
        migracao::ha_o_que_copiar(std::path::Path::new(&destino), std::path::Path::new(&origem)));
    if com_copia {
        for janela in &mut contexto.config_mut().app.windows {
            janela.create = false;
        }
    }
    let construtor = construtor.on_page_load(|webview, carga| {
        if carga.event() != tauri::webview::PageLoadEvent::Finished {
            return;
        }
        match webview.label() {
            "principal" => aviso_abertura::janela_carregada(),
            janela_copia::ROTULO => janela_copia::carregada(webview),
            _ => {}
        }
    });
    // Atalho global do Conferir existe só no Windows (`conferir/atalho_win.rs`):
    // fora dele inicializar o plugin abre conexão/thread de teclas globais (X11
    // no Linux) sem nunca registrar nenhum atalho.
    #[cfg(target_os = "windows")]
    let construtor = construtor.plugin(tauri_plugin_global_shortcut::Builder::new().build());
    let aplicacao = construtor
        // Antes do plugin de diálogo: o init script dele trocaria o
        // `confirm` síncrono da página por uma Promise (dialogo_pagina.rs).
        .plugin(dialogo_pagina::init())
        .plugin(tauri_plugin_dialog::init())
        .register_uri_scheme_protocol("mesa-ggb", move |_ctx, pedido| {
            ggb::responder(&raiz_pack, pedido)
        })
        .register_uri_scheme_protocol("mesa-activity", move |_ctx, pedido| {
            estudo::responder_atividade(&raiz_estudo, pedido)
        })
        .register_uri_scheme_protocol("mesa-print", {
            let documentos = documentos_impressao.clone();
            move |_ctx, pedido| impressao_documentos::responder_impressao(&documentos, pedido)
        })
        .manage(documentos_impressao)
        .manage(EstadoConfig(Mutex::new(do_boot)))
        .manage(concessoes::EstadoConcessoes::novo())
        .manage(config_corrompida::EstadoAvisoConfig::default())
        .manage(pacote::EstadoPacote::novo())
        .manage(executaveis::EstadoExecutaveis::novo())
        .manage(tutor::EstadoTutor::novo())
        .manage(PreAquecimentoTutor::vazio())
        .manage(mesa::EstadoMesa::novo())
        .manage(conferir::EstadoConferirGlobal::novo())
        .manage(std::sync::Arc::new(janela::EstadoMini::novo()))
        .manage(janela::EstadoEncaixe::default())
        .manage(EstadoAtualizador(std::sync::Arc::new(Mutex::new(
            InternoAtualizador::default(),
        ))))
        .manage(ambitus::TransporteAmbitus::novo())
        .on_menu_event(|app, evento| {
            menu::tratar_clique(app, evento.id().as_ref());
        })
        .on_window_event(|janela, evento| {
            /* Nada daqui vale para ela, e a geometria criaria a pasta de dados no
               meio da cópia. Fechá-la não cancela nada. */
            if janela.label() == janela_copia::ROTULO {
                if let WindowEvent::CloseRequested { api, .. } = evento {
                    api.prevent_close();
                }
                return;
            }
            if matches!(evento, WindowEvent::Resized(_) | WindowEvent::Focused(_) | WindowEvent::ThemeChanged(_)) {
                barra_titulo::repor_luzes(janela);
            }
            match evento {
                WindowEvent::Resized(_) => barra_titulo::avisar_estado(janela, None),
                WindowEvent::Focused(foco) => barra_titulo::avisar_estado(janela, Some(*foco)),
                _ => {}
            }
            use tauri::{Emitter, WindowEvent};
            if boot_recusado::recusado() {
                return;
            }
            // B.11 N36: o foco saiu da janela — esconde a barra do menu se a
            // máquina do Alt a tinha visível (o `autoHideMenuBar` do Electron);
            // a janela fechada sai do mapa (o sidechat reaberto nasce oculto).
            if matches!(evento, WindowEvent::Focused(false)) {
                menu::ao_perder_foco(janela);
            }
            if matches!(evento, WindowEvent::Destroyed) {
                menu::esquecer_janela(janela.label());
            }
            memoria_webview::ao_evento_janela(janela, evento);
            // B.11 fatia 5: a janela lateral desanexada avisa a principal
            // quando fecha (o shim limpa a preferência e reabre o painel) e
            // quando muda de lugar/tamanho (para lembrar os limites).
            if janela.label() == janela::ROTULO_LATERAL {
                match evento {
                    WindowEvent::Destroyed => {
                        let _ = janela.emit_to("principal", "casca-sidechat-fechou", ());
                    }
                    WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
                        if let (Ok(posicao), Ok(tamanho)) =
                            (janela.outer_position(), janela.outer_size())
                        {
                            let escala = janela.scale_factor().unwrap_or(1.0);
                            let _ = janela.emit_to(
                                "principal",
                                "casca-sidechat-limites",
                                serde_json::json!({
                                    "x": posicao.x as f64 / escala,
                                    "y": posicao.y as f64 / escala,
                                    "width": tamanho.width as f64 / escala,
                                    "height": tamanho.height as f64 / escala,
                                }),
                            );
                        }
                    }
                    _ => {}
                }
                return;
            }
            // B.11 fatia 11 (nº 6): a janela escondida da impressão não é a
            // casca — fechar ela não dispara o flush de saída nem grava
            // limites de janela como se fosse a principal. Medido na sonda:
            // sem esta guarda o fechamento da janela de impressão encerrava
            // o app no meio da captura e o invoke nunca assentava.
            if janela.label() == impressao::ROTULO_JANELA
                || janela.label() == material_pdf::ROTULO_JANELA
            {
                return;
            }
            /* Fiel `desk/main.cjs:184,195`: minimizar/restaurar a principal
               emite o ciclo de estudo; `Focused`/`Resized` são os avisos que
               o Tauri dá para ler `is_minimized` e a transição pura
               (`ciclo_minimizada`) evita evento repetido. */
            if janela.label() == "principal"
                && matches!(evento, WindowEvent::Focused(_) | WindowEvent::Resized(_))
            {
                if let Ok(minimizada) = janela.is_minimized() {
                    let antes =
                        JANELA_MINIMIZADA.swap(minimizada, std::sync::atomic::Ordering::SeqCst);
                    if let Some(tipo) = ciclo_minimizada(antes, minimizada) {
                        emitir_ciclo_estudo(janela, tipo);
                    }
                }
            }
            match evento {
                WindowEvent::DragDrop(tauri::DragDropEvent::Drop {paths, position}) => {
                    use tauri::Manager;
                    diag!(
                        "[casca-janela] solto caminhos={} posicao={position:?}",
                        paths.len()
                    );
                    if let Some(concessoes) =
                        janela.app_handle().try_state::<concessoes::EstadoConcessoes>()
                    {
                        concessoes.registrar_soltos_reais(paths.iter());
                    }
                    let carga = serde_json::json!({
                        "paths": paths.iter().map(|p| p.to_string_lossy().into_owned()).collect::<Vec<_>>(),
                        "position": {"x": position.x, "y": position.y},
                        "scaleFactor": janela.scale_factor().unwrap_or(1.0),
                    });
                    let _ = janela.emit("casca-pdf-soltado", carga);
                }
                WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
                    /* Com o mini ligado, o gesto lembra os bounds do
                       mini (throttle de 350 ms no host); fora dele, o
                       espelho `janela-limites.json` da B.9 segue. */
                    use tauri::Manager;
                    let estado_mini = janela
                        .app_handle()
                        .try_state::<std::sync::Arc<janela::EstadoMini>>();
                    let mini_ligado = estado_mini
                        .as_ref()
                        .is_some_and(|estado| estado.ligado(janela.label()));
                    if mini_ligado {
                        if let (Some(estado_mini), Some(janela_web)) = (
                            estado_mini,
                            janela.app_handle().get_webview_window(janela.label()),
                        ) {
                            estado_mini.lembrar_se_devido(&janela_web, &dir_casca());
                        }
                    } else {
                        guardar_limites_atualizados(janela);
                    }
                }
                // B.10 (`onSaveFlush` fiel): fechar a casca real primeiro
                // pede o flush da UI ao renderer; o shim responde com
                // `casca_fechar_janela` quando os saves terminam.
                // Espelho de `sidechat-window-host.cjs:211-215`: só fecha
                // a lateral solta quando o fechamento da principal prossegue.
                WindowEvent::CloseRequested { api, .. } => {
                    let casca_real = casca_real_ligada();
                    let fechando_apos_flush =
                        FECHANDO_APOS_FLUSH.load(std::sync::atomic::Ordering::SeqCst);
                    if casca_real && !fechando_apos_flush {
                        api.prevent_close();
                        if !fechamento::ESPERA.pedir() {
                            return;
                        }
                        diag!("[casca-janela] fechamento pedido; aguardando flush da UI");
                        /* Fiel `before-quit` (`desk/main.cjs:445-451`): o freeze
                           do ciclo de estudo entra antes do flush/fechar. */
                        emitir_ciclo_estudo(janela, "freeze");
                        let _ = janela.emit_to("principal", "casca-save-flush", ());
                        use tauri::Manager;
                        let app = janela.app_handle().clone();
                        std::thread::spawn(move || {
                            let concluido = || FECHANDO_APOS_FLUSH.load(std::sync::atomic::Ordering::SeqCst);
                            if fechamento::ESPERA.venceu(concluido) {
                                diag!("[casca-janela] teto do flush estourou; fechando à força");
                                let alvo = app.clone();
                                let _ = app.run_on_main_thread(move || { let _ = fechar_principal(&alvo); });
                            }
                        });
                    } else if deve_fechar_lateral_no_fechamento(
                        janela.label(),
                        casca_real,
                        fechando_apos_flush,
                    ) {
                        use tauri::Manager;
                        fechar_lateral_se_aberta(janela.app_handle());
                    }
                }
                // B.11 D27/D28: com a janela morta, o arquivo da ponte
                // desta partida sai (o `close` fiel); o processo encerra em seguida.
                WindowEvent::Destroyed => {
                    use tauri::Manager;
                    if deve_fechar_lateral_na_destruicao(janela.label()) {
                        fechar_lateral_se_aberta(janela.app_handle());
                    }
                    if let Some(transporte) =
                        janela.app_handle().try_state::<ambitus::TransporteAmbitus>()
                    {
                        ambitus::encerrar(transporte.inner());
                    }
                }
                // `nativeTheme.on('updated')` fiel (`desk/main.cjs:177`):
                // reaplica o ícone quando o tema do sistema muda.
                WindowEvent::ThemeChanged(_) if janela.label() == "principal" => {
                    use tauri::Manager;
                    aparencia::reaplicar_icone_no_tema_do_sistema(janela.app_handle());
                }
                _ => {}
            }
        })
        .setup(move |app| {
            // Primeira abertura: cópia única da 1.5.3 para a pasta
            // própria, antes de qualquer uso dela; falha mostra
            // diálogo e encerra sem criar o destino.
            if !com_copia {
                match migrar_pasta_propria_uma_vez(&Default::default()) {
                    Ok(migrou) => preparar_partida(app.handle(), migrou, estado_boot, idioma_inicial),
                    Err(recusa) => boot_recusado::recusar(app.handle(), recusa),
                }
                return Ok(());
            }
            janela_copia::rodar(
                app.handle(),
                idioma_da_url,
                tema_da_versao_anterior(),
                migrar_pasta_propria_uma_vez,
                move |app, copiada| match copiada {
                    Ok(migrou) => {
                        criar_principal(app);
                        preparar_partida(app, migrou, estado_boot, idioma_inicial);
                    }
                    Err(recusa) => boot_recusado::recusar(app, recusa),
                },
            );
            Ok(())
        })
        .invoke_handler(boot_recusado::com_guarda(tauri::generate_handler![
            config_inicial,
            ler_pdf,
            ler_pdf_inicio,
            ler_pdf_faixa,
            emitir_evento,
            registrar_log,
            verificar_atualizacao,
            instalar_atualizacao,
            reiniciar_atualizacao,
            atualizador_resultado,
            atualizador_progresso,
            casca_fechar_janela,
            casca_flush_em_curso,
            casca_config,
            casca_gravar_estado,
            casca_abrir_pdf,
            casca_arxiv_baixar,
            casca_rotulos_get,
            casca_rotulos_save,
            ggb::casca_ggb_guardados_ler,
            ggb::casca_ggb_guardados_gravar,
            ggb_cache::casca_ggb_cache_ler,
            ggb_cache::casca_ggb_cache_gravar,
            ggb_cache::casca_ggb_cache_apagar,
            ggb_pack::casca_ggb_pack_instalar,
            opencode_instalar::casca_opencode_instalavel,
            opencode_instalar::casca_opencode_instalar,
            tutor::casca_tutor_subir,
            tutor::casca_tutor_parar,
            tutor::casca_tutor_http,
            tutor::casca_tutor_oauth_iniciar,
            tutor::casca_tutor_oauth_abrir,
            tutor::casca_tutor_oauth_remover,
            tutor::casca_zen_ao_vivo,
            tutor::casca_tutor_sse_abrir,
            tutor::casca_tutor_sse_fechar,
            tutor::casca_tutor_perfil,
            tutor::casca_tutor_pasta_conversa,
            tutor::casca_tutor_pasta_tinta,
            cadernos::casca_cadernos_limpar,
            mesa_mcp::casca_mesa_registro,
            mesa_mcp::casca_mesa_mcp_registrar,
            mesa::casca_mesa_responder,
            impressao::casca_mesa_imprimir,
            conferir::casca_capturar_listar,
            conferir::casca_capturar_janela,
            conferir::casca_conferir_global_obter,
            conferir::casca_conferir_global_definir,
            config::casca_config_ler,
            config_corrompida::casca_config_aviso,
            config::casca_config_gravar,
            config::casca_cursos_descobrir,
            config::casca_bookmarks_ler,
            config::casca_bookmarks_gravar,
            config::casca_listar_pdfs,
            config::casca_primeira_resolver,
            config::casca_primeira_preparar,
            primeira_abertura::casca_primeira_guardar,
            primeira_abertura::casca_primeira_retomar,
            primeira_abertura::casca_primeira_reabrir,
            primeira_abertura::casca_captura_liberada,
            primeira_abertura::casca_captura_pedir,
            primeira_abertura::casca_xournal_achado,
            config::casca_primeira_defaults,
            config::casca_opencode_detectado,
            janela::casca_titulo,
            janela::casca_ggb_capturar_vista,
            phone::casca_phone_start,
            phone::casca_phone_stop,
            phone::casca_phone_status,
            phone::casca_phone_materia,
            janela::casca_xopp_mtime,
            janela::casca_xopp_canonico,
            #[cfg(any(feature = "prova-sondas", feature = "prova-phone", debug_assertions))]
            janela::casca_lado_prova,
            #[cfg(any(feature = "prova-relogio", debug_assertions))]
            janela::casca_relogio_prova,
            #[cfg(any(feature = "prova-sondas", debug_assertions))]
            janela::casca_storage_prova,
            janela::casca_sidechat_sempre_topo,
            janela::casca_sidechat_estado,
            janela::casca_sidechat_pedir,
            janela::casca_sidechat_responder,
            janela::casca_sidechat_avisar,
            janela::casca_sidechat_soltar,
            janela::casca_sidechat_focar_webview,
            janela::casca_sidechat_fechar,
            janela::casca_zoom,
            janela::casca_badge,
            janela::casca_abrir_externo,
            janela::casca_escolher,
            cofre::casca_cofre_status,
            cofre::casca_cofre_gravar,
            cofre::casca_cofre_apagar,
            cofre::casca_cofre_testar,
            cofre::casca_auth_info,
            cofre::casca_auth_usar,
            janela::casca_confirmar,
            janela::casca_exportar_chat,
            estudo::casca_estudo_ler,
            estudo::casca_estudo_gravar,
            estudo::casca_cartao_gravar,
            estudo::casca_estudo_quarentenar,
            casca_estudo_ocioso,
            legado::casca_legado_listar,
            legado::casca_legado_ler,
            legado::casca_legado_ler_base64,
            conversas::casca_conversa_ler,
            conversas::casca_conversa_gravar,
            conversas::casca_conversa_turno_remover,
            anexos_conversa::casca_conversa_anexo_gravar,
            anexos_conversa::casca_conversa_remover,
            lateral::casca_lateral_listar,
            lateral::casca_lateral_ler,
            lateral::casca_lateral_gravar,
            lateral::casca_lateral_antiga_ler,
            lateral::casca_lateral_antiga_remover,
            estudo::casca_curso_pdfs_listar,
            livre::casca_free_material_gravar,
            livre::casca_free_material_apagar,
            livre::casca_curso_material_gravar,
            livre::casca_curso_material_apagar,
            material_pdf::casca_material_gerar_pdf,
            promocao::casca_livre_promover_preparar,
            promocao::casca_livre_promover_plano,
            promocao::casca_livre_promover_commit,
            promocao::casca_livre_promover_desfazer,
            promocao::casca_livre_promover_esquecer,
            promocao::casca_livre_promover_listar,
            promocao::casca_livre_promover_legado,
            promocao_alvos::casca_livre_promover_alvo,
            promocao_alvos::casca_livre_promover_conferir,
            promocao_alvos::casca_livre_promover_devolver,
            promocao::casca_livre_material_copiar,
            promocao_diario::casca_livre_diario_abrir,
            promocao_diario::casca_livre_diario_marcar,
            promocao_diario::casca_livre_diario_restaurar,
            promocao_diario::casca_livre_diario_concluir,
            promocao_diario::casca_livre_diarios_listar,
            estudo::casca_livro_ler,
            estudo::casca_livro_gravar,
            estudo::casca_livro_bak,
            estudo::casca_livros_listar,
            estudo::casca_livro_referencia_existe,
            estudo::casca_curso_notas_listar,
            estudo::casca_curso_notas_ler,
            estudo::casca_curso_notas_gravar,
            estudo::casca_curso_notas_criar,
            estudo::casca_curso_revelar,
            estudo::casca_curso_pasta_abrir,
            estudo::casca_curso_obsidian,
            estudo::casca_curso_abrir_obsidian,
            estudo::casca_atividade_doc_gravar,
            atividade_loja::casca_atividade_loja_ler_index,
            atividade_loja::casca_atividade_loja_gravar_index,
            atividade_loja::casca_atividade_loja_ler_state,
            atividade_loja::casca_atividade_loja_gravar_state,
            atividade_loja::casca_atividade_loja_ler_doc,
            atividade_loja::casca_atividade_loja_gravar_doc,
            atividade_loja::casca_atividade_loja_listar_pastas,
            estudo::casca_pdf_resolver,
            chatpdf::casca_chat_pdf_validar,
            chatpdf::casca_chat_pdf_conceder,
            chatpdf::casca_chat_pdf_autorizar,
            chatpdf::casca_chat_pdf_concedidos,
            estudo::casca_caminho_real,
            estudo::casca_stat_simples,
            estudo::ler_xopp,
            estudo::casca_caderno_exportar,
            menu::casca_menu_atualizar,
            menu::casca_menu_alt,
            aparencia::casca_aparencia_janela,
            barra_titulo::casca_barra_modo,
            barra_titulo::casca_barra_overlay,
            barra_titulo::casca_barra_menu,
            barra_titulo::casca_luzes,
            barra_titulo::casca_janela_controle,
            barra_titulo::casca_janela_estado,
            notificacao::casca_notificar,
            desklog::casca_desk_log,
            desklog::casca_abrir_log,
            area_transferencia::casca_area_copiar,
            area_transferencia::casca_area_colar,
            desklog::casca_abrir_caminho,
            pending::casca_pending_ler,
            pending::casca_tray_gravar,
            pending::casca_fila_gravar,
            retomada::casca_retomada_ler,
            retomada::casca_retomada_gravar,
            retomada::casca_retomada_limpar,
            janela::casca_pdf_soltado_validar,
            janela::casca_mini_modo,
            midia::casca_midia_imagem_ler,
            midia::casca_midia_imagem_abrir,
            midia::casca_midia_historico_ler,
            midia_registro::casca_midia_historico_gravar,
            janela::casca_abrir_pasta,
            copia::casca_copia_listar,
            copia::casca_copia_conferir,
            copia::casca_copia_podar,
            copia::casca_copia_atividade,
            copia::casca_copia_guardar_destino,
            copia::casca_copia_status_ler,
            copia::casca_copia_status_gravar,
            copia::casca_copia_config_ler,
            copia::casca_copia_config_gravar,
            copiacria::casca_copia_criar,
            restauracao::casca_copia_preparar,
            restauracao::casca_copia_confirmar_restauracao,
            restauracao::casca_copia_aplicar,
            restauracao::casca_copia_cancelar,
            restauracao::casca_copia_recuperar,
            pacote::casca_pacote_exportar,
            pacote::casca_pacote_preparar,
            pacote::casca_pacote_importar,
            adocao::casca_adocao_iniciar,
            adocao::casca_adocao_ler_local,
            adocao::casca_adocao_gravar_loja,
            adocao::casca_adocao_confirmar,
            adocao::casca_adocao_desfazer,
            adocao::casca_adocao_ler_loja_pacote,
            adocao::casca_adocao_conversa_dentro,
            adocao::casca_adocao_ler_conversa_pacote,
            adocao::casca_adocao_criar_conversa,
            adocao::casca_adocao_resolver_caminho,
            adocao::casca_adocao_eh_absoluto,
            adocao::casca_adocao_dentro_raizes,
            ambitus::casca_ambitus_responder,
            ambitus::casca_ambitus_identidade,
            ambitus::casca_ambitus_pronto,
            ambitus::casca_ambitus_lancar,
            sobre::casca_xournal_versao,
            sobre::casca_opencode_fatos,
            sobre::casca_xournal_ultima_pagina,
            sobre::casca_xournal_ultima_json,
            janela::casca_opencode_abrir_console,
            relato::casca_relato_fatos,
            relato::casca_relato_abrir,
        ]))
        .build(contexto)
        .expect("erro ao construir o app Tauri");
    #[cfg(unix)]
    {
        let handle = aplicacao.handle().clone();
        let _ = opencode_sinais::instalar(move || {
            use tauri::Manager;
            let parada = handle.clone();
            let (tx, rx) = std::sync::mpsc::channel();
            std::thread::spawn(move || {
                let _ = parada.state::<tutor::EstadoTutor>().parar();
                let _ = tx.send(());
            });
            let _ = rx.recv_timeout(opencode_sinais::PRAZO_SAIDA);
            handle.exit(0);
        });
    }
    aplicacao.run(|app_handle, evento| {
            if boot_recusado::recusado() {
                return;
            }
            #[cfg(target_os = "macos")]
            if matches!(evento, tauri::RunEvent::Ready) {
                encerrar_macos::instalar(app_handle);
            }
            /* Durante a cópia não há UI com o que gravar: sai na hora. */
            if janela_copia::em_curso() {
                return;
            }
            if matches!(evento, tauri::RunEvent::Exit) {
                use tauri::Manager;
                geometria::descarregar_limites();
                let _ = app_handle.state::<tutor::EstadoTutor>().parar();
                #[cfg(feature = "atualizador")]
                if fechamento::reinicio_pedido() {
                    instalar_pacote_na_saida(app_handle);
                }
            }
            /* P2-10: o Sair/⌘Q do menu passa pelo `ExitRequested`, não pelo
               `CloseRequested` da janela — sem este braço, sair pelo menu
               pulava o flush dos saves pendentes que o `before-quit`
               fiel garantia. Na casca real, a primeira saída é adiada,
               o `casca-save-flush` sai para a principal e o shim responde
               com `casca_fechar_janela` (que então sai pelo menu); o teto
               de 3 s força a saída se a UI não responder. */
            if let tauri::RunEvent::ExitRequested { api, .. } = evento {
                use tauri::Emitter;
                use tauri::Manager;
                let flush_concluido = FECHANDO_APOS_FLUSH.load(std::sync::atomic::Ordering::SeqCst);
                let teto_forcado = SAIDA_FORCADA.load(std::sync::atomic::Ordering::SeqCst);
                if saida_precisa_de_flush(casca_real_ligada(), flush_concluido, teto_forcado) {
                    api.prevent_exit();
                    SAINDO_PELO_MENU.store(true, std::sync::atomic::Ordering::SeqCst);
                    diag!("[casca-janela] saída pelo menu pedida; aguardando flush da UI");
                    if let Some(janela) = app_handle.get_webview_window("principal") {
                        /* Fiel `before-quit` (`desk/main.cjs:445-451`): freeze
                           antes do flush que adia a saída. */
                        emitir_ciclo_estudo(&janela, "freeze");
                        let _ = janela.emit_to("principal", "casca-save-flush", ());
                    }
                    let handle = app_handle.clone();
                    std::thread::spawn(move || {
                        std::thread::sleep(std::time::Duration::from_millis(3000));
                        if !FECHANDO_APOS_FLUSH.load(std::sync::atomic::Ordering::SeqCst) {
                            SAIDA_FORCADA.store(true, std::sync::atomic::Ordering::SeqCst);
                            diag!("[casca-janela] teto do flush estourou; saindo à força");
                            fechamento::sair(&handle);
                        }
                    });
                }
            }
        });
}

#[cfg(test)]
mod test_idioma_e_saida {
    use super::{locale_do_ambiente, primeiro_locale_preferido, resolver_idioma_ui, saida_precisa_de_flush};

    #[test]
    fn lista_de_linguas_do_windows_vira_textos_na_ordem() {
        let lista: Vec<u16> = "pt-BR\0en-US\0\0lixo".encode_utf16().collect();
        assert_eq!(crate::linguas_da_lista_windows(&lista), ["pt-BR", "en-US"]);
        assert!(crate::linguas_da_lista_windows(&[0, 0]).is_empty());
        assert!(crate::linguas_da_lista_windows(&[]).is_empty());
    }

    #[cfg(windows)]
    #[test]
    fn windows_diz_a_lingua_da_interface() {
        let linguas = crate::linguas_da_interface_windows();
        assert!(linguas.first().is_some_and(|l| l.len() >= 2), "recebido {linguas:?}; esperado ao menos uma língua");
    }

    #[test]
    fn idioma_resolve_salvo_manda_e_virgem_segue_o_sistema() {
        /* P2-5/P2-6: o `resolveUi` fiel, nos dois locales do virgem. */
        assert_eq!(resolver_idioma_ui(Some("en"), "pt-BR"), "en");
        assert_eq!(resolver_idioma_ui(Some("pt-BR"), "en-US"), "pt-BR");
        assert_eq!(resolver_idioma_ui(None, "en-US"), "en");
        assert_eq!(resolver_idioma_ui(None, "pt-BR"), "pt-BR");
        assert_eq!(resolver_idioma_ui(None, "PT-PT"), "pt-BR");
        assert_eq!(resolver_idioma_ui(None, "fr-FR"), "en");
        assert_eq!(resolver_idioma_ui(Some("fr"), "pt-BR"), "pt-BR");
        assert_eq!(resolver_idioma_ui(None, ""), "en");
    }

    #[test]
    fn locale_preferido_e_a_primeira_lingua_da_lista() {
        /* Caso B da varredura (14/12): AppleLanguages pt-BR primeiro
           com LANG=C — o sistema resolve pt-BR (o `app.getLocale()`). */
        assert_eq!(primeiro_locale_preferido(&["pt-BR".to_string(), "en".to_string()], "en_US"), "pt-BR");
        assert_eq!(primeiro_locale_preferido(&["en-BR".to_string(), "pt-BR".to_string()], "en_US"), "en-BR");
        assert_eq!(primeiro_locale_preferido(&[], "en_US"), "en_US");
        assert_eq!(primeiro_locale_preferido(&["  ".to_string()], "pt_BR"), "pt_BR");
        assert_eq!(resolver_idioma_ui(None, &primeiro_locale_preferido(&["pt-BR".to_string()], "en_US")), "pt-BR");
    }

    #[test]
    fn locale_do_linux_segue_a_ordem_do_glib() {
        let com = |vars: &[(&str, &str)]| {
            locale_do_ambiente(|nome| vars.iter().find(|(n, _)| *n == nome).map(|(_, v)| v.to_string()))
        };
        assert_eq!(com(&[("LANG", "pt_BR.UTF-8")]), "pt_BR.UTF-8");
        /* Sistema em inglês com formatos do Brasil, e o contrário. */
        assert_eq!(com(&[("LANGUAGE", "en_US:en"), ("LANG", "pt_BR.UTF-8")]), "en_US");
        assert_eq!(com(&[("LANGUAGE", "pt_BR:pt:en"), ("LANG", "en_US.UTF-8")]), "pt_BR");
        assert_eq!(com(&[("LANGUAGE", ""), ("LC_MESSAGES", "pt_PT.UTF-8"), ("LANG", "en_US")]), "pt_PT.UTF-8");
        assert_eq!(com(&[("LANGUAGE", "C"), ("LC_ALL", "pt_BR.UTF-8"), ("LANG", "en_US")]), "pt_BR.UTF-8");
        assert_eq!(com(&[]), "");
    }

    /// Sem idioma salvo, a primeira abertura segue a primeira língua do sistema,
    /// conferida aqui contra o que o próprio sistema responde.
    #[cfg(any(windows, target_os = "macos"))]
    #[test]
    fn locale_do_mac_e_do_windows_e_a_primeira_lingua_do_sistema() {
        if std::env::var_os("LEARNING_DESK_LOCALE").is_some() {
            return;
        }
        let (programa, args): (_, &[&str]) = if cfg!(windows) {
            ("powershell", &["-NoProfile", "-Command", "(Get-UICulture).Name"])
        } else {
            ("/usr/bin/defaults", &["read", "-g", "AppleLanguages"])
        };
        let saida = std::process::Command::new(programa).args(args).output().unwrap();
        let texto = String::from_utf8_lossy(&saida.stdout);
        let Some(esperado) = texto
            .split(|c: char| !(c.is_ascii_alphanumeric() || c == '-' || c == '_'))
            .find(|parte| !parte.is_empty())
        else {
            return; // sem lista de línguas neste computador
        };
        let lido = super::locale_sistema_do_processo();
        assert_eq!(lido.replace('_', "-").to_lowercase(), esperado.replace('_', "-").to_lowercase());
    }

    #[test]
    fn janela_nasce_no_tamanho_salvo_e_nunca_abaixo_do_minimo() {
        use super::{contexto_do_app, geometria::Limites, nascer_no_tamanho_salvo};
        let medida = |salvos: Option<(f64, f64)>| {
            let mut contexto = contexto_do_app::<tauri::test::MockRuntime>();
            nascer_no_tamanho_salvo(&mut contexto, salvos.map(|(width, height)| Limites { x: 1430.0, y: 120.0, width, height }));
            let janela = &contexto.config().app.windows[0];
            (janela.width, janela.height)
        };
        assert_eq!(medida(Some((1100.0, 700.0))), (1100.0, 700.0));
        assert_eq!(medida(Some((300.0, 200.0))), (720.0, 650.0));
        assert_eq!(medida(None), (1600.0, 1020.0));
    }

    #[test]
    fn primeira_abertura_usa_o_idioma_guardado_na_versao_anterior() {
        use super::{idioma_da_primeira_pagina, idioma_da_versao_anterior};
        let mesa = std::env::temp_dir().join(format!("summa-idioma-anterior-{}", std::process::id()));
        let runtime = mesa.join("dados");
        std::fs::create_dir_all(&runtime).unwrap();
        assert_eq!(idioma_da_versao_anterior(&mesa), None);
        std::fs::write(mesa.join("config.json"), serde_json::json!({"runtimePath": runtime}).to_string()).unwrap();
        std::fs::write(runtime.join("desk.json"), r#"{"uiLanguage":"en"}"#).unwrap();
        assert_eq!(idioma_da_versao_anterior(&mesa).as_deref(), Some("en"));
        std::fs::write(runtime.join("desk.json"), r#"{"uiLanguage":"auto"}"#).unwrap();
        assert_eq!(idioma_da_versao_anterior(&mesa), None);
        let _ = std::fs::remove_dir_all(&mesa);
        assert_eq!(idioma_da_primeira_pagina(Some("pt-BR"), "pt-BR", true), "pt-BR");
    }

    #[test]
    fn janela_abre_direto_na_casca_real_com_idioma_e_tema() {
        use super::{configurar_url_inicial, contexto_do_app, url_da_casca_inicial};
        assert_eq!(url_da_casca_inicial("pt-BR", None), "casca.html?lang=pt-BR");
        assert_eq!(url_da_casca_inicial("en", Some("escuro")), "casca.html?lang=en&tema=escuro");
        assert_eq!(url_da_casca_inicial("en", Some("invalido")), "casca.html?lang=en");
        assert_eq!(url_da_casca_inicial("", Some("claro")), "casca.html?tema=claro");

        let mut contexto = contexto_do_app::<tauri::test::MockRuntime>();
        configurar_url_inicial(&mut contexto, true, "en", Some("claro"));
        assert_eq!(
            contexto.config().app.windows[0].url,
            tauri::WebviewUrl::App("casca.html?lang=en&tema=claro".into())
        );

        let mut contexto_calco = contexto_do_app::<tauri::test::MockRuntime>();
        let padrao = contexto_calco.config().app.windows[0].url.clone();
        configurar_url_inicial(&mut contexto_calco, false, "pt-BR", None);
        assert_eq!(contexto_calco.config().app.windows[0].url, padrao);
    }

    #[test]
    fn check_do_boot_roda_com_a_feature_sem_variavel_de_teste() {
        use super::verifica_no_boot;
        assert!(verifica_no_boot(true, false));
        assert!(!verifica_no_boot(false, false));
        assert!(verifica_no_boot(false, true));
    }

    #[test]
    fn saida_so_precisa_de_flush_na_primeira_vez_da_casca_real() {
        /* P2-10: adia só a primeira saída da casca real; a repetida (a que
           a própria saída dispara) e a forçada pelo teto passam. */
        assert!(saida_precisa_de_flush(true, false, false));
        assert!(!saida_precisa_de_flush(true, true, false));
        assert!(!saida_precisa_de_flush(true, false, true));
        assert!(!saida_precisa_de_flush(false, false, false));
    }
}

#[cfg(test)]
mod test_abrir_pdf {
    use super::via_abertura_pdf;

    #[test]
    fn origem_eh_sempre_dialogo() {
        assert_eq!(via_abertura_pdf(false), "dialogo-nativo");
        assert_eq!(via_abertura_pdf(true), "costura");
    }
}

#[cfg(test)]
mod test_rotulos {
    use super::{
        caminho_rotulos_em, importar_rotulos_do_estado, mapa_rotulos_de, quarentenar_rotulos_em, rotulos_aplicar,
        ROTULOS_MAX_ENTRADAS,
    };

    #[test]
    fn grava_apaga_e_recusa_com_o_teto_da_summa() {
        let mut mapa = serde_json::Map::new();
        assert_eq!(rotulos_aplicar(&mut mapa, "/tmp/a.pdf", Some(-3)), Ok(Some(-3)));
        assert_eq!(mapa.get("/tmp/a.pdf").and_then(|v| v.as_i64()), Some(-3));
        assert_eq!(rotulos_aplicar(&mut mapa, "/tmp/a.pdf", None), Ok(None));
        assert!(!mapa.contains_key("/tmp/a.pdf"));
        let erro = rotulos_aplicar(&mut mapa, "/tmp/a.pdf", Some(1_000_001)).unwrap_err();
        assert!(erro.contains("1000001") && erro.contains("1000000"), "erro: {erro}");
        let erro = rotulos_aplicar(&mut mapa, "/tmp/a.txt", Some(1)).unwrap_err();
        assert!(erro.contains("/tmp/a.txt"), "erro: {erro}");
    }

    fn dir_rotulos_teste(rotulo: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "summa-rotulos-{rotulo}-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0)
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn chave_nova_no_teto_de_2000_recusa_atualizar_e_apagar_passa() {
        let mut mapa = serde_json::Map::new();
        for i in 0..ROTULOS_MAX_ENTRADAS {
            mapa.insert(format!("/tmp/{i}.pdf"), serde_json::json!(i as i64));
        }
        let erro = rotulos_aplicar(&mut mapa, "/tmp/nova.pdf", Some(1)).unwrap_err();
        assert!(erro.contains("2000"), "erro: {erro}");
        assert_eq!(rotulos_aplicar(&mut mapa, "/tmp/0.pdf", Some(7)), Ok(Some(7)));
        assert_eq!(rotulos_aplicar(&mut mapa, "/tmp/0.pdf", None), Ok(None));
        assert_eq!(rotulos_aplicar(&mut mapa, "/tmp/nova.pdf", Some(1)), Ok(Some(1)));
    }

    #[test]
    fn ajustes_da_153_entram_uma_vez_e_nao_cobrem_os_do_app_novo() {
        let dir = dir_rotulos_teste("importar");
        let estado = r#"{"pdfPageOffsets":{"/tmp/livro.pdf":-16,"/tmp/x.txt":3,"/tmp/b.pdf":"7"}}"#;
        std::fs::write(dir.join("estado.json"), estado).unwrap();
        importar_rotulos_do_estado(&dir);
        let (mapa, _) = mapa_rotulos_de(&dir);
        assert_eq!(serde_json::Value::Object(mapa), serde_json::json!({"/tmp/livro.pdf": -16}));
        std::fs::write(caminho_rotulos_em(&dir), "{}").unwrap();
        importar_rotulos_do_estado(&dir);
        assert!(mapa_rotulos_de(&dir).0.is_empty(), "o que a pessoa apagou não volta");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn corrompido_le_vazio_marcado_e_quarentena_preserva_o_arquivo() {
        let dir = dir_rotulos_teste("corrupto");
        assert_eq!(mapa_rotulos_de(&dir), (serde_json::Map::new(), false));
        std::fs::write(caminho_rotulos_em(&dir), "{lixo").unwrap();
        let (mapa, corrupto) = mapa_rotulos_de(&dir);
        assert!(corrupto && mapa.is_empty());
        let bak = quarentenar_rotulos_em(&dir).expect("quarentena renomeia");
        assert!(bak.contains("rotulos-pagina.corrupt-"), "bak: {bak}");
        assert!(std::path::Path::new(&bak).exists());
        assert!(!caminho_rotulos_em(&dir).exists());
        std::fs::write(caminho_rotulos_em(&dir), "[1,2]").unwrap();
        assert!(mapa_rotulos_de(&dir).1);
        let _ = std::fs::remove_dir_all(&dir);
    }
}

#[cfg(test)]
mod test_base64 {
    use super::base64_codificar;

    #[test]
    fn vetores_conhecidos() {
        assert_eq!(base64_codificar(b""), "");
        assert_eq!(base64_codificar(b"f"), "Zg==");
        assert_eq!(base64_codificar(b"fo"), "Zm8=");
        assert_eq!(base64_codificar(b"foo"), "Zm9v");
        assert_eq!(base64_codificar(b"foob"), "Zm9vYg==");
        assert_eq!(base64_codificar(b"fooba"), "Zm9vYmE=");
        assert_eq!(base64_codificar(b"foobar"), "Zm9vYmFy");
    }

    #[test]
    fn todos_os_bytes_tem_comprimento_esperado() {
        let bytes: Vec<u8> = (0u16..=255).map(|n| n as u8).collect();
        let codificado = base64_codificar(&bytes);
        assert_eq!(codificado.len(), bytes.len().div_ceil(3) * 4);
        assert!(codificado.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'+' || b == b'/' || b == b'='));
    }
}

#[cfg(test)]
mod test_limite_pdf_finalidade {
    use super::{casca_dir_valido, limite_pdf_da_finalidade};

    #[test]
    fn tutor_usa_o_teto_do_resolver_e_chat_contar_o_teto_do_chat() {
        assert_eq!(
            limite_pdf_da_finalidade("tutor"),
            (Some(crate::estudo::PDF_MAX_BYTES_RESOLVER), false)
        );
        assert_eq!(
            limite_pdf_da_finalidade("chat-contar"),
            (Some(crate::chatpdf::MAX_BYTES), true)
        );
        assert_eq!(limite_pdf_da_finalidade("leitor"), (None, false));
    }

    #[test]
    fn casca_dir_vazio_fecha_com_erro_nomeado() {
        let erro = casca_dir_valido("", "prova_casca_dir").unwrap_err();
        assert!(erro.contains("prova_casca_dir"), "{erro}");
        assert!(erro.contains("casca_dir"), "{erro}");
        assert!(casca_dir_valido("/tmp/casca", "prova_casca_dir").is_ok());
    }
}

#[cfg(test)]
mod test_arxiv {
    use super::{codificar_id_query, extrair_titulo_arxiv, id_arxiv_valido};
    use std::io::{Read, Write};
    use std::net::TcpListener;

    #[test]
    fn ids_novos_e_antigos_passam() {
        assert!(id_arxiv_valido("1706.03762"));
        assert!(id_arxiv_valido("2401.00001v2"));
        assert!(id_arxiv_valido("cs/0501001"));
        assert!(id_arxiv_valido("math.GT/0309136"));
    }

    #[test]
    fn ids_com_traversal_ou_espaco_recusam() {
        assert!(!id_arxiv_valido(""));
        assert!(!id_arxiv_valido("../etc/passwd"));
        assert!(!id_arxiv_valido("2401.00001/../../x"));
        assert!(!id_arxiv_valido("2401.00001?url=mal"));
        assert!(!id_arxiv_valido("2401 00001"));
    }

    #[test]
    fn titulo_vem_da_entry_nao_do_feed() {
        let xml = "<feed><title>arXiv.org submissions</title><entry><title>Attention   Is\nAll You Need</title></entry></feed>";
        assert_eq!(extrair_titulo_arxiv(xml).as_deref(), Some("Attention Is All You Need"));
    }

    #[test]
    fn titulo_desescapa_xml_e_recusa_error() {
        let xml = "<entry><title>Redes &amp;lt; profundas &amp; mais</title></entry>";
        assert_eq!(extrair_titulo_arxiv(xml).as_deref(), Some("Redes &lt; profundas & mais"));
        assert_eq!(extrair_titulo_arxiv("<entry><title>Error</title></entry>"), None);
        assert_eq!(extrair_titulo_arxiv("<feed><title>so feed</title></feed>"), None);
    }

    #[test]
    fn query_codifica_barra_do_id_antigo() {
        assert_eq!(codificar_id_query("cs/0501001"), "cs%2F0501001");
        assert_eq!(codificar_id_query("1706.03762"), "1706.03762");
    }

    /// Fixture HTTP local (sem rede externa): serve o PDF sintético em
    /// `/pdf/<id>` e o XML da API em `/api/query`, como o arXiv real.
    /// Usa as bases injetadas (sem mutar env): roda também no passe negativo.
    #[test]
    fn baixa_pdf_e_titulo_da_fixture_local() {
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind da fixture");
        let porta = listener.local_addr().expect("porta da fixture").port();
        let servidor = std::thread::spawn(move || {
            for _ in 0..2 {
                let (mut fluxo, _) = listener.accept().expect("aceitar fixture");
                let mut pedido = [0u8; 4096];
                let lidos = fluxo.read(&mut pedido).expect("ler pedido da fixture");
                let texto = String::from_utf8_lossy(&pedido[..lidos]);
                let (cabeca, corpo) = if texto.starts_with("GET /pdf/") {
                    ("HTTP/1.1 200 OK\r\nContent-Type: application/pdf\r\n", "%PDF-1.4 fixture-sintetica".to_string())
                } else {
                    ("HTTP/1.1 200 OK\r\nContent-Type: application/atom+xml\r\n", "<feed><title>feed</title><entry><title>Titulo Da Fixture</title></entry></feed>".to_string())
                };
                let resposta = format!("{cabeca}Content-Length: {}\r\nConnection: close\r\n\r\n{corpo}", corpo.len());
                fluxo.write_all(resposta.as_bytes()).expect("responder fixture");
            }
        });
        let base = format!("http://127.0.0.1:{porta}");
        let resultado = tauri::async_runtime::block_on(super::baixar_arxiv_de("2401.00001", (base.clone(), base)));
        servidor.join().expect("fixture terminou");
        let baixado = resultado.expect("download da fixture");
        assert_eq!(baixado.titulo.as_deref(), Some("Titulo Da Fixture"));
        assert!(baixado.pdf_base64.starts_with("JVBERi0"), "base64 do PDF: {}", &baixado.pdf_base64[..12.min(baixado.pdf_base64.len())]);
    }

    #[cfg(any(feature = "prova-motores", debug_assertions))]
    #[test]
    fn arxiv_base_le_a_costura_de_prova() {
        let _trava = crate::prova_envs::TRAVA_ENV_TESTES
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        std::env::set_var("SUMMA_NATIVO_ARXIV_BASE", "http://127.0.0.1:9999/");
        let bases = super::bases_arxiv();
        std::env::remove_var("SUMMA_NATIVO_ARXIV_BASE");
        assert_eq!(
            bases,
            (
                "http://127.0.0.1:9999".to_string(),
                "http://127.0.0.1:9999".to_string()
            ),
            "com prova-motores/debug a env manda nos dois endpoints"
        );
    }

    #[cfg(not(any(feature = "prova-motores", debug_assertions)))]
    #[test]
    fn release_negativo_ignora_arxiv_base_mesmo_com_env_posta() {
        let _trava = crate::prova_envs::TRAVA_ENV_TESTES
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        std::env::set_var("SUMMA_NATIVO_ARXIV_BASE", "http://127.0.0.1:9/");
        let bases = super::bases_arxiv_de(crate::prova_envs::arxiv_base());
        std::env::remove_var("SUMMA_NATIVO_ARXIV_BASE");
        assert_eq!(
            bases,
            ("https://arxiv.org".to_string(), "https://export.arxiv.org".to_string()),
            "release sem prova-motores mantém as bases públicas mesmo com a costura posta"
        );
    }
}

#[cfg(test)]
mod test_costuras_inertes {
    use super::{
        autoteste_caderno_de, bases_arxiv_de, casca_real_ligada_de, dir_casca_de, dir_legado_de,
        pdf_dos_argumentos_de, resolver_pdf_casca, virgem_de,
    };
    use crate::janela::{lado_prova_de, MODOS_PROVA};

    /// Ordem do Duet (14:25 UTC, item 4): sem as variáveis de prova, o
    /// comportamento é o default de produção; com elas, o override vale.
    /// Os resolvedores puros recebem o valor já lido — nenhum teste aqui
    /// muta o ambiente do processo.
    #[test]
    fn pdf_sem_env_nem_argumento_nao_abre_material() {
        assert_eq!(resolver_pdf_casca(None, None), None);
        assert_eq!(resolver_pdf_casca(Some(String::new()), None), None);
        assert_eq!(resolver_pdf_casca(Some("   ".to_string()), None), None);
    }

    #[test]
    fn pdf_com_env_ou_argumento_abre_o_dito() {
        assert_eq!(
            resolver_pdf_casca(Some("/prova/env.pdf".to_string()), None),
            Some("/prova/env.pdf".to_string())
        );
        assert_eq!(
            resolver_pdf_casca(None, Some("/prova/arg.pdf".to_string())),
            Some("/prova/arg.pdf".to_string())
        );
        // A env presente manda sobre o argumento; env vazia cai nele.
        assert_eq!(
            resolver_pdf_casca(
                Some("/prova/env.pdf".to_string()),
                Some("/prova/arg.pdf".to_string())
            ),
            Some("/prova/env.pdf".to_string())
        );
        assert_eq!(
            resolver_pdf_casca(Some("  ".to_string()), Some("/prova/arg.pdf".to_string())),
            Some("/prova/arg.pdf".to_string())
        );
    }

    #[test]
    fn pdf_dos_argumentos_le_as_duas_formas() {
        assert_eq!(pdf_dos_argumentos_de(["--pdf".to_string(), "/a.pdf".to_string()].into_iter()), Some("/a.pdf".to_string()));
        assert_eq!(pdf_dos_argumentos_de(["--pdf=/b.pdf".to_string()].into_iter()), Some("/b.pdf".to_string()));
        assert_eq!(pdf_dos_argumentos_de(["--outra".to_string()].into_iter()), None);
        assert_eq!(pdf_dos_argumentos_de(Vec::<String>::new().into_iter()), None);
    }

    #[test]
    fn arxiv_sem_env_usa_as_bases_publicas() {
        let publica = (
            "https://arxiv.org".to_string(),
            "https://export.arxiv.org".to_string(),
        );
        assert_eq!(bases_arxiv_de(None), publica);
        assert_eq!(bases_arxiv_de(Some(String::new())), publica);
        assert_eq!(bases_arxiv_de(Some("   ".to_string())), publica);
    }

    #[test]
    fn arxiv_com_env_usa_a_base_dita_nos_dois_endpoints() {
        assert_eq!(
            bases_arxiv_de(Some("http://127.0.0.1:9999/".to_string())),
            (
                "http://127.0.0.1:9999".to_string(),
                "http://127.0.0.1:9999".to_string()
            )
        );
    }

    #[test]
    fn lado_prova_sem_env_e_vazio_e_so_os_modos_conhecidos_passam() {
        assert_eq!(lado_prova_de(None), "");
        assert_eq!(lado_prova_de(Some(String::new())), "");
        assert_eq!(lado_prova_de(Some("desconhecido".to_string())), "");
        for modo in MODOS_PROVA {
            assert_eq!(lado_prova_de(Some((*modo).to_string())), *modo);
        }
    }

    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    #[test]
    fn lado_prova_positivo_aceita_modo_comum_com_espacos_aparados() {
        assert_eq!(lado_prova_de(Some(" prova ".to_string())), "prova");
        assert!(!MODOS_PROVA.is_empty(), "com prova-sondas/debug a lista compila os modos comuns");
        assert_eq!(lado_prova_de(Some("antiloopback-1".to_string())), "antiloopback-1");
        assert_eq!(lado_prova_de(Some("antiloopback-65535".to_string())), "antiloopback-65535");
        for invalido in [
            "antiloopback-", "antiloopback-0", "antiloopback-0001", "antiloopback-65536",
            "antiloopback-99999", "antiloopback-12x", "antiloopback-12.3", "xantiloopback-12",
        ] {
            assert_eq!(lado_prova_de(Some(invalido.to_string())), "", "{invalido}");
        }
    }

    #[cfg(not(any(feature = "prova-sondas", feature = "prova-phone", debug_assertions)))]
    #[test]
    fn lado_prova_negativo_recusa_mesmo_os_modos_nominalmente_conhecidos() {
        assert!(MODOS_PROVA.is_empty(), "release negativo compila a lista vazia");
        for modo in ["prova", "lado", "phonepop", "pdfescala", "xournale2e"] {
            assert_eq!(
                lado_prova_de(Some(modo.to_string())),
                "",
                "release negativo recusa {modo} mesmo presente na env"
            );
        }
    }

    #[test]
    fn modos_prova_nao_tem_repetidos() {
        let mut vistos = std::collections::HashSet::new();
        for modo in MODOS_PROVA {
            assert!(vistos.insert(*modo), "modo de prova repetido em MODOS_PROVA: {modo}");
        }
    }

    /// R16: sem a env (e com `1`), a casca real está ligada por default;
    /// só o `0` explícito abre o calço. Regressão do gate invertido —
    /// se voltar ao `== Ok("1")`, o primeiro assert quebra.
    #[test]
    fn casca_ligada_por_default_e_so_o_zero_desliga() {
        assert!(casca_real_ligada_de(None));
        assert!(casca_real_ligada_de(Some(String::new())));
        assert!(casca_real_ligada_de(Some("1".to_string())));
        assert!(casca_real_ligada_de(Some("sim".to_string())));
        assert!(!casca_real_ligada_de(Some("0".to_string())));
        assert!(!casca_real_ligada_de(Some(" 0 ".to_string())));
    }

    /// R16: virgem é o default; só o `0` explícito o desliga.
    #[test]
    fn virgem_por_default_e_so_o_zero_desliga() {
        assert!(virgem_de(None));
        assert!(virgem_de(Some(String::new())));
        assert!(virgem_de(Some("1".to_string())));
        assert!(!virgem_de(Some("0".to_string())));
    }

    /// Autoteste do Caderno: só o `1` exato liga o sinal explícito;
    /// ausente, vazio ou qualquer outro valor mantém o comportamento normal.
    #[test]
    fn autoteste_caderno_so_liga_com_o_um_exato() {
        assert!(autoteste_caderno_de(Some("1".to_string())));
        assert!(!autoteste_caderno_de(None));
        assert!(!autoteste_caderno_de(Some(String::new())));
        assert!(!autoteste_caderno_de(Some("0".to_string())));
        assert!(!autoteste_caderno_de(Some("true".to_string())));
        assert!(!autoteste_caderno_de(Some(" 1 ".to_string())));
        assert!(!autoteste_caderno_de(Some("11".to_string())));
    }

    /// R16 + pasta própria: sem `SUMMA_NATIVO_CASCA_DIR`, a pasta do
    /// porte é `Summa Nativo` em cada plataforma e a da 1.5.3 segue
    /// `Mesa de Estudos` na mesma base; a env manda quando presente.
    #[test]
    fn pasta_sem_env_e_a_propria_ao_lado_da_153() {
        // `PathBuf`, não texto: no Windows as barras `/` e `\\` se equivalem.
        use std::path::PathBuf;
        let casa = || Some("/Users/ana".to_string());
        assert_eq!(
            PathBuf::from(dir_casca_de(None, casa(), None, None, "macos")),
            PathBuf::from("/Users/ana/Library/Application Support/Summa Nativo")
        );
        assert_eq!(
            PathBuf::from(dir_casca_de(None, casa(), None, Some("/xdg".to_string()), "linux")),
            PathBuf::from("/xdg/Summa Nativo")
        );
        assert_eq!(
            PathBuf::from(dir_casca_de(None, casa(), None, None, "linux")),
            PathBuf::from("/Users/ana/.config/Summa Nativo")
        );
        let win = dir_casca_de(None, Some("C:\\Users\\ana".to_string()), None, None, "windows");
        assert!(win.ends_with("Summa Nativo"), "windows sem APPDATA: {win}");
        assert!(win.contains("AppData"), "windows sem APPDATA: {win}");
        let win_app = dir_casca_de(
            None,
            Some("C:\\Users\\ana".to_string()),
            Some("D:\\Dados".to_string()),
            None,
            "windows",
        );
        assert!(win_app.starts_with("D:"), "APPDATA presente manda: {win_app}");
        assert_eq!(
            PathBuf::from(dir_casca_de(Some("/tmp/prova".to_string()), casa(), None, None, "macos")),
            PathBuf::from("/tmp/prova")
        );
        assert_eq!(
            PathBuf::from(dir_casca_de(Some("   ".to_string()), casa(), None, None, "macos")),
            PathBuf::from("/Users/ana/Library/Application Support/Summa Nativo")
        );
        assert_eq!(
            PathBuf::from(dir_casca_de(None, None, None, None, "macos")),
            PathBuf::from("/tmp/Library/Application Support/Summa Nativo")
        );
        assert_eq!(
            PathBuf::from(dir_legado_de(casa(), None, None, "macos")),
            PathBuf::from("/Users/ana/Library/Application Support/Mesa de Estudos")
        );
        assert_eq!(
            PathBuf::from(dir_legado_de(casa(), None, Some("/xdg".to_string()), "linux")),
            PathBuf::from("/xdg/Mesa de Estudos")
        );
    }
}

#[cfg(test)]
mod test_plataforma {
    use super::{ler_config_casca, plataforma_node};

    #[test]
    fn traduz_os_para_process_platform_e_expoe_no_casca_config() {
        assert_eq!(plataforma_node("macos"), "darwin");
        assert_eq!(plataforma_node("windows"), "win32");
        assert_eq!(plataforma_node("linux"), "linux");
        assert_eq!(plataforma_node("freebsd"), "freebsd");
        assert_eq!(
            ler_config_casca(true).platform,
            plataforma_node(std::env::consts::OS)
        );
    }
}

#[cfg(test)]
mod test_motivo_atualizador {
    use super::{chave_motivo_falha_atualizacao, mensagem_motivo_atualizacao};

    #[test]
    fn motivo_mapeia_para_a_chave_fiel_do_painel() {
        /* Espelho do `publishFailure` fiel: a recusa de assinatura e a
           queda de rede ganham a frase do catálogo; o resto cai no
           preparar. O erro cru do plugin (inglês) nunca vai ao painel. */
        assert_eq!(
            chave_motivo_falha_atualizacao("The signature verification failed"),
            "update.failureSignature"
        );
        assert_eq!(
            chave_motivo_falha_atualizacao("error sending request: connection closed"),
            "update.failureConnection"
        );
        assert_eq!(
            chave_motivo_falha_atualizacao("outro erro qualquer"),
            "update.failurePrepare"
        );
    }

    #[test]
    fn motivo_vai_no_fio_de_mensagens_que_o_text_traduz() {
        /* `text()` só traduz o fio `MARK + chave` (U+E000); a chave pura
           apareceria crua na tela. */
        assert_eq!(
            mensagem_motivo_atualizacao("update.failureSignature"),
            "\u{E000}update.failureSignature"
        );
    }
}

fn deve_fechar_lateral_no_fechamento(
    rotulo: &str,
    casca_real: bool,
    fechando_apos_flush: bool,
) -> bool {
    rotulo == janela::ROTULO_PRINCIPAL && (!casca_real || fechando_apos_flush)
}

fn deve_fechar_lateral_na_destruicao(rotulo: &str) -> bool {
    rotulo == janela::ROTULO_PRINCIPAL
}

fn fechar_lateral_se_aberta(app: &tauri::AppHandle) {
    use tauri::Manager;
    if let Some(lateral) = app.get_webview_window(janela::ROTULO_LATERAL) {
        let _ = lateral.close();
    }
}

#[cfg(test)]
mod test_fechamento_lateral {
    use super::{deve_fechar_lateral_na_destruicao, deve_fechar_lateral_no_fechamento, janela};

    #[test]
    fn fecha_lateral_so_quando_fechamento_da_principal_prossegue() {
        assert!(!deve_fechar_lateral_no_fechamento(
            janela::ROTULO_PRINCIPAL,
            true,
            false
        ));
        assert!(deve_fechar_lateral_no_fechamento(
            janela::ROTULO_PRINCIPAL,
            true,
            true
        ));
        assert!(deve_fechar_lateral_no_fechamento(
            janela::ROTULO_PRINCIPAL,
            false,
            false
        ));
        assert!(deve_fechar_lateral_no_fechamento(
            janela::ROTULO_PRINCIPAL,
            false,
            true
        ));
        assert!(!deve_fechar_lateral_no_fechamento(
            janela::ROTULO_LATERAL,
            false,
            true
        ));
        assert!(!deve_fechar_lateral_no_fechamento("outra", true, true));
    }

    #[test]
    fn fecha_lateral_so_quando_principal_e_destruida() {
        assert!(deve_fechar_lateral_na_destruicao(janela::ROTULO_PRINCIPAL));
        assert!(!deve_fechar_lateral_na_destruicao(janela::ROTULO_LATERAL));
        assert!(!deve_fechar_lateral_na_destruicao("outra"));
    }
}

#[cfg(test)]
mod test_ciclo_estudo {
    use super::{
        ciclo_minimizada, evento_logind_preparar_dormir, evento_power_windows,
        ociosidade_ms_de_segundos, ociosidade_windows_ms,
    };

    #[test]
    fn power_broadcast_do_windows_mapeia_suspend_e_resume() {
        /* `PowerRegisterSuspendResumeNotification` entrega os códigos
           PBT_APMSUSPEND/PBT_APMRESUMEAUTOMATIC/PBT_APMRESUMESUSPEND, os
           mesmos do `WM_POWERBROADCAST` do Electron. */
        assert_eq!(evento_power_windows(4), Some("suspend"));
        assert_eq!(evento_power_windows(18), Some("resume"));
        assert_eq!(evento_power_windows(7), Some("resume"));
        assert_eq!(evento_power_windows(0), None);
        assert_eq!(evento_power_windows(0xFFFF), None);
    }

    #[test]
    fn logind_preparar_dormir_mapeia_suspend_e_resume() {
        /* `org.freedesktop.login1.Manager.PrepareForSleep(bool)`: true é
           "vai dormir" (`suspend`) e false é "acordou" (`resume`). */
        assert_eq!(evento_logind_preparar_dormir(true), Some("suspend"));
        assert_eq!(evento_logind_preparar_dormir(false), Some("resume"));
    }

    #[test]
    fn ociosidade_windows_desconta_o_ultimo_evento_com_wraparound_de_32_bits() {
        /* `GetLastInputInfo` devolve `dwTime` em ticks de 32 bits;
           `GetTickCount64` entra truncado nos mesmos 32 bits. */
        assert_eq!(ociosidade_windows_ms(0, 0), 0);
        assert_eq!(ociosidade_windows_ms(1000, 0), 1000);
        assert_eq!(ociosidade_windows_ms(120_000, 0), 120_000);
        assert_eq!(ociosidade_windows_ms(50, 50), 0);
        assert_eq!(ociosidade_windows_ms(0x0000_0100, 0xFFFF_FF00), 512);
    }

    #[test]
    fn minimizar_e_restaurar_viram_minimize_e_restore_como_na_fiel() {
        /* Fiel `desk/main.cjs:184,195`: minimize/hide -> lifecycle('hide');
           restore/show -> lifecycle('show'); sem transição, nada é emitido. */
        assert_eq!(ciclo_minimizada(false, false), None);
        assert_eq!(ciclo_minimizada(false, true), Some("minimize"));
        assert_eq!(ciclo_minimizada(true, true), None);
        assert_eq!(ciclo_minimizada(true, false), Some("restore"));
    }

    #[test]
    fn ociosidade_converte_segundos_finitos_em_ms() {
        assert_eq!(ociosidade_ms_de_segundos(0.0), Some(0));
        assert_eq!(ociosidade_ms_de_segundos(1.5), Some(1500));
        assert_eq!(ociosidade_ms_de_segundos(119.999), Some(119999));
        assert_eq!(ociosidade_ms_de_segundos(120.0), Some(120000));
        assert_eq!(ociosidade_ms_de_segundos(-1.0), None);
        assert_eq!(ociosidade_ms_de_segundos(f64::NAN), None);
        assert_eq!(ociosidade_ms_de_segundos(f64::INFINITY), None);
    }
}

#[cfg(test)]
mod test_estado_sem_teto {
    use super::validar_estado_json;

    /// Quatro sessões Livres com a construção máxima do GeoGebra (400 mil
    /// caracteres cada) passam de 1 MB e a 1.5.3 grava.
    #[test]
    fn estado_acima_de_um_megabyte_grava() {
        let sessoes: serde_json::Map<String, serde_json::Value> = (0..4)
            .map(|i| (format!("livre-{i}"), serde_json::json!({"ggbBase64": "A".repeat(400_000)})))
            .collect();
        let estado = serde_json::json!({"free": {"sessions": sessoes}}).to_string();
        assert!(estado.len() > 1_600_000);
        assert_eq!(validar_estado_json(&estado), Ok(()));
        assert!(validar_estado_json("{\"free\":").unwrap_err().contains("esperado JSON válido"));
    }
}

#[cfg(test)]
mod test_instancia_unica {
    use super::trava_instancia_unica;

    #[test]
    fn trava_na_pasta_padrao_e_libera_a_base_isolada() {
        assert!(trava_instancia_unica(None));
        assert!(trava_instancia_unica(Some(" ")));
        assert!(!trava_instancia_unica(Some("/tmp/base-isolada")));
    }
}
