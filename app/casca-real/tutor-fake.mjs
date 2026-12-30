// @ts-check
/* Tutor da casca (Etapas B.3/B.8): tradução pura dos quadros SSE do
   `opencode serve` para o vocabulário Pi que o renderer real consome —
   `opencode-events.cjs` (leitor) + `agent-service-events` (tradução) +
   `opencode-delivery.cjs` (abertura) + `opencode-compaction.cjs` (a espera
   da compactação manual), contra o fake local do mesmo protocolo. Sem I/O
   e sem Tauri: o transporte e a reconexão são do Rust
   (`src-tauri/src/tutor.rs`); a fiação `desk.*` mora no `apoio-shim.mjs`;
   este módulo é testável em Node contra o fake servindo de verdade
   (DECISÃO B.8 nº 1).

   Na B.8 entram as ferramentas com o diário, a permissão recusada na hora
   (nunca diálogo — o comportamento da 1.5.3, DECISÃO B.8 nº 2) e a
   compactação por SSE com o resumo resolvendo a espera do `desk.compact`.
   Fora: as imagens marcadas que o serviço injeta no `tool_end` (as
   ferramentas do fake respondem texto; DECISÃO B.8 nº 3) e os quadros
   `message.part.*` de versões antigas — tipo fora daqui é ignorado e
   contado para o shim logar nomeado. */

import {
  MSG_COMPACTACAO_FALHOU, MSG_COMPACTACAO_OCUPADA, MSG_COMPACTACAO_PERDIDA, MSG_COMPACTADA, MSG_MODELO_INDISPONIVEL,
  MSG_PERMISSAO_RECUSADA, MSG_REDE,
  cargaDeErroDoTurno, detalheDoErro, ehErroDeRede, ehRecusaDeConta, ehRecusaDeModelo, mensagemRecusaConta,
  redigirDetalheDoErro,
} from './tutor-falhas.mjs';
import {visibleHistory} from './src/agents/tutor-prompt-text.mjs';

/** Descritor local da conversa B.3 (o papel do arquivo da conversa). */
export const DESCRITOR_TUTOR = 'summa-nativo-b3';
/** Id da sessão no servidor falso (fixo: o fake é idempotente pelo id). */
export const SESSAO_TUTOR = 'ses_sumnativo-b3';

/* `COMPACT_TIMEOUT_MS` fiel (`opencode-compaction.cjs:20`): o timer do waiter
   começa no `begin()`, antes do POST (`:50-61,132-135`). */
const TEMPO_LIMITE_COMPACTACAO = 240000;
/* `RESUME_WATCH_MS` (opencode-steer-now.cjs). */
const RETOMADA_MS = 4000;

/* Id do fio da mensagem (`wireMessageId` da fiel, `opencode-ids.mts`):
   o `opencode serve` real recusa prompt cujo id não começa com `msg`
   (HTTP 400 "Expected a string starting with msg_"), e o servidor
   ordena as mensagens pelo id — daí a cunhagem crescente
   (`ms * 0x1000 + contador` em 12 hex + 14 base62), como a do servidor.
   O UUID do renderer identifica a entrega na Mesa; no fio vai este. */
const RE_ID_FIO_MENSAGEM = /^msg[A-Za-z0-9_-]{1,80}$/;
const BASE62_ID_FIO = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
let carimboUltimoIdFio = 0;
let contadorIdFio = 0;
/**
 * Cunha um id de mensagem do fio (`msg_…` crescente).
 * @param {number} [agora] relógio em ms (teste)
 * @returns {string}
 */
export function cunharIdFioMensagem(agora = Date.now()) {
  if (agora !== carimboUltimoIdFio) { carimboUltimoIdFio = agora; contadorIdFio = 0; }
  contadorIdFio = Math.min(contadorIdFio + 1, 0xfff);
  const carimbo = `${agora.toString(16)}${contadorIdFio.toString(16).padStart(3, '0')}`
    .padStart(12, '0').slice(-12);
  const aleatorios = new Uint8Array(14);
  globalThis.crypto?.getRandomValues?.(aleatorios);
  let cauda = '';
  for (let i = 0; i < 14; i++) cauda += BASE62_ID_FIO[aleatorios[i] % 62];
  return `msg_${carimbo}${cauda}`;
}
/**
 * O id que vai no corpo do prompt: o recebido quando já é `msg_…`
 * válido; senão um cunhado na hora (espelho do `wireMessageId` fiel).
 * @param {unknown} id id interno da entrega (attemptId do renderer etc.)
 * @returns {string}
 */
export function idDoFioDeMensagem(id) {
  return typeof id === 'string' && RE_ID_FIO_MENSAGEM.test(id) ? id : cunharIdFioMensagem();
}

/**
 * Capacidades do OpenCode (`agentcaps.core`: `opencodeControlCaps(catalogReady,
 * esforço)`; sem catálogo/controles vira `opencodeCaps()`, com `modelSelection`
 * e `effort` falsos). `retryLastTurn` entra com a máquina de revert do host
 * (`opencode-revert.cjs`).
 * @param {boolean} esforco se o modelo escolhido tem variantes de esforço
 * @param {boolean} [modelSelection] se o controlsSnapshot tem modelos (`models.length > 0`)
 * @returns {Record<string, boolean>} capacidades para `connect`/`getConfig`
 */
export function capacidadesTutor(esforco, modelSelection = true) {
  const comControles = modelSelection === true;
  return {
    images: true, permissions: true, steer: true, compact: true,
    autoCompaction: false, modelSelection: comControles, effort: comControles && esforco === true,
    reviewDraft: true, commands: true, geogebra: true, quiz: true,
    contextUsage: true, retryLastTurn: true,
  };
}

/** @type {(v: unknown) => v is Record<string, unknown>} */
const ehObjeto = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** @param {unknown} v @returns {boolean} preço provado zero (entrada e saída) */
function custoZeroProvado(v) {
  return ehObjeto(v) && v.input === 0 && v.output === 0;
}

/**
 * O `catalogModels` do host real sobre o payload de `GET /api/model`:
 * `{id, providerID, name, variants, cost, limit, capabilities}` do fio para
 * `{provider, id, name, variants, cost?, contextWindow?, input?, reasoning?}`
 * que o seletor consome — mesmos tetos (200 modelos, variante ≤ 24).
 * @param {unknown} payload resposta do servidor (envelope `{data}` ou lista)
 * @returns {Array<Record<string, unknown>>} catálogo limpo, sem duplicar chave
 */
export function catalogoDoServe(payload) {
  const lista = Array.isArray(payload)
    ? payload
    : ehObjeto(payload) && Array.isArray(payload.data) ? payload.data : [];
  const vistos = new Set();
  const saida = [];
  for (const bruto of lista.slice(0, 200)) {
    if (!ehObjeto(bruto)) continue;
    const provider = typeof bruto.providerID === 'string' ? bruto.providerID.trim() : '';
    const id = typeof bruto.id === 'string' && bruto.id.trim()
      ? bruto.id.trim()
      : typeof bruto.modelID === 'string' ? bruto.modelID.trim() : '';
    if (!provider || provider.length > 100 || !id || id.length > 200) continue;
    const chave = `${provider}/${id}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    const name = typeof bruto.name === 'string' && bruto.name.trim()
      ? bruto.name.trim().slice(0, 200) : id;
    const variantes = [];
    for (const item of Array.isArray(bruto.variants) ? bruto.variants : []) {
      const vid = ehObjeto(item) && typeof item.id === 'string' ? item.id.trim()
        : typeof item === 'string' ? item.trim() : '';
      if (!vid || vid.length > 24 || variantes.includes(vid)) continue;
      variantes.push(vid);
      if (variantes.length >= 32) break;
    }
    /** @type {Record<string, unknown>} */
    const modelo = {provider, id, name, variants: variantes};
    const faixa = Array.isArray(bruto.cost) ? bruto.cost[0] : bruto.cost;
    if (ehObjeto(faixa) && typeof faixa.input === 'number' && typeof faixa.output === 'number') {
      modelo.cost = {input: faixa.input, output: faixa.output};
    }
    const limite = ehObjeto(bruto.limit) ? bruto.limit.context : null;
    if (typeof limite === 'number' && Number.isFinite(limite) && limite > 0) {
      modelo.contextWindow = limite;
    }
    const caps = ehObjeto(bruto.capabilities) ? bruto.capabilities.input : null;
    if (Array.isArray(caps)) {
      const kinds = caps.filter((k) => typeof k === 'string' && k).slice(0, 8);
      if (kinds.length) modelo.input = kinds;
    }
    if (variantes.length) modelo.reasoning = true;
    saida.push(modelo);
  }
  return saida;
}

/** A tabela de políticas do Zen (`desk/free-models.json` da 1.5.3, cópia
 *  fiel embutida: o bundler da casca concatena módulos, sem JSON import). */
const TABELA_GRATIS = {
  models: {
    'deepseek-v4.1-flash-free': {policy: 'zero', recommended: true},
    'glm-5.3-flash-free': {policy: 'zero', recommended: true},
    'beam-free': {policy: 'retained'},
    'crouton-alpha-free': {policy: 'retained'},
    'big-pickle': {policy: 'improve'},
    'mimo-v2.6-flash-free': {policy: 'improve'},
    'pulse-alpha-free': {policy: 'improve'},
    'flint-40b-free': {policy: 'improve'},
    'nemotron-3-ultra-free': {policy: 'trial'},
    'nemotron-3.5-lightning-free': {policy: 'trial'},
    'nemotron-3.5-super-vl-free': {policy: 'trial'},
  },
  excluded: {
    'jev-1.13-free': 'formato próprio de API (`systemone`) e sem política publicada: fora da lista até haver motivo para oferecê-lo',
  },
};
/** A marca de catálogo do Bend (`M.msg`): o renderer resolve a chave depois. */
const MARCA_CATALOGO = '\uE000';

/** @param {string} politica a chave crua da tabela (`zero`, `improve`…) */
function politicaDe(id) {
  return TABELA_GRATIS.models[id]?.policy || '';
}

/**
 * A cauda completa do `optionTail` do Bend: com modelo grátis, a frase da
 * política; o "pode ter saído" só com a lista ao vivo conferida — sem rede
 * (o ambiente do fake), a lista é desconhecida e o aviso não existe, como
 * na 1.5.3 lado a lado.
 * @param {boolean} gratis @param {string} politica @param {boolean} podeTerSaido
 * @returns {string[]} frases para o seletor
 */
function caudaGratis(gratis, politica, podeTerSaido) {
  if (!gratis) return [];
  const chave = politica === 'zero' || politica === 'retained' || politica === 'improve'
    || politica === 'trial' || politica === 'train' ? politica : 'unknown';
  const cauda = [`${MARCA_CATALOGO}freeModels.policy.${chave}`];
  if (podeTerSaido) cauda.push(`${MARCA_CATALOGO}freeModels.maybeLeft`);
  return cauda;
}

/**
 * A marca de grátis completa do `annotate` do host real (`opencode-host.cjs`
 * + `freemodels.bend`): o Zen vale por custo zero provado, sufixo `-free` ou
 * `big-pickle`; o excluído sai da lista; a política vem da tabela e a cauda
 * tem a frase dela. O OpenRouter vale pelo custo zero provado ou `:free`
 * (nunca o roteador automático), com política desconhecida.
 * @param {Array<Record<string, unknown>>} modelos catálogo limpo
 * @param {{idsAoVivo?: Set<string> | null, keepFree?: boolean}} [opcoes] lista ao vivo do Zen, quando conferida; `keepFree` mantém o grátis do Zen (o `openCodeSettings` fiel)
 * @returns {Array<Record<string, unknown>>} catálogo com `free` onde cabe
 */
export function anotarModelos(modelos, {idsAoVivo = null, keepFree = false} = {}) {
  const saida = [];
  for (const modelo of modelos) {
    const id = String(modelo.id || '');
    if (modelo.provider === 'openrouter') {
      const gratis = id !== 'openrouter/auto'
        && (id.endsWith(':free') || custoZeroProvado(modelo.cost));
      saida.push(gratis ? {...modelo, free: {is: true, policy: '', tail: caudaGratis(true, '', false)}} : modelo);
      continue;
    }
    if (modelo.provider !== 'opencode') { saida.push(modelo); continue; }
    if (Object.prototype.hasOwnProperty.call(TABELA_GRATIS.excluded, id)) continue;
    const gratis = custoZeroProvado(modelo.cost) || id.endsWith('-free') || id === 'big-pickle';
    /* `annotate` fiel (opencode-host.cjs:146): sem `keepFree`, o grátis do
       Zen sai da lista do connect; o seletor os vê com `keepFree:true`. */
    if (gratis && !keepFree) continue;
    const politica = politicaDe(id);
    const podeTerSaido = gratis && idsAoVivo !== null && !idsAoVivo.has(id);
    saida.push({...modelo, free: {is: gratis, policy: politica, tail: caudaGratis(gratis, politica, podeTerSaido)}});
  }
  return saida;
}

/**
 * O prefixo de data/hora do rótulo de sessão do host fiel
 * (`formatSessionLabel` de `desk/lib.cjs`): `"DD/MM, HH:MM"`.
 * @param {Date} [data]
 * @returns {string}
 */
export function rotuloDataHoraTutor(data = new Date()) {
  const pad2 = (/** @type {number} */ n) => String(n).padStart(2, '0');
  return `${pad2(data.getDate())}/${pad2(data.getMonth() + 1)}, ${pad2(data.getHours())}:${pad2(data.getMinutes())}`;
}

/**
 * O título que a fiel põe no corpo do `POST /api/session`:
 * `sessionTitle()` em `opencode-tutor-host.cjs:113` traduz
 * `opencode.session.title` (`pt-BR.json:1967` e `en.json:1967` = "Summa"),
 * o mesmo fallback de `opencode-adapter.cjs:204`; não é o rótulo
 * `label` data/hora do cabeçalho.
 * @returns {string}
 */
export function tituloSessaoServidorTutor() {
  return 'Summa';
}

/**
 * Mensagem codificada no fio do i18n fiel (`message(key,args)` de
 * `src/i18n.mjs`): o renderer traduz pelo catálogo da UI e o teste compara a
 * chave e os argumentos sem depender do idioma.
 * @param {string} chave @param {Record<string, string | number>} [args]
 * @returns {string}
 */
export function mensagemTutor(chave, args = {}) {
  const escapar = (/** @type {string} */ texto) => texto
    .replaceAll('\uE002', '\uE002\uE002')
    .replaceAll('\uE000', '\uE002\uE000')
    .replaceAll('\uE001', '\uE002\uE001');
  const pares = Object.entries(args).flatMap(([nome, valor]) => [nome, escapar(String(valor))]);
  return [`\uE000${chave}`, ...pares].join('\uE001');
}

/**
 * O `parseModelKey`/`findModel`/`compileSelection` de `opencode-catalog.cjs`
 * (1.5.3): a escolha é conferida contra o catálogo que a Mesa tem em mãos;
 * modelo fora do catálogo é recusa antes de qualquer escrita no servidor.
 * @param {unknown} selecao @param {Array<Record<string, any>>} catalogo
 * @returns {{ok: boolean, reason: string|null, model: string|null, effort: string|null, ref: {id: string, providerID: string, variant?: string}|null, levels: string[]}}
 */
export function compilarSelecao(selecao, catalogo) {
  const bruto = selecao && typeof selecao === 'object' && !Array.isArray(selecao) ? /** @type {Record<string, unknown>} */ (selecao) : {};
  const model = typeof bruto.model === 'string' ? bruto.model.trim().slice(0, 400) : '';
  const effort = typeof bruto.effort === 'string' ? bruto.effort.trim().slice(0, 24) : '';
  if (!model && !effort) return {ok: true, reason: null, model: null, effort: null, ref: null, levels: []};
  if (!model) return {ok: false, reason: 'effort_requires_model', model: null, effort: null, ref: null, levels: []};
  const corte = model.indexOf('/');
  const provider = corte > 0 ? model.slice(0, corte) : '';
  const id = corte > 0 ? model.slice(corte + 1) : '';
  if (!provider || !id || provider.length > 100 || id.length > 200) {
    return {ok: false, reason: 'model_invalid', model: null, effort: null, ref: null, levels: []};
  }
  const achado = (Array.isArray(catalogo) ? catalogo : []).find((m) => m?.provider === provider && m?.id === id);
  if (!achado) return {ok: false, reason: 'model_unknown', model, effort: null, ref: null, levels: []};
  const levels = Array.isArray(achado.variants) ? [...achado.variants] : [];
  if (effort && !levels.includes(effort)) return {ok: false, reason: 'effort_unknown', model, effort: null, ref: null, levels};
  return {
    ok: true, reason: null, model, effort: effort || null,
    ref: {id, providerID: provider, ...(effort && levels.includes(effort) ? {variant: effort} : {})},
    levels,
  };
}

/**
 * O `selectionFromChange` de `opencode-controls.cjs` (1.5.3): `{model:
 * {provider, id}}` vira a chave `provider/id` e zera o esforço; `level`
 * define o esforço (`default` = sem esforço).
 * @param {{model?: string|null, effort?: string|null}} atual
 * @param {Record<string, unknown>} mudanca
 * @returns {{ok: true, selection: {model: string|null, effort: string|null}} | {ok: false, reason: string}}
 */
export function selecaoDeMudanca(atual, mudanca) {
  const proxima = {model: atual?.model || null, effort: atual?.effort || null};
  if (Object.hasOwn(mudanca, 'model')) {
    const pedido = mudanca.model && typeof mudanca.model === 'object' ? /** @type {Record<string, unknown>} */ (mudanca.model) : {};
    if (typeof pedido.provider !== 'string' || !pedido.provider || typeof pedido.id !== 'string' || !pedido.id) {
      return {ok: false, reason: 'model_not_in_tutor'};
    }
    proxima.model = `${pedido.provider}/${pedido.id}`;
    proxima.effort = null;
  }
  if (Object.hasOwn(mudanca, 'level')) {
    if (typeof mudanca.level !== 'string' || !mudanca.level) return {ok: false, reason: 'effort'};
    proxima.effort = mudanca.level === 'default' ? null : mudanca.level;
  }
  return {ok: true, selection: proxima};
}

/**
 * O modelo do fio (`{providerID, id}` ou `"provider/id"`) nos campos que o
 * `message_end` carrega — o `modelFields` do histórico do host real.
 * @param {unknown} bruto modelo como o servidor o manda
 * @returns {{model: string, modelName: string} | null}
 */
function camposModelo(bruto) {
  let completo = '';
  if (typeof bruto === 'string') completo = bruto.trim();
  else if (ehObjeto(bruto)) {
    const provedor = String(bruto.providerID || bruto.provider || '').trim();
    const id = String(bruto.id || bruto.modelID || '').trim();
    completo = provedor && id ? `${provedor}/${id}` : id;
  }
  if (!completo) return null;
  completo = completo.slice(0, 400);
  const corte = completo.indexOf('/');
  const modelName = corte > 0 && corte < completo.length - 1 ? completo.slice(corte + 1) : completo;
  return {model: completo, modelName};
}

/**
 * O medidor de contexto (`opencode-usage.cjs`): tokens da última mensagem
 * do assistente com `tokens` na página nova-primeiro (input + output +
 * reasoning + cache), contra o `limit.context` do modelo dela no catálogo.
 * Compactação concluída antes dela desqualifica o trecho. Sem número real,
 * `null` — o medidor some em vez de inventar.
 * @param {unknown} mensagensPayload `GET /api/session/:id/message?order=desc`
 * @param {unknown} catalogoPayload `GET /api/model` cru do fio
 * @returns {{tokens: number, contextWindow: number, percent: number} | null}
 */
export function usoDeContexto(mensagensPayload, catalogoPayload) {
  const lista = Array.isArray(mensagensPayload)
    ? mensagensPayload
    : ehObjeto(mensagensPayload) && Array.isArray(mensagensPayload.data)
      ? mensagensPayload.data : [];
  /** @type {Record<string, unknown> | null} */
  let alvo = null;
  for (const msg of lista) {
    if (!ehObjeto(msg)) continue;
    if (msg.type === 'compaction' && msg.status === 'completed') return null;
    if (msg.type === 'assistant' && msg.tokens !== undefined) { alvo = msg; break; }
  }
  if (!alvo || !ehObjeto(alvo.model) || !ehObjeto(alvo.tokens) || !ehObjeto(alvo.tokens.cache)) return null;
  const partes = [alvo.tokens.input, alvo.tokens.output, alvo.tokens.reasoning, alvo.tokens.cache.read, alvo.tokens.cache.write];
  if (!partes.every((p) => typeof p === 'number' && Number.isFinite(p))) return null;
  const tokens = partes.reduce((soma, p) => soma + /** @type {number} */ (p), 0);
  if (tokens <= 0) return null;
  const catalogo = Array.isArray(catalogoPayload)
    ? catalogoPayload
    : ehObjeto(catalogoPayload) && Array.isArray(catalogoPayload.data) ? catalogoPayload.data : [];
  const modelo = catalogo.find((m) => ehObjeto(m)
    && m.providerID === alvo.model.providerID && m.id === alvo.model.id);
  const teto = ehObjeto(modelo) && ehObjeto(modelo.limit) ? modelo.limit.context : null;
  if (typeof teto !== 'number' || !Number.isFinite(teto) || teto <= 0) return null;
  return {tokens, contextWindow: teto, percent: Math.round(tokens / teto * 100)};
}

/** O texto visível de um resultado de ferramenta (`contentText` do leitor). */
function textoDeConteudo(conteudo) {
  if (typeof conteudo === 'string') return conteudo;
  if (Array.isArray(conteudo)) {
    return conteudo.map((parte) => (ehObjeto(parte) && typeof parte.text === 'string' ? parte.text : '')).filter(Boolean).join('\n');
  }
  if (!ehObjeto(conteudo)) return '';
  if (typeof conteudo.text === 'string' && conteudo.text) return conteudo.text;
  if (typeof conteudo.message === 'string' && conteudo.message) return conteudo.message;
  const aninhado = typeof conteudo.content === 'string' || Array.isArray(conteudo.content) ? textoDeConteudo(conteudo.content) : '';
  return aninhado || (typeof conteudo.error === 'string' ? conteudo.error : '');
}

/** A `conferir_conta` é do tutor, não do aluno: não entra no diário da resposta,
 * nem ao vivo nem ao reabrir. @param {unknown} nome @returns {boolean} */
const checagemInvisivel = (nome) => /^(?:mcp__mesa__|mesa_)?conferir_conta$/.test(String(nome || ''));

/** O resultado em texto de `session.tool.success/failed` (o `toolResult`). */
function resultadoDeFerramenta(dados) {
  return textoDeConteudo(dados.content) || textoDeConteudo(dados.output) || textoDeConteudo(dados.error) || textoDeConteudo(dados);
}

/**
 * Blocos de imagem do conteúdo de um resultado de ferramenta (B.11, B8#3;
 * `imageBlocksOf` de marked-pages.mjs:74 da 1.5.3): `{type:'image', data}`
 * do MCP ou a forma do SDK (`source:{type:'base64',media_type,data}`), com
 * `page`/`file` quando o motor os preserva. O `source` NÃO atravessa: quem
 * sintetiza a marca é `imagemMarcadaParaInjetar` (espelho de
 * `markedImagesOf`), como no serviço fiel.
 * @param {unknown} conteudo @returns {Array<Record<string, unknown>>}
 */
export function blocosDeImagemDoConteudo(conteudo) {
  if (!Array.isArray(conteudo)) return [];
  /** @type {Array<Record<string, unknown>>} */
  const imagens = [];
  for (const pedaco of conteudo) {
    if (!ehObjeto(pedaco) || pedaco.type !== 'image') continue;
    const aninhado = ehObjeto(pedaco.source) ? pedaco.source : null;
    const dados = aninhado ? aninhado.data : pedaco.data;
    if (typeof dados !== 'string' || !dados) continue;
    const mime = String((aninhado ? aninhado.media_type || aninhado.mimeType : pedaco.mimeType || pedaco.mime) || 'image/png');
    imagens.push({
      data: dados, mimeType: mime,
      ...(Number.isInteger(pedaco.page) && pedaco.page > 0 ? {page: pedaco.page} : {}),
      ...(typeof pedaco.file === 'string' && pedaco.file ? {file: pedaco.file} : {}),
    });
  }
  return imagens;
}

/** Nome base do caminho (marked-pages.mjs:13 `baseName`).
 * @param {unknown} caminho @returns {string} */
function nomeBase(caminho) {
  return String(caminho || '').split(/[\\/]/).pop() || '';
}

/**
 * O marcador guardado em `source` (marked-pages.mjs:24 `markSource`); com a
 * chamada, o sufixo `#call=` costura a bolha ao histórico (#113).
 * @param {number} pagina @param {string} arquivo @param {string} [chamada]
 * @returns {string}
 */
export function fonteDaMarca(pagina, arquivo, chamada = '') {
  const base = `mesa-pdf-mark:${Number(pagina) || 1}:${nomeBase(arquivo)}`;
  return chamada ? `${base}#call=${encodeURIComponent(chamada)}` : base;
}

/**
 * As imagens marcadas que o aluno vê (B8#3; espelho de `markedImagesOf`,
 * marked-pages.mjs:104, e do `tool_end` do serviço, service.cjs:97): só a
 * leitura de PDF (nome terminado em `ler_pdf`) com `marcas` não vazio; a
 * página sai do bloco ou do `pagina` da chamada mais o índice, o arquivo
 * do bloco ou do `caminho`; o `source` da marca é sintetizado aqui, nunca
 * lido do resultado. Imagem sem marca ou de outra ferramenta: nenhuma.
 * @param {string} nome @param {Record<string, unknown>} argumentos
 * @param {Array<Record<string, unknown>>} imagens
 * @returns {Array<{data: string, mimeType: string, page: number, file: string, source: string}>}
 */
export function imagemMarcadaParaInjetar(nome, argumentos, imagens) {
  if (!/(?:^|_)ler_pdf$/.test(String(nome || ''))) return [];
  const args = ehObjeto(argumentos) ? argumentos : {};
  if (!Array.isArray(args.marcas) || !args.marcas.length) return [];
  const primeira = Number.isInteger(Number(args.pagina)) && Number(args.pagina) > 0 ? Number(args.pagina) : 1;
  const arquivo = nomeBase(args.caminho);
  return imagens
    .filter((imagem) => typeof imagem?.data === 'string' && imagem.data)
    .map((imagem, indice) => {
      const pagina = Number.isInteger(imagem.page) && imagem.page > 0 ? imagem.page : primeira + indice;
      const nome = typeof imagem.file === 'string' && imagem.file ? imagem.file : arquivo;
      return {
        data: /** @type {string} */ (imagem.data),
        mimeType: typeof imagem.mimeType === 'string' && imagem.mimeType ? imagem.mimeType : 'image/png',
        page: pagina, file: nome, source: fonteDaMarca(pagina, nome),
      };
    });
}

/**
 * Cria o tradutor de UM turno: recebe os quadros SSE crus do servidor e
 * emite os eventos Pi da janela, na ordem do host real — `agent_start` na
 * abertura (aceite do prompt), ferramentas como `tool_execution_*` no
 * diário, deltas de texto como `message_update`, `message_end` no fecho do
 * passo e `agent_settled` no desfecho. Quadro que chegar antes do aceite
 * fica na fila e sai depois do `agent_start`, como a entrega sincroniza no
 * host real. A permissão é recusada na hora sem diálogo (DECISÃO B.8 nº 2):
 * o aviso vai à janela e o POST de recusa sai pelo `aoRecusarPermissao`.
 * @param {{emitir: (evento: Record<string, unknown>) => void, conversationId: string,
 *   agora?: () => number, aoIgnorar?: (tipo: string) => void,
 *   aoRecusarPermissao?: (id: string, dados: Record<string, unknown>) => void,
 *   aoRecusarModelo?: (info: {turnKey: string, model: string}) => void,
 *   aoAbrirTurno?: (runId: string, modelo: string) => void,
 *   aoRegistrarLog?: (linha: string) => void}} deps a saída de eventos
 * @returns {{aguardarAceite: () => void, abrirTurno: (runId: string, modelo?: string) => void,
 *   recusar: () => void, continuarTurno: () => boolean, esperarRetomada: () => void, semRetomada: () => void,
 *   esperarEcoDoParar: () => void, parar: () => void, deixarConversa: () => void, avisarParado: () => void, receberSse: (tipo: string, dados: Record<string, unknown>) => void,
 *   fecharSse: () => void, ocupado: () => boolean, compactando: () => boolean,
 *   compactacaoEmEspera: () => boolean,
 *   aguardarCompactacao: () => Promise<string>, abandonarCompactacao: () => string,
 *   permissoesPendentes: () => string[]}}
 */
export function criarTradutorTutor({emitir, conversationId, agora = () => Date.now(), aoIgnorar = () => {}, aoRecusarPermissao = () => {}, aoRecusarModelo = () => {}, aoAbrirTurno = () => {}, aoRegistrarLog = () => {}}) {
  /** @type {Map<string, {text: string, thinking: string, startedAt: number, tools: Array<Record<string, unknown>>}>} */
  const partes = new Map();
  /** @type {Set<string>} */
  const iniciadas = new Set();
  /** @type {Map<string, {model: string, modelName: string}>} */
  const modelos = new Map();
  /** @type {Map<string, string>} nome lembrado por id de peça de ferramenta */
  const nomesFerramentas = new Map();
  /** @type {Map<string, Record<string, unknown>>} argumentos lembrados por id */
  const entradasFerramentas = new Map();
  /** @type {Map<string, Record<string, unknown>>} a peça `toolCall` viva por id */
  const pecasFerramentas = new Map();
  /** @type {Map<string, Record<string, unknown>>} permissões ainda sem recusa */
  const permissoes = new Map();
  /* B.10 (adendo B8c): o turno cuja permissão o host auto-recusou morre com
     o texto do catálogo (`opencode.permission.refused`), não com o erro
     genérico de sessão — o texto visível fiel. */
  let permissaoRecusadaNoTurno = false;
  let falhaDoPasso = null;
  let modeloDoTurno = '';
  /** @type {Array<[string, Record<string, unknown>]>} */
  const fila = [];
  /** @type {{reason: string, texto: string, resolver: (texto: string) => void, rejeitar: (erro: Error) => void, temporizador: ReturnType<typeof setTimeout> | null} | null} */
  let esperaCompactacao = null;
  let bloqueado = false;
  let aberto = false;
  let runId = '';
  let mensagemCorrente = '';
  /* Cada interrupt nosso com 200 traz de volta UM `interrupted`, que não é fim
     de turno novo (`opencode-turn-guard.cjs`): o do Parar já fechou o turno, e
     o do "Enviar agora" segue o mesmo turno com a resposta à mensagem nova. */
  let ecosDoParar = 0;
  let ecosDaRetomada = 0;
  /** Fecha o turno se nada retomar depois do eco. @type {ReturnType<typeof setTimeout> | null} */
  let vigia = null;
  const soltarVigia = () => { if (vigia) clearTimeout(vigia); vigia = null; };
  /** @param {string} id @returns {{text: string, thinking: string, startedAt: number, tools: Array<Record<string, unknown>>}} */
  function entradaDe(id) {
    let entrada = partes.get(id);
    if (!entrada) {
      entrada = {text: '', thinking: '', startedAt: agora(), tools: []};
      partes.set(id, entrada);
    }
    return entrada;
  }

  /** @param {Record<string, unknown>} payload o evento Pi já montado */
  function emitirPi(payload) {
    soltarVigia();
    const atual = typeof conversationId === 'function' ? conversationId() : conversationId;
    emitir({conversationId: atual, runId, ...payload});
  }

  function fecharPartes() {
    for (const [id, entrada] of partes) {
      partes.delete(id);
      iniciadas.delete(id);
      const modelo = modelos.get(id);
      modelos.delete(id);
      if (!entrada.text.trim() && !entrada.thinking.trim() && !entrada.tools.length) continue;
      /** @type {Array<Record<string, unknown>>} */
      const conteudo = [];
      if (entrada.thinking) conteudo.push({type: 'thinking', thinking: entrada.thinking});
      if (entrada.text) conteudo.push({type: 'text', text: entrada.text});
      for (const peca of entrada.tools) {
        conteudo.push({...peca});
        pecasFerramentas.delete(String(peca.id || ''));
      }
      const indexes = conteudo.map((parte, at) => parte.type === 'text' ? 0 : at);
      emitirPi({
        type: 'message_end',
        message: {
          role: 'assistant', id, uuid: id, content: conteudo, contentIndexes: indexes,
          timestamp: entrada.startedAt, ...(modelo || {}),
        },
      });
    }
  }

  /** Permissão ainda pendente ao fim do turno: o renderer limpa o pedido
   *  (`agent_request_cancelled`, o `permission_cancelled` do serviço). */
  function cancelarPermissoesPendentes() {
    for (const id of [...permissoes.keys()]) {
      permissoes.delete(id);
      emitirPi({type: 'agent_request_cancelled', id});
    }
  }

  /** @param {{cancelled?: boolean, isError?: boolean, uncertain?: boolean}} fim */
  function liquidar(fim) {
    if (!aberto) return;
    fecharPartes();
    cancelarPermissoesPendentes();
    aberto = false;
    permissaoRecusadaNoTurno = false;
    falhaDoPasso = null;
    emitirPi({type: 'agent_settled', cancelled: fim.cancelled === true, isError: fim.isError === true, uncertain: fim.uncertain === true});
  }

  /**
   * A chamada entra no diário: `tool_execution_start` na janela e a peça
   * `toolCall` guardada na mensagem do passo (o `rememberMessageTool`).
   * @param {Record<string, unknown>} dados @param {boolean} comAviso se o início já vem avisado
   */
  function ferramentaChamada(dados) {
    const id = String(dados.id || '');
    if (!id) return;
    const nome = String(dados.name || nomesFerramentas.get(id) || 'tool');
    nomesFerramentas.set(id, nome);
    if (checagemInvisivel(nome)) return;
    const entrada = ehObjeto(dados.input) ? dados.input : {};
    entradasFerramentas.set(id, /** @type {Record<string, unknown>} */ (entrada));
    emitirPi({type: 'tool_execution_start', toolCallId: id, toolName: nome, args: dados.input});
    if (pecasFerramentas.has(id)) return;
    const messageID = String(dados.assistantMessageID || mensagemCorrente || '');
    if (!messageID) return;
    const peca = {type: 'toolCall', id, name: nome, arguments: /** @type {Record<string, unknown>} */ (entrada), result: '', isError: false, endedAt: 0};
    entradaDe(messageID).tools.push(peca);
    pecasFerramentas.set(id, peca);
  }

  /** @param {Record<string, unknown>} dados @param {boolean} deErro */
  function ferramentaTerminada(dados, deErro) {
    const id = String(dados.id || '');
    if (!id) return;
    const nome = String(dados.name || nomesFerramentas.get(id) || 'tool');
    if (checagemInvisivel(nome)) return;
    const resultado = resultadoDeFerramenta(dados);
    const peca = pecasFerramentas.get(id);
    if (peca) {
      peca.result = resultado.slice(0, 100000);
      peca.isError = deErro === true;
      peca.endedAt = agora();
    }
    const argumentos = entradasFerramentas.get(id) || (ehObjeto(dados.input) ? dados.input : {});
    entradasFerramentas.delete(id);
    /* B8#3 (espelho do `tool_end` do serviço fiel, service.cjs:97-104): só
       a imagem MARCADA de leitura de PDF atravessa para a janela, já com o
       `source` sintetizado; o bloco cru do resultado nunca chega ao
       renderer. A bolha nasce no `tool_execution_end` do renderer
       (`paintMarkedPageImages`, chat-events.mjs:228), sem mensagem sintética. */
    const marcadas = imagemMarcadaParaInjetar(nome, argumentos, blocosDeImagemDoConteudo(dados.content ?? dados.output));
    emitirPi({
      type: 'tool_execution_end', toolCallId: id, toolName: nome, result: resultado,
      isError: deErro === true, args: argumentos,
      ...(marcadas.length ? {images: marcadas} : {}),
    });
  }

  /**
   * Permissão pedida: NUNCA vira diálogo na 1.5.3 (DECISÃO B.8 nº 2) — o
   * adaptador recusa na hora (`decision: reject`, com o `reply` de reserva)
   * e avisa a janela. O POST sai pelo `aoRecusarPermissao` do shim.
   * @param {Record<string, unknown>} dados
   */
  function permissaoPedida(dados) {
    const id = String(dados.id || '');
    if (!id || permissoes.has(id)) return;
    permissoes.set(id, dados);
    permissaoRecusadaNoTurno = true;
    aoRecusarPermissao(id, dados);
    permissoes.delete(id);
    emitirPi({type: 'desk_warn', code: 'OPENCODE_PERMISSION_REFUSED', message: MSG_PERMISSAO_RECUSADA});
  }

  /** @param {{temporizador: ReturnType<typeof setTimeout> | null}} espera */
  function limparTemporizadorCompactacao(espera) {
    if (espera.temporizador) clearTimeout(espera.temporizador);
    espera.temporizador = null;
  }

  /** @param {Record<string, unknown>} dados o miolo de `compaction.ended` */
  function compactacaoTerminou(dados) {
    const texto = typeof dados.text === 'string' && dados.text ? dados.text : (esperaCompactacao?.texto || '');
    if (esperaCompactacao) {
      const espera = esperaCompactacao;
      esperaCompactacao = null;
      limparTemporizadorCompactacao(espera);
      espera.resolver(texto || espera.texto);
      return;
    }
    emitirPi({type: 'desk_warn', code: 'OPENCODE_COMPACTED', message: MSG_COMPACTADA});
  }

  /** @param {Record<string, unknown>} dados o miolo de `compaction.failed` */
  function compactacaoFalhou(dados) {
    const bruto = dados.error;
    const detalhe = typeof bruto === 'string' ? bruto : JSON.stringify(bruto ?? '');
    aoRegistrarLog(`compactação falhou: ${redigirDetalheDoErro(detalhe)}`);
    if (esperaCompactacao) {
      const espera = esperaCompactacao;
      esperaCompactacao = null;
      limparTemporizadorCompactacao(espera);
      espera.rejeitar(Object.assign(new Error(MSG_COMPACTACAO_FALHOU), {notSent: false}));
      return;
    }
    emitirPi({type: 'desk_error', code: 'OPENCODE_COMPACT_FAILED', message: MSG_COMPACTACAO_FALHOU, fatal: false});
  }

  /**
   * Falha do provedor no turno (o `fromReader` de `opencode-adapter.cjs` com
   * `providerFailureMessage`/`turnErrorPayload` de `opencode-failure.mts`): a
   * recusa de modelo troca a escolha e marca o turno; a conta recusada marca
   * com o provedor do turno; o resto vira `desk_error` não fatal com a frase
   * da classe. O detalhe cru do provedor vai só ao desk.log, redigido.
   * @param {unknown} falha @param {'OPENCODE_TURN_FAILED' | 'OPENCODE_SESSION_ERROR'} codigo
   */
  function falhaDoTurno(falha, codigo) {
    /* Sem internet, o OpenCode não busca a credencial e diz que ela falta: a
       conta está certa, e pedir login de novo mandaria a pessoa ao lugar errado. */
    if (globalThis.navigator?.onLine === false && (ehRecusaDeConta(falha) || /missing auth credential/i.test(detalheDoErro(falha)))) falha = {code: 'ENOTFOUND', message: 'getaddrinfo ENOTFOUND'};
    const recusa = ehRecusaDeModelo(falha);
    /* O `execution()` fiel (`opencode-events.cjs:220-226`) fecha as partes
       antes de emitir o erro/execução falha; a recusa de modelo pelo
       `session.error` passa pelo mesmo caminho (:293-302). */
    if (recusa || codigo === 'OPENCODE_TURN_FAILED') fecharPartes();
    if (recusa) {
      aoRegistrarLog(`erro do provedor: ${redigirDetalheDoErro(JSON.stringify(falha))}`);
      emitirPi({type: 'turn_mark', turnKey: runId, message: MSG_MODELO_INDISPONIVEL, at: agora()});
      aoRecusarModelo({turnKey: runId, model: modeloDoTurno});
      return liquidar({isError: true});
    }
    if (ehRecusaDeConta(falha)) {
      const detalhe = detalheDoErro(falha);
      if (detalhe) aoRegistrarLog(`erro do provedor: ${redigirDetalheDoErro(detalhe)}`);
      emitirPi({type: 'turn_mark', turnKey: runId, message: mensagemRecusaConta(modeloDoTurno), at: agora()});
      return liquidar({isError: true});
    }
    const carga = cargaDeErroDoTurno(falha);
    if (carga.detalhe) aoRegistrarLog(`erro do provedor: ${redigirDetalheDoErro(carga.detalhe)}`);
    if (aberto) {
      emitirPi({
        type: 'desk_error',
        code: codigo,
        message: permissaoRecusadaNoTurno ? MSG_PERMISSAO_RECUSADA : carga.mensagem,
        /* `opencode-events.cjs:224` põe `fatal:false` no execution.failed;
           `:301` (session.error) emite `turnErrorPayload` sem `fatal`, e o
           `rendererEvent` (`agent-service-events.mts:25`) só o inclui se
           booleano. */
        ...(codigo === 'OPENCODE_TURN_FAILED' ? {fatal: false} : {}),
      });
    }
    return liquidar({isError: true});
  }

  /** @param {Record<string, unknown>} dados o miolo do quadro SSE */
  function lembrarModelo(dados) {
    const id = String(dados.assistantMessageID || mensagemCorrente || '');
    const campos = camposModelo(dados.model);
    if (!id || !campos) return;
    if (modelos.size >= 64) modelos.delete(/** @type {string} */ (modelos.keys().next().value));
    modelos.set(id, campos);
  }

  /**
   * Um delta de texto/pensamento: abre a mensagem na primeira linha (fechando
   * a anterior, como o leitor real) e repassa como `message_update`.
   * @param {Record<string, unknown>} dados @param {'text' | 'thinking'} tipo
   */
  function deltaDe(dados, tipo) {
    const delta = typeof dados.delta === 'string' ? dados.delta : '';
    if (!delta) return;
    const id = String(dados.assistantMessageID || '');
    if (id) mensagemCorrente = id;
    if (id && !iniciadas.has(id)) {
      fecharPartes();
      iniciadas.add(id);
      emitirPi({type: 'message_start', message: {role: 'assistant', id}});
    }
    const entrada = entradaDe(id);
    if (tipo === 'text') entrada.text += delta;
    else entrada.thinking += delta;
    emitirPi({
      type: 'message_update',
      assistantMessageEvent: {
        type: tipo === 'text' ? 'text_delta' : 'thinking_delta', delta,
        ...(id ? {messageId: id} : {}), ...(tipo === 'text' ? {contentIndex: 0} : {}),
      },
    });
  }

  /**
   * O `ended` traz o texto inteiro: se os deltas já formam o prefixo, só o
   * sufixo segue; texto divergente substitui em silêncio (o fecho entrega).
   * @param {Record<string, unknown>} dados @param {'text' | 'thinking'} tipo
   */
  function fimDeTexto(dados, tipo) {
    const completo = typeof dados.text === 'string' ? dados.text : '';
    if (!completo) return;
    const id = String(dados.assistantMessageID || '');
    if (id) mensagemCorrente = id;
    const entrada = entradaDe(id);
    const atual = tipo === 'text' ? entrada.text : entrada.thinking;
    if (completo === atual) return;
    if (!atual || completo.startsWith(atual)) {
      deltaDe({...dados, delta: completo.slice(atual.length)}, tipo);
      return;
    }
    if (tipo === 'text') entrada.text = completo;
    else entrada.thinking = completo;
  }

  function interrompida() {
    if (ecosDaRetomada > 0) {
      ecosDaRetomada -= 1;
      fecharPartes();
      soltarVigia();
      vigia = setTimeout(() => { vigia = null; liquidar({cancelled: true}); }, RETOMADA_MS);
      return;
    }
    if (ecosDoParar > 0) {
      ecosDoParar -= 1;
      if (!aberto) fecharPartes();
      return;
    }
    liquidar({cancelled: true});
  }

  function esvaziarFila() {
    while (fila.length) {
      const [tipo, dados] = /** @type {[string, Record<string, unknown>]} */ (fila.shift());
      tratar(tipo, dados);
    }
  }

  /** @param {string} tipo @param {Record<string, unknown>} dados */
  function tratar(tipo, dados) {
    if (tipo === 'session.step.started') {
      lembrarModelo(dados);
      const id = String(dados.assistantMessageID || '');
      if (id) mensagemCorrente = id;
      return;
    }
    if (tipo === 'session.text.delta') return deltaDe(dados, 'text');
    if (tipo === 'session.reasoning.delta') return deltaDe(dados, 'thinking');
    if (tipo === 'session.text.ended') return fimDeTexto(dados, 'text');
    if (tipo === 'session.reasoning.ended') return fimDeTexto(dados, 'thinking');
    if (tipo === 'session.step.ended') return fecharPartes();
    if (tipo === 'session.tool.input.started' || tipo === 'session.tool.started') {
      const id = String(dados.id || '');
      if (id && typeof dados.name === 'string' && dados.name) nomesFerramentas.set(id, dados.name);
      return;
    }
    if (tipo === 'session.tool.called') return ferramentaChamada(dados);
    if (tipo === 'session.tool.success' || tipo === 'session.tool.completed') return ferramentaTerminada(dados, false);
    if (tipo === 'session.tool.failed') return ferramentaTerminada(dados, true);
    if (tipo === 'permission.asked' || tipo === 'permission.updated' || tipo === 'permission.v2.asked') return permissaoPedida(dados);
    if (tipo === 'session.compaction.started') return;
    if (tipo === 'session.compaction.delta') {
      if (esperaCompactacao && typeof dados.text === 'string') esperaCompactacao.texto += dados.text;
      return;
    }
    if (tipo === 'session.compaction.ended') return compactacaoTerminou(dados);
    if (tipo === 'session.compaction.failed') return compactacaoFalhou(dados);
    if (tipo === 'session.execution.succeeded') return liquidar({});
    if (tipo === 'session.execution.interrupted') return interrompida();
    if (tipo === 'session.retry.scheduled') {
      /* Sem rede o OpenCode tenta de novo por minutos antes de desistir: a tela
         precisa saber já na primeira vez. */
      if (aberto && ehErroDeRede(dados.error)) emitirPi({type: 'desk_retry', message: MSG_REDE});
      return;
    }
    if (tipo === 'session.step.failed') { falhaDoPasso = dados.error ?? null; return; }
    if (tipo === 'session.execution.failed') {
      const falha = dados.error ?? falhaDoPasso;
      falhaDoPasso = null;
      return falhaDoTurno(falha, 'OPENCODE_TURN_FAILED');
    }
    if (tipo === 'session.error') {
      /* O `sessionError` fiel: a recusa de modelo pelo `session.error` segue o
         mesmo caminho do `execution.failed`; o resto vira o erro classificado. */
      return falhaDoTurno(dados.error ?? {}, 'OPENCODE_SESSION_ERROR');
    }
    if (tipo === 'session.idle') return liquidar({});
    if (tipo === 'message.updated') {
      const info = ehObjeto(dados.info) ? dados.info : dados;
      const campos = camposModelo(info.model);
      const id = String(info.id || '');
      if (id && campos) modelos.set(id, campos);
      return;
    }
    aoIgnorar(tipo);
  }

  return {
    aguardarAceite() { bloqueado = true; },
    /** @param {string} novoRunId o id da fala do aluno no servidor (o runId)
     *  @param {string} [modelo] `provider/id` do turno (a recusa de conta cita o provedor) */
    abrirTurno(novoRunId, modelo = '') {
      runId = String(novoRunId || '');
      modeloDoTurno = String(modelo || '');
      aoAbrirTurno(runId, modeloDoTurno);
      aberto = true;
      bloqueado = false;
      permissaoRecusadaNoTurno = false;
      falhaDoPasso = null;
      emitirPi({type: 'agent_start'});
      esvaziarFila();
    },
    /** O POST foi recusado (ou parado): solta a fila sem abrir turno. Com um
     *  turno aberto (o "Enviar agora" recusado), os quadros são dele. */
    recusar() {
      bloqueado = false;
      if (aberto) { esvaziarFila(); return; }
      for (const [tipo] of fila) if (tipo === 'session.execution.interrupted' && ecosDoParar > 0) ecosDoParar -= 1;
      fila.length = 0;
    },
    /** O steer aceito segue o turno em curso, com o mesmo `runId`
     *  (`openTurn`, opencode-delivery.cjs). @returns {boolean} `false` quando
     *  ele acabou durante o envio: a mensagem é de um turno novo */
    continuarTurno() {
      bloqueado = false;
      while (aberto && fila.length) {
        const [tipo, dados] = /** @type {[string, Record<string, unknown>]} */ (fila.shift());
        tratar(tipo, dados);
      }
      return aberto;
    },
    /** O interrupt com retomada vai sair (antes do POST: o eco pode vir primeiro). */
    esperarRetomada() { ecosDaRetomada += 1; },
    semRetomada() { if (ecosDaRetomada > 0) ecosDaRetomada -= 1; },
    /** O interrupt do Parar foi aceito e o eco dele ainda vem. */
    esperarEcoDoParar() { ecosDoParar += 1; },
    /** O Parar fecha o turno na hora, sem esperar o eco. */
    parar() { liquidar({cancelled: true}); },
    /** Fim de um envio parado antes de abrir turno: libera o campo da janela. */
    avisarParado() { emitirPi({type: 'agent_settled', cancelled: true, isError: false, uncertain: false}); },
    /** @param {string} tipo @param {Record<string, unknown>} dados */
    receberSse(tipo, dados) {
      if (bloqueado) { fila.push([tipo, dados]); return; }
      tratar(tipo, dados);
    },
    fecharSse() {
      ecosDoParar = 0;
      ecosDaRetomada = 0;
      soltarVigia();
      fila.length = 0;
      bloqueado = false;
      if (esperaCompactacao) {
        const espera = esperaCompactacao;
        esperaCompactacao = null;
        limparTemporizadorCompactacao(espera);
        espera.rejeitar(Object.assign(new Error(MSG_COMPACTACAO_PERDIDA), {uncertain: true, notSent: false}));
      }
      /* Resposta de um envio incerto não tem turno para fechar, mas o que ela
         já mostrou fica na conversa. */
      if (!aberto) fecharPartes();
      liquidar({uncertain: true});
    },
    /** A conversa vai sair da tela: a resposta incerta que ainda chegava fica
     *  nela, e nada dela sobra para a próxima (na fiel, o leitor morre com a
     *  ponte). Com turno aberto a troca é recusada antes daqui. */
    deixarConversa() {
      if (aberto) return;
      fecharPartes();
      partes.clear();
      iniciadas.clear();
      mensagemCorrente = '';
    },
    ocupado() { return aberto; },
    /** `snapshot().compacting` fiel (`opencode-adapter.cjs:457`): só espera manual. */
    compactando() { return esperaCompactacao !== null; },
    /** Há espera manual armada (`compactions.current` fiel)? */
    compactacaoEmEspera() { return esperaCompactacao !== null; },
    /** Arma a espera do resumo da compactação manual (o `tracker.begin()`):
     *  o timer de 240000 ms começa aqui, antes do POST, como a fiel. */
    aguardarCompactacao() {
      if (esperaCompactacao) return Promise.reject(Object.assign(new Error(MSG_COMPACTACAO_OCUPADA), {notSent: true}));
      return new Promise((resolver, rejeitar) => {
        /** @type {{reason: string, texto: string, resolver: (texto: string) => void, rejeitar: (erro: Error) => void, temporizador: ReturnType<typeof setTimeout> | null}} */
        const espera = {reason: 'manual', texto: '', resolver, rejeitar, temporizador: null};
        espera.temporizador = setTimeout(() => {
          if (esperaCompactacao !== espera) return;
          esperaCompactacao = null;
          espera.temporizador = null;
          resolver(espera.texto);
        }, TEMPO_LIMITE_COMPACTACAO);
        espera.temporizador?.unref?.();
        esperaCompactacao = espera;
      });
    },
    /** `abandon` fiel: recusa HTTP, falha do POST ou timeout do pedido soltam
     *  a espera sem resolver pedido; devolve o resumo parcial acumulado.
     *  @returns {string} */
    abandonarCompactacao() {
      if (!esperaCompactacao) return '';
      const espera = esperaCompactacao;
      esperaCompactacao = null;
      limparTemporizadorCompactacao(espera);
      espera.resolver(espera.texto);
      return espera.texto;
    },
    permissoesPendentes() { return [...permissoes.keys()]; },
  };
}

/**
 * Os textos do assistente numa carga de `GET /message`, na ordem em que
 * aparecem. Lê os dois formatos: o do serve real (`info.role` +
 * `parts[]`) e o do fake (`type` + `content[]`, o mesmo que
 * `converterHistoricoTutor` consome). A coleta (`coletarTextoTutor` do
 * shim) pede a ordem ascendente padrão e fica com o último — o mais novo.
 * @param {unknown} carga resposta do tutor
 * @returns {string[]}
 */
export function textosDoAssistente(carga) {
  /** @type {string[]} */
  const achados = [];
  /** @param {unknown} valor @param {string} papel */
  const visitar = (valor, papel) => {
    if (Array.isArray(valor)) { valor.forEach((item) => visitar(item, papel)); return; }
    if (!ehObjeto(valor)) return;
    const info = ehObjeto(valor.info) ? valor.info : null;
    const tipo = typeof valor.type === 'string' ? valor.type : '';
    const papelAqui = (typeof info?.role === 'string' && info.role) || (typeof valor.role === 'string' && valor.role)
      || (tipo === 'assistant' || tipo === 'user' ? tipo : papel);
    for (const lista of [valor.parts, valor.content]) {
      if (!Array.isArray(lista)) continue;
      for (const parte of lista) {
        if (ehObjeto(parte) && parte.type === 'text' && typeof parte.text === 'string' && papelAqui === 'assistant') {
          achados.push(parte.text);
        }
      }
    }
    /* A peça `text` já entrou pela lista; contá-la de novo duplicaria. */
    if (typeof valor.text === 'string' && papelAqui === 'assistant' && tipo !== 'text') achados.push(valor.text);
    for (const sub of Object.values(valor)) visitar(sub, papelAqui);
  };
  visitar(carga, '');
  return achados;
}

/** Carimbo de parede em ms (`positiveStamp` fiel, `opencode-history.cjs:58-62`): 0 não é instante. */
function carimboPositivo(valor) {
  const carimbo = Number(valor);
  return Number.isFinite(carimbo) && carimbo > 0 ? carimbo : 0;
}

/** Carimbo da mensagem (`createdStamp` fiel, `opencode-history.cjs:64-68`): `time.created`, senão `timestamp`. */
function carimboDaCriacao(item) {
  const time = ehObjeto(item.time) ? item.time : {};
  return carimboPositivo(time.created) || carimboPositivo(item.timestamp);
}

/**
 * A sessão na ordem cronológica da fiel (`chronological`, `opencode-history.cjs:91-109`,
 * chamada por `normalizeHistory` em `:120`): ordena por carimbo; empate mantém a ordem
 * do servidor; item sem carimbo fica colado no anterior (antes do primeiro, carimbo 0).
 * @param {unknown[]} lista
 * @returns {unknown[]}
 */
function ordenarCronologicamente(lista) {
  let anterior = 0;
  const comCarimbo = lista.map((item, indice) => {
    const carimbo = ehObjeto(item) ? carimboDaCriacao(item) : 0;
    if (carimbo) anterior = carimbo;
    return {item, indice, carimbo: anterior};
  });
  comCarimbo.sort((esquerda, direita) => esquerda.carimbo - direita.carimbo || esquerda.indice - direita.indice);
  return comCarimbo.map((entrada) => entrada.item);
}

/**
 * O histórico do servidor nas mensagens do renderer (`historyTurns` do host
 * real, no formato que o fake grava): cada mensagem vira uma bolha; a peça
 * de ferramenta do servidor (`type:'tool'`) vira `toolCall` com resultado;
 * a compactação concluída vira a fala do usuário com o texto do resumo
 * quando o servidor o guarda — o fake só guarda o estado, então o resumo
 * entra pelo texto acumulado quando presente no registro.
 * @param {unknown} payload `GET /api/session/:id/message` (`{data}` ou lista)
 * @returns {Array<Record<string, unknown>>} mensagens prontas para o renderer
 */
export function converterHistoricoTutor(payload) {
  const lista = Array.isArray(payload)
    ? payload
    : ehObjeto(payload) && Array.isArray(payload.data) ? payload.data : [];
  /** @type {Array<Record<string, unknown>>} */
  const saida = [];
  for (const bruto of ordenarCronologicamente(lista)) {
    if (!ehObjeto(bruto) || typeof bruto.id !== 'string' || !bruto.id) continue;
    const criado = carimboDaCriacao(bruto);
    if (bruto.type === 'user') {
      const texto = typeof bruto.text === 'string' ? bruto.text : '';
      if (!texto) continue;
      saida.push({role: 'user', id: bruto.id, uuid: bruto.id, content: [{type: 'text', text: texto}], ...(criado > 0 ? {timestamp: criado} : {})});
      continue;
    }
    if (bruto.type === 'compaction') {
      /* B.11 (B8#6): o registro de compactação nunca vira bolha — o
         `normalizeHistory` fiel (opencode-history.cjs) pula o item, com ou
         sem texto, e a captura 1.5.3 da B.11 confirmou a tela sem resumo.
         A bolha que a B.8 emitia era divergência do porte, não do fake. */
      continue;
    }
    if (bruto.type !== 'assistant' || !Array.isArray(bruto.content)) continue;
    /** @type {Array<Record<string, unknown>>} */
    const conteudo = [];
    /* B8#3 (histórico): a bolha da página marcada entra como mensagem
       própria do assistente logo depois da mensagem da chamada — espelho
       do `_insertMarkedImageMessage` do serviço (service.cjs:178) com a
       `markedImageMessage` fiel (marked-pages.mjs:136). */
    /** @type {Array<{chamada: string, imagens: Array<{data: string, mimeType: string, page: number, file: string, source: string}>}>} */
    const marcadasDoTurno = [];
    for (const parte of bruto.content) {
      if (!ehObjeto(parte)) continue;
      if (parte.type === 'text' && typeof parte.text === 'string' && parte.text) {
        conteudo.push({type: 'text', text: parte.text});
      } else if (parte.type === 'thinking' || parte.type === 'reasoning') {
        /* O OpenCode de verdade manda `reasoning` com o texto em `text`. */
        const pensamento = typeof parte.thinking === 'string' ? parte.thinking : parte.text;
        if (typeof pensamento === 'string' && pensamento) conteudo.push({type: 'thinking', thinking: pensamento});
      } else if (parte.type === 'tool' && typeof parte.id === 'string') {
        if (checagemInvisivel(parte.name)) continue;
        const estado = ehObjeto(parte.state) ? parte.state : {};
        conteudo.push({
          type: 'toolCall', id: parte.id, name: typeof parte.name === 'string' ? parte.name : 'tool',
          arguments: ehObjeto(estado.input) ? estado.input : {},
          result: textoDeConteudo(estado.content).slice(0, 100000),
          isError: estado.status === 'error' || estado.status === 'failed',
          endedAt: ehObjeto(parte.time) && typeof parte.time.completed === 'number' ? parte.time.completed : criado,
        });
        const marcadas = imagemMarcadaParaInjetar(
          typeof parte.name === 'string' ? parte.name : '',
          ehObjeto(estado.input) ? estado.input : {},
          blocosDeImagemDoConteudo(estado.content ?? estado.output),
        );
        if (marcadas.length) marcadasDoTurno.push({chamada: parte.id, imagens: marcadas});
      }
    }
    if (!conteudo.length) continue;
    const campos = camposModelo(bruto.model);
    const indexes = conteudo.map((parte, at) => parte.type === 'text' ? 0 : at);
    saida.push({role: 'assistant', id: bruto.id, uuid: bruto.id, content: conteudo, contentIndexes: indexes, ...(criado > 0 ? {timestamp: criado} : {}), ...(campos || {})});
    for (const {chamada, imagens} of marcadasDoTurno) {
      const idMarcada = `${bruto.id}#marcadas-${chamada}`;
      saida.push({
        role: 'assistant', id: idMarcada, uuid: idMarcada, toolCallId: chamada, ...(criado > 0 ? {timestamp: criado} : {}),
        content: imagens.map((imagem) => ({
          type: 'image', data: imagem.data, mimeType: imagem.mimeType,
          source: fonteDaMarca(imagem.page, imagem.file, chamada),
        })),
      });
    }
  }
  return saida;
}

/**
 * Histórico do servidor na projeção visível da fiel: `visibleHistory` depois
 * da conversão (`opencode-adapter.cjs:429-431`, `service.cjs:294-295`;
 * `tutor-prompt-text.mjs:102-129` tira marcador, prefixo antigo e bolha que
 * era só prompt).
 * @param {unknown} payload `GET /api/session/<id>/message` (`{data}` ou lista)
 * @param {string} [prompt]
 * @returns {Array<Record<string, unknown>>}
 */
export function historicoVisivelDoPayload(payload, prompt = '') {
  return visibleHistory(converterHistoricoTutor(payload), prompt);
}

/* Teto de páginas do `allMessages` fiel (`opencode-history.cjs:143,158`):
   evita laço se o servidor repetir o cursor. */
const HISTORY_MAX_PAGES = 200;

/**
 * A lista de mensagens da resposta (`{data}` ou lista crua), como o
 * `messageList` fiel (`opencode-history.cjs:17-22`).
 * @param {unknown} payload
 * @returns {unknown[]}
 */
function listaDeMensagensDoHistorico(payload) {
  if (Array.isArray(payload)) return payload;
  return ehObjeto(payload) && Array.isArray(payload.data) ? payload.data : [];
}

/**
 * O `cursor.next` da resposta, ou `''` quando acabou, como o `nextCursor`
 * fiel (`opencode-history.cjs:30-34`).
 * @param {unknown} payload
 * @returns {string}
 */
function proximoCursorDoHistorico(payload) {
  const cursor = ehObjeto(payload) ? payload.cursor : null;
  const proximo = ehObjeto(cursor) ? cursor.next : null;
  return typeof proximo === 'string' ? proximo : '';
}

/**
 * Lê o histórico do servidor pela rota da fiel (`opencode-adapter.cjs:429-431`)
 * já com `visibleHistory`; percorre todas as páginas pelo `cursor.next`, como
 * o `allMessages` fiel (`opencode-history.cjs:143,154-167`): primeira página
 * com `order=asc`, seguintes com `cursor`, parando em resposta não-ok, cursor
 * vazio ou no teto de 200 páginas. Falha de rede vira lista vazia, como o
 * `adapter.history().catch(() => [])` do serviço (`service.cjs:294-295`).
 * @param {(metodo: string, rota: string, corpo?: unknown) => Promise<any>} tutorHttp
 * @param {string} serverId
 * @param {string} [prompt]
 * @returns {Promise<Array<Record<string, unknown>>>}
 */
export async function lerHistoricoVisivelTutor(tutorHttp, serverId, prompt = '') {
  /** @type {unknown[]} */
  const itens = [];
  let consulta = 'order=asc';
  try {
    for (let pagina = 0; pagina < HISTORY_MAX_PAGES; pagina += 1) {
      const resposta = await tutorHttp('GET', `/api/session/${encodeURIComponent(serverId)}/message?${consulta}`);
      if (!resposta || resposta.status !== 200) break;
      itens.push(...listaDeMensagensDoHistorico(resposta.payload));
      const proximo = proximoCursorDoHistorico(resposta.payload);
      if (!proximo) break;
      consulta = `cursor=${encodeURIComponent(proximo)}`;
    }
  } catch {
    return [];
  }
  return historicoVisivelDoPayload(itens, prompt);
}
