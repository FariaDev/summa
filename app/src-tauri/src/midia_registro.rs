//! Escrita do registro de mídia do histórico (R8-followup), o `register`
//! do `desk/history-media-host.cjs` fiel: a cada abertura da conversa, o
//! markerize do shim entrega as entradas e este módulo valida a forma,
//! aplica os tetos `MAX_ENTRIES`/`MAX_TOTAL_BYTES` com despejo FIFO das
//! mais antigas e grava o `history-media.json` da pasta isolada
//! (substituição atômica). A leitura mora em `midia.rs`
//! (`ler_midia_historico`, R8) e não muda: os tetos por tipo e de
//! resposta seguem recusando na leitura, como no host fiel.

use crate::midia::{id_historico_valido, MAX_RESPONSE_CHARS};
use std::path::Path;

/// Tetos do registro do host fiel (`register`): entradas e bytes totais,
/// com despejo FIFO das mais antigas.
const MAX_ENTRIES: usize = 20000;
const MAX_TOTAL_BYTES: u64 = 128 * 1024 * 1024;

/// Uma entrada do pedido de gravação já validada e enxuta aos campos do
/// registro em disco (a forma do `HistoryMediaEntry` fiel sem `session`).
struct EntradaRegistro {
    id: String,
    valor: serde_json::Value,
    bytes: u64,
}

fn entrada_para_registro(item: &serde_json::Value, posicao: usize) -> Result<EntradaRegistro, String> {
    let erro = |esperado: &str| {
        format!("casca_midia_historico_gravar: recebido entrada[{posicao}] {item}; esperado {esperado}.")
    };
    let Some(obj) = item.as_object() else {
        return Err(erro("objeto {id, kind, mime, bytes, dataUrl|text}"));
    };
    let id = obj.get("id").and_then(|v| v.as_str()).unwrap_or("");
    if !id_historico_valido(id) {
        return Err(format!(
            "casca_midia_historico_gravar: recebido id {id:?} na entrada[{posicao}]; esperado id no formato \"hm-<32 hex>\"."
        ));
    }
    let kind = obj.get("kind").and_then(|v| v.as_str()).unwrap_or("");
    if kind != "image" && kind != "tool-output" {
        return Err(format!(
            "casca_midia_historico_gravar: recebido tipo de mídia {kind:?} para o id {id:?}; esperado \"image\" ou \"tool-output\"."
        ));
    }
    let mime = obj.get("mime").and_then(|v| v.as_str()).unwrap_or("");
    if mime.is_empty() || mime.chars().count() > 200 {
        return Err(format!(
            "casca_midia_historico_gravar: recebido mime {mime:?} para o id {id:?}; esperado string(1..200)."
        ));
    }
    let Some(bytes) = obj.get("bytes").and_then(|v| v.as_u64()) else {
        return Err(erro("bytes inteiro ≥ 0"));
    };
    let campo_valor = if kind == "image" { "dataUrl" } else { "text" };
    let valor_texto = obj.get(campo_valor).and_then(|v| v.as_str()).unwrap_or("");
    if valor_texto.is_empty() {
        return Err(format!(
            "casca_midia_historico_gravar: recebido {campo_valor} vazio para o id {id:?}; esperado string(1..{MAX_RESPONSE_CHARS})."
        ));
    }
    let mut enxuta = serde_json::Map::new();
    enxuta.insert("kind".to_string(), serde_json::Value::String(kind.to_string()));
    enxuta.insert("mime".to_string(), serde_json::Value::String(mime.to_string()));
    enxuta.insert("bytes".to_string(), serde_json::Value::Number(bytes.into()));
    for campo in ["width", "height"] {
        if let Some(n) = obj.get(campo).and_then(|v| v.as_u64()).filter(|n| *n > 0) {
            enxuta.insert(campo.to_string(), serde_json::Value::Number(n.into()));
        }
    }
    enxuta.insert(campo_valor.to_string(), serde_json::Value::String(valor_texto.to_string()));
    /* O teto total conta o que vai ao disco, não só o que a janela declarou. */
    let bytes = bytes.max(valor_texto.len() as u64);
    Ok(EntradaRegistro { id: id.to_string(), valor: serde_json::Value::Object(enxuta), bytes })
}

/// O registro a gravar: valida cada entrada, aplica os tetos do host
/// fiel com despejo FIFO das mais antigas e monta o mapa id → entrada
/// na ordem de registro. Os tetos são parâmetros para o teste exercitar
/// o despejo sem montar 20 mil entradas.
fn monte_registro(
    itens: &[serde_json::Value],
    max_entradas: usize,
    max_total: u64,
) -> Result<serde_json::Map<String, serde_json::Value>, String> {
    let mut entradas: Vec<EntradaRegistro> = Vec::with_capacity(itens.len());
    for (posicao, item) in itens.iter().enumerate() {
        entradas.push(entrada_para_registro(item, posicao)?);
    }
    let mut total: u64 = entradas.iter().fold(0u64, |acc, e| acc.saturating_add(e.bytes));
    let mut inicio = 0;
    while inicio < entradas.len() && (entradas.len() - inicio > max_entradas || total > max_total) {
        total = total.saturating_sub(entradas[inicio].bytes);
        inicio += 1;
    }
    let mut registro = serde_json::Map::new();
    for entrada in &entradas[inicio..] {
        registro.insert(entrada.id.clone(), entrada.valor.clone());
    }
    Ok(registro)
}

/// Grava o registro do histórico da conversa aberta, substituindo o
/// arquivo anterior (o papel do registro em memória do host fiel, que
/// se limpa ao trocar de sessão). Devolve quantas entradas ficaram.
pub fn gravar_midia_historico(dir: &Path, entradas_json: &str) -> Result<usize, String> {
    let itens: Vec<serde_json::Value> = serde_json::from_str(entradas_json).map_err(|e| {
        format!("casca_midia_historico_gravar: recebido JSON inválido ({e}) em {} caracteres; esperado array de entradas.", entradas_json.chars().count())
    })?;
    let registro = monte_registro(&itens, MAX_ENTRIES, MAX_TOTAL_BYTES)?;
    let quantidade = registro.len();
    let texto = serde_json::to_string(&serde_json::Value::Object(registro)).map_err(|e| {
        format!("casca_midia_historico_gravar: serializar o registro falhou: {e}")
    })?;
    std::fs::create_dir_all(dir).map_err(|e| {
        format!("casca_midia_historico_gravar: criar {} falhou: {e}", dir.display())
    })?;
    crate::config::gravar_atomico(&dir.join("history-media.json"), texto.as_bytes())?;
    Ok(quantidade)
}

/// O `register` do host fiel, na abertura da conversa: persiste o registro
/// das mídias markerizadas (`entradas_json` = array de entradas do shim).
#[tauri::command]
pub fn casca_midia_historico_gravar(estado: tauri::State<'_, crate::EstadoConfig>, entradas_json: String) -> Result<usize, String> {
    let dir = crate::casca_dir_do_estado(&estado, "casca_midia_historico_gravar")?;
    gravar_midia_historico(Path::new(&dir), &entradas_json)
}

#[cfg(test)]
mod testes_midia_registro {
    use super::{gravar_midia_historico, monte_registro};
    use crate::midia::ler_midia_historico;
    use std::path::PathBuf;

    /// Raiz isolada nomeada por teste (o mesmo desenho de `midia.rs`).
    fn raiz_isolada(nome: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("summa-r8-popular-{}-{nome}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("criar raiz isolada");
        dir
    }

    #[test]
    fn gravar_popula_o_registro_e_a_leitura_resolve_os_mesmos_bytes() {
        let dir = raiz_isolada("gravar");
        let entradas = r#"[
          {"id": "hm-0123456789abcdef0123456789abcdef", "kind": "image", "mime": "image/png",
           "bytes": 8, "width": 1, "height": 1,
           "dataUrl": "data:image/png;base64,iVBORw0KGgo=", "campoExtra": "some"},
          {"id": "hm-fedcba9876543210fedcba9876543210", "kind": "tool-output", "mime": "text/plain",
           "bytes": 11, "text": "saida longa"}
        ]"#;
        let quantidade = gravar_midia_historico(&dir, entradas).expect("gravar registro");
        assert_eq!(quantidade, 2);
        let texto = std::fs::read_to_string(dir.join("history-media.json")).expect("registro em disco");
        assert!(!texto.contains("campoExtra"), "campo fora da forma fiel não persiste: {texto}");
        let imagem = ler_midia_historico(&dir, "hm-0123456789abcdef0123456789abcdef").expect("imagem gravada");
        assert_eq!(imagem.data_url.as_deref(), Some("data:image/png;base64,iVBORw0KGgo="));
        assert_eq!(imagem.bytes, 8);
        let saida = ler_midia_historico(&dir, "hm-fedcba9876543210fedcba9876543210").expect("saída gravada");
        assert_eq!(saida.text.as_deref(), Some("saida longa"));
        // Reabrir outra conversa substitui o registro (o reset fiel).
        assert_eq!(gravar_midia_historico(&dir, "[]").expect("limpar"), 0);
        assert!(ler_midia_historico(&dir, "hm-0123456789abcdef0123456789abcdef").is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn gravar_recusa_entrada_malformada_com_recebido_e_esperado() {
        let dir = raiz_isolada("gravar-recusa");
        let id_ruim = gravar_midia_historico(
            &dir,
            r#"[{"id": "hm-XYZ", "kind": "image", "mime": "image/png", "bytes": 1, "dataUrl": "data:image/png;base64,AA=="}]"#,
        )
        .unwrap_err();
        assert!(id_ruim.contains("hm-XYZ") && id_ruim.contains("hm-<32 hex>"), "erro: {id_ruim}");
        let sem_valor = gravar_midia_historico(
            &dir,
            r#"[{"id": "hm-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "kind": "image", "mime": "image/png", "bytes": 1}]"#,
        )
        .unwrap_err();
        assert!(sem_valor.contains("dataUrl vazio"), "erro: {sem_valor}");
        let nao_array = gravar_midia_historico(&dir, "{}").unwrap_err();
        assert!(nao_array.contains("JSON inválido"), "erro: {nao_array}");
        assert!(!dir.join("history-media.json").exists(), "recusa não grava nada");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn monte_registro_despeja_pelas_antigas_nos_tetos_de_entradas_e_bytes() {
        let item = |hex: &str, bytes: u64| {
            serde_json::json!({
                "id": format!("hm-{hex}"), "kind": "image", "mime": "image/png",
                "bytes": bytes, "dataUrl": "data:image/png;base64,AAAA"
            })
        };
        let itens = vec![
            item("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", 100),
            item("bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", 100),
            item("cccccccccccccccccccccccccccccccc", 100),
        ];
        // Teto de entradas: ficam as duas mais novas.
        let por_contagem = monte_registro(&itens, 2, u64::MAX).expect("montar");
        assert!(!por_contagem.contains_key("hm-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"));
        assert!(por_contagem.contains_key("hm-cccccccccccccccccccccccccccccccc"));
        // Teto de bytes: 300 > 250 despeja a mais antiga (200 ≤ 250).
        let por_bytes = monte_registro(&itens, 20000, 250).expect("montar");
        assert_eq!(por_bytes.len(), 2);
        assert!(!por_bytes.contains_key("hm-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"));
        // Declarar menos do que manda não fura o teto.
        let mentiu = vec![item("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", 0), item("bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", 0)];
        assert_eq!(monte_registro(&mentiu, 20000, 30).expect("montar").len(), 1);
    }
}
