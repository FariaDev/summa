//! Restauração, pelo porte, de um backup gerado pelo código real da 1.5.3.
//! O fixture sai de `scripts/gerar-backup-153.mjs` e traz também a config que
//! a própria 1.5.3 deixa depois de restaurar o mesmo backup.
use super::*;

const PLANO: &str = "plan-1700000000000-abc153";

struct Cenario {
    raiz: PathBuf,
    runtime: PathBuf,
    fixture: Value,
}

impl Cenario {
    fn montar(rotulo: &str, config_atual: &str) -> Self {
        let fixture: Value = serde_json::from_str(include_str!(
            "../../tests/fixtures/materias-ocultas/backup-153.json"
        ))
        .unwrap();
        let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let raiz = std::env::temp_dir()
            .join(format!("summa-backup-153-{rotulo}-{}-{nanos}", std::process::id()));
        let runtime = raiz.join("runtime");
        fs::create_dir_all(&runtime).unwrap();
        fs::write(runtime.join("config.json"), config_atual).unwrap();
        let cenario = Cenario { raiz, runtime, fixture };
        for (rel, texto) in cenario.fixture["arquivos"].as_object().unwrap() {
            let alvo = cenario.pasta_versao().join(rel);
            fs::create_dir_all(alvo.parent().unwrap()).unwrap();
            fs::write(alvo, texto.as_str().unwrap()).unwrap();
        }
        cenario
    }

    fn texto(&self, chave: &str) -> &str {
        self.fixture[chave].as_str().unwrap()
    }

    fn pasta_versao(&self) -> PathBuf {
        dir_versao(&self.raiz.join("backups"), self.texto("snapshotId")).unwrap()
    }

    /// Os mesmos passos de `casca_copia_preparar` e `casca_copia_aplicar`
    /// depois da trava que exige a pasta isolada do app.
    fn restaurar(&self, com_config: bool) -> Value {
        let dir = self.pasta_versao();
        let relatorio = conferir_versao(&dir);
        assert!(relatorio.okay, "backup da 1.5.3 recusado: {:?}", relatorio.erros);
        let manifesto = ler_manifesto(&dir).unwrap();
        let staging = staging_dir(&self.runtime, PLANO);
        fs::create_dir_all(&staging).unwrap();
        preparar_internos(&self.runtime, &dir, &manifesto, &staging, PLANO, self.texto("snapshotId"))
            .unwrap();
        let (plano, derivado) = ler_plano(&self.runtime, PLANO).unwrap();
        aplicar_internos(&self.runtime, &plano, &derivado, "auto", com_config).unwrap()
    }

    fn texto_do_arquivo(&self, rel: &str) -> String {
        self.fixture["arquivos"][format!("data/{rel}")].as_str().unwrap().to_string()
    }

    fn config(&self) -> String {
        fs::read_to_string(self.runtime.join("config.json")).unwrap()
    }
}

impl Drop for Cenario {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.raiz);
    }
}

/// O runtime entra num texto JSON; no Windows as barras precisam de escape.
fn runtime_em_json(runtime: &Path) -> String {
    let citado = serde_json::to_string(&runtime.to_string_lossy()).unwrap();
    citado[1..citado.len() - 1].to_string()
}

#[test]
fn backup_da_153_restaura_com_os_mesmos_bytes_da_153() {
    let antes: Value = serde_json::from_str(include_str!(
        "../../tests/fixtures/materias-ocultas/backup-153.json"
    ))
    .unwrap();
    let cenario = Cenario::montar("bytes", antes["configAntes"].as_str().unwrap());
    let saida = cenario.restaurar(true);
    assert_eq!(saida["restoreWarnings"], json!([]));
    let esperado = cenario
        .texto("configRestaurada")
        .replace("@RUNTIME@", &runtime_em_json(&cenario.runtime));
    assert_eq!(cenario.config(), esperado, "config restaurada difere da 1.5.3");
}

#[test]
fn backup_da_153_sobre_config_antiga_do_porte_grava_so_id_e_path() {
    let cenario = Cenario::montar("antiga", r#"{"courses":[],"hiddenCourses":["Historia Sintetica"]}"#);
    cenario.restaurar(true);
    let config: Value = serde_json::from_str(&cenario.config()).unwrap();
    let ocultas = config["hiddenCourses"].as_array().unwrap();
    assert_eq!(ocultas.len(), 2, "recebido {ocultas:?}; esperado as 2 ocultas do backup");
    for oculta in ocultas {
        let chaves: Vec<&String> = oculta.as_object().expect("oculta em texto").keys().collect();
        assert_eq!(chaves, ["id", "path"], "formato da 1.5.3 é {{id, path}}");
    }
}

#[test]
fn backup_da_153_sem_restaurar_configuracoes_nao_toca_na_config() {
    let atual = r#"{"courses":[],"hiddenCourses":[{"id":"Historia Sintetica","path":"/h"}]}"#;
    let cenario = Cenario::montar("sem-config", atual);
    let saida = cenario.restaurar(false);
    assert_eq!(saida["applied"], json!(true));
    assert_eq!(saida["snapshotId"], json!(cenario.texto("snapshotId")));
    assert_eq!(cenario.config(), atual);
}

/// Queda no meio da restauração: o boot devolve o estado anterior antes de
/// qualquer leitura, e o boot seguinte não mexe no que foi escrito depois.
#[test]
fn boot_desfaz_a_restauracao_interrompida_uma_vez_so() {
    let cenario = Cenario::montar("boot", r#"{"courses":[]}"#);
    let runtime = &cenario.runtime;
    let gravar = |alvo: PathBuf, texto: &str| {
        fs::create_dir_all(alvo.parent().unwrap()).unwrap();
        fs::write(alvo, texto).unwrap();
    };
    gravar(pre_dir(runtime, PLANO).join("estado.json"), r#"{"v":"antes"}"#);
    gravar(runtime.join("estado.json"), r#"{"v":"meia restauração"}"#);
    let diario = json!({"planId": PLANO, "finished": false, "replaced": [{"path": "estado.json"}], "created": []});
    gravar(diario_arquivo(runtime, PLANO), &diario.to_string());

    assert_eq!(recuperar_no_boot(runtime), Ok(1));
    let estado = runtime.join("estado.json");
    assert_eq!(fs::read_to_string(&estado).unwrap(), r#"{"v":"antes"}"#);

    fs::write(&estado, r#"{"v":"depois da queda"}"#).unwrap();
    assert_eq!(recuperar_no_boot(runtime), Ok(0));
    assert_eq!(fs::read_to_string(&estado).unwrap(), r#"{"v":"depois da queda"}"#);
}

/* ---- M5: as lojas do backup chegam onde o porte lê ---- */

const RUNTIME_ORIGEM: &str = "/private/tmp/summa-sintetico-backup-EjD5IJ/origem/runtime";

fn sha256(texto: &str) -> String {
    use sha2::Digest;
    sha2::Sha256::digest(texto.as_bytes()).iter().map(|b| format!("{b:02x}")).collect()
}

fn gravar(raiz: &Path, rel: &str, texto: &str) {
    let alvo = raiz.join(rel);
    fs::create_dir_all(alvo.parent().unwrap()).unwrap();
    fs::write(alvo, texto).unwrap();
}

fn ler(raiz: &Path, rel: &str) -> Value {
    serde_json::from_slice(&fs::read(raiz.join(rel)).expect(rel)).expect("json")
}

/* Acrescenta arquivos à versão da fixture; `do_porte` é o manifesto que o
   porte grava (`host.node` vazio). */
fn estender(cenario: &Cenario, arquivos: &[(&str, String)], do_porte: bool) {
    let dir = cenario.pasta_versao();
    let mut manifesto = ler(&dir, "manifest.json");
    for (rel, texto) in arquivos {
        gravar(&dir.join("data"), rel, texto);
        manifesto["entries"].as_array_mut().unwrap().push(json!({
            "path": rel, "kind": "live", "bytes": texto.len(), "sha256": sha256(texto),
        }));
    }
    let bytes: u64 = manifesto["entries"].as_array().unwrap().iter()
        .map(|e| e["bytes"].as_u64().unwrap()).sum();
    manifesto["counts"]["entries"] = json!(manifesto["entries"].as_array().unwrap().len());
    manifesto["counts"]["bytes"] = json!(bytes);
    if do_porte {
        manifesto["host"]["node"] = json!("");
    }
    fs::write(dir.join("manifest.json"), manifesto.to_string()).unwrap();
}

/// Todos os arquivos de dados do runtime (sem o diário e o log).
fn retrato(runtime: &Path) -> std::collections::BTreeMap<String, String> {
    fn andar(base: &Path, dir: &Path, saida: &mut std::collections::BTreeMap<String, String>) {
        for item in fs::read_dir(dir).unwrap().flatten() {
            let caminho = item.path();
            let rel = caminho.strip_prefix(base).unwrap().to_string_lossy().replace('\\', "/");
            if rel == ".backup" || rel == "desk.log" {
                continue;
            }
            if caminho.is_dir() {
                andar(base, &caminho, saida);
            } else {
                saida.insert(rel, fs::read_to_string(&caminho).unwrap());
            }
        }
    }
    let mut saida = Default::default();
    andar(runtime, runtime, &mut saida);
    saida
}

fn conversa(runtime: &Path, n: u8) -> String {
    runtime.join("conversations").join(format!("opencode-{n}.json")).to_string_lossy().into_owned()
}

fn nome_rodada() -> String {
    format!("exam-rounds/{}.json", sha256(r#"["Calculo Sintetico","opencode-1.json"]"#))
}

fn lojas_153() -> Vec<(&'static str, String)> {
    let antiga = format!("{RUNTIME_ORIGEM}/conversations/opencode-1.json");
    let rodada: &'static str = Box::leak(nome_rodada().into_boxed_str());
    vec![
        ("desk.json", json!({"theme": "dark", "session": antiga}).to_string()),
        ("review.json", r#"{"v":"backup"}"#.to_string()),
        ("conversations/opencode-1.json", "{}".to_string()),
        ("cards/a.json", json!({"schemaVersion": 1, "session": antiga,
            "cards": [{"id": "do-backup", "session": antiga, "createdAt": 1}]}).to_string()),
        (rodada, r#"{"phase":"Entregue"}"#.to_string()),
        ("pdf-drafts.json", json!({r#"["c","conversations/opencode-1.json"]"#:
            {"id": "b", "title": "T", "markdown": "M"}}).to_string()),
        ("free/f1/workspace.json", r#"{"id":"f1","title":"do backup","materials":[]}"#.to_string()),
    ]
}

/// Grava o estado atual do porte e devolve as chaves das lojas.
fn gravar_atual(runtime: &Path) {
    let (um, dois) = (conversa(runtime, 1), conversa(runtime, 2));
    gravar(runtime, "estado.json", &json!({
        "theme": "light",
        "pdfDrafts": {"atual": {"id": "a"}},
        "free": {"workspaces": {"f1": {"id": "f1", "title": "atual"}, "f9": {"id": "f9", "title": "só atual"}}},
    }).to_string());
    gravar(runtime, "estudo/review.json", r#"{"v":"atual"}"#);
    gravar(runtime, "estudo/cards.json", &json!({"sessions": {
        sha256(&um)[..40].to_string(): {"session": um, "cards": [{"id": "do-atual"}]},
        sha256(&dois)[..40].to_string(): {"session": dois, "cards": [{"id": "outra"}]},
    }}).to_string());
    gravar(runtime, "estudo/exam-rounds.json", r#"{"outra":{"phase":"Tentando"}}"#);
}

#[test]
fn lojas_da_153_vencem_no_lugar_que_o_porte_le_e_a_queda_desfaz_tudo() {
    let cenario = Cenario::montar("lojas", r#"{"courses":[]}"#);
    let runtime = cenario.runtime.clone();
    estender(&cenario, &lojas_153(), false);
    gravar_atual(&runtime);
    let antes = retrato(&runtime);

    cenario.restaurar(false);

    let um = conversa(&runtime, 1);
    let estado = ler(&runtime, "estado.json");
    assert_eq!(estado["theme"], "dark");
    assert_eq!(estado["session"], um);
    let rascunho = serde_json::to_string(&["c", &um]).unwrap();
    assert_eq!(estado["pdfDrafts"], json!({rascunho: {"id": "b", "title": "T", "markdown": "M"}}));
    assert_eq!(estado["free"]["workspaces"]["f1"]["title"], "do backup");
    assert_eq!(estado["free"]["workspaces"]["f9"]["title"], "só atual");
    assert_eq!(ler(&runtime, "estudo/review.json")["v"], "backup");
    assert!(!runtime.join("desk.json").exists() && !runtime.join("review.json").exists());
    let cartoes = ler(&runtime, "estudo/cards.json");
    let baldes = cartoes["sessions"].as_object().unwrap();
    assert_eq!(baldes.len(), 2);
    let balde = &baldes[&sha256(&um)[..40]];
    assert_eq!(balde["cards"].as_array().unwrap().len(), 1);
    assert_eq!(balde["cards"][0]["id"], "do-backup");
    let rodadas = ler(&runtime, "estudo/exam-rounds.json");
    let fases: Vec<&str> = rodadas.as_object().unwrap().values().map(|r| r["phase"].as_str().unwrap()).collect();
    assert_eq!(fases.len(), 2, "{rodadas}");
    assert!(fases.contains(&"Entregue") && fases.contains(&"Tentando"));

    /* Queda antes de o diário ser fechado. */
    let caminho = diario_arquivo(&runtime, PLANO);
    let mut diario: Value = serde_json::from_slice(&fs::read(&caminho).unwrap()).unwrap();
    diario["finished"] = json!(false);
    fs::write(&caminho, diario.to_string()).unwrap();
    assert_eq!(recuperar_no_boot(&runtime), Ok(1));
    assert_eq!(retrato(&runtime), antes);
}

#[test]
fn backup_da_153_sem_desk_so_troca_o_que_traz() {
    let cenario = Cenario::montar("sem-desk", r#"{"courses":[]}"#);
    let runtime = cenario.runtime.clone();
    let arquivos: Vec<_> = lojas_153().into_iter().filter(|(rel, _)| rel.starts_with("free/")).collect();
    estender(&cenario, &arquivos, false);
    gravar_atual(&runtime);
    cenario.restaurar(false);
    let estado = ler(&runtime, "estado.json");
    assert_eq!(estado["theme"], "light");
    assert_eq!(estado["pdfDrafts"], json!({"atual": {"id": "a"}}));
    assert_eq!(estado["free"]["workspaces"]["f1"]["title"], "do backup");
    assert_eq!(estado["free"]["workspaces"]["f9"]["title"], "só atual");
}

#[test]
fn backup_do_porte_volta_byte_a_byte() {
    let cenario = Cenario::montar("porte", r#"{"courses":[]}"#);
    let runtime = cenario.runtime.clone();
    let arquivos = [
        ("estado.json", "{ \"theme\":\"dark\" }\n".to_string()),
        ("estudo/review.json", "{ \"v\": \"backup\" }".to_string()),
        ("desk.json", "{ \"resto\": true }".to_string()),
        ("cards/a.json", "{ \"solto\": 1 }".to_string()),
    ];
    estender(&cenario, &arquivos, true);
    gravar_atual(&runtime);
    let mut esperado = retrato(&runtime);
    for (rel, texto) in &arquivos {
        esperado.insert(rel.to_string(), texto.clone());
    }
    cenario.restaurar(false);
    /* A entrada externa já era gravada no runtime antes desta conversão. */
    let externo = "external/mesa-config.json";
    esperado.insert(externo.to_string(), cenario.texto_do_arquivo(externo));
    assert_eq!(retrato(&runtime), esperado);
}

/* ---- A mesma pasta de backup guarda versões da 1.5.3 e da nova ---- */

/// Mesmo id nas duas pastas: a prévia e a restauração seguem a versão
/// escolhida, inclusive depois de uma queda no meio.
#[test]
fn restaura_a_versao_escolhida_quando_o_id_existe_nas_duas_pastas() {
    let raiz = tempfile::tempdir().unwrap();
    let runtime = raiz.path().join("runtime");
    let destino = raiz.path().join("backups");
    let id = "snap-20260105T000000000Z-abc153";
    let antiga = format!("snapshots/{id}");
    gravar(&runtime, "nota.txt", "viva");
    gravar(&runtime, "mesa-backup.json", &json!({"destination": destino.to_string_lossy()}).to_string());
    crate::copiacria::criar_backup_host(
        &runtime, id.to_string(), "2026-01-05T00:00:00.000Z".to_string(), "manual".to_string(),
        String::new(), "include".to_string(), Vec::new(),
    )
    .unwrap();
    let texto = "da 1.5.3";
    let pasta = destino.join("snapshots").join(id);
    gravar(&pasta, "data/nota.txt", texto);
    gravar(&pasta, "manifest.json", &json!({
        "format": 1, "id": id, "created": "2026-01-05T00:00:00.000Z", "deskVersion": "1.5.3",
        "host": {"node": "22.0.0"}, "runtime": {"path": "/sintetico/runtime"}, "materials": [],
        "counts": {"entries": 1, "bytes": texto.len()}, "policy": {"binaries": "include"},
        "entries": [{"path": "nota.txt", "kind": "live", "bytes": texto.len(), "sha256": sha256(texto)}],
    }).to_string());

    let nota = || fs::read_to_string(runtime.join("nota.txt")).unwrap();
    let preparar = |referencia: &str, plano: &str| {
        let feito = preparar_restauracao_host(&runtime, &destino, referencia, plano).unwrap();
        esquecer_plano_host(plano);
        assert_eq!(feito["snapshotId"], json!(referencia));
        ler_plano(&runtime, plano).unwrap().0
    };
    for (referencia, plano, esperado) in [
        (antiga.as_str(), "plan-1700000000001-abc153", "da 1.5.3"),
        (id, "plan-1700000000002-abc153", "viva"),
    ] {
        gravar(&runtime, "nota.txt", "depois do backup");
        let preparado = preparar(referencia, plano);
        aplicar_internos(&runtime, &preparado, plano, "auto", false).unwrap();
        assert_eq!(nota(), esperado, "{referencia}");
        let guardada = pre_dir(&runtime, plano).join("nota.txt");
        assert_eq!(fs::read_to_string(guardada).unwrap(), "depois do backup", "cópia de antes de restaurar");
    }

    gravar(&runtime, "nota.txt", "antes da queda");
    let plano = "plan-1700000000003-abc153";
    preparar(&antiga, plano);
    gravar(&pre_dir(&runtime, plano), "nota.txt", "antes da queda");
    gravar(&runtime, "nota.txt", texto);
    let diario = json!({"planId": plano, "snapshotId": antiga, "finished": false,
        "replaced": [{"path": "nota.txt"}], "created": []});
    fs::write(diario_arquivo(&runtime, plano), diario.to_string()).unwrap();
    let guardadas = retrato(&destino);
    assert_eq!(recuperar_no_boot(&runtime), Ok(1));
    assert_eq!(nota(), "antes da queda");
    assert_eq!(retrato(&destino), guardadas, "a queda não mexe em nenhuma das versões");
}
