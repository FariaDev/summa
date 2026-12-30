// @ts-check
/* O `TUTOR.md` e o `LEARNER.md` chegam ao tutor pela matéria da conversa
   (`tutor-contract.cjs` e `studyProfile`, `tutor-engine-host.cjs:221`). A
   página manda só o id; quem acha o arquivo é o Rust, e a ordem matéria →
   cofre → modelo tem teste em `tutor.rs`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from './apoio-tutor-ferramentas.mjs';

const contrato = (/** @type {string} */ id) => [
  {name: 'TUTOR.md', origin: 'course', text: `Contrato inventado de ${id}.`},
  {name: 'LEARNER.md', origin: 'vault', text: 'Perfil inventado do cofre.'},
];
/** @type {any[]} */ const pedidos = [];
P.comandosExtras.casca_tutor_perfil = (a) => {
  pedidos.push(a);
  if (a.courseId === P.LIVRE) return [];
  /* Com as pastas vindas (vazias) da página, sobrava o modelo da Summa. */
  return 'courseDir' in a ? [{name: 'TUTOR.md', text: '# Contrato modelo'}] : contrato(a.courseId);
};

const {desk} = await P.abrirApp();
test.after(P.encerrar);
/** O texto das instruções publicadas por último em cada sessão do servidor. */
function instrucoes(/** @type {string} */ sessao) {
  /** @type {Map<string, string>} */ const partes = new Map();
  for (const r of P.serve.requests) {
    const rota = /** @type {any} */ (r).url.match(/\/session\/([^/]+)\/instructions\/entries\/([^/?]+)/);
    if (/** @type {any} */ (r).method === 'PUT' && rota?.[1] === sessao) partes.set(rota[2], String(/** @type {any} */ (r).body?.value ?? ''));
  }
  return [...partes.values()].join('');
}
/** O `ses_` da conversa daquela pasta. */
const sessaoDe = (/** @type {string} */ pasta) => P.ate(() => JSON.parse(P.conversas.get(`opencode-${pasta.split('/').pop()}.json`) || '{}').nativeSessionId, 'a sessão da conversa');
const instrucoesDaUltima = async () => {
  const sessao = await sessaoDe(P.ultimaPasta());
  return P.ate(() => instrucoes(sessao), 'as instruções publicadas');
};

test('a conversa principal recebe o contrato da matéria e o perfil do cofre, nessa ordem', async () => {
  await P.perguntar(desk, {text: 'oi'});
  assert.match(await instrucoesDaUltima(), /\n\nTUTOR\.md\nContrato inventado de calculo\.\n\nLEARNER\.md\nPerfil inventado do cofre\.$/);
  await desk.switchCourse(P.ESTRANHA);
  await desk.connect();
  await P.perguntar(desk, {text: 'oi'});
  assert.ok((await instrucoesDaUltima()).includes(`TUTOR.md\nContrato inventado de ${P.ESTRANHA}.`));
});

test('a página manda só o id da matéria, nunca um caminho', () => {
  assert.ok(pedidos.length);
  for (const pedido of pedidos) assert.deepEqual(Object.keys(pedido), ['courseId']);
});

test('a lateral recebe o contrato da matéria dela', async () => {
  await desk.switchCourse('fisica');
  await desk.connect();
  const {id} = await desk.sidechatOpen({fresh: true});
  await desk.sidechatWarm({id});
  const texto = await instrucoesDaUltima();
  assert.match(texto, /Esta conversa à parte lê e busca/);
  assert.match(texto, /TUTOR\.md\nContrato inventado de fisica\./);
});

test('a conversa do livro usa o contrato da matéria aberta', async () => {
  await desk.livrosTutorAbrir(P.LIVRO);
  await desk.livrosTutorEnviar(P.LIVRO, {text: 'oi', ponto: null});
  assert.match(await instrucoesDaUltima(), /TUTOR\.md\nContrato inventado de fisica\./);
});

test('o painel Contexto mostra o mesmo contrato, com a origem', async () => {
  assert.deepEqual(await desk.tutorContract(), contrato('fisica'));
});

test('a Livre continua sem contrato', async () => {
  await desk.switchCourse(P.LIVRE);
  await desk.connect();
  await P.perguntar(desk, {text: 'oi'});
  const texto = await instrucoesDaUltima();
  assert.match(texto, /^Você é o tutor da Summa/);
  assert.doesNotMatch(texto, /TUTOR\.md/);
  assert.deepEqual(await desk.tutorContract(), []);
});
