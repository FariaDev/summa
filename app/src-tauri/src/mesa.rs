//! Ponte MCP `mesa` da casca (B.8): o servidor MCP embutido
//! (`mesa-mcp.mjs`, escrito na pasta da casca ao registrar) fala HTTP
//! loopback com token, como o cliente real; este módulo aceita o pedido,
//! emite `casca-mesa-pedido` para a janela executar (GeoGebra, cartão,
//! prévia/publicação de atividade) e devolve a resposta da casca ao MCP.
//! O arquivo da ponte (`{port, token}`) é o mesmo formato do host real.

use std::collections::HashMap;
use std::ffi::OsStr;
use std::io::{Read, Write};
use std::net::TcpListener;
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};

/// Evento Tauri com cada pedido do tutor via MCP (`{id, kind, ...}`).
pub const EVENTO_MESA_PEDIDO: &str = "casca-mesa-pedido";

/// Prazo de uma resposta da casca (o fake desiste da chamada MCP em 20 s).
const PRAZO_RESPOSTA: Duration = Duration::from_secs(15);

/// Prazo da prévia/figura (B9): medir (até 6 s + settle 3 s) e imprimir
/// (até 10 s) cabem folgados em 35 s, mas o cliente MCP espera 30 s —
/// com 15 s a ponte devolvia 504 antes de a janela terminar, e o tutor
/// nunca via o PNG que a 1.5.3 devolve.
const PRAZO_IMAGEM: Duration = Duration::from_secs(35);

/// Prazo da proposta de revisão (B.11 fatia 11, DECISÃO nº 9): o diálogo
/// espera o aluno por até 120 s no host fiel (`review-proposal-host.cjs`)
/// e o cliente MCP espera 135 s — a ponte precisa esperar mais que o
/// prazo do diálogo, senão o `pending`/`timeout` fiel virava 504 aqui.
const PRAZO_REVISAO: Duration = Duration::from_secs(130);

/// Prazo do material do tutor (reabertura 20/12, D30/fix 473): o
/// `criar_pdf` da 1.5.3 espera até 65 s (`tutor-materials.cjs:94`
/// requestTimeout e o cliente `tutor-pdf/client.mjs`); a ponte não pode
/// devolver 504 antes do cliente MCP.
const PRAZO_MATERIAL: Duration = Duration::from_secs(65);

/// Fatia da espera ocupada em sondar o socket do cliente (B10): a cada
/// fatia, um `peek` diz se o cliente MCP desceu no meio do pedido.
const FATIA_ESPERA: Duration = Duration::from_millis(250);

/// O prazo de espera de um pedido desta rota (`review-proposal` é o
/// diálogo; prévia/figura/peça medem e imprimem; o resto é execução rápida).
fn prazo_do_pedido(kind: &str) -> Duration {
    match kind {
        "review-proposal" => PRAZO_REVISAO,
        "pdf-create" => PRAZO_MATERIAL,
        "activity-preview" | "figure-inspect" | "piece-inspect" => PRAZO_IMAGEM,
        /* A janela dá 25 s para o applet carregar (`GGB_PRAZO_CARGA_MS`); com 15 s
           aqui o tutor ouvia "não respondeu" antes do erro certo dela. */
        "geogebra-run" | "geogebra-state" | "geogebra-shot" => PRAZO_IMAGEM,
        _ => PRAZO_RESPOSTA,
    }
}

/// Evento Tauri quando o cliente MCP cai com um pedido em voo (`{id}`):
/// a janela aborta o pedido (revisão e material do tutor têm caminho de
/// cancelamento; o resto segue até o prazo).
pub const EVENTO_MESA_CANCELAR: &str = "casca-mesa-cancelar";

/// Erro ao despachar um pedido da ponte à janela.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum ErroDespachoMesa {
    Desconectado,
    PrazoEsgotado,
    ClienteCaiu,
    Interno(String),
}

struct InternoMesa {
    pendentes: HashMap<String, Sender<serde_json::Value>>,
    token: String,
    iniciado: bool,
    contador: u64,
}

/// Estado da ponte: pedidos esperando a resposta da janela (compartilhado
/// entre o comando, a ponte legada e o servidor HTTP MCP em processo).
#[derive(Clone)]
pub struct EstadoMesa {
    interno: Arc<Mutex<InternoMesa>>,
    mcp_http: Arc<crate::mesa_mcp_http::ServidorMcpHttp>,
}

impl EstadoMesa {
    pub fn novo() -> Self {
        EstadoMesa {
            interno: Arc::new(Mutex::new(InternoMesa {
                pendentes: HashMap::new(),
                token: String::new(),
                iniciado: false,
                contador: 0,
            })),
            mcp_http: Arc::new(crate::mesa_mcp_http::ServidorMcpHttp::novo()),
        }
    }

    fn travar(&self) -> Result<std::sync::MutexGuard<'_, InternoMesa>, String> {
        self.interno.lock().map_err(|_| "casca_mesa: trava envenenada; esperado estado íntegro.".to_string())
    }

    /// Registra uma conversa no servidor HTTP MCP em processo (`127.0.0.1:0`),
    /// subindo o ouvinte na primeira chamada.
    pub(crate) fn registrar_mcp_http(
        &self,
        app: &AppHandle,
        pasta: &str,
        conversa: &str,
        papel: crate::mesa_mcp::Papel<'_>,
        ingles: bool,
    ) -> Result<(String, String), String> {
        self.mcp_http.registrar_tauri(app, self.clone(), pasta, conversa, papel, ingles)
    }

    /// Emite um pedido à janela via `EVENTO_MESA_PEDIDO` e aguarda a resposta
    /// em fatias com sonda `peek` do socket (B10: cancela se o cliente cair).
    pub(crate) fn despachar_pedido(
        &self,
        app: &AppHandle,
        kind: &str,
        mut pedido: serde_json::Value,
        fluxo: &mut std::net::TcpStream,
        prazo: Duration,
    ) -> Result<serde_json::Value, ErroDespachoMesa> {
        let (id, rx) = {
            let mut interno = self.travar().map_err(ErroDespachoMesa::Interno)?;
            registrar_pedido(&mut interno, kind)
        };
        pedido["id"] = serde_json::json!(id);
        pedido["kind"] = serde_json::json!(kind);
        let _ = app.emit(EVENTO_MESA_PEDIDO, pedido);
        let _ = fluxo.set_nonblocking(true);
        let limite = std::time::Instant::now() + prazo;
        let mut buf = [0u8; 1];
        let saida = loop {
            match rx.recv_timeout(FATIA_ESPERA) {
                Ok(resultado) => break Ok(resultado),
                Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => {
                    let _ = self.travar().map(|mut interno| { interno.pendentes.remove(&id); });
                    break Err(ErroDespachoMesa::Desconectado);
                }
                Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {
                    if std::time::Instant::now() >= limite {
                        let _ = self.travar().map(|mut interno| { interno.pendentes.remove(&id); });
                        break Err(ErroDespachoMesa::PrazoEsgotado);
                    }
                    match fluxo.peek(&mut buf) {
                        Ok(0) => {
                            let _ = self.travar().map(|mut interno| { interno.pendentes.remove(&id); });
                            let _ = app.emit(EVENTO_MESA_CANCELAR, serde_json::json!({"id": id}));
                            break Err(ErroDespachoMesa::ClienteCaiu);
                        }
                        Ok(_) => {}
                        Err(ref erro) if erro.kind() == std::io::ErrorKind::WouldBlock => {}
                        Err(_) => {
                            let _ = self.travar().map(|mut interno| { interno.pendentes.remove(&id); });
                            let _ = app.emit(EVENTO_MESA_CANCELAR, serde_json::json!({"id": id}));
                            break Err(ErroDespachoMesa::ClienteCaiu);
                        }
                    }
                }
            }
        };
        let _ = fluxo.set_nonblocking(false);
        saida
    }

    /// Sobe o ouvinte loopback uma vez e grava `{port, token}` na pasta da
    /// casca. O token nunca sai do host: só o script MCP gerado pelo próprio
    /// host o lê para falar com esta ponte.
    pub(crate) fn iniciar_ponte(&self, app: &AppHandle, ponte: &str) -> Result<(), String> {
        let mut interno = self.travar()?;
        if interno.iniciado {
            return Ok(());
        }
        let token = token_da_ponte().map_err(|e| {
            format!("casca_mesa_registro: falha ao gerar token da ponte ({e}); esperado acesso à fonte aleatória do sistema.")
        })?;
        let ouvinte = TcpListener::bind("127.0.0.1:0").map_err(|e| {
            format!("casca_mesa_registro: recebido pedido de ponte loopback ({e}); esperado porta livre em 127.0.0.1.")
        })?;
        let porta = ouvinte.local_addr().map_err(|e| format!("casca_mesa_registro: porta da ponte ilegível ({e})."))?.port();
        /* Tem o token: só o dono da conta lê. */
        crate::config::gravar_atomico_privado(
            std::path::Path::new(ponte),
            serde_json::json!({"port": porta, "token": token}).to_string().as_bytes(),
        )
            .map_err(|e| format!("casca_mesa_registro: recebido arquivo da ponte {ponte:?} ({e}); esperado escrita na pasta da casca."))?;
        interno.token = token;
        interno.iniciado = true;
        let compartilhado = self.clone();
        let app_thread = app.clone();
        std::thread::spawn(move || loop {
            let Ok((mut fluxo, _)) = ouvinte.accept() else { continue };
            let app2 = app_thread.clone();
            let estado2 = compartilhado.clone();
            std::thread::spawn(move || atender_pedido(&mut fluxo, &app2, &estado2));
        });
        Ok(())
    }
}

/// Token da ponte: 16 bytes aleatórios do sistema em hex.
fn token_da_ponte() -> Result<String, getrandom::Error> {
    let mut bytes = [0u8; 16];
    getrandom::fill(&mut bytes)?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

/// O `node` que sobe o MCP no registro: o do PATH ou o das pastas comuns;
/// `None` sem Node.
pub(crate) fn encontrar_node() -> Option<String> {
    let home = std::env::home_dir().unwrap_or_default();
    encontrar_node_em(
        &std::env::var_os("PATH").unwrap_or_default(),
        &pastas_comuns_do_node(&home, std::env::var_os("ProgramFiles").as_deref()),
    )
}

/// App aberto pelo Finder (ou pelo menu do Linux) recebe um PATH mínimo, sem o
/// Homebrew nem as pastas do usuário: só com ele o tutor ficava sem ferramentas.
fn pastas_comuns_do_node(home: &std::path::Path, program_files: Option<&OsStr>) -> Vec<std::path::PathBuf> {
    if cfg!(windows) {
        return program_files.map(|p| std::path::Path::new(p).join("nodejs")).into_iter().collect();
    }
    let mut pastas: Vec<std::path::PathBuf> =
        ["/opt/homebrew/bin", "/usr/local/bin", "/home/linuxbrew/.linuxbrew/bin", "/snap/bin"].map(Into::into).into();
    pastas.extend([".local/bin", ".volta/bin", ".local/share/mise/shims", ".asdf/shims"].map(|sub| home.join(sub)));
    pastas
}

fn encontrar_node_em(caminho: &OsStr, comuns: &[std::path::PathBuf]) -> Option<String> {
    encontrar_node_no_path(caminho)
        .or_else(|| encontrar_node_no_path(&std::env::join_paths(comuns).ok()?))
}

fn encontrar_node_no_path(caminho: &OsStr) -> Option<String> {
    let executavel = if cfg!(windows) { "node.exe" } else { "node" };
    std::env::split_paths(caminho).find_map(|dir| {
        if dir.as_os_str().is_empty() {
            return None;
        }
        let candidato = dir.join(executavel);
        let meta = std::fs::metadata(&candidato).ok()?;
        if !meta.is_file() {
            return None;
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            if meta.permissions().mode() & 0o111 == 0 {
                return None;
            }
        }
        candidato.into_os_string().into_string().ok()
    })
}

/// Registra o pedido e devolve o receptor da resposta da janela.
fn registrar_pedido(
    interno: &mut InternoMesa,
    kind: &str,
) -> (String, Receiver<serde_json::Value>) {
    let (tx, rx) = channel();
    interno.contador += 1;
    let id = format!("mesa-{}-{kind}", interno.contador);
    interno.pendentes.insert(id.clone(), tx);
    (id, rx)
}

/// Entrega a resposta da casca ao pedido `id`; `true` quando havia espera.
fn entregar_resposta(estado: &EstadoMesa, id: &str, resultado: serde_json::Value) -> bool {
    let remetente = match estado.travar() {
        Ok(mut interno) => interno.pendentes.remove(id),
        Err(_) => None,
    };
    match remetente {
        Some(tx) => tx.send(resultado).is_ok(),
        None => false,
    }
}

/// Responde um pedido que a janela executou (`casca_mesa_responder`).
#[tauri::command]
pub fn casca_mesa_responder(
    estado: State<'_, EstadoMesa>,
    id: String,
    resultado: serde_json::Value,
) -> bool {
    entregar_resposta(&estado, &id, resultado)
}

/// O caminho HTTP → o tipo de pedido à janela (rotas fiéis da 1.5.3; os
/// aliases da B.8 ficam para os clientes antigos da casca).
fn kind_do_caminho(caminho: &str) -> Option<&'static str> {
    match caminho {
        "/run" => Some("geogebra-run"),
        "/state" => Some("geogebra-state"),
        "/screenshot" => Some("geogebra-shot"),
        "/card" => Some("card"),
        "/activity" | "/activity/publish" => Some("activity-publish"),
        "/preview" | "/activity/preview" => Some("activity-preview"),
        "/peca" => Some("piece-publish"),
        "/ver-peca" | "/piece" => Some("piece-inspect"),
        "/figure" => Some("figure-inspect"),
        "/review-proposal" => Some("review-proposal"),
        "/pdf-page" => Some("pdf-page"),
        "/search" => Some("material-search"),
        "/materials" => Some("materials-list"),
        "/progress" => Some("progress-view"),
        "/notebook-page" => Some("notebook-page"),
        "/book-page" => Some("book-page"),
        "/pdf" => Some("pdf-create"),
        "/notes" => Some("note-suggest"),
        _ => None,
    }
}

/// Um pedido HTTP cru → `(caminho, token, corpo)`; formato fora do esperado
/// vira `None` (a conexão fecha sem resposta, como um servidor mínimo).
fn analisar_pedido_http(texto: &[u8]) -> Option<(String, String, serde_json::Value)> {
    let txt = String::from_utf8_lossy(texto).into_owned();
    let (cabeca, corpo_txt) = txt.split_once("\r\n\r\n")?;
    let mut linhas = cabeca.lines();
    let linha_pedido = linhas.next()?;
    let caminho = linha_pedido.split_whitespace().nth(1)?.to_string();
    let mut token = String::new();
    for linha in linhas {
        if let Some((nome, valor)) = linha.split_once(':') {
            if nome.trim().eq_ignore_ascii_case("x-summa-token") {
                token = valor.trim().to_string();
            }
        }
    }
    let corpo: serde_json::Value = if corpo_txt.trim().is_empty() {
        serde_json::json!({})
    } else {
        serde_json::from_str(corpo_txt).ok()?
    };
    Some((caminho, token, corpo))
}

fn responder_http(fluxo: &mut std::net::TcpStream, status: u16, corpo: &serde_json::Value) {
    /* R1 (revisão final da fatia 11): a espera do pedido põe o socket em
       não-bloqueante para sondar o cancelamento (`set_nonblocking(true)`
       em `atender_pedido`) e nunca restaura — um `write_all` aqui voltaria
       na hora com WouldBlock e truncaria em silêncio payloads grandes
       (PNG base64 de prévia/figura). Restaurar o bloqueante com teto de
       escrita e girar até escoar tudo ou o cliente cair de vez. */
    let _ = fluxo.set_nonblocking(false);
    let _ = fluxo.set_write_timeout(Some(Duration::from_secs(30)));
    let texto = corpo.to_string();
    let resposta = format!(
        "HTTP/1.1 {status} Resposta\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{texto}",
        texto.len()
    );
    let mut resto = resposta.as_bytes();
    while !resto.is_empty() {
        match fluxo.write(resto) {
            Ok(0) => break,
            Ok(n) => resto = &resto[n..],
            Err(ref erro) if erro.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(_) => break,
        }
    }
}

/// Tetos do pedido: qualquer programa do computador alcança a porta, e a leitura
/// vem antes de conferir o token.
const TETO_CABECA: usize = 64 * 1024;
const TETO_CORPO: usize = 32 * 1024 * 1024;

/// Lê um pedido HTTP inteiro (cabeça + corpo por `Content-Length`).
fn ler_pedido_http(fluxo: &mut std::net::TcpStream) -> Option<(String, String, serde_json::Value)> {
    fluxo.set_read_timeout(Some(Duration::from_secs(10))).ok();
    analisar_pedido_http(&ler_pedido_cru(fluxo)?)
}

/// Os bytes do pedido. Conta em bytes: contar no texto convertido errava quando
/// um acento caía partido entre duas leituras.
fn ler_pedido_cru(fluxo: &mut impl Read) -> Option<Vec<u8>> {
    let mut cru: Vec<u8> = Vec::new();
    let mut buf = [0u8; 8192];
    let mut esperado: Option<usize> = None;
    loop {
        if esperado.is_some_and(|total| cru.len() >= total) {
            return Some(cru);
        }
        match fluxo.read(&mut buf) {
            Ok(0) => return Some(cru),
            Ok(n) => cru.extend_from_slice(&buf[..n]),
            Err(_) => return None,
        }
        if esperado.is_none() {
            match cru.windows(4).position(|janela| janela == b"\r\n\r\n") {
                Some(fim) => {
                    let corpo = tamanho_do_corpo(&String::from_utf8_lossy(&cru[..fim]));
                    if fim > TETO_CABECA || corpo > TETO_CORPO {
                        return None;
                    }
                    esperado = Some(fim + 4 + corpo);
                }
                None if cru.len() > TETO_CABECA => return None,
                None => {}
            }
        }
    }
}

fn tamanho_do_corpo(cabeca: &str) -> usize {
    cabeca
        .lines()
        .filter_map(|linha| linha.split_once(':'))
        .filter(|(nome, _)| nome.trim().eq_ignore_ascii_case("content-length"))
        .last()
        .map_or(0, |(_, valor)| valor.trim().parse().unwrap_or(0))
}

/// Um pedido da ponte: confere o token, emite à janela e espera a resposta.
fn atender_pedido(fluxo: &mut std::net::TcpStream, app: &AppHandle, estado: &EstadoMesa) {
    let Some((caminho, token, corpo)) = ler_pedido_http(fluxo) else { return };
    let Some(kind) = kind_do_caminho(&caminho) else {
        responder_http(fluxo, 404, &serde_json::json!({"error": format!("caminho {caminho} fora da ponte mesa")}));
        return;
    };
    {
        let interno = match estado.travar() {
            Ok(v) => v,
            Err(_) => return,
        };
        if token.is_empty() || token != interno.token {
            responder_http(fluxo, 401, &serde_json::json!({"error": "token da ponte mesa recusado"}));
            return;
        }
    }
    let mut pedido = serde_json::json!({});
    if let Some(objeto) = corpo.as_object() {
        for (chave, valor) in objeto {
            pedido[chave] = valor.clone();
        }
    }
    /* O corpo pode trazer o seu próprio `kind` (o sub-tipo do cartão:
       quiz/perguntar/note) — ele desce como `cardKind` para o executor. */
    if let Some(sub) = pedido.get("kind").filter(|v| v.as_str() != Some(kind)).cloned() {
        pedido["cardKind"] = sub;
    }
    match estado.despachar_pedido(app, kind, pedido, fluxo, prazo_do_pedido(kind)) {
        Ok(resultado) => responder_http(fluxo, 200, &resultado),
        Err(ErroDespachoMesa::PrazoEsgotado) => {
            responder_http(fluxo, 504, &serde_json::json!({"error": "O Summa não respondeu a tempo. Tente de novo."}));
        }
        Err(ErroDespachoMesa::ClienteCaiu | ErroDespachoMesa::Desconectado | ErroDespachoMesa::Interno(_)) => {}
    }
}

#[cfg(test)]
mod test_mesa {
    use super::*;

    #[test]
    fn caminhos_mapeiam_para_os_tipos_da_janela() {
        assert_eq!(kind_do_caminho("/run"), Some("geogebra-run"));
        assert_eq!(kind_do_caminho("/activity/preview"), Some("activity-preview"));
        assert_eq!(kind_do_caminho("/preview"), Some("activity-preview"));
        assert_eq!(kind_do_caminho("/activity"), Some("activity-publish"));
        assert_eq!(kind_do_caminho("/peca"), Some("piece-publish"));
        assert_eq!(kind_do_caminho("/ver-peca"), Some("piece-inspect"));
        assert_eq!(kind_do_caminho("/figure"), Some("figure-inspect"));
        assert_eq!(kind_do_caminho("/review-proposal"), Some("review-proposal"));
        assert_eq!(kind_do_caminho("/pdf-page"), Some("pdf-page"));
        assert_eq!(kind_do_caminho("/search"), Some("material-search"));
        assert_eq!(kind_do_caminho("/materials"), Some("materials-list"));
        assert_eq!(kind_do_caminho("/progress"), Some("progress-view"));
        assert_eq!(kind_do_caminho("/notebook-page"), Some("notebook-page"));
        assert_eq!(kind_do_caminho("/book-page"), Some("book-page"));
        assert_eq!(kind_do_caminho("/pdf"), Some("pdf-create"));
        assert_eq!(kind_do_caminho("/notes"), Some("note-suggest"));
        assert_eq!(kind_do_caminho("/outra"), None);
    }

    #[test]
    fn prazo_da_revisao_espera_o_dialogo_e_o_resto_espera_a_janela() {
        /* Fatia 11 (#9): o diálogo dura até 120 s no host fiel. B9: prévia e
           figura medem e imprimem — 35 s, mais que os 30 s do cliente MCP;
           a peça agora também mede e imprime a folha; o resto segue no
           prazo curto de sempre. */
        assert_eq!(prazo_do_pedido("review-proposal"), Duration::from_secs(130));
        assert_eq!(prazo_do_pedido("pdf-create"), Duration::from_secs(65));
        assert_eq!(prazo_do_pedido("figure-inspect"), Duration::from_secs(35));
        assert_eq!(prazo_do_pedido("activity-preview"), Duration::from_secs(35));
        assert_eq!(prazo_do_pedido("piece-inspect"), Duration::from_secs(35));
        assert_eq!(prazo_do_pedido("geogebra-run"), Duration::from_secs(35));
        assert_eq!(prazo_do_pedido("card"), Duration::from_secs(15));
    }

    #[test]
    fn resposta_grande_nao_trunca_com_socket_nao_bloqueante_r1() {
        /* R1: socket em não-bloqueante (como a espera do pedido deixa) e
           payload maior que o buffer do socket — sem restaurar o modo
           bloqueante, a escrita voltava WouldBlock e truncava o corpo. */
        let ouvinte = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let endereco = ouvinte.local_addr().unwrap();
        let mut cliente = std::net::TcpStream::connect(endereco).unwrap();
        let (mut servidor, _) = ouvinte.accept().unwrap();
        servidor.set_nonblocking(true).unwrap();
        let corpo = serde_json::json!({"data": "x".repeat(4 * 1024 * 1024)});
        /* Escrita em thread própria: o payload excede o buffer do socket,
           então o leitor precisa drenar em paralelo (como o cliente MCP
           real), senão a escrita bloqueia até o teto e trunca. */
        let escritor = std::thread::spawn(move || {
            responder_http(&mut servidor, 200, &corpo);
            servidor.shutdown(std::net::Shutdown::Write).unwrap();
        });
        cliente.set_read_timeout(Some(Duration::from_secs(10))).unwrap();
        let mut lido: Vec<u8> = Vec::new();
        let mut buf = [0u8; 65536];
        loop {
            match cliente.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => lido.extend_from_slice(&buf[..n]),
                Err(_) => break,
            }
        }
        escritor.join().unwrap();
        let texto = String::from_utf8(lido).unwrap();
        let (cabeca, corpo_txt) = texto.split_once("\r\n\r\n").unwrap();
        let tamanho: usize = cabeca
            .lines()
            .find_map(|l| l.to_ascii_lowercase().strip_prefix("content-length:").map(|v| v.trim().to_string()))
            .unwrap()
            .parse()
            .unwrap();
        assert_eq!(corpo_txt.len(), tamanho);
        assert_eq!(
            serde_json::from_str::<serde_json::Value>(corpo_txt).unwrap()["data"].as_str().unwrap().len(),
            4 * 1024 * 1024
        );
    }

    /// Entrega o pedido em pedaços, como a rede faz.
    struct EmPedacos(std::collections::VecDeque<Vec<u8>>);
    impl std::io::Read for EmPedacos {
        fn read(&mut self, saida: &mut [u8]) -> std::io::Result<usize> {
            let Some(pedaco) = self.0.pop_front() else { return Ok(0) };
            saida[..pedaco.len()].copy_from_slice(&pedaco);
            Ok(pedaco.len())
        }
    }

    #[test]
    fn acento_partido_entre_leituras_nao_corta_o_pedido() {
        let corpo = r#"{"t":"função"}"#.as_bytes();
        let cabeca = format!("POST /x HTTP/1.1\r\nContent-Length: {}\r\n\r\n", corpo.len());
        let corte = corpo.iter().position(|b| *b == 0xc3).unwrap() + 1;
        let tres = corpo.len() - 3;
        for em in [corte, tres] {
            let mut fluxo = EmPedacos([cabeca.as_bytes().to_vec(), corpo[..em].to_vec(), corpo[em..].to_vec()].into());
            let (_, _, lido) = analisar_pedido_http(&ler_pedido_cru(&mut fluxo).unwrap()).unwrap();
            assert_eq!(lido["t"], "função");
        }
    }

    #[test]
    fn pedido_grande_demais_e_recusado_antes_de_ler_o_corpo() {
        let declara = format!("POST /x HTTP/1.1\r\nContent-Length: {}\r\n\r\n", TETO_CORPO + 1);
        assert!(ler_pedido_cru(&mut declara.as_bytes()).is_none());
        let sem_fim = vec![b'a'; TETO_CABECA + 9000];
        assert!(ler_pedido_cru(&mut sem_fim.as_slice()).is_none());
    }

    #[test]
    fn pedido_http_separa_caminho_token_e_corpo() {
        let (caminho, token, corpo) = analisar_pedido_http(
            b"POST /run HTTP/1.1\r\nx-summa-token: abc\r\nContent-Length: 7\r\n\r\n{\"a\":1}",
        ).unwrap();
        assert_eq!(caminho, "/run");
        assert_eq!(token, "abc");
        assert_eq!(corpo["a"], 1);
    }

    #[test]
    fn resposta_chega_quem_esperava() {
        let estado = EstadoMesa::novo();
        let (id, rx) = {
            let mut interno = estado.travar().unwrap();
            registrar_pedido(&mut interno, "card")
        };
        assert!(entregar_resposta(&estado, &id, serde_json::json!({"ok": true})));
        assert!(!entregar_resposta(&estado, "mesa-999-card", serde_json::json!({})));
        assert_eq!(rx.recv_timeout(Duration::from_secs(1)).unwrap()["ok"], true);
    }

    #[test]
    fn encontra_node_no_path_com_varias_entradas() {
        let pasta = tempfile::tempdir().unwrap();
        let ausente = pasta.path().join("sem executável");
        let com_node = pasta.path().join("com executável");
        std::fs::create_dir(&com_node).unwrap();
        let node = com_node.join(if cfg!(windows) { "node.exe" } else { "node" });
        std::fs::write(&node, []).unwrap();
        #[cfg(unix)]
        let caminho = {
            use std::os::unix::{ffi::OsStrExt, fs::PermissionsExt};
            std::fs::set_permissions(&node, std::fs::Permissions::from_mode(0o755)).unwrap();
            let nao_utf8 = std::path::Path::new(std::ffi::OsStr::from_bytes(b"sem-\xff"));
            std::env::join_paths([nao_utf8, &ausente, &com_node]).unwrap()
        };
        #[cfg(not(unix))]
        let caminho = std::env::join_paths([&ausente, &com_node]).unwrap();

        assert_eq!(
            encontrar_node_no_path(&caminho).as_deref(),
            Some(node.to_str().unwrap())
        );
    }

    /// Regressão de 24/12: pelo Finder o PATH vem sem o Homebrew.
    #[test]
    fn encontra_node_nas_pastas_comuns_quando_o_path_e_minimo() {
        let pasta = tempfile::tempdir().unwrap();
        let (minimo, comum) = (pasta.path().join("minimo"), pasta.path().join("comum"));
        std::fs::create_dir(&minimo).unwrap();
        std::fs::create_dir(&comum).unwrap();
        let node = comum.join(if cfg!(windows) { "node.exe" } else { "node" });
        std::fs::write(&node, []).unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&node, std::fs::Permissions::from_mode(0o755)).unwrap();
        }
        let caminho = std::env::join_paths([&minimo]).unwrap();
        assert_eq!(encontrar_node_em(&caminho, &[comum]).as_deref(), node.to_str());
        assert_eq!(encontrar_node_em(&caminho, &[]), None);
        #[cfg(target_os = "macos")]
        assert!(pastas_comuns_do_node(pasta.path(), None).contains(&"/opt/homebrew/bin".into()));
        #[cfg(windows)]
        assert_eq!(pastas_comuns_do_node(pasta.path(), Some(OsStr::new(r"C:\Program Files"))),
            vec![std::path::PathBuf::from(r"C:\Program Files\nodejs")]);
    }

    #[test]
    fn token_tem_32_hex_e_node_existe_nesta_maquina() {
        let token = token_da_ponte().unwrap();
        assert_eq!(token.len(), 32);
        assert!(token.chars().all(|c| c.is_ascii_hexdigit()));
        assert!(encontrar_node().is_some(), "PATH sem node; esperado Node para o MCP");
    }
}
