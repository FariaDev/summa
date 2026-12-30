use super::*;

const START: &str = "Wed Nov  4 15:00:00 2026";

#[test]
fn tempo_de_inicio_segue_ps_lstart_e_filetime_com_tolerancia() {
    let win_zero = process_start_time(&Relogio {
        boot_start_ms: Some(0.0),
        plataforma: Some(Plataforma::Windows),
        ..Relogio::default()
    });
    assert_eq!(win_zero, "116444736000000000");
    let rel = Relogio {
        agora_ms: Some(5_000_000.0),
        uptime_ms: Some(2000.0),
        plataforma: Some(Plataforma::Windows),
        ..Relogio::default()
    };
    let esperado = (((5_000_000.0 - 2000.0 + OFFSET_WINDOWS_MS) * 10_000.0).round()) as i128;
    assert_eq!(process_start_time(&rel), esperado.to_string());
    let posix = process_start_time(&Relogio {
        boot_start_ms: Some(1_700_000_000_123.0),
        plataforma: Some(Plataforma::Posix),
        ..Relogio::default()
    });
    let ms = start_time_ms(&posix).unwrap();
    assert!(
        (ms - 1_700_000_000_000.0).abs() < 1.0,
        "arredonda ao segundo: {posix}"
    );
    let ft1 = process_start_time(&Relogio {
        boot_start_ms: Some(1_700_000_000_000.0),
        plataforma: Some(Plataforma::Windows),
        ..Relogio::default()
    });
    let ft2 = process_start_time(&Relogio {
        boot_start_ms: Some(1_700_000_002_000.0),
        plataforma: Some(Plataforma::Windows),
        ..Relogio::default()
    });
    let ft3 = process_start_time(&Relogio {
        boot_start_ms: Some(1_700_000_004_000.0),
        plataforma: Some(Plataforma::Windows),
        ..Relogio::default()
    });
    assert!(start_times_match(&ft1, &ft2), "2 s de folga real do ps");
    assert!(!start_times_match(&ft1, &ft3), "4 s já é outro processo");
    assert!(start_times_match(START, START));
    assert!(start_times_match(START, "Wed Nov  4 15:00:02 2026"));
    assert!(!start_times_match(START, "Wed Nov  4 15:00:04 2026"));
    assert!(!start_times_match("lixo", "lixo2"));
}
