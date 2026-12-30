//! Configurações da casca (B.6): o `config.json` isolado que a tela de
//! Configurações lê e grava, os favoritos do navegador, a listagem de PDFs
//! da matéria, o host da primeira abertura e os gestos de janela do shim
//! (título, zoom, selo, link externo e diálogo nativo de arquivo).
//!
//! Espelha os hosts fiéis da 1.5.3 (`desk/config.cjs`, `desk/bookmarks.cjs`,
//! `desk/courses.cjs`, `desk/first-run.cjs`, `desk/executable-host.cjs` e o
//! gesto de título de `desk/src/state.mjs`): aqui mora só o disco e o
//! sistema; a forma do config e a decisão de tela seguem no renderer/shim.

use serde::Serialize;
use serde_json::Value;
use std::cmp::Ordering;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

/// Teto do `config.json`/`bookmarks.json` gravados pelo shim (1 MB).
const MAX_JSON_BYTES: usize = 1_000_000;
/// Teto de arquivos visitados ao varrer a pasta de uma matéria.
const MAX_VARREDURA: usize = 20_000;

/// Contador dos temporários únicos de `gravar_atomico`: com pid e relógio
/// compõem o sufixo único do `atomicWrite` fiel (`json-file.cjs:42`) — nome
/// de temporário fixo colide quando duas gravações se cruzam.
static TEMPORARIO_CONTADOR: std::sync::atomic::AtomicU64 =
    std::sync::atomic::AtomicU64::new(0);

/// Erro interno da escrita atômica: a mensagem de sempre e o código do SO no
/// formato do `error.code` do Node (ENOSPC/EACCES/...), para o log fiel.
#[derive(Debug)]
struct ErroAtomico {
    mensagem: String,
    codigo: String,
}

/// Código no estilo Node para o erro de I/O (o `error.code` que a 1.5.3 loga).
fn codigo_erro_io(erro: &std::io::Error) -> String {
    if let Some(codigo) = erro.raw_os_error() {
        #[cfg(unix)]
        let mapeado = match codigo {
            1 => "EPERM",
            2 => "ENOENT",
            13 => "EACCES",
            16 => "EBUSY",
            17 => "EEXIST",
            20 => "ENOTDIR",
            21 => "EISDIR",
            28 => "ENOSPC",
            30 => "EROFS",
            _ => "",
        };
        #[cfg(windows)]
        let mapeado = match codigo {
            2 | 3 => "ENOENT",
            5 => "EACCES",
            19 => "EROFS",
            32 | 33 => "EBUSY",
            39 | 112 => "ENOSPC",
            80 | 183 => "EEXIST",
            267 => "ENOTDIR",
            _ => "",
        };
        #[cfg(not(any(unix, windows)))]
        let mapeado = "";
        if !mapeado.is_empty() {
            return mapeado.to_string();
        }
    }
    match erro.kind() {
        std::io::ErrorKind::NotFound => "ENOENT",
        std::io::ErrorKind::PermissionDenied => "EACCES",
        std::io::ErrorKind::AlreadyExists => "EEXIST",
        std::io::ErrorKind::InvalidInput => "EINVAL",
        _ => "",
    }
    .to_string()
}

/// Grava `bytes` em `caminho` por temporário vizinho único + rename
/// (atômico no mesmo volume), como o `atomicWrite` da 1.5.3
/// (`json-file.cjs:38`): cria a pasta pai, descarrega o temporário
/// (escrita + fsync) e renomeia; quem lê o destino nunca vê o arquivo
/// pela metade. Falha no meio limpa o temporário e preserva o destino.
pub fn gravar_atomico(caminho: &Path, bytes: &[u8]) -> Result<(), String> {
    gravar_atomico_detalhado(caminho, bytes, false).map_err(|erro| erro.mensagem)
}

pub(crate) fn gravar_atomico_privado(caminho: &Path, bytes: &[u8]) -> Result<(), String> {
    gravar_atomico_detalhado(caminho, bytes, true).map_err(|erro| erro.mensagem)
}

fn gravar_atomico_detalhado(caminho: &Path, bytes: &[u8], privado: bool) -> Result<(), ErroAtomico> {
    gravar_atomico_costura(
        caminho,
        bytes,
        privado,
        &|arquivo, dados| {
            arquivo.write_all(dados)?;
            arquivo.sync_all()
        },
        &|de, para| renomear_com_retry(de, para),
    )
}

/// Costura do `gravar_atomico` para injetar falha de escrita/rename sem
/// depender da plataforma: em produção escreve+sincroniza de verdade e
/// renomeia com o retry do Windows; nos testes simula disco cheio ou
/// rename recusado e observa que o destino antigo fica intacto.
fn gravar_atomico_costura(
    caminho: &Path,
    bytes: &[u8],
    privado: bool,
    escrever: &dyn Fn(&mut std::fs::File, &[u8]) -> Result<(), std::io::Error>,
    renomear: &dyn Fn(&Path, &Path) -> Result<(), std::io::Error>,
) -> Result<(), ErroAtomico> {
    if let Some(pai) = caminho.parent() {
        if !pai.as_os_str().is_empty() {
            std::fs::create_dir_all(pai).map_err(|e| ErroAtomico {
                codigo: codigo_erro_io(&e),
                mensagem: format!(
                    "gravar_atomico: recebido caminho {:?}; esperado criar a pasta pai {:?}: {e}",
                    caminho.display(),
                    pai.display()
                ),
            })?;
        }
    }
    let numero = TEMPORARIO_CONTADOR.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let temporario = PathBuf::from(format!(
        "{}.tmp-{}-{nanos}-{numero}",
        caminho.display(),
        std::process::id()
    ));
    let resultado = gravar_temporario(&temporario, caminho, bytes, privado, escrever, renomear);
    if resultado.is_err() {
        let _ = std::fs::remove_file(&temporario);
    }
    resultado
}

/// Tentativas do rename no Windows antes de desistir, e espera base entre
/// elas (a fiel repete até 8× esperando 50ms × tentativa,
/// `renameWithWindowsRetry` em `json-file.cjs:96-110`).
const RENAME_WINDOWS_TENTATIVAS: u32 = 8;
const RENAME_WINDOWS_ESPERA_MS: u64 = 50;

/// Erro transitório de rename no Windows: antivírus/indexador segurando o
/// arquivo vira `PermissionDenied` (o `EPERM`/`EACCES` do Node) ou os
/// códigos `ERROR_ACCESS_DENIED` (5), `ERROR_SHARING_VIOLATION` (32) e
/// `ERROR_LOCK_VIOLATION` (33) — os `EACCES`/`EBUSY` fiéis.
fn erro_transitorio_windows(erro: &std::io::Error) -> bool {
    erro.kind() == std::io::ErrorKind::PermissionDenied
        || matches!(erro.raw_os_error(), Some(5 | 32 | 33))
}

/// Renomeia com o retry do Windows da fiel (`json-file.cjs:96-110`): fora
/// do Windows, ou com erro permanente, o erro sobe na primeira tentativa.
pub(crate) fn renomear_com_retry(de: &Path, para: &Path) -> Result<(), std::io::Error> {
    renomear_com_retry_costura(
        de,
        para,
        cfg!(target_os = "windows"),
        &|a, b| std::fs::rename(a, b),
        &|d| std::thread::sleep(d),
    )
}

fn renomear_com_retry_costura(
    de: &Path,
    para: &Path,
    eh_windows: bool,
    renomear: &dyn Fn(&Path, &Path) -> Result<(), std::io::Error>,
    esperar: &dyn Fn(Duration),
) -> Result<(), std::io::Error> {
    let mut tentativa: u32 = 0;
    loop {
        tentativa += 1;
        match renomear(de, para) {
            Ok(()) => return Ok(()),
            Err(erro) => {
                let repete = eh_windows
                    && erro_transitorio_windows(&erro)
                    && tentativa < RENAME_WINDOWS_TENTATIVAS;
                if !repete {
                    return Err(erro);
                }
                esperar(Duration::from_millis(RENAME_WINDOWS_ESPERA_MS * u64::from(tentativa)));
            }
        }
    }
}

/// Tentativas e espera base da leitura com retry no Windows: os mesmos
/// tetos do rename fiel (`json-file.cjs:83-85`), porque é o mesmo
/// culpado — antivírus/indexador segurando o arquivo durante a troca
/// atômica, agora pegando o leitor em vez do escritor (visto na CI do
/// Windows: `Access is denied` em `read_to_string` durante o rename).
const LEITURA_WINDOWS_TENTATIVAS: u32 = 8;
const LEITURA_WINDOWS_ESPERA_MS: u64 = 50;

/// Lê repetindo só o erro transitório do Windows (`PermissionDenied` /
/// 5, 32, 33), com espera crescente de 50ms × tentativa até o teto.
/// Fora do Windows, ou com erro permanente (`NotFound`, UTF-8 inválido),
/// o erro sobe na primeira tentativa; esgotadas as tentativas, sobe o
/// erro real da última — nunca um conteúdo vazio/default, que o
/// chamador poderia regravar por cima do arquivo bom.
pub(crate) fn ler_com_retry_costura<T>(
    eh_windows: bool,
    ler: &dyn Fn() -> Result<T, std::io::Error>,
    dormir: &dyn Fn(Duration),
) -> Result<T, std::io::Error> {
    let mut tentativa: u32 = 0;
    loop {
        tentativa += 1;
        match ler() {
            Ok(valor) => return Ok(valor),
            Err(erro) => {
                let repete = eh_windows
                    && erro_transitorio_windows(&erro)
                    && tentativa < LEITURA_WINDOWS_TENTATIVAS;
                if !repete {
                    return Err(erro);
                }
                dormir(Duration::from_millis(LEITURA_WINDOWS_ESPERA_MS * u64::from(tentativa)));
            }
        }
    }
}

/// Bytes de `caminho` com o retry de leitura do Windows (ver
/// `ler_com_retry_costura`).
pub(crate) fn ler_bytes_com_retry(caminho: &Path) -> Result<Vec<u8>, std::io::Error> {
    ler_com_retry_costura(
        cfg!(target_os = "windows"),
        &|| std::fs::read(caminho),
        &|d| std::thread::sleep(d),
    )
}

/// Texto de `caminho` com o retry de leitura do Windows (ver
/// `ler_com_retry_costura`).
pub(crate) fn ler_texto_com_retry(caminho: &Path) -> Result<String, std::io::Error> {
    ler_com_retry_costura(
        cfg!(target_os = "windows"),
        &|| std::fs::read_to_string(caminho),
        &|d| std::thread::sleep(d),
    )
}

/// O miolo de `gravar_atomico`: escreve o temporário vizinho, descarrega e
/// renomeia por cima do destino (com o retry do Windows da fiel),
/// descarregando a pasta em seguida (onde a plataforma permite — o
/// `fsyncDirBestEffort` fiel).
fn gravar_temporario(
    temporario: &Path,
    caminho: &Path,
    bytes: &[u8],
    _privado: bool,
    escrever: &dyn Fn(&mut std::fs::File, &[u8]) -> Result<(), std::io::Error>,
    renomear: &dyn Fn(&Path, &Path) -> Result<(), std::io::Error>,
) -> Result<(), ErroAtomico> {
    let mut opcoes = std::fs::OpenOptions::new();
    opcoes.write(true).create_new(true);
    #[cfg(unix)]
    if _privado {
        use std::os::unix::fs::OpenOptionsExt;
        opcoes.mode(0o600);
    }
    let mut arquivo = opcoes
        .open(temporario)
        .map_err(|e| ErroAtomico {
            codigo: codigo_erro_io(&e),
            mensagem: format!(
                "gravar_atomico: recebido caminho {:?} ({} bytes); esperado criar temporário {:?}: {e}",
                caminho.display(),
                bytes.len(),
                temporario.display()
            ),
        })?;
    escrever(&mut arquivo, bytes).map_err(|e| ErroAtomico {
        codigo: codigo_erro_io(&e),
        mensagem: format!(
            "gravar_atomico: recebido caminho {:?} ({} bytes); esperado gravar e sincronizar {:?}: {e}",
            caminho.display(),
            bytes.len(),
            temporario.display()
        ),
    })?;
    drop(arquivo);
    renomear(temporario, caminho).map_err(|e| ErroAtomico {
        codigo: codigo_erro_io(&e),
        mensagem: format!(
            "gravar_atomico: recebido temporário {:?}; esperado rename para {:?}: {e}",
            temporario.display(),
            caminho.display()
        ),
    })?;
    if let Some(pai) = caminho.parent() {
        if let Ok(pasta) = std::fs::File::open(pai) {
            let _ = pasta.sync_all();
        }
    }
    Ok(())
}

/// Lê um JSON de objeto de `caminho`; ausente ou inválido vale `None`.
fn ler_json_objeto(caminho: &Path) -> Option<Value> {
    let texto = ler_texto_com_retry(caminho).ok()?;
    serde_json::from_str::<Value>(crate::config_corrompida::sem_bom(&texto))
        .ok()
        .filter(|v| v.is_object())
}

/// Valida um JSON de objeto recebido do shim antes de gravar.
fn validar_json_objeto(texto: &str, comando: &str) -> Result<Value, String> {
    if texto.len() > MAX_JSON_BYTES {
        return Err(format!(
            "{comando}: recebido JSON de {} bytes; esperado no máximo {MAX_JSON_BYTES} bytes.",
            texto.len()
        ));
    }
    let valor: Value = serde_json::from_str(texto).map_err(|e| {
        format!("{comando}: recebido JSON inválido ({e}); esperado um objeto JSON.")
    })?;
    if !valor.is_object() {
        return Err(format!(
            "{comando}: recebido JSON que não é objeto; esperado um objeto JSON."
        ));
    }
    Ok(valor)
}

/// `config.json` da pasta isolada (o arquivo que a 1.5.3 guarda no
/// `configDir` e aqui mora no `SUMMA_NATIVO_CASCA_DIR`, nunca o real).
fn caminho_config(dir: &str) -> std::path::PathBuf {
    Path::new(dir).join("config.json")
}

/// O `config.json` isolado já parseado, para os comandos que resolvem um
/// executável fora da tela de Configurações.
pub(crate) fn config_json_do_dir(dir: &str) -> Option<Value> {
    ler_json_objeto(&caminho_config(dir))
}

/// Matéria resolvida pelo host: id pedido, nome de exibição (config/descoberta
/// com os rótulos padrão da 1.5.3) e pasta no disco.
pub(crate) struct CursoResolvido {
    pub id: String,
    pub nome: String,
    pub caminho: String,
}

fn rotulo_padrao_curso(id: &str) -> Option<&'static str> {
    match id {
        "Calculus I" => Some("Cálculo I"),
        "Discrete Math" => Some("Matemática Discreta"),
        "Physics I" => Some("Física I"),
        "Algorithms II" => Some("Algoritmos II"),
        _ => None,
    }
}

/// Uma linha de `courses` normalizada como o `normalizarMateriaConfig` do
/// renderer (`casca-real/config-shim.mjs:210-224`): só existe com `path`
/// texto não vazio; `id` aparado ou, sem `id`, o slug do basename (NFD sem
/// marcas U+0300–U+036F, minúsculo, não `[a-z0-9]` → `-`, vazio → `curso`);
/// `name` aparado ou o próprio `id`. Guarda também se o `id` foi derivado e o
/// basename cru do path para o alias legado do host.
struct CursoConfigNormalizado {
    id: String,
    nome: String,
    caminho: String,
    id_derivado: bool,
    basename_cru: String,
}

/// O basename que a normalização de matéria usa no slug: último
/// componente do caminho, aceitando os separadores `/` e `\` (caminhos
/// nativos do Windows; caminho já aparado). Barra final devolve vazio,
/// como o `split('/').pop()` do renderer.
fn basename_do_slug_renderer(caminho: &str) -> &str {
    caminho.rsplit(|c| c == '/' || c == '\\').next().unwrap_or("")
}

/// O slug de `normalizarMateriaConfig` (`config-shim.mjs:217-219`):
/// `base.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/// .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')`.
fn slug_do_renderer(base: &str) -> String {
    use icu_normalizer::DecomposingNormalizerBorrowed;
    let decomposto = DecomposingNormalizerBorrowed::new_nfd()
        .normalize(base)
        .into_owned();
    let sem_marcas = decomposto
        .chars()
        .filter(|c| !('\u{0300}'..='\u{036f}').contains(c))
        .collect::<String>()
        .to_lowercase();
    let mut saida = String::new();
    let mut separador = false;
    for c in sem_marcas.chars() {
        if c.is_ascii_lowercase() || c.is_ascii_digit() {
            saida.push(c);
            separador = false;
        } else if !saida.is_empty() && !separador {
            saida.push('-');
            separador = true;
        }
    }
    while saida.ends_with('-') {
        saida.pop();
    }
    saida
}

/// As linhas de `courses` na ordem do `normalizarConfig` (`config-shim.mjs:503-512`):
/// normaliza cada uma e deduplica mantendo a PRIMEIRA ocorrência por `id`
/// (inclusive uma primeira stale; não pula para uma segunda existente). O
/// rótulo/nome também é o da primeira linha efetiva, nunca `.last()`.
fn cursos_normalizados_da_config(config: &Value) -> Vec<CursoConfigNormalizado> {
    let mut normalizados: Vec<CursoConfigNormalizado> = Vec::new();
    let Some(cursos) = config.get("courses").and_then(Value::as_array) else {
        return normalizados;
    };
    for bruto in cursos {
        let Some(registro) = bruto.as_object() else {
            continue;
        };
        let caminho = match registro.get("path") {
            Some(Value::String(texto)) => texto.trim(),
            _ => "",
        };
        if caminho.is_empty() {
            continue;
        }
        let nome_informado = match registro.get("name") {
            Some(Value::String(texto)) => texto.trim(),
            _ => "",
        };
        let id_informado = match registro.get("id") {
            Some(Value::String(texto)) => texto.trim(),
            _ => "",
        };
        let (id, id_derivado) = if id_informado.is_empty() {
            let slug = slug_do_renderer(basename_do_slug_renderer(caminho));
            let slug = if slug.is_empty() { "curso".to_string() } else { slug };
            (slug, true)
        } else {
            (id_informado.to_string(), false)
        };
        if normalizados.iter().any(|curso| curso.id == id) {
            continue;
        }
        let nome = if nome_informado.is_empty() {
            id.clone()
        } else {
            nome_informado.to_string()
        };
        normalizados.push(CursoConfigNormalizado {
            id,
            nome,
            caminho: caminho.to_string(),
            id_derivado,
            basename_cru: basename_caminho_config(caminho),
        });
    }
    normalizados
}

pub(crate) fn curso_do_dir(dir: &str, course_id: &str) -> Option<CursoResolvido> {
    let config = ler_json_objeto(&caminho_config(dir))?;
    if course_id.is_empty() {
        return None;
    }
    /* Config explícito continua vencendo (inclusive uma oculta), mas só a
       linha cuja pasta existe hoje, como o filtro `fs.existsSync(c.path)` do
       `mergeCourses`/`cursosVisiveisConfig` (1.5.3/renderer): entrada stale
       não sombreia a matéria descoberta no cofre. A lista é normalizada e
       deduplicada como o `normalizarConfig` do renderer (primeira ocorrência
       por id vence; `id` aparado ou slug do basename). */
    let cursos = cursos_normalizados_da_config(&config);
    let id_exato = cursos.iter().find(|curso| curso.id == course_id);
    if let Some(curso) = id_exato {
        if Path::new(&curso.caminho).exists() {
            return Some(CursoResolvido {
                id: course_id.to_string(),
                nome: curso.nome.clone(),
                caminho: curso.caminho.clone(),
            });
        }
    }
    /* Alias legado do host (testes/F4 anteriores): linha sem `id` cujo
       basename cru do path é o id pedido. Fica depois da descoberta para não
       roubar o id de uma pasta do cofre; é derivado do mesmo path, não amplia
       a fronteira de aceitação. */
    let alias_legado = if id_exato.is_none() {
        cursos.iter().find(|curso| {
            curso.id_derivado
                && !curso.basename_cru.is_empty()
                && curso.basename_cru == course_id
        })
    } else {
        None
    };
    /* Matéria só descoberta no cofre: sempre pelo `vaultPath` da config
       gravada; o id tem de ser IGUAL ao nome que a descoberta devolveu (nunca
       junta o id recebido ao caminho). */
    if let Some(vault) = vault_path_do_config(Some(&config)) {
        let descoberta = descobrir_cursos_no_vault(Some(&vault));
        if descoberta.erro.is_none() {
            if let Some(nome_pasta) = descoberta
                .cursos
                .into_iter()
                .find(|nome| nome == course_id)
            {
                let caminho = Path::new(&vault).join("Courses").join(&nome_pasta);
                let caminho_texto = caminho.to_string_lossy().into_owned();
                /* Oculta não é aceita com a identidade da 1.5.3 (`desk/courses.cjs:21-25`):
                   darwin/win32 dobram caixa+NFC (id e caminho normalizado sem barra
                   final); Linux casa exato. */
                if curso_oculto(&config, &nome_pasta, &caminho_texto) {
                    return None;
                }
                let nome = nome_da_descoberta(&cursos, &nome_pasta);
                return Some(CursoResolvido {
                    id: course_id.to_string(),
                    nome,
                    caminho: caminho_texto,
                });
            }
        }
    }
    if let Some(curso) = alias_legado {
        if Path::new(&curso.caminho).exists() {
            return Some(CursoResolvido {
                id: course_id.to_string(),
                nome: curso.nome.clone(),
                caminho: curso.caminho.clone(),
            });
        }
    }
    None
}

/// Matérias achadas no cofre que o `config.json` não lista: com as da config,
/// formam a lista viva da 1.5.3 (`mergeCourses`), que o backup recebe em
/// `main.cjs` (`courses:()=>courses`).
pub(crate) fn cursos_so_do_cofre(dir: &str) -> Vec<CursoResolvido> {
    let Some(config) = ler_json_objeto(&caminho_config(dir)) else {
        return Vec::new();
    };
    let na_config = cursos_normalizados_da_config(&config);
    let vault = vault_path_do_config(Some(&config));
    descobrir_cursos_no_vault(vault.as_deref())
        .cursos
        .iter()
        .filter(|id| !na_config.iter().any(|c| c.id == **id && Path::new(&c.caminho).exists()))
        .filter_map(|id| curso_do_dir(dir, id))
        .collect()
}

/// Basename tolerante a separadores do host (POSIX e Windows): usado no alias
/// legado de linhas sem `id` (compatibilidade com testes/F4 anteriores; o
/// renderer deriva o id pelo `slug_do_renderer`).
fn basename_caminho_config(caminho: &str) -> String {
    caminho
        .trim_end_matches(|c| c == '/' || c == '\\')
        .rsplit(|c| c == '/' || c == '\\')
        .next()
        .unwrap_or("")
        .to_string()
}

/// Nome de uma matéria descoberta no cofre: o nome efetivo da linha de config
/// normalizada (`descobrirCursosConfig`: `labels` por id, onde `name` vazio já
/// virou o id), depois os rótulos padrão da 1.5.3, depois o próprio id/nome
/// da pasta.
fn nome_da_descoberta(cursos: &[CursoConfigNormalizado], id: &str) -> String {
    if let Some(curso) = cursos.iter().find(|curso| curso.id == id) {
        return curso.nome.clone();
    }
    rotulo_padrao_curso(id).unwrap_or(id).to_string()
}

pub(crate) fn pasta_curso_do_dir(dir: &str, course_id: &str) -> Option<String> {
    curso_do_dir(dir, course_id).map(|curso| curso.caminho)
}

fn curso_oculto(config: &Value, nome: &str, caminho_texto: &str) -> bool {
    let dobra = cfg!(any(target_os = "macos", target_os = "windows"));
    let ocultas = ocultas_da_config(config);
    ocultas.iter().any(|(oculta_id, oculta_path)| {
        let id_oculto = identidade_texto_config(oculta_id, dobra);
        let id_curso = identidade_texto_config(nome, dobra);
        let por_id = !id_oculto.is_empty() && !id_curso.is_empty() && id_oculto == id_curso;
        let path_oculto = identidade_caminho_config(oculta_path, dobra);
        let path_curso = identidade_caminho_config(caminho_texto, dobra);
        let por_path = !path_oculto.is_empty() && !path_curso.is_empty() && path_oculto == path_curso;
        por_id || por_path
    })
}

fn raizes_cursos_efetivos(dir: &str) -> Vec<PathBuf> {
    let Some(config) = ler_json_objeto(&caminho_config(dir)) else {
        return Vec::new();
    };
    let mut raizes = Vec::new();
    if let Some(cursos) = config.get("courses").and_then(Value::as_array) {
        for curso in cursos {
            if let Some(caminho) = curso
                .get("path")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|p| !p.is_empty())
            {
                if let Ok(real) = crate::caminho::canonico(caminho) {
                    if real.is_dir() && !raizes.contains(&real) {
                        raizes.push(real);
                    }
                }
            }
        }
    }
    if let Some(vault) = vault_path_do_config(Some(&config)) {
        let descoberta = descobrir_cursos_no_vault(Some(&vault));
        if descoberta.erro.is_none() {
            for nome in descoberta.cursos {
                let caminho = Path::new(&vault).join("Courses").join(&nome);
                let texto = caminho.to_string_lossy().into_owned();
                if curso_oculto(&config, &nome, &texto) {
                    continue;
                }
                if let Ok(real) = crate::caminho::canonico(&caminho) {
                    if real.is_dir() && !raizes.contains(&real) {
                        raizes.push(real);
                    }
                }
            }
        }
    }
    raizes
}

pub(crate) enum OrigemPastaCurso {
    CursoEfetivo,
    PastaPartida,
}

pub(crate) struct PastaCursoAutorizada {
    pub raiz: PathBuf,
    pub origem: OrigemPastaCurso,
}

fn nome_pasta_oculto(caminho: &Path) -> bool {
    caminho
        .file_name()
        .is_some_and(|nome| nome.to_string_lossy().starts_with('.'))
}

/// Autoriza `pasta` (canônica) como curso efetivo do `config.json`, curso
/// descoberto em `<vaultPath>/Courses/*/_state.md` (não oculto), ou — somente
/// quando coincide exatamente com a pasta pai não oculta de `pdf_partida` —
/// como `PastaPartida` (limitada à profundidade 0 pelo chamador).
pub(crate) fn autorizar_pasta_curso(
    dir_casca: &str,
    pdf_partida: Option<&str>,
    pasta: &Path,
    comando: &str,
) -> Result<PastaCursoAutorizada, String> {
    let real = crate::caminho::canonico(pasta).map_err(|e| {
        format!("{comando}: recebido {pasta:?} ({e}); esperado pasta dentro de um curso configurado ou descoberto no cofre.")
    })?;
    if !real.is_dir() {
        return Err(format!(
            "{comando}: recebido {pasta:?}; esperado pasta dentro de um curso configurado ou descoberto no cofre."
        ));
    }
    let raizes = raizes_cursos_efetivos(dir_casca);
    if raizes.iter().any(|raiz| real.starts_with(raiz)) {
        return Ok(PastaCursoAutorizada {
            raiz: real,
            origem: OrigemPastaCurso::CursoEfetivo,
        });
    }
    if let Some(pdf) = pdf_partida.map(str::trim).filter(|p| !p.is_empty()) {
        if let Ok(real_pdf) = crate::caminho::canonico(pdf) {
            let ext_ok = real_pdf.extension().is_some_and(|e| e.eq_ignore_ascii_case("pdf"));
            let regular = std::fs::symlink_metadata(&real_pdf).is_ok_and(|m| m.file_type().is_file());
            if ext_ok && regular {
                if let Some(pai) = real_pdf.parent() {
                    if !nome_pasta_oculto(pai) && real == pai {
                        return Ok(PastaCursoAutorizada {
                            raiz: real,
                            origem: OrigemPastaCurso::PastaPartida,
                        });
                    }
                }
            }
        }
    }
    Err(format!(
        "{comando}: recebido {pasta:?}; esperado pasta dentro de um curso configurado ou descoberto no cofre."
    ))
}

/// Confere se `pasta` (canônica) coincide com ou está dentro de um curso
/// efetivo do `config.json`, de `<vaultPath>/Courses/*/_state.md` (não oculto)
/// ou, quando `pdf_partida` é fornecido, da pasta pai imediata não oculta.
pub(crate) fn pasta_em_curso_autorizado(
    dir_casca: &str,
    pdf_partida: Option<&str>,
    pasta: &Path,
    comando: &str,
) -> Result<PathBuf, String> {
    autorizar_pasta_curso(dir_casca, pdf_partida, pasta, comando).map(|a| a.raiz)
}

/// Há matéria ou oculta que o normalize manteria (a prova de sobrevivência
/// da recuperação do config truncado).
pub(crate) fn config_tem_materias(config: &Value) -> bool {
    !cursos_normalizados_da_config(config).is_empty() || !ocultas_da_config(config).is_empty()
}

/// Ids das matérias da config e das descobertas no cofre.
pub(crate) fn ids_de_materias(dir: &str) -> Vec<String> {
    ler_json_objeto(&caminho_config(dir)).map(|c| materias_da_config(&c)).unwrap_or_default()
}

pub(crate) fn materias_da_config(config: &Value) -> Vec<String> {
    let mut ids: Vec<String> =
        cursos_normalizados_da_config(config).into_iter().map(|c| c.id).collect();
    ids.extend(descobrir_cursos_config(Some(config)).cursos);
    ids
}

fn ocultas_da_config(config: &Value) -> Vec<(String, String)> {
    let Some(lista) = config.get("hiddenCourses").and_then(Value::as_array) else {
        return Vec::new();
    };
    let mut ocultas = Vec::new();
    for item in lista {
        match item {
            Value::String(texto) => {
                let id = texto.trim().to_string();
                if !id.is_empty() {
                    ocultas.push((id, String::new()));
                }
            }
            Value::Object(obj) => {
                let id = obj
                    .get("id")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .trim()
                    .to_string();
                let path = obj
                    .get("path")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .trim()
                    .to_string();
                if !id.is_empty() || !path.is_empty() {
                    ocultas.push((id, path));
                }
            }
            _ => {}
        }
    }
    ocultas
}

fn nfc_config(texto: &str) -> String {
    use icu_normalizer::ComposingNormalizerBorrowed;
    ComposingNormalizerBorrowed::new_nfc()
        .normalize(texto)
        .into_owned()
}

fn identidade_texto_config(texto: &str, dobra: bool) -> String {
    if dobra {
        nfc_config(texto).to_lowercase()
    } else {
        texto.to_string()
    }
}

/// `hiddenPath`/`identityOf` da 1.5.3 (`desk/courses.cjs:21-25`) no host:
/// sem barra final, `path.normalize`, e NFC+minúsculas só em darwin/win32.
fn identidade_caminho_config(texto: &str, dobra: bool) -> String {
    let sem_barra = texto.trim_end_matches(|c| c == '/' || c == '\\');
    let base = if sem_barra.is_empty() { texto } else { sem_barra };
    if base.is_empty() {
        return String::new();
    }
    let normalizado = normalizar_caminho_oculto(base);
    identidade_texto_config(&normalizado, dobra)
}

fn normalizar_caminho_oculto(texto: &str) -> String {
    if cfg!(windows) {
        normalizar_caminho_oculto_win32(texto)
    } else {
        let absoluto = texto.starts_with('/');
        let mut saida: Vec<&str> = Vec::new();
        for parte in texto.split('/') {
            match parte {
                "" | "." => {}
                ".." => {
                    if saida.last().is_some_and(|ultima| *ultima != "..") {
                        saida.pop();
                    } else if !absoluto {
                        saida.push("..");
                    }
                }
                outra => saida.push(outra),
            }
        }
        let junto = saida.join("/");
        if absoluto {
            format!("/{junto}")
        } else if junto.is_empty() {
            ".".to_string()
        } else {
            junto
        }
    }
}

fn normalizar_caminho_oculto_win32(texto: &str) -> String {
    let entrada = texto.replace('/', "\\");
    let mut prefixo = String::new();
    let mut corpo = entrada.as_str();
    if let Some(sem_unc) = entrada.strip_prefix("\\\\") {
        let mut partes_unc = sem_unc.splitn(3, '\\');
        let servidor = partes_unc.next().unwrap_or("");
        let recurso = partes_unc.next().unwrap_or("");
        prefixo = format!("\\\\{servidor}{}", if recurso.is_empty() { "\\".to_string() } else { format!("\\{recurso}") });
        corpo = partes_unc.next().unwrap_or("");
    } else if entrada.len() >= 2
        && entrada.as_bytes()[1] == b':'
        && entrada.as_bytes()[0].is_ascii_alphabetic()
    {
        prefixo = entrada[..2].to_string();
        corpo = &entrada[2..];
        if let Some(resto) = corpo.strip_prefix('\\') {
            prefixo.push('\\');
            corpo = resto;
        }
    } else if let Some(resto) = entrada.strip_prefix('\\') {
        prefixo = "\\".to_string();
        corpo = resto;
    }
    let mut partes: Vec<&str> = Vec::new();
    for parte in corpo.split('\\') {
        match parte {
            "" | "." => {}
            ".." => {
                if partes.last().is_some_and(|ultima| *ultima != "..") {
                    partes.pop();
                } else if !(prefixo.ends_with('\\') || prefixo.starts_with("\\\\")) {
                    partes.push("..");
                }
            }
            outra => partes.push(outra),
        }
    }
    if prefixo.starts_with("\\\\") && !prefixo.ends_with('\\') && !partes.is_empty() {
        prefixo.push('\\');
    }
    let junto = format!("{prefixo}{}", partes.join("\\"));
    if junto.is_empty() {
        ".".to_string()
    } else if junto.len() == 2 && junto.ends_with(':') {
        format!("{junto}.")
    } else {
        junto
    }
}

/// O `vaultPath` do `config.json` isolado de `dir`, quando é texto não
/// vazio. Espelha o `live.config.vaultPath` fiel que o host de exportar
/// lê (`desk/chat-export-host.cjs:69`); a existência em disco é conferida
/// por quem consome (como o `existsSync` fiel), não aqui.
pub fn vault_path_do_dir(dir: &str) -> Option<String> {
    ler_json_objeto(&caminho_config(dir))
        .and_then(|c| c.get("vaultPath").and_then(|v| v.as_str()).map(str::to_string))
        .filter(|v| !v.trim().is_empty())
}

/// O que o `casca_config_ler` devolve: o config cru ou `null`, e se a pasta
/// de dados (`vaultPath`) existe — a metade disco do `needsSetup` fiel.
#[derive(Debug, Serialize)]
pub struct ConfigLida {
    pub config: Option<Value>,
    pub existe: bool,
    pub vault_existe: bool,
    /// Caminhos de `courses` cuja pasta existe hoje: o `fs.existsSync(c.path)`
    /// do `mergeCourses` fiel (`desk/courses.cjs:153`) sem fs síncrono na
    /// webview; a webview lê este campo para não mostrar pasta ausente nem
    /// apagá-la do config ao Salvar.
    pub caminhos_cursos_existentes: Vec<String>,
    /// No Linux sem `config.json` (instalação virgem), o `xournalpp`
    /// detectado: o `seedConfig` fiel (`desk/config.cjs:335`) já nasce com
    /// `detectXournalPath()`/`linuxXournalPath`, mas aqui o boot virgem
    /// continua `existe: false` e `config: null`. O shim usa este campo na
    /// semente e nos leitores (`xournalPathExecutor12`).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub xournal_path_linux: Option<String>,
}

fn caminhos_cursos_existentes(config: Option<&Value>) -> Vec<String> {
    config
        .and_then(|c| c.get("courses"))
        .and_then(Value::as_array)
        .map(|lista| {
            lista
                .iter()
                .filter_map(|curso| curso.get("path").and_then(Value::as_str))
                .map(str::trim)
                .filter(|p| !p.is_empty() && Path::new(p).exists())
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default()
}

/// Candidatos comuns do Linux na ordem da 1.5.3 (`desk/src/xournal-path.mts:14-16`):
/// apt/dpkg, snap e flatpak (do usuário e do sistema).
fn xournal_candidatos_comuns_linux(home: Option<&Path>) -> Vec<PathBuf> {
    let mut lista = vec![
        PathBuf::from("/usr/local/bin/xournalpp"),
        PathBuf::from("/usr/bin/xournalpp"),
        PathBuf::from("/snap/bin/xournalpp"),
    ];
    if let Some(casa) = home {
        lista.push(casa.join(".local/share/flatpak/exports/bin/com.github.xournalpp.xournalpp"));
    }
    lista.push(PathBuf::from("/var/lib/flatpak/exports/bin/com.github.xournalpp.xournalpp"));
    lista
}

/// `fs.accessSync(file, fs.constants.X_OK)` + `fs.statSync(file).isFile()` do
/// Node: arquivo comum (o `metadata` segue symlink, como o `statSync`) com
/// algum bit de execução. Fora do Unix não há `X_OK` a conferir.
fn xournal_executavel(arquivo: &Path) -> bool {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::metadata(arquivo)
            .map(|meta| meta.is_file() && meta.permissions().mode() & 0o111 != 0)
            .unwrap_or(false)
    }
    #[cfg(not(unix))]
    {
        let _ = arquivo;
        false
    }
}

/// `linuxXournalPath` fiel (`desk/src/xournal-path.mts:12-21`): procura
/// `xournalpp` nos diretórios absolutos do `PATH` e, em seguida, nos caminhos
/// comuns do Linux, exigindo `X_OK` + arquivo comum, sem rodar shell. Devolve
/// vazio quando não acha. `candidates` substitui a lista comum, como na fiel.
pub fn linux_xournal_path_de(
    path_env: Option<&str>,
    home: Option<&Path>,
    candidates: Option<&[PathBuf]>,
) -> String {
    let comuns = match candidates {
        Some(lista) => lista.to_vec(),
        None => xournal_candidatos_comuns_linux(home),
    };
    let no_path = path_env
        .unwrap_or("")
        .split(':')
        .filter(|dir| dir.starts_with('/'))
        .map(|dir| Path::new(dir).join("xournalpp"));
    no_path
        .chain(comuns)
        .find(|arquivo| xournal_executavel(arquivo))
        .map(|arquivo| arquivo.to_string_lossy().into_owned())
        .unwrap_or_default()
}

/// Detecta o `xournalpp` do Linux com o ambiente do processo (`PATH` e o
/// `os.homedir()` fiel).
pub fn linux_xournal_path() -> String {
    let path_env = std::env::var("PATH").ok();
    let home = std::env::home_dir();
    linux_xournal_path_de(path_env.as_deref(), home.as_deref(), None)
}

/// Onde procurar o `xournalpp.exe`: pastas absolutas do `PATH`, depois as do
/// instalador oficial (`<Arquivos de Programas>\Xournal++\bin`). Monta texto,
/// não `Path`, para dar o mesmo resultado nos três sistemas.
#[cfg(any(windows, test))]
fn xournal_candidatos_windows(path_env: &str, programas: &[String]) -> Vec<String> {
    let absoluta = |pasta: &str| {
        let b = pasta.as_bytes();
        pasta.starts_with(r"\\") || (b.len() > 2 && b[0].is_ascii_alphabetic() && b[1] == b':' && matches!(b[2], b'\\' | b'/'))
    };
    let no_path = path_env
        .split(';')
        .map(|pasta| pasta.trim().trim_matches('"'))
        .filter(|pasta| absoluta(pasta))
        .map(|pasta| format!(r"{}\xournalpp.exe", pasta.trim_end_matches(['\\', '/'])));
    let instalados = programas
        .iter()
        .filter(|pasta| absoluta(pasta))
        .map(|pasta| format!(r"{}\Xournal++\bin\xournalpp.exe", pasta.trim_end_matches(['\\', '/'])));
    no_path.chain(instalados).collect()
}

/// O `xournalpp.exe` instalado neste Windows, ou vazio.
#[cfg(windows)]
fn windows_xournal_path() -> String {
    let variavel = |nome: &str| std::env::var(nome).unwrap_or_default();
    let mut programas: Vec<String> = ["ProgramW6432", "ProgramFiles", "ProgramFiles(x86)"].map(variavel).into();
    let local = variavel("LOCALAPPDATA");
    if !local.is_empty() {
        programas.push(format!(r"{local}\Programs"));
    }
    xournal_candidatos_windows(&variavel("PATH"), &programas)
        .into_iter()
        .find(|arquivo| Path::new(arquivo).is_file())
        .unwrap_or_default()
}

/// O Xournal++ achado neste computador; vazio no macOS, onde o alvo é o `.app`
/// padrão, e quando não há nenhum.
pub(crate) fn xournal_detectado() -> String {
    #[cfg(windows)]
    return windows_xournal_path();
    #[cfg(not(windows))]
    if cfg!(target_os = "linux") {
        linux_xournal_path()
    } else {
        String::new()
    }
}

/// Os sistemas em que o caminho do Xournal++ é procurado (a 1.5.3 só
/// procurava no Linux; no Windows a pessoa tinha de escolher o arquivo).
pub(crate) fn procura_xournal(plataforma: &str) -> bool {
    matches!(plataforma, "linux" | "windows")
}

/// `applyEnvOverrides` fiel (`desk/src/desk-boot-config.mts:25-26`): só no
/// Linux e no Windows, e só quando a config não tem `xournalPath` salvo, a
/// config viva recebe o caminho detectado (o disco não é tocado aqui).
pub fn preencher_xournal_path(config: &mut Value, plataforma: &str, detectado: &str) {
    if !procura_xournal(plataforma) {
        return;
    }
    let Some(objeto) = config.as_object_mut() else { return; };
    let salvo_vazio = match objeto.get("xournalPath") {
        None => true,
        Some(Value::String(texto)) => texto.trim().is_empty(),
        Some(_) => true,
    };
    if salvo_vazio {
        objeto.insert("xournalPath".to_string(), Value::String(detectado.to_string()));
    }
}

/// Monta o `ConfigLida` de `dir`: o config cru de `config.json`, os fatos do
/// disco e, no Linux e no Windows, o `xournalpp` detectado. Com config presente, a
/// autodetecção preenche `config.xournalPath` vazio (`applyEnvOverrides`
/// fiel); sem config (instalação virgem), o caminho vai em
/// `xournal_path_linux` (nome antigo, vale também no Windows) sem trocar `existe: false` nem `config: null`, como
/// o `seedConfig` fiel que já nasce com `detectXournalPath()`
/// (`desk/config.cjs:335`).
fn config_lida_do_dir(dir: &str, plataforma: &str, detectado_xournal: &str) -> Result<ConfigLida, String> {
    let caminho = caminho_config(dir);
    let mut config = match crate::config_corrompida::ler(&caminho) {
        crate::config_corrompida::LeituraConfig::Objeto(valor) => Some(valor),
        crate::config_corrompida::LeituraConfig::Falha(erro) => {
            crate::config_corrompida::marcar_sem_leitura(dir);
            return Err(format!(
                "casca_config_ler: recebido erro de leitura em {} ({erro}); esperado config.json legível",
                caminho.display()
            ));
        }
        _ => None,
    };
    if let Some(cfg) = config.as_mut() {
        preencher_xournal_path(cfg, plataforma, detectado_xournal);
    }
    let existe = config.is_some();
    let vault_existe = config
        .as_ref()
        .and_then(|c| c.get("vaultPath"))
        .and_then(|v| v.as_str())
        .map(|p| !p.trim().is_empty() && Path::new(p).is_dir())
        .unwrap_or(false);
    let caminhos_cursos_existentes = caminhos_cursos_existentes(config.as_ref());
    let xournal_path_linux = if procura_xournal(plataforma) && !existe {
        Some(detectado_xournal.to_string())
    } else {
        None
    };
    Ok(ConfigLida { config, existe, vault_existe, caminhos_cursos_existentes, xournal_path_linux })
}

#[tauri::command(async)]
pub fn casca_config_ler(
    estado: tauri::State<'_, crate::EstadoConfig>,
    executaveis: tauri::State<'_, crate::executaveis::EstadoExecutaveis>,
) -> Result<ConfigLida, String> {
    let dir = estado.0.lock().map(|c| c.casca_dir.clone()).unwrap_or_default();
    let plataforma = std::env::consts::OS;
    let detectado = xournal_detectado();
    executaveis.lembrar("xournalPath", &detectado);
    config_lida_do_dir(&dir, plataforma, &detectado)
}

/// O que `casca_cursos_descobrir` devolve: os nomes das pastas de
/// `<vaultPath>/Courses` que são diretório (symlink seguido; link quebrado
/// fica fora) e têm `_state.md`, na ordem do `readdirSync`; e o código do
/// erro no formato do Node (`ENOTDIR`, `EACCES`, ...) quando `Courses`
/// existe mas não dá para listar — é o código da linha fiel
/// `pasta Courses do cofre ilegível (<código>): nenhuma matéria descoberta`.
#[derive(Debug, Serialize, PartialEq)]
pub struct CursosDescoberta {
    pub cursos: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub erro: Option<String>,
}

fn vault_path_do_config(config: Option<&Value>) -> Option<String> {
    config?
        .get("vaultPath")?
        .as_str()
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(str::to_string)
}

fn descobrir_cursos_no_vault(vault: Option<&str>) -> CursosDescoberta {
    let Some(vault) = vault.map(str::trim).filter(|v| !v.is_empty()) else {
        return CursosDescoberta { cursos: Vec::new(), erro: None };
    };
    let root = Path::new(vault).join("Courses");
    if !root.exists() {
        return CursosDescoberta { cursos: Vec::new(), erro: None };
    }
    let entradas = match std::fs::read_dir(&root) {
        Ok(entradas) => entradas,
        Err(erro) => {
            let codigo = codigo_erro_io(&erro);
            return CursosDescoberta {
                cursos: Vec::new(),
                erro: Some(if codigo.is_empty() { "erro".to_string() } else { codigo }),
            };
        }
    };
    let mut cursos = Vec::new();
    for entrada in entradas.flatten() {
        let pasta = entrada.path();
        let nome = entrada.file_name().to_string_lossy().into_owned();
        /* `metadata` segue symlink (o `statSync` fiel); link quebrado ou sem
           permissão cai no `unwrap_or(false)` e fica fora. `_state.md` também
           segue link, como `existsSync`. */
        let eh_diretorio = std::fs::metadata(&pasta).map(|meta| meta.is_dir()).unwrap_or(false);
        if eh_diretorio && pasta.join("_state.md").exists() {
            cursos.push(nome);
        }
    }
    CursosDescoberta { cursos, erro: None }
}

fn descobrir_cursos_config(config: Option<&Value>) -> CursosDescoberta {
    let vault = vault_path_do_config(config);
    descobrir_cursos_no_vault(vault.as_deref())
}

/// Leitura pura: lê o `config.json` isolado da casca (o `vaultPath` gravado;
/// nenhum caminho vem da webview) e devolve as matérias de
/// `<vault>/Courses` com `_state.md` na ordem do `readdirSync`. Nada é
/// escrito — nem no config, nem no cofre.
#[tauri::command(async)]
pub fn casca_cursos_descobrir(estado: tauri::State<'_, crate::EstadoConfig>) -> CursosDescoberta {
    let dir = estado.0.lock().map(|c| c.casca_dir.clone()).unwrap_or_default();
    let config = ler_json_objeto(&caminho_config(&dir));
    descobrir_cursos_config(config.as_ref())
}

/// Recusa de `runtimePath` diferente da pasta da casca, como a fiel
/// (`err.runtime.cannotChange` de `boot-ipc-host.mts`): o payload
/// inicial manda `cfg.runtimePath || dirCasca()`, então salvar sem
/// mexer chega igual à pasta da casca e continua funcionando; valor
/// vazio também passa. Devolve o texto do erro (pt/en) ou `None`.
pub(crate) fn erro_runtime_diferente(valor: &Value, dir_casca: &str, em_ingles: bool) -> Option<String> {
    let recebido = valor.get("runtimePath").and_then(Value::as_str).unwrap_or("");
    if recebido.is_empty() { return None; }
    fn resolver(texto: &str) -> PathBuf {
        let caminho = Path::new(texto);
        let absoluto = if caminho.is_absolute() {
            caminho.to_path_buf()
        } else {
            std::env::current_dir().unwrap_or_default().join(caminho)
        };
        crate::caminho::canonico(&absoluto).unwrap_or(absoluto)
    }
    let (a, b) = (resolver(recebido), resolver(dir_casca));
    let iguais = if cfg!(windows) {
        a.to_string_lossy().eq_ignore_ascii_case(&b.to_string_lossy())
    } else {
        a == b
    };
    if iguais {
        None
    } else if em_ingles {
        Some("The data folder in use cannot change right now. Reopen the app after changing the runtime.".to_string())
    } else {
        Some("A pasta de dados em uso não pode mudar agora. Reabra o aplicativo depois de alterar o runtime.".to_string())
    }
}

/// Erro do `casca_config_gravar` para o shim: a mensagem que a tela já mostra
/// e o código do erro de escrita para a linha fiel do log (`error?.code`).
#[derive(Debug, Serialize)]
pub struct ErroConfigGravar {
    pub message: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub code: String,
}

impl ErroConfigGravar {
    fn novo(message: String, code: String) -> Self {
        Self { message, code }
    }
}

/// `writeConfigPreservingExtras` fiel (`desk/config-write.cjs:13-33`): lê o
/// `config.json` cru do disco e mescla por cima do normalizado recebido
/// (`raw` topo, `raw.desk`, `raw.desk.panels[i]` por índice e `courses[i]`
/// extras por `id`), gravando os extras que o schema não modela. Sem cru
/// legível/objeto, grava o normalizado como antes.
fn mesclar_extras_config(raw: Option<&Value>, normalizado: Value) -> Value {
    let Some(raw) = raw.filter(|valor| valor.is_object()) else {
        return normalizado;
    };
    let Some(norm_obj) = normalizado.as_object() else {
        return normalizado;
    };
    let mut merged = raw.clone();
    if let Some(dest) = merged.as_object_mut() {
        for (chave, valor) in norm_obj {
            dest.insert(chave.clone(), valor.clone());
        }
    }
    if let Some(raw_desk) = raw.get("desk").filter(|valor| valor.is_object()) {
        let mut desk = raw_desk.clone();
        if let Some(norm_desk) = norm_obj.get("desk").and_then(Value::as_object) {
            if let Some(dest) = desk.as_object_mut() {
                for (chave, valor) in norm_desk {
                    dest.insert(chave.clone(), valor.clone());
                }
            }
        }
        if let Some(raw_panels) = raw_desk.get("panels").and_then(Value::as_array) {
            if let Some(norm_panels) = norm_obj
                .get("desk")
                .and_then(|d| d.get("panels"))
                .and_then(Value::as_array)
            {
                let paineis: Vec<Value> = norm_panels
                    .iter()
                    .enumerate()
                    .map(|(indice, painel)| {
                        let mut mistura = raw_panels
                            .get(indice)
                            .filter(|valor| valor.is_object())
                            .cloned()
                            .unwrap_or_else(|| Value::Object(serde_json::Map::new()));
                        if let (Some(dest), Some(origem)) =
                            (mistura.as_object_mut(), painel.as_object())
                        {
                            for (chave, valor) in origem {
                                dest.insert(chave.clone(), valor.clone());
                            }
                        }
                        mistura
                    })
                    .collect();
                if let Some(dest) = desk.as_object_mut() {
                    dest.insert("panels".to_string(), Value::Array(paineis));
                }
            }
        }
        if let Some(dest) = merged.as_object_mut() {
            dest.insert("desk".to_string(), desk);
        }
    }
    if let Some(raw_courses) = raw.get("courses").and_then(Value::as_array) {
        let mut extras: std::collections::HashMap<String, Value> = std::collections::HashMap::new();
        for item in raw_courses {
            if item.is_object() {
                if let Some(id) = item.get("id").and_then(Value::as_str) {
                    extras.insert(id.to_string(), item.clone());
                }
            }
        }
        if let Some(norm_courses) = norm_obj.get("courses").and_then(Value::as_array) {
            let cursos: Vec<Value> = norm_courses
                .iter()
                .map(|curso| {
                    let id = curso.get("id").and_then(Value::as_str).unwrap_or("");
                    let mut base = extras
                        .get(id)
                        .and_then(Value::as_object)
                        .cloned()
                        .unwrap_or_else(serde_json::Map::new);
                    if let Some(origem) = curso.as_object() {
                        for (chave, valor) in origem {
                            base.insert(chave.clone(), valor.clone());
                        }
                    }
                    Value::Object(base)
                })
                .collect();
            if let Some(dest) = merged.as_object_mut() {
                dest.insert("courses".to_string(), Value::Array(cursos));
            }
        }
    }
    merged
}

fn gravar_config_normalizado(
    dir: &str,
    mut normalizado: Value,
    executaveis: &crate::executaveis::EstadoExecutaveis,
    plataforma: &str,
    detectado_xournal: &str,
    em_ingles: bool,
) -> Result<Value, ErroConfigGravar> {
    if let Some(erro) = erro_runtime_diferente(&normalizado, dir, em_ingles) {
        return Err(ErroConfigGravar::novo(erro, String::new()));
    }
    let caminho = caminho_config(dir);
    let raw = crate::config_corrompida::cru_para_gravar(dir)
        .map_err(|erro| ErroConfigGravar::novo(erro, String::new()))?;
    /* O caminho detectado é entregue pelo próprio host; lembrar aqui cobre
       a primeira gravação antes de qualquer `casca_config_ler`. */
    executaveis.lembrar("xournalPath", detectado_xournal);
    crate::executaveis::keep_saved(&mut normalizado, raw.as_ref(), executaveis, dir);
    let valor = mesclar_extras_config(raw.as_ref(), normalizado);
    let texto = serde_json::to_string_pretty(&valor).unwrap_or_default();
    gravar_atomico_detalhado(&caminho, texto.as_bytes(), false)
        .map_err(|erro| ErroConfigGravar::novo(erro.mensagem, erro.codigo))?;
    Ok(valor)
}

/// Grava o `config.json` isolado (atômico) preservando os extras crus de
/// `writeConfigPreservingExtras` e devolve o objeto gravado; a normalização
/// dos campos é do shim, como o `normalize` do host fiel espelhava o núcleo
/// Bend. Os executáveis passam antes pelo `keep_saved` do host: sem esta
/// fronteira, qualquer webview comprometida trocaria o binário a executar.
#[tauri::command]
pub fn casca_config_gravar(
    estado: tauri::State<'_, crate::EstadoConfig>,
    executaveis: tauri::State<'_, crate::executaveis::EstadoExecutaveis>,
    config_json: String,
) -> Result<Value, ErroConfigGravar> {
    let normalizado = validar_json_objeto(&config_json, "casca_config_gravar")
        .map_err(|message| ErroConfigGravar::novo(message, String::new()))?;
    let dir = estado.0.lock().map(|c| c.casca_dir.clone()).unwrap_or_default();
    let plataforma = std::env::consts::OS;
    let detectado = xournal_detectado();
    gravar_config_normalizado(
        &dir,
        normalizado,
        &executaveis,
        plataforma,
        &detectado,
        crate::idioma_resolvido_do_processo().starts_with("en"),
    )
}

/// `bookmarks.json` isolado (a loja de favoritos por matéria da 1.5.3).
fn caminho_bookmarks(dir: &str) -> std::path::PathBuf {
    Path::new(dir).join("bookmarks.json")
}

#[tauri::command(async)]
pub fn casca_bookmarks_ler(estado: tauri::State<'_, crate::EstadoConfig>) -> Value {
    let dir = estado.0.lock().map(|c| c.casca_dir.clone()).unwrap_or_default();
    ler_json_objeto(&caminho_bookmarks(&dir)).unwrap_or_else(|| serde_json::json!({}))
}

#[tauri::command]
pub fn casca_bookmarks_gravar(
    estado: tauri::State<'_, crate::EstadoConfig>,
    store_json: String,
) -> Result<Value, String> {
    let valor = validar_json_objeto(&store_json, "casca_bookmarks_gravar")?;
    let dir = estado.0.lock().map(|c| c.casca_dir.clone()).unwrap_or_default();
    let texto = serde_json::to_string_pretty(&valor).unwrap_or_default();
    gravar_atomico(&caminho_bookmarks(&dir), texto.as_bytes())?;
    Ok(valor)
}

/// Uma entrada da biblioteca da matéria (`courseLibrary` fiel: nome, caminho
/// absoluto e pasta).
#[derive(Debug, Clone, Serialize)]
pub struct EntradaPdf {
    pub name: String,
    pub path: String,
    pub folder: String,
}

/// Compara dois nomes com os números por valor (`localeCompare` numérico do
/// host fiel), para "Lista 2" vir antes de "Lista 10".
fn comparar_natural(a: &str, b: &str) -> Ordering {
    let (a, b) = (a.as_bytes(), b.as_bytes());
    let (mut i, mut j) = (0, 0);
    while i < a.len() && j < b.len() {
        if a[i].is_ascii_digit() && b[j].is_ascii_digit() {
            let (ini, fim_a) = (i, fim_digitos(a, i));
            let fim_b = fim_digitos(b, j);
            let na = str::from_utf8(&a[ini..fim_a]).unwrap_or("0").trim_start_matches('0');
            let nb = str::from_utf8(&b[j..fim_b]).unwrap_or("0").trim_start_matches('0');
            let ordem = na.len().cmp(&nb.len()).then_with(|| na.cmp(nb));
            if ordem != Ordering::Equal {
                return ordem;
            }
            i = fim_a;
            j = fim_b;
        } else {
            let ordem = a[i].to_ascii_lowercase().cmp(&b[j].to_ascii_lowercase());
            if ordem != Ordering::Equal {
                return ordem;
            }
            i += 1;
            j += 1;
        }
    }
    a.len().cmp(&b.len())
}

fn fim_digitos(bytes: &[u8], inicio: usize) -> usize {
    let mut fim = inicio;
    while fim < bytes.len() && bytes[fim].is_ascii_digit() {
        fim += 1;
    }
    fim
}

/// Junta os PDFs sob `dir` (recursivo, escondidos fora), em ordem de nome.
/// Devolve também quantos arquivos regulares ficaram de fora (o `elsewhere`
/// da primeira abertura conta só o que sobrou da escolha, não isto).
pub fn listar_pdfs(dir: &Path) -> Vec<EntradaPdf> {
    let Ok(raiz_canonica) = crate::caminho::canonico(dir) else {
        return Vec::new();
    };
    let mut vistas = std::collections::HashSet::new();
    vistas.insert(raiz_canonica.clone());
    let mut achados = Vec::new();
    visitar(dir, &raiz_canonica, &mut vistas, &mut achados);
    achados.sort_by(|x, y| {
        comparar_natural(&x.name, &y.name).then_with(|| x.path.cmp(&y.path))
    });
    achados
}

fn visitar(
    dir: &Path,
    raiz_canonica: &Path,
    vistas: &mut std::collections::HashSet<PathBuf>,
    achados: &mut Vec<EntradaPdf>,
) {
    if achados.len() >= MAX_VARREDURA {
        return;
    }
    let Ok(entradas) = std::fs::read_dir(dir) else { return };
    let mut itens: Vec<_> = entradas.flatten().collect();
    itens.sort_by_key(|e| e.file_name());
    for item in itens {
        let caminho = item.path();
        let nome = item.file_name().to_string_lossy().into_owned();
        if nome.starts_with('.') {
            continue;
        }
        let Ok(canonico) = crate::caminho::canonico(&caminho) else {
            continue;
        };
        if !canonico.starts_with(raiz_canonica) {
            continue;
        }
        if canonico.is_dir() {
            if vistas.insert(canonico) {
                visitar(&caminho, raiz_canonica, vistas, achados);
            }
        } else if canonico.is_file()
            && canonico.extension().is_some_and(|x| x.eq_ignore_ascii_case("pdf"))
        {
            let pasta = caminho.parent().map(|p| p.to_string_lossy().into_owned()).unwrap_or_default();
            achados.push(EntradaPdf { name: nome, path: caminho.to_string_lossy().into_owned(), folder: pasta });
        }
    }
}

pub(crate) fn listar_pdfs_autorizados(
    dir_casca: &str,
    dir: &str,
    concessoes: &crate::concessoes::EstadoConcessoes,
) -> Result<Vec<EntradaPdf>, String> {
    let raiz = Path::new(dir);
    if !raiz.is_dir() {
        return Err(format!(
            "casca_listar_pdfs: recebido dir {dir:?}; esperado uma pasta existente."
        ));
    }
    pasta_em_curso_autorizado(dir_casca, None, raiz, "casca_listar_pdfs")?;
    let mut pdfs = listar_pdfs(raiz);
    concessoes.conceder_biblioteca_pdfs(pdfs.iter().map(|pdf| &pdf.path));
    for pdf in &mut pdfs {
        pdf.folder = Path::new(&pdf.folder)
            .strip_prefix(raiz)
            .map(|pasta| {
                pasta.components()
                    .map(|componente| componente.as_os_str().to_string_lossy())
                    .collect::<Vec<_>>()
                    .join("/")
            })
            .unwrap_or_default();
    }
    Ok(pdfs)
}

#[tauri::command(async)]
pub fn casca_listar_pdfs(
    estado: tauri::State<'_, crate::EstadoConfig>,
    concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>,
    dir: String,
) -> Result<Vec<EntradaPdf>, String> {
    let dir_casca = estado.0.lock().map(|c| c.casca_dir.clone()).unwrap_or_default();
    listar_pdfs_autorizados(&dir_casca, &dir, &concessoes)
}

/// O resumo de uma pasta solta/escolhida na primeira abertura (o
/// `resolveDrop` fiel): pasta da matéria, quantos PDFs dentro, os primeiros
/// nomes (com a subpasta quando o nome se repete) e o que ficou de fora.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolucaoPrimeira {
    pub folder: String,
    pub kind: String,
    pub pdf_count: usize,
    pub pdf_names: Vec<String>,
    pub elsewhere: usize,
}

/// Nomes para mostrar na tela: repetido ganha a subpasta relativa à raiz.
fn nomes_para_tela(raiz: &Path, pdfs: &[EntradaPdf]) -> Vec<String> {
    let mut contagem: std::collections::HashMap<&str, usize> = std::collections::HashMap::new();
    for pdf in pdfs {
        *contagem.entry(&pdf.name).or_default() += 1;
    }
    let mut nomes: Vec<String> = pdfs
        .iter()
        .map(|pdf| {
            if contagem.get(pdf.name.as_str()) == Some(&1) {
                return pdf.name.clone();
            }
            let sub = Path::new(&pdf.folder).strip_prefix(raiz).ok()
                .filter(|s| !s.as_os_str().is_empty())
                .map(|s| s.to_string_lossy().replace('\\', "/"));
            match sub {
                Some(s) => format!("{s}/{}", pdf.name),
                None => pdf.name.clone(),
            }
        })
        .collect();
    nomes.sort_by(|a, b| comparar_natural(a, b));
    nomes
}

/// Espelha o `resolveDrop` de `desk/first-run.cjs` sobre caminhos absolutos.
pub fn resolver_caminhos(brutos: &[String]) -> Result<ResolucaoPrimeira, String> {
    let mut pastas: Vec<std::path::PathBuf> = Vec::new();
    let mut pdfs: Vec<std::path::PathBuf> = Vec::new();
    for bruto in brutos.iter().take(200) {
        if bruto.trim().is_empty() || bruto.contains('\0') || !Path::new(bruto).is_absolute() {
            continue;
        }
        let caminho = Path::new(bruto);
        if caminho.is_dir() {
            pastas.push(caminho.to_path_buf());
        } else if caminho.is_file() && caminho.extension().is_some_and(|x| x.eq_ignore_ascii_case("pdf")) {
            pdfs.push(caminho.to_path_buf());
        }
    }
    if let Some(pasta) = pastas.first() {
        if std::fs::read_dir(pasta).is_err_and(|e| e.kind() == std::io::ErrorKind::PermissionDenied) {
            return Err("A Summa não tem permissão para ler essa pasta.".into());
        }
        let dentro = listar_pdfs(pasta);
        let nomes = nomes_para_tela(pasta, &dentro);
        let fora = pdfs.iter().filter(|p| p.parent() != Some(pasta.as_path())).count();
        return Ok(ResolucaoPrimeira {
            folder: pasta.to_string_lossy().into_owned(), kind: "folder".into(),
            pdf_count: nomes.len(), pdf_names: nomes.iter().take(4).cloned().collect(),
            elsewhere: pastas.len() - 1 + fora,
        });
    }
    if let Some(primeiro) = pdfs.first() {
        let pasta = primeiro.parent().unwrap_or(Path::new("")).to_path_buf();
        let dentro: Vec<&std::path::PathBuf> =
            pdfs.iter().filter(|p| p.parent() == Some(pasta.as_path())).collect();
        let mut nomes: Vec<String> =
            dentro.iter().filter_map(|p| p.file_name()).map(|n| n.to_string_lossy().into_owned()).collect();
        nomes.sort_by(|a, b| comparar_natural(a, b));
        return Ok(ResolucaoPrimeira {
            folder: pasta.to_string_lossy().into_owned(), kind: "pdfs".into(),
            pdf_count: dentro.len(), pdf_names: nomes.iter().take(4).cloned().collect(),
            elsewhere: pdfs.len() - dentro.len(),
        });
    }
    Err("Solte PDFs ou uma pasta de PDFs.".into())
}

#[tauri::command]
pub fn casca_primeira_resolver(paths: Vec<String>) -> Result<ResolucaoPrimeira, String> {
    resolver_caminhos(&paths)
}

/// Cria a pasta de dados entregue ao host (só ela) e a devolve. `folder`
/// precisa ser absoluto, sem NUL e normalizado dentro das pastas entregues por
/// `casca_primeira_defaults` ou pelo picker `campo="primeira"`; a validação
/// acontece antes de qualquer `create_dir_all` (o `prepareDataFolder` fiel).
pub fn preparar_pasta(
    concessoes: &crate::concessoes::EstadoConcessoes,
    folder: &str,
) -> Result<String, String> {
    let Some(caminho) = concessoes.pasta_primeira_normalizada(Path::new(folder)) else {
        return Err("Escolha uma pasta de dados válida.".into());
    };
    std::fs::create_dir_all(&caminho).map_err(|e| {
        format!(
            "casca_primeira_preparar: recebido pasta {folder:?}; esperado criação recursiva: {e}"
        )
    })?;
    if !caminho.is_dir() {
        return Err("A pasta de dados escolhida não é uma pasta.".into());
    }
    /* Pasta que já existe pode ser só de leitura: melhor saber agora do que na primeira nota. */
    let sonda = caminho.join(format!(".summa-escrita-{}", std::process::id()));
    std::fs::write(&sonda, b"").map_err(|e| {
        eprintln!("[primeira] {} recusou a escrita: {e}", caminho.display());
        "A Summa não consegue gravar nessa pasta. Escolha outra ou libere a escrita nela.".to_string()
    })?;
    let _ = std::fs::remove_file(&sonda);
    Ok(folder.to_string())
}

#[tauri::command]
pub fn casca_primeira_preparar(
    webview: tauri::Webview<tauri::Wry>,
    concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>,
    folder: String,
) -> Result<String, String> {
    crate::remetente::garantir_remetente(&webview, "casca_primeira_preparar")?;
    preparar_pasta(&concessoes, &folder)
}

/// Sugestões da primeira abertura (`first-run-defaults` fiel): a pasta de
/// dados configurada ou `Summa` nos Documentos do usuário, e o cofre
/// do Obsidian quando ele existe.
#[derive(Debug, Serialize)]
pub struct SugestoesPrimeira {
    #[serde(rename = "dataFolder")]
    pub data_folder: String,
    #[serde(rename = "obsidianVault")]
    pub obsidian_vault: String,
}

fn sugestoes_primeira(config: Option<&Value>, documentos: &Path) -> SugestoesPrimeira {
    let configurada = config
        .and_then(|c| c.get("vaultPath"))
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
        .map(|s| s.to_string());
    let data_folder = configurada.unwrap_or_else(|| documentos.join("Summa").to_string_lossy().into_owned());
    let cofre = documentos.join("Obsidian Vault");
    SugestoesPrimeira {
        data_folder,
        obsidian_vault: if cofre.is_dir() { cofre.to_string_lossy().into_owned() } else { String::new() },
    }
}

/// Entrega as sugestões ao estado do host (`rememberDataFolder` fiel,
/// `first-run.cjs:138-142`): dataFolder e, quando não vazio, obsidianVault.
/// Apenas registra; não cria pasta nenhuma em disco.
fn entregar_sugestoes_primeira(
    concessoes: &crate::concessoes::EstadoConcessoes,
    config: Option<&Value>,
    documentos: &Path,
) -> SugestoesPrimeira {
    let sugestoes = sugestoes_primeira(config, documentos);
    concessoes.entregar_pasta_primeira(&sugestoes.data_folder);
    concessoes.entregar_pasta_primeira(&sugestoes.obsidian_vault);
    sugestoes
}

#[tauri::command]
pub fn casca_primeira_defaults(
    app: AppHandle,
    estado: tauri::State<'_, crate::EstadoConfig>,
    concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>,
) -> Result<SugestoesPrimeira, String> {
    let dir = crate::casca_dir_do_estado(&estado, "casca_primeira_defaults")?;
    let caminhos = app.path();
    let documentos = caminhos
        .document_dir()
        .or_else(|_| caminhos.home_dir().map(|casa| casa.join("Documents")))
        .or_else(|_| caminhos.app_config_dir())
        .map_err(|e| e.to_string())?;
    Ok(entregar_sugestoes_primeira(
        &concessoes,
        ler_json_objeto(&caminho_config(&dir)).as_ref(),
        &documentos,
    ))
}

/// A mesma descoberta que será usada pelo `opencode serve`.
pub fn opencode_no_caminho() -> String {
    crate::opencode_processo::detectar(Path::new(&crate::dir_casca()))
        .map(|caminho| caminho.to_string_lossy().into_owned()).unwrap_or_default()
}

#[tauri::command]
pub async fn casca_opencode_detectado(
    executaveis: tauri::State<'_, crate::executaveis::EstadoExecutaveis>,
) -> Result<String, String> {
    let detectado = tauri::async_runtime::spawn_blocking(opencode_no_caminho)
        .await
        .map_err(|e| e.to_string())?;
    executaveis.lembrar("opencodePath", &detectado);
    Ok(detectado)
}

#[cfg(test)]
mod testes {
    use super::*;
    use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering as AtomicOrdering};

    fn dir_temporario(rotulo: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "summa-atomico-{rotulo}-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0)
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn cursos_descoberta_espelha_discover_courses() {
        let dir = dir_temporario("cursos-cofre");
        let vault = dir.join("vault");
        let courses = vault.join("Courses");
        std::fs::create_dir_all(courses.join("Calculus I")).unwrap();
        std::fs::write(courses.join("Calculus I").join("_state.md"), "---\ncourse: Calculus I\n---\n").unwrap();
        std::fs::create_dir_all(courses.join("Sem Estado")).unwrap();
        std::fs::write(courses.join("arquivo.txt"), "não é pasta").unwrap();
        let mut esperados = vec!["Calculus I".to_string()];
        #[cfg(unix)]
        {
            use std::os::unix::fs::symlink;
            let fora = dir.join("fora").join("Linkada");
            std::fs::create_dir_all(&fora).unwrap();
            std::fs::write(fora.join("_state.md"), "---\ncourse: Linkada\n---\n").unwrap();
            symlink(&fora, courses.join("Linkada")).unwrap();
            symlink(dir.join("nao-existe"), courses.join("Quebrado")).unwrap();
            let fora_sem_estado = dir.join("fora").join("SemEstadoLinkado");
            std::fs::create_dir_all(&fora_sem_estado).unwrap();
            symlink(&fora_sem_estado, courses.join("LinkSemEstado")).unwrap();
            esperados.push("Linkada".to_string());
        }
        let config = serde_json::json!({ "vaultPath": vault.to_string_lossy() });
        let lida = descobrir_cursos_config(Some(&config));
        assert_eq!(lida.erro, None);
        let mut achados = lida.cursos.clone();
        achados.sort();
        let mut ordenados = esperados.clone();
        ordenados.sort();
        assert_eq!(achados, ordenados, "só pasta-diretório com _state.md (symlink válido segue; quebrado e sem estado ficam fora)");
        /* A ordem é a do read_dir (o readdirSync do Node), sem ordenação: */
        let da_varredura: Vec<String> = std::fs::read_dir(&courses)
            .unwrap()
            .flatten()
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .filter(|nome| esperados.iter().any(|alvo| alvo == nome))
            .collect();
        assert_eq!(lida.cursos, da_varredura, "ordem do readdir preservada");
        assert_eq!(
            descobrir_cursos_no_vault(None),
            CursosDescoberta { cursos: Vec::new(), erro: None }
        );
        assert_eq!(
            descobrir_cursos_config(Some(&serde_json::json!({ "vaultPath": "" }))),
            CursosDescoberta { cursos: Vec::new(), erro: None }
        );
        assert_eq!(
            descobrir_cursos_no_vault(Some(dir.join("sem-cofre").to_string_lossy().as_ref())),
            CursosDescoberta { cursos: Vec::new(), erro: None },
            "Courses ausente devolve vazio sem erro"
        );
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn cursos_descoberta_courses_arquivo_devolve_enotdir() {
        let dir = dir_temporario("cursos-arquivo");
        let vault = dir.join("vault");
        std::fs::create_dir_all(&vault).unwrap();
        std::fs::write(vault.join("Courses"), "sou um arquivo").unwrap();
        let lida = descobrir_cursos_no_vault(Some(vault.to_string_lossy().as_ref()));
        assert!(lida.cursos.is_empty());
        assert_eq!(lida.erro.as_deref(), Some("ENOTDIR"));
        assert_eq!(std::fs::read_to_string(vault.join("Courses")).unwrap(), "sou um arquivo");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn cursos_descoberta_sem_permissao_devolve_eacces() {
        use std::os::unix::fs::PermissionsExt;
        let dir = dir_temporario("cursos-permissao");
        let vault = dir.join("vault");
        let courses = vault.join("Courses");
        std::fs::create_dir_all(courses.join("Calculus I")).unwrap();
        std::fs::write(courses.join("Calculus I").join("_state.md"), "x").unwrap();
        std::fs::set_permissions(&courses, std::fs::Permissions::from_mode(0o000)).unwrap();
        let lida = descobrir_cursos_no_vault(Some(vault.to_string_lossy().as_ref()));
        std::fs::set_permissions(&courses, std::fs::Permissions::from_mode(0o755)).unwrap();
        assert!(lida.cursos.is_empty());
        assert_eq!(lida.erro.as_deref(), Some("EACCES"));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    fn escrever_config(dir: &Path, config: &Value) {
        std::fs::create_dir_all(dir).unwrap();
        std::fs::write(dir.join("config.json"), config.to_string()).unwrap();
    }

    #[test]
    fn pasta_curso_do_dir_aceita_descoberta_e_explicito_vence_oculta() {
        let casca = dir_temporario("pasta-desc-aceita");
        let vault = casca.join("vault");
        let curso = vault.join("Courses").join("Materia");
        std::fs::create_dir_all(&curso).unwrap();
        std::fs::write(curso.join("_state.md"), "---\ncourse: Materia\n---\n").unwrap();
        escrever_config(&casca, &serde_json::json!({
            "vaultPath": vault.to_string_lossy(),
            "courses": []
        }));
        assert_eq!(
            pasta_curso_do_dir(casca.to_str().unwrap(), "Materia"),
            Some(curso.to_string_lossy().into_owned()),
            "matéria só descoberta resolve pelo vaultPath gravado no config.json"
        );
        let explicita = casca.join("fora").join("Materia");
        std::fs::create_dir_all(&explicita).unwrap();
        escrever_config(&casca, &serde_json::json!({
            "vaultPath": vault.to_string_lossy(),
            "courses": [{"id": "Materia", "name": "M", "path": explicita.to_string_lossy()}],
            "hiddenCourses": [{"id": "Materia", "path": ""}]
        }));
        assert_eq!(
            pasta_curso_do_dir(casca.to_str().unwrap(), "Materia"),
            Some(explicita.to_string_lossy().into_owned()),
            "config explícito continua vencendo a oculta"
        );
        std::fs::remove_dir_all(&casca).unwrap();
    }

    #[test]
    fn pasta_curso_do_dir_recusa_oculta_com_identidade_153() {
        let casca = dir_temporario("pasta-desc-oculta");
        let vault = casca.join("vault");
        let curso = vault.join("Courses").join("Materia");
        std::fs::create_dir_all(&curso).unwrap();
        std::fs::write(curso.join("_state.md"), "---\ncourse: Materia\n---\n").unwrap();
        escrever_config(&casca, &serde_json::json!({
            "vaultPath": vault.to_string_lossy(),
            "courses": [],
            "hiddenCourses": [{"id": "Materia", "path": ""}]
        }));
        assert_eq!(pasta_curso_do_dir(casca.to_str().unwrap(), "Materia"), None, "oculta por id");
        escrever_config(&casca, &serde_json::json!({
            "vaultPath": vault.to_string_lossy(),
            "courses": [],
            "hiddenCourses": [{"id": "outra", "path": format!("{}/", curso.to_string_lossy())}]
        }));
        assert_eq!(pasta_curso_do_dir(casca.to_str().unwrap(), "Materia"), None, "oculta por caminho com barra final normalizada");
        escrever_config(&casca, &serde_json::json!({
            "vaultPath": vault.to_string_lossy(),
            "courses": [],
            "hiddenCourses": [{"id": "materia", "path": ""}]
        }));
        let dobra = cfg!(any(target_os = "macos", target_os = "windows"));
        let esperado = if dobra {
            None
        } else {
            Some(curso.to_string_lossy().into_owned())
        };
        assert_eq!(
            pasta_curso_do_dir(casca.to_str().unwrap(), "Materia"),
            esperado,
            "identidade da 1.5.3: darwin/win32 dobram caixa; Linux casa exato"
        );
        escrever_config(&casca, &serde_json::json!({
            "vaultPath": vault.to_string_lossy(),
            "courses": [],
            "hiddenCourses": []
        }));
        assert_eq!(
            pasta_curso_do_dir(casca.to_str().unwrap(), "Materia"),
            Some(curso.to_string_lossy().into_owned()),
            "sem oculta, a mesma matéria descoberta é aceita"
        );
        std::fs::remove_dir_all(&casca).unwrap();
    }

    /// Acento em NFC no disco e NFD na config: darwin/win32 casam, Linux não
    /// (valores do `mergeCourses` real da 1.5.3, `desk/courses.cjs:21-25,147-173`).
    #[test]
    fn pasta_curso_do_dir_compara_acento_da_oculta_como_a_153() {
        let casca = dir_temporario("pasta-desc-acento");
        let vault = casca.join("vault");
        let (nfc, nfd) = ("C\u{e1}lculo", "Ca\u{301}lculo");
        let curso = vault.join("Courses").join(nfc);
        std::fs::create_dir_all(&curso).unwrap();
        std::fs::write(curso.join("_state.md"), "x").unwrap();
        let caminho_nfd = vault.join("Courses").join(nfd);
        let dobra = cfg!(any(target_os = "macos", target_os = "windows"));
        for oculta in [
            serde_json::json!({"id": nfd, "path": ""}),
            serde_json::json!({"id": "outra", "path": caminho_nfd.to_string_lossy()}),
            serde_json::json!({"id": "CA\u{301}LCULO", "path": ""}),
        ] {
            escrever_config(&casca, &serde_json::json!({
                "vaultPath": vault.to_string_lossy(), "courses": [], "hiddenCourses": [oculta.clone()]
            }));
            assert_eq!(pasta_curso_do_dir(casca.to_str().unwrap(), nfc).is_none(), dobra, "oculta {oculta}");
        }
        escrever_config(&casca, &serde_json::json!({"vaultPath": vault.to_string_lossy(), "courses": []}));
        assert!(pasta_curso_do_dir(casca.to_str().unwrap(), nfc).is_some());
        assert_eq!(pasta_curso_do_dir(casca.to_str().unwrap(), nfd), None, "o id pedido casa exato, como `entry.id===courseId`");
        std::fs::remove_dir_all(&casca).unwrap();
    }

    #[test]
    fn pasta_curso_do_dir_recusa_nome_parecido_e_pasta_fora_do_cofre_gravado() {
        let casca = dir_temporario("pasta-desc-fora");
        let vault = casca.join("vault");
        for pasta in [vault.join("Courses").join("Materia"), casca.join("outro").join("Courses").join("Fora"), vault.join("NaRaiz")] {
            std::fs::create_dir_all(&pasta).unwrap();
            std::fs::write(pasta.join("_state.md"), "x").unwrap();
        }
        std::fs::create_dir_all(vault.join("Courses").join("SemEstado")).unwrap();
        escrever_config(&casca, &serde_json::json!({"vaultPath": vault.to_string_lossy(), "courses": []}));
        let fora = casca.join("outro").join("Courses").join("Fora");
        for id in ["materia", "Materi", "Materia2", "Materia ", " Materia", "Mat\u{e9}ria", "Fora", "NaRaiz", "SemEstado", fora.to_str().unwrap()] {
            assert_eq!(pasta_curso_do_dir(casca.to_str().unwrap(), id), None, "id {id:?}");
        }
        assert!(pasta_curso_do_dir(casca.to_str().unwrap(), "Materia").is_some());
        std::fs::remove_dir_all(&casca).unwrap();
    }

    #[test]
    fn pasta_curso_do_dir_recusa_id_travessia_inexistente_e_vault_vazio() {
        let casca = dir_temporario("pasta-desc-recusa");
        let vault = casca.join("vault");
        let curso = vault.join("Courses").join("Materia");
        std::fs::create_dir_all(&curso).unwrap();
        std::fs::write(curso.join("_state.md"), "---\ncourse: Materia\n---\n").unwrap();
        escrever_config(&casca, &serde_json::json!({
            "vaultPath": vault.to_string_lossy(),
            "courses": []
        }));
        for id in ["../Materia", "Courses/Materia", "..\\Materia", "Materia/../Materia", "Materia/", "..", "", "Inexistente"] {
            assert_eq!(
                pasta_curso_do_dir(casca.to_str().unwrap(), id),
                None,
                "id {id:?} não é nome exato de pasta da descoberta"
            );
        }
        let pasta_no_dir_casca = casca.join("Courses").join("Materia");
        std::fs::create_dir_all(&pasta_no_dir_casca).unwrap();
        std::fs::write(pasta_no_dir_casca.join("_state.md"), "x").unwrap();
        escrever_config(&casca, &serde_json::json!({
            "vaultPath": "",
            "courses": []
        }));
        assert_eq!(
            pasta_curso_do_dir(casca.to_str().unwrap(), "Materia"),
            None,
            "vaultPath vazio não descobre pasta nenhuma"
        );
        std::fs::remove_file(casca.join("config.json")).unwrap();
        assert_eq!(pasta_curso_do_dir(casca.to_str().unwrap(), "Materia"), None, "config ausente");
        std::fs::remove_dir_all(&casca).unwrap();
    }

    #[test]
    fn pasta_curso_do_dir_ignora_explicito_stale_e_cai_na_descoberta() {
        let casca = dir_temporario("pasta-desc-stale");
        let vault = casca.join("vault");
        let descoberto = vault.join("Courses").join("Materia");
        let descoberto_padrao = vault.join("Courses").join("Physics I");
        let descoberto_sem_config = vault.join("Courses").join("Algorithms II");
        for pasta in [&descoberto, &descoberto_padrao, &descoberto_sem_config] {
            std::fs::create_dir_all(pasta).unwrap();
            std::fs::write(pasta.join("_state.md"), "---\ncourse: x\n---\n").unwrap();
            std::fs::write(pasta.join("aula.md"), b"# Aula\n").unwrap();
        }
        let stale = casca.join("antigo").join("Materia");
        let stale_padrao = casca.join("antigo").join("Physics I");
        for pasta in [&stale, &stale_padrao] {
            assert!(!pasta.exists(), "entrada stale não existe no disco: {}", pasta.display());
        }
        escrever_config(&casca, &serde_json::json!({
            "vaultPath": vault.to_string_lossy(),
            "courses": [
                {"id": "Materia", "name": "Matéria", "path": stale.to_string_lossy()},
                {"id": "Physics I", "name": "", "path": stale_padrao.to_string_lossy()}
            ]
        }));
        let curso = curso_do_dir(casca.to_str().unwrap(), "Materia").expect("descoberta Materia");
        assert_eq!(curso.id, "Materia");
        assert_eq!(curso.nome, "Matéria", "rótulo do config vale para a matéria descoberta");
        assert_eq!(curso.caminho, descoberto.to_string_lossy());
        assert_eq!(
            pasta_curso_do_dir(casca.to_str().unwrap(), "Materia"),
            Some(descoberto.to_string_lossy().into_owned()),
            "caminho é o descoberto no cofre, não o stale do config"
        );
        let padrao = curso_do_dir(casca.to_str().unwrap(), "Physics I").expect("descoberta Physics I");
        assert_eq!(padrao.id, "Physics I");
        assert_eq!(
            padrao.nome, "Physics I",
            "name vazio no config vira o id normalizado (renderer/1.5.3) e sobrescreve o rótulo padrão"
        );
        assert_eq!(padrao.caminho, descoberto_padrao.to_string_lossy());
        let sem_config = curso_do_dir(casca.to_str().unwrap(), "Algorithms II").expect("descoberta sem config");
        assert_eq!(sem_config.id, "Algorithms II");
        assert_eq!(sem_config.nome, "Algoritmos II", "sem linha no config, vale o rótulo padrão 1.5.3");
        assert_eq!(sem_config.caminho, descoberto_sem_config.to_string_lossy());
        std::fs::remove_dir_all(&casca).unwrap();
    }

    #[test]
    fn pasta_curso_do_dir_explicito_existente_com_name_vazio_usa_id() {
        let casca = dir_temporario("pasta-desc-nome-vazio");
        let vault = casca.join("vault");
        let explicita = casca.join("fora").join("Physics I");
        std::fs::create_dir_all(&explicita).unwrap();
        std::fs::write(explicita.join("aula.md"), b"# Aula\n").unwrap();
        escrever_config(&casca, &serde_json::json!({
            "vaultPath": vault.to_string_lossy(),
            "courses": [{"id": "Physics I", "name": "   ", "path": explicita.to_string_lossy()}],
            "hiddenCourses": [{"id": "Physics I", "path": ""}]
        }));
        let curso = curso_do_dir(casca.to_str().unwrap(), "Physics I").expect("explícito existente");
        assert_eq!(curso.id, "Physics I");
        assert_eq!(curso.nome, "Physics I", "name vazio/em branco cai no id, como renderer/1.5.3");
        assert_eq!(
            curso.caminho,
            explicita.to_string_lossy(),
            "config explícito existente continua vencendo a oculta"
        );
        std::fs::remove_dir_all(&casca).unwrap();
    }

    #[test]
    fn pasta_curso_do_dir_aceita_entrada_sem_id_pelo_basename_do_path() {
        let casca = dir_temporario("pasta-desc-sem-id");
        let explicita = casca.join("cursos").join("Materia");
        std::fs::create_dir_all(&explicita).unwrap();
        escrever_config(&casca, &serde_json::json!({
            "courses": [{"name": "Matéria antiga", "path": explicita.to_string_lossy()}]
        }));
        let curso = curso_do_dir(casca.to_str().unwrap(), "Materia").expect("id legado derivado do basename");
        assert_eq!(curso.id, "Materia");
        assert_eq!(curso.nome, "Matéria antiga");
        assert_eq!(curso.caminho, explicita.to_string_lossy());
        assert_eq!(
            pasta_curso_do_dir(casca.to_str().unwrap(), "Materia"),
            Some(explicita.to_string_lossy().into_owned())
        );
        let slug = curso_do_dir(casca.to_str().unwrap(), "materia").expect("slug do renderer");
        assert_eq!(slug.id, "materia");
        assert_eq!(slug.nome, "Matéria antiga");
        assert_eq!(slug.caminho, explicita.to_string_lossy());
        assert_eq!(
            pasta_curso_do_dir(casca.to_str().unwrap(), "materia"),
            Some(explicita.to_string_lossy().into_owned())
        );
        std::fs::remove_dir_all(&casca).unwrap();
    }

    #[test]
    fn pasta_curso_do_dir_slug_do_renderer_para_entradas_sem_id() {
        let casca = dir_temporario("pasta-desc-slug");
        let dir_fisica = casca.join("cursos").join("Physics I");
        let dir_calculo = casca.join("cursos").join("Cálculo I");
        let dir_vazio = casca.join("cursos").join("!!!");
        for pasta in [&dir_fisica, &dir_calculo, &dir_vazio] {
            std::fs::create_dir_all(pasta).unwrap();
        }
        escrever_config(&casca, &serde_json::json!({
            "courses": [
                {"name": "Física", "path": dir_fisica.to_string_lossy()},
                {"path": dir_calculo.to_string_lossy()},
                {"name": "Sem slug", "path": dir_vazio.to_string_lossy()}
            ]
        }));
        let fisica = curso_do_dir(casca.to_str().unwrap(), "physics-i").expect("slug Physics I");
        assert_eq!(fisica.id, "physics-i");
        assert_eq!(fisica.nome, "Física");
        assert_eq!(fisica.caminho, dir_fisica.to_string_lossy());
        let calculo = curso_do_dir(casca.to_str().unwrap(), "calculo-i").expect("slug sem acento");
        assert_eq!(calculo.id, "calculo-i");
        assert_eq!(calculo.nome, "calculo-i", "name vazio cai no id normalizado do renderer");
        assert_eq!(calculo.caminho, dir_calculo.to_string_lossy());
        let vazio = curso_do_dir(casca.to_str().unwrap(), "curso").expect("slug vazio vira curso");
        assert_eq!(vazio.id, "curso");
        assert_eq!(vazio.nome, "Sem slug");
        assert_eq!(vazio.caminho, dir_vazio.to_string_lossy());
        assert_eq!(
            pasta_curso_do_dir(casca.to_str().unwrap(), "Physics I"),
            Some(dir_fisica.to_string_lossy().into_owned()),
            "basename cru continua alias legado do mesmo path"
        );
        std::fs::remove_dir_all(&casca).unwrap();
    }

    #[test]
    fn slug_e_basename_do_curso_config_espelham_normalizar_materia() {
        assert_eq!(slug_do_renderer("Materia"), "materia");
        assert_eq!(slug_do_renderer("Matéria"), "materia");
        assert_eq!(slug_do_renderer("Physics I"), "physics-i");
        assert_eq!(slug_do_renderer("Cálculo I"), "calculo-i");
        assert_eq!(slug_do_renderer("Ação 2"), "acao-2");
        assert_eq!(slug_do_renderer("!!!"), "");
        assert_eq!(basename_do_slug_renderer("/cofre/Courses/Materia"), "Materia");
        assert_eq!(basename_do_slug_renderer("/cofre/Courses/Materia/"), "", "split('/').pop() vazio com barra final");
        assert_eq!(basename_do_slug_renderer(r"C:\cofre\Courses\Materia"), "Materia");
        assert_eq!(basename_do_slug_renderer(r"C:\cofre\Courses\Materia\"), "", "barra final do Windows também vazia");
    }

    #[test]
    fn pasta_curso_do_dir_apara_id_explicito_como_renderer() {
        let casca = dir_temporario("pasta-desc-id-trim");
        let explicita = casca.join("cursos").join("Materia");
        std::fs::create_dir_all(&explicita).unwrap();
        escrever_config(&casca, &serde_json::json!({
            "courses": [
                {"id": "  Materia  ", "name": "Matéria", "path": explicita.to_string_lossy()}
            ]
        }));
        let curso = curso_do_dir(casca.to_str().unwrap(), "Materia").expect("id explícito aparado");
        assert_eq!(curso.id, "Materia");
        assert_eq!(curso.nome, "Matéria");
        assert_eq!(curso.caminho, explicita.to_string_lossy());
        escrever_config(&casca, &serde_json::json!({
            "courses": [
                {"id": "   ", "name": "", "path": explicita.to_string_lossy()}
            ]
        }));
        let derivado = curso_do_dir(casca.to_str().unwrap(), "materia").expect("id em branco deriva o slug");
        assert_eq!(derivado.id, "materia");
        assert_eq!(derivado.nome, "materia", "name vazio cai no id derivado");
        assert_eq!(derivado.caminho, explicita.to_string_lossy());
        std::fs::remove_dir_all(&casca).unwrap();
    }

    #[test]
    fn pasta_curso_do_dir_duplicata_mantem_primeira_linha_como_renderer() {
        let casca = dir_temporario("pasta-desc-duplicata");
        let vault = casca.join("vault");
        std::fs::create_dir_all(&vault).unwrap();
        let stale = casca.join("antigo").join("Materia");
        let existente = casca.join("cursos").join("Materia");
        std::fs::create_dir_all(&existente).unwrap();
        assert!(!stale.exists(), "entrada stale não existe no disco");
        escrever_config(&casca, &serde_json::json!({
            "vaultPath": vault.to_string_lossy(),
            "courses": [
                {"id": "Materia", "name": "Antiga", "path": stale.to_string_lossy()},
                {"id": "Materia", "name": "Nova", "path": existente.to_string_lossy()}
            ]
        }));
        assert!(
            curso_do_dir(casca.to_str().unwrap(), "Materia").is_none(),
            "dedupe por id mantém a 1ª linha (stale); não pula para a 2ª existente"
        );
        assert_eq!(pasta_curso_do_dir(casca.to_str().unwrap(), "Materia"), None);
        let descoberto = vault.join("Courses").join("Materia");
        std::fs::create_dir_all(&descoberto).unwrap();
        std::fs::write(descoberto.join("_state.md"), "---\ncourse: Materia\n---\n").unwrap();
        let descoberta = curso_do_dir(casca.to_str().unwrap(), "Materia").expect("descoberta Materia");
        assert_eq!(descoberta.id, "Materia");
        assert_eq!(descoberta.nome, "Antiga", "rótulo vem da 1ª linha efetiva, não da duplicata descartada");
        assert_eq!(descoberta.caminho, descoberto.to_string_lossy());
        escrever_config(&casca, &serde_json::json!({
            "courses": [
                {"id": "Materia", "name": "Primeira", "path": existente.to_string_lossy()},
                {"id": "Materia", "name": "Segunda", "path": descoberto.to_string_lossy()}
            ]
        }));
        let primeira = curso_do_dir(casca.to_str().unwrap(), "Materia").expect("1ª linha existente");
        assert_eq!(primeira.nome, "Primeira");
        assert_eq!(primeira.caminho, existente.to_string_lossy());
        std::fs::remove_dir_all(&casca).unwrap();
    }

    #[test]
    fn basename_do_curso_config_lida_com_separadores() {
        assert_eq!(basename_caminho_config("/cofre/Courses/Materia"), "Materia");
        assert_eq!(basename_caminho_config("/cofre/Courses/Materia/"), "Materia");
        assert_eq!(basename_caminho_config(r"C:\cofre\Courses\Materia\"), "Materia");
        assert_eq!(basename_caminho_config("Materia"), "Materia");
        assert_eq!(basename_caminho_config("/"), "");
        assert_eq!(basename_caminho_config(""), "");
    }

    #[test]
    fn pasta_curso_do_dir_ignora_explicito_stale_sem_descoberta() {
        let casca = dir_temporario("pasta-desc-stale-sem-cofre");
        let vault = casca.join("vault");
        std::fs::create_dir_all(&vault).unwrap();
        let stale = casca.join("antigo").join("Materia");
        escrever_config(&casca, &serde_json::json!({
            "vaultPath": vault.to_string_lossy(),
            "courses": [{"id": "Materia", "name": "Matéria", "path": stale.to_string_lossy()}]
        }));
        assert!(curso_do_dir(casca.to_str().unwrap(), "Materia").is_none(), "stale sem descoberta");
        assert_eq!(pasta_curso_do_dir(casca.to_str().unwrap(), "Materia"), None);
        escrever_config(&casca, &serde_json::json!({
            "vaultPath": vault.to_string_lossy(),
            "courses": [{"id": "Materia", "name": "Matéria", "path": ""}]
        }));
        assert_eq!(pasta_curso_do_dir(casca.to_str().unwrap(), "Materia"), None, "path vazio não casa");
        std::fs::remove_dir_all(&casca).unwrap();
    }

    #[test]
    fn config_lida_lista_so_caminhos_de_curso_existentes() {
        let dir = dir_temporario("cursos-existentes");
        let presente = dir.join("presente");
        std::fs::create_dir_all(&presente).unwrap();
        let ausente = dir.join("ausente");
        let config = serde_json::json!({
            "courses": [
                {"id": "a", "name": "A", "path": presente.to_string_lossy()},
                {"id": "b", "name": "B", "path": ausente.to_string_lossy()},
                {"id": "c", "name": "C", "path": ""}
            ]
        });
        let existentes = caminhos_cursos_existentes(Some(&config));
        assert_eq!(existentes, vec![presente.to_string_lossy().into_owned()]);
        assert!(caminhos_cursos_existentes(None).is_empty());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn biblioteca_da_materia_devolve_subpastas_relativas() {
        let dir = dir_temporario("biblioteca");
        let casca = dir_temporario("biblioteca-casca");
        let apoio = dir.join("Apoio").join("Tabelas");
        std::fs::create_dir_all(&apoio).unwrap();
        std::fs::write(dir.join("Aula.pdf"), b"%PDF").unwrap();
        std::fs::write(apoio.join("Tabela.pdf"), b"%PDF").unwrap();
        let cfg = serde_json::json!({"courses": [{"id": "c1", "path": dir}]});
        std::fs::write(casca.join("config.json"), cfg.to_string()).unwrap();
        let concessoes = crate::concessoes::EstadoConcessoes::novo();

        let pdfs = listar_pdfs_autorizados(
            &casca.to_string_lossy(),
            &dir.to_string_lossy(),
            &concessoes,
        )
        .unwrap();
        assert_eq!(pdfs.len(), 2);
        assert_eq!(pdfs[0].name, "Aula.pdf");
        assert_eq!(pdfs[0].folder, "");
        assert_eq!(pdfs[1].name, "Tabela.pdf");
        assert_eq!(pdfs[1].folder, "Apoio/Tabelas");
        assert!(concessoes.autorizado_leitor(&crate::caminho::canonico(dir.join("Aula.pdf")).unwrap()));
        std::fs::remove_dir_all(&dir).unwrap();
        std::fs::remove_dir_all(&casca).unwrap();
    }

    #[test]
    fn primeira_abertura_usa_documentos_nativos_e_preserva_cofre_configurado() {
        let documentos = dir_temporario("documentos");
        let concessoes = crate::concessoes::EstadoConcessoes::novo();
        let padrao = entregar_sugestoes_primeira(&concessoes, None, &documentos);
        assert_eq!(Path::new(&padrao.data_folder), documentos.join("Summa"));
        assert!(padrao.obsidian_vault.is_empty());
        assert!(
            !documentos.join("Summa").exists(),
            "defaults só entregam; não criam pasta"
        );
        assert!(concessoes.pasta_primeira_autorizada(&padrao.data_folder));
        preparar_pasta(&concessoes, &padrao.data_folder).unwrap();
        assert!(documentos.join("Summa").is_dir());
        assert_eq!(
            preparar_pasta(&concessoes, &padrao.data_folder).unwrap(),
            padrao.data_folder,
            "preparar em pasta existente é idempotente"
        );

        let obsidian = documentos.join("Obsidian Vault");
        std::fs::create_dir(&obsidian).unwrap();
        let personalizado = documentos.join("Minhas notas");
        let config = serde_json::json!({ "vaultPath": personalizado });
        let sugestoes = entregar_sugestoes_primeira(&concessoes, Some(&config), &documentos);
        assert_eq!(Path::new(&sugestoes.data_folder), personalizado);
        assert_eq!(Path::new(&sugestoes.obsidian_vault), obsidian);
        assert!(concessoes.pasta_primeira_autorizada(&sugestoes.data_folder));
        assert!(concessoes.pasta_primeira_autorizada(&sugestoes.obsidian_vault));
        assert!(!personalizado.exists());
        preparar_pasta(&concessoes, &sugestoes.data_folder).unwrap();
        assert!(personalizado.is_dir());
        std::fs::remove_dir_all(documentos).unwrap();
    }

    #[test]
    fn primeira_defaults_nao_gravam_em_disco_e_so_entregam_o_nao_vazio() {
        let base = dir_temporario("primeira-defaults-disco");
        let documentos = base.join("Documentos");
        std::fs::create_dir_all(&documentos).unwrap();
        let concessoes = crate::concessoes::EstadoConcessoes::novo();

        let padrao = entregar_sugestoes_primeira(&concessoes, None, &documentos);
        assert!(Path::new(&padrao.data_folder).is_absolute());
        assert!(!Path::new(&padrao.data_folder).exists());
        assert!(!documentos.join("Summa").exists());
        assert!(padrao.obsidian_vault.is_empty());
        assert!(concessoes.pasta_primeira_autorizada(&padrao.data_folder));
        assert!(!concessoes.pasta_primeira_autorizada(""));

        let cofre = documentos.join("Obsidian Vault");
        std::fs::create_dir(&cofre).unwrap();
        let configurado = base.join("Vault Configurado");
        let config = serde_json::json!({ "vaultPath": configurado });
        let sugestoes = entregar_sugestoes_primeira(&concessoes, Some(&config), &documentos);
        assert_eq!(Path::new(&sugestoes.data_folder), configurado);
        assert_eq!(Path::new(&sugestoes.obsidian_vault), cofre);
        assert!(
            !configurado.exists(),
            "defaults não criam o dataFolder configurado"
        );
        assert!(concessoes.pasta_primeira_autorizada(&sugestoes.data_folder));
        assert!(concessoes.pasta_primeira_autorizada(&sugestoes.obsidian_vault));
        std::fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn primeira_preparar_aceita_picker_campo_primeira_e_caminho_novo() {
        let base = dir_temporario("primeira-picker");
        let documentos = base.join("Documentos");
        std::fs::create_dir_all(&documentos).unwrap();
        let concessoes = crate::concessoes::EstadoConcessoes::novo();
        let nova = documentos.join("Dados").join("Novos");
        assert!(!nova.exists());

        crate::janela::registrar_concessao_escolha(
            &concessoes,
            "pasta",
            Some("primeira"),
            Some(nova.to_str().unwrap()),
            true,
        );
        assert!(concessoes.pasta_primeira_autorizada(&nova));
        let texto = nova.to_string_lossy().into_owned();
        assert_eq!(preparar_pasta(&concessoes, &texto).unwrap(), texto);
        assert!(nova.is_dir());
        assert_eq!(
            preparar_pasta(&concessoes, &texto).unwrap(),
            texto,
            "idempotente depois de criada"
        );

        let outra = documentos.join("Outra");
        crate::janela::registrar_concessao_escolha(
            &concessoes,
            "pasta",
            None,
            Some(outra.to_str().unwrap()),
            true,
        );
        crate::janela::registrar_concessao_escolha(
            &concessoes,
            "pasta-criar",
            Some("primeira"),
            Some(outra.to_str().unwrap()),
            true,
        );
        assert!(!concessoes.pasta_primeira_autorizada(&outra));
        assert_eq!(
            preparar_pasta(&concessoes, &outra.to_string_lossy()).unwrap_err(),
            "Escolha uma pasta de dados válida."
        );
        assert!(
            !outra.exists(),
            "picker sem campo primeira não autoriza criação"
        );
        std::fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn primeira_costura_sem_picker_nativo_nao_autoriza_pasta() {
        let base = dir_temporario("primeira-nao-nativo");
        let concessoes = crate::concessoes::EstadoConcessoes::novo();
        let pasta = base.join("Dados");
        crate::janela::registrar_concessao_escolha(
            &concessoes,
            "pasta",
            Some("primeira"),
            Some(pasta.to_str().unwrap()),
            false,
        );
        assert!(!concessoes.pasta_primeira_autorizada(&pasta));
        assert_eq!(
            preparar_pasta(&concessoes, &pasta.to_string_lossy()).unwrap_err(),
            "Escolha uma pasta de dados válida."
        );
        assert!(!pasta.exists(), "costura de prova não cria pasta pela primeira abertura");
        std::fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn primeira_preparar_normaliza_pontos_e_recusa_travessia_para_fora() {
        let base = dir_temporario("primeira-normaliza");
        let concessoes = crate::concessoes::EstadoConcessoes::novo();
        let entregue = base.join("Dados");
        crate::janela::registrar_concessao_escolha(
            &concessoes,
            "pasta",
            Some("primeira"),
            Some(entregue.to_str().unwrap()),
            true,
        );
        let sep = std::path::MAIN_SEPARATOR;
        let base_txt = base.to_string_lossy();
        let equivalente = format!("{base_txt}{sep}.{sep}x{sep}..{sep}Dados{sep}");
        assert_eq!(
            preparar_pasta(&concessoes, &equivalente).unwrap(),
            equivalente
        );
        assert!(entregue.is_dir(), "cria a pasta entregue normalizada");
        assert!(
            !base.join("x").exists(),
            "'x/..' não cria diretório intermediário"
        );

        let fora = format!("{base_txt}{sep}Dados{sep}..{sep}Fora");
        assert_eq!(
            preparar_pasta(&concessoes, &fora).unwrap_err(),
            "Escolha uma pasta de dados válida."
        );
        assert!(!base.join("Fora").exists(), "'..' para fora não cria pasta");

        for invalido in [
            String::new(),
            "   ".into(),
            "relativa/Dados".into(),
            format!("{}{}", entregue.to_string_lossy(), '\0'),
        ] {
            assert_eq!(
                preparar_pasta(&concessoes, &invalido).unwrap_err(),
                "Escolha uma pasta de dados válida.",
                "entrada inválida {invalido:?}"
            );
        }

        let fora_existente = base.join("Fora Existente");
        std::fs::create_dir_all(&fora_existente).unwrap();
        let fora_filha = fora_existente.join("Filha");
        assert_eq!(
            preparar_pasta(&concessoes, &fora_existente.to_string_lossy()).unwrap_err(),
            "Escolha uma pasta de dados válida.",
            "pasta absoluta existente fora do conjunto recusa"
        );
        assert_eq!(
            preparar_pasta(&concessoes, &fora_filha.to_string_lossy()).unwrap_err(),
            "Escolha uma pasta de dados válida.",
            "filha de pasta fora do conjunto recusa"
        );
        assert!(
            !fora_filha.exists(),
            "pasta fora do conjunto não pode ser criada"
        );
        std::fs::remove_dir_all(base).unwrap();
    }

    fn sobras_temporarias(dir: &Path) -> Vec<String> {
        std::fs::read_dir(dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .filter(|nome| nome.contains(".tmp-"))
            .collect()
    }

    #[test]
    fn gravar_atomico_publica_sem_leitura_rasgada_sob_concorrencia() {
        // Dois escritores no mesmo arquivo (o estado da casca: save do
        // renderer × mini) nunca deixam quem lê ver o arquivo pela metade:
        // toda leitura é um payload inteiro ou o outro (R2-15).
        let dir = dir_temporario("corrida");
        let alvo = dir.join("estado.json");
        let payload_a = format!("{{\"v\":\"a\",\"blob\":\"{}\"}}", "a".repeat(300_000));
        let payload_b = format!("{{\"v\":\"b\",\"blob\":\"{}\"}}", "b".repeat(300_000));
        gravar_atomico(&alvo, payload_a.as_bytes()).unwrap();
        let parar = AtomicBool::new(false);
        let leituras = AtomicUsize::new(0);
        std::thread::scope(|escopo| {
            let leitor = escopo.spawn(|| {
                while !parar.load(AtomicOrdering::Relaxed) {
                    let texto = ler_texto_com_retry(&alvo).expect("estado legível");
                    assert!(
                        texto == payload_a || texto == payload_b,
                        "leitura rasgada: {} bytes vistos",
                        texto.len()
                    );
                    leituras.fetch_add(1, AtomicOrdering::Relaxed);
                    std::thread::yield_now();
                }
            });
            let escritor_a = escopo.spawn(|| {
                for _ in 0..40 {
                    gravar_atomico(&alvo, payload_a.as_bytes()).expect("escrita A");
                }
            });
            let escritor_b = escopo.spawn(|| {
                for _ in 0..40 {
                    gravar_atomico(&alvo, payload_b.as_bytes()).expect("escrita B");
                }
            });
            let fim_a = escritor_a.join();
            let fim_b = escritor_b.join();
            parar.store(true, AtomicOrdering::Relaxed);
            leitor.join().unwrap();
            if let Err(erro) = fim_a {
                std::panic::resume_unwind(erro);
            }
            if let Err(erro) = fim_b {
                std::panic::resume_unwind(erro);
            }
        });
        assert!(leituras.load(AtomicOrdering::Relaxed) > 0, "leitor observou escritas");
        let ultimo = ler_texto_com_retry(&alvo).unwrap();
        assert!(ultimo == payload_a || ultimo == payload_b, "conteúdo final inteiro");
        assert!(sobras_temporarias(&dir).is_empty(), "sem temporário sobrando");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn renomear_com_retry_repete_no_windows_ate_passar_com_esperas_crescentes() {
        // Espelha o `renameWithWindowsRetry` fiel (`json-file.cjs:96-110`)
        // com as deps injetáveis: EBUSY três vezes e passa na quarta.
        use std::cell::{Cell, RefCell};
        let tentativas = Cell::new(0usize);
        let esperas: RefCell<Vec<Duration>> = RefCell::new(Vec::new());
        let renomear = |_de: &Path, _para: &Path| -> Result<(), std::io::Error> {
            let n = tentativas.get() + 1;
            tentativas.set(n);
            if n < 4 {
                Err(std::io::Error::new(std::io::ErrorKind::PermissionDenied, "simulado"))
            } else {
                Ok(())
            }
        };
        renomear_com_retry_costura(
            Path::new("de"),
            Path::new("para"),
            true,
            &renomear,
            &|d| esperas.borrow_mut().push(d),
        )
        .expect("rename passa após as repetições");
        assert_eq!(tentativas.get(), 4, "três falhas transitórias + sucesso");
        assert_eq!(
            esperas.borrow().as_slice(),
            [Duration::from_millis(50), Duration::from_millis(100), Duration::from_millis(150)],
            "espera fiel de 50ms x tentativa"
        );
    }

    #[test]
    fn renomear_com_retry_desiste_na_oitava_tentativa_no_windows() {
        use std::cell::{Cell, RefCell};
        let tentativas = Cell::new(0usize);
        let esperas: RefCell<Vec<Duration>> = RefCell::new(Vec::new());
        let renomear = |_de: &Path, _para: &Path| -> Result<(), std::io::Error> {
            tentativas.set(tentativas.get() + 1);
            Err(std::io::Error::from_raw_os_error(32))
        };
        let erro = renomear_com_retry_costura(
            Path::new("de"),
            Path::new("para"),
            true,
            &renomear,
            &|d| esperas.borrow_mut().push(d),
        )
        .unwrap_err();
        assert_eq!(tentativas.get(), 8, "teto fiel de 8 tentativas");
        assert_eq!(esperas.borrow().len(), 7, "sete esperas entre oito tentativas");
        assert_eq!(erro.raw_os_error(), Some(32), "o erro final é o da última tentativa: {erro}");
    }

    #[test]
    fn renomear_com_retry_nao_repete_fora_do_windows_nem_erro_permanente() {
        use std::cell::Cell;
        let tentativas = Cell::new(0usize);
        let renomear = |_de: &Path, _para: &Path| -> Result<(), std::io::Error> {
            tentativas.set(tentativas.get() + 1);
            Err(std::io::Error::new(std::io::ErrorKind::PermissionDenied, "simulado"))
        };
        let _ = renomear_com_retry_costura(Path::new("de"), Path::new("para"), false, &renomear, &|_| {});
        assert_eq!(tentativas.get(), 1, "fora do Windows o erro sobe na hora, como na fiel");

        let tentativas2 = Cell::new(0usize);
        let renomear2 = |_de: &Path, _para: &Path| -> Result<(), std::io::Error> {
            tentativas2.set(tentativas2.get() + 1);
            Err(std::io::Error::new(std::io::ErrorKind::NotFound, "simulado"))
        };
        let _ = renomear_com_retry_costura(Path::new("de"), Path::new("para"), true, &renomear2, &|_| {});
        assert_eq!(tentativas2.get(), 1, "erro permanente não repete nem no Windows");
    }

    #[test]
    fn ler_com_retry_repete_no_windows_ate_passar_com_esperas_crescentes() {
        // Espelha o retry de leitura do Windows: AccessDenied (erro 5)
        // transitório duas vezes e o conteúdo chega na terceira.
        use std::cell::{Cell, RefCell};
        let tentativas = Cell::new(0usize);
        let esperas: RefCell<Vec<Duration>> = RefCell::new(Vec::new());
        let ler = || -> Result<String, std::io::Error> {
            let n = tentativas.get() + 1;
            tentativas.set(n);
            if n < 3 {
                Err(std::io::Error::from_raw_os_error(5))
            } else {
                Ok("conteudo".to_string())
            }
        };
        let texto = ler_com_retry_costura(true, &ler, &|d| esperas.borrow_mut().push(d))
            .expect("leitura passa após o transitório");
        assert_eq!(texto, "conteudo");
        assert_eq!(tentativas.get(), 3, "duas falhas transitórias + sucesso");
        assert_eq!(
            esperas.borrow().as_slice(),
            [Duration::from_millis(50), Duration::from_millis(100)],
            "espera de 50ms x tentativa, como no rename fiel"
        );
    }

    #[test]
    fn ler_com_retry_esgotado_devolve_o_erro_real_nao_vazio() {
        // Esgotadas as tentativas, o erro real sobe: nunca um conteúdo
        // vazio/default que o chamador regrave por cima do arquivo bom.
        use std::cell::{Cell, RefCell};
        let tentativas = Cell::new(0usize);
        let esperas: RefCell<Vec<Duration>> = RefCell::new(Vec::new());
        let ler = || -> Result<String, std::io::Error> {
            tentativas.set(tentativas.get() + 1);
            Err(std::io::Error::from_raw_os_error(32))
        };
        let erro = ler_com_retry_costura(true, &ler, &|d| esperas.borrow_mut().push(d)).unwrap_err();
        assert_eq!(tentativas.get(), 8, "teto de 8 tentativas, como o rename");
        assert_eq!(esperas.borrow().len(), 7, "sete esperas entre oito tentativas");
        assert_eq!(erro.raw_os_error(), Some(32), "o erro final é o da última tentativa: {erro}");
    }

    #[test]
    fn ler_com_retry_nao_repete_fora_do_windows_nem_erro_permanente() {
        use std::cell::Cell;
        let tentativas = Cell::new(0usize);
        let ler = || -> Result<String, std::io::Error> {
            tentativas.set(tentativas.get() + 1);
            Err(std::io::Error::from_raw_os_error(5))
        };
        let _ = ler_com_retry_costura(false, &ler, &|_| {});
        assert_eq!(tentativas.get(), 1, "fora do Windows o erro sobe na hora");

        let tentativas2 = Cell::new(0usize);
        let ler2 = || -> Result<String, std::io::Error> {
            tentativas2.set(tentativas2.get() + 1);
            Err(std::io::Error::new(std::io::ErrorKind::NotFound, "simulado"))
        };
        let _ = ler_com_retry_costura(true, &ler2, &|_| {});
        assert_eq!(tentativas2.get(), 1, "NotFound não repete: arquivo ausente é resposta, não transitório");

        let tentativas3 = Cell::new(0usize);
        let ler3 = || -> Result<Vec<u8>, std::io::Error> {
            tentativas3.set(tentativas3.get() + 1);
            Err(std::io::Error::new(std::io::ErrorKind::InvalidData, "simulado"))
        };
        let _ = ler_com_retry_costura(true, &ler3, &|_| {});
        assert_eq!(tentativas3.get(), 1, "erro permanente não repete nem no Windows");
    }

    #[test]
    fn gravar_atomico_rename_falhando_preserva_destino_e_limpa_temporario() {
        // Rename impossível (destino é pasta): erro nomeado, destino intacto
        // e nenhum temporário órfão ao lado (o regime do atomicWrite fiel).
        let dir = dir_temporario("rename");
        let destino = dir.join("estado.json");
        std::fs::create_dir(&destino).unwrap();
        let erro = gravar_atomico(&destino, b"{\"tema\":\"x\"}").unwrap_err();
        assert!(erro.contains("rename"), "{erro}");
        assert!(erro.contains("recebido") && erro.contains("esperado"), "erro nomeia recebido e esperado: {erro}");
        assert!(destino.is_dir(), "destino preservado");
        assert!(sobras_temporarias(&dir).is_empty(), "temporário limpo após a falha");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn gravar_atomico_escrita_interrompida_preserva_destino_e_limpa_temporario() {
        let dir = dir_temporario("interrompida");
        let alvo = dir.join("estado.json");
        let anterior = br#"{"tema":"claro","itens":[1,2,3]}"#;
        gravar_atomico(&alvo, anterior).unwrap();
        let escrever_meio = |arquivo: &mut std::fs::File, bytes: &[u8]| -> Result<(), std::io::Error> {
            use std::io::Write as _;
            arquivo.write_all(&bytes[..bytes.len() / 2])?;
            Err(std::io::Error::new(
                std::io::ErrorKind::Other,
                "falha simulada no meio da escrita",
            ))
        };
        let erro = gravar_atomico_costura(
            &alvo,
            br#"{"tema":"escuro","itens":[9,8,7,6,5]}"#,
            false,
            &escrever_meio,
            &|de, para| std::fs::rename(de, para),
        )
        .unwrap_err();
        assert_eq!(std::fs::read(&alvo).unwrap(), anterior, "destino não pode ficar truncado");
        /* A mensagem formata o caminho com `{:?}`: no Windows as `\\` saem
           escapadas e o `display()` cru não casava (CI 50088408709). */
        let caminho = format!("{:?}", alvo);
        assert!(erro.mensagem.contains(&caminho), "erro cita o caminho recebido: {}", erro.mensagem);
        assert!(erro.mensagem.contains("esperado"), "erro cita o esperado: {}", erro.mensagem);
        assert!(sobras_temporarias(&dir).is_empty(), "temporário interrompido foi limpo");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn gravar_atomico_detalhado_nomeia_codigo_do_erro_de_escrita() {
        let dir = dir_temporario("codigo-erro");
        let alvo = dir.join("config.json");
        let erro = gravar_atomico_costura(
            &alvo,
            b"{}",
            false,
            &|_, _| Err(std::io::Error::new(std::io::ErrorKind::PermissionDenied, "negado")),
            &|de, para| std::fs::rename(de, para),
        )
        .unwrap_err();
        assert_eq!(erro.codigo, "EACCES");
        assert!(erro.mensagem.contains("esperado gravar e sincronizar"), "{}", erro.mensagem);
        let serializado = serde_json::to_string(&ErroConfigGravar {
            message: erro.mensagem,
            code: erro.codigo,
        })
        .unwrap();
        assert!(serializado.contains("\"message\":\"gravar_atomico:"), "{serializado}");
        assert!(serializado.contains("\"code\":\"EACCES\""), "{serializado}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn gravar_por_cima_de_config_ilegivel_guarda_a_copia() {
        let dir = dir_temporario("ilegivel");
        std::fs::write(dir.join("config.json"), "{cortado").unwrap();
        let executaveis = crate::executaveis::EstadoExecutaveis::novo();
        gravar_config_de_teste(&dir, config_minima_executaveis("", "", ""), &executaveis, "darwin", "");
        let copia = std::fs::read_dir(&dir)
            .unwrap()
            .flatten()
            .find(|e| e.file_name().to_string_lossy().starts_with("config.json.corrompido-"))
            .expect("cópia do ilegível");
        assert_eq!(std::fs::read_to_string(copia.path()).unwrap(), "{cortado");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn gravar_atomico_substitui_destino_existente_inteiro() {
        let dir = dir_temporario("substitui");
        let alvo = dir.join("estado.json");
        gravar_atomico(&alvo, br#"{"v":1}"#).unwrap();
        let novo = br#"{"v":2,"maior":"conteudo completo do estado novo"}"#;
        gravar_atomico(&alvo, novo).unwrap();
        assert_eq!(std::fs::read(&alvo).unwrap(), novo);
        assert!(sobras_temporarias(&dir).is_empty(), "sem temporário sobrando");
        std::fs::remove_dir_all(&dir).ok();
    }

    fn config_minima_executaveis(xournal: &str, opencode: &str, claude: &str) -> Value {
        serde_json::json!({
            "vaultPath": "/tmp/cofre",
            "runtimePath": "",
            "piPath": "",
            "claudePath": claude,
            "xournalPath": xournal,
            "opencodePath": opencode,
            "courses": [],
            "hiddenCourses": [],
            "desk": {}
        })
    }

    fn log_do_dir(dir: &Path) -> String {
        std::fs::read_to_string(dir.join("desk.log")).unwrap_or_default()
    }

    fn gravar_config_de_teste(
        dir: &Path,
        entrada: Value,
        executaveis: &crate::executaveis::EstadoExecutaveis,
        plataforma: &str,
        detectado: &str,
    ) -> Value {
        gravar_config_normalizado(
            &dir.to_string_lossy(),
            entrada,
            executaveis,
            plataforma,
            detectado,
            false,
        )
        .expect("gravação da fixture")
    }

    #[test]
    fn casca_config_gravar_recusa_troca_arbitraria_de_executaveis_sem_lembrar() {
        let dir = dir_temporario("config-gravar-executaveis");
        let salvo = config_minima_executaveis("/salvo/xournalpp", "/salvo/opencode", "/salvo/claude");
        std::fs::write(dir.join("config.json"), serde_json::to_string_pretty(&salvo).unwrap()).unwrap();
        let executaveis = crate::executaveis::EstadoExecutaveis::novo();
        let entrada = config_minima_executaveis("/arbitrario/xournalpp", "/arbitrario/opencode", "/arbitrario/claude");
        let gravada = gravar_config_de_teste(&dir, entrada, &executaveis, "macos", "");
        assert_eq!(gravada["xournalPath"], "/salvo/xournalpp");
        assert_eq!(gravada["opencodePath"], "/salvo/opencode");
        assert_eq!(gravada["claudePath"], "/salvo/claude");
        let disco = ler_json_objeto(&dir.join("config.json")).expect("config gravado");
        assert_eq!(disco["xournalPath"], "/salvo/xournalpp");
        assert_eq!(disco["opencodePath"], "/salvo/opencode");
        assert_eq!(disco["claudePath"], "/salvo/claude");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn casca_config_gravar_aceita_executavel_entregue_pelo_host() {
        let dir = dir_temporario("config-gravar-entregue");
        let salvo = config_minima_executaveis("/salvo/xournalpp", "/salvo/opencode", "/salvo/claude");
        std::fs::write(dir.join("config.json"), serde_json::to_string_pretty(&salvo).unwrap()).unwrap();
        let executaveis = crate::executaveis::EstadoExecutaveis::novo();
        executaveis.lembrar("xournalPath", "/entregue/xournalpp");
        executaveis.lembrar("opencodePath", "/entregue/opencode");
        let entrada = config_minima_executaveis("/entregue/xournalpp", "/entregue/opencode", "/arbitrario/claude");
        let gravada = gravar_config_de_teste(&dir, entrada, &executaveis, "macos", "");
        assert_eq!(gravada["xournalPath"], "/entregue/xournalpp");
        assert_eq!(gravada["opencodePath"], "/entregue/opencode");
        assert_eq!(gravada["claudePath"], "/salvo/claude", "claudePath segue protegido sem seletor");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn casca_config_gravar_linux_aceita_xournal_autodetectado_como_salvo_em_memoria() {
        let dir = dir_temporario("config-gravar-linux-xournal");
        let salvo = config_minima_executaveis("", "/salvo/opencode", "/salvo/claude");
        std::fs::write(dir.join("config.json"), serde_json::to_string_pretty(&salvo).unwrap()).unwrap();
        let executaveis = crate::executaveis::EstadoExecutaveis::novo();
        let entrada = config_minima_executaveis("/usr/bin/xournalpp", "/salvo/opencode", "/salvo/claude");
        let gravada = gravar_config_de_teste(&dir, entrada, &executaveis, "linux", "/usr/bin/xournalpp");
        assert_eq!(gravada["xournalPath"], "/usr/bin/xournalpp");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn casca_config_gravar_tipo_errado_ou_chave_ausente_preserva_executavel_salvo() {
        let casos: Vec<(&str, Option<Value>)> = vec![
            ("numero", Some(serde_json::json!(123))),
            ("nulo", Some(Value::Null)),
            ("objeto", Some(serde_json::json!({}))),
            ("ausente", None),
        ];
        for (rotulo, valor) in casos {
            let dir = dir_temporario(&format!("config-gravar-tipo-{rotulo}"));
            let salvo = config_minima_executaveis("/salvo/xournalpp", "/salvo/opencode", "/salvo/claude");
            std::fs::write(dir.join("config.json"), serde_json::to_string_pretty(&salvo).unwrap()).unwrap();
            let executaveis = crate::executaveis::EstadoExecutaveis::novo();
            let mut entrada = config_minima_executaveis("/salvo/xournalpp", "/salvo/opencode", "/salvo/claude");
            if let Some(valor) = valor {
                entrada["xournalPath"] = valor;
            } else {
                entrada.as_object_mut().unwrap().remove("xournalPath");
            }
            let gravada = gravar_config_de_teste(&dir, entrada, &executaveis, "macos", "");
            assert_eq!(gravada["xournalPath"], "/salvo/xournalpp", "{rotulo}: salvo preservado");
            assert!(
                log_do_dir(&dir).contains("xournalPath ignorado: o caminho muda só pelo botão Escolher ou Detectar"),
                "{rotulo}: recusa registrada"
            );
            std::fs::remove_dir_all(&dir).ok();
        }
    }

    #[test]
    fn casca_config_gravar_executavel_lembrado_nao_vaza_entre_campos() {
        let dir = dir_temporario("config-gravar-cruzamento");
        let salvo = config_minima_executaveis("/salvo/xournalpp", "/salvo/opencode", "/salvo/claude");
        std::fs::write(dir.join("config.json"), serde_json::to_string_pretty(&salvo).unwrap()).unwrap();
        let executaveis = crate::executaveis::EstadoExecutaveis::novo();
        executaveis.lembrar("xournalPath", "/entregue/xournalpp");
        let entrada = config_minima_executaveis("/entregue/xournalpp", "/entregue/xournalpp", "/entregue/xournalpp");
        let gravada = gravar_config_de_teste(&dir, entrada, &executaveis, "macos", "");
        assert_eq!(gravada["xournalPath"], "/entregue/xournalpp", "campo dono aceita o entregue");
        assert_eq!(gravada["opencodePath"], "/salvo/opencode", "memória de xournal não libera opencode");
        assert_eq!(gravada["claudePath"], "/salvo/claude", "memória de xournal não libera claude");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn casca_config_gravar_aceita_limpar_executaveis_para_automatico() {
        let dir = dir_temporario("config-gravar-limpeza");
        let salvo = config_minima_executaveis("/salvo/xournalpp", "/salvo/opencode", "/salvo/claude");
        std::fs::write(dir.join("config.json"), serde_json::to_string_pretty(&salvo).unwrap()).unwrap();
        let executaveis = crate::executaveis::EstadoExecutaveis::novo();
        let entrada = config_minima_executaveis("", "", "");
        let gravada = gravar_config_de_teste(&dir, entrada, &executaveis, "macos", "");
        assert_eq!(gravada["xournalPath"], "");
        assert_eq!(gravada["opencodePath"], "");
        assert_eq!(gravada["claudePath"], "");
        assert!(!log_do_dir(&dir).contains("ignorado"), "limpeza legítima não vira recusa");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn casca_config_gravar_aviso_de_recusa_nao_vaza_caminho_recusado() {
        let dir = dir_temporario("config-gravar-log-recusa");
        let salvo = config_minima_executaveis("/salvo/xournalpp", "/salvo/opencode", "/salvo/claude");
        std::fs::write(dir.join("config.json"), serde_json::to_string_pretty(&salvo).unwrap()).unwrap();
        let executaveis = crate::executaveis::EstadoExecutaveis::novo();
        let recusado = "/arbitrario/xournalpp-com-segredo";
        let entrada = config_minima_executaveis(recusado, "/salvo/opencode", "/salvo/claude");
        let gravada = gravar_config_de_teste(&dir, entrada, &executaveis, "macos", "");
        assert_eq!(gravada["xournalPath"], "/salvo/xournalpp");
        let log = log_do_dir(&dir);
        let linhas: Vec<&str> = log.lines().collect();
        assert_eq!(linhas.len(), 1, "só o campo recusado gera aviso: {log}");
        let linha: Value = serde_json::from_str(linhas[0]).unwrap();
        assert_eq!(linha["area"], "config");
        assert_eq!(linha["level"], "info");
        assert_eq!(linha["msg"], "xournalPath ignorado: o caminho muda só pelo botão Escolher ou Detectar");
        assert!(!log.contains(recusado), "o aviso não pode vazar o caminho recusado: {log}");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn casca_config_gravar_linux_virgem_aceita_detectado_sem_leitura_previa() {
        let dir = dir_temporario("config-gravar-linux-virgem");
        assert!(!dir.join("config.json").exists(), "a instalação do teste começa virgem");
        let executaveis = crate::executaveis::EstadoExecutaveis::novo();
        let entrada = config_minima_executaveis("/usr/bin/xournalpp", "", "");
        let gravada = gravar_config_de_teste(&dir, entrada, &executaveis, "linux", "/usr/bin/xournalpp");
        assert_eq!(gravada["xournalPath"], "/usr/bin/xournalpp");
        let disco = ler_json_objeto(&dir.join("config.json")).expect("config gravado");
        assert_eq!(disco["xournalPath"], "/usr/bin/xournalpp");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn casca_config_gravar_linux_com_xournal_vazio_preserva_automatico_contra_arbitrario() {
        let dir = dir_temporario("config-gravar-linux-vazio");
        let salvo = config_minima_executaveis("", "/salvo/opencode", "/salvo/claude");
        std::fs::write(dir.join("config.json"), serde_json::to_string_pretty(&salvo).unwrap()).unwrap();
        let executaveis = crate::executaveis::EstadoExecutaveis::novo();
        let recusado = "/arbitrario/xournalpp";
        let entrada = config_minima_executaveis(recusado, "/salvo/opencode", "/salvo/claude");
        let gravada = gravar_config_de_teste(&dir, entrada, &executaveis, "linux", "/usr/bin/xournalpp");
        assert_eq!(gravada["xournalPath"], "", "o automático salvo no disco não vira o detectado");
        let disco = ler_json_objeto(&dir.join("config.json")).expect("config gravado");
        assert_eq!(disco["xournalPath"], "");
        let log = log_do_dir(&dir);
        assert!(log.contains("xournalPath ignorado: o caminho muda só pelo botão Escolher ou Detectar"), "{log}");
        assert!(!log.contains(recusado), "o aviso não pode vazar o caminho recusado: {log}");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn casca_config_gravar_config_json_invalido_nao_trata_lixo_como_salvo() {
        let dir = dir_temporario("config-gravar-json-invalido");
        std::fs::write(dir.join("config.json"), "{\"xournalPath\":").unwrap();
        let executaveis = crate::executaveis::EstadoExecutaveis::novo();
        let entrada = config_minima_executaveis("/arbitrario/xournalpp", "", "");
        let gravada = gravar_config_de_teste(&dir, entrada, &executaveis, "macos", "");
        assert_eq!(gravada["xournalPath"], "", "JSON inválido não vira valor salvo confiável");
        let disco = ler_json_objeto(&dir.join("config.json")).expect("config regravado válido");
        assert_eq!(disco["xournalPath"], "");
        assert!(log_do_dir(&dir).contains("xournalPath ignorado:"), "recusa registrada");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn config_gravar_preserva_extras_crus_como_write_config_preserving_extras() {
        let raw = serde_json::json!({
            "vaultPath": "/cofre/antigo",
            "futuroTop": {"versao": 2, "chaves": ["a"]},
            "courses": [
                {"id": "materia-existente", "name": "Existente", "path": "/p/m1", "extraCurso": {"porId": true}},
                {"id": "materia-existente", "name": "Repetida", "path": "/p/m2", "extraCurso": {"ultimo": true}},
                {"id": "sem-extra", "name": "Simples", "path": "/p/m3"},
                {"name": "Sem id", "path": "/p/m4", "extraCurso": "fora"}
            ],
            "hiddenCourses": [],
            "desk": {
                "title": "Antigo",
                "extraDesk": "mantido",
                "panels": [
                    {"label": "Antigo A", "prefer": ["velho.pdf"], "toggle": "t", "extraPainel": {"indice": 0}},
                    {"label": "Antigo B", "extraPainel": 1},
                    {"label": "Antigo C", "extraPainel": 2}
                ]
            }
        });
        let normalizado = serde_json::json!({
            "vaultPath": "/cofre/novo",
            "runtimePath": "",
            "piPath": "",
            "claudePath": "",
            "xournalPath": "",
            "opencodePath": "",
            "courses": [
                {"id": "materia-existente", "name": "Atualizada", "path": "/p/m1"},
                {"id": "sem-extra", "name": "Simples", "path": "/p/m3"},
                {"id": "materia-nova", "name": "Importada", "path": "/p/m5"}
            ],
            "hiddenCourses": [],
            "desk": {
                "title": "Novo",
                "calculator": true,
                "panels": [
                    {"label": "Novo A", "prefer": ["novo.pdf"], "toggle": "u"},
                    {"label": "Novo B", "prefer": [], "toggle": "v"}
                ]
            }
        });
        let merged = mesclar_extras_config(Some(&raw), normalizado.clone());
        assert_eq!(merged["futuroTop"], serde_json::json!({"versao": 2, "chaves": ["a"]}), "extra top-level preservado");
        assert_eq!(merged["vaultPath"], "/cofre/novo", "campo normalizado sobrescreve o cru");
        assert_eq!(merged["desk"]["title"], "Novo");
        assert_eq!(merged["desk"]["calculator"], true);
        assert_eq!(merged["desk"]["extraDesk"], "mantido", "extra de desk preservado");
        assert_eq!(merged["desk"]["panels"][0]["label"], "Novo A");
        assert_eq!(merged["desk"]["panels"][0]["extraPainel"], serde_json::json!({"indice": 0}), "extra de desk.panels[0] preservado");
        assert_eq!(merged["desk"]["panels"][1]["label"], "Novo B");
        assert_eq!(merged["desk"]["panels"][1]["extraPainel"], 1, "extra de desk.panels[1] preservado");
        assert!(merged["desk"]["panels"][2].get("extraPainel").is_none(), "paineis normalizados são dois, como o schema");
        let curso_existente = &merged["courses"][0];
        assert_eq!(curso_existente["name"], "Atualizada");
        assert_eq!(
            curso_existente["extraCurso"],
            serde_json::json!({"ultimo": true}),
            "extra de courses[i] preservado por id (última ocorrência, como o Map fiel)"
        );
        assert_eq!(merged["courses"][1]["name"], "Simples");
        assert!(merged["courses"][1].get("extraCurso").is_none());
        assert_eq!(merged["courses"][2], serde_json::json!({"id": "materia-nova", "name": "Importada", "path": "/p/m5"}));
        assert_eq!(merged["courses"].as_array().unwrap().len(), 3, "curso sem id no cru não inventa matéria");
        assert_eq!(mesclar_extras_config(None, normalizado.clone()), normalizado, "sem cru: normalizado intacto");
        let lista = serde_json::json!([{"x": 1}]);
        assert_eq!(mesclar_extras_config(Some(&lista), normalizado.clone()), normalizado, "cru que não é objeto: normalizado intacto");
    }

    #[test]
    fn xournal_candidatos_comuns_linux_seguem_a_153() {
        let comuns = xournal_candidatos_comuns_linux(Some(Path::new("/home/u")));
        assert_eq!(
            comuns,
            vec![
                PathBuf::from("/usr/local/bin/xournalpp"),
                PathBuf::from("/usr/bin/xournalpp"),
                PathBuf::from("/snap/bin/xournalpp"),
                PathBuf::from("/home/u/.local/share/flatpak/exports/bin/com.github.xournalpp.xournalpp"),
                PathBuf::from("/var/lib/flatpak/exports/bin/com.github.xournalpp.xournalpp"),
            ],
            "ordem exata de desk/src/xournal-path.mts:14-16"
        );
        assert_eq!(
            xournal_candidatos_comuns_linux(None),
            vec![
                PathBuf::from("/usr/local/bin/xournalpp"),
                PathBuf::from("/usr/bin/xournalpp"),
                PathBuf::from("/snap/bin/xournalpp"),
                PathBuf::from("/var/lib/flatpak/exports/bin/com.github.xournalpp.xournalpp"),
            ]
        );
    }

    #[cfg(unix)]
    fn xournal_fixture(caminho: &Path, modo: u32) {
        use std::os::unix::fs::PermissionsExt;
        std::fs::create_dir_all(caminho.parent().unwrap()).unwrap();
        std::fs::write(caminho, b"#!/bin/sh\n").unwrap();
        std::fs::set_permissions(caminho, std::fs::Permissions::from_mode(modo)).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn linux_xournal_path_de_acha_no_path_absoluto_e_ignora_relativo() {
        let dir = dir_temporario("xournal-path");
        let abs = dir.join("bin");
        let alvo = abs.join("xournalpp");
        xournal_fixture(&alvo, 0o755);
        let path_env = format!("relativo:.:{}", abs.display());
        assert_eq!(linux_xournal_path_de(Some(&path_env), None, Some(&[])), alvo.to_string_lossy());
        assert_eq!(
            linux_xournal_path_de(Some("relativo:."), None, Some(&[])),
            "",
            "diretório relativo do PATH fica fora (path.isAbsolute da fiel)"
        );
        assert_eq!(linux_xournal_path_de(Some(""), None, Some(&[])), "");
        assert_eq!(linux_xournal_path_de(None, None, Some(&[])), "");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[cfg(unix)]
    #[test]
    fn linux_xournal_path_de_exige_x_ok_e_arquivo_comum() {
        let dir = dir_temporario("xournal-xok");
        let path_dir = dir.join("bin");
        let sem_x = path_dir.join("xournalpp");
        xournal_fixture(&sem_x, 0o644);
        let bom = dir.join("candidato").join("xournalpp");
        xournal_fixture(&bom, 0o755);
        assert_eq!(
            linux_xournal_path_de(Some(&path_dir.display().to_string()), None, Some(&[bom.clone()])),
            bom.to_string_lossy(),
            "arquivo sem X_OK é pulado e o candidato comum atende"
        );
        /* Diretório chamado xournalpp não é arquivo comum (`statSync().isFile()`). */
        let so_dir = dir.join("so-dir");
        std::fs::create_dir_all(so_dir.join("xournalpp")).unwrap();
        assert_eq!(linux_xournal_path_de(Some(&so_dir.display().to_string()), None, Some(&[])), "");
        /* Symlink para executável segue o statSync fiel. */
        let link_dir = dir.join("links");
        std::fs::create_dir_all(&link_dir).unwrap();
        std::os::unix::fs::symlink(&bom, link_dir.join("xournalpp")).unwrap();
        assert_eq!(
            linux_xournal_path_de(Some(&link_dir.display().to_string()), None, Some(&[])),
            link_dir.join("xournalpp").to_string_lossy()
        );
        std::fs::remove_dir_all(&dir).ok();
    }

    #[cfg(unix)]
    #[test]
    fn linux_xournal_path_de_path_vence_candidatos_e_respeita_ordem() {
        let dir = dir_temporario("xournal-ordem");
        let path_dir = dir.join("bin");
        xournal_fixture(&path_dir.join("xournalpp"), 0o755);
        let primeiro = dir.join("primeiro").join("xournalpp");
        let segundo = dir.join("segundo").join("xournalpp");
        xournal_fixture(&primeiro, 0o755);
        xournal_fixture(&segundo, 0o755);
        assert_eq!(
            linux_xournal_path_de(
                Some(&path_dir.display().to_string()),
                None,
                Some(&[primeiro.clone(), segundo.clone()])
            ),
            path_dir.join("xournalpp").to_string_lossy(),
            "PATH absoluto vem antes dos caminhos comuns"
        );
        assert_eq!(
            linux_xournal_path_de(Some(""), None, Some(&[primeiro.clone(), segundo.clone()])),
            primeiro.to_string_lossy(),
            "candidatos comuns valem na ordem dada"
        );
        assert_eq!(linux_xournal_path_de(Some(""), None, Some(&[])), "");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn preencher_xournal_path_so_onde_procura_e_so_quando_vazio() {
        let mut vazio = serde_json::json!({"vaultPath": "/v", "xournalPath": ""});
        preencher_xournal_path(&mut vazio, "linux", "/usr/bin/xournalpp");
        assert_eq!(vazio["xournalPath"], "/usr/bin/xournalpp");

        let mut ausente = serde_json::json!({"vaultPath": "/v"});
        preencher_xournal_path(&mut ausente, "linux", "/snap/bin/xournalpp");
        assert_eq!(ausente["xournalPath"], "/snap/bin/xournalpp");

        let mut nulo = serde_json::json!({"xournalPath": null});
        preencher_xournal_path(&mut nulo, "linux", "/usr/local/bin/xournalpp");
        assert_eq!(nulo["xournalPath"], "/usr/local/bin/xournalpp");

        let mut espacos = serde_json::json!({"xournalPath": "   "});
        preencher_xournal_path(&mut espacos, "linux", "/usr/bin/xournalpp");
        assert_eq!(espacos["xournalPath"], "/usr/bin/xournalpp", "só espaços conta como vazio");

        let mut salvo = serde_json::json!({"xournalPath": "/opt/xournalpp"});
        preencher_xournal_path(&mut salvo, "linux", "/usr/bin/xournalpp");
        assert_eq!(salvo["xournalPath"], "/opt/xournalpp", "salvo vence a autodetecção");

        let mut mac = serde_json::json!({"xournalPath": ""});
        preencher_xournal_path(&mut mac, "darwin", "/usr/bin/xournalpp");
        assert_eq!(mac["xournalPath"], "", "fora do Linux não autodetecta");

        let mut nao_objeto = serde_json::json!(["x"]);
        preencher_xournal_path(&mut nao_objeto, "linux", "/usr/bin/xournalpp");
        assert_eq!(nao_objeto, serde_json::json!(["x"]));
    }

    #[test]
    fn xournal_no_windows_vem_do_path_absoluto_e_do_instalador_oficial() {
        let programas = [r"C:\Program Files".to_string(), String::new(), r"C:\Users\ana\AppData\Local\Programs".to_string()];
        assert_eq!(
            xournal_candidatos_windows(r#".;relativa;"D:\Portátil\bin\";C:\Windows"#, &programas),
            [
                r"D:\Portátil\bin\xournalpp.exe",
                r"C:\Windows\xournalpp.exe",
                r"C:\Program Files\Xournal++\bin\xournalpp.exe",
                r"C:\Users\ana\AppData\Local\Programs\Xournal++\bin\xournalpp.exe",
            ]
        );
        assert!(xournal_candidatos_windows("", &[]).is_empty());
    }

    #[test]
    fn config_lida_no_windows_leva_o_xournal_detectado() {
        let exe = r"C:\Program Files\Xournal++\bin\xournalpp.exe";
        let dir = dir_temporario("config-lida-windows");
        let virgem = config_lida_do_dir(&dir.to_string_lossy(), "windows", exe).expect("leitura");
        assert_eq!(virgem.xournal_path_linux.as_deref(), Some(exe));
        std::fs::write(caminho_config(&dir.to_string_lossy()), r#"{"xournalPath":""}"#).unwrap();
        let com_config = config_lida_do_dir(&dir.to_string_lossy(), "windows", exe).expect("leitura");
        assert_eq!(com_config.config.unwrap()["xournalPath"], exe);
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn config_lida_linux_virgem_expoe_xournal_path_detectado_sem_perder_existe_false() {
        let dir = dir_temporario("config-lida-virgem");
        let lida = config_lida_do_dir(&dir.to_string_lossy(), "linux", "/usr/bin/xournalpp").expect("leitura");
        assert!(!lida.existe, "instalação virgem continua existe == false");
        assert!(lida.config.is_none(), "sem config.json o config cru continua null");
        assert!(!lida.vault_existe);
        assert!(lida.caminhos_cursos_existentes.is_empty());
        assert_eq!(lida.xournal_path_linux.as_deref(), Some("/usr/bin/xournalpp"));
        let json = serde_json::to_value(&lida).unwrap();
        assert_eq!(json["existe"], false);
        assert!(json["config"].is_null());
        assert_eq!(json["xournal_path_linux"], "/usr/bin/xournalpp");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn config_lida_linux_com_config_presente_preenche_xournal_path_e_nao_usa_campo_virgem() {
        let dir = dir_temporario("config-lida-presente");
        let cofre = dir.join("cofre");
        std::fs::create_dir_all(&cofre).unwrap();
        std::fs::write(
            caminho_config(&dir.to_string_lossy()),
            serde_json::json!({"vaultPath": cofre.to_string_lossy(), "xournalPath": ""}).to_string(),
        )
        .unwrap();
        let lida = config_lida_do_dir(&dir.to_string_lossy(), "linux", "/usr/bin/xournalpp").expect("leitura");
        assert!(lida.existe);
        assert!(lida.vault_existe);
        assert_eq!(
            lida.config.as_ref().unwrap()["xournalPath"],
            "/usr/bin/xournalpp",
            "xournalPath vazio recebe o detectado também com config.json presente"
        );
        assert_eq!(lida.xournal_path_linux, None, "com config presente só config.xournalPath vale");

        std::fs::write(
            caminho_config(&dir.to_string_lossy()),
            serde_json::json!({"xournalPath": "/opt/xournalpp"}).to_string(),
        )
        .unwrap();
        let salvo = config_lida_do_dir(&dir.to_string_lossy(), "linux", "/usr/bin/xournalpp").expect("leitura");
        assert_eq!(salvo.config.as_ref().unwrap()["xournalPath"], "/opt/xournalpp", "salvo vence a autodetecção");
        assert_eq!(salvo.xournal_path_linux, None);
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn config_lida_fora_do_linux_nao_autodetecta_nem_expoe_campo_linux() {
        let dir = dir_temporario("config-lida-darwin");
        let lida = config_lida_do_dir(&dir.to_string_lossy(), "darwin", "/usr/bin/xournalpp").expect("leitura");
        assert!(!lida.existe);
        assert!(lida.config.is_none());
        assert_eq!(lida.xournal_path_linux, None, "campo só existe no Linux virgem");
        let json = serde_json::to_value(&lida).unwrap();
        assert!(json.get("xournal_path_linux").is_none(), "campo omitido no JSON fora do Linux");

        std::fs::write(
            caminho_config(&dir.to_string_lossy()),
            serde_json::json!({"xournalPath": ""}).to_string(),
        )
        .unwrap();
        let com_config = config_lida_do_dir(&dir.to_string_lossy(), "darwin", "/usr/bin/xournalpp").expect("leitura");
        assert_eq!(com_config.config.as_ref().unwrap()["xournalPath"], "", "fora do Linux não preenche");
        assert_eq!(com_config.xournal_path_linux, None);
        std::fs::remove_dir_all(&dir).ok();
    }
}
