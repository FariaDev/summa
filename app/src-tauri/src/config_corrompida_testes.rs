use super::*;
use std::fs;

fn pasta(config: Option<&[u8]>) -> (tempfile::TempDir, String) {
    let tmp = tempfile::tempdir().expect("pasta temporária");
    if let Some(bytes) = config {
        fs::write(tmp.path().join("config.json"), bytes).expect("config");
    }
    let dir = tmp.path().to_string_lossy().into_owned();
    (tmp, dir)
}

fn json(dir: &str, nome: &str) -> Value {
    serde_json::from_slice(&fs::read(Path::new(dir).join(nome)).expect(nome)).expect("json")
}

const TRUNCADO: &str =
    r#"{"vaultPath":"/cofre","runtimePath":"","courses":[{"id":"a","path":"/p"},{"id":"b","pa"#;

#[test]
fn truncado_vai_para_a_copia_e_o_prefixo_semeia() {
    let (_tmp, dir) = pasta(Some(TRUNCADO.as_bytes()));
    let aviso = preparar_no_boot(&dir).unwrap().expect("aviso");
    assert!(aviso.recovered);
    assert_eq!(aviso.file, format!("config.json.corrompido-{}", hoje_utc()));
    assert_eq!(fs::read_to_string(Path::new(&dir).join(&aviso.file)).unwrap(), TRUNCADO);
    assert_eq!(
        json(&dir, "config.json"),
        serde_json::json!({"vaultPath": "/cofre", "courses": [{"id": "a", "path": "/p"}]})
    );
    let log = fs::read_to_string(Path::new(&dir).join("desk.log")).unwrap();
    assert!(log.contains(&format!("Cópia em {}. Parte legível restaurada.", aviso.file)), "{log}");
    assert_eq!(preparar_no_boot(&dir), Ok(None), "config salva: o aviso para");
}

#[test]
fn nada_legivel_avisa_a_cada_boot_ate_salvar() {
    let (_tmp, dir) = pasta(Some(b"lixo"));
    let primeiro = preparar_no_boot(&dir).unwrap().expect("aviso");
    assert!(!primeiro.recovered);
    assert!(!Path::new(&dir).join("config.json").exists());
    assert_eq!(preparar_no_boot(&dir), Ok(Some(primeiro.clone())));
    let log = fs::read_to_string(Path::new(&dir).join("desk.log")).unwrap();
    let linha = format!("Cópia do config em {}. Pastas e sessões intactas.", primeiro.file);
    assert!(log.contains(&linha), "{log}");
}

#[test]
fn com_bom_e_valida_e_ausente_nao_avisa() {
    let (_tmp, dir) = pasta(Some(b"\xef\xbb\xbf{\"vaultPath\":\"/cofre\"}"));
    assert_eq!(preparar_no_boot(&dir), Ok(None));
    assert_eq!(cru_para_gravar(&dir).unwrap(), Some(serde_json::json!({"vaultPath": "/cofre"})));
    assert_eq!(preparar_no_boot(&pasta(None).1), Ok(None));
}

#[test]
fn gravar_guarda_o_ilegivel_sem_repetir_nome() {
    let (_tmp, dir) = pasta(Some(b"[1]"));
    assert_eq!(cru_para_gravar(&dir).unwrap(), None);
    fs::write(Path::new(&dir).join("config.json"), "{").unwrap();
    assert_eq!(cru_para_gravar(&dir).unwrap(), None);
    let base = format!("config.json.corrompido-{}", hoje_utc());
    assert_eq!(fs::read_to_string(Path::new(&dir).join(&base)).unwrap(), "[1]");
    assert_eq!(fs::read_to_string(Path::new(&dir).join(format!("{base}-2"))).unwrap(), "{");
}

#[test]
fn a_copia_mais_nova_compara_o_sufixo_como_numero() {
    let (tmp, _) = pasta(None);
    for nome in ["2026-12-08-9", "2026-12-08-10", "2026-12-07-30", "zzz"] {
        fs::write(tmp.path().join(format!("config.json.corrompido-{nome}")), "").unwrap();
    }
    assert_eq!(copia_mais_nova(tmp.path()).unwrap(), "config.json.corrompido-2026-12-08-10");
}

/* Um diretório no lugar do arquivo é o erro de leitura portátil que não é
   "não existe". */
#[test]
fn falha_de_leitura_recusa_o_boot_sem_quarentena_nem_sobrescrita() {
    let (tmp, dir) = pasta(None);
    fs::create_dir(tmp.path().join("config.json")).unwrap();
    let erro = preparar_no_boot(&dir).unwrap_err();
    assert!(erro.contains("nada foi sobrescrito"), "{erro}");
    assert!(cru_para_gravar(&dir).is_err());
    assert!(tmp.path().join("config.json").is_dir());
    assert_eq!(fs::read_dir(tmp.path()).unwrap().count(), 1);
}

#[test]
fn depois_de_falhar_a_leitura_do_renderer_nada_se_grava() {
    let (_tmp, dir) = pasta(Some(br#"{"vaultPath":"/cofre"}"#));
    marcar_sem_leitura(&dir);
    assert!(cru_para_gravar(&dir).is_err());
}

#[test]
fn recuperacao_descarta_tipos_errados_e_o_que_nao_fechou() {
    let achado = recuperar_texto(
        r#"{"piPath":7,"desk":{"a":"}"},"vaultPath":"/c","hiddenCourses":[{"path":3},{"path":"/o"}],"claudePath":"/cl"#,
    )
    .expect("recuperado");
    assert_eq!(
        Value::Object(achado),
        serde_json::json!({"vaultPath": "/c", "hiddenCourses": [{"path": "/o"}]})
    );
    assert_eq!(recuperar_texto("[1,2]"), None);
    assert_eq!(recuperar_texto(""), None);
}

#[test]
fn m3_estado_ilegivel_vira_copia_antes_de_gravar() {
    let (_tmp, dir) = pasta(None);
    let caminho = Path::new(&dir).join("estado.json");
    assert_eq!(estado_para_ler(&dir), Ok(String::new()), "sem arquivo não há cópia");

    fs::write(&caminho, r#"{"free":{"a":1}"#).unwrap();
    assert_eq!(estado_para_ler(&dir), Ok(String::new()));
    let base = format!("estado.json.corrompido-{}", hoje_utc());
    assert_eq!(fs::read_to_string(Path::new(&dir).join(&base)).unwrap(), r#"{"free":{"a":1}"#);
    assert!(!caminho.exists());
    let log = fs::read_to_string(Path::new(&dir).join("desk.log")).unwrap();
    assert!(log.contains(&base), "{log}");

    /* O segundo do mesmo dia não cai em cima do primeiro. */
    fs::write(&caminho, b"\xff\xfe").unwrap();
    assert_eq!(estado_para_ler(&dir), Ok(String::new()));
    assert_eq!(fs::read(Path::new(&dir).join(format!("{base}-2"))).unwrap(), b"\xff\xfe");

    fs::write(&caminho, r#"{"theme":"dark"}"#).unwrap();
    assert_eq!(estado_para_ler(&dir), Ok(r#"{"theme":"dark"}"#.to_string()));
    assert!(caminho.exists());
}

#[test]
fn m3_leitura_falha_nao_vira_copia_nem_libera_gravacao() {
    let (_tmp, dir) = pasta(None);
    let caminho = Path::new(&dir).join("estado.json");
    /* Uma pasta no lugar do arquivo: erro de leitura que não é "não existe". */
    fs::create_dir(&caminho).unwrap();
    assert!(estado_para_ler(&dir).is_err());
    assert!(caminho.is_dir(), "nada é movido");
    fs::remove_dir(&caminho).unwrap();
    fs::write(&caminho, r#"{"free":{}}"#).unwrap();
    assert!(estado_para_ler(&dir).is_ok(), "a falha de um save não impede o seguinte");

    fs::remove_file(&caminho).unwrap();
    fs::create_dir(&caminho).unwrap();
    assert!(estado_para_abrir(&dir).is_err());
    fs::remove_dir(&caminho).unwrap();
    fs::write(&caminho, r#"{"free":{}}"#).unwrap();
    assert!(estado_para_ler(&dir).is_err(), "quem abriu vazio segue sem gravar até reabrir");
}

#[test]
fn estado_com_emoji_cortado_ao_meio_abre_e_grava() {
    let (_tmp, dir) = pasta(None);
    let caminho = Path::new(&dir).join("estado.json");
    /* `b` é uma barra escapada seguida de texto, não um emoji cortado. */
    let cru = r#"{"a":"fim \ud83d","b":"\\ud83d","c":"\ud83d\ude00 \ude00x","d":"ação \\"}"#;
    fs::write(&caminho, cru).unwrap();
    let lido: Value = serde_json::from_str(&estado_para_ler(&dir).unwrap()).unwrap();
    assert_eq!(lido, serde_json::json!({"a": "fim \u{fffd}", "b": "\\ud83d", "c": "\u{1f600} \u{fffd}x", "d": "ação \\"}));
    assert!(caminho.exists(), "o original não é posto de lado");
}

/* Duas janelas ao mesmo tempo: uma abre (fora da thread principal) e a outra
   salva, sobre um arquivo que ficou ilegível. */
#[test]
fn abrir_enquanto_outra_janela_salva_nao_leva_o_estado_bom_para_a_copia() {
    let lixo = format!("{{\"draft\":\"{}", "x".repeat(200_000));
    for volta in 0..150 {
        let (_tmp, dir) = pasta(None);
        let arquivo = Path::new(&dir).join("estado.json");
        fs::write(&arquivo, &lixo).unwrap();
        let salvo = format!(r#"{{"theme":"dark","volta":{volta}}}"#);
        let largada = std::sync::Barrier::new(3);
        std::thread::scope(|s| {
            for _ in 0..2 {
                s.spawn(|| {
                    largada.wait();
                    estado_para_abrir(&dir).unwrap();
                });
            }
            s.spawn(|| {
                largada.wait();
                regravar_estado(&dir, |_| Ok(salvo.clone())).unwrap();
            });
        });
        assert_eq!(fs::read_to_string(&arquivo).ok().as_deref(), Some(salvo.as_str()), "volta {volta}");
        let copias: Vec<_> = fs::read_dir(&dir).unwrap().flatten()
            .filter(|e| e.file_name().to_string_lossy().contains("corrompido")).collect();
        assert_eq!(copias.len(), 1, "volta {volta}");
        assert_eq!(fs::read_to_string(copias[0].path()).unwrap(), lixo, "volta {volta}");
    }
}

#[test]
fn quem_abre_durante_um_save_recebe_o_estado_salvo_e_nao_o_vazio() {
    let (_tmp, dir) = pasta(None);
    fs::write(Path::new(&dir).join("estado.json"), "{cortado").unwrap();
    let salvo = r#"{"theme":"dark"}"#.to_string();
    let mut leitor = None;
    regravar_estado(&dir, |anterior| {
        assert_eq!(anterior, "", "o ilegível já foi para a cópia");
        let pasta = dir.clone();
        leitor = Some(std::thread::spawn(move || estado_para_abrir(&pasta)));
        std::thread::sleep(std::time::Duration::from_millis(100));
        Ok(salvo.clone())
    })
    .unwrap();
    assert_eq!(leitor.unwrap().join().unwrap(), Ok(salvo));
}
