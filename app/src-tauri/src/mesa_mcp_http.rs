//! Servidor MCP `mesa` em processo por HTTP Streamable (127.0.0.1).
//!
//! Substitui o processo filho Node/Bun por conversa (13–25 MB cada) por um único
//! ouvinte loopback dentro do processo Rust, sem dependência nova. O caminho
//! `local` (`mesa-mcp.mjs`) continua como reserva automática se o servidor não
//! conseguir subir.
//!
//! Segurança de borda:
//! - Escuta exclusivamente em `127.0.0.1:0` (porta efêmera).
//! - Exige `Host` exatamente `127.0.0.1:<porta>` ou `localhost:<porta>` (403).
//! - Recusa qualquer cabeçalho `Origin` (403 — bloqueia CSRF de navegadores).
//! - Exige `X-Summa-Mcp-Token` aleatório de 256 bits por conversa, conferido em
//!   tempo constante (401); a sessão dona (`conversa`, `papel`, `livro`,
//!   `ingles`) é carimbada pelo Rust a partir do token.
//! - Teto de cabeçalhos (64 KiB -> 431), teto de corpo (16 MiB -> 413), suporte
//!   a `Transfer-Encoding: chunked` com o mesmo teto, rejeição de contrabando
//!   (`Content-Length` + `Transfer-Encoding` juntos -> 400), prazos de leitura
//!   total (15 s -> 408) e escrita (30 s), e teto de conexões simultâneas (64).

use std::collections::{HashMap, VecDeque};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use tauri::AppHandle;

use crate::mesa::{ErroDespachoMesa, EstadoMesa};
use crate::mesa_mcp::Papel;

/// Cabeçalho com o segredo aleatório por conversa.
pub(crate) const CABECALHO_TOKEN_MCP: &str = "X-Summa-Mcp-Token";

/// Caminho fixo do endpoint MCP Streamable HTTP.
pub(crate) const CAMINHO_MCP: &str = "/mcp";

/// Texto fiel de `CARTAO_MOSTRADO` (`mesa-guias.mjs:315`) para delegação à
/// janela solta do chat lateral.
const CARTAO_MOSTRADO: &str = "Mostrado ao aluno. Encerre sua resposta; o resultado chega na próxima mensagem quando ele concluir.";

/// Tetos e prazos do servidor HTTP MCP.
const TETO_CABECA_MCP: usize = 64 * 1024;
const TETO_CORPO_MCP: usize = 16 * 1024 * 1024;
const PRAZO_LEITURA_HTTP: Duration = Duration::from_secs(15);
const PRAZO_ESCRITA_HTTP: Duration = Duration::from_secs(30);
const PRAZO_LISTA_MCP: Duration = Duration::from_secs(15);
const PRAZO_CARTAO_DELEGADO: Duration = Duration::from_secs(15);
const MAX_CONEXOES_SIMULTANEAS: usize = 64;
const MAX_SESSOES_MCP: usize = 256;

/// Papel persistido da conversa dona de um token MCP.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum PapelDono {
    Principal,
    Lateral,
    Livro(String),
}

impl PapelDono {
    pub(crate) fn de_papel(papel: Papel<'_>) -> Self {
        match papel {
            Papel::Principal => Self::Principal,
            Papel::Lateral => Self::Lateral,
            Papel::Livro(id) => Self::Livro(id.to_string()),
        }
    }

    pub(crate) fn nome(&self) -> &'static str {
        match self {
            Self::Principal => "principal",
            Self::Lateral => "lateral",
            Self::Livro(_) => "livro",
        }
    }

    pub(crate) fn livro_id(&self) -> Option<&str> {
        match self {
            Self::Livro(id) => Some(id.as_str()),
            _ => None,
        }
    }
}

/// Sessão MCP isolada por conversa.
#[derive(Debug, Clone)]
pub(crate) struct SessaoMcp {
    pub pasta: String,
    pub conversa: String,
    pub papel: PapelDono,
    pub ingles: bool,
    pub sessao_http_id: String,
}

/// Lista branca de ferramentas por papel — idêntica ao `mesaTools` de
/// `mesa-mcp.mjs`, aplicada aqui no Rust antes de despachar à janela.
pub(crate) fn ferramenta_permitida(papel: &PapelDono, nome: &str) -> bool {
    match papel {
        PapelDono::Principal => matches!(
            nome,
            "calcular"
                | "conferir_conta"
                | "quiz"
                | "perguntar"
                | "geogebra"
                | "previsualizar_atividade"
                | "criar_atividade"
                | "criar_peca"
                | "ver_peca"
                | "ver_figura"
                | "propor_revisao"
                | "ler_pdf"
                | "buscar_material"
                | "listar_materiais"
                | "ver_progresso"
                | "ler_caderno"
                | "criar_pdf"
                | "salvar_nota"
        ),
        PapelDono::Lateral => matches!(
            nome,
            "calcular"
                | "ler_pdf"
                | "buscar_material"
                | "listar_materiais"
                | "ler_caderno"
                | "quiz"
                | "perguntar"
        ),
        PapelDono::Livro(_) => matches!(
            nome,
            "calcular" | "conferir_conta" | "ler_livro" | "ver_figura"
        ),
    }
}

/// Prazo de execução por ferramenta (espelha `mesa.rs` + `mesa-mcp.mjs`).
pub(crate) fn prazo_da_ferramenta(nome: &str) -> Duration {
    match nome {
        "propor_revisao" => Duration::from_secs(135),
        "criar_pdf" => Duration::from_secs(65),
        "geogebra" => Duration::from_secs(45),
        "previsualizar_atividade" | "ver_peca" | "ver_figura" => Duration::from_secs(35),
        _ => Duration::from_secs(30),
    }
}

/// Despachante abstrato para executar pedidos MCP na janela (produção) ou num
/// dublê determinístico (testes Rust sem WebView).
pub(crate) trait DespachanteMcp: Send + Sync + 'static {
    fn despachar(
        &self,
        kind: &str,
        pedido: serde_json::Value,
        fluxo: &mut TcpStream,
        prazo: Duration,
    ) -> Result<serde_json::Value, ErroDespachoMesa>;
}

struct DespachanteTauri {
    app: AppHandle,
    estado: EstadoMesa,
}

impl DespachanteMcp for DespachanteTauri {
    fn despachar(
        &self,
        kind: &str,
        pedido: serde_json::Value,
        fluxo: &mut TcpStream,
        prazo: Duration,
    ) -> Result<serde_json::Value, ErroDespachoMesa> {
        self.estado.despachar_pedido(&self.app, kind, pedido, fluxo, prazo)
    }
}

struct RegistroSessoes {
    porta: Option<u16>,
    por_token: HashMap<String, SessaoMcp>,
    token_por_pasta: HashMap<String, String>,
    ordem: VecDeque<String>,
}

/// Estado compartilhado do servidor HTTP MCP em processo.
pub(crate) struct ServidorMcpHttp {
    estado: Arc<Mutex<RegistroSessoes>>,
    conexoes_ativas: Arc<AtomicUsize>,
}

impl ServidorMcpHttp {
    pub(crate) fn novo() -> Self {
        Self {
            estado: Arc::new(Mutex::new(RegistroSessoes {
                porta: None,
                por_token: HashMap::new(),
                token_por_pasta: HashMap::new(),
                ordem: VecDeque::new(),
            })),
            conexoes_ativas: Arc::new(AtomicUsize::new(0)),
        }
    }

    /// Garante o ouvinte loopback ativo e registra (ou renova) o segredo da
    /// conversa; devolve `(url, token)`.
    pub(crate) fn registrar_tauri(
        &self,
        app: &AppHandle,
        estado_mesa: EstadoMesa,
        pasta: &str,
        conversa: &str,
        papel: Papel<'_>,
        ingles: bool,
    ) -> Result<(String, String), String> {
        self.registrar_com_despachante(
            || Arc::new(DespachanteTauri { app: app.clone(), estado: estado_mesa.clone() }),
            pasta,
            conversa,
            PapelDono::de_papel(papel),
            ingles,
        )
    }

    pub(crate) fn registrar_com_despachante<D, F>(
        &self,
        criar_despachante: F,
        pasta: &str,
        conversa: &str,
        papel: PapelDono,
        ingles: bool,
    ) -> Result<(String, String), String>
    where
        D: DespachanteMcp,
        F: FnOnce() -> Arc<D>,
    {
        let token = hex_aleatorio(32).map_err(|e| {
            format!("mesa_mcp_http: falha ao gerar segredo aleatório ({e}); esperado fonte criptográfica do sistema.")
        })?;
        let sessao_http_id = format!(
            "mcp-{}",
            hex_aleatorio(16).map_err(|e| {
                format!("mesa_mcp_http: falha ao gerar id de sessão ({e}); esperado fonte criptográfica do sistema.")
            })?
        );

        let mut guarda = self.estado.lock().map_err(|_| {
            "mesa_mcp_http: trava envenenada; esperado estado íntegro do servidor HTTP MCP.".to_string()
        })?;

        let porta = if let Some(porta) = guarda.porta {
            porta
        } else {
            let ouvinte = TcpListener::bind("127.0.0.1:0").map_err(|e| {
                format!("mesa_mcp_http: falha ao abrir 127.0.0.1:0 ({e}); usando reserva local.")
            })?;
            let porta = ouvinte
                .local_addr()
                .map_err(|e| format!("mesa_mcp_http: porta efêmera ilegível ({e})."))?
                .port();
            guarda.porta = Some(porta);
            let estado_srv = Arc::clone(&self.estado);
            let ativas_srv = Arc::clone(&self.conexoes_ativas);
            let despachante: Arc<dyn DespachanteMcp> = criar_despachante();
            std::thread::Builder::new()
                .name("summa-mcp-http".to_string())
                .spawn(move || loop {
                    let Ok((fluxo, _)) = ouvinte.accept() else {
                        // Sem descritores livres o erro volta na hora: não gira em falso.
                        std::thread::sleep(Duration::from_millis(50));
                        continue;
                    };
                    let atuais = ativas_srv.fetch_add(1, Ordering::AcqRel);
                    if atuais >= MAX_CONEXOES_SIMULTANEAS {
                        ativas_srv.fetch_sub(1, Ordering::AcqRel);
                        let mut fluxo = fluxo;
                        responder_http_texto(
                            &mut fluxo,
                            503,
                            "Service Unavailable",
                            "application/json",
                            r#"{"error":"limite de conexões MCP atingido"}"#,
                            &[],
                        );
                        continue;
                    }
                    let estado_conn = Arc::clone(&estado_srv);
                    let ativas_conn = Arc::clone(&ativas_srv);
                    let desp_conn = Arc::clone(&despachante);
                    let spawned = std::thread::Builder::new()
                        .name("summa-mcp-conn".to_string())
                        .spawn(move || {
                            let _guarda = GuardaConexao(ativas_conn);
                            atender_conexao(fluxo, porta, &estado_conn, desp_conn.as_ref());
                        });
                    if spawned.is_err() {
                        ativas_srv.fetch_sub(1, Ordering::AcqRel);
                    }
                })
                .map_err(|e| {
                    guarda.porta = None;
                    format!("mesa_mcp_http: falha ao subir thread do servidor ({e}).")
                })?;
            porta
        };

        if let Some(antigo) = guarda.token_por_pasta.insert(pasta.to_string(), token.clone()) {
            guarda.por_token.remove(&antigo);
            // Cada religada renova o segredo da pasta: o velho sai da fila junto.
            guarda.ordem.retain(|t| *t != antigo);
        }
        guarda.por_token.insert(
            token.clone(),
            SessaoMcp {
                pasta: pasta.to_string(),
                conversa: conversa.to_string(),
                papel,
                ingles,
                sessao_http_id,
            },
        );
        guarda.ordem.push_back(token.clone());
        while guarda.por_token.len() > MAX_SESSOES_MCP {
            let Some(velho) = guarda.ordem.pop_front() else { break };
            if let Some(removida) = guarda.por_token.remove(&velho) {
                if guarda.token_por_pasta.get(&removida.pasta).map(String::as_str)
                    == Some(velho.as_str())
                {
                    guarda.token_por_pasta.remove(&removida.pasta);
                }
            }
        }

        Ok((format!("http://127.0.0.1:{porta}{CAMINHO_MCP}"), token))
    }

    #[cfg(test)]
    pub(crate) fn porta(&self) -> Option<u16> {
        self.estado.lock().ok().and_then(|g| g.porta)
    }

    #[cfg(test)]
    pub(crate) fn total_sessoes(&self) -> usize {
        self.estado.lock().map_or(0, |g| g.por_token.len())
    }
}

struct GuardaConexao(Arc<AtomicUsize>);
impl Drop for GuardaConexao {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::AcqRel);
    }
}

fn hex_aleatorio(tamanho_bytes: usize) -> Result<String, getrandom::Error> {
    let mut bytes = vec![0u8; tamanho_bytes];
    getrandom::fill(&mut bytes)?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

/// Comparação em tempo constante para segredos.
fn igual_tempo_constante(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff: u8 = 0;
    for (&x, &y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

fn buscar_sessao_por_token(
    estado: &Mutex<RegistroSessoes>,
    token_recebido: &str,
) -> Option<SessaoMcp> {
    if token_recebido.is_empty() {
        return None;
    }
    let guarda = estado.lock().ok()?;
    let bytes = token_recebido.as_bytes();
    let mut achada: Option<SessaoMcp> = None;
    for (chave, sessao) in &guarda.por_token {
        if igual_tempo_constante(chave.as_bytes(), bytes) {
            achada = Some(sessao.clone());
        }
    }
    achada
}

/// Confere o cabeçalho `Host`: só aceita `127.0.0.1:<porta>` ou
/// `localhost:<porta>` (bloqueia DNS rebinding).
pub(crate) fn host_permitido(host: &str, porta: u16) -> bool {
    let normal = host.trim();
    normal.eq_ignore_ascii_case(&format!("127.0.0.1:{porta}"))
        || normal.eq_ignore_ascii_case(&format!("localhost:{porta}"))
}

#[derive(Debug)]
struct CabecaHttp {
    metodo: String,
    caminho: String,
    host: Option<String>,
    hosts_multiplos: bool,
    tem_origin: bool,
    token: Option<String>,
    content_length: Option<usize>,
    content_length_invalido: bool,
    chunked: bool,
    transfer_encoding_outro: bool,
}

#[derive(Debug, PartialEq, Eq)]
enum ErroLeituraHttp {
    TempoEsgotado,
    CabecaGrandeDemais,
    CorpoGrandeDemais,
    MalFormado(&'static str),
    ConexaoFechada,
}

fn analisar_cabeca(cabeca_bytes: &[u8]) -> Result<CabecaHttp, ErroLeituraHttp> {
    let texto = std::str::from_utf8(cabeca_bytes)
        .map_err(|_| ErroLeituraHttp::MalFormado("cabeçalho HTTP não-UTF8"))?;
    let mut linhas = texto.split("\r\n");
    let primeira = linhas
        .next()
        .ok_or(ErroLeituraHttp::MalFormado("linha de pedido ausente"))?;
    let mut partes = primeira.split_whitespace();
    let metodo = partes
        .next()
        .ok_or(ErroLeituraHttp::MalFormado("método ausente"))?
        .to_string();
    let caminho_bruto = partes
        .next()
        .ok_or(ErroLeituraHttp::MalFormado("caminho ausente"))?;
    let versao = partes
        .next()
        .ok_or(ErroLeituraHttp::MalFormado("versão HTTP ausente"))?;
    if !versao.starts_with("HTTP/1.") || partes.next().is_some() {
        return Err(ErroLeituraHttp::MalFormado("versão HTTP inválida"));
    }
    let caminho = caminho_bruto.split('?').next().unwrap_or("").to_string();

    let mut host: Option<String> = None;
    let mut hosts_multiplos = false;
    let mut tem_origin = false;
    let mut token: Option<String> = None;
    let mut content_length: Option<usize> = None;
    let mut content_length_invalido = false;
    let mut chunked = false;
    let mut transfer_encoding_outro = false;

    for linha in linhas {
        if linha.is_empty() {
            continue;
        }
        let Some((nome, valor)) = linha.split_once(':') else {
            return Err(ErroLeituraHttp::MalFormado("cabeçalho sem separador"));
        };
        let nome = nome.trim();
        let valor = valor.trim();
        if nome.eq_ignore_ascii_case("host") {
            if host.is_some() {
                hosts_multiplos = true;
            } else {
                host = Some(valor.to_string());
            }
        } else if nome.eq_ignore_ascii_case("origin") {
            tem_origin = true;
        } else if nome.eq_ignore_ascii_case(CABECALHO_TOKEN_MCP) {
            token = Some(valor.to_string());
        } else if nome.eq_ignore_ascii_case("content-length") {
            match valor.parse::<usize>() {
                Ok(n) => {
                    if let Some(prev) = content_length {
                        if prev != n {
                            content_length_invalido = true;
                        }
                    } else {
                        content_length = Some(n);
                    }
                }
                Err(_) => content_length_invalido = true,
            }
        } else if nome.eq_ignore_ascii_case("transfer-encoding") {
            for item in valor.split(',') {
                let item = item.trim();
                if item.eq_ignore_ascii_case("chunked") {
                    chunked = true;
                } else if !item.is_empty() {
                    transfer_encoding_outro = true;
                }
            }
        }
    }

    Ok(CabecaHttp {
        metodo,
        caminho,
        host,
        hosts_multiplos,
        tem_origin,
        token,
        content_length,
        content_length_invalido,
        chunked,
        transfer_encoding_outro,
    })
}

fn ler_com_prazo(fluxo: &mut TcpStream, buf: &mut [u8], prazo_final: Instant) -> Result<usize, ErroLeituraHttp> {
    let agora = Instant::now();
    if agora >= prazo_final {
        return Err(ErroLeituraHttp::TempoEsgotado);
    }
    let restante = prazo_final.saturating_duration_since(agora);
    let _ = fluxo.set_read_timeout(Some(restante));
    match fluxo.read(buf) {
        Ok(n) => Ok(n),
        Err(ref e) if e.kind() == std::io::ErrorKind::Interrupted => ler_com_prazo(fluxo, buf, prazo_final),
        Err(ref e)
            if matches!(
                e.kind(),
                std::io::ErrorKind::TimedOut | std::io::ErrorKind::WouldBlock
            ) =>
        {
            Err(ErroLeituraHttp::TempoEsgotado)
        }
        Err(_) => Err(ErroLeituraHttp::ConexaoFechada),
    }
}

/// Lê somente os cabeçalhos HTTP até `\r\n\r\n`, devolvendo `(cabeca, sobra_do_corpo)`.
fn ler_cabeca_http(
    fluxo: &mut TcpStream,
    prazo_final: Instant,
) -> Result<(CabecaHttp, Vec<u8>), ErroLeituraHttp> {
    let mut cru: Vec<u8> = Vec::with_capacity(2048);
    let mut buf = [0u8; 4096];
    loop {
        if let Some(pos) = cru.windows(4).position(|w| w == b"\r\n\r\n") {
            if pos > TETO_CABECA_MCP {
                return Err(ErroLeituraHttp::CabecaGrandeDemais);
            }
            let cabeca = analisar_cabeca(&cru[..pos])?;
            let sobra = cru[pos + 4..].to_vec();
            return Ok((cabeca, sobra));
        }
        if cru.len() > TETO_CABECA_MCP {
            return Err(ErroLeituraHttp::CabecaGrandeDemais);
        }
        let n = ler_com_prazo(fluxo, &mut buf, prazo_final)?;
        if n == 0 {
            return Err(ErroLeituraHttp::ConexaoFechada);
        }
        cru.extend_from_slice(&buf[..n]);
    }
}

fn ler_corpo_fixo(
    fluxo: &mut TcpStream,
    mut inicial: Vec<u8>,
    tamanho: usize,
    prazo_final: Instant,
) -> Result<Vec<u8>, ErroLeituraHttp> {
    if tamanho > TETO_CORPO_MCP {
        return Err(ErroLeituraHttp::CorpoGrandeDemais);
    }
    if inicial.len() > tamanho {
        inicial.truncate(tamanho);
        return Ok(inicial);
    }
    inicial.reserve(tamanho.saturating_sub(inicial.len()));
    let mut buf = [0u8; 8192];
    while inicial.len() < tamanho {
        let falta = tamanho - inicial.len();
        let limite = falta.min(buf.len());
        let n = ler_com_prazo(fluxo, &mut buf[..limite], prazo_final)?;
        if n == 0 {
            return Err(ErroLeituraHttp::ConexaoFechada);
        }
        inicial.extend_from_slice(&buf[..n]);
    }
    Ok(inicial)
}

fn ler_corpo_chunked(
    fluxo: &mut TcpStream,
    mut bruto: Vec<u8>,
    prazo_final: Instant,
) -> Result<Vec<u8>, ErroLeituraHttp> {
    let mut saida: Vec<u8> = Vec::new();
    let mut cursor: usize = 0;
    let mut buf = [0u8; 8192];

    loop {
        /* Lê a linha com o tamanho em hex do próximo pedaço. */
        let fim_linha = loop {
            if let Some(rel) = bruto[cursor..].windows(2).position(|w| w == b"\r\n") {
                break cursor + rel;
            }
            if bruto.len().saturating_sub(cursor) > 1024 {
                return Err(ErroLeituraHttp::MalFormado("linha de chunk longa demais"));
            }
            let n = ler_com_prazo(fluxo, &mut buf, prazo_final)?;
            if n == 0 {
                return Err(ErroLeituraHttp::ConexaoFechada);
            }
            bruto.extend_from_slice(&buf[..n]);
        };
        let linha = std::str::from_utf8(&bruto[cursor..fim_linha])
            .map_err(|_| ErroLeituraHttp::MalFormado("tamanho de chunk inválido"))?;
        let hex = linha.split(';').next().unwrap_or("").trim();
        let tamanho = usize::from_str_radix(hex, 16)
            .map_err(|_| ErroLeituraHttp::MalFormado("tamanho de chunk não-hex"))?;
        cursor = fim_linha + 2;

        if tamanho == 0 {
            return Ok(saida);
        }
        if saida.len().saturating_add(tamanho) > TETO_CORPO_MCP {
            return Err(ErroLeituraHttp::CorpoGrandeDemais);
        }
        let fim_dados = cursor
            .checked_add(tamanho)
            .and_then(|v| v.checked_add(2))
            .ok_or(ErroLeituraHttp::CorpoGrandeDemais)?;
        while bruto.len() < fim_dados {
            let n = ler_com_prazo(fluxo, &mut buf, prazo_final)?;
            if n == 0 {
                return Err(ErroLeituraHttp::ConexaoFechada);
            }
            bruto.extend_from_slice(&buf[..n]);
        }
        if &bruto[cursor + tamanho..cursor + tamanho + 2] != b"\r\n" {
            return Err(ErroLeituraHttp::MalFormado("chunk sem CRLF final"));
        }
        saida.extend_from_slice(&bruto[cursor..cursor + tamanho]);
        cursor = fim_dados;
        /* Compacta o buffer para não reter bytes já decodificados. */
        if cursor > 65536 {
            bruto.drain(..cursor);
            cursor = 0;
        }
    }
}

fn responder_http_texto(
    fluxo: &mut TcpStream,
    status: u16,
    razao: &str,
    content_type: &str,
    corpo: &str,
    cabecalhos_extras: &[(&str, &str)],
) {
    let _ = fluxo.set_nonblocking(false);
    let _ = fluxo.set_write_timeout(Some(PRAZO_ESCRITA_HTTP));
    let mut cabeca = format!("HTTP/1.1 {status} {razao}\r\n");
    if !content_type.is_empty() {
        cabeca.push_str(&format!("Content-Type: {content_type}\r\n"));
    }
    for (nome, valor) in cabecalhos_extras {
        cabeca.push_str(&format!("{nome}: {valor}\r\n"));
    }
    cabeca.push_str("Cache-Control: no-store\r\n");
    cabeca.push_str(&format!(
        "Content-Length: {}\r\nConnection: close\r\n\r\n",
        corpo.len()
    ));

    for fatia in [cabeca.as_bytes(), corpo.as_bytes()] {
        let mut resto = fatia;
        while !resto.is_empty() {
            match fluxo.write(resto) {
                Ok(0) => return,
                Ok(n) => resto = &resto[n..],
                Err(ref e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
                Err(_) => return,
            }
        }
    }
}

fn resposta_jsonrpc_ok(id: &serde_json::Value, result: serde_json::Value) -> serde_json::Value {
    serde_json::json!({
        "jsonrpc": "2.0",
        "id": id,
        "result": result,
    })
}

fn resposta_jsonrpc_erro(
    id: &serde_json::Value,
    code: i64,
    message: impl Into<String>,
) -> serde_json::Value {
    serde_json::json!({
        "jsonrpc": "2.0",
        "id": id,
        "error": {
            "code": code,
            "message": message.into(),
        }
    })
}

fn erro_ferramenta_mcp(mensagem: &str) -> serde_json::Value {
    serde_json::json!({
        "content": [{"type": "text", "text": mensagem}],
        "isError": true,
    })
}

fn despachar_cartao_delegado(
    sessao: &SessaoMcp,
    delegado: &serde_json::Value,
    fluxo: &mut TcpStream,
    despachante: &dyn DespachanteMcp,
) -> Option<serde_json::Value> {
    let card_kind = delegado
        .get("cardKind")
        .and_then(|v| v.as_str())
        .unwrap_or("quiz");
    let mut pedido = serde_json::Map::new();
    if let Some(obj) = delegado.get("corpo").and_then(|v| v.as_object()) {
        for (k, v) in obj {
            pedido.insert(k.clone(), v.clone());
        }
    }
    pedido.insert("cardKind".to_string(), serde_json::json!(card_kind));
    pedido.insert("conversa".to_string(), serde_json::json!(&sessao.conversa));

    match despachante.despachar(
        "card",
        serde_json::Value::Object(pedido),
        fluxo,
        PRAZO_CARTAO_DELEGADO,
    ) {
        Ok(dados) => {
            if dados.get("shown").and_then(|v| v.as_bool()) == Some(true) {
                let id = dados
                    .get("id")
                    .and_then(|v| v.as_str())
                    .unwrap_or("");
                Some(serde_json::json!({
                    "content": [{"type": "text", "text": CARTAO_MOSTRADO}],
                    "details": {"cardId": id},
                }))
            } else {
                let erro = dados
                    .get("error")
                    .and_then(|v| v.as_str())
                    .unwrap_or("A Mesa não confirmou o cartão.");
                Some(erro_ferramenta_mcp(erro))
            }
        }
        Err(ErroDespachoMesa::ClienteCaiu) => None,
        Err(ErroDespachoMesa::PrazoEsgotado) => {
            Some(erro_ferramenta_mcp("O Summa não respondeu a tempo. Tente de novo."))
        }
        Err(ErroDespachoMesa::Desconectado) => {
            Some(erro_ferramenta_mcp("A janela do Summa desconectou antes de responder."))
        }
        Err(ErroDespachoMesa::Interno(erro)) => Some(erro_ferramenta_mcp(&erro)),
    }
}

/// Trata uma mensagem JSON-RPC 2.0 individual.
/// Devolve:
/// - `Ok(Some((resp, incluir_sessao)))`: resposta JSON-RPC pronta
/// - `Ok(None)`: notificação (sem resposta)
/// - `Err(())`: o cliente fechou o socket durante a espera (nada a responder)
fn tratar_mensagem_jsonrpc(
    msg: &serde_json::Value,
    sessao: &SessaoMcp,
    fluxo: &mut TcpStream,
    despachante: &dyn DespachanteMcp,
) -> Result<Option<(serde_json::Value, bool)>, ()> {
    let Some(obj) = msg.as_object() else {
        return Ok(Some((
            resposta_jsonrpc_erro(&serde_json::Value::Null, -32600, "invalid request"),
            false,
        )));
    };
    let method = obj.get("method").and_then(|v| v.as_str()).unwrap_or("");
    let tem_id = obj.contains_key("id");
    if !tem_id || method.starts_with("notifications/") {
        return Ok(None);
    }
    let id = obj.get("id").cloned().unwrap_or(serde_json::Value::Null);
    let params = obj.get("params");

    match method {
        "initialize" => {
            let versao = params
                .and_then(|p| p.get("protocolVersion"))
                .and_then(|v| v.as_str())
                .filter(|v| !v.is_empty())
                .unwrap_or("2024-11-05");
            Ok(Some((
                resposta_jsonrpc_ok(
                    &id,
                    serde_json::json!({
                        "protocolVersion": versao,
                        "capabilities": {"tools": {}},
                        "serverInfo": {"name": "mesa", "version": "1"},
                    }),
                ),
                true,
            )))
        }
        "ping" => Ok(Some((resposta_jsonrpc_ok(&id, serde_json::json!({})), false))),
        "tools/list" => {
            let pedido = serde_json::json!({
                "papel": sessao.papel.nome(),
                "ingles": sessao.ingles,
                "conversa": &sessao.conversa,
            });
            match despachante.despachar("mcp-tools-list", pedido, fluxo, PRAZO_LISTA_MCP) {
                Ok(resposta) => {
                    if let Some(tools) = resposta.get("tools") {
                        Ok(Some((
                            resposta_jsonrpc_ok(&id, serde_json::json!({"tools": tools})),
                            false,
                        )))
                    } else {
                        let msg = resposta
                            .get("error")
                            .and_then(|v| v.as_str())
                            .unwrap_or("não foi possível listar as ferramentas");
                        Ok(Some((resposta_jsonrpc_erro(&id, -32603, msg), false)))
                    }
                }
                Err(ErroDespachoMesa::ClienteCaiu) => Err(()),
                Err(ErroDespachoMesa::PrazoEsgotado) => Ok(Some((
                    resposta_jsonrpc_erro(&id, -32603, "tempo esgotado ao listar ferramentas"),
                    false,
                ))),
                Err(ErroDespachoMesa::Desconectado) => Ok(Some((
                    resposta_jsonrpc_erro(&id, -32603, "janela desconectada ao listar ferramentas"),
                    false,
                ))),
                Err(ErroDespachoMesa::Interno(erro)) => {
                    Ok(Some((resposta_jsonrpc_erro(&id, -32603, erro), false)))
                }
            }
        }
        "tools/call" => {
            let nome = params
                .and_then(|p| p.get("name"))
                .and_then(|v| v.as_str())
                .unwrap_or("");
            if !ferramenta_permitida(&sessao.papel, nome) {
                return Ok(Some((
                    resposta_jsonrpc_erro(&id, -32602, format!("unknown tool: {nome}")),
                    false,
                )));
            }
            let argumentos = params
                .and_then(|p| p.get("arguments"))
                .cloned()
                .unwrap_or_else(|| serde_json::json!({}));
            let pedido = serde_json::json!({
                "conversa": &sessao.conversa,
                "papel": sessao.papel.nome(),
                "livro": sessao.papel.livro_id(),
                "ingles": sessao.ingles,
                "sessaoMcp": &sessao.sessao_http_id,
                "tool": nome,
                "arguments": argumentos,
            });
            match despachante.despachar("mcp-tool-call", pedido, fluxo, prazo_da_ferramenta(nome)) {
                Ok(resposta) => {
                    if let Some(delegado) = resposta.get("__delegarCartao") {
                        let Some(resultado_cartao) =
                            despachar_cartao_delegado(sessao, delegado, fluxo, despachante)
                        else {
                            return Err(());
                        };
                        return Ok(Some((resposta_jsonrpc_ok(&id, resultado_cartao), false)));
                    }
                    if resposta.get("content").is_some() {
                        Ok(Some((resposta_jsonrpc_ok(&id, resposta), false)))
                    } else if let Some(erro) = resposta.get("error").and_then(|v| v.as_str()) {
                        Ok(Some((
                            resposta_jsonrpc_ok(&id, erro_ferramenta_mcp(erro)),
                            false,
                        )))
                    } else {
                        Ok(Some((resposta_jsonrpc_ok(&id, resposta), false)))
                    }
                }
                Err(ErroDespachoMesa::ClienteCaiu) => Err(()),
                Err(ErroDespachoMesa::PrazoEsgotado) => Ok(Some((
                    resposta_jsonrpc_ok(
                        &id,
                        erro_ferramenta_mcp("O Summa não respondeu a tempo. Tente de novo."),
                    ),
                    false,
                ))),
                Err(ErroDespachoMesa::Desconectado) => Ok(Some((
                    resposta_jsonrpc_ok(
                        &id,
                        erro_ferramenta_mcp("A janela do Summa desconectou antes de responder."),
                    ),
                    false,
                ))),
                Err(ErroDespachoMesa::Interno(erro)) => Ok(Some((
                    resposta_jsonrpc_ok(&id, erro_ferramenta_mcp(&erro)),
                    false,
                ))),
            }
        }
        _ => Ok(Some((
            resposta_jsonrpc_erro(&id, -32601, format!("method not found: {method}")),
            false,
        ))),
    }
}

fn atender_conexao(
    mut fluxo: TcpStream,
    porta: u16,
    estado: &Mutex<RegistroSessoes>,
    despachante: &dyn DespachanteMcp,
) {
    let prazo_final = Instant::now() + PRAZO_LEITURA_HTTP;
    let (cabeca, sobra) = match ler_cabeca_http(&mut fluxo, prazo_final) {
        Ok(par) => par,
        Err(ErroLeituraHttp::TempoEsgotado) => {
            responder_http_texto(
                &mut fluxo,
                408,
                "Request Timeout",
                "application/json",
                r#"{"error":"tempo esgotado lendo pedido MCP"}"#,
                &[],
            );
            return;
        }
        Err(ErroLeituraHttp::CabecaGrandeDemais) => {
            responder_http_texto(
                &mut fluxo,
                431,
                "Request Header Fields Too Large",
                "application/json",
                r#"{"error":"cabeçalhos HTTP excedem o limite"}"#,
                &[],
            );
            return;
        }
        Err(ErroLeituraHttp::MalFormado(_)) => {
            responder_http_texto(
                &mut fluxo,
                400,
                "Bad Request",
                "application/json",
                r#"{"error":"pedido HTTP malformado"}"#,
                &[],
            );
            return;
        }
        Err(ErroLeituraHttp::CorpoGrandeDemais) => {
            responder_http_texto(
                &mut fluxo,
                413,
                "Payload Too Large",
                "application/json",
                r#"{"error":"corpo excede o limite"}"#,
                &[],
            );
            return;
        }
        Err(ErroLeituraHttp::ConexaoFechada) => return,
    };

    /* 1) Conferência de Host (bloqueia DNS rebinding). */
    if cabeca.hosts_multiplos {
        responder_http_texto(
            &mut fluxo,
            400,
            "Bad Request",
            "application/json",
            r#"{"error":"múltiplos cabeçalhos Host"}"#,
            &[],
        );
        return;
    }
    let Some(ref host) = cabeca.host else {
        responder_http_texto(
            &mut fluxo,
            403,
            "Forbidden",
            "application/json",
            r#"{"error":"Host ausente"}"#,
            &[],
        );
        return;
    };
    if !host_permitido(host, porta) {
        responder_http_texto(
            &mut fluxo,
            403,
            "Forbidden",
            "application/json",
            r#"{"error":"Host fora do loopback autorizado"}"#,
            &[],
        );
        return;
    }

    /* 2) Recusa qualquer Origin (cliente MCP é processo local, nunca página web). */
    if cabeca.tem_origin {
        responder_http_texto(
            &mut fluxo,
            403,
            "Forbidden",
            "application/json",
            r#"{"error":"Origin não permitido no servidor MCP local"}"#,
            &[],
        );
        return;
    }

    /* 3) Conferência do segredo aleatório da conversa em tempo constante. */
    let Some(sessao) = cabeca
        .token
        .as_deref()
        .and_then(|tok| buscar_sessao_por_token(estado, tok))
    else {
        responder_http_texto(
            &mut fluxo,
            401,
            "Unauthorized",
            "application/json",
            r#"{"error":"token MCP ausente ou recusado"}"#,
            &[],
        );
        return;
    };

    /* 4) Caminho exato `/mcp`. */
    if cabeca.caminho != CAMINHO_MCP {
        responder_http_texto(
            &mut fluxo,
            404,
            "Not Found",
            "application/json",
            r#"{"error":"caminho fora do endpoint MCP"}"#,
            &[],
        );
        return;
    }

    /* 5) Métodos do MCP Streamable HTTP: POST (JSON-RPC), DELETE (encerrar
       sessão), GET (405 — sem canal SSE avulso, conforme especificação). */
    match cabeca.metodo.as_str() {
        "GET" => {
            responder_http_texto(
                &mut fluxo,
                405,
                "Method Not Allowed",
                "application/json",
                r#"{"error":"SSE GET não oferecido; use POST /mcp"}"#,
                &[("Allow", "POST, DELETE")],
            );
            return;
        }
        "DELETE" => {
            responder_http_texto(&mut fluxo, 200, "OK", "", "", &[]);
            return;
        }
        "POST" => {}
        _ => {
            responder_http_texto(
                &mut fluxo,
                405,
                "Method Not Allowed",
                "application/json",
                r#"{"error":"método HTTP não permitido"}"#,
                &[("Allow", "POST, DELETE")],
            );
            return;
        }
    }

    /* 6) Validação de framing e leitura do corpo com teto e prazo. */
    if cabeca.content_length_invalido
        || cabeca.transfer_encoding_outro
        || (cabeca.chunked && cabeca.content_length.is_some())
    {
        responder_http_texto(
            &mut fluxo,
            400,
            "Bad Request",
            "application/json",
            r#"{"error":"enquadramento de corpo HTTP inválido"}"#,
            &[],
        );
        return;
    }
    let corpo_bytes = if cabeca.chunked {
        ler_corpo_chunked(&mut fluxo, sobra, prazo_final)
    } else {
        ler_corpo_fixo(&mut fluxo, sobra, cabeca.content_length.unwrap_or(0), prazo_final)
    };
    let corpo_bytes = match corpo_bytes {
        Ok(bytes) => bytes,
        Err(ErroLeituraHttp::CorpoGrandeDemais) => {
            responder_http_texto(
                &mut fluxo,
                413,
                "Payload Too Large",
                "application/json",
                r#"{"error":"corpo excede o limite de 16 MiB"}"#,
                &[],
            );
            return;
        }
        Err(ErroLeituraHttp::TempoEsgotado) => {
            responder_http_texto(
                &mut fluxo,
                408,
                "Request Timeout",
                "application/json",
                r#"{"error":"tempo esgotado lendo corpo do pedido"}"#,
                &[],
            );
            return;
        }
        Err(ErroLeituraHttp::MalFormado(_)) => {
            responder_http_texto(
                &mut fluxo,
                400,
                "Bad Request",
                "application/json",
                r#"{"error":"corpo chunked malformado"}"#,
                &[],
            );
            return;
        }
        Err(_) => return,
    };

    /* 7) Interpretação JSON-RPC 2.0 (mensagem única ou lote). */
    let valor: serde_json::Value = match serde_json::from_slice(&corpo_bytes) {
        Ok(v) => v,
        Err(_) => {
            let erro = resposta_jsonrpc_erro(&serde_json::Value::Null, -32700, "parse error");
            responder_http_texto(
                &mut fluxo,
                400,
                "Bad Request",
                "application/json",
                &erro.to_string(),
                &[],
            );
            return;
        }
    };

    if let Some(lista) = valor.as_array() {
        if lista.is_empty() {
            let erro = resposta_jsonrpc_erro(&serde_json::Value::Null, -32600, "empty batch");
            responder_http_texto(
                &mut fluxo,
                400,
                "Bad Request",
                "application/json",
                &erro.to_string(),
                &[],
            );
            return;
        }
        let mut respostas = Vec::new();
        let mut incluir_sessao = false;
        for item in lista {
            match tratar_mensagem_jsonrpc(item, &sessao, &mut fluxo, despachante) {
                Ok(Some((resp, init))) => {
                    respostas.push(resp);
                    incluir_sessao |= init;
                }
                Ok(None) => {}
                Err(()) => return,
            }
        }
        if respostas.is_empty() {
            responder_http_texto(&mut fluxo, 202, "Accepted", "", "", &[]);
            return;
        }
        let extras: Vec<(&str, &str)> = if incluir_sessao {
            vec![("Mcp-Session-Id", sessao.sessao_http_id.as_str())]
        } else {
            vec![]
        };
        let texto = serde_json::Value::Array(respostas).to_string();
        responder_http_texto(&mut fluxo, 200, "OK", "application/json", &texto, &extras);
        return;
    }

    match tratar_mensagem_jsonrpc(&valor, &sessao, &mut fluxo, despachante) {
        Ok(Some((resp, incluir_sessao))) => {
            let extras: Vec<(&str, &str)> = if incluir_sessao {
                vec![("Mcp-Session-Id", sessao.sessao_http_id.as_str())]
            } else {
                vec![]
            };
            responder_http_texto(
                &mut fluxo,
                200,
                "OK",
                "application/json",
                &resp.to_string(),
                &extras,
            );
        }
        Ok(None) => {
            responder_http_texto(&mut fluxo, 202, "Accepted", "", "", &[]);
        }
        Err(()) => {}
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    struct DespachanteFake {
        recebidos: Mutex<Vec<(String, serde_json::Value)>>,
        responder: Box<dyn Fn(&str, &serde_json::Value) -> Result<serde_json::Value, ErroDespachoMesa> + Send + Sync>,
    }

    impl DespachanteFake {
        fn novo(
            responder: impl Fn(&str, &serde_json::Value) -> Result<serde_json::Value, ErroDespachoMesa> + Send + Sync + 'static,
        ) -> Arc<Self> {
            Arc::new(Self {
                recebidos: Mutex::new(Vec::new()),
                responder: Box::new(responder),
            })
        }
    }

    impl DespachanteMcp for DespachanteFake {
        fn despachar(
            &self,
            kind: &str,
            pedido: serde_json::Value,
            _fluxo: &mut TcpStream,
            _prazo: Duration,
        ) -> Result<serde_json::Value, ErroDespachoMesa> {
            self.recebidos.lock().unwrap().push((kind.to_string(), pedido.clone()));
            (self.responder)(kind, &pedido)
        }
    }

    fn enviar_http_cru(porta: u16, cru: &[u8]) -> (u16, HashMap<String, String>, String) {
        let mut s = TcpStream::connect(("127.0.0.1", porta)).unwrap();
        s.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        s.write_all(cru).unwrap();
        let mut resposta = Vec::new();
        let _ = s.read_to_end(&mut resposta);
        let texto = String::from_utf8_lossy(&resposta).into_owned();
        let (cabeca, corpo) = texto.split_once("\r\n\r\n").expect(&texto);
        let mut linhas = cabeca.split("\r\n");
        let status: u16 = linhas
            .next()
            .unwrap()
            .split_whitespace()
            .nth(1)
            .unwrap()
            .parse()
            .unwrap();
        let mut headers = HashMap::new();
        for linha in linhas {
            if let Some((k, v)) = linha.split_once(':') {
                headers.insert(k.trim().to_ascii_lowercase(), v.trim().to_string());
            }
        }
        (status, headers, corpo.to_string())
    }

    fn post_mcp(porta: u16, host: &str, token: Option<&str>, origin: Option<&str>, corpo: &str) -> (u16, HashMap<String, String>, String) {
        let mut req = format!(
            "POST /mcp HTTP/1.1\r\nHost: {host}\r\nContent-Type: application/json\r\nContent-Length: {}\r\n",
            corpo.len()
        );
        if let Some(tok) = token {
            req.push_str(&format!("{CABECALHO_TOKEN_MCP}: {tok}\r\n"));
        }
        if let Some(org) = origin {
            req.push_str(&format!("Origin: {org}\r\n"));
        }
        req.push_str("\r\n");
        req.push_str(corpo);
        enviar_http_cru(porta, req.as_bytes())
    }

    #[test]
    fn ciclo_streamable_http_initialize_notificacao_ping_list_call_get_delete() {
        let servidor = ServidorMcpHttp::novo();
        let desp = DespachanteFake::novo(|kind, pedido| match kind {
            "mcp-tools-list" => Ok(serde_json::json!({
                "tools": [{"name": "calcular", "description": "calc", "inputSchema": {"type": "object"}}]
            })),
            "mcp-tool-call" => Ok(serde_json::json!({
                "content": [{"type": "text", "text": format!("ok:{}@{}", pedido["tool"].as_str().unwrap(), pedido["conversa"].as_str().unwrap())}]
            })),
            _ => unreachable!("{kind}"),
        });
        let (url, token) = servidor
            .registrar_com_despachante(|| Arc::clone(&desp), "/p/conv-1", "conv-1", PapelDono::Principal, false)
            .unwrap();
        let porta = servidor.porta().unwrap();
        assert_eq!(url, format!("http://127.0.0.1:{porta}/mcp"));
        assert_eq!(token.len(), 64);
        assert!(token.chars().all(|c| c.is_ascii_hexdigit()));

        let host = format!("127.0.0.1:{porta}");
        let (st, hdrs, corpo) = post_mcp(
            porta,
            &host,
            Some(&token),
            None,
            r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18"}}"#,
        );
        assert_eq!(st, 200);
        assert!(hdrs.get("mcp-session-id").is_some_and(|v| v.starts_with("mcp-")));
        let init: serde_json::Value = serde_json::from_str(&corpo).unwrap();
        assert_eq!(init["result"]["protocolVersion"], "2025-06-18");
        assert_eq!(init["result"]["serverInfo"]["name"], "mesa");

        /* Notificação sem id -> 202 Accepted vazio. */
        let (st, _, corpo) = post_mcp(
            porta,
            &host,
            Some(&token),
            None,
            r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#,
        );
        assert_eq!(st, 202);
        assert!(corpo.is_empty());

        /* ping -> 200 {} */
        let (st, _, corpo) = post_mcp(porta, &host, Some(&token), None, r#"{"jsonrpc":"2.0","id":2,"method":"ping"}"#);
        assert_eq!(st, 200);
        assert_eq!(serde_json::from_str::<serde_json::Value>(&corpo).unwrap()["result"], serde_json::json!({}));

        /* tools/list */
        let (st, _, corpo) = post_mcp(porta, &host, Some(&token), None, r#"{"jsonrpc":"2.0","id":3,"method":"tools/list"}"#);
        assert_eq!(st, 200);
        let lista: serde_json::Value = serde_json::from_str(&corpo).unwrap();
        assert_eq!(lista["result"]["tools"][0]["name"], "calcular");

        /* tools/call com conversa carimbada pelo Rust */
        let (st, _, corpo) = post_mcp(
            porta,
            &host,
            Some(&token),
            None,
            r#"{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"calcular","arguments":{"expressao":"2+2"}}}"#,
        );
        assert_eq!(st, 200);
        let resp: serde_json::Value = serde_json::from_str(&corpo).unwrap();
        assert_eq!(resp["result"]["content"][0]["text"], "ok:calcular@conv-1");

        /* GET /mcp -> 405 com Allow */
        let get = format!("GET /mcp HTTP/1.1\r\nHost: {host}\r\n{CABECALHO_TOKEN_MCP}: {token}\r\n\r\n");
        let (st, hdrs, _) = enviar_http_cru(porta, get.as_bytes());
        assert_eq!(st, 405);
        assert_eq!(hdrs.get("allow").map(String::as_str), Some("POST, DELETE"));

        /* DELETE /mcp -> 200 */
        let del = format!("DELETE /mcp HTTP/1.1\r\nHost: {host}\r\n{CABECALHO_TOKEN_MCP}: {token}\r\n\r\n");
        let (st, _, _) = enviar_http_cru(porta, del.as_bytes());
        assert_eq!(st, 200);
    }

    #[test]
    fn bloqueia_host_invalido_origin_e_token_errado_ou_ausente() {
        let servidor = ServidorMcpHttp::novo();
        let desp = DespachanteFake::novo(|_, _| panic!("pedido recusado na borda não pode chegar ao despachante"));
        let (_url, token) = servidor
            .registrar_com_despachante(|| Arc::clone(&desp), "/p/conv-sec", "conv-sec", PapelDono::Principal, false)
            .unwrap();
        let porta = servidor.porta().unwrap();
        let host_ok = format!("127.0.0.1:{porta}");
        let ping = r#"{"jsonrpc":"2.0","id":1,"method":"ping"}"#;

        /* Host malicioso (DNS rebinding) ou porta errada -> 403 */
        for host_ruim in ["evil.com:1234", "127.0.0.1:9999", "0.0.0.0:1234"] {
            let (st, _, _) = post_mcp(porta, host_ruim, Some(&token), None, ping);
            assert_eq!(st, 403, "Host {host_ruim} deveria devolver 403");
        }
        /* localhost:<porta> é permitido */
        let (st, _, _) = post_mcp(porta, &format!("localhost:{porta}"), Some(&token), None, ping);
        assert_eq!(st, 200);

        /* Qualquer Origin -> 403 */
        for origin in ["https://evil.example", &format!("http://127.0.0.1:{porta}"), "null"] {
            let (st, _, _) = post_mcp(porta, &host_ok, Some(&token), Some(origin), ping);
            assert_eq!(st, 403, "Origin {origin} deveria devolver 403");
        }

        /* Sem token ou token errado -> 401 */
        let (st, _, _) = post_mcp(porta, &host_ok, None, None, ping);
        assert_eq!(st, 401);
        let (st, _, _) = post_mcp(porta, &host_ok, Some("0".repeat(64).as_str()), None, ping);
        assert_eq!(st, 401);

        /* Caminho errado -> 404 */
        let req = format!("POST /outro HTTP/1.1\r\nHost: {host_ok}\r\n{CABECALHO_TOKEN_MCP}: {token}\r\nContent-Length: 2\r\n\r\n{{}}");
        let (st, _, _) = enviar_http_cru(porta, req.as_bytes());
        assert_eq!(st, 404);
    }

    #[test]
    fn isolamento_entre_conversas_papeis_e_renovacao_do_token() {
        let servidor = ServidorMcpHttp::novo();
        let desp = DespachanteFake::novo(|_kind, pedido| {
            Ok(serde_json::json!({
                "content": [{
                    "type": "text",
                    "text": format!("{}|{}|{}|{}", pedido["conversa"], pedido["papel"], pedido["livro"], pedido["ingles"])
                }]
            }))
        });
        let (_u1, tok_principal) = servidor
            .registrar_com_despachante(|| Arc::clone(&desp), "/p/c1", "c1", PapelDono::Principal, false)
            .unwrap();
        let (_u2, tok_lateral) = servidor
            .registrar_com_despachante(|| Arc::clone(&desp), "/p/c2", "c2", PapelDono::Lateral, true)
            .unwrap();
        let livro_id = "a".repeat(64);
        let (_u3, tok_livro) = servidor
            .registrar_com_despachante(|| Arc::clone(&desp), "/p/c3", "c3", PapelDono::Livro(livro_id.clone()), false)
            .unwrap();
        let porta = servidor.porta().unwrap();
        let host = format!("127.0.0.1:{porta}");

        assert_ne!(tok_principal, tok_lateral);
        assert_ne!(tok_principal, tok_livro);
        assert_eq!(servidor.total_sessoes(), 3);

        /* Lateral NÃO pode chamar geogebra nem conferir_conta nem criar_atividade */
        for proibida in ["geogebra", "conferir_conta", "criar_atividade", "ler_livro", "salvar_nota"] {
            let body = serde_json::json!({"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":proibida,"arguments":{}}}).to_string();
            let (st, _, resp_txt) = post_mcp(porta, &host, Some(&tok_lateral), None, &body);
            assert_eq!(st, 200);
            let resp: serde_json::Value = serde_json::from_str(&resp_txt).unwrap();
            assert_eq!(resp["error"]["code"], -32602, "lateral não pode chamar {proibida}");
        }

        /* Livro NÃO pode chamar ler_pdf nem geogebra nem quiz */
        for proibida in ["ler_pdf", "geogebra", "quiz", "criar_atividade"] {
            let body = serde_json::json!({"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":proibida,"arguments":{}}}).to_string();
            let (st, _, resp_txt) = post_mcp(porta, &host, Some(&tok_livro), None, &body);
            assert_eq!(st, 200);
            let resp: serde_json::Value = serde_json::from_str(&resp_txt).unwrap();
            assert_eq!(resp["error"]["code"], -32602, "livro não pode chamar {proibida}");
        }

        /* Livro PODE chamar ler_livro e recebe livro_id carimbado pelo Rust */
        let body = r#"{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"ler_livro","arguments":{"pagina":1}}}"#;
        let (st, _, resp_txt) = post_mcp(porta, &host, Some(&tok_livro), None, body);
        assert_eq!(st, 200);
        let resp: serde_json::Value = serde_json::from_str(&resp_txt).unwrap();
        let texto = resp["result"]["content"][0]["text"].as_str().unwrap();
        assert!(texto.contains(&livro_id) && texto.contains("\"c3\"") && texto.contains("\"livro\""), "{texto}");

        /* Re-registrar a mesma pasta revoga o token antigo (sem vazar sessões) */
        let (_u1b, tok_principal_novo) = servidor
            .registrar_com_despachante(|| Arc::clone(&desp), "/p/c1", "c1", PapelDono::Principal, true)
            .unwrap();
        assert_ne!(tok_principal, tok_principal_novo);
        assert_eq!(servidor.total_sessoes(), 3);
        let (st_antigo, _, _) = post_mcp(porta, &host, Some(&tok_principal), None, r#"{"jsonrpc":"2.0","id":1,"method":"ping"}"#);
        assert_eq!(st_antigo, 401);
        let (st_novo, _, _) = post_mcp(porta, &host, Some(&tok_principal_novo), None, r#"{"jsonrpc":"2.0","id":1,"method":"ping"}"#);
        assert_eq!(st_novo, 200);
    }

    #[test]
    fn recusa_corpo_acima_do_limite_com_413_e_aceita_chunked() {
        let servidor = ServidorMcpHttp::novo();
        let desp = DespachanteFake::novo(|_, _| Ok(serde_json::json!({"content": [{"type": "text", "text": "ok"}]})));
        let (_url, token) = servidor
            .registrar_com_despachante(|| Arc::clone(&desp), "/p/c-lim", "c-lim", PapelDono::Principal, false)
            .unwrap();
        let porta = servidor.porta().unwrap();
        let host = format!("127.0.0.1:{porta}");

        /* Content-Length > 16 MiB -> 413 imediato antes de ler o corpo */
        let grande = format!(
            "POST /mcp HTTP/1.1\r\nHost: {host}\r\n{CABECALHO_TOKEN_MCP}: {token}\r\nContent-Length: {}\r\n\r\n",
            TETO_CORPO_MCP + 1
        );
        let (st, _, _) = enviar_http_cru(porta, grande.as_bytes());
        assert_eq!(st, 413);

        /* Content-Length + Transfer-Encoding juntos -> 400 (anti-smuggling) */
        let smuggle = format!(
            "POST /mcp HTTP/1.1\r\nHost: {host}\r\n{CABECALHO_TOKEN_MCP}: {token}\r\nContent-Length: 2\r\nTransfer-Encoding: chunked\r\n\r\n0\r\n\r\n"
        );
        let (st, _, _) = enviar_http_cru(porta, smuggle.as_bytes());
        assert_eq!(st, 400);

        /* Transfer-Encoding: chunked válido -> 200 */
        let json = r#"{"jsonrpc":"2.0","id":7,"method":"ping"}"#;
        let parte1 = &json[..12];
        let parte2 = &json[12..];
        let chunked = format!(
            "POST /mcp HTTP/1.1\r\nHost: {host}\r\n{CABECALHO_TOKEN_MCP}: {token}\r\nTransfer-Encoding: chunked\r\n\r\n{:x}\r\n{parte1}\r\n{:x}\r\n{parte2}\r\n0\r\n\r\n",
            parte1.len(),
            parte2.len()
        );
        let (st, _, corpo) = enviar_http_cru(porta, chunked.as_bytes());
        assert_eq!(st, 200);
        assert_eq!(serde_json::from_str::<serde_json::Value>(&corpo).unwrap()["id"], 7);
    }

    #[test]
    fn leitura_trava_no_prazo_total_e_devolve_tempo_esgotado() {
        let ouvinte = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = ouvinte.local_addr().unwrap();
        let _cliente_lento = TcpStream::connect(addr).unwrap();
        let (mut servidor, _) = ouvinte.accept().unwrap();
        let prazo = Instant::now() + Duration::from_millis(80);
        let erro = ler_cabeca_http(&mut servidor, prazo).unwrap_err();
        assert_eq!(erro, ErroLeituraHttp::TempoEsgotado);
    }

    #[test]
    fn delega_cartao_da_lateral_solta_para_rota_card() {
        let servidor = ServidorMcpHttp::novo();
        let desp = DespachanteFake::novo(|kind, pedido| match kind {
            "mcp-tool-call" => Ok(serde_json::json!({
                "__delegarCartao": {
                    "cardKind": "quiz",
                    "corpo": {"pergunta": pedido["arguments"]["pergunta"]}
                }
            })),
            "card" => {
                assert_eq!(pedido["cardKind"], "quiz");
                assert_eq!(pedido["conversa"], "sc-42");
                assert_eq!(pedido["pergunta"], "2+2?");
                Ok(serde_json::json!({"shown": true, "id": "card-99"}))
            }
            outro => unreachable!("{outro}"),
        });
        let (_url, token) = servidor
            .registrar_com_despachante(|| Arc::clone(&desp), "/p/sc-42", "sc-42", PapelDono::Lateral, false)
            .unwrap();
        let porta = servidor.porta().unwrap();
        let host = format!("127.0.0.1:{porta}");
        let body = r#"{"jsonrpc":"2.0","id":9,"method":"tools/call","params":{"name":"quiz","arguments":{"pergunta":"2+2?"}}}"#;
        let (st, _, resp_txt) = post_mcp(porta, &host, Some(&token), None, body);
        assert_eq!(st, 200);
        let resp: serde_json::Value = serde_json::from_str(&resp_txt).unwrap();
        assert_eq!(resp["result"]["content"][0]["text"], CARTAO_MOSTRADO);
        assert_eq!(resp["result"]["details"]["cardId"], "card-99");
    }
}
