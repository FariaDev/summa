// @ts-check
/* Desligamento ocioso do `opencode serve` (124–315 MB parado): depois de um
   período sem uso (`TUTOR_PRAZO_OCIOSO_MS`, 10 min) e somente quando não há
   resposta em curso, permissão/pergunta pendente, conversa lateral ou de livro
   ativa, tarefa de fundo nem login OAuth, derruba o processo do motor mantendo
   a UI conectada. Na próxima mensagem (ou ação do tutor), `garantirTutor()`
   religa o motor de forma transparente (~0,5 s) preservando o histórico salvo
   em disco e republicando MCP + instruções. */

/** Tempo parado até hibernar o `opencode serve` (10 minutos). */
export const TUTOR_PRAZO_OCIOSO_MS = 10 * 60 * 1000;

/**
 * Controlador de ociosidade do motor do tutor na janela principal.
 * @param {{
 *   prazoOciosoMs?: number,
 *   agora?: () => number,
 *   ponteSubida: () => boolean,
 *   estaOcupadoLocal: () => boolean,
 *   estaOcupadoRemoto?: () => Promise<boolean>,
 *   gravarEstado: () => Promise<void>,
 *   pararPonteSeOciosa: (ociosoMinMs: number) => Promise<boolean>,
 *   aoDormir: () => void,
 *   registrarReal?: (canal: string, detalhe: string) => void,
 * }} deps
 */
export function criarOciosidadeTutor(deps) {
  const prazoMs = Number.isFinite(Number(deps.prazoOciosoMs)) && Number(deps.prazoOciosoMs) > 0
    ? Number(deps.prazoOciosoMs)
    : TUTOR_PRAZO_OCIOSO_MS;
  const agora = typeof deps.agora === 'function' ? deps.agora : () => Date.now();
  const estaOcupadoRemoto = typeof deps.estaOcupadoRemoto === 'function' ? deps.estaOcupadoRemoto : async () => false;
  const registrarReal = typeof deps.registrarReal === 'function' ? deps.registrarReal : () => {};

  let estaDormindo = false;
  let desligando = false;
  let encerrado = false;
  let epoca = 0;
  let ultimaAtividadeMs = agora();
  /** @type {ReturnType<typeof setTimeout> | null} */
  let temporizador = null;
  /** @type {Promise<void> | null} */
  let promessaDesligar = null;

  function cancelarTemporizador() {
    if (temporizador !== null) {
      clearTimeout(temporizador);
      temporizador = null;
    }
  }

  function agendar(atrasoMs = prazoMs) {
    cancelarTemporizador();
    if (encerrado || estaDormindo || !deps.ponteSubida()) return;
    const espera = Math.max(1, Math.min(prazoMs, Math.ceil(atrasoMs)));
    temporizador = setTimeout(() => {
      temporizador = null;
      void tentarDormir();
    }, espera);
    /** @type {any} */ (temporizador)?.unref?.();
  }

  function marcarAtividade() {
    epoca += 1;
    ultimaAtividadeMs = agora();
    if (deps.ponteSubida() && !estaDormindo) agendar(prazoMs);
  }

  function aoSubir() {
    estaDormindo = false;
    epoca += 1;
    ultimaAtividadeMs = agora();
    agendar(prazoMs);
  }

  function aoPararManual() {
    cancelarTemporizador();
    estaDormindo = false;
    epoca += 1;
  }

  async function aguardarDesligamento() {
    if (promessaDesligar) await promessaDesligar.catch(() => {});
  }

  /**
   * Tenta hibernar o motor se o prazo venceu e todas as guardas passarem.
   * @returns {Promise<boolean>} `true` quando o motor foi colocado para dormir
   */
  async function tentarDormir() {
    if (encerrado || estaDormindo || desligando || !deps.ponteSubida()) return false;
    if (deps.estaOcupadoLocal()) {
      agendar(prazoMs);
      return false;
    }
    const decorrido = agora() - ultimaAtividadeMs;
    if (decorrido < prazoMs) {
      agendar(prazoMs - decorrido);
      return false;
    }

    const epocaAntes = epoca;
    desligando = true;
    let parouMesmo = false;
    const tarefa = (async () => {
      try {
        if (await estaOcupadoRemoto()) {
          agendar(prazoMs);
          return;
        }
        if (encerrado || epoca !== epocaAntes || !deps.ponteSubida() || deps.estaOcupadoLocal()) {
          agendar(prazoMs);
          return;
        }
        await deps.gravarEstado();
        if (encerrado || epoca !== epocaAntes || !deps.ponteSubida() || deps.estaOcupadoLocal()) {
          agendar(prazoMs);
          return;
        }
        const parado = await deps.pararPonteSeOciosa(prazoMs);
        if (parado === false) {
          /* O Rust acusou atividade recente, turno ou OAuth em outra janela. */
          agendar(prazoMs);
          return;
        }
        if (epoca !== epocaAntes || encerrado) {
          /* Nova atividade entrou enquanto o processo descia: deixa religar sem marcar dormindo. */
          deps.aoDormir();
          return;
        }
        estaDormindo = true;
        parouMesmo = true;
        deps.aoDormir();
        registrarReal('tutorOcioso', `opencode serve hibernado após ${Math.round(prazoMs / 1000)} s sem uso`);
      } catch (erro) {
        registrarReal('tutorOcioso', `hibernação adiada: ${erro instanceof Error ? erro.message : String(erro)}`);
        agendar(prazoMs);
      }
    })().finally(() => {
      desligando = false;
      if (promessaDesligar === tarefa) promessaDesligar = null;
    });
    promessaDesligar = tarefa;
    await tarefa;
    return parouMesmo;
  }

  function encerrar() {
    encerrado = true;
    cancelarTemporizador();
  }

  return {
    dormindo: () => estaDormindo,
    desligando: () => desligando,
    ultimaAtividadeMs: () => ultimaAtividadeMs,
    marcarAtividade,
    aoSubir,
    aoPararManual,
    aguardarDesligamento,
    tentarDormir,
    encerrar,
  };
}
