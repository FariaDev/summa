//! QR code do endereço da Foto do celular (B.11 phone, DECISÃO D23):
//! porte fiel de `desk/phone-qr.cjs` da 1.5.3 (modo byte, correção M,
//! versões 1 a 10, algoritmo de Nayuki conforme a ISO/IEC 18004). Sem
//! dependência nova: a matriz sai byte-igual à da fiel para o mesmo texto
//! (vetor conferido em teste contra a saída do `phone-qr.cjs`).

use serde::Serialize;

/// Correção M por versão: [ecc por bloco, [[blocos, dados por bloco], …]].
const ECC_M: [(usize, &[(usize, usize)]); 10] = [
    (10, &[(1, 16)]),
    (16, &[(1, 28)]),
    (26, &[(1, 44)]),
    (18, &[(2, 32)]),
    (24, &[(2, 43)]),
    (16, &[(4, 27)]),
    (18, &[(4, 31)]),
    (22, &[(2, 38), (2, 39)]),
    (22, &[(3, 36), (2, 37)]),
    (26, &[(4, 43), (1, 44)]),
];
const ALIGN: [&[usize]; 10] = [
    &[],
    &[6, 18],
    &[6, 22],
    &[6, 26],
    &[6, 30],
    &[6, 34],
    &[6, 22, 38],
    &[6, 24, 42],
    &[6, 26, 46],
    &[6, 28, 50],
];
const MAX_VERSION: usize = 10;

fn data_capacity(version: usize) -> usize {
    ECC_M[version - 1].1.iter().map(|(n, s)| n * s).sum()
}
fn count_bits(version: usize) -> usize {
    if version < 10 { 8 } else { 16 }
}

/// Menor versão (1..=10) que comporta `length` bytes no modo byte com M.
pub fn pick_version(length: usize) -> Result<usize, String> {
    for version in 1..=MAX_VERSION {
        if 4 + count_bits(version) + 8 * length <= 8 * data_capacity(version) {
            return Ok(version);
        }
    }
    Err(format!(
        "Texto de {length} bytes não cabe no QR code (máximo da versão {MAX_VERSION} com correção M: {} bytes).",
        data_capacity(MAX_VERSION) - 3
    ))
}

fn gf_multiply(x: u32, y: u32) -> u32 {
    let mut z: u32 = 0;
    for i in (0..8).rev() {
        z = (z << 1) ^ ((z >> 7) * 0x11d);
        z ^= ((y >> i) & 1) * x;
    }
    z
}

fn rs_divisor(degree: usize) -> Vec<u32> {
    let mut result = vec![0u32; degree];
    result[degree - 1] = 1;
    let mut root: u32 = 1;
    for _ in 0..degree {
        for j in 0..degree {
            result[j] = gf_multiply(result[j], root);
            if j + 1 < degree {
                result[j] ^= result[j + 1];
            }
        }
        root = gf_multiply(root, 0x02);
    }
    result
}

fn rs_remainder(data: &[u32], divisor: &[u32]) -> Vec<u32> {
    let mut result = divisor.iter().map(|_| 0u32).collect::<Vec<_>>();
    for &byte in data {
        let factor = byte ^ result.remove(0);
        result.push(0);
        for (i, &coef) in divisor.iter().enumerate() {
            result[i] ^= gf_multiply(coef, factor);
        }
    }
    result
}

fn data_codewords(bytes: &[u8], version: usize) -> Vec<u32> {
    let mut bits: Vec<u32> = Vec::new();
    let push = |bits: &mut Vec<u32>, value: u32, length: usize| {
        for i in (0..length).rev() {
            bits.push((value >> i) & 1);
        }
    };
    push(&mut bits, 0b0100, 4);
    push(&mut bits, bytes.len() as u32, count_bits(version));
    for &byte in bytes {
        push(&mut bits, byte as u32, 8);
    }
    let capacity = 8 * data_capacity(version);
    let terminator = std::cmp::min(4, capacity.saturating_sub(bits.len()));
    push(&mut bits, 0, terminator);
    let pad_bits = (8 - (bits.len() % 8)) % 8;
    push(&mut bits, 0, pad_bits);
    let mut words: Vec<u32> = Vec::new();
    for chunk in bits.chunks(8) {
        words.push(chunk.iter().fold(0u32, |acc, &bit| (acc << 1) | bit));
    }
    let mut pad = 0xecu32;
    while words.len() < data_capacity(version) {
        words.push(pad);
        pad ^= 0xec ^ 0x11;
    }
    words
}

/// Divide em blocos, calcula a correção e intercala, como a norma manda.
fn interleaved(words: &[u32], version: usize) -> Vec<u32> {
    let (ecc_length, groups) = ECC_M[version - 1];
    let divisor = rs_divisor(ecc_length);
    let mut blocks: Vec<(Vec<u32>, Vec<u32>)> = Vec::new();
    let mut at = 0usize;
    for &(count, size) in groups {
        for _ in 0..count {
            let data = words[at..at + size].to_vec();
            at += size;
            let ecc = rs_remainder(&data, &divisor);
            blocks.push((data, ecc));
        }
    }
    let mut out: Vec<u32> = Vec::new();
    let longest = blocks.iter().map(|(d, _)| d.len()).max().unwrap_or(0);
    for i in 0..longest {
        for (data, _) in &blocks {
            if i < data.len() {
                out.push(data[i]);
            }
        }
    }
    for i in 0..ecc_length {
        for (_, ecc) in &blocks {
            out.push(ecc[i]);
        }
    }
    out
}

/* ---------- matriz ---------- */

struct Grade {
    size: usize,
    dark: Vec<Vec<bool>>,
    fixed: Vec<Vec<bool>>,
}

fn create_grid(size: usize) -> Grade {
    Grade {
        size,
        dark: vec![vec![false; size]; size],
        fixed: vec![vec![false; size]; size],
    }
}
fn set_fixed(grid: &mut Grade, x: usize, y: usize, dark: bool) {
    grid.dark[y][x] = dark;
    grid.fixed[y][x] = true;
}
fn draw_finder(grid: &mut Grade, cx: i32, cy: i32) {
    for dy in -4..=4 {
        for dx in -4..=4 {
            let x = cx + dx;
            let y = cy + dy;
            if x < 0 || y < 0 || x as usize >= grid.size || y as usize >= grid.size {
                continue;
            }
            let ring = std::cmp::max(dx.abs(), dy.abs());
            set_fixed(grid, x as usize, y as usize, ring != 2 && ring != 4);
        }
    }
}
fn draw_alignment(grid: &mut Grade, cx: usize, cy: usize) {
    for dy in -2isize..=2 {
        for dx in -2isize..=2 {
            let ring = std::cmp::max(dx.abs(), dy.abs());
            set_fixed(
                grid,
                (cx as isize + dx) as usize,
                (cy as isize + dy) as usize,
                ring != 1,
            );
        }
    }
}
fn draw_format(grid: &mut Grade, mask: u32) {
    let data = mask; // correção M = 00 nos dois bits de cima
    let mut rem = data;
    for _ in 0..10 {
        rem = (rem << 1) ^ ((rem >> 9) * 0x537);
    }
    let bits = ((data << 10) | rem) ^ 0x5412;
    let bit = |i: u32| ((bits >> i) & 1) == 1;
    let size = grid.size;
    for i in 0..=5u32 {
        set_fixed(grid, 8, i as usize, bit(i));
    }
    set_fixed(grid, 8, 7, bit(6));
    set_fixed(grid, 8, 8, bit(7));
    set_fixed(grid, 7, 8, bit(8));
    for i in 9..15u32 {
        set_fixed(grid, (14 - i) as usize, 8, bit(i));
    }
    for i in 0..8u32 {
        set_fixed(grid, size - 1 - i as usize, 8, bit(i));
    }
    for i in 8..15u32 {
        set_fixed(grid, 8, size - 15 + i as usize, bit(i));
    }
    set_fixed(grid, 8, size - 8, true);
}
fn draw_version(grid: &mut Grade, version: usize) {
    if version < 7 {
        return;
    }
    let mut rem = version as u32;
    for _ in 0..12 {
        rem = (rem << 1) ^ ((rem >> 11) * 0x1f25);
    }
    let bits = ((version as u32) << 12) | rem;
    for i in 0..18u32 {
        let dark = ((bits >> i) & 1) == 1;
        let a = grid.size - 11 + (i % 3) as usize;
        let b = (i / 3) as usize;
        set_fixed(grid, a, b, dark);
        set_fixed(grid, b, a, dark);
    }
}
fn draw_fixed_patterns(grid: &mut Grade, version: usize) {
    let size = grid.size;
    for i in 0..size {
        set_fixed(grid, 6, i, i % 2 == 0);
        set_fixed(grid, i, 6, i % 2 == 0);
    }
    draw_finder(grid, 3, 3);
    draw_finder(grid, size as i32 - 4, 3);
    draw_finder(grid, 3, size as i32 - 4);
    let spots = ALIGN[version - 1];
    let last = spots.len() - 1;
    for (i, &x) in spots.iter().enumerate() {
        for (j, &y) in spots.iter().enumerate() {
            let on_finder = (i == 0 && j == 0) || (i == 0 && j == last) || (i == last && j == 0);
            if !on_finder {
                draw_alignment(grid, x, y);
            }
        }
    }
    draw_format(grid, 0); // reserva a área; a máscara escolhida reescreve
    draw_version(grid, version);
}
fn place_codewords(grid: &mut Grade, codewords: &[u32]) {
    let size = grid.size as i32;
    let mut i = 0usize;
    let mut right = size - 1;
    while right >= 1 {
        if right == 6 {
            right = 5;
        }
        for vert in 0..size {
            for j in 0..2 {
                let x = right - j;
                let upward = ((right + 1) & 2) == 0;
                let y = if upward { size - 1 - vert } else { vert };
                let (xu, yu) = (x as usize, y as usize);
                if grid.fixed[yu][xu] || i >= codewords.len() * 8 {
                    continue;
                }
                grid.dark[yu][xu] = ((codewords[i >> 3] >> (7 - (i & 7))) & 1) == 1;
                i += 1;
            }
        }
        right -= 2;
    }
}

fn mask_bit(mask: usize, x: usize, y: usize) -> bool {
    match mask {
        0 => (x + y) % 2 == 0,
        1 => y % 2 == 0,
        2 => x % 3 == 0,
        3 => (x + y) % 3 == 0,
        4 => (x / 3 + y / 2) % 2 == 0,
        5 => ((x * y) % 2) + ((x * y) % 3) == 0,
        6 => (((x * y) % 2) + ((x * y) % 3)) % 2 == 0,
        _ => (((x + y) % 2) + ((x * y) % 3)) % 2 == 0,
    }
}
fn apply_mask(grid: &mut Grade, mask: usize) {
    for y in 0..grid.size {
        for x in 0..grid.size {
            if !grid.fixed[y][x] && mask_bit(mask, x, y) {
                grid.dark[y][x] = !grid.dark[y][x];
            }
        }
    }
}
fn line_score(line: &[bool]) -> usize {
    let mut score = 0usize;
    let mut run = 1usize;
    for i in 1..=line.len() {
        if i < line.len() && line[i] == line[i - 1] {
            run += 1;
            continue;
        }
        if run >= 5 {
            score += run - 2;
        }
        run = 1;
    }
    let text: String = line.iter().map(|&d| if d { '1' } else { '0' }).collect();
    for pattern in ["10111010000", "00001011101"] {
        let mut at = text.find(pattern);
        while let Some(start) = at {
            score += 40;
            at = text[start + 1..].find(pattern).map(|p| p + start + 1);
        }
    }
    score
}
fn penalty(grid: &Grade) -> usize {
    let size = grid.size;
    let mut score = 0usize;
    let mut dark_count = 0usize;
    for y in 0..size {
        score += line_score(&grid.dark[y]);
        let column: Vec<bool> = grid.dark.iter().map(|row| row[y]).collect();
        score += line_score(&column);
    }
    for y in 0..size {
        for x in 0..size {
            if grid.dark[y][x] {
                dark_count += 1;
            }
            if x + 1 < size
                && y + 1 < size
                && grid.dark[y][x] == grid.dark[y][x + 1]
                && grid.dark[y][x] == grid.dark[y + 1][x]
                && grid.dark[y][x] == grid.dark[y + 1][x + 1]
            {
                score += 3;
            }
        }
    }
    let total = size * size;
    score += (dark_count * 20).abs_diff(total * 10) / total * 10;
    score
}
fn clone_grid(grid: &Grade) -> Grade {
    Grade {
        size: grid.size,
        dark: grid.dark.clone(),
        fixed: grid.fixed.clone(),
    }
}

/// Matriz do QR code de `text` (UTF-8, modo byte, correção M): `rows[y][x]`
/// é `'1'` para módulo escuro, sem a margem branca (como `qrMatrix` fiel).
#[derive(Debug, Clone, Serialize)]
pub struct MatrizQr {
    pub size: usize,
    pub version: usize,
    pub mask: usize,
    pub rows: Vec<String>,
}

pub fn qr_matrix(text: &str) -> Result<MatrizQr, String> {
    if text.is_empty() {
        return Err(format!(
            "Texto do QR code inválido: {text:?}; esperado texto não vazio."
        ));
    }
    let bytes = text.as_bytes();
    let version = pick_version(bytes.len())?;
    let mut base = create_grid(17 + 4 * version);
    draw_fixed_patterns(&mut base, version);
    let words = interleaved(&data_codewords(bytes, version), version);
    place_codewords(&mut base, &words);
    let mut best: Option<(Grade, usize, usize)> = None;
    for mask in 0..8 {
        let mut grid = clone_grid(&base);
        apply_mask(&mut grid, mask);
        draw_format(&mut grid, mask as u32);
        let score = penalty(&grid);
        if best.as_ref().is_none_or(|(_, _, s)| score < *s) {
            best = Some((grid, mask, score));
        }
    }
    let (grid, mask, _) = best.expect("oito máscaras sempre geram uma grade");
    let rows = grid
        .dark
        .iter()
        .map(|row| row.iter().map(|&d| if d { '1' } else { '0' }).collect())
        .collect();
    Ok(MatrizQr {
        size: grid.size,
        version,
        mask,
        rows,
    })
}

#[cfg(test)]
mod test_vetor_fiel {
    use super::qr_matrix;

    const LINHAS_A: &[&str] = &[
        "11111110000011000001001111111",
        "10000010001100111110101000001",
        "10111010110100101010001011101",
        "10111010111111101110101011101",
        "10111010100101111001001011101",
        "10000010101110011110101000001",
        "11111110101010101010101111111",
        "00000000110000000000100000000",
        "10111110011111111110101111100",
        "01100101000011100001001010001",
        "00110011111100010000000110000",
        "11010101100110100011011010010",
        "01110111011101111111110101100",
        "10010100111111100111001010101",
        "10110010101111011100011000100",
        "11010101011110010000010100010",
        "10011110100110011100110000100",
        "10000100110011000011011011101",
        "10111010101001110010101001100",
        "10101100100011001000011010010",
        "10110111001100110100111110111",
        "00000000100110011011100011111",
        "11111110001100011111101011100",
        "10000010101110111010100010010",
        "10111010100110010100111111111",
        "10111010101110111010110100011",
        "10111010100010110111101011010",
        "10000010010110111000110110010",
        "11111110111010110000010001100",
    ];

    const LINHAS_B: &[&str] = &[
        "111111101010110110001011101111111",
        "100000100100111010111000101000001",
        "101110100101101101110110101011101",
        "101110101011100011000110101011101",
        "101110101010110010010001101011101",
        "100000101011010100101000001000001",
        "111111101010101010101010101111111",
        "000000001001100001111111000000000",
        "100010111101100101100101111111001",
        "111111001001101101101101100001110",
        "000101100110111110101001010001010",
        "010001010000010000010011000000000",
        "101000100010010110010010011111001",
        "101101000100111001111101100001100",
        "010110100100000100101001000000010",
        "011110000100011111100111010111000",
        "001111111011010001010101011010010",
        "101001011010010110001011100001100",
        "111011101000100101000111010001010",
        "010011010110010101101100110000011",
        "011110110010000000111001011111011",
        "101110000001110010010011100001010",
        "000101100111000011110111100100010",
        "001101011101010001011100101111010",
        "111010101011001101000100111111000",
        "000000001010111111101110100010100",
        "111111101010101100101000101011010",
        "100000100001110010001011100011010",
        "101110101010011110010010111111001",
        "101110100111010001111101011010110",
        "101110100011111100101010011110000",
        "100000100110001111100110110101000",
        "111111101011100001010100110011001",
    ];

    /// Linhas literais da saída de `qrMatrix` da 1.5.3
    /// (`desk/phone-qr.cjs`) para estes dois endereços: a matriz do porte
    /// tem de ser byte-igual, módulo a módulo.
    #[test]
    fn matriz_byte_igual_a_da_fiel() {
        let a = qr_matrix("http://192.168.0.10:51234/abcDEF123_-xyz").unwrap();
        assert_eq!((a.size, a.version, a.mask), (29, 3, 2));
        assert_eq!(a.rows, LINHAS_A.iter().map(|s| s.to_string()).collect::<Vec<_>>());
        let b = qr_matrix("http://127.0.0.1:54321/token-teste-1234567890").unwrap();
        assert_eq!((b.size, b.version, b.mask), (33, 4, 4));
        assert_eq!(b.rows, LINHAS_B.iter().map(|s| s.to_string()).collect::<Vec<_>>());
    }
}
