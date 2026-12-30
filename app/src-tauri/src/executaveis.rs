//! Caminhos de executáveis entregues pelo host nesta sessão (S1-A), espelho
//! do `executable-host.cjs` da 1.5.3: o renderer pode apagar um caminho ou
//! repetir o salvo, mas trocar `xournalPath`/`opencodePath`/`claudePath` só
//! passa quando o próprio host entregou aquele caminho pelo seletor nativo
//! ou pela detecção do sistema.

use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::sync::{Mutex, MutexGuard};

pub const CAMPOS_EXECUTAVEIS: [&str; 3] = ["xournalPath", "opencodePath", "claudePath"];

#[derive(Default)]
pub struct EstadoExecutaveis(Mutex<HashMap<String, HashSet<String>>>);

impl EstadoExecutaveis {
    pub fn novo() -> Self {
        Self::default()
    }

    /// Guarda um caminho entregue pelo host. Campo fora da lista e valor
    /// vazio não entram — vazio já é aceito por `aceita` como "automático".
    pub fn lembrar(&self, campo: &str, valor: &str) {
        let valor = valor.trim();
        if valor.is_empty() || !CAMPOS_EXECUTAVEIS.contains(&campo) {
            return;
        }
        self.mapa()
            .entry(campo.to_string())
            .or_default()
            .insert(valor.to_string());
    }

    /// O contrato fiel do salvar: vazio (automático), o valor já salvo, ou
    /// um caminho que o host entregou nesta sessão.
    pub fn aceita(&self, campo: &str, pedido: &str, salvo: &str) -> bool {
        let pedido = pedido.trim();
        if pedido.is_empty() || pedido == salvo.trim() {
            return true;
        }
        self.mapa()
            .get(campo)
            .is_some_and(|valores| valores.contains(pedido))
    }

    fn mapa(&self) -> MutexGuard<'_, HashMap<String, HashSet<String>>> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }
}

fn texto_aparado(valor: Option<&Value>) -> Option<&str> {
    valor.and_then(Value::as_str).map(str::trim)
}

/// Aplica o `keepSaved` fiel ao objeto que veio do IPC. Qualquer valor
/// recusado volta ao salvo e vai para o `desk.log`; `claudePath` fica na
/// mesma regra mesmo sem seletor na tela, como na 1.5.3.
pub fn keep_saved(
    entrante: &mut Value,
    salvo: Option<&Value>,
    estado: &EstadoExecutaveis,
    dir_casca: &str,
) {
    let Some(objeto) = entrante.as_object_mut() else {
        return;
    };
    for campo in CAMPOS_EXECUTAVEIS {
        let pedido = texto_aparado(objeto.get(campo));
        let guardado = texto_aparado(salvo.and_then(|cfg| cfg.get(campo))).unwrap_or("");
        let aceito = pedido.is_some_and(|valor| estado.aceita(campo, valor, guardado));
        let efetivo = if aceito { pedido.unwrap_or("") } else { guardado };
        objeto.insert(campo.to_string(), Value::String(efetivo.to_string()));
        if !aceito {
            crate::desklog::anexar_entrada(
                dir_casca,
                "config",
                "info",
                &format!("{campo} ignorado: o caminho muda só pelo botão Escolher ou Detectar"),
            );
        }
    }
}

/// O `xournalTarget` fiel: config explícita, o achado no Linux ou no Windows,
/// `.app` padrão no macOS; fora desses casos, nenhum alvo.
pub fn resolver_xournal_alvo(
    config: Option<&Value>,
    plataforma: &str,
    detectado: &str,
) -> String {
    if let Some(caminho) = texto_aparado(config.and_then(|cfg| cfg.get("xournalPath")))
        .filter(|caminho| !caminho.is_empty())
    {
        return caminho.to_string();
    }
    if crate::config::procura_xournal(plataforma) && !detectado.is_empty() {
        return detectado.to_string();
    }
    if plataforma == "macos" || plataforma == "darwin" {
        return "/Applications/Xournal++.app".to_string();
    }
    String::new()
}

/// Plataforma do processo e o `xournalpp` detectado (vazio no macOS). Uma fonte só evita divergir o resolvedor do open do painel.
pub(crate) fn ambiente_xournal() -> (&'static str, String) {
    (std::env::consts::OS, crate::config::xournal_detectado())
}

/// Lê o `config.json` da casca e resolve o alvo do Xournal++ no sistema
/// atual. O caminho detectado é lembrado porque o próprio host o entregou.
pub(crate) fn resolver_xournal_alvo_do_dir(dir: &str, executaveis: &EstadoExecutaveis) -> String {
    let (plataforma, detectado) = ambiente_xournal();
    executaveis.lembrar("xournalPath", &detectado);
    let config = crate::config::config_json_do_dir(dir);
    resolver_xournal_alvo(config.as_ref(), plataforma, &detectado)
}

#[cfg(test)]
mod testes_executaveis {
    use super::*;

    fn dir_do_teste(rotulo: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "summa-executaveis-{rotulo}-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0)
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn salvo_executaveis() -> Value {
        serde_json::json!({
            "xournalPath": "/salvo/xournalpp",
            "opencodePath": "/salvo/opencode",
            "claudePath": "/salvo/claude"
        })
    }

    #[test]
    fn lembrar_so_aceita_campo_conhecido_e_valor_nao_vazio() {
        let estado = EstadoExecutaveis::novo();
        estado.lembrar("xournalPath", "/entregue/xournalpp");
        estado.lembrar("xournalPath", "");
        estado.lembrar("campoInventado", "/entregue/outro");
        assert!(estado.aceita("xournalPath", "/entregue/xournalpp", "/salvo/xournalpp"));
        assert!(!estado.aceita("campoInventado", "/entregue/outro", ""));
    }

    #[test]
    fn keep_saved_aceita_vazio_valor_salvo_e_valor_lembrado() {
        let dir = dir_do_teste("aceita");
        let dir_txt = dir.to_string_lossy().into_owned();
        let estado = EstadoExecutaveis::novo();
        estado.lembrar("xournalPath", "/entregue/xournalpp");
        let salvo = salvo_executaveis();
        let mut entrante = serde_json::json!({
            "xournalPath": "/entregue/xournalpp",
            "opencodePath": "/salvo/opencode",
            "claudePath": ""
        });
        keep_saved(&mut entrante, Some(&salvo), &estado, &dir_txt);
        assert_eq!(entrante["xournalPath"], "/entregue/xournalpp");
        assert_eq!(entrante["opencodePath"], "/salvo/opencode");
        assert_eq!(entrante["claudePath"], "");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn keep_saved_recusa_arbitrario_restaura_salvo_e_preserva_claude_path() {
        let dir = dir_do_teste("recusa");
        let dir_txt = dir.to_string_lossy().into_owned();
        let estado = EstadoExecutaveis::novo();
        let salvo = salvo_executaveis();
        let mut entrante = serde_json::json!({
            "xournalPath": "/arbitrario/xournalpp",
            "opencodePath": "/arbitrario/opencode",
            "claudePath": "/arbitrario/claude"
        });
        keep_saved(&mut entrante, Some(&salvo), &estado, &dir_txt);
        assert_eq!(entrante["xournalPath"], "/salvo/xournalpp");
        assert_eq!(entrante["opencodePath"], "/salvo/opencode");
        assert_eq!(entrante["claudePath"], "/salvo/claude");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn keep_saved_apara_caminhos_na_comparacao() {
        let dir = dir_do_teste("apara");
        let dir_txt = dir.to_string_lossy().into_owned();
        let estado = EstadoExecutaveis::novo();
        estado.lembrar("xournalPath", "  /entregue/xournalpp  ");
        assert!(estado.aceita("xournalPath", " /entregue/xournalpp ", ""));
        assert!(estado.aceita("xournalPath", "/salvo/xournalpp", "  /salvo/xournalpp  "));
        let salvo = serde_json::json!({"xournalPath": "  /salvo/xournalpp  "});
        let mut entrante = serde_json::json!({
            "xournalPath": "/salvo/xournalpp",
            "opencodePath": "",
            "claudePath": ""
        });
        keep_saved(&mut entrante, Some(&salvo), &estado, &dir_txt);
        assert_eq!(entrante["xournalPath"], "/salvo/xournalpp", "salvo com margem compara aparado");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn keep_saved_trata_xournal_salvo_nao_string_ou_so_espacos_como_vazio() {
        let casos = vec![
            ("nao-string", serde_json::json!({"xournalPath": 123})),
            ("espacos", serde_json::json!({"xournalPath": "   "})),
        ];
        for (rotulo, salvo) in casos {
            let dir = dir_do_teste(&format!("adulterado-{rotulo}"));
            let dir_txt = dir.to_string_lossy().into_owned();
            let estado = EstadoExecutaveis::novo();
            let mut entrante = serde_json::json!({
                "xournalPath": "/arbitrario/xournalpp",
                "opencodePath": "",
                "claudePath": ""
            });
            keep_saved(&mut entrante, Some(&salvo), &estado, &dir_txt);
            assert_eq!(entrante["xournalPath"], "", "{rotulo}: valor adulterado não é salvo confiável");
            let log = std::fs::read_to_string(dir.join("desk.log")).unwrap_or_default();
            assert!(log.contains("xournalPath ignorado:"), "{rotulo}: recusa registrada");
            assert!(!log.contains("/arbitrario/xournalpp"), "{rotulo}: caminho recusado fora do log");
            let _ = std::fs::remove_dir_all(&dir);
        }
    }

    #[test]
    fn ambiente_xournal_reflete_a_plataforma_do_processo() {
        let (plataforma, detectado) = ambiente_xournal();
        assert_eq!(plataforma, std::env::consts::OS);
        if !crate::config::procura_xournal(plataforma) {
            assert_eq!(detectado, "", "no macOS o alvo é o .app padrão, sem detecção");
        }
    }

    #[test]
    fn resolver_xournal_alvo_do_dir_prefere_a_config_explicita() {
        let dir = dir_do_teste("alvo-config");
        let dir_txt = dir.to_string_lossy().into_owned();
        let config = serde_json::json!({"xournalPath": "  /cfg/xournalpp  "});
        std::fs::write(dir.join("config.json"), serde_json::to_string_pretty(&config).unwrap()).unwrap();
        let estado = EstadoExecutaveis::novo();
        assert_eq!(resolver_xournal_alvo_do_dir(&dir_txt, &estado), "/cfg/xournalpp");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn resolver_xournal_alvo_segue_config_linux_macos_e_vazio() {
        let config = serde_json::json!({"xournalPath": "  /opt/xournalpp  "});
        assert_eq!(resolver_xournal_alvo(Some(&config), "linux", "/usr/bin/xournalpp"), "/opt/xournalpp");
        let vazio = serde_json::json!({"xournalPath": ""});
        assert_eq!(resolver_xournal_alvo(Some(&vazio), "linux", "/usr/bin/xournalpp"), "/usr/bin/xournalpp");
        let espacos = serde_json::json!({"xournalPath": "   "});
        assert_eq!(resolver_xournal_alvo(Some(&espacos), "linux", "/usr/bin/xournalpp"), "/usr/bin/xournalpp");
        let nao_string = serde_json::json!({"xournalPath": 123});
        assert_eq!(resolver_xournal_alvo(Some(&nao_string), "linux", "/usr/bin/xournalpp"), "/usr/bin/xournalpp");
        assert_eq!(resolver_xournal_alvo(None, "macos", ""), "/Applications/Xournal++.app");
        assert_eq!(resolver_xournal_alvo(None, "darwin", ""), "/Applications/Xournal++.app");
        assert_eq!(resolver_xournal_alvo(None, "windows", ""), "");
        let exe = r"C:\Program Files\Xournal++\bin\xournalpp.exe";
        assert_eq!(resolver_xournal_alvo(Some(&vazio), "windows", exe), exe);
    }

    #[test]
    fn resolver_xournal_alvo_do_dir_ignora_config_adulterado() {
        let dir = dir_do_teste("alvo-adulterado");
        let dir_txt = dir.to_string_lossy().into_owned();
        let estado = EstadoExecutaveis::novo();
        let (plataforma, detectado) = ambiente_xournal();
        let esperado = resolver_xournal_alvo(None, plataforma, &detectado);
        let casos = [
            ("nao-string", r#"{"xournalPath":123}"#),
            ("espacos", r#"{"xournalPath":"   "}"#),
            ("json-invalido", "{\"xournalPath\":"),
        ];
        for (rotulo, conteudo) in casos {
            std::fs::write(dir.join("config.json"), conteudo).unwrap();
            assert_eq!(resolver_xournal_alvo_do_dir(&dir_txt, &estado), esperado, "{rotulo}");
        }
        let _ = std::fs::remove_dir_all(&dir);
    }
}
