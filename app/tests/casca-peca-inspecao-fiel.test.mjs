// @ts-check
/* Passos `checkPiece`/`inspect` do `publish` como a 1.5.3:
   `desk/activity-host.cjs:92-115,131-136` e
   `desk/activity-preview.cjs:174-236`. A validação da peça e a inspeção do
   quadro rodam sob o escopo de atividade, antes da guarda e da mutação, com
   os textos dos catálogos fiéis (`err.activity.pieceRecording`,
   `err.activity.pieceBlocked`, `err.activity.publishConsoleErrors`). Testes
   comportamentais na fábrica real do cartão, com invoke em memória. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosCartaoAtividades} from '../casca-real/cartao-atividades-shim.mjs';
import {criarMetodosPeca} from '../casca-real/peca-shim.mjs';
import {criarLojaAtividadesFake} from './apoio-loja-atividades-fake.mjs';

const NAO_PUBLICADA = 'A sessão mudou; a atividade não foi publicada.';
const OPERACAO = 'Aguarde a operação em andamento terminar.';
const PECA_OK = {
  kit: 'roteiro', titulo: 'Busca linear', arquivo: 'busca.js', linguagem: 'JavaScript',
  codigo: ['function busca(v, alvo) {', '  for (var i = 0; i < v.length; i++) {', '  }', '}'],
  entradas: {alvo: {valor: '5', rotulo: 'alvo'}},
  roteiro: 'function (k, e) { var v = k.vetor("v", [3, 1, 4]); k.linha(1, "comeca"); v.marcar(0, "atual"); k.linha(2, "compara"); }',
};
const PECA_BLOQUEANTE = {...PECA_OK, codigo: ['x'], roteiro: 'function (k, e) { k.linha(9, "fora"); }'};
const PECA_QUE_EXPLODE = {...PECA_OK, roteiro: 'function (k, e) { throw new Error("explodiu no roteiro"); }'};
const SPEC_COMUM = {
  title: 'Contador', objective: 'Contar', alternativeMarkdown: 'some', html: '<p>1</p>', css: '', js: '',
};
function pecaDe(peca) {
  return {title: peca.titulo, objective: 'Achar o passo', alternativeMarkdown: 'Busca linear.', html: '', css: '', js: '', katex: false, peca};
}

function criarMundo({idioma = 'pt-BR', deps = {}, registro = []} = {}) {
  const estudo = new Map();
  const lojaAtividades = criarLojaAtividadesFake();
  const documentos = new Map();
  const eventos = [];
  const lingua = {atual: idioma};
  let emNav = false;
  let mutAtiva = false;
  const invoke = async (comando, args = {}) => {
    if (comando === 'casca_estudo_ler') return estudo.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { estudo.set(args.nome, args.texto); return null; }
    if (comando === 'casca_atividade_doc_gravar') {
      registro.push(`doc:${args.id}`);
      documentos.set(`${args.id}-v${args.versao}`, args.html);
      return null;
    }
    if (comando && comando.startsWith('casca_atividade_loja_')) return lojaAtividades.invoke(comando, args);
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
    mutacaoAtiva: () => mutAtiva,
    esperarMutacao: async () => {},
    comMutacao: async (_rotulo, fn) => {
      registro.push('mutacao');
      if (emNav || mutAtiva) throw new Error(OPERACAO);
      return fn();
    },
    ...deps,
  });
  cartao.assinarAtividade((carga) => eventos.push(carga));
  return {
    cartao, estudo, lojaAtividades, documentos, eventos, registro, lingua, peca,
    escopo: () => cartao.capturarEscopoAtividade(),
    navegar: (valor) => { emNav = valor; },
    itens: () => lojaAtividades.itens('sess-1'),
  };
}

async function rejeitaCom(promessa, texto, rotulo) {
  let erro = null;
  try {
    await promessa;
  } catch (capturado) {
    erro = capturado;
  }
  assert.ok(erro, `${rotulo}: esperava rejeição "${texto}"`);
  if (texto instanceof RegExp) assert.match(erro.message, texto, `${rotulo}: mensagem fiel`);
  else assert.equal(erro.message, texto, `${rotulo}: mensagem fiel`);
}

test('checkPiece valida a peça antes de gravar e devolve pieceBlocked/pieceRecording do catálogo fiel', async () => {
  const ordem = [];
  const vistos = [];
  const mundo = criarMundo({
    registro: ordem,
    deps: {
      checkPiece: (spec, entradas) => {
        ordem.push('checkPiece');
        vistos.push({spec, entradas});
        return mundo.peca.verificarRoteiro(spec.peca, entradas || {});
      },
      measure: async () => {
        ordem.push('measure');
        return {heights: [[320, 500]], consoleMessages: []};
      },
    },
  });
  const escopo = await mundo.escopo();
  const publicado = await mundo.cartao.publicarAtividadeDaPonte({
    scopeRef: escopo.scopeRef, spec: pecaDe(PECA_OK), toolCallId: 'tc-peca-ok',
  });
  assert.ok(publicado && typeof publicado.id === 'string' && publicado.id);
  assert.equal(publicado.pieceCallId, 'tc-peca-ok');
  assert.equal(vistos.length, 1, 'checkPiece roda uma vez');
  assert.equal(vistos[0].spec.title, 'Busca linear');
  assert.equal(vistos[0].spec.peca.titulo, 'Busca linear');
  assert.deepEqual(ordem, ['checkPiece', 'measure', 'mutacao', `doc:${publicado.id}`],
    'checkPiece e inspect rodam antes da mutação e da gravação');

  const mundoPt = criarMundo({deps: {checkPiece: (spec) => mundoPt.peca.verificarRoteiro(spec.peca, {})}});
  const escopoPt = await mundoPt.escopo();
  await rejeitaCom(
    mundoPt.cartao.publicarAtividadeDaPonte({scopeRef: escopoPt.scopeRef, spec: pecaDe(PECA_BLOQUEANTE), toolCallId: 'tc-block-pt'}),
    'A peça não foi publicada por aviso bloqueante: linha 9 fora do código; o código vai de 1 a 1',
    'aviso bloqueante pt-BR',
  );
  assert.equal(mundoPt.documentos.size, 0, 'peça bloqueada não grava documento');
  assert.equal(mundoPt.eventos.length, 0, 'peça bloqueada não emite atividade');
  assert.deepEqual(mundoPt.itens(), []);

  const mundoEn = criarMundo({idioma: 'en', deps: {checkPiece: (spec) => mundoEn.peca.verificarRoteiro(spec.peca, {})}});
  const escopoEn = await mundoEn.escopo();
  await rejeitaCom(
    mundoEn.cartao.publicarAtividadeDaPonte({scopeRef: escopoEn.scopeRef, spec: pecaDe(PECA_BLOQUEANTE), toolCallId: 'tc-block-en'}),
    'The piece was not published due to a blocking warning: line 9 outside the code; code spans lines 1 to 1',
    'aviso bloqueante en',
  );

  const mundoExplode = criarMundo({deps: {checkPiece: (spec) => mundoExplode.peca.verificarRoteiro(spec.peca, {})}});
  const escopoExplode = await mundoExplode.escopo();
  await rejeitaCom(
    mundoExplode.cartao.publicarAtividadeDaPonte({scopeRef: escopoExplode.scopeRef, spec: pecaDe(PECA_QUE_EXPLODE), toolCallId: 'tc-explode'}),
    'A peça retornou explodiu no roteiro; esperadas duas gravações idênticas de 1 a 400 passos.',
    'gravação inválida pt-BR',
  );
  assert.equal(mundoExplode.documentos.size, 0);
  assert.equal(mundoExplode.eventos.length, 0);

  const mundoExplodeEn = criarMundo({idioma: 'en', deps: {checkPiece: (spec) => mundoExplodeEn.peca.verificarRoteiro(spec.peca, {})}});
  const escopoExplodeEn = await mundoExplodeEn.escopo();
  await rejeitaCom(
    mundoExplodeEn.cartao.publicarAtividadeDaPonte({scopeRef: escopoExplodeEn.scopeRef, spec: pecaDe(PECA_QUE_EXPLODE), toolCallId: 'tc-explode-en'}),
    'The piece returned explodiu no roteiro; expected two identical recordings with 1 to 400 steps.',
    'gravação inválida en',
  );

  const semCheck = criarMundo();
  const escopoSem = await semCheck.escopo();
  await rejeitaCom(
    semCheck.cartao.publicarAtividadeDaPonte({scopeRef: escopoSem.scopeRef, spec: pecaDe(PECA_OK), toolCallId: 'tc-sem-check'}),
    'A peça retornou null; esperadas duas gravações idênticas de 1 a 400 passos.',
    'host sem checkPiece (activity-host.cjs:108)',
  );
  assert.equal(semCheck.documentos.size, 0);
  assert.deepEqual(semCheck.itens(), []);

  const semSintaxe = {...PECA_OK, roteiro: 'nao eh funcao'};
  const mundoSintaxe = criarMundo({deps: {checkPiece: (spec) => mundoSintaxe.peca.verificarRoteiro(spec.peca, {})}});
  const escopoSintaxe = await mundoSintaxe.escopo();
  await rejeitaCom(
    mundoSintaxe.cartao.publicarAtividadeDaPonte({scopeRef: escopoSintaxe.scopeRef, spec: pecaDe(semSintaxe), toolCallId: 'tc-sintaxe'}),
    /^A peça retornou .*; esperadas duas gravações idênticas de 1 a 400 passos\.$/,
    'roteiro com sintaxe inválida vira pieceRecording',
  );
});

test('checkPiece e inspect só rodam com escopo vigente, após resolver a prévia e antes da guarda/mutação', async () => {
  const chamadas = [];
  const mundo = criarMundo({
    registro: chamadas,
    deps: {
      checkPiece: async () => { chamadas.push('checkPiece'); return 2; },
      measure: async () => { chamadas.push('measure'); return {heights: [[320, 400]], consoleMessages: []}; },
    },
  });
  const escopo = await mundo.escopo();
  mundo.navegar(true);
  await rejeitaCom(
    mundo.cartao.publicarAtividadeDaPonte({scopeRef: escopo.scopeRef, spec: pecaDe(PECA_OK), toolCallId: 'tc-nav'}),
    NAO_PUBLICADA, 'peça durante navegação',
  );
  assert.deepEqual(chamadas, [], 'em navegação a guarda recusa antes de checkPiece/inspect e da mutação');
  assert.equal(mundo.documentos.size, 0);
  assert.equal(mundo.eventos.length, 0);

  await rejeitaCom(
    mundo.cartao.publicarAtividadeDaPonte({scopeRef: escopo.scopeRef, spec: SPEC_COMUM, toolCallId: 'tc-nav-comum'}),
    OPERACAO, 'spec comum durante navegação',
  );
  assert.deepEqual(chamadas, ['mutacao'], 'no spec comum a navegação recusa no activityMutate, sem medir');

  mundo.navegar(false);
  chamadas.length = 0;
  await rejeitaCom(
    mundo.cartao.publicarAtividadeDaPonte({scopeRef: 'escopo-velho', spec: pecaDe(PECA_OK), toolCallId: 'tc-velho'}),
    NAO_PUBLICADA, 'scopeRef vencido',
  );
  assert.deepEqual(chamadas, [], 'escopo inválido nem valida a peça');

  const chamadasTroca = [];
  const mundoTroca = criarMundo({
    registro: chamadasTroca,
    deps: {
      checkPiece: async () => { chamadasTroca.push('checkPiece'); mundoTroca.navegar(true); return 2; },
      measure: async () => { chamadasTroca.push('measure'); return {heights: [[320, 400]], consoleMessages: []}; },
    },
  });
  const escopoTroca = await mundoTroca.escopo();
  await rejeitaCom(
    mundoTroca.cartao.publicarAtividadeDaPonte({scopeRef: escopoTroca.scopeRef, spec: pecaDe(PECA_OK), toolCallId: 'tc-troca'}),
    NAO_PUBLICADA, 'escopo muda durante checkPiece',
  );
  assert.deepEqual(chamadasTroca, ['checkPiece'],
    'a checagem de escopo é refeita depois de checkPiece: inspect e mutação não rodam');
  assert.equal(mundoTroca.documentos.size, 0);

  const chamadasPrevia = [];
  const mundoPrevia = criarMundo({
    deps: {
      checkPiece: async (spec) => { chamadasPrevia.push({titulo: spec.peca.titulo}); return 2; },
      measure: async () => ({heights: [[320, 400]], consoleMessages: []}),
    },
  });
  const escopoPrevia = await mundoPrevia.escopo();
  /* Prévia lembrada pela medição real, no escopo da conversa, sem semente de
     loja (`desk/activity-preview-drafts.cjs:24-45,70-120`). */
  assert.equal(mundoPrevia.cartao.registrarPreviaMedida(escopoPrevia, 'prv-pecaok01', pecaDe(PECA_OK)), true);
  /* `contentOf` fiel não guarda `peca` (`desk/activity-preview-drafts.cjs:25,
     39-45`): rascunho de prévia não carrega a peça; a peça vai pelo spec
     direto (`desk/activity-piece.cjs:16-26`; `desk/activity-bridge.cjs:320`). */
  await rejeitaCom(
    mundoPrevia.cartao.publicarAtividadeDaPonte({
      scopeRef: escopoPrevia.scopeRef, previaId: 'prv-pecaok01', toolCallId: 'tc-previa',
    }),
    'A atividade precisa de html ou js: os dois vieram vazios.',
    'rascunho de prévia não carrega peca (desk/activity-preview-drafts.cjs:25; desk/activity-store.cjs:133-135)',
  );
  assert.deepEqual(chamadasPrevia, [], 'sem peca resolvida do rascunho, checkPiece não roda');

  await rejeitaCom(
    mundoPrevia.cartao.publicarAtividadeDaPonte({scopeRef: escopoPrevia.scopeRef, previaId: 'prv-outra001', toolCallId: 'tc-previa-ausente'}),
    /não existe mais ou é de outra conversa/,
    'prévia desconhecida',
  );
  assert.deepEqual(chamadasPrevia, [], 'prévia vencida recusa antes de checkPiece');
});

test('inspect recusa erro de console com publishConsoleErrors nos dois idiomas antes de gravar', async () => {
  const primeiroLongo = 'E'.repeat(340);
  const mundo = criarMundo({
    deps: {
      measure: async () => ({
        heights: [[320, 400]],
        consoleMessages: [
          {level: 'log', text: 'ok'},
          {level: 'warning', text: 'aviso'},
          {level: 'error', text: primeiroLongo},
          {level: 'error', text: 'segundo erro'},
        ],
      }),
    },
  });
  const escopo = await mundo.escopo();
  await rejeitaCom(
    mundo.cartao.publicarAtividadeDaPonte({scopeRef: escopo.scopeRef, spec: SPEC_COMUM, toolCallId: 'tc-console'}),
    `O quadro tem 2 erro(s) no console e não foi publicado: ${'E'.repeat(300)} Corrija o html/js e rode a prévia de novo.`,
    'erro de console pt-BR',
  );
  assert.equal(mundo.documentos.size, 0);
  assert.equal(mundo.eventos.length, 0);
  assert.deepEqual(mundo.itens(), []);
  assert.deepEqual(mundo.registro, [], 'recusa antes da mutação');

  const mundoEn = criarMundo({
    idioma: 'en',
    deps: {
      measure: async () => ({
        heights: [[320, 400]],
        consoleMessages: [{level: 'error', text: 'quebrou'}],
      }),
    },
  });
  const escopoEn = await mundoEn.escopo();
  await rejeitaCom(
    mundoEn.cartao.publicarAtividadeDaPonte({scopeRef: escopoEn.scopeRef, spec: SPEC_COMUM, toolCallId: 'tc-console-en'}),
    'The board has 1 console error(s) and was not published: quebrou Fix the html/js and run the preview again.',
    'erro de console en',
  );
  assert.equal(mundoEn.documentos.size, 0);

  const ordem = [];
  const mundoOk = criarMundo({
    registro: ordem,
    deps: {
      measure: async () => {
        ordem.push('measure');
        return {heights: [[320, 400]], consoleMessages: [{level: 'log', text: 'ok'}, {level: 'warning', text: 'aviso'}]};
      },
    },
  });
  const escopoOk = await mundoOk.escopo();
  const publicado = await mundoOk.cartao.publicarAtividadeDaPonte({
    scopeRef: escopoOk.scopeRef, spec: SPEC_COMUM, toolCallId: 'tc-log',
  });
  assert.ok(publicado && publicado.id);
  assert.deepEqual(ordem, ['measure', 'mutacao', `doc:${publicado.id}`],
    'só log/aviso publica, e inspect roda antes da mutação');
});

test('inspect: falha de infraestrutura publica com measureFailed; alturas válidas vão ao item normalizadas', async () => {
  const semMeasure = criarMundo();
  const escopoSem = await semMeasure.escopo();
  const publicadoSem = await semMeasure.cartao.publicarAtividadeDaPonte({
    scopeRef: escopoSem.scopeRef, spec: SPEC_COMUM, toolCallId: 'tc-sem-medida',
  });
  assert.ok(publicadoSem && publicadoSem.id);
  assert.equal('measureFailed' in publicadoSem, false, 'sem measure não há aviso de falha');
  assert.equal('heights' in publicadoSem, false);

  const mundoFalha = criarMundo({
    deps: {measure: async () => { throw new Error('janela não abriu'); }},
  });
  const escopoFalha = await mundoFalha.escopo();
  const comFalha = await mundoFalha.cartao.publicarAtividadeDaPonte({
    scopeRef: escopoFalha.scopeRef, spec: SPEC_COMUM, toolCallId: 'tc-falha-medida',
  });
  assert.ok(comFalha && comFalha.id);
  assert.equal(comFalha.measureFailed, true, 'falha de infraestrutura publica com aviso');
  assert.equal(mundoFalha.eventos[0].activity.measureFailed, true);
  assert.equal(mundoFalha.documentos.size, 1);
  const gravadoFalha = mundoFalha.itens().find((item) => item.id === comFalha.id);
  assert.ok(gravadoFalha);
  assert.equal('measureFailed' in gravadoFalha, false, 'o store guarda o item, o aviso é da publicação');
  assert.equal('heights' in gravadoFalha, false);

  const mundoAlturas = criarMundo({
    deps: {measure: async () => ({heights: [[520, 300], [320, 400]], consoleMessages: []})},
  });
  const escopoAlturas = await mundoAlturas.escopo();
  const comAlturas = await mundoAlturas.cartao.publicarAtividadeDaPonte({
    scopeRef: escopoAlturas.scopeRef, spec: SPEC_COMUM, toolCallId: 'tc-alturas',
  });
  assert.ok(comAlturas && comAlturas.id);
  assert.equal('measureFailed' in comAlturas, false);
  assert.deepEqual(comAlturas.heights, [[320, 400], [520, 300]], 'alturas ordenadas por largura como o store fiel');
  const lido = await mundoAlturas.cartao.metodos.activityRead({
    id: comAlturas.id, version: comAlturas.version, scopeRef: escopoAlturas.scopeRef,
  });
  assert.deepEqual(lido.item.heights, [[320, 400], [520, 300]], 'a leitura preserva as alturas');
  assert.equal(mundoAlturas.itens()[0].heights.length, 2);

  const mundoSemLista = criarMundo({
    deps: {measure: async () => ({heights: 'invalido', consoleMessages: []})},
  });
  const escopoSemLista = await mundoSemLista.escopo();
  const semLista = await mundoSemLista.cartao.publicarAtividadeDaPonte({
    scopeRef: escopoSemLista.scopeRef, spec: SPEC_COMUM, toolCallId: 'tc-sem-lista',
  });
  assert.ok(semLista && semLista.id);
  assert.equal(semLista.measureFailed, true);
  assert.equal('heights' in semLista, false);
});

test('peca-shim: gravação inválida (sintaxe/passos) e bloqueio usam o catálogo nos dois idiomas', () => {
  const pt = criarMetodosPeca({idioma: () => 'pt-BR'});
  const en = criarMetodosPeca({idioma: () => 'en'});
  assert.equal(pt.verificarRoteiro(PECA_OK, {}), 2);
  assert.throws(
    () => pt.verificarRoteiro(PECA_QUE_EXPLODE, {}),
    {message: 'A peça retornou explodiu no roteiro; esperadas duas gravações idênticas de 1 a 400 passos.'},
  );
  assert.throws(
    () => en.verificarRoteiro(PECA_QUE_EXPLODE, {}),
    {message: 'The piece returned explodiu no roteiro; expected two identical recordings with 1 to 400 steps.'},
  );
  assert.throws(
    () => pt.verificarRoteiro({...PECA_OK, roteiro: 'nao eh funcao'}, {}),
    {message: /^A peça retornou .*; esperadas duas gravações idênticas de 1 a 400 passos\.$/},
  );
  assert.throws(
    () => pt.verificarRoteiro({...PECA_OK, roteiro: 'function (k, e) { return; }'}, {}),
    {message: /^A peça retornou .*recebi 0; esperado 1\.\.400; esperadas duas gravações idênticas de 1 a 400 passos\.$/},
  );
});
