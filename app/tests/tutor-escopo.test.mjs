// @ts-check
/* O que o tutor mostra ou grava fica na conversa que pediu, mesmo com outra na
   tela. Onde a 1.5.3 recusa (nota, revisão, quadro, peça e PDF), aqui recusa;
   onde ela guarda na conversa dona (cartões, prévia, `ver_peca`), guarda lá. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from './apoio-tutor-ferramentas.mjs';

const LIVRES = {s1: '44444444-4444-4444-8444-444444444444', s2: '55555555-5555-4555-8555-555555555555'};
const caminho = (/** @type {string} */ pasta) => `/iso/conversations/opencode-${pasta.split('/').pop()}.json`;
for (const id of Object.values(LIVRES)) {
  P.conversas.set(`opencode-${id}.json`, JSON.stringify({schemaVersion: 1, engine: 'opencode', id, nativeSessionId: null, nativeEstablished: false, courseId: P.LIVRE, started: 1, preview: ''}));
}
const sessaoLivre = (/** @type {'s1' | 's2'} */ id) => ({
  version: 2, id, title: id, draft: '', nativePath: caminho(LIVRES[id]), promotion: null, rev: 0, materials: [],
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
});
P.estado.salvo = JSON.stringify({
  courseId: 'calculo', activeCourseId: 'calculo',
  free: {activeId: 's1', sessions: {}, workspaces: {s1: sessaoLivre('s1'), s2: sessaoLivre('s2')}},
});

/** Segura uma etapa demorada até o teste soltar. */
const etapa = {
  /** @type {(() => void) | null} */ chegou: null, /** @type {Promise<void> | null} */ presa: null,
  async passar() { this.chegou?.(); await this.presa; },
};
/** Roda `chamada`, faz `troca` no meio da etapa presa e solta. @param {() => Promise<any>} chamada @param {() => Promise<any>} troca */
async function noMeio(chamada, troca) {
  let soltar = () => {};
  etapa.presa = new Promise((r) => { soltar = () => r(); });
  const chegou = new Promise((r) => { etapa.chegou = () => r(null); });
  const resposta = chamada();
  await Promise.race([chegou, resposta]);
  etapa.chegou = null;
  try { await troca(); } finally { etapa.presa = null; soltar(); }
  return resposta;
}
/* Quem publica espera 3 s pelo `session.tool.called`, que o servidor falso não manda. */
const esperar = globalThis.setTimeout;
globalThis.setTimeout = /** @type {any} */ ((/** @type {any} */ fn, /** @type {number} */ ms, /** @type {any[]} */ ...resto) => esperar(fn, ms === 3000 ? 30 : ms, ...resto));
let previas = 0;
Object.assign(globalThis, {
  __summaMedidorPrevia: {
    async medir() { await etapa.passar(); previas += 1; return {previaId: `prv-previa${String(previas).padStart(4, '0')}`, height: 200, errors: [], consoleMessages: []}; },
    async medirAlturas() { await etapa.passar(); return {heights: [[360, 200]], consoleMessages: []}; },
    montarDocumento: () => '<html></html>', montarDocumentoEstatico: () => '<html></html>', specDaPrevia: () => null,
  },
  __summaImpressora: {
    async medirFolha() { return 200; },
    async imprimir(/** @type {any} */ _html, /** @type {any} */ alvo) { return {data: 'QUJD', mimeType: 'image/png', width: alvo.largura, height: alvo.altura}; },
  },
  __summaConferirMaterial: async (/** @type {any} */ pedido) => {
    await etapa.passar();
    return {markdown: pedido.markdown, diagnostics: [], blocking: [], message: '', templateHash: `sha256:${'b'.repeat(64)}`};
  },
});

const {desk} = await P.abrirApp();
test.after(P.encerrar);
/** @type {any[]} */ const telaCartoes = [];
/** @type {any[]} */ const telaPdf = [];
/** @type {any[]} */ const telaRevisao = [];
/** @type {any[]} */ const revisaoFechada = [];
/** @type {any[]} */ const telaLateral = [];
desk.onCard((/** @type {any} */ e) => telaCartoes.push(e));
desk.onTutorMaterial((/** @type {any} */ e) => telaPdf.push(e));
desk.onReviewProposal((/** @type {any} */ e) => telaRevisao.push(e));
desk.onReviewProposalCancel((/** @type {any} */ e) => revisaoFechada.push(e));
desk.onSidechatEvent((/** @type {any} */ e) => { if (e?.event?.type === 'card') telaLateral.push(e); });

const calculo = P.ultimaPasta();
await desk.newSession({});
await desk.connect();
/** Outra conversa da mesma matéria. */ const calculo2 = P.ultimaPasta();
const ir = async (/** @type {string} */ id) => { await desk.switchCourse(id); await desk.connect(); return P.ultimaPasta(); };
const abrir = async (/** @type {string} */ pasta) => { await desk.openSession(caminho(pasta)); await desk.connect(); };
const fisica = await ir('fisica');
await ir('calculo');
await abrir(calculo);
assert.equal(new Set([calculo, calculo2, fisica]).size, 3);
/** O aluno está na conversa do Cálculo. */
async function emCalculo() { await ir('calculo'); await abrir(calculo); }
/** As duas trocas que o aluno pode fazer com o tutor respondendo. */
const TROCAS = /** @type {Array<[string, () => Promise<any>]>} */ ([
  ['outra matéria', () => ir('fisica')],
  ['outra conversa da mesma matéria', async () => { await ir('calculo'); await abrir(calculo2); }],
]);

/** Onde os cartões foram guardados: conversa → perguntas ou títulos. */
function cartoes() {
  const {sessions = {}} = JSON.parse(P.estudo.get('cards.json') || '{}');
  return Object.fromEntries(Object.values(sessions).map((/** @type {any} */ s) => [s.session, s.cards.map((/** @type {any} */ c) => c.question || c.title || c.questions?.[0]?.question)]));
}
const quadros = (/** @type {string} */ pasta) => P.atividades.itens(caminho(pasta)).map((i) => i.title);
const caderno = () => JSON.parse(P.estudo.get('review.json') || '{}');
const rascunhosPdf = () => Object.keys(JSON.parse(P.estado.salvo).pdfDrafts || {});
const quiz = (/** @type {string} */ question) => ({question, options: [{label: '3'}, {label: '4'}], correctAnswer: '4'});
const quadro = (/** @type {string} */ title) => ({title, objective: 'ver', alternativeMarkdown: 'texto', html: '<p>oi</p>'});
const PECA = {
  kit: 'roteiro', titulo: 'Busca linear', arquivo: 'busca.js', linguagem: 'JavaScript',
  codigo: ['function busca(v, alvo) {', '  for (var i = 0; i < v.length; i++) {', '  }', '}'],
  entradas: {alvo: {valor: '5', rotulo: 'alvo'}},
  roteiro: 'function (k, e) { var v = k.vetor("v", [3, 1, 4]); k.linha(1, "comeca"); v.marcar(0, "atual"); }',
  alternativeMarkdown: 'Busca linear passo a passo',
};

test('quiz e pergunta ficam na conversa que pediu, e só aparecem quando ela volta', async () => {
  for (const [onde, trocar] of TROCAS) {
    await trocar();
    telaCartoes.length = 0;
    const r = await P.chamar(calculo, 'quiz', quiz(`Pergunta com ${onde}`));
    assert.equal(r.erro, false, r.texto);
    assert.equal((await P.chamar(calculo, 'perguntar', {questions: [{question: `Dúvida com ${onde}`, options: [{label: 'a'}, {label: 'b'}]}]})).erro, false);
    assert.deepEqual(telaCartoes, [], `nada na tela de ${onde}`);
    assert.deepEqual(await desk.cardList(), []);
  }
  assert.deepEqual(Object.keys(cartoes()), [caminho(calculo)]);
  await emCalculo();
  assert.equal((await desk.cardList()).length, 4, 'na volta os quatro estão lá');
  await P.chamar(calculo, 'quiz', quiz('Na tela'));
  assert.equal(telaCartoes.at(-1)?.card.question, 'Na tela');
});

test('nota só nasce na conversa que está na tela', async () => {
  const antes = cartoes()[caminho(calculo)].length;
  for (const [onde, trocar] of TROCAS) {
    await trocar();
    const r = await P.chamar(calculo, 'salvar_nota', {titulo: 'Resumo', conteudo: '# Derivada'});
    assert.ok(r.erro, onde);
    assert.match(r.texto, /A sessão mudou; salve a nota na sessão atual\./);
  }
  assert.deepEqual(Object.keys(cartoes()), [caminho(calculo)]);
  assert.equal(cartoes()[caminho(calculo)].length, antes);
  await emCalculo();
  assert.equal((await P.chamar(calculo, 'salvar_nota', {titulo: 'Resumo', conteudo: '# Derivada'})).erro, false);
  assert.equal(cartoes()[caminho(calculo)].at(-1), 'Resumo');
});

test('proposta de revisão: recusada com outra na tela, e a aberta fecha na troca sem gravar', async () => {
  for (const [onde, trocar] of TROCAS) {
    await trocar();
    const fora = await P.chamar(calculo, 'propor_revisao', {question: 'Fora?'});
    assert.ok(fora.erro, onde);
    assert.match(fora.texto, /A sessão mudou; a proposta de revisão não foi gravada\./);
    assert.equal(telaRevisao.length, 0);

    await emCalculo();
    const resposta = P.chamar(calculo, 'propor_revisao', {question: 'Durante?'});
    const {id} = await P.ate(() => telaRevisao.pop(), 'o diálogo');
    await trocar();
    assert.deepEqual(revisaoFechada.splice(0).map((e) => [e.id, e.reason]), [[id, 'session']], `o diálogo fecha: ${onde}`);
    const tarde = await desk.reviewProposalRespond({id, status: 'approved', item: {question: 'Durante?', ref: {name: '', page: 1}}});
    assert.equal(tarde.ok, false);
    assert.match((await resposta).texto, /sessão/i);
  }
  assert.deepEqual(Object.values(caderno()).flat(), []);
  await emCalculo();
  const resposta = P.chamar(calculo, 'propor_revisao', {question: 'Agora sim?'});
  const {id} = await P.ate(() => telaRevisao.pop(), 'o diálogo');
  await desk.reviewProposalRespond({id, status: 'approved', item: {question: 'Agora sim?', attempt: '', difficulty: '', ref: {name: '', page: 1}}});
  assert.equal((await resposta).erro, false);
  assert.deepEqual(Object.keys(caderno()), ['calculo']);
});

test('quadro pronto: recusado com outra na tela, antes ou durante a publicação', async () => {
  for (const [onde, trocar] of TROCAS) {
    await trocar();
    const fora = await P.chamar(calculo, 'criar_atividade', quadro('Fora'));
    assert.ok(fora.erro, onde);
    assert.match(fora.texto, /A sessão mudou; a atividade não foi publicada\./);
    await emCalculo();
    const durante = await noMeio(() => P.chamar(calculo, 'criar_atividade', quadro('Durante')), trocar);
    assert.ok(durante.erro, `durante: ${onde}`);
    assert.match(durante.texto, /A sessão mudou/);
  }
  assert.deepEqual(P.atividades.todosItens(), []);
  await emCalculo();
  assert.equal((await P.chamar(calculo, 'criar_atividade', quadro('Na volta'))).erro, false);
  assert.deepEqual(quadros(calculo), ['Na volta']);
});

test('prévia: o tutor vê o quadro, nada é publicado fora, e na volta o previaId vale', async () => {
  for (const [onde, trocar] of TROCAS) {
    for (const quando of ['antes', 'durante']) {
      if (quando === 'antes') await trocar(); else await emCalculo();
      const pedir = () => P.chamar(calculo, 'previsualizar_atividade', quadro(`Prévia ${onde} ${quando}`));
      const r = await (quando === 'antes' ? pedir() : noMeio(pedir, trocar));
      assert.equal(r.erro, false, r.texto);
      assert.match(r.texto, /A publicação falhou: A sessão mudou; a atividade não foi publicada\./, `${quando}: ${onde}`);
      assert.deepEqual([quadros(calculo2), quadros(fisica)], [[], []]);
      const previaId = r.texto.match(/previaId "([^"]+)"/)?.[1];
      const deOutra = await P.chamar(calculo2, 'criar_atividade', {title: 'x', objective: 'y', alternativeMarkdown: 'z', previaId});
      assert.ok(deOutra.erro, 'a prévia não vale em outra conversa');
      await emCalculo();
      const volta = await P.chamar(calculo, 'criar_atividade', {title: `Volta ${onde} ${quando}`, objective: 'y', alternativeMarkdown: 'z', previaId});
      assert.equal(volta.erro, false, volta.texto);
      assert.equal(quadros(calculo).includes(`Volta ${onde} ${quando}`), true);
    }
  }
});

test('peça: criar é recusado com outra na tela; ver_peca acha a da conversa que pediu', async () => {
  const feita = await P.chamar(calculo, 'criar_peca', PECA);
  assert.equal(feita.erro, false, feita.texto);
  const pecaId = P.atividades.itens(caminho(calculo)).find((i) => i.title === 'Busca linear')?.id;
  for (const [onde, trocar] of TROCAS) {
    await emCalculo();
    const durante = await noMeio(() => P.chamar(calculo, 'criar_peca', {...PECA, titulo: 'Durante'}), trocar);
    assert.ok(durante.erro, `durante: ${onde}`);
    const fora = await P.chamar(calculo, 'criar_peca', {...PECA, titulo: 'Fora'});
    assert.match(fora.texto, /A sessão mudou; a atividade não foi publicada\./, onde);
    assert.deepEqual([quadros(calculo2), quadros(fisica)], [[], []]);
    const vista = await P.chamar(calculo, 'ver_peca', {pecaId});
    assert.equal(vista.erro, false, vista.texto);
  }
  assert.ok((await P.chamar(fisica, 'ver_peca', {pecaId})).erro, 'a Física não vê a peça do Cálculo');
  assert.doesNotMatch(quadros(calculo).join(), /Durante|Fora/);
});

test('PDF: recusado com outra na tela, antes ou durante a conferência', async () => {
  const pdf = (/** @type {string} */ title) => P.chamar(calculo, 'criar_pdf', {title, markdown: '# a'});
  for (const [onde, trocar] of TROCAS) {
    await trocar();
    const fora = await pdf('Fora');
    assert.ok(fora.erro, onde);
    assert.match(fora.texto, /A sessão mudou; prepare o PDF na sessão atual\./);
  }
  await emCalculo();
  /* Com a preparação em curso a troca é recusada, como na 1.5.3: o PDF sai na conversa dele. */
  const durante = await noMeio(() => pdf('Durante'), () => assert.rejects(ir('fisica'), /operação em andamento/));
  assert.equal(durante.erro, false, durante.texto);
  assert.deepEqual(telaPdf.map((e) => [e.courseId, e.conversationId, e.draft.title]), [['calculo', caminho(calculo), 'Durante']]);
  assert.deepEqual(rascunhosPdf(), [JSON.stringify(['calculo', caminho(calculo)])]);
});

test('sair e voltar no meio: o quadro não entra na conversa que recomeçou', async () => {
  await emCalculo();
  const antes = quadros(calculo).length;
  const r = await noMeio(() => P.chamar(calculo, 'criar_atividade', quadro('Vai e volta')), async () => { await ir('fisica'); await emCalculo(); });
  assert.match(r.texto, /A sessão mudou/);
  assert.equal(quadros(calculo).length, antes);
});

test('lateral: o cartão fica nela mesmo com o tutor principal ocupado, e é recusado com outra conversa na tela', async () => {
  await emCalculo();
  const {id} = await desk.sidechatOpen({fresh: true});
  await desk.sidechatWarm({id});
  const lateral = P.ultimaPasta();
  telaCartoes.length = 0;
  const principal = P.perguntar(desk, {text: 'explique'});
  await new Promise((r) => setTimeout(r, 200));
  assert.equal((await P.chamar(lateral, 'quiz', quiz('Da lateral'))).erro, false);
  await principal;
  assert.deepEqual(cartoes()[id], ['Da lateral']);
  assert.deepEqual(telaCartoes, [], 'a conversa principal não recebe');
  assert.equal(telaLateral.at(-1)?.id, id);
  assert.equal(telaLateral.at(-1)?.event.card.question, 'Da lateral', 'a janela recebe o cartão inteiro');
  assert.equal((await P.chamar(calculo, 'quiz', quiz('Da principal'))).erro, false);
  assert.equal(cartoes()[caminho(calculo)].at(-1), 'Da principal');
  await ir('fisica');
  const fora = await P.chamar(lateral, 'quiz', quiz('Atrasado'));
  assert.ok(fora.erro);
  assert.match(fora.texto, /Esta conversa à parte não pertence à sessão atual\./);
  assert.deepEqual(cartoes()[id], ['Da lateral']);
});

test('Livre: cada sessão guarda o seu, e ela não tem Caderno', async () => {
  await ir(P.LIVRE);
  const s1 = P.ultimaPasta();
  assert.equal(s1.split('/').pop(), LIVRES.s1);
  const revisao = await P.chamar(s1, 'propor_revisao', {question: 'Na Livre?'});
  assert.ok(revisao.erro);
  assert.match(revisao.texto, /A aba Livre não tem Caderno\./);
  await desk.openSession(caminho(LIVRES.s2));
  await desk.connect();
  assert.equal((await P.chamar(s1, 'quiz', quiz('Da primeira'))).erro, false);
  for (const [nome, args] of /** @type {Array<[string, any]>} */ ([
    ['salvar_nota', {titulo: 'a', conteudo: 'b'}], ['criar_atividade', quadro('Fora')], ['criar_pdf', {title: 'a', markdown: 'b'}],
  ])) assert.match((await P.chamar(s1, nome, args)).texto, /A sessão mudou/, nome);
  assert.deepEqual(cartoes()[caminho(LIVRES.s1)], ['Da primeira']);
  assert.equal(cartoes()[caminho(LIVRES.s2)], undefined);
  assert.equal((await P.chamar(P.ultimaPasta(), 'criar_pdf', {title: 'Da segunda', markdown: '# b'})).erro, false);
  assert.equal(telaPdf.at(-1).conversationId, caminho(LIVRES.s2));
});

test('sem saber de quem é o pedido, nada é gravado; o livro nem tem estas ferramentas', async () => {
  await emCalculo();
  const antes = [JSON.stringify(cartoes()), quadros(calculo).length, telaPdf.length];
  const solta = '/iso/opencode-workspaces/22222222-2222-4222-8222-222222222222';
  P.registrarPasta(solta);
  for (const [nome, args] of /** @type {Array<[string, any]>} */ ([
    ['quiz', quiz('?')], ['salvar_nota', {titulo: 'a', conteudo: 'b'}], ['propor_revisao', {question: '?'}],
    ['criar_atividade', quadro('?')], ['previsualizar_atividade', quadro('?')], ['criar_peca', PECA], ['criar_pdf', {title: 'a', markdown: 'b'}],
  ])) assert.ok((await P.chamar(solta, nome, args)).erro, nome);
  assert.deepEqual([JSON.stringify(cartoes()), quadros(calculo).length, telaPdf.length], antes);
  await desk.livrosTutorAbrir(P.LIVRO);
  await desk.livrosTutorEnviar(P.LIVRO, {text: 'oi', ponto: null});
  assert.deepEqual(await P.ferramentas(P.ultimaPasta()), ['calcular', 'conferir_conta', 'ler_livro', 'ver_figura']);
});
