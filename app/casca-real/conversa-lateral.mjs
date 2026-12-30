// @ts-check
/* Descritor nativo do chat lateral no formato e lugar da fiel 1.5.3:
   `conversations/opencode-<uuid>.json` (`createNativeConversation` em
   `desk/src/agents/conversations.cjs:230-266`). O descritor lateral em
   `sidechats/sc-<uuid>.json` guarda só os campos do descritor lateral fiel
   (`sidechat-store.cjs:143-199`) e `sidechats/index.json` o mapa por conversa
   principal; o caminho nativo fica em `claude` no disco (em memória
   `nativePath`, `sidechat-store.cjs:169-179`). */

const UUID_CONVERSA_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NOME_CONVERSA_RE = /^(opencode|claude)-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.json$/;
const SESSAO_WIRE_RE = /^ses[A-Za-z0-9_-]{1,80}$/;

const turnosValidos = (/** @type {unknown} */ turnos) => Array.isArray(turnos) && turnos.length <= 200
  && turnos.every((/** @type {any} */ turno) => turno && typeof turno === 'object' && !Array.isArray(turno)
    && typeof turno.user === 'string' && turno.user.length <= 200
    && typeof turno.messageId === 'string' && turno.messageId.length <= 200);

/** @param {unknown} valor @returns {boolean} */
export function ehUuidConversa(valor) {
  return typeof valor === 'string' && UUID_CONVERSA_RE.test(valor);
}

/** @param {string} id @param {string} [engine] @returns {string} */
export function nomeDescritorNativo(id, engine = 'opencode') {
  if (!ehUuidConversa(id)) {
    throw Error(`descritor nativo: recebido id ${JSON.stringify(id)}; esperado UUID em minúsculas.`);
  }
  if (engine !== 'opencode' && engine !== 'claude') {
    throw Error(`descritor nativo: recebido engine ${JSON.stringify(engine)}; esperado "opencode" ou "claude".`);
  }
  return `${engine}-${id}.json`;
}

/** @param {string} caminho @returns {string} */
export function nomeDeCaminhoNativo(caminho) {
  return String(caminho || '').replace(/\\/g, '/').split('/').pop() || '';
}

/**
 * O descritor nativo recém-criado pela fiel (`createNativeConversation`):
 * campos, ordem e `nativeSessionId: null` para OpenCode.
 * @param {{id: string, courseId?: string, started?: number, preview?: string, model?: string | null}} opcoes
 * @returns {Record<string, any>}
 */
export function criarDescritorNativo({id, courseId = '', started = Date.now(), preview = '', model = null}) {
  if (!ehUuidConversa(id)) {
    throw Error(`criarDescritorNativo: recebido id ${JSON.stringify(id)}; esperado UUID.`);
  }
  const descritor = {
    schemaVersion: 1,
    engine: 'opencode',
    id,
    nativeSessionId: null,
    nativeEstablished: false,
    courseId: typeof courseId === 'string' ? courseId.slice(0, 400) : '',
    started: Number.isFinite(started) ? started : Date.now(),
    preview: typeof preview === 'string' ? preview.slice(0, 4000) : '',
  };
  if (typeof model === 'string' && model) descritor.model = model.slice(0, 400);
  return descritor;
}

/**
 * Valida o registro nativo como o `validDescriptor`/`readNativeConversation`
 * da fiel; fora disso é null (corrompido não vira conversa).
 * @param {unknown} raw
 * @param {string} nome
 * @returns {Record<string, any> | null}
 */
export function validarDescritorNativo(raw, nome) {
  const casa = NOME_CONVERSA_RE.exec(String(nome || ''));
  if (!casa || !raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const [, motor, uuid] = casa;
  const bruto = /** @type {Record<string, any>} */ (raw);
  if (bruto.schemaVersion !== 1 || bruto.engine !== motor) return null;
  if (typeof bruto.id !== 'string' || bruto.id.toLowerCase() !== uuid.toLowerCase()) return null;
  const nativoOk = motor === 'opencode'
    ? bruto.nativeSessionId === null || (typeof bruto.nativeSessionId === 'string' && SESSAO_WIRE_RE.test(bruto.nativeSessionId))
    : typeof bruto.nativeSessionId === 'string' && UUID_CONVERSA_RE.test(bruto.nativeSessionId);
  if (!nativoOk) return null;
  if (typeof bruto.nativeEstablished !== 'boolean') return null;
  if (typeof bruto.courseId !== 'string' || bruto.courseId.length > 400) return null;
  if (!Number.isFinite(bruto.started) || bruto.started < 0) return null;
  if (typeof bruto.preview !== 'string' || bruto.preview.length > 4000) return null;
  if (bruto.model !== undefined && (typeof bruto.model !== 'string' || bruto.model.length > 400)) return null;
  if (bruto.messages !== undefined && !Array.isArray(bruto.messages)) return null;
  if (bruto.delivery !== undefined && (!bruto.delivery || typeof bruto.delivery !== 'object'
    || typeof bruto.delivery.id !== 'string' || !bruto.delivery.id || typeof bruto.delivery.status !== 'string')) return null;
  if (bruto.nativeTurns !== undefined && !turnosValidos(bruto.nativeTurns)) return null;
  return bruto;
}

/** @param {unknown} texto @param {string} nome @returns {Record<string, any> | null} */
export function analisarDescritorNativo(texto, nome) {
  if (typeof texto !== 'string' || !texto) return null;
  /** @type {any} */
  let bruto;
  try { bruto = JSON.parse(texto); } catch { return null; }
  return validarDescritorNativo(bruto, nome);
}

/**
 * A prévia do descritor nativo (`previewOf` de `native-persistence.cjs`):
 * a primeira fala do aluno cortada em 160 caracteres.
 * @param {unknown} mensagens @returns {string}
 */
export function previaDeMensagens(mensagens) {
  for (const mensagem of Array.isArray(mensagens) ? mensagens : []) {
    if (!mensagem || typeof mensagem !== 'object' || mensagem.role !== 'user') continue;
    const parte = (Array.isArray(mensagem.content) ? mensagem.content : [])
      .find((/** @type {any} */ item) => item && item.type === 'text' && typeof item.text === 'string');
    if (parte) return String(parte.text).slice(0, 160);
  }
  return '';
}

/**
 * Descritor lateral com os campos e a ordem da fiel (`newDescriptor` +
 * `descriptorForDisk`); `nativePath` vira `claude` no disco.
 * @param {Record<string, any>} valores
 * @returns {Record<string, any>}
 */
export function montarDescritorLateralFiel(valores) {
  return {
    schemaVersion: 1,
    id: valores.id,
    engine: typeof valores.engine === 'string' && valores.engine ? valores.engine : 'opencode',
    courseId: typeof valores.courseId === 'string' ? valores.courseId : '',
    mainSession: typeof valores.mainSession === 'string' ? valores.mainSession : '',
    createdAt: Number.isFinite(valores.createdAt) ? valores.createdAt : 0,
    updatedAt: Number.isFinite(valores.updatedAt) ? valores.updatedAt : 0,
    draft: typeof valores.draft === 'string' ? valores.draft : '',
    messages: Array.isArray(valores.messages) ? valores.messages : [],
    delivery: valores.delivery ?? null,
    context: valores.context ?? null,
    contextDeliveredKey: typeof valores.contextDeliveredKey === 'string' ? valores.contextDeliveredKey : '',
    session: valores.session ?? null,
    nativePath: typeof valores.nativePath === 'string' && valores.nativePath ? valores.nativePath : null,
  };
}

/** @param {Record<string, any>} descritor @returns {Record<string, any>} */
export function lateralParaDisco(descritor) {
  const {nativePath, claude: _claude, ...resto} = descritor;
  return {...resto, claude: typeof nativePath === 'string' && nativePath ? nativePath : null};
}

/** @param {Record<string, any>} bruto @returns {Record<string, any>} */
export function lateralDoDisco(bruto) {
  const {claude, ...resto} = bruto;
  return montarDescritorLateralFiel({...resto, nativePath: typeof claude === 'string' ? claude : null});
}

/**
 * O descritor nativo de um lateral antigo do porte (campos `nativeId`,
 * `nativeSessionId`/`serverId`, `model` embutidos na entrada `sc-<uuid>`).
 * @param {Record<string, any>} descritor
 * @param {string} nativeId
 * @param {number} [agora]
 * @returns {Record<string, any>}
 */
export function nativoDeLateralAntigo(descritor, nativeId, agora = Date.now()) {
  const nativeSessionId = Object.hasOwn(descritor, 'nativeSessionId')
    ? descritor.nativeSessionId
    : (typeof descritor.serverId === 'string' && descritor.serverId ? descritor.serverId : null);
  const messages = Array.isArray(descritor.messages) ? descritor.messages.slice() : [];
  const nativo = {
    schemaVersion: 1,
    engine: 'opencode',
    id: nativeId,
    nativeSessionId: nativeSessionId ?? null,
    nativeEstablished: Object.hasOwn(descritor, 'nativeEstablished')
      ? descritor.nativeEstablished === true
      : Boolean(nativeSessionId),
    courseId: typeof descritor.courseId === 'string' ? descritor.courseId : '',
    started: Number.isFinite(descritor.createdAt) ? descritor.createdAt : agora,
    preview: previaDeMensagens(messages),
  };
  if (typeof descritor.model === 'string' && descritor.model) nativo.model = descritor.model;
  if (messages.length) nativo.messages = messages;
  const delivery = descritor.delivery;
  if (delivery && typeof delivery === 'object' && typeof delivery.id === 'string' && delivery.id
    && typeof delivery.status === 'string' && delivery.status) {
    nativo.delivery = {id: delivery.id, status: delivery.status};
  }
  return nativo;
}
