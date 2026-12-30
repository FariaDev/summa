//! Foto do celular (B.11 phone, DECISÃO D23 da R12-followup: NÃO arquivar —
//! é função da 1.5.3 e o porte 1:1 precisa dela). Porte fiel do host de
//! `desk/phone-host.cjs` + `src/generated/phonedrop.core.js` da 1.5.3:
//! servidor HTTP na rede local que serve a página do QR code e recebe as
//! fotos, com token por sessão, tetos da Bend e desligamento por ociosidade.
//! Diferente da 1.5.3, a recepção segue ligada com a janela do QR fechada; quem
//! desliga é a pessoa, 2 horas sem uso, a troca de rede ou o fim do app.
//!
//! Contratos (fiel × porte): `desk/phone-host.cjs:139-146` é o snapshot
//! (`{state,count,seen,url,address,candidates,qr}`) que o renderer lê;
//! `:147/:189` são os eventos `phone-event` (`{status}` / `{photo}`);
//! `:76-77` as rotas (`GET /<token>`, `POST /<token>/photo`); o preload é
//! `desk/preload.cjs:554-555` (`phoneStart/phoneStop/phoneStatus/
//! onPhoneEvent`), ligado no `casca-real/phone-shim.mjs`.

mod imagem;
mod pagina;
mod qr;
pub mod rede;

use std::collections::HashSet;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};

/// Tetos da Bend (`phonedrop.core.js:95-106`): por foto, por sessão e a
/// ociosidade que desliga a recepção.
const MAX_FOTO_BYTES: usize = 15_728_640; // 15 MiB
const MAX_FOTOS: u32 = 200;
const MAX_SESSAO_BYTES: u64 = 1_073_741_824; // 1 GiB
const IDLE_MS: u64 = 7_200_000; // 2 horas: a recepção segue com a janela do QR fechada
/// De quanto em quanto tempo se confere se o endereço da recepção ainda é
/// deste computador, e por quanto tempo ele pode sumir (o Wi-Fi cai e volta).
const VIGIA_REDE: VigiaRede = VigiaRede {
    intervalo: Duration::from_secs(5),
    tolerancia: Duration::from_secs(60),
};
const TIMEOUT_CABECALHO: Duration = Duration::from_secs(15);
/// Conexões ao mesmo tempo; um celular usa duas ou três.
const MAX_CONEXOES: usize = 24;
/// Quanto um pedido do estado espera por novidade; o celular pergunta de novo.
const ESPERA_ESTADO: Duration = Duration::from_secs(20);
const TIMEOUT_CORPO: Duration = Duration::from_secs(120);
const TETO_CABECALHOS: usize = 65_536;
const TETO_CORPO_DESCARTE: u64 = 4 * MAX_FOTO_BYTES as u64;
/// O código de seis números do endereço curto vale para o servidor inteiro:
/// depois destes erros, de quem quer que seja, só um código novo (Reiniciar).
const MAX_ERROS_CODIGO: u32 = 5;

#[derive(Debug, Clone, Copy)]
struct VigiaRede {
    intervalo: Duration,
    tolerancia: Duration,
}

/// Estado da recepção (`Flow` da Bend, `phonedrop.core.js:107-129`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Fluxo {
    Off,
    Waiting,
    Received(u32),
    Stopped(u32),
    Expired(u32),
    NetError,
}

/// O que pode acontecer com a recepção (`Ev` da Bend, `phonedrop.core.js:118`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum EventoFluxo {
    Start,
    Photo,
    Stop,
    Idle,
    Falha,
}

impl Fluxo {
    fn running(self) -> bool {
        matches!(self, Fluxo::Waiting | Fluxo::Received(_))
    }
    fn received(self) -> u32 {
        match self {
            Fluxo::Received(n) => n,
            _ => 0,
        }
    }
    fn state_str(self) -> &'static str {
        match self {
            Fluxo::Off => "off",
            Fluxo::Waiting => "waiting",
            Fluxo::Received(_) => "received",
            Fluxo::Stopped(_) => "stopped",
            Fluxo::Expired(_) => "expired",
            Fluxo::NetError => "error",
        }
    }
    fn count(self) -> u32 {
        match self {
            Fluxo::Received(n) | Fluxo::Stopped(n) | Fluxo::Expired(n) => n,
            _ => 0,
        }
    }
    /// A transição da Bend (`step`, `phonedrop.core.js:119-129`).
    fn step(self, ev: EventoFluxo) -> Fluxo {
        use EventoFluxo::*;
        match ev {
            Start => Fluxo::Waiting,
            Falha if !self.running() => Fluxo::NetError,
            Photo if self.running() => Fluxo::Received(self.received() + 1),
            Stop if self.running() => Fluxo::Stopped(self.received()),
            Idle if self.running() => Fluxo::Expired(self.received()),
            _ => self,
        }
    }
}

struct InternoPhone {
    flow: Fluxo,
    seen: bool,
    address: String,
    port: u16,
    candidates: Vec<rede::CandidatoPhone>,
    token: Option<String>,
    /// Seis números que trocam o endereço curto pelo token; novo a cada Ligar.
    codigo: String,
    erros_codigo: u32,
    photos: u32,
    total: u64,
    photo_ids: HashSet<String>,
    lang: String,
    tema: String,
    acento: String,
    /// A matéria aberta, já no formato que o celular recebe; `null` na Livre.
    materia: Value,
    materia_versao: u64,
    geracao: u64,
    ultimo_pedido: Instant,
    rodando: bool,
}

impl InternoPhone {
    fn url(&self) -> String {
        match &self.token {
            Some(token) if self.port > 0 && !self.address.is_empty() => {
                format!("http://{}:{}/{}", self.address, self.port, token)
            }
            _ => String::new(),
        }
    }
    /// O que a pessoa digita no celular: só o endereço, sem o token.
    fn endereco_curto(&self) -> String {
        if self.url().is_empty() {
            return String::new();
        }
        format!("{}:{}", self.address, self.port)
    }
    fn snapshot(&self) -> Value {
        let url = self.url();
        let matriz = if url.is_empty() {
            None
        } else {
            match qr::qr_matrix(&url) {
                Ok(m) => Some(json!({
                    "size": m.size, "version": m.version, "mask": m.mask, "rows": m.rows,
                })),
                Err(erro) => {
                    diag!("[phone] QR code do endereço não foi gerado: {erro}");
                    None
                }
            }
        };
        json!({
            "state": self.flow.state_str(),
            "count": self.flow.count(),
            "seen": self.seen,
            "url": url,
            "short": self.endereco_curto(),
            "code": self.codigo,
            "locked": self.erros_codigo >= MAX_ERROS_CODIGO,
            "address": self.address,
            "candidates": self.candidates,
            "qr": matriz,
        })
    }
    /// `close()` fiel: derruba servidor e token sem tocar o fluxo nem a
    /// lista de candidatos (o popover pode reabrir sem reler a rede).
    fn fechar_servidor(&mut self) {
        self.rodando = false;
        self.token = None;
        self.codigo.clear();
        self.erros_codigo = 0;
        self.port = 0;
        self.address.clear();
    }
    /// O que o celular sabe da Summa: o nome e a cor da matéria, e mais nada.
    fn inicio(&self) -> Value {
        json!({ "v": self.materia_versao, "subject": self.materia })
    }
}

/// Costura de prova dos testes externos (feature `prova-phone` ou build
/// debug): `SUMMA_NATIVO_PHONE_HOST` força o endereço dos candidatos (a fiel
/// usa `LEARNING_DESK_PHONE_HOST` em TEST_MODE). Sem a feature no release
/// normal a env não é lida nem o nome da variável entra no binário; os
/// candidatos são os reais da máquina.
#[cfg(any(feature = "prova-phone", debug_assertions))]
fn candidato_forcado_da_prova_phone() -> Option<rede::CandidatoPhone> {
    let forcado = crate::prova_envs::phone_host()?;
    let forcado = forcado.trim();
    if forcado.is_empty() {
        return None;
    }
    Some(rede::CandidatoPhone {
        name: "test".to_string(),
        address: forcado.to_string(),
    })
}

/// Release normal (sem a feature de prova): não lê a env de host do celular.
#[cfg(not(any(feature = "prova-phone", debug_assertions)))]
fn candidato_forcado_da_prova_phone() -> Option<rede::CandidatoPhone> {
    None
}

/// Estado do host, gerenciado pelo Tauri e compartilhado com as threads do
/// servidor HTTP. `emitir` publica os eventos `phone-event` (produção:
/// `emit_to` na janela principal, como o `send` da fiel; testes: captura).
pub struct PhoneEstado {
    interno: Mutex<InternoPhone>,
    emitir: Arc<dyn Fn(&str, Value) + Send + Sync>,
    logar: Arc<dyn Fn(&str, &str, &str) + Send + Sync>,
    idle_ms: u64,
    vigia_rede: VigiaRede,
    token_fixo: Option<String>,
    candidatos_fixos: Mutex<Option<Vec<rede::CandidatoPhone>>>,
}

impl PhoneEstado {
    pub fn producao(app: AppHandle) -> Self {
        let emitir: Arc<dyn Fn(&str, Value) + Send + Sync> = Arc::new(move |canal, carga| {
            if app.emit_to("principal", canal, carga.clone()).is_err() {
                let _ = app.emit(canal, carga);
            }
        });
        let logar: Arc<dyn Fn(&str, &str, &str) + Send + Sync> = Arc::new(|area, level, mensagem| {
            crate::desklog::anexar_entrada(&crate::dir_casca(), area, level, mensagem);
        });
        Self::montar(emitir, IDLE_MS, None, None).com_logar(logar)
    }

    /// Injeção do log fiel (o `appendLog` da 1.5.3); nos testes entra um
    /// capturador em memória, em produção o `desk.log` do Rust.
    fn com_logar(mut self, logar: Arc<dyn Fn(&str, &str, &str) + Send + Sync>) -> Self {
        self.logar = logar;
        self
    }

    fn montar(
        emitir: Arc<dyn Fn(&str, Value) + Send + Sync>,
        idle_ms: u64,
        token_fixo: Option<String>,
        candidatos_fixos: Option<Vec<rede::CandidatoPhone>>,
    ) -> Self {
        Self {
            interno: Mutex::new(InternoPhone {
                flow: Fluxo::Off,
                seen: false,
                address: String::new(),
                port: 0,
                candidates: Vec::new(),
                token: None,
                codigo: String::new(),
                erros_codigo: 0,
                photos: 0,
                total: 0,
                photo_ids: HashSet::new(),
                lang: "pt-BR".to_string(),
                tema: "auto".to_string(),
                acento: "graphite".to_string(),
                materia: Value::Null,
                materia_versao: 0,
                geracao: 0,
                ultimo_pedido: Instant::now(),
                rodando: false,
            }),
            emitir,
            logar: Arc::new(|_, _, _| {}),
            idle_ms,
            vigia_rede: VIGIA_REDE,
            token_fixo,
            candidatos_fixos: Mutex::new(candidatos_fixos),
        }
    }

    /// Snapshot para o renderer (`status()` fiel): nunca emite evento.
    pub fn status(&self) -> Value {
        self.interno.lock().expect("lock do phone").snapshot()
    }

    /// Aplica a transição da Bend e publica o `{status}` (`emitState` fiel).
    fn passo(&self, ev: EventoFluxo) {
        let snapshot = {
            let mut interno = self.interno.lock().expect("lock do phone");
            interno.flow = interno.flow.step(ev);
            interno.snapshot()
        };
        (self.emitir)("phone-event", json!({ "status": snapshot }));
    }

    pub fn start(
        self: &Arc<Self>,
        pedido_address: &str,
        lang: Option<&str>,
        tema: Option<&str>,
        acento: Option<&str>,
    ) -> Value {
        // `close()` fiel (`phone-host.cjs:228`): derruba a sessão anterior
        // sem emitir; a sessão nova zera contagem, foto reenviada e `seen`.
        let candidatos = self.candidatos_da_rede();
        let wanted = if pedido_address.is_empty() {
            candidatos.first().cloned()
        } else {
            candidatos
                .iter()
                .find(|c| c.address == pedido_address)
                /* A rede de antes sumiu: vale a que existe agora. */
                .or_else(|| candidatos.first())
                .cloned()
        };
        {
            let mut interno = self.interno.lock().expect("lock do phone");
            interno.fechar_servidor();
            /* Sem servidor, uma falha daqui em diante aparece como erro. */
            interno.flow = Fluxo::Off;
            interno.candidates = candidatos;
            interno.photos = 0;
            interno.total = 0;
            interno.photo_ids.clear();
            interno.seen = false;
            if let Some(valor) = lang {
                if valor == "en" || valor == "pt-BR" {
                    interno.lang = valor.to_string();
                }
            }
            if let Some(valor) = tema {
                interno.tema = valor.to_string();
            }
            if let Some(valor) = acento {
                interno.acento = valor.to_string();
            }
        }
        let Some(alvo) = wanted else {
            self.passo(EventoFluxo::Falha);
            return self.status();
        };
        let token = self
            .token_fixo
            .clone()
            .unwrap_or_else(|| segredo_base64url(18));
        let listener = match TcpListener::bind((alvo.address.as_str(), 0)) {
            Ok(listener) => listener,
            Err(erro) => {
                diag!(
                    "[phone] não deu para escutar em {} (porta livre): {erro}",
                    alvo.address
                );
                // `phone-host.cjs:240`: a falha de subida do servidor vai ao log fiel.
                (self.logar)(
                    "phone",
                    "info",
                    &format!("servidor não subiu em {}: {erro}", alvo.address),
                );
                self.passo(EventoFluxo::Falha);
                return self.status();
            }
        };
        let _ = listener.set_nonblocking(true);
        let port = listener.local_addr().map(|a| a.port()).unwrap_or(0);
        let geracao = {
            let mut interno = self.interno.lock().expect("lock do phone");
            interno.address = alvo.address.clone();
            interno.port = port;
            interno.token = Some(token);
            interno.codigo = codigo_de_seis();
            interno.geracao += 1;
            interno.rodando = true;
            interno.ultimo_pedido = Instant::now();
            interno.geracao
        };
        self.subir_threads(listener, geracao);
        self.passo(EventoFluxo::Start);
        self.status()
    }

    /// `stop(reason)` fiel: com a recepção no ar, derruba e publica o novo
    /// estado; já desligado, devolve o snapshot sem evento (idempotente).
    pub fn stop(self: &Arc<Self>, por_idle: bool) -> Value {
        let estava_no_ar = {
            let mut interno = self.interno.lock().expect("lock do phone");
            let no_ar = interno.flow.running();
            interno.fechar_servidor();
            no_ar
        };
        if estava_no_ar {
            self.passo(if por_idle {
                EventoFluxo::Idle
            } else {
                EventoFluxo::Stop
            });
        }
        self.status()
    }

    /// Troca a matéria que o celular mostra no alto.
    fn contar_materia(&self, materia: Option<MateriaPedido>) {
        let nova = materia.and_then(MateriaPedido::para_o_celular).unwrap_or(Value::Null);
        let mut interno = self.interno.lock().expect("lock do phone");
        if interno.materia != nova {
            interno.materia = nova;
            interno.materia_versao += 1;
        }
    }

    fn candidatos_da_rede(&self) -> Vec<rede::CandidatoPhone> {
        if let Some(fixos) = self.candidatos_fixos.lock().expect("redes fixas").as_ref() {
            return fixos.clone();
        }
        if let Some(forcado) = candidato_forcado_da_prova_phone() {
            return vec![forcado];
        }
        rede::candidatos_lan()
    }

    fn subir_threads(self: &Arc<Self>, listener: TcpListener, geracao: u64) {
        let aceitadora = self.clone();
        std::thread::spawn(move || {
            let abertas = Arc::new(AtomicUsize::new(0));
            loop {
                let viva = {
                    let interno = aceitadora.interno.lock().expect("lock do phone");
                    interno.rodando && interno.geracao == geracao
                };
                if !viva {
                    break;
                }
                match listener.accept() {
                    Ok((stream, _)) => {
                        /* Outro aparelho da rede pode abrir conexões e largá-las
                           presas; sem teto, a falta de threads derrubava o servidor. */
                        if abertas.load(Ordering::SeqCst) >= MAX_CONEXOES {
                            continue;
                        }
                        let vaga = Vaga::ocupar(&abertas);
                        let dona = aceitadora.clone();
                        let _ = std::thread::Builder::new().spawn(move || {
                            let _vaga = vaga;
                            atender_conexao(dona, stream, geracao);
                        });
                    }
                    Err(ref erro) if erro.kind() == std::io::ErrorKind::WouldBlock => {
                        std::thread::sleep(Duration::from_millis(20));
                    }
                    Err(_) => std::thread::sleep(Duration::from_millis(20)),
                }
            }
        });
        let vigilante = self.clone();
        let mut conferida = Instant::now();
        let mut sumiu_em: Option<Instant> = None;
        std::thread::spawn(move || loop {
            std::thread::sleep(Duration::from_millis(200));
            if conferida.elapsed() >= vigilante.vigia_rede.intervalo {
                conferida = Instant::now();
                if vigilante.endereco_ainda_existe() {
                    sumiu_em = None;
                } else if sumiu_em.get_or_insert(conferida).elapsed() >= vigilante.vigia_rede.tolerancia {
                    vigilante.perder_rede(geracao);
                    return;
                }
            }
            let ocioso = {
                let interno = vigilante.interno.lock().expect("lock do phone");
                if !interno.rodando || interno.geracao != geracao {
                    return;
                }
                interno.ultimo_pedido.elapsed() >= Duration::from_millis(vigilante.idle_ms)
            };
            if ocioso {
                vigilante.stop(true);
                return;
            }
        });
    }

    /// O endereço em que a recepção escuta ainda é de uma rede deste computador?
    fn endereco_ainda_existe(&self) -> bool {
        let endereco = self.interno.lock().expect("lock do phone").address.clone();
        self.candidatos_da_rede().iter().any(|c| c.address == endereco)
    }

    /// Trocou de rede: ninguém mais chega ao endereço do QR. Desliga e avisa,
    /// para o indicador não dizer "ligado" sobre um servidor inalcançável.
    fn perder_rede(&self, geracao: u64) {
        {
            let mut interno = self.interno.lock().expect("lock do phone");
            if !interno.rodando || interno.geracao != geracao {
                return;
            }
            interno.fechar_servidor();
            interno.flow = Fluxo::Off;
        }
        (self.logar)("phone", "info", "o endereço da recepção saiu do ar: a rede mudou");
        self.passo(EventoFluxo::Falha);
    }

    fn tocar_idle(&self) {
        let mut interno = self.interno.lock().expect("lock do phone");
        interno.ultimo_pedido = Instant::now();
    }

    fn look_atual(&self) -> (String, String, String) {
        let interno = self.interno.lock().expect("lock do phone");
        (interno.lang.clone(), interno.tema.clone(), interno.acento.clone())
    }

    fn css_da_pagina(&self) -> (String, String) {
        let (_, tema, acento) = self.look_atual();
        let look = match pagina::phone_look_css(&tema, &acento) {
            Ok(css) => css,
            Err(erro) => {
                diag!("[phone] look da página do celular falhou ({erro}); servida sem o look");
                String::new()
            }
        };
        let cast = match pagina::phone_cast_css() {
            Ok(css) => css,
            Err(erro) => {
                diag!("[phone] layout da página do celular falhou ({erro}); servida sem o cast");
                String::new()
            }
        };
        (look, cast)
    }
}

/* ---------- servidor HTTP (o `HttpServer` fiel, em std) ---------- */

#[derive(PartialEq, Eq)]
enum Rota {
    Pagina,
    Foto,
    Estado,
    /// `GET /`: o endereço curto, que pede o código.
    Entrada,
    /// `POST /code`: o código digitado.
    Codigo,
    Outra,
}

fn segredo_base64url(bytes: usize) -> String {
    let mut buffer = vec![0u8; bytes];
    getrandom::fill(&mut buffer).expect("getrandom do sistema operacional");
    URL_SAFE_NO_PAD.encode(buffer)
}

/// Seis números sorteados sem viés (descarta a sobra acima do último milhão).
fn codigo_de_seis() -> String {
    loop {
        let mut b = [0u8; 4];
        getrandom::fill(&mut b).expect("getrandom do sistema operacional");
        let n = u32::from_le_bytes(b);
        if n < u32::MAX - u32::MAX % 1_000_000 {
            return format!("{:06}", n % 1_000_000);
        }
    }
}

/// Igualdade em tempo constante para o token do caminho (o `tokenOk` fiel
/// compara com XOR acumulado; comprimento diferente também não casa).
fn token_confere(esperado: &str, recebido: &str) -> bool {
    let (a, b) = (esperado.as_bytes(), recebido.as_bytes());
    let mut diff = (a.len() ^ b.len()) as u32;
    for i in 0..a.len().min(b.len()) {
        diff |= (a[i] ^ b[i]) as u32;
    }
    diff == 0
}

/// O `photoIdOk` fiel (`/^[A-Za-z0-9_-]{8,64}$/`).
fn photo_id_ok(id: &str) -> bool {
    (8..=64).contains(&id.len())
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

/// CSP da página como o `deCsp` fiel (`phone-host.cjs:108`): nonce no
/// estilo/script, fontes embutidas em `data:`, envio/retorno na própria
/// origem e miniaturas `blob:`; sem isto o WebKit bloqueia as fontes da
/// página, o POST da foto e as miniaturas.
fn csp_da_pagina(nonce: &str) -> String {
    format!(
        "default-src 'none'; script-src 'nonce-{nonce}'; style-src 'nonce-{nonce}'; font-src data:; connect-src 'self'; img-src 'self' blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    )
}

/// A página vai comprimida para quem aceita (todo navegador): cai pela metade.
fn responder_pagina(stream: &mut TcpStream, status: u16, corpo: &str, csp: &str, gzip: bool) {
    let extra = format!("Content-Security-Policy: {csp}\r\nVary: Accept-Encoding\r\n");
    if gzip {
        let mut gz = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::best());
        if let Ok(bytes) = gz.write_all(corpo.as_bytes()).and_then(|()| gz.finish()) {
            responder(stream, status, HTML, &bytes, &format!("{extra}Content-Encoding: gzip\r\n"));
            return;
        }
    }
    responder(stream, status, HTML, corpo.as_bytes(), &extra);
}

/// `gzip` na lista do `Accept-Encoding`, sem `q=0`.
fn aceita_gzip(valor: &str) -> bool {
    valor.split(',').any(|item| {
        let mut partes = item.split(';').map(str::trim);
        partes.next().is_some_and(|nome| nome.eq_ignore_ascii_case("gzip"))
            && !partes.any(|p| p.replace(' ', "").strip_prefix("q=").is_some_and(|q| q.parse::<f32>() == Ok(0.0)))
    })
}

const HTML: &str = "text/html; charset=utf-8";

/// `extra`: cabeçalhos a mais, cada um com o seu `\r\n`.
fn responder(
    stream: &mut TcpStream,
    status: u16,
    content_type: &str,
    corpo: &[u8],
    extra: &str,
) {
    let frase = match status {
        200 => "OK",
        201 => "Created",
        403 => "Forbidden",
        404 => "Not Found",
        413 => "Payload Too Large",
        415 => "Unsupported Media Type",
        429 => "Too Many Requests",
        _ => "Status",
    };
    let mut cabeca = format!(
        "HTTP/1.1 {status} {frase}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nReferer-Policy: no-referrer\r\nConnection: close\r\n",
        corpo.len()
    );
    cabeca.push_str(extra);
    cabeca.push_str("\r\n");
    let _ = stream.write_all(cabeca.as_bytes());
    let _ = stream.write_all(corpo);
    let _ = stream.flush();
}

struct PedidoHttp {
    metodo: String,
    segmentos: Vec<String>,
    /// `None` sem Content-Length: o corpo vale até a conexão fechar,
    /// como no `collectBody` fiel.
    content_length: Option<usize>,
    photo_id: Option<String>,
    gzip: bool,
    resto: Vec<u8>,
}

/// Lê a linha de pedido e os cabeçalhos (com teto), guardando o que já
/// veio do corpo no mesmo pacote.
fn ler_cabecalhos(stream: &mut TcpStream) -> Option<PedidoHttp> {
    let _ = stream.set_read_timeout(Some(TIMEOUT_CABECALHO));
    let limite = Instant::now() + TIMEOUT_CABECALHO;
    let mut buffer: Vec<u8> = Vec::new();
    let mut bloco = [0u8; 8192];
    let fim = loop {
        if let Some(pos) = encontrar(&buffer, b"\r\n\r\n") {
            break pos + 4;
        }
        if let Some(pos) = encontrar(&buffer, b"\n\n") {
            break pos + 2;
        }
        /* O prazo é do cabeçalho inteiro: um byte a cada 14 s segurava a conexão. */
        if buffer.len() > TETO_CABECALHOS || Instant::now() > limite {
            return None;
        }
        match stream.read(&mut bloco) {
            Ok(0) | Err(_) => return None,
            Ok(n) => buffer.extend_from_slice(&bloco[..n]),
        }
    };
    let texto = String::from_utf8_lossy(&buffer[..fim]).into_owned();
    let mut linhas = texto.lines();
    let linha_pedido = linhas.next()?;
    let mut partes = linha_pedido.split_whitespace();
    let metodo = partes.next()?.to_string();
    let alvo = partes.next()?.to_string();
    let path = alvo.split('?').next().unwrap_or("");
    let segmentos: Vec<String> = path
        .split('/')
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
        .collect();
    let mut content_length: Option<usize> = None;
    let mut photo_id = None;
    let mut gzip = false;
    for linha in linhas {
        let Some((nome, valor)) = linha.split_once(':') else {
            continue;
        };
        let valor = valor.trim();
        match nome.trim().to_lowercase().as_str() {
            "content-length" => content_length = valor.parse().ok(),
            "x-mesa-photo-id" => photo_id = Some(valor.to_string()),
            "accept-encoding" => gzip = aceita_gzip(valor),
            _ => {}
        }
    }
    Some(PedidoHttp {
        metodo,
        segmentos,
        content_length,
        photo_id,
        gzip,
        resto: buffer[fim..].to_vec(),
    })
}

/// Um lugar entre as conexões abertas; sai junto com a thread que o segura.
struct Vaga(Arc<AtomicUsize>);

impl Vaga {
    fn ocupar(abertas: &Arc<AtomicUsize>) -> Self {
        abertas.fetch_add(1, Ordering::SeqCst);
        Self(abertas.clone())
    }
}

impl Drop for Vaga {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::SeqCst);
    }
}

fn encontrar(buffer: &[u8], padrao: &[u8]) -> Option<usize> {
    buffer.windows(padrao.len()).position(|janela| janela == padrao)
}

fn json_negado() -> Value {
    json!({ "ok": false })
}

/// Atende uma conexão: o `onRequest` fiel (`phone-host.cjs:76-205`) —
/// portão do token, página com nonce, upload com veredicto da Bend.
fn atender_conexao(estado: Arc<PhoneEstado>, mut stream: TcpStream, geracao: u64) {
    let _ = stream.set_nodelay(true);
    // No macOS o socket aceito herda o O_NONBLOCK do listener; sem isto a
    // leitura do corpo voltaria WouldBlock e encerraria a foto no meio.
    let _ = stream.set_nonblocking(false);
    let Some(pedido) = ler_cabecalhos(&mut stream) else {
        return;
    };
    let rota = if pedido.segmentos.is_empty() && pedido.metodo == "GET" {
        Rota::Entrada
    } else if pedido.segmentos.len() == 1 && pedido.metodo == "POST" && pedido.segmentos[0] == "code" {
        Rota::Codigo
    } else if pedido.segmentos.len() == 1 && pedido.metodo == "GET" {
        Rota::Pagina
    } else if pedido.segmentos.len() == 2 && pedido.metodo == "POST" && pedido.segmentos[1] == "photo" {
        Rota::Foto
    } else if pedido.segmentos.len() == 3 && pedido.metodo == "GET" && pedido.segmentos[1] == "state" {
        Rota::Estado
    } else {
        Rota::Outra
    };
    let primeiro = pedido.segmentos.first().cloned().unwrap_or_default();
    let aberta = {
        let interno = estado.interno.lock().expect("lock do phone");
        interno.rodando
            && interno
                .token
                .as_deref()
                .is_some_and(|token| token_confere(token, &primeiro))
    };
    let (lang, _, _) = estado.look_atual();
    /* Antes do portão do token: quem digitou o endereço curto ainda não o tem.
       Nada disto conta como uso, senão um estranho segurava a recepção ligada. */
    if rota == Rota::Entrada {
        let (look, cast) = estado.css_da_pagina();
        let nonce = crate::base64_codificar(&segredo_bytes(12));
        let corpo = pagina::pagina_codigo_html(&lang, &nonce, &look, &cast);
        responder_pagina(&mut stream, 200, &corpo, &csp_da_pagina(&nonce), pedido.gzip);
        return;
    }
    if rota == Rota::Codigo {
        atender_codigo(&estado, &mut stream, &pedido, geracao);
        return;
    }
    if !aberta {
        if rota == Rota::Pagina {
            let (look, cast) = estado.css_da_pagina();
            let nonce = crate::base64_codificar(&segredo_bytes(12));
            let corpo = pagina::pagina_vencida_html(&lang, &nonce, &look, &cast);
            let csp = csp_da_pagina(&nonce);
            responder_pagina(&mut stream, 404, &corpo, &csp, pedido.gzip);
        } else {
            responder(&mut stream, 404, "application/json", json_negado().to_string().as_bytes(), "");
        }
        return;
    }
    /* A página aberta no bolso pergunta sozinha: isso não é uso. */
    if rota != Rota::Estado {
        estado.tocar_idle();
    }
    match rota {
        Rota::Pagina => {
            let marcou_seen = {
                let mut interno = estado.interno.lock().expect("lock do phone");
                if interno.seen {
                    false
                } else {
                    interno.seen = true;
                    true
                }
            };
            if marcou_seen {
                let snapshot = estado.status();
                (estado.emitir)("phone-event", json!({ "status": snapshot }));
            }
            let (look, cast) = estado.css_da_pagina();
            let nonce = crate::base64_codificar(&segredo_bytes(12));
            let inicio = estado.interno.lock().expect("lock do phone").inicio();
            let corpo = pagina::pagina_phone_html(
                &lang,
                &nonce,
                (MAX_FOTO_BYTES / 1048576) as u64,
                &look,
                &cast,
                &inicio,
            );
            let csp = csp_da_pagina(&nonce);
            responder_pagina(&mut stream, 200, &corpo, &csp, pedido.gzip);
        }
        Rota::Estado => atender_estado(&estado, &mut stream, &pedido.segmentos[2], geracao),
        Rota::Foto => atender_upload(&estado, &mut stream, pedido, geracao),
        Rota::Entrada | Rota::Codigo | Rota::Outra => {
            responder(&mut stream, 404, "application/json", json_negado().to_string().as_bytes(), "");
        }
    }
}

/// `POST /code`: o código certo devolve o caminho com o token; o errado conta,
/// e depois de `MAX_ERROS_CODIGO` nem o certo entra. Quem já tem o token (o QR,
/// ou um celular ligado antes) segue como estava.
fn atender_codigo(estado: &PhoneEstado, stream: &mut TcpStream, pedido: &PedidoHttp, geracao: u64) {
    const TETO: usize = 16;
    let tamanho = pedido.content_length.unwrap_or(0);
    let mut corpo = pedido.resto.clone();
    if tamanho <= TETO {
        let _ = stream.set_read_timeout(Some(TIMEOUT_CABECALHO));
        let mut bloco = [0u8; TETO];
        while corpo.len() < tamanho {
            match stream.read(&mut bloco) {
                Ok(0) | Err(_) => break,
                Ok(n) => corpo.extend_from_slice(&bloco[..n]),
            }
        }
    }
    if tamanho != 6 || corpo.len() < 6 || !corpo[..6].iter().all(u8::is_ascii_digit) {
        responder(stream, 404, "application/json", json_negado().to_string().as_bytes(), "");
        return;
    }
    /* Conferir e contar sob o mesmo lock: pedidos ao mesmo tempo não furam o limite. */
    let (status, resposta, travou) = {
        let mut interno = estado.interno.lock().expect("lock do phone");
        if !interno.rodando || interno.geracao != geracao {
            (404, json_negado(), false)
        } else if interno.erros_codigo >= MAX_ERROS_CODIGO {
            (429, json!({ "ok": false }), false)
        } else if token_confere(&interno.codigo, &String::from_utf8_lossy(&corpo[..6])) {
            interno.ultimo_pedido = Instant::now();
            let token = interno.token.clone().unwrap_or_default();
            (200, json!({ "ok": true, "path": format!("/{token}") }), false)
        } else {
            interno.erros_codigo += 1;
            let travou = interno.erros_codigo >= MAX_ERROS_CODIGO;
            (if travou { 429 } else { 403 }, json!({ "ok": false }), travou)
        }
    };
    if travou {
        (estado.logar)("phone", "info", "código errado vezes demais: o endereço curto travou até Reiniciar");
        (estado.emitir)("phone-event", json!({ "status": estado.status() }));
    }
    responder(stream, status, "application/json", resposta.to_string().as_bytes(), "");
}

/// `GET /<token>/state/<versão>`: segura o pedido até a matéria ser outra que a
/// `versão` do celular. Quando a recepção para, responde 404 na hora.
fn atender_estado(estado: &PhoneEstado, stream: &mut TcpStream, versao: &str, geracao: u64) {
    let limite = Instant::now() + ESPERA_ESTADO;
    loop {
        let resposta = {
            let interno = estado.interno.lock().expect("lock do phone");
            if !interno.rodando || interno.geracao != geracao {
                Some((404, json_negado()))
            } else if interno.materia_versao.to_string() != versao || Instant::now() >= limite {
                Some((200, interno.inicio()))
            } else {
                None
            }
        };
        if let Some((status, corpo)) = resposta {
            responder(stream, status, "application/json", corpo.to_string().as_bytes(), "");
            return;
        }
        std::thread::sleep(Duration::from_millis(100));
    }
}

fn segredo_bytes(bytes: usize) -> Vec<u8> {
    let mut buffer = vec![0u8; bytes];
    getrandom::fill(&mut buffer).expect("getrandom do sistema operacional");
    buffer
}

/// Lê o corpo da foto: guarda até o teto da foto, escoa o resto até o fim
/// declarado e desiste (fecha sem responder) acima de 4x o teto - o
/// `collectBody` fiel (`phone-host.cjs:57-73`). Devolve
/// `(guardado, total, transbordou)`; `None` quando passa do teto de descarte.
fn ler_corpo(stream: &mut TcpStream, pedido: &PedidoHttp) -> Option<(Vec<u8>, u64, bool)> {
    let _ = stream.set_read_timeout(Some(TIMEOUT_CORPO));
    let alvo = pedido.content_length.map(|n| n as u64).unwrap_or(u64::MAX);
    let mut guardado: Vec<u8> = Vec::with_capacity(
        pedido
            .content_length
            .unwrap_or(0)
            .min(MAX_FOTO_BYTES),
    );
    let mut total: u64 = 0;
    let mut pendentes = pedido.resto.clone();
    let mut bloco = [0u8; 65536];
    while total < alvo {
        let cabem = (MAX_FOTO_BYTES as u64).saturating_sub(guardado.len() as u64) as usize;
        if !pendentes.is_empty() {
            let n = pendentes.len().min((alvo - total) as usize);
            guardado.extend_from_slice(&pendentes[..n.min(cabem)]);
            total += n as u64;
            pendentes.drain(..n);
            continue;
        }
        let limite = ((alvo - total) as usize).min(bloco.len());
        match stream.read(&mut bloco[..limite]) {
            Ok(0) => break,
            Ok(n) => {
                guardado.extend_from_slice(&bloco[..n.min(cabem)]);
                total += n as u64;
            }
            Err(_) => break,
        }
    }
    // Corpo sem Content-Length confiável (cliente fechou antes): vale o
    // que chegou, como no `data`/`end` do servidor fiel.
    if total > TETO_CORPO_DESCARTE {
        return None;
    }
    let transbordou = total > MAX_FOTO_BYTES as u64;
    Some((guardado, total, transbordou))
}

/// A rota `POST /<token>/photo` (o ramo de upload fiel,
/// `phone-host.cjs:163-196`): reenvio mesmo id devolve 200 sem duplicar; o
/// veredicto da Bend decide 201/413/415; a foto limpa sai no evento antes
/// do `{status}` de `received`.
fn atender_upload(estado: &PhoneEstado, stream: &mut TcpStream, pedido: PedidoHttp, geracao: u64) {
    let Some((guardado, _total, transbordou)) = ler_corpo(stream, &pedido) else {
        return; // acima de 4x o teto: fecha sem responder, como o `destroy` fiel
    };
    let id_valido = pedido
        .photo_id
        .as_deref()
        .is_some_and(photo_id_ok);
    if id_valido {
        let ja_veio = {
            let interno = estado.interno.lock().expect("lock do phone");
            pedido
                .photo_id
                .as_deref()
                .is_some_and(|id| interno.photo_ids.contains(id))
        };
        if ja_veio {
            let count = estado.interno.lock().expect("lock do phone").photos;
            responder(
                stream,
                200,
                "application/json",
                json!({ "ok": true, "count": count }).to_string().as_bytes(),
                "",
            );
            return;
        }
    }
    let kind = imagem::sniff_foto(&guardado);
    let limpo: Option<(Vec<u8>, u8)> = match kind {
        Some(tipo) if !transbordou => match imagem::clean_foto(&guardado, tipo) {
            Ok(limpo) => Some(limpo),
            Err(erro) => {
                diag!("[phone] foto recusada (imagem malformada): {erro}");
                (estado.logar)("phone", "info", &format!("foto recusada: {erro}"));
                None
            }
        },
        Some(_) => Some((guardado.clone(), 1)),
        None => None,
    };
    // O `photo` da Bend (`phonedrop.core.js:177-196`): o portão já passou,
    // então `Gone` não acontece aqui; transbordo é `TooLarge` direto.
    let recusa: Option<(u16, &str)> = if transbordou {
        Some((413, "size"))
    } else if limpo.is_none() || guardado.is_empty() {
        Some((415, "type"))
    } else if guardado.len() > MAX_FOTO_BYTES {
        Some((413, "size"))
    } else {
        let cheio = {
            let interno = estado.interno.lock().expect("lock do phone");
            interno.flow.received() >= MAX_FOTOS
                || interno.total + guardado.len() as u64 > MAX_SESSAO_BYTES
        };
        if cheio {
            Some((413, "full"))
        } else {
            None
        }
    };
    if let Some((status, reason)) = recusa {
        responder(
            stream,
            status,
            "application/json",
            json!({ "ok": false, "reason": reason }).to_string().as_bytes(),
            "",
        );
        return;
    }
    let (bytes_limpos, orientacao) = limpo.expect("aceita sempre tem foto limpa");
    let tipo = kind.expect("aceita sempre tem tipo reconhecido");
    let numero = {
        let mut interno = estado.interno.lock().expect("lock do phone");
        /* A pessoa pode ter encerrado enquanto a foto subia. */
        if !interno.rodando || interno.geracao != geracao {
            return;
        }
        interno.photos += 1;
        interno.total += guardado.len() as u64;
        if id_valido {
            if let Some(id) = &pedido.photo_id {
                interno.photo_ids.insert(id.clone());
            }
        }
        interno.photos
    };
    let (lang, _, _) = estado.look_atual();
    let nome = pagina::texto_com(
        &lang,
        "phone.photoName",
        &[("n", &numero.to_string())],
    );
    (estado.emitir)(
        "phone-event",
        json!({ "photo": {
            "bytes": bytes_limpos,
            "mimeType": tipo.mime(),
            "name": nome,
            "orientation": orientacao,
        }}),
    );
    let snapshot = {
        let mut interno = estado.interno.lock().expect("lock do phone");
        interno.flow = interno.flow.step(EventoFluxo::Photo);
        interno.snapshot()
    };
    (estado.emitir)("phone-event", json!({ "status": snapshot }));
    responder(
        stream,
        201,
        "application/json",
        json!({ "ok": true, "count": numero }).to_string().as_bytes(),
        "",
    );
}

/* ---------- comandos para o renderer (o preload fiel) ---------- */

#[tauri::command]
pub fn casca_phone_start(
    estado: tauri::State<'_, Arc<PhoneEstado>>,
    address: Option<String>,
    lang: Option<String>,
    tema: Option<String>,
    acento: Option<String>,
) -> Value {
    estado.start(
        address.as_deref().unwrap_or(""),
        lang.as_deref(),
        tema.as_deref(),
        acento.as_deref(),
    )
}

/// O que a janela conta da matéria aberta. `figure` escolhe a cor da casa;
/// `light`/`dark` são os tons de quem escolheu uma cor própria, e `fill` o dos
/// botões principais, escurecido para a letra branca. Vazio é Grafite.
#[derive(serde::Deserialize)]
pub struct MateriaPedido {
    name: String,
    #[serde(default)]
    figure: String,
    #[serde(default)]
    light: String,
    #[serde(default)]
    dark: String,
    #[serde(default)]
    fill: String,
}

impl MateriaPedido {
    fn para_o_celular(self) -> Option<Value> {
        let limpo: String = self.name.chars().filter(|c| !c.is_control()).take(80).collect();
        let nome = limpo.trim();
        if nome.is_empty() {
            return None;
        }
        let hex = |tom: &str| tom.len() == 7 && tom.starts_with('#') && tom[1..].bytes().all(|b| b.is_ascii_hexdigit());
        let (light, dark, fill) = if hex(&self.light) && hex(&self.dark) {
            let fill = if hex(&self.fill) { self.fill } else { String::new() };
            (self.light, self.dark, fill)
        } else {
            let (light, dark) = pagina::tons_da_figura(&self.figure);
            (light, dark, pagina::botao_da_figura(&self.figure))
        };
        Some(json!({ "name": nome, "light": light, "dark": dark, "fill": fill }))
    }
}

#[tauri::command]
pub fn casca_phone_materia(estado: tauri::State<'_, Arc<PhoneEstado>>, materia: Option<MateriaPedido>) {
    estado.contar_materia(materia);
}

#[tauri::command]
pub fn casca_phone_stop(estado: tauri::State<'_, Arc<PhoneEstado>>) -> Value {
    estado.stop(false)
}

#[tauri::command]
pub fn casca_phone_status(estado: tauri::State<'_, Arc<PhoneEstado>>) -> Value {
    estado.status()
}

#[cfg(test)]
mod test_integracao_http {
    use super::{rede, PhoneEstado};
    use serde_json::{json, Value};
    use std::io::{Read, Write};
    use std::net::TcpStream;
    use std::sync::{Arc, Mutex};
    use std::time::{Duration, Instant};

    const TOKEN_TESTE: &str = "token-de-teste-123456";

    /// Estado com o canal `phone-event` capturado num vetor nomeado.
    fn estado_de_teste(
        idle_ms: u64,
        token_fixo: Option<&str>,
    ) -> (Arc<PhoneEstado>, Arc<Mutex<Vec<Value>>>) {
        let eventos: Arc<Mutex<Vec<Value>>> = Arc::new(Mutex::new(Vec::new()));
        let captura = eventos.clone();
        let emitir: Arc<dyn Fn(&str, Value) + Send + Sync> =
            Arc::new(move |_canal, carga| captura.lock().unwrap().push(carga));
        let estado = PhoneEstado::montar(
            emitir,
            idle_ms,
            token_fixo.map(|t| t.to_string()),
            Some(vec![rede::CandidatoPhone {
                name: "test".to_string(),
                address: "127.0.0.1".to_string(),
            }]),
        );
        (Arc::new(estado), eventos)
    }

    /// Estado com o log fiel capturado (área, nível, frase) num vetor nomeado,
    /// para o candidato fixado em `address`.
    fn estado_de_teste_com_endereco_e_logs(
        idle_ms: u64,
        token_fixo: Option<&str>,
        address: &str,
    ) -> (Arc<PhoneEstado>, Arc<Mutex<Vec<(String, String, String)>>>) {
        let eventos: Arc<Mutex<Vec<Value>>> = Arc::new(Mutex::new(Vec::new()));
        let captura = eventos.clone();
        let emitir: Arc<dyn Fn(&str, Value) + Send + Sync> =
            Arc::new(move |_canal, carga| captura.lock().unwrap().push(carga));
        let logs: Arc<Mutex<Vec<(String, String, String)>>> =
            Arc::new(Mutex::new(Vec::new()));
        let captura_logs = logs.clone();
        let logar: Arc<dyn Fn(&str, &str, &str) + Send + Sync> = Arc::new(
            move |area, level, mensagem| {
                captura_logs.lock().unwrap().push((
                    area.to_string(),
                    level.to_string(),
                    mensagem.to_string(),
                ));
            },
        );
        let estado = PhoneEstado::montar(
            emitir,
            idle_ms,
            token_fixo.map(|t| t.to_string()),
            Some(vec![rede::CandidatoPhone {
                name: "test".to_string(),
                address: address.to_string(),
            }]),
        )
        .com_logar(logar);
        (Arc::new(estado), logs)
    }

    /// Estado com o log fiel capturado (área, nível, frase) num vetor nomeado.
    fn estado_de_teste_com_logs(
        idle_ms: u64,
        token_fixo: Option<&str>,
    ) -> (Arc<PhoneEstado>, Arc<Mutex<Vec<(String, String, String)>>>) {
        estado_de_teste_com_endereco_e_logs(idle_ms, token_fixo, "127.0.0.1")
    }

    /// Estado sem candidatos fixos: deixa `candidatos_da_rede` decidir pela
    /// env de prova (com a feature/debug) ou pelas interfaces reais (release).
    fn estado_sem_candidatos_fixos() -> Arc<PhoneEstado> {
        let emitir: Arc<dyn Fn(&str, Value) + Send + Sync> = Arc::new(|_, _| {});
        Arc::new(PhoneEstado::montar(emitir, 600_000, None, None))
    }

    fn porta_do_status(status: &Value) -> u16 {
        let url = status["url"].as_str().unwrap_or("");
        url.rsplit(':')
            .next()
            .and_then(|r| r.split('/').next())
            .and_then(|p| p.parse().ok())
            .expect("status ligado tem porta na url")
    }

    /// Cliente HTTP sintético sobre TCP real: manda o pedido cru e lê a
    /// resposta inteira (o servidor fecha a conexão, como o fiel).
    fn http_cru(porta: u16, pedido: &str) -> (u16, String, Vec<u8>) {
        let mut stream = TcpStream::connect(("127.0.0.1", porta)).expect("conectar no host");
        stream
            .set_read_timeout(Some(Duration::from_secs(10)))
            .unwrap();
        stream.write_all(pedido.as_bytes()).unwrap();
        let mut resposta = Vec::new();
        let _ = stream.read_to_end(&mut resposta);
        let texto = String::from_utf8_lossy(&resposta).into_owned();
        let status: u16 = texto
            .split_whitespace()
            .nth(1)
            .and_then(|n| n.parse().ok())
            .unwrap_or(0);
        let corpo = resposta
            .windows(4)
            .position(|w| w == b"\r\n\r\n")
            .map(|p| resposta[p + 4..].to_vec())
            .unwrap_or_default();
        (status, texto, corpo)
    }

    fn get(porta: u16, caminho: &str) -> (u16, String, Vec<u8>) {
        http_cru(
            porta,
            &format!("GET {caminho} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n"),
        )
    }

    #[test]
    fn pagina_vai_comprimida_so_para_quem_aceita() {
        let (estado, _) = estado_de_teste(600_000, None);
        let ligado = estado.start("", Some("pt-BR"), Some("auto"), Some("graphite"));
        let porta = porta_do_status(&ligado);
        let caminho = format!("/{}", ligado["url"].as_str().unwrap().rsplit('/').next().unwrap());
        let (_, cabeca, inteira) = get(porta, &caminho);
        assert!(!cabeca.contains("Content-Encoding"));
        let pedir = |aceita: &str| http_cru(porta, &format!("GET {caminho} HTTP/1.1\r\nHost: x\r\nAccept-Encoding: {aceita}\r\n\r\n"));
        let (status, cabeca, curta) = pedir("br;q=1.0, gzip, deflate");
        assert_eq!(status, 200);
        assert!(cabeca.contains("Content-Encoding: gzip\r\n") && cabeca.contains("Content-Security-Policy: "));
        let mut aberta = String::new();
        flate2::read::GzDecoder::new(&curta[..]).read_to_string(&mut aberta).unwrap();
        assert!(aberta.starts_with("<!doctype html>") && aberta.trim_end().ends_with("</html>"));
        assert_eq!(aberta.len(), inteira.len(), "a mesma página, fora o nonce");
        assert!(curta.len() < 60_000, "a página pesa {} bytes na rede", curta.len());
        assert!(!pedir("gzip;q=0, identity").1.contains("Content-Encoding"));
        estado.stop(false);
    }

    fn post_foto(porta: u16, caminho: &str, corpo: &[u8], photo_id: Option<&str>) -> (u16, String, Vec<u8>) {
        let mut pedido = format!(
            "POST {caminho} HTTP/1.1\r\nHost: x\r\nContent-Type: application/octet-stream\r\nContent-Length: {}\r\nConnection: close\r\n",
            corpo.len()
        );
        if let Some(id) = photo_id {
            pedido.push_str(&format!("X-Mesa-Photo-Id: {id}\r\n"));
        }
        pedido.push_str("\r\n");
        let mut stream = TcpStream::connect(("127.0.0.1", porta)).expect("conectar no host");
        stream.set_read_timeout(Some(Duration::from_secs(10))).unwrap();
        stream.write_all(pedido.as_bytes()).unwrap();
        stream.write_all(corpo).unwrap();
        let mut resposta = Vec::new();
        let _ = stream.read_to_end(&mut resposta);
        let texto = String::from_utf8_lossy(&resposta).into_owned();
        let status: u16 = texto
            .split_whitespace()
            .nth(1)
            .and_then(|n| n.parse().ok())
            .unwrap_or(0);
        let corpo_resp = resposta
            .windows(4)
            .position(|w| w == b"\r\n\r\n")
            .map(|p| resposta[p + 4..].to_vec())
            .unwrap_or_default();
        (status, texto, corpo_resp)
    }

    /// JPEG sintético mínimo válido para o cleaner: SOI, APP0, SOS, dados, EOI.
    fn jpeg_sintetico() -> Vec<u8> {
        let mut v = vec![0xff, 0xd8];
        let seg = |v: &mut Vec<u8>, marker: u8, body: &[u8]| {
            v.extend_from_slice(&[0xff, marker]);
            v.extend_from_slice(&u16::to_be_bytes((body.len() + 2) as u16));
            v.extend_from_slice(body);
        };
        seg(&mut v, 0xe0, b"JFIF\0");
        seg(&mut v, 0xda, &[1, 2, 3, 4]);
        v.extend_from_slice(&[9, 9, 9, 0xff, 0xd9]);
        v
    }

    #[test]
    fn pagina_rotas_e_portao_do_token() {
        let (estado, eventos) = estado_de_teste(600_000, Some(TOKEN_TESTE));
        assert_eq!(estado.status()["state"], "off");
        let ligado = estado.start("", Some("pt-BR"), Some("dark"), Some("graphite"));
        assert_eq!(ligado["state"], "waiting");
        // Porta de 5 dígitos + token de 20 caracteres fecha na versão 4.
        assert_eq!(ligado["qr"]["size"], 33);
        assert_eq!(ligado["candidates"][0]["address"], "127.0.0.1");
        let porta = porta_do_status(&ligado);

        let (status, cabecas, corpo) = get(porta, &format!("/{TOKEN_TESTE}"));
        assert_eq!(status, 200);
        assert!(cabecas.contains("Cache-Control: no-store"));
        assert!(cabecas.contains("Content-Security-Policy:"));
        assert!(cabecas.contains("nonce-"), "CSP com nonce: {cabecas}");
        assert!(
            cabecas.contains("font-src data:; connect-src 'self'; img-src 'self' blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"),
            "CSP da página permite fontes data, upload na origem e miniaturas blob como a fiel: {cabecas}"
        );
        let html = String::from_utf8_lossy(&corpo).into_owned();
        assert!(html.contains("Foto para a Summa"), "página pt-BR");
        // Primeira visita marca `seen` e publica o status.
        let depois = estado.status();
        assert_eq!(depois["seen"], true);
        assert!(eventos.lock().unwrap().iter().any(|e| e["status"]["seen"] == true));

        let (status, cabecas_vencida, corpo) = get(porta, "/token-errado");
        assert_eq!(status, 404);
        assert!(
            cabecas_vencida.contains("font-src data:; connect-src 'self'; img-src 'self' blob:"),
            "CSP da página vencida permite fontes data e miniaturas como a fiel: {cabecas_vencida}"
        );
        assert!(
            String::from_utf8_lossy(&corpo).contains("parou de receber fotos"),
            "página vencida"
        );
        let (status, _, corpo) = get(porta, "/a/b");
        assert_eq!(status, 404);
        assert_eq!(
            serde_json::from_slice::<Value>(&corpo).unwrap(),
            json!({ "ok": false })
        );
        let (status, _, _) = get(porta, &format!("/{TOKEN_TESTE}/photo"));
        assert_eq!(status, 404, "GET na rota da foto não é página");
        estado.stop(false);
    }

    fn digitar(porta: u16, codigo: &str) -> (u16, Value) {
        let (status, _, corpo) = post_foto(porta, "/code", codigo.as_bytes(), None);
        (status, serde_json::from_slice(&corpo).unwrap_or(Value::Null))
    }

    fn outro_codigo(certo: &str) -> String {
        format!("{:06}", (certo.parse::<u32>().unwrap() + 1) % 1_000_000)
    }

    #[test]
    fn endereco_curto_troca_o_codigo_pelo_token() {
        let (estado, _) = estado_de_teste(600_000, Some(TOKEN_TESTE));
        let ligado = estado.start("", Some("pt-BR"), Some("auto"), Some("graphite"));
        let porta = porta_do_status(&ligado);
        let codigo = ligado["code"].as_str().unwrap().to_string();
        assert!(codigo.len() == 6 && codigo.bytes().all(|b| b.is_ascii_digit()), "{codigo}");
        assert_eq!(ligado["short"], format!("127.0.0.1:{porta}"));
        assert_eq!(ligado["locked"], false);
        let (status, cabecas, corpo) = get(porta, "/");
        let html = String::from_utf8_lossy(&corpo).into_owned();
        assert_eq!(status, 200);
        assert!(cabecas.contains("form-action 'none'"), "{cabecas}");
        assert!(html.contains("Digite o código") && !html.contains(TOKEN_TESTE) && !html.contains(&codigo));
        assert_eq!(estado.status()["seen"], false, "a página do código não é o celular ligado");
        assert_eq!(digitar(porta, &outro_codigo(&codigo)), (403, json!({ "ok": false })));
        assert_eq!(digitar(porta, &codigo), (200, json!({ "ok": true, "path": format!("/{TOKEN_TESTE}") })));
        for ruim in ["", "12345", "1234567", "abcdef"] {
            assert_eq!(digitar(porta, ruim).0, 404, "{ruim:?} não é um código");
        }
        assert_eq!(estado.stop(false)["code"], "");
    }

    #[test]
    fn codigo_trava_no_servidor_inteiro_sem_derrubar_quem_ja_entrou() {
        let (estado, eventos) = estado_de_teste(600_000, Some(TOKEN_TESTE));
        let ligado = estado.start("", Some("pt-BR"), Some("auto"), Some("graphite"));
        let porta = porta_do_status(&ligado);
        let codigo = ligado["code"].as_str().unwrap().to_string();
        /* Pedidos ao mesmo tempo: só quatro erros são respondidos como erro. */
        let errado = outro_codigo(&codigo);
        let respostas: Vec<u16> = (0..12)
            .map(|_| {
                let errado = errado.clone();
                std::thread::spawn(move || digitar(porta, &errado).0)
            })
            .collect::<Vec<_>>()
            .into_iter()
            .map(|t| t.join().unwrap())
            .collect();
        assert_eq!(respostas.iter().filter(|&&s| s == 403).count(), super::MAX_ERROS_CODIGO as usize - 1, "{respostas:?}");
        assert_eq!(digitar(porta, &codigo).0, 429, "travado, nem o certo entra");
        assert_eq!(estado.status()["locked"], true);
        assert_eq!(eventos.lock().unwrap().iter().filter(|e| e["status"]["locked"] == true).count(), 1);
        /* O celular que já tem o token segue mandando foto. */
        assert_eq!(get(porta, &format!("/{TOKEN_TESTE}")).0, 200);
        assert_eq!(post_foto(porta, &format!("/{TOKEN_TESTE}/photo"), &jpeg_sintetico(), Some("depois-01")).0, 201);
        let novo = estado.start("", Some("pt-BR"), Some("auto"), Some("graphite"));
        assert_eq!(novo["locked"], false);
        assert_eq!(digitar(porta_do_status(&novo), novo["code"].as_str().unwrap()).0, 200);
        estado.stop(false);
    }

    #[test]
    fn upload_jpeg_limpo_e_eventos_na_ordem_fiel() {
        let (estado, eventos) = estado_de_teste(600_000, Some(TOKEN_TESTE));
        let ligado = estado.start("", Some("en"), Some("auto"), Some("violet"));
        let porta = porta_do_status(&ligado);
        let foto = jpeg_sintetico();
        let (status, _, corpo) =
            post_foto(porta, &format!("/{TOKEN_TESTE}/photo"), &foto, Some("foto-id-1234"));
        assert_eq!(status, 201);
        assert_eq!(
            serde_json::from_slice::<Value>(&corpo).unwrap(),
            json!({ "ok": true, "count": 1 })
        );
        let eventos = eventos.lock().unwrap();
        let com_foto = eventos.iter().find(|e| e.get("photo").is_some()).expect("evento de foto");
        assert_eq!(com_foto["photo"]["mimeType"], "image/jpeg");
        assert_eq!(com_foto["photo"]["name"], "phone photo 1");
        assert_eq!(com_foto["photo"]["orientation"], 1);
        let bytes = com_foto["photo"]["bytes"].as_array().unwrap();
        assert_eq!(bytes[0], 0xff);
        assert_eq!(bytes[1], 0xd8);
        // Depois do evento da foto vem o {status} received.
        let pos_foto = eventos.iter().position(|e| e.get("photo").is_some()).unwrap();
        assert_eq!(eventos[pos_foto + 1]["status"]["state"], "received");
        assert_eq!(eventos[pos_foto + 1]["status"]["count"], 1);
    }

    #[test]
    fn upload_recusa_tipo_tamanho_e_repetido() {
        let (estado, _) = estado_de_teste(600_000, Some(TOKEN_TESTE));
        let ligado = estado.start("", Some("pt-BR"), Some("dark"), Some("graphite"));
        let porta = porta_do_status(&ligado);
        let caminho = format!("/{TOKEN_TESTE}/photo");

        let (status, _, corpo) = post_foto(porta, &caminho, b"isso nao e uma foto de verdade", None);
        assert_eq!(status, 415);
        assert_eq!(
            serde_json::from_slice::<Value>(&corpo).unwrap(),
            json!({ "ok": false, "reason": "type" })
        );

        let mut grande = jpeg_sintetico();
        grande.resize(super::MAX_FOTO_BYTES + 1, 0);
        let (status, _, corpo) = post_foto(porta, &caminho, &grande, None);
        assert_eq!(status, 413);
        assert_eq!(
            serde_json::from_slice::<Value>(&corpo).unwrap(),
            json!({ "ok": false, "reason": "size" })
        );

        let foto = jpeg_sintetico();
        let (status, _, _) = post_foto(porta, &caminho, &foto, Some("repetido-01"));
        assert_eq!(status, 201);
        let (status, _, corpo) = post_foto(porta, &caminho, &foto, Some("repetido-01"));
        assert_eq!(status, 200, "mesmo photo-id é reenvio");
        assert_eq!(
            serde_json::from_slice::<Value>(&corpo).unwrap(),
            json!({ "ok": true, "count": 1 })
        );
        assert_eq!(estado.status()["count"], 1);
    }

    #[test]
    fn bind_que_falha_loga_phone_info_fiel() {
        // Endereço de TEST-NET-3 (RFC 5737) que não existe nesta máquina:
        // `TcpListener::bind` recusa e o log fiel `phone-host.cjs:240` sai.
        let (estado, logs) = estado_de_teste_com_endereco_e_logs(600_000, Some(TOKEN_TESTE), "203.0.113.7");
        let status = estado.start("", Some("pt-BR"), Some("dark"), Some("graphite"));
        assert_eq!(status["state"], "error");
        let capturados = logs.lock().unwrap();
        assert_eq!(capturados.len(), 1, "uma linha para a falha de subida: {:?}", *capturados);
        assert_eq!(capturados[0].0, "phone");
        assert_eq!(capturados[0].1, "info");
        let prefixo = "servidor não subiu em 203.0.113.7: ";
        assert!(
            capturados[0].2.starts_with(prefixo) && capturados[0].2.len() > prefixo.len(),
            "frase fiel com a mensagem do erro: {:?}",
            capturados[0].2
        );
    }

    #[test]
    fn upload_recusa_foto_malformada_loga_phone_info_fiel() {
        let (estado, logs) = estado_de_teste_com_logs(600_000, Some(TOKEN_TESTE));
        let ligado = estado.start("", Some("pt-BR"), Some("dark"), Some("graphite"));
        let porta = porta_do_status(&ligado);
        let caminho = format!("/{TOKEN_TESTE}/photo");
        // Assinatura JPEG (ff d8 ff), mas o segmento APP0 declara 16 bytes e o
        // arquivo termina antes: o cleaner recusa com a mensagem fiel.
        let ruim = vec![0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0, 0, 0, 0, 0, 0];
        let (status, _, corpo) = post_foto(porta, &caminho, &ruim, None);
        assert_eq!(status, 415);
        assert_eq!(
            serde_json::from_slice::<Value>(&corpo).unwrap(),
            json!({ "ok": false, "reason": "type" })
        );
        assert_eq!(
            *logs.lock().unwrap(),
            vec![(
                "phone".to_string(),
                "info".to_string(),
                "foto recusada: JPEG malformado: segmento 0xe0 com 16 bytes passa do fim."
                    .to_string(),
            )]
        );
        let (status, _, _) = post_foto(porta, &caminho, &jpeg_sintetico(), Some("ok-01"));
        assert_eq!(status, 201);
        assert_eq!(logs.lock().unwrap().len(), 1, "foto válida não grava linha de recusa");
    }

    #[test]
    fn sessao_cheia_recusa_a_seguinte() {
        let (estado, _) = estado_de_teste(600_000, Some(TOKEN_TESTE));
        let ligado = estado.start("", Some("pt-BR"), Some("dark"), Some("graphite"));
        let porta = porta_do_status(&ligado);
        let caminho = format!("/{TOKEN_TESTE}/photo");
        let foto = jpeg_sintetico();
        for i in 0..super::MAX_FOTOS {
            let (status, _, _) = post_foto(porta, &caminho, &foto, Some(&format!("foto-num-{i:02}")));
            assert_eq!(status, 201, "foto {i}");
        }
        let (status, _, corpo) = post_foto(porta, &caminho, &foto, Some("foto-num-extra"));
        assert_eq!(status, 413);
        assert_eq!(
            serde_json::from_slice::<Value>(&corpo).unwrap(),
            json!({ "ok": false, "reason": "full" })
        );
        assert_eq!(estado.status()["count"], super::MAX_FOTOS);
    }

    #[test]
    fn rede_que_nao_liga_vira_erro_e_a_que_sumiu_cai_na_atual() {
        let emitir: Arc<dyn Fn(&str, Value) + Send + Sync> = Arc::new(|_, _| {});
        let rede = |name: &str, address: &str| rede::CandidatoPhone { name: name.to_string(), address: address.to_string() };
        let redes = vec![rede("lo", "127.0.0.1"), rede("fora", "203.0.113.9")];
        let estado = Arc::new(PhoneEstado::montar(emitir, 600_000, None, Some(redes)));
        assert_eq!(estado.start("", None, None, None)["state"], "waiting");
        let falhou = estado.start("203.0.113.9", None, None, None);
        assert_eq!((falhou["state"].as_str(), falhou["url"].as_str()), (Some("error"), Some("")));
        let voltou = estado.start("192.168.77.7", None, None, None);
        assert_eq!((voltou["state"].as_str(), voltou["address"].as_str()), (Some("waiting"), Some("127.0.0.1")));
        estado.stop(false);
    }

    #[test]
    fn rede_que_muda_desliga_e_a_que_pisca_nao() {
        let emitir: Arc<dyn Fn(&str, Value) + Send + Sync> = Arc::new(|_, _| {});
        let rede = |address: &str| vec![rede::CandidatoPhone { name: "en0".to_string(), address: address.to_string() }];
        let mut estado = PhoneEstado::montar(emitir, 600_000, None, Some(rede("127.0.0.1")));
        estado.vigia_rede = super::VigiaRede { intervalo: Duration::from_millis(1), tolerancia: Duration::from_millis(900) };
        let estado = Arc::new(estado);
        assert_eq!(estado.start("", None, None, None)["state"], "waiting");
        *estado.candidatos_fixos.lock().unwrap() = Some(rede("192.168.0.9"));
        std::thread::sleep(Duration::from_millis(400));
        *estado.candidatos_fixos.lock().unwrap() = Some(rede("127.0.0.1"));
        std::thread::sleep(Duration::from_millis(1200));
        assert_eq!(estado.status()["state"], "waiting", "o Wi-Fi que cai e volta não desliga");
        *estado.candidatos_fixos.lock().unwrap() = Some(rede("192.168.0.9"));
        std::thread::sleep(Duration::from_millis(2000));
        let caiu = estado.status();
        assert_eq!((caiu["state"].as_str(), caiu["url"].as_str()), (Some("error"), Some("")));
    }

    /// Sobe o servidor de verdade para abrir a página num navegador:
    /// `SUMMA_PHONE_PAGINA=<segundos> cargo test --lib pagina_no_navegador -- --ignored --nocapture`.
    /// Cada foto que chega vai para `foto-N` em `SUMMA_PHONE_FOTOS`.
    #[test]
    #[ignore = "abre a página para ver no navegador"]
    fn pagina_no_navegador() {
        let segundos = std::env::var("SUMMA_PHONE_PAGINA").ok().and_then(|s| s.parse().ok()).unwrap_or(60);
        let pasta = std::env::var("SUMMA_PHONE_FOTOS").ok();
        let (estado, eventos) = estado_de_teste(600_000, None);
        let idioma = std::env::var("SUMMA_PHONE_IDIOMA").unwrap_or("pt-BR".into());
        estado.contar_materia(Some(super::MateriaPedido { name: "Cálculo I".into(), figure: "calc".into(), light: String::new(), dark: String::new(), fill: String::new() }));
        let ligado = estado.start("", Some(&idioma), Some("auto"), Some("graphite"));
        println!("PAGINA {}", ligado["url"].as_str().unwrap());
        println!("CODIGO {}", ligado["code"].as_str().unwrap());
        for _ in 0..segundos {
            std::thread::sleep(Duration::from_secs(1));
            let Some(pasta) = &pasta else { continue };
            for (n, evento) in eventos.lock().unwrap().iter().filter(|e| e.get("photo").is_some()).enumerate() {
                let bytes: Vec<u8> = serde_json::from_value(evento["photo"]["bytes"].clone()).unwrap();
                std::fs::write(format!("{pasta}/foto-{n}"), bytes).unwrap();
            }
        }
        estado.stop(false);
    }

    fn materia(name: &str, figure: &str) -> Option<super::MateriaPedido> {
        Some(super::MateriaPedido { name: name.into(), figure: figure.into(), light: String::new(), dark: String::new(), fill: String::new() })
    }

    #[test]
    fn celular_sabe_so_o_nome_e_a_cor_da_materia() {
        let (estado, _) = estado_de_teste(600_000, Some(TOKEN_TESTE));
        estado.contar_materia(materia("Cálculo </script>\n I", "calc"));
        let porta = porta_do_status(&estado.start("", Some("pt-BR"), Some("auto"), Some("graphite")));
        let html = String::from_utf8(get(porta, &format!("/{TOKEN_TESTE}")).2).unwrap();
        assert!(html.contains("Cálculo \\u003c/script>") && !html.contains("Cálculo </script>"));
        let (status, _, corpo) = get(porta, &format!("/{TOKEN_TESTE}/state/0"));
        let corpo: Value = serde_json::from_slice(&corpo).unwrap();
        assert_eq!(status, 200);
        assert_eq!(corpo, json!({ "v": 1, "subject": { "name": "Cálculo </script> I", "light": "#8f7ddb", "dark": "#a596e6", "fill": "#7764c0" } }));
        assert_eq!(get(porta, "/token-errado/state/0").0, 404);
        /* Cor própria entra só como cor; Livre não conta nada. */
        estado.contar_materia(Some(super::MateriaPedido { name: "Física".into(), figure: "fis".into(), light: "red;x".into(), dark: "#ffffff".into(), fill: "red".into() }));
        let corpo = String::from_utf8(get(porta, &format!("/{TOKEN_TESTE}/state/1")).2).unwrap();
        assert!(corpo.contains("#b88518") && corpo.contains("#9a6800") && !corpo.contains("red"), "{corpo}");
        estado.contar_materia(None);
        let corpo: Value = serde_json::from_slice(&get(porta, &format!("/{TOKEN_TESTE}/state/2")).2).unwrap();
        assert_eq!(corpo, json!({ "v": 3, "subject": null }));
        estado.stop(false);
    }

    #[test]
    fn pedido_de_estado_espera_a_novidade_e_o_parar_o_solta_na_hora() {
        let (estado, _) = estado_de_teste(600_000, Some(TOKEN_TESTE));
        let porta = porta_do_status(&estado.start("", None, None, None));
        let esperar = |versao: u32| std::thread::spawn(move || (get(porta, &format!("/{TOKEN_TESTE}/state/{versao}")), Instant::now()));
        let pedido = esperar(0);
        std::thread::sleep(Duration::from_millis(400));
        assert!(!pedido.is_finished(), "sem novidade, espera");
        estado.contar_materia(materia("Física", "fis"));
        assert!(String::from_utf8(pedido.join().unwrap().0 .2).unwrap().contains("Física"));
        let pedido = esperar(1);
        std::thread::sleep(Duration::from_millis(300));
        let parou = Instant::now();
        estado.stop(false);
        let ((status, _, corpo), fim) = pedido.join().unwrap();
        assert_eq!((status, serde_json::from_slice::<Value>(&corpo).unwrap()), (404, json!({ "ok": false })));
        assert!(fim.duration_since(parou) < Duration::from_secs(1));
    }

    #[test]
    fn pagina_aberta_no_bolso_nao_conta_como_uso() {
        let (estado, _) = estado_de_teste(700, Some(TOKEN_TESTE));
        let porta = porta_do_status(&estado.start("", None, None, None));
        for _ in 0..7 {
            std::thread::sleep(Duration::from_millis(200));
            if let Ok(mut tcp) = TcpStream::connect(("127.0.0.1", porta)) {
                let _ = tcp.write_all(format!("GET /{TOKEN_TESTE}/state/9 HTTP/1.1\r\n\r\n").as_bytes());
            }
        }
        assert_eq!(estado.status()["state"], "expired");
    }

    #[test]
    fn duplo_start_troca_o_token_e_stop_desliga() {
        let (estado, _) = estado_de_teste(600_000, None);
        let primeiro = estado.start("", Some("pt-BR"), Some("dark"), Some("graphite"));
        let porta1 = porta_do_status(&primeiro);
        let token1 = primeiro["url"].as_str().unwrap().rsplit('/').next().unwrap().to_string();
        let (status, _, _) = get(porta1, &format!("/{token1}"));
        assert_eq!(status, 200);

        let segundo = estado.start("", Some("pt-BR"), Some("dark"), Some("graphite"));
        assert_eq!(segundo["state"], "waiting");
        let porta2 = porta_do_status(&segundo);
        let token2 = segundo["url"].as_str().unwrap().rsplit('/').next().unwrap().to_string();
        assert_ne!(token1, token2, "cada start gera token novo");
        let (status, _, _) = get(porta2, &format!("/{token1}"));
        assert_eq!(status, 404, "token velho não abre mais");

        let parado = estado.stop(false);
        assert_eq!(parado["state"], "stopped");
        assert_eq!(parado["url"], "");
        assert_eq!(parado["qr"], Value::Null);
        // Stop de novo: idempotente, sem erro e sem mudar o estado.
        let de_novo = estado.stop(false);
        assert_eq!(de_novo["state"], "stopped");
        assert_eq!(estado.status()["state"], "stopped");
        // A porta fecha quando a thread aceitadora percebe o stop (ciclo de
        // ~20 ms); sob carga o sleep fixo de 150 ms podia não bastar. Espera
        // com polling até um teto, continuando a exigir que a porta feche.
        let inicio = Instant::now();
        let teto = Duration::from_secs(2);
        let mut fechou = false;
        loop {
            match TcpStream::connect(("127.0.0.1", porta2)) {
                Err(_) => {
                    fechou = true;
                    break;
                }
                Ok(_) => {}
            }
            if inicio.elapsed() >= teto {
                break;
            }
            std::thread::sleep(Duration::from_millis(20));
        }
        assert!(
            fechou,
            "depois do stop a porta não aceita mais: após {:?} (teto {:?}) o connect ainda devolveu Ok (conexão aceita)",
            inicio.elapsed(),
            teto
        );
    }

    #[test]
    fn stop_sem_estar_ligado_mantem_off_sem_evento() {
        let (estado, eventos) = estado_de_teste(600_000, Some(TOKEN_TESTE));
        let status = estado.stop(false);
        assert_eq!(status["state"], "off");
        assert_eq!(status["url"], "");
        assert!(eventos.lock().unwrap().is_empty(), "stop desligado não emite");
    }

    #[test]
    fn ociosidade_desliga_como_expirado() {
        let (estado, _) = estado_de_teste(300, Some(TOKEN_TESTE));
        let ligado = estado.start("", Some("pt-BR"), Some("dark"), Some("graphite"));
        assert_eq!(ligado["state"], "waiting");
        std::thread::sleep(Duration::from_millis(900));
        assert_eq!(estado.status()["state"], "expired");
        assert_eq!(estado.status()["url"], "");
    }

    #[cfg(any(feature = "prova-phone", debug_assertions))]
    #[test]
    fn prova_phone_forca_o_endereco_com_o_host_da_env() {
        let _trava = crate::prova_envs::TRAVA_ENV_TESTES
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        std::env::set_var("SUMMA_NATIVO_PHONE_HOST", " 192.0.2.55 ");
        let candidatos = estado_sem_candidatos_fixos().candidatos_da_rede();
        std::env::remove_var("SUMMA_NATIVO_PHONE_HOST");
        assert_eq!(
            candidatos,
            vec![rede::CandidatoPhone {
                name: "test".to_string(),
                address: "192.0.2.55".to_string(),
            }],
            "com prova-phone/debug a env força o único candidato sintético"
        );
    }

    #[cfg(not(any(feature = "prova-phone", debug_assertions)))]
    #[test]
    fn release_normal_ignora_o_host_da_env_da_prova_phone() {
        let _trava = crate::prova_envs::TRAVA_ENV_TESTES
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        std::env::set_var("SUMMA_NATIVO_PHONE_HOST", "192.0.2.55");
        let candidatos = estado_sem_candidatos_fixos().candidatos_da_rede();
        std::env::remove_var("SUMMA_NATIVO_PHONE_HOST");
        assert_eq!(
            candidatos,
            rede::candidatos_lan(),
            "release sem prova-phone ignora a env e usa os candidatos reais"
        );
        assert!(
            !candidatos
                .iter()
                .any(|c| c.name == "test" || c.address == "192.0.2.55"),
            "a env de prova não vira candidato sintético: {:?}",
            candidatos
        );
    }
}

