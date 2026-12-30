//! Atualização segura (C2): anti-rollback + dupla confirmação nativa.
//!
//! Espelho fiel de `update-host.cjs:32-38,118-127,276-294,351-364,376`,
//! `updater-core.cjs:39-54` e `src/locales/{pt-BR,en}.json` da 1.5.3.
//! Módulo puro: sem Tauri e sem `confirmacao_nativa.rs`; recebe `ConfirmarFn`
//! e devolve a decisão tipada para o host só baixar/instalar após o "sim".
//! Textos interpolados exatamente como nos locales da 1.5.3, sem sanitização.

use std::sync::atomic::{AtomicBool, Ordering};

static INSTALANDO: AtomicBool = AtomicBool::new(false);

/// Uma instalação por vez; a vez volta quando o valor sai de escopo, também em erro.
#[cfg_attr(not(feature = "atualizador"), allow(dead_code))]
pub struct VezDeInstalar(());

#[cfg_attr(not(feature = "atualizador"), allow(dead_code))]
impl VezDeInstalar {
    pub fn tomar() -> Option<Self> {
        (!INSTALANDO.swap(true, Ordering::SeqCst)).then_some(Self(()))
    }
}

impl Drop for VezDeInstalar {
    fn drop(&mut self) {
        INSTALANDO.store(false, Ordering::SeqCst);
    }
}

/// `semverParse` fiel (`updater-core.cjs:42-45`): só `X.Y.Z` (com `v` opcional)
/// com três componentes numéricos ASCII; prerelease, build, sufixo ou forma
/// incompleta não parseiam. Componente acima de `u64` é recusado (fail-closed).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SemverEstrito {
    pub major: u64,
    pub minor: u64,
    pub patch: u64,
}

/// `semverParse` fiel: `String(value || '').trim()` no conjunto ECMAScript,
/// `v` opcional minúsculo, exatamente três grupos `\d+` separados por ponto.
pub fn semver_parse(valor: &str) -> Option<SemverEstrito> {
    let texto = trim_js(valor);
    let texto = texto.strip_prefix('v').unwrap_or(texto);
    let mut partes = texto.split('.');
    let major = numero_estrito(partes.next()?)?;
    let minor = numero_estrito(partes.next()?)?;
    let patch = numero_estrito(partes.next()?)?;
    if partes.next().is_some() { return None; }
    Some(SemverEstrito { major, minor, patch })
}

/// `String.prototype.trim` do ECMAScript: `\t..\r`, `U+0020`, `U+00A0`,
/// `U+1680`, `U+2000..=U+200A`, `U+2028`, `U+2029`, `U+202F`, `U+205F`,
/// `U+3000` e `U+FEFF`; não inclui `U+0085`.
fn trim_js(valor: &str) -> &str {
    valor.trim_matches(espaco_js)
}

fn espaco_js(c: char) -> bool {
    matches!(
        c,
        '\u{0009}'..='\u{000D}'
            | ' '
            | '\u{00A0}'
            | '\u{1680}'
            | '\u{2000}'..='\u{200A}'
            | '\u{2028}'
            | '\u{2029}'
            | '\u{202F}'
            | '\u{205F}'
            | '\u{3000}'
            | '\u{FEFF}'
    )
}

fn numero_estrito(parte: &str) -> Option<u64> {
    if parte.is_empty() || !parte.bytes().all(|b| b.is_ascii_digit()) { return None; }
    parte.parse::<u64>().ok()
}

/// `semverCompare` fiel (`updater-core.cjs:46-51`): `-1`/`0`/`1`; qualquer
/// lado inválido devolve `0`, como o `!left || !right` de lá.
pub fn semver_compare(a: &str, b: &str) -> i8 {
    let (Some(esq), Some(dir)) = (semver_parse(a), semver_parse(b)) else { return 0; };
    let esq = (esq.major, esq.minor, esq.patch);
    let dir = (dir.major, dir.minor, dir.patch);
    if esq == dir { 0 } else if esq < dir { -1 } else { 1 }
}

/// `isNewer` fiel (`updater-core.cjs:52-54`): ambos válidos e compare > 0.
pub fn is_newer(target: &str, installed: &str) -> bool {
    semver_parse(target).is_some() && semver_parse(installed).is_some() && semver_compare(target, installed) > 0
}

/// Textos já resolvidos no host para o diálogo nativo (`confirmDestructive`).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct TextosConfirmacao {
    pub titulo: &'static str,
    pub detalhe: String,
    pub confirmar: &'static str,
    pub cancelar: &'static str,
}

/// `update.applyNative.*` + `common.cancel` (pt-BR/en, 1.5.3).
pub fn textos_aplicacao(idioma: &str, current: &str, target: &str) -> TextosConfirmacao {
    if idioma == "en" {
        TextosConfirmacao { titulo: "Apply the update?", detalhe: format!("Summa {current} will close and reopen as version {target}."), confirmar: "Update and restart", cancelar: "Cancel" }
    } else {
        TextosConfirmacao { titulo: "Aplicar a atualização?", detalhe: format!("A Summa {current} vai fechar e reabrir na versão {target}."), confirmar: "Atualizar e reiniciar", cancelar: "Cancelar" }
    }
}

/// `update.restartNative.*` + `common.cancel` (pt-BR/en, 1.5.3).
pub fn textos_reinicio(idioma: &str, target: &str) -> TextosConfirmacao {
    if idioma == "en" {
        TextosConfirmacao { titulo: "Restart into the new version?", detalhe: format!("Summa will close and reopen as version {target}."), confirmar: "Restart now", cancelar: "Cancel" }
    } else {
        TextosConfirmacao { titulo: "Reiniciar na versão nova?", detalhe: format!("A Summa vai fechar e reabrir na versão {target}."), confirmar: "Reiniciar agora", cancelar: "Cancelar" }
    }
}

/// `err.update.notNewer` fiel (`update-host.cjs:357`), com os valores
/// interpolados exatamente como na 1.5.3.
pub fn erro_nao_mais_nova(idioma: &str, announced: &str, installed: &str) -> String {
    if idioma == "en" {
        format!("The known version (v{announced}) is not newer than the installed one (v{installed}). Update refused.")
    } else {
        format!("A versão conhecida (v{announced}) não é mais nova que a instalada (v{installed}). Atualização recusada.")
    }
}

/// Trava de diálogo único (`confirmNativoAberto`, `update-host.cjs:32-38`):
/// segunda chamada concorrente volta `false` (recusa, não erro); `Drop` solta.
#[derive(Debug)]
pub struct TravaDialogo {
    aberta: AtomicBool,
}

impl TravaDialogo {
    pub const fn nova() -> Self { Self { aberta: AtomicBool::new(false) } }

    pub fn tentar_abrir(&self) -> Option<GuardaDialogo<'_>> {
        self.aberta.compare_exchange(false, true, Ordering::Acquire, Ordering::Relaxed).ok().map(|_| GuardaDialogo { trava: self })
    }

    pub fn aberta(&self) -> bool { self.aberta.load(Ordering::Acquire) }
}

#[derive(Debug)]
pub struct GuardaDialogo<'a> {
    trava: &'a TravaDialogo,
}

impl Drop for GuardaDialogo<'_> {
    fn drop(&mut self) { self.trava.aberta.store(false, Ordering::Release); }
}

static TRAVA_DIALOGO: TravaDialogo = TravaDialogo::nova();

/// Trava a confirmação na instância de `TravaDialogo` dada e chama o
/// `confirmar` injetado; se já há diálogo aberto, devolve `false` sem chamar.
pub fn confirmar_com_trava(trava: &TravaDialogo, confirmar: &dyn ConfirmarFn, textos: &TextosConfirmacao) -> bool {
    let Some(_guarda) = trava.tentar_abrir() else { return false; };
    confirmar.confirmar(textos)
}

/// A confirmação injetada (`confirmUpdate` fiel). `false` cobre cancelar,
/// fechar/Esc e erro do diálogo (fail-closed: nunca confirma por exceção).
pub trait ConfirmarFn: Send + Sync {
    fn confirmar(&self, textos: &TextosConfirmacao) -> bool;
}

impl<F> ConfirmarFn for F
where
    F: Fn(&TextosConfirmacao) -> bool + Send + Sync,
{
    fn confirmar(&self, textos: &TextosConfirmacao) -> bool { self(textos) }
}

/// Decisão da primeira confirmação (`update-host.cjs:353-364,376`): só
/// `Aplicar` autoriza baixar/instalar; `Ocupado` reproduz o `{ok:false}` da
/// checagem de ocupado (`update-host.cjs:362`), sem diálogo.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum DecisaoAplicacao {
    Aplicar { versao: String },
    Cancelado,
    Ocupado,
}

/// Decisão da segunda confirmação (`update-host.cjs:276-294`): `Cancelado`
/// não reinicia e mantém o pendente/`UpdateStaged` no host; o host só consome
/// o pendente em `Reiniciar`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum DecisaoReinicio {
    Reiniciar { versao: String },
    Cancelado,
}

/// Recusa nomeada de `reiniciar_atualizacao` sem pendente (`lib.rs:2145-2149`).
pub const ERRO_SEM_PENDENTE: &str = "reiniciar_atualizacao: recebido pedido; esperado instalação concluída aguardando reinício (instale pelo Atualizar e reiniciar do Sobre).";

/// Ordem exata fiel (`update-host.cjs:351-364`): pré-condição do host é
/// `target` presente (o `noneKnown` de `update-host.cjs:351-352` acontece
/// antes; sem target o host devolve `err.update.noneKnown`), depois
/// anti-rollback, checagem de ocupado (`download`/`staged`/`applying`),
/// confirmação nativa e só então `Aplicar`. Cancelar ou segunda confirmação
/// concorrente devolve `Cancelado`, sem baixar nada; ocupado devolve
/// `Ocupado` (`{ok:false}`), sem diálogo nem download.
pub fn decidir_aplicacao(idioma: &str, installed: &str, target: &str, ocupado: bool, confirmar: &dyn ConfirmarFn) -> Result<DecisaoAplicacao, String> {
    decidir_aplicacao_com_trava(idioma, installed, target, ocupado, confirmar, &TRAVA_DIALOGO)
}

/// Mesma decisão com a trava de diálogo injetada (testável por fluxo).
/// `ocupado` reproduz `download || staged || updateProgress?.status === 'applying'`
/// (`update-host.cjs:121-123,362`).
pub fn decidir_aplicacao_com_trava(idioma: &str, installed: &str, target: &str, ocupado: bool, confirmar: &dyn ConfirmarFn, trava: &TravaDialogo) -> Result<DecisaoAplicacao, String> {
    if !is_newer(target, installed) { return Err(erro_nao_mais_nova(idioma, target, installed)); }
    if ocupado { return Ok(DecisaoAplicacao::Ocupado); }
    let textos = textos_aplicacao(idioma, installed, target);
    if !confirmar_com_trava(trava, confirmar, &textos) { return Ok(DecisaoAplicacao::Cancelado); }
    Ok(DecisaoAplicacao::Aplicar { versao: target.to_string() })
}

/// Ordem exata fiel (`update-host.cjs:276-294`): `pendente` é
/// `Some(staged.target)` somente quando o host tem `staged` com
/// `staged.state.$ === "UpdateStaged"` (`update-host.cjs:122-123,277`);
/// caso contrário `None` recusa nomeado antes do diálogo. É a única fonte
/// para o erro, os textos e `Reiniciar { versao }`. Cancelar devolve
/// `Cancelado` sem consumir o pendente; o host só o consome em `Reiniciar`.
pub fn decidir_reinicio(idioma: &str, pendente: Option<&str>, confirmar: &dyn ConfirmarFn) -> Result<DecisaoReinicio, String> {
    decidir_reinicio_com_trava(idioma, pendente, confirmar, &TRAVA_DIALOGO)
}

/// Mesma decisão com a trava de diálogo injetada (testável por fluxo).
pub fn decidir_reinicio_com_trava(idioma: &str, pendente: Option<&str>, confirmar: &dyn ConfirmarFn, trava: &TravaDialogo) -> Result<DecisaoReinicio, String> {
    let Some(target) = pendente else { return Err(ERRO_SEM_PENDENTE.to_string()); };
    let textos = textos_reinicio(idioma, target);
    if !confirmar_com_trava(trava, confirmar, &textos) { return Ok(DecisaoReinicio::Cancelado); }
    Ok(DecisaoReinicio::Reiniciar { versao: target.to_string() })
}

#[cfg(test)]
mod testes {
    use super::*;
    use std::sync::atomic::AtomicUsize;
    use std::sync::{Arc, Barrier, Mutex};

    /// Fake do `updater.check()`/`latest.json`: `Update` sintético com versão controlada.
    struct FakeUpdaterCheck {
        versao: Option<String>,
    }

    impl FakeUpdaterCheck {
        fn novo(versao: &str) -> Self { Self { versao: Some(versao.to_string()) } }
        fn verificar(&self) -> Option<&str> { self.versao.as_deref() }
    }

    /// Fake do `download_and_install`: conta chamadas e bytes.
    #[derive(Default)]
    struct FakeDownloadContado {
        chamadas: AtomicUsize,
        bytes: AtomicUsize,
    }

    impl FakeDownloadContado {
        fn baixar(&self, bytes: usize) {
            self.chamadas.fetch_add(1, Ordering::SeqCst);
            self.bytes.fetch_add(bytes, Ordering::SeqCst);
        }
        fn chamadas(&self) -> usize { self.chamadas.load(Ordering::SeqCst) }
        fn bytes(&self) -> usize { self.bytes.load(Ordering::SeqCst) }
    }

    /// Fluxo do host: pré-condição `target` presente no cache (o
    /// `noneKnown` de `update-host.cjs:351-352` vem antes desta decisão); só
    /// baixa/instala com decisão `Aplicar`.
    fn aplicar(idioma: &str, instalada: &str, check: &FakeUpdaterCheck, download: &FakeDownloadContado, ocupado: bool, confirmar: &dyn ConfirmarFn) -> Result<DecisaoAplicacao, String> {
        let alvo = check.verificar().expect("fake latest.json anunciado");
        let decisao = decidir_aplicacao_com_trava(idioma, instalada, alvo, ocupado, confirmar, &TravaDialogo::nova())?;
        if matches!(&decisao, DecisaoAplicacao::Aplicar { .. }) { download.baixar(4096); }
        Ok(decisao)
    }

    #[test]
    fn uma_instalacao_por_vez() {
        let vez = VezDeInstalar::tomar().expect("livre");
        assert!(VezDeInstalar::tomar().is_none());
        drop(vez);
        assert!(VezDeInstalar::tomar().is_some());
    }

    #[test]
    fn c2_versao_anunciada_menor_que_instalada_recusada_antes_do_download() {
        let check = FakeUpdaterCheck::novo("1.0.0");
        let download = FakeDownloadContado::default();
        let confirmou = AtomicUsize::new(0);
        let confirmar = |_: &TextosConfirmacao| -> bool { confirmou.fetch_add(1, Ordering::SeqCst); true };
        let erro = aplicar("pt-BR", "1.2.0", &check, &download, false, &confirmar).unwrap_err();
        assert_eq!(erro, "A versão conhecida (v1.0.0) não é mais nova que a instalada (v1.2.0). Atualização recusada.");
        assert_eq!(confirmou.load(Ordering::SeqCst), 0, "recusa antes do diálogo");
        assert_eq!((download.chamadas(), download.bytes()), (0, 0), "zero bytes baixados");
        let erro = decidir_aplicacao("en", "1.2.0", "1.2.0", false, &confirmar).unwrap_err();
        assert_eq!(erro, "The known version (v1.2.0) is not newer than the installed one (v1.2.0). Update refused.");
        assert_eq!(confirmou.load(Ordering::SeqCst), 0, "igual também não confirma");
    }

    #[test]
    fn c2_versao_malformada_nao_e_newer() {
        for anunciada in ["1.2", "abc", "1.2.3.4", "1.2.3-rc.1", "1.2.3+meta", "v1.2", "", "1..3", "  ", "a1.2.3", "1.2.x", "1.2.3\u{0085}"] {
            assert!(semver_parse(anunciada).is_none(), "{anunciada:?} não parseia");
            assert!(!is_newer(anunciada, "1.0.0"), "{anunciada:?} não é newer");
        }
        assert!(!is_newer("1.2.3", "1.2"));
        assert!(!is_newer("1.2.3", "1.2.3-rc.1"));
        let confirmar = |_: &TextosConfirmacao| -> bool { panic!("malformada não abre diálogo") };
        for anunciada in ["1.2", "abc", "1.2.3.4", "1.2.3-rc.1"] {
            let download = FakeDownloadContado::default();
            let check = FakeUpdaterCheck::novo(anunciada);
            let erro = aplicar("pt-BR", "1.2.0", &check, &download, false, &confirmar).unwrap_err();
            assert!(erro.contains(&format!("v{anunciada}")) && erro.contains("não é mais nova"), "{erro}");
            assert_eq!(download.chamadas(), 0);
        }
    }

    #[test]
    fn c2_apply_cancelado_nao_baixa_nem_instala() {
        let check = FakeUpdaterCheck::novo("1.3.4");
        let download = FakeDownloadContado::default();
        let vistos = Mutex::new(Vec::new());
        let cancelar = |textos: &TextosConfirmacao| -> bool { vistos.lock().unwrap().push(textos.clone()); false };
        let decisao = aplicar("pt-BR", "1.0.0", &check, &download, false, &cancelar).unwrap();
        assert_eq!(decisao, DecisaoAplicacao::Cancelado);
        assert_eq!((download.chamadas(), download.bytes()), (0, 0), "cancelar não baixa nem instala");
        {
            let vistos = vistos.lock().unwrap();
            assert_eq!(vistos.len(), 1);
            assert_eq!(vistos[0], textos_aplicacao("pt-BR", "1.0.0", "1.3.4"));
            assert_eq!(vistos[0].titulo, "Aplicar a atualização?");
            assert_eq!(vistos[0].detalhe, "A Summa 1.0.0 vai fechar e reabrir na versão 1.3.4.");
            assert_eq!((vistos[0].confirmar, vistos[0].cancelar), ("Atualizar e reiniciar", "Cancelar"));
        }
        let confirmar = |_: &TextosConfirmacao| -> bool { true };
        let decisao = aplicar("pt-BR", "1.0.0", &check, &download, false, &confirmar).unwrap();
        assert_eq!(decisao, DecisaoAplicacao::Aplicar { versao: "1.3.4".to_string() });
        assert_eq!((download.chamadas(), download.bytes()), (1, 4096));
        let en = textos_aplicacao("en", "1.0.0", "1.3.4");
        assert_eq!(en.titulo, "Apply the update?");
        assert_eq!(en.detalhe, "Summa 1.0.0 will close and reopen as version 1.3.4.");
        assert_eq!((en.confirmar, en.cancelar), ("Update and restart", "Cancel"));
    }

    #[test]
    fn c2_restart_cancelado_mantem_pendente() {
        let trava = TravaDialogo::nova();
        let mut pendente = Some("1.3.4".to_string());
        let vistos = Mutex::new(Vec::new());
        let cancelar = |textos: &TextosConfirmacao| -> bool { vistos.lock().unwrap().push(textos.clone()); false };
        let decisao = decidir_reinicio_com_trava("pt-BR", pendente.as_deref(), &cancelar, &trava).unwrap();
        assert_eq!(decisao, DecisaoReinicio::Cancelado);
        assert_eq!(pendente.as_deref(), Some("1.3.4"), "cancelar mantém o pendente");
        {
            let vistos = vistos.lock().unwrap();
            assert_eq!(vistos.len(), 1);
            assert_eq!(vistos[0].titulo, "Reiniciar na versão nova?");
            assert_eq!(vistos[0].detalhe, "A Summa vai fechar e reabrir na versão 1.3.4.");
            assert_eq!((vistos[0].confirmar, vistos[0].cancelar), ("Reiniciar agora", "Cancelar"));
        }
        let confirmar = |_: &TextosConfirmacao| -> bool { true };
        let decisao = decidir_reinicio_com_trava("pt-BR", pendente.as_deref(), &confirmar, &trava).unwrap();
        assert_eq!(decisao, DecisaoReinicio::Reiniciar { versao: "1.3.4".to_string() });
        if matches!(&decisao, DecisaoReinicio::Reiniciar { .. }) { pendente = None; }
        assert_eq!(pendente, None, "host só consome o pendente em Reiniciar");
        let en = textos_reinicio("en", "1.3.4");
        assert_eq!(en.titulo, "Restart into the new version?");
        assert_eq!(en.detalhe, "Summa will close and reopen as version 1.3.4.");
        assert_eq!((en.confirmar, en.cancelar), ("Restart now", "Cancel"));
    }

    #[test]
    fn c2_restart_sem_pendente_recusa_nomeada() {
        let chamou = AtomicUsize::new(0);
        let confirmar = |_: &TextosConfirmacao| -> bool { chamou.fetch_add(1, Ordering::SeqCst); true };
        let erro = decidir_reinicio("pt-BR", None, &confirmar).unwrap_err();
        assert_eq!(erro, "reiniciar_atualizacao: recebido pedido; esperado instalação concluída aguardando reinício (instale pelo Atualizar e reiniciar do Sobre).");
        assert_eq!(erro, ERRO_SEM_PENDENTE);
        assert!(erro.starts_with("reiniciar_atualizacao:"), "recusa nomeada");
        assert_eq!(chamou.load(Ordering::SeqCst), 0, "sem pendente nem abre diálogo");
    }

    #[test]
    fn c2_segunda_confirmacao_concorrente_recusada() {
        let trava = Arc::new(TravaDialogo::nova());
        let aberto = Arc::new(Barrier::new(2));
        let liberar = Arc::new(Barrier::new(2));
        let primeira_chamadas = Arc::new(AtomicUsize::new(0));
        let segunda_chamadas = Arc::new(AtomicUsize::new(0));
        let primeiro = {
            let (trava, aberto, liberar, chamadas) = (Arc::clone(&trava), Arc::clone(&aberto), Arc::clone(&liberar), Arc::clone(&primeira_chamadas));
            std::thread::spawn(move || {
                let confirmar = move |_: &TextosConfirmacao| -> bool { chamadas.fetch_add(1, Ordering::SeqCst); aberto.wait(); liberar.wait(); true };
                decidir_aplicacao_com_trava("pt-BR", "1.0.0", "1.3.4", false, &confirmar, &trava)
            })
        };
        aberto.wait();
        let trava_aberta = trava.aberta();
        let confirmar_segundo = |_: &TextosConfirmacao| -> bool { segunda_chamadas.fetch_add(1, Ordering::SeqCst); true };
        let segunda = decidir_reinicio_com_trava("pt-BR", Some("1.3.4"), &confirmar_segundo, &trava);
        liberar.wait();
        let primeiro = primeiro.join().expect("thread do primeiro diálogo");
        assert!(trava_aberta, "primeiro diálogo aberto durante a segunda tentativa");
        assert_eq!(primeiro.expect("aplicação confirmada"), DecisaoAplicacao::Aplicar { versao: "1.3.4".to_string() });
        assert_eq!(segunda.expect("segunda volta como recusa, não erro"), DecisaoReinicio::Cancelado);
        assert_eq!(primeira_chamadas.load(Ordering::SeqCst), 1);
        assert_eq!(segunda_chamadas.load(Ordering::SeqCst), 0, "segundo diálogo nem abriu");
        assert!(!trava.aberta(), "trava liberada no fim");
    }

    #[test]
    fn c2_is_newer_semver_estrito() {
        assert_eq!(semver_parse("v1.10.2"), Some(SemverEstrito { major: 1, minor: 10, patch: 2 }));
        assert_eq!(semver_parse(" 1.2.3\t"), Some(SemverEstrito { major: 1, minor: 2, patch: 3 }));
        assert_eq!(semver_parse("\u{FEFF}1.2.3"), Some(SemverEstrito { major: 1, minor: 2, patch: 3 }));
        assert_eq!(semver_parse("01.002.0003"), Some(SemverEstrito { major: 1, minor: 2, patch: 3 }));
        assert_eq!(semver_parse("a1.2.3"), None);
        assert_eq!(semver_parse("1.2.x"), None);
        assert_eq!(semver_parse("1.2.3\u{0085}"), None, "U+0085 não é whitespace ECMAScript");
        let casos = [
            ("1.10.0", "1.9.9", true), ("v1.2.4", "1.2.3", true), ("2.0.0", "1.99.99", true),
            ("1.2.3", "1.2.3", false), ("1.2.2", "1.2.3", false), ("1.9.9", "1.10.0", false),
            ("1.2.3-rc.1", "1.2.2", false), ("1.2.3+meta", "1.2.2", false), ("1.2.3-rc.1+meta", "1.2.2", false),
            ("1.2", "1.1.9", false), ("1.2.3.4", "1.2.3", false), ("abc", "0.0.0", false),
            ("", "0.0.0", false), ("v", "0.0.0", false), ("V1.2.3", "1.2.2", false),
            ("1.2.3 ", "1.2.3", false), ("  v1.2.3\n", "1.2.2", true),
            ("a1.2.3", "1.2.2", false), ("1.2.x", "1.2.2", false),
            ("1.2.3\u{0085}", "1.2.2", false), ("\u{FEFF}1.2.3", "1.2.2", true),
        ];
        for (latest, current, esperado) in casos {
            assert_eq!(is_newer(latest, current), esperado, "isNewer({latest:?}, {current:?})");
        }
        assert_eq!(semver_compare("1.10.0", "1.9.9"), 1);
        assert_eq!(semver_compare("1.9.9", "1.10.0"), -1);
        assert_eq!(semver_compare("1.2.3", "v1.2.3"), 0);
        assert_eq!(semver_compare("1.2.3", "abc"), 0);
    }

    #[test]
    fn c2_trim_js_conjunto_ecmascript_exato() {
        let espacos = [
            '\u{0009}', '\u{000A}', '\u{000B}', '\u{000C}', '\u{000D}',
            ' ', '\u{00A0}', '\u{1680}',
            '\u{2000}', '\u{2001}', '\u{2002}', '\u{2003}', '\u{2004}', '\u{2005}',
            '\u{2006}', '\u{2007}', '\u{2008}', '\u{2009}', '\u{200A}',
            '\u{2028}', '\u{2029}', '\u{202F}', '\u{205F}', '\u{3000}', '\u{FEFF}',
        ];
        for c in espacos {
            let texto = format!("{c}1.2.3{c}");
            assert_eq!(trim_js(&texto), "1.2.3", "trim_js deve aparar U+{:04X}", c as u32);
        }
        let nel = "1.2.3\u{0085}";
        assert_eq!(trim_js(nel), nel, "U+0085 não é whitespace ECMAScript");
    }

    #[test]
    fn c2_anti_rollback_vence_ocupado_sem_dialogo() {
        let confirmou = AtomicUsize::new(0);
        let confirmar = |_: &TextosConfirmacao| -> bool { confirmou.fetch_add(1, Ordering::SeqCst); true };
        for (anunciada, instalada) in [("1.0.0", "1.2.0"), ("1.2.0", "1.2.0")] {
            let check = FakeUpdaterCheck::novo(anunciada);
            let download = FakeDownloadContado::default();
            let erro = aplicar("pt-BR", instalada, &check, &download, true, &confirmar).unwrap_err();
            assert_eq!(erro, format!("A versão conhecida (v{anunciada}) não é mais nova que a instalada (v{instalada}). Atualização recusada."));
            assert_eq!((download.chamadas(), download.bytes()), (0, 0));
        }
        assert_eq!(confirmou.load(Ordering::SeqCst), 0, "notNewer vence ocupado sem diálogo");
    }

    #[test]
    fn c2_ocupado_recusa_depois_do_anti_rollback_antes_do_dialogo() {
        let confirmou = AtomicUsize::new(0);
        let confirmar = |_: &TextosConfirmacao| -> bool { confirmou.fetch_add(1, Ordering::SeqCst); true };
        let check = FakeUpdaterCheck::novo("1.3.4");
        let download = FakeDownloadContado::default();
        let decisao = aplicar("pt-BR", "1.0.0", &check, &download, true, &confirmar).unwrap();
        assert_eq!(decisao, DecisaoAplicacao::Ocupado);
        assert_eq!(confirmou.load(Ordering::SeqCst), 0, "ocupado recusa antes de chamar ConfirmarFn");
        assert_eq!((download.chamadas(), download.bytes()), (0, 0), "ocupado não baixa nem instala");
    }
}
