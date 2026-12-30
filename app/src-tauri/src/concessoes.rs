//! Concessões de PDF do host (`EstadoConcessoes`), espelho Rust de
//! `desk/pdf-grants.cjs` + `desk/pdf-host.cjs` da 1.5.3.
//!
//! Separa quatro conjuntos canônicos (sem misturar chat com leitor):
//! - `biblioteca_pdf`: liberam leitura no leitor e pasta irmã no resolver do tutor.
//! - `avulsos_pdf`: liberam só o próprio arquivo (leitor e tutor), nunca a pasta.
//! - `candidatos_chat_pdf`: vindos do picker `campo="chat"` ou do drop real;
//!   servem só para `chat-contar` e `casca_chat_pdf_conceder`, nunca ao leitor.
//! - `soltos_reais_pdf`: populados apenas por `WindowEvent::DragDrop` real do Tauri.
//!
//! Não existe IPC público para conceder caminho arbitrário: apenas fontes
//! confiáveis do host escrevem neste estado.

use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

#[derive(Default)]
struct ConjuntosConcessao {
    biblioteca_pdf: HashSet<PathBuf>,
    avulsos_pdf: HashSet<PathBuf>,
    candidatos_chat_pdf: HashSet<PathBuf>,
    soltos_reais_pdf: HashSet<PathBuf>,
    xopp: HashSet<PathBuf>,
    pastas_backup_escolhidas: HashSet<PathBuf>,
    pastas_primeira: HashSet<PathBuf>,
    pastas_fluxo: HashMap<String, HashSet<PathBuf>>,
    pacotes: HashSet<PathBuf>,
}

/* `Arc` interno: o ouvinte Ambitus recebe uma cópia do mesmo estado vivo sem
   virar dono de um segundo conjunto divergente. */
#[derive(Default, Clone)]
pub struct EstadoConcessoes(Arc<Mutex<ConjuntosConcessao>>);

fn pdf_regular_canonico(caminho: &Path) -> Option<PathBuf> {
    let real = crate::caminho::canonico(caminho).ok()?;
    let ext_ok = real.extension().is_some_and(|e| e.eq_ignore_ascii_case("pdf"));
    let regular = std::fs::symlink_metadata(&real).is_ok_and(|m| m.file_type().is_file());
    (ext_ok && regular).then_some(real)
}

fn xopp_regular_canonico(caminho: &Path) -> Option<PathBuf> {
    let real = crate::caminho::canonico(caminho).ok()?;
    let ext_ok = real.extension().is_some_and(|e| e.eq_ignore_ascii_case("xopp"));
    let regular = std::fs::symlink_metadata(&real).is_ok_and(|m| m.file_type().is_file());
    (ext_ok && regular).then_some(real)
}

fn pacote_regular_canonico(caminho: &Path) -> Option<PathBuf> {
    if !caminho.is_absolute() {
        return None;
    }
    let real = crate::caminho::canonico(caminho).ok()?;
    let regular = std::fs::symlink_metadata(&real).is_ok_and(|m| m.file_type().is_file());
    regular.then_some(real)
}

/// Normalização lexical do `path.resolve` fiel: absoluta, sem `.` e com `..`
/// resolvido no próprio caminho (na raiz, `..` fica na raiz).
fn normalizar_lexico(caminho: &Path) -> Option<PathBuf> {
    use std::path::Component;
    if !caminho.is_absolute() {
        return None;
    }
    let mut saida = PathBuf::new();
    for componente in caminho.components() {
        match componente {
            Component::Prefix(prefixo) => saida.push(prefixo.as_os_str()),
            Component::RootDir => saida.push(Component::RootDir.as_os_str()),
            Component::CurDir => {}
            Component::ParentDir => {
                if matches!(saida.components().next_back(), Some(Component::Normal(_))) {
                    saida.pop();
                }
            }
            Component::Normal(parte) => saida.push(parte),
        }
    }
    saida.is_absolute().then_some(saida)
}

/// Canonicaliza o maior ancestral existente e recompõe a cauda que ainda não
/// existe (pasta nova do fluxo da primeira abertura). Falha fechada em
/// qualquer erro que não seja "ainda não existe".
fn canonico_com_cauda(lexico: &Path) -> Option<PathBuf> {
    let mut candidato = lexico.to_path_buf();
    let mut cauda: Vec<std::ffi::OsString> = Vec::new();
    loop {
        if let Ok(mut real) = crate::caminho::canonico(&candidato) {
            for parte in cauda.iter().rev() {
                real.push(parte);
            }
            return Some(real);
        }
        match std::fs::symlink_metadata(&candidato) {
            Ok(_) => return None,
            Err(erro) if erro.kind() == std::io::ErrorKind::NotFound => {}
            Err(_) => return None,
        }
        let parte = candidato.file_name()?.to_os_string();
        cauda.push(parte);
        if !candidato.pop() {
            return None;
        }
    }
}

/// Normaliza uma pasta absoluta e existente-ou-nova para comparação: exige
/// string não vazia, sem NUL e absoluta; aplica a normalização lexical e
/// resolve o ancestral existente por `caminho::canonico`, conservando a cauda.
pub(crate) fn normalizar_pasta_tolerante(bruto: &str) -> Option<PathBuf> {
    if bruto.trim().is_empty() || bruto.contains('\0') {
        return None;
    }
    let lexico = normalizar_lexico(Path::new(bruto))?;
    canonico_com_cauda(&lexico)
}

/// Normalização lexical pura (`path.resolve` fiel) de uma pasta absoluta,
/// sem resolver symlinks: usada para operar no caminho que o diálogo entregou
/// depois de a allowlist conferir o canônico equivalente.
pub(crate) fn normalizar_pasta_lexical(bruto: &str) -> Option<PathBuf> {
    if bruto.trim().is_empty() || bruto.contains('\0') {
        return None;
    }
    normalizar_lexico(Path::new(bruto))
}

fn inserir_biblioteca(conjuntos: &mut ConjuntosConcessao, real: PathBuf) {
    conjuntos.avulsos_pdf.remove(&real);
    conjuntos.biblioteca_pdf.insert(real);
}

fn inserir_avulso(conjuntos: &mut ConjuntosConcessao, real: PathBuf) {
    if conjuntos.biblioteca_pdf.contains(&real) {
        return;
    }
    conjuntos.avulsos_pdf.insert(real);
}

impl EstadoConcessoes {
    pub fn novo() -> Self {
        Self::default()
    }

    /// Registra uma pasta de dados entregue por fonte confiável do host
    /// (`casca_primeira_defaults` ou o picker nativo `campo="primeira"`).
    /// Caminhos relativos, vazios, com NUL ou não canonicalizáveis são
    /// ignorados (fail-closed).
    pub fn entregar_pasta_primeira(&self, caminho: impl AsRef<Path>) -> Option<PathBuf> {
        let bruto = caminho.as_ref().to_str()?;
        let normalizado = normalizar_pasta_tolerante(bruto)?;
        let mut conjuntos = self.0.lock().ok()?;
        conjuntos.pastas_primeira.insert(normalizado.clone());
        Some(normalizado)
    }

    /// `caminho` normalizado é exatamente uma das pastas entregues.
    pub fn pasta_primeira_autorizada(&self, caminho: impl AsRef<Path>) -> bool {
        self.pasta_primeira_normalizada(caminho.as_ref()).is_some()
    }

    /// Devolve o caminho normalizado (ancestral canônico + cauda) quando ele
    /// pertence ao conjunto de pastas entregues; `None` caso contrário.
    pub(crate) fn pasta_primeira_normalizada(&self, caminho: &Path) -> Option<PathBuf> {
        let bruto = caminho.to_str()?;
        let normalizado = normalizar_pasta_tolerante(bruto)?;
        let conjuntos = self.0.lock().ok()?;
        conjuntos
            .pastas_primeira
            .contains(&normalizado)
            .then_some(normalizado)
    }

    /// Registra uma pasta entregue por fluxo próprio do diálogo nativo
    /// (`casca_escolher` com `campo`: `"backup"`, `"promocao"`, ...).
    /// Caminhos relativos, vazios, com NUL ou não canonicalizáveis são
    /// ignorados (fail-closed).
    pub fn conceder_pasta_fluxo(&self, fluxo: &str, caminho: impl AsRef<Path>) -> Option<PathBuf> {
        if fluxo.trim().is_empty() {
            return None;
        }
        let bruto = caminho.as_ref().to_str()?;
        let normalizado = normalizar_pasta_tolerante(bruto)?;
        let mut conjuntos = self.0.lock().ok()?;
        conjuntos
            .pastas_fluxo
            .entry(fluxo.to_string())
            .or_default()
            .insert(normalizado.clone());
        Some(normalizado)
    }

    /// `caminho` normalizado é exatamente uma das pastas entregues no fluxo.
    pub fn pasta_fluxo_autorizada(&self, fluxo: &str, caminho: impl AsRef<Path>) -> bool {
        let Some(bruto) = caminho.as_ref().to_str() else {
            return false;
        };
        let Some(normalizado) = normalizar_pasta_tolerante(bruto) else {
            return false;
        };
        self.pasta_fluxo_contem(fluxo, &normalizado)
    }

    /// Confere um caminho já normalizado contra o conjunto do fluxo.
    pub(crate) fn pasta_fluxo_contem(&self, fluxo: &str, normalizado: &Path) -> bool {
        self.0
            .lock()
            .map(|conjuntos| {
                conjuntos
                    .pastas_fluxo
                    .get(fluxo)
                    .is_some_and(|pastas| pastas.contains(normalizado))
            })
            .unwrap_or(false)
    }

    /// Registra um pacote `.mesa-materia` entregue pelo diálogo nativo
    /// (`campo="pacote"`): só arquivo regular canônico entra (fail-closed).
    pub fn conceder_pacote(&self, caminho: impl AsRef<Path>) -> Option<PathBuf> {
        let real = pacote_regular_canonico(caminho.as_ref())?;
        let mut conjuntos = self.0.lock().ok()?;
        conjuntos.pacotes.insert(real.clone());
        Some(real)
    }

    /// Devolve o caminho canônico do pacote escolhido; qualquer outro
    /// arquivo (não escolhido, ausente, link quebrado ou não regular) falha.
    pub(crate) fn pacote_normalizado(&self, caminho: &Path) -> Option<PathBuf> {
        let real = pacote_regular_canonico(caminho)?;
        let conjuntos = self.0.lock().ok()?;
        conjuntos.pacotes.contains(&real).then_some(real)
    }

    pub fn pacote_autorizado(&self, caminho: impl AsRef<Path>) -> bool {
        self.pacote_normalizado(caminho.as_ref()).is_some()
    }

    pub fn conceder_biblioteca_pdf(&self, caminho: impl AsRef<Path>) -> Option<PathBuf> {
        let real = pdf_regular_canonico(caminho.as_ref())?;
        let mut conjuntos = self.0.lock().ok()?;
        inserir_biblioteca(&mut conjuntos, real.clone());
        Some(real)
    }

    pub fn conceder_biblioteca_pdfs<I, P>(&self, caminhos: I)
    where
        I: IntoIterator<Item = P>,
        P: AsRef<Path>,
    {
        let reais: Vec<PathBuf> = caminhos
            .into_iter()
            .filter_map(|p| pdf_regular_canonico(p.as_ref()))
            .collect();
        if reais.is_empty() {
            return;
        }
        let Ok(mut conjuntos) = self.0.lock() else {
            return;
        };
        for real in reais {
            inserir_biblioteca(&mut conjuntos, real);
        }
    }

    pub fn conceder_avulso_pdf(&self, caminho: impl AsRef<Path>) -> Option<PathBuf> {
        let real = pdf_regular_canonico(caminho.as_ref())?;
        let mut conjuntos = self.0.lock().ok()?;
        inserir_avulso(&mut conjuntos, real.clone());
        Some(real)
    }

    pub fn conceder_candidato_chat_pdf(&self, caminho: impl AsRef<Path>) -> Option<PathBuf> {
        let real = pdf_regular_canonico(caminho.as_ref())?;
        let mut conjuntos = self.0.lock().ok()?;
        conjuntos.candidatos_chat_pdf.insert(real.clone());
        Some(real)
    }

    /// Concede um `.xopp` entregue por fonte confiável do host (diálogo nativo,
    /// estado/pending gravados pelo host ou página validada da ponte Ambitus).
    pub fn conceder_xopp(&self, caminho: impl AsRef<Path>) -> Option<PathBuf> {
        let real = xopp_regular_canonico(caminho.as_ref())?;
        let mut conjuntos = self.0.lock().ok()?;
        conjuntos.xopp.insert(real.clone());
        Some(real)
    }

    /// Registra caminhos recebidos do `WindowEvent::DragDrop` real do Tauri.
    /// Ficam fora de `avulsos_pdf` até `casca_pdf_soltado_validar` aceitar no
    /// leitor, evitando que um PDF solto só no chat vaze para o leitor.
    pub fn registrar_soltos_reais<I, P>(&self, caminhos: I)
    where
        I: IntoIterator<Item = P>,
        P: AsRef<Path>,
    {
        let reais: Vec<PathBuf> = caminhos
            .into_iter()
            .filter_map(|p| pdf_regular_canonico(p.as_ref()))
            .collect();
        if reais.is_empty() {
            return;
        }
        let Ok(mut conjuntos) = self.0.lock() else {
            return;
        };
        for real in reais {
            conjuntos.soltos_reais_pdf.insert(real.clone());
            conjuntos.candidatos_chat_pdf.insert(real);
        }
    }

    #[cfg(test)]
    pub fn reiniciar_pdf<IB, PB, IR, PR>(&self, biblioteca: IB, restaurados: IR)
    where
        IB: IntoIterator<Item = PB>,
        PB: AsRef<Path>,
        IR: IntoIterator<Item = PR>,
        PR: AsRef<Path>,
    {
        let bib_reais: Vec<PathBuf> = biblioteca
            .into_iter()
            .filter_map(|p| pdf_regular_canonico(p.as_ref()))
            .collect();
        let rest_reais: Vec<PathBuf> = restaurados
            .into_iter()
            .filter_map(|p| pdf_regular_canonico(p.as_ref()))
            .collect();
        let Ok(mut conjuntos) = self.0.lock() else {
            return;
        };
        conjuntos.biblioteca_pdf.clear();
        conjuntos.avulsos_pdf.clear();
        for real in bib_reais {
            inserir_biblioteca(&mut conjuntos, real);
        }
        for real in rest_reais {
            inserir_avulso(&mut conjuntos, real);
        }
    }

    pub fn biblioteca_pdf(&self) -> Vec<PathBuf> {
        self.0
            .lock()
            .map(|c| c.biblioteca_pdf.iter().cloned().collect())
            .unwrap_or_default()
    }

    pub fn avulsos_pdf(&self) -> Vec<PathBuf> {
        self.0
            .lock()
            .map(|c| c.avulsos_pdf.iter().cloned().collect())
            .unwrap_or_default()
    }

    pub fn exatos_com_chat(&self, dir_casca: &Path, sessao: Option<&str>) -> Vec<PathBuf> {
        let mut exatos = self.avulsos_pdf();
        if let Some(sessao) = sessao.map(str::trim).filter(|s| !s.is_empty()) {
            for item in crate::chatpdf::concedidos(dir_casca, sessao) {
                if let Ok(real) = crate::caminho::canonico(&item) {
                    if !exatos.contains(&real) {
                        exatos.push(real);
                    }
                }
            }
        }
        exatos
    }

    pub fn autorizado_leitor(&self, canonico: &Path) -> bool {
        self.0
            .lock()
            .map(|c| c.biblioteca_pdf.contains(canonico) || c.avulsos_pdf.contains(canonico))
            .unwrap_or(false)
    }

    pub fn autorizado_xopp(&self, canonico: &Path) -> bool {
        self.0
            .lock()
            .map(|c| c.xopp.contains(canonico))
            .unwrap_or(false)
    }

    pub fn autorizado_chat_contar(&self, canonico: &Path) -> bool {
        self.0
            .lock()
            .map(|c| {
                c.candidatos_chat_pdf.contains(canonico)
                    || c.soltos_reais_pdf.contains(canonico)
                    || c.avulsos_pdf.contains(canonico)
                    || c.biblioteca_pdf.contains(canonico)
            })
            .unwrap_or(false)
    }

    pub fn consumir_solto_real(&self, caminho: &Path) -> bool {
        let Ok(real) = crate::caminho::canonico(caminho) else {
            return false;
        };
        self.0
            .lock()
            .map(|mut c| c.soltos_reais_pdf.remove(&real))
            .unwrap_or(false)
    }

    /// Registra uma pasta escolhida pelo picker nativo do host como token de
    /// uso único para o destino do backup (M1): o caminho só vale porque veio
    /// do diálogo de pasta neste processo.
    pub fn conceder_pasta_backup(&self, caminho: impl AsRef<Path>) -> Option<PathBuf> {
        let real = crate::copia::realpath_tolerante(caminho.as_ref());
        if !real.is_dir() {
            return None;
        }
        let mut conjuntos = self.0.lock().ok()?;
        conjuntos.pastas_backup_escolhidas.insert(real.clone());
        Some(real)
    }

    /// Consome o token de uso único da pasta escolhida pelo picker nativo.
    pub fn consumir_pasta_backup_escolhida(&self, caminho: &Path) -> bool {
        let real = crate::copia::realpath_tolerante(caminho);
        self.0
            .lock()
            .map(|mut c| c.pastas_backup_escolhidas.remove(&real))
            .unwrap_or(false)
    }

    pub fn eh_candidato_chat_ou_solto(&self, caminho: &Path) -> bool {
        let Ok(real) = crate::caminho::canonico(caminho) else {
            return false;
        };
        self.0
            .lock()
            .map(|c| c.candidatos_chat_pdf.contains(&real) || c.soltos_reais_pdf.contains(&real))
            .unwrap_or(false)
    }

    fn pdfs_leitor(&self) -> HashSet<PathBuf> {
        self.0
            .lock()
            .map(|c| {
                c.biblioteca_pdf
                    .iter()
                    .chain(c.avulsos_pdf.iter())
                    .cloned()
                    .collect()
            })
            .unwrap_or_default()
    }

    fn xopps_canonicos(&self) -> HashSet<PathBuf> {
        self.0
            .lock()
            .map(|c| c.xopp.iter().cloned().collect())
            .unwrap_or_default()
    }
}

fn extrair_caminho_pdf(item: &Value) -> Option<&str> {
    match item {
        Value::String(texto) => (!texto.trim().is_empty()).then_some(texto.as_str()),
        Value::Object(obj) => obj
            .get("path")
            .and_then(Value::as_str)
            .filter(|texto| !texto.trim().is_empty()),
        _ => None,
    }
}

fn coletar_de_lista_pdfs(lista: Option<&Vec<Value>>, crus: &mut HashSet<String>) {
    let Some(itens) = lista else { return };
    for item in itens {
        if let Some(caminho) = extrair_caminho_pdf(item) {
            crus.insert(caminho.to_string());
        }
    }
}

fn coletar_de_session_studies(mapa: Option<&serde_json::Map<String, Value>>, crus: &mut HashSet<String>) {
    let Some(estudos) = mapa else { return };
    for estudo in estudos.values() {
        let Some(obj) = estudo.as_object() else { continue };
        if let Some(pdf) = obj.get("pdf").and_then(Value::as_str).filter(|s| !s.trim().is_empty()) {
            crus.insert(pdf.to_string());
        }
        coletar_de_lista_pdfs(obj.get("pdfs").and_then(Value::as_array), crus);
        if let Some(ref_path) = obj
            .get("ref")
            .and_then(|r| r.get("path"))
            .and_then(Value::as_str)
            .filter(|s| !s.trim().is_empty())
        {
            crus.insert(ref_path.to_string());
        }
    }
}

fn coletar_pdfs_paineis_do_estado(estado: &Value) -> HashSet<String> {
    let mut crus = HashSet::new();
    let Some(obj) = estado.as_object() else {
        return crus;
    };
    coletar_de_lista_pdfs(obj.get("pdfs").and_then(Value::as_array), &mut crus);
    coletar_de_session_studies(obj.get("sessionStudies").and_then(Value::as_object), &mut crus);
    if let Some(cursos) = obj.get("courseStates").and_then(Value::as_object) {
        for curso in cursos.values() {
            coletar_de_lista_pdfs(curso.get("pdfs").and_then(Value::as_array), &mut crus);
            coletar_de_session_studies(
                curso.get("sessionStudies").and_then(Value::as_object),
                &mut crus,
            );
        }
    }
    if let Some(sessoes) = obj
        .get("free")
        .and_then(|f| f.get("sessions"))
        .and_then(Value::as_object)
    {
        for sessao in sessoes.values() {
            coletar_de_lista_pdfs(sessao.get("pdfs").and_then(Value::as_array), &mut crus);
        }
    }
    crus
}


fn xopp_de_estudo(obj: &serde_json::Map<String, Value>, crus: &mut HashSet<String>) {
    if let Some(caminho) = obj
        .get("xopp")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        crus.insert(caminho.to_string());
    }
}

fn coletar_xopps_container(valor: &Value, crus: &mut HashSet<String>) {
    let Some(obj) = valor.as_object() else {
        return;
    };
    if let Some(estudo) = obj.get("study").and_then(Value::as_object) {
        xopp_de_estudo(estudo, crus);
    }
    if let Some(estudos) = obj.get("sessionStudies").and_then(Value::as_object) {
        for estudo in estudos.values().filter_map(Value::as_object) {
            xopp_de_estudo(estudo, crus);
        }
    }
}

fn coletar_xopps_paineis_do_estado(estado: &Value) -> HashSet<String> {
    let mut crus = HashSet::new();
    coletar_xopps_container(estado, &mut crus);
    let Some(obj) = estado.as_object() else {
        return crus;
    };
    if let Some(cursos) = obj.get("courseStates").and_then(Value::as_object) {
        for curso in cursos.values() {
            coletar_xopps_container(curso, &mut crus);
        }
    }
    if let Some(sessoes) = obj
        .get("free")
        .and_then(|f| f.get("sessions"))
        .and_then(Value::as_object)
    {
        for sessao in sessoes.values() {
            coletar_xopps_container(sessao, &mut crus);
        }
    }
    crus
}

fn coletar_caminhos_notebooks(lista: Option<&Vec<Value>>, crus: &mut HashSet<String>) {
    let Some(itens) = lista else { return };
    for item in itens {
        let caminho = match item {
            Value::String(texto) => Some(texto.as_str()),
            Value::Object(obj) => obj
                .get("caminho")
                .or_else(|| obj.get("path"))
                .and_then(Value::as_str),
            _ => None,
        };
        if let Some(caminho) = caminho.map(str::trim).filter(|s| !s.is_empty()) {
            crus.insert(caminho.to_string());
        }
    }
}

/// O `pending.json` gravado pelo host já passou pelo normalizador que exige
/// arquivo existente; aqui só a extensão/existência do `.xopp` entra na
/// concessão, como no `authorizePendingNotebooks` fiel.
fn conceder_xopps_pendentes(concessoes: &EstadoConcessoes, dir_casca: &Path) {
    let Ok(texto) = crate::config::ler_texto_com_retry(&dir_casca.join("pending.json")) else {
        return;
    };
    let Ok(valor) = serde_json::from_str::<Value>(&texto) else {
        return;
    };
    let mut crus = HashSet::new();
    for entrada in valor.as_object().into_iter().flat_map(|obj| obj.values()) {
        coletar_caminhos_notebooks(entrada.get("notebooks").and_then(Value::as_array), &mut crus);
        if let Some(itens) = entrada.get("items").and_then(Value::as_array) {
            for item in itens {
                coletar_caminhos_notebooks(item.get("notebooks").and_then(Value::as_array), &mut crus);
            }
        }
    }
    for caminho in crus {
        concessoes.conceder_xopp(caminho);
    }
}

fn coletar_materiais_livres(estado: &Value, dir_casca: &Path, saida: &mut Vec<PathBuf>) {
    let Some(livre) = estado.get("free").and_then(Value::as_object) else {
        return;
    };
    for chave in ["sessions", "workspaces"] {
        let Some(mapa) = livre.get(chave).and_then(Value::as_object) else {
            continue;
        };
        for entrada in mapa.values() {
            let Some(materiais) = entrada.get("materials").and_then(Value::as_array) else {
                continue;
            };
            for mat in materiais {
                let Some(caminho) = mat.get("path").and_then(Value::as_str) else {
                    continue;
                };
                if let Some(confinado) = crate::livre::dentro_area_livre(dir_casca, Path::new(caminho)) {
                    saida.push(confinado);
                }
            }
        }
    }
}

/// Carrega no boot as fontes confiáveis já presentes em disco antes de qualquer
/// `casca_gravar_estado` ou leitura de PDF, reaproveitando o `estado.json` já lido.
pub fn carregar_do_disco_com_estado(
    concessoes: &EstadoConcessoes,
    dir_casca: &Path,
    pdf_partida: Option<&str>,
    estado: Option<&Value>,
) {
    if let Some(pdf) = pdf_partida.map(str::trim).filter(|p| !p.is_empty()) {
        concessoes.conceder_biblioteca_pdf(pdf);
    }
    for id in crate::estudo::listar_livros(dir_casca) {
        if crate::estudo::livro_referencia_existe(dir_casca, &id) {
            concessoes.conceder_biblioteca_pdf(dir_casca.join("livros").join(id).join("livro.pdf"));
        }
    }
    if let Some(estado) = estado {
        let mut materiais_livres = Vec::new();
        coletar_materiais_livres(estado, dir_casca, &mut materiais_livres);
        concessoes.conceder_biblioteca_pdfs(materiais_livres);

        let mut restaurados = HashSet::new();
        if let Some(obj) = estado.as_object() {
            coletar_de_lista_pdfs(obj.get("pdfs").and_then(Value::as_array), &mut restaurados);
            coletar_de_session_studies(obj.get("sessionStudies").and_then(Value::as_object), &mut restaurados);
            if let Some(cursos) = obj.get("courseStates").and_then(Value::as_object) {
                for curso in cursos.values() {
                    coletar_de_lista_pdfs(curso.get("pdfs").and_then(Value::as_array), &mut restaurados);
                    coletar_de_session_studies(
                        curso.get("sessionStudies").and_then(Value::as_object),
                        &mut restaurados,
                    );
                }
            }
        }
        for caminho in restaurados {
            concessoes.conceder_avulso_pdf(caminho);
        }
        for caminho in coletar_xopps_paineis_do_estado(estado) {
            concessoes.conceder_xopp(caminho);
        }
    }
    conceder_xopps_pendentes(concessoes, dir_casca);
}

#[cfg(test)]
pub fn carregar_do_disco(
    concessoes: &EstadoConcessoes,
    dir_casca: &Path,
    pdf_partida: Option<&str>,
) {
    let estado = crate::config::ler_texto_com_retry(&dir_casca.join("estado.json"))
        .ok()
        .and_then(|texto| serde_json::from_str::<Value>(&texto).ok());
    carregar_do_disco_com_estado(concessoes, dir_casca, pdf_partida, estado.as_ref());
}

fn caminho_pdf_permitido(
    bruto: &str,
    permitidos_canon: &HashSet<PathBuf>,
    anterior_crus: &HashSet<String>,
) -> bool {
    if anterior_crus.contains(bruto) {
        return true;
    }
    crate::caminho::canonico(bruto)
        .ok()
        .is_some_and(|real| permitidos_canon.contains(&real))
}

fn filtrar_lista_pdfs(
    lista: &mut Vec<Value>,
    permitidos_canon: &HashSet<PathBuf>,
    anterior_crus: &HashSet<String>,
) {
    lista.retain(|item| {
        let Some(bruto) = extrair_caminho_pdf(item) else {
            return true;
        };
        caminho_pdf_permitido(bruto, permitidos_canon, anterior_crus)
    });
}

fn remover_campo_pdf_nao_permitido(
    obj: &mut serde_json::Map<String, Value>,
    chave: &str,
    permitidos_canon: &HashSet<PathBuf>,
    anterior_crus: &HashSet<String>,
) {
    let remover = obj
        .get(chave)
        .and_then(Value::as_str)
        .filter(|s| !s.trim().is_empty())
        .is_some_and(|caminho| !caminho_pdf_permitido(caminho, permitidos_canon, anterior_crus));
    if remover {
        obj.remove(chave);
    }
}

fn filtrar_session_studies(
    estudos: &mut serde_json::Map<String, Value>,
    permitidos_canon: &HashSet<PathBuf>,
    anterior_crus: &HashSet<String>,
) {
    for estudo in estudos.values_mut() {
        let Some(obj) = estudo.as_object_mut() else {
            continue;
        };
        remover_campo_pdf_nao_permitido(obj, "pdf", permitidos_canon, anterior_crus);
        if let Some(lista) = obj.get_mut("pdfs").and_then(Value::as_array_mut) {
            filtrar_lista_pdfs(lista, permitidos_canon, anterior_crus);
        }
        if let Some(ref_obj) = obj.get_mut("ref").and_then(Value::as_object_mut) {
            remover_campo_pdf_nao_permitido(ref_obj, "path", permitidos_canon, anterior_crus);
        }
    }
}

/// Filtra caminhos de PDF não autorizados diretamente no `Value` já parseado.
pub(crate) fn filtrar_pdfs_no_valor(
    valor: &mut Value,
    anterior: Option<&Value>,
    concessoes: &EstadoConcessoes,
) {
    let anterior_crus = anterior
        .map(coletar_pdfs_paineis_do_estado)
        .unwrap_or_default();
    let mut permitidos_canon = concessoes.pdfs_leitor();
    for bruto in &anterior_crus {
        if let Ok(real) = crate::caminho::canonico(bruto) {
            permitidos_canon.insert(real);
        }
    }
    if let Some(obj) = valor.as_object_mut() {
        if let Some(lista) = obj.get_mut("pdfs").and_then(Value::as_array_mut) {
            filtrar_lista_pdfs(lista, &permitidos_canon, &anterior_crus);
        }
        if let Some(estudos) = obj.get_mut("sessionStudies").and_then(Value::as_object_mut) {
            filtrar_session_studies(estudos, &permitidos_canon, &anterior_crus);
        }
        if let Some(cursos) = obj.get_mut("courseStates").and_then(Value::as_object_mut) {
            for curso in cursos.values_mut() {
                if let Some(lista) = curso.get_mut("pdfs").and_then(Value::as_array_mut) {
                    filtrar_lista_pdfs(lista, &permitidos_canon, &anterior_crus);
                }
                if let Some(estudos) = curso.get_mut("sessionStudies").and_then(Value::as_object_mut) {
                    filtrar_session_studies(estudos, &permitidos_canon, &anterior_crus);
                }
            }
        }
        if let Some(sessoes) = obj
            .get_mut("free")
            .and_then(|f| f.get_mut("sessions"))
            .and_then(Value::as_object_mut)
        {
            for sessao in sessoes.values_mut() {
                if let Some(lista) = sessao.get_mut("pdfs").and_then(Value::as_array_mut) {
                    filtrar_lista_pdfs(lista, &permitidos_canon, &anterior_crus);
                }
            }
        }
    }
}

/// Remove de `pdfs`, `sessionStudies`, `courseStates[*].{pdfs,sessionStudies}`
/// e `free.sessions[*].pdfs` qualquer caminho não autorizado pelo host (nem
/// presente em `anterior_json`). Preserva slots vazios/`null` e demais campos.
#[cfg(test)]
pub(crate) fn filtrar_pdfs_no_estado(
    estado_json: &str,
    anterior_json: &str,
    concessoes: &EstadoConcessoes,
) -> Result<String, String> {
    let mut valor: Value = serde_json::from_str(estado_json).map_err(|e| {
        format!("casca_gravar_estado: recebido JSON inválido ({e}); esperado objeto JSON.")
    })?;
    let anterior = if anterior_json.trim().is_empty() {
        None
    } else {
        serde_json::from_str::<Value>(anterior_json).ok()
    };
    filtrar_pdfs_no_valor(&mut valor, anterior.as_ref(), concessoes);
    serde_json::to_string(&valor).map_err(|e| {
        format!("casca_gravar_estado: serialização falhou ({e}); esperado estado JSON válido.")
    })
}


fn caminho_xopp_permitido(
    bruto: &str,
    permitidos_canon: &HashSet<PathBuf>,
    anterior_crus: &HashSet<String>,
) -> bool {
    if anterior_crus.contains(bruto) {
        return true;
    }
    crate::caminho::canonico(bruto)
        .ok()
        .is_some_and(|real| permitidos_canon.contains(&real))
}

/// O `cercearNaoAutorizado` do save fiel: o campo volta aparado quando é
/// autorizado; qualquer outra forma vira string vazia, nunca remove a chave.
fn filtrar_campo_xopp(
    obj: &mut serde_json::Map<String, Value>,
    permitidos_canon: &HashSet<PathBuf>,
    anterior_crus: &HashSet<String>,
) {
    let Some(valor) = obj.get("xopp") else {
        return;
    };
    let efetivo = valor
        .as_str()
        .map(str::trim)
        .filter(|caminho| !caminho.is_empty())
        .filter(|caminho| caminho_xopp_permitido(caminho, permitidos_canon, anterior_crus))
        .unwrap_or("")
        .to_string();
    obj.insert("xopp".to_string(), Value::String(efetivo));
}

fn filtrar_xopps_container(
    valor: &mut Value,
    permitidos_canon: &HashSet<PathBuf>,
    anterior_crus: &HashSet<String>,
) {
    let Some(obj) = valor.as_object_mut() else {
        return;
    };
    if let Some(estudo) = obj.get_mut("study").and_then(Value::as_object_mut) {
        filtrar_campo_xopp(estudo, permitidos_canon, anterior_crus);
    }
    if let Some(estudos) = obj.get_mut("sessionStudies").and_then(Value::as_object_mut) {
        for estudo in estudos.values_mut().filter_map(Value::as_object_mut) {
            filtrar_campo_xopp(estudo, permitidos_canon, anterior_crus);
        }
    }
}

/// Filtra `.xopp` não autorizados diretamente no `Value` já parseado.
pub(crate) fn filtrar_xopps_no_valor(
    valor: &mut Value,
    anterior: Option<&Value>,
    concessoes: &EstadoConcessoes,
) {
    let anterior_crus = anterior
        .map(coletar_xopps_paineis_do_estado)
        .unwrap_or_default();
    let mut permitidos_canon = concessoes.xopps_canonicos();
    for bruto in &anterior_crus {
        if let Ok(real) = crate::caminho::canonico(bruto) {
            permitidos_canon.insert(real);
        }
    }
    filtrar_xopps_container(valor, &permitidos_canon, &anterior_crus);
    if let Some(obj) = valor.as_object_mut() {
        if let Some(cursos) = obj.get_mut("courseStates").and_then(Value::as_object_mut) {
            for curso in cursos.values_mut() {
                filtrar_xopps_container(curso, &permitidos_canon, &anterior_crus);
            }
        }
        if let Some(sessoes) = obj
            .get_mut("free")
            .and_then(|f| f.get_mut("sessions"))
            .and_then(Value::as_object_mut)
        {
            for sessao in sessoes.values_mut() {
                filtrar_xopps_container(sessao, &permitidos_canon, &anterior_crus);
            }
        }
    }
}

/// Remove `.xopp` injetado pelo renderer em `study`/`sessionStudies` do topo,
/// das matérias e das sessões livres. Segue a mesma regra de persistência dos
/// PDFs: caminho cru presente no estado anterior sobrevive a uma ausência
/// transitória do arquivo, mas caminho novo fora da concessão do host zera.
#[cfg(test)]
pub(crate) fn filtrar_xopps_no_estado(
    estado_json: &str,
    anterior_json: &str,
    concessoes: &EstadoConcessoes,
) -> Result<String, String> {
    let mut valor: Value = serde_json::from_str(estado_json).map_err(|e| {
        format!("casca_gravar_estado: recebido JSON inválido ({e}); esperado objeto JSON.")
    })?;
    let anterior = if anterior_json.trim().is_empty() {
        None
    } else {
        serde_json::from_str::<Value>(anterior_json).ok()
    };
    filtrar_xopps_no_valor(&mut valor, anterior.as_ref(), concessoes);
    serde_json::to_string(&valor).map_err(|e| {
        format!("casca_gravar_estado: serialização falhou ({e}); esperado estado JSON válido.")
    })
}

/// Valida autorização de `ler_pdf` conforme `finalidade` (fail-closed).
/// Devolve o caminho canônico pronto para leitura.
pub(crate) fn autorizar_leitura_pdf(
    dir_casca: &Path,
    concessoes: &EstadoConcessoes,
    caminho: &str,
    sessao: Option<&str>,
    finalidade: Option<&str>,
) -> Result<PathBuf, String> {
    let formato = "caminho de arquivo .pdf existente (string não vazia)";
    if caminho.trim().is_empty() || !caminho.to_lowercase().ends_with(".pdf") {
        return Err(format!(
            "ler_pdf: recebido {caminho:?}; esperado {formato}."
        ));
    }
    let canonico = crate::caminho::canonico(caminho).map_err(|erro| {
        format!("ler_pdf: recebido {caminho:?} ({erro}); esperado {formato}.")
    })?;
    if !std::fs::symlink_metadata(&canonico).is_ok_and(|m| m.file_type().is_file()) {
        return Err(format!(
            "ler_pdf: recebido {caminho:?}; esperado {formato}."
        ));
    }
    match finalidade.unwrap_or("leitor") {
        "leitor" => {
            if concessoes.autorizado_leitor(&canonico) {
                Ok(canonico)
            } else {
                Err(format!(
                    "ler_pdf: PDF recusado para o leitor: recebido {caminho:?}. Esperado: PDF da biblioteca da matéria ou aberto/solto no leitor."
                ))
            }
        }
        "tutor" => {
            let bib = concessoes.biblioteca_pdf();
            let exatos = concessoes.exatos_com_chat(dir_casca, sessao);
            let resolvido = crate::estudo::resolver_pdf_com(caminho, &bib, &exatos)?;
            Ok(PathBuf::from(resolvido.caminho))
        }
        "chat-contar" => {
            if concessoes.autorizado_chat_contar(&canonico) {
                Ok(canonico)
            } else {
                Err(format!(
                    "ler_pdf: PDF recusado para contagem do chat: recebido {caminho:?}. Esperado: PDF escolhido ou solto no chat."
                ))
            }
        }
        outra => Err(format!(
            "ler_pdf: recebido finalidade {outra:?}; esperado \"leitor\", \"tutor\" ou \"chat-contar\"."
        )),
    }
}

#[cfg(all(
    unix,
    any(
        target_os = "macos",
        target_os = "ios",
        target_os = "freebsd",
        target_os = "openbsd",
        target_os = "netbsd",
        target_os = "dragonfly"
    )
))]
const O_NOFOLLOW_SO: i32 = 0x0100;
#[cfg(all(
    unix,
    target_os = "linux",
    any(target_arch = "aarch64", target_arch = "arm")
))]
const O_NOFOLLOW_SO: i32 = 0o100000;
#[cfg(all(
    unix,
    target_os = "linux",
    not(any(target_arch = "aarch64", target_arch = "arm"))
))]
const O_NOFOLLOW_SO: i32 = 0o400000;
#[cfg(all(
    unix,
    not(any(
        target_os = "macos",
        target_os = "ios",
        target_os = "freebsd",
        target_os = "openbsd",
        target_os = "netbsd",
        target_os = "dragonfly",
        target_os = "linux"
    ))
))]
const O_NOFOLLOW_SO: i32 = 0;

#[cfg(all(
    unix,
    any(
        target_os = "macos",
        target_os = "ios",
        target_os = "freebsd",
        target_os = "openbsd",
        target_os = "netbsd",
        target_os = "dragonfly"
    )
))]
const O_NONBLOCK_SO: i32 = 0x0004;
#[cfg(all(unix, target_os = "linux"))]
const O_NONBLOCK_SO: i32 = 0o4000;
#[cfg(all(
    unix,
    not(any(
        target_os = "macos",
        target_os = "ios",
        target_os = "freebsd",
        target_os = "openbsd",
        target_os = "netbsd",
        target_os = "dragonfly",
        target_os = "linux"
    ))
))]
const O_NONBLOCK_SO: i32 = 0;

/// Abre arquivo para leitura reutilizando o mesmo descritor para stat e leitura.
/// Em Unix usa `O_NOFOLLOW | O_NONBLOCK` para recusar symlink na ponta final e
/// não travar se o caminho for um FIFO antes da checagem `meta.is_file()`.
pub(crate) fn abrir_arquivo_sem_seguir(caminho: &Path) -> std::io::Result<std::fs::File> {
    let mut opcoes = std::fs::OpenOptions::new();
    opcoes.read(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opcoes.custom_flags(O_NOFOLLOW_SO | O_NONBLOCK_SO);
    }
    opcoes.open(caminho)
}

/// Lê até `destino.len()` bytes do início do descritor aberto (repete em `EINTR`).
pub(crate) fn ler_inicio_arquivo(
    arq: &mut std::fs::File,
    destino: &mut [u8],
) -> std::io::Result<usize> {
    use std::io::Read;
    let mut total = 0;
    while total < destino.len() {
        match arq.read(&mut destino[total..]) {
            Ok(0) => break,
            Ok(n) => total += n,
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(e) => return Err(e),
        }
    }
    Ok(total)
}

/// Confere assinatura `%PDF-x.y` nos primeiros 1024 bytes.
pub(crate) fn tem_cabecalho_pdf(bytes: &[u8]) -> bool {
    let inicio = &bytes[..bytes.len().min(1024)];
    inicio.windows(5).position(|w| w == b"%PDF-").is_some_and(|i| {
        let resto = &inicio[i + 5..];
        resto.len() >= 3
            && resto[0].is_ascii_digit()
            && resto[1] == b'.'
            && resto[2].is_ascii_digit()
    })
}

/// Lê PDF a partir de um único descritor aberto (sem reabrir por path): valida
/// `is_file()`, aplica `limite_bytes` opcional (inclusive durante a leitura) e
/// confere cabeçalho `%PDF-x.y` quando exigido (ex.: `finalidade="chat-contar"`).
pub(crate) fn ler_bytes_pdf_com_limite(
    canonico: &Path,
    caminho: &str,
    finalidade: &str,
    limite_bytes: Option<u64>,
    exigir_cabecalho: bool,
) -> Result<Vec<u8>, String> {
    use std::io::Read;
    let mut arq = abrir_arquivo_sem_seguir(canonico).map_err(|erro| {
        format!("ler_pdf: recebido {caminho:?} ({erro}); esperado arquivo legível.")
    })?;
    let meta = arq.metadata().map_err(|erro| {
        format!("ler_pdf: recebido {caminho:?} ({erro}); esperado arquivo legível.")
    })?;
    if !meta.is_file() {
        return Err(format!(
            "ler_pdf: recebido {caminho:?}; esperado arquivo regular."
        ));
    }
    if let Some(teto) = limite_bytes {
        if meta.len() > teto {
            return Err(format!(
                "ler_pdf: PDF de {finalidade} tem {} bytes; esperado até {teto} bytes.",
                meta.len()
            ));
        }
    }
    let mut bytes = Vec::new();
    if exigir_cabecalho {
        let mut cabeca = [0u8; 1024];
        let lidos = ler_inicio_arquivo(&mut arq, &mut cabeca).map_err(|erro| {
            format!("ler_pdf: recebido {caminho:?} ({erro}); esperado arquivo legível.")
        })?;
        if !tem_cabecalho_pdf(&cabeca[..lidos]) {
            return Err(format!(
                "ler_pdf: recebido {caminho:?} sem cabeçalho %PDF- válido; esperado arquivo PDF."
            ));
        }
        bytes.extend_from_slice(&cabeca[..lidos]);
    }
    let restante = limite_bytes
        .map(|t| t.saturating_sub(bytes.len() as u64).saturating_add(1))
        .unwrap_or(u64::MAX);
    arq.take(restante).read_to_end(&mut bytes).map_err(|erro| {
        format!("ler_pdf: recebido {caminho:?} ({erro}); esperado arquivo legível.")
    })?;
    if let Some(teto) = limite_bytes {
        if bytes.len() as u64 > teto {
            return Err(format!(
                "ler_pdf: PDF de {finalidade} excedeu o teto de {teto} bytes durante a leitura."
            ));
        }
    }
    Ok(bytes)
}

pub(crate) const PDF_LIMITE_INTEIRO_PADRAO: u64 = 2 * 1024 * 1024;
pub(crate) const PDF_FAIXA_INICIAL_PADRAO: u64 = 256 * 1024;
pub(crate) const PDF_MAX_FAIXA_BYTES: u64 = 16 * 1024 * 1024;

/// A versão do arquivo aberto, em microssegundos da última gravação (cabe num
/// número do JavaScript). Uma faixa pedida com outra versão é recusada: metade
/// de um PDF velho com metade do novo desenharia páginas quebradas.
fn versao_do_arquivo(meta: &std::fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|quando| quando.duration_since(std::time::UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_micros() as u64)
}

/// Lê o cabeçalho binário `[u64 LE tamanho_total][u64 LE versão][bytes iniciais ou inteiros]`
/// de um PDF já autorizado: arquivos até `limite_inteiro` voltam inteiros em
/// uma única ida ao disco/IPC; arquivos maiores devolvem só `inicio_bytes`
/// para o `PDFDataRangeTransport` buscar o restante sob demanda.
pub(crate) fn ler_inicio_pdf_com_tamanho(
    canonico: &Path,
    caminho: &str,
    limite_inteiro: u64,
    inicio_bytes: u64,
) -> Result<Vec<u8>, String> {
    use std::io::Read;
    let arq = abrir_arquivo_sem_seguir(canonico).map_err(|erro| {
        format!("ler_pdf_inicio: recebido {caminho:?} ({erro}); esperado arquivo legível.")
    })?;
    let meta = arq.metadata().map_err(|erro| {
        format!("ler_pdf_inicio: recebido {caminho:?} ({erro}); esperado arquivo legível.")
    })?;
    if !meta.is_file() {
        return Err(format!(
            "ler_pdf_inicio: recebido {caminho:?}; esperado arquivo regular."
        ));
    }
    let total = meta.len();
    let teto_inteiro = limite_inteiro.clamp(64 * 1024, 8 * 1024 * 1024);
    let teto_inicio = inicio_bytes.clamp(16 * 1024, 2 * 1024 * 1024);
    let ler_ate = if total <= teto_inteiro {
        total
    } else {
        teto_inicio.min(total)
    };
    let mut saida = Vec::with_capacity(16 + ler_ate as usize);
    saida.extend_from_slice(&total.to_le_bytes());
    saida.extend_from_slice(&versao_do_arquivo(&meta).to_le_bytes());
    arq.take(ler_ate).read_to_end(&mut saida).map_err(|erro| {
        format!("ler_pdf_inicio: recebido {caminho:?} ({erro}); esperado arquivo legível.")
    })?;
    Ok(saida)
}

/// Lê a faixa `[inicio, fim)` de um PDF já autorizado, sem carregar o arquivo
/// inteiro na memória. Rejeita faixas invertidas ou acima de
/// `PDF_MAX_FAIXA_BYTES`, e arquivo que mudou desde a abertura (`esperado` é o
/// tamanho e a versão de `ler_inicio_pdf_com_tamanho`).
pub(crate) fn ler_faixa_pdf(
    canonico: &Path,
    caminho: &str,
    inicio: u64,
    fim: u64,
    esperado: (u64, u64),
) -> Result<Vec<u8>, String> {
    use std::io::{Read, Seek, SeekFrom};
    if fim < inicio {
        return Err(format!(
            "ler_pdf_faixa: recebido inicio={inicio}, fim={fim}; esperado fim >= inicio."
        ));
    }
    let pedido = fim - inicio;
    if pedido > PDF_MAX_FAIXA_BYTES {
        return Err(format!(
            "ler_pdf_faixa: recebido faixa de {pedido} bytes; esperado até {PDF_MAX_FAIXA_BYTES} bytes."
        ));
    }
    let mut arq = abrir_arquivo_sem_seguir(canonico).map_err(|erro| {
        format!("ler_pdf_faixa: recebido {caminho:?} ({erro}); esperado arquivo legível.")
    })?;
    let meta = arq.metadata().map_err(|erro| {
        format!("ler_pdf_faixa: recebido {caminho:?} ({erro}); esperado arquivo legível.")
    })?;
    if !meta.is_file() {
        return Err(format!(
            "ler_pdf_faixa: recebido {caminho:?}; esperado arquivo regular."
        ));
    }
    let total = meta.len();
    if (total, versao_do_arquivo(&meta)) != esperado {
        return Err(format!(
            "ler_pdf_faixa: {caminho:?} mudou desde que foi aberto; esperado o mesmo arquivo."
        ));
    }
    if inicio >= total || pedido == 0 {
        return Ok(Vec::new());
    }
    let ler_ate = fim.min(total) - inicio;
    arq.seek(SeekFrom::Start(inicio)).map_err(|erro| {
        format!("ler_pdf_faixa: recebido inicio={inicio} em {caminho:?} ({erro}); esperado posição legível.")
    })?;
    let mut saida = Vec::with_capacity(ler_ate as usize);
    arq.take(ler_ate).read_to_end(&mut saida).map_err(|erro| {
        format!("ler_pdf_faixa: recebido {caminho:?} ({erro}); esperado arquivo legível.")
    })?;
    Ok(saida)
}

#[cfg(test)]
#[path = "concessoes_testes.rs"]
mod testes;
