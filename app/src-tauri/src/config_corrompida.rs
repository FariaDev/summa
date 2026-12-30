//! `config.json` ilegível (#664/#684 da 1.5.3): antes de qualquer gravação o
//! arquivo vai para `config.json.corrompido-<AAAA-MM-DD>[-N]`, o prefixo
//! legível da cópia semeia a config nova e a tela é avisada uma vez.
//!
//! Espelha `quarantineCorruptConfig`/`newestCorruptConfigBackup`
//! (`desk/config.cjs`), `recoverCorruptConfigText`
//! (`desk/src/config-salvage.mts`), `loadBootConfig` e o registro de
//! `desk/src/boot-host.mts`. Falha de leitura que não seja "não existe"
//! nunca vira quarentena nem sobrescrita.

use serde::Serialize;
use serde_json::{Map, Value};
use std::collections::BTreeSet;
use std::path::Path;
use std::sync::Mutex;

/// Pastas cuja config o renderer deixou de ler por falha transitória: ele
/// está com a semente na mão, então nada se grava até reabrir o app.
static SEM_LEITURA: Mutex<BTreeSet<String>> = Mutex::new(BTreeSet::new());

/// Uma janela abre o estado fora da thread principal enquanto outra o grava
/// nela: sem a vez, quem leu o arquivo ilegível mandava para a cópia o estado
/// bom, recém-gravado por cima, e a pasta ficava sem `estado.json`.
static TRAVA_ESTADO: Mutex<()> = Mutex::new(());

/// A vez do `estado.json`, da leitura até a gravação que parte dela.
pub(crate) fn trava_estado() -> std::sync::MutexGuard<'static, ()> {
    TRAVA_ESTADO.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

const CAMPOS_TEXTO: [&str; 6] =
    ["vaultPath", "runtimePath", "piPath", "claudePath", "xournalPath", "opencodePath"];
const CAMPOS_LISTA: [&str; 2] = ["courses", "hiddenCourses"];

/// O `parseConfigJson` fiel: BOM de editor não é corrupção.
pub(crate) fn sem_bom(texto: &str) -> &str {
    texto.strip_prefix('\u{feff}').unwrap_or(texto)
}

pub(crate) enum LeituraConfig {
    Ausente,
    Objeto(Value),
    Ilegivel,
    Falha(std::io::Error),
}

pub(crate) fn ler(caminho: &Path) -> LeituraConfig {
    match crate::config::ler_bytes_com_retry(caminho) {
        Err(erro) if erro.kind() == std::io::ErrorKind::NotFound => LeituraConfig::Ausente,
        Err(erro) => LeituraConfig::Falha(erro),
        Ok(bytes) => match serde_json::from_str::<Value>(sem_bom(&String::from_utf8_lossy(&bytes))) {
            Ok(valor) if valor.is_object() => LeituraConfig::Objeto(valor),
            _ => LeituraConfig::Ilegivel,
        },
    }
}

pub(crate) fn marcar_sem_leitura(dir: &str) {
    if let Ok(mut pastas) = SEM_LEITURA.lock() {
        pastas.insert(dir.to_string());
    }
}

/// O config cru que a gravação mescla: `None` sem arquivo (ou com o ilegível
/// já guardado na cópia); `Err` quando gravar destruiria dado.
pub(crate) fn cru_para_gravar(dir: &str) -> Result<Option<Value>, String> {
    let caminho = Path::new(dir).join("config.json");
    if SEM_LEITURA.lock().map(|p| p.contains(dir)).unwrap_or(true) {
        return Err(format!(
            "config.json: a leitura falhou nesta execução; esperado reabrir o app antes de gravar em {}",
            caminho.display()
        ));
    }
    match ler(&caminho) {
        LeituraConfig::Ausente => Ok(None),
        LeituraConfig::Objeto(valor) => Ok(Some(valor)),
        LeituraConfig::Ilegivel => quarentenar(&caminho).map(|_| None),
        LeituraConfig::Falha(erro) => Err(falha_de_leitura(&caminho, &erro)),
    }
}

fn falha_de_leitura(caminho: &Path, erro: &std::io::Error) -> String {
    format!(
        "config.json: recebido erro de leitura em {} ({erro}); esperado ler antes de gravar — nada foi sobrescrito",
        caminho.display()
    )
}

fn sem_leitura(chave: &str) -> bool {
    SEM_LEITURA.lock().map(|p| p.contains(chave)).unwrap_or(true)
}

/// Antes de trocar um arquivo JSON inteiro: o que não se lê como JSON vai para a
/// cópia; `Err` quando a troca destruiria dado.
pub(crate) fn preservar_ilegivel(dir: &Path, caminho: &Path) -> Result<(), String> {
    let nome = caminho.file_name().unwrap_or_default().to_string_lossy().into_owned();
    let chave = caminho.to_string_lossy();
    if sem_leitura(&chave) {
        return Err(format!(
            "{nome}: a leitura falhou nesta execução; esperado reabrir o app antes de gravar em {chave}"
        ));
    }
    match crate::config::ler_bytes_com_retry(caminho) {
        Err(erro) if erro.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(erro) => Err(format!("{nome}: recebido erro de leitura ({erro}); esperado ler antes de gravar")),
        Ok(bytes) if serde_json::from_slice::<serde::de::IgnoredAny>(&bytes).is_ok() => Ok(()),
        Ok(_) => {
            if let Some(copia) = quarentenar(caminho)? {
                let dir = dir.to_string_lossy();
                crate::desklog::anexar(&dir, "estudo", &format!("Cópia de {nome} ilegível em {copia}."));
            }
            Ok(())
        }
    }
}

/// Regrava o `estado.json`: `mudar` recebe o atual (vazio sem arquivo ou com o
/// ilegível já guardado) e devolve o texto novo.
pub(crate) fn regravar_estado(dir: &str, mudar: impl FnOnce(&str) -> Result<String, String>) -> Result<(), String> {
    let _vez = trava_estado();
    let texto = mudar(&estado_atual(dir)?)?;
    crate::config::gravar_atomico(&Path::new(dir).join("estado.json"), texto.as_bytes())
        .map_err(|erro| format!("escrita falhou: {erro}"))
}

/// O `estado.json` atual para uma janela que só o lê: vazio sem arquivo ou com
/// o ilegível já guardado na cópia; `Err` quando gravar destruiria dado.
pub(crate) fn estado_para_ler(dir: &str) -> Result<String, String> {
    let _vez = trava_estado();
    estado_atual(dir)
}

fn estado_atual(dir: &str) -> Result<String, String> {
    let caminho = Path::new(dir).join("estado.json");
    let chave = caminho.to_string_lossy().into_owned();
    if sem_leitura(&chave) {
        return Err(format!(
            "estado.json: a leitura falhou nesta execução; esperado reabrir o app antes de gravar em {chave}"
        ));
    }
    let guardar = |texto: String| -> Result<String, String> {
        let texto = sem_substituto_solto(texto);
        /* O renderer lê com `JSON.parse`: o que ele não abre como objeto ele
           regravaria vazio. */
        if serde_json::from_str::<Map<String, Value>>(&texto).is_ok() {
            return Ok(texto);
        }
        if let Some(copia) = quarentenar(&caminho)? {
            crate::desklog::anexar(dir, "estado", &format!("Cópia do estado ilegível em {copia}."));
        }
        Ok(String::new())
    };
    match crate::config::ler_bytes_com_retry(&caminho) {
        Err(erro) if erro.kind() == std::io::ErrorKind::NotFound => Ok(String::new()),
        Err(erro) => Err(format!("estado.json: recebido erro de leitura ({erro}); esperado ler antes de gravar")),
        Ok(bytes) => guardar(String::from_utf8(bytes).unwrap_or_default()),
    }
}

/// O estado que a janela principal abre. Sem conseguir lê-lo ela abre vazia, e
/// gravar esse vazio apagaria o disco: os saves param até reabrir. Num save que
/// não lê o anterior o estado bom está na memória: só aquele é recusado.
pub(crate) fn estado_para_abrir(dir: &str) -> Result<String, String> {
    estado_para_ler(dir).inspect_err(|_| {
        marcar_sem_leitura(&Path::new(dir).join("estado.json").to_string_lossy());
    })
}

/// Um texto cortado no meio de um emoji sai do `JSON.stringify` como `\ud83d`
/// sem par: o `JSON.parse` aceita, o serde recusa o arquivo inteiro. Vira o
/// caractere de substituição.
pub(crate) fn sem_substituto_solto(texto: String) -> String {
    let unidade = |i: usize| -> Option<u16> {
        if texto.get(i..i + 2)? != "\\u" {
            return None;
        }
        u16::from_str_radix(texto.get(i + 2..i + 6)?, 16).ok()
    };
    let mut saida = String::new();
    let (mut copiado, mut i) = (0, 0);
    while let Some(passo) = texto[i..].find('\\') {
        i += passo;
        i += match unidade(i) {
            Some(0xD800..=0xDBFF) if matches!(unidade(i + 6), Some(0xDC00..=0xDFFF)) => 12,
            Some(0xD800..=0xDFFF) => {
                saida.push_str(&texto[copiado..i]);
                saida.push_str("\\ufffd");
                copiado = i + 6;
                6
            }
            /* A barra e o caractere escapado, que pode ser outra barra. */
            _ => 1 + texto[i + 1..].chars().next().map_or(0, char::len_utf8),
        };
    }
    if copiado == 0 {
        return texto;
    }
    saida.push_str(&texto[copiado..]);
    saida
}

fn hoje_utc() -> String {
    let millis = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    crate::copia::texto_iso(millis).chars().take(10).collect()
}

/// Renomeia o ilegível sem nunca cair em cima de uma cópia anterior; devolve o
/// nome da cópia (`None` quando outro já o tinha movido).
pub(crate) fn quarentenar(caminho: &Path) -> Result<Option<String>, String> {
    let nome = caminho.file_name().unwrap_or_default().to_string_lossy().into_owned();
    let base = format!("{}.corrompido-{}", caminho.display(), hoje_utc());
    let mut alvo = base.clone();
    let mut n = 2;
    while Path::new(&alvo).exists() {
        alvo = format!("{base}-{n}");
        n += 1;
    }
    match crate::config::renomear_com_retry(caminho, Path::new(&alvo)) {
        Ok(()) => Ok(Path::new(&alvo).file_name().map(|n| n.to_string_lossy().into_owned())),
        /* Outra abertura já moveu o ilegível. */
        Err(erro) if erro.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(erro) => Err(format!(
            "{nome} ilegível: recebido erro ao guardar a cópia ({erro}); esperado renomear para {alvo} antes de gravar — nada foi sobrescrito"
        )),
    }
}

/// A cópia de data maior e, no mesmo dia, de sufixo numérico maior.
fn copia_mais_nova(dir: &Path) -> Option<String> {
    let prefixo = "config.json.corrompido-";
    let ordem = |nome: &str| -> (String, u64) {
        let resto = &nome[prefixo.len()..];
        let (Some(data), Some(cauda)) = (resto.get(..10), resto.get(10..)) else {
            return (String::new(), 0);
        };
        let data_ok = data.bytes().enumerate().all(|(i, b)| match i {
            4 | 7 => b == b'-',
            _ => b.is_ascii_digit(),
        });
        let numero = match cauda.strip_prefix('-') {
            None if cauda.is_empty() => Some(1),
            Some(d) if d.bytes().all(|b| b.is_ascii_digit()) => d.parse().ok(),
            _ => None,
        };
        match numero {
            Some(n) if data_ok => (data.to_string(), n),
            _ => (String::new(), 0),
        }
    };
    std::fs::read_dir(dir)
        .ok()?
        .flatten()
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .filter(|nome| nome.starts_with(prefixo))
        .max_by_key(|nome| ordem(nome))
}

fn pula_brancos(t: &[u8], mut i: usize) -> usize {
    while i < t.len() && matches!(t[i], b' ' | b'\t' | b'\r' | b'\n') {
        i += 1;
    }
    i
}

/// Índice depois da aspa final da string aberta em `inicio`.
fn fim_de_string(t: &[u8], inicio: usize) -> Option<usize> {
    let mut i = inicio + 1;
    while i < t.len() {
        match t[i] {
            b'\\' => i += 2,
            b'"' => return Some(i + 1),
            _ => i += 1,
        }
    }
    None
}

fn fim_balanceado(t: &[u8], inicio: usize) -> Option<usize> {
    let (mut fundo, mut i) = (0i64, inicio);
    while i < t.len() {
        match t[i] {
            b'"' => {
                i = fim_de_string(t, i)?;
                continue;
            }
            b'{' | b'[' => fundo += 1,
            b'}' | b']' => {
                fundo -= 1;
                if fundo == 0 {
                    return Some(i + 1);
                }
            }
            _ => {}
        }
        i += 1;
    }
    None
}

fn fim_de_valor(t: &[u8], inicio: usize) -> Option<usize> {
    match t[inicio] {
        b'"' => fim_de_string(t, inicio),
        b'{' | b'[' => fim_balanceado(t, inicio),
        _ => {
            let mut i = inicio;
            while i < t.len() && !matches!(t[i], b',' | b'}' | b']' | b' ' | b'\t' | b'\r' | b'\n') {
                i += 1;
            }
            (i > inicio).then_some(i)
        }
    }
}

fn texto_json(fonte: &str, inicio: usize) -> Option<(String, usize)> {
    let fim = fim_de_string(fonte.as_bytes(), inicio)?;
    serde_json::from_str(&fonte[inicio..fim]).ok().map(|v| (v, fim))
}

/// Objetos fechados de uma lista truncada; `None` no fim quando ela não fecha.
fn lista_de_objetos(fonte: &str, inicio: usize) -> (Vec<Value>, Option<usize>) {
    let t = fonte.as_bytes();
    let mut itens = Vec::new();
    let mut i = inicio + 1;
    while i < t.len() {
        i = pula_brancos(t, i);
        match t.get(i) {
            Some(b']') => return (itens, Some(i + 1)),
            Some(b',') => i += 1,
            Some(b'{') => {
                let Some(fim) = fim_balanceado(t, i) else { break };
                if let Ok(valor) = serde_json::from_str::<Value>(&fonte[i..fim]) {
                    itens.push(valor);
                }
                i = fim;
            }
            _ => break,
        }
    }
    (itens, None)
}

fn sanear(mut cru: Map<String, Value>) -> Option<Map<String, Value>> {
    for campo in CAMPOS_TEXTO {
        if cru.get(campo).is_some_and(|v| !v.is_string()) {
            cru.remove(campo);
        }
    }
    for campo in CAMPOS_LISTA {
        match cru.remove(campo) {
            Some(Value::Array(mut lista)) => {
                lista.retain(|item| {
                    item.get("path").is_some_and(Value::is_string)
                        && ["id", "name"].iter().all(|k| item.get(*k).map_or(true, Value::is_string))
                });
                cru.insert(campo.to_string(), Value::Array(lista));
            }
            _ => {}
        }
    }
    (!cru.is_empty()).then_some(cru)
}

/// O `recoverCorruptConfigText` fiel: só o que o arquivo diz por inteiro.
pub(crate) fn recuperar_texto(texto: &str) -> Option<Map<String, Value>> {
    let fonte = sem_bom(texto);
    if let Ok(valor) = serde_json::from_str::<Value>(fonte) {
        return match valor {
            Value::Object(objeto) => sanear(objeto),
            _ => None,
        };
    }
    let t = fonte.as_bytes();
    let mut i = pula_brancos(t, 0);
    if t.get(i) != Some(&b'{') {
        return None;
    }
    i += 1;
    let mut achado = Map::new();
    while i < t.len() {
        i = pula_brancos(t, i);
        match t.get(i) {
            Some(b',') => {
                i += 1;
                continue;
            }
            Some(b'"') => {}
            _ => break,
        }
        let Some((chave, fim)) = texto_json(fonte, i) else { break };
        i = pula_brancos(t, fim);
        if t.get(i) != Some(&b':') {
            break;
        }
        i = pula_brancos(t, i + 1);
        if i >= t.len() {
            break;
        }
        if CAMPOS_TEXTO.contains(&chave.as_str()) && t[i] == b'"' {
            let Some((valor, fim)) = texto_json(fonte, i) else { break };
            achado.insert(chave, Value::String(valor));
            i = fim;
            continue;
        }
        if CAMPOS_LISTA.contains(&chave.as_str()) && t[i] == b'[' {
            let (itens, fim) = lista_de_objetos(fonte, i);
            if !itens.is_empty() {
                achado.insert(chave, Value::Array(itens));
            }
            let Some(fim) = fim else { break };
            i = fim;
            continue;
        }
        let Some(fim) = fim_de_valor(t, i) else { break };
        i = fim;
    }
    sanear(achado)
}

/// O aviso do `init` (`corruptConfigBackup`/`corruptConfigRecovered`).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct AvisoConfig {
    pub file: String,
    pub recovered: bool,
}

/// A linha do `desk.log` (o `logText` fiel escreve sempre em pt-BR).
fn linha_de_log(aviso: &AvisoConfig) -> String {
    if aviso.recovered {
        format!("Cópia em {}. Parte legível restaurada.", aviso.file)
    } else {
        format!("Cópia do config em {}. Pastas e sessões intactas.", aviso.file)
    }
}

/// Semeia `config.json` com o que a cópia ainda diz; `true` quando gravou.
fn restaurar_da_copia(dir: &str, copia: &str) -> bool {
    let Ok(bytes) = crate::config::ler_bytes_com_retry(&Path::new(dir).join(copia)) else {
        return false;
    };
    let Some(mut salvo) = recuperar_texto(&String::from_utf8_lossy(&bytes)) else {
        return false;
    };
    for campo in CAMPOS_TEXTO {
        if salvo.get(campo).and_then(Value::as_str).is_some_and(|v| v.trim().is_empty()) {
            salvo.remove(campo);
        }
    }
    let valor = Value::Object(salvo);
    let tem_texto = CAMPOS_TEXTO.iter().any(|c| valor.get(*c).is_some());
    if !tem_texto && !crate::config::config_tem_materias(&valor) {
        return false;
    }
    let texto = serde_json::to_string_pretty(&valor).unwrap_or_default();
    crate::config::gravar_atomico(&Path::new(dir).join("config.json"), texto.as_bytes()).is_ok()
}

/// O trecho de config do boot fiel: quarentena, recuperação, aviso e log. O
/// aviso deriva do disco (sem config e com cópia), então volta a cada boot até
/// uma config ser salva. `Err` quando ela existe e não pôde ser lida nem
/// guardada na cópia: o app não abre, como na 1.5.3 (`quarantineCorruptConfig`
/// lança e o boot para), em vez de abrir como se estivesse vazia.
pub(crate) fn preparar_no_boot(dir: &str) -> Result<Option<AvisoConfig>, String> {
    let caminho = Path::new(dir).join("config.json");
    match ler(&caminho) {
        LeituraConfig::Objeto(_) => return Ok(None),
        LeituraConfig::Falha(erro) => return Err(falha_de_leitura(&caminho, &erro)),
        LeituraConfig::Ilegivel => drop(quarentenar(&caminho)?),
        LeituraConfig::Ausente => {}
    }
    let Some(file) = copia_mais_nova(Path::new(dir)) else {
        return Ok(None);
    };
    let recovered = restaurar_da_copia(dir, &file);
    let aviso = AvisoConfig { file, recovered };
    crate::desklog::anexar(dir, "config", &linha_de_log(&aviso));
    Ok(Some(aviso))
}

/// Aviso guardado do boot, entregue uma vez (o `takeCorruptNotice` fiel).
#[derive(Default)]
pub struct EstadoAvisoConfig(pub Mutex<Option<AvisoConfig>>);

#[tauri::command]
pub fn casca_config_aviso(estado: tauri::State<'_, EstadoAvisoConfig>) -> Option<AvisoConfig> {
    estado.0.lock().ok()?.take()
}

#[cfg(test)]
#[path = "config_corrompida_testes.rs"]
mod testes;
