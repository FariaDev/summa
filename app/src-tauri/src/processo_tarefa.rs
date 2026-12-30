//! Job Object do Windows para o servidor do OpenCode: quando a Summa cai ou é
//! encerrada à força, o sistema fecha o último identificador da tarefa e leva
//! junto o `cmd.exe`, o `node.exe` e o `opencode.exe`.

use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::process::Child;
use windows::Win32::Foundation::HANDLE;
use windows::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
    SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
};

/// Enquanto este valor vive, o filho vive; ao soltá-lo, o Windows encerra o
/// filho e tudo que ele abriu.
pub(crate) struct Tarefa(#[allow(dead_code)] OwnedHandle);

/// Prende o filho a uma tarefa nova. Quem ele abrir antes desta chamada fica de
/// fora, por isso ela vem logo depois do `spawn`.
pub(crate) fn prender(filho: &Child) -> windows::core::Result<Tarefa> {
    unsafe {
        let cru = CreateJobObjectW(None, None)?;
        let tarefa = Tarefa(OwnedHandle::from_raw_handle(cru.0));
        let mut limites = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
        limites.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        SetInformationJobObject(
            cru,
            JobObjectExtendedLimitInformation,
            (&raw const limites).cast(),
            std::mem::size_of_val(&limites) as u32,
        )?;
        AssignProcessToJobObject(cru, HANDLE(filho.as_raw_handle()))?;
        Ok(tarefa)
    }
}

#[cfg(test)]
mod testes {
    use std::process::{Command, Stdio};
    use std::time::{Duration, Instant};

    #[test]
    fn soltar_a_tarefa_encerra_o_filho() {
        let mut filho = Command::new("powershell")
            .args(["-NoProfile", "-Command", "Start-Sleep 60"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .expect("processo de prova");
        let tarefa = super::prender(&filho).expect("prender o filho");
        assert!(filho.try_wait().unwrap().is_none(), "o filho segue vivo com a tarefa aberta");
        drop(tarefa);
        let limite = Instant::now() + Duration::from_secs(10);
        while filho.try_wait().unwrap().is_none() {
            if Instant::now() >= limite {
                let _ = filho.kill();
                panic!("o filho sobreviveu à tarefa");
            }
            std::thread::sleep(Duration::from_millis(50));
        }
    }
}
