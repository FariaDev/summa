// @ts-check
/* Erros de campo e scopeRef das atividades como na 1.5.3:
   - ActivityStoreError {code} e catálogo `err.activity.*`
     (`desk/activity-store.cjs:59-66,74,77-82,88-114,116-140,208-236`;
     `desk/src/locales/{pt-BR,en}.json:646,650,660-667`);
   - `requireScope` nos canais `activityRead`/`activityStateGet`/`activityStateSave`
     (`desk/activity-host.cjs:49-52,169-181`). */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosCartaoAtividades} from '../casca-real/cartao-atividades-shim.mjs';
import {criarMetodosPeca} from '../casca-real/peca-shim.mjs';
import {criarLojaAtividadesFake} from './apoio-loja-atividades-fake.mjs';

const SPEC = {
  title: 'Contador', objective: 'Contar', alternativeMarkdown: 'some',
  html: '<p>1</p>', css: '', js: '',
};
const PECA_OK = {
  kit: 'roteiro', titulo: 'Busca linear', arquivo: 'busca.js', linguagem: 'JavaScript',
  codigo: ['function busca(v, alvo) {', '  for (var i = 0; i < v.length; i++) {', '  }', '}'],
  entradas: {alvo: {valor: '5', rotulo: 'alvo'}},
  roteiro: 'function (k, e) { var v = k.vetor("v", [3, 1, 4]); k.linha(1, "comeca"); }',
};

function criarMundo({idioma = 'pt-BR'} = {}) {
  const estudo = new Map();
  const loja = criarLojaAtividadesFake();
  const documentos = new Map();
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    if (comando === 'casca_estudo_ler') return estudo.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { estudo.set(args.nome, args.texto); return null; }
    if (comando === 'casca_atividade_doc_gravar') {
      documentos.set(`${args.id}-v${args.versao}`, args.html);
      return null;
    }
    if (comando.startsWith('casca_atividade_loja_')) return loja.invoke(comando, args);
    return null;
  };
  const peca = criarMetodosPeca({idioma: () => idioma});
  const cartao = criarMetodosCartaoAtividades({
    invoke, nucleos, ajudantes,
    sessaoAtual: () => ({sessionId: 'sess-1', conversationId: 'sess-1'}),
    cursoAtual: () => ({id: 'curso-b1'}),
    temaAtual: () => 'light',
    idiomaAtividade: () => idioma,
    montarCorpoPeca: (/** @type {any} */ definicao) => `<div id="mesa-activity-root">${definicao.titulo}</div>`,
    cssRoteiroPeca: () => '',
    agora: () => 1000,
    checkPiece: async (/** @type {any} */ spec, /** @type {any} */ entradas) => peca.verificarRoteiro(spec.peca, entradas || {}),
  });
  return {cartao, loja, documentos, peca, escopo: () => cartao.capturarEscopoAtividade()};
}

/** @param {Promise<any>} promessa @param {string} mensagem @param {string} codigo @param {string} rotulo */
async function rejeitaComErro(promessa, mensagem, codigo, rotulo) {
  let erro = null;
  try {
    await promessa;
  } catch (capturado) {
    erro = capturado;
  }
  assert.ok(erro, `${rotulo}: esperava rejeição`);
  assert.equal(erro.message, mensagem, `${rotulo}: texto exato do catálogo da 1.5.3`);
  assert.equal(erro.name, 'ActivityStoreError', `${rotulo}: classe do store fiel (activity-store.cjs:59-66)`);
  assert.equal(erro.code, codigo, `${rotulo}: código do store fiel (activity-store.cjs:59-66,74)`);
  assert.equal(erro.details, null, `${rotulo}: details null sem detalhes (activity-store.cjs:64)`);
}

test('BAD_SPEC: campo inválido, spec vazio e peça inválida nos dois idiomas (activity-store.cjs:74,77-114,116-140)', async () => {
  for (const idioma of ['pt-BR', 'en']) {
    const mundo = criarMundo({idioma});
    const escopo = await mundo.escopo();
    await rejeitaComErro(
      mundo.cartao.publicarAtividadeDaPonte({scopeRef: escopo.scopeRef, spec: {...SPEC, title: 5}, toolCallId: 'call-campo'}),
      idioma === 'en'
        ? 'Activity: title received 5; expected string(1..160).'
        : 'Atividade: title recebeu 5; esperado string(1..160).',
      'BAD_SPEC', `title inválido [${idioma}]`,
    );
    await rejeitaComErro(
      mundo.cartao.publicarAtividadeDaPonte({scopeRef: escopo.scopeRef, spec: {...SPEC, html: '', js: ''}, toolCallId: 'call-vazio'}),
      idioma === 'en'
        ? 'The activity needs html or js: both came empty.'
        : 'A atividade precisa de html ou js: os dois vieram vazios.',
      'BAD_SPEC', `spec vazio [${idioma}]`,
    );
    await rejeitaComErro(
      mundo.cartao.publicarAtividadeDaPonte({
        scopeRef: escopo.scopeRef,
        spec: {...SPEC, title: 'Peça', peca: {...PECA_OK, kit: 'outro'}}, toolCallId: 'call-peca',
      }),
      idioma === 'en'
        ? "Activity: peca.kit received \"outro\"; expected 'roteiro'."
        : "Atividade: peca.kit recebeu \"outro\"; esperado 'roteiro'.",
      'BAD_SPEC', `peça inválida [${idioma}]`,
    );
  }
});

test('BAD_INPUT: estado não-objeto e estado não serializável nos dois idiomas (activity-store.cjs:74,208-216)', async () => {
  for (const idioma of ['pt-BR', 'en']) {
    const mundo = criarMundo({idioma});
    const escopo = await mundo.escopo();
    const item = await mundo.cartao.publicarAtividadeDaPonte({
      scopeRef: escopo.scopeRef, spec: SPEC, toolCallId: 'call-input',
    });
    await rejeitaComErro(
      mundo.cartao.metodos.activityStateSave({
        id: item.id, version: item.version, hash: item.hash, scopeRef: escopo.scopeRef, state: null,
      }),
      idioma === 'en'
        ? 'Activity: state received null; expected object.'
        : 'Atividade: state recebeu null; esperado object.',
      'BAD_INPUT', `state null [${idioma}]`,
    );
    await rejeitaComErro(
      mundo.cartao.metodos.activityStateSave({
        id: item.id, version: item.version, hash: item.hash, scopeRef: escopo.scopeRef,
        state: {values: /** @type {any} */ (1n)},
      }),
      idioma === 'en'
        ? 'Activity: state received {values}; expected JSON object.'
        : 'Atividade: state recebeu {values}; esperado JSON object.',
      'BAD_INPUT', `state não serializável [${idioma}]`,
    );
  }
});

test('TOO_BIG: spec, estado e partes values/attempt nos dois idiomas (activity-store.cjs:136-138,217-234)', async () => {
  for (const idioma of ['pt-BR', 'en']) {
    const mundo = criarMundo({idioma});
    const escopo = await mundo.escopo();
    const specGrande = {...SPEC, html: 'a'.repeat(50000), js: 'b'.repeat(20000)};
    const bytesSpec = Buffer.byteLength(specGrande.title) + Buffer.byteLength(specGrande.objective)
      + Buffer.byteLength(specGrande.alternativeMarkdown) + 50000 + 20000;
    await rejeitaComErro(
      mundo.cartao.publicarAtividadeDaPonte({scopeRef: escopo.scopeRef, spec: specGrande, toolCallId: 'call-grande'}),
      idioma === 'en'
        ? `The activity has ${bytesSpec} bytes, over the cap of 65536.`
        : `A atividade tem ${bytesSpec} bytes e passa do teto de 65536.`,
      'TOO_BIG', `spec grande [${idioma}]`,
    );

    const item = await mundo.cartao.publicarAtividadeDaPonte({
      scopeRef: escopo.scopeRef, spec: SPEC, toolCallId: 'call-estado',
    });
    const state = {values: 'v'.repeat(16000), attempt: 'a'.repeat(4000), extra: 'x'.repeat(2000)};
    const bytesState = Buffer.byteLength(JSON.stringify(state), 'utf8');
    await rejeitaComErro(
      mundo.cartao.metodos.activityStateSave({
        id: item.id, version: item.version, hash: item.hash, scopeRef: escopo.scopeRef, state,
      }),
      idioma === 'en'
        ? `The activity state has ${bytesState} bytes, over the cap of 21504.`
        : `O estado da atividade tem ${bytesState} bytes e passa do teto de 21504.`,
      'TOO_BIG', `envelope grande [${idioma}]`,
    );

    const valuesGrande = 'x'.repeat(16385);
    const bytesValues = Buffer.byteLength(JSON.stringify(valuesGrande), 'utf8');
    await rejeitaComErro(
      mundo.cartao.metodos.activityStateSave({
        id: item.id, version: item.version, hash: item.hash, scopeRef: escopo.scopeRef,
        state: {values: valuesGrande},
      }),
      idioma === 'en'
        ? `State values has ${bytesValues} bytes, over the cap of 16384.`
        : `values do estado tem ${bytesValues} bytes e passa do teto de 16384.`,
      'TOO_BIG', `values grande [${idioma}]`,
    );

    const attemptGrande = 'x'.repeat(4097);
    const bytesAttempt = Buffer.byteLength(JSON.stringify(attemptGrande), 'utf8');
    await rejeitaComErro(
      mundo.cartao.metodos.activityStateSave({
        id: item.id, version: item.version, hash: item.hash, scopeRef: escopo.scopeRef,
        state: {attempt: attemptGrande},
      }),
      idioma === 'en'
        ? `State attempt has ${bytesAttempt} bytes, over the cap of 4096.`
        : `attempt do estado tem ${bytesAttempt} bytes e passa do teto de 4096.`,
      'TOO_BIG', `attempt grande [${idioma}]`,
    );
  }
});

test('scopeRef no canal activityRead: ausente, velho e atual nos dois idiomas (activity-host.cjs:49-52,169-174)', async () => {
  for (const idioma of ['pt-BR', 'en']) {
    const mundo = criarMundo({idioma});
    const escopo = await mundo.escopo();
    const item = await mundo.cartao.publicarAtividadeDaPonte({
      scopeRef: escopo.scopeRef, spec: SPEC, toolCallId: 'call-read',
    });
    const reabrir = idioma === 'en'
      ? 'The session changed; reopen the activity.'
      : 'A sessão mudou; reabra a atividade.';
    await assert.rejects(
      mundo.cartao.metodos.activityRead({id: item.id, version: item.version}),
      (/** @type {any} */ erro) => erro instanceof Error && erro.message === reabrir,
      `activityRead sem scopeRef recusa [${idioma}]`,
    );
    await assert.rejects(
      mundo.cartao.metodos.activityRead({id: item.id, version: item.version, scopeRef: 'scope-velho'}),
      (/** @type {any} */ erro) => erro instanceof Error && erro.message === reabrir,
      `activityRead com scopeRef velho recusa [${idioma}]`,
    );
    const lida = await mundo.cartao.metodos.activityRead({
      id: item.id, version: item.version, scopeRef: escopo.scopeRef,
    });
    assert.equal(lida.item.id, item.id, `activityRead com scopeRef atual abre [${idioma}]`);
    assert.equal(lida.item.scopeRef, escopo.scopeRef);
    assert.equal(lida.spec.title, SPEC.title);
  }
});

test('scopeRef no canal activityStateGet: ausente, velho e atual nos dois idiomas (activity-host.cjs:49-52,175)', async () => {
  for (const idioma of ['pt-BR', 'en']) {
    const mundo = criarMundo({idioma});
    const escopo = await mundo.escopo();
    const item = await mundo.cartao.publicarAtividadeDaPonte({
      scopeRef: escopo.scopeRef, spec: SPEC, toolCallId: 'call-get',
    });
    await mundo.cartao.metodos.activityStateSave({
      id: item.id, version: item.version, hash: item.hash, scopeRef: escopo.scopeRef,
      state: {values: {passo: 2}, attempt: null},
    });
    const reabrir = idioma === 'en'
      ? 'The session changed; reopen the activity.'
      : 'A sessão mudou; reabra a atividade.';
    await assert.rejects(
      mundo.cartao.metodos.activityStateGet({id: item.id, version: item.version, hash: item.hash}),
      (/** @type {any} */ erro) => erro instanceof Error && erro.message === reabrir,
      `activityStateGet sem scopeRef recusa [${idioma}]`,
    );
    await assert.rejects(
      mundo.cartao.metodos.activityStateGet({
        id: item.id, version: item.version, hash: item.hash, scopeRef: 'scope-velho',
      }),
      (/** @type {any} */ erro) => erro instanceof Error && erro.message === reabrir,
      `activityStateGet com scopeRef velho recusa [${idioma}]`,
    );
    const atual = await mundo.cartao.metodos.activityStateGet({
      id: item.id, version: item.version, hash: item.hash, scopeRef: escopo.scopeRef,
    });
    assert.deepEqual(atual.state, {values: {passo: 2}, attempt: null},
      `activityStateGet com scopeRef atual devolve o estado [${idioma}]`);
  }
});

test('scopeRef no canal activityStateSave: ausente, velho e atual nos dois idiomas (activity-host.cjs:49-52,176-181)', async () => {
  for (const idioma of ['pt-BR', 'en']) {
    const mundo = criarMundo({idioma});
    const escopo = await mundo.escopo();
    const item = await mundo.cartao.publicarAtividadeDaPonte({
      scopeRef: escopo.scopeRef, spec: SPEC, toolCallId: 'call-save',
    });
    const reabrir = idioma === 'en'
      ? 'The session changed; reopen the activity.'
      : 'A sessão mudou; reabra a atividade.';
    await assert.rejects(
      mundo.cartao.metodos.activityStateSave({
        id: item.id, version: item.version, hash: item.hash,
        state: {values: {passo: 1}, attempt: null},
      }),
      (/** @type {any} */ erro) => erro instanceof Error && erro.message === reabrir,
      `activityStateSave sem scopeRef recusa [${idioma}]`,
    );
    await assert.rejects(
      mundo.cartao.metodos.activityStateSave({
        id: item.id, version: item.version, hash: item.hash, scopeRef: 'scope-velho',
        state: {values: {passo: 1}, attempt: null},
      }),
      (/** @type {any} */ erro) => erro instanceof Error && erro.message === reabrir,
      `activityStateSave com scopeRef velho recusa [${idioma}]`,
    );
    const aindaVazio = await mundo.cartao.metodos.activityStateGet({
      id: item.id, version: item.version, hash: item.hash, scopeRef: escopo.scopeRef,
    });
    assert.equal(aindaVazio.state, null, `recusas com scopeRef ausente/velho não gravam [${idioma}]`);
    const salvo = await mundo.cartao.metodos.activityStateSave({
      id: item.id, version: item.version, hash: item.hash, scopeRef: escopo.scopeRef,
      state: {values: {passo: 3}, attempt: null},
    });
    assert.deepEqual(salvo, {saved: true, updatedAt: 1000},
      `activityStateSave com scopeRef atual grava [${idioma}]`);
  }
});
