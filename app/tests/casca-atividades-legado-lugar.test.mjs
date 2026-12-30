// @ts-check
/* Atividades da conversa legada na pasta original, como a 1.5.3
   (`desk/activity-store.cjs:169-184,291-306,338-347,363-394,471-503,546-567`):
   token `legado:<rel>` vira `<casca>/<rel>` antes da identidade portátil;
   índice sem `portableId` de outro computador (POSIX e Windows) e pasta com
   `legacyKey` são achados; `portableId` `id:<uuid>` não aparece para sessão
   por caminho; pasta `id:legado:` antiga fica intacta; nada é gravado ao
   abrir/listar/ler/pegar estado. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosCartaoAtividades, normalizarSpecAtividade, sha256HexTexto} from '../casca-real/cartao-atividades-shim.mjs';
import {criarLojaAtividadesFake, pastaDaConversa} from './apoio-loja-atividades-fake.mjs';

const SPEC_A = {
  title: 'Contador legado', objective: 'Revisar o contador', alternativeMarkdown: 'some',
  html: '<p>legado A</p>', css: '', js: '',
};
const SPEC_B = {
  title: 'Revisão nova', objective: 'Publicar na mesma pasta', alternativeMarkdown: 'nova',
  html: '<p>nova</p>', css: '', js: '',
};
const HASH_A = 'sha256:' + sha256HexTexto(JSON.stringify(normalizarSpecAtividade(SPEC_A)));
const HASH_B = 'sha256:' + sha256HexTexto(JSON.stringify(normalizarSpecAtividade(SPEC_B)));

/** @param {Record<string, any>} [extra] */
function itemLegado(extra = {}) {
  return {
    id: 'act-legado1', version: 1, hash: HASH_A,
    generation: 1, toolCallId: 'call-legado1', callRef: 'ref-legado1', kind: 'activity',
    title: SPEC_A.title, objective: SPEC_A.objective, createdAt: 200, bytes: 77, katex: false,
    ...extra,
  };
}

function retrato(loja) {
  return [...loja.arquivos.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

function pastasDeAtividade(loja) {
  return [...new Set([...loja.arquivos.keys()]
    .filter((chave) => chave.startsWith('activities/'))
    .map((chave) => chave.split('/')[1]))].sort();
}

/**
 * @param {{dir: string, rel: string, loja: any, conversa?: () => string}} opcoes
 */
function criarMundo({dir, rel, loja, conversa}) {
  const token = `legado:${rel}`;
  const abs = `${dir}/${rel}`;
  const sessao = conversa || (() => token);
  const documentos = new Map();
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    if (comando === 'casca_atividade_doc_gravar') {
      documentos.set(`${args.id}-v${args.versao}`, args.html);
      return null;
    }
    if (comando && comando.startsWith('casca_atividade_loja_')) return loja.invoke(comando, args);
    return null;
  };
  const cartao = criarMetodosCartaoAtividades({
    invoke, nucleos, ajudantes,
    sessaoAtual: () => ({sessionId: sessao(), conversationId: sessao()}),
    cursoAtual: () => ({id: 'curso-b1'}),
    temaAtual: () => 'light',
    idiomaAtividade: () => 'pt-BR',
    diretorioCasca: () => dir,
    montarCorpoPeca: (/** @type {any} */ definicao) => `<div id="mesa-activity-root">${definicao.titulo}</div>`,
    cssRoteiroPeca: () => '',
    agora: () => 1000,
  });
  return {cartao, loja, documentos, token, abs, escopo: () => cartao.capturarEscopoAtividade()};
}

/** Semeia índice + doc de um item na pasta indicada. */
function semearPasta(loja, pasta, {index, docs = [], state}) {
  if (index !== undefined) loja.arquivos.set(`activities/${pasta}/index.json`, JSON.stringify(index));
  for (const {id, version, hash, spec} of docs) {
    loja.arquivos.set(`activities/${pasta}/docs/${id}-v${version}.json`,
      JSON.stringify({schema: 1, hash, spec: normalizarSpecAtividade(spec)}));
  }
  if (state !== undefined) loja.arquivos.set(`activities/${pasta}/state.json`, JSON.stringify(state));
}

test('lugar: portableId rel: em pasta fora da canônica é achado pela varredura; ler/listar/estado não gravam e salvar grava ali', async () => {
  const DIR = '/tmp/casca-legado-lugar-varredura';
  const REL = 'conversations/claude-21111111-1111-4111-8111-111111111111.json';
  const pasta = 'd'.repeat(24);
  const loja = criarLojaAtividadesFake({runtime: DIR});
  semearPasta(loja, pasta, {
    index: {
      schema: 1, conversationId: `/outro/computador/Summa/${REL}`, portableId: `rel:${REL}`,
      items: [itemLegado({conversationId: `${DIR}/${REL}`})],
    },
    docs: [{id: 'act-legado1', version: 1, hash: HASH_A, spec: SPEC_A}],
  });
  const antes = retrato(loja);
  const mundo = criarMundo({dir: DIR, rel: REL, loja});
  const escopo = await mundo.escopo();
  const lista = await mundo.cartao.metodos.activityList();
  assert.deepEqual(lista.items.map((/** @type {any} */ item) => item.id), ['act-legado1'],
    'locateDir encontra por portableId rel: na varredura limitada (activity-store.cjs:387-392)');
  assert.equal(lista.items[0].conversationId, `${DIR}/${REL}`);
  const lida = await mundo.cartao.metodos.activityRead({id: 'act-legado1', version: 1, scopeRef: escopo.scopeRef});
  assert.deepEqual(lida.spec, normalizarSpecAtividade(SPEC_A));
  const estado = await mundo.cartao.metodos.activityStateGet({
    id: 'act-legado1', version: 1, hash: HASH_A, scopeRef: escopo.scopeRef,
  });
  assert.equal(estado.state, null);
  assert.equal(estado.updatedAt, 0);
  assert.deepEqual(retrato(loja), antes, 'abrir/listar/ler/stateGet não gravam nada em activities/');

  const salvo = await mundo.cartao.metodos.activityStateSave({
    id: 'act-legado1', version: 1, hash: HASH_A, scopeRef: escopo.scopeRef,
    state: {values: {passo: 4}, attempt: null},
  });
  assert.deepEqual(salvo, {saved: true, updatedAt: 1000});
  assert.deepEqual(pastasDeAtividade(loja), [pasta], 'stateSave grava na pasta achada, sem criar pasta nova');
  assert.deepEqual(JSON.parse(String(loja.arquivos.get(`activities/${pasta}/state.json`))), {
    schema: 1, items: {[`act-legado1@1@${HASH_A}`]: {state: {values: {passo: 4}, attempt: null}, updatedAt: 1000}},
  });
});

test('lugar: índice sem portableId com conversationId absoluto POSIX de outro computador acha a pasta original', async () => {
  const DIR = '/tmp/casca-legado-lugar-posix';
  const REL = 'conversations/claude-31111111-1111-4111-8111-111111111111.json';
  const pasta = 'e'.repeat(24);
  const conversaAntiga = `/Users/outra-pessoa/Summa Nativo/${REL}`;
  const loja = criarLojaAtividadesFake({runtime: DIR});
  semearPasta(loja, pasta, {
    index: {schema: 1, conversationId: conversaAntiga, items: [itemLegado({conversationId: conversaAntiga})]},
    docs: [{id: 'act-legado1', version: 1, hash: HASH_A, spec: SPEC_A}],
  });
  const antes = retrato(loja);
  const mundo = criarMundo({dir: DIR, rel: REL, loja});
  const escopo = await mundo.escopo();
  const lista = await mundo.cartao.metodos.activityList();
  assert.deepEqual(lista.items.map((/** @type {any} */ item) => item.id), ['act-legado1'],
    'matchesIndex aceita conversa de outro computador quando o caminho relativo coincide (activity-store.cjs:296-302)');
  const lida = await mundo.cartao.metodos.activityRead({id: 'act-legado1', version: 1, scopeRef: escopo.scopeRef});
  assert.equal(lida.spec.title, SPEC_A.title);
  assert.deepEqual(retrato(loja), antes, 'listar/ler não gravam');
  await mundo.cartao.metodos.activityStateSave({
    id: 'act-legado1', version: 1, hash: HASH_A, scopeRef: escopo.scopeRef,
    state: {values: {passo: 5}, attempt: null},
  });
  assert.deepEqual(pastasDeAtividade(loja), [pasta], 'estado vai para a pasta original achada, sem pasta nova');
  assert.ok(loja.arquivos.has(`activities/${pasta}/state.json`));
});

test('lugar: índice sem portableId com conversationId absoluto Windows (barra invertida) acha a pasta original', async () => {
  const DIR = '/tmp/casca-legado-lugar-windows';
  const REL = 'conversations/claude-41111111-1111-4111-8111-111111111111.json';
  const pasta = 'f'.repeat(24);
  const conversaWindows = `C:\\Users\\Outra\\AppData\\Roaming\\Summa Nativo\\${REL.replace(/\//g, '\\')}`;
  const loja = criarLojaAtividadesFake({runtime: DIR});
  semearPasta(loja, pasta, {
    index: {schema: 1, conversationId: conversaWindows, items: [itemLegado({conversationId: conversaWindows})]},
    docs: [{id: 'act-legado1', version: 1, hash: HASH_A, spec: SPEC_A}],
  });
  const mundo = criarMundo({dir: DIR, rel: REL, loja});
  const escopo = await mundo.escopo();
  const lista = await mundo.cartao.metodos.activityList();
  assert.deepEqual(lista.items.map((/** @type {any} */ item) => item.id), ['act-legado1'],
    'matchesIndex normaliza `\\` para `/` antes de comparar o relativo (activity-store.cjs:296-302)');
  await mundo.cartao.metodos.activityStateSave({
    id: 'act-legado1', version: 1, hash: HASH_A, scopeRef: escopo.scopeRef,
    state: {values: {passo: 6}, attempt: null},
  });
  assert.deepEqual(pastasDeAtividade(loja), [pasta], 'stateSave grava na pasta Windows achada, sem pasta nova');
});

test('lugar: pasta com a chave antiga (legacyKey) da conversa é achada e recebe estado/revisão', async () => {
  const DIR = '/tmp/casca-legado-lugar-legacykey';
  const REL = 'conversations/claude-51111111-1111-4111-8111-111111111111.json';
  const abs = `${DIR}/${REL}`;
  const pasta = sha256HexTexto(abs).slice(0, 24);
  const canonica = pastaDaConversa(abs, DIR);
  assert.notEqual(pasta, canonica);
  const loja = criarLojaAtividadesFake({runtime: DIR});
  semearPasta(loja, pasta, {
    index: {schema: 1, conversationId: abs, items: [itemLegado({conversationId: abs})]},
    docs: [{id: 'act-legado1', version: 1, hash: HASH_A, spec: SPEC_A}],
  });
  const mundo = criarMundo({dir: DIR, rel: REL, loja});
  const escopo = await mundo.escopo();
  const lista = await mundo.cartao.metodos.activityList();
  assert.deepEqual(lista.items.map((/** @type {any} */ item) => item.id), ['act-legado1'],
    'locateDir testa legacyKey(conversationId) antes da varredura (activity-store.cjs:379-385)');
  const lida = await mundo.cartao.metodos.activityRead({id: 'act-legado1', version: 1, scopeRef: escopo.scopeRef});
  assert.equal(lida.spec.title, SPEC_A.title);
  await mundo.cartao.metodos.activityStateSave({
    id: 'act-legado1', version: 1, hash: HASH_A, scopeRef: escopo.scopeRef,
    state: {values: {passo: 7}, attempt: null},
  });
  const revisada = await mundo.cartao.publicarAtividadeDaPonte({
    scopeRef: escopo.scopeRef,
    spec: {...SPEC_B, activityId: 'act-legado1'},
    toolCallId: 'call-revisao',
  });
  assert.equal(revisada.version, 2);
  assert.deepEqual(pastasDeAtividade(loja), [pasta], 'estado e revisão ficam na pasta da chave antiga');
  assert.ok(loja.arquivos.has(`activities/${pasta}/docs/act-legado1-v2.json`));
});

test('lugar: portableId id:<uuid> não aparece para sessão por caminho e publicar cria a canônica rel:', async () => {
  const DIR = '/tmp/casca-legado-lugar-iduuid';
  const REL = 'conversations/claude-61111111-1111-4111-8111-111111111111.json';
  const abs = `${DIR}/${REL}`;
  const UUID = '22222222-2222-4222-8222-222222222222';
  const pastaId = '1'.repeat(24);
  const loja = criarLojaAtividadesFake({runtime: DIR});
  semearPasta(loja, pastaId, {
    index: {schema: 1, conversationId: UUID, portableId: `id:${UUID}`, items: [itemLegado({conversationId: UUID})]},
    docs: [{id: 'act-legado1', version: 1, hash: HASH_A, spec: SPEC_A}],
  });
  const antes = retrato(loja);
  const mundo = criarMundo({dir: DIR, rel: REL, loja});
  const escopo = await mundo.escopo();
  const lista = await mundo.cartao.metodos.activityList();
  assert.deepEqual(lista.items, [],
    'matchesIndex com portableId string exige identity.key igual; id:<uuid> não casa com rel: (activity-store.cjs:293)');
  await assert.rejects(
    mundo.cartao.metodos.activityRead({id: 'act-legado1', version: 1, scopeRef: escopo.scopeRef}),
    (/** @type {any} */ erro) => erro instanceof Error && erro.code === 'MISSING',
  );
  await assert.rejects(
    mundo.cartao.metodos.activityStateGet({id: 'act-legado1', version: 1, hash: HASH_A, scopeRef: escopo.scopeRef}),
    (/** @type {any} */ erro) => erro instanceof Error && erro.code === 'MISSING',
  );
  await assert.rejects(
    mundo.cartao.metodos.activityStateSave({
      id: 'act-legado1', version: 1, hash: HASH_A, scopeRef: escopo.scopeRef,
      state: {values: {passo: 1}, attempt: null},
    }),
    (/** @type {any} */ erro) => erro instanceof Error && erro.code === 'MISSING',
  );
  assert.deepEqual(retrato(loja), antes, 'indice id:<uuid> fica byte a byte intacto após leituras e tentativas');

  const publicado = await mundo.cartao.publicarAtividadeDaPonte({
    scopeRef: escopo.scopeRef, spec: SPEC_B, toolCallId: 'call-novo',
  });
  const canonica = pastaDaConversa(abs, DIR);
  assert.equal(canonica, sha256HexTexto(`rel:${REL}`).slice(0, 24));
  assert.equal(publicado.conversationId, abs);
  assert.deepEqual(pastasDeAtividade(loja), [pastaId, canonica].sort(),
    'a publicação vai para a pasta canônica rel:, sem tocar na pasta id:<uuid>');
  assert.deepEqual(retrato(loja).filter(([chave]) => chave.includes(`/${pastaId}/`)), antes,
    'pasta portableId id:<uuid> preservada byte a byte');
  const listaDepois = await mundo.cartao.metodos.activityList();
  assert.deepEqual(listaDepois.items.map((/** @type {any} */ item) => item.id), [publicado.id]);
});

test('lugar: pasta id:legado: antiga não é migrada nem apagada e fica fora da loja da sessão', async () => {
  const DIR = '/tmp/casca-legado-lugar-idlegado';
  const REL = 'conversations/claude-71111111-1111-4111-8111-111111111111.json';
  const abs = `${DIR}/${REL}`;
  const token = `legado:${REL}`;
  const canonica = pastaDaConversa(abs, DIR);
  const pastaAntiga = pastaDaConversa(token);
  assert.notEqual(canonica, pastaAntiga);
  const loja = criarLojaAtividadesFake({runtime: DIR});
  semearPasta(loja, pastaAntiga, {
    index: {schema: 1, conversationId: token, portableId: `id:${token}`, items: [itemLegado({conversationId: token, title: 'Cópia antiga'})]},
    docs: [{id: 'act-legado1', version: 1, hash: HASH_A, spec: SPEC_A}],
    state: {schema: 1, items: {[`act-legado1@1@${HASH_A}`]: {state: {values: {passo: 1}, attempt: null}, updatedAt: 10}}},
  });
  semearPasta(loja, canonica, {
    index: {schema: 1, conversationId: abs, portableId: `rel:${REL}`, items: [itemLegado({conversationId: abs, title: 'Original'})]},
    docs: [{id: 'act-legado1', version: 1, hash: HASH_A, spec: SPEC_A}],
  });
  const antigaAntes = retrato(loja).filter(([chave]) => chave.includes(`/${pastaAntiga}/`));
  const mundo = criarMundo({dir: DIR, rel: REL, loja});
  const escopo = await mundo.escopo();
  const lista = await mundo.cartao.metodos.activityList();
  assert.deepEqual(lista.items.map((/** @type {any} */ item) => item.title), ['Original'],
    'a pasta paralela id:legado: não é fundida com a canônica');
  await mundo.cartao.metodos.activityStateSave({
    id: 'act-legado1', version: 1, hash: HASH_A, scopeRef: escopo.scopeRef,
    state: {values: {passo: 8}, attempt: null},
  });
  assert.deepEqual(pastasDeAtividade(loja), [pastaAntiga, canonica].sort(), 'nenhuma pasta criada nem apagada');
  assert.deepEqual(retrato(loja).filter(([chave]) => chave.includes(`/${pastaAntiga}/`)), antigaAntes,
    'pasta id:legado: antiga preservada byte a byte');
  assert.deepEqual(JSON.parse(String(loja.arquivos.get(`activities/${canonica}/state.json`))).items,
    {[`act-legado1@1@${HASH_A}`]: {state: {values: {passo: 8}, attempt: null}, updatedAt: 1000}});
});

test('lugar: abrir/listar/ler/estado em loja vazia não grava nada em activities/; salvar sem item também não', async () => {
  const DIR = '/tmp/casca-legado-lugar-vazia';
  const REL = 'conversations/claude-81111111-1111-4111-8111-111111111111.json';
  const loja = criarLojaAtividadesFake({runtime: DIR});
  const mundo = criarMundo({dir: DIR, rel: REL, loja});
  const escopo = await mundo.escopo();
  assert.deepEqual((await mundo.cartao.metodos.activityList()).items, []);
  await assert.rejects(
    mundo.cartao.metodos.activityRead({id: 'act-naoexiste1', version: 1, scopeRef: escopo.scopeRef}),
    (/** @type {any} */ erro) => erro instanceof Error && erro.code === 'MISSING',
  );
  await assert.rejects(
    mundo.cartao.metodos.activityStateGet({id: 'act-naoexiste1', version: 1, hash: HASH_A, scopeRef: escopo.scopeRef}),
    (/** @type {any} */ erro) => erro instanceof Error && erro.code === 'MISSING',
  );
  await assert.rejects(
    mundo.cartao.metodos.activityStateSave({
      id: 'act-naoexiste1', version: 1, hash: HASH_A, scopeRef: escopo.scopeRef,
      state: {values: {passo: 1}, attempt: null},
    }),
    (/** @type {any} */ erro) => erro instanceof Error && erro.code === 'MISSING',
  );
  assert.deepEqual(retrato(loja), [], 'nenhuma gravação em activities/ em listar/ler/estado');
});

test('lugar: conversa antiga antes e depois da adoção (token legado: × caminho adotado) usa a mesma pasta', async () => {
  const DIR = '/tmp/casca-legado-lugar-adocao';
  const REL = 'conversations/opencode-22222222-2222-4222-8222-222222222222.json';
  const abs = `${DIR}/${REL}`;
  const token = `legado:${REL}`;
  const loja = criarLojaAtividadesFake({runtime: DIR});
  let conversa = token;
  const mundo = criarMundo({dir: DIR, rel: REL, loja, conversa: () => conversa});
  const escopoAntes = await mundo.escopo();
  const publicado = await mundo.cartao.publicarAtividadeDaPonte({
    scopeRef: escopoAntes.scopeRef, spec: SPEC_A, toolCallId: 'call-antes',
  });
  const canonica = sha256HexTexto(`rel:${REL}`).slice(0, 24);
  assert.equal(publicado.conversationId, abs, 'item guarda o caminho absoluto como a 1.5.3');
  assert.deepEqual(pastasDeAtividade(loja), [canonica]);

  conversa = abs;
  const listaDepois = await mundo.cartao.metodos.activityList();
  assert.deepEqual(listaDepois.items.map((/** @type {any} */ item) => item.id), [publicado.id],
    'depois de adotada, a sessão pelo caminho absoluto lê a mesma pasta rel:');
  const escopoDepois = await mundo.escopo();
  await mundo.cartao.metodos.activityStateSave({
    id: publicado.id, version: 1, hash: publicado.hash, scopeRef: escopoDepois.scopeRef,
    state: {values: {passo: 2}, attempt: null},
  });
  const revisada = await mundo.cartao.publicarAtividadeDaPonte({
    scopeRef: escopoDepois.scopeRef,
    spec: {...SPEC_B, activityId: publicado.id},
    toolCallId: 'call-depois',
  });
  assert.equal(revisada.version, 2);
  assert.deepEqual(pastasDeAtividade(loja), [canonica], 'antes e depois continuam na mesma pasta original');
  assert.ok(loja.arquivos.has(`activities/${canonica}/docs/${publicado.id}-v1.json`));
  assert.ok(loja.arquivos.has(`activities/${canonica}/docs/${publicado.id}-v2.json`));

  conversa = token;
  const listaToken = await mundo.cartao.metodos.activityList();
  assert.deepEqual(listaToken.items.map((/** @type {any} */ item) => `${item.id}@v${item.version}`),
    [`${publicado.id}@v1`, `${publicado.id}@v2`],
    'o token legado continua lendo a mesma pasta canônica, com as duas versões');
});
