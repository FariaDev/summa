//! O ouvinte da ponte Ambitus (B.11 D27/D28): o transporte HTTP que um
//! WebView não consegue escutar. Porta efêmera em 127.0.0.1, descoberta em
//! `runtime/ambitus-bridge.json` (0600, `{version:1,port,token,pid}`) como
//! o `ambitus-bridge-host.cjs` da 1.5.3.
//!
//! O ouvinte só transporta: lê o pedido HTTP (cabeçalhos e corpo com teto),
//! entrega-o ao WebView como evento `casca-ambitus-request` e escreve de
//! volta a resposta que o shim produzir pelo comando
//! `casca_ambitus_responder`. Auth, rotas, broker, tinta e Conferir moram
//! no shim (`ambitus-rotas.mjs`/`ambitus-shim.mjs`), 1:1 com a fiel — o
//! long-poll de `/pedido-pagina` fica segurado aqui até o broker do shim
//! terminar, e a queda do cliente vira `casca-ambitus-abort`.
#![cfg_attr(not(unix), allow(dead_code))]

use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};

/// Nome do arquivo de descoberta (o `BRIDGE_NAME` fiel).
pub const NOME_ARQUIVO_PONTE: &str = "ambitus-bridge.json";
const VERSAO_PONTE: u32 = 1;
/// Teto de leitura do corpo cru: o `ANSWER_CAP` fiel (pior caso; `/ler-tinta`
/// confere o teto menor dela no shim, sobre o corpo já materializado).
const TETO_CORPO: usize = ((8 * 1024 * 1024) as f64 * 4.0 / 3.0) as usize + 16 * 1024;
const TETO_CABECALHOS: usize = 64 * 1024;
const ESPERA_PRONTO: Duration = Duration::from_secs(30);
const PRAZO_POLL: Duration = Duration::from_secs(35);
const PRAZO_GERAL: Duration = Duration::from_secs(150);

/// A resposta que o shim devolve para um pedido entregue.
struct RespostaAmbitus {
    status: u16,
    corpo_json: Option<Value>,
}

/// Um pedido HTTP entregue ao WebView pelo evento `casca-ambitus-request`.
#[derive(Clone, Serialize)]
pub struct PedidoEventoAmbitus {
    pub id: String,
    pub metodo: String,
    pub caminho: String,
    pub host: String,
    pub token: String,
    #[serde(rename = "contentType")]
    pub content_type: String,
    #[serde(rename = "corpoBase64")]
    pub corpo_base64: String,
}

/// A identidade da ponte (token/porta/arquivo), preenchida na partida.
#[derive(Clone)]
struct IdentidadeAmbitus {
    token: String,
    porta: u16,
    arquivo: PathBuf,
}

/// O miolo compartilhado entre o ouvinte, os comandos e as threads.
struct InternoAmbitus {
    pendentes: Mutex<HashMap<String, Sender<RespostaAmbitus>>>,
    pronto: Mutex<bool>,
    condicao_pronto: Condvar,
    identidade: Mutex<IdentidadeAmbitus>,
}

/// O estado Tauri do transporte Ambitus: nasce inerte e o `setup` o liga
/// quando a casca real está ligada (o shim só foi ao ar nesse modo).
pub struct TransporteAmbitus {
    interno: Arc<InternoAmbitus>,
}

impl TransporteAmbitus {
    /// Estado inerte: sem ouvinte, identidade vazia, ninguém pronto.
    pub fn novo() -> Self {
        TransporteAmbitus {
            interno: Arc::new(InternoAmbitus {
                pendentes: Mutex::new(HashMap::new()),
                pronto: Mutex::new(false),
                condicao_pronto: Condvar::new(),
                identidade: Mutex::new(IdentidadeAmbitus {
                    token: String::new(),
                    porta: 0,
                    arquivo: PathBuf::new(),
                }),
            }),
        }
    }
}

/// Emissor de eventos ao WebView (produção: `AppHandle::emit`; teste: canal).
type EmissorAmbitus = Arc<dyn Fn(PedidoEventoAmbitus) + Send + Sync>;
type EmissorAbortAmbitus = Arc<dyn Fn(&str) + Send + Sync>;

/// Bytes aleatórios do sistema operacional, como `crypto.randomBytes`.
fn aleatorios(n: usize) -> Result<Vec<u8>, String> {
    let mut buf = vec![0u8; n];
    getrandom::fill(&mut buf)
        .map_err(|e| format!("ambitus: geração de bytes aleatórios falhou: {e}"))?;
    Ok(buf)
}

/// Base64 (padrão ou url-safe, com ou sem padding) sem dependência nova.
fn base64_codificar(bytes: &[u8], url_safe: bool, sem_padding: bool) -> String {
    const STD: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    const URL: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let tabela = if url_safe { URL } else { STD };
    let mut saida = String::with_capacity(bytes.len() * 4 / 3 + 4);
    for grupo in bytes.chunks(3) {
        let b0 = grupo[0] as u32;
        let b1 = *grupo.get(1).unwrap_or(&0) as u32;
        let b2 = *grupo.get(2).unwrap_or(&0) as u32;
        let n = (b0 << 16) | (b1 << 8) | b2;
        saida.push(tabela[(n >> 18) as usize & 63] as char);
        saida.push(tabela[(n >> 12) as usize & 63] as char);
        if grupo.len() > 1 {
            saida.push(tabela[(n >> 6) as usize & 63] as char);
        } else if !sem_padding {
            saida.push('=');
        }
        if grupo.len() > 2 {
            saida.push(tabela[n as usize & 63] as char);
        } else if !sem_padding {
            saida.push('=');
        }
    }
    saida
}

/// Hex minúsculo dos bytes (ids de pedido/temporários).
fn hex_de(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// Grava o arquivo de descoberta como a fiel: tempórário `wx` 0600 + rename
/// atômico + 0600 garantido, JSON compacto `{version,port,token,pid}`.
fn escrever_arquivo_ponte(arquivo: &Path, porta: u16, token: &str) -> Result<(), String> {
    let dir = arquivo.parent().ok_or("ambitus: arquivo sem pasta")?;
    std::fs::create_dir_all(dir)
        .map_err(|e| format!("ambitus: pasta da ponte indisponível: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        let _ = std::fs::DirBuilder::new().mode(0o700).create(dir);
    }
    let temporario = dir.join(format!(
        ".{}.{}.tmp-{}",
        NOME_ARQUIVO_PONTE,
        std::process::id(),
        hex_de(&aleatorios(6)?)
    ));
    let resultado = (|| -> Result<(), String> {
        let mut opcoes = std::fs::OpenOptions::new();
        opcoes.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            opcoes.mode(0o600);
        }
        let mut arq = opcoes
            .open(&temporario)
            .map_err(|e| format!("ambitus: temporário da ponte indisponível: {e}"))?;
        let conteudo = serde_json::json!({
            "version": VERSAO_PONTE,
            "port": porta,
            "token": token,
            "pid": std::process::id(),
        })
        .to_string();
        arq.write_all(conteudo.as_bytes())
            .map_err(|e| format!("ambitus: escrita da ponte falhou: {e}"))?;
        drop(arq);
        crate::config::renomear_com_retry(&temporario, arquivo)
            .map_err(|e| format!("ambitus: renomear a ponte falhou: {e}"))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(arquivo, std::fs::Permissions::from_mode(0o600));
        }
        Ok(())
    })();
    if resultado.is_err() {
        let _ = std::fs::remove_file(&temporario);
    }
    resultado
}

/// O `removeOwnedBridge` fiel: apaga o arquivo só se ele ainda é desta ponte.
fn remover_arquivo_se_nosso(identidade: &IdentidadeAmbitus) {
    if identidade.arquivo.as_os_str().is_empty() {
        return;
    }
    let Ok(texto) = std::fs::read_to_string(&identidade.arquivo) else {
        return;
    };
    let Ok(valor) = serde_json::from_str::<Value>(&texto) else {
        return;
    };
    if valor.get("token").and_then(Value::as_str) == Some(identidade.token.as_str())
        && valor.get("port").and_then(Value::as_u64) == Some(identidade.porta as u64)
    {
        let _ = std::fs::remove_file(&identidade.arquivo);
    }
}

/// Liga o ouvinte sobre um miolo dado: porta efêmera, identidade gravada e
/// thread de aceite. Devolve a porta. O erro de arquivo não derruba a ponte
/// (a fiel sobe muda e loga; aqui quem chamou loga).
fn iniciar_com_emissores(
    interno: Arc<InternoAmbitus>,
    dir_casca: &Path,
    emissor: EmissorAmbitus,
    emissor_abort: EmissorAbortAmbitus,
    concessoes: Option<crate::concessoes::EstadoConcessoes>,
) -> Result<u16, String> {
    let ouvinte = TcpListener::bind("127.0.0.1:0")
        .map_err(|e| format!("ambitus: escutar em 127.0.0.1 falhou: {e}"))?;
    let porta = ouvinte
        .local_addr()
        .map_err(|e| format!("ambitus: porta local indisponível: {e}"))?
        .port();
    let token = base64_codificar(&aleatorios(32)?, true, true);
    let arquivo = dir_casca.join("runtime").join(NOME_ARQUIVO_PONTE);
    {
        let mut identidade = interno
            .identidade
            .lock()
            .map_err(|_| "ambitus: identidade envenenada".to_string())?;
        *identidade = IdentidadeAmbitus {
            token: token.clone(),
            porta,
            arquivo: arquivo.clone(),
        };
    }
    if let Err(erro) = escrever_arquivo_ponte(&arquivo, porta, &token) {
        diag!("[casca-ambitus] ponte no ar na porta {porta} sem arquivo de descoberta: {erro}");
    }
    std::thread::spawn(move || {
        for fluxo in ouvinte.incoming() {
            match fluxo {
                Ok(fluxo) => {
                    let interno2 = interno.clone();
                    let emissor2 = emissor.clone();
                    let abort2 = emissor_abort.clone();
                    let concessoes2 = concessoes.clone();
                    std::thread::spawn(move || atender_fluxo(fluxo, interno2, emissor2, abort2, concessoes2));
                }
                Err(_) => continue,
            }
        }
    });
    Ok(porta)
}

/// Liga a ponte de produção: emissores pelo `AppHandle` (evento ao WebView).
pub fn iniciar(
    transporte: &TransporteAmbitus,
    app: &tauri::AppHandle,
    dir_casca: &str,
    concessoes: crate::concessoes::EstadoConcessoes,
) -> Result<u16, String> {
    use tauri::Emitter;
    let app_pedido = app.clone();
    let emissor: EmissorAmbitus = Arc::new(move |pedido| {
        let _ = app_pedido.emit("casca-ambitus-request", pedido);
    });
    let app_abort = app.clone();
    let emissor_abort: EmissorAbortAmbitus = Arc::new(move |id| {
        let _ = app_abort.emit("casca-ambitus-abort", serde_json::json!({"id": id}));
    });
    iniciar_com_emissores(
        transporte.interno.clone(),
        Path::new(dir_casca),
        emissor,
        emissor_abort,
        Some(concessoes),
    )
}

/// Na saída, o arquivo desta ponte some (o `close` fiel); o processo leva o resto.
pub fn encerrar(transporte: &TransporteAmbitus) {
    if let Ok(identidade) = transporte.interno.identidade.lock() {
        remover_arquivo_se_nosso(&identidade);
    }
}

/// Completa um pedido pendente com a resposta do shim. `false` quando o
/// pedido já caiu (abortado/expirado) — o shim ignora e segue.
fn responder_pendente(interno: &InternoAmbitus, id: &str, resposta: RespostaAmbitus) -> bool {
    let remetente = interno
        .pendentes
        .lock()
        .ok()
        .and_then(|mut mapa| mapa.remove(id));
    match remetente {
        Some(remetente) => remetente.send(resposta).is_ok(),
        None => false,
    }
}

/// O WebView avisa que está escutando (ouvintes registrados e identidade
/// retirada): os pedidos segurados na fila podem ser entregues.
fn marcar_pronto(interno: &InternoAmbitus) {
    if let Ok(mut pronto) = interno.pronto.lock() {
        *pronto = true;
    }
    interno.condicao_pronto.notify_all();
}

/// Espera o aviso de pronto até `ESPERA_PRONTO`; `false` se o WebView não veio.
fn esperar_pronto(interno: &InternoAmbitus) -> bool {
    let Ok(mut pronto) = interno.pronto.lock() else {
        return false;
    };
    let inicio = Instant::now();
    while !*pronto {
        let restante = ESPERA_PRONTO.checked_sub(inicio.elapsed());
        match restante {
            Some(restante) if !restante.is_zero() => {
                pronto = match interno.condicao_pronto.wait_timeout(pronto, restante) {
                    Ok((guard, _)) => guard,
                    Err(veneno) => veneno.into_inner().0,
                };
            }
            _ => return *pronto,
        }
    }
    true
}

/// A identidade corrente para o shim conferir Host/token como a fiel.
fn identidade_corrente(interno: &InternoAmbitus) -> (String, u16) {
    match interno.identidade.lock() {
        Ok(identidade) => (identidade.token.clone(), identidade.porta),
        Err(_) => (String::new(), 0),
    }
}

/// O shim responde um pedido entregue pelo transporte.
#[tauri::command]
pub fn casca_ambitus_responder(
    transporte: tauri::State<'_, TransporteAmbitus>,
    id: String,
    status: u16,
    corpo_json: Option<Value>,
) -> bool {
    responder_pendente(
        &transporte.interno,
        &id,
        RespostaAmbitus {
            status,
            corpo_json,
        },
    )
}

/// A identidade (token/porta) que o ouvinte sorteou nesta partida.
#[tauri::command]
pub fn casca_ambitus_identidade(
    transporte: tauri::State<'_, TransporteAmbitus>,
) -> Value {
    let (token, porta) = identidade_corrente(&transporte.interno);
    serde_json::json!({"token": token, "port": porta})
}

/// O shim está escutando: libera os pedidos segurados desde a partida.
#[tauri::command]
pub fn casca_ambitus_pronto(transporte: tauri::State<'_, TransporteAmbitus>) {
    marcar_pronto(&transporte.interno);
}

/// Abre o Ambitus, sem arquivo: a página vai pela ponte quando ele perguntar.
/// `false` quando ele não está instalado.
#[tauri::command]
pub async fn casca_ambitus_lancar() -> bool {
    tauri::async_runtime::spawn_blocking(crate::abrir_so::abrir_ambitus)
        .await
        .unwrap_or(false)
}

/// Um pedido HTTP já lido do fluxo, pronto para virar evento.
struct PedidoHttpAmbitus {
    metodo: String,
    caminho: String,
    host: String,
    token: String,
    content_type: String,
    corpo: Vec<u8>,
}

/// O desfecho da espera pela resposta do shim.
enum DesfechoEsperaAmbitus {
    Resposta(RespostaAmbitus),
    ClienteCaiu,
    PrazoEsgotado,
}

/// Frase padrão de cada status que o shim pode devolver.
fn frase_status(status: u16) -> &'static str {
    match status {
        200 => "OK",
        204 => "No Content",
        400 => "Bad Request",
        403 => "Forbidden",
        404 => "Not Found",
        409 => "Conflict",
        413 => "Payload Too Large",
        500 => "Internal Server Error",
        503 => "Service Unavailable",
        504 => "Gateway Timeout",
        _ => "Status",
    }
}

/// Escreve a resposta HTTP (sempre `connection: close`, um pedido por fluxo).
fn escrever_resposta(fluxo: &TcpStream, status: u16, corpo_json: &Option<Value>) {
    let corpo = corpo_json
        .as_ref()
        .map(|valor| valor.to_string())
        .unwrap_or_default();
    let mut escrita = fluxo;
    let _ = write!(
        escrita,
        "HTTP/1.1 {status} {}\r\ncontent-length: {}\r\nconnection: close\r\n",
        frase_status(status),
        corpo.len()
    );
    if !corpo.is_empty() {
        let _ = write!(escrita, "content-type: application/json\r\n");
    }
    let _ = write!(escrita, "\r\n{corpo}");
    let _ = escrita.flush();
}

/// Lê o corpo inteiro sob o teto: `content-length` ou chunks, o que vier.
/// Devolve `None` quando o corpo passa do teto com o prefixo lido — o shim
/// recebe o prefixo (maior que cada teto de rota) e responde 413 como a fiel.
fn ler_corpo(
    leitor: &mut BufReader<TcpStream>,
    cabecalhos: &HashMap<String, String>,
) -> Option<Vec<u8>> {
    if cabecalhos
        .get("transfer-encoding")
        .is_some_and(|v| v.to_ascii_lowercase().contains("chunked"))
    {
        return ler_corpo_chunked(leitor);
    }
    let declarado: usize = cabecalhos
        .get("content-length")
        .and_then(|v| v.trim().parse().ok())
        .unwrap_or(0);
    let mut corpo = vec![0u8; declarado.min(TETO_CORPO + 1)];
    leitor.read_exact(&mut corpo).ok()?;
    Some(corpo)
}

/// Uma linha de até `TETO_CABECALHOS` bytes; `None` é erro ou linha maior. A
/// leitura vem antes do token, e uma linha sem fim encheria a memória.
fn ler_linha(leitor: &mut impl BufRead, linha: &mut String) -> Option<usize> {
    let lidos = leitor.by_ref().take(TETO_CABECALHOS as u64 + 1).read_line(linha).ok()?;
    (lidos <= TETO_CABECALHOS).then_some(lidos)
}

/// Lê um corpo `chunked` até o fim ou o teto (prefixo maior que o teto volta).
fn ler_corpo_chunked(leitor: &mut impl BufRead) -> Option<Vec<u8>> {
    let mut corpo: Vec<u8> = Vec::new();
    loop {
        let mut linha = String::new();
        ler_linha(leitor, &mut linha)?;
        let tamanho =
            usize::from_str_radix(linha.trim().split(';').next()?.trim(), 16).ok()?;
        if tamanho == 0 {
            return Some(corpo);
        }
        let fim = corpo.len().saturating_add(tamanho).min(TETO_CORPO + 1);
        let antes = corpo.len();
        corpo.resize(fim, 0);
        leitor.read_exact(&mut corpo[antes..]).ok()?;
        if corpo.len() > TETO_CORPO {
            return Some(corpo);
        }
        let mut crlf = [0u8; 2];
        leitor.read_exact(&mut crlf).ok()?;
    }
}

/// Lê um pedido HTTP do fluxo. `None` é fluxo morto ou cabeçalho ilegível.
fn ler_pedido_http(fluxo: &TcpStream) -> Option<PedidoHttpAmbitus> {
    let _ = fluxo.set_read_timeout(Some(Duration::from_secs(30)));
    let mut leitor = BufReader::new(fluxo.try_clone().ok()?);
    let mut linha_inicial = String::new();
    ler_linha(&mut leitor, &mut linha_inicial)?;
    let mut partes = linha_inicial.split_whitespace();
    let metodo = partes.next()?.to_string();
    let caminho = partes.next()?.to_string();
    let mut cabecalhos: HashMap<String, String> = HashMap::new();
    let mut total = linha_inicial.len();
    loop {
        let mut linha = String::new();
        let lidos = ler_linha(&mut leitor, &mut linha)?;
        total += lidos;
        if lidos == 0 || total > TETO_CABECALHOS {
            return None;
        }
        if linha == "\r\n" || linha == "\n" {
            break;
        }
        if let Some((nome, valor)) = linha.split_once(':') {
            cabecalhos.insert(
                nome.trim().to_ascii_lowercase(),
                valor.trim().to_string(),
            );
        }
    }
    if cabecalhos
        .get("expect")
        .is_some_and(|v| v.to_ascii_lowercase().contains("100-continue"))
    {
        let mut escrita = fluxo;
        let _ = write!(escrita, "HTTP/1.1 100 Continue\r\n\r\n");
        let _ = escrita.flush();
    }
    let corpo = ler_corpo(&mut leitor, &cabecalhos)?;
    Some(PedidoHttpAmbitus {
        metodo,
        caminho,
        host: cabecalhos.get("host").cloned().unwrap_or_default(),
        token: cabecalhos
            .get("x-summa-token")
            .cloned()
            .unwrap_or_default(),
        content_type: cabecalhos
            .get("content-type")
            .cloned()
            .unwrap_or_default(),
        corpo,
    })
}

/// O cliente ainda está do outro lado? EOF ou erro no `peek` é queda.
fn cliente_caiu(fluxo: &TcpStream) -> bool {
    let mut byte = [0u8; 1];
    match fluxo.peek(&mut byte) {
        Ok(0) => true,
        Ok(_) => false,
        Err(erro) if erro.kind() == std::io::ErrorKind::WouldBlock => false,
        Err(_) => true,
    }
}

/// Espera a resposta do shim sondando a queda do cliente (o `onClose` fiel).
fn esperar_resposta(
    fluxo: &TcpStream,
    receptor: Receiver<RespostaAmbitus>,
    prazo: Duration,
) -> DesfechoEsperaAmbitus {
    let _ = fluxo.set_nonblocking(true);
    let inicio = Instant::now();
    let desfecho = loop {
        match receptor.recv_timeout(Duration::from_millis(100)) {
            Ok(resposta) => break DesfechoEsperaAmbitus::Resposta(resposta),
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {
                if cliente_caiu(fluxo) {
                    break DesfechoEsperaAmbitus::ClienteCaiu;
                }
                if inicio.elapsed() >= prazo {
                    break DesfechoEsperaAmbitus::PrazoEsgotado;
                }
            }
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => {
                break DesfechoEsperaAmbitus::ClienteCaiu;
            }
        }
    };
    let _ = fluxo.set_nonblocking(false);
    desfecho
}

/* A concessão de `.xopp` da ponte nasce no host, não no renderer: só um
   pedido autenticado como a rota fiel e com o mesmo JSON válido pode entrar
   na allowlist. O shim repete a validação completa antes de usar a página. */
fn token_confere_ambitus(dado: &str, esperado: &str) -> bool {
    let (a, b) = (dado.as_bytes(), esperado.as_bytes());
    if a.len() != b.len() || b.is_empty() {
        return false;
    }
    a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

fn rota_ambitus(caminho: &str) -> &str {
    caminho.split(['?', '#']).next().unwrap_or("")
}

fn caminho_xopp_ambitus_valido(caminho: &str) -> bool {
    let bytes = caminho.as_bytes();
    let windows = bytes.len() >= 3
        && bytes[0].is_ascii_alphabetic()
        && bytes[1] == b':'
        && matches!(bytes[2], b'/' | b'\\');
    caminho.len() <= 4096
        && (caminho.starts_with('/') || windows)
        && caminho.to_ascii_lowercase().ends_with(".xopp")
        && !caminho.bytes().any(|b| matches!(b, 0 | b'\r' | b'\n'))
}

fn pagina_ambitus_valida(valor: Option<&Value>) -> bool {
    valor
        .and_then(Value::as_f64)
        .is_some_and(|pagina| pagina.is_finite() && pagina.fract() == 0.0 && (1.0..=100_000.0).contains(&pagina))
}

fn base64_padrao_estrito(texto: &str) -> bool {
    if texto.is_empty() || texto.len() % 4 != 0 {
        return false;
    }
    let primeiro_pad = texto.bytes().position(|b| b == b'=');
    let corpo_ok = texto
        .bytes()
        .take(primeiro_pad.unwrap_or(texto.len()))
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'+' | b'/'));
    let padding_ok = primeiro_pad.is_none_or(|pos| {
        texto.len() - pos <= 2 && texto.bytes().skip(pos).all(|b| b == b'=')
    });
    corpo_ok && padding_ok
}

fn png_base64_ambitus_valido(valor: Option<&Value>) -> bool {
    const ASSINATURA_PNG: &[u8] = b"\x89PNG\r\n\x1a\n";
    let Some(texto) = valor.and_then(Value::as_str).filter(|s| base64_padrao_estrito(s)) else {
        return false;
    };
    let Ok(bytes) = crate::estudo::base64_decodificar(texto) else {
        return false;
    };
    bytes.len() <= 8 * 1024 * 1024 && bytes.starts_with(ASSINATURA_PNG)
}

fn recorte_ambitus_valido(valor: Option<&Value>, tem_png: bool) -> bool {
    let Some(valor) = valor else {
        return true;
    };
    let Some(obj) = valor.as_object().filter(|_| tem_png) else {
        return false;
    };
    let numero = |nome: &str| obj.get(nome).and_then(Value::as_f64).filter(|n| n.is_finite());
    match (numero("x"), numero("y"), numero("largura"), numero("altura")) {
        (Some(x), Some(y), Some(largura), Some(altura)) => {
            x >= 0.0 && y >= 0.0 && largura > 0.0 && altura > 0.0
        }
        _ => false,
    }
}

fn pedido_ambitus_autenticado(pedido: &PedidoHttpAmbitus, interno: &InternoAmbitus) -> bool {
    let (token, porta) = identidade_corrente(interno);
    let host_ok = pedido.host == format!("127.0.0.1:{porta}") || pedido.host == format!("localhost:{porta}");
    host_ok && token_confere_ambitus(&pedido.token, &token)
}

fn json_pagina_ambitus(corpo: &[u8]) -> Option<serde_json::Map<String, Value>> {
    if corpo.len() > TETO_CORPO {
        return None;
    }
    serde_json::from_slice::<Value>(corpo).ok()?.as_object().cloned()
}

fn conceder_xopp_do_json_pagina(
    obj: &serde_json::Map<String, Value>,
    png_obrigatorio: bool,
    concessoes: &crate::concessoes::EstadoConcessoes,
) {
    if !pagina_ambitus_valida(obj.get("pagina")) {
        return;
    }
    let png = obj.get("png");
    let png_ok = png_base64_ambitus_valido(png);
    if png_obrigatorio && !png_ok {
        return;
    }
    if png.is_some() && !png_ok {
        return;
    }
    if !recorte_ambitus_valido(obj.get("recorte"), png_ok) {
        return;
    }
    let Some(caminho) = obj.get("caminho").and_then(Value::as_str) else {
        return;
    };
    if caminho_xopp_ambitus_valido(caminho) {
        concessoes.conceder_xopp(caminho);
    }
}

fn conceder_xopp_de_pedido_ambitus(
    pedido: &PedidoHttpAmbitus,
    interno: &InternoAmbitus,
    concessoes: &crate::concessoes::EstadoConcessoes,
) {
    if !pedido_ambitus_autenticado(pedido, interno)
        || pedido.metodo != "POST"
        || !(pedido.content_type == "application/json" || pedido.content_type.starts_with("application/json;"))
    {
        return;
    }
    let rota = rota_ambitus(&pedido.caminho);
    if rota != "/mandar-pagina" && rota != "/pagina-atual" {
        return;
    }
    let Some(obj) = json_pagina_ambitus(&pedido.corpo) else {
        return;
    };
    if rota == "/pagina-atual" {
        let id_ok = obj
            .get("pedido")
            .and_then(Value::as_str)
            .is_some_and(|id| (8..=64).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase()));
        if !id_ok || obj.get("erro").is_some() {
            return;
        }
    }
    conceder_xopp_do_json_pagina(&obj, rota == "/pagina-atual", concessoes);
}

/// Atende um fluxo: lê, entrega ao shim, espera e escreve a resposta.
fn atender_fluxo(
    fluxo: TcpStream,
    interno: Arc<InternoAmbitus>,
    emissor: EmissorAmbitus,
    emissor_abort: EmissorAbortAmbitus,
    concessoes: Option<crate::concessoes::EstadoConcessoes>,
) {
    let Some(mut pedido) = ler_pedido_http(&fluxo) else {
        return;
    };
    /* A janela responde a recusa; sem o token, o corpo nem sai daqui. */
    if !pedido_ambitus_autenticado(&pedido, &interno) {
        pedido.corpo.clear();
    }
    if let Some(concessoes) = concessoes.as_ref() {
        conceder_xopp_de_pedido_ambitus(&pedido, &interno, concessoes);
    }
    let id = hex_de(&aleatorios(16).unwrap_or_default());
    let (remetente, receptor) = channel();
    if let Ok(mut pendentes) = interno.pendentes.lock() {
        pendentes.insert(id.clone(), remetente);
    }
    if !esperar_pronto(&interno) {
        if let Ok(mut pendentes) = interno.pendentes.lock() {
            pendentes.remove(&id);
        }
        escrever_resposta(
            &fluxo,
            503,
            &Some(serde_json::json!({"reason": "closed"})),
        );
        return;
    }
    emissor(PedidoEventoAmbitus {
        corpo_base64: base64_codificar(&pedido.corpo, false, false),
        id: id.clone(),
        metodo: pedido.metodo.clone(),
        caminho: pedido.caminho.clone(),
        host: pedido.host.clone(),
        token: pedido.token.clone(),
        content_type: pedido.content_type.clone(),
    });
    let prazo = if pedido.metodo == "GET" && pedido.caminho.starts_with("/pedido-pagina") {
        PRAZO_POLL
    } else {
        PRAZO_GERAL
    };
    match esperar_resposta(&fluxo, receptor, prazo) {
        DesfechoEsperaAmbitus::Resposta(resposta) => {
            escrever_resposta(&fluxo, resposta.status, &resposta.corpo_json);
        }
        DesfechoEsperaAmbitus::ClienteCaiu => {
            if let Ok(mut pendentes) = interno.pendentes.lock() {
                pendentes.remove(&id);
            }
            emissor_abort(&id);
        }
        DesfechoEsperaAmbitus::PrazoEsgotado => {
            if let Ok(mut pendentes) = interno.pendentes.lock() {
                pendentes.remove(&id);
            }
            if prazo == PRAZO_POLL {
                escrever_resposta(&fluxo, 204, &None);
            } else {
                escrever_resposta(
                    &fluxo,
                    504,
                    &Some(serde_json::json!({"reason": "timeout"})),
                );
            }
        }
    }
}

#[cfg(test)]
#[path = "ambitus_testes.rs"]
mod testes;
