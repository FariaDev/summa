// B.11 R3: primitivas ZIP/CRC/SHA-256 confinadas do backup/share, fiéis a
// zipkit.cjs + backup-files.cjs da Summa 1.5.3. Erros em pt-BR do locale
// fiel (mesmo padrão de estudo.rs); limites e ordem de conferência iguais.

use std::fs::File;
use std::io::Read;
use std::path::{Component, Path, PathBuf};

pub type ResultadoZip<T> = Result<T, String>;

const CRC_TABLE: [u32; 256] = {
    let mut table = [0u32; 256];
    let mut n = 0usize;
    while n < 256 {
        let mut c = n as u32;
        let mut k = 0;
        while k < 8 {
            c = if c & 1 != 0 { 0xedb88320 ^ (c >> 1) } else { c >> 1 };
            k += 1;
        }
        table[n] = c;
        n += 1;
    }
    table
};

pub fn crc32(dados: &[u8]) -> u32 {
    let mut c: u32 = 0xffff_ffff;
    for &byte in dados {
        c = CRC_TABLE[((c ^ byte as u32) & 0xff) as usize] ^ (c >> 8);
    }
    c ^ 0xffff_ffff
}

// --- SHA-256 incremental (arquivo grande em streaming, sem Buffer inteiro) ---

const SHA_K: [u32; 64] = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

pub struct Sha256 {
    estado: [u32; 8],
    bloco: [u8; 64],
    no_bloco: usize,
    total: u64,
}

impl Sha256 {
    pub fn new() -> Self {
        Self {
            estado: [
                0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
            ],
            bloco: [0u8; 64],
            no_bloco: 0,
            total: 0,
        }
    }

    pub fn update(&mut self, mut dados: &[u8]) {
        self.total = self.total.wrapping_add(dados.len() as u64);
        if self.no_bloco > 0 {
            let pegar = (64 - self.no_bloco).min(dados.len());
            self.bloco[self.no_bloco..self.no_bloco + pegar].copy_from_slice(&dados[..pegar]);
            self.no_bloco += pegar;
            dados = &dados[pegar..];
            if self.no_bloco == 64 {
                let bloco = self.bloco;
                self.comprimir(&bloco);
                self.no_bloco = 0;
            }
        }
        while dados.len() >= 64 {
            let mut bloco = [0u8; 64];
            bloco.copy_from_slice(&dados[..64]);
            self.comprimir(&bloco);
            dados = &dados[64..];
        }
        if !dados.is_empty() {
            self.bloco[..dados.len()].copy_from_slice(dados);
            self.no_bloco = dados.len();
        }
    }

    fn comprimir(&mut self, bloco: &[u8; 64]) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([bloco[i * 4], bloco[i * 4 + 1], bloco[i * 4 + 2], bloco[i * 4 + 3]]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
        }
        let (mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut h) = (
            self.estado[0], self.estado[1], self.estado[2], self.estado[3], self.estado[4],
            self.estado[5], self.estado[6], self.estado[7],
        );
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let t1 = h.wrapping_add(s1).wrapping_add(ch).wrapping_add(SHA_K[i]).wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let t2 = s0.wrapping_add(maj);
            h = g;
            g = f;
            f = e;
            e = d.wrapping_add(t1);
            d = c;
            c = b;
            b = a;
            a = t1.wrapping_add(t2);
        }
        for (i, v) in [a, b, c, d, e, f, g, h].iter().enumerate() {
            self.estado[i] = self.estado[i].wrapping_add(*v);
        }
    }

    pub fn finalizar(mut self) -> String {
        let bits = self.total.wrapping_mul(8);
        self.update(&[0x80]);
        while self.no_bloco != 56 {
            self.update(&[0]);
        }
        // O comprimento entra sem contar no total: escreve direto no bloco.
        self.bloco[56..64].copy_from_slice(&bits.to_be_bytes());
        let bloco = self.bloco;
        self.comprimir(&bloco);
        self.estado.iter().map(|v| format!("{v:08x}")).collect()
    }
}

pub fn sha256_hex(dados: &[u8]) -> String {
    let mut h = Sha256::new();
    h.update(dados);
    h.finalizar()
}

/// Hash + tamanho em streaming (PDF de 200 MB não vira Vec inteiro de uma vez
/// só para o hash; a cópia usa `std::fs::copy`).
pub fn hash_arquivo(caminho: &Path) -> ResultadoZip<(String, u64)> {
    hash_arquivo_com(caminho, |_| {})
}

/// `hash_arquivo` que conta os bytes lidos, para quem mostra progresso.
pub fn hash_arquivo_com(caminho: &Path, avancar: impl Fn(u64)) -> ResultadoZip<(String, u64)> {
    let mut arquivo = File::open(caminho)
        .map_err(|e| format!("não foi possível ler {}: {e}", caminho.display()))?;
    let mut hash = Sha256::new();
    let mut total: u64 = 0;
    let mut buf = [0u8; 65536];
    loop {
        let lido = arquivo
            .read(&mut buf)
            .map_err(|e| format!("não foi possível ler {}: {e}", caminho.display()))?;
        if lido == 0 {
            break;
        }
        hash.update(&buf[..lido]);
        total += lido as u64;
        avancar(lido as u64);
    }
    Ok((hash.finalizar(), total))
}

// --- caminhos seguros (zipkit.cjs fiel) ---

pub const MAX_PATH_CHARS: usize = 1024;

pub fn safe_rel_path(nome: &str) -> Option<String> {
    let bruto = nome.replace('\\', "/");
    if bruto.is_empty() || bruto.chars().count() > MAX_PATH_CHARS {
        return None;
    }
    if bruto.contains('\0') {
        return None;
    }
    let bytes = bruto.as_bytes();
    if bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' {
        return None;
    }
    if bruto.starts_with('/') {
        return None;
    }
    let mut norm = String::new();
    let mut ultimo_barra = false;
    for ch in bruto.chars() {
        if ch == '/' {
            if ultimo_barra {
                continue;
            }
            ultimo_barra = true;
        } else {
            ultimo_barra = false;
        }
        norm.push(ch);
    }
    let norm = norm.strip_prefix("./").unwrap_or(&norm).to_string();
    if norm.is_empty() {
        return None;
    }
    let partes: Vec<&str> = norm.split('/').collect();
    if partes.iter().any(|p| p.is_empty() || *p == "." || *p == "..") {
        return None;
    }
    Some(partes.join("/"))
}

pub fn assert_safe_path(nome: &str, contexto: &str) -> ResultadoZip<String> {
    safe_rel_path(nome).ok_or_else(|| {
        format!("zip com caminho suspeito ({contexto}): {nome}")
    })
}

pub fn join_under(raiz: &Path, rel: &str) -> ResultadoZip<PathBuf> {
    let norm = assert_safe_path(rel, "destino")?;
    let mut alvo = raiz.to_path_buf();
    for parte in norm.split('/') {
        alvo.push(parte);
    }
    // Confere componentes: nenhum `..`/raiz escapou da raiz.
    let raiz_norm: PathBuf = raiz.components().collect();
    if !alvo.starts_with(&raiz_norm) {
        return Err(format!("zip com caminho fora da raiz: {rel}"));
    }
    if alvo.components().any(|c| matches!(c, Component::ParentDir)) {
        return Err(format!("zip com caminho fora da raiz: {rel}"));
    }
    Ok(alvo)
}

// --- leitura/escrita de zip ---

#[derive(Clone, Copy)]
pub struct LimitesZip {
    pub max_entradas: usize,
    pub max_entrada_bytes: u64,
    pub max_total_bytes: u64,
    pub max_razao: u64,
    pub max_zip_bytes: u64,
}

impl Default for LimitesZip {
    fn default() -> Self {
        Self {
            max_entradas: 20000,
            max_entrada_bytes: 256 * 1024 * 1024,
            max_total_bytes: 2 * 1024 * 1024 * 1024,
            max_razao: 1000,
            max_zip_bytes: 2 * 1024 * 1024 * 1024,
        }
    }
}

pub struct EntradaZip {
    pub nome: String,
    pub dados: Vec<u8>,
}

fn u16le(b: &[u8], at: usize) -> u16 {
    u16::from_le_bytes([b[at], b[at + 1]])
}
fn u32le(b: &[u8], at: usize) -> u32 {
    u32::from_le_bytes([b[at], b[at + 1], b[at + 2], b[at + 3]])
}

pub fn ler_zip(buffer: &[u8], limites: &LimitesZip) -> ResultadoZip<Vec<EntradaZip>> {
    if buffer.len() as u64 > limites.max_zip_bytes {
        return Err("zip grande demais".to_string());
    }
    let inicio_busca = buffer.len().saturating_sub(66000);
    let mut fim: Option<usize> = None;
    if buffer.len() >= 22 {
        let mut at = buffer.len() - 22;
        loop {
            if u32le(buffer, at) == 0x0605_4b50 {
                fim = Some(at);
                break;
            }
            if at == inicio_busca {
                break;
            }
            at -= 1;
        }
    }
    let fim = fim.ok_or_else(|| "zip sem diretório central".to_string())?;
    let count = u16le(buffer, fim + 10) as usize;
    let cd_offset = u32le(buffer, fim + 16) as usize;
    if count > limites.max_entradas {
        return Err(format!("zip com entradas demais ({count})"));
    }
    if cd_offset >= buffer.len() {
        return Err("zip corrompido (diretório central fora do arquivo)".to_string());
    }
    let mut entradas: Vec<EntradaZip> = Vec::new();
    let mut vistos: Vec<String> = Vec::new();
    let mut total: u64 = 0;
    let mut pos = cd_offset;
    for indice in 0..count {
        if pos + 46 > buffer.len() || u32le(buffer, pos) != 0x0201_4b50 {
            return Err(format!("zip corrompido (entrada {indice})"));
        }
        let metodo = u16le(buffer, pos + 10);
        let crc = u32le(buffer, pos + 16);
        let comprimido = u32le(buffer, pos + 20) as usize;
        let tamanho = u32le(buffer, pos + 24) as u64;
        let nome_len = u16le(buffer, pos + 28) as usize;
        let extra_len = u16le(buffer, pos + 30) as usize;
        let comentario_len = u16le(buffer, pos + 32) as usize;
        let externo = u32le(buffer, pos + 38);
        let local_em = u32le(buffer, pos + 42) as usize;
        let nome_fim = pos + 46 + nome_len;
        if nome_fim > buffer.len() {
            return Err(format!("zip corrompido (entrada {indice})"));
        }
        let nome = String::from_utf8_lossy(&buffer[pos + 46..nome_fim]).into_owned();
        pos += 46 + nome_len + extra_len + comentario_len;
        if nome.ends_with('/') {
            continue;
        }
        let modo_posix = (externo >> 16) & 0xffff;
        if (modo_posix & 0xf000) == 0xa000 {
            return Err(format!("zip com link simbólico: {nome}"));
        }
        let norm = assert_safe_path(&nome, &format!("entrada {indice}"))?;
        if vistos.contains(&norm) {
            return Err(format!("zip com entrada repetida: {norm}"));
        }
        vistos.push(norm.clone());
        if local_em + 30 > buffer.len() || u32le(buffer, local_em) != 0x0403_4b50 {
            return Err(format!("zip corrompido (cabeçalho de {norm})"));
        }
        let nome_local_len = u16le(buffer, local_em + 26) as usize;
        let extra_local_len = u16le(buffer, local_em + 28) as usize;
        let comprimido_local = u32le(buffer, local_em + 18) as usize;
        let dados_em = local_em + 30 + nome_local_len + extra_local_len;
        if dados_em + comprimido_local > buffer.len() {
            return Err(format!("zip corrompido (conteúdo de {norm})"));
        }
        if tamanho > limites.max_entrada_bytes {
            return Err(format!("entrada grande demais: {norm}"));
        }
        if comprimido != comprimido_local {
            return Err(format!("zip inconsistente (tamanho comprimido de {norm})"));
        }
        if tamanho > 0 && comprimido_local > 0 && tamanho / comprimido_local as u64 > limites.max_razao {
            return Err(format!("razão de compressão suspeita em {norm}"));
        }
        let bruto = &buffer[dados_em..dados_em + comprimido_local];
        let dados: Vec<u8> = if metodo == 0 {
            bruto.to_vec()
        } else if metodo == 8 {
            use std::io::Read as _;
            let mut dec = flate2::read::DeflateDecoder::new(bruto);
            let mut saida = Vec::new();
            let teto = tamanho.saturating_add(1).min(usize::MAX as u64) as usize;
            match dec.by_ref().take(teto as u64).read_to_end(&mut saida) {
                Ok(_) => {
                    if saida.len() as u64 > tamanho {
                        return Err(format!("zip corrompido (tamanho de {norm})"));
                    }
                    saida
                }
                Err(e) => {
                    return Err(format!("zip corrompido (inflate de {norm}): {e}"));
                }
            }
        } else {
            return Err(format!("zip com método de compressão não suportado ({metodo}) em {norm}"));
        };
        if dados.len() as u64 != tamanho {
            return Err(format!("zip corrompido (tamanho de {norm})"));
        }
        if crc32(&dados) != crc {
            return Err(format!("zip corrompido (CRC de {norm})"));
        }
        total += dados.len() as u64;
        if total > limites.max_total_bytes {
            return Err("zip grande demais depois de descompactar".to_string());
        }
        entradas.push(EntradaZip { nome: norm, dados });
    }
    Ok(entradas)
}

fn empurrar_u16(v: &mut Vec<u8>, x: u16) {
    v.extend_from_slice(&x.to_le_bytes());
}
fn empurrar_u32(v: &mut Vec<u8>, x: u32) {
    v.extend_from_slice(&x.to_le_bytes());
}

/// Escreve zip: store por padrão, deflate opcional (zipkit fiel). Ordem das
/// entradas preservada; nomes passam por `assert_safe_path`.
pub fn gravar_zip(entradas: &[(String, Vec<u8>)], deflate: bool) -> ResultadoZip<Vec<u8>> {
    use std::io::Write as _;
    let mut locais: Vec<u8> = Vec::new();
    let mut centrais: Vec<u8> = Vec::new();
    let mut deslocamento: u32 = 0;
    let mut vistos: Vec<String> = Vec::new();
    for (nome, dados) in entradas {
        let norm = assert_safe_path(nome, "saída")?;
        if vistos.contains(&norm) {
            return Err(format!("zip com entrada repetida: {norm}"));
        }
        vistos.push(norm.clone());
        let corpo: Vec<u8> = if deflate {
            let mut enc = flate2::write::DeflateEncoder::new(Vec::new(), flate2::Compression::default());
            enc.write_all(dados)
                .map_err(|e| format!("zip corrompido (inflate de {norm}): {e}"))?;
            enc.finish()
                .map_err(|e| format!("zip corrompido (inflate de {norm}): {e}"))?
        } else {
            dados.clone()
        };
        let metodo: u16 = if deflate { 8 } else { 0 };
        let crc = crc32(dados);
        let nome_bytes = norm.as_bytes();
        let mut local: Vec<u8> = Vec::with_capacity(30);
        empurrar_u32(&mut local, 0x0403_4b50);
        empurrar_u16(&mut local, 20);
        empurrar_u16(&mut local, 0);
        empurrar_u16(&mut local, metodo);
        empurrar_u16(&mut local, 0);
        empurrar_u16(&mut local, 0);
        empurrar_u32(&mut local, crc);
        empurrar_u32(&mut local, corpo.len() as u32);
        empurrar_u32(&mut local, dados.len() as u32);
        empurrar_u16(&mut local, nome_bytes.len() as u16);
        empurrar_u16(&mut local, 0);
        let mut central: Vec<u8> = Vec::with_capacity(46);
        empurrar_u32(&mut central, 0x0201_4b50);
        empurrar_u16(&mut central, 20);
        empurrar_u16(&mut central, 20);
        empurrar_u16(&mut central, 0);
        empurrar_u16(&mut central, metodo);
        empurrar_u16(&mut central, 0);
        empurrar_u16(&mut central, 0);
        empurrar_u32(&mut central, crc);
        empurrar_u32(&mut central, corpo.len() as u32);
        empurrar_u32(&mut central, dados.len() as u32);
        empurrar_u16(&mut central, nome_bytes.len() as u16);
        empurrar_u16(&mut central, 0);
        empurrar_u16(&mut central, 0);
        empurrar_u16(&mut central, 0);
        empurrar_u16(&mut central, 0);
        empurrar_u32(&mut central, 0);
        empurrar_u32(&mut central, deslocamento);
        locais.extend_from_slice(&local);
        locais.extend_from_slice(nome_bytes);
        locais.extend_from_slice(&corpo);
        centrais.extend_from_slice(&central);
        centrais.extend_from_slice(nome_bytes);
        deslocamento += (local.len() + nome_bytes.len() + corpo.len()) as u32;
    }
    if vistos.len() > 65535 {
        return Err("zip com entradas demais para o formato".to_string());
    }
    let mut saida = locais;
    let inicio_central = saida.len() as u32;
    saida.extend_from_slice(&centrais);
    let mut eocd: Vec<u8> = Vec::with_capacity(22);
    empurrar_u32(&mut eocd, 0x0605_4b50);
    empurrar_u16(&mut eocd, 0);
    empurrar_u16(&mut eocd, 0);
    empurrar_u16(&mut eocd, vistos.len() as u16);
    empurrar_u16(&mut eocd, vistos.len() as u16);
    empurrar_u32(&mut eocd, centrais.len() as u32);
    empurrar_u32(&mut eocd, inicio_central);
    empurrar_u16(&mut eocd, 0);
    saida.extend_from_slice(&eocd);
    Ok(saida)
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn sha256_vetores_conhecidos() {
        assert_eq!(
            sha256_hex(b""),
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
        assert_eq!(
            sha256_hex(b"abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        let longo = vec![b'a'; 1000];
        let mut h = Sha256::new();
        h.update(&longo[..333]);
        h.update(&longo[333..]);
        assert_eq!(h.finalizar(), sha256_hex(&longo));
    }

    #[test]
    fn crc32_vetor_conhecido() {
        assert_eq!(crc32(b"123456789"), 0xcbf4_3926);
        assert_eq!(crc32(b""), 0);
    }

    #[test]
    fn zip_ida_e_volta_store_e_deflate() {
        let entradas = vec![
            ("a/b.txt".to_string(), b"ola mundo".to_vec()),
            ("mesa-package.json".to_string(), b"{\"format\":1}".to_vec()),
        ];
        for deflate in [false, true] {
            let bytes = gravar_zip(&entradas, deflate).unwrap();
            let lidos = ler_zip(&bytes, &LimitesZip::default()).unwrap();
            assert_eq!(lidos.len(), 2);
            assert_eq!(lidos[0].nome, "a/b.txt");
            assert_eq!(lidos[0].dados, b"ola mundo".to_vec());
        }
    }

    #[test]
    fn zip_recusa_caminho_suspeito_e_cruza() {
        assert!(gravar_zip(&[("../fora.txt".to_string(), vec![1])], false).is_err());
        assert!(safe_rel_path("/absoluto").is_none());
        assert!(safe_rel_path("a/../b").is_none());
        assert_eq!(safe_rel_path("a\\b.txt").as_deref(), Some("a/b.txt"));
        let bytes = gravar_zip(&[("x.txt".to_string(), b"123456789".to_vec())], false).unwrap();
        let mut adulterado = bytes.clone();
        // Corrompe um byte do conteúdo: CRC tem de pegar.
        let pos = adulterado.windows(9).position(|j| j == b"123456789").unwrap();
        adulterado[pos] = b'9';
        assert!(ler_zip(&adulterado, &LimitesZip::default()).is_err());
    }
}


