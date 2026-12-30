// @ts-check
/* "Gerar simulado" cria um PDF com as questões na pasta da matéria (`no-hints-host.cjs`
   da 1.5.3). O porte abria o PDF inicial do app no lugar. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosEstudo} from '../casca-real/estudo-shim.mjs';
import {criarMateriaisLivres} from '../casca-real/livre-materiais.mjs';

const AGORA = Date.UTC(2026, 11, 14, 15);
const PASTA = '/cursos/calc/Materiais da Mesa/';
const PDF = Buffer.from('%PDF-1.7 inventado').toString('base64');

/** @param {{existentes?: string[], tutor?: () => Promise<string>, falha?: (comando: string, args: any) => void}} [opcoes] */
function mundo({existentes = [], tutor, falha = () => {}} = {}) {
  const loja = new Map(), disco = new Map(existentes.map((nome) => [PASTA + nome, 'antigo']));
  const pedidos = [], log = [], concedidos = [];
  let sessao = 's1';
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    falha(comando, args);
    if (comando === 'casca_estudo_ler') return loja.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { loja.set(args.nome, args.texto); return null; }
    throw new Error(`sem dono: ${comando}`);
  };
  const materiais = criarMateriaisLivres(/** @type {any} */ ({}), /** @type {any} */ ({
    registrarReal: () => {}, registrarChamada: () => {},
    codificarB64: (/** @type {Uint8Array} */ bytes) => Buffer.from(bytes).toString('base64'),
    gerarPdf: async (/** @type {any} */ pedido) => { falha('gerarPdf', pedido); pedidos.push(pedido); return {ok: true, pdfBase64: PDF, modelo: 'simulado'}; },
    gravarMaterialCurso: async (/** @type {any} */ {cursoId, nome, base64}) => {
      falha('gravarMaterialCurso', {cursoId, nome});
      if (disco.has(PASTA + nome)) throw new Error(`${nome} já existe`);
      disco.set(PASTA + nome, base64);
      return {nome, caminho: PASTA + nome, bytes: 10, sha256: ''};
    },
  }));
  const novo = () => criarMetodosEstudo({
    invoke, nucleos, ajudantes: {}, agora: () => AGORA, sementeDeProva: () => false,
    cursoAtual: () => ({id: 'calc', name: 'Cálculo I'}), sessaoAtual: () => ({sessionId: sessao, conversationId: sessao}),
    planoAtual: () => ({tasks: [], notes: '', examDismissedOn: '', exams: [{id: 'p1', name: 'Prova 1', date: '2026-12-17'}]}),
    coletarTutor: tutor || (async () => '{"questions":["Derive x².","Enuncie o TVM."]}'),
    pdfPartida: () => '/app/inicial.pdf', capturarTela: async () => ({dataUrl: 'data:image/png;base64,AA=='}),
    salvarSimulado: materiais.salvarSimulado,
    apagarSimulado: async (/** @type {any} */ {path}) => { disco.delete(path); },
    concederPdf: (/** @type {string} */ caminho) => concedidos.push(caminho),
    registrarFalhaTutor: (/** @type {string} */ linha) => log.push(linha),
    caminhosAutorizados: () => [], livrosIds: async () => [],
  });
  return {novo, disco, pedidos, log, concedidos, loja, trocar: (/** @type {string} */ id) => { sessao = id; }};
}

test('cria o PDF com as questões na pasta da matéria e o reabre depois de fechar o app', async () => {
  const m = mundo(), rodada = m.novo();
  await rodada.abrirRodada('p1');
  const visao = await rodada.metodos.examRound('generate');
  assert.deepEqual(visao.pdf, {path: `${PASTA}Simulado Prova 1.pdf`, name: 'Simulado Prova 1.pdf'});
  assert.equal(m.disco.get(visao.pdf.path), PDF);
  assert.deepEqual(m.pedidos, [{
    title: 'Simulado: Prova 1', model: 'simulado', options: null, context: 'Cálculo I',
    markdown: '## Questão 1\n\nDerive x².\n\n## Questão 2\n\nEnuncie o TVM.',
  }]);
  const reaberto = m.novo();
  m.concedidos.length = 0;
  assert.deepEqual((await reaberto.metodos.examRound('open')).pdf, visao.pdf);
  assert.deepEqual(m.concedidos, [visao.pdf.path], 'o leitor pode ler o arquivo');
  await reaberto.metodos.examRound('capture');
  assert.equal((await reaberto.metodos.examRound('submit')).phase, 'Entregue');
});

test('nome repetido ganha número; o arquivo que já existia fica como estava', async () => {
  const m = mundo({existentes: ['Simulado Prova 1.pdf']}), rodada = m.novo();
  await rodada.abrirRodada('p1');
  const {pdf} = await rodada.metodos.examRound('generate');
  assert.equal(pdf.name, 'Simulado Prova 1-2.pdf');
  assert.equal(m.disco.get(pdf.path), PDF);
  assert.equal(m.disco.get(`${PASTA}Simulado Prova 1.pdf`), 'antigo');
});

test('falha do tutor não cria arquivo e deixa tentar de novo', async () => {
  let vez = 0;
  const m = mundo({tutor: async () => { if (!vez++) throw new Error('HTTP 500 /Users/x'); return '{"questions":["Derive x²."]}'; }});
  const rodada = m.novo();
  await rodada.abrirRodada('p1');
  await assert.rejects(rodada.metodos.examRound('generate'), {message: 'O tutor não conseguiu responder. Tente de novo.'});
  assert.equal(m.disco.size, 0);
  assert.equal((await rodada.metodos.examRound('view')).pdf, undefined);
  assert.equal((await rodada.metodos.examRound('generate')).questions.length, 1);
});

for (const onde of ['gerarPdf', 'gravarMaterialCurso', 'casca_estudo_gravar']) {
  test(`falha em ${onde}: nada fica pela metade, a frase é do catálogo e dá para repetir`, async () => {
    let quebrado = false;
    const m = mundo({falha: (comando) => { if (quebrado && comando === onde) throw new Error('EACCES /Users/x'); }});
    const rodada = m.novo();
    await rodada.abrirRodada('p1');
    quebrado = true;
    await assert.rejects(rodada.metodos.examRound('generate'), {message: '\u{E000}exam.round.pdfFailed'});
    assert.equal(m.disco.size, 0);
    assert.match(m.log.join(), /EACCES/);
    quebrado = false;
    assert.equal((await rodada.metodos.examRound('view')).pdf, undefined);
    assert.ok((await rodada.metodos.examRound('generate')).pdf.path.startsWith(PASTA));
  });
}

test('trocar de sessão no meio não grava o simulado na sessão errada', {timeout: 3000}, async () => {
  /** @type {(fala: string) => void} */
  let responder = () => {};
  const m = mundo({tutor: () => new Promise((ok) => { responder = ok; })}), rodada = m.novo();
  await rodada.abrirRodada('p1');
  const pedido = rodada.metodos.examRound('generate');
  const recusa = assert.rejects(pedido);
  await new Promise((r) => setTimeout(r, 5));
  await assert.rejects(rodada.metodos.examRound('generate'), {message: '\u{E000}exam.round.busy'});
  m.trocar('s2');
  responder('{"questions":["Derive x²."]}');
  await recusa;
  assert.equal(m.disco.size, 0);
  assert.equal(await rodada.metodos.examRound('view'), null);
});
