//! Testes do GGB-04 (obtenção do pacote do GeoGebra), espelhando os de
//! `desk/tests/geogebra-pack.test.mjs` da 1.5.3: download com hash
//! conferido, troca atômica e extração segura. A busca é um fake com
//! nome (`BuscadorFalso`); a extração é a real (leitor de zip do app ou
//! o caminho de produção), contra zips montados aqui.

use super::{
    extrair_com_leitor_zip, extrair_zip_pacote, instalar_pack, mensagem_recusa_download,
    sha256_hex, verificar_zip, PacoteEsperado, PACK_BYTES, PACK_ESPERADO, PACK_URL,
};
use crate::ggb::{atender_pedido, pack_instalado, PACK_SHA256, PACK_VERSION};
use std::cell::RefCell;
use std::path::{Path, PathBuf};

pub(crate) fn pasta_teste(nome: &str) -> PathBuf {
    let pasta = std::env::temp_dir().join(format!("summa-nativo-ggb04-{nome}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).expect("pasta de teste");
    pasta
}

/// CRC-32 bitwise para montar os zips de fixture (o `crc32` do zipkit).
fn crc32_teste(dados: &[u8]) -> u32 {
    let mut crc = 0xffff_ffffu32;
    for byte in dados {
        crc ^= u32::from(*byte);
        for _ in 0..8 {
            crc = if crc & 1 != 0 { 0xedb8_8320 ^ (crc >> 1) } else { crc >> 1 };
        }
    }
    crc ^ 0xffff_ffff
}

/// Uma entrada do zip de fixture; `modo_posix` 0xa1ff marca link simbólico.
pub(crate) struct EntradaZip {
    pub(crate) nome: &'static str,
    pub(crate) dados: &'static [u8],
    pub(crate) modo_posix: u32,
}

/// Monta um zip `stored` à mão (cabeçalhos locais + diretório central),
/// com os nomes crus que o teste pedir — inclusive os hostis.
pub(crate) fn montar_zip(entradas: &[EntradaZip]) -> Vec<u8> {
    let mut saida: Vec<u8> = Vec::new();
    let mut central: Vec<u8> = Vec::new();
    for entrada in entradas {
        let crc = crc32_teste(entrada.dados);
        let nome = entrada.nome.as_bytes();
        let tamanho = entrada.dados.len() as u32;
        let offset = saida.len() as u32;
        saida.extend_from_slice(&0x0403_4b50u32.to_le_bytes());
        saida.extend_from_slice(&20u16.to_le_bytes());
        saida.extend_from_slice(&0u16.to_le_bytes());
        saida.extend_from_slice(&0u16.to_le_bytes());
        saida.extend_from_slice(&0u16.to_le_bytes());
        saida.extend_from_slice(&0u16.to_le_bytes());
        saida.extend_from_slice(&crc.to_le_bytes());
        saida.extend_from_slice(&tamanho.to_le_bytes());
        saida.extend_from_slice(&tamanho.to_le_bytes());
        saida.extend_from_slice(&(nome.len() as u16).to_le_bytes());
        saida.extend_from_slice(&0u16.to_le_bytes());
        saida.extend_from_slice(nome);
        saida.extend_from_slice(entrada.dados);
        central.extend_from_slice(&0x0201_4b50u32.to_le_bytes());
        central.extend_from_slice(&20u16.to_le_bytes());
        central.extend_from_slice(&20u16.to_le_bytes());
        central.extend_from_slice(&0u16.to_le_bytes());
        central.extend_from_slice(&0u16.to_le_bytes());
        central.extend_from_slice(&0u16.to_le_bytes());
        central.extend_from_slice(&0u16.to_le_bytes());
        central.extend_from_slice(&crc.to_le_bytes());
        central.extend_from_slice(&tamanho.to_le_bytes());
        central.extend_from_slice(&tamanho.to_le_bytes());
        central.extend_from_slice(&(nome.len() as u16).to_le_bytes());
        central.extend_from_slice(&0u16.to_le_bytes());
        central.extend_from_slice(&0u16.to_le_bytes());
        central.extend_from_slice(&0u16.to_le_bytes());
        central.extend_from_slice(&0u16.to_le_bytes());
        central.extend_from_slice(&(entrada.modo_posix << 16).to_le_bytes());
        central.extend_from_slice(&offset.to_le_bytes());
        central.extend_from_slice(nome);
    }
    let offset_central = saida.len() as u32;
    saida.extend_from_slice(&central);
    saida.extend_from_slice(&0x0605_4b50u32.to_le_bytes());
    saida.extend_from_slice(&0u16.to_le_bytes());
    saida.extend_from_slice(&0u16.to_le_bytes());
    saida.extend_from_slice(&(entradas.len() as u16).to_le_bytes());
    saida.extend_from_slice(&(entradas.len() as u16).to_le_bytes());
    saida.extend_from_slice(&(central.len() as u32).to_le_bytes());
    saida.extend_from_slice(&offset_central.to_le_bytes());
    saida.extend_from_slice(&0u16.to_le_bytes());
    saida
}

const ENTRADAS_BOAS: &[EntradaZip] = &[
    EntradaZip { nome: "README.txt", dados: b"leia-me", modo_posix: 0 },
    EntradaZip { nome: "GeoGebra/deployggb.js", dados: b"// deploy", modo_posix: 0 },
    EntradaZip {
        nome: "GeoGebra/HTML5/5.0/web3d/web3d.nocache.js",
        dados: b"// web3d",
        modo_posix: 0,
    },
];

/// O download fake nomeado: devolve o zip (ou o erro) e guarda as URLs pedidas.
struct BuscadorFalso {
    resposta: Result<Vec<u8>, String>,
    chamadas: RefCell<Vec<String>>,
}

impl BuscadorFalso {
    fn buscar(&self, url: &str) -> Result<Vec<u8>, String> {
        self.chamadas.borrow_mut().push(url.to_string());
        self.resposta.clone()
    }
}

/// O esperado da fixture (o `expectedFor` fiel): versão e URL de teste,
/// hash e tamanho do zip montado.
fn esperado_fixture<'a>(zip: &[u8], sha256: &'a str) -> PacoteEsperado<'a> {
    PacoteEsperado {
        version: "9.9.9",
        url: "https://exemplo.test/pacote.zip",
        sha256,
        bytes: zip.len() as u64,
    }
}

/// Roda o `instalar_pack` com os fakes e devolve o resultado e os logs.
fn instalar_com_fakes(
    dir: &Path,
    buscador: &BuscadorFalso,
    esperado: &PacoteEsperado,
) -> (Result<String, String>, Vec<String>) {
    let linhas: RefCell<Vec<String>> = RefCell::new(Vec::new());
    let resultado = instalar_pack(
        dir,
        esperado,
        &|url| buscador.buscar(url),
        &extrair_com_leitor_zip,
        &|linha| linhas.borrow_mut().push(linha.to_string()),
    );
    (resultado, linhas.into_inner())
}

#[test]
fn ggb04_pack_presente_valido_serve() {
    let pasta = pasta_teste("presente");
    let dir = pasta.join("geogebra");
    std::fs::create_dir_all(dir.join("GeoGebra/HTML5/5.0/web3d")).unwrap();
    std::fs::write(dir.join("GeoGebra/deployggb.js"), "// deploy").unwrap();
    std::fs::write(dir.join("GeoGebra/HTML5/5.0/web3d/web3d.nocache.js"), "// web3d").unwrap();
    let info = format!(r#"{{"version":"{PACK_VERSION}","sha256":"{PACK_SHA256}"}}"#);
    std::fs::write(dir.join("pack.json"), &info).unwrap();
    assert!(pack_instalado(&dir), "versão+hash+entrada conferem no cache");
    let (status, _, corpo) = atender_pedido(&dir, "/pack/deployggb.js");
    assert_eq!(status, 200);
    assert_eq!(corpo, b"// deploy");
    let (status, _, corpo) = atender_pedido(&dir, "/pack/HTML5/5.0/web3d/web3d.nocache.js");
    assert_eq!(status, 200);
    assert_eq!(corpo, b"// web3d");
    let _ = std::fs::remove_dir_all(&pasta);
}

#[test]
fn ggb04_pack_json_sha_divergente_recusa() {
    let pasta = pasta_teste("shadisco");
    let dir = pasta.join("geogebra");
    std::fs::create_dir_all(dir.join("GeoGebra")).unwrap();
    std::fs::write(dir.join("GeoGebra/deployggb.js"), "//").unwrap();
    let info = format!(r#"{{"version":"{PACK_VERSION}","sha256":"{}"}}"#, "a".repeat(64));
    std::fs::write(dir.join("pack.json"), &info).unwrap();
    assert!(!pack_instalado(&dir), "hash divergente no pack.json recusa o cache");
    let _ = std::fs::remove_dir_all(&pasta);
}

#[test]
fn ggb04_pack_ausente_baixa_e_instala_valido() {
    let pasta = pasta_teste("ausente");
    let dir = pasta.join("geogebra");
    let zip = montar_zip(ENTRADAS_BOAS);
    let sha = sha256_hex(&zip);
    let esperado = esperado_fixture(&zip, &sha);
    let buscador = BuscadorFalso { resposta: Ok(zip.clone()), chamadas: RefCell::new(Vec::new()) };
    let (resultado, linhas) = instalar_com_fakes(&dir, &buscador, &esperado);
    assert_eq!(resultado, Ok("9.9.9".to_string()));
    assert_eq!(buscador.chamadas.borrow().clone(), vec!["https://exemplo.test/pacote.zip"]);
    assert_eq!(
        linhas,
        vec![
            "Baixando o GeoGebra 9.9.9 de https://exemplo.test/pacote.zip…",
            "Hash conferido. Extraindo…",
        ]
    );
    assert_eq!(std::fs::read_to_string(dir.join("GeoGebra/deployggb.js")).unwrap(), "// deploy");
    let info: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(dir.join("pack.json")).unwrap()).unwrap();
    assert_eq!(info["version"], "9.9.9");
    assert_eq!(info["sha256"], sha);
    assert_eq!(info["url"], "https://exemplo.test/pacote.zip");
    let mut restos: Vec<String> = std::fs::read_dir(&pasta)
        .unwrap()
        .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    restos.sort();
    assert_eq!(restos, vec!["geogebra".to_string()], "não sobra pasta temporária");
    let _ = std::fs::remove_dir_all(&pasta);
}

#[test]
fn ggb04_sha_divergente_recusa_sem_instalar() {
    let pasta = pasta_teste("shazip");
    let dir = pasta.join("geogebra");
    let zip = montar_zip(ENTRADAS_BOAS);
    let sha_esperado = "a".repeat(64);
    let esperado = esperado_fixture(&zip, &sha_esperado);
    let buscador = BuscadorFalso { resposta: Ok(zip.clone()), chamadas: RefCell::new(Vec::new()) };
    let extraiu = std::cell::Cell::new(false);
    let linhas: RefCell<Vec<String>> = RefCell::new(Vec::new());
    let resultado = instalar_pack(
        &dir,
        &esperado,
        &|url| buscador.buscar(url),
        &|_, _| {
            extraiu.set(true);
            Ok(())
        },
        &|linha| linhas.borrow_mut().push(linha.to_string()),
    );
    let esperado_msg = format!(
        "Pacote do GeoGebra não confere: recebido {} bytes, sha256 {}; \
         esperado {} bytes, sha256 {}.",
        zip.len(),
        sha256_hex(&zip),
        zip.len(),
        sha_esperado
    );
    assert_eq!(resultado, Err(esperado_msg));
    assert!(!extraiu.get(), "não pode extrair um pacote que não confere");
    assert!(!dir.exists(), "não cria a pasta");
    assert_eq!(std::fs::read_dir(&pasta).unwrap().count(), 0, "sem restos do download");
    assert_eq!(linhas.into_inner(), vec!["Baixando o GeoGebra 9.9.9 de https://exemplo.test/pacote.zip…"]);
    let _ = std::fs::remove_dir_all(&pasta);
}

#[test]
fn ggb04_download_recusado_texto_fiel() {
    let url = "https://exemplo.test/pacote.zip";
    assert_eq!(
        mensagem_recusa_download(url, 404),
        "Download recusado: https://exemplo.test/pacote.zip respondeu 404; esperado 200."
    );
    let pasta = pasta_teste("recusa404");
    let dir = pasta.join("geogebra");
    let zip = montar_zip(ENTRADAS_BOAS);
    let sha = sha256_hex(&zip);
    let esperado = esperado_fixture(&zip, &sha);
    let buscador = BuscadorFalso {
        resposta: Err(mensagem_recusa_download(url, 404)),
        chamadas: RefCell::new(Vec::new()),
    };
    let (resultado, _) = instalar_com_fakes(&dir, &buscador, &esperado);
    assert_eq!(
        resultado,
        Err("Download recusado: https://exemplo.test/pacote.zip respondeu 404; esperado 200.".to_string())
    );
    assert!(!dir.exists());
    let _ = std::fs::remove_dir_all(&pasta);
}

#[test]
fn ggb04_pacote_sem_entrada_recusa_e_mantem_anterior() {
    let pasta = pasta_teste("sementrada");
    let dir = pasta.join("geogebra");
    let bom = montar_zip(ENTRADAS_BOAS);
    let sha_bom = sha256_hex(&bom);
    let buscador_bom = BuscadorFalso { resposta: Ok(bom.clone()), chamadas: RefCell::new(Vec::new()) };
    let (resultado, _) = instalar_com_fakes(&dir, &buscador_bom, &esperado_fixture(&bom, &sha_bom));
    assert_eq!(resultado, Ok("9.9.9".to_string()));
    let vazio = montar_zip(&[EntradaZip { nome: "README.txt", dados: b"so isso", modo_posix: 0 }]);
    let sha_vazio = sha256_hex(&vazio);
    let buscador_vazio =
        BuscadorFalso { resposta: Ok(vazio.clone()), chamadas: RefCell::new(Vec::new()) };
    let (resultado, _) = instalar_com_fakes(&dir, &buscador_vazio, &esperado_fixture(&vazio, &sha_vazio));
    assert_eq!(
        resultado,
        Err("O pacote extraído não tem GeoGebra/deployggb.js; esperado o Math Apps Bundle 9.9.9.".to_string())
    );
    assert_eq!(
        std::fs::read_to_string(dir.join("GeoGebra/deployggb.js")).unwrap(),
        "// deploy",
        "a instalação anterior continua"
    );
    let _ = std::fs::remove_dir_all(&pasta);
}

#[test]
fn ggb04_leitor_recusa_suspeito_simbolico_e_duplicado() {
    let pasta = pasta_teste("leitor");
    let destino = pasta.join("saida");
    std::fs::create_dir_all(&destino).unwrap();
    let zip_suspeito = montar_zip(&[
        EntradaZip { nome: "GeoGebra/deployggb.js", dados: b"// deploy", modo_posix: 0 },
        EntradaZip { nome: "../fugiu.txt", dados: b"x", modo_posix: 0 },
    ]);
    let arquivo = pasta.join("suspeito.zip");
    std::fs::write(&arquivo, &zip_suspeito).unwrap();
    let erro = extrair_com_leitor_zip(&arquivo, &destino).unwrap_err();
    assert_eq!(
        erro,
        "Não foi possível extrair o pacote com o leitor de zip \
         (zip com caminho suspeito (entrada 1): ../fugiu.txt); \
         esperado um zip válido do Math Apps Bundle."
    );
    assert!(!pasta.join("fugiu.txt").exists(), "nada escapou do destino");
    assert_eq!(std::fs::read_dir(&destino).unwrap().count(), 0, "nada foi escrito antes da recusa");
    let zip_link = montar_zip(&[
        EntradaZip { nome: "GeoGebra/deployggb.js", dados: b"// deploy", modo_posix: 0 },
        EntradaZip { nome: "GeoGebra/atalho", dados: b"alvo", modo_posix: 0xa1ff },
    ]);
    let arquivo_link = pasta.join("link.zip");
    std::fs::write(&arquivo_link, &zip_link).unwrap();
    let erro_link = extrair_com_leitor_zip(&arquivo_link, &destino).unwrap_err();
    assert!(erro_link.contains("zip com link simbólico: GeoGebra/atalho"), "{erro_link}");
    let zip_duplicado = montar_zip(&[
        EntradaZip { nome: "GeoGebra/deployggb.js", dados: b"um", modo_posix: 0 },
        EntradaZip { nome: "GeoGebra/deployggb.js", dados: b"dois", modo_posix: 0 },
    ]);
    let arquivo_dup = pasta.join("duplicado.zip");
    std::fs::write(&arquivo_dup, &zip_duplicado).unwrap();
    let erro_dup = extrair_com_leitor_zip(&arquivo_dup, &destino).unwrap_err();
    assert!(erro_dup.contains("zip com entrada repetida"), "{erro_dup}");
    assert_eq!(std::fs::read_dir(&destino).unwrap().count(), 0);
    let _ = std::fs::remove_dir_all(&pasta);
}

#[test]
fn ggb04_extrator_de_producao_instala() {
    let pasta = pasta_teste("producao");
    let destino = pasta.join("saida");
    std::fs::create_dir_all(&destino).unwrap();
    let arquivo = pasta.join("pacote.zip");
    std::fs::write(&arquivo, montar_zip(ENTRADAS_BOAS)).unwrap();
    extrair_zip_pacote(&arquivo, &destino).expect("o caminho de produção extrai o pacote bom");
    assert_eq!(std::fs::read_to_string(destino.join("GeoGebra/deployggb.js")).unwrap(), "// deploy");
    let _ = std::fs::remove_dir_all(&pasta);
}

#[test]
fn ggb04_pin_fixado_coerente() {
    assert!(PACK_URL.starts_with("https://download.geogebra.org/installers/"), "{PACK_URL}");
    assert!(
        PACK_URL.contains(&PACK_VERSION.replace('.', "-")),
        "a URL carrega a versão: {PACK_URL}"
    );
    assert_eq!(PACK_ESPERADO.version, PACK_VERSION);
    assert_eq!(PACK_ESPERADO.sha256, PACK_SHA256);
    assert_eq!(PACK_ESPERADO.url, PACK_URL);
    assert_eq!(PACK_ESPERADO.bytes, PACK_BYTES);
    assert_eq!(PACK_SHA256.len(), 64);
    assert!(PACK_SHA256.chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase()));
    assert!(PACK_BYTES > 1_000_000, "o zip do Math Apps Bundle passa de 1 MB");
    assert!(verificar_zip(b"zip", &PACK_ESPERADO).is_err(), "outro arquivo não confere");
}

#[test]
fn troca_que_falha_devolve_o_pacote_anterior() {
    let base = std::env::temp_dir().join(format!("summa-ggb-troca-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&base);
    let dir = base.join("pacote");
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("velho.txt"), b"velho").unwrap();
    assert!(super::trocar_pasta_final(&dir, &base.join("nao-existe")).is_err());
    assert!(dir.join("velho.txt").is_file(), "o que funcionava continua no lugar");
    let nova = base.join("nova");
    std::fs::create_dir_all(&nova).unwrap();
    std::fs::write(nova.join("novo.txt"), b"novo").unwrap();
    super::trocar_pasta_final(&dir, &nova).unwrap();
    assert!(dir.join("novo.txt").is_file() && !dir.join("velho.txt").exists());
    assert!(!base.join("pacote.anterior").exists());
    let _ = std::fs::remove_dir_all(&base);
}
