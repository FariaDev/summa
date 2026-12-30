//! Geometria da janela principal (B.9), porte fiel do `placeWindow` de
//! `desk/lib.cjs` da 1.5.3: com monitor externo, a janela vai para ele; sem
//! externo, fica no interno. Os bounds guardados só mandam dentro da tela
//! alvo, e só quando metade da barra de título (32 px) aparece na área útil.
//! Unidades lógicas (DIP), como as do Electron; a conversão para físico é
//! da borda em `lib.rs`.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use serde::{Deserialize, Serialize};

/// Retângulo lógico de limites (x, y, width, height), como o `getBounds`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Limites {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// Área útil de um monitor em unidades lógicas.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct AreaUtil {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// Altura da faixa de título que conta como "dá para arrastar" (fiel).
pub const ALTURA_TITULO: f64 = 32.0;

fn sobreposicao(a_inicio: f64, a_fim: f64, b_inicio: f64, b_fim: f64) -> f64 {
    (a_fim.min(b_fim) - a_inicio.max(b_inicio)).max(0.0)
}

/// Metade da faixa de título dentro da área útil (o `titleBarVisible` fiel).
pub fn titulo_visivel(limites: Limites, area: AreaUtil) -> bool {
    let largura = limites.width.max(0.0);
    let altura = ALTURA_TITULO.min(limites.height.max(0.0));
    if largura * altura <= 0.0 {
        return false;
    }
    let visivel_largura = sobreposicao(limites.x, limites.x + largura, area.x, area.x + area.width);
    let visivel_altura = sobreposicao(limites.y, limites.y + altura, area.y, area.y + area.height);
    visivel_largura * visivel_altura * 2.0 >= largura * altura
}

/// O tamanho guardado ou o padrão dele, com o falsy do JS fiel
/// (`savedBounds?.width || 1600`): zero e NaN valem o padrão; o
/// negativo passa e morre no piso do clamp, como lá.
fn tamanho_ou_padrao(valor: f64, padrao: f64) -> f64 {
    if valor == 0.0 || valor.is_nan() {
        padrao
    } else {
        valor
    }
}

/// O lugar da janela (o `placeWindow` fiel): `areas[0]` é o monitor
/// preferido já escolhido pela borda (externo primeiro, interno depois).
/// Sem bounds guardados visíveis, nasce 20 px dentro da área, com o tamanho
/// guardado adaptado entre os tetos 1600×1020 e os mínimos 720×650.
pub fn colocar(areas_preferidas: &[AreaUtil], guardados: Option<Limites>) -> Limites {
    let Some(area) = areas_preferidas.first() else {
        return Limites {
            x: 0.0,
            y: 0.0,
            width: guardados
                .map(|g| tamanho_ou_padrao(g.width, 1200.0).min(1600.0))
                .unwrap_or(1200.0),
            height: guardados
                .map(|g| tamanho_ou_padrao(g.height, 800.0).min(1020.0))
                .unwrap_or(800.0),
        };
    };
    if let Some(g) = guardados {
        if titulo_visivel(g, *area) {
            return g;
        }
    }
    let largura_guardada = guardados.map(|g| tamanho_ou_padrao(g.width, 1600.0)).unwrap_or(1600.0);
    let altura_guardada = guardados.map(|g| tamanho_ou_padrao(g.height, 1020.0)).unwrap_or(1020.0);
    Limites {
        x: area.x + 20.0,
        y: area.y + 20.0,
        width: largura_guardada.min(1600.0).min(area.width - 40.0).max(720.0),
        height: altura_guardada.min(1020.0).min(area.height - 40.0).max(650.0),
    }
}

/// A ficha de um monitor para a decisão fina (B.11, B9#2): a área útil,
/// se é o primário e — quando o SO responde — se é o painel interno
/// (`internal` do Electron). `None` é "o SO não disse", e a decisão cai
/// no fallback fiel pelo primário, como no `placeWindow` quando a marca
/// não vem.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct FichaMonitor {
    pub area: AreaUtil,
    pub interno: Option<bool>,
    pub primario: bool,
}

/// O índice do monitor alvo, espelho exato do par de `find` do
/// `placeWindow` fiel (`desk/lib.cjs:66-67` da 1.5.3):
/// externo = o primeiro com `internal === false`, senão o primeiro que
/// não é o primário (o externo pode ser o primário — a marca manda);
/// alvo = o externo, senão o primeiro interno, senão o primário, senão
/// o primeiro da lista. Sem monitores, `None` (a reserva de `colocar`).
pub fn indice_alvo(fichas: &[FichaMonitor]) -> Option<usize> {
    ficha_externa(fichas)
        .or_else(|| fichas.iter().position(|f| f.interno == Some(true)))
        .or_else(|| fichas.iter().position(|f| f.primario))
        .or_else(|| if fichas.is_empty() { None } else { Some(0) })
}

fn ficha_externa(fichas: &[FichaMonitor]) -> Option<usize> {
    fichas
        .iter()
        .position(|f| f.interno == Some(false))
        .or_else(|| fichas.iter().position(|f| !f.primario))
}

/// O lugar da janela sobre as fichas (B.11, B9#2): escolhe o monitor
/// pela regra fina e aplica o `colocar` fiel nele.
pub fn colocar_com_fichas(fichas: &[FichaMonitor], guardados: Option<Limites>) -> Limites {
    match indice_alvo(fichas) {
        Some(i) => colocar(&[fichas[i].area], guardados),
        None => colocar(&[], guardados),
    }
}

/// A escala que converte os limites lógicos colocados para físicos na
/// abertura: a do monitor alvo (a moldura lógica é a dele). Escala
/// torta do alvo (zero/não-finita/índice fora) cai para a da janela —
/// que nasce na primária — e as duas tortas valem 1.0.
pub fn escala_fisica_do_alvo(escales: &[f64], indice: Option<usize>, escala_da_janela: f64) -> f64 {
    let alvo = indice.and_then(|i| escales.get(i).copied());
    for candidata in [alvo, Some(escala_da_janela)] {
        if let Some(escala) = candidata.filter(|e| e.is_finite() && *e > 0.0) {
            return escala;
        }
    }
    1.0
}

/// Posição a aplicar na janela colocada. No macOS as coordenadas globais
/// já são pontos e o tao converte um físico pela escala da JANELA (que nasce
/// na primária): com a TV a 1× e a primária a 2×, -1800 virava -900 (prova
/// física de 2 monitores, 17/12/2026). Lá vai lógica; nos outros SOs, o
/// físico pela escala do monitor alvo.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum PosicaoJanela {
    Logica(f64, f64),
    Fisica(i32, i32),
}

pub fn posicao_para_aplicar(plataforma: &str, x: f64, y: f64, escala_do_alvo: f64) -> PosicaoJanela {
    if plataforma == "macos" {
        return PosicaoJanela::Logica(x, y);
    }
    PosicaoJanela::Fisica((x * escala_do_alvo) as i32, (y * escala_do_alvo) as i32)
}

/// Os bounds que o save grava, decididos dos sinais da janela: em
/// estado transitório (maximizada/minimizada/tela cheia) valem os
/// normais do espelho — nunca o frame transitório; com o mini ligado
/// vale a foto de antes (o `windowBounds()` fiel); na janela normal,
/// os limites atuais. Pura para a matriz em teste.
pub fn bounds_para_salvar(
    transiente: bool,
    mini_normais: Option<Limites>,
    atuais: Option<Limites>,
    espelho: Option<Limites>,
) -> Option<Limites> {
    if transiente {
        return espelho;
    }
    mini_normais.or(atuais)
}

/// A ordem legada da B.9/B.10 ("externo = não-primário, primário por
/// último"), mantida para os testes daquelas etapas. A escolha vigente
/// é a fina de `indice_alvo`, que corrige o caso do externo-primário.
#[allow(dead_code)]
pub fn areas_ordenadas(monitores: &[(bool, AreaUtil)]) -> Vec<AreaUtil> {
    let mut ordenadas: Vec<AreaUtil> = monitores
        .iter()
        .filter(|(e_primario, _)| !*e_primario)
        .map(|(_, area)| *area)
        .collect();
    ordenadas.extend(
        monitores
            .iter()
            .filter(|(e_primario, _)| *e_primario)
            .map(|(_, area)| *area),
    );
    ordenadas
}

/// Bounds guardados em disco (`janela-limites.json` na pasta da casca): o
/// irmão Rust do `state.bounds` que o main fiel gravava no `save`.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
pub struct LimitesGuardados {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl LimitesGuardados {
    pub fn de(l: Limites) -> Self {
        Self { x: l.x, y: l.y, width: l.width, height: l.height }
    }
    pub fn para_limites(self) -> Limites {
        Limites { x: self.x, y: self.y, width: self.width, height: self.height }
    }
    /// O objeto JSON `bounds` do estado (x/y/width/height), como o
    /// `getBounds` do Electron gravava no `desk.json` fiel.
    pub fn into_json(self) -> serde_json::Value {
        serde_json::json!({
            "x": self.x,
            "y": self.y,
            "width": self.width,
            "height": self.height,
        })
    }
}

/// Os `bounds` de um valor JSON, com a regra do `asBounds` fiel
/// (`desk-state-sanitize.cjs` da 1.5.3): objeto com x/y/width/height
/// finitos e tamanho positivo; qualquer outra forma vale "nenhum"
/// (a semente antiga só com width/height, por exemplo, cai fora).
pub fn limites_do_valor(valor: &serde_json::Value) -> Option<Limites> {
    let objeto = valor.as_object()?;
    let numero = |chave: &str| objeto.get(chave).and_then(|v| v.as_f64()).filter(|n| n.is_finite());
    let limites = Limites {
        x: numero("x")?,
        y: numero("y")?,
        width: numero("width")?,
        height: numero("height")?,
    };
    (limites.width > 0.0 && limites.height > 0.0).then_some(limites)
}

/// Os bounds do `estado.json` da casca (o `state.bounds` do `desk.json`
/// fiel): a mesma chave e o mesmo formato que a 1.5.3 lê/grava, para a
/// mesma semente valer dos dois lados. Estado ausente ou torto vale
/// "nenhum".
pub fn ler_guardados_do_estado(dir: &str) -> Option<Limites> {
    let texto = crate::config::ler_texto_com_retry(std::path::Path::new(&format!("{dir}/estado.json"))).ok()?;
    bounds_do_estado(&texto)
}

pub fn bounds_do_valor(valor: &serde_json::Value) -> Option<Limites> {
    limites_do_valor(valor.get("bounds")?)
}

pub fn bounds_do_estado(texto: &str) -> Option<Limites> {
    let valor: serde_json::Value = serde_json::from_str(texto).ok()?;
    bounds_do_valor(&valor)
}

/// Funde os bounds num `Value` já interpretado (evita re-parse/re-serialização
/// no `casca_gravar_estado`).
pub fn mesclar_bounds_no_valor(valor: &mut serde_json::Value, limites: Limites) -> Result<(), String> {
    let Limites { x, y, width, height } = limites;
    let objeto = valor.as_object_mut().ok_or_else(|| {
        "mesclar_bounds_no_estado: recebido JSON que não é objeto; esperado objeto de estado.".to_string()
    })?;
    objeto.insert(
        "bounds".to_string(),
        LimitesGuardados {
            x: x.round(),
            y: y.round(),
            width: width.round(),
            height: height.round(),
        }
        .into_json(),
    );
    Ok(())
}

/// Funde os bounds no JSON do estado sem tocar o resto (o `bounds` que
/// o `deskPayload` fiel calculava do `win.getBounds()` a cada save): o
/// save cru do renderer continua intacto, só a chave `bounds` nasce do
/// tamanho/posição reais da janela. Inteiros, como os do Electron.
pub fn mesclar_bounds_no_estado(texto: &str, limites: Limites) -> Result<String, String> {
    let mut valor: serde_json::Value = serde_json::from_str(texto).map_err(|erro| {
        format!("mesclar_bounds_no_estado: recebido JSON inválido ({erro}); esperado objeto de estado.")
    })?;
    mesclar_bounds_no_valor(&mut valor, limites)?;
    Ok(valor.to_string())
}

pub fn gravar_bounds_no_estado(dir: &str, limites: Limites) -> Result<(), String> {
    let _vez = crate::config_corrompida::trava_estado();
    let caminho = std::path::Path::new(dir).join("estado.json");
    let texto = match crate::config::ler_texto_com_retry(&caminho) {
        Ok(texto) => texto,
        Err(erro) if erro.kind() == std::io::ErrorKind::NotFound => "{}".to_string(),
        Err(erro) => return Err(format!("leitura de estado.json: {erro}")),
    };
    let texto = mesclar_bounds_no_estado(&texto, limites)?;
    crate::config::gravar_atomico(&caminho, texto.as_bytes())
}

/// Lê os limites guardados; arquivo ausente ou torto vale "nenhum".
pub fn ler_guardados(dir: &str) -> Option<Limites> {
    if let Some((_, limites)) = em_espera().0.as_ref().filter(|(d, _)| d == dir) {
        return Some(*limites);
    }
    ler_guardados_do_disco(dir)
}

fn ler_guardados_do_disco(dir: &str) -> Option<Limites> {
    let texto = crate::config::ler_texto_com_retry(std::path::Path::new(&format!("{dir}/janela-limites.json"))).ok()?;
    let g: LimitesGuardados = serde_json::from_str(&texto).ok()?;
    if g.width > 0.0
        && g.height > 0.0
        && g.width.is_finite()
        && g.height.is_finite()
        && g.x.is_finite()
        && g.y.is_finite()
    {
        Some(g.para_limites())
    } else {
        None
    }
}

/// Limites ainda fora do disco, com a pasta deles, e o número do último aviso.
static EM_ESPERA: Mutex<(Option<(String, Limites)>, u64)> = Mutex::new((None, 0));
/// Quem grava segura esta trava: o fechamento espera a gravação que já começou.
static GRAVANDO: Mutex<()> = Mutex::new(());
static RELOGIO_LIGADO: AtomicBool = AtomicBool::new(false);
const ESPERA_DOS_LIMITES: Duration = Duration::from_millis(400);

fn em_espera() -> MutexGuard<'static, (Option<(String, Limites)>, u64)> {
    EM_ESPERA.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Mover e redimensionar mandam dezenas de avisos por segundo na thread da
/// janela: aqui só a memória muda, e o disco recebe o último lugar quando o
/// gesto para (`ler_guardados` já responde com ele).
pub fn guardar_quando_parar(dir: &str, limites: Limites) {
    {
        let mut espera = em_espera();
        espera.0 = Some((dir.to_string(), limites));
        espera.1 += 1;
    }
    if RELOGIO_LIGADO.swap(true, Ordering::SeqCst) {
        return;
    }
    std::thread::spawn(|| loop {
        let antes = em_espera().1;
        std::thread::sleep(ESPERA_DOS_LIMITES);
        if em_espera().1 != antes {
            continue;
        }
        descarregar_limites();
        RELOGIO_LIGADO.store(false, Ordering::SeqCst);
        /* Um aviso entre a gravação e o desligar do relógio não fica para trás. */
        if em_espera().0.is_none() || RELOGIO_LIGADO.swap(true, Ordering::SeqCst) {
            return;
        }
    });
}

/// Grava já o que estiver esperando; o fechamento do app chama. Falhar não
/// trava nada: o próximo aviso da janela tenta de novo.
pub fn descarregar_limites() {
    let _vez = GRAVANDO.lock().unwrap_or_else(PoisonError::into_inner);
    let (Some((dir, limites)), numero) = em_espera().clone() else { return };
    let mudou = ler_guardados_do_disco(&dir).is_none_or(|g| {
        (g.x - limites.x).abs() > 0.5
            || (g.y - limites.y).abs() > 0.5
            || (g.width - limites.width).abs() > 0.5
            || (g.height - limites.height).abs() > 0.5
    });
    if mudou {
        let _ = gravar_guardados(&dir, limites);
    }
    let mut espera = em_espera();
    if espera.1 == numero {
        espera.0 = None;
    }
}

/// Grava os limites pelo caminho atômico único do projeto; quem recebe os
/// avisos da janela passa por `guardar_quando_parar`.
pub fn gravar_guardados(dir: &str, limites: Limites) -> Result<(), String> {
    let texto = serde_json::to_string(&LimitesGuardados::de(limites)).map_err(|e| {
        format!("gravar_guardados: recebido limites {limites:?}; esperado JSON serializável: {e}")
    })?;
    let caminho = std::path::Path::new(dir).join("janela-limites.json");
    crate::config::gravar_atomico(&caminho, texto.as_bytes())
}

/// Lugar da janela solta do chat lateral (B.11 fatia 13): espelho puro do
/// `resolveSidechatPlacement` fiel (`desk/sidechat-window-host.cjs`).
/// `x`/`y` ausentes = sem posição (o SO decide), como o retorno fiel de
/// só `{width, height}` sem telas.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct LateralColocada {
    pub x: Option<f64>,
    pub y: Option<f64>,
    pub width: f64,
    pub height: f64,
}

/// O `clampNumber` fiel: `Math.max(min, Math.min(max, value))` (com
/// mínimo maior que máximo — área menor que a faixa visível — vale o
/// mínimo, como no JS).
fn limitar_numero(valor: f64, minimo: f64, maximo: f64) -> f64 {
    minimo.max(maximo.min(valor))
}

/// Encostada à direita da área útil (o `dockRight` fiel): largura 400
/// (ou a área, se menor) e altura toda, no topo da área útil.
pub fn encostar_direita(area: AreaUtil) -> LateralColocada {
    let larga = if area.width > 0.0 { area.width } else { 400.0 };
    let width = 400.0f64.min(larga);
    LateralColocada {
        x: Some(area.x + larga - width),
        y: Some(area.y),
        width,
        height: if area.height > 0.0 { area.height } else { 800.0 },
    }
}

/// Limita o salvo à área mantendo ao menos 120 px da barra de título
/// visíveis (o `constrainSidechatBounds` fiel; não reusar
/// `titulo_visivel`, cuja faixa de 32 px é a da janela principal).
fn limitar_lateral(bounds: Limites, area: AreaUtil) -> LateralColocada {
    let min_largura = 240.0f64.min(area.width);
    let min_altura = 240.0f64.min(area.height);
    let width = limitar_numero(bounds.width, min_largura, area.width);
    let height = limitar_numero(bounds.height, min_altura, area.height);
    let visivel_largura = 120.0f64.min(area.width).min(width);
    LateralColocada {
        x: Some(limitar_numero(bounds.x, area.x - width + visivel_largura, area.x + area.width - visivel_largura)),
        y: Some(limitar_numero(bounds.y, area.y, area.y + area.height - 1.0)),
        width,
        height,
    }
}

/// A área do salvo com maior sobreposição (a mesma lógica `overlaps` da
/// Mesa no fiel): `None` quando não sobrepõe tela nenhuma.
fn area_do_salvo(areas: &[AreaUtil], guardados: Limites) -> Option<AreaUtil> {
    let mut melhor: Option<(AreaUtil, f64)> = None;
    for area in areas {
        let horizontal = sobreposicao(guardados.x, guardados.x + guardados.width, area.x, area.x + area.width);
        let vertical = sobreposicao(guardados.y, guardados.y + guardados.height, area.y, area.y + area.height);
        let sobreposicao_area = horizontal * vertical;
        if sobreposicao_area > 0.0 && melhor.is_none_or(|(_, melhor_area)| sobreposicao_area > melhor_area) {
            melhor = Some((*area, sobreposicao_area));
        }
    }
    melhor.map(|(area, _)| area)
}

/// Posição/tamanho da solta (o `resolveSidechatPlacement` fiel):
/// salvo sobrepondo tela → limitado a ela; salvo fora → encosta à
/// direita do primário (ou da primeira área); sem salvo → encosta à
/// direita da preferida (a tela da janela principal), senão do
/// primário/primeira; sem área nenhuma → 400×800 sem posição.
pub fn resolver_lateral(
    areas: &[AreaUtil],
    primario: Option<usize>,
    preferida: Option<usize>,
    guardados: Option<Limites>,
) -> LateralColocada {
    let area_de = |indice: Option<usize>| indice.and_then(|i| areas.get(i).copied());
    if let Some(salvo) = guardados {
        if let Some(area) = area_do_salvo(areas, salvo) {
            return limitar_lateral(salvo, area);
        }
        if let Some(area) = area_de(primario).or_else(|| areas.first().copied()) {
            return encostar_direita(area);
        }
        return LateralColocada { x: None, y: None, width: 400.0, height: 800.0 };
    }
    if let Some(area) = area_de(preferida).or_else(|| area_de(primario)).or_else(|| areas.first().copied()) {
        return encostar_direita(area);
    }
    LateralColocada { x: None, y: None, width: 400.0, height: 800.0 }
}

/// Tamanho do mini e folga até a borda da área útil (o `MINI_SIZE` e o
/// `MINI_MARGIN` de `desk/mini-mode-host.cjs` da 1.5.3, passo 9 r7).
pub const MINI_LARGURA: f64 = 360.0;
pub const MINI_ALTURA: f64 = 480.0;
pub const MINI_MARGEM: f64 = 16.0;
/// Mínimo do mini enquanto ligado (o `MINI_MIN` fiel; a Mesa tem 720×650 e
/// precisou cair antes do `setBounds` para a janela encolher).
pub const MINI_MIN_LARGURA: f64 = 300.0;
pub const MINI_MIN_ALTURA: f64 = 360.0;

/// Área da interseção de dois retângulos (o `overlapArea` fiel); 0 sem toque.
pub fn sobreposicao_area(a: Limites, b: Limites) -> f64 {
    let largura = (a.x + a.width).min(b.x + b.width) - a.x.max(b.x);
    let altura = (a.y + a.height).min(b.y + b.height) - a.y.max(b.y);
    if largura > 0.0 && altura > 0.0 {
        largura * altura
    } else {
        0.0
    }
}

fn limites_de_area(area: AreaUtil) -> Limites {
    Limites { x: area.x, y: area.y, width: area.width, height: area.height }
}

/// A área útil de maior interseção com o alvo (o miolo do `pickWorkArea`
/// fiel): `None` quando não toca tela nenhuma, sem nenhum fallback.
pub fn maior_interseccao(alvo: Limites, areas: &[AreaUtil]) -> Option<AreaUtil> {
    let mut melhor: Option<(AreaUtil, f64)> = None;
    for area in areas {
        let intersecao = sobreposicao_area(alvo, limites_de_area(*area));
        if intersecao > 0.0 && melhor.is_none_or(|(_, melhor_area)| intersecao > melhor_area) {
            melhor = Some((*area, intersecao));
        }
    }
    melhor.map(|(area, _)| area)
}

/// A tela do mini (o `pickWorkArea` fiel inteiro): maior interseção com os
/// limites dados; sem interseção, a primária; sem primária nomeada, a primeira.
pub fn area_escolhida(
    alvo: Option<Limites>,
    areas: &[AreaUtil],
    primaria: Option<AreaUtil>,
) -> Option<AreaUtil> {
    alvo.and_then(|limites| maior_interseccao(limites, areas))
        .or(primaria)
        .or_else(|| areas.first().copied())
}

/// O canto de baixo à direita da área útil, com folga (o `cornerBounds`
/// fiel): área menor que o mini encolhe o mini até ela, sem folga.
pub fn canto_do_mini(area: AreaUtil) -> Limites {
    canto_com_tamanho(area, (MINI_LARGURA, MINI_ALTURA))
}

/// O mesmo canto, com o tamanho que a pessoa deu à janela pequena.
fn canto_com_tamanho(area: AreaUtil, tamanho: (f64, f64)) -> Limites {
    let width = tamanho.0.min(area.width);
    let height = tamanho.1.min(area.height);
    let folga_x = if area.width >= width + 2.0 * MINI_MARGEM { MINI_MARGEM } else { 0.0 };
    let folga_y = if area.height >= height + 2.0 * MINI_MARGEM { MINI_MARGEM } else { 0.0 };
    Limites {
        x: (area.x + area.width - width - folga_x).round(),
        y: (area.y + area.height - height - folga_y).round(),
        width: width.round(),
        height: height.round(),
    }
}

/// Limita os bounds guardados à área (o `constrainMiniBounds` fiel):
/// tamanho entre o mínimo do mini e a área, janela inteira dentro dela.
pub fn limitar_mini(bounds: Limites, area: AreaUtil) -> Limites {
    let width = limitar_numero(bounds.width, MINI_MIN_LARGURA.min(area.width), area.width);
    let height = limitar_numero(bounds.height, MINI_MIN_ALTURA.min(area.height), area.height);
    Limites {
        x: limitar_numero(bounds.x, area.x, area.x + area.width - width).round(),
        y: limitar_numero(bounds.y, area.y, area.y + area.height - height).round(),
        width: width.round(),
        height: height.round(),
    }
}

/// Onde o mini nasce (o `resolveMiniPlacement`/`resolveMiniBounds` fiel):
/// os limites salvos da última vez, se ainda tocam alguma tela (limitados
/// a ela); senão o canto da tela onde a janela principal está. `x`/`y`
/// ausentes = só tamanho, como o retorno fiel sem tela conhecida.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct MiniColocada {
    pub x: Option<f64>,
    pub y: Option<f64>,
    pub width: f64,
    pub height: f64,
}

pub fn resolver_mini(
    areas: &[AreaUtil],
    primaria: Option<AreaUtil>,
    limites_main: Option<Limites>,
    salvo: Option<Limites>,
) -> MiniColocada {
    if let Some(guardado) = salvo {
        if let Some(area) = maior_interseccao(guardado, areas) {
            let limitada = limitar_mini(guardado, area);
            return MiniColocada {
                x: Some(limitada.x),
                y: Some(limitada.y),
                width: limitada.width,
                height: limitada.height,
            };
        }
    }
    match area_escolhida(limites_main, areas, primaria) {
        Some(area) => {
            let canto = canto_do_mini(area);
            MiniColocada {
                x: Some(canto.x),
                y: Some(canto.y),
                width: canto.width,
                height: canto.height,
            }
        }
        None => MiniColocada { x: None, y: None, width: MINI_LARGURA, height: MINI_ALTURA },
    }
}

/// Os limites normais a restaurar ao sair do mini (o `rescueBounds` fiel
/// de `desk/window-display-host.cjs`, com o `placeWindow` sobre a primária
/// só): alvo visível em alguma tela fica como está; fora de todas, volta
/// à primária pelo `colocar` (offset 20 e clamp fiéis).
pub fn resgatar_normais(bounds: Limites, areas: &[AreaUtil], primaria: Option<AreaUtil>) -> Limites {
    if areas.iter().any(|area| titulo_visivel(bounds, *area)) {
        return bounds;
    }
    match primaria {
        Some(area) => colocar(&[area], Some(bounds)),
        None => bounds,
    }
}

/// A barra de título do chat lateral visível na área (o `sidechatTitleVisible`
/// fiel de `desk/sidechat-window-host.cjs:86-92`): o topo dentro da área útil e
/// ao menos 120 px (ou a largura da janela/área, se menor) na horizontal.
pub fn titulo_lateral_visivel(bounds: Limites, area: AreaUtil) -> bool {
    let visivel_largura = 120.0f64.min(area.width).min(bounds.width);
    let horizontal = (bounds.x + bounds.width).min(area.x + area.width) - bounds.x.max(area.x);
    bounds.y >= area.y && bounds.y < area.y + area.height && horizontal >= visivel_largura
}

/// Os mesmos limites a menos de um pixel, para comparar com o que o SO aplicou.
pub fn quase_iguais(a: Limites, b: Limites) -> bool {
    (a.x - b.x).abs() <= 1.0
        && (a.y - b.y).abs() <= 1.0
        && (a.width - b.width).abs() <= 1.0
        && (a.height - b.height).abs() <= 1.0
}

/// Um eixo da janela dentro do da tela. O que não cabe fica com a folga de 20 px
/// do `colocar`: preenchendo a tela toda, o macOS a trataria como ampliada.
fn encaixar_eixo(inicio: f64, tamanho: f64, tela: f64, espaco: f64, minimo: f64) -> (f64, f64) {
    if tamanho > espaco {
        return (tela + 20.0, (espaco - 40.0).max(minimo));
    }
    (inicio.min(tela + espaco - tamanho).max(tela), tamanho)
}

/// Encolhe e puxa para dentro a janela maior que a tela em que está; a que
/// cabe não muda, mesmo que a pessoa a tenha deixado com uma parte para fora.
pub fn caber_na_tela(limites: Limites, areas: &[AreaUtil]) -> Limites {
    let Some(area) = maior_interseccao(limites, areas) else { return limites };
    let cabe = |l: Limites| l.width <= area.width + 1.0 && l.height <= area.height + 1.0;
    if cabe(limites) {
        return limites;
    }
    let (x, width) = encaixar_eixo(limites.x, limites.width, area.x, area.width, 720.0);
    let (y, height) = encaixar_eixo(limites.y, limites.height, area.y, area.height, 650.0);
    Limites { x, y, width, height }
}

/// A Mesa quando as telas mudam. `antes` são os limites de antes da mudança
/// (o SO já pode ter empurrado a janela) e `ajuste`, o encaixe em vigor:
/// (o que foi aplicado, o que a pessoa tinha). Devolve o que aplicar e os
/// limites a guardar para quando a tela maior voltar.
pub fn encaixar_mesa(
    atuais: Option<Limites>,
    antes: Option<Limites>,
    ajuste: Option<(Limites, Limites)>,
    areas: &[AreaUtil],
    primaria: Option<AreaUtil>,
) -> Option<(Limites, Option<Limites>)> {
    let atuais = atuais?;
    primaria?;
    let visivel = |l: Limites| areas.iter().any(|a| titulo_visivel(l, *a));
    /* A tela que a pessoa usava voltou: a janela volta a ser a dela. */
    if let Some((aplicado, guardado)) = ajuste {
        let intacta = quase_iguais(atuais, aplicado) || antes.is_some_and(|a| quase_iguais(a, aplicado));
        if intacta && visivel(guardado) && quase_iguais(caber_na_tela(guardado, areas), guardado) {
            return (!quase_iguais(atuais, guardado)).then_some((guardado, None));
        }
    }
    let alvo = caber_na_tela(resgatar_normais(atuais, areas, primaria), areas);
    if quase_iguais(alvo, atuais) {
        return None;
    }
    let guardado = match ajuste {
        Some((aplicado, guardado)) if antes.is_some_and(|a| quase_iguais(a, aplicado)) => guardado,
        _ => antes.unwrap_or(atuais),
    };
    let encolheu = alvo.width < guardado.width - 1.0 || alvo.height < guardado.height - 1.0;
    Some((alvo, encolheu.then_some(guardado)))
}

/// Reação do modo mini ao evento de monitor (`desk/mini-mode-host.cjs:210-216`):
/// só com o mini ligado; se a barra sumiu de toda tela, volta ao canto da
/// primária (o `cornerBounds`, 360×480 com margem 16).
pub fn resgatar_mini_runtime(
    mini_ligado: bool,
    bounds: Option<Limites>,
    areas: &[AreaUtil],
    primaria: Option<AreaUtil>,
) -> Option<Limites> {
    if !mini_ligado {
        return None;
    }
    let area = primaria?;
    if bounds.is_some_and(|b| areas.iter().any(|a| titulo_visivel(b, *a))) {
        return None;
    }
    Some(canto_do_mini(area))
}

/// Quando uma tela some, o macOS devolve a janela ao quadro que guardava para
/// a tela que ficou, que é o da Mesa: visível, mas grande. `valendo` é o
/// tamanho do mini de antes da mudança; diferente dele, ou fora de toda tela,
/// a janela volta ao canto da primária com aquele tamanho.
pub fn resgatar_mini_com_tamanho(
    bounds: Option<Limites>,
    valendo: Option<(f64, f64)>,
    areas: &[AreaUtil],
    primaria: Option<AreaUtil>,
) -> Option<Limites> {
    let Some(tamanho) = valendo else {
        return resgatar_mini_runtime(true, bounds, areas, primaria);
    };
    let destino = canto_com_tamanho(primaria?, tamanho);
    let certa = |b: Limites| {
        /* Numa tela menor que o mini, o tamanho certo é o encolhido. */
        let igual = |w: f64, h: f64| (b.width - w).abs() <= 1.0 && (b.height - h).abs() <= 1.0;
        areas.iter().any(|a| titulo_visivel(b, *a))
            && (igual(tamanho.0, tamanho.1) || igual(destino.width, destino.height))
    };
    if bounds.is_some_and(certa) { None } else { Some(destino) }
}

/// Reação do chat lateral solto (`desk/sidechat-window-host.cjs:220-234`):
/// sem primária não há resgate; bounds ausente ou com a barra visível em
/// alguma tela fica; fora de todas, limita à primária com a folga de 120 px
/// do `constrainSidechatBounds`.
pub fn resgatar_lateral_runtime(
    bounds: Option<Limites>,
    areas: &[AreaUtil],
    primaria: Option<AreaUtil>,
) -> Option<Limites> {
    let area = primaria?;
    let bounds = bounds?;
    if areas.iter().any(|a| titulo_lateral_visivel(bounds, *a)) {
        return None;
    }
    let colocada = limitar_lateral(bounds, area);
    Some(Limites {
        x: colocada.x?,
        y: colocada.y?,
        width: colocada.width,
        height: colocada.height,
    })
}

/// Os campos mini de um texto de estado (`miniBounds`/`miniAlwaysOnTop`,
/// as chaves que o `saveState` do host fiel gravava no `desk.json`):
/// bounds no formato do `asBounds` fiel e o booleano só quando presente.
pub fn mini_do_valor(valor: &serde_json::Value) -> (Option<Limites>, Option<bool>) {
    let bounds = valor.get("miniBounds").and_then(limites_do_valor).map(|limites| Limites {
        x: limites.x.round(),
        y: limites.y.round(),
        width: limites.width.round(),
        height: limites.height.round(),
    });
    let topo = valor.get("miniAlwaysOnTop").and_then(|v| v.as_bool());
    (bounds, topo)
}

pub fn mini_do_estado(texto: &str) -> (Option<Limites>, Option<bool>) {
    let Ok(valor) = serde_json::from_str::<serde_json::Value>(texto) else {
        return (None, None);
    };
    mini_do_valor(&valor)
}

/// Funde `miniBounds`/`miniAlwaysOnTop` num `Value` já interpretado.
pub fn mesclar_mini_no_valor(
    valor: &mut serde_json::Value,
    mini_bounds: Option<Limites>,
    sempre_topo: Option<bool>,
) -> Result<(), String> {
    let objeto = valor.as_object_mut().ok_or_else(|| {
        "mesclar_mini_no_estado: recebido JSON que não é objeto; esperado objeto de estado.".to_string()
    })?;
    if let Some(bounds) = mini_bounds {
        objeto.insert(
            "miniBounds".to_string(),
            LimitesGuardados {
                x: bounds.x.round(),
                y: bounds.y.round(),
                width: bounds.width.round(),
                height: bounds.height.round(),
            }
            .into_json(),
        );
    }
    if let Some(topo) = sempre_topo {
        objeto.insert("miniAlwaysOnTop".to_string(), serde_json::json!(topo));
    }
    Ok(())
}

/// Funde `miniBounds`/`miniAlwaysOnTop` no JSON do estado sem tocar o
/// resto (o `state = {...state, ...patch}; persist()` fiel): campo
/// ausente no pedido fica como está no texto.
pub fn mesclar_mini_no_estado(
    texto: &str,
    mini_bounds: Option<Limites>,
    sempre_topo: Option<bool>,
) -> Result<String, String> {
    let mut valor: serde_json::Value = serde_json::from_str(texto).map_err(|erro| {
        format!("mesclar_mini_no_estado: recebido JSON inválido ({erro}); esperado objeto de estado.")
    })?;
    mesclar_mini_no_valor(&mut valor, mini_bounds, sempre_topo)?;
    Ok(valor.to_string())
}

#[cfg(test)]
mod testes_posicao_aplicada {
    use super::*;

    #[test]
    fn macos_aplica_logica_sem_escalar_mesmo_com_alvo_a_1x() {
        // TV a 1× à esquerda da primária a 2× (prova de 17/12): o ponto semeado vai igual.
        assert_eq!(posicao_para_aplicar("macos", -1800.0, -265.0, 1.0), PosicaoJanela::Logica(-1800.0, -265.0));
        assert_eq!(posicao_para_aplicar("macos", -1800.0, -265.0, 2.0), PosicaoJanela::Logica(-1800.0, -265.0));
    }

    #[test]
    fn windows_e_linux_aplicam_fisica_pela_escala_do_alvo() {
        assert_eq!(posicao_para_aplicar("windows", 100.0, 50.0, 1.5), PosicaoJanela::Fisica(150, 75));
        assert_eq!(posicao_para_aplicar("linux", -1800.0, -265.0, 1.0), PosicaoJanela::Fisica(-1800, -265));
    }
}

#[cfg(test)]
mod testes_geometria {
    use super::*;

    fn lim(x: f64, y: f64, w: f64, h: f64) -> Limites {
        Limites { x, y, width: w, height: h }
    }
    fn area() -> AreaUtil {
        AreaUtil { x: 0.0, y: 25.0, width: 1920.0, height: 1055.0 }
    }

    #[test]
    fn guardados_visiveis_ficam() {
        let g = lim(100.0, 80.0, 1400.0, 900.0);
        assert_eq!(colocar(&[area()], Some(g)), g);
    }

    #[test]
    fn guardados_visiveis_ficam_como_estao_sem_teto_nem_piso() {
        // O fiel devolve `savedBounds` intacto quando a faixa aparece:
        // nem o teto 1600×1020 nem o piso 720×650 tocam o que está visível.
        let grande = lim(100.0, 80.0, 3000.0, 2000.0);
        assert_eq!(colocar(&[area()], Some(grande)), grande);
        let pequena = lim(100.0, 80.0, 500.0, 400.0);
        assert_eq!(colocar(&[area()], Some(pequena)), pequena);
    }

    #[test]
    fn guardados_fora_da_tela_nascem_20px_dentro_com_teto() {
        let g = lim(-5000.0, -5000.0, 3000.0, 2000.0);
        let posto = colocar(&[area()], Some(g));
        assert_eq!(posto.x, 20.0);
        assert_eq!(posto.y, 45.0);
        assert_eq!(posto.width, 1600.0);
        // 1020 seria o teto da janela; a área útil (1055) manda 1015.
        assert_eq!(posto.height, 1015.0);
    }

    #[test]
    fn sem_guardados_nasce_1600x1020_adaptado_a_area() {
        let posto = colocar(&[area()], None);
        assert_eq!((posto.width, posto.height), (1600.0, 1015.0));
        let pequena = AreaUtil { x: 0.0, y: 0.0, width: 1000.0, height: 700.0 };
        let posto2 = colocar(&[pequena], None);
        assert_eq!((posto2.width, posto2.height), (960.0, 660.0));
    }

    #[test]
    fn encostar_alguns_pixels_nao_conta() {
        // Só 20 px de largura da faixa dentro: menos da metade, não reaproveita.
        let quase_fora = lim(1900.0, 25.0, 900.0, 650.0);
        assert!(!titulo_visivel(quase_fora, area()));
        let metade = lim(1920.0 - 450.0, 25.0, 900.0, 650.0);
        assert!(titulo_visivel(metade, area()));
    }

    #[test]
    fn sem_monitores_vale_o_reserva_fiel() {
        let posto = colocar(&[], None);
        assert_eq!((posto.width, posto.height), (1200.0, 800.0));
        let posto2 = colocar(&[], Some(lim(0.0, 0.0, 5000.0, 5000.0)));
        assert_eq!((posto2.width, posto2.height), (1600.0, 1020.0));
    }

    #[test]
    fn bounds_do_estado_exige_xy_e_tamanho_positivo() {
        // Forma fiel (`desk.json` da 1.5.3): vale como está.
        let bom: serde_json::Value =
            serde_json::from_str(r#"{"x":40,"y":50,"width":1100,"height":700}"#).unwrap();
        assert_eq!(limites_do_valor(&bom), Some(lim(40.0, 50.0, 1100.0, 700.0)));
        // A semente antiga das provas (só width/height, sem x/y): o
        // `asBounds` fiel descarta, e aqui também — sem semente válida,
        // a colocação cai no clamp com offset.
        let sem_xy: serde_json::Value =
            serde_json::from_str(r#"{"width":1600,"height":1020}"#).unwrap();
        assert_eq!(limites_do_valor(&sem_xy), None);
        let zero: serde_json::Value =
            serde_json::from_str(r#"{"x":0,"y":0,"width":0,"height":700}"#).unwrap();
        assert_eq!(limites_do_valor(&zero), None);
        assert_eq!(limites_do_valor(&serde_json::json!([40, 50, 1100, 700])), None);
        assert_eq!(limites_do_valor(&serde_json::Value::Null), None);
    }

    #[test]
    fn estado_sem_bounds_validos_cai_no_clamp_com_offset() {
        // Ausente/torto no estado: nenhum guardado, e o `colocar` nasce
        // 20 px dentro da área útil com o teto 1600×1020 adaptado.
        assert_eq!(ler_guardados_do_estado("/inexistente-summa"), None);
        let posto = colocar(&[area()], ler_guardados_do_estado("/inexistente-summa"));
        assert_eq!((posto.x, posto.y), (20.0, 45.0));
        assert_eq!((posto.width, posto.height), (1600.0, 1015.0));
    }

    #[test]
    fn mesclar_bounds_preserva_o_estado_e_sobrescreve_os_bounds() {
        // O save cru do renderer chega com bounds velhos ou nenhum: o
        // resto do estado sai intacto e os bounds novos são os reais.
        let texto = r#"{"theme":"light","chatWidth":390,"bounds":{"x":1,"y":2,"width":3,"height":4}}"#;
        let mesclado = mesclar_bounds_no_estado(texto, lim(40.4, 50.6, 1100.0, 700.0)).unwrap();
        let valor: serde_json::Value = serde_json::from_str(&mesclado).unwrap();
        assert_eq!(valor["theme"], "light");
        assert_eq!(valor["chatWidth"], 390);
        assert_eq!(
            limites_do_valor(&valor["bounds"]),
            Some(lim(40.0, 51.0, 1100.0, 700.0))
        );
        // Sem bounds no texto recebido, a chave nasce; JSON que não é
        // objeto é recusado com o recebido e o esperado.
        let nascido = mesclar_bounds_no_estado(r#"{"theme":"dark"}"#, lim(0.0, 0.0, 900.0, 650.0)).unwrap();
        assert!(nascido.contains("\"bounds\""));
        let erro = mesclar_bounds_no_estado("[1,2,3]", lim(0.0, 0.0, 900.0, 650.0)).unwrap_err();
        assert!(erro.contains("não é objeto"), "erro nomeia o recebido: {erro}");
        assert!(mesclar_bounds_no_estado("nao-json", lim(0.0, 0.0, 900.0, 650.0)).is_err());
    }

    #[test]
    fn fechamento_atualiza_bounds_obsoletos_sem_regravar_o_layout_da_ui() {
        let pasta = tempfile::tempdir().unwrap();
        let dir = pasta.path().to_str().unwrap();
        let caminho = pasta.path().join("estado.json");
        let movidos = lim(1800.0, 140.0, 1120.0, 720.0);
        std::fs::write(&caminho, r#"{"theme":"dark","bounds":{"x":120,"y":100,"width":1100,"height":700}}"#).unwrap();

        gravar_bounds_no_estado(dir, movidos).unwrap();

        assert_eq!(ler_guardados_do_estado(dir), Some(movidos));
        let estado: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(caminho).unwrap()).unwrap();
        assert_eq!(estado["theme"], "dark");
    }

    #[test]
    fn guarda_e_rele_os_limites() {
        let dir = std::env::temp_dir().join("summa-geometria-teste");
        let _ = std::fs::create_dir_all(&dir);
        let dir = dir.to_string_lossy().into_owned();
        gravar_guardados(&dir, lim(10.0, 20.0, 1280.0, 800.0)).unwrap();
        assert_eq!(ler_guardados(&dir), Some(lim(10.0, 20.0, 1280.0, 800.0)));
        assert_eq!(ler_guardados("/inexistente-summa"), None);
    }

    /* Um teste só: a espera é uma para o processo inteiro. */
    #[test]
    fn mover_a_janela_so_grava_quando_o_gesto_para_ou_o_app_fecha() {
        let pasta = tempfile::tempdir().unwrap();
        let dir = pasta.path().to_str().unwrap();
        let arquivo = pasta.path().join("janela-limites.json");
        for passo in 0..200 {
            guardar_quando_parar(dir, lim(f64::from(passo), 20.0, 1280.0, 800.0));
        }
        assert!(!arquivo.exists(), "no meio do gesto nada vai ao disco");
        assert_eq!(ler_guardados(dir), Some(lim(199.0, 20.0, 1280.0, 800.0)), "quem lê já vê o último lugar");
        let limite = std::time::Instant::now() + Duration::from_secs(10);
        while em_espera().0.is_some() && std::time::Instant::now() < limite {
            std::thread::sleep(Duration::from_millis(20));
        }
        assert_eq!(ler_guardados_do_disco(dir), Some(lim(199.0, 20.0, 1280.0, 800.0)), "parou: grava o último");
        guardar_quando_parar(dir, lim(300.0, 20.0, 1280.0, 800.0));
        descarregar_limites();
        assert_eq!(ler_guardados_do_disco(dir), Some(lim(300.0, 20.0, 1280.0, 800.0)), "fechar grava na hora");
    }

    #[test]
    fn falha_ao_gravar_limites_preserva_destino_e_limpa_temporario() {
        let pasta = tempfile::tempdir().unwrap();
        let dir = pasta.path().to_str().unwrap();
        let destino = pasta.path().join("janela-limites.json");
        std::fs::create_dir_all(&destino).unwrap();
        let erro = gravar_guardados(dir, lim(10.0, 20.0, 1280.0, 800.0)).unwrap_err();
        assert!(destino.is_dir(), "destino preservado");
        assert!(erro.contains("recebido") && erro.contains("esperado"), "{erro}");
        let sobras: Vec<String> = std::fs::read_dir(pasta.path())
            .unwrap()
            .flatten()
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .filter(|nome| nome.contains(".tmp"))
            .collect();
        assert!(sobras.is_empty(), "temporários sobrando: {sobras:?}");
    }

    fn area_como(x: f64) -> AreaUtil {
        AreaUtil { x, y: 0.0, width: 1000.0, height: 700.0 }
    }

    #[test]
    fn externos_primeiro_primario_por_ultimo() {
        // Primário no meio da lista do SO: sai por último, externos mantêm
        // a ordem entre si (B.10: a função pura por trás do nº 2 da B.9).
        let monitores = [(false, area_como(1.0)), (true, area_como(2.0)), (false, area_como(3.0))];
        let ordenadas = areas_ordenadas(&monitores);
        assert_eq!(ordenadas.iter().map(|a| a.x).collect::<Vec<_>>(), vec![1.0, 3.0, 2.0]);
    }

    fn ficha(x: f64, interno: Option<bool>, primario: bool) -> FichaMonitor {
        FichaMonitor { area: area_como(x), interno, primario }
    }

    #[test]
    fn alvo_prefere_externo_marcado_mesmo_com_guardados_no_interno() {
        // Espelho de `placeWindow` (lib.test.mjs da 1.5.3): interna
        // primária à direita, externa à esquerda; bounds salvos na
        // interna não mandam — nasce 20 px dentro da externa.
        let fichas = [
            FichaMonitor {
                area: AreaUtil { x: 0.0, y: 0.0, width: 2560.0, height: 1664.0 },
                interno: Some(true),
                primario: true,
            },
            FichaMonitor {
                area: AreaUtil { x: -1920.0, y: -292.0, width: 1920.0, height: 1080.0 },
                interno: Some(false),
                primario: false,
            },
        ];
        assert_eq!(indice_alvo(&fichas), Some(1));
        let posto = colocar_com_fichas(&fichas, Some(lim(100.0, 100.0, 1600.0, 1020.0)));
        assert_eq!((posto.x, posto.y), (-1900.0, -272.0));
    }

    #[test]
    fn alvo_respeita_a_marca_quando_o_externo_eh_o_primario() {
        // O caso que a ordem legada errava: externo marcado é o primário
        // e o interno é o não-primário. A marca manda (lib.cjs:62-66).
        let fichas = [ficha(0.0, Some(true), false), ficha(-1920.0, Some(false), true)];
        assert_eq!(indice_alvo(&fichas), Some(1));
    }

    #[test]
    fn alvo_sem_marca_cai_no_nao_primario_e_sem_externo_no_interno() {
        // Fallbacks do fiel quando `internal` não vem: primeiro
        // não-primário; havendo só o primário, ele mesmo.
        let sem_marca = [ficha(5.0, None, true), ficha(6.0, None, false)];
        assert_eq!(indice_alvo(&sem_marca), Some(1));
        let so_primario = [ficha(7.0, None, true)];
        assert_eq!(indice_alvo(&so_primario), Some(0));
        let so_interno_marcado = [ficha(8.0, Some(true), true)];
        assert_eq!(indice_alvo(&so_interno_marcado), Some(0));
        // Interno marcado mas não-primário, sem externo marcado: o
        // segundo `find` fiel (`id !== primaryId`) o trata como externo.
        let interno_nao_primario = [ficha(9.0, Some(true), false), ficha(10.0, None, true)];
        assert_eq!(indice_alvo(&interno_nao_primario), Some(0));
        assert_eq!(indice_alvo(&[]), None);
        let reserva = colocar_com_fichas(&[], None);
        assert_eq!((reserva.width, reserva.height), (1200.0, 800.0));
    }

    #[test]
    fn alvo_guarda_os_guardados_visiveis_na_tela_escolhida() {
        // Na tela alvo, bounds com a faixa visível ficam (o fiel).
        let fichas = [ficha(0.0, Some(true), true), ficha(-1920.0, Some(false), false)];
        let fichas = [
            fichas[0],
            FichaMonitor { area: AreaUtil { x: -1920.0, y: -292.0, width: 1920.0, height: 1080.0 }, ..fichas[1] },
        ];
        let dentro = lim(-1900.0, -272.0, 1500.0, 900.0);
        assert_eq!(colocar_com_fichas(&fichas, Some(dentro)), dentro);
        // Encosto de poucos pixels na alvo não reaproveita: renasce nela.
        let encosto = lim(100.0, 100.0, 1600.0, 1020.0);
        let posto = colocar_com_fichas(&fichas, Some(encosto));
        assert_eq!((posto.x, posto.y), (-1900.0, -272.0));
    }

    #[test]
    fn sem_primario_mantem_a_ordem_e_vazio_segue_vazio() {
        let monitores = [(false, area_como(1.0)), (false, area_como(2.0))];
        assert_eq!(
            areas_ordenadas(&monitores).iter().map(|a| a.x).collect::<Vec<_>>(),
            vec![1.0, 2.0]
        );
        assert!(areas_ordenadas(&[]).is_empty());
        let so_primario = [(true, area_como(9.0))];
        assert_eq!(areas_ordenadas(&so_primario)[0].x, 9.0);
    }
}

#[cfg(test)]
mod testes_lateral_solta {
    use super::*;

    fn area_lateral(x: f64, y: f64, width: f64, height: f64) -> AreaUtil {
        AreaUtil { x, y, width, height }
    }

    #[test]
    fn encostar_a_direita_usa_400_por_altura_da_area() {
        /* A máquina de referência: área útil 1440×803 (barra de menu). */
        let colocada = encostar_direita(area_lateral(0.0, 29.0, 1440.0, 803.0));
        assert_eq!(colocada, LateralColocada { x: Some(1040.0), y: Some(29.0), width: 400.0, height: 803.0 });
        /* Área mais estreita que 400: a largura é a da área. */
        let estreita = encostar_direita(area_lateral(10.0, 0.0, 300.0, 500.0));
        assert_eq!((estreita.x, estreita.width), (Some(10.0), 300.0));
    }

    #[test]
    fn salvo_fora_da_tela_encosta_no_primario() {
        let areas = [area_lateral(0.0, 0.0, 1440.0, 803.0), area_lateral(1440.0, 0.0, 1920.0, 1080.0)];
        let fora = Limites { x: 9000.0, y: 9000.0, width: 420.0, height: 640.0 };
        let colocada = resolver_lateral(&areas, Some(0), None, Some(fora));
        assert_eq!(colocada, LateralColocada { x: Some(1040.0), y: Some(0.0), width: 400.0, height: 803.0 });
    }

    #[test]
    fn salvo_visivel_e_limitado_ao_minimo_e_a_area() {
        let areas = [area_lateral(0.0, 0.0, 1440.0, 803.0)];
        /* Menor que o mínimo e maior que a área: encosta nos tetos. */
        let miudo = Limites { x: 100.0, y: 50.0, width: 100.0, height: 100.0 };
        let colocada = resolver_lateral(&areas, Some(0), None, Some(miudo));
        assert_eq!(colocada, LateralColocada { x: Some(100.0), y: Some(50.0), width: 240.0, height: 240.0 });
        let gigante = Limites { x: -1000.0, y: -100.0, width: 5000.0, height: 5000.0 };
        let limitada = resolver_lateral(&areas, Some(0), None, Some(gigante));
        assert_eq!((limitada.width, limitada.height), (1440.0, 803.0));
        assert_eq!(limitada.y, Some(0.0));
        assert_eq!(limitada.x, Some(-1000.0));
        /* Encostado pela borda (sobreposição zero) não conta como
           visível: volta ao dock, como no `overlapAreaOf` fiel. */
        let encostado = Limites { x: -400.0, y: 0.0, width: 400.0, height: 600.0 };
        let recolocado = resolver_lateral(&areas, Some(0), None, Some(encostado));
        assert_eq!(recolocado, LateralColocada { x: Some(1040.0), y: Some(0.0), width: 400.0, height: 803.0 });
    }

    #[test]
    fn sem_salvo_encosta_na_preferida_e_sem_areas_vale_400x800() {
        let areas = [area_lateral(0.0, 0.0, 1440.0, 803.0), area_lateral(1440.0, 0.0, 1920.0, 1080.0)];
        let colocada = resolver_lateral(&areas, Some(0), Some(1), None);
        assert_eq!(colocada, LateralColocada { x: Some(2960.0), y: Some(0.0), width: 400.0, height: 1080.0 });
        let sem_telas = resolver_lateral(&[], None, None, None);
        assert_eq!(sem_telas, LateralColocada { x: None, y: None, width: 400.0, height: 800.0 });
        let sem_telas_salvo = resolver_lateral(&[], None, None, Some(Limites { x: 1.0, y: 2.0, width: 300.0, height: 300.0 }));
        assert_eq!(sem_telas_salvo, sem_telas);
    }
}

#[cfg(test)]
mod testes_mini {
    use super::*;

    fn area_mini(x: f64, y: f64, width: f64, height: f64) -> AreaUtil {
        AreaUtil { x, y, width, height }
    }

    #[test]
    fn canto_e_o_exemplo_do_host_fiel() {
        /* `cornerBounds({x:0,y:0,width:1920,height:1040})` fiel:
           {x:1544, y:544, width:360, height:480} (margem 16). */
        let canto = canto_do_mini(area_mini(0.0, 0.0, 1920.0, 1040.0));
        assert_eq!(canto, Limites { x: 1544.0, y: 544.0, width: 360.0, height: 480.0 });
        /* Área menor que o mini + margens: encolhe até ela, sem folga. */
        let miuda = canto_do_mini(area_mini(10.0, 20.0, 340.0, 400.0));
        assert_eq!(miuda, Limites { x: 10.0, y: 20.0, width: 340.0, height: 400.0 });
    }

    #[test]
    fn limitar_e_o_exemplo_do_host_fiel() {
        /* `constrainMiniBounds({x:5000,y:5000,width:360,height:480},
           {x:0,y:0,width:1920,height:1040})` fiel: {x:1560, y:560, ...}. */
        let limitada = limitar_mini(
            Limites { x: 5000.0, y: 5000.0, width: 360.0, height: 480.0 },
            area_mini(0.0, 0.0, 1920.0, 1040.0),
        );
        assert_eq!(limitada, Limites { x: 1560.0, y: 560.0, width: 360.0, height: 480.0 });
        /* Menor que o mínimo do mini: sobe para 300×360 (a área manda). */
        let miuda = limitar_mini(
            Limites { x: 100.0, y: 100.0, width: 100.0, height: 100.0 },
            area_mini(0.0, 0.0, 1920.0, 1040.0),
        );
        assert_eq!((miuda.width, miuda.height), (300.0, 360.0));
    }

    #[test]
    fn salvo_visivel_manda_e_fora_da_tela_cai_no_canto_da_main() {
        let areas = [area_mini(0.0, 0.0, 1920.0, 1040.0), area_mini(1920.0, 0.0, 1280.0, 900.0)];
        let main = Limites { x: 100.0, y: 100.0, width: 1600.0, height: 1020.0 };
        /* Salvo tocando a segunda tela: limitado nela, a main não manda. */
        let salvo = Limites { x: 2500.0, y: 300.0, width: 360.0, height: 480.0 };
        let colocada = resolver_mini(&areas, Some(areas[0]), Some(main), Some(salvo));
        assert_eq!(colocada, MiniColocada { x: Some(2500.0), y: Some(300.0), width: 360.0, height: 480.0 });
        /* Salvo fora de toda tela: canto da tela da main. */
        let fora = Limites { x: 9000.0, y: 9000.0, width: 360.0, height: 480.0 };
        let recolocada = resolver_mini(&areas, Some(areas[0]), Some(main), Some(fora));
        assert_eq!(recolocada, MiniColocada { x: Some(1544.0), y: Some(544.0), width: 360.0, height: 480.0 });
        /* Sem salvo e sem telas: só o tamanho 360×480, sem posição. */
        let sem_telas = resolver_mini(&[], None, None, None);
        assert_eq!(sem_telas, MiniColocada { x: None, y: None, width: 360.0, height: 480.0 });
    }

    #[test]
    fn resgate_fica_quando_visivel_e_recoloca_quando_fora() {
        let areas = [area_mini(0.0, 25.0, 1920.0, 1055.0)];
        let visivel = Limites { x: 100.0, y: 80.0, width: 1400.0, height: 900.0 };
        assert_eq!(resgatar_normais(visivel, &areas, Some(areas[0])), visivel);
        /* Fora de toda tela: `placeWindow` na primária (offset 20, clamp). */
        let fora = Limites { x: -5000.0, y: -5000.0, width: 3000.0, height: 2000.0 };
        let resgatada = resgatar_normais(fora, &areas, Some(areas[0]));
        assert_eq!((resgatada.x, resgatada.y), (20.0, 45.0));
        assert_eq!((resgatada.width, resgatada.height), (1600.0, 1015.0));
        /* Sem primária nem áreas: os bounds voltam como estão. */
        assert_eq!(resgatar_normais(fora, &[], None), fora);
    }

    #[test]
    fn mini_do_estado_le_bounds_e_topo_e_mescla_sem_tocar_o_resto() {
        let texto = r#"{"theme":"dark","miniBounds":{"x":1544,"y":544,"width":360,"height":480},"miniAlwaysOnTop":false}"#;
        let (bounds, topo) = mini_do_estado(texto);
        assert_eq!(bounds, Some(Limites { x: 1544.0, y: 544.0, width: 360.0, height: 480.0 }));
        assert_eq!(topo, Some(false));
        assert_eq!(mini_do_estado(r#"{"theme":"dark"}"#), (None, None));
        assert_eq!(mini_do_estado("nao-json"), (None, None));
        /* A fusão preserva o resto do estado e arredonda como o Electron. */
        let fundido = mesclar_mini_no_estado(
            r#"{"theme":"dark"}"#,
            Some(Limites { x: 10.4, y: 20.6, width: 360.0, height: 480.0 }),
            Some(true),
        )
        .unwrap();
        let valor: serde_json::Value = serde_json::from_str(&fundido).unwrap();
        assert_eq!(valor["theme"], "dark");
        assert_eq!(mini_do_estado(&fundido).0, Some(Limites { x: 10.0, y: 21.0, width: 360.0, height: 480.0 }));
        assert_eq!(valor["miniAlwaysOnTop"], true);
        assert!(mesclar_mini_no_estado("[1,2]", None, Some(true)).is_err());
    }
}

/// Cenários multimonitor virtuais (fatia janela-multimonitor-virtual):
/// tela removida, fora da área, DPI diferente, primário trocado,
/// maximizada/minimizada e bounds inválidos.
#[cfg(test)]
#[path = "geometria_multimonitor_testes.rs"]
mod testes_multimonitor_virtual;
