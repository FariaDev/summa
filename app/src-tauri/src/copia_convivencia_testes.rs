//! A 1.5.3 e a nova dividem a pasta de backup escolhida pela pessoa. Cada uma
//! só pode criar e apagar as próprias versões; a nova também lê as da 1.5.3.
use super::fakes_backup::{FakeConfigGuardada, FakeDestinoBackup, FakeRuntimeBackup};
use super::*;

/// Versão como a 1.5.3 grava em `<destino>/snapshots/<id>`. `node` vazio é a
/// das compilações de teste da nova, que gravavam na mesma pasta.
fn versao_na_pasta_da_153(destino: &Path, id: &str, texto: &str, node: &str) -> PathBuf {
    let dir = destino.join("snapshots").join(id);
    fs::create_dir_all(dir.join("data")).unwrap();
    fs::write(dir.join("data/nota.txt"), texto).unwrap();
    let manifesto = json!({
        "format": 1, "id": id, "created": "2026-01-01T00:00:00.000Z", "reason": "manual", "label": "",
        "deskVersion": if node.is_empty() { "" } else { "1.5.3" },
        "host": {"platform": "sintetico", "node": node},
        "runtime": {"path": "/sintetico/runtime"}, "materials": [],
        "policy": {"binaries": "include"},
        "counts": {"entries": 1, "bytes": texto.len(), "excluded": 0, "skipped": 0},
        "entries": [{"path": "nota.txt", "kind": "live", "bytes": texto.len(),
            "sha256": crate::zipmin::sha256_hex(texto.as_bytes())}],
    });
    fs::write(dir.join("manifest.json"), manifesto.to_string()).unwrap();
    fs::write(dir.join("excluded.json"), r#"{"excluded":[],"warnings":[]}"#).unwrap();
    dir
}

fn criar_na_nova(runtime: &Path, id: &str) -> Result<Value, String> {
    crate::copiacria::criar_backup_host(
        runtime,
        id.to_string(),
        "2026-02-01T00:00:00.000Z".to_string(),
        "manual".to_string(),
        String::new(),
        "include".to_string(),
        Vec::new(),
    )
}

fn retrato(raiz: &Path) -> std::collections::BTreeMap<PathBuf, Vec<u8>> {
    let mut saida = std::collections::BTreeMap::new();
    let mut pilha = vec![raiz.to_path_buf()];
    while let Some(dir) = pilha.pop() {
        for item in fs::read_dir(&dir).into_iter().flatten().flatten() {
            if item.path().is_dir() {
                pilha.push(item.path());
            } else {
                saida.insert(item.path(), fs::read(item.path()).unwrap());
            }
        }
    }
    saida
}

fn id(dia: u32, sal: &str) -> String {
    format!("snap-202601{dia:02}T000000000Z-{sal}")
}

fn cenario() -> (FakeRuntimeBackup, FakeDestinoBackup) {
    let runtime = FakeRuntimeBackup::novo();
    let destino = FakeDestinoBackup::novo();
    FakeConfigGuardada::gravar(&runtime.caminho(), &destino.caminho());
    fs::write(runtime.caminho().join("nota.txt"), "da nova").unwrap();
    (runtime, destino)
}

/// As versões que a tela lista: `(snapshotId, daNova, appVersion)`.
fn listadas(destino: &Path) -> Vec<(String, bool, String)> {
    listar_versoes(destino)
        .iter()
        .map(|v| {
            (
                v["snapshotId"].as_str().unwrap().to_string(),
                v["daNova"].as_bool().unwrap_or(false),
                v["appVersion"].as_str().unwrap_or("").to_string(),
            )
        })
        .collect()
}

#[test]
fn poda_da_nova_nao_toca_nas_versoes_da_153() {
    let (runtime, destino) = cenario();
    for dia in 1..=3 {
        versao_na_pasta_da_153(&destino.caminho(), &id(dia, "aaaaaa"), "da 1.5.3", "22.0.0");
    }
    let da_153 = retrato(&destino.caminho().join("snapshots"));
    for dia in 11..=14 {
        let nova = id(dia, "bbbbbb");
        criar_na_nova(&runtime.caminho(), &nova).unwrap();
        podar_backup_host(&runtime.caminho(), 3, vec![nova]).unwrap();
    }
    assert_eq!(
        retrato(&destino.caminho().join("snapshots")),
        da_153,
        "a pasta que a 1.5.3 lista e poda fica como ela deixou"
    );
    let listadas = listadas(&destino.caminho());
    let novas: Vec<&str> = listadas.iter().filter(|v| v.1).map(|v| v.0.as_str()).collect();
    assert_eq!(novas, [id(14, "bbbbbb"), id(13, "bbbbbb"), id(12, "bbbbbb")]);
    let antigas: Vec<&str> = listadas.iter().filter(|v| !v.1).map(|v| v.2.as_str()).collect();
    assert_eq!(antigas, ["1.5.3"; 3]);
}

#[test]
fn mesmo_id_nas_duas_pastas_sao_duas_versoes() {
    let (runtime, destino) = cenario();
    let repetido = id(5, "cccccc");
    let da_153 = versao_na_pasta_da_153(&destino.caminho(), &repetido, "da 1.5.3", "22.0.0");
    criar_na_nova(&runtime.caminho(), &repetido).expect("id repetido noutra pasta não impede");

    let refs: Vec<String> = listadas(&destino.caminho()).into_iter().map(|v| v.0).collect();
    assert_eq!(refs, [repetido.clone(), format!("snapshots/{repetido}")]);
    assert_eq!(dir_versao(&destino.caminho(), &refs[1]).unwrap(), da_153);

    fs::write(da_153.join("data/nota.txt"), "estragada").unwrap();
    let conferir = |r: &str| conferir_versao(&dir_versao(&destino.caminho(), r).unwrap()).okay;
    assert!(conferir(&refs[0]), "a da nova está inteira");
    assert!(!conferir(&refs[1]), "a estragada é a da 1.5.3");

    let antes = retrato(&destino.caminho().join("snapshots"));
    let podadas = podar_backup_host(&runtime.caminho(), 0, Vec::new()).unwrap();
    assert_eq!(podadas["removed"], json!([repetido]));
    assert_eq!(retrato(&destino.caminho().join("snapshots")), antes);
    assert!(!dir_versao(&destino.caminho(), &refs[0]).unwrap().exists());
}

#[test]
fn versao_de_compilacao_de_teste_na_pasta_antiga_aparece_e_nao_e_podada() {
    let (runtime, destino) = cenario();
    let antiga = id(2, "dddddd");
    let dir = versao_na_pasta_da_153(&destino.caminho(), &antiga, "da nova antiga", "");
    criar_na_nova(&runtime.caminho(), &id(3, "dddddd")).unwrap();
    podar_backup_host(&runtime.caminho(), 1, Vec::new()).unwrap();
    assert!(conferir_versao(&dir).okay);
    assert_eq!(
        listadas(&destino.caminho())[1],
        (format!("snapshots/{antiga}"), true, String::new())
    );
}

#[test]
fn referencia_fora_do_formato_e_recusada() {
    let destino = Path::new("/sintetico");
    let bom = id(1, "abcdef");
    for ruim in [
        String::new(),
        "..".to_string(),
        "snapshots/..".to_string(),
        "snapshots/".to_string(),
        format!("snapshots/snapshots/{bom}"),
        format!("outra/{bom}"),
        format!("{bom}/.."),
    ] {
        assert!(dir_versao(destino, &ruim).is_err(), "{ruim:?}");
    }
}

/// Atalho no lugar da pasta da nova: o caminho real cai na pasta da 1.5.3.
#[cfg(unix)]
#[test]
fn poda_nao_segue_atalho_para_a_pasta_da_153() {
    let (runtime, destino) = cenario();
    versao_na_pasta_da_153(&destino.caminho(), &id(1, "eeeeee"), "da 1.5.3", "22.0.0");
    let antes = retrato(&destino.caminho().join("snapshots"));
    let propria = destino.caminho().join("Summa Nativo");
    fs::create_dir_all(&propria).unwrap();
    std::os::unix::fs::symlink(destino.caminho().join("snapshots"), propria.join("snapshots")).unwrap();
    let podadas = podar_backup_host(&runtime.caminho(), 0, Vec::new()).unwrap();
    assert_eq!(podadas["removed"], json!([]));
    assert_eq!(retrato(&destino.caminho().join("snapshots")), antes);
}

/// Queda no meio da criação: sobra só a pasta temporária dentro da pasta da
/// nova. Ela não vira versão, não conta na poda e não impede a seguinte.
#[test]
fn criacao_interrompida_nao_vira_versao_nem_custa_uma() {
    let (runtime, destino) = cenario();
    versao_na_pasta_da_153(&destino.caminho(), &id(1, "ffffff"), "da 1.5.3", "22.0.0");
    let da_153 = retrato(&destino.caminho().join("snapshots"));
    criar_na_nova(&runtime.caminho(), &id(2, "ffffff")).unwrap();
    let interrompida = snapshots_root(&destino.caminho()).join(format!(".tmp-{}", id(3, "ffffff")));
    fs::create_dir_all(interrompida.join("data")).unwrap();
    fs::write(interrompida.join("data/nota.txt"), "da no").unwrap();

    podar_backup_host(&runtime.caminho(), 1, Vec::new()).unwrap();
    let refs: Vec<String> = listadas(&destino.caminho()).into_iter().map(|v| v.0).collect();
    assert_eq!(refs, [id(2, "ffffff"), format!("snapshots/{}", id(1, "ffffff"))]);
    criar_na_nova(&runtime.caminho(), &id(3, "ffffff")).expect("a mesma versão pode ser refeita");
    assert_eq!(retrato(&destino.caminho().join("snapshots")), da_153);
}

/// Criação que falha não deixa resto nem mexe no que a 1.5.3 guardou.
#[test]
fn criacao_que_falha_deixa_a_pasta_da_153_como_estava() {
    let (runtime, destino) = cenario();
    versao_na_pasta_da_153(&destino.caminho(), &id(1, "abcabc"), "da 1.5.3", "22.0.0");
    fs::write(destino.caminho().join("Summa Nativo"), "arquivo no lugar da pasta").unwrap();
    let antes = retrato(&destino.caminho());
    criar_na_nova(&runtime.caminho(), &id(2, "abcabc")).unwrap_err();
    assert_eq!(retrato(&destino.caminho()), antes);
}

/// O backup de uma versão não pode adiar o automático da outra nem trocar o
/// "último backup" que ela mostra.
#[test]
fn status_de_uma_nao_aparece_na_outra() {
    let (runtime, destino) = cenario();
    let da_153 = r#"{"lastBackupAt":"2026-01-01T00:00:00.000Z","lastSnapshotId":"snap-153"}"#;
    fs::write(destino.caminho().join("ledger.json"), da_153).unwrap();
    assert_eq!(ler_status_backup_host(&runtime.caminho()).unwrap()["lastBackupAt"], json!(""));
    gravar_status_backup_host(&runtime.caminho(), json!({"lastBackupAt": "2026-02-02T00:00:00.000Z"})).unwrap();
    assert_eq!(
        ler_status_backup_host(&runtime.caminho()).unwrap()["lastBackupAt"],
        json!("2026-02-02T00:00:00.000Z")
    );
    assert_eq!(fs::read_to_string(destino.caminho().join("ledger.json")).unwrap(), da_153);
}
