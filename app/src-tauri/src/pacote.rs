// B.11 R3: pacote de matéria `.mesa-materia` (packages/package-*.cjs
// fiéis) — exportar com manifesto e hash por arquivo, prévia sem escrita
// e importação para destino NOVO, com ids/caminhos remapeados. Validação
// completa antes de qualquer escrita; o destino nunca preexiste quando a
// importação escreve; o `config.json` de dentro do pacote nunca é lido
// nem aplicado. Textos pt-BR do locale fiel.

use crate::config::CursoResolvido;
use crate::copia::{
    caminho_absoluto_texto, ler_bytes_limitado, ler_json_tolerante,
};
use crate::zipmin::{self, EntradaZip, LimitesZip};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// Destinos registrados dos imports de pacote, em memória (F4): o
/// `casca_pacote_importar` devolve um `importId` opaco e guarda aqui o
/// `destination` canônico criado; M4/M5 resolvem o pacote pelo id. Nenhum IPC
/// público escreve neste estado.
#[derive(Default)]
pub(crate) struct EstadoPacote {
    imports: Mutex<HashMap<String, String>>,
}

impl EstadoPacote {
    pub fn novo() -> Self {
        Self::default()
    }

    fn registrar_import(&self, destination: &str) -> Result<String, String> {
        let mut bytes = [0u8; 16];
        getrandom::fill(&mut bytes).map_err(|e| {
            format!("casca_pacote_importar: não foi possível gerar importId: {e}")
        })?;
        let import_id: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
        let mut imports = self.imports.lock().map_err(|_| {
            "casca_pacote_importar: trava do estado de imports envenenada; esperado estado íntegro."
                .to_string()
        })?;
        imports.insert(import_id.clone(), destination.to_string());
        Ok(import_id)
    }

    pub(crate) fn destino_do_import(&self, import_id: &str) -> Option<String> {
        self.imports
            .lock()
            .ok()
            .and_then(|imports| imports.get(import_id).cloned())
    }
}

pub const PACKAGE_FORMAT: u64 = 1;
pub const MANIFEST_NAME: &str = "mesa-package.json";
pub const PACKAGE_EXT: &str = ".mesa-materia";
const STORE_MAX_BYTES: u64 = 8 * 1024 * 1024;
const MAX_IMPORTED_TRANSCRIPT: usize = 50000;
const TRANSCRIPT_PREVIEW_CHARS: usize = 280;

fn agora_iso() -> String {
    let millis = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    crate::copia::texto_iso(millis)
}

fn agora_millis() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// `crypto.randomUUID()` fiel: 16 bytes de `/dev/urandom` (com fallback de
/// relógio+pid) no formato 8-4-4-4-12 com bits de versão/variante.
pub fn novo_id(prefixo: &str) -> String {
    let mut bytes = [0u8; 16];
    let lidos = fs::File::open("/dev/urandom")
        .and_then(|mut f| f.read_exact(&mut bytes))
        .is_ok();
    if !lidos {
        let semente = agora_millis() ^ ((std::process::id() as u64) << 32);
        let mut estado = semente.max(1);
        for i in 0..16 {
            estado ^= estado << 13;
            estado ^= estado >> 7;
            estado ^= estado << 17;
            bytes[i] = (estado & 0xff) as u8;
        }
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    let hex = |b: &[u8]| b.iter().map(|x| format!("{x:02x}")).collect::<String>();
    format!(
        "{prefixo}-{}-{}-{}-{}-{}",
        hex(&bytes[0..4]),
        hex(&bytes[4..6]),
        hex(&bytes[6..8]),
        hex(&bytes[8..10]),
        hex(&bytes[10..16])
    )
}

/// `safeDirName` fiel: limpa separadores/controles, apara pontos, colapsa
/// espaços e corta em 80 caracteres.
pub fn nome_pasta_seguro(nome: &str, fallback: &str) -> String {
    let limpo: String = nome
        .chars()
        .map(|c| {
            if "/\\:*?\"<>|".contains(c) || (c as u32) < 0x20 {
                '-'
            } else {
                c
            }
        })
        .collect();
    let sem_pontas = limpo.trim_matches('.');
    let mut colapsado = String::new();
    let mut ultimo_espaco = false;
    for c in sem_pontas.chars() {
        if c.is_whitespace() {
            if !ultimo_espaco {
                colapsado.push(' ');
            }
            ultimo_espaco = true;
        } else {
            colapsado.push(c);
            ultimo_espaco = false;
        }
    }
    let cortado: String = colapsado.trim().chars().take(80).collect();
    /* O Windows recusa pasta terminada em ponto ou espaço e nomes de dispositivo;
       o pacote feito no Mac também é aberto lá. */
    let cortado = cortado.trim_end_matches(|c: char| c == '.' || c.is_whitespace());
    if cortado.is_empty() || crate::estudo::nome_reservado_windows(cortado) {
        fallback.to_string()
    } else {
        cortado.to_string()
    }
}

struct ArquivoCaminhada {
    absoluto: PathBuf,
    rel: String,
    bytes: u64,
}

/// `walkFiles` fiel: ordenado por nome, sem symlink, limites de
/// arquivos/bytes, pastas/arquivos pulados por nome.
fn caminhar_arquivos(
    dir: &Path,
    rel: &str,
    saida: &mut Vec<ArquivoCaminhada>,
    max_arquivos: usize,
    max_bytes: u64,
    total: &mut u64,
    pastas_puladas: &[&str],
    arquivos_pulados: &[&str],
) {
    let Ok(leituras) = fs::read_dir(dir) else { return };
    let mut entradas: Vec<_> = leituras.flatten().collect();
    entradas.sort_by_key(|e| e.file_name().to_string_lossy().to_lowercase());
    for entrada in entradas {
        if saida.len() >= max_arquivos {
            return;
        }
        let nome = entrada.file_name().to_string_lossy().into_owned();
        let Ok(tipo) = entrada.file_type() else { continue };
        if tipo.is_symlink() {
            continue;
        }
        let filho = entrada.path();
        let filho_rel = if rel.is_empty() {
            nome.clone()
        } else {
            format!("{rel}/{nome}")
        };
        if tipo.is_dir() {
            if nome == ".git" || nome == "node_modules" || nome == ".DS_Store" {
                continue;
            }
            if pastas_puladas.contains(&nome.as_str()) {
                continue;
            }
            caminhar_arquivos(&filho, &filho_rel, saida, max_arquivos, max_bytes, total, pastas_puladas, arquivos_pulados);
            continue;
        }
        if !tipo.is_file() {
            continue;
        }
        if nome == ".DS_Store" || nome == "Thumbs.db" {
            continue;
        }
        if arquivos_pulados.contains(&nome.as_str()) {
            continue;
        }
        let Ok(meta) = fs::metadata(&filho) else { continue };
        if *total + meta.len() > max_bytes {
            return;
        }
        *total += meta.len();
        saida.push(ArquivoCaminhada {
            absoluto: filho,
            rel: filho_rel,
            bytes: meta.len(),
        });
    }
}

fn ler_arquivo_limitado(caminho: &Path, maximo: u64) -> Option<Vec<u8>> {
    ler_bytes_limitado(caminho, maximo)
}

/// `storeEntry` fiel: fatia `store[courseId]` serializada; teto de 8 MiB
/// no arquivo inteiro.
fn fatia_store(runtime: &Path, course_id: &str, arquivo: &str) -> Option<String> {
    let abs = runtime.join(arquivo);
    let meta = fs::metadata(&abs).ok()?;
    if meta.len() > STORE_MAX_BYTES {
        return None;
    }
    let store = ler_json_tolerante(&abs, STORE_MAX_BYTES)?;
    let fatia = store.get(course_id)?.clone();
    if fatia.is_null() {
        return None;
    }
    Some(format!("{}\n", serde_json::to_string_pretty(&fatias_bruto(&fatia)).unwrap_or_default()))
}

fn fatias_bruto(valor: &Value) -> Value {
    valor.clone()
}

/// Anotações portáteis na exportação: itens do `pdf-notes.json` do runtime
/// (forma plana `{kind,name,rel,page,quote,note,updatedAt}`) cujos
/// caminhos moram nas pastas da matéria. Sem caminho absoluto na saída.
fn notas_portateis(runtime: &Path, course_id: &str, raizes: &[PathBuf]) -> Option<String> {
    let abs = runtime.join("pdf-notes.json");
    let meta = fs::metadata(&abs).ok()?;
    if meta.len() > STORE_MAX_BYTES {
        return None;
    }
    let bruto = ler_json_tolerante(&abs, STORE_MAX_BYTES)?;
    let itens_brutos: Vec<Value> = match &bruto {
        Value::Array(lista) => lista.clone(),
        Value::Object(_) => match bruto.get("items").and_then(Value::as_array) {
            Some(lista) => lista.clone(),
            None => match bruto.get(course_id).and_then(Value::as_array) {
                Some(lista) => lista.clone(),
                None => return None,
            },
        },
        _ => return None,
    };
    let mut itens: Vec<Value> = Vec::new();
    for item in &itens_brutos {
        if !item.is_object() {
            continue;
        }
        let tem_curso = item.get("courseId").and_then(Value::as_str);
        let ref_obj = item.get("ref").filter(|r| r.is_object());
        let caminho = ref_obj
            .and_then(|r| r.get("path"))
            .and_then(Value::as_str)
            .or_else(|| item.get("path").and_then(Value::as_str))
            .unwrap_or("");
        let nome = ref_obj
            .and_then(|r| r.get("name"))
            .and_then(Value::as_str)
            .or_else(|| item.get("name").and_then(Value::as_str))
            .unwrap_or("");
        let rel = ref_obj
            .and_then(|r| r.get("rel"))
            .and_then(Value::as_str)
            .or_else(|| item.get("rel").and_then(Value::as_str))
            .unwrap_or("");
        let pagina = ref_obj
            .and_then(|r| r.get("page"))
            .or_else(|| item.get("page"))
            .and_then(Value::as_u64)
            .unwrap_or(0);
        let quote = item.get("quote").and_then(Value::as_str).unwrap_or("");
        let note = item.get("note").and_then(Value::as_str).unwrap_or("");
        if quote.trim().is_empty() && note.trim().is_empty() {
            continue;
        }
        let do_curso = match tem_curso {
            Some(c) => c == course_id,
            None => {
                !caminho.is_empty()
                    && raizes
                        .iter()
                        .any(|r| caminho == r.to_string_lossy() || caminho.starts_with(&format!("{}/", r.to_string_lossy())))
            }
        };
        if !do_curso {
            continue;
        }
        itens.push(json!({
            "kind": item.get("kind").and_then(Value::as_str).unwrap_or("nota"),
            "name": nome,
            "rel": rel,
            "page": pagina,
            "quote": quote,
            "note": note,
            "updatedAt": item.get("updatedAt").and_then(Value::as_u64).unwrap_or(0),
        }));
    }
    if itens.is_empty() {
        return None;
    }
    Some(format!(
        "{}\n",
        serde_json::to_string_pretty(&json!({"version": 1, "items": itens})).unwrap_or_default()
    ))
}

struct EntradaConversa {
    rel: String,
    engine: String,
    dados: Vec<u8>,
    nome_original: String,
}

/// Conversas da matéria (descritores Claude/OpenCode), como no fiel. Pi
/// antigo (`.jsonl`) cortado pelo Lucas 18/12: não é lido nem exportado.
/// Anexos inline do porte moram no próprio descritor, então o descritor
/// vai como está (sem a reexternação de anexos do fiel).
fn entradas_conversas(runtime: &Path, course_id: &str) -> Vec<EntradaConversa> {
    let mut saida: Vec<EntradaConversa> = Vec::new();
    let dir_conv = runtime.join("conversations");
    if let Ok(leituras) = fs::read_dir(&dir_conv) {
        let mut nomes: Vec<String> = leituras
            .flatten()
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .collect();
        nomes.sort();
        for nome in nomes {
            let engine = if nome.starts_with("claude-") && nome.ends_with(".json") {
                "claude"
            } else if nome.starts_with("opencode-") && nome.ends_with(".json") {
                "opencode"
            } else {
                continue;
            };
            let abs = dir_conv.join(&nome);
            let Some(registro) = ler_json_tolerante(&abs, 32 * 1024 * 1024) else {
                continue;
            };
            if !registro.is_object() {
                continue;
            }
            if !course_id.is_empty()
                && registro.get("courseId").and_then(Value::as_str).unwrap_or("") != course_id
            {
                continue;
            }
            let texto = format!(
                "{}\n",
                serde_json::to_string_pretty(&registro).unwrap_or_default()
            );
            saida.push(EntradaConversa {
                rel: format!("{engine}/{nome}"),
                engine: engine.to_string(),
                dados: texto.into_bytes(),
                nome_original: nome,
            });
        }
    }
    saida
}

// --- abertura/validação do pacote (package-read.cjs fiel) ---

fn js_string(valor: Option<&Value>) -> String {
    match valor {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Null) | None => "undefined".to_string(),
        Some(v) => v.to_string(),
    }
}

struct PacoteAberto {
    manifesto: Value,
    entradas: Vec<Value>,
    buffers: HashMap<String, Vec<u8>>,
}

fn abrir_pacote(buffer: &[u8]) -> Result<PacoteAberto, String> {
    let entradas_zip: Vec<EntradaZip> =
        zipmin::ler_zip(buffer, &LimitesZip::default())?;
    let mut mapa: HashMap<String, Vec<u8>> = HashMap::new();
    for entrada in entradas_zip {
        mapa.insert(entrada.nome, entrada.dados);
    }
    let Some(manifesto_bytes) = mapa.get(MANIFEST_NAME) else {
        return Err(format!("arquivo de matéria sem manifesto ({MANIFEST_NAME})"));
    };
    let manifesto: Value = serde_json::from_slice(manifesto_bytes)
        .map_err(|_| "manifesto do arquivo de matéria ilegível".to_string())?;
    if !manifesto.is_object()
        || manifesto.get("kind").and_then(Value::as_str) != Some("mesa-study-package")
    {
        return Err("manifesto não é um pacote de matéria da Summa".to_string());
    }
    let formato = manifesto.get("format").cloned().unwrap_or(Value::Null);
    let formato_num = formato.as_f64().unwrap_or(-1.0);
    if formato_num != PACKAGE_FORMAT as f64 {
        let formato_texto = match &formato {
            Value::Number(n) => match n.as_i64() {
                Some(i) => i.to_string(),
                None => n.to_string(),
            },
            outro => js_string(Some(outro)),
        };
        return Err(format!("formato de pacote não suportado ({formato_texto})"));
    }
    let Some(arquivos) = manifesto.get("files").and_then(Value::as_array).cloned() else {
        return Err("manifesto sem lista de arquivos".to_string());
    };
    if arquivos.len() > 20000 {
        return Err(format!("manifesto com arquivos demais ({})", arquivos.len()));
    }
    let kinds = ["materials", "learning", "store", "conversations"];
    let mut declarados: HashSet<String> = HashSet::new();
    declarados.insert(MANIFEST_NAME.to_string());
    let mut destinos: HashMap<String, String> = HashMap::new();
    let mut faltando: Vec<String> = Vec::new();
    let mut divergentes: Vec<String> = Vec::new();
    for item in &arquivos {
        if !item.is_object() || item.get("archivePath").and_then(Value::as_str).is_none() {
            return Err("manifesto com entrada inválida".to_string());
        }
        let archive_path = item.get("archivePath").and_then(Value::as_str).unwrap_or("");
        let rel_norm = zipmin::safe_rel_path(archive_path);
        let rel = match rel_norm {
            Some(r) if r.starts_with("payload/") => r,
            _ => return Err(format!("manifesto com caminho suspeito: {archive_path}")),
        };
        let kind = item.get("kind").and_then(Value::as_str).unwrap_or("");
        if !kinds.contains(&kind) {
            return Err(format!(
                "manifesto com tipo de arquivo desconhecido ({})",
                js_string(item.get("kind"))
            ));
        }
        let Some(payload_rel) = zipmin::safe_rel_path(&js_string(item.get("rel"))) else {
            return Err(format!(
                "manifesto com caminho relativo inválido: {}",
                js_string(item.get("rel"))
            ));
        };
        // `rel` do item precisa ser o caminho seguro como veio (sem ../):
        // safe_rel_path já recusa `.`/`..`/absoluto; a rota compara com o
        // normalizado, como no fiel.
        if rel != format!("payload/{kind}/{payload_rel}") {
            return Err(format!("manifesto com rota inconsistente: {archive_path}"));
        }
        let destino = format!("{kind}/{payload_rel}");
        let chave = destino.to_lowercase();
        if let Some(anterior) = destinos.get(&chave) {
            return Err(format!(
                "pacote tem arquivos que colidem sem diferenciar maiúsculas: \"{anterior}\" e \"{destino}\"; esperados caminhos distintos após normalização NFC e conversão para minúsculas"
            ));
        }
        destinos.insert(chave, destino);
        if kind == "conversations" {
            let engine = item.get("engine").and_then(Value::as_str).unwrap_or("");
            if !["pi", "claude", "opencode"].contains(&engine) {
                return Err(format!("sessão sem programa do tutor conhecido: {archive_path}"));
            }
        }
        declarados.insert(rel.clone());
        match mapa.get(&rel) {
            None => faltando.push(rel),
            Some(dados) => {
                let bytes_decl = item.get("bytes").and_then(Value::as_u64).unwrap_or(0);
                let hash_decl = item.get("sha256").and_then(Value::as_str).unwrap_or("");
                if dados.len() as u64 != bytes_decl || zipmin::sha256_hex(dados) != hash_decl {
                    divergentes.push(rel);
                }
            }
        }
    }
    let extras: Vec<String> = mapa
        .keys()
        .filter(|nome| !declarados.contains(*nome))
        .cloned()
        .collect();
    if !faltando.is_empty() || !divergentes.is_empty() || !extras.is_empty() {
        return Err(format!(
            "arquivo de matéria inconsistente: {} faltando, {} com hash diferente, {} não declarados",
            faltando.len(),
            divergentes.len(),
            extras.len()
        ));
    }
    Ok(PacoteAberto {
        manifesto,
        entradas: arquivos,
        buffers: mapa,
    })
}

fn planejar_destino(raiz: &str, nome: &str) -> Result<Value, String> {
    let base = caminho_absoluto_texto(raiz, "pasta de destino")?;
    if base.parent().is_none() {
        return Err(
            "Escolha uma pasta para a matéria importada (a raiz do volume não vale).".to_string(),
        );
    }
    let desejado = nome_pasta_seguro(nome, "Matéria importada");
    let mut dir = base.join(&desejado);
    let mut nome_final = desejado.clone();
    let mut contador = 1u32;
    while dir.exists() {
        contador += 1;
        nome_final = format!("{desejado} ({contador})");
        dir = base.join(&nome_final);
        if contador > 200 {
            return Err("não foi possível achar um nome livre para a matéria".to_string());
        }
    }
    Ok(json!({
        "dir": dir.to_string_lossy(),
        "name": nome_final,
        "renamed": nome_final != desejado,
    }))
}

fn ultimos_chars(texto: &str, maximo: usize) -> String {
    let total = texto.chars().count();
    if total <= maximo {
        return texto.to_string();
    }
    texto.chars().skip(total - maximo).collect()
}

fn primeiros_chars(texto: &str, maximo: usize) -> String {
    texto.chars().take(maximo).collect()
}

fn resumo_transcricao(falas: &[(String, String)]) -> Value {
    let full = falas
        .iter()
        .map(|(papel, texto)| format!("{papel}: {texto}"))
        .collect::<Vec<_>>()
        .join("\n\n");
    let texto = ultimos_chars(&full, MAX_IMPORTED_TRANSCRIPT);
    json!({
        "messages": falas.len(),
        "characters": full.chars().count(),
        "preview": primeiros_chars(&texto, TRANSCRIPT_PREVIEW_CHARS),
        "text": texto,
        "truncated": full.chars().count() > MAX_IMPORTED_TRANSCRIPT,
    })
}

fn eh_nome_pi_pacote(nome: &str) -> bool {
    nome.strip_prefix("pi-")
        .and_then(|resto| resto.strip_suffix(".jsonl"))
        .is_some_and(|digitos| !digitos.is_empty() && digitos.bytes().all(|b| b.is_ascii_digit()))
}

/// Motor nativo de uma conversa do pacote: só `claude`/`opencode`; Pi
/// antigo (`engine: pi` ou `pi-<n>.jsonl`) e desconhecidos ficam de fora
/// (cortado 18/12: não é lido, convertido nem importado).
fn motor_conversa_pacote(entrada: &Value) -> Option<&'static str> {
    let archive_path = entrada.get("archivePath").and_then(Value::as_str).unwrap_or("");
    let nome = archive_path.rsplit('/').next().unwrap_or("");
    if eh_nome_pi_pacote(nome) {
        return None;
    }
    let engine_decl = entrada.get("engine").and_then(Value::as_str).unwrap_or("");
    if engine_decl == "pi" {
        return None;
    }
    if engine_decl == "opencode" || nome.starts_with("opencode-") {
        Some("opencode")
    } else if engine_decl == "claude" || nome.starts_with("claude-") {
        Some("claude")
    } else {
        None
    }
}

fn falas_registro(registro: &Value) -> Vec<(String, String)> {
    let entradas: Vec<Value> = match registro.get("messages") {
        Some(Value::Array(lista)) => lista.clone(),
        _ => vec![registro.clone()],
    };
    let mut saida = Vec::new();
    for entrada in &entradas {
        if !entrada.is_object() {
            continue;
        }
        let fonte = match entrada.get("message") {
            Some(m @ Value::Object(_)) => m.clone(),
            _ => entrada.clone(),
        };
        let papel_de = |obj: &Value| -> Option<String> {
            match obj.get("role").and_then(Value::as_str) {
                Some("user") => Some("user".to_string()),
                Some("assistant") => Some("assistant".to_string()),
                _ => None,
            }
        };
        let Some(papel) = papel_de(&fonte).or_else(|| papel_de(entrada)) else {
            continue;
        };
        let mut textos: Vec<String> = Vec::new();
        match fonte.get("content") {
            Some(Value::String(s)) => textos.push(s.clone()),
            Some(Value::Array(partes)) => {
                for parte in partes {
                    if let Value::String(s) = parte {
                        textos.push(s.clone());
                    } else if parte.is_object()
                        && parte.get("type").and_then(Value::as_str) == Some("text")
                    {
                        if let Some(s) = parte.get("text").and_then(Value::as_str) {
                            textos.push(s.to_string());
                        }
                    }
                }
            }
            _ => {}
        }
        saida.push((papel, textos.join("\n")));
    }
    saida
}

fn transcricao_conversa(engine: &str, dados: Option<&[u8]>) -> Value {
    if engine != "claude" && engine != "opencode" {
        return resumo_transcricao(&[]);
    }
    let texto = match dados {
        Some(d) => String::from_utf8_lossy(d).into_owned(),
        None => String::new(),
    };
    let Ok(registro) = serde_json::from_str::<Value>(&texto) else {
        return resumo_transcricao(&[]);
    };
    if !registro.is_object() {
        return resumo_transcricao(&[]);
    }
    if let Some(importada) = registro.get("importedTranscript").and_then(Value::as_str) {
        if !importada.is_empty() {
            let falas = falas_registro(&registro);
            let cortado = ultimos_chars(importada, MAX_IMPORTED_TRANSCRIPT);
            return json!({
                "messages": falas.len(),
                "characters": importada.chars().count(),
                "preview": primeiros_chars(&cortado, TRANSCRIPT_PREVIEW_CHARS),
                "text": cortado,
                "truncated": importada.chars().count() > MAX_IMPORTED_TRANSCRIPT,
            });
        }
    }
    resumo_transcricao(&falas_registro(&registro))
}

fn contar_notas(dados: &[u8]) -> (usize, bool) {
    let Ok(bruto) = serde_json::from_slice::<Value>(dados) else {
        return (0, false);
    };
    let (lista, portatil) = match &bruto {
        Value::Array(a) => (a.clone(), false),
        Value::Object(_) => match bruto.get("items").and_then(Value::as_array) {
            Some(a) => (a.clone(), true),
            None => return (0, false),
        },
        _ => return (0, false),
    };
    let mut total = 0usize;
    for item in &lista {
        if !item.is_object() {
            continue;
        }
        let quote = item.get("quote").and_then(Value::as_str).unwrap_or("");
        let note = item.get("note").and_then(Value::as_str).unwrap_or("");
        if !quote.trim().is_empty() || !note.trim().is_empty() {
            total += 1;
        }
    }
    (total, portatil)
}

fn ler_pacote_do_disco(caminho: &Path) -> Result<Vec<u8>, String> {
    let meta = fs::metadata(caminho)
        .map_err(|e| format!("não foi possível ler {}: {e}", caminho.display()))?;
    if !meta.is_file() {
        return Err(format!("Arquivo não encontrado: {}", caminho.display()));
    }
    if meta.len() > LimitesZip::default().max_zip_bytes {
        return Err("zip grande demais".to_string());
    }
    fs::read(caminho).map_err(|e| format!("não foi possível ler {}: {e}", caminho.display()))
}

fn validar_arquivo_pacote(
    concessoes: &crate::concessoes::EstadoConcessoes,
    arquivo: &str,
    comando: &str,
) -> Result<PathBuf, String> {
    if arquivo.trim().is_empty() {
        return Err("Escolha o arquivo da matéria.".to_string());
    }
    concessoes.pacote_normalizado(Path::new(arquivo)).ok_or_else(|| {
        format!(
            "{comando}: recebido arquivo {arquivo:?}; esperado um pacote .mesa-materia escolhido no diálogo nativo."
        )
    })
}

fn validar_pasta_destino_backup(
    dir_host: &Path,
    concessoes: &crate::concessoes::EstadoConcessoes,
    pasta_destino: &str,
    comando: &str,
    vazio: &str,
) -> Result<PathBuf, String> {
    if pasta_destino.trim().is_empty() {
        return Err(vazio.to_string());
    }
    crate::copia::pasta_backup_autorizada(dir_host, concessoes, pasta_destino).ok_or_else(|| {
        format!(
            "{comando}: recebido pasta de destino {pasta_destino:?}; esperado uma pasta de backup escolhida no diálogo ou o destination atual do backup."
        )
    })
}

/// Núcleo testável de `casca_pacote_preparar`: valida a allowlist de arquivo
/// (pacote escolhido no diálogo) e de pasta (backup escolhido ∪ destination
/// do `mesa-backup.json` do host) antes de ler o zip ou sondar o destino.
pub(crate) fn preparar_pacote_em(
    dir_host: &Path,
    concessoes: &crate::concessoes::EstadoConcessoes,
    arquivo: &str,
    pasta_destino: &str,
    nome: &str,
) -> Result<Value, String> {
    let comando = "casca_pacote_preparar";
    let arquivo_real = validar_arquivo_pacote(concessoes, arquivo, comando)?;
    let pasta_real = validar_pasta_destino_backup(
        dir_host,
        concessoes,
        pasta_destino,
        comando,
        "Escolha a pasta onde a matéria nova vai ficar.",
    )?;
    let buffer = ler_pacote_do_disco(&arquivo_real)?;
    let aberto = abrir_pacote(&buffer)?;
    let nome_base = if nome.trim().is_empty() {
        "Matéria importada".to_string()
    } else {
        nome.to_string()
    };
    let pasta_texto = pasta_real.to_string_lossy();
    let destino = planejar_destino(&pasta_texto, &nome_base)?;
    let novo_curso_id = novo_id("materia");
    let por_tipo = |tipo: &str| -> usize {
        aberto
            .entradas
            .iter()
            .filter(|e| e.get("kind").and_then(Value::as_str) == Some(tipo))
            .count()
    };
    let mut nota_itens = 0usize;
    let mut nota_portatil = false;
    for entrada in &aberto.entradas {
        if entrada.get("kind").and_then(Value::as_str) != Some("store") {
            continue;
        }
        let eh_anotacao = entrada.get("store").and_then(Value::as_str) == Some("annotations")
            || entrada.get("rel").and_then(Value::as_str) == Some("pdf-notes.json");
        if !eh_anotacao {
            continue;
        }
        let caminho = entrada.get("archivePath").and_then(Value::as_str).unwrap_or("");
        if let Some(dados) = aberto.buffers.get(caminho) {
            let (total, portatil) = contar_notas(dados);
            if portatil {
                nota_portatil = true;
            }
            nota_itens += total;
        }
    }
    let conversas: Vec<Value> = aberto
        .entradas
        .iter()
        .filter(|e| e.get("kind").and_then(Value::as_str) == Some("conversations"))
        .filter_map(|e| {
            let motor = motor_conversa_pacote(e)?;
            let caminho = e.get("archivePath").and_then(Value::as_str).unwrap_or("");
            let engine = motor.to_string();
            Some(json!({
                "archivePath": caminho,
                "engine": engine.clone(),
                "originalName": e.get("originalName").and_then(Value::as_str).map(str::to_string).unwrap_or_else(|| {
                    caminho.rsplit('/').next().unwrap_or("").to_string()
                }),
                "transcript": transcricao_conversa(&engine, aberto.buffers.get(caminho).map(|v| v.as_slice())),
                "resume": "exported-transcript",
                "nativeResume": false,
                "bytes": e.get("bytes").and_then(Value::as_u64).unwrap_or(0),
            }))
        })
        .collect();
    let conversas_qtd = conversas.len();
    let total_bytes: u64 = aberto
        .entradas
        .iter()
        .map(|e| e.get("bytes").and_then(Value::as_u64).unwrap_or(0))
        .sum();
    let tem_conversas = aberto
        .manifesto
        .get("features")
        .and_then(|f| f.get("conversations"))
        .and_then(Value::as_bool)
        == Some(true);
    Ok(json!({
        "packageKind": aberto.manifesto.get("kind").cloned().unwrap_or(Value::Null),
        "created": aberto.manifesto.get("created").cloned().unwrap_or(Value::Null),
        "sourceCourse": aberto.manifesto.get("course").cloned().unwrap_or_else(|| json!({"name": "", "sourceId": ""})),
        "features": aberto.manifesto.get("features").cloned().unwrap_or_else(|| json!({})),
        "destination": destino,
        "courseId": novo_curso_id,
        "counts": {
            "files": aberto.entradas.len(),
            "bytes": total_bytes,
            "materials": por_tipo("materials"),
            "learning": por_tipo("learning"),
            "conversations": conversas_qtd,
            "stores": por_tipo("store"),
        },
        "conversations": conversas,
        "storeFeatures": aberto.entradas.iter()
            .filter(|e| e.get("kind").and_then(Value::as_str) == Some("store"))
            .filter_map(|e| e.get("store").and_then(Value::as_str).map(str::to_string))
            .collect::<Vec<_>>(),
        "annotations": {"items": nota_itens, "portable": nota_portatil},
        "warnings": if tem_conversas { vec![] } else { vec!["pacote sem conversas".to_string()] },
        "bytes": total_bytes,
        "checkedAt": agora_iso(),
        "file": arquivo,
    }))
}

#[tauri::command(async)]
pub fn casca_pacote_preparar(
    estado: tauri::State<'_, crate::EstadoConfig>,
    concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>,
    webview: tauri::Webview,
    arquivo: String,
    pasta_destino: String,
    nome: String,
) -> Result<Value, String> {
    crate::remetente::garantir_remetente(&webview, "casca_pacote_preparar")?;
    let dir_host = crate::casca_dir_do_estado(&estado, "casca_pacote_preparar")?;
    preparar_pacote_em(
        Path::new(&dir_host),
        &concessoes,
        &arquivo,
        &pasta_destino,
        &nome,
    )
}

// --- remapeamento e importação (package-import.cjs fiel) ---

fn remapear_valor(
    valor: &Value,
    base_antiga: &str,
    base_nova: &str,
    id_antigo: &str,
    id_novo: &str,
    mapeamentos: &[(String, String)],
) -> Value {
    match valor {
        Value::String(s) => {
            let mut saida = s.clone();
            let mut pares: Vec<(String, String)> = Vec::new();
            if !base_antiga.is_empty() && !base_nova.is_empty() {
                pares.push((base_antiga.to_string(), base_nova.to_string()));
            }
            pares.extend(mapeamentos.iter().cloned());
            for (de, para) in &pares {
                if de.is_empty() || para.is_empty() {
                    continue;
                }
                if let Some(novo) = crate::restauracao::remarpear_fonte(&saida, de, para) {
                    saida = novo;
                    break;
                }
            }
            if !id_antigo.is_empty() && !id_novo.is_empty() && saida == id_antigo {
                saida = id_novo.to_string();
            }
            Value::String(saida)
        }
        Value::Array(lista) => Value::Array(
            lista
                .iter()
                .map(|v| remapear_valor(v, base_antiga, base_nova, id_antigo, id_novo, mapeamentos))
                .collect(),
        ),
        Value::Object(mapa) => {
            let mut saida = serde_json::Map::new();
            for (chave, item) in mapa {
                let chave2 = if !id_antigo.is_empty()
                    && !id_novo.is_empty()
                    && chave == id_antigo
                {
                    id_novo.to_string()
                } else {
                    chave.clone()
                };
                saida.insert(
                    chave2,
                    remapear_valor(item, base_antiga, base_nova, id_antigo, id_novo, mapeamentos),
                );
            }
            Value::Object(saida)
        }
        outro => outro.clone(),
    }
}

fn resolver_abs(rel: &str, nome: &str, raizes: &[PathBuf]) -> String {
    let mut candidatos: Vec<PathBuf> = Vec::new();
    let rel_limpo = rel.replace('\\', "/");
    for raiz in raizes {
        if !rel_limpo.is_empty()
            && !rel_limpo.split('/').any(|p| p == "..")
            && !Path::new(&rel_limpo).is_absolute()
        {
            candidatos.push(raiz.join(&rel_limpo));
        }
        if !nome.is_empty()
            && !nome.contains('/')
            && !nome.contains('\\')
            && nome != ".."
        {
            candidatos.push(raiz.join(nome));
        }
    }
    for candidato in candidatos {
        if fs::metadata(&candidato).is_ok_and(|m| m.is_file()) {
            return candidato.to_string_lossy().into_owned();
        }
    }
    String::new()
}

/// `importNoteStore` fiel: reancora nas raízes do destino; item sem
/// material resolvido fica guardado sem caminho e vira aviso.
fn importar_notas(bruto: &Value, raizes: &[PathBuf], avisos: &mut Vec<String>) -> Vec<Value> {
    let lista: Vec<Value> = match bruto {
        Value::Array(a) => a.clone(),
        Value::Object(_) => match bruto.get("items").and_then(Value::as_array) {
            Some(a) => a.clone(),
            None => Vec::new(),
        },
        _ => Vec::new(),
    };
    let mut saida: Vec<Value> = Vec::new();
    for item in &lista {
        if !item.is_object() {
            continue;
        }
        let referencia = match item.get("ref") {
            Some(r @ Value::Object(_)) => r.clone(),
            _ => item.clone(),
        };
        let quote = item.get("quote").and_then(Value::as_str).unwrap_or("");
        let note = item.get("note").and_then(Value::as_str).unwrap_or("");
        if quote.trim().is_empty() && note.trim().is_empty() {
            continue;
        }
        let rel = referencia.get("rel").and_then(Value::as_str).unwrap_or("");
        let nome = referencia.get("name").and_then(Value::as_str).unwrap_or("");
        let candidato = referencia.get("path").and_then(Value::as_str).unwrap_or("");
        let mut resolvido = String::new();
        if !candidato.is_empty()
            && fs::metadata(candidato).is_ok_and(|m| m.is_file())
        {
            resolvido = candidato.to_string();
        }
        if resolvido.is_empty() {
            resolvido = resolver_abs(rel, nome, raizes);
        }
        if resolvido.is_empty()
            && !candidato.is_empty()
            && raizes.iter().any(|r| {
                let rs = r.to_string_lossy();
                candidato == rs || candidato.starts_with(&format!("{rs}/"))
            })
        {
            resolvido = candidato.to_string();
        }
        if resolvido.is_empty() {
            avisos.push(if !nome.is_empty() {
                nome.to_string()
            } else if !rel.is_empty() {
                rel.to_string()
            } else {
                "anotação sem material".to_string()
            });
        }
        let truncar = |v: Option<&Value>| -> i64 {
            match v.and_then(Value::as_f64) {
                Some(n) if n.is_finite() => n.trunc() as i64,
                _ => 0,
            }
        };
        let atualizado = truncar(item.get("updatedAt"));
        let criado_base = truncar(item.get("createdAt"));
        let criado = if criado_base != 0 {
            criado_base
        } else {
            atualizado
        };
        let agora = agora_millis() as i64;
        let id_item = match item.get("id").and_then(Value::as_str) {
            Some(s) if !s.is_empty() => s.to_string(),
            _ => novo_id("nota"),
        };
        let pagina = referencia
            .get("page")
            .and_then(Value::as_f64)
            .map(|n| n.max(0.0) as u64)
            .unwrap_or(0);
        saida.push(json!({
            "id": id_item,
            "kind": if item.get("kind").and_then(Value::as_str) == Some("duvida") { "duvida" } else { "nota" },
            "quote": quote,
            "note": note,
            "ref": {"name": nome, "rel": rel, "path": resolvido, "page": pagina},
            "createdAt": if criado != 0 { criado } else { agora },
            "updatedAt": if atualizado != 0 { atualizado } else if criado != 0 { criado } else { agora },
        }));
    }
    saida
}

/// `importPackageNotes` fiel: portátil v1 direto; array/v1 remapeado antes
/// da reancoragem; formato desconhecido preservado como veio.
fn importar_notas_pacote(
    bruto: &Value,
    materiais_dir: &Path,
    estudo_dir: &Path,
    base_antiga: &str,
    base_estudo_antiga: &str,
    id_antigo: &str,
    novo_curso_id: &str,
    avisos: &mut Vec<String>,
) -> Value {
    let raizes: Vec<PathBuf> = vec![materiais_dir.to_path_buf(), estudo_dir.to_path_buf()];
    let portatil = bruto.is_object()
        && bruto.get("version").and_then(Value::as_u64) == Some(1)
        && bruto.get("items").and_then(Value::as_array).is_some();
    if portatil {
        return Value::Array(importar_notas(bruto, &raizes, avisos));
    }
    let mapeamentos: Vec<(String, String)> = if base_estudo_antiga.is_empty() {
        Vec::new()
    } else {
        vec![(base_estudo_antiga.to_string(), estudo_dir.to_string_lossy().into_owned())]
    };
    let remapear = |v: &Value| {
        remapear_valor(
            v,
            base_antiga,
            &materiais_dir.to_string_lossy(),
            id_antigo,
            novo_curso_id,
            &mapeamentos,
        )
    };
    match bruto {
        Value::Array(_) => Value::Array(importar_notas(&remapear(bruto), &raizes, avisos)),
        Value::Object(mapa) => {
            let chave = if !id_antigo.is_empty()
                && mapa.get(id_antigo).and_then(Value::as_array).is_some()
            {
                Some(id_antigo.to_string())
            } else {
                mapa.iter()
                    .find(|(_, v)| v.is_array())
                    .map(|(k, _)| k.clone())
            };
            match chave.and_then(|k| mapa.get(&k).cloned()) {
                Some(fatia) => Value::Array(importar_notas(&remapear(&fatia), &raizes, avisos)),
                None => bruto.clone(),
            }
        }
        outro => outro.clone(),
    }
}

fn gravar_dentro(raiz: &Path, rel: &str, dados: &[u8]) -> Result<PathBuf, String> {
    let alvo = zipmin::join_under(raiz, rel)?;
    if let Some(pai) = alvo.parent() {
        fs::create_dir_all(pai)
            .map_err(|e| format!("não foi possível criar {}: {e}", pai.display()))?;
    }
    crate::config::gravar_atomico(&alvo, dados)
        .map_err(|e| format!("não foi possível gravar {}: {e}", alvo.display()))?;
    Ok(alvo)
}

/// Transcrito de conversa do pacote vira descritor válido NOVO: id, arquivo
/// e sessão novos; `nativeEstablished` false; a transcrição inline viaja
/// no descritor. (Limite do porte: sem a normalização/externação de
/// anexos do fiel — mensagens fora do formato são descartadas.)
fn gravar_transcricao(
    registro: &Value,
    nome_original: &str,
    dir_conversas: &Path,
    novo_curso_id: &str,
    engine: &str,
    escritos: &mut Vec<String>,
) -> Result<Value, String> {
    let id = novo_id("conversa");
    let mut descritor = json!({
        "id": id,
        "engine": engine,
        "courseId": novo_curso_id,
        "nativeEstablished": false,
        "nativeSessionId": novo_id("sessao"),
        "createdAt": agora_millis(),
        "updatedAt": agora_millis(),
        "messages": [],
    });
    let obj = descritor.as_object_mut().expect("descritor objeto");
    if let Some(iniciado) = registro.get("started").and_then(Value::as_u64) {
        obj.insert("started".to_string(), json!(iniciado));
    }
    if let Some(previa) = registro.get("preview").and_then(Value::as_str) {
        obj.insert(
            "preview".to_string(),
            json!(previa.chars().take(4000).collect::<String>()),
        );
    }
    if let Some(modelo) = registro.get("model").and_then(Value::as_str) {
        if !modelo.is_empty() {
            obj.insert(
                "model".to_string(),
                json!(modelo.chars().take(400).collect::<String>()),
            );
        }
    }
    if let Some(esforco) = registro.get("effort").and_then(Value::as_str) {
        obj.insert(
            "effort".to_string(),
            json!(esforco.chars().take(24).collect::<String>()),
        );
    }
    if let Some(mensagens) = registro.get("messages").and_then(Value::as_array) {
        if mensagens.iter().all(Value::is_object) {
            obj.insert("messages".to_string(), Value::Array(mensagens.clone()));
        }
    }
    if let Some(importada) = registro.get("importedTranscript").and_then(Value::as_str) {
        if importada.chars().count() <= 50000 {
            obj.insert("importedTranscript".to_string(), json!(importada));
        }
    }
    if let Some(sessao_antiga) = registro.get("nativeSessionId").and_then(Value::as_str) {
        if !sessao_antiga.is_empty() {
            obj.insert("importedFrom".to_string(), json!(sessao_antiga));
        }
    }
    let sessao_nova = obj
        .get("nativeSessionId")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let nome_final = format!("{engine}-{id}.json");
    let texto = format!(
        "{}\n",
        serde_json::to_string_pretty(&descritor).unwrap_or_default()
    );
    gravar_dentro(dir_conversas, &format!("{engine}/{nome_final}"), texto.as_bytes())?;
    escritos.push(format!("conversas/{engine}/{nome_final}"));
    Ok(json!({
        "engine": engine,
        "resume": "exported-transcript",
        "nativeResume": false,
        "file": format!("conversas/{engine}/{nome_final}"),
        "originalName": nome_original,
        "id": id,
        "nativeSessionId": sessao_nova,
    }))
}

fn gravar_conversa(
    entrada: &Value,
    dados: &[u8],
    dir_conversas: &Path,
    novo_curso_id: &str,
    engine: &str,
    escritos: &mut Vec<String>,
) -> Result<Value, String> {
    let archive_path = entrada.get("archivePath").and_then(Value::as_str).unwrap_or("");
    let nome = archive_path.rsplit('/').next().unwrap_or("").to_string();
    let texto = String::from_utf8_lossy(dados);
    let registro: Value = serde_json::from_str(&texto).map_err(|_| {
        format!("conversa Claude ilegível no pacote: {nome}")
    })?;
    if !registro.is_object() {
        return Err(format!("conversa Claude ilegível no pacote: {nome}"));
    }
    gravar_transcricao(&registro, &nome, dir_conversas, novo_curso_id, engine, escritos)
}

// --- exportar (packages.cjs fiel) ---

struct ConstrutorPacote {
    entradas_zip: Vec<(String, Vec<u8>)>,
    arquivos: Vec<Value>,
    recursos: HashMap<String, bool>,
}

impl ConstrutorPacote {
    fn novo() -> Self {
        Self {
            entradas_zip: Vec::new(),
            arquivos: Vec::new(),
            recursos: HashMap::new(),
        }
    }

    fn adicionar(
        &mut self,
        kind: &str,
        rel: &str,
        dados: &[u8],
        extra: Value,
    ) -> Result<(), String> {
        let archive_path = if rel.starts_with("payload/") {
            rel.to_string()
        } else {
            format!("payload/{kind}/{rel}")
        };
        let archive_path = zipmin::assert_safe_path(&archive_path, "pacote")?;
        let mut item = json!({
            "kind": kind,
            "rel": rel,
            "archivePath": archive_path,
            "bytes": dados.len(),
            "sha256": zipmin::sha256_hex(dados),
        });
        if let (Some(obj), Value::Object(extra_obj)) = (item.as_object_mut(), extra) {
            for (chave, valor) in extra_obj {
                obj.insert(chave, valor);
            }
        }
        self.arquivos.push(item);
        self.entradas_zip.push((archive_path, dados.to_vec()));
        Ok(())
    }
}

/// Regra atual do shim (`pastaEstudoDoCurso`, `backup-shim.mjs:191-200`):
/// `<dir_host>/learning/Courses/<id>` quando é pasta; senão `<dir_host>/estudo`
/// quando é pasta; senão vazio. O id só vira componente se for um nome simples.
fn estudo_dir_do_curso(dir_host: &Path, curso_id: &str) -> String {
    let id_valido = !curso_id.is_empty()
        && curso_id != "."
        && curso_id != ".."
        && !curso_id.contains('/')
        && !curso_id.contains('\\');
    if id_valido {
        let candidato = dir_host.join("learning").join("Courses").join(curso_id);
        if candidato.is_dir() {
            return candidato.to_string_lossy().into_owned();
        }
    }
    let estudo = dir_host.join("estudo");
    if estudo.is_dir() {
        return estudo.to_string_lossy().into_owned();
    }
    String::new()
}

/// Núcleo testável de `casca_pacote_exportar`: pasta destino só da allowlist
/// de backup; matéria, `materiaisDir` e `learningDir` derivados do `curso_id`
/// resolvido no config/descoberta do host; `runtime` é sempre o do host.
pub(crate) fn exportar_pacote_em(
    dir_host: &Path,
    concessoes: &crate::concessoes::EstadoConcessoes,
    pasta_destino: &str,
    nome_arquivo: &str,
    curso_id: &str,
    incluir_conversas: bool,
) -> Result<Value, String> {
    let comando = "casca_pacote_exportar";
    let destino = validar_pasta_destino_backup(
        dir_host,
        concessoes,
        pasta_destino,
        comando,
        "Escolha uma pasta para o arquivo da matéria (a raiz do volume não vale).",
    )?;
    if destino.parent().is_none() {
        return Err(
            "Escolha uma pasta para o arquivo da matéria (a raiz do volume não vale).".to_string(),
        );
    }
    let id_limpo = curso_id.trim();
    if id_limpo.is_empty() || id_limpo == "mesa-free" {
        return Err(format!("Matéria não encontrada: {curso_id}"));
    }
    let dir_host_str = dir_host
        .to_str()
        .ok_or_else(|| format!("{comando}: pasta da casca inválida; esperado caminho UTF-8."))?;
    let curso = crate::config::curso_do_dir(dir_host_str, curso_id)
        .ok_or_else(|| format!("Matéria não encontrada: {curso_id}"))?;
    let CursoResolvido {
        id: curso_id_resolvido,
        nome: curso_nome,
        caminho: curso_caminho,
    } = curso;
    let runtime_real = dir_host.to_path_buf();
    let materiais = if curso_caminho.trim().is_empty() {
        PathBuf::new()
    } else {
        caminho_absoluto_texto(&curso_caminho, "materiais")?
    };
    let estudo_texto = estudo_dir_do_curso(dir_host, &curso_id_resolvido);
    let estudo = if estudo_texto.trim().is_empty() {
        PathBuf::new()
    } else {
        caminho_absoluto_texto(&estudo_texto, "estudo")?
    };
    let mut pacote = ConstrutorPacote::novo();
    let mut raizes_contexto: Vec<PathBuf> = Vec::new();
    if !materiais.as_os_str().is_empty() && materiais.is_dir() {
        raizes_contexto.push(materiais.clone());
        let mut arquivos: Vec<ArquivoCaminhada> = Vec::new();
        let mut total = 0u64;
        let limites = LimitesZip::default();
        caminhar_arquivos(
            &materiais,
            "",
            &mut arquivos,
            limites.max_entradas,
            limites.max_total_bytes,
            &mut total,
            &["Sessions", "Sources", "Assets", ".pi"],
            &["_state.md"],
        );
        for arquivo in &arquivos {
            let Some(dados) = ler_arquivo_limitado(&arquivo.absoluto, limites.max_entrada_bytes) else {
                continue;
            };
            pacote.adicionar(
                "materials",
                &arquivo.rel,
                &dados,
                json!({"sourcePath": arquivo.absoluto.to_string_lossy()}),
            )?;
        }
        pacote.recursos.insert("materials".to_string(), true);
    }
    if !estudo.as_os_str().is_empty() && estudo.is_dir() {
        raizes_contexto.push(estudo.clone());
        let mut arquivos: Vec<ArquivoCaminhada> = Vec::new();
        let mut total = 0u64;
        let limites = LimitesZip::default();
        caminhar_arquivos(
            &estudo,
            "",
            &mut arquivos,
            limites.max_entradas,
            limites.max_total_bytes,
            &mut total,
            &[],
            &[],
        );
        for arquivo in &arquivos {
            let Some(dados) = ler_arquivo_limitado(&arquivo.absoluto, limites.max_entrada_bytes) else {
                continue;
            };
            pacote.adicionar(
                "learning",
                &arquivo.rel,
                &dados,
                json!({"sourcePath": arquivo.absoluto.to_string_lossy()}),
            )?;
        }
        pacote.recursos.insert("learning".to_string(), true);
    }
    for (recurso, arquivo) in [
        ("review", "review.json"),
        ("bookmarks", "bookmarks.json"),
        ("resume", "resume.json"),
    ] {
        if let Some(texto) = fatia_store(&runtime_real, &curso_id_resolvido, arquivo) {
            pacote.adicionar(
                "store",
                arquivo,
                texto.as_bytes(),
                json!({"store": recurso}),
            )?;
            pacote.recursos.insert(recurso.to_string(), true);
        }
    }
    if let Some(texto) = notas_portateis(&runtime_real, &curso_id_resolvido, &raizes_contexto) {
        pacote.adicionar(
            "store",
            "pdf-notes.json",
            texto.as_bytes(),
            json!({"store": "annotations", "portable": 1}),
        )?;
        pacote.recursos.insert("annotations".to_string(), true);
    }
    let mut manifest_conversas: Vec<Value> = Vec::new();
    if incluir_conversas {
        for conversa in entradas_conversas(&runtime_real, &curso_id_resolvido) {
            let archive_path = format!("payload/conversations/{}", conversa.rel);
            manifest_conversas.push(json!({
                "archivePath": archive_path,
                "engine": conversa.engine,
                "originalName": conversa.nome_original,
                "sha256": zipmin::sha256_hex(&conversa.dados),
                "bytes": conversa.dados.len(),
                "resume": "exported-transcript",
                "nativeResume": false,
            }));
            pacote.adicionar(
                "conversations",
                &conversa.rel,
                &conversa.dados,
                json!({
                    "engine": conversa.engine,
                    "originalName": conversa.nome_original,
                }),
            )?;
        }
        pacote.recursos.insert(
            "conversations".to_string(),
            !manifest_conversas.is_empty(),
        );
    }
    let total_bytes: u64 = pacote
        .arquivos
        .iter()
        .map(|a| a.get("bytes").and_then(Value::as_u64).unwrap_or(0))
        .sum();
    if pacote.arquivos.is_empty() {
        return Err("pacote sem conteúdo para gravar".to_string());
    }
    let mut recursos_obj = serde_json::Map::new();
    for recurso in ["materials", "learning", "review", "bookmarks", "resume", "annotations", "conversations"] {
        recursos_obj.insert(
            recurso.to_string(),
            json!(pacote.recursos.get(recurso).copied().unwrap_or(false)),
        );
    }
    let plataforma = if cfg!(target_os = "windows") {
        "win32"
    } else if cfg!(target_os = "macos") {
        "darwin"
    } else {
        "linux"
    };
    let manifesto = json!({
        "kind": "mesa-study-package",
        "format": PACKAGE_FORMAT,
        "created": agora_iso(),
        "appVersion": "",
        "host": {"platform": plataforma, "node": ""},
        "course": {"name": curso_nome, "sourceId": curso_id_resolvido},
        "source": {
            "materialsDir": materiais.to_string_lossy(),
            "learningDir": estudo.to_string_lossy(),
        },
        "features": Value::Object(recursos_obj),
        "counts": {
            "files": pacote.arquivos.len(),
            "bytes": total_bytes,
            "conversations": manifest_conversas.len(),
        },
        "conversations": manifest_conversas,
        "files": pacote.arquivos,
    });
    let manifesto_texto = format!(
        "{}\n",
        serde_json::to_string_pretty(&manifesto).unwrap_or_default()
    );
    let mut entradas_zip = pacote.entradas_zip;
    entradas_zip.push((MANIFEST_NAME.to_string(), manifesto_texto.into_bytes()));
    let buffer = zipmin::gravar_zip(&entradas_zip, true)?;
    let base_nome = if nome_arquivo.trim().is_empty() {
        "materia".to_string()
    } else {
        nome_arquivo.trim().trim_end_matches(PACKAGE_EXT).to_string()
    };
    let nome_seguro = nome_pasta_seguro(&base_nome, "materia");
    let mut tentativas = 0u32;
    loop {
        tentativas += 1;
        let nome_final = if tentativas == 1 {
            format!("{nome_seguro}{PACKAGE_EXT}")
        } else {
            format!("{nome_seguro} ({tentativas}){PACKAGE_EXT}")
        };
        let alvo = destino.join(&nome_final);
        match fs::OpenOptions::new().write(true).create_new(true).open(&alvo) {
            Ok(mut arquivo) => {
                if let Err(e) = arquivo.write_all(&buffer) {
                    let _ = fs::remove_file(&alvo);
                    return Err(format!("não foi possível gravar o pacote: {e}"));
                }
                return Ok(json!({
                    "file": alvo.to_string_lossy(),
                    "bytes": buffer.len(),
                    "renamed": tentativas > 1,
                    "features": manifesto.get("features").cloned().unwrap_or_else(|| json!({})),
                    "counts": manifesto.get("counts").cloned().unwrap_or_else(|| json!({})),
                }));
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {
                if tentativas >= 50 {
                    return Err(
                        "não foi possível achar um nome livre para o arquivo da matéria".to_string(),
                    );
                }
                continue;
            }
            Err(e) => {
                return Err(format!("não foi possível gravar o pacote: {e}"));
            }
        }
    }
}

#[tauri::command(async)]
pub fn casca_pacote_exportar(
    estado: tauri::State<'_, crate::EstadoConfig>,
    concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>,
    webview: tauri::Webview,
    pasta_destino: String,
    nome_arquivo: String,
    curso_id: String,
    incluir_conversas: bool,
) -> Result<Value, String> {
    crate::remetente::garantir_remetente(&webview, "casca_pacote_exportar")?;
    let dir_host = crate::casca_dir_do_estado(&estado, "casca_pacote_exportar")?;
    exportar_pacote_em(
        Path::new(&dir_host),
        &concessoes,
        &pasta_destino,
        &nome_arquivo,
        &curso_id,
        incluir_conversas,
    )
}

// --- importar (package-import.cjs fiel) ---

/// Núcleo testável de `casca_pacote_importar`: allowlist de arquivo/pasta
/// antes de ler o zip/planejar; `dir_host` é a base do host (lida para o
/// `mesa-backup.json`), sem `runtime` livre. No sucesso registra o destino
/// canônico no `EstadoPacote` e devolve o JSON atual + `importId` opaco.
pub(crate) fn importar_pacote_em(
    dir_host: &Path,
    concessoes: &crate::concessoes::EstadoConcessoes,
    estado_pacote: &EstadoPacote,
    arquivo: &str,
    pasta_destino: &str,
    nome: &str,
) -> Result<Value, String> {
    let comando = "casca_pacote_importar";
    let arquivo_real = validar_arquivo_pacote(concessoes, arquivo, comando)?;
    let pasta_real = validar_pasta_destino_backup(
        dir_host,
        concessoes,
        pasta_destino,
        comando,
        "Escolha a pasta onde a matéria nova vai ficar.",
    )?;
    let buffer = ler_pacote_do_disco(&arquivo_real)?;
    let aberto = abrir_pacote(&buffer)?;
    let nome_base = if nome.trim().is_empty() {
        "Matéria importada".to_string()
    } else {
        nome.to_string()
    };
    let pasta_texto = pasta_real.to_string_lossy();
    let destino = planejar_destino(&pasta_texto, &nome_base)?;
    let destino_dir = destino.get("dir").and_then(Value::as_str).unwrap_or("").to_string();
    let nome_final = destino.get("name").and_then(Value::as_str).unwrap_or("").to_string();
    let novo_curso_id = novo_id("materia");
    let destino_path = PathBuf::from(&destino_dir);
    match fs::create_dir(&destino_path) {
        Ok(()) => {}
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {
            return Err(format!("destino já existe, nada foi importado: {destino_dir}"));
        }
        Err(e) => {
            return Err(format!(
                "a importação falhou: não foi possível criar o destino: {e}"
            ));
        }
    }
    match importar_passos(&aberto, &destino_path, &destino_dir, &nome_final, &novo_curso_id) {
        Ok(mut saida) => {
            let destino_canonico = crate::caminho::canonico(&destino_path)
                .map(|p| p.to_string_lossy().into_owned())
                .unwrap_or_else(|_| destino_dir.clone());
            let import_id = match estado_pacote.registrar_import(&destino_canonico) {
                Ok(id) => id,
                Err(erro) => {
                    let _ = fs::remove_dir_all(&destino_path);
                    return Err(erro);
                }
            };
            if let Some(obj) = saida.as_object_mut() {
                obj.insert("importId".to_string(), json!(import_id));
            }
            Ok(saida)
        }
        Err(causa) => {
            let _ = fs::remove_dir_all(&destino_path);
            Err(format!(
                "a importação falhou e a pasta do destino foi removida: {causa}"
            ))
        }
    }
}

#[tauri::command(async)]
pub fn casca_pacote_importar(
    estado: tauri::State<'_, crate::EstadoConfig>,
    concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>,
    estado_pacote: tauri::State<'_, EstadoPacote>,
    webview: tauri::Webview,
    arquivo: String,
    pasta_destino: String,
    nome: String,
) -> Result<Value, String> {
    crate::remetente::garantir_remetente(&webview, "casca_pacote_importar")?;
    let dir_host = crate::casca_dir_do_estado(&estado, "casca_pacote_importar")?;
    importar_pacote_em(
        Path::new(&dir_host),
        &concessoes,
        &estado_pacote,
        &arquivo,
        &pasta_destino,
        &nome,
    )
}

fn importar_passos(
    aberto: &PacoteAberto,
    destino_path: &Path,
    destino_dir: &str,
    nome_final: &str,
    novo_curso_id: &str,
) -> Result<Value, String> {
    let materiais_dir = destino_path.join("materiais");
    let estudo_dir = destino_path.join("estudo");
    let mesa_dir = destino_path.join("mesa");
    let conversas_dir = destino_path.join("conversas");
    let fonte = aberto.manifesto.get("source").cloned().unwrap_or_else(|| json!({}));
    let base_antiga = fonte.get("materialsDir").and_then(Value::as_str).unwrap_or("").to_string();
    let estudo_antigo = fonte.get("learningDir").and_then(Value::as_str).unwrap_or("").to_string();
    let id_antigo = aberto
        .manifesto
        .get("course")
        .and_then(|c| c.get("sourceId"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let mut ordenadas: Vec<(usize, &Value)> = aberto
        .entradas
        .iter()
        .enumerate()
        .map(|(i, e)| {
            let rank = match e.get("kind").and_then(Value::as_str) {
                Some("materials") => 0,
                Some("learning") => 1,
                Some("store") => 2,
                Some("conversations") => 3,
                _ => 4,
            };
            (rank * 100000 + i, e)
        })
        .collect();
    ordenadas.sort_by_key(|(chave, _)| *chave);
    let mut escritos: Vec<String> = Vec::new();
    let mut conversas_importadas: Vec<Value> = Vec::new();
    let mut avisos_notas: Vec<String> = Vec::new();
    for (_, entrada) in &ordenadas {
        let kind = entrada.get("kind").and_then(Value::as_str).unwrap_or("");
        let rel = entrada.get("rel").and_then(Value::as_str).unwrap_or("").to_string();
        let archive_path = entrada.get("archivePath").and_then(Value::as_str).unwrap_or("").to_string();
        if kind == "conversations" && motor_conversa_pacote(entrada).is_none() {
            continue;
        }
        let Some(dados) = aberto.buffers.get(&archive_path) else {
            return Err(format!("entrada sem conteúdo: {archive_path}"));
        };
        match kind {
            "materials" => {
                gravar_dentro(&materiais_dir, &rel, dados)?;
                escritos.push(format!("materiais/{rel}"));
            }
            "learning" => {
                gravar_dentro(&estudo_dir, &rel, dados)?;
                escritos.push(format!("estudo/{rel}"));
            }
            "store" => {
                let texto = String::from_utf8_lossy(dados).into_owned();
                let bruto: Value = serde_json::from_str(&texto)
                    .map_err(|e| format!("store corrompido ({rel}): {e}"))?;
                let eh_anotacao = entrada.get("store").and_then(Value::as_str) == Some("annotations")
                    || rel == "pdf-notes.json";
                let mapeamentos: Vec<(String, String)> = if estudo_antigo.is_empty() {
                    Vec::new()
                } else {
                    vec![(
                        estudo_antigo.clone(),
                        estudo_dir.to_string_lossy().into_owned(),
                    )]
                };
                let saida = if eh_anotacao {
                    importar_notas_pacote(
                        &bruto,
                        &materiais_dir,
                        &estudo_dir,
                        &base_antiga,
                        &estudo_antigo,
                        &id_antigo,
                        novo_curso_id,
                        &mut avisos_notas,
                    )
                } else {
                    remapear_valor(
                        &bruto,
                        &base_antiga,
                        &materiais_dir.to_string_lossy(),
                        &id_antigo,
                        novo_curso_id,
                        &mapeamentos,
                    )
                };
                let texto_final = format!(
                    "{}\n",
                    serde_json::to_string_pretty(&saida).unwrap_or_default()
                );
                gravar_dentro(&mesa_dir, &rel, texto_final.as_bytes())?;
                escritos.push(format!("mesa/{rel}"));
            }
            "conversations" => {
                let Some(engine) = motor_conversa_pacote(entrada) else { continue };
                let mut info = gravar_conversa(entrada, dados, &conversas_dir, novo_curso_id, engine, &mut escritos)?;
                if let Some(obj) = info.as_object_mut() {
                    obj.insert("bytes".to_string(), json!(dados.len()));
                }
                conversas_importadas.push(info);
            }
            _ => {}
        }
    }
    let notas_salvas = ler_json_tolerante(&mesa_dir.join("pdf-notes.json"), 64 * 1024 * 1024)
        .and_then(|v| v.as_array().map(|a| a.len()))
        .unwrap_or(0);
    let mut avisos_vistos: HashSet<String> = HashSet::new();
    let mut avisos_finais: Vec<String> = Vec::new();
    for aviso in &avisos_notas {
        if avisos_finais.len() < 50 && avisos_vistos.insert(aviso.clone()) {
            avisos_finais.push(aviso.clone());
        }
    }
    let registro = json!({
        "format": 1,
        "importedAt": agora_iso(),
        "source": {
            "packageKind": aberto.manifesto.get("kind").cloned().unwrap_or(Value::Null),
            "created": aberto.manifesto.get("created").cloned().unwrap_or(Value::Null),
            "appVersion": aberto.manifesto.get("appVersion").cloned().unwrap_or(Value::Null),
            "host": aberto.manifesto.get("host").cloned().unwrap_or_else(|| json!({})),
            "features": aberto.manifesto.get("features").cloned().unwrap_or_else(|| json!({})),
        },
        "sourceCourse": aberto.manifesto.get("course").cloned().unwrap_or_else(|| json!({"name": "", "sourceId": ""})),
        "courseId": novo_curso_id,
        "name": nome_final,
        "files": escritos.len(),
        "conversations": conversas_importadas,
        "annotations": {
            "saved": notas_salvas,
            "unresolved": avisos_notas.len(),
            "warnings": avisos_finais,
        },
    });
    let registro_texto = format!(
        "{}\n",
        serde_json::to_string_pretty(&registro).unwrap_or_default()
    );
    gravar_dentro(destino_path, ".mesa-import.json", registro_texto.as_bytes())?;
    Ok(json!({
        "imported": true,
        "destination": destino_dir,
        "courseId": novo_curso_id,
        "materialsDir": materiais_dir.to_string_lossy(),
        "learningDir": estudo_dir.to_string_lossy(),
        "storeDir": mesa_dir.to_string_lossy(),
        "conversationsDir": conversas_dir.to_string_lossy(),
        "files": escritos.len(),
        "record": registro,
        "annotationsItems": ler_json_tolerante(&mesa_dir.join("pdf-notes.json"), 64 * 1024 * 1024)
            .and_then(|v| v.as_array().cloned())
            .unwrap_or_default(),
    }))
}

#[cfg(test)]
mod testes_pacote {
    use super::*;

    #[test]
    fn nome_seguro_limpa_e_apara() {
        assert_eq!(nome_pasta_seguro("  Aula/1: teste  ", "x"), "Aula-1- teste");
        assert_eq!(nome_pasta_seguro("...", "Matéria importada"), "Matéria importada");
        assert_eq!(nome_pasta_seguro("a  b", "x"), "a b");
        assert_eq!(nome_pasta_seguro("Cálculo | Lista 1", "x"), "Cálculo - Lista 1");
        assert_eq!(nome_pasta_seguro("Aula . ", "x"), "Aula");
        assert_eq!(nome_pasta_seguro("con", "Matéria importada"), "Matéria importada");
    }

    #[test]
    fn remoto_sanitizado_tem_forma_de_uuid() {
        let id = novo_id("materia");
        assert!(id.starts_with("materia-"));
        assert_eq!(id.len(), "materia-".len() + 36);
    }

    #[test]
    fn motor_conversa_pacote_exclui_pi_antigo() {
        let claude = json!({"kind": "conversations", "archivePath": "payload/conversations/claude/claude-1.json", "rel": "claude/claude-1.json", "engine": "claude"});
        let opencode = json!({"kind": "conversations", "archivePath": "payload/conversations/opencode/opencode-1.json", "rel": "opencode/opencode-1.json", "engine": "opencode"});
        let pi = json!({"kind": "conversations", "archivePath": "payload/conversations/pi/pi-1.jsonl", "rel": "pi/pi-1.jsonl", "engine": "pi"});
        let pi_disfarcado = json!({"kind": "conversations", "archivePath": "payload/conversations/pi/pi-2.jsonl", "rel": "pi/pi-2.jsonl", "engine": "claude"});
        assert_eq!(motor_conversa_pacote(&claude), Some("claude"));
        assert_eq!(motor_conversa_pacote(&opencode), Some("opencode"));
        assert_eq!(motor_conversa_pacote(&pi), None);
        assert_eq!(motor_conversa_pacote(&pi_disfarcado), None);
        let jsonl = b"{\"message\":{\"role\":\"user\",\"content\":\"oi\"}}\n";
        let previa = transcricao_conversa("pi", Some(jsonl));
        assert_eq!(previa["messages"], json!(0), "Pi antigo não vira transcrição na prévia");
        assert_eq!(previa["preview"], json!(""));
    }

    fn dir_temporario(rotulo: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "summa-pacote-corte-{}-{rotulo}-{}",
            std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn exportar_conversas_ignora_pi_jsonl() {
        let base = dir_temporario("exportar");
        let runtime = base.join("runtime");
        let conv = runtime.join("conversations");
        fs::create_dir_all(&conv).unwrap();
        let pi_jsonl = "{\"message\":{\"role\":\"user\",\"content\":\"oi pi\"}}\n";
        let pi_root = runtime.join("pi-1700000000000.jsonl");
        let pi_conv = conv.join("pi-1700000000001.jsonl");
        fs::write(&pi_root, pi_jsonl).unwrap();
        fs::write(&pi_conv, pi_jsonl).unwrap();
        let id = "11111111-1111-4111-8111-111111111111";
        let nome = format!("claude-{id}.json");
        let descritor = json!({
            "schemaVersion": 1, "engine": "claude", "id": id, "nativeSessionId": id,
            "nativeEstablished": true, "courseId": "curso-b1", "started": 1, "preview": "Conversa claude"
        });
        fs::write(conv.join(&nome), serde_json::to_string(&descritor).unwrap()).unwrap();
        let entradas = entradas_conversas(&runtime, "curso-b1");
        assert_eq!(entradas.len(), 1);
        assert_eq!(entradas[0].rel, format!("claude/{nome}"));
        assert_eq!(entradas[0].engine, "claude");
        assert!(entradas.iter().all(|e| !e.rel.contains("pi")));
        assert_eq!(fs::read_to_string(&pi_root).unwrap(), pi_jsonl, "raiz pi preservada");
        assert_eq!(fs::read_to_string(&pi_conv).unwrap(), pi_jsonl, "conversations/pi preservado");
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn importar_passos_pula_pi_sem_converter_nem_gravar() {
        let base = dir_temporario("importar");
        let destino = base.join("destino");
        fs::create_dir_all(&destino).unwrap();
        let claude_id = "22222222-2222-4222-8222-222222222222";
        let claude_nome = format!("claude-{claude_id}.json");
        let pi_bytes = b"{\"message\":{\"role\":\"user\",\"content\":\"oi pi\"}}\n".to_vec();
        let claude_bytes = serde_json::to_vec(&json!({
            "schemaVersion": 1, "engine": "claude", "id": claude_id, "nativeSessionId": claude_id,
            "nativeEstablished": true, "courseId": "curso-b1", "started": 1, "preview": "Conversa claude",
            "messages": [{"role": "user", "content": [{"type": "text", "text": "oi"}]}]
        }))
        .unwrap();
        let pi_path = "payload/conversations/pi/pi-1.jsonl".to_string();
        let claude_path = format!("payload/conversations/claude/{claude_nome}");
        let entradas = vec![
            json!({
                "kind": "conversations", "rel": "pi/pi-1.jsonl", "archivePath": pi_path,
                "engine": "pi", "originalName": "pi-1.jsonl",
                "bytes": pi_bytes.len(), "sha256": zipmin::sha256_hex(&pi_bytes),
            }),
            json!({
                "kind": "conversations", "rel": format!("claude/{claude_nome}"), "archivePath": claude_path,
                "engine": "claude", "originalName": claude_nome,
                "bytes": claude_bytes.len(), "sha256": zipmin::sha256_hex(&claude_bytes),
            }),
        ];
        let mut buffers = HashMap::new();
        buffers.insert(pi_path, pi_bytes);
        buffers.insert(claude_path, claude_bytes);
        let aberto = PacoteAberto {
            manifesto: json!({
                "kind": "mesa-study-package", "format": PACKAGE_FORMAT,
                "course": {"name": "Matéria", "sourceId": "origem"},
                "source": {"materialsDir": "", "learningDir": ""},
                "features": {"conversations": true},
            }),
            entradas,
            buffers,
        };
        let saida = importar_passos(&aberto, &destino, &destino.to_string_lossy(), "Importada", "materia-nova-1").unwrap();
        let convs = saida["record"]["conversations"].as_array().unwrap();
        assert_eq!(convs.len(), 1, "só a conversa nativa é importada");
        assert_eq!(convs[0]["engine"], json!("claude"));
        assert_eq!(convs[0]["originalName"], json!(claude_nome));
        assert_eq!(convs[0]["origin"], Value::Null, "Pi antigo não vira transcrição claude com origin pi");
        let conversas_dir = destino.join("conversas");
        assert!(!conversas_dir.join("pi").exists(), "nenhum diretório pi criado");
        let claude_dir = conversas_dir.join("claude");
        assert!(claude_dir.is_dir());
        let arquivos: Vec<_> = fs::read_dir(&claude_dir).unwrap().flatten().collect();
        assert_eq!(arquivos.len(), 1, "uma única conversa importada");
        let escrito = fs::read_to_string(arquivos[0].path()).unwrap();
        assert!(!escrito.contains("oi pi"), "conteúdo do JSONL pi não é convertido nem gravado");
        let _ = fs::remove_dir_all(&base);
    }

    fn dir_temp_canonico(rotulo: &str) -> PathBuf {
        let dir = dir_temporario(rotulo);
        crate::caminho::canonico(&dir).unwrap()
    }

    fn bytes_pacote_minimo(nome_curso: &str) -> Vec<u8> {
        let conteudo = b"# Aula\n\nTexto sintetico.\n";
        let rel = "aula.md";
        let archive = format!("payload/materials/{rel}");
        let manifesto = json!({
            "kind": "mesa-study-package",
            "format": PACKAGE_FORMAT,
            "created": "2026-12-21T00:00:00.000Z",
            "appVersion": "0.1.0",
            "host": {"platform": "linux", "node": ""},
            "course": {"name": nome_curso, "sourceId": "origem-1"},
            "source": {"materialsDir": "/origem/materiais", "learningDir": ""},
            "features": {
                "materials": true, "learning": false, "review": false, "bookmarks": false,
                "resume": false, "annotations": false, "conversations": false
            },
            "counts": {"files": 1, "bytes": conteudo.len(), "conversations": 0},
            "conversations": [],
            "files": [{
                "kind": "materials",
                "rel": rel,
                "archivePath": archive,
                "bytes": conteudo.len(),
                "sha256": zipmin::sha256_hex(conteudo),
            }],
        });
        let entradas = vec![
            (archive, conteudo.to_vec()),
            (
                MANIFEST_NAME.to_string(),
                format!("{}\n", serde_json::to_string_pretty(&manifesto).unwrap()).into_bytes(),
            ),
        ];
        zipmin::gravar_zip(&entradas, true).unwrap()
    }

    fn escrever_pacote(dir: &Path, nome: &str, bytes: &[u8]) -> PathBuf {
        std::fs::create_dir_all(dir).unwrap();
        let caminho = dir.join(nome);
        std::fs::write(&caminho, bytes).unwrap();
        crate::caminho::canonico(&caminho).unwrap()
    }

    fn retrato(dir: &Path) -> Vec<(String, bool, u64)> {
        fn andar(base: &Path, atual: &Path, saida: &mut Vec<(String, bool, u64)>) {
            let Ok(entradas) = std::fs::read_dir(atual) else { return; };
            let mut itens: Vec<_> = entradas.flatten().collect();
            itens.sort_by_key(|entrada| entrada.file_name());
            for entrada in itens {
                let caminho = entrada.path();
                let relativo = caminho
                    .strip_prefix(base)
                    .unwrap_or(&caminho)
                    .to_string_lossy()
                    .into_owned();
                let meta = std::fs::symlink_metadata(&caminho).unwrap();
                let eh_pasta = meta.is_dir();
                saida.push((relativo, eh_pasta, if eh_pasta { 0 } else { meta.len() }));
                if eh_pasta {
                    andar(base, &caminho, saida);
                }
            }
        }
        let mut saida = Vec::new();
        andar(dir, dir, &mut saida);
        saida
    }

    fn escrever_config_casca(host: &Path, valor: Value) {
        std::fs::write(host.join("config.json"), valor.to_string()).unwrap();
    }

    fn escrever_loja_json(caminho: &Path, valor: &Value) {
        std::fs::write(caminho, valor.to_string()).unwrap();
    }

    #[test]
    fn preparar_valida_allowlist_de_arquivo_e_pasta_antes_de_ler_ou_planejar() {
        let base = dir_temp_canonico("preparar-allowlist");
        let host = base.join("host");
        let picked = base.join("backup-picked");
        let config_dest = base.join("backup-config");
        let fora = base.join("fora");
        let pacotes = base.join("pacotes");
        for dir in [&host, &picked, &config_dest, &fora, &pacotes] {
            std::fs::create_dir_all(dir).unwrap();
        }
        let bom = escrever_pacote(&pacotes, "bom.mesa-materia", &bytes_pacote_minimo("Origem"));
        let ruim = escrever_pacote(&pacotes, "ruim.mesa-materia", b"nao e zip");
        let nao_escolhido = escrever_pacote(&pacotes, "nao.mesa-materia", &bytes_pacote_minimo("Origem"));

        let concessoes = crate::concessoes::EstadoConcessoes::novo();
        assert!(concessoes.conceder_pasta_fluxo("backup", &picked).is_some());
        assert!(concessoes.conceder_pacote(&bom).is_some());
        assert!(concessoes.conceder_pacote(&ruim).is_some());

        let retrato_picked = retrato(&picked);
        let retrato_fora = retrato(&fora);
        let previa = preparar_pacote_em(
            &host,
            &concessoes,
            bom.to_str().unwrap(),
            picked.to_str().unwrap(),
            "Importada",
        )
        .unwrap();
        assert_eq!(previa["counts"]["files"], json!(1));
        assert_eq!(previa["counts"]["materials"], json!(1));
        assert_eq!(previa["file"], json!(bom.to_string_lossy()));
        assert_eq!(
            PathBuf::from(previa["destination"]["dir"].as_str().unwrap()),
            picked.join("Importada")
        );
        assert_eq!(retrato(&picked), retrato_picked, "prévia não cria destino nem sonda escrita");
        assert!(!picked.join("Importada").exists());

        let erro = preparar_pacote_em(
            &host,
            &concessoes,
            nao_escolhido.to_str().unwrap(),
            picked.to_str().unwrap(),
            "Importada",
        )
        .unwrap_err();
        assert!(erro.contains("casca_pacote_preparar"), "{erro}");
        assert!(erro.contains("escolhido"), "{erro}");
        assert_eq!(retrato(&picked), retrato_picked);

        // Caminho relativo ou vazio do pacote é recusado pela allowlist.
        let relativo = bom.file_name().unwrap().to_str().unwrap();
        let erro_relativo = preparar_pacote_em(
            &host,
            &concessoes,
            relativo,
            picked.to_str().unwrap(),
            "Importada",
        )
        .unwrap_err();
        assert!(erro_relativo.contains("escolhido"), "{erro_relativo}");
        let erro_vazio_arquivo =
            preparar_pacote_em(&host, &concessoes, "", picked.to_str().unwrap(), "").unwrap_err();
        assert!(erro_vazio_arquivo.contains("Escolha o arquivo da matéria"));

        let erro = preparar_pacote_em(
            &host,
            &concessoes,
            bom.to_str().unwrap(),
            fora.to_str().unwrap(),
            "Importada",
        )
        .unwrap_err();
        assert!(erro.contains("casca_pacote_preparar"), "{erro}");
        assert!(erro.contains("backup"), "{erro}");
        assert_eq!(retrato(&fora), retrato_fora);
        assert_eq!(retrato(&picked), retrato_picked);

        // Pasta inválida com pacote escolhido mas zip inválido: recusa pela
        // allowlist da pasta antes de abrir o zip / sondar o destino.
        let erro = preparar_pacote_em(
            &host,
            &concessoes,
            ruim.to_str().unwrap(),
            fora.to_str().unwrap(),
            "Importada",
        )
        .unwrap_err();
        assert!(erro.contains("casca_pacote_preparar") && erro.contains("backup"), "{erro}");
        assert!(!erro.contains("manifesto") && !erro.contains("zip"), "não leu o zip: {erro}");
        assert_eq!(retrato(&fora), retrato_fora);

        // `destination` atual do mesa-backup.json do host também autoriza.
        std::fs::write(
            host.join("mesa-backup.json"),
            json!({"destination": config_dest.to_string_lossy()}).to_string(),
        )
        .unwrap();
        crate::janela::registrar_concessao_escolha(
            &concessoes,
            "mesa-materia",
            Some("pacote"),
            bom.to_str(),
            true,
        );
        let previa_config = preparar_pacote_em(
            &host,
            &concessoes,
            bom.to_str().unwrap(),
            config_dest.to_str().unwrap(),
            "Outra",
        )
        .unwrap();
        assert_eq!(
            PathBuf::from(previa_config["destination"]["dir"].as_str().unwrap()),
            config_dest.join("Outra")
        );

        // Host forjado com o mesmo destination não autoriza: vale o dir do host.
        let host_forjado = base.join("host-forjado");
        std::fs::create_dir_all(&host_forjado).unwrap();
        std::fs::write(
            host_forjado.join("mesa-backup.json"),
            json!({"destination": fora.to_string_lossy()}).to_string(),
        )
        .unwrap();
        assert!(preparar_pacote_em(
            &host,
            &concessoes,
            bom.to_str().unwrap(),
            fora.to_str().unwrap(),
            "Importada",
        )
        .is_err());

        let vazio_pasta =
            preparar_pacote_em(&host, &concessoes, bom.to_str().unwrap(), "", "").unwrap_err();
        assert!(vazio_pasta.contains("Escolha a pasta onde a matéria nova vai ficar"));
        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn importar_registra_import_id_e_destino_canonico_e_respeita_allowlist() {
        let base = dir_temp_canonico("importar-allowlist");
        let host = base.join("host");
        let picked = base.join("backup-picked");
        let config_dest = base.join("backup-config");
        let fora = base.join("fora");
        let pacotes = base.join("pacotes");
        for dir in [&host, &picked, &config_dest, &fora, &pacotes] {
            std::fs::create_dir_all(dir).unwrap();
        }
        let bom = escrever_pacote(&pacotes, "bom.mesa-materia", &bytes_pacote_minimo("Origem"));
        let nao_escolhido =
            escrever_pacote(&pacotes, "nao.mesa-materia", &bytes_pacote_minimo("Origem"));

        let concessoes = crate::concessoes::EstadoConcessoes::novo();
        assert!(concessoes.conceder_pasta_fluxo("backup", &picked).is_some());
        assert!(concessoes.conceder_pacote(&bom).is_some());
        let estado = EstadoPacote::novo();

        let retrato_picked = retrato(&picked);
        let retrato_fora = retrato(&fora);
        let erro = importar_pacote_em(
            &host,
            &concessoes,
            &estado,
            nao_escolhido.to_str().unwrap(),
            picked.to_str().unwrap(),
            "Importada",
        )
        .unwrap_err();
        assert!(erro.contains("casca_pacote_importar") && erro.contains("escolhido"), "{erro}");
        assert_eq!(retrato(&picked), retrato_picked);

        let erro = importar_pacote_em(
            &host,
            &concessoes,
            &estado,
            bom.to_str().unwrap(),
            fora.to_str().unwrap(),
            "Importada",
        )
        .unwrap_err();
        assert!(erro.contains("casca_pacote_importar") && erro.contains("backup"), "{erro}");
        assert_eq!(retrato(&fora), retrato_fora);

        let saida = importar_pacote_em(
            &host,
            &concessoes,
            &estado,
            bom.to_str().unwrap(),
            picked.to_str().unwrap(),
            "Importada",
        )
        .unwrap();
        assert_eq!(saida["imported"], json!(true));
        let destino_texto = saida["destination"].as_str().unwrap();
        assert_eq!(PathBuf::from(destino_texto), picked.join("Importada"));
        assert!(picked.join("Importada").join("materiais").join("aula.md").is_file());
        let import_id = saida["importId"].as_str().unwrap();
        assert_eq!(import_id.len(), 32, "importId opaco: {import_id}");
        assert!(import_id.chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase()));
        assert_eq!(
            estado.destino_do_import(import_id),
            Some(
                crate::caminho::canonico(picked.join("Importada"))
                    .unwrap()
                    .to_string_lossy()
                    .into_owned()
            ),
            "EstadoPacote guarda o destino canônico do import"
        );
        assert_ne!(estado.destino_do_import("00000000000000000000000000000000"), Some(destino_texto.to_string()));

        std::fs::write(
            host.join("mesa-backup.json"),
            json!({"destination": config_dest.to_string_lossy()}).to_string(),
        )
        .unwrap();
        let saida_config = importar_pacote_em(
            &host,
            &concessoes,
            &estado,
            bom.to_str().unwrap(),
            config_dest.to_str().unwrap(),
            "Da config",
        )
        .unwrap();
        assert_eq!(saida_config["imported"], json!(true));
        assert_eq!(PathBuf::from(saida_config["destination"].as_str().unwrap()), config_dest.join("Da config"));
        let id_config = saida_config["importId"].as_str().unwrap();
        assert_ne!(id_config, import_id);
        assert!(estado.destino_do_import(id_config).is_some());

        // Outro host com o destino em `fora` não autoriza o host real.
        let host_forjado = base.join("host-forjado");
        std::fs::create_dir_all(&host_forjado).unwrap();
        std::fs::write(
            host_forjado.join("mesa-backup.json"),
            json!({"destination": fora.to_string_lossy()}).to_string(),
        )
        .unwrap();
        assert!(importar_pacote_em(
            &host,
            &concessoes,
            &estado,
            bom.to_str().unwrap(),
            fora.to_str().unwrap(),
            "Forjada",
        )
        .is_err());
        assert_eq!(retrato(&fora), retrato_fora);
        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn exportar_deriva_curso_e_learning_do_host_e_mantem_manifesto_para_importar() {
        let base = dir_temp_canonico("exportar-paridade");
        let host = base.join("host");
        let vault = base.join("vault");
        let curso_calc = base.join("cursos").join("calc");
        let curso_fis = base.join("cursos").join("fis");
        let backup = base.join("backup");
        let backup_cfg = base.join("backup-config");
        let learning_calc = host.join("learning").join("Courses").join("calc");
        let estudo_host = host.join("estudo");
        let descoberto = vault.join("Courses").join("Physics I");
        for dir in [&host, &curso_calc, &curso_fis, &backup, &backup_cfg, &learning_calc, &estudo_host, &descoberto] {
            std::fs::create_dir_all(dir).unwrap();
        }
        std::fs::write(curso_calc.join("aula.md"), b"# Aula\n").unwrap();
        std::fs::create_dir_all(curso_calc.join("Materiais da Mesa")).unwrap();
        std::fs::write(curso_calc.join("Materiais da Mesa").join("guia.pdf"), b"%PDF-1.7\n").unwrap();
        std::fs::write(learning_calc.join("resumo.xopp"), b"xopp").unwrap();
        std::fs::write(curso_fis.join("nota.md"), b"# Fisica\n").unwrap();
        std::fs::write(estudo_host.join("extra.md"), b"# Estudo\n").unwrap();
        std::fs::write(descoberto.join("_state.md"), "---\ncourse: Physics I\n---\n").unwrap();
        std::fs::write(descoberto.join("aula.md"), b"# Fisica descoberta\n").unwrap();
        escrever_config_casca(
            &host,
            json!({
                "vaultPath": vault.to_string_lossy(),
                "courses": [
                    {"id": "calc", "name": "Cálculo", "path": curso_calc.to_string_lossy()},
                    {"id": "fis", "name": "Física", "path": curso_fis.to_string_lossy()}
                ]
            }),
        );
        let caminho_calc = curso_calc.to_string_lossy().into_owned();
        let caminho_learning = learning_calc.to_string_lossy().into_owned();
        escrever_loja_json(
            &host.join("review.json"),
            &json!({
                "calc": [{
                    "question": "q",
                    "material": format!("{caminho_calc}/aula.md"),
                    "estudo": format!("{caminho_learning}/resumo.xopp")
                }]
            }),
        );

        let concessoes = crate::concessoes::EstadoConcessoes::novo();
        assert!(concessoes.conceder_pasta_fluxo("backup", &backup).is_some());
        let saida = exportar_pacote_em(
            &host,
            &concessoes,
            backup.to_str().unwrap(),
            "Cálculo",
            "calc",
            false,
        )
        .unwrap();
        let arquivo = PathBuf::from(saida["file"].as_str().unwrap());
        assert_eq!(arquivo.parent(), Some(backup.as_path()));
        assert_eq!(saida["renamed"], json!(false));
        let bytes = std::fs::read(&arquivo).unwrap();
        let aberto = abrir_pacote(&bytes).unwrap();
        assert_eq!(aberto.manifesto["course"]["name"], json!("Cálculo"));
        assert_eq!(aberto.manifesto["course"]["sourceId"], json!("calc"));
        assert_eq!(
            aberto.manifesto["source"]["materialsDir"],
            json!(curso_calc.to_string_lossy())
        );
        assert_eq!(
            aberto.manifesto["source"]["learningDir"],
            json!(learning_calc.to_string_lossy())
        );
        assert_eq!(aberto.manifesto["features"]["materials"], json!(true));
        assert_eq!(aberto.manifesto["features"]["learning"], json!(true));
        assert_eq!(aberto.manifesto["features"]["review"], json!(true));

        // Curso sem learning/Courses/<id>: cai em <host>/estudo (regra do shim).
        let fis = exportar_pacote_em(
            &host,
            &concessoes,
            backup.to_str().unwrap(),
            "Física",
            "fis",
            false,
        )
        .unwrap();
        let aberto_fis = abrir_pacote(&std::fs::read(fis["file"].as_str().unwrap()).unwrap()).unwrap();
        assert_eq!(aberto_fis.manifesto["source"]["materialsDir"], json!(curso_fis.to_string_lossy()));
        assert_eq!(aberto_fis.manifesto["source"]["learningDir"], json!(estudo_host.to_string_lossy()));

        // Curso descoberto no cofre: rótulo padrão da 1.5.3 e pasta do cofre.
        let descoberto_saida = exportar_pacote_em(
            &host,
            &concessoes,
            backup.to_str().unwrap(),
            "",
            "Physics I",
            false,
        )
        .unwrap();
        let aberto_descoberto =
            abrir_pacote(&std::fs::read(descoberto_saida["file"].as_str().unwrap()).unwrap()).unwrap();
        assert_eq!(aberto_descoberto.manifesto["course"]["name"], json!("Física I"));
        assert_eq!(
            aberto_descoberto.manifesto["source"]["materialsDir"],
            json!(descoberto.to_string_lossy())
        );

        // `destination` atual do mesa-backup.json também autoriza exportar.
        std::fs::write(
            host.join("mesa-backup.json"),
            json!({"destination": backup_cfg.to_string_lossy()}).to_string(),
        )
        .unwrap();
        let cfg_saida = exportar_pacote_em(
            &host,
            &concessoes,
            backup_cfg.to_str().unwrap(),
            "Cálculo",
            "calc",
            false,
        )
        .unwrap();
        assert_eq!(PathBuf::from(cfg_saida["file"].as_str().unwrap()).parent(), Some(backup_cfg.as_path()));

        // Paridade exportar → importar: o manifesto leva materiaisDir e
        // learningDir do host e o import remapeia o store para o destino novo.
        assert!(concessoes.conceder_pacote(&arquivo).is_some());
        let pasta_import = base.join("import");
        std::fs::create_dir_all(&pasta_import).unwrap();
        assert!(concessoes.conceder_pasta_fluxo("backup", &pasta_import).is_some());
        let estado = EstadoPacote::novo();
        let importado = importar_pacote_em(
            &host,
            &concessoes,
            &estado,
            arquivo.to_str().unwrap(),
            pasta_import.to_str().unwrap(),
            "Importada",
        )
        .unwrap();
        assert_eq!(importado["imported"], json!(true));
        assert!(importado["importId"].is_string());
        let destino_import = PathBuf::from(importado["destination"].as_str().unwrap());
        assert!(destino_import.join("materiais").join("aula.md").is_file());
        assert!(destino_import.join("estudo").join("resumo.xopp").is_file());
        let mesa_review: Value = serde_json::from_slice(
            &std::fs::read(destino_import.join("mesa").join("review.json")).unwrap(),
        )
        .unwrap();
        let materiais_novo = destino_import.join("materiais").to_string_lossy().into_owned();
        let estudo_novo = destino_import.join("estudo").to_string_lossy().into_owned();
        assert_eq!(
            mesa_review[0]["material"],
            json!(PathBuf::from(&materiais_novo).join("aula.md").to_string_lossy())
        );
        assert_eq!(
            mesa_review[0]["estudo"],
            json!(PathBuf::from(&estudo_novo).join("resumo.xopp").to_string_lossy())
        );
        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn exportar_curso_descoberto_ignora_entrada_stale_do_config() {
        let base = dir_temp_canonico("exportar-stale");
        let host = base.join("host");
        let vault = base.join("vault");
        let descoberto = vault.join("Courses").join("Materia");
        let stale = base.join("antigo").join("Materia");
        let backup = base.join("backup");
        for dir in [&host, &descoberto, &backup] {
            std::fs::create_dir_all(dir).unwrap();
        }
        std::fs::write(descoberto.join("_state.md"), "---\ncourse: Materia\n---\n").unwrap();
        std::fs::write(descoberto.join("aula.md"), b"# Aula descoberta\n").unwrap();
        assert!(!stale.exists(), "entrada stale do config sem pasta no disco");
        escrever_config_casca(
            &host,
            json!({
                "vaultPath": vault.to_string_lossy(),
                "courses": [{"id": "Materia", "name": "Matéria", "path": stale.to_string_lossy()}]
            }),
        );
        let concessoes = crate::concessoes::EstadoConcessoes::novo();
        assert!(concessoes.conceder_pasta_fluxo("backup", &backup).is_some());
        let saida = exportar_pacote_em(
            &host,
            &concessoes,
            backup.to_str().unwrap(),
            "Materia",
            "Materia",
            false,
        )
        .expect("exporta a matéria descoberta apesar da entrada stale");
        let arquivo = PathBuf::from(saida["file"].as_str().unwrap());
        let aberto = abrir_pacote(&std::fs::read(&arquivo).unwrap()).unwrap();
        assert_eq!(aberto.manifesto["course"]["name"], json!("Matéria"));
        assert_eq!(aberto.manifesto["course"]["sourceId"], json!("Materia"));
        assert_eq!(
            aberto.manifesto["source"]["materialsDir"],
            json!(descoberto.to_string_lossy())
        );
        assert_eq!(aberto.manifesto["features"]["materials"], json!(true));
        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn exportar_curso_legado_sem_id_resolve_pelo_slug_do_renderer() {
        let base = dir_temp_canonico("exportar-legado-slug");
        let host = base.join("host");
        let curso = base.join("cursos").join("Materia");
        let backup = base.join("backup");
        for dir in [&host, &curso, &backup] {
            std::fs::create_dir_all(dir).unwrap();
        }
        std::fs::write(curso.join("aula.md"), b"# Aula legada\n").unwrap();
        escrever_config_casca(
            &host,
            json!({
                "courses": [{"name": "Matéria antiga", "path": curso.to_string_lossy()}]
            }),
        );
        let concessoes = crate::concessoes::EstadoConcessoes::novo();
        assert!(concessoes.conceder_pasta_fluxo("backup", &backup).is_some());
        let saida = exportar_pacote_em(
            &host,
            &concessoes,
            backup.to_str().unwrap(),
            "Matéria antiga",
            "materia",
            false,
        )
        .expect("renderer manda o slug derivado do basename sem id");
        let arquivo = PathBuf::from(saida["file"].as_str().unwrap());
        let aberto = abrir_pacote(&std::fs::read(&arquivo).unwrap()).unwrap();
        assert_eq!(aberto.manifesto["course"]["name"], json!("Matéria antiga"));
        assert_eq!(aberto.manifesto["course"]["sourceId"], json!("materia"));
        assert_eq!(
            aberto.manifesto["source"]["materialsDir"],
            json!(curso.to_string_lossy())
        );
        assert_eq!(aberto.manifesto["features"]["materials"], json!(true));
        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn exportar_recusa_curso_desconhecido_mesa_free_vazio_e_pasta_fora_da_allowlist() {
        let base = dir_temp_canonico("exportar-negativas");
        let host = base.join("host");
        let vault = base.join("vault");
        let curso = base.join("cursos").join("calc");
        let backup = base.join("backup");
        let fora = base.join("fora");
        let oculta = vault.join("Courses").join("Oculta");
        for dir in [&host, &curso, &backup, &fora, &oculta] {
            std::fs::create_dir_all(dir).unwrap();
        }
        std::fs::write(curso.join("aula.md"), b"# Aula\n").unwrap();
        std::fs::write(oculta.join("_state.md"), "x").unwrap();
        std::fs::write(oculta.join("aula.md"), b"# Oculta\n").unwrap();
        escrever_config_casca(
            &host,
            json!({
                "vaultPath": vault.to_string_lossy(),
                "courses": [{"id": "calc", "name": "Cálculo", "path": curso.to_string_lossy()}],
                "hiddenCourses": ["Oculta"]
            }),
        );
        let concessoes = crate::concessoes::EstadoConcessoes::novo();
        assert!(concessoes.conceder_pasta_fluxo("backup", &backup).is_some());
        let retrato_backup = retrato(&backup);
        let retrato_fora = retrato(&fora);
        for id in ["", "   ", "mesa-free", "desconhecido", "../calc", "Oculta"] {
            let erro = exportar_pacote_em(
                &host,
                &concessoes,
                backup.to_str().unwrap(),
                "x",
                id,
                false,
            )
            .unwrap_err();
            assert!(erro.contains("Matéria não encontrada"), "id {id:?}: {erro}");
            assert_eq!(retrato(&backup), retrato_backup, "nenhum arquivo para id {id:?}");
        }
        let erro = exportar_pacote_em(
            &host,
            &concessoes,
            fora.to_str().unwrap(),
            "x",
            "calc",
            false,
        )
        .unwrap_err();
        assert!(erro.contains("casca_pacote_exportar") && erro.contains("backup"), "{erro}");
        assert_eq!(retrato(&fora), retrato_fora, "pasta fora da allowlist intocada");
        let _ = std::fs::remove_dir_all(&base);
    }
}
