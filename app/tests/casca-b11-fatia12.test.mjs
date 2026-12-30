// @ts-check
/* B.11 fatia 12: DECISÃO nº 7 (runtime de peças: criar/ver peça executam o
   roteiro de verdade no kit puro, com os bloqueios fiéis) e DECISÃO nº 10
   (`ler_pdf` binário pelo pdf.js, `ler_caderno` com parser do `.xopp` e
   lista branca do fundo, `ler_livro` com o portão completo e a sessão
   BOOK_ONLY registrada ao abrir o tutor do livro). */
import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosPeca, normalizarPeca} from '../casca-real/peca-shim.mjs';
import {criarMetodosCartaoAtividades, montarDocumentoAtividade, sha256HexTexto} from '../casca-real/cartao-atividades-shim.mjs';
import {criarLojaAtividadesFake} from './apoio-loja-atividades-fake.mjs';
import {
  criarLeitorPaginasPdf, textoDaPaginaPdf, cortarTextoPaginaPdf, faixaPaginasPdf,
  tipoPaginaPdf, normalizarVisaoPaginaPdf, contagemGlifosMatematicos, desenharMarcasPdf,
} from '../casca-real/pdfpagina-shim.mjs';
import {
  lerPaginaCaderno, paginasDoXmlCaderno, textosDoXmlCaderno, latexDoXmlCaderno,
  temDoctypeCaderno, higienizarFundosCaderno,
} from '../casca-real/caderno-shim.mjs';
import {criarMetodosLivros} from '../casca-real/livros-shim.mjs';

const peca = criarMetodosPeca({idioma: () => 'pt-BR'});

const PECA_OK = {
  kit: 'roteiro', titulo: 'Busca linear', arquivo: 'busca.js', linguagem: 'JavaScript',
  codigo: ['function busca(v, alvo) {', '  for (var i = 0; i < v.length; i++) {', '  }', '}'],
  entradas: {alvo: {valor: '5', rotulo: 'alvo'}},
  roteiro: 'function (k, e) { var v = k.vetor("v", [3, 1, 4]); k.linha(1, "comeca no indice 0"); v.marcar(0, "atual"); k.linha(2, "compara com o alvo"); }',
};

test('fatia12 nº 7: normalizarPeca fiel (kit, tetos e campos nomeados)', () => {
  assert.equal(normalizarPeca(PECA_OK).titulo, 'Busca linear');
  assert.throws(() => normalizarPeca({...PECA_OK, kit: 'outro'}), /peca\.kit recebeu "outro"; esperado 'roteiro'/);
  assert.throws(() => normalizarPeca({...PECA_OK, roteiro: ''}), /peca\.roteiro recebeu ""/);
  assert.throws(() => normalizarPeca({...PECA_OK, codigo: []}), /peca\.codigo/);
  assert.throws(() => normalizarPeca(null), /peca recebeu null; esperado object/);
});

test('fatia12 nº 7: o roteiro roda de verdade (gravação dupla, passos e entradas)', () => {
  const resultado = peca.inspecionarRoteiro(PECA_OK, {});
  assert.equal(resultado.passos, 2);
  assert.equal(resultado.bloqueante, false);
  assert.deepEqual(resultado.aviso ?? resultado.avisos, []);
  assert.equal(resultado.quadros[0].nota, 'comeca no indice 0');
  assert.equal(resultado.quadros[1].linha, 2);
  assert.equal(resultado.entradas.alvo, '5');
  const comEntrada = peca.inspecionarRoteiro(PECA_OK, {alvo: '9'});
  assert.equal(comEntrada.entradas.alvo, '9');
});

test('fatia12 nº 7: aviso bloqueante recusa nos dois caminhos (o mesmo texto da 1.5.3)', () => {
  const foraDoCodigo = {...PECA_OK, roteiro: 'function (k, e) { k.linha(9, "fora"); }'};
  const inspecao = peca.inspecionarRoteiro(foraDoCodigo, {});
  assert.equal(inspecao.bloqueante, true);
  assert.ok(inspecao.avisos.some((a) => a.bloqueante && /fora do código/.test(a.texto)));
  assert.throws(() => peca.verificarRoteiro(foraDoCodigo, {}), /não foi publicada por aviso bloqueante: linha 9 fora do código/);
});

test('fatia12 nº 7: roteiro não determinístico → aviso bloqueante recusa na publicação', () => {
  /* o kit semeia Math.random e Date (determinísticos); a gravação dupla só
     diverge com estado fora do roteiro — aqui um contador no global. */
  const chave = '__summaFatia12Contador';
  const aleatorio = {...PECA_OK, roteiro: `function (k, e) { globalThis.${chave} = (globalThis.${chave} || 0) + 1; k.linha(1, String(globalThis.${chave})); }`};
  try {
    const inspecao = peca.inspecionarRoteiro(aleatorio, {});
    assert.equal(inspecao.bloqueante, true);
    assert.ok(inspecao.avisos.some((a) => a.codigo === 'naoDeterminista' && a.bloqueante));
    assert.throws(() => peca.verificarRoteiro(aleatorio, {}), /duas gravações com as mesmas entradas ficaram diferentes/);
  } finally {
    delete globalThis[chave];
  }
});

test('fatia12 nº 7: Math.random semeado pelo kit roda igual nas duas gravações', () => {
  const comRandom = {...PECA_OK, roteiro: 'function (k, e) { k.linha(1, String(Math.random())); }'};
  assert.equal(peca.inspecionarRoteiro(comRandom, {}).bloqueante, false);
});

test('fatia12 nº 7: picks fiéis de publicar e ver (id, hash, inline e entradas)', () => {
  const payload = peca.montarPayloadPeca({...PECA_OK, alternativeMarkdown: 'Busca passo a passo', toolCallId: 'tc-1'});
  assert.equal(payload.spec.title, 'Busca linear');
  assert.equal(payload.spec.katex, false);
  assert.ok(payload.paramsHash.startsWith('sha256:'));
  assert.throws(() => peca.montarPayloadPeca({...PECA_OK, pecaId: 'xyz'}),
    (/** @type {any} */ erro) => erro.name === 'ActivityStoreError' && erro.code === 'BAD_INPUT'
      && erro.message === 'pecaId inválido: recebido "xyz"; esperado act-[a-z0-9-]{3,64}',
    'pickPiecePayload: BAD_INPUT com invalidValue fiel (activity-piece.cjs:16-20; error-detail.mjs:64-66)');
  const porId = peca.montarPayloadVerPeca({pecaId: 'act-abc123'});
  assert.equal(porId.pecaId, 'act-abc123');
  assert.equal(porId.spec, null);
  const inline = peca.montarPayloadVerPeca({peca: {...PECA_OK}, entradas: {alvo: '7'}});
  assert.equal(inline.spec.peca.titulo, 'Busca linear');
  assert.equal(inline.entradas.alvo, '7');
  const solta = peca.montarPayloadVerPeca({...PECA_OK});
  assert.equal(solta.spec.peca.entradas.alvo.valor, '5');
  assert.deepEqual(solta.entradas, {});
  assert.throws(() => peca.montarPayloadVerPeca({}), /pecaId/);
});

test('fatia12 nº 7: o documento da peça carrega o kit (lib inline + marcação do roteiro)', () => {
  const corpo = peca.montarCorpoPeca(PECA_OK);
  assert.ok(corpo.includes('qr-stage'));
  assert.ok(corpo.includes('window.summaQuadroRoteiro'));
  assert.ok(corpo.includes('Busca linear'));
  assert.ok(!corpo.includes('</scr' + 'ipt><scr' + 'ipt>window.__MESA_ACTIVITY_HTML__'));
  const documento = montarDocumentoAtividade(
    {title: 'Busca linear', objective: '', alternativeMarkdown: '', html: '', css: '', js: '', katex: false, peca: normalizarPeca(PECA_OK)},
    {id: 'act-abc123', version: 1, hash: 'abc'},
    '',
    {corpoPeca: (p) => peca.montarCorpoPeca(p), cssPeca: () => peca.cssRoteiro()},
  );
  assert.ok(documento.includes('qr-stage'));
  assert.ok(documento.includes('data-theme='));
});

/* ---- integração criar → ler da loja → ver (o caminho completo do nº 7) ---- */

function criarMundoCartao() {
  const arquivos = new Map();
  const loja = criarLojaAtividadesFake();
  const invoke = async (comando, args = {}) => {
    switch (comando) {
      case 'casca_estudo_ler': return arquivos.get(args.nome) ?? null;
      case 'casca_estudo_gravar': arquivos.set(args.nome, args.texto); return null;
      case 'casca_atividade_doc_gravar': arquivos.set(`doc:${args.id}@${args.versao}`, args.html); return null;
      default:
        if (comando && comando.startsWith('casca_atividade_loja_')) return loja.invoke(comando, args);
        throw new Error(`comando inesperado no fake: ${comando}`);
    }
  };
  const cartao = criarMetodosCartaoAtividades({
    invoke, nucleos, ajudantes,
    agora: () => Date.parse('2026-12-11T12:00:00-03:00'),
    sessaoAtual: () => ({sessionId: 'mesa-1', conversationId: 'mesa-1'}),
    temaAtual: () => 'light',
    montarCorpoPeca: (p) => peca.montarCorpoPeca(p),
    cssRoteiroPeca: () => peca.cssRoteiro(),
    idiomaAtividade: () => 'pt-BR',
    /* `checkPiece` do host fiel (`desk/activity-host.cjs:107-110`,
       `desk/activity-preview.cjs:229-236`): a peça é validada no publish. */
    checkPiece: (spec) => peca.verificarRoteiro(spec.peca, {}),
  });
  return {cartao, arquivos, loja};
}

test('fatia12 nº 7: integração criar → inspecionar pela loja (a peça sai e volta a mesma)', async () => {
  const {cartao, arquivos} = criarMundoCartao();
  const payload = peca.montarPayloadPeca({...PECA_OK, alternativeMarkdown: 'Busca passo a passo'});
  assert.equal(peca.verificarRoteiro(payload.spec.peca, {}), 2);
  const escopo = await cartao.metodos.activityScope();
  /* `guard()` fiel (`desk/activity-host.cjs:114`): publicar exige toolCallId
     não vazio; o payload de `criar_peca` sempre traz a identidade da chamada.
     A 1.5.3 publica peça pelo spec direto da rota `/peca` (`desk/activity-bridge.cjs:216,320`;
     `desk/activity-piece.cjs:16-26`; `desk/activity-host.cjs:105-137`), não por `publishPreview`. */
  const publicado = await cartao.publicarAtividadeDaPonte({
    scopeRef: escopo.scopeRef, spec: payload.spec, toolCallId: payload.toolCallId || 'tc-fatia12',
  });
  assert.ok(/^act-[a-z0-9][a-z0-9-]{2,63}$/.test(publicado.id));
  const documento = arquivos.get(`doc:${publicado.id}@${publicado.version}`);
  assert.ok(documento.includes('qr-stage'), 'o documento gravado é o do roteiro');
  const lido = await cartao.metodos.activityRead({id: publicado.id, version: publicado.version, scopeRef: escopo.scopeRef});
  assert.equal(lido.spec.peca.titulo, 'Busca linear');
  const vista = peca.inspecionarRoteiro(lido.spec.peca, {});
  assert.equal(vista.passos, 2);
  assert.equal(vista.bloqueante, false);
});

/* ---- `ler_pdf` (nº 10): texto fiel, cortes, classificação e portão de visão ---- */

test('fatia12 nº 10 (pdf): texto da página compõe o acento OT1 e junta as linhas', () => {
  const texto = textoDaPaginaPdf([
    {str: 'a', fontName: 'F1', width: 5, transform: [1, 0, 0, 1, 0, 0]},
    {str: '`', fontName: 'F1', width: 5, transform: [1, 0, 0, 1, 10, 0]},
    {str: 'e', fontName: 'F1', width: 5, transform: [1, 0, 0, 1, 14, 0], hasEOL: true},
    {str: 'fim'},
  ]);
  assert.equal(texto, 'aè\nfim'); // o acento grave à frente compõe sobre o 'e' seguinte
  assert.ok(textoDaPaginaPdf([{str: 'ola', hasEOL: true}, {str: 'mundo'}]) === 'ola\nmundo');
});

test('fatia12 nº 10 (pdf): cortes, faixa e classificação fiéis', () => {
  assert.equal(cortarTextoPaginaPdf('curto').truncated, false);
  const longo = cortarTextoPaginaPdf(`${'palavra '.repeat(3000)}`);
  assert.equal(longo.truncated, true);
  assert.ok(longo.text.length <= 12000);
  assert.deepEqual(faixaPaginasPdf(2, 99, 5), {first: 2, last: 5, requestedLast: 99});
  assert.throws(() => faixaPaginasPdf(9, 9, 5), /fora do PDF; esperado de 1 a 5/);
  assert.equal(tipoPaginaPdf('', 0, 0), 'scan');
  assert.equal(tipoPaginaPdf('texto corrido', 0.2, 0), 'figure');
  assert.equal(tipoPaginaPdf('x = ∑ a_i + ∑ b_i + ∑ c_i', 0, 0, {mathGlyphs: 9, cmexGlyphs: 0}), 'formula');
  assert.equal(tipoPaginaPdf('texto corrido comum', 0, 0), 'text');
});

test('fatia12 nº 10 (pdf): visão (girar/recorte/marcas) valida como na fiel', () => {
  assert.throws(() => normalizarVisaoPaginaPdf({girar: 45}), /girar inválido: recebido 45; esperado 90, 180 ou 270/);
  assert.throws(() => normalizarVisaoPaginaPdf({imagem: 'nao', girar: 90}), /não combina com girar/);
  assert.throws(() => normalizarVisaoPaginaPdf({recorte: {x: 0.9, y: 0, largura: 0.2, altura: 0.5}}), /x \+ largura/);
  assert.throws(() => normalizarVisaoPaginaPdf({marcas: [{forma: 'estrela', x: 0, y: 0, largura: 0.1, altura: 0.1}]}), /marcas\[0\]\.forma/);
  const visao = normalizarVisaoPaginaPdf({girar: 180});
  assert.equal(visao.visual, true);
  assert.equal(contagemGlifosMatematicos([{str: 'a≤b'}]).mathGlyphs, 1);
});

test('fatia12 nº 10 (pdf): leitor completo sobre o PDF sintético (pdf.js real em Node)', async () => {
  const {gerarPdfSintetico} = await import('../scripts/gerar-pdf-sintetico.mjs');
  const {createRequire: cr} = await import('node:module');
  const {pathToFileURL: ptu} = await import('node:url');
  const req = cr(import.meta.url);
  const pdfjs = await import(ptu(req.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href);
  const bytes = gerarPdfSintetico();
  let renders = 0;
  const leitor = criarLeitorPaginasPdf({
    carregarPdfjs: async () => pdfjs,
    lerBytes: async () => bytes,
    statArquivo: () => ({mtimeMs: 7, size: bytes.length}),
    renderPage: async () => { renders++; return 'ZmFrZQ=='; },
    urlsPdfjs: {
      standardFontDataUrl: ptu(req.resolve('pdfjs-dist/package.json').replace('package.json', 'standard_fonts/')).href,
    },
  });
  const lido = await leitor.ler({file: '/a/sintetico.pdf', first: 1, last: 99, imagem: 'auto'});
  assert.equal(lido.total, 3);
  assert.equal(lido.requested.last, 99);
  assert.equal(lido.pages.length, 3);
  assert.equal(lido.next, null);
  assert.ok(lido.pages[0].text.length > 0, 'a página 1 tem texto extraído do binário');
  assert.ok(['text', 'scan', 'figure', 'formula'].includes(lido.pages[0].kind));
  const uma = await leitor.ler({file: '/a/sintetico.pdf', first: 2, imagem: 'nao'});
  assert.equal(uma.pages.length, 1);
  assert.equal(uma.pages[0].image, undefined);
  void renders;
});

test('fatia12 nº 10 (pdf): marcas desenham no canvas (circulo, destaque, seta)', () => {
  const chamadas = [];
  const ctx = {
    canvas: {width: 200, height: 200},
    save: () => chamadas.push('save'), restore: () => chamadas.push('restore'),
    beginPath: () => chamadas.push('beginPath'), rect: () => {}, clip: () => {},
    ellipse: () => chamadas.push('ellipse'), stroke: () => chamadas.push('stroke'),
    fill: () => chamadas.push('fill'), fillRect: () => chamadas.push('fillRect'),
    strokeRect: () => chamadas.push('strokeRect'), moveTo: () => {}, lineTo: () => {}, closePath: () => {},
  };
  desenharMarcasPdf(ctx, [
    {forma: 'circulo', x: 0.1, y: 0.1, largura: 0.2, altura: 0.2},
    {forma: 'destaque', x: 0.4, y: 0.1, largura: 0.2, altura: 0.2},
    {forma: 'seta', x: 0.7, y: 0.1, largura: 0.2, altura: 0.2},
  ], {width: 200, height: 200}, null);
  assert.ok(chamadas.includes('ellipse'));
  assert.ok(chamadas.includes('fillRect'));
  assert.ok(chamadas.includes('restore'));
});

/* ---- `ler_caderno` (nº 10): parser, lista branca e fluxo completo ---- */

const XML_CADERNO = [
  '<xournal><metadata/><page width="600" height="800">',
  '<background type="solid" color="#ffffffff" style="plain"/>',
  '<layer><text x="10" y="20" size="12">Ola&apos;caderno</text>',
  '<teximage text="x^2+1"/></layer></page>',
  '<page width="600" height="800"><background type="solid" color="#ffffffff" style="plain"/>',
  '<layer><text x="10" y="20" size="12">segunda&nbsp;pagina</text></layer></page></xournal>',
].join('');

function depsCaderno(overrides = {}) {
  const gz = zlib.gzipSync(Buffer.from(XML_CADERNO, 'utf8'));
  return {
    conhecidos: () => ['/a/caderno.xopp'],
    realpath: async (p) => p,
    lerBytes: async () => new Uint8Array(gz),
    gunzip: async (bytes) => zlib.gunzipSync(Buffer.from(bytes)).toString('utf8'),
    statArquivo: async () => ({tamanho: gz.length, ehArquivo: true}),
    arquivoExiste: async () => false,
    pdfAuthorize: async () => null,
    exportarPagina: async () => ({png: 'ZmFrZQ==', backgroundIgnored: false}),
    idioma: () => 'pt-BR',
    ...overrides,
  };
}

test('fatia12 nº 10 (caderno): parser do .xopp (páginas, textos, latex, DOCTYPE)', () => {
  assert.equal(paginasDoXmlCaderno(XML_CADERNO).length, 2);
  assert.deepEqual(textosDoXmlCaderno(paginasDoXmlCaderno(XML_CADERNO)[0]), ["Ola'caderno"]);
  assert.deepEqual(latexDoXmlCaderno(paginasDoXmlCaderno(XML_CADERNO)[0]), ['x^2+1']);
  assert.equal(temDoctypeCaderno('<?xml version="1.0"?><!DOCTYPE xournal [<!ENTITY x "y">]>'), true);
  assert.equal(temDoctypeCaderno(XML_CADERNO), false);
});

test('fatia12 nº 10 (caderno): lista branca do fundo (sólido fica, pdf não autorizado vira branco)', async () => {
  const xml = '<xournal><page><background type="pdf" domain="absolute" filename="/etc/fora.pdf" pageno="0"/></page>'
    + '<page><background type="solid" color="#ff0000ff" style="ruled"/></page></xournal>';
  const saneado = await higienizarFundosCaderno(xml, {
    notebookPath: '/a/caderno.xopp',
    realpath: async (p) => p,
    pdfAuthorize: async () => null,
    arquivoExiste: async () => false,
    statArquivo: async () => ({ehArquivo: true}),
  });
  assert.ok(saneado.xml.includes('type="solid" color="#ffffffff"'));
  assert.equal(saneado.backgroundIgnored, true);
  assert.ok(saneado.xml.includes('color="#ff0000ff"'));
});

test('fatia12 nº 10 (caderno): leitura completa e recusas fiéis', async () => {
  const lida = await lerPaginaCaderno({caminho: '/a/caderno.xopp', pagina: 1}, depsCaderno());
  assert.equal(lida.page, 1);
  assert.equal(lida.total, 2);
  assert.deepEqual(lida.text, ["Ola'caderno"]);
  assert.deepEqual(lida.latex, ['x^2+1']);
  assert.equal(lida.image, 'ZmFrZQ==');
  await assert.rejects(() => lerPaginaCaderno({caminho: '/a/outro.xopp', pagina: 1}, depsCaderno()), /fora da lista conhecida/);
  await assert.rejects(() => lerPaginaCaderno({caminho: '/a/caderno.xopp', pagina: 0}, depsCaderno()), /pagina inválido/);
  await assert.rejects(() => lerPaginaCaderno({caminho: '/a/caderno.xopp', pagina: 9}, depsCaderno()), /página não existe: recebido 9; esperado entre 1 e 2/);
  await assert.rejects(
    () => lerPaginaCaderno({caminho: '/a/caderno.xopp', pagina: 1}, depsCaderno({gunzip: async () => '<!DOCTYPE x><xournal/>'})),
    /DOCTYPE ou ENTITY não suportados/,
  );
  await assert.rejects(
    () => lerPaginaCaderno({caminho: '/a/caderno.xopp', pagina: 1}, depsCaderno({exportarPagina: async () => { throw new Error('mesa-ler-caderno-erro:o Xournal++ não iniciou: recebido xournalpp'); }})),
    /não iniciou/,
  );
});

test('fatia12 regressão S1 (caderno): xml cru vai ao host e backgroundIgnored volta dele', async () => {
  /** @type {any} */
  let pedido;
  const lida = await lerPaginaCaderno({caminho: '/a/caderno.xopp', pagina: 1}, depsCaderno({
    exportarPagina: async (entrada) => {
      pedido = entrada;
      return {png: 'cG5nLWhvc3Q=', backgroundIgnored: true};
    },
  }));
  assert.equal(pedido.xml, XML_CADERNO, 'sem higienização dupla no renderer');
  assert.deepEqual(pedido.anexos, [], 'os anexos reais são derivados da cópia canônica no host');
  assert.equal(lida.image, 'cG5nLWhvc3Q=');
  assert.equal(lida.backgroundIgnored, true);
});

test('fatia12 regressão S1 (caderno): erro de leitura usa prefixo exato, não substring', async () => {
  const erroComCodigoNoCaminho = depsCaderno({
    lerBytes: async () => { throw new Error('ler_xopp: recebido caminho "/a/[badFormat].xopp"; esperado um .xopp existente'); },
  });
  await assert.rejects(
    () => lerPaginaCaderno({caminho: '/a/caderno.xopp', pagina: 1}, erroComCodigoNoCaminho),
    /arquivo não encontrado/,
  );
  const erroBadFormat = depsCaderno({
    lerBytes: async () => { throw new Error('ler_xopp: [badFormat] gzip inválido'); },
  });
  await assert.rejects(
    () => lerPaginaCaderno({caminho: '/a/caderno.xopp', pagina: 1}, erroBadFormat),
    /formato não reconhecido/,
  );
});

/* ---- `ler_livro` (nº 10): portão completo e BOOK_ONLY ---- */

function criarMundoLivro() {
  const livros = new Map();
  const invoke = async (comando, args = {}) => {
    switch (comando) {
      case 'casca_livro_ler': return livros.get(`${args.id}/${args.nome}`) ?? null;
      case 'casca_livro_gravar': livros.set(`${args.id}/${args.nome}`, args.base64); return null;
      case 'casca_livros_listar': return [...new Set([...livros.keys()].map((k) => k.split('/')[0]))];
      default: throw new Error(`comando inesperado: ${comando}`);
    }
  };
  const b64 = (txt) => Buffer.from(txt, 'utf8').toString('base64');
  const id = 'a'.repeat(64);
  const indice = {
    titulo: 'Livro Sintético', paginas: 3,
    secoes: [{titulo: 'Capítulo 1', pagina: 1, nivel: 0}, {titulo: 'Respostas dos exercícios', pagina: 3, nivel: 0}],
    paginasRespostas: [3],
    blocos: [
      {pagina: 1, passo: 1, tipo: 'texto', texto: 'Introdução ao tema.'},
      {pagina: 2, passo: 1, tipo: 'texto', texto: 'Segunda página lida.'},
      {pagina: 3, passo: 1, tipo: 'texto', texto: 'Resposta secreta.', respostaPara: 'e1'},
    ],
  };
  livros.set(`${id}/indice.json`, b64(JSON.stringify(indice)));
  livros.set(`${id}/leitura.json`, b64(JSON.stringify({pagina: 1, leuAte: {pagina: 1, passo: 1}})));
  livros.set(`${id}/tutor.json`, b64(JSON.stringify({id: 'tutor-1', engine: 'opencode', mensagens: [], modelo: '', esforco: ''})));
  const livrosMetodos = criarMetodosLivros({
    invoke, nucleos, ajudantes,
    coletarTutor: async () => '',
    indexar: async () => { throw new Error('não indexa neste teste'); },
    emitirProgressoLivros: () => {},
    escolherPdf: async () => null,
    lerItensLivro: async () => [],
    registrarNoCadernoLivro: async () => false,
    revisaoAtual: () => null,
  });
  return {livrosMetodos, id, livros};
}

test('fatia12 nº 10 (livro): portão completo (pagina, adiantada, texto, resposta)', async () => {
  const {livrosMetodos, id} = criarMundoLivro();
  const fora = await livrosMetodos.livroLeituraTutor(id, 99);
  assert.equal(fora.motivo, 'pagina');
  assert.equal(fora.sumario.length, 2);
  assert.deepEqual(fora.leuAte, {pagina: 1, passo: 1});
  const adiantada = await livrosMetodos.livroLeituraTutor(id, 2);
  assert.equal(adiantada.motivo, 'adiantada');
  const ok = await livrosMetodos.livroLeituraTutor(id, 1);
  assert.equal(ok.motivo, undefined);
  assert.ok(ok.texto.includes('Introdução'));
  const resposta = await livrosMetodos.livroLeituraTutor(id, 3);
  assert.equal(resposta.motivo, 'adiantada');
});

test('fatia12 nº 10 (livro): página de respostas abre com tentativa registrada', async () => {
  const mundo = criarMundoLivro();
  const {livrosMetodos, id, livros} = mundo;
  const b64 = (txt) => Buffer.from(txt, 'utf8').toString('base64');
  livros.set(`${id}/leitura.json`, b64(JSON.stringify({pagina: 3, leuAte: {pagina: 3, passo: 1}})));
  const bloqueada = await livrosMetodos.livroLeituraTutor(id, 3);
  assert.equal(bloqueada.motivo, 'resposta');
  livros.set(`${id}/exercicios.json`, b64(JSON.stringify({e1: {attempts: [{text: 'x', correct: false}]}})));
  const aberta = await livrosMetodos.livroLeituraTutor(id, 3);
  assert.equal(aberta.motivo, undefined);
  assert.ok(aberta.texto.includes('Resposta secreta'));
});

test('fatia12 nº 7: documento de análise embute lib, roteiro literal e postMessage', () => {
  const corpo = peca.montarCorpoAnalisePeca(PECA_OK, {alvo: '9'});
  assert.ok(corpo.includes('__summaAnalisarRoteiro'));
  assert.ok(corpo.includes('peca-run-result'));
  assert.ok(corpo.includes('comeca no indice 0'));
  assert.ok(corpo.includes('"alvo":"9"'));
  assert.ok(peca.montarLibRoteiro().includes('__summaAnalisarRoteiro'));
});

test('fatia12: sha256 do porte confere o vetor conhecido', () => {
  assert.equal(sha256HexTexto('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});
