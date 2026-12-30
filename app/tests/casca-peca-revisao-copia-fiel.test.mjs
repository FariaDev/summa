// @ts-check
/* Revisão da cópia da peça na Livre ("Abrir no quadro") como a 1.5.3:
   `publishCopy` (`desk/quadro-open-host.cjs:134-139`) passa `activityId`,
   `heights` e `recordPiece` ao store; a revisão carrega `pieceCallId`
   (`desk/activity-store.cjs:488`) e o estado revisado vai em
   `revisedPieceState` (`:242-255`, `:489-497`). */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosCartaoAtividades} from '../casca-real/cartao-atividades-shim.mjs';
import {criarMetodosPeca} from '../casca-real/peca-shim.mjs';
import {criarLojaAtividadesFake} from './apoio-loja-atividades-fake.mjs';

const PECA_OK = {
  kit: 'roteiro', titulo: 'Busca linear', arquivo: 'busca.js', linguagem: 'JavaScript',
  codigo: ['function busca(v, alvo) {', '  for (var i = 0; i < v.length; i++) {', '  }', '}'],
  entradas: {alvo: {valor: '5', rotulo: 'alvo'}},
  roteiro: 'function (k, e) { var v = k.vetor("v", [3, 1, 4]); k.linha(1, "comeca"); v.marcar(0, "atual"); k.linha(2, "compara"); }',
};
const specDePeca = (peca) => ({
  title: peca.titulo, objective: 'Achar o passo', alternativeMarkdown: 'Busca linear.',
  html: '', css: '', js: '', katex: false, peca,
});

test('publicarCopiaAtividade revisa a peça com recordPiece, estado revisado, pieceCallId e alturas', async () => {
  const estudo = new Map();
  const lojaAtividades = criarLojaAtividadesFake();
  const documentos = new Map();
  const entradasVistas = [];
  const peca = criarMetodosPeca({idioma: () => 'pt-BR'});
  let hoje = 1000;
  const cartao = criarMetodosCartaoAtividades({
    invoke: async (comando, args = {}) => {
      if (comando === 'casca_estudo_ler') return estudo.get(args.nome) ?? null;
      if (comando === 'casca_estudo_gravar') { estudo.set(args.nome, args.texto); return null; }
      if (comando === 'casca_atividade_doc_gravar') { documentos.set(`${args.id}-v${args.versao}`, args.html); return null; }
      if (comando && comando.startsWith('casca_atividade_loja_')) return lojaAtividades.invoke(comando, args);
      return null;
    },
    nucleos, ajudantes,
    sessaoAtual: () => ({sessionId: 'sess-1', conversationId: 'sess-1'}),
    cursoAtual: () => ({id: 'curso-b1'}),
    temaAtual: () => 'light',
    idiomaAtividade: () => 'pt-BR',
    montarCorpoPeca: (definicao) => `<div id="mesa-activity-root">${definicao.titulo}</div>`,
    cssRoteiroPeca: () => '',
    agora: () => hoje,
    checkPiece: async (spec, entradas) => {
      entradasVistas.push(entradas);
      return peca.verificarRoteiro(spec.peca, entradas || {});
    },
  });
  const escopo = await cartao.capturarEscopoAtividade();
  await cartao.publicarAtividadeDaPonte({scopeRef: escopo.scopeRef, spec: specDePeca(PECA_OK), toolCallId: 'piece-1'});
  const copia = await cartao.lojaAtividades.publicarCopia({
    conversationId: 'free:1', courseId: 'mesa-free', toolCallId: 'quadro-open:piece-1',
    activityId: '', spec: specDePeca(PECA_OK), heights: [[360, 400]],
  });
  assert.equal(copia.version, 1);
  assert.equal(copia.pieceCallId, 'quadro-open:piece-1');
  assert.deepEqual(copia.heights, [[360, 400]]);

  lojaAtividades.definirEstado('free:1', `${copia.id}@1@${copia.hash}`, {
    state: {values: {passo: 4, entradas: {alvo: '5', removida: 'x'}}, attempt: null}, updatedAt: 1234,
  });
  entradasVistas.length = 0;
  hoje = 2000;
  const revisada = await cartao.lojaAtividades.publicarCopia({
    conversationId: 'free:1', courseId: 'mesa-free', toolCallId: 'quadro-open:piece-1@v2',
    activityId: copia.id, spec: specDePeca({...PECA_OK, titulo: 'Busca revisada', entradas: {alvo: PECA_OK.entradas.alvo}}),
    heights: [[360, 300]],
  });
  assert.equal(revisada.id, copia.id);
  assert.equal(revisada.version, 2);
  assert.equal(revisada.pieceCallId, 'quadro-open:piece-1', 'a cópia revisada mantém pieceCallId (activity-store.cjs:488)');
  assert.deepEqual(revisada.heights, [[360, 300]]);
  assert.deepEqual(entradasVistas, [{alvo: '5'}], 'o recordPiece da cópia recebe as entradas filtradas');
  const depois = lojaAtividades.estadoItens('free:1');
  assert.deepEqual(depois[`${copia.id}@2@${revisada.hash}`],
    {state: {values: {passo: 1, entradas: {alvo: '5'}}}, updatedAt: 1234},
    'state.json fiel com {state,updatedAt} por id@versao@hash (activity-store.cjs:495-496,541-542,556)');
  assert.ok(documentos.has(`${copia.id}-v2`));
  assert.deepEqual(depois[`${copia.id}@1@${copia.hash}`].state.values,
    {passo: 4, entradas: {alvo: '5', removida: 'x'}}, 'o estado da cópia anterior fica intacto');
  assert.deepEqual(lojaAtividades.doc('free:1', copia.id, 1).spec, specDePeca(PECA_OK),
    'docs/<id>-v1.json guarda o spec normalizado da v1 (activity-store.cjs:8-9,499)');
});
