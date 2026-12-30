// @ts-check
/* A correção do simulado falha depois da entrega. Aqui andam o shim inteiro
   (`shim-boot.mjs`) e a tela da rodada (`no-hints-round.mjs`), com o `mesa.rs`
   e o `opencode serve` falsos: o que se confere é o que a pessoa lê na coluna
   e o que ficou em `exam-rounds.json`. Material todo inventado. */
import test, {after} from 'node:test';
import assert from 'node:assert/strict';

import {abrirApp, ate, comandosExtras, encerrar, estado, estudo, perguntar, serve} from './apoio-tutor-ferramentas.mjs';
import {instalarDomRenderer, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';

const PAGINA = 'data:image/png;base64,UEFHSU5BIElOVkVOVEFEQQ==';
const QUESTOES = ['Derive uma soma inventada.', 'Enuncie um limite inventado.'];
const GABARITO = ['Gabarito secreto um.', 'Gabarito secreto dois.'];
const NOTAS = [
  {correct: true, feedback: 'Conferido: a primeira está certa.', errorKind: 'none'},
  {correct: false, feedback: 'Faltou a hipótese na segunda.', errorKind: 'concept'},
];

/** O que o tutor falso responde em cada etapa; `null` responde certo. */
const quebrado = {key: /** @type {string|null} */ (null), grade: /** @type {string|null} */ (null)};
/** Os pedidos isolados do simulado, na ordem em que chegaram ao servidor. @type {Array<{etapa: 'questions'|'key'|'grade', corpo: any}>} */
const pedidos = [];
const vistos = new Set();
Object.defineProperty(estado, 'resposta', {configurable: true, get() {
  const envio = serve.requests.filter((/** @type {any} */ r) => r.method === 'POST' && /\/prompt$/.test(r.url)).at(-1);
  const texto = String(envio?.body?.text || '');
  if (!/"exam"|"questions":\[/.test(texto)) return 'Resposta inventada.';
  const etapa = envio.body.files?.length ? 'grade' : texto.includes('"questions":[') ? 'key' : 'questions';
  if (!vistos.has(envio)) { vistos.add(envio); pedidos.push({etapa, corpo: envio.body}); }
  if (etapa === 'questions') return JSON.stringify({questions: QUESTOES});
  if (etapa === 'key') return quebrado.key ?? JSON.stringify({key: GABARITO});
  return quebrado.grade ?? JSON.stringify({grade: NOTAS});
}});

Object.assign(comandosExtras, {
  casca_capturar_listar: () => ({permission: true, windows: [{id: '7', app: 'Xournal++', title: 'Folha inventada', bounds: {x: 0, y: 0, width: 800, height: 600}}]}),
  casca_capturar_janela: () => PAGINA,
  casca_material_gerar_pdf: () => ({ok: true, pdfBase64: Buffer.from('%PDF-1.7 inventado').toString('base64'), modelo: 'simulado'}),
  casca_curso_material_gravar: (/** @type {any} */ a) => ({nome: a.nome, caminho: `/iso/cursos/calculo/Materiais da Mesa/${a.nome}`, bytes: 10, sha256: ''}),
});

const emDias = (/** @type {number} */ n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
estado.salvo = JSON.stringify({courseId: 'calculo', studyPlan: {tasks: [], notes: '', examDismissedOn: '', exams: [{id: 'p1', name: 'Prova 1', date: emDias(3)}]}});

let {desk} = await abrirApp();
registrarGanchoNodeModules();
const doc = instalarDomRenderer();
const caixaDeAvisos = doc.createElement('div');
const procurar = doc.querySelector.bind(doc);
doc.querySelector = (/** @type {string} */ seletor) => (seletor === '#toast' ? caixaDeAvisos : procurar(seletor));
const tela = await import('../casca-real/src/study/no-hints-round.mjs');
const {S} = await import('../casca-real/src/state.mjs');
const painel = () => /** @type {any} */ (doc.querySelector('#exam-round'));
after(encerrar);

const registro = () => /** @type {any} */ (Object.values(JSON.parse(estudo.get('exam-rounds.json') || '{}'))[0]);
const botao = (/** @type {string} */ rotulo) => painel().querySelectorAll('button').find((/** @type {any} */ b) => b.textContent === rotulo);
const etapas = () => pedidos.map((p) => p.etapa);
const avisos = () => caixaDeAvisos.textContent;

/** Uma sessão nova com o simulado gerado e uma página enviada, pronto para entregar. */
async function rodadaPronta() {
  caixaDeAvisos.replaceChildren();
  quebrado.key = quebrado.grade = null;
  estudo.delete('exam-rounds.json');
  const aberta = await desk.newSession({roundExamId: 'p1'});
  Object.assign(S, {currentCourseId: 'calculo', currentSession: aberta.session});
  await desk.examRound('generate');
  await tela.roundAction('view');
  await tela.roundAction('capture');
  assert.deepEqual(registro().captures, [PAGINA]);
  pedidos.length = 0;
}

/** O que a pessoa precisa continuar vendo depois de uma correção que não saiu. */
function entregueSemNota() {
  assert.match(painel().textContent, /Rodada entregue/);
  assert.doesNotMatch(painel().textContent, /Gabarito secreto|Conferido:|Faltou a hipótese/);
  assert.equal(botao('Corrigir de novo')?.disabled, false, 'dá para pedir a correção de novo');
  assert.ok(botao('Conversar sobre a prova'), 'e para voltar à conversa');
  assert.equal(registro().phase, 'Entregue');
  assert.deepEqual(registro().captures, [PAGINA], 'a página enviada continua guardada');
  assert.deepEqual(registro().questions, QUESTOES);
  assert.equal(registro().pdf.name, 'Simulado Prova 1.pdf');
  assert.ok(registro().deliveredAt > 0);
  assert.equal(registro().grade, undefined);
}

async function corrigirDeNovo() {
  botao('Corrigir de novo').onclick();
  await ate(() => registro().grade && painel().textContent.includes(NOTAS[1].feedback), 'a correção na tela');
  assert.deepEqual(registro().grade, NOTAS);
  assert.match(painel().textContent, /1 de 2 certas/);
}

test('resposta ilegível na correção: avisa, guarda a entrega e o gabarito, e repetir corrige', async () => {
  await rodadaPronta();
  quebrado.grade = 'não consegui ler a folha';
  await tela.roundAction('submit');
  assert.match(avisos(), /O tutor não conseguiu responder\. Tente de novo\./);
  entregueSemNota();
  assert.deepEqual(registro().key, GABARITO);
  assert.deepEqual(etapas(), ['key', 'grade']);

  /* A entrega liberou o tutor: a falha não pode deixar a conversa travada. */
  assert.match(await perguntar(desk, {text: 'Posso perguntar sobre a primeira?'}), /Posso perguntar/);

  quebrado.grade = null;
  pedidos.length = 0;
  await corrigirDeNovo();
  assert.deepEqual(etapas(), ['grade'], 'o gabarito já pronto não é pedido outra vez');
  assert.deepEqual(pedidos[0].corpo.files.map((/** @type {any} */ f) => f.uri), [PAGINA], 'com a mesma página');
});

test('nota a menos do que questões: nada de correção pela metade', async () => {
  await rodadaPronta();
  quebrado.grade = JSON.stringify({grade: [NOTAS[0]]});
  await tela.roundAction('submit');
  entregueSemNota();
  quebrado.grade = null;
  await corrigirDeNovo();
});

test('falha já no gabarito: a entrega fica e repetir refaz as duas etapas', async () => {
  await rodadaPronta();
  quebrado.key = '{"key":[]}';
  await tela.roundAction('submit');
  entregueSemNota();
  assert.equal(registro().key, undefined);
  assert.deepEqual(etapas(), ['key']);
  quebrado.key = null;
  pedidos.length = 0;
  await corrigirDeNovo();
  assert.deepEqual(etapas(), ['key', 'grade']);
});

test('o disco recusa a correção pronta: ela não aparece como guardada e dá para repetir', async (t) => {
  await rodadaPronta();
  t.after(() => { delete comandosExtras.casca_estudo_gravar; });
  comandosExtras.casca_estudo_gravar = (a) => {
    if (a.nome === 'exam-rounds.json' && a.texto.includes('"grade"')) throw new Error('disco cheio (inventado)');
    estudo.set(a.nome, a.texto);
  };
  await tela.roundAction('submit');
  assert.match(avisos(), /Não foi possível guardar o simulado/);
  assert.doesNotMatch(avisos(), /disco cheio/, 'o erro técnico fica no registro');
  entregueSemNota();
  delete comandosExtras.casca_estudo_gravar;
  await corrigirDeNovo();
});

test('rede caída, app fechado e reaberto: o simulado volta entregue e corrige', async () => {
  await rodadaPronta();
  comandosExtras.casca_tutor_http = async ({metodo, rota, corpo}) => {
    if (/\/prompt$/.test(rota)) throw new Error('ECONNRESET (inventado)');
    const r = await fetch(`${serve.url}${rota}`, {method: metodo, headers: corpo == null ? {} : {'content-type': 'application/json'}, body: corpo ?? undefined});
    return {status: r.status, payload: await r.json().catch(() => null)};
  };
  await tela.roundAction('submit');
  delete comandosExtras.casca_tutor_http;
  entregueSemNota();

  /* O segundo shim sobe sem `document`, como o primeiro; depois a tela volta. */
  const documento = globalThis.document;
  ({desk} = await abrirApp('dois'));
  window.desk = desk;
  globalThis.document = documento;
  const reaberta = await desk.init();
  Object.assign(S, {currentSession: reaberta.session});
  await tela.roundAction('view');
  entregueSemNota();
  await corrigirDeNovo();
});

test('Sair da rodada pergunta antes: sem confirmar, o simulado e as páginas continuam', async () => {
  await rodadaPronta();
  const g = /** @type {any} */ (window), antes = g.confirm;
  let resposta = false;
  /** @type {string[]} */ const perguntas = [];
  g.confirm = (/** @type {string} */ texto) => { perguntas.push(texto); return resposta; };
  try {
    botao('Sair da rodada').onclick();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(perguntas.length, 1);
    assert.equal(registro().phase, 'Tentando');
    assert.deepEqual(registro().captures, [PAGINA]);
    resposta = true;
    botao('Sair da rodada').onclick();
    await ate(() => !registro() || registro().phase === 'Abandonada', 'a rodada sair');
  } finally { g.confirm = antes; }
});
