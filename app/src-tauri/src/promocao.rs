//! Promoção da sessão Livre a matéria nova e cópia de material para um
//! curso (B.11 D3): o disco da transação fiel
//! (`desk/free-workspace-promotion.cjs` + `desk/free-promotion.cjs` +
//! `desk/free-promotion-host.cjs` da 1.5.3), morando nos equivalentes do
//! porte — palco `.mesa-free-staging-<token>` sob o pai escolhido, pasta
//! nova irmã, diário em `<casca>/free-promotions/<token>/` com backup dos
//! arquivos de config/desk/descritor que o shim grava. A ordem das fases
//! e os recibos moram no shim JS (`livre-materiais.mjs`); aqui ficam só as
//! guardas de caminho, a cópia verificada por sha256 e o rename atômico.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

use crate::promocao_alvos::lstat_ou_ausente;

use crate::livre::{
    caminho_material, dir_materiais_do_curso, nome_material_valido, pasta_do_curso_pelo_id,
    publicar_pdf, sessao_id_valido, MAX_MATERIAL_BYTES,
};

/// Prefixo do palco da promoção (o `STAGING_PREFIX` fiel).
const PREFIXO_PALCO: &str = ".mesa-free-staging-";
/// Raiz host-owned das promoções (mesma do diário da F3/A1).
pub(crate) const PASTA_PROMOCOES: &str = "free-promotions";
/// Subpasta dos planos canônicos por token (F6/A2).
pub(crate) const PASTA_PLANOS: &str = "planos";
/// Teto do plano JSON no host (materiais nomeados até 4096 bytes e 500 itens).
const MAX_PLANO_BYTES: usize = 16 * 1024 * 1024;
/// Teto de planos varridos pela listagem do host (fail-closed).
const MAX_PLANOS_VARREDURA: usize = 256;
/// Teto de entradas totais em `planos/` (nomes fora do molde também contam).
const MAX_ENTRADAS_PLANOS: usize = 1024;
/// Tentativas de nome candidato (o `MAX_ATTEMPTS` fiel:
/// `free-workspace-record.cjs:26` = 500, nos laços da promoção e da cópia).
const MAX_TENTATIVAS: usize = 500;
/// Pastas fixas do host sob `<casca_host>` que nunca podem ser o pai de uma
/// promoção legada: guardam estado/material do host ou do usuário e não são
/// área de destino de promoção. A raiz da casca e subpastas reservadas ficam
/// fora da recuperação legada (fail-closed).
const PASTAS_RESERVADAS_HOST: &[&str] = &[
    "free",
    "free-promotions",
    "conversations",
    "sidechats",
    "activities",
    "estudo",
    "learning",
    "snapshots",
    "logs",
    "backups",
    "livros",
    "exported",
    "saida",
    "ggb",
    "vault",
    "xournalpp",
    "opencode-workspaces",
    "tmp",
    "cache",
    "assets",
    "runtime",
    "geogebra",
    "activity-docs",
    "xdg-data",
    "ggb-kept",
    ".backup",
];

fn e_falso(valor: &bool) -> bool {
    !*valor
}

/// Um material do plano: nome simples, caminho gerenciado, tamanho e hash.
/// O `path` do renderer é ignorado no preparo; o plano do host grava o
/// caminho canônico gerenciado em `<casca>/free/<sessao>/materials/`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MaterialPlano {
    pub name: String,
    #[serde(default)]
    pub path: String,
    pub bytes: u64,
    pub sha256: String,
}

/// O plano da promoção guardado no registro da sessão (campo `promotion`).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanoPromocao {
    #[serde(default)]
    pub versao: u32,
    pub status: String,
    pub token: String,
    pub parent_dir: String,
    pub folder_name: String,
    pub folder_path: String,
    pub staging_path: String,
    #[serde(rename = "materials")]
    pub materiais: Vec<MaterialPlano>,
    #[serde(default)]
    pub at: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub course_id: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub course_name: String,
    /// Marca interna do plano reconstruído de transação legada (fora do
    /// schema do renderer; nunca serialize `false`). Em caminho legado o
    /// rollback nunca apaga a pasta de destino/material.
    #[serde(default, skip_serializing_if = "e_falso")]
    pub legado: bool,
}

/// Material copiado para a pasta de um curso (retorno do `addMaterial` fiel).
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MaterialCopiado {
    pub name: String,
    pub path: String,
    pub relativo: String,
    pub bytes: usize,
    pub sha256: String,
}

/// Rótulo de arquivo protegido pelo diário: só `desk` (estado.json) e
/// `config` (config.json), derivados do diretório do host. Não carrega caminho.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RotuloDiario {
    pub rotulo: String,
}

/// Token da promoção: hex minúsculo de 16 a 64 (o desenho fiel).
pub(crate) fn token_valido(token: &str) -> bool {
    (16..=64).contains(&token.len())
        && token.chars().all(|c| c.is_ascii_digit() || ('a'..='f').contains(&c))
}

/// Nome de pasta nova: basename simples, sem controles, sem `.`/`..`.
fn nome_pasta_valido(nome: &str) -> bool {
    !nome.is_empty()
        && nome.len() <= 255
        && nome != "."
        && nome != ".."
        && !nome.contains('/')
        && !nome.contains('\\')
        && !nome.chars().any(|c| c.is_control())
        && Path::new(nome).file_name().is_some_and(|n| n == nome)
}

/// Nome candidato da pasta: a sequência do `candidateFolder` fiel
/// (`stem`, `stem-2`, `stem-3`, …).
fn nome_candidato_pasta(base: &str, tentativa: usize) -> String {
    if tentativa == 0 {
        base.to_string()
    } else {
        format!("{base}-{}", tentativa + 1)
    }
}

/// Pai da pasta nova conferido: absoluto e pasta real (o `assertParentDir` fiel).
fn pai_conferido(parent_dir: &str, comando: &str) -> Result<PathBuf, String> {
    if parent_dir.contains('\0') {
        return Err(format!(
            "{comando}: recebido parentDir {parent_dir:?}; esperado caminho absoluto de uma pasta existente."
        ));
    }
    let bruto = Path::new(parent_dir.trim());
    if !bruto.is_absolute() {
        return Err(format!(
            "{comando}: recebido parentDir {parent_dir:?}; esperado caminho absoluto de uma pasta existente."
        ));
    }
    let canonico = crate::caminho::canonico(bruto).map_err(|e| {
        format!("{comando}: recebido parentDir {parent_dir:?}; esperado pasta existente: {e}")
    })?;
    if !canonico.is_dir() {
        return Err(format!(
            "{comando}: recebido parentDir {parent_dir:?}; esperado uma pasta existente."
        ));
    }
    Ok(canonico)
}

/// Token novo do host: 12 bytes de `getrandom` → 24 hex minúsculos (o
/// `crypto.randomBytes(12).toString('hex')` fiel, `free-workspace-promotion.cjs:78`).
fn token_novo(comando: &str) -> Result<String, String> {
    let mut bytes = [0u8; 12];
    getrandom::fill(&mut bytes)
        .map_err(|_| format!("{comando}: gerar token aleatório falhou."))?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

/// Diretório da casca do host: absoluto, não vazio, sem NUL (fail-closed).
fn validar_dir_host(dir_host: &Path, comando: &str) -> Result<(), String> {
    let valido = !dir_host.as_os_str().is_empty()
        && dir_host.is_absolute()
        && dir_host.to_str().is_some_and(|texto| !texto.contains('\0'));
    if !valido {
        return Err(format!(
            "{comando}: recebido caminho da casca {:?}; esperado a pasta isolada do host absoluta.",
            dir_host.display()
        ));
    }
    Ok(())
}

/// Caminho do plano do token sob `<casca>/free-promotions/planos/`.
fn caminho_plano_host(dir_host: &Path, token: &str, comando: &str) -> Result<PathBuf, String> {
    if !token_valido(token) {
        return Err(format!(
            "{comando}: recebido token {token:?}; esperado hex minúsculo de 16 a 64 caracteres."
        ));
    }
    validar_dir_host(dir_host, comando)?;
    Ok(dir_host
        .join(PASTA_PROMOCOES)
        .join(PASTA_PLANOS)
        .join(format!("{token}.json")))
}

/// Confere que `<casca>/free-promotions` e `planos/` são pastas comuns (sem
/// link simbólico); cria-as só quando ausentes. Devolve a pasta `planos`.
fn garantir_pasta_planos(dir_host: &Path, comando: &str) -> Result<PathBuf, String> {
    validar_dir_host(dir_host, comando)?;
    let raiz = dir_host.join(PASTA_PROMOCOES);
    match std::fs::symlink_metadata(&raiz) {
        Ok(meta) if meta.is_dir() && !meta.file_type().is_symlink() => {}
        Ok(_) => {
            return Err(format!(
                "{comando}: {} não é pasta comum; esperado a raiz de promoções do host.",
                raiz.display()
            ));
        }
        Err(e)
            if matches!(
                e.kind(),
                std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory
            ) =>
        {
            std::fs::create_dir(&raiz).map_err(|e| {
                format!("{comando}: criar {} falhou: {e}", raiz.display())
            })?;
        }
        Err(e) => {
            return Err(format!(
                "{comando}: conferir {} falhou: {e}",
                raiz.display()
            ));
        }
    }
    let planos = raiz.join(PASTA_PLANOS);
    match std::fs::symlink_metadata(&planos) {
        Ok(meta) if meta.is_dir() && !meta.file_type().is_symlink() => {}
        Ok(_) => {
            return Err(format!(
                "{comando}: {} não é pasta comum; esperado a pasta de planos do host.",
                planos.display()
            ));
        }
        Err(e)
            if matches!(
                e.kind(),
                std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory
            ) =>
        {
            std::fs::create_dir(&planos).map_err(|e| {
                format!("{comando}: criar {} falhou: {e}", planos.display())
            })?;
        }
        Err(e) => {
            return Err(format!(
                "{comando}: conferir {} falhou: {e}",
                planos.display()
            ));
        }
    }
    Ok(planos)
}

/// Valida o `parent_dir` do plano host: absoluto, sem NUL e sem `.`/`..`
/// (o preparo grava o canônico; plano adulterado com travessia é recusado).
fn validar_parent_dir_plano(parent_dir: &str, comando: &str) -> Result<(), String> {
    use std::path::Component;
    let caminho = Path::new(parent_dir);
    let valido = !parent_dir.trim().is_empty()
        && !parent_dir.chars().any(|c| c.is_control())
        && caminho.is_absolute()
        && !caminho.components().any(|c| matches!(c, Component::CurDir | Component::ParentDir));
    if !valido {
        return Err(format!(
            "{comando}: plano inválido: parentDir {parent_dir:?}; esperado caminho absoluto sem travessia."
        ));
    }
    Ok(())
}

/// Valida o JSON do plano carregado do host: versão, token do arquivo,
/// status fechado, nome da pasta, contenção lexical do palco/destino sob o
/// pai e campos de cada material. Nunca segue os caminhos para I/O.
fn validar_plano_host(plano: &PlanoPromocao, token_esperado: &str, comando: &str) -> Result<(), String> {
    if plano.versao != 1 {
        return Err(format!(
            "{comando}: plano inválido: versao {}; esperado 1.",
            plano.versao
        ));
    }
    if !token_valido(&plano.token) || plano.token != token_esperado {
        return Err(format!(
            "{comando}: plano inválido: token {:?}; esperado {token_esperado:?}.",
            plano.token
        ));
    }
    if !matches!(plano.status.as_str(), "prepared" | "committing" | "promoted") {
        return Err(format!(
            "{comando}: plano inválido: status {:?}; esperado \"prepared\", \"committing\" ou \"promoted\".",
            plano.status
        ));
    }
    if !nome_pasta_valido(&plano.folder_name) {
        return Err(format!(
            "{comando}: plano inválido: folderName {:?}; esperado nome de pasta simples.",
            plano.folder_name
        ));
    }
    validar_parent_dir_plano(&plano.parent_dir, comando)?;
    let pai = Path::new(&plano.parent_dir);
    let pasta = Path::new(&plano.folder_path);
    let pasta_ok = !plano.folder_path.chars().any(|c| c.is_control())
        && pasta.is_absolute()
        && pasta.parent() == Some(pai)
        && pasta
            .file_name()
            .and_then(|n| n.to_str())
            .is_some_and(|n| n == plano.folder_name.as_str());
    if !pasta_ok {
        return Err("caminho escapa da pasta autorizada".to_string());
    }
    let palco = Path::new(&plano.staging_path);
    let nome_palco_esperado = format!("{PREFIXO_PALCO}{}", plano.token);
    let palco_vazio_em_promovida = plano.status == "promoted" && plano.staging_path.is_empty();
    let palco_ok = palco_vazio_em_promovida
        || (!plano.staging_path.chars().any(|c| c.is_control())
            && palco.is_absolute()
            && palco.parent() == Some(pai)
            && palco
                .file_name()
                .and_then(|n| n.to_str())
                .is_some_and(|n| n == nome_palco_esperado.as_str()));
    if !palco_ok {
        return Err("staging fora da pasta autorizada".to_string());
    }
    if plano.materiais.len() > 500 {
        return Err(format!(
            "{comando}: plano inválido: {} materiais; esperado no máximo 500.",
            plano.materiais.len()
        ));
    }
    for material in &plano.materiais {
        if !nome_material_valido(&material.name) {
            return Err(format!(
                "{comando}: plano inválido: material {:?}; esperado nome de arquivo .pdf simples.",
                material.name
            ));
        }
        if material.bytes == 0 || material.bytes > MAX_MATERIAL_BYTES as u64 {
            return Err(format!(
                "{comando}: plano inválido: material {} com {} bytes; esperado 1..={MAX_MATERIAL_BYTES}.",
                material.name, material.bytes
            ));
        }
        if material.sha256.len() != 64
            || !material.sha256.chars().all(|c| c.is_ascii_hexdigit())
        {
            return Err(format!(
                "{comando}: plano inválido: material {} com sha256 fora do molde de 64 hex.",
                material.name
            ));
        }
        if material.path.chars().any(|c| c.is_control()) {
            return Err(format!(
                "{comando}: plano inválido: material {} com caminho inválido.",
                material.name
            ));
        }
    }
    let tem_controle = |texto: &str| texto.chars().any(|c| c.is_control());
    if tem_controle(&plano.at)
        || tem_controle(&plano.course_id)
        || tem_controle(&plano.course_name)
    {
        return Err(format!(
            "{comando}: plano inválido: campo textual com NUL ou controle."
        ));
    }
    Ok(())
}

/// Mensagem nomeada de plano ausente no host.
fn plano_nao_encontrado(token: &str, comando: &str) -> String {
    format!(
        "{comando}: plano da promoção {token:?} não encontrado no host; esperado <casca>/free-promotions/planos/<token>.json."
    )
}

/// Lê o plano do arquivo do host, se existir: `Ok(None)` quando a raiz, a
/// pasta `planos` ou o arquivo do token não existem; symlink/não-pasta,
/// arquivo acima do teto, JSON quebrado ou plano adulterado são erro.
fn ler_plano_do_arquivo(
    dir_host: &Path,
    token: &str,
    comando: &str,
) -> Result<Option<PlanoPromocao>, String> {
    let raiz = dir_host.join(PASTA_PROMOCOES);
    let meta_raiz = match std::fs::symlink_metadata(&raiz) {
        Ok(meta) => meta,
        Err(e)
            if matches!(
                e.kind(),
                std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory
            ) =>
        {
            return Ok(None);
        }
        Err(e) => {
            return Err(format!(
                "{comando}: conferir {} falhou: {e}",
                raiz.display()
            ));
        }
    };
    if meta_raiz.file_type().is_symlink() || !meta_raiz.is_dir() {
        return Err(format!(
            "{comando}: {} não é pasta comum; esperado a raiz de promoções do host.",
            raiz.display()
        ));
    }
    let planos = raiz.join(PASTA_PLANOS);
    let meta_planos = match std::fs::symlink_metadata(&planos) {
        Ok(meta) => meta,
        Err(e)
            if matches!(
                e.kind(),
                std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory
            ) =>
        {
            return Ok(None);
        }
        Err(e) => {
            return Err(format!(
                "{comando}: conferir {} falhou: {e}",
                planos.display()
            ));
        }
    };
    if meta_planos.file_type().is_symlink() || !meta_planos.is_dir() {
        return Err(format!(
            "{comando}: {} não é pasta comum; esperado a pasta de planos do host.",
            planos.display()
        ));
    }
    let caminho = planos.join(format!("{token}.json"));
    let meta = match std::fs::symlink_metadata(&caminho) {
        Ok(meta) => meta,
        Err(e)
            if matches!(
                e.kind(),
                std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory
            ) =>
        {
            return Ok(None);
        }
        Err(e) => {
            return Err(format!(
                "{comando}: conferir {} falhou: {e}",
                caminho.display()
            ));
        }
    };
    if meta.file_type().is_symlink() || !meta.is_file() {
        return Err(format!(
            "{comando}: plano {} é inválido; esperado arquivo comum (sem link simbólico).",
            caminho.display()
        ));
    }
    if meta.len() > MAX_PLANO_BYTES as u64 {
        return Err(format!(
            "{comando}: plano {} tem {} bytes; esperado no máximo {MAX_PLANO_BYTES} bytes.",
            caminho.display(),
            meta.len()
        ));
    }
    let arquivo = crate::concessoes::abrir_arquivo_sem_seguir(&caminho).map_err(|e| {
        format!("{comando}: plano {} não lê: {e}", caminho.display())
    })?;
    let meta_arq = arquivo.metadata().map_err(|e| {
        format!("{comando}: plano {} não lê: {e}", caminho.display())
    })?;
    if !meta_arq.is_file() {
        return Err(format!(
            "{comando}: plano {} é inválido; esperado arquivo comum (sem link simbólico).",
            caminho.display()
        ));
    }
    if meta_arq.len() > MAX_PLANO_BYTES as u64 {
        return Err(format!(
            "{comando}: plano {} tem {} bytes; esperado no máximo {MAX_PLANO_BYTES} bytes.",
            caminho.display(),
            meta_arq.len()
        ));
    }
    let mut texto = String::new();
    arquivo
        .take(MAX_PLANO_BYTES as u64 + 1)
        .read_to_string(&mut texto)
        .map_err(|e| {
            format!("{comando}: plano {} não lê: {e}", caminho.display())
        })?;
    if texto.len() > MAX_PLANO_BYTES {
        return Err(format!(
            "{comando}: plano {} tem {} bytes; esperado no máximo {MAX_PLANO_BYTES} bytes.",
            caminho.display(),
            texto.len()
        ));
    }
    let plano: PlanoPromocao = serde_json::from_str(&texto).map_err(|e| {
        format!("{comando}: plano {} é inválido ({e}).", caminho.display())
    })?;
    validar_plano_host(&plano, token, comando)?;
    Ok(Some(plano))
}

/// Confere só a presença do arquivo de plano do token: `true` para arquivo
/// comum existente, `false` para ausente, erro para symlink/não-arquivo ou
/// raiz/`planos` que não sejam pastas comuns.
fn plano_host_presente(
    dir_host: &Path,
    token: &str,
    comando: &str,
) -> Result<bool, String> {
    let raiz = dir_host.join(PASTA_PROMOCOES);
    match std::fs::symlink_metadata(&raiz) {
        Ok(meta) if meta.is_dir() && !meta.file_type().is_symlink() => {}
        Ok(_) => {
            return Err(format!(
                "{comando}: {} não é pasta comum; esperado a raiz de promoções do host.",
                raiz.display()
            ));
        }
        Err(e)
            if matches!(
                e.kind(),
                std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory
            ) =>
        {
            return Ok(false);
        }
        Err(e) => {
            return Err(format!(
                "{comando}: conferir {} falhou: {e}",
                raiz.display()
            ));
        }
    }
    let planos = raiz.join(PASTA_PLANOS);
    match std::fs::symlink_metadata(&planos) {
        Ok(meta) if meta.is_dir() && !meta.file_type().is_symlink() => {}
        Ok(_) => {
            return Err(format!(
                "{comando}: {} não é pasta comum; esperado a pasta de planos do host.",
                planos.display()
            ));
        }
        Err(e)
            if matches!(
                e.kind(),
                std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory
            ) =>
        {
            return Ok(false);
        }
        Err(e) => {
            return Err(format!(
                "{comando}: conferir {} falhou: {e}",
                planos.display()
            ));
        }
    }
    let caminho = planos.join(format!("{token}.json"));
    match std::fs::symlink_metadata(&caminho) {
        Ok(meta) if meta.is_file() && !meta.file_type().is_symlink() => Ok(true),
        Ok(_) => Err(format!(
            "{comando}: plano {} é inválido; esperado arquivo comum (sem link simbólico).",
            caminho.display()
        )),
        Err(e)
            if matches!(
                e.kind(),
                std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory
            ) =>
        {
            Ok(false)
        }
        Err(e) => Err(format!(
            "{comando}: conferir {} falhou: {e}",
            caminho.display()
        )),
    }
}

/// Resultado da recuperação de uma promoção legada sem plano host.
#[derive(Debug)]
pub(crate) enum ResultadoLegado {
    /// O plano host já existia e não foi sobrescrito.
    Existente,
    /// O legado validou e o plano foi gravado atomicamente no host.
    Migrado(PlanoPromocao),
    /// O legado não validou; nenhum plano foi criado e só staging guardado
    /// pôde ser limpo (quando a limpeza foi pedida).
    Invalido,
    /// Não há plano nem promoção legada para o token.
    Ausente,
}

/// Lê um JSON do host com as guardas de arquivo comum: sem symlink, dentro
/// do teto do plano, abertura sem seguir link e leitura limitada. Ausente é
/// `Ok(None)`; JSON quebrado também vira `Ok(None)` (não é fonte válida).
fn ler_json_legado_arquivo(
    caminho: &Path,
    rotulo: &str,
    comando: &str,
) -> Result<Option<Value>, String> {
    let meta = match std::fs::symlink_metadata(caminho) {
        Ok(meta) => meta,
        Err(e)
            if matches!(
                e.kind(),
                std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory
            ) =>
        {
            return Ok(None);
        }
        Err(e) => {
            return Err(format!(
                "{comando}: conferir {rotulo} {} falhou: {e}",
                caminho.display()
            ));
        }
    };
    if meta.file_type().is_symlink() || !meta.is_file() {
        return Err(format!(
            "{comando}: {rotulo} {} é inválido; esperado arquivo comum (sem link simbólico).",
            caminho.display()
        ));
    }
    if meta.len() > MAX_PLANO_BYTES as u64 {
        return Err(format!(
            "{comando}: {rotulo} {} tem {} bytes; esperado no máximo {MAX_PLANO_BYTES} bytes.",
            caminho.display(),
            meta.len()
        ));
    }
    let arquivo = crate::concessoes::abrir_arquivo_sem_seguir(caminho).map_err(|e| {
        format!("{comando}: {rotulo} {} não lê: {e}", caminho.display())
    })?;
    let meta_arq = arquivo.metadata().map_err(|e| {
        format!("{comando}: {rotulo} {} não lê: {e}", caminho.display())
    })?;
    if !meta_arq.is_file() {
        return Err(format!(
            "{comando}: {rotulo} {} é inválido; esperado arquivo comum (sem link simbólico).",
            caminho.display()
        ));
    }
    if meta_arq.len() > MAX_PLANO_BYTES as u64 {
        return Err(format!(
            "{comando}: {rotulo} {} tem {} bytes; esperado no máximo {MAX_PLANO_BYTES} bytes.",
            caminho.display(),
            meta_arq.len()
        ));
    }
    let mut texto = String::new();
    arquivo
        .take(MAX_PLANO_BYTES as u64 + 1)
        .read_to_string(&mut texto)
        .map_err(|e| format!("{comando}: {rotulo} {} não lê: {e}", caminho.display()))?;
    if texto.len() > MAX_PLANO_BYTES {
        return Err(format!(
            "{comando}: {rotulo} {} tem {} bytes; esperado no máximo {MAX_PLANO_BYTES} bytes.",
            caminho.display(),
            texto.len()
        ));
    }
    Ok(serde_json::from_str::<Value>(&texto).ok())
}

/// Extrai as promoções do estado do host cujo token é o pedido (ordem dos
/// workspaces determinística por id). Nunca segue caminho do renderer: lê só
/// `estado.json` dentro do diretório do host.
fn promocoes_do_estado(estado: &Value, token: &str) -> Vec<Value> {
    let Some(workspaces) = estado
        .pointer("/free/workspaces")
        .and_then(Value::as_object)
    else {
        return Vec::new();
    };
    let mut ids: Vec<&String> = workspaces.keys().collect();
    ids.sort();
    let mut encontradas = Vec::new();
    for id in ids {
        let Some(workspace) = workspaces.get(id).and_then(Value::as_object) else {
            continue;
        };
        let Some(promocao) = workspace.get("promotion") else {
            continue;
        };
        if promocao.get("token").and_then(Value::as_str) == Some(token) {
            encontradas.push(promocao.clone());
        }
    }
    encontradas
}

/// Lê `free-promotions/<token>/journal.json` como fonte legada,
/// conferindo raiz/diretório/arquivo comuns (sem symlink) e teto. Devolve o
/// JSON bruto; o plano em `registro.plano` ainda passa pela validação dura.
fn ler_journal_legado(
    dir_host: &Path,
    token: &str,
    comando: &str,
) -> Result<Option<Value>, String> {
    let raiz = dir_host.join(PASTA_PROMOCOES);
    let meta_raiz = match std::fs::symlink_metadata(&raiz) {
        Ok(meta) => meta,
        Err(e)
            if matches!(
                e.kind(),
                std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory
            ) =>
        {
            return Ok(None);
        }
        Err(e) => {
            return Err(format!(
                "{comando}: conferir {} falhou: {e}",
                raiz.display()
            ));
        }
    };
    if meta_raiz.file_type().is_symlink() || !meta_raiz.is_dir() {
        return Err(format!(
            "{comando}: {} não é pasta comum; esperado a raiz de promoções do host.",
            raiz.display()
        ));
    }
    let dir = raiz.join(token);
    let meta_dir = match std::fs::symlink_metadata(&dir) {
        Ok(meta) => meta,
        Err(e)
            if matches!(
                e.kind(),
                std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory
            ) =>
        {
            return Ok(None);
        }
        Err(e) => {
            return Err(format!(
                "{comando}: conferir {} falhou: {e}",
                dir.display()
            ));
        }
    };
    if meta_dir.file_type().is_symlink() || !meta_dir.is_dir() {
        return Err(format!(
            "{comando}: diário {} é inválido; esperado pasta comum (sem link simbólico).",
            dir.display()
        ));
    }
    ler_json_legado_arquivo(&dir.join("journal.json"), "journal do host", comando)
}

fn candidato_legado_ignorado(valor: &Value) -> bool {
    matches!(
        valor.get("status").and_then(Value::as_str),
        Some("promoted") | Some("committed")
    )
}

/// Confere que nenhum componente de `alvo` abaixo de `raiz` é link simbólico.
fn sem_symlink_abaixo(raiz: &Path, alvo: &Path) -> bool {
    let Ok(rel) = alvo.strip_prefix(raiz) else {
        return false;
    };
    let mut atual = raiz.to_path_buf();
    for componente in rel.components() {
        atual.push(componente.as_os_str());
        match std::fs::symlink_metadata(&atual) {
            Ok(meta) if meta.file_type().is_symlink() => return false,
            Ok(_) => {}
            Err(_) => return false,
        }
    }
    true
}

/// O pai `parent_dir` precisa ser pasta comum, canônica e **estritamente**
/// dentro da raiz do host, fora das pastas reservadas fixas (`free`,
/// `free-promotions`, `conversations`, `learning`, ...), sem link simbólico
/// no caminho abaixo do host. Devolve o canônico.
fn pai_legado_no_host(dir_host: &Path, parent_dir: &str) -> Option<PathBuf> {
    use std::path::Component;
    if !dir_host.is_absolute()
        || parent_dir.trim().is_empty()
        || parent_dir.chars().any(|c| c.is_control())
    {
        return None;
    }
    let pai = Path::new(parent_dir);
    if !pai.is_absolute()
        || pai
            .components()
            .any(|c| matches!(c, Component::CurDir | Component::ParentDir))
    {
        return None;
    }
    let host = crate::caminho::canonico(dir_host).ok()?;
    let pai_canon = crate::caminho::canonico(pai).ok()?;
    if pai_canon == host || !pai_canon.starts_with(&host) {
        return None;
    }
    let raiz_lexical = if pai.starts_with(dir_host) {
        dir_host
    } else if pai.starts_with(&host) {
        host.as_path()
    } else {
        return None;
    };
    if !sem_symlink_abaixo(raiz_lexical, pai) {
        return None;
    }
    let rel = pai_canon.strip_prefix(&host).ok()?;
    let primeiro = match rel.components().next()? {
        Component::Normal(nome) => nome.to_str()?,
        _ => return None,
    };
    if PASTAS_RESERVADAS_HOST.contains(&primeiro) {
        return None;
    }
    match std::fs::symlink_metadata(pai) {
        Ok(meta) if meta.is_dir() && !meta.file_type().is_symlink() => {}
        _ => return None,
    }
    Some(pai_canon)
}

/// Confere um filho direto do pai legado: sem travessia/controle, existente
/// precisa ser pasta comum sem link e canônica dentro do pai canônico.
fn conferir_filho_legado(
    pai_lexical: &Path,
    pai_canon: &Path,
    caminho: &str,
    nome_esperado: &str,
    rotulo: &str,
    comando: &str,
) -> Result<(), String> {
    use std::path::Component;
    if caminho.is_empty() || caminho.chars().any(|c| c.is_control()) {
        return Err(format!(
            "{comando}: promoção legada inválida: {rotulo} {caminho:?} vazio ou com controle."
        ));
    }
    let alvo = Path::new(caminho);
    if !alvo.is_absolute()
        || alvo
            .components()
            .any(|c| matches!(c, Component::CurDir | Component::ParentDir))
        || alvo.parent() != Some(pai_lexical)
        || alvo.file_name().and_then(|n| n.to_str()) != Some(nome_esperado)
    {
        return Err(format!(
            "{comando}: promoção legada inválida: {rotulo} {caminho:?} fora da pasta escolhida."
        ));
    }
    match std::fs::symlink_metadata(alvo) {
        Ok(meta) => {
            if meta.file_type().is_symlink() {
                return Err(format!(
                    "{comando}: promoção legada inválida: {rotulo} {} é link simbólico; nada foi criado.",
                    alvo.display()
                ));
            }
            if !meta.is_dir() {
                return Err(format!(
                    "{comando}: promoção legada inválida: {rotulo} {} não é pasta comum; nada foi criado.",
                    alvo.display()
                ));
            }
            let canon = crate::caminho::canonico(alvo).map_err(|e| {
                format!(
                    "{comando}: promoção legada inválida: {rotulo} {} não resolve: {e}",
                    alvo.display()
                )
            })?;
            if canon.parent() != Some(pai_canon)
                || canon.file_name().and_then(|n| n.to_str()) != Some(nome_esperado)
                || !canon.starts_with(pai_canon)
            {
                return Err(format!(
                    "{comando}: promoção legada inválida: {rotulo} {} escapa da pasta segura do host.",
                    alvo.display()
                ));
            }
        }
        Err(e)
            if matches!(
                e.kind(),
                std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory
            ) => {}
        Err(e) => {
            return Err(format!(
                "{comando}: promoção legada inválida: conferir {rotulo} {} falhou: {e}",
                alvo.display()
            ));
        }
    }
    Ok(())
}

/// Validação extra de um candidato legado: status só `prepared`/`committing`
/// e todos os caminhos confinados à raiz do host em subpasta não reservada.
fn validar_legado_no_host(
    dir_host: &Path,
    plano: &PlanoPromocao,
    comando: &str,
) -> Result<(), String> {
    if !matches!(plano.status.as_str(), "prepared" | "committing") {
        return Err(format!(
            "{comando}: promoção legada inválida: status {:?}; esperado \"prepared\" ou \"committing\".",
            plano.status
        ));
    }
    let pai_canon = pai_legado_no_host(dir_host, &plano.parent_dir).ok_or_else(|| {
        format!(
            "{comando}: promoção legada inválida: parentDir {:?}; esperado pasta comum dentro da casca do host fora das pastas reservadas.",
            plano.parent_dir
        )
    })?;
    let pai_lexical = Path::new(&plano.parent_dir);
    let nome_palco = format!("{PREFIXO_PALCO}{}", plano.token);
    conferir_filho_legado(
        pai_lexical,
        &pai_canon,
        &plano.folder_path,
        &plano.folder_name,
        "folderPath",
        comando,
    )?;
    conferir_filho_legado(
        pai_lexical,
        &pai_canon,
        &plano.staging_path,
        &nome_palco,
        "stagingPath",
        comando,
    )?;
    Ok(())
}

/// Converte um plano legado para o formato do host e aplica a validade dura
/// do plano host mais a contenção no host. Ausência de `versao` é aceita (a
/// 1.5.3 não tinha o campo) e normalizada para 1; o marcador interno `legado`
/// vem sempre do host, nunca do candidato.
fn plano_legado_de_valor(
    dir_host: &Path,
    mut valor: Value,
    token: &str,
    comando: &str,
) -> Result<PlanoPromocao, String> {
    let Some(objeto) = valor.as_object_mut() else {
        return Err(format!(
            "{comando}: promoção legada inválida; esperado objeto de plano."
        ));
    };
    let status = objeto.get("status").and_then(Value::as_str);
    if !matches!(status, Some("prepared") | Some("committing")) {
        return Err(format!(
            "{comando}: promoção legada inválida: status não é \"prepared\" nem \"committing\"."
        ));
    }
    if !objeto.contains_key("versao") {
        objeto.insert("versao".to_string(), Value::from(1u64));
    }
    objeto.remove("legado");
    let mut plano: PlanoPromocao = serde_json::from_value(valor).map_err(|e| {
        format!("{comando}: promoção legada inválida ({e}).")
    })?;
    validar_plano_host(&plano, token, comando)
        .map_err(|e| format!("{comando}: promoção legada inválida: {e}"))?;
    validar_legado_no_host(dir_host, &plano, comando)?;
    plano.legado = true;
    Ok(plano)
}

/// Campos de alvo de um candidato legado (mesmo inválido) só para a limpeza
/// conservadora do staging guardado; jamais usa `folderPath`.
fn campos_alvo_legado(valor: &Value) -> Option<(String, String)> {
    let objeto = valor.as_object()?;
    let parent = objeto.get("parentDir")?.as_str()?;
    let staging = objeto.get("stagingPath")?.as_str()?;
    Some((parent.to_string(), staging.to_string()))
}

/// Forma sintática de palco guardado fiel (`isGuardedStaging`): filho direto
/// do `parentDir` absoluto sem travessia/controle, nome com o prefixo
/// `.mesa-free-staging-` e sufixo não vazio. Não decide autorização do pai.
fn staging_legado_parece_guardado(parent_dir: &str, staging_path: &str) -> bool {
    use std::path::Component;
    let controle = |texto: &str| texto.chars().any(|c| c.is_control());
    let sem_travessia = |caminho: &Path| {
        caminho.is_absolute()
            && !caminho
                .components()
                .any(|c| matches!(c, Component::CurDir | Component::ParentDir))
    };
    let pai = Path::new(parent_dir);
    let palco = Path::new(staging_path);
    if parent_dir.trim().is_empty() || controle(parent_dir) || !sem_travessia(pai) {
        return false;
    }
    if staging_path.is_empty() || controle(staging_path) || !sem_travessia(palco) {
        return false;
    }
    if palco.parent() != Some(pai) {
        return false;
    }
    let Some(nome) = palco.file_name().and_then(|n| n.to_str()) else {
        return false;
    };
    nome.starts_with(PREFIXO_PALCO) && nome.len() > PREFIXO_PALCO.len()
}

/// Palco guardado que a recuperação legada pode remover: forma fiel, pai
/// canônico estritamente dentro da raiz segura do host (subpasta não
/// reservada, sem link) e nome de palco do token (ou prefixo quando o token
/// pedido é inválido). Devolve o caminho lexical para remover link sem seguir
/// o alvo; `None` quando deve ser preservado.
fn staging_legado_seguro(
    dir_host: &Path,
    parent_dir: &str,
    staging_path: &str,
    token: &str,
) -> Option<PathBuf> {
    if !staging_legado_parece_guardado(parent_dir, staging_path) {
        return None;
    }
    let palco = Path::new(staging_path);
    let nome = palco.file_name()?.to_str()?;
    if token_valido(token) && nome != format!("{PREFIXO_PALCO}{token}") {
        return None;
    }
    pai_legado_no_host(dir_host, parent_dir)?;
    Some(palco.to_path_buf())
}

/// Remove um palco legado já autorizado por `staging_legado_seguro`: link
/// simbólico sai como link (sem tocar no alvo), pasta comum sai com
/// `remove_dir_all`; ausente é no-op e qualquer outro tipo é recusado.
fn remover_palco_guardado_legado(caminho: &Path, comando: &str) -> Result<(), String> {
    let nome = caminho.file_name().and_then(|n| n.to_str()).unwrap_or("");
    if !nome.starts_with(PREFIXO_PALCO) || nome.len() <= PREFIXO_PALCO.len() {
        return Err(format!(
            "{comando}: staging {} fora do molde guardado; nada foi apagado.",
            caminho.display()
        ));
    }
    let Some(meta) = lstat_ou_ausente(caminho)? else {
        return Ok(());
    };
    let removido = if meta.file_type().is_symlink() {
        std::fs::remove_file(caminho)
    } else if meta.is_dir() {
        std::fs::remove_dir_all(caminho)
    } else {
        return Err(format!(
            "{comando}: staging {} não é pasta; nada foi apagado.",
            caminho.display()
        ));
    };
    removido.map_err(|erro| format!("{comando}: apagar {} falhou: {erro}", caminho.display()))
}

/// Contagem da limpeza conservadora de legado inválido.
#[derive(Debug, Default, Clone, Copy)]
struct LimpezaLegado {
    preservados: usize,
}

/// Limpa só palcos guardados seguros dos candidatos inválidos; staging fora
/// da raiz segura do host (ou em pasta reservada, ou de outro token) é
/// preservado e contado em `preservados`. Nunca toca em pasta de destino,
/// material ou caminho fora da raiz do host.
fn limpar_staging_legado(
    dir_host: &Path,
    candidatos: &[Value],
    token: &str,
    comando: &str,
) -> Result<LimpezaLegado, String> {
    let mut guardados: Vec<PathBuf> = Vec::new();
    let mut limpeza = LimpezaLegado::default();
    for candidato in candidatos {
        let Some((pai, palco)) = campos_alvo_legado(candidato) else {
            continue;
        };
        if !staging_legado_parece_guardado(&pai, &palco) {
            continue;
        }
        let Some(caminho) = staging_legado_seguro(dir_host, &pai, &palco, token) else {
            limpeza.preservados += 1;
            continue;
        };
        if guardados.iter().any(|existente| existente == &caminho) {
            continue;
        }
        remover_palco_guardado_legado(&caminho, comando)?;
        guardados.push(caminho);
    }
    Ok(limpeza)
}

/// Lê os candidatos legados elegíveis do token: promoções do estado e o
/// plano do journal (este só com token válido, sem formar caminho com token
/// adulterado). Ignora recibos `promoted`/`committed` (não são transação em
/// andamento). Ordem determinística: estado primeiro, journal depois.
fn ler_candidatos_legado(
    dir_host: &Path,
    token: &str,
    comando: &str,
) -> Result<Vec<Value>, String> {
    let estado = ler_json_legado_arquivo(
        &dir_host.join("estado.json"),
        "estado do host",
        comando,
    )?;
    let mut candidatos: Vec<Value> = estado
        .as_ref()
        .map(|valor| promocoes_do_estado(valor, token))
        .unwrap_or_default()
        .into_iter()
        .filter(|valor| !candidato_legado_ignorado(valor))
        .collect();
    if token_valido(token) {
        if let Some(plano_journal) = ler_journal_legado(dir_host, token, comando)?
            .as_ref()
            .and_then(|valor| valor.pointer("/registro/plano"))
            .filter(|plano| {
                plano.is_object()
                    && plano.get("token").and_then(Value::as_str) == Some(token)
                    && !candidato_legado_ignorado(plano)
            })
            .cloned()
        {
            candidatos.push(plano_journal);
        }
    }
    Ok(candidatos)
}

/// Núcleo da recuperação legada explícita. Plano host existente nunca é
/// sobrescrito (`Existente`); legado válido é gravado com a marca `legado`
/// (`Migrado`); candidato inválido não cria plano e, quando pedido, limpa só
/// palco guardado seguro (`Invalido` + contagem); sem candidato elegível é
/// `Ausente`. Só `casca_livre_promover_legado` e o fallback de `desfazer_em`
/// usam este núcleo — `ler_plano_host` é leitura pura.
fn migrar_legado_interno_com_limpeza(
    dir_host: &Path,
    token: &str,
    comando: &str,
    limpar_invalido: bool,
) -> Result<(ResultadoLegado, LimpezaLegado), String> {
    validar_dir_host(dir_host, comando)?;
    if token_valido(token) && plano_host_presente(dir_host, token, comando)? {
        return Ok((ResultadoLegado::Existente, LimpezaLegado::default()));
    }
    let candidatos = ler_candidatos_legado(dir_host, token, comando)?;
    if candidatos.is_empty() {
        return Ok((ResultadoLegado::Ausente, LimpezaLegado::default()));
    }
    if token_valido(token) {
        for candidato in &candidatos {
            if let Ok(plano) = plano_legado_de_valor(dir_host, candidato.clone(), token, comando) {
                gravar_plano_novo(dir_host, &plano, comando)?;
                return Ok((ResultadoLegado::Migrado(plano), LimpezaLegado::default()));
            }
        }
    }
    let limpeza = if limpar_invalido {
        limpar_staging_legado(dir_host, &candidatos, token, comando)?
    } else {
        LimpezaLegado::default()
    };
    Ok((ResultadoLegado::Invalido, limpeza))
}

fn migrar_legado_interno(
    dir_host: &Path,
    token: &str,
    comando: &str,
    limpar_invalido: bool,
) -> Result<ResultadoLegado, String> {
    migrar_legado_interno_com_limpeza(dir_host, token, comando, limpar_invalido)
        .map(|(resultado, _)| resultado)
}

/// Lê o plano host do token com validação completa (symlink, arquivo comum,
/// teto, JSON e campos). LEITURA PURA: nunca reconstrói nem grava plano de
/// legado (a recuperação legada é só do comando explícito de boot). Token
/// inválido/desconhecido ou plano adulterado devolve erro nomeado sem escrever
/// nada.
pub(crate) fn ler_plano_host(
    dir_host: &Path,
    token: &str,
    comando: &str,
) -> Result<PlanoPromocao, String> {
    if !token_valido(token) {
        return Err(format!(
            "{comando}: recebido token {token:?}; esperado hex minúsculo de 16 a 64 caracteres."
        ));
    }
    validar_dir_host(dir_host, comando)?;
    match ler_plano_do_arquivo(dir_host, token, comando)? {
        Some(plano) => Ok(plano),
        None => Err(plano_nao_encontrado(token, comando)),
    }
}

/// Recupera a promoção legada do token no boot (comando explícito): plano
/// host existente não é sobrescrito (`existente`); legado válido é gravado
/// atomicamente (`migrado`); legado inválido não cria plano, limpa só staging
/// guardado seguro e devolve `invalido`; sem candidato (inclusive token
/// inválido sem promoção correspondente) devolve `ausente`.
pub(crate) fn legado_em(dir_host: &Path, token: &str) -> Result<Value, String> {
    let comando = "casca_livre_promover_legado";
    match migrar_legado_interno_com_limpeza(dir_host, token, comando, true)?.0 {
        ResultadoLegado::Existente => Ok(serde_json::json!({"estado": "existente"})),
        ResultadoLegado::Migrado(_) => Ok(serde_json::json!({"estado": "migrado"})),
        ResultadoLegado::Invalido => Ok(serde_json::json!({"estado": "invalido"})),
        ResultadoLegado::Ausente => Ok(serde_json::json!({"estado": "ausente"})),
    }
}

/// Grava um plano novo sob `<casca>/free-promotions/planos/<token>.json`
/// atomicamente; recusa sobrescrever qualquer coisa já existente.
fn gravar_plano_novo(dir_host: &Path, plano: &PlanoPromocao, comando: &str) -> Result<(), String> {
    let planos = garantir_pasta_planos(dir_host, comando)?;
    let caminho = planos.join(format!("{}.json", plano.token));
    if caminho.symlink_metadata().is_ok() {
        return Err(format!(
            "{comando}: plano {} já existe; esperado token novo.",
            caminho.display()
        ));
    }
    let texto = serde_json::to_string_pretty(plano)
        .map_err(|e| format!("{comando}: serializar o plano falhou: {e}"))?;
    crate::config::gravar_atomico(&caminho, texto.as_bytes()).map_err(|e| {
        format!("{comando}: gravar plano {} falhou: {e}", caminho.display())
    })
}

/// Regrava o plano do host (transições de status do commit) só sobre o
/// arquivo comum do próprio token; nunca segue link simbólico.
pub(crate) fn gravar_plano_existente(dir_host: &Path, plano: &PlanoPromocao, comando: &str) -> Result<(), String> {
    let caminho = caminho_plano_host(dir_host, &plano.token, comando)?;
    let planos = dir_host.join(PASTA_PROMOCOES).join(PASTA_PLANOS);
    let raiz = dir_host.join(PASTA_PROMOCOES);
    for (pasta, rotulo) in [(&raiz, "a raiz de promoções do host"), (&planos, "a pasta de planos do host")] {
        match std::fs::symlink_metadata(pasta) {
            Ok(meta) if meta.is_dir() && !meta.file_type().is_symlink() => {}
            Ok(_) => {
                return Err(format!(
                    "{comando}: {} não é pasta comum; esperado {rotulo}.",
                    pasta.display()
                ));
            }
            Err(e)
                if matches!(
                    e.kind(),
                    std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory
                ) =>
            {
                return Err(format!(
                    "{comando}: plano {} ausente; esperado plano preparado no host.",
                    caminho.display()
                ));
            }
            Err(e) => {
                return Err(format!(
                    "{comando}: conferir {} falhou: {e}",
                    pasta.display()
                ));
            }
        }
    }
    match std::fs::symlink_metadata(&caminho) {
        Ok(meta) if meta.is_file() && !meta.file_type().is_symlink() => {}
        Ok(_) => {
            return Err(format!(
                "{comando}: plano {} não é arquivo comum; nada foi sobrescrito.",
                caminho.display()
            ));
        }
        Err(e)
            if matches!(
                e.kind(),
                std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory
            ) =>
        {
            return Err(format!(
                "{comando}: plano {} ausente; esperado plano preparado no host.",
                caminho.display()
            ));
        }
        Err(e) => {
            return Err(format!(
                "{comando}: conferir {} falhou: {e}",
                caminho.display()
            ));
        }
    }
    let texto = serde_json::to_string_pretty(plano)
        .map_err(|e| format!("{comando}: serializar o plano falhou: {e}"))?;
    crate::config::gravar_atomico(&caminho, texto.as_bytes()).map_err(|e| {
        format!("{comando}: gravar plano {} falhou: {e}", caminho.display())
    })
}

/// O palco esperado do plano sob o pai canônico.
fn palco_esperado(pai: &Path, token: &str) -> PathBuf {
    pai.join(format!("{PREFIXO_PALCO}{token}"))
}

/// Confere palco e pasta do plano contra o pai: são filhos diretos com os
/// nomes do plano (a guarda `assertPromotionTarget` fiel).
pub(crate) fn conferir_alvos(plano: &PlanoPromocao, comando: &str) -> Result<(PathBuf, PathBuf), String> {
    let pai = pai_conferido(&plano.parent_dir, comando)?;
    let palco = Path::new(&plano.staging_path);
    let pasta = Path::new(&plano.folder_path);
    let palco_vazio_em_promovida = plano.status == "promoted" && plano.staging_path.is_empty();
    let palco_ok = palco_vazio_em_promovida
        || (palco.parent() == Some(pai.as_path())
            && palco
                .file_name()
                .is_some_and(|n| n.to_string_lossy() == format!("{PREFIXO_PALCO}{}", plano.token)));
    let pasta_ok = pasta.parent() == Some(pai.as_path())
        && pasta.file_name().is_some_and(|n| n.to_string_lossy() == plano.folder_name);
    if !palco_ok || !pasta_ok {
        return Err(format!(
            "{comando}: recebido plano com palco {:?} e pasta {:?} fora de {}; \
             esperado filhos diretos do pai escolhido.",
            plano.staging_path, plano.folder_path, pai.display()
        ));
    }
    let palco_resolvido = if palco_vazio_em_promovida {
        palco_esperado(&pai, &plano.token)
    } else {
        palco.to_path_buf()
    };
    Ok((palco_resolvido, pasta.to_path_buf()))
}

/// Lê os bytes do material gerenciado conferindo tamanho e sha256 do plano.
/// Ignora qualquer `path` vindo do renderer: resolve sempre
/// `<casca>/free/<sessao>/materials/<nome>` e devolve o canônico do host.
fn ler_material_conferido(
    dir_casca: &Path,
    sessao_id: &str,
    material: &MaterialPlano,
    comando: &str,
) -> Result<(Vec<u8>, PathBuf), String> {
    if !nome_material_valido(&material.name) {
        return Err(format!(
            "{comando}: recebido nome {:?}; esperado nome de arquivo .pdf simples.",
            material.name
        ));
    }
    let caminho = caminho_material(dir_casca, sessao_id, &material.name)?;
    let canonico = crate::caminho::canonico(&caminho).map_err(|e| {
        format!("{comando}: material {} não lê: {e}", caminho.display())
    })?;
    let esperado_pai = crate::caminho::canonico(
        dir_casca.join("free").join(sessao_id.trim()).join("materials"),
    )
    .map_err(|e| format!("{comando}: pasta de materiais não resolve: {e}"))?;
    if canonico.parent() != Some(esperado_pai.as_path()) || !canonico.is_file() {
        return Err(format!(
            "{comando}: recebido material {}; esperado arquivo dentro de <casca>/free/<sessao>/materials/.",
            caminho.display()
        ));
    }
    let bytes = std::fs::read(&canonico)
        .map_err(|e| format!("{comando}: ler {} falhou: {e}", canonico.display()))?;
    if bytes.len() as u64 != material.bytes {
        return Err(format!(
            "{comando}: material {} tem {} bytes; esperado {} bytes do registro.",
            material.name,
            bytes.len(),
            material.bytes
        ));
    }
    let sha = crate::estudo::sha256_hex(&bytes)?;
    if sha != material.sha256.to_ascii_lowercase() {
        return Err(format!(
            "{comando}: material {} diverge do registro (conteúdo alterado).",
            material.name
        ));
    }
    Ok((bytes, canonico))
}

/// Publica uma cópia no palco conferindo a cópia relida (tamanho + sha).
fn copiar_para_palco(
    palco_materiais: &Path,
    material: &MaterialPlano,
    bytes: &[u8],
    comando: &str,
) -> Result<(), String> {
    let destino = palco_materiais.join(&material.name);
    let mut arquivo = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&destino)
        .map_err(|e| format!("{comando}: criar {} no palco falhou: {e}", destino.display()))?;
    arquivo
        .write_all(bytes)
        .map_err(|e| format!("{comando}: gravar {} no palco falhou: {e}", destino.display()))?;
    arquivo
        .sync_all()
        .map_err(|e| format!("{comando}: sincronizar {} no palco falhou: {e}", destino.display()))?;
    drop(arquivo);
    let relido = std::fs::read(&destino)
        .map_err(|e| format!("{comando}: reler {} falhou: {e}", destino.display()))?;
    if relido.len() as u64 != material.bytes
        || crate::estudo::sha256_hex(&relido)? != material.sha256.to_ascii_lowercase()
    {
        return Err(format!(
            "{comando}: cópia de {} no palco diverge do registro.",
            material.name
        ));
    }
    Ok(())
}

/// Compara o pai lexicalmente e, se preciso, pelos caminhos canônicos.
fn mesmo_pai(pai_do_alvo: &Path, parent_dir: &Path) -> bool {
    if pai_do_alvo == parent_dir {
        return true;
    }
    if !pai_do_alvo.is_absolute() || !parent_dir.is_absolute() {
        return false;
    }
    match (
        crate::caminho::canonico(pai_do_alvo),
        crate::caminho::canonico(parent_dir),
    ) {
        (Ok(a), Ok(b)) => a == b,
        _ => false,
    }
}

/// Confere a pasta de destino do plano (filha direta com o nome do plano).
fn conferir_pasta_do_plano(plano: &PlanoPromocao) -> Result<PathBuf, String> {
    let pasta = Path::new(&plano.folder_path);
    let pai = Path::new(&plano.parent_dir);
    let nome = pasta.file_name().and_then(|n| n.to_str()).unwrap_or("");
    let pai_ok = pasta.parent().is_some_and(|p| mesmo_pai(p, pai));
    let nome_ok = !plano.folder_name.is_empty() && nome == plano.folder_name;
    if !pai_ok || !nome_ok {
        return Err("pasta de destino fora da pasta autorizada; nada foi apagado".to_string());
    }
    Ok(pasta.to_path_buf())
}

/// O `verifyPromotedFolder` fiel (`free-workspace-promotion.cjs:216-232`):
/// a pasta promovida só pode ter `materials/` com exatamente os arquivos do
/// plano e os mesmos sha256; qualquer divergência recusa sem apagar nada.
fn verificar_pasta_promovida(pasta: &Path, materiais: &[MaterialPlano]) -> Result<(), String> {
    let meta = std::fs::symlink_metadata(pasta).ok();
    if !meta
        .as_ref()
        .is_some_and(|m| m.is_dir() && !m.file_type().is_symlink())
    {
        return Err("pasta promovida não confere; nada foi apagado".to_string());
    }
    let mut entradas: Vec<String> = Vec::new();
    for entrada in std::fs::read_dir(pasta)
        .map_err(|_| "a pasta de destino tem conteúdo inesperado; nada foi apagado".to_string())?
    {
        let entrada = entrada
            .map_err(|_| "a pasta de destino tem conteúdo inesperado; nada foi apagado".to_string())?;
        entradas.push(entrada.file_name().to_string_lossy().into_owned());
    }
    entradas.sort();
    if entradas.len() != 1 || entradas[0] != "materials" {
        return Err("a pasta de destino tem conteúdo inesperado; nada foi apagado".to_string());
    }
    let materiais_dir = pasta.join("materials");
    let mut nomes: Vec<String> = Vec::new();
    for entrada in std::fs::read_dir(&materiais_dir)
        .map_err(|_| "a pasta de destino tem conteúdo inesperado; nada foi apagado".to_string())?
    {
        let entrada = entrada
            .map_err(|_| "a pasta de destino tem conteúdo inesperado; nada foi apagado".to_string())?;
        nomes.push(entrada.file_name().to_string_lossy().into_owned());
    }
    nomes.sort();
    let mut esperados: Vec<String> = materiais.iter().map(|m| m.name.clone()).collect();
    esperados.sort();
    if nomes != esperados {
        return Err("a pasta de destino tem arquivos inesperados; nada foi apagado".to_string());
    }
    for material in materiais {
        let arquivo = materiais_dir.join(&material.name);
        let meta_arquivo = std::fs::symlink_metadata(&arquivo).ok();
        if !meta_arquivo
            .as_ref()
            .is_some_and(|m| m.is_file() && !m.file_type().is_symlink())
        {
            return Err("arquivo promovido não confere; nada foi apagado".to_string());
        }
        let sha = crate::estudo::sha256_hex(&std::fs::read(&arquivo).map_err(|_| {
            "arquivo promovido não confere; nada foi apagado".to_string()
        })?)?;
        if sha != material.sha256.to_ascii_lowercase() {
            return Err("arquivo promovido mudou; nada foi apagado".to_string());
        }
    }
    Ok(())
}

/// O `isGuardedStaging` fiel: palco filho direto do pai, com o prefixo de staging.
pub(crate) fn palco_guardado(plano: &PlanoPromocao) -> bool {
    let palco = Path::new(&plano.staging_path);
    let nome = palco.file_name().and_then(|n| n.to_str()).unwrap_or("");
    palco.parent().is_some_and(|pai| mesmo_pai(pai, Path::new(&plano.parent_dir)))
        && nome.len() > PREFIXO_PALCO.len()
        && nome.starts_with(PREFIXO_PALCO)
}

/// O `removeStagingGuarded` fiel (`free-workspace-promotion.cjs:39-53`): só
/// remove palco guardado; link sai sem tocar no destino dele.
/// As guardas do `remover_palco_guardado`: o que há no palco, se puder sair.
fn conferir_palco_guardado(plano: &PlanoPromocao) -> Result<Option<std::fs::Metadata>, String> {
    if !palco_guardado(plano) {
        return Err("staging fora da pasta autorizada; nada foi apagado".to_string());
    }
    let meta = lstat_ou_ausente(Path::new(&plano.staging_path))?;
    if meta.as_ref().is_some_and(|m| !m.is_dir() && !m.file_type().is_symlink()) {
        return Err("staging não é pasta; nada foi apagado".to_string());
    }
    Ok(meta)
}

fn remover_palco_guardado(plano: &PlanoPromocao) -> Result<(), String> {
    let palco = Path::new(&plano.staging_path);
    let Some(meta) = conferir_palco_guardado(plano)? else {
        return Ok(());
    };
    let removido = if meta.file_type().is_symlink() {
        std::fs::remove_file(palco)
    } else {
        std::fs::remove_dir_all(palco)
    };
    removido.map_err(|erro| format!("apagar {} falhou: {erro}", palco.display()))
}

/// Prepara a promoção: escolhe a pasta nova livre sob o pai autorizado pelo
/// diálogo do fluxo `"promocao"`, monta o palco, copia cada material conferido
/// do host, gera o token no Rust e grava o plano canônico em
/// `<casca>/free-promotions/planos/<token>.json` (o `preparePromotion` fiel).
pub(crate) fn preparar_em(
    dir_host: &Path,
    concessoes: &crate::concessoes::EstadoConcessoes,
    sessao_id: &str,
    parent_dir: &str,
    nome_pasta_base: &str,
    materiais: Vec<MaterialPlano>,
) -> Result<PlanoPromocao, String> {
    let comando = "casca_livre_promover_preparar";
    validar_dir_host(dir_host, comando)?;
    if !sessao_id_valido(sessao_id) {
        return Err(format!(
            "{comando}: recebido sessaoId {sessao_id:?}; esperado id [A-Za-z0-9][A-Za-z0-9._-]{{0,127}} sem \"..\"."
        ));
    }
    if !nome_pasta_valido(nome_pasta_base) {
        return Err(format!(
            "{comando}: recebido nomePastaBase {nome_pasta_base:?}; esperado nome de pasta simples (sem separador)."
        ));
    }
    if materiais.is_empty() || materiais.len() > 500 {
        return Err(format!(
            "{comando}: recebido {} materiais; esperado 1..=500.",
            materiais.len()
        ));
    }
    let pai = pai_conferido(parent_dir, comando)?;
    if !concessoes.pasta_fluxo_contem("promocao", &pai) {
        return Err(format!(
            "{comando}: recebido parentDir {parent_dir:?}; esperado pasta escolhida no diálogo de promoção (campo \"promocao\")."
        ));
    }
    let token = token_novo(comando)?;
    let palco = palco_esperado(&pai, &token);
    if palco.symlink_metadata().is_ok() {
        return Err(format!(
            "{comando}: palco {} já existe; esperado palco livre (promoção já preparada?).",
            palco.display()
        ));
    }
    let mut nome_pasta = None;
    for tentativa in 0..MAX_TENTATIVAS {
        let candidato = nome_candidato_pasta(nome_pasta_base, tentativa);
        if pai.join(&candidato).symlink_metadata().is_err() {
            nome_pasta = Some(candidato);
            break;
        }
    }
    let nome_pasta = nome_pasta.ok_or_else(|| {
        format!(
            "{comando}: nenhuma pasta livre para {nome_pasta_base:?} sob {}.",
            pai.display()
        )
    })?;
    let materiais_dir = palco.join("materials");
    let mut materiais_do_host = Vec::with_capacity(materiais.len());
    let montagem = (|| -> Result<(), String> {
        std::fs::create_dir_all(&materiais_dir).map_err(|e| {
            format!("{comando}: criar palco {} falhou: {e}", palco.display())
        })?;
        for material in &materiais {
            let (bytes, caminho) = ler_material_conferido(dir_host, sessao_id, material, comando)?;
            copiar_para_palco(&materiais_dir, material, &bytes, comando)?;
            materiais_do_host.push(MaterialPlano {
                name: material.name.clone(),
                path: caminho.to_string_lossy().into_owned(),
                bytes: bytes.len() as u64,
                sha256: material.sha256.to_ascii_lowercase(),
            });
        }
        Ok(())
    })();
    if let Err(erro) = montagem {
        let _ = std::fs::remove_dir_all(&palco);
        return Err(erro);
    }
    let plano = PlanoPromocao {
        versao: 1,
        status: "prepared".to_string(),
        token,
        parent_dir: pai.to_string_lossy().into_owned(),
        folder_path: pai.join(&nome_pasta).to_string_lossy().into_owned(),
        folder_name: nome_pasta,
        staging_path: palco.to_string_lossy().into_owned(),
        materiais: materiais_do_host,
        at: String::new(),
        course_id: String::new(),
        course_name: String::new(),
        legado: false,
    };
    if let Err(erro) = gravar_plano_novo(dir_host, &plano, comando) {
        let _ = std::fs::remove_dir_all(&palco);
        return Err(erro);
    }
    Ok(plano)
}

/// Prepara a promoção pedindo pai escolhido no diálogo `campo="promocao"`,
/// sessão/materiais do host; token e plano canônico nascem no Rust.
#[tauri::command]
pub fn casca_livre_promover_preparar(
    estado: tauri::State<'_, crate::EstadoConfig>,
    concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>,
    webview: tauri::Webview,
    sessao_id: String,
    parent_dir: String,
    nome_pasta_base: String,
    materiais: Vec<MaterialPlano>,
) -> Result<PlanoPromocao, String> {
    let comando = "casca_livre_promover_preparar";
    crate::remetente::garantir_remetente(&webview, comando)?;
    let dir_host = crate::casca_dir_do_estado(&estado, comando)?;
    preparar_em(
        Path::new(&dir_host),
        &concessoes,
        &sessao_id,
        &parent_dir,
        &nome_pasta_base,
        materiais,
    )
}

/// Devolve o plano canônico do host pelo token (para o shim reidratar sem
/// carregar plano do renderer).
pub(crate) fn plano_em(dir_host: &Path, token: &str) -> Result<PlanoPromocao, String> {
    ler_plano_host(dir_host, token, "casca_livre_promover_plano")
}

/// Lê o plano host do token para o shim.
#[tauri::command]
pub fn casca_livre_promover_plano(
    estado: tauri::State<'_, crate::EstadoConfig>,
    webview: tauri::Webview,
    token: String,
) -> Result<PlanoPromocao, String> {
    let comando = "casca_livre_promover_plano";
    crate::remetente::garantir_remetente(&webview, comando)?;
    let dir_host = crate::casca_dir_do_estado(&estado, comando)?;
    plano_em(Path::new(&dir_host), &token)
}

/// Renomeia o palco para a pasta nova e confere o resultado (o
/// `commitPromotion` fiel). O plano vem do host pelo token; a transição de
/// status (`prepared` → `committing` → `promoted`) acompanha o registro da
/// 1.5.3 para que `desfazer` decida pelo mesmo estado. Idempotente na
/// recuperação: pasta já renomeada sem palco volta conferida.
pub(crate) fn commit_em(dir_host: &Path, token: &str) -> Result<PlanoPromocao, String> {
    let comando = "casca_livre_promover_commit";
    let mut plano = ler_plano_host(dir_host, token, comando)?;
    let status_original = plano.status.clone();
    let (palco, pasta) = conferir_alvos(&plano, comando)?;
    let palco_existe = lstat_ou_ausente(&palco)?.is_some();
    let pasta_existe = lstat_ou_ausente(&pasta)?.is_some();
    if palco_existe && pasta_existe {
        return Err(
            "staging e pasta de destino existem ao mesmo tempo; resolva antes de confirmar"
                .to_string(),
        );
    }
    if !palco_existe && !pasta_existe {
        return Err(if status_original == "prepared" {
            "staging da promoção sumiu; desfaça e prepare de novo".to_string()
        } else {
            "transação de promoção sem staging nem destino; desfaça e prepare de novo".to_string()
        });
    }
    if palco_existe {
        let meta = std::fs::symlink_metadata(&palco)
            .map_err(|erro| format!("conferir palco falhou: {erro}"))?;
        if !meta.is_dir() || meta.file_type().is_symlink() {
            return Err("staging da promoção sumiu; desfaça e prepare de novo".to_string());
        }
        if plano.status == "prepared" {
            plano.status = "committing".to_string();
            gravar_plano_existente(dir_host, &plano, comando)?;
        }
        crate::config::renomear_com_retry(&palco, &pasta).map_err(|erro| {
            format!("não foi possível publicar a pasta da matéria: {erro}")
        })?;
    }
    verificar_pasta_promovida(&pasta, &plano.materiais)?;
    if plano.status != "promoted" {
        plano.status = "promoted".to_string();
        plano.staging_path.clear();
        gravar_plano_existente(dir_host, &plano, comando)?;
    }
    Ok(plano)
}

/// Confirma a promoção do token carregando o plano do host.
#[tauri::command(async)]
pub fn casca_livre_promover_commit(
    estado: tauri::State<'_, crate::EstadoConfig>,
    webview: tauri::Webview,
    token: String,
) -> Result<PlanoPromocao, String> {
    let comando = "casca_livre_promover_commit";
    crate::remetente::garantir_remetente(&webview, comando)?;
    let dir_host = crate::casca_dir_do_estado(&estado, comando)?;
    commit_em(Path::new(&dir_host), &token)
}

/// Remove palco e/ou pasta nova conferidos (o `rollbackPromotion` fiel,
/// `free-workspace-promotion.cjs:233-250`): em `prepared` só o staging é
/// removido (a pasta de destino nunca é apagada); em `promoted`/`committing`
/// a pasta verificada sai antes e o staging guardado depois. Plano marcado
/// `legado` (reconstruído de estado/journal antigo) NUNCA apaga a pasta de
/// destino/material: só remove palco guardado dentro da raiz segura do host.
/// Carrega o plano do host pelo token, é idempotente e não apaga o plano.
fn desfazer_plano_em(dir_host: &Path, plano: &PlanoPromocao, so_conferir: bool) -> Result<bool, String> {
    let comando = "casca_livre_promover_desfazer";
    if plano.legado {
        if !plano.staging_path.is_empty() {
            match staging_legado_seguro(dir_host, &plano.parent_dir, &plano.staging_path, &plano.token) {
                Some(_) if so_conferir => {}
                Some(caminho) => remover_palco_guardado_legado(&caminho, comando)?,
                None => {
                    return Err(
                        "staging fora da raiz segura do host preservado; nada foi apagado"
                            .to_string(),
                    );
                }
            }
        }
        return Ok(true);
    }
    if plano.status == "promoted" || plano.status == "committing" {
        if !plano.folder_path.is_empty() {
            let pasta = Path::new(&plano.folder_path);
            if lstat_ou_ausente(pasta)?.is_some() {
                let conferida = conferir_pasta_do_plano(plano)?;
                verificar_pasta_promovida(&conferida, &plano.materiais)?;
                if !so_conferir {
                    std::fs::remove_dir_all(&conferida).map_err(|erro| {
                        format!("apagar {} falhou: {erro}", conferida.display())
                    })?;
                }
            }
        }
        if !plano.staging_path.is_empty() {
            if so_conferir {
                conferir_palco_guardado(plano)?;
            } else {
                remover_palco_guardado(plano)?;
            }
        }
        return Ok(true);
    }
    if so_conferir {
        conferir_palco_guardado(plano)?;
    } else {
        remover_palco_guardado(plano)?;
    }
    Ok(true)
}

/// Fallback do `desfazer_em` quando não há plano no arquivo: nunca reconstrói
/// nem grava plano (comando genérico é leitura pura do arquivo). Só legado
/// inválido tem limpeza conservadora: remove apenas palco guardado seguro
/// dentro da raiz do host e devolve `Ok(true)`; legado válido sem plano,
/// promoção `promoted`/`committed` ou ausente devolvem `Ok(false)` e mantêm o
/// erro de plano não encontrado sem tocar disco. Staging fora da raiz segura
/// é preservado e vira erro nomeado para o log do boot.
fn tentar_limpar_legado_em(
    dir_host: &Path,
    token: &str,
    comando: &str,
) -> Result<bool, String> {
    let token_ok = token_valido(token);
    if validar_dir_host(dir_host, comando).is_err() {
        return Ok(false);
    }
    if token_ok && plano_host_presente(dir_host, token, comando)? {
        return Ok(false);
    }
    let candidatos = match ler_candidatos_legado(dir_host, token, comando) {
        Ok(candidatos) => candidatos,
        Err(_) if !token_ok => return Ok(false),
        Err(erro) => return Err(erro),
    };
    if candidatos.is_empty() {
        return Ok(false);
    }
    if token_ok {
        for candidato in &candidatos {
            if plano_legado_de_valor(dir_host, candidato.clone(), token, comando).is_ok() {
                return Ok(false);
            }
        }
    }
    let limpeza = limpar_staging_legado(dir_host, &candidatos, token, comando)?;
    if limpeza.preservados > 0 {
        return Err(
            "staging fora da raiz segura do host preservado; nada foi apagado".to_string(),
        );
    }
    Ok(true)
}

pub(crate) fn desfazer_em(dir_host: &Path, token: &str) -> Result<bool, String> {
    let comando = "casca_livre_promover_desfazer";
    match ler_plano_host(dir_host, token, comando) {
        Ok(plano) => desfazer_plano_em(dir_host, &plano, false),
        Err(erro) => {
            if tentar_limpar_legado_em(dir_host, token, comando)? {
                Ok(true)
            } else {
                Err(erro)
            }
        }
    }
}

/// M10: as mesmas guardas do desfazer, sem apagar nada. Sem plano legível não há
/// o que antecipar.
pub(crate) fn conferir_desfazer_em(dir_host: &Path, token: &str) -> Result<(), String> {
    match ler_plano_host(dir_host, token, "casca_livre_promover_desfazer") {
        Ok(plano) => desfazer_plano_em(dir_host, &plano, true).map(drop),
        Err(_) => Ok(()),
    }
}

/// Desfaz a promoção do token carregando o plano do host.
#[tauri::command]
pub fn casca_livre_promover_desfazer(
    estado: tauri::State<'_, crate::EstadoConfig>,
    webview: tauri::Webview,
    token: String,
    conferir: Option<bool>,
) -> Result<bool, String> {
    let comando = "casca_livre_promover_desfazer";
    crate::remetente::garantir_remetente(&webview, comando)?;
    let dir_host = crate::casca_dir_do_estado(&estado, comando)?;
    if conferir == Some(true) {
        return conferir_desfazer_em(Path::new(&dir_host), &token).map(|()| true);
    }
    desfazer_em(Path::new(&dir_host), &token)
}

/// Esquece o plano host do token: remove só
/// `<casca>/free-promotions/planos/<token>.json` comum (recusa link
/// simbólico/não-arquivo comum, ausente é Ok), sem tocar em mais nada.
pub(crate) fn esquecer_em(dir_host: &Path, token: &str) -> Result<(), String> {
    let comando = "casca_livre_promover_esquecer";
    if !token_valido(token) {
        return Err(format!(
            "{comando}: recebido token {token:?}; esperado hex minúsculo de 16 a 64 caracteres."
        ));
    }
    validar_dir_host(dir_host, comando)?;
    crate::promocao_diario::remover_plano_host(dir_host, token, comando)
}

/// Apaga o plano host do token (chamado pelo shim depois de limpar
/// `promotion` no registro; o diário `concluir` tem o mesmo gancho).
#[tauri::command]
pub fn casca_livre_promover_esquecer(
    estado: tauri::State<'_, crate::EstadoConfig>,
    webview: tauri::Webview,
    token: String,
) -> Result<(), String> {
    let comando = "casca_livre_promover_esquecer";
    crate::remetente::garantir_remetente(&webview, comando)?;
    let dir_host = crate::casca_dir_do_estado(&estado, comando)?;
    esquecer_em(Path::new(&dir_host), &token)
}

/// Lista os planos host de `<casca>/free-promotions/planos/` sem escrever nem
/// apagar nada (varredura segura do boot, F6b): nomes fora do molde
/// `<token>.json` são ignorados; cada plano é validado como `ler_plano_host`
/// (sem seguir symlink, arquivo comum, teto e campos) e marcado
/// `invalido: true` quando falha; o válido devolve token, status e se palco
/// e pasta existem agora (`lstat` sem seguir link; erro de leitura vira
/// inválido, fail-closed).
pub(crate) fn listar_planos_em(dir_host: &Path) -> Result<Value, String> {
    let comando = "casca_livre_promover_listar";
    validar_dir_host(dir_host, comando)?;
    let raiz = dir_host.join(PASTA_PROMOCOES);
    let meta_raiz = match std::fs::symlink_metadata(&raiz) {
        Ok(meta) => meta,
        Err(e)
            if matches!(
                e.kind(),
                std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory
            ) =>
        {
            return Ok(Value::Array(vec![]));
        }
        Err(e) => {
            return Err(format!(
                "{comando}: listar {} falhou: {e}",
                raiz.display()
            ));
        }
    };
    if meta_raiz.file_type().is_symlink() || !meta_raiz.is_dir() {
        return Err(format!(
            "{comando}: {} não é pasta comum; esperado a raiz de promoções do host.",
            raiz.display()
        ));
    }
    let planos = raiz.join(PASTA_PLANOS);
    let meta_planos = match std::fs::symlink_metadata(&planos) {
        Ok(meta) => meta,
        Err(e)
            if matches!(
                e.kind(),
                std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory
            ) =>
        {
            return Ok(Value::Array(vec![]));
        }
        Err(e) => {
            return Err(format!(
                "{comando}: listar {} falhou: {e}",
                planos.display()
            ));
        }
    };
    if meta_planos.file_type().is_symlink() || !meta_planos.is_dir() {
        return Err(format!(
            "{comando}: {} não é pasta comum; esperado a pasta de planos do host.",
            planos.display()
        ));
    }
    let mut entradas = 0usize;
    let mut tokens: Vec<String> = Vec::new();
    for entrada in std::fs::read_dir(&planos)
        .map_err(|e| format!("{comando}: listar {} falhou: {e}", planos.display()))?
    {
        let entrada = entrada
            .map_err(|e| format!("{comando}: listar {} falhou: {e}", planos.display()))?;
        entradas += 1;
        if entradas > MAX_ENTRADAS_PLANOS {
            return Err(format!(
                "{comando}: {} tem mais de {MAX_ENTRADAS_PLANOS} entradas; esperado varredura limitada.",
                planos.display()
            ));
        }
        let nome = entrada.file_name().to_string_lossy().into_owned();
        let Some(token) = nome.strip_suffix(".json") else {
            continue;
        };
        if !token_valido(token) {
            continue;
        }
        tokens.push(token.to_string());
        if tokens.len() > MAX_PLANOS_VARREDURA {
            return Err(format!(
                "{comando}: {} tem mais de {MAX_PLANOS_VARREDURA} planos; esperado varredura limitada.",
                planos.display()
            ));
        }
    }
    tokens.sort();
    let mut itens = Vec::with_capacity(tokens.len());
    for token in tokens {
        let lido = ler_plano_do_arquivo(dir_host, &token, comando).and_then(|plano| {
            let plano = plano.ok_or_else(|| plano_nao_encontrado(&token, comando))?;
            let palco = if plano.staging_path.is_empty() {
                false
            } else {
                lstat_ou_ausente(Path::new(&plano.staging_path))?.is_some()
            };
            let pasta = lstat_ou_ausente(Path::new(&plano.folder_path))?.is_some();
            Ok((plano.status, palco, pasta))
        });
        match lido {
            Ok((status, palco, pasta)) => itens.push(serde_json::json!({
                "token": token,
                "status": status,
                "palco": palco,
                "pasta": pasta,
            })),
            Err(_) => itens.push(serde_json::json!({
                "token": token,
                "invalido": true,
            })),
        }
    }
    Ok(Value::Array(itens))
}

/// Lista os planos host da promoção para a recuperação de órfãos no boot;
/// sem token nem caminho livre do renderer.
#[tauri::command]
pub fn casca_livre_promover_listar(
    estado: tauri::State<'_, crate::EstadoConfig>,
    webview: tauri::Webview,
) -> Result<Value, String> {
    let comando = "casca_livre_promover_listar";
    crate::remetente::garantir_remetente(&webview, comando)?;
    let dir_host = crate::casca_dir_do_estado(&estado, comando)?;
    listar_planos_em(Path::new(&dir_host))
}

/// Recupera no boot uma promoção legada sem plano host pelo token; sem
/// caminho/plano livre do renderer.
#[tauri::command]
pub fn casca_livre_promover_legado(
    estado: tauri::State<'_, crate::EstadoConfig>,
    webview: tauri::Webview,
    token: String,
) -> Result<Value, String> {
    let comando = "casca_livre_promover_legado";
    crate::remetente::garantir_remetente(&webview, comando)?;
    let dir_host = crate::casca_dir_do_estado(&estado, comando)?;
    legado_em(Path::new(&dir_host), &token)
}

/// Copia um material livre para `<curso>/Materiais da Mesa/` com nome
/// candidato exclusivo e a cópia relida (o `addToCourse` fiel).
pub(crate) fn copiar_material_livre_em(
    dir_host: &Path,
    sessao_id: &str,
    nome_origem: &str,
    curso_id: &str,
) -> Result<MaterialCopiado, String> {
    let comando = "casca_livre_material_copiar";
    if !nome_material_valido(nome_origem) {
        return Err(format!(
            "{comando}: recebido nomeOrigem {nome_origem:?}; esperado nome de arquivo .pdf simples."
        ));
    }
    let origem = caminho_material(dir_host, sessao_id, nome_origem)?;
    let dir_curso = pasta_do_curso_pelo_id(dir_host, curso_id)
        .ok_or_else(|| "\u{E000}err.free.targetNotFound".to_string())?;
    let bytes = std::fs::read(&origem)
        .map_err(|e| format!("{comando}: ler {} falhou: {e}", origem.display()))?;
    if bytes.is_empty() || bytes.len() > MAX_MATERIAL_BYTES {
        return Err(format!(
            "{comando}: material {} tem {} bytes; esperado 1..={MAX_MATERIAL_BYTES}.",
            nome_origem,
            bytes.len()
        ));
    }
    if !bytes[..bytes.len().min(1024)].windows(5).any(|j| j == b"%PDF-") {
        return Err(format!(
            "{comando}: material {nome_origem:?} sem assinatura %PDF-; esperado um PDF."
        ));
    }
    let sha256 = crate::estudo::sha256_hex(&bytes)?;
    let dir = dir_materiais_do_curso(&dir_curso)?;
    let ponto = nome_origem.rfind('.').unwrap_or(nome_origem.len());
    let (stem, extensao) = nome_origem.split_at(ponto);
    for tentativa in 0..MAX_TENTATIVAS {
        let nome = if tentativa == 0 {
            format!("{stem}{extensao}")
        } else {
            format!("{stem}-{}{extensao}", tentativa + 1)
        };
        match publicar_pdf(&dir, &nome, &bytes, comando) {
            Ok(caminho) => {
                let relido = std::fs::read(&caminho)
                    .map_err(|e| format!("{comando}: reler {} falhou: {e}", caminho.display()))?;
                if crate::estudo::sha256_hex(&relido)? != sha256 {
                    let _ = std::fs::remove_file(&caminho);
                    return Err(format!(
                        "{comando}: cópia {nome} diverge da origem (sha256)."
                    ));
                }
                return Ok(MaterialCopiado {
                    name: nome.clone(),
                    path: caminho.to_string_lossy().into_owned(),
                    relativo: format!("Materiais da Mesa/{nome}"),
                    bytes: bytes.len(),
                    sha256,
                });
            }
            Err(erro) if erro.contains("já existe") => continue,
            Err(erro) => return Err(erro),
        }
    }
    Err(format!(
        "{comando}: sem nome livre para {nome_origem:?} em {} após {MAX_TENTATIVAS} tentativas.",
        dir.display()
    ))
}

/// Copia um material da sessão Livre para a matéria resolvida pelo `curso_id`
/// na config/descoberta do host; `dirCasca`/`dirCurso` do renderer não existem.
#[tauri::command]
pub fn casca_livre_material_copiar(
    estado: tauri::State<'_, crate::EstadoConfig>,
    webview: tauri::Webview,
    sessao_id: String,
    nome_origem: String,
    curso_id: String,
) -> Result<MaterialCopiado, String> {
    let comando = "casca_livre_material_copiar";
    crate::remetente::garantir_remetente(&webview, comando)?;
    let dir_host = crate::casca_dir_do_estado(&estado, comando)?;
    copiar_material_livre_em(Path::new(&dir_host), &sessao_id, &nome_origem, &curso_id)
}

#[cfg(test)]
mod testes {
    use super::*;

    fn dir_temporario(rotulo: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "summa-promocao-{rotulo}-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0)
        ));
        std::fs::create_dir_all(&dir).unwrap();
        crate::caminho::canonico(&dir).unwrap()
    }

    fn material(casca: &Path, sessao: &str, nome: &str, bytes: &[u8]) -> MaterialPlano {
        let caminho = caminho_material(casca, sessao, nome).unwrap();
        std::fs::create_dir_all(caminho.parent().unwrap()).unwrap();
        std::fs::write(&caminho, bytes).unwrap();
        MaterialPlano {
            name: nome.to_string(),
            path: caminho.to_string_lossy().into_owned(),
            bytes: bytes.len() as u64,
            sha256: crate::estudo::sha256_hex(bytes).unwrap(),
        }
    }

    fn escrever_config(casca: &Path, valor: serde_json::Value) {
        std::fs::write(casca.join("config.json"), valor.to_string()).unwrap();
    }

    fn concessoes_promocao(pai: &Path) -> crate::concessoes::EstadoConcessoes {
        let concessoes = crate::concessoes::EstadoConcessoes::novo();
        assert!(concessoes.conceder_pasta_fluxo("promocao", pai).is_some());
        concessoes
    }

    fn preparar(casca: &Path, pai: &Path, materiais: Vec<MaterialPlano>) -> PlanoPromocao {
        let concessoes = concessoes_promocao(pai);
        preparar_em(
            casca,
            &concessoes,
            "sessao-1",
            pai.to_str().unwrap(),
            "Calculo",
            materiais,
        )
        .unwrap()
    }

    fn caminho_plano(casca: &Path, token: &str) -> PathBuf {
        casca
            .join(PASTA_PROMOCOES)
            .join(PASTA_PLANOS)
            .join(format!("{token}.json"))
    }

    fn ler_plano_json(casca: &Path, token: &str) -> serde_json::Value {
        let texto = std::fs::read_to_string(caminho_plano(casca, token)).unwrap();
        serde_json::from_str(&texto).unwrap()
    }

    fn gravar_plano_json(casca: &Path, token: &str, valor: &serde_json::Value) {
        let caminho = caminho_plano(casca, token);
        std::fs::create_dir_all(caminho.parent().unwrap()).unwrap();
        std::fs::write(caminho, serde_json::to_string_pretty(valor).unwrap()).unwrap();
    }

    fn alterar_plano(casca: &Path, token: &str, alterar: impl FnOnce(&mut serde_json::Value)) {
        let mut valor = ler_plano_json(casca, token);
        alterar(&mut valor);
        gravar_plano_json(casca, token, &valor);
    }

    #[test]
    fn prepara_confere_commit_e_desfaz() {
        let casca = dir_temporario("ciclo");
        let pai = casca.join("pai");
        std::fs::create_dir_all(&pai).unwrap();
        let materiais = vec![
            material(&casca, "sessao-1", "Aula.pdf", b"%PDF-1.7 um"),
            material(&casca, "sessao-1", "Lista.pdf", b"%PDF-1.7 dois"),
        ];
        let plano = preparar(&casca, &pai, materiais);
        assert_eq!(plano.folder_name, "Calculo");
        assert_eq!(plano.status, "prepared");
        assert_eq!(plano.versao, 1);
        assert_eq!(plano.token.len(), 24, "token do host: 12 bytes em 24 hex");
        assert!(plano.token.chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase()));
        let caminho_do_plano = caminho_plano(&casca, &plano.token);
        assert!(caminho_do_plano.is_file(), "plano canônico gravado no host");
        let salvo: PlanoPromocao =
            serde_json::from_str(&std::fs::read_to_string(&caminho_do_plano).unwrap()).unwrap();
        assert_eq!(salvo.token, plano.token);
        assert_eq!(salvo.folder_path, plano.folder_path);
        assert_eq!(salvo.materiais.len(), 2);
        let lido = plano_em(&casca, &plano.token).unwrap();
        assert_eq!(lido.token, plano.token);
        assert_eq!(lido.folder_path, plano.folder_path);
        assert_eq!(lido.materiais[0].sha256, plano.materiais[0].sha256);
        assert!(Path::new(&plano.staging_path).is_dir());
        assert!(!Path::new(&plano.folder_path).exists());
        let cometido = commit_em(&casca, &plano.token).unwrap();
        assert_eq!(cometido.status, "promoted");
        assert!(cometido.staging_path.is_empty(), "recibo promoted limpa o stagingPath");
        assert!(Path::new(&cometido.folder_path).join("materials/Aula.pdf").is_file());
        assert!(!Path::new(&plano.staging_path).exists());
        let salvo_depois = ler_plano_json(&casca, &plano.token);
        assert_eq!(salvo_depois["status"], "promoted");
        assert_eq!(salvo_depois["stagingPath"], "");
        // Commit de novo (recuperação): pasta conferida, sem erro.
        let repetido = commit_em(&casca, &plano.token).unwrap();
        assert_eq!(repetido.status, "promoted");
        assert!(repetido.staging_path.is_empty());
        /* M10: a conferência recusa o mesmo que o desfazer e não apaga nada. */
        let estranho = pai.join("Calculo").join("nota.md");
        std::fs::write(&estranho, "do aluno").unwrap();
        let recusa = conferir_desfazer_em(&casca, &plano.token).unwrap_err();
        assert!(recusa.contains("conteúdo inesperado"), "{recusa}");
        std::fs::remove_file(&estranho).unwrap();
        conferir_desfazer_em(&casca, &plano.token).unwrap();
        assert!(pai.join("Calculo/materials/Aula.pdf").is_file(), "conferir não apaga");
        // Desfazer a promoção confirmada remove a pasta conferida e preserva o plano.
        desfazer_em(&casca, &plano.token).unwrap();
        assert!(!pai.join("Calculo").exists());
        assert!(caminho_plano(&casca, &plano.token).is_file(), "desfazer não apaga o plano");
        // Idempotente: segunda chamada com pasta/palco ausentes devolve Ok.
        assert_eq!(desfazer_em(&casca, &plano.token), Ok(true));
        assert!(caminho_plano(&casca, &plano.token).is_file());
        esquecer_em(&casca, &plano.token).unwrap();
        assert!(!caminho_plano(&casca, &plano.token).exists());
        assert!(desfazer_em(&casca, &plano.token).unwrap_err().contains("plano"));
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn prepara_recusa_hash_divergente_e_limpa_o_palco() {
        let casca = dir_temporario("hash");
        let pai = casca.join("pai");
        std::fs::create_dir_all(&pai).unwrap();
        let mut material = material(&casca, "sessao-1", "Aula.pdf", b"%PDF-1.7 um");
        material.sha256 = "0".repeat(64);
        let concessoes = concessoes_promocao(&pai);
        let erro = preparar_em(
            &casca,
            &concessoes,
            "sessao-1",
            pai.to_str().unwrap(),
            "Calculo",
            vec![material],
        )
        .unwrap_err();
        assert!(erro.contains("diverge"), "{erro}");
        assert!(pai.read_dir().unwrap().next().is_none(), "palco limpo após a recusa");
        assert!(
            !casca.join(PASTA_PROMOCOES).exists(),
            "recusa antes de gravar plano não cria a raiz de promoções"
        );
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn pasta_nova_usa_o_proximo_candidato_e_copia_numera() {
        let casca = dir_temporario("candidato");
        let pai = casca.join("pai");
        std::fs::create_dir_all(pai.join("Calculo")).unwrap();
        material(&casca, "sessao-1", "Aula.pdf", b"%PDF-1.7 um");
        let plano = preparar(
            &casca,
            &pai,
            vec![MaterialPlano {
                name: "Aula.pdf".to_string(),
                path: String::new(),
                bytes: 11,
                sha256: crate::estudo::sha256_hex(b"%PDF-1.7 um").unwrap(),
            }],
        );
        assert_eq!(plano.folder_name, "Calculo-2");
        let curso = casca.join("curso");
        std::fs::create_dir_all(&curso).unwrap();
        escrever_config(
            &casca,
            serde_json::json!({
                "courses": [{"id": "curso-teste", "name": "Curso teste", "path": curso.to_string_lossy()}]
            }),
        );
        let copia = copiar_material_livre_em(&casca, "sessao-1", "Aula.pdf", "curso-teste").unwrap();
        assert_eq!(copia.name, "Aula.pdf");
        assert_eq!(copia.relativo, "Materiais da Mesa/Aula.pdf");
        assert!(Path::new(&copia.path).starts_with(&curso), "{}", copia.path);
        let copia2 = copiar_material_livre_em(&casca, "sessao-1", "Aula.pdf", "curso-teste").unwrap();
        assert_eq!(copia2.name, "Aula-2.pdf");
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn copia_material_tenta_ate_o_teto_fiel_de_500() {
        // Fiel: `MAX_ATTEMPTS = 500` (free-workspace-record.cjs:26) no laço da
        // cópia (free-workspace-materials.cjs:108). O porte desistia na 200ª
        // tentativa (R2-14): com 250 nomes ocupados a cópia publica no 251º;
        // com os 500 ocupados, recusa no teto fiel.
        let casca = dir_temporario("copia500");
        let curso = casca.join("curso");
        let dir_materiais = curso.join("Materiais da Mesa");
        std::fs::create_dir_all(&dir_materiais).unwrap();
        material(&casca, "sessao-1", "Aula.pdf", b"%PDF-1.7 conteudo");
        escrever_config(
            &casca,
            serde_json::json!({
                "courses": [{"id": "curso", "name": "Curso", "path": curso.to_string_lossy()}]
            }),
        );
        let copiar = |casca: &Path| copiar_material_livre_em(casca, "sessao-1", "Aula.pdf", "curso");
        let ocupar = |de: usize, ate: usize| {
            for tentativa in de..ate {
                let nome = if tentativa == 0 {
                    "Aula.pdf".to_string()
                } else {
                    format!("Aula-{}.pdf", tentativa + 1)
                };
                std::fs::write(dir_materiais.join(nome), b"ocupado").unwrap();
            }
        };
        ocupar(0, 250);
        let copia = copiar(&casca).unwrap();
        assert_eq!(copia.name, "Aula-251.pdf");
        ocupar(250, 500);
        let erro = copiar(&casca).unwrap_err();
        assert!(erro.contains("após 500 tentativas"), "{erro}");
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn copia_para_curso_do_config_e_para_curso_descoberto_no_cofre() {
        let casca = dir_temporario("copia-cursos");
        let configurado = casca.join("cursos").join("Calc");
        std::fs::create_dir_all(&configurado).unwrap();
        let vault = casca.join("vault");
        let descoberto = vault.join("Courses").join("Geometria");
        std::fs::create_dir_all(&descoberto).unwrap();
        std::fs::write(descoberto.join("_state.md"), "x").unwrap();
        material(&casca, "sessao-1", "Aula.pdf", b"%PDF-1.7 um");
        escrever_config(
            &casca,
            serde_json::json!({
                "vaultPath": vault.to_string_lossy(),
                "courses": [{"id": "calc", "name": "Cálculo", "path": configurado.to_string_lossy()}]
            }),
        );
        let a = copiar_material_livre_em(&casca, "sessao-1", "Aula.pdf", "calc").unwrap();
        assert!(Path::new(&a.path).is_file());
        assert!(Path::new(&a.path).starts_with(&configurado));
        let b = copiar_material_livre_em(&casca, "sessao-1", "Aula.pdf", "Geometria").unwrap();
        assert!(Path::new(&b.path).is_file());
        assert!(Path::new(&b.path).starts_with(&descoberto));
        assert_eq!(
            std::fs::read(&b.path).unwrap(),
            std::fs::read(caminho_material(&casca, "sessao-1", "Aula.pdf").unwrap()).unwrap()
        );
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn copia_recusa_curso_desconhecido_oculto_mesa_free_e_vazio_sem_tocar_disco() {
        let casca = dir_temporario("copia-neg");
        let configurado = casca.join("cursos").join("Calc");
        std::fs::create_dir_all(&configurado).unwrap();
        let vault = casca.join("vault");
        let oculto = vault.join("Courses").join("Oculta");
        std::fs::create_dir_all(&oculto).unwrap();
        std::fs::write(oculto.join("_state.md"), "x").unwrap();
        let livre_cfg = casca.join("mesa-free-na-config");
        std::fs::create_dir_all(&livre_cfg).unwrap();
        material(&casca, "sessao-1", "Aula.pdf", b"%PDF-1.7 um");
        escrever_config(
            &casca,
            serde_json::json!({
                "vaultPath": vault.to_string_lossy(),
                "courses": [
                    {"id": "calc", "name": "Cálculo", "path": configurado.to_string_lossy()},
                    {"id": "mesa-free", "name": "Livre", "path": livre_cfg.to_string_lossy()}
                ],
                "hiddenCourses": [{"id": "Oculta", "path": ""}]
            }),
        );
        for id in ["", "   ", "mesa-free", "Oculta", "desconhecido", "../calc"] {
            let erro = copiar_material_livre_em(&casca, "sessao-1", "Aula.pdf", id).unwrap_err();
            assert!(erro.contains("err.free.targetNotFound"), "id {id:?}: {erro}");
        }
        assert!(!configurado.join("Materiais da Mesa").exists(), "curso válido não foi tocado");
        assert!(!livre_cfg.join("Materiais da Mesa").exists(), "mesa-free não pode criar pasta");
        assert!(!oculto.join("Materiais da Mesa").exists(), "oculta não pode criar pasta");
        std::fs::remove_file(casca.join("config.json")).unwrap();
        let erro = copiar_material_livre_em(&casca, "sessao-1", "Aula.pdf", "calc").unwrap_err();
        assert!(erro.contains("err.free.targetNotFound"), "sem config: {erro}");
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn copia_recusa_sessao_nome_origem_e_material_fora_do_molde_sem_tocar_disco() {
        let casca = dir_temporario("copia-molde");
        let curso = casca.join("curso");
        std::fs::create_dir_all(&curso).unwrap();
        material(&casca, "sessao-1", "Aula.pdf", b"%PDF-1.7 um");
        escrever_config(
            &casca,
            serde_json::json!({
                "courses": [{"id": "calc", "name": "Cálculo", "path": curso.to_string_lossy()}]
            }),
        );
        for sessao in ["../fora", "a/b", "..", ""] {
            let erro = copiar_material_livre_em(&casca, sessao, "Aula.pdf", "calc").unwrap_err();
            assert!(erro.contains("sessaoId"), "sessao {sessao:?}: {erro}");
        }
        for nome in ["../Aula.pdf", "pasta/Aula.pdf", "Aula.txt", ".pdf"] {
            let erro = copiar_material_livre_em(&casca, "sessao-1", nome, "calc").unwrap_err();
            assert!(erro.contains("nome"), "nome {nome:?}: {erro}");
        }
        let origem = caminho_material(&casca, "sessao-1", "Aula.pdf").unwrap();
        std::fs::write(&origem, b"nao e pdf").unwrap();
        let erro = copiar_material_livre_em(&casca, "sessao-1", "Aula.pdf", "calc").unwrap_err();
        assert!(erro.contains("%PDF-"), "{erro}");
        std::fs::write(&origem, b"").unwrap();
        let erro = copiar_material_livre_em(&casca, "sessao-1", "Aula.pdf", "calc").unwrap_err();
        assert!(erro.contains("1..="), "{erro}");
        assert!(!curso.join("Materiais da Mesa").exists(), "recusa não cria pasta no curso");
        std::fs::remove_dir_all(&casca).ok();
    }
    #[test]
    fn desfazer_preparada_remove_so_o_palco_e_preserva_a_pasta() {
        let casca = dir_temporario("desfazer-prep");
        let pai = casca.join("pai");
        std::fs::create_dir_all(&pai).unwrap();
        let plano = preparar(
            &casca,
            &pai,
            vec![material(&casca, "sessao-1", "Aula.pdf", b"%PDF-1.7 um")],
        );
        let pasta = Path::new(&plano.folder_path).to_path_buf();
        std::fs::create_dir_all(pasta.join("materials")).unwrap();
        std::fs::write(pasta.join("materials").join("Aula.pdf"), b"%PDF-1.7 um").unwrap();
        desfazer_em(&casca, &plano.token).unwrap();
        assert!(!Path::new(&plano.staging_path).exists(), "staging preparado sai");
        assert!(pasta.exists(), "rollback de prepared não apaga a pasta de destino");
        assert!(pasta.join("materials").join("Aula.pdf").is_file());
        assert!(caminho_plano(&casca, &plano.token).is_file(), "desfazer não apaga o plano");
        std::fs::remove_dir_all(&casca).ok();
    }

    #[cfg(unix)]
    #[test]
    fn desfazer_com_permissao_negada_recusa_em_vez_de_dar_por_ausente() {
        use std::os::unix::fs::PermissionsExt;
        let casca = dir_temporario("desfazer-permissao");
        let pai = casca.join("pai");
        std::fs::create_dir_all(&pai).unwrap();
        let plano = preparar(
            &casca,
            &pai,
            vec![material(&casca, "sessao-1", "Aula.pdf", b"%PDF-1.7 um")],
        );
        alterar_plano(&casca, &plano.token, |valor| {
            valor["status"] = serde_json::json!("committing");
        });
        std::fs::rename(&plano.staging_path, &plano.folder_path).unwrap();
        std::fs::set_permissions(&pai, std::fs::Permissions::from_mode(0o000)).unwrap();
        let desfeito = desfazer_em(&casca, &plano.token);
        std::fs::set_permissions(&pai, std::fs::Permissions::from_mode(0o755)).unwrap();
        assert!(desfeito.unwrap_err().contains("falhou"));
        assert!(Path::new(&plano.folder_path).join("materials").join("Aula.pdf").is_file());
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn desfazer_promovida_com_staging_vazio_remove_pasta_valida() {
        let casca = dir_temporario("desfazer-promovida");
        let pai = casca.join("pai");
        std::fs::create_dir_all(&pai).unwrap();
        let plano = preparar(
            &casca,
            &pai,
            vec![material(&casca, "sessao-1", "Aula.pdf", b"%PDF-1.7 um")],
        );
        let promovido = commit_em(&casca, &plano.token).unwrap();
        // Promovida: o plano host fica `promoted` com stagingPath vazio (como o
        // recibo da 1.5.3) e o palco (já consumido) ausente.
        assert_eq!(promovido.status, "promoted");
        assert!(promovido.staging_path.is_empty());
        let host = plano_em(&casca, &plano.token).unwrap();
        assert_eq!(host.status, "promoted");
        assert!(host.staging_path.is_empty());
        assert!(!Path::new(&plano.staging_path).exists());
        desfazer_em(&casca, &plano.token).unwrap();
        assert!(!Path::new(&plano.folder_path).exists());
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn desfazer_committing_preserva_pasta_com_conteudo_estranho() {
        let casca = dir_temporario("desfazer-estranho");
        let pai = casca.join("pai");
        std::fs::create_dir_all(&pai).unwrap();
        let plano = preparar(
            &casca,
            &pai,
            vec![material(&casca, "sessao-1", "Aula.pdf", b"%PDF-1.7 um")],
        );
        commit_em(&casca, &plano.token).unwrap();
        let pasta = Path::new(&plano.folder_path).to_path_buf();
        std::fs::write(pasta.join("nao-e-nosso.txt"), b"conteudo do aluno").unwrap();
        let palco = plano.staging_path.clone();
        alterar_plano(&casca, &plano.token, move |valor| {
            valor["status"] = serde_json::json!("committing");
            valor["stagingPath"] = serde_json::json!(palco);
        });
        let erro = desfazer_em(&casca, &plano.token).unwrap_err();
        assert_eq!(erro, "a pasta de destino tem conteúdo inesperado; nada foi apagado");
        assert!(pasta.exists());
        assert!(pasta.join("nao-e-nosso.txt").is_file());
        assert!(pasta.join("materials").join("Aula.pdf").is_file());
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn commit_recusa_palco_e_pasta_coexistentes_com_mensagem_fiel() {
        let casca = dir_temporario("commit-coexistem");
        let pai = casca.join("pai");
        std::fs::create_dir_all(&pai).unwrap();
        let plano = preparar(
            &casca,
            &pai,
            vec![material(&casca, "sessao-1", "Aula.pdf", b"%PDF-1.7 um")],
        );
        std::fs::create_dir_all(&plano.folder_path).unwrap();
        let erro = commit_em(&casca, &plano.token).unwrap_err();
        assert_eq!(erro, "staging e pasta de destino existem ao mesmo tempo; resolva antes de confirmar");
        assert_eq!(
            ler_plano_json(&casca, &plano.token)["status"],
            "prepared",
            "colisão não pode mudar o status do plano host"
        );
        assert!(Path::new(&plano.staging_path).is_dir());
        assert!(Path::new(&plano.folder_path).is_dir());
        assert_eq!(desfazer_em(&casca, &plano.token), Ok(true));
        assert!(!Path::new(&plano.staging_path).exists(), "rollback prepared remove o staging");
        assert!(Path::new(&plano.folder_path).is_dir(), "rollback prepared preserva a pasta existente");
        assert_eq!(ler_plano_json(&casca, &plano.token)["status"], "prepared");
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn commit_move_palco_com_conteudo_estranho_e_recusa_pela_pasta() {
        let casca = dir_temporario("commit-estranho");
        let pai = casca.join("pai");
        std::fs::create_dir_all(&pai).unwrap();
        let plano = preparar(
            &casca,
            &pai,
            vec![material(&casca, "sessao-1", "Aula.pdf", b"%PDF-1.7 um")],
        );
        std::fs::write(Path::new(&plano.staging_path).join("extra.txt"), b"estranho").unwrap();
        let erro = commit_em(&casca, &plano.token).unwrap_err();
        assert_eq!(erro, "a pasta de destino tem conteúdo inesperado; nada foi apagado");
        assert!(!Path::new(&plano.staging_path).exists(), "o palco foi renomeado antes de conferir");
        assert!(Path::new(&plano.folder_path).join("extra.txt").is_file(), "nada é apagado");
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn preparar_recusa_parent_relativo_inexistente_nao_autorizado_e_nao_pasta_sem_tocar_disco() {
        let casca = dir_temporario("parent-recusa");
        let pai = casca.join("pai");
        let outro = casca.join("outro");
        std::fs::create_dir_all(&pai).unwrap();
        std::fs::create_dir_all(&outro).unwrap();
        let materiais = vec![material(&casca, "sessao-1", "Aula.pdf", b"%PDF-1.7 um")];

        // Pasta existente, mas fora do diálogo do fluxo "promocao".
        let sem_pai = crate::concessoes::EstadoConcessoes::novo();
        let erro = preparar_em(
            &casca,
            &sem_pai,
            "sessao-1",
            pai.to_str().unwrap(),
            "Calculo",
            materiais.clone(),
        )
        .unwrap_err();
        assert!(
            erro.contains("parentDir") && erro.contains("promocao"),
            "não autorizada: {erro}"
        );

        let concessoes = concessoes_promocao(&pai);
        for parent in ["pai", "", "/", "tauri://localhost/x"] {
            if parent == "/" {
                continue;
            }
            let erro = preparar_em(
                &casca,
                &concessoes,
                "sessao-1",
                parent,
                "Calculo",
                materiais.clone(),
            )
            .unwrap_err();
            assert!(
                erro.contains("parentDir") && erro.contains("absoluto"),
                "parent {parent:?}: {erro}"
            );
        }
        let inexistente = pai.join("nao-existe");
        let erro = preparar_em(
            &casca,
            &concessoes,
            "sessao-1",
            inexistente.to_str().unwrap(),
            "Calculo",
            materiais.clone(),
        )
        .unwrap_err();
        assert!(erro.contains("parentDir"), "inexistente: {erro}");

        // Pasta entregue que é arquivo, não diretório.
        let arquivo = pai.join("arquivo.txt");
        std::fs::write(&arquivo, b"x").unwrap();
        assert!(concessoes.conceder_pasta_fluxo("promocao", &arquivo).is_some());
        let erro = preparar_em(
            &casca,
            &concessoes,
            "sessao-1",
            arquivo.to_str().unwrap(),
            "Calculo",
            materiais.clone(),
        )
        .unwrap_err();
        assert!(erro.contains("parentDir") || erro.contains("pasta"), "{erro}");
        std::fs::remove_file(&arquivo).unwrap();

        let erro = preparar_em(
            &casca,
            &concessoes,
            "../fora",
            pai.to_str().unwrap(),
            "Calculo",
            materiais,
        )
        .unwrap_err();
        assert!(erro.contains("sessaoId"), "{erro}");

        assert!(pai.read_dir().unwrap().next().is_none(), "nenhum palco criado");
        assert!(outro.read_dir().unwrap().next().is_none(), "fora não foi tocado");
        assert!(
            !casca.join(PASTA_PROMOCOES).exists(),
            "recusas antes do prepare não gravam plano host"
        );
        assert_eq!(
            std::fs::read(caminho_material(&casca, "sessao-1", "Aula.pdf").unwrap()).unwrap(),
            b"%PDF-1.7 um"
        );
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn preparar_ignora_caminho_livre_do_material_e_recusa_material_fora_do_molde() {
        let casca = dir_temporario("material-host");
        let pai = casca.join("pai");
        std::fs::create_dir_all(&pai).unwrap();
        let concessoes = concessoes_promocao(&pai);
        let host_material = material(&casca, "sessao-1", "Aula.pdf", b"%PDF-1.7 um");
        let sha = host_material.sha256.clone();

        let mut casos: Vec<(MaterialPlano, &str)> = Vec::new();
        casos.push((
            MaterialPlano {
                name: "Aula.pdf".into(),
                path: String::new(),
                bytes: 12,
                sha256: sha.clone(),
            },
            "bytes",
        ));
        casos.push((
            MaterialPlano {
                name: "Aula.pdf".into(),
                path: String::new(),
                bytes: 11,
                sha256: "0".repeat(64),
            },
            "diverge",
        ));
        casos.push((
            MaterialPlano {
                name: "../Aula.pdf".into(),
                path: String::new(),
                bytes: 11,
                sha256: sha.clone(),
            },
            "nome",
        ));
        casos.push((
            MaterialPlano {
                name: "Aula.txt".into(),
                path: String::new(),
                bytes: 11,
                sha256: sha.clone(),
            },
            "nome",
        ));
        casos.push((
            MaterialPlano {
                name: "Aula\0.pdf".into(),
                path: String::new(),
                bytes: 11,
                sha256: sha.clone(),
            },
            "nome",
        ));
        casos.push((
            MaterialPlano {
                name: "Sumiu.pdf".into(),
                path: host_material.path.clone(),
                bytes: 11,
                sha256: sha.clone(),
            },
            "não lê",
        ));
        for (material_ruim, esperado) in casos {
            let erro = preparar_em(
                &casca,
                &concessoes,
                "sessao-1",
                pai.to_str().unwrap(),
                "Calculo",
                vec![material_ruim],
            )
            .unwrap_err();
            assert!(erro.contains(esperado), "esperado {esperado:?}: {erro}");
            assert!(pai.read_dir().unwrap().next().is_none(), "palco limpo: {esperado}");
            assert!(!casca.join(PASTA_PROMOCOES).exists(), "sem plano host: {esperado}");
        }
        let erro = preparar_em(
            &casca,
            &concessoes,
            "sessao-1",
            pai.to_str().unwrap(),
            "Calculo",
            Vec::new(),
        )
        .unwrap_err();
        assert!(erro.contains("materiais"), "{erro}");

        // Caminho livre do renderer é ignorado: o host lê o arquivo gerenciado.
        let forjado = MaterialPlano {
            name: "Aula.pdf".into(),
            path: "/fora/segredo-nao-usar.pdf".into(),
            bytes: 11,
            sha256: sha.clone(),
        };
        let plano = preparar_em(
            &casca,
            &concessoes,
            "sessao-1",
            pai.to_str().unwrap(),
            "Calculo",
            vec![forjado],
        )
        .unwrap();
        let esperado = crate::caminho::canonico(
            caminho_material(&casca, "sessao-1", "Aula.pdf").unwrap(),
        )
        .unwrap();
        assert_eq!(plano.materiais[0].name, "Aula.pdf");
        let esperado_txt = esperado.to_string_lossy().into_owned();
        assert_eq!(plano.materiais[0].path, esperado_txt);
        assert!(!plano.materiais[0].path.contains("/fora/"));
        assert_eq!(
            std::fs::read(caminho_material(&casca, "sessao-1", "Aula.pdf").unwrap()).unwrap(),
            b"%PDF-1.7 um"
        );
        let plano_salvo = ler_plano_json(&casca, &plano.token);
        assert_eq!(plano_salvo["materials"][0]["path"], esperado_txt.as_str());
        std::fs::remove_dir_all(&casca).ok();
    }

    #[cfg(unix)]
    #[test]
    fn preparar_recusa_material_symlink_para_fora() {
        use std::os::unix::fs::symlink;
        let casca = dir_temporario("material-link");
        let pai = casca.join("pai");
        let fora = casca.join("fora");
        std::fs::create_dir_all(&pai).unwrap();
        std::fs::create_dir_all(&fora).unwrap();
        let alvo = fora.join("Aula.pdf");
        std::fs::write(&alvo, b"%PDF-1.7 um").unwrap();
        let materiais = casca.join("free").join("sessao-1").join("materials");
        std::fs::create_dir_all(&materiais).unwrap();
        symlink(&alvo, materiais.join("Aula.pdf")).unwrap();
        let concessoes = concessoes_promocao(&pai);
        let material = MaterialPlano {
            name: "Aula.pdf".into(),
            path: alvo.to_string_lossy().into_owned(),
            bytes: 11,
            sha256: crate::estudo::sha256_hex(b"%PDF-1.7 um").unwrap(),
        };
        let erro = preparar_em(
            &casca,
            &concessoes,
            "sessao-1",
            pai.to_str().unwrap(),
            "Calculo",
            vec![material],
        )
        .unwrap_err();
        assert!(erro.contains("esperado arquivo dentro"), "{erro}");
        assert!(pai.read_dir().unwrap().next().is_none());
        assert!(!casca.join(PASTA_PROMOCOES).exists());
        std::fs::remove_dir_all(&casca).ok();
    }

    fn plano_valido_json(casca: &Path, pai: &Path, token: &str) -> serde_json::Value {
        let material_caminho = caminho_material(casca, "sessao-1", "Aula.pdf").unwrap();
        serde_json::json!({
            "versao": 1,
            "status": "prepared",
            "token": token,
            "parentDir": pai.to_string_lossy(),
            "folderName": "Calculo",
            "folderPath": pai.join("Calculo").to_string_lossy(),
            "stagingPath": pai.join(format!("{PREFIXO_PALCO}{token}")).to_string_lossy(),
            "materials": [{
                "name": "Aula.pdf",
                "path": material_caminho.to_string_lossy(),
                "bytes": 11,
                "sha256": crate::estudo::sha256_hex(b"%PDF-1.7 um").unwrap(),
            }],
            "at": "", "courseId": "", "courseName": "",
        })
    }

    #[test]
    fn plano_por_token_aceita_valido_e_recusa_token_invalido_desconhecido_sem_tocar_disco() {
        let casca = dir_temporario("plano-token");
        let pai = casca.join("pai");
        std::fs::create_dir_all(&pai).unwrap();
        let _ = material(&casca, "sessao-1", "Aula.pdf", b"%PDF-1.7 um");
        let token = "0123456789abcdef01234567";
        let valor = plano_valido_json(&casca, &pai, token);
        gravar_plano_json(&casca, token, &valor);
        let lido = plano_em(&casca, token).unwrap();
        assert_eq!(lido.token, token);
        assert_eq!(lido.materiais.len(), 1);

        let retrato_antes: Vec<(PathBuf, Vec<u8>)> = std::fs::read_dir(casca.join(PASTA_PROMOCOES).join(PASTA_PLANOS))
            .unwrap()
            .map(|e| e.unwrap().path())
            .map(|p| (p.clone(), std::fs::read(p).unwrap()))
            .collect();
        for invalido in ["", "abc", "../fora", "zzzzzzzzzzzzzzzz", "0123456789abcdef0123456\0"] {
            let erro = plano_em(&casca, invalido).unwrap_err();
            assert!(erro.contains("token"), "token {invalido:?}: {erro}");
        }
        for desconhecido in ["aaaaaaaaaaaaaaaaaaaaaaaa", "ffffffffffffffffffffffffffffffff"] {
            let erro = plano_em(&casca, desconhecido).unwrap_err();
            assert!(erro.contains("plano") && erro.contains("não encontrado"), "{erro}");
        }
        let retrato_depois: Vec<(PathBuf, Vec<u8>)> = std::fs::read_dir(casca.join(PASTA_PROMOCOES).join(PASTA_PLANOS))
            .unwrap()
            .map(|e| e.unwrap().path())
            .map(|p| (p.clone(), std::fs::read(p).unwrap()))
            .collect();
        assert_eq!(retrato_antes, retrato_depois, "leituras recusadas não tocam disco");
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn plano_host_adulterado_recusa_versao_status_token_campos_contencao_e_materiais() {
        let casca = dir_temporario("plano-adulterado");
        let pai = casca.join("pai");
        let fora = casca.join("fora");
        std::fs::create_dir_all(&pai).unwrap();
        std::fs::create_dir_all(&fora).unwrap();
        let _ = material(&casca, "sessao-1", "Aula.pdf", b"%PDF-1.7 um");
        let token = "0123456789abcdef01234567";
        let base = plano_valido_json(&casca, &pai, token);
        let caminho_arquivo = casca.join(PASTA_PROMOCOES).join(PASTA_PLANOS).join(format!("{token}.json"));

        let casos: Vec<(&str, Box<dyn Fn(&mut serde_json::Value)>, &str)> = vec![
            ("versao", Box::new(|v| v["versao"] = serde_json::json!(2)), "versao"),
            ("status", Box::new(|v| v["status"] = serde_json::json!("voando")), "status"),
            ("token", Box::new(|v| v["token"] = serde_json::json!("aaaaaaaaaaaaaaaaaaaaaaaa")), "token"),
            ("folderName", Box::new(|v| v["folderName"] = serde_json::json!("../fora")), "folderName"),
            ("parentDir relativo", Box::new(|v| v["parentDir"] = serde_json::json!("pai")), "parentDir"),
            ("parentDir travessia", Box::new(|v| v["parentDir"] = serde_json::json!("/tmp/a/../b")), "parentDir"),
            ("folderPath fora", Box::new(|v| {
                let pai_txt = v["parentDir"].as_str().unwrap().to_string();
                v["folderPath"] = serde_json::json!(format!("{pai_txt}/../fora/Calculo"));
            }), "caminho escapa da pasta autorizada"),
            ("folderPath nome divergente", Box::new(|v| {
                let pai_txt = v["parentDir"].as_str().unwrap().to_string();
                v["folderPath"] = serde_json::json!(format!("{pai_txt}/Outro"));
            }), "caminho escapa da pasta autorizada"),
            ("stagingPath fora", Box::new(|v| {
                let pai_txt = v["parentDir"].as_str().unwrap().to_string();
                let token_txt = v["token"].as_str().unwrap().to_string();
                v["stagingPath"] = serde_json::json!(format!("{pai_txt}/outra/.mesa-free-staging-{token_txt}"));
            }), "staging fora da pasta autorizada"),
            ("stagingPath nome errado", Box::new(|v| {
                let pai_txt = v["parentDir"].as_str().unwrap().to_string();
                v["stagingPath"] = serde_json::json!(format!("{pai_txt}/.mesa-free-staging-outro"));
            }), "staging fora da pasta autorizada"),
            ("material nome", Box::new(|v| v["materials"][0]["name"] = serde_json::json!("../Aula.pdf")), "material"),
            ("material bytes", Box::new(|v| v["materials"][0]["bytes"] = serde_json::json!(0)), "material"),
            ("material sha", Box::new(|v| v["materials"][0]["sha256"] = serde_json::json!("xyz")), "material"),
            ("material NUL embutido", Box::new(|v| v["materials"][0]["name"] = serde_json::json!("Aula\0.pdf")), "material"),
            ("material NUL final", Box::new(|v| v["materials"][0]["name"] = serde_json::json!("Aula.pdf\0")), "material"),
            ("material controle", Box::new(|v| v["materials"][0]["name"] = serde_json::json!("Aula\t.pdf")), "material"),
            ("stagingPath vazio em prepared", Box::new(|v| v["stagingPath"] = serde_json::json!("")), "staging fora da pasta autorizada"),
            ("stagingPath vazio em committing", Box::new(|v| {
                v["status"] = serde_json::json!("committing");
                v["stagingPath"] = serde_json::json!("");
            }), "staging fora da pasta autorizada"),
        ];
        for (rotulo, alterar, esperado) in casos {
            let mut valor = base.clone();
            alterar(&mut valor);
            std::fs::create_dir_all(caminho_arquivo.parent().unwrap()).unwrap();
            let texto = serde_json::to_string_pretty(&valor).unwrap();
            std::fs::write(&caminho_arquivo, texto.as_bytes()).unwrap();
            let erro = plano_em(&casca, token).unwrap_err();
            assert!(erro.contains(esperado), "{rotulo}: esperado {esperado:?}, veio {erro}");
            for (comando, resultado) in [
                ("commit", commit_em(&casca, token).map(|_| ())),
                ("desfazer", desfazer_em(&casca, token).map(|_| ())),
                ("conferir", crate::promocao_alvos::conferir_em(&casca, token)),
                ("devolver", crate::promocao_alvos::devolver_em(&casca, token)),
            ] {
                assert!(resultado.is_err(), "{rotulo}: {comando} deveria recusar plano adulterado");
            }
            assert_eq!(
                std::fs::read_to_string(&caminho_arquivo).unwrap(),
                texto,
                "{rotulo}: plano adulterado fica intacto, nada foi movido"
            );
            assert!(pai.read_dir().unwrap().next().is_none(), "{rotulo}: nada criado no pai");
            assert!(fora.read_dir().unwrap().next().is_none(), "{rotulo}: nada criado fora");
        }

        // Promovida com stagingPath vazio é o recibo fiel (1.5.3/shim): aceita.
        let mut promovida = base.clone();
        promovida["status"] = serde_json::json!("promoted");
        promovida["stagingPath"] = serde_json::json!("");
        let texto_promovida = serde_json::to_string_pretty(&promovida).unwrap();
        std::fs::write(&caminho_arquivo, texto_promovida.as_bytes()).unwrap();
        let lido = plano_em(&casca, token).unwrap();
        assert_eq!(lido.status, "promoted");
        assert!(lido.staging_path.is_empty());

        std::fs::write(&caminho_arquivo, b"{quebrado").unwrap();
        assert!(plano_em(&casca, token).unwrap_err().contains("inválido"));
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn preparar_recusa_token_extra_do_renderer_por_ser_so_do_host() {
        // O token não é parâmetro de `preparar`: sempre nasce no Rust.
        let fonte = include_str!("promocao.rs");
        let inicio = fonte.find("pub fn casca_livre_promover_preparar(").unwrap();
        let fim = fonte[inicio..].find(')').map(|i| inicio + i).unwrap();
        let assinatura = &fonte[inicio..fim];
        assert!(!assinatura.contains("token"), "{assinatura}");
        assert!(!assinatura.contains("dir_casca"), "{assinatura}");
        assert!(assinatura.contains("sessao_id: String"));
        assert!(assinatura.contains("parent_dir: String"));
        assert!(assinatura.contains("materiais: Vec<MaterialPlano>"));
    }

    #[cfg(unix)]
    #[test]
    fn plano_host_recusa_symlink_teto_nao_arquivo_e_esquecer_so_apaga_o_plano_do_token() {
        use std::os::unix::fs::symlink;
        let casca = dir_temporario("plano-link");
        let pai = casca.join("pai");
        let fora = casca.join("fora");
        std::fs::create_dir_all(&pai).unwrap();
        std::fs::create_dir_all(&fora).unwrap();
        let _ = material(&casca, "sessao-1", "Aula.pdf", b"%PDF-1.7 um");
        let token_a = "111111111111111111111111";
        let token_b = "222222222222222222222222";
        let token_link = "333333333333333333333333";
        let token_grande = "444444444444444444444444";
        let valor_a = plano_valido_json(&casca, &pai, token_a);
        let valor_b = plano_valido_json(&casca, &pai, token_b);
        gravar_plano_json(&casca, token_a, &valor_a);
        gravar_plano_json(&casca, token_b, &valor_b);
        let planos = casca.join(PASTA_PROMOCOES).join(PASTA_PLANOS);

        let alvo_fora = fora.join("plano-fora.json");
        std::fs::write(&alvo_fora, serde_json::to_vec(&valor_a).unwrap()).unwrap();
        symlink(&alvo_fora, planos.join(format!("{token_link}.json"))).unwrap();
        let erro = plano_em(&casca, token_link).unwrap_err();
        assert!(erro.contains("comum") && erro.contains("link"), "{erro}");
        for (comando, resultado) in [
            ("commit", commit_em(&casca, token_link).map(|_| ())),
            ("desfazer", desfazer_em(&casca, token_link).map(|_| ())),
            ("conferir", crate::promocao_alvos::conferir_em(&casca, token_link)),
            ("devolver", crate::promocao_alvos::devolver_em(&casca, token_link)),
        ] {
            assert!(resultado.is_err(), "{comando} não deve seguir symlink de plano");
        }
        let erro = esquecer_em(&casca, token_link).unwrap_err();
        assert!(erro.contains("não é arquivo comum"), "{erro}");
        assert!(alvo_fora.is_file(), "esquecer não apaga o alvo do link");
        assert_eq!(std::fs::read(&alvo_fora).unwrap(), serde_json::to_vec(&valor_a).unwrap());

        // Plano acima do teto: recusado sem ler o corpo.
        let grande = planos.join(format!("{token_grande}.json"));
        let arquivo = std::fs::OpenOptions::new().create(true).write(true).open(&grande).unwrap();
        arquivo.set_len((MAX_PLANO_BYTES as u64) + 1).unwrap();
        drop(arquivo);
        let erro = plano_em(&casca, token_grande).unwrap_err();
        assert!(erro.contains("bytes"), "{erro}");

        // Plano que é pasta: recusado.
        let token_dir = "555555555555555555555555";
        std::fs::create_dir_all(planos.join(format!("{token_dir}.json"))).unwrap();
        assert!(plano_em(&casca, token_dir).unwrap_err().contains("comum"));

        // Esquecer remove só o plano do token; ausente é idempotente.
        esquecer_em(&casca, token_a).unwrap();
        assert!(!planos.join(format!("{token_a}.json")).exists());
        assert!(planos.join(format!("{token_b}.json")).is_file());
        assert_eq!(esquecer_em(&casca, token_a), Ok(()));
        assert_eq!(plano_em(&casca, token_a).unwrap_err().contains("não encontrado"), true);
        assert!(esquecer_em(&casca, "../fora").unwrap_err().contains("token"));
        assert!(planos.join(format!("{token_b}.json")).is_file());
        std::fs::remove_dir_all(&casca).ok();
    }

    #[cfg(unix)]
    #[test]
    fn raiz_free_promotions_symlink_recusa_preparar_e_nao_grava_fora() {
        use std::os::unix::fs::symlink;
        let casca = dir_temporario("raiz-link");
        let pai = casca.join("pai");
        let fora = casca.join("fora");
        std::fs::create_dir_all(&pai).unwrap();
        std::fs::create_dir_all(&fora).unwrap();
        symlink(&fora, casca.join(PASTA_PROMOCOES)).unwrap();
        let _ = material(&casca, "sessao-1", "Aula.pdf", b"%PDF-1.7 um");
        let concessoes = concessoes_promocao(&pai);
        let erro = preparar_em(
            &casca,
            &concessoes,
            "sessao-1",
            pai.to_str().unwrap(),
            "Calculo",
            vec![material(&casca, "sessao-1", "Aula.pdf", b"%PDF-1.7 um")],
        )
        .unwrap_err();
        assert!(erro.contains("não é pasta comum"), "{erro}");
        assert!(pai.read_dir().unwrap().next().is_none(), "palco removido na recusa");
        assert!(fora.read_dir().unwrap().next().is_none(), "nada escrito no alvo do link");

        // Esquecer e ler plano também recusam a raiz symlink sem tocar o alvo.
        let token = "0123456789abcdef01234567";
        let fora_planos = fora.join(PASTA_PLANOS);
        std::fs::create_dir_all(&fora_planos).unwrap();
        let alvo_plano = fora_planos.join(format!("{token}.json"));
        std::fs::write(&alvo_plano, serde_json::to_vec(&plano_valido_json(&casca, &pai, token)).unwrap()).unwrap();
        assert!(esquecer_em(&casca, token).unwrap_err().contains("não é pasta comum"));
        assert!(alvo_plano.is_file(), "esquecer não apaga o plano no alvo do symlink");
        assert!(plano_em(&casca, token).unwrap_err().contains("não é pasta comum"));
        std::fs::remove_dir_all(&casca).ok();
    }

    fn retrato_pasta(dir: &Path) -> Vec<(String, String)> {
        let mut nomes: Vec<String> = std::fs::read_dir(dir)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        nomes.sort();
        let mut saida = Vec::new();
        for nome in nomes {
            let caminho = dir.join(&nome);
            let meta = std::fs::symlink_metadata(&caminho).unwrap();
            let descricao = if meta.file_type().is_symlink() {
                format!("link:{:?}", std::fs::read_link(&caminho).unwrap())
            } else if meta.is_dir() {
                "dir".to_string()
            } else if meta.len() <= 1_000_000 {
                format!("file:{:?}", std::fs::read(&caminho).unwrap())
            } else {
                format!("file:len={}", meta.len())
            };
            saida.push((nome, descricao));
        }
        saida
    }

    #[test]
    fn listar_planos_devolve_validos_com_status_e_alvos_e_marca_invalidos_sem_tocar_disco() {
        let casca = dir_temporario("listar-planos");
        let pais: Vec<PathBuf> = (0..6).map(|i| casca.join(format!("pai-{i}"))).collect();
        for pai in &pais {
            std::fs::create_dir_all(pai).unwrap();
        }
        let _ = material(&casca, "sessao-1", "Aula.pdf", b"%PDF-1.7 um");
        let token_preparado = "111111111111111111111111";
        let token_promovido = "222222222222222222222222";
        let token_invalido = "333333333333333333333333";
        let token_adulterado = "444444444444444444444444";
        let token_grande = "555555555555555555555555";
        let token_pasta = "666666666666666666666666";

        let valor_preparado = plano_valido_json(&casca, &pais[0], token_preparado);
        gravar_plano_json(&casca, token_preparado, &valor_preparado);
        let palco_preparado = pais[0].join(format!("{PREFIXO_PALCO}{token_preparado}"));
        std::fs::create_dir_all(&palco_preparado).unwrap();
        std::fs::write(palco_preparado.join("marca.txt"), b"palco").unwrap();

        let mut valor_promovido = plano_valido_json(&casca, &pais[1], token_promovido);
        valor_promovido["status"] = serde_json::json!("promoted");
        gravar_plano_json(&casca, token_promovido, &valor_promovido);
        std::fs::create_dir_all(pais[1].join("Calculo").join("materials")).unwrap();

        let caminho_invalido = caminho_plano(&casca, token_invalido);
        std::fs::write(&caminho_invalido, b"{quebrado").unwrap();

        let mut valor_adulterado = plano_valido_json(&casca, &pais[3], token_adulterado);
        valor_adulterado["status"] = serde_json::json!("voando");
        gravar_plano_json(&casca, token_adulterado, &valor_adulterado);

        let caminho_grande = caminho_plano(&casca, token_grande);
        let arquivo_grande = std::fs::OpenOptions::new()
            .create(true)
            .write(true)
            .open(&caminho_grande)
            .unwrap();
        arquivo_grande.set_len((MAX_PLANO_BYTES as u64) + 1).unwrap();
        drop(arquivo_grande);

        let caminho_pasta = caminho_plano(&casca, token_pasta);
        std::fs::create_dir_all(&caminho_pasta).unwrap();

        let planos = casca.join(PASTA_PROMOCOES).join(PASTA_PLANOS);
        for nome in [
            "fora.json",
            "AAAAAAAAAAAAAAAAAAAAAAAA.json",
            "abc.json",
            "111111111111111111111111.json.tmp",
            "nota.txt",
            "zzzzzzzzzzzzzzzzzzzzzzzz.json",
        ] {
            std::fs::write(planos.join(nome), b"{}").unwrap();
        }
        std::fs::create_dir_all(planos.join("subpasta")).unwrap();

        let antes = retrato_pasta(&planos);
        let lista = listar_planos_em(&casca).unwrap();
        let depois = retrato_pasta(&planos);
        assert_eq!(antes, depois, "listar não escreve nem apaga nada");
        let itens = lista.as_array().unwrap();
        assert_eq!(itens.len(), 6, "nomes fora do molde são ignorados: {lista}");
        let tokens: Vec<&str> = itens
            .iter()
            .map(|item| item["token"].as_str().unwrap())
            .collect();
        assert_eq!(
            tokens,
            vec![
                token_preparado,
                token_promovido,
                token_invalido,
                token_adulterado,
                token_grande,
                token_pasta,
            ],
            "tokens válidos em ordem"
        );
        let preparado = &itens[0];
        let mut chaves: Vec<&str> = preparado
            .as_object()
            .unwrap()
            .keys()
            .map(String::as_str)
            .collect();
        chaves.sort();
        assert_eq!(chaves, vec!["palco", "pasta", "status", "token"]);
        assert_eq!(preparado["status"], "prepared");
        assert_eq!(preparado["palco"], true);
        assert_eq!(preparado["pasta"], false);
        let promovido = &itens[1];
        assert_eq!(promovido["status"], "promoted");
        assert_eq!(promovido["palco"], false);
        assert_eq!(promovido["pasta"], true);
        for item in &itens[2..] {
            assert_eq!(item["invalido"], true, "{item}");
            assert!(item.get("status").is_none(), "{item}");
            assert!(item.get("palco").is_none() && item.get("pasta").is_none(), "{item}");
        }
        let texto = lista.to_string();
        for proibido in ["parentDir", "folderPath", "stagingPath", "materiais"] {
            assert!(!texto.contains(proibido), "listagem não expõe {proibido}: {texto}");
        }
        let pai0_txt = pais[0].to_string_lossy().into_owned();
        assert!(!texto.contains(pai0_txt.as_str()), "{texto}");
        assert_eq!(std::fs::read(&caminho_invalido).unwrap(), b"{quebrado");
        assert!(caminho_pasta.is_dir());
        assert_eq!(
            std::fs::symlink_metadata(&caminho_grande).unwrap().len(),
            (MAX_PLANO_BYTES as u64) + 1
        );
        assert!(palco_preparado.is_dir());
        assert!(pais[1].join("Calculo").is_dir());
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn listar_planos_sem_raiz_ou_sem_planos_devolve_vazio_e_ignora_nomes_fora_do_molde() {
        let casca = tempfile::tempdir().unwrap();
        let host = casca.path();
        assert_eq!(listar_planos_em(host).unwrap(), serde_json::json!([]));
        let planos = host.join(PASTA_PROMOCOES).join(PASTA_PLANOS);
        std::fs::create_dir_all(&planos).unwrap();
        for nome in ["fora.json", "ABCDEF0123456789abcdef0123.json", "curto.json", "semjson"] {
            std::fs::write(planos.join(nome), b"{}").unwrap();
        }
        let antes = retrato_pasta(&planos);
        assert_eq!(listar_planos_em(host).unwrap(), serde_json::json!([]));
        assert_eq!(antes, retrato_pasta(&planos));

        let raiz_arquivo = tempfile::tempdir().unwrap();
        std::fs::write(raiz_arquivo.path().join(PASTA_PROMOCOES), b"nao e pasta").unwrap();
        assert!(listar_planos_em(raiz_arquivo.path()).unwrap_err().contains("não é pasta comum"));

        let planos_arquivo = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(planos_arquivo.path().join(PASTA_PROMOCOES)).unwrap();
        std::fs::write(
            planos_arquivo.path().join(PASTA_PROMOCOES).join(PASTA_PLANOS),
            b"nao e pasta",
        )
        .unwrap();
        assert!(listar_planos_em(planos_arquivo.path()).unwrap_err().contains("não é pasta comum"));

        assert!(listar_planos_em(Path::new("relativo")).unwrap_err().contains("caminho da casca"));
        assert!(listar_planos_em(Path::new("")).unwrap_err().contains("caminho da casca"));
    }

    #[test]
    fn listar_planos_respeita_teto_de_planos_fail_closed() {
        let casca = tempfile::tempdir().unwrap();
        let host = casca.path();
        let planos = host.join(PASTA_PROMOCOES).join(PASTA_PLANOS);
        std::fs::create_dir_all(&planos).unwrap();
        for indice in 0..(MAX_PLANOS_VARREDURA + 1) {
            let token = format!("{indice:024x}");
            std::fs::write(planos.join(format!("{token}.json")), b"{}").unwrap();
        }
        let erro = listar_planos_em(host).unwrap_err();
        assert!(erro.contains("planos") && erro.contains("varredura limitada"), "{erro}");
    }

    #[cfg(unix)]
    #[test]
    fn listar_planos_marca_symlink_e_leitura_negada_como_invalidos_sem_seguir_nem_apagar() {
        use std::os::unix::fs::{symlink, PermissionsExt};
        let casca = dir_temporario("listar-links");
        let pai_ok = casca.join("pai-ok");
        let pai_negado = casca.join("pai-negado");
        let fora = casca.join("fora");
        std::fs::create_dir_all(&pai_ok).unwrap();
        std::fs::create_dir_all(&pai_negado).unwrap();
        std::fs::create_dir_all(&fora).unwrap();
        let _ = material(&casca, "sessao-1", "Aula.pdf", b"%PDF-1.7 um");

        let token_link = "777777777777777777777777";
        let token_negado = "888888888888888888888888";
        let alvo_fora = fora.join("plano-fora.json");
        let valor_link = plano_valido_json(&casca, &pai_ok, token_link);
        std::fs::write(&alvo_fora, serde_json::to_vec(&valor_link).unwrap()).unwrap();
        let planos = casca.join(PASTA_PROMOCOES).join(PASTA_PLANOS);
        std::fs::create_dir_all(&planos).unwrap();
        symlink(&alvo_fora, planos.join(format!("{token_link}.json"))).unwrap();

        let valor_negado = plano_valido_json(&casca, &pai_negado, token_negado);
        gravar_plano_json(&casca, token_negado, &valor_negado);
        std::fs::create_dir_all(pai_negado.join(format!("{PREFIXO_PALCO}{token_negado}"))).unwrap();
        std::fs::set_permissions(&pai_negado, std::fs::Permissions::from_mode(0o000)).unwrap();
        let antes = retrato_pasta(&planos);
        let lista = listar_planos_em(&casca);
        std::fs::set_permissions(&pai_negado, std::fs::Permissions::from_mode(0o755)).unwrap();
        let lista = lista.unwrap();
        let depois = retrato_pasta(&planos);
        assert_eq!(antes, depois);
        let itens = lista.as_array().unwrap();
        assert_eq!(itens.len(), 2, "{lista}");
        let por_token = |token: &str| itens
            .iter()
            .find(|item| item["token"].as_str() == Some(token))
            .cloned();
        assert_eq!(por_token(token_link).unwrap()["invalido"], true);
        assert_eq!(por_token(token_negado).unwrap()["invalido"], true, "lstat negado vira inválido");
        assert!(alvo_fora.is_file(), "symlink não é seguido nem apagado");
        assert_eq!(
            std::fs::read(&alvo_fora).unwrap(),
            serde_json::to_vec(&valor_link).unwrap()
        );
        assert!(planos.join(format!("{token_link}.json")).symlink_metadata().is_ok());
        std::fs::remove_dir_all(&casca).ok();
    }

    fn plano_legado_sem_versao(mut valor: serde_json::Value) -> serde_json::Value {
        if let Some(objeto) = valor.as_object_mut() {
            objeto.remove("versao");
            if let Some(materiais) = objeto.get_mut("materials").and_then(serde_json::Value::as_array_mut) {
                for material in materiais {
                    if let Some(campos) = material.as_object_mut() {
                        campos.remove("path");
                    }
                }
            }
        }
        valor
    }

    fn escrever_estado_legado(casca: &Path, id: &str, promocao: &serde_json::Value) {
        let mut workspaces = serde_json::Map::new();
        workspaces.insert(
            id.to_string(),
            serde_json::json!({
                "version": 2,
                "id": id,
                "title": "Sessão livre",
                "draft": "",
                "nativePath": format!("free-session:{id}"),
                "materials": [],
                "promotion": promocao,
                "rev": 1,
                "createdAt": "2026-01-01T12:00:00.000Z",
                "updatedAt": "2026-01-01T12:00:00.000Z",
            }),
        );
        let estado = serde_json::json!({
            "courseId": "mesa-free",
            "free": {
                "activeId": id,
                "sessions": {},
                "workspaces": serde_json::Value::Object(workspaces),
            }
        });
        std::fs::write(
            casca.join("estado.json"),
            serde_json::to_string_pretty(&estado).unwrap(),
        )
        .unwrap();
    }

    fn escrever_journal_legado(casca: &Path, token: &str, plano: &serde_json::Value) {
        let dir = casca.join(PASTA_PROMOCOES).join(token);
        std::fs::create_dir_all(&dir).unwrap();
        let journal = serde_json::json!({
            "versao": 1,
            "token": token,
            "fase": "prepared",
            "arquivos": [],
            "registro": {
                "sessaoId": "s1",
                "courseId": "curso-1",
                "plano": plano,
            },
        });
        std::fs::write(
            dir.join("journal.json"),
            serde_json::to_string_pretty(&journal).unwrap(),
        )
        .unwrap();
    }

    #[test]
    fn legado_valido_de_record_e_de_journal_reconstroi_plano_host() {
        let casca = dir_temporario("legado-record");
        let pai = casca.join("pai");
        std::fs::create_dir_all(&pai).unwrap();
        let token = "a1".repeat(12);
        let base = plano_legado_sem_versao(plano_valido_json(&casca, &pai, &token));
        escrever_estado_legado(&casca, "s1", &base);
        let plano = match migrar_legado_interno(&casca, &token, "teste", true).unwrap() {
            ResultadoLegado::Migrado(plano) => plano,
            outro => panic!("esperado Migrado do record, veio {outro:?}"),
        };
        assert_eq!(plano.versao, 1);
        assert_eq!(plano.status, "prepared");
        assert_eq!(plano.token, token);
        assert!(caminho_plano(&casca, &token).is_file(), "plano reconstruído gravado");
        assert_eq!(ler_plano_json(&casca, &token)["versao"], 1);
        assert_eq!(plano_em(&casca, &token).unwrap().token, token);
        assert_eq!(
            legado_em(&casca, &token).unwrap()["estado"],
            "existente",
            "plano já existe e não é sobrescrito"
        );
        std::fs::remove_dir_all(&casca).ok();

        let casca_j = dir_temporario("legado-journal");
        let pai_j = casca_j.join("pai");
        std::fs::create_dir_all(&pai_j).unwrap();
        let token_j = "b2".repeat(12);
        let base_j = plano_legado_sem_versao(plano_valido_json(&casca_j, &pai_j, &token_j));
        escrever_journal_legado(&casca_j, &token_j, &base_j);
        let plano_j = match migrar_legado_interno(&casca_j, &token_j, "teste", true).unwrap() {
            ResultadoLegado::Migrado(plano) => plano,
            outro => panic!("esperado Migrado do journal, veio {outro:?}"),
        };
        assert_eq!(plano_j.versao, 1);
        assert_eq!(plano_j.token, token_j);
        assert!(caminho_plano(&casca_j, &token_j).is_file());
        assert_eq!(plano_em(&casca_j, &token_j).unwrap().folder_name, "Calculo");
        std::fs::remove_dir_all(&casca_j).ok();

        // Leitura por token NÃO reconstrói legado nem grava plano: leitura pura.
        let casca_l = dir_temporario("legado-leitura");
        let pai_l = casca_l.join("pai");
        std::fs::create_dir_all(&pai_l).unwrap();
        let token_l = "b3".repeat(12);
        let base_l = plano_legado_sem_versao(plano_valido_json(&casca_l, &pai_l, &token_l));
        escrever_estado_legado(&casca_l, "s1", &base_l);
        let erro = plano_em(&casca_l, &token_l).unwrap_err();
        assert!(erro.contains("não encontrado"), "{erro}");
        assert!(!caminho_plano(&casca_l, &token_l).exists(), "leitura não grava plano");
        assert!(!casca_l.join(PASTA_PROMOCOES).join(PASTA_PLANOS).exists());
        assert_eq!(legado_em(&casca_l, &token_l).unwrap()["estado"], "migrado");
        assert_eq!(plano_em(&casca_l, &token_l).unwrap().token, token_l);
        assert!(caminho_plano(&casca_l, &token_l).is_file());
        std::fs::remove_dir_all(&casca_l).ok();
    }

    #[test]
    fn legado_existente_nunca_e_sobrescrito() {
        let casca = dir_temporario("legado-existente");
        let pai = casca.join("pai");
        std::fs::create_dir_all(&pai).unwrap();
        let token = "c1".repeat(12);
        let existente = plano_valido_json(&casca, &pai, &token);
        gravar_plano_json(&casca, &token, &existente);
        let caminho = caminho_plano(&casca, &token);
        let antes = std::fs::read(&caminho).unwrap();
        let mut outro = existente.clone();
        outro["folderName"] = serde_json::json!("Outro");
        outro["folderPath"] = serde_json::json!(pai.join("Outro").to_string_lossy().into_owned());
        escrever_estado_legado(&casca, "s1", &outro);
        assert!(matches!(
            migrar_legado_interno(&casca, &token, "teste", true).unwrap(),
            ResultadoLegado::Existente
        ));
        assert_eq!(std::fs::read(&caminho).unwrap(), antes, "plano existente fica intacto");
        assert_eq!(legado_em(&casca, &token).unwrap()["estado"], "existente");
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn legado_invalido_limpa_so_staging_guardado_preserva_pasta_e_material() {
        let casca = dir_temporario("legado-invalido");
        let pai = casca.join("pai");
        let fora = casca.join("fora");
        std::fs::create_dir_all(pai.join("Calculo").join("materials")).unwrap();
        std::fs::create_dir_all(fora.join("Calculo").join("materials")).unwrap();
        std::fs::write(pai.join("Calculo").join("materials").join("Aula.pdf"), b"conteudo do aluno").unwrap();
        std::fs::write(fora.join("Calculo").join("materials").join("Aula.pdf"), b"fora do aluno").unwrap();
        let token = "c2".repeat(12);
        let staging = pai.join(format!("{PREFIXO_PALCO}{token}"));
        std::fs::create_dir_all(staging.join("materials")).unwrap();
        std::fs::write(staging.join("materials").join("Aula.pdf"), b"palco").unwrap();
        let material_host = material(&casca, "sessao-1", "Aula.pdf", b"%PDF-1.7 um");
        assert_eq!(material_host.name, "Aula.pdf");
        let mut valor = plano_valido_json(&casca, &pai, &token);
        valor["folderPath"] = serde_json::json!(
            pai.join("..").join("fora").join("Calculo").to_string_lossy().into_owned()
        );
        escrever_estado_legado(&casca, "s1", &valor);
        assert!(matches!(
            migrar_legado_interno(&casca, &token, "teste", true).unwrap(),
            ResultadoLegado::Invalido
        ));
        assert!(!staging.exists(), "staging guardado é limpo");
        assert_eq!(
            std::fs::read(pai.join("Calculo").join("materials").join("Aula.pdf")).unwrap(),
            b"conteudo do aluno",
            "pasta de destino e material do usuário preservados"
        );
        assert_eq!(
            std::fs::read(caminho_material(&casca, "sessao-1", "Aula.pdf").unwrap()).unwrap(),
            b"%PDF-1.7 um",
            "material da sessão preservado"
        );
        assert_eq!(
            std::fs::read(fora.join("Calculo").join("materials").join("Aula.pdf")).unwrap(),
            b"fora do aluno",
            "pasta fora do pai preservada"
        );
        assert!(!caminho_plano(&casca, &token).exists(), "inválido não cria plano");
        assert!(!casca.join(PASTA_PROMOCOES).join(PASTA_PLANOS).exists());
        assert_eq!(
            legado_em(&casca, &token).unwrap()["estado"],
            "invalido"
        );

        // Staging fora do pai autorizado (mesmo com prefixo) não é apagado.
        let token_fora = "c3".repeat(12);
        let palco_fora = fora.join(format!("{PREFIXO_PALCO}{token_fora}"));
        std::fs::create_dir_all(palco_fora.join("materials")).unwrap();
        std::fs::write(palco_fora.join("materials").join("Aula.pdf"), b"palco fora").unwrap();
        let mut valor_fora = plano_valido_json(&casca, &pai, &token_fora);
        valor_fora["stagingPath"] = serde_json::json!(palco_fora.to_string_lossy().into_owned());
        escrever_estado_legado(&casca, "s1", &valor_fora);
        assert!(matches!(
            migrar_legado_interno(&casca, &token_fora, "teste", true).unwrap(),
            ResultadoLegado::Invalido
        ));
        assert!(palco_fora.is_dir(), "staging fora do pai não é apagado");
        assert!(!caminho_plano(&casca, &token_fora).exists());
        std::fs::remove_dir_all(&casca).ok();

        // Token inválido no estado: ainda desfaz só o staging guardado do pai do plano.
        let casca_t = dir_temporario("legado-token-invalido");
        let pai_t = casca_t.join("pai");
        std::fs::create_dir_all(pai_t.join("Calculo").join("materials")).unwrap();
        std::fs::write(pai_t.join("Calculo").join("materials").join("Aula.pdf"), b"aluno").unwrap();
        let token_invalido = "../fora";
        let palco_t = pai_t.join(format!("{PREFIXO_PALCO}invalido"));
        std::fs::create_dir_all(palco_t.join("materials")).unwrap();
        let token_base_t = "f1".repeat(12);
        let mut valor_t = plano_valido_json(&casca_t, &pai_t, &token_base_t);
        valor_t["token"] = serde_json::json!(token_invalido);
        valor_t["stagingPath"] = serde_json::json!(palco_t.to_string_lossy().into_owned());
        escrever_estado_legado(&casca_t, "s1", &valor_t);
        let resposta = legado_em(&casca_t, token_invalido).unwrap();
        assert_eq!(resposta["estado"], "invalido");
        assert!(!palco_t.exists(), "token inválido limpa só staging guardado");
        assert_eq!(
            std::fs::read(pai_t.join("Calculo").join("materials").join("Aula.pdf")).unwrap(),
            b"aluno"
        );
        assert!(!casca_t.join(PASTA_PROMOCOES).join(PASTA_PLANOS).exists());
        std::fs::remove_dir_all(&casca_t).ok();
    }

    fn cena_legado_committing(
        rotulo: &str,
        status: &str,
        com_palco: bool,
        com_pasta: bool,
    ) -> (PathBuf, PathBuf, String) {
        let casca = dir_temporario(rotulo);
        let pai = casca.join("pai");
        std::fs::create_dir_all(&pai).unwrap();
        let token = "d4".repeat(12);
        let mut valor = plano_valido_json(&casca, &pai, &token);
        valor["status"] = serde_json::json!(status);
        let bytes = b"%PDF-1.7 um";
        let pasta = pai.join("Calculo");
        let palco = pai.join(format!("{PREFIXO_PALCO}{token}"));
        if com_pasta {
            std::fs::create_dir_all(pasta.join("materials")).unwrap();
            std::fs::write(pasta.join("materials").join("Aula.pdf"), bytes).unwrap();
        }
        if com_palco {
            std::fs::create_dir_all(palco.join("materials")).unwrap();
            std::fs::write(palco.join("materials").join("Aula.pdf"), bytes).unwrap();
        }
        escrever_estado_legado(&casca, "s1", &valor);
        (casca, pai, token)
    }

    #[test]
    fn legado_committing_parcial_retoma_commit_desfaz_e_parte_do_estado_do_host() {
        // prepared: só o palco sai; pasta existente fica.
        let (casca, pai, token) = cena_legado_committing("legado-prep", "prepared", true, true);
        assert!(matches!(
            migrar_legado_interno(&casca, &token, "teste", true).unwrap(),
            ResultadoLegado::Migrado(_)
        ));
        assert_eq!(desfazer_em(&casca, &token), Ok(true));
        assert!(!pai.join(format!("{PREFIXO_PALCO}{token}")).exists());
        assert!(pai.join("Calculo").join("materials").join("Aula.pdf").is_file());
        assert!(caminho_plano(&casca, &token).is_file());
        std::fs::remove_dir_all(&casca).ok();

        // committing com pasta e sem palco: confere e promove; desfazer legado
        // preserva a pasta de destino (nunca apaga destino em caminho legado).
        let (casca, pai, token) = cena_legado_committing("legado-pasta", "committing", false, true);
        assert!(matches!(
            migrar_legado_interno(&casca, &token, "teste", true).unwrap(),
            ResultadoLegado::Migrado(_)
        ));
        let promovido = commit_em(&casca, &token).unwrap();
        assert_eq!(promovido.status, "promoted");
        assert!(promovido.staging_path.is_empty());
        assert!(pai.join("Calculo").join("materials").join("Aula.pdf").is_file());
        assert_eq!(desfazer_em(&casca, &token), Ok(true));
        assert!(
            pai.join("Calculo").join("materials").join("Aula.pdf").is_file(),
            "rollback legado preserva pasta/material do destino"
        );
        std::fs::remove_dir_all(&casca).ok();

        // committing com palco e sem pasta: renomeia e promove; desfazer legado
        // preserva a pasta promovida (só staging guardado seria removido).
        let (casca, pai, token) = cena_legado_committing("legado-palco", "committing", true, false);
        assert!(matches!(
            migrar_legado_interno(&casca, &token, "teste", true).unwrap(),
            ResultadoLegado::Migrado(_)
        ));
        let promovido = commit_em(&casca, &token).unwrap();
        assert_eq!(promovido.status, "promoted");
        assert!(pai.join("Calculo").join("materials").join("Aula.pdf").is_file());
        assert!(!pai.join(format!("{PREFIXO_PALCO}{token}")).exists());
        assert_eq!(desfazer_em(&casca, &token), Ok(true));
        assert!(
            pai.join("Calculo").join("materials").join("Aula.pdf").is_file(),
            "rollback legado preserva pasta/material promovidos"
        );
        std::fs::remove_dir_all(&casca).ok();

        // committing com palco e pasta: conflito preservado antes do rollback;
        // desfazer legado remove só o palco guardado e preserva a pasta.
        let (casca, pai, token) = cena_legado_committing("legado-ambos", "committing", true, true);
        assert!(matches!(
            migrar_legado_interno(&casca, &token, "teste", true).unwrap(),
            ResultadoLegado::Migrado(_)
        ));
        let erro = commit_em(&casca, &token).unwrap_err();
        assert!(erro.contains("existem ao mesmo tempo"), "{erro}");
        assert!(pai.join("Calculo").is_dir());
        assert!(pai.join(format!("{PREFIXO_PALCO}{token}")).is_dir());
        assert_eq!(desfazer_em(&casca, &token), Ok(true));
        assert!(
            pai.join("Calculo").join("materials").join("Aula.pdf").is_file(),
            "rollback legado preserva a pasta/material existentes"
        );
        assert!(!pai.join(format!("{PREFIXO_PALCO}{token}")).exists());
        std::fs::remove_dir_all(&casca).ok();

        // committing sem palco e sem pasta: recusa sem inventar pasta.
        let (casca, pai, token) = cena_legado_committing("legado-nenhum", "committing", false, false);
        assert!(matches!(
            migrar_legado_interno(&casca, &token, "teste", true).unwrap(),
            ResultadoLegado::Migrado(_)
        ));
        let erro = commit_em(&casca, &token).unwrap_err();
        assert!(erro.contains("sem staging nem destino"), "{erro}");
        assert!(!pai.join("Calculo").exists());
        assert_eq!(desfazer_em(&casca, &token), Ok(true));
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn legado_recusa_incompleto_controle_traversal_tetos_e_501_materiais() {
        let casos: Vec<(&str, Box<dyn Fn(&mut serde_json::Value)>)> = vec![
            ("status", Box::new(|v| v["status"] = serde_json::json!("voando"))),
            ("folderName", Box::new(|v| v["folderName"] = serde_json::json!("../fora"))),
            ("parentDir NUL", Box::new(|v| {
                let pai = v["parentDir"].as_str().unwrap().to_string();
                v["parentDir"] = serde_json::json!(format!("{pai}\u{0000}x"));
            })),
            ("parentDir controle", Box::new(|v| {
                let pai = v["parentDir"].as_str().unwrap().to_string();
                v["parentDir"] = serde_json::json!(format!("{pai}\tx"));
            })),
            ("folderPath NUL", Box::new(|v| {
                let pasta = v["folderPath"].as_str().unwrap().to_string();
                v["folderPath"] = serde_json::json!(format!("{pasta}\u{0000}"));
            })),
            ("stagingPath NUL", Box::new(|v| {
                let palco = v["stagingPath"].as_str().unwrap().to_string();
                v["stagingPath"] = serde_json::json!(format!("{palco}\u{0000}"));
            })),
            ("stagingPath controle", Box::new(|v| {
                let palco = v["stagingPath"].as_str().unwrap().to_string();
                v["stagingPath"] = serde_json::json!(format!("{palco}\t"));
            })),
            ("parentDir relativo", Box::new(|v| v["parentDir"] = serde_json::json!("pai"))),
            ("parentDir travessia", Box::new(|v| v["parentDir"] = serde_json::json!("/tmp/a/../b"))),
            ("folderPath fora", Box::new(|v| {
                let pai = v["parentDir"].as_str().unwrap().to_string();
                v["folderPath"] = serde_json::json!(format!("{pai}/../fora/Calculo"));
            })),
            ("stagingPath fora", Box::new(|v| {
                let pai = v["parentDir"].as_str().unwrap().to_string();
                v["stagingPath"] = serde_json::json!(format!("{pai}/outra/.mesa-free-staging-x"));
            })),
            ("material nome controle", Box::new(|v| v["materials"][0]["name"] = serde_json::json!("Aula\t.pdf"))),
            ("material path NUL", Box::new(|v| v["materials"][0]["path"] = serde_json::json!("Aula\u{0000}.pdf"))),
            ("material bytes zero", Box::new(|v| v["materials"][0]["bytes"] = serde_json::json!(0))),
            ("material bytes teto", Box::new(|v| {
                v["materials"][0]["bytes"] =
                    serde_json::json!((crate::livre::MAX_MATERIAL_BYTES as u64) + 1);
            })),
            ("material sha", Box::new(|v| v["materials"][0]["sha256"] = serde_json::json!("xyz"))),
            ("versao 2", Box::new(|v| v["versao"] = serde_json::json!(2))),
            ("materiais 501", Box::new(|v| {
                let base = v["materials"][0].clone();
                v["materials"] = serde_json::Value::Array(vec![base; 501]);
            })),
        ];
        for (rotulo, alterar) in casos {
            let casca = dir_temporario("legado-caso");
            let pai = casca.join("pai");
            std::fs::create_dir_all(pai.join("Calculo").join("materials")).unwrap();
            std::fs::write(pai.join("Calculo").join("materials").join("Aula.pdf"), b"aluno").unwrap();
            let token = "e5".repeat(12);
            let palco = pai.join(format!("{PREFIXO_PALCO}{token}"));
            if rotulo == "materiais 501" {
                std::fs::create_dir_all(palco.join("materials")).unwrap();
                std::fs::write(palco.join("materials").join("Aula.pdf"), b"palco").unwrap();
            }
            let mut valor = plano_valido_json(&casca, &pai, &token);
            alterar(&mut valor);
            escrever_estado_legado(&casca, "s1", &valor);
            match migrar_legado_interno(&casca, &token, "teste", true).unwrap() {
                ResultadoLegado::Invalido => {}
                outro => panic!("{rotulo}: esperado Invalido, veio {outro:?}"),
            }
            assert!(!caminho_plano(&casca, &token).exists(), "{rotulo}: inválido não cria plano");
            assert!(!casca.join(PASTA_PROMOCOES).join(PASTA_PLANOS).exists(), "{rotulo}: sem pasta planos");
            assert_eq!(
                std::fs::read(pai.join("Calculo").join("materials").join("Aula.pdf")).unwrap(),
                b"aluno",
                "{rotulo}: destino preservado"
            );
            assert_eq!(
                legado_em(&casca, &token).unwrap()["estado"],
                "invalido",
                "{rotulo}: legado_em confirma inválido"
            );
            if rotulo == "materiais 501" {
                assert!(!palco.exists(), "{rotulo}: staging guardado sai");
            }
            std::fs::remove_dir_all(&casca).ok();
        }

        // Teto do arquivo de estado: recusa antes de ler o corpo.
        let casca = dir_temporario("legado-teto-estado");
        let pai = casca.join("pai");
        std::fs::create_dir_all(&pai).unwrap();
        let token = "e6".repeat(12);
        escrever_estado_legado(&casca, "s1", &plano_valido_json(&casca, &pai, &token));
        let estado = casca.join("estado.json");
        let arquivo = std::fs::OpenOptions::new().write(true).open(&estado).unwrap();
        arquivo.set_len((MAX_PLANO_BYTES as u64) + 1).unwrap();
        drop(arquivo);
        let erro = migrar_legado_interno(&casca, &token, "teste", true).unwrap_err();
        assert!(erro.contains("bytes"), "{erro}");
        assert!(!caminho_plano(&casca, &token).exists());
        std::fs::remove_dir_all(&casca).ok();

        // Teto do journal: recusa antes de ler o corpo.
        let casca = dir_temporario("legado-teto-journal");
        let pai = casca.join("pai");
        std::fs::create_dir_all(&pai).unwrap();
        let token = "e7".repeat(12);
        escrever_journal_legado(&casca, &token, &plano_valido_json(&casca, &pai, &token));
        let journal = casca.join(PASTA_PROMOCOES).join(&token).join("journal.json");
        let arquivo = std::fs::OpenOptions::new().write(true).open(&journal).unwrap();
        arquivo.set_len((MAX_PLANO_BYTES as u64) + 1).unwrap();
        drop(arquivo);
        let erro = migrar_legado_interno(&casca, &token, "teste", true).unwrap_err();
        assert!(erro.contains("bytes"), "{erro}");
        assert!(!caminho_plano(&casca, &token).exists());
        std::fs::remove_dir_all(&casca).ok();
    }

    #[cfg(unix)]
    #[test]
    fn legado_recusa_symlink_e_limpa_link_sem_seguir_para_fora() {
        use std::os::unix::fs::symlink;
        // Plano existente em symlink: recusa sem sobrescrever nem apagar o alvo.
        let casca = dir_temporario("legado-link-plano");
        let pai = casca.join("pai");
        let fora = casca.join("fora");
        std::fs::create_dir_all(&pai).unwrap();
        std::fs::create_dir_all(&fora).unwrap();
        let token = "f2".repeat(12);
        let alvo = fora.join("plano-alvo.json");
        let conteudo_alvo = b"nao pode ser sobrescrito";
        std::fs::write(&alvo, conteudo_alvo).unwrap();
        let planos = casca.join(PASTA_PROMOCOES).join(PASTA_PLANOS);
        std::fs::create_dir_all(&planos).unwrap();
        symlink(&alvo, planos.join(format!("{token}.json"))).unwrap();
        escrever_estado_legado(&casca, "s1", &plano_valido_json(&casca, &pai, &token));
        let erro = migrar_legado_interno(&casca, &token, "teste", true).unwrap_err();
        assert!(erro.contains("comum") && erro.contains("link"), "{erro}");
        assert_eq!(std::fs::read(&alvo).unwrap(), conteudo_alvo);
        assert!(planos.join(format!("{token}.json")).symlink_metadata().is_ok());
        std::fs::remove_dir_all(&casca).ok();

        // estado.json em symlink: recusa sem seguir.
        let casca = dir_temporario("legado-link-estado");
        let fora = casca.join("fora");
        std::fs::create_dir_all(&fora).unwrap();
        let token = "f3".repeat(12);
        let estado_real = fora.join("estado.json");
        let estado_valor = serde_json::json!({
            "free": {"workspaces": {"s1": {"promotion": plano_valido_json(&casca, &fora, &token)}}}
        });
        std::fs::write(&estado_real, serde_json::to_vec(&estado_valor).unwrap()).unwrap();
        symlink(&estado_real, casca.join("estado.json")).unwrap();
        let erro = migrar_legado_interno(&casca, &token, "teste", true).unwrap_err();
        assert!(erro.contains("comum") && erro.contains("link"), "{erro}");
        assert!(!caminho_plano(&casca, &token).exists());
        std::fs::remove_dir_all(&casca).ok();

        // journal.json em symlink: recusa sem seguir.
        let casca = dir_temporario("legado-link-journal");
        let pai = casca.join("pai");
        std::fs::create_dir_all(&pai).unwrap();
        let token = "f4".repeat(12);
        let dir_journal = casca.join(PASTA_PROMOCOES).join(&token);
        std::fs::create_dir_all(&dir_journal).unwrap();
        let journal_real = casca.join("journal-real.json");
        let journal_valor = serde_json::json!({
            "versao": 1,
            "token": token,
            "registro": {"plano": plano_valido_json(&casca, &pai, &token)},
        });
        std::fs::write(&journal_real, serde_json::to_vec(&journal_valor).unwrap()).unwrap();
        symlink(&journal_real, dir_journal.join("journal.json")).unwrap();
        let erro = migrar_legado_interno(&casca, &token, "teste", true).unwrap_err();
        assert!(erro.contains("comum") && erro.contains("link"), "{erro}");
        assert!(!caminho_plano(&casca, &token).exists());
        std::fs::remove_dir_all(&casca).ok();

        // Staging guardado em symlink: remove o link, não o alvo.
        let casca = dir_temporario("legado-link-staging");
        let pai = casca.join("pai");
        let fora = casca.join("fora");
        std::fs::create_dir_all(&pai).unwrap();
        std::fs::create_dir_all(&fora).unwrap();
        std::fs::write(fora.join("segredo.txt"), b"alvo intacto").unwrap();
        let token = "f5".repeat(12);
        let palco = pai.join(format!("{PREFIXO_PALCO}{token}"));
        symlink(&fora, &palco).unwrap();
        let mut valor = plano_valido_json(&casca, &pai, &token);
        valor["folderName"] = serde_json::json!("../fora");
        escrever_estado_legado(&casca, "s1", &valor);
        assert!(matches!(
            migrar_legado_interno(&casca, &token, "teste", true).unwrap(),
            ResultadoLegado::Invalido
        ));
        assert!(palco.symlink_metadata().is_err(), "link do palco removido");
        assert_eq!(std::fs::read(fora.join("segredo.txt")).unwrap(), b"alvo intacto");
        std::fs::remove_dir_all(&casca).ok();
    }

    fn cena_legado_para_negativo(
        rotulo: &str,
        status: &str,
        com_palco: bool,
        com_pasta: bool,
    ) -> (PathBuf, PathBuf, String, PathBuf, PathBuf) {
        let casca = dir_temporario(rotulo);
        let pai = casca.join("pai");
        std::fs::create_dir_all(&pai).unwrap();
        let token = "a1".repeat(12);
        let mut valor = plano_valido_json(&casca, &pai, &token);
        valor["status"] = serde_json::json!(status);
        let pasta = pai.join("Calculo");
        let palco = pai.join(format!("{PREFIXO_PALCO}{token}"));
        if com_pasta {
            std::fs::create_dir_all(pasta.join("materials")).unwrap();
            std::fs::write(pasta.join("materials").join("Aula.pdf"), b"aluno").unwrap();
        }
        if com_palco {
            std::fs::create_dir_all(palco.join("materials")).unwrap();
            std::fs::write(palco.join("materials").join("Aula.pdf"), b"palco").unwrap();
        }
        escrever_estado_legado(&casca, "s1", &valor);
        (casca, pai, token, pasta, palco)
    }

    #[test]
    fn legado_promovida_ou_committed_sem_plano_nao_e_reconstruida_nem_tocada() {
        for status in ["promoted", "committed"] {
            let casca = dir_temporario(&format!("legado-recibo-{status}"));
            let pai = casca.join("pai");
            std::fs::create_dir_all(pai.join("Calculo").join("materials")).unwrap();
            std::fs::write(
                pai.join("Calculo").join("materials").join("Aula.pdf"),
                b"aluno",
            )
            .unwrap();
            let token = "a2".repeat(12);
            let palco = pai.join(format!("{PREFIXO_PALCO}{token}"));
            std::fs::create_dir_all(palco.join("materials")).unwrap();
            std::fs::write(palco.join("materials").join("Aula.pdf"), b"palco").unwrap();
            let mut valor = plano_valido_json(&casca, &pai, &token);
            valor["status"] = serde_json::json!(status);
            escrever_estado_legado(&casca, "s1", &valor);
            let estado_antes = std::fs::read(casca.join("estado.json")).unwrap();

            let erro = plano_em(&casca, &token).unwrap_err();
            assert!(erro.contains("não encontrado"), "{status}: {erro}");
            for (comando, resultado) in [
                ("commit", commit_em(&casca, &token).map(|_| ())),
                ("desfazer", desfazer_em(&casca, &token).map(|_| ())),
                ("conferir", crate::promocao_alvos::conferir_em(&casca, &token)),
                ("devolver", crate::promocao_alvos::devolver_em(&casca, &token)),
            ] {
                let erro = resultado.unwrap_err();
                assert!(
                    erro.contains("não encontrado"),
                    "{status}/{comando}: esperado não encontrado, veio {erro}"
                );
            }
            assert_eq!(
                legado_em(&casca, &token).unwrap()["estado"],
                "ausente",
                "{status}: recibo concluído não é transação legada em andamento"
            );
            assert!(!caminho_plano(&casca, &token).exists(), "{status}: sem plano");
            assert!(!casca.join(PASTA_PROMOCOES).exists(), "{status}: sem raiz de promoções");
            assert_eq!(
                std::fs::read(pai.join("Calculo").join("materials").join("Aula.pdf")).unwrap(),
                b"aluno",
                "{status}: material da pasta preservado"
            );
            assert!(palco.join("materials").join("Aula.pdf").is_file(), "{status}: staging intocado");
            assert_eq!(std::fs::read(casca.join("estado.json")).unwrap(), estado_antes);
            std::fs::remove_dir_all(&casca).ok();
        }
    }

    #[test]
    fn legado_forjado_fora_da_casca_ou_em_pasta_reservada_nao_cria_plano_nem_apaga() {
        // Fonte estado com parentDir fora da raiz do host.
        let casca = dir_temporario("legado-forjado-externo");
        let externo = dir_temporario("legado-pai-externo");
        std::fs::create_dir_all(externo.join("Calculo").join("materials")).unwrap();
        std::fs::write(
            externo.join("Calculo").join("materials").join("Aula.pdf"),
            b"aluno externo",
        )
        .unwrap();
        let token = "a3".repeat(12);
        let palco_externo = externo.join(format!("{PREFIXO_PALCO}{token}"));
        std::fs::create_dir_all(palco_externo.join("materials")).unwrap();
        std::fs::write(palco_externo.join("materials").join("Aula.pdf"), b"palco").unwrap();
        let valor = plano_valido_json(&casca, &externo, &token);
        escrever_estado_legado(&casca, "s1", &valor);
        assert_eq!(legado_em(&casca, &token).unwrap()["estado"], "invalido");
        assert!(!caminho_plano(&casca, &token).exists());
        assert!(!casca.join(PASTA_PROMOCOES).exists());
        assert_eq!(
            std::fs::read(externo.join("Calculo").join("materials").join("Aula.pdf")).unwrap(),
            b"aluno externo"
        );
        assert!(palco_externo.join("materials").join("Aula.pdf").is_file());
        let erro = desfazer_em(&casca, &token).unwrap_err();
        assert!(erro.contains("preservado"), "{erro}");
        assert!(palco_externo.join("materials").join("Aula.pdf").is_file());
        assert_eq!(
            std::fs::read(externo.join("Calculo").join("materials").join("Aula.pdf")).unwrap(),
            b"aluno externo"
        );
        std::fs::remove_dir_all(&casca).ok();
        std::fs::remove_dir_all(&externo).ok();

        // Fontes estado e journal com parentDir em pasta reservada do host.
        for (indice, reservada) in [
            "free",
            "free-promotions",
            "runtime",
            "geogebra",
            "activity-docs",
            "xdg-data",
            "ggb-kept",
            ".backup",
        ]
        .into_iter()
        .enumerate()
        {
            for fonte in ["estado", "journal"] {
                let casca = dir_temporario(&format!("legado-reservada-{reservada}-{fonte}"));
                let pai = casca.join(reservada);
                std::fs::create_dir_all(pai.join("Calculo").join("materials")).unwrap();
                std::fs::write(
                    pai.join("Calculo").join("materials").join("Aula.pdf"),
                    b"aluno reservado",
                )
                .unwrap();
                let sufixo = indice * 2 + if fonte == "journal" { 1 } else { 0 };
                let token = format!("{}{:02x}", "b1".repeat(11), sufixo);
                let palco = pai.join(format!("{PREFIXO_PALCO}{token}"));
                std::fs::create_dir_all(palco.join("materials")).unwrap();
                std::fs::write(palco.join("materials").join("Aula.pdf"), b"palco").unwrap();
                let valor = plano_valido_json(&casca, &pai, &token);
                if fonte == "estado" {
                    escrever_estado_legado(&casca, "s1", &valor);
                } else {
                    escrever_journal_legado(&casca, &token, &valor);
                }
                assert_eq!(
                    legado_em(&casca, &token).unwrap()["estado"],
                    "invalido",
                    "{reservada}/{fonte}: não valida"
                );
                assert!(!caminho_plano(&casca, &token).exists(), "{reservada}/{fonte}: sem plano");
                assert!(
                    !casca.join(PASTA_PROMOCOES).join(PASTA_PLANOS).exists(),
                    "{reservada}/{fonte}: sem pasta planos"
                );
                assert!(
                    palco.join("materials").join("Aula.pdf").is_file(),
                    "{reservada}/{fonte}: staging em pasta reservada preservado"
                );
                assert_eq!(
                    std::fs::read(pai.join("Calculo").join("materials").join("Aula.pdf")).unwrap(),
                    b"aluno reservado",
                    "{reservada}/{fonte}: material preservado"
                );
                let erro = desfazer_em(&casca, &token).unwrap_err();
                assert!(erro.contains("preservado"), "{reservada}/{fonte}: {erro}");
                assert!(palco.join("materials").join("Aula.pdf").is_file());
                assert_eq!(
                    std::fs::read(pai.join("Calculo").join("materials").join("Aula.pdf")).unwrap(),
                    b"aluno reservado"
                );
                std::fs::remove_dir_all(&casca).ok();
            }
        }
    }

    #[test]
    fn pastas_reservadas_host_cobre_as_raizes_fixas_auditadas() {
        for nome in [
            "free",
            "free-promotions",
            "conversations",
            "sidechats",
            "activities",
            "estudo",
            "learning",
            "snapshots",
            "logs",
            "backups",
            "livros",
            "exported",
            "saida",
            "ggb",
            "vault",
            "xournalpp",
            "opencode-workspaces",
            "tmp",
            "cache",
            "assets",
            "runtime",
            "geogebra",
            "activity-docs",
            "xdg-data",
            "ggb-kept",
            ".backup",
        ] {
            assert!(
                PASTAS_RESERVADAS_HOST.contains(&nome),
                "PASTAS_RESERVADAS_HOST sem {nome}"
            );
        }
        assert_eq!(
            PASTAS_RESERVADAS_HOST.len(),
            26,
            "PASTAS_RESERVADAS_HOST deve ter as 26 raízes auditadas"
        );
    }

    #[test]
    fn desfazer_sem_plano_nao_reconstroi_e_comandos_de_leitura_nao_gravam_plano() {
        let casca = dir_temporario("leitura-pura-legado");
        let pai = casca.join("pai");
        std::fs::create_dir_all(pai.join("Calculo").join("materials")).unwrap();
        std::fs::write(
            pai.join("Calculo").join("materials").join("Aula.pdf"),
            b"aluno",
        )
        .unwrap();
        let token = "c1".repeat(12);
        let palco = pai.join(format!("{PREFIXO_PALCO}{token}"));
        std::fs::create_dir_all(palco.join("materials")).unwrap();
        std::fs::write(palco.join("materials").join("Aula.pdf"), b"palco").unwrap();
        let valor = plano_valido_json(&casca, &pai, &token);
        escrever_estado_legado(&casca, "s1", &valor);
        let estado_antes = std::fs::read(casca.join("estado.json")).unwrap();

        assert_eq!(listar_planos_em(&casca).unwrap(), serde_json::json!([]));
        for (comando, resultado) in [
            ("plano", plano_em(&casca, &token).map(|_| ())),
            ("commit", commit_em(&casca, &token).map(|_| ())),
            ("desfazer", desfazer_em(&casca, &token).map(|_| ())),
            ("conferir", crate::promocao_alvos::conferir_em(&casca, &token)),
            ("devolver", crate::promocao_alvos::devolver_em(&casca, &token)),
        ] {
            let erro = resultado.unwrap_err();
            assert!(erro.contains("não encontrado"), "{comando}: {erro}");
        }
        assert_eq!(listar_planos_em(&casca).unwrap(), serde_json::json!([]));
        assert!(!caminho_plano(&casca, &token).exists(), "leitura não grava plano");
        assert!(!casca.join(PASTA_PROMOCOES).exists(), "leitura não cria raiz de promoções");
        assert!(palco.join("materials").join("Aula.pdf").is_file(), "desfazer sem plano não apaga palco");
        assert_eq!(
            std::fs::read(pai.join("Calculo").join("materials").join("Aula.pdf")).unwrap(),
            b"aluno"
        );
        assert_eq!(std::fs::read(casca.join("estado.json")).unwrap(), estado_antes);

        // O caminho explícito de boot migra e grava o plano marcado como legado.
        assert_eq!(legado_em(&casca, &token).unwrap()["estado"], "migrado");
        assert!(caminho_plano(&casca, &token).is_file());
        assert_eq!(ler_plano_json(&casca, &token)["legado"], true);
        assert_eq!(plano_em(&casca, &token).unwrap().legado, true);
        assert!(palco.is_dir(), "legado_em só grava o plano, não limpa staging válido");
        assert_eq!(desfazer_em(&casca, &token), Ok(true));
        assert!(!palco.exists(), "rollback do plano legado limpa o palco");
        assert!(pai.join("Calculo").join("materials").join("Aula.pdf").is_file());
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn desfazer_fallback_de_legado_invalido_so_limpa_staging_seguro_e_preserva_destino() {
        for status in ["prepared", "committing"] {
            let casca = dir_temporario(&format!("desfazer-invalido-{status}"));
            let pai = casca.join("pai");
            std::fs::create_dir_all(pai.join("Calculo").join("materials")).unwrap();
            std::fs::write(
                pai.join("Calculo").join("materials").join("Aula.pdf"),
                b"aluno",
            )
            .unwrap();
            let token = "d1".repeat(12);
            let palco = pai.join(format!("{PREFIXO_PALCO}{token}"));
            std::fs::create_dir_all(palco.join("materials")).unwrap();
            std::fs::write(palco.join("materials").join("Aula.pdf"), b"palco").unwrap();
            let mut valor = plano_valido_json(&casca, &pai, &token);
            valor["status"] = serde_json::json!(status);
            valor["folderName"] = serde_json::json!("../fora");
            escrever_estado_legado(&casca, "s1", &valor);
            assert_eq!(desfazer_em(&casca, &token), Ok(true), "{status}");
            assert!(!palco.exists(), "{status}: palco guardado seguro sai");
            assert_eq!(
                std::fs::read(pai.join("Calculo").join("materials").join("Aula.pdf")).unwrap(),
                b"aluno",
                "{status}: pasta/material preservados"
            );
            assert!(!caminho_plano(&casca, &token).exists(), "{status}: fallback não grava plano");
            assert_eq!(legado_em(&casca, &token).unwrap()["estado"], "invalido");
            std::fs::remove_dir_all(&casca).ok();
        }

        // Sem plano nem legado: erro nomeado de não encontrado, sem criar nada.
        let casca = dir_temporario("desfazer-ausente");
        let token = "d2".repeat(12);
        let erro = desfazer_em(&casca, &token).unwrap_err();
        assert!(erro.contains("não encontrado"), "{erro}");
        assert!(!casca.join(PASTA_PROMOCOES).exists());
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn legado_retry_existente_limpa_palco_e_preserva_destino_material() {
        for status in ["prepared", "committing"] {
            let (casca, pai, token, _pasta, palco) =
                cena_legado_para_negativo(&format!("retry-{status}"), status, true, true);
            assert_eq!(legado_em(&casca, &token).unwrap()["estado"], "migrado");
            let caminho = caminho_plano(&casca, &token);
            let plano_salvo = ler_plano_json(&casca, &token);
            assert_eq!(plano_salvo["legado"], true, "{status}: plano migrado marcado");
            assert_eq!(plano_salvo["status"], status);
            let plano_antes = std::fs::read(&caminho).unwrap();

            assert_eq!(legado_em(&casca, &token).unwrap()["estado"], "existente");
            assert_eq!(std::fs::read(&caminho).unwrap(), plano_antes, "não sobrescreve");
            assert!(palco.join("materials").join("Aula.pdf").is_file());
            assert!(pai.join("Calculo").join("materials").join("Aula.pdf").is_file());

            assert_eq!(desfazer_em(&casca, &token), Ok(true), "{status}: retry limpa palco");
            assert!(!palco.exists(), "{status}: palco removido no retry existente");
            assert_eq!(
                std::fs::read(pai.join("Calculo").join("materials").join("Aula.pdf")).unwrap(),
                b"aluno",
                "{status}: destino/material preservados"
            );
            assert!(caminho.is_file(), "{status}: desfazer não apaga o plano");
            assert_eq!(desfazer_em(&casca, &token), Ok(true), "{status}: idempotente");
            let erro = crate::promocao_alvos::devolver_em(&casca, &token).unwrap_err();
            assert!(erro.contains("legado"), "{status}: devolver recusa legado: {erro}");
            assert!(pai.join("Calculo").join("materials").join("Aula.pdf").is_file());
            esquecer_em(&casca, &token).unwrap();
            assert!(!caminho.exists());
            std::fs::remove_dir_all(&casca).ok();
        }
    }

    #[test]
    fn legado_token_invalido_sem_candidato_e_ausente_e_com_candidato_invalido_limpa_so_seguro() {
        let casca = dir_temporario("legado-token-ausente");
        assert_eq!(
            legado_em(&casca, "../fora").unwrap()["estado"],
            "ausente",
            "token inválido sem candidato não vira inválido"
        );
        assert!(!casca.join(PASTA_PROMOCOES).exists());
        std::fs::remove_dir_all(&casca).ok();

        let casca = dir_temporario("legado-token-invalido-candidato");
        let pai = casca.join("pai");
        std::fs::create_dir_all(pai.join("Calculo").join("materials")).unwrap();
        std::fs::write(
            pai.join("Calculo").join("materials").join("Aula.pdf"),
            b"aluno",
        )
        .unwrap();
        let token_base = "e1".repeat(12);
        let palco = pai.join(format!("{PREFIXO_PALCO}invalido"));
        std::fs::create_dir_all(palco.join("materials")).unwrap();
        std::fs::write(palco.join("materials").join("Aula.pdf"), b"palco").unwrap();
        let mut valor = plano_valido_json(&casca, &pai, &token_base);
        valor["token"] = serde_json::json!("../fora");
        valor["stagingPath"] = serde_json::json!(palco.to_string_lossy().into_owned());
        escrever_estado_legado(&casca, "s1", &valor);
        assert_eq!(legado_em(&casca, "../fora").unwrap()["estado"], "invalido");
        assert!(!palco.exists(), "palco guardado seguro do token inválido sai");
        assert_eq!(
            std::fs::read(pai.join("Calculo").join("materials").join("Aula.pdf")).unwrap(),
            b"aluno"
        );
        assert!(!casca.join(PASTA_PROMOCOES).join(PASTA_PLANOS).exists());
        assert!(esquecer_em(&casca, "../fora").unwrap_err().contains("token"));
        std::fs::remove_dir_all(&casca).ok();
    }

}
