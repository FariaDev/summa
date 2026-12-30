use super::*;
use serde_json::json;

fn dir_temp(rotulo: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "summa-concessoes-{rotulo}-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0)
    ));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn escrever_pdf(caminho: &Path) -> PathBuf {
    if let Some(pai) = caminho.parent() {
        std::fs::create_dir_all(pai).unwrap();
    }
    std::fs::write(caminho, b"%PDF-1.7\nconteudo sintetico\n%%EOF\n").unwrap();
    caminho.to_path_buf()
}

fn escrever_xopp(caminho: &Path) -> PathBuf {
    if let Some(pai) = caminho.parent() {
        std::fs::create_dir_all(pai).unwrap();
    }
    std::fs::write(caminho, b"xopp sintetico").unwrap();
    caminho.to_path_buf()
}

#[test]
fn separacao_biblioteca_avulso_e_precedencia() {
    let dir = dir_temp("precedencia");
    let a = escrever_pdf(&dir.join("a.pdf"));
    let b = escrever_pdf(&dir.join("b.pdf"));
    let c = escrever_pdf(&dir.join("c.pdf"));
    let real_a = crate::caminho::canonico(&a).unwrap();
    let real_b = crate::caminho::canonico(&b).unwrap();
    let real_c = crate::caminho::canonico(&c).unwrap();
    let concessoes = EstadoConcessoes::novo();

    concessoes.conceder_avulso_pdf(&a);
    assert_eq!(concessoes.avulsos_pdf(), vec![real_a.clone()]);
    assert!(concessoes.biblioteca_pdf().is_empty());

    concessoes.conceder_biblioteca_pdfs([&a, &b]);
    assert!(concessoes.avulsos_pdf().is_empty(), "biblioteca promove avulso");
    assert!(concessoes.biblioteca_pdf().contains(&real_a));
    assert!(concessoes.biblioteca_pdf().contains(&real_b));

    concessoes.conceder_avulso_pdf(&a);
    assert!(concessoes.avulsos_pdf().is_empty(), "biblioteca não rebaixa para avulso");

    concessoes.conceder_candidato_chat_pdf(&c);
    concessoes.reiniciar_pdf([&b], [&b, &c]);
    assert_eq!(concessoes.biblioteca_pdf(), vec![real_b]);
    assert_eq!(concessoes.avulsos_pdf(), vec![real_c.clone()]);
    assert!(concessoes.eh_candidato_chat_ou_solto(&real_c));

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn ler_pdf_recusa_nao_autorizado_e_finalidade_desconhecida() {
    let dir = dir_temp("recusa");
    let pdf = escrever_pdf(&dir.join("segredo.pdf"));
    let caminho = pdf.to_string_lossy().into_owned();
    let concessoes = EstadoConcessoes::novo();

    for finalidade in [None, Some("leitor"), Some("tutor"), Some("chat-contar")] {
        assert!(
            autorizar_leitura_pdf(&dir, &concessoes, &caminho, Some("s1"), finalidade).is_err(),
            "não autorizado deve recusar em {finalidade:?}"
        );
    }

    concessoes.conceder_biblioteca_pdf(&pdf);
    let erro = autorizar_leitura_pdf(&dir, &concessoes, &caminho, None, Some("outra")).unwrap_err();
    assert!(erro.contains("finalidade"), "erro inesperado: {erro}");

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn biblioteca_vs_avulso_irmaos_no_leitor_e_tutor() {
    let dir = dir_temp("irmaos");
    let bib = escrever_pdf(&dir.join("bib").join("aula.pdf"));
    let irmao_bib = escrever_pdf(&dir.join("bib").join("lista.pdf"));
    let avulso = escrever_pdf(&dir.join("av").join("unico.pdf"));
    let irmao_avulso = escrever_pdf(&dir.join("av").join("extrato.pdf"));
    let concessoes = EstadoConcessoes::novo();

    concessoes.conceder_biblioteca_pdf(&bib);
    crate::janela::registrar_concessao_escolha(&concessoes, "pdf", None, avulso.to_str(), true);

    assert!(autorizar_leitura_pdf(&dir, &concessoes, &bib.to_string_lossy(), None, None).is_ok());
    assert!(autorizar_leitura_pdf(&dir, &concessoes, &irmao_bib.to_string_lossy(), None, None).is_err());
    assert!(autorizar_leitura_pdf(&dir, &concessoes, &irmao_bib.to_string_lossy(), None, Some("tutor")).is_ok());

    assert!(autorizar_leitura_pdf(&dir, &concessoes, &avulso.to_string_lossy(), None, None).is_ok());
    assert!(autorizar_leitura_pdf(&dir, &concessoes, &avulso.to_string_lossy(), None, Some("tutor")).is_ok());
    assert!(autorizar_leitura_pdf(&dir, &concessoes, &irmao_avulso.to_string_lossy(), None, None).is_err());
    assert!(autorizar_leitura_pdf(&dir, &concessoes, &irmao_avulso.to_string_lossy(), None, Some("tutor")).is_err());

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn pdf_so_de_chat_nao_vaza_para_leitor() {
    let dir = dir_temp("chat");
    let escolhido_chat = escrever_pdf(&dir.join("chat").join("anexo.pdf"));
    let irmao_chat = escrever_pdf(&dir.join("chat").join("irmao.pdf"));
    let solto_chat = escrever_pdf(&dir.join("drop").join("solto-chat.pdf"));
    let concessoes = EstadoConcessoes::novo();

    crate::janela::registrar_concessao_escolha(&concessoes, "pdf", Some("chat"), escolhido_chat.to_str(), true);
    let chat_str = escolhido_chat.to_string_lossy().into_owned();
    assert!(autorizar_leitura_pdf(&dir, &concessoes, &chat_str, None, None).is_err());
    assert!(autorizar_leitura_pdf(&dir, &concessoes, &chat_str, None, Some("leitor")).is_err());
    assert!(autorizar_leitura_pdf(&dir, &concessoes, &chat_str, None, Some("chat-contar")).is_ok());
    assert!(crate::janela::validar_pdf_solto_com_concessao(&chat_str, &concessoes, true).is_err());

    crate::chatpdf::anexar_com_concessao(&dir, "sessao-a", &chat_str, &concessoes).unwrap();
    assert!(autorizar_leitura_pdf(&dir, &concessoes, &chat_str, Some("sessao-a"), None).is_err());
    assert!(autorizar_leitura_pdf(&dir, &concessoes, &chat_str, Some("sessao-a"), Some("tutor")).is_ok());
    assert!(autorizar_leitura_pdf(&dir, &concessoes, &chat_str, Some("sessao-b"), Some("tutor")).is_err());
    assert!(autorizar_leitura_pdf(&dir, &concessoes, &irmao_chat.to_string_lossy(), Some("sessao-a"), Some("tutor")).is_err());

    concessoes.registrar_soltos_reais([&solto_chat]);
    let solto_str = solto_chat.to_string_lossy().into_owned();
    assert!(autorizar_leitura_pdf(&dir, &concessoes, &solto_str, None, None).is_err());
    assert!(autorizar_leitura_pdf(&dir, &concessoes, &solto_str, None, Some("chat-contar")).is_ok());
    crate::chatpdf::anexar_com_concessao(&dir, "sessao-a", &solto_str, &concessoes).unwrap();
    assert!(autorizar_leitura_pdf(&dir, &concessoes, &solto_str, Some("sessao-a"), Some("leitor")).is_err());

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn soltado_e_chat_conceder_exigem_origem_real() {
    let dir = dir_temp("origem-real");
    let sem_drop = escrever_pdf(&dir.join("arbitrario.pdf"));
    let inexistente = dir.join("nao-existe.pdf");
    let drop_valido = escrever_pdf(&dir.join("drop-ok.pdf"));
    let drop_livre = escrever_pdf(&dir.join("drop-livre.pdf"));
    let irmao_drop = escrever_pdf(&dir.join("irmao.pdf"));
    let drop_falso = dir.join("falso.pdf");
    std::fs::write(&drop_falso, b"nao e pdf").unwrap();
    let concessoes = EstadoConcessoes::novo();

    assert!(crate::janela::validar_pdf_solto_com_concessao(&sem_drop.to_string_lossy(), &concessoes, true).is_err());
    assert!(crate::chatpdf::anexar_com_concessao(&dir, "s1", &sem_drop.to_string_lossy(), &concessoes).is_err());
    let err_nao_cand = crate::chatpdf::validar_com_concessao(&sem_drop.to_string_lossy(), &concessoes).unwrap_err();
    let err_inex = crate::chatpdf::validar_com_concessao(&inexistente.to_string_lossy(), &concessoes).unwrap_err();
    assert!(err_nao_cand.contains("sem seleção ou arraste real"), "{err_nao_cand}");
    assert!(err_inex.contains("sem seleção ou arraste real"), "{err_inex}");

    concessoes.registrar_soltos_reais([&drop_valido, &drop_falso, &drop_livre]);
    assert!(crate::janela::validar_pdf_solto_com_concessao(&drop_falso.to_string_lossy(), &concessoes, true).is_err());
    let err_reuso_falso = crate::janela::validar_pdf_solto_com_concessao(&drop_falso.to_string_lossy(), &concessoes, true).unwrap_err();
    assert!(err_reuso_falso.contains("sem evento real"), "falha deve consumir soltos_reais_pdf: {err_reuso_falso}");
    assert!(autorizar_leitura_pdf(&dir, &concessoes, &drop_falso.to_string_lossy(), None, None).is_err());

    let validado = crate::janela::validar_pdf_solto_com_concessao(&drop_valido.to_string_lossy(), &concessoes, true).unwrap();
    assert_eq!(validado.name, "drop-ok.pdf");
    let err_reuso_ok = crate::janela::validar_pdf_solto_com_concessao(&drop_valido.to_string_lossy(), &concessoes, true).unwrap_err();
    assert!(err_reuso_ok.contains("sem evento real"), "sucesso deve consumir soltos_reais_pdf: {err_reuso_ok}");
    assert!(autorizar_leitura_pdf(&dir, &concessoes, &drop_valido.to_string_lossy(), None, None).is_ok());
    assert!(autorizar_leitura_pdf(&dir, &concessoes, &irmao_drop.to_string_lossy(), None, Some("tutor")).is_err());
    assert!(crate::chatpdf::validar_com_concessao(&drop_valido.to_string_lossy(), &concessoes).is_ok());

    let livre_ok = crate::janela::validar_pdf_solto_com_concessao(&drop_livre.to_string_lossy(), &concessoes, false).unwrap();
    assert_eq!(livre_ok.name, "drop-livre.pdf");
    assert!(autorizar_leitura_pdf(&dir, &concessoes, &drop_livre.to_string_lossy(), None, None).is_err(), "ramo Livre não promove original para avulsos_pdf");
    assert!(autorizar_leitura_pdf(&dir, &concessoes, &drop_livre.to_string_lossy(), None, Some("chat-contar")).is_ok());
    assert!(crate::janela::validar_pdf_solto_com_concessao(&drop_livre.to_string_lossy(), &concessoes, false).is_err());

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn curso_pdfs_recusa_fora_traversal_prefixo_e_oculta() {
    let dir = dir_temp("cursos");
    let casca = dir.join("casca");
    let vault = dir.join("vault");
    let curso = dir.join("curso");
    let prefixo_falso = dir.join("curso2");
    let fora = dir.join("fora");
    let descoberto = vault.join("Courses").join("Fisica");
    let oculto = vault.join("Courses").join("Oculta");
    let partida = escrever_pdf(&dir.join("partida").join("start.pdf"));
    escrever_pdf(&dir.join("partida").join("irmao.pdf"));
    escrever_pdf(&dir.join("partida").join("sub").join("profundo.pdf"));
    escrever_pdf(&dir.join("partida").join(".oculto.pdf"));
    escrever_pdf(&dir.join("partida").join(".dir").join("escondido.pdf"));
    let partida_oculta = escrever_pdf(&dir.join(".oculta").join("start.pdf"));

    escrever_pdf(&curso.join("aula.pdf"));
    escrever_pdf(&curso.join(".dotfile.pdf"));
    escrever_pdf(&curso.join(".dotdir").join("dentro.pdf"));
    escrever_pdf(&prefixo_falso.join("segredo.pdf"));
    escrever_pdf(&fora.join("segredo.pdf"));
    escrever_pdf(&descoberto.join("mecanica.pdf"));
    std::fs::write(descoberto.join("_state.md"), "# Fisica").unwrap();
    escrever_pdf(&oculto.join("escondido.pdf"));
    std::fs::write(oculto.join("_state.md"), "# Oculta").unwrap();
    std::fs::create_dir_all(&casca).unwrap();
    std::fs::write(
        casca.join("config.json"),
        json!({
            "vaultPath": vault,
            "courses": [{"id": "c1", "path": curso}],
            "hiddenCourses": ["Oculta"],
        })
        .to_string(),
    )
    .unwrap();

    let casca_str = casca.to_string_lossy();
    let concessoes = EstadoConcessoes::novo();
    assert!(crate::estudo::listar_pdfs_curso_autorizado(&casca_str, None, &fora, &concessoes).is_err());
    assert!(crate::estudo::listar_pdfs_curso_autorizado(&casca_str, None, &prefixo_falso, &concessoes).is_err());
    assert!(crate::estudo::listar_pdfs_curso_autorizado(&casca_str, None, &curso.join("..").join("fora"), &concessoes).is_err());
    assert!(crate::estudo::listar_pdfs_curso_autorizado(&casca_str, None, &oculto, &concessoes).is_err());
    assert!(crate::config::listar_pdfs_autorizados(&casca_str, &fora.to_string_lossy(), &concessoes).is_err());
    assert!(crate::config::listar_pdfs_autorizados(&casca_str, &partida.parent().unwrap().to_string_lossy(), &concessoes).is_err());

    let lista_curso = crate::estudo::listar_pdfs_curso_autorizado(&casca_str, None, &curso, &concessoes).unwrap();
    assert_eq!(lista_curso.len(), 1);
    let lista_desc = crate::estudo::listar_pdfs_curso_autorizado(&casca_str, None, &descoberto, &concessoes).unwrap();
    assert_eq!(lista_desc.len(), 1);
    let lista_part = crate::estudo::listar_pdfs_curso_autorizado(&casca_str, partida.to_str(), partida.parent().unwrap(), &concessoes).unwrap();
    let nomes_part: Vec<&str> = lista_part.iter().map(|p| p.name.as_str()).collect();
    assert_eq!(nomes_part, ["irmao.pdf", "start.pdf"], "pasta de partida deve ficar em profundidade 0 e sem dotfiles");
    assert!(crate::estudo::listar_pdfs_curso_autorizado(&casca_str, partida.to_str(), &dir.join("partida").join("sub"), &concessoes).is_err());
    assert!(crate::estudo::listar_pdfs_curso_autorizado(&casca_str, partida_oculta.to_str(), partida_oculta.parent().unwrap(), &concessoes).is_err());

    let _ = std::fs::remove_dir_all(&dir);
}

#[cfg(unix)]
#[test]
fn symlinks_fora_do_curso_e_livros_nao_sao_concedidos() {
    use std::os::unix::fs::symlink;
    let dir = dir_temp("symlinks");
    let casca = dir.join("casca");
    let curso = dir.join("curso");
    let fora = dir.join("fora");
    let sub_fora = fora.join("sub");
    let dentro = escrever_pdf(&curso.join("aula.pdf"));
    let externo = escrever_pdf(&fora.join("segredo.pdf"));
    escrever_pdf(&sub_fora.join("profundo.pdf"));
    std::fs::create_dir_all(&casca).unwrap();
    std::fs::write(casca.join("config.json"), json!({"courses": [{"id": "c1", "path": curso}]}).to_string()).unwrap();

    symlink(&externo, curso.join("escape.pdf")).unwrap();
    symlink(&sub_fora, curso.join("escape_dir")).unwrap();
    symlink(&fora, curso.join("link_fora")).unwrap();

    let casca_str = casca.to_string_lossy();
    let concessoes = EstadoConcessoes::novo();
    assert!(crate::estudo::listar_pdfs_curso_autorizado(&casca_str, None, &curso.join("link_fora"), &concessoes).is_err());
    let achados = crate::estudo::listar_pdfs_curso_autorizado(&casca_str, None, &curso, &concessoes).unwrap();
    assert_eq!(achados.len(), 1, "links para fora não podem entrar: {achados:?}");
    let achados_cfg = crate::config::listar_pdfs_autorizados(&casca_str, &curso.to_string_lossy(), &concessoes).unwrap();
    assert_eq!(achados_cfg.len(), 1, "config listar_pdfs ignora links para fora: {achados_cfg:?}");
    assert!(concessoes.autorizado_leitor(&crate::caminho::canonico(&dentro).unwrap()));
    assert!(!concessoes.autorizado_leitor(&crate::caminho::canonico(&externo).unwrap()));

    let id_ok = "a".repeat(64);
    let id_link = "b".repeat(64);
    let pasta_ok = casca.join("livros").join(&id_ok);
    escrever_pdf(&pasta_ok.join("livro.pdf"));
    std::fs::write(pasta_ok.join("indice.json"), "{}").unwrap();
    let pasta_link = casca.join("livros").join(&id_link);
    std::fs::create_dir_all(&pasta_link).unwrap();
    symlink(&externo, pasta_link.join("livro.pdf")).unwrap();
    std::fs::write(pasta_link.join("indice.json"), "{}").unwrap();

    crate::estudo::listar_livros_com_concessao(&casca, &concessoes);
    assert!(concessoes.autorizado_leitor(&crate::caminho::canonico(pasta_ok.join("livro.pdf")).unwrap()));
    assert!(!concessoes.autorizado_leitor(&crate::caminho::canonico(&externo).unwrap()));

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn free_material_gravar_ignora_dir_forgado_e_concede_so_no_dir_host() {
    let dir = dir_temp("free-confinamento");
    let host = dir.join("host");
    let forjado = dir.join("forjado");
    std::fs::create_dir_all(&host).unwrap();
    std::fs::create_dir_all(&forjado).unwrap();
    let concessoes = EstadoConcessoes::novo();
    let pdf_b64 = crate::base64_codificar(b"%PDF-1.7\nmaterial livre\n");

    let ignorado = crate::livre::gravar_material_com_concessao(&host, &forjado, "sessao-1", "Falso.pdf", &pdf_b64, &concessoes).unwrap();
    assert!(std::path::Path::new(&ignorado.path).starts_with(&host), "{}", ignorado.path);
    assert!(!forjado.join("free").exists());
    assert!(concessoes.autorizado_leitor(&crate::caminho::canonico(&ignorado.path).unwrap()));

    let real = crate::livre::gravar_material_com_concessao(&host, &host, "sessao-1", "Ok.pdf", &pdf_b64, &concessoes).unwrap();
    assert!(concessoes.autorizado_leitor(&crate::caminho::canonico(&real.path).unwrap()));

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn carregar_do_disco_e_filtrar_estado() {
    let dir = dir_temp("estado");
    let casca = dir.join("casca");
    let partida = escrever_pdf(&dir.join("partida").join("start.pdf"));
    let irmao_partida = escrever_pdf(&dir.join("partida").join("vizinho.pdf"));
    let livre_ok = escrever_pdf(&casca.join("free").join("s1").join("materials").join("Mat.pdf"));
    let fora_livre = escrever_pdf(&dir.join("fora-livre.pdf"));
    let painel_antigo = escrever_pdf(&dir.join("painel").join("old.pdf"));
    let irmao_painel = escrever_pdf(&dir.join("painel").join("outro.pdf"));
    let ataque = escrever_pdf(&dir.join("ataque.pdf"));
    let so_chat = escrever_pdf(&dir.join("so-chat.pdf"));
    let so_chat_persistido = escrever_pdf(&dir.join("so-chat-persistido.pdf"));
    let drop_nao_validado = escrever_pdf(&dir.join("drop-nao-validado.pdf"));
    let id_livro = "c".repeat(64);
    let livro_ok = escrever_pdf(&casca.join("livros").join(&id_livro).join("livro.pdf"));
    std::fs::write(casca.join("livros").join(&id_livro).join("indice.json"), "{}").unwrap();

    let estado_disco = json!({
        "pdfs": [{"path": painel_antigo, "page": 2}],
        "free": {
            "sessions": {
                "s1": {"materials": [{"path": livre_ok}, {"path": fora_livre}]}
            }
        }
    });
    std::fs::write(casca.join("estado.json"), estado_disco.to_string()).unwrap();

    let concessoes = EstadoConcessoes::novo();
    carregar_do_disco(&concessoes, &casca, partida.to_str());
    concessoes.conceder_candidato_chat_pdf(&so_chat);
    concessoes.conceder_candidato_chat_pdf(&so_chat_persistido);
    crate::chatpdf::anexar_com_concessao(&casca, "s1", &so_chat_persistido.to_string_lossy(), &concessoes).unwrap();
    concessoes.registrar_soltos_reais([&drop_nao_validado]);

    assert!(autorizar_leitura_pdf(&casca, &concessoes, &partida.to_string_lossy(), None, None).is_ok());
    assert!(autorizar_leitura_pdf(&casca, &concessoes, &irmao_partida.to_string_lossy(), None, Some("tutor")).is_ok());
    assert!(autorizar_leitura_pdf(&casca, &concessoes, &livro_ok.to_string_lossy(), None, None).is_ok());
    assert!(autorizar_leitura_pdf(&casca, &concessoes, &livre_ok.to_string_lossy(), None, None).is_ok());
    assert!(autorizar_leitura_pdf(&casca, &concessoes, &fora_livre.to_string_lossy(), None, None).is_err());
    assert!(autorizar_leitura_pdf(&casca, &concessoes, &painel_antigo.to_string_lossy(), None, None).is_ok());
    assert!(autorizar_leitura_pdf(&casca, &concessoes, &irmao_painel.to_string_lossy(), None, Some("tutor")).is_err());

    let anterior = json!({
        "pdfs": [{"path": "/desaparecido/preservado.pdf", "page": 1}],
        "sessionStudies": {"s_ant": {"pdf": "/desaparecido/estudo.pdf"}},
        "courseStates": {"c1": {"pdfs": [{"path": "/desaparecido/curso.pdf"}]}},
        "bounds": {"x": 10, "y": 20, "width": 800, "height": 600},
        "miniBounds": {"x": 5, "y": 5, "width": 300, "height": 200},
        "miniAlwaysOnTop": true
    })
    .to_string();
    let entrante = json!({
        "pdfs": [
            null,
            {"path": painel_antigo, "page": 3},
            {"path": "/desaparecido/preservado.pdf", "page": 1},
            {"path": ataque, "page": 1},
            {"path": so_chat, "page": 1},
            {"path": so_chat_persistido, "page": 1},
            {"path": drop_nao_validado, "page": 1},
            {"path": ""}
        ],
        "sessionStudies": {
            "s1": {"pdf": "/segredo.pdf", "title": "Ataque"},
            "s2": {"pdf": ataque, "pdfs": [{"path": ataque}, {"path": painel_antigo}], "ref": {"path": ataque}},
            "s_ant": {"pdf": "/desaparecido/estudo.pdf"}
        },
        "courseStates": {
            "c1": {
                "pdfs": [{"path": "/desaparecido/curso.pdf"}, {"path": ataque}],
                "sessionStudies": {
                    "s1": {
                        "pdf": ataque,
                        "pdfs": [{"path": ataque}, {"path": painel_antigo}],
                        "ref": {"path": ataque, "page": 2}
                    }
                }
            }
        },
        "free": {
            "sessions": {"s1": {"pdfs": [{"path": livre_ok}, {"path": ataque}]}}
        },
        "bounds": {"x": 10, "y": 20, "width": 800, "height": 600}
    })
    .to_string();

    let filtrado_texto = filtrar_pdfs_no_estado(&entrante, &anterior, &concessoes).unwrap();
    let filtrado: Value = serde_json::from_str(&filtrado_texto).unwrap();
    let pdfs = filtrado["pdfs"].as_array().unwrap();
    assert!(pdfs[0].is_null(), "slot nulo preservado");
    assert_eq!(pdfs.len(), 4, "ataque, chat e drop não validado removidos: {pdfs:?}");
    assert_eq!(filtrado["courseStates"]["c1"]["pdfs"].as_array().unwrap().len(), 1);
    assert_eq!(filtrado["free"]["sessions"]["s1"]["pdfs"].as_array().unwrap().len(), 1);
    assert!(filtrado["sessionStudies"]["s1"].get("pdf").is_none(), "sessionStudies.s1.pdf removido");
    assert!(filtrado["sessionStudies"]["s2"].get("pdf").is_none());
    assert_eq!(filtrado["sessionStudies"]["s2"]["pdfs"].as_array().unwrap().len(), 1);
    assert!(filtrado["sessionStudies"]["s2"]["ref"].get("path").is_none());
    assert_eq!(filtrado["sessionStudies"]["s_ant"]["pdf"], "/desaparecido/estudo.pdf");
    let cs_s1 = &filtrado["courseStates"]["c1"]["sessionStudies"]["s1"];
    assert!(cs_s1.get("pdf").is_none(), "courseStates.c1.sessionStudies.s1.pdf removido");
    assert_eq!(cs_s1["pdfs"].as_array().unwrap().len(), 1);
    assert!(cs_s1["ref"].get("path").is_none(), "courseStates.c1.sessionStudies.s1.ref.path removido");
    assert_eq!(cs_s1["ref"]["page"], 2, "demais campos de ref preservados");

    std::fs::write(casca.join("estado.json"), &filtrado_texto).unwrap();
    let recarregado = EstadoConcessoes::novo();
    carregar_do_disco(&recarregado, &casca, partida.to_str());
    assert!(!recarregado.autorizado_leitor(&crate::caminho::canonico(&ataque).unwrap()), "ataque não promovido ao recarregar");
    assert!(recarregado.autorizado_leitor(&crate::caminho::canonico(&painel_antigo).unwrap()));

    let (mini_bounds, mini_topo) = crate::geometria::mini_do_estado(&anterior);
    let com_mini = crate::geometria::mesclar_mini_no_estado(&filtrado_texto, mini_bounds, mini_topo).unwrap();
    let final_json: Value = serde_json::from_str(&com_mini).unwrap();
    assert_eq!(final_json["bounds"]["width"], 800);
    assert_eq!(final_json["miniBounds"]["width"].as_f64(), Some(300.0));
    assert_eq!(final_json["miniAlwaysOnTop"], true);

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn xopp_carregar_do_disco_dialogo_e_cercear_save() {
    let dir = dir_temp("xopp-estado");
    let casca = dir.join("casca");
    std::fs::create_dir_all(&casca).unwrap();
    let restaurado = escrever_xopp(&dir.join("restaurado.xopp"));
    let pendente_bandeja = escrever_xopp(&dir.join("pendente-bandeja.xopp"));
    let pendente_fila = escrever_xopp(&dir.join("pendente-fila.xopp"));
    let escolhido = escrever_xopp(&dir.join("escolhido.xopp"));
    let ataque = escrever_xopp(&dir.join("ataque.xopp"));

    let estado_disco = json!({
        "study": {"title": "Atual", "xopp": restaurado},
        "sessionStudies": {"s1": {"title": "Sessão", "xopp": restaurado}},
        "courseStates": {"c1": {"sessionStudies": {"a.jsonl": {"title": "Matéria", "xopp": restaurado}}}},
        "free": {"sessions": {"livre": {"study": {"title": "Livre", "xopp": restaurado}}}}
    });
    std::fs::write(casca.join("estado.json"), estado_disco.to_string()).unwrap();
    let pending = json!({
        "tray": {"notebooks": [{"caminho": pendente_bandeja, "pagina": 1}], "items": []},
        "fila": {"notebooks": [], "items": [{"notebooks": [{"caminho": pendente_fila, "pagina": 2}]}]}
    });
    std::fs::write(casca.join("pending.json"), pending.to_string()).unwrap();

    let concessoes = EstadoConcessoes::novo();
    carregar_do_disco(&concessoes, &casca, None);
    for caminho in [&restaurado, &pendente_bandeja, &pendente_fila] {
        let real = crate::caminho::canonico(caminho).unwrap();
        assert!(concessoes.autorizado_xopp(&real), "{} não entrou na allowlist", caminho.display());
    }
    assert!(!concessoes.autorizado_xopp(&crate::caminho::canonico(&ataque).unwrap()));

    crate::janela::registrar_concessao_escolha(&concessoes, "xopp", None, escolhido.to_str(), true);
    assert!(concessoes.autorizado_xopp(&crate::caminho::canonico(&escolhido).unwrap()));

    let anterior = json!({
        "sessionStudies": {"antiga": {"title": "Antiga", "xopp": "/desaparecido/antigo.xopp"}}
    })
    .to_string();
    let entrante = json!({
        "study": {"title": "Atual", "xopp": ataque},
        "sessionStudies": {
            "antiga": {"title": "Antiga", "xopp": "/desaparecido/antigo.xopp"},
            "ok": {"title": "Ok", "xopp": restaurado},
            "ruim": {"title": "Ruim", "xopp": ataque}
        },
        "courseStates": {"c1": {"sessionStudies": {
            "ok": {"title": "Ok", "xopp": pendente_fila},
            "ruim": {"title": "Ruim", "xopp": ataque}
        }}},
        "free": {"sessions": {
            "livre": {"study": {"title": "Livre", "xopp": pendente_bandeja}},
            "ruim": {"study": {"title": "Ruim", "xopp": ataque}}
        }}
    })
    .to_string();
    let filtrado: Value = serde_json::from_str(&filtrar_xopps_no_estado(&entrante, &anterior, &concessoes).unwrap()).unwrap();
    assert_eq!(filtrado["study"]["xopp"], "", "ataque novo zera mantendo a chave");
    assert_eq!(filtrado["sessionStudies"]["antiga"]["xopp"], "/desaparecido/antigo.xopp", "caminho cru do estado anterior sobrevive à ausência transitória");
    assert_eq!(filtrado["sessionStudies"]["ok"]["xopp"], json!(restaurado.to_string_lossy()));
    assert_eq!(filtrado["sessionStudies"]["ruim"]["xopp"], "");
    assert_eq!(filtrado["courseStates"]["c1"]["sessionStudies"]["ok"]["xopp"], json!(pendente_fila.to_string_lossy()));
    assert_eq!(filtrado["courseStates"]["c1"]["sessionStudies"]["ruim"]["xopp"], "");
    assert_eq!(filtrado["free"]["sessions"]["livre"]["study"]["xopp"], json!(pendente_bandeja.to_string_lossy()));
    assert_eq!(filtrado["free"]["sessions"]["ruim"]["study"]["xopp"], "");

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn chat_contar_exige_cabecalho_teto_e_no_follow() {
    let dir = dir_temp("chat-contar");
    let valido = escrever_pdf(&dir.join("ok.pdf"));
    let falso = dir.join("falso.pdf");
    std::fs::write(&falso, b"nao e pdf").unwrap();
    let gigante = dir.join("gigante.pdf");
    std::fs::write(&gigante, b"%PDF-1.7\n").unwrap();
    std::fs::OpenOptions::new()
        .write(true)
        .open(&gigante)
        .unwrap()
        .set_len(crate::chatpdf::MAX_BYTES + 1)
        .unwrap();

    let bytes = ler_bytes_pdf_com_limite(
        &crate::caminho::canonico(&valido).unwrap(),
        &valido.to_string_lossy(),
        "chat-contar",
        Some(crate::chatpdf::MAX_BYTES),
        true,
    )
    .unwrap();
    assert!(bytes.starts_with(b"%PDF-1.7"));

    let err_falso = ler_bytes_pdf_com_limite(
        &crate::caminho::canonico(&falso).unwrap(),
        &falso.to_string_lossy(),
        "chat-contar",
        Some(crate::chatpdf::MAX_BYTES),
        true,
    )
    .unwrap_err();
    assert!(err_falso.contains("%PDF-"), "{err_falso}");

    let err_teto = ler_bytes_pdf_com_limite(
        &crate::caminho::canonico(&gigante).unwrap(),
        &gigante.to_string_lossy(),
        "chat-contar",
        Some(crate::chatpdf::MAX_BYTES),
        true,
    )
    .unwrap_err();
    assert!(err_teto.contains("bytes"), "{err_teto}");

    #[cfg(unix)]
    {
        let link = dir.join("link.pdf");
        std::os::unix::fs::symlink(&valido, &link).unwrap();
        assert!(ler_bytes_pdf_com_limite(
            &link,
            &link.to_string_lossy(),
            "chat-contar",
            Some(crate::chatpdf::MAX_BYTES),
            true,
        )
        .is_err(), "O_NOFOLLOW deve recusar symlink");
        assert!(crate::janela::validar_pdf_solto(&link.to_string_lossy()).is_err());
        assert!(crate::chatpdf::validar(&link.to_string_lossy()).is_err());

        let fifo = dir.join("tubo.pdf");
        if std::process::Command::new("mkfifo")
            .arg(&fifo)
            .status()
            .is_ok_and(|s| s.success())
        {
            let fifo_clonado = fifo.clone();
            let (tx, rx) = std::sync::mpsc::channel();
            std::thread::spawn(move || {
                let res = ler_bytes_pdf_com_limite(
                    &fifo_clonado,
                    &fifo_clonado.to_string_lossy(),
                    "chat-contar",
                    Some(crate::chatpdf::MAX_BYTES),
                    true,
                );
                let _ = tx.send(res.is_err());
            });
            assert!(
                rx.recv_timeout(std::time::Duration::from_secs(2))
                    .expect("O_NONBLOCK deve impedir travamento em FIFO"),
                "FIFO não deve ser aceito como PDF"
            );
        }
    }

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn pastas_primeira_normalizam_ancestral_canonico_e_cauda_nova() {
    let dir = dir_temp("pastas-primeira");
    let real_dir = crate::caminho::canonico(&dir).unwrap();
    let concessoes = EstadoConcessoes::novo();
    let nova = dir.join("nova").join("sub");
    assert!(!nova.exists());
    assert!(!concessoes.pasta_primeira_autorizada(&nova));

    let guardada = concessoes
        .entregar_pasta_primeira(&nova)
        .expect("caminho novo sob ancestral existente é aceito");
    assert_eq!(guardada, real_dir.join("nova").join("sub"));
    assert!(concessoes.pasta_primeira_autorizada(&nova));

    let sep = std::path::MAIN_SEPARATOR;
    let dir_txt = dir.to_string_lossy();
    let com_pontos = format!("{dir_txt}{sep}x{sep}..{sep}nova{sep}sub{sep}");
    assert!(
        concessoes.pasta_primeira_autorizada(&com_pontos),
        "normalização lexical de ./.. e barra final casa com o entregue"
    );
    assert!(!concessoes.pasta_primeira_autorizada(&dir.join("nova").join("outra")));
    assert!(!concessoes.pasta_primeira_autorizada(&dir));
    assert!(!concessoes.pasta_primeira_autorizada("/"));
    assert!(!concessoes.pasta_primeira_autorizada(""));
    assert!(!concessoes.pasta_primeira_autorizada("relativa"));
    assert!(concessoes.entregar_pasta_primeira("").is_none());
    assert!(concessoes.entregar_pasta_primeira("relativa").is_none());
    assert!(concessoes.entregar_pasta_primeira("/tmp/x\0y").is_none());

    let compartilhada = concessoes.clone();
    assert!(compartilhada.pasta_primeira_autorizada(&nova));
    assert!(compartilhada
        .entregar_pasta_primeira(dir.join("outra"))
        .is_some());
    assert!(concessoes.pasta_primeira_autorizada(dir.join("outra")));
    let _ = std::fs::remove_dir_all(&dir);
}

#[cfg(unix)]
#[test]
fn pastas_primeira_seguem_symlink_valido_e_recusam_quebrado() {
    use std::os::unix::fs::symlink;
    let dir = dir_temp("pastas-primeira-link");
    let alvo = dir.join("alvo");
    std::fs::create_dir_all(&alvo).unwrap();
    let link = dir.join("link");
    symlink(&alvo, &link).unwrap();
    let concessoes = EstadoConcessoes::novo();
    let normalizado = concessoes
        .entregar_pasta_primeira(link.join("nova"))
        .expect("ancestral symlink válido com cauda nova");
    assert_eq!(
        normalizado,
        crate::caminho::canonico(&alvo).unwrap().join("nova")
    );
    assert!(concessoes.pasta_primeira_autorizada(&alvo.join("nova")));

    let quebrado = dir.join("quebrado");
    symlink(dir.join("nao-existe"), &quebrado).unwrap();
    assert!(
        concessoes
            .entregar_pasta_primeira(quebrado.join("filha"))
            .is_none(),
        "symlink quebrado falha fechado"
    );
    assert!(concessoes
        .entregar_pasta_primeira(dir.join("alvo"))
        .is_some());
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn fluxo_backup_e_pacote_so_autorizam_pelo_campo_certo_do_dialogo() {
    let dir = dir_temp("fluxo-backup-pacote");
    let picked = dir.join("pasta-backup");
    let outra = dir.join("outra");
    let sem_campo = dir.join("sem-campo");
    let pacote = dir.join("aula.mesa-materia");
    let pacote_sem_campo = dir.join("sem-campo.mesa-materia");
    std::fs::create_dir_all(&picked).unwrap();
    std::fs::create_dir_all(&outra).unwrap();
    std::fs::create_dir_all(&sem_campo).unwrap();
    std::fs::write(&pacote, b"zip").unwrap();
    std::fs::write(&pacote_sem_campo, b"zip").unwrap();
    let concessoes = EstadoConcessoes::novo();

    crate::janela::registrar_concessao_escolha(&concessoes, "pasta-criar", Some("backup"), picked.to_str(), true);
    assert!(concessoes.pasta_fluxo_autorizada("backup", &picked));
    assert!(concessoes.pasta_fluxo_autorizada("backup", picked.join("sub").join("..")));
    assert!(!concessoes.pasta_fluxo_autorizada("backup", &outra));
    assert!(!concessoes.pasta_fluxo_autorizada("promocao", &picked));

    // Sem `campo` ou com outro tipo de diálogo não autoriza.
    crate::janela::registrar_concessao_escolha(&concessoes, "pasta-criar", None, sem_campo.to_str(), true);
    assert!(!concessoes.pasta_fluxo_autorizada("backup", &sem_campo));
    crate::janela::registrar_concessao_escolha(&concessoes, "pasta", Some("backup"), outra.to_str(), true);
    assert!(!concessoes.pasta_fluxo_autorizada("backup", &outra));

    crate::janela::registrar_concessao_escolha(&concessoes, "mesa-materia", Some("pacote"), pacote.to_str(), true);
    assert!(concessoes.pacote_autorizado(&pacote));
    assert!(!concessoes.pacote_autorizado(&pacote_sem_campo));
    assert!(!concessoes.pacote_autorizado(&dir));
    assert!(!concessoes.pacote_autorizado(""));
    crate::janela::registrar_concessao_escolha(&concessoes, "mesa-materia", None, pacote_sem_campo.to_str(), true);
    assert!(!concessoes.pacote_autorizado(&pacote_sem_campo));
    crate::janela::registrar_concessao_escolha(&concessoes, "mesa-materia", Some("outro"), pacote_sem_campo.to_str(), true);
    assert!(!concessoes.pacote_autorizado(&pacote_sem_campo));

    // Symlink para o pacote escolhido resolve para o mesmo arquivo canônico.
    #[cfg(unix)]
    {
        let link = dir.join("link-pacote.mesa-materia");
        std::os::unix::fs::symlink(&pacote, &link).unwrap();
        assert!(concessoes.pacote_autorizado(&link));
    }
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn pastas_fluxo_normalizam_autorizam_so_o_fluxo_entregue_e_compartilham_estado() {
    let dir = dir_temp("pastas-fluxo");
    let pai = dir.join("pai");
    std::fs::create_dir_all(&pai).unwrap();
    let real_pai = crate::caminho::canonico(&pai).unwrap();
    let concessoes = EstadoConcessoes::novo();
    assert!(!concessoes.pasta_fluxo_autorizada("promocao", &pai));
    assert!(!concessoes.pasta_fluxo_autorizada("promocao", &pai.join("..").join("pai")));
    assert!(concessoes.conceder_pasta_fluxo("", &pai).is_none());
    assert!(concessoes.conceder_pasta_fluxo("promocao", "relativa").is_none());
    assert!(concessoes.conceder_pasta_fluxo("promocao", "/tmp/x\0y").is_none());
    assert!(concessoes
        .conceder_pasta_fluxo("promocao", &pai)
        .is_some());
    assert!(concessoes.pasta_fluxo_autorizada("promocao", &pai));
    let sep = std::path::MAIN_SEPARATOR;
    let dir_txt = pai.to_string_lossy();
    let com_pontos = format!("{dir_txt}{sep}.{sep}x{sep}..{sep}");
    assert!(
        concessoes.pasta_fluxo_autorizada("promocao", &com_pontos),
        "normalização lexical casa com a pasta entregue"
    );
    assert!(concessoes.pasta_fluxo_contem("promocao", &real_pai));
    assert!(
        !concessoes.pasta_fluxo_autorizada("promocao", dir.join("outro")),
        "pasta irmã não herda a concessão"
    );
    assert!(
        !concessoes.pasta_fluxo_autorizada("backup", &pai),
        "fluxo diferente não enxerga a concessão de promoção"
    );
    assert!(!concessoes.pasta_fluxo_autorizada("promocao", "relativa"));
    assert!(!concessoes.pasta_fluxo_autorizada("promocao", "/tmp/x\0y"));
    let compartilhada = concessoes.clone();
    assert!(compartilhada.pasta_fluxo_autorizada("promocao", &pai));
    assert!(compartilhada
        .conceder_pasta_fluxo("promocao", dir.join("outro"))
        .is_some());
    assert!(concessoes.pasta_fluxo_autorizada("promocao", dir.join("outro")));
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn janela_registra_promocao_so_para_pasta_com_campo_promocao() {
    let dir = dir_temp("janela-promocao");
    let pai = dir.join("pai");
    std::fs::create_dir_all(&pai).unwrap();
    let texto = pai.to_string_lossy().into_owned();
    let outro = dir.join("outro");
    std::fs::create_dir_all(&outro).unwrap();
    let outro_txt = outro.to_string_lossy().into_owned();

    let concessoes = EstadoConcessoes::novo();
    crate::janela::registrar_concessao_escolha(&concessoes, "pasta", Some("promocao"), Some(texto.as_str()), true);
    assert!(concessoes.pasta_fluxo_autorizada("promocao", &pai));

    for (tipo, campo, caminho) in [
        ("pasta", None, outro_txt.as_str()),
        ("pasta", Some("primeira"), outro_txt.as_str()),
        ("pasta-criar", Some("promocao"), outro_txt.as_str()),
        ("pdf", Some("promocao"), outro_txt.as_str()),
    ] {
        crate::janela::registrar_concessao_escolha(&concessoes, tipo, campo, Some(caminho), true);
    }
    assert!(
        !concessoes.pasta_fluxo_autorizada("promocao", &outro),
        "só tipo pasta com campo promocao autoriza o fluxo"
    );
    let _ = std::fs::remove_dir_all(&dir);
}

#[cfg(unix)]
#[test]
fn pastas_fluxo_recusam_symlink_quebrado() {
    use std::os::unix::fs::symlink;
    let dir = dir_temp("pastas-fluxo-link");
    let quebrado = dir.join("quebrado");
    symlink(dir.join("nao-existe"), &quebrado).unwrap();
    let concessoes = EstadoConcessoes::novo();
    assert!(concessoes
        .conceder_pasta_fluxo("promocao", quebrado.join("filha"))
        .is_none());
    assert!(!concessoes.pasta_fluxo_autorizada("promocao", quebrado.join("filha")));
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn ler_inicio_e_faixa_pdf_pequeno_e_grande_com_limites() {
    let dir = dir_temp("faixa-pdf");
    let pequeno = dir.join("pequeno.pdf");
    let dados_peq: Vec<u8> = (0u8..=255).cycle().take(1024).collect();
    std::fs::write(&pequeno, &dados_peq).unwrap();

    let grande = dir.join("grande.pdf");
    let dados_grd: Vec<u8> = (0u32..100_000).map(|i| (i % 251) as u8).collect();
    std::fs::write(&grande, &dados_grd).unwrap();

    // Pequeno (<= limite_inteiro 64 KiB): volta inteiro após o cabeçalho de 16 bytes.
    let resp_peq = ler_inicio_pdf_com_tamanho(&pequeno, "pequeno.pdf", 64 * 1024, 16 * 1024).unwrap();
    assert_eq!(u64::from_le_bytes(resp_peq[..8].try_into().unwrap()), 1024);
    assert_eq!(&resp_peq[16..], dados_peq.as_slice());

    // Grande (> limite_inteiro 64 KiB): volta só os primeiros 16 KiB após os 16 bytes de tamanho e versão.
    let resp_grd = ler_inicio_pdf_com_tamanho(&grande, "grande.pdf", 64 * 1024, 16 * 1024).unwrap();
    assert_eq!(u64::from_le_bytes(resp_grd[..8].try_into().unwrap()), 100_000);
    assert_eq!(resp_grd.len(), 16 + 16 * 1024);
    assert_eq!(&resp_grd[16..], &dados_grd[..16 * 1024]);

    let versao = (100_000, u64::from_le_bytes(resp_grd[8..16].try_into().unwrap()));

    // Faixas exatas no meio, no fim (clamp além de EOF) e vazia após EOF.
    let meio = ler_faixa_pdf(&grande, "grande.pdf", 50_000, 50_256, versao).unwrap();
    assert_eq!(meio.as_slice(), &dados_grd[50_000..50_256]);
    let fim = ler_faixa_pdf(&grande, "grande.pdf", 99_900, 120_000, versao).unwrap();
    assert_eq!(fim.as_slice(), &dados_grd[99_900..]);
    let alem = ler_faixa_pdf(&grande, "grande.pdf", 100_000, 100_100, versao).unwrap();
    assert!(alem.is_empty());

    // Faixa invertida ou acima do teto é recusada.
    assert!(ler_faixa_pdf(&grande, "grande.pdf", 500, 400, versao).is_err());
    assert!(ler_faixa_pdf(&grande, "grande.pdf", 0, PDF_MAX_FAIXA_BYTES + 1, versao).is_err());

    // Gravado por cima depois de aberto: a faixa é recusada, sem misturar versões.
    let depois = std::time::SystemTime::now() + std::time::Duration::from_secs(5);
    std::fs::File::options().write(true).open(&grande).unwrap().set_modified(depois).unwrap();
    assert!(ler_faixa_pdf(&grande, "grande.pdf", 0, 16, versao).unwrap_err().contains("mudou"));

    let _ = std::fs::remove_dir_all(&dir);
}
