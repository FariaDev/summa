//! Armazenamento webview isolado por base (`SUMMA_NATIVO_CASCA_DIR`).
//!
//! No macOS o `localStorage` do porte mora no WebKit por bundle-id
//! (`~/Library/WebKit/<identificador>`), e nem
//! `HOME` temporário nem a pasta da casca movem esse lugar: provas
//! diferentes herdavam estado umas das outras. Com a pasta da casca
//! isolada definida, toda janela passa a usar um perfil próprio —
//! `profile_identifier` do Tauri 2.13 (no macOS é o mesmo
//! `WKWebsiteDataStore` do `data_store_identifier` deprecado; no
//! Windows vira perfil nomeado do WebView2) — derivado de forma
//! determinística do caminho absoluto da pasta: a mesma pasta
//! reaberta conserva o `localStorage`, pastas diferentes não
//! compartilham nada. Sem a variável, nada muda (app instalado).
//! No Linux `profile_identifier` é ignorado pelo wry, então o perfil
//! vira `data_directory` dentro da própria base.

use sha2::{Digest, Sha256};
use std::path::{Component, Path, PathBuf};

/// O identificador da base: primeiros 16 bytes do SHA-256 do caminho
/// absoluto (UTF-8). Pura: o mesmo caminho dá o mesmo identificador
/// em qualquer processo; é o espelho de
/// `identificadorArmazenamentoWebview` em `isolamento-captura.mjs`,
/// que apaga o armazenamento certo no fim da prova.
fn identificador_armazenamento(caminho_absoluto: &str) -> [u8; 16] {
    let resumo = Sha256::digest(caminho_absoluto.as_bytes());
    let mut identificador = [0u8; 16];
    identificador.copy_from_slice(&resumo[..16]);
    identificador
}

/// O caminho absoluto lexical: relativo ganha o `cwd`, `.` e `..`
/// são resolvidos sem tocar o disco (mesma conta do `path.resolve`
/// do Node). Pura para provar sem o ambiente do processo.
fn caminho_absoluto_lexical(caminho: &str, cwd: &Path) -> String {
    let absoluto = if Path::new(caminho).is_absolute() {
        PathBuf::from(caminho)
    } else {
        cwd.join(caminho)
    };
    let mut resolvido = PathBuf::new();
    for componente in absoluto.components() {
        match componente {
            Component::RootDir => resolvido.push(std::path::MAIN_SEPARATOR_STR),
            Component::Prefix(prefixo) => resolvido.push(prefixo.as_os_str()),
            Component::CurDir => {}
            Component::ParentDir => {
                resolvido.pop();
            }
            Component::Normal(nome) => resolvido.push(nome),
        }
    }
    resolvido.to_string_lossy().into_owned()
}

/// O identificador da pasta informada; sem pasta (ausente, vazia ou
/// só espaços) não há isolamento e o chamador segue o caminho de
/// produção. Pura para provar os três casos.
fn identificador_da_base_de(env_dir: Option<String>, cwd: &Path) -> Option<[u8; 16]> {
    let dir = env_dir.filter(|v| !v.trim().is_empty())?;
    Some(identificador_armazenamento(&caminho_absoluto_lexical(&dir, cwd)))
}

/// O identificador do processo: `SUMMA_NATIVO_CASCA_DIR` manda.
fn identificador_da_base_do_processo() -> Option<[u8; 16]> {
    let cwd = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("/"));
    identificador_da_base_de(std::env::var("SUMMA_NATIVO_CASCA_DIR").ok(), &cwd)
}

/// O caminho absoluto da pasta da casca do processo (a mesma conta
/// do identificador), para derivar o `data_directory` do Linux.
#[allow(dead_code)]
fn caminho_absoluto_da_base_do_processo() -> Option<String> {
    let dir = std::env::var("SUMMA_NATIVO_CASCA_DIR")
        .ok()
        .filter(|v| !v.trim().is_empty())?;
    let cwd = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("/"));
    Some(caminho_absoluto_lexical(&dir, &cwd))
}

/// Os 32 hex minúsculos do identificador (nome do perfil WebView2 e
/// sufixo do diretório do Linux; espelho do `hex` em JS).
#[allow(dead_code)]
fn hex_do_identificador(identificador: &[u8; 16]) -> String {
    identificador.iter().map(|b| format!("{b:02x}")).collect()
}

/// O `data_directory` do Linux dentro da própria base:
/// `<casca>/xdg-data/principal/webview-<hex>`. É o mesmo caminho que
/// a janela principal resolve da config (`data_directory` relativo
/// sob `data_local_dir`, que o `XDG_DATA_HOME` abaixo aponta para
/// `<casca>/xdg-data`), para principal e secundárias compartilharem
/// o mesmo armazenamento — e para a limpeza em JS apagar exatamente
/// esta pasta (`webview-<hex32>` validado).
#[cfg(target_os = "linux")]
fn dir_webview_linux(caminho_casca: &str, hex: &str) -> PathBuf {
    PathBuf::from(caminho_casca)
        .join("xdg-data")
        .join("principal")
        .join(format!("webview-{hex}"))
}

/// Liga o isolamento na janela `principal`, que nasce da config do
/// `tauri.conf.json` (o identificador só vale ANTES de ela ser
/// criada, por isso a config do contexto em memória): sem a pasta
/// isolada, a config fica intacta. Título, tamanho e posição não
/// são tocados. No Linux aponta também o `XDG_DATA_HOME` para
/// dentro da base antes do build, para o `data_directory` relativo
/// da config cair na pasta derivada acima.
pub(crate) fn preparar_janela_principal(contexto: &mut tauri::Context<tauri::Wry>) {
    let Some(identificador) = identificador_da_base_do_processo() else {
        return;
    };
    #[cfg(target_os = "linux")]
    if let Some(casca) = caminho_absoluto_da_base_do_processo() {
        std::env::set_var(
            "XDG_DATA_HOME",
            PathBuf::from(&casca).join("xdg-data").to_string_lossy().into_owned(),
        );
        let relativo = PathBuf::from(format!(
            "webview-{}",
            hex_do_identificador(&identificador)
        ));
        for janela in contexto.config_mut().app.windows.iter_mut() {
            if janela.label == "principal" {
                janela.data_directory = Some(relativo.clone());
            }
        }
    }
    for janela in contexto.config_mut().app.windows.iter_mut() {
        if janela.label == "principal" {
            janela.profile_identifier = Some(identificador);
        }
    }
}

/// Liga o isolamento num construtor de janela secundária (lateral,
/// impressão, material): mesmo perfil da principal quando a base
/// está isolada; sem a variável, devolve o construtor intacto.
pub(crate) fn aplicar<R: tauri::Runtime, M: tauri::Manager<R>>(
    builder: tauri::webview::WebviewWindowBuilder<'_, R, M>,
) -> tauri::webview::WebviewWindowBuilder<'_, R, M> {
    let Some(identificador) = identificador_da_base_do_processo() else {
        return builder;
    };
    let builder = builder.profile_identifier(identificador);
    #[cfg(target_os = "linux")]
    let builder = match caminho_absoluto_da_base_do_processo() {
        Some(casca) => builder.data_directory(dir_webview_linux(
            &casca,
            &hex_do_identificador(&identificador),
        )),
        None => builder,
    };
    builder
}

#[cfg(test)]
mod test_isolamento_webview {
    use super::{
        caminho_absoluto_lexical, hex_do_identificador, identificador_armazenamento,
        identificador_da_base_de,
    };
    #[cfg(target_os = "linux")]
    use super::dir_webview_linux;
    use std::path::Path;
    #[cfg(target_os = "linux")]
    use std::path::PathBuf;

    #[test]
    fn identificador_eh_sha256_do_caminho_absoluto() {
        /* Vetores independentes: sha256("/tmp/base-a") e
           sha256("/tmp/base-b") via `shasum -a 256` (primeiros 16
           bytes). Mesma pasta, mesmo identificador; pasta
           diferente, identificador diferente. */
        assert_eq!(
            hex_do_identificador(&identificador_armazenamento("/tmp/base-a")),
            "496e898835828558b342d6e9032ed2b7"
        );
        assert_eq!(
            hex_do_identificador(&identificador_armazenamento("/tmp/base-b")),
            "014d2e526a286349ebeeb2b22da5410c"
        );
        assert_ne!(
            identificador_armazenamento("/tmp/base-a"),
            identificador_armazenamento("/tmp/base-b")
        );
        assert_eq!(
            identificador_armazenamento("/tmp/base-a"),
            identificador_armazenamento("/tmp/base-a")
        );
    }

    /// O caminho com o separador do sistema (o `path.resolve` do Node faz igual).
    fn nativo(caminho: &str) -> String {
        caminho.replace('/', std::path::MAIN_SEPARATOR_STR)
    }

    #[test]
    fn caminho_relativo_vira_absoluto_lexical() {
        let cwd = Path::new("/tmp/raiz");
        assert_eq!(caminho_absoluto_lexical("casca", cwd), nativo("/tmp/raiz/casca"));
        assert_eq!(caminho_absoluto_lexical("./casca/../outra", cwd), nativo("/tmp/raiz/outra"));
        assert_eq!(caminho_absoluto_lexical("/abs/./x/../y", cwd), nativo("/abs/y"));
        assert_eq!(caminho_absoluto_lexical("/abs/", cwd), nativo("/abs"));
    }

    #[test]
    fn sem_pasta_da_casca_nao_ha_isolamento() {
        let cwd = Path::new("/tmp/raiz");
        assert_eq!(identificador_da_base_de(None, cwd), None);
        assert_eq!(identificador_da_base_de(Some(String::new()), cwd), None);
        assert_eq!(identificador_da_base_de(Some("   ".to_string()), cwd), None);
        assert_eq!(
            identificador_da_base_de(Some("/tmp/base-a".to_string()), cwd),
            Some(identificador_armazenamento(&nativo("/tmp/base-a")))
        );
        assert_eq!(
            identificador_da_base_de(Some("base-a".to_string()), cwd),
            Some(identificador_armazenamento(&nativo("/tmp/raiz/base-a")))
        );
    }

    #[test]
    fn hex_tem_32_minusculos() {
        let hex = hex_do_identificador(&[0x0a, 0xff, 0x00, 0x9b, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
        assert_eq!(hex, "0aff009b0102030405060708090a0b0c");
        assert_eq!(hex.len(), 32);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn dir_webview_linux_fica_sob_a_base() {
        let dir = dir_webview_linux("/tmp/base-a", "496e898835828558b342d6e9032ed2b7");
        assert_eq!(
            dir,
            PathBuf::from("/tmp/base-a/xdg-data/principal/webview-496e898835828558b342d6e9032ed2b7")
        );
    }
}
