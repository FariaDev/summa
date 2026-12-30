//! Entrega direta da notificação no Linux pelo `notify-rust` (fatia
//! notificacao-linux-appname). O `tauri-plugin-notification` 2.8.1 não
//! define `appname` (`desktop.rs:488`) e o `notify-rust` 4.19.0 cai no
//! nome do executável (`notification.rs:25,608`); a fiel 1.5.3 manda
//! `"Summa"` (`desk/main.cjs:72`). Só o Linux usa esta casca: macOS e
//! Windows seguem pelas vias de `notificacao.rs`.
//!
//! A montagem do pedido (app_name, título, corpo e rótulo da ação padrão) é
//! pura e a entrega é uma via injetada (`ViaNotificacao`), para o teste usar
//! um fake nomeado sem tocar no D-Bus.

#![cfg_attr(not(target_os = "linux"), allow(dead_code))]

/// O `app_name` que o `Notify` do Linux manda: a fiel 1.5.3 faz
/// `app.setName('Summa')` em `desk/main.cjs:72`; o libnotify usa esse
/// nome como `app_name`.
pub const APPNAME_FIEL: &str = "Summa";

/// O rótulo da ação padrão em português: o clique nela foca a janela,
/// como o `click` da notificação fiel (`desk/desk-notify-host.cjs:45`).
pub const ROTULO_ACAO_PT_BR: &str = "Mostrar";

/// O rótulo em inglês. Vale para `en*`, demais locales e ausente/vazio:
/// o `fromSystem` fiel só devolve pt-BR para locale `pt*` (`core/language.bend`).
pub const ROTULO_ACAO_EN: &str = "Show";

/// O identificador da ação cujo clique é o `tap` no corpo da notificação.
pub const ACAO_PADRAO: &str = "default";

/// Os campos que a entrega direta manda ao servidor de notificações:
/// `app_name`, `summary` (título), `body` e o rótulo da ação padrão,
/// nesta ordem no `Notify`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PedidoNotificacao {
    pub appname: String,
    pub summary: String,
    pub body: String,
    pub acao: String,
}

/// Resolve o rótulo pelo locale do sistema usando o mesmo `resolveUi` já
/// espelhado no processo: só prefixo `pt` vira português; vazio/ausente cai
/// em inglês.
pub fn rotulo_acao_para_locale(locale: Option<&str>) -> &'static str {
    match crate::resolver_idioma_ui(None, locale.unwrap_or("")) {
        "pt-BR" => ROTULO_ACAO_PT_BR,
        _ => ROTULO_ACAO_EN,
    }
}

/// Monta o pedido da fiel para o corpo já normalizado por `corpo_valido`
/// (`notificacao.rs`) e o locale explícito.
pub fn montar_pedido_com_locale(titulo: &str, corpo: &str, locale: Option<&str>) -> PedidoNotificacao {
    PedidoNotificacao {
        appname: APPNAME_FIEL.to_string(),
        summary: titulo.to_string(),
        body: corpo.to_string(),
        acao: rotulo_acao_para_locale(locale).to_string(),
    }
}

/// Monta o pedido com o locale do sistema no momento da entrega.
pub fn montar_pedido(titulo: &str, corpo: &str) -> PedidoNotificacao {
    let locale = crate::locale_sistema_do_processo();
    montar_pedido_com_locale(titulo, corpo, Some(&locale))
}

/// Os argumentos efetivamente passados ao builder do `notify-rust`. Manter
/// esta montagem pura deixa o par `("default", rótulo)` testável no macOS,
/// sem exigir o D-Bus ou a dependência Linux-only.
pub struct ArgumentosNotifyRust<'a> {
    pub appname: &'a str,
    pub summary: &'a str,
    pub body: &'a str,
    pub acao_identificador: &'static str,
    pub acao_rotulo: &'a str,
}

pub fn argumentos_notify_rust(pedido: &PedidoNotificacao) -> ArgumentosNotifyRust<'_> {
    ArgumentosNotifyRust {
        appname: &pedido.appname,
        summary: &pedido.summary,
        body: &pedido.body,
        acao_identificador: ACAO_PADRAO,
        acao_rotulo: &pedido.acao,
    }
}

/// A via de entrega da casca: em produção o `notify-rust` (Linux), no
/// teste um fake nomeado.
pub trait ViaNotificacao {
    fn entregar(&self, pedido: &PedidoNotificacao) -> Result<(), String>;
}

/// Casca do projeto: monta o pedido e entrega pela via injetada. Recusa
/// vira `false` logado, como o `catch` fiel e o plugin; nunca erro ao
/// renderer.
pub fn entregar_notificacao(via: &dyn ViaNotificacao, titulo: &str, corpo: &str) -> Result<bool, String> {
    let pedido = montar_pedido(titulo, corpo);
    match via.entregar(&pedido) {
        Ok(()) => {
            diag!("[casca-notify] entregue ao centro de notificações (notify-rust)");
            Ok(true)
        }
        Err(erro) => {
            diag!("[casca-notify] entrega recusada pelo notify-rust: {erro}");
            Ok(false)
        }
    }
}

/// Via real do Linux: `notify-rust` direto com `appname("Summa")`, título,
/// corpo e o rótulo localizado na ação `default` para o clique focar a janela
/// (o mesmo `tap` do plugin, B9#5).
#[cfg(target_os = "linux")]
pub struct ViaNotifyRust {
    pub destino: crate::notificacao::Destino,
}

#[cfg(target_os = "linux")]
impl ViaNotificacao for ViaNotifyRust {
    fn entregar(&self, pedido: &PedidoNotificacao) -> Result<(), String> {
        let argumentos = argumentos_notify_rust(pedido);
        let mut notificacao = notify_rust::Notification::new();
        notificacao
            .appname(argumentos.appname)
            .summary(argumentos.summary)
            .body(argumentos.body)
            .action(argumentos.acao_identificador, argumentos.acao_rotulo);
        let handle = notificacao.show().map_err(|erro| erro.to_string())?;
        acompanhar_clique(handle, self.destino.clone());
        Ok(())
    }
}

#[cfg(target_os = "linux")]
fn acompanhar_clique(handle: notify_rust::NotificationHandle, destino: crate::notificacao::Destino) {
    let criada = std::thread::Builder::new()
        .name("notificacao-clique".into())
        .spawn(move || {
            /* notify-rust 4.19 entrega a resposta por referência
               (`ActionResponseHandler`, xdg/mod.rs:134); por valor não
               compilava no Linux (CI 50100702423). */
            let _ = handle.wait_for_response(|resposta: &notify_rust::NotificationResponse| {
                if matches!(resposta, notify_rust::NotificationResponse::Default) {
                    crate::notificacao::abrir_destino(&destino);
                }
            });
        });
    if let Err(erro) = criada {
        diag!("[casca-notify] ouvinte de clique não iniciado: {erro}");
    }
}

#[cfg(test)]
mod testes_notificacao_linux {
    use super::*;
    use std::cell::RefCell;

    /// Fake nomeado da via de entrega: guarda o pedido e devolve a
    /// resposta combinada, sem D-Bus nem notificação real.
    struct FakeViaNotificacao {
        recebido: RefCell<Option<PedidoNotificacao>>,
        resposta: Result<(), String>,
    }

    impl FakeViaNotificacao {
        fn aceitando() -> Self {
            FakeViaNotificacao {
                recebido: RefCell::new(None),
                resposta: Ok(()),
            }
        }

        fn recusando(erro: &str) -> Self {
            FakeViaNotificacao {
                recebido: RefCell::new(None),
                resposta: Err(erro.to_string()),
            }
        }
    }

    impl ViaNotificacao for FakeViaNotificacao {
        fn entregar(&self, pedido: &PedidoNotificacao) -> Result<(), String> {
            *self.recebido.borrow_mut() = Some(pedido.clone());
            self.resposta.clone()
        }
    }

    fn rotulo_do_ambiente() -> &'static str {
        rotulo_acao_para_locale(Some(&crate::locale_sistema_do_processo()))
    }

    #[test]
    fn rotulo_acao_segue_locale_pt_en_outros_e_ausente() {
        assert_eq!(rotulo_acao_para_locale(Some("pt-BR")), "Mostrar");
        assert_eq!(rotulo_acao_para_locale(Some("PT")), "Mostrar");
        assert_eq!(rotulo_acao_para_locale(Some("en-US")), "Show");
        assert_eq!(rotulo_acao_para_locale(Some("fr-FR")), "Show");
        assert_eq!(rotulo_acao_para_locale(Some("")), "Show");
        assert_eq!(rotulo_acao_para_locale(None), "Show");
    }

    #[test]
    fn pedido_em_ptbr_e_enus_leva_rotulo_localizado() {
        let pt = montar_pedido_com_locale("Summa", "corpo", Some("pt-BR"));
        assert_eq!(pt.appname, "Summa");
        assert_eq!(pt.summary, "Summa");
        assert_eq!(pt.body, "corpo");
        assert_eq!(pt.acao, "Mostrar");
        let en = montar_pedido_com_locale("Summa", "corpo", Some("en-US"));
        assert_eq!(en.appname, "Summa");
        assert_eq!(en.summary, "Summa");
        assert_eq!(en.body, "corpo");
        assert_eq!(en.acao, "Show");
    }

    #[test]
    fn argumentos_do_builder_usam_default_e_rotulo_nao_vazio() {
        let pedido = montar_pedido_com_locale("Summa", "corpo", Some("en-US"));
        let argumentos = argumentos_notify_rust(&pedido);
        assert_eq!(argumentos.appname, "Summa");
        assert_eq!(argumentos.summary, "Summa");
        assert_eq!(argumentos.body, "corpo");
        assert_eq!(argumentos.acao_identificador, "default");
        assert_eq!(argumentos.acao_rotulo, "Show");
        assert!(!argumentos.acao_rotulo.is_empty(), "o rótulo vazio não passa despercebido");
    }

    #[test]
    fn entrega_direta_monta_appname_summa_titulo_corpo_e_acao_localizada() {
        let fake = FakeViaNotificacao::aceitando();
        let mostrou = entregar_notificacao(&fake, "Summa", "Resumo da matéria pronto para revisar.")
            .expect("entrega não devolve erro ao renderer");
        assert!(mostrou);
        let pedido = fake.recebido.borrow().clone().expect("fake recebeu o pedido");
        assert_eq!(pedido.appname, "Summa");
        assert_eq!(pedido.summary, "Summa");
        assert_eq!(pedido.body, "Resumo da matéria pronto para revisar.");
        assert_eq!(pedido.acao, rotulo_do_ambiente());
        assert!(!pedido.acao.is_empty());
    }

    #[test]
    fn recusa_da_via_vira_false_sem_erro_ao_renderer() {
        let fake = FakeViaNotificacao::recusando("servidor ausente");
        let mostrou = entregar_notificacao(&fake, "Summa", "corpo").expect("recusa vira false, não erro");
        assert!(!mostrou);
        let pedido = fake.recebido.borrow().clone().expect("fake recebeu o pedido");
        assert_eq!(pedido.appname, "Summa");
        assert_eq!(pedido.summary, "Summa");
        assert_eq!(pedido.body, "corpo");
        assert_eq!(pedido.acao, rotulo_do_ambiente());
    }
}
