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

test('publicação B: ordem prévia → medição → guarda → escopo → alvo de revisão → normalização', async () => {
  /* Medição (erro de console) antes de normalizar o spec inválido. */
  const comErroConsole = criarMundo({deps: {
    measure: async () => ({heights: [[360, 400]], consoleMessages: [{level: 'error', text: 'quebrou'}]}),
  }});
  const escopoConsole = await comErroConsole.escopo();
  await assert.rejects(
    comErroConsole.cartao.publicarAtividadeDaPonte({scopeRef: escopoConsole.scopeRef, spec: {...SPEC, title: 5}, toolCallId: 'c-console'}),
    (/** @type {any} */ erro) => erro instanceof Error
      && erro.message === 'O quadro tem 1 erro(s) no console e não foi publicado: quebrou Corrija o html/js e rode a prévia de novo.',
    'inspect (medição) recusa antes da normalização do spec (activity-host.cjs:111,124; activity-store.cjs:453)',
  );

  /* Guarda (callerMissing) antes de normalizar. */
  const semIdentidade = criarMundo();
  const escopoSem = await semIdentidade.escopo();
  await assert.rejects(
    semIdentidade.cartao.publicarAtividadeDaPonte({scopeRef: escopoSem.scopeRef, spec: {...SPEC, title: 5}, toolCallId: ''}),
    (/** @type {any} */ erro) => erro instanceof Error
      && erro.message === 'A chamada do tutor veio sem identidade: recebido ""; esperado toolCallId não vazio.',
    'guard recusa callerMissing antes da normalização (activity-host.cjs:112-115)',
  );

  /* Navegação/mutação (activityMutate) antes de normalizar no spec comum. */
  let emNav = false;
  const emNavegacao = criarMundo({deps: {
    emNavegacao: () => emNav,
    comMutacao: async () => {
      if (emNav) throw new Error('Aguarde a operação em andamento terminar.');
      throw new Error('mutação inesperada');
    },
  }});
  const escopoNav = await emNavegacao.escopo();
  emNav = true;
  await assert.rejects(
    emNavegacao.cartao.publicarAtividadeDaPonte({scopeRef: escopoNav.scopeRef, spec: {...SPEC, title: 5}, toolCallId: 'c-nav'}),
    (/** @type {any} */ erro) => erro instanceof Error && erro.message === 'Aguarde a operação em andamento terminar.',
    'spec inválido em navegação cai no busy do activityMutate, não em BAD_SPEC (desk-guards-host.cjs:42-44)',
  );

  /* Alvo de revisão (`store.list`/`itensDaConversaAtividade`) roda antes de normalizar. */
  const alvoAntes = criarMundo();
  const escopoAlvo = await alvoAntes.escopo();
  await assert.rejects(
    alvoAntes.cartao.publicarAtividadeDaPonte({scopeRef: escopoAlvo.scopeRef, spec: {...SPEC, title: 5}, toolCallId: 'c-alvo'}),
    (/** @type {any} */ erro) => erro instanceof Error && erro.code === 'BAD_SPEC',
    'spec inválido só falha na normalização',
  );
  assert.ok(alvoAntes.comandos.includes('casca_atividade_loja_ler_index'),
    'o alvo de revisão consulta a lista da conversa antes da normalização (activity-host.cjs:123-124)');
});

test('publicação B: publishPreview com previaId malformado ou não-string vira previewMissing nos dois idiomas', async () => {
  for (const idioma of ['pt-BR', 'en']) {
    const mundo = criarMundo({idioma});
    const escopo = await mundo.escopo();
    const malformado = idioma === 'en'
      ? 'Preview "previa-ruim" no longer exists or belongs to another conversation; send the full html/css/js or run the preview again.'
      : 'A prévia "previa-ruim" não existe mais ou é de outra conversa; envie html/css/js completos ou rode a prévia de novo.';
    await assert.rejects(
      mundo.cartao.metodos.activityPublishPreview({scopeRef: escopo.scopeRef, previaId: 'previa-ruim'}),
      (/** @type {any} */ erro) => erro instanceof Error && erro.message === malformado,
      `previaId malformado dá previewMissing [${idioma}] (activity-host.cjs:141-148; locales:653)`,
    );
    const naoString = idioma === 'en'
      ? 'Preview "" no longer exists or belongs to another conversation; send the full html/css/js or run the preview again.'
      : 'A prévia "" não existe mais ou é de outra conversa; envie html/css/js completos ou rode a prévia de novo.';
    await assert.rejects(
      mundo.cartao.metodos.activityPublishPreview({scopeRef: escopo.scopeRef, previaId: 42}),
      (/** @type {any} */ erro) => erro instanceof Error && erro.message === naoString,
      `previaId não-string vira '' e dá previewMissing [${idioma}] (activity-host.cjs:143-146)`,
    );
  }
});

