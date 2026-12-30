//! Aba Livre isolada da casca (B.11 fatia 19): os bytes dos materiais PDF
//! das sessões livres, espelho do I/O de `free-workspace-materials.cjs` da
//! 1.5.3. A regra (nomes candidatos, sha256, tetos, sequência) mora no shim
//! JS (`livre-shim.mjs`, sobre o núcleo Bend `freeworkspaces`); aqui fica só
//! o disco: criar `<casca>/free/<sessao>/materials/<nome>` SEM sobrescrever
//! (o shim tenta o próximo candidato quando o nome já existe, como o
//! `linkSync` fiel) e apagar um arquivo só dentro dessa área gerenciada
//! (o rollback quando o metadata falha depois da cópia).
//!
//! Nada aqui sai da pasta da casca: `sessao_id` e `nome` são validados como
//! o `normalizeSessionId`/`sanitizeStem` fiéis e o apagar confere o caminho
//! canônico dentro de `<casca>/free/<sessao>/materials/`.

use std::io::Write;
use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::estudo::base64_decodificar;

/// Teto por PDF de material livre (o `MAX_MATERIAL_BYTES` fiel: 64 MiB).
pub const MAX_MATERIAL_BYTES: usize = 64 * 1024 * 1024;

/// Id de sessão livre: o mesmo molde do `normalizeSessionId` fiel —
/// começa alfanumérico e segue com `[A-Za-z0-9._-]` até 128 chars, sem `..`.
pub(crate) fn sessao_id_valido(id: &str) -> bool {
    let id = id.trim();
    !id.is_empty()
        && id.len() <= 128
        && id.chars().next().is_some_and(|c| c.is_ascii_alphanumeric())
        && id.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
        && !id.contains("..")
}

/// Nome de material: basename simples `.pdf` (sem separador, sem `..`, sem controles).
pub(crate) fn nome_material_valido(nome: &str) -> bool {
    !nome.is_empty()
        && nome.len() <= 4096
        && !nome.contains('/')
        && !nome.contains('\\')
        && !nome.contains("..")
        && !nome.chars().any(|c| c.is_control())
        && nome.to_lowercase().ends_with(".pdf")
        && nome.len() > 4
}

/// `<casca>/free/<sessao>/materials/<nome>` conferido.
pub(crate) fn caminho_material(dir: &Path, sessao_id: &str, nome: &str) -> Result<PathBuf, String> {
    let formato_id = "id [A-Za-z0-9][A-Za-z0-9._-]{0,127} sem \"..\"";
    if !sessao_id_valido(sessao_id) {
        return Err(format!(
            "casca_free_material: recebido sessaoId {sessao_id:?}; esperado {formato_id}."
        ));
    }
    if !nome_material_valido(nome) {
        return Err(format!(
            "casca_free_material: recebido nome {nome:?}; esperado nome de arquivo .pdf simples (sem /, sem \"..\")."
        ));
    }
    Ok(dir
        .join("free")
        .join(sessao_id.trim())
        .join("materials")
        .join(nome))
}

/// Resultado da gravação exclusiva: caminho gerenciado e bytes gravados.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MaterialGravado {
    pub path: String,
    pub bytes: usize,
}

fn gravar_material(dir: &Path, sessao_id: &str, nome: &str, base64: &str) -> Result<MaterialGravado, String> {
    let caminho = caminho_material(dir, sessao_id, nome)?;
    let bytes = base64_decodificar(base64).map_err(|e| {
        format!("casca_free_material_gravar: recebido base64 inválido ({e}); esperado base64 dos bytes de {nome}.")
    })?;
    if bytes.is_empty() || bytes.len() > MAX_MATERIAL_BYTES {
        return Err(format!(
            "casca_free_material_gravar: recebido {} bytes; esperado 1..={MAX_MATERIAL_BYTES} bytes.",
            bytes.len()
        ));
    }
    if !bytes[..bytes.len().min(1024)].windows(5).any(|janela| janela == b"%PDF-") {
        return Err(format!(
            "casca_free_material_gravar: recebido nome {nome:?} sem assinatura %PDF- nos primeiros KB; esperado um PDF."
        ));
    }
    if let Some(pai) = caminho.parent() {
        std::fs::create_dir_all(pai).map_err(|e| {
            format!("casca_free_material_gravar: criar {} falhou: {e}", pai.display())
        })?;
    }
    let mut arquivo = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&caminho)
        .map_err(|e| {
            if e.kind() == std::io::ErrorKind::AlreadyExists {
                format!(
                    "casca_free_material_gravar: material já existe: {nome}; esperado nome livre (o shim tenta o próximo candidato)."
                )
            } else {
                format!("casca_free_material_gravar: criar {} falhou: {e}", caminho.display())
            }
        })?;
    arquivo
        .write_all(&bytes)
        .map_err(|e| format!("casca_free_material_gravar: gravar {} falhou: {e}", caminho.display()))?;
    arquivo
        .sync_all()
        .map_err(|e| format!("casca_free_material_gravar: sincronizar {} falhou: {e}", caminho.display()))?;
    Ok(MaterialGravado {
        path: caminho.to_string_lossy().into_owned(),
        bytes: bytes.len(),
    })
}

/// Devolve o caminho canônico se `alvo` for um arquivo `.pdf` regular dentro
/// de `<dir>/free/<sessao>/materials/<nome>.pdf` (sem atravessar symlink).
pub(crate) fn dentro_area_livre(dir: &Path, alvo: &Path) -> Option<PathBuf> {
    let raiz_canonica = crate::caminho::canonico(dir.join("free")).ok()?;
    let canonico = crate::caminho::canonico(alvo).ok()?;
    let pai = canonico.parent()?;
    let sessao = pai
        .parent()
        .and_then(|p| p.file_name())
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let nome = canonico
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let regular = std::fs::symlink_metadata(&canonico).is_ok_and(|m| m.file_type().is_file());
    let dentro = pai.file_name().is_some_and(|n| n == "materials")
        && sessao_id_valido(&sessao)
        && pai.parent().is_some_and(|p| p.parent() == Some(raiz_canonica.as_path()))
        && regular
        && nome_material_valido(&nome);
    dentro.then_some(canonico)
}

pub(crate) fn gravar_material_com_concessao(
    dir_host: &Path,
    dir_renderer: &Path,
    sessao_id: &str,
    nome: &str,
    base64: &str,
    concessoes: &crate::concessoes::EstadoConcessoes,
) -> Result<MaterialGravado, String> {
    /* Compatibilidade de IPC: `dir_renderer` chega do renderer e nunca decide
       o disco; a gravação e a concessão ficam confinadas ao `dir_host`. */
    let _ = dir_renderer;
    let gravado = gravar_material(dir_host, sessao_id, nome, base64)?;
    if let Some(confinado) = dentro_area_livre(dir_host, Path::new(&gravado.path)) {
        concessoes.conceder_biblioteca_pdf(confinado);
    }
    Ok(gravado)
}

/// Grava o material PDF da sessão livre sem sobrescrever (ver o módulo).
#[tauri::command]
pub fn casca_free_material_gravar(
    estado: tauri::State<'_, crate::EstadoConfig>,
    concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>,
    dir_casca: String,
    sessao_id: String,
    nome: String,
    base64: String,
) -> Result<MaterialGravado, String> {
    let dir_host = crate::casca_dir_do_estado(&estado, "casca_free_material_gravar")?;
    gravar_material_com_concessao(
        Path::new(&dir_host),
        Path::new(&dir_casca),
        &sessao_id,
        &nome,
        &base64,
        &concessoes,
    )
}

fn apagar_material(dir: &Path, caminho: &str) -> Result<bool, String> {
    let canonico = dentro_area_livre(dir, Path::new(caminho)).ok_or_else(|| {
        format!(
            "casca_free_material_apagar: recebido caminho {caminho:?}; esperado arquivo dentro de <casca>/free/<sessao>/materials/."
        )
    })?;
    std::fs::remove_file(&canonico).map_err(|e| {
        format!("casca_free_material_apagar: apagar {} falhou: {e}", canonico.display())
    })?;
    Ok(true)
}

fn apagar_material_no_dir_host(dir_host: &Path, dir_renderer: &Path, caminho: &str) -> Result<bool, String> {
    let _ = dir_renderer;
    apagar_material(dir_host, caminho)
}

/// Apaga um material só dentro da área gerenciada `<casca>/free/<sessao>/materials/`.
#[tauri::command]
pub fn casca_free_material_apagar(
    estado: tauri::State<'_, crate::EstadoConfig>,
    dir_casca: String,
    caminho: String,
) -> Result<bool, String> {
    let dir_host = crate::casca_dir_do_estado(&estado, "casca_free_material_apagar")?;
    apagar_material_no_dir_host(Path::new(&dir_host), Path::new(&dir_casca), &caminho)
}

/// Pasta `Materiais da Mesa` do curso (o `materialDirectory` fiel):
/// canônica, criada só quando ausente e nunca através de symlink.
pub(crate) fn dir_materiais_do_curso(dir_curso: &str) -> Result<PathBuf, String> {
    dir_materiais_do_curso_com(dir_curso, true)
}

/// Pasta `Materiais da Mesa` já existente como pasta comum (sem criar):
/// usada pelo apagar para não tocar o disco antes de validar o caminho.
pub(crate) fn dir_materiais_do_curso_existente(dir_curso: &str) -> Result<PathBuf, String> {
    dir_materiais_do_curso_com(dir_curso, false)
}

fn dir_materiais_do_curso_com(dir_curso: &str, criar_ausente: bool) -> Result<PathBuf, String> {
    let raiz = Path::new(dir_curso.trim());
    if !raiz.is_absolute() {
        return Err(format!(
            "casca_curso_material: recebido dirCurso {dir_curso:?}; esperado caminho absoluto da pasta do curso."
        ));
    }
    let curso = crate::caminho::canonico(raiz).map_err(|e| {
        format!("casca_curso_material: recebido dirCurso {dir_curso:?}; esperado pasta de curso existente: {e}")
    })?;
    if !curso.is_dir() {
        return Err(format!(
            "casca_curso_material: recebido dirCurso {dir_curso:?}; esperado uma pasta de curso."
        ));
    }
    let materiais = curso.join("Materiais da Mesa");
    match std::fs::symlink_metadata(&materiais) {
        Ok(meta) if meta.file_type().is_symlink() || !meta.is_dir() => Err(format!(
            "casca_curso_material: recebido {} que não é pasta comum; esperado <curso>/Materiais da Mesa como pasta.",
            materiais.display()
        )),
        Ok(_) => Ok(crate::caminho::canonico(&materiais).map_err(|e| {
            format!("casca_curso_material: Materiais da Mesa não resolve: {e}")
        })?),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            if !criar_ausente {
                return Err(format!(
                    "casca_curso_material: {} ausente; esperado Materiais da Mesa como pasta comum existente.",
                    materiais.display()
                ));
            }
            std::fs::create_dir(&materiais).map_err(|e| {
                format!("casca_curso_material: criar {} falhou: {e}", materiais.display())
            })?;
            Ok(materiais)
        }
        Err(e) => Err(format!(
            "casca_curso_material: conferir {} falhou: {e}",
            materiais.display()
        )),
    }
}

/// Publica `bytes` como `<dir>/<nome>` sem sobrescrever e com fsync.
pub(crate) fn publicar_pdf(dir: &Path, nome: &str, bytes: &[u8], comando: &str) -> Result<PathBuf, String> {
    let caminho = dir.join(nome);
    let mut arquivo = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&caminho)
        .map_err(|e| {
            if e.kind() == std::io::ErrorKind::AlreadyExists {
                format!("{comando}: material já existe: {nome}; esperado nome livre (o shim tenta o próximo candidato).")
            } else {
                format!("{comando}: criar {} falhou: {e}", caminho.display())
            }
        })?;
    arquivo
        .write_all(bytes)
        .map_err(|e| format!("{comando}: gravar {} falhou: {e}", caminho.display()))?;
    arquivo
        .sync_all()
        .map_err(|e| format!("{comando}: sincronizar {} falhou: {e}", caminho.display()))?;
    Ok(caminho)
}

/// Entrada gravada na pasta de materiais de um curso (D2/D3).
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MaterialCursoGravado {
    pub nome: String,
    pub caminho: String,
    pub bytes: usize,
    pub sha256: String,
}

fn bytes_pdf_validos(bytes: &[u8], comando: &str, nome: &str) -> Result<(), String> {
    if bytes.is_empty() || bytes.len() > MAX_MATERIAL_BYTES {
        return Err(format!(
            "{comando}: recebido {} bytes; esperado 1..={MAX_MATERIAL_BYTES} bytes.",
            bytes.len()
        ));
    }
    if !bytes[..bytes.len().min(1024)].windows(5).any(|janela| janela == b"%PDF-") {
        return Err(format!(
            "{comando}: recebido nome {nome:?} sem assinatura %PDF- nos primeiros KB; esperado um PDF."
        ));
    }
    Ok(())
}

/// Chave de erro traduzida na tela (`message(key)` da 1.5.3) para curso ausente.
const ERRO_CURSO_NAO_ENCONTRADO: &str = "\u{E000}err.course.notFound";

/// Resolve a pasta do curso pelo id na config/descoberta do host, sem aceitar
/// a aba Livre, id vazio ou matéria oculta/desconhecida.
pub(crate) fn pasta_do_curso_pelo_id(dir_host: &Path, curso_id: &str) -> Option<String> {
    let id = curso_id.trim();
    if id.is_empty() || id == "mesa-free" {
        return None;
    }
    let dir_host = dir_host.to_str()?;
    crate::config::pasta_curso_do_dir(dir_host, curso_id)
        .filter(|pasta| !pasta.trim().is_empty())
}

fn gravar_material_curso_em(
    dir_host: &Path,
    curso_id: &str,
    nome: &str,
    conteudo_base64: &str,
) -> Result<MaterialCursoGravado, String> {
    if !nome_material_valido(nome) {
        return Err(format!(
            "casca_curso_material_gravar: recebido nome {nome:?}; esperado nome de arquivo .pdf simples (sem /, sem \"..\")."
        ));
    }
    let bytes = base64_decodificar(conteudo_base64).map_err(|e| {
        format!("casca_curso_material_gravar: recebido base64 inválido ({e}); esperado base64 dos bytes de {nome}.")
    })?;
    bytes_pdf_validos(&bytes, "casca_curso_material_gravar", nome)?;
    let dir_curso = pasta_do_curso_pelo_id(dir_host, curso_id)
        .ok_or_else(|| ERRO_CURSO_NAO_ENCONTRADO.to_string())?;
    let dir = dir_materiais_do_curso(&dir_curso)?;
    let caminho = publicar_pdf(&dir, nome, &bytes, "casca_curso_material_gravar")?;
    let sha256 = crate::estudo::sha256_hex(&bytes)?;
    Ok(MaterialCursoGravado {
        nome: nome.to_string(),
        caminho: caminho.to_string_lossy().into_owned(),
        bytes: bytes.len(),
        sha256,
    })
}

/// Grava o PDF gerado (D2) em `<curso>/Materiais da Mesa/<nome>` sem
/// sobrescrever, como o `writeUniquePdf` fiel do curso. O curso vem do id na
/// config/descoberta do host; `dirCasca`/`dirCurso` do renderer não existem.
#[tauri::command]
pub fn casca_curso_material_gravar(
    estado: tauri::State<'_, crate::EstadoConfig>,
    concessoes: tauri::State<'_, crate::concessoes::EstadoConcessoes>,
    webview: tauri::Webview,
    curso_id: String,
    nome: String,
    conteudo_base64: String,
) -> Result<MaterialCursoGravado, String> {
    let comando = "casca_curso_material_gravar";
    crate::remetente::garantir_remetente(&webview, comando)?;
    let dir_host = crate::casca_dir_do_estado(&estado, comando)?;
    gravar_e_conceder_material(Path::new(&dir_host), &concessoes, &curso_id, &nome, &conteudo_base64)
}

/// O PDF que o próprio app criou entra na biblioteca (`grant` do no-hints-host.cjs):
/// sem isso o leitor o recusa até a pasta da matéria ser lida de novo.
fn gravar_e_conceder_material(
    dir_host: &Path,
    concessoes: &crate::concessoes::EstadoConcessoes,
    curso_id: &str,
    nome: &str,
    conteudo_base64: &str,
) -> Result<MaterialCursoGravado, String> {
    let gravado = gravar_material_curso_em(dir_host, curso_id, nome, conteudo_base64)?;
    concessoes.conceder_biblioteca_pdf(&gravado.caminho);
    Ok(gravado)
}

fn apagar_material_curso_em(
    dir_host: &Path,
    curso_id: &str,
    caminho: &str,
) -> Result<bool, String> {
    let dir_curso = pasta_do_curso_pelo_id(dir_host, curso_id)
        .ok_or_else(|| ERRO_CURSO_NAO_ENCONTRADO.to_string())?;
    let dir = dir_materiais_do_curso_existente(&dir_curso)?;
    let original = Path::new(caminho);
    let meta = std::fs::symlink_metadata(original).map_err(|e| {
        format!(
            "casca_curso_material_apagar: recebido caminho {caminho:?}; esperado arquivo existente em {} ({e}).",
            dir.display()
        )
    })?;
    if meta.file_type().is_symlink() || !meta.is_file() {
        return Err(format!(
            "casca_curso_material_apagar: recebido caminho {caminho:?}; esperado arquivo dentro de <curso>/Materiais da Mesa/."
        ));
    }
    let canonico = crate::caminho::canonico(original).map_err(|e| {
        format!(
            "casca_curso_material_apagar: recebido caminho {caminho:?}; esperado arquivo existente em {} ({e}).",
            dir.display()
        )
    })?;
    let dentro = canonico.parent() == Some(dir.as_path())
        && std::fs::symlink_metadata(&canonico)
            .is_ok_and(|m| m.is_file() && !m.file_type().is_symlink())
        && nome_material_valido(
            &canonico
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_default(),
        );
    if !dentro {
        return Err(format!(
            "casca_curso_material_apagar: recebido caminho {caminho:?}; esperado arquivo dentro de <curso>/Materiais da Mesa/."
        ));
    }
    std::fs::remove_file(&canonico).map_err(|e| {
        format!(
            "casca_curso_material_apagar: apagar {} falhou: {e}",
            canonico.display()
        )
    })?;
    Ok(true)
}

/// Apaga um PDF só de `<curso>/Materiais da Mesa/` (rollback do D2),
/// resolvendo o curso pelo id na config/descoberta do host.
#[tauri::command]
pub fn casca_curso_material_apagar(
    estado: tauri::State<'_, crate::EstadoConfig>,
    webview: tauri::Webview,
    curso_id: String,
    caminho: String,
) -> Result<bool, String> {
    let comando = "casca_curso_material_apagar";
    crate::remetente::garantir_remetente(&webview, comando)?;
    let dir_host = crate::casca_dir_do_estado(&estado, comando)?;
    apagar_material_curso_em(Path::new(&dir_host), &curso_id, &caminho)
}

#[cfg(test)]
mod testes {
    use super::*;

    fn dir_temporario(rotulo: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "summa-livre-{rotulo}-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0)
        ));
        std::fs::create_dir_all(&dir).unwrap();
        crate::caminho::canonico(&dir).unwrap()
    }

    fn b64(bytes: &[u8]) -> String {
        crate::base64_codificar(bytes)
    }

    fn escrever_config(casca: &Path, valor: serde_json::Value) {
        std::fs::write(casca.join("config.json"), valor.to_string()).unwrap();
    }

    fn retrato_pasta(dir: &Path) -> Vec<(String, bool, u64)> {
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

    #[test]
    fn grava_material_e_recusa_o_mesmo_nome() {
        let dir = dir_temporario("gravar");
        let pdf = b"%PDF-1.7 texto de prova";
        let gravado = gravar_material(&dir, "sessao-1", "Aula.pdf", &b64(pdf)).unwrap();
        assert_eq!(gravado.bytes, pdf.len());
        assert!(Path::new(&gravado.path).is_file());
        let repetido = gravar_material(&dir, "sessao-1", "Aula.pdf", &b64(pdf)).unwrap_err();
        assert!(repetido.contains("já existe"), "erro inesperado: {repetido}");
        let proximo = gravar_material(&dir, "sessao-1", "Aula-2.pdf", &b64(pdf)).unwrap();
        assert!(proximo.path.ends_with("Aula-2.pdf"));
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn grava_material_de_curso_em_materiais_da_mesa_e_apaga_so_la() {
        let casca = dir_temporario("curso-gravar");
        let curso = casca.join("curso-teste");
        std::fs::create_dir_all(&curso).unwrap();
        escrever_config(
            &casca,
            serde_json::json!({
                "courses": [{"id": "curso-teste", "name": "Curso teste", "path": curso.to_string_lossy()}]
            }),
        );
        let pdf = b"%PDF-1.7 aula de prova";
        let gravado = gravar_material_curso_em(&casca, "curso-teste", "Aula.pdf", &b64(pdf)).unwrap();
        assert!(Path::new(&gravado.caminho).ends_with("Materiais da Mesa/Aula.pdf"), "{}", gravado.caminho);
        assert!(Path::new(&gravado.caminho).starts_with(&curso), "{}", gravado.caminho);
        assert_eq!(gravado.bytes, pdf.len());
        assert_eq!(gravado.sha256, crate::estudo::sha256_hex(pdf).unwrap());
        // Mesmo nome recusa; apagar fora da pasta do curso também.
        assert!(gravar_material_curso_em(&casca, "curso-teste", "Aula.pdf", &b64(pdf)).is_err());
        let concessoes = crate::concessoes::EstadoConcessoes::novo();
        let simulado = gravar_e_conceder_material(&casca, &concessoes, "curso-teste", "Simulado.pdf", &b64(pdf)).unwrap();
        let ler = |caminho: &str| crate::concessoes::autorizar_leitura_pdf(&casca, &concessoes, caminho, None, None);
        assert!(ler(&simulado.caminho).is_ok(), "o leitor abre o PDF que o app acabou de criar");
        assert!(ler(&gravado.caminho).is_err(), "só ele");
        let fora = curso.join("fora.pdf");
        std::fs::write(&fora, pdf).unwrap();
        assert!(apagar_material_curso_em(&casca, "curso-teste", &fora.to_string_lossy()).is_err());
        assert!(fora.is_file());
        assert!(apagar_material_curso_em(&casca, "curso-teste", &gravado.caminho).unwrap());
        assert!(!Path::new(&gravado.caminho).exists());
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn grava_em_curso_do_config_e_em_curso_descoberto_no_cofre() {
        let casca = dir_temporario("curso-cofre");
        let configurado = casca.join("cursos").join("Calc");
        std::fs::create_dir_all(&configurado).unwrap();
        let vault = casca.join("vault");
        let descoberto = vault.join("Courses").join("Geometria");
        std::fs::create_dir_all(&descoberto).unwrap();
        std::fs::write(descoberto.join("_state.md"), "---\ncourse: Geometria\n---\n").unwrap();
        escrever_config(
            &casca,
            serde_json::json!({
                "vaultPath": vault.to_string_lossy(),
                "courses": [{"id": "calc", "name": "Cálculo", "path": configurado.to_string_lossy()}]
            }),
        );
        let pdf = b"%PDF-1.7 aula";
        let configurado_gravado = gravar_material_curso_em(&casca, "calc", "Aula.pdf", &b64(pdf)).unwrap();
        assert!(Path::new(&configurado_gravado.caminho).is_file());
        assert!(Path::new(&configurado_gravado.caminho).starts_with(&configurado));
        let descoberto_gravado = gravar_material_curso_em(&casca, "Geometria", "Geo.pdf", &b64(pdf)).unwrap();
        assert!(Path::new(&descoberto_gravado.caminho).is_file());
        assert!(Path::new(&descoberto_gravado.caminho).starts_with(&descoberto));
        assert!(apagar_material_curso_em(&casca, "Geometria", &descoberto_gravado.caminho).unwrap());
        assert!(!Path::new(&descoberto_gravado.caminho).exists());
        assert!(Path::new(&configurado_gravado.caminho).is_file());
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn recusa_curso_desconhecido_oculto_mesa_free_e_vazio_sem_tocar_disco() {
        let casca = dir_temporario("curso-neg");
        let configurado = casca.join("cursos").join("Calc");
        std::fs::create_dir_all(&configurado).unwrap();
        let vault = casca.join("vault");
        let oculto = vault.join("Courses").join("Oculta");
        std::fs::create_dir_all(&oculto).unwrap();
        std::fs::write(oculto.join("_state.md"), "x").unwrap();
        let livre_cfg = casca.join("mesa-free-na-config");
        std::fs::create_dir_all(&livre_cfg).unwrap();
        escrever_config(
            &casca,
            serde_json::json!({
                "vaultPath": vault.to_string_lossy(),
                "courses": [
                    {"id": "calc", "name": "Cálculo", "path": configurado.to_string_lossy()},
                    {"id": "mesa-free", "name": "Livre", "path": livre_cfg.to_string_lossy()}
                ],
                "hiddenCourses": [{"id": "Oculta", "path": ""}]
            }),
        );
        let pdf = b"%PDF-1.7 aula";
        let fora = configurado.join("fora.pdf");
        for id in ["", "   ", "mesa-free", "Oculta", "desconhecido", "../calc"] {
            let erro = gravar_material_curso_em(&casca, id, "Aula.pdf", &b64(pdf)).unwrap_err();
            assert!(erro.contains("err.course.notFound"), "id {id:?}: {erro}");
            let erro = apagar_material_curso_em(&casca, id, &fora.to_string_lossy()).unwrap_err();
            assert!(erro.contains("err.course.notFound"), "id {id:?}: {erro}");
        }
        assert!(!configurado.join("Materiais da Mesa").exists(), "curso válido não foi tocado");
        assert!(!livre_cfg.join("Materiais da Mesa").exists(), "mesa-free não pode virar pasta");
        assert!(!oculto.join("Materiais da Mesa").exists(), "oculta não pode virar pasta");
        std::fs::remove_file(casca.join("config.json")).unwrap();
        let erro = gravar_material_curso_em(&casca, "calc", "Aula.pdf", &b64(pdf)).unwrap_err();
        assert!(erro.contains("err.course.notFound"), "sem config: {erro}");
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn gravar_curso_valida_nome_e_pdf_antes_de_criar_materiais_da_mesa() {
        let casca = dir_temporario("curso-validar");
        let curso = casca.join("curso");
        std::fs::create_dir_all(&curso).unwrap();
        escrever_config(
            &casca,
            serde_json::json!({
                "courses": [{"id": "calc", "name": "Cálculo", "path": curso.to_string_lossy()}]
            }),
        );
        for nome in ["../Aula.pdf", "pasta/Aula.pdf", "Aula.txt", ".pdf"] {
            let erro = gravar_material_curso_em(&casca, "calc", nome, &b64(b"%PDF-1.7")).unwrap_err();
            assert!(erro.contains("nome"), "nome {nome:?}: {erro}");
        }
        let erro = gravar_material_curso_em(&casca, "calc", "Aula.pdf", "***").unwrap_err();
        assert!(erro.contains("base64"), "{erro}");
        let erro = gravar_material_curso_em(&casca, "calc", "Aula.pdf", &b64(b"nao e pdf")).unwrap_err();
        assert!(erro.contains("%PDF-"), "{erro}");
        assert!(!curso.join("Materiais da Mesa").exists(), "validação falha antes de criar pasta");
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn apagar_sem_materiais_da_mesa_recusa_sem_criar_pasta_nem_tocar_disco() {
        let casca = dir_temporario("apagar-sem-pasta");
        let curso = casca.join("curso");
        let outro = casca.join("outro");
        let outro_materiais = outro.join("Materiais da Mesa");
        std::fs::create_dir_all(&curso).unwrap();
        std::fs::create_dir_all(&outro_materiais).unwrap();
        let pdf = b"%PDF-1.7 fora";
        std::fs::write(curso.join("fora.pdf"), pdf).unwrap();
        std::fs::write(outro_materiais.join("Outro.pdf"), pdf).unwrap();
        escrever_config(
            &casca,
            serde_json::json!({
                "courses": [{"id": "calc", "name": "Cálculo", "path": curso.to_string_lossy()}]
            }),
        );
        let retrato_curso = retrato_pasta(&curso);
        let retrato_outro = retrato_pasta(&outro);
        let alvos = [
            curso.join("Materiais da Mesa").join("Aula.pdf"),
            curso.join("fora.pdf"),
            outro_materiais.join("Outro.pdf"),
            curso.join("Materiais da Mesa"),
        ];
        for alvo in alvos {
            let erro = apagar_material_curso_em(&casca, "calc", &alvo.to_string_lossy()).unwrap_err();
            assert!(erro.contains("Materiais da Mesa"), "alvo {:?}: {erro}", alvo);
            assert!(
                !curso.join("Materiais da Mesa").exists(),
                "apagar não pode criar Materiais da Mesa"
            );
        }
        assert_eq!(retrato_pasta(&curso), retrato_curso, "nada mudou na pasta do curso");
        assert_eq!(retrato_pasta(&outro), retrato_outro, "nada mudou fora do curso");
        assert!(curso.join("fora.pdf").is_file());
        assert!(outro_materiais.join("Outro.pdf").is_file());
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn recusa_materiais_da_mesa_como_arquivo_comum() {
        let casca = dir_temporario("curso-arquivo");
        let curso = casca.join("curso");
        std::fs::create_dir_all(&curso).unwrap();
        std::fs::write(curso.join("Materiais da Mesa"), b"nao e pasta").unwrap();
        escrever_config(
            &casca,
            serde_json::json!({
                "courses": [{"id": "calc", "name": "Cálculo", "path": curso.to_string_lossy()}]
            }),
        );
        let pdf = b"%PDF-1.7 aula";
        let erro = gravar_material_curso_em(&casca, "calc", "Aula.pdf", &b64(pdf)).unwrap_err();
        assert!(erro.contains("Materiais da Mesa"), "{erro}");
        let fora = curso.join("fora.pdf");
        std::fs::write(&fora, pdf).unwrap();
        let erro = apagar_material_curso_em(&casca, "calc", &fora.to_string_lossy()).unwrap_err();
        assert!(erro.contains("Materiais da Mesa"), "{erro}");
        assert!(fora.is_file());
        std::fs::remove_dir_all(&casca).ok();
    }

    #[cfg(unix)]
    #[test]
    fn recusa_materiais_da_mesa_e_caminho_como_symlink() {
        use std::os::unix::fs::symlink;
        let casca = dir_temporario("curso-link");
        let curso = casca.join("curso");
        let externo = casca.join("externo");
        std::fs::create_dir_all(&curso).unwrap();
        std::fs::create_dir_all(&externo).unwrap();
        symlink(&externo, curso.join("Materiais da Mesa")).unwrap();
        escrever_config(
            &casca,
            serde_json::json!({
                "courses": [{"id": "calc", "name": "Cálculo", "path": curso.to_string_lossy()}]
            }),
        );
        let pdf = b"%PDF-1.7 aula";
        let erro = gravar_material_curso_em(&casca, "calc", "Aula.pdf", &b64(pdf)).unwrap_err();
        assert!(erro.contains("Materiais da Mesa"), "{erro}");
        assert!(!externo.join("Aula.pdf").exists(), "symlink não pode receber escrita");
        std::fs::write(externo.join("Intruso.pdf"), pdf).unwrap();
        let erro = apagar_material_curso_em(
            &casca,
            "calc",
            &externo.join("Intruso.pdf").to_string_lossy(),
        )
        .unwrap_err();
        assert!(erro.contains("Materiais da Mesa"), "{erro}");
        assert!(externo.join("Intruso.pdf").is_file(), "symlink não pode apagar fora");

        // Symlink dentro de Materiais da Mesa, para dentro e para fora, é recusado.
        let curso2 = casca.join("curso2");
        let materiais2 = curso2.join("Materiais da Mesa");
        std::fs::create_dir_all(&materiais2).unwrap();
        std::fs::write(materiais2.join("real.pdf"), pdf).unwrap();
        let externo2 = externo.join("alvo.pdf");
        std::fs::write(&externo2, pdf).unwrap();
        symlink(materiais2.join("real.pdf"), materiais2.join("link-interno.pdf")).unwrap();
        symlink(&externo2, materiais2.join("link-externo.pdf")).unwrap();
        escrever_config(
            &casca,
            serde_json::json!({
                "courses": [{"id": "calc2", "name": "Cálculo 2", "path": curso2.to_string_lossy()}]
            }),
        );
        for link in [
            materiais2.join("link-interno.pdf"),
            materiais2.join("link-externo.pdf"),
        ] {
            let erro = apagar_material_curso_em(&casca, "calc2", &link.to_string_lossy()).unwrap_err();
            assert!(erro.contains("Materiais da Mesa"), "{erro}");
        }
        assert!(materiais2.join("real.pdf").is_file(), "real não pode ser apagado via link");
        assert!(externo2.is_file(), "alvo externo não pode ser apagado via link");
        std::fs::remove_dir_all(&casca).ok();
    }

    #[test]
    fn recusa_id_e_nome_fora_do_molde() {
        let dir = dir_temporario("molde");
        let pdf = b64(b"%PDF-1.7");
        for id in ["../fora", "a/b", "..", ""] {
            let erro = gravar_material(&dir, id, "Aula.pdf", &pdf).unwrap_err();
            assert!(erro.contains("sessaoId"), "id {id:?}: {erro}");
        }
        for nome in ["../Aula.pdf", "pasta/Aula.pdf", "Aula.txt", ".pdf"] {
            let erro = gravar_material(&dir, "sessao-1", nome, &pdf).unwrap_err();
            assert!(erro.contains("nome"), "nome {nome:?}: {erro}");
        }
        let sem_pdf = gravar_material(&dir, "sessao-1", "Aula.pdf", &b64(b"nao e pdf")).unwrap_err();
        assert!(sem_pdf.contains("%PDF-"), "{sem_pdf}");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn apagar_so_dentro_da_area_gerenciada() {
        let dir = dir_temporario("apagar");
        let pdf = b"%PDF-1.7 texto de prova";
        let gravado = gravar_material(&dir, "sessao-1", "Aula.pdf", &b64(pdf)).unwrap();
        assert!(apagar_material(&dir, &gravado.path).unwrap());
        assert!(!Path::new(&gravado.path).exists());
        // Fora da área livre: o erro nomeia o esperado e nada é apagado.
        let fora = dir.join("fora.pdf");
        std::fs::write(&fora, pdf).unwrap();
        let erro = apagar_material(&dir, &fora.to_string_lossy()).unwrap_err();
        assert!(erro.contains("free/<sessao>/materials"), "{erro}");
        assert!(fora.is_file());
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn dir_renderer_fora_da_casca_eh_ignorado_na_gravacao_e_no_apagar() {
        let raiz = dir_temporario("host-isolado");
        let host = raiz.join("host");
        let fora = raiz.join("fora");
        std::fs::create_dir_all(&host).unwrap();
        std::fs::create_dir_all(&fora).unwrap();
        let concessoes = crate::concessoes::EstadoConcessoes::novo();
        let pdf = b"%PDF-1.7 texto de prova";

        let gravado = gravar_material_com_concessao(
            &host,
            &fora,
            "sessao-1",
            "Aula.pdf",
            &b64(pdf),
            &concessoes,
        )
        .unwrap();
        assert!(Path::new(&gravado.path).starts_with(&host), "{}", gravado.path);
        assert!(Path::new(&gravado.path).is_file());
        assert!(!fora.join("free").exists(), "o dirCasca do renderer não pode receber escrita");
        assert!(concessoes.autorizado_leitor(&crate::caminho::canonico(&gravado.path).unwrap()));

        let externo = fora.join("free/sessao-1/materials/Externo.pdf");
        std::fs::create_dir_all(externo.parent().unwrap()).unwrap();
        std::fs::write(&externo, pdf).unwrap();
        assert!(apagar_material_no_dir_host(&host, &fora, &externo.to_string_lossy()).is_err());
        assert!(externo.is_file(), "apagar nunca alcança arquivo fora do dir_host");
        assert!(apagar_material_no_dir_host(&host, &fora, &gravado.path).unwrap());
        assert!(!Path::new(&gravado.path).exists());
        std::fs::remove_dir_all(&raiz).ok();
    }
}
