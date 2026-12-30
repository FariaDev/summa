//! Consentimento do pacote offline do GeoGebra (GGB-04, lacuna 1):
//! espelho do `desk/scripts/geogebra-offline.mjs` da 1.5.3 —
//! `consentText`, `askYesNo` e `offerGeogebraOffline` — no porte.
//!
//! DECISÃO GGB-04-consentimento nº 1 (superfície): na fiel a oferta só
//! existe no terminal do setup de desenvolvimento
//! (`scripts/geogebra-offline.mjs`, chamado por `scripts/setup.mjs:43-46`
//! e por `npm run geogebra:offline`); não há tela, diálogo nem chave de
//! locale para ela no app. O porte não tem script de setup de terminal,
//! então o menor espelho fiel é a mesma superfície de terminal na porta
//! do binário: `--geogebra-offline [--yes]` roda esta oferta antes da
//! janela e sai (aceitar chama a instalação de produção de
//! `ggb_pack.rs`; recusar ou não haver terminal segue o caminho fiel:
//! nada baixa, a aba segue no applet da web). Nenhuma tela nova foi
//! inventada; a oferta pela GUI segue limite nomeado no resultado.
//! A remoção (`--remove`/`removePack` fiéis) roda no mesmo espelho: apaga
//! a pasta do pacote e anuncia a volta ao applet, como o script fiel.

use crate::ggb_pack::{instalar_pack_producao, PacoteEsperado, PACK_ESPERADO};
use std::io::{IsTerminal, Write};
use std::path::Path;

/// URL da licença citada no consentimento (a `LICENSE_URL` do script).
pub const LICENCA_URL: &str = "https://www.geogebra.org/license";
/// A pergunta s/N literal da fiel (`offerGeogebraOffline`).
pub const PERGUNTA_BAIXAR: &str = "Baixar o GeoGebra offline agora? [s/N] ";
/// Como baixar depois: o comando literal da fiel (`geogebra-offline.mjs:56,65`),
/// sem inventar o caminho do porte.
pub const COMO_BAIXAR_DEPOIS: &str = "npm run geogebra:offline";
/// A linha de sucesso do `--remove` fiel (`geogebra-offline.mjs:74`).
pub const REMOCAO_CONCLUIDA: &str = "GeoGebra offline removido; a aba volta ao applet da web.";

/// O consentimento: o que será baixado, de onde e sob qual licença
/// (o `consentText` da fiel, pt-BR fixo fora dos locales). Os valores
/// são os do pin do porte; o destino é a pasta efetiva do pacote.
/// DECISÃO nº 2: o `{unpackedMegabytes} MB no disco` da fiel (116 no
/// 932.1) não se repetiu — o descompactado do 938.0 nunca foi medido
/// e número inventado não entra no texto; fica só o download.
pub fn texto_consentimento(esperado: &PacoteEsperado, destino: &Path) -> String {
    let mb_download = (esperado.bytes as f64 / 1_048_576.0).round() as u64;
    format!(
        "GeoGebra offline: o pacote oficial {} (cerca de {mb_download} MB de download)\n\
         será baixado de {} para {}/.\n\
         Ele é do GeoGebra, sob a licença não comercial de {LICENCA_URL}: \
         uso pessoal e sem fins comerciais, com o aviso \"Made with GeoGebra®\".\n\
         A Mesa não distribui o pacote; ao baixar você aceita essa licença. \
         Sem ele, a aba GeoGebra continua usando o applet da web.",
        esperado.version,
        esperado.url,
        destino.display()
    )
}

/// A escolha da oferta (o `choice` fiel): `Sim` já consentiu, `Nao`
/// pulou sem perguntar, `Perguntar` mostra o texto e pergunta.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum EscolhaOferta {
    Sim,
    Nao,
    Perguntar,
}

/// Só s/sim/y/yes é sim (o `askYesNo` da fiel: `^\s*(s|sim|y|yes)\s*$`
/// sem distinção de caixa; vazio, `n` e qualquer outra coisa são não).
pub fn resposta_afirmativa(resposta: &str) -> bool {
    matches!(
        resposta.trim().to_ascii_lowercase().as_str(),
        "s" | "sim" | "y" | "yes"
    )
}

/// O passo opcional da oferta (o `offerGeogebraOffline` da fiel):
/// pacote válido → `"already"` sem perguntar; escolha `Nao` → nada;
/// pergunta recusada (ou sem terminal, que o `perguntar` de produção
/// resolve como não) → `"skipped"` com a dica de como baixar depois;
/// aceite → instala uma vez e avisa para reabrir; falha → `"failed"`
/// com a volta ao applet da web. Pergunta, instalação e log entram
/// por parâmetro, como lá — os testes usam fakes nomeados.
#[allow(clippy::too_many_arguments)]
pub fn oferecer_instalacao_offline(
    escolha: EscolhaOferta,
    ja_instalado: bool,
    dir: &Path,
    como_baixar_depois: &str,
    esperado: &PacoteEsperado,
    perguntar: &dyn Fn(&str) -> bool,
    instalar: &dyn Fn(&Path, &(dyn Fn(&str) + Send + Sync)) -> Result<String, String>,
    registrar: &(dyn Fn(&str) + Send + Sync),
) -> &'static str {
    if ja_instalado {
        registrar(&format!(
            "GeoGebra offline {} já está em {}.",
            esperado.version,
            dir.display()
        ));
        return "already";
    }
    if escolha == EscolhaOferta::Nao {
        return "skipped";
    }
    registrar("");
    registrar(&texto_consentimento(esperado, dir));
    if escolha == EscolhaOferta::Perguntar && !perguntar(PERGUNTA_BAIXAR) {
        registrar(&format!(
            "GeoGebra offline pulado. Para baixar depois: {como_baixar_depois}"
        ));
        return "skipped";
    }
    match instalar(dir, registrar) {
        Ok(_) => {
            registrar(&format!(
                "GeoGebra offline {} pronto em {}. Reabra a Mesa para ele valer.",
                esperado.version,
                dir.display()
            ));
            "installed"
        }
        Err(erro) => {
            registrar(&format!(
                "Não foi possível instalar o GeoGebra offline: {erro}"
            ));
            registrar(&format!(
                "A aba GeoGebra segue usando o applet da web. \
                 Tente de novo com: {como_baixar_depois}"
            ));
            "failed"
        }
    }
}

/// A pergunta no terminal (o `askYesNo` com o stdin real): sem
/// terminal (CI, pipe) a resposta é não, sem escrever nada.
fn perguntar_no_terminal(pergunta: &str) -> bool {
    if !std::io::stdin().is_terminal() {
        return false;
    }
    print!("{pergunta}");
    let _ = std::io::stdout().flush();
    let mut linha = String::new();
    let _ = std::io::stdin().read_line(&mut linha);
    resposta_afirmativa(&linha)
}

/// A instalação de produção pelo eixo síncrono da oferta: o miolo
/// assíncrono de `ggb_pack.rs` (o mesmo do comando
/// `casca_ggb_pack_instalar`) bloqueado até terminar.
fn instalar_producao(dir: &Path, registrar: &(dyn Fn(&str) + Send + Sync)) -> Result<String, String> {
    tauri::async_runtime::block_on(instalar_pack_producao(dir, registrar))
}

/// A remoção do `--remove` fiel (`geogebra-offline.mjs:72-74`): apaga a
/// pasta do pacote (o `removePack` de `ggb_pack.rs`) e anuncia a volta
/// ao applet; pasta já ausente também é sucesso, como o `rmSync` fiel.
/// Devolve o código de saída (0 no sucesso, 1 no erro do sistema).
pub fn remover_pack_terminal(dir: &Path, registrar: &dyn Fn(&str)) -> i32 {
    match crate::ggb_pack::remover_pack(dir) {
        Ok(()) => {
            registrar(REMOCAO_CONCLUIDA);
            0
        }
        Err(erro) => {
            registrar(&erro);
            1
        }
    }
}

/// A oferta pedida na linha de comando: `--geogebra-offline` presente
/// manda; `--yes` é o consentimento dado; `--remove` é a remoção do
/// pacote (como o `--remove` fiel, nunca vira instalação).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct OfertaDaLinhaDeComando {
    pub escolha: EscolhaOferta,
    pub remover: bool,
}

/// Lê `--geogebra-offline [--yes] [--remove]` dos argumentos; sem a
/// flag principal, nenhuma oferta (o app abre a janela como sempre).
pub fn oferta_dos_argumentos<'a>(args: impl Iterator<Item = &'a str>) -> Option<OfertaDaLinhaDeComando> {
    let mut oferta = false;
    let mut escolha = EscolhaOferta::Perguntar;
    let mut remover = false;
    for arg in args {
        match arg {
            "--geogebra-offline" => oferta = true,
            "--yes" => escolha = EscolhaOferta::Sim,
            "--remove" => remover = true,
            _ => {}
        }
    }
    oferta.then_some(OfertaDaLinhaDeComando { escolha, remover })
}

/// Roda a oferta no terminal e devolve o código de saída: `failed`
/// vale 1 (o `process.exitCode=1` fiel); `--remove` apaga o pacote e
/// anuncia a volta ao applet (o `--remove` do script fiel).
pub fn executar_oferta_terminal(oferta: &OfertaDaLinhaDeComando) -> i32 {
    let dir = crate::ggb::diretorio_do_pack();
    executar_oferta_terminal_em(&dir, oferta)
}

/// A oferta com a pasta do pacote injetada: o miolo de
/// `executar_oferta_terminal` separado da leitura da env (os testes rodam
/// remoção/instalação nos dois passes sem depender da costura).
pub fn executar_oferta_terminal_em(dir: &Path, oferta: &OfertaDaLinhaDeComando) -> i32 {
    if oferta.remover {
        return remover_pack_terminal(dir, &|linha: &str| println!("{linha}"));
    }
    let resultado = oferecer_instalacao_offline(
        oferta.escolha,
        crate::ggb::pack_instalado(dir),
        dir,
        COMO_BAIXAR_DEPOIS,
        &PACK_ESPERADO,
        &perguntar_no_terminal,
        &instalar_producao,
        &|linha: &str| println!("{linha}"),
    );
    if resultado == "failed" {
        1
    } else {
        0
    }
}

#[cfg(test)]
#[path = "ggb_consentimento_testes.rs"]
mod testes_ggb_consentimento;
