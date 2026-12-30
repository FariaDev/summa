//! Registro do "Encerrar por hoje" (R1 da revisão geral B.11), porte do
//! `desk/resume.cjs` da 1.5.3 com o filtro do host fiel
//! (`desk/study-records-host.cjs`, `end-day-save`): `resume.json` na pasta
//! isolada da casca, um registro por matéria. A forma (aparar/cortar,
//! página ≥ 1, no máximo dois PDFs) é a do núcleo Bend `core/resume.bend`;
//! a autorização (páginas só da biblioteca aberta, `.xopp` só autorizado)
//! entra como listas do shim, como o `allowed`/`allowedXopp` do host.
//! Erro de escrita sobe: o renderer mantém o diálogo aberto com o texto.

use serde::Serialize;
use serde_json::{Map, Value};
use std::path::Path;

pub const MAX_STORED_BYTES: usize = 256 * 1024;
const MAX_KEY: usize = 120;
const MAX_TEXT: usize = 240;
const MAX_PATH: usize = 1024;
const MAX_PDFS: usize = 2;
const NAT_MAX: u64 = (1u64 << 48) - 1;

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct PaginaRetomada {
    pub path: String,
    pub page: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct RegistroRetomada {
    pub stopped: String,
    pub next: String,
    pub exercise: String,
    pub xopp: String,
    pub pages: Vec<PaginaRetomada>,
}

fn caminho_resume(dir: &Path) -> std::path::PathBuf {
    dir.join("resume.json")
}

/// A forma do núcleo: apara e corta (240 de texto, 1024 de caminho).
fn linha(bruto: &str, teto: usize) -> String {
    bruto.trim().chars().take(teto).collect()
}

fn texto_de(valor: Option<&Value>) -> String {
    valor.and_then(|v| v.as_str()).unwrap_or("").to_string()
}

/// O `wholeNat` fiel (`desk/src/bend-nat.mjs`): trunca, troca o que não é
/// número finito pelo piso e satura no teto do núcleo.
fn pagina_inteira(valor: Option<&Value>) -> u64 {
    let numero = match valor {
        Some(Value::Number(n)) => n.as_f64().unwrap_or(f64::NAN),
        Some(Value::String(s)) => s.trim().parse::<f64>().unwrap_or(f64::NAN),
        Some(Value::Bool(b)) => u64::from(*b) as f64,
        _ => f64::NAN,
    };
    if !numero.is_finite() {
        return 1;
    }
    let inteiro = numero.trunc();
    if inteiro < 1.0 {
        1
    } else if inteiro >= NAT_MAX as f64 {
        NAT_MAX
    } else {
        inteiro as u64
    }
}

/// Registro cru → forma do núcleo; `None` quando falta o miolo ("onde
/// parei" E "próximo passo" depois do trim), como o `normalizeRecord` fiel.
fn normalizar_registro(bruto: &Value) -> Option<RegistroRetomada> {
    let fonte = bruto.as_object()?;
    let stopped = texto_de(fonte.get("stopped"));
    let next = texto_de(fonte.get("next"));
    if stopped.trim().is_empty() || next.trim().is_empty() {
        return None;
    }
    let paginas = fonte
        .get("pages")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default()
        .iter()
        .filter_map(|reflet| {
            let obj = reflet.as_object()?;
            let caminho = obj.get("path")?.as_str()?;
            if caminho.is_empty() {
                return None;
            }
            Some(PaginaRetomada {
                path: linha(caminho, MAX_PATH),
                page: pagina_inteira(obj.get("page")),
            })
        })
        .take(MAX_PDFS)
        .collect();
    Some(RegistroRetomada {
        stopped: linha(&stopped, MAX_TEXT),
        next: linha(&next, MAX_TEXT),
        exercise: linha(&texto_de(fonte.get("exercise")), MAX_TEXT),
        xopp: linha(&texto_de(fonte.get("xopp")), MAX_PATH),
        pages: paginas,
    })
}

fn como_json(registro: &RegistroRetomada) -> Value {
    let paginas: Vec<Value> = registro
        .pages
        .iter()
        .map(|p| serde_json::json!({"path": p.path, "page": p.page}))
        .collect();
    serde_json::json!({
        "stopped": registro.stopped,
        "next": registro.next,
        "exercise": registro.exercise,
        "xopp": registro.xopp,
        "pages": paginas,
    })
}

/// Leitura tolerante: sem arquivo, JSON torto, chave estranha ou arquivo
/// maior que o teto viram "nada guardado", como o `readStore` fiel.
fn ler_loja(dir: &Path) -> Map<String, Value> {
    let caminho = caminho_resume(dir);
    let Ok(meta) = std::fs::metadata(&caminho) else {
        return Map::new();
    };
    if meta.len() as usize > MAX_STORED_BYTES {
        return Map::new();
    }
    let Ok(texto) = crate::config::ler_texto_com_retry(&caminho) else {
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
        if chave.is_empty() || chave == "__proto__" || chave.chars().count() > MAX_KEY {
            continue;
        }
        if let Some(registro) = normalizar_registro(valor) {
            out.insert(chave.clone(), como_json(&registro));
        }
    }
    out
}

/// Gravação atômica pelo caminho único do projeto. Erro sobe nomeado.
fn gravar_loja(dir: &Path, loja: &Map<String, Value>) -> Result<(), String> {
    let caminho = caminho_resume(dir);
    let carga = Value::Object(loja.clone()).to_string();
    crate::config::gravar_atomico(&caminho, carga.as_bytes()).map_err(|e| {
        format!(
            "casca_retomada_gravar: recebido diretório {:?} com {} bytes; esperado escrita atômica em {:?}: {e}",
            dir.display(),
            carga.len(),
            caminho.display()
        )
    })
}

/// O registro guardado para uma matéria (nunca escreve).
pub fn ler_registro(dir: &Path, curso_id: &str) -> Option<RegistroRetomada> {
    let loja = ler_loja(dir);
    normalizar_registro(loja.get(curso_id)?)
}

/// Grava o registro da matéria e devolve o guardado. O filtro de
/// autorização do host fiel entra antes da normalização: páginas só da
/// biblioteca, `.xopp` só autorizado.
pub fn gravar_registro(
    dir: &Path,
    curso_id: &str,
    registro_bruto: &Value,
    biblioteca: &[String],
    xopps_autorizados: &[String],
) -> Result<RegistroRetomada, String> {
    if curso_id.is_empty() {
        return Err("Sem matéria ativa para guardar o registro.".to_string());
    }
    let Some(fonte) = registro_bruto.as_object() else {
        let recebido: String = registro_bruto.to_string().chars().take(80).collect();
        return Err(format!(
            "Pedido inválido em end-day-save: record recebeu {recebido}; esperado object."
        ));
    };
    let paginas = fonte
        .get("pages")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .filter(|reflet| {
            reflet
                .as_object()
                .and_then(|o| o.get("path"))
                .and_then(|p| p.as_str())
                .is_some_and(|caminho| biblioteca.iter().any(|b| b == caminho))
        })
        .collect::<Vec<Value>>();
    let xopp_bruto = texto_de(fonte.get("xopp"));
    let xopp = if !xopp_bruto.is_empty() && xopps_autorizados.iter().any(|x| x == &xopp_bruto) {
        xopp_bruto
    } else {
        String::new()
    };
    let filtrado = serde_json::json!({
        "stopped": texto_de(fonte.get("stopped")),
        "next": texto_de(fonte.get("next")),
        "exercise": texto_de(fonte.get("exercise")),
        "xopp": xopp,
        "pages": paginas,
    });
    let Some(registro) = normalizar_registro(&filtrado) else {
        return Err("Preencha onde parei e o próximo passo.".to_string());
    };
    let mut loja = ler_loja(dir);
    loja.insert(curso_id.to_string(), como_json(&registro));
    gravar_loja(dir, &loja)?;
    Ok(registro)
}

/// Apaga o registro da matéria (Retomar/Esquecer); sem registro é `false`.
pub fn limpar_registro(dir: &Path, curso_id: &str) -> Result<bool, String> {
    let mut loja = ler_loja(dir);
    if loja.remove(curso_id).is_none() {
        return Ok(false);
    }
    gravar_loja(dir, &loja)?;
    Ok(true)
}

fn xopp_concedido(caminho: &str, concessoes: &crate::concessoes::EstadoConcessoes) -> bool {
    crate::caminho::canonico(caminho)
        .ok()
        .is_some_and(|real| concessoes.autorizado_xopp(&real))
}

/// O `resume.json` só é escrito pelo host com o xopp já filtrado pela
/// allowlist viva no momento da gravação — armazenamento validado como o
/// `estado.json`. Reler reconcede o caminho (o arquivo ainda precisa existir
/// e ser regular, porque `conceder_xopp` canonicaliza de verdade); o que
/// falha some do payload, como o filtro do host fiel.
fn conceder_xopp_da_retomada(caminho: &str, concessoes: &crate::concessoes::EstadoConcessoes) -> bool {
    crate::caminho::canonico(caminho)
        .ok()
        .is_some_and(|real| concessoes.autorizado_xopp(&real) || concessoes.conceder_xopp(&real).is_some())
}

fn ler_registro_com_concessao(
    dir_casca: &str,
    curso_id: &str,
    concessoes: &crate::concessoes::EstadoConcessoes,
) -> Option<RegistroRetomada> {
    let mut registro = ler_registro(Path::new(dir_casca), curso_id)?;
    if !registro.xopp.is_empty() && !conceder_xopp_da_retomada(&registro.xopp, concessoes) {
        registro.xopp.clear();
    }
    Some(registro)
}

fn gravar_registro_com_concessao(
    dir_casca: &str,
    curso_id: &str,
    registro: &Value,
    biblioteca: &[String],
    concessoes: &crate::concessoes::EstadoConcessoes,
) -> Result<RegistroRetomada, String> {
    let mut filtrado = registro.clone();
    let mut xopps = Vec::new();
    if let Some(obj) = filtrado.as_object_mut() {
        let xopp = texto_de(obj.get("xopp"));
        if !xopp.is_empty() && xopp_concedido(&xopp, concessoes) {
            obj.insert("xopp".into(), Value::String(xopp.clone()));
            xopps.push(xopp);
        } else {
            obj.insert("xopp".into(), Value::String(String::new()));
        }
    }
    gravar_registro(Path::new(dir_casca), curso_id, &filtrado, biblioteca, &xopps)
}

fn dir_casca_do_estado(estado: &tauri::State<'_, crate::EstadoConfig>) -> String {
    estado
        .0
        .lock()
        .map(|c| c.casca_dir.clone())
        .unwrap_or_default()
}

fn ler_registro_no_dir_host(
    dir_host: &str,
    dir_renderer: &str,
    curso_id: &str,
    concessoes: &crate::concessoes::EstadoConcessoes,
) -> Option<RegistroRetomada> {
    let _ = dir_renderer;
    ler_registro_com_concessao(dir_host, curso_id, concessoes)
}

fn gravar_registro_no_dir_host(
    dir_host: &str,
    dir_renderer: &str,
    curso_id: &str,
    registro: &Value,
    biblioteca: &[String],
    concessoes: &crate::concessoes::EstadoConcessoes,
) -> Result<RegistroRetomada, String> {
    let _ = dir_renderer;
    gravar_registro_com_concessao(dir_host, curso_id, registro, biblioteca, concessoes)
}

fn limpar_registro_no_dir_host(dir_host: &str, dir_renderer: &str, curso_id: &str) -> Result<bool, String> {
    let _ = dir_renderer;
    limpar_registro(Path::new(dir_host), curso_id)
}

#[tauri::command]
pub fn casca_retomada_ler(
    estado: tauri::State<'_, crate::EstadoConfig>,
    concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>,
    dir_casca: String,
    curso_id: String,
) -> Option<RegistroRetomada> {
    let dir_host = dir_casca_do_estado(&estado);
    ler_registro_no_dir_host(&dir_host, &dir_casca, &curso_id, &concessoes)
}

#[tauri::command]
pub fn casca_retomada_gravar(
    estado: tauri::State<'_, crate::EstadoConfig>,
    concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>,
    dir_casca: String,
    curso_id: String,
    registro: Value,
    biblioteca: Vec<String>,
    xopps_autorizados: Vec<String>,
) -> Result<RegistroRetomada, String> {
    /* Compatibilidade de IPC: a lista crua do renderer não decide mais nada;
       a fronteira é a concessão canônica viva do host. */
    let _ = xopps_autorizados;
    let dir_host = dir_casca_do_estado(&estado);
    gravar_registro_no_dir_host(&dir_host, &dir_casca, &curso_id, &registro, &biblioteca, &concessoes)
}

#[tauri::command]
pub fn casca_retomada_limpar(
    estado: tauri::State<'_, crate::EstadoConfig>,
    dir_casca: String,
    curso_id: String,
) -> Result<bool, String> {
    let dir_host = dir_casca_do_estado(&estado);
    limpar_registro_no_dir_host(&dir_host, &dir_casca, &curso_id)
}

#[cfg(test)]
mod test_retomada {
    use super::*;
    use serde_json::json;
    use std::sync::atomic::{AtomicUsize, Ordering};

    static CONTADOR: AtomicUsize = AtomicUsize::new(0);

    fn pasta_temporaria() -> std::path::PathBuf {
        let n = CONTADOR.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!("mesa-retomada-{}-{n}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn bib() -> Vec<String> {
        vec!["/tmp/a.pdf".into(), "/tmp/b.pdf".into(), "/tmp/c.pdf".into()]
    }

    #[test]
    fn ida_e_volta_apara_pagina_e_corta_em_dois_pdfs() {
        let dir = pasta_temporaria();
        let salvo = gravar_registro(
            &dir,
            "A",
            &json!({
                "stopped": "  travei na 3  ", "next": "  fazer a 4  ",
                "exercise": "  Lista 2 · 7b  ", "xopp": "/tmp/rascunho.xopp",
                "pages": [
                    {"path": "/tmp/a.pdf", "page": 0},
                    {"path": "/tmp/b.pdf", "page": 7},
                    {"path": "/tmp/c.pdf", "page": 9},
                ],
            }),
            &bib(),
            &["/tmp/rascunho.xopp".into()],
        )
        .unwrap();
        assert_eq!(salvo.stopped, "travei na 3");
        assert_eq!(salvo.next, "fazer a 4");
        assert_eq!(salvo.exercise, "Lista 2 · 7b");
        assert_eq!(salvo.xopp, "/tmp/rascunho.xopp");
        assert_eq!(
            salvo.pages,
            vec![
                PaginaRetomada { path: "/tmp/a.pdf".into(), page: 1 },
                PaginaRetomada { path: "/tmp/b.pdf".into(), page: 7 },
            ]
        );
        assert_eq!(ler_registro(&dir, "A"), Some(salvo.clone()));
        assert_eq!(ler_registro(&dir, "B"), None);
        assert!(!dir.join("resume.json.tmp").exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn filtro_do_host_descarta_pagina_fora_da_biblioteca_e_xopp_nao_autorizado() {
        let dir = pasta_temporaria();
        let salvo = gravar_registro(
            &dir,
            "A",
            &json!({
                "stopped": "travei", "next": "seguir", "exercise": "",
                "xopp": "/tmp/outro.xopp",
                "pages": [
                    {"path": "/fora.pdf", "page": 3},
                    {"path": "/tmp/a.pdf", "page": 2},
                ],
            }),
            &bib(),
            &[],
        )
        .unwrap();
        assert_eq!(salvo.xopp, "");
        assert_eq!(salvo.pages.len(), 1);
        // O host fiel compara o `xopp` cru com os autorizados (sem trim):
        // caminho com espaços não casa e cai para "".
        let outro = gravar_registro(
            &dir,
            "B",
            &json!({"stopped": "a", "next": "b", "xopp": "  /tmp/rascunho.xopp  "}),
            &bib(),
            &["/tmp/rascunho.xopp".into()],
        )
        .unwrap();
        assert_eq!(outro.xopp, "");
        assert_eq!(salvo.pages[0].path, "/tmp/a.pdf");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn texto_grande_corta_no_teto_e_pagina_estranha_vira_um() {
        let dir = pasta_temporaria();
        let salvo = gravar_registro(
            &dir,
            "A",
            &json!({
                "stopped": "x".repeat(300), "next": "y".repeat(300),
                "exercise": "z".repeat(300), "xopp": "/tmp/r.xopp",
                "pages": [
                    {"path": "/tmp/a.pdf", "page": -4.7},
                    {"path": "/tmp/b.pdf", "page": "nope"},
                    {"path": 42, "page": 3},
                    {"path": "", "page": 3},
                ],
            }),
            &bib(),
            &["/tmp/r.xopp".into()],
        )
        .unwrap();
        assert_eq!(salvo.stopped.chars().count(), 240);
        assert_eq!(salvo.next.chars().count(), 240);
        assert_eq!(salvo.exercise.chars().count(), 240);
        assert_eq!(
            salvo.pages,
            vec![
                PaginaRetomada { path: "/tmp/a.pdf".into(), page: 1 },
                PaginaRetomada { path: "/tmp/b.pdf".into(), page: 1 },
            ]
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn sem_o_miolo_recusa_sem_gravar_e_sem_materia_tambem() {
        let dir = pasta_temporaria();
        for bruto in [
            json!({"next": "fazer a 4"}),
            json!({"stopped": "travei na 3"}),
            json!({"stopped": "   ", "next": "\t"}),
            json!({}),
        ] {
            let erro = gravar_registro(&dir, "A", &bruto, &bib(), &[]).unwrap_err();
            assert!(erro.contains("Preencha onde parei"), "{erro}");
        }
        assert!(!dir.join("resume.json").exists());
        let erro = gravar_registro(&dir, "", &json!({"stopped": "x", "next": "y"}), &bib(), &[]).unwrap_err();
        assert!(erro.contains("Sem matéria ativa"), "{erro}");
        let erro = gravar_registro(&dir, "A", &json!(["nada"]), &bib(), &[]).unwrap_err();
        assert!(erro.contains("end-day-save"), "{erro}");
        assert!(!dir.join("resume.json").exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn erro_de_escrita_sobe() {
        let dir = pasta_temporaria();
        let bloqueado = dir.join("bloqueado");
        std::fs::write(&bloqueado, "não é pasta").unwrap();
        assert!(gravar_registro(&bloqueado, "A", &json!({"stopped": "x", "next": "y"}), &bib(), &[]).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn leitura_tolerante_e_limpar_so_a_materia_pedida() {
        let dir = pasta_temporaria();
        assert_eq!(ler_registro(&dir, "A"), None);
        std::fs::write(dir.join("resume.json"), "{torto").unwrap();
        assert_eq!(ler_registro(&dir, "A"), None);
        std::fs::write(dir.join("resume.json"), json!(["nada"]).to_string()).unwrap();
        assert_eq!(ler_registro(&dir, "A"), None);
        std::fs::write(
            dir.join("resume.json"),
            json!({
                "A": {"stopped": "travei", "next": "  "},
                "B": {"stopped": "ok", "next": "seguir"},
            })
            .to_string(),
        )
        .unwrap();
        assert_eq!(ler_registro(&dir, "A"), None);
        assert_eq!(
            ler_registro(&dir, "B"),
            Some(RegistroRetomada {
                stopped: "ok".into(),
                next: "seguir".into(),
                exercise: String::new(),
                xopp: String::new(),
                pages: vec![],
            })
        );
        std::fs::write(dir.join("resume.json"), " ".repeat(MAX_STORED_BYTES + 1)).unwrap();
        assert_eq!(ler_registro(&dir, "B"), None);

        gravar_registro(&dir, "A", &json!({"stopped": "a", "next": "b"}), &bib(), &[]).unwrap();
        gravar_registro(&dir, "B", &json!({"stopped": "c", "next": "d"}), &bib(), &[]).unwrap();
        assert_eq!(limpar_registro(&dir, "A").unwrap(), true);
        assert_eq!(ler_registro(&dir, "A"), None);
        assert_eq!(ler_registro(&dir, "B").unwrap().stopped, "c");
        assert_eq!(limpar_registro(&dir, "A").unwrap(), false);
        assert_eq!(ler_registro(&dir, "constructor"), None);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn gravar_com_concessao_filtra_xopp_pela_allowlist_do_host() {
        let dir = pasta_temporaria();
        let caderno = dir.join("caderno.xopp");
        std::fs::write(&caderno, b"x").unwrap();
        let caminho = caderno.to_string_lossy().into_owned();
        let concessoes = crate::concessoes::EstadoConcessoes::novo();
        let registro = json!({"stopped": "a", "next": "b", "xopp": caminho});

        let sem_concessao = gravar_registro_com_concessao(
            dir.to_str().unwrap(), "A", &registro, &bib(), &concessoes,
        )
        .unwrap();
        assert_eq!(sem_concessao.xopp, "", "xopp fora da allowlist não entra no resume.json");
        assert_eq!(ler_registro(&dir, "A").unwrap().xopp, "");

        concessoes.conceder_xopp(&caderno).unwrap();
        let com_concessao = gravar_registro_com_concessao(
            dir.to_str().unwrap(), "A", &registro, &bib(), &concessoes,
        )
        .unwrap();
        assert_eq!(com_concessao.xopp, caminho, "xopp concedido persiste");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn ler_reconcede_xopp_do_resume_validado_e_limpa_inexistente() {
        let dir = pasta_temporaria();
        let caderno = dir.join("retomado.xopp");
        std::fs::write(&caderno, b"x").unwrap();
        let caminho = caderno.to_string_lossy().into_owned();
        gravar_registro(
            &dir, "A",
            &json!({"stopped": "a", "next": "b", "xopp": caminho}),
            &bib(), &[caminho.clone()],
        )
        .unwrap();

        let concessoes = crate::concessoes::EstadoConcessoes::novo();
        let lido = ler_registro_com_concessao(dir.to_str().unwrap(), "A", &concessoes).unwrap();
        assert_eq!(lido.xopp, caminho);
        let real = crate::caminho::canonico(&caderno).unwrap();
        assert!(concessoes.autorizado_xopp(&real), "releitura reconcede o xopp validado pelo host");

        let sumido = dir.join("sumido.xopp").to_string_lossy().into_owned();
        gravar_registro(
            &dir, "B",
            &json!({"stopped": "a", "next": "b", "xopp": sumido}),
            &bib(), &[sumido],
        )
        .unwrap();
        let lido = ler_registro_com_concessao(dir.to_str().unwrap(), "B", &concessoes).unwrap();
        assert_eq!(lido.xopp, "", "arquivo inexistente não é concedido nem devolvido");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn fronteira_do_host_ignora_resume_json_plantado_fora_da_pasta_da_casca() {
        let host = pasta_temporaria();
        let externo = pasta_temporaria();
        let caderno = externo.join("plantado.xopp");
        std::fs::write(&caderno, b"x").unwrap();
        let caminho = caderno.to_string_lossy().into_owned();
        let plantado = json!({
            "A": {"stopped": "fora", "next": "fora", "xopp": caminho, "pages": []},
        })
        .to_string();
        std::fs::write(externo.join("resume.json"), &plantado).unwrap();
        let host_txt = host.to_str().unwrap();
        let externo_txt = externo.to_str().unwrap();
        let concessoes = crate::concessoes::EstadoConcessoes::novo();
        let real = crate::caminho::canonico(&caderno).unwrap();

        assert_eq!(ler_registro_no_dir_host(host_txt, externo_txt, "A", &concessoes), None);
        assert!(!concessoes.autorizado_xopp(&real), "resume.json fora do host não concede xopp");

        let salvo = gravar_registro_no_dir_host(
            host_txt,
            externo_txt,
            "A",
            &json!({"stopped": "dentro", "next": "seguir", "xopp": caminho}),
            &bib(),
            &concessoes,
        )
        .unwrap();
        assert_eq!(salvo.xopp, "");
        assert_eq!(ler_registro(&host, "A").unwrap().stopped, "dentro");
        assert_eq!(
            std::fs::read_to_string(externo.join("resume.json")).unwrap(),
            plantado,
            "gravar não tocou o resume.json plantado fora do host"
        );

        assert_eq!(limpar_registro_no_dir_host(host_txt, externo_txt, "A").unwrap(), true);
        assert_eq!(ler_registro(&host, "A"), None);
        assert_eq!(
            std::fs::read_to_string(externo.join("resume.json")).unwrap(),
            plantado,
            "limpar não tocou o resume.json plantado fora do host"
        );
        assert!(!concessoes.autorizado_xopp(&real));
        let _ = std::fs::remove_dir_all(&host);
        let _ = std::fs::remove_dir_all(&externo);
    }

    #[test]
    fn falha_no_rename_preserva_destino_e_limpa_temporario() {
        let dir = pasta_temporaria();
        let destino = dir.join("resume.json");
        std::fs::create_dir_all(&destino).unwrap();
        let erro = gravar_registro(&dir, "A", &json!({"stopped": "x", "next": "y"}), &bib(), &[]).unwrap_err();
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
