//! Testes do consentimento do pacote offline (GGB-04, lacuna 1),
//! espelhando `desk/tests/geogebra-offline-script.test.mjs` da 1.5.3:
//! só baixa com consentimento, recusa não instala nada, falha não
//! derruba a oferta. Pergunta, instalação e log são fakes nomeados
//! (`EspiaoOferta`); a integração usa zip sintético montado aqui e a
//! instalação real de `ggb_pack.rs` — nunca o pacote real.

use super::{
    executar_oferta_terminal_em, oferecer_instalacao_offline, oferta_dos_argumentos,
    remover_pack_terminal, resposta_afirmativa, texto_consentimento, EscolhaOferta,
    OfertaDaLinhaDeComando, COMO_BAIXAR_DEPOIS, PERGUNTA_BAIXAR, REMOCAO_CONCLUIDA,
};
use crate::ggb_pack::testes_ggb_pack::{montar_zip, pasta_teste, EntradaZip};
use crate::ggb_pack::{
    extrair_com_leitor_zip, instalar_pack, sha256_hex, PacoteEsperado, PACK_ESPERADO,
};
use std::sync::Mutex;
use std::path::{Path, PathBuf};

/// Espião da oferta: registra perguntas, instalações e linhas.
struct EspiaoOferta {
    resposta: bool,
    erro_instalacao: Option<String>,
    perguntas: Mutex<Vec<String>>,
    instalacoes: Mutex<Vec<PathBuf>>,
    linhas: Mutex<Vec<String>>,
}

impl EspiaoOferta {
    fn novo(resposta: bool) -> Self {
        Self {
            resposta,
            erro_instalacao: None,
            perguntas: Mutex::new(Vec::new()),
            instalacoes: Mutex::new(Vec::new()),
            linhas: Mutex::new(Vec::new()),
        }
    }

    fn saida(&self) -> String {
        self.linhas.lock().unwrap().join("\n")
    }

    fn oferecer(&self, escolha: EscolhaOferta, ja_instalado: bool, dir: &Path) -> &'static str {
        oferecer_instalacao_offline(
            escolha,
            ja_instalado,
            dir,
            COMO_BAIXAR_DEPOIS,
            &PACK_ESPERADO,
            &|pergunta| {
                self.perguntas.lock().unwrap().push(pergunta.to_string());
                self.resposta
            },
            &|alvo, _registrar| {
                self.instalacoes.lock().unwrap().push(alvo.to_path_buf());
                match &self.erro_instalacao {
                    Some(erro) => Err(erro.clone()),
                    None => Ok("9.9.9".to_string()),
                }
            },
            &|linha| self.linhas.lock().unwrap().push(linha.to_string()),
        )
    }
}

#[test]
fn ggbconsent_texto_verbatim_ptbr_do_pin_do_porte() {
    // Template fiel (consentText da 1.5.3) com os valores do pin do
    // porte: versão, mega de download arredondado, URL oficial e o
    // destino efetivo. Sem versão em inglês: na fiel o texto é pt-BR
    // fixo fora dos locales — nenhuma chave de consentimento existe
    // em en.json/pt-BR.json (provado no RESULTADO da fatia).
    let texto = texto_consentimento(&PACK_ESPERADO, Path::new("/tmp/dados/geogebra"));
    assert_eq!(
        texto,
        "GeoGebra offline: o pacote oficial 5.4.938.0 (cerca de 32 MB de download)\n\
         será baixado de https://download.geogebra.org/installers/5.4/geogebra-math-apps-bundle-5-4-938-0.zip \
         para /tmp/dados/geogebra/.\n\
         Ele é do GeoGebra, sob a licença não comercial de https://www.geogebra.org/license: \
         uso pessoal e sem fins comerciais, com o aviso \"Made with GeoGebra®\".\n\
         A Mesa não distribui o pacote; ao baixar você aceita essa licença. \
         Sem ele, a aba GeoGebra continua usando o applet da web."
    );
}

#[test]
fn ggbconsent_nao_pula_sem_perguntar_nem_instalar() {
    let espiao = EspiaoOferta::novo(false);
    let raiz = pasta_teste("consent-nao");
    let dir = raiz.join("geogebra");
    assert_eq!(espiao.oferecer(EscolhaOferta::Nao, false, &dir), "skipped");
    assert!(espiao.perguntas.lock().unwrap().is_empty());
    assert!(espiao.instalacoes.lock().unwrap().is_empty());
    assert!(espiao.linhas.lock().unwrap().is_empty(), "nem o texto do consentimento sai");
    let _ = std::fs::remove_dir_all(&raiz);
}

#[test]
fn ggbconsent_recusa_nao_instala_e_diz_como_baixar_depois() {
    let espiao = EspiaoOferta::novo(false);
    let raiz = pasta_teste("consent-recusa");
    let dir = raiz.join("geogebra");
    assert_eq!(
        espiao.oferecer(EscolhaOferta::Perguntar, false, &dir),
        "skipped"
    );
    assert_eq!(espiao.perguntas.lock().unwrap().as_slice(), [PERGUNTA_BAIXAR]);
    assert!(espiao.instalacoes.lock().unwrap().is_empty());
    let saida = espiao.saida();
    assert!(saida.contains(COMO_BAIXAR_DEPOIS), "a saída diz como baixar depois: {saida}");
    assert!(
        saida.find("licença não comercial").unwrap() < saida.find("GeoGebra offline pulado.").unwrap(),
        "o consentimento aparece antes da recusa: {saida}"
    );
    let _ = std::fs::remove_dir_all(&raiz);
}

#[test]
fn ggbconsent_aceite_instala_uma_vez_e_avisa_reabrir() {
    let espiao = EspiaoOferta::novo(true);
    let raiz = pasta_teste("consent-aceite");
    let dir = raiz.join("geogebra");
    assert_eq!(
        espiao.oferecer(EscolhaOferta::Perguntar, false, &dir),
        "installed"
    );
    assert_eq!(espiao.instalacoes.lock().unwrap().as_slice(), [dir.as_path()]);
    let saida = espiao.saida();
    assert!(
        saida.find("licença não comercial").unwrap() < saida.find("pronto em").unwrap(),
        "a licença aparece antes do download: {saida}"
    );
    assert!(saida.contains("Reabra a Mesa"), "avisa para reabrir: {saida}");
    let _ = std::fs::remove_dir_all(&raiz);
}

#[test]
fn ggbconsent_sim_nao_pergunta() {
    let espiao = EspiaoOferta::novo(false);
    let raiz = pasta_teste("consent-sim");
    let dir = raiz.join("geogebra");
    assert_eq!(espiao.oferecer(EscolhaOferta::Sim, false, &dir), "installed");
    assert!(espiao.perguntas.lock().unwrap().is_empty(), "--yes já é o consentimento");
    let _ = std::fs::remove_dir_all(&raiz);
}

#[test]
fn ggbconsent_falha_mantem_applet_web_e_dica() {
    let mut espiao = EspiaoOferta::novo(false);
    espiao.erro_instalacao = Some("sem rede".to_string());
    let raiz = pasta_teste("consent-falha");
    let dir = raiz.join("geogebra");
    assert_eq!(espiao.oferecer(EscolhaOferta::Sim, false, &dir), "failed");
    let saida = espiao.saida();
    assert!(saida.contains("Não foi possível instalar o GeoGebra offline: sem rede"), "{saida}");
    assert!(saida.contains("applet da web"), "diz que o applet da web segue: {saida}");
    assert!(saida.contains(COMO_BAIXAR_DEPOIS), "diz como tentar de novo: {saida}");
    let _ = std::fs::remove_dir_all(&raiz);
}

#[test]
fn ggbconsent_ja_instalado_nao_pergunta_nem_instala() {
    let espiao = EspiaoOferta::novo(true);
    let raiz = pasta_teste("consent-already");
    let dir = raiz.join("geogebra");
    assert_eq!(
        espiao.oferecer(EscolhaOferta::Perguntar, true, &dir),
        "already"
    );
    assert!(espiao.perguntas.lock().unwrap().is_empty());
    assert!(espiao.instalacoes.lock().unwrap().is_empty());
    assert_eq!(
        espiao.linhas.lock().unwrap().as_slice(),
        [format!("GeoGebra offline 5.4.938.0 já está em {}.", dir.display())]
    );
    let _ = std::fs::remove_dir_all(&raiz);
}

#[test]
fn ggbconsent_resposta_afirmativa_so_s_sim_y_yes() {
    for (digitado, esperado) in [
        ("s", true),
        ("SIM", true),
        ("y", true),
        ("yes", true),
        (" sim ", true),
        ("", false),
        ("n", false),
        ("talvez", false),
    ] {
        assert_eq!(resposta_afirmativa(digitado), esperado, "{digitado:?}");
    }
}

/// O zip sintético bom da integração (as entradas do `GOOD_ENTRIES`
/// fiel): nunca o pacote real.
fn zip_sintetico_bom() -> Vec<u8> {
    montar_zip(&[
        EntradaZip { nome: "README.txt", dados: b"leia-me", modo_posix: 0 },
        EntradaZip { nome: "GeoGebra/deployggb.js", dados: b"// deploy", modo_posix: 0 },
        EntradaZip {
            nome: "GeoGebra/HTML5/5.0/web3d/web3d.nocache.js",
            dados: b"// web3d",
            modo_posix: 0,
        },
    ])
}

#[test]
fn ggbconsent_aceite_instala_pacote_sintetico_com_hash_conferido() {
    let zip = zip_sintetico_bom();
    let soma = sha256_hex(&zip);
    let esperado = PacoteEsperado {
        version: "9.9.9",
        url: "https://exemplo.test/pacote.zip",
        sha256: &soma,
        bytes: zip.len() as u64,
    };
    let raiz = pasta_teste("consent-integra-aceite");
    let dir = raiz.join("geogebra");
    let buscadas: Mutex<Vec<String>> = Mutex::new(Vec::new());
    let linhas: Mutex<Vec<String>> = Mutex::new(Vec::new());
    let instalar_real = |alvo: &Path, registrar: &(dyn Fn(&str) + Send + Sync)| {
        instalar_pack(
            alvo,
            &esperado,
            &|url| {
                buscadas.lock().unwrap().push(url.to_string());
                Ok(zip.clone())
            },
            &extrair_com_leitor_zip,
            registrar,
        )
    };
    let resultado = oferecer_instalacao_offline(
        EscolhaOferta::Perguntar,
        false,
        &dir,
        COMO_BAIXAR_DEPOIS,
        &esperado,
        &|_| true,
        &instalar_real,
        &|linha| linhas.lock().unwrap().push(linha.to_string()),
    );
    assert_eq!(resultado, "installed");
    assert_eq!(buscadas.lock().unwrap().as_slice(), ["https://exemplo.test/pacote.zip"]);
    let pack_json = std::fs::read_to_string(dir.join("pack.json")).expect("pack.json instalado");
    assert!(pack_json.contains(&format!("\"sha256\": \"{soma}\"")), "hash conferido gravado: {pack_json}");
    assert_eq!(
        std::fs::read_to_string(dir.join("GeoGebra/deployggb.js")).unwrap(),
        "// deploy"
    );
    let saida = linhas.lock().unwrap().join("\n");
    assert!(
        saida.find("Hash conferido. Extraindo…").unwrap() < saida.find("pronto em").unwrap(),
        "confere o hash antes de anunciar a instalação: {saida}"
    );
    assert_eq!(
        std::fs::read_dir(&raiz).unwrap().count(),
        1,
        "não sobra pasta temporária"
    );
    let _ = std::fs::remove_dir_all(&raiz);
}

#[test]
fn ggbconsent_recusa_nao_cria_pasta_do_pacote() {
    let zip = zip_sintetico_bom();
    let soma = sha256_hex(&zip);
    let esperado = PacoteEsperado {
        version: "9.9.9",
        url: "https://exemplo.test/pacote.zip",
        sha256: &soma,
        bytes: zip.len() as u64,
    };
    let raiz = pasta_teste("consent-integra-recusa");
    let dir = raiz.join("geogebra");
    let buscadas: Mutex<Vec<String>> = Mutex::new(Vec::new());
    let instalar_real = |alvo: &Path, registrar: &(dyn Fn(&str) + Send + Sync)| {
        instalar_pack(
            alvo,
            &esperado,
            &|url| {
                buscadas.lock().unwrap().push(url.to_string());
                Ok(zip.clone())
            },
            &extrair_com_leitor_zip,
            registrar,
        )
    };
    let resultado = oferecer_instalacao_offline(
        EscolhaOferta::Perguntar,
        false,
        &dir,
        COMO_BAIXAR_DEPOIS,
        &esperado,
        &|_| false,
        &instalar_real,
        &|_| {},
    );
    assert_eq!(resultado, "skipped");
    assert!(buscadas.lock().unwrap().is_empty(), "nem buscou a URL");
    assert!(!dir.exists(), "nada foi instalado");
    let _ = std::fs::remove_dir_all(&raiz);
}

#[test]
fn ggbconsent_argumentos_da_linha_de_comando() {
    assert_eq!(oferta_dos_argumentos(["--pdf", "x.pdf"].into_iter()), None);
    assert_eq!(oferta_dos_argumentos(["--yes"].into_iter()), None, "sem a flag principal, o app abre normal");
    assert_eq!(
        oferta_dos_argumentos(["--geogebra-offline"].into_iter()),
        Some(OfertaDaLinhaDeComando { escolha: EscolhaOferta::Perguntar, remover: false })
    );
    assert_eq!(
        oferta_dos_argumentos(["--geogebra-offline", "--yes"].into_iter()),
        Some(OfertaDaLinhaDeComando { escolha: EscolhaOferta::Sim, remover: false })
    );
    assert_eq!(
        oferta_dos_argumentos(["--geogebra-offline", "--remove"].into_iter()),
        Some(OfertaDaLinhaDeComando { escolha: EscolhaOferta::Perguntar, remover: true }),
        "a remoção é reconhecida para apagar o pacote, nunca para instalar"
    );
}

/* A remoção pelo miolo injetado roda nos dois passes (positivo e negativo):
   o caminho do pacote entra direto, sem depender da costura de env. */
#[test]
fn ggbconsent_remove_apaga_pacote_e_volta_ao_applet() {
    let raiz = pasta_teste("consent-remove");
    let dir = raiz.join("geogebra");
    std::fs::create_dir_all(dir.join("GeoGebra")).unwrap();
    std::fs::write(dir.join("GeoGebra/deployggb.js"), "// deploy").unwrap();
    std::fs::write(dir.join("pack.json"), "{}").unwrap();
    std::fs::write(raiz.join("vizinho.txt"), "fica").unwrap();
    let codigo = executar_oferta_terminal_em(
        &dir,
        &OfertaDaLinhaDeComando {
            escolha: EscolhaOferta::Perguntar,
            remover: true,
        },
    );
    let pasta_someu = !dir.exists();
    let vizinho = std::fs::read_to_string(raiz.join("vizinho.txt")).unwrap_or_default();
    let _ = std::fs::remove_dir_all(&raiz);
    assert_eq!(codigo, 0, "a remoção termina com sucesso, como o --remove fiel");
    assert!(pasta_someu, "a pasta do pacote some inteira");
    assert_eq!(vizinho, "fica", "só a pasta do pacote é apagada");
}

/* Costura viva de GGB_PACK: só compila com o predicado positivo de
   prova-motores; o complemento negativo fica no teste seguinte, pela
   resolução pura, sem tocar o cache real do usuário. */
#[cfg(any(feature = "prova-motores", debug_assertions))]
#[test]
fn ggbconsent_diretorio_do_pack_le_a_costura_de_prova() {
    let _trava = crate::prova_envs::TRAVA_ENV_TESTES
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    let raiz = pasta_teste("consent-dir-env");
    let dir = raiz.join("geogebra-pack-env");
    std::env::set_var("SUMMA_NATIVO_GGB_PACK", &dir);
    let lido = crate::ggb::diretorio_do_pack();
    std::env::remove_var("SUMMA_NATIVO_GGB_PACK");
    let _ = std::fs::remove_dir_all(&raiz);
    assert_eq!(
        lido,
        dir,
        "com prova-motores/debug a env escolhe a pasta do pacote"
    );
}

#[cfg(not(any(feature = "prova-motores", debug_assertions)))]
#[test]
fn release_negativo_ignora_ggb_pack_e_usa_a_raiz_da_casca() {
    let _trava = crate::prova_envs::TRAVA_ENV_TESTES
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    std::env::set_var("SUMMA_NATIVO_GGB_PACK", "/nao/deve/valer");
    let dir = crate::ggb::diretorio_do_pack_de(
        crate::prova_envs::ggb_pack(),
        Path::new("/raiz-casca"),
    );
    std::env::remove_var("SUMMA_NATIVO_GGB_PACK");
    assert_eq!(
        dir,
        PathBuf::from("/raiz-casca/geogebra"),
        "release sem prova-motores ignora GGB_PACK e mantém a raiz de dados"
    );
}

#[test]
fn ggbconsent_remove_anuncia_volta_e_pasta_ausente_e_sucesso() {
    let raiz = pasta_teste("consent-remove-aviso");
    let dir = raiz.join("geogebra");
    let linhas = Mutex::new(Vec::new());
    let codigo = remover_pack_terminal(&dir, &|linha| {
        linhas.lock().unwrap().push(linha.to_string())
    });
    assert_eq!(codigo, 0, "pasta ausente não é erro, como o rmSync force fiel");
    assert_eq!(
        linhas.lock().unwrap().as_slice(),
        [REMOCAO_CONCLUIDA],
        "o --remove fiel anuncia a volta ao applet mesmo sem pasta"
    );
    let _ = std::fs::remove_dir_all(&raiz);
}

#[test]
fn ggbconsent_dica_do_erro_offline_igual_a_1_5_3() {
    // A dica da janela offline é a mesma frase de desk/ggb.html:41,
    // sem comando inventado do porte.
    let pagina = include_str!("../../public/ggb.html");
    assert!(
        pagina.contains(
            "Recarregue a aba. Se continuar assim, rode npm run geogebra:offline \
             para baixar o pacote de novo."
        ),
        "a dica é a frase literal da 1.5.3"
    );
    assert!(
        !pagina.contains("summa-nativo-tauri --geogebra-offline"),
        "não inventa comando do porte na página"
    );
}
