// @ts-check
/* Prova que o executor MCP em processo (`mesa-mcp-executor.mjs`, servido pelo
   Rust via HTTP Streamable sem processos Node/Bun) expõe exatamente as mesmas
   ferramentas, schemas, textos, permissões e isolamento por conversa do
   `mesa-mcp.mjs`, incluindo a delegação de cartão para a janela lateral solta. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  listarFerramentasMcp,
  executarFerramentaMcp,
  _limparEstadoMcpExecutorParaTeste,
} from '../casca-real/mesa-mcp-executor.mjs';
import {mesaTools} from '../src-tauri/src/mesa-mcp.mjs';

const CONCESSAO_ATIVIDADE = JSON.stringify({url: 'http://127.0.0.1:43210/activity', token: 'tok'});
const CONCESSAO_MATERIAL = JSON.stringify({url: 'http://127.0.0.1:43210/pdf', token: 'tok'});

function envLegado(/** @type {'principal' | 'lateral' | 'livro'} */ papel, /** @type {boolean} */ ingles) {
  const base = {
    SUMMA_MESA_BRIDGE: '/tmp/ponte.json',
    LEARNING_DESK_GGB_BRIDGE: papel === 'lateral' ? '' : '/tmp/ponte.json',
    LEARNING_DESK_ACTIVITY_BRIDGE: CONCESSAO_ATIVIDADE,
    LEARNING_DESK_MATERIAL_BRIDGE: papel === 'lateral' ? '' : CONCESSAO_MATERIAL,
    LEARNING_DESK_CARD_BRIDGE: CONCESSAO_ATIVIDADE,
    LEARNING_DESK_TUTOR_LANGUAGE: ingles ? 'en' : 'pt-BR',
    SUMMA_CONVERSA: 'conv-teste',
  };
  if (papel === 'lateral') return {...base, LEARNING_DESK_PDF_ONLY: '1'};
  if (papel === 'livro') return {...base, SUMMA_BOOK_ONLY: '1', SUMMA_BOOK_ID: 'a'.repeat(64)};
  return base;
}

test('catálogo de ferramentas, descrições e schemas é idêntico ao mesa-mcp.mjs nos 3 papéis e 2 idiomas', () => {
  for (const papel of /** @type {const} */ (['principal', 'lateral', 'livro'])) {
    for (const ingles of [false, true]) {
      const esperado = mesaTools(envLegado(papel, ingles)).map(({name, description, inputSchema}) => ({
        name, description, inputSchema,
      }));
      const recebido = listarFerramentasMcp({papel, ingles}).tools;
      assert.deepEqual(recebido, esperado, `divergência em papel=${papel} ingles=${ingles}`);
    }
  }
});

test('calcular e conferir_conta rodam em processo com os mesmos textos do mesa-mcp.mjs', async () => {
  const legado = new Map(mesaTools(envLegado('principal', false)).map((t) => [t.name, t]));
  const calcLegado = await legado.get('calcular').call({expressao: 'sin(90) + 2^3', graus: true});
  const calcNovo = await executarFerramentaMcp(
    {conversa: 'c1', papel: 'principal', ingles: false, tool: 'calcular', arguments: {expressao: 'sin(90) + 2^3', graus: true}},
    {executarPonte: async () => { throw Error('não deve chamar ponte'); }},
  );
  assert.deepEqual(calcNovo, calcLegado);

  const confArgs = {tipo: 'derivada', conta: 'x^3 + 2x', resposta: '3x^2 + 2'};
  const confLegado = await legado.get('conferir_conta').call(confArgs);
  const confNovo = await executarFerramentaMcp(
    {conversa: 'c1', papel: 'principal', ingles: false, tool: 'conferir_conta', arguments: confArgs},
    {executarPonte: async () => { throw Error('não deve chamar ponte'); }},
  );
  assert.deepEqual(confNovo, confLegado);
});

test('permissões por papel bloqueiam ferramentas fora do escopo', async () => {
  const lateralGeo = await executarFerramentaMcp(
    {conversa: 'sc-1', papel: 'lateral', tool: 'geogebra', arguments: {action: 'state'}},
    {executarPonte: async () => { throw Error('não deve chamar ponte'); }},
  );
  assert.equal(lateralGeo.isError, true);
  assert.match(lateralGeo.content[0].text, /unknown tool: geogebra/);

  const livroPdf = await executarFerramentaMcp(
    {conversa: 'bk-1', papel: 'livro', livro: 'a'.repeat(64), tool: 'ler_pdf', arguments: {caminho: '/a.pdf', pagina: 1}},
    {executarPonte: async () => { throw Error('não deve chamar ponte'); }},
  );
  assert.equal(livroPdf.isError, true);
  assert.match(livroPdf.content[0].text, /unknown tool: ler_pdf/);
});

test('isolamento entre conversas: pdfEntregues e recusasSeguidas do quiz não vazam entre sessões', async () => {
  _limparEstadoMcpExecutorParaTeste();
  const lerPdf = (/** @type {string} */ sessaoMcp) => executarFerramentaMcp(
    {conversa: sessaoMcp, sessaoMcp, papel: 'principal', tool: 'ler_pdf', arguments: {caminho: '/a.pdf', pagina: 1}},
    {executarPonte: async () => ({read: true, file: '/a.pdf', total: 5, pages: [{page: 1, text: 'Página 1'}]})},
  );

  const a1 = await lerPdf('mcp-conv-A');
  const b1 = await lerPdf('mcp-conv-B');
  const a2 = await lerPdf('mcp-conv-A');
  /* Na primeira leitura de B, a página 1 ainda não tinha sido entregue para B. */
  assert.equal(a1.content[0].text, b1.content[0].text);
  /* Na segunda leitura de A, o resumo cita que a página 1 já foi entregue antes. */
  assert.notEqual(a2.content[0].text, a1.content[0].text);

  /* Recusas seguidas do gabarito do quiz contam por conversa, não globalmente. */
  const quizErrado = {
    question: 'Qual é a derivada de $x^3$?',
    options: [{label: '$3x^2$'}, {label: '$x^2$'}],
    correctAnswer: '$x^2$',
    conferir: {tipo: 'derivada', conta: 'x^3'},
  };
  const rA1 = await executarFerramentaMcp(
    {conversa: 'conv-A', sessaoMcp: 'mcp-conv-A', papel: 'principal', tool: 'quiz', arguments: quizErrado},
    {executarPonte: async () => { throw Error('quiz recusado não pode ir à ponte'); }},
  );
  const rB1 = await executarFerramentaMcp(
    {conversa: 'conv-B', sessaoMcp: 'mcp-conv-B', papel: 'principal', tool: 'quiz', arguments: quizErrado},
    {executarPonte: async () => { throw Error('quiz recusado não pode ir à ponte'); }},
  );
  const rA2 = await executarFerramentaMcp(
    {conversa: 'conv-A', sessaoMcp: 'mcp-conv-A', papel: 'principal', tool: 'quiz', arguments: quizErrado},
    {executarPonte: async () => { throw Error('quiz recusado não pode ir à ponte'); }},
  );
  assert.match(rA1.content[0].text, /Corrija o quiz/);
  assert.match(rB1.content[0].text, /Corrija o quiz/, 'primeira recusa em B não herda a contagem de A');
  assert.match(rA2.content[0].text, /segunda recusa seguida/);
});

test('quiz e perguntar delegam à janela lateral solta quando a conversa pertence a ela', async () => {
  _limparEstadoMcpExecutorParaTeste();
  let ponteChamada = false;
  const resultado = await executarFerramentaMcp(
    {
      conversa: 'sc-solta',
      sessaoMcp: 'mcp-sc-solta',
      papel: 'lateral',
      tool: 'perguntar',
      arguments: {question: 'Qual o passo seguinte?'},
    },
    {
      delegarCartao: () => true,
      executarPonte: async () => { ponteChamada = true; return {shown: true, id: 'x'}; },
    },
  );
  assert.equal(ponteChamada, false);
  assert.equal(resultado.__delegarCartao.cardKind, 'ask');
  assert.equal(resultado.__delegarCartao.corpo.question, 'Qual o passo seguinte?');
});

test('ler_livro carimba o livro da sessão e nunca o argumento do modelo', async () => {
  const livroId = 'b'.repeat(64);
  /** @type {any} */
  let enviado = null;
  const res = await executarFerramentaMcp(
    {conversa: 'bk-1', papel: 'livro', livro: livroId, tool: 'ler_livro', arguments: {pagina: 3, livro: 'f'.repeat(64)}},
    {executarPonte: async (kind, corpo) => { enviado = {kind, corpo}; return {read: true, titulo: 'Livro', pagina: 3, paginas: 10, texto: 'Conteúdo'}; }},
  );
  assert.equal(enviado.kind, 'book-page');
  assert.equal(enviado.corpo.livro, livroId);
  assert.equal(res.isError, undefined);
});
