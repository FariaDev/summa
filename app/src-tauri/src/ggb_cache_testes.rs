//! Testes do cache do GeoGebra por matéria: o formato do
//! `desk/ggb-cache.cjs` (`trim`, base64, teto 400000), a escrita crua, o
//! apagar ausente tolerado e a regra de id da 1.5.3 (`desk/ggb-cache.cjs:22,29`:
//! aceita `Cálculo I`, `.`, `..` no nome; id com `/` vira subcaminho e falha ao
//! gravar/ler vazio como lá; `../x` que sairia de `<casca>/ggb` é recusado com
//! o recebido e o formato esperado).

use super::{apagar_cache, gravar_cache, id_valido, ler_cache, MAX_GGB_CHARS};

fn pasta_teste(nome: &str) -> std::path::PathBuf {
    let pasta = std::env::temp_dir().join(format!(
        "summa-nativo-ggb-cache-{nome}-{}",
        std::process::id()
    ));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).expect("pasta de teste");
    pasta
}

#[test]
fn gravar_ler_apagar_como_cache_fiel() {
    let dir = pasta_teste("ida-volta");
    assert_eq!(ler_cache(&dir, "curso-a").unwrap(), "", "ausente vira string vazia");

    gravar_cache(&dir, "curso-a", "QUJD").unwrap();
    assert_eq!(
        std::fs::read_to_string(dir.join("ggb").join("curso-a.b64")).unwrap(),
        "QUJD",
        "o arquivo fica em <casca>/ggb/<id>.b64 com o valor cru"
    );
    assert_eq!(ler_cache(&dir, "curso-a").unwrap(), "QUJD");

    std::fs::write(dir.join("ggb").join("curso-a.b64"), "  QUJD\r\n").unwrap();
    assert_eq!(ler_cache(&dir, "curso-a").unwrap(), "QUJD", "read apara o texto como trim()");
    std::fs::write(dir.join("ggb").join("curso-a.b64"), "QUJD\r\nREVG").unwrap();
    assert_eq!(ler_cache(&dir, "curso-a").unwrap(), "QUJD\r\nREVG", "quebra de linha interna é base64 aceito");
    std::fs::write(dir.join("ggb").join("curso-a.b64"), "   \n").unwrap();
    assert_eq!(ler_cache(&dir, "curso-a").unwrap(), "", "só espaços vira vazio");
    std::fs::write(dir.join("ggb").join("curso-a.b64"), "QU JD").unwrap();
    assert_eq!(ler_cache(&dir, "curso-a").unwrap(), "", "fora do alfabeto base64 vira vazio");

    let no_teto = "A".repeat(MAX_GGB_CHARS);
    std::fs::write(dir.join("ggb").join("curso-a.b64"), &no_teto).unwrap();
    assert_eq!(ler_cache(&dir, "curso-a").unwrap().len(), MAX_GGB_CHARS, "teto exato é aceito");
    let acima = format!("{}A", "A".repeat(MAX_GGB_CHARS));
    std::fs::write(dir.join("ggb").join("curso-a.b64"), &acima).unwrap();
    assert_eq!(ler_cache(&dir, "curso-a").unwrap(), "", "acima de 400000 caracteres vira vazio");

    apagar_cache(&dir, "curso-a").unwrap();
    assert!(!dir.join("ggb").join("curso-a.b64").exists());
    apagar_cache(&dir, "curso-a").unwrap();
    assert_eq!(ler_cache(&dir, "curso-a").unwrap(), "");
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn aceita_ids_reais_da_153_com_acento_espaco_e_pontos() {
    let dir = pasta_teste("ids-fieis");
    for id in ["Cálculo I", "Calculus I", ".", "..", "a..b"] {
        gravar_cache(&dir, id, "QUJD").unwrap_or_else(|erro| panic!("id aceito pela 1.5.3 {id:?}: {erro}"));
        assert_eq!(ler_cache(&dir, id).unwrap(), "QUJD", "grava e lê {id:?}");
        apagar_cache(&dir, id).unwrap();
        assert_eq!(ler_cache(&dir, id).unwrap(), "", "apagar remove {id:?}");
    }
    gravar_cache(&dir, "Cálculo I", "QUJD").unwrap();
    assert_eq!(
        std::fs::read_to_string(dir.join("ggb").join("Cálculo I.b64")).unwrap(),
        "QUJD",
        "o arquivo fica em <casca>/ggb/Cálculo I.b64"
    );
    gravar_cache(&dir, "..", "REVG").unwrap();
    assert!(dir.join("ggb").join("...b64").exists(), "id \"..\" vira \"...b64\" dentro de ggb");
    assert!(id_valido("Cálculo I"));
    assert!(id_valido("."));
    assert!(id_valido(".."));
    assert!(id_valido("Materia_A.2"));
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn id_com_barra_falha_ao_gravar_e_le_vazio_como_a_153() {
    let dir = pasta_teste("id-barra");
    gravar_cache(&dir, "materia/a", "QUJD").expect_err("subpasta não é criada: writeFileSync falha ENOENT");
    assert_eq!(ler_cache(&dir, "materia/a").unwrap(), "", "ler id com / devolve vazio como a 1.5.3");
    assert!(!dir.join("ggb").join("materia").exists(), "gravar não cria a subpasta do id");
    assert!(!dir.join("ggb").join("materia").join("a.b64").exists());

    // Barra invertida: no Windows é separador (falha como '/'); no macOS/Linux
    // é caractere comum do nome do arquivo (grava e lê, como a 1.5.3).
    if cfg!(windows) {
        gravar_cache(&dir, "materia\\a", "QUJD").expect_err("no Windows \\ separa caminho");
        assert_eq!(ler_cache(&dir, "materia\\a").unwrap(), "");
        assert!(!dir.join("ggb").join("materia").exists());
    } else {
        gravar_cache(&dir, "materia\\a", "QUJD").unwrap();
        assert_eq!(ler_cache(&dir, "materia\\a").unwrap(), "QUJD");
        assert!(dir.join("ggb").join("materia\\a.b64").exists());
    }
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn ids_da_prova_da_153_gravam_e_leem_igual_em_cada_so() {
    let dir = pasta_teste("ids-prova-windows");
    // `.b64` é acrescentado depois do id: `a.` vira `a..b64`, `a. ` vira
    // `a. .b64` e `a..` vira `a...b64` — o ponto/espaço final do id deixa de
    // ser final do componente, então o Win32 não apara nada (a prova no
    // runner Windows confirmou gravação e releitura).
    for id in ["a.", "a. ", "a..", " a", "con", "..", ".", "Cálculo I"] {
        gravar_cache(&dir, id, "QUJD").unwrap_or_else(|erro| panic!("id {id:?} aceito pela 1.5.3: {erro}"));
        assert_eq!(ler_cache(&dir, id).unwrap(), "QUJD", "grava e relê {id:?}");
        apagar_cache(&dir, id).unwrap();
        assert_eq!(ler_cache(&dir, id).unwrap(), "", "apagar remove {id:?}");
    }

    // `a:b`: no Windows é ADS `b.b64` do arquivo base `a` dentro de
    // `<casca>/ggb` (não é fuga: o arquivo base fica na pasta); no POSIX é o
    // arquivo literal `a:b.b64`. A 1.5.3 grava e relê nos dois.
    let dir_ads = pasta_teste("ids-ads");
    gravar_cache(&dir_ads, "a:b", "QUJD").unwrap_or_else(|erro| panic!("id \"a:b\" aceito pela 1.5.3: {erro}"));
    assert_eq!(ler_cache(&dir_ads, "a:b").unwrap(), "QUJD");
    if cfg!(windows) {
        let base = dir_ads.join("ggb").join("a");
        assert!(base.is_file(), "ADS cria o arquivo base `a` dentro de ggb");
        assert_eq!(std::fs::metadata(&base).unwrap().len(), 0, "o arquivo base fica vazio");
        // O próprio teste não pode usar `Path::join("a:b.b64")`: no Windows
        // isso tem prefixo de unidade e descarta a pasta; concatena como o
        // `caminho_cache` do porte.
        let mut caminho_stream = dir_ads.join("ggb").into_os_string();
        caminho_stream.push(std::path::MAIN_SEPARATOR.to_string());
        caminho_stream.push("a:b.b64");
        assert_eq!(
            std::fs::read_to_string(std::path::PathBuf::from(caminho_stream)).unwrap(),
            "QUJD",
            "o valor mora no stream b.b64 do arquivo a"
        );
        let nomes: Vec<String> = std::fs::read_dir(dir_ads.join("ggb"))
            .unwrap()
            .map(|entrada| entrada.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        assert_eq_set(&nomes, &["a"], "readdir mostra só o arquivo base `a` do ADS");
        // Componente com letra de unidade depois de `<casca>/ggb` também é
        // ADS dentro da pasta (`path.join` da 1.5.3 e o caminho concatenado
        // do porte não trocam a unidade).
        gravar_cache(&dir_ads, "C:foo", "REVG").unwrap();
        assert_eq!(ler_cache(&dir_ads, "C:foo").unwrap(), "REVG");
        assert!(dir_ads.join("ggb").join("C").is_file(), "`C:foo` fica em ggb\\C (ADS), sem trocar de unidade");
    } else {
        assert!(dir_ads.join("ggb").join("a:b.b64").is_file(), "no POSIX `a:b` é arquivo literal");
    }

    // `a/b` falha ENOENT porque só `<casca>/ggb` é criada; `a\b` separa no
    // Windows (mesma falha) e é nome literal no macOS/Linux.
    gravar_cache(&dir, "a/b", "QUJD").expect_err("subpasta não é criada");
    assert_eq!(ler_cache(&dir, "a/b").unwrap(), "");
    if cfg!(windows) {
        gravar_cache(&dir, "a\\b", "QUJD").expect_err("no Windows \\ separa caminho");
        assert_eq!(ler_cache(&dir, "a\\b").unwrap(), "");
        assert!(!dir.join("ggb").join("a").exists());
        assert!(!dir.join("ggb").join("a").is_dir());
    } else {
        gravar_cache(&dir, "a\\b", "QUJD").unwrap();
        assert_eq!(ler_cache(&dir, "a\\b").unwrap(), "QUJD");
        assert!(dir.join("ggb").join("a\\b.b64").is_file());
    }
    let _ = std::fs::remove_dir_all(&dir);
    let _ = std::fs::remove_dir_all(&dir_ads);
}

fn assert_eq_set(obtido: &[String], esperado: &[&str], mensagem: &str) {
    let mut a = obtido.to_vec();
    a.sort();
    let mut b: Vec<String> = esperado.iter().map(|s| s.to_string()).collect();
    b.sort();
    assert_eq!(a, b, "{mensagem}");
}

#[cfg(windows)]
#[test]
fn nomes_reservados_usam_arquivos_literais_em_vez_de_dispositivos() {
    let dir = pasta_teste("nomes-reservados");
    let base = dir.join("ggb");
    std::fs::create_dir(&base).unwrap();
    let base = base.to_str().unwrap();
    let base_literal = std::path::PathBuf::from(if base.starts_with(r"\\?\") {
        base.to_string()
    } else if let Some(unc) = base.strip_prefix(r"\\") {
        format!(r"\\?\UNC\{unc}")
    } else {
        format!(r"\\?\{base}")
    });
    let mut dispositivos = Vec::new();
    for nome in [
        "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
        "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
    ] {
        for id in [
            nome.to_string(),
            format!("{}.curso", nome.to_ascii_lowercase()),
            format!("{nome} ."),
        ] {
            let esperado = base_literal.join(format!("{id}.b64"));
            std::fs::write(&esperado, "QUJD").unwrap();
            let caminho = super::caminho_cache(&dir, &id, "teste").unwrap();
            // Falhar sem ler ou gravar no dispositivo DOS (CON pode bloquear).
            if !std::fs::metadata(caminho).is_ok_and(|meta| meta.is_file() && meta.len() == 4) {
                dispositivos.push(id);
                std::fs::remove_file(esperado).unwrap();
                continue;
            }
            assert_eq!(ler_cache(&dir, &id).unwrap(), "QUJD", "{id:?}");
            gravar_cache(&dir, &id, "REVG").unwrap();
            assert_eq!(std::fs::read_to_string(&esperado).unwrap(), "REVG", "{id:?}");
            apagar_cache(&dir, &id).unwrap();
            assert!(!esperado.exists(), "{id:?}");
        }
    }
    std::fs::remove_dir_all(&dir).unwrap();
    assert!(dispositivos.is_empty(), "não abriram o arquivo literal: {dispositivos:?}");
}

#[test]
fn id_que_escapa_ou_tem_nul_eh_recusado_com_o_recebido_e_o_esperado() {
    let dir = pasta_teste("id-inseguro");
    let invalidos = ["../fora", "a/../../fora", "a\u{0000}b", ""];
    for id in invalidos {
        for erro in [
            ler_cache(&dir, id).expect_err("ler deve recusar id inseguro"),
            gravar_cache(&dir, id, "QUJD").expect_err("gravar deve recusar id inseguro"),
            apagar_cache(&dir, id).expect_err("apagar deve recusar id inseguro"),
        ] {
            assert!(erro.contains("recebido id"), "erro nomeia o recebido: {erro}");
            assert!(
                erro.contains("esperado id texto não vazio, sem NUL e sem \"..\" que saia de <casca>/ggb"),
                "erro nomeia o formato esperado: {erro}"
            );
            if !id.contains('\0') {
                assert!(erro.contains(id) || erro.contains(&format!("{id:?}")), "erro traz o id: {erro}");
            }
        }
    }
    assert!(!dir.join("fora.b64").exists(), "nada é criado fora de <casca>/ggb/");
    assert!(!dir.join("ggb").exists(), "gravação recusada nem cria a pasta ggb");
    assert!(!id_valido("../fora"));
    assert!(!id_valido("a/../../fora"));
    assert!(!id_valido("a\0b"));
    assert!(!id_valido(""));
    if cfg!(windows) {
        // No Windows o componente `.. ` é aparado para `..` pelo SO e sairia
        // de `<casca>/ggb`; `:` antes de `..` não muda isso (ADS não é fuga).
        for id in [".. /fora", "a:b/../../fora"] {
            assert!(!id_valido(id), "fuga no Windows continua recusada: {id:?}");
            let erro = gravar_cache(&dir, id, "QUJD").expect_err("gravar deve recusar fuga");
            assert!(erro.contains("recebido id") && erro.contains("esperado id texto não vazio"), "erro traz recebido e esperado: {erro}");
        }
        assert!(!dir.join("fora.b64").exists(), "nada criado fora de ggb");
    }
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn gravar_troca_o_arquivo_inteiro_pelo_temporario() {
    let dir = pasta_teste("atomico");
    gravar_cache(&dir, "curso-a", "QUJD").unwrap();
    gravar_cache(&dir, "curso-a", "REVG").unwrap();
    assert_eq!(ler_cache(&dir, "curso-a").unwrap(), "REVG");
    let nomes: Vec<_> = std::fs::read_dir(dir.join("ggb")).unwrap().map(|e| e.unwrap().file_name()).collect();
    assert_eq!(nomes, ["curso-a.b64"], "nenhum temporário sobra ao lado");
    /* Pelo temporário, o arquivo guardado é trocado inteiro, nunca reescrito no lugar. */
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        let arquivo = dir.join("ggb").join("curso-a.b64");
        let aberto = std::fs::File::open(&arquivo).unwrap();
        gravar_cache(&dir, "curso-a", "R0hJ").unwrap();
        assert_ne!(aberto.metadata().unwrap().ino(), std::fs::metadata(&arquivo).unwrap().ino());
    }
    let _ = std::fs::remove_dir_all(&dir);
}
