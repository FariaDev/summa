//! Fila e bandeja que sobrevivem ao fechamento (B.9), porte do
//! `desk/pending.cjs` da 1.5.3: `pending.json` na pasta da casca, chaveado
//! pelo caminho da conversa. A fila entra primeiro; a bandeja perde as
//! últimas imagens até caber no teto de disco (40 MiB do núcleo). Leitura
//! tolerante como a fiel: arquivo torto vira "nada guardado".

use serde::Serialize;
use serde_json::{json, Map, Value};
use std::collections::{HashMap, HashSet};
use std::sync::Mutex;

pub const MAX_STORED_BYTES: usize = 41_943_040;
const MAX_DATA_URL: usize = 16_777_216;
const MAX_NOTEBOOKS: usize = 4;
const MAX_NOTEBOOK_NAME: usize = 200;
const MAX_NOTEBOOK_THUMB: usize = 1_200_000;
const MAX_PATH: usize = 4096;
const MAX_CHAT_PDFS: usize = 4;
const MAX_NAME: usize = 200;
const MAX_PAGES: f64 = 100_000.0;
const MAX_DRAFT: usize = 100_000;
const MAX_ID: usize = 80;
const MAX_IMAGES_STORED: usize = 4;

fn caminho_de(dir: &str) -> String {
    format!("{dir}/pending.json")
}

fn eh_objeto(v: &Value) -> bool {
    v.is_object()
}

fn texto(v: Option<&Value>) -> String {
    v.and_then(|x| x.as_str()).unwrap_or("").to_string()
}

fn uma_linha(bruto: &str, teto: usize) -> String {
    let limpo: String = bruto.split_whitespace().collect::<Vec<_>>().join(" ");
    limpo.chars().take(teto).collect()
}

fn pagina_inteira(v: Option<&Value>) -> i64 {
    let n = v.and_then(|x| x.as_f64()).unwrap_or(f64::NAN);
    if n.is_finite() && n > 0.0 {
        n.trunc().min(MAX_PAGES) as i64
    } else {
        1
    }
}

fn caminho_absoluto(caminho: &str) -> bool {
    if caminho.starts_with('/') || caminho.starts_with("\\\\") {
        return true;
    }
    let bytes = caminho.as_bytes();
    bytes.len() >= 3
        && bytes[0].is_ascii_alphabetic()
        && bytes[1] == b':'
        && (bytes[2] == b'\\' || bytes[2] == b'/')
}

/// Proveniência da imagem ({capturedAt, exercise, app}), como a fiel.
fn proveniencia(fonte: &Value) -> Map<String, Value> {
    let mut out = Map::new();
    let capturado = fonte
        .get("capturedAt")
        .and_then(|x| x.as_f64())
        .filter(|n| n.is_finite() && *n > 0.0);
    if let Some(n) = capturado {
        out.insert("capturedAt".into(), json!(n));
    }
    let exercicio = uma_linha(&texto(fonte.get("exercise")), 240);
    if !exercicio.is_empty() {
        out.insert("exercise".into(), json!(exercicio));
    }
    let app = uma_linha(&texto(fonte.get("app")), 120);
    if !app.is_empty() {
        out.insert("app".into(), json!(app));
    }
    out
}

/// O mime do data URL (`data:<mime>;base64,...`), se o formato confere.
fn mime_do_data_url(data_url: &str) -> Option<String> {
    let resto = data_url.strip_prefix("data:")?;
    let (mime, codificado) = resto.split_once(";base64,")?;
    if mime.is_empty()
        || codificado.is_empty()
        || !codificado.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'+' || b == b'/' || b == b'=')
    {
        return None;
    }
    Some(mime.to_string())
}

/// Imagens guardadas: teto do núcleo (4), data URL válido de até 16 Mi de
/// caracteres; proveniência mantida. Formas tortas caem fora, sem lançar.
fn normalizar_imagens(bruto: &Value) -> Vec<Value> {
    let lista = bruto.as_array().cloned().unwrap_or_default();
    let mut out: Vec<Value> = Vec::new();
    for item in &lista {
        if out.len() >= MAX_IMAGES_STORED {
            break;
        }
        let fonte: Value = match item.as_str() {
            Some(s) => json!({"dataUrl": s}),
            None => item.clone(),
        };
        let data_url = texto(fonte.get("dataUrl"));
        let Some(mime_url) = mime_do_data_url(&data_url) else { continue };
        if data_url.len() > MAX_DATA_URL {
            continue;
        }
        if out.iter().any(|o: &Value| o.get("dataUrl") == Some(&Value::String(data_url.clone()))) {
            continue;
        }
        let declarado = {
            let m = texto(fonte.get("mimeType"));
            if m.is_empty() { texto(fonte.get("mime")) } else { m }
        };
        let mut imagem = Map::new();
        imagem.insert("dataUrl".into(), Value::String(data_url));
        imagem.insert(
            "mimeType".into(),
            Value::String(if mime_url.is_empty() { declarado } else { mime_url }),
        );
        imagem.insert("name".into(), Value::String(texto(fonte.get("name"))));
        imagem.extend(proveniencia(&fonte));
        out.push(Value::Object(imagem));
    }
    out
}

/// Fatos de PDF (o `normalizePdfFacts` fiel): caminhos absolutos curtos, sem
/// repetir, até 4; nome e páginas são dicas de exibição. O `authorize` do
/// chat (R4, `chatpdf.rs`) reusando a mesma normalização.
pub(crate) fn normalizar_pdfs(bruto: &Value) -> Vec<Value> {
    let lista = bruto.as_array().cloned().unwrap_or_default();
    let mut out: Vec<Value> = Vec::new();
    let mut vistos: HashSet<String> = HashSet::new();
    for item in &lista {
        if out.len() >= MAX_CHAT_PDFS {
            break;
        }
        let caminho = texto(item.get("path")).trim().to_string();
        if caminho.is_empty() || caminho.len() > MAX_PATH || !caminho_absoluto(&caminho) || !vistos.insert(caminho.clone()) {
            continue;
        }
        let mut nome: String = texto(item.get("name")).trim().chars().take(MAX_NAME).collect();
        if nome.is_empty() {
            nome = caminho.rsplit(['/', '\\']).next().unwrap_or(&caminho).to_string();
        }
        out.push(json!({"path": caminho, "name": nome, "pages": pagina_inteira(item.get("pages"))}));
    }
    out
}

/// Recorte do caderno (o `notebookRecorte` fiel): quatro números finitos,
/// x/y ≥ 0, largura/altura > 0.
fn recorte_valido(bruto: Option<&Value>) -> Option<Value> {
    let obj = bruto?.as_object()?;
    let numero = |nome: &str| obj.get(nome).and_then(|v| v.as_f64()).filter(|n| n.is_finite());
    let (x, y, largura, altura) = (numero("x")?, numero("y")?, numero("largura")?, numero("altura")?);
    if x < 0.0 || y < 0.0 || largura <= 0.0 || altura <= 0.0 {
        return None;
    }
    Some(json!({"x": x, "y": y, "largura": largura, "altura": altura}))
}

/// Cadernos da bandeja (o `notebookFact` fiel): arquivo no disco, página
/// 1..100000, miniatura PNG reduzida; identidade caminho#página#recorte.
fn normalizar_cadernos(bruto: &Value) -> Vec<Value> {
    let lista = bruto.as_array().cloned().unwrap_or_default();
    let mut out: Vec<Value> = Vec::new();
    let mut chaves: HashSet<String> = HashSet::new();
    for item in &lista {
        if out.len() >= MAX_NOTEBOOKS || !eh_objeto(item) {
            continue;
        }
        let caminho = texto(item.get("caminho")).trim().to_string();
        if caminho.is_empty()
            || caminho.len() > MAX_PATH
            || !caminho.to_ascii_lowercase().ends_with(".xopp")
            || !std::path::Path::new(&caminho).is_file()
        {
            continue;
        }
        let pagina_num = item.get("pagina").and_then(|v| v.as_f64()).unwrap_or(f64::NAN);
        if !pagina_num.is_finite() || pagina_num < 1.0 {
            continue;
        }
        let pagina = (pagina_num.trunc() as i64).min(100_000);
        let mut nome = uma_linha(&texto(item.get("nome")), MAX_NOTEBOOK_NAME);
        if nome.is_empty() {
            let base = caminho.rsplit(['/', '\\']).next().unwrap_or(&caminho);
            nome = base.strip_suffix(".xopp").unwrap_or(base).to_string();
        }
        let thumb_bruto = texto(item.get("thumb"));
        let thumb_ok = thumb_bruto.starts_with("data:image/png;base64,")
            && thumb_bruto.len() <= MAX_NOTEBOOK_THUMB
            && thumb_bruto.len() > "data:image/png;base64,".len();
        let recorte = recorte_valido(item.get("recorte"));
        let chave = match &recorte {
            Some(r) => format!(
                "{caminho}#{pagina}#{},{},{},{}",
                r.get("x").unwrap(),
                r.get("y").unwrap(),
                r.get("largura").unwrap(),
                r.get("altura").unwrap()
            ),
            None => format!("{caminho}#{pagina}"),
        };
        if !chaves.insert(chave) {
            continue;
        }
        let mut cartao = Map::new();
        cartao.insert("caminho".into(), json!(caminho));
        cartao.insert("pagina".into(), json!(pagina));
        cartao.insert("nome".into(), json!(nome));
        if thumb_ok {
            cartao.insert("thumb".into(), json!(thumb_bruto));
        }
        let pagina_id = texto(item.get("paginaId"));
        if pagina_id.len() == 16 && pagina_id.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')) {
            cartao.insert("paginaId".into(), json!(pagina_id));
        }
        if let Some(r) = recorte {
            cartao.insert("recorte".into(), r);
        }
        out.push(Value::Object(cartao));
    }
    out
}

fn normalizar_refs(bruto: &Value) -> Vec<Value> {
    let lista = bruto.as_array().cloned().unwrap_or_default();
    let mut out = Vec::new();
    for item in &lista {
        if out.len() >= 2 || !eh_objeto(item) {
            continue;
        }
        let caminho = texto(item.get("path"));
        if caminho.is_empty() {
            continue;
        }
        out.push(json!({
            "path": caminho.chars().take(MAX_PATH).collect::<String>(),
            "page": pagina_inteira(item.get("page")),
        }));
    }
    out
}

fn normalizar_mencoes(bruto: &Value) -> Vec<Value> {
    let lista = bruto.as_array().cloned().unwrap_or_default();
    let mut out: Vec<Value> = Vec::new();
    for item in &lista {
        if out.len() >= 3 {
            break;
        }
        let id = texto(Some(item));
        let valido = !id.is_empty()
            && id.len() <= 24
            && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
            && out.iter().all(|o| o.as_str() != Some(id.as_str()));
        if valido {
            out.push(json!(id));
        }
    }
    out
}

/// Peça perguntada na fila: o subconjunto fiel ({pecaId, passo>0, linhas
/// 1..N de [nome ≤40, valor ≤600]}); o resto cai fora sem lançar.
fn normalizar_peca(bruto: Option<&Value>) -> Option<Value> {
    let obj = bruto?.as_object()?;
    let peca = texto(obj.get("pecaId"));
    let passo = obj.get("passo").and_then(|v| v.as_i64()).filter(|p| *p > 0)?;
    let linhas = obj.get("linhas")?.as_array()?;
    if peca.is_empty() || peca.len() > 68 || linhas.is_empty() || linhas.len() > 40 {
        return None;
    }
    let mut pares = Vec::new();
    for linha in linhas {
        let row = linha.as_array()?;
        if row.len() != 2 {
            return None;
        }
        let nome = uma_linha(&texto(Some(&row[0])), 40);
        let valor = uma_linha(&texto(Some(&row[1])), 600);
        if nome.is_empty() || valor.is_empty() {
            return None;
        }
        pares.push(json!([nome, valor]));
    }
    let mut out = json!({"pecaId": peca, "passo": passo, "linhas": pares});
    let rotulo = texto(obj.get("rotulo"));
    if !rotulo.is_empty() && rotulo.len() <= 160 {
        out["rotulo"] = json!(rotulo);
    }
    if obj.get("ramo") == Some(&Value::Bool(true)) {
        out["ramo"] = json!(true);
    }
    Some(out)
}

fn normalizar_item(bruto: &Value, indice: usize) -> Option<Value> {
    if !eh_objeto(bruto) {
        return None;
    }
    let id_bruto = texto(bruto.get("id"));
    let id = if !id_bruto.is_empty() && id_bruto.len() <= MAX_ID {
        id_bruto
    } else {
        format!("fila-{indice}")
    };
    let texto_item: String = texto(bruto.get("text")).chars().take(MAX_DRAFT).collect();
    let imagens = normalizar_imagens(bruto.get("images").unwrap_or(&Value::Null));
    let pdfs = normalizar_pdfs(bruto.get("pdfs").unwrap_or(&Value::Null));
    let cadernos = normalizar_cadernos(bruto.get("notebooks").unwrap_or(&Value::Null));
    if texto_item.is_empty() && imagens.is_empty() && pdfs.is_empty() && cadernos.is_empty() {
        return None;
    }
    let mut item = Map::new();
    item.insert("id".into(), json!(id));
    item.insert("text".into(), json!(texto_item));
    item.insert("refs".into(), json!(normalizar_refs(bruto.get("refs").unwrap_or(&Value::Null))));
    item.insert("images".into(), json!(imagens));
    item.insert("pdfs".into(), json!(pdfs));
    if !cadernos.is_empty() {
        item.insert("notebooks".into(), json!(cadernos));
    }
    let mencoes = normalizar_mencoes(bruto.get("mentions").unwrap_or(&Value::Null));
    if !mencoes.is_empty() {
        item.insert("mentions".into(), json!(mencoes));
    }
    if let Some(peca) = normalizar_peca(bruto.get("pieceAsk")) {
        item.insert("pieceAsk".into(), peca);
    }
    Some(Value::Object(item))
}

fn normalizar_itens(bruto: &Value) -> Vec<Value> {
    let lista = bruto.as_array().cloned().unwrap_or_default();
    let mut out = Vec::new();
    for (indice, item) in lista.iter().enumerate() {
        if out.len() >= 200 {
            break;
        }
        if let Some(v) = normalizar_item(item, indice) {
            out.push(v);
        }
    }
    out
}

#[derive(Debug, Clone)]
struct Entrada {
    items: Vec<Value>,
    attachments: Vec<Value>,
    pdfs: Vec<Value>,
    notebooks: Vec<Value>,
    held: bool,
}

impl Entrada {
    fn vazia(&self) -> bool {
        self.items.is_empty() && self.attachments.is_empty() && self.pdfs.is_empty() && self.notebooks.is_empty()
    }
    fn como_json(&self) -> Value {
        json!({
            "items": self.items,
            "attachments": self.attachments,
            "pdfs": self.pdfs,
            "notebooks": self.notebooks,
            "held": self.held,
        })
    }
}

fn normalizar_entrada(bruto: &Value) -> Entrada {
    Entrada {
        items: normalizar_itens(bruto.get("items").unwrap_or(&Value::Null)),
        attachments: normalizar_imagens(bruto.get("attachments").unwrap_or(&Value::Null)),
        pdfs: normalizar_pdfs(bruto.get("pdfs").unwrap_or(&Value::Null)),
        notebooks: normalizar_cadernos(bruto.get("notebooks").unwrap_or(&Value::Null)),
        held: bruto.get("held") == Some(&Value::Bool(true)),
    }
}

/// Teto do arquivo inteiro. O de `MAX_STORED_BYTES` vale por conversa: com os
/// dois iguais, duas bandejas grandes passavam na gravação e a leitura seguinte
/// jogava fora as de todas as conversas.
const MAX_LOJA_BYTES: usize = 4 * MAX_STORED_BYTES;

fn ler_loja(dir: &str) -> HashMap<String, Entrada> {
    let caminho = caminho_de(dir);
    let Ok(meta) = std::fs::metadata(&caminho) else { return HashMap::new() };
    if meta.len() as usize > MAX_LOJA_BYTES {
        return HashMap::new();
    }
    let Ok(texto) = crate::config::ler_texto_com_retry(std::path::Path::new(&caminho)) else { return HashMap::new() };
    let Ok(bruto) = serde_json::from_str::<Value>(&texto) else { return HashMap::new() };
    let Some(obj) = bruto.as_object() else { return HashMap::new() };
    let mut out = HashMap::new();
    for (chave, valor) in obj {
        if chave.is_empty() || chave == "__proto__" || !eh_objeto(valor) {
            continue;
        }
        let entrada = normalizar_entrada(valor);
        if !entrada.vazia() {
            out.insert(chave.clone(), entrada);
        }
    }
    out
}

/* Última carga gravada POR pasta: sem o escopo, a dedupe global suprimia
   a escrita de uma pasta porque outra já tinha gravado a mesma carga
   (o flaky `esvaziar_a_bandeja_apaga_a_entrada` da suíte paralela). */
static ULTIMA_CARGA: Mutex<Option<HashMap<String, String>>> = Mutex::new(None);
static TOCADAS: Mutex<Option<HashSet<String>>> = Mutex::new(None);

fn gravar_loja(dir: &str, loja: &HashMap<String, Entrada>) -> Result<(), String> {
    let mut mapa = Map::new();
    for (chave, entrada) in loja {
        mapa.insert(chave.clone(), entrada.como_json());
    }
    let carga = Value::Object(mapa).to_string();
    /* Um backup restaurado troca o arquivo por baixo: a dedupe só vale se ele
       ainda tem o tamanho do que gravamos. */
    let no_disco = std::fs::metadata(caminho_de(dir)).map(|m| m.len() as usize).ok();
    if no_disco == Some(carga.len()) {
        let ultima = ULTIMA_CARGA.lock().unwrap_or_else(|e| e.into_inner());
        if ultima.as_ref().and_then(|m| m.get(dir)).map(|s| s.as_str()) == Some(carga.as_str()) {
            return Ok(());
        }
    }
    let caminho = caminho_de(dir);
    crate::config::gravar_atomico(std::path::Path::new(&caminho), carga.as_bytes()).map_err(|e| {
        format!(
            "pending_gravar: recebido dir {dir:?} com {} bytes; esperado escrita atômica em {caminho:?}: {e}",
            carga.len()
        )
    })?;
    /* Só depois de gravar de verdade a carga entra na dedupe: se a falha
       fosse marcada como gravada, a firma seguinte (idêntica) seria
       suprimida e a bandeja/fila sumiria no restart sem nenhum erro. */
    let mut ultima = ULTIMA_CARGA.lock().unwrap_or_else(|e| e.into_inner());
    ultima.get_or_insert_with(HashMap::new).insert(dir.to_string(), carga);
    Ok(())
}

fn podar(loja: &mut HashMap<String, Entrada>, sessao: &str) {
    loja.retain(|chave, _| {
        // A chave fiel é o caminho da conversa; chave sem forma de caminho
        // (sessão de prova) não é podada por existência em disco.
        chave == sessao || !chave.starts_with('/') || std::path::Path::new(chave).exists()
    });
}

fn bytes_de(entrada: &Entrada) -> usize {
    entrada.como_json().to_string().len()
}

fn cabe(entrada: &Entrada) -> bool {
    bytes_de(entrada) <= MAX_STORED_BYTES
}

struct Ajuste {
    entrada: Entrada,
    dropped: usize,
    tray_dropped: bool,
    pdfs_dropped: bool,
    notebooks_dropped: bool,
}

fn base(items: Vec<Value>) -> Entrada {
    Entrada { items, attachments: vec![], pdfs: vec![], notebooks: vec![], held: false }
}

/// A fila entra primeiro e é cortada do fim quando sozinha não cabe; depois
/// PDFs, cadernos e imagens da bandeja, nessa ordem (o `fitQueue` fiel).
fn ajustar_fila(itens: Vec<Value>, anexos: Vec<Value>, pdfs: Vec<Value>, cadernos: Vec<Value>) -> Ajuste {
    let mut entrada = base(itens);
    let mut dropped = 0;
    while !entrada.items.is_empty() && !cabe(&entrada) {
        entrada.items.pop();
        dropped += 1;
    }
    let mut pdfs_dropped = false;
    entrada.pdfs = pdfs;
    while !entrada.pdfs.is_empty() && !cabe(&entrada) {
        entrada.pdfs.pop();
        pdfs_dropped = true;
    }
    let mut notebooks_dropped = false;
    entrada.notebooks = cadernos;
    while !entrada.notebooks.is_empty() && !cabe(&entrada) {
        entrada.notebooks.pop();
        notebooks_dropped = true;
    }
    let mut tray_dropped = false;
    entrada.attachments = anexos;
    while !entrada.attachments.is_empty() && !cabe(&entrada) {
        entrada.attachments.pop();
        tray_dropped = true;
    }
    Ajuste { entrada, dropped, tray_dropped, pdfs_dropped, notebooks_dropped }
}

/// A bandeja não encolhe a fila (o `fitTray` fiel).
fn ajustar_bandeja(itens: Vec<Value>, imagens: Vec<Value>, pdfs: Vec<Value>, cadernos: Vec<Value>) -> Ajuste {
    let mut entrada = base(itens);
    let mut notebooks_dropped = false;
    entrada.notebooks = cadernos;
    while !entrada.notebooks.is_empty() && !cabe(&entrada) {
        entrada.notebooks.pop();
        notebooks_dropped = true;
    }
    let mut tray_dropped = false;
    entrada.attachments = imagens;
    entrada.pdfs = pdfs;
    while !entrada.attachments.is_empty() && !cabe(&entrada) {
        entrada.attachments.pop();
        tray_dropped = true;
    }
    Ajuste { entrada, dropped: 0, tray_dropped, pdfs_dropped: false, notebooks_dropped }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResultadoPending {
    pub items: Vec<Value>,
    pub attachments: Vec<Value>,
    pub pdfs: Vec<Value>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub notebooks: Vec<Value>,
    pub held: bool,
    pub dropped: usize,
    pub tray_dropped: bool,
    pub pdfs_dropped: bool,
    pub notebooks_dropped: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VistaPending {
    pub items: Vec<Value>,
    pub attachments: Vec<Value>,
    pub pdfs: Vec<Value>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub notebooks: Vec<Value>,
    pub held: bool,
    pub live: bool,
}

fn marcar_tocada(sessao: &str) {
    let mut tocadas = TOCADAS.lock().unwrap_or_else(|e| e.into_inner());
    tocadas.get_or_insert_with(HashSet::new).insert(sessao.to_string());
}

fn foi_tocada(sessao: &str) -> bool {
    TOCADAS
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .as_ref()
        .is_some_and(|s| s.contains(sessao))
}

/// Tira imagens da bandeja que está entrando até o arquivo inteiro caber.
/// @returns se tirou alguma; a janela avisa que elas não ficaram guardadas.
fn caber_na_loja(loja: &HashMap<String, Entrada>, sessao: &str, entrada: &mut Entrada, teto: usize) -> bool {
    let outras: usize = loja.iter().filter(|(chave, _)| *chave != sessao).map(|(chave, e)| chave.len() + 8 + bytes_de(e)).sum();
    let mut tirou = false;
    while !entrada.attachments.is_empty() && outras + sessao.len() + 8 + bytes_de(entrada) > teto {
        entrada.attachments.pop();
        tirou = true;
    }
    tirou
}

fn firmar(dir: &str, sessao: &str, ajuste: Ajuste, held: Option<bool>) -> Result<ResultadoPending, String> {
    let mut loja = ler_loja(dir);
    let held_final = held.unwrap_or_else(|| loja.get(sessao).is_some_and(|e| e.held));
    let mut entrada = ajuste.entrada;
    entrada.held = held_final;
    podar(&mut loja, sessao);
    let tirou = caber_na_loja(&loja, sessao, &mut entrada, MAX_LOJA_BYTES);
    if entrada.vazia() {
        loja.remove(sessao);
    } else {
        loja.insert(sessao.to_string(), entrada.clone());
    }
    gravar_loja(dir, &loja)?;
    marcar_tocada(sessao);
    Ok(ResultadoPending {
        items: entrada.items,
        attachments: entrada.attachments,
        pdfs: entrada.pdfs,
        notebooks: entrada.notebooks,
        held: entrada.held,
        dropped: ajuste.dropped,
        tray_dropped: ajuste.tray_dropped || tirou,
        pdfs_dropped: ajuste.pdfs_dropped,
        notebooks_dropped: ajuste.notebooks_dropped,
    })
}

/// O que está guardado para a conversa (o `readPending` fiel; nunca escreve).
pub fn ler(dir: &str, sessao: &str) -> VistaPending {
    let loja = ler_loja(dir);
    match loja.get(sessao) {
        Some(e) => VistaPending {
            items: e.items.clone(),
            attachments: e.attachments.clone(),
            pdfs: e.pdfs.clone(),
            notebooks: e.notebooks.clone(),
            held: e.held,
            live: foi_tocada(sessao),
        },
        None => VistaPending {
            items: vec![],
            attachments: vec![],
            pdfs: vec![],
            notebooks: vec![],
            held: false,
            live: foi_tocada(sessao),
        },
    }
}

fn caminho_caderno_concedido(caminho: &str, concessoes: &crate::concessoes::EstadoConcessoes) -> bool {
    crate::caminho::canonico(caminho)
        .ok()
        .is_some_and(|real| concessoes.autorizado_xopp(&real))
}

fn filtrar_cadernos_concedidos(
    cadernos: Vec<Value>,
    concessoes: &crate::concessoes::EstadoConcessoes,
) -> Vec<Value> {
    cadernos
        .into_iter()
        .filter(|caderno| {
            caderno
                .get("caminho")
                .and_then(Value::as_str)
                .is_some_and(|caminho| caminho_caderno_concedido(caminho, concessoes))
        })
        .collect()
}

fn item_fila_tem_conteudo(obj: &serde_json::Map<String, Value>) -> bool {
    let texto_ok = obj.get("text").and_then(Value::as_str).is_some_and(|t| !t.is_empty());
    let lista_ok = |nome: &str| {
        obj.get(nome)
            .and_then(Value::as_array)
            .is_some_and(|lista| !lista.is_empty())
    };
    texto_ok || lista_ok("images") || lista_ok("pdfs") || lista_ok("notebooks")
}

/* O payload do pending vem do renderer. O host só o transforma em fonte de
   concessão depois de confrontar cada `.xopp` com a allowlist viva — o mesmo
   cerceamento do save de PDFs/xopp, aplicado antes de gravar a bandeja/fila. */
fn filtrar_itens_cadernos_concedidos(
    itens: Vec<Value>,
    concessoes: &crate::concessoes::EstadoConcessoes,
) -> Vec<Value> {
    itens
        .into_iter()
        .filter_map(|mut item| {
            let Some(obj) = item.as_object_mut() else {
                return None;
            };
            let notebooks = obj
                .get("notebooks")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default();
            let filtrados = filtrar_cadernos_concedidos(notebooks, concessoes);
            if filtrados.is_empty() {
                obj.remove("notebooks");
            } else {
                obj.insert("notebooks".into(), json!(filtrados));
            }
            item_fila_tem_conteudo(obj).then_some(item)
        })
        .collect()
}

fn erro_contagem(nome: &str, recebido: &Value, esperado: &str) -> String {
    format!("{nome}: recebido {recebido}; esperado {esperado}.")
}

fn ler_no_dir_host(dir_host: &str, dir_renderer: &str, sessao: &str) -> VistaPending {
    let _ = dir_renderer;
    ler(dir_host, sessao)
}

#[tauri::command(async)]
pub fn casca_pending_ler(
    estado: tauri::State<'_, crate::EstadoConfig>,
    dir_casca: String,
    sessao: String,
) -> Result<VistaPending, String> {
    let dir_host = crate::casca_dir_do_estado(&estado, "casca_pending_ler")?;
    Ok(ler_no_dir_host(&dir_host, &dir_casca, &sessao))
}

fn casca_tray_gravar_com_concessao(
    dir_host: String,
    dir_renderer: String,
    sessao: String,
    images: Value,
    pdfs: Option<Value>,
    notebooks: Option<Value>,
    concessoes: &crate::concessoes::EstadoConcessoes,
) -> Result<ResultadoPending, String> {
    if images.as_array().map(|a| a.len()).unwrap_or(usize::MAX) > 16 {
        return Err(erro_contagem("casca_tray_gravar images", &images, "array(0..16)"));
    }
    let pdfs_brutos = pdfs.clone().unwrap_or_else(|| json!([]));
    if pdfs_brutos.as_array().map(|a| a.len()).unwrap_or(usize::MAX) > 16 {
        return Err(erro_contagem("casca_tray_gravar pdfs", &pdfs_brutos, "array(0..16)"));
    }
    let cadernos_brutos = notebooks.clone().unwrap_or_else(|| json!([]));
    if cadernos_brutos.as_array().map(|a| a.len()).unwrap_or(usize::MAX) > MAX_NOTEBOOKS {
        return Err(erro_contagem("casca_tray_gravar notebooks", &cadernos_brutos, "array(0..4)"));
    }
    let _ = dir_renderer;
    let atual = ler(&dir_host, &sessao);
    let ajuste = ajustar_bandeja(
        atual.items,
        normalizar_imagens(&images),
        normalizar_pdfs(&pdfs_brutos),
        filtrar_cadernos_concedidos(normalizar_cadernos(&cadernos_brutos), concessoes),
    );
    firmar(&dir_host, &sessao, ajuste, None)
}

#[tauri::command]
pub fn casca_tray_gravar(
    estado: tauri::State<'_, crate::EstadoConfig>,
    concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>,
    dir_casca: String,
    sessao: String,
    images: Value,
    pdfs: Option<Value>,
    notebooks: Option<Value>,
) -> Result<ResultadoPending, String> {
    let dir_host = crate::casca_dir_do_estado(&estado, "casca_tray_gravar")?;
    casca_tray_gravar_com_concessao(dir_host, dir_casca, sessao, images, pdfs, notebooks, &concessoes)
}

fn casca_fila_gravar_com_concessao(
    dir_host: String,
    dir_renderer: String,
    sessao: String,
    items: Value,
    held: Option<bool>,
    concessoes: &crate::concessoes::EstadoConcessoes,
) -> Result<ResultadoPending, String> {
    if items.as_array().map(|a| a.len()).unwrap_or(usize::MAX) > 200 {
        return Err(erro_contagem("casca_fila_gravar items", &items, "array(0..200)"));
    }
    let _ = dir_renderer;
    let atual = ler(&dir_host, &sessao);
    let ajuste = ajustar_fila(
        filtrar_itens_cadernos_concedidos(normalizar_itens(&items), concessoes),
        atual.attachments,
        atual.pdfs,
        filtrar_cadernos_concedidos(atual.notebooks, concessoes),
    );
    firmar(&dir_host, &sessao, ajuste, held)
}

#[tauri::command]
pub fn casca_fila_gravar(
    estado: tauri::State<'_, crate::EstadoConfig>,
    concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>,
    dir_casca: String,
    sessao: String,
    items: Value,
    held: Option<bool>,
) -> Result<ResultadoPending, String> {
    let dir_host = crate::casca_dir_do_estado(&estado, "casca_fila_gravar")?;
    casca_fila_gravar_com_concessao(dir_host, dir_casca, sessao, items, held, &concessoes)
}

#[cfg(test)]
mod testes_pending {
    use super::*;

    fn dir_teste(rotulo: &str) -> String {
        let dir = std::env::temp_dir().join(format!("summa-pending-{rotulo}-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&dir);
        let _ = std::fs::remove_file(dir.join("pending.json"));
        dir.to_string_lossy().into_owned()
    }

    fn gravar_bandeja_teste(
        dir: String,
        sessao: String,
        images: Value,
        pdfs: Option<Value>,
        notebooks: Option<Value>,
    ) -> Result<ResultadoPending, String> {
        let concessoes = crate::concessoes::EstadoConcessoes::novo();
        super::casca_tray_gravar_com_concessao(dir.clone(), dir, sessao, images, pdfs, notebooks, &concessoes)
    }

    fn gravar_fila_teste(
        dir: String,
        sessao: String,
        items: Value,
        held: Option<bool>,
    ) -> Result<ResultadoPending, String> {
        let concessoes = crate::concessoes::EstadoConcessoes::novo();
        super::casca_fila_gravar_com_concessao(dir.clone(), dir, sessao, items, held, &concessoes)
    }

    #[test]
    fn bandeja_sobrevive_a_releitura_como_reinicio() {
        let dir = dir_teste("bandeja");
        let imagem = json!([{"dataUrl": "data:image/png;base64,aGVsbG8=", "mimeType": "image/png", "name": "a.png"}]);
        let pdfs = json!([{"path": "/tmp/Apostila.pdf", "name": "Apostila.pdf", "pages": 12}]);
        let salvo = gravar_bandeja_teste(dir.clone(), "sessao-1".into(), imagem, Some(pdfs), None).unwrap();
        assert_eq!(salvo.attachments.len(), 1);
        assert_eq!(salvo.pdfs.len(), 1);
        let relido = ler(&dir, "sessao-1");
        assert_eq!(relido.attachments.len(), 1);
        assert_eq!(relido.pdfs[0]["pages"], json!(12));
        assert!(relido.live);
    }

    #[test]
    fn caderno_da_bandeja_guarda_a_pagina_de_origem() {
        let dir = dir_teste("caderno-origem");
        let arquivo = std::path::Path::new(&dir).join("limites.xopp");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(&arquivo, b"x").unwrap();
        let caderno = |pagina: u32, id: &str| json!({"caminho": arquivo, "pagina": pagina, "nome": "Limites", "paginaId": id});
        let cadernos = json!([caderno(1, "0123456789abcdef"), caderno(2, "0123456789ABCDEF"), caderno(3, "curto")]);
        let relido = normalizar_cadernos(&json!(normalizar_cadernos(&cadernos)));
        assert_eq!(relido.len(), 3);
        assert_eq!(relido[0]["paginaId"], json!("0123456789abcdef"));
        assert!(relido[1].get("paginaId").is_none() && relido[2].get("paginaId").is_none());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn duas_bandejas_grandes_nao_apagam_as_das_outras_conversas() {
        let dir = dir_teste("soma");
        let grande = |n: usize| json!([{"dataUrl": format!("data:image/png;base64,{}", "A".repeat(n)), "mimeType": "image/png", "name": "a.png"}]);
        let grande_mas_valida = 15 * 1024 * 1024;
        for sessao in ["s1", "s2", "s3"] {
            let salvo = gravar_bandeja_teste(dir.clone(), sessao.into(), grande(grande_mas_valida), None, None).unwrap();
            assert!(!salvo.tray_dropped);
        }
        for sessao in ["s1", "s2", "s3"] {
            assert_eq!(ler(&dir, sessao).attachments.len(), 1, "{sessao} sumiu");
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn loja_no_teto_tira_so_da_bandeja_que_entra() {
        let imagem = |n: usize| json!({"dataUrl": format!("data:image/png;base64,{}", "A".repeat(n)), "mimeType": "image/png", "name": "a.png"});
        let com = |n: usize| Entrada {items: vec![], attachments: vec![imagem(n)], pdfs: vec![], notebooks: vec![], held: false};
        let loja = HashMap::from([("outra".to_string(), com(600))]);
        let mut entra = com(600);
        assert!(!caber_na_loja(&loja, "nova", &mut entra, 4000));
        assert!(caber_na_loja(&loja, "nova", &mut entra, 1000));
        assert!(entra.attachments.is_empty());
        assert_eq!(loja["outra"].attachments.len(), 1);
    }

    #[test]
    fn dedupe_nao_pula_a_gravacao_quando_o_arquivo_mudou_por_baixo() {
        let dir = dir_teste("restauro");
        let imagem = json!([{"dataUrl": "data:image/png;base64,aGVsbG8=", "mimeType": "image/png", "name": "a.png"}]);
        gravar_bandeja_teste(dir.clone(), "s".into(), imagem.clone(), None, None).unwrap();
        std::fs::write(caminho_de(&dir), "{}").unwrap();
        gravar_bandeja_teste(dir.clone(), "s".into(), imagem, None, None).unwrap();
        assert_eq!(ler(&dir, "s").attachments.len(), 1);
    }

    #[test]
    fn falha_de_escrita_retorna_erro_e_a_firma_seguinte_refaz() {
        // Dir impossível: o pai é um arquivo, então o tmp não escreve.
        let base = dir_teste("falha-pai");
        let ocupado = std::path::Path::new(&base).join("ocupado");
        std::fs::write(&ocupado, b"x").unwrap();
        let dir_ruim = ocupado.to_string_lossy().into_owned();
        let imagem = json!([{"dataUrl": "data:image/png;base64,aGVsbG8=", "mimeType": "image/png", "name": "a.png"}]);
        let erro = gravar_bandeja_teste(dir_ruim.clone(), "s".into(), imagem.clone(), None, None);
        assert!(erro.is_err(), "escrita impossível tem de virar Err nomeado: {erro:?}");
        // O mesmo dir vira pasta real e a MESMA carga é firmada de novo:
        // a dedupe não pode suprimir a escrita — a falha anterior não foi
        // marcada como gravada.
        std::fs::remove_file(&ocupado).unwrap();
        std::fs::create_dir_all(&ocupado).unwrap();
        let salvo = gravar_bandeja_teste(dir_ruim.clone(), "s".into(), imagem, None, None).unwrap();
        assert_eq!(salvo.attachments.len(), 1);
        let relido = ler(&dir_ruim, "s");
        assert_eq!(relido.attachments.len(), 1, "a segunda firma tem de ter gravado de verdade");
    }

    #[test]
    fn fila_e_bandeja_compartilham_a_entrada() {
        let dir = dir_teste("fila");
        let itens = json!([{"id": "fila-0", "text": "pergunta", "refs": [], "images": []}]);
        let salvo = gravar_fila_teste(dir.clone(), "s".into(), itens, Some(true)).unwrap();
        assert_eq!(salvo.items.len(), 1);
        assert!(salvo.held);
        let bandeja = gravar_bandeja_teste(
            dir.clone(),
            "s".into(),
            json!([{"dataUrl": "data:image/png;base64,aGVsbG8=", "name": "x.png"}]),
            None,
            None,
        )
        .unwrap();
        assert_eq!(bandeja.items.len(), 1, "a fila guardada não some no save da bandeja");
        assert_eq!(bandeja.attachments.len(), 1);
        assert!(bandeja.held, "save de bandeja preserva a guarda da fila");
    }

    #[test]
    fn contagens_acima_do_teto_do_host_sao_recusadas() {
        let dir = dir_teste("teto");
        let muitas = Value::Array(vec![json!({}); 17]);
        let erro = gravar_bandeja_teste(dir.clone(), "s".into(), muitas, None, None).unwrap_err();
        assert!(erro.contains("array(0..16)"), "erro: {erro}");
        let itens = Value::Array(vec![json!({}); 201]);
        assert!(gravar_fila_teste(dir, "s".into(), itens, None).is_err());
    }

    #[test]
    fn arquivo_torto_vira_nada_guardado() {
        let dir = dir_teste("torto");
        std::fs::write(format!("{dir}/pending.json"), "{o que").unwrap();
        let vista = ler(&dir, "s");
        assert!(vista.items.is_empty() && vista.attachments.is_empty());
        std::fs::write(format!("{dir}/pending.json"), "[1,2]").unwrap();
        assert!(ler(&dir, "s").attachments.is_empty());
    }

    #[test]
    fn imagem_invalida_cai_fora_e_valida_fica_com_proveniencia() {
        let dir = dir_teste("imagem");
        let salvar = |imagens: Value| {
            gravar_bandeja_teste(dir.clone(), "s".into(), imagens, None, None).unwrap()
        };
        assert_eq!(salvar(json!([{"dataUrl": "sem-data-url"}])).attachments.len(), 0);
        let bom = salvar(json!([{"dataUrl": "data:image/png;base64,aGVsbG8=", "capturedAt": 7, "exercise": "ex 3"}]));
        assert_eq!(bom.attachments.len(), 1);
        assert_eq!(bom.attachments[0]["exercise"], json!("ex 3"));
    }

    #[test]
    fn esvaziar_a_bandeja_apaga_a_entrada() {
        let dir = dir_teste("esvazia");
        gravar_bandeja_teste(dir.clone(), "s".into(), json!([{"dataUrl": "data:image/png;base64,aGVsbG8="}]), None, None).unwrap();
        let vazio = gravar_bandeja_teste(dir.clone(), "s".into(), json!([]), None, None).unwrap();
        assert!(vazio.attachments.is_empty());
        assert!(ler(&dir, "s").attachments.is_empty());
    }

    #[test]
    fn dedupe_da_loja_eh_por_pasta_nao_global() {
        // Regressão do flaky da B.9: gravar a mesma carga vazia em outra
        // pasta NAO pode suprimir a escrita desta pasta.
        let dir1 = dir_teste("dedupe1");
        let dir2 = dir_teste("dedupe2");
        gravar_bandeja_teste(dir1.clone(), "s".into(), json!([{"dataUrl": "data:image/png;base64,aGVsbG8="}]), None, None).unwrap();
        gravar_bandeja_teste(dir2.clone(), "s".into(), json!([]), None, None).unwrap();
        gravar_bandeja_teste(dir1.clone(), "s".into(), json!([]), None, None).unwrap();
        assert!(
            ler(&dir1, "s").attachments.is_empty(),
            "a escrita da pasta 1 aconteceu apesar da carga igual na pasta 2"
        );
    }

    #[test]
    fn cadernos_do_pending_so_persistem_na_allowlist_do_host() {
        let dir = dir_teste("cadernos-allowlist");
        let permitido = std::path::Path::new(&dir).join("permitido.xopp");
        let ataque = std::path::Path::new(&dir).join("ataque.xopp");
        let disfarcado = std::path::Path::new(&dir).join("disfarcado.txt");
        std::fs::write(&permitido, b"xopp").unwrap();
        std::fs::write(&ataque, b"xopp").unwrap();
        std::fs::write(&disfarcado, b"txt").unwrap();
        let concessoes = crate::concessoes::EstadoConcessoes::novo();
        concessoes.conceder_xopp(&permitido).unwrap();
        let cartao = |caminho: &std::path::Path| json!({"caminho": caminho.to_string_lossy(), "pagina": 1});

        let salvo = super::casca_tray_gravar_com_concessao(
            dir.clone(),
            dir.clone(),
            "s".into(),
            json!([]),
            None,
            Some(json!([cartao(&permitido), cartao(&ataque), cartao(&disfarcado)])),
            &concessoes,
        )
        .unwrap();
        assert_eq!(salvo.notebooks.len(), 1, "só o caminho concedido pelo host persiste");
        assert_eq!(salvo.notebooks[0]["caminho"], json!(permitido.to_string_lossy()));

        let itens = json!([
            {"id": "com-caderno", "text": "", "refs": [], "images": [], "notebooks": [cartao(&permitido)]},
            {"id": "so-ataque", "text": "", "refs": [], "images": [], "notebooks": [cartao(&ataque)]},
        ]);
        let fila = super::casca_fila_gravar_com_concessao(dir.clone(), dir.clone(), "s".into(), itens, None, &concessoes).unwrap();
        assert_eq!(fila.items.len(), 1, "item que só tinha caderno não autorizado cai inteiro");
        assert_eq!(fila.items[0]["id"], json!("com-caderno"));
        assert_eq!(fila.items[0]["notebooks"].as_array().unwrap().len(), 1);
        let _ = std::fs::remove_dir_all(std::path::Path::new(&dir));
    }

    #[test]
    fn dir_renderer_fora_da_casca_eh_ignorado_na_leitura_e_nas_gravacoes() {
        let base = dir_teste("host-isolado");
        let host = format!("{base}/host");
        let fora = format!("{base}/fora");
        std::fs::create_dir_all(&host).unwrap();
        std::fs::create_dir_all(&fora).unwrap();
        let concessoes = crate::concessoes::EstadoConcessoes::novo();
        let imagem_fora = json!([{"dataUrl": "data:image/png;base64,ZXh0ZXJubw==", "name": "externo.png"}]);
        super::casca_tray_gravar_com_concessao(
            fora.clone(),
            fora.clone(),
            "s".into(),
            imagem_fora,
            None,
            None,
            &concessoes,
        )
        .unwrap();
        let externo_antes = std::fs::read_to_string(format!("{fora}/pending.json")).unwrap();

        let imagem_host = json!([{"dataUrl": "data:image/png;base64,aG9zdA==", "name": "host.png"}]);
        super::casca_tray_gravar_com_concessao(
            host.clone(),
            fora.clone(),
            "s".into(),
            imagem_host,
            None,
            None,
            &concessoes,
        )
        .unwrap();
        assert!(std::path::Path::new(&host).join("pending.json").is_file());
        assert_eq!(
            std::fs::read_to_string(format!("{fora}/pending.json")).unwrap(),
            externo_antes,
            "a gravação da bandeja não pode tocar o dirCasca do renderer"
        );
        let vista = ler_no_dir_host(&host, &fora, "s");
        assert_eq!(vista.attachments.len(), 1);
        assert_eq!(vista.attachments[0]["name"], json!("host.png"));

        let itens = json!([{"id": "fila-host", "text": "pergunta do host", "refs": [], "images": []}]);
        super::casca_fila_gravar_com_concessao(
            host.clone(),
            fora.clone(),
            "s".into(),
            itens,
            Some(true),
            &concessoes,
        )
        .unwrap();
        let externo_depois = std::fs::read_to_string(format!("{fora}/pending.json")).unwrap();
        assert_eq!(externo_depois, externo_antes, "a gravação da fila não pode tocar o dirCasca do renderer");
        assert!(!externo_depois.contains("fila-host"));
        assert_eq!(ler_no_dir_host(&host, &fora, "s").items.len(), 1);
        let _ = std::fs::remove_dir_all(std::path::Path::new(&base));
    }

    #[test]
    fn falha_no_rename_preserva_destino_e_limpa_temporario() {
        let dir = dir_teste("rename-falha");
        let destino = std::path::Path::new(&dir).join("pending.json");
        let _ = std::fs::remove_dir_all(&destino);
        std::fs::create_dir_all(&destino).unwrap();
        let imagem = json!([{"dataUrl": "data:image/png;base64,aGVsbG8="}]);
        let erro = gravar_bandeja_teste(dir.clone(), "s".into(), imagem, None, None).unwrap_err();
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
