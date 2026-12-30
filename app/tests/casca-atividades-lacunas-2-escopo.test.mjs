// @ts-check
/* Lacunas de comportamento das atividades/peças restantes (RESULTADO-ATIVIDADES-ERROS-FIEL §3):
   A. escopo novo por escopo/`invalidate()` (`desk/activity-host.cjs:40-53,215`;
      chamadores de `invalidate()`: `desk/main.cjs:450`, `desk/tutor-bridge-host.cjs:109-110,141`);
   B. ordem do publish (prévia → medição → guarda → escopo → alvo → normalização;
      `desk/activity-host.cjs:105-136`; `desk/activity-store.cjs:453`) e
      `publishPreview` com `previaId` malformado → `previewMissing` (`:141-148`);
   C. overlay de estado em memória com teto 512 e remoção em falha
      (`desk/activity-store.cjs:314-317,538-539,557-564`) e índice antes de
      id/versão (`:437-440,533-537,550-553`);
   D. `activityColumn` (`desk/activity-host.cjs:183-187`), `piece-inspect`
      (`desk/activity-host.cjs:198-214`) e picks por `normalizeSpec`
      (`desk/activity-piece.cjs:16-26,53-55`). */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosCartaoAtividades, normalizarSpecAtividade, sha256HexTexto} from '../casca-real/cartao-atividades-shim.mjs';
import {criarMetodosPeca, normalizarPeca} from '../casca-real/peca-shim.mjs';
import {criarLojaAtividadesFake, caminhoEstado, caminhoIndice} from './apoio-loja-atividades-fake.mjs';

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

function criarMundo({idioma = 'pt-BR', deps = {}, conversa = 'sess-1'} = {}) {
  const estudo = new Map();
  const loja = criarLojaAtividadesFake();
  const documentos = new Map();
  const comandos = [];
  let lerEstadoFalha = false;
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    comandos.push(comando);
    if (comando === 'casca_estudo_ler') return estudo.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { estudo.set(args.nome, args.texto); return null; }
    if (comando === 'casca_atividade_doc_gravar') {
      documentos.set(`${args.id}-v${args.versao}`, args.html);
      return null;
    }
    if (comando === 'casca_atividade_loja_ler_state' && lerEstadoFalha) throw new Error('leitura do estado falhou');
    if (comando.startsWith('casca_atividade_loja_')) return loja.invoke(comando, args);
    return null;
  };
  const peca = criarMetodosPeca({idioma: () => idioma});
  const cartao = criarMetodosCartaoAtividades({
    invoke, nucleos, ajudantes,
    sessaoAtual: () => ({sessionId: conversa, conversationId: conversa}),
    cursoAtual: () => ({id: 'curso-b1'}),
    temaAtual: () => 'light',
    idiomaAtividade: () => idioma,
    montarCorpoPeca: (/** @type {any} */ definicao) => `<div id="mesa-activity-root">${definicao.titulo}</div>`,
    cssRoteiroPeca: () => '',
    agora: () => 1000,
    checkPiece: async (/** @type {any} */ spec, /** @type {any} */ entradas) => peca.verificarRoteiro(spec.peca, entradas || {}),
    ...deps,
  });
  return {
    cartao, estudo, loja, documentos, comandos, peca,
    setLerEstadoFalha: (valor) => { lerEstadoFalha = valor; },
    escopo: () => cartao.capturarEscopoAtividade(),
  };
}

test('escopo A: scopeRef novo por escopo; antigo não volta à mesma conversa/curso; invalidar e geração', async () => {
  let conversa = 'sess-1';
  let curso = 'curso-b1';
  let geracao = 1;
  const mundo = criarMundo({deps: {
    sessaoAtual: () => ({sessionId: conversa, conversationId: conversa}),
    cursoAtual: () => ({id: curso}),
    geracaoAtividade: () => geracao,
  }});
  const e1 = await mundo.cartao.metodos.activityScope();
  conversa = 'sess-2';
  const e2 = await mundo.cartao.metodos.activityScope();
  assert.notEqual(e2.scopeRef, e1.scopeRef, 'trocar de conversa gera scopeRef novo (activity-host.cjs:40-47)');
  conversa = 'sess-1';
  const e3 = await mundo.cartao.metodos.activityScope();
  assert.notEqual(e3.scopeRef, e1.scopeRef, 'voltar para a mesma conversa não revive o scopeRef antigo (activity-host.cjs:53)');
  await assert.rejects(
    mundo.cartao.publicarAtividadeDaPonte({scopeRef: e1.scopeRef, spec: SPEC, toolCallId: 'call-antigo'}),
    (/** @type {any} */ erro) => erro instanceof Error && erro.message === 'A sessão mudou; a atividade não foi publicada.',
    'scopeRef anterior à volta é recusado no publish (activity-host.cjs:50,113)',
  );

  curso = 'curso-b2';
  const e4 = await mundo.cartao.metodos.activityScope();
  assert.notEqual(e4.scopeRef, e3.scopeRef, 'trocar de matéria gera scopeRef novo (activity-host.cjs:40-47; boot-host.mts:261)');
  await assert.rejects(
    mundo.cartao.metodos.activityRead({id: 'act-qualquer1', version: 1, scopeRef: e3.scopeRef}),
    (/** @type {any} */ erro) => erro instanceof Error && erro.message === 'A sessão mudou; reabra a atividade.',
    'scopeRef da matéria anterior recusado (activity-host.cjs:49-52)',
  );

  assert.equal(typeof mundo.cartao.invalidarEscopoAtividade, 'function', 'host expõe invalidate (activity-host.cjs:215)');
  mundo.cartao.invalidarEscopoAtividade();
  const e5 = await mundo.cartao.metodos.activityScope();
  assert.notEqual(e5.scopeRef, e4.scopeRef, 'invalidate() gera scopeRef novo mesmo no mesmo escopo (activity-host.cjs:53)');
  await assert.rejects(
    mundo.cartao.publicarAtividadeDaPonte({scopeRef: e4.scopeRef, spec: SPEC, toolCallId: 'call-invalidado'}),
    (/** @type {any} */ erro) => erro instanceof Error && erro.message === 'A sessão mudou; a atividade não foi publicada.',
    'scopeRef anterior a invalidate() não volta a valer',
  );

  geracao += 1;
  const e6 = await mundo.cartao.metodos.activityScope();
  assert.notEqual(e6.scopeRef, e5.scopeRef, 'geração nova invalida o escopo (boot-host.mts:261)');
  await assert.rejects(
    mundo.cartao.publicarAtividadeDaPonte({scopeRef: e5.scopeRef, spec: SPEC, toolCallId: 'call-geracao'}),
    (/** @type {any} */ erro) => erro instanceof Error && erro.message === 'A sessão mudou; a atividade não foi publicada.',
    'scopeRef de geração anterior recusado',
  );
});

test('escopo A: err.session.changed nos dois idiomas em activityScope e activityList durante navegação/encerramento', async () => {
  for (const idioma of ['pt-BR', 'en']) {
    let emNav = false;
    let emFim = false;
    const mundo = criarMundo({idioma, deps: {
      emNavegacao: () => emNav,
      emEncerramento: () => emFim,
    }});
    const esperado = idioma === 'en' ? 'The session changed.' : 'A sessão mudou.';
    const escopo = await mundo.cartao.metodos.activityScope();
    assert.equal(escopo.conversationId, 'sess-1');
    emNav = true;
    await assert.rejects(
      mundo.cartao.metodos.activityScope(),
      (/** @type {any} */ erro) => erro instanceof Error && erro.message === esperado,
      `activityScope em navegação [${idioma}] (activity-host.cjs:40-46,168)`,
    );
    await assert.rejects(
      mundo.cartao.metodos.activityList(),
      (/** @type {any} */ erro) => erro instanceof Error && erro.message === esperado,
      `activityList em navegação [${idioma}] (activity-host.cjs:45,167)`,
    );
    emNav = false;
    emFim = true;
    await assert.rejects(
      mundo.cartao.metodos.activityScope(),
      (/** @type {any} */ erro) => erro instanceof Error && erro.message === esperado,
      `activityScope encerrando [${idioma}]`,
    );
    await assert.rejects(
      mundo.cartao.metodos.activityList(),
      (/** @type {any} */ erro) => erro instanceof Error && erro.message === esperado,
      `activityList encerrando [${idioma}]`,
    );
  }
});

