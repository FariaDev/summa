//! Lista branca de higienização XML do fundo do caderno (S1-C, Decisão D3).
//!
//! Espelha 1:1 `desk/src/extensions/summa-mcp/notebook-background.mjs` e as
//! rejeições prévias de `notebook-tool.mjs` / `notebook-xopp.mjs` (1.5.3,
//! #135 e #213): nunca copia o tag `<background` original — sempre emite um
//! tag novo só com atributos conhecidos e valores validados/escapados.
//!
//! Módulo puro (`std` apenas) na produção; os testes usam a porta única
//! `crate::caminho::canonico` para não duplicar a regra do Windows.
//! Integração futura em `estudo.rs`:
//! - `canonico`: `|p| crate::caminho::canonico(p).ok()`
//! - `autorizar_pdf`: `|p| resolver_pdf_com(&p.to_string_lossy(), &bib, &exatos).ok().map(|r| r.caminho)`
//! - descompressão gzip com teto via `flate2`:
//!   `descomprimir_e_validar_xml(&bytes, NOTEBOOK_MAX_XML_BYTES, |b, lim| { let mut out = Vec::new(); flate2::read::MultiGzDecoder::new(b).take(lim as u64).read_to_end(&mut out).map_err(|e| e.to_string())?; Ok(out) })`

use std::collections::HashMap;
use std::fmt;
use std::path::{Path, PathBuf};

/// Fundo sólido branco emitido quando um `<background>` é recusado.
pub const FUNDO_BRANCO: &str = r##"<background type="solid" color="#ffffffff" style="plain"/>"##;

/// Teto de XML descomprimido (`NOTEBOOK_MAX_XML_BYTES` em `notebook-xopp.mjs:8`).
pub const NOTEBOOK_MAX_XML_BYTES: usize = 32 * 1024 * 1024;

/// Erros de pré-validação do `.xopp` antes do parser de fundos.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ErroXmlCaderno {
    ZipUnsupported,
    TooLarge { bytes: usize },
    Doctype,
    BadFormat(String),
}

impl ErroXmlCaderno {
    /// Código curto compatível com as chaves `err.notebook.*` da 1.5.3.
    pub fn codigo(&self) -> &'static str {
        match self {
            Self::ZipUnsupported => "zipUnsupported",
            Self::TooLarge { .. } => "tooLarge",
            Self::Doctype => "doctype",
            Self::BadFormat(_) => "badFormat",
        }
    }
}

impl fmt::Display for ErroXmlCaderno {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::ZipUnsupported => write!(f, "formato ZIP (.xoz) não suportado: recebido magic PK; esperado um .xopp em gzip com XML Xournal"),
            Self::TooLarge { bytes } => write!(f, "caderno grande demais: recebido {bytes} bytes; esperado até {NOTEBOOK_MAX_XML_BYTES} bytes descomprimidos"),
            Self::Doctype => write!(f, "caderno recusado: recebido DOCTYPE ou ENTITY; esperado XML Xournal sem essas declarações"),
            Self::BadFormat(d) => write!(f, "formato não reconhecido: recebido {d}; esperado um .xopp em gzip com XML Xournal UTF-8"),
        }
    }
}

impl std::error::Error for ErroXmlCaderno {}

/// Cópia interna gerada exclusivamente por fundos `domain="attach"` aprovados.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CopiaAnexo {
    pub origem: PathBuf,
    pub nome_arquivo: String,
}

/// Resultado da higienização dos `<background>` de um XML Xournal.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ResultadoHigienizacao {
    pub xml: String,
    pub background_ignored: bool,
    pub attach_copies: Vec<CopiaAnexo>,
}

struct ResultadoTag {
    tag: String,
    ignored: bool,
    copy: Option<CopiaAnexo>,
}

impl ResultadoTag {
    fn branco() -> Self {
        Self { tag: FUNDO_BRANCO.to_string(), ignored: true, copy: None }
    }
    fn aceito(tag: String, copy: Option<CopiaAnexo>) -> Self {
        Self { tag, ignored: false, copy }
    }
}

struct ContextoFundo<'a, FAuth, FCanon, FRegular> {
    notebook_path: &'a Path,
    notebook_dir: &'a Path,
    real_dir: String,
    case_sensitive: bool,
    autorizar_pdf: FAuth,
    canonico: FCanon,
    eh_arquivo_regular: FRegular,
}

/// Recusa arquivos ZIP (`.xoz`, magic `PK`), espelho de `notebook-tool.mjs:43-45`.
pub fn validar_magic_zip(bytes: &[u8]) -> Result<(), ErroXmlCaderno> {
    if bytes.starts_with(&[0x50, 0x4b]) {
        return Err(ErroXmlCaderno::ZipUnsupported);
    }
    Ok(())
}

/// Espelho exato de `hasUnsafeDoctype` (`notebook-xopp.mjs:116-118`, sensível à caixa).
pub fn tem_doctype_ou_entity(xml: &str) -> bool {
    xml.contains("<!DOCTYPE") || xml.contains("<!ENTITY")
}

/// Valida teto descomprimido e ausência de `<!DOCTYPE`/`<!ENTITY`.
pub fn validar_xml_caderno(xml: &str) -> Result<(), ErroXmlCaderno> {
    if xml.len() > NOTEBOOK_MAX_XML_BYTES {
        return Err(ErroXmlCaderno::TooLarge { bytes: xml.len() });
    }
    if tem_doctype_ou_entity(xml) {
        return Err(ErroXmlCaderno::Doctype);
    }
    Ok(())
}

/// Valida magic ZIP, descomprime com teto `max_bytes + 1` e valida UTF-8/DOCTYPE.
pub fn descomprimir_e_validar_xml<F>(
    bytes: &[u8],
    max_bytes: usize,
    descomprimir: F,
) -> Result<String, ErroXmlCaderno>
where
    F: FnOnce(&[u8], usize) -> Result<Vec<u8>, String>,
{
    validar_magic_zip(bytes)?;
    let bruto = descomprimir(bytes, max_bytes.saturating_add(1)).map_err(ErroXmlCaderno::BadFormat)?;
    if bruto.len() > max_bytes {
        return Err(ErroXmlCaderno::TooLarge { bytes: bruto.len() });
    }
    let xml = String::from_utf8(bruto)
        .map_err(|e| ErroXmlCaderno::BadFormat(format!("UTF-8 inválido ({e})")))?;
    if tem_doctype_ou_entity(&xml) {
        return Err(ErroXmlCaderno::Doctype);
    }
    Ok(xml)
}

/// Canonicalização dos testes pela porta única do porte (`dunce` em
/// `caminho.rs`): o helper fica aqui porque os casos deste módulo comparam
/// `PathBuf` real em symlinks e anexos.
#[cfg(test)]
pub fn canonico_sem_prefixo_windows(caminho: &Path) -> Option<PathBuf> {
    crate::caminho::canonico(caminho).ok()
}

fn eh_espaco(b: u8) -> bool {
    matches!(b, b' ' | b'\t' | b'\n' | b'\r')
}

fn eh_delimitador_tag(b: Option<&u8>) -> bool {
    matches!(b, Some(b' ' | b'\t' | b'\n' | b'\r' | b'>' | b'/'))
}

fn digitos_ascii(valor: &str) -> bool {
    !valor.is_empty() && valor.bytes().all(|b| b.is_ascii_digit())
}

fn cor_valida(cor: &str) -> bool {
    cor.len() == 9 && cor.starts_with('#') && cor.as_bytes()[1..].iter().all(|b| b.is_ascii_hexdigit())
}

fn estilo_valido(estilo: &str) -> bool {
    !estilo.is_empty() && estilo.bytes().all(|b| b.is_ascii_lowercase())
}

fn decodificar_entidade(corpo: &str) -> Option<char> {
    let ch = if let Some(hex) = corpo.strip_prefix("#x").or_else(|| corpo.strip_prefix("#X")) {
        if hex.is_empty() || !hex.bytes().all(|b| b.is_ascii_hexdigit()) {
            return None;
        }
        u32::from_str_radix(hex, 16).ok().and_then(char::from_u32)?
    } else if let Some(dec) = corpo.strip_prefix('#') {
        if !digitos_ascii(dec) {
            return None;
        }
        dec.parse::<u32>().ok().and_then(char::from_u32)?
    } else {
        match corpo {
            "quot" => '"',
            "apos" => '\'',
            "amp" => '&',
            "lt" => '<',
            "gt" => '>',
            _ => return None,
        }
    };
    (ch != '\0').then_some(ch)
}

/// Decodifica entidades XML; `&` solto, entidade longa (> 12) ou desconhecida retorna `None`.
fn decodificar_valor(raw: &str) -> Option<String> {
    let mut out = String::with_capacity(raw.len());
    let mut i = 0;
    while let Some(rel_amp) = raw[i..].find('&') {
        let amp = i + rel_amp;
        out.push_str(&raw[i..amp]);
        let semi = amp + 1 + raw[amp + 1..].find(';')?;
        if semi - amp > 12 {
            return None;
        }
        out.push(decodificar_entidade(&raw[amp + 1..semi])?);
        i = semi + 1;
    }
    out.push_str(&raw[i..]);
    Some(out)
}

fn pular_espacos(bytes: &[u8], mut i: usize) -> usize {
    while i < bytes.len() && eh_espaco(bytes[i]) {
        i += 1;
    }
    i
}

fn analisar_atributos(attrs_text: &str) -> Option<HashMap<String, String>> {
    let bytes = attrs_text.as_bytes();
    let mut attrs = HashMap::new();
    let mut i = 0;
    loop {
        i = pular_espacos(bytes, i);
        if i >= bytes.len() {
            return Some(attrs);
        }
        if bytes[i] == b'/' {
            return (pular_espacos(bytes, i + 1) >= bytes.len()).then_some(attrs);
        }
        if !(bytes[i].is_ascii_alphabetic() || bytes[i] == b'_' || bytes[i] == b':') {
            return None;
        }
        let inicio_nome = i;
        i += 1;
        while i < bytes.len() && (bytes[i].is_ascii_alphanumeric() || matches!(bytes[i], b'-' | b'_' | b'.' | b':')) {
            i += 1;
        }
        let nome = &attrs_text[inicio_nome..i];
        if attrs.contains_key(nome) {
            return None;
        }
        i = pular_espacos(bytes, i);
        if bytes.get(i) != Some(&b'=') {
            return None;
        }
        i = pular_espacos(bytes, i + 1);
        let aspa = *bytes.get(i)?;
        if aspa != b'"' && aspa != b'\'' {
            return None;
        }
        let fim = i + 1 + attrs_text[i + 1..].find(aspa as char)?;
        attrs.insert(nome.to_string(), decodificar_valor(&attrs_text[i + 1..fim])?);
        i = fim + 1;
    }
}

fn fim_da_tag(source: &str, start: usize) -> Option<usize> {
    let mut aspa: Option<u8> = None;
    for (offset, &b) in source.as_bytes()[start + 11..].iter().enumerate() {
        match aspa {
            Some(q) if b == q => aspa = None,
            Some(_) => {}
            None if b == b'"' || b == b'\'' => aspa = Some(b),
            None if b == b'>' => return Some(start + 11 + offset),
            None => {}
        }
    }
    None
}

fn escapar_atributo(valor: &str) -> String {
    let mut out = String::with_capacity(valor.len());
    for ch in valor.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '"' => out.push_str("&quot;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            outro => out.push(outro),
        }
    }
    out
}

fn parece_windows(caminho: &str) -> bool {
    let b = caminho.as_bytes();
    b.len() >= 3 && b[0].is_ascii_alphabetic() && b[1] == b':' && (b[2] == b'\\' || b[2] == b'/')
}

fn normalizar_caminho(raw: &str, eh_win: bool, case_sensitive: bool) -> String {
    let sep = if eh_win { '\\' } else { '/' };
    let convertido = if eh_win { raw.replace('/', "\\") } else { raw.replace('\\', "/") };
    let (prefixo, corpo, absoluto) = if eh_win && parece_windows(&convertido) {
        (convertido[..2].to_string(), &convertido[2..], true)
    } else {
        (String::new(), convertido.as_str(), convertido.starts_with('/'))
    };
    let mut partes: Vec<&str> = Vec::new();
    for pedaco in corpo.split(sep) {
        if pedaco.is_empty() || pedaco == "." {
            continue;
        }
        if pedaco == ".." {
            if partes.last().is_some_and(|p| *p != "..") {
                partes.pop();
            } else if !absoluto {
                partes.push("..");
            }
            continue;
        }
        partes.push(pedaco);
    }
    let juntado = partes.join(&sep.to_string());
    let norm = if absoluto {
        format!("{prefixo}{sep}{juntado}")
    } else if juntado.is_empty() {
        ".".to_string()
    } else {
        juntado
    };
    if case_sensitive { norm } else { norm.to_lowercase() }
}

fn aparar_separador_final(caminho: &str, sep: char, eh_win: bool) -> &str {
    let min_len = if eh_win && parece_windows(caminho) { 3 } else { 1 };
    let mut out = caminho;
    while out.len() > min_len && out.ends_with(sep) {
        out = &out[..out.len() - 1];
    }
    out
}

fn dirname_normalizado(caminho: &str, sep: char, eh_win: bool) -> String {
    let sem_final = aparar_separador_final(caminho, sep, eh_win);
    let min_len = if eh_win && parece_windows(sem_final) { 3 } else { 1 };
    if sem_final.len() <= min_len {
        return sem_final.to_string();
    }
    match sem_final.rfind(sep) {
        Some(0) => sep.to_string(),
        Some(2) if eh_win && parece_windows(sem_final) => sem_final[..3].to_string(),
        Some(pos) => sem_final[..pos].to_string(),
        None => ".".to_string(),
    }
}

fn sob_diretorio(file: &str, root: &str, case_sensitive: bool) -> bool {
    if file.is_empty() || root.is_empty() {
        return false;
    }
    let eh_win = parece_windows(file) || parece_windows(root);
    let sep = if eh_win { '\\' } else { '/' };
    let file_norm = normalizar_caminho(file, eh_win, case_sensitive);
    let root_norm = normalizar_caminho(root, eh_win, case_sensitive);
    let root_limpo = aparar_separador_final(&root_norm, sep, eh_win);
    if root_limpo.ends_with(sep) {
        return file_norm.starts_with(root_limpo);
    }
    file_norm == root_limpo
        || file_norm.strip_prefix(root_limpo).is_some_and(|r| r.starts_with(sep))
}

fn arquivo_imediato(file: &str, dir: &str, case_sensitive: bool) -> bool {
    if file.is_empty() || dir.is_empty() {
        return false;
    }
    let eh_win = parece_windows(file) || parece_windows(dir);
    let sep = if eh_win { '\\' } else { '/' };
    let file_norm = normalizar_caminho(file, eh_win, case_sensitive);
    let dir_norm = normalizar_caminho(dir, eh_win, case_sensitive);
    dirname_normalizado(&file_norm, sep, eh_win) == aparar_separador_final(&dir_norm, sep, eh_win)
}

fn inicios_de_pagina(source: &str) -> Vec<usize> {
    let bytes = source.as_bytes();
    let mut starts = Vec::new();
    let mut at = 0;
    while let Some(rel) = source[at..].find("<page") {
        let start = at + rel;
        if !eh_delimitador_tag(bytes.get(start + 5)) {
            at = start + 5;
            continue;
        }
        let Some(rel_end) = source[start..].find('>') else { break };
        let open_end = start + rel_end;
        if bytes[open_end - 1] != b'/' {
            starts.push(start);
        }
        at = open_end + 1;
    }
    starts
}

fn tag_solido(attrs: &HashMap<String, String>) -> ResultadoTag {
    if attrs.contains_key("filename") {
        return ResultadoTag::branco();
    }
    let cor = attrs.get("color").map(String::as_str).unwrap_or("");
    let estilo = attrs.get("style").map(String::as_str).unwrap_or("");
    if cor_valida(cor) && estilo_valido(estilo) {
        return ResultadoTag::aceito(format!(r#"<background type="solid" color="{cor}" style="{estilo}"/>"#), None);
    }
    ResultadoTag::branco()
}

fn tag_clone(tipo: &str, attrs: &HashMap<String, String>, page_idx: isize, total_pages: usize) -> ResultadoTag {
    if tipo != "pixmap" || page_idx < 0 {
        return ResultadoTag::branco();
    }
    let Some(filename) = attrs.get("filename").filter(|f| digitos_ascii(f)) else {
        return ResultadoTag::branco();
    };
    let Ok(indice) = filename.parse::<usize>() else {
        return ResultadoTag::branco();
    };
    if indice >= total_pages || indice >= page_idx as usize {
        return ResultadoTag::branco();
    }
    ResultadoTag::aceito(format!(r#"<background type="pixmap" domain="clone" filename="{filename}"/>"#), None)
}

fn extra_pageno(tipo: &str, attrs: &HashMap<String, String>) -> String {
    if tipo != "pdf" {
        return String::new();
    }
    match attrs.get("pageno") {
        Some(p) if digitos_ascii(p) => format!(r#" pageno="{p}""#),
        _ => String::new(),
    }
}

fn resolver_ou_normalizar(caminho: &Path, canonico: &impl Fn(&Path) -> Option<PathBuf>) -> PathBuf {
    if let Some(real) = canonico(caminho) {
        return real;
    }
    let texto = caminho.to_string_lossy();
    PathBuf::from(normalizar_caminho(&texto, parece_windows(&texto), true))
}

fn nome_attach_seguro(filename: &str) -> bool {
    !filename.is_empty()
        && !filename.contains('/')
        && !filename.contains('\\')
        && !filename.contains("..")
        && !filename.contains('\0')
        && !filename.bytes().any(|b| matches!(b, b'\n' | b'\r'))
        && !filename.contains(':')
        && filename != "."
}

impl<FAuth, FCanon, FRegular> ContextoFundo<'_, FAuth, FCanon, FRegular>
where
    FAuth: Fn(&Path) -> Option<PathBuf>,
    FCanon: Fn(&Path) -> Option<PathBuf>,
    FRegular: Fn(&Path) -> bool,
{
    fn tag_absoluto(&self, tipo: &str, attrs: &HashMap<String, String>) -> ResultadoTag {
        let Some(filename) = attrs
            .get("filename")
            .filter(|s| !s.is_empty() && !s.bytes().any(|b| matches!(b, 0 | b'\n' | b'\r')))
        else {
            return ResultadoTag::branco();
        };
        let input = if Path::new(filename).is_absolute() {
            PathBuf::from(filename)
        } else {
            self.notebook_dir.join(filename)
        };
        let resolved = resolver_ou_normalizar(&input, &self.canonico);
        // #213: fundo PDF nunca é liberado por ser vizinho do `.xopp`.
        let final_path = if tipo == "pdf" {
            let Some(allowed) = (self.autorizar_pdf)(&resolved) else {
                return ResultadoTag::branco();
            };
            allowed
        } else {
            if !arquivo_imediato(&resolved.to_string_lossy(), &self.real_dir, self.case_sensitive) {
                return ResultadoTag::branco();
            }
            resolved
        };
        let final_str = final_path.to_string_lossy();
        if final_str.bytes().any(|b| matches!(b, 0 | b'\n' | b'\r')) {
            return ResultadoTag::branco();
        }
        let esc = escapar_atributo(&final_str);
        let extra = extra_pageno(tipo, attrs);
        ResultadoTag::aceito(format!(r#"<background type="{tipo}" domain="absolute" filename="{esc}"{extra}/>"#), None)
    }

    fn tag_attach(&self, tipo: &str, attrs: &HashMap<String, String>) -> ResultadoTag {
        let Some(filename) = attrs.get("filename").filter(|s| nome_attach_seguro(s)) else {
            return ResultadoTag::branco();
        };
        let source = PathBuf::from(format!("{}.{filename}", self.notebook_path.to_string_lossy()));
        if !(self.eh_arquivo_regular)(&source) {
            return ResultadoTag::branco();
        }
        let Some(real_src) = (self.canonico)(&source) else {
            return ResultadoTag::branco();
        };
        if !sob_diretorio(&real_src.to_string_lossy(), &self.real_dir, self.case_sensitive) {
            return ResultadoTag::branco();
        }
        let esc = escapar_atributo(filename);
        let extra = extra_pageno(tipo, attrs);
        let copy = CopiaAnexo { origem: real_src, nome_arquivo: filename.to_string() };
        ResultadoTag::aceito(format!(r#"<background type="{tipo}" domain="attach" filename="{esc}"{extra}/>"#), Some(copy))
    }

    fn avaliar(&self, attrs_text: &str, page_idx: isize, total_pages: usize) -> ResultadoTag {
        let Some(attrs) = analisar_atributos(attrs_text) else {
            return ResultadoTag::branco();
        };
        let tipo = attrs.get("type").map(String::as_str).unwrap_or("");
        if tipo == "solid" {
            return tag_solido(&attrs);
        }
        if tipo != "pdf" && tipo != "pixmap" {
            return ResultadoTag::branco();
        }
        match attrs.get("domain").map(String::as_str) {
            Some("clone") => tag_clone(tipo, &attrs, page_idx, total_pages),
            Some("absolute") => self.tag_absoluto(tipo, &attrs),
            Some("attach") => self.tag_attach(tipo, &attrs),
            _ => ResultadoTag::branco(),
        }
    }
}

/// Higieniza todos os tags `<background` com dependências totalmente injetáveis.
pub fn higienizar_fundos_com(
    xml: &str,
    notebook_path: &Path,
    notebook_dir: &Path,
    case_sensitive: bool,
    autorizar_pdf: impl Fn(&Path) -> Option<PathBuf>,
    canonico: impl Fn(&Path) -> Option<PathBuf>,
    eh_arquivo_regular: impl Fn(&Path) -> bool,
) -> ResultadoHigienizacao {
    let real_dir = resolver_ou_normalizar(notebook_dir, &canonico).to_string_lossy().into_owned();
    let ctx = ContextoFundo {
        notebook_path,
        notebook_dir,
        real_dir,
        case_sensitive,
        autorizar_pdf,
        canonico,
        eh_arquivo_regular,
    };
    let page_starts = inicios_de_pagina(xml);
    let bytes = xml.as_bytes();
    let mut ignored = false;
    let mut out = String::with_capacity(xml.len());
    let mut copies = Vec::new();
    let mut at = 0;
    while let Some(rel) = xml[at..].find("<background") {
        let start = at + rel;
        if !eh_delimitador_tag(bytes.get(start + 11)) {
            out.push_str(&xml[at..start + 11]);
            at = start + 11;
            continue;
        }
        out.push_str(&xml[at..start]);
        let Some(open_end) = fim_da_tag(xml, start) else {
            out.push_str(FUNDO_BRANCO);
            ignored = true;
            at = xml.len();
            break;
        };
        let page_idx = page_starts.partition_point(|&s| s <= start) as isize - 1;
        let res = ctx.avaliar(&xml[start + 11..open_end], page_idx, page_starts.len());
        ignored |= res.ignored;
        if let Some(copy) = res.copy {
            copies.push(copy);
        }
        out.push_str(&res.tag);
        at = open_end + 1;
    }
    out.push_str(&xml[at..]);
    ResultadoHigienizacao { xml: out, background_ignored: ignored, attach_copies: copies }
}

/// Wrapper com `case_sensitive = cfg!(target_os = "linux")` e `std::fs::metadata::is_file`.
pub fn higienizar_fundos(
    xml: &str,
    notebook_path: &Path,
    notebook_dir: &Path,
    autorizar_pdf: impl Fn(&Path) -> Option<PathBuf>,
    canonico: impl Fn(&Path) -> Option<PathBuf>,
) -> ResultadoHigienizacao {
    higienizar_fundos_com(
        xml,
        notebook_path,
        notebook_dir,
        cfg!(target_os = "linux"),
        autorizar_pdf,
        canonico,
        |p| std::fs::metadata(p).map(|m| m.is_file()).unwrap_or(false),
    )
}

/// Valida magic ZIP, teto de XML e ausência de `DOCTYPE`/`ENTITY`, e higieniza os fundos.
#[cfg(test)]
pub fn validar_e_higienizar_xml(
    bytes_brutos: &[u8],
    xml: &str,
    notebook_path: &Path,
    notebook_dir: &Path,
    case_sensitive: bool,
    autorizar_pdf: impl Fn(&Path) -> Option<PathBuf>,
    canonico: impl Fn(&Path) -> Option<PathBuf>,
    eh_arquivo_regular: impl Fn(&Path) -> bool,
) -> Result<ResultadoHigienizacao, ErroXmlCaderno> {
    validar_magic_zip(bytes_brutos)?;
    validar_xml_caderno(xml)?;
    Ok(higienizar_fundos_com(xml, notebook_path, notebook_dir, case_sensitive, autorizar_pdf, canonico, eh_arquivo_regular))
}

#[cfg(test)]
mod testes {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    static CONTADOR_TEMP: AtomicU64 = AtomicU64::new(0);

    struct DirTemp(PathBuf);
    impl DirTemp {
        fn criar(prefixo: &str) -> Self {
            let n = CONTADOR_TEMP.fetch_add(1, Ordering::Relaxed);
            let dir = std::env::temp_dir().join(format!("{prefixo}-{}-{n}", std::process::id()));
            std::fs::create_dir_all(&dir).unwrap();
            Self(dir)
        }
    }
    impl Drop for DirTemp {
        fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); }
    }

    fn xml_pagina(fundo: &str) -> String { format!("<xournal><page>{fundo}</page></xournal>") }
    fn xml_duas(f1: &str, f2: &str) -> String { format!("<xournal><page>{f1}</page><page>{f2}</page></xournal>") }
    fn negar_pdf(_: &Path) -> Option<PathBuf> { None }
    fn aceitar_pdf_exato(permitido: PathBuf) -> impl Fn(&Path) -> Option<PathBuf> {
        move |p| (p == permitido).then(|| permitido.clone())
    }
    fn sempre_regular(_: &Path) -> bool { true }
    fn canonico_identidade(p: &Path) -> Option<PathBuf> {
        let s = p.to_string_lossy();
        Some(PathBuf::from(normalizar_caminho(&s, parece_windows(&s), true)))
    }
    fn higienizar_falso(xml: &str, notebook: &str, dir: &str, case_sensitive: bool) -> ResultadoHigienizacao {
        higienizar_fundos_com(xml, Path::new(notebook), Path::new(dir), case_sensitive, negar_pdf, canonico_identidade, sempre_regular)
    }

    #[test]
    fn solid_valido_aspas_simples_espacos_e_rejeicoes() {
        let extra = xml_pagina(r##"<background type="solid" color="#112233Aa" style="lined" onload="alert(1)" />"##);
        let res = higienizar_falso(&extra, "/tmp/aula/caderno.xopp", "/tmp/aula", true);
        assert!(!res.background_ignored && res.attach_copies.is_empty());
        assert_eq!(res.xml, xml_pagina(r##"<background type="solid" color="#112233Aa" style="lined"/>"##));

        let simples = xml_pagina("<background\n  type = 'solid'\tcolor = '#ffffffff' style = 'plain' / >");
        let res_s = higienizar_falso(&simples, "/tmp/aula/c.xopp", "/tmp/aula", true);
        assert!(!res_s.background_ignored && res_s.xml == xml_pagina(FUNDO_BRANCO));

        let invalidos = [
            r##"<background type="solid" color="#fff" style="plain"/>"##,
            r##"<background type="solid" color="#gggggggg" style="plain"/>"##,
            r##"<background type="solid" color="#ffffffff" style="Lined"/>"##,
            r##"<background type="solid" color="#ffffffff" style="plain" filename="a.pdf"/>"##,
            r#"<background type="desconhecido" filename="a.pdf"/>"#,
            r#"<background type="pdf" domain="outro" filename="a.pdf"/>"#,
        ];
        for tag in invalidos {
            let r = higienizar_falso(&xml_pagina(tag), "/tmp/aula/c.xopp", "/tmp/aula", true);
            assert!(r.background_ignored && r.xml == xml_pagina(FUNDO_BRANCO), "tag: {tag}");
        }
    }

    #[test]
    fn pixmap_clone_valido_e_fora_de_faixa() {
        let branco = FUNDO_BRANCO;
        let ok = xml_duas(branco, r#"<background type="pixmap" domain="clone" filename="0"/>"#);
        let res = higienizar_falso(&ok, "/tmp/aula/c.xopp", "/tmp/aula", true);
        assert!(!res.background_ignored && res.xml.contains(r#"domain="clone" filename="0""#));

        let invalidos = [
            xml_pagina(r#"<background type="pixmap" domain="clone" filename="0"/>"#),
            xml_duas(r#"<background type="pixmap" domain="clone" filename="1"/>"#, branco),
            xml_duas(branco, r#"<background type="pixmap" domain="clone" filename="99"/>"#),
            xml_duas(branco, r#"<background type="pixmap" domain="clone" filename="abc"/>"#),
            xml_duas(branco, r#"<background type="pixmap" domain="clone" filename=""/>"#),
            xml_duas(branco, r#"<background type="pdf" domain="clone" filename="0"/>"#),
            r#"<xournal><background type="pixmap" domain="clone" filename="0"/><page/></xournal>"#.into(),
        ];
        for xml in invalidos {
            let r = higienizar_falso(&xml, "/tmp/aula/c.xopp", "/tmp/aula", true);
            assert!(r.background_ignored && !r.xml.contains(r#"domain="clone""#), "xml: {xml}");
        }
    }

    #[test]
    fn pdf_absolute_autorizado_entidades_unicode_e_negacao_vizinho() {
        let pdf_uni = PathBuf::from("/cursos/café-α.pdf");
        let xml_uni = xml_pagina(r#"<background type="&#112;df" domain='absolute' filename="/cursos/café-α.pdf" pageno="3"/>"#);
        let r_uni = higienizar_fundos_com(&xml_uni, Path::new("/tmp/aula/c.xopp"), Path::new("/tmp/aula"), true, aceitar_pdf_exato(pdf_uni), canonico_identidade, sempre_regular);
        assert!(!r_uni.background_ignored);
        assert_eq!(r_uni.xml, xml_pagina(r#"<background type="pdf" domain="absolute" filename="/cursos/café-α.pdf" pageno="3"/>"#));

        let pdf_q = PathBuf::from(r#"/tmp/aula/com"aspas.pdf"#);
        let xml_q = xml_pagina(r#"<background type="pdf" domain="absolute" filename="com&quot;aspas.pdf" pageno="1"/>"#);
        let r_q = higienizar_fundos_com(&xml_q, Path::new("/tmp/aula/c.xopp"), Path::new("/tmp/aula"), true, aceitar_pdf_exato(pdf_q), canonico_identidade, sempre_regular);
        assert!(!r_q.background_ignored && r_q.xml.contains("com&quot;aspas.pdf") && !r_q.xml.contains("&amp;quot;"));

        let pdf_a = PathBuf::from("/tmp/aula/a.pdf");
        let xml_a = xml_pagina(r#"<background type="pdf" domain="absolute" filename="a.pdf" pageno="x"/>"#);
        let r_a = higienizar_fundos_com(&xml_a, Path::new("/tmp/aula/c.xopp"), Path::new("/tmp/aula"), true, aceitar_pdf_exato(pdf_a), canonico_identidade, sempre_regular);
        assert!(!r_a.background_ignored && r_a.xml == xml_pagina(r#"<background type="pdf" domain="absolute" filename="/tmp/aula/a.pdf"/>"#));

        // #213: nem o vizinho do `.xopp` é autorizado sem `autorizar_pdf`.
        for fn_val in ["/fora/segredo.pdf", "vizinho.pdf", "/tmp/aula/vizinho.pdf"] {
            let xml = xml_pagina(&format!(r#"<background type="pdf" domain="absolute" filename="{fn_val}" pageno="1"/>"#));
            let r = higienizar_falso(&xml, "/tmp/aula/c.xopp", "/tmp/aula", true);
            assert!(r.background_ignored && r.xml == xml_pagina(FUNDO_BRANCO), "fn: {fn_val}");
        }

        // Emite o caminho canônico retornado por `autorizar_pdf`, nunca a entrada decorada.
        let xml_dec = xml_pagina(r#"<background type="pdf" domain="absolute" filename="/cursos/Aula.pdf (p. 3)" pageno="3"/>"#);
        let r_dec = higienizar_fundos_com(
            &xml_dec,
            Path::new("/tmp/aula/c.xopp"),
            Path::new("/tmp/aula"),
            true,
            |p| p.to_string_lossy().contains("Aula.pdf").then(|| PathBuf::from("/cursos/Aula.pdf")),
            canonico_identidade,
            sempre_regular,
        );
        assert!(!r_dec.background_ignored);
        assert_eq!(r_dec.xml, xml_pagina(r#"<background type="pdf" domain="absolute" filename="/cursos/Aula.pdf" pageno="3"/>"#));
    }

    #[test]
    fn pixmap_absolute_imediato_e_case_sensitivity() {
        let ok = xml_pagina(r#"<background type="pixmap" domain="absolute" filename="anotações.png"/>"#);
        let r_ok = higienizar_falso(&ok, "/tmp/aula/c.xopp", "/tmp/aula", true);
        assert!(!r_ok.background_ignored);
        assert_eq!(r_ok.xml, xml_pagina(r#"<background type="pixmap" domain="absolute" filename="/tmp/aula/anotações.png"/>"#));

        for tag in [
            r#"<background type="pixmap" domain="absolute" filename="/fora/img.png"/>"#,
            r#"<background type="pixmap" domain="absolute" filename="sub/img.png"/>"#,
            r#"<background type="pixmap" domain="absolute" filename="../aula2/img.png"/>"#,
        ] {
            let r = higienizar_falso(&xml_pagina(tag), "/tmp/aula/c.xopp", "/tmp/aula", true);
            assert!(r.background_ignored && r.xml == xml_pagina(FUNDO_BRANCO), "tag: {tag}");
        }
        let caixa = xml_pagina(r#"<background type="pixmap" domain="absolute" filename="/tmp/Aula/img.png"/>"#);
        assert!(higienizar_falso(&caixa, "/tmp/aula/c.xopp", "/tmp/aula", true).background_ignored);
        assert!(!higienizar_falso(&caixa, "/tmp/aula/c.xopp", "/tmp/aula", false).background_ignored);
    }

    #[test]
    fn nome_attach_seguro_rejeita_quebra_de_linha_e_retorno() {
        assert!(nome_attach_seguro("comum.png"));
        assert!(!nome_attach_seguro("perigoso\n.png"));
        assert!(!nome_attach_seguro("perigoso\r.png"));
    }

    #[test]
    fn attach_valido_e_ataques_traversal_prefixo_diretorio_symlink() {
        let tmp = DirTemp::criar("summa-fundo-attach");
        let dir_aula = tmp.0.join("aula");
        let dir_fora = tmp.0.join("fora");
        std::fs::create_dir_all(&dir_aula).unwrap();
        std::fs::create_dir_all(&dir_fora).unwrap();
        let caderno = dir_aula.join("aula.xopp");
        let anexo_pdf = dir_aula.join("aula.xopp.bg_1.pdf");
        let anexo_png = dir_aula.join("aula.xopp.café.png");
        std::fs::write(&caderno, b"").unwrap();
        std::fs::write(&anexo_pdf, b"%PDF").unwrap();
        std::fs::write(&anexo_png, b"\x89PNG").unwrap();
        std::fs::create_dir_all(dir_aula.join("aula.xopp.pasta")).unwrap();

        let xml_ok = xml_duas(
            r#"<background type="pdf" domain="attach" filename="bg_1.pdf" pageno="2"/>"#,
            r#"<background type="pixmap" domain="attach" filename="café.png" pageno="9"/>"#,
        );
        let r_ok = higienizar_fundos(&xml_ok, &caderno, &dir_aula, negar_pdf, canonico_sem_prefixo_windows);
        assert!(!r_ok.background_ignored);
        assert_eq!(r_ok.attach_copies, vec![
            CopiaAnexo { origem: canonico_sem_prefixo_windows(&anexo_pdf).unwrap(), nome_arquivo: "bg_1.pdf".into() },
            CopiaAnexo { origem: canonico_sem_prefixo_windows(&anexo_png).unwrap(), nome_arquivo: "café.png".into() },
        ]);
        assert!(r_ok.xml.contains(r#"filename="bg_1.pdf" pageno="2"/>"#));
        assert!(r_ok.xml.contains(r#"filename="café.png"/>"#));

        for nome in ["../evil", "a/b", r"a\b", ".", "foo/../bar", "foo..bar", "", "&#x2e;&#x2e;/x", "ok.png&#0;evil", "ok.png&#10;evil", "ok.png&#13;evil", "bg.pdf:secret", "C:evil.pdf"] {
            let xml = xml_pagina(&format!(r#"<background type="pdf" domain="attach" filename="{nome}"/>"#));
            let r = higienizar_falso(&xml, "/tmp/aula/c.xopp", "/tmp/aula", true);
            assert!(r.background_ignored && r.attach_copies.is_empty() && r.xml == xml_pagina(FUNDO_BRANCO), "nome: {nome:?}");
        }

        let xml_pref = xml_pagina(r#"<background type="pixmap" domain="attach" filename="segredo.png"/>"#);
        let r_pref = higienizar_fundos_com(&xml_pref, Path::new("/tmp/aula/c.xopp"), Path::new("/tmp/aula"), true, negar_pdf, |p| {
            if p.to_string_lossy().ends_with("segredo.png") { Some(PathBuf::from("/tmp/aula2/segredo.png")) } else { canonico_identidade(p) }
        }, sempre_regular);
        assert!(r_pref.background_ignored && r_pref.attach_copies.is_empty());

        let r_dir = higienizar_fundos(&xml_pagina(r#"<background type="pixmap" domain="attach" filename="pasta"/>"#), &caderno, &dir_aula, negar_pdf, canonico_sem_prefixo_windows);
        assert!(r_dir.background_ignored && r_dir.attach_copies.is_empty());

        #[cfg(unix)]
        {
            let segredo = dir_fora.join("segredo.pdf");
            std::fs::write(&segredo, b"%PDF").unwrap();
            std::os::unix::fs::symlink(&segredo, dir_aula.join("aula.xopp.link.pdf")).unwrap();
            let r_link = higienizar_fundos(&xml_pagina(r#"<background type="pdf" domain="attach" filename="link.pdf"/>"#), &caderno, &dir_aula, negar_pdf, canonico_sem_prefixo_windows);
            assert!(r_link.background_ignored && r_link.attach_copies.is_empty());

            // Symlink interno: CopiaAnexo.origem deve apontar para real_src, não para o symlink.
            std::os::unix::fs::symlink(&anexo_pdf, dir_aula.join("aula.xopp.interno.pdf")).unwrap();
            let r_int = higienizar_fundos(&xml_pagina(r#"<background type="pdf" domain="attach" filename="interno.pdf"/>"#), &caderno, &dir_aula, negar_pdf, canonico_sem_prefixo_windows);
            assert!(!r_int.background_ignored);
            assert_eq!(r_int.attach_copies, vec![CopiaAnexo { origem: canonico_sem_prefixo_windows(&anexo_pdf).unwrap(), nome_arquivo: "interno.pdf".into() }]);
        }
    }

    #[test]
    fn ataques_parser_entidades_duplicados_aspas_e_injecao() {
        let casos = [
            r#"<background type="pdf" domain="attach" filename="&externa;"/>"#,
            r#"<background type="pdf" domain="absolute" filename="a&b.pdf"/>"#,
            r#"<background type="pdf" domain="absolute" filename="&#xZZZZ;.pdf"/>"#,
            r#"<background type="pdf" domain="absolute" filename="&#xD800;.pdf"/>"#,
            r#"<background type="pixmap" domain="absolute" filename="ok.png&#0;evil"/>"#,
            r#"<background type="pixmap" domain="absolute" filename="ok.png&#x0;evil"/>"#,
            r#"<background type="pixmap" domain="absolute" filename="a&#10;b&#13;c.png"/>"#,
            r#"<background type="pdf" domain="absolute" filename="&#99999999;.pdf"/>"#,
            r#"<background type="pdf" domain="absolute" filename="&entidadelongademais;"/>"#,
            r#"<background type="solid" type="pdf" filename="/fora.pdf"/>"#,
            r##"<background type="solid" color="#ffffffff" style="plain" / extra>"##,
            r#"<background type="pdf" domain="absolute" filename='x"><script>'/>"#,
            r#"<background type="pdf" filename="sem-fechar.pdf>"#,
        ];
        for tag in casos {
            let r = higienizar_falso(&xml_pagina(tag), "/tmp/aula/c.xopp", "/tmp/aula", true);
            assert!(r.background_ignored && r.xml.contains(FUNDO_BRANCO) && !r.xml.contains("<script>"), "tag: {tag}");
        }
    }

    #[test]
    fn tags_parecidas_page_vazia_e_caminhos_windows() {
        let xml = r##"<xournal><backgrounds/><page/><page><backgroundColor/><background type="solid" color="#000000ff" style="graph"/></page></xournal>"##;
        let r = higienizar_falso(xml, "/tmp/aula/c.xopp", "/tmp/aula", true);
        assert!(!r.background_ignored && r.xml.contains("<backgrounds/>") && r.xml.contains("<backgroundColor/>"));
        assert!(r.xml.contains(r##"<background type="solid" color="#000000ff" style="graph"/>"##));

        assert!(!sob_diretorio(r"C:\aula2\x.png", r"C:\aula", false));
        assert!(sob_diretorio(r"c:/AULA/sub/x.png", r"C:\aula", false));
        assert!(arquivo_imediato(r"c:/AULA/x.png", r"C:\aula", false));
        assert!(!arquivo_imediato(r"C:\aula\sub\x.png", r"C:\aula", false));
        assert!(sob_diretorio("/a/b", "/", true) && arquivo_imediato("/a", "/", true) && !arquivo_imediato("/a/b", "/", true));
    }

    #[test]
    fn pixmap_absoluto_resolvido_com_quebra_de_linha_vira_fundo_branco() {
        let alvo = PathBuf::from("/tmp/aula/perigoso\n.png");
        let canonico_alvo = {
            let alvo = alvo.clone();
            move |p: &Path| {
                if p == Path::new("/tmp/aula/limpo.png") {
                    Some(alvo.clone())
                } else {
                    canonico_identidade(p)
                }
            }
        };
        let xml = xml_pagina(r#"<background type="pixmap" domain="absolute" filename="limpo.png"/>"#);
        let res = higienizar_fundos_com(
            &xml,
            Path::new("/tmp/aula/c.xopp"),
            Path::new("/tmp/aula"),
            true,
            negar_pdf,
            canonico_alvo,
            sempre_regular,
        );
        assert!(res.background_ignored);
        assert!(res.xml.contains(FUNDO_BRANCO));
        assert!(!res.xml.contains("perigoso"));
    }

    #[test]
    fn pre_validacoes_zip_doctype_too_large_utf8_e_ponta_a_ponta() {
        assert_eq!(validar_magic_zip(&[0x50, 0x4b, 0x03, 0x04]), Err(ErroXmlCaderno::ZipUnsupported));
        assert_eq!(validar_xml_caderno("<!DOCTYPE x><x/>").unwrap_err().codigo(), "doctype");
        assert_eq!(validar_xml_caderno("<!ENTITY y 'z'><x/>").unwrap_err().codigo(), "doctype");
        // 1.5.3 `hasUnsafeDoctype` é sensível à caixa.
        assert!(validar_xml_caderno("<!doctype x><x/>").is_ok());

        let gigante = "a".repeat(NOTEBOOK_MAX_XML_BYTES + 1);
        assert_eq!(validar_xml_caderno(&gigante).unwrap_err().codigo(), "tooLarge");
        assert_eq!(descomprimir_e_validar_xml(&[0x50, 0x4b], 64, |_, _| Ok(vec![])).unwrap_err().codigo(), "zipUnsupported");
        assert_eq!(descomprimir_e_validar_xml(&[0x1f, 0x8b], 8, |_, _| Ok(vec![b'x'; 9])).unwrap_err().codigo(), "tooLarge");
        assert_eq!(descomprimir_e_validar_xml(&[0x1f, 0x8b], 8, |_, _| Ok(vec![0xff])).unwrap_err().codigo(), "badFormat");
        assert_eq!(descomprimir_e_validar_xml(&[0x1f, 0x8b], 64, |_, _| Ok(b"<xournal/>".to_vec())).unwrap(), "<xournal/>");

        let xml = xml_pagina(FUNDO_BRANCO);
        let ok = validar_e_higienizar_xml(&[0x1f, 0x8b], &xml, Path::new("/tmp/aula/c.xopp"), Path::new("/tmp/aula"), true, negar_pdf, canonico_identidade, sempre_regular).unwrap();
        assert!(!ok.background_ignored && ok.xml == xml);
        let err = validar_e_higienizar_xml(&[0x50, 0x4b], &xml, Path::new("/tmp/aula/c.xopp"), Path::new("/tmp/aula"), true, negar_pdf, canonico_identidade, sempre_regular).unwrap_err();
        assert_eq!(err.codigo(), "zipUnsupported");
    }
}
