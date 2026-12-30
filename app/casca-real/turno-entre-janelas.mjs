// @ts-check
/* A resposta do chat lateral continua quando ele muda de janela. Na 1.5.3 a
   janela solta é filha da principal e o motor é um só; aqui cada janela tem o seu
   tradutor. Cada uma guarda os quadros crus do turno em curso, e a que assume os
   refaz: mostra o que já chegou e segue, sem mandar a pergunta outra vez. */

const FIM = new Set([
  'session.execution.succeeded', 'session.execution.interrupted', 'session.execution.failed', 'session.error', 'session.idle',
]);
const COMECO = /^session\.(execution\.started|step\.started|text\.|reasoning\.|tool\.)/;
const MAX_QUADROS = 50000;
const MAX_SESSOES = 8;

/** @typedef {{quadros: any[], fimEm: number | null}} TurnoGravado */

/**
 * @param {{agora: () => number}} deps
 * @example
 * const gravador = criarGravadorDeTurnos({agora: Date.now});
 * gravador.ouvindo();
 * gravador.receber({type: 'session.text.delta', data: {sessionID: 'ses_1', delta: 'oi'}, ordem: 7});
 * gravador.quadrosDe({status: 'accepted', at: Date.now()}, 'ses_1'); // [o quadro]
 */
export function criarGravadorDeTurnos({agora}) {
  /** @type {Map<string, TurnoGravado>} */
  let sessoes = new Map();
  /** Desde quando nenhum quadro se perdeu; infinito enquanto ninguém escuta. */
  let desde = Infinity;
  let ate = 0;
  let perdeu = false;

  function limpar() {
    sessoes.clear();
    if (desde === Infinity) return;
    desde = agora() + 1;
    perdeu = true;
  }

  /** @param {any} quadro */
  function guardar(quadro) {
    const sessao = String(quadro.data.sessionID);
    const terminou = FIM.has(quadro.type);
    let turno = sessoes.get(sessao);
    if (turno && turno.fimEm !== null) {
      if (!COMECO.test(quadro.type)) return;
      turno = undefined;
    }
    if (!turno) {
      turno = {quadros: [], fimEm: null};
      sessoes.delete(sessao);
      sessoes.set(sessao, turno);
      if (sessoes.size > MAX_SESSOES) sessoes.delete(/** @type {string} */ (sessoes.keys().next().value));
    }
    turno.quadros.push(quadro);
    if (terminou) turno.fimEm = agora();
    if (turno.quadros.length > MAX_QUADROS) limpar();
  }

  return {
    /** A escuta começou. */
    ouvindo() { if (desde === Infinity) desde = agora(); },
    /** Quadros se perderam (a conexão caiu) ou os guardados não valem mais. */
    limpar,
    /** O turno desta sessão acabou e já está no disco. @param {string} sessao */
    esquecer(sessao) { sessoes.delete(sessao); },
    /** @param {any} quadro */
    receber(quadro) {
      if (desde === Infinity) return;
      ate = Math.max(ate, Number(quadro.ordem) || 0);
      guardar(quadro);
    },
    /** O que a outra janela precisa para assumir; `null` se nada foi ouvido. */
    exportar() { return desde === Infinity ? null : {desde, ate, sessoes: [...sessoes]}; },
    /** Junta o que a outra janela guardou com o que esta já ouviu. @param {any} herdado */
    juntar(herdado) {
      if (!herdado || perdeu || desde === Infinity) return;
      const meus = [...sessoes.values()].flatMap((turno) => turno.quadros)
        .filter((quadro) => quadro.ordem > herdado.ate).sort((a, b) => a.ordem - b.ordem);
      sessoes = new Map(herdado.sessoes);
      desde = herdado.desde;
      ate = Math.max(ate, herdado.ate);
      for (const quadro of meus) guardar(quadro);
    },
    /**
     * Os quadros da resposta à última pergunta aceita, ou `null` se algum pode
     * ter se perdido (a entrega fica incerta).
     * @param {{status?: string, at?: number} | null | undefined} entrega
     * @param {string} sessao
     * @param {Set<string>} [anteriores] ids das respostas de antes da pergunta
     * @returns {any[] | null}
     */
    quadrosDe(entrega, sessao, anteriores = new Set()) {
      const at = Number(entrega?.at);
      if (entrega?.status !== 'accepted' || !(desde <= at)) return null;
      const turno = sessoes.get(sessao);
      if (!turno) return [];
      const ids = turno.quadros.filter((q) => q.type === 'session.text.delta').map((q) => String(q.data?.assistantMessageID || ''));
      /* O turno guardado pode ser o de antes, quando deste ainda não veio nada. */
      const deAntes = ids.some((id) => anteriores.has(id)) || (turno.fimEm !== null && turno.fimEm < at && !ids.length);
      return deAntes ? [] : turno.quadros;
    },
  };
}
