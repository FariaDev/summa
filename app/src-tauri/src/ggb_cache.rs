//! Cache em disco do applet GeoGebra por matéria (`<casca>/ggb/<id>.b64`),
//! porte de `desk/ggb-cache.cjs` da 1.5.3: `ler` apara e só aceita base64
//! de até 400000 caracteres; `gravar` cria a pasta base e escreve o valor cru;
//! `apagar` remove o arquivo (ausente vale sucesso, como o
//! `rmSync({force:true})` fiel). Aceita todo id não vazio que a 1.5.3 aceita
//! (`desk/ggb-cache.cjs:22,29`: espaços, acentos, `.`, `..` e `:` no nome do
//! arquivo — no Windows `a:b` é ADS `b.b64` do arquivo `a` dentro de
//! `<casca>/ggb`); só recusa NUL e `..` que sairia de `<casca>/ggb` ao
//! normalizar `<id>.b64` com os separadores do SO (endurecimento invisível).
//! Erro diz o recebido e o formato esperado.

use std::path::{Path, PathBuf};

/// Teto do snapshot em base64 (`MAX_GGB_CHARS` do `ggb-cache.cjs`).
pub const MAX_GGB_CHARS: usize = 400_000;
const FORMATO_ID: &str = "id texto não vazio, sem NUL e sem \"..\" que saia de <casca>/ggb";

/// Separadores do SO, como o `path.join` da 1.5.3: no Windows `\` também
/// separa (no macOS/Linux é caractere comum do nome do arquivo).
fn separador_cache(c: char) -> bool {
    if cfg!(windows) {
        c == '/' || c == '\\'
    } else {
        c == '/'
    }
}

/// Segmentos normalizados de `<id>.b64` dentro de `<casca>/ggb`, como o
/// `path.join(dir, `${id}.b64`)` fiel (`.` e separadores repetidos somem,
/// `..` sobe um segmento). `None` para id vazio, com NUL ou cujo `..` sairia
/// da pasta (endurecimento invisível: a 1.5.3 deixaria escapar).
fn normalizar_id(id: &str) -> Option<Vec<String>> {
    if id.is_empty() || id.contains('\0') {
        return None;
    }
    let nome = format!("{id}.b64");
    let mut pilha: Vec<String> = Vec::new();
    for segmento in nome.split(separador_cache) {
        if segmento.is_empty() {
            continue;
        }
        if cfg!(windows) {
            if segmento == "." {
                continue;
            }
            if segmento == ".." {
                pilha.pop()?;
                continue;
            }
            /* O Windows apara espaços/pontos finais do componente; nunca
               deixar ".." virar vazio (fuga que o CI windows pegou).
               `:` num componente depois de `<casca>/ggb` é ADS do NTFS (ou
               nome inválido), nunca troca de unidade: fica dentro da pasta
               como na 1.5.3. */
            let nome = segmento.trim_end_matches([' ', '.']);
            if nome.is_empty() || nome == "." || nome == ".." {
                return None;
            }
            pilha.push(nome.to_string());
            continue;
        }
        match segmento {
            "." => continue,
            ".." => {
                pilha.pop()?;
            }
            outro => pilha.push(outro.to_string()),
        }
    }
    Some(pilha)
}

fn id_valido(id: &str) -> bool {
    normalizar_id(id).is_some()
}

#[cfg(windows)]
fn base_literal_windows(base: &Path) -> std::io::Result<PathBuf> {
    use std::ffi::OsString;
    use std::path::{Component, Prefix};

    let absoluta = std::path::absolute(base)?;
    let mut partes = absoluta.components();
    let Some(Component::Prefix(prefixo)) = partes.next() else {
        return Ok(absoluta);
    };
    let mut literal = match prefixo.kind() {
        Prefix::Disk(_) => OsString::from(r"\\?\"),
        Prefix::UNC(servidor, compartilhamento) => {
            let mut unc = OsString::from(r"\\?\UNC\");
            unc.push(servidor);
            unc.push(r"\");
            unc.push(compartilhamento);
            unc.push(partes.as_path().as_os_str());
            return Ok(unc.into());
        }
        _ => return Ok(absoluta),
    };
    literal.push(absoluta.as_os_str());
    Ok(literal.into())
}

fn caminho_cache(dir: &Path, id: &str, comando: &str) -> Result<PathBuf, String> {
    let Some(segmentos) = normalizar_id(id) else {
        return Err(format!(
            "{comando}: recebido id {id:?}; esperado {FORMATO_ID}."
        ));
    };
    let base = dir.join("ggb");
    // Como no Node, use um caminho literal no Windows: CON.b64 é um
    // arquivo do cache, não o console. Resolva a base antes de anexar o id.
    #[cfg(windows)]
    let base = base_literal_windows(&base)
        .map_err(|erro| format!("{comando}: resolver a pasta ggb falhou: {erro}"))?;
    // Concatena o texto com separador em vez de `PathBuf::push`: no Windows
    // um segmento como `a:b.b64` ou `C:foo.b64` tem prefixo de unidade para
    // o `Path::push`, que descartaria `<casca>/ggb` e resolveria o caminho
    // relativo à unidade (fuga). O `path.join` da 1.5.3 só concatena, então
    // `a:b.b64` vira ADS dentro de `<casca>/ggb` — igual ao Node.
    let mut texto = base.into_os_string();
    for segmento in segmentos {
        texto.push(std::path::MAIN_SEPARATOR.to_string());
        texto.push(segmento);
    }
    Ok(PathBuf::from(texto))
}

/// Lê o cache da matéria como o `read(id)` fiel: ausente, ilegível ou fora do
/// formato (trim vazio, mais de 400000 caracteres, caractere fora de
/// `[A-Za-z0-9+/=\r\n]`) vale string vazia; id inseguro é recusado.
pub fn ler_cache(dir: &Path, id: &str) -> Result<String, String> {
    let caminho = caminho_cache(dir, id, "casca_ggb_cache_ler")?;
    let Ok(texto) = std::fs::read_to_string(&caminho) else {
        return Ok(String::new());
    };
    let aparado = texto.trim();
    let valido = !aparado.is_empty()
        && aparado.len() <= MAX_GGB_CHARS
        && aparado
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'+' | b'/' | b'=' | b'\r' | b'\n'));
    Ok(if valido { aparado.to_string() } else { String::new() })
}

/// Grava o valor cru em `<casca>/ggb/<id>.b64`, criando só a pasta base
/// `<casca>/ggb` (como o `mkdirSync(dir)` fiel, não as subpastas do id: um id
/// com `/` ou `\` no Windows falha com ENOENT e não persiste, como na 1.5.3).
pub fn gravar_cache(dir: &Path, id: &str, valor: &str) -> Result<(), String> {
    let caminho = caminho_cache(dir, id, "casca_ggb_cache_gravar")?;
    let base = dir.join("ggb");
    std::fs::create_dir_all(&base)
        .map_err(|erro| format!("casca_ggb_cache_gravar: criar {} falhou: {erro}", base.display()))?;
    /* No Windows, `a:b.b64` é um fluxo dentro do arquivo `a`: não há troca por
       temporário (o rename falha), então esse id grava direto, como na 1.5.3. */
    if cfg!(windows) && id.contains(':') {
        return std::fs::write(&caminho, valor.as_bytes())
            .map_err(|erro| format!("casca_ggb_cache_gravar: escrita de {} falhou: {erro}", caminho.display()));
    }
    /* `gravar_atomico` criaria a subpasta de um id com barra; aqui ele falha. */
    if let Some(pai) = caminho.parent() {
        std::fs::metadata(pai)
            .map_err(|erro| format!("casca_ggb_cache_gravar: escrita de {} falhou: {erro}", caminho.display()))?;
    }
    crate::config::gravar_atomico(&caminho, valor.as_bytes())
        .map_err(|erro| format!("casca_ggb_cache_gravar: escrita de {} falhou: {erro}", caminho.display()))
}

/// Apaga o cache da matéria; arquivo ausente vale sucesso.
pub fn apagar_cache(dir: &Path, id: &str) -> Result<(), String> {
    let caminho = caminho_cache(dir, id, "casca_ggb_cache_apagar")?;
    match std::fs::remove_file(&caminho) {
        Ok(()) => Ok(()),
        Err(erro) if erro.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(erro) => Err(format!(
            "casca_ggb_cache_apagar: remover {} falhou: {erro}",
            caminho.display()
        )),
    }
}

#[tauri::command(async)]
pub fn casca_ggb_cache_ler(id: String) -> Result<String, String> {
    let dir = crate::dir_casca();
    ler_cache(Path::new(&dir), &id)
}

#[tauri::command]
pub fn casca_ggb_cache_gravar(id: String, valor: String) -> Result<(), String> {
    let dir = crate::dir_casca();
    gravar_cache(Path::new(&dir), &id, &valor)
}

#[tauri::command]
pub fn casca_ggb_cache_apagar(id: String) -> Result<(), String> {
    let dir = crate::dir_casca();
    apagar_cache(Path::new(&dir), &id)
}

#[cfg(test)]
#[path = "ggb_cache_testes.rs"]
mod testes_ggb_cache;
