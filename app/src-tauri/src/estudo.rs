//! Estudo isolado da casca (Etapa B.7): Livros, plano/revisão, estatísticas,
//! cartões, atividades, anotações de página e notas do Caderno — tudo dentro
//! da pasta isolada da casca (`casca_dir`), nunca no vault nem na config do
//! usuário. As regras de forma ficam no shim JS (`livros-shim.mjs` /
//! `estudo-shim.mjs`, fiéis aos hosts da 1.5.3); aqui mora só o I/O: arquivo
//! nomeado da lista fechada, livro por sha256, nota Markdown validada e o
//! documento da atividade servido pelo protocolo `mesa-activity://`.
//!
//! O PDF do livro sintético é gerado aqui (12 páginas, determinístico) — o
//! mesmo arquivo que a prova copia para o lado 1.5.3, com o mesmo sha256.

use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::config::{gravar_atomico, gravar_atomico_privado, ler_bytes_com_retry};
use crate::protocolo_custom::{autoridade_custom, html_com_prelude, TAURI_LOCKDOWN_HTML};

/// Arquivos JSON do estudo (pasta `estudo/` da pasta isolada). Lista fechada:
/// nome fora daqui é recusado com o valor recebido e o esperado.
pub const NOMES_ESTUDO: &[&str] = &[
    "pdf-notes.json",
    "review.json",
    "review-schedule.json",
    "study-stats.json",
    "cards.json",
    "activities.json",
    "tutor-sessoes.json",
    "chat-library.json",
    "activity-state.json",
    "exam-rounds.json",
];

/// Arquivos por livro (pasta `livros/<sha256>/`). Lista fechada, mesmo regime.
pub const NOMES_LIVRO: &[&str] = &[
    "livro.pdf",
    "capa.png",
    "indice.json",
    "leitura.json",
    "marcas.json",
    "exercicios.json",
    "quiz-secoes.json",
    "provas-capitulos.json",
    "tutor.json",
];

/// Teto de um arquivo JSON de estudo (a 1.5.3 lê anotações até 4 MiB).
pub const MAX_ESTUDO_BYTES: usize = 8 * 1024 * 1024;
/// `cards.json` junta os cartões de todas as conversas, e a 1.5.3 tem um arquivo
/// por conversa (até 200 cartões, sem teto de bytes): o teto fica fora do uso real.
pub const MAX_CARTOES_BYTES: usize = 256 * 1024 * 1024;

pub(crate) fn teto_estudo(nome: &str) -> usize {
    if nome == "cards.json" {
        MAX_CARTOES_BYTES
    } else {
        MAX_ESTUDO_BYTES
    }
}

/// Teto de um arquivo de livro decodificado (o sintético tem ~30 KiB).
pub const MAX_LIVRO_BYTES: usize = 64 * 1024 * 1024;
/// Teto do conteúdo de uma nota do Caderno (o núcleo `tutornotes` da 1.5.3).
pub const MAX_NOTA_CHARS: usize = 100_000;

fn caminho_estudo(dir: &Path, nome: &str) -> Result<PathBuf, String> {
    if !NOMES_ESTUDO.contains(&nome) {
        return Err(format!(
            "casca_estudo: recebido nome {nome:?}; esperado um de {NOMES_ESTUDO:?}."
        ));
    }
    Ok(dir.join("estudo").join(nome))
}

fn id_valido(id: &str) -> bool {
    id.len() == 64 && id.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
}

fn caminho_livro(dir: &Path, id: &str, nome: &str) -> Result<PathBuf, String> {
    if !id_valido(id) {
        return Err(format!(
            "casca_livro: recebido id {id:?}; esperado sha256 hex minúsculo de 64 caracteres."
        ));
    }
    if !NOMES_LIVRO.contains(&nome) {
        return Err(format!(
            "casca_livro: recebido nome {nome:?}; esperado um de {NOMES_LIVRO:?}."
        ));
    }
    Ok(dir.join("livros").join(id).join(nome))
}

fn dir_casca() -> PathBuf {
    PathBuf::from(crate::dir_casca())
}

/// Lê um arquivo JSON do estudo; ausente vira `None` (a semente do shim decide).
pub fn ler_estudo(dir: &Path, nome: &str) -> Result<Option<String>, String> {
    let caminho = caminho_estudo(dir, nome)?;
    /* Loja de anotações por link simbólico conta como corrompida na
       leitura fiel (`readStore`: symlink → corrupt): recusar aqui dá o
       mesmo desfecho no shim (quarentena + lista vazia), sem seguir o
       link. Só `pdf-notes.json` — os demais arquivos não têm a regra
       (achado 16/P2). */
    if nome == "pdf-notes.json" {
        if let Ok(meta) = std::fs::symlink_metadata(&caminho) {
            if meta.file_type().is_symlink() {
                return Err(format!(
                    "casca_estudo_ler: {nome} é um link simbólico; esperado arquivo regular (a leitura fiel conta link como corrupção)."
                ));
            }
        }
    }
    /* A loja de rótulos da biblioteca nunca segue link: o `read()`
       fiel (`chat-library.cjs`) recusa `chat-library.json` simbólico
       com erro nomeado — sem isto, um link plantado leria o arquivo
       apontado para dentro da casca como se fosse a loja. */
    if nome == "chat-library.json"
        && std::fs::symlink_metadata(&caminho)
            .map(|m| m.file_type().is_symlink())
            .unwrap_or(false)
    {
        return Err(
            "casca_estudo_ler: recebido chat-library.json como link simbólico; esperado arquivo regular."
                .to_string(),
        );
    }
    /* B3: o shim trata a recusa como loja vazia; o que não se leu agora não é
       regravado até reabrir o app. */
    let sem_leitura = || crate::config_corrompida::marcar_sem_leitura(&caminho.to_string_lossy());
    let teto = teto_estudo(nome);
    match ler_bytes_com_retry(&caminho) {
        Ok(bytes) => {
            if bytes.len() > teto {
                sem_leitura();
                return Err(format!(
                    "casca_estudo_ler: recebido {} bytes em {nome}; esperado no máximo {teto}.",
                    bytes.len()
                ));
            }
            String::from_utf8(bytes).map(Some).map_err(|_| {
                format!("casca_estudo_ler: {nome} não é UTF-8; esperado JSON em texto.")
            })
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => {
            /* Pasta no lugar da loja é corrupção, que o shim põe de lado. */
            if caminho.is_file() {
                sem_leitura();
            }
            Err(format!("casca_estudo_ler: leitura de {nome} falhou: {e}"))
        }
    }
}

/// Grava um arquivo JSON do estudo (atômico). Valida JSON parseável.
pub fn gravar_estudo(dir: &Path, nome: &str, texto: &str) -> Result<(), String> {
    let caminho = caminho_estudo(dir, nome)?;
    let teto = teto_estudo(nome);
    if texto.len() > teto {
        return Err(format!(
            "casca_estudo_gravar: recebido {} bytes; esperado JSON de até {teto} bytes.",
            texto.len()
        ));
    }
    serde_json::from_str::<Value>(texto).map_err(|e| {
        format!("casca_estudo_gravar: recebido JSON inválido ({e}); esperado JSON válido.")
    })?;
    if let Some(pai) = caminho.parent() {
        std::fs::create_dir_all(pai)
            .map_err(|e| format!("casca_estudo_gravar: criar {} falhou: {e}", pai.display()))?;
    }
    crate::config_corrompida::preservar_ilegivel(dir, &caminho)
        .map_err(|e| format!("casca_estudo_gravar: {e}"))?;
    gravar_atomico(&caminho, texto.as_bytes())
        .map_err(|e| format!("casca_estudo_gravar: escrita de {nome} falhou: {e}"))
}

#[tauri::command(async)]
pub fn casca_estudo_ler(nome: String) -> Result<Option<String>, String> {
    ler_estudo(&dir_casca(), &nome)
}

#[tauri::command]
pub fn casca_estudo_gravar(nome: String, texto: String) -> Result<(), String> {
    gravar_estudo(&dir_casca(), &nome, &texto)
}

/// Troca (pelo `id`) ou acrescenta um cartão na conversa `chave` de `cards.json`,
/// sem mexer nas outras conversas; passa de `maximo`, saem os mais antigos.
pub fn gravar_cartao(dir: &Path, chave: &str, sessao: &str, cartao: &str, maximo: usize) -> Result<(), String> {
    if chave.len() != 40 || !chave.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(format!(
            "casca_cartao_gravar: recebido chave {chave:?}; esperado 40 caracteres hexadecimais."
        ));
    }
    let cartao: Value = serde_json::from_str(cartao)
        .map_err(|e| format!("casca_cartao_gravar: recebido cartão inválido ({e}); esperado objeto JSON."))?;
    let Some(id) = cartao.get("id").and_then(Value::as_str).map(str::to_string) else {
        return Err("casca_cartao_gravar: recebido cartão sem id; esperado card-<uuid>.".to_string());
    };
    /* Loja ilegível conta como vazia, como na leitura do shim; `gravar_estudo`
       guarda a cópia dela ou recusa a gravação. */
    let mut loja = ler_estudo(dir, "cards.json")
        .ok()
        .flatten()
        .and_then(|texto| serde_json::from_str::<Value>(&texto).ok())
        .filter(|v| v.get("sessions").is_some_and(Value::is_object))
        .unwrap_or_else(|| serde_json::json!({"sessions": {}}));
    let conversas = loja["sessions"].as_object_mut().expect("sessions conferido acima");
    let mut cartoes = match conversas.get_mut(chave).and_then(|c| c.get_mut("cards")).map(Value::take) {
        Some(Value::Array(lista)) => lista,
        _ => Vec::new(),
    };
    match cartoes.iter_mut().find(|c| c.get("id").and_then(Value::as_str) == Some(&id)) {
        Some(antigo) => *antigo = cartao,
        None => cartoes.push(cartao),
    }
    let excesso = cartoes.len().saturating_sub(maximo.max(1));
    cartoes.drain(..excesso);
    conversas.insert(chave.to_string(), serde_json::json!({"session": sessao, "cards": cartoes}));
    gravar_estudo(dir, "cards.json", &format!("{loja}\n"))
}

/// Síncrono de propósito: roda na thread da janela, um por vez, e na ordem em
/// que o shim pediu (um rascunho antigo não passa na frente da resposta).
#[tauri::command]
pub fn casca_cartao_gravar(chave: String, sessao: String, cartao: String, maximo: usize) -> Result<(), String> {
    gravar_cartao(&dir_casca(), &chave, &sessao, &cartao, maximo)
}

/// Quarentena de loja corrompida (achado 6/P1 do editor): renomeia
/// `nome` para `<radical>.corrupt-<carimbo>.json` na mesma pasta, como
/// o `backupCorrupt` fiel — o conteúdo ilegível fica recuperável à mão
/// em vez de ser sobrescrito pela próxima gravação. Sem arquivo, nada
/// acontece (`None`); o carimbo vem do shim no formato fiel (ISO sem
/// `:`/`.`/`Z`) e é validado para nunca virar caminho.
pub fn quarentenar_corrompido(dir: &Path, nome: &str, carimbo: &str) -> Result<Option<String>, String> {
    let caminho = caminho_estudo(dir, nome)?;
    /* O `backupCorrupt` fiel renomeia o que estiver lá (arquivo, link ou
       pasta): existência por `symlink_metadata`, sem seguir link. */
    if std::fs::symlink_metadata(&caminho).is_err() {
        return Ok(None);
    }
    if carimbo.is_empty()
        || carimbo.len() > 40
        || !carimbo.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
    {
        return Err(format!(
            "casca_estudo_quarentenar: recebido carimbo {carimbo:?}; esperado carimbo de até 40 caracteres alfanuméricos ou '-'."
        ));
    }
    let radical = nome.strip_suffix(".json").unwrap_or(nome);
    let destino_nome = format!("{radical}.corrupt-{carimbo}.json");
    let destino = caminho.with_file_name(&destino_nome);
    crate::config::renomear_com_retry(&caminho, &destino).map_err(|e| {
        format!(
            "casca_estudo_quarentenar: renomear {} para {} falhou: {e}; esperado preservar o conteúdo corrompido.",
            caminho.display(),
            destino.display()
        )
    })?;
    Ok(Some(destino_nome))
}

#[tauri::command]
pub fn casca_estudo_quarentenar(nome: String, carimbo: String) -> Result<Option<String>, String> {
    quarentenar_corrompido(&dir_casca(), &nome, &carimbo)
}

/// Entrada da biblioteca de PDFs do curso (achado 5/P1 do editor), no
/// formato do `courseLibrary` fiel: nome, caminho canônico e subpasta
/// relativa à raiz varrida (`''` na raiz).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct PdfBiblioteca {
    pub name: String,
    pub path: String,
    pub folder: String,
}

/// Teto de PDFs listados numa varredura (a fiel lista a pasta inteira;
/// o teto protege a pasta pai ampla do porte de varrer a casa toda).
pub const MAX_PDFS_BIBLIOTECA: usize = 2000;

fn nome_oculto(caminho: &Path) -> bool {
    caminho
        .file_name()
        .is_some_and(|nome| nome.to_string_lossy().starts_with('.'))
}

fn listar_pdfs_curso_com_profundidade(
    pasta: &Path,
    profundidade_max: usize,
) -> Result<Vec<PdfBiblioteca>, String> {
    let formato = "pasta absoluta existente; esperado o diretório do curso com PDFs.";
    if !pasta.is_absolute() {
        return Err(format!("casca_curso_pdfs_listar: recebido {pasta:?}; esperado {formato}."));
    }
    let raiz = crate::caminho::canonico(pasta)
        .map_err(|e| format!("casca_curso_pdfs_listar: recebido {pasta:?} ({e}); esperado {formato}."))?;
    if !raiz.is_dir() {
        return Err(format!("casca_curso_pdfs_listar: recebido {pasta:?}; esperado {formato}."));
    }
    let mut pastas_vistas: std::collections::HashSet<PathBuf> = std::collections::HashSet::new();
    let mut arquivos_vistos: std::collections::HashSet<PathBuf> = std::collections::HashSet::new();
    let mut achados: Vec<PdfBiblioteca> = Vec::new();
    let mut pilha: Vec<(PathBuf, usize)> = vec![(raiz.clone(), 0)];
    pastas_vistas.insert(raiz.clone());
    while let Some((atual, profundidade)) = pilha.pop() {
        if profundidade > profundidade_max || achados.len() >= MAX_PDFS_BIBLIOTECA {
            continue;
        }
        let Ok(entradas) = std::fs::read_dir(&atual) else {
            continue;
        };
        let mut nomes: Vec<PathBuf> = entradas.flatten().map(|e| e.path()).collect();
        nomes.sort();
        // Recursão imediata na ordem da varredura, como o `scanFiles`.
        let mut subpastas: Vec<PathBuf> = Vec::new();
        for caminho in nomes {
            if nome_oculto(&caminho) {
                continue;
            }
            let Ok(meta) = std::fs::metadata(&caminho) else {
                continue;
            };
            if meta.is_dir() {
                subpastas.push(caminho);
            } else if meta.is_file()
                && caminho.file_name().is_some_and(|nome| {
                    nome.to_string_lossy()
                        .to_lowercase()
                        .ends_with(".pdf")
                })
            {
                let Ok(canonico) = crate::caminho::canonico(&caminho) else {
                    continue;
                };
                if nome_oculto(&canonico)
                    || !canonico.starts_with(&raiz)
                    || !arquivos_vistos.insert(canonico.clone())
                {
                    continue;
                }
                let folder = canonico
                    .parent()
                    .and_then(|pai| pai.strip_prefix(&raiz).ok())
                    .map(|rel| {
                        rel.components()
                            .map(|c| c.as_os_str().to_string_lossy().into_owned())
                            .collect::<Vec<String>>()
                            .join("/")
                    })
                    .unwrap_or_default();
                achados.push(PdfBiblioteca {
                    name: canonico
                        .file_name()
                        .map(|n| n.to_string_lossy().into_owned())
                        .unwrap_or_else(|| canonico.to_string_lossy().into_owned()),
                    path: canonico.to_string_lossy().into_owned(),
                    folder,
                });
                if achados.len() >= MAX_PDFS_BIBLIOTECA {
                    break;
                }
            }
        }
        if profundidade < profundidade_max {
            for sub in subpastas.into_iter().rev() {
                if let Ok(canonico) = crate::caminho::canonico(&sub) {
                    if !nome_oculto(&canonico)
                        && canonico.starts_with(&raiz)
                        && pastas_vistas.insert(canonico.clone())
                    {
                        pilha.push((canonico, profundidade + 1));
                    }
                }
            }
        }
    }
    achados.sort_by(|a, b| a.name.cmp(&b.name).then_with(|| a.path.cmp(&b.path)));
    Ok(achados)
}

/// Varredura recursiva de `.pdf` da pasta do curso, espelho do
/// `scanFiles` fiel: até 6 níveis, arquivos/pastas iniciados por `.`
/// pulados (alinhado a `config::visitar`), ciclo de symlink cortado por
/// pasta canônica já vista, dedupe de arquivo por canônico, entrada
/// ilegível pulada. Recusa pasta que não é diretório absoluto existente,
/// dizendo o recebido e o esperado.
pub fn listar_pdfs_curso(pasta: &Path) -> Result<Vec<PdfBiblioteca>, String> {
    listar_pdfs_curso_com_profundidade(pasta, 6)
}

pub(crate) fn listar_pdfs_curso_autorizado(
    dir_casca: &str,
    pdf_partida: Option<&str>,
    pasta: &Path,
    concessoes: &crate::concessoes::EstadoConcessoes,
) -> Result<Vec<PdfBiblioteca>, String> {
    let autorizada = crate::config::autorizar_pasta_curso(
        dir_casca,
        pdf_partida,
        pasta,
        "casca_curso_pdfs_listar",
    )?;
    let profundidade_max = match autorizada.origem {
        crate::config::OrigemPastaCurso::CursoEfetivo => 6,
        crate::config::OrigemPastaCurso::PastaPartida => 0,
    };
    let pdfs = listar_pdfs_curso_com_profundidade(&autorizada.raiz, profundidade_max)?;
    concessoes.conceder_biblioteca_pdfs(pdfs.iter().map(|pdf| &pdf.path));
    Ok(pdfs)
}

#[tauri::command(async)]
pub fn casca_curso_pdfs_listar(
    estado: tauri::State<'_, crate::EstadoConfig>,
    concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>,
    pasta: String,
) -> Result<Vec<PdfBiblioteca>, String> {
    let dir_casca = estado.0.lock().map(|c| c.casca_dir.clone()).unwrap_or_default();
    listar_pdfs_curso_autorizado(
        &dir_casca,
        crate::pdf_da_casca().as_deref(),
        Path::new(&pasta),
        &concessoes,
    )
}

/* ---- Livros: arquivo por sha256 ---- */

/// Bytes crus de um arquivo do livro; ausente vira `None`.
fn ler_livro_bytes(dir: &Path, id: &str, nome: &str) -> Result<Option<Vec<u8>>, String> {
    let caminho = caminho_livro(dir, id, nome)?;
    match ler_bytes_com_retry(&caminho) {
        Ok(bytes) => {
            if bytes.len() > MAX_LIVRO_BYTES {
                return Err(format!(
                    "casca_livro_ler: recebido {} bytes em {nome}; esperado no máximo {MAX_LIVRO_BYTES}.",
                    bytes.len()
                ));
            }
            Ok(Some(bytes))
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("casca_livro_ler: leitura de {nome} falhou: {e}")),
    }
}

/// Grava um arquivo do livro a partir de base64 (atômico). JSON é conferido.
pub fn gravar_livro(dir: &Path, id: &str, nome: &str, base64: &str) -> Result<(), String> {
    let caminho = caminho_livro(dir, id, nome)?;
    let bytes = base64_decodificar(base64).map_err(|e| {
        format!("casca_livro_gravar: recebido base64 inválido ({e}); esperado base64 dos bytes de {nome}.")
    })?;
    if bytes.len() > MAX_LIVRO_BYTES {
        return Err(format!(
            "casca_livro_gravar: recebido {} bytes; esperado no máximo {MAX_LIVRO_BYTES} bytes.",
            bytes.len()
        ));
    }
    if nome.ends_with(".json") {
        let texto = String::from_utf8(bytes).map_err(|_| {
            format!("casca_livro_gravar: {nome} não é UTF-8; esperado JSON em texto.")
        })?;
        serde_json::from_str::<Value>(&texto).map_err(|e| {
            format!("casca_livro_gravar: recebido JSON inválido em {nome} ({e}); esperado JSON válido.")
        })?;
        if let Some(pai) = caminho.parent() {
            std::fs::create_dir_all(pai)
                .map_err(|e| format!("casca_livro_gravar: criar {} falhou: {e}", pai.display()))?;
        }
        crate::config_corrompida::preservar_ilegivel(dir, &caminho)
            .map_err(|e| format!("casca_livro_gravar: {e}"))?;
        return gravar_atomico(&caminho, texto.as_bytes())
            .map_err(|e| format!("casca_livro_gravar: escrita de {nome} falhou: {e}"));
    }
    if let Some(pai) = caminho.parent() {
        std::fs::create_dir_all(pai)
            .map_err(|e| format!("casca_livro_gravar: criar {} falhou: {e}", pai.display()))?;
    }
    gravar_atomico(&caminho, &bytes)
        .map_err(|e| format!("casca_livro_gravar: escrita de {nome} falhou: {e}"))
}

/// Adendo B7b (#519 fiel): o arquivo corrompido do livro sai do caminho e
/// vira `<nome>.bak` (um `.bak` anterior é substituído), preservando o
/// conteúdo para inspeção; a leitura seguinte recomeça do vazio. Sem
/// arquivo, nada acontece. Mesma fronteira de id/nome do `ler_livro`.
pub fn renomear_livro_bak(dir: &Path, id: &str, nome: &str) -> Result<bool, String> {
    let caminho = caminho_livro(dir, id, nome)?;
    if !caminho.is_file() {
        return Ok(false);
    }
    let bak = caminho.with_file_name(format!("{nome}.bak"));
    match std::fs::remove_file(&bak) {
        Ok(()) => {}
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => {
            return Err(format!(
                "casca_livro_bak: remover {} falhou: {e}; esperado poder substituí-lo.",
                bak.display()
            ))
        }
    }
    crate::config::renomear_com_retry(&caminho, &bak).map_err(|e| {
        format!(
            "casca_livro_bak: renomear {} para {} falhou: {e}; esperado preservar o conteúdo no .bak.",
            caminho.display(),
            bak.display()
        )
    })?;
    diag!(
        "[casca-b7b] {} renomeado para .bak (conteúdo preservado)",
        caminho.display()
    );
    Ok(true)
}

/// Ids dos livros com `indice.json` na pasta isolada (a estante).
pub fn listar_livros(dir: &Path) -> Vec<String> {
    let raiz = dir.join("livros");
    let Ok(entradas) = std::fs::read_dir(&raiz) else {
        return Vec::new();
    };
    let mut ids: Vec<String> = entradas
        .flatten()
        .filter_map(|entrada| {
            let nome = entrada.file_name().to_string_lossy().into_owned();
            if id_valido(&nome) && raiz.join(&nome).join("indice.json").is_file() {
                Some(nome)
            } else {
                None
            }
        })
        .collect();
    ids.sort();
    ids
}

#[tauri::command(async)]
pub fn casca_livro_ler(id: String, nome: String) -> Result<tauri::ipc::Response, String> {
    let bytes = ler_livro_bytes(&dir_casca(), &id, &nome)?.unwrap_or_default();
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
pub fn casca_livro_gravar(id: String, nome: String, base64: String) -> Result<(), String> {
    gravar_livro(&dir_casca(), &id, &nome, &base64)
}

#[tauri::command]
pub fn casca_livro_bak(id: String, nome: String) -> Result<bool, String> {
    renomear_livro_bak(&dir_casca(), &id, &nome)
}

pub(crate) fn listar_livros_com_concessao(
    dir: &Path,
    concessoes: &crate::concessoes::EstadoConcessoes,
) -> Vec<String> {
    let ids = listar_livros(dir);
    for id in &ids {
        if livro_referencia_existe(dir, id) {
            concessoes.conceder_biblioteca_pdf(dir.join("livros").join(id).join("livro.pdf"));
        }
    }
    ids
}

#[tauri::command(async)]
pub fn casca_livros_listar(
    concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>,
) -> Vec<String> {
    listar_livros_com_concessao(&dir_casca(), &concessoes)
}

/// O `bookReferenceExists` fiel (`review.cjs:150-158`): pasta `livros/`, pasta
/// do livro, `livro.pdf` e `indice.json` regulares por `lstat` (link simbólico não conta).
pub fn livro_referencia_existe(dir: &Path, id: &str) -> bool {
    if !id_valido(id) {
        return false;
    }
    let livros_dir = dir.join("livros");
    let pasta = livros_dir.join(id);
    let regular = |caminho: PathBuf| {
        std::fs::symlink_metadata(caminho).is_ok_and(|meta| meta.file_type().is_file())
    };
    let regular_dir = |caminho: &Path| {
        std::fs::symlink_metadata(caminho).is_ok_and(|meta| meta.file_type().is_dir())
    };
    regular_dir(&livros_dir)
        && regular_dir(&pasta)
        && regular(pasta.join("livro.pdf"))
        && regular(pasta.join("indice.json"))
}

#[tauri::command]
pub fn casca_livro_referencia_existe(
    concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>,
    id: String,
) -> bool {
    let dir = dir_casca();
    let existe = livro_referencia_existe(&dir, &id);
    if existe {
        concessoes.conceder_biblioteca_pdf(dir.join("livros").join(&id).join("livro.pdf"));
    }
    existe
}

/* ---- base64 (sem crate: alfabeto padrão, com padding) ---- */

pub fn base64_decodificar(texto: &str) -> Result<Vec<u8>, String> {
    let limpo: Vec<u8> = texto.bytes().filter(|b| !b.is_ascii_whitespace()).collect();
    if limpo.len() % 4 != 0 {
        return Err(format!("comprimento {} não é múltiplo de 4", limpo.len()));
    }
    let valor = |b: u8| -> Result<u32, String> {
        match b {
            b'A'..=b'Z' => Ok((b - b'A') as u32),
            b'a'..=b'z' => Ok((b - b'a' + 26) as u32),
            b'0'..=b'9' => Ok((b - b'0' + 52) as u32),
            b'+' => Ok(62),
            b'/' => Ok(63),
            b'=' => Ok(0),
            _ => Err(format!("caractere {:?} fora do alfabeto", b as char)),
        }
    };
    let mut saida = Vec::with_capacity(limpo.len() / 4 * 3);
    for bloco in limpo.chunks(4) {
        let pad = bloco.iter().filter(|&&b| b == b'=').count();
        let n = (valor(bloco[0])? << 18)
            | (valor(bloco[1])? << 12)
            | (valor(bloco[2])? << 6)
            | valor(bloco[3])?;
        saida.push((n >> 16) as u8);
        if pad < 2 {
            saida.push((n >> 8) as u8);
        }
        if pad < 1 {
            saida.push(n as u8);
        }
    }
    Ok(saida)
}

/* ---- Notas do Caderno (Markdown em `Notas/` da matéria) ---- */

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotaCurso {
    pub rel: String,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub content: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub display_path: Option<String>,
    pub mtime: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub revision: Option<String>,
}

pub(crate) fn sha256_hex(bytes: &[u8]) -> Result<String, String> {
    // SHA-256 mínimo (FIPS 180-4) — a semente de revisão das notas precisa do
    // hex; sem crate nova no grafo (o protocolo de atividades/ Confeir já
    // evita dependência só para isto).
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ];
    let bitlen = (bytes.len() as u64) * 8;
    let mut msg = bytes.to_vec();
    msg.push(0x80);
    while msg.len() % 64 != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bitlen.to_be_bytes());
    for janela in msg.chunks_exact(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                janela[i * 4],
                janela[i * 4 + 1],
                janela[i * 4 + 2],
                janela[i * 4 + 3],
            ]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16]
                .wrapping_add(s0)
                .wrapping_add(w[i - 7])
                .wrapping_add(s1);
        }
        let (mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh) =
            (h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7]);
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let t1 = hh
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(K[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let t2 = s0.wrapping_add(maj);
            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(t1);
            d = c;
            c = b;
            b = a;
            a = t1.wrapping_add(t2);
        }
        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }
    Ok(h.iter().map(|x| format!("{x:08x}")).collect())
}

fn mtime_ms(meta: &std::fs::Metadata) -> f64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs_f64() * 1000.0)
        .unwrap_or(0.0)
}

const CURSO_LIVRE: &str = "mesa-free";

fn pasta_raiz_nota(dir_casca: &str, course_id: &str, free_session_id: Option<&str>) -> Result<PathBuf, String> {
    let erro = || format!("NOTA_CAMINHO: recebido curso {course_id:?}; esperado pasta existente da matéria ou da sessão Livre.");
    let raiz = if course_id == CURSO_LIVRE {
        let sessao = free_session_id.filter(|id| crate::livre::sessao_id_valido(id)).ok_or_else(erro)?;
        let runtime = Path::new(dir_casca);
        if !runtime.is_absolute() || !runtime.is_dir() {
            return Err(erro());
        }
        let livre = runtime.join("free");
        let workspace = livre.join(sessao.trim());
        for pasta in [&livre, &workspace] {
            match std::fs::symlink_metadata(pasta) {
                Ok(meta) if meta.is_dir() => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                _ => return Err(erro()),
            }
        }
        return Ok(workspace);
    } else {
        if course_id.is_empty() || free_session_id.is_some() {
            return Err(erro());
        }
        PathBuf::from(crate::config::pasta_curso_do_dir(dir_casca, course_id).ok_or_else(erro)?)
    };
    if !raiz.is_absolute() || !std::fs::symlink_metadata(&raiz).is_ok_and(|meta| meta.is_dir()) {
        return Err(erro());
    }
    Ok(raiz)
}

fn pasta_notas(raiz: &Path) -> Result<PathBuf, String> {
    let pasta = raiz.join("Notas");
    match std::fs::symlink_metadata(&pasta) {
        Ok(meta) if meta.is_dir() => Ok(pasta),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(pasta),
        _ => Err("NOTA_CAMINHO: esperado Notas como pasta comum, sem link.".to_string()),
    }
}

/// Valida `rel` do Caderno: sempre `Notas/<nome>.md` direto, sem link.
fn caminho_nota(dir: &Path, rel: &str) -> Result<PathBuf, String> {
    let erro = || {
        format!(
            "NOTA_CAMINHO: recebido rel {rel:?}; esperado \"Notas/<nome>.md\" sem \"..\", sem subpasta e sem link."
        )
    };
    let Some(nome) = rel.strip_prefix("Notas/") else {
        return Err(erro());
    };
    if nome.is_empty()
        || nome.contains('/')
        || nome.contains('\\')
        || nome.contains(':')
        || nome.contains("..")
        || !nome.ends_with(".md")
        || nome.chars().any(|c| c.is_control())
    {
        return Err(erro());
    }
    let arquivo = pasta_notas(dir)?.join(nome);
    if let Ok(meta) = std::fs::symlink_metadata(&arquivo) {
        if meta.file_type().is_symlink() || !meta.is_file() {
            return Err(erro());
        }
    }
    Ok(arquivo)
}

pub fn listar_notas(dir: &Path) -> Vec<NotaCurso> {
    let Ok(entradas) = pasta_notas(dir).and_then(|pasta| {
        std::fs::read_dir(pasta).map_err(|e| e.to_string())
    }) else {
        return Vec::new();
    };
    let mut notas: Vec<NotaCurso> = entradas
        .flatten()
        .filter_map(|entrada| {
            let nome = entrada.file_name().to_string_lossy().into_owned();
            if !nome.ends_with(".md") || nome.starts_with('.') {
                return None;
            }
            let rel = format!("Notas/{nome}");
            let meta = std::fs::symlink_metadata(caminho_nota(dir, &rel).ok()?).ok()?;
            if !meta.is_file() || meta.len() > (MAX_NOTA_CHARS * 4) as u64 {
                return None;
            }
            let titulo = nome.trim_end_matches(".md").to_string();
            Some(NotaCurso {
                rel,
                title: titulo,
                content: None,
                path: None,
                display_path: None,
                mtime: mtime_ms(&meta),
                revision: None,
            })
        })
        .collect();
    notas.sort_by(|a, b| a.rel.cmp(&b.rel));
    notas
}

pub fn ler_nota(dir: &Path, rel: &str) -> Result<NotaCurso, String> {
    let caminho = caminho_nota(dir, rel)?;
    let bytes = ler_bytes_com_retry(&caminho)
        .map_err(|e| format!("NOTA_CAMINHO: leitura de {rel:?} falhou: {e}"))?;
    let content = String::from_utf8(bytes.clone())
        .map_err(|_| format!("NOTA_CAMINHO: {rel:?} não é UTF-8; esperado Markdown em texto."))?;
    if content.chars().count() > MAX_NOTA_CHARS {
        return Err(format!(
            "NOTA_CONTEUDO: recebido {} caracteres; esperado no máximo {MAX_NOTA_CHARS}.",
            content.chars().count()
        ));
    }
    let meta = std::fs::metadata(&caminho)
        .map_err(|e| format!("NOTA_CAMINHO: leitura de {rel:?} falhou: {e}"))?;
    let nome = rel.strip_prefix("Notas/").unwrap_or(rel);
    Ok(NotaCurso {
        rel: rel.to_string(),
        title: nome.trim_end_matches(".md").to_string(),
        content: Some(content),
        path: Some(caminho.to_string_lossy().into_owned()),
        display_path: Some(rel.to_string()),
        mtime: mtime_ms(&meta),
        revision: Some(sha256_hex(&bytes)?),
    })
}

/// Regrava nota existente conferindo revisão (ou mtime, sem revisão).
pub fn gravar_nota(
    dir: &Path,
    rel: &str,
    conteudo: &str,
    mtime_esperado: Option<f64>,
    revisao: Option<String>,
) -> Result<NotaCurso, String> {
    if conteudo.trim().is_empty() || conteudo.chars().count() > MAX_NOTA_CHARS {
        return Err(format!(
            "NOTA_CONTEUDO: recebido texto de {} caracteres; esperado texto não vazio de até {MAX_NOTA_CHARS} caracteres.",
            conteudo.chars().count()
        ));
    }
    let caminho = caminho_nota(dir, rel)?;
    let antes = ler_nota(dir, rel)?;
    let confere = match &revisao {
        Some(r) => antes.revision.as_deref() == Some(r.as_str()),
        None => mtime_esperado.map(|m| (m - antes.mtime).abs() < 0.001).unwrap_or(false),
    };
    if !confere {
        return Err(format!(
            "NOTA_MUDOU: {rel:?} mudou desde a leitura; esperado reler antes de gravar."
        ));
    }
    gravar_atomico_privado(&caminho, conteudo.as_bytes())
        .map_err(|e| format!("NOTA_CAMINHO: escrita de {rel:?} falhou: {e}"))?;
    let meta = std::fs::metadata(&caminho)
        .map_err(|e| format!("NOTA_CAMINHO: leitura de {rel:?} falhou: {e}"))?;
    Ok(NotaCurso {
        rel: rel.to_string(),
        title: antes.title,
        content: None,
        path: None,
        display_path: None,
        mtime: mtime_ms(&meta),
        revision: Some(sha256_hex(conteudo.as_bytes())?),
    })
}

#[tauri::command(async)]
pub fn casca_curso_notas_listar(course_id: String) -> Result<Vec<NotaCurso>, String> {
    Ok(listar_notas(&pasta_raiz_nota(&crate::dir_casca(), &course_id, None)?))
}

#[tauri::command]
pub fn casca_curso_notas_ler(course_id: String, rel: String) -> Result<NotaCurso, String> {
    ler_nota(&pasta_raiz_nota(&crate::dir_casca(), &course_id, None)?, &rel)
}

#[tauri::command]
pub fn casca_curso_notas_gravar(
    course_id: String,
    rel: String,
    conteudo: String,
    mtime: Option<f64>,
    revisao: Option<String>,
) -> Result<NotaCurso, String> {
    gravar_nota(&pasta_raiz_nota(&crate::dir_casca(), &course_id, None)?, &rel, &conteudo, mtime, revisao)
}

/// Revela a nota no gerenciador de arquivos do sistema.
#[tauri::command]
pub fn casca_curso_revelar(course_id: String, rel: String) -> Result<(), String> {
    let caminho = caminho_nota(&pasta_raiz_nota(&crate::dir_casca(), &course_id, None)?, &rel)?;
    crate::abrir_so::revelar(&caminho)
        .map_err(|e| format!("casca_curso_revelar: revelar {rel:?} falhou: {e}"))
}

/// Valida a pasta da matéria para o reveal (achado 12/P2): string não
/// vazia (após trim) e diretório existente. Erro nomeia o recebido e
/// o esperado, no estilo da casa.
pub fn pasta_abrir_validar(pasta: &str) -> Result<String, String> {
    let limpo = pasta.trim();
    if limpo.is_empty() {
        return Err(format!(
            "casca_curso_pasta_abrir: recebido pasta {pasta:?}; esperado caminho da pasta da matéria (string não vazia)."
        ));
    }
    if !Path::new(limpo).is_dir() {
        return Err(format!(
            "casca_curso_pasta_abrir: recebido pasta {pasta:?}; esperado pasta existente."
        ));
    }
    Ok(limpo.to_string())
}

/// Abre a pasta da matéria no gerenciador, como o
/// `shell.openPath` do `course-reveal-folder` fiel (pdf-host.cjs).
#[tauri::command]
pub fn casca_curso_pasta_abrir(pasta: String) -> Result<(), String> {
    let pasta = pasta_abrir_validar(&pasta)?;
    let caminho = Path::new(&pasta);
    crate::abrir_so::abrir_pasta(caminho).map_err(|e| {
        format!(
            "casca_curso_pasta_abrir: abrir {pasta:?} falhou: {e}; esperado abrir a pasta no gerenciador."
        )
    })
}

#[tauri::command(async)]
pub fn casca_curso_obsidian() -> bool {
    crate::abrir_so::obsidian_disponivel()
}

/// Abre a nota no Obsidian pelo protocolo (`obsidian://open?path=…`) e, sem
/// ele, no app padrão, como o `open` do course-notes-host da 1.5.3 (#584).
#[tauri::command]
pub fn casca_curso_abrir_obsidian(course_id: String, rel: String) -> Result<(), String> {
    let caminho = caminho_nota(&pasta_raiz_nota(&crate::dir_casca(), &course_id, None)?, &rel)?;
    if casca_curso_obsidian()
        && crate::abrir_so::abrir_url(&format!(
            "obsidian://open?path={}",
            url_codar(&caminho.to_string_lossy())
        ))
        .is_ok()
    {
        return Ok(());
    }
    crate::abrir_so::abrir_caminho(&caminho)
        .map_err(|e| format!("casca_curso_abrir_obsidian: abrir {rel:?} falhou: {e}"))
}

/// Cria nota nova sem sobrescrever (o `createCourseNote` da 1.5.3): nome
/// tomado vira `NOTA_EXISTE` e o shim avança o sufixo `-2`, `-3`…
pub fn criar_nota(dir: &Path, rel: &str, conteudo: &str) -> Result<NotaCurso, String> {
    if conteudo.trim().is_empty() || conteudo.chars().count() > MAX_NOTA_CHARS {
        return Err(format!(
            "NOTA_CONTEUDO: recebido texto de {} caracteres; esperado texto não vazio de até {MAX_NOTA_CHARS} caracteres.",
            conteudo.chars().count()
        ));
    }
    let caminho = caminho_nota(dir, rel)?;
    if caminho.exists() {
        return Err(format!("NOTA_EXISTE: {rel:?} já existe; esperado nome livre."));
    }
    if let Some(pai) = caminho.parent() {
        std::fs::create_dir_all(pai)
            .map_err(|e| format!("NOTA_CAMINHO: criar {} falhou: {e}", pai.display()))?;
    }
    let mut opts = std::fs::OpenOptions::new();
    opts.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.mode(0o600);
    }
    let mut arq = opts
        .open(&caminho)
        .map_err(|e| format!("NOTA_CAMINHO: criar {rel:?} falhou: {e}"))?;
    use std::io::Write;
    arq.write_all(conteudo.as_bytes())
        .map_err(|e| format!("NOTA_CAMINHO: escrita de {rel:?} falhou: {e}"))?;
    drop(arq);
    let meta = std::fs::metadata(&caminho)
        .map_err(|e| format!("NOTA_CAMINHO: leitura de {rel:?} falhou: {e}"))?;
    let nome = rel.strip_prefix("Notas/").unwrap_or(rel);
    Ok(NotaCurso {
        rel: rel.to_string(),
        title: nome.trim_end_matches(".md").to_string(),
        content: None,
        /* O `saveNote` fiel devolve o caminho absoluto e o cartão o persiste
           em `saved.path` (exigido pela forma estrita de leitura). */
        path: Some(caminho.to_string_lossy().into_owned()),
        display_path: None,
        mtime: mtime_ms(&meta),
        revision: Some(sha256_hex(conteudo.as_bytes())?),
    })
}

#[tauri::command]
pub fn casca_curso_notas_criar(
    course_id: String,
    free_session_id: Option<String>,
    rel: String,
    conteudo: String,
) -> Result<NotaCurso, String> {
    let raiz = pasta_raiz_nota(&crate::dir_casca(), &course_id, free_session_id.as_deref())?;
    criar_nota(&raiz, &rel, &conteudo)
}

/* ---- Documento da atividade (`mesa-activity://`) ---- */

/// CSP fixa do documento de atividade, a mesma lista montada pelo shim da
/// 1.5.3. Também vai em header na resposta: direct invoke não consegue servir
/// documento sem ela, e nada aqui abre `ipc:`/`ipc.localhost` nem rede externa.
pub const CSP_ATIVIDADE: &str = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; media-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'; worker-src 'none'; trusted-types default mesa-activity-policy; require-trusted-types-for 'script'";
const MAX_ACTIVITY_HOST: usize = 78;
const SUFIXO_HOST_ATIVIDADE_WINDOWS: &str = ".mesa-activity.localhost";

/// Meta CSP + lockdown específico do Tauri antes de qualquer conteúdo. O shim
/// legítimo já traz o lockdown da 1.5.3; esta camada do host é deliberadamente
/// repetida na gravação e na resposta porque o documento gravado por direct
/// invoke pode omiti-lo e arquivos antigos podem existir de antes do hardening.
fn envelope_atividade(html: &str) -> Vec<u8> {
    let mut prelude = String::with_capacity(CSP_ATIVIDADE.len() + TAURI_LOCKDOWN_HTML.len() + 64);
    prelude.push_str("<meta http-equiv=\"Content-Security-Policy\" content=\"");
    prelude.push_str(CSP_ATIVIDADE);
    prelude.push_str("\">");
    prelude.push_str(TAURI_LOCKDOWN_HTML);
    html_com_prelude(html, &prelude)
}

fn id_atividade_valido(id: &str) -> bool {
    // Formato canônico da fiel (`act`/`pv`); `prv` é a exceção documentada de
    // compatibilidade do porte, que já emitiu prévias com esse prefixo.
    let resto = id
        .strip_prefix("act-")
        .or_else(|| id.strip_prefix("pv-"))
        .or_else(|| id.strip_prefix("prv-"));
    let Some(resto) = resto else { return false };
    (3..=64).contains(&resto.len())
        && resto.bytes().next().is_some_and(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
        && resto.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

fn caminho_doc_atividade(dir: &Path, id: &str, versao: u64) -> Result<PathBuf, String> {
    if !id_atividade_valido(id) {
        return Err(format!(
            "casca_atividade_doc: recebido id {id:?}; esperado (act|pv|prv)-<id minúsculo de 3 a 64 caracteres>."
        ));
    }
    if versao == 0 || versao > 1_000_000 {
        return Err(format!(
            "casca_atividade_doc: recebido versão {versao}; esperado inteiro de 1 a 1000000."
        ));
    }
    Ok(dir.join("activity-docs").join(format!("{id}-v{versao}.html")))
}

pub fn gravar_doc_atividade(dir: &Path, id: &str, versao: u64, html: &str) -> Result<(), String> {
    let caminho = caminho_doc_atividade(dir, id, versao)?;
    if html.len() > 512 * 1024 {
        return Err(format!(
            "casca_atividade_doc_gravar: recebido {} bytes; esperado documento de até 524288 bytes.",
            html.len()
        ));
    }
    if let Some(pai) = caminho.parent() {
        std::fs::create_dir_all(pai)
            .map_err(|e| format!("casca_atividade_doc_gravar: criar {} falhou: {e}", pai.display()))?;
    }
    gravar_atomico(&caminho, &envelope_atividade(html))
        .map_err(|e| format!("casca_atividade_doc_gravar: escrita falhou: {e}"))
}

#[tauri::command]
pub fn casca_atividade_doc_gravar(id: String, versao: u64, html: String) -> Result<(), String> {
    gravar_doc_atividade(&dir_casca(), &id, versao, &html)
}

/* ---- Autorização do `ler_pdf` do tutor (fatia 12, nº 10) ---- */

/// PDF resolvido para o executor: caminho canônico e o stat da identidade
/// do cache do leitor (caminho + mtime + tamanho, como na fiel).
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfResolvido {
    pub caminho: String,
    pub mtime_ms: u64,
    pub tamanho: u64,
}

pub(crate) const PDF_MAX_BYTES_RESOLVER: u64 = 80 * 1024 * 1024;

fn pdf_recusa(recebido: &str) -> String {
    format!(
        "PDF recusado: recebi {recebido:?}. Esperado: um PDF da biblioteca da Mesa, ou um .pdf na mesma pasta de um PDF que a biblioteca já autorizou (caminho absoluto, sem (p. N) nem #page=). Para autorizar outro arquivo, abra-o na Mesa."
    )
}

/// Tira `file://`, `(p. N)` e `#page=N` do caminho que o modelo colou (fiel).
fn pdf_sem_decoracao(bruto: &str) -> String {
    let mut texto = bruto.trim().to_string();
    if texto.to_ascii_lowercase().starts_with("file:") {
        if let Some(depois) = texto.get(5..) {
            let depois = depois.trim_start_matches('/');
            texto = if depois.is_empty() {
                depois.to_string()
            } else {
                format!("/{depois}")
            };
        }
        // Query/fragmento só existem no `file:`; o `#` de `Aula #3.pdf` fica.
        if let Some(pos) = texto.find(['?', '#']) {
            // Fragmento `#page=` é decoração; outro `#` pode ser nome: corta só ? e #page=.
            let resto = &texto[pos..];
            if texto[..pos].ends_with(".pdf") || resto.starts_with("#page=") || texto.as_bytes().get(pos) == Some(&b'?') {
                texto.truncate(pos);
            }
        }
    }
    // `(p. N)` no fim (regex fiel, sem o regex crate).
    let baixo = texto.to_ascii_lowercase();
    if baixo.ends_with(')') {
        if let Some(inicio) = baixo.rfind("(p.") {
            let miolo = texto[inicio + 3..texto.len() - 1].trim();
            if !miolo.is_empty() && miolo.bytes().all(|b| b.is_ascii_digit()) {
                texto.truncate(inicio);
                texto = texto.trim_end().to_string();
            }
        }
    }
    if let Some(inicio) = baixo.rfind("#page=") {
        let miolo = &texto[inicio + 6..];
        if !miolo.is_empty() && miolo.bytes().all(|b| b.is_ascii_digit()) {
            texto.truncate(inicio);
            texto = texto.trim_end().to_string();
        }
    }
    texto.trim().to_string()
}

fn pdf_eh_caminho(bruto: &str) -> bool {
    let limpo = pdf_sem_decoracao(bruto);
    limpo.to_ascii_lowercase().ends_with(".pdf")
}

/// A razão de rejeição do arquivo, com os textos fiéis; vazio quando pode ler.
fn pdf_razao_rejeicao(caminho: &Path) -> String {
    let info = match std::fs::metadata(caminho) {
        Ok(info) => info,
        Err(erro) => return format!("Não abri o arquivo ({erro}). Esperado: um .pdf existente de até 80 MB que comece com %PDF."),
    };
    if !info.is_file() {
        return "Esperado: um arquivo, não uma pasta.".to_string();
    }
    if info.len() < 5 || info.len() > PDF_MAX_BYTES_RESOLVER {
        return format!("O arquivo tem {} bytes. Esperado: entre 5 bytes e 80 MB.", info.len());
    }
    let mut cabeca = [0u8; 4];
    match std::fs::File::open(caminho).and_then(|mut f| {
        use std::io::Read;
        f.read_exact(&mut cabeca)
    }) {
        Ok(()) if &cabeca == b"%PDF" => String::new(),
        _ => "Esperado: o arquivo começar com %PDF.".to_string(),
    }
}

/// Núcleo puro do `resolveTutorPdf` (pdf-read-path.cjs): exatos só por inteiro;
/// biblioteca libera a pasta irmã. Reutilizado por `casca_pdf_resolver`,
/// `ler_pdf(finalidade="tutor")` e `caderno_fundo.rs` (S1-C).
pub(crate) fn resolver_pdf_com(
    caminho: &str,
    biblioteca: &[PathBuf],
    exatos: &[PathBuf],
) -> Result<PdfResolvido, String> {
    if caminho.trim().is_empty() {
        return Err(pdf_recusa(caminho));
    }
    let limpo = pdf_sem_decoracao(caminho);
    let mut chaves: Vec<PathBuf> = Vec::new();
    let mut pastas: Vec<PathBuf> = Vec::new();
    for entrada in exatos.iter().chain(biblioteca.iter()) {
        if let Ok(real) = crate::caminho::canonico(entrada) {
            chaves.push(real);
        }
    }
    for entrada in biblioteca {
        if let Ok(real) = crate::caminho::canonico(entrada) {
            if let Some(pai) = real.parent() {
                pastas.push(pai.to_path_buf());
            }
        }
    }
    let devolver = |real: PathBuf| -> Result<PdfResolvido, String> {
        let info = std::fs::metadata(&real)
            .map_err(|erro| format!("Não abri o arquivo ({erro}). Esperado: um .pdf existente de até 80 MB que comece com %PDF."))?;
        let mtime_ms = info
            .modified()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        Ok(PdfResolvido {
            caminho: real.to_string_lossy().into_owned(),
            mtime_ms,
            tamanho: info.len(),
        })
    };
    if let Ok(real) = crate::caminho::canonico(&limpo) {
        if chaves.contains(&real) {
            let porque = pdf_razao_rejeicao(&real);
            if porque.is_empty() {
                return devolver(real);
            }
            return Err(format!("PDF recusado: recebi {caminho:?}. {porque}"));
        }
        if pdf_eh_caminho(&real.to_string_lossy())
            && real.parent().is_some_and(|pai| pastas.iter().any(|p| p == pai))
        {
            let porque = pdf_razao_rejeicao(&real);
            if porque.is_empty() {
                return devolver(real);
            }
            return Err(format!("PDF recusado: recebi {caminho:?}. {porque}"));
        }
    }
    Err(pdf_recusa(caminho))
}

#[tauri::command(async)]
pub fn casca_pdf_resolver(
    estado: tauri::State<'_, crate::EstadoConfig>,
    concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>,
    caminho: String,
    sessao: Option<String>,
) -> Result<PdfResolvido, String> {
    let dir = estado.0.lock().map(|c| c.casca_dir.clone()).unwrap_or_default();
    let biblioteca = concessoes.biblioteca_pdf();
    let exatos = concessoes.exatos_com_chat(Path::new(&dir), sessao.as_deref());
    resolver_pdf_com(&caminho, &biblioteca, &exatos)
}

/// Id e versão do host canônico da atividade. A versão é o sufixo final
/// `--v<dígitos>`, 1..1.000.000 sem zero à esquerda; o id segue o formato do
/// store e o host sem sufixo cabe no teto de 78 bytes da #89. No Windows o
/// workaround do wry traz `<id>--v<n>.mesa-activity.localhost`; aceitar essa
/// forma não abre subdomínio extra: depois de cortar o sufixo exato, o núcleo
/// não pode ter ponto nenhum.
fn parse_host_atividade(host: &str) -> Option<(String, u64)> {
    if host.is_empty() || host.contains('%') {
        return None;
    }
    let (nucleo, teto) = match host.strip_suffix(SUFIXO_HOST_ATIVIDADE_WINDOWS) {
        Some(base) => (base, MAX_ACTIVITY_HOST + SUFIXO_HOST_ATIVIDADE_WINDOWS.len()),
        None => (host, MAX_ACTIVITY_HOST),
    };
    if host.len() > teto || nucleo.is_empty() || nucleo.contains('.') {
        return None;
    }
    let (id, texto) = nucleo.rsplit_once("--v")?;
    if texto.is_empty() || texto.len() > 7 || !texto.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    if texto.len() > 1 && texto.starts_with('0') {
        return None;
    }
    let versao: u64 = texto.parse().ok()?;
    if !(1..=1_000_000).contains(&versao) || !id_atividade_valido(id) {
        return None;
    }
    Some((id.to_string(), versao))
}

/// Query estrita do artefato: somente `theme=system|light|dark` e o acento
/// enumerado pelo núcleo atual (`graphite`/`violet`), sem repetição nem par solto.
/// Allowlist confirmada na 1.5.3 em `desk/activity-protocol.cjs:140-181` e
/// `desk/src/activity-messages.mjs:22-26`.
fn query_atividade_valida(query: Option<&str>) -> bool {
    let Some(query) = query else { return true };
    if query.is_empty() {
        return false;
    }
    let mut tema_visto = false;
    let mut acento_visto = false;
    for par in query.split('&') {
        let Some((chave, valor)) = par.split_once('=') else { return false };
        let valido = match chave {
            "theme" if !tema_visto => {
                tema_visto = true;
                matches!(valor, "system" | "light" | "dark")
            }
            "accent" if !acento_visto => {
                acento_visto = true;
                matches!(valor, "graphite" | "violet")
            }
            _ => false,
        };
        if !valido {
            return false;
        }
    }
    true
}

fn resposta_atividade(
    status: tauri::http::StatusCode,
    tipo: &'static str,
    corpo: Vec<u8>,
) -> tauri::http::Response<Vec<u8>> {
    tauri::http::Response::builder()
        .status(status)
        .header(tauri::http::header::CONTENT_TYPE, tipo)
        .header(tauri::http::header::CONTENT_SECURITY_POLICY, CSP_ATIVIDADE)
        .header(tauri::http::header::X_CONTENT_TYPE_OPTIONS, "nosniff")
        .body(corpo)
        .expect("resposta vazia do protocolo mesa-activity")
}

fn atividade_nao_encontrada() -> tauri::http::Response<Vec<u8>> {
    resposta_atividade(
        tauri::http::StatusCode::NOT_FOUND,
        "text/plain; charset=utf-8",
        "não encontrado".as_bytes().to_vec(),
    )
}

fn responder_atividade_base(
    dir: &Path,
    pedido: tauri::http::Request<Vec<u8>>,
) -> tauri::http::Response<Vec<u8>> {
    if pedido.method() != tauri::http::Method::GET {
        return resposta_atividade(
            tauri::http::StatusCode::METHOD_NOT_ALLOWED,
            "text/plain; charset=utf-8",
            "método não permitido".as_bytes().to_vec(),
        );
    }
    let uri = pedido.uri();
    let resolvido = autoridade_custom(uri, "mesa-activity").and_then(parse_host_atividade);
    let forma_valida = uri.path() == "/index.html" && query_atividade_valida(uri.query());
    let Some((id, versao)) = resolvido.filter(|_| forma_valida) else {
        return atividade_nao_encontrada();
    };
    let arquivo = caminho_doc_atividade(dir, &id, versao)
        .expect("host estrito de atividade produziu caminho inválido");
    match ler_bytes_com_retry(&arquivo).ok().and_then(|bytes| String::from_utf8(bytes).ok()) {
        Some(html) => resposta_atividade(
            tauri::http::StatusCode::OK,
            "text/html; charset=utf-8",
            envelope_atividade(&html),
        ),
        None => atividade_nao_encontrada(),
    }
}

/// Linha de evidência direta do handler Rust no modo de prova anti-loopback
/// (`antiloopback-<porta>`): o harness lê o stderr para provar que os alvos
/// sem porta chegaram ao Rust, e não a erro de rede/porta 80. Pura para teste.
fn linha_anti_loopback_rust(host: &str, status: u16, caminho: &str) -> String {
    format!("[anti-loopback-rust] host={host} status={status} caminho={caminho}")
}

fn responder_atividade_evidenciando(
    dir: &Path,
    pedido: tauri::http::Request<Vec<u8>>,
    prova: bool,
    mut registrar: impl FnMut(&str),
) -> tauri::http::Response<Vec<u8>> {
    let host = pedido
        .uri()
        .authority()
        .map(|autoridade| autoridade.as_str().to_string())
        .unwrap_or_default();
    let caminho = pedido.uri().path().to_string();
    let resposta = responder_atividade_base(dir, pedido);
    if prova {
        registrar(&linha_anti_loopback_rust(
            &host,
            resposta.status().as_u16(),
            &caminho,
        ));
    }
    resposta
}

/// O manipulador do esquema `mesa-activity`: serve somente o documento gravado
/// para `<id>--v<versão>/index.html` (um site por revisão, como na 1.5.3). O
/// wry reverte o workaround do Windows antes daqui, então a validação é sempre
/// na autoridade canônica `mesa-activity://`, sem userinfo nem porta (o
/// fragmento `#…` é descartado no parse de `http::Uri` antes do handler); a
/// forma `<id>--v<n>.mesa-activity.localhost` é aceita só com esse sufixo exato.
/// No modo de prova `antiloopback-<porta>` emite `[anti-loopback-rust]` no
/// stderr com host/status/caminho de cada pedido; em produção fica inerte.
pub fn responder_atividade(
    dir: &Path,
    pedido: tauri::http::Request<Vec<u8>>,
) -> tauri::http::Response<Vec<u8>> {
    let prova = {
        #[cfg(any(feature = "prova-sondas", debug_assertions))]
        {
            crate::janela::porta_prova_antiloopback_ativa().is_some()
        }
        #[cfg(not(any(feature = "prova-sondas", debug_assertions)))]
        {
            false
        }
    };
    responder_atividade_evidenciando(dir, pedido, prova, |linha| eprintln!("{linha}"))
}

fn url_codar(texto: &str) -> String {
    let mut saida = String::new();
    for b in texto.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' | b'/' => {
                saida.push(b as char)
            }
            _ => saida.push_str(&format!("%{b:02X}")),
        }
    }
    saida
}

/* ---- Caderno do tutor (`ler_caderno`, fatia 12 nº 10) ----
   O Rust faz só o I/O que a janela não faz: caminho real, stat, leitura do
   `.xopp` e a exportação pelo Xournal++ sobre a cópia higienizada (o parser
   do XML e a lista branca vivem em caderno-shim.mjs, fiéis ao host). */

/// Caminho canônico ou `None` (a comparação da lista conhecida no executor).
#[tauri::command]
pub fn casca_caminho_real(caminho: String) -> Option<String> {
    crate::caminho::canonico(&caminho)
        .ok()
        .map(|p| p.to_string_lossy().into_owned())
}

/// Stat simples para o executor: tamanho, mtime e se é arquivo regular.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatSimples {
    pub tamanho: u64,
    pub mtime_ms: u64,
    pub eh_arquivo: bool,
}

#[tauri::command]
pub fn casca_stat_simples(caminho: String) -> Option<StatSimples> {
    let info = std::fs::metadata(&caminho).ok()?;
    let mtime_ms = info
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    Some(StatSimples {
        tamanho: info.len(),
        mtime_ms,
        eh_arquivo: info.is_file(),
    })
}

/// Teto de bytes comprimidos do `.xopp` lido em `ler_xopp`, alinhado ao teto
/// de XML da 1.5.3 (`notebook-tool.mjs`): 32 MiB no descritor único.
pub const MAX_XOPP_COMPRIMIDO_BYTES: u64 = crate::caderno_fundo::NOTEBOOK_MAX_XML_BYTES as u64;

fn descomprimir_gzip_com_teto(bytes: &[u8], limite: usize) -> Result<Vec<u8>, String> {
    use std::io::Read;
    let mut saida = Vec::new();
    flate2::read::MultiGzDecoder::new(bytes)
        .take(limite as u64)
        .read_to_end(&mut saida)
        .map_err(|erro| format!("gzip inválido ({erro})"))?;
    Ok(saida)
}

fn validar_bytes_xopp(bytes: &[u8]) -> Result<String, crate::caderno_fundo::ErroXmlCaderno> {
    crate::caderno_fundo::descomprimir_e_validar_xml(
        bytes,
        crate::caderno_fundo::NOTEBOOK_MAX_XML_BYTES,
        descomprimir_gzip_com_teto,
    )
}

/// Lê o `.xopp` de um único descritor (`O_NOFOLLOW`/`O_NONBLOCK` em Unix):
/// stat e leitura não reabrem o caminho, e o teto vale também se o arquivo
/// crescer depois do stat.
fn ler_bytes_xopp_com_limite(real: &Path, caminho: &str) -> Result<Vec<u8>, String> {
    use std::io::Read;
    let arq = crate::concessoes::abrir_arquivo_sem_seguir(real).map_err(|erro| {
        format!("ler_xopp: leitura falhou: {erro}")
    })?;
    let info = arq.metadata().map_err(|erro| format!("ler_xopp: {erro}"))?;
    if !info.is_file() {
        return Err(format!(
            "ler_xopp: recebido caminho {caminho:?}; esperado um arquivo, não uma pasta."
        ));
    }
    if info.len() > MAX_XOPP_COMPRIMIDO_BYTES {
        return Err(format!(
            "ler_xopp: [tooLarge] recebido {} bytes; esperado um .xopp de até {} bytes comprimidos.",
            info.len(),
            MAX_XOPP_COMPRIMIDO_BYTES
        ));
    }
    let mut bytes = Vec::new();
    arq.take(MAX_XOPP_COMPRIMIDO_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|erro| format!("ler_xopp: leitura falhou: {erro}"))?;
    if bytes.len() as u64 > MAX_XOPP_COMPRIMIDO_BYTES {
        return Err(format!(
            "ler_xopp: [tooLarge] recebido mais de {} bytes; esperado um .xopp de até {} bytes comprimidos.",
            MAX_XOPP_COMPRIMIDO_BYTES,
            MAX_XOPP_COMPRIMIDO_BYTES
        ));
    }
    Ok(bytes)
}

fn autorizar_xopp_canonico(
    caminho: &str,
    concessoes: &crate::concessoes::EstadoConcessoes,
) -> Result<PathBuf, String> {
    let real = crate::caminho::canonico(caminho).map_err(|erro| {
        format!("ler_xopp: recebido caminho {caminho:?}; esperado um .xopp existente ({erro}).")
    })?;
    if !concessoes.autorizado_xopp(&real) {
        return Err(format!(
            "ler_xopp: [forbidden] recebido caminho {caminho:?}; esperado um .xopp conhecido pelo host (diálogo nativo, estado/pending ou ponte Ambitus)."
        ));
    }
    Ok(real)
}

fn ler_xopp_validado(
    caminho: &str,
    concessoes: &crate::concessoes::EstadoConcessoes,
) -> Result<(PathBuf, Vec<u8>, String), String> {
    let real = autorizar_xopp_canonico(caminho, concessoes)?;
    let bytes = ler_bytes_xopp_com_limite(&real, caminho)?;
    let xml = validar_bytes_xopp(&bytes).map_err(|erro| format!("ler_xopp: [{}] {erro}", erro.codigo()))?;
    Ok((real, bytes, xml))
}

/// Lê o `.xopp` em bytes crus (`tauri::ipc::Response`), como o `ler_pdf`:
/// canonicaliza, exige caminho na allowlist canônica do host, confere regular
/// no descritor único, aplica o teto comprimido de 32 MiB e pré-valida ZIP
/// `PK`, XML <= 32 MiB e `DOCTYPE`/`ENTITY` em todos os membros gzip.
#[tauri::command(async)]
pub fn ler_xopp(
    concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>,
    caminho: String,
) -> Result<tauri::ipc::Response, String> {
    let (_, bytes, _) = ler_xopp_validado(&caminho, &concessoes)?;
    Ok(tauri::ipc::Response::new(bytes))
}

/// Anexo informado pelo renderer (mantido para compatibilidade de IPC; ignorado
/// na exportação em favor das cópias canônicas de `caderno_fundo::higienizar_fundos`).
#[derive(Deserialize)]
#[allow(dead_code)]
pub struct AnexoCaderno {
    pub de: String,
    pub para: String,
}

/// Retorno IPC da exportação: PNG em base64 e se algum fundo foi recusado
/// pela lista branca do host (`backgroundIgnored` no JSON do renderer).
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResultadoExportacaoCaderno {
    pub png: String,
    pub background_ignored: bool,
}

fn erro_exportar_caderno(idioma: &str, pt: &str, en: &str) -> String {
    format!("mesa-ler-caderno-erro:{}", if idioma == "en" { en } else { pt })
}

fn codigo_erro_spawn(erro: &std::io::Error) -> &'static str {
    match erro.kind() {
        std::io::ErrorKind::NotFound => "ENOENT",
        std::io::ErrorKind::PermissionDenied => "EACCES",
        _ => "unknown",
    }
}

pub(crate) fn nome_reservado_windows(nome: &str) -> bool {
    let base = nome
        .split('.')
        .next()
        .unwrap_or("")
        .trim_end_matches(' ')
        .to_ascii_uppercase();
    matches!(base.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (base.len() == 4
            && (base.starts_with("COM") || base.starts_with("LPT"))
            && base.as_bytes()[3].is_ascii_digit()
            && base.as_bytes()[3] != b'0')
}

fn truncar_nome_caderno(limpo: &str) -> String {
    const TETO_BYTES: usize = 120;
    if limpo.len() <= TETO_BYTES {
        return limpo.to_string();
    }
    let minusculo = limpo.to_ascii_lowercase();
    let (haste, sufixo) = if minusculo.ends_with(".xopp") {
        (&limpo[..limpo.len() - 5], ".xopp")
    } else {
        (limpo, "")
    };
    let orcamento = TETO_BYTES.saturating_sub(sufixo.len());
    let mut corte = 0;
    for (indice, ch) in haste.char_indices() {
        let fim = indice + ch.len_utf8();
        if fim > orcamento {
            break;
        }
        corte = fim;
    }
    format!("{}{sufixo}", &haste[..corte])
}

fn sanitizar_nome_base_caderno(bruto: &str) -> String {
    let limpo: String = bruto
        .chars()
        .filter(|c| !matches!(c, '/' | '\\' | ':' | '\u{0}'..='\u{1f}' | '\u{7f}'))
        .collect();
    let aparado = limpo.trim_end_matches(['.', ' ']).to_string();
    let cortado = truncar_nome_caderno(&aparado);
    let final_limpo = cortado.trim_end_matches(['.', ' ']).to_string();
    if final_limpo.is_empty() || final_limpo == "." || final_limpo == ".." || nome_reservado_windows(&final_limpo) {
        "caderno.xopp".to_string()
    } else {
        final_limpo
    }
}

fn autorizar_pdf_canonico<'a>(
    biblioteca: &'a [PathBuf],
    exatos: &'a [PathBuf],
) -> impl Fn(&Path) -> Option<PathBuf> + 'a {
    move |candidato: &Path| {
        let texto = candidato.to_string_lossy();
        resolver_pdf_com(&texto, biblioteca, exatos)
            .ok()
            .map(|resolvido| PathBuf::from(resolvido.caminho))
    }
}

/// Resolve o executável só pela configuração/instalação do host; o campo
/// `xournal_path` do renderer fica na assinatura apenas por compatibilidade.
fn resolver_binario_exportacao_caderno(
    dir_casca: &str,
    executaveis: &crate::executaveis::EstadoExecutaveis,
    idioma: &str,
) -> Result<String, String> {
    let binario = crate::executaveis::resolver_xournal_alvo_do_dir(dir_casca, executaveis);
    if binario.trim().is_empty() {
        return Err(erro_exportar_caderno(
            idioma,
            "O Xournal++ não está configurado; esperado um caminho válido nas Configurações ou a instalação padrão.",
            "Xournal++ is not configured; expected a valid path in Settings or the default installation.",
        ));
    }
    Ok(executavel_do_app(binario))
}

/// No macOS o alvo padrão (e o que o painel escolhe) é o pacote `.app`, uma
/// pasta: serve para abrir, não para executar. O programa mora dentro dele.
fn executavel_do_app(alvo: String) -> String {
    let pacote = alvo.trim_end_matches('/');
    if pacote.ends_with(".app") {
        format!("{pacote}/Contents/MacOS/xournalpp")
    } else {
        alvo
    }
}

/// Onde fica a pasta temporária que o Xournal++ lê e escreve. No Linux é o
/// cache do usuário: o Flatpak tem um `/tmp` só dele, mesmo com acesso ao resto
/// do disco, e não acharia a cópia nem devolveria a imagem.
fn raiz_exportacao_caderno(
    plataforma: &str,
    xdg_cache: Option<PathBuf>,
    casa: Option<PathBuf>,
    temporaria: PathBuf,
) -> PathBuf {
    if plataforma != "linux" {
        return temporaria;
    }
    xdg_cache
        .filter(|pasta| pasta.is_absolute())
        .or_else(|| casa.filter(|pasta| pasta.is_absolute()).map(|pasta| pasta.join(".cache")))
        .map(|cache| cache.join("summa-nativo"))
        .unwrap_or(temporaria)
}

/// Valida o teto de XML descomprimido (32 MiB) e ausência de `<!DOCTYPE`/`<!ENTITY`
/// e higieniza `<background>` no host antes de gravar a cópia para o Xournal++.
fn preparar_exportacao_caderno(
    xml: &str,
    caminho_real: &Path,
    biblioteca: &[PathBuf],
    exatos: &[PathBuf],
    idioma: &str,
) -> Result<crate::caderno_fundo::ResultadoHigienizacao, String> {
    crate::caderno_fundo::validar_xml_caderno(xml).map_err(|erro| {
        let msg = erro.to_string();
        erro_exportar_caderno(idioma, &msg, &msg)
    })?;
    let autorizar = autorizar_pdf_canonico(biblioteca, exatos);
    let dir = caminho_real.parent().map(Path::to_path_buf).unwrap_or_default();
    Ok(crate::caderno_fundo::higienizar_fundos(
        xml,
        caminho_real,
        &dir,
        autorizar,
        |p| crate::caminho::canonico(p).ok(),
    ))
}

/// Exporta a página pelo CLI do Xournal++ sobre a cópia temporária do XML
/// higienizado no host (`caderno_fundo`), nos mesmos moldes da 1.5.3: 120 DPI,
/// prazo de 15 s com kill, stderr descartado. Devolve o PNG em base64.
#[tauri::command(async)]
pub fn casca_caderno_exportar(
    estado: tauri::State<'_, crate::EstadoConfig>,
    concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>,
    executaveis: tauri::State<'_, crate::executaveis::EstadoExecutaveis>,
    xml: String,
    pagina: u32,
    xournal_path: Option<String>,
    anexos: Option<Vec<AnexoCaderno>>,
    nome_base: String,
    idioma: String,
    caminho: Option<String>,
    sessao: Option<String>,
) -> Result<ResultadoExportacaoCaderno, String> {
    use std::io::Write;
    use std::process::{Command, Stdio};

    /* Compatibilidade de IPC: o renderer ainda envia estes campos, mas o host
       não executa caminho de binário nem higieniza XML vindos dele. O caderno
       é relido do `caminho` autorizado e os anexos saem da cópia canônica. */
    let _ = xml;
    let _ = xournal_path;
    let _ = anexos;
    let nome_base = sanitizar_nome_base_caderno(&nome_base);
    let dir_casca = estado.0.lock().map(|c| c.casca_dir.clone()).unwrap_or_default();
    let caminho_txt = caminho.as_deref().map(str::trim).filter(|c| !c.is_empty()).ok_or_else(|| {
        erro_exportar_caderno(
            &idioma,
            "Não foi possível ler o caderno. Confira o caminho e tente de novo.",
            "Could not read the notebook. Check the path and try again.",
        )
    })?;
    let (real, _bytes, xml_lido) = ler_xopp_validado(caminho_txt, &concessoes).map_err(|_| {
        erro_exportar_caderno(
            &idioma,
            "Não foi possível ler o caderno. Confira o caminho e tente de novo.",
            "Could not read the notebook. Check the path and try again.",
        )
    })?;
    let biblioteca = concessoes.biblioteca_pdf();
    let exatos = concessoes.exatos_com_chat(Path::new(&dir_casca), sessao.as_deref());
    let higienizado = preparar_exportacao_caderno(
        &xml_lido,
        &real,
        &biblioteca,
        &exatos,
        &idioma,
    )?;
    let binario = resolver_binario_exportacao_caderno(&dir_casca, &executaveis, &idioma)?;
    let unico = format!(
        "mesa-ler-caderno-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0)
    );
    let dir = raiz_exportacao_caderno(
        std::env::consts::OS,
        std::env::var_os("XDG_CACHE_HOME").map(PathBuf::from),
        std::env::home_dir(),
        std::env::temp_dir(),
    )
    .join(&unico);
    let resultado = (|| -> Result<ResultadoExportacaoCaderno, String> {
        std::fs::create_dir_all(&dir)
            .map_err(|_| erro_exportar_caderno(&idioma, "Não foi possível ler o caderno. Confira o caminho e tente de novo.", "Could not read the notebook. Check the path and try again."))?;
        let copia = dir.join(&nome_base);
        let mut gz = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::default());
        gz.write_all(higienizado.xml.as_bytes())
            .and_then(|_| gz.finish())
            .map_err(|_| erro_exportar_caderno(&idioma, "Não foi possível ler o caderno. Confira o caminho e tente de novo.", "Could not read the notebook. Check the path and try again."))
            .and_then(|bytes| {
                std::fs::write(&copia, &bytes).map_err(|_| {
                    erro_exportar_caderno(&idioma, "Não foi possível ler o caderno. Confira o caminho e tente de novo.", "Could not read the notebook. Check the path and try again.")
                })
            })?;
        for anexo in &higienizado.attach_copies {
            let destino_nome = format!("{}.{}", nome_base, anexo.nome_arquivo);
            std::fs::copy(&anexo.origem, dir.join(&destino_nome)).map_err(|_| {
                erro_exportar_caderno(
                    &idioma,
                    "Não foi possível ler o caderno. Confira o caminho e tente de novo.",
                    "Could not read the notebook. Check the path and try again.",
                )
            })?;
        }
        let binario_nome = Path::new(&binario)
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| binario.clone());
        let saida = dir.join("page.png");
        let mut filho = crate::processo::externo(&mut Command::new(&binario))
            .args([
                copia.to_string_lossy().into_owned(),
                "-n".to_string(),
                pagina.to_string(),
                format!("--export-range={pagina}"),
                "--create-img".to_string(),
                saida.to_string_lossy().into_owned(),
                "--export-png-dpi".to_string(),
                "120".to_string(),
            ])
            .env_remove("DISPLAY")
            .env_remove("WAYLAND_DISPLAY")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|erro| {
                erro_exportar_caderno(
                    &idioma,
                    &format!("o Xournal++ não iniciou: recebido {binario_nome}; esperado o binário do Xournal++ ({})", codigo_erro_spawn(&erro)),
                    &format!("Xournal++ did not start: received {binario_nome}; expected the Xournal++ binary ({})", codigo_erro_spawn(&erro)),
                )
            })?;
        let prazo = std::time::Instant::now() + std::time::Duration::from_millis(15000);
        let status = loop {
            match filho.try_wait() {
                Ok(Some(status)) => break Ok(status),
                Ok(None) => {
                    if std::time::Instant::now() >= prazo {
                        let _ = filho.kill();
                        let _ = filho.wait();
                        break Err(erro_exportar_caderno(
                            &idioma,
                            &format!("prazo de 15000 ms esgotado para a página {pagina}; esperado concluir dentro do prazo"),
                            &format!("deadline of 15000 ms exceeded for page {pagina}; expected to finish in time"),
                        ));
                    }
                    std::thread::sleep(std::time::Duration::from_millis(50));
                }
                Err(erro) => {
                    break Err(erro_exportar_caderno(
                        &idioma,
                        &format!("o Xournal++ não iniciou: recebido {binario_nome}; esperado o binário do Xournal++ ({})", codigo_erro_spawn(&erro)),
                        &format!("Xournal++ did not start: received {binario_nome}; expected the Xournal++ binary ({})", codigo_erro_spawn(&erro)),
                    ));
                }
            }
        };
        let status = status?;
        if !status.success() {
            let codigo = status.code().map(|c| c.to_string()).unwrap_or_else(|| "unknown".to_string());
            return Err(erro_exportar_caderno(
                &idioma,
                &format!("o Xournal++ falhou (código {codigo}); esperado a exportação concluir"),
                &format!("Xournal++ failed (code {codigo}); expected the export to finish"),
            ));
        }
        let png = if saida.exists() {
            saida
        } else {
            dir.join(format!("page-{pagina}.png"))
        };
        if !png.exists() {
            return Err(erro_exportar_caderno(
                &idioma,
                &format!("o Xournal++ não gerou a imagem da página {pagina}; esperado um PNG após a exportação"),
                &format!("Xournal++ produced no image for page {pagina}; expected a PNG after the export"),
            ));
        }
        let bytes = std::fs::read(&png).map_err(|_| {
            erro_exportar_caderno(&idioma, "Não foi possível ler o caderno. Confira o caminho e tente de novo.", "Could not read the notebook. Check the path and try again.")
        })?;
        Ok(ResultadoExportacaoCaderno {
            png: crate::base64_codificar(&bytes),
            background_ignored: higienizado.background_ignored,
        })
    })();
    let _ = std::fs::remove_dir_all(&dir);
    resultado
}

/* ---- Exportação da conversa (P0 da revisão da biblioteca, B11-exportchat):
   o `exportChat` fiel grava Markdown num caminho escolhido no diálogo de
   salvar (`desk/chat-export-host.cjs:76-80`); aqui mora só a escrita
   confinada e atômica desse texto — o diálogo e a costura vivem em
   `janela.rs::casca_exportar_chat`, como o `casca_escolher`. Nada disto
   passa pela lista fechada do estudo: nome de exportação não é arquivo
   JSON do estudo, e afrouxá-la aceitaria `.md` genérico onde só JSON
   pode entrar. */

/// Teto do Markdown exportado (32 MiB: cabe o texto completo e as imagens
/// marcadas embutidas em data URL da exportação fiel, sem escrita sem teto).
pub const MAX_EXPORTACAO_BYTES: usize = 32 * 1024 * 1024;

/// O nome sugerido da exportação é um nome de arquivo puro `.md` (o
/// `Mesa — <curso> — <data> <hora.mm>.md` do fiel): sem separador, sem
/// travessia, sem nome vazio. O caminho final é do diálogo, validado em
/// `gravar_exportacao`.
pub fn nome_exportacao_valido(nome: &str) -> bool {
    !nome.is_empty()
        && nome.len() <= 255
        && !nome.contains(['/', '\\'])
        && Path::new(nome).file_name().map(|n| n == nome).unwrap_or(false)
        && extensao_de_exportacao(Path::new(nome))
}

/// Conversa sai em `.md`; os cartões para o Anki, em `.txt`.
pub(crate) fn extensao_de_exportacao(caminho: &Path) -> bool {
    caminho.extension().is_some_and(|ext| ext.eq_ignore_ascii_case("md") || ext.eq_ignore_ascii_case("txt"))
}

/// Grava o texto da exportação em `caminho` (atômico): caminho absoluto
/// de arquivo `.md` ou `.txt` (nunca um diretório existente), texto dentro do teto.
pub fn gravar_exportacao(caminho: &Path, texto: &str) -> Result<(), String> {
    let esperado = format!(
        "caminho absoluto de arquivo .md ou .txt com texto de até {MAX_EXPORTACAO_BYTES} bytes"
    );
    if !caminho.is_absolute()
        || !extensao_de_exportacao(caminho)
        || caminho.is_dir()
    {
        return Err(format!(
            "casca_exportar_chat: recebido caminho {:?}; esperado {esperado}.",
            caminho.display()
        ));
    }
    if texto.len() > MAX_EXPORTACAO_BYTES {
        return Err(format!(
            "casca_exportar_chat: recebido texto de {} bytes; esperado {esperado}.",
            texto.len()
        ));
    }
    if let Some(pai) = caminho.parent() {
        std::fs::create_dir_all(pai).map_err(|e| {
            format!("casca_exportar_chat: criar {} falhou: {e}", pai.display())
        })?;
    }
    gravar_atomico(caminho, texto.as_bytes())
        .map_err(|e| format!("casca_exportar_chat: escrita de {:?} falhou: {e}", caminho.display()))
}

/// Bytes em base64 de um arquivo do livro; ausente vira `None`.
#[cfg(test)]
pub fn ler_livro(dir: &Path, id: &str, nome: &str) -> Result<Option<String>, String> {
    Ok(ler_livro_bytes(dir, id, nome)?.map(|bytes| crate::base64_codificar(&bytes)))
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn exportacao_do_caderno_executa_o_programa_de_dentro_do_app() {
        for app in ["/Applications/Xournal++.app", "/Applications/Xournal++.app/"] {
            assert_eq!(executavel_do_app(app.into()), "/Applications/Xournal++.app/Contents/MacOS/xournalpp");
        }
        assert_eq!(executavel_do_app("/usr/bin/xournalpp".into()), "/usr/bin/xournalpp");
    }

    #[test]
    fn exportacao_do_caderno_no_linux_sai_do_tmp_que_o_flatpak_nao_enxerga() {
        let raiz = |plataforma, xdg: Option<&str>, casa: Option<&str>| {
            raiz_exportacao_caderno(plataforma, xdg.map(PathBuf::from), casa.map(PathBuf::from), PathBuf::from("/tmp"))
        };
        // No Windows `/x` não é absoluto; a escolha do Linux só vale onde ela roda.
        if cfg!(unix) {
            assert_eq!(raiz("linux", None, Some("/home/ana")), PathBuf::from("/home/ana/.cache/summa-nativo"));
            assert_eq!(raiz("linux", Some("/cache"), Some("/home/ana")), PathBuf::from("/cache/summa-nativo"));
            assert_eq!(raiz("linux", Some("relativo"), Some("/home/ana")), PathBuf::from("/home/ana/.cache/summa-nativo"));
        }
        assert_eq!(raiz("linux", None, None), PathBuf::from("/tmp"));
        assert_eq!(raiz("macos", Some("/cache"), Some("/Users/ana")), PathBuf::from("/tmp"));
    }

    #[test]
    fn b3_loja_ilegivel_vai_para_a_copia_antes_de_ser_trocada() {
        let tmp = tempfile::tempdir().unwrap();
        let loja = tmp.path().join("estudo").join("cards.json");
        std::fs::create_dir_all(loja.parent().unwrap()).unwrap();
        std::fs::write(&loja, "{cortado").unwrap();
        gravar_estudo(tmp.path(), "cards.json", "{\"sessions\":{}}").unwrap();
        let copia = std::fs::read_dir(loja.parent().unwrap())
            .unwrap()
            .flatten()
            .find(|e| e.file_name().to_string_lossy().starts_with("cards.json.corrompido-"))
            .expect("cópia do ilegível");
        assert_eq!(std::fs::read_to_string(copia.path()).unwrap(), "{cortado");
        assert_eq!(std::fs::read_to_string(&loja).unwrap(), "{\"sessions\":{}}");
    }

    #[test]
    fn cartao_de_uma_janela_nao_apaga_o_da_outra() {
        let tmp = tempfile::tempdir().unwrap();
        let (a, b) = ("a".repeat(40), "b".repeat(40));
        let cartao = |id: &str, r: &str| format!(r#"{{"id":"{id}","answer":"{r}"}}"#);
        gravar_cartao(tmp.path(), &a, "principal", &cartao("card-1", ""), 200).unwrap();
        gravar_cartao(tmp.path(), &b, "lateral", &cartao("card-9", "sim"), 200).unwrap();
        gravar_cartao(tmp.path(), &a, "principal", &cartao("card-2", ""), 200).unwrap();
        gravar_cartao(tmp.path(), &a, "principal", &cartao("card-1", "x"), 200).unwrap();
        let ler = || -> Value { serde_json::from_str(&ler_estudo(tmp.path(), "cards.json").unwrap().unwrap()).unwrap() };
        assert_eq!(
            ler(),
            serde_json::json!({"sessions": {
                a.clone(): {"session": "principal", "cards": [{"id": "card-1", "answer": "x"}, {"id": "card-2", "answer": ""}]},
                b.clone(): {"session": "lateral", "cards": [{"id": "card-9", "answer": "sim"}]},
            }})
        );
        gravar_cartao(tmp.path(), &a, "principal", &cartao("card-3", ""), 2).unwrap();
        let ids: Vec<_> = ler()["sessions"][&a]["cards"].as_array().unwrap().iter().map(|c| c["id"].clone()).collect();
        assert_eq!(ids, ["card-2", "card-3"]);
        assert!(gravar_cartao(tmp.path(), "../x", "s", &cartao("card-1", ""), 200).is_err());
        /* Loja fora do formato conta como vazia. */
        gravar_estudo(tmp.path(), "cards.json", "[]").unwrap();
        gravar_cartao(tmp.path(), &a, "principal", &cartao("card-4", ""), 200).unwrap();
        assert_eq!(ler()["sessions"][&a]["cards"][0]["id"], "card-4");
    }

    /* Os pedidos das duas janelas chegam em qualquer ordem à thread principal, um
       por vez: a loja termina com a última versão de cada cartão, sem perder os
       das outras conversas nem passar do teto. */
    #[test]
    fn cartoes_de_duas_janelas_em_qualquer_ordem_ficam_todos() {
        let mut semente = 20_261_223_u64;
        let mut sorteio = |n: u64| {
            semente = semente.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1);
            (semente >> 33) % n
        };
        for volta in 0..40 {
            let tmp = tempfile::tempdir().unwrap();
            let mut deve: std::collections::BTreeMap<String, Vec<(String, u64)>> = Default::default();
            for passo in 0..30 {
                let chave = ["a", "b", "c"][sorteio(3) as usize].repeat(40);
                let id = format!("card-{}", sorteio(6));
                gravar_cartao(tmp.path(), &chave, "s", &format!(r#"{{"id":"{id}","n":{passo}}}"#), 4).unwrap();
                let lista = deve.entry(chave).or_default();
                match lista.iter_mut().find(|(outro, _)| *outro == id) {
                    Some(antigo) => antigo.1 = passo,
                    None => lista.push((id, passo)),
                }
                if lista.len() > 4 {
                    lista.remove(0);
                }
            }
            let loja: Value = serde_json::from_str(&ler_estudo(tmp.path(), "cards.json").unwrap().unwrap()).unwrap();
            for (chave, lista) in &deve {
                let ha: Vec<_> = loja["sessions"][chave]["cards"].as_array().unwrap().iter()
                    .map(|c| (c["id"].as_str().unwrap().to_string(), c["n"].as_u64().unwrap())).collect();
                assert_eq!(&ha, lista, "volta {volta}, conversa {chave}");
            }
        }
    }

    #[test]
    fn b3_cartoes_de_muitas_conversas_passam_de_8_mib() {
        let tmp = tempfile::tempdir().unwrap();
        let texto = format!("{{\"sessions\":\"{}\"}}", "x".repeat(9 * 1024 * 1024));
        gravar_estudo(tmp.path(), "cards.json", &texto).unwrap();
        assert_eq!(ler_estudo(tmp.path(), "cards.json").unwrap(), Some(texto.clone()));
        /* Só a loja que junta todas as conversas tem o teto maior. */
        assert!(gravar_estudo(tmp.path(), "review.json", &texto).is_err());
    }

    #[test]
    fn b3_loja_que_nao_se_leu_nao_e_regravada() {
        let tmp = tempfile::tempdir().unwrap();
        let loja = tmp.path().join("estudo").join("review.json");
        std::fs::create_dir_all(loja.parent().unwrap()).unwrap();
        let grande = format!("\"{}\"", "x".repeat(MAX_ESTUDO_BYTES));
        std::fs::write(&loja, &grande).unwrap();
        assert!(ler_estudo(tmp.path(), "review.json").is_err());
        assert!(gravar_estudo(tmp.path(), "review.json", "{}").is_err(), "o shim leu vazio");
        assert_eq!(std::fs::metadata(&loja).unwrap().len(), grande.len() as u64);
    }

    fn dir_teste(rotulo: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "summa-estudo-{rotulo}-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0)
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn gzip_teste(bytes: &[u8]) -> Vec<u8> {
        use std::io::Write;
        let mut gz = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::default());
        gz.write_all(bytes).unwrap();
        gz.finish().unwrap()
    }

    #[test]
    fn livro_referencia_existe_usa_lstat_sem_seguir_link() {
        let dir = dir_teste("livroreferencia");
        let id = "a".repeat(64);
        let pasta = dir.join("livros").join(&id);
        std::fs::create_dir_all(&pasta).unwrap();
        assert!(!livro_referencia_existe(&dir, &id));
        std::fs::write(pasta.join("livro.pdf"), "%PDF-1.4").unwrap();
        assert!(!livro_referencia_existe(&dir, &id));
        std::fs::write(pasta.join("indice.json"), "{}").unwrap();
        assert!(livro_referencia_existe(&dir, &id));
        assert!(!livro_referencia_existe(&dir, "../fora"));
        assert!(!livro_referencia_existe(&dir, &id.to_uppercase()));

        #[cfg(unix)]
        {
            let alvo = dir.join("fora");
            std::fs::create_dir_all(&alvo).unwrap();
            std::fs::write(alvo.join("livro.pdf"), "%PDF-1.4").unwrap();
            std::fs::write(alvo.join("indice.json"), "{}").unwrap();

            let link_pdf = pasta.join("livro.pdf");
            std::fs::remove_file(&link_pdf).unwrap();
            std::os::unix::fs::symlink(alvo.join("livro.pdf"), &link_pdf).unwrap();
            assert!(!livro_referencia_existe(&dir, &id), "link em livro.pdf não conta");
            std::fs::remove_file(&link_pdf).unwrap();
            std::fs::write(&link_pdf, "%PDF-1.4").unwrap();

            let link_indice = pasta.join("indice.json");
            std::fs::remove_file(&link_indice).unwrap();
            std::os::unix::fs::symlink(alvo.join("indice.json"), &link_indice).unwrap();
            assert!(!livro_referencia_existe(&dir, &id), "link em indice.json não conta");

            let id_link = "b".repeat(64);
            let link_pasta = dir.join("livros").join(&id_link);
            std::os::unix::fs::symlink(&alvo, &link_pasta).unwrap();
            assert!(!livro_referencia_existe(&dir, &id_link), "pasta do livro como link não conta");
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn pdf_notes_por_link_recusa_outros_arquivos_nao() {
        let dir = dir_teste("symlinkloja");
        let pasta_estudo = dir.join("estudo");
        std::fs::create_dir_all(&pasta_estudo).unwrap();
        let alvo = pasta_estudo.join("alvo.json");
        std::fs::write(&alvo, "{}").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(&alvo, pasta_estudo.join("pdf-notes.json")).unwrap();
        #[cfg(not(unix))]
        {
            let _ = std::fs::remove_dir_all(&dir);
            return;
        }
        let erro = ler_estudo(&dir, "pdf-notes.json").unwrap_err();
        assert!(erro.contains("link simbólico"), "erro: {erro}");
        #[cfg(unix)]
        std::os::unix::fs::symlink(&alvo, pasta_estudo.join("review.json")).unwrap();
        assert_eq!(ler_estudo(&dir, "review.json").unwrap(), Some("{}".to_string()));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn pasta_abrir_validar_recusas_nomeadas() {
        let dir = dir_teste("pastaabrir");
        assert_eq!(
            pasta_abrir_validar(dir.to_str().unwrap()),
            Ok(dir.to_string_lossy().into_owned())
        );
        let arquivo = dir.join("x.pdf");
        std::fs::write(&arquivo, "x").unwrap();
        let erro_arquivo = pasta_abrir_validar(arquivo.to_str().unwrap()).unwrap_err();
        assert!(erro_arquivo.contains("pasta existente"), "erro: {erro_arquivo}");
        let erro_ausente = pasta_abrir_validar("/nao/existe/na-maquina").unwrap_err();
        assert!(erro_ausente.contains("/nao/existe/na-maquina"), "erro: {erro_ausente}");
        let erro_vazia = pasta_abrir_validar("  ").unwrap_err();
        assert!(erro_vazia.contains("não vazia"), "erro: {erro_vazia}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn estudo_ler_gravar_e_recusas() {
        let dir = dir_teste("lergravar");
        assert_eq!(ler_estudo(&dir, "pdf-notes.json"), Ok(None));
        gravar_estudo(&dir, "pdf-notes.json", "{\"curso-b1\":[]}").unwrap();
        assert_eq!(
            ler_estudo(&dir, "pdf-notes.json").unwrap(),
            Some("{\"curso-b1\":[]}".to_string())
        );
        let fora = gravar_estudo(&dir, "../config.json", "{}").unwrap_err();
        assert!(fora.contains("esperado um de"), "{fora}");
        let invalido = gravar_estudo(&dir, "review.json", "{quebrado").unwrap_err();
        assert!(invalido.contains("JSON inválido"), "{invalido}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn chat_library_simbolica_recusa() {
        // Espelho do `read()` fiel de `chat-library.cjs`: link é erro
        // nomeado, nunca o conteúdo do alvo; arquivo regular lê normal,
        // e gravar por cima substitui o link sem tocar o alvo.
        let dir = dir_teste("chatliblink");
        let estudo = dir.join("estudo");
        std::fs::create_dir_all(&estudo).unwrap();
        let alvo = dir.join("alvo.json");
        std::fs::write(&alvo, b"{\"version\":9,\"items\":{}}").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(&alvo, estudo.join("chat-library.json")).unwrap();
        #[cfg(not(unix))]
        {
            let _ = &alvo;
            let _ = std::fs::remove_dir_all(&dir);
            return;
        }
        let recusado = ler_estudo(&dir, "chat-library.json").unwrap_err();
        assert!(recusado.contains("link simbólico"), "{recusado}");
        gravar_estudo(&dir, "chat-library.json", "{\"version\":1,\"items\":{}}").unwrap();
        assert_eq!(
            ler_estudo(&dir, "chat-library.json").unwrap(),
            Some("{\"version\":1,\"items\":{}}".to_string()),
            "gravar por cima do link substitui o link, não escreve no alvo"
        );
        assert_eq!(
            String::from_utf8(std::fs::read(&alvo).unwrap()).unwrap(),
            "{\"version\":9,\"items\":{}}"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn livro_roundtrip_e_lista() {
        let dir = dir_teste("livro");
        let id = "a".repeat(64);
        assert!(listar_livros(&dir).is_empty());
        gravar_livro(&dir, &id, "indice.json", &crate::base64_codificar(b"{\"titulo\":\"T\"}")).unwrap();
        gravar_livro(&dir, &id, "livro.pdf", &crate::base64_codificar(b"%PDF-falso")).unwrap();
        assert_eq!(listar_livros(&dir), vec![id.clone()]);
        let lido = ler_livro(&dir, &id, "livro.pdf").unwrap().unwrap();
        assert_eq!(base64_decodificar(&lido).unwrap(), b"%PDF-falso".to_vec());
        let ruim = gravar_livro(&dir, "curto", "livro.pdf", "Zm9v").unwrap_err();
        assert!(ruim.contains("sha256"), "{ruim}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn nota_cria_le_e_regrava_com_revisao() {
        let dir = dir_teste("nota");
        let criada = criar_nota(&dir, "Notas/Aula 1.md", "# Aula 1\n\nTexto.\n").unwrap();
        assert_eq!(criada.title, "Aula 1");
        assert_eq!(criada.path.as_deref().map(Path::new), Some(dir.join("Notas").join("Aula 1.md").as_path()));
        let existe = criar_nota(&dir, "Notas/Aula 1.md", "# Outra\n").unwrap_err();
        assert!(existe.contains("NOTA_EXISTE"), "{existe}");
        let lida = ler_nota(&dir, "Notas/Aula 1.md").unwrap();
        assert_eq!(lida.content.as_deref(), Some("# Aula 1\n\nTexto.\n"));
        let revisao = lida.revision.clone().unwrap();
        gravar_nota(&dir, "Notas/Aula 1.md", "# Aula 1 editada\n", None, Some(revisao.clone())).unwrap();
        let conflito = gravar_nota(&dir, "Notas/Aula 1.md", "# Terceira\n", None, Some(revisao)).unwrap_err();
        assert!(conflito.contains("NOTA_MUDOU"), "{conflito}");
        assert_eq!(listar_notas(&dir).len(), 1);
        let travessia = ler_nota(&dir, "Notas/../config.json").unwrap_err();
        assert!(travessia.contains("NOTA_CAMINHO"), "{travessia}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn notas_usam_a_pasta_configurada_sem_misturar_materias_ou_livre() {
        let dir = dir_teste("notas-por-materia");
        let calculo = dir.join("Cálculo sintético");
        let algebra = dir.join("Álgebra sintética");
        let livre = dir.join("free").join("sessao-notas");
        for pasta in [&calculo, &algebra, &livre] {
            std::fs::create_dir_all(pasta).unwrap();
        }
        std::fs::write(dir.join("config.json"), serde_json::json!({
            "courses": [
                {"id": "calculo", "path": calculo},
                {"id": "algebra", "path": algebra}
            ]
        }).to_string()).unwrap();
        let rel = "Notas/Aula 1.md";
        criar_nota(&dir, rel, "# Legado").unwrap();
        criar_nota(&calculo, rel, "# Limites").unwrap();
        criar_nota(&algebra, rel, "# Matrizes").unwrap();
        let runtime = dir.to_str().unwrap();
        let raiz = pasta_raiz_nota(runtime, "calculo", None).unwrap();
        assert_eq!(listar_notas(&raiz)[0].rel, rel);
        let lida = ler_nota(&raiz, rel).unwrap();
        assert_eq!(lida.content.as_deref(), Some("# Limites"));
        gravar_nota(&raiz, rel, "# Limites editados", None, lida.revision).unwrap();
        assert_eq!(std::fs::read_to_string(calculo.join("Notas").join("Aula 1.md")).unwrap(), "# Limites editados");
        assert_eq!(ler_nota(&algebra, rel).unwrap().content.as_deref(), Some("# Matrizes"));
        assert_eq!(ler_nota(&dir, rel).unwrap().content.as_deref(), Some("# Legado"));
        let nova = criar_nota(&raiz, "Notas/Nova.md", "# Nova").unwrap();
        assert_eq!(nova.path.as_deref().map(Path::new), Some(calculo.join("Notas").join("Nova.md").as_path()));
        assert!(caminho_nota(&raiz, "Notas/C:fora.md").is_err());
        assert!(pasta_raiz_nota(runtime, "desconhecida", None).is_err());
        assert!(pasta_raiz_nota(runtime, CURSO_LIVRE, None).is_err());
        assert!(pasta_raiz_nota(runtime, CURSO_LIVRE, Some("../Álgebra sintética")).is_err());
        assert_eq!(pasta_raiz_nota(runtime, CURSO_LIVRE, Some("sessao-notas")).unwrap(), livre);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A matéria só descoberta no cofre aceita notas (`desk/main.cjs:436`);
    /// atalho para fora continua recusado (`course-notes.cjs:59`, `rejectLink`).
    #[test]
    fn nota_de_materia_descoberta_aceita_a_pasta_e_recusa_atalho() {
        let casca = tempfile::tempdir().unwrap();
        let courses = casca.path().join("vault").join("Courses");
        let materia = courses.join("Materia");
        std::fs::create_dir_all(&materia).unwrap();
        std::fs::write(materia.join("_state.md"), "x").unwrap();
        let config = serde_json::json!({"vaultPath": casca.path().join("vault"), "courses": []});
        std::fs::write(casca.path().join("config.json"), config.to_string()).unwrap();
        let runtime = casca.path().to_str().unwrap();
        assert_eq!(pasta_raiz_nota(runtime, "Materia", None).unwrap(), materia);
        assert!(pasta_raiz_nota(runtime, "../Courses/Materia", None).is_err());
        #[cfg(unix)]
        {
            let fora = casca.path().join("fora");
            std::fs::create_dir_all(&fora).unwrap();
            std::fs::write(fora.join("_state.md"), "x").unwrap();
            std::os::unix::fs::symlink(&fora, courses.join("Atalho")).unwrap();
            assert!(pasta_raiz_nota(runtime, "Atalho", None).is_err());
        }
    }

    #[cfg(unix)]
    #[test]
    fn gravar_nota_mantem_a_nota_privada_como_na_153() {
        use std::os::unix::fs::PermissionsExt;
        let dir = dir_teste("nota-privada");
        let rel = "Notas/Privada.md";
        let nota = criar_nota(&dir, rel, "# Privada").unwrap();
        let caminho = dir.join(rel);
        assert_eq!(std::fs::metadata(&caminho).unwrap().permissions().mode() & 0o777, 0o600);
        gravar_nota(&dir, rel, "# Editada", None, nota.revision).unwrap();
        assert_eq!(std::fs::metadata(&caminho).unwrap().permissions().mode() & 0o777, 0o600);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn primeira_nota_livre_cria_workspace_sem_pdf() {
        let dir = dir_teste("nota-livre-virgem");
        let workspace = dir.join("free").join("sessao-nova");
        assert!(!dir.join("free").exists());
        let raiz = pasta_raiz_nota(dir.to_str().unwrap(), CURSO_LIVRE, Some("sessao-nova")).unwrap();
        assert_eq!(raiz, workspace);
        let nota = criar_nota(&raiz, "Notas/Primeira.md", "# Primeira nota").unwrap();
        assert_eq!(nota.path.as_deref().map(Path::new), Some(workspace.join("Notas").join("Primeira.md").as_path()));
        assert_eq!(std::fs::read_to_string(workspace.join("Notas").join("Primeira.md")).unwrap(), "# Primeira nota");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn doc_atividade_grava_com_envelope_e_recusa_id_ruim() {
        let dir = dir_teste("doc");
        gravar_doc_atividade(&dir, "act-abc123", 1, "<html><script>window.x=1</script></html>").unwrap();
        let caminho = caminho_doc_atividade(&dir, "act-abc123", 1).unwrap();
        let gravado = std::fs::read_to_string(&caminho).unwrap();
        assert!(gravado.contains("Content-Security-Policy"), "direct invoke sai com CSP no envelope");
        assert!(gravado.contains("data-mesa-tauri-lockdown"), "direct invoke sai com lockdown Tauri");
        assert!(gravado.find("data-mesa-tauri-lockdown").unwrap() < gravado.find("window.x=1").unwrap());
        for id_ruim in ["../fora", "abc123", "act-ABC123", "act-ab", "act-", "x-act-abc123"] {
            assert!(gravar_doc_atividade(&dir, id_ruim, 1, "x").is_err(), "{id_ruim}");
        }
        let ruim = gravar_doc_atividade(&dir, "../fora", 1, "x").unwrap_err();
        assert!(ruim.contains("(act|pv|prv)"), "{ruim}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    fn pedido_atividade(bruta: &str) -> tauri::http::Request<Vec<u8>> {
        pedido_atividade_metodo(bruta, tauri::http::Method::GET)
    }

    fn pedido_atividade_metodo(bruta: &str, metodo: tauri::http::Method) -> tauri::http::Request<Vec<u8>> {
        tauri::http::Request::builder()
            .method(metodo)
            .uri(bruta)
            .body(Vec::new())
            .expect("pedido de teste do protocolo mesa-activity")
    }

    fn assert_protecao_atividade(resposta: &tauri::http::Response<Vec<u8>>) {
        assert_eq!(
            resposta.headers().get(tauri::http::header::CONTENT_SECURITY_POLICY).and_then(|v| v.to_str().ok()),
            Some(CSP_ATIVIDADE),
            "CSP sempre presente, inclusive em erro"
        );
        assert_eq!(
            resposta.headers().get(tauri::http::header::X_CONTENT_TYPE_OPTIONS).and_then(|v| v.to_str().ok()),
            Some("nosniff"),
            "nosniff sempre presente, inclusive em erro"
        );
    }

    #[test]
    fn host_atividade_segue_forma_canonica_e_compatibilidade_prv() {
        assert_eq!(parse_host_atividade("act-abc123--v1"), Some(("act-abc123".to_string(), 1)));
        assert_eq!(parse_host_atividade("pv-abc123--v1000000"), Some(("pv-abc123".to_string(), 1_000_000)));
        assert_eq!(parse_host_atividade("prv-abc123--v2"), Some(("prv-abc123".to_string(), 2)));
        assert_eq!(
            parse_host_atividade("act-abc123--v1.mesa-activity.localhost"),
            Some(("act-abc123".to_string(), 1)),
            "sufixo exato do workaround Windows preserva a mesma revisão (#89)"
        );
        for host in [
            "", "act-abc123", "act-abc123--v0", "act-abc123--v01", "act-abc123--v1000001",
            "ACT-abc123--v1", "evil--v1", "act-ab--v1", "act-abc123--v99999999",
            "evil.mesa-activity.localhost",
            "mesa-activity.evil.mesa-activity.localhost",
            "act-abc123--v1.extra.mesa-activity.localhost",
            "act-abc123--v1.mesa-activity.localhost.",
            "act-abc123--v1.MESA-ACTIVITY.LOCALHOST",
            "act-abc123--v1%2emesa-activity%2elocalhost",
        ] {
            assert_eq!(parse_host_atividade(host), None, "{host}");
        }
        let longo = format!("act-{}--v1", "a".repeat(65));
        assert_eq!(parse_host_atividade(&longo), None, "host acima do teto");
        assert!(query_atividade_valida(None));
        assert!(query_atividade_valida(Some("theme=dark&accent=violet")));
        assert!(query_atividade_valida(Some("theme=system&accent=graphite")));
        assert!(!query_atividade_valida(Some("")), "`?` vazio é recusado");
        for query in [
            "", "theme=sepia", "accent=blue", "x=1", "theme=dark&theme=light", "accent=violet&accent=graphite",
            "theme=", "accent=", "theme=dark&accent", "solto", "theme=dark;accent=violet",
        ] {
            assert!(!query_atividade_valida(Some(query)), "{query}");
        }
    }

    #[test]
    fn responder_atividade_valida_host_path_query_e_sempre_tem_csp_e_nosniff() {
        let dir = dir_teste("doc-resposta");
        let arquivo = caminho_doc_atividade(&dir, "act-abc123", 1).unwrap();
        std::fs::create_dir_all(arquivo.parent().unwrap()).unwrap();
        std::fs::write(&arquivo, "<!doctype html><html><body>legítimo</body></html>").unwrap();
        for bruta in [
            "mesa-activity://act-abc123--v1/index.html?theme=dark&accent=violet",
            "mesa-activity://act-abc123--v1.mesa-activity.localhost/index.html?theme=dark&accent=violet",
            "mesa-activity://act-abc123--v1/index.html?theme=system&accent=graphite",
            "mesa-activity://act-abc123--v1/index.html",
        ] {
            let boa = responder_atividade(&dir, pedido_atividade(bruta));
            assert_eq!(boa.status(), tauri::http::StatusCode::OK, "{bruta}");
            assert_protecao_atividade(&boa);
            let corpo = String::from_utf8_lossy(boa.body()).to_string();
            assert!(corpo.contains("data-mesa-tauri-lockdown"));
            assert!(corpo.contains("legítimo"));
        }
        let com_fragmento = pedido_atividade("mesa-activity://act-abc123--v1/index.html#hash");
        assert_eq!(
            com_fragmento.uri().to_string(),
            "mesa-activity://act-abc123--v1/index.html",
            "http::Uri descarta o fragmento antes do handler"
        );
        assert_eq!(com_fragmento.uri().path(), "/index.html");
        assert_eq!(com_fragmento.uri().query(), None);
        let com_fragmento = responder_atividade(&dir, com_fragmento);
        assert_eq!(com_fragmento.status(), tauri::http::StatusCode::OK);
        assert_protecao_atividade(&com_fragmento);
        let corpo = String::from_utf8_lossy(com_fragmento.body()).to_string();
        assert!(corpo.contains("data-mesa-tauri-lockdown"));
        assert!(corpo.contains("legítimo"));
        let com_query_e_fragmento = pedido_atividade(
            "mesa-activity://act-abc123--v1/index.html?theme=dark&accent=violet#hash",
        );
        assert_eq!(
            com_query_e_fragmento.uri().to_string(),
            "mesa-activity://act-abc123--v1/index.html?theme=dark&accent=violet"
        );
        assert_eq!(com_query_e_fragmento.uri().query(), Some("theme=dark&accent=violet"));
        let resposta_query = responder_atividade(&dir, com_query_e_fragmento);
        assert_eq!(resposta_query.status(), tauri::http::StatusCode::OK);
        assert_protecao_atividade(&resposta_query);
        let fragmento_na_autoridade = pedido_atividade("mesa-activity://act-abc123--v1#hash/index.html");
        assert_eq!(
            fragmento_na_autoridade.uri().to_string(),
            "mesa-activity://act-abc123--v1/",
            "fragmento logo após a autoridade trunca o path e vira /"
        );
        assert!(!CSP_ATIVIDADE.contains("ipc:") && !CSP_ATIVIDADE.contains("ipc.localhost"));
        for bruta in [
            "mesa-activity://evil--v1/index.html",
            "mesa-activity://act-ABC123--v1/index.html",
            "mesa-activity://act-abc123--v01/index.html",
            "mesa-activity://act-abc123--v0/index.html",
            "mesa-activity://act-abc123--v1000001/index.html",
            "mesa-activity://user@act-abc123--v1/index.html",
            "mesa-activity://act-abc123--v1:443/index.html",
            "mesa-activity://act-abc123--v1/",
            "mesa-activity://act-abc123--v1/pasta/index.html",
            "mesa-activity://act-abc123--v1/index.html?",
            "mesa-activity://act-abc123--v1/index.html?theme=sepia",
            "mesa-activity://act-abc123--v1/index.html?theme=dark&x=1",
            "mesa-activity://act-abc123--v1/index.html?theme=dark&theme=light",
            "mesa-activity://act-abc123--v1/index.html?accent=violet&accent=graphite",
            "mesa-activity://act-abc123--v1#hash/index.html",
            "mesa-activity://act-abc123--v1/pasta/index.html#hash",
            "mesa-activity://act-abc123--v1/index.html?theme=sepia#hash",
            "mesa-activity://act-abc123--v1/index.html?#hash",
            "mesa-activity://evil--v1/index.html#hash",
            "mesa-activity://user@act-abc123--v1/index.html#hash",
            "mesa-activity://act-abc123--v1:443/index.html#hash",
            "mesa-activity://evil.mesa-activity.localhost/index.html",
            "mesa-activity://mesa-activity.evil.mesa-activity.localhost/index.html",
            "mesa-activity://act-abc123--v1.extra.mesa-activity.localhost/index.html",
        ] {
            let resposta = responder_atividade(&dir, pedido_atividade(bruta));
            assert_eq!(resposta.status(), tauri::http::StatusCode::NOT_FOUND, "{bruta}");
            assert_protecao_atividade(&resposta);
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn responder_atividade_forca_get_e_erros_tem_csp_e_nosniff() {
        let dir = dir_teste("doc-metodos");
        for metodo in [
            tauri::http::Method::POST,
            tauri::http::Method::HEAD,
            tauri::http::Method::PUT,
            tauri::http::Method::OPTIONS,
        ] {
            let resposta = responder_atividade(
                &dir,
                pedido_atividade_metodo("mesa-activity://act-abc123--v1/index.html", metodo.clone()),
            );
            assert_eq!(resposta.status(), tauri::http::StatusCode::METHOD_NOT_ALLOWED, "{metodo}");
            assert_eq!(
                resposta.headers().get(tauri::http::header::CONTENT_TYPE).and_then(|v| v.to_str().ok()),
                Some("text/plain; charset=utf-8")
            );
            assert_protecao_atividade(&resposta);
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn responder_atividade_em_prova_registra_host_status_caminho_sem_vazar_em_producao() {
        let dir = dir_teste("doc-prova-rust");
        let arquivo = caminho_doc_atividade(&dir, "act-abc12345", 1).unwrap();
        std::fs::create_dir_all(arquivo.parent().unwrap()).unwrap();
        std::fs::write(&arquivo, "<!doctype html><html><body>válido</body></html>").unwrap();
        let mut linhas = Vec::new();
        for (bruta, status) in [
            ("mesa-activity://act-abc12345--v1/index.html", 200u16),
            ("mesa-activity://act-abc12345--v1.mesa-activity.localhost/index.html", 200),
            ("mesa-activity://evil.mesa-activity.localhost/index.html", 404),
            ("mesa-activity://evil.mesa-activity.localhost/", 404),
            ("mesa-activity://mesa-activity.evil.mesa-activity.localhost/index.html", 404),
            ("mesa-activity://evil.mesa-activity.localhost:49152/index.html", 404),
        ] {
            let resposta = responder_atividade_evidenciando(
                &dir,
                pedido_atividade(bruta),
                true,
                |linha| linhas.push(linha.to_string()),
            );
            assert_eq!(resposta.status().as_u16(), status, "{bruta}");
        }
        for esperada in [
            "[anti-loopback-rust] host=act-abc12345--v1 status=200 caminho=/index.html",
            "[anti-loopback-rust] host=act-abc12345--v1.mesa-activity.localhost status=200 caminho=/index.html",
            "[anti-loopback-rust] host=evil.mesa-activity.localhost status=404 caminho=/index.html",
            "[anti-loopback-rust] host=evil.mesa-activity.localhost status=404 caminho=/",
            "[anti-loopback-rust] host=mesa-activity.evil.mesa-activity.localhost status=404 caminho=/index.html",
            "[anti-loopback-rust] host=evil.mesa-activity.localhost:49152 status=404 caminho=/index.html",
        ] {
            assert!(
                linhas.iter().any(|linha| linha == esperada),
                "linha ausente: {esperada}; obtidas: {linhas:?}"
            );
        }
        let mut nenhuma = Vec::new();
        let resposta = responder_atividade_evidenciando(
            &dir,
            pedido_atividade("mesa-activity://evil.mesa-activity.localhost:49152/index.html"),
            false,
            |linha| nenhuma.push(linha.to_string()),
        );
        assert_eq!(resposta.status(), tauri::http::StatusCode::NOT_FOUND);
        assert!(nenhuma.is_empty(), "produção não emite evidência de prova: {nenhuma:?}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn responder_atividade_rejeita_hosts_loopback_sem_tocar_rede() {
        use std::io::ErrorKind;
        use std::net::TcpListener;
        let dir = dir_teste("doc-loopback");
        let arquivo = caminho_doc_atividade(&dir, "act-abc12345", 1).unwrap();
        std::fs::create_dir_all(arquivo.parent().unwrap()).unwrap();
        std::fs::write(&arquivo, "<!doctype html><html><body>válido</body></html>").unwrap();
        let ouvinte = TcpListener::bind("127.0.0.1:0").expect("listener loopback efêmero");
        ouvinte.set_nonblocking(true).unwrap();
        let valido = responder_atividade(
            &dir,
            pedido_atividade("mesa-activity://act-abc12345--v1.mesa-activity.localhost/index.html"),
        );
        assert_eq!(valido.status(), tauri::http::StatusCode::OK, "a forma exata do workaround Windows entra");
        assert_protecao_atividade(&valido);
        for bruta in [
            "mesa-activity://evil.mesa-activity.localhost/index.html",
            "mesa-activity://mesa-activity.evil.mesa-activity.localhost/index.html",
            "mesa-activity://act-abc12345--v1.extra.mesa-activity.localhost/index.html",
            "mesa-activity://pv-abc12345--v1000001.mesa-activity.localhost/index.html",
        ] {
            let resposta = responder_atividade(&dir, pedido_atividade(bruta));
            assert_eq!(resposta.status(), tauri::http::StatusCode::NOT_FOUND, "{bruta}");
            assert_protecao_atividade(&resposta);
        }
        match ouvinte.accept() {
            Err(erro) if erro.kind() == ErrorKind::WouldBlock => {}
            outro => panic!("o handler do protocolo tocou o listener loopback: {outro:?}"),
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn base64_ida_e_volta() {
        for bytes in [&b""[..], b"f", b"fo", b"foo", b"foobar", &[0u8, 255, 128][..]] {
            let cod = crate::base64_codificar(bytes);
            assert_eq!(base64_decodificar(&cod).unwrap(), bytes.to_vec(), "{bytes:?}");
        }
        assert!(base64_decodificar("@@@").is_err());
    }

    #[test]
    fn bak_quiz_preserva_conteudo_e_recomeca_vazio() {
        // Adendo B7b (#519 fiel): arquivo corrompido vira .bak com o
        // conteúdo inteiro; um .bak anterior é substituído; sem arquivo,
        // nada acontece; a leitura seguinte não vê mais o arquivo.
        let dir = dir_teste("bak");
        let id = "a".repeat(64);
        let caminho = dir.join("livros").join(&id).join("quiz-secoes.json");
        let bak = dir.join("livros").join(&id).join("quiz-secoes.json.bak");
        std::fs::create_dir_all(caminho.parent().unwrap()).unwrap();
        std::fs::write(&bak, b"bak anterior").unwrap();
        std::fs::write(&caminho, b"{corrompido").unwrap();

        assert_eq!(
            renomear_livro_bak(&dir, &id, "quiz-secoes.json").unwrap(),
            true
        );
        assert!(!caminho.exists(), "o corrompido saiu do caminho");
        assert_eq!(
            std::fs::read(&bak).unwrap(),
            b"{corrompido".to_vec(),
            ".bak preserva o conteúdo e substitui o anterior"
        );
        assert_eq!(ler_livro(&dir, &id, "quiz-secoes.json").unwrap(), None);

        assert_eq!(
            renomear_livro_bak(&dir, &id, "quiz-secoes.json").unwrap(),
            false,
            "sem arquivo, nada a renomear"
        );
        assert!(renomear_livro_bak(&dir, "id-invalido", "quiz-secoes.json").is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn pdf_sem_decoracao_casos() {
        assert_eq!(pdf_sem_decoracao("/c/Aula.pdf (p. 3)"), "/c/Aula.pdf");
        assert_eq!(pdf_sem_decoracao("/c/Aula.pdf#page=3"), "/c/Aula.pdf");
        assert_eq!(pdf_sem_decoracao("  /c/Aula #3.pdf  "), "/c/Aula #3.pdf");
        assert_eq!(pdf_sem_decoracao("file:///c/Aula.pdf#page=2"), "/c/Aula.pdf");
        assert!(pdf_eh_caminho("/c/Aula.PDF (p. 10)"));
        assert!(!pdf_eh_caminho("/c/Aula.txt"));
    }

    #[test]
    fn quarentena_preserva_corrompido_com_carimbo_fiel() {
        // Achado 6/P1 do editor: o `backupCorrupt` fiel renomeia para
        // `pdf-notes.corrupt-<carimbo>.json` com o conteúdo inteiro;
        // sem arquivo, nada acontece; nome/carimbo fora do formato recusam.
        let dir = dir_teste("quarentena");
        std::fs::create_dir_all(dir.join("estudo")).unwrap();
        std::fs::write(dir.join("estudo").join("pdf-notes.json"), "{isso não é json").unwrap();
        let nome = quarentenar_corrompido(&dir, "pdf-notes.json", "2026-12-12T03-00-00-000")
            .unwrap()
            .unwrap();
        assert_eq!(nome, "pdf-notes.corrupt-2026-12-12T03-00-00-000.json");
        assert!(!dir.join("estudo").join("pdf-notes.json").exists());
        assert_eq!(
            std::fs::read_to_string(dir.join("estudo").join(&nome)).unwrap(),
            "{isso não é json"
        );
        assert_eq!(
            quarentenar_corrompido(&dir, "pdf-notes.json", "2026-12-12T03-00-00-000").unwrap(),
            None,
            "sem arquivo, nada a quarentenar"
        );
        std::fs::write(dir.join("estudo").join("pdf-notes.json"), "{quebrado").unwrap();
        let ruim = quarentenar_corrompido(&dir, "pdf-notes.json", "../fora").unwrap_err();
        assert!(ruim.contains("carimbo"), "{ruim}");
        let fora = quarentenar_corrompido(&dir, "../config.json", "2026-12-12T03-00-00-000").unwrap_err();
        assert!(fora.contains("esperado um de"), "{fora}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn quarentena_renomeia_diretorio_no_lugar_da_loja() {
        // Achado 6 (recheck R2): o `backupCorrupt` fiel renomeia o que
        // estiver no caminho da loja, arquivo ou não — uma pasta onde
        // devia estar o JSON sai da frente em vez de bloquear a gravação.
        let dir = dir_teste("quarentena-dir");
        std::fs::create_dir_all(dir.join("estudo").join("pdf-notes.json")).unwrap();
        std::fs::write(
            dir.join("estudo").join("pdf-notes.json").join("dentro.txt"),
            "conteúdo",
        )
        .unwrap();
        let nome = quarentenar_corrompido(&dir, "pdf-notes.json", "2026-12-12T03-00-00-000")
            .unwrap()
            .unwrap();
        assert_eq!(nome, "pdf-notes.corrupt-2026-12-12T03-00-00-000.json");
        assert!(!dir.join("estudo").join("pdf-notes.json").exists());
        assert_eq!(
            std::fs::read_to_string(dir.join("estudo").join(&nome).join("dentro.txt")).unwrap(),
            "conteúdo"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn biblioteca_varre_pdfs_com_folder_e_recusas() {
        // Achado 5/P1 do editor: a pasta do curso varre `.pdf` (também
        // maiúsculo e em subpasta, com `folder` relativo), ignora o
        // resto, ordena por nome e recusa pasta relativa/inexistente.
        let dir = dir_teste("biblioteca");
        std::fs::write(dir.join("b.pdf"), b"%PDF-b").unwrap();
        std::fs::write(dir.join("A.PDF"), b"%PDF-a").unwrap();
        std::fs::write(dir.join(".pdf"), b"%PDF-ponto").unwrap();
        std::fs::create_dir_all(dir.join(".oculta")).unwrap();
        std::fs::write(dir.join(".oculta").join("escondido.pdf"), b"%PDF-oculta").unwrap();
        std::fs::write(dir.join("nota.txt"), b"texto").unwrap();
        std::fs::create_dir_all(dir.join("Cap 1")).unwrap();
        std::fs::write(dir.join("Cap 1").join("c.pdf"), b"%PDF-c").unwrap();
        let achados = listar_pdfs_curso(&dir).unwrap();
        let nomes: Vec<&str> = achados.iter().map(|a| a.name.as_str()).collect();
        assert_eq!(nomes, ["A.PDF", "b.pdf", "c.pdf"]);
        let do_cap = achados.iter().find(|a| a.name == "c.pdf").unwrap();
        assert_eq!(do_cap.folder, "Cap 1");
        assert_eq!(achados[0].folder, "");
        assert!(Path::new(&do_cap.path).ends_with("Cap 1/c.pdf"), "{}", do_cap.path);
        let relativa = listar_pdfs_curso(Path::new("relativa")).unwrap_err();
        assert!(relativa.contains("pasta absoluta"), "{relativa}");
        let sumida = listar_pdfs_curso(&dir.join("nao-existe")).unwrap_err();
        assert!(sumida.contains("esperado"), "{sumida}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn sha256_conhecido() {
        assert_eq!(
            sha256_hex(b"").unwrap(),
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
        assert_eq!(
            sha256_hex(b"abc").unwrap(),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }

    #[test]
    fn exportacao_grava_markdown_atomico_e_recusa_fora_do_contrato() {
        let dir = dir_teste("exportacao");
        // Nome sugerido fiel: puro, .md, sem separador nem travessia.
        assert!(nome_exportacao_valido("Mesa — Cálculo-1 — 2026-12-12 02.09.md"));
        assert!(nome_exportacao_valido("Mesa — materia — 2026-01-02 03.04.MD"));
        assert!(!nome_exportacao_valido("exportacao-chat.md/../config.json"));
        assert!(!nome_exportacao_valido("../fora.md"));
        assert!(!nome_exportacao_valido("pasta/conversa.md"));
        assert!(nome_exportacao_valido("Cálculo — Anki.txt"));
        assert!(!nome_exportacao_valido("conversa.json"));
        assert!(!nome_exportacao_valido(""));
        assert!(!nome_exportacao_valido(&("a".repeat(260) + ".md")));

        // Escrita em pasta nova: o texto sai byte a byte, sem temporário sobrando.
        let alvo = dir.join("exported").join("Mesa — Cálculo-1 — 2026-12-12 02.09.md");
        let texto = "# Summa — Cálculo/1\n\nExportado em 2026-12-12T05:09:00.000Z\n\n## Você\n\nQuanto é?\n";
        gravar_exportacao(&alvo, texto).unwrap();
        assert_eq!(std::fs::read_to_string(&alvo).unwrap(), texto);
        let anki = dir.join("exported").join("Cálculo — Anki.txt");
        gravar_exportacao(&anki, "#separator:tab\n").unwrap();
        assert_eq!(std::fs::read_to_string(&anki).unwrap(), "#separator:tab\n");
        let sobras_exportacao: Vec<String> = std::fs::read_dir(dir.join("exported"))
            .unwrap()
            .filter_map(|e| e.ok())
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .filter(|nome| nome.contains(".tmp-"))
            .collect();
        assert!(sobras_exportacao.is_empty(), "temporário sobrando: {sobras_exportacao:?}");

        // Recusas: relativo, extensão errada, diretório como alvo, acima do teto.
        let relativo = gravar_exportacao(Path::new("conversa.md"), "texto").unwrap_err();
        assert!(relativo.contains("caminho absoluto"), "{relativo}");
        let extensao = gravar_exportacao(&dir.join("conversa.json"), "texto").unwrap_err();
        assert!(extensao.contains("arquivo .md"), "{extensao}");
        let pasta = gravar_exportacao(&dir.join("exported"), "texto").unwrap_err();
        assert!(pasta.contains("arquivo .md"), "{pasta}");
        let grande = "a".repeat(MAX_EXPORTACAO_BYTES + 1);
        let teto = gravar_exportacao(&dir.join("grande.md"), &grande).unwrap_err();
        assert!(teto.contains("bytes"), "{teto}");
        assert!(!dir.join("grande.md").exists(), "nada foi gravado acima do teto");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn caderno_exportar_sanitiza_nome_base_e_valida_bytes_xopp() {
        assert_eq!(sanitizar_nome_base_caderno("a/b\\c:d\0.xopp"), "abcd.xopp");
        assert_eq!(sanitizar_nome_base_caderno(".."), "caderno.xopp");
        assert_eq!(sanitizar_nome_base_caderno("."), "caderno.xopp");
        assert_eq!(sanitizar_nome_base_caderno(""), "caderno.xopp");
        assert_eq!(sanitizar_nome_base_caderno("a\r\n\t\x7f.xopp"), "a.xopp");
        assert_eq!(sanitizar_nome_base_caderno("notas.  "), "notas");
        assert_eq!(sanitizar_nome_base_caderno("CON.xopp"), "caderno.xopp");
        assert_eq!(sanitizar_nome_base_caderno("aux .xopp"), "caderno.xopp");
        assert_eq!(sanitizar_nome_base_caderno("CON .xopp"), "caderno.xopp");
        assert_eq!(sanitizar_nome_base_caderno("nul  .xopp"), "caderno.xopp");
        assert_eq!(sanitizar_nome_base_caderno("com9"), "caderno.xopp");
        assert_eq!(sanitizar_nome_base_caderno("LPT2.XOPP"), "caderno.xopp");
        assert_eq!(sanitizar_nome_base_caderno("COM0.xopp"), "COM0.xopp");
        let longo = format!("{}.xopp", "é".repeat(100));
        let saneado = sanitizar_nome_base_caderno(&longo);
        assert!(saneado.len() <= 120, "{} bytes", saneado.len());
        assert!(saneado.ends_with(".xopp"), "{saneado}");

        assert_eq!(
            validar_bytes_xopp(&[0x50, 0x4b, 0x03, 0x04]).unwrap_err().codigo(),
            "zipUnsupported"
        );
        let bytes_ok = gzip_teste(b"<xournal><page/></xournal>");
        assert_eq!(validar_bytes_xopp(&bytes_ok).unwrap(), "<xournal><page/></xournal>");

        let bytes_doc = gzip_teste(b"<!DOCTYPE x><xournal/>");
        assert_eq!(validar_bytes_xopp(&bytes_doc).unwrap_err().codigo(), "doctype");

        let bytes_low = gzip_teste(b"<!doctype x><xournal/>");
        assert!(validar_bytes_xopp(&bytes_low).is_ok());
    }

    #[test]
    fn exportacao_caderno_resolve_xournal_somente_pelo_host() {
        let dir = dir_teste("xournal-host");
        std::fs::write(dir.join("config.json"), r#"{"xournalPath":"/host/xournalpp"}"#).unwrap();
        let executaveis = crate::executaveis::EstadoExecutaveis::novo();
        let binario = resolver_binario_exportacao_caderno(&dir.to_string_lossy(), &executaveis, "pt-BR").unwrap();
        assert_eq!(binario, "/host/xournalpp");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn xopp_multigzip_rejeita_doctype_e_teto_no_segundo_membro() {
        let mut com_doctype = gzip_teste(b"<xournal><page/></xournal>");
        com_doctype.extend(gzip_teste(b"<!DOCTYPE x>"));
        assert_eq!(validar_bytes_xopp(&com_doctype).unwrap_err().codigo(), "doctype");

        let mut grande = gzip_teste(b"x");
        grande.extend(gzip_teste(&vec![b'a'; crate::caderno_fundo::NOTEBOOK_MAX_XML_BYTES]));
        assert_eq!(validar_bytes_xopp(&grande).unwrap_err().codigo(), "tooLarge");
    }

    #[test]
    fn xopp_allowlist_canonica_e_teto_comprimido_no_descritor() {
        let dir = dir_teste("xopp-allowlist");
        let arquivo = dir.join("notas.xopp");
        std::fs::write(&arquivo, gzip_teste(b"<xournal><page/></xournal>")).unwrap();
        let concessoes = crate::concessoes::EstadoConcessoes::default();

        let negado = autorizar_xopp_canonico(&arquivo.to_string_lossy(), &concessoes).unwrap_err();
        assert!(negado.contains("[forbidden]"), "{negado}");
        let real = concessoes.conceder_xopp(&arquivo).unwrap();
        assert_eq!(autorizar_xopp_canonico(&arquivo.to_string_lossy(), &concessoes).unwrap(), real);
        let (_real, bytes, xml) = ler_xopp_validado(&arquivo.to_string_lossy(), &concessoes).unwrap();
        assert_eq!(xml, "<xournal><page/></xournal>");
        assert_eq!(bytes, gzip_teste(b"<xournal><page/></xournal>"));

        let grande = dir.join("grande.xopp");
        std::fs::File::create(&grande).unwrap().set_len(MAX_XOPP_COMPRIMIDO_BYTES + 1).unwrap();
        concessoes.conceder_xopp(&grande).unwrap();
        let erro = ler_xopp_validado(&grande.to_string_lossy(), &concessoes).unwrap_err();
        assert!(erro.contains("[tooLarge]"), "{erro}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn caderno_exportar_usa_pdf_canonico_e_nega_sem_caminho() {
        let dir = dir_teste("caderno-fundo");
        let pdf_ok = dir.join("Aula.pdf");
        let pdf_fora = dir.join("fora").join("segredo.pdf");
        let caderno = dir.join("notas.xopp");
        std::fs::create_dir_all(pdf_fora.parent().unwrap()).unwrap();
        std::fs::write(&pdf_ok, b"%PDF-1.4\n").unwrap();
        std::fs::write(&pdf_fora, b"%PDF-1.4\n").unwrap();
        std::fs::write(&caderno, b"").unwrap();
        let pdf_ok_real = crate::caminho::canonico(&pdf_ok).unwrap();
        let caderno_real = crate::caminho::canonico(&caderno).unwrap();
        let biblioteca = vec![pdf_ok_real.clone()];
        let exatos: Vec<PathBuf> = Vec::new();

        let xml_dec = format!(
            r#"<xournal><page><background type="pdf" domain="absolute" filename="{} (p. 2)" pageno="2"/></page><page><background type="pdf" domain="absolute" filename="{}"/></page></xournal>"#,
            pdf_ok_real.to_string_lossy(),
            pdf_fora.to_string_lossy()
        );
        let res = preparar_exportacao_caderno(
            &xml_dec,
            &caderno_real,
            &biblioteca,
            &exatos,
            "pt-BR",
        )
        .unwrap();
        assert!(res.background_ignored);
        let esperado_ok = format!(
            r#"<background type="pdf" domain="absolute" filename="{}" pageno="2"/>"#,
            pdf_ok_real.to_string_lossy()
        );
        assert!(res.xml.contains(&esperado_ok), "xml: {}", res.xml);
        assert!(res.xml.contains(crate::caderno_fundo::FUNDO_BRANCO));
        assert!(!res.xml.contains("(p. 2)"));
        assert!(!res.xml.contains("segredo.pdf"));

        let xml_fora = r#"<xournal><page><background type="pixmap" domain="absolute" filename="../fora.png"/></page><page><background type="pixmap" domain="attach" filename="anexo.png"/></page></xournal>"#;
        let res_fora = preparar_exportacao_caderno(
            xml_fora,
            &caderno_real,
            &biblioteca,
            &exatos,
            "pt-BR",
        )
        .unwrap();
        assert!(res_fora.background_ignored);
        assert!(res_fora.attach_copies.is_empty());
        assert!(!res_fora.xml.contains("fora.png"));
        assert!(!res_fora.xml.contains("anexo.png"));

        let gigante = "a".repeat(crate::caderno_fundo::NOTEBOOK_MAX_XML_BYTES + 1);
        let err_lim = preparar_exportacao_caderno(&gigante, &caderno_real, &biblioteca, &exatos, "pt-BR").unwrap_err();
        assert!(err_lim.contains("mesa-ler-caderno-erro:"), "{err_lim}");
        let err_doc = preparar_exportacao_caderno("<!DOCTYPE x><xournal/>", &caderno_real, &biblioteca, &exatos, "pt-BR").unwrap_err();
        assert!(err_doc.contains("DOCTYPE"), "{err_doc}");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
