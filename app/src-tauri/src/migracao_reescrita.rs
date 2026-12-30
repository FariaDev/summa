//! Reescrita de caminhos absolutos nos JSON do app copiados da 1.5.3.
//!
//! Só texto que é caminho absoluto (começa com `/`; no Windows também
//! `C:\…` ou UNC) e está sob a raiz de `Mesa de Estudos` ou sob o
//! runtime efetivo — comparado por componente, nas grafias dada e
//! canônica das raízes (`/var` × `/private/var`) — é trocado para a
//! pasta do porte, aplicando o mapa do runtime (`desk.json` vira
//! `estado.json`, lojas vão para `estudo/`). Texto comum, caminho
//! relativo e caminho externo ficam iguais; `\` só separa caminho no
//! Windows.

use serde_json::Value;
use std::path::{Path, PathBuf};

use crate::migracao::ARQUIVOS_ESTUDO_LOJAS;

/// Raízes da origem em componentes de caminho (grafia dada e canônica).
pub struct RaizesReescrita {
    mesa: Vec<Vec<String>>,
    runtime: Vec<Vec<String>>,
}

/// Variante de componentes da raiz dada e, se existir, da canônica.
fn variantes_raiz(raiz: &Path) -> Vec<Vec<String>> {
    let mut v = vec![componentes_de(&raiz.to_string_lossy())];
    if let Ok(canonica) = crate::caminho::canonico(raiz) {
        let comps = componentes_de(&canonica.to_string_lossy());
        if !v.contains(&comps) { v.push(comps); }
    }
    v
}

impl RaizesReescrita {
    pub fn preparar(mesa: &Path, runtime: &Path) -> Self {
        Self { mesa: variantes_raiz(mesa), runtime: variantes_raiz(runtime) }
    }
}

fn componentes_de(texto: &str) -> Vec<String> {
    #[cfg(windows)]
    let partes: Vec<&str> = texto.split(['/', '\\']).collect();
    #[cfg(not(windows))]
    let partes: Vec<&str> = texto.split('/').collect();
    partes.iter().filter(|p| !p.is_empty()).map(|p| p.to_string()).collect()
}

/// Só caminho absoluto entra na reescrita: texto comum com barras
/// (ex.: `"a/b relativo"`) nunca é confundido com caminho.
pub fn eh_caminho_absoluto(texto: &str) -> bool {
    #[cfg(windows)]
    {
        let t = texto.trim_start();
        let comps = componentes_de(t);
        let drive = comps.first().is_some_and(|c| c.len() == 2 && c.ends_with(':'));
        drive || t.starts_with('\\') || t.starts_with('/')
    }
    #[cfg(not(windows))]
    {
        texto.starts_with('/')
    }
}

fn componente_igual(a: &str, b: &str) -> bool {
    if cfg!(windows) { a.eq_ignore_ascii_case(b) } else { a == b }
}

/// Relativo do runtime → componentes no porte (`desk.json`,
/// lojas → `estudo/<nome>`, o resto fica).
fn mapear_componentes_runtime(resto: &[String]) -> Vec<String> {
    if resto.len() == 1 && resto[0] == "desk.json" { return vec!["estado.json".into()]; }
    if !resto.is_empty() && ARQUIVOS_ESTUDO_LOJAS.contains(&resto[0].as_str()) {
        let mut v = vec!["estudo".to_string()];
        v.extend(resto.iter().cloned());
        return v;
    }
    resto.to_vec()
}

/// Resolve `.` e `..` por componente, sem tocar no disco.
fn normalizar_componentes(partes: &[String]) -> Vec<String> {
    let mut saida: Vec<String> = Vec::new();
    for parte in partes {
        match parte.as_str() {
            "." => {}
            ".." => {
                let topo = saida.last().map(String::as_str).unwrap_or("");
                if !saida.is_empty() && !(cfg!(windows) && topo.len() == 2 && topo.ends_with(':')) {
                    saida.pop();
                }
            }
            _ => saida.push(parte.clone()),
        }
    }
    saida
}

/// Reescreve `valor` se for caminho absoluto sob a origem; senão `None`.
pub fn reescrever_caminho(
    valor: &str, raizes: &RaizesReescrita, destino: &Path,
) -> Option<String> {
    if !eh_caminho_absoluto(valor) { return None; }
    let comps = normalizar_componentes(&componentes_de(valor));
    if comps.len() < 2 { return None; }
    let grupos: [(&Vec<Vec<String>>, bool); 2] = [(&raizes.runtime, true), (&raizes.mesa, false)];
    for (variantes, eh_runtime) in grupos {
        for rc in variantes {
            if rc.is_empty() || comps.len() < rc.len() { continue; }
            if !rc.iter().zip(&comps).all(|(x, y)| componente_igual(x, y)) { continue; }
            let resto = &comps[rc.len()..];
            let mapeado = if eh_runtime { mapear_componentes_runtime(resto) } else { resto.to_vec() };
            let mut novo = destino.to_path_buf();
            for c in mapeado { novo.push(c); }
            return Some(novo.to_string_lossy().into_owned());
        }
    }
    None
}

/// Reescreve os caminhos absolutos de um JSON do app; devolve quantos
/// foram trocados (zero = copiar os bytes originais, sem tocar formato).
pub fn reescrever_valor(valor: &mut Value, raizes: &RaizesReescrita, destino: &Path) -> usize {
    let mut trocas = 0usize;
    match valor {
        Value::String(s) => {
            if let Some(novo) = reescrever_caminho(s, raizes, destino) {
                *s = novo;
                trocas += 1;
            }
        }
        Value::Array(itens) => {
            for i in itens.iter_mut() { trocas += reescrever_valor(i, raizes, destino); }
        }
        Value::Object(obj) => {
            let antigos: Vec<(String, Value)> = std::mem::take(obj).into_iter().collect();
            for (chave, mut v) in antigos {
                trocas += reescrever_valor(&mut v, raizes, destino);
                let nova = reescrever_caminho(&chave, raizes, destino);
                if nova.is_some() { trocas += 1; }
                obj.insert(nova.unwrap_or(chave), v);
            }
        }
        _ => {}
    }
    trocas
}

/// Relativo (no destino) de JSON que o app escreve e pode guardar
/// caminho absoluto — lista do código da 1.5.3 (`desk/*.cjs`):
/// `config.json`, `estado.json` (o `desk.json`), as cinco lojas em
/// `estudo/`, `bookmarks/resume/pending/update/installed-app/
/// ggb-bridge.json` da raiz do runtime, `livros/<id>/{indice,leitura,
/// marcas}.json` e `free/<id>/workspace.json`. Todo o resto (arquivo
/// do aluno em `learning/Courses/**`, `free/**` fora o workspace,
/// `.jsonl` de conversa) é copiado byte a byte.
pub fn eh_json_do_app(destino_rel: &Path) -> bool {
    let texto = destino_rel.to_string_lossy().replace('\\', "/");
    let comps: Vec<&str> = texto.split('/').filter(|c| !c.is_empty()).collect();
    match comps.as_slice() {
        ["config.json"] | ["estado.json"] | ["bookmarks.json"] | ["resume.json"]
        | ["pending.json"] | ["update.json"] | ["installed-app.json"] | ["ggb-bridge.json"] => true,
        ["estudo", nome] => ARQUIVOS_ESTUDO_LOJAS.contains(nome),
        ["livros", _, "indice.json" | "leitura.json" | "marcas.json"] => true,
        ["free", _, "workspace.json"] => true,
        _ => false,
    }
}

/// Compara dois caminhos: primeiro pela grafia canônica (`/var` ×
/// `/private/var`), quando os dois existem; senão por componente.
pub fn mesmo_caminho(a: &Path, b: &Path) -> bool {
    if let (Ok(ca), Ok(cb)) = (crate::caminho::canonico(a), crate::caminho::canonico(b)) {
        let iguais = if cfg!(windows) {
            ca.to_string_lossy().eq_ignore_ascii_case(&cb.to_string_lossy())
        } else {
            ca == cb
        };
        if iguais { return true; }
    }
    let (ca, cb) = (componentes_de(&a.to_string_lossy()), componentes_de(&b.to_string_lossy()));
    ca.len() == cb.len() && ca.iter().zip(&cb).all(|(x, y)| componente_igual(x, y))
}

pub fn juntar_componentes(base: &Path, comps: &[String]) -> PathBuf {
    let mut p = base.to_path_buf();
    for c in comps { p.push(c); }
    p
}
