//! Migração para a pasta própria do porte (`Summa Nativo`, ao lado da
//! `Mesa de Estudos` da 1.5.3): na primeira abertura, cópia completa da
//! pasta efetiva da 1.5.3 — `config.json` da raiz de `Mesa de Estudos`
//! mais o runtime (`config.runtimePath` ou, vazio, `<Mesa>/runtime`; sem
//! `config.json`, o que a 1.5.4 anotou em `runtime-em-uso.json`).
//!
//! A origem é só lida: nada é criado, alterado ou apagado nela. A cópia
//! nasce numa pasta temporária irmã, é conferida (contagem, tamanho e
//! SHA-256 de cada arquivo, alvo de cada link) e só então renomeada
//! para o destino; queda no meio descarta a temporária na próxima
//! abertura. Duas aberturas simultâneas se serializam pela trava do
//! sistema operacional no arquivo `*.migracao.lock` (solta sozinha
//! quando o processo morre — arquivo esquecido não prende o app).
//! Destino já com dados nunca é copiado nem sobrescrito. Falha devolve
//! erro claro **sem criar o destino**, para a próxima abertura tentar
//! de novo em vez de abrir vazio. Se a origem mudar durante a cópia
//! (1.5.3 aberta), a cópia recomeça uma vez e então desiste pedindo
//! para fechar a Summa. Coleta em `migracao_coleta.rs`, reescrita de
//! caminhos em `migracao_reescrita.rs`.

use serde_json::Value;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use crate::migracao_coleta::{coletar, origem_alterada, EntradaCopia};
use crate::migracao_reescrita::{eh_json_do_app, reescrever_caminho, RaizesReescrita};

/// Lojas de estudo que na 1.5.3 moram no runtime e no porte em `estudo/`.
pub const ARQUIVOS_ESTUDO_LOJAS: &[&str] = &[
    "pdf-notes.json",
    "review.json",
    "review-schedule.json",
    "study-stats.json",
    "chat-library.json",
];

#[derive(Debug, Default, PartialEq, Eq)]
pub struct ResultadoMigracaoPastaPropria {
    pub copiados: Vec<String>,
    pub ignorados: Vec<String>,
    pub json_sem_interpretacao: Vec<String>,
}

/// Quanto da cópia já foi, em bytes, para a janela da primeira abertura. Cada
/// arquivo conta três vezes: copiar, conferir a cópia e conferir o conjunto.
#[derive(Default)]
pub struct Progresso {
    feito: AtomicU64,
    total: AtomicU64,
}

impl Progresso {
    fn comecar(&self, bytes: u64) {
        self.feito.store(0, Ordering::Relaxed);
        self.total.store(bytes.saturating_mul(3), Ordering::Relaxed);
    }

    fn somar(&self, bytes: u64) {
        self.feito.fetch_add(bytes, Ordering::Relaxed);
    }

    /// De 0 a 1; 0 enquanto o tamanho não é conhecido.
    pub fn parte(&self) -> f64 {
        match self.total.load(Ordering::Relaxed) {
            0 => 0.0,
            total => (self.feito.load(Ordering::Relaxed) as f64 / total as f64).min(1.0),
        }
    }
}

/// Seguro da trava: mantém o arquivo aberto e travado pelo SO; ao
/// cair, o arquivo fica como está — a próxima abertura trava de novo
/// sem esperar (trava é do processo, não da existência do arquivo).
struct TravaMigracao(#[allow(dead_code)] std::fs::File);

fn sha256_hex(bytes: &[u8]) -> String {
    use sha2::Digest;
    sha2::Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}

/// Config com BOM é válida na 1.5.3 (`parseConfigJson`).
fn sem_bom_bytes(bytes: &[u8]) -> &[u8] {
    bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(bytes)
}

fn destino_com_dados(destino: &Path) -> bool {
    std::fs::read_dir(destino).map(|mut d| d.next().is_some()).unwrap_or(false)
}

fn caminho_temporario(destino: &Path) -> PathBuf {
    let nome = destino.file_name().unwrap_or_default().to_string_lossy();
    destino.with_file_name(format!(".{nome}.migracao-tmp"))
}

fn caminho_trava(destino: &Path) -> PathBuf {
    let nome = destino.file_name().unwrap_or_default().to_string_lossy();
    destino.with_file_name(format!("{nome}.migracao.lock"))
}

/// Adquire a trava do SO; `Ok(None)` = outra abertura já pôs dados.
fn adquirir_trava(destino: &Path) -> Result<Option<TravaMigracao>, String> {
    let trava = caminho_trava(destino);
    if let Some(pai) = trava.parent() {
        std::fs::create_dir_all(pai).map_err(|e| format!(
            "criar a pasta-base {} para a trava da migração; esperado diretório gravável: {e}", pai.display()))?;
    }
    let arquivo = std::fs::OpenOptions::new().write(true).create(true).open(&trava)
        .map_err(|e| format!("abrir a trava da migração em {}; esperado arquivo gravável: {e}", trava.display()))?;
    for _ in 0..300 {
        match arquivo.try_lock() {
            Ok(()) => return Ok(Some(TravaMigracao(arquivo))),
            Err(std::fs::TryLockError::WouldBlock) => {
                if destino_com_dados(destino) { return Ok(None); }
                std::thread::sleep(std::time::Duration::from_millis(100));
            }
            Err(std::fs::TryLockError::Error(e)) => return Err(format!(
                "travar a migração em {}; esperado arquivo de trava utilizável: {e}", trava.display())),
        }
    }
    Err(format!(
        "outra abertura da Summa 2 está migrando os dados agora; \
         feche a outra janela e abra de novo"))
}

enum OrigemRuntime {
    Runtime(PathBuf),
    Fresca,
}

/// O runtime efetivo da 1.5.3. `config.json` presente e ilegível é
/// erro (nunca adivinhar outro runtime); sem config e sem runtime é
/// app novo (`Fresca`), não erro.
fn resolver_runtime(mesa: &Path) -> Result<OrigemRuntime, String> {
    let caminho_config = mesa.join("config.json");
    if caminho_config.exists() {
        let bytes = std::fs::read(&caminho_config).map_err(|e| format!(
            "ler {} da versão anterior da Summa; esperado config.json legível: {e}", caminho_config.display()))?;
        let valor: Value = serde_json::from_slice(sem_bom_bytes(&bytes)).map_err(|e| format!(
            "interpretar {} da versão anterior da Summa ({e}); esperado JSON válido. Nada foi copiado; \
             corrija o arquivo e abra de novo", caminho_config.display()))?;
        let obj = valor.as_object().ok_or_else(|| format!(
            "interpretar {}; esperado um objeto JSON no topo", caminho_config.display()))?;
        if let Some(s) = obj.get("runtimePath").and_then(Value::as_str).filter(|s| !s.is_empty()) {
            return Ok(OrigemRuntime::Runtime(PathBuf::from(s)));
        }
        return Ok(OrigemRuntime::Runtime(mesa.join("runtime")));
    }
    if let Some(anotado) = runtime_anotado(mesa) {
        return Ok(OrigemRuntime::Runtime(anotado));
    }
    let padrao = mesa.join("runtime");
    if padrao.is_dir() {
        Ok(OrigemRuntime::Runtime(padrao))
    } else {
        Ok(OrigemRuntime::Fresca)
    }
}

/// Zip ou clone que nunca salvou a config guarda os estudos dentro da própria
/// pasta de código (`desk/.runtime`). A 1.5.4 anota essa pasta a cada abertura,
/// fora do `config.json`: lá, prenderia a antiga a ela. Anotação ilegível ou de
/// uma pasta que sumiu não conta.
fn runtime_anotado(mesa: &Path) -> Option<PathBuf> {
    let bytes = std::fs::read(mesa.join("runtime-em-uso.json")).ok()?;
    let valor: Value = serde_json::from_slice(sem_bom_bytes(&bytes)).ok()?;
    let runtime = PathBuf::from(valor.get("runtimePath")?.as_str()?);
    (runtime.is_absolute() && runtime.is_dir()).then_some(runtime)
}

/// O runtime da 1.5.3 para reescrever caminhos depois da cópia; sem config
/// legível, o padrão.
pub(crate) fn runtime_da_mesa(mesa: &Path) -> PathBuf {
    match resolver_runtime(mesa) {
        Ok(OrigemRuntime::Runtime(runtime)) => runtime,
        _ => mesa.join("runtime"),
    }
}

fn erro_runtime_ausente(runtime: &Path) -> String {
    format!(
        "a pasta de runtime da versão anterior da Summa não existe em {}; esperado o runtimePath \
         do config.json apontando para uma pasta existente, ou Mesa de Estudos/runtime. \
         Nada foi copiado; corrija o caminho e abra de novo", runtime.display())
}

/// Preserva a data de modificação da origem na cópia.
fn preservar_data(alvo: &Path, entrada: &EntradaCopia) {
    if let Some(mtime) = entrada.meta.modificado {
        if let Ok(arq) = std::fs::OpenOptions::new().read(true).write(true).open(alvo) {
            let _ = arq.set_times(std::fs::FileTimes::new().set_modified(mtime));
        }
    }
}

/// Copia um arquivo preservando permissão e data. JSON do app é lido
/// e reescrito só quando um caminho realmente muda; sem mudança (e
/// todo arquivo que não é JSON do app) copia os bytes originais em
/// fluxo (`fs::copy`), sem carregar o arquivo inteiro na memória.
/// Devolve (tamanho, sha256) do que ficou na cópia.
fn copiar_arquivo(
    entrada: &EntradaCopia, alvo: &Path, raizes: &RaizesReescrita, destino: &Path,
    resultado: &mut ResultadoMigracaoPastaPropria, progresso: &Progresso,
) -> Result<(u64, String), String> {
    let rotulo = entrada.destino_rel.to_string_lossy().replace('\\', "/");
    if eh_json_do_app(&entrada.destino_rel) {
        let bytes = std::fs::read(&entrada.origem).map_err(|e| format!(
            "ler {} da pasta da versão anterior da Summa; esperado arquivo legível: {e}", entrada.origem.display()))?;
        return match serde_json::from_slice::<Value>(sem_bom_bytes(&bytes)) {
            Ok(mut valor) => {
                let mut neutralizou_runtime = false;
                if rotulo == "config.json" {
                    if let Some(obj) = valor.as_object_mut() {
                        neutralizou_runtime = match obj.get("runtimePath") {
                            Some(Value::String(s)) => Path::new(s) != destino,
                            _ => true,
                        };
                        /* A pasta do app novo, a mesma que o primeiro Salvar grava: vazio
                           poria os workspaces em outro lugar até lá. */
                        obj.insert("runtimePath".to_string(), Value::String(destino.to_string_lossy().into_owned()));
                    }
                }
                let trocas = crate::migracao_reescrita::reescrever_valor(&mut valor, raizes, destino);
                /* `neutralizou_runtime` força regravar o config mesmo sem
                   outra troca: copiar os bytes originais deixaria o
                   `runtimePath` antigo apontando para a pasta da 1.5.3. */
                if trocas == 0 && !neutralizou_runtime {
                    copiar_fluxo(entrada, alvo, progresso)
                } else {
                    let novos = serde_json::to_vec(&valor).map_err(|e| format!(
                        "regravar {} na cópia: {e}", entrada.origem.display()))?;
                    let gravado = gravar_reescrito(entrada, alvo, &novos);
                    progresso.somar(entrada.meta.tamanho * 2);
                    gravado
                }
            }
            Err(_) => {
                resultado.json_sem_interpretacao.push(rotulo);
                copiar_fluxo(entrada, alvo, progresso)
            }
        };
    }
    copiar_fluxo(entrada, alvo, progresso)
}

fn copiar_fluxo(entrada: &EntradaCopia, alvo: &Path, progresso: &Progresso) -> Result<(u64, String), String> {
    let total = std::fs::copy(&entrada.origem, alvo).map_err(|e| format!(
        "copiar {} para a cópia temporária em {}; esperado leitura da origem e escrita na cópia: {e}",
        entrada.origem.display(), alvo.display()))?;
    progresso.somar(total);
    preservar_data(alvo, entrada);
    let (hash, _) = crate::zipmin::hash_arquivo_com(alvo, |lido| progresso.somar(lido))?;
    Ok((total, hash))
}

fn gravar_reescrito(entrada: &EntradaCopia, alvo: &Path, bytes: &[u8]) -> Result<(u64, String), String> {
    std::fs::write(alvo, bytes).map_err(|e| format!(
        "gravar {} na cópia temporária; esperado espaço e permissão de escrita: {e}", alvo.display()))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(alvo, std::fs::Permissions::from_mode(entrada.meta.modo));
    }
    #[cfg(not(unix))]
    {
        if let Ok(p) = std::fs::metadata(&entrada.origem).map(|m| m.permissions()) {
            let _ = std::fs::set_permissions(alvo, p);
        }
    }
    preservar_data(alvo, entrada);
    Ok((bytes.len() as u64, sha256_hex(bytes)))
}

/// Alvo do link na cópia: o mesmo se externo ou relativo; reescrito
/// quando absoluto para dentro da origem.
fn alvo_do_link_na_copia(
    entrada: &EntradaCopia, raizes: &RaizesReescrita, destino: &Path,
) -> PathBuf {
    let alvo = entrada.alvo_link.as_ref().unwrap();
    let texto = alvo.to_string_lossy();
    if let Some(novo) = reescrever_caminho(&texto, raizes, destino) {
        return PathBuf::from(novo);
    }
    /* Link relativo: resolve contra a pasta do link na origem; se o alvo
       cair dentro da origem, aponta para o caminho reescrito no destino.
       Fora da origem (ou se a resolução não casar), mantém o alvo relativo. */
    if !crate::migracao_reescrita::eh_caminho_absoluto(&texto) {
        if let Some(pai) = entrada.origem.parent() {
            let resolvido = pai.join(alvo);
            if let Some(novo) = reescrever_caminho(&resolvido.to_string_lossy(), raizes, destino) {
                return PathBuf::from(novo);
            }
        }
    }
    alvo.clone()
}

#[cfg(unix)]
fn criar_link(alvo: &Path, destino_link: &Path) -> std::io::Result<()> {
    std::os::unix::fs::symlink(alvo, destino_link)
}

#[cfg(windows)]
fn criar_link(alvo: &Path, destino_link: &Path) -> std::io::Result<()> {
    if alvo.is_dir() {
        std::os::windows::fs::symlink_dir(alvo, destino_link)
    } else {
        std::os::windows::fs::symlink_file(alvo, destino_link)
    }
}

#[cfg(not(any(unix, windows)))]
fn criar_link(alvo: &Path, destino_link: &Path) -> std::io::Result<()> {
    let _ = (alvo, destino_link);
    Err(std::io::Error::new(std::io::ErrorKind::Unsupported, "links não suportados nesta plataforma"))
}

fn conferir_temporaria(
    temporaria: &Path, esperado_arquivos: &[(String, u64, String)],
    esperado_links: &[(String, String)], progresso: &Progresso,
) -> Result<(), String> {
    let mut achados: Vec<(String, u64, String)> = Vec::new();
    let mut links: Vec<(String, String)> = Vec::new();
    fn andar(dir: &Path, base: &Path, achados: &mut Vec<(String, u64, String)>, links: &mut Vec<(String, String)>, progresso: &Progresso) -> Result<(), String> {
        let leitura = std::fs::read_dir(dir).map_err(|e| format!(
            "conferir a cópia temporária em {}; esperado diretório legível: {e}", dir.display()))?;
        for item in leitura {
            let entrada = item.map_err(|e| format!("conferir {}: {e}", dir.display()))?;
            let caminho = entrada.path();
            let meta = std::fs::symlink_metadata(&caminho).map_err(|e| format!(
                "conferir {} da cópia: {e}", caminho.display()))?;
            let rel = caminho.strip_prefix(base).unwrap().to_string_lossy().replace('\\', "/");
            if meta.file_type().is_symlink() {
                let alvo = std::fs::read_link(&caminho).map_err(|e| format!(
                    "ler o link {} da cópia: {e}", caminho.display()))?;
                links.push((rel, alvo.to_string_lossy().into_owned()));
            } else if meta.file_type().is_dir() {
                andar(&caminho, base, achados, links, progresso)?;
            } else {
                let (hash, total) = crate::zipmin::hash_arquivo_com(&caminho, |lido| progresso.somar(lido))
                    .map_err(|e| format!("conferir {} da cópia: {e}", caminho.display()))?;
                achados.push((rel, total, hash));
            }
        }
        Ok(())
    }
    andar(temporaria, temporaria, &mut achados, &mut links, progresso)?;
    achados.sort();
    links.sort();
    let mut queridos = esperado_arquivos.to_vec();
    queridos.sort();
    let mut queridos_links = esperado_links.to_vec();
    queridos_links.sort();
    if achados != queridos || links != queridos_links {
        return Err(format!(
            "a cópia temporária em {} não bate com a origem (esperados {} arquivos e {} links, \
             achados {} e {}); esperado recomeçar a migração na próxima abertura",
            temporaria.display(), esperado_arquivos.len(), esperado_links.len(),
            achados.len(), links.len()));
    }
    Ok(())
}

enum FalhaTentativa {
    /// A origem mudou durante a cópia (1.5.3 aberta): repetir uma vez.
    OrigemMudou(String),
    Fatal(String),
}

fn tentar_copiar(
    destino: &Path, mesa: &Path, runtime: &Path, temporaria: &Path,
    resultado: &mut ResultadoMigracaoPastaPropria, progresso: &Progresso,
) -> Result<(), FalhaTentativa> {
    if let Some(pai) = temporaria.parent() {
        std::fs::create_dir_all(pai).map_err(|e| FalhaTentativa::Fatal(format!(
            "criar {} para a cópia temporária; esperado diretório gravável: {e}", pai.display())))?;
    }
    let coleta = coletar(mesa, runtime).map_err(FalhaTentativa::Fatal)?;
    resultado.ignorados = coleta.ignorados;
    progresso.comecar(coleta.entradas.iter().filter(|e| e.alvo_link.is_none()).map(|e| e.meta.tamanho).sum());
    std::fs::create_dir_all(temporaria).map_err(|e| FalhaTentativa::Fatal(format!(
        "criar a pasta temporária {} da migração; esperado diretório gravável: {e}", temporaria.display())))?;
    for pasta in &coleta.pastas {
        std::fs::create_dir_all(temporaria.join(pasta)).map_err(|e| FalhaTentativa::Fatal(format!(
            "criar {} na cópia temporária: {e}", temporaria.join(pasta).display())))?;
    }
    let raizes = RaizesReescrita::preparar(mesa, runtime);
    let mut esperados: Vec<(String, u64, String)> = Vec::new();
    let mut esperados_links: Vec<(String, String)> = Vec::new();
    for entrada in &coleta.entradas {
        let alvo = temporaria.join(&entrada.destino_rel);
        if let Some(pai) = alvo.parent() {
            std::fs::create_dir_all(pai).map_err(|e| FalhaTentativa::Fatal(format!(
                "criar {} na cópia temporária: {e}", pai.display())))?;
        }
        let rotulo = entrada.destino_rel.to_string_lossy().replace('\\', "/");
        if entrada.alvo_link.is_some() {
            let novo_alvo = alvo_do_link_na_copia(entrada, &raizes, destino);
            criar_link(&novo_alvo, &alvo).map_err(|e| FalhaTentativa::Fatal(format!(
                "recriar o link {} na cópia temporária (alvo {}); esperado poder criar links: {e}",
                alvo.display(), novo_alvo.display())))?;
            esperados_links.push((rotulo.clone(), novo_alvo.to_string_lossy().into_owned()));
        } else {
            let (total, hash) = copiar_arquivo(entrada, &alvo, &raizes, destino, resultado, progresso)
                .map_err(FalhaTentativa::Fatal)?;
            esperados.push((rotulo.clone(), total, hash));
        }
        resultado.copiados.push(rotulo);
    }
    conferir_temporaria(temporaria, &esperados, &esperados_links, progresso).map_err(FalhaTentativa::Fatal)?;
    if let Some(mudou) = origem_alterada(&coleta.entradas) {
        return Err(FalhaTentativa::OrigemMudou(mudou));
    }
    Ok(())
}

/// Registra itens ignorados e JSON sem interpretação no `desk.log` da cópia.
/// Diagnóstico do porte (a 1.5.3 não grava estas linhas): só com
/// `SUMMA_NATIVO_DEBUG=1`, o mesmo gate de `desklog`.
fn registrar_no_log(destino: &Path, resultado: &ResultadoMigracaoPastaPropria) {
    if !crate::desklog::debug_ligado() {
        return;
    }
    let mut linhas = String::new();
    for item in &resultado.ignorados {
        linhas.push_str(&format!("[migracao] não copiado da versão anterior da Summa: {item}\n"));
    }
    for item in &resultado.json_sem_interpretacao {
        linhas.push_str(&format!("[migracao] JSON copiado sem reescrita (ilegível): {item}\n"));
    }
    if linhas.is_empty() { return; }
    if let Ok(mut arq) = std::fs::OpenOptions::new().create(true).append(true)
        .open(destino.join("desk.log")) {
        let _ = arq.write_all(linhas.as_bytes());
    }
}

/// Há o que copiar nesta abertura? Só olha. O que `migrar_para_pasta_propria`
/// recusa com erro responde que não, para o erro sair por ela.
pub fn ha_o_que_copiar(destino: &Path, mesa: &Path) -> bool {
    !destino.is_file()
        && !destino_com_dados(destino)
        && matches!(resolver_runtime(mesa), Ok(OrigemRuntime::Runtime(runtime)) if runtime.is_dir())
}

/// Copia a pasta efetiva da 1.5.3 (`mesa`) para a pasta própria do porte
/// (`destino`). Ver a doc do módulo para as garantias.
pub fn migrar_para_pasta_propria(
    destino: &Path, mesa: &Path, progresso: &Progresso,
) -> Result<ResultadoMigracaoPastaPropria, String> {
    let resultado = ResultadoMigracaoPastaPropria::default();
    if destino.is_file() {
        return Err(format!(
            "a pasta própria da Summa 2 em {} é um arquivo; esperado uma pasta \
             (apague o arquivo manualmente e abra de novo)", destino.display()));
    }
    if destino_com_dados(destino) { return Ok(resultado); }
    if !mesa.exists() { return Ok(resultado); }

    let runtime = match resolver_runtime(mesa)? {
        OrigemRuntime::Fresca => return Ok(resultado),
        OrigemRuntime::Runtime(r) => r,
    };
    if !runtime.is_dir() { return Err(erro_runtime_ausente(&runtime)); }

    let _trava = match adquirir_trava(destino)? {
        Some(t) => t,
        None => return Ok(resultado),
    };
    if destino_com_dados(destino) { return Ok(resultado); }

    let temporaria = caminho_temporario(destino);
    let _ = std::fs::remove_dir_all(&temporaria);
    let _ = std::fs::remove_file(&temporaria);

    for tentativa in 0..2 {
        let mut parcial = ResultadoMigracaoPastaPropria::default();
        match tentar_copiar(destino, mesa, &runtime, &temporaria, &mut parcial, progresso) {
            Ok(()) => {
                parcial.copiados.sort();
                if destino.exists() { let _ = std::fs::remove_dir(destino); }
                crate::config::renomear_com_retry(&temporaria, destino).map_err(|e| format!(
                    "mover a cópia de {} para {}; esperado renomear na mesma pasta: {e}",
                    temporaria.display(), destino.display()))?;
                registrar_no_log(destino, &parcial);
                return Ok(parcial);
            }
            Err(FalhaTentativa::OrigemMudou(mudou)) => {
                let _ = std::fs::remove_dir_all(&temporaria);
                if tentativa == 1 {
                    return Err(format!(
                        "os dados da versão anterior da Summa mudaram durante a cópia ({mudou}); \
                         feche a versão anterior da Summa e abra a Summa 2 de novo. Nada foi copiado"));
                }
            }
            Err(FalhaTentativa::Fatal(erro)) => {
                let _ = std::fs::remove_dir_all(&temporaria);
                return Err(erro);
            }
        }
    }
    Ok(resultado)
}

#[cfg(test)]
#[path = "migracao_testes.rs"]
mod testes_migracao_pasta;
