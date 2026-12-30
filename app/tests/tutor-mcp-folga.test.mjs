// @ts-check
/* A folga de 250 ms do catálogo de ferramentas (`waitMesaMcp` da 1.5.3) vale
   para o envio da pergunta, não para a abertura da conversa. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {garantirMcpMesaNaPasta, registrarMcpMesaNaPasta} from '../casca-real/tutor-mcp-shim.mjs';

const deps = (/** @type {string} */ pasta) => ({
  pasta,
  invoke: async () => ({status: 200, connected: true}),
  tutorHttp: async () => ({status: 200, payload: {data: [{name: 'mesa', status: {status: 'connected'}}]}}),
});
const medir = async (/** @type {() => Promise<any>} */ acao) => {
  const inicio = performance.now();
  assert.deepEqual(await acao(), {connected: true});
  return performance.now() - inicio;
};

test('abrir a conversa não espera a folga; a pergunta seguinte espera o que faltar', async () => {
  const d = deps('/tmp/folga-a');
  assert.ok(await medir(() => registrarMcpMesaNaPasta({...d, folgaNoEnvio: true})) < 150, 'abriu sem esperar');
  assert.ok(await medir(() => garantirMcpMesaNaPasta(d)) >= 200, 'a pergunta saiu antes da folga');
  assert.ok(await medir(() => garantirMcpMesaNaPasta(d)) < 150, 'a segunda pergunta não deve nada');
});

test('quem registra sem pedir o adiamento continua esperando ali mesmo', async () => {
  const d = deps('/tmp/folga-b');
  assert.ok(await medir(() => registrarMcpMesaNaPasta(d)) >= 200);
  assert.ok(await medir(() => garantirMcpMesaNaPasta(d)) < 150);
});

test('as ferramentas sobem na língua do tutor', async () => {
  /** @type {any[]} */ const pedidos = [];
  const d = {...deps('/tmp/folga-c'), invoke: async (/** @type {string} */ _c, /** @type {any} */ a) => { pedidos.push(a); return {status: 200, connected: true}; }, folgaNoEnvio: true};
  await registrarMcpMesaNaPasta({...d, idioma: 'en'});
  await registrarMcpMesaNaPasta({...d, idioma: 'pt-BR'});
  await registrarMcpMesaNaPasta(d);
  assert.deepEqual(pedidos.map((a) => a.idioma), ['en', undefined, undefined]);
});
