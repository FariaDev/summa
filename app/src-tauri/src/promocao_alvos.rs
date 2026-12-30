//! Palco e pasta da promoção Livre em disco: ler o alvo sem confundir erro com
//! ausência, a guarda do `commitPromotion` e a volta da pasta ao palco
//! (`desk/free-workspace-promotion.cjs` da 1.5.3).

use serde::Serialize;
use std::fs::Metadata;
use std::io::ErrorKind;
use std::path::Path;

use crate::promocao::{conferir_alvos, palco_guardado};

/// O `lstatSync(caminho, {throwIfNoEntry: false})` do Node: só "não existe"
/// vira ausência. Tratar permissão negada como ausência apagaria o vínculo da
/// promoção com uma pasta que está lá.
pub(crate) fn lstat_ou_ausente(caminho: &Path) -> Result<Option<Metadata>, String> {
    match std::fs::symlink_metadata(caminho) {
        Ok(meta) => Ok(Some(meta)),
        Err(erro) if matches!(erro.kind(), ErrorKind::NotFound | ErrorKind::NotADirectory) => Ok(None),
        Err(erro) => Err(format!("ler {} falhou: {erro}", caminho.display())),
    }
}

/// O que há no caminho: `pasta` só para pasta comum, sem link.
#[derive(Debug, PartialEq, Serialize)]
pub struct AlvoPromocao {
    pub existe: bool,
    pub pasta: bool,
}

#[tauri::command]
pub fn casca_livre_promover_alvo(caminho: String) -> Result<AlvoPromocao, String> {
    let alvo = Path::new(&caminho);
    if !alvo.is_absolute() {
        return Err(format!("casca_livre_promover_alvo: recebido {caminho:?}; esperado caminho absoluto."));
    }
    let meta = lstat_ou_ausente(alvo)?;
    Ok(AlvoPromocao { existe: meta.is_some(), pasta: meta.is_some_and(|m| m.is_dir()) })
}

/// O `commitPromotion` do host pelo token (`casca_livre_promover_commit`):
/// carrega o plano do host e confere palco/destino sob o pai.
pub(crate) fn conferir_em(dir_host: &Path, token: &str) -> Result<(), String> {
    let comando = "casca_livre_promover_conferir";
    let plano = crate::promocao::ler_plano_host(dir_host, token, comando)?;
    if plano.status == "promoted" && plano.staging_path.is_empty() {
        conferir_alvos(&plano, comando)?;
        return Ok(());
    }
    if !palco_guardado(&plano) {
        return Err("staging fora da pasta autorizada".to_string());
    }
    if Path::new(&plano.folder_path).parent() != Some(Path::new(&plano.parent_dir)) {
        return Err("caminho escapa da pasta autorizada".to_string());
    }
    Ok(())
}

/// Confere palco/destino do plano host pelo token; nada é escrito.
#[tauri::command]
pub fn casca_livre_promover_conferir(
    estado: tauri::State<'_, crate::EstadoConfig>,
    webview: tauri::Webview,
    token: String,
) -> Result<(), String> {
    let comando = "casca_livre_promover_conferir";
    crate::remetente::garantir_remetente(&webview, comando)?;
    let dir_host = crate::casca_dir_do_estado(&estado, comando)?;
    conferir_em(Path::new(&dir_host), &token)
}

/// Devolve a pasta já renomeada ao palco quando o recibo não grava
/// (`free-workspace-promotion.cjs:198-206`). Nunca escreve por cima; o plano
/// host vem do token.
pub(crate) fn devolver_em(dir_host: &Path, token: &str) -> Result<(), String> {
    let comando = "casca_livre_promover_devolver";
    let mut plano = crate::promocao::ler_plano_host(dir_host, token, comando)?;
    if plano.legado {
        return Err(format!(
            "{comando}: plano legado da promoção {} não é devolvido ao palco; pasta preservada.",
            plano.token
        ));
    }
    let (palco, pasta) = conferir_alvos(&plano, comando)?;
    if lstat_ou_ausente(&palco)?.is_some() {
        return Err(format!("{} já existe; esperado palco livre", palco.display()));
    }
    crate::config::renomear_com_retry(&pasta, &palco).map_err(|erro| erro.to_string())?;
    plano.status = "committing".to_string();
    plano.staging_path = palco.to_string_lossy().into_owned();
    crate::promocao::gravar_plano_existente(dir_host, &plano, comando)
}

/// Devolve ao palco a pasta do token carregando o plano host.
#[tauri::command]
pub fn casca_livre_promover_devolver(
    estado: tauri::State<'_, crate::EstadoConfig>,
    webview: tauri::Webview,
    token: String,
) -> Result<(), String> {
    let comando = "casca_livre_promover_devolver";
    crate::remetente::garantir_remetente(&webview, comando)?;
    let dir_host = crate::casca_dir_do_estado(&estado, comando)?;
    devolver_em(Path::new(&dir_host), &token)
}

#[cfg(test)]
mod testes {
    use super::*;
    use crate::promocao::PlanoPromocao;

    fn plano_em(pai: &Path) -> PlanoPromocao {
        serde_json::from_value(plano_valor(pai)).unwrap()
    }

    fn plano_valor(pai: &Path) -> serde_json::Value {
        let token = "0123456789abcdef0123456789abcdef";
        serde_json::json!({
            "versao": 1,
            "status": "committing", "token": token, "parentDir": pai, "folderName": "Calculo",
            "folderPath": pai.join("Calculo"),
            "stagingPath": pai.join(format!(".mesa-free-staging-{token}")), "materials": [],
        })
    }

    fn token_de(pai: &Path) -> String {
        plano_em(pai).token
    }

    fn escrever_plano(host: &Path, valor: &serde_json::Value) {
        let token = valor["token"].as_str().unwrap();
        let caminho = host
            .join(crate::promocao::PASTA_PROMOCOES)
            .join(crate::promocao::PASTA_PLANOS)
            .join(format!("{token}.json"));
        std::fs::create_dir_all(caminho.parent().unwrap()).unwrap();
        std::fs::write(caminho, serde_json::to_string_pretty(valor).unwrap()).unwrap();
    }

    fn pai_canonico(dir: &tempfile::TempDir) -> std::path::PathBuf {
        crate::caminho::canonico(dir.path()).unwrap()
    }

    #[test]
    fn alvo_distingue_pasta_arquivo_e_ausencia() {
        let dir = tempfile::tempdir().unwrap();
        let arquivo = dir.path().join("a.txt");
        std::fs::write(&arquivo, b"x").unwrap();
        let ler = |c: &Path| casca_livre_promover_alvo(c.to_string_lossy().into_owned()).unwrap();
        assert_eq!(ler(dir.path()), AlvoPromocao { existe: true, pasta: true });
        assert_eq!(ler(&arquivo), AlvoPromocao { existe: true, pasta: false });
        assert_eq!(ler(&dir.path().join("nada")), AlvoPromocao { existe: false, pasta: false });
        assert!(casca_livre_promover_alvo("relativo".into()).unwrap_err().contains("absoluto"));
    }

    #[cfg(unix)]
    #[test]
    fn link_quebrado_existe_e_permissao_negada_e_erro() {
        use std::os::unix::fs::{symlink, PermissionsExt};
        let dir = tempfile::tempdir().unwrap();
        let link = dir.path().join("link");
        symlink(dir.path().join("sumiu"), &link).unwrap();
        let lido = casca_livre_promover_alvo(link.to_string_lossy().into_owned()).unwrap();
        assert_eq!(lido, AlvoPromocao { existe: true, pasta: false });
        let fechada = dir.path().join("fechada");
        std::fs::create_dir_all(fechada.join("Calculo")).unwrap();
        std::fs::set_permissions(&fechada, std::fs::Permissions::from_mode(0o000)).unwrap();
        let lido = casca_livre_promover_alvo(fechada.join("Calculo").to_string_lossy().into_owned());
        std::fs::set_permissions(&fechada, std::fs::Permissions::from_mode(0o755)).unwrap();
        assert!(lido.unwrap_err().contains("falhou"), "permissão negada não é ausência");
    }

    #[test]
    fn conferir_recusa_palco_e_pasta_fora_do_pai() {
        let dir = tempfile::tempdir().unwrap();
        let host = dir.path();
        let pai = pai_canonico(&dir);
        let token = token_de(&pai);
        let valor = plano_valor(&pai);
        escrever_plano(host, &valor);
        assert_eq!(conferir_em(host, &token), Ok(()));
        let mut palco_fora = valor.clone();
        palco_fora["stagingPath"] =
            pai.join("outra").join(".mesa-free-staging-x").to_string_lossy().into_owned().into();
        escrever_plano(host, &palco_fora);
        assert_eq!(
            conferir_em(host, &token),
            Err("staging fora da pasta autorizada".into())
        );
        let mut pasta_fora = valor;
        pasta_fora["folderPath"] = pai
            .join("..")
            .join("Calculo")
            .to_string_lossy()
            .into_owned()
            .into();
        escrever_plano(host, &pasta_fora);
        assert_eq!(
            conferir_em(host, &token),
            Err("caminho escapa da pasta autorizada".into())
        );
    }

    #[test]
    fn conferir_aceita_promoted_com_staging_vazio_e_devolver_regrava_committing() {
        let dir = tempfile::tempdir().unwrap();
        let host = dir.path();
        let pai = pai_canonico(&dir);
        let token = token_de(&pai);
        let mut valor = plano_valor(&pai);
        valor["status"] = serde_json::json!("promoted");
        valor["stagingPath"] = serde_json::json!("");
        escrever_plano(host, &valor);
        let plano = plano_em(&pai);
        std::fs::create_dir_all(&plano.folder_path).unwrap();
        std::fs::write(Path::new(&plano.folder_path).join("a.pdf"), b"pdf").unwrap();
        assert_eq!(conferir_em(host, &token), Ok(()));
        devolver_em(host, &token).unwrap();
        let palco = Path::new(&plano.staging_path);
        assert!(palco.join("a.pdf").is_file());
        assert!(!Path::new(&plano.folder_path).exists());
        let regravado = crate::promocao::ler_plano_host(host, &token, "teste").unwrap();
        assert_eq!(regravado.status, "committing");
        assert_eq!(regravado.staging_path, plano.staging_path);
        assert!(crate::promocao::desfazer_em(host, &token).unwrap());
        assert!(!palco.exists(), "rollback não pode deixar staging órfão");
    }

    #[test]
    fn devolver_renomeia_a_pasta_e_nunca_escreve_por_cima() {
        let dir = tempfile::tempdir().unwrap();
        let host = dir.path();
        let pai = pai_canonico(&dir);
        let valor = plano_valor(&pai);
        let token = token_de(&pai);
        escrever_plano(host, &valor);
        let plano = plano_em(&pai);
        std::fs::create_dir_all(&plano.folder_path).unwrap();
        std::fs::write(Path::new(&plano.folder_path).join("a.pdf"), b"pdf").unwrap();
        devolver_em(host, &token).unwrap();
        assert!(Path::new(&plano.staging_path).join("a.pdf").is_file());
        assert!(!Path::new(&plano.folder_path).exists());
        std::fs::create_dir_all(&plano.folder_path).unwrap();
        assert!(devolver_em(host, &token).unwrap_err().contains("já existe"));
        assert!(Path::new(&plano.staging_path).join("a.pdf").is_file());
    }

    #[test]
    fn conferir_e_devolver_recusam_token_invalido_ou_desconhecido_sem_tocar_disco() {
        let dir = tempfile::tempdir().unwrap();
        let host = dir.path();
        let pai = pai_canonico(&dir);
        for token in ["", "../fora", "zzzzzzzzzzzzzzzz", "0123"] {
            assert!(conferir_em(host, token).unwrap_err().contains("token"));
            assert!(devolver_em(host, token).unwrap_err().contains("token"));
        }
        for token in ["aaaaaaaaaaaaaaaaaaaaaaaa", "ffffffffffffffffffffffffffffffff"] {
            assert!(conferir_em(host, token).unwrap_err().contains("não encontrado"));
            assert!(devolver_em(host, token).unwrap_err().contains("não encontrado"));
        }
        assert!(!host.join(crate::promocao::PASTA_PROMOCOES).exists());
        let _ = pai;
    }
}
