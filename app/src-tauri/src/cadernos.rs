//! Limpeza única dos restos da biblioteca de cadernos (#50/#158/#159), porte
//! de `notebook-leftovers.cjs` da 1.5.3: grava `runtime/.limpeza-cadernos-feita`
//! e não repete; remove `runtime/notebook-ink/`, `runtime/ink-convert-bridge.json`,
//! `runtime/opencode-workspaces/notebook-ink/`, o plugin `MesaPagina` (só quando
//! o manifesto prova a instalação intacta da Mesa) e a área temporária
//! `.mesa-instalacao` ao lado dele. Nunca segue symlink; cada passo falha
//! sozinho e só entra no log, sem caminho pessoal.

use serde::Serialize;
use std::collections::BTreeMap;
use std::ffi::OsStr;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

const PLUGIN_NAME: &str = "MesaPagina";
const MANIFEST_NAME: &str = ".mesa-instalado.json";
const MARKER_NAME: &str = ".limpeza-cadernos-feita";
const STAGING_AREA_NAME: &str = ".mesa-instalacao";

#[derive(Debug, Serialize, PartialEq)]
pub struct ResultadoLimpeza {
    pub ran: bool,
    pub removed: Vec<String>,
    pub kept: Vec<String>,
}

#[derive(Debug, PartialEq)]
enum TipoEntrada {
    Missing,
    Symlink,
    Dir,
    File,
    Other,
}

fn tipo_entrada(caminho: &Path) -> Result<TipoEntrada, std::io::Error> {
    match fs::symlink_metadata(caminho) {
        Ok(info) => {
            let tipo = info.file_type();
            if tipo.is_symlink() {
                Ok(TipoEntrada::Symlink)
            } else if tipo.is_dir() {
                Ok(TipoEntrada::Dir)
            } else if tipo.is_file() {
                Ok(TipoEntrada::File)
            } else {
                Ok(TipoEntrada::Other)
            }
        }
        Err(erro) if erro.kind() == std::io::ErrorKind::NotFound => Ok(TipoEntrada::Missing),
        Err(erro) => Err(erro),
    }
}

fn codigo_erro(erro: &std::io::Error) -> String {
    erro.raw_os_error()
        .map(|codigo| format!("erro {codigo}"))
        .unwrap_or_else(|| format!("{:?}", erro.kind()))
}

fn nome_relativo_seguro(nome: &str) -> bool {
    if nome.is_empty() || nome == MANIFEST_NAME {
        return false;
    }
    let bytes = nome.as_bytes();
    if bytes.first() == Some(&b'/') || bytes.first() == Some(&b'\\')
        || (bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':')
    {
        return false;
    }
    nome.split(['/', '\\'])
        .all(|parte| !parte.is_empty() && parte != "." && parte != "..")
}

fn caminho_do_manifesto(dir: &Path, nome: &str) -> PathBuf {
    let mut alvo = dir.to_path_buf();
    for parte in nome.split(['/', '\\']).filter(|parte| !parte.is_empty()) {
        alvo.push(parte);
    }
    alvo
}

fn ler_manifesto(dir: &Path) -> Result<Option<BTreeMap<String, String>>, std::io::Error> {
    let arquivo = dir.join(MANIFEST_NAME);
    if tipo_entrada(&arquivo)? != TipoEntrada::File {
        return Ok(None);
    }
    let texto = match fs::read_to_string(&arquivo) {
        Ok(texto) => texto,
        Err(_) => return Ok(None),
    };
    let valor: serde_json::Value = match serde_json::from_str(&texto) {
        Ok(valor) => valor,
        Err(_) => return Ok(None),
    };
    let Some(objeto) = valor.as_object() else { return Ok(None); };
    if !objeto.get("version").is_some_and(|versao| versao.is_string()) {
        return Ok(None);
    }
    let Some(arquivos) = objeto.get("files").and_then(|files| files.as_object()) else { return Ok(None); };
    let mut hashes = BTreeMap::new();
    for (nome, hash) in arquivos {
        let Some(hash) = hash.as_str() else { return Ok(None); };
        if !nome_relativo_seguro(nome) {
            return Ok(None);
        }
        hashes.insert(nome.clone(), hash.to_string());
    }
    Ok(Some(hashes))
}

fn hashes_conferem(dir: &Path, arquivos: &BTreeMap<String, String>) -> Result<bool, std::io::Error> {
    for (nome, esperado) in arquivos {
        let arquivo = caminho_do_manifesto(dir, nome);
        if tipo_entrada(&arquivo)? != TipoEntrada::File {
            return Ok(false);
        }
        let bytes = fs::read(&arquivo)?;
        if crate::zipmin::sha256_hex(&bytes) != *esperado {
            return Ok(false);
        }
    }
    Ok(true)
}

fn sem_extras(dir: &Path, arquivos: &BTreeMap<String, String>) -> Result<bool, std::io::Error> {
    fn andar(dir: &Path, prefixo: &str, arquivos: &BTreeMap<String, String>) -> Result<bool, std::io::Error> {
        for entrada in fs::read_dir(dir)? {
            let entrada = entrada?;
            let nome = entrada.file_name().to_string_lossy().into_owned();
            let rel = if prefixo.is_empty() { nome } else { format!("{prefixo}/{nome}") };
            let tipo = entrada.file_type()?;
            if tipo.is_dir() {
                let pertence = arquivos.keys().any(|chave| chave.starts_with(&format!("{rel}/")));
                if !pertence || !andar(&entrada.path(), &rel, arquivos)? {
                    return Ok(false);
                }
                continue;
            }
            if rel == MANIFEST_NAME {
                continue;
            }
            if tipo.is_symlink() || !arquivos.contains_key(&rel) {
                return Ok(false);
            }
        }
        Ok(true)
    }
    andar(dir, "", arquivos)
}

fn veredito_plugin(dir: &Path) -> Result<&'static str, std::io::Error> {
    match tipo_entrada(dir)? {
        TipoEntrada::Missing => return Ok("missing"),
        TipoEntrada::Symlink => return Ok("symlink"),
        TipoEntrada::Dir => {}
        _ => return Ok("foreign"),
    }
    let Some(arquivos) = ler_manifesto(dir)? else { return Ok("foreign"); };
    if !hashes_conferem(dir, &arquivos)? {
        return Ok("modified");
    }
    if !sem_extras(dir, &arquivos)? {
        return Ok("modified");
    }
    Ok("ok")
}

fn tem_pai_symlink(raiz: &Path, alvo: &Path) -> bool {
    let Ok(relativo) = alvo.strip_prefix(raiz) else { return true; };
    let partes: Vec<_> = relativo.components().collect();
    if partes.is_empty() {
        return true;
    }
    let mut atual = raiz.to_path_buf();
    for parte in &partes[..partes.len() - 1] {
        atual.push(parte.as_os_str());
        match tipo_entrada(&atual) {
            Ok(TipoEntrada::Missing) => return false,
            Ok(TipoEntrada::Dir) => {}
            _ => return true,
        }
    }
    false
}

fn remover_sobra(
    raiz: &Path,
    rotulo: &str,
    alvo: &Path,
    anotar: &mut dyn FnMut(&str),
) -> Result<&'static str, std::io::Error> {
    if tem_pai_symlink(raiz, alvo) {
        anotar(&format!("{rotulo} mantido (symlink no caminho)"));
        return Ok("kept");
    }
    match tipo_entrada(alvo)? {
        TipoEntrada::Missing => return Ok("missing"),
        TipoEntrada::Symlink => {
            anotar(&format!("{rotulo} mantido (symlink)"));
            return Ok("kept");
        }
        TipoEntrada::Dir => fs::remove_dir_all(alvo)?,
        TipoEntrada::File | TipoEntrada::Other => fs::remove_file(alvo)?,
    }
    anotar(&format!("{rotulo} apagado"));
    Ok("removed")
}

fn limpar_plugin(plugin_dir: &Path, anotar: &mut dyn FnMut(&str)) -> Result<&'static str, std::io::Error> {
    let alvo = plugin_dir.join(PLUGIN_NAME);
    let veredito = veredito_plugin(&alvo)?;
    if veredito == "missing" {
        return Ok("missing");
    }
    let nome = plugin_dir.file_name().and_then(OsStr::to_str).unwrap_or("");
    let onde = format!("{PLUGIN_NAME} em {nome}");
    if veredito != "ok" {
        anotar(&format!("{onde} mantido ({veredito})"));
        return Ok("kept");
    }
    fs::remove_dir_all(&alvo)?;
    anotar(&format!("{onde} apagado"));
    Ok("removed")
}

fn gravar_marcador(runtime_dir: &Path, marcador: &Path) -> Result<(), std::io::Error> {
    fs::create_dir_all(runtime_dir)?;
    let mut opcoes = fs::OpenOptions::new();
    opcoes.create(true).write(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opcoes.mode(0o600);
    }
    let mut arquivo = opcoes.open(marcador)?;
    arquivo.write_all(b"ok\n")
}

pub fn limpar_sobras_cadernos(
    runtime_dir: &Path,
    plugin_dirs: &[PathBuf],
    log: &mut dyn FnMut(&str),
) -> ResultadoLimpeza {
    let mut removed = Vec::new();
    let mut kept = Vec::new();
    let mut anotar = |linha: &str| log(&format!("limpeza de cadernos: {linha}"));
    if runtime_dir.as_os_str().is_empty() {
        return ResultadoLimpeza { ran: false, removed, kept };
    }
    let marcador = runtime_dir.join(MARKER_NAME);
    match tipo_entrada(&marcador) {
        Ok(TipoEntrada::Missing) => {}
        Ok(_) => return ResultadoLimpeza { ran: false, removed, kept },
        Err(erro) => anotar(&format!("marcador não lido ({})", codigo_erro(&erro))),
    }
    let sobras = [
        ("notebook-ink", runtime_dir.join("notebook-ink")),
        ("ink-convert-bridge.json", runtime_dir.join("ink-convert-bridge.json")),
        ("opencode-workspaces/notebook-ink", runtime_dir.join("opencode-workspaces").join("notebook-ink")),
    ];
    for (rotulo, alvo) in &sobras {
        match remover_sobra(runtime_dir, rotulo, alvo, &mut anotar) {
            Ok("removed") => removed.push((*rotulo).to_string()),
            Ok("kept") => kept.push((*rotulo).to_string()),
            Ok(_) => {}
            Err(erro) => anotar(&format!("{rotulo} não apagado ({})", codigo_erro(&erro))),
        }
    }
    for plugin_dir in plugin_dirs {
        if plugin_dir.as_os_str().is_empty() {
            continue;
        }
        let nome = plugin_dir.file_name().and_then(OsStr::to_str).unwrap_or("");
        let rotulo = format!("{PLUGIN_NAME} em {nome}");
        match limpar_plugin(plugin_dir, &mut anotar) {
            Ok("removed") => removed.push(rotulo.clone()),
            Ok("kept") => kept.push(rotulo.clone()),
            Ok(_) => {}
            Err(erro) => anotar(&format!("{rotulo} não apagado ({})", codigo_erro(&erro))),
        }
        let Some(config_dir) = plugin_dir.parent() else { continue; };
        let rotulo_staging = format!("{STAGING_AREA_NAME} junto de {nome}");
        let alvo = config_dir.join(STAGING_AREA_NAME);
        match remover_sobra(config_dir, &rotulo_staging, &alvo, &mut anotar) {
            Ok("removed") => removed.push(rotulo_staging.clone()),
            Ok("kept") => kept.push(rotulo_staging.clone()),
            Ok(_) => {}
            Err(erro) => anotar(&format!("{rotulo_staging} não apagado ({})", codigo_erro(&erro))),
        }
    }
    if let Err(erro) = gravar_marcador(runtime_dir, &marcador) {
        anotar(&format!("marcador não gravado ({})", codigo_erro(&erro)));
    }
    ResultadoLimpeza { ran: true, removed, kept }
}

/// As pastas de plugins do Xournal++ por SO, como o instalador antigo
/// (`xournalPluginDirs` fiel): `XDG_CONFIG_HOME` absoluto vence; Windows usa
/// `LOCALAPPDATA`; o resto, `<home>/.config/xournalpp/plugins`.
pub fn xournal_plugin_dirs_de(
    plataforma: &str,
    xdg_config_home: Option<&OsStr>,
    local_app_data: Option<&OsStr>,
    home: Option<&OsStr>,
) -> Vec<PathBuf> {
    if let Some(xdg) = xdg_config_home {
        let caminho = Path::new(xdg);
        // `has_root` e nao `is_absolute`: o `path.isAbsolute` da fiel no win32 aceita "/xdg" sem letra de unidade
        // (achado no CI Windows 17/12, teste pastas_de_plugins_do_xournal_por_so); no Unix os dois coincidem.
        if caminho.has_root() {
            return vec![caminho.join("xournalpp").join("plugins")];
        }
    }
    if plataforma == "win32" || plataforma == "windows" {
        return local_app_data
            .filter(|valor| !valor.is_empty())
            .map(|local| vec![Path::new(local).join("xournalpp").join("plugins")])
            .unwrap_or_default();
    }
    home.filter(|valor| !valor.is_empty())
        .map(|casa| vec![Path::new(casa).join(".config").join("xournalpp").join("plugins")])
        .unwrap_or_default()
}

/// Em teste/prova/cópia isolada a limpeza não recebe pastas de plugin do
/// Xournal, como o `TEST_MODE` fiel (`main.cjs:90,165`). O porte reconhece
/// esse modo pelos sinais que o resto do código já usa: o
/// `SUMMA_NATIVO_SEM_REDE=1` da execução isolada de teste/prova
/// (`tutor.rs:383-389`, posto por `scripts/isolamento-captura.mjs:264-273`)
/// e a base da cópia isolada em `SUMMA_NATIVO_CASCA_DIR` não vazia
/// (`isolamento_webview.rs:55-78`, `lib.rs:205-226`).
fn em_teste_ou_copia_isolada(sem_rede: Option<&OsStr>, casca_dir: Option<&OsStr>) -> bool {
    if sem_rede == Some(OsStr::new("1")) {
        return true;
    }
    casca_dir.is_some_and(|dir| !dir.to_string_lossy().trim().is_empty())
}

fn xournal_plugin_dirs_do_ambiente() -> Vec<PathBuf> {
    let em_teste = em_teste_ou_copia_isolada(
        crate::prova_envs::sem_rede().then_some(OsStr::new("1")),
        std::env::var_os("SUMMA_NATIVO_CASCA_DIR").as_deref(),
    );
    if em_teste {
        return Vec::new();
    }
    xournal_plugin_dirs_de(
        std::env::consts::OS,
        std::env::var_os("XDG_CONFIG_HOME").as_deref(),
        std::env::var_os("LOCALAPPDATA").as_deref(),
        std::env::var_os("HOME").as_deref(),
    )
}

/// Limpa uma vez os restos da biblioteca de cadernos no boot (o
/// `cleanNotebookLeftovers` fiel de `main.cjs:165`). Nunca lança.
#[tauri::command(async)]
pub fn casca_cadernos_limpar() -> ResultadoLimpeza {
    let dir = crate::dir_casca();
    let config = crate::opencode_processo::arquivo_config(Path::new(&dir));
    let runtime = crate::opencode_processo::raiz_runtime(Path::new(&dir), &config);
    let plugins = xournal_plugin_dirs_do_ambiente();
    let mut log = |linha: &str| crate::desklog::anexar(&dir, "limpeza", linha);
    limpar_sobras_cadernos(&runtime, &plugins, &mut log)
}

#[cfg(test)]
#[path = "cadernos_testes.rs"]
mod testes_cadernos;
