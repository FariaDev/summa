// @ts-check
/* A lista de sessões também acha pelo que foi dito dentro delas. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {connectSessionSearch, foundSpeech, initSessionSwitcher, resetSessionSearch} from '../casca-real/src/tutor/session-switcher.mjs';
import {montarFixtureBusca, subirCascaBusca} from './ajuda-busca-corpus-fiel.mjs';

const espera = (ms = 5) => new Promise((ok) => setTimeout(ok, ms));

/* DOM falso: só o que a lista usa (campo, linhas, prévia e o "nenhuma"). */
class No {
  /** @param {string} tag @param {string} [texto] */
  constructor(tag, texto = '') {
    this.tag = tag; this.texto = texto; this.id = ''; this.className = ''; this.value = '';
    this.hidden = false; this.rolou = 0;
    /** @type {No[]} */ this.filhos = [];
    /** @type {No|null} */ this.pai = null;
    /** @type {Record<string, string>} */ this.dataset = {};
    /** @type {Record<string, string>} */ this.atributos = {};
    /** @type {Record<string, (e: any) => void>} */ this.ouvintes = {};
    const classes = () => this.className.split(' ').filter(Boolean);
    this.classList = {
      contains: (/** @type {string} */ c) => classes().includes(c),
      toggle: (/** @type {string} */ c, /** @type {boolean} */ on) => {
        this.className = [...classes().filter((x) => x !== c), ...(on ? [c] : [])].join(' ');
      },
    };
  }
  /** @returns {string} */
  get textContent() { return this.texto + this.filhos.map((filho) => filho.textContent).join(''); }
  set textContent(valor) { this.filhos = []; this.texto = String(valor); }
  /** @param {...No} nos */
  append(...nos) { for (const no of nos) { no.remove(); no.pai = this; this.filhos.push(no); } }
  /** @param {...No} nos */
  replaceChildren(...nos) { this.filhos = []; this.texto = ''; this.append(...nos); }
  remove() { if (this.pai) this.pai.filhos = this.pai.filhos.filter((no) => no !== this); this.pai = null; }
  /** @param {string} seletor @returns {No[]} */
  querySelectorAll(seletor) {
    const alvo = seletor.split(' ').at(-1) || '';
    const bate = (/** @type {No} */ no) => (alvo.startsWith('[data-')
      ? no.dataset[alvo.slice(6, -1)] !== undefined
      : alvo.split(':')[0].split('.').slice(1).every((classe) => no.classList.contains(classe))
        && !(alvo.includes(':not([hidden])') && no.hidden));
    return this.filhos.flatMap((filho) => [...(bate(filho) ? [filho] : []), ...filho.querySelectorAll(seletor)]);
  }
  /** @param {string} seletor */
  querySelector(seletor) { return this.querySelectorAll(seletor)[0] || null; }
  /** @param {string} nome @param {string} valor */
  setAttribute(nome, valor) { this.atributos[nome] = valor; }
  /** @param {string} nome */
  removeAttribute(nome) { delete this.atributos[nome]; }
  /** @param {string} tipo @param {(e: any) => void} ouvinte */
  addEventListener(tipo, ouvinte) { this.ouvintes[tipo] = ouvinte; }
  focus() {}
  scrollIntoView() { this.rolou += 1; }
  click() { this.ouvintes.click?.({}); }
}

const pop = new No('div');
const campo = new No('input');
const lista = new No('div');
/** @type {Record<string, No>} */
const porId = {'conversations-pop': pop, 'conv-search': campo, 'conv-list': lista};
Object.assign(globalThis, {document: {
  getElementById: (/** @type {string} */ id) => porId[id] || null,
  querySelectorAll: (/** @type {string} */ s) => lista.querySelectorAll(s),
  querySelector: (/** @type {string} */ s) => lista.querySelector(s),
  createElement: (/** @type {string} */ tag) => new No(tag),
  createTextNode: (/** @type {string} */ texto) => new No('#text', texto),
}});

/** @param {string} nome @param {string} titulo @param {string} [previa] */
function linha(nome, titulo, previa) {
  const botao = new No('button');
  botao.className = 'conv-row';
  botao.dataset.id = `/dados/conversations/${nome}.json`;
  botao.dataset.search = `${titulo} ${previa || ''}`;
  for (const [classe, texto] of [['conv-title', titulo], ['conv-preview', previa]]) {
    if (!texto) continue;
    const parte = new No('span', texto);
    parte.className = String(classe);
    parte.dataset.text = texto;
    botao.append(parte);
  }
  return botao;
}

const fala = (/** @type {string} */ nome, /** @type {number|string} */ i, /** @type {string} */ snippet) => ({id: `cv:${nome}:${i}`, fileName: `${nome}.json`, snippet});

/** @param {(pedido: any) => any} responder */
function montar(responder) {
  const r = {pedidos: /** @type {any[]} */ ([]), abertos: /** @type {string[]} */ ([]), normais: /** @type {string[]} */ ([]), erros: 0, materia: 'calc'};
  const linhas = [linha('a', 'Derivadas', 'primeira aula'), linha('b', 'Integrais', 'começo da conversa'), linha('c', 'Série de Taylor')];
  linhas[1].className += ' current';
  lista.replaceChildren(...linhas);
  pop.hidden = false;
  for (const botao of linhas) {
    botao.addEventListener('click', () => {
      const speech = foundSpeech(/** @type {any} */ (botao));
      if (speech) speech(); else r.normais.push(botao.dataset.id);
    });
  }
  connectSessionSearch({
    search: async (pedido) => { r.pedidos.push(pedido); return responder(pedido); },
    open: (hit) => r.abertos.push(hit.id), courseId: () => r.materia, onError: () => { r.erros += 1; }, waitMs: 0,
  });
  initSessionSwitcher();
  resetSessionSearch();
  return r;
}
const digitar = (/** @type {string} */ texto) => { campo.value = texto; campo.ouvintes.input({}); };
const tecla = (/** @type {string} */ key) => campo.ouvintes.keydown({key, preventDefault() {}});
const visiveis = () => lista.querySelectorAll('.conv-row').filter((no) => !no.hidden);
const titulos = () => visiveis().map((no) => no.querySelector('.conv-title')?.textContent);
const previas = () => visiveis().map((no) => no.querySelector('.conv-preview')?.textContent || '');
const ativa = () => lista.querySelectorAll('.conv-row').find((no) => no.classList.contains('active'));
const nenhuma = () => !!lista.querySelector('.conv-none');

test('o título responde na hora; o texto entra abaixo, uma linha por sessão, sem tirar a marcada', async () => {
  const r = montar(() => ({hits: [
    fala('c', 't', 'limite'), fala('c', 4, 'o limite do resto'), fala('c', 5, 'outro limite'),
    fala('b', 1, 'o limite lateral'), fala('fora', 0, 'limite'),
  ]}));
  digitar('l');
  await espera();
  assert.equal(r.pedidos.length, 0, 'uma letra não busca no texto');
  digitar('limite');
  assert.equal(nenhuma(), false, '"nenhuma" espera a busca terminar');
  await espera();
  assert.deepEqual(r.pedidos, [{query: 'limite', scope: {sources: ['conversa'], courses: ['calc']}, limit: 50}]);
  assert.deepEqual(titulos(), ['Integrais', 'Série de Taylor']);
  assert.deepEqual(previas(), ['o limite lateral', 'o limite do resto'], 'a fala vale mais que o achado no título');
  assert.ok(visiveis()[1].querySelector('.conv-preview')?.filhos.some((no) => no.tag === 'mark' && no.textContent === 'limite'));
  assert.equal(ativa(), visiveis()[0]);
  assert.equal(campo.atributos['aria-activedescendant'], ativa()?.id);
  assert.equal(ativa()?.atributos['aria-selected'], 'true');
  tecla('ArrowDown');
  tecla('Enter');
  assert.deepEqual(r.abertos, ['cv:c:4']);
  digitar('');
  assert.deepEqual(titulos(), ['Derivadas', 'Integrais', 'Série de Taylor'], 'limpar volta à ordem e tira os trechos');
  assert.deepEqual(previas(), ['primeira aula', 'começo da conversa', '']);
});

test('quem bate no título vem primeiro, abre como sempre e continua marcada quando o texto chega', async () => {
  const r = montar(() => ({hits: [fala('a', 1, 'integral por partes'), fala('b', 0, 'integral')]}));
  digitar('integr');
  const marcada = ativa();
  assert.deepEqual(titulos(), ['Integrais']);
  const rolagens = marcada?.rolou;
  await espera();
  assert.deepEqual(titulos(), ['Integrais', 'Derivadas'], 'sem repetir quem bateu no título');
  assert.equal(ativa(), marcada);
  assert.equal(marcada?.rolou, rolagens);
  assert.deepEqual(previas(), ['começo da conversa', 'integral por partes']);
  marcada?.click();
  assert.deepEqual([r.normais, r.abertos], [['/dados/conversations/b.json'], []]);
});

test('acento e caixa como no resto, e o começo do trecho é aparado para a palavra aparecer', async () => {
  montar(() => ({hits: [fala('c', 1, 'uma introdução bem comprida antes de chegar na Convergência')]}));
  digitar('CONVERGENCIA');
  await espera();
  assert.match(previas()[0], /^….{0,14}Convergência$/);
});

test('resposta velha não troca a nova; limpar e fechar cancelam', async () => {
  const soltar = /** @type {Record<string, (v: any) => void>} */ ({});
  const r = montar((pedido) => new Promise((ok) => { soltar[pedido.query] = ok; }));
  digitar('re');
  await espera();
  digitar('resto');
  await espera();
  soltar.resto({hits: [fala('c', 1, 'o resto novo')]});
  await espera();
  soltar.re({hits: [fala('a', 1, 'o resto velho')]});
  await espera();
  assert.deepEqual(previas(), ['o resto novo']);
  digitar('outra');
  assert.deepEqual(titulos(), [], 'trecho que não contém o texto novo some na hora');
  digitar('');
  await espera();
  assert.equal(r.pedidos.length, 2, 'limpar antes da espera não busca');
  digitar('fecha');
  pop.hidden = true;
  await espera();
  assert.equal(r.pedidos.length, 2, 'lista fechada não busca');
});

test('falha na busca mantém o filtro por título e só então diz "nenhuma"', async () => {
  const r = montar(() => { throw Error('disco'); });
  digitar('deriv');
  await espera();
  assert.deepEqual([titulos(), r.erros], [['Derivadas'], 1]);
  digitar('zzz');
  assert.equal(nenhuma(), false);
  await espera();
  assert.equal(nenhuma(), true);
  assert.equal(campo.atributos['aria-activedescendant'], undefined);
});

test('a busca do porte respeita a matéria pedida na fonte conversa', async (t) => {
  const fx = montarFixtureBusca();
  t.after(() => fx.limpar());
  const casca = await subirCascaBusca(fx, 'conversa-materia');
  await casca.desk.init();
  for (const [materia, achou] of [['fisica', true], ['calculo', false]]) {
    const r = await casca.desk.studySearch({query: 'rampa', scope: {sources: ['conversa'], courses: [materia]}, limit: 50});
    assert.equal(r.hits.length > 0, achou, String(materia));
    assert.ok(r.hits.every((/** @type {any} */ hit) => hit.courseId === materia && hit.fileName.endsWith('.json')));
  }
});
