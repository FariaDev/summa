// B.11 R3: criação da versão de backup (backup-snapshot + backup-capture
// fiéis) — staging `.tmp-<id>`, cópia com hash antes/depois, inventário de
// binários excluídos, manifesto e excluded.json, rename final. Escrita
// confinada ao destino escolhido; runtime = dir isolada da casca.

use crate::copia::{
    assert_destino_fora_runtime, assert_runtime_eh_casca, eh_id_versao, gravar_atomico,
    realpath_tolerante, runtime_exclusion, snapshots_root, EXCLUDED_NAME, MANIFEST_NAME,
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Instant;

#[derive(Deserialize)]
pub struct CursoMaterial {
    pub id: String,
    #[serde(default)]
    pub name: String,
    pub path: String,
}

#[derive(Deserialize)]
pub struct OrigemExterna {
    pub r#ref: String,
    pub abs: String,
    #[serde(default = "padrao_resume")]
    pub resume: String,
}

fn padrao_resume() -> String {
    "transcript-only".to_string()
}

/// Matérias do host: as do `config.json` e as achadas no cofre. O renderer pode mostrar uma
/// lista em memória, mas ela não autoriza inclusão no backup (B1).
fn cursos_do_host(runtime: &Path) -> Vec<CursoMaterial> {
    let mut cursos = cursos_do_config_host(runtime);
    for achado in crate::config::cursos_so_do_cofre(&runtime.to_string_lossy()) {
        if !cursos.iter().any(|c| Path::new(&c.path) == Path::new(&achado.caminho)) {
            cursos.push(CursoMaterial { id: achado.id, name: achado.nome, path: achado.caminho });
        }
    }
    cursos
}

fn cursos_do_config_host(runtime: &Path) -> Vec<CursoMaterial> {
    crate::copia::ler_json_tolerante(&runtime.join("config.json"), 64 * 1024 * 1024)
        .and_then(|config| config.get("courses").and_then(Value::as_array).cloned())
        .unwrap_or_default()
        .iter()
        .filter_map(|curso| {
            let path = curso.get("path").and_then(Value::as_str)?.trim().to_string();
            if path.is_empty() {
                return None;
            }
            Some(CursoMaterial {
                id: curso.get("id").and_then(Value::as_str).unwrap_or("").to_string(),
                name: curso.get("name").and_then(Value::as_str).unwrap_or("").to_string(),
                path,
            })
        })
        .collect()
}

struct Fonte {
    origem: PathBuf,
    rel: String,
    kind: &'static str,
    curso_id: Option<String>,
    ref_externa: Option<String>,
    resume: Option<String>,
}

fn safe_course_dir(nome: &str) -> String {
    let limpo: String = nome
        .chars()
        .map(|c| if "\\/:*?\"<>|".contains(c) { '-' } else { c })
        .collect();
    let cortado = limpo.trim_end_matches('.').trim();
    if cortado.is_empty() {
        "materia".to_string()
    } else {
        cortado.to_string()
    }
}

fn nome_ordenado(leituras: Vec<fs::DirEntry>) -> Vec<fs::DirEntry> {
    let mut leituras = leituras;
    leituras.sort_by(|a, b| {
        a.file_name()
            .to_string_lossy()
            .cmp(&b.file_name().to_string_lossy())
    });
    leituras
}

fn caminhar(
    abs_dir: &Path,
    rel_base: &str,
    kind: &'static str,
    pular_dirs: &HashSet<String>,
    curso_id: Option<&str>,
    fontes: &mut Vec<Fonte>,
    excluidos: &mut Vec<Value>,
    avisos: &mut Vec<String>,
    excluir_raiz_config: bool,
) {
    let Ok(leituras) = fs::read_dir(abs_dir) else {
        avisos.push(format!(
            "não foi possível ler {}: diretório ilegível",
            if rel_base.is_empty() { "." } else { rel_base }
        ));
        return;
    };
    for entrada in nome_ordenado(leituras.flatten().collect()) {
        let nome = entrada.file_name().to_string_lossy().into_owned();
        let rel = if rel_base.is_empty() {
            nome.clone()
        } else {
            format!("{rel_base}/{nome}")
        };
        let abs = entrada.path();
        let Ok(tipo) = entrada.file_type() else { continue };
        if tipo.is_symlink() {
            excluidos.push(json!({"path": rel, "reason": "link simbólico (não segue)", "size": 0, "sha256": ""}));
            continue;
        }
        if tipo.is_dir() {
            if pular_dirs.contains(&nome) {
                continue;
            }
            if let Some(motivo) = runtime_exclusion(&format!("{rel}/x"), kind) {
                excluidos.push(json!({"path": rel, "reason": motivo, "size": 0, "sha256": ""}));
                continue;
            }
            caminhar(
                &abs,
                &rel,
                kind,
                pular_dirs,
                curso_id,
                fontes,
                excluidos,
                avisos,
                excluir_raiz_config,
            );
            continue;
        }
        if !tipo.is_file() {
            continue;
        }
        // Porte: config.json mora na raiz da casca mas é o arquivo externo
        // `mesa-config.json` (DECISÃO B.11-R3 nº 2); nunca entra como live.
        if excluir_raiz_config && rel == "config.json" {
            excluidos.push(json!({"path": rel, "reason": "configuração externa (mesa-config.json)", "size": 0, "sha256": ""}));
            continue;
        }
        if let Some(motivo) = runtime_exclusion(&rel, kind) {
            excluidos.push(json!({"path": rel, "reason": motivo, "size": 0, "sha256": ""}));
            continue;
        }
        fontes.push(Fonte {
            origem: abs,
            rel,
            kind,
            curso_id: curso_id.map(str::to_string),
            ref_externa: None,
            resume: None,
        });
    }
}

fn base_arquivo_unica(
    desejada: &str,
    semente: &str,
    usadas: &mut HashSet<String>,
) -> String {
    if usadas.insert(desejada.to_string()) {
        return desejada.to_string();
    }
    let stem = desejada.rsplit('/').next().unwrap_or(desejada);
    let prefixo = &desejada[..desejada.len() - stem.len()];
    let digest = crate::zipmin::sha256_hex(semente.as_bytes())[..6].to_string();
    let mut candidato = format!("{prefixo}{stem}-{digest}");
    let mut indice = 2;
    while usadas.contains(&candidato) {
        candidato = format!("{prefixo}{stem}-{digest}-{indice}");
        indice += 1;
    }
    usadas.insert(candidato.clone());
    candidato
}

fn montar_fontes(
    runtime: &Path,
    cursos: &[CursoMaterial],
    externos: &[OrigemExterna],
) -> (Vec<Fonte>, Vec<Value>, Vec<String>, Vec<Value>) {
    let mut fontes: Vec<Fonte> = Vec::new();
    let mut excluidos: Vec<Value> = Vec::new();
    let mut avisos: Vec<String> = Vec::new();
    let vazio: HashSet<String> = HashSet::new();
    caminhar(
        runtime,
        "",
        "live",
        &vazio,
        None,
        &mut fontes,
        &mut excluidos,
        &mut avisos,
        true,
    );

    let mut bases_usadas: HashSet<String> = HashSet::new();
    for fonte in &fontes {
        let partes: Vec<&str> = fonte.rel.split('/').collect();
        if partes.len() > 1 && partes[0] == "courses" {
            bases_usadas.insert(format!("courses/{}", partes[1]));
        }
    }
    let runtime_real = realpath_tolerante(runtime);
    let mut grupos: Vec<Value> = Vec::new();
    let pular_material: HashSet<String> = ["Sessions", "Sources", ".pi", "Assets"]
        .iter()
        .map(|s| s.to_string())
        .collect();
    for curso in cursos {
        if curso.path.trim().is_empty() {
            continue;
        }
        let abs_dir = PathBuf::from(&curso.path);
        if !abs_dir.exists() {
            avisos.push(format!("pasta da matéria não encontrada: {}", curso.path));
            continue;
        }
        let real_dir = realpath_tolerante(&abs_dir);
        if !real_dir.is_dir() {
            avisos.push(format!("pasta da matéria não é diretório: {}", curso.path));
            continue;
        }
        if real_dir == runtime_real || real_dir.starts_with(&runtime_real) {
            continue;
        }
        let curso_id = if !curso.id.is_empty() {
            curso.id.clone()
        } else {
            curso.name.clone()
        };
        if grupos.iter().any(|g| {
            g.get("courseId").and_then(Value::as_str) == Some(curso_id.as_str())
                && g.get("sourceReal").and_then(Value::as_str)
                    == Some(real_dir.to_string_lossy().as_ref())
        }) {
            continue;
        }
        let nome_base = if !curso.name.is_empty() {
            curso.name.clone()
        } else {
            curso_id.clone()
        };
        let base = base_arquivo_unica(
            &format!("courses/{}", safe_course_dir(&nome_base)),
            &curso_id,
            &mut bases_usadas,
        );
        grupos.push(json!({
            "courseId": curso_id,
            "name": nome_base,
            "archiveBase": base,
            "sourceDir": abs_dir.to_string_lossy(),
            "sourceReal": real_dir.to_string_lossy(),
        }));
        caminhar(
            &real_dir,
            &base,
            "material",
            &pular_material,
            Some(&curso_id),
            &mut fontes,
            &mut excluidos,
            &mut avisos,
            false,
        );
    }

    let mut refs_vistas: HashSet<String> = HashSet::new();
    for item in externos {
        if item.abs.trim().is_empty() {
            continue;
        }
        let abs = PathBuf::from(&item.abs);
        if !abs.exists() {
            avisos.push(format!("origem externa não encontrada: {}", item.abs));
            continue;
        }
        let referencia = if item.r#ref.is_empty() {
            abs.file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_default()
        } else {
            item.r#ref.clone()
        };
        if crate::zipmin::safe_rel_path(&referencia).is_none() || referencia.contains('/') {
            avisos.push(format!("referência externa inválida ({referencia})"));
            continue;
        }
        if !refs_vistas.insert(referencia.clone()) {
            avisos.push(format!("referência externa repetida, ignorada: {referencia}"));
            continue;
        }
        /* Restaurar deixa a cópia externa da versão em `<dados>/external/`, que a
           varredura também acha. O mesmo caminho duas vezes invalidava a versão
           seguinte ("hash diferente") e ela não restaurava; vale a origem viva. */
        let rel = format!("external/{referencia}");
        fontes.retain(|fonte| fonte.rel != rel);
        fontes.push(Fonte {
            rel,
            origem: abs,
            kind: "external",
            curso_id: None,
            resume: Some(item.resume.clone()),
            ref_externa: Some(referencia),
        });
    }
    (fontes, excluidos, avisos, grupos)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn casca_copia_criar(
    runtime: String,
    destino: Option<String>,
    versao_id: String,
    criado_iso: String,
    motivo: String,
    rotulo: String,
    binarios: String,
    externos: Vec<OrigemExterna>,
    cursos: Option<Vec<CursoMaterial>>,
) -> Result<Value, String> {
    let runtime_caminho = crate::copia::caminho_absoluto_texto(&runtime, "runtime")?;
    let runtime_real = assert_runtime_eh_casca(&runtime_caminho)?;
    crate::copia::fora_da_principal(move || {
        casca_copia_criar_host(
            &runtime_real,
            destino,
            versao_id,
            criado_iso,
            motivo,
            rotulo,
            binarios,
            externos,
            cursos,
        )
    })
    .await
}

/// Costura do comando IPC: `destino`, `cursos` e `externos` do renderer são
/// aceitos só na assinatura de compatibilidade e descartados. O destino vem de
/// `mesa-backup.json`, as matérias do `config.json` do host e a única origem
/// externa é o `config.json` da pasta de dados (B1).
#[allow(clippy::too_many_arguments)]
pub(crate) fn casca_copia_criar_host(
    runtime_real: &Path,
    destino: Option<String>,
    versao_id: String,
    criado_iso: String,
    motivo: String,
    rotulo: String,
    binarios: String,
    externos: Vec<OrigemExterna>,
    cursos: Option<Vec<CursoMaterial>>,
) -> Result<Value, String> {
    let _ignorados_do_renderer = (destino, cursos, externos);
    let externos = vec![OrigemExterna {
        r#ref: "mesa-config.json".to_string(),
        abs: runtime_real.join("config.json").to_string_lossy().into_owned(),
        resume: "preferences".to_string(),
    }];
    criar_backup_host(
        runtime_real,
        versao_id,
        criado_iso,
        motivo,
        rotulo,
        binarios,
        externos,
    )
}

pub(crate) fn criar_backup_host(
    runtime_real: &Path,
    versao_id: String,
    criado_iso: String,
    motivo: String,
    rotulo: String,
    binarios: String,
    externos: Vec<OrigemExterna>,
) -> Result<Value, String> {
    if !eh_id_versao(&versao_id) {
        return Err(format!("versão inválida: {versao_id}"));
    }
    let _trava = crate::copia::trava_backup();
    let destino_caminho = crate::copia::destino_backup_host(runtime_real)?;
    assert_destino_fora_runtime(runtime_real, &destino_caminho)?;
    let cursos = cursos_do_host(runtime_real);
    let raiz_versoes = snapshots_root(&destino_caminho);
    assert_destino_fora_runtime(runtime_real, &raiz_versoes)?;
    let dir_final = raiz_versoes.join(&versao_id);
    if dir_final.exists() {
        return Err(format!(
            "falha ao gravar a versão: versão já existe: {versao_id}"
        ));
    }
    fs::create_dir_all(&raiz_versoes)
        .map_err(|e| format!("falha ao gravar a versão: {e}"))?;
    let inicio = Instant::now();
    let (fontes, mut excluidos, mut avisos, grupos) =
        montar_fontes(runtime_real, &cursos, &externos);
    let incluir_binarios = binarios != "exclude";
    let mut mantidas: Vec<Fonte> = Vec::new();
    let mut binarios_fora: Vec<Fonte> = Vec::new();
    for fonte in fontes {
        if crate::copia::eh_binario_rel(&fonte.rel) && !incluir_binarios {
            binarios_fora.push(fonte);
        } else {
            mantidas.push(fonte);
        }
    }
    let staging = raiz_versoes.join(format!(".tmp-{versao_id}"));
    let _ = fs::remove_dir_all(&staging);
    let resultado = (|| -> Result<Value, String> {
        let data_dir = staging.join("data");
        fs::create_dir_all(&data_dir)
            .map_err(|e| format!("falha ao gravar a versão: {e}"))?;
        let mut entradas: Vec<Value> = Vec::new();
        let mut total_bytes: u64 = 0;
        let mut arquivos_grupo: Vec<(String, String, u64, String)> = Vec::new();
        for fonte in &mantidas {
            let destino_arq = crate::zipmin::join_under(&data_dir, &fonte.rel)?;
            match copiar_com_hash(&fonte.origem, &destino_arq) {
                Ok((sha, tamanho)) => {
                    total_bytes += tamanho;
                    let mut entrada = json!({
                        "path": fonte.rel,
                        "kind": fonte.kind,
                        "bytes": tamanho,
                        "sha256": sha,
                    });
                    if let Some(curso) = &fonte.curso_id {
                        entrada["courseId"] = json!(curso);
                        arquivos_grupo.push((
                            curso.clone(),
                            fonte.rel.clone(),
                            tamanho,
                            sha.clone(),
                        ));
                    }
                    if let Some(referencia) = &fonte.ref_externa {
                        entrada["externalRef"] = json!(referencia);
                        entrada["resume"] =
                            json!(fonte.resume.as_deref().unwrap_or("transcript-only"));
                    }
                    entradas.push(entrada);
                }
                /* Disco de destino cheio ou removido: parar aqui, senão a versão
                   incompleta passa por boa e a poda apaga uma completa. */
                Err(FalhaCopia::Destino(detalhe)) => return Err(format!("falha ao gravar a versão: {detalhe}")),
                Err(falha) => {
                    let _ = fs::remove_file(&destino_arq);
                    if let FalhaCopia::Origem(detalhe) = &falha {
                        avisos.push(format!("não foi possível ler {}: {detalhe}", fonte.rel));
                        excluidos.push(json!({"path": fonte.rel, "reason": format!("falha de leitura: {detalhe}"), "size": 0, "sha256": ""}));
                    } else {
                        avisos.push(format!(
                            "arquivo mudou durante a cópia e ficou fora: {}",
                            fonte.rel
                        ));
                        excluidos.push(json!({"path": fonte.rel, "reason": "mudou durante a cópia", "size": 0, "sha256": ""}));
                    }
                }
            }
        }
        let mut inventario_binarios: Vec<Value> = Vec::new();
        for fonte in &binarios_fora {
            match crate::zipmin::hash_arquivo(&fonte.origem) {
                Ok((sha, tamanho)) => {
                    let mut entrada = json!({
                        "path": fonte.rel,
                        "kind": fonte.kind,
                        "bytes": tamanho,
                        "sha256": sha,
                        "stored": false,
                        "reason": "binário excluído pela política",
                    });
                    if let Some(curso) = &fonte.curso_id {
                        entrada["courseId"] = json!(curso);
                    }
                    entradas.push(entrada);
                    inventario_binarios.push(json!({"path": fonte.rel, "bytes": tamanho, "sha256": sha}));
                }
                Err(detalhe) => {
                    avisos.push(format!("não foi possível inventariar {}: {detalhe}", fonte.rel));
                }
            }
        }
        entradas.sort_by(|a, b| {
            a.get("path")
                .and_then(Value::as_str)
                .unwrap_or("")
                .cmp(b.get("path").and_then(Value::as_str).unwrap_or(""))
        });
        let mut lista_excluidos = excluidos.clone();
        for item in &inventario_binarios {
            lista_excluidos.push(json!({
                "path": item.get("path"),
                "reason": "binário excluído pela política",
                "size": item.get("bytes"),
                "sha256": item.get("sha256"),
            }));
        }
        lista_excluidos.sort_by(|a, b| {
            a.get("path")
                .and_then(Value::as_str)
                .unwrap_or("")
                .cmp(b.get("path").and_then(Value::as_str).unwrap_or(""))
        });
        let guardadas: Vec<&Value> = entradas
            .iter()
            .filter(|e| e.get("stored").and_then(Value::as_bool) != Some(false))
            .collect();
        let mut grupos_com_files: Vec<Value> = Vec::new();
        for grupo in &grupos {
            let mut copia = grupo.clone();
            let base = grupo
                .get("archiveBase")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let arquivos: Vec<Value> = arquivos_grupo
                .iter()
                .filter(|(_, rel, _, _)| rel.starts_with(&format!("{base}/")))
                .map(|(_, rel, tamanho, sha)| {
                    let resto = rel[base.len() + 1..].to_string();
                    json!({"path": resto, "bytes": tamanho, "sha256": sha})
                })
                .collect();
            copia["files"] = json!(arquivos);
            grupos_com_files.push(copia);
        }
        let bytes_excluidos: u64 = lista_excluidos
            .iter()
            .filter_map(|e| e.get("size").and_then(Value::as_u64))
            .sum();
        let manifesto = json!({
            "format": crate::copia::FORMATO_VERSAO,
            "id": versao_id,
            "created": criado_iso,
            "reason": motivo,
            "label": rotulo,
            "deskVersion": "",
            "host": {"platform": std::env::consts::OS, "node": ""},
            "runtime": {"path": runtime_real.to_string_lossy()},
            "materials": grupos_com_files,
            "policy": {
                "binaries": if incluir_binarios { "include" } else { "exclude" },
                "excluded": lista_excluidos.len(),
                "excludedBytes": bytes_excluidos,
                "externalAllowlist": externos.len(),
            },
            "counts": {
                "entries": guardadas.len(),
                "bytes": total_bytes,
                "excluded": lista_excluidos.len(),
                "skipped": inventario_binarios.len(),
            },
            "entries": entradas,
        });
        gravar_atomico(
            &staging.join(MANIFEST_NAME),
            &format!("{}\n", serde_json::to_string_pretty(&manifesto).unwrap_or_default()),
            64 * 1024 * 1024,
        )?;
        gravar_atomico(
            &staging.join(EXCLUDED_NAME),
            &format!(
                "{}\n",
                serde_json::to_string_pretty(&json!({"excluded": lista_excluidos, "warnings": avisos}))
                    .unwrap_or_default()
            ),
            64 * 1024 * 1024,
        )?;
        crate::config::renomear_com_retry(&staging, &dir_final)
            .map_err(|e| format!("falha ao gravar a versão: {e}"))?;
        Ok(json!({
            "snapshotId": versao_id,
            "path": dir_final.to_string_lossy(),
            "created": criado_iso,
            "entries": guardadas.len(),
            "bytes": total_bytes,
            "excluded": lista_excluidos.len(),
            "skippedBinary": inventario_binarios.len(),
            "warnings": avisos,
            "ms": inicio.elapsed().as_millis() as u64,
            "manifest": manifesto,
        }))
    })();
    if resultado.is_err() {
        let _ = fs::remove_dir_all(&staging);
    }
    resultado
}

/// De que lado a cópia falhou: a origem fica fora com aviso, o destino derruba a versão.
#[derive(Debug)]
enum FalhaCopia {
    Origem(String),
    Destino(String),
    Mudou,
}

fn copiar_com_hash(origem: &Path, destino: &Path) -> Result<(String, u64), FalhaCopia> {
    let (hash1, tamanho1) = crate::zipmin::hash_arquivo(origem).map_err(FalhaCopia::Origem)?;
    if let Some(pai) = destino.parent() {
        fs::create_dir_all(pai)
            .map_err(|e| FalhaCopia::Destino(format!("não foi possível criar {}: {e}", pai.display())))?;
    }
    fs::copy(origem, destino).map_err(|e| {
        let detalhe = format!("não foi possível copiar {}: {e}", origem.display());
        /* A origem acabou de ser lida inteira; se ainda abre, quem falhou foi o destino. */
        if fs::File::open(origem).is_ok() { FalhaCopia::Destino(detalhe) } else { FalhaCopia::Origem(detalhe) }
    })?;
    let (hash2, tamanho2) = crate::zipmin::hash_arquivo(destino).map_err(FalhaCopia::Destino)?;
    if hash1 != hash2 || tamanho1 != tamanho2 {
        return Err(FalhaCopia::Mudou);
    }
    Ok((hash2, tamanho2))
}


#[cfg(test)]
mod testes {
    use super::*;
    use crate::copia::fakes_backup::{FakeConfigGuardada, FakeDestinoBackup, FakeRuntimeBackup};

    #[test]
    fn falha_no_destino_nao_se_confunde_com_falha_na_origem() {
        let base = std::env::temp_dir().join(format!("summa-copia-lado-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&base).unwrap();
        let origem = base.join("origem.json");
        fs::write(&origem, b"{}").unwrap();
        /* Um arquivo no lugar da pasta: o destino não aceita a cópia. */
        let tapado = base.join("tapado");
        fs::write(&tapado, b"x").unwrap();
        assert!(matches!(copiar_com_hash(&origem, &tapado.join("a.json")), Err(FalhaCopia::Destino(_))));
        assert!(matches!(copiar_com_hash(&base.join("nada.json"), &base.join("b.json")), Err(FalhaCopia::Origem(_))));
        assert!(copiar_com_hash(&origem, &base.join("c.json")).is_ok());
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn versao_criada_depois_de_restaurar_outra_continua_valida() {
        let runtime = FakeRuntimeBackup::novo();
        let destino = FakeDestinoBackup::novo();
        FakeConfigGuardada::gravar(&runtime.caminho(), &destino.caminho());
        let externa = runtime.caminho().join("external");
        fs::create_dir_all(&externa).unwrap();
        fs::write(externa.join("mesa-config.json"), "{\"daVersaoRestaurada\":true}").unwrap();
        let config = runtime.caminho().join("config-viva.json");
        fs::write(&config, "{\"viva\":1}").unwrap();
        let id = "snap-20260101T000000000Z-abc123";
        criar_backup_host(
            &runtime.caminho(), id.to_string(), "2026-01-01T00:00:00.000Z".to_string(),
            "manual".to_string(), String::new(), "include".to_string(),
            vec![OrigemExterna {
                abs: config.to_string_lossy().into_owned(),
                r#ref: "mesa-config.json".to_string(),
                resume: "preferences".to_string(),
            }],
        )
        .expect("criar");
        let versao = crate::copia::dir_versao(&destino.caminho(), id).unwrap();
        let conferida = crate::copia::conferir_versao(&versao);
        assert!(conferida.okay, "{:?}", conferida.erros);
        assert_eq!(fs::read_to_string(versao.join("data/external/mesa-config.json")).unwrap(), "{\"viva\":1}");
    }

    #[test]
    fn m9_criar_e_podar_esperam_a_operacao_em_curso() {
        use std::sync::mpsc;
        use std::time::Duration;

        let runtime = FakeRuntimeBackup::novo();
        let destino = FakeDestinoBackup::novo();
        FakeConfigGuardada::gravar(&runtime.caminho(), &destino.caminho());
        let trava = crate::copia::trava_backup();
        let (fim, terminou) = mpsc::channel();
        let dir = runtime.caminho();
        let fim_criar = fim.clone();
        let criar = std::thread::spawn(move || {
            criar_backup_host(
                &dir,
                "snap-20260101T000000000Z-abc123".to_string(),
                "2026-01-01T00:00:00.000Z".to_string(),
                "manual".to_string(),
                String::new(),
                "include".to_string(),
                Vec::new(),
            )
            .expect("criar");
            fim_criar.send("criar").unwrap();
        });
        let dir = runtime.caminho();
        let podar = std::thread::spawn(move || {
            crate::copia::podar_backup_host(&dir, 5, Vec::new()).expect("podar");
            fim.send("podar").unwrap();
        });
        let cedo = terminou.recv_timeout(Duration::from_millis(400));
        drop(trava);
        criar.join().unwrap();
        podar.join().unwrap();
        assert!(cedo.is_err(), "com outra operação em curso nada termina: {cedo:?}");
    }

    #[test]
    fn b1_caminho_externo_do_renderer_nao_entra_na_copia() {
        let runtime = FakeRuntimeBackup::novo();
        let destino = FakeDestinoBackup::novo();
        FakeConfigGuardada::gravar(&runtime.caminho(), &destino.caminho());
        fs::write(runtime.caminho().join("config.json"), "{}").unwrap();
        let fora = tempfile::tempdir().unwrap();
        fs::write(fora.path().join("segredo.txt"), "de fora").unwrap();
        let origem = |r: &str, abs: PathBuf| OrigemExterna {
            r#ref: r.to_string(),
            abs: abs.to_string_lossy().into_owned(),
            resume: "preferences".to_string(),
        };
        let criado = casca_copia_criar_host(
            &runtime.caminho(),
            None,
            "snap-20260101T000000000Z-abc123".to_string(),
            "2026-01-01T00:00:00.000Z".to_string(),
            "manual".to_string(),
            String::new(),
            "include".to_string(),
            vec![
                origem("segredo.txt", fora.path().join("segredo.txt")),
                origem("mesa-config.json", fora.path().join("segredo.txt")),
            ],
            None,
        )
        .unwrap();
        let entradas = criado["manifest"]["entries"].as_array().unwrap();
        let externas: Vec<(&str, u64)> = entradas
            .iter()
            .filter(|e| e["kind"] == "external")
            .map(|e| (e["path"].as_str().unwrap(), e["bytes"].as_u64().unwrap()))
            .collect();
        assert_eq!(externas, [("external/mesa-config.json", 2)], "só o config.json da pasta de dados");
    }

    #[test]
    fn backup_inclui_materia_achada_so_no_cofre_e_respeita_a_oculta() {
        let runtime = FakeRuntimeBackup::novo();
        let destino = FakeDestinoBackup::novo();
        FakeConfigGuardada::gravar(&runtime.caminho(), &destino.caminho());
        let cofre = tempfile::tempdir().expect("cofre fake");
        for nome in ["Achada", "Oculta", "Na Config"] {
            let pasta = cofre.path().join("Courses").join(nome);
            fs::create_dir_all(&pasta).unwrap();
            fs::write(pasta.join("_state.md"), "---\ncourse: x\n---\n").unwrap();
        }
        let na_config = cofre.path().join("Courses").join("Na Config");
        fs::write(
            runtime.caminho().join("config.json"),
            json!({
                "vaultPath": cofre.path().to_string_lossy(),
                "courses": [{"id": "Na Config", "name": "Na Config", "path": na_config.to_string_lossy()}],
                "hiddenCourses": [{"id": "Oculta", "path": ""}],
            }).to_string(),
        )
        .unwrap();
        let ids: Vec<String> = cursos_do_host(&runtime.caminho()).into_iter().map(|c| c.id).collect();
        assert_eq!(ids, ["Na Config", "Achada"]);
    }

    #[test]
    fn b1_criar_ignora_destino_do_renderer_e_usa_destino_guardado() {
        let runtime = FakeRuntimeBackup::novo();
        let destino = FakeDestinoBackup::novo();
        let destino_do_renderer = tempfile::tempdir().expect("destino maligno fake");
        let curso_host = tempfile::tempdir().expect("curso do host");
        let curso_do_renderer = tempfile::tempdir().expect("curso maligno fake");
        fs::write(curso_host.path().join("aula.txt"), "matéria do host\n").expect("aula host");
        fs::write(curso_do_renderer.path().join("segredo.txt"), "não pode entrar\n").expect("aula maligna");
        FakeConfigGuardada::gravar(&runtime.caminho(), &destino.caminho());
        fs::write(
            runtime.caminho().join("config.json"),
            serde_json::to_string_pretty(&json!({
                "courses": [{
                    "id": "curso-host",
                    "name": "Matéria do host",
                    "path": curso_host.path().to_string_lossy(),
                }]
            })).expect("config json"),
        )
        .expect("config host");
        fs::write(runtime.caminho().join("vivo.txt"), "estado vivo\n").expect("arquivo vivo");

        let versao_id = "snap-20260101T000000000Z-abc123".to_string();
        let criado = casca_copia_criar_host(
            &runtime.caminho(),
            Some(destino_do_renderer.path().to_string_lossy().into_owned()),
            versao_id,
            "2026-01-01T00:00:00.000Z".to_string(),
            "manual".to_string(),
            String::new(),
            "include".to_string(),
            vec![OrigemExterna {
                r#ref: "mesa-config.json".to_string(),
                abs: runtime.caminho().join("config.json").to_string_lossy().into_owned(),
                resume: "preferences".to_string(),
            }],
            Some(vec![CursoMaterial {
                id: "curso-renderer".to_string(),
                name: "Curso do renderer".to_string(),
                path: curso_do_renderer.path().to_string_lossy().into_owned(),
            }]),
        )
        .expect("backup host-owned");

        let caminho = criado.get("path").and_then(Value::as_str).unwrap_or("");
        let raiz_destino = destino.caminho().to_string_lossy().into_owned();
        let raiz_renderer = destino_do_renderer.path().to_string_lossy().into_owned();
        assert!(
            caminho.starts_with(raiz_destino.as_str()),
            "a cópia vai para o destino guardado: {caminho}"
        );
        assert!(
            !caminho.starts_with(raiz_renderer.as_str()),
            "o destino inventado pelo renderer é ignorado: {caminho}"
        );
        let manifesto = criado.get("manifest").expect("manifesto");
        let materiais = manifesto
            .get("materials")
            .and_then(Value::as_array)
            .expect("materials no manifesto");
        assert_eq!(materiais.len(), 1, "a única matéria copiada é a do config.json do host");
        assert_eq!(
            materiais[0].get("courseId").and_then(Value::as_str),
            Some("curso-host")
        );
        let entradas = manifesto
            .get("entries")
            .and_then(Value::as_array)
            .expect("entries no manifesto");
        assert!(
            entradas.iter().any(|entrada| {
                entrada.get("path").and_then(Value::as_str)
                    == Some("courses/Matéria do host/aula.txt")
            }),
            "a matéria do host entra no snapshot: {entradas:?}"
        );
        assert!(
            entradas.iter().all(|entrada| {
                let rel = entrada.get("path").and_then(Value::as_str).unwrap_or("");
                !rel.contains("segredo") && !rel.contains("Curso do renderer")
            }),
            "o curso inventado pelo renderer não entra no snapshot: {entradas:?}"
        );
    }
}
