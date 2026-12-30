use super::*;
use std::collections::{HashMap, VecDeque};
use std::sync::{Mutex, MutexGuard};

pub(crate) const SERVE: &str =
    "/Users/alguem/.opencode/bin/opencode serve --hostname 127.0.0.1 --port 0";
pub(crate) const USER_SERVE: &str =
    "/Users/alguem/.opencode/bin/opencode serve --hostname 127.0.0.1 --port 4096";
pub(crate) const BINARY: &str = "/Users/alguem/.opencode/bin/opencode";
pub(crate) const START: &str = "Wed Nov  4 15:00:00 2026";
pub(crate) const OWNER_START: &str = "Wed Nov  4 14:59:00 2026";
pub(crate) const OWNER_PID: u32 = 7000;
pub(crate) const CHILD_PID: u32 = 4242;

pub(crate) fn entrada_base() -> Entrada {
    Entrada {
        pid: CHILD_PID,
        pgid: CHILD_PID,
        binary: BINARY.to_string(),
        command_line: SERVE.to_string(),
        start_time: START.to_string(),
        owner_pid: OWNER_PID,
        owner_start_time: OWNER_START.to_string(),
        stopping: false,
    }
}

pub(crate) fn info(command_line: &str, start_time: &str) -> InfoProcesso {
    InfoProcesso {
        command_line: command_line.to_string(),
        start_time: start_time.to_string(),
    }
}

pub(crate) fn runtime(nome: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("summa-orfaos-{nome}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    dir
}

struct EstadoFalso {
    filho_vivo: bool,
    filho_info: Option<InfoProcesso>,
    dono_info: Option<InfoProcesso>,
    sinais: Vec<AlvoSinal>,
    leituras: Vec<u32>,
    falhar_term: bool,
    morrer_no_term: bool,
    tarefas: Vec<Box<dyn FnOnce() + Send>>,
}

pub(crate) struct MundoFalso(Mutex<EstadoFalso>);

impl MundoFalso {
    pub(crate) fn novo(
        filho_info: Option<InfoProcesso>,
        dono_info: Option<InfoProcesso>,
        morrer_no_term: bool,
    ) -> Arc<Self> {
        Arc::new(Self(Mutex::new(EstadoFalso {
            filho_vivo: true,
            filho_info,
            dono_info,
            sinais: Vec::new(),
            leituras: Vec::new(),
            falhar_term: false,
            morrer_no_term,
            tarefas: Vec::new(),
        })))
    }

    fn estado(&self) -> MutexGuard<'_, EstadoFalso> {
        self.0.lock().unwrap()
    }

    pub(crate) fn sinais(&self) -> Vec<AlvoSinal> {
        self.estado().sinais.clone()
    }

    pub(crate) fn leituras(&self) -> Vec<u32> {
        self.estado().leituras.clone()
    }

    pub(crate) fn disparar(&self) {
        let tarefas: Vec<_> = {
            let mut e = self.estado();
            std::mem::take(&mut e.tarefas)
        };
        for tarefa in tarefas {
            tarefa();
        }
    }

    pub(crate) fn definir_filho(&self, info: Option<InfoProcesso>, vivo: bool) {
        let mut e = self.estado();
        e.filho_info = info;
        e.filho_vivo = vivo;
    }
}

impl Mundo for MundoFalso {
    fn ler(&self, pid: u32) -> Option<InfoProcesso> {
        let mut e = self.estado();
        e.leituras.push(pid);
        if pid == OWNER_PID {
            return e.dono_info.clone();
        }
        if pid == CHILD_PID {
            if e.filho_vivo {
                return e.filho_info.clone();
            }
            return None;
        }
        None
    }

    fn existe(&self, pid: u32) -> bool {
        let e = self.estado();
        if pid == OWNER_PID {
            return e.dono_info.is_some();
        }
        if pid == CHILD_PID {
            return e.filho_vivo;
        }
        false
    }

    fn matar(&self, alvo: &AlvoSinal) -> Result<(), String> {
        let mut e = self.estado();
        e.sinais.push(alvo.clone());
        if alvo.pid == CHILD_PID {
            if alvo.sinal == Sinal::Term && e.falhar_term {
                return Err("falha falsa".into());
            }
            if alvo.sinal == Sinal::Kill || e.morrer_no_term {
                e.filho_vivo = false;
            }
        }
        Ok(())
    }

    fn agendar(&self, _atraso: Duration, tarefa: Box<dyn FnOnce() + Send>) {
        self.estado().tarefas.push(tarefa);
    }
}

pub(crate) struct LeituraFalsa(Mutex<HashMap<u32, VecDeque<Option<InfoProcesso>>>>);

impl LeituraFalsa {
    pub(crate) fn nova() -> Self {
        Self(Mutex::new(HashMap::new()))
    }

    pub(crate) fn programar(&self, pid: u32, respostas: Vec<Option<InfoProcesso>>) {
        self.0.lock().unwrap().insert(pid, respostas.into());
    }

    pub(crate) fn ler(&self, pid: u32) -> Option<InfoProcesso> {
        let mut mapa = self.0.lock().unwrap();
        let fila = mapa.get_mut(&pid)?;
        if fila.len() > 1 {
            fila.pop_front().unwrap()
        } else {
            fila.front().cloned().flatten()
        }
    }
}

impl Recolha {
    pub(crate) fn skipped_reason(&self) -> Option<&str> {
        self.pulados.first().map(|p| p.motivo.as_str())
    }

    pub(crate) fn skipped_len(&self) -> usize {
        self.pulados.len()
    }

    pub(crate) fn killed_len(&self) -> usize {
        self.recolhidos.len()
    }
}
