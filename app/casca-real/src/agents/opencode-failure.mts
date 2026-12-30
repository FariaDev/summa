// @ts-check
/* Classificação da falha do provedor no turno OpenCode (#577, revisão): sai
   de `opencode-events.cjs` para o leitor do SSE continuar abaixo do teto. Só
   traduz o erro em frase curta; o texto cru volta no `detail` para o
   adaptador gravar no desk.log, nunca interpolado na frase da conversa. */

import {message, parseMessage} from '../i18n.mjs';
import {isPlainObject} from '../plain-object.mts';

/**
 * A frase do erro de um turno, como mensagem marcada do catálogo.
 * @param {unknown} raw o `error` de `session.step.failed`/`session.execution.failed`
 * @returns {string}
 * @example providerFailureMessage({type: 'provider.auth', status: 403, response: {body: '{"error":{"type":"FreeTierError"}}'}}) // marca 'opencode.event.freeTier'
 * @example providerFailureMessage({type: 'provider.free-limit', status: 429, response: {body: '{"error":{"type":"FreeUsageLimitError"}}'}}) // marca 'opencode.event.freeLimit'
 */
export function providerFailureMessage(raw) {
  if (isProviderAuthError(raw)) return message('opencode.event.providerAuthNoProvider');
  if (isFreeLimitError(raw)) return message('opencode.event.freeLimit');
  if (isFreeTierError(raw)) return message('opencode.event.freeTier');
  if (isProviderUnreachableError(raw)) return message('opencode.event.providerUnreachable');
  if (isNetworkError(raw)) return message('opencode.event.network');
  /* Sem classe conhecida (#577, revisão): a frase é fixa e diz o que fazer;
     o texto cru do provedor nunca é interpolado — ele vai no `detail` do
     evento, que o adaptador grava no desk.log e corta antes da conversa. */
  return errorDetail(raw) ? message('opencode.event.providerFailed') : message('opencode.event.turnFailed');
}

/**
 * O payload do `error` que sai para o adaptador: frase curta traduzida e, só
 * na falha de conta e no fallback sem classe, o detalhe cru para o log.
 * @param {string} code código do evento (`OPENCODE_TURN_FAILED`/`OPENCODE_SESSION_ERROR`)
 * @param {unknown} failure o erro recebido do provedor
 * @returns {Record<string, unknown>}
 * @example turnErrorPayload('OPENCODE_TURN_FAILED', {message: 'quota exceeded'}) // providerFailed, com detail para o log
 */
export function turnErrorPayload(code, failure) {
  const auth = isProviderAuthError(failure);
  const text = providerFailureMessage(failure);
  const fallback = parseMessage(text)?.key === 'opencode.event.providerFailed';
  const detail = auth || fallback ? errorDetail(failure) : '';
  return {code, message: text, ...(auth ? {auth: true} : {}), ...(detail ? {detail} : {})};
}

/**
 * O texto cru do provedor para o desk.log: tipo, mensagem e corpo da resposta
 * de cada nível da cadeia — o mesmo texto que os classificadores leem.
 * @param {unknown} raw o erro recebido
 * @returns {string}
 * @example errorDetail({type: 'provider.auth', response: {body: '{"error":"invalid_grant"}'}}) // inclui o corpo
 */
export function errorDetail(raw) {
  return errorSearchText(raw).trim().slice(0, 400);
}

/* Recusa de modelo no turno (`provider.no-route`/`Model unavailable`): o
   adaptador troca a escolha e avisa; o erro genérico não entra no diário como
   segunda mensagem (#528). O detalhe técnico fica no desk.log do adaptador.
   O ChatGPT devolve `model_not_found: The '…' model is not supported when
   using Codex with a ChatGPT account` (#577): mesma recusa, texto diferente.
   Conta de outro provedor pode dizer só que o modelo `does not exist` ou
   `is not found` (#577, revisão) — mas só com o nome do modelo adjacente
   (#654): "The model config file does not exist" é arquivo de configuração
   sumido, não recusa, e trocar a escolha por causa dele cobra do aluno. */
const MODEL_REFUSAL_RE = /provider[._ -]?no-route|model[._ -]?unavailable|model[._ -]?not[._ -]?found|model is not supported|models?\/[\w.-]+\s+(?:does not exist|is not found)|models?\b[\s:'"`]*[\w][\w.-]*['"`]?\s+(?:does not exist|is not found)|models?\s+(?:does not exist|is not found)/i;
/**
 * @param {unknown} raw o erro recebido do provedor
 * @returns {boolean}
 * @example isModelRefusal({type: 'provider.no-route', message: 'Model unavailable: opencode/x'}) // true
 */
export function isModelRefusal(raw) {
  if (typeof raw === 'string') return MODEL_REFUSAL_RE.test(raw);
  if (!isPlainObject(raw)) return false;
  return raw.modelRefusal === true || MODEL_REFUSAL_RE.test(errorSearchText(raw));
}

/* Recusa de credencial do provedor (401/Invalid credential) não é texto para
   a tela: a pessoa precisa da frase curta e do conserto, e o JSON fica no log.
   O xAI devolve 400 com `invalid_grant` quando a conta expirou ou foi
   desconectada (#577): é reconexão, não escolha de modelo. A chave pode vir
   em JSON na mensagem (`invalid_api_key`), com outro separador, ou só no
   `response.body` sem `message` (#577, revisão): lê o mesmo texto encadeado
   que a recusa de modelo lê. As palavras soltas `unauthorized`/
   `authentication` só contam em campo estruturado (`type`/`code`) (#654):
   em texto livre, mesmo com 403, uma ferramenta local cuja própria
   autenticação falhou não manda reconectar a conta do provedor. Status 401
   segue prova sozinho — no turno do provedor ele é a conta recusada. */
/**
 * @param {unknown} raw o erro recebido do provedor
 * @returns {boolean}
 * @example isProviderAuthError({status: 400, message: '{"error":{"code":"invalid_api_key"}}'}) // true
 * @example isProviderAuthError({message: 'MCP notebook tool: authentication failed for the local tool server'}) // false
 */
export function isProviderAuthError(raw) {
  const nodes = errorChain(raw).filter(isPlainObject);
  if (nodes.some((node) => Number(node.status) === 401 || String(node.reason || '') === 'authentication')) return true;
  const structured = nodes.map((node) => `${typeof node.type === 'string' ? node.type : ''} ${typeof node.code === 'string' ? node.code : ''}`).join('\n');
  if (/unauthorized|authentication/i.test(structured)) return true;
  if (/\b401\b|invalid[._ -]?grant|invalid[._ -]?credential|invalid[._ -]?api[._ -]?key|refresh token is invalid|invalid refresh token/i.test(errorSearchText(raw))) return true;
  return false;
}

/* Códigos que provam falta de rede (DNS, roteamento, tempo esgotado). O `fetch`
 * do Node embrulha o original no `cause`, então o código vale nos dois níveis. */
const NETWORK_CODES = ['ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH', 'ETIMEDOUT'];

/* Recusa local e TLS (revisão rodada 5): porta parada, certificado vencido ou
 * autoassinado e modelo parado não são "confira sua internet" — têm frase
 * própria (`opencode.event.providerUnreachable`). */
const UNREACHABLE_CODES = ['ECONNREFUSED'];

/* O erro e o `cause` em cadeia (o `fetch` do Node embrulha o original uma vez;
 * três níveis bastam e o `cause` de `Error` real também entra, porque
 * `isPlainObject` aceita instância de `Error`). */
/**
 * @param {unknown} raw o erro recebido
 * @returns {any[]}
 * @example errorChain({message: 'fetch failed', cause: {code: 'EAI_AGAIN'}}).length // 2
 */
function errorChain(raw: unknown): any[] {
  const chain: any[] = [];
  let node: any = raw;
  for (let depth = 0; depth < 3 && (typeof node === 'string' || isPlainObject(node)); depth++) {
    chain.push(node);
    if (!isPlainObject(node)) break;
    node = node.cause;
  }
  return chain;
}

/**
 * @param {unknown} raw o erro recebido
 * @returns {string[]}
 * @example errorCodes({cause: {code: 'eai_again'}}) // ['EAI_AGAIN']
 */
function errorCodes(raw) {
  return errorChain(raw).filter(isPlainObject).map((node) => (typeof node.code === 'string' ? node.code.toUpperCase() : ''));
}

/**
 * @param {unknown} raw o erro recebido
 * @returns {string}
 * @example errorMessageChain({message: 'a', cause: {message: 'b'}}) // 'a\nb'
 */
function errorMessageChain(raw) {
  return errorChain(raw).map((node) => errorText(node)).filter(Boolean).join('\n');
}

/* O texto inteiro em que os classificadores procuram: tipo/código, mensagem e
   `response.body` de cada nível da cadeia (#577, revisão). Sem isto, o erro
   que só traz o corpo (sem `message`) era invisível para a conta. */
/**
 * @param {unknown} raw o erro recebido
 * @returns {string}
 * @example errorSearchText({type: 'provider.auth', response: {body: '{"error":"invalid_grant"}'}}) // inclui o corpo
 */
function errorSearchText(raw) {
  return errorChain(raw).map((node) => {
    if (typeof node === 'string') return node;
    if (!isPlainObject(node)) return '';
    const type = typeof node.type === 'string' ? node.type : typeof node.code === 'string' ? node.code : '';
    const body = isPlainObject(node.response) ? String(node.response.body || '') : '';
    return `${type} ${errorText(node)} ${body}`;
  }).filter(Boolean).join('\n');
}

/**
 * @param {unknown} raw o erro recebido
 * @returns {boolean}
 * @example isProviderUnreachableError({message: 'connect ECONNREFUSED 127.0.0.1:11434'}) // true
 */
function isProviderUnreachableError(raw) {
  const codes = errorCodes(raw);
  if (codes.some((code) => UNREACHABLE_CODES.includes(code) || code.startsWith('CERT_') || code.startsWith('ERR_TLS') || code.startsWith('ERR_SSL'))) return true;
  return /connection refused|ECONNREFUSED|certificad|certificate|self[ -]signed|unable to verify|fails to verify|SSL handshake|\bTLS\b|model is offline/i.test(errorMessageChain(raw));
}

/* Sem rede (auditoria rodada 4, sem-conexão; revisão rodada 5): só o que é
 * prova real — código de DNS/roteamento/tempo ou texto de DNS/rede. `fetch
 * failed` sozinho segue rede (não há mais prova); com `cause` de recusa local
 * ou TLS, quem decide é o `isProviderUnreachableError` acima, que roda antes.
 * `offline` fora de frase de conexão ("model is offline") não é rede. */
/**
 * @param {unknown} raw o erro recebido
 * @returns {boolean}
 * @example isNetworkError({code: 'ENOTFOUND', message: 'getaddrinfo ENOTFOUND api.openai.com'}) // true
 */
function isNetworkError(raw) {
  const codes = errorCodes(raw);
  if (codes.some((code) => NETWORK_CODES.includes(code))) return true;
  const text = errorMessageChain(raw);
  if (/getaddrinfo|network error|ERR_INTERNET_DISCONNECTED|internet desconectada|sem (conex[aã]o|internet|rede)|appears to be offline|you're offline|está offline/i.test(text)) return true;
  return /fetch failed|failed to fetch/i.test(text);
}

/* O Zen responde 403 com corpo `FreeTierError` quando recusa o grátis. */
/**
 * @param {unknown} raw o erro recebido
 * @returns {boolean}
 * @example isFreeTierError({status: 403, response: {body: '{"error":{"type":"FreeTierError"}}'}}) // true
 */
function isFreeTierError(raw) {
  if (!isPlainObject(raw) || raw.status !== 403) return false;
  const response = isPlainObject(raw.response) ? raw.response : {};
  return String(response.body ?? '').includes('FreeTierError');
}

/* O 2.2.4 responde 429 com corpo `FreeUsageLimitError` quando o grátis bate
   no limite do serviço (medido em 2026-11-05, sem credencial e com as travas
   da Mesa): não é cota do aluno nem pedido de espera — é o grátis que não
   respondeu aqui. O `type` exato decide; o texto e o corpo cobrem o mesmo erro
   que chega sem o `type` (por exemplo, via `session.error`). */
/**
 * @param {unknown} raw o erro recebido
 * @returns {boolean}
 * @example isFreeLimitError({type: 'provider.free-limit', status: 429}) // true
 */
function isFreeLimitError(raw) {
  if (isPlainObject(raw) && String(raw.type) === 'provider.free-limit') return true;
  if (isPlainObject(raw) && Number(raw.status) === 429) {
    const response = isPlainObject(raw.response) ? raw.response : {};
    if (String(response.body ?? '').includes('FreeUsageLimitError')) return true;
  }
  return /free usage limit reached|freeusagelimit/i.test(errorText(raw));
}

/**
 * A mensagem de um nível do erro: `message` direto ou `data.message`.
 * @param {unknown} raw o erro recebido (ou um nível da cadeia)
 * @returns {string}
 * @example errorText({data: {message: 'quota exceeded'}}) // 'quota exceeded'
 */
export function errorText(raw) {
  if (typeof raw === 'string') return raw;
  if (!isPlainObject(raw)) return '';
  if (typeof raw.message === 'string') return raw.message;
  return isPlainObject(raw.data) && typeof raw.data.message === 'string' ? raw.data.message : '';
}
