// @ts-check
/* Lojas pequenas do porte: duas ações juntas com o disco lento, e o arquivo que
   não se lê. Na 1.5.3 ler, mudar e gravar é uma coisa só. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {CURSOS, criarMesaSimulada, criarTela} from './apoio-mesa-simulada.mjs';

async function abrir() {
  const mesa = criarMesaSimulada();
  const janela = await mesa.abrirJanela();
  await mesa.esperar(criarTela(mesa, janela).abrir());
  /** As ações chegam juntas e a gravação `comando` demora. */
  const juntas = async (/** @type {string} */ comando, /** @type {Array<() => Promise<any>>} */ ...acoes) => {
    mesa.segurar(comando);
    const todas = Promise.all(acoes.map((acao) => acao()));
    await mesa.assentar();
    mesa.soltar(comando);
    return mesa.esperar(todas);
  };
  return {mesa, desk: janela.g.desk, juntas};
}
const marca = (/** @type {string} */ name) => ({mode: 'add', courseId: 'calculo', item: {name, path: '/iso/cursos/calculo/Lista.pdf', page: 1}});

test('dois favoritos guardados juntos ficam os dois', async () => {
  const {mesa, desk, juntas} = await abrir();
  await juntas('casca_bookmarks_gravar', () => desk.bookmarksSave(marca('um')), () => desk.bookmarksSave(marca('dois')));
  assert.deepEqual(mesa.disco.favoritos.calculo.map((/** @type {any} */ f) => f.name).sort(), ['dois', 'um']);
});

test('duas mudanças juntas nas Configurações ficam as duas', async () => {
  const {mesa, desk, juntas} = await abrir();
  await juntas('casca_config_gravar', () => desk.saveDesk({studyContext: false}), () => desk.setCalculatorVisible(false));
  assert.equal(mesa.disco.config.desk.studyContext, false);
  assert.equal(mesa.disco.config.desk.calculator, false);
});

test('Configurações lidas durante uma gravação já trazem o que ela muda', async () => {
  const {mesa, desk} = await abrir();
  mesa.segurar('casca_listar_pdfs');
  const lida = desk.getConfig();
  await mesa.assentar();
  mesa.segurar('casca_config_gravar');
  const calculadora = desk.setCalculatorVisible(false);
  await mesa.assentar();
  mesa.soltar('casca_listar_pdfs');
  await mesa.assentar();
  mesa.soltar('casca_config_gravar');
  await mesa.esperar(calculadora);
  assert.equal((await mesa.esperar(lida)).config.desk.calculator, false);
});

test('mudar uma chave enquanto as Configurações salvam não desfaz a matéria nova', async () => {
  const {mesa, desk, juntas} = await abrir();
  const nova = {id: 'algebra', name: 'Álgebra', path: '/iso/cursos/algebra'};
  const {config} = await mesa.esperar(desk.getConfig());
  await juntas('casca_config_gravar',
    () => desk.saveConfig({...config, courses: [...CURSOS, nova]}), () => desk.setCalculatorVisible(false));
  assert.deepEqual(mesa.disco.config.courses.map((/** @type {any} */ c) => c.id), ['calculo', 'fisica', 'algebra']);
});

test('a pergunta de seção já respondida no livro não volta', async () => {
  const {mesa, desk} = await abrir();
  const id = 'ab'.repeat(32);
  const b64 = (/** @type {any} */ v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64');
  mesa.disco.livros.set(`${id}/indice.json`, b64({versao: 99, titulo: 'Cálculo', paginas: 3, secoes: [{titulo: 'Limites', pagina: 1, nivel: 1}], origemSumario: 'marcadores',
    blocos: [{pagina: 1, passo: 1, tipo: 'texto', texto: 'Limite é aproximação.', caixa: [0, 0, 1, 1]}], paginasRespostas: [], operacoes: []}));
  mesa.disco.livros.set(`${id}/quiz-secoes.json`, b64({1: true}));
  assert.equal(await mesa.esperar(desk.livrosQuizAbrir(id, 1)), null);
  assert.ok(mesa.disco.livros.has(`${id}/quiz-secoes.json`));
});

/** Um quiz do tutor na conversa da tela. */
async function comQuiz() {
  const m = await abrir();
  const {session} = await m.mesa.esperar(m.desk.init());
  m.mesa.emitir('casca-mesa-pedido', {id: 'p1', conversa: String(session).split('/').pop()?.replace(/^opencode-|\.json$/g, ''),
    kind: 'card', cardKind: 'quiz', question: '2+2?', options: [{label: '3'}, {label: '4'}], correctAnswer: '4'});
  const [card] = await m.mesa.esperar((async () => { for (;;) { const c = await m.desk.cardList(); if (c.length) return c; } })());
  return {...m, card, guardado: () => m.desk.cardList().then((/** @type {any[]} */ c) => c[0])};
}

test('o rascunho atrasado de uma escolha não apaga a resposta do cartão', async () => {
  const {mesa, desk, juntas, card, guardado} = await comQuiz();
  await juntas('casca_estudo_ler', 
    () => desk.cardAnswer({id: card.id, answer: {selected: [2]}}), () => desk.cardDraft({id: card.id, draft: {selected: [1]}}));
  assert.equal((await mesa.esperar(guardado())).answered, true);
});

test('dois nomes dados juntos na biblioteca de conversas ficam os dois', async () => {
  const {mesa, desk, juntas} = await abrir();
  await mesa.esperar(desk.connect());
  await mesa.esperar(desk.newSession(null));
  const lista = await mesa.esperar(desk.libraryChats());
  assert.ok(lista.length >= 2);
  await juntas('casca_estudo_gravar', ...lista.slice(0, 2).map((/** @type {any} */ x, /** @type {number} */ i) => () => desk.libraryChatUpdate({id: x.id, patch: {title: `nome ${i}`}})));
  const titulos = (await mesa.esperar(desk.libraryChats())).map((/** @type {any} */ x) => x.title);
  assert.deepEqual(titulos.filter((/** @type {string} */ t) => t.startsWith('nome')).sort(), ['nome 0', 'nome 1']);
});

test('duas mudanças juntas nas opções do backup ficam as duas', async () => {
  const {mesa, desk, juntas} = await abrir();
  /** @type {any} */ let config = {};
  mesa.extras.casca_copia_config_ler = () => config;
  mesa.extras.casca_copia_config_gravar = (a) => { config = JSON.parse(a.texto); return config; };
  await juntas('casca_copia_config_gravar', () => desk.backupConfig({keep: 5}), () => desk.backupConfig({intervalHours: 12}));
  assert.deepEqual(config, {keep: 5, intervalHours: 12});
});

const estadoDaMesa = (/** @type {Record<string, any>} */ mais = {}) => ({draft: '', theme: 'light', study: {title: '', xopp: ''}, pdfs: [], ...mais});

test('o estudo salvo enquanto o caderno era conferido fica com o nome', async () => {
  const {mesa, desk} = await abrir();
  mesa.segurar('casca_xopp_canonico');
  const salvo = desk.save(estadoDaMesa({study: {title: 'Lista 3', xopp: '/iso/a.xopp'}}));
  await mesa.assentar();
  const topo = desk.sidechatAlwaysOnTop(true);
  await mesa.assentar();
  mesa.soltar('casca_xopp_canonico');
  await mesa.esperar(Promise.all([salvo, topo]));
  assert.equal(JSON.parse(String(mesa.disco.estadoJson)).study.title, 'Lista 3');
});

const GERADO = () => ({ok: true, pdfBase64: Buffer.from('%PDF-1.7 aula').toString('base64'), modelo: 'livre', opcoes: null});

test('a primeira matéria, antes de qualquer troca, guarda o PDF do tutor', async () => {
  const {mesa, desk} = await abrir();
  mesa.extras.casca_material_gerar_pdf = GERADO;
  const {material} = await mesa.esperar(desk.courseSaveMaterial({title: 'Aula', markdown: '# Aula'}));
  assert.equal(material.path, '/iso/cursos/calculo/Materiais da Mesa/Aula.pdf');
});

test('o que muda enquanto o PDF da matéria é gerado não volta atrás', async () => {
  const {mesa, desk} = await abrir();
  mesa.extras.casca_material_gerar_pdf = GERADO;
  mesa.segurar('casca_material_gerar_pdf');
  const pdf = desk.courseSaveMaterial({title: 'Aula', markdown: '# Aula'});
  await mesa.assentar();
  await mesa.esperar(desk.save(estadoDaMesa({draft: 'escrito durante', theme: 'dark'})));
  mesa.soltar('casca_material_gerar_pdf');
  await mesa.esperar(pdf);
  const {draft, theme} = JSON.parse(String(mesa.disco.estadoJson));
  assert.deepEqual({draft, theme}, {draft: 'escrito durante', theme: 'dark'});
});
