// @ts-check
/* A conversa de cada livro e o resultado do cartão, pela janela inteira
   (`shim-boot.mjs`) contra o servidor falso, por HTTP e SSE. Nada aqui fala
   com o OpenCode de verdade. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {TEXTOS_LIVRO} from '../casca-real/livro-conversa.mjs';
import {createFakeOpencodeServe} from '../testes-fakes/fake-opencode.mjs';
import {gravarCartaoFake} from './apoio-cartoes.mjs';
import {daTela} from './apoio-conversa-na-tela.mjs';

const A = 'a'.repeat(64), B = 'b'.repeat(64), C = 'c'.repeat(64), D = 'd'.repeat(64), E = 'e'.repeat(64), F = 'f'.repeat(64);
const G = '1'.repeat(64), H = '2'.repeat(64), I = '3'.repeat(64);
const RECORTE = 'data:image/png;base64,aW52ZW50YWRv';
const MODELOS = [
  {id: 'modelo-um', providerID: 'opencode', name: 'Modelo Um', capabilities: {input: ['text', 'image']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 200000}},
  {id: 'modelo-dois', providerID: 'opencode', name: 'Modelo Dois', capabilities: {input: ['text', 'image']}, variants: [{id: 'high'}], cost: [{input: 0, output: 0}], limit: {context: 200000}},
];
const serve = await createFakeOpencodeServe({
  models: MODELOS, stream: {deltas: 90, delayMs: 100}, refusePrefix: '[[mesa-livro:1:12]]\nrecusar isto',
  reply: (/** @type {string} */ texto) => `Resposta para: ${texto.split('\n').find((linha) => linha.trim() && !linha.startsWith('[[')) || ''}`,
});

/** @type {Map<string, string>} */ const conversas = new Map();
/** @type {Map<string, string>} */ const estudo = new Map();
/** @type {Map<string, string>} */ const livros = new Map();
/** @type {Map<string, string>} */ const anexos = new Map();
/** @type {Map<string, (carga: any) => void>} */ const ouvintes = new Map();
/** @type {any[]} */ const mcps = [];
/** @type {any[]} */ const mesa = [];
/** @type {string[]} */ const log = [];
let semServidor = false;

const b64 = (/** @type {any} */ valor) => Buffer.from(JSON.stringify(valor)).toString('base64');
const deB64 = (/** @type {string | undefined} */ texto) => JSON.parse(Buffer.from(String(texto), 'base64').toString('utf8'));

for (const [id, titulo] of [[A, 'Livro A'], [B, 'Livro B'], [C, 'Livro C'], [D, 'Livro D'], [E, 'Livro E'], [F, 'Livro F'], [G, 'Livro G'], [H, 'Livro H'], [I, 'Livro I']]) {
  livros.set(`${id}/indice.json`, b64({
    titulo, paginas: 3, paginasRespostas: [3], secoes: [{titulo: '1 Pilhas', pagina: 1, nivel: 1}, {titulo: 'Respostas', pagina: 3, nivel: 1}],
    blocos: [{pagina: 1, passo: 1, tipo: 'texto', texto: `Uma pilha do ${titulo}.`}, {pagina: 2, passo: 1, tipo: 'texto', texto: 'Trecho ainda não lido.'}, {pagina: 3, passo: 1, tipo: 'texto', texto: 'Gabarito.'}],
  }));
  livros.set(`${id}/leitura.json`, b64({pagina: 1, leuAte: {pagina: 1, passo: 1}}));
}

async function http(/** @type {any} */ {metodo, rota, corpo}) {
  if (rota.startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
  if (semServidor) throw Object.assign(new Error('ECONNREFUSED 127.0.0.1 senha=segredo'), {code: 'ECONNREFUSED'});
  const r = await fetch(`${serve.url}${rota}`, {method: metodo, headers: corpo == null ? {} : {'content-type': 'application/json'}, body: corpo ?? undefined});
  return {status: r.status, payload: await r.json().catch(() => null)};
}

let lendoEventos = false;
async function abrirEventos() {
  if (lendoEventos) return;
  lendoEventos = true;
  const r = await fetch(`${serve.url}/api/event`);
  void (async () => {
    let resto = '';
    try {
      for await (const pedaco of /** @type {any} */ (r.body).pipeThrough(new TextDecoderStream())) {
        const linhas = (resto + pedaco).split('\n');
        resto = linhas.pop() || '';
        for (const linha of linhas) if (linha.startsWith('data:')) ouvintes.get('casca-tutor-sse')?.({payload: JSON.parse(linha.slice(5))});
      }
    } catch { /* fim do teste */ }
  })();
}

/** @type {Record<string, (a: any) => any>} */
const comandos = {
  casca_config: () => ({dir: '/iso', estadoJson: null, pdf: null, medir: false, tutorFake: false, tutorReal: true, tutorBinario: '/fake/opencode', capturarDisponivel: true}),
  casca_config_ler: () => ({existe: true, vault_existe: false, config: {
    vaultPath: '', runtimePath: '', piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
    courses: [{id: 'curso-x', name: 'Algoritmos', path: '/iso/curso-x'}], hiddenCourses: [], desk: {panels: {}},
  }}),
  casca_pending_ler: () => ({items: [], attachments: [], pdfs: [], held: false, live: false}),
  casca_tutor_subir: () => serve.url, casca_tutor_sse_abrir: abrirEventos, casca_tutor_http: http,
  casca_mesa_mcp_registrar: (a) => { mcps.push(a); return {status: 200, connected: true}; },
  casca_mesa_responder: (a) => { mesa.push(a); return true; },
  casca_zen_ao_vivo: () => [],
  casca_tutor_pasta_conversa: (a) => `/iso/opencode-workspaces/${a.id}`,
  casca_conversa_ler: (a) => conversas.get(a.nome) ?? null,
  casca_conversa_gravar: (a) => { conversas.set(a.nome, a.texto); return `/iso/conversations/${a.nome}`; },
  casca_conversa_turno_ler: (a) => conversas.get(`${a.nome}.turn`) ?? null,
  casca_conversa_turno_gravar: (a) => { conversas.set(`${a.nome}.turn`, a.texto); return null; },
  casca_conversa_turno_remover: (a) => conversas.delete(`${a.nome}.turn`),
  casca_conversa_anexo_gravar: (a) => { const nome = `conversations/attachments/${a.nome.replace(/\.json$/, '')}/${a.anexo}`; anexos.set(nome, a.base64); return `/iso/${nome}`; },
  casca_legado_ler_base64: (a) => anexos.get(a.relativo) ?? null,
  casca_estudo_ler: (a) => estudo.get(a.nome) ?? null,
  casca_estudo_gravar: (a) => { estudo.set(a.nome, a.texto); },
  casca_cartao_gravar: (a) => gravarCartaoFake(estudo, a),
  casca_livro_ler: (a) => livros.get(`${a.id}/${a.nome}`) ?? null,
  casca_livro_gravar: (a) => { livros.set(`${a.id}/${a.nome}`, a.base64); return null; },
};

globalThis.window = /** @type {any} */ (globalThis);
/** @type {any} */ (globalThis).__summaB7 = {ajudantes, nucleos};
Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
/** @type {any} */ (globalThis).location = {search: '', href: 'tauri://localhost/casca.html'};
/** @type {any} */ (globalThis).__TAURI__ = {event: {listen: async (/** @type {string} */ canal, /** @type {any} */ fn) => { ouvintes.set(canal, fn); return () => {}; }}};
/** @type {any} */ (globalThis).__TAURI_INTERNALS__ = {invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
  if (/log/.test(comando)) log.push(JSON.stringify(args));
  return comandos[comando]?.(args);
}};

/** Uma janela nova sobre o mesmo disco, como o app reaberto. */
async function abrirApp(/** @type {string} */ vez) {
  await import(`../casca-real/shim-boot.mjs?${vez}`);
  const desk = /** @type {any} */ (globalThis).window.desk;
  await desk.init();
  /** @type {Map<string, any>} */ const telas = new Map();
  /** @type {any[]} */ const vistos = [];
  desk.onLivrosTutor(({id, state}) => { telas.set(id, state); vistos.push({id, state}); });
  return {desk, telas, vistos};
}
const app = await abrirApp('um');
const {desk, telas, vistos} = app;

test.after(async () => { await serve.close(); setTimeout(() => process.exit(), 50).unref(); });

async function ate(/** @type {() => any} */ condicao, /** @type {string} */ oque, ms = 5000) {
  for (const fim = Date.now() + ms; Date.now() < fim;) {
    const valor = condicao();
    if (valor) return valor;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error(`esperava ${oque}`);
}
const pronta = (/** @type {string} */ id, telasDe = telas) => ate(() => telasDe.get(id) && !telasDe.get(id).ocupado && telasDe.get(id), `o fim do turno em ${id[0]}`, 15000);
const falas = (/** @type {any} */ estado) => estado.mensagens.map((/** @type {any} */ m) => [m.role, m.text]);
const envios = () => serve.requests.filter((/** @type {any} */ r) => r.method === 'POST' && /\/(prompt|message)$/.test(r.url));
const sessaoDe = (/** @type {any} */ envio) => envio.url.split('/')[3];

test('cada livro tem a sua sessão, e ela não é a da matéria', async () => {
  await desk.connect();
  await desk.prompt({text: 'pergunta da matéria', attemptId: 'm1'});
  await desk.livrosTutorAbrir(A);
  await desk.livrosTutorAbrir(B);
  await desk.livrosTutorEnviar(A, {text: 'primeira do A', ponto: null});
  await desk.livrosTutorEnviar(B, {text: 'primeira do B', ponto: null});
  await pronta(A); await pronta(B);
  telas.clear();
  await desk.livrosTutorEnviar(A, {text: 'segunda do A', ponto: null});
  assert.deepEqual(falas(await pronta(A)), [
    ['user', 'primeira do A'], ['assistant', 'Resposta para: primeira do A'], ['user', 'segunda do A'], ['assistant', 'Resposta para: segunda do A'],
  ]);
  const de = (/** @type {string} */ texto) => sessaoDe(envios().find((/** @type {any} */ e) => String(e.body.text).includes(texto)));
  assert.equal(de('primeira do A'), de('segunda do A'));
  assert.equal(new Set([de('primeira do A'), de('primeira do B'), de('pergunta da matéria')]).size, 3);
});

test('o tutor recebe a pergunta, o ponto lido e as instruções; e só as ferramentas daquele livro', async () => {
  const envio = envios().find((/** @type {any} */ e) => String(e.body.text).includes('primeira do B'));
  assert.equal(envio.body.text, `[[mesa-livro:1:13]]\nprimeira do B\n\n${TEXTOS_LIVRO['pt-BR'].contexto.replace('{livro}', 'Livro B').replace('{limite}', '1').replace('{passo}', '1')}`);
  const instrucoes = serve.requests.find((/** @type {any} */ r) => r.method === 'PUT' && r.url.includes(sessaoDe(envio)));
  assert.match(JSON.stringify(instrucoes.body), /tutor/i);
  assert.deepEqual(mcps.filter((m) => m.livro).map((m) => m.livro), [A, B]);
  ouvintes.get('casca-mesa-pedido')?.({payload: {id: 'p1', kind: 'book-page', pagina: 1, livro: A}});
  ouvintes.get('casca-mesa-pedido')?.({payload: {id: 'p2', kind: 'book-page', pagina: 1}});
  const resposta = (/** @type {string} */ id) => ate(() => mesa.find((m) => m.id === id), `a resposta ${id}`);
  assert.equal((await resposta('p1')).resultado.texto, 'Uma pilha do Livro A.', 'o B foi aberto por último e não troca a página do A');
  assert.match((await resposta('p2')).resultado.error, /não está autorizada/);
});

test('os textos do turno são os do catálogo da 1.5.3', () => {
  for (const [idioma, textos] of Object.entries(TEXTOS_LIVRO)) {
    const catalogo = JSON.parse(fs.readFileSync(new URL(`../casca-real/src/locales/${idioma}.json`, import.meta.url), 'utf8'));
    assert.deepEqual(textos, {contexto: catalogo['livros.tutor.promptContexto'], trecho: catalogo['livros.tutor.promptTrecho']});
  }
});

test('o trecho vai com o texto e a imagem, e a imagem volta no histórico', async () => {
  await desk.livrosTutorEnviar(C, {text: 'e isto?', ponto: {pagina: 1, passo: 1, recorte: RECORTE}});
  const estado = await pronta(C);
  const envio = envios().at(-1);
  assert.deepEqual(envio.body.files.map((/** @type {any} */ f) => f.uri), [RECORTE]);
  assert.ok(envio.body.text.includes('Trecho selecionado (página 1, passo 1; recorte em anexo):\nUma pilha do Livro C.'));
  assert.deepEqual(estado.mensagens[0].anexo, {pagina: 1, passo: 1, recorte: RECORTE});
  assert.equal(estado.mensagens[0].text, 'e isto?');
});

test('trecho ainda não lido ou das respostas não sai do computador', async () => {
  const antes = envios().length;
  for (const pagina of [2, 3]) {
    await assert.rejects(desk.livrosTutorEnviar(C, {text: 'conta', ponto: {pagina, passo: 1, recorte: RECORTE}}), {message: '\u{E000}livros.tutor.erro'});
  }
  assert.equal(envios().length, antes);
});

test('resposta de mais de 8 s chega inteira, e o texto aparece enquanto vem', async () => {
  vistos.length = 0;
  const comeco = Date.now();
  const aceito = await desk.livrosTutorEnviar(D, {text: 'stream longo', ponto: null});
  assert.equal(aceito.ocupado, true);
  assert.ok(Date.now() - comeco < 3000, 'o envio volta no aceite, sem esperar a resposta');
  /* Sem internet o OpenCode tenta de novo por minutos: o aviso aparece já e some quando a resposta anda. */
  ouvintes.get('casca-tutor-sse')?.({payload: {type: 'session.retry.scheduled', data: {sessionID: sessaoDe(envios().at(-1)), attempt: 1, error: {type: 'provider.transport', message: 'fetch failed'}}}});
  await ate(() => vistos.some((v) => v.id === D && v.state.ocupado && v.state.erro), 'o aviso de sem internet');
  await ate(() => telas.get(D).parcial && !telas.get(D).erro, 'o aviso sair');
  const estado = await pronta(D);
  assert.ok(Date.now() - comeco > 8000);
  assert.match(estado.mensagens.at(-1).text, /Fim da resposta longa do tutor\.$/);
  assert.equal(estado.erro, '');
  const parciais = vistos.filter((v) => v.id === D && v.state.parcial).map((v) => v.state);
  assert.ok(parciais.length > 20 && parciais.at(-1).parcial.length > parciais[0].parcial.length);
  assert.ok(parciais.every((p) => p.mensagens.at(-1).text === 'stream longo'));
});

test('parar interrompe no servidor, guarda o que chegou e deixa perguntar de novo', async () => {
  telas.clear();
  await desk.livrosTutorEnviar(E, {text: 'stream longo, mas pare', ponto: null});
  await ate(() => telas.get(E)?.parcial, 'o começo da resposta');
  await assert.rejects(desk.livrosTutorEnviar(E, {text: 'outra junto', ponto: null}), {message: '\u{E000}livros.tutor.ocupado'});
  await desk.livrosTutorParar(E);
  const estado = await pronta(E);
  const sessao = sessaoDe(envios().at(-1));
  assert.ok(serve.requests.some((/** @type {any} */ r) => r.url === `/api/session/${sessao}/interrupt`));
  assert.equal(estado.mensagens.at(-1).role, 'assistant');
  assert.doesNotMatch(estado.mensagens.at(-1).text, /Fim da resposta/);
  assert.equal(estado.erro, '');
  assert.equal(estado.incerto, false);
  assert.ok(estado.mensagens.at(-1).parada > 0, 'a resposta parada diz quanto durou');
  assert.doesNotMatch(estado.mensagens.at(-1).text, /\n[ \t]*[-*][ \t]*$/);
  const servidas = serve.sessions.get(sessao).messages.length;
  assert.equal((await desk.livrosTutorAbrir(E)).mensagens.at(-1).parada, estado.mensagens.at(-1).parada);
  assert.equal(serve.sessions.get(sessao).messages.length, servidas);
});

test('a linha da resposta parada não se repete na falha seguinte, nem com as duas perguntas na mesma hora', async () => {
  const relogio = Date.now;
  Date.now = () => 1_797_000_000_000;
  try {
    telas.clear();
    await desk.livrosTutorEnviar(I, {text: 'stream longo, mas pare', ponto: null});
    await ate(() => telas.get(I)?.parcial, 'o começo da resposta');
    await desk.livrosTutorParar(I);
    await pronta(I);
    telas.clear();
    await desk.livrosTutorEnviar(I, {text: 'falha do provedor', ponto: null});
    const estado = await pronta(I);
    assert.equal(estado.erro, '\u{E000}opencode.event.providerFailed');
    assert.equal(estado.mensagens.filter((/** @type {any} */ m) => m.parada != null).length, 1);
    assert.equal(estado.mensagens.at(-1).role, 'user');
  } finally { Date.now = relogio; }
});

test('repetir a pergunta que falhou não a duplica na tela nem no tutor', async () => {
  const ponto = {pagina: 1, passo: 1, recorte: RECORTE};
  await desk.livrosTutorEnviar(D, {text: 'antes disso', ponto: null});
  await pronta(D);
  telas.clear();
  await desk.livrosTutorEnviar(D, {text: 'falha do provedor', ponto});
  assert.equal((await pronta(D)).erro, '\u{E000}opencode.event.providerFailed');
  telas.clear();
  await desk.livrosTutorEnviar(D, {text: 'falha do provedor', ponto});
  const estado = await pronta(D);
  assert.equal(estado.mensagens.filter((/** @type {any} */ m) => m.text === 'falha do provedor').length, 1);
  const sessao = sessaoDe(envios().at(-1));
  const noServidor = serve.sessions.get(sessao).messages.filter((/** @type {any} */ m) => JSON.stringify(m).includes('falha do provedor') && (m.type === 'user' || m.role === 'user'));
  assert.equal(noServidor.length, 1, 'o tutor vê a pergunta uma vez');
  assert.ok(estado.mensagens.some((/** @type {any} */ m) => m.text === 'antes disso'), 'o resto da conversa fica');
  const reaberta = await desk.livrosTutorAbrir(D);
  assert.equal(reaberta.mensagens.filter((/** @type {any} */ m) => m.role === 'user').length, estado.mensagens.filter((/** @type {any} */ m) => m.role === 'user').length);
});

test('falha do tutor vira frase do catálogo, e a pergunta fica na conversa', async () => {
  await desk.livrosTutorEnviar(F, {text: 'falha do provedor', ponto: null});
  const estado = await pronta(F);
  assert.equal(estado.erro, '\u{E000}opencode.event.providerFailed');
  assert.deepEqual(falas(estado), [['user', 'falha do provedor']]);
  assert.ok(log.some((linha) => linha.includes('Erro de teste do provedor')), 'o detalhe vai ao desk.log');
  telas.clear();
  await desk.livrosTutorEnviar(F, {text: 'de novo', ponto: null});
  const depois = await pronta(F);
  assert.equal(depois.erro, '');
  assert.equal(depois.mensagens.at(-1).text, 'Resposta para: de novo');
});

test('pergunta recusada não entra na conversa e o motivo é uma frase do catálogo', async () => {
  await assert.rejects(desk.livrosTutorEnviar(F, {text: 'recusar isto', ponto: null}), (/** @type {any} */ e) => e.message.startsWith('\u{E000}err.opencode.refused'));
  assert.ok(!falas(await desk.livrosTutorAbrir(F)).flat().includes('recusar isto'));
});

test('sem servidor, a frase diz o que fazer e o detalhe não vaza', async () => {
  semServidor = true;
  try {
    await assert.rejects(desk.livrosTutorEnviar(H, {text: 'alô', ponto: null}), (/** @type {any} */ e) => e.message.startsWith('\u{E000}') && !/ECONNREFUSED|segredo/.test(e.message));
  } finally { semServidor = false; }
  assert.ok(!log.some((linha) => linha.includes('segredo')));
});

test('a troca de modelo e esforço vale só para aquele livro e vai ao servidor', async () => {
  const novo = await desk.livrosTutorSelecao(A, {model: {provider: 'opencode', id: 'modelo-dois'}});
  assert.equal(novo.modelo, 'opencode/modelo-dois');
  assert.equal((await desk.livrosTutorSelecao(A, {level: 'high'})).esforco, 'high');
  const sessao = sessaoDe(envios().find((/** @type {any} */ e) => String(e.body.text).includes('primeira do A')));
  assert.deepEqual(serve.requests.filter((/** @type {any} */ r) => r.url === `/api/session/${sessao}/model`).map((/** @type {any} */ r) => r.body.model),
    [{id: 'modelo-dois', providerID: 'opencode'}, {id: 'modelo-dois', providerID: 'opencode', variant: 'high'}]);
  assert.notEqual((await desk.livrosTutorAbrir(B)).modelo, 'opencode/modelo-dois');
  await assert.rejects(desk.livrosTutorSelecao(A, {model: {provider: 'opencode', id: 'nenhum'}}), (/** @type {any} */ e) => e.message.startsWith('\u{E000}opencode.controls.modelUnavailable'));
});

test('a conversa que o porte já tinha gravado continua, sem mexer no arquivo dela', async () => {
  const antigo = {id: '11111111-1111-4111-8111-111111111111', engine: 'opencode', mensagens: [{role: 'user', text: 'antiga', capitulo: 1, timestamp: 1}, {role: 'assistant', text: 'resposta antiga', timestamp: 2}], modelo: '', esforco: ''};
  livros.set(`${G}/tutor.json`, b64(antigo));
  assert.deepEqual(falas(await desk.livrosTutorAbrir(G)), [['user', 'antiga'], ['assistant', 'resposta antiga']]);
  await desk.livrosTutorEnviar(G, {text: 'continua', ponto: null});
  assert.deepEqual(falas(await pronta(G)).map((/** @type {any} */ f) => f[1]), ['antiga', 'resposta antiga', 'continua', 'Resposta para: continua']);
  assert.deepEqual(deB64(livros.get(`${G}/tutor.json`)), antigo);
  const nova = await desk.livrosTutorAbrir(G, {fresh: true});
  assert.deepEqual(nova.mensagens, []);
  assert.deepEqual(deB64(livros.get(`${G}/tutor.json`)).anterior, antigo.mensagens, 'conversa nova não apaga a anterior');
  assert.ok(conversas.has(`opencode-${antigo.id}.json`));
});

const QUIZ = {
  question: 'Quanto é 2+2?',
  options: [{label: '3'}, {label: '4'}],
  correctAnswer: '4',
};

/** Um quiz respondido na conversa principal. */
async function quizRespondido(/** @type {string} */ id) {
  ouvintes.get('casca-mesa-pedido')?.({payload: await daTela(desk, {id, kind: 'card', cardKind: 'quiz', ...QUIZ})});
  const {resultado} = await ate(() => mesa.find((m) => m.id === id), 'o cartão');
  assert.ok(resultado.id, JSON.stringify(resultado));
  await desk.cardAnswer({id: resultado.id, answer: {selected: [2]}});
  return resultado.id;
}

test('o resultado do cartão entra uma vez, na sessão da conversa principal', async () => {
  const principal = sessaoDe(envios().find((/** @type {any} */ e) => String(e.body.text).includes('pergunta da matéria')));
  const cartao = await quizRespondido('q1');
  const antes = envios().length;
  /** @type {any[]} */ const eventos = [];
  desk.onEvent((/** @type {any} */ e) => eventos.push(e));
  const feito = await desk.cardConclude({id: cartao});
  assert.equal(feito.ok, true, JSON.stringify(feito));
  assert.equal(feito.streaming, true, 'a janela espera a resposta do tutor');
  await ate(() => eventos.some((e) => e.type === 'agent_settled'), 'a resposta ao cartão');
  const novos = envios().slice(antes);
  assert.equal(novos.length, 1);
  assert.equal(sessaoDe(novos[0]), principal);
  assert.match(novos[0].url, /\/prompt$/);
  assert.match(novos[0].body.text, new RegExp(`^\\[Resultado do cartão: ${cartao}\\]\\nQuiz: [\\s\\S]*Resultado: acertou\\.`));
  assert.equal(eventos.find((e) => e.type === 'message_end')?.message.content[0].text, 'Recebi o resultado do cartão.');
  const repetido = await desk.cardConclude({id: cartao});
  assert.equal(repetido.ok, false);
  assert.equal(envios().length, antes + 1);
});

test('reabrir o app traz a conversa do livro, com a imagem, e segue na mesma sessão', async () => {
  const antes = sessaoDe(envios().find((/** @type {any} */ e) => String(e.body.text).includes('e isto?')));
  const outro = await abrirApp('dois');
  const estado = await outro.desk.livrosTutorAbrir(C);
  assert.deepEqual(falas(estado), [['user', 'e isto?'], ['assistant', 'Resposta para: e isto?']]);
  assert.equal(estado.mensagens[0].anexo.recorte, RECORTE);
  assert.equal((await outro.desk.livrosTutorAbrir(A)).esforco, 'high');
  await outro.desk.livrosTutorEnviar(C, {text: 'e depois?', ponto: null});
  assert.equal(falas(await pronta(C, outro.telas)).length, 4);
  assert.equal(sessaoDe(envios().at(-1)), antes);
});
