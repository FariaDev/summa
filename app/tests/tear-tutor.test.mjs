// @ts-check
/* B.11 fatia 18 (tear, área c): propriedades PBT do tradutor SSE→Pi do
   tutor (`criarTradutorTutor`, casca-real/tutor-fake.mjs) sob partes
   duplicadas e quadros fora do lugar esperado. O contrato conferido é o
   do host fiel (`desk/src/agents/opencode-events.cjs`): a fila pré-aceite
   sai depois do `agent_start`, os deltas concatenam na ordem do fio, o
   `ended` com o texto inteiro só completa o sufixo (duplicado não duplica)
   e a troca de mensagem fecha a anterior sem perder texto. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {gen, property} from '@anomaly/tear/pbt';
import {propTest} from '@anomaly/tear/pbt/node';

import {criarTradutorTutor} from '../casca-real/tutor-fake.mjs';

const PEDACO = gen.constantFrom('a', 'bc', 'xyz', 'ç', '12');
const PEDACOS = gen.array(PEDACO, {minLength: 1, maxLength: 6});

/** Tradutor avulso com a saída capturada em lista. */
function montarTradutor() {
  /** @type {Array<Record<string, any>>} */
  const emitidos = [];
  const tradutor = criarTradutorTutor({
    emitir: (evento) => emitidos.push(/** @type {Record<string, any>} */ (evento)),
    conversationId: 'conv-tear',
    agora: () => 0,
  });
  return {tradutor, emitidos};
}

/** @param {string} id @param {string} delta */
const deltaTexto = (id, delta) => ['session.text.delta', {assistantMessageID: id, delta}];
/** @param {string} id @param {string} texto */
const endedTexto = (id, texto) => ['session.text.ended', {assistantMessageID: id, text: texto}];

/** @param {Array<Record<string, any>>} emitidos as falas fechadas, na ordem */
function fechamentos(emitidos) {
  return emitidos.filter((e) => e.type === 'message_end').map((e) => {
    const conteudo = Array.isArray(e.message?.content) ? e.message.content : [];
    return {
      id: String(e.message?.id || ''),
      texto: conteudo.filter((p) => p?.type === 'text').map((p) => String(p.text || '')).join(''),
      pecas: conteudo,
    };
  });
}

/** @param {Array<Record<string, any>>} emitidos a concatenação dos deltas de texto emitidos */
function deltasEmitidos(emitidos) {
  return emitidos
    .filter((e) => e.type === 'message_update' && e.assistantMessageEvent?.type === 'text_delta')
    .map((e) => String(e.assistantMessageEvent.delta || ''))
    .join('');
}

propTest(
  'tradutor: quadro pré-aceite sai depois do agent_start, na ordem',
  property(gen.array(PEDACO, {minLength: 0, maxLength: 6}), (pedacos, cx) => {
    const {tradutor, emitidos} = montarTradutor();
    tradutor.aguardarAceite();
    for (const pedaco of pedacos) tradutor.receberSse(.../** @type {[string, Record<string, unknown>]} */ (deltaTexto('m1', pedaco)));
    assert.equal(emitidos.length, 0, 'nada sai antes do aceite');
    tradutor.abrirTurno('run-1');
    cx.collect(pedacos.length ? 'com-deltas' : 'sem-deltas');
    assert.equal(emitidos[0]?.type, 'agent_start', 'agent_start abre a saída');
    assert.equal(
      emitidos.filter((e) => e.type === 'message_start').length,
      pedacos.some((p) => p) ? 1 : 0,
      'um message_start por mensagem',
    );
    assert.equal(deltasEmitidos(emitidos), pedacos.join(''), 'deltas saem na ordem recebida');
  }),
);

propTest(
  'tradutor: deltas em ordem fecham com o texto concatenado',
  property(PEDACOS, (pedacos) => {
    const {tradutor, emitidos} = montarTradutor();
    tradutor.abrirTurno('run-1');
    for (const pedaco of pedacos) tradutor.receberSse(.../** @type {[string, Record<string, unknown>]} */ (deltaTexto('m1', pedaco)));
    tradutor.receberSse('session.step.ended', {});
    const fechos = fechamentos(emitidos);
    assert.equal(fechos.length, 1, 'um fecho');
    assert.equal(fechos[0]?.texto, pedacos.join(''), 'texto do fecho');
    assert.equal(tradutor.ocupado(), true, 'turno segue aberto até a liquidação');
  }),
);

propTest(
  'tradutor: ended completa o sufixo e duplicado não duplica',
  property(PEDACOS, gen.int({min: 0, max: 6}), (pedacos, corteBruto) => {
    const corte = Math.min(corteBruto, pedacos.length);
    const prefixo = pedacos.slice(0, corte);
    const completo = pedacos.join('');
    const {tradutor, emitidos} = montarTradutor();
    tradutor.abrirTurno('run-1');
    for (const pedaco of prefixo) tradutor.receberSse(.../** @type {[string, Record<string, unknown>]} */ (deltaTexto('m1', pedaco)));
    tradutor.receberSse(.../** @type {[string, Record<string, unknown>]} */ (endedTexto('m1', completo)));
    tradutor.receberSse(.../** @type {[string, Record<string, unknown>]} */ (endedTexto('m1', completo)));
    tradutor.receberSse('session.step.ended', {});
    const fechos = fechamentos(emitidos);
    assert.equal(fechos.length, 1, 'um fecho');
    assert.equal(fechos[0]?.texto, completo, 'o fecho traz o texto inteiro uma vez');
    assert.equal(deltasEmitidos(emitidos), completo, 'os updates somem no texto inteiro uma vez');
  }),
);

propTest(
  'tradutor: mensagens alternadas particionam os deltas sem perder texto',
  property(
    gen.array(gen.record({id: gen.constantFrom('m-a', 'm-b'), delta: PEDACO}), {minLength: 1, maxLength: 8}),
    (ops) => {
      const {tradutor, emitidos} = montarTradutor();
      tradutor.abrirTurno('run-1');
      for (const op of ops) tradutor.receberSse(.../** @type {[string, Record<string, unknown>]} */ (deltaTexto(op.id, op.delta)));
      tradutor.receberSse('session.step.ended', {});
      for (const id of ['m-a', 'm-b']) {
        const esperado = ops.filter((op) => op.id === id).map((op) => op.delta).join('');
        const saido = fechamentos(emitidos).filter((f) => f.id === id).map((f) => f.texto).join('');
        assert.equal(saido, esperado, `texto de ${id} particionado nos fechos`);
      }
    },
  ),
);

propTest(
  'tradutor: tool.called duplicado não duplica a peça',
  property(gen.constantFrom('ler_pdf', 'calcular', 'propor_revisao'), (nome) => {
    const {tradutor, emitidos} = montarTradutor();
    tradutor.abrirTurno('run-1');
    const chamada = {id: 't1', name: nome, input: {pagina: 1}, assistantMessageID: 'm1'};
    tradutor.receberSse('session.tool.called', {...chamada});
    tradutor.receberSse('session.tool.called', {...chamada});
    tradutor.receberSse('session.tool.success', {id: 't1', output: 'ok'});
    tradutor.receberSse('session.step.ended', {});
    const fechos = fechamentos(emitidos);
    assert.equal(fechos.length, 1, 'um fecho');
    const pecas = (fechos[0]?.pecas || []).filter((p) => p?.type === 'toolCall' && p.id === 't1');
    assert.equal(pecas.length, 1, 'uma peça toolCall para o id');
  }),
);
