// @ts-check
/* `conferir_conta` pelo caminho todo: do MCP copiado como o Rust copia até o
   texto que o tutor lê, e nada dela na tela do aluno. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from './apoio-tutor-ferramentas.mjs';
import {converterHistoricoTutor, criarTradutorTutor} from '../casca-real/tutor-fake.mjs';
import {conferirConta, textoDaConferencia} from '../src-tauri/src/guia-conferir.mjs';

const {desk} = await P.abrirApp();
test.after(P.encerrar);
const principal = P.ultimaPasta();

test('a matéria e o livro têm a ferramenta; a lateral, não', async () => {
  assert.ok((await P.ferramentas(principal)).includes('conferir_conta'));
  const {id} = await desk.sidechatOpen({fresh: true});
  await desk.sidechatWarm({id});
  assert.ok(!(await P.ferramentas(P.ultimaPasta())).includes('conferir_conta'));
  await desk.livrosTutorAbrir(P.LIVRO);
  await desk.livrosTutorEnviar(P.LIVRO, {text: 'oi', ponto: null});
  assert.ok((await P.ferramentas(P.ultimaPasta())).includes('conferir_conta'));
});

test('o tutor lê se bate, onde não bate e quando não deu para checar', async () => {
  const conferir = async (/** @type {any} */ args) => P.chamar(principal, 'conferir_conta', args);
  assert.deepEqual(await conferir({tipo: 'derivada', conta: 'x^3', resposta: '3x^2'}), {texto: 'Bate: testado em vários valores, sem diferença.', erro: false});
  assert.match((await conferir({tipo: 'derivada', conta: '\\cos x', resposta: '\\sen x'})).texto, /^Não bate\. Em x = 2, .* O sinal está trocado\.$/);
  const ambigua = await conferir({tipo: 'igualdade', conta: '1/2x', resposta: '0.5x'});
  assert.equal(ambigua.erro, false, 'conta que não dá para checar é resposta, não falha');
  assert.match(ambigua.texto, /^Não deu para checar: a divisão está ambígua/);
});

test('campo esquecido ou em número não derruba a ferramenta', () => {
  assert.equal(conferirConta(/** @type {any} */ ({tipo: 'solucao', conta: 'x^2 = 4'})).resultado, 'nao_deu');
  assert.equal(conferirConta(/** @type {any} */ ({})).resultado, 'nao_deu');
  assert.equal(conferirConta(/** @type {any} */ ({tipo: 'integral', conta: 'x', de: 0, ate: 2, resposta: 2})).resultado, 'bate');
});

test('a checagem não aparece no diário da resposta, nem ao vivo nem ao reabrir', () => {
  /** @type {any[]} */ const eventos = [];
  const tradutor = criarTradutorTutor({emitir: (e) => eventos.push(e), conversationId: 'c'});
  tradutor.abrirTurno('msg_u');
  const passo = {sessionID: 'ses_1', assistantMessageID: 'msg_a'};
  tradutor.receberSse('session.step.started', passo);
  for (const [id, name] of [['c1', 'mesa_conferir_conta'], ['c2', 'mesa_calcular']]) {
    tradutor.receberSse('session.tool.input.started', {...passo, id, name});
    tradutor.receberSse('session.tool.called', {...passo, id, input: {conta: 'x'}});
    tradutor.receberSse('session.tool.success', {...passo, id, content: [{type: 'text', text: 'ok'}]});
  }
  tradutor.receberSse('session.text.ended', {...passo, text: 'Pronto.'});
  tradutor.receberSse('session.execution.succeeded', {sessionID: 'ses_1'});
  assert.deepEqual(eventos.filter((e) => /^tool_/.test(e.type)).map((e) => e.toolCallId), ['c2', 'c2']);
  const fim = eventos.find((e) => e.type === 'message_end');
  assert.deepEqual(fim.message.content.filter((/** @type {any} */ p) => p.type === 'toolCall').map((/** @type {any} */ p) => p.id), ['c2']);

  const ferramenta = (/** @type {string} */ id, /** @type {string} */ name) => ({type: 'tool', id, name, state: {status: 'completed', input: {}, content: []}});
  const [mensagem] = converterHistoricoTutor({data: [{id: 'msg_a', type: 'assistant', time: {created: 1}, content: [
    ferramenta('c1', 'mesa_conferir_conta'), ferramenta('c2', 'mesa_calcular'), {type: 'text', text: 'Pronto.'},
  ]}]});
  assert.deepEqual(/** @type {any[]} */ (mensagem.content).map((p) => p.id || p.text), ['c2', 'Pronto.']);
});

/* Achados da revisão externa de 24/12/2026: o tutor lia "Não bate" numa resposta certa. */
test('sistema escrito com ponto e vírgula é uma solução só; "x=2; -2" são duas', () => {
  const solucao = (/** @type {string} */ conta, /** @type {string} */ resposta) => conferirConta({tipo: 'solucao', conta, resposta});
  assert.equal(solucao('x+y=3; x-y=1', 'x=2; y=1').resultado, 'bate');
  assert.equal(solucao('x+y=3; x-y=1', 'x=2, y=1').resultado, 'bate');
  assert.equal(solucao('x+y=3; x-y=1', 'x=2; y=2').resultado, 'nao_bate');
  assert.equal(solucao('x^2=4', 'x=2; -2').resultado, 'bate');
  assert.equal(solucao('x^2=4', 'x=2; -3').resultado, 'nao_bate');
  assert.equal(solucao('x^2+y^2=5; x*y=2', 'x=1, y=2; x=2, y=1').resultado, 'bate');
});

test('solução que falta vem na primeira frase, sem começar por "Bate"', () => {
  const falta = conferirConta({tipo: 'solucao', conta: 'x^2=4', resposta: '2'});
  assert.match(textoDaConferencia(falta), /^Satisfaz a equação, mas não é a única solução\. .*-2/);
  assert.match(textoDaConferencia(falta, 'en'), /^It satisfies the equation, but/);
});
