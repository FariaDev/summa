//! Fatos do painel "Componentes" do Sobre no porte Tauri (DECISÃO D29):
//! espelho dos programas e GETs que o host fiel roda em `desk/components.cjs`
//! (`xournalVersion`, `systemNodeVersion`) e em `desk/src/agents/opencode-version.cjs`
//! (`readOpenCodeVersionSync`), mais o `xournalLatest` de `desk/updater-check.cjs`
//! (página `releases/latest` com redirect manual; API como reserva). O
//! renderer consome só `{rows}`; versão mal lida devolve vazio (desconhecida,
//! nunca inventada) — o estado e os textos são decisão do núcleo fiel e do
//! shim `atualizador-componentes-shim.mjs`.

/// A página pública da última release do Xournal++ (informativa; o app não
/// atualiza o Xournal++). Constante de `desk/updater-core.cjs`.
const XOURNAL_SITE_URL: &str = "https://github.com/xournalpp/xournalpp/releases/latest";
/// A reserva pela API (mesmo espírito do `XOURNAL_RELEASES_URL` fiel).
const XOURNAL_API_URL: &str = "https://api.github.com/repos/xournalpp/xournalpp/releases/latest";

/** Os fatos do OpenCode para a linha do painel: achado no caminho e a versão lida dele. */
#[derive(Debug, Clone, serde::Serialize)]
pub struct FatosOpencodeSobre {
    pub encontrado: bool,
    pub versao: String,
}

/// Lê um inteiro big-endian de `tamanho` bytes em `inicio`; fora dos bytes, `None`.
#[cfg(any(target_os = "macos", test))]
fn ler_inteiro_grande_endian(bytes: &[u8], inicio: usize, tamanho: usize) -> Option<usize> {
    let fatia = bytes.get(inicio..inicio.checked_add(tamanho)?)?;
    if fatia.is_empty() || fatia.len() > 8 {
        return None;
    }
    fatia.iter().try_fold(0usize, |acc, byte| {
        acc.checked_mul(256)?.checked_add(usize::from(*byte))
    })
}

/// O cabeçalho de um objeto `bplist00` em `pos`: (tipo, comprimento, início
/// dos dados). Comprimento estendido (`0xF`) vem do objeto int seguinte.
#[cfg(any(target_os = "macos", test))]
fn cabecalho_objeto_plist(bytes: &[u8], pos: usize) -> Option<(u8, usize, usize)> {
    let marcador = *bytes.get(pos)?;
    let tipo = marcador >> 4;
    let info = marcador & 0x0F;
    if info != 0x0F {
        return Some((tipo, usize::from(info), pos.checked_add(1)?));
    }
    let marcador_int = *bytes.get(pos.checked_add(1)?)?;
    if marcador_int >> 4 != 0x1 {
        return None;
    }
    let expoente = marcador_int & 0x0F;
    if expoente > 3 {
        return None;
    }
    let tamanho_int = 1usize << expoente;
    let comprimento = ler_inteiro_grande_endian(bytes, pos.checked_add(2)?, tamanho_int)?;
    let inicio = pos.checked_add(2)?.checked_add(tamanho_int)?;
    Some((tipo, comprimento, inicio))
}

/// A string (ASCII ou UTF-16BE) do objeto `indice` do `bplist00`; outro tipo
/// (ou bytes truncados) devolve `None`.
#[cfg(any(target_os = "macos", test))]
fn string_do_objeto_plist(bytes: &[u8], offsets: &[usize], indice: usize) -> Option<String> {
    let pos = *offsets.get(indice)?;
    let (tipo, comprimento, inicio) = cabecalho_objeto_plist(bytes, pos)?;
    let tamanho = if tipo == 0x6 {
        comprimento.checked_mul(2)?
    } else {
        comprimento
    };
    let fatia = bytes.get(inicio..inicio.checked_add(tamanho)?)?;
    match tipo {
        0x5 => String::from_utf8(fatia.to_vec()).ok(),
        0x6 => {
            let unidades: Vec<u16> = fatia
                .chunks_exact(2)
                .map(|par| u16::from_be_bytes([par[0], par[1]]))
                .collect();
            String::from_utf16(&unidades).ok()
        }
        _ => None,
    }
}

/// O `CFBundleShortVersionString` de um `Info.plist` binário (`bplist00`):
/// o dict do topo, a chave comparada como string e o valor string dela.
/// Truncado ou fora da forma esperada devolve vazio — como a fiel via
/// PlistBuddy/plutil (`components.cjs:82-86`), que leem XML e binário.
#[cfg(any(target_os = "macos", test))]
fn extrair_versao_plist_binario(bytes: &[u8]) -> String {
    if !bytes.starts_with(b"bplist00") {
        return String::new();
    }
    let Ok(inicio_trailer) = bytes.len().checked_sub(32).ok_or(()) else {
        return String::new();
    };
    let trailer = bytes.get(inicio_trailer..).unwrap_or(&[]);
    let tamanho_offset = usize::from(trailer.get(6).copied().unwrap_or(0));
    let tamanho_ref = usize::from(trailer.get(7).copied().unwrap_or(0));
    if !(1..=8).contains(&tamanho_offset) || !(1..=8).contains(&tamanho_ref) {
        return String::new();
    }
    let (Some(num_objetos), Some(objeto_topo), Some(inicio_offsets)) = (
        ler_inteiro_grande_endian(trailer, 8, 8),
        ler_inteiro_grande_endian(trailer, 16, 8),
        ler_inteiro_grande_endian(trailer, 24, 8),
    ) else {
        return String::new();
    };
    if num_objetos == 0 {
        return String::new();
    }
    let fim_offsets = match num_objetos
        .checked_mul(tamanho_offset)
        .and_then(|total| inicio_offsets.checked_add(total))
    {
        Some(fim) if fim <= inicio_trailer => fim,
        _ => return String::new(),
    };
    let _ = fim_offsets;
    let offsets: Option<Vec<usize>> = (0..num_objetos)
        .map(|i| {
            let inicio = inicio_offsets.checked_add(i.checked_mul(tamanho_offset)?)?;
            ler_inteiro_grande_endian(bytes, inicio, tamanho_offset)
        })
        .collect();
    let Some(offsets) = offsets else {
        return String::new();
    };
    let Some(pos_topo) = offsets.get(objeto_topo).copied() else {
        return String::new();
    };
    let Some((tipo, pares, inicio_pares)) = cabecalho_objeto_plist(bytes, pos_topo) else {
        return String::new();
    };
    if tipo != 0xD {
        return String::new();
    }
    for i in 0..pares {
        let pos_chave = inicio_pares.checked_add(i.checked_mul(tamanho_ref).unwrap_or(usize::MAX));
        let pos_valor = inicio_pares
            .checked_add(pares.checked_mul(tamanho_ref).unwrap_or(usize::MAX))
            .and_then(|base| base.checked_add(i.checked_mul(tamanho_ref).unwrap_or(usize::MAX)));
        let (Some(pos_chave), Some(pos_valor)) = (pos_chave, pos_valor) else {
            return String::new();
        };
        let (Some(chave_ref), Some(valor_ref)) = (
            ler_inteiro_grande_endian(bytes, pos_chave, tamanho_ref),
            ler_inteiro_grande_endian(bytes, pos_valor, tamanho_ref),
        ) else {
            return String::new();
        };
        if string_do_objeto_plist(bytes, &offsets, chave_ref).as_deref()
            == Some("CFBundleShortVersionString")
        {
            return string_do_objeto_plist(bytes, &offsets, valor_ref).unwrap_or_default();
        }
    }
    String::new()
}

/// A versão de um `Info.plist` em bytes: binário pela magia `bplist00`,
/// senão o texto de antes (a fiel aceita os dois via PlistBuddy/plutil).
#[cfg(any(target_os = "macos", test))]
fn versao_plist_de_bytes(bytes: &[u8]) -> String {
    if bytes.starts_with(b"bplist00") {
        extrair_versao_plist_binario(bytes)
    } else {
        extrair_versao_plist(&String::from_utf8_lossy(bytes))
    }
}

/// O `CFBundleShortVersionString` de um `Info.plist` em texto: o `<string>`
/// que segue a chave, aparado; sem a chave (ou sem o par), vazio.
fn extrair_versao_plist(texto: &str) -> String {
    let Some(depois_da_chave) = texto.split("CFBundleShortVersionString").nth(1) else {
        return String::new();
    };
    let Some(depois_da_tag) = depois_da_chave.split("<string>").nth(1) else {
        return String::new();
    };
    depois_da_tag
        .split("</string>")
        .next()
        .map(str::trim)
        .unwrap_or("")
        .to_string()
}

/// O `.app` do alvo no macOS: quem já termina em `.app` fica como está
/// (o `xournalVersion` fiel só anexa quando falta).
fn caminho_alvo_app(alvo: &str) -> String {
    if alvo.ends_with(".app") {
        alvo.to_string()
    } else {
        format!("{alvo}.app")
    }
}

/// Roda um programa de versão com prazo e teto de saída: o texto que saiu
/// até o prazo vale (como no `readOpenCodeVersionSync` fiel); spawn que
/// falha devolve vazio. Saída cortada no teto de bytes (4096 na fiel).
pub(crate) fn rodar_versao_com_prazo(programa: &str, args: &[&str], prazo_ms: u64, teto_bytes: usize) -> String {
    use std::io::Read;
    use std::process::{Command, Stdio};

    let mut filho = match crate::processo::externo(&mut Command::new(programa))
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
    {
        Ok(filho) => filho,
        Err(_) => return String::new(),
    };
    let mut stdout = filho.stdout.take().expect("stdout capturado acima");
    let leitor = std::thread::spawn(move || {
        let mut bytes = Vec::new();
        let mut bloco = [0u8; 1024];
        loop {
            match stdout.read(&mut bloco) {
                Ok(0) | Err(_) => break,
                Ok(lidos) => {
                    bytes.extend_from_slice(&bloco[..lidos]);
                    if bytes.len() >= teto_bytes {
                        bytes.truncate(teto_bytes);
                        break;
                    }
                }
            }
        }
        bytes
    });
    let prazo = std::time::Instant::now() + std::time::Duration::from_millis(prazo_ms);
    loop {
        match filho.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if std::time::Instant::now() < prazo => {
                std::thread::sleep(std::time::Duration::from_millis(25));
            }
            _ => {
                let _ = filho.kill();
                let _ = filho.wait();
                break;
            }
        }
    }
    match leitor.join() {
        Ok(bytes) => String::from_utf8_lossy(&bytes).trim().to_string(),
        Err(_) => String::new(),
    }
}

/// A versão instalada do Xournal++ no alvo resolvido pelo host: no macOS,
/// o `CFBundleShortVersionString` do `Info.plist` do `.app`; fora dele, o
/// `<alvo> --version`. Alvo vazio ou ilegível devolve vazio (desconhecida).
fn versao_xournal_de_alvo(alvo: &str) -> String {
    let alvo = alvo.trim();
    if alvo.is_empty() {
        return String::new();
    }
    #[cfg(target_os = "macos")]
    {
        let plist = std::path::Path::new(&caminho_alvo_app(alvo)).join("Contents/Info.plist");
        return std::fs::read(plist)
            .map(|bytes| versao_plist_de_bytes(&bytes))
            .unwrap_or_default();
    }
    #[cfg(not(target_os = "macos"))]
    {
        if !std::path::Path::new(alvo).exists() {
            return String::new();
        }
        rodar_versao_com_prazo(alvo, &["--version"], 8000, 4096)
    }
}

/// Versão do Xournal++ sem alvo vindo do renderer: o host resolve a config
/// isolada, a autodetecção do Linux ou o `.app` padrão do macOS.
#[tauri::command(async)]
pub fn casca_xournal_versao(estado: tauri::State<'_, crate::EstadoConfig>) -> String {
    let dir = estado.0.lock().map(|c| c.casca_dir.clone()).unwrap_or_default();
    let (plataforma, detectado) = crate::executaveis::ambiente_xournal();
    let config = crate::config::config_json_do_dir(&dir);
    let alvo = crate::executaveis::resolver_xournal_alvo(config.as_ref(), plataforma, &detectado);
    versao_xournal_de_alvo(&alvo)
}

/// Os fatos do OpenCode do painel: o binário que o porte já detecta no
/// caminho (`opencode_no_caminho`, o mesmo da B.6) e a versão lida dele
/// com `opencode --version` (3 s, como o síncrono fiel). Sem binário,
/// `encontrado: false` e versão vazia — a linha vira "não instalado".
#[tauri::command]
pub async fn casca_opencode_fatos() -> FatosOpencodeSobre {
    tauri::async_runtime::spawn_blocking(|| {
        let binario = crate::config::opencode_no_caminho();
        if binario.is_empty() {
            return FatosOpencodeSobre {
                encontrado: false,
                versao: String::new(),
            };
        }
        FatosOpencodeSobre {
            encontrado: true,
            versao: rodar_versao_com_prazo(&binario, &["--version"], 3000, 4096),
        }
    })
    .await
    .unwrap_or_else(|erro| FatosOpencodeSobre {
        encontrado: false,
        versao: {
            let _ = erro;
            String::new()
        },
    })
}

/// O `Location` do GET manual-redirect em `releases/latest` (o
/// `defaultFetchPage` fiel, 10 s): só o cabeçalho interessa; sem redirect
/// com Location, o erro nomeia o recebido e o esperado.
async fn buscar_localizacao_ultima(url: &str) -> Result<String, String> {
    crate::garantir_provedor_rustls();
    let cliente = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(10))
        .user_agent("summa")
        .build()
        .map_err(|erro| format!("casca_xournal_ultima_pagina: {erro}"))?;
    let resposta = cliente
        .get(url)
        .header(reqwest::header::ACCEPT, "text/html")
        .send()
        .await
        .map_err(|erro| format!("casca_xournal_ultima_pagina: {erro}"))?;
    let status = resposta.status().as_u16();
    let location = resposta
        .headers()
        .get(reqwest::header::LOCATION)
        .and_then(|valor| valor.to_str().ok())
        .unwrap_or("")
        .to_string();
    if (300..400).contains(&status) && !location.is_empty() {
        Ok(location)
    } else {
        Err(format!(
            "casca_xournal_ultima_pagina: recebido HTTP {status} sem Location útil; \
             esperado 301/302 com Location em /xournalpp/xournalpp/releases/tag/vX.Y.Z."
        ))
    }
}

/// Os status HTTP transitórios da política de retentativa fiel
/// (`desk/updater-check.cjs:38`): 408/429/502/503/504 retentam uma vez.
fn status_transitorio_para_retry(status: u16) -> bool {
    matches!(status, 408 | 429 | 502 | 503 | 504)
}

/// Os dias desde a epoch UNIX para uma data gregoriana (algoritmo público
/// days-from-civil): base do cálculo dos formatos `HTTP-date`.
fn dias_desde_epoch(ano: i64, mes: i64, dia: i64) -> i64 {
    let ano_ajustado = if mes <= 2 { ano - 1 } else { ano };
    let era = if ano_ajustado >= 0 { ano_ajustado } else { ano_ajustado - 399 } / 400;
    let ano_da_era = ano_ajustado - era * 400;
    let mes_deslocado = (mes + 9) % 12;
    let dia_do_ano = (153 * mes_deslocado + 2) / 5 + dia - 1;
    let dia_da_era = ano_da_era * 365 + ano_da_era / 4 - ano_da_era / 100 + dia_do_ano;
    era * 146_097 + dia_da_era - 719_468
}

/// O número do mês pelo nome curto em inglês dos formatos `HTTP-date`.
fn numero_mes_http(nome: &str) -> Option<i64> {
    match nome {
        "Jan" => Some(1),
        "Feb" => Some(2),
        "Mar" => Some(3),
        "Apr" => Some(4),
        "May" => Some(5),
        "Jun" => Some(6),
        "Jul" => Some(7),
        "Aug" => Some(8),
        "Sep" => Some(9),
        "Oct" => Some(10),
        "Nov" => Some(11),
        "Dec" => Some(12),
        _ => None,
    }
}

/// Os dias do mês no ano (bissexto incluso), para validar a data recebida.
fn dias_no_mes_http(ano: i64, mes: i64) -> i64 {
    match mes {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => {
            if (ano % 4 == 0 && ano % 100 != 0) || ano % 400 == 0 {
                29
            } else {
                28
            }
        }
        _ => 0,
    }
}

/// A epoch em milissegundos de uma data/hora GMT já separada; data fora do
/// calendário (mês, dia ou hora inválidos) devolve `None`.
fn epoch_ms_de_data_http_partes(ano: i64, mes: i64, dia: i64, hora: &str) -> Option<i64> {
    if !(1..=12).contains(&mes) || dia < 1 || dia > dias_no_mes_http(ano, mes) {
        return None;
    }
    let mut partes = hora.split(':').map(|parte| parte.parse::<i64>());
    let (Some(Ok(hh)), Some(Ok(mm)), Some(Ok(ss)), None) =
        (partes.next(), partes.next(), partes.next(), partes.next())
    else {
        return None;
    };
    if !(0..24).contains(&hh) || !(0..60).contains(&mm) || !(0..60).contains(&ss) {
        return None;
    }
    let segundos = ((dias_desde_epoch(ano, mes, dia) * 24 + hh) * 60 + mm) * 60 + ss;
    segundos.checked_mul(1000)
}

/// A epoch em milissegundos de um `Retry-After` em data HTTP, nos três
/// formatos da RFC 9110 (IMF-fixdate, RFC 850 e asctime) — o que o
/// `Date.parse` fiel lê nesses formatos. Outro texto devolve `None`.
fn epoch_ms_de_data_http(texto: &str) -> Option<i64> {
    let texto = texto.trim();
    if let Some((_, resto)) = texto.split_once(',') {
        let partes: Vec<&str> = resto.split_whitespace().collect();
        if partes.last() != Some(&"GMT") {
            return None;
        }
        if partes.len() == 5 {
            let dia = partes[0].parse::<i64>().ok()?;
            let mes = numero_mes_http(partes[1])?;
            let ano = partes[2].parse::<i64>().ok()?;
            return epoch_ms_de_data_http_partes(ano, mes, dia, partes[3]);
        }
        if partes.len() == 3 {
            let mut campo = partes[0].split('-');
            let dia = campo.next()?.parse::<i64>().ok()?;
            let mes = numero_mes_http(campo.next()?)?;
            let ano_curto = campo.next()?.parse::<i64>().ok()?;
            if campo.next().is_some() {
                return None;
            }
            let ano = if ano_curto >= 50 { 1900 + ano_curto } else { 2000 + ano_curto };
            return epoch_ms_de_data_http_partes(ano, mes, dia, partes[1]);
        }
        return None;
    }
    let partes: Vec<&str> = texto.split_whitespace().collect();
    if partes.len() != 5 {
        return None;
    }
    let mes = numero_mes_http(partes[1])?;
    let dia = partes[2].parse::<i64>().ok()?;
    let ano = partes[4].parse::<i64>().ok()?;
    epoch_ms_de_data_http_partes(ano, mes, dia, partes[3])
}

/// O instante atual em milissegundos da epoch UNIX (o `Date.now()` fiel).
fn agora_epoch_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duracao| duracao.as_millis() as i64)
        .unwrap_or(0)
}

/// A espera antes da única retentativa, espelho de `defaultFetchJson`
/// (`desk/updater-check.cjs:40-46`): sem cabeçalho, 1 s; número, segundos
/// (fração inclusa); data HTTP, o delta até ela; espera acima de 3 s ou
/// texto ilegível devolve `None` (não retenta — cooldown longo pertence ao
/// próximo clique manual, não a uma UI dormindo).
fn atraso_para_retry(cabecalho: Option<&str>, agora_ms: i64) -> Option<std::time::Duration> {
    let Some(cabecalho) = cabecalho else {
        return Some(std::time::Duration::from_millis(1000));
    };
    let texto = cabecalho.trim();
    if texto.is_empty() {
        return Some(std::time::Duration::from_millis(1000));
    }
    let atraso_ms = if let Ok(segundos) = texto.parse::<f64>() {
        if !segundos.is_finite() {
            return None;
        }
        segundos * 1000.0
    } else {
        let epoch_ms = epoch_ms_de_data_http(texto)?;
        (epoch_ms - agora_ms) as f64
    };
    if atraso_ms > 3000.0 {
        return None;
    }
    Some(std::time::Duration::from_millis(atraso_ms.max(0.0) as u64))
}

/// O desfecho de uma tentativa do GET JSON: o corpo, uma falha transitória
/// (com o `Retry-After` cru, se veio) ou uma falha final nomeada.
enum TentativaJson {
    Corpo(String),
    Transitoria(String, Option<String>),
    Final(String),
}

/// Uma tentativa do GET JSON da reserva (10 s): erro de envio de rede é
/// transitório (o `TypeError`/`TimeoutError` fiel); status transitório
/// carrega o `Retry-After`; o resto é final com a mensagem de antes.
async fn buscar_json_uma_tentativa(url: &str) -> TentativaJson {
    crate::garantir_provedor_rustls();
    let cliente = match reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .user_agent("summa")
        .build()
    {
        Ok(cliente) => cliente,
        Err(erro) => return TentativaJson::Final(format!("casca_xournal_ultima_json: {erro}")),
    };
    let resposta = match cliente
        .get(url)
        .header(reqwest::header::ACCEPT, "application/json")
        .send()
        .await
    {
        Ok(resposta) => resposta,
        Err(erro) => {
            let mensagem = format!("casca_xournal_ultima_json: {erro}");
            if erro.is_timeout() || erro.is_connect() || erro.is_request() {
                return TentativaJson::Transitoria(mensagem, None);
            }
            return TentativaJson::Final(mensagem);
        }
    };
    if !resposta.status().is_success() {
        let status = resposta.status().as_u16();
        let mensagem = format!(
            "casca_xournal_ultima_json: recebido HTTP {status}; esperado 200 com o JSON da release."
        );
        if status_transitorio_para_retry(status) {
            let retry_after = resposta
                .headers()
                .get(reqwest::header::RETRY_AFTER)
                .and_then(|valor| valor.to_str().ok())
                .map(str::to_string);
            return TentativaJson::Transitoria(mensagem, retry_after);
        }
        return TentativaJson::Final(mensagem);
    }
    match resposta.text().await {
        Ok(corpo) => TentativaJson::Corpo(corpo),
        Err(erro) => TentativaJson::Final(format!("casca_xournal_ultima_json: {erro}")),
    }
}

/// O corpo do GET JSON da reserva (o `defaultFetchJson` fiel, 10 s) com a
/// retentativa única de falha transitória: HTTP de erro recusa nomeado;
/// o `tag_name` quem lê é o shim, como na fiel.
async fn buscar_json_ultimo(url: &str) -> Result<String, String> {
    crate::garantir_provedor_rustls();
    for tentativa in 0..2 {
        match buscar_json_uma_tentativa(url).await {
            TentativaJson::Corpo(corpo) => return Ok(corpo),
            TentativaJson::Final(mensagem) => return Err(mensagem),
            TentativaJson::Transitoria(mensagem, retry_after) => {
                if tentativa == 1 {
                    return Err(mensagem);
                }
                let Some(atraso) = atraso_para_retry(retry_after.as_deref(), agora_epoch_ms()) else {
                    return Err(mensagem);
                };
                /* A espera fiel é um sleep limitado (≤ 3 s, só na falha
                   transitória do clique manual); o crate não tem tokio
                   direto para dormir async sem dependência nova. */
                std::thread::sleep(atraso);
            }
        }
    }
    Err("casca_xournal_ultima_json: sem resposta após a retentativa.".to_string())
}

/// A última do Xournal++ pela página: o `Location` cru do redirect
/// (o shim valida origem/repositório/tag, como o `releaseFromRedirect` fiel).
#[tauri::command]
pub async fn casca_xournal_ultima_pagina() -> Result<String, String> {
    buscar_localizacao_ultima(XOURNAL_SITE_URL).await
}

/// A última do Xournal++ pela API: o corpo JSON cru (o shim lê o `tag_name`).
#[tauri::command]
pub async fn casca_xournal_ultima_json() -> Result<String, String> {
    buscar_json_ultimo(XOURNAL_API_URL).await
}

#[cfg(test)]
mod test_sobre {
    use super::{
        atraso_para_retry, buscar_json_ultimo, buscar_localizacao_ultima, caminho_alvo_app,
        extrair_versao_plist, extrair_versao_plist_binario, rodar_versao_com_prazo,
        status_transitorio_para_retry, versao_plist_de_bytes, versao_xournal_de_alvo,
    };
    use std::time::Duration;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::Arc;
    use std::sync::atomic::{AtomicUsize, Ordering};

    #[test]
    fn plist_le_a_versao_curta() {
        let plist = "<dict><key>CFBundleShortVersionString</key>\n<string>1.2.5</string></dict>";
        assert_eq!(extrair_versao_plist(plist), "1.2.5");
    }

    #[test]
    fn plist_sem_chave_ou_sem_string_devolve_vazio() {
        assert_eq!(extrair_versao_plist("<dict></dict>"), "");
        assert_eq!(extrair_versao_plist("<key>CFBundleShortVersionString</key>"), "");
        assert_eq!(extrair_versao_plist(""), "");
    }

    #[test]
    fn versao_xournal_sem_alvo_devolve_vazio() {
        assert_eq!(versao_xournal_de_alvo(""), "");
        assert_eq!(versao_xournal_de_alvo("  "), "");
    }

    #[test]
    fn rodar_versao_com_prazo_spawn_que_falha_devolve_vazio() {
        assert_eq!(
            rodar_versao_com_prazo("/caminho/que/nao/existe-summa", &["--version"], 500, 4096),
            ""
        );
    }

    #[cfg(unix)]
    #[test]
    fn rodar_versao_com_prazo_le_a_saida_aparada() {
        assert_eq!(
            rodar_versao_com_prazo("/usr/bin/printf", &[" %s \n", "--version"], 3000, 4096),
            "--version"
        );
    }

    #[test]
    fn alvo_app_so_anexa_quando_falta() {
        assert_eq!(caminho_alvo_app("/Applications/Xournal++.app"), "/Applications/Xournal++.app");
        assert_eq!(caminho_alvo_app("/opt/Xournal++"), "/opt/Xournal++.app");
    }

    /// Fixture HTTP local (sem rede externa): a página responde o redirect
    /// da tag e a API responde o JSON, como o GitHub real.
    #[test]
    fn ultima_pagina_e_json_da_fixture_local() {
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind da fixture");
        let porta = listener.local_addr().expect("porta da fixture").port();
        let servidor = std::thread::spawn(move || {
            for _ in 0..2 {
                let (mut fluxo, _) = listener.accept().expect("aceitar fixture");
                let mut pedido = [0u8; 4096];
                let lidos = fluxo.read(&mut pedido).expect("ler pedido da fixture");
                let texto = String::from_utf8_lossy(&pedido[..lidos]);
                let corpo = "{\"tag_name\":\"v1.2.7\"}";
                let resposta = if texto.starts_with("GET /api/") {
                    format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{corpo}", corpo.len())
                } else {
                    "HTTP/1.1 302 Found\r\nLocation: /xournalpp/xournalpp/releases/tag/v1.2.7\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".to_string()
                };
                fluxo.write_all(resposta.as_bytes()).expect("responder fixture");
            }
        });
        let base = format!("http://127.0.0.1:{porta}");
        let pagina = tauri::async_runtime::block_on(buscar_localizacao_ultima(&format!("{base}/xournalpp/xournalpp/releases/latest")));
        let json = tauri::async_runtime::block_on(buscar_json_ultimo(&format!("{base}/api/releases/latest")));
        servidor.join().expect("fixture terminou");
        assert_eq!(pagina.expect("redirect da fixture"), "/xournalpp/xournalpp/releases/tag/v1.2.7");
        assert_eq!(json.expect("json da fixture"), "{\"tag_name\":\"v1.2.7\"}");
    }

    /// Fixture `bplist00` mínima (81 bytes): dict de um par
    /// `CFBundleShortVersionString` → `1.2.5`. A mesma fixture foi lida
    /// pelo `plutil` e pelo `PlistBuddy` reais (1.2.5 nos dois): é o formato
    /// que a fiel aceita via essas ferramentas (`components.cjs:82-86`).
    const PLIST_BINARIO_FIXTURE: [u8; 81] = [
        // "bplist00", dict{key=1→1, val=2}, string(26) da chave, string(5) "1.2.5"
        0x62, 0x70, 0x6C, 0x69, 0x73, 0x74, 0x30, 0x30, 0xD1, 0x01, 0x02, 0x5F, 0x10, 0x1A, 0x43,
        0x46, 0x42, 0x75, 0x6E, 0x64, 0x6C, 0x65, 0x53, 0x68, 0x6F, 0x72, 0x74, 0x56, 0x65, 0x72,
        0x73, 0x69, 0x6F, 0x6E, 0x53, 0x74, 0x72, 0x69, 0x6E, 0x67, 0x55, 0x31, 0x2E, 0x32, 0x2E,
        // …e a tabela de offsets (8, 11, 40) e o trailer (3 objetos, topo 0, offsets em 46)
        0x35, 0x08, 0x0B, 0x28, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x01, 0x00, 0x00, 0x00,
        0x00, 0x00, 0x00, 0x00, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
        0x00, 0x00, 0x00, 0x00, 0x00, 0x2E,
    ];

    #[test]
    fn plist_binario_le_a_versao_curta() {
        assert_eq!(extrair_versao_plist_binario(&PLIST_BINARIO_FIXTURE), "1.2.5");
    }

    #[test]
    fn plist_binario_truncado_ou_sem_chave_devolve_vazio() {
        assert_eq!(extrair_versao_plist_binario(&PLIST_BINARIO_FIXTURE[..20]), "");
        assert_eq!(extrair_versao_plist_binario(b"bplist00"), "");
        assert_eq!(extrair_versao_plist_binario(b""), "");
        assert_eq!(extrair_versao_plist_binario(b"<dict></dict>"), "");
    }

    #[test]
    fn plist_de_bytes_aceita_xml_e_binario() {
        assert_eq!(
            versao_plist_de_bytes(b"<dict><key>CFBundleShortVersionString</key><string>9.9</string></dict>"),
            "9.9"
        );
        assert_eq!(versao_plist_de_bytes(&PLIST_BINARIO_FIXTURE), "1.2.5");
    }

    #[test]
    fn retry_atraso_respeita_segundos_data_e_teto() {
        const AGORA: i64 = 1_445_412_480_000; // Wed, 21 Oct 2015 07:28:00 GMT
        assert_eq!(atraso_para_retry(None, AGORA), Some(Duration::from_millis(1000)));
        assert_eq!(atraso_para_retry(Some("0"), AGORA), Some(Duration::ZERO));
        assert_eq!(atraso_para_retry(Some("0.5"), AGORA), Some(Duration::from_millis(500)));
        assert_eq!(atraso_para_retry(Some("3"), AGORA), Some(Duration::from_millis(3000)));
        assert_eq!(atraso_para_retry(Some("3.1"), AGORA), None, "acima de 3 s não segura a UI");
        assert_eq!(atraso_para_retry(Some("60"), AGORA), None);
        assert_eq!(
            atraso_para_retry(Some("Wed, 21 Oct 2015 07:28:02 GMT"), AGORA),
            Some(Duration::from_millis(2000)),
            "IMF-fixdate a 2 s"
        );
        assert_eq!(
            atraso_para_retry(Some("Wed, 21 Oct 2015 07:27:59 GMT"), AGORA),
            Some(Duration::ZERO),
            "data passada retenta já"
        );
        assert_eq!(atraso_para_retry(Some("Wed, 21 Oct 2015 07:28:04 GMT"), AGORA), None);
        assert_eq!(
            atraso_para_retry(Some("Wednesday, 21-Oct-15 07:28:01 GMT"), AGORA),
            Some(Duration::from_millis(1000)),
            "RFC 850 a 1 s"
        );
        assert_eq!(
            atraso_para_retry(Some("Wed Oct 21 07:28:00 2015"), AGORA),
            Some(Duration::ZERO),
            "asctime no instante"
        );
        assert_eq!(atraso_para_retry(Some("texto-que-nao-e-data"), AGORA), None);
        for status in [408, 429, 502, 503, 504] {
            assert!(status_transitorio_para_retry(status), "{status} é transitório na fiel");
        }
        for status in [200, 403, 404, 500] {
            assert!(!status_transitorio_para_retry(status), "{status} não retenta na fiel");
        }
    }

    /// Servidor da fixture do JSON: responde na ordem e conta os pedidos.
    /// Termina ao servir todas as respostas ou ao ficar 300 ms sem pedido
    /// novo depois da primeira — sem isso, o `join` do teste travaria
    /// quando o cliente (ainda sem a retentativa) não faz o segundo GET.
    fn servir_json_fixture(respostas: Vec<String>) -> (String, Arc<AtomicUsize>, std::thread::JoinHandle<()>) {
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind da fixture");
        listener.set_nonblocking(true).expect("fixture não-bloqueante");
        let porta = listener.local_addr().expect("porta da fixture").port();
        let acertos = Arc::new(AtomicUsize::new(0));
        let contador = Arc::clone(&acertos);
        let total = respostas.len();
        let servidor = std::thread::spawn(move || {
            let mut servidas = 0;
            let mut ultimo_pedido = std::time::Instant::now();
            while servidas < total {
                match listener.accept() {
                    Ok((mut fluxo, _)) => {
                        // No macOS o soquete aceito herda o modo não-bloqueante.
                        fluxo.set_nonblocking(false).expect("conexão bloqueante");
                        let mut pedido = [0u8; 4096];
                        let _ = fluxo.read(&mut pedido).expect("ler pedido da fixture");
                        contador.fetch_add(1, Ordering::SeqCst);
                        let resposta = &respostas[servidas.min(total - 1)];
                        fluxo.write_all(resposta.as_bytes()).expect("responder fixture");
                        servidas += 1;
                        ultimo_pedido = std::time::Instant::now();
                    }
                    Err(ref erro) if erro.kind() == std::io::ErrorKind::WouldBlock => {
                        let ociosa = servidas > 0 && ultimo_pedido.elapsed() > std::time::Duration::from_millis(300);
                        if ociosa || ultimo_pedido.elapsed() > std::time::Duration::from_secs(8) {
                            break;
                        }
                        std::thread::sleep(std::time::Duration::from_millis(10));
                    }
                    Err(erro) => panic!("aceitar fixture: {erro}"),
                }
            }
        });
        (format!("http://127.0.0.1:{porta}/api/releases/latest"), acertos, servidor)
    }

    fn resposta_http_json(status: &str, cabecalhos: &str, corpo: &str) -> String {
        format!("HTTP/1.1 {status}\r\nContent-Type: application/json\r\n{cabecalhos}Content-Length: {}\r\nConnection: close\r\n\r\n{corpo}", corpo.len())
    }

    #[test]
    fn json_retenta_uma_vez_apos_503_transitorio() {
        let (url, acertos, servidor) = servir_json_fixture(vec![
            resposta_http_json("503 Service Unavailable", "Retry-After: 0\r\n", "upstream fora"),
            resposta_http_json("200 OK", "", "{\"tag_name\":\"v1.2.7\"}"),
        ]);
        let corpo = tauri::async_runtime::block_on(buscar_json_ultimo(&url));
        servidor.join().expect("fixture terminou");
        assert_eq!(corpo.expect("a retentativa devolve o JSON"), "{\"tag_name\":\"v1.2.7\"}");
        assert_eq!(acertos.load(Ordering::SeqCst), 2, "um 503 transitório retenta uma única vez");
    }

    #[test]
    fn json_nao_retenta_apos_403_final() {
        let (url, acertos, servidor) = servir_json_fixture(vec![resposta_http_json(
            "403 Forbidden",
            "",
            "{\"message\":\"rate limit\"}",
        )]);
        let corpo = tauri::async_runtime::block_on(buscar_json_ultimo(&url));
        servidor.join().expect("fixture terminou");
        assert!(corpo.is_err(), "403 não é transitório: devolve o erro nomeado");
        assert_eq!(acertos.load(Ordering::SeqCst), 1, "sem segunda tentativa");
    }

    #[test]
    fn json_nao_retenta_quando_retry_after_passa_de_3s() {
        let (url, acertos, servidor) = servir_json_fixture(vec![resposta_http_json(
            "503 Service Unavailable",
            "Retry-After: 60\r\n",
            "upstream fora",
        )]);
        let corpo = tauri::async_runtime::block_on(buscar_json_ultimo(&url));
        servidor.join().expect("fixture terminou");
        assert!(corpo.is_err(), "cooldown longo do servidor não segura a UI dormindo");
        assert_eq!(acertos.load(Ordering::SeqCst), 1, "Retry-After > 3 s não retenta (fiel: delay>3000 desiste)");
    }
}
