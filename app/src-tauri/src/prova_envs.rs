//! Fronteira única das costuras de prova por ambiente (S1-E/F).
//!
//! Cada acessor tem duas implementações: a positiva contém o literal da env;
//! a negativa retorna o valor inerte sem nomear a variável. Assim o release
//! sem feature não embute a costura nem pode ser desviado por ela. Em debug
//! as costuras seguem disponíveis para o fluxo local histórico; no release
//! do CI elas só existem com `--features prova-harness`.

macro_rules! costura_texto {
    ($nome:ident, $env:literal, $positivo:meta) => {
        #[cfg($positivo)]
        pub(crate) fn $nome() -> Option<String> {
            std::env::var($env).ok()
        }

        #[cfg(not($positivo))]
        pub(crate) fn $nome() -> Option<String> {
            None
        }
    };
}

macro_rules! costura_flag_um {
    ($nome:ident, $env:literal, $positivo:meta) => {
        #[cfg($positivo)]
        pub(crate) fn $nome() -> bool {
            std::env::var($env).as_deref() == Ok("1")
        }

        #[cfg(not($positivo))]
        pub(crate) fn $nome() -> bool {
            false
        }
    };
}

costura_texto!(casca_escolha, "SUMMA_NATIVO_CASCA_ESCOLHA", any(feature = "prova-dialogos", debug_assertions));
costura_texto!(casca_confirmar, "SUMMA_NATIVO_CASCA_CONFIRMAR", any(feature = "prova-dialogos", debug_assertions));
costura_flag_um!(casca_sem_abrir, "SUMMA_NATIVO_CASCA_SEM_ABRIR", any(feature = "prova-dialogos", debug_assertions));
costura_flag_um!(casca_log_sem_abrir, "SUMMA_NATIVO_CASCA_LOG_SEM_ABRIR", any(feature = "prova-dialogos", debug_assertions));

costura_flag_um!(sem_rede, "SUMMA_NATIVO_SEM_REDE", any(feature = "prova-motores", debug_assertions));
costura_flag_um!(sem_rede_zen, "SUMMA_NATIVO_SEM_REDE", any(feature = "prova-motores", feature = "prova-zen", debug_assertions));
costura_flag_um!(tutor_fake, "SUMMA_NATIVO_TUTOR_FAKE", any(feature = "prova-motores", debug_assertions));
costura_texto!(fake_opencode, "SUMMA_NATIVO_FAKE_OPENCODE", any(feature = "prova-motores", debug_assertions));
costura_texto!(zen_prova, "SUMMA_NATIVO_ZEN_PROVA", feature = "prova-zen");
costura_texto!(arxiv_base, "SUMMA_NATIVO_ARXIV_BASE", any(feature = "prova-motores", debug_assertions));
costura_texto!(ggb_pack, "SUMMA_NATIVO_GGB_PACK", any(feature = "prova-motores", debug_assertions));
costura_texto!(ggb_comando, "SUMMA_NATIVO_GGB_COMANDO", any(feature = "prova-motores", debug_assertions));

costura_texto!(lado_prova, "SUMMA_NATIVO_LADO_PROVA", any(feature = "prova-sondas", feature = "prova-phone", debug_assertions));
costura_texto!(storage_prova, "SUMMA_NATIVO_STORAGE_PROVA", any(feature = "prova-sondas", debug_assertions));
costura_texto!(relogio_prova, "SUMMA_NATIVO_RELOGIO_PROVA", any(feature = "prova-relogio", debug_assertions));
costura_texto!(autoteste_caderno, "SUMMA_NATIVO_AUTOTESTE_CADERNO", any(feature = "prova-sondas", debug_assertions));
costura_flag_um!(debug, "SUMMA_NATIVO_DEBUG", any(feature = "prova-sondas", debug_assertions));
costura_flag_um!(rolar, "SUMMA_NATIVO_ROLAR", any(feature = "prova-sondas", debug_assertions));
costura_flag_um!(casca_rolar, "SUMMA_NATIVO_CASCA_ROLAR", any(feature = "prova-sondas", debug_assertions));
costura_flag_um!(casca_midia_sem_abrir, "SUMMA_NATIVO_CASCA_MIDIA_SEM_ABRIR", any(feature = "prova-sondas", debug_assertions));

costura_texto!(casca_pdf, "SUMMA_NATIVO_CASCA_PDF", any(feature = "prova-boot", debug_assertions));
costura_texto!(tema, "SUMMA_NATIVO_TEMA", any(feature = "prova-boot", debug_assertions));
costura_texto!(captura_aba, "SUMMA_NATIVO_CAPTURA_ABA", any(feature = "prova-boot", debug_assertions));
costura_texto!(ir_impressa, "SUMMA_NATIVO_IR_IMPRESSA", any(feature = "prova-boot", debug_assertions));
costura_texto!(buscar, "SUMMA_NATIVO_BUSCAR", any(feature = "prova-boot", debug_assertions));
costura_flag_um!(atualizador, "SUMMA_NATIVO_ATUALIZADOR", any(feature = "prova-boot", debug_assertions));
costura_flag_um!(atualizar_instalar, "SUMMA_NATIVO_ATUALIZAR_INSTALAR", any(feature = "prova-boot", debug_assertions));
costura_texto!(casca_virgem, "SUMMA_NATIVO_CASCA_VIRGEM", any(feature = "prova-boot", debug_assertions));
costura_flag_um!(casca_livre, "SUMMA_NATIVO_CASCA_LIVRE", any(feature = "prova-boot", debug_assertions));
costura_texto!(casca_real, "SUMMA_NATIVO_CASCA", any(feature = "prova-boot", debug_assertions));

costura_texto!(captura_fixture, "SUMMA_NATIVO_CAPTURA_FIXTURE", any(feature = "prova-dispositivo", debug_assertions));
costura_flag_um!(conferir_trace, "SUMMA_NATIVO_CONFERIR_TRACE", any(feature = "prova-dispositivo", debug_assertions));
costura_flag_um!(notificar_forcar, "SUMMA_NATIVO_NOTIFICAR_FORCAR", any(feature = "prova-dispositivo", debug_assertions));
costura_texto!(notificar_prova, "SUMMA_NATIVO_NOTIFICAR_PROVA", any(feature = "prova-dispositivo", debug_assertions));
costura_texto!(phone_host, "SUMMA_NATIVO_PHONE_HOST", any(feature = "prova-phone", debug_assertions));

#[cfg(test)]
pub(crate) static TRAVA_ENV_TESTES: std::sync::Mutex<()> = std::sync::Mutex::new(());

#[cfg(test)]
mod testes {
    use super::*;

    fn com_envs(pares: &[(&str, &str)], prova: impl FnOnce()) {
        let _trava = TRAVA_ENV_TESTES.lock().unwrap_or_else(|e| e.into_inner());
        let anteriores: Vec<_> = pares.iter().map(|(nome, _)| (*nome, std::env::var_os(nome))).collect();
        for (nome, valor) in pares {
            std::env::set_var(nome, valor);
        }
        prova();
        for (nome, anterior) in anteriores {
            match anterior {
                Some(valor) => std::env::set_var(nome, valor),
                None => std::env::remove_var(nome),
            }
        }
    }

    #[cfg(any(feature = "prova-dialogos", debug_assertions))]
    #[test]
    fn dialogos_positivos_leem_as_envs() {
        com_envs(&[
            ("SUMMA_NATIVO_CASCA_ESCOLHA", "escolha"),
            ("SUMMA_NATIVO_CASCA_CONFIRMAR", "sim"),
            ("SUMMA_NATIVO_CASCA_SEM_ABRIR", "1"),
            ("SUMMA_NATIVO_CASCA_LOG_SEM_ABRIR", "1"),
        ], || {
            assert_eq!(casca_escolha().as_deref(), Some("escolha"));
            assert_eq!(casca_confirmar().as_deref(), Some("sim"));
            assert!(casca_sem_abrir());
            assert!(casca_log_sem_abrir());
        });
    }

    #[cfg(not(any(feature = "prova-dialogos", debug_assertions)))]
    #[test]
    fn dialogos_negativos_ficam_inertes() {
        com_envs(&[
            ("SUMMA_NATIVO_CASCA_ESCOLHA", "escolha"),
            ("SUMMA_NATIVO_CASCA_CONFIRMAR", "sim"),
            ("SUMMA_NATIVO_CASCA_SEM_ABRIR", "1"),
            ("SUMMA_NATIVO_CASCA_LOG_SEM_ABRIR", "1"),
        ], || {
            assert_eq!(casca_escolha(), None);
            assert_eq!(casca_confirmar(), None);
            assert!(!casca_sem_abrir());
            assert!(!casca_log_sem_abrir());
        });
    }

    #[cfg(any(feature = "prova-motores", debug_assertions))]
    #[test]
    fn motores_positivos_leem_as_envs() {
        com_envs(&[
            ("SUMMA_NATIVO_SEM_REDE", "1"),
            ("SUMMA_NATIVO_TUTOR_FAKE", "1"),
            ("SUMMA_NATIVO_FAKE_OPENCODE", "fake"),
            ("SUMMA_NATIVO_ARXIV_BASE", "base"),
            ("SUMMA_NATIVO_GGB_PACK", "pack"),
            ("SUMMA_NATIVO_GGB_COMANDO", "comando"),
        ], || {
            assert!(sem_rede());
            assert!(sem_rede_zen());
            assert!(tutor_fake());
            assert_eq!(fake_opencode().as_deref(), Some("fake"));
            assert_eq!(arxiv_base().as_deref(), Some("base"));
            assert_eq!(ggb_pack().as_deref(), Some("pack"));
            assert_eq!(ggb_comando().as_deref(), Some("comando"));
        });
    }

    #[cfg(not(any(feature = "prova-motores", debug_assertions)))]
    #[test]
    fn motores_negativos_ficam_inertes() {
        com_envs(&[
            ("SUMMA_NATIVO_SEM_REDE", "1"),
            ("SUMMA_NATIVO_TUTOR_FAKE", "1"),
            ("SUMMA_NATIVO_FAKE_OPENCODE", "fake"),
            ("SUMMA_NATIVO_ARXIV_BASE", "base"),
            ("SUMMA_NATIVO_GGB_PACK", "pack"),
            ("SUMMA_NATIVO_GGB_COMANDO", "comando"),
        ], || {
            assert!(!sem_rede());
            assert!(!tutor_fake());
            assert_eq!(fake_opencode(), None);
            assert_eq!(arxiv_base(), None);
            assert_eq!(ggb_pack(), None);
            assert_eq!(ggb_comando(), None);
        });
    }

    #[cfg(all(feature = "prova-zen", not(feature = "prova-motores")))]
    #[test]
    fn sem_rede_zen_positivo_na_leaf_sem_motores() {
        com_envs(&[("SUMMA_NATIVO_SEM_REDE", "1")], || assert!(sem_rede_zen()));
    }

    #[cfg(not(any(feature = "prova-motores", feature = "prova-zen", debug_assertions)))]
    #[test]
    fn sem_rede_zen_negativo_fica_inerte() {
        com_envs(&[("SUMMA_NATIVO_SEM_REDE", "1")], || assert!(!sem_rede_zen()));
    }

    #[cfg(feature = "prova-zen")]
    #[test]
    fn zen_prova_positivo_le_a_env() {
        com_envs(&[("SUMMA_NATIVO_ZEN_PROVA", "zen.json")], || {
            assert_eq!(zen_prova().as_deref(), Some("zen.json"));
        });
    }

    #[cfg(not(feature = "prova-zen"))]
    #[test]
    fn zen_prova_negativo_fica_inerte() {
        com_envs(&[("SUMMA_NATIVO_ZEN_PROVA", "zen.json")], || assert_eq!(zen_prova(), None));
    }

    #[cfg(any(feature = "prova-sondas", debug_assertions))]
    #[test]
    fn sondas_positivas_leem_as_envs() {
        com_envs(&[
            ("SUMMA_NATIVO_LADO_PROVA", "prova"),
            ("SUMMA_NATIVO_STORAGE_PROVA", "ler chave"),
            ("SUMMA_NATIVO_RELOGIO_PROVA", "1700000000000"),
            ("SUMMA_NATIVO_AUTOTESTE_CADERNO", "1"),
            ("SUMMA_NATIVO_DEBUG", "1"),
            ("SUMMA_NATIVO_ROLAR", "1"),
            ("SUMMA_NATIVO_CASCA_ROLAR", "1"),
            ("SUMMA_NATIVO_CASCA_MIDIA_SEM_ABRIR", "1"),
        ], || {
            assert_eq!(lado_prova().as_deref(), Some("prova"));
            assert_eq!(storage_prova().as_deref(), Some("ler chave"));
            assert_eq!(relogio_prova().as_deref(), Some("1700000000000"));
            assert_eq!(autoteste_caderno().as_deref(), Some("1"));
            assert!(debug());
            assert!(rolar());
            assert!(casca_rolar());
            assert!(casca_midia_sem_abrir());
        });
    }

    #[cfg(not(any(feature = "prova-sondas", feature = "prova-phone", debug_assertions)))]
    #[test]
    fn dispatcher_negativo_fica_inerte() {
        com_envs(&[("SUMMA_NATIVO_LADO_PROVA", "prova")], || assert_eq!(lado_prova(), None));
    }

    #[cfg(not(any(feature = "prova-sondas", debug_assertions)))]
    #[test]
    fn sondas_negativas_ficam_inertes() {
        com_envs(&[
            ("SUMMA_NATIVO_STORAGE_PROVA", "ler chave"),
            ("SUMMA_NATIVO_RELOGIO_PROVA", "1700000000000"),
            ("SUMMA_NATIVO_AUTOTESTE_CADERNO", "1"),
            ("SUMMA_NATIVO_DEBUG", "1"),
            ("SUMMA_NATIVO_ROLAR", "1"),
            ("SUMMA_NATIVO_CASCA_ROLAR", "1"),
            ("SUMMA_NATIVO_CASCA_MIDIA_SEM_ABRIR", "1"),
        ], || {
            assert_eq!(storage_prova(), None);
            assert_eq!(autoteste_caderno(), None);
            assert!(!debug());
            assert!(!rolar());
            assert!(!casca_rolar());
            assert!(!casca_midia_sem_abrir());
        });
    }

    #[cfg(all(not(feature = "prova-sondas"), feature = "prova-phone", not(debug_assertions)))]
    #[test]
    fn dispatcher_phone_so_lado_permite_a_env() {
        com_envs(&[("SUMMA_NATIVO_LADO_PROVA", "phonepop")], || {
            assert_eq!(lado_prova().as_deref(), Some("phonepop"));
        });
    }

    #[cfg(any(feature = "prova-relogio", debug_assertions))]
    #[test]
    fn relogio_positivo_le_a_env() {
        com_envs(&[("SUMMA_NATIVO_RELOGIO_PROVA", "1700000000000")], || {
            assert_eq!(relogio_prova().as_deref(), Some("1700000000000"));
        });
    }

    #[cfg(not(any(feature = "prova-relogio", debug_assertions)))]
    #[test]
    fn relogio_negativo_fica_inerte() {
        com_envs(&[("SUMMA_NATIVO_RELOGIO_PROVA", "1700000000000")], || assert_eq!(relogio_prova(), None));
    }

    #[cfg(any(feature = "prova-boot", debug_assertions))]
    #[test]
    fn boot_positivo_le_as_envs() {
        com_envs(&[
            ("SUMMA_NATIVO_CASCA_PDF", "a.pdf"),
            ("SUMMA_NATIVO_TEMA", "claro"),
            ("SUMMA_NATIVO_CAPTURA_ABA", "aba"),
            ("SUMMA_NATIVO_IR_IMPRESSA", "impressa"),
            ("SUMMA_NATIVO_BUSCAR", "busca"),
            ("SUMMA_NATIVO_ATUALIZADOR", "1"),
            ("SUMMA_NATIVO_ATUALIZAR_INSTALAR", "1"),
            ("SUMMA_NATIVO_CASCA_VIRGEM", "0"),
            ("SUMMA_NATIVO_CASCA_LIVRE", "1"),
            ("SUMMA_NATIVO_CASCA", "0"),
        ], || {
            assert_eq!(casca_pdf().as_deref(), Some("a.pdf"));
            assert_eq!(tema().as_deref(), Some("claro"));
            assert_eq!(captura_aba().as_deref(), Some("aba"));
            assert_eq!(ir_impressa().as_deref(), Some("impressa"));
            assert_eq!(buscar().as_deref(), Some("busca"));
            assert!(atualizador());
            assert!(atualizar_instalar());
            assert_eq!(casca_virgem().as_deref(), Some("0"));
            assert!(casca_livre());
            assert_eq!(casca_real().as_deref(), Some("0"));
        });
    }

    #[cfg(not(any(feature = "prova-boot", debug_assertions)))]
    #[test]
    fn boot_negativo_fica_inerte_e_preserva_default_on() {
        com_envs(&[
            ("SUMMA_NATIVO_CASCA_PDF", "a.pdf"),
            ("SUMMA_NATIVO_TEMA", "claro"),
            ("SUMMA_NATIVO_CAPTURA_ABA", "aba"),
            ("SUMMA_NATIVO_IR_IMPRESSA", "impressa"),
            ("SUMMA_NATIVO_BUSCAR", "busca"),
            ("SUMMA_NATIVO_ATUALIZADOR", "1"),
            ("SUMMA_NATIVO_ATUALIZAR_INSTALAR", "1"),
            ("SUMMA_NATIVO_CASCA_VIRGEM", "0"),
            ("SUMMA_NATIVO_CASCA_LIVRE", "1"),
            ("SUMMA_NATIVO_CASCA", "0"),
        ], || {
            assert_eq!(casca_pdf(), None);
            assert_eq!(tema(), None);
            assert_eq!(captura_aba(), None);
            assert_eq!(ir_impressa(), None);
            assert_eq!(buscar(), None);
            assert!(!atualizador());
            assert!(!atualizar_instalar());
            assert_eq!(casca_virgem(), None);
            assert!(!casca_livre());
            assert_eq!(casca_real(), None);
        });
    }

    #[cfg(any(feature = "prova-dispositivo", debug_assertions))]
    #[test]
    fn dispositivo_positivo_le_as_envs() {
        com_envs(&[
            ("SUMMA_NATIVO_CAPTURA_FIXTURE", "1"),
            ("SUMMA_NATIVO_CONFERIR_TRACE", "1"),
            ("SUMMA_NATIVO_NOTIFICAR_FORCAR", "1"),
            ("SUMMA_NATIVO_NOTIFICAR_PROVA", "corpo"),
        ], || {
            assert_eq!(captura_fixture().as_deref(), Some("1"));
            assert!(conferir_trace());
            assert!(notificar_forcar());
            assert_eq!(notificar_prova().as_deref(), Some("corpo"));
        });
    }

    #[cfg(any(feature = "prova-phone", debug_assertions))]
    #[test]
    fn phone_host_positivo_le_a_env() {
        com_envs(&[("SUMMA_NATIVO_PHONE_HOST", "192.0.2.55")], || {
            assert_eq!(phone_host().as_deref(), Some("192.0.2.55"));
        });
    }

    #[cfg(not(any(feature = "prova-phone", debug_assertions)))]
    #[test]
    fn phone_host_negativo_fica_inerte() {
        com_envs(&[("SUMMA_NATIVO_PHONE_HOST", "192.0.2.55")], || assert_eq!(phone_host(), None));
    }

    #[cfg(not(any(feature = "prova-dispositivo", debug_assertions)))]
    #[test]
    fn dispositivo_negativo_fica_inerte() {
        com_envs(&[
            ("SUMMA_NATIVO_CAPTURA_FIXTURE", "1"),
            ("SUMMA_NATIVO_CONFERIR_TRACE", "1"),
            ("SUMMA_NATIVO_NOTIFICAR_FORCAR", "1"),
            ("SUMMA_NATIVO_NOTIFICAR_PROVA", "corpo"),
        ], || {
            assert_eq!(captura_fixture(), None);
            assert!(!conferir_trace());
            assert!(!notificar_forcar());
            assert_eq!(notificar_prova(), None);
        });
    }
}
