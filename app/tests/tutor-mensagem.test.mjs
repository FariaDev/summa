// @ts-check
/* O que vai ao tutor junto da fala do aluno: a peça do "Perguntar aqui"
   (`piece-ask-host.cjs`), o contexto de estudo e a captura (`studycontext.cjs`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gzipSync} from 'node:zlib';
import * as P from './apoio-tutor-ferramentas.mjs';
import {TEXTOS_CADERNO_ANEXADO, contextoDaMensagem} from '../casca-real/contexto-estudo.mjs';
import {INSTRUCOES_MENCAO, blocoDeMencoes} from '../casca-real/mencoes-tutor.mjs';
import {attachedNotebooks} from '../casca-real/src/notebook-facts.mjs';
import {displayUserText} from '../casca-real/text.mjs';

/* O caderno escolhido pela Mesa, com o que o Rust leria dele. */
const XOPP = '/materias/calculo/listas/lista 1.xopp';
Object.assign(P.comandosExtras, {
  casca_escolher: () => ({escolhido: XOPP, caminho: XOPP}),
  ler_xopp: () => gzipSync('<xournal><page width="600" height="800"><background type="solid"/><layer><text>rascunho inventado</text></layer></page></xournal>').toString('base64'),
  casca_stat_simples: () => ({ehArquivo: true, tamanho: 10, mtimeMs: 1}),
  casca_caderno_exportar: () => ({png: 'QUJD', backgroundIgnored: false}),
});
const {desk} = await P.abrirApp();
test.after(P.encerrar);
const PECA = {pecaId: 'act-1', rotulo: 'Roteiro · linha 2 · passo 3 de 9', linhas: [['Linha', '2: x = 1'], ['Estado', 'x vale 1']], passo: 3, ramo: false};

test('"Perguntar aqui" leva a peça, o passo e as linhas que o aluno viu', async () => {
  const texto = await P.perguntar(desk, {text: 'por que aqui?', pieceAsk: PECA});
  assert.ok(texto.startsWith('por que aqui?\n\n[Peça na Mesa: act-1 · passo 3]\nLinha: 2: x = 1\nEstado: x vale 1'), texto);
});

test('sem chip não vai bloco, e chip fora do formato é recusado sem enviar', async () => {
  assert.doesNotMatch(await P.perguntar(desk, {text: 'oi'}), /Peça/);
  const antes = P.envios().length;
  for (const torto of [{...PECA, passo: 0}, {...PECA, pecaId: 'a\nb'}, {...PECA, linhas: []}, {...PECA, linhas: [['Linha', 'x'.repeat(601)]]}]) {
    await assert.rejects(desk.prompt({text: 'oi', attemptId: 'torto', pieceAsk: torto}), /Pergunta da peça inválida/);
  }
  assert.equal(P.envios().length, antes);
  assert.match(await P.perguntar(desk, {text: 'e agora?', pieceAsk: PECA}), /passo 3/, 'a recusa não trava o próximo envio');
});

test('a menção `@` vira instrução logo depois da fala, antes da peça e do contexto, e some da bolha', async () => {
  const texto = await P.perguntar(desk, {text: 'mostre a reta', mentions: ['geogebra', 'atividade', 'geogebra'], pieceAsk: PECA, refs: [{path: '/materias/calculo/apostila.pdf', page: 4}]});
  assert.ok(texto.startsWith(['mostre a reta', '',
    '[Ferramenta pedida na Mesa: geogebra, atividade]',
    'O aluno pediu a ferramenta geogebra: use-a nesta resposta, em vez de só descrever a construção. O aluno pediu uma atividade: use a ferramenta criar_atividade com kind "atividade" nesta resposta, para ele prever e conferir.', '',
    '[Peça na Mesa: act-1 · passo 3]'].join('\n')), texto);
  assert.ok(texto.indexOf('[Contexto da Mesa]') > texto.indexOf('[Peça na Mesa'), texto);
  assert.equal(displayUserText(texto), 'mostre a reta');
  assert.doesNotMatch(await P.perguntar(desk, {text: 'oi', mentions: []}), /Ferramenta pedida/);
});

test('menção que a Mesa não ofereceu é recusada sem enviar', async () => {
  const antes = P.envios().length;
  await assert.rejects(desk.prompt({text: 'oi', attemptId: 'torta', mentions: ['rm']}), /Ferramenta "rm" desconhecida; esperado um de geogebra/);
  await assert.rejects(desk.prompt({text: 'oi', attemptId: 'torta', mentions: 'geogebra'}), /Menções inválidas/);
  assert.equal(P.envios().length, antes);
});

test('a instrução da menção sai no idioma do tutor, com os textos do catálogo da 1.5.3', () => {
  assert.equal(blocoDeMencoes(['pdf'], 'en'), '\n\n[Ferramenta pedida na Mesa: pdf]\nThe student asked for a PDF: use the criar_pdf tool in this reply.');
  for (const [idioma, textos] of Object.entries(INSTRUCOES_MENCAO)) {
    const catalogo = JSON.parse(fs.readFileSync(new URL(`../casca-real/src/locales/${idioma}.json`, import.meta.url), 'utf8'));
    for (const [id, texto] of Object.entries(textos)) assert.equal(texto, catalogo[`mention.${id}.instruction`]);
  }
});

const CONTEXTO = `[Contexto da Mesa]\n- matéria: Cálculo\n- exercício ativo: Questão 3\n- rascunho Xournal++ aberto: ${XOPP}`;
const FOTO = {dataUrl: 'data:image/png;base64,AA==', capturedAt: Date.UTC(2026, 11, 20, 15, 4), app: 'Xournal++'};
const estudar = async (/** @type {any} */ study) => desk.save({courseId: 'calculo', activeCourseId: 'calculo', study});
const janela = 'captura desta mensagem: janela do Xournal\\+\\+ às \\d\\d:\\d\\d';

test('a conversa principal informa matéria, exercício e caderno, e o caderno abre no ler_caderno', async () => {
  await desk.pickXopp();
  await estudar({title: 'Questão 3', xopp: XOPP});
  assert.equal(await P.perguntar(desk, {text: 'travei'}), `travei\n\n${CONTEXTO}`);
  const lido = await P.chamar(P.ultimaPasta(), 'ler_caderno', {caminho: XOPP, pagina: 1});
  assert.equal(lido.erro, false, lido.texto);
  assert.match(lido.texto, /rascunho inventado/);
});

test('o caderno anexado vai com caminho e página, depois dos PDFs, e a bolha só mostra nome e página', async () => {
  const pdf = {name: 'Lista.pdf', path: '/iso/cursos/calculo/Lista.pdf', pages: 2};
  P.comandosExtras.casca_chat_pdf_autorizar = (a) => ({pdfs: a.pdfs, ignorados: []});
  const recorte = {x: 0, y: 286.4, largura: 595, altura: 555};
  const texto = await P.perguntar(desk, {text: 'e esta página?', pdfs: [pdf], notebooks: [
    {caminho: XOPP, pagina: 2, nome: 'Lista $& 1'}, {caminho: XOPP, pagina: 3, nome: '', recorte},
  ]});
  assert.match(texto, /\[PDFs anexados a esta mensagem\]/);
  assert.ok(texto.endsWith(['', '', '[Cadernos anexados à mensagem]',
    `- caderno “Lista $& 1”, pág. 2, arquivo ${XOPP}; a imagem anexada é esta página (use ler_caderno para reler esta ou outras páginas)`,
    `- caderno “lista 1”, pág. 3, trecho x=0 y=286 largura=595 altura=555 pt, arquivo ${XOPP} (a imagem anexada é só esse trecho; releia com ler_caderno só se precisar do resto da página)`,
  ].join('\n')), texto);
  assert.equal(displayUserText(texto), 'e esta página?');
  assert.deepEqual(attachedNotebooks(texto), [
    {nome: 'Lista $& 1', pagina: 2, caminho: XOPP}, {nome: 'lista 1', pagina: 3, caminho: XOPP, recorte: {...recorte, y: 286}},
  ]);
  assert.doesNotMatch(await P.perguntar(desk, {text: 'oi', notebooks: []}), /Cadernos anexados/);
});

test('caderno desconhecido ou trecho torto recusa o envio', async () => {
  const antes = P.envios().length;
  await assert.rejects(desk.prompt({text: 'oi', attemptId: 'torto', notebooks: [{caminho: '/fora/segredo.xopp', pagina: 1, nome: 'x'}]}), /notebookUnknown|não é um que a Summa conheça/);
  await assert.rejects(desk.prompt({text: 'oi', attemptId: 'torto', notebooks: [{caminho: XOPP, pagina: 1, nome: 'x', recorte: {x: 0, y: 0, largura: 0, altura: 5}}]}), /notebookRecorte|recorte/);
  assert.equal(P.envios().length, antes);
});

test('o chat lateral usa o mesmo bloco, e aceita o trecho que começa na borda da página', async () => {
  const {id} = await desk.sidechatOpen({fresh: true});
  await desk.sidechatPrompt({id, text: 'pergunta do lateral', notebooks: [{caminho: XOPP, pagina: 2, nome: 'Lista 1', recorte: {x: 0, y: 0, largura: 595, altura: 300}}]});
  const texto = await P.ate(() => P.envios().map((/** @type {any} */ e) => String(e.body?.text || '')).find((/** @type {string} */ t) => t.includes('pergunta do lateral')), 'o envio do lateral');
  assert.match(texto, /\[Cadernos anexados à mensagem\]\n- caderno “Lista 1”, pág\. 2, trecho x=0 y=0 largura=595 altura=300 pt, arquivo \/materias/);
});

test('os textos do bloco de cadernos são os do catálogo da 1.5.3', () => {
  for (const idioma of ['pt-BR', 'en']) {
    const catalogo = JSON.parse(fs.readFileSync(new URL(`../casca-real/src/locales/${idioma}.json`, import.meta.url), 'utf8'));
    for (const [chave, texto] of Object.entries(TEXTOS_CADERNO_ANEXADO[idioma])) assert.equal(texto, catalogo[`sidechatctx.${chave}`]);
  }
});

test('contexto igual não vai de novo, nem no turno depois de uma captura', async () => {
  const refs = [{path: '/materias/calculo/apostila.pdf', page: 4}];
  assert.equal(await P.perguntar(desk, {text: 'nesta página', refs}),
    `nesta página\n\n${CONTEXTO}\n- referências abertas na mesa (abertas, não lidas por você):\n  · /materias/calculo/apostila.pdf (p. 4)`);
  assert.equal(await P.perguntar(desk, {text: 'e agora?', refs}), 'e agora?');
  assert.match(await P.perguntar(desk, {text: 'veja', refs, images: [{...FOTO, exercise: 'Questão 3'}]}), new RegExp(`${janela}, do exercício Questão 3$`));
  assert.equal(await P.perguntar(desk, {text: 'e isto?', refs}), 'e isto?');
});

test('a captura sem exercício não fala de exercício; a de outro exercício avisa', async () => {
  assert.match(await P.perguntar(desk, {text: 'veja', images: [FOTO]}), new RegExp(`${janela}$`));
  assert.match(await P.perguntar(desk, {text: 'veja', images: [{...FOTO, exercise: 'Questão 1', app: 'Notas'}]}),
    /janela de Notas às \d\d:\d\d, do exercício Questão 1 — atenção: a captura é de outro exercício, não do ativo$/);
});

test('caderno que a Mesa não autorizou não vai, e a outra matéria manda o contexto dela', async () => {
  await estudar({title: '', xopp: '/fora/segredo.xopp'});
  assert.equal(await P.perguntar(desk, {text: 'oi'}), 'oi\n\n[Contexto da Mesa]\n- matéria: Cálculo');
  await desk.switchCourse('fisica');
  await desk.connect();
  assert.equal(await P.perguntar(desk, {text: 'oi'}), 'oi\n\n[Contexto da Mesa]\n- matéria: Física');
});

test('na Livre não vai matéria', async () => {
  await desk.switchCourse(P.LIVRE);
  await desk.connect();
  assert.equal(await P.perguntar(desk, {text: 'oi'}), 'oi');
});

test('com o contexto de estudo desligado, a captura vai sem o exercício', () => {
  const {bloco} = contextoDaMensagem({payload: {images: [{...FOTO, exercise: 'Questão 3'}]}, chaveAnterior: '',
    estudo: {course: 'Cálculo', exercise: 'Questão 3', draft: XOPP, desligado: true}});
  assert.match(bloco, new RegExp(`^\\[Contexto da Mesa\\]\\n${janela}$`));
});

test('com o tutor em inglês, o bloco vai em inglês', () => {
  const {bloco} = contextoDaMensagem({payload: {images: [{...FOTO, exercise: 'Q1'}]}, chaveAnterior: '', estudo: {idioma: 'en', course: 'Calculus', exercise: 'Q3'}});
  assert.match(bloco, /^\[Desk context\]\n- course: Calculus\n- active exercise: Q3\ncapture for this message: Xournal\+\+ window at .+, from exercise Q1 — warning: the capture is from another exercise, not the active one$/);
});
