//! "Relatar um problema" (#62 da 1.5.3): os fatos da máquina que o relatório
//! usa e a abertura da issue nova já preenchida. O repositório das issues é
//! público, então daqui saem versões, estados e contagens, nunca um caminho; o
//! `desk.log` vai ao shim, que só devolve os sinais de `relato-limpeza.mjs`.

use std::path::Path;

mod manifesto {
    include!("../comandos_app.rs");
}

const ENDERECO: &str = "https://github.com/FariaDev/summa/issues/new";
const TETO_ENDERECO: usize = 7500;
const TETO_LOG: usize = 262_144;

#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FatosRelato {
    versao: String,
    tauri: &'static str,
    webview: String,
    sistema: &'static str,
    sistema_versao: String,
    arquitetura: &'static str,
    vault: &'static str,
    tutor_md: bool,
    learner_md: bool,
    dados_gravaveis: bool,
    temporario_gravavel: bool,
    log: String,
    comandos: &'static [&'static str],
}

/// O primeiro `n.n(.n)` do texto (`Microsoft Windows [versão 10.0.22631.1]`,
/// `6.8.0-45-generic`); o resto do texto não sai daqui.
fn numero_da_versao(texto: &str) -> String {
    texto
        .split(|c: char| !(c.is_ascii_digit() || c == '.'))
        .map(|parte| parte.trim_matches('.'))
        .find(|parte| parte.contains('.'))
        .unwrap_or_default()
        .to_string()
}

fn sistema() -> (&'static str, String) {
    match std::env::consts::OS {
        "macos" => ("macOS", numero_da_versao(&crate::sobre::rodar_versao_com_prazo(
            "/usr/bin/sw_vers", &["-productVersion"], 3000, 4096))),
        "windows" => ("Windows", numero_da_versao(&crate::sobre::rodar_versao_com_prazo(
            "cmd", &["/D", "/C", "ver"], 3000, 4096))),
        "linux" => ("Linux", numero_da_versao(
            &std::fs::read_to_string("/proc/sys/kernel/osrelease").unwrap_or_default())),
        _ => ("outro", String::new()),
    }
}

fn grava_em(pasta: &Path) -> bool {
    let sonda = pasta.join(format!(".relato-{}", std::process::id()));
    let gravou = std::fs::write(&sonda, "ok").is_ok();
    let _ = std::fs::remove_file(&sonda);
    gravou
}

fn log_recente(dir: &Path) -> String {
    let mut bytes = std::fs::read(dir.join("desk.log.1")).unwrap_or_default();
    bytes.extend(std::fs::read(dir.join("desk.log")).unwrap_or_default());
    if bytes.len() > TETO_LOG {
        /* A primeira linha pode ficar pela metade: sai. */
        let corte = bytes.len() - TETO_LOG;
        let inicio = bytes[corte..].iter().position(|b| *b == b'\n').map_or(bytes.len(), |p| corte + p + 1);
        bytes.drain(..inicio);
    }
    String::from_utf8_lossy(&bytes).into_owned()
}

fn fatos_da_pasta(dir: &Path, versao: String, webview: String) -> FatosRelato {
    let config = crate::config::config_json_do_dir(&dir.to_string_lossy());
    let vault = config.as_ref().and_then(|c| c["vaultPath"].as_str()).unwrap_or_default();
    let raiz = Path::new(vault);
    let (sistema, sistema_versao) = sistema();
    FatosRelato {
        versao,
        tauri: tauri::VERSION,
        webview,
        sistema,
        sistema_versao,
        arquitetura: std::env::consts::ARCH,
        vault: if vault.is_empty() { "nao-configurado" } else if raiz.is_dir() { "ok" } else { "sumiu" },
        tutor_md: !vault.is_empty() && raiz.join("TUTOR.md").is_file(),
        learner_md: !vault.is_empty() && raiz.join("LEARNER.md").is_file(),
        dados_gravaveis: grava_em(dir),
        temporario_gravavel: grava_em(&std::env::temp_dir()),
        log: log_recente(dir),
        comandos: manifesto::COMANDOS,
    }
}

#[tauri::command(async)]
pub fn casca_relato_fatos(webview: tauri::Webview) -> Result<FatosRelato, String> {
    crate::remetente::garantir_remetente(&webview, "casca_relato_fatos")?;
    use tauri::Manager;
    Ok(fatos_da_pasta(
        Path::new(&crate::dir_casca()),
        webview.app_handle().package_info().version.to_string(),
        tauri::webview_version().unwrap_or_default(),
    ))
}

/// Valor de formulário já codificado: só o que `URLSearchParams` escreve, com
/// todo `%` seguido de dois dígitos.
fn valor_codificado(valor: &str) -> bool {
    let bytes = valor.as_bytes();
    bytes.iter().enumerate().all(|(i, b)| match b {
        b'%' => bytes.get(i + 1..i + 3).is_some_and(|par| par.iter().all(u8::is_ascii_hexdigit)),
        _ => b.is_ascii_alphanumeric() || b"*-._+".contains(b),
    })
}

/// O destino é fixo: a página só manda a consulta, e só `title` e `body`.
fn endereco_da_issue(consulta: &str) -> Result<String, String> {
    let endereco = format!("{ENDERECO}?{consulta}");
    let valido = endereco.len() <= TETO_ENDERECO
        && consulta
            .strip_prefix("title=")
            .and_then(|resto| resto.split_once("&body="))
            .is_some_and(|(titulo, corpo)| valor_codificado(titulo) && valor_codificado(corpo));
    if valido {
        return Ok(endereco);
    }
    Err(format!(
        "casca_relato_abrir: recebida consulta de {} bytes; esperado title=…&body=… codificado, até {TETO_ENDERECO} no endereço.",
        consulta.len()
    ))
}

fn abrir_issue(consulta: &str, abrir: impl FnOnce(&str) -> Result<(), String>) -> Result<(), String> {
    let endereco = endereco_da_issue(consulta)?;
    abrir(&endereco).map_err(|_| "casca_relato_abrir: o sistema não abriu o navegador.".to_string())
}

#[tauri::command(async)]
pub fn casca_relato_abrir(webview: tauri::Webview, consulta: String) -> Result<(), String> {
    crate::remetente::garantir_remetente(&webview, "casca_relato_abrir")?;
    abrir_issue(&consulta, |endereco| {
        if crate::prova_envs::casca_sem_abrir() {
            diag!("[casca-relato] issue montada sem abrir bytes={}", endereco.len());
            return Ok(());
        }
        crate::abrir_so::abrir_url(endereco)
    })
}

#[cfg(test)]
mod testes {
    use super::*;

    /// Navegador falso: só anota o que abriria.
    fn abrir_no_falso(consulta: &str) -> (Result<(), String>, Vec<String>) {
        let mut abertos = Vec::new();
        let saida = abrir_issue(consulta, |endereco| {
            abertos.push(endereco.to_string());
            Ok(())
        });
        (saida, abertos)
    }

    #[test]
    fn relato_abre_so_a_issue_nova_do_repositorio() {
        let (saida, abertos) = abrir_no_falso("title=%5BMesa%5D+x&body=a%0Ab");
        assert!(saida.is_ok());
        assert_eq!(abertos, ["https://github.com/FariaDev/summa/issues/new?title=%5BMesa%5D+x&body=a%0Ab"]);
        let lido = tauri::Url::parse(&abertos[0]).unwrap();
        assert_eq!((lido.host_str(), lido.path()), (Some("github.com"), "/FariaDev/summa/issues/new"));
    }

    #[test]
    fn relato_recusa_consulta_que_foge_do_contrato() {
        let longa = format!("title=a&body={}", "x".repeat(TETO_ENDERECO));
        for consulta in [
            "", "title=a", "body=b&title=a", "https://exemplo.invalid/?title=a&body=b", "title=a&body=b&assignees=x",
            "title=a&body=b#fim", "title=a&body=%4", "title=a&body=%zz", "title=a&body=%", "title=a&body=é",
            "title=a&body=b c", "title=a&body=b\n", "title=a/../../x&body=b", longa.as_str(),
        ] {
            let (saida, abertos) = abrir_no_falso(consulta);
            assert!(saida.is_err() && abertos.is_empty(), "aceitou {consulta:.60?}");
        }
    }

    #[test]
    fn relato_falha_da_abertura_nao_repete_o_endereco() {
        let erro = abrir_issue("title=a&body=segredo", |url| Err(format!("falhou {url}"))).unwrap_err();
        assert!(!erro.contains("segredo"), "{erro}");
    }

    #[test]
    fn relato_fatos_nao_levam_caminho_fora_do_log() {
        let casa = tempfile::tempdir().unwrap();
        let dir = casa.path().join("ana.secreta");
        let vault = dir.join("Cofre Particular");
        std::fs::create_dir_all(&vault).unwrap();
        std::fs::write(vault.join("TUTOR.md"), "x").unwrap();
        std::fs::write(dir.join("config.json"), serde_json::json!({"vaultPath": vault}).to_string()).unwrap();
        std::fs::write(dir.join("desk.log.1"), "antiga\n").unwrap();
        std::fs::write(dir.join("desk.log"), b"nova \xff\n").unwrap();
        let mut fatos = fatos_da_pasta(&dir, "1.2.3".into(), "20.1".into());
        assert_eq!(fatos.log, "antiga\nnova \u{fffd}\n");
        assert_eq!((fatos.vault, fatos.tutor_md, fatos.learner_md, fatos.dados_gravaveis), ("ok", true, false, true));
        assert!(fatos.sistema_versao.contains('.'), "{:?}", fatos.sistema_versao);
        fatos.log.clear();
        let texto = serde_json::to_string(&fatos).unwrap();
        for pessoal in ["ana.secreta", "Cofre", casa.path().to_str().unwrap()] {
            assert!(!texto.contains(pessoal), "{pessoal} em {texto:.300}");
        }
        assert!(!dir.join(format!(".relato-{}", std::process::id())).exists());

        std::fs::write(dir.join("desk.log"), "x".repeat(TETO_LOG) + "\nfim\n").unwrap();
        assert_eq!(fatos_da_pasta(&dir, String::new(), String::new()).log, "fim\n");
    }

    #[test]
    fn relato_versao_do_sistema_e_so_o_numero() {
        assert_eq!(numero_da_versao("Microsoft Windows [versão 10.0.22631.4317]\r\n"), "10.0.22631.4317");
        assert_eq!(numero_da_versao("6.8.0-45-maquina-da-ana"), "6.8.0");
        assert_eq!(numero_da_versao("sem número"), "");
    }
}
