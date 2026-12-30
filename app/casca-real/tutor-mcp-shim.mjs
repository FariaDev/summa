// @ts-check
/* MCP `mesa` por pasta de conversa (fiel 1.5.3): o registro é da pasta
   (`opencode-adapter.cjs:250-252`, `opencode-mcp.cjs:91-101`) e é feito no
   connect/preparo de cada conversa, antes do `POST /api/session`
   (`openSession`), e conferido antes de cada envio (`ensureMesaMcp`,
   `opencode-mcp-recovery.cjs`). Aqui ficam a chamada host de registro, a
   espera pelo `connected` pela consulta GET e a religação com `replace` quando
   o MCP caiu; o DELETE/PUT executável acontece só no host. */

import {mensagemTutor} from './tutor-fake.mjs';

const MCP_TIMEOUT_MS = 10000;
const MCP_POLL_MS = 100;
const MCP_GRACE_MS = 250;
const SESSAO_OPENCODE_RE = /^ses[A-Za-z0-9_-]{1,80}$/;

/* A linha de indisponibilidade do tutor (#55) nos catálogos fiéis
   (`desk/src/locales/{pt-BR,en}.json:1963`, chave
   `opencode.mcp.unavailableTutor`), escolhida pelo idioma do tutor como o
   `tutorT` do `languageHost` em `opencode-tutor-host.cjs:156,199`. */
const NOTA_MCP_INDISPONIVEL_POR_IDIOMA = {
  'pt-BR': 'As ferramentas da Summa não estão disponíveis nesta sessão. Diga isso ao aluno em vez de tentar `read` ou `skill`.',
  en: 'The Summa tools are unavailable in this session. Tell the student that instead of trying `read` or `skill`.',
};

/** @param {unknown} idioma @returns {string} */
export function notaMcpMesaIndisponivel(idioma) {
  return NOTA_MCP_INDISPONIVEL_POR_IDIOMA[idioma === 'en' ? 'en' : 'pt-BR'];
}

/**
 * Mensagem marcada do motivo da falha do MCP `mesa` (`opencode-mcp.cjs:73-79`
 * da fiel): código HTTP vira `opencode.mcp.failed.http`; `timeout`, `failed`/
 * `error` e o resto viram `opencode.mcp.failed` com a chave do motivo. O
 * toast do renderer traduz pelo catálogo fiel da UI (`chat-events.mjs:283-285`).
 * @param {unknown} status
 * @returns {string}
 * @example mensagemFalhaMcp('timeout') // marcador de opencode.mcp.failed com reason.timeout
 */
export function mensagemFalhaMcp(status) {
  const bruto = String(status ?? '').trim();
  if (/^\d{3}$/.test(bruto)) return mensagemTutor('opencode.mcp.failed.http', {status: bruto});
  if (bruto === 'timeout') return mensagemTutor('opencode.mcp.failed', {reason: mensagemTutor('opencode.mcp.reason.timeout')});
  if (bruto === 'failed' || bruto === 'error') return mensagemTutor('opencode.mcp.failed', {reason: mensagemTutor('opencode.mcp.reason.refused')});
  return mensagemTutor('opencode.mcp.failed', {reason: mensagemTutor('opencode.mcp.reason.noAnswer')});
}

/* Conversas cuja falha a janela já conhece. @type {Set<string>} */
const semFerramentas = new Set();

/**
 * O que a janela precisa saber de um registro: a falha, ou a volta das
 * ferramentas numa conversa que estava sem elas. `null` quando nada mudou.
 * @param {any} desfecho @param {string} conversationId
 * @returns {Record<string, unknown> | null}
 * @example eventoDasFerramentas({connected: false, status: 'failed'}, 'c')?.code // 'OPENCODE_MCP_FAILED'
 */
export function eventoDasFerramentas(desfecho, conversationId) {
  if (desfecho?.connected === true) {
    return semFerramentas.delete(conversationId) ? {type: 'desk_tools_ready', conversationId} : null;
  }
  semFerramentas.add(conversationId);
  return {type: 'desk_warn', conversationId, message: mensagemFalhaMcp(desfecho?.status), code: 'OPENCODE_MCP_FAILED'};
}

/**
 * O prompt do tutor com a linha de indisponibilidade quando o MCP `mesa` não
 * conectou (`opencode-adapter.cjs:222-229`: base trimada + nota trimada,
 * separadas por linha em branco); conectado devolve só a base trimada.
 * @param {unknown} prompt @param {{mcpIndisponivel?: boolean, idioma?: unknown}} [opcoes]
 * @returns {string}
 * @example comporPromptTutor('Tutor', {mcpIndisponivel: true, idioma: 'pt-BR'}).includes('não estão disponíveis')
 */
export function comporPromptTutor(prompt, {mcpIndisponivel = false, idioma = 'pt-BR'} = {}) {
  const base = String(prompt || '').trim();
  if (!mcpIndisponivel) return base;
  return [base, notaMcpMesaIndisponivel(idioma)].filter(Boolean).join('\n\n');
}

/** O id do envelope de resposta como `wireItem(payload).id` fiel (`opencode-http.cjs:151-154`). @param {unknown} payload @returns {string} */
function idDaSessaoCriada(payload) {
  if (!payload || typeof payload !== 'object') return '';
  const interno = /** @type {{data?: unknown}} */ (payload).data ?? payload;
  if (!interno || typeof interno !== 'object') return '';
  return String(/** @type {{id?: unknown}} */ (interno).id || '');
}

/**
 * O contrato do `admitSession` fiel (`opencode-adapter.cjs:204-211`) para o
 * `POST /api/session` de qualquer conversa (principal, lateral, legado e
 * tinta): 2xx com id `ses_` igual ao já aberto (`sessaoAtual`) ou, em
 * conversa nova, `ses_` válido cunhado pelo servidor; senão loga a linha
 * fiel na área `opencode` e lança a mensagem codificada
 * (`err.opencode.sessionRefused` fora de 2xx, `err.opencode.otherSession` em
 * 2xx sem id válido), com `notSent`.
 * @param {unknown} criada resposta `{status, payload}` do POST
 * @param {{sessaoAtual?: string, registrarChamada?: (nome: string, detalhe: unknown) => void}} [opcoes]
 * @returns {string}
 * @example admitirSessaoDaResposta({status: 200, payload: {data: {id: 'ses_x'}}}) // 'ses_x'
 */
export function admitirSessaoDaResposta(criada, {sessaoAtual = '', registrarChamada = () => {}} = {}) {
  const resposta = /** @type {{status?: unknown, payload?: unknown}} */ (criada && typeof criada === 'object' ? criada : {});
  const status = Number(resposta.status);
  const criadaOk = Number.isFinite(status) && status >= 200 && status < 300;
  const id = idDaSessaoCriada(resposta.payload);
  const atual = String(sessaoAtual || '');
  if (criadaOk && id && id === atual) return id;
  if (criadaOk && !atual && SESSAO_OPENCODE_RE.test(id)) return id;
  registrarChamada('opencode', `sessão não criada: HTTP ${resposta.status}, id recebido ${JSON.stringify(id)}`);
  const chave = criadaOk ? 'err.opencode.otherSession' : 'err.opencode.sessionRefused';
  throw Object.assign(Error(mensagemTutor(chave)), {notSent: true});
}

/**
 * Atalho da sessão descartável da tinta (`sessaoAtual` vazia): o servidor
 * cunha o `ses_`, como `notebook-ink-bridge.cjs` com `sessionId: ''`.
 * @param {unknown} criada
 * @param {{registrarChamada?: (nome: string, detalhe: unknown) => void}} [opcoes]
 * @returns {string}
 * @example sessaoDescartavelDaTinta({status: 200, payload: {data: {id: 'ses_x'}}}) // 'ses_x'
 */
export function sessaoDescartavelDaTinta(criada, opcoes = {}) {
  return admitirSessaoDaResposta(criada, {sessaoAtual: '', ...opcoes});
}

/** @param {unknown} payload @returns {string} */
export function statusMcpMesaDoPayload(payload) {
  const itens = Array.isArray(/** @type {any} */ (payload)?.data) ? /** @type {any} */ (payload).data : [];
  const mesa = itens.find((/** @type {any} */ item) => String(item?.name || '') === 'mesa');
  if (!mesa) return '';
  const bruto = mesa.status;
  if (typeof bruto === 'string') return bruto;
  if (bruto && typeof bruto === 'object' && typeof bruto.status === 'string') return bruto.status;
  return '';
}

/** O que o OpenCode disse da falha, para o registro do app. @param {unknown} payload @returns {string} */
export function erroMcpMesaDoPayload(payload) {
  const itens = Array.isArray(/** @type {any} */ (payload)?.data) ? /** @type {any} */ (payload).data : [];
  const mesa = itens.find((/** @type {any} */ item) => String(item?.name || '') === 'mesa');
  return String(mesa?.status?.error || '').slice(0, 300);
}

/** @param {unknown} pasta @returns {string} */
function consultaDaPasta(pasta) {
  if (typeof pasta !== 'string' || !pasta) {
    throw Error(`mcp mesa: recebido pasta ${JSON.stringify(pasta)}; esperado o caminho não vazio da pasta da conversa.`);
  }
  return `?location[directory]=${encodeURIComponent(pasta)}`;
}

/**
 * Consulta o status do MCP `mesa` na pasta da conversa.
 * @param {{tutorHttp: (m: string, r: string, c?: unknown) => Promise<any>, pasta: string}} deps
 * @returns {Promise<string>}
 */
export async function statusMcpMesaNaPasta({tutorHttp, pasta}) {
  const resposta = await tutorHttp('GET', `/api/mcp${consultaDaPasta(pasta)}`).catch(() => null);
  return statusMcpMesaDoPayload(resposta?.payload);
}

/** Fim da folga ainda devida a cada pasta; quem envia espera o que faltar. @type {Map<string, number>} */
const folgaDevida = new Map();

/** @param {string} pasta @returns {Promise<void>} */
async function esperarFolgaDevida(pasta) {
  const falta = (folgaDevida.get(pasta) || 0) - Date.now();
  folgaDevida.delete(pasta);
  if (falta > 0) await new Promise((resolve) => setTimeout(resolve, Math.min(falta, MCP_GRACE_MS)));
}

/**
 * Espera o MCP `mesa` chegar a `connected`/`ready`; `failed`/`error` e o
 * prazo devolvem o motivo. O quadro de folga depois de conectado é o mesmo
 * do `waitMesaMcp` fiel (o catálogo de ferramentas aparece depois do status).
 * Com `folgaNoEnvio`, a folga fica para o `garantirMcpMesaNaPasta` de antes da
 * pergunta: abrir a conversa não precisa do catálogo, só enviar precisa.
 * @param {{tutorHttp: (m: string, r: string, c?: unknown) => Promise<any>, pasta: string, timeoutMs?: number, pollMs?: number, folgaNoEnvio?: boolean}} deps
 * @returns {Promise<{connected: boolean, status?: string, reason?: string}>}
 */
export async function esperarMcpMesaNaPasta({tutorHttp, pasta, timeoutMs, pollMs, folgaNoEnvio = false}) {
  const limite = Date.now() + (Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0 ? Number(timeoutMs) : MCP_TIMEOUT_MS);
  const pausa = Number.isFinite(Number(pollMs)) && Number(pollMs) > 0 ? Number(pollMs) : MCP_POLL_MS;
  while (Date.now() < limite) {
    const resposta = await tutorHttp('GET', `/api/mcp${consultaDaPasta(pasta)}`).catch(() => null);
    const status = statusMcpMesaDoPayload(resposta?.payload);
    if (status === 'connected' || status === 'ready') {
      folgaDevida.set(pasta, Date.now() + MCP_GRACE_MS);
      if (!folgaNoEnvio) await esperarFolgaDevida(pasta);
      return {connected: true};
    }
    if (status === 'failed' || status === 'error') {
      const erro = erroMcpMesaDoPayload(resposta?.payload);
      return {connected: false, status, reason: `status ${status}${erro ? `: ${erro}` : ''}`};
    }
    await new Promise((resolve) => setTimeout(resolve, pausa));
  }
  return {connected: false, status: 'timeout', reason: 'timeout'};
}

/**
 * Registra o MCP `mesa` na pasta da conversa (com `livro`, só as ferramentas
 * daquele livro, o `SUMMA_BOOK_ONLY` da 1.5.3; com `lateral`, as sete do chat
 * lateral, o `LEARNING_DESK_PDF_ONLY`) e espera o handshake; nunca
 * lança (falha de MCP não derruba o estudo, como na fiel).
 * @param {{invoke: (c: string, a?: Record<string, unknown>) => Promise<any>,
 *   tutorHttp: (m: string, r: string, c?: unknown) => Promise<any>, pasta: string,
 *   replace?: boolean, livro?: string, lateral?: boolean, idioma?: string, folgaNoEnvio?: boolean, registrarReal?: (n: string, d: unknown) => void,
 *   registrarChamada?: (n: string, d: unknown) => void, timeoutMs?: number, pollMs?: number}} deps
 * @returns {Promise<{connected: boolean, status?: string, reason?: string}>}
 */
export async function registrarMcpMesaNaPasta({
  invoke, tutorHttp, pasta, replace = false, livro = '', lateral = false, idioma = 'pt-BR',
  registrarReal = () => {}, registrarChamada = () => {}, timeoutMs, pollMs, folgaNoEnvio = false,
}) {
  try {
    /* T1/S2-H: o corpo do PUT (command/environment) nasce e trafega só no
       host; este renderer entrega exclusivamente pasta+replace ao comando de
       alto nível. O polling de leitura continua no transporte porque não
       executa nem muta nada além da consulta já permitida. */
    const registro = await invoke('casca_mesa_mcp_registrar', {pasta, replace, ...(livro ? {livro} : {}), ...(lateral ? {lateral} : {}), ...(idioma === 'en' ? {idioma} : {})});
    if (!registro || typeof registro.status !== 'number' || typeof registro.connected !== 'boolean') {
      const recebido = registro && typeof registro === 'object'
        ? {status: typeof registro.status, connected: typeof registro.connected}
        : registro;
      throw Error(`mcp mesa: recebido ${JSON.stringify(recebido)} de casca_mesa_mcp_registrar; esperado {status: número, connected: boolean}.`);
    }
    if (registro.status < 200 || registro.status >= 300) {
      const status = String(registro.status);
      registrarChamada('mcpMesa', `MCP mesa não registrou na pasta da conversa: HTTP ${status}`);
      return {connected: false, status};
    }
    const desfecho = await esperarMcpMesaNaPasta({tutorHttp, pasta, timeoutMs, pollMs, folgaNoEnvio});
    if (desfecho.connected) registrarReal('mcpMesa', 'MCP mesa registrado na pasta da conversa e conectado');
    else registrarChamada('mcpMesa', `MCP mesa não conectou na pasta da conversa: ${desfecho.reason}`);
    return desfecho;
  } catch (erro) {
    registrarChamada('mcpMesa', `registro do MCP mesa falhou: ${erro}`);
    return {connected: false, status: 'error'};
  }
}

/**
 * Confere o MCP `mesa` antes do envio e religa pelo comando host com
 * `replace` quando caiu (o `ensureMesaMcp` fiel); nunca lança.
 * @param {{invoke: (c: string, a?: Record<string, unknown>) => Promise<any>,
 *   tutorHttp: (m: string, r: string, c?: unknown) => Promise<any>, pasta: string, idioma?: string,
 *   registrarReal?: (n: string, d: unknown) => void,
 *   registrarChamada?: (n: string, d: unknown) => void, timeoutMs?: number, pollMs?: number}} deps
 * @returns {Promise<{connected: boolean, status?: string, reason?: string}>}
 */
export async function garantirMcpMesaNaPasta(deps) {
  const {tutorHttp, pasta, registrarReal = () => {}} = deps;
  try {
    const status = await statusMcpMesaNaPasta({tutorHttp, pasta});
    if (status === 'connected' || status === 'ready') {
      await esperarFolgaDevida(pasta);
      return {connected: true};
    }
    registrarReal('mcpMesa', `MCP mesa ${status || 'sem resposta'} antes do envio; religando`);
    return await registrarMcpMesaNaPasta({...deps, replace: true});
  } catch (erro) {
    const registrarChamada = deps.registrarChamada || (() => {});
    registrarChamada('mcpMesa', `conferência do MCP mesa falhou: ${erro}`);
    return {connected: false, status: 'error'};
  }
}
