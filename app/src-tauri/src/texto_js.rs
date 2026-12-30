//! Trechos da semântica de texto do JavaScript repetidos na fronteira:
//! `\s` do JS e limite em unidades UTF-16. O Rust nunca produz o meio-par
//! inválido que `slice` permitiria; o corte para antes do caractere seguinte.

/// Espaço reconhecido pelo `\s` do JavaScript, inclusive U+FEFF.
pub fn eh_espaco_js(c: char) -> bool {
    matches!(
        c,
        '\u{0009}'..='\u{000d}' | ' ' | '\u{00a0}' | '\u{1680}' | '\u{2000}'..='\u{200a}'
            | '\u{2028}' | '\u{2029}' | '\u{202f}' | '\u{205f}' | '\u{3000}' | '\u{feff}'
    )
}

/// `texto.replace(/\s+/g, ' ').trim()` do JavaScript.
pub fn normalizar_espacos_js(texto: &str) -> String {
    texto.split(eh_espaco_js).filter(|parte| !parte.is_empty()).collect::<Vec<_>>().join(" ")
}

/// O começo de `texto` até `limite` unidades UTF-16, sem cortar um caractere.
pub fn trecho_utf16(texto: &str, limite: usize) -> String {
    let mut unidades = 0;
    texto.chars().take_while(|c| {
        unidades += c.len_utf16();
        unidades <= limite
    }).collect()
}

#[cfg(test)]
mod testes_texto_js {
    use super::*;

    #[test]
    fn espacos_do_js_colapsam_como_replace_trim() {
        assert_eq!(normalizar_espacos_js("  guia\u{feff}\u{00a0}da\nnota  "), "guia da nota");
    }

    #[test]
    fn trecho_conta_unidades_utf16_sem_partir_caractere() {
        assert_eq!(trecho_utf16("abcde", 3), "abc");
        assert_eq!(trecho_utf16("a😀b", 3), "a😀");
        assert_eq!(trecho_utf16("a😀b", 2), "a");
    }
}
