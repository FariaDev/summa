//! Coleta da origem da migração: lista arquivos, links e pastas da
//! pasta efetiva da 1.5.3 com o retrato de cada origem (tamanho, data,
//! permissão, alvo do link) para conferir depois que nada mudou com a
//! 1.5.3 aberta durante a cópia. Qualquer erro de leitura da origem
//! aborta com o caminho na mensagem — nunca vira lista parcial.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use crate::migracao::ARQUIVOS_ESTUDO_LOJAS;

/// Retrato da origem no momento da coleta.
#[derive(Debug, Clone)]
pub struct MetaOrigem {
    pub tamanho: u64,
    pub modificado: Option<SystemTime>,
    #[cfg(unix)]
    pub modo: u32,
}

#[derive(Debug, Clone)]
pub struct EntradaCopia {
    pub origem: PathBuf,
    pub destino_rel: PathBuf,
    pub meta: MetaOrigem,
    /// Alvo do link simbólico, quando a entrada é um link (recriado
    /// sem seguir na cópia; nunca copiado por conteúdo).
    pub alvo_link: Option<PathBuf>,
}

pub struct Coleta {
    pub entradas: Vec<EntradaCopia>,
    pub pastas: Vec<PathBuf>,
    pub ignorados: Vec<String>,
}

/// Pastas do topo que nunca entram na cópia, por caminhada: perfil do
/// Chromium (`electron/`) nas duas raízes, cache de compilação na raiz
/// de Mesa, o binário baixado do OpenCode e os instaladores que a versão
/// anterior baixou para se atualizar, no runtime.
const IGNORAR_RAIZ_MESA: &[&str] = &["compile-cache", "electron"];
const IGNORAR_RAIZ_RUNTIME: &[&str] = &["electron", "opencode", "update-installer", "update-dmg"];

/// Travas conhecidas do app, por caminho exato no runtime. `.lock`
/// do aluno (ex.: `Cargo.lock` de matéria) é dado dele e copia.
/// O ledger do OpenCode fica de fora: lista servidores abertos pela
/// 1.5.3, e o porte só pode encerrar os que ele mesmo abriu.
const TRAVAS_DO_APP: &[&str] = &["update.lock", crate::opencode_orfaos::ARQUIVO_LEDGER];

/// Relativo do runtime → relativo no porte.
pub fn mapear_relativo_runtime(rel: &Path) -> PathBuf {
    let texto = rel.to_string_lossy().replace('\\', "/");
    if texto == "desk.json" { return PathBuf::from("estado.json"); }
    if ARQUIVOS_ESTUDO_LOJAS.iter().any(|n| texto == *n || texto.starts_with(&format!("{n}/"))) {
        return PathBuf::from("estudo").join(rel);
    }
    rel.to_path_buf()
}

fn erro_leitura(caminho: &Path, detalhe: &std::io::Error) -> String {
    format!("ler a pasta da versão anterior da Summa em {}; esperado caminho legível: {detalhe}", caminho.display())
}

/// Caminha `dir` (relativo a `rel_base`) coletando entradas. `raiz`
/// marca o topo da caminhada (regras de exclusão de topo valem ali).
fn caminhar(
    dir: &Path, rel_base: &Path, ignorar_topo: &[&str], pular: Option<&Path>,
    entradas: &mut Vec<EntradaCopia>, pastas: &mut Vec<PathBuf>, ignorados: &mut Vec<String>,
) -> Result<(), String> {
    let leitura = std::fs::read_dir(dir).map_err(|e| erro_leitura(dir, &e))?;
    for item in leitura {
        let entrada = item.map_err(|e| erro_leitura(dir, &e))?;
        let caminho = entrada.path();
        let rel = rel_base.join(entrada.file_name());
        let rotulo = rel.to_string_lossy().replace('\\', "/");
        let meta = std::fs::symlink_metadata(&caminho).map_err(|e| erro_leitura(&caminho, &e))?;
        let tipo = meta.file_type();
        if tipo.is_symlink() {
            let alvo = std::fs::read_link(&caminho).map_err(|e| erro_leitura(&caminho, &e))?;
            entradas.push(EntradaCopia {
                origem: caminho, destino_rel: rel,
                meta: MetaOrigem { tamanho: meta.len(), modificado: meta.modified().ok(),
                    #[cfg(unix)] modo: { use std::os::unix::fs::PermissionsExt; meta.permissions().mode() } },
                alvo_link: Some(alvo),
            });
        } else if tipo.is_dir() {
            let nome = entrada.file_name().to_string_lossy().into_owned();
            if rel_base.as_os_str().is_empty() && ignorar_topo.contains(&nome.as_str()) {
                ignorados.push(rotulo);
            } else if pular.is_some_and(|p| p == caminho.as_path()
                || crate::migracao_reescrita::mesmo_caminho(p, &caminho)) {
                // Subárvore do runtime dentro de Mesa: coletada à parte
                // (inclusive quando uma das grafias é link, ex.: /var).
            } else {
                pastas.push(rel.clone());
                caminhar(&caminho, &rel, &[], pular, entradas, pastas, ignorados)?;
            }
        } else if tipo.is_file() {
            if TRAVAS_DO_APP.contains(&rotulo.as_str()) {
                ignorados.push(rotulo);
            } else {
                entradas.push(EntradaCopia {
                    origem: caminho, destino_rel: rel,
                    meta: MetaOrigem { tamanho: meta.len(), modificado: meta.modified().ok(),
                        #[cfg(unix)] modo: { use std::os::unix::fs::PermissionsExt; meta.permissions().mode() } },
                    alvo_link: None,
                });
            }
        } else {
            ignorados.push(rotulo);
        }
    }
    Ok(())
}

/// Fusão por destino: o runtime vence a raiz de Mesa (versões velhas
/// do porte gravaram `estado.json`/`estudo/` na raiz de Mesa), menos
/// `config.json` e as cópias `config.*`, que são da raiz.
fn fundir(
    mesa: Vec<EntradaCopia>, runtime: Vec<EntradaCopia>,
) -> Vec<EntradaCopia> {
    let mut mapa: BTreeMap<String, EntradaCopia> = BTreeMap::new();
    let chave = |e: &EntradaCopia| e.destino_rel.to_string_lossy().replace('\\', "/");
    for e in mesa { mapa.insert(chave(&e), e); }
    for e in runtime {
        let k = chave(&e);
        let eh_config = k == "config.json" || k.starts_with("config.");
        if !(eh_config && mapa.contains_key(&k)) { mapa.insert(k, e); }
    }
    mapa.into_values().collect()
}

/// Coleta a pasta efetiva da 1.5.3: raiz de Mesa (sem a subárvore do
/// runtime quando ele mora dentro) + runtime, já com o mapa do porte.
pub fn coletar(mesa: &Path, runtime: &Path) -> Result<Coleta, String> {
    if crate::migracao_reescrita::mesmo_caminho(runtime, mesa) {
        let (mut entradas, mut pastas, mut ignorados) = (Vec::new(), Vec::new(), Vec::new());
        let mut crus = Vec::new();
        let mut ignorar = IGNORAR_RAIZ_MESA.to_vec();
        ignorar.push("opencode");
        caminhar(mesa, Path::new(""), &ignorar, None, &mut crus, &mut pastas, &mut ignorados)?;
        for e in crus {
            entradas.push(EntradaCopia {
                destino_rel: mapear_relativo_runtime(&e.destino_rel), ..e
            });
        }
        pastas.sort();
        return Ok(Coleta { entradas, pastas, ignorados });
    }
    let (mut da_mesa, mut pastas_mesa, mut ignorados) = (Vec::new(), Vec::new(), Vec::new());
    let runtime_dentro_mesa = runtime.starts_with(mesa)
        || crate::caminho::canonico(runtime).ok()
            .zip(crate::caminho::canonico(mesa).ok())
            .is_some_and(|(r, m)| r.starts_with(&m));
    let pular = if runtime_dentro_mesa { Some(runtime.to_path_buf()) } else { None };
    caminhar(mesa, Path::new(""), IGNORAR_RAIZ_MESA, pular.as_deref(),
        &mut da_mesa, &mut pastas_mesa, &mut ignorados)?;
    let (mut crus, mut pastas_rt) = (Vec::new(), Vec::new());
    caminhar(runtime, Path::new(""), IGNORAR_RAIZ_RUNTIME, None,
        &mut crus, &mut pastas_rt, &mut ignorados)?;
    for p in &pastas_rt { pastas_mesa.push(mapear_relativo_runtime(p)); }
    let do_runtime: Vec<EntradaCopia> = crus.into_iter().map(|e| EntradaCopia {
        destino_rel: mapear_relativo_runtime(&e.destino_rel), ..e
    }).collect();
    pastas_mesa.sort();
    pastas_mesa.dedup();
    Ok(Coleta { entradas: fundir(da_mesa, do_runtime), pastas: pastas_mesa, ignorados })
}

/// Confere que nenhuma origem mudou desde a coleta (tamanho, data e
/// alvo de link); devolve o caminho do primeiro arquivo divergente.
pub fn origem_alterada(entradas: &[EntradaCopia]) -> Option<String> {
    for e in entradas {
        let Ok(meta) = std::fs::symlink_metadata(&e.origem) else {
            return Some(e.origem.display().to_string());
        };
        if meta.len() != e.meta.tamanho { return Some(e.origem.display().to_string()); }
        if e.meta.modificado.is_some() && meta.modified().ok() != e.meta.modificado {
            return Some(e.origem.display().to_string());
        }
        if let Some(alvo) = &e.alvo_link {
            match std::fs::read_link(&e.origem) {
                Ok(atual) if &atual == alvo => {}
                _ => return Some(e.origem.display().to_string()),
            }
        }
    }
    None
}
