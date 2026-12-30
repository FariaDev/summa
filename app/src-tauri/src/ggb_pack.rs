//! Obtenção do pacote offline do GeoGebra (GGB-04): o `installPack` do
//! `geogebra-pack.cjs` da 1.5.3 no porte — baixa a URL fixada, confere
//! tamanho e SHA-256, extrai numa pasta vizinha e só então troca a
//! final, para uma queda no meio nunca deixar pacote pela metade.
//! Em tempo de execução o porte só lê o cache (`ggb::pack_instalado`),
//! como o host fiel (`readInstalledPack` em `geogebra-host.cjs`): quem
//! baixa é este fluxo, quando chamado — na fiel, só o `setup` pergunta
//! e baixa (`scripts/geogebra-offline.mjs`). O pin é o 5.4.938.0 da
//! B.4 (a URL 5-4-932-1 da 1.5.3 responde 404 hoje); os textos de erro
//! e de log são os da fiel, verbatim.

use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::io::{Cursor, Read};
use std::path::{Path, PathBuf};
use std::process::Command;

use crate::processo::externo;

/// URL oficial do zip da versão fixada (o `PACK.url` da fiel, no pin
/// corrente da B.4: mesmo host e mesmo modelo de nome).
pub const PACK_URL: &str =
    "https://download.geogebra.org/installers/5.4/geogebra-math-apps-bundle-5-4-938-0.zip";
/// Tamanho do zip oficial da versão fixada, medido no download da
/// prova da B.4 (o `PACK.bytes` da fiel era 33454039 para a 932.1).
pub const PACK_BYTES: u64 = 33_443_047;

/// O pacote fixado esperado: versão, URL, hash e tamanho com que o
/// download é conferido (o `PACK` congelado do `geogebra-pack.cjs`).
pub struct PacoteEsperado<'a> {
    /// Versão fixada (`PACK.version`).
    pub version: &'a str,
    /// URL oficial do zip (`PACK.url`).
    pub url: &'a str,
    /// SHA-256 do zip (`PACK.sha256`).
    pub sha256: &'a str,
    /// Tamanho do zip em bytes (`PACK.bytes`).
    pub bytes: u64,
}

/// O pacote fixado do porte: o pin 5.4.938.0 da B.4.
pub const PACK_ESPERADO: PacoteEsperado<'static> = PacoteEsperado {
    version: crate::ggb::PACK_VERSION,
    url: PACK_URL,
    sha256: crate::ggb::PACK_SHA256,
    bytes: PACK_BYTES,
};

/// SHA-256 em hex minúsculo (o `createHash('sha256').digest('hex')`).
pub(crate) fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

/// Confere tamanho e SHA-256 do zip baixado (o `verifyZip` da fiel):
/// devolve o hash conferido ou a recusa com o recebido e o esperado.
pub fn verificar_zip(zip: &[u8], esperado: &PacoteEsperado) -> Result<String, String> {
    let sha256 = sha256_hex(zip);
    if zip.len() as u64 != esperado.bytes || sha256 != esperado.sha256 {
        return Err(format!(
            "Pacote do GeoGebra não confere: recebido {} bytes, sha256 {sha256}; \
             esperado {} bytes, sha256 {}.",
            zip.len(),
            esperado.bytes,
            esperado.sha256
        ));
    }
    Ok(sha256)
}

/// O texto da recusa de download por status (o `fetchZipBuffer` da
/// fiel lança este erro quando a resposta não é 200).
pub fn mensagem_recusa_download(url: &str, status: u16) -> String {
    format!("Download recusado: {url} respondeu {status}; esperado 200.")
}

/// Tabela do CRC-32 do zip (a constante `CRC_TABLE` do `zipkit.cjs`).
fn tabela_crc() -> [u32; 256] {
    let mut tabela = [0u32; 256];
    for (n, entrada) in tabela.iter_mut().enumerate() {
        let mut c = n as u32;
        for _ in 0..8 {
            c = if c & 1 != 0 { 0xedb8_8320 ^ (c >> 1) } else { c >> 1 };
        }
        *entrada = c;
    }
    tabela
}

/// CRC-32 dos dados extraídos (o `crc32` do `zipkit.cjs`).
fn crc32_dados(dados: &[u8], tabela: &[u32; 256]) -> u32 {
    let mut crc = 0xffff_ffffu32;
    for byte in dados {
        crc = tabela[((crc ^ u32::from(*byte)) & 0xff) as usize] ^ (crc >> 8);
    }
    crc ^ 0xffff_ffff
}

/// Caminho relativo em forma portátil, ou `None` quando é perigoso
/// (o `safeRelPath` do `zipkit.cjs`): absoluto, com `..`, com unidade
/// de disco, com byte nulo, vazio, longo demais ou componente vazio.
fn caminho_seguro(nome: &str) -> Option<String> {
    let raw = nome.replace('\\', "/");
    if raw.is_empty() || raw.chars().count() > 1024 || raw.contains('\0') {
        return None;
    }
    let bytes = raw.as_bytes();
    if bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' {
        return None;
    }
    if raw.starts_with('/') {
        return None;
    }
    let mut colapsado = String::with_capacity(raw.len());
    for trecho in raw.split('/') {
        if !trecho.is_empty() {
            if !colapsado.is_empty() {
                colapsado.push('/');
            }
            colapsado.push_str(trecho);
        }
    }
    let norm = colapsado.strip_prefix("./").unwrap_or(&colapsado);
    if norm.is_empty()
        || norm
            .split('/')
            .any(|parte| parte.is_empty() || parte == "." || parte == "..")
    {
        return None;
    }
    Some(norm.to_string())
}

/// Baixa, confere o hash, extrai numa pasta vizinha e só então troca a
/// pasta final (o `installPack` da fiel, com a busca e a extração por
/// parâmetro como lá). Devolve a versão instalada. O comando de
/// produção baixa com o reqwest assíncrono e entra direto no miolo
/// (`instalar_pack_baixado`); esta entrada síncrona é a costura que
/// os testes exercitam com fakes nomeados, como na fiel.
#[allow(dead_code)]
pub fn instalar_pack(
    dir: &Path,
    esperado: &PacoteEsperado,
    buscar: &dyn Fn(&str) -> Result<Vec<u8>, String>,
    extrair: &dyn Fn(&Path, &Path) -> Result<(), String>,
    registrar: &dyn Fn(&str),
) -> Result<String, String> {
    registrar(&format!(
        "Baixando o GeoGebra {} de {}…",
        esperado.version, esperado.url
    ));
    let zip = buscar(esperado.url)?;
    instalar_pack_baixado(dir, esperado, &zip, extrair, registrar)
}

/// O miolo do `installPack` com o zip já baixado em memória: confere,
/// extrai na pasta vizinha `.parte-<pid>`, grava o `pack.json` e só
/// então troca a pasta final; a pasta vizinha sai sempre no fim.
fn instalar_pack_baixado(
    dir: &Path,
    esperado: &PacoteEsperado,
    zip: &[u8],
    extrair: &dyn Fn(&Path, &Path) -> Result<(), String>,
    registrar: &dyn Fn(&str),
) -> Result<String, String> {
    let sha256 = verificar_zip(zip, esperado)?;
    let staging = PathBuf::from(format!("{}.parte-{}", dir.display(), std::process::id()));
    let resultado = instalar_em_staging(dir, esperado, zip, &sha256, &staging, extrair, registrar);
    let _ = std::fs::remove_dir_all(&staging);
    resultado.map(|()| esperado.version.to_string())
}

/// Os passos dentro da pasta vizinha: escrever o zip, extrair, exigir
/// a entrada, gravar o `pack.json` e trocar a pasta final pela vizinha.
fn instalar_em_staging(
    dir: &Path,
    esperado: &PacoteEsperado,
    zip: &[u8],
    sha256: &str,
    staging: &Path,
    extrair: &dyn Fn(&Path, &Path) -> Result<(), String>,
    registrar: &dyn Fn(&str),
) -> Result<(), String> {
    let _ = std::fs::remove_dir_all(staging);
    std::fs::create_dir_all(staging)
        .map_err(|erro| format!("pasta temporária do pacote não criada: {erro}"))?;
    let zip_file = staging.join("pacote.zip");
    std::fs::write(&zip_file, zip)
        .map_err(|erro| format!("pacote do GeoGebra não escrito em {}: {erro}", zip_file.display()))?;
    let unpacked = staging.join("conteudo");
    std::fs::create_dir_all(&unpacked)
        .map_err(|erro| format!("pasta do pacote não criada: {erro}"))?;
    registrar("Hash conferido. Extraindo…");
    extrair(&zip_file, &unpacked)?;
    if !unpacked.join(crate::ggb::PACK_ENTRY).is_file() {
        return Err(format!(
            "O pacote extraído não tem {}; esperado o Math Apps Bundle {}.",
            crate::ggb::PACK_ENTRY,
            esperado.version
        ));
    }
    std::fs::write(unpacked.join("pack.json"), conteudo_pack_json(esperado, sha256))
        .map_err(|erro| format!("pack.json do pacote não escrito: {erro}"))?;
    trocar_pasta_final(dir, &unpacked)
}

/// Põe a pasta nova no lugar da final (a pasta-mãe é criada se ainda não
/// existir). A anterior só é apagada depois: se a troca falhar, ela volta.
fn trocar_pasta_final(dir: &Path, unpacked: &Path) -> Result<(), String> {
    if let Some(pai) = dir.parent() {
        std::fs::create_dir_all(pai)
            .map_err(|erro| format!("pasta-mãe do pacote não criada: {erro}"))?;
    }
    let mut nome = dir.file_name().unwrap_or_default().to_os_string();
    nome.push(".anterior");
    let anterior = dir.with_file_name(nome);
    let havia = dir.exists();
    if havia {
        let _ = std::fs::remove_dir_all(&anterior);
        crate::config::renomear_com_retry(dir, &anterior)
            .map_err(|erro| format!("pacote anterior do GeoGebra não saiu de {}: {erro}", dir.display()))?;
    }
    if let Err(erro) = crate::config::renomear_com_retry(unpacked, dir) {
        if havia {
            let _ = crate::config::renomear_com_retry(&anterior, dir);
        }
        return Err(format!("pacote do GeoGebra não instalado em {}: {erro}", dir.display()));
    }
    let _ = std::fs::remove_dir_all(&anterior);
    Ok(())
}

/// O `pack.json` gravado na instalação (mesma forma do `installPack`
/// fiel: versão, hash e URL, um espaço de recuo, quebra de linha).
fn conteudo_pack_json(esperado: &PacoteEsperado, sha256: &str) -> String {
    let versao = serde_json::to_string(esperado.version).expect("texto simples serializa");
    let soma = serde_json::to_string(sha256).expect("texto simples serializa");
    let url = serde_json::to_string(esperado.url).expect("texto simples serializa");
    format!("{{\n \"version\": {versao},\n \"sha256\": {soma},\n \"url\": {url}\n}}\n")
}

/// Tetos do leitor de zip (os `DEFAULT_LIMITS` do `zipkit.cjs` da
/// fiel): entradas, bytes por entrada, bytes totais e razão de
/// compressão que barram zip bomb.
const MAX_ENTRADAS: usize = 20_000;
const MAX_ENTRADA_BYTES: u64 = 256 * 1024 * 1024;
const MAX_TOTAL_BYTES: u64 = 2 * 1024 * 1024 * 1024;
const MAX_ZIP_BYTES: usize = 2 * 1024 * 1024 * 1024;
const MAX_RAZAO: u64 = 1000;

/// O `tar` do sistema lê zip? (o `systemTarReadsZip` da fiel: bsdtar
/// lê zip no macOS e no Windows 10+; o GNU tar do Linux, não).
pub fn sistema_tar_le_zip() -> bool {
    let Ok(saida) = externo(&mut Command::new("tar")).arg("--version").output() else {
        return false;
    };
    if !saida.status.success() {
        return false;
    }
    let texto = format!(
        "{}{}",
        String::from_utf8_lossy(&saida.stdout),
        String::from_utf8_lossy(&saida.stderr)
    )
    .to_lowercase();
    texto.contains("bsdtar") || texto.contains("libarchive")
}

/// Extrai o pacote de produção: bsdtar quando existe (macOS/Windows
/// como na fiel), o leitor de zip do app nos demais (o
/// `extractZipPackage` do `geogebra-pack.cjs`).
pub fn extrair_zip_pacote(zip_file: &Path, dest: &Path) -> Result<(), String> {
    if sistema_tar_le_zip() {
        return extrair_com_tar(zip_file, dest);
    }
    extrair_com_leitor_zip(zip_file, dest)
}

/// Extrai com o `tar` do sistema (o `extractWithTar` da fiel), com a
/// recusa nomeada pela causa recebida e o formato esperado.
fn extrair_com_tar(zip_file: &Path, dest: &Path) -> Result<(), String> {
    let recusa = |causa: String| {
        Err(format!(
            "Não foi possível extrair o pacote com o tar do sistema ({causa})."
        ))
    };
    match externo(&mut Command::new("tar"))
        .arg("-xf")
        .arg(zip_file)
        .arg("-C")
        .arg(dest)
        .output()
    {
        Ok(saida) if saida.status.success() => Ok(()),
        Ok(saida) => {
            let stderr = String::from_utf8_lossy(&saida.stderr);
            let causa = stderr.trim();
            if causa.is_empty() {
                recusa(causa_status(&saida))
            } else {
                recusa(causa.to_string())
            }
        }
        Err(erro) => recusa(erro.to_string()),
    }
}

/// A causa de reserva do `tar` (o `'status '+run.status` da fiel).
fn causa_status(saida: &std::process::Output) -> String {
    format!("status {}", saida.status.code().unwrap_or(-1))
}

/// Extrai o pacote com o leitor de zip do app (o
/// `extractWithZipReader` da fiel), com a recusa nomeada pelo motivo
/// da fiel e o formato esperado.
pub fn extrair_com_leitor_zip(zip_file: &Path, dest: &Path) -> Result<(), String> {
    extrair_com_leitor_zip_motivo(zip_file, dest).map_err(|motivo| {
        format!(
            "Não foi possível extrair o pacote com o leitor de zip ({motivo}); \
             esperado um zip válido do Math Apps Bundle."
        )
    })
}

/// Lê e valida todas as entradas antes de escrever qualquer uma (o
/// `readZip` do `zipkit.cjs`: CRC conferido, tetos, recusa de caminho
/// suspeito, link simbólico e entrada repetida antes da escrita).
fn extrair_com_leitor_zip_motivo(zip_file: &Path, dest: &Path) -> Result<(), String> {
    let bytes = std::fs::read(zip_file).map_err(|erro| erro.to_string())?;
    if bytes.len() > MAX_ZIP_BYTES {
        return Err("zip grande demais".to_string());
    }
    let mut arquivo =
        zip::ZipArchive::new(Cursor::new(bytes)).map_err(|erro| erro.to_string())?;
    if arquivo.len() > MAX_ENTRADAS {
        return Err(format!("zip com entradas demais ({})", arquivo.len()));
    }
    // A crate indexa por nome e colapsa duplicatas cruas no mapa (só
    // sobra o booleano): recuso aqui sem o nome, como o `readZip`
    // recusaria com ele; duplicatas só de forma normalizada (a//b e
    // a/b) a crate mantém separadas e o laço abaixo nomeia.
    if arquivo.has_duplicate_names() {
        return Err("zip com entrada repetida".to_string());
    }
    let tabela = tabela_crc();
    let mut saidas: Vec<(String, Vec<u8>)> = Vec::new();
    let mut vistos: HashSet<String> = HashSet::new();
    let mut total: u64 = 0;
    for indice in 0..arquivo.len() {
        let Some((nome, dados)) = ler_entrada_validada(&mut arquivo, indice, &tabela)? else {
            continue;
        };
        if !vistos.insert(nome.clone()) {
            return Err(format!("zip com entrada repetida: {nome}"));
        }
        total += dados.len() as u64;
        if total > MAX_TOTAL_BYTES {
            return Err("zip grande demais depois de descompactar".to_string());
        }
        saidas.push((nome, dados));
    }
    escrever_entradas(&saidas, dest)
}

/// Uma entrada lida e validada (ou pulada, se for diretório explícito,
/// como no `readZip` fiel): nome seguro, tetos, tamanho e CRC.
fn ler_entrada_validada(
    arquivo: &mut zip::ZipArchive<Cursor<Vec<u8>>>,
    indice: usize,
    tabela: &[u32; 256],
) -> Result<Option<(String, Vec<u8>)>, String> {
    let mut entrada = arquivo.by_index(indice).map_err(|erro| erro.to_string())?;
    let nome_bruto = entrada
        .name()
        .map_err(|erro| format!("zip corrompido (entrada {indice}): {erro}"))?
        .into_owned();
    if nome_bruto.ends_with('/') {
        return Ok(None);
    }
    // Como no `readZip` fiel: os bits crus do modo POSIX (attrs externos
    // altos), sem depender do byte de sistema que fez o zip.
    let modo_posix = entrada.external_attributes() >> 16;
    if modo_posix & 0xf000 == 0xa000 {
        return Err(format!("zip com link simbólico: {nome_bruto}"));
    }
    let nome = caminho_seguro(&nome_bruto).ok_or_else(|| {
        format!("zip com caminho suspeito (entrada {indice}): {nome_bruto}")
    })?;
    if entrada.size() > MAX_ENTRADA_BYTES {
        return Err(format!("entrada grande demais: {nome}"));
    }
    if entrada.size() > 0
        && entrada.compressed_size() > 0
        && entrada.size() / entrada.compressed_size() > MAX_RAZAO
    {
        return Err(format!("razão de compressão suspeita em {nome}"));
    }
    let crc_esperado = entrada.crc32();
    let tamanho = entrada.size();
    let mut dados = Vec::new();
    entrada
        .read_to_end(&mut dados)
        .map_err(|erro| format!("zip corrompido (leitura de {nome}): {erro}"))?;
    if dados.len() as u64 != tamanho {
        return Err(format!("zip corrompido (tamanho de {nome})"));
    }
    if crc32_dados(&dados, tabela) != crc_esperado {
        return Err(format!("zip corrompido (CRC de {nome})"));
    }
    Ok(Some((nome, dados)))
}

/// Escreve as entradas validadas sob o destino (o `joinUnder` da fiel
/// espelhado pelo `caminho_seguro` de cada nome).
fn escrever_entradas(saidas: &[(String, Vec<u8>)], dest: &Path) -> Result<(), String> {
    for (nome, dados) in saidas {
        let alvo = dest.join(nome);
        if let Some(pai) = alvo.parent() {
            std::fs::create_dir_all(pai).map_err(|erro| erro.to_string())?;
        }
        std::fs::write(&alvo, dados).map_err(|erro| erro.to_string())?;
    }
    Ok(())
}

/// Baixa o pacote fixado e instala, com os logs fiéis (o miolo de
/// produção do `installPack`, compartilhado pelo comando da casca e
/// pela oferta de consentimento de `ggb_consentimento.rs`): devolve a
/// versão instalada; a recusa volta com o texto fiel.
pub async fn instalar_pack_producao(
    dir: &Path,
    registrar: &(dyn Fn(&str) + Send + Sync),
) -> Result<String, String> {
    crate::garantir_provedor_rustls();
    registrar(&format!(
        "Baixando o GeoGebra {} de {}…",
        PACK_ESPERADO.version, PACK_ESPERADO.url
    ));
    let cliente = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(300))
        .user_agent("Summa")
        .build()
        .map_err(|erro| erro.to_string())?;
    let mut resposta = cliente
        .get(PACK_ESPERADO.url)
        .send()
        .await
        .map_err(|erro| erro.to_string())?;
    if !resposta.status().is_success() {
        return Err(mensagem_recusa_download(
            PACK_ESPERADO.url,
            resposta.status().as_u16(),
        ));
    }
    // O zip inteiro em memória, como o `fetchZipBuffer` da fiel (33 MB);
    // a conferência de tamanho e hash é a do `verifyZip`, logo depois.
    let mut zip: Vec<u8> = Vec::new();
    while let Some(parte) = resposta.chunk().await.map_err(|erro| erro.to_string())? {
        zip.extend_from_slice(&parte);
    }
    instalar_pack_baixado(dir, &PACK_ESPERADO, &zip, &extrair_zip_pacote, registrar)
}

/// Apaga o pacote baixado (o `removePack` de `geogebra-pack.cjs:146`:
/// `fs.rmSync(dir, {recursive: true, force: true})`): a pasta inteira
/// some, sem erro se já não existe; arquivo ou link no lugar também é
/// removido, como o `rmSync` fiel.
pub fn remover_pack(dir: &Path) -> Result<(), String> {
    let meta = match std::fs::symlink_metadata(dir) {
        Ok(meta) => meta,
        Err(erro) if erro.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(erro) => return Err(format!("{}: {erro}", dir.display())),
    };
    let resultado = if meta.is_dir() {
        std::fs::remove_dir_all(dir)
    } else {
        std::fs::remove_file(dir)
    };
    resultado.map_err(|erro| format!("{}: {erro}", dir.display()))
}

/// Instala o pacote offline do GeoGebra quando chamado (o passo do
/// `setup` fiel, `offerGeogebraOffline`, sem a pergunta de terminal:
/// lá quem chama pergunta antes; aqui quem chama é código da casca —
/// a oferta com pergunta mora em `ggb_consentimento.rs`).
/// `"already"` sem baixar quando o cache já confere, `"installed"`
/// depois da troca; a falha volta com o texto fiel da recusa.
#[tauri::command]
pub async fn casca_ggb_pack_instalar() -> Result<String, String> {
    let dir = crate::ggb::diretorio_do_pack();
    if crate::ggb::pack_instalado(&dir) {
        return Ok("already".to_string());
    }
    let registrar = |linha: &str| diag!("[ggb-pack] {linha}");
    instalar_pack_producao(&dir, &registrar)
        .await
        .map(|_| "installed".to_string())
}

#[cfg(test)]
#[path = "ggb_pack_testes.rs"]
pub(crate) mod testes_ggb_pack;
