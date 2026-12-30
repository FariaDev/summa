// @ts-check
/* Leitor dos dados legados da Summa 1.5.3 copiados para a raiz de
   `Summa Nativo/` (`conversations/`, `sidechats/`, `activities/`): espelho
   somente-leitura dos stores fiéis — descritores nativos
   (`src/agents/conversations.cjs` + `conversation-part-validation.mts` +
   `conversation-attachments.cjs`), normalização de histórico
   (`src/agents/history.cjs`), laterais (`sidechat-store.cjs`) e atividades
   (`activity-store.cjs`). Pi antigo (`.jsonl`) cortado pelo Lucas 18/12:
   não é lido/listado aqui. Nada aqui escreve arquivo: quem lê é o comando
   Rust `casca_legado_*` (contenção + tetos); este módulo só valida texto,
   normaliza mensagens para a forma que o renderer fiel já desenha e resolve
   anexos por referência. Arquivo corrompido/ilegível é pulado (null) ou,
   quando o registro migrado (`estado.json`) o conhecia, listado como
   indisponível — nunca derruba a lista, como no host fiel (`sessionInfo`). */

import {
  MAX_ARGUMENTOS, MAX_DETALHES, MAX_FERRAMENTA, MAX_FONTE, MAX_IMAGEM_BYTES, MAX_IMAGEM_CHARS,
  MAX_MODELO, MAX_PARTES, MAX_TEXTO, cortar, ehObjetoLegado, normalizarMensagensLegadas, textoLegado,
} from './leitor-mensagens.mjs';

const PREFIXO_LEGADO = 'legado:';
const PREVISAO_INDISPONIVEL = 'Sessão indisponível — arquivo preservado';
const TEXTO_IMAGEM_AUSENTE = '[imagem indisponível]';
const MAX_MENSAGENS_LEGADO = 5000;
const MAX_DESCRITOR_BYTES = 13 * 1024 * 1024;
const MAX_ID_CURSO = 400;
const MAX_PREVISAO = 4000;
const MAX_RASCUNHO_LATERAL = 100000;
const MAX_DIGEST_LATERAL = 200000;
const RE_ANEXO = /^[0-9a-f]{64}\.[a-z0-9]{1,8}$/;
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const RE_DESCRITOR_LEGADO = /^(claude|opencode)-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.json$/;
const RE_SESSAO_WIRE = /^ses[A-Za-z0-9_-]{1,80}$/;
const RE_ID_LATERAL_LEGADO = /^sc-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;


/** @param {string} rel @returns {string} o último trecho do caminho relativo */
function baseDeRelativo(rel) {
  const partes = String(rel || '').split('/');
  return partes[partes.length - 1] || '';
}

/** @param {string} rel @returns {boolean} nome de JSONL do Pi antigo (cortado; nada nele é lido) */
function ehArquivoPiLegado(rel) {
  return /^pi-\d+\.jsonl$/.test(baseDeRelativo(rel));
}





/** @param {unknown} parte @returns {boolean} espelho de `validImagePart` */
function imagemValidaLegada(parte) {
  if (!ehObjetoLegado(parte)) return false;
  if (parte.attachment !== undefined) {
    if (typeof parte.attachment !== 'string' || !RE_ANEXO.test(parte.attachment)) return false;
    if (parte.data !== undefined) return false;
    if (!Number.isInteger(parte.bytes) || parte.bytes <= 0 || parte.bytes > MAX_IMAGEM_BYTES) return false;
  } else if (typeof parte.data !== 'string' || !parte.data || parte.data.length > MAX_IMAGEM_CHARS) return false;
  if (typeof parte.mimeType !== 'string' || parte.mimeType.length > 100) return false;
  if (parte.source !== undefined && (typeof parte.source !== 'string' || parte.source.length > MAX_FONTE)) return false;
  return true;
}

/** @param {unknown} parte @returns {boolean} espelho de `validatePart` */
function parteValidaLegada(parte) {
  if (!ehObjetoLegado(parte)) return false;
  if (parte.type === 'text') return typeof parte.text === 'string' && parte.text.length <= MAX_TEXTO;
  if (parte.type === 'thinking') return typeof parte.thinking === 'string' && parte.thinking.length <= MAX_TEXTO;
  if (parte.type === 'image') return imagemValidaLegada(parte);
  if (parte.type === 'toolCall') {
    if (parte.id !== undefined && (typeof parte.id !== 'string' || parte.id.length > MAX_FERRAMENTA)) return false;
    if (parte.name !== undefined && (typeof parte.name !== 'string' || parte.name.length > MAX_FERRAMENTA)) return false;
    if (parte.arguments !== undefined) {
      try { if (JSON.stringify(parte.arguments).length > MAX_ARGUMENTOS) return false; } catch { return false; }
    }
    return parte.argumentsTruncated === undefined || parte.argumentsTruncated === true;
  }
  if (parte.type === 'toolResult') {
    if (parte.toolCallId !== undefined && (typeof parte.toolCallId !== 'string' || parte.toolCallId.length > MAX_FERRAMENTA)) return false;
    if (parte.text !== undefined && (typeof parte.text !== 'string' || parte.text.length > MAX_TEXTO)) return false;
    return parte.isError === undefined || typeof parte.isError === 'boolean';
  }
  return false;
}

/** @param {unknown} mensagem @returns {boolean} espelho de `validateMessage` */
function mensagemValidaLegada(mensagem) {
  if (!ehObjetoLegado(mensagem)) return false;
  if (mensagem.role !== 'user' && mensagem.role !== 'assistant' && mensagem.role !== 'toolResult') return false;
  if (!Array.isArray(mensagem.content) || mensagem.content.length > MAX_PARTES) return false;
  if (mensagem.timestamp !== undefined && !(Number.isFinite(mensagem.timestamp) && mensagem.timestamp > 0)) return false;
  if (mensagem.model !== undefined && (typeof mensagem.model !== 'string' || mensagem.model.length > MAX_MODELO)) return false;
  if (mensagem.modelName !== undefined && (typeof mensagem.modelName !== 'string' || mensagem.modelName.length > MAX_MODELO)) return false;
  if (mensagem.toolCallId !== undefined && (typeof mensagem.toolCallId !== 'string' || mensagem.toolCallId.length > MAX_FERRAMENTA)) return false;
  if (mensagem.isError !== undefined && typeof mensagem.isError !== 'boolean') return false;
  return mensagem.content.every((parte) => parteValidaLegada(parte));
}

/**
 * Valida o texto de um descritor nativo como o `readNativeConversation`
 * fiel: nome gerenciado manda no motor, schema/tetos exatos; qualquer
 * desvio é null (corrompido), nunca Pi silencioso.
 * @param {unknown} texto @param {string} rel caminho relativo do arquivo
 * @returns {Record<string, any> | null} o registro validado ou null
 */
function analisarDescritorNativo(texto, rel) {
  const casa = RE_DESCRITOR_LEGADO.exec(baseDeRelativo(rel));
  if (!casa || typeof texto !== 'string') return null;
  if (new TextEncoder().encode(texto).length > MAX_DESCRITOR_BYTES) return null;
  /** @type {any} */
  let bruto;
  try { bruto = JSON.parse(texto); } catch { return null; }
  if (!ehObjetoLegado(bruto)) return null;
  const [_, motor, uuid] = casa;
  if (bruto.schemaVersion !== 1 || bruto.engine !== motor) return null;
  if (typeof bruto.id !== 'string' || !RE_UUID.test(bruto.id) || bruto.id.toLowerCase() !== uuid.toLowerCase()) return null;
  const nativoOk = motor === 'opencode'
    ? bruto.nativeSessionId === null || (typeof bruto.nativeSessionId === 'string' && RE_SESSAO_WIRE.test(bruto.nativeSessionId))
    : typeof bruto.nativeSessionId === 'string' && RE_UUID.test(bruto.nativeSessionId);
  if (!nativoOk) return null;
  if (typeof bruto.nativeEstablished !== 'boolean') return null;
  if (typeof bruto.courseId !== 'string' || bruto.courseId.length > MAX_ID_CURSO) return null;
  if (!Number.isFinite(bruto.started) || bruto.started < 0) return null;
  if (typeof bruto.preview !== 'string' || bruto.preview.length > MAX_PREVISAO) return null;
  if (bruto.model !== undefined && (typeof bruto.model !== 'string' || bruto.model.length > MAX_MODELO)) return null;
  if (bruto.messages !== undefined) {
    if (!Array.isArray(bruto.messages) || bruto.messages.length > MAX_MENSAGENS_LEGADO) return null;
    if (!bruto.messages.every((m) => mensagemValidaLegada(m))) return null;
  }
  return bruto;
}












/* ---------- laterais (espelho de sidechat-store.cjs) ---------- */

/** @param {unknown} bruto @returns {{path: string, page: number}[] | null} */
function refsLateralLegado(bruto) {
  if (!Array.isArray(bruto) || bruto.length > 2) return null;
  const saida = [];
  for (const item of bruto) {
    if (!ehObjetoLegado(item) || typeof item.path !== 'string' || !item.path || item.path.length > 4096) return null;
    const pagina = item.page === undefined || item.page === null ? 1 : Math.trunc(Number(item.page));
    if (!Number.isFinite(pagina) || pagina < 1 || pagina > 100000) return null;
    saida.push({path: item.path, page: pagina});
  }
  return saida;
}

/** @param {unknown} bruto @returns {{mainSession: string, refs: {path: string, page: number}[], study: {title: string, xopp: string}, at: number, digest: string, key: string} | null} */
function contextoLateralLegado(bruto) {
  if (!ehObjetoLegado(bruto) || typeof bruto.mainSession !== 'string') return null;
  const refs = refsLateralLegado(bruto.refs);
  if (!refs || !ehObjetoLegado(bruto.study)) return null;
  if (typeof bruto.digest !== 'string' || bruto.digest.length > MAX_DIGEST_LATERAL) return null;
  if (typeof bruto.key !== 'string' || bruto.key.length > 4000) return null;
  return {
    mainSession: bruto.mainSession, refs,
    study: {title: textoLegado(bruto.study.title).slice(0, 240), xopp: textoLegado(bruto.study.xopp).slice(0, 4096)},
    at: Number.isFinite(bruto.at) ? Math.trunc(bruto.at) : 0,
    digest: bruto.digest, key: bruto.key,
  };
}

/** @param {unknown} bruto @returns {{id: string, status: string, at: number} | null} */
function entregaLateralLegada(bruto) {
  if (bruto === null || bruto === undefined) return null;
  if (!ehObjetoLegado(bruto) || typeof bruto.id !== 'string' || !bruto.id || bruto.id.length > 200) return null;
  if (!['idle', 'transmitting', 'accepted', 'settled', 'refused', 'uncertain'].includes(textoLegado(bruto.status))) return null;
  return {id: bruto.id, status: bruto.status, at: Number.isFinite(bruto.at) ? Math.trunc(bruto.at) : 0};
}

/**
 * Descritor lateral em disco → forma em memória (`claude` vira
 * `nativePath`), espelho de `validDescriptor`/`descriptorFromDisk`.
 * @param {unknown} texto @param {string} id `sc-<uuid>`
 * @returns {Record<string, any> | null}
 */
function analisarDescritorLateral(texto, id) {
  if (typeof texto !== 'string' || !RE_ID_LATERAL_LEGADO.test(id)) return null;
  /** @type {any} */
  let bruto;
  try { bruto = JSON.parse(texto); } catch { return null; }
  if (!ehObjetoLegado(bruto)) return null;
  const descritor = {...bruto, nativePath: bruto.claude ?? null};
  delete descritor.claude;
  if (descritor.schemaVersion !== 1 || descritor.id !== id) return null;
  if (!['claude', 'opencode'].includes(descritor.engine)) return null;
  if (typeof descritor.mainSession !== 'string' || !descritor.mainSession) return null;
  if (typeof descritor.courseId !== 'string') return null;
  if (!Number.isFinite(descritor.createdAt) || descritor.createdAt < 0) return null;
  if (!Number.isFinite(descritor.updatedAt) || descritor.updatedAt < 0) return null;
  if (typeof descritor.draft !== 'string' || descritor.draft.length > MAX_RASCUNHO_LATERAL) return null;
  if (!Array.isArray(descritor.messages)) return null;
  const contexto = contextoLateralLegado(descritor.context);
  if (!contexto) return null;
  if (typeof descritor.contextDeliveredKey !== 'string') return null;
  if (typeof descritor.nativePath !== 'string' || !descritor.nativePath || descritor.session != null) {
    return null;
  }
  const entrega = entregaLateralLegada(descritor.delivery);
  if (descritor.delivery !== null && descritor.delivery !== undefined && !entrega) return null;
  descritor.context = contexto;
  descritor.delivery = entrega;
  return descritor;
}

/* ---------- atividades (espelho de activity-store.cjs) ---------- */

/**
 * Arquivos `activities/` lidos → itens no formato da loja do porte
 * (`activities.json`) com spec inline e estados por `id@version@hash`.
 * Diretório sem `portableId` cai para o basename do `conversationId`
 * absoluto; doc com hash divergente é pulado (corrupção preservada no
 * lugar, nunca inventada aqui).
 * @param {Map<string, string>} arquivos rel → texto
 * @param {Map<string, string>} [tokenPorUuid] uuid do descritor → relativo da conversa
 * @returns {{items: Record<string, any>[], states: Record<string, any>}}
 */
function montarAtividadesLegadas(arquivos, tokenPorUuid = new Map()) {
  /** @type {Record<string, any>[]} */
  const items = [];
  /** @type {Record<string, any>} */
  const states = {};
  const rels = [...arquivos.keys()].filter((r) => /^activities\/[^/]+\/index\.json$/.test(r)).sort();
  for (const relIndice of rels) {
    const dir = relIndice.slice(0, relIndice.lastIndexOf('/'));
    /** @type {any} */
    let indice;
    try { indice = JSON.parse(arquivos.get(relIndice) || ''); } catch { continue; }
    if (!ehObjetoLegado(indice) || !Array.isArray(indice.items)) continue;
    let conversationId = '';
    if (typeof indice.portableId === 'string' && indice.portableId.startsWith('rel:')) {
      conversationId = `${PREFIXO_LEGADO}${indice.portableId.slice(4).replace(/\\/g, '/')}`;
    } else if (typeof indice.portableId === 'string' && indice.portableId.startsWith('id:')) {
      const uuid = indice.portableId.slice(3);
      const relConversa = tokenPorUuid.get(uuid);
      conversationId = relConversa ? `${PREFIXO_LEGADO}${relConversa}` : `${PREFIXO_LEGADO}id:${uuid}`;
    } else if (typeof indice.conversationId === 'string' && indice.conversationId) {
      const base = indice.conversationId.replace(/\\/g, '/').split('/').pop() || '';
      conversationId = RE_DESCRITOR_LEGADO.test(base)
        ? `${PREFIXO_LEGADO}conversations/${base}` : `${PREFIXO_LEGADO}${indice.conversationId}`;
    }
    if (!conversationId) continue;
    /** @type {any} */
    let estadosDoDir = {};
    try {
      const lido = JSON.parse(arquivos.get(`${dir}/state.json`) || '{}');
      if (ehObjetoLegado(lido) && ehObjetoLegado(lido.items)) estadosDoDir = lido.items;
    } catch { /* sem estado: itens seguem sem */ }
    for (const itemBruto of indice.items.slice(0, 200)) {
      if (!ehObjetoLegado(itemBruto) || typeof itemBruto.id !== 'string' || !/^act-[a-z0-9][a-z0-9-]{2,63}$/.test(itemBruto.id)) continue;
      const versao = Number(itemBruto.version);
      if (!Number.isInteger(versao) || versao < 1) continue;
      /** @type {any} */
      let doc;
      try { doc = JSON.parse(arquivos.get(`${dir}/docs/${itemBruto.id}-v${versao}.json`) || ''); } catch { continue; }
      if (!ehObjetoLegado(doc) || doc.hash !== itemBruto.hash || !ehObjetoLegado(doc.spec)) continue;
      items.push({
        id: itemBruto.id, version: versao,
        hash: typeof itemBruto.hash === 'string' ? itemBruto.hash : '',
        conversationId,
        generation: Number.isInteger(itemBruto.generation) && itemBruto.generation >= 1 ? itemBruto.generation : 1,
        toolCallId: typeof itemBruto.toolCallId === 'string' ? itemBruto.toolCallId : '',
        ...(typeof itemBruto.callRef === 'string' ? {callRef: itemBruto.callRef} : {}),
        ...(typeof itemBruto.pieceCallId === 'string' && itemBruto.pieceCallId ? {pieceCallId: itemBruto.pieceCallId} : {}),
        createdAt: Number.isFinite(itemBruto.createdAt) ? itemBruto.createdAt : 0,
        ...(typeof itemBruto.title === 'string' ? {title: itemBruto.title} : {}),
        ...(typeof itemBruto.objective === 'string' ? {objective: itemBruto.objective} : {}),
        ...(typeof itemBruto.kind === 'string' ? {kind: itemBruto.kind} : {}),
        ...(Number.isFinite(itemBruto.bytes) ? {bytes: itemBruto.bytes} : {}),
        ...(typeof itemBruto.katex === 'boolean' ? {katex: itemBruto.katex} : {}),
        ...(typeof itemBruto.view === 'string' ? {view: itemBruto.view} : {}),
        ...(Array.isArray(itemBruto.heights) ? {heights: itemBruto.heights} : {}),
        spec: doc.spec,
      });
      const chave = `${itemBruto.id}@${versao}@${itemBruto.hash}`;
      const entradaEstado = estadosDoDir[chave];
      if (ehObjetoLegado(entradaEstado) && ehObjetoLegado(entradaEstado.state)) {
        states[chave] = {
          state: entradaEstado.state,
          values: ehObjetoLegado(entradaEstado.state.values) ? entradaEstado.state.values : {},
          attempt: entradaEstado.state.attempt ?? null,
          updatedAt: Number.isFinite(entradaEstado.updatedAt) ? entradaEstado.updatedAt : 0,
        };
      } else if (ehObjetoLegado(entradaEstado) && (entradaEstado.values !== undefined || entradaEstado.attempt !== undefined)) {
        const state = {};
        if (entradaEstado.values !== undefined) state.values = entradaEstado.values;
        if (entradaEstado.attempt !== undefined) state.attempt = entradaEstado.attempt;
        states[chave] = {
          state,
          values: ehObjetoLegado(state.values) ? state.values : {},
          attempt: state.attempt ?? null,
          updatedAt: Number.isFinite(entradaEstado.updatedAt) ? entradaEstado.updatedAt : 0,
        };
      }
    }
  }
  return {items, states};
}

/**
 * Rótulo da sessão do seletor, espelho local de `formatSessionLabel`
 * (`lib.cjs`): data `dd/mm, hh:mm` + nota da prévia em 40; sem data,
 * "Sessão". O renderer separa data/assunto daqui (`sessionNameParts`).
 * @param {{started?: unknown, preview?: unknown}} sessao @returns {string}
 */
function rotuloDeSessaoLegada(sessao) {
  const carimbo = Number(sessao?.started) || 0;
  const data = carimbo > 0 ? new Date(carimbo) : null;
  const valida = !!data && !Number.isNaN(data.getTime());
  const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
  const quando = valida ? `${pad(data.getDate())}/${pad(data.getMonth() + 1)}, ${pad(data.getHours())}:${pad(data.getMinutes())}` : 'Sessão';
  const nota = textoLegado(sessao?.preview).replace(/\s+/g, ' ').trim().slice(0, 40);
  return nota ? `${quando} · ${nota}` : quando;
}

/** @param {string} rel @returns {string} token opaco da conversa legada */
function tokenDeRelativo(rel) {
  return `${PREFIXO_LEGADO}${rel}`;
}

/* ---------- retomada opencode (espelho de `admitSession`/`get_messages` fiéis) ---------- */

/**
 * A conversa legada pode continuar de verdade? Na fiel todo descritor
 * opencode válido retoma, estabelecido ou não: o adaptador nasce com
 * `resume: record.nativeEstablished` (`opencode-tutor-host.cjs`) e, sem
 * retomada, o `POST /api/session` adota o `ses_` do descritor ou deixa o
 * servidor cunhar um novo (`admitSession`, `opencode-adapter.cjs`). Pi e
 * Claude antigos são somente leitura nas duas pontas (`tutor-bridge-host`
 * lança `legacyReadOnly` fora do opencode), e `ses_` fora do formato nem
 * valida o descritor (`validNativeId` fiel) — aqui `invalid`. O `null` do
 * descritor chega como `''` pela projeção do leitor (`leitor-host.mjs`).
 * @param {{engine?: unknown, nativeEstablished?: unknown, nativeSessionId?: unknown, invalid?: unknown} | null | undefined} dados
 * @returns {boolean}
 */
function ehRetomavelLegada(dados) {
  return !!dados && dados.invalid !== true && dados.engine === 'opencode'
    && (dados.nativeSessionId === null || dados.nativeSessionId === ''
      || (typeof dados.nativeSessionId === 'string' && RE_SESSAO_WIRE.test(dados.nativeSessionId)));
}

/** @param {unknown} mensagem @returns {string} id do servidor da fala, ou '' */
function idDeFalaRetomada(mensagem) {
  if (!ehObjetoLegado(mensagem)) return '';
  if (typeof mensagem.id === 'string' && mensagem.id) return mensagem.id;
  return typeof mensagem.uuid === 'string' ? mensagem.uuid : '';
}

/** @param {unknown} mensagem @returns {string} texto das partes de texto */
function textoDeFalaRetomada(mensagem) {
  if (!ehObjetoLegado(mensagem) || !Array.isArray(mensagem.content)) return '';
  return mensagem.content
    .filter((parte) => ehObjetoLegado(parte) && parte.type === 'text')
    .map((parte) => (typeof parte.text === 'string' ? parte.text : '')).join('\n');
}

/**
 * Duas falas são a mesma? Com id dos dois lados manda o id (`service.cjs`
 * compara por uuid/id); o retrato legado não tem id do servidor, então o
 * prefixo se confere por papel+texto.
 * @param {unknown} a @param {unknown} b @returns {boolean}
 */
function mesmaFalaRetomada(a, b) {
  if (!ehObjetoLegado(a) || !ehObjetoLegado(b) || a.role !== b.role) return false;
  const idA = idDeFalaRetomada(a);
  const idB = idDeFalaRetomada(b);
  if (idA && idB) return idA === idB;
  return textoDeFalaRetomada(a) === textoDeFalaRetomada(b);
}

/**
 * Histórico do retrato legado × histórico do servidor, pela regra fiel
 * (`get_messages` do `service.cjs` + `history()` do adaptador): servidor
 * completo (contém o retrato no prefixo) manda; servidor recriado vazio só
 * tem os turnos novos e eles entram DEPOIS do retrato, sem apagar o antigo;
 * turno já mesclado e persistido no retrato nunca duplica (filtro por id).
 * @param {unknown} retrato falas do descritor (forma do renderer)
 * @param {unknown} servidor falas convertidas de `GET /message`
 * @returns {Array<Record<string, any>>}
 */
function mesclarHistoricoRetomada(retrato, servidor) {
  const snap = Array.isArray(retrato) ? retrato : [];
  const serve = Array.isArray(servidor) ? servidor : [];
  if (!serve.length) return snap;
  if (!snap.length) return serve;
  if (serve.length >= snap.length && snap.every((m, i) => mesmaFalaRetomada(m, serve[i]))) return serve;
  const idsSnap = new Set(snap.map(idDeFalaRetomada).filter(Boolean));
  const novas = serve.filter((m) => {
    const id = idDeFalaRetomada(m);
    return !id || !idsSnap.has(id);
  });
  return novas.length ? [...snap, ...novas] : snap;
}

/**
 * O lateral legado pode continuar de verdade? Na fiel o canal lateral
 * opencode nasce do registro nativo (`connectSide` com
 * `resume: record.nativeEstablished`): todo lateral `opencode` com registro
 * nativo válido retoma, estabelecido ou não — o mesmo critério da conversa
 * principal. Pi/Claude não têm motor no `createEngine` fiel e seguem
 * somente leitura; sem registro nativo válido, `recordMissing` lá.
 * @param {{engine?: unknown} | null | undefined} descritorLateral o descritor lateral validado
 * @param {{engine?: unknown, nativeEstablished?: unknown, nativeSessionId?: unknown, invalid?: unknown} | null | undefined} registroNativo o `conversations/<motor>-<uuid>.json` do `nativePath`
 * @returns {boolean}
 */
function ehRetomavelLateralLegado(descritorLateral, registroNativo) {
  return !!descritorLateral && descritorLateral.engine === 'opencode' && ehRetomavelLegada(registroNativo);
}

/** @param {string} token @returns {string} relativo, ou '' fora do prefixo */
function relativoDeToken(token) {
  return typeof token === 'string' && token.startsWith(PREFIXO_LEGADO) ? token.slice(PREFIXO_LEGADO.length) : '';
}

/* ---------- fábrica sobre o transporte (comandos casca_legado_*) ---------- */

export {PREFIXO_LEGADO, PREVISAO_INDISPONIVEL, RE_DESCRITOR_LEGADO, RE_ID_LATERAL_LEGADO, ehArquivoPiLegado, analisarDescritorLateral, baseDeRelativo, ehObjetoLegado, ehRetomavelLegada, ehRetomavelLateralLegado, analisarDescritorNativo, mesclarHistoricoRetomada, montarAtividadesLegadas, normalizarMensagensLegadas, relativoDeToken, rotuloDeSessaoLegada, textoLegado, tokenDeRelativo};
