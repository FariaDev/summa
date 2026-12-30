// @ts-check
/* Diálogo de revisão do tutor (B.11 fatia 11, DECISÃO nº 9): porta do host
   fiel `desk/review-proposal-host.cjs` para o shim. O renderer fiel já tem
   o diálogo (`#review-dialog`, `openReviewProposal`/`finishProposal` em
   `src/review.mjs`): aqui mora só a parte do host — uma proposta por vez,
   prazo que responde `pending` sem fechar o diálogo, gravação só quando
   `proposalEnters` deixa, e cancelamento por troca de sessão. O executor
   da mesa chama `propor`; o renderer responde por `responder` (a ponte
   `desk.reviewProposalRespond` do shim-boot). */
import {descreverRecebido} from './figura-shim.mjs';

/** @typedef {{cursoId: string, conversaId: string, geracao: number, freeSessionId?: string}} EscopoRevisao */
/** @typedef {{question: string, attempt: string, difficulty: string, errorKind?: string}} CamposProposta */

const PRAZO_PADRAO_MS = 120000;
const STATUS_DO_RENDERER = new Set(['approved', 'edited', 'discarded', 'busy']);
const MAX_TURNO_CHARS = 4000;
const MAX_UNIAO_CHARS = 12000;
const MAX_TURNOS_POR_CONVERSA = 5;
const MAX_CONVERSAS_NA_LOJA = 5;

/**
 * Loja em memória das falas do aluno (B16): espelho de
 * `desk/src/student-turn.mts` da 1.5.3 — últimos 5 turnos por conversa,
 * LRU de 5 conversas, leitura conta como uso. Sem rede e sem modo de
 * falha: é a fonte dos turnos do host fiel
 * (`review-proposal-host.cjs:128`, `turnsOf` padrão). Texto vazio e
 * conversa sem Caderno (`revisaoPossivel: false`, a aba Livre) não entram.
 * @returns {{lembrar: (conversaId: unknown, texto: unknown, opcoes?: {revisaoPossivel?: boolean}) => void,
 *   turnos: (conversaId: unknown) => string[], texto: (conversaId: unknown) => string,
 *   esquecer: (conversaId?: unknown) => void}}
 */
export function criarLojaTurnosAluno() {
  /** @type {Map<string, string[]>} */
  const sessoes = new Map();
  /** @param {unknown} sessao @returns {string} */
  const chaveSessao = (sessao) => (typeof sessao === 'string' ? sessao : '');
  /** @param {string} chave @returns {string[] | undefined} */
  function tocar(chave) {
    const turnos = sessoes.get(chave);
    if (!turnos) return undefined;
    sessoes.delete(chave);
    sessoes.set(chave, turnos);
    return turnos;
  }
  return {
    lembrar(conversaId, texto, {revisaoPossivel = true} = {}) {
      const chave = chaveSessao(conversaId);
      const valor = typeof texto === 'string' ? texto : '';
      if (!revisaoPossivel || !chave || !valor.trim()) return;
      const turnos = sessoes.get(chave) || [];
      turnos.push(valor);
      if (turnos.length > MAX_TURNOS_POR_CONVERSA) turnos.splice(0, turnos.length - MAX_TURNOS_POR_CONVERSA);
      if (!sessoes.has(chave) && sessoes.size >= MAX_CONVERSAS_NA_LOJA) {
        for (const maisAntiga of sessoes.keys()) {
          sessoes.delete(maisAntiga);
          break;
        }
      }
      sessoes.delete(chave);
      sessoes.set(chave, turnos);
    },
    /** @param {unknown} conversaId @returns {string[]} */
    turnos(conversaId) {
      const turnos = tocar(chaveSessao(conversaId));
      return turnos ? [...turnos] : [];
    },
    /** @param {unknown} conversaId @returns {string} */
    texto(conversaId) {
      return this.turnos(conversaId).join('\n');
    },
    /** @param {unknown} [conversaId] */
    esquecer(conversaId) {
      if (conversaId === undefined) sessoes.clear();
      else sessoes.delete(chaveSessao(conversaId));
    },
  };
}

/* Os textos são os dos catálogos fiéis (`review.error.*` e
   `err.bridge.badPayload` em `desk/src/locales/{pt-BR,en}.json`): o host
   fiel fala pelo `message()` no idioma da UI, e o erro volta ao tutor pelo
   MCP no mesmo formato. */
const TEXTOS_REVISAO = {
  'pt-BR': {
    'review.error.sessionChanged': 'A sessão mudou; a proposta de revisão não foi gravada.',
    'review.error.free': 'A aba Livre não tem Caderno.',
    'review.error.questionRequired': 'Escreva a questão do item para guardar.',
    'review.error.itemInvalid': 'O cartão ficou sem questão; nada foi gravado.',
    'review.error.proposalStatus': 'Resposta da proposta inválida: recebido {received}; esperado approved, edited, discarded ou busy.',
    'err.bridge.badPayload': 'Pedido de {what} inválido: recebido {received}; esperado um objeto JSON.',
  },
  en: {
    'review.error.sessionChanged': 'The session changed; the review proposal was not saved.',
    'review.error.free': 'The Explore tab has no Notebook.',
    'review.error.questionRequired': 'Write the question for the item to save it.',
    'review.error.itemInvalid': 'The card was left without a question; nothing was saved.',
    'review.error.proposalStatus': 'Invalid proposal answer: received {received}; expected approved, edited, discarded, or busy.',
    'err.bridge.badPayload': 'Invalid {what} request: received {received}; expected a JSON object.',
  },
};

/** @param {string} texto @param {number} limite @returns {string} */
function primeirosCodePoints(texto, limite) {
  return [...texto].slice(0, limite).join('');
}

/** @param {string} texto @param {number} limite @returns {string} */
function ultimosCodePoints(texto, limite) {
  const pontos = [...texto];
  return limite >= pontos.length ? texto : pontos.slice(pontos.length - limite).join('');
}

/**
 * Turnos do aluno limitados à comparação do núcleo (o `reviewTurns` fiel):
 * até cinco, 4.000 caracteres cada, 12.000 na união.
 * @param {unknown} turnos
 * @returns {string[]}
 */
function turnosLimitados(turnos) {
  const cortados = (Array.isArray(turnos) ? turnos : [])
    .filter((turno) => typeof turno === 'string' && turno.trim())
    .slice(-5)
    .map((turno) => primeirosCodePoints(turno, MAX_TURNO_CHARS));
  let orcamento = MAX_UNIAO_CHARS;
  const mantidos = [];
  for (let indice = cortados.length - 1; indice >= 0 && orcamento > 0; indice -= 1) {
    const turno = cortados[indice];
    const parte = [...turno].length > orcamento ? ultimosCodePoints(turno, orcamento) : turno;
    mantidos.unshift(parte);
    orcamento -= [...parte].length;
  }
  return mantidos;
}

/**
 * @param {{status: string, saved?: boolean, item?: any, reason?: string}} entrada
 * @returns {{proposed: true, status: string, saved: boolean, item: any, reason?: string}}
 */
function resultadoDoAgente({status, saved = false, item = null, reason = ''}) {
  /** @type {{proposed: true, status: string, saved: boolean, item: any, reason?: string}} */
  const saida = {proposed: true, status, saved, item};
  if (reason) saida.reason = reason;
  return saida;
}

/** O agente vê nome e página; o caminho fica no arquivo (o `publicItem` fiel). @param {any} item @returns {any} */
function itemPublico(item) {
  if (!item) return null;
  const ref = item.ref || {};
  return {
    question: item.question, attempt: item.attempt, difficulty: item.difficulty,
    errorKind: item.errorKind, ref: {name: ref.name, page: ref.page},
  };
}

/**
 * @param {{
 *   escopoAtual: () => EscopoRevisao,
 *   emNavegacao?: () => boolean,
 *   emEncerramento?: () => boolean,
 *   livre?: (escopo: EscopoRevisao) => boolean,
 *   lojaTurnos?: {turnos: (conversaId: string) => string[]},
 *   turnosDoAluno?: (escopo: EscopoRevisao) => Promise<unknown> | unknown,
 *   normalizarItem: (bruto: any) => any,
 *   salvarItem: (escopo: EscopoRevisao, item: any) => Promise<unknown>,
 *   idioma?: () => string,
 *   nucleoRevisao: {proposalNote: (nota: string, turno: string) => string, proposalEnters: (status: string) => boolean, fitQuestion: (texto: string) => string, fitAttempt: (texto: string) => string, fitDifficulty: (texto: string) => string},
 *   registrarReal: (nome: string, detalhe: unknown) => void,
 *   timeoutMs?: number,
 *   gerarId?: () => string,
 * }} deps
 */
export function criarHostRevisao(deps) {
  /** @type {Map<string, any>} */
  const pendentes = new Map();
  /** @type {Set<(carga: any) => void>} */
  const ouvintesProposta = new Set();
  /** @type {Set<(carga: any) => void>} */
  const ouvintesCancelamento = new Set();
  const prazoMs = Number.isFinite(deps.timeoutMs) && /** @type {number} */ (deps.timeoutMs) > 0
    ? /** @type {number} */ (deps.timeoutMs) : PRAZO_PADRAO_MS;
  const gerarId = deps.gerarId || (() => (
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID() : `revisao-${Date.now().toString(36)}-${pendentes.size}`
  ));

  /** @param {string} chave @param {Record<string, string>} [variaveis] @returns {string} */
  function texto(chave, variaveis = {}) {
    const idioma = deps.idioma?.() === 'en' ? 'en' : 'pt-BR';
    const modelo = TEXTOS_REVISAO[idioma][chave] || TEXTOS_REVISAO['pt-BR'][chave] || chave;
    return modelo.replace(/\{(\w+)\}/g, (_match, nome) => String(variaveis[nome] ?? `{${nome}}`));
  }

  /** @returns {EscopoRevisao} */
  function escopoAtual() {
    const bruto = deps.escopoAtual() || {};
    return {
      cursoId: String(bruto.cursoId || ''),
      conversaId: String(bruto.conversaId || ''),
      geracao: Number(bruto.geracao) || 0,
      freeSessionId: String(bruto.freeSessionId || ''),
    };
  }

  /** @param {EscopoRevisao} escopo @returns {boolean} */
  function escopoVigente(escopo) {
    /* O `activityScopeIsCurrent` fiel (`boot-host.mts:261`) é falso durante a
       navegação (`!live.navInFlight`), no encerramento (`!live.quitting`) e
       quando a sessão Livre ativa muda (só na Livre). */
    if (typeof deps.emNavegacao === 'function' && deps.emNavegacao() === true) return false;
    if (typeof deps.emEncerramento === 'function' && deps.emEncerramento() === true) return false;
    const atual = escopoAtual();
    return escopo.cursoId === atual.cursoId && escopo.conversaId === atual.conversaId && escopo.geracao === atual.geracao
      && (atual.cursoId === 'mesa-free' ? (escopo.freeSessionId || '') === atual.freeSessionId : true);
  }

  /** @param {any} job @param {any} resultado */
  function responderAgente(job, resultado) {
    if (job.timer) clearTimeout(job.timer);
    if (job.respondida) return;
    job.respondida = true;
    job.resolver(resultado);
  }

  /** @param {string} id @param {any} resultado @returns {boolean} */
  function liquidar(id, resultado) {
    const job = pendentes.get(id);
    if (!job) return false;
    pendentes.delete(id);
    responderAgente(job, resultado);
    return true;
  }

  /** Prazo/turno abortado: responde ao tutor sem fechar o diálogo (o fiel). @param {string} id @param {string} motivo */
  function desanexar(id, motivo) {
    const job = pendentes.get(id);
    if (job) responderAgente(job, resultadoDoAgente({status: 'pending', reason: motivo}));
  }

  /** Cancela com aviso ao renderer antes da liquidação (o `close` do diálogo é síncrono no fiel). @param {string} id @param {string} motivo */
  function cancelar(id, motivo) {
    if (!pendentes.has(id)) return;
    for (const fn of ouvintesCancelamento) {
      try { fn({id, reason: motivo}); } catch { /* ouvinte não derruba o host */ }
    }
    liquidar(id, resultadoDoAgente({status: 'pending', reason: motivo}));
  }

  /**
   * Versão dos campos do modelo (o `proposalFields` fiel): a pergunta vai
   * intacta; tentativa e dificuldade só passam se forem fala do aluno.
   * @param {any} bruto @param {unknown} turnos
   * @returns {CamposProposta}
   */
  function camposDaProposta(bruto, turnos) {
    if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) {
      throw new Error(texto('err.bridge.badPayload', {what: 'review-proposal', received: descreverRecebido(bruto)}));
    }
    const fronteira = (/** @type {unknown} */ valor) => (typeof valor === 'string' ? valor.normalize('NFC').trim() : '');
    const nucleo = deps.nucleoRevisao;
    const question = nucleo.fitQuestion(fronteira(bruto.question));
    if (!question) throw new Error(texto('review.error.questionRequired'));
    const revisados = turnosLimitados(turnos);
    /** @param {string} nota @param {(texto: string) => string} encaixe @returns {string} */
    const notaDosTurnos = (nota, encaixe) => {
      const cortada = encaixe(nota);
      for (const turno of revisados) {
        const achada = nucleo.proposalNote(cortada, turno);
        if (achada) return achada;
      }
      return '';
    };
    const attempt = notaDosTurnos(fronteira(bruto.attempt), nucleo.fitAttempt);
    const difficulty = notaDosTurnos(fronteira(bruto.difficulty), nucleo.fitDifficulty);
    if (typeof bruto.attempt === 'string' && bruto.attempt.trim() && !attempt) {
      deps.registrarReal('mesa.proporRevisao', 'tentativa proposta não é fala do aluno e foi descartada');
    }
    if (typeof bruto.difficulty === 'string' && bruto.difficulty.trim() && !difficulty) {
      deps.registrarReal('mesa.proporRevisao', 'dificuldade proposta não é fala do aluno e foi descartada');
    }
    return {
      question, attempt, difficulty,
      errorKind: typeof bruto.errorKind === 'string' ? bruto.errorKind : undefined,
    };
  }

  /**
   * Abre o diálogo para o aluno e espera a decisão (o `propose` fiel).
   * Os turnos vêm da loja em memória (`lojaTurnos`, B16 fechado): leitura
   * síncrona sem modo de falha, como o `studentTurns(scope.conversationId)`
   * padrão do host fiel. Sem loja, o `turnosDoAluno` injetado pode demorar
   * e a falha entra no log nomeada (caminho dos testes). O prazo e o
   * `watchAbort` só começam DEPOIS da entrega (B12): sem
   * isso, um prazo vencido durante a busca de turnos respondia `pending`
   * e o diálogo abria fantasma. Sessão trocada durante a busca devolve
   * `pending`/`session` sem entregar nada; sem ouvinte que receba a
   * entrega, `pending`/`window` imediato (B13).
   * @param {any} bruto
   * @param {{signal?: AbortSignal, foraDaTela?: boolean}} [opcoes] o cancelamento do cliente MCP (B10); `foraDaTela`: quem pediu não é a conversa aberta
   * @returns {Promise<any>} o payload que volta ao MCP `mesa`
   */
  async function propor(bruto, opcoes = {}) {
    const escopo = escopoAtual();
    if (opcoes.foraDaTela === true || !escopoVigente(escopo)) throw new Error(texto('review.error.sessionChanged'));
    if (deps.livre?.(escopo)) throw new Error(texto('review.error.free'));
    if (pendentes.size) return resultadoDoAgente({status: 'busy', reason: 'open'});
    let turnos = [];
    if (deps.lojaTurnos) {
      /* B16: a loja em memória é a fonte fiel — esta leitura não tem
         rede nem falha; o `turnosDoAluno` injetado nem é chamado. */
      turnos = deps.lojaTurnos.turnos(escopo.conversaId);
    } else {
      try {
        turnos = deps.turnosDoAluno ? await deps.turnosDoAluno(escopo) : [];
      } catch (erro) {
        deps.registrarReal('mesa.proporRevisao', `turnos do aluno indisponíveis: ${erro instanceof Error ? erro.message : String(erro)}`);
        turnos = [];
      }
    }
    /** @type {CamposProposta} */
    let campos;
    try {
      campos = camposDaProposta(bruto, turnos);
    } catch (erro) {
      deps.registrarReal('mesa.proporRevisao', `proposta recusada: ${erro instanceof Error ? erro.message : String(erro)}`);
      throw erro;
    }
    if (opcoes.signal?.aborted) return resultadoDoAgente({status: 'pending', reason: 'cancelled'});
    if (!escopoVigente(escopo)) return resultadoDoAgente({status: 'pending', reason: 'session'});
    if (pendentes.size) return resultadoDoAgente({status: 'busy', reason: 'open'});
    const id = gerarId();
    /** @type {(resultado: any) => void} */
    let resolver = () => {};
    const feito = new Promise((resolve) => { resolver = resolve; });
    /** @type {any} */
    const job = {resolver, escopo, timer: null, respondida: false};
    pendentes.set(id, job);
    const carga = {id, ...campos};
    let entregues = 0;
    for (const fn of ouvintesProposta) {
      try { fn(carga); entregues += 1; } catch { /* ouvinte não derruba o host */ }
    }
    if (!entregues) {
      liquidar(id, resultadoDoAgente({status: 'pending', reason: 'window'}));
      return feito;
    }
    deps.registrarReal('mesa.proporRevisao', `diálogo aberto id=${id}`);
    /* Um cancelamento durante a entrega já liquidou: não abre prazo. */
    if (!pendentes.has(id) || job.respondida) return feito;
    job.timer = setTimeout(() => desanexar(id, 'timeout'), prazoMs);
    if (job.timer && typeof job.timer.unref === 'function') job.timer.unref();
    if (opcoes.signal) {
      opcoes.signal.addEventListener('abort', () => desanexar(id, 'cancelled'), {once: true});
    }
    return feito;
  }

  /**
   * A resposta do renderer (`approved`/`edited`/`discarded`/`busy`).
   * Aprovar/editar grava de verdade; descartar não grava nada.
   * @param {any} carga
   * @returns {Promise<any>}
   */
  async function responder(carga) {
    const id = typeof carga?.id === 'string' ? carga.id : '';
    const job = pendentes.get(id);
    if (!job) return {ok: false, stale: true};
    const status = typeof carga.status === 'string' ? carga.status : '';
    if (!STATUS_DO_RENDERER.has(status)) {
      liquidar(id, resultadoDoAgente({status: 'discarded', reason: 'status'}));
      return {ok: false, error: texto('review.error.proposalStatus', {received: status || 'vazio'})};
    }
    if (!escopoVigente(job.escopo)) {
      liquidar(id, resultadoDoAgente({status: 'pending', reason: 'session'}));
      return {ok: false, stale: true};
    }
    if (!deps.nucleoRevisao.proposalEnters(status)) {
      const agente = resultadoDoAgente({status, reason: status === 'busy' ? 'open' : ''});
      liquidar(id, agente);
      return {ok: true, ...agente};
    }
    const item = deps.normalizarItem(carga.item);
    if (!item) {
      liquidar(id, resultadoDoAgente({status: 'discarded', reason: 'invalid'}));
      deps.registrarReal('mesa.proporRevisao', 'resposta sem questão válida: nada gravado');
      return {ok: false, error: texto('review.error.itemInvalid')};
    }
    /* B11: o retorno do save é a lista do caderno — o `finishProposal` do
       renderer consome `result.items` para refrescar a janela. */
    let items;
    try {
      items = await deps.salvarItem(job.escopo, item);
    } catch (erro) {
      liquidar(id, resultadoDoAgente({status: 'discarded', reason: 'save'}));
      return {ok: false, error: erro instanceof Error ? erro.message : String(erro)};
    }
    const agente = resultadoDoAgente({status, saved: true, item: itemPublico(item)});
    liquidar(id, agente);
    deps.registrarReal('mesa.proporRevisao', `card gravado status=${status}`);
    return {ok: true, ...agente, items};
  }

  /** Cancela todas as propostas vivas (troca de sessão: motivo `session`). @param {string} motivo */
  function cancelarTudo(motivo) {
    for (const id of [...pendentes.keys()]) cancelar(id, motivo);
  }

  return {
    propor,
    responder,
    cancelarTudo,
    /** @param {(carga: any) => void} fn @returns {() => void} */
    aoPropor(fn) {
      ouvintesProposta.add(fn);
      return () => { ouvintesProposta.delete(fn); };
    },
    /** @param {(carga: any) => void} fn @returns {() => void} */
    aoCancelar(fn) {
      ouvintesCancelamento.add(fn);
      return () => { ouvintesCancelamento.delete(fn); };
    },
    /** @returns {number} propostas vivas (ainda sem liquidação) */
    pendentesCount: () => pendentes.size,
  };
}
