//! Transporte local do OpenCode: HTTP Basic e eventos SSE por loopback.

use std::collections::{HashMap, HashSet};
use std::io::{ErrorKind, Read, Write};
use std::net::{TcpStream, ToSocketAddrs};
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

use crate::opencode_processo::{self, FilhoServe};

/// Evento Tauri com cada quadro SSE já decodificado (`{type, data}`).
pub const EVENTO_SSE: &str = "casca-tutor-sse";
/// Evento Tauri único quando o fluxo SSE termina de vez (fechamento pedido).
pub const EVENTO_SSE_FIM: &str = "casca-tutor-sse-fim";
/// Evento Tauri quando UMA conexão SSE cai e o laço vai reconectar (B.8).
pub const EVENTO_SSE_QUEDA: &str = "casca-tutor-sse-queda";

pub fn tutor_fake_ligado() -> bool {
    crate::prova_envs::tutor_fake()
}

fn caminho_fake() -> String {
    crate::prova_envs::fake_opencode()
        .filter(|v| !v.trim().is_empty())
        .unwrap_or_else(|| {
            format!("{}/../testes-fakes/fake-opencode.mjs", env!("CARGO_MANIFEST_DIR"))
        })
}

pub fn binario_detectado(dir: &str) -> String {
    if tutor_fake_ligado() {
        caminho_fake()
    } else {
        opencode_processo::detectar(Path::new(dir))
            .map(|caminho| caminho.to_string_lossy().into_owned())
            .unwrap_or_default()
    }
}

struct ServidorTutor {
    filho: FilhoServe,
    base: String,
    senha: String,
    oauth: TentativasOAuth,
    /// A busca na web com que este servidor subiu: o config é dele, não da conversa.
    busca_web: bool,
}

/// Sessões com turno ou compactação em curso, de qualquer janela: todo envio e
/// todo quadro do servidor passam por aqui.
#[derive(Default)]
struct SessoesEmTurno(Mutex<HashSet<String>>);

impl SessoesEmTurno {
    fn travar(&self) -> std::sync::MutexGuard<'_, HashSet<String>> {
        self.0.lock().unwrap_or_else(|erro| erro.into_inner())
    }

    /// Marca o envio; devolve a sessão se foi ele que abriu o turno.
    fn enviar(&self, metodo: &str, rota: &str) -> Option<String> {
        let caminho = rota.split('?').next().unwrap_or_default();
        let (sessao, acao) = caminho.strip_prefix("/api/session/")?.split_once('/')?;
        (metodo == "POST" && matches!(acao, "prompt" | "compact") && self.travar().insert(sessao.to_string()))
            .then(|| sessao.to_string())
    }

    fn receber(&self, quadro: &serde_json::Value) {
        let Some(sessao) = quadro["data"]["sessionID"].as_str() else { return };
        match quadro["type"].as_str().unwrap_or_default() {
            "session.step.started" => { self.travar().insert(sessao.to_string()); }
            "session.execution.succeeded" | "session.execution.failed" | "session.execution.interrupted"
            | "session.compaction.ended" | "session.compaction.failed" | "session.error" => self.encerrar(sessao),
            _ => {}
        }
    }

    fn encerrar(&self, sessao: &str) {
        self.travar().remove(sessao);
    }
}

/// O servidor no ar ainda serve? A troca da busca na web espera os turnos
/// acabarem; quem pedir depois do último sobe o servidor novo.
fn reaproveitar_servidor(vivo: bool, busca_no_ar: bool, busca_pedida: bool, em_turno: bool) -> bool {
    vivo && (busca_no_ar == busca_pedida || em_turno)
}

const PRAZO_OAUTH: Duration = Duration::from_secs(15 * 60);

#[derive(Default)]
struct TentativasOAuth(HashMap<String, (Instant, reqwest::Url)>);

impl TentativasOAuth {
    fn purgar_expiradas(&mut self) {
        let agora = Instant::now();
        self.0.retain(|_, (prazo, _)| *prazo > agora);
    }

    fn registrar(&mut self, payload: &serde_json::Value) {
        let dados = payload.get("data").filter(|d| d.is_object()).unwrap_or(payload);
        let Some(id) = dados.get("attemptID").and_then(|v| v.as_str()).map(normalizar_id_tentativa) else { return };
        if id.is_empty() {
            return;
        }
        self.purgar_expiradas();
        self.0.remove(&id);
        if let Some(url) = dados.get("url").and_then(|v| v.as_str()).and_then(url_oauth) {
            self.0.insert(id, (Instant::now() + PRAZO_OAUTH, url));
        }
    }

    fn url(&self, id: &str) -> Option<&reqwest::Url> {
        self.0.get(id).filter(|(prazo, _)| *prazo > Instant::now()).map(|(_, url)| url)
    }

    fn url_para_abrir(&mut self, id: &str) -> Option<reqwest::Url> {
        self.purgar_expiradas();
        if id_oauth_valido(id, 120, |b| b.is_ascii_alphanumeric(), b"_-") {
            return self.url(id).cloned();
        }
        // A 1.5.3 abre no início, mas exige o formato estrito para reabrir.
        self.0.remove(id).filter(|(prazo, _)| *prazo > Instant::now()).map(|(_, url)| url)
    }

    fn remover(&mut self, id: &str) {
        self.purgar_expiradas();
        self.0.remove(id);
    }

    fn tem_ativa(&self) -> bool {
        let agora = Instant::now();
        self.0.values().any(|(prazo, _)| *prazo > agora)
    }
}

fn normalizar_id_tentativa(id: &str) -> String {
    crate::texto_js::trecho_utf16(&crate::texto_js::normalizar_espacos_js(id), 120)
}

fn id_oauth_valido(id: &str, limite: usize, alfanumerico: impl Fn(u8) -> bool, extras: &[u8]) -> bool {
    !id.is_empty() && id.len() <= limite && id.bytes().all(|b| alfanumerico(b) || extras.contains(&b))
}

fn url_oauth(valor: &str) -> Option<reqwest::Url> {
    let valor = valor.trim();
    if valor.encode_utf16().count() > 2000 {
        return None;
    }
    let url = reqwest::Url::parse(valor).ok()?;
    matches!(url.scheme(), "http" | "https").then_some(url)
}

struct SseTutor {
    parar: Arc<AtomicBool>,
    thread: Option<std::thread::JoinHandle<()>>,
}

impl Drop for SseTutor {
    fn drop(&mut self) {
        self.parar.store(true, Ordering::SeqCst);
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

#[derive(Default)]
struct InternoTutor {
    servidor: Option<ServidorTutor>,
    sse: Option<SseTutor>,
}

fn agora_monotonico_ms() -> u64 {
    static ORIGEM: std::sync::OnceLock<Instant> = std::sync::OnceLock::new();
    let inicio = ORIGEM.get_or_init(Instant::now);
    inicio.elapsed().as_millis().min(u64::MAX as u128) as u64
}

pub struct EstadoTutor(Mutex<InternoTutor>, SessoesEmTurno, AtomicU64);

impl EstadoTutor {
    pub fn novo() -> Self {
        Self(
            Mutex::new(InternoTutor::default()),
            SessoesEmTurno::default(),
            AtomicU64::new(agora_monotonico_ms()),
        )
    }

    pub(crate) fn registrar_atividade(&self) {
        self.2.store(agora_monotonico_ms(), Ordering::SeqCst);
    }

    pub(crate) fn ocioso_ms(&self) -> u64 {
        agora_monotonico_ms().saturating_sub(self.2.load(Ordering::SeqCst))
    }

    fn travar(&self) -> Result<std::sync::MutexGuard<'_, InternoTutor>, String> {
        self.0.lock().map_err(|_| "Estado do servidor OpenCode indisponível.".to_string())
    }

    fn base_e_senha(&self) -> Result<(String, String), String> {
        self.travar()?.servidor.as_ref()
            .map(|servidor| (servidor.base.clone(), servidor.senha.clone()))
            .ok_or_else(|| "O servidor OpenCode não foi iniciado.".to_string())
    }

    fn subir(&self) -> Result<String, String> {
        let dir = crate::dir_casca();
        let mut interno = self.travar()?;
        self.registrar_atividade();
        /* Lida com a trava na mão: dois pedidos juntos não trocam duas vezes. */
        let busca_web = crate::opencode_config::busca_na_web(Path::new(&dir));
        if let Some(servidor) = &mut interno.servidor {
            let em_turno = !self.1.travar().is_empty();
            if reaproveitar_servidor(servidor.filho.vivo(), servidor.busca_web, busca_web, em_turno) {
                return Ok(servidor.base.clone());
            }
        }
        interno.sse = None;
        interno.servidor = None;
        self.1.travar().clear();
        let fake = tutor_fake_ligado().then(caminho_fake);
        let (filho, base, senha) = opencode_processo::iniciar(Path::new(&dir), fake.as_deref())?;
        interno.servidor = Some(ServidorTutor { filho, base: base.clone(), senha, oauth: TentativasOAuth::default(), busca_web });
        self.registrar_atividade();
        Ok(base)
    }

    pub fn parar(&self) -> Result<(), String> {
        let mut interno = self.travar()?;
        interno.sse = None;
        interno.servidor = None;
        self.1.travar().clear();
        Ok(())
    }

    /// Para o servidor apenas se ele estiver vivo e realmente ocioso sob a
    /// trava única do host (sem turno/compactação em qualquer janela, sem
    /// tentativa OAuth ativa e sem atividade recente abaixo de `ocioso_min_ms`).
    pub fn parar_se_ocioso(&self, ocioso_min_ms: u64) -> Result<bool, String> {
        let mut interno = self.travar()?;
        let Some(ref servidor) = interno.servidor else {
            return Ok(false);
        };
        if !self.1.travar().is_empty() {
            return Ok(false);
        }
        if servidor.oauth.tem_ativa() {
            return Ok(false);
        }
        if self.ocioso_ms() < ocioso_min_ms {
            return Ok(false);
        }
        interno.sse = None;
        interno.servidor = None;
        self.1.travar().clear();
        Ok(true)
    }
}

#[tauri::command]
pub async fn casca_tutor_subir(app: AppHandle) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || app.state::<EstadoTutor>().subir())
        .await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn casca_tutor_parar(app: AppHandle, ocioso_min_ms: Option<u64>) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let estado = app.state::<EstadoTutor>();
        match ocioso_min_ms {
            Some(min_ms) => estado.parar_se_ocioso(min_ms),
            None => estado.parar().map(|()| true),
        }
    })
        .await.map_err(|e| e.to_string())?
}

/// Base loopback `http://127.0.0.1:<porta>` (ou `localhost`) → `(host, porta)`.
/// Qualquer outra base é recusada dizendo o que veio e o que se esperava:
/// o transporte do B.3 nunca fala fora do loopback.
fn analisar_base_loopback(base: &str) -> Result<(String, u16), String> {
    let formato = "base http://127.0.0.1:<porta> (loopback)";
    let resto = base.strip_prefix("http://").ok_or_else(|| format!("casca_tutor: recebido {base:?}; esperado {formato}."))?;
    let (host, porta) = resto.rsplit_once(':').ok_or_else(|| format!("casca_tutor: recebido {base:?}; esperado {formato} com porta."))?;
    if host != "127.0.0.1" && host != "localhost" {
        return Err(format!("casca_tutor: recebido {base:?}; esperado {formato}."));
    }
    let porta: u16 = porta.parse().map_err(|_| format!("casca_tutor: recebido {base:?}; esperado {formato} com porta numérica."))?;
    Ok((host.to_string(), porta))
}

fn autorizacao_basica(senha: &str) -> String {
    format!("Basic {}", crate::base64_codificar(format!("opencode:{senha}").as_bytes()))
}

/// Decodifica o prefixo completo dos chunks `chunked` de `(buffer)`: devolve
/// os bytes decodificados e quantos bytes da entrada foram consumidos. Chunk
/// incompleto no fim fica para a próxima leitura (devolve o que completou).
fn decodificar_prefixo_chunked(buffer: &[u8]) -> Result<(Vec<u8>, usize), String> {
    let mut saida = Vec::new();
    let mut at = 0usize;
    loop {
        let fim_linha = match buffer[at..].iter().position(|b| *b == b'\n') {
            Some(p) => at + p + 1,
            None => break,
        };
        let linha = String::from_utf8_lossy(&buffer[at..fim_linha]);
        let tamanho_txt = linha.trim().split(';').next().unwrap_or("").trim();
        let tamanho = usize::from_str_radix(tamanho_txt, 16).map_err(|_| {
            format!(
                "casca_tutor: recebido tamanho de chunk {tamanho_txt:?}; esperado inteiro hexadecimal."
            )
        })?;
        if tamanho == 0 {
            at = fim_linha;
            break;
        }
        let inicio_dados = fim_linha;
        let Some(fim_dados) = inicio_dados.checked_add(tamanho) else { break };
        let fim_chunk = match buffer.get(fim_dados..) {
            Some(b) if b.starts_with(b"\r\n") => fim_dados + 2,
            Some(b) if b.starts_with(b"\n") => fim_dados + 1,
            _ => break,
        };
        saida.extend_from_slice(&buffer[inicio_dados..fim_dados]);
        at = fim_chunk;
    }
    Ok((saida, at))
}

/// Um bloco SSE → `{type, data}`; heartbeat, lixo ou bloco sem tipo viram
/// `None` (o mesmo corte de `parseSseBlock` do host real).
fn parsear_bloque_sse(bloco: &str) -> Option<serde_json::Value> {
    let bruto = bloco
        .lines()
        .filter(|l| l.starts_with("data:"))
        .map(|l| l[5..].trim())
        .collect::<Vec<_>>()
        .join("\n");
    if bruto.is_empty() {
        return None;
    }
    let parsed: serde_json::Value = serde_json::from_str(&bruto).ok()?;
    let objeto = parsed.as_object()?;
    let tipo = objeto.get("type")?.as_str()?;
    if tipo.is_empty() {
        return None;
    }
    let dados = objeto
        .get("data")
        .filter(|d| d.is_object())
        .cloned()
        .unwrap_or_else(|| serde_json::json!({}));
    Some(serde_json::json!({"type": tipo, "data": dados}))
}

#[derive(Debug)]
struct RespostaHttp {
    status: u16,
    texto: String,
}

/// Rejeição estruturada do `casca_tutor_http` para o shim: os campos que o
/// `unreachable` fiel classifica (`opencode-http.cjs:60-69`) sem casar texto.
#[derive(Debug, Clone, serde::Serialize)]
pub struct ErroTutorHttp {
    pub code: String,
    pub timeout: bool,
    pub status: Option<u16>,
    pub message: String,
}

fn codigo_de_transporte(kind: std::io::ErrorKind) -> &'static str {
    use std::io::ErrorKind;
    match kind {
        ErrorKind::ConnectionRefused => "ECONNREFUSED",
        ErrorKind::ConnectionReset => "ECONNRESET",
        ErrorKind::ConnectionAborted => "ECONNABORTED",
        ErrorKind::BrokenPipe => "EPIPE",
        _ => "",
    }
}

impl ErroTutorHttp {
    fn recusa(message: impl Into<String>) -> Self {
        Self { code: String::new(), timeout: false, status: None, message: message.into() }
    }

    fn transporte(metodo: &str, rota: &str, esperado: &str, erro: &std::io::Error) -> Self {
        let tempo_esgotado = matches!(erro.kind(), std::io::ErrorKind::TimedOut | std::io::ErrorKind::WouldBlock);
        Self {
            code: if tempo_esgotado { "timeout".to_string() } else { codigo_de_transporte(erro.kind()).to_string() },
            timeout: tempo_esgotado,
            status: None,
            message: format!("casca_tutor_http: recebido {metodo} {rota} ({erro}); esperado {esperado}."),
        }
    }
}

fn erro_prazo_total(metodo: &str, rota: &str, esperado: &str) -> ErroTutorHttp {
    ErroTutorHttp::transporte(
        metodo,
        rota,
        esperado,
        &std::io::Error::new(ErrorKind::TimedOut, "prazo total esgotado"),
    )
}

/// Um pedido HTTP loopback (o `request` do `opencode-http.cjs`, mínimo):
/// Basic auth, `Connection: close`, corpo lido até o fim e chunked
/// decodificado. O `prazo_total` cobre conexão, escrita e leitura inteiras
/// (como `AbortSignal.timeout`), não cada leitura isolada: o tempo restante
/// vira o timeout do próximo `connect`/`write`/`read`. Falha de rede vira
/// erro estruturado com o que veio e o que se esperava; estouro do prazo tem
/// `code: "timeout"` e `timeout: true`.
fn pedido_http_com_prazo(
    base: &str,
    senha: &str,
    metodo: &str,
    rota: &str,
    corpo: Option<&str>,
    prazo_total: Duration,
) -> Result<RespostaHttp, ErroTutorHttp> {
    let (host, porta) = analisar_base_loopback(base).map_err(ErroTutorHttp::recusa)?;
    if !rota.starts_with('/') || rota.contains("://") || rota.bytes().any(|b| b.is_ascii_control() || b == b' ') {
        return Err(ErroTutorHttp::recusa(format!("casca_tutor_http: recebido rota {rota:?}; esperado caminho começando com `/` (ex.: `/api/model`), sem esquema.")));
    }
    let endereco = (host.as_str(), porta).to_socket_addrs()
        .map_err(|e| ErroTutorHttp::recusa(format!("casca_tutor_http: recebido {base:?} ({e}); esperado host loopback resolvível.")))?
        .next()
        .ok_or_else(|| ErroTutorHttp::recusa(format!("casca_tutor_http: recebido {base:?}; esperado host loopback resolvível.")))?;
    let inicio = Instant::now();
    let prazo = inicio.checked_add(prazo_total)
        .unwrap_or_else(|| inicio + Duration::from_secs(365 * 24 * 60 * 60));
    let restante = || -> Option<Duration> {
        let tempo = prazo.saturating_duration_since(Instant::now());
        if tempo.is_zero() { None } else { Some(tempo) }
    };
    let esperado_conexao = format!("o OpenCode respondendo em {base}");
    let mut fluxo = {
        let tempo = restante().ok_or_else(|| erro_prazo_total(metodo, rota, &esperado_conexao))?;
        TcpStream::connect_timeout(&endereco, tempo)
            .map_err(|e| ErroTutorHttp::transporte(metodo, rota, &esperado_conexao, &e))?
    };
    let mut pedido = format!(
        "{metodo} {rota} HTTP/1.1\r\nHost: {host}:{porta}\r\nAuthorization: {}\r\nAccept: application/json\r\nConnection: close\r\n",
        autorizacao_basica(senha)
    );
    if let Some(corpo) = corpo {
        pedido.push_str(&format!(
            "Content-Type: application/json\r\nContent-Length: {}\r\n",
            corpo.len()
        ));
    }
    pedido.push_str("\r\n");
    if let Some(corpo) = corpo {
        pedido.push_str(corpo);
    }
    let bytes = pedido.as_bytes();
    let mut escritos = 0usize;
    while escritos < bytes.len() {
        let tempo = restante().ok_or_else(|| erro_prazo_total(metodo, rota, "escrita no loopback aceita"))?;
        fluxo.set_write_timeout(Some(tempo)).ok();
        match fluxo.write(&bytes[escritos..]) {
            Ok(0) => {
                return Err(ErroTutorHttp::transporte(
                    metodo,
                    rota,
                    "escrita no loopback aceita",
                    &std::io::Error::new(ErrorKind::WriteZero, "escrita retornou 0 bytes"),
                ));
            }
            Ok(n) => escritos += n,
            Err(e) if e.kind() == ErrorKind::Interrupted => continue,
            Err(e) => return Err(ErroTutorHttp::transporte(metodo, rota, "escrita no loopback aceita", &e)),
        }
    }
    let mut cru = Vec::new();
    let mut buf = [0u8; 8192];
    loop {
        let tempo = restante().ok_or_else(|| erro_prazo_total(metodo, rota, "resposta completa do OpenCode"))?;
        fluxo.set_read_timeout(Some(tempo)).ok();
        match fluxo.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => cru.extend_from_slice(&buf[..n]),
            Err(e) if e.kind() == ErrorKind::Interrupted => continue,
            Err(e) => return Err(ErroTutorHttp::transporte(metodo, rota, "resposta completa do OpenCode", &e)),
        }
    }
    let (cabeca, corpo) = separar_cabeca(&cru)
        .ok_or_else(|| ErroTutorHttp::recusa("casca_tutor_http: resposta sem cabeçalho HTTP."))?;
    let status = status_http(&cabeca)
        .ok_or_else(|| ErroTutorHttp::recusa("casca_tutor_http: resposta sem status HTTP."))?;
    let corpo_final = if cabeca.to_lowercase().contains("transfer-encoding: chunked") {
        let (decodificado, _) = decodificar_prefixo_chunked(corpo).map_err(ErroTutorHttp::recusa)?;
        String::from_utf8_lossy(&decodificado).into_owned()
    } else {
        String::from_utf8_lossy(corpo).into_owned()
    };
    Ok(RespostaHttp { status, texto: corpo_final })
}

/// Resposta do comando `casca_tutor_http` para o shim: status + payload JSON
/// (ou `null` quando o corpo não é JSON, como o cliente do host real).
/// Lista pública dos modelos do OpenCode Zen (`opencode-host.cjs:95-110` fiel:
/// `MODELS_PATH` em `DEFAULT_BASE`, timeout 4 s, sem chave). Os ids viram o
/// aviso "pode ter saído do plano gratuito" no seletor; sem lista conferida
/// (`None`), o aviso não existe — como na fiel.
const ZEN_MODELS_URL: &str = "https://opencode.ai/inference/v1/models";

/// Corpo `{data:[{id}]}` → ids não vazios; vazio ou fora do formato vira `None`.
pub fn ids_zen_do_corpo(corpo: &str) -> Option<Vec<String>> {
    let corpo: serde_json::Value = serde_json::from_str(corpo).ok()?;
    let itens = corpo.get("data")?.as_array()?;
    let ids: Vec<String> = itens.iter().filter_map(|item| match item.get("id")? {
        serde_json::Value::String(texto) if !texto.is_empty() => Some(texto.clone()),
        serde_json::Value::Number(numero) => Some(numero.to_string()),
        _ => None,
    }).collect();
    (!ids.is_empty()).then_some(ids)
}

/// Execução isolada de teste/prova (`scripts/isolamento-captura.mjs` e o
/// workflow do CI põem `SUMMA_NATIVO_SEM_REDE=1`): a conferência ao vivo não
/// sai para a rede (decisão do Duet 16/12 11:24). Só o valor exato `"1"` vale;
/// sem a variável o app segue o `refreshLive` fiel (`main.cjs:371`).
fn zen_ao_vivo_sem_rede(valor: Option<&str>) -> bool {
    valor == Some("1")
}

/// Resposta gravada da lista do Zen para o par isolado (só com a feature
/// `prova-zen`): em prova/sem rede (`SUMMA_NATIVO_ZEN_PROVA` aponta o arquivo
/// com o corpo `{data:[{id}]}`), o mesmo corpo servido à fiel; sem caminho ou
/// ilegível vira `None`. Sem a feature esta leitura nem é compilada.
#[cfg(feature = "prova-zen")]
pub fn zen_ao_vivo_do_arquivo_prova(caminho: Option<&str>) -> Option<Vec<String>> {
    let caminho = caminho?.trim();
    if caminho.is_empty() { return None; }
    let corpo = std::fs::read_to_string(caminho).ok()?;
    ids_zen_do_corpo(&corpo)
}

/// No ramo sem rede, com `prova-zen` lê a resposta gravada da prova; sem a
/// feature devolve `None` como na fase-1 e não lê arquivo nem variável.
#[cfg(feature = "prova-zen")]
fn zen_ao_vivo_sem_rede_da_prova() -> Option<Vec<String>> {
    zen_ao_vivo_do_arquivo_prova(crate::prova_envs::zen_prova().as_deref())
}

#[cfg(not(feature = "prova-zen"))]
fn zen_ao_vivo_sem_rede_da_prova() -> Option<Vec<String>> {
    None
}

/// O `refreshLive` fiel: confere a lista ao vivo uma vez por boot; falha de
/// rede, status ≠ 200 ou corpo sem ids vira `None` (o seletor segue sem aviso).
#[tauri::command]
pub async fn casca_zen_ao_vivo() -> Option<Vec<String>> {
    if crate::prova_envs::sem_rede_zen() {
        return zen_ao_vivo_sem_rede_da_prova();
    }
    crate::garantir_provedor_rustls();
    let cliente = reqwest::Client::builder()
        .timeout(std::time::Duration::from_millis(4000))
        .user_agent("summa")
        .build().ok()?;
    let resposta = cliente
        .get(ZEN_MODELS_URL)
        .header(reqwest::header::ACCEPT, "application/json")
        .send().await.ok()?;
    if resposta.status().as_u16() != 200 { return None; }
    let corpo = resposta.text().await.ok()?;
    ids_zen_do_corpo(&corpo)
}

#[derive(Debug, serde::Serialize)]
pub struct RespostaTutorHttp {
    pub status: u16,
    pub payload: Option<serde_json::Value>,
}

fn resposta_tutor_http(resposta: RespostaHttp) -> RespostaTutorHttp {
    let payload = if resposta.texto.trim().is_empty() {
        None
    } else {
        serde_json::from_str(&resposta.texto).ok()
    };
    RespostaTutorHttp { status: resposta.status, payload }
}

/// Pedido autenticado usado por comandos host de alto nível (sem passar pela
/// allowlist do transporte renderer — o chamador host é responsável pela rota).
pub(crate) fn pedido_http_autenticado(
    app: &AppHandle,
    metodo: &str,
    rota: &str,
    corpo: Option<&str>,
    prazo: Duration,
) -> Result<RespostaTutorHttp, ErroTutorHttp> {
    let estado = app.state::<EstadoTutor>();
    estado.registrar_atividade();
    let (base, senha) = estado.base_e_senha().map_err(ErroTutorHttp::recusa)?;
    pedido_http_com_prazo(&base, &senha, metodo, rota, corpo, prazo).map(resposta_tutor_http)
}

#[tauri::command]
pub async fn casca_tutor_oauth_iniciar(
    app: AppHandle,
    integration_id: String,
    method_id: String,
) -> Result<RespostaTutorHttp, ErroTutorHttp> {
    let id_integracao = |b: u8| b.is_ascii_lowercase() || b.is_ascii_digit();
    if !id_oauth_valido(&integration_id, 80, id_integracao, b"-")
        || !integration_id.bytes().next().is_some_and(id_integracao)
        || !id_oauth_valido(&method_id, 120, |b| b.is_ascii_alphanumeric(), b"._-")
        || !method_id.as_bytes()[0].is_ascii_alphanumeric()
    {
        return Err(ErroTutorHttp::recusa("Identificadores de integração ou método OAuth inválidos.".to_string()));
    }
    tauri::async_runtime::spawn_blocking(move || {
        let estado = app.state::<EstadoTutor>();
        estado.registrar_atividade();
        let (base, senha) = estado.base_e_senha().map_err(ErroTutorHttp::recusa)?;
        let rota = format!("/api/integration/{integration_id}/connect/oauth");
        let corpo = serde_json::json!({"methodID": method_id}).to_string();
        let resposta = pedido_http_com_prazo(&base, &senha, "POST", &rota, Some(&corpo), crate::tutor_acl::PRAZO_PADRAO_HTTP)?;
        let payload = serde_json::from_str(&resposta.texto).ok();
        if let Some(dados) = payload.as_ref().filter(|_| (200..300).contains(&resposta.status)) {
            let mut interno = estado.travar().map_err(ErroTutorHttp::recusa)?;
            if let Some(servidor) = interno.servidor.as_mut().filter(|s| s.base == base && s.senha == senha) {
                servidor.oauth.registrar(dados);
            }
        }
        Ok(RespostaTutorHttp { status: resposta.status, payload })
    }).await.map_err(|e| ErroTutorHttp::recusa(e.to_string()))?
}

#[tauri::command]
pub fn casca_tutor_oauth_abrir(app: AppHandle, attempt_id: String) -> Result<(), String> {
    let url = app.state::<EstadoTutor>().travar()?.servidor.as_mut()
        .and_then(|servidor| servidor.oauth.url_para_abrir(&attempt_id))
        .ok_or_else(|| "Nenhuma URL OAuth ativa para esta tentativa.".to_string())?;
    crate::abrir_so::abrir_url(url.as_str())
}

/* A 1.5.3 apaga `attempts` em complete/cancel/remove; sem esta fronteira o
   convite direto de `casca_tutor_oauth_abrir` continuava reabrindo a URL por
   até 15 min depois do encerramento no renderer. */
#[tauri::command]
pub fn casca_tutor_oauth_remover(app: AppHandle, attempt_id: String) -> Result<(), String> {
    let id = normalizar_id_tentativa(&attempt_id);
    let estado = app.state::<EstadoTutor>();
    let mut interno = estado.travar()?;
    if let Some(servidor) = interno.servidor.as_mut() {
        servidor.oauth.remover(&id);
    }
    Ok(())
}

#[tauri::command]
pub async fn casca_tutor_http(
    app: AppHandle,
    metodo: String,
    rota: String,
    corpo: Option<String>,
    timeout_ms: Option<u64>,
) -> Result<RespostaTutorHttp, ErroTutorHttp> {
    if !["GET", "POST", "PUT", "DELETE"].contains(&metodo.as_str()) {
        return Err(ErroTutorHttp::recusa(format!("casca_tutor_http: recebido método {metodo:?}; esperado um de GET, POST, PUT ou DELETE da allowlist.")));
    }
    let prazo = crate::tutor_acl::prazo_limitado(timeout_ms);
    tauri::async_runtime::spawn_blocking(move || {
        let runtime = crate::tutor_acl::runtime_da_casca();
        crate::tutor_acl::validar_pedido(&metodo, &rota, corpo.as_deref(), &runtime)
            .map_err(ErroTutorHttp::recusa)?;
        let estado = app.state::<EstadoTutor>();
        let aberta = estado.1.enviar(&metodo, &rota);
        let resposta = pedido_http_autenticado(&app, &metodo, &rota, corpo.as_deref(), prazo);
        /* Recusado: não há turno. Falha de transporte fica incerta e segue contando. */
        if let (Some(sessao), Ok(recusa)) = (aberta, &resposta) {
            if recusa.status >= 400 {
                estado.1.encerrar(&sessao);
            }
        }
        resposta
    }).await.map_err(|e| ErroTutorHttp::recusa(e.to_string()))?
}

/// Abre o fluxo SSE (`GET /api/event`) numa thread e emite cada quadro como
/// evento Tauri. Na B.8 o fluxo RECONECTA sozinho quando cai no meio do
/// turno (o `ensureEvents` do leitor real): avisa a queda pelo evento de
/// queda, espera com recuo crescente e reabre; o evento de fim só sai no
/// fechamento pedido.
#[tauri::command]
pub async fn casca_tutor_sse_abrir(app: AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let estado = app.state::<EstadoTutor>();
        let mut interno = estado.travar()?;
        if interno.sse.is_some() {
            return Ok(());
        }
        let servidor = interno.servidor.as_ref().ok_or("O servidor OpenCode não foi iniciado.")?;
        let (base, senha) = (servidor.base.clone(), servidor.senha.clone());
        let parar = Arc::new(AtomicBool::new(false));
        let sinal = parar.clone();
        let emissor = app.clone();
        let thread = std::thread::spawn(move || rodar_sse(emissor, base, senha, sinal));
        interno.sse = Some(SseTutor { parar, thread: Some(thread) });
        Ok(())
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn casca_tutor_sse_fechar(app: AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        app.state::<EstadoTutor>().travar()?.sse = None;
        Ok(())
    }).await.map_err(|e| e.to_string())?
}

fn separar_cabeca(resposta: &[u8]) -> Option<(String, &[u8])> {
    let (pos, separador) = [b"\r\n\r\n".as_slice(), b"\n\n"].into_iter()
        .find_map(|sep| resposta.windows(sep.len()).position(|p| p == sep).map(|pos| (pos, sep.len())))?;
    Some((String::from_utf8_lossy(&resposta[..pos]).into_owned(), &resposta[pos + separador..]))
}

fn status_http(cabeca: &str) -> Option<u16> {
    cabeca.lines().next()?.split_whitespace().nth(1)?.parse().ok()
}

/// Uma conexão SSE até cair ou ser parada. Devolve `true` quando a conexão
/// chegou a ler a cabeça da resposta (o recuo da reconexão zera então).
fn rodar_uma_conexao_sse(
    base: &str,
    senha: &str,
    parar: &AtomicBool,
    emitir: &mut dyn FnMut(serde_json::Value),
) -> bool {
    let (host, porta) = match analisar_base_loopback(base) {
        Ok(v) => v,
        Err(_) => return false,
    };
    let endereco = match (host.as_str(), porta).to_socket_addrs().ok().and_then(|mut i| i.next()) {
        Some(e) => e,
        None => return false,
    };
    let mut fluxo = match TcpStream::connect_timeout(&endereco, Duration::from_secs(10)) {
        Ok(f) => f,
        Err(_) => return false,
    };
    fluxo.set_read_timeout(Some(Duration::from_millis(250))).ok();
    let pedido = format!(
        "GET /api/event HTTP/1.1\r\nHost: {host}:{porta}\r\nAuthorization: {}\r\nAccept: text/event-stream\r\n\r\n",
        autorizacao_basica(senha)
    );
    if fluxo.write_all(pedido.as_bytes()).is_err() {
        return false;
    }
    let mut cru: Vec<u8> = Vec::new();
    let mut texto = Vec::new();
    let mut chunked = None;
    let mut buf = [0u8; 8192];
    while !parar.load(Ordering::SeqCst) {
        match fluxo.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => cru.extend_from_slice(&buf[..n]),
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock || e.kind() == std::io::ErrorKind::TimedOut => continue,
            Err(_) => break,
        }
        if chunked.is_none() {
            let Some((cabeca, corpo)) = separar_cabeca(&cru) else { continue };
            if status_http(&cabeca) != Some(200) {
                return false;
            }
            chunked = Some(cabeca.to_lowercase().contains("transfer-encoding: chunked"));
            cru = corpo.to_vec();
        }
        if chunked == Some(true) {
            let Ok((decodificado, consumido)) = decodificar_prefixo_chunked(&cru) else { break };
            cru.drain(..consumido);
            texto.extend(decodificado);
        } else {
            texto.append(&mut cru);
        }
        while let Some((bloco, resto)) = separar_cabeca(&texto) {
            let consumido = texto.len() - resto.len();
            texto.drain(..consumido);
            if let Some(quadro) = parsear_bloque_sse(&bloco) {
                emitir(quadro);
            }
        }
    }
    chunked.is_some()
}

/// Recuo da reconexão: 250 ms dobrando até 2 s (o `reconnectDelay` do leitor).
fn recuo_reconexao(tentativa: u32) -> Duration {
    let ms = 250u64.saturating_mul(1u64 << tentativa.min(3));
    Duration::from_millis(ms.min(2_000))
}

/// Os únicos webviews que escutam o fluxo do tutor (`apoio-shim` e
/// `sidechat-shim`): qualquer webview futuro precisa ser adicionado aqui por
/// decisão explícita, não receber o evento por broadcast.
const ROTULOS_SSE: [&str; 2] = [crate::janela::ROTULO_PRINCIPAL, crate::janela::ROTULO_LATERAL];

fn emitir_sse<R: tauri::Runtime>(app: &AppHandle<R>, evento: &str, carga: serde_json::Value) {
    /* Um envio só: a escuta da página é global e receberia um por rótulo. */
    let _ = app.emit_filter(evento, carga, |alvo| matches!(alvo,
        tauri::EventTarget::AnyLabel {label} | tauri::EventTarget::Window {label} | tauri::EventTarget::Webview {label}
        | tauri::EventTarget::WebviewWindow {label} if ROTULOS_SSE.contains(&label.as_str())));
}

/// A janela que assume um turno junta o que a outra guardou com o que ela mesma
/// ouviu; a ordem de saída diz onde uma parte acaba e a outra começa.
fn numerar_quadro(mut quadro: serde_json::Value) -> serde_json::Value {
    static ORDEM: AtomicU64 = AtomicU64::new(0);
    if let Some(campos) = quadro.as_object_mut() {
        campos.insert("ordem".into(), (ORDEM.fetch_add(1, Ordering::SeqCst) + 1).into());
    }
    quadro
}

fn rodar_sse(app: AppHandle, base: String, senha: String, parar: Arc<AtomicBool>) {
    let mut tentativa: u32 = 0;
    while !parar.load(Ordering::SeqCst) {
        let app_quadro = app.clone();
        let conectou = {
            let mut emitir = move |quadro: serde_json::Value| {
                let estado = app_quadro.state::<EstadoTutor>();
                if quadro["type"].as_str() != Some("server.connected") {
                    estado.registrar_atividade();
                }
                estado.1.receber(&quadro);
                emitir_sse(&app_quadro, EVENTO_SSE, numerar_quadro(quadro));
            };
            rodar_uma_conexao_sse(&base, &senha, &parar, &mut emitir)
        };
        if parar.load(Ordering::SeqCst) {
            break;
        }
        if conectou {
            tentativa = 0;
        }
        emitir_sse(&app, EVENTO_SSE_QUEDA, serde_json::json!({"tentativa": tentativa + 1}));
        /* Espera interrompível pelo fechamento, em fatias curtas. */
        let espera = recuo_reconexao(tentativa);
        tentativa = tentativa.saturating_add(1);
        let mut decorrido = Duration::ZERO;
        while decorrido < espera && !parar.load(Ordering::SeqCst) {
            std::thread::sleep(Duration::from_millis(50));
            decorrido += Duration::from_millis(50);
        }
    }
    emitir_sse(&app, EVENTO_SSE_FIM, serde_json::json!({}));
}

/* Perfil de estudo das instruções (B.11, B8#4): espelho de
   `resolveTutorContract` (tutor-contract.cjs da 1.5.3) — para cada arquivo
   (TUTOR.md, LEARNER.md), vale o primeiro que existe entre a pasta da
   matéria, o vault e os templates embutidos (cópias byte a byte em
   `templates/`); acima de 64 KiB o arquivo é pulado sem cair para o
   próximo candidato. Na aba Livre (`mesa-free`) não há contrato. */
const ARQUIVOS_DO_CONTRATO: [&str; 2] = ["TUTOR.md", "LEARNER.md"];
const MAX_BYTES_CONTRATO: u64 = 65536;
const TEMPLATE_TUTOR: &str = include_str!("../templates/TUTOR.md");
const TEMPLATE_LEARNER: &str = include_str!("../templates/LEARNER.md");

/// Um arquivo do perfil resolvido, no formato que o shim compõe.
#[derive(serde::Serialize)]
pub struct ArquivoPerfil {
    pub name: String,
    /// `course`, `vault` ou `default`: o painel Contexto mostra de onde veio.
    pub origin: &'static str,
    pub text: String,
}

/// O contrato da matéria: só o id vem da página; a pasta dela e a do cofre saem
/// da config do host, para a janela nunca escolher um arquivo.
pub(crate) fn perfil_da_materia(dir: &Path, course_id: &str) -> Vec<ArquivoPerfil> {
    let curso = crate::livre::pasta_do_curso_pelo_id(dir, course_id).unwrap_or_default();
    let vault = crate::config::vault_path_do_dir(&dir.to_string_lossy()).unwrap_or_default();
    resolver_perfil_tutor(course_id, &curso, &vault)
}

/// Resolve o perfil: `curso_dir` e `vault` vazios são ignorados, como no fiel.
pub fn resolver_perfil_tutor(course_id: &str, curso_dir: &str, vault: &str) -> Vec<ArquivoPerfil> {
    if course_id == "mesa-free" {
        return Vec::new();
    }
    let mut perfil = Vec::new();
    for nome in ARQUIVOS_DO_CONTRATO {
        let template = if nome == "TUTOR.md" { TEMPLATE_TUTOR } else { TEMPLATE_LEARNER };
        let mut escolhido: Option<Option<String>> = None;
        let mut origin = "default";
        for (origem, dir) in [("course", curso_dir), ("vault", vault)] {
            if dir.is_empty() {
                continue;
            }
            let caminho = std::path::Path::new(dir).join(nome);
            if let Ok(meta) = std::fs::metadata(&caminho) {
                /* Texto fora do UTF-8 entra com o sinal de troca, como no
                   `readFileSync(…, 'utf8')`; sumir com ele calaria o contrato. */
                escolhido = Some(if !meta.is_file() || meta.len() > MAX_BYTES_CONTRATO {
                    None
                } else {
                    std::fs::read(&caminho).ok().map(|bytes| String::from_utf8_lossy(&bytes).into_owned())
                });
                origin = origem;
                break;
            }
        }
        let texto = match escolhido {
            Some(texto) => texto,
            None => Some(template.to_string()),
        };
        if let Some(texto) = texto {
            perfil.push(ArquivoPerfil { name: nome.to_string(), origin, text: texto });
        }
    }
    perfil
}

/// Cria (idempotente) a pasta própria da conversa em
/// `<runtime>/opencode-workspaces/<id do registro>` — o `mkdirSync(cwd,
/// {recursive:true})` da fiel (`prepareNative`/`prepareSide`,
/// `tutor-engine-host.cjs:230,251`). Nunca apaga: a fiel também não apaga.
pub(crate) fn preparar_pasta_conversa(dir: &Path, id: &str) -> Result<std::path::PathBuf, String> {
    let runtime = opencode_processo::raiz_runtime(dir, &opencode_processo::arquivo_config(dir));
    let pasta = opencode_processo::pasta_conversa(&runtime, id)?;
    std::fs::create_dir_all(&pasta).map_err(|e| format!(
        "casca_tutor_pasta_conversa: recebido id {id:?}; esperado criar a pasta {}: {e}", pasta.display()))?;
    Ok(pasta)
}

/// Devolve o caminho absoluto da pasta da conversa para o shim mandar em
/// `location.directory` do `POST /api/session`.
#[tauri::command]
pub fn casca_tutor_pasta_conversa(id: String) -> Result<String, String> {
    let dir = crate::dir_casca();
    Ok(preparar_pasta_conversa(Path::new(&dir), &id)?.to_string_lossy().into_owned())
}

/// Cria (idempotente) o workspace compartilhado da leitura de tinta,
/// `<runtime>/opencode-workspaces/notebook-ink` (`inkTmpDir()` fiel em
/// `ambitus-bridge-wiring.cjs:150`), irmão das pastas de conversa.
pub(crate) fn preparar_pasta_tinta(dir: &Path) -> Result<std::path::PathBuf, String> {
    let runtime = opencode_processo::raiz_runtime(dir, &opencode_processo::arquivo_config(dir));
    let pasta = runtime.join("opencode-workspaces").join(opencode_processo::PASTA_TINTA);
    std::fs::create_dir_all(&pasta).map_err(|e| format!(
        "casca_tutor_pasta_tinta: recebido pasta {pasta:?}; esperado criar o workspace da tinta: {e}"
    ))?;
    Ok(pasta)
}

/// Devolve o caminho absoluto do workspace compartilhado da tinta para o
/// shim mandar em `location.directory` da sessão descartável do `/ler-tinta`.
#[tauri::command]
pub fn casca_tutor_pasta_tinta() -> Result<String, String> {
    let dir = crate::dir_casca();
    Ok(preparar_pasta_tinta(Path::new(&dir))?.to_string_lossy().into_owned())
}

/// Perfil de estudo (TUTOR.md/LEARNER.md) para as instruções da sessão:
/// a página manda só o id da matéria. A lateral solta também pergunta.
#[tauri::command(async)]
pub fn casca_tutor_perfil<R: tauri::Runtime>(
    webview: tauri::Webview<R>,
    course_id: String,
) -> Result<Vec<ArquivoPerfil>, String> {
    crate::remetente::garantir_janela_do_tutor(&webview, "casca_tutor_perfil")?;
    Ok(perfil_da_materia(Path::new(&crate::dir_casca()), &course_id))
}

#[cfg(test)]
mod test_tutor {
    use super::*;

    #[test]
    fn parar_se_ocioso_respeita_turno_oauth_e_tempo_minimo() {
        let estado = EstadoTutor::novo();
        /* Sem servidor vivo: não faz nada e devolve false. */
        assert_eq!(estado.parar_se_ocioso(0).unwrap(), false);

        /* OAuth ativa impede hibernação; após remover, libera. */
        let mut oauth = TentativasOAuth::default();
        assert!(!oauth.tem_ativa());
        oauth.registrar(&serde_json::json!({"attemptID": "att_1", "url": "https://auth.example/ok"}));
        assert!(oauth.tem_ativa());
        oauth.remover("att_1");
        assert!(!oauth.tem_ativa());

        /* Tempo mínimo de ociosidade protege atividade recente. */
        estado.registrar_atividade();
        assert!(estado.ocioso_ms() < 60_000);
        std::thread::sleep(Duration::from_millis(15));
        assert!(estado.ocioso_ms() >= 10);
    }

    #[test]
    fn a_troca_da_busca_na_web_espera_o_turno_acabar() {
        let turnos = SessoesEmTurno::default();
        let em_turno = || !turnos.travar().is_empty();
        let quadro = |tipo: &str, sessao: &str| turnos.receber(&serde_json::json!({"type": tipo, "data": {"sessionID": sessao}}));

        /* Só envio e compactação abrem turno. */
        assert_eq!(turnos.enviar("GET", "/api/session/ses_a/prompt"), None);
        assert_eq!(turnos.enviar("PUT", "/api/session/ses_a/instructions/entries/x"), None);
        assert!(!em_turno());
        assert_eq!(turnos.enviar("POST", "/api/session/ses_a/prompt").as_deref(), Some("ses_a"));
        assert!(reaproveitar_servidor(true, false, true, em_turno()), "não derruba a resposta em curso");

        /* A lateral termina antes: a principal ainda segura o servidor. */
        turnos.enviar("POST", "/api/session/ses_b/compact");
        quadro("session.compaction.ended", "ses_b");
        assert!(em_turno());
        /* O eco de um corte chega, mas o turno seguinte já andou. */
        quadro("session.execution.interrupted", "ses_a");
        quadro("session.step.started", "ses_a");
        assert!(em_turno());
        quadro("session.execution.succeeded", "ses_a");
        assert!(!em_turno());
        assert!(!reaproveitar_servidor(true, false, true, em_turno()), "a próxima conexão troca");
        assert!(!reaproveitar_servidor(true, true, false, em_turno()), "desligar também troca");
        assert!(reaproveitar_servidor(true, true, true, false), "sem troca, o servidor fica");
        assert!(!reaproveitar_servidor(false, true, true, true), "servidor morto sobe de novo");
    }

    #[test]
    fn sse_tem_como_alvo_apenas_principal_e_lateral_autorizados() {
        assert_eq!(ROTULOS_SSE, ["principal", "mesa-sidechat"]);
        assert!(ROTULOS_SSE.iter().all(|rotulo| !rotulo.is_empty() && !rotulo.contains('*')));
    }

    #[test]
    fn pasta_da_conversa_cria_uma_pasta_por_registro_no_runtime_do_diretorio() {
        let dir = tempfile::tempdir().unwrap();
        let id = "e7972879-610a-4ddf-b122-45dc3520cd4d";
        let pasta = preparar_pasta_conversa(dir.path(), id).unwrap();
        assert_eq!(pasta, dir.path().join("runtime").join("opencode-workspaces").join(id));
        assert!(pasta.is_dir(), "a pasta da conversa nasce vazia, como a fiel cria");
        assert_eq!(std::fs::read_dir(&pasta).unwrap().count(), 0);
        /* Retomada/connect repetido: o mesmo caminho, idempotente. */
        assert_eq!(preparar_pasta_conversa(dir.path(), id).unwrap(), pasta);
        /* Outra conversa: outra pasta irmã. */
        let outra = preparar_pasta_conversa(dir.path(), "sc-11111111-2222-4333-8444-555555555555").unwrap();
        assert_ne!(outra, pasta);
        assert_eq!(outra.parent(), pasta.parent());
        assert!(outra.is_dir());
        /* A pasta da tinta não é pasta de conversa. */
        assert!(preparar_pasta_conversa(dir.path(), "notebook-ink").is_err());
        assert!(!pasta.parent().unwrap().join("notebook-ink").exists());
    }

    #[test]
    fn pasta_da_tinta_cria_o_workspace_compartilhado_sob_opencode_workspaces() {
        let dir = tempfile::tempdir().unwrap();
        let pasta = preparar_pasta_tinta(dir.path()).unwrap();
        assert_eq!(pasta, dir.path().join("runtime").join("opencode-workspaces").join("notebook-ink"));
        assert!(pasta.is_dir());
        assert_eq!(preparar_pasta_tinta(dir.path()).unwrap(), pasta, "idempotente como inkTmpDir");
        let conversa = preparar_pasta_conversa(dir.path(), "e7972879-610a-4ddf-b122-45dc3520cd4d").unwrap();
        assert_eq!(conversa.parent(), pasta.parent());
        assert_ne!(conversa, pasta);
    }

    #[test]
    fn registro_mcp_aceita_so_pasta_de_conversa_sob_o_runtime() {
        let dir = tempfile::tempdir().unwrap();
        let runtime = dir.path().join("runtime");
        let conversa = preparar_pasta_conversa(dir.path(), "e7972879-610a-4ddf-b122-45dc3520cd4d").unwrap();
        let texto = conversa.to_string_lossy().into_owned();
        assert_eq!(opencode_processo::pasta_conversa_de_caminho(&runtime, &texto).unwrap(), crate::caminho::canonico(&conversa).unwrap());
        let tinta = preparar_pasta_tinta(dir.path()).unwrap().to_string_lossy().into_owned();
        let casca = dir.path().to_string_lossy().into_owned();
        for invalida in [tinta.as_str(), casca.as_str(), "/qualquer/pasta", ""] {
            let erro = opencode_processo::pasta_conversa_de_caminho(&runtime, invalida).unwrap_err();
            assert!(erro.contains("casca_mesa_registro"), "erro nomeia o comando: {erro}");
            assert!(erro.contains(&format!("{invalida:?}")), "erro traz o recebido entre aspas (Debug escapa a barra do Windows): {erro}");
        }
    }

    #[test]
    fn pasta_da_conversa_segue_o_runtime_path_do_config() {
        let dir = tempfile::tempdir().unwrap();
        let runtime = dir.path().join("rt-proprio");
        std::fs::write(dir.path().join("config.json"), format!("{{\"runtimePath\":{:?}}}", runtime.to_string_lossy())).unwrap();
        let pasta = preparar_pasta_conversa(dir.path(), "ses_local_1").unwrap();
        assert_eq!(pasta, runtime.join("opencode-workspaces").join("ses_local_1"));
        assert!(pasta.is_dir());
        assert!(!dir.path().join("runtime").join("opencode-workspaces").exists());
    }

    #[test]
    fn chunked_decodifica_varios_e_guarda_incompleto() {
        let (saida, consumido) = decodificar_prefixo_chunked(b"3\r\nola\r\n5\r\n mun").unwrap();
        assert_eq!(String::from_utf8_lossy(&saida), "ola"); assert_eq!(consumido, 8);
        let (saida, _) = decodificar_prefixo_chunked(b"3\r\nabc\r\n0\r\n\r\n").unwrap();
        assert_eq!(String::from_utf8_lossy(&saida), "abc");
        let (saida, consumido) = decodificar_prefixo_chunked(b"a\r\n0123456789\r\n").unwrap();
        assert_eq!(saida.len(), 10); assert_eq!(consumido, 15);
    }

    /// A escuta da página é global: um envio por janela chegava duas vezes a
    /// ela, e o texto aparecia dobrado enquanto o tutor escrevia.
    #[test]
    fn cada_quadro_do_tutor_chega_uma_vez_a_quem_escuta() {
        use tauri::Listener;
        let app = tauri::test::mock_app();
        let recebidos = Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let conta = recebidos.clone();
        app.listen_any(EVENTO_SSE, move |_| { conta.fetch_add(1, Ordering::SeqCst); });
        emitir_sse(app.handle(), EVENTO_SSE, serde_json::json!({"type": "session.text.delta"}));
        assert_eq!(recebidos.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn cada_quadro_sai_com_a_ordem_dele() {
        let ordem = || numerar_quadro(serde_json::json!({"type": "session.idle"}))["ordem"].as_u64().unwrap();
        let primeira = ordem();
        assert!(ordem() > primeira);
    }

    #[test]
    fn bloque_sse_espelha_o_corte_do_host_real() {
        let q = parsear_bloque_sse("data: {\"type\":\"session.text.delta\",\"data\":{\"delta\":\"oi\"}}").unwrap();
        assert_eq!(q["type"], "session.text.delta"); assert_eq!(q["data"]["delta"], "oi");
        assert!(parsear_bloque_sse(": heartbeat").is_none()); assert!(parsear_bloque_sse("data: não-json").is_none());
        assert!(parsear_bloque_sse("data: {\"data\":{}}").is_none());
    }

    #[test]
    fn zen_ao_vivo_so_fica_sem_rede_com_o_marcador_do_isolamento() {
        assert!(zen_ao_vivo_sem_rede(Some("1")), "isolamento de teste/prova não sai para a rede");
        assert!(!zen_ao_vivo_sem_rede(None), "app normal confere a lista ao vivo como a fiel");
        assert!(!zen_ao_vivo_sem_rede(Some("0")));
        assert!(!zen_ao_vivo_sem_rede(Some("")));
        assert!(!zen_ao_vivo_sem_rede(Some("true")));
    }

    #[test]
    fn ids_zen_ao_vivo_le_a_lista_e_recusa_vazia_ou_invalida() {
        assert_eq!(
            ids_zen_do_corpo(r#"{"data":[{"id":"muse-ember-1.1-free"},{"id":""},{"id":7},{"nome":"sem id"}]}"#),
            Some(vec!["muse-ember-1.1-free".to_string(), "7".to_string()]),
        );
        assert_eq!(ids_zen_do_corpo(r#"{"data":[]}"#), None);
        assert_eq!(ids_zen_do_corpo(r#"{"data":[{"id":""}]}"#), None);
        assert_eq!(ids_zen_do_corpo("não-json"), None);
        assert_eq!(ids_zen_do_corpo(r#"{"outro":[]}"#), None);
    }

    #[cfg(feature = "prova-zen")]
    #[test]
    fn zen_da_prova_le_a_resposta_gravada_sem_rede() {
        let caminho = std::env::temp_dir().join(format!("summa-zen-prova-{}.json", std::process::id()));
        std::fs::write(&caminho, r#"{"data":[{"id":"subq-savant-1.4-free"},{"id":"muse-ember-1.1-free"}]}"#).unwrap();
        let texto = caminho.to_str().unwrap();
        assert_eq!(
            zen_ao_vivo_do_arquivo_prova(Some(texto)),
            Some(vec!["subq-savant-1.4-free".to_string(), "muse-ember-1.1-free".to_string()]),
        );
        let _ = std::fs::remove_file(&caminho);
        assert_eq!(zen_ao_vivo_do_arquivo_prova(None), None);
        assert_eq!(zen_ao_vivo_do_arquivo_prova(Some("")), None);
        assert_eq!(zen_ao_vivo_do_arquivo_prova(Some("/nao/existe/zen.json")), None);
    }

    #[cfg(feature = "prova-zen")]
    #[test]
    fn zen_da_prova_pelo_comando_le_arquivo_com_sem_rede() {
        let _trava = crate::prova_envs::TRAVA_ENV_TESTES
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        let caminho = std::env::temp_dir().join(format!("summa-zen-comando-{}.json", std::process::id()));
        std::fs::write(&caminho, r#"{"data":[{"id":"subq-savant-1.4-free"}]}"#).unwrap();
        std::env::set_var("SUMMA_NATIVO_SEM_REDE", "1");
        std::env::set_var("SUMMA_NATIVO_ZEN_PROVA", caminho.to_str().unwrap());
        let resultado = tauri::async_runtime::block_on(casca_zen_ao_vivo());
        std::env::remove_var("SUMMA_NATIVO_ZEN_PROVA");
        std::env::remove_var("SUMMA_NATIVO_SEM_REDE");
        let _ = std::fs::remove_file(&caminho);
        assert_eq!(resultado, Some(vec!["subq-savant-1.4-free".to_string()]));
    }

    /* Sem prova-zen mas com a leitura de SEM_REDE viva (prova-motores ou
       debug): o ramo sem rede existe e devolve None em vez do arquivo.
       No release negativo pleno nem o ramo sem rede existe — o comando
       iria à rede pública, então esse cenário não é testável off-line. */
    #[cfg(all(not(feature = "prova-zen"), any(feature = "prova-motores", debug_assertions)))]
    #[test]
    fn zen_sem_a_feature_devolve_none_mesmo_com_arquivo_de_prova_valido() {
        let _trava = crate::prova_envs::TRAVA_ENV_TESTES
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        let caminho = std::env::temp_dir().join(format!("summa-zen-sem-feature-{}.json", std::process::id()));
        std::fs::write(&caminho, r#"{"data":[{"id":"subq-savant-1.4-free"}]}"#).unwrap();
        std::env::set_var("SUMMA_NATIVO_SEM_REDE", "1");
        std::env::set_var("SUMMA_NATIVO_ZEN_PROVA", caminho.to_str().unwrap());
        let resultado = tauri::async_runtime::block_on(casca_zen_ao_vivo());
        std::env::remove_var("SUMMA_NATIVO_ZEN_PROVA");
        std::env::remove_var("SUMMA_NATIVO_SEM_REDE");
        let _ = std::fs::remove_file(&caminho);
        assert_eq!(resultado, None, "sem a feature prova-zen, SEM_REDE=1 devolve None como na fase-1");
    }

    #[test]
    fn base_fora_do_loopback_eh_recusada_com_o_recebido() {
        assert!(analisar_base_loopback("http://127.0.0.1:54321").is_ok());
        let erro = analisar_base_loopback("https://opencode.ai").unwrap_err();
        assert!(erro.contains("opencode.ai") && erro.contains("127.0.0.1"), "erro: {erro}");
        assert!(analisar_base_loopback("http://0.0.0.0:80").is_err());
    }

    #[test]
    fn autorizacao_eh_basica_do_usuario_fixo() {
        assert_eq!(autorizacao_basica("segredo"), format!("Basic {}", crate::base64_codificar(b"opencode:segredo")));
    }

    #[test]
    fn perfil_sem_pasta_cai_para_os_templates_e_livre_nao_tem_contrato() {
        let perfil = resolver_perfil_tutor("curso-b1", "", "");
        assert_eq!(perfil.len(), 2);
        assert_eq!(perfil[0].name, "TUTOR.md");
        assert!(perfil[0].text.starts_with("# Contrato"));
        assert_eq!(perfil[1].name, "LEARNER.md");
        assert!(resolver_perfil_tutor("mesa-free", "", "").is_empty());
    }

    #[test]
    fn contrato_da_materia_vem_antes_do_cofre_e_o_cofre_antes_do_modelo() {
        let raiz = tempfile::tempdir().unwrap();
        let (casca, cofre) = (raiz.path().join("casca"), raiz.path().join("cofre"));
        let materias = [("calculo", "calculo"), ("álgebra \"2ª\" a/b", "algebra")];
        std::fs::create_dir_all(&casca).unwrap();
        std::fs::create_dir_all(&cofre).unwrap();
        for (_, pasta) in materias {
            std::fs::create_dir_all(raiz.path().join(pasta)).unwrap();
        }
        let cursos: Vec<_> = materias.iter().map(|(id, pasta)| serde_json::json!({
            "id": id, "name": id, "path": raiz.path().join(pasta).to_string_lossy()
        })).collect();
        std::fs::write(casca.join("config.json"), serde_json::json!({
            "vaultPath": cofre.to_string_lossy(), "courses": cursos
        }).to_string()).unwrap();
        let ver = |id: &str| perfil_da_materia(&casca, id).into_iter()
            .map(|a| (a.name, a.origin, a.text)).collect::<Vec<_>>();
        let par = |nome: &str, origem: &'static str, texto: &str| (nome.to_string(), origem, texto.to_string());

        assert_eq!(ver("calculo")[0].1, "default");
        std::fs::write(cofre.join("TUTOR.md"), "do cofre").unwrap();
        std::fs::write(cofre.join("LEARNER.md"), "perfil do cofre").unwrap();
        std::fs::write(raiz.path().join("algebra/TUTOR.md"), "da álgebra").unwrap();
        assert_eq!(ver("calculo"), [par("TUTOR.md", "vault", "do cofre"), par("LEARNER.md", "vault", "perfil do cofre")]);
        assert_eq!(ver(materias[1].0)[0], par("TUTOR.md", "course", "da álgebra"));
        /* Id que não é matéria não vira caminho. */
        for id in ["../algebra", "algebra", ""] {
            assert_eq!(ver(id)[0].1, "vault", "{id:?}");
        }
        /* Grande demais sai, sem cair para o próximo. */
        std::fs::write(raiz.path().join("calculo/TUTOR.md"), "x".repeat(65537)).unwrap();
        assert_eq!(ver("calculo"), [par("LEARNER.md", "vault", "perfil do cofre")]);
        assert!(ver("mesa-free").is_empty());
    }

    #[test]
    fn recuo_dobra_e_teta() {
        assert_eq!(recuo_reconexao(0), Duration::from_millis(250));
        assert_eq!(recuo_reconexao(1), Duration::from_millis(500));
        assert_eq!(recuo_reconexao(2), Duration::from_millis(1_000));
        assert_eq!(recuo_reconexao(9), Duration::from_millis(2_000));
    }

    #[test]
    fn reconexao_reatravessa_a_queda_e_entrega_o_quadro_seguinte() {
        use std::io::Write as _;
        use std::net::TcpListener;
        let ouvinte = TcpListener::bind("127.0.0.1:0").unwrap();
        let porta = ouvinte.local_addr().unwrap().port();
        let quadro = |delta: &str| {
            let corpo = format!("data: {{\"type\":\"session.text.delta\",\"data\":{{\"delta\":\"{delta}\"}}}}\n\n");
            format!("{:x}\r\n{}\r\n0\r\n\r\n", corpo.len(), corpo)
        };
        let servidor = std::thread::spawn(move || {
            for delta in ["um", "dois"] {
                let (mut fluxo, _) = ouvinte.accept().unwrap();
                let mut pedido = [0u8; 1024];
                let _ = fluxo.read(&mut pedido);
                let _ = fluxo.write_all(format!("HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n{}", quadro(delta)).as_bytes());
            }
        });
        let base = format!("http://127.0.0.1:{porta}");
        let parar = AtomicBool::new(false);
        let mut recebidos: Vec<serde_json::Value> = Vec::new();
        for _ in 0..2 {
            let mut emitir = |q: serde_json::Value| recebidos.push(q);
            assert!(rodar_uma_conexao_sse(&base, "x", &parar, &mut emitir));
        }
        servidor.join().unwrap();
        assert_eq!(recebidos.len(), 2, "quadros: {recebidos:?}");
        assert_eq!(recebidos[0]["data"]["delta"], "um");
        assert_eq!(recebidos[1]["data"]["delta"], "dois");
    }

    #[test]
    fn http_recusa_porta_fechada_com_erro_estruturado() {
        let ouvinte = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let porta = ouvinte.local_addr().unwrap().port();
        drop(ouvinte);
        let base = format!("http://127.0.0.1:{porta}");
        let erro = pedido_http_com_prazo(&base, "x", "POST", "/api/session/ses_1/compact", None, crate::tutor_acl::PRAZO_PADRAO_HTTP).unwrap_err();
        assert_eq!(erro.code, "ECONNREFUSED");
        assert!(!erro.timeout);
        assert_eq!(erro.status, None);
        assert!(erro.message.contains("recebido POST /api/session/ses_1/compact"), "mensagem: {}", erro.message);
        assert!(erro.message.contains(&format!("esperado o OpenCode respondendo em {base}")), "mensagem: {}", erro.message);
    }

    #[test]
    fn http_timeout_classifica_code_timeout_e_serializa_os_campos() {
        let erro = ErroTutorHttp::transporte("POST", "/api/session/ses_1/compact", "resposta completa do OpenCode", &std::io::Error::new(std::io::ErrorKind::TimedOut, "Resource temporarily unavailable (os error 35)"));
        assert_eq!(erro.code, "timeout");
        assert!(erro.timeout);
        assert_eq!(erro.status, None);
        assert!(erro.message.contains("recebido POST /api/session/ses_1/compact"), "mensagem: {}", erro.message);
        let json = serde_json::to_value(&erro).unwrap();
        assert_eq!(json["code"], "timeout");
        assert_eq!(json["timeout"], true);
        assert!(json["status"].is_null());
        assert!(json["message"].as_str().unwrap().contains("recebido POST /api/session/ses_1/compact"));
        let bloqueio = ErroTutorHttp::transporte("GET", "/api/model", "resposta completa do OpenCode", &std::io::Error::new(std::io::ErrorKind::WouldBlock, "Resource temporarily unavailable"));
        assert!(bloqueio.timeout);
        assert_eq!(bloqueio.code, "timeout");
    }

    #[test]
    fn oauth_so_abre_http_ou_https_de_tentativa_ativa_do_provedor() {
        let mut tentativas = TentativasOAuth::default();
        assert!(tentativas.url("id").is_none());
        for url in ["http://example.test/oauth", "https://example.test/oauth"] {
            tentativas.registrar(&serde_json::json!({"data": {"attemptID": "id", "url": url}}));
            assert_eq!(tentativas.url("id").unwrap().as_str(), url);
        }
        tentativas.0.get_mut("id").unwrap().0 = Instant::now();
        assert!(tentativas.url("id").is_none());
        for url in ["", "http://", "mailto:aluno@example.test", "file:///tmp/log"] {
            tentativas.registrar(&serde_json::json!({"attemptID": "id", "url": url}));
            assert!(tentativas.url("id").is_none());
        }
    }

    #[test]
    fn oauth_abre_http_no_inicio_com_id_opaco_retornado_pelo_provedor() {
        let mut tentativas = TentativasOAuth::default();
        tentativas.registrar(&serde_json::json!({
            "data": {"attemptID": " con.1\t local ", "url": "http://example.test/oauth"}
        }));
        assert_eq!(
            tentativas.url_para_abrir("con.1 local").as_ref().map(reqwest::Url::as_str),
            Some("http://example.test/oauth"),
        );
        assert!(tentativas.url_para_abrir("con.1 local").is_none());
    }

    #[test]
    fn oauth_remover_fecha_tentativa_ativa_para_invoke_direto() {
        let mut tentativas = TentativasOAuth::default();
        tentativas.registrar(&serde_json::json!({
            "data": {"attemptID": "con_1", "url": "https://example.test/oauth"}
        }));
        assert!(tentativas.url_para_abrir("con_1").is_some());
        tentativas.remover("con_1");
        assert!(tentativas.url_para_abrir("con_1").is_none());
    }

    #[test]
    fn oauth_leitura_e_remocao_purgam_tentativas_expiradas() {
        let mut tentativas = TentativasOAuth::default();
        tentativas.registrar(&serde_json::json!({"data": {"attemptID": "velha", "url": "https://example.test/oauth"}}));
        tentativas.0.get_mut("velha").unwrap().0 = Instant::now();
        assert!(tentativas.url_para_abrir("velha").is_none());
        assert!(tentativas.0.is_empty());

        tentativas.registrar(&serde_json::json!({"data": {"attemptID": "velha", "url": "https://example.test/oauth"}}));
        tentativas.0.get_mut("velha").unwrap().0 = Instant::now();
        tentativas.remover("inexistente");
        assert!(tentativas.0.is_empty());
    }

    #[test]
    fn http_rota_invalida_recusa_estruturado_com_o_recebido() {
        let erro = pedido_http_com_prazo("http://127.0.0.1:1", "x", "GET", "api/model", None, crate::tutor_acl::PRAZO_PADRAO_HTTP).unwrap_err();
        assert_eq!(erro.code, "");
        assert!(!erro.timeout);
        assert_eq!(erro.status, None);
        assert!(erro.message.contains("recebido rota \"api/model\""), "mensagem: {}", erro.message);
        assert!(erro.message.contains("esperado caminho começando com `/`"), "mensagem: {}", erro.message);
    }

    #[test]
    fn http_prazo_total_falha_quando_servidor_goteja_bytes_sem_terminar() {
        use std::io::{Read as _, Write as _};
        use std::net::TcpListener;
        let ouvinte = TcpListener::bind("127.0.0.1:0").unwrap();
        let porta = ouvinte.local_addr().unwrap().port();
        let servidor = std::thread::spawn(move || {
            let (mut fluxo, _) = ouvinte.accept().unwrap();
            fluxo.set_read_timeout(Some(Duration::from_millis(100))).ok();
            let mut pedido = [0u8; 2048];
            let _ = fluxo.read(&mut pedido);
            let _ = fluxo.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 100000\r\n\r\n");
            for _ in 0..40 {
                std::thread::sleep(Duration::from_millis(20));
                if fluxo.write_all(b"a").is_err() {
                    break;
                }
            }
        });
        let base = format!("http://127.0.0.1:{porta}");
        let comeco = Instant::now();
        let erro = pedido_http_com_prazo(&base, "x", "GET", "/api/model", None, Duration::from_millis(180)).unwrap_err();
        let decorrido = comeco.elapsed();
        assert_eq!(erro.code, "timeout", "mensagem: {}", erro.message);
        assert!(erro.timeout);
        assert_eq!(erro.status, None);
        assert!(decorrido >= Duration::from_millis(120), "desistiu antes do prazo total: {decorrido:?}");
        assert!(decorrido < Duration::from_secs(2), "o prazo total não segurou o pedido: {decorrido:?}");
        let _ = servidor.join();
    }

    #[test]
    fn http_servidor_lento_que_termina_antes_do_prazo_passa() {
        use std::io::{Read as _, Write as _};
        use std::net::TcpListener;
        let ouvinte = TcpListener::bind("127.0.0.1:0").unwrap();
        let porta = ouvinte.local_addr().unwrap().port();
        let servidor = std::thread::spawn(move || {
            let (mut fluxo, _) = ouvinte.accept().unwrap();
            fluxo.set_read_timeout(Some(Duration::from_millis(100))).ok();
            let mut pedido = [0u8; 2048];
            let _ = fluxo.read(&mut pedido);
            std::thread::sleep(Duration::from_millis(60));
            let _ = fluxo.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok");
        });
        let base = format!("http://127.0.0.1:{porta}");
        let comeco = Instant::now();
        let resposta = pedido_http_com_prazo(&base, "x", "GET", "/api/model", None, Duration::from_millis(600)).unwrap();
        let decorrido = comeco.elapsed();
        assert_eq!(resposta.status, 200);
        assert_eq!(resposta.texto, "ok");
        assert!(decorrido >= Duration::from_millis(50), "o servidor lento deveria ter demorado: {decorrido:?}");
        assert!(decorrido < Duration::from_millis(600), "terminou antes do prazo e deveria passar: {decorrido:?}");
        let _ = servidor.join();
    }
}
