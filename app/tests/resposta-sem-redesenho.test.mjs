// @ts-check
/* A resposta que chega nos Livros e no chat lateral: quantas vezes o texto é
   desenhado, e quais nós continuam no lugar. As telas são as de verdade; só o
   Markdown é trocado por um contador (`apoio-markdown-contado.mjs`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import module from 'node:module';
import {instalarDeskFake, instalarDomRenderer, lerParagrafosDoHtml, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';
import {desenhos} from './apoio-markdown-contado.mjs';

const CONTADO = new URL('./apoio-markdown-contado.mjs', import.meta.url).href;
registrarGanchoNodeModules();
/** @type {any} */ (module).registerHooks({
  resolve(/** @type {string} */ recurso, /** @type {any} */ contexto, /** @type {any} */ proximo) {
    return /(^|\/)markdown\.mjs$/.test(recurso) && contexto.parentURL?.includes('/casca-real/src/') ? {url: CONTADO, shortCircuit: true} : proximo(recurso, contexto);
  },
});
const documento = /** @type {any} */ (instalarDomRenderer());
/* Elemento criado só conta como na página depois de entrar nela. */
const criar = documento.createElement.bind(documento);
documento.createElement = (/** @type {string} */ tag) => Object.assign(criar(tag), {_conectado: false});
lerParagrafosDoHtml();
/** @type {Map<string, Function[]>} */ const ouvintes = new Map();
globalThis.addEventListener = /** @type {any} */ ((/** @type {string} */ tipo, /** @type {Function} */ fn) => { ouvintes.set(tipo, [...ouvintes.get(tipo) || [], fn]); });
globalThis.dispatchEvent = /** @type {any} */ ((/** @type {any} */ evento) => { for (const fn of ouvintes.get(evento.type) || []) fn(evento); return true; });

const espera = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
const PARAGRAFOS = Array.from({length: 12}, (_, i) => `Parágrafo inventado ${i + 1} sobre filas.`);
const RESPOSTA = PARAGRAFOS.join('\n\n');
const vezes = (/** @type {string} */ trecho) => desenhos.filter((texto) => texto.includes(trecho)).length;

test('Livros: os pedaços juntos viram um desenho, e só o fim da resposta é refeito', async () => {
  /** @type {any} */ let ouvir;
  instalarDeskFake({
    onLivrosTutor: (/** @type {any} */ fn) => { ouvir = fn; return () => {}; },
    livrosTutorAbrir: async () => ({engine: 'opencode', mensagens: [], ocupado: false, incerto: false, erro: '', parcial: '', versao: 1}),
  });
  const {montarTutorLivro} = await import('../casca-real/src/livros/tutor-view.mjs');
  const coluna = documento.createElement('div'), fim = new AbortController();
  documento.body.append(coluna);
  montarTutorLivro(coluna, 'livro-a', 'Livro inventado', fim.signal);
  await espera(5);
  const base = {engine: 'opencode', mensagens: [{role: 'user', text: 'e as filas?', capitulo: 1, timestamp: 1}], ocupado: true, incerto: false, erro: '', parcial: '', versao: 2};
  ouvir({id: 'livro-a', state: base});
  desenhos.length = 0;
  const viva = () => coluna.querySelectorAll('.livros-tutor-assistant').at(-1);
  let ate = 0;
  for (const paragrafo of PARAGRAFOS) {
    for (let i = 0; i < 10; i++) {
      ate += Math.ceil((paragrafo.length + 2) / 10);
      ouvir({id: 'livro-a', state: {...base, parcial: RESPOSTA.slice(0, ate)}});
    }
    await espera(90);
  }
  assert.equal(viva().textContent, PARAGRAFOS.join(''));
  assert.ok(desenhos.length <= PARAGRAFOS.length * 3, `120 pedaços, ${desenhos.length} desenhos`);
  assert.ok(vezes(PARAGRAFOS[0]) <= 3, `o primeiro parágrafo foi desenhado ${vezes(PARAGRAFOS[0])} vezes`);
  const segundo = viva().childNodes[1];
  ouvir({id: 'livro-a', state: {...base, parcial: `${RESPOSTA}\n\nMais um.`}});
  await espera(90);
  assert.equal(viva().childNodes[1], segundo, 'o parágrafo fechado é o mesmo nó');

  /* O fim chega na hora, e o desenho que estava marcado não volta por cima. */
  ouvir({id: 'livro-a', state: {...base, parcial: `${RESPOSTA}\n\nMais um. E`}});
  const fechada = {...base, versao: 3, ocupado: false, mensagens: [...base.mensagens, {role: 'assistant', text: `${RESPOSTA}\n\nMais um. E fim.`, timestamp: 2}]};
  ouvir({id: 'livro-a', state: fechada});
  const falas = () => coluna.querySelectorAll('.livros-tutor-assistant').map((/** @type {any} */ el) => el.textContent);
  assert.deepEqual(falas(), [`${PARAGRAFOS.join('')}Mais um. E fim.`]);
  desenhos.length = 0;
  ouvir({id: 'livro-a', state: {...fechada, versao: 4, mensagens: [...fechada.mensagens]}});
  await espera(90);
  assert.equal(falas().length, 1);
  assert.equal(desenhos.length, 0, 'a mesma conversa, reemitida, não passa pelo Markdown de novo');
  fim.abort();
});

test('chat lateral: a resposta redesenha só o fim, e o turno monta só as falas novas', async () => {
  /** @type {any} */ let emitir;
  const antigas = Array.from({length: 20}, (_, i) => ({role: i % 2 ? 'assistant' : 'user', content: [{type: 'text', text: `Fala antiga ${i + 1}.`}]}));
  const lateral = await import('../casca-real/src/sidechat/sidechat.mjs');
  lateral.setSidechatBridge({
    sidechatOpen: async () => ({id: 'sc-1', engine: 'opencode', messages: antigas}),
    sidechatPrompt: async () => ({sent: true}), sidechatDraft: async () => ({}),
    onSidechatEvent: (/** @type {any} */ fn) => { emitir = (/** @type {any} */ event) => fn({id: 'sc-1', event}); },
  });
  const palco = documento.createElement('div');
  documento.body.append(palco);
  const raiz = /** @type {any} */ (lateral.mountSidechat(palco));
  await lateral.openSidechat();
  const cartoes = () => raiz.querySelectorAll('.sidechat-msg');
  const textos = () => raiz.querySelectorAll('.sidechat-body').map((/** @type {any} */ el) => el.textContent);
  assert.equal(cartoes().length, 20);
  const antes = cartoes();
  desenhos.length = 0;

  raiz.querySelector('#sidechat-prompt').value = 'e as filas?';
  raiz.querySelector('#sidechat-send').dispatchEvent({type: 'click'});
  await espera(5);
  assert.deepEqual(desenhos, ['e as filas?'], 'enviar desenha só a pergunta');
  emitir({type: 'agent_start'});
  desenhos.length = 0;
  for (const paragrafo of PARAGRAFOS) {
    emitir({type: 'message_update', assistantMessageEvent: {type: 'text_delta', delta: `${paragrafo}\n\n`}});
    await espera(90);
  }
  assert.equal(textos().at(-1), PARAGRAFOS.join(''));
  assert.ok(vezes(PARAGRAFOS[0]) <= 3, `o primeiro parágrafo foi desenhado ${vezes(PARAGRAFOS[0])} vezes`);
  desenhos.length = 0;
  emitir({type: 'message_end', message: {role: 'assistant', content: [{type: 'text', text: RESPOSTA}]}});
  emitir({type: 'agent_settled'});
  assert.deepEqual(desenhos, [RESPOSTA], 'fechar o turno desenha a resposta uma vez');
  assert.equal(cartoes().length, 22);
  assert.deepEqual(cartoes().slice(0, 20), antes, 'as falas antigas são os mesmos nós');
  assert.deepEqual(textos().slice(-2), ['e as filas?', PARAGRAFOS.join('')]);

  /* Trocar o idioma refaz os rótulos de todas as falas. */
  const {LANGUAGE_EVENT} = await import('../casca-real/src/ui-text.mjs');
  window.dispatchEvent(new Event(LANGUAGE_EVENT));
  assert.equal(cartoes().length, 22);
  assert.ok(cartoes().every((/** @type {any} */ el, /** @type {number} */ i) => el !== antes[i]));
});

test('chat lateral: a frase da marca trocada depois atualiza o cartão no lugar', async () => {
  /** @type {any} */ let emitir;
  const lateral = await import('../casca-real/src/sidechat/sidechat.mjs');
  lateral.setSidechatBridge({onSidechatEvent: (/** @type {any} */ fn) => { emitir = (/** @type {any} */ event) => fn({id: 'sc-2', event}); }, sidechatOpen: async () => ({})});
  lateral.openSavedSidechat({id: 'sc-2', engine: 'opencode', messages: [{role: 'user', content: [{type: 'text', text: 'oi'}]}]});
  const raiz = /** @type {any} */ (lateral.sidechatElement());
  emitir({type: 'turn_mark', message: 'Modelo fora.'});
  emitir({type: 'desk_warn', code: 'OPENCODE_MODEL_UNAVAILABLE', turnId: 't1', message: 'Modelo trocado.'});
  assert.deepEqual(raiz.querySelectorAll('.sidechat-body').map((/** @type {any} */ el) => el.textContent), ['oi', 'Modelo trocado.']);
});

test('chat lateral: Tentar de novo devolve a fala que falhou com a página que foi junto', async () => {
  /** @type {any} */ let emitir;
  const lateral = await import('../casca-real/src/sidechat/sidechat.mjs');
  /** @type {any[]} */ const pedidos = [];
  lateral.setSidechatBridge({
    sidechatOpen: async () => ({id: 'sc-3', engine: 'opencode', messages: [{role: 'user', content: [{type: 'text', text: 'pergunta anterior'}]}]}),
    sidechatPrompt: async (/** @type {any} */ pedido) => { pedidos.push(pedido); return {sent: true}; }, sidechatDraft: async () => ({}),
    onSidechatEvent: (/** @type {any} */ fn) => { emitir = (/** @type {any} */ event) => fn({id: 'sc-3', event}); },
  });
  const palco = documento.createElement('div');
  documento.body.append(palco);
  const raiz = /** @type {any} */ (lateral.mountSidechat(palco));
  lateral.resetSidechat();
  await lateral.openSidechat();
  assert.equal(await lateral.attachSidechatNotebook({caminho: '/c/a.ambitus', pagina: 2, nome: 'a'}), true);
  const enviar = async () => { raiz.querySelector('#sidechat-send').dispatchEvent({type: 'click'}); await espera(20); };
  await enviar();
  assert.equal(pedidos.length, 1);
  emitir({type: 'desk_error', message: 'Sem conexão.', fatal: true});
  emitir({type: 'agent_settled'});
  await espera(20);
  const repetir = raiz.querySelectorAll('.sidechat-retry').at(-1);
  assert.ok(repetir, 'a falha oferece Tentar de novo');
  raiz.querySelector('#sidechat-messages').dispatchEvent({type: 'click', target: repetir}); /* o clique é delegado */
  await espera(5);
  assert.equal(raiz.querySelector('#sidechat-prompt').value, '', 'sem trazer a pergunta anterior');
  await enviar();
  assert.deepEqual(pedidos.at(-1).notebooks, pedidos[0].notebooks);
  assert.equal(pedidos.length, 2);
});
