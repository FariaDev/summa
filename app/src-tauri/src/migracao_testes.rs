//! Provas da migração para a pasta própria (`Summa Nativo`): semente
//! sintética com o layout real da 1.5.3, nas duas formas de runtime
//! (`config.runtimePath` para fora de Application Support e o padrão
//! `Mesa de Estudos/runtime`). Origem intocada (SHA-256, tamanho, data,
//! permissão e alvo de link de tudo), leitores reais do porte lendo da
//! cópia e escrita do porte tocando só a cópia.

use super::*;
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}

/// Escapa um caminho para entrar num JSON montado à mão (no Windows
/// os caminhos têm `\`, que sem escape vira escape inválido no JSON).
fn json_esc(caminho: &Path) -> String {
    caminho.to_string_lossy().replace('\\', "\\\\").replace('"', "\\\"")
}

fn gravar(raiz: &Path, rel: &str, bytes: &[u8]) {
    let alvo = raiz.join(rel);
    std::fs::create_dir_all(alvo.parent().unwrap()).unwrap();
    std::fs::write(&alvo, bytes).unwrap();
}

/// Inventário completo da árvore (antes/depois): SHA-256, tamanho,
/// data, permissão (unix) e alvo do link — prova de origem intacta.
fn inventario_sha256(raiz: &Path) -> BTreeMap<String, String> {
    fn andar(dir: &Path, base: &Path, mapa: &mut BTreeMap<String, String>) {
        for entrada in std::fs::read_dir(dir).unwrap() {
            let entrada = entrada.unwrap();
            let caminho = entrada.path();
            let meta = std::fs::symlink_metadata(&caminho).unwrap();
            let rel = caminho.strip_prefix(base).unwrap().to_string_lossy().replace('\\', "/");
            if meta.file_type().is_symlink() {
                let alvo = std::fs::read_link(&caminho).unwrap().to_string_lossy().into_owned();
                mapa.insert(rel, format!("link:{alvo}"));
            } else if meta.file_type().is_dir() {
                andar(&caminho, base, mapa);
            } else if meta.file_type().is_file() {
                #[cfg(unix)]
                let modo = {
                    use std::os::unix::fs::PermissionsExt;
                    format!(":{}", meta.permissions().mode())
                };
                #[cfg(not(unix))]
                let modo = String::new();
                let mtime = meta.modified().ok()
                    .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                    .map(|d| d.as_secs()).unwrap_or(0);
                let bytes = std::fs::read(&caminho).unwrap();
                mapa.insert(rel, format!("{}:{}:{mtime}{modo}", sha256_hex(&bytes), bytes.len()));
            }
        }
    }
    let mut mapa = BTreeMap::new();
    if raiz.exists() { andar(raiz, raiz, &mut mapa); }
    mapa
}

const ID_LIVRO: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

/// Semeia a 1.5.3 sintética. `runtime_fora=true`: `runtimePath` aponta
/// para `<base>/runtime-fora` (fora de Application Support) e não existe
/// `<mesa>/runtime`. Devolve (mesa, runtime, destino).
fn semear(base: &Path, runtime_fora: bool) -> (PathBuf, PathBuf, PathBuf) {
    let mesa = base.join("Mesa de Estudos");
    let runtime = if runtime_fora { base.join("runtime-fora") } else { mesa.join("runtime") };
    let destino = base.join("Summa Nativo");
    let rt = json_esc(&runtime);
    gravar(&mesa, "config.json", format!(
        r#"{{"vaultPath":"{rt}/cofre","runtimePath":"{rp}","courses":[{{"id":"calc-sintetico","name":"Calculo","path":"{rt}/learning/Courses/calc-sintetico"}},{{"id":"externa","name":"Externa","path":"{base}/materia-externa"}}]}}"#,
        rp = if runtime_fora { rt.clone() } else { String::new() },
        base = json_esc(base),
    ).as_bytes());
    gravar(&runtime, "desk.json", br#"{"theme":"dark","bounds":{"x":80,"y":60,"width":1100,"height":700}}"#);
    gravar(&runtime, "review.json", br#"{"version":1,"items":[{"id":"rev-1","courseId":"calc-sintetico","question":"Derivada de x^2"}]}"#);
    gravar(&runtime, "study-stats.json", br#"{"version":1,"days":{"2026-12-14":{"minutes":42}}}"#);
    gravar(&runtime, "pdf-notes.json", format!(
        r#"{{"version":1,"items":[{{"id":"nota-1","pdf":"{rt}/livros/{ID_LIVRO}/livro.pdf","text":"Limite"}}]}}"#
    ).as_bytes());
    gravar(&runtime, "review-schedule.json", br#"{"version":1,"items":{"rev-1":{"due":"2026-12-20"}}}"#);
    gravar(&runtime, "chat-library.json", br#"{"version":1,"items":[{"id":"chat-1","title":"Revisao"}]}"#);
    gravar(&runtime, &format!("livros/{ID_LIVRO}/livro.pdf"), b"%PDF-1.4 sintetica\n");
    gravar(&runtime, &format!("livros/{ID_LIVRO}/indice.json"),
        br#"{"versao":7,"titulo":"Livro Sintetico","paginas":12}"#);
    gravar(&runtime, &format!("livros/{ID_LIVRO}/leitura.json"),
        br#"{"pagina":8,"ativa":true}"#);
    gravar(&runtime, "free/livre-sintetico/workspace.json",
        format!(r#"{{"version":1,"id":"livre-sintetico","raiz":"{rt}/free/livre-sintetico"}}"#).as_bytes());
    gravar(&runtime, "learning/Courses/calc-sintetico/nota.md", b"# Nota sintetica\n");
    gravar(&runtime, "cofre/cofre.txt", b"cofre sintetico\n");
    gravar(&mesa, "compile-cache/cache.bin", b"nao copiar\n");
    gravar(&mesa, "electron/perfil/Local Storage/leveldb.log", b"perfil nao copiar\n");
    // electron/ e opencode/ dentro do runtime também não copiam.
    gravar(&runtime, "electron/perfil/x.log", b"perfil do runtime nao copiar\n");
    gravar(&runtime, "opencode/9.9/bin/opencode", b"binario baixado nao copiar\n");
    gravar(&runtime, "update-installer/Summa-Setup-2.0.0.exe", b"instalador baixado nao copiar\n");
    gravar(&runtime, "update-dmg/Summa-2.0.0.dmg", b"instalador baixado nao copiar\n");
    // Trava conhecida do app (runtime/update.lock) não copia; .lock do aluno copia.
    gravar(&runtime, "update.lock", b"trava do app\n");
    // O ledger aponta servidores que a 1.5.3 abriu: copiado, a recolha da partida do porte poderia encerrá-los.
    gravar(&runtime, "opencode-servers.json", br#"{"pid":4242,"pgid":4242,"startTime":"x","ownerPid":4241}"#);
    gravar(&runtime, "learning/Courses/calc-sintetico/Cargo.lock", b"# lock do aluno\n");
    // JSON do aluno com formatação própria e número grande: bytes intactos.
    gravar(&runtime, "learning/Courses/calc-sintetico/dados-aluno.json",
        b"{ \"grande\" : 1234567890123456789,  \"texto\":\"a/b relativo\" }\n");
    // JSON do app sem caminho a trocar: bytes intactos.
    gravar(&runtime, "update.json", b"{ \"versao\" : \"9.9\" }\n");
    // Executável com data antiga (permissão + data precisam atravessar).
    gravar(&runtime, "ferramenta/run.sh", b"#!/bin/sh\necho sintetica\n");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let exe = runtime.join("ferramenta/run.sh");
        std::fs::set_permissions(&exe, std::fs::Permissions::from_mode(0o755)).unwrap();
        let antiga = std::time::UNIX_EPOCH + std::time::Duration::from_secs(1_200_000_000);
        let arq = std::fs::File::options().write(true).open(&exe).unwrap();
        arq.set_times(std::fs::FileTimes::new().set_modified(antiga)).unwrap();
    }
    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(runtime.join("desk.json"), runtime.join("link-desk.json")).unwrap();
        // Links típicos de matéria: para fora do runtime e para dentro dele.
        let fontes = base.join("fontes-externas");
        std::fs::create_dir_all(&fontes).unwrap();
        std::os::unix::fs::symlink(&fontes, runtime.join("learning/Courses/calc-sintetico/Sources")).unwrap();
        std::os::unix::fs::symlink(runtime.join("learning/Courses/calc-sintetico/nota.md"),
            runtime.join("learning/Courses/calc-sintetico/_state.md")).unwrap();
    }
    (mesa, runtime, destino)
}

#[test]
fn duas_formas_copiam_e_leitores_reais_leem_da_copia() {
    for fora in [false, true] {
        let tmp = tempfile::tempdir().unwrap();
        let (mesa, runtime, destino) = semear(tmp.path(), fora);
        let antes_mesa = inventario_sha256(&mesa);
        let antes_rt = if runtime != mesa.join("runtime") { inventario_sha256(&runtime) } else { BTreeMap::new() };

        let res = migrar_para_pasta_propria(&destino, &mesa, &Progresso::default()).unwrap_or_else(|e| panic!("forma fora={fora}: {e}"));

        assert_eq!(inventario_sha256(&mesa), antes_mesa, "raiz de Mesa intocada (fora={fora})");
        if !antes_rt.is_empty() { assert_eq!(inventario_sha256(&runtime), antes_rt, "runtime externo intocado"); }
        assert!(!destino.join("compile-cache").exists(), "compile-cache nao copia");
        assert!(!destino.join("electron").exists(), "perfil Chromium (raiz e runtime) nao copia");
        assert!(!destino.join("opencode").exists(), "opencode baixado nao copia");
        assert!(!destino.join("update-installer").exists() && !destino.join("update-dmg").exists(), "instalador baixado nao copia");
        assert!(!destino.join("update.lock").exists(), "trava do app nao copia");
        assert!(!destino.join(crate::opencode_orfaos::ARQUIVO_LEDGER).exists(), "ledger de servidores da 1.5.3 nao copia");
        assert!(runtime.join(crate::opencode_orfaos::ARQUIVO_LEDGER).is_file(), "ledger da 1.5.3 fica na origem");
        assert!(destino.join("learning/Courses/calc-sintetico/Cargo.lock").is_file(), ".lock do aluno copia");
        // Links recriados sem seguir: externo igual, interno reescrito.
        #[cfg(unix)]
        {
            let link_desk = destino.join("link-desk.json");
            assert!(std::fs::symlink_metadata(&link_desk).unwrap().file_type().is_symlink(), "link da raiz recriado");
            assert_eq!(std::fs::read_link(&link_desk).unwrap(), destino.join("estado.json"));
            let sources = destino.join("learning/Courses/calc-sintetico/Sources");
            assert_eq!(std::fs::read_link(&sources).unwrap(), tmp.path().join("fontes-externas"));
            let state = destino.join("learning/Courses/calc-sintetico/_state.md");
            assert_eq!(std::fs::read_link(&state).unwrap(),
                destino.join("learning/Courses/calc-sintetico/nota.md"));
        }
        // JSON sem caminho trocado: bytes originais (aluno e app).
        assert_eq!(std::fs::read(destino.join("learning/Courses/calc-sintetico/dados-aluno.json")).unwrap(),
            b"{ \"grande\" : 1234567890123456789,  \"texto\":\"a/b relativo\" }\n");
        assert_eq!(std::fs::read(destino.join("update.json")).unwrap(), b"{ \"versao\" : \"9.9\" }\n");
        // Permissão de execução e data atravessam a cópia.
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let exe = destino.join("ferramenta/run.sh");
            assert_eq!(std::fs::metadata(&exe).unwrap().permissions().mode() & 0o777, 0o755);
            let mtime = std::fs::metadata(&exe).unwrap().modified().unwrap()
                .duration_since(std::time::UNIX_EPOCH).unwrap().as_secs();
            assert_eq!(mtime, 1_200_000_000);
        }

        // runtimePath neutralizado na cópia; caminho externo fica igual.
        let cfg: serde_json::Value = serde_json::from_str(
            &std::fs::read_to_string(destino.join("config.json")).unwrap()).unwrap();
        assert_eq!(cfg["runtimePath"], destino.to_string_lossy().as_ref(), "runtimePath é a pasta nova (fora={fora})");
        let externo = cfg["courses"][1]["path"].as_str().unwrap();
        assert!(externo.contains("materia-externa"), "curso externo intacto: {externo}");
        let curso_rt = cfg["courses"][0]["path"].as_str().unwrap();
        assert_eq!(Path::new(curso_rt), destino.join("learning/Courses/calc-sintetico"),
            "curso do runtime reescrito para a copia");
        let vault = cfg["vaultPath"].as_str().unwrap();
        assert_eq!(Path::new(vault), destino.join("cofre"), "cofre dentro do runtime reescrito");

        // Leitores reais do porte.
        let bounds = crate::geometria::ler_guardados_do_estado(&destino.to_string_lossy()).unwrap();
        assert_eq!((bounds.x, bounds.y), (80.0, 60.0));
        for nome in ["review.json", "study-stats.json", "pdf-notes.json"] {
            assert!(crate::estudo::ler_estudo(&destino, nome).unwrap().is_some(), "{nome} legivel");
        }
        assert_eq!(crate::estudo::listar_livros(&destino), vec![ID_LIVRO.to_string()]);
        assert!(crate::estudo::ler_livro(&destino, ID_LIVRO, "leitura.json").unwrap().is_some());
        // Caminho absoluto dentro do runtime, dentro de JSON, reescrito.
        let notas: serde_json::Value = serde_json::from_str(
            &std::fs::read_to_string(destino.join("estudo/pdf-notes.json")).unwrap()).unwrap();
        let pdf_nota = notas["items"][0]["pdf"].as_str().unwrap();
        assert_eq!(Path::new(pdf_nota), destino.join(&format!("livros/{ID_LIVRO}/livro.pdf")),
            "PDF da nota reescrito: {notas}");
        assert!(!res.copiados.is_empty());
        let _ = sha256_hex(b"sintetico");
    }
}

#[test]
fn gravar_pelo_porte_muda_so_a_copia() {
    let tmp = tempfile::tempdir().unwrap();
    let (mesa, _runtime, destino) = semear(tmp.path(), false);
    migrar_para_pasta_propria(&destino, &mesa, &Progresso::default()).unwrap();
    let antes = inventario_sha256(&mesa);

    crate::estudo::gravar_estudo(&destino, "review.json", r#"{"version":1,"items":[]}"#).unwrap();
    crate::estudo::gravar_livro(&destino, ID_LIVRO, "leitura.json", "eyJwYWdpbmEiOjJ9").unwrap();
    // Nota em matéria que morava no runtime (curso reescrito no config).
    let pasta = crate::config::pasta_curso_do_dir(&destino.to_string_lossy(), "calc-sintetico").unwrap();
    assert_eq!(PathBuf::from(&pasta), destino.join("learning/Courses/calc-sintetico"));
    gravar(Path::new(&pasta), "Notas/nota-nova.md", b"antes\n");
    let lida = crate::estudo::ler_nota(Path::new(&pasta), "Notas/nota-nova.md").unwrap();
    crate::estudo::gravar_nota(Path::new(&pasta), "Notas/nota-nova.md", "conteudo novo\n",
        Some(lida.mtime), lida.revision.clone()).unwrap();
    // Sessão livre migrada recebe nota na cópia.
    gravar(&destino.join("free/livre-sintetico"), "Notas/livre.md", b"antes\n");
    let lida_livre = crate::estudo::ler_nota(&destino.join("free/livre-sintetico"), "Notas/livre.md").unwrap();
    crate::estudo::gravar_nota(&destino.join("free/livre-sintetico"), "Notas/livre.md", "livre\n",
        Some(lida_livre.mtime), lida_livre.revision.clone()).unwrap();

    assert_eq!(inventario_sha256(&mesa), antes, "origem 1.5.3 intacta apos escritas do porte");
    assert!(destino.join("learning/Courses/calc-sintetico/Notas/nota-nova.md").is_file());
    assert!(destino.join("free/livre-sintetico/Notas/livre.md").is_file());
}

#[test]
fn segunda_abertura_nao_copia_nem_sobrescreve() {
    let tmp = tempfile::tempdir().unwrap();
    let (mesa, _r, destino) = semear(tmp.path(), false);
    migrar_para_pasta_propria(&destino, &mesa, &Progresso::default()).unwrap();
    crate::estudo::gravar_estudo(&destino, "review.json", r#"{"editado":true}"#).unwrap();
    let res = migrar_para_pasta_propria(&destino, &mesa, &Progresso::default()).unwrap();
    assert!(res.copiados.is_empty(), "segunda abertura nao copia: {:?}", res.copiados);
    assert_eq!(std::fs::read_to_string(destino.join("estudo/review.json")).unwrap(), r#"{"editado":true}"#);
}

#[test]
fn queda_no_meio_descarta_temporaria_e_recomeca() {
    let tmp = tempfile::tempdir().unwrap();
    let (mesa, _r, destino) = semear(tmp.path(), true);
    let temporaria = tmp.path().join(".Summa Nativo.migracao-tmp");
    gravar(&temporaria, "lixo-parcial.json", b"{\"incompleto\":");
    migrar_para_pasta_propria(&destino, &mesa, &Progresso::default()).unwrap();
    assert!(!temporaria.exists(), "temporaria descartada");
    assert!(destino.join("estado.json").is_file(), "copia completa apos recomeço");
}

#[test]
fn falhas_nao_criam_a_pasta_do_porte() {
    // runtimePath para pasta ausente.
    let tmp = tempfile::tempdir().unwrap();
    let (mesa, _r, destino) = semear(tmp.path(), true);
    std::fs::remove_dir_all(tmp.path().join("runtime-fora")).unwrap();
    let erro = migrar_para_pasta_propria(&destino, &mesa, &Progresso::default()).unwrap_err();
    assert!(erro.contains("runtime"), "erro claro cita o runtime: {erro}");
    assert!(!destino.exists(), "sem pasta do porte na falha");
    // Sem 1.5.3 instalada: app novo normal, sem erro.
    let vazio = tmp.path().join("nada-aqui");
    let res = migrar_para_pasta_propria(&vazio.join("Summa Nativo"), &vazio.join("Mesa de Estudos"), &Progresso::default()).unwrap();
    assert!(res.copiados.is_empty());
    assert!(!vazio.join("Summa Nativo").exists());
}

#[test]
fn destino_com_dados_nao_copia_nem_sobrescreve() {
    let tmp = tempfile::tempdir().unwrap();
    let (mesa, _r, destino) = semear(tmp.path(), false);
    gravar(&destino, "estado.json", br#"{"proprio":true}"#);
    let res = migrar_para_pasta_propria(&destino, &mesa, &Progresso::default()).unwrap();
    assert!(res.copiados.is_empty());
    assert_eq!(std::fs::read_to_string(destino.join("estado.json")).unwrap(), r#"{"proprio":true}"#);
}

#[test]
fn duas_aberturas_simultaneas_nao_se_atropelam() {
    let tmp = tempfile::tempdir().unwrap();
    let (mesa, _r, destino) = semear(tmp.path(), false);
    let (d1, m1) = (destino.clone(), mesa.clone());
    let h = std::thread::spawn(move || migrar_para_pasta_propria(&d1, &m1, &Progresso::default()));
    let r2 = migrar_para_pasta_propria(&destino, &mesa, &Progresso::default()).unwrap();
    let r1 = h.join().unwrap().unwrap();
    assert_eq!(r1.copiados.len() + r2.copiados.len() > 0, true, "uma das duas copiou");
    assert!(destino.join("estado.json").is_file());
}

#[test]
fn trava_de_abertura_morta_nao_prende_a_proxima() {
    let tmp = tempfile::tempdir().unwrap();
    let (mesa, _r, destino) = semear(tmp.path(), false);
    // Queda no meio deixou o arquivo da trava para trás (processo morto).
    gravar(tmp.path(), "Summa Nativo.migracao.lock", b"morta\n");
    migrar_para_pasta_propria(&destino, &mesa, &Progresso::default()).unwrap();
    assert!(destino.join("estado.json").is_file(), "migracao anda com trava velha esquecida");
}

#[test]
fn config_ilegivel_e_erro_sem_criar_destino() {
    let tmp = tempfile::tempdir().unwrap();
    let (mesa, _r, destino) = semear(tmp.path(), false);
    std::fs::write(mesa.join("config.json"), b"isto nao e json{").unwrap();
    let erro = migrar_para_pasta_propria(&destino, &mesa, &Progresso::default()).unwrap_err();
    assert!(erro.contains("config.json"), "erro cita o config: {erro}");
    assert!(!destino.exists());
}

#[test]
fn mesa_so_com_compile_cache_e_app_novo() {
    let tmp = tempfile::tempdir().unwrap();
    let mesa = tmp.path().join("Mesa de Estudos");
    gravar(&mesa, "compile-cache/cache.bin", b"so cache\n");
    let destino = tmp.path().join("Summa Nativo");
    let res = migrar_para_pasta_propria(&destino, &mesa, &Progresso::default()).unwrap();
    assert!(res.copiados.is_empty());
    assert!(!destino.exists(), "sem dados da 1.5.3, nada e criado");
}

#[test]
fn colisao_estado_velho_perde_para_desk_do_runtime() {
    let tmp = tempfile::tempdir().unwrap();
    let (mesa, runtime, destino) = semear(tmp.path(), false);
    gravar(&mesa, "estado.json", br#"{"velho":true}"#);
    gravar(&mesa, "config.json.bak", b"bak da raiz\n");
    gravar(&runtime, "config.json.bak", b"bak do runtime\n");
    migrar_para_pasta_propria(&destino, &mesa, &Progresso::default()).unwrap();
    let estado = std::fs::read_to_string(destino.join("estado.json")).unwrap();
    assert!(estado.contains("theme"), "desk.json do runtime vence estado.json velho: {estado}");
    assert_eq!(std::fs::read(destino.join("config.json.bak")).unwrap(), b"bak da raiz\n",
        "config.* da raiz vence o runtime");
}

#[cfg(unix)]
#[test]
fn origem_ilegivel_aborta_sem_criar_destino() {
    use std::os::unix::fs::PermissionsExt;
    let tmp = tempfile::tempdir().unwrap();
    let (mesa, runtime, destino) = semear(tmp.path(), false);
    let escondida = runtime.join("escondida");
    gravar(&escondida, "segredo.txt", b"x\n");
    std::fs::set_permissions(&escondida, std::fs::Permissions::from_mode(0o000)).unwrap();
    let res = migrar_para_pasta_propria(&destino, &mesa, &Progresso::default());
    std::fs::set_permissions(&escondida, std::fs::Permissions::from_mode(0o755)).unwrap();
    let erro = res.unwrap_err();
    assert!(erro.contains("escondida"), "erro cita o caminho: {erro}");
    assert!(!destino.exists(), "copia incompleta nao vira destino");
}

#[cfg(not(windows))]
#[test]
fn texto_com_barra_invertida_so_napi_nao_e_caminho_no_unix() {
    let tmp = tempfile::tempdir().unwrap();
    let (mesa, runtime, destino) = semear(tmp.path(), false);
    let falsa = format!("{}\\runtime\\desk.json", mesa.to_string_lossy());
    gravar(&runtime, "update.json",
        format!(r#"{{"texto":"{falsa}"}}"#).replace('\\', "\\\\").as_bytes());
    migrar_para_pasta_propria(&destino, &mesa, &Progresso::default()).unwrap();
    let lido = std::fs::read_to_string(destino.join("update.json")).unwrap();
    assert!(lido.contains(&falsa.replace('\\', "\\\\")), "texto nao vira caminho: {lido}");
}

#[test]
fn config_so_com_runtime_path_neutraliza_na_copia() {
    let tmp = tempfile::tempdir().unwrap();
    let mesa = tmp.path().join("Mesa de Estudos");
    let runtime = tmp.path().join("runtime-fora");
    let destino = tmp.path().join("Summa Nativo");
    gravar(&mesa, "config.json",
        format!(r#"{{"runtimePath":"{}","vaultPath":"","courses":[]}}"#, json_esc(&runtime)).as_bytes());
    gravar(&runtime, "desk.json", br#"{"theme":"dark"}"#);
    migrar_para_pasta_propria(&destino, &mesa, &Progresso::default()).unwrap();
    let cfg: serde_json::Value = serde_json::from_slice(
        &std::fs::read(destino.join("config.json")).unwrap()).unwrap();
    assert_eq!(cfg["runtimePath"], destino.to_string_lossy().as_ref(),
        "runtimePath é a pasta nova mesmo sem outra troca de caminho no config");
}

#[cfg(unix)]
#[test]
fn links_relativos_internos_sao_reescritos_para_o_mapa_do_porte() {
    let tmp = tempfile::tempdir().unwrap();
    let (mesa, runtime, destino) = semear(tmp.path(), false);
    std::os::unix::fs::symlink("desk.json", runtime.join("link-rel-desk.json")).unwrap();
    let curso = runtime.join("learning/Courses/calc-sintetico");
    std::os::unix::fs::symlink("../../../desk.json", curso.join("link-rel-curso")).unwrap();
    std::os::unix::fs::symlink("../../fontes-externas", runtime.join("link-rel-externo")).unwrap();
    migrar_para_pasta_propria(&destino, &mesa, &Progresso::default()).unwrap();
    assert_eq!(std::fs::read_link(destino.join("link-rel-desk.json")).unwrap(),
        destino.join("estado.json"), "link relativo interno reescrito");
    assert_eq!(std::fs::read_link(destino.join("learning/Courses/calc-sintetico/link-rel-curso")).unwrap(),
        destino.join("estado.json"), "link relativo com .. interno reescrito");
    assert_eq!(std::fs::read_link(destino.join("link-rel-externo")).unwrap(),
        PathBuf::from("../../fontes-externas"), "link relativo externo mantem o alvo");
}

#[cfg(unix)]
#[test]
fn origem_por_link_canonico_nao_duplica_runtime() {
    let tmp = tempfile::tempdir().unwrap();
    let (mesa_real, runtime_real, destino) = semear(tmp.path(), false);
    let mesa_link = tmp.path().join("mesa-por-link");
    std::os::unix::fs::symlink(&mesa_real, &mesa_link).unwrap();
    // Config aponta o runtime pela grafia real, enquanto a Mesa chega por link.
    let texto = std::fs::read_to_string(mesa_real.join("config.json")).unwrap();
    let mut cfg: serde_json::Value = serde_json::from_str(&texto).unwrap();
    cfg["runtimePath"] = serde_json::Value::String(runtime_real.to_string_lossy().into_owned());
    std::fs::write(mesa_real.join("config.json"), serde_json::to_vec(&cfg).unwrap()).unwrap();
    migrar_para_pasta_propria(&destino, &mesa_link, &Progresso::default()).unwrap();
    assert!(!destino.join("runtime").exists(),
        "subarvore do runtime nao duplica como runtime/... quando a origem vem por link");
    assert!(destino.join("estado.json").is_file(), "desk.json mapeado para estado.json");
    let copiado: serde_json::Value = serde_json::from_slice(
        &std::fs::read(destino.join("config.json")).unwrap()).unwrap();
    assert_eq!(Path::new(copiado["courses"][0]["path"].as_str().unwrap()),
        destino.join("learning/Courses/calc-sintetico"));
}

#[test]
fn origem_alterada_reprova_mudanca_durante_a_coleta() {
    let tmp = tempfile::tempdir().unwrap();
    let (mesa, runtime, _destino) = semear(tmp.path(), true);
    let coleta = crate::migracao_coleta::coletar(&mesa, &runtime).unwrap();
    assert!(crate::migracao_coleta::origem_alterada(&coleta.entradas).is_none());
    std::fs::write(runtime.join("desk.json"), br#"{"theme":"light","mudou":true}"#).unwrap();
    assert!(crate::migracao_coleta::origem_alterada(&coleta.entradas).is_some(),
        "mudanca na origem durante a copia precisa ser detectada");
}

#[test]
fn idioma_salvo_do_estado_nao_cria_pasta_do_porte() {
    if std::env::var("SUMMA_TESTE_FILHO_IDIOMA").as_deref() == Ok("1") {
        assert!(crate::idioma_salvo_do_estado().is_none());
        return;
    }
    let tmp = tempfile::tempdir().unwrap();
    let exe = std::env::current_exe().unwrap();
    let saida = std::process::Command::new(exe)
        .arg("idioma_salvo_do_estado_nao_cria_pasta_do_porte")
        .arg("--nocapture")
        .env("SUMMA_TESTE_FILHO_IDIOMA", "1")
        .env("HOME", tmp.path())
        .env("USERPROFILE", tmp.path())
        .env("XDG_CONFIG_HOME", tmp.path().join("xdg-config"))
        .env("APPDATA", tmp.path().join("roaming"))
        .env_remove("SUMMA_NATIVO_CASCA_DIR")
        .output()
        .unwrap();
    assert!(saida.status.success(), "filho: {}\n{}",
        String::from_utf8_lossy(&saida.stdout), String::from_utf8_lossy(&saida.stderr));
    let mut achou = Vec::new();
    fn andar(dir: &Path, achou: &mut Vec<PathBuf>) {
        if let Ok(leitura) = std::fs::read_dir(dir) {
            for item in leitura.flatten() {
                let caminho = item.path();
                if item.file_name() == std::ffi::OsStr::new("Summa Nativo") {
                    achou.push(caminho.clone());
                }
                if item.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                    andar(&caminho, achou);
                }
            }
        }
    }
    andar(tmp.path(), &mut achou);
    assert!(achou.is_empty(), "idioma_salvo_do_estado criou a pasta do porte: {achou:?}");
}

#[test]
fn salvar_runtime_diferente_da_casca_e_recusado() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = tmp.path().join("Summa Nativo");
    std::fs::create_dir_all(&dir).unwrap();
    let dir_txt = dir.to_string_lossy().into_owned();
    // Sem mexer (payload manda a própria pasta da casca) e vazio: passa.
    let intacto = serde_json::json!({"runtimePath": dir_txt});
    assert!(crate::config::erro_runtime_diferente(&intacto, &dir_txt, false).is_none());
    let vazio = serde_json::json!({"runtimePath": ""});
    assert!(crate::config::erro_runtime_diferente(&vazio, &dir_txt, false).is_none());
    let ausente = serde_json::json!({});
    assert!(crate::config::erro_runtime_diferente(&ausente, &dir_txt, false).is_none());
    // Outro caminho: recusa com o texto da fiel, em pt e em en.
    let outro = tmp.path().join("outro-lugar");
    let mudado = serde_json::json!({"runtimePath": outro.to_string_lossy()});
    assert_eq!(
        crate::config::erro_runtime_diferente(&mudado, &dir_txt, false).unwrap(),
        "A pasta de dados em uso não pode mudar agora. Reabra o aplicativo depois de alterar o runtime.");
    assert_eq!(
        crate::config::erro_runtime_diferente(&mudado, &dir_txt, true).unwrap(),
        "The data folder in use cannot change right now. Reopen the app after changing the runtime.");
}

#[test]
fn config_com_bom_migra_e_neutraliza_o_runtime() {
    let tmp = tempfile::tempdir().unwrap();
    let mesa = tmp.path().join("Mesa de Estudos");
    let runtime = tmp.path().join("runtime-fora");
    let destino = tmp.path().join("Summa Nativo");
    let config = format!("\u{feff}{{\"runtimePath\":\"{}\"}}", json_esc(&runtime));
    gravar(&mesa, "config.json", config.as_bytes());
    gravar(&runtime, "desk.json", br#"{"theme":"dark"}"#);
    migrar_para_pasta_propria(&destino, &mesa, &Progresso::default()).unwrap();
    let cfg: serde_json::Value = serde_json::from_slice(
        &std::fs::read(destino.join("config.json")).unwrap()).unwrap();
    assert_eq!(cfg["runtimePath"], destino.to_string_lossy().as_ref());
}

#[test]
fn sem_config_usa_o_runtime_que_a_160_anotou() {
    let tmp = tempfile::tempdir().unwrap();
    let base = tmp.path();
    let (mesa, runtime, destino) = semear(base, true);
    std::fs::remove_file(mesa.join("config.json")).unwrap();
    let anotar = |pasta: &Path| gravar(&mesa, "runtime-em-uso.json",
        format!(r#"{{"runtimePath":"{}"}}"#, json_esc(pasta)).as_bytes());

    // Pasta apagada: abre como app novo, sem erro.
    anotar(&base.join("sumiu"));
    assert!(migrar_para_pasta_propria(&destino, &mesa, &Progresso::default()).unwrap().copiados.is_empty());
    assert!(!destino.exists());

    anotar(&runtime);
    assert!(!migrar_para_pasta_propria(&destino, &mesa, &Progresso::default()).unwrap().copiados.is_empty());
    assert!(destino.join(format!("livros/{ID_LIVRO}/livro.pdf")).is_file());
}

#[test]
fn o_progresso_vai_de_zero_ao_fim_e_a_consulta_so_diz_sim_com_dados_a_copiar() {
    let tmp = tempfile::tempdir().unwrap();
    let mesa = tmp.path().join("Mesa de Estudos");
    let destino = tmp.path().join("Summa Nativo");
    assert!(!ha_o_que_copiar(&destino, &mesa), "sem a 1.5.3");
    gravar(&mesa, "runtime/desk.json", b"{}");
    gravar(&mesa, "runtime/livros/a.pdf", &[7u8; 200_000]);
    assert!(ha_o_que_copiar(&destino, &mesa));
    let progresso = Progresso::default();
    assert_eq!(progresso.parte(), 0.0);
    migrar_para_pasta_propria(&destino, &mesa, &progresso).unwrap();
    assert_eq!(progresso.parte(), 1.0);
    assert!(!ha_o_que_copiar(&destino, &mesa), "já copiado");
}
