// @ts-check
/* Guarda e revisão de peça publicada como a 1.5.3:
   - `err.activity.callerMissing` no `guard()` (`desk/activity-host.cjs:112-115`),
     depois do escopo (`:113`) e antes da mutação/gravação (`:129,136`);
   - `err.activity.sessionChangedPublishing` pós-store (`:127,130`) e dentro do
     `recordPiece` (`:125-128`);
   - `err.activity.documentInvalid` do `runtime.remember` (`:131`; runtime em
     `desk/activity-runtime.cjs:49-66`);
   - revisão de peça (`recordPiece` + `store.publish` em
     `desk/activity-store.cjs:474-529`): mesmo id, versão nova, `pieceCallId`
     carregado, estado revisado em `state.json` (`:489-497`, `revisedPieceState`
     em `:242-255`) e documento novo (`:499`);
   - `publishPreview` com id sintético `previa:…` (`activity-host.cjs:141-148`).
   Testes comportamentais na fábrica real do cartão, com invoke em memória. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosCartaoAtividades, sha256HexTexto} from '../casca-real/cartao-atividades-shim.mjs';
import {criarMetodosPeca} from '../casca-real/peca-shim.mjs';
import {criarLojaAtividadesFake} from './apoio-loja-atividades-fake.mjs';

const NAO_PUBLICADA = 'A sessão mudou; a atividade não foi publicada.';
const MUDOU_DURANTE = 'A sessão mudou durante a publicação.';
const PECA_OK = {
  kit: 'roteiro', titulo: 'Busca linear', arquivo: 'busca.js', linguagem: 'JavaScript',
  codigo: ['function busca(v, alvo) {', '  for (var i = 0; i < v.length; i++) {', '  }', '}'],
  entradas: {alvo: {valor: '5', rotulo: 'alvo'}},
  roteiro: 'function (k, e) { var v = k.vetor("v", [3, 1, 4]); k.linha(1, "comeca"); v.marcar(0, "atual"); k.linha(2, "compara"); }',
};
const SPEC_COMUM = {
  title: 'Contador', objective: 'Contar', alternativeMarkdown: 'some', html: '<p>1</p>', css: '', js: '',
};
function specDePeca(peca, extra = {}) {
  return {title: peca.titulo, objective: 'Achar o passo', alternativeMarkdown: 'Busca linear.', html: '', css: '', js: '', katex: false, peca, ...extra};
}

function criarMundo({idioma = 'pt-BR', deps = {}, aoGravar = null, registro = []} = {}) {
  const estudo = new Map();
  const lojaAtividades = criarLojaAtividadesFake();
  const documentos = new Map();
  const eventos = [];
  const lingua = {atual: idioma};
  const relogio = {agoraMs: 1000};
  let emNav = false;
  let ativa = false;
  const fila = [];
  const mutex = {
    ativa: () => ativa,
    comMutacao: async (rotulo, fn) => {
      if (ativa) await new Promise((resolver) => fila.push(resolver));
      ativa = true;
      registro.push(rotulo === 'activity-publish' ? 'mutacao' : rotulo);
      try { return await fn(); } finally {
        ativa = false;
        const proximo = fila.shift();
        if (proximo) proximo();
      }
    },
  };
  const invoke = async (comando, args = {}) => {
    if (comando === 'casca_estudo_ler') return estudo.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') {
      estudo.set(args.nome, args.texto);
      if (typeof aoGravar === 'function') await aoGravar(args);
      return null;
    }
    if (comando === 'casca_atividade_doc_gravar') {
      registro.push(`doc:${args.id}@${args.versao}`);
      documentos.set(`${args.id}-v${args.versao}`, args.html);
      return null;
    }
    if (comando && comando.startsWith('casca_atividade_loja_')) {
      const resposta = lojaAtividades.invoke(comando, args);
      if (comando === 'casca_atividade_loja_gravar_index' && typeof aoGravar === 'function') await aoGravar(args);
      return resposta;
    }
    return null;
  };
  const peca = criarMetodosPeca({idioma: () => lingua.atual});
  const cartao = criarMetodosCartaoAtividades({
    invoke, nucleos, ajudantes,
    sessaoAtual: () => ({sessionId: 'sess-1', conversationId: 'sess-1'}),
    cursoAtual: () => ({id: 'curso-b1'}),
    temaAtual: () => 'light',
    idiomaAtividade: () => lingua.atual,
    montarCorpoPeca: (definicao) => `<div id="mesa-activity-root">${definicao.titulo}</div>`,
    cssRoteiroPeca: () => '',
    emNavegacao: () => emNav,
    agora: () => relogio.agoraMs,
    comMutacao: mutex.comMutacao,
    ...deps,
  });
  cartao.assinarAtividade((carga) => eventos.push(carga));
  return {
    cartao, estudo, lojaAtividades, documentos, eventos, registro, lingua, peca, mutex, relogio,
    escopo: () => cartao.capturarEscopoAtividade(),
    navegar: (valor) => { emNav = valor; },
    itens: () => lojaAtividades.itens('sess-1'),
    estados: () => lojaAtividades.estadoItens('sess-1'),
    specDe: (item) => lojaAtividades.specDeItem(item),
  };
}

async function rejeitaCom(promessa, texto, rotulo) {
  let erro = null;
  try { await promessa; } catch (capturado) { erro = capturado; }
  assert.ok(erro, `${rotulo}: esperava rejeição "${texto}"`);
  if (texto instanceof RegExp) assert.match(erro.message, texto, `${rotulo}: mensagem fiel`);
  else assert.equal(erro.message, texto, `${rotulo}: mensagem fiel`);
}

test('guard: callerMissing depois do escopo e antes da mutação/gravação, nos dois idiomas', async () => {
  const pt = criarMundo();
  const escopoPt = await pt.escopo();
  await rejeitaCom(
    pt.cartao.publicarAtividadeDaPonte({scopeRef: escopoPt.scopeRef, spec: SPEC_COMUM, toolCallId: ''}),
    'A chamada do tutor veio sem identidade: recebido ""; esperado toolCallId não vazio.',
    'toolCallId vazio pt-BR',
  );
  await rejeitaCom(
    pt.cartao.publicarAtividadeDaPonte({scopeRef: escopoPt.scopeRef, spec: SPEC_COMUM, toolCallId: '   '}),
    'A chamada do tutor veio sem identidade: recebido "   "; esperado toolCallId não vazio.',
    'toolCallId só espaços pt-BR',
  );
  await rejeitaCom(
    pt.cartao.publicarAtividadeDaPonte({scopeRef: escopoPt.scopeRef, spec: SPEC_COMUM}),
    'A chamada do tutor veio sem identidade: recebido undefined; esperado toolCallId não vazio.',
    'toolCallId ausente pt-BR',
  );
  assert.deepEqual(pt.itens(), []);
  assert.equal(pt.documentos.size, 0);
  assert.deepEqual(pt.eventos, []);

  const ordem = [];
  const pecaPt = criarMundo({
    registro: ordem,
    deps: {
      checkPiece: async () => { ordem.push('checkPiece'); return 2; },
      measure: async () => { ordem.push('measure'); return {heights: [[320, 400]], consoleMessages: []}; },
    },
  });
  const escopoPeca = await pecaPt.escopo();
  await rejeitaCom(
    pecaPt.cartao.publicarAtividadeDaPonte({scopeRef: escopoPeca.scopeRef, spec: specDePeca(PECA_OK), toolCallId: ''}),
    'A chamada do tutor veio sem identidade: recebido ""; esperado toolCallId não vazio.',
    'peça sem identidade',
  );
  assert.deepEqual(ordem, ['checkPiece', 'measure'],
    'checkPiece/inspect rodam antes do guard; a mutação e a gravação não rodam');
  assert.deepEqual(pecaPt.itens(), []);
  assert.equal(pecaPt.documentos.size, 0);
  assert.deepEqual(pecaPt.eventos, []);

  pecaPt.navegar(true);
  await rejeitaCom(
    pecaPt.cartao.publicarAtividadeDaPonte({scopeRef: escopoPeca.scopeRef, spec: specDePeca(PECA_OK), toolCallId: ''}),
    NAO_PUBLICADA,
    'escopo vem antes de callerMissing',
  );
  pecaPt.navegar(false);
  await rejeitaCom(
    pecaPt.cartao.publicarAtividadeDaPonte({scopeRef: 'escopo-velho', spec: specDePeca(PECA_OK), toolCallId: ''}),
    NAO_PUBLICADA,
    'scopeRef vencido também vem antes de callerMissing',
  );

  const en = criarMundo({idioma: 'en'});
  const escopoEn = await en.escopo();
  await rejeitaCom(
    en.cartao.publicarAtividadeDaPonte({scopeRef: escopoEn.scopeRef, spec: SPEC_COMUM, toolCallId: ''}),
    'The tutor call has no identity: received ""; expected a non-empty toolCallId.',
    'toolCallId vazio en',
  );
});

test('publishPreview sintetiza toolCallId previa:… e revisa o mesmo quadro por previaId/activityId', async () => {
  const mundo = criarMundo();
  const escopo = await mundo.escopo();
  /* A prévia nasce do caminho real da fiel: a medição lembra o rascunho em
     memória no escopo da conversa (`desk/activity-preview-drafts.cjs:24-45,70-120`;
     `desk/activity-preview.cjs:268` → `registrarPreviaMedida`). */
  assert.equal(mundo.cartao.registrarPreviaMedida(escopo, 'prv-guardarev1', SPEC_COMUM), true);
  const primeiro = await mundo.cartao.metodos.activityPublishPreview({scopeRef: escopo.scopeRef, previaId: 'prv-guardarev1'});
  assert.equal(primeiro.version, 1);
  assert.equal(primeiro.toolCallId, 'previa:prv-guardarev1', 'o rascunho publica no id sintético da prévia (activity-host.cjs:147)');
  assert.equal(mundo.itens().length, 1);

  const porPrevia = await mundo.cartao.publicarAtividadeDaPonte({
    scopeRef: escopo.scopeRef,
    spec: {
      title: 'Contador v2', objective: SPEC_COMUM.objective, alternativeMarkdown: SPEC_COMUM.alternativeMarkdown,
      previaId: 'prv-guardarev1',
    },
    toolCallId: 'call-revisao-previa',
  });
  assert.equal(porPrevia.id, primeiro.id, 'previaId revisa o mesmo quadro');
  assert.equal(porPrevia.version, 2);
  assert.equal(porPrevia.toolCallId, 'previa:prv-guardarev1');
  assert.equal(porPrevia.previaId, 'prv-guardarev1');
  assert.equal(mundo.specDe(porPrevia).html, SPEC_COMUM.html,
    'revisão por previaId mantém o conteúdo do rascunho e usa os textos da chamada (desk/activity-host.cjs:57-64,120-129; desk/activity-preview.cjs:315-322)');

  const porId = await mundo.cartao.publicarAtividadeDaPonte({
    scopeRef: escopo.scopeRef,
    spec: {...SPEC_COMUM, html: '<p>v3</p>', activityId: primeiro.id},
    toolCallId: 'call-outro-id',
  });
  assert.equal(porId.id, primeiro.id, 'activityId revisa o mesmo quadro');
  assert.equal(porId.version, 3);
  assert.equal(porId.toolCallId, 'previa:prv-guardarev1', 'pelo activityId o slot continua sendo o da prévia');
  assert.equal(porId.previaId, 'prv-guardarev1');
  assert.equal(mundo.itens().filter((n) => n.id === primeiro.id).length, 3, 'uma versão por revisão, nunca um segundo quadro');
  assert.equal(mundo.documentos.has(`${primeiro.id}-v3`), true);

  await rejeitaCom(
    mundo.cartao.publicarAtividadeDaPonte({scopeRef: escopo.scopeRef, spec: SPEC_COMUM}),
    'A chamada do tutor veio sem identidade: recebido undefined; esperado toolCallId não vazio.',
    'spec direto sem previaId/toolCallId não ganha id sintético',
  );

  const en = criarMundo({idioma: 'en'});
  const escopoEn = await en.escopo();
  /* Mesmo caminho real da prévia em inglês (`desk/activity-preview-drafts.cjs:24-45,70-120`). */
  assert.equal(en.cartao.registrarPreviaMedida(escopoEn, 'prv-guardarev1', SPEC_COMUM), true);
  const en1 = await en.cartao.metodos.activityPublishPreview({scopeRef: escopoEn.scopeRef, previaId: 'prv-guardarev1'});
  assert.equal(en1.toolCallId, 'previa:prv-guardarev1');
});

test('revisão grava item novo, documento novo e estado revisado (passo limitado e entradas filtradas)', async () => {
  const chamadas = [];
  const mundo = criarMundo({
    deps: {
      checkPiece: async (spec, entradas) => {
        chamadas.push({titulo: spec.title, entradas});
        return mundo.peca.verificarRoteiro(spec.peca, entradas || {});
      },
    },
  });
  const escopo = await mundo.escopo();
  mundo.relogio.agoraMs = 100;
  const primeiro = await mundo.cartao.publicarAtividadeDaPonte({
    scopeRef: escopo.scopeRef, spec: specDePeca(PECA_OK), toolCallId: 'piece-1',
  });
  assert.equal(primeiro.version, 1);
  assert.equal(primeiro.pieceCallId, 'piece-1');
  mundo.relogio.agoraMs = 200;
  await mundo.cartao.metodos.activityStateSave({
    id: primeiro.id, version: 1, hash: primeiro.hash, scopeRef: escopo.scopeRef,
    state: {values: {passo: 5, entradas: {alvo: '5', removida: 'x'}}, attempt: null},
  });

  chamadas.length = 0;
  mundo.relogio.agoraMs = 300;
  const pecaNova = {...PECA_OK, titulo: 'Busca revisada', entradas: {alvo: PECA_OK.entradas.alvo}};
  const segundo = await mundo.cartao.publicarAtividadeDaPonte({
    scopeRef: escopo.scopeRef,
    spec: specDePeca(pecaNova, {title: 'Revisão', activityId: primeiro.id}),
    toolCallId: 'piece-2',
  });
  assert.equal(segundo.id, primeiro.id, 'revisão mantém o id');
  assert.equal(segundo.version, 2);
  assert.equal(segundo.title, 'Revisão');
  assert.equal(segundo.pieceCallId, 'piece-1', 'pieceCallId é carregado da versão anterior (activity-store.cjs:488)');
  assert.equal(segundo.createdAt, 300);
  assert.deepEqual(chamadas, [
    {titulo: 'Revisão', entradas: undefined},
    {titulo: 'Revisão', entradas: {alvo: '5'}},
  ], 'checkPiece roda na pré-validação e de novo no recordPiece com as entradas filtradas');

  const itens = mundo.itens();
  assert.equal(itens.length, 2);
  assert.equal(itens[0].version, 1);
  assert.equal(itens[0].hash, primeiro.hash);
  assert.equal(mundo.specDe(itens[0]).peca.titulo, 'Busca linear', 'a versão anterior fica intacta em docs/act-v1.json (activity-store.cjs:8,499)');
  const gravado = itens.find((n) => n.version === 2);
  assert.equal(gravado.id, primeiro.id);
  assert.notEqual(gravado.hash, primeiro.hash);
  assert.equal(gravado.toolCallId, 'piece-2');
  assert.equal(gravado.pieceCallId, 'piece-1');
  assert.equal(mundo.specDe(gravado).peca.titulo, 'Busca revisada');
  assert.equal(mundo.specDe(gravado).peca.entradas.removida, undefined, 'a peça nova não tem a entrada removida');

  const estados = mundo.estados();
  assert.deepEqual(estados[`${primeiro.id}@1@${primeiro.hash}`].state.values,
    {passo: 5, entradas: {alvo: '5', removida: 'x'}}, 'o estado da versão anterior fica intacto');
  assert.deepEqual(estados[`${segundo.id}@2@${gravado.hash}`],
    {state: {values: {passo: 1, entradas: {alvo: '5'}}}, updatedAt: 200},
    'estado revisado: passo limitado ao total-1, entradas filtradas, updatedAt anterior mantido (activity-store.cjs:492-496,541-542,556)');
  assert.equal('attempt' in estados[`${segundo.id}@2@${gravado.hash}`].state, false, 'attempt não sobrevive à revisão');

  assert.ok(mundo.documentos.has(`${primeiro.id}-v1`));
  assert.ok(mundo.documentos.has(`${primeiro.id}-v2`), 'documento da versão nova é gravado');
  assert.match(String(mundo.documentos.get(`${primeiro.id}-v2`)), /Revisão|Busca revisada/);
  assert.equal(mundo.eventos.length, 2);
  assert.equal(mundo.eventos[1].activity.version, 2);
});

test('recordPiece: erro causado pelas entradas do aluno é engolido (=1) e publica com passo 0', async () => {
  const mundo = criarMundo({
    deps: {
      checkPiece: async (_spec, entradas) => {
        if (entradas && entradas.alvo === 'privada') throw new Error('entrada inválida do aluno: privada');
        return 2;
      },
    },
  });
  const escopo = await mundo.escopo();
  const primeiro = await mundo.cartao.publicarAtividadeDaPonte({
    scopeRef: escopo.scopeRef, spec: specDePeca(PECA_OK), toolCallId: 'piece-1',
  });
  await mundo.cartao.metodos.activityStateSave({
    id: primeiro.id, version: 1, hash: primeiro.hash, scopeRef: escopo.scopeRef,
    state: {values: {passo: 4, entradas: {alvo: 'privada'}}, attempt: null},
  });
  const segundo = await mundo.cartao.publicarAtividadeDaPonte({
    scopeRef: escopo.scopeRef,
    spec: specDePeca(PECA_OK, {title: 'Revisão', activityId: primeiro.id}),
    toolCallId: 'piece-2',
  });
  assert.equal(segundo.version, 2);
  assert.equal(JSON.stringify(segundo).includes('privada'), false);
  const estado = await mundo.cartao.metodos.activityStateGet({
    id: segundo.id, version: 2, hash: mundo.itens().find((n) => n.version === 2).hash, scopeRef: escopo.scopeRef,
  });
  assert.deepEqual(estado.state, {values: {passo: 0, entradas: {alvo: 'privada'}}});
});

test('recordPiece libera a mutação entre passes e relê o estado mexido pelo aluno', async () => {
  const regravando = Promise.withResolvers();
  const retomar = Promise.withResolvers();
  const entradasVistas = [];
  let mutex = null;
  const mundo = criarMundo({
    deps: {
      checkPiece: async (_spec, entradas) => {
        if (!entradas) return 2;
        entradasVistas.push({...entradas});
        if (entradasVistas.length === 1) {
          assert.equal(mutex.ativa(), false, 'a trava de mutação não fica presa durante o recordPiece');
          regravando.resolve();
          await retomar.promise;
        }
        return 2;
      },
    },
  });
  mutex = mundo.mutex;
  const escopo = await mundo.escopo();
  const primeiro = await mundo.cartao.publicarAtividadeDaPonte({
    scopeRef: escopo.scopeRef, spec: specDePeca(PECA_OK), toolCallId: 'piece-1',
  });
  await mundo.cartao.metodos.activityStateSave({
    id: primeiro.id, version: 1, hash: primeiro.hash, scopeRef: escopo.scopeRef,
    state: {values: {passo: 1, entradas: {alvo: '5'}}, attempt: null},
  });
  const revisao = mundo.cartao.publicarAtividadeDaPonte({
    scopeRef: escopo.scopeRef,
    spec: specDePeca(PECA_OK, {title: 'Revisão', activityId: primeiro.id}),
    toolCallId: 'piece-2',
  });
  const chegou = await Promise.race([
    regravando.promise.then(() => true),
    new Promise((resolver) => setTimeout(() => resolver(false), 1500)),
  ]);
  assert.equal(chegou, true, 'o recordPiece chamou checkPiece com as entradas');
  await mundo.cartao.metodos.activityStateSave({
    id: primeiro.id, version: 1, hash: primeiro.hash, scopeRef: escopo.scopeRef,
    state: {values: {passo: 3, entradas: {alvo: '6'}}, attempt: null},
  });
  retomar.resolve();
  const segundo = await revisao;
  assert.equal(segundo.version, 2);
  assert.deepEqual(entradasVistas, [{alvo: '5'}, {alvo: '6'}],
    'o segundo passe relê o estado e regrava o recordPiece com as entradas novas');
  assert.deepEqual(mundo.estados()[`${segundo.id}@2@${mundo.itens().find((n) => n.version === 2).hash}`].state.values,
    {passo: 1, entradas: {alvo: '6'}});
});

test('revisão recusa sem sessão alvo, peça sobre atividade comum e atividadeId inválido', async () => {
  const mundo = criarMundo({deps: {checkPiece: async () => 2}});
  const escopo = await mundo.escopo();
  const comum = await mundo.cartao.publicarAtividadeDaPonte({scopeRef: escopo.scopeRef, spec: SPEC_COMUM, toolCallId: 'c-1'});
  await rejeitaCom(
    mundo.cartao.publicarAtividadeDaPonte({
      scopeRef: escopo.scopeRef, spec: {...SPEC_COMUM, activityId: 'act-naoexiste1'}, toolCallId: 'c-2',
    }),
    'atividade de revisão não encontrada nesta sessão.',
    'revisão de id inexistente',
  );
  await rejeitaCom(
    mundo.cartao.publicarAtividadeDaPonte({
      scopeRef: escopo.scopeRef, spec: specDePeca(PECA_OK, {activityId: comum.id}), toolCallId: 'c-3',
    }),
    new RegExp(`^Atividade: pecaId recebeu "${comum.id}"; esperado id de peça\\.$`),
    'peça sobre atividade comum',
  );
  await rejeitaCom(
    mundo.cartao.publicarAtividadeDaPonte({
      scopeRef: escopo.scopeRef, spec: {...SPEC_COMUM, activityId: '../etc'}, toolCallId: 'c-4',
    }),
    'Atividade de revisão inválida: recebido "../etc"; esperado o id de uma atividade desta sessão.',
    'activityId inválido',
  );
  assert.equal(mundo.itens().filter((n) => n.id === comum.id).length, 1, 'nada foi revisado');

  const en = criarMundo({idioma: 'en'});
  const escopoEn = await en.escopo();
  await rejeitaCom(
    en.cartao.publicarAtividadeDaPonte({
      scopeRef: escopoEn.scopeRef, spec: {...SPEC_COMUM, activityId: 'act-naoexiste1'}, toolCallId: 'c-1',
    }),
    'review activity not found in this session.',
    'revisão ausente en',
  );
});

test('pós-store: escopo mudado durante a gravação recusa sessionChangedPublishing sem emitir (pt/en)', async () => {
  for (const idioma of ['pt-BR', 'en']) {
    let mundo = null;
    mundo = criarMundo({
      idioma,
      aoGravar: async (args) => {
        if ((JSON.parse(args.texto).items || []).length) mundo.navegar(true);
      },
    });
    const escopo = await mundo.escopo();
    await rejeitaCom(
      mundo.cartao.publicarAtividadeDaPonte({scopeRef: escopo.scopeRef, spec: SPEC_COMUM, toolCallId: 'call-1'}),
      idioma === 'en' ? 'The session changed while publishing.' : MUDOU_DURANTE,
      `escopo muda na gravação (${idioma})`,
    );
    assert.equal(mundo.itens().length, 1, 'o store já tinha gravado quando o escopo mudou (activity-host.cjs:130; activity-store.cjs:500-501)');
    assert.ok(mundo.documentos.has(`${mundo.itens()[0].id}-v1`));
    assert.deepEqual(mundo.eventos, [], 'a atividade não é emitida depois da mudança de escopo');
    mundo.navegar(false);
  }
});

test('recordPiece: escopo mudado durante o checkPiece recusa sessionChangedPublishing sem gravar a versão nova', async () => {
  let mundo = null;
  mundo = criarMundo({
    deps: {
      checkPiece: async (_spec, entradas) => {
        if (entradas) mundo.navegar(true);
        return 2;
      },
    },
  });
  const escopo = await mundo.escopo();
  const primeiro = await mundo.cartao.publicarAtividadeDaPonte({
    scopeRef: escopo.scopeRef, spec: specDePeca(PECA_OK), toolCallId: 'piece-1',
  });
  await mundo.cartao.metodos.activityStateSave({
    id: primeiro.id, version: 1, hash: primeiro.hash, scopeRef: escopo.scopeRef,
    state: {values: {passo: 1, entradas: {alvo: '5'}}, attempt: null},
  });
  await rejeitaCom(
    mundo.cartao.publicarAtividadeDaPonte({
      scopeRef: escopo.scopeRef, spec: specDePeca(PECA_OK, {title: 'Revisão', activityId: primeiro.id}), toolCallId: 'piece-2',
    }),
    MUDOU_DURANTE,
    'escopo muda durante recordPiece',
  );
  assert.equal(mundo.itens().length, 1, 'o primeiro passe só devolve recordInputs; nada da v2 foi escrito');
  assert.equal(mundo.documentos.has(`${primeiro.id}-v2`), false);
  assert.equal(mundo.eventos.length, 1, 'só o evento da criação');
  mundo.navegar(false);
});

test('pós-store: runtime.remember falso recusa documentInvalid com id e versão (pt/en)', async () => {
  for (const idioma of ['pt-BR', 'en']) {
    const visto = [];
    const mundo = criarMundo({
      idioma,
      deps: {lembrarDocumento: (item, spec) => { visto.push({item, spec}); return null; }},
    });
    const escopo = await mundo.escopo();
    let erro = null;
    try {
      await mundo.cartao.publicarAtividadeDaPonte({scopeRef: escopo.scopeRef, spec: SPEC_COMUM, toolCallId: 'call-1'});
    } catch (capturado) { erro = capturado; }
    assert.ok(erro, 'documentInvalid rejeita');
    const item = mundo.itens()[0];
    assert.equal(visto.length, 1, 'o port chama o remember equivalente depois do store');
    assert.equal(visto[0].item.id, item.id);
    const esperado = idioma === 'en'
      ? `The document for activity ${item.id} (version 1) could not be opened.`
      : `O documento da atividade ${item.id} (versão 1) não pôde ser aberto.`;
    assert.equal(erro.message, esperado);
    assert.equal(mundo.itens().length, 1, 'o store já gravou antes do remember (activity-host.cjs:131)');
    assert.ok(mundo.documentos.has(`${item.id}-v1`));
    assert.deepEqual(mundo.eventos, []);
  }
});
