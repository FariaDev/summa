// @ts-check
/* Regressões de desempenho e equivalência na abertura de conversa longa:
   1. `finishLazyHistory` formata a cauda inicial (16 bolhas) sem disparar
      `aroundHistoryLayout` (0 `getBoundingClientRect`, 0 `overflowAnchor`) e
      desinscreve as 16 bolhas do `IntersectionObserver`; `formatLazyShell`
      chamado depois (rolagem) mantém a âncora funcionando normalmente.
   2. `identidadeHistorico` produz o mesmo SHA-256 da implementação anterior
      (inclusive chaves fora de ordem, índices numéricos, `toJSON` e `__proto__`)
      sem passar função `replacer` ao `JSON.stringify`.
   3. `toolKind` memoiza o núcleo Bend puro: 500 chamadas do mesmo nome
      consultam `worklog.core.js` uma única vez, com a mesma classificação.
   4. `markLatestAnswer` percorre de trás para frente (1 `querySelector('.msg-review')`
      em 500 respostas em vez de 500).
   5. Atalhos de `displayUserText`, `attachedPdfs` e `attachedNotebooks`
      preservam todos os marcadores e textos comuns. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {instalarDeskFake, instalarDomRenderer, lerParagrafosDoHtml, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';

registrarGanchoNodeModules();
const documento = /** @type {any} */ (instalarDomRenderer());
lerParagrafosDoHtml();
instalarDeskFake();

const {beginLazyHistory, watchLazyShell, finishLazyHistory, formatLazyShell, cancelLazyHistory, HISTORY_LAZY_TAIL_BUBBLES} = await import('../casca-real/src/history/history-format-lazy.mjs');
const {identidadeHistorico} = await import('../casca-real/identidade-historico.mjs');
const worklogCore = (await import('../casca-real/src/generated/worklog.core.js')).default;
const {toolKind} = await import('../casca-real/src/worklog/worklog.mjs');
const {displayUserText} = await import('../casca-real/text.mjs');
const {attachedPdfs} = await import('../casca-real/src/chat/chat-pdf.mjs');
const {attachedNotebooks} = await import('../casca-real/src/notebook-facts.mjs');
const {markLatestAnswer} = await import('../casca-real/src/chat/chat-message-view.mjs');

/* Implementação de referência anterior de `identidadeHistorico` para prova de equivalência. */
const emOrdemRef = (/** @type {string} */ _chave, /** @type {any} */ valor) => (valor && typeof valor === 'object' && !Array.isArray(valor)
  ? Object.fromEntries(Object.entries(valor).sort(([a], [b]) => (a < b ? -1 : 1))) : valor);
function instanteRef(/** @type {any} */ mensagem) {
  const numero = Number(mensagem?.timestamp);
  if (Number.isFinite(numero) && numero > 0) return numero;
  return Math.max(0, Date.parse(mensagem?.createdAt || mensagem?.created_at || '') || 0);
}
const textoDaParteRef = (/** @type {any} */ valor) => (Array.isArray(valor)
  ? valor.map((item) => (typeof item === 'string' ? item : String(item?.text || ''))).filter(Boolean).join('\n')
  : String(valor ?? ''));
function parteVisivelRef(/** @type {any} */ parte) {
  if (typeof parte === 'string') return ['text', parte];
  if (!parte || typeof parte !== 'object') return ['', String(parte ?? '')];
  const tipo = String(parte.type || '');
  if (tipo === 'text') return [tipo, String(parte.text ?? '')];
  if (tipo === 'thinking') return [tipo, String(parte.thinking ?? parte.text ?? '')];
  if (tipo === 'toolCall') {
    return [tipo, String(parte.id || ''), String(parte.name || ''), parte.argumentsTruncated === true, parte.arguments ?? {},
      parte.result === undefined ? null : String(parte.result ?? ''), parte.isError === true, Number(parte.endedAt) || 0];
  }
  if (tipo === 'toolResult') return [tipo, String(parte.toolCallId || ''), textoDaParteRef(parte.text ?? parte.content), parte.isError === true];
  return [tipo, parte];
}
async function identidadeHistoricoRef({session = '', messages = [], cards = []}) {
  const cartoes = cards.filter((c) => typeof c?.id === 'string' && Number.isFinite(Number(c.createdAt)))
    .sort((a, b) => Number(a.createdAt) - Number(b.createdAt));
  const visiveis = messages.map((m) => [String(m?.role || ''), instanteRef(m), String(m?.toolCallId || ''), m?.isError === true,
    (Array.isArray(m?.content) ? m.content : [m?.content ?? '']).map(parteVisivelRef), m?.details ?? null]);
  const bytes = new TextEncoder().encode(JSON.stringify([session, visiveis, cartoes], emOrdemRef));
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

test('finishLazyHistory formata a cauda sem forçar layout nem tocar overflowAnchor, e desinscreve do observer', () => {
  let rectCalls = 0;
  let overflowAnchorWrites = 0;
  let unobserved = 0;
  const fakeChildren = [];
  const fakeRoot = {
    children: fakeChildren,
    querySelectorAll: () => fakeChildren.filter((el) => el.attrs.has('data-lazy-shell')),
  };
  const origQuerySelector = documento.querySelector.bind(documento);
  documento.querySelector = (/** @type {string} */ sel) => (sel === '#messages' ? fakeRoot : origQuerySelector(sel));
  const origIO = globalThis.IntersectionObserver;
  const origRaf = globalThis.requestAnimationFrame;
  const origCancelRaf = globalThis.cancelAnimationFrame;
  globalThis.IntersectionObserver = /** @type {any} */ (class {
    observe() {}
    unobserve() { unobserved += 1; }
    disconnect() {}
  });
  globalThis.requestAnimationFrame = /** @type {any} */ (() => 1);
  globalThis.cancelAnimationFrame = /** @type {any} */ (() => {});

  try {
    let overflowAnchor = '';
    const fakeScroller = {
      scrollTop: 0,
      clientHeight: 600,
      scrollHeight: 100000,
      style: {
        get overflowAnchor() { return overflowAnchor; },
        set overflowAnchor(v) { overflowAnchorWrites += 1; overflowAnchor = v; },
      },
      getBoundingClientRect() { rectCalls += 1; return {top: 0, bottom: 600, left: 0, right: 400, width: 400, height: 600}; },
    };

    beginLazyHistory(300, () => /** @type {any} */ (fakeScroller));
    let formattedCount = 0;
    for (let i = 0; i < 300; i += 1) {
      const attrs = new Map();
      const el = {
        isConnected: true,
        attrs,
        setAttribute: (/** @type {string} */ k, /** @type {string} */ v) => attrs.set(k, v),
        getAttribute: (/** @type {string} */ k) => (attrs.has(k) ? attrs.get(k) : null),
        removeAttribute: (/** @type {string} */ k) => attrs.delete(k),
        getBoundingClientRect: () => { rectCalls += 1; return {top: i * 100, bottom: i * 100 + 80, height: 80}; },
      };
      fakeChildren.push(el);
      watchLazyShell(/** @type {any} */ (el), () => { formattedCount += 1; });
    }

    rectCalls = 0;
    overflowAnchorWrites = 0;
    unobserved = 0;
    const summary = finishLazyHistory(/** @type {any} */ (fakeRoot));
    assert.equal(summary.total, 300);
    assert.equal(summary.tail, HISTORY_LAZY_TAIL_BUBBLES);
    assert.equal(formattedCount, HISTORY_LAZY_TAIL_BUBBLES);
    assert.equal(rectCalls, 0, 'finishLazyHistory não força getBoundingClientRect');
    assert.equal(overflowAnchorWrites, 0, 'finishLazyHistory não escreve style.overflowAnchor');
    assert.equal(unobserved, HISTORY_LAZY_TAIL_BUBBLES, `as ${HISTORY_LAZY_TAIL_BUBBLES} bolhas da cauda saem do IntersectionObserver`);

    /* Depois da abertura (rolagem), formatLazyShell continua ancorando normalmente. */
    const scrolled = formatLazyShell(/** @type {any} */ (fakeChildren[10]));
    assert.equal(scrolled, true);
    assert.ok(rectCalls > 0, 'formatLazyShell sob demanda mede a âncora');
    assert.ok(overflowAnchorWrites > 0, 'formatLazyShell sob demanda protege overflowAnchor');
    cancelLazyHistory();
  } finally {
    documento.querySelector = origQuerySelector;
    globalThis.IntersectionObserver = origIO;
    globalThis.requestAnimationFrame = origRaf;
    globalThis.cancelAnimationFrame = origCancelRaf;
  }
});

test('identidadeHistorico mantém SHA-256 idêntico sem passar replacer ao JSON.stringify', async () => {
  const withProtoA = JSON.parse('{"__proto__":{"z":1,"a":2},"10":"dez","2":"dois","b":1,"a":2}');
  const withProtoB = JSON.parse('{"a":2,"b":1,"2":"dois","10":"dez","__proto__":{"a":2,"z":1}}');
  const data = {
    session: 'opencode-11111111-1111-4111-8111-000000000001.json',
    messages: [
      {role: 'user', timestamp: 1000, content: [{type: 'text', text: 'Olá $x^2$'}]},
      {
        role: 'assistant',
        createdAt: '2026-01-01T00:00:00.000Z',
        content: [
          {type: 'thinking', thinking: 'Passo 1'},
          {type: 'toolCall', id: 't1', name: 'mesa_ler_pdf', arguments: withProtoA, result: 'ok', endedAt: 1500},
          {type: 'custom', z: 9, a: {toJSON: () => ({y: 2, x: 1})}},
          {type: 'text', text: 'Resposta'},
        ],
        details: {z: [1, {b: true, a: false}], a: new Date('2026-01-02T03:04:05.000Z')},
      },
      {role: 'toolResult', toolCallId: 't1', isError: false, content: [{type: 'text', text: 'resultado'}]},
    ],
    cards: [{id: 'c2', createdAt: 20, z: 1, a: 2}, {id: 'c1', createdAt: 10, b: 3, a: 4}],
  };
  const dataReordered = {
    ...data,
    messages: [
      data.messages[0],
      {
        ...data.messages[1],
        content: [
          data.messages[1].content[0],
          {type: 'toolCall', id: 't1', name: 'mesa_ler_pdf', arguments: withProtoB, result: 'ok', endedAt: 1500},
          {type: 'custom', a: {toJSON: () => ({x: 1, y: 2})}, z: 9},
          data.messages[1].content[3],
        ],
        details: {a: new Date('2026-01-02T03:04:05.000Z'), z: [1, {a: false, b: true}]},
      },
      data.messages[2],
    ],
    cards: [{a: 4, b: 3, createdAt: 10, id: 'c1'}, {a: 2, z: 1, createdAt: 20, id: 'c2'}],
  };

  const esperado = await identidadeHistoricoRef(data);

  let stringifyReplacers = 0;
  const origStringify = JSON.stringify;
  JSON.stringify = /** @type {any} */ ((/** @type {any} */ val, /** @type {any} */ rep, /** @type {any} */ sp) => {
    if (typeof rep === 'function') stringifyReplacers += 1;
    return origStringify(val, rep, sp);
  });
  let obtidoA, obtidoB;
  try {
    obtidoA = await identidadeHistorico(data);
    obtidoB = await identidadeHistorico(dataReordered);
  } finally {
    JSON.stringify = origStringify;
  }

  assert.equal(obtidoA, esperado);
  assert.equal(obtidoB, esperado);
  assert.equal(stringifyReplacers, 0, 'JSON.stringify roda no caminho nativo sem função replacer');
});

test('toolKind memoiza a chamada ao núcleo Bend mantendo a classificação idêntica', () => {
  const nome = 'mesa_ler_pdf_teste_cache_unico';
  const orig = worklogCore.toolKind;
  let coreCalls = 0;
  worklogCore.toolKind = (/** @type {string} */ n) => {
    coreCalls += 1;
    return orig(n);
  };
  try {
    const first = toolKind(nome);
    for (let i = 0; i < 499; i += 1) {
      assert.equal(toolKind(nome), first);
    }
    assert.equal(coreCalls, 1, '500 chamadas para o mesmo nome consultam o núcleo Bend uma única vez');
  } finally {
    worklogCore.toolKind = orig;
  }
});

test('markLatestAnswer procura de trás para frente e para na última resposta com .msg-review', () => {
  const box = documento.querySelector('#messages');
  box.replaceChildren();
  let reviewQueries = 0;
  const bubbles = [];
  for (let i = 0; i < 200; i += 1) {
    const el = documento.createElement('div');
    el.className = 'message assistant';
    if (i < 198) {
      const btn = documento.createElement('button');
      btn.className = 'msg-review';
      el.append(btn);
    }
    const origQs = el.querySelector.bind(el);
    el.querySelector = (/** @type {string} */ sel) => {
      if (sel === '.msg-review') reviewQueries += 1;
      return origQs(sel);
    };
    box.append(el);
    bubbles.push(el);
  }
  const origBoxQsa = box.querySelectorAll.bind(box);
  box.querySelectorAll = (/** @type {string} */ sel) => (sel === '.message:not(.user)'
    ? bubbles.filter((el) => !el.classList.contains('user'))
    : origBoxQsa(sel));
  try {
    markLatestAnswer();
    assert.equal(reviewQueries, 3, 'varre só os 2 sem .msg-review no fim + a última resposta válida');
    assert.equal(bubbles[197].getAttribute('data-latest-answer'), '');
    assert.equal(bubbles[198].getAttribute('data-latest-answer'), null);
  } finally {
    box.querySelectorAll = origBoxQsa;
    box.replaceChildren();
  }
});

test('displayUserText, attachedPdfs e attachedNotebooks preservam textos comuns e todos os blocos especiais', () => {
  assert.equal(displayUserText('Pergunta comum sem colchetes'), 'Pergunta comum sem colchetes');
  assert.equal(displayUserText('Pergunta\n\n[Contexto da Mesa]\ncurso: Cálculo'), 'Pergunta');
  assert.equal(displayUserText('[Só imagem]\nResponda.'), '');
  assert.deepEqual(attachedPdfs('Sem anexo'), []);
  assert.deepEqual(attachedPdfs('[PDFs anexados a esta mensagem]\n  · Lista.pdf (12 páginas) — /curso/Lista.pdf'), [{name: 'Lista.pdf', pages: 12, path: '/curso/Lista.pdf'}]);
  assert.deepEqual(attachedNotebooks('Sem caderno'), []);
  assert.deepEqual(attachedNotebooks('[Cadernos anexados à mensagem]\n- caderno “Cálculo”, pág. 3, arquivo /c/a.xopp (releia com ler_caderno)'), [{nome: 'Cálculo', pagina: 3, caminho: '/c/a.xopp'}]);
});
