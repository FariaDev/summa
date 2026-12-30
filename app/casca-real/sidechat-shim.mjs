// @ts-check
import {
  criarTradutorTutor, idDoFioDeMensagem, lerHistoricoVisivelTutor, mensagemTutor,
  tituloSessaoServidorTutor, catalogoDoServe, compilarSelecao, selecaoDeMudanca,
} from './tutor-fake.mjs';
import {classificarRespostaHttp} from './tutor-falhas.mjs';
import {blocoDeCadernos, linhasDoContexto} from './contexto-estudo.mjs';
import {TEXTO_OPENCODE_AUSENTE, abrirConversaNoServe, pastaDaConversa, publicarInstrucoesTutor, registrarMarcaDeTurno} from './apoio-shim.mjs';
import {LOJA_CONVERSA_MAX_TURNOS, atualizarConversaNaVez, lerConversaNativa, mensagensAteAPergunta, recuperarConversaNativa} from './loja-conversa.mjs';
import {naFilaDaConversa} from './fila-conversa.mjs';
import {criarTurnoPrincipal} from './turno-principal.mjs';
import {criarGravadorDeTurnos} from './turno-entre-janelas.mjs';
import {externalizarMensagensDaConversa, resolverMensagensDaConversa} from './anexos-conversa.mjs';
import {injetarMarcasTurno, normalizarMarcasTurno, podarMarcasTurno} from './marcas-turno.mjs';
import {comporPromptTutor, garantirMcpMesaNaPasta, mensagemFalhaMcp, registrarMcpMesaNaPasta} from './tutor-mcp-shim.mjs';
import {montarInstrucoesTutor} from './instrucoes-tutor.mjs';
import {ehUuidTutor, uuidDeterministicoDe} from './loja-tutor.mjs';
import {markTutorPrompt, visibleHistory} from './src/agents/tutor-prompt-text.mjs';
import {analisarDescritorNativo, criarDescritorNativo, ehUuidConversa, lateralDoDisco, montarDescritorLateralFiel, nomeDeCaminhoNativo, nomeDescritorNativo, nativoDeLateralAntigo, previaDeMensagens} from './conversa-lateral.mjs';
import {existeDescritorLateral, gravarDescritorLateral, gravarIndiceLateral, lerLojaAntiga, lerLojaLateral, maiorNumeroSessaoLateral, removerLojaAntiga, validarIndiceLateral} from './loja-lateral.mjs';

/* Chat lateral do porte (B.11 fatia 5): o manager da 1.5.3
   (`desk/sidechat-manager.cjs` + `desk/sidechat-store.cjs` +
   `desk/sidechat-host.cjs`) sobre o tutor fake determinístico das fatias
   anteriores. O renderer é o transplantado fiel (`casca-real/src/sidechat/`):
   este módulo é só o host — descritores, envelope de contexto, entrega,
   eventos e cartões — com as decisões do núcleo `core/sidechat.bend`
   espelhadas em JS puro (mesmo padrão dos outros shims embutidos, que não
   importam os núcleos gerados). A sessão do servidor é uma sessão opencode
   própria do fake, fora da conversa principal; o SSE global é roteado por
   `sessionID` (o tradutor lateral é uma segunda instância do tradutor B.8). */

const ID_LATERAL_RE = /^sc-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_RASCUNHO = 100000;
/* Abaixo do prazo do pedido entre janelas (`lateral-solta-shim.mjs`). */
const PRAZO_ENVIO_NA_TROCA_MS = 7000;
const MAX_REFS = 2;
const MAX_CAMINHO = 4096;
const MAX_PAGINA = 100000;
const MAX_DIALOGOS = 32;
const MAX_ID_MENSAGEM = 200;
const MAX_MENSAGENS = 5000;
const MAX_BYTES_MENSAGENS = 12 * 1024 * 1024;
export const CONTEXT_START = '[Contexto do chat lateral]';
const CONTEXT_END = '[Fim do contexto do chat lateral]';
export const CONTEXT_END_MARKER = `\n${CONTEXT_END}\n\n`;
const DISPLAY_ROLES = new Set(['user', 'assistant', 'toolResult']);

/** Textos que o host fiel monta na língua do tutor (`languageHost.tutorT`):
 *  os valores dos catálogos `desk/src/locales/{pt-BR,en}.json` das chaves que
 *  o digest e os erros do lateral usam. */
const TEXTOS_TUTOR = {
  'pt-BR': {
    'sidechatctx.main': '- conversa principal: {session}',
    'sidechatctx.copied': '- copiado em: {at}',
    'sidechatctx.history': '[Chat principal até aqui]',
    'sidechatctx.roleUser': 'você',
    'sidechatctx.roleAssistant': 'assistente',
    'send.imageOnly': 'Responda de acordo com a imagem que mandei.',
    'quiz.sentQuiz': 'Resultado do quiz enviado ao tutor.',
    'quiz.sentAsk': 'Respostas enviadas ao tutor.',
  },
  en: {
    'sidechatctx.main': '- main conversation: {session}',
    'sidechatctx.copied': '- copied at: {at}',
    'sidechatctx.history': '[Main chat so far]',
    'sidechatctx.roleUser': 'you',
    'sidechatctx.roleAssistant': 'assistant',
    'send.imageOnly': 'Answer according to the image I sent.',
    'quiz.sentQuiz': 'Quiz result sent to the tutor.',
    'quiz.sentAsk': 'Answers sent to the tutor.',
  },
};

/** @param {unknown} value @returns {boolean} */
function ehObjetoLateral(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** @param {unknown} value @param {number} [max] @returns {string} */
function umaLinhaLateral(value, max = 0) {
  const texto = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  return max > 0 ? texto.slice(0, max) : texto;
}

/* ----- espelhos do núcleo `core/sidechat.bend` (host puro, sem I/O) ----- */

/** `scoped`: mesma conversa principal E mesma matéria. */
export function escopoConfere(sessaoDescritor, sessaoAtual, cursoDescritor, cursoAtual) {
  return sessaoDescritor === sessaoAtual && cursoDescritor === cursoAtual;
}

/** `canPrompt`: sem turno em andamento nem envio em voo. */
export function podeEnviarLateral(busy, emVoo) {
  return busy !== true && emVoo !== true;
}

/** `contextChanged`: o bloco vai quando a chave entregue difere da atual. */
export function contextoMudou(chaveEntregue, chaveAtual) {
  return String(chaveEntregue || '') !== String(chaveAtual || '');
}

/** `recoversTo`: só `transmitting` vira `uncertain`; o resto fica. */
export function statusRecuperadoLateral(status) {
  return status === 'transmitting' ? 'uncertain' : status;
}

/**
 * O texto de exibição de uma fala do usuário, espelho do `displayUserText`
 * fiel (`sidechat-store.cjs`): corta o envelope, esvazia a fala de só-imagem
 * e rotula o resultado do cartão.
 * @param {unknown} text o texto gravado (com envelope, se houver)
 * @param {string} idioma 'pt-BR' ou 'en'
 * @returns {string} o texto que a tela mostra
 */
/**
 * O servidor não guarda os cadernos de cada fala: ao trocar o histórico pelo
 * dele, os cartões passam para a mesma fala, casada pelo texto do fim ao começo.
 * @param {any[]} atuais @param {any[]} lista @param {string} idioma @returns {any[]}
 */
export function manterCadernos(atuais, lista, idioma) {
  const fala = (/** @type {any} */ m) => textoVisivelLateral((Array.isArray(m.content) ? m.content : [])
    .map((/** @type {any} */ parte) => (parte?.type === 'text' ? String(parte.text ?? '') : '')).join(''), idioma).trim();
  const donas = atuais.filter((m) => m?.role === 'user');
  return lista.reduceRight((saida, m) => {
    let nova = m;
    if (m?.role === 'user') {
      const texto = fala(m);
      let onde = donas.length - 1;
      while (onde >= 0 && fala(donas[onde]) !== texto) onde -= 1;
      if (onde >= 0) {
        const {notebooks} = donas[onde];
        donas.length = onde;
        if (Array.isArray(notebooks) && notebooks.length && !m.notebooks) nova = {...m, notebooks};
      }
    }
    saida.unshift(nova);
    return saida;
  }, /** @type {any[]} */ ([]));
}

export function textoVisivelLateral(text, idioma) {
  if (typeof text !== 'string') return '';
  const t = (/** @type {string} */ chave) => TEXTOS_TUTOR[idioma === 'en' ? 'en' : 'pt-BR'][chave] || chave;
  const inicio = text.startsWith(CONTEXT_START) ? text.indexOf(CONTEXT_END_MARKER) : -1;
  const mostrado = inicio === -1 ? text : text.slice(inicio + CONTEXT_END_MARKER.length);
  if (mostrado === t('send.imageOnly')) return '';
  const resultado = mostrado.match(/^\[Resultado do cartão: [^\]]+\]\n([\s\S]*)$/);
  if (!resultado) return mostrado;
  return t(/^(?:Quiz|Pergunta):/m.test(resultado[1]) ? 'quiz.sentQuiz' : 'quiz.sentAsk');
}

/**
 * A validação estrita das refs do renderer, espelho do `normalizeRefs` fiel
 * (`sidechat-store.cjs:214-227`): no máximo duas, caminho curto, página
 * 1..100000, com os erros de catálogo (`uiMsg` fiel) marcados.
 * @param {unknown} raw o que veio do renderer
 * @returns {Array<{path: string, page: number}>} as refs limpas
 */
export function refsLimpasLateral(raw) {
  if (raw == null) return [];
  if (!Array.isArray(raw)) throw Error('Referências inválidas: envie uma lista de páginas.');
  if (raw.length > MAX_REFS) throw Error(mensagemTutor('err.sidechat.refsMax'));
  /** @type {Array<{path: string, page: number}>} */
  const saida = [];
  for (const item of raw) {
    if (!ehObjetoLateral(item) || typeof item.path !== 'string' || !item.path) throw Error(mensagemTutor('err.ref.reselect'));
    if (item.path.length > MAX_CAMINHO) throw Error('Referência inválida: caminho grande demais.');
    const page = item.page === undefined || item.page === null ? 1 : Math.trunc(Number(item.page));
    if (!Number.isFinite(page) || page < 1 || page > MAX_PAGINA) throw Error(mensagemTutor('err.sidechat.refRange'));
    saida.push({path: item.path, page});
  }
  return saida;
}

/** Ouvintes do `onSidechatEvent` registrados pelo renderer. */
const ouvintesLateral = new Set();

/** @param {Record<string, any>} carga a carga `{id, engine, event}` do manager */
function dispararCargaLateral(carga) {
  for (const ouvinte of ouvintesLateral) {
    try { ouvinte(carga); } catch { /* ouvinte do renderer não derruba o turno */ }
  }
}

/**
 * O manager do chat lateral do porte. Deps por parâmetro: o transporte foi o
 * mesmo do tutor principal (`tutorHttp` sobre o fake), a loja é a da fiel
 * (`sidechats/sc-<uuid>.json` + `sidechats/index.json`) e os
 * cartões reusam a fábrica B.7 com a sessão forçada no escopo do lateral.
 * @param {{invoke: (c: string, a?: Record<string, unknown>) => Promise<any>,
 *   tutorHttp: (m: string, r: string, c?: unknown, timeoutMs?: number) => Promise<any>,
 *   garantirTutor: () => Promise<void>, tutorLigado: () => boolean,
 *   registrarReal: (n: string, d?: unknown) => void, registrarChamada: (n: string, d?: unknown) => void,
 *   stubNomeado: (n: string) => any,
 *   sessaoPrincipal: () => {id: string, path: string, courseId: string},
 *   historicoPrincipal: (serverId: string) => Promise<Array<Record<string, any>>>,
 *   estudoAtual: () => {title: string, xopp: string}, estudoDesligado: () => boolean,
 *   nomeCurso: () => string, caminhosAutorizados: () => string[],
 *   xoppPermitido: (xopp: string) => boolean, idioma: () => string,
 *   modeloPrincipal: () => string | null | Promise<string | null>,
 *   cartao: () => any, definirSessaoCartaoForcada: (sessao: string | null) => void,
 *   recusaRodada?: () => string | null | Promise<string | null>, agora?: () => number, uuid?: () => string,
 *   instrucoesFatos?: () => Record<string, unknown> | Promise<Record<string, unknown>>,
 *   idiomaTutor?: () => string,
 *   dirCasca?: () => string,
 *   criarTradutorLateral?: (opcoes: any) => any,
 *   registrarLogFiel?: (area: string, level: string, mensagem: string) => void,
 *   lojaPropria?: {ler: () => Promise<{mapping: Record<string, string>, descriptors: Record<string, any>}>},
 *   livro?: string, emitirCarga?: (carga: Record<string, any>) => void, registrarFalha?: (detalhe: string) => void,
 *   lerLateralLegado?: () => Promise<{mapping: Record<string, string>, descriptors: Record<string, any>}>}} deps a fiação do shim
 * @returns {Record<string, any>} o host do lateral para o shim montar
 */
export function criarLateral(deps) {
  const agora = () => (typeof deps.agora === 'function' ? deps.agora() : Date.now());
  const uuid = () => (typeof deps.uuid === 'function' ? deps.uuid() : crypto.randomUUID());
  const idioma = () => (deps.idioma() === 'en' ? 'en' : 'pt-BR');
  /* A conversa do livro usa este mesmo caminho (na 1.5.3 os dois passam pelo
     `connectSide`), com loja, ouvinte e ferramentas próprios: o registro nativo
     é a única cópia dela e nada entra em `sidechats/`. */
  const propria = deps.lojaPropria || null;
  const disparar = typeof deps.emitirCarga === 'function' ? deps.emitirCarga : dispararCargaLateral;
  /* O MCP da lateral só lê, calcula e mostra cartão (`pdfOnly`,
     `opencode-tutor-host.cjs`); o do livro tem a lista dele. Vale no registro e
     na religação, para a lista não mudar no meio da conversa. */
  const mcpDaqui = deps.livro ? {livro: deps.livro} : {lateral: true};
  /* O `appendLog(src, line)` do host fiel (`sidechat-host.cjs:49,100`;
     `sidechat-manager.cjs` `report`): o log do lateral vai ao desk.log em
     português, área `sidechat`. */
  const registrarLogLateral = (/** @type {unknown} */ linha) => {
    try {
      if (typeof deps.registrarLogFiel === 'function') deps.registrarLogFiel('sidechat', 'info', String(linha));
    } catch { /* o log não pode derrubar o turno */ }
  };
  /** @param {string} chave @param {Record<string, string>} [args] @returns {string} */
  const t = (chave, args = {}) => {
    let texto = TEXTOS_TUTOR[idioma()][chave] || TEXTOS_TUTOR['pt-BR'][chave] || chave;
    for (const [nome, valor] of Object.entries(args)) texto = texto.replaceAll(`{${nome}}`, String(valor));
    return texto;
  };
  /** O catálogo do servidor na leitura do `OpenCodeControls.load` fiel
   *  (`opencode-controls.cjs:68-78`): resposta não-200 ou falha de rede não
   *  apaga o catálogo anterior; sem resposta, lista vazia. */
  async function carregarCatalogoLateral() {
    try {
      const resposta = await deps.tutorHttp('GET', '/api/model', undefined, 15000);
      if (!resposta || resposta.status !== 200) return [];
      return catalogoDoServe(resposta.payload);
    } catch {
      return [];
    }
  }
  /** @type {{mapping: Record<string, string>, descriptors: Record<string, any>, counter: number} | null} */
  let loja = null;
  /** Laterais adotados do mesmo arquivo legado que ainda não tiveram mudança
   *  real: ficam em memória sem reescrever `sidechats/sc-<uuid>.json` até o
   *  primeiro `salvarDescritor` (que também grava o índice). */
  const lateraisAdiados = new Set();
  /** @type {Map<string, Record<string, any>>} descritor nativo por id do lateral */
  const nativos = new Map();
  /** Persistência do turno no sidecar `.turn` do descritor nativo, um por conversa (`native-persistence.cjs`). */
  const turnosNativos = new Map();

  /** @param {any} descritor @returns {ReturnType<typeof criarTurnoPrincipal> | null} */
  function turnoNativoDe(descritor) {
    if (!descritor || typeof descritor.nativePath !== 'string' || !descritor.nativePath) return null;
    const nome = nomeDeCaminhoNativo(descritor.nativePath);
    let turno = turnosNativos.get(nome);
    if (!turno) {
      turno = criarTurnoPrincipal({invoke: deps.invoke, aoGravar: deps.aoGravarConversa});
      turnosNativos.set(nome, turno);
    }
    return turno;
  }

  /** @param {any} descritor @param {any} evento */
  function registrarEventoNativo(descritor, evento) {
    const turno = turnoNativoDe(descritor);
    if (!turno) return null;
    const gravacao = turno.aoEvento(evento);
    if (!gravacao) return null;
    return gravacao.then(async () => {
      const lido = await lerConversaNativa(deps.invoke, nomeDeCaminhoNativo(descritor.nativePath)).catch(() => null);
      if (!lido) return;
      const atual = nativos.get(descritor.id);
      if (!atual) { nativos.set(descritor.id, lido); return; }
      const {model: _modeloLido, ...restoLido} = lido;
      nativos.set(descritor.id, Object.hasOwn(atual, 'model') ? {...restoLido, model: atual.model} : restoLido);
    });
  }

  /** @param {any} descritor @param {string} id @param {string} status */
  async function registrarEntregaNativa(descritor, id, status) {
    const turno = turnoNativoDe(descritor);
    if (!turno || typeof descritor.nativePath !== 'string' || !descritor.nativePath) return;
    try {
      await turno.registrarEntrega({nomeConversa: nomeDeCaminhoNativo(descritor.nativePath), id, status});
    } catch (erro) {
      deps.registrarChamada('sidechatTurno', `${descritor.id}: ${erro}`);
    }
  }
  /* Laterais históricos da 1.5.3 (`sidechats/` legado), lidos uma vez pelo
     leitor: exibem em leitura (payload da leitura fiel) e só entram na
     loja do porte pela adoção explícita do retomável (`adotarLateralLegado`,
     decisão A) — o arquivo legado nunca é escrito. */
  /** @type {{mapping: Record<string, string>, descriptors: Record<string, any>} | null} */
  let legados = null;

  async function carregarLegados() {
    if (legados) return legados;
    legados = {mapping: {}, descriptors: {}};
    if (typeof deps.lerLateralLegado !== 'function') return legados;
    try {
      const lido = await deps.lerLateralLegado();
      if (ehObjetoLateral(lido?.descriptors)) legados.descriptors = lido.descriptors;
      if (ehObjetoLateral(lido?.mapping)) legados.mapping = lido.mapping;
    } catch (erro) {
      deps.registrarChamada('sidechatLegado', `laterais legados não lidos: ${erro}`);
    }
    return legados;
  }

  /** @type {Map<string, any>} entradas vivas por id do lateral */
  const entradas = new Map();
  const sessoesProntas = new Set();
  /** Laterais cujo último registro/conferência do MCP `mesa` não conectou. */
  const mcpIndisponivelPorLateral = new Set();
  let idCorrente = '';
  /** A conversa está na janela solta; veja `ceder`. */
  let cedido = false;
  const gravador = criarGravadorDeTurnos({agora});
  /** Refazendo um turno: o renderer recebe o resultado, não os passos. */
  let emSilencio = false;
  /** Envios no ar e gravações a caminho do disco. @type {Set<Promise<any>>} */
  const envios = new Set();
  /** @type {Set<Promise<any>>} */
  const gravacoes = new Set();
  /** @template T @param {Set<Promise<any>>} conjunto @param {Promise<T>} promessa @returns {Promise<T>} */
  const acompanhar = (conjunto, promessa) => {
    const marca = promessa.catch(() => {}).finally(() => { conjunto.delete(marca); });
    conjunto.add(marca);
    return promessa;
  };
  /** @type {Promise<void> | null} */
  let heranca = null;

  /** Emite o `desk_warn` de MCP falho ao renderer do lateral, como o
   *  adaptador fiel (`opencode-adapter.cjs:261`); o renderer lateral
   *  mostra um toast; o chat principal, o aviso acima da caixa. */
  function avisarMcpFalhoLateral(/** @type {any} */ descritor, /** @type {any} */ desfecho) {
    disparar({id: descritor.id, engine: 'opencode', event: {
      type: 'desk_warn', code: 'OPENCODE_MCP_FAILED', message: mensagemFalhaMcp(desfecho?.status),
    }});
  }

  /** O prompt do lateral da fiel (`prepareOpenCodeSide`, `tutor-engine-host.cjs:257-260`):
   *  o MESMO `openCodePrompt` da principal com `sidechat:true`
   *  (`desk-prompts.cjs:182-186`) — base + motor + sessão lateral + perfil, sem
   *  transcrição/ofertas/web — e a nota quando o MCP da pasta não conectou
   *  (`opencode-tutor-host.cjs:199`, `opencode-adapter.cjs:222-229`). */
  async function montarPromptDoLateral(/** @type {any} */ descritor) {
    const fatos = typeof deps.instrucoesFatos === 'function' ? await deps.instrucoesFatos() : {};
    const base = await montarInstrucoesTutor({
      ...(fatos && typeof fatos === 'object' ? fatos : {}),
      invoke: deps.invoke, sidechat: true, livro: Boolean(deps.livro), transcript: '',
    });
    const idiomaNota = typeof deps.idiomaTutor === 'function' ? deps.idiomaTutor() : idioma();
    return comporPromptTutor(base, {mcpIndisponivel: mcpIndisponivelPorLateral.has(descritor.id), idioma: idiomaNota});
  }

  /** Publica o prompt do lateral no canal de instruções da sessão, depois do
   *  MCP e do admit, como o `publishTutorPrompt` fiel (`opencode-adapter.cjs:186,233-239`);
   *  falha do canal cai no prefixo do primeiro envio (`:393-400`). */
  async function publicarPromptDoLateral(/** @type {any} */ entrada) {
    const descritor = entrada.descriptor;
    const nativo = nativoDeCache(descritor) || await nativoDe(descritor);
    const serverId = String(nativo?.nativeSessionId || descritor.nativeSessionId || '');
    if (!serverId) return false;
    const texto = await montarPromptDoLateral(descritor);
    entrada.promptLateral = texto;
    entrada.prefixoArmado = false;
    const publicou = await publicarInstrucoesTutor({
      tutorHttp: deps.tutorHttp, serverId, texto, registrarReal: deps.registrarReal || (() => {}),
    }).catch(() => false);
    entrada.instrucoesModo = publicou ? 'channel' : 'prefix';
    return publicou;
  }

  async function registrarMcpDoLateral(/** @type {any} */ descritor, /** @type {string} */ pasta) {
    const desfecho = await registrarMcpMesaNaPasta({
      invoke: deps.invoke, tutorHttp: deps.tutorHttp, pasta, idioma: deps.idiomaTutor?.(), ...mcpDaqui,
      registrarReal: deps.registrarReal || (() => {}), registrarChamada: deps.registrarChamada || (() => {}),
    });
    if (desfecho?.connected === true) mcpIndisponivelPorLateral.delete(descritor.id);
    else {
      mcpIndisponivelPorLateral.add(descritor.id);
      avisarMcpFalhoLateral(descritor, desfecho);
    }
    return desfecho;
  }

  async function garantirMcpDoLateral(/** @type {any} */ descritor, /** @type {string} */ pasta) {
    const eraIndisponivel = mcpIndisponivelPorLateral.has(descritor.id);
    const desfecho = await garantirMcpMesaNaPasta({
      invoke: deps.invoke, tutorHttp: deps.tutorHttp, pasta, idioma: deps.idiomaTutor?.(), ...mcpDaqui,
      registrarReal: deps.registrarReal || (() => {}), registrarChamada: deps.registrarChamada || (() => {}),
    });
    const disponivel = desfecho?.connected === true;
    if (disponivel) mcpIndisponivelPorLateral.delete(descritor.id);
    else {
      mcpIndisponivelPorLateral.add(descritor.id);
      if (!eraIndisponivel) avisarMcpFalhoLateral(descritor, desfecho);
    }
    /* `ensureMesaMcp` fiel (`opencode-mcp-recovery.cjs:25-38`): só republica
       quando a disponibilidade do MCP mudou desde o último registro. */
    const entrada = entradas.get(descritor.id);
    if (entrada && entrada.descriptor === descritor && eraIndisponivel !== !disponivel) {
      await publicarPromptDoLateral(entrada);
    }
    return desfecho;
  }

  /**
   * O registro persistido do lateral: a leitura que o `ensureChannel` fiel
   * faz do descritor nativo (`sidechat-manager.cjs:278-282`,
   * `conversations.readNativeConversation`). Ausente ou ilegível é
   * `err.sidechat.recordMissing`, nunca um canal novo sobre registro sumido.
   * @param {any} descritor
   * @returns {Promise<boolean>}
   */
  async function registroPersistidoLateral(descritor) {
    const nome = typeof descritor?.nativePath === 'string' && descritor.nativePath
      ? nomeDeCaminhoNativo(descritor.nativePath) : '';
    if (!nome) return false;
    try {
      const texto = await deps.invoke('casca_conversa_ler', {nome});
      return typeof texto === 'string' && texto.length > 0;
    } catch {
      return false;
    }
  }

  async function carregarLoja() {
    if (loja) return loja;
    if (propria) {
      loja = {...await propria.ler(), counter: 0};
      return loja;
    }
    /* A principal grava tudo e larga o turno antes de responder: só então a
       janela solta lê o disco. Sem resposta, a entrega em curso fica incerta. */
    if (typeof deps.turnoDaPrincipal === 'function') {
      heranca ??= deps.turnoDaPrincipal().then((/** @type {any} */ turnos) => gravador.juntar(turnos))
        .catch((/** @type {unknown} */ erro) => deps.registrarChamada('sidechatTurno', `a principal não passou o turno: ${erro}`));
      await heranca;
    }
    await Promise.all([...gravacoes]);
    if (loja) return loja;
    const nova = await lerLojaLateral(deps.invoke, {dirCasca: typeof deps.dirCasca === 'function' ? deps.dirCasca() : ''});
    /** @type {Record<string, any>} */
    let descriptors = nova.descriptors;
    /** @type {Record<string, string>} */
    let mapping = nova.mapping;
    const textoAntigo = await lerLojaAntiga(deps.invoke);
    if (textoAntigo) {
      /** @type {any} */
      let antiga = null;
      try { antiga = JSON.parse(textoAntigo); } catch { antiga = null; }
      if (ehObjetoLateral(antiga)) {
        const antigos = ehObjetoLateral(antiga.descriptors) ? antiga.descriptors : {};
        const mappingAntigo = validarIndiceLateral(JSON.stringify({version: 1, mapping: ehObjetoLateral(antiga.mapping) ? antiga.mapping : {}}));
        /** @type {Record<string, any>} */
        const normalizados = {};
        let todosOk = true;
        let temPiAntigo = false;
        for (const [id, descritor] of Object.entries(antigos)) {
          if (!ehObjetoLateral(descritor)) continue;
          if (descritor.engine === 'pi') { temPiAntigo = true; continue; }
          const resultado = await normalizarDescritorLateralLegado(descritor);
          normalizados[id] = resultado.descritor;
          if (resultado.falhou) todosOk = false;
        }
        const mesclados = {...descriptors, ...normalizados};
        const mappingMesclado = {...mapping, ...mappingAntigo};
        if (todosOk && !temPiAntigo) {
          let gravouDescritores = true;
          for (const descritor of Object.values(normalizados)) {
            try { await gravarDescritorLateral(deps.invoke, descritor); }
            catch (erro) {
              gravouDescritores = false;
              deps.registrarChamada('sidechatMigrar', `descritor lateral ${String(descritor?.id || '?')}: ${erro}`);
              break;
            }
          }
          let gravouIndice = false;
          if (gravouDescritores) {
            try { await gravarIndiceLateral(deps.invoke, mappingMesclado); gravouIndice = true; }
            catch (erro) { deps.registrarChamada('sidechatMigrar', `índice lateral: ${erro}`); }
          }
          if (gravouIndice) await removerLojaAntiga(deps.invoke);
        } else if (!temPiAntigo) {
          deps.registrarChamada('sidechatMigrar', 'loja antiga mantida: descritor nativo não migrou');
        }
        descriptors = mesclados;
        mapping = mappingMesclado;
      } else {
        deps.registrarChamada('sidechatMigrar', 'sidechats.json antigo ilegível: preservado no disco');
      }
    }
    loja = {mapping, descriptors, counter: 0};
    for (const descritor of Object.values(loja.descriptors)) {
      if (!ehObjetoLateral(descritor) || typeof descritor.nativePath !== 'string' || !descritor.nativePath) continue;
      await nativoDe(descritor);
    }
    loja.counter = maiorNumeroSessaoLateral(nativos);
    return loja;
  }

  /** Descritor lateral no formato da fiel: os campos do descritor lateral
   *  (`sidechat-store.cjs`) e o caminho nativo em `nativePath` (disco:
   *  `claude`). A entrada antiga do porte com descritor nativo embutido
   *  (`nativeId`/`nativeSessionId`/`serverId`/`model`) migra uma vez para
   *  `conversations/opencode-<uuid>.json` e o descritor lateral vai para
   *  `sidechats/sc-<uuid>.json`. */
  async function normalizarDescritorLateralLegado(descritor) {
    const embutido = ['nativeId', 'nativeSessionId', 'serverId', 'registroId', 'model']
      .some((campo) => Object.hasOwn(descritor, campo));
    const jaFiel = typeof descritor.claude === 'string' && descritor.claude && !embutido;
    if (jaFiel) {
      return {descritor: lateralDoDisco(descritor), falhou: false};
    }
    const nativeId = ehUuidConversa(descritor.nativeId)
      ? descritor.nativeId
      : (ehUuidConversa(descritor.registroId) ? descritor.registroId : uuidDeterministicoDe(String(descritor.id || 'lateral')));
    const nome = nomeDescritorNativo(nativeId, 'opencode');
    /** @type {Record<string, any>} */
    let nativo = {};
    let caminho = '';
    /** @type {{nativo: Record<string, any>, caminho: string}} */
    const resultado = await naFilaDaConversa(nome, async () => {
      /** @type {Record<string, any> | null} */
      let existente = null;
      try {
        const textoAtual = await deps.invoke('casca_conversa_ler', {nome});
        existente = normalizarNativoLido(analisarDescritorNativo(textoAtual, nome));
      } catch { existente = null; }
      const daVez = existente || nativoDeLateralAntigo(descritor, nativeId, agora());
      if (!existente && Array.isArray(daVez.messages)) {
        daVez.importedPrefixLength = 0;
        daVez.messages = await externalizarMensagensDaConversa(deps.invoke, nome, daVez.messages);
      }
      let caminhoDaVez = '';
      try {
        const gravado = await deps.invoke('casca_conversa_gravar', {nome, texto: JSON.stringify(daVez)});
        if (typeof gravado === 'string') caminhoDaVez = gravado;
      } catch (erro) {
        deps.registrarChamada('sidechatMigrar', `${nome}: ${erro}`);
      }
      return {nativo: daVez, caminho: caminhoDaVez};
    });
    nativo = resultado.nativo;
    caminho = resultado.caminho;
    if (!caminho) {
      nativos.set(descritor.id, nativo);
      return {descritor, falhou: true};
    }
    const descritorFiel = montarDescritorLateralFiel({...lateralDoDisco(descritor), nativePath: caminho});
    nativos.set(descritorFiel.id, nativo);
    return {descritor: descritorFiel, falhou: false};
  }

  /** @param {any} descritor @returns {Record<string, any> | null} */
  function nativoDeCache(descritor) {
    if (!descritor) return null;
    const cache = nativos.get(descritor.id);
    if (cache) return cache;
    const antigo = typeof descritor.nativeId === 'string' || typeof descritor.nativeSessionId === 'string'
      || typeof descritor.serverId === 'string';
    if (!antigo) return null;
    const nativeId = ehUuidConversa(descritor.nativeId)
      ? descritor.nativeId
      : (ehUuidConversa(descritor.registroId) ? descritor.registroId : uuidDeterministicoDe(String(descritor.id || 'lateral')));
    const nativo = nativoDeLateralAntigo(descritor, nativeId, agora());
    nativos.set(descritor.id, nativo);
    return nativo;
  }

  function normalizarNativoLido(/** @type {Record<string, any> | null} */ nativo) {
    if (!nativo) return null;
    const marcas = normalizarMarcasTurno(nativo.turnMarks);
    if (marcas.length) nativo.turnMarks = marcas; else delete nativo.turnMarks;
    return nativo;
  }

  /** @param {any} descritor @returns {Promise<Record<string, any> | null>} */
  async function nativoDe(descritor) {
    const cache = nativos.get(descritor?.id);
    if (cache) return cache;
    if (!descritor?.nativePath) return nativoDeCache(descritor);
    const nome = nomeDeCaminhoNativo(descritor.nativePath);
    try {
      const texto = await deps.invoke('casca_conversa_ler', {nome});
      const lido = normalizarNativoLido(analisarDescritorNativo(texto, nome));
      if (lido) {
        nativos.set(descritor.id, lido);
        return lido;
      }
    } catch (erro) {
      deps.registrarChamada('sidechatNativoLer', `${nome}: ${erro}`);
    }
    return nativoDeCache(descritor);
  }

  /** @param {any} descritor @param {Record<string, any>} nativo
   *  @param {{model?: string, effort?: string | null, nativeSessionId?: string}} mudancas campos alterados
   *  (o `updateNativeConversation` fiel grava só o patch, lendo o descritor atual na vez) */
  async function gravarNativo(descritor, nativo, mudancas) {
    nativos.set(descritor.id, nativo);
    if (!descritor.nativePath) {
      descritor.nativeId = nativo.id;
      descritor.nativeSessionId = nativo.nativeSessionId;
      descritor.model = typeof nativo.model === 'string' && nativo.model ? nativo.model : null;
      return false;
    }
    const nome = nomeDeCaminhoNativo(descritor.nativePath);
    try {
      const atualizado = await naFilaDaConversa(nome, () => atualizarConversaNaVez(deps.invoke, nome, mudancas || {}));
      if (!atualizado) return false;
      nativos.set(descritor.id, atualizado);
      return true;
    } catch (erro) {
      deps.registrarChamada('sidechatNativoGravar', `${nome}: ${erro}`);
      return false;
    }
  }

  /** @param {any} descritor @param {{reportarIncerteza?: boolean}} [opcoes] */
  async function salvarDescritor(descritor, opcoes = {}) {
    /* Descritor legado não adotado é somente-leitura: gravar a loja do porte
       com ele viraria cópia própria silenciosa. O adotado já nasceu sem a
       marca `legado` e persiste em `sidechats/sc-<uuid>.json`. */
    if (descritor.legado === true) return;
    descritor.updatedAt = agora();
    if (loja) loja.descriptors[descritor.id] = descritor;
    if (propria) return;
    let gravado = true;
    try { await acompanhar(gravacoes, gravarDescritorLateral(deps.invoke, descritor)); }
    catch (erro) {
      gravado = false;
      deps.registrarChamada('sidechatGravar', `descritor lateral ${String(descritor?.id || '?')}: ${erro}`);
      if (opcoes.reportarIncerteza === true) {
        /* sidechat-manager.cjs:212,364 (funil log de sidechat-host.cjs:100). */
        registrarLogLateral(`falha ao guardar incerteza de ${descritor.id}: ${/** @type {any} */ (erro)?.message || erro}`);
      }
    }
    /* A primeira mudança real de um lateral adotado no mesmo arquivo legado
       persiste também o índice (a abertura não reescreve nenhum dos dois). */
    if (gravado && lateraisAdiados.delete(descritor.id) && loja) {
      try { await gravarIndiceLateral(deps.invoke, loja.mapping); }
      catch (erro) { deps.registrarChamada('sidechatGravar', `índice lateral: ${erro}`); }
    }
  }

  /**
   * Adoção do lateral legado retomável (decisão A, espelho do `connectSide`
   * fiel): cópia única na loja própria `sidechats/sc-<uuid>.json` com o descritor
   * nativo próprio em `conversations/opencode-<uuid>.json` (o `ses_` legado,
   * o modelo e as mensagens vão para lá). Daqui em diante a loja própria é a
   * fonte viva — o arquivo legado (lateral e nativo) fica byte a byte
   * intacto. O índice só aponta para o adotado se ainda não apontar para
   * outro lateral próprio (um `fresh` explícito não é sobrescrito).
   * @param {any} descritorLegado o descritor do leitor, com `retomadaLegada`
   * @returns {Promise<any>} a cópia adotada, já gravada na loja
   */
  async function adotarLateralLegado(descritorLegado) {
    await carregarLoja();
    const ses = String(descritorLegado.retomadaLegada?.nativeSessionId || '');
    const nativeId = ehUuidConversa(descritorLegado.retomadaLegada?.nativeId)
      ? descritorLegado.retomadaLegada.nativeId
      : uuidDeterministicoDe(String(descritorLegado.id || 'lateral'));
    const nome = nomeDescritorNativo(nativeId, 'opencode');
    /** @type {{nativo: Record<string, any>, caminho: string}} */
    const resultado = await naFilaDaConversa(nome, async () => {
      /** @type {Record<string, any> | null} */
      let nativo = null;
      let caminho = '';
      try {
        const textoExistente = await deps.invoke('casca_conversa_ler', {nome});
        nativo = normalizarNativoLido(analisarDescritorNativo(textoExistente, nome));
      } catch { nativo = null; }
      if (nativo) {
        const caminhoLegado = typeof descritorLegado.nativePath === 'string' ? descritorLegado.nativePath : '';
        caminho = nomeDeCaminhoNativo(caminhoLegado) === nome
          ? caminhoLegado
          : String(await deps.invoke('casca_conversa_gravar', {nome, texto: JSON.stringify(nativo)}));
      } else {
        const mensagens = Array.isArray(descritorLegado.messages) ? descritorLegado.messages.slice() : [];
        const modeloNativo = descritorLegado.retomadaLegada?.model;
        nativo = criarDescritorNativo({
          id: nativeId, courseId: descritorLegado.courseId,
          started: Number.isFinite(descritorLegado.createdAt) ? descritorLegado.createdAt : agora(),
          preview: previaDeMensagens(mensagens),
          model: typeof modeloNativo === 'string' && modeloNativo ? modeloNativo : null,
        });
        const sessionId = ses && /^ses/.test(ses) ? ses : null;
        nativo.nativeSessionId = sessionId;
        nativo.nativeEstablished = descritorLegado.retomadaLegada?.nativeEstablished !== undefined
          ? descritorLegado.retomadaLegada.nativeEstablished === true
          : Boolean(sessionId);
        if (mensagens.length) {
          nativo.importedPrefixLength = 0;
          nativo.messages = await externalizarMensagensDaConversa(deps.invoke, nome, mensagens);
        }
        caminho = String(await deps.invoke('casca_conversa_gravar', {nome, texto: JSON.stringify(nativo)}));
        if (!caminho) throw Error(mensagemTutor('err.sidechat.createFail'));
      }
      return {nativo, caminho};
    });
    const {nativo, caminho} = resultado;
    /** @type {any} */
    const adotado = montarDescritorLateralFiel({
      ...descritorLegado,
      messages: Array.isArray(descritorLegado.messages) ? descritorLegado.messages.slice() : [],
      nativePath: caminho,
    });
    nativos.set(adotado.id, nativo);
    const mesmoArquivo = await existeDescritorLateral(deps.invoke, String(adotado.id || ''));
    if (loja) {
      loja.descriptors[adotado.id] = adotado;
      const ctx = deps.sessaoPrincipal();
      if (!loja.mapping[ctx.path] || loja.mapping[ctx.path] === adotado.id) loja.mapping[ctx.path] = adotado.id;
      /* No disco real migrado o descritor legado da 1.5.3 é o mesmo
         `sidechats/sc-<uuid>.json` da loja viva: como a fiel
         (`sidechat-manager.cjs:465-496,499-503`), abrir/adotar só lê; o
         arquivo (e o índice) só mudam na primeira mudança real que a fiel
         também gravaria (`save`/`prompt`/`context`/recuperação). */
      if (mesmoArquivo) {
        lateraisAdiados.add(adotado.id);
      } else {
        try { await gravarDescritorLateral(deps.invoke, adotado); }
        catch (erro) { deps.registrarChamada('sidechatGravar', `descritor lateral ${adotado.id}: ${erro}`); }
        try { await gravarIndiceLateral(deps.invoke, loja.mapping); }
        catch (erro) { deps.registrarChamada('sidechatGravar', `índice lateral: ${erro}`); }
      }
    }
    deps.registrarReal('sidechatLegadoRetomada', `lateral ${adotado.id} adotado da 1.5.3 (${ses ? `ses ${ses}` : 'sem ses_ no descritor; id cunhado no canal'}) na loja própria${mesmoArquivo ? ' (lido sem regravar até mudança real)' : ''}`);
    return adotado;
  }

  /** O teto do descritor (`boundMessages` fiel): as mais novas, cortando do começo. */
  function limitarMensagens(descritor) {
    let lista = Array.isArray(descritor.messages) ? descritor.messages.slice(-MAX_MENSAGENS) : [];
    while (lista.length > 1 && new TextEncoder().encode(JSON.stringify(lista)).length > MAX_BYTES_MENSAGENS) {
      lista = lista.slice(1);
    }
    descritor.messages = lista;
  }

  /** @param {any} descritor @param {any} mensagem @returns {boolean} */
  function anexarMensagem(descritor, mensagem) {
    if (!ehObjetoLateral(mensagem) || !DISPLAY_ROLES.has(mensagem.role)) return false;
    if (!Array.isArray(descritor.messages)) descritor.messages = [];
    descritor.messages.push(mensagem);
    limitarMensagens(descritor);
    return true;
  }

  /** A projeção de exibição (`displayMessages` fiel): primeiro
   *  `visibleHistory` tira o prompt marcado ou antigo (`opencode-adapter.cjs:429-431`,
   *  `service.cjs:295`, `tutor-prompt-text.mjs:118-129`), depois as marcas de
   *  turno entram e `displayUserText` corta o envelope (a fala do usuário sem o envelope). */
  function mensagensVisiveis(descritor, prompt = '', marcasTurno = []) {
    const idiomaAtual = idioma();
    const lista = Array.isArray(descritor.messages) ? descritor.messages : [];
    return injetarMarcasTurno(visibleHistory(lista, prompt), marcasTurno).map((mensagem) => {
      if (!ehObjetoLateral(mensagem) || mensagem.role !== 'user' || !Array.isArray(mensagem.content)) return mensagem;
      return {
        ...mensagem,
        content: mensagem.content.map((parte) => (ehObjetoLateral(parte) && parte.type === 'text' && typeof parte.text === 'string'
          ? {...parte, text: textoVisivelLateral(parte.text, idiomaAtual)}
          : parte)),
      };
    });
  }

  /** Sincroniza o histórico do lateral com o servidor como o `get_messages`
   *  fiel (`tutor-session-ipc.cjs:62-65`, `opencode-adapter.cjs:429-431`,
   *  `service.cjs:294-295`, `sidechat-engine.cjs:87-93`,
   *  `opencode-tutor-host.cjs:178-199`): lê `GET /api/session/<ses>/message`
   *  com `visibleHistory`; falha de rede/HTTP vira lista vazia e lista vazia
   *  ou menor que o descritor mantém o descritor, como
   *  `const list=await this.adapter.history().catch(()=>[]); if(list.length&&(!this.messages.length||(this.adapter.historyComplete!==false&&list.length>=this.messages.length))){this.messages=list;this._saveMessages();}`
   *  (`service.cjs:294-295`). */
  async function sincronizarHistoricoDoLateral(entrada) {
    const descritor = entrada.descriptor;
    if (descritor.legado === true || descritor.engine !== 'opencode') return;
    const nativo = nativoDeCache(descritor) || await nativoDe(descritor);
    const serverId = String(nativo?.nativeSessionId || descritor.nativeSessionId || '');
    if (!serverId) return;
    const lista = await lerHistoricoVisivelTutor(deps.tutorHttp, serverId, String(entrada.promptLateral || '')).catch(() => []);
    const atuais = Array.isArray(descritor.messages) ? descritor.messages : [];
    if (!lista.length || (atuais.length && lista.length < atuais.length)) return;
    /* Com a resposta em curso, o fim dela a acrescentaria de novo. */
    if (descritor.id === idCorrente && tradutorLateral.ocupado()) return;
    descritor.messages = manterCadernos(atuais, lista, idioma());
    await salvarDescritor(descritor);
  }

  /* O tradutor do canal lateral: segunda instância do tradutor do fake, com
     a conversa do evento = o id do lateral corrente (o manager embrulha). */
  const criarTradutor = typeof deps.criarTradutorLateral === 'function' ? deps.criarTradutorLateral : criarTradutorTutor;
  const novoTradutor = () => criarTradutor({
    agora,
    emitir: (pi) => {
      const entrada = entradas.get(idCorrente);
      if (entrada) rotaEvento(entrada, pi);
    },
    conversationId: () => idCorrente,
    ...(typeof deps.registrarFalha === 'function' ? {aoRegistrarLog: deps.registrarFalha} : {}),
    aoRecusarPermissao: (idDialogo) => {
      if (emSilencio) return;
      const entrada = entradas.get(idCorrente);
      const serverId = nativoDeCache(entrada?.descriptor)?.nativeSessionId || entrada?.descriptor?.nativeSessionId;
      if (!serverId) return;
      void deps.tutorHttp('POST', `/api/session/${encodeURIComponent(serverId)}/permission/${encodeURIComponent(idDialogo)}/reply`, {decision: 'reject'})
        .then(async (resposta) => {
          if (resposta?.status === 400) {
            await deps.tutorHttp('POST', `/api/session/${encodeURIComponent(serverId)}/permission/${encodeURIComponent(idDialogo)}/reply`, {reply: 'reject'});
          }
        })
        .catch(() => {});
    },
  });
  let tradutorLateral = novoTradutor();

  /** @param {any} entrada @param {Record<string, any>} pi o evento Pi já traduzido */
  function rotaEvento(entrada, pi) {
    if (entradas.get(entrada.descriptor.id) !== entrada) return;
    const descritor = entrada.descriptor;
    const ctx = deps.sessaoPrincipal();
    if (!escopoConfere(descritor.mainSession, ctx.path, descritor.courseId, ctx.courseId)) return;
    const caminhoNativo = typeof descritor.nativePath === 'string' && descritor.nativePath ? nomeDeCaminhoNativo(descritor.nativePath) : '';
    const marcaTurno = registrarMarcaDeTurno(deps.invoke, caminhoNativo, pi);
    if (marcaTurno) {
      void marcaTurno.then((atualizado) => { if (atualizado) nativos.set(descritor.id, atualizado); })
        .catch((erro) => deps.registrarChamada('sidechatTurnMark', `${descritor.id}: ${erro}`));
    }
    if (pi?.type === 'extension_ui_request' && typeof pi.id === 'string' && pi.id) {
      entrada.pending.add(pi.id);
      while (entrada.pending.size > MAX_DIALOGOS) entrada.pending.delete(entrada.pending.values().next().value);
    }
    if (pi?.type === 'agent_request_cancelled' && typeof pi.id === 'string') entrada.pending.delete(pi.id);
    const delta = pi?.type === 'message_update' && pi.assistantMessageEvent?.type === 'text_delta' ? String(pi.assistantMessageEvent.delta || '') : '';
    if (delta) entrada.aoVivo += delta;
    if (pi?.type === 'message_end' || pi?.type === 'agent_start' || pi?.type === 'agent_settled') entrada.aoVivo = '';
    const gravacaoNativa = registrarEventoNativo(descritor, pi);
    if (gravacaoNativa) {
      void acompanhar(gravacoes, gravacaoNativa).catch((erro) => deps.registrarChamada('sidechatTurno', `${descritor.id}: ${erro}`));
    }
    if (pi?.type === 'message_end' && pi.message?.role === 'assistant' && anexarMensagem(descritor, pi.message)) {
      void salvarDescritor(descritor);
    }
    if (pi?.type === 'agent_settled' && descritor.delivery) {
      if (descritor.delivery.status === 'accepted') {
        descritor.delivery = {...descritor.delivery, status: pi.uncertain === true ? 'uncertain' : 'settled'};
        void salvarDescritor(descritor);
        gravador.esquecer(sessaoDe(descritor));
      } else if (descritor.delivery.status === 'transmitting') {
        entrada.settledTurn = {id: descritor.delivery.id, uncertain: pi.uncertain === true};
      }
    }
    if (!emSilencio) disparar({id: descritor.id, engine: 'opencode', event: pi});
  }

  /** @param {any} descritor @returns {string} a sessão dele no servidor */
  const sessaoDe = (descritor) => String(nativoDeCache(descritor)?.nativeSessionId || descritor?.nativeSessionId || '');

  /**
   * Continua aqui a resposta que começou na outra janela.
   * @param {any} descritor como está no disco
   * @returns {Promise<any>} a entrada com o turno aberto, ou `null` se não dá para continuar
   */
  async function assumirTurno(descritor) {
    if (propria || descritor.delivery?.status !== 'accepted' || typeof descritor.nativePath !== 'string' || !descritor.nativePath) return null;
    const {id} = descritor.delivery;
    const nomeConversa = nomeDeCaminhoNativo(descritor.nativePath);
    const nativo = await nativoDe(descritor);
    const mensagens = await mensagensAteAPergunta(deps.invoke, nomeConversa, id);
    /* Daqui em diante sem espera: nenhum quadro pode chegar no meio. */
    const viva = entradas.get(descritor.id);
    if (viva?.channelReady) return viva;
    const pergunta = (descritor.messages || []).findLastIndex((/** @type {any} */ m) => m?.role === 'user');
    if (!nativo || !mensagens || pergunta < 0) return null;
    const anteriores = descritor.messages.slice(0, pergunta).map((/** @type {any} */ m) => String(m?.id || ''));
    const quadros = gravador.quadrosDe(descritor.delivery, sessaoDe(descritor), new Set(anteriores));
    if (!quadros) return null;
    descritor.messages = descritor.messages.slice(0, pergunta + 1);
    const entrada = Object.assign(novaEntrada(descritor), {channelReady: true, adotada: true});
    ativar(entrada);
    turnoNativoDe(descritor)?.assumir({nomeConversa, id, importedPrefixLength: nativo.importedPrefixLength, preview: nativo.preview}, mensagens);
    tradutorLateral = novoTradutor();
    emSilencio = true;
    try {
      tradutorLateral.abrirTurno(id);
      for (const {type, data} of quadros.slice()) tradutorLateral.receberSse(type, data);
    } finally { emSilencio = false; }
    deps.registrarReal('sidechatTurno', `resposta em curso de ${descritor.id} continua nesta janela (${quadros.length} quadros)`);
    return entrada;
  }

  /** Solta tudo o que esta janela sabe do lateral; o disco é que vale. */
  function largar() {
    for (const entrada of entradas.values()) {
      entrada.generation += 1;
      entrada.channelReady = false;
    }
    entradas.clear();
    nativos.clear();
    lateraisAdiados.clear();
    for (const turno of turnosNativos.values()) turno.largar();
    turnosNativos.clear();
    tradutorLateral = novoTradutor();
    loja = null;
    idCorrente = '';
  }

  /** Espera a pergunta que está saindo; quem lê depois precisa saber se ela chegou. */
  async function concluirEnvios() {
    if (!envios.size) return;
    /** @type {any} */
    let relogio;
    const prazo = new Promise((seguir) => { relogio = setTimeout(seguir, PRAZO_ENVIO_NA_TROCA_MS); });
    await Promise.race([Promise.all([...envios]), prazo]);
    clearTimeout(relogio);
  }

  /** Põe no disco o que as respostas em curso já trouxeram. */
  async function gravarEmCurso() {
    for (const turno of turnosNativos.values()) {
      await turno.flush().catch((/** @type {unknown} */ erro) => deps.registrarChamada('sidechatTurno', `flush da resposta em curso: ${erro}`));
      await turno.aguardar();
    }
    await Promise.all([...gravacoes]);
  }

  /** @param {any} descritor @returns {boolean} entrega incerta ou aceite órfão de execução morta */
  function entregaIncerta(entrada, descritor) {
    const status = descritor.delivery?.status;
    if (status === 'uncertain') return true;
    return !entrada.channelReady && (status === 'transmitting' || status === 'accepted');
  }

  /** @param {any} descritor */
  async function recuperarDescritor(descritor) {
    if (descritor.delivery?.status) {
      const proximo = statusRecuperadoLateral(descritor.delivery.status);
      if (proximo !== descritor.delivery.status) {
        descritor.delivery = {...descritor.delivery, status: proximo};
        await salvarDescritor(descritor);
      }
    }
    const status = descritor.delivery?.status;
    if ((status !== 'transmitting' && status !== 'accepted') || typeof descritor.nativePath !== 'string' || !descritor.nativePath) return;
    let record;
    try {
      record = await recuperarConversaNativa(deps.invoke, nomeDeCaminhoNativo(descritor.nativePath));
    } catch (erro) {
      deps.registrarChamada('sidechatRecuperar', `${descritor.id}: ${erro}`);
      /* sidechat-manager.cjs:355 (funil log de sidechat-host.cjs:100). */
      registrarLogLateral(`falha ao recuperar a entrega nativa de ${descritor.id}: ${/** @type {any} */ (erro)?.message || erro}`);
      return;
    }
    if (record) nativos.set(descritor.id, record);
    if (record?.delivery?.status !== 'uncertain') return; // `hydrateNativeUncertainty` fiel (`sidechat-manager.cjs:342-358`)
    descritor.delivery = {...descritor.delivery, status: 'uncertain'};
    await salvarDescritor(descritor, {reportarIncerteza: true});
  }

  /** @param {any} entrada */
  function marcarInterrompida(entrada) {
    const descritor = entrada.descriptor;
    if (descritor.delivery?.status !== 'transmitting') return;
    descritor.delivery = {...descritor.delivery, status: 'uncertain'};
    void salvarDescritor(descritor, {reportarIncerteza: true});
  }

  /** Um canal ativo por conversa principal: o anterior para, sem reenviar nada. */
  function ativar(entrada) {
    const ctx = deps.sessaoPrincipal();
    for (const [id, outra] of [...entradas]) {
      if (outra === entrada) continue;
      if (outra.descriptor.mainSession === entrada.descriptor.mainSession
        || !escopoConfere(outra.descriptor.mainSession, ctx.path, outra.descriptor.courseId, ctx.courseId)) {
        marcarInterrompida(outra);
        outra.generation += 1;
        outra.channelReady = false;
        outra.pending = new Set();
        mcpIndisponivelPorLateral.delete(id);
        entradas.delete(id);
      }
    }
    entradas.set(entrada.descriptor.id, entrada);
    idCorrente = entrada.descriptor.id;
  }

  /** @param {any} descritor @returns {any} a entrada nova (canal ainda não sobe) */
  function novaEntrada(descritor) {
    return {
      descriptor: descritor, channelReady: false, warming: null,
      pending: new Set(), pendingUser: null, settledTurn: null, generation: 0,
      instrucoesModo: '', prefixoArmado: false, promptLateral: '',
      /** O texto da resposta em curso, ainda sem mensagem. */ aoVivo: '',
      /** A pergunta que ainda não entrou na conversa. */ porSair: '',
      /** O turno começou na outra janela e o canal daqui ainda não subiu. */ adotada: false,
      catalogoModelos: null, modeloAplicado: false, configurando: false,
    };
  }

  /** Resolve o id ao descritor vivo, com o escopo do núcleo conferido. */
  async function resolverEntrada(input) {
    const id = typeof input === 'string' ? input : input?.id;
    if (typeof id !== 'string' || !ID_LATERAL_RE.test(id)) throw Error(mensagemTutor('err.preload.sideChat'));
    await carregarLoja();
    let descritor = loja?.descriptors[id];
    if (!descritor) {
      /* Histórico da 1.5.3: o mesmo payload de leitura, sem canal — motor
         antigo (pi/claude) abre só para leitura também aqui. */
      const historicos = await carregarLegados();
      descritor = historicos.descriptors[id];
    }
    if (!descritor) throw Error(mensagemTutor('err.sidechat.notFound'));
    const ctx = deps.sessaoPrincipal();
    if (!escopoConfere(descritor.mainSession, ctx.path, descritor.courseId, ctx.courseId)) {
      throw Error(mensagemTutor('err.sidechat.wrongSession'));
    }
    if (descritor.legado !== true && descritor.engine !== 'opencode') throw Error(mensagemTutor('err.sidechat.engineChanged'));
    const viva = entradas.get(id);
    if (viva && viva.descriptor.mainSession === descritor.mainSession) {
      if (!viva.channelReady) await recuperarDescritor(viva.descriptor);
      ativar(viva);
      return viva;
    }
    /* Retomável (decisão A + retomada-legado-restante): a primeira resolução
       adota na loja própria e a entrada nasce sobre a cópia —
       envio/modelo/rascunho persistem nela, nunca no arquivo legado. O
       campo `retomadaLegada` só existe quando o leitor resolveu um registro
       nativo opencode válido (estabelecido ou não); sem `ses_` nele, o
       `garantirCanal` cunha o id próprio da cópia. */
    const retomavel = descritor.legado === true && descritor.engine === 'opencode'
      && !!descritor.retomadaLegada;
    const descritorResolvido = retomavel ? await adotarLateralLegado(descritor) : descritor;
    const continuada = await assumirTurno(descritorResolvido);
    if (continuada) return continuada;
    await recuperarDescritor(descritorResolvido);
    const entrada = novaEntrada(descritorResolvido);
    ativar(entrada);
    return entrada;
  }

  /** Sobe a sessão própria do fake (uma por lateral) e marca o canal pronto. */
  async function garantirCanal(entrada) {
    if (entrada.channelReady && (!entrada.adotada || tradutorLateral.ocupado())) return entrada;
    await deps.garantirTutor();
    const descritor = entrada.descriptor;
    /* Legado não adotado nunca ganha canal: sem esta guarda, aquecer
       cunharia uma sessão efêmera no servidor para um chat somente leitura. */
    if (descritor.legado === true) {
      throw Error(mensagemTutor('tutor.error.legacyReadOnly'));
    }
    await carregarLoja();
    if (!(await registroPersistidoLateral(descritor))) {
      throw Error(mensagemTutor('err.sidechat.recordMissing'));
    }
    const caminhoNativo = typeof descritor.nativePath === 'string' && descritor.nativePath ? nomeDeCaminhoNativo(descritor.nativePath) : '';
    /* O fim do turno assumido pode ainda estar indo ao disco. */
    if (entrada.adotada) await turnoNativoDe(descritor)?.aguardar();
    const recuperado = caminhoNativo ? await recuperarConversaNativa(deps.invoke, caminhoNativo).catch(() => null) : null;
    if (recuperado) nativos.set(descritor.id, recuperado);
    const nativo = recuperado || await nativoDe(descritor);
    if (!nativo) throw Error(mensagemTutor('err.sidechat.createFail'));
    if (!nativo.nativeSessionId && !loja) throw Error(mensagemTutor('err.sidechat.createFail'));
    let serverId = String(nativo.nativeSessionId || '');
    if (!sessoesProntas.has(serverId)) {
      /* Pasta própria do lateral (`prepareSide`, `tutor-engine-host.cjs:251`):
         o id é o UUID do descritor nativo do lateral (`record.id` da fiel),
         não o `sc-<uuid>` nem o `ses_`. O MCP `mesa` é registrado nessa
         mesma pasta antes do admit, como o `openSession` fiel; a pasta, o MCP
         e o contrato do POST são os de `abrirConversaNoServe`. O lateral novo
         nasce com `nativeSessionId: null` (`conversations.cjs:246`) e o
         servidor cunha o `ses_` no POST sem `id` (`opencode-adapter.cjs:204-210`);
         o id devolvido é adotado e gravado no descritor nativo como o
         `onSessionId` fiel. */
      /* Criação leva o modelo como ref `{providerID, id}` como o adaptador
         fiel (`opencode-adapter.cjs:204-205`). */
      const modeloLateral = typeof nativo.model === 'string' ? nativo.model : '';
      const corteModelo = modeloLateral.indexOf('/');
      const refModelo = corteModelo > 0 && corteModelo < modeloLateral.length - 1
        ? {providerID: modeloLateral.slice(0, corteModelo), id: modeloLateral.slice(corteModelo + 1),
          ...(typeof nativo.effort === 'string' && nativo.effort ? {variant: nativo.effort} : {})} : null;
      const {idSessao} = await abrirConversaNoServe({
        invoke: deps.invoke, tutorHttp: deps.tutorHttp, idConversa: nativo.id,
        sessaoAtual: serverId,
        ...(refModelo ? {model: refModelo} : {}),
        registrarMcp: (pasta) => registrarMcpDoLateral(descritor, pasta),
        registrarReal: deps.registrarReal || (() => {}),
        registrarChamada: deps.registrarChamada || (() => {}),
        /* Sessão estabelecida (inclusive adotada da 1.5.3): readmitir como o
           `admitSession` fiel — achou, reaproveita; não achou, o POST com o
           mesmo id recria a sessão vazia. */
        antesDoPost: async () => {
          if (nativo.nativeEstablished !== true) return false;
          if (!serverId) return false;
          const achada = await deps.tutorHttp('GET', `/api/session/${encodeURIComponent(serverId)}`).catch(() => null);
          return Boolean(achada && achada.status >= 200 && achada.status < 300);
        },
      });
      if (idSessao && idSessao !== nativo.nativeSessionId) {
        nativo.nativeSessionId = idSessao;
        await gravarNativo(descritor, nativo, {nativeSessionId: idSessao});
      }
      serverId = String(nativo.nativeSessionId || idSessao || '');
      sessoesProntas.add(serverId);
    }
    /* Publica o prompt do lateral no canal de instruções da sessão, depois do
       MCP e do admit (`openSession`/`publishTutorPrompt` fiel,
       `opencode-adapter.cjs:171-189,233-239`). */
    await publicarPromptDoLateral(entrada);
    entrada.channelReady = true;
    entrada.adotada = false;
    idCorrente = descritor.id;
    deps.registrarReal('sidechatCanal', `sessão ${serverId} do lateral ${descritor.id} pronta no fake`);
    return entrada;
  }

  /** Valida as refs do pedido contra a biblioteca do porte. */
  function refsValidadas(raw) {
    const autorizados = deps.caminhosAutorizados();
    return refsLimpasLateral(raw).map((ref) => {
      if (autorizados.includes(ref.path) || ref.path.startsWith('livro:')) return ref;
      throw Error(`Referência inválida: ${ref.path}; esperado um PDF da biblioteca aberta.`);
    });
  }

  /** As últimas falas textuais da conversa principal, como o digest fiel. */
  async function linhasDoPrincipal(serverId, limite = 12) {
    /** @type {Array<Record<string, any>>} */
    let mensagens = [];
    try {
      const lidas = await deps.historicoPrincipal(serverId);
      mensagens = Array.isArray(lidas) ? lidas : [];
    } catch (erro) {
      /* sidechat-host.cjs:49: falha ao ler o principal vai ao log fiel e o
         restante do snapshot (sem histórico) continua. */
      registrarLogLateral(`histórico do principal ilegível: ${/** @type {any} */ (erro)?.message || erro}`);
      return [];
    }
    /** @type {string[]} */
    const linhas = [];
    for (const mensagem of /** @type {any[]} */ (mensagens).slice(-limite)) {
      const texto = (Array.isArray(mensagem?.content) ? mensagem.content : [])
        .filter((/** @type {any} */ parte) => parte?.type === 'text')
        .map((/** @type {any} */ parte) => parte.text || '').join(' ');
      const limpo = umaLinhaLateral(texto).slice(0, 800);
      if (!limpo) continue;
      linhas.push(`${t(mensagem?.role === 'user' ? 'sidechatctx.roleUser' : 'sidechatctx.roleAssistant')}: ${limpo}`);
    }
    return linhas;
  }

  /** SHA-1 curto da chave do snapshot (o `crypto.createHash` fiel). */
  async function hashCurto(texto) {
    try {
      const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(texto));
      return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, 16);
    } catch {
      let hash = 0;
      for (const caractere of texto) hash = (Math.imul(hash, 31) + caractere.codePointAt(0)) | 0;
      return Math.abs(hash).toString(16).padStart(16, '0').slice(0, 16);
    }
  }

  /** O snapshot copiado da conversa principal (`sidechatSnapshot` fiel). */
  async function montarSnapshot(refsLimpas, estudoVivo = null) {
    const ctx = deps.sessaoPrincipal();
    const desligado = deps.estudoDesligado() === true;
    const estudo = estudoVivo || deps.estudoAtual();
    const study = desligado
      ? {title: '', xopp: ''}
      : {
        title: umaLinhaLateral(estudo.title).slice(0, 240),
        xopp: estudoVivo || deps.xoppPermitido(estudo.xopp) ? estudo.xopp : '',
      };
    const refsFormatadas = refsLimpas.slice(0, MAX_REFS).map((ref) => `${ref.path} (p. ${ref.page})`);
    const bloco = linhasDoContexto(idioma(), {
      course: desligado ? '' : umaLinhaLateral(deps.nomeCurso()),
      exercise: study.title, draft: study.xopp, refs: refsFormatadas,
    }).join('\n');
    const linhas = await linhasDoPrincipal(ctx.id);
    const at = agora();
    const cabeca = `${CONTEXT_START}\n${t('sidechatctx.main', {session: ctx.path})}\n${t('sidechatctx.copied', {at: new Date(at).toISOString()})}`;
    const historico = linhas.length ? `${t('sidechatctx.history')}\n${linhas.join('\n')}` : '';
    const digest = [cabeca, historico, bloco].filter(Boolean).join('\n\n');
    const chaveEstavel = JSON.stringify([
      desligado ? '' : umaLinhaLateral(deps.nomeCurso()), study.title, study.xopp, refsFormatadas,
    ]);
    const key = JSON.stringify([ctx.path, ctx.courseId, chaveEstavel, at, await hashCurto(digest)]);
    return {mainSession: ctx.path, refs: refsLimpas.slice(0, MAX_REFS).map((ref) => ({path: ref.path, page: ref.page})), study, at, digest, key};
  }

  /** Snapshot ou o erro nomeado de cópia, como o `snapshotOrFail` fiel. */
  async function snapshotOuFalha(rawRefs) {
    /* Na janela solta, os PDFs e o estudo abertos são os da principal, que já os validou. */
    const vivo = typeof deps.contextoDaPrincipal === 'function'
      ? await deps.contextoDaPrincipal().catch((/** @type {unknown} */ erro) => {
        deps.registrarChamada('sidechatContext', `a principal não deu o contexto: ${erro}`);
        throw Error(mensagemTutor('err.sidechat.copyFail'));
      })
      : null;
    if (vivo && vivo.sessao !== deps.sessaoPrincipal().path) throw Error(mensagemTutor('err.sidechat.mainChanged'));
    const snap = await montarSnapshot(vivo ? refsLimpasLateral(vivo.refs) : refsValidadas(rawRefs), vivo?.estudo);
    const ctx = deps.sessaoPrincipal();
    if (snap.mainSession !== ctx.path || typeof snap.digest !== 'string' || typeof snap.key !== 'string') {
      throw Error(mensagemTutor('err.sidechat.copyFail'));
    }
    return snap;
  }

  /** Os cartões do lateral pela fábrica B.7, com a sessão forçada no escopo. */
  async function cartoesDoLateral(id) {
    deps.definirSessaoCartaoForcada(id);
    try {
      const cartao = deps.cartao();
      return await cartao.metodos.cardList();
    } catch (erro) {
      deps.registrarChamada('sidechatCartoes', `cartões do lateral ${id} não leram: ${erro}`);
      return [];
    } finally {
      deps.definirSessaoCartaoForcada(null);
    }
  }

  async function payloadPara(entrada) {
    const descritor = entrada.descriptor;
    const nativo = nativoDeCache(descritor) || await nativoDe(descritor);
    const modelo = typeof nativo?.model === 'string' && nativo.model
      ? nativo.model
      : (typeof descritor.model === 'string' && descritor.model
        ? descritor.model
        : (typeof descritor.retomadaLegada?.model === 'string' ? descritor.retomadaLegada.model : null));
    const cards = await cartoesDoLateral(descritor.id);
    /* A resposta pode terminar durante a leitura; texto vivo e mensagens têm de
       ser do mesmo instante. */
    let mensagensLateral;
    let mensagensResolvidas;
    do {
      mensagensLateral = descritor.messages;
      mensagensResolvidas = await resolverMensagensDaConversa(deps.invoke, nomeDeCaminhoNativo(descritor.nativePath), Array.isArray(mensagensLateral) ? mensagensLateral : []);
    } while (mensagensLateral !== descritor.messages);
    return {
      id: descritor.id,
      engine: typeof descritor.engine === 'string' && descritor.engine ? descritor.engine : 'opencode',
      model: modelo,
      ...(propria ? {effort: typeof nativo?.effort === 'string' ? nativo.effort : ''} : {}),
      messages: mensagensVisiveis({...descritor, messages: mensagensResolvidas}, String(entrada.promptLateral || ''), Array.isArray(nativo?.turnMarks) ? nativo.turnMarks : []),
      ...(entrada.aoVivo ? {live: entrada.aoVivo} : {}),
      draft: typeof descritor.draft === 'string' ? descritor.draft : '',
      busy: (entrada.channelReady && descritor.id === idCorrente && tradutorLateral.ocupado())
        || descritor.delivery?.status === 'transmitting' || entrada.configurando === true,
      uncertain: entregaIncerta(entrada, descritor),
      context: {
        mainSession: descritor.context?.mainSession || '',
        refs: Array.isArray(descritor.context?.refs) ? descritor.context.refs : [],
        study: ehObjetoLateral(descritor.context?.study) ? descritor.context.study : {},
        at: descritor.context?.at || 0,
      },
      delivery: descritor.delivery ? {status: descritor.delivery.status, at: descritor.delivery.at || 0} : null,
      cards,
      createdAt: descritor.createdAt || 0,
      updatedAt: descritor.updatedAt || 0,
    };
  }

  /** As imagens da bandeja, validadas e codificadas como as do tutor principal. */
  function imagensAnexadas(raw) {
    if (raw === undefined || (Array.isArray(raw) && !raw.length)) return [];
    const invalido = () => {
      throw Error(mensagemTutor('err.sidechat.attachInvalid', {received: JSON.stringify(raw)?.slice(0, 80) ?? 'undefined'}));
    };
    if (!Array.isArray(raw) || raw.length > 4) invalido();
    /** @type {Array<{type: string, mime: string, uri: string}>} */
    const partes = [];
    for (const imagem of /** @type {any[]} */ (raw)) {
      const url = typeof imagem?.dataUrl === 'string' ? imagem.dataUrl : '';
      const casamento = /^data:([^;,]+);base64,/.exec(url);
      if (!casamento) invalido();
      partes.push({type: 'file', mime: casamento[1], uri: url});
    }
    return partes;
  }

  /** O bloco escondido dos cadernos anexados (`notebookNote` fiel). */
  function notaDeCadernos(raw) {
    if (raw === undefined || (Array.isArray(raw) && !raw.length)) return '';
    if (!Array.isArray(raw)) throw Error(mensagemTutor('err.sidechat.attachInvalid', {received: JSON.stringify(raw)?.slice(0, 80) ?? 'undefined'}));
    return blocoDeCadernos(raw, {idioma: idioma(), permitido: deps.xoppPermitido, recusa: mensagemTutor});
  }

  /**
   * O envio do lateral (`prompt` fiel), compartilhado pela fala do aluno e
   * pelo resultado do cartão (este sem envelope de contexto, como o
   * `sendText` do host). Sem fila: ocupado recusa com `waitTurn`.
   */
  async function enviarInterno(entrada, input, opcoes = {}) {
    const descritor = entrada.descriptor;
    const generation = entrada.generation;
    const vivo = () => entrada.generation === generation && entradas.get(descritor.id) === entrada;
    const interrompido = (/** @type {boolean} */ anexada) => ({
      sent: false, retryable: false, uncertain: true, appended: anexada, error: mensagemTutor('err.sidechat.interrupted'),
    });
    const imagens = imagensAnexadas(input?.images);
    if (typeof input?.text !== 'string' || (!input.text.trim() && !imagens.length)) throw Error(mensagemTutor('err.preload.message'));
    if (input.text.length > MAX_RASCUNHO) throw Error(mensagemTutor('err.sidechat.tooLong'));
    const nota = notaDeCadernos(input.notebooks);
    if (entrada.warming) await entrada.warming.catch(() => {});
    if (!vivo()) return interrompido(false);
    if (descritor.delivery?.status === 'transmitting') {
      return {sent: false, retryable: true, error: mensagemTutor('err.sidechat.pending')};
    }
    if (entregaIncerta(entrada, descritor)) {
      return {sent: false, retryable: false, uncertain: true, appended: false, error: mensagemTutor('err.sidechat.uncertain')};
    }
    try {
      await garantirCanal(entrada);
    } catch (erro) {
      if (!vivo()) return interrompido(false);
      return {sent: false, retryable: true, error: String(/** @type {any} */ (erro)?.message || erro)};
    }
    if (!vivo()) return interrompido(false);
    const nativo = nativoDeCache(descritor) || await nativoDe(descritor);
    const serverId = String(nativo?.nativeSessionId || descritor.nativeSessionId || '');
    const pasta = await pastaDaConversa(deps.invoke, nativo?.id || descritor.nativeId);
    await garantirMcpDoLateral(descritor, pasta);
    if (entregaIncerta(entrada, descritor)) {
      return {sent: false, retryable: false, uncertain: true, appended: false, error: mensagemTutor('err.sidechat.uncertain')};
    }
    if (!podeEnviarLateral(tradutorLateral.ocupado(), descritor.delivery?.status === 'transmitting' || entrada.configurando === true)) {
      return {sent: false, retryable: true, error: mensagemTutor('err.sidechat.waitTurn')};
    }
    /* O Parar clicado enquanto o canal subia: nada saiu ainda. */
    if (typeof input.cancelado === 'function' && input.cancelado()) return {sent: false, retryable: true, cancelado: true};
    let refeita = false;
    if (propria && input.refazer === true) {
      const messageID = nativo?.nativeTurns?.at?.(-1)?.messageId;
      if (messageID && descritor.messages?.some?.((/** @type {any} */ m) => m?.role === 'user')) {
        const marcada = await deps.tutorHttp('POST', `/api/session/${encodeURIComponent(serverId)}/revert/stage`, {messageID}, 120000).catch(() => null);
        if (!marcada || marcada.status < 200 || marcada.status >= 300) {
          return {sent: false, retryable: true, error: mensagemTutor('err.opencode.refused', {action: 'opencode.action.prompt'})};
        }
        refeita = true;
        /* As instruções podiam estar coladas na pergunta que sai. */
        if (entrada.instrucoesModo === 'prefix') entrada.prefixoArmado = false;
      }
    }
    const contexto = descritor.context;
    const incluirContexto = opcoes.cartao !== true && !!contexto?.digest
      && contextoMudou(descritor.contextDeliveredKey || '', contexto.key || '');
    const falada = input.text.trim();
    const texto = falada || (imagens.length ? t('send.imageOnly') : '');
    const envelope = [incluirContexto ? contexto.digest : (nota ? CONTEXT_START : ''), nota].filter(Boolean).join('\n');
    const mensagem = envelope ? `${envelope}${CONTEXT_END_MARKER}${texto}` : texto;
    /* Sem canal de instruções, o adaptador fiel cola o prompt marcado no
       primeiro envio (`instructionMode==='prefix' && !prefixArmed`,
       `opencode-adapter.cjs:393-394`; formato `markTutorPrompt`,
       `tutor-prompt-text.mjs:7-8,40-42`); a recusa desarma para a tentativa
       seguinte (`onRefused`, `:400`). */
    const prefixo = entrada.instrucoesModo === 'prefix' && !entrada.prefixoArmado ? String(entrada.promptLateral || '') : '';
    if (prefixo) entrada.prefixoArmado = true;
    const textoDoFio = prefixo ? markTutorPrompt(prefixo, mensagem) : mensagem;
    const promptId = uuid();
    const cadernosVisiveis = (Array.isArray(input.notebooks) ? input.notebooks : []).slice(0, 4)
      .map((item) => ({
        nome: String(item?.nome || '').slice(0, 200), pagina: Math.max(1, Math.trunc(Number(item?.pagina)) || 1),
        ...(item?.caminho ? {caminho: item.caminho} : {}), ...(item?.paginaId ? {paginaId: item.paginaId} : {}), ...(item?.recorte ? {recorte: item.recorte} : {}),
      }))
      .filter((item) => item.nome);
    const imagensDaFala = propria
      ? imagens.map((imagem) => ({type: 'image', data: imagem.uri.slice(imagem.uri.indexOf(',') + 1), mimeType: imagem.mime})) : [];
    const falaUsuario = {
      role: 'user', content: [{type: 'text', text: falada}, ...imagensDaFala],
      ...(propria ? {timestamp: agora()} : {}),
      ...(cadernosVisiveis.length ? {notebooks: cadernosVisiveis} : {}),
    };
    /* Repetir a pergunta que falhou: o servidor volta para antes dela (o revert
       do `retryLastTurn`), e o envio novo ocupa o lugar. */
    const antes = descritor.messages;
    if (refeita) descritor.messages = antes.slice(0, antes.findLastIndex((/** @type {any} */ m) => m?.role === 'user'));
    anexarMensagem(descritor, falaUsuario);
    entrada.porSair = '';
    entrada.pendingUser = falaUsuario;
    entrada.settledTurn = null;
    descritor.delivery = {id: promptId, status: 'transmitting', at: agora()};
    await salvarDescritor(descritor);
    if (propria) await registrarEntregaNativa(descritor, promptId, 'transmitting');
    const aindaVivo = () => vivo() && descritor.delivery?.id === promptId;
    tradutorLateral.aguardarAceite();
    /** @type {Record<string, unknown>} */
    /* O corpo do /prompt não leva `model` na 1.5.3 (opencode-adapter.cjs:396):
       o modelo do lateral foi por POST /model ou na criação. */
    const corpo = {
      id: idDoFioDeMensagem(promptId), text: textoDoFio, resume: true,
      ...(imagens.length ? {files: imagens} : {}),

    };
    deps.registrarReal('sidechatPrompt', `${mensagem.slice(0, 60)} [imagens=${imagens.length} contexto=${incluirContexto ? 1 : 0} prefixo=${prefixo ? 1 : 0}]`);
    let resposta;
    try {
      resposta = await deps.tutorHttp('POST', `/api/session/${encodeURIComponent(serverId)}/prompt`, corpo, 120000);
    } catch (erro) {
      tradutorLateral.recusar();
      if (!aindaVivo()) return interrompido(true);
      descritor.delivery = {id: promptId, status: 'uncertain', at: agora()};
      await registrarEntregaNativa(descritor, promptId, 'uncertain');
      await salvarDescritor(descritor);
      return {sent: false, retryable: false, uncertain: true, error: String(/** @type {any} */ (erro)?.message || erro)};
    }
    const item = resposta.payload?.data ?? resposta.payload;
    const aceito = resposta.status === 200 && item && (item.type === 'user' || item.role === 'user');
    const desfecho = classificarRespostaHttp(aceito, resposta.status);
    if (desfecho !== 'aceita') {
      /* `sidechat-manager.cjs:634-643` fiel + `opencode-delivery.cjs:108-116`:
         recusa provada (400/401/404/409) tira a bolha e marca refused com
         `err.opencode.refused`; o resto mantém a bolha, marca uncertain e
         devolve `err.opencode.unconfirmed` (nunca reenvia sozinho). */
      tradutorLateral.recusar();
      if (prefixo) entrada.prefixoArmado = false;
      if (!aindaVivo()) return interrompido(true);
      const recusada = desfecho === 'recusa';
      if (recusada && entrada.pendingUser === falaUsuario) {
        descritor.messages = refeita ? antes : (Array.isArray(descritor.messages) ? descritor.messages : []).filter((m) => m !== falaUsuario);
        if (refeita) await deps.tutorHttp('DELETE', `/api/session/${encodeURIComponent(serverId)}/revert`).catch(() => null);
        limitarMensagens(descritor);
      }
      if (entrada.pendingUser === falaUsuario) entrada.pendingUser = null;
      const statusEntrega = recusada ? 'refused' : 'uncertain';
      descritor.delivery = {id: promptId, status: statusEntrega, at: agora()};
      await registrarEntregaNativa(descritor, promptId, statusEntrega);
      await salvarDescritor(descritor);
      return {
        sent: false, retryable: recusada, uncertain: !recusada,
        error: mensagemTutor(recusada ? 'err.opencode.refused' : 'err.opencode.unconfirmed', {action: 'opencode.action.prompt'}),
      };
    }
    /* runId interno = promptId da entrega (o fio usa o id cunhado
       `msg_…`; o eco do servidor não pode virar a chave interna). */
    if (!aindaVivo()) {
      tradutorLateral.recusar();
      return interrompido(true);
    }
    tradutorLateral.abrirTurno(promptId);
    const messageIdMotor = String(item.id || corpo.id);
    entrada.pendingUser = null;
    const liquidada = entrada.settledTurn?.id === promptId ? entrada.settledTurn : null;
    entrada.settledTurn = null;
    descritor.delivery = {
      id: promptId, status: liquidada ? (liquidada.uncertain ? 'uncertain' : 'settled') : 'accepted', at: agora(),
    };
    if (incluirContexto) descritor.contextDeliveredKey = contexto.key || '';
    if (descritor.nativePath) {
      const nomeNativo = nomeDeCaminhoNativo(descritor.nativePath);
      const registroNativo = await lerConversaNativa(deps.invoke, nomeNativo).catch(() => null);
      const gravadas = Array.isArray(registroNativo?.messages) ? registroNativo.messages : (Array.isArray(nativo?.messages) ? nativo.messages : []);
      const base = refeita ? gravadas.slice(0, Math.max(0, gravadas.findLastIndex((/** @type {any} */ m) => m?.role === 'user'))) : gravadas;
      const turnos = [...(Array.isArray(registroNativo?.nativeTurns) ? registroNativo.nativeTurns : (Array.isArray(nativo?.nativeTurns) ? nativo.nativeTurns : [])).slice(0, refeita ? -1 : undefined),
        {user: promptId, messageId: messageIdMotor}].slice(-LOJA_CONVERSA_MAX_TURNOS);
      const turno = turnoNativoDe(descritor);
      if (turno) {
        try {
          await turno.aceitar({
            nomeConversa: nomeNativo, id: promptId,
            fala: {
              role: 'user', content: [{type: 'text', text: mensagem}, ...imagensDaFala], uuid: promptId, serverId: messageIdMotor,
              ...(propria ? {timestamp: falaUsuario.timestamp} : {}),
            },
            turnos, base,
            importedPrefixLength: Number.isInteger(registroNativo?.importedPrefixLength) ? registroNativo.importedPrefixLength : 0,
            preview: typeof registroNativo?.preview === 'string' ? registroNativo.preview : '',
          });
          const lido = await lerConversaNativa(deps.invoke, nomeNativo).catch(() => null);
          if (lido) nativos.set(descritor.id, lido);
        } catch (erro) {
          deps.registrarChamada('sidechatTurno', `${descritor.id}: ${erro}`);
        }
      }
      if (liquidada) await registrarEntregaNativa(descritor, promptId, liquidada.uncertain ? 'uncertain' : 'settled');
    }
    await salvarDescritor(descritor);
    return {sent: true, id: descritor.id, engine: 'opencode', streaming: tradutorLateral.ocupado()};
  }

  /** @param {any} entrada @param {string} tipoCartao @param {any} card @param {string} [erro] */
  function notificarCartao(entrada, tipoCartao, card, erro = '') {
    if (!card || typeof card.id !== 'string') return;
    disparar({
      id: entrada.descriptor.id, engine: 'opencode',
      event: {type: 'card', cardType: tipoCartao, card, ...(erro ? {error: erro} : {})},
    });
  }

  /** Roda a operação de cartão com a sessão do lateral forçada no escopo. */
  async function comCartao(entrada, operacao) {
    deps.definirSessaoCartaoForcada(entrada.descriptor.id);
    try {
      return await operacao(deps.cartao().metodos);
    } finally {
      deps.definirSessaoCartaoForcada(null);
    }
  }

  const metodos = {
    sidechatOpen: async (input = {}) => {
      if (!ehObjetoLateral(input)) throw Error(mensagemTutor('err.preload.request'));
      if (input.fresh !== undefined && typeof input.fresh !== 'boolean') throw Error(mensagemTutor('err.preload.request'));
      refsLimpasLateral(input.refs);
      const ctx = deps.sessaoPrincipal();
      /* Lateral histórico da conversa legada aberta: o painel mostra o
         descritor da 1.5.3 em leitura (a leitura fiel do store é local). */
      if (input.fresh !== true) {
        const historicos = await carregarLegados();
        const legadoId = historicos.mapping[ctx.path] || '';
        const legado = legadoId ? historicos.descriptors[legadoId] : undefined;
        if (legado && escopoConfere(legado.mainSession, ctx.path, legado.courseId, ctx.courseId)) {
          const retomavel = legado.engine === 'opencode' && !!legado.retomadaLegada;
          deps.registrarReal('sidechatOpen', retomavel
            ? `lateral legado ${legado.id} retomado (${legado.retomadaLegada.nativeSessionId || 'sem ses_ no descritor'})`
            : `lateral legado ${legado.id} em leitura`);
          return payloadPara(await resolverEntrada({id: legado.id}));
        }
      }
      await carregarLoja();
      if (input.fresh !== true && loja) {
        const existente = loja.descriptors[loja.mapping[ctx.path] || ''];
        if (existente && existente.engine === 'opencode'
          && escopoConfere(existente.mainSession, ctx.path, existente.courseId, ctx.courseId)) {
          deps.registrarReal('sidechatOpen', 'retomada do lateral da conversa principal');
          return payloadPara(await resolverEntrada({id: existente.id}));
        }
      }
      const snap = await snapshotOuFalha(input.refs);
      if (snap.mainSession !== ctx.path) throw Error(mensagemTutor('err.sidechat.mainChanged'));
      const nativeId = uuid();
      const lateralId = `sc-${uuid()}`;
      if (!ID_LATERAL_RE.test(lateralId)) throw Error(mensagemTutor('err.sidechat.createFail'));
      const modeloPrincipal = await deps.modeloPrincipal();
      const nativo = criarDescritorNativo({
        id: nativeId, courseId: ctx.courseId, started: agora(), preview: '',
        model: typeof modeloPrincipal === 'string' ? modeloPrincipal : null,
      });
      const nomeNativo = nomeDescritorNativo(nativeId, 'opencode');
      let caminhoNativo = '';
      try {
        const gravado = await naFilaDaConversa(nomeNativo,
          () => deps.invoke('casca_conversa_gravar', {nome: nomeNativo, texto: JSON.stringify(nativo)}));
        if (typeof gravado === 'string') caminhoNativo = gravado;
      } catch (erro) {
        deps.registrarChamada('sidechatNativoCriar', `${nomeNativo}: ${erro}`);
      }
      if (!caminhoNativo) throw Error(mensagemTutor('err.sidechat.createFail'));
      const descritor = montarDescritorLateralFiel({
        id: lateralId, engine: 'opencode', courseId: ctx.courseId, mainSession: ctx.path,
        createdAt: agora(), updatedAt: agora(), draft: '', messages: [], delivery: null,
        context: snap, contextDeliveredKey: '', session: null, nativePath: caminhoNativo,
      });
      if (!ID_LATERAL_RE.test(descritor.id)) throw Error(mensagemTutor('err.sidechat.createFail'));
      if (!loja) throw Error(mensagemTutor('err.sidechat.createFail'));
      nativos.set(descritor.id, nativo);
      loja.descriptors[descritor.id] = descritor;
      loja.mapping[ctx.path] = descritor.id;
      try { await gravarDescritorLateral(deps.invoke, descritor); }
      catch (erro) { deps.registrarChamada('sidechatGravar', `descritor lateral ${descritor.id}: ${erro}`); }
      try { await gravarIndiceLateral(deps.invoke, loja.mapping); }
      catch (erro) { deps.registrarChamada('sidechatGravar', `índice lateral: ${erro}`); }
      const entrada = novaEntrada(descritor);
      ativar(entrada);
      deps.registrarReal('sidechatOpen', `lateral ${descritor.id} criado com o contexto copiado`);
      return payloadPara(entrada);
    },
    sidechatRead: async (input = {}) => {
      deps.registrarReal('sidechatRead', 'leitura do lateral sem tocar o motor');
      return payloadPara(await resolverEntrada(input));
    },
    sidechatPrompt: async (input = {}) => {
      if (!deps.tutorLigado()) {
        deps.registrarChamada('sidechatPrompt', 'tutor desligado');
        return {sent: false, retryable: true, error: TEXTO_OPENCODE_AUSENTE};
      }
      const entrada = await resolverEntrada(input);
      if (entrada.descriptor.legado === true) {
        return {sent: false, retryable: false, error: mensagemTutor('tutor.error.legacyReadOnly')};
      }
      const recusa = typeof deps.recusaRodada === 'function' ? await deps.recusaRodada() : null;
      if (recusa) return {sent: false, retryable: false, error: recusa};
      entrada.porSair = typeof input.text === 'string' ? input.text : '';
      return acompanhar(envios, enviarInterno(entrada, input)).finally(() => { entrada.porSair = ''; });
    },
    sidechatWarm: async (input = {}) => {
      if (!deps.tutorLigado()) return {warmed: false};
      if (!ehObjetoLateral(input)) return {warmed: false};
      let entrada;
      try {
        entrada = await resolverEntrada(input);
      } catch {
        return {warmed: false};
      }
      if (entrada.descriptor.legado === true) return {warmed: false};
      if (entregaIncerta(entrada, entrada.descriptor)) return {warmed: false};
      if (!entrada.warming) {
        entrada.warming = garantirCanal(entrada)
          .then(() => true)
          .catch(() => false)
          .finally(() => { entrada.warming = null; });
      }
      return {warmed: await entrada.warming};
    },
    sidechatAbort: async (input = {}) => {
      if (!deps.tutorLigado()) return {aborted: false};
      const entrada = await resolverEntrada(input);
      if (!entrada.channelReady) return {aborted: false};
      const serverId = nativoDeCache(entrada.descriptor)?.nativeSessionId || entrada.descriptor.nativeSessionId;
      try {
        await deps.tutorHttp('POST', `/api/session/${encodeURIComponent(serverId)}/interrupt`, {}, 500);
        deps.registrarReal('sidechatAbort', 'interrupt só na sessão do lateral');
        return {aborted: true};
      } catch (erro) {
        return {aborted: false, error: String(/** @type {any} */ (erro)?.message || erro)};
      }
    },
    sidechatSave: async (input = {}) => {
      const entrada = await resolverEntrada(input);
      if (entrada.descriptor.legado === true) throw Error(mensagemTutor('tutor.error.legacyReadOnly'));
      if (typeof input.draft !== 'string') throw Error(mensagemTutor('err.preload.draft'));
      entrada.descriptor.draft = input.draft.slice(0, MAX_RASCUNHO);
      await salvarDescritor(entrada.descriptor);
      return {ok: true, draft: entrada.descriptor.draft};
    },
    sidechatSetModel: async (input = {}) => {
      if (!deps.tutorLigado()) throw Error(TEXTO_OPENCODE_AUSENTE);
      if (!ehObjetoLateral(input)) throw Error(mensagemTutor('err.preload.request'));
      const entrada = await resolverEntrada(input);
      const descritor = entrada.descriptor;
      if (descritor.legado === true) throw Error(mensagemTutor('tutor.error.legacyReadOnly'));
      /* `sidechat-manager.cjs:675-685` fiel: resolve → modelo objeto →
         incerta → sobe o canal → ocupado → `channel.setModel` (o
         `set_controls` de `sidechat-engine.cjs:98-104`/`service.cjs:329-343`). */
      const comNivel = propria !== null && typeof input.level === 'string';
      if (!ehObjetoLateral(input.model) && !comNivel) throw Error(mensagemTutor('err.model.notInTutor'));
      if (entregaIncerta(entrada, descritor)) throw Error(mensagemTutor('err.sidechat.uncertain'));
      await garantirCanal(entrada);
      if (tradutorLateral.ocupado() || descritor.delivery?.status === 'transmitting' || entrada.configurando === true) {
        throw Error(mensagemTutor('err.sidechat.waitTurn'));
      }
      if (entregaIncerta(entrada, descritor)) throw Error(mensagemTutor('opencode.svc.waitTurn'));
      const nativo = await nativoDe(entrada.descriptor);
      const modeloAtual = typeof nativo?.model === 'string' && nativo.model
        ? nativo.model
        : (typeof descritor.model === 'string' && descritor.model ? descritor.model : null);
      const atual = {model: modeloAtual, effort: propria ? nativo?.effort || null : null};
      const proxima = selecaoDeMudanca(atual, {
        ...(ehObjetoLateral(input.model) ? {model: input.model} : {}), ...(comNivel ? {level: input.level} : {}),
      });
      if (!proxima.ok) throw Object.assign(Error(mensagemTutor('err.model.notInTutor')), {notSent: true});
      entrada.configurando = true;
      try {
        /* `opencode-adapter-controls.mts:214-229` + `opencode-controls.cjs:52-78,170-178`
           fiéis: catálogo do canal na primeira troca, escolha conferida
           contra ele, POST /model na sessão do lateral, seleção gravada no
           descritor só depois do aceite. */
        const visto = Array.isArray(entrada.catalogoModelos) ? entrada.catalogoModelos : [];
        if (!(visto.length > 0 && entrada.modeloAplicado)) entrada.catalogoModelos = await carregarCatalogoLateral();
        const catalogo = visto.length > 0 ? visto : entrada.catalogoModelos;
        const escolha = proxima.selection;
        const compilada = compilarSelecao(escolha, catalogo);
        if (!compilada.ok) {
          const modelo = String(escolha.model || '').trim().slice(0, 400);
          const esforco = String(escolha.effort || '').trim().slice(0, 24);
          const chave = compilada.reason === 'model_unknown' || compilada.reason === 'model_invalid'
            ? 'opencode.controls.modelUnavailable' : 'opencode.controls.effortUnsupported';
          throw Object.assign(Error(mensagemTutor(chave, {model: modelo, effort: esforco})), {
            notSent: true, reason: compilada.reason,
          });
        }
        const serverIdModelo = String(nativo?.nativeSessionId || descritor.nativeSessionId || '');
        if (serverIdModelo) {
          const resposta = await deps.tutorHttp('POST',
            `/api/session/${encodeURIComponent(serverIdModelo)}/model`, {model: compilada.ref});
          if (!resposta || resposta.status < 200 || resposta.status >= 300) {
            throw Object.assign(Error(mensagemTutor('err.opencode.modelRefused', {
              model: `${compilada.ref.providerID}/${compilada.ref.id}`,
            })), {notSent: true, status: resposta?.status});
          }
        }
        if (nativo) {
          nativo.model = compilada.model;
          if (propria) {
            if (compilada.effort) nativo.effort = compilada.effort; else delete nativo.effort;
          }
          await gravarNativo(descritor, nativo, {model: compilada.model, ...(propria ? {effort: compilada.effort} : {})});
        } else {
          descritor.model = compilada.model;
        }
        entrada.modeloAplicado = true;
        await salvarDescritor(descritor);
      } finally {
        entrada.configurando = false;
      }
      deps.registrarReal('sidechatSetModel', `modelo do lateral = ${descritor.model || nativo?.model || '(padrão)'}`);
      return payloadPara(entrada);
    },
    sidechatContext: async (input = {}) => {
      const entrada = await resolverEntrada(input);
      if (entrada.descriptor.legado === true) throw Error(mensagemTutor('tutor.error.legacyReadOnly'));
      entrada.descriptor.context = await snapshotOuFalha(input.refs);
      await salvarDescritor(entrada.descriptor);
      deps.registrarReal('sidechatContext', 'contexto do lateral renovado pela ação explícita');
      return payloadPara(entrada);
    },
    sidechatCardAnswer: async (input = {}) => {
      const entrada = await resolverEntrada(input);
      const card = await comCartao(entrada, (m) => m.cardAnswer({id: input.cardId, answer: input.answer}));
      notificarCartao(entrada, 'update', card);
      return card;
    },
    sidechatCardDraft: async (input = {}) => {
      const entrada = await resolverEntrada(input);
      /* Sem aviso: o rascunho é o que já está na tela, e redesenhá-la no meio da digitação a apagava. */
      return comCartao(entrada, (m) => m.cardDraft({id: input.cardId, draft: input.draft}));
    },
    sidechatCardDismiss: async (input = {}) => {
      const entrada = await resolverEntrada(input);
      const card = await comCartao(entrada, (m) => m.cardDismiss({id: input.cardId}));
      notificarCartao(entrada, 'update', card);
      return card;
    },
    sidechatCardConclude: async (input = {}) => {
      const entrada = await resolverEntrada(input);
      const resultado = await comCartao(entrada, (m) => m.cardConclude({id: input.cardId}));
      notificarCartao(entrada, resultado?.ok ? 'update' : 'failed', resultado?.card, String(resultado?.error || ''));
      return resultado;
    },
    sidechatRespond: async (input = {}) => {
      if (!deps.tutorLigado()) throw Error(mensagemTutor('err.sidechat.noPending'));
      const entrada = await resolverEntrada(input);
      const resposta = input.response;
      if (!ehObjetoLateral(resposta) || typeof resposta.id !== 'string' || !resposta.id
        || resposta.id.length > MAX_ID_MENSAGEM) {
        throw Error(mensagemTutor('err.preload.response'));
      }
      if (!entrada.channelReady) throw Error(mensagemTutor('err.sidechat.noPending'));
      if (!entrada.pending.has(resposta.id)) throw Error(mensagemTutor('err.sidechat.noDialog'));
      const decisao = resposta.cancelled === true ? 'reject' : 'once';
      const serverId = nativoDeCache(entrada.descriptor)?.nativeSessionId || entrada.descriptor.nativeSessionId;
      /** @type {any} */
      let retorno = await deps.tutorHttp('POST',
        `/api/session/${encodeURIComponent(serverId)}/permission/${encodeURIComponent(resposta.id)}/reply`,
        {decision: decisao}).catch(() => null);
      /* Reenvio com `{reply}` só em HTTP 400, como `refusePermission` fiel
         (`opencode-adapter.cjs:306-308`, `{reply:'reject'}` no cancelamento). */
      if (retorno?.status === 400) {
        retorno = await deps.tutorHttp('POST',
          `/api/session/${encodeURIComponent(serverId)}/permission/${encodeURIComponent(resposta.id)}/reply`,
          {reply: decisao === 'reject' ? 'reject' : 'allow'}).catch(() => null);
      }
      if (!retorno || retorno.status >= 400) throw Error(mensagemTutor('err.dialog.notAccepted'));
      entrada.pending.delete(resposta.id);
      deps.registrarReal('sidechatRespond', `resposta ${resposta.id} ao canal lateral`);
      return {ok: true};
    },
  };

  /* Com a conversa na janela solta, nada daqui cria nem grava: a cópia em
     memória é velha. O rascunho segue no espelho local até a volta. */
  const metodosDaPagina = /** @type {typeof metodos} */ (Object.fromEntries(Object.entries(metodos).map(([nome, metodo]) => [
    nome, async (/** @type {any} */ input) => {
      if (cedido) throw Error('O chat lateral está na janela solta.');
      return metodo(input);
    }])));

  return {
    metodos: metodosDaPagina,
    /** A conversa principal desta página. @returns {{path: string, courseId: string}} */
    escopo: () => {
      const {path, courseId} = deps.sessaoPrincipal();
      return {path, courseId};
    },
    /** O que a janela solta copia desta página, já validado aqui. @param {unknown} refs */
    contextoVivo: (refs) => {
      const estudo = deps.estudoAtual();
      return {
        sessao: deps.sessaoPrincipal().path,
        refs: refsValidadas(refs),
        estudo: {title: String(estudo.title || ''), xopp: deps.xoppPermitido(estudo.xopp) ? estudo.xopp : ''},
      };
    },
    /* A API de eventos do renderer (`onSidechatEvent` do preload fiel). */
    assinar: (/** @type {(carga: any) => void} */ ouvinte) => {
      ouvintesLateral.add(ouvinte);
      return () => { ouvintesLateral.delete(ouvinte); };
    },
    /* O roteador do SSE global: quadro de sessão lateral nunca vai ao tradutor
       principal; o da sessão corrente alimenta o tradutor lateral. */
    rotaSseQuadro: (/** @type {any} */ quadro) => {
      const sessionId = quadro?.data?.sessionID;
      if (typeof sessionId !== 'string' || !sessionId) return false;
      const daPrincipal = sessionId === deps.sessaoPrincipal().id;
      if (!daPrincipal) gravador.receber(quadro);
      /* O turno já é da janela solta: aqui ele só fica guardado para a volta. */
      if (cedido && !tradutorLateral.ocupado()) return !daPrincipal;
      if (!loja) return false;
      const dono = Object.values(loja.descriptors).find((descritor) => {
        const nativo = nativoDeCache(descritor);
        return (nativo?.nativeSessionId || descritor.nativeSessionId) === sessionId;
      });
      if (!dono) {
        /* "Novo" na janela solta cria um lateral que esta página não leu: sem
           isto, o turno dele cairia na conversa principal. */
        return cedido && !daPrincipal;
      }
      const corrente = entradas.get(idCorrente)?.descriptor;
      if (corrente && sessionId === (nativoDeCache(corrente)?.nativeSessionId || corrente.nativeSessionId)) {
        tradutorLateral.receberSse(quadro.type, quadro.data && typeof quadro.data === 'object' ? quadro.data : {});
      }
      return true;
    },
    /* Troca de conversa principal: o canal para e o envio em voo vira incerto. */
    suspender: () => {
      let fechados = 0;
      for (const [id, entrada] of [...entradas]) {
        const turno = turnoNativoDe(entrada.descriptor);
        if (turno) void turno.flush().catch((erro) => deps.registrarChamada('sidechatTurno', `${entrada.descriptor.id}: ${erro}`));
        marcarInterrompida(entrada);
        /* O settled guardado sai direto, sem transicionar a entrega: um aceite
           órfão continua incerto na retomada, como no host fiel. */
        disparar({
          id: entrada.descriptor.id, engine: 'opencode',
          event: {
            type: 'agent_settled', cancelled: false, isError: false,
            uncertain: entrada.descriptor.delivery?.status === 'uncertain',
          },
        });
        entrada.generation += 1;
        entrada.channelReady = false;
        mcpIndisponivelPorLateral.delete(id);
        entradas.delete(id);
        fechados += 1;
      }
      if (!entradas.size) idCorrente = '';
      gravador.limpar();
      return {closed: fechados};
    },
    /* A conversa foi para a janela solta: esta página guarda uma cópia que vai
       envelhecer, e gravá-la apagaria o que a outra escrever. */
    ceder: () => { cedido = true; },
    /** A janela solta fechou: larga a cópia velha e relê tudo do disco. */
    retomar: () => { largar(); cedido = false; },
    /** O SSE está sendo escutado desde agora. */
    ouvindoSse: () => gravador.ouvindo(),
    concluirEnvios,
    gravarEmCurso,
    /**
     * A janela solta vai ler o disco: o envio termina, tudo é gravado, e o turno
     * em curso passa a ser dela.
     */
    entregarTurno: async () => {
      cedido = true;
      await concluirEnvios();
      for (const entrada of envios.size ? entradas.values() : []) {
        entrada.generation += 1;
        /* Passou do prazo antes de sair: a pergunta volta ao campo, na outra janela. */
        if (entrada.porSair && !entrada.descriptor.draft) {
          entrada.descriptor.draft = entrada.porSair;
          await salvarDescritor(entrada.descriptor);
        }
      }
      do await gravarEmCurso(); while (gravacoes.size);
      const turnos = gravador.exportar();
      largar();
      return turnos;
    },
    /** O lateral desta conversa (id do `mesa-mcp`) está aberto nesta janela? @param {unknown} conversa */
    temConversa: (conversa) => !!conversa && !cedido
      && [...entradas.values()].some((entrada) => nativoDeCache(entrada.descriptor)?.id === conversa),
    /**
     * O cartão que o tutor de um lateral mostra (`showCard`,
     * `sidechat-manager.cjs:752`): só com a conversa principal dele na tela.
     * @param {any} descritor o lateral dono, como está no disco @param {any} bruto
     * @returns {Promise<{id: string} | null>} `null` quando o lateral é de outra conversa
     */
    mostrarCartaoDe: async (descritor, bruto) => {
      const ctx = deps.sessaoPrincipal();
      if (!escopoConfere(descritor.mainSession, ctx.path, descritor.courseId, ctx.courseId)) return null;
      const {id, card} = await deps.cartao().mostrarCartao(bruto, descritor.id);
      const entrada = entradas.get(descritor.id);
      if (entrada) notificarCartao(entrada, 'shown', card);
      return {id};
    },
    /* O envio do resultado do cartão volta pela sessão do lateral. */
    enviarTextoCartao: async (/** @type {string} */ id, /** @type {string} */ texto) => {
      if (!deps.tutorLigado()) return {sent: false, retryable: true, error: TEXTO_OPENCODE_AUSENTE};
      const entrada = await resolverEntrada({id});
      if (entrada.descriptor.legado === true) {
        return {sent: false, retryable: false, error: mensagemTutor('tutor.error.legacyReadOnly')};
      }
      const recusa = typeof deps.recusaRodada === 'function' ? await deps.recusaRodada() : null;
      if (recusa) return {sent: false, retryable: false, error: recusa};
      return acompanhar(envios, enviarInterno(entrada, {text: texto}, {cartao: true}));
    },
    temSessao: (/** @type {unknown} */ id) => typeof id === 'string' && entradas.has(id),
    tradutorOcupado: () => tradutorLateral.ocupado(),
    /** Resposta em andamento ou pergunta ainda saindo. */
    respondendo: () => tradutorLateral.ocupado() || envios.size > 0,
    fecharSse: () => { gravador.limpar(); tradutorLateral.fecharSse(); },
    /* O servidor caiu para religar: o próximo envio sobe o canal de novo. */
    reiniciarPonte: () => {
      sessoesProntas.clear();
      mcpIndisponivelPorLateral.clear();
      for (const entrada of entradas.values()) Object.assign(entrada, {channelReady: false, modeloAplicado: false});
    },
    /* O `get_messages` fiel chamado no `pi-connect` (`tutor-session-ipc.cjs:62-65`):
       o connect do tutor sincroniza o histórico dos laterais abertos com o
       servidor, com a condição/erro de `service.cjs:294-295`. A leitura do
       lateral (`sidechat-manager.cjs:499-503`) segue sem tocar no motor. */
    sincronizarHistoricoNoConnect: async () => {
      if (cedido) return;
      for (const entrada of [...entradas.values()]) {
        await sincronizarHistoricoDoLateral(entrada);
      }
    },
  };
}



