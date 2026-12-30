use super::*;
#[cfg(unix)]
use std::os::unix::fs::symlink;

fn hash(texto: &str) -> String {
    crate::zipmin::sha256_hex(texto.as_bytes())
}

fn preparar_runtime(runtime: &Path) {
    fs::create_dir_all(runtime.join("notebook-ink")).unwrap();
    fs::write(runtime.join("notebook-ink/index.json"), "{\"version\":2}\n").unwrap();
    fs::write(runtime.join("ink-convert-bridge.json"), "{\"port\":1}\n").unwrap();
    fs::create_dir_all(runtime.join("opencode-workspaces/notebook-ink")).unwrap();
    fs::write(runtime.join("opencode-workspaces/notebook-ink/sessao.jsonl"), "{}\n").unwrap();
    fs::create_dir_all(runtime.join("notebook-ink-outra")).unwrap();
    fs::write(runtime.join("notebook-ink-outra/index.json"), "vizinho\n").unwrap();
    fs::create_dir_all(runtime.join("opencode-workspaces/outra")).unwrap();
    fs::write(runtime.join("opencode-workspaces/outra/keep.txt"), "vizinho\n").unwrap();
    fs::write(runtime.join("materia.xopp"), "xopp\n").unwrap();
    fs::write(runtime.join("material.pdf"), "pdf\n").unwrap();
}

fn escrever_plugin(dir: &Path, mutar: Option<&str>, extra: Option<&str>, manifesto: Option<&str>) {
    fs::create_dir_all(dir).unwrap();
    let arquivos = [("plugin.ini", "enabled=true\n"), ("main.lua", "-- mesa\n")];
    for (nome, texto) in arquivos {
        fs::write(dir.join(nome), texto).unwrap();
    }
    if let Some(nome) = mutar {
        fs::write(dir.join(nome), "alterado depois do manifesto\n").unwrap();
    }
    if let Some(nome) = extra {
        fs::write(dir.join(nome), "-- arquivo extra\n").unwrap();
    }
    let conteudo = match manifesto {
        Some("invalid") => "{isto não é json".to_string(),
        Some(_) => serde_json::json!({
            "version": "1.1.0",
            "files": {
                "plugin.ini": hash("enabled=true\n"),
                "main.lua": hash("-- mesa\n"),
            },
        }).to_string(),
        None => return,
    };
    fs::write(dir.join(MANIFEST_NAME), conteudo).unwrap();
}

fn plugins_em(home: &Path) -> PathBuf {
    home.join(".config/xournalpp/plugins")
}

#[test]
fn apaga_indice_ponte_e_workspace_e_grava_marcador() {
    let tmp = tempfile::tempdir().unwrap();
    let runtime = tmp.path().join("runtime");
    let plugins = plugins_em(tmp.path());
    preparar_runtime(&runtime);
    escrever_plugin(&plugins.join(PLUGIN_NAME), None, None, Some("ok"));
    let mut logs = Vec::new();
    let resultado = limpar_sobras_cadernos(&runtime, &[plugins.clone()], &mut |linha| logs.push(linha.to_string()));
    assert!(resultado.ran);
    let mut removed = resultado.removed.clone();
    removed.sort();
    assert_eq!(removed, vec![
        "MesaPagina em plugins", "ink-convert-bridge.json", "notebook-ink", "opencode-workspaces/notebook-ink",
    ]);
    assert!(!runtime.join("notebook-ink").exists());
    assert!(!runtime.join("ink-convert-bridge.json").exists());
    assert!(!runtime.join("opencode-workspaces/notebook-ink").exists());
    assert!(!plugins.join(PLUGIN_NAME).exists());
    assert!(runtime.join("opencode-workspaces/outra").exists());
    assert!(runtime.join("materia.xopp").exists());
    assert!(runtime.join("material.pdf").exists());
    assert!(runtime.join("notebook-ink-outra/index.json").exists());
    assert!(runtime.join(MARKER_NAME).exists());
    assert!(logs.iter().any(|l| l.contains("notebook-ink") && l.contains("apagado")));
    assert!(logs.iter().any(|l| l.contains("MesaPagina em plugins") && l.contains("apagado")));
    assert!(logs.iter().all(|l| !l.contains(tmp.path().to_str().unwrap())));
}

#[test]
fn marcador_impede_segunda_execucao() {
    let tmp = tempfile::tempdir().unwrap();
    let runtime = tmp.path().join("runtime");
    preparar_runtime(&runtime);
    let primeiro = limpar_sobras_cadernos(&runtime, &[], &mut |_| {});
    assert!(primeiro.ran);
    fs::create_dir_all(runtime.join("notebook-ink")).unwrap();
    fs::write(runtime.join("notebook-ink/index.json"), "de novo\n").unwrap();
    let segundo = limpar_sobras_cadernos(&runtime, &[], &mut |_| {});
    assert_eq!(segundo, ResultadoLimpeza { ran: false, removed: vec![], kept: vec![] });
    assert_eq!(fs::read_to_string(runtime.join("notebook-ink/index.json")).unwrap(), "de novo\n");
}

#[test]
fn plugin_modificado_extra_sem_manifesto_ou_invalido_fica() {
    let tmp = tempfile::tempdir().unwrap();
    let runtime = tmp.path().join("runtime");
    let plugins = plugins_em(tmp.path());
    let modificado = plugins.join("A");
    escrever_plugin(&modificado.join(PLUGIN_NAME), Some("main.lua"), None, Some("ok"));
    let extra = plugins.join("B");
    escrever_plugin(&extra.join(PLUGIN_NAME), None, Some("extra.lua"), Some("ok"));
    let sem_manifesto = plugins.join("C");
    escrever_plugin(&sem_manifesto.join(PLUGIN_NAME), None, None, None);
    let invalido = plugins.join("D");
    escrever_plugin(&invalido.join(PLUGIN_NAME), None, None, Some("invalid"));
    let resultado = limpar_sobras_cadernos(
        &runtime,
        &[modificado.clone(), extra.clone(), sem_manifesto.clone(), invalido.clone()],
        &mut |_| {},
    );
    assert!(resultado.removed.is_empty());
    assert_eq!(resultado.kept.len(), 4);
    assert_eq!(fs::read_to_string(modificado.join(PLUGIN_NAME).join("main.lua")).unwrap(), "alterado depois do manifesto\n");
    assert!(extra.join(PLUGIN_NAME).join("extra.lua").exists());
    assert!(sem_manifesto.join(PLUGIN_NAME).join("main.lua").exists());
    assert!(invalido.join(PLUGIN_NAME).join("main.lua").exists());
}

#[cfg(unix)]
#[test]
fn plugin_que_e_symlink_fica_e_o_alvo_fica_intacto() {
    let tmp = tempfile::tempdir().unwrap();
    let runtime = tmp.path().join("runtime");
    let plugins = plugins_em(tmp.path());
    let real = tmp.path().join("plugin-real");
    escrever_plugin(&real, None, None, Some("ok"));
    let link_dir = plugins.join("E");
    fs::create_dir_all(&link_dir).unwrap();
    symlink(&real, link_dir.join(PLUGIN_NAME)).unwrap();
    let resultado = limpar_sobras_cadernos(&runtime, &[link_dir.clone()], &mut |_| {});
    assert!(resultado.removed.is_empty());
    assert_eq!(resultado.kept.len(), 1);
    assert!(fs::symlink_metadata(link_dir.join(PLUGIN_NAME)).unwrap().file_type().is_symlink());
    assert!(real.join("main.lua").exists());
}

#[test]
fn apaga_area_temporaria_e_nao_segue_symlink_nela() {
    let tmp = tempfile::tempdir().unwrap();
    let runtime = tmp.path().join("runtime");
    let plugins = plugins_em(tmp.path());
    let staging = plugins.parent().unwrap().join(STAGING_AREA_NAME);
    fs::create_dir_all(staging.join("reserva-1")).unwrap();
    fs::write(staging.join("reserva-1/main.lua"), "-- mesa\n").unwrap();
    fs::write(plugins.parent().unwrap().join("settings.xml"), "do usuário\n").unwrap();
    let resultado = limpar_sobras_cadernos(&runtime, &[plugins.clone()], &mut |_| {});
    assert!(resultado.removed.iter().any(|r| r.contains(STAGING_AREA_NAME)));
    assert!(!staging.exists());
    assert!(plugins.parent().unwrap().join("settings.xml").exists());

    #[cfg(unix)]
    {
        let outro = tempfile::tempdir().unwrap();
        let runtime2 = outro.path().join("runtime");
        let plugins2 = plugins_em(outro.path());
        let alvo = outro.path().join("alvo");
        fs::create_dir_all(&alvo).unwrap();
        fs::write(alvo.join("keep.txt"), "alheio\n").unwrap();
        fs::create_dir_all(plugins2.parent().unwrap()).unwrap();
        symlink(&alvo, plugins2.parent().unwrap().join(STAGING_AREA_NAME)).unwrap();
        let resultado2 = limpar_sobras_cadernos(&runtime2, &[plugins2], &mut |_| {});
        assert!(resultado2.kept.iter().any(|k| k.contains(STAGING_AREA_NAME)));
        assert_eq!(fs::read_to_string(alvo.join("keep.txt")).unwrap(), "alheio\n");
    }
}

#[cfg(unix)]
#[test]
fn symlink_no_caminho_da_sobra_e_mantido_sem_tocar_no_alvo() {
    let tmp = tempfile::tempdir().unwrap();
    let runtime = tmp.path().join("runtime");
    let fora = tmp.path().join("fora");
    fs::create_dir_all(fora.join("notebook-ink")).unwrap();
    fs::write(fora.join("notebook-ink/sessao.jsonl"), "alheio\n").unwrap();
    fs::create_dir_all(&runtime).unwrap();
    symlink(&fora, runtime.join("opencode-workspaces")).unwrap();
    fs::create_dir_all(runtime.join("notebook-ink")).unwrap();
    fs::write(runtime.join("notebook-ink/index.json"), "x\n").unwrap();
    let resultado = limpar_sobras_cadernos(&runtime, &[], &mut |_| {});
    assert!(resultado.removed.contains(&"notebook-ink".to_string()));
    assert!(resultado.kept.contains(&"opencode-workspaces/notebook-ink".to_string()));
    assert_eq!(fs::read_to_string(fora.join("notebook-ink/sessao.jsonl")).unwrap(), "alheio\n");
    assert!(runtime.join(MARKER_NAME).exists());
}

const FILHO_CADERNOS: &str = "SUMMA_TESTE_FILHO_CADERNOS";

fn atender_filho_cadernos() -> bool {
    let Ok(modo) = std::env::var(FILHO_CADERNOS) else { return false; };
    if modo != "teste" && modo != "normal" {
        return false;
    }
    let resultado = casca_cadernos_limpar();
    assert!(resultado.ran, "a limpeza deveria rodar no filho ({modo})");
    true
}

fn rodar_filho_da_limpeza(nome_teste: &str, modo: &str, ambiente: &[(&str, &OsStr)]) {
    let exe = std::env::current_exe().unwrap();
    let mut comando = std::process::Command::new(exe);
    comando.arg(nome_teste).arg("--nocapture")
        .env(FILHO_CADERNOS, modo)
        .env_remove("SUMMA_NATIVO_CASCA_DIR")
        .env_remove("SUMMA_NATIVO_SEM_REDE")
        .env_remove("LEARNING_DESK_RUNTIME")
        .env_remove("XDG_CONFIG_HOME")
        .env_remove("LOCALAPPDATA")
        .env_remove("APPDATA")
        .env_remove("USERPROFILE");
    for (chave, valor) in ambiente {
        comando.env(chave, valor);
    }
    let saida = comando.output().unwrap();
    assert!(saida.status.success(), "filho {modo} falhou: {}\n{}",
        String::from_utf8_lossy(&saida.stdout), String::from_utf8_lossy(&saida.stderr));
}

fn rodar_cenario_modo_teste(
    home_falso: &Path,
    runtime: &Path,
    marcadores: &[(&str, &OsStr)],
    log_em: Option<&Path>,
) {
    let xdg = home_falso.join(".config");
    let plugins = plugins_em(home_falso);
    preparar_runtime(runtime);
    escrever_plugin(&plugins.join(PLUGIN_NAME), None, None, Some("ok"));
    let mut ambiente: Vec<(&str, &OsStr)> = vec![
        ("HOME", home_falso.as_os_str()),
        ("XDG_CONFIG_HOME", xdg.as_os_str()),
    ];
    ambiente.extend_from_slice(marcadores);
    rodar_filho_da_limpeza(
        "limpeza_em_modo_de_teste_preserva_plugin_em_home_falso_fora_da_base",
        "teste",
        &ambiente,
    );
    assert_eq!(fs::read_to_string(plugins.join(PLUGIN_NAME).join("main.lua")).unwrap(), "-- mesa\n");
    assert!(plugins.join(PLUGIN_NAME).join(MANIFEST_NAME).exists());
    assert!(!runtime.join("notebook-ink").exists());
    assert!(!runtime.join("ink-convert-bridge.json").exists());
    assert!(!runtime.join("opencode-workspaces/notebook-ink").exists());
    assert!(runtime.join(MARKER_NAME).exists());
    if let Some(casca) = log_em {
        let log = fs::read_to_string(casca.join("desk.log")).unwrap_or_default();
        assert!(log.contains("notebook-ink") && log.contains("apagado"), "log da limpeza: {log}");
        assert!(!log.contains(PLUGIN_NAME), "em teste o plugin não entra na limpeza: {log}");
    }
}

#[test]
fn limpeza_em_modo_de_teste_preserva_plugin_em_home_falso_fora_da_base() {
    if atender_filho_cadernos() { return; }
    /* Guarda de isolamento (ambienteIsolado): CASCA_DIR da cópia isolada
       vale em qualquer build — inclusive no release negativo, porque
       CASCA_DIR é exceção funcional da allowlist, não costura de prova. */
    let tmp = tempfile::tempdir().unwrap();
    let casca = tmp.path().join("base-isolada").join("casca");
    let home_falso = tmp.path().join("home-falso");
    rodar_cenario_modo_teste(
        &home_falso,
        &casca.join("runtime"),
        &[
            ("SUMMA_NATIVO_CASCA_DIR", casca.as_os_str()),
            ("SUMMA_NATIVO_SEM_REDE", OsStr::new("1")),
        ],
        Some(&casca),
    );
    /* Sonda que tira SEM_REDE mas segue na cópia isolada (CASCA_DIR). */
    let tmp_copia = tempfile::tempdir().unwrap();
    let copia = tmp_copia.path().join("base-isolada").join("casca");
    let home_copia = tmp_copia.path().join("home-falso");
    rodar_cenario_modo_teste(
        &home_copia,
        &copia.join("runtime"),
        &[("SUMMA_NATIVO_CASCA_DIR", copia.as_os_str())],
        Some(&copia),
    );
}

/* Migração E2E (semCascaDir): o marcador é só SEM_REDE, costura de
   prova-motores — o cenário depende da feature e sai da passada negativa. */
#[cfg(any(feature = "prova-motores", debug_assertions))]
#[test]
fn limpeza_em_modo_de_teste_com_sem_rede_sem_casca_dir_preserva_plugin() {
    if atender_filho_cadernos() { return; }
    let tmp_sem_casca = tempfile::tempdir().unwrap();
    let runtime = tmp_sem_casca.path().join("base-isolada").join("runtime");
    let home = tmp_sem_casca.path().join("home-falso");
    rodar_cenario_modo_teste(
        &home,
        &runtime,
        &[
            ("SUMMA_NATIVO_SEM_REDE", OsStr::new("1")),
            ("LEARNING_DESK_RUNTIME", runtime.as_os_str()),
        ],
        None,
    );
}

/* Complemento negativo: sem prova-motores o filho ignora SEM_REDE=1; sem
   CASCA_DIR no ambiente nada mais marca modo de teste, então o plugin é
   apagado como em produção. */
#[cfg(not(any(feature = "prova-motores", debug_assertions)))]
#[test]
fn limpeza_release_negativo_ignora_sem_rede_e_apaga_o_plugin() {
    if atender_filho_cadernos() { return; }
    let tmp = tempfile::tempdir().unwrap();
    let home_falso = tmp.path().join("home-falso");
    let xdg = home_falso.join(".config");
    let plugins = plugins_em(&home_falso);
    let runtime = tmp.path().join("base-isolada").join("runtime");
    preparar_runtime(&runtime);
    escrever_plugin(&plugins.join(PLUGIN_NAME), None, None, Some("ok"));
    rodar_filho_da_limpeza(
        "limpeza_release_negativo_ignora_sem_rede_e_apaga_o_plugin",
        "normal",
        &[
            ("HOME", home_falso.as_os_str()),
            ("XDG_CONFIG_HOME", xdg.as_os_str()),
            ("LEARNING_DESK_RUNTIME", runtime.as_os_str()),
            ("SUMMA_NATIVO_SEM_REDE", OsStr::new("1")),
        ],
    );
    assert!(
        !plugins.join(PLUGIN_NAME).exists(),
        "release sem prova-motores ignora SEM_REDE=1 e limpa o plugin como em produção"
    );
    assert!(runtime.join(MARKER_NAME).exists());
}

#[test]
fn limpeza_normal_apaga_plugin_e_sobras_sem_marcador_de_teste() {
    if atender_filho_cadernos() { return; }
    let tmp = tempfile::tempdir().unwrap();
    let home_falso = tmp.path().join("home-normal");
    let xdg = home_falso.join(".config");
    let plugins = plugins_em(&home_falso);
    let runtime = tmp.path().join("runtime-normal");
    preparar_runtime(&runtime);
    escrever_plugin(&plugins.join(PLUGIN_NAME), None, None, Some("ok"));
    rodar_filho_da_limpeza(
        "limpeza_normal_apaga_plugin_e_sobras_sem_marcador_de_teste",
        "normal",
        &[
            ("HOME", home_falso.as_os_str()),
            ("XDG_CONFIG_HOME", xdg.as_os_str()),
            ("LEARNING_DESK_RUNTIME", runtime.as_os_str()),
        ],
    );
    assert!(!plugins.join(PLUGIN_NAME).exists());
    assert!(!runtime.join("notebook-ink").exists());
    assert!(!runtime.join("ink-convert-bridge.json").exists());
    assert!(!runtime.join("opencode-workspaces/notebook-ink").exists());
    assert!(runtime.join(MARKER_NAME).exists());
}

#[test]
fn pastas_de_plugins_do_xournal_por_so() {
    assert_eq!(
        xournal_plugin_dirs_de("linux", None, None, Some(OsStr::new("/home/u"))),
        vec![PathBuf::from("/home/u/.config/xournalpp/plugins")]
    );
    assert_eq!(
        xournal_plugin_dirs_de("darwin", Some(OsStr::new("/xdg")), None, Some(OsStr::new("/Users/u"))),
        vec![PathBuf::from("/xdg/xournalpp/plugins")]
    );
    assert_eq!(
        xournal_plugin_dirs_de("linux", Some(OsStr::new("relativo")), None, Some(OsStr::new("/home/u"))),
        vec![PathBuf::from("/home/u/.config/xournalpp/plugins")]
    );
    assert!(xournal_plugin_dirs_de("win32", None, None, Some(OsStr::new("C:/u"))).is_empty());
    assert_eq!(
        xournal_plugin_dirs_de("win32", None, Some(OsStr::new("C:/u/AppData/Local")), Some(OsStr::new("C:/u"))).len(),
        1
    );
}
