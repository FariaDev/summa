//! PDF solto no chat (R4 da revisão geral B.11), porte de
//! `desk/chat-pdf-host.cjs` + `desk/chat-pdf-grants.cjs` da 1.5.3:
//! `chat-pdf-grants.json` na pasta isolada da casca, concessões por
//! conversa. Só o anexo concede; o envio reautoriza sem conceder —
//! caminho fora da lista recusa o envio inteiro, concedido sumido sai
//! do envio com o motivo em `ignorados` (o `onSkip` fiel vai ao log).
//! A validação do solto é a do leitor (`validateDroppedPdf`):
//! forma/cabeçalho viram `err.chatpdf.notFile`/`err.drop.*` em texto
//! pt-BR plano (a convenção do porte; ver RESULTADO-B11-R4.md).
//! A contagem de páginas é do shim (pdf.js, como o renderer oculto
//! fiel); aqui entram validar (antes de contar) e conceder (depois),
//! na mesma ordem do `attach` fiel.

use serde::Serialize;
use serde_json::{Map, Value};
use std::path::Path;

pub const FILE: &str = "chat-pdf-grants.json";
const MAX_GRANTS: usize = 64;
const MAX_PATH: usize = 4096;
pub(crate) const MAX_BYTES: u64 = 80 * 1024 * 1024;

const NAO_ARQUIVO: &str = "Solte uma imagem ou um PDF deste computador.";
const PASTA: &str = "Solte um arquivo PDF, não uma pasta.";
const CABECA_INVALIDA: &str = "O arquivo não contém um cabeçalho PDF válido.";

/// `{name, path}` que o `attach` fiel devolve (o `path` é o realpath).
#[derive(Debug, Serialize)]
pub struct ChatPdfAnexado {
    pub name: String,
    pub path: String,
}

/// Fato reautorizado para o bloco do prompt: nome do disco, caminho
/// real e as páginas que o renderer guardou no anexo.
#[derive(Debug, Serialize)]
pub struct FatoChatPdf {
    pub name: String,
    pub path: String,
    pub pages: u64,
}

/// Saída do `authorize` fiel: os que seguem e o motivo de cada pulado.
#[derive(Debug, Serialize)]
pub struct Autorizados {
    pub pdfs: Vec<FatoChatPdf>,
    pub ignorados: Vec<String>,
}

fn nome_base(caminho: &str) -> String {
    Path::new(caminho)
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .filter(|n| !n.is_empty())
        .unwrap_or_else(|| "PDF".to_string())
}

/// O `failureDetail` fiel em texto plano: o caminho inteiro sai (fica o
/// nome), as marcas privadas achatam e o corte é 300 caracteres.
fn detalhe_falha(texto: &str, arquivo: &str) -> String {
    let nomeado = if arquivo.is_empty() {
        texto.to_string()
    } else {
        texto.replace(arquivo, &nome_base(arquivo))
    };
    let achatado: String = nomeado
        .chars()
        .filter(|c| *c != '\u{E000}' && *c != '\u{E002}')
        .map(|c| if c == '\u{E001}' { ' ' } else { c })
        .collect();
    achatado.chars().take(300).collect()
}

fn nao_lido(nome: &str, detalhe: &str) -> String {
    format!("Não foi possível ler {nome} ({detalhe}).")
}

/// Erro do crivo do solto: texto do host, ou o erro cru de IO com o
/// código estilo Node (`ENOENT`…) que o `authorize` cita no pulo.
enum ErroSoltado {
    Texto(String),
    Cru { codigo: String, texto: String },
}

fn codigo_io(erro: &std::io::Error) -> &'static str {
    match erro.kind() {
        std::io::ErrorKind::NotFound => "ENOENT",
        std::io::ErrorKind::PermissionDenied => "EACCES",
        _ => "",
    }
}

fn erro_stat(caminho: &str, erro: &std::io::Error) -> ErroSoltado {
    let codigo = codigo_io(erro);
    let texto = match codigo {
        "ENOENT" => format!("ENOENT: no such file or directory, stat '{caminho}'"),
        "EACCES" => format!("EACCES: permission denied, stat '{caminho}'"),
        _ => erro.to_string(),
    };
    ErroSoltado::Cru {
        codigo: codigo.to_string(),
        texto,
    }
}

/// O `dropped` fiel (`validateDroppedPdf` + remap para `notFile`):
/// forma e extensão, arquivo regular (via fd único, sem seguir symlink em
/// Unix) e `%PDF-x.y` nos 1024 bytes.
fn solto(caminho: &str) -> Result<(String, String, u64), ErroSoltado> {
    if caminho.is_empty()
        || caminho.len() > MAX_PATH
        || !Path::new(caminho).is_absolute()
        || !Path::new(caminho)
            .extension()
            .is_some_and(|x| x.eq_ignore_ascii_case("pdf"))
    {
        return Err(ErroSoltado::Texto(NAO_ARQUIVO.to_string()));
    }
    let mut arq = crate::concessoes::abrir_arquivo_sem_seguir(Path::new(caminho)).map_err(|e| {
        #[cfg(windows)]
        if e.kind() == std::io::ErrorKind::PermissionDenied && Path::new(caminho).is_dir() {
            return ErroSoltado::Texto(PASTA.to_string());
        }
        erro_stat(caminho, &e)
    })?;
    let meta = arq.metadata().map_err(|e| erro_stat(caminho, &e))?;
    if !meta.is_file() {
        return Err(ErroSoltado::Texto(PASTA.to_string()));
    }
    let mut cabeca = [0u8; 1024];
    let lidos = crate::concessoes::ler_inicio_arquivo(&mut arq, &mut cabeca).map_err(|e| {
        ErroSoltado::Cru {
            codigo: codigo_io(&e).to_string(),
            texto: e.to_string(),
        }
    })?;
    if !crate::concessoes::tem_cabecalho_pdf(&cabeca[..lidos]) {
        return Err(ErroSoltado::Texto(CABECA_INVALIDA.to_string()));
    }
    Ok((nome_base(caminho), caminho.to_string(), meta.len()))
}

/// O `measured` fiel: maior que 80 MB recusa (tamanho vindo do mesmo fd).
fn medir_tamanho(tamanho: u64) -> Result<(), String> {
    if tamanho > MAX_BYTES {
        return Err(format!(
            "O PDF tem {tamanho} bytes. Esperado: até 80 MB."
        ));
    }
    Ok(())
}

fn texto_visivel(erro: ErroSoltado) -> String {
    match erro {
        ErroSoltado::Texto(t) => t,
        ErroSoltado::Cru { texto, .. } => texto,
    }
}

/// Valida sem conceder: a primeira metade do `attach` fiel (o shim
/// conta as páginas entre validar e conceder, como o host conta entre
/// `measured` e `accept`).
pub fn validar(caminho: &str) -> Result<ChatPdfAnexado, String> {
    let (name, path, tamanho) = solto(caminho).map_err(texto_visivel)?;
    medir_tamanho(tamanho)?;
    Ok(ChatPdfAnexado { name, path })
}

/// O realpath do caminho exato (o `resolve(…, {exact})` fiel): sem
/// canonicalizar, a recusa do `resolveTutorPdf`.
fn real_exato(caminho: &str) -> Result<String, String> {
    match crate::caminho::canonico(caminho) {
        Ok(real) if real
            .extension()
            .is_some_and(|x| x.eq_ignore_ascii_case("pdf")) =>
        {
            Ok(real.to_string_lossy().into_owned())
        }
        _ => Err(format!(
            "PDF recusado: recebi {caminho:?}. Esperado: um PDF da biblioteca da Mesa, ou um .pdf na mesma pasta de um PDF que a biblioteca já autorizou (caminho absoluto, sem (p. N) nem #page=). Para autorizar outro arquivo, abra-o na Mesa."
        )),
    }
}

fn caminho_loja(dir: &Path) -> std::path::PathBuf {
    dir.join(FILE)
}

/// Leitura tolerante do `chat-pdf-grants.json` (`storeFrom` fiel):
/// arquivo torto vira loja vazia; por sessão, strings de até 4096,
/// as últimas 64.
fn ler_loja(dir: &Path) -> Map<String, Value> {
    let Ok(texto) = crate::config::ler_texto_com_retry(&caminho_loja(dir)) else {
        return Map::new();
    };
    let Ok(bruto) = serde_json::from_str::<Value>(&texto) else {
        return Map::new();
    };
    let Some(obj) = bruto.as_object() else {
        return Map::new();
    };
    let mut out = Map::new();
    for (chave, valor) in obj {
        if chave.is_empty() || chave == "__proto__" {
            continue;
        }
        let Some(lista) = valor.as_array() else {
            continue;
        };
        let paths: Vec<Value> = lista
            .iter()
            .filter_map(|item| item.as_str())
            .filter(|item| !item.is_empty() && item.len() <= MAX_PATH)
            .map(|item| Value::String(item.to_string()))
            .collect();
        if !paths.is_empty() {
            let ultimos = paths[paths.len().saturating_sub(MAX_GRANTS)..].to_vec();
            out.insert(chave.clone(), Value::Array(ultimos));
        }
    }
    out
}

/// Gravação atômica pelo caminho único do projeto. Erro sobe nomeado.
fn gravar_loja(dir: &Path, loja: &Map<String, Value>) -> Result<(), String> {
    let arquivo = caminho_loja(dir);
    let carga = Value::Object(loja.clone()).to_string();
    crate::config::gravar_atomico(&arquivo, carga.as_bytes()).map_err(|e| {
        format!(
            "casca_chat_pdf_conceder: recebido diretório {:?} com {} bytes; esperado escrita atômica em {:?}: {e}",
            dir.display(),
            carga.len(),
            arquivo.display()
        )
    })
}

/// As concessões da conversa (`chatPdfGrants.list` fiel).
pub fn concedidos(dir: &Path, sessao: &str) -> Vec<String> {
    let loja = ler_loja(dir);
    loja.get(sessao)
        .and_then(|v| v.as_array())
        .map(|lista| {
            lista
                .iter()
                .filter_map(|item| item.as_str().map(str::to_string))
                .collect()
        })
        .unwrap_or_default()
}

/// Concede o caminho real nesta conversa (`grant` fiel): a segunda
/// metade do `attach`, depois da contagem.
fn conceder(dir: &Path, sessao: &str, caminho_real: &str) -> Result<String, String> {
    if caminho_real.is_empty() || caminho_real.len() > MAX_PATH {
        return Err(format!(
            "casca_chat_pdf_conceder: caminho inválido; esperado string de 1 a {MAX_PATH}."
        ));
    }
    if sessao.trim().is_empty() {
        return Err("casca_chat_pdf_conceder: sessão vazia; esperado a sessão corrente.".to_string());
    }
    let mut loja = ler_loja(dir);
    let mut atual: Vec<Value> = loja
        .get(sessao)
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    if !atual.iter().any(|item| item.as_str() == Some(caminho_real)) {
        atual.push(Value::String(caminho_real.to_string()));
        let ultimos = atual[atual.len().saturating_sub(MAX_GRANTS)..].to_vec();
        loja.insert(sessao.to_string(), Value::Array(ultimos));
        gravar_loja(dir, &loja)?;
    }
    Ok(caminho_real.to_string())
}

/// Anexar inteiro (a segunda metade): revalida, resolve o caminho
/// real e concede nesta conversa. O arquivo não é copiado.
pub fn anexar(dir: &Path, sessao: &str, caminho: &str) -> Result<ChatPdfAnexado, String> {
    let validado = validar(caminho)?;
    let real = real_exato(caminho)?;
    conceder(dir, sessao, &real)?;
    Ok(ChatPdfAnexado {
        name: validado.name,
        path: real,
    })
}

/// A entrada concedida que corresponde ao caminho do renderer: a
/// string exata ou o mesmo realpath (a forma NFC/NFD da fiel vira a
/// canonicalização dos dois lados, como no resolver do porte).
fn entrada_concedida<'a>(caminho: &str, concedidos: &'a [String]) -> Option<&'a String> {
    let canonico = crate::caminho::canonico(caminho).ok();
    concedidos.iter().find(|entry| {
        entry.as_str() == caminho
            || (canonico.is_some()
                && crate::caminho::canonico(entry).ok().as_ref() == canonico.as_ref())
    })
}

/// Reabre o concedido para o envio; `Err` é a mensagem do pulo
/// (`onSkip` fiel) — inclusive o duplo embrulho do `measured`.
fn reabrir(entry: &str) -> Result<String, String> {
    let base = nome_base(entry);
    let (_name, _path, tamanho) = match solto(entry) {
        Ok(tripla) => tripla,
        Err(ErroSoltado::Texto(t)) => {
            return Err(nao_lido(&base, &detalhe_falha(&t, entry)));
        }
        Err(ErroSoltado::Cru { codigo, texto }) => {
            let detalhe = if codigo.is_empty() {
                detalhe_falha(&texto, entry)
            } else {
                codigo
            };
            return Err(nao_lido(&base, &detalhe));
        }
    };
    if let Err(erro) = medir_tamanho(tamanho) {
        return Err(nao_lido(&base, &detalhe_falha(&erro, entry)));
    }
    real_exato(entry).map_err(|recusa| nao_lido(&base, &detalhe_falha(&recusa, entry)))
}

/// O `authorize` fiel: não concede nada. Caminho fora da lista da
/// conversa recusa o envio inteiro; concedido ilegível sai com o
/// motivo em `ignorados` e os outros seguem, com as páginas do fato.
pub fn autorizar(dir: &Path, sessao: &str, bruto: &Value) -> Result<Autorizados, String> {
    let concedidos = concedidos(dir, sessao);
    let mut pdfs = Vec::new();
    let mut ignorados = Vec::new();
    for fato in crate::pending::normalizar_pdfs(bruto) {
        let caminho = fato["path"].as_str().unwrap_or("").to_string();
        let paginas = fato["pages"].as_u64().unwrap_or(1);
        let Some(entry) = entrada_concedida(&caminho, &concedidos) else {
            return Err(format!(
                "PDF recusado: {} não foi anexado nesta sessão. Solte o arquivo na sessão de novo.",
                nome_base(&caminho)
            ));
        };
        let entry = entry.clone();
        match reabrir(&entry) {
            Ok(real) => pdfs.push(FatoChatPdf {
                name: nome_base(&entry),
                path: real,
                pages: paginas,
            }),
            Err(motivo) => ignorados.push(motivo),
        }
    }
    Ok(Autorizados { pdfs, ignorados })
}

pub(crate) fn validar_com_concessao(
    caminho: &str,
    concessoes: &crate::concessoes::EstadoConcessoes,
) -> Result<ChatPdfAnexado, String> {
    if !concessoes.eh_candidato_chat_ou_solto(Path::new(caminho)) {
        return Err(format!(
            "casca_chat_pdf_validar: recebido {caminho:?} sem seleção ou arraste real no chat; esperado PDF escolhido ou solto pelo usuário."
        ));
    }
    validar(caminho)
}

#[tauri::command]
pub fn casca_chat_pdf_validar(
    concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>,
    caminho: String,
) -> Result<ChatPdfAnexado, String> {
    validar_com_concessao(&caminho, &concessoes)
}

pub(crate) fn anexar_com_concessao(
    dir: &Path,
    sessao: &str,
    caminho: &str,
    concessoes: &crate::concessoes::EstadoConcessoes,
) -> Result<ChatPdfAnexado, String> {
    if !concessoes.eh_candidato_chat_ou_solto(Path::new(caminho)) {
        return Err(format!(
            "casca_chat_pdf_conceder: recebido {caminho:?} sem seleção ou arraste real no chat; esperado PDF escolhido ou solto pelo usuário."
        ));
    }
    anexar(dir, sessao, caminho)
}

fn anexar_no_dir_host(
    dir_host: &Path,
    dir_renderer: &Path,
    sessao: &str,
    caminho: &str,
    concessoes: &crate::concessoes::EstadoConcessoes,
) -> Result<ChatPdfAnexado, String> {
    let _ = dir_renderer;
    anexar_com_concessao(dir_host, sessao, caminho, concessoes)
}

fn autorizar_no_dir_host(dir_host: &Path, dir_renderer: &Path, sessao: &str, pdfs: &Value) -> Result<Autorizados, String> {
    let _ = dir_renderer;
    autorizar(dir_host, sessao, pdfs)
}

fn concedidos_no_dir_host(dir_host: &Path, dir_renderer: &Path, sessao: &str) -> Vec<String> {
    let _ = dir_renderer;
    concedidos(dir_host, sessao)
}

#[tauri::command]
pub fn casca_chat_pdf_conceder(
    estado: tauri::State<'_, crate::EstadoConfig>,
    concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>,
    dir_casca: String,
    sessao: String,
    caminho: String,
) -> Result<ChatPdfAnexado, String> {
    let dir_host = crate::casca_dir_do_estado(&estado, "casca_chat_pdf_conceder")?;
    anexar_no_dir_host(Path::new(&dir_host), Path::new(&dir_casca), &sessao, &caminho, &concessoes)
}

#[tauri::command]
pub fn casca_chat_pdf_autorizar(
    estado: tauri::State<'_, crate::EstadoConfig>,
    dir_casca: String,
    sessao: String,
    pdfs: Value,
) -> Result<Autorizados, String> {
    let dir_host = crate::casca_dir_do_estado(&estado, "casca_chat_pdf_autorizar")?;
    autorizar_no_dir_host(Path::new(&dir_host), Path::new(&dir_casca), &sessao, &pdfs)
}

#[tauri::command]
pub fn casca_chat_pdf_concedidos(
    estado: tauri::State<'_, crate::EstadoConfig>,
    dir_casca: String,
    sessao: String,
) -> Result<Vec<String>, String> {
    let dir_host = crate::casca_dir_do_estado(&estado, "casca_chat_pdf_concedidos")?;
    Ok(concedidos_no_dir_host(Path::new(&dir_host), Path::new(&dir_casca), &sessao))
}

#[cfg(test)]
mod testes_chatpdf {
    use super::*;
    use serde_json::json;
    use std::sync::atomic::{AtomicUsize, Ordering};

    static CONTADOR: AtomicUsize = AtomicUsize::new(0);

    fn pasta_temporaria() -> std::path::PathBuf {
        let n = CONTADOR.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!("mesa-chatpdf-{}-{n}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn escrever_pdf(dir: &Path, nome: &str) -> std::path::PathBuf {
        let arquivo = dir.join(nome);
        std::fs::write(&arquivo, b"%PDF-1.7\nconteudo sintetico\n%%EOF\n").unwrap();
        arquivo
    }

    #[test]
    fn validar_e_anexar_concede_so_nesta_sessao_sem_copiar() {
        let dir = pasta_temporaria();
        let arquivo = escrever_pdf(&dir, "Aula.pdf");
        let caminho = arquivo.to_string_lossy().into_owned();
        let validado = validar(&caminho).unwrap();
        assert_eq!(validado.name, "Aula.pdf");
        assert_eq!(validado.path, caminho);
        assert!(concedidos(&dir, "sessao-a").is_empty(), "validar não concede");
        let anexado = anexar(&dir, "sessao-a", &caminho).unwrap();
        let real = crate::caminho::canonico(&arquivo).unwrap().to_string_lossy().into_owned();
        assert_eq!(anexado.name, "Aula.pdf");
        assert_eq!(anexado.path, real);
        assert_eq!(concedidos(&dir, "sessao-a"), vec![real.clone()]);
        assert!(concedidos(&dir, "sessao-b").is_empty());
        assert!(dir.join(FILE).is_file());
        assert!(!dir.join("chat-pdf-grants.json.tmp").exists());
        let de_novo = anexar(&dir, "sessao-a", &caminho).unwrap();
        assert_eq!(de_novo.path, real);
        assert_eq!(concedidos(&dir, "sessao-a").len(), 1, "grant repetido não duplica");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn validar_nomeia_os_erros_fieis() {
        let dir = pasta_temporaria();
        let txt = dir.join("notas.txt");
        std::fs::write(&txt, b"%PDF-1.7").unwrap();
        assert_eq!(validar(&txt.to_string_lossy()).unwrap_err(), NAO_ARQUIVO);
        assert_eq!(validar("relativo.pdf").unwrap_err(), NAO_ARQUIVO);
        let sumido = dir.join("sumido.pdf").to_string_lossy().into_owned();
        let erro = validar(&sumido).unwrap_err();
        assert!(erro.starts_with("ENOENT:"), "recebido: {erro}");
        assert!(erro.contains("sumido.pdf"), "recebido: {erro}");
        let pasta = dir.join("Pasta.pdf");
        std::fs::create_dir_all(&pasta).unwrap();
        assert_eq!(validar(&pasta.to_string_lossy()).unwrap_err(), PASTA);
        let falso = dir.join("falso.pdf");
        std::fs::write(&falso, b"isto nao e pdf").unwrap();
        assert_eq!(validar(&falso.to_string_lossy()).unwrap_err(), CABECA_INVALIDA);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn anexar_inexistente_nao_grava_nada() {
        let dir = pasta_temporaria();
        let caminho = dir.join("nada.pdf").to_string_lossy().into_owned();
        assert!(anexar(&dir, "sessao-a", &caminho).is_err());
        assert!(!dir.join(FILE).exists());
        assert!(concedidos(&dir, "sessao-a").is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn validar_recusa_acima_de_80mb_com_os_bytes() {
        let dir = pasta_temporaria();
        let arquivo = dir.join("grande.pdf");
        std::fs::write(&arquivo, b"%PDF-1.7\n").unwrap();
        let gigante = std::fs::OpenOptions::new().write(true).open(&arquivo).unwrap();
        gigante.set_len(MAX_BYTES + 1).unwrap();
        let erro = validar(&arquivo.to_string_lossy()).unwrap_err();
        assert_eq!(erro, format!("O PDF tem {} bytes. Esperado: até 80 MB.", MAX_BYTES + 1));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn autorizar_recusa_nao_concedido_sem_gravar_e_sem_a_pasta() {
        let dir = pasta_temporaria();
        let arquivo = escrever_pdf(&dir, "Segredo.pdf");
        let caminho = arquivo.to_string_lossy().into_owned();
        let erro = autorizar(&dir, "sessao-a", &json!([{"name":"Segredo.pdf","path":caminho,"pages":1}]))
            .unwrap_err();
        assert_eq!(
            erro,
            "PDF recusado: Segredo.pdf não foi anexado nesta sessão. Solte o arquivo na sessão de novo."
        );
        assert!(!erro.contains(&dir.to_string_lossy().into_owned()), "a recusa não leva a pasta: {erro}");
        assert!(!dir.join(FILE).exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn autorizar_pula_o_sumido_com_so_o_nome_e_os_outros_seguem() {
        let dir = pasta_temporaria();
        let aula = escrever_pdf(&dir, "Aula.pdf");
        let sumida = escrever_pdf(&dir, "Sumido.pdf");
        let aula_real = anexar(&dir, "sessao-a", &aula.to_string_lossy()).unwrap();
        let sumida_real = anexar(&dir, "sessao-a", &sumida.to_string_lossy()).unwrap();
        std::fs::remove_file(&sumida).unwrap();
        let saída = autorizar(
            &dir,
            "sessao-a",
            &json!([
                {"name":"Sumido.pdf","path":sumida_real.path,"pages":2},
                {"name":"Aula.pdf","path":aula_real.path,"pages":9},
            ]),
        )
        .unwrap();
        assert_eq!(saída.pdfs.len(), 1);
        assert_eq!(saída.pdfs[0].path, aula_real.path);
        assert_eq!(saída.pdfs[0].name, "Aula.pdf");
        assert_eq!(saída.pdfs[0].pages, 9, "as páginas são as do fato guardado");
        assert_eq!(saída.ignorados, vec![nao_lido("Sumido.pdf", "ENOENT")]);
        assert!(!saída.ignorados[0].contains(&dir.to_string_lossy().into_owned()));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn autorizar_outra_sessao_recusa_e_fato_invalido_cai_fora() {
        let dir = pasta_temporaria();
        let arquivo = escrever_pdf(&dir, "Aula.pdf");
        let anexado = anexar(&dir, "sessao-a", &arquivo.to_string_lossy()).unwrap();
        let erro = autorizar(&dir, "sessao-b", &json!([{"path":anexado.path,"pages":1}])).unwrap_err();
        assert!(erro.contains("não foi anexado nesta sessão"), "{erro}");
        let vazio = autorizar(&dir, "sessao-a", &json!([{"path":"relativo.pdf","pages":1}, 42])).unwrap();
        assert!(vazio.pdfs.is_empty() && vazio.ignorados.is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn loja_tolerante_teto_de_64_e_sessao_vazia() {
        let dir = pasta_temporaria();
        let aula_path = escrever_pdf(&dir, "Aula.pdf").to_string_lossy().into_owned();
        assert!(anexar(&dir, "", &aula_path).is_err());
        assert!(anexar(&dir, "   ", &aula_path).is_err());
        std::fs::write(dir.join(FILE), "{torto").unwrap();
        assert!(concedidos(&dir, "sessao-a").is_empty());
        let paths: Vec<Value> = (0..70)
            .map(|i| Value::String(format!("/tmp/p{i}.pdf")))
            .collect();
        std::fs::write(
            dir.join(FILE),
            json!({"sessao-a": paths, "": ["/tmp/x.pdf"], "__proto__": ["/tmp/y.pdf"]}).to_string(),
        )
        .unwrap();
        let lista = concedidos(&dir, "sessao-a");
        assert_eq!(lista.len(), 64);
        assert_eq!(lista[0], "/tmp/p6.pdf");
        assert_eq!(lista[63], "/tmp/p69.pdf");
        assert!(concedidos(&dir, "").is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn dir_renderer_fora_da_casca_eh_ignorado_na_concessao_e_na_leitura() {
        let raiz = pasta_temporaria();
        let host = raiz.join("host");
        let fora = raiz.join("fora");
        std::fs::create_dir_all(&host).unwrap();
        std::fs::create_dir_all(&fora).unwrap();
        let arquivo = escrever_pdf(&raiz, "Aula.pdf");
        let concessoes_estado = crate::concessoes::EstadoConcessoes::novo();
        concessoes_estado.conceder_candidato_chat_pdf(&arquivo).unwrap();

        let anexado = anexar_no_dir_host(
            &host,
            &fora,
            "sessao-a",
            &arquivo.to_string_lossy(),
            &concessoes_estado,
        )
        .unwrap();
        assert!(host.join(FILE).is_file(), "a concessão tem de gravar no dir_host");
        assert!(!fora.join(FILE).exists(), "o dirCasca do renderer não pode receber escrita");
        assert_eq!(concedidos_no_dir_host(&host, &fora, "sessao-a"), vec![anexado.path.clone()]);

        let autorizado = autorizar_no_dir_host(
            &host,
            &fora,
            "sessao-a",
            &json!([{"name":"Aula.pdf","path":anexado.path,"pages":3}]),
        )
        .unwrap();
        assert_eq!(autorizado.pdfs.len(), 1);
        assert_eq!(autorizado.pdfs[0].pages, 3);
        let _ = std::fs::remove_dir_all(&raiz);
    }

    #[test]
    fn falha_no_rename_preserva_destino_e_limpa_temporario() {
        let dir = pasta_temporaria();
        let destino = dir.join(FILE);
        std::fs::create_dir_all(&destino).unwrap();
        let erro = conceder(&dir, "sessao-a", "/tmp/Aula.pdf").unwrap_err();
        assert!(destino.is_dir(), "destino preservado");
        assert!(erro.contains("recebido") && erro.contains("esperado"), "{erro}");
        let sobras: Vec<String> = std::fs::read_dir(&dir)
            .unwrap()
            .flatten()
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .filter(|nome| nome.contains(".tmp"))
            .collect();
        assert!(sobras.is_empty(), "temporários sobrando: {sobras:?}");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
