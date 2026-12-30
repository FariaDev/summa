use super::*;
use crate::pacote::EstadoPacote;
use serde_json::{json, Value};
use std::fs;
use std::path::Path;

fn arquivo(base: &Path, rel: &str, conteudo: &[u8]) -> PathBuf {
    let caminho = base.join(rel);
    if let Some(pai) = caminho.parent() {
        fs::create_dir_all(pai).unwrap();
    }
    fs::write(&caminho, conteudo).unwrap();
    caminho
}

fn texto(valor: Option<String>) -> Option<String> {
    valor
}

const ID_CLAUDE: &str = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ID_OPENCODE: &str = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

fn descritor_claude(id: &str) -> String {
    format!(
        "{{\"schemaVersion\":1,\"engine\":\"claude\",\"id\":\"{id}\",\"nativeSessionId\":\"cccccccc-cccc-4ccc-8ccc-cccccccccccc\",\"nativeEstablished\":false,\"courseId\":\"curso-x\",\"started\":1,\"preview\":\"p\",\"messages\":[]}}"
    )
}

#[test]
fn ler_local_mapeia_layout_do_porte_e_distingue_recusas() {
    let pasta = tempfile::tempdir().unwrap();
    let raiz = pasta.path();
    assert_eq!(
        ler_local(raiz, "review.json").unwrap(),
        LeituraLocal { tipo: "ausente", texto: None }
    );
    let caminho = arquivo(raiz, "estudo/review.json", b"{\"curso\":[]}\n");
    assert_eq!(
        ler_local(raiz, "review.json").unwrap(),
        LeituraLocal { tipo: "texto", texto: texto(Some("{\"curso\":[]}\n".to_string())) }
    );
    assert_eq!(ler_local(raiz, "pdf-notes.json").unwrap().tipo, "ausente");
    fs::create_dir_all(raiz.join("bookmarks.json")).unwrap();
    assert_eq!(ler_local(raiz, "bookmarks.json").unwrap().tipo, "nao_arquivo");
    assert!(ler_local(raiz, "../config.json").is_err());
    assert!(ler_local(raiz, "outro.json").is_err());

    #[cfg(unix)]
    {
        let link = raiz.join("estudo").join("pdf-notes.json");
        std::os::unix::fs::symlink(&caminho, &link).unwrap();
        assert_eq!(ler_local(raiz, "pdf-notes.json").unwrap().tipo, "link");
    }
}

#[test]
fn gravar_loja_preserva_backup_uma_vez_grava_atomico_e_desfazer_restaura_bytes() {
    let pasta = tempfile::tempdir().unwrap();
    let raiz = pasta.path();
    let original = b"{\"antiga\": true, \"espacos\":  1}\n";
    let caminho = arquivo(raiz, "estudo/review.json", original);
    assert!(gravar_loja(raiz, &mut EstadoAdocao::default(), "review.json", "{quebrado").is_err());

    let mut estado = EstadoAdocao::default();
    iniciar(&mut estado);
    gravar_loja(raiz, &mut estado, "review.json", "{\"nova\":[]}\n").unwrap();
    assert_eq!(fs::read(&caminho).unwrap(), b"{\"nova\":[]}\n");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(fs::metadata(&caminho).unwrap().permissions().mode() & 0o777, 0o600);
    }
    gravar_loja(raiz, &mut estado, "review.json", "{\"outra\":[],\"nova\":[]}\n").unwrap();
    assert_eq!(estado.backups.len(), 1, "o backup é guardado uma vez por loja");
    assert_eq!(estado.backups[0].1.as_deref(), Some(&original[..]));

    gravar_loja(raiz, &mut estado, "bookmarks.json", "{\"curso\":[]}\n").unwrap();
    assert!(raiz.join("bookmarks.json").is_file());
    assert_eq!(estado.backups.len(), 2);
    assert_eq!(estado.backups[1].1, None);
    assert!(gravar_loja(raiz, &mut estado, "resume.json", "não é json").is_err());
    assert!(gravar_loja(raiz, &mut estado, "../config.json", "{}").is_err());

    desfazer(raiz, &mut estado);
    assert_eq!(fs::read(&caminho).unwrap(), original, "bytes de antes voltam inteiros");
    assert!(!raiz.join("bookmarks.json").exists(), "loja que não existia é removida");
    assert!(!estado.ativa && estado.backups.is_empty() && estado.criadas.is_empty());
}

#[test]
fn criar_conversa_deriva_o_nome_do_descritor_e_desfazer_apaga_so_as_criadas() {
    let pasta = tempfile::tempdir().unwrap();
    let raiz = pasta.path();
    let existente = arquivo(
        raiz,
        &format!("conversations/opencode-{ID_OPENCODE}.json"),
        format!("{{\"schemaVersion\":1,\"engine\":\"opencode\",\"id\":\"{ID_OPENCODE}\"}}").as_bytes(),
    );
    let mut estado = EstadoAdocao::default();
    iniciar(&mut estado);
    let texto = descritor_claude(ID_CLAUDE);
    let criada = criar_conversa(raiz, &mut estado, &texto).unwrap();
    let esperado = raiz.join("conversations").join(format!("claude-{ID_CLAUDE}.json"));
    assert_eq!(Path::new(&criada.caminho), esperado);
    assert_eq!(fs::read_to_string(&esperado).unwrap(), texto);
    assert!(criar_conversa(raiz, &mut estado, &texto).is_err(), "mesmo id já existe");
    assert!(criar_conversa(raiz, &mut estado, "{\"engine\":\"pi\",\"id\":\"x\"}").is_err());
    assert!(criar_conversa(raiz, &mut estado, "{\"engine\":\"claude\",\"id\":\"CURTO\"}").is_err());
    assert!(criar_conversa(raiz, &mut estado, "{quebrado").is_err());
    assert_eq!(estado.criadas, vec![format!("claude-{ID_CLAUDE}.json")]);

    desfazer(raiz, &mut estado);
    assert!(!esperado.exists(), "conversa criada é apagada");
    assert!(existente.exists(), "conversa que já existia fica intacta");

    iniciar(&mut estado);
    let outra_id = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    let outra = criar_conversa(raiz, &mut estado, &descritor_claude(outra_id)).unwrap();
    confirmar(&mut estado);
    assert!(Path::new(&outra.caminho).exists(), "confirmar não apaga o que foi adotado");
    assert!(estado.backups.is_empty() && estado.criadas.is_empty());
}

fn pacote_completo() -> Vec<u8> {
    let aula = b"# Aula\n\nTexto sintetico.\n";
    let mut entradas: Vec<(String, Vec<u8>)> = vec![(
        "payload/materials/aula.md".to_string(),
        aula.to_vec(),
    )];
    let mut files = vec![json!({
        "kind": "materials",
        "rel": "aula.md",
        "archivePath": "payload/materials/aula.md",
        "bytes": aula.len(),
        "sha256": crate::zipmin::sha256_hex(aula),
    })];
    let lojas = [
        ("review.json", json!([{"question": "q", "attempt": "a", "difficulty": "media"}])),
        ("bookmarks.json", json!([{"name": "Aula", "path": "", "page": 1}])),
        ("resume.json", json!({"stopped": "parei", "next": "seguir", "exercise": "", "xopp": "", "pages": []})),
        ("pdf-notes.json", json!([{
            "id": "n1", "kind": "nota", "quote": "trecho", "note": "obs",
            "ref": {"name": "aula.md", "rel": "aula.md", "path": "", "page": 1},
            "createdAt": 1, "updatedAt": 1
        }])),
    ];
    for (rel, valor) in &lojas {
        let dados = serde_json::to_string(valor).unwrap().into_bytes();
        let archive = format!("payload/store/{rel}");
        files.push(json!({
            "kind": "store",
            "rel": rel,
            "archivePath": archive,
            "bytes": dados.len(),
            "sha256": crate::zipmin::sha256_hex(&dados),
        }));
        entradas.push((archive, dados));
    }
    let conversas = [
        (
            "claude",
            "claude-11111111-1111-4111-8111-111111111111.json",
            json!({
                "schemaVersion": 1, "engine": "claude",
                "id": "11111111-1111-4111-8111-111111111111",
                "preview": "Conversa Claude", "started": 1,
                "messages": [{"role": "user", "content": [{"type": "text", "text": "oi claude"}]}]
            }),
        ),
        (
            "opencode",
            "opencode-22222222-2222-4222-8222-222222222222.json",
            json!({
                "schemaVersion": 1, "engine": "opencode",
                "id": "22222222-2222-4222-8222-222222222222",
                "preview": "Conversa OpenCode", "started": 2,
                "messages": [{"role": "user", "content": [{"type": "text", "text": "oi opencode"}]}]
            }),
        ),
    ];
    for (engine, nome, valor) in &conversas {
        let dados = serde_json::to_string(valor).unwrap().into_bytes();
        let rel = format!("{engine}/{nome}");
        let archive = format!("payload/conversations/{rel}");
        files.push(json!({
            "kind": "conversations",
            "engine": engine,
            "rel": rel,
            "archivePath": archive,
            "originalName": nome,
            "bytes": dados.len(),
            "sha256": crate::zipmin::sha256_hex(&dados),
        }));
        entradas.push((archive, dados));
    }
    let total_bytes: usize = entradas.iter().map(|(_, dados)| dados.len()).sum();
    let total_files = files.len();
    let manifesto = json!({
        "kind": "mesa-study-package",
        "format": crate::pacote::PACKAGE_FORMAT,
        "created": "2026-12-21T00:00:00.000Z",
        "appVersion": "0.1.0",
        "host": {"platform": "linux", "node": ""},
        "course": {"name": "Origem", "sourceId": "origem-1"},
        "source": {"materialsDir": "/origem/materiais", "learningDir": ""},
        "features": {
            "materials": true, "learning": false, "review": true, "bookmarks": true,
            "resume": true, "annotations": true, "conversations": true
        },
        "counts": {"files": total_files, "bytes": total_bytes, "conversations": 2},
        "conversations": [],
        "files": files,
    });
    entradas.push((
        crate::pacote::MANIFEST_NAME.to_string(),
        format!("{}\n", serde_json::to_string_pretty(&manifesto).unwrap()).into_bytes(),
    ));
    crate::zipmin::gravar_zip(&entradas, true).unwrap()
}

fn importar_pacote_teste(base: &Path) -> (EstadoPacote, String, PathBuf, Value) {
    let host = base.join("host");
    let picked = base.join("picked");
    let pacotes = base.join("pacotes");
    for dir in [&host, &picked, &pacotes] {
        fs::create_dir_all(dir).unwrap();
    }
    let arquivo = pacotes.join("teste.mesa-materia");
    fs::write(&arquivo, pacote_completo()).unwrap();
    let arquivo = crate::caminho::canonico(&arquivo).unwrap();
    let concessoes = crate::concessoes::EstadoConcessoes::novo();
    assert!(concessoes.conceder_pasta_fluxo("backup", &picked).is_some());
    assert!(concessoes.conceder_pacote(&arquivo).is_some());
    let estado = EstadoPacote::novo();
    let saida = crate::pacote::importar_pacote_em(
        &host,
        &concessoes,
        &estado,
        arquivo.to_str().unwrap(),
        picked.to_str().unwrap(),
        "Importada",
    )
    .unwrap();
    let import_id = saida["importId"].as_str().unwrap().to_string();
    let destino = PathBuf::from(saida["destination"].as_str().unwrap());
    (estado, import_id, destino, saida)
}

fn base_canonica() -> (tempfile::TempDir, PathBuf) {
    let temp = tempfile::tempdir().unwrap();
    let base = crate::caminho::canonico(temp.path()).unwrap();
    (temp, base)
}

fn retrato(dir: &Path) -> Vec<(String, bool, u64)> {
    fn andar(base: &Path, atual: &Path, saida: &mut Vec<(String, bool, u64)>) {
        let Ok(entradas) = fs::read_dir(atual) else { return };
        let mut itens: Vec<_> = entradas.flatten().collect();
        itens.sort_by_key(|entrada| entrada.file_name());
        for entrada in itens {
            let caminho = entrada.path();
            let relativo = caminho
                .strip_prefix(base)
                .unwrap_or(&caminho)
                .to_string_lossy()
                .into_owned();
            let meta = fs::symlink_metadata(&caminho).unwrap();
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

fn caminho_conversa(saida: &Value, engine: &str) -> String {
    saida["record"]["conversations"]
        .as_array()
        .unwrap()
        .iter()
        .find(|item| item["engine"].as_str() == Some(engine))
        .and_then(|item| item["file"].as_str())
        .unwrap_or_else(|| panic!("conversa {engine} ausente no record"))
        .to_string()
}

#[test]
fn ler_loja_pacote_e_conversa_respeitam_a_particao_do_import() {
    let (_temp, base) = base_canonica();
    let (estado, import_id, destino, saida) = importar_pacote_teste(&base);
    let lida = ler_loja_pacote(&estado, &import_id, "review.json").unwrap();
    assert!(lida.existe);
    let review: Value = serde_json::from_str(lida.texto.as_deref().unwrap()).unwrap();
    assert_eq!(review[0]["question"], json!("q"));
    fs::remove_file(destino.join("mesa").join("bookmarks.json")).unwrap();
    assert_eq!(
        ler_loja_pacote(&estado, &import_id, "bookmarks.json").unwrap(),
        LeituraPacote { existe: false, texto: None }
    );
    assert!(ler_loja_pacote(&estado, &import_id, "../review.json").is_err());
    assert!(ler_loja_pacote(&estado, &import_id, "outro.json").is_err());
    assert!(ler_loja_pacote(&estado, "relativo", "review.json").is_err());

    let arquivo_claude = caminho_conversa(&saida, "claude");
    let lida_conversa = ler_conversa_pacote(&estado, &import_id, &arquivo_claude).unwrap();
    let registro: Value = serde_json::from_str(&lida_conversa).unwrap();
    assert_eq!(registro["messages"][0]["role"], json!("user"));
    assert_eq!(
        conversa_dentro(&estado, &import_id, "conversas/./claude/../claude/a.json").unwrap(),
        false,
        "arquivo ausente não conta como dentro de conversas/"
    );
    let normalizado = format!("conversas/./claude/../claude/{}", arquivo_claude.rsplit('/').next().unwrap());
    assert_eq!(conversa_dentro(&estado, &import_id, &normalizado).unwrap(), true);
    assert_eq!(conversa_dentro(&estado, &import_id, "../fora.json").unwrap(), false);
    assert_eq!(conversa_dentro(&estado, &import_id, "conversas").unwrap(), false);
    let fora_abs = base.join("fora").join("conversas").join("x.json");
    assert_eq!(
        conversa_dentro(&estado, &import_id, fora_abs.to_str().unwrap()).unwrap(),
        false
    );
    assert!(ler_conversa_pacote(&estado, &import_id, "../fora.json").is_err());
}

#[test]
fn ler_quatro_lojas_e_conversas_claude_opencode_apos_import_real() {
    let (_temp, base) = base_canonica();
    let (estado, import_id, destino, saida) = importar_pacote_teste(&base);
    let lidas: Vec<LeituraPacote> = LOJAS
        .iter()
        .map(|nome| ler_loja_pacote(&estado, &import_id, nome).unwrap())
        .collect();
    for (nome, lida) in LOJAS.iter().zip(&lidas) {
        assert!(lida.existe, "{nome} devia existir no pacote importado");
        assert!(lida.texto.is_some());
    }
    let review: Value = serde_json::from_str(lidas[0].texto.as_deref().unwrap()).unwrap();
    assert_eq!(review[0]["question"], json!("q"));
    let bookmarks: Value = serde_json::from_str(lidas[1].texto.as_deref().unwrap()).unwrap();
    assert_eq!(bookmarks[0]["name"], json!("Aula"));
    let resume: Value = serde_json::from_str(lidas[2].texto.as_deref().unwrap()).unwrap();
    assert_eq!(resume["stopped"], json!("parei"));
    let notes: Value = serde_json::from_str(lidas[3].texto.as_deref().unwrap()).unwrap();
    assert_eq!(notes[0]["quote"], json!("trecho"));

    for engine in ["claude", "opencode"] {
        let arquivo = caminho_conversa(&saida, engine);
        assert_eq!(conversa_dentro(&estado, &import_id, &arquivo).unwrap(), true);
        let texto = ler_conversa_pacote(&estado, &import_id, &arquivo).unwrap();
        let bytes_do_arquivo = fs::read_to_string(destino.join(&arquivo)).unwrap();
        assert_eq!(texto, bytes_do_arquivo, "{engine}: bytes da conversa iguais aos do arquivo");
        let registro: Value = serde_json::from_str(&texto).unwrap();
        assert_eq!(registro["engine"], json!(engine));
        assert_eq!(registro["preview"], json!(if engine == "claude" { "Conversa Claude" } else { "Conversa OpenCode" }));
        assert_eq!(registro["messages"][0]["role"], json!("user"));
    }
    fs::remove_file(destino.join("mesa").join("bookmarks.json")).unwrap();
    assert_eq!(
        ler_loja_pacote(&estado, &import_id, "bookmarks.json").unwrap(),
        LeituraPacote { existe: false, texto: None }
    );
}

#[test]
fn import_id_invalido_ou_desconhecido_falha_sem_tocar_disco() {
    let (_temp, base) = base_canonica();
    let (estado, import_id, destino, saida) = importar_pacote_teste(&base);
    let arquivo = caminho_conversa(&saida, "claude");
    let antes = retrato(&destino);
    let invalidos = [
        String::new(),
        "abc".to_string(),
        "A".repeat(32),
        "g".repeat(32),
        format!("../{}", &import_id[3..]),
    ];
    for id in &invalidos {
        let erro = ler_loja_pacote(&estado, id, "review.json").unwrap_err();
        assert!(erro.contains("importId inválido"), "{erro}");
        let erro = conversa_dentro(&estado, id, &arquivo).unwrap_err();
        assert!(erro.contains("importId inválido"), "{erro}");
        let erro = ler_conversa_pacote(&estado, id, &arquivo).unwrap_err();
        assert!(erro.contains("importId inválido"), "{erro}");
    }
    let desconhecido = "0".repeat(32);
    if desconhecido != import_id {
        let erro = ler_loja_pacote(&estado, &desconhecido, "review.json").unwrap_err();
        assert!(erro.contains("importId desconhecido"), "{erro}");
        let erro = conversa_dentro(&estado, &desconhecido, &arquivo).unwrap_err();
        assert!(erro.contains("importId desconhecido"), "{erro}");
        let erro = ler_conversa_pacote(&estado, &desconhecido, &arquivo).unwrap_err();
        assert!(erro.contains("importId desconhecido"), "{erro}");
    }
    assert_eq!(retrato(&destino), antes, "importId inválido/desconhecido não toca no destino");
}

#[test]
fn ler_loja_pacote_recusa_symlink_teto_diretorio_e_nome_fora_das_lojas() {
    let (_temp, base) = base_canonica();
    let (estado, import_id, destino, _saida) = importar_pacote_teste(&base);
    let mesa = destino.join("mesa");

    let erro = ler_loja_pacote(&estado, &import_id, "../review.json").unwrap_err();
    assert!(erro.contains("nome") && erro.contains("review.json"), "{erro}");
    let erro = ler_loja_pacote(&estado, &import_id, "outro.json").unwrap_err();
    assert!(erro.contains("nome"), "{erro}");

    fs::remove_file(mesa.join("bookmarks.json")).unwrap();
    fs::create_dir(mesa.join("bookmarks.json")).unwrap();
    let erro = ler_loja_pacote(&estado, &import_id, "bookmarks.json").unwrap_err();
    assert!(erro.contains("arquivo regular"), "{erro}");

    let grande = mesa.join("resume.json");
    let arquivo_grande = fs::File::create(&grande).unwrap();
    arquivo_grande.set_len(MAX_LOJA_BYTES as u64 + 1).unwrap();
    drop(arquivo_grande);
    let erro = ler_loja_pacote(&estado, &import_id, "resume.json").unwrap_err();
    assert!(erro.contains("teto") && erro.contains("sem ler"), "{erro}");

    #[cfg(unix)]
    {
        use std::os::unix::fs::symlink;
        let alvo = arquivo(&base, "fora/segredo.json", b"{\"segredo\":true}");
        let review = mesa.join("review.json");
        fs::remove_file(&review).unwrap();
        symlink(&alvo, &review).unwrap();
        let erro = ler_loja_pacote(&estado, &import_id, "review.json").unwrap_err();
        assert!(erro.contains("link simbólico"), "{erro}");
        assert!(!erro.contains("segredo"), "não vazou conteúdo do alvo: {erro}");
        assert_eq!(fs::read(&alvo).unwrap(), b"{\"segredo\":true}");

        let fora_mesa = base.join("fora-mesa");
        fs::create_dir_all(&fora_mesa).unwrap();
        arquivo(&fora_mesa, "review.json", b"[{\"fora\":true}]");
        fs::remove_dir_all(&mesa).unwrap();
        symlink(&fora_mesa, &mesa).unwrap();
        let erro = ler_loja_pacote(&estado, &import_id, "review.json").unwrap_err();
        assert!(erro.contains("mesa/") && erro.contains("link simbólico"), "{erro}");
    }
}

#[test]
fn conversa_dentro_e_leitura_recusam_traversal_absoluto_symlink_teto_e_diretorio() {
    let (_temp, base) = base_canonica();
    let (estado, import_id, destino, saida) = importar_pacote_teste(&base);
    let arquivo_claude = caminho_conversa(&saida, "claude");
    assert_eq!(conversa_dentro(&estado, &import_id, &arquivo_claude).unwrap(), true);
    let fora = base.join("fora");
    fs::create_dir_all(fora.join("conversas")).unwrap();
    fs::write(fora.join("conversas").join("x.json"), b"{}").unwrap();
    let absoluto_fora = fora.join("conversas").join("x.json").to_string_lossy().into_owned();
    let absoluto_dentro = destino.join(&arquivo_claude).to_string_lossy().into_owned();
    let casos = [
        "../fora.json".to_string(),
        "conversas/../fora.json".to_string(),
        "conversas".to_string(),
        "conversas/claude".to_string(),
        "conversas/claude/nao-existe.json".to_string(),
        absoluto_fora,
        absoluto_dentro,
    ];
    for caso in &casos {
        assert_eq!(
            conversa_dentro(&estado, &import_id, caso).unwrap(),
            false,
            "predicado devia recusar {caso:?}"
        );
        assert!(
            ler_conversa_pacote(&estado, &import_id, caso).is_err(),
            "leitura devia recusar {caso:?}"
        );
    }

    let oversize = destino.join("conversas").join("claude").join("oversize.json");
    let arquivo_oversize = fs::File::create(&oversize).unwrap();
    arquivo_oversize.set_len(MAX_CONVERSA_PACOTE_BYTES as u64 + 1).unwrap();
    drop(arquivo_oversize);
    #[cfg(unix)]
    let _segredo = {
        use std::os::unix::fs::symlink;
        let segredo = arquivo(&fora, "segredo.json", b"{\"messages\":[{\"role\":\"user\",\"content\":\"segredo\"}]}");
        let link = destino.join("conversas").join("claude").join("link-fora.json");
        symlink(&segredo, &link).unwrap();
        let link_dir = destino.join("conversas").join("linkdir");
        symlink(&fora.join("conversas"), &link_dir).unwrap();
        segredo
    };

    let antes = retrato(&destino);
    assert_eq!(
        conversa_dentro(&estado, &import_id, "conversas/claude/oversize.json").unwrap(),
        false
    );
    let erro = ler_conversa_pacote(&estado, &import_id, "conversas/claude/oversize.json").unwrap_err();
    assert!(erro.contains("teto") && erro.contains("sem ler"), "{erro}");
    #[cfg(unix)]
    {
        assert_eq!(conversa_dentro(&estado, &import_id, "conversas/claude/link-fora.json").unwrap(), false);
        let erro = ler_conversa_pacote(&estado, &import_id, "conversas/claude/link-fora.json").unwrap_err();
        assert!(erro.contains("fora da pasta"), "{erro}");
        assert!(!erro.contains("segredo"), "não vazou conteúdo do link: {erro}");
        assert_eq!(conversa_dentro(&estado, &import_id, "conversas/linkdir/x.json").unwrap(), false);
        let erro = ler_conversa_pacote(&estado, &import_id, "conversas/linkdir/x.json").unwrap_err();
        assert!(erro.contains("fora da pasta"), "{erro}");
    }
    assert_eq!(retrato(&destino), antes, "recusas de conversa não alteram o destino");
}

#[test]
fn resolver_caminho_eh_absoluto_e_dentro_raizes_espelham_o_path_do_node() {
    let pasta = tempfile::tempdir().unwrap();
    let raiz = pasta.path().to_string_lossy().into_owned();
    let aula = PathBuf::from(&raiz).join("materiais").join("aula.pdf");
    let aula_texto = aula.to_string_lossy().into_owned();
    assert_eq!(
        Path::new(&resolver_caminho(&raiz, "materiais/../materiais/aula.pdf")),
        aula.as_path()
    );
    assert_eq!(Path::new(&resolver_caminho(&aula_texto, "")), aula.as_path());
    assert!(eh_absoluto_node(&aula_texto));
    assert!(!eh_absoluto_node("materiais/aula.pdf"));
    assert!(dentro_raizes(&aula_texto, &[PathBuf::from(&raiz).join("materiais").to_string_lossy().into_owned()]));
    assert!(dentro_raizes(&aula_texto, &[raiz.clone(), PathBuf::from(&raiz).join("materiais").to_string_lossy().into_owned()]));
    let irma = PathBuf::from(format!("{raiz}2/materiais/aula.pdf")).to_string_lossy().into_owned();
    assert!(!dentro_raizes(&irma, &[raiz.clone()]));
    let fuga = PathBuf::from(&raiz).join("..").join("outro").join("a.pdf").to_string_lossy().into_owned();
    assert!(!dentro_raizes(&fuga, &[raiz.clone()]));

    #[cfg(windows)]
    {
        assert!(eh_absoluto_node("C:\\x"));
        assert!(eh_absoluto_node("C:/x"));
        assert!(eh_absoluto_node("\\x"));
        assert!(!eh_absoluto_node("C:x"));
        assert_eq!(resolver_caminho("C:\\base", "\\foo"), "C:\\foo");
        assert_eq!(resolver_caminho("C:/base", "b"), "C:\\base\\b");
        assert_eq!(resolver_caminho("C:\\base", "D:\\x"), "D:\\x");
    }
}
