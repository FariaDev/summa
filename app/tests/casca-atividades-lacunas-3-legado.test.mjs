// @ts-check
/* Lacunas 3 — loja única no lugar (1.5.3 `desk/activity-store.cjs:169-184,
   291-306,338-347,363-394,471-503,546-567`): a conversa antiga chega como
   token `legado:<rel>` e a loja o traduz para `<casca>/<rel>` antes de
   calcular a identidade portátil (`rel:<rel>`). A lista, a leitura, o estado
   e a revisão usam a mesma pasta original `activities/<hash(rel:…)>/` — sem
   cópia, sem fusão de listas e sem `activities.json`. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosCartaoAtividades, normalizarSpecAtividade, sha256HexTexto} from '../casca-real/cartao-atividades-shim.mjs';
import {montarAtividadesLegadas} from '../casca-real/leitor-legado.mjs';
import {criarLojaAtividadesFake, pastaDaConversa} from './apoio-loja-atividades-fake.mjs';

const SPEC_A = {
  title: 'Contador legado', objective: 'Revisar o contador', alternativeMarkdown: 'some',
  html: '<p>legado A</p>', css: '', js: '',
};
const SPEC_B = {
  title: 'Segunda legada', objective: 'Ir do segundo ao primeiro', alternativeMarkdown: 'outra',
  html: '<p>legado B</p>', css: '', js: '',
};
const SPEC_CONFLITO_LEGADO = {
  title: 'Conflito legado', objective: 'Versão legada', alternativeMarkdown: 'legado',
  html: '<p>legado conflito</p>', css: '', js: '',
};
const SPEC_CONFLITO_LOJA = {
  title: 'Conflito loja', objective: 'Versão da loja', alternativeMarkdown: 'loja',
  html: '<p>loja conflito</p>', css: '', js: '',
};

const hashDe = (spec) => 'sha256:' + sha256HexTexto(JSON.stringify(normalizarSpecAtividade(spec)));
const DIR_CA = '/tmp/casca-atividades-legado-lugar';
const REL_CONVERSA = 'conversations/claude-11111111-1111-4111-8111-111111111111.json';
const CONVERSA = `legado:${REL_CONVERSA}`;
const CONVERSA_ABS = `${DIR_CA}/${REL_CONVERSA}`;
const PASTA_LEGADA = pastaDaConversa(CONVERSA_ABS, DIR_CA);
const PASTA_CORROMPIDA = 'c'.repeat(24);

/** Loja sintética no layout da 1.5.3 na pasta original da conversa. */
function legadoSintetico() {
  const specA = normalizarSpecAtividade(SPEC_A);
  const specB = normalizarSpecAtividade(SPEC_B);
  const specConflito = normalizarSpecAtividade(SPEC_CONFLITO_LEGADO);
  const hashA = hashDe(SPEC_A);
  const hashB = hashDe(SPEC_B);
  const hashConflito = hashDe(SPEC_CONFLITO_LEGADO);
  const itemA = {
    id: 'act-legado1', version: 1, hash: hashA, conversationId: CONVERSA_ABS,
    generation: 1, toolCallId: 'call-legado1', callRef: 'ref-legado1', kind: 'activity',
    title: SPEC_A.title, objective: SPEC_A.objective, createdAt: 200, bytes: 77, katex: false,
    heights: [[320, 400], [720, 380]],
  };
  const itemB = {
    id: 'act-legado2', version: 1, hash: hashB, conversationId: CONVERSA_ABS,
    generation: 1, toolCallId: 'call-legado2', callRef: 'ref-legado2', kind: 'activity',
    title: SPEC_B.title, objective: SPEC_B.objective, createdAt: 100, bytes: 55, katex: false,
  };
  const itemConflito = {
    id: 'act-conflito1', version: 1, hash: hashConflito, conversationId: CONVERSA_ABS,
    generation: 1, toolCallId: 'call-conflito', callRef: 'ref-conflito', kind: 'activity',
    title: SPEC_CONFLITO_LEGADO.title, objective: SPEC_CONFLITO_LEGADO.objective,
    createdAt: 150, bytes: 88, katex: false,
  };
  const itemQuebrado = {
    id: 'act-quebrado1', version: 1, hash: 'sha256:' + 'e'.repeat(64), conversationId: CONVERSA_ABS,
    generation: 1, toolCallId: 'call-quebrado', callRef: '', kind: 'activity',
    title: 'Sem doc', objective: 'Arquivo ilegível', createdAt: 50, bytes: 10, katex: false,
  };
  const mapa = new Map([
    [`activities/${PASTA_LEGADA}/index.json`, JSON.stringify({
      schema: 1, conversationId: CONVERSA_ABS, portableId: `rel:${REL_CONVERSA}`,
      items: [itemB, itemA, itemConflito, itemQuebrado],
    })],
    [`activities/${PASTA_LEGADA}/docs/act-legado1-v1.json`, JSON.stringify({schema: 1, hash: hashA, spec: specA})],
    [`activities/${PASTA_LEGADA}/docs/act-legado2-v1.json`, JSON.stringify({schema: 1, hash: hashB, spec: specB})],
    [`activities/${PASTA_LEGADA}/docs/act-conflito1-v1.json`, JSON.stringify({schema: 1, hash: hashConflito, spec: specConflito})],
    [`activities/${PASTA_LEGADA}/docs/act-quebrado1-v1.json`, '{isto não é json'],
    [`activities/${PASTA_LEGADA}/state.json`, JSON.stringify({schema: 1, items: {
      [`act-legado1@1@${hashA}`]: {state: {values: {passo: 2}, attempt: null}, updatedAt: 222},
      [`act-legado2@1@${hashB}`]: {state: {values: {passo: 7}, attempt: null}, updatedAt: 111},
    }})],
    [`activities/${PASTA_CORROMPIDA}/index.json`, '{índice ilegível'],
  ]);
  return {mapa, hashes: {a: hashA, b: hashB, conflito: hashConflito}};
}

/** Fake em disco com a loja legada já semeada na pasta original. */
function lojaLegada(legado = legadoSintetico()) {
  const loja = criarLojaAtividadesFake({runtime: DIR_CA});
  for (const [rel, texto] of legado.mapa) loja.arquivos.set(rel, texto);
  return loja;
}

function pastasDeAtividade(loja) {
  return [...new Set([...loja.arquivos.keys()]
    .filter((chave) => chave.startsWith('activities/'))
    .map((chave) => chave.split('/')[1]))].sort();
}

function criarMundoLegado({idioma = 'pt-BR', loja = lojaLegada(), legado = legadoSintetico()} = {}) {
  const estudo = new Map();
  const documentos = new Map();
  const escritos = [];
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    if (comando === 'casca_atividade_doc_gravar') {
      documentos.set(`${args.id}-v${args.versao}`, args.html);
      return null;
    }
    if (comando && comando.startsWith('casca_atividade_loja_')) {
      if (comando.startsWith('casca_atividade_loja_gravar_')) escritos.push({comando, pasta: args.pasta});
      return loja.invoke(comando, args);
    }
    return null;
  };
  const cartao = criarMetodosCartaoAtividades({
    invoke, nucleos, ajudantes,
    sessaoAtual: () => ({sessionId: CONVERSA, conversationId: CONVERSA}),
    cursoAtual: () => ({id: 'curso-b1'}),
    temaAtual: () => 'light',
    idiomaAtividade: () => idioma,
    diretorioCasca: () => DIR_CA,
    montarCorpoPeca: (/** @type {any} */ definicao) => `<div id="mesa-activity-root">${definicao.titulo}</div>`,
    cssRoteiroPeca: () => '',
    agora: () => 1000,
  });
  return {
    cartao, loja, estudo, documentos, escritos, invoke, legado,
    escopo: () => cartao.capturarEscopoAtividade(),
    reiniciar: () => criarMundoLegado({idioma, loja, legado}),
  };
}

test('legado: montarAtividadesLegadas pula arquivo ilegível sem perder os itens legíveis', () => {
  const legado = legadoSintetico();
  const antes = new Map(legado.mapa);
  const {items, states} = montarAtividadesLegadas(legado.mapa);
  assert.deepEqual(items.map((item) => item.id).sort(), ['act-conflito1', 'act-legado1', 'act-legado2'],
    'índice corrompido e doc ilegível ficam no disco, fora da lista; os demais itens seguem');
  assert.deepEqual(legado.mapa, antes, 'nenhum arquivo legado foi alterado pela leitura');
  assert.deepEqual(states[`act-legado1@1@${legado.hashes.a}`].state, {values: {passo: 2}, attempt: null});
  assert.equal(states[`act-legado1@1@${legado.hashes.a}`].updatedAt, 222);
  assert.equal(states[`act-legado1@1@${legado.hashes.a}`].values.passo, 2);
  const itemA = items.find((item) => item.id === 'act-legado1');
  assert.deepEqual(itemA.heights, [[320, 400], [720, 380]], 'heights do índice preservados');
  assert.equal(itemA.callRef, 'ref-legado1', 'callRef do índice preservado');
});

test('legado: lista usa a loja única da pasta original, ordena createdAt desc e preserva metadados da 1.5.3', async () => {
  const mundo = criarMundoLegado();
  const lista = await mundo.cartao.metodos.activityList();
  assert.deepEqual(lista.items.map((/** @type {any} */ item) => item.id),
    ['act-legado1', 'act-conflito1', 'act-legado2', 'act-quebrado1'],
    'store.list 1.5.3 ordena por createdAt desc direto do índice da pasta original (activity-store.cjs:427-433)');
  const itemA = lista.items.find((/** @type {any} */ item) => item.id === 'act-legado1');
  assert.deepEqual(itemA.heights, [[320, 400], [720, 380]], 'heights preservados na lista (activity-frame.mjs:355)');
  assert.equal(itemA.callRef, 'ref-legado1', 'callRef preservado como no índice da 1.5.3');
  assert.equal(itemA.conversationId, CONVERSA_ABS, 'item da loja da 1.5.3 guarda o caminho da sessão');
  assert.equal('spec' in itemA, false, 'item de lista não carrega spec (activity-store.cjs:427-433)');
  assert.equal('courseId' in itemA, false, 'item da 1.5.3 não tem courseId');
  assert.equal(itemA.scopeRef, lista.items[0].scopeRef, 'scopeRef é do host em todos os itens');

  const escopo = await mundo.escopo();
  const lida = await mundo.cartao.metodos.activityRead({id: 'act-legado1', version: 1, scopeRef: escopo.scopeRef});
  assert.equal(lida.item.conversationId, CONVERSA_ABS);
  assert.equal(lida.item.callRef, 'ref-legado1');
  assert.deepEqual(lida.item.heights, [[320, 400], [720, 380]]);
  assert.deepEqual(lida.spec, normalizarSpecAtividade(SPEC_A));

  await assert.rejects(
    mundo.cartao.metodos.activityRead({id: 'act-quebrado1', version: 1, scopeRef: escopo.scopeRef}),
    (/** @type {any} */ erro) => erro instanceof Error && erro.code === 'CORRUPT'
      && erro.message.includes('act-quebrado1-v1.json'),
    'listar não lê docs (o item do índice aparece); ler o doc ilegível vira CORRUPT corruptFile (activity-store.cjs:257-263,437-446)',
  );

  const estado = await mundo.cartao.metodos.activityStateGet({
    id: 'act-legado1', version: 1, hash: legadoSintetico().hashes.a, scopeRef: escopo.scopeRef,
  });
  assert.deepEqual(estado.state, {values: {passo: 2}, attempt: null});
  assert.equal(estado.updatedAt, 222);
  assert.equal('courseId' in estado.item, false, 'store.stateGet 1.5.3 devolve item do índice sem courseId');
  assert.equal('scopeRef' in estado.item, false, 'store.stateGet 1.5.3 não põe scopeRef no item');
});

test('legado: stateGet exige hash string igual ao item (STALE) como o store fiel', async () => {
  const mundo = criarMundoLegado();
  const escopo = await mundo.escopo();
  const stale = 'versão da atividade mudou; reabra antes de salvar.';
  await assert.rejects(
    mundo.cartao.metodos.activityStateGet({id: 'act-legado1', version: 1, scopeRef: escopo.scopeRef}),
    (/** @type {any} */ erro) => erro instanceof Error && erro.code === 'STALE' && erro.message === stale,
    'hash ausente é STALE (activity-store.cjs:533-535)',
  );
  await assert.rejects(
    mundo.cartao.metodos.activityStateGet({
      id: 'act-legado1', version: 1, hash: 'sha256:' + '0'.repeat(64), scopeRef: escopo.scopeRef,
    }),
    (/** @type {any} */ erro) => erro instanceof Error && erro.code === 'STALE' && erro.message === stale,
    'hash diferente é STALE (activity-store.cjs:533-535)',
  );
});

test('legado: stateSave grava state.json na pasta original, preserva os demais arquivos e não cria pasta nova', async () => {
  const legado = legadoSintetico();
  const loja = lojaLegada(legado);
  const antes = new Map(loja.arquivos);
  const pastasAntes = pastasDeAtividade(loja);
  const mundo = criarMundoLegado({loja, legado});
  const escopo = await mundo.escopo();
  const salvo = await mundo.cartao.metodos.activityStateSave({
    id: 'act-legado1', version: 1, hash: legado.hashes.a, scopeRef: escopo.scopeRef,
    state: {values: {passo: 9, entradas: {alvo: '40'}}, attempt: null},
  });
  assert.deepEqual(salvo, {saved: true, updatedAt: 1000},
    'stateSave da 1.5.3 grava state.json e devolve {saved:true, updatedAt} (activity-store.cjs:546-568)');
  assert.deepEqual(pastasDeAtividade(loja), pastasAntes, 'nenhuma pasta nova em activities/');
  assert.deepEqual([...loja.arquivos.keys()].sort(), [...antes.keys()].sort(),
    'stateSave só regrava o state.json existente da pasta original');
  for (const [rel, texto] of antes) {
    if (rel === `activities/${PASTA_LEGADA}/state.json`) continue;
    assert.equal(loja.arquivos.get(rel), texto, `${rel} preservado byte a byte`);
  }
  assert.equal(mundo.estudo.has('activities.json'), false);
  assert.equal(mundo.escritos.some((/** @type {any} */ escrito) => escrito.pasta !== PASTA_LEGADA), false,
    'toda gravação vai para a pasta original');
  const arquivoEstado = JSON.parse(String(loja.arquivos.get(`activities/${PASTA_LEGADA}/state.json`)));
  assert.deepEqual(arquivoEstado.items[`act-legado1@1@${legado.hashes.a}`], {
    state: {values: {passo: 9, entradas: {alvo: '40'}}, attempt: null}, updatedAt: 1000,
  });
  assert.deepEqual(arquivoEstado.items[`act-legado2@1@${legado.hashes.b}`],
    {state: {values: {passo: 7}, attempt: null}, updatedAt: 111}, 'estado dos outros itens preservado');

  const lido = await mundo.cartao.metodos.activityStateGet({
    id: 'act-legado1', version: 1, hash: legado.hashes.a, scopeRef: escopo.scopeRef,
  });
  assert.deepEqual(lido.state, {values: {passo: 9, entradas: {alvo: '40'}}, attempt: null});
  assert.equal(lido.updatedAt, 1000);

  const reaberto = mundo.reiniciar();
  const lista = await reaberto.cartao.metodos.activityList();
  assert.deepEqual(lista.items.map((/** @type {any} */ item) => item.id),
    ['act-legado1', 'act-conflito1', 'act-legado2', 'act-quebrado1'],
    'reabrir a loja lê o mesmo índice da pasta original');
  const escopoReaberto = await reaberto.escopo();
  const estadoReaberto = await reaberto.cartao.metodos.activityStateGet({
    id: 'act-legado1', version: 1, hash: legado.hashes.a, scopeRef: escopoReaberto.scopeRef,
  });
  assert.deepEqual(estadoReaberto.state, {values: {passo: 9, entradas: {alvo: '40'}}, attempt: null},
    'estado persiste no state.json da pasta original (activity-store.cjs:546-567)');
});

test('legado: pasta canônica da sessão vence a chave antiga sem fundir listas e não toca na outra pasta', async () => {
  const hashLojaConflito = hashDe(SPEC_CONFLITO_LOJA);
  const hashLegadoConflito = hashDe(SPEC_CONFLITO_LEGADO);
  const PASTA_CHAVE_ANTIGA = sha256HexTexto(CONVERSA_ABS).slice(0, 24);
  assert.notEqual(PASTA_CHAVE_ANTIGA, PASTA_LEGADA);
  const itemLoja = {
    id: 'act-conflito1', version: 1, hash: hashLojaConflito, conversationId: CONVERSA_ABS,
    generation: 1, toolCallId: 'call-conflito-loja', callRef: 'ref-conflito-loja', kind: 'activity',
    title: SPEC_CONFLITO_LOJA.title, objective: SPEC_CONFLITO_LOJA.objective,
    createdAt: 150, bytes: 99, katex: false,
  };
  const itemLegado = {
    id: 'act-conflito1', version: 1, hash: hashLegadoConflito, conversationId: CONVERSA_ABS,
    generation: 1, toolCallId: 'call-conflito', kind: 'activity',
    title: SPEC_CONFLITO_LEGADO.title, objective: SPEC_CONFLITO_LEGADO.objective,
    createdAt: 150, bytes: 88, katex: false,
  };
  const itemQuebrado = {
    id: 'act-quebrado1', version: 1, hash: 'sha256:' + 'e'.repeat(64), conversationId: CONVERSA_ABS,
    generation: 1, toolCallId: 'call-quebrado', kind: 'activity',
    title: 'Sem doc', objective: 'Arquivo ilegível', createdAt: 50, bytes: 10, katex: false,
  };
  const loja = criarLojaAtividadesFake({runtime: DIR_CA});
  loja.arquivos.set(`activities/${PASTA_LEGADA}/index.json`, JSON.stringify({
    schema: 1, conversationId: CONVERSA_ABS, portableId: `rel:${REL_CONVERSA}`, items: [itemLoja],
  }));
  loja.arquivos.set(`activities/${PASTA_LEGADA}/docs/act-conflito1-v1.json`,
    JSON.stringify({schema: 1, hash: hashLojaConflito, spec: normalizarSpecAtividade(SPEC_CONFLITO_LOJA)}));
  loja.arquivos.set(`activities/${PASTA_CHAVE_ANTIGA}/index.json`, JSON.stringify({
    schema: 1, conversationId: CONVERSA_ABS, items: [itemLegado, itemQuebrado],
  }));
  loja.arquivos.set(`activities/${PASTA_CHAVE_ANTIGA}/docs/act-conflito1-v1.json`,
    JSON.stringify({schema: 1, hash: hashLegadoConflito, spec: normalizarSpecAtividade(SPEC_CONFLITO_LEGADO)}));
  loja.arquivos.set(`activities/${PASTA_CHAVE_ANTIGA}/docs/act-quebrado1-v1.json`, '{isto não é json');
  const antigaAntes = new Map([...loja.arquivos].filter(([rel]) => rel.includes(`/${PASTA_CHAVE_ANTIGA}/`)));

  const mundo = criarMundoLegado({loja});
  const escopo = await mundo.escopo();
  const lista = await mundo.cartao.metodos.activityList();
  assert.deepEqual(lista.items.map((/** @type {any} */ item) => item.id), ['act-conflito1'],
    'locateDir acha a canônica primeiro; a pasta da chave antiga não é fundida (activity-store.cjs:374-385)');
  const conflito = lista.items[0];
  assert.equal(conflito.hash, hashLojaConflito, 'o item servido é o da canônica');
  assert.equal(conflito.title, SPEC_CONFLITO_LOJA.title);
  assert.equal(lista.items.some((/** @type {any} */ item) => item.id === 'act-quebrado1'), false,
    'índice de outra pasta não entra na lista');

  const lida = await mundo.cartao.metodos.activityRead({id: 'act-conflito1', version: 1, scopeRef: escopo.scopeRef});
  assert.equal(lida.spec.title, SPEC_CONFLITO_LOJA.title, 'leitura vem da canônica');
  await assert.rejects(
    mundo.cartao.metodos.activityStateSave({
      id: 'act-conflito1', version: 1, hash: hashLegadoConflito, scopeRef: escopo.scopeRef,
      state: {values: {passo: 1}, attempt: null},
    }),
    (/** @type {any} */ erro) => erro instanceof Error && erro.code === 'STALE',
    'hash do item da outra pasta é STALE (activity-store.cjs:556-558)',
  );
  const salvo = await mundo.cartao.metodos.activityStateSave({
    id: 'act-conflito1', version: 1, hash: hashLojaConflito, scopeRef: escopo.scopeRef,
    state: {values: {passo: 3}, attempt: null},
  });
  assert.deepEqual(salvo, {saved: true, updatedAt: 1000});
  assert.ok(loja.arquivos.has(`activities/${PASTA_LEGADA}/state.json`));
  assert.equal(loja.arquivos.has(`activities/${PASTA_CHAVE_ANTIGA}/state.json`), false);
  for (const [rel, texto] of antigaAntes) {
    assert.equal(loja.arquivos.get(rel), texto, `pasta da chave antiga intacta: ${rel}`);
  }
});

test('legado: revisão por activityId publica a nova versão na pasta original sem criar pasta nova', async () => {
  const legado = legadoSintetico();
  const loja = lojaLegada(legado);
  const antes = new Map(loja.arquivos);
  const pastasAntes = pastasDeAtividade(loja);
  const mundo = criarMundoLegado({loja, legado});
  const escopo = await mundo.escopo();
  const revisada = await mundo.cartao.publicarAtividadeDaPonte({
    scopeRef: escopo.scopeRef,
    spec: {...SPEC_A, title: 'Contador revisado', activityId: 'act-legado1'},
    toolCallId: 'call-revisao-legado',
  });
  assert.equal(revisada.id, 'act-legado1');
  assert.equal(revisada.version, 2, 'revisão da 1.5.3 cria v2 no mesmo id (activity-store.cjs:476-498)');
  assert.equal(revisada.title, 'Contador revisado');
  assert.equal(revisada.conversationId, CONVERSA_ABS);
  assert.deepEqual(pastasDeAtividade(loja), pastasAntes, 'revisão não cria nenhuma pasta nova em activities/');
  assert.equal(loja.arquivos.has(`activities/${PASTA_LEGADA}/docs/act-legado1-v2.json`), true,
    'doc v2 vai para docs/ da pasta original');
  const docV2 = loja.doc(CONVERSA_ABS, 'act-legado1', 2, DIR_CA);
  assert.equal(docV2.spec.title, 'Contador revisado');
  for (const [rel, texto] of antes) {
    if (rel === `activities/${PASTA_LEGADA}/index.json`) continue;
    assert.equal(loja.arquivos.get(rel), texto, `${rel} preservado byte a byte na revisão`);
  }
  const index = JSON.parse(String(loja.arquivos.get(`activities/${PASTA_LEGADA}/index.json`)));
  assert.equal(index.conversationId, CONVERSA_ABS);
  assert.equal(index.portableId, `rel:${REL_CONVERSA}`);
  assert.deepEqual(index.items.map((/** @type {any} */ item) => `${item.id}@v${item.version}`),
    ['act-legado2@v1', 'act-legado1@v1', 'act-conflito1@v1', 'act-quebrado1@v1', 'act-legado1@v2']);

  const lista = await mundo.cartao.metodos.activityList();
  assert.deepEqual(lista.items.map((/** @type {any} */ item) => `${item.id}@v${item.version}`),
    ['act-legado1@v2', 'act-legado1@v1', 'act-conflito1@v1', 'act-legado2@v1', 'act-quebrado1@v1'],
    'store.list da loja única ordena v2 e v1 por createdAt desc (activity-store.cjs:427-433)');

  const estadoV1 = await mundo.cartao.metodos.activityStateGet({
    id: 'act-legado1', version: 1, hash: legado.hashes.a, scopeRef: escopo.scopeRef,
  });
  assert.deepEqual(estadoV1.state, {values: {passo: 2}, attempt: null},
    'estado da v1 preservado na pasta original (activity-store.cjs:541-542)');
});
