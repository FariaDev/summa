//! Guarda de remetente dos comandos sensíveis de IPC/ACL (M2, A1–A5 e
//! M1/M3/M4/M5, equivalente Rust do `trustedMainSender` da 1.5.3,
//! `desk/main.cjs:105`). O teste estrutural em `mod testes` fecha a cobertura
//! dos 27 comandos curados: guarda como primeira instrução e assinatura sem
//! parâmetros livres antigos.
//!
//! O Tauri 2.13 não expõe `senderFrame` para comandos de app; o que dá para
//! conferir sem confiar em payload do renderer é o rótulo da webview
//! (`Webview::label()`) e a URL atual do frame principal (`Webview::url()`).
//! Fail-closed: só a janela `principal` na origem local do app passa.
//! `mesa-activity://`, `mesa-ggb://`, `mesa-print://`, outros http(s), URL
//! vazia, URL inválida ou erro de leitura da URL são recusados.
//!
//! Um iframe `srcdoc` same-origin herda a URL e passa por esta guarda; o
//! limite é conhecido e coberto pelo contrato curado (c)+(d) de cada comando.

/// Origens locais aceitas da janela `principal`: o protocolo do app nos três
/// SOs e a `devUrl` do `tauri.conf.json` (`http://127.0.0.1:1420`).
fn origem_local_app(url: &tauri::Url) -> bool {
    let sem_credenciais = url.username().is_empty() && url.password().is_none();
    if !sem_credenciais {
        return false;
    }
    matches!(
        (url.scheme(), url.host_str(), url.port()),
        ("tauri", Some("localhost"), None)
            | ("http" | "https", Some("tauri.localhost"), None)
            | ("http", Some("127.0.0.1"), Some(1420))
    )
}

/// Regra pura, fail-closed: `rotulo == "principal"` e URL atual na origem
/// local do app (`tauri://localhost`, `http(s)://tauri.localhost` ou a
/// `devUrl` `http://127.0.0.1:1420`). Qualquer outra combinação falha fechado.
pub(crate) fn remetente_permitido(
    rotulo: &str,
    url_atual: &str,
    comando: &str,
) -> Result<(), String> {
    if rotulo != "principal" {
        return Err(format!(
            "{comando}: remetente recusado: rótulo {rotulo:?}; esperado \"principal\"."
        ));
    }
    if url_atual.trim().is_empty() {
        return Err(format!(
            "{comando}: remetente recusado: URL vazia (rótulo {rotulo:?}, URL atual {url_atual:?}); esperado a origem local do app."
        ));
    }
    let url = tauri::Url::parse(url_atual).map_err(|erro| {
        format!(
            "{comando}: remetente recusado: URL inválida (rótulo {rotulo:?}, URL atual {url_atual:?}: {erro}); esperado a origem local do app."
        )
    })?;
    if !origem_local_app(&url) {
        return Err(format!(
            "{comando}: remetente recusado: URL atual {url_atual:?} fora da origem local do app (rótulo {rotulo:?})."
        ));
    }
    Ok(())
}

/// Lê rótulo e URL da webview que invocou o comando e aplica
/// `remetente_permitido`. Erro ao consultar a URL recusa o comando.
pub(crate) fn garantir_remetente(
    webview: &tauri::Webview<tauri::Wry>,
    comando: &str,
) -> Result<(), String> {
    let rotulo = webview.label();
    let url = webview.url().map_err(|erro| {
        format!(
            "{comando}: remetente recusado: URL atual indisponível para o rótulo {rotulo:?} ({erro}); esperado a origem local do app."
        )
    })?;
    remetente_permitido(rotulo, url.as_str(), comando)
}

/// A guarda do que a conversa pede também da lateral solta: os mesmos dois
/// webviews que ouvem o tutor (`ROTULOS_SSE`), na origem local do app.
pub(crate) fn garantir_janela_do_tutor<R: tauri::Runtime>(
    webview: &tauri::Webview<R>,
    comando: &str,
) -> Result<(), String> {
    let url = webview.url().map_err(|erro| format!(
        "{comando}: remetente recusado: URL atual indisponível ({erro}); esperado a origem local do app."
    ))?;
    janela_do_tutor_permitida(webview.label(), url.as_str(), comando)
}

fn janela_do_tutor_permitida(rotulo: &str, url_atual: &str, comando: &str) -> Result<(), String> {
    let rotulo = if rotulo == crate::janela::ROTULO_LATERAL { crate::janela::ROTULO_PRINCIPAL } else { rotulo };
    remetente_permitido(rotulo, url_atual, comando)
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn a_janela_do_tutor_e_a_principal_ou_a_lateral_na_origem_do_app() {
        for rotulo in ["principal", "mesa-sidechat"] {
            assert!(janela_do_tutor_permitida(rotulo, "tauri://localhost/casca.html", "x").is_ok());
            assert!(janela_do_tutor_permitida(rotulo, "https://exemplo.com", "x").is_err());
        }
        assert!(janela_do_tutor_permitida("summa-mesa-impressao", "tauri://localhost/", "x").is_err());
    }

    const COMANDO: &str = "casca_curso_material_gravar";

    #[test]
    fn aceita_principal_nas_origens_locais_do_app() {
        for url in [
            "tauri://localhost",
            "tauri://localhost/",
            "tauri://localhost/casca.html?tema=claro#inicio",
            "tauri://localhost/index.html#/livre",
            "http://tauri.localhost/",
            "http://tauri.localhost/casca.html",
            "http://tauri.localhost/index.html",
            "https://tauri.localhost/",
            "https://tauri.localhost/casca.html",
            "http://127.0.0.1:1420/",
            "http://127.0.0.1:1420/casca.html?x=1",
            "http://127.0.0.1:1420/index.html?x=1#y",
        ] {
            assert!(
                remetente_permitido("principal", url, "casca_primeira_preparar").is_ok(),
                "origem local do app deve passar: {url:?}"
            );
            assert!(
                remetente_permitido("principal", url, COMANDO).is_ok(),
                "origem {url:?} devia ser aceita"
            );
        }
    }

    #[test]
    fn recusa_rotulo_diferente_de_principal() {
        for rotulo in [
            "",
            "Principal",
            "principal ",
            "mesa-sidechat",
            "summa-mesa-impressao",
            "summa-material-impressao",
            "main",
        ] {
            let erro = remetente_permitido(
                rotulo,
                "tauri://localhost/casca.html",
                "casca_primeira_preparar",
            )
            .unwrap_err();
            assert!(erro.contains("casca_primeira_preparar"), "{erro}");
            assert!(erro.contains("remetente recusado"), "{erro}");
            assert!(erro.contains("principal"), "{erro}");
        }
    }

    #[test]
    fn recusa_outra_janela_mesmo_na_origem_do_app() {
        for rotulo in [
            "mesa-sidechat",
            "",
            "principal ",
            "main",
            "summa-material-impressao",
        ] {
            let erro = remetente_permitido(rotulo, "tauri://localhost/", COMANDO).unwrap_err();
            assert!(erro.contains(COMANDO), "{erro}");
            assert!(erro.contains("remetente recusado"), "{erro}");
            assert!(erro.contains("principal"), "{erro}");
        }
    }

    #[test]
    fn recusa_origens_fora_do_app_fail_closed() {
        for url in [
            "",
            "   ",
            "nao-e-url",
            "about:blank",
            "file:///etc/passwd",
            "tauri://evil.localhost/",
            "tauri://localhost.evil.com/",
            "tauri://localhost:1420/",
            "tauri://localhost.evil.com/casca.html",
            "http://localhost:1420/",
            "http://127.0.0.1/",
            "http://127.0.0.1:1421/",
            "https://127.0.0.1:1420/",
            "http://tauri.localhost:8080/",
            "http://tauri.localhost.evil.com/",
            "https://evil.com/http://tauri.localhost/",
            "http://tauri.localhost@evil.com/",
            "http://user@tauri.localhost/",
            "mesa-activity://abc/index.html",
            "mesa-ggb://abc/index.html",
            "mesa-print://doc/index.html",
        ] {
            let erro =
                remetente_permitido("principal", url, "casca_primeira_preparar").unwrap_err();
            assert!(erro.contains("remetente recusado"), "url {url:?}: {erro}");
            assert!(
                erro.contains("casca_primeira_preparar"),
                "url {url:?}: {erro}"
            );
        }
    }

    #[test]
    fn recusa_schemes_custom_hosts_e_portas_estranhas() {
        for url in [
            "mesa-activity://localhost/",
            "mesa-ggb://localhost/x",
            "mesa-print://localhost/",
            "file:///Users/exemplo/index.html",
            "https://localhost/",
            "http://localhost:1420/",
            "http://127.0.0.1:1421/",
            "http://127.0.0.1/",
            "http://tauri.localhost:8080/",
            "https://tauri.localhost:444/",
            "http://tauri.localhost.exemplo.com/",
            "http://exemplo.com/",
            "https://exemplo.com/",
            "tauri://localhost:80/",
            "tauri://exemplo.com/",
            "about:blank",
            "data:text/html,oi",
        ] {
            let erro = remetente_permitido("principal", url, COMANDO).unwrap_err();
            assert!(erro.contains("remetente recusado"), "{url:?}: {erro}");
            assert!(erro.contains("origem local do app"), "{url:?}: {erro}");
        }
    }

    #[test]
    fn recusa_url_vazia_invalida_e_com_credenciais() {
        let vazia = remetente_permitido("principal", "   ", COMANDO).unwrap_err();
        assert!(vazia.contains("URL vazia"), "{vazia}");
        let invalida = remetente_permitido("principal", "nao e url", COMANDO).unwrap_err();
        assert!(invalida.contains("URL inválida"), "{invalida}");
        for url in [
            "http://usuario@tauri.localhost/",
            "http://usuario:senha@tauri.localhost/",
            "http://usuario@127.0.0.1:1420/",
        ] {
            let erro = remetente_permitido("principal", url, COMANDO).unwrap_err();
            assert!(erro.contains("remetente recusado"), "{url:?}: {erro}");
        }
    }

    struct ComandoCurado {
        arquivo: &'static str,
        modulo: &'static str,
        comando: &'static str,
        obrigatorios: Vec<&'static str>,
        proibidos: Vec<&'static str>,
        f4_f5: bool,
    }

    fn fonte_do_modulo(arquivo: &str) -> &'static str {
        match arquivo {
            "config.rs" => include_str!("config.rs"),
            "livre.rs" => include_str!("livre.rs"),
            "promocao.rs" => include_str!("promocao.rs"),
            "promocao_alvos.rs" => include_str!("promocao_alvos.rs"),
            "promocao_diario.rs" => include_str!("promocao_diario.rs"),
            "pacote.rs" => include_str!("pacote.rs"),
            "adocao.rs" => include_str!("adocao.rs"),
            "copia.rs" => include_str!("copia.rs"),
            "relato.rs" => include_str!("relato.rs"),
            outro => panic!("módulo fora da tabela curada: {outro}"),
        }
    }

    fn proibidos_com(extras: &[&'static str], runtime_proibido: bool) -> Vec<&'static str> {
        let mut lista = vec![
            "dir_casca",
            "dirCasca",
            "dir_curso",
            "dirCurso",
            "materiais_dir",
            "materiaisDir",
            "estudo_dir",
            "estudoDir",
            "curso_nome",
            "cursoNome",
            "plano",
            "staging",
            "staging_path",
            "stagingPath",
            "parentDir",
        ];
        if runtime_proibido {
            lista.push("runtime");
        }
        lista.extend_from_slice(extras);
        lista
    }

    fn proibidos(extras: &[&'static str]) -> Vec<&'static str> {
        proibidos_com(extras, true)
    }

    /// Tabela única dos 27 comandos curados: os das 10 lacunas (A1–A5, M1–M5),
    /// os dois do "Relatar um problema" (`relato.rs`),
    /// da guarda correlata `casca_copia_config_gravar` e do legado
    /// `casca_livre_promover_legado`: cada linha traz a assinatura curada
    /// esperada (`obrigatorios`) e os campos livres antigos que não podem
    /// voltar (`proibidos`). `casca_livre_promover_alvo` fica fora da tabela
    /// por decisão/backlog (resíduo legado com caminho livre).
    fn comandos_curados() -> Vec<ComandoCurado> {
        vec![
            ComandoCurado {
                arquivo: "config.rs",
                modulo: "config",
                comando: "casca_primeira_preparar",
                obrigatorios: vec![
                    "webview: tauri::Webview",
                    "concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>",
                    "folder: String",
                ],
                proibidos: proibidos(&[
                    "parent_dir",
                    "caminho",
                    "destino",
                    "pasta_destino",
                    "token",
                    "arquivo",
                ]),
                f4_f5: false,
            },
            ComandoCurado {
                arquivo: "livre.rs",
                modulo: "livre",
                comando: "casca_curso_material_gravar",
                obrigatorios: vec![
                    "estado: tauri::State<'_, crate::EstadoConfig>",
                    "concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>",
                    "webview: tauri::Webview",
                    "curso_id: String",
                    "nome: String",
                    "conteudo_base64: String",
                ],
                proibidos: proibidos(&["caminho", "parent_dir"]),
                f4_f5: false,
            },
            ComandoCurado {
                arquivo: "livre.rs",
                modulo: "livre",
                comando: "casca_curso_material_apagar",
                obrigatorios: vec![
                    "estado: tauri::State<'_, crate::EstadoConfig>",
                    "webview: tauri::Webview",
                    "curso_id: String",
                    "caminho: String",
                ],
                proibidos: proibidos(&["parent_dir"]),
                f4_f5: false,
            },
            ComandoCurado {
                arquivo: "promocao.rs",
                modulo: "promocao",
                comando: "casca_livre_material_copiar",
                obrigatorios: vec![
                    "estado: tauri::State<'_, crate::EstadoConfig>",
                    "webview: tauri::Webview",
                    "sessao_id: String",
                    "nome_origem: String",
                    "curso_id: String",
                ],
                proibidos: proibidos(&["caminho", "parent_dir", "sessaoId"]),
                f4_f5: false,
            },
            ComandoCurado {
                arquivo: "promocao_diario.rs",
                modulo: "promocao_diario",
                comando: "casca_livre_diario_abrir",
                obrigatorios: vec![
                    "estado: tauri::State<'_, crate::EstadoConfig>",
                    "webview: tauri::Webview",
                    "token: String",
                    "arquivos: Vec<RotuloDiario>",
                    "registro: Value",
                ],
                proibidos: proibidos(&["caminho", "parent_dir", "ArquivoDiario"]),
                f4_f5: false,
            },
            ComandoCurado {
                arquivo: "promocao_diario.rs",
                modulo: "promocao_diario",
                comando: "casca_livre_diario_marcar",
                obrigatorios: vec![
                    "estado: tauri::State<'_, crate::EstadoConfig>",
                    "webview: tauri::Webview",
                    "token: String",
                    "fase: String",
                ],
                proibidos: proibidos(&["caminho", "parent_dir", "ArquivoDiario"]),
                f4_f5: false,
            },
            ComandoCurado {
                arquivo: "promocao_diario.rs",
                modulo: "promocao_diario",
                comando: "casca_livre_diario_restaurar",
                obrigatorios: vec![
                    "estado: tauri::State<'_, crate::EstadoConfig>",
                    "webview: tauri::Webview",
                    "token: String",
                ],
                proibidos: proibidos(&["caminho", "parent_dir", "ArquivoDiario"]),
                f4_f5: false,
            },
            ComandoCurado {
                arquivo: "promocao_diario.rs",
                modulo: "promocao_diario",
                comando: "casca_livre_diario_concluir",
                obrigatorios: vec![
                    "estado: tauri::State<'_, crate::EstadoConfig>",
                    "webview: tauri::Webview",
                    "token: String",
                ],
                proibidos: proibidos(&["caminho", "parent_dir", "ArquivoDiario"]),
                f4_f5: false,
            },
            ComandoCurado {
                arquivo: "promocao_diario.rs",
                modulo: "promocao_diario",
                comando: "casca_livre_diarios_listar",
                obrigatorios: vec![
                    "estado: tauri::State<'_, crate::EstadoConfig>",
                    "webview: tauri::Webview",
                ],
                proibidos: proibidos(&["token", "caminho", "parent_dir", "ArquivoDiario"]),
                f4_f5: false,
            },
            ComandoCurado {
                arquivo: "promocao.rs",
                modulo: "promocao",
                comando: "casca_livre_promover_preparar",
                obrigatorios: vec![
                    "estado: tauri::State<'_, crate::EstadoConfig>",
                    "concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>",
                    "webview: tauri::Webview",
                    "sessao_id: String",
                    "parent_dir: String",
                    "nome_pasta_base: String",
                    "materiais: Vec<MaterialPlano>",
                ],
                proibidos: proibidos(&[
                    "caminho",
                    "token",
                    "folder",
                    "arquivo",
                    "destino",
                    "pasta_destino",
                ]),
                f4_f5: false,
            },
            ComandoCurado {
                arquivo: "promocao.rs",
                modulo: "promocao",
                comando: "casca_livre_promover_plano",
                obrigatorios: vec![
                    "estado: tauri::State<'_, crate::EstadoConfig>",
                    "webview: tauri::Webview",
                    "token: String",
                ],
                proibidos: proibidos(&[
                    "caminho",
                    "parent_dir",
                    "sessao_id",
                    "sessaoId",
                    "materiais",
                    "folder",
                    "arquivo",
                    "destino",
                    "pasta_destino",
                ]),
                f4_f5: false,
            },
            ComandoCurado {
                arquivo: "promocao.rs",
                modulo: "promocao",
                comando: "casca_livre_promover_commit",
                obrigatorios: vec![
                    "estado: tauri::State<'_, crate::EstadoConfig>",
                    "webview: tauri::Webview",
                    "token: String",
                ],
                proibidos: proibidos(&[
                    "caminho",
                    "parent_dir",
                    "sessao_id",
                    "sessaoId",
                    "materiais",
                    "folder",
                    "arquivo",
                    "destino",
                    "pasta_destino",
                ]),
                f4_f5: false,
            },
            ComandoCurado {
                arquivo: "promocao.rs",
                modulo: "promocao",
                comando: "casca_livre_promover_desfazer",
                obrigatorios: vec![
                    "estado: tauri::State<'_, crate::EstadoConfig>",
                    "webview: tauri::Webview",
                    "token: String",
                    "conferir: Option<bool>",
                ],
                proibidos: proibidos(&[
                    "caminho",
                    "parent_dir",
                    "sessao_id",
                    "sessaoId",
                    "materiais",
                    "folder",
                    "arquivo",
                    "destino",
                    "pasta_destino",
                ]),
                f4_f5: false,
            },
            ComandoCurado {
                arquivo: "promocao.rs",
                modulo: "promocao",
                comando: "casca_livre_promover_esquecer",
                obrigatorios: vec![
                    "estado: tauri::State<'_, crate::EstadoConfig>",
                    "webview: tauri::Webview",
                    "token: String",
                ],
                proibidos: proibidos(&[
                    "caminho",
                    "parent_dir",
                    "sessao_id",
                    "sessaoId",
                    "materiais",
                    "folder",
                    "arquivo",
                    "destino",
                    "pasta_destino",
                ]),
                f4_f5: false,
            },
            ComandoCurado {
                arquivo: "promocao.rs",
                modulo: "promocao",
                comando: "casca_livre_promover_listar",
                obrigatorios: vec![
                    "estado: tauri::State<'_, crate::EstadoConfig>",
                    "webview: tauri::Webview",
                ],
                proibidos: proibidos(&[
                    "token",
                    "caminho",
                    "parent_dir",
                    "sessao_id",
                    "sessaoId",
                    "materiais",
                    "folder",
                ]),
                f4_f5: false,
            },
            ComandoCurado {
                arquivo: "promocao.rs",
                modulo: "promocao",
                comando: "casca_livre_promover_legado",
                obrigatorios: vec![
                    "estado: tauri::State<'_, crate::EstadoConfig>",
                    "webview: tauri::Webview",
                    "token: String",
                ],
                proibidos: proibidos(&[
                    "caminho",
                    "parent_dir",
                    "sessao_id",
                    "sessaoId",
                    "materiais",
                    "folder",
                    "arquivo",
                    "destino",
                    "pasta_destino",
                ]),
                f4_f5: false,
            },
            ComandoCurado {
                arquivo: "promocao_alvos.rs",
                modulo: "promocao_alvos",
                comando: "casca_livre_promover_conferir",
                obrigatorios: vec![
                    "estado: tauri::State<'_, crate::EstadoConfig>",
                    "webview: tauri::Webview",
                    "token: String",
                ],
                proibidos: proibidos(&[
                    "caminho",
                    "parent_dir",
                    "sessao_id",
                    "sessaoId",
                    "materiais",
                    "folder",
                    "arquivo",
                    "destino",
                    "pasta_destino",
                ]),
                f4_f5: false,
            },
            ComandoCurado {
                arquivo: "promocao_alvos.rs",
                modulo: "promocao_alvos",
                comando: "casca_livre_promover_devolver",
                obrigatorios: vec![
                    "estado: tauri::State<'_, crate::EstadoConfig>",
                    "webview: tauri::Webview",
                    "token: String",
                ],
                proibidos: proibidos(&[
                    "caminho",
                    "parent_dir",
                    "sessao_id",
                    "sessaoId",
                    "materiais",
                    "folder",
                    "arquivo",
                    "destino",
                    "pasta_destino",
                ]),
                f4_f5: false,
            },
            ComandoCurado {
                arquivo: "pacote.rs",
                modulo: "pacote",
                comando: "casca_pacote_preparar",
                obrigatorios: vec![
                    "estado: tauri::State<'_, crate::EstadoConfig>",
                    "concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>",
                    "webview: tauri::Webview",
                    "arquivo: String",
                    "pasta_destino: String",
                    "nome: String",
                ],
                proibidos: proibidos(&["caminho", "parent_dir", "sessao_id", "folder"]),
                f4_f5: true,
            },
            ComandoCurado {
                arquivo: "pacote.rs",
                modulo: "pacote",
                comando: "casca_pacote_importar",
                obrigatorios: vec![
                    "estado: tauri::State<'_, crate::EstadoConfig>",
                    "concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>",
                    "estado_pacote: tauri::State<'_, EstadoPacote>",
                    "webview: tauri::Webview",
                    "arquivo: String",
                    "pasta_destino: String",
                    "nome: String",
                ],
                proibidos: proibidos(&["caminho", "parent_dir", "sessao_id", "folder"]),
                f4_f5: true,
            },
            ComandoCurado {
                arquivo: "pacote.rs",
                modulo: "pacote",
                comando: "casca_pacote_exportar",
                obrigatorios: vec![
                    "estado: tauri::State<'_, crate::EstadoConfig>",
                    "concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>",
                    "webview: tauri::Webview",
                    "pasta_destino: String",
                    "nome_arquivo: String",
                    "curso_id: String",
                    "incluir_conversas: bool",
                ],
                proibidos: proibidos(&["caminho", "parent_dir", "sessao_id", "folder"]),
                f4_f5: true,
            },
            ComandoCurado {
                arquivo: "adocao.rs",
                modulo: "adocao",
                comando: "casca_adocao_ler_loja_pacote",
                obrigatorios: vec![
                    "estado_pacote: tauri::State<'_, EstadoPacote>",
                    "webview: tauri::Webview",
                    "import_id: String",
                    "nome: String",
                ],
                proibidos: proibidos(&[
                    "destino",
                    "destino_dir",
                    "caminho",
                    "parent_dir",
                    "importId",
                ]),
                f4_f5: true,
            },
            ComandoCurado {
                arquivo: "adocao.rs",
                modulo: "adocao",
                comando: "casca_adocao_conversa_dentro",
                obrigatorios: vec![
                    "estado_pacote: tauri::State<'_, EstadoPacote>",
                    "webview: tauri::Webview",
                    "import_id: String",
                    "arquivo: String",
                ],
                proibidos: proibidos(&[
                    "destino",
                    "destino_dir",
                    "caminho",
                    "parent_dir",
                    "importId",
                ]),
                f4_f5: true,
            },
            ComandoCurado {
                arquivo: "adocao.rs",
                modulo: "adocao",
                comando: "casca_adocao_ler_conversa_pacote",
                obrigatorios: vec![
                    "estado_pacote: tauri::State<'_, EstadoPacote>",
                    "webview: tauri::Webview",
                    "import_id: String",
                    "arquivo: String",
                ],
                proibidos: proibidos(&[
                    "destino",
                    "destino_dir",
                    "caminho",
                    "parent_dir",
                    "importId",
                ]),
                f4_f5: true,
            },
            ComandoCurado {
                arquivo: "copia.rs",
                modulo: "copia",
                comando: "casca_copia_config_gravar",
                obrigatorios: vec![
                    "webview: tauri::Webview",
                    "concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>",
                    "runtime: String",
                    "texto: String",
                ],
                proibidos: proibidos_com(
                    &[
                        "destino",
                        "pasta_destino",
                        "caminho",
                        "parent_dir",
                        "arquivo",
                        "token",
                        "sessao_id",
                    ],
                    false,
                ),
                f4_f5: true,
            },
            ComandoCurado {
                arquivo: "relato.rs",
                modulo: "relato",
                comando: "casca_relato_fatos",
                obrigatorios: vec!["webview: tauri::Webview"],
                proibidos: proibidos(&["caminho", "parent_dir", "arquivo"]),
                f4_f5: false,
            },
            ComandoCurado {
                arquivo: "relato.rs",
                modulo: "relato",
                comando: "casca_relato_abrir",
                obrigatorios: vec!["webview: tauri::Webview", "consulta: String"],
                proibidos: proibidos(&["url", "endereco", "repo", "caminho", "arquivo"]),
                f4_f5: false,
            },
        ]
    }

    fn normalizar_espacos(texto: &str) -> String {
        texto.split_whitespace().collect::<Vec<_>>().join(" ")
    }

    fn contem_identificador(texto: &str, token: &str) -> bool {
        let bytes = texto.as_bytes();
        let token_bytes = token.as_bytes();
        if token_bytes.is_empty() || token_bytes.len() > bytes.len() {
            return false;
        }
        let ident = |byte: u8| byte.is_ascii_alphanumeric() || byte == b'_';
        let mut indice = 0;
        while indice + token_bytes.len() <= bytes.len() {
            if &bytes[indice..indice + token_bytes.len()] == token_bytes {
                let antes_ok = indice == 0 || !ident(bytes[indice - 1]);
                let depois = indice + token_bytes.len();
                let depois_ok = depois == bytes.len() || !ident(bytes[depois]);
                if antes_ok && depois_ok {
                    return true;
                }
            }
            indice += 1;
        }
        false
    }

    /// Fim da chave que abre em `abre`, pulando strings e comentários (chaves
    /// em literais como `"}"` não fecham o corpo).
    fn indice_da_chave_final(fonte: &str, abre: usize) -> Result<usize, String> {
        let bytes = fonte.as_bytes();
        let mut profundidade = 0usize;
        let mut indice = abre;
        while indice < bytes.len() {
            let byte = bytes[indice];
            let proximo = bytes.get(indice + 1).copied();
            if byte == b'/' && proximo == Some(b'/') {
                indice += 2;
                while indice < bytes.len() && bytes[indice] != b'\n' {
                    indice += 1;
                }
                continue;
            }
            if byte == b'/' && proximo == Some(b'*') {
                indice += 2;
                while indice + 1 < bytes.len()
                    && !(bytes[indice] == b'*' && bytes[indice + 1] == b'/')
                {
                    indice += 1;
                }
                indice = (indice + 2).min(bytes.len());
                continue;
            }
            if byte == b'"' {
                indice += 1;
                while indice < bytes.len() {
                    match bytes[indice] {
                        b'\\' => indice += 2,
                        b'"' => {
                            indice += 1;
                            break;
                        }
                        _ => indice += 1,
                    }
                }
                continue;
            }
            if byte == b'\'' {
                if let Some(fim) = fim_de_char_literal(bytes, indice) {
                    indice = fim + 1;
                    continue;
                }
                indice += 1;
                continue;
            }
            if byte == b'{' {
                profundidade += 1;
            } else if byte == b'}' {
                profundidade -= 1;
                if profundidade == 0 {
                    return Ok(indice);
                }
            }
            indice += 1;
        }
        Err("corpo sem chave de fechamento".to_string())
    }

    fn fim_de_char_literal(bytes: &[u8], abre: usize) -> Option<usize> {
        if abre + 2 >= bytes.len() {
            return None;
        }
        if bytes[abre + 1] == b'\\' {
            let mut indice = abre + 2;
            while indice < bytes.len() && indice < abre + 12 {
                if bytes[indice] == b'\'' {
                    return Some(indice);
                }
                indice += 1;
            }
            return None;
        }
        if bytes[abre + 2] == b'\'' && bytes[abre + 1] != b'\'' && bytes[abre + 1] != b'\\' {
            return Some(abre + 2);
        }
        None
    }

    fn encontrar_comando<'a>(
        fonte: &'a str,
        comando: &str,
    ) -> Result<(&'a str, &'a str), String> {
        let marca = format!("pub fn {comando}(");
        let inicio = fonte
            .find(&marca)
            .ok_or_else(|| format!("{comando}: comando ausente no fonte"))?;
        let abre_parentese = inicio + marca.len() - 1;
        let bytes = fonte.as_bytes();
        let mut profundidade = 0usize;
        let mut fecha_parentese = None;
        let mut indice = abre_parentese;
        while indice < bytes.len() {
            match bytes[indice] {
                b'(' => profundidade += 1,
                b')' => {
                    profundidade -= 1;
                    if profundidade == 0 {
                        fecha_parentese = Some(indice);
                        break;
                    }
                }
                _ => {}
            }
            indice += 1;
        }
        let fecha_parentese = fecha_parentese
            .ok_or_else(|| format!("{comando}: assinatura sem fechamento de parênteses"))?;
        let assinatura = &fonte[inicio..=fecha_parentese];
        let abre_corpo = fonte[fecha_parentese + 1..]
            .find('{')
            .map(|posicao| fecha_parentese + 1 + posicao)
            .ok_or_else(|| format!("{comando}: assinatura sem corpo"))?;
        let fecha_corpo = indice_da_chave_final(fonte, abre_corpo)?;
        Ok((assinatura, &fonte[abre_corpo + 1..fecha_corpo]))
    }

    fn parametros_da_assinatura(assinatura: &str) -> Vec<&str> {
        let (Some(abre), Some(fecha)) = (assinatura.find('('), assinatura.rfind(')')) else {
            return Vec::new();
        };
        if fecha <= abre {
            return Vec::new();
        }
        let dentro = &assinatura[abre + 1..fecha];
        let mut partes: Vec<&str> = Vec::new();
        let mut inicio = 0usize;
        let mut profundidade = 0i32;
        for (indice, caractere) in dentro.char_indices() {
            match caractere {
                '<' | '(' | '[' | '{' => profundidade += 1,
                '>' | ')' | ']' | '}' => profundidade -= 1,
                ',' if profundidade == 0 => {
                    partes.push(&dentro[inicio..indice]);
                    inicio = indice + 1;
                }
                _ => {}
            }
        }
        partes.push(&dentro[inicio..]);
        partes
            .into_iter()
            .filter_map(|parte| {
                let parte = parte.trim();
                if parte.is_empty() {
                    return None;
                }
                let nome = parte.split(':').next()?.trim();
                Some(nome.strip_prefix("mut ").unwrap_or(nome).trim())
            })
            .collect()
    }

    fn pular_espacos_e_comentarios(texto: &str) -> &str {
        let mut resto = texto;
        loop {
            let antes = resto;
            resto = resto.trim_start();
            if let Some(sem_linha) = resto.strip_prefix("//") {
                resto = sem_linha
                    .split_once('\n')
                    .map(|(_, depois)| depois)
                    .unwrap_or("");
                continue;
            }
            if let Some(sem_bloco) = resto.strip_prefix("/*") {
                resto = sem_bloco
                    .split_once("*/")
                    .map(|(_, depois)| depois)
                    .unwrap_or("");
                continue;
            }
            if resto.len() == antes.len() {
                return resto;
            }
        }
    }

    fn resumir(texto: &str) -> String {
        texto.chars().take(80).collect::<String>().replace('\n', " ")
    }

    fn validar_guarda_primeira(corpo: &str, comando: &str) -> Result<(), String> {
        let inicio = pular_espacos_e_comentarios(corpo);
        let guarda_literal =
            format!("crate::remetente::garantir_remetente(&webview, \"{comando}\")?;");
        if inicio.starts_with(&guarda_literal) {
            return Ok(());
        }
        let guarda_variavel = "crate::remetente::garantir_remetente(&webview, comando)?;";
        let let_comando = format!("let comando = \"{comando}\";");
        if let Some(depois) = inicio.strip_prefix(&let_comando) {
            let depois = pular_espacos_e_comentarios(depois);
            if depois.starts_with(guarda_variavel) {
                return Ok(());
            }
            return Err(format!(
                "{comando}: garantir_remetente não é a instrução seguinte a `let comando`; veio: {}",
                resumir(depois)
            ));
        }
        Err(format!(
            "{comando}: garantir_remetente não é a primeira instrução; corpo começa com: {}",
            resumir(inicio)
        ))
    }

    fn validar_fonte(
        fonte: &str,
        comando: &str,
        obrigatorios: &[&str],
        proibidos: &[&str],
    ) -> Result<(), String> {
        let (assinatura, corpo) = encontrar_comando(fonte, comando)?;
        let parametros = parametros_da_assinatura(assinatura);
        if !parametros.iter().any(|parametro| *parametro == "webview") {
            return Err(format!(
                "{comando}: assinatura sem webview: {}",
                normalizar_espacos(assinatura)
            ));
        }
        for proibido in proibidos {
            if parametros.iter().any(|parametro| parametro == proibido)
                || contem_identificador(assinatura, proibido)
            {
                return Err(format!(
                    "{comando}: assinatura aceita parâmetro/campo proibido {proibido}: {}",
                    normalizar_espacos(assinatura)
                ));
            }
        }
        let assinatura_normalizada = normalizar_espacos(assinatura);
        let mut nomes_obrigatorios: Vec<&str> = Vec::new();
        for obrigatorio in obrigatorios {
            let obrigatorio_normalizado = normalizar_espacos(obrigatorio);
            if !assinatura_normalizada.contains(&obrigatorio_normalizado) {
                return Err(format!(
                    "{comando}: assinatura sem {obrigatorio}: {assinatura_normalizada}"
                ));
            }
            let nome = obrigatorio.split(':').next().unwrap_or("").trim();
            if !parametros.iter().any(|parametro| *parametro == nome) {
                return Err(format!(
                    "{comando}: assinatura sem parâmetro {nome}: {assinatura_normalizada}"
                ));
            }
            nomes_obrigatorios.push(nome);
        }
        nomes_obrigatorios.push("webview");
        for parametro in &parametros {
            if !nomes_obrigatorios.contains(parametro) {
                return Err(format!(
                    "{comando}: parâmetro {parametro} fora do contrato curado: {assinatura_normalizada}"
                ));
            }
        }
        validar_guarda_primeira(corpo, comando)
    }

    fn validar_comando_por_nome(comando: &str) -> Result<(), String> {
        let curado = comandos_curados()
            .into_iter()
            .find(|item| item.comando == comando)
            .ok_or_else(|| format!("comando fora da tabela curada: {comando}"))?;
        let fonte = fonte_do_modulo(curado.arquivo);
        validar_fonte(
            fonte,
            curado.comando,
            &curado.obrigatorios,
            &curado.proibidos,
        )
    }

    fn validar_grupo(f4_f5: bool) -> Result<usize, String> {
        let mut total = 0usize;
        for curado in comandos_curados()
            .into_iter()
            .filter(|item| item.f4_f5 == f4_f5)
        {
            let fonte = fonte_do_modulo(curado.arquivo);
            validar_fonte(
                fonte,
                curado.comando,
                &curado.obrigatorios,
                &curado.proibidos,
            )?;
            total += 1;
        }
        Ok(total)
    }

    #[test]
    fn tabela_curada_cobre_os_27_comandos_e_lib_registra_todos() {
        let comandos = comandos_curados();
        assert_eq!(comandos.len(), 27, "tabela deve listar os 27 comandos curados");
        let mut nomes: Vec<&str> = comandos.iter().map(|item| item.comando).collect();
        nomes.sort_unstable();
        nomes.dedup();
        assert_eq!(nomes.len(), 27, "nomes de comando duplicados na tabela");
        assert_eq!(
            comandos.iter().filter(|item| item.f4_f5).count(),
            7,
            "F4/F5 cobrem pacote (3), adoção (3) e casca_copia_config_gravar"
        );
        let lib = include_str!("lib.rs");
        for curado in &comandos {
            let registro = format!("{}::{},", curado.modulo, curado.comando);
            assert!(
                lib.contains(&registro),
                "lib.rs sem registro do comando curado: {registro}"
            );
        }
    }

    #[test]
    fn comandos_curados_das_f1_f2_f3_f6_chamam_guarda_primeiro_e_sem_parametros_livres() {
        let total = validar_grupo(false).expect("contrato curado F1/F2/F3/F6 inválido");
        assert_eq!(total, 20, "tabela F1/F2/F3/F6 e do relato deve cobrir 20 comandos");
    }

    #[test]
    fn gravar_o_estado_e_confirmar_o_fechamento_sao_so_da_principal() {
        /* Na raiz da crate o `#[tauri::command]` não aceita `pub`. */
        let fonte = include_str!("lib.rs").replace("\nfn casca_", "\npub fn casca_");
        let app = ["app: tauri::AppHandle", "webview: tauri::Webview"];
        let gravar = [app[0], app[1], "concessoes: State<'_, concessoes::EstadoConcessoes>", "estado_json: String"];
        for (comando, assinatura) in [("casca_gravar_estado", &gravar[..]), ("casca_fechar_janela", &app[..])] {
            validar_fonte(&fonte, comando, assinatura, &[])
                .unwrap_or_else(|erro| panic!("{erro}"));
            assert!(remetente_permitido("mesa-sidechat", "tauri://localhost/casca.html", comando).is_err());
        }
    }

    #[test]
    fn comandos_curados_das_f4_f5_chamam_guarda_primeiro_e_sem_parametros_livres() {
        let fontes_f4_f5 = ["pacote.rs", "adocao.rs", "copia.rs"];
        let integrados = fontes_f4_f5
            .iter()
            .any(|arquivo| fonte_do_modulo(arquivo).contains("garantir_remetente"));
        let comandos: Vec<ComandoCurado> = comandos_curados()
            .into_iter()
            .filter(|item| item.f4_f5)
            .collect();
        assert_eq!(comandos.len(), 7);
        if !integrados {
            // A base d212e37d (F6b) antecede F4/F5 no trem IPC (branches
            // t3/ipc-f4-pacote e t3/ipc-f5-adocao). Enquanto elas não estão
            // na base, confirma que o contrato legado continua inteiro (sem
            // integração parcial); com F4/F5 no topo do trem, a mesma tabela
            // valida os sete comandos sem pular nada.
            for curado in &comandos {
                let fonte = fonte_do_modulo(curado.arquivo);
                let (assinatura, _) = encontrar_comando(fonte, curado.comando)
                    .unwrap_or_else(|erro| panic!("{erro}"));
                assert!(
                    !assinatura.contains("webview"),
                    "{}: contrato F4/F5 parcialmente presente; validar em vez de pular: {}",
                    curado.comando,
                    normalizar_espacos(assinatura)
                );
            }
            return;
        }
        for curado in &comandos {
            let fonte = fonte_do_modulo(curado.arquivo);
            validar_fonte(
                fonte,
                curado.comando,
                &curado.obrigatorios,
                &curado.proibidos,
            )
            .unwrap_or_else(|erro| panic!("{erro}"));
        }
    }

    fn comando_sintetico(parametros: &str, corpo: &str) -> String {
        format!(
            "#[tauri::command]\npub fn casca_exemplo({parametros}) -> Result<(), String> {{\n{corpo}\n}}\n"
        )
    }

    #[test]
    fn validador_estrutural_reprova_comando_sem_guarda_ou_fora_de_primeiro() {
        let obrigatorios = [
            "estado: tauri::State<'_, crate::EstadoConfig>",
            "webview: tauri::Webview",
            "token: String",
        ];
        let proibidos = [
            "dir_casca",
            "dirCasca",
            "dir_curso",
            "plano",
            "parent_dir",
            "materiais_dir",
            "stagingPath",
        ];
        let parametros = "estado: tauri::State<'_, crate::EstadoConfig>, webview: tauri::Webview, token: String";
        let corpo_variavel = "    let comando = \"casca_exemplo\";\n    crate::remetente::garantir_remetente(&webview, comando)?;\n    if token.is_empty() { return Err(\"}\".to_string()); }\n    Ok(())";
        let fonte_valida = comando_sintetico(parametros, corpo_variavel);
        assert!(
            validar_fonte(&fonte_valida, "casca_exemplo", &obrigatorios, &proibidos).is_ok(),
            "comando sintético curado deve passar"
        );
        let fonte_literal = comando_sintetico(
            parametros,
            "    crate::remetente::garantir_remetente(&webview, \"casca_exemplo\")?;\n    Ok(())",
        );
        assert!(validar_fonte(&fonte_literal, "casca_exemplo", &obrigatorios, &proibidos).is_ok());
        let fonte_com_comentario = comando_sintetico(
            parametros,
            "    // guarda primeiro\n    crate::remetente::garantir_remetente(&webview, \"casca_exemplo\")?;\n    Ok(())",
        );
        assert!(validar_fonte(&fonte_com_comentario, "casca_exemplo", &obrigatorios, &proibidos).is_ok());
        for (rotulo, corpo) in [
            ("sem guarda", "    Ok(())"),
            (
                "depois do estado",
                "    let _ = &estado;\n    crate::remetente::garantir_remetente(&webview, comando)?;\n    Ok(())",
            ),
            (
                "depois de disco",
                "    let _ = std::fs::metadata(\".\");\n    crate::remetente::garantir_remetente(&webview, comando)?;\n    Ok(())",
            ),
            (
                "let comando errado",
                "    let comando = \"outro\";\n    crate::remetente::garantir_remetente(&webview, comando)?;\n    Ok(())",
            ),
            (
                "literal errado",
                "    crate::remetente::garantir_remetente(&webview, \"outro\")?;\n    Ok(())",
            ),
            (
                "outra instrucao depois de let comando",
                "    let comando = \"casca_exemplo\";\n    let _ = &estado;\n    crate::remetente::garantir_remetente(&webview, comando)?;\n    Ok(())",
            ),
        ] {
            let fonte = comando_sintetico(parametros, corpo);
            let erro = validar_fonte(&fonte, "casca_exemplo", &obrigatorios, &proibidos)
                .expect_err(rotulo);
            assert!(
                erro.contains("casca_exemplo"),
                "{rotulo}: erro sem comando: {erro}"
            );
            assert!(
                erro.contains("primeira instrução") || erro.contains("instrução seguinte"),
                "{rotulo}: erro sem ordem da guarda: {erro}"
            );
        }
    }

    #[test]
    fn validador_reprova_parametro_proibido_ausente_ou_fora_do_contrato() {
        let obrigatorios = [
            "estado: tauri::State<'_, crate::EstadoConfig>",
            "webview: tauri::Webview",
            "token: String",
        ];
        let proibidos = [
            "dir_casca",
            "dirCasca",
            "dir_curso",
            "plano",
            "parent_dir",
            "materiais_dir",
            "stagingPath",
        ];
        let parametros = "estado: tauri::State<'_, crate::EstadoConfig>, webview: tauri::Webview, token: String";
        let corpo = "    crate::remetente::garantir_remetente(&webview, \"casca_exemplo\")?;\n    Ok(())";
        assert!(validar_fonte(
            &comando_sintetico(parametros, corpo),
            "casca_exemplo",
            &obrigatorios,
            &proibidos
        )
        .is_ok());
        for proibido in [
            "dir_casca: String",
            "dirCasca: String",
            "dir_curso: String",
            "plano: String",
            "parent_dir: String",
            "materiais_dir: String",
            "stagingPath: String",
        ] {
            let fonte = comando_sintetico(&format!("{parametros}, {proibido}"), corpo);
            let erro = validar_fonte(&fonte, "casca_exemplo", &obrigatorios, &proibidos)
                .expect_err(proibido);
            assert!(
                erro.contains("proibido"),
                "{proibido}: esperado erro de proibido: {erro}"
            );
        }
        for (params, esperado) in [
            (
                "estado: tauri::State<'_, crate::EstadoConfig>, token: String",
                "webview",
            ),
            (
                "estado: tauri::State<'_, crate::EstadoConfig>, webview: tauri::Webview",
                "token",
            ),
            (
                "webview: tauri::Webview, token: String",
                "estado",
            ),
        ] {
            let fonte = comando_sintetico(params, corpo);
            let erro = validar_fonte(&fonte, "casca_exemplo", &obrigatorios, &proibidos)
                .expect_err(esperado);
            assert!(
                erro.contains(esperado),
                "{esperado}: erro inesperado: {erro}"
            );
        }
        let fonte_extra = comando_sintetico(&format!("{parametros}, extra: String"), corpo);
        let erro = validar_fonte(&fonte_extra, "casca_exemplo", &obrigatorios, &proibidos)
            .expect_err("extra");
        assert!(
            erro.contains("fora do contrato curado"),
            "parâmetro extra deve reprovar: {erro}"
        );
        assert_eq!(
            parametros_da_assinatura(
                "pub fn casca_exemplo(estado: tauri::State<'_, crate::EstadoConfig>, webview: tauri::Webview, token: String)"
            ),
            vec!["estado", "webview", "token"],
            "vírgula dentro de genérico não separa parâmetros"
        );
    }

    #[test]
    fn casca_primeira_preparar_aplica_garantir_remetente_antes_de_preparar() {
        validar_comando_por_nome("casca_primeira_preparar")
            .unwrap_or_else(|erro| panic!("{erro}"));
        let fonte = include_str!("config.rs");
        let (_, corpo) =
            encontrar_comando(fonte, "casca_primeira_preparar").expect("comando presente");
        assert!(
            corpo.contains("preparar_pasta("),
            "casca_primeira_preparar deve delegar a preparar_pasta: {corpo}"
        );
    }

    #[test]
    fn comandos_da_f2_chamam_guarda_e_nao_recebem_caminho_livre() {
        for comando in [
            "casca_curso_material_gravar",
            "casca_curso_material_apagar",
            "casca_livre_material_copiar",
        ] {
            validar_comando_por_nome(comando).unwrap_or_else(|erro| panic!("{erro}"));
        }
    }

    #[test]
    fn comandos_da_f3_diario_chamam_guarda_e_nao_recebem_caminho_livre() {
        let diario = include_str!("promocao_diario.rs");
        let promocao = include_str!("promocao.rs");
        for comando in [
            "casca_livre_diario_abrir",
            "casca_livre_diario_marcar",
            "casca_livre_diario_restaurar",
            "casca_livre_diario_concluir",
            "casca_livre_diarios_listar",
        ] {
            let inicio = diario
                .find(&format!("pub fn {comando}("))
                .unwrap_or_else(|| panic!("comando {comando} ausente em promocao_diario.rs"));
            let assinatura_fim = diario[inicio..]
                .find('{')
                .map(|i| inicio + i)
                .unwrap_or(diario.len());
            let assinatura = &diario[inicio..assinatura_fim];
            for proibido in ["dir_casca", "dirCasca", "caminho", "ArquivoDiario", "plano"] {
                assert!(
                    !assinatura.contains(proibido),
                    "{comando}: assinatura ainda aceita {proibido}: {assinatura}"
                );
            }
            for obrigatorio in ["estado: tauri::State", "webview: tauri::Webview"] {
                assert!(
                    assinatura.contains(obrigatorio),
                    "{comando}: assinatura sem {obrigatorio}: {assinatura}"
                );
            }
            if comando == "casca_livre_diario_abrir" {
                assert!(
                    assinatura.contains("token: String") && assinatura.contains("arquivos: Vec<RotuloDiario>"),
                    "{comando}: esperado token e Vec<RotuloDiario>: {assinatura}"
                );
            } else if comando == "casca_livre_diarios_listar" {
                assert!(
                    !assinatura.contains("token"),
                    "{comando}: listar não recebe token: {assinatura}"
                );
            } else {
                assert!(
                    assinatura.contains("token: String"),
                    "{comando}: assinatura sem token: {assinatura}"
                );
            }
            let corpo_fim = diario[inicio..]
                .find("\n}\n")
                .map(|i| inicio + i)
                .unwrap_or(diario.len());
            let corpo = &diario[inicio..corpo_fim];
            let pos_guarda = corpo
                .find("garantir_remetente(&webview, comando)")
                .unwrap_or_else(|| panic!("{comando}: não chama garantir_remetente: {corpo}"));
            let pos_estado = corpo
                .find("casca_dir_do_estado(&estado, comando)")
                .unwrap_or_else(|| panic!("{comando}: não lê o diretório do estado do host: {corpo}"));
            assert!(
                pos_guarda < pos_estado,
                "{comando}: a guarda de remetente deve vir antes do estado/leitura de disco: {corpo}"
            );
        }
        let inicio = promocao
            .find("pub struct RotuloDiario")
            .expect("RotuloDiario presente em promocao.rs");
        let fim = promocao[inicio..].find('}').map(|i| inicio + i).unwrap_or(promocao.len());
        let campos = &promocao[inicio..fim];
        assert!(campos.contains("pub rotulo: String"), "{campos}");
        assert!(!campos.contains("caminho"), "RotuloDiario não pode carregar caminho: {campos}");
        assert!(!promocao.contains("ArquivoDiario"), "ArquivoDiario antigo deveria ter saído");
    }

    /// Recorta só a lista de parâmetros da assinatura do comando, entre o
    /// parêntese de abertura e o de fechamento correspondente.
    fn parametros_do_comando<'a>(fonte: &'a str, comando: &str) -> &'a str {
        let inicio = fonte
            .find(&format!("pub fn {comando}("))
            .unwrap_or_else(|| panic!("comando {comando} ausente"));
        let abre = fonte[inicio..]
            .find('(')
            .map(|i| inicio + i)
            .unwrap_or_else(|| panic!("comando {comando} sem parêntese de abertura"));
        let mut profundidade = 0usize;
        let mut fim = None;
        for (deslocamento, caractere) in fonte[abre..].char_indices() {
            match caractere {
                '(' => profundidade += 1,
                ')' => {
                    profundidade -= 1;
                    if profundidade == 0 {
                        fim = Some(abre + deslocamento);
                        break;
                    }
                }
                _ => {}
            }
        }
        let fim = fim.unwrap_or_else(|| panic!("comando {comando} sem parêntese de fechamento"));
        &fonte[abre + 1..fim]
    }

    #[test]
    fn comandos_da_f4_chamam_guarda_e_nao_recebem_campos_livres_antigos() {
        let pacote = include_str!("pacote.rs");
        for (comando, proibidos, esperados) in [
            (
                "casca_pacote_preparar",
                vec!["runtime", "materiais_dir", "estudo_dir", "curso_nome"],
                vec!["estado", "concessoes", "arquivo", "pasta_destino", "nome"],
            ),
            (
                "casca_pacote_importar",
                vec!["runtime", "materiais_dir", "estudo_dir", "curso_nome"],
                vec!["estado", "concessoes", "estado_pacote", "arquivo", "pasta_destino", "nome"],
            ),
            (
                "casca_pacote_exportar",
                vec!["runtime", "materiais_dir", "estudo_dir", "curso_nome"],
                vec!["estado", "concessoes", "pasta_destino", "nome_arquivo", "curso_id", "incluir_conversas"],
            ),
        ] {
            let inicio = pacote
                .find(&format!("pub fn {comando}("))
                .unwrap_or_else(|| panic!("comando {comando} ausente em pacote.rs"));
            let assinatura_fim = pacote[inicio..]
                .find('{')
                .map(|i| inicio + i)
                .unwrap_or(pacote.len());
            let assinatura = &pacote[inicio..assinatura_fim];
            assert!(assinatura.contains("webview"), "{comando}: sem webview: {assinatura}");
            for campo in &proibidos {
                assert!(
                    !assinatura.contains(*campo),
                    "{comando}: assinatura ainda aceita campo livre {campo}: {assinatura}"
                );
            }
            for campo in &esperados {
                assert!(
                    assinatura.contains(&format!("{campo}:")),
                    "{comando}: assinatura sem {campo}: {assinatura}"
                );
            }
            let corpo_fim = pacote[inicio..]
                .find('}')
                .map(|i| inicio + i)
                .unwrap_or(pacote.len());
            let corpo = &pacote[inicio..corpo_fim];
            assert!(
                corpo.contains(&format!("garantir_remetente(&webview, \"{comando}\")")),
                "{comando}: não chama garantir_remetente como primeira guarda"
            );
        }
        let copia = include_str!("copia.rs");
        let inicio = copia
            .find("pub fn casca_copia_config_gravar(")
            .expect("comando casca_copia_config_gravar presente em copia.rs");
        let assinatura_fim = copia[inicio..]
            .find('{')
            .map(|i| inicio + i)
            .unwrap_or(copia.len());
        let assinatura = &copia[inicio..assinatura_fim];
        assert!(assinatura.contains("webview") && assinatura.contains("concessoes"));
        assert!(assinatura.contains("runtime") && assinatura.contains("texto"));
        let corpo_fim = copia[inicio..]
            .find('}')
            .map(|i| inicio + i)
            .unwrap_or(copia.len());
        let corpo = &copia[inicio..corpo_fim];
        assert!(
            corpo.contains("garantir_remetente(&webview, \"casca_copia_config_gravar\")"),
            "casca_copia_config_gravar sem guarda de remetente"
        );
    }

    #[test]
    fn comandos_da_f5_chamam_guarda_como_primeira_instrucao_e_nao_recebem_destino_livre() {
        let adocao = include_str!("adocao.rs");
        for (comando, campo_extra) in [
            ("casca_adocao_ler_loja_pacote", "nome"),
            ("casca_adocao_conversa_dentro", "arquivo"),
            ("casca_adocao_ler_conversa_pacote", "arquivo"),
        ] {
            let inicio = adocao
                .find(&format!("pub fn {comando}("))
                .unwrap_or_else(|| panic!("comando {comando} ausente em adocao.rs"));
            let assinatura_fim = adocao[inicio..]
                .find('{')
                .map(|i| inicio + i)
                .unwrap_or(adocao.len());
            let assinatura = &adocao[inicio..assinatura_fim];
            assert!(
                assinatura.contains("estado_pacote: tauri::State<'_, EstadoPacote>"),
                "{comando}: sem EstadoPacote do host: {assinatura}"
            );
            assert!(assinatura.contains("webview"), "{comando}: sem webview: {assinatura}");
            assert!(assinatura.contains("import_id: String"), "{comando}: sem import_id: {assinatura}");
            assert!(
                assinatura.contains(&format!("{campo_extra}: String")),
                "{comando}: sem {campo_extra}: {assinatura}"
            );
            assert!(
                !assinatura.contains("destino"),
                "{comando}: assinatura ainda aceita destino livre: {assinatura}"
            );
            let abre = inicio
                + adocao[inicio..]
                    .find('{')
                    .expect("corpo do comando sem chave");
            let guarda = format!("crate::remetente::garantir_remetente(&webview, \"{comando}\")?;");
            let pos_guarda = adocao[abre + 1..]
                .find(&guarda)
                .map(|i| abre + 1 + i)
                .unwrap_or_else(|| panic!("{comando}: sem {guarda}"));
            let antes_da_guarda = &adocao[abre + 1..pos_guarda];
            assert!(
                antes_da_guarda.trim().is_empty(),
                "{comando}: a guarda de remetente deve ser a primeira instrução; veio antes: {antes_da_guarda:?}"
            );
        }
        for (funcao, esperados) in [
            ("ler_loja_pacote", vec!["estado_pacote: &EstadoPacote", "import_id: &str", "nome: &str"]),
            ("conversa_dentro", vec!["estado_pacote: &EstadoPacote", "import_id: &str", "arquivo: &str"]),
            ("ler_conversa_pacote", vec!["estado_pacote: &EstadoPacote", "import_id: &str", "arquivo: &str"]),
        ] {
            let inicio = adocao
                .find(&format!("pub(crate) fn {funcao}("))
                .unwrap_or_else(|| panic!("núcleo {funcao} ausente em adocao.rs"));
            let assinatura_fim = adocao[inicio..]
                .find('{')
                .map(|i| inicio + i)
                .unwrap_or(adocao.len());
            let assinatura = &adocao[inicio..assinatura_fim];
            assert!(
                !assinatura.contains("destino: &str"),
                "{funcao}: núcleo ainda aceita destino livre: {assinatura}"
            );
            for esperado in esperados {
                assert!(
                    assinatura.contains(esperado),
                    "{funcao}: assinatura sem {esperado}: {assinatura}"
                );
            }
        }
    }

    #[test]
    fn comandos_da_f6a_promocao_chamam_guarda_primeiro_e_nao_recebem_plano_ou_caminho_livre() {
        let promocao = include_str!("promocao.rs");
        let alvos = include_str!("promocao_alvos.rs");
        let lib = include_str!("lib.rs");
        let comandos = [
            (promocao, "promocao.rs", "casca_livre_promover_preparar", "preparar_em"),
            (promocao, "promocao.rs", "casca_livre_promover_plano", "plano_em"),
            (promocao, "promocao.rs", "casca_livre_promover_commit", "commit_em"),
            (promocao, "promocao.rs", "casca_livre_promover_desfazer", "desfazer_em"),
            (promocao, "promocao.rs", "casca_livre_promover_esquecer", "esquecer_em"),
            (promocao, "promocao.rs", "casca_livre_promover_legado", "legado_em"),
            (alvos, "promocao_alvos.rs", "casca_livre_promover_conferir", "conferir_em"),
            (alvos, "promocao_alvos.rs", "casca_livre_promover_devolver", "devolver_em"),
        ];
        for (fonte, arquivo, comando, nucleo) in comandos {
            let inicio = fonte
                .find(&format!("pub fn {comando}("))
                .unwrap_or_else(|| panic!("{arquivo}: comando {comando} ausente"));
            let corpo_inicio = fonte[inicio..]
                .find('{')
                .map(|i| inicio + i)
                .unwrap_or_else(|| panic!("{arquivo}: {comando} sem corpo"));
            let assinatura = &fonte[inicio..corpo_inicio];
            let parametros = parametros_do_comando(fonte, comando);
            assert!(
                !parametros.contains(&format!("pub fn {comando}")),
                "{comando}: recorte de parâmetros inclui o nome da função: {parametros}"
            );
            for obrigatorio in [
                "estado: tauri::State<'_, crate::EstadoConfig>",
                "webview: tauri::Webview",
                "token: String",
            ] {
                if comando == "casca_livre_promover_preparar" {
                    continue;
                }
                assert!(
                    parametros.contains(obrigatorio),
                    "{comando}: assinatura sem {obrigatorio}: {assinatura}"
                );
            }
            if comando == "casca_livre_promover_preparar" {
                for obrigatorio in [
                    "estado: tauri::State<'_, crate::EstadoConfig>",
                    "concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>",
                    "webview: tauri::Webview",
                    "sessao_id: String",
                    "parent_dir: String",
                    "nome_pasta_base: String",
                    "materiais: Vec<MaterialPlano>",
                ] {
                    assert!(
                        parametros.contains(obrigatorio),
                        "{comando}: assinatura sem {obrigatorio}: {assinatura}"
                    );
                }
                for proibido in [
                    "dir_casca",
                    "dirCasca",
                    "dir_curso",
                    "caminho",
                    "token",
                    "plano",
                    "staging_path",
                    "materiais_dir",
                    "estudo_dir",
                ] {
                    assert!(
                        !parametros.contains(proibido),
                        "{comando}: assinatura aceita {proibido}: {parametros}"
                    );
                }
            } else {
                for proibido in [
                    "dir_casca",
                    "dirCasca",
                    "dir_curso",
                    "caminho",
                    "plano",
                    "parent_dir",
                    "parentDir",
                    "sessao_id",
                    "sessaoId",
                    "staging",
                    "materiais",
                    "folder",
                    "materiais_dir",
                    "estudo_dir",
                ] {
                    assert!(
                        !parametros.contains(proibido),
                        "{comando}: assinatura aceita {proibido}: {parametros}"
                    );
                }
            }
            let pos_guarda = fonte[corpo_inicio..]
                .find("crate::remetente::garantir_remetente(&webview, comando)?;")
                .map(|i| corpo_inicio + i)
                .unwrap_or_else(|| panic!("{comando}: não chama garantir_remetente"));
            let prefixo = fonte[corpo_inicio + 1..pos_guarda].trim();
            assert_eq!(
                prefixo,
                format!("let comando = \"{comando}\";"),
                "{comando}: a guarda de remetente deve ser a primeira instrução depois de `let comando`"
            );
            let pos_estado = fonte[corpo_inicio..]
                .find("crate::casca_dir_do_estado(&estado, comando)?;")
                .map(|i| corpo_inicio + i)
                .unwrap_or_else(|| panic!("{comando}: não lê o diretório do estado do host"));
            assert!(
                pos_guarda < pos_estado,
                "{comando}: a guarda deve vir antes do estado/leitura de disco"
            );
            let pos_nucleo = fonte[corpo_inicio..]
                .find(&format!("{nucleo}("))
                .map(|i| corpo_inicio + i)
                .unwrap_or_else(|| panic!("{comando}: não chama o núcleo {nucleo}"));
            assert!(
                pos_estado < pos_nucleo,
                "{comando}: núcleo {nucleo} deve receber o diretório derivado do estado"
            );
        }
        // O recorte por parênteses olha só os parâmetros: o nome da função
        // `casca_livre_promover_plano` não reprova, mas um parâmetro `plano`
        // real continua sendo pego.
        let sintetica = "pub fn casca_livre_promover_plano(\
            estado: tauri::State<'_, crate::EstadoConfig>, \
            webview: tauri::Webview, token: String) -> Result<(), String>";
        let params_sinteticos = parametros_do_comando(sintetica, "casca_livre_promover_plano");
        assert_eq!(
            params_sinteticos,
            "estado: tauri::State<'_, crate::EstadoConfig>, webview: tauri::Webview, token: String"
        );
        assert!(
            !params_sinteticos.contains("plano"),
            "nome da função não pode contaminar os parâmetros: {params_sinteticos}"
        );
        let com_proibido = "pub fn casca_livre_promover_plano(\
            estado: tauri::State<'_, crate::EstadoConfig>, plano: String) -> Result<(), String>";
        assert!(
            parametros_do_comando(com_proibido, "casca_livre_promover_plano").contains("plano"),
            "parâmetro plano real deve ser detectado"
        );
        for registro in [
            "promocao::casca_livre_promover_preparar,",
            "promocao::casca_livre_promover_plano,",
            "promocao::casca_livre_promover_commit,",
            "promocao::casca_livre_promover_desfazer,",
            "promocao::casca_livre_promover_esquecer,",
            "promocao::casca_livre_promover_legado,",
            "promocao_alvos::casca_livre_promover_conferir,",
            "promocao_alvos::casca_livre_promover_devolver,",
        ] {
            assert!(lib.contains(registro), "lib.rs sem {registro}");
        }
    }

    #[test]
    fn comando_f6b_listar_planos_chama_guarda_primeiro_e_nao_recebe_caminho_livre() {
        let promocao = include_str!("promocao.rs");
        let lib = include_str!("lib.rs");
        let comando = "casca_livre_promover_listar";
        let inicio = promocao
            .find(&format!("pub fn {comando}("))
            .unwrap_or_else(|| panic!("comando {comando} ausente em promocao.rs"));
        let corpo_inicio = promocao[inicio..]
            .find('{')
            .map(|i| inicio + i)
            .unwrap_or_else(|| panic!("{comando} sem corpo"));
        let assinatura = &promocao[inicio..corpo_inicio];
        for obrigatorio in [
            "estado: tauri::State<'_, crate::EstadoConfig>",
            "webview: tauri::Webview",
        ] {
            assert!(
                assinatura.contains(obrigatorio),
                "{comando}: assinatura sem {obrigatorio}: {assinatura}"
            );
        }
        for proibido in [
            "dir_casca",
            "dirCasca",
            "token",
            "plano",
            "caminho",
            "parent_dir",
            "sessao_id",
            "staging",
        ] {
            assert!(
                !assinatura.contains(proibido),
                "{comando}: assinatura aceita {proibido}: {assinatura}"
            );
        }
        let pos_guarda = promocao[corpo_inicio..]
            .find("crate::remetente::garantir_remetente(&webview, comando)?;")
            .map(|i| corpo_inicio + i)
            .unwrap_or_else(|| panic!("{comando}: não chama garantir_remetente"));
        let prefixo = promocao[corpo_inicio + 1..pos_guarda].trim();
        assert_eq!(
            prefixo,
            format!("let comando = \"{comando}\";"),
            "{comando}: a guarda de remetente deve ser a primeira instrução depois de `let comando`"
        );
        let pos_estado = promocao[corpo_inicio..]
            .find("crate::casca_dir_do_estado(&estado, comando)?;")
            .map(|i| corpo_inicio + i)
            .unwrap_or_else(|| panic!("{comando}: não lê o diretório do estado do host"));
        assert!(
            pos_guarda < pos_estado,
            "{comando}: a guarda deve vir antes do estado/leitura de disco"
        );
        let pos_nucleo = promocao[corpo_inicio..]
            .find("listar_planos_em(Path::new(&dir_host))")
            .map(|i| corpo_inicio + i)
            .unwrap_or_else(|| panic!("{comando}: não chama o núcleo listar_planos_em"));
        assert!(
            pos_estado < pos_nucleo,
            "{comando}: núcleo listar_planos_em deve receber o diretório derivado do estado"
        );
        assert!(
            lib.contains("promocao::casca_livre_promover_listar,"),
            "lib.rs sem promocao::casca_livre_promover_listar,"
        );
    }
}
