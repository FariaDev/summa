// @ts-check
/* Caderno de revisão: o que o aluno escreve é guardado como está, só sai quando
   ele confirma, e a sugestão do tutor não passa por cima do que ele digitou. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {instalarDeskFake, instalarDomRenderer, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';

registrarGanchoNodeModules();
const doc = instalarDomRenderer();
const g = /** @type {any} */ (globalThis);
/** @type {Map<string, Function[]>} */
const ouvintes = new Map();
g.window.addEventListener = (/** @type {string} */ n, /** @type {Function} */ fn) => ouvintes.set(n, [...(ouvintes.get(n) || []), fn]);
const resposta = {confirmar: true};
g.confirm = () => resposta.confirmar;

/* Num navegador, o campo nasce com o texto de dentro (ou com o atributo). */
const criar = doc.createElement.bind(doc);
doc.createElement = (/** @type {string} */ tag) => {
  const el = criar(tag);
  el.before = (/** @type {any[]} */ ...nos) => { for (const no of nos) el.parentNode.insertBefore(no, el); };
  if (tag === 'textarea' || tag === 'input') {
    /** @type {string|null} */
    let digitado = null;
    Object.defineProperty(el, 'value', {configurable: true,
      get: () => digitado ?? (tag === 'textarea' ? el.textContent : el.getAttribute('value') ?? ''),
      set: (v) => { digitado = String(v); }});
    el.setSelectionRange = () => {};
  }
  return el;
};

/** O host: a lista guardada e a agenda dela. */
const host = {
  /** @type {any[]} */ itens: [],
  /** @type {any[]} */ pedidos: [],
  /** @type {any[]} */ cancelados: [],
  /** @type {(valor: any) => void} */ sugerir: () => {},
  pedida: '',
  falhar: false,
};
let numero = 0;
const agendado = (/** @type {any} */ item) => ({id: `r${++numero}`, dueNow: true, active: true, nextLabel: 'hoje', interval: 0, ...item});
instalarDeskFake({
  onSaveFlush() {},
  studyReviewToday: async () => ({all: host.itens, summary: {due: host.itens.filter((i) => i.dueNow).length}}),
  studyReviewGrade: async (/** @type {any} */ {id, result}) => {
    host.pedidos.push({nota: id, result});
    const item = host.itens.find((i) => i.id === id);
    item.dueNow = false;
    return {item: {history: [{result, at: 7, kind: ''}]}};
  },
  studyReviewKind: async (/** @type {any} */ pedido) => { host.pedidos.push(pedido); return {kind: pedido.kind}; },
  reviewSave: async (/** @type {any} */ pedido) => {
    if (host.falhar) throw Error('disco cheio');
    host.pedidos.push(pedido);
    const mesmo = (/** @type {any} */ i) => i.question === (pedido.key || pedido.item).question;
    if (pedido.mode === 'add') host.itens = [...host.itens, agendado(pedido.item)];
    if (pedido.mode === 'edit') host.itens = host.itens.map((i) => (mesmo(i) ? {...i, ...pedido.item} : i));
    if (pedido.mode === 'remove') host.itens = host.itens.filter((i) => !mesmo(i));
    return host.itens;
  },
  reviewDraft: (/** @type {any} */ {id}) => new Promise((ok) => { host.pedida = id; host.sugerir = ok; }),
  reviewDraftCancel: async (/** @type {string} */ id) => { if (id) host.cancelados.push(id); },
});

/* A janela: o diálogo com o formulário dentro, como no `casca.html`. */
const vista = /** @type {any} */ (doc.querySelector('#review-view'));
const dialogo = /** @type {any} */ (doc.querySelector('#review-dialog'));
dialogo.append(doc.querySelector('#review-form'));
dialogo.showModal = () => { dialogo.open = true; };
const procurar = dialogo.querySelector.bind(dialogo);
/* O DOM falso não filtra `[aria-pressed=true]` sem aspas. */
dialogo.querySelector = (/** @type {string} */ s) => (s.endsWith('[aria-pressed=true]')
  ? dialogo.querySelectorAll('.review-kind-chip').find((/** @type {any} */ c) => c.getAttribute('aria-pressed') === 'true') || null
  : procurar(s));

g.Option = class { constructor(/** @type {string} */ texto = '', /** @type {string} */ valor = texto) { return Object.assign(doc.createElement('option'), {textContent: texto, value: valor}); } };

const {S} = await import('../casca-real/src/state.mjs');
const {activateReview, deactivateReview, openReviewDialog, openReviewFromMessage} = await import('../casca-real/src/review.mjs');

const assentar = async () => { for (let i = 0; i < 20; i++) await new Promise((ok) => setImmediate(ok)); };
const campo = (/** @type {string} */ id) => dialogo.querySelector(`#review-${id}`);
const digitar = (/** @type {string} */ id, /** @type {string} */ texto) => {
  campo(id).value = texto;
  dialogo.dispatchEvent({type: 'input', target: campo(id)});
};
const fechar = async (/** @type {'ok'|'cancel'} */ como) => {
  dialogo.open = false; dialogo.returnValue = como;
  dialogo.dispatchEvent({type: 'close', currentTarget: dialogo});
  await assentar();
};
const clicar = async (/** @type {string} */ seletor) => {
  const botao = vista.querySelector(seletor);
  assert.ok(botao, `não há ${seletor} na tela`);
  vista.dispatchEvent({type: 'click', target: botao, preventDefault() {}});
  await assentar();
};
const mostrada = () => vista.querySelector('.review-question')?.textContent;
const salvos = () => host.pedidos.filter((p) => p.mode);

async function abrir(/** @type {any[]} */ itens = []) {
  deactivateReview();
  host.itens = itens.map(agendado); host.pedidos = []; host.cancelados = []; resposta.confirmar = true;
  S.workspace = {kind: 'course', id: 'calc'}; S.currentCourseId = 'calc';
  S.reviewItems = host.itens;
  S.capabilities = {reviewDraft: true};
  activateReview('review'); await assentar();
}
const cartao = (/** @type {string} */ question) => ({question, attempt: 'dividi por x', solution: '', difficulty: 'fatorar', errorKind: '',
  ref: {name: 'limites.pdf', page: 3, path: '/cursos/calc/limites.pdf'}});

test('o que foi escrito no diálogo é guardado na matéria e aparece na revisão', async () => {
  await abrir();
  openReviewDialog();
  digitar('question', 'Calcule o limite');
  digitar('attempt', 'substituí direto');
  digitar('difficulty', 'indeterminação');
  await fechar('ok');
  const [p] = salvos();
  assert.deepEqual([p.mode, p.courseId, p.item.question, p.item.attempt, p.item.difficulty],
    ['add', 'calc', 'Calcule o limite', 'substituí direto', 'indeterminação']);
  assert.equal(mostrada(), 'Calcule o limite');
});

test('Cancelar o diálogo não guarda nada', async () => {
  await abrir();
  openReviewDialog();
  digitar('question', 'desisti');
  await fechar('cancel');
  assert.deepEqual(salvos(), []);
});

test('Esc depois de já ter guardado uma vez não guarda de novo', async () => {
  await abrir();
  openReviewDialog();
  digitar('question', 'primeira');
  await fechar('ok');
  openReviewDialog();
  digitar('question', 'desisti');
  await fechar(dialogo.returnValue);
  assert.deepEqual(host.itens.map((i) => i.question), ['primeira']);
});

test('editar abre com o texto guardado e salva sobre o mesmo cartão', async () => {
  await abrir([cartao('Derive x²')]);
  await clicar('.review-edit');
  assert.deepEqual(['question', 'attempt', 'difficulty'].map((c) => campo(c).value), ['Derive x²', 'dividi por x', 'fatorar']);
  digitar('question', 'Derive x³');
  await fechar('ok');
  const [p] = salvos();
  assert.deepEqual([p.mode, p.key.question, p.item.question, p.item.attempt, p.item.ref.page], ['edit', 'Derive x²', 'Derive x³', 'dividi por x', 3]);
  assert.deepEqual(host.itens.map((i) => i.question), ['Derive x³']);
});

test('se não deu para gravar, o diálogo volta com o texto e tentar de novo funciona', async () => {
  await abrir([cartao('Derive x²')]);
  host.falhar = true;
  openReviewDialog();
  digitar('question', 'Calcule o limite');
  digitar('attempt', 'não pode sumir');
  await fechar('ok');
  assert.deepEqual([dialogo.open, campo('question').value, campo('attempt').value], [true, 'Calcule o limite', 'não pode sumir']);
  await fechar('cancel');
  await clicar('.review-edit');
  digitar('question', 'Derive x³');
  await fechar('ok');
  assert.deepEqual([dialogo.open, campo('question').value], [true, 'Derive x³']);
  host.falhar = false;
  await fechar('ok');
  assert.deepEqual([salvos().length, salvos()[0].key.question, host.itens.map((i) => i.question)], [1, 'Derive x²', ['Derive x³']]);
});

test('remover tira o cartão sem perguntar: o aviso traz o Desfazer', async () => {
  await abrir([cartao('Fica?')]);
  resposta.confirmar = false;
  await clicar('.review-remove');
  assert.deepEqual(host.itens, []);
  assert.equal(mostrada(), undefined);
});

test('a nota vai para o cartão revisado e passa ao seguinte', async () => {
  await abrir([cartao('primeira'), cartao('segunda')]);
  const [um] = host.itens;
  await clicar('.review-reveal');
  await clicar('.review-grade[data-result="bom"]');
  assert.deepEqual(host.pedidos, [{nota: um.id, result: 'bom'}]);
  assert.equal(mostrada(), 'segunda');
});

test('a pilha de cartas é só de quem acabou de revisar', async () => {
  await abrir([]);
  assert.equal(vista.querySelector('.card-pile'), null);
  await abrir([{...cartao('já em dia')}]);
  host.itens[0].dueNow = false;
  deactivateReview(); activateReview('review'); await assentar();
  assert.equal(vista.querySelector('.card-pile'), null, 'nada vencido, nada revisado');
  host.itens[0].dueNow = true;
  deactivateReview(); activateReview('review'); await assentar();
  await clicar('.review-reveal');
  await clicar('.review-grade[data-result="bom"]');
  assert.equal(vista.querySelectorAll('.card-pile').length, 1);
  assert.equal(vista.querySelector('.review-empty-title').textContent, 'Por hoje é só');
  deactivateReview(); activateReview('review'); await assentar();
  assert.equal(vista.querySelector('.card-pile'), null, 'reaberto, volta a tela de sempre');
});

test('Errei segura o cartão até o tipo do erro, que fica nele', async () => {
  await abrir([cartao('primeira'), cartao('segunda')]);
  const [um] = host.itens;
  await clicar('.review-reveal');
  await clicar('.review-grade[data-result="errei"]');
  assert.equal(mostrada(), 'primeira');
  const chip = vista.querySelectorAll('.review-kind-chip')[0];
  chip.dispatchEvent({type: 'click'}); await assentar();
  assert.deepEqual(host.pedidos.at(-1), {id: um.id, at: 7, kind: chip.dataset.kind});
  vista.querySelector('.review-kind-next').dispatchEvent({type: 'click'}); await assentar();
  assert.equal(mostrada(), 'segunda');
});

test('Refazer e Parecido levam a questão ao campo do chat', async () => {
  await abrir([cartao('Integre cos x')]);
  for (const botao of ['.review-redo', '.review-similar']) {
    const chat = /** @type {any} */ (doc.getElementById('composer-field'));
    chat.value = ''; chat.setSelectionRange = () => {};
    await clicar(botao);
    assert.match(chat.value, /Integre cos x/);
  }
});

const resposta_do_tutor = () => Object.assign(doc.createElement('div'), {_raw: 'A regra da cadeia diz…'});
const sugestao = {question: 'sugestão de questão', attempt: 'sugestão de tentativa', difficulty: 'sugestão de dificuldade', errorKind: ''};

test('a sugestão do tutor preenche o vazio e não passa por cima do que foi digitado', async () => {
  await abrir();
  openReviewFromMessage(resposta_do_tutor());
  digitar('question', 'minha questão');
  host.sugerir(sugestao); await assentar();
  assert.deepEqual(['question', 'attempt', 'difficulty'].map((c) => campo(c).value),
    ['minha questão', 'sugestão de tentativa', 'sugestão de dificuldade']);
});

test('sugestão que chega atrasada não entra no diálogo seguinte', async () => {
  await abrir();
  openReviewFromMessage(resposta_do_tutor());
  const atrasada = host.sugerir;
  await fechar('cancel');
  assert.ok(host.cancelados.includes(host.pedida), 'o pedido de sugestão é cancelado');
  openReviewDialog();
  atrasada(sugestao); await assentar();
  assert.deepEqual(['question', 'attempt', 'difficulty'].map((c) => campo(c).value), ['', '', '']);
});

test('trocar de matéria com o Caderno aberto mostra os cartões dela', async () => {
  await abrir([cartao('de cálculo')]);
  host.itens = [agendado(cartao('de física'))];
  S.currentCourseId = 'fisica';
  for (const fn of ouvintes.get('desk-workspace') || []) fn();
  await assentar();
  assert.equal(mostrada(), 'de física');
});
