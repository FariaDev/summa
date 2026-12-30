use super::*;
use std::fs;

fn gravar(raiz: &Path, rel: &str, texto: &str) {
    let alvo = raiz.join(rel);
    fs::create_dir_all(alvo.parent().unwrap()).unwrap();
    fs::write(alvo, texto).unwrap();
}

fn json(raiz: &Path, rel: &str) -> Value {
    serde_json::from_slice(&fs::read(raiz.join(rel)).expect(rel)).expect("json")
}

struct Cena {
    _tmp: tempfile::TempDir,
    mesa: PathBuf,
    destino: PathBuf,
    /// Conversa no runtime antigo e a mesma na pasta do porte.
    antiga: String,
    nova: String,
    nome_rodada: String,
}

/* A forma que a cópia da migração deixa: lojas cruas da 1.5.3, com a sessão
   ainda apontando para o runtime antigo. */
fn cena() -> Cena {
    let tmp = tempfile::tempdir().unwrap();
    let mesa = tmp.path().join("Mesa de Estudos");
    let destino = tmp.path().join("Summa Nativo");
    let antiga = mesa.join("runtime").join("conversations").join("opencode-1.json");
    let nova = destino.join("conversations").join("opencode-1.json");
    let (antiga, nova) = (antiga.to_string_lossy().into_owned(), nova.to_string_lossy().into_owned());
    fs::create_dir_all(mesa.join("runtime")).unwrap();
    gravar(&destino, "conversations/opencode-1.json", "{}");
    gravar(&destino, "config.json", r#"{"courses":[{"id":"calc","path":"/c"}]}"#);
    gravar(&destino, "estado.json", &serde_json::json!({"session": nova, "free": {"activeId": "f1"}}).to_string());
    gravar(&destino, "cards/a.json", &serde_json::json!({"schemaVersion": 1, "session": antiga,
        "cards": [{"id": "card-1", "session": antiga, "createdAt": 1}]}).to_string());
    gravar(&destino, "cards/b.json", "{quebrado");
    let nome_rodada = format!("exam-rounds/{}.json", sha256_hex(r#"["calc","opencode-1.json"]"#));
    gravar(&destino, &nome_rodada, r#"{"phase":"Tentando","exam":{"id":"e"}}"#);
    gravar(&destino, "exam-rounds/semdono.json", r#"{"phase":"Entregue"}"#);
    gravar(&destino, "pdf-drafts.json",
        &serde_json::json!({r#"["calc","conversations/opencode-1.json"]"#: {"id": "d", "title": "T", "markdown": "M"}}).to_string());
    gravar(&destino, "free/f1/workspace.json", r#"{"id":"f1","title":"Livre","materials":[]}"#);
    gravar(&destino, "free/f2/workspace.json", "{quebrado");
    Cena { _tmp: tmp, mesa, destino, antiga, nova, nome_rodada }
}

#[test]
fn hash_da_chave_da_rodada_bate_com_o_sha1_padrao() {
    assert_eq!(sha1_hex("abc"), "a9993e364706816aba3e25717850c26c9cd0d89d");
}

#[test]
fn as_quatro_lojas_chegam_onde_o_porte_le() {
    let c = cena();
    let original = fs::read(c.destino.join("cards/a.json")).unwrap();
    converter_uma_vez(&c.destino, &c.mesa);

    let chave = sha256_hex(&c.nova)[..40].to_string();
    let cartoes = json(&c.destino, "estudo/cards.json");
    assert_eq!(cartoes["sessions"][&chave]["session"], c.nova);
    assert_eq!(cartoes["sessions"][&chave]["cards"][0]["session"], c.nova);
    let rodada = sha1_hex(&serde_json::to_string(&["calc", &c.nova]).unwrap())[..16].to_string();
    assert_eq!(json(&c.destino, "estudo/exam-rounds.json")[&rodada]["phase"], "Tentando");
    let estado = json(&c.destino, "estado.json");
    let rascunho = serde_json::to_string(&["calc", &c.nova]).unwrap();
    assert_eq!(estado["pdfDrafts"][&rascunho]["title"], "T");
    assert_eq!(estado["free"]["workspaces"]["f1"]["title"], "Livre");
    assert_eq!(estado["free"]["activeId"], "f1");
    assert!(estado["free"]["workspaces"].get("f2").is_none());

    assert_eq!(fs::read(c.destino.join("cards/a.json")).unwrap(), original);
    assert!(c.destino.join(&c.nome_rodada).exists());
    assert!(c.antiga != c.nova);
    let log = fs::read_to_string(c.destino.join("desk.log")).unwrap();
    for pulado in ["cards/b.json", "exam-rounds/semdono.json", "free/f2/workspace.json"] {
        assert!(log.contains(pulado), "{pulado}: {log}");
    }
}

#[test]
fn o_que_o_porte_ja_tem_vence_e_o_apagado_nao_volta() {
    let c = cena();
    let chave_rascunho = serde_json::to_string(&["calc", &c.nova]).unwrap();
    gravar(&c.destino, "estado.json", &serde_json::json!({
        "session": c.nova,
        "pdfDrafts": {chave_rascunho.clone(): {"id": "novo"}},
        "free": {"workspaces": {"f1": {"id": "f1", "title": "do porte"}}},
    }).to_string());
    let chave = sha256_hex(&c.nova)[..40].to_string();
    gravar(&c.destino, "estudo/cards.json", &serde_json::json!({"sessions": {
        chave.clone(): {"session": c.nova, "cards": [{"id": "card-1", "createdAt": 1, "question": "do porte"}]}}}).to_string());
    converter_uma_vez(&c.destino, &c.mesa);
    let cartoes = json(&c.destino, "estudo/cards.json");
    assert_eq!(cartoes["sessions"][&chave]["cards"].as_array().unwrap().len(), 1);
    assert_eq!(cartoes["sessions"][&chave]["cards"][0]["question"], "do porte");
    let estado = json(&c.destino, "estado.json");
    assert_eq!(estado["pdfDrafts"][&chave_rascunho]["id"], "novo");
    assert_eq!(estado["free"]["workspaces"]["f1"]["title"], "do porte");

    gravar(&c.destino, "estudo/cards.json", r#"{"sessions":{}}"#);
    converter_uma_vez(&c.destino, &c.mesa);
    assert_eq!(json(&c.destino, "estudo/cards.json"), serde_json::json!({"sessions": {}}));
}

#[test]
fn loja_do_porte_ilegivel_nao_e_sobrescrita_e_pasta_ausente_nao_nasce() {
    let c = cena();
    gravar(&c.destino, "estudo/cards.json", "{x");
    gravar(&c.destino, "estado.json", "{y");
    converter_uma_vez(&c.destino, &c.mesa);
    assert_eq!(fs::read_to_string(c.destino.join("estudo/cards.json")).unwrap(), "{x");
    assert_eq!(fs::read_to_string(c.destino.join("estado.json")).unwrap(), "{y");
    /* Legível de novo, a conversão adiada acontece. */
    fs::remove_file(c.destino.join("estudo/cards.json")).unwrap();
    gravar(&c.destino, "estado.json", "{}");
    converter_uma_vez(&c.destino, &c.mesa);
    assert_eq!(json(&c.destino, "estado.json")["free"]["workspaces"]["f1"]["title"], "Livre");
    assert!(c.destino.join("estudo/cards.json").exists());
    let ausente = c.destino.with_file_name("nada");
    converter_uma_vez(&ausente, &c.mesa);
    assert!(!ausente.exists());
}
