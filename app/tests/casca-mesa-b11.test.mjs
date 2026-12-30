// @ts-check
/* B.11 fatia 2 (B8#9): o catálogo MCP `mesa` do porte é o da 1.5.3 —
   `mesaTools(env)` de `summa-mcp/tools.mjs:362-391` na sessão principal
   (todas as concessões) registra 17 ferramentas nesta ordem; o servidor
   `mesa-mcp.mjs` as lista e executa contra um fake determinístico da
   ponte (o papel do `mesa.rs` + executor da janela). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';
import {copiarMcp} from './apoio-arquivos-mcp.mjs';

/** A ordem da 1.5.3, com a `conferir_conta` do porte ao lado da `calcular`. */
const ORDEM_FIEL = [
  'calcular', 'conferir_conta', 'quiz', 'perguntar', 'geogebra',
  'previsualizar_atividade', 'criar_atividade', 'criar_peca', 'ver_peca',
  'ver_figura', 'propor_revisao', 'ler_pdf', 'buscar_material',
  'listar_materiais', 'ver_progresso', 'ler_caderno', 'criar_pdf', 'salvar_nota',
];

function prepararCopia() {
  const dir = mkdtempSync(path.join(tmpdir(), 'mesa-b11-'));
  copiarMcp(dir);
  return dir;
}

/** Fake determinístico da ponte: devolve o payload fiel de cada rota. */
async function subirFake() {
  const payloads = {
    '/card': {shown: true, id: 'card-1'},
    '/preview': {previewed: true, previaId: 'prv-1', width: 760, theme: 'claro', contentHeight: 420, consoleMessages: [], activity: {id: 'act-1', version: 1}, screenshot: {data: 'QUJD', mimeType: 'image/png'}},
    '/activity': {published: true, id: 'act-1', version: 1, title: 'Atividade', view: 'atividade'},
    '/peca': {published: true, id: 'act-2', version: 1, title: 'Busca binária'},
    '/ver-peca': {viewed: true, passos: 3, avisos: [], quadros: [{passo: 1, marco: 'início'}], bloqueante: false, screenshot: {data: 'QUJD', mimeType: 'image/png'}},
    '/figure': {viewed: true, width: 560, theme: 'claro', contentHeight: 300, plots: 1, svgs: 0, warnings: [], removed: [], screenshot: {data: 'QUJD', mimeType: 'image/png'}},
    '/review-proposal': {proposed: true, status: 'approved', saved: true, item: {question: 'Quanto é 2+2?', attempt: '', difficulty: '', errorKind: 'none', ref: {name: 'Livro.pdf', page: 3}}},
    '/pdf-page': {read: true, file: '/tmp/Livro.pdf', total: 20, requested: {first: 1, last: 1}, pages: [{page: 1, kind: 'text', text: 'Teorema fundamental do cálculo.'}]},
    '/search': {searched: true, query: 'teorema', hits: [{path: '/tmp/Livro.pdf', name: 'Livro.pdf', page: 1, snippet: 'Teorema fundamental do cálculo.'}], truncated: false, indexing: false},
    '/materials': {listed: true, materials: [{path: '/tmp/Livro.pdf', name: 'Livro.pdf'}], truncated: false},
    '/progress': {progress: true, due: 1, active: 2, inactive: 0, items: [{question: 'O que é derivada?', name: 'Livro.pdf', page: 5}]},
    '/notebook-page': {read: true, file: '/tmp/caderno.xopp', page: 1, total: 2, text: ['anotação do aluno'], latex: [], image: 'QUJD', missingPdf: false, backgroundIgnored: false},
    '/pdf': {prepared: true, title: 'Resumo', model: 'resumo', diagnostics: []},
    '/notes': {suggested: true, id: 'nota-1', title: 'Resumo da aula'},
    '/book-page': {pagina: 1, texto: 'texto revelado', sumario: [{pagina: 1, titulo: 'Capítulo 1'}]},
    '/run': {ok: true, state: {objects: 'f(x) = x^2', count: 1}},
    '/state': {ok: true, state: {objects: 'f(x) = x^2', count: 1}},
    '/screenshot': {png: 'QUJD'},
  };
  const server = createServer((req, res) => {
    let corpo = '';
    req.on('data', (chunk) => { corpo += chunk; });
    req.on('end', () => {
      if (req.headers['x-summa-token'] !== 'tok') { res.writeHead(403).end('{}'); return; }
      const carga = payloads[/** @type {keyof typeof payloads} */ (req.url || '')];
      res.writeHead(carga ? 200 : 404, {'content-type': 'application/json'});
      res.end(JSON.stringify(carga || {error: `rota ${req.url} fora do fake`}));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const porta = /** @type {any} */ (server.address()).port;
  return {server, porta};
}

async function conversarComServidor(dir, env, pedidos) {
  const proc = spawn(process.execPath, [path.join(dir, 'mesa-mcp.mjs')], {
    env: {...process.env, ...env}, stdio: ['pipe', 'pipe', 'pipe'],
  });
  let saida = '';
  proc.stdout.on('data', (chunk) => { saida += chunk; });
  for (const pedido of pedidos) proc.stdin.write(`${JSON.stringify(pedido)}\n`);
  proc.stdin.end();
  await new Promise((resolve, reject) => {
    proc.on('exit', resolve);
    proc.on('error', reject);
    setTimeout(() => { proc.kill('SIGKILL'); }, 15000).unref?.();
  });
  return saida.trim().split('\n').filter(Boolean).map((linha) => JSON.parse(linha));
}
const textoDe = (/** @type {any} */ resultado) =>
  (resultado?.content || []).map((/** @type {any} */ parte) => parte.type === 'text' ? parte.text : '').filter(Boolean).join('\n');
const imagemDe = (/** @type {any} */ resultado) =>
  (resultado?.content || []).find((/** @type {any} */ parte) => parte.type === 'image');

test('B8#9: catálogo registrado é o da 1.5.3 (17 nomes, mesma ordem, mais a conferir_conta) e cada ferramenta responde', async () => {
  const dir = prepararCopia();
  const {server, porta} = await subirFake();
  const ponteGg = path.join(dir, 'mesa-ponte.json');
  writeFileSync(ponteGg, JSON.stringify({port: porta, token: 'tok'}));
  const env = {
    LEARNING_DESK_ACTIVITY_BRIDGE: JSON.stringify({url: `http://127.0.0.1:${porta}/activity`, token: 'tok'}),
    LEARNING_DESK_MATERIAL_BRIDGE: JSON.stringify({url: `http://127.0.0.1:${porta}/pdf`, token: 'tok'}),
    LEARNING_DESK_CARD_BRIDGE: JSON.stringify({url: `http://127.0.0.1:${porta}/activity`, token: 'tok'}),
    LEARNING_DESK_GGB_BRIDGE: ponteGg,
    LEARNING_DESK_TUTOR_LANGUAGE: 'pt-BR',
  };
  const chamadas = [
    ['calcular', {expressao: '2+3*4'}],
    ['quiz', {question: 'Quanto é 2+2?', options: [{label: '4'}], correctAnswer: '4'}],
    ['perguntar', {questions: [{question: 'Qual o próximo tema?'}]}],
    ['geogebra', {action: 'run', command: 'f(x)=x^2'}],
    ['previsualizar_atividade', {html: '<p>oi</p>'}],
    ['criar_atividade', {title: 'Conta', html: '<p>oi</p>'}],
    ['criar_peca', {kit: 'roteiro', titulo: 'Busca', arquivo: 'busca.js', linguagem: 'js', codigo: ['// 1'], entradas: {}, roteiro: '(k) => {}', alternativeMarkdown: 'busca binária'}],
    ['ver_peca', {pecaId: 'act-2'}],
    ['ver_figura', {kind: 'plot', source: 'titulo: T\nfuncao: x^2'}],
    ['propor_revisao', {question: 'Quanto é 2+2?'}],
    ['ler_pdf', {caminho: '/tmp/Livro.pdf', pagina: 1}],
    ['buscar_material', {consulta: 'teorema'}],
    ['listar_materiais', {}],
    ['ver_progresso', {}],
    ['ler_caderno', {caminho: '/tmp/caderno.xopp', pagina: 1}],
    ['criar_pdf', {title: 'Resumo', markdown: '# Resumo'}],
    ['salvar_nota', {titulo: 'Resumo da aula', conteudo: '# notas'}],
  ];
  const pedidos = [
    {jsonrpc: '2.0', id: 1, method: 'initialize', params: {protocolVersion: '2024-11-05'}},
    {jsonrpc: '2.0', id: 2, method: 'tools/list', params: {}},
    ...chamadas.map(([nome, args], indice) => ({
      jsonrpc: '2.0', id: 10 + indice, method: 'tools/call', params: {name: nome, arguments: args},
    })),
  ];
  try {
    const respostas = await conversarComServidor(dir, env, pedidos);
    const lista = respostas.find((r) => r.id === 2)?.result?.tools || [];
    assert.deepEqual(lista.map((/** @type {any} */ t) => t.name), ORDEM_FIEL);
    const porNome = new Map(lista.map((/** @type {any} */ t) => [t.name, t]));
    assert.equal(porNome.get('ler_pdf')?.description.startsWith('Reads pages of a PDF'), true);
    assert.equal(porNome.get('calcular')?.description.startsWith('Evaluates one numeric expression'), true);
    assert.deepEqual(Object.keys(porNome.get('ler_pdf')?.inputSchema?.properties || {}), ['caminho', 'pagina', 'ate', 'imagem', 'girar', 'recorte', 'ampliar', 'marcas']);
    assert.deepEqual(Object.keys(porNome.get('ler_caderno')?.inputSchema?.properties || {}), ['caminho', 'pagina']);
    const porId = new Map(respostas.map((r) => [r.id, r.result]));
    const texto = (/** @type {number} */ id) => textoDe(porId.get(id));
    assert.equal(texto(10), 'Resultado: 14');
    assert.match(texto(11), /^Mostrado ao aluno\./);
    assert.match(texto(12), /^Mostrado ao aluno\./);
    assert.match(texto(13), /Comando aceito pelo GeoGebra\./);
    assert.match(texto(14), /Prévia em 760px \(claro\): o conteúdo pede 420px/);
    assert.ok(imagemDe(porId.get(14)), 'prévia com print');
    assert.match(texto(15), /mostrada na conversa/);
    assert.match(texto(16), /Peça “Busca binária” mostrada na conversa/);
    assert.match(texto(17), /^3 passos/);
    assert.ok(imagemDe(porId.get(17)), 'ver_peca com print');
    assert.match(texto(18), /^Figura em 560px \(claro\)/);
    assert.ok(imagemDe(porId.get(18)), 'ver_figura com print');
    assert.match(texto(19), /O aluno aprovou e guardou este card:/);
    assert.match(texto(20), /Livro\.pdf \(20 páginas/);
    assert.match(texto(20), /--- p\. 1 ---/);
    assert.match(texto(21), /Livro\.pdf, p\. 1:/);
    assert.match(texto(22), /Materiais \(1\):/);
    assert.match(texto(23), /Caderno: 1 para revisar agora, 2 ativos, 0 inativos\./);
    assert.match(texto(24), /página 1 de 2/);
    assert.ok(imagemDe(porId.get(24)), 'ler_caderno com imagem');
    assert.match(texto(25), /preparado no modelo resumo no diálogo de PDF/);
    assert.match(texto(26), /sugerida ao aluno\. Ela só será gravada em Notas\//);
  } finally {
    server.close();
  }
});

test('B8#9: gating por concessão espelha mesaTools (livro, pdf-only, nada)', async () => {
  const dir = prepararCopia();
  const {mesaTools} = await import(pathToFileURL(path.join(dir, 'mesa-mcp.mjs')).href);
  const grant = (/** @type {string} */ sufixo) => JSON.stringify({url: `http://127.0.0.1:9${sufixo}`, token: 'tok'});
  const nomes = (/** @type {any} */ env) => mesaTools(env).map((/** @type {any} */ t) => t.name);
  const principal = {
    LEARNING_DESK_ACTIVITY_BRIDGE: grant('/activity'),
    LEARNING_DESK_MATERIAL_BRIDGE: grant('/pdf'),
    LEARNING_DESK_CARD_BRIDGE: grant('/activity'),
    LEARNING_DESK_GGB_BRIDGE: '/tmp/ponte.json',
    LEARNING_DESK_TUTOR_LANGUAGE: 'pt-BR',
  };
  assert.deepEqual(nomes(principal), ORDEM_FIEL);
  assert.deepEqual(nomes({...principal, SUMMA_BOOK_ONLY: '1'}), ['calcular', 'conferir_conta', 'ler_livro', 'ver_figura']);
  assert.deepEqual(
    nomes({...principal, LEARNING_DESK_PDF_ONLY: '1'}),
    ['calcular', 'ler_pdf', 'buscar_material', 'listar_materiais', 'ler_caderno', 'quiz', 'perguntar'],
  );
  assert.deepEqual(nomes({}), ['calcular']);
  assert.deepEqual(nomes({LEARNING_DESK_ACTIVITY_BRIDGE: '{"url":"http://exemplo.com/activity","token":"tok"}'}), ['calcular']);
});
