//! Caderno R3 (backup/share): a prévia de restauração lista os materiais da
//! versão (`backup.cjs:64-183` → `materials`) e o remapeio alcança o estado do
//! porte (`estado.json` = `desk.json` fiel) e as rodadas (`estudo/exam-rounds.json`
//! = `exam-rounds/<hash>.json` fiel), como em
//! `desk/src/study-data/backup-relocate.cjs:28,39`.
use super::*;

fn dir_temporario(rotulo: &str) -> PathBuf {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let dir = std::env::temp_dir().join(format!(
        "summa-caderno-r3-{rotulo}-{}-{nanos}",
        std::process::id()
    ));
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn gravar_texto(caminho: &Path, texto: &str) {
    if let Some(pai) = caminho.parent() {
        fs::create_dir_all(pai).unwrap();
    }
    fs::write(caminho, texto).unwrap();
}

fn ler_json(caminho: &Path) -> Value {
    serde_json::from_str(&fs::read_to_string(caminho).unwrap()).unwrap()
}

fn sha256_texto(texto: &str) -> String {
    crate::zipmin::sha256_hex(texto.as_bytes())
}

fn escrever_versao(
    destino: &Path,
    versao_id: &str,
    manifesto: &Value,
    arquivos: &[(&str, &str)],
) -> PathBuf {
    let dir = destino.join("snapshots").join(versao_id);
    for (rel, texto) in arquivos {
        gravar_texto(&dir.join("data").join(rel), texto);
    }
    gravar_texto(
        &dir.join("manifest.json"),
        &serde_json::to_string_pretty(manifesto).unwrap(),
    );
    gravar_texto(&dir.join("excluded.json"), "{\"excluded\":[],\"warnings\":[]}\n");
    dir
}

#[test]
fn previa_do_porte_lista_materiais_e_marca_remapeio_do_estado_e_das_rodadas() {
    let raiz = dir_temporario("previa-materiais");
    let runtime = raiz.join("runtime-novo");
    fs::create_dir_all(&runtime).unwrap();
    let pasta_curso = raiz.join("curso-sintetico");
    fs::create_dir_all(&pasta_curso).unwrap();
    let pdf_texto = "%PDF-1.4 sintetico";
    gravar_texto(&pasta_curso.join("Aula-sintetica.pdf"), pdf_texto);
    let antigo_runtime = raiz.join("runtime-antigo");
    let material_path = format!("{}/Aula-sintetica.pdf", pasta_curso.display());
    let sessao_antiga = format!(
        "{}/conversations/opencode-00000000-0000-4000-8000-000000000001.json",
        antigo_runtime.display()
    );
    let estado_texto = serde_json::to_string_pretty(&json!({
        "courseId": "curso-b1",
        "session": sessao_antiga,
        "pdfs": [{"path": material_path, "page": 1}],
        "courseStates": {"curso-b1": {"session": sessao_antiga, "pdfs": [{"path": material_path}]}},
    }))
    .unwrap();
    let rodadas_texto = serde_json::to_string_pretty(&json!({
        "curso-b1": {
            "phase": "Tentando",
            "exam": {"id": "e1", "name": "Simulado", "date": "2026-12-20"},
            "ref": {"name": "Aula-sintetica.pdf", "path": material_path},
        },
    }))
    .unwrap();
    let review_texto = serde_json::to_string_pretty(&json!({
        "curso-b1": [{
            "question": "O que é limite?",
            "attempt": "",
            "difficulty": "",
            "ref": {"name": "Aula-sintetica.pdf", "page": 1, "path": material_path},
        }],
    }))
    .unwrap();
    let config_texto = serde_json::to_string_pretty(&json!({
        "vaultPath": "",
        "runtimePath": antigo_runtime.to_string_lossy(),
        "courses": [{"id": "curso-b1", "name": "Estudo (B.1)", "path": pasta_curso.to_string_lossy()}],
    }))
    .unwrap();
    let ver = "snap-20261219T120000000Z-abc123";
    let manifesto = json!({
        "format": 1,
        "id": ver,
        "created": "2026-12-19T12:00:00.000Z",
        "reason": "manual",
        "runtime": {"path": antigo_runtime.to_string_lossy()},
        "materials": [{
            "courseId": "curso-b1",
            "name": "Estudo (B.1)",
            "archiveBase": "courses/Estudo (B.1)",
            "sourceDir": pasta_curso.to_string_lossy(),
            "sourceReal": pasta_curso.to_string_lossy(),
            "files": [{"path": "Aula-sintetica.pdf", "bytes": pdf_texto.len(), "sha256": sha256_texto(pdf_texto)}],
        }],
        "policy": {"binaries": "include"},
        "entries": [
            {"path": "estado.json", "kind": "live", "bytes": estado_texto.len(), "sha256": sha256_texto(&estado_texto)},
            {"path": "estudo/exam-rounds.json", "kind": "live", "bytes": rodadas_texto.len(), "sha256": sha256_texto(&rodadas_texto)},
            {"path": "estudo/review.json", "kind": "live", "bytes": review_texto.len(), "sha256": sha256_texto(&review_texto)},
            {"path": "courses/Estudo (B.1)/Aula-sintetica.pdf", "kind": "material", "bytes": pdf_texto.len(), "sha256": sha256_texto(pdf_texto), "courseId": "curso-b1"},
            {"path": "external/mesa-config.json", "kind": "external", "bytes": config_texto.len(), "sha256": sha256_texto(&config_texto), "externalRef": "mesa-config.json"},
        ],
    });
    let dir = escrever_versao(
        &raiz.join("destino"),
        ver,
        &manifesto,
        &[
            ("estado.json", &estado_texto),
            ("estudo/exam-rounds.json", &rodadas_texto),
            ("estudo/review.json", &review_texto),
            ("courses/Estudo (B.1)/Aula-sintetica.pdf", pdf_texto),
            ("external/mesa-config.json", &config_texto),
        ],
    );
    let plan_id = "plan-1700000000000-abc123";
    let staging = staging_dir(&runtime, plan_id);
    let plano = preparar_internos(&runtime, &dir, &manifesto, &staging, plan_id, ver).unwrap();

    let materiais = plano["materials"].as_array().unwrap();
    assert_eq!(materiais.len(), 1, "prévia lista a matéria da versão: {plano}");
    assert_eq!(materiais[0]["name"], json!("Estudo (B.1)"));
    assert_eq!(materiais[0]["archiveBase"], json!("courses/Estudo (B.1)"));
    assert_eq!(materiais[0]["files"], json!(1));
    assert_eq!(materiais[0]["stale"], json!(false));
    assert_eq!(
        materiais[0]["to"],
        json!(runtime.join("courses/Estudo (B.1)").to_string_lossy())
    );
    assert!(
        plano["external"]
            .as_array()
            .unwrap()
            .iter()
            .any(|e| e == "external/mesa-config.json"),
        "configAvailable do shim sai desta lista: {}",
        plano["external"]
    );

    let mudancas = plano["materialsChanges"].as_array().unwrap();
    let tem = |rel: &str| mudancas.iter().any(|m| m == rel);
    assert!(tem("estado.json"), "materialsChanges inclui estado.json: {mudancas:?}");
    assert!(
        tem("estudo/exam-rounds.json"),
        "materialsChanges inclui estudo/exam-rounds.json: {mudancas:?}"
    );
    assert!(tem("estudo/review.json"), "materialsChanges inclui estudo/review.json: {mudancas:?}");

    let realocados = plano["relocation"]["files"].as_array().unwrap();
    assert!(
        realocados.iter().any(|r| r == "estado.json"),
        "relocation inclui estado.json: {realocados:?}"
    );
    let estado_estagiado = ler_json(&staging.join("estado.json"));
    assert_eq!(
        estado_estagiado["session"],
        json!(runtime
            .join("conversations")
            .join("opencode-00000000-0000-4000-8000-000000000001.json")
            .to_string_lossy()),
        "estado.json realocado para o runtime novo: {estado_estagiado}"
    );
    let _ = fs::remove_dir_all(&raiz);
}

#[test]
fn aplicar_remapeia_material_no_estado_e_nas_rodadas_do_porte() {
    let runtime = dir_temporario("aplicar-estado");
    let plan_id = "plan-1700000000000-abc124";
    let origem = "/velho/curso-sintetico";
    let material_antigo = format!("{origem}/Aula-sintetica.pdf");
    let destino = runtime.join("courses/Estudo (B.1)");
    fs::create_dir_all(&destino).unwrap();
    let estado_texto = format!(
        "{{\"pdfs\":[{{\"path\":\"{material_antigo}\"}}],\"courseStates\":{{\"curso-b1\":{{\"pdfs\":[{{\"path\":\"{material_antigo}\"}}]}}}}}}"
    );
    let rodadas_texto = format!(
        "{{\"curso-b1\":{{\"phase\":\"Tentando\",\"ref\":{{\"path\":\"{material_antigo}\"}}}}}}"
    );
    let staging = staging_dir(&runtime, plan_id);
    gravar_texto(&staging.join("estado.json"), &estado_texto);
    gravar_texto(&staging.join("estudo/exam-rounds.json"), &rodadas_texto);
    let material_novo = destino.join("Aula-sintetica.pdf").to_string_lossy().into_owned();
    let plano = json!({
        "planId": plan_id,
        "snapshotId": "snap-20261219T120000000Z-abc123",
        "replaced": ["estado.json", "estudo/exam-rounds.json"],
        "created": [],
        "external": [],
        "materials": [{
            "courseId": "curso-b1",
            "name": "Estudo (B.1)",
            "archiveBase": "courses/Estudo (B.1)",
            "from": origem,
            "froms": [origem],
            "to": destino.to_string_lossy(),
            "files": 1,
            "stale": true,
        }],
        "warnings": [],
    });
    gravar_json(&plano_arquivo(&runtime, plan_id), &plano).unwrap();

    let saida = aplicar_internos(&runtime, &plano, plan_id, "auto", false).unwrap();
    let estado_final = ler_json(&runtime.join("estado.json"));
    assert_eq!(
        estado_final["pdfs"][0]["path"],
        json!(material_novo),
        "estado.json remapeia com a cópia restaurada: {estado_final}"
    );
    assert_eq!(
        estado_final["courseStates"]["curso-b1"]["pdfs"][0]["path"],
        json!(material_novo),
        "estado.json (courseStates) também remapeia: {estado_final}"
    );
    let rodadas_final = ler_json(&runtime.join("estudo/exam-rounds.json"));
    assert_eq!(
        rodadas_final["curso-b1"]["ref"]["path"],
        json!(material_novo),
        "exam-rounds do porte remapeia como exam-rounds/<hash>.json fiel: {rodadas_final}"
    );
    assert_eq!(
        saida["materialsRemapped"].as_array().unwrap().len(),
        1,
        "só o grupo decidido entra em materialsRemapped: {}",
        saida["materialsRemapped"]
    );
    let _ = fs::remove_dir_all(&runtime);
}

#[test]
fn fluxo_real_cria_previa_e_aplica_materiais_e_estado_do_porte() {
    if std::env::var("SUMMA_TESTE_FILHO_CADERNO_R3").as_deref() == Ok("1") {
        fluxo_real_no_filho();
        return;
    }
    let raiz = dir_temporario("fluxo-real");
    let exe = std::env::current_exe().unwrap();
    let saida = std::process::Command::new(exe)
        .arg("fluxo_real_cria_previa_e_aplica_materiais_e_estado_do_porte")
        .arg("--nocapture")
        .env("SUMMA_TESTE_FILHO_CADERNO_R3", "1")
        .env("SUMMA_TESTE_CADERNO_R3_RAIZ", &raiz)
        .output()
        .unwrap();
    assert!(
        saida.status.success(),
        "filho falhou:\nstdout={}\nstderr={}",
        String::from_utf8_lossy(&saida.stdout),
        String::from_utf8_lossy(&saida.stderr)
    );
    let _ = fs::remove_dir_all(&raiz);
}

fn fluxo_real_no_filho() {
    let _trava = crate::prova_envs::TRAVA_ENV_TESTES
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    /* O caminho da casca é o texto que o app recebe; no macOS `/var` é link
       para `/private/var`, então o teste usa a forma canônica dos dois lados. */
    let raiz = crate::copia::realpath_tolerante(&PathBuf::from(
        std::env::var("SUMMA_TESTE_CADERNO_R3_RAIZ").unwrap(),
    ));
    let origem = raiz.join("runtime-origem");
    let destino_runtime = raiz.join("runtime-destino");
    let pasta_curso = raiz.join("curso-sintetico");
    let destino_backup = raiz.join("backup-destino");
    fs::create_dir_all(&origem).unwrap();
    fs::create_dir_all(&destino_runtime).unwrap();
    fs::create_dir_all(&pasta_curso).unwrap();
    fs::create_dir_all(&destino_backup).unwrap();
    let pdf = "%PDF-1.4 sintetico r3";
    gravar_texto(&pasta_curso.join("Aula-sintetica.pdf"), pdf);
    let sessao = origem.join("conversations/opencode-00000000-0000-4000-8000-000000000001.json");
    gravar_texto(&sessao, "{\"schemaVersion\":1}");
    let material_antigo = pasta_curso.join("Aula-sintetica.pdf").to_string_lossy().into_owned();
    let config = json!({
        "vaultPath": "",
        "runtimePath": origem.to_string_lossy(),
        "uiLanguage": "pt-BR",
        "courses": [{"id": "curso-b1", "name": "Estudo (B.1)", "path": pasta_curso.to_string_lossy()}],
    });
    gravar_texto(
        &origem.join("config.json"),
        &serde_json::to_string_pretty(&config).unwrap(),
    );
    let estado = json!({
        "theme": "light",
        "uiLanguage": "pt-BR",
        "courseId": "curso-b1",
        "session": sessao.to_string_lossy(),
        "pdfs": [{"path": material_antigo, "page": 1}],
        "courseStates": {"curso-b1": {"session": sessao.to_string_lossy(), "pdfs": [{"path": material_antigo, "page": 1}]}},
    });
    gravar_texto(
        &origem.join("estado.json"),
        &serde_json::to_string_pretty(&estado).unwrap(),
    );
    let ver = "snap-20261219T120000000Z-abc123";
    std::env::set_var("SUMMA_NATIVO_CASCA_DIR", &origem);
    crate::copia::fakes_backup::FakeConfigGuardada::gravar(&origem, &destino_backup);
    tauri::async_runtime::block_on(crate::copiacria::casca_copia_criar(
        origem.to_string_lossy().into_owned(),
        Some("/tmp/destino-inventado-pelo-renderer".to_string()),
        ver.to_string(),
        "2026-12-19T12:00:00.000Z".to_string(),
        "manual".to_string(),
        "teste".to_string(),
        "include".to_string(),
        vec![crate::copiacria::OrigemExterna {
            r#ref: "mesa-config.json".to_string(),
            abs: origem.join("config.json").to_string_lossy().into_owned(),
            resume: "preferences".to_string(),
        }],
        Some(vec![crate::copiacria::CursoMaterial {
            id: "curso-inventado".to_string(),
            name: "Curso inventado".to_string(),
            path: "/tmp/curso-inventado-pelo-renderer".to_string(),
        }]),
    ))
    .expect("casca_copia_criar");
    let dir_versao = destino_backup.join("Summa Nativo/snapshots").join(ver);
    let manifesto = ler_json(&dir_versao.join("manifest.json"));
    assert_eq!(
        manifesto["materials"].as_array().unwrap().len(),
        1,
        "manifesto do porte grava a matéria: {}",
        manifesto["materials"]
    );
    assert_eq!(manifesto["materials"][0]["archiveBase"], json!("courses/Estudo (B.1)"));
    assert_eq!(manifesto["materials"][0]["files"].as_array().unwrap().len(), 1);
    assert!(
        manifesto["entries"]
            .as_array()
            .unwrap()
            .iter()
            .any(|e| e["path"] == "courses/Estudo (B.1)/Aula-sintetica.pdf" && e["kind"] == "material"),
        "entrada material do PDF sintético está no manifesto"
    );

    /* Restauração noutro caminho e sem a pasta original: como noutra máquina. */
    fs::remove_dir_all(&pasta_curso).unwrap();
    std::env::set_var("SUMMA_NATIVO_CASCA_DIR", &destino_runtime);
    crate::copia::fakes_backup::FakeConfigGuardada::gravar(&destino_runtime, &destino_backup);
    let plan_id = "plan-1700000000000-abc123";
    let plano = tauri::async_runtime::block_on(casca_copia_preparar(
        destino_runtime.to_string_lossy().into_owned(),
        ver.to_string(),
        plan_id.to_string(),
    ))
    .expect("casca_copia_preparar");
    let materiais = plano["materials"].as_array().unwrap();
    assert_eq!(materiais.len(), 1, "prévia lista a matéria da versão: {plano}");
    assert_eq!(materiais[0]["name"], json!("Estudo (B.1)"));
    assert_eq!(materiais[0]["files"], json!(1), "1 arquivo no grupo, como o `files` fiel");
    assert_eq!(materiais[0]["stale"], json!(true));
    assert!(
        plano["external"]
            .as_array()
            .unwrap()
            .iter()
            .any(|e| e == "external/mesa-config.json"),
        "external traz mesa-config.json (caixa de configurações): {}",
        plano["external"]
    );
    assert!(
        plano["materialsChanges"].as_array().unwrap().iter().any(|m| m == "estado.json"),
        "materialsChanges inclui estado.json: {}",
        plano["materialsChanges"]
    );
    assert!(
        plano["relocation"]["files"].as_array().unwrap().iter().any(|r| r == "estado.json"),
        "relocation inclui estado.json: {}",
        plano["relocation"]
    );

    /* Este caderno mede a fidelidade de remapeio da restauração; as
       guardas C1 (plano registrado, consentimento e ociosidade) têm
       testes próprios em restauracao.rs. */
    let (plano_lido, derivado) = ler_plano(&destino_runtime, plan_id).expect("ler plano");
    let aplicado = aplicar_internos(&destino_runtime, &plano_lido, &derivado, "auto", false)
        .expect("casca_copia_aplicar");
    assert_eq!(aplicado["applied"], json!(true));
    assert_eq!(
        aplicado["materialsRemapped"].as_array().unwrap().len(),
        1,
        "grupo stale decidido entrou em materialsRemapped: {}",
        aplicado["materialsRemapped"]
    );
    let pdf_novo = destino_runtime
        .join("courses/Estudo (B.1)")
        .join("Aula-sintetica.pdf");
    assert_eq!(
        fs::read_to_string(&pdf_novo).unwrap(),
        pdf,
        "cópia restaurada do material ficou no runtime"
    );
    let estado_restaurado = ler_json(&destino_runtime.join("estado.json"));
    assert_eq!(
        estado_restaurado["pdfs"][0]["path"],
        json!(pdf_novo.to_string_lossy()),
        "estado restaurado aponta para a cópia restaurada: {estado_restaurado}"
    );
    let sessao_esperada = destino_runtime
        .join("conversations")
        .join("opencode-00000000-0000-4000-8000-000000000001.json");
    assert_eq!(
        estado_restaurado["session"],
        json!(sessao_esperada.to_string_lossy()),
        "estado restaurado realoca a sessão para o runtime novo: {estado_restaurado}"
    );
}
