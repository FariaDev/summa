use super::*;

fn hex((r, g, b): (u8, u8, u8)) -> String {
    format!("#{:02x}{:02x}{:02x}", r, g, b)
}

#[test]
fn fundo_e_escuro_so_no_tema_dark_e_claro_nos_demais_como_a_fiel() {
    /* O `--bg` de `style.css`; só 'dark' é escuro. */
    assert_eq!(hex(cor_de_fundo("dark")), "#161616");
    assert_eq!(hex(cor_de_fundo("light")), "#ffffff");
    assert_eq!(hex(cor_de_fundo("auto")), "#ffffff", "auto cai no claro como o literal fiel");
    assert_eq!(hex(cor_de_fundo("system")), "#ffffff");
    assert_eq!(hex(cor_de_fundo("roxo")), "#ffffff");
    assert_eq!(hex(cor_de_fundo("")), "#ffffff");
}

#[test]
fn variante_segue_o_tema_e_o_sistema_no_auto() {
    assert_eq!(variante_icone("light", true), VarianteIcone::Light);
    assert_eq!(variante_icone("dark", false), VarianteIcone::Dark);
    for auto in ["auto", "system"] {
        assert_eq!(variante_icone(auto, true), VarianteIcone::Dark);
        assert_eq!(variante_icone(auto, false), VarianteIcone::Light);
    }
    assert_eq!(variante_icone("roxo", true), VarianteIcone::Light);
}

#[test]
fn modo_tingido_ou_transparente_do_macos_e_os_dois_prefixos_da_fiel() {
    /* `app-icon-host.cjs:54-57`. */
    assert!(modo_tingido_icones("TintedLight"));
    assert!(modo_tingido_icones("TintedDark"));
    assert!(modo_tingido_icones("ClearLight"));
    assert!(modo_tingido_icones("ClearDark"));
    assert!(!modo_tingido_icones("Regular"));
    assert!(!modo_tingido_icones(""));
    assert!(!modo_tingido_icones("tintedLight"));
}

#[test]
fn no_macos_o_dock_troca_so_quando_a_variante_muda_e_o_escuro_restaura_o_pacote() {
    let mac = "darwin";
    let (acao, estado) = decisao_icone(mac, "light", false, "Regular", "", true);
    assert_eq!((acao, estado.as_str()), (AcaoIcone::AplicarNoDock(VarianteIcone::Light), "light"));
    let (acao, estado) = decisao_icone(mac, "light", false, "Regular", &estado, true);
    assert_eq!((acao, estado.as_str()), (AcaoIcone::Nenhuma, "light"), "mesma variante não repete");
    let (acao, estado) = decisao_icone(mac, "dark", false, "Regular", &estado, true);
    assert_eq!((acao, estado.as_str()), (AcaoIcone::RestaurarPacoteNoDock, "package"),
        "o escuro é o ícone do pacote: o Dock volta a ele");
    let (acao, estado) = decisao_icone(mac, "dark", false, "Regular", &estado, true);
    assert_eq!((acao, estado.as_str()), (AcaoIcone::Nenhuma, "package"));
}

#[test]
fn no_macos_comecar_no_pacote_nao_chama_o_dock_e_tingido_restaura_depois_de_png() {
    let mac = "macos";
    let (acao, estado) = decisao_icone(mac, "dark", false, "Regular", "", true);
    assert_eq!((acao, estado.as_str()), (AcaoIcone::Nenhuma, "package"),
        "começar no pacote não chama o Dock e marca package");
    let (_, estado) = decisao_icone(mac, "light", false, "Regular", &estado, true);
    let (acao, estado) = decisao_icone(mac, "light", false, "TintedLight", &estado, true);
    assert_eq!((acao, estado.as_str()), (AcaoIcone::RestaurarPacoteNoDock, "package"),
        "modo tingido depois de um PNG volta ao pacote");
    let (acao, estado) = decisao_icone(mac, "light", false, "ClearDark", &estado, true);
    assert_eq!((acao, estado.as_str()), (AcaoIcone::Nenhuma, "package"));
    let (acao, _) = decisao_icone(mac, "light", false, "Regular", &estado, true);
    assert_eq!(acao, AcaoIcone::AplicarNoDock(VarianteIcone::Light), "Regular volta a aplicar o PNG");
}

#[test]
fn no_windows_a_janela_recebe_o_png_256_e_o_modo_tingido_do_macos_nao_conta() {
    let win = "win32";
    let (acao, estado) = decisao_icone(win, "light", false, "TintedLight", "", true);
    assert_eq!((acao, estado.as_str()), (AcaoIcone::AplicarNaJanela(VarianteIcone::Light), "light"));
    let (acao, estado) = decisao_icone(win, "light", false, "TintedLight", &estado, true);
    assert_eq!((acao, estado.as_str()), (AcaoIcone::Nenhuma, "light"), "mesma variante não repete");
    let (acao, _) = decisao_icone(win, "auto", true, "Regular", &estado, true);
    assert_eq!(acao, AcaoIcone::AplicarNaJanela(VarianteIcone::Dark), "no Windows o escuro também aplica o PNG");
    let (acao, estado) = decisao_icone(win, "light", false, "Regular", "", false);
    assert_eq!((acao, estado.as_str()), (AcaoIcone::Nenhuma, ""), "sem janela viva não aplica nem marca");
}

#[test]
fn no_linux_o_save_nao_tem_efeito_como_o_apply_da_fiel() {
    for plataforma in ["linux", "freebsd", ""] {
        let (acao, estado) = decisao_icone(plataforma, "dark", false, "Regular", "", true);
        assert_eq!((acao, estado.as_str()), (AcaoIcone::Nenhuma, ""), "plataforma {plataforma:?}");
    }
}

#[test]
fn icone_inicial_espelha_startup_window_icon_da_fiel() {
    /* `desk/app-icon-host.cjs:23-30`: win32 -> mesa.ico; linux com a
       variante compacta presente -> summa-dark-256.png;
       linux sem ela e as demais plataformas -> mesa-1024.png. */
    assert_eq!(startup_icone("win32", true), IconeInicial::MesaIco);
    assert_eq!(startup_icone("win32", false), IconeInicial::MesaIco);
    assert_eq!(startup_icone("windows", true), IconeInicial::MesaIco);
    assert_eq!(startup_icone("linux", true), IconeInicial::SummaDark256);
    assert_eq!(startup_icone("linux", false), IconeInicial::Mesa1024);
    assert_eq!(startup_icone("darwin", true), IconeInicial::Mesa1024);
    assert_eq!(startup_icone("macos", true), IconeInicial::Mesa1024);
    assert_eq!(startup_icone("freebsd", true), IconeInicial::Mesa1024);
}

#[test]
fn tema_do_boot_segue_a_carga_saneada_e_o_tema_forcado() {
    assert_eq!(tema_do_boot(None, None), "auto");
    assert_eq!(tema_do_boot(Some("{lixo"), None), "auto");
    assert_eq!(tema_do_boot(Some(r#"{"theme":"roxo"}"#), None), "auto");
    assert_eq!(tema_do_boot(Some(r#"{"theme":"dark","accent":"violet"}"#), None), "dark");
    assert_eq!(tema_do_boot(Some(r#"{"theme":"dark"}"#), Some("claro")), "light");
    assert_eq!(tema_do_boot(Some(r#"{"theme":"light"}"#), Some("escuro")), "dark");
    assert_eq!(tema_do_boot(Some(r#"{"theme":"light"}"#), Some("roxo")), "light");
}

#[test]
fn auto_reaplica_o_icone_quando_o_tema_do_sistema_muda() {
    let (acao, estado) = decisao_icone("darwin", "auto", false, "Regular", "", true);
    assert_eq!(acao, AcaoIcone::AplicarNoDock(VarianteIcone::Light));
    let (acao, _) = decisao_icone("darwin", "auto", true, "Regular", &estado, true);
    assert_eq!(acao, AcaoIcone::RestaurarPacoteNoDock);
    let (acao, _) = decisao_icone("darwin", "light", true, "Regular", "light", true);
    assert_eq!(acao, AcaoIcone::Nenhuma, "tema fixo não muda com o tema do sistema");
}

#[test]
fn icones_do_pacote_embutidos_decodificam_como_startup_window_icon() {
    /* `desk/app-icon-host.cjs:23-30,83`: `mesa.ico` (Windows), a variante
       compacta `summa-dark-256.png` (Linux) e `mesa-1024.png`
       (fallback) são os três arquivos do `startupWindowIcon`. */
    let ico = decodificar_ico(MESA_ICO).expect("mesa.ico");
    assert_eq!((ico.largura, ico.altura), (256, 256), "maior entrada do mesa.ico");
    assert_eq!(ico.rgba.len(), 256 * 256 * 4);
    let compacto = decodificar_png(bytes_janela(VarianteIcone::Dark)).expect("compacto");
    assert_eq!((compacto.largura, compacto.altura), (256, 256));
    assert_eq!(ico.rgba, compacto.rgba, "a entrada 256 do mesa.ico é o PNG compacto da variante");
    let grande = decodificar_png(MESA_1024_PNG).expect("mesa-1024.png");
    assert_eq!((grande.largura, grande.altura), (1024, 1024));
    assert_eq!(grande.rgba.len(), 1024 * 1024 * 4);
}

#[test]
fn os_quatro_pngs_embutidos_decodificam_nas_dimensoes_das_variantes() {
    for variante in [VarianteIcone::Light, VarianteIcone::Dark] {
        let dock = decodificar_png(bytes_dock(variante)).expect("dock png");
        assert_eq!((dock.largura, dock.altura), (512, 512), "dock {}", variante.id());
        assert_eq!(dock.rgba.len(), 512 * 512 * 4);
        let janela = decodificar_png(bytes_janela(variante)).expect("256 png");
        assert_eq!((janela.largura, janela.altura), (256, 256), "janela {}", variante.id());
        assert_eq!(janela.rgba.len(), 256 * 256 * 4);
    }
}

#[test]
fn diagnostico_de_aparencia_so_sai_pelo_diag_gate_de_debug() {
    /* A 1.5.3 não tem log nesses pontos (ver RESULTADO-LOGS-DEBUG.md §2):
       todo diagnóstico de `aparencia.rs` passa pelo `diag!` de `lib.rs`, que
       só imprime com `SUMMA_NATIVO_DEBUG=1`. Sem a troca (eprintln! direto)
       este teste fica vermelho. */
    let fonte = include_str!("aparencia.rs");
    assert!(!fonte.contains("eprintln!"), "aparencia.rs não pode chamar eprintln! direto; use diag!");
    let diagnosticos = fonte.matches("diag!(").count();
    assert_eq!(diagnosticos, 10, "todos os diagnósticos de aparencia.rs passam por diag! ({diagnosticos})");
    assert!(include_str!("lib.rs").contains("macro_rules! diag"), "diag! é o gate único em lib.rs");
}

#[test]
fn tema_da_janela_segue_a_escolha_e_so_o_sistema_devolve_none() {
    assert_eq!(tema_da_janela("dark"), Some(tauri::Theme::Dark));
    assert_eq!(tema_da_janela("light"), Some(tauri::Theme::Light));
    assert_eq!(tema_da_janela("auto"), None);
    assert_eq!(tema_da_janela("system"), None);
}
