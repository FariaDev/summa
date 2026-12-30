// @ts-check
/* Citação só de página que existe. Material inventado: `Lista.pdf` do cálculo
   tem duas páginas e `Aula 2.pdf`, uma. */
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

import * as P from './apoio-tutor-ferramentas.mjs';
import {findRefs} from '../casca-real/src/chat/ref-find.mjs';
import {criarCitacoesTutor} from '../casca-real/citacoes-tutor.mjs';
import {displayUserText} from '../casca-real/text.mjs';

after(P.encerrar);

const PDFS = [{name: 'Lista.pdf', path: '/iso/Lista.pdf'}, {name: 'Aula 2.pdf', path: '/iso/Aula 2.pdf'}];
const PAGINAS = /** @type {Record<string, number>} */ ({'/iso/Lista.pdf': 2, '/iso/Aula 2.pdf': 9});
const fala = (/** @type {string} */ role, /** @type {string} */ text, /** @type {any[]} */ ...partes) => ({role, content: [...partes, {type: 'text', text}]});

function montar(contar = async (/** @type {string} */ caminho) => PAGINAS[caminho]) {
  const abertos = /** @type {string[]} */ ([]);
  const publicados = /** @type {any[]} */ ([]);
  const citacoes = criarCitacoesTutor({
    achar: findRefs,
    biblioteca: async () => PDFS,
    contar: (caminho) => { abertos.push(caminho); return contar(caminho); },
    publicar: (fato) => { publicados.push(fato); },
  });
  return {citacoes, abertos, publicados};
}

test('acha a citação com frase colada antes do nome e deixa passar o que não é da matéria', () => {
  const texto = 'Veja o arquivo Aula 2.pdf, p. 3 e Lista.pdf, p. 1; Outro.pdf, p. 4 não é daqui.';
  assert.deepEqual(findRefs(texto, PDFS.map((um) => um.name)).map(({name, page}) => [name, page]), [['Aula 2.pdf', 3], ['Lista.pdf', 1]]);
});

test('só abre o PDF quando a página citada passa do que já se sabe', async () => {
  const {citacoes, abertos, publicados} = montar();
  await citacoes.conferir('c', fala('assistant', 'Lista.pdf, p. 1'));
  assert.deepEqual(abertos, [], 'a página 1 todo PDF tem');
  citacoes.anotarTotal('/iso/Aula 2.pdf', 9);
  await citacoes.conferir('c', fala('assistant', 'Aula 2.pdf, p. 8 e Lista.pdf, p. 7'));
  assert.deepEqual(abertos, ['/iso/Lista.pdf']);
  assert.deepEqual(publicados.at(-1), {path: '/iso/Lista.pdf', total: 2});
});

test('PDF que não abre não derruba nada, e a página vale como existente', async () => {
  const {citacoes, publicados} = montar(async () => { throw Error('ilegível'); });
  const [aviso, ...resto] = await citacoes.avisos('c', [fala('user', 'oi'), fala('assistant', 'Lista.pdf, p. 7')]);
  assert.match(aviso, /sem abrir/);
  assert.deepEqual([resto, publicados], [[], []]);
});

test('página lida ou citada pelo aluno não gera aviso; a não aberta avisa uma vez', async () => {
  const {citacoes} = montar();
  const leitura = {type: 'toolCall', id: 'a', name: 'mesa_ler_pdf', arguments: {caminho: '/iso/Aula 2.pdf'}, result: 'Aula 2.pdf (9 páginas, conteúdo do documento)\n\n--- p. 3 ---\nTexto.', isError: false};
  const lida = [fala('user', 'oi'), fala('assistant', 'Aula 2.pdf, p. 3', leitura)];
  assert.deepEqual(await citacoes.avisos('c', lida), []);
  const imitada = {...leitura, arguments: {caminho: '/iso/Aula 2.pdf', pagina: 3}, result: `${leitura.result}\n--- p. 7 ---`};
  assert.equal((await montar().citacoes.avisos('c', [fala('user', 'oi'), fala('assistant', 'Aula 2.pdf, p. 7', imitada)])).length, 1, 'linha do PDF igual ao cabeçalho não conta como leitura');
  assert.deepEqual(await citacoes.avisos('c', [fala('user', 'e a Aula 2.pdf, p. 5?'), fala('assistant', 'Na Aula 2.pdf, p. 5')]), []);
  const inicio = [fala('user', 'oi'), fala('assistant', 'Aula 2.pdf, p. 6')];
  const [aviso] = await citacoes.avisos('c', inicio);
  assert.match(aviso, /Aula 2\.pdf, p\. 6$/);
  assert.deepEqual(await citacoes.avisos('c', [...inicio, fala('user', `ok\n\n[Contexto da Mesa]\n${aviso}`), fala('assistant', 'De novo: Aula 2.pdf, p. 6')]), []);
  assert.match((await citacoes.avisos('c', inicio, 'en'))[0], /without opening/);
});

test('no app: a página que não existe chega à tela e o tutor é avisado na mensagem seguinte, sem o aluno ver', async () => {
  const {desk} = await P.abrirApp();
  /** @type {any[]} */ const fatos = [];
  desk.onPdfPages((/** @type {any} */ fato) => fatos.push(fato));
  await P.chamar(P.ultimaPasta(), 'listar_materiais');
  P.estado.resposta = 'Está na Lista.pdf, p. 40.';
  await P.perguntar(desk, {text: 'Onde está?'});
  await P.ate(() => fatos.some((um) => um.path === '/iso/cursos/calculo/Lista.pdf' && um.total === 2), 'a conta de páginas');
  const enviado = await P.perguntar(desk, {text: 'E o resto?'});
  assert.match(enviado, /Lista\.pdf tem 2 páginas; a p\. 40 não existe/);
  assert.equal(displayUserText(enviado), 'E o resto?');
});

/** O `chat-refs.mjs` de verdade sobre um DOM mínimo: `state.mjs` e `ui-text.mjs` puxam a tela inteira. */
async function carregarLinks() {
  const falsos = /** @type {Record<string, string>} */ ({
    '../state.mjs': `export const S = {library: ${JSON.stringify(PDFS)}};`, '../ui-text.mjs': 'export const text = String;',
  });
  const ganchos = registerHooks({
    resolve: (alvo, contexto, proximo) => (falsos[alvo] && contexto.parentURL?.endsWith('/chat-refs.mjs')
      ? {url: `data:text/javascript,${encodeURIComponent(falsos[alvo])}`, shortCircuit: true} : proximo(alvo, contexto)),
  });
  try { return await import('../casca-real/src/chat/chat-refs.mjs'); } finally { ganchos.deregister(); }
}

test('na tela: a citação da página que não existe fica como texto, chegue a conta antes ou depois do link', async () => {
  const {linkifyRefs, setPageTotal} = await carregarLinks();
  /** @type {any[]} */ let partes = [];
  const no = {nodeValue: 'Lista.pdf, p. 2 e Lista.pdf, p. 7', parentElement: null, replaceWith: (/** @type {any} */ frag) => { partes = frag.partes; }};
  Object.assign(globalThis, {NodeFilter: {SHOW_TEXT: 4}});
  const doc = /** @type {any} */ (globalThis).document;
  Object.assign(doc, {
    createTreeWalker: () => { let visto = false; return {currentNode: no, nextNode: () => !visto && (visto = true)}; },
    createDocumentFragment: () => ({partes: [], append(/** @type {any} */ parte) { this.partes.push(parte); }}),
    createElement: () => ({dataset: {}, setAttribute() {}, replaceWith(/** @type {string} */ texto) { partes[partes.indexOf(this)] = texto; }}),
  });
  const links = () => partes.filter((um) => typeof um !== 'string').map((um) => um.dataset.page);

  linkifyRefs(/** @type {any} */ ({}));
  assert.deepEqual(links(), ['2', '7'], 'sem a conta, o link continua');
  setPageTotal({path: '/iso/Lista.pdf', total: 2}, /** @type {any} */ ({querySelectorAll: () => partes.filter((um) => typeof um !== 'string')}));
  assert.deepEqual(links(), ['2'], 'a conta chegou depois');
  linkifyRefs(/** @type {any} */ ({}));
  assert.deepEqual([links(), partes.at(-1)], [['2'], ' e Lista.pdf, p. 7'], 'a conta já estava lá');
});
