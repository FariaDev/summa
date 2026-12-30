//! Registro host-owned do MCP `mesa` no servidor OpenCode.
//!
//! O renderer informa apenas a pasta da conversa e se a reconexão substitui o
//! registro anterior. O comando/local/environment nascem aqui, no host, e o
//! corpo do `PUT` nunca passa pelo transporte genérico nem volta ao renderer.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, State};

use crate::mesa::EstadoMesa;

/// Configuração do MCP gerada pelo host: preferencialmente `remote` por HTTP
/// loopback dentro do processo Rust (zero processos Node/Bun por conversa),
/// com `local` (`mesa-mcp.mjs`) como reserva se o servidor HTTP não subir.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum ConfigMcpHost {
    Remoto {
        url: String,
        headers: BTreeMap<String, String>,
    },
    Local {
        command: Vec<String>,
        environment: BTreeMap<String, String>,
    },
}

/// Monta a configuração `remote` do MCP `mesa` com segredo aleatório em
/// cabeçalho exclusivo desta conversa.
pub(crate) fn montar_config_mcp_remoto(url: String, token: &str) -> ConfigMcpHost {
    let mut headers = BTreeMap::new();
    headers.insert(crate::mesa_mcp_http::CABECALHO_TOKEN_MCP.to_string(), token.to_string());
    ConfigMcpHost::Remoto { url, headers }
}

/// Registro completo usado só dentro do host. `pasta` é o caminho validado
/// como filha direta canonicalizada de `<runtime>/opencode-workspaces`; a
/// query preserva a forma recebida para casar com o `location[directory]` já
/// usado pela sessão e pelo polling do renderer.
pub(crate) struct RegistroMesaHost {
    pub config: ConfigMcpHost,
    pub pasta: String,
}

/// Retorno público do comando alto nível: confirmação HTTP apenas, jamais o
/// comando ou o ambiente executado.
#[derive(Debug, Clone, serde::Serialize, PartialEq, Eq)]
pub struct ResultadoRegistroMcp {
    pub status: u16,
    pub connected: bool,
}

fn runtime_da_casca() -> (String, PathBuf) {
    let dir = crate::dir_casca();
    let runtime = crate::opencode_processo::raiz_runtime(
        Path::new(&dir),
        &crate::opencode_processo::arquivo_config(Path::new(&dir)),
    );
    (dir, runtime)
}

fn validar_pasta_mcp_no_runtime(runtime: &Path, pasta: &str) -> Result<PathBuf, String> {
    crate::opencode_processo::pasta_conversa_de_caminho(runtime, pasta)
}

/// Monta `command`/`environment` a partir dos artefatos da ponte host. Os
/// tokens ficam dentro dos valores de ambiente gerados aqui e nunca em uma
/// saída IPC.
/// O que este MCP pode: a conversa principal tem tudo; a lateral e o livro, só a
/// lista deles.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Papel<'a> {
    Principal,
    Lateral,
    Livro(&'a str),
}

pub(crate) fn montar_config_mcp_host(
    node: String,
    script: String,
    ponte: String,
    token: &str,
    porta: u16,
    conversa: &str,
    papel: Papel,
    ingles: bool,
) -> ConfigMcpHost {
    let concessao = |sufixo: &str| {
        serde_json::json!({"url": format!("http://127.0.0.1:{porta}{sufixo}"), "token": token}).to_string()
    };
    let mut environment = BTreeMap::new();
    environment.insert("SUMMA_MESA_BRIDGE".to_string(), ponte.clone());
    /* A lateral não promete quadro, PDF nem nota (`pdfOnly` da 1.5.3): sem a
       concessão, o MCP nem lista essas ferramentas. */
    let lateral = papel == Papel::Lateral;
    let so_principal = |valor: String| if lateral { String::new() } else { valor };
    environment.insert("LEARNING_DESK_GGB_BRIDGE".to_string(), so_principal(ponte));
    if lateral {
        environment.insert("LEARNING_DESK_PDF_ONLY".to_string(), "1".to_string());
    }
    environment.insert("LEARNING_DESK_ACTIVITY_BRIDGE".to_string(), concessao("/activity"));
    environment.insert("LEARNING_DESK_MATERIAL_BRIDGE".to_string(), so_principal(concessao("/pdf")));
    environment.insert("LEARNING_DESK_CARD_BRIDGE".to_string(), concessao("/activity"));
    environment.insert("LEARNING_DESK_TUTOR_LANGUAGE".to_string(), if ingles { "en" } else { "pt-BR" }.to_string());
    /* De qual conversa é este processo: a janela lê a matéria no descritor dela,
       e não na tela, que o aluno pode ter trocado. */
    environment.insert("SUMMA_CONVERSA".to_string(), conversa.to_string());
    /* A conversa do livro só lê aquele livro: o id vai no ambiente e volta em
       cada pedido, para dois livros abertos não trocarem de página. */
    if let Papel::Livro(id) = papel {
        environment.insert("SUMMA_BOOK_ONLY".to_string(), "1".to_string());
        environment.insert("SUMMA_BOOK_ID".to_string(), id.to_string());
    }
    ConfigMcpHost::Local { command: vec![node, script], environment }
}

/// Quem executa o `mesa-mcp.mjs`: o Node ou, sem ele, o Bun que vem dentro do
/// binário do OpenCode (`BUN_BE_BUN=1`). O tutor já exige o OpenCode, então as
/// ferramentas não dependem de a pessoa ter instalado o Node.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Motor {
    Node(String),
    OpenCode(String),
}

/// O OpenCode do npm no Windows é um `.cmd`, que não repassa `BUN_BE_BUN`.
pub(crate) fn escolher_motor(node: Option<String>, opencode: impl FnOnce() -> Option<PathBuf>) -> Option<Motor> {
    if let Some(node) = node {
        return Some(Motor::Node(node));
    }
    let binario = opencode()?;
    let script_do_windows = binario.extension().and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("cmd") || e.eq_ignore_ascii_case("bat"));
    if script_do_windows { return None; }
    binario.into_os_string().into_string().ok().map(Motor::OpenCode)
}

/// O Node achado roda mesmo? Um quebrado (biblioteca que falta, arquitetura
/// errada) ou velho demais para `fetch` sairia antes de responder, e o tutor
/// ficaria sem ferramentas tendo o OpenCode como alternativa. Só reprova quem
/// falha: no primeiro uso depois de ligar o computador, o Node pode demorar.
pub(crate) fn node_serve(node: &str) -> bool {
    static APROVADO: std::sync::Mutex<Option<String>> = std::sync::Mutex::new(None);
    let mut aprovado = APROVADO.lock().unwrap_or_else(|e| e.into_inner());
    if aprovado.as_deref() == Some(node) {
        return true;
    }
    let mut comando = std::process::Command::new(node);
    comando.args(["-e", "process.exit(parseInt(process.versions.node) >= 18 ? 0 : 1)"])
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null());
    let mut filho = match crate::processo::externo(&mut comando).spawn() {
        Ok(filho) => filho,
        Err(erro) => {
            diag!("[mesa-mcp] Node {node:?} não abriu: {erro}");
            return false;
        }
    };
    let limite = std::time::Instant::now() + std::time::Duration::from_secs(3);
    loop {
        match filho.try_wait() {
            Ok(Some(status)) if status.success() => {
                *aprovado = Some(node.to_string());
                return true;
            }
            Ok(Some(status)) => {
                diag!("[mesa-mcp] Node {node:?} não serve: {status}");
                return false;
            }
            Ok(None) if std::time::Instant::now() < limite => std::thread::sleep(std::time::Duration::from_millis(10)),
            _ => {
                let _ = filho.kill();
                let _ = filho.wait();
                return true;
            }
        }
    }
}

pub(crate) fn com_motor(motor: &Motor, mut config: ConfigMcpHost) -> ConfigMcpHost {
    if matches!(motor, Motor::OpenCode(_)) {
        if let ConfigMcpHost::Local { ref mut environment, .. } = config {
            environment.insert("BUN_BE_BUN".to_string(), "1".to_string());
        }
    }
    config
}

fn porta_e_token_da_ponte(ponte: &str) -> Result<(u16, String), String> {
    let texto = std::fs::read_to_string(ponte).map_err(|e| format!(
        "casca_mesa_registro: recebido arquivo da ponte {ponte:?} ({e}); esperado JSON com porta e token."
    ))?;
    let valor: serde_json::Value = serde_json::from_str(&texto).map_err(|_| format!(
        "casca_mesa_registro: recebido arquivo da ponte {ponte:?}; esperado JSON com porta e token."
    ))?;
    let porta = valor.get("port").and_then(|v| v.as_u64()).and_then(|v| u16::try_from(v).ok());
    let token = valor.get("token").and_then(|v| v.as_str()).filter(|v| !v.is_empty());
    match (porta, token) {
        (Some(porta), Some(token)) => Ok((porta, token.to_string())),
        _ => Err(format!(
            "casca_mesa_registro: recebido arquivo da ponte {ponte:?}; esperado {{port: número, token: texto}}."
        )),
    }
}

/// O servidor MCP e tudo que ele importa, copiado para a pasta da casca. O
/// `mesa-mcp.mjs` vai por último: quando ele chega, o resto já está lá.
const ARQUIVOS_MCP: [(&str, &str); 6] = [
    ("expressao.mjs", include_str!("expressao.mjs")),
    ("contaconferida.core.mjs", include_str!("contaconferida.core.mjs")),
    ("conferir-conta.mjs", include_str!("conferir-conta.mjs")),
    ("guia-conferir.mjs", include_str!("guia-conferir.mjs")),
    ("mesa-guias.mjs", include_str!("mesa-guias.mjs")),
    ("mesa-mcp.mjs", include_str!("mesa-mcp.mjs")),
];

fn gravar_arquivos_mcp(dir: &Path) -> Result<(), String> {
    for (nome, conteudo) in ARQUIVOS_MCP {
        crate::config::gravar_atomico(&dir.join(nome), conteudo.as_bytes())
            .map_err(|e| format!("casca_mesa_registro: recebido arquivo do MCP {nome:?} ({e}); esperado escrita na pasta da casca."))?;
    }
    Ok(())
}

/// Escolhe o transporte do MCP: tenta o servidor HTTP em processo e, se ele
/// falhar ao subir, cai automaticamente para o caminho local (`mesa-mcp.mjs`).
pub(crate) fn escolher_registro_mcp<FHttp, FLocal>(
    pasta: &str,
    tentar_http: FHttp,
    fallback_local: FLocal,
) -> Result<RegistroMesaHost, String>
where
    FHttp: FnOnce() -> Result<(String, String), String>,
    FLocal: FnOnce() -> Result<ConfigMcpHost, String>,
{
    match tentar_http() {
        Ok((url, token)) => Ok(RegistroMesaHost {
            config: montar_config_mcp_remoto(url, &token),
            pasta: pasta.to_string(),
        }),
        Err(erro_http) => {
            diag!("[mesa-mcp] servidor HTTP local indisponível ({erro_http}); usando fallback local");
            let config = fallback_local()?;
            Ok(RegistroMesaHost {
                config,
                pasta: pasta.to_string(),
            })
        }
    }
}

fn preparar_config_local_host(
    app: &AppHandle,
    estado: &EstadoMesa,
    dir: &str,
    conversa: &str,
    papel: Papel,
    ingles: bool,
) -> Result<ConfigMcpHost, String> {
    let node = crate::mesa::encontrar_node();
    let motor = escolher_motor(
        node.clone().filter(|node| node_serve(node)),
        || crate::opencode_processo::detectar(Path::new(dir)),
    ).or(node.map(Motor::Node)).ok_or_else(|| {
        "casca_mesa_registro: recebido computador sem Node e sem o binário do OpenCode; esperado um dos dois para subir o servidor MCP mesa.".to_string()
    })?;
    let (Motor::Node(executavel) | Motor::OpenCode(executavel)) = motor.clone();
    let ponte = format!("{dir}/mesa-ponte.json");
    let script = format!("{dir}/mesa-mcp.mjs");
    estado.iniciar_ponte(app, &ponte)?;
    gravar_arquivos_mcp(Path::new(dir))?;
    let (porta, token) = porta_e_token_da_ponte(&ponte)?;
    Ok(com_motor(&motor, montar_config_mcp_host(executavel, script, ponte, &token, porta, conversa, papel, ingles)))
}

/// Prepara o MCP para a pasta validada: primeiro tenta o servidor HTTP em
/// processo (zero processos Node/Bun); se falhar, cai para a ponte + script
/// locais (`mesa-mcp.mjs`).
pub(crate) fn preparar_registro_mesa_host(
    app: &AppHandle,
    estado: &EstadoMesa,
    pasta: &str,
    papel: Papel,
    ingles: bool,
) -> Result<RegistroMesaHost, String> {
    if let Papel::Livro(id) = papel {
        if id.len() != 64 || !id.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')) {
            return Err(format!("casca_mesa_registro: recebido livro {id:?}; esperado sha256 em 64 hex minúsculos."));
        }
    }
    let (dir, runtime) = runtime_da_casca();
    let real = validar_pasta_mcp_no_runtime(&runtime, pasta)?;
    let conversa = real.file_name().and_then(|nome| nome.to_str()).unwrap_or_default();
    escolher_registro_mcp(
        pasta,
        || estado.registrar_mcp_http(app, pasta, conversa, papel, ingles),
        || preparar_config_local_host(app, estado, &dir, conversa, papel, ingles),
    )
}

/// Mantido para compatibilidade do boot: valida a pasta e materializa ponte e
/// scripts, mas sua saída IPC é vazia — o renderer não recebe mais os meios de
/// executar o MCP.
#[tauri::command]
pub fn casca_mesa_registro(
    app: AppHandle,
    estado: State<'_, EstadoMesa>,
    pasta: String,
) -> Result<(), String> {
    preparar_registro_mesa_host(&app, &estado, &pasta, Papel::Principal, false).map(|_| ())
}

pub(crate) fn rota_mcp_da_pasta(pasta: &str) -> String {
    let consulta = crate::tutor_acl::codificar_componente_query(pasta);
    format!("/api/experimental/mcp/mesa?location[directory]={consulta}")
}

pub(crate) fn corpo_config_mcp(config: &ConfigMcpHost) -> String {
    match config {
        ConfigMcpHost::Remoto { url, headers } => serde_json::json!({
            "config": {
                "type": "remote",
                "url": url,
                "headers": headers,
                "oauth": false,
                "enabled": true,
                "codemode": false,
            }
        }).to_string(),
        ConfigMcpHost::Local { command, environment } => serde_json::json!({
            "config": {
                "type": "local",
                "command": command,
                "environment": environment,
                "enabled": true,
                "codemode": false,
            }
        }).to_string(),
    }
}

/// Sequência de registro com envio injetado: o DELETE de substituição é
/// best-effort como na 1.5.3; o PUT precisa chegar e devolver 2xx.
pub(crate) fn executar_registro_mcp<F>(
    registro: &RegistroMesaHost,
    replace: bool,
    mut enviar: F,
) -> Result<ResultadoRegistroMcp, String>
where
    F: FnMut(&str, &str, Option<&str>) -> Result<u16, String>,
{
    let rota = rota_mcp_da_pasta(&registro.pasta);
    if replace {
        let _ = enviar("DELETE", &rota, None);
    }
    let corpo = corpo_config_mcp(&registro.config);
    let status = enviar("PUT", &rota, Some(&corpo))?;
    Ok(ResultadoRegistroMcp { status, connected: (200..300).contains(&status) })
}

/// Registro MCP de alto nível: do renderer vêm `pasta`, `replace`, o papel da
/// conversa e o `idioma` do tutor (só "en" muda algo; o resto vira pt-BR). O host valida a pasta, monta o corpo e executa DELETE/PUT.
#[tauri::command]
pub async fn casca_mesa_mcp_registrar(
    app: AppHandle,
    pasta: String,
    replace: Option<bool>,
    livro: Option<String>,
    lateral: Option<bool>,
    idioma: Option<String>,
) -> Result<ResultadoRegistroMcp, String> {
    let substituir = replace.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || {
        let papel = match livro.as_deref() {
            Some(id) => Papel::Livro(id),
            None if lateral == Some(true) => Papel::Lateral,
            None => Papel::Principal,
        };
        /* Conferir o Node pode levar alguns segundos: fica fora das tarefas do app. */
        let registro = preparar_registro_mesa_host(
            &app, &app.state::<EstadoMesa>(), &pasta, papel, idioma.as_deref() == Some("en"),
        )?;
        executar_registro_mcp(&registro, substituir, |metodo, rota, corpo| {
            crate::tutor::pedido_http_autenticado(
                &app,
                metodo,
                rota,
                corpo,
                crate::tutor_acl::PRAZO_PADRAO_HTTP,
            ).map(|resposta| resposta.status).map_err(|erro| erro.message)
        })
    }).await.map_err(|e| format!(
        "casca_mesa_mcp_registrar: recebido join da tarefa de registro ({e}); esperado execução completa do DELETE/PUT host."
    ))?
}

#[cfg(test)]
mod testes;
