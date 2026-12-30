// @ts-check
/* `buscar_material`, `listar_materiais`, `ver_progresso` e `ler_pdf` leem a
   matéria da conversa que perguntou, mesmo com outra na tela (1.5.3:
   `material-search.cjs` e `services.cjs:78-143`). Do MCP real à janela real. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as P from './apoio-tutor-ferramentas.mjs';
import {TEXTOS_TUTOR_MATERIA} from '../casca-real/tutor-materia.mjs';

const CALCULO = '/iso/cursos/calculo', FISICA = '/iso/cursos/fisica', ALGEBRA = '/iso/cursos/algebra';
const HOJE = Math.floor(Date.now() / 86400000);
/** A conversa de cada sessão Livre, já gravada como o app faz ao criá-la. */
const NATIVAS = {s1: '44444444-4444-4444-8444-444444444444', s2: '55555555-5555-4555-8555-555555555555'};
for (const id of Object.values(NATIVAS)) {
  P.conversas.set(`opencode-${id}.json`, JSON.stringify({schemaVersion: 1, engine: 'opencode', id, nativeSessionId: null, nativeEstablished: false, courseId: P.LIVRE, started: 1, preview: ''}));
}
const sessaoLivre = (/** @type {'s1' | 's2'} */ id, /** @type {string[]} */ arquivos) => ({
  version: 2, id, title: id, draft: '', nativePath: `/iso/conversations/opencode-${NATIVAS[id]}.json`, promotion: null, rev: 0,
  materials: arquivos.map((path, i) => ({id: `m_${id}${i}`, name: path.split('/').pop(), path, kind: 'pdf', bytes: 10, sha256: 'a'.repeat(64), addedAt: '2026-01-01T00:00:00.000Z'})),
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
});
P.pdfs.set('/iso/free/Outra sessão.pdf', ['Derivada da outra sessão Livre.']);
for (const p of P.pdfs.keys()) if (p.startsWith('/iso/free/')) P.concedidos.add(p);
P.estado.salvo = JSON.stringify({
  courseId: 'calculo', activeCourseId: 'calculo',
  free: {activeId: 's1', sessions: {}, workspaces: {s1: sessaoLivre('s1', ['/iso/free/Solto.pdf']), s2: sessaoLivre('s2', ['/iso/free/Outra sessão.pdf'])}},
});
const item = (/** @type {string} */ question, /** @type {string} */ path = '') => ({question, attempt: '', difficulty: '', errorKind: 'none', ref: {name: path.split('/').pop() || '', path, page: 1}});
P.estudo.set('review.json', JSON.stringify({
  calculo: [item('O que é a derivada?', `${CALCULO}/Lista.pdf`), item('O que é o limite?')],
  fisica: [item('O que é a força?', `${FISICA}/Lista.pdf`)],
  [P.ESTRANHA]: [item('O que é um corpo?')],
}));

const {desk} = await P.abrirApp();
test.after(P.encerrar);
/** @type {Record<string, string>} */ const pastas = {calculo: P.ultimaPasta()};
/** Abre a matéria como o aluno e guarda a pasta da conversa dela. */
async function ir(/** @type {string} */ id) {
  await desk.switchCourse(id);
  await desk.connect();
  pastas[id] ||= P.ultimaPasta();
  return pastas[id];
}
/** Uma pergunta na lateral; devolve a pasta dela. */
async function abrirLateral() {
  const {id} = await desk.sidechatOpen({fresh: true});
  await desk.sidechatWarm({id});
  return P.ultimaPasta();
}
for (const id of ['fisica', 'vazia', P.ESTRANHA, P.LIVRE]) await ir(id);
await ir('calculo');

const busca = async (/** @type {string} */ id, args = {}) => (await P.chamar(pastas[id], 'buscar_material', {consulta: 'derivada', limite: 50, ...args})).texto;
const caminhos = (/** @type {string} */ texto) => [...new Set(texto.split('\n').filter((l) => l !== '(trechos dos PDFs, conteúdo do documento)').map((l) => l.replace(/, p\. \d+: .*$/, '')))].sort();

test('buscar_material só acha nos PDFs da matéria da conversa, e o caminho abre no ler_pdf', async () => {
  assert.deepEqual(caminhos(await busca('calculo')), [`${CALCULO}/Aula 2.pdf`, `${CALCULO}/Lista.pdf`]);
  const [caminho] = caminhos(await busca('fisica'));
  assert.equal(caminho, `${FISICA}/Lista.pdf`, 'o Lista.pdf da Física, não o homônimo do Cálculo');
  assert.match((await P.chamar(pastas.fisica, 'ler_pdf', {caminho, pagina: 1})).texto, /posição na física/);
  assert.deepEqual(caminhos(await busca(P.ESTRANHA)), [`${ALGEBRA}/Matrizes.pdf`]);
  assert.match(await busca('vazia'), /^Nenhum resultado para “derivada”/);
});

test('a imagem que falha não derruba a leitura: o texto vem e o tutor sabe que faltou', async () => {
  /* O palco não tem canvas, então desenhar a página falha de verdade. */
  let leituras = 0;
  P.comandosExtras.ler_pdf = (a) => { leituras++; return Buffer.from(JSON.stringify(P.pdfs.get(a.caminho))).toString('base64'); };
  const lido = await P.chamar(pastas.calculo, 'ler_pdf', {caminho: `${CALCULO}/Lista.pdf`, pagina: 1, imagem: 'sim'});
  delete P.comandosExtras.ler_pdf;
  assert.equal(leituras, 1, 'texto e imagem saem do mesmo arquivo aberto');
  assert.equal(lido.erro, false, lido.texto);
  assert.match(lido.texto, /Derivada da soma no cálculo/);
  assert.match(lido.texto, /\(a imagem não foi produzida: (?!erro is not defined).+\)/);
});

test('conversa, nota e Caderno não aparecem como se fossem PDF', async () => {
  P.conversas.set('opencode-11111111-1111-4111-8111-111111111111.json', JSON.stringify({
    schemaVersion: 1, engine: 'opencode', id: '11111111-1111-4111-8111-111111111111', nativeSessionId: 'ses_antiga', nativeEstablished: true,
    courseId: 'calculo', started: 1, preview: 'elipsoide', messages: [{role: 'user', content: [{type: 'text', text: 'o que é um elipsoide?'}]}],
  }));
  assert.match(await busca('calculo', {consulta: 'elipsoide'}), /^Nenhum resultado/);
  assert.match(await busca('calculo', {consulta: 'O que é o limite'}), /^Nenhum resultado/, 'o texto só existe no Caderno');
});

test('na Livre a busca e a lista ficam na sessão da conversa', async () => {
  await ir(P.LIVRE);
  assert.deepEqual(caminhos(await busca(P.LIVRE)), ['/iso/free/Solto.pdf']);
  assert.match((await P.chamar(pastas[P.LIVRE], 'listar_materiais')).texto, /^Materiais \(1\):\n- Solto\.pdf — \/iso\/free\/Solto\.pdf$/);
  const lateral = await abrirLateral();
  await ir('calculo');
  assert.match((await P.chamar(lateral, 'listar_materiais')).texto, /^Materiais \(1\):\n- Solto\.pdf/, 'a lateral responde pela sessão dela');
  assert.match((await P.chamar(pastas[P.LIVRE], 'listar_materiais')).texto, /Solto\.pdf/, 'com o Cálculo na tela');
});

test('listar_materiais dá os PDFs da matéria, com caminho que o ler_pdf abre', async () => {
  const lista = async (/** @type {string} */ pasta) => (await P.chamar(pasta, 'listar_materiais')).texto;
  assert.equal(await lista(pastas.calculo), `Materiais (2):\n- Aula 2.pdf — ${CALCULO}/Aula 2.pdf\n- Lista.pdf — ${CALCULO}/Lista.pdf`);
  assert.equal(await lista(pastas.fisica), `Materiais (1):\n- Lista.pdf — ${FISICA}/Lista.pdf`);
  assert.equal(await lista(pastas.vazia), 'Nenhum PDF na biblioteca desta matéria.');
  assert.equal(await lista(pastas[P.ESTRANHA]), `Materiais (1):\n- Matrizes.pdf — ${ALGEBRA}/Matrizes.pdf`);
  assert.match((await P.chamar(pastas.calculo, 'ler_pdf', {caminho: `${CALCULO}/Aula 2.pdf`, pagina: 1})).texto, /derivada do produto/);
});

test('matéria trocada no meio: a conversa do Cálculo segue no Cálculo com a Física na tela', async () => {
  await ir('calculo');
  const lateral = await abrirLateral();
  await ir('fisica');
  P.concedidos.clear();
  assert.match((await P.chamar(pastas.calculo, 'ler_pdf', {caminho: `${CALCULO}/Lista.pdf`, pagina: 1})).texto, /soma no cálculo/, 'biblioteca ainda não varrida nesta abertura');
  for (const pasta of [pastas.calculo, lateral]) {
    assert.match((await P.chamar(pasta, 'listar_materiais')).texto, /^Materiais \(2\):\n- Aula 2\.pdf/);
    assert.deepEqual(caminhos((await P.chamar(pasta, 'buscar_material', {consulta: 'derivada'})).texto), [`${CALCULO}/Aula 2.pdf`, `${CALCULO}/Lista.pdf`]);
  }
  assert.match((await P.chamar(pastas.calculo, 'ver_progresso')).texto, /derivada/);
});

test('PDF avulso aberto na mesa entra só na lista da matéria que está na tela', async () => {
  await ir('fisica');
  P.pdfs.set('/fora/Avulso.pdf', ['Texto avulso.']);
  P.concedidos.add('/fora/Avulso.pdf');
  P.comandosExtras.casca_abrir_pdf = () => ({name: 'Avulso.pdf', path: '/fora/Avulso.pdf'});
  await desk.openPDF();
  assert.match((await P.chamar(pastas.fisica, 'listar_materiais')).texto, /^Materiais \(2\):\n- Avulso\.pdf — \/fora\/Avulso\.pdf\n/);
  assert.doesNotMatch((await P.chamar(pastas.calculo, 'listar_materiais')).texto, /Avulso/);
});

test('ver_progresso conta o Caderno da matéria, com os vencidos mais antigos', async () => {
  const progresso = async (/** @type {string} */ id) => (await P.chamar(pastas[id], 'ver_progresso')).texto;
  await progresso('calculo');
  const agenda = JSON.parse(P.estudo.get('review-schedule.json') || '{}');
  const [derivada, limite] = ['derivada', 'limite'].map((t) => agenda.courses.calculo.items.find((/** @type {any} */ i) => i.question.includes(t)));
  derivada.due = HOJE - 5;
  limite.due = HOJE + 30;
  P.estudo.set('review-schedule.json', JSON.stringify(agenda));
  assert.equal(await progresso('calculo'), 'Caderno: 1 para revisar agora, 2 ativos, 0 inativos.\nVencidos há mais tempo:\n- O que é a derivada? (Lista.pdf, p. 1)');
  assert.match(await progresso('fisica'), /^Caderno: 1 para revisar agora, 1 ativos, 0 inativos\.\nVencidos há mais tempo:\n- O que é a força\?/);
  assert.match(await progresso(P.ESTRANHA), /O que é um corpo\?/);
  assert.equal(await progresso('vazia'), 'O Caderno está vazio: nenhum item guardado ainda.');
  assert.equal(await progresso(P.LIVRE), 'O Caderno está vazio: nenhum item guardado ainda.');
});

test('índice pela metade avisa que ainda está montando', async () => {
  P.pdfs.set('/iso/cursos/vazia/A.pdf', ['Hipérbole primeira.']);
  P.pdfs.set('/iso/cursos/vazia/B.pdf', ['Hipérbole segunda.']);
  P.comandosExtras.ler_pdf = async (a) => {
    await new Promise((r) => setTimeout(r, 2700));
    return Buffer.from(JSON.stringify(P.pdfs.get(a.caminho))).toString('base64');
  };
  const primeira = await busca('vazia', {consulta: 'hipérbole'});
  delete P.comandosExtras.ler_pdf;
  assert.match(primeira, /A\.pdf, p\. 1/);
  assert.match(primeira, /o índice ainda está sendo montado; pode faltar resultado/);
  assert.match(await busca('vazia', {consulta: 'hipérbole'}), /B\.pdf, p\. 1/, 'a chamada seguinte continua de onde parou');
});

test('argumento errado volta com o recebido e o esperado', async () => {
  const erro = async (/** @type {any} */ args) => { const r = await P.chamar(pastas.calculo, 'buscar_material', args); assert.ok(r.erro); return r.texto; };
  assert.match(await erro({}), /`consulta` recebeu undefined; esperado texto de 2 a 80 caracteres/);
  assert.match(await erro({consulta: ' a '}), /tem 1 caractere\(s\); esperado pelo menos 2/);
  assert.match(await erro({consulta: 'derivada', limite: 0}), /`limite` recebeu .*0.*; esperado um inteiro de 1 a 50/);
});

test('sem saber a matéria, o tutor recebe um erro claro, e não a matéria da tela', async () => {
  await ir('calculo');
  P.registrarPasta('/iso/opencode-workspaces/22222222-2222-4222-8222-222222222222');
  for (const [nome, args] of /** @type {Array<[string, any]>} */ ([['buscar_material', {consulta: 'derivada'}], ['listar_materiais', {}], ['ver_progresso', {}]])) {
    const r = await P.chamar('/iso/opencode-workspaces/22222222-2222-4222-8222-222222222222', nome, args);
    assert.ok(r.erro, nome);
    assert.match(r.texto, /não identificou de qual matéria é esta conversa/);
  }
  P.registrarPasta('/iso/opencode-workspaces/33333333-3333-4333-8333-333333333333');
  P.conversas.set('opencode-33333333-3333-4333-8333-333333333333.json', JSON.stringify({
    schemaVersion: 1, engine: 'opencode', id: '33333333-3333-4333-8333-333333333333', nativeSessionId: null, nativeEstablished: false, courseId: 'apagada', started: 1, preview: '',
  }));
  assert.match((await P.chamar('/iso/opencode-workspaces/33333333-3333-4333-8333-333333333333', 'listar_materiais')).texto, /A matéria .*apagada.* não está mais na Summa/);
});

test('a conversa do livro não tem estas ferramentas', async () => {
  await desk.livrosTutorAbrir(P.LIVRO);
  await desk.livrosTutorEnviar(P.LIVRO, {text: 'oi', ponto: null});
  assert.deepEqual(await P.ferramentas(P.ultimaPasta()), ['calcular', 'conferir_conta', 'ler_livro', 'ver_figura']);
});

test('as frases de recusa da busca são as do catálogo da 1.5.3', () => {
  for (const [idioma, textos] of Object.entries(TEXTOS_TUTOR_MATERIA)) {
    const catalogo = JSON.parse(fs.readFileSync(new URL(`../casca-real/src/locales/${idioma}.json`, import.meta.url), 'utf8'));
    for (const [chave, texto] of Object.entries(textos)) if (chave.startsWith('err.')) assert.equal(texto, catalogo[chave], chave);
  }
});
