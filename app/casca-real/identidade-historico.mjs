// @ts-check
/* Porte de `src/history-identity.cjs` (1.5.3, #115). Ao abrir uma conversa, a
   tela mostra a cópia do disco; logo depois o `connect` entrega o histórico do
   tutor. Com a mesma identidade nas duas, o `showHistory` não remonta a lista.
   Só entra o que a tela mostra: `id`/`uuid` ficam de fora. */

const ENCODER_IDENTIDADE = new TextEncoder();

/** Chaves em outra ordem dão o mesmo objeto, preservando o caminho rápido do
 *  `JSON.stringify` nativo sem função replacer por elemento.
 * @param {any} valor @param {string} [chave] @returns {any} */
function ordenarObjetoHistorico(valor, chave = '') {
  if (valor === null || typeof valor !== 'object') return valor;
  if (typeof valor.toJSON === 'function') {
    const convertido = valor.toJSON(chave);
    if (convertido === null || typeof convertido !== 'object') return convertido;
    valor = convertido;
  }
  if (Array.isArray(valor)) {
    const len = valor.length;
    let temObjeto = false;
    for (let i = 0; i < len; i += 1) {
      const item = valor[i];
      if (item !== null && typeof item === 'object') { temObjeto = true; break; }
    }
    if (!temObjeto) return valor;
    const out = new Array(len);
    for (let i = 0; i < len; i += 1) out[i] = ordenarObjetoHistorico(valor[i], String(i));
    return out;
  }
  const chaves = Object.keys(valor);
  if (chaves.length > 1) chaves.sort();
  /** @type {Record<string, any>} */
  const ordenado = Object.create(null);
  for (let i = 0; i < chaves.length; i += 1) {
    const k = chaves[i];
    ordenado[k] = ordenarObjetoHistorico(valor[k], k);
  }
  return ordenado;
}

/** Epoch em `timestamp`, senão data textual, como o `historyTurns` lê. */
function instante(/** @type {any} */ mensagem) {
  const numero = Number(mensagem?.timestamp);
  if (Number.isFinite(numero) && numero > 0) return numero;
  return Math.max(0, Date.parse(mensagem?.createdAt || mensagem?.created_at || '') || 0);
}

const textoDaParte = (/** @type {any} */ valor) => (Array.isArray(valor)
  ? valor.map((item) => (typeof item === 'string' ? item : String(item?.text || ''))).filter(Boolean).join('\n')
  : String(valor ?? ''));

/** @param {any} parte @returns {unknown[]} */
function parteVisivel(parte) {
  if (typeof parte === 'string') return ['text', parte];
  if (!parte || typeof parte !== 'object') return ['', String(parte ?? '')];
  const tipo = String(parte.type || '');
  if (tipo === 'text') return [tipo, String(parte.text ?? '')];
  if (tipo === 'thinking') return [tipo, String(parte.thinking ?? parte.text ?? '')];
  if (tipo === 'toolCall') {
    return [tipo, String(parte.id || ''), String(parte.name || ''), parte.argumentsTruncated === true,
      ordenarObjetoHistorico(parte.arguments ?? {}),
      parte.result === undefined ? null : String(parte.result ?? ''), parte.isError === true, Number(parte.endedAt) || 0];
  }
  if (tipo === 'toolResult') return [tipo, String(parte.toolCallId || ''), textoDaParte(parte.text ?? parte.content), parte.isError === true];
  return [tipo, ordenarObjetoHistorico(parte)];
}

/**
 * Mesma sessão, mesmas mensagens de exibição e mesmos cartões devolvem a mesma
 * chave; qualquer diferença de conteúdo devolve outra.
 * @param {{session?: string, messages?: any[], cards?: any[]}} historico @returns {Promise<string>}
 * @example await identidadeHistorico({session: 'a', messages: []}) === await identidadeHistorico({session: 'b', messages: []}) // false
 */
export async function identidadeHistorico({session = '', messages = [], cards = []}) {
  const cartoes = cards.filter((cartao) => typeof cartao?.id === 'string' && Number.isFinite(Number(cartao.createdAt)))
    .sort((a, b) => Number(a.createdAt) - Number(b.createdAt))
    .map((cartao) => ordenarObjetoHistorico(cartao));
  const total = messages.length;
  const visiveis = new Array(total);
  for (let i = 0; i < total; i += 1) {
    const mensagem = messages[i];
    const conteudo = mensagem?.content;
    let partes;
    if (Array.isArray(conteudo)) {
      const n = conteudo.length;
      if (n === 1) partes = [parteVisivel(conteudo[0])];
      else {
        partes = new Array(n);
        for (let j = 0; j < n; j += 1) partes[j] = parteVisivel(conteudo[j]);
      }
    } else {
      partes = [parteVisivel(conteudo ?? '')];
    }
    const detalhes = mensagem?.details;
    visiveis[i] = [
      String(mensagem?.role || ''),
      instante(mensagem),
      String(mensagem?.toolCallId || ''),
      mensagem?.isError === true,
      partes,
      detalhes == null ? null : ordenarObjetoHistorico(detalhes),
    ];
  }
  const sessaoOrdenada = session && typeof session === 'object' ? ordenarObjetoHistorico(session) : session;
  const bytes = ENCODER_IDENTIDADE.encode(JSON.stringify([sessaoOrdenada, visiveis, cartoes]));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  let hex = '';
  for (let i = 0; i < digest.length; i += 1) {
    const b = digest[i];
    hex += (b < 16 ? '0' : '') + b.toString(16);
  }
  return hex;
}
