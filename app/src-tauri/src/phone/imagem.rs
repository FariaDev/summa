//! Foto que chega do celular (B.11 phone, DECISÃO D23): porte fiel de
//! `desk/phone-image.cjs` da 1.5.3 — reconhece o tipo pelos primeiros bytes,
//! lê a rotação do EXIF e tira os metadados (GPS, aparelho, data) antes de
//! a foto sair do servidor. A rotação sai como número (1 a 8); quem desenha
//! em pé é o renderer fiel (`src/phone/phone-photo.mjs`, intocado).

/// Tipo da foto reconhecido pelos bytes (o Content-Type do celular não vale).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TipoFoto {
    Jpeg,
    Png,
    Webp,
}

impl TipoFoto {
    pub fn mime(self) -> &'static str {
        match self {
            TipoFoto::Jpeg => "image/jpeg",
            TipoFoto::Png => "image/png",
            TipoFoto::Webp => "image/webp",
        }
    }
}

const PNG_SIGNATURE: [u8; 8] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/// Blocos do PNG que desenham a imagem; texto, data, EXIF e o resto ficam.
const PNG_KEEP: [&str; 12] = [
    "IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "sBIT", "bKGD", "pHYs",
];
/// Blocos do WebP que desenham a imagem; EXIF e XMP ficam de fora.
const WEBP_KEEP: [&str; 7] = ["VP8 ", "VP8L", "VP8X", "ALPH", "ANIM", "ANMF", "ICCP"];
const WEBP_EXIF_FLAG: u8 = 0x08;
const WEBP_XMP_FLAG: u8 = 0x04;

/// Tipo da foto pelos primeiros bytes; `None` quando não reconhece.
pub fn sniff_foto(bytes: &[u8]) -> Option<TipoFoto> {
    if bytes.len() < 12 {
        return None;
    }
    if bytes[0] == 0xff && bytes[1] == 0xd8 && bytes[2] == 0xff {
        return Some(TipoFoto::Jpeg);
    }
    if bytes[..8] == PNG_SIGNATURE {
        return Some(TipoFoto::Png);
    }
    if &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Some(TipoFoto::Webp);
    }
    None
}

fn u16_le(b: &[u8], at: usize) -> u16 {
    u16::from_le_bytes([b[at], b[at + 1]])
}
fn u16_be(b: &[u8], at: usize) -> u16 {
    u16::from_be_bytes([b[at], b[at + 1]])
}
fn u32_le(b: &[u8], at: usize) -> u32 {
    u32::from_le_bytes([b[at], b[at + 1], b[at + 2], b[at + 3]])
}
fn u32_be(b: &[u8], at: usize) -> u32 {
    u32::from_be_bytes([b[at], b[at + 1], b[at + 2], b[at + 3]])
}

/// Tag Orientation (0x0112) de um bloco TIFF; 1 quando não há ou não vale.
fn tiff_orientation(tiff: &[u8]) -> u8 {
    if tiff.len() < 8 {
        return 1;
    }
    let le = match &tiff[0..2] {
        b"II" => true,
        b"MM" => false,
        _ => return 1,
    };
    let u16_at = |at: usize| if le { u16_le(tiff, at) } else { u16_be(tiff, at) };
    let u32_at = |at: usize| if le { u32_le(tiff, at) } else { u32_be(tiff, at) };
    if u16_at(2) != 42 {
        return 1;
    }
    let ifd = u32_at(4) as usize;
    if ifd + 2 > tiff.len() {
        return 1;
    }
    let count = u16_at(ifd) as usize;
    for i in 0..count {
        let entry = ifd + 2 + 12 * i;
        if entry + 12 > tiff.len() {
            return 1;
        }
        if u16_at(entry) != 0x0112 {
            continue;
        }
        let value = u16_at(entry + 8);
        return if (1..=8).contains(&value) { value as u8 } else { 1 };
    }
    1
}

/// Bloco EXIF com ou sem o prefixo `Exif\0\0` → orientação.
fn exif_orientation(block: &[u8]) -> u8 {
    let tiff = if block.len() >= 6 && &block[0..6] == b"Exif\0\0" {
        &block[6..]
    } else {
        block
    };
    tiff_orientation(tiff)
}

/* JPEG: segmentos até o SOS; dali em diante os dados vão inteiros. Ficam
   APP0 (JFIF), APP2 só com perfil ICC e APP14 (Adobe); os outros APPn
   (EXIF, XMP, fabricante) e COM saem. */
fn keep_jpeg_segment(marker: u8, body: &[u8]) -> bool {
    if !(0xe0..=0xef).contains(&marker) {
        return marker != 0xfe;
    }
    if marker == 0xe0 || marker == 0xee {
        return true;
    }
    marker == 0xe2 && body.len() >= 12 && &body[0..12] == b"ICC_PROFILE\0"
}

fn clean_jpeg(bytes: &[u8]) -> Result<(Vec<u8>, u8), String> {
    let mut parts: Vec<Vec<u8>> = vec![bytes[0..2].to_vec()];
    let mut orientation: u8 = 1;
    let mut at = 2usize;
    while at < bytes.len() {
        if bytes[at] != 0xff {
            return Err(format!(
                "JPEG malformado: esperado marcador 0xFF no byte {at}, veio 0x{:x}.",
                bytes[at]
            ));
        }
        let Some(&marker) = bytes.get(at + 1) else {
            return Err("JPEG malformado: terminou no meio de um marcador.".to_string());
        };
        if marker == 0xff {
            at += 1;
            continue;
        }
        if marker == 0xd9 {
            parts.push(bytes[at..at + 2].to_vec());
            return Ok((parts.concat(), orientation));
        }
        if at + 4 > bytes.len() {
            return Err("JPEG malformado: segmento cortado.".to_string());
        }
        let length = u16_be(bytes, at + 2) as usize;
        let end = at + 2 + length;
        if length < 2 || end > bytes.len() {
            return Err(format!(
                "JPEG malformado: segmento 0x{marker:x} com {length} bytes passa do fim."
            ));
        }
        let body = &bytes[at + 4..end];
        if marker == 0xe1 && body.len() >= 6 && &body[0..6] == b"Exif\0\0" {
            orientation = exif_orientation(body);
        }
        if marker == 0xda {
            parts.push(bytes[at..].to_vec());
            return Ok((parts.concat(), orientation));
        }
        if keep_jpeg_segment(marker, body) {
            parts.push(bytes[at..end].to_vec());
        }
        at = end;
    }
    Err("JPEG malformado: terminou antes dos dados da imagem.".to_string())
}

fn clean_png(bytes: &[u8]) -> Result<(Vec<u8>, u8), String> {
    let mut parts: Vec<Vec<u8>> = vec![PNG_SIGNATURE.to_vec()];
    let mut orientation: u8 = 1;
    let mut at = 8usize;
    while at + 12 <= bytes.len() {
        let length = u32_be(bytes, at) as usize;
        let kind = &bytes[at + 4..at + 8];
        let name = String::from_utf8_lossy(kind).into_owned();
        let end = at + 12 + length;
        if end > bytes.len() {
            return Err(format!(
                "PNG malformado: bloco {name:?} com {length} bytes passa do fim."
            ));
        }
        if name == "eXIf" {
            orientation = tiff_orientation(&bytes[at + 8..at + 8 + length]);
        }
        if PNG_KEEP.contains(&name.as_str()) {
            parts.push(bytes[at..end].to_vec());
        }
        if name == "IEND" {
            return Ok((parts.concat(), orientation));
        }
        at = end;
    }
    Err("PNG malformado: sem o bloco IEND.".to_string())
}

fn clean_webp(bytes: &[u8]) -> Result<(Vec<u8>, u8), String> {
    let mut parts: Vec<Vec<u8>> = Vec::new();
    let mut orientation: u8 = 1;
    let mut at = 12usize;
    while at + 8 <= bytes.len() {
        let name = String::from_utf8_lossy(&bytes[at..at + 4]).into_owned();
        let length = u32_le(bytes, at + 4) as usize;
        let end = at + 8 + length + (length % 2);
        if at + 8 + length > bytes.len() {
            return Err(format!(
                "WebP malformado: bloco {name:?} com {length} bytes passa do fim."
            ));
        }
        if name == "EXIF" {
            orientation = exif_orientation(&bytes[at + 8..at + 8 + length]);
        }
        if WEBP_KEEP.contains(&name.as_str()) {
            let mut chunk = bytes[at..std::cmp::min(end, bytes.len())].to_vec();
            if name == "VP8X" && chunk.len() > 8 {
                chunk[8] &= !(WEBP_EXIF_FLAG | WEBP_XMP_FLAG);
            }
            parts.push(chunk);
        }
        at = end;
    }
    if parts.is_empty() {
        return Err("WebP malformado: sem dados da imagem.".to_string());
    }
    let body = parts.concat();
    let mut head = vec![0u8; 12];
    head[0..4].copy_from_slice(b"RIFF");
    head[4..8].copy_from_slice(&u32::to_le_bytes((body.len() + 4) as u32));
    head[8..12].copy_from_slice(b"WEBP");
    head.extend_from_slice(&body);
    Ok((head, orientation))
}

/// Tira os metadados da foto e devolve a rotação que estava no EXIF.
/// Erro nomeado (o que veio e o que se esperava) quando a imagem não fecha.
pub fn clean_foto(bytes: &[u8], kind: TipoFoto) -> Result<(Vec<u8>, u8), String> {
    match kind {
        TipoFoto::Jpeg => clean_jpeg(bytes),
        TipoFoto::Png => clean_png(bytes),
        TipoFoto::Webp => clean_webp(bytes),
    }
}

#[cfg(test)]
mod test_imagem {
    use super::{clean_foto, sniff_foto, TipoFoto};

    /// JPEG sintético: SOI, APP0 (fica), APP1 EXIF orientação 6 (sai), COM
    /// (sai), SOS com dados até o fim.
    fn jpeg_com_exif() -> Vec<u8> {
        let mut v = vec![0xff, 0xd8];
        let seg = |v: &mut Vec<u8>, marker: u8, body: &[u8]| {
            v.extend_from_slice(&[0xff, marker]);
            v.extend_from_slice(&u16::to_be_bytes((body.len() + 2) as u16));
            v.extend_from_slice(body);
        };
        seg(&mut v, 0xe0, b"JFIF\0");
        // EXIF TIFF little-endian: 42, IFD com Orientation=6.
        let mut exif = b"Exif\0\0II".to_vec();
        exif.extend_from_slice(&42u16.to_le_bytes());
        exif.extend_from_slice(&8u32.to_le_bytes());
        exif.extend_from_slice(&1u16.to_le_bytes());
        exif.extend_from_slice(&0x0112u16.to_le_bytes());
        exif.extend_from_slice(&3u16.to_le_bytes());
        exif.extend_from_slice(&1u32.to_le_bytes());
        exif.extend_from_slice(&6u16.to_le_bytes());
        exif.extend_from_slice(&[0, 0]);
        exif.extend_from_slice(&0u32.to_le_bytes());
        seg(&mut v, 0xe1, &exif);
        seg(&mut v, 0xfe, b"comentario com GPS");
        seg(&mut v, 0xda, &[1, 2, 3, 4]);
        v.extend_from_slice(&[9, 9, 9, 0xff, 0xd9]);
        v
    }

    #[test]
    fn jpeg_cortado_no_marcador_e_recusado_sem_derrubar_o_servidor() {
        for cortado in [&[0xff, 0xd8, 0xff][..], &[0xff, 0xd8, 0xff, 0xff][..]] {
            assert!(super::clean_jpeg(cortado).is_err());
        }
    }

    #[test]
    fn jpeg_tira_exif_e_comentario_e_guarda_rotacao() {
        let bruto = jpeg_com_exif();
        assert_eq!(sniff_foto(&bruto), Some(TipoFoto::Jpeg));
        let (limpo, orientacao) = clean_foto(&bruto, TipoFoto::Jpeg).unwrap();
        assert_eq!(orientacao, 6);
        assert!(!limpo.windows(4).any(|w| w == b"Exif"), "APP1 saiu");
        assert!(!limpo.windows(8).any(|w| w == b"GPS"), "COM saiu");
        assert!(limpo.windows(4).any(|w| w == b"JFIF"), "APP0 ficou");
        assert!(limpo.ends_with(&[9, 9, 9, 0xff, 0xd9]), "dados da imagem intactos");
    }

    fn bloco_png(nome: &[u8; 4], corpo: &[u8]) -> Vec<u8> {
        let mut v = u32::to_be_bytes(corpo.len() as u32).to_vec();
        v.extend_from_slice(nome);
        v.extend_from_slice(corpo);
        v.extend_from_slice(&[0, 0, 0, 0]); // CRC não confere: o porte não o lê
        v
    }

    /// PNG sintético: IHDR (fica), tEXt com GPS (sai), IDAT (fica), IEND.
    fn png_com_texto() -> Vec<u8> {
        let mut v = vec![0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
        v.extend(bloco_png(b"IHDR", &[0; 13]));
        v.extend(bloco_png(b"tEXt", b"GPS\x00segredo"));
        v.extend(bloco_png(b"IDAT", &[1, 2, 3]));
        v.extend(bloco_png(b"IEND", &[]));
        v
    }

    #[test]
    fn png_tira_bloco_de_texto() {
        let bruto = png_com_texto();
        assert_eq!(sniff_foto(&bruto), Some(TipoFoto::Png));
        let (limpo, orientacao) = clean_foto(&bruto, TipoFoto::Png).unwrap();
        assert_eq!(orientacao, 1);
        assert!(!limpo.windows(3).any(|w| w == b"GPS"), "tEXt saiu");
        assert!(limpo.windows(4).any(|w| w == b"IDAT"), "IDAT ficou");
    }

    #[test]
    fn tipo_desconhecido_nao_e_foto() {
        assert_eq!(sniff_foto(b"isto nao e foto, de verdade"), None);
        assert_eq!(sniff_foto(&[0xff, 0xd8]), None);
    }

    #[test]
    fn jpeg_cortado_devolve_erro_nomeado() {
        let mut bruto = vec![0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, b'J'];
        bruto.resize(20, 0);
        let erro = clean_foto(&bruto, TipoFoto::Jpeg).unwrap_err();
        assert!(erro.contains("JPEG malformado"), "erro: {erro}");
    }
}

