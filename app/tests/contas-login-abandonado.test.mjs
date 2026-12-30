// @ts-check
/* Login de conta com uma tentativa abandonada: a resposta que chega atrasada
   não mexe na de agora. O painel da tela (`opencode-providers.mjs`) contra o
   shim real; só o servidor do OpenCode é de mentira. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as P from './apoio-tutor-ferramentas.mjs';
import {instalarDomRenderer, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';

const pt = JSON.parse(fs.readFileSync(new URL('../casca-real/src/locales/pt-BR.json', import.meta.url), 'utf8'));
/** Segura uma resposta do servidor até o teste soltar. @type {Map<string, Promise<void>>} */
const presas = new Map();
const segurar = (/** @type {string} */ pedido) => {
  let soltar = () => {};
  presas.set(pedido, new Promise((r) => { soltar = () => { presas.delete(pedido); r(); }; }));
  return () => soltar();
};
/** Os pedidos de login que chegaram ao servidor: `MÉTODO /rota`. @type {string[]} */
const pedidos = [];
let modo = 'auto';
let situacao = 'pending';
let tentativas = 0;
const integracao = (/** @type {string} */ id) => ({id, name: id, connections: [], methods: [{id: 'device', type: 'oauth', label: 'Navegador'}]});
const tentativa = (/** @type {string} */ servico) => ({status: 200, payload: {data: {attemptID: `con_${servico}_${++tentativas}`,
  url: 'https://exemplo.test/auth', instructions: 'Entre no navegador', mode: modo, time: {created: Date.now(), expires: Date.now() + 600_000}}}});

const ponte = /** @type {any} */ (globalThis).__TAURI_INTERNALS__;
const original = ponte.invoke;
ponte.invoke = async (/** @type {string} */ comando, /** @type {any} */ args) => {
  if (comando === 'casca_tutor_oauth_iniciar') {
    const pedido = `POST ${args.integrationId}/oauth`;
    pedidos.push(pedido);
    const resposta = tentativa(args.integrationId);
    await presas.get(pedido);
    return resposta;
  }
  if (comando === 'casca_tutor_http' && args.rota.startsWith('/api/integration')) {
    const rota = args.rota.split('?')[0].replace('/api/integration', '');
    if (!rota) return {status: 200, payload: {data: [integracao('openai'), integracao('xai')]}};
    const pedido = `${args.metodo} ${rota.slice(1).replace('/connect', '')}`;
    pedidos.push(pedido);
    await presas.get(pedido);
    return {status: 200, payload: args.metodo === 'GET' ? {data: {status: situacao}} : {}};
  }
  return original(comando, args);
};

const {desk} = await P.abrirApp();
test.after(P.encerrar);
registrarGanchoNodeModules();
const doc = instalarDomRenderer();
const {LANGUAGE_EVENT} = await import('../casca-real/src/ui-text.mjs');
/** @type {Array<() => void>} */
const aoTrocarIdioma = [];
Object.assign(globalThis, {desk, addEventListener: (/** @type {string} */ tipo, /** @type {any} */ fn) => { if (tipo === LANGUAGE_EVENT) aoTrocarIdioma.push(fn); }, removeEventListener() {}, requestAnimationFrame: (/** @type {Function} */ fn) => fn()});
const {initOpenCodeProviders, refreshOpenCodeProviders, cancelOpenCodeProviderLogin} = await import('../casca-real/src/opencode-providers.mjs');
initOpenCodeProviders();
const raiz = /** @type {any} */ (doc.querySelector('#cfg-opencode-providers'));
refreshOpenCodeProviders('settings', {force: true});
await P.ate(() => raiz.querySelector('[data-action="login"]'), 'a lista de serviços');

const linha = (/** @type {string} */ id) => raiz.querySelector(`[data-provider="${id}"]`);
const fase = (/** @type {string} */ id) => linha(id)?.querySelector('.op-login')?.dataset.phase || '';
const clicar = (/** @type {any} */ alvo) => raiz.dispatchEvent({type: 'click', target: alvo, preventDefault() {}});
const acao = (/** @type {string} */ id, /** @type {string} */ nome) => linha(id).querySelector(`[data-action="${nome}"]`);
const entrar = (/** @type {string} */ id) => clicar(acao(id, 'login'));
const quantos = (/** @type {string} */ pedido) => pedidos.filter((p) => p === pedido).length;
const pausa = (ms = 60) => new Promise((r) => setTimeout(r, ms));
async function recomecar() {
  cancelOpenCodeProviderLogin('settings');
  await pausa();
  presas.clear(); pedidos.length = 0; modo = 'auto'; situacao = 'pending';
}

test('trocar de serviço com o primeiro login ainda abrindo: a resposta atrasada é cancelada e o segundo segue', async () => {
  await recomecar();
  const soltar = segurar('POST openai/oauth');
  entrar('openai');
  await P.ate(() => quantos('POST openai/oauth') === 1, 'o pedido do ChatGPT');
  entrar('xai');
  await P.ate(() => fase('xai') === 'waiting', 'o Grok esperando o navegador');
  soltar();
  await P.ate(() => pedidos.some((p) => /^DELETE openai\/oauth\/con_openai_/.test(p)), 'o cancelamento da tentativa abandonada');
  await pausa();
  assert.equal(fase('xai'), 'waiting', 'o login do Grok continua na tela');
  assert.equal(fase('openai'), '', 'o ChatGPT abandonado não reaparece');
  assert.ok(!pedidos.some((p) => /^DELETE xai\//.test(p)), 'a tentativa de agora não é cancelada');
});

test('cancelar com a consulta de estado no ar: o "completo" atrasado não vira conectado', async () => {
  await recomecar();
  entrar('openai');
  await P.ate(() => fase('openai') === 'waiting', 'o ChatGPT esperando');
  situacao = 'complete';
  const id = `con_openai_${tentativas}`;
  const soltar = segurar(`GET openai/oauth/${id}`);
  await P.ate(() => quantos(`GET openai/oauth/${id}`) === 1, 'a consulta de estado');
  clicar(acao('openai', 'cancel'));
  await P.ate(() => fase('openai') === 'cancelled', 'o cancelamento');
  soltar();
  await pausa(150);
  assert.equal(fase('openai'), 'cancelled');
  assert.ok(!raiz.textContent.includes(pt['opencodeProviders.connectedDone']));
});

test('dois cliques em "usar o código" enviam uma vez só', async () => {
  await recomecar();
  modo = 'code';
  entrar('openai');
  await P.ate(() => fase('openai') === 'waiting', 'o campo do código');
  const id = `con_openai_${tentativas}`;
  const soltar = segurar(`POST openai/oauth/${id}/complete`);
  raiz.querySelector('[data-role="code-input"]').value = 'codigo-inventado';
  clicar(acao('openai', 'code-submit'));
  clicar(acao('openai', 'code-submit'));
  await pausa(150);
  assert.equal(quantos(`POST openai/oauth/${id}/complete`), 1);
  soltar();
  await P.ate(() => fase('openai') === 'complete', 'o login concluído');
});

test('código recusado depois de desistir não derruba a tentativa nova', async () => {
  await recomecar();
  modo = 'code';
  entrar('openai');
  await P.ate(() => fase('openai') === 'waiting', 'o campo do código');
  const id = `con_openai_${tentativas}`;
  const soltar = segurar(`POST openai/oauth/${id}/complete`);
  raiz.querySelector('[data-role="code-input"]').value = 'codigo-inventado';
  clicar(acao('openai', 'code-submit'));
  await P.ate(() => quantos(`POST openai/oauth/${id}/complete`) === 1, 'o envio do código');
  modo = 'auto';
  entrar('xai');
  await P.ate(() => fase('xai') === 'waiting', 'o Grok esperando');
  soltar();
  await pausa(150);
  assert.equal(fase('xai'), 'waiting');
});

test('trocar o idioma não apaga o código que está sendo digitado, e outro login começa vazio', async () => {
  await recomecar();
  modo = 'code';
  entrar('openai');
  await P.ate(() => fase('openai') === 'waiting', 'o campo do código');
  const antes = raiz.querySelector('[data-role="code-input"]');
  antes.value = 'codigo-pela-metade';
  for (const repintar of aoTrocarIdioma) repintar();
  assert.notEqual(raiz.querySelector('[data-role="code-input"]'), antes, 'o painel foi repintado');
  assert.equal(raiz.querySelector('[data-role="code-input"]').value, 'codigo-pela-metade');
  entrar('xai');
  await P.ate(() => fase('xai') === 'waiting', 'o outro login');
  assert.equal(raiz.querySelector('[data-role="code-input"]').value || '', '');
});
