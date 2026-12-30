// @ts-check
/* B.11 fatia 11 (DECISÃOs nº 6, 8 e 9): o executor da mesa imprime PNG de
   verdade (prévia e figura), desenha a cerca `plot` pelo markup do chat e
   abre o diálogo de revisão que grava só ao aprovar. Os falsos têm nome:
   medidor e impressora substituem as janelas escondidas (Node não tem
   WebKit); o markup falso desenha o plot com o renderer fiel de
   `plot-figure` e limpa script/atributo de evento como o DOMPurify faria,
   só no recorte que estes testes exercitam. A prova do rasterizador real
   é a captura nos dois temas (RESULTADO-B11-FATIA11.md). */
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {after, test} from 'node:test';
import vm from 'node:vm';
import {plotFigure} from '../casca-real/src/figures/plot-figure.mjs';
import {contagensDoCorpo, descreverRecebido, nomesDeHtml, validarPedidoFigura, CSS_FIGURA} from '../casca-real/figura-shim.mjs';
import {criarHostRevisao, criarLojaTurnosAluno} from '../casca-real/revisao-shim.mjs';
import {daTela} from './apoio-conversa-na-tela.mjs';

/* O timer do prazo do host de revisão é `unref` como no fiel
   (review-proposal-host.cjs:203): aguardar só ele drena o loop e o
   runner cancela os subtestes pendentes (visto no CI nos 3 SOs).
   Um intervalo referenciado mantém este arquivo vivo até o fim. */
const manterVivo = setInterval(() => {}, 1000);
after(() => clearInterval(manterVivo));

const nucleosModulo = await import('../casca-real/nucleos-casca.mjs');
const nucleoRevisao = nucleosModulo.nucleos.review;

/** @type {Map<string, string>} a loja do estudo em memória */
const lojaEstudo = new Map();
/** @type {Map<string, any>} respostas do executor por id de pedido */
const respostasMesa = new Map();
/** @type {Map<string, (evento: {payload: any}) => void>} ouvintes Tauri registrados */
const ouvintesTauri = new Map();

/** @param {string} comando @param {any} args */
async function invokeFalso(comando, args = {}) {
  switch (comando) {
    case 'casca_estudo_ler':
      return lojaEstudo.get(String(args.nome)) ?? null;
    case 'casca_estudo_gravar':
      lojaEstudo.set(String(args.nome), String(args.texto));
      return null;
    case 'casca_mesa_responder':
      respostasMesa.set(String(args.id), args.resultado);
      return null;
    case 'casca_tutor_http':
      return {status: 200, payload: []};
    case 'casca_lado_prova':
      return '';
    case 'casca_config':
      return {dir: '', estadoJson: JSON.stringify({courseId: 'curso-b14-teste', courseName: 'Matéria B14'}), pdf: null, medir: false, tutorFake: true, tutorBinario: 'fake-de-teste', ggbPack: false, ggbComando: null, capturarDisponivel: false};
    default:
      return {};
  }
}

/** O markup falso do teste: cerca plot pelo renderer fiel; SVG com script e
 *  atributo de evento fora (o recorte do DOMPurify que importa aqui). */
function markupFalsoParaFiguras(texto) {
  const cercaPlot = /```plot\n([\s\S]*?)```/.exec(texto);
  if (cercaPlot) return plotFigure(cercaPlot[1]).html;
  return texto
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/\son\w+="[^"]*"/gi, '')
    .replace(/\son\w+='[^']*'/gi, '');
}

/** O medidor falso nomeado (Node não monta iframe). */
const MedidorFalsoParaExecutor = {
  /** @type {{level: string, text: string}[]} console que a medição devolve */
  consoleMessages: [],
  /** @type {number | null} última largura que o executor pediu para medir */
  ultimaLargura: null,
  /** quando true, a medição de documento lança (cai para o corpo, B4) */
  falharMedicaoFigura: false,
  /** @param {any} _spec @param {string} [_tema] @param {number} [largura] */
  async medir(_spec, _tema, largura) {
    this.ultimaLargura = typeof largura === 'number' ? largura : null;
    return {
      previaId: 'prv-fakeexec12', height: 321,
      errors: this.consoleMessages.filter((m) => m.level === 'error').map((m) => m.text),
      consoleMessages: this.consoleMessages,
    };
  },
  /** Medição da publicação (`desk/activity-preview.cjs:283-306`): não mexe
   *  na largura da prévia do último pedido (o passo novo `inspect` do host
   *  fiel, `desk/activity-host.cjs:111`). */
  async medirAlturas(_spec) {
    return {heights: [[360, 321]], consoleMessages: this.consoleMessages};
  },
  /** @param {any} spec @param {string} [tema] */
  montarDocumento(spec, tema) {
    return `<!doctype html><html><body>previa:${spec?.title || ''}|tema:${tema || 'system'}</body></html>`;
  },
  /** @param {any} spec @param {string} [tema] */
  montarDocumentoEstatico(spec, tema) {
    return this.montarDocumento(spec, tema);
  },
  /** @param {string} documentoHtml */
  async medirDocumento(documentoHtml) {
    if (this.falharMedicaoFigura) throw new Error('medição falsa indisponível (teste)');
    /* O documento carrega CSS e runtime junto; quem marca o plot de
       verdade é o `data-figure="plot"` do renderer fiel (inline na
       variante estática; escapado no corpo embutido em JS da viva). */
    const ehPlot = documentoHtml.includes('data-figure="plot"') || documentoHtml.includes('data-figure=\\"plot\\"');
    return {
      height: 210, rootHeight: 186,
      plots: ehPlot ? 1 : 0,
      svgs: ehPlot ? 0 : (documentoHtml.includes('<svg') ? 1 : 0),
      plotWarnings: [], overlaps: [], errors: [],
    };
  },
  /** @returns {any} */
  specDaPrevia() { return null; },
};

/** A impressora falsa nomeada: carimba as dimensões no PNG falso. */
const ImpressoraFalsaParaExecutor = {
  /** @type {Array<{documentoHtml: string, alvo: any}>} */
  chamadas: [],
  falhar: false,
  /** @param {string} documentoHtml @param {any} alvo */
  async imprimir(documentoHtml, alvo) {
    this.chamadas.push({documentoHtml, alvo});
    if (this.falhar) throw new Error('impressão falsa falhou de propósito (teste)');
    const carimbo = `PNGFALSO-${alvo.largura}x${alvo.altura}`;
    return {
      data: Buffer.from(carimbo, 'utf8').toString('base64'),
      mimeType: 'image/png', width: alvo.largura, height: alvo.altura,
    };
  },
  reiniciar() {
    this.chamadas.length = 0;
    this.falhar = false;
  },
};

globalThis.__TAURI_INTERNALS__ = {
  invoke: invokeFalso,
  metadata: {currentWindow: {label: 'main', uuid: 'teste-f11'}},
};
globalThis.__TAURI__ = {
  event: {
    /** @param {string} canal @param {(evento: any) => void} cb */
    listen: async (canal, cb) => {
      ouvintesTauri.set(canal, cb);
      return () => {};
    },
  },
};
globalThis.window = globalThis;
globalThis.location = {search: '', href: 'http://tauri.localhost/'};
globalThis.__summaMedidorPrevia = MedidorFalsoParaExecutor;
globalThis.__summaFigura = {markup: markupFalsoParaFiguras};
globalThis.__summaImpressora = ImpressoraFalsaParaExecutor;

await import('../casca-real/shim-boot.mjs');
/* A escuta `casca-mesa-pedido` só registra na primeira garantia do tutor
   (o transporte do apoio): init + settings com o tutor fake ligado. */
await mesaDeskInit();
async function mesaDeskInit() {
  const desk = /** @type {any} */ (globalThis).window.desk;
  await desk.init().catch(() => {});
  await desk.settings({}).catch(() => {});
}

/** @param {any} pedido */
async function despacharPedidoMesa(pedido) {
  const ouvinte = ouvintesTauri.get('casca-mesa-pedido');
  assert.ok(ouvinte, 'o executor escutou casca-mesa-pedido no boot');
  respostasMesa.delete(pedido.id);
  ouvinte({payload: await daTela(/** @type {any} */ (globalThis).window.desk, pedido)});
  const inicio = Date.now();
  while (Date.now() - inicio < 5000) {
    if (respostasMesa.has(pedido.id)) return respostasMesa.get(pedido.id);
    await new Promise((resolver) => setTimeout(resolver, 10));
  }
  assert.fail(`o executor não respondeu ao pedido ${pedido.id}`);
}

/** @param {any} valor @returns {string} */
const decodificar = (valor) => Buffer.from(String(valor), 'base64').toString('utf8');

/** @param {any} spec @param {any} extra */
function pedidoPrevia(spec, extra = {}) {
  return {
    id: 'pedido-previa', kind: 'activity-preview', theme: 'escuro',
    spec: {title: 'Área do círculo', objective: 'Calcular', alternativeMarkdown: 'oi', html: '<p>oi</p>', js: '', ...spec},
    ...extra,
  };
}

test('prévia imprime o PNG e devolve screenshot no payload (nº 6)', async () => {
  ImpressoraFalsaParaExecutor.reiniciar();
  MedidorFalsoParaExecutor.consoleMessages = [];
  const resposta = await despacharPedidoMesa(pedidoPrevia({}, {id: 'pedido-previa-ok'}));
  assert.equal(resposta.previewed, true);
  assert.equal(resposta.theme, 'escuro');
  assert.equal(resposta.contentHeight, 321);
  assert.equal(resposta.screenshot.mimeType, 'image/png');
  assert.equal(resposta.screenshot.width, 360);
  assert.equal(resposta.screenshot.height, 321);
  assert.equal(decodificar(resposta.screenshot.data), 'PNGFALSO-360x321');
  assert.equal(MedidorFalsoParaExecutor.ultimaLargura, 360, 'B5: mede na largura útil do pedido');
  assert.equal(ImpressoraFalsaParaExecutor.chamadas.length, 1);
  assert.match(ImpressoraFalsaParaExecutor.chamadas[0].documentoHtml, /tema:dark/);
});

test('prévia: largura do pedido manda na medição e na impressão, com tetos (B5)', async () => {
  ImpressoraFalsaParaExecutor.reiniciar();
  MedidorFalsoParaExecutor.consoleMessages = [];
  const larga = await despacharPedidoMesa(pedidoPrevia({}, {id: 'pedido-previa-larga', width: 99999}));
  assert.equal(larga.width, 1600);
  assert.equal(MedidorFalsoParaExecutor.ultimaLargura, 1600);
  assert.equal(decodificar(larga.screenshot.data), 'PNGFALSO-1600x321');
  const acima = await despacharPedidoMesa(pedidoPrevia({}, {id: 'pedido-previa-estreita', width: 10}));
  assert.equal(acima.width, 240);
  assert.equal(MedidorFalsoParaExecutor.ultimaLargura, 240);
});

test('prévia: tema `dark` do pedido vira `escuro` na resposta (O4)', async () => {
  ImpressoraFalsaParaExecutor.reiniciar();
  MedidorFalsoParaExecutor.consoleMessages = [];
  const resposta = await despacharPedidoMesa(pedidoPrevia({}, {id: 'pedido-previa-dark', theme: 'dark'}));
  assert.equal(resposta.theme, 'escuro');
  assert.match(ImpressoraFalsaParaExecutor.chamadas[0].documentoHtml, /tema:dark/);
});

test('prévia: o console completo volta na resposta e erro barra a publicação (B7)', async () => {
  ImpressoraFalsaParaExecutor.reiniciar();
  MedidorFalsoParaExecutor.consoleMessages = [
    {level: 'info', text: 'começou'},
    {level: 'warning', text: 'cuidado'},
    {level: 'error', text: 'explodiu'},
  ];
  const resposta = await despacharPedidoMesa(pedidoPrevia({}, {id: 'pedido-previa-console'}));
  assert.deepEqual(resposta.consoleMessages, [
    {level: 'info', text: 'começou'},
    {level: 'warning', text: 'cuidado'},
    {level: 'error', text: 'explodiu'},
  ]);
  assert.equal(resposta.activity, undefined, 'com erro de console não publica');
  MedidorFalsoParaExecutor.consoleMessages = [{level: 'log', text: 'só log'}];
  const limpa = await despacharPedidoMesa(pedidoPrevia({}, {id: 'pedido-previa-log'}));
  assert.deepEqual(limpa.consoleMessages, [{level: 'log', text: 'só log'}]);
  MedidorFalsoParaExecutor.consoleMessages = [];
});

test('prévia sem impressão devolve erro nomeado, nunca o texto calado (negativo fiel)', async () => {
  ImpressoraFalsaParaExecutor.reiniciar();
  ImpressoraFalsaParaExecutor.falhar = true;
  MedidorFalsoParaExecutor.consoleMessages = [];
  const resposta = await despacharPedidoMesa(pedidoPrevia({title: 'Sem print'}, {id: 'pedido-previa-sem-print', theme: 'claro'}));
  assert.match(String(resposta.error), /impressão falsa falhou/);
  assert.equal(resposta.screenshot, undefined);
});

test('ver_figura de plot é desenhado pelo executor e impresso (nº 8 + nº 6)', async () => {
  ImpressoraFalsaParaExecutor.reiniciar();
  const resposta = await despacharPedidoMesa({
    id: 'pedido-figura-plot', kind: 'figure-inspect', cardKind: 'plot',
    source: 'x: -2..2\nfuncao: x^2 - 1\ntitulo: Parábola',
    theme: 'claro', width: 560,
  });
  assert.equal(resposta.viewed, true);
  assert.equal(resposta.plots, 1);
  assert.equal(resposta.svgs, 0);
  assert.equal(resposta.contentHeight, 210);
  assert.deepEqual(resposta.warnings, []);
  assert.equal(decodificar(resposta.screenshot.data), 'PNGFALSO-560x210');
  assert.equal(ImpressoraFalsaParaExecutor.chamadas[0].alvo.figura, true);
});

test('ver_figura svg limpo pelo markup: o que saiu vira `removed`, com print', async () => {
  ImpressoraFalsaParaExecutor.reiniciar();
  const fonteSvg = '<svg viewBox="0 0 10 10" onclick="alert(1)"><circle cx="5" cy="5" r="4"/></svg><script>alert(1)</script>';
  const resposta = await despacharPedidoMesa({
    id: 'pedido-figura-svg', kind: 'figure-inspect', cardKind: 'svg',
    source: fonteSvg, theme: 'escuro', width: 560,
  });
  assert.equal(resposta.viewed, true);
  assert.equal(resposta.svgs, 1);
  assert.ok(resposta.removed.includes('<script>'), `removed=${JSON.stringify(resposta.removed)}`);
  assert.ok(resposta.removed.includes('atributo onclick'), `removed=${JSON.stringify(resposta.removed)}`);
  assert.equal(decodificar(resposta.screenshot.data), 'PNGFALSO-560x210');
});

test('ver_figura de plot inválido imprime o aviso da cerca, sem SVG (B1/B4)', async () => {
  ImpressoraFalsaParaExecutor.reiniciar();
  MedidorFalsoParaExecutor.falharMedicaoFigura = true;
  try {
    const resposta = await despacharPedidoMesa({
      id: 'pedido-figura-aviso', kind: 'figure-inspect', cardKind: 'plot',
      source: 'x: abc\nfuncao: x^2', theme: 'claro', width: 560,
    });
    assert.equal(resposta.viewed, true);
    assert.equal(resposta.plots, 0);
    assert.equal(resposta.svgs, 0);
    assert.ok(resposta.warnings.length >= 1, `warnings=${JSON.stringify(resposta.warnings)}`);
    assert.ok(resposta.warnings.some((/** @type {any} */ w) => String(w).includes('abc')),
      `o aviso nomeia o recebido: ${JSON.stringify(resposta.warnings)}`);
    /* O documento impresso é o do aviso: a cerca inválida não some. */
    assert.equal(ImpressoraFalsaParaExecutor.chamadas.length, 1);
    assert.ok(ImpressoraFalsaParaExecutor.chamadas[0].documentoHtml.includes('plot-warning'));
    assert.ok(resposta.screenshot, 'o aviso imprime como imagem');
  } finally {
    MedidorFalsoParaExecutor.falharMedicaoFigura = false;
  }
});

test('ver_figura: falha de impressão preserva avisos e removidos com erro nomeado (B4)', async () => {
  ImpressoraFalsaParaExecutor.reiniciar();
  ImpressoraFalsaParaExecutor.falhar = true;
  MedidorFalsoParaExecutor.falharMedicaoFigura = true;
  try {
    const resposta = await despacharPedidoMesa({
      id: 'pedido-figura-sem-print', kind: 'figure-inspect', cardKind: 'plot',
      source: 'x: abc\nfuncao: x^2', theme: 'claro', width: 560,
    });
    assert.equal(resposta.viewed, true);
    assert.ok(resposta.warnings.length >= 1, 'os avisos voltam mesmo sem print');
    assert.ok(Array.isArray(resposta.removed));
    assert.equal(resposta.screenshot, undefined);
    assert.match(String(resposta.printError), /impressão falsa falhou/);
  } finally {
    MedidorFalsoParaExecutor.falharMedicaoFigura = false;
    ImpressoraFalsaParaExecutor.falhar = false;
  }
});

test('ver_figura com tipo inválido lança o erro fiel sem imprimir (negativo fiel)', async () => {
  ImpressoraFalsaParaExecutor.reiniciar();
  const resposta = await despacharPedidoMesa({
    id: 'pedido-figura-tipo', kind: 'figure-inspect', cardKind: 'video',
    source: 'qualquer', theme: 'claro',
  });
  assert.equal(resposta.error, 'kind inválido: recebido "video"; esperado "plot" ou "svg"');
  assert.equal(ImpressoraFalsaParaExecutor.chamadas.length, 0);
});

/* ---- Nº 9 pelo executor: o diálogo abre, aprovar grava, descartar não ---- */

/** @type {any[]} cargas que o "renderer falso" recebeu */
const dialogosAbertos = [];
const mesa = /** @type {any} */ (globalThis);
mesa.window.desk.onReviewProposal((/** @type {any} */ carga) => { dialogosAbertos.push(carga); });

/** @param {any} pedido */
async function abrirDialogoPeloExecutor(pedido) {
  const ouvinte = ouvintesTauri.get('casca-mesa-pedido');
  assert.ok(ouvinte);
  dialogosAbertos.length = 0;
  respostasMesa.delete(pedido.id);
  ouvinte({payload: await daTela(/** @type {any} */ (globalThis).window.desk, pedido)});
  const inicio = Date.now();
  while (!dialogosAbertos.length && Date.now() - inicio < 5000) {
    await new Promise((resolver) => setTimeout(resolver, 10));
  }
  const carga = dialogosAbertos[0];
  assert.ok(carga, 'o diálogo abriu com a questão proposta');
  return carga;
}

/** @param {string} id */
async function esperarRespostaMesa(id) {
  const inicial = Date.now();
  while (!respostasMesa.has(id) && Date.now() - inicial < 5000) {
    await new Promise((resolver) => setTimeout(resolver, 10));
  }
  return respostasMesa.get(id);
}

test('propor_revisao aprovado grava o pendente de verdade (nº 9)', async () => {
  lojaEstudo.clear();
  const carga = await abrirDialogoPeloExecutor({
    id: 'pedido-revisao-aprova', kind: 'review-proposal',
    question: 'Quanto é 7 × 8?', attempt: '', difficulty: '',
  });
  assert.equal(carga.question, 'Quanto é 7 × 8?');
  const respostaBruta = await mesa.window.desk.reviewProposalRespond({
    id: carga.id, status: 'approved',
    item: {question: 'Quanto é 7 × 8?', attempt: '', difficulty: '', ref: {name: 'sintetico.pdf', page: 3}},
  });
  /* B11: o `finishProposal` do renderer refresca a janela com `items`. */
  assert.equal(respostaBruta.ok, true);
  assert.ok(Array.isArray(respostaBruta.items), 'responder devolve a lista do caderno');
  assert.ok(respostaBruta.items.some((/** @type {any} */ item) => item.question === 'Quanto é 7 × 8?'));
  const resposta = await esperarRespostaMesa('pedido-revisao-aprova');
  assert.equal(resposta.proposed, true);
  assert.equal(resposta.status, 'approved');
  assert.equal(resposta.saved, true);
  assert.equal(resposta.item.question, 'Quanto é 7 × 8?');
  assert.equal(resposta.item.ref.name, 'sintetico.pdf');
  assert.equal(resposta.item.ref.page, 3);
  assert.equal(resposta.item.ref.path, undefined, 'o caminho não vaza ao tutor');
  const gravado = JSON.parse(String(lojaEstudo.get('review.json') || '{}'));
  const itens = Object.values(gravado).flatMap((/** @type {any} */ lista) => (Array.isArray(lista) ? lista : []));
  assert.ok(itens.some((/** @type {any} */ item) => item.question === 'Quanto é 7 × 8?'),
    `review.json gravado: ${JSON.stringify(gravado).slice(0, 400)}`);
});

test('propor_revisao descartado não grava nada (nº 9)', async () => {
  lojaEstudo.clear();
  const carga = await abrirDialogoPeloExecutor({
    id: 'pedido-revisao-descarta', kind: 'review-proposal',
    question: 'Quanto é 1 + 1?', attempt: '', difficulty: '',
  });
  await mesa.window.desk.reviewProposalRespond({id: carga.id, status: 'discarded'});
  const resposta = await esperarRespostaMesa('pedido-revisao-descarta');
  assert.equal(resposta.status, 'discarded');
  assert.equal(resposta.saved, false);
  assert.equal(lojaEstudo.get('review.json'), undefined, 'nada foi escrito na loja');
});

test('propor_revisao editado grava com o status do renderer (O7)', async () => {
  lojaEstudo.clear();
  const carga = await abrirDialogoPeloExecutor({
    id: 'pedido-revisao-edita', kind: 'review-proposal',
    question: 'Quanto é 3 × 3?', attempt: '', difficulty: '',
  });
  await mesa.window.desk.reviewProposalRespond({
    id: carga.id, status: 'edited',
    item: {question: 'Quanto é 3 × 3? (editada)', attempt: '', difficulty: '', ref: {name: 'sintetico.pdf', page: 1}},
  });
  const resposta = await esperarRespostaMesa('pedido-revisao-edita');
  assert.equal(resposta.status, 'edited');
  assert.equal(resposta.saved, true);
  const gravado = JSON.parse(String(lojaEstudo.get('review.json') || '{}'));
  const itens = Object.values(gravado).flatMap((/** @type {any} */ lista) => (Array.isArray(lista) ? lista : []));
  assert.ok(itens.some((/** @type {any} */ item) => item.question.includes('editada')));
});

test('propor_revisao abortado pelo cliente devolve pending/cancelled (B10)', async () => {
  const carga = await abrirDialogoPeloExecutor({
    id: 'pedido-revisao-aborta', kind: 'review-proposal',
    question: 'Quanto é 4 × 4?', attempt: '', difficulty: '',
  });
  const ouvinteCancelar = ouvintesTauri.get('casca-mesa-cancelar');
  assert.ok(ouvinteCancelar, 'o shim escuta casca-mesa-cancelar');
  ouvinteCancelar({payload: {id: 'pedido-revisao-aborta'}});
  const resposta = await esperarRespostaMesa('pedido-revisao-aborta');
  assert.equal(resposta.status, 'pending');
  assert.equal(resposta.reason, 'cancelled');
  /* O diálogo segue aberto: aprovar depois grava (o fiel). */
  await mesa.window.desk.reviewProposalRespond({
    id: carga.id, status: 'approved',
    item: {question: 'Quanto é 4 × 4?', attempt: '', difficulty: '', ref: {name: 'sintetico.pdf', page: 2}},
  });
  const gravado = JSON.parse(String(lojaEstudo.get('review.json') || '{}'));
  const itens = Object.values(gravado).flatMap((/** @type {any} */ lista) => (Array.isArray(lista) ? lista : []));
  assert.ok(itens.some((/** @type {any} */ item) => item.question === 'Quanto é 4 × 4?'));
});

/* ---- O host de revisão em si: prazo, sessão, ocupado, livre ---- */

/** @param {any} extra */
function hostDeTeste(extra = {}) {
  const semOuvinte = extra.semOuvinteDeProposta === true;
  delete extra.semOuvinteDeProposta;
  /** @type {any[]} */
  const gravados = [];
  /** @type {string[]} */
  const logs = [];
  /** @type {{cursoId: string, conversaId: string, geracao: number}} escopo vivo mutável do teste */
  const escopoVivo = {cursoId: 'curso-teste', conversaId: 'conversa-teste', geracao: 1};
  const host = criarHostRevisao({
    escopoAtual: () => ({...escopoVivo}),
    livre: () => false,
    turnosDoAluno: async () => ['eu achei que era 42, mas era 56'],
    normalizarItem: (/** @type {any} */ bruto) => (
      bruto && typeof bruto.question === 'string' && bruto.question.trim()
        ? {...bruto, question: bruto.question.trim()} : null
    ),
    salvarItem: async (_escopo, item) => { gravados.push(item); return [item]; },
    nucleoRevisao,
    registrarReal: (_nome, detalhe) => { logs.push(String(detalhe)); },
    timeoutMs: 40,
    ...extra,
  });
  /* O host fiel tem sempre a janela para entregar; o teste B13 é o único
     que exercita o host sem ouvinte nenhum. */
  if (!semOuvinte) host.aoPropor(() => {});
  return {host, gravados, logs, escopoVivo};
}

test('host: o prazo responde pending/timeout sem gravar e o diálogo segue aberto', async () => {
  const {host, gravados} = hostDeTeste();
  const encerradas = [];
  host.aoCancelar((/** @type {any} */ carga) => { encerradas.push(carga); });
  const resultado = await host.propor({question: 'Quanto é 6 × 7?', attempt: '', difficulty: ''});
  assert.equal(resultado.status, 'pending');
  assert.equal(resultado.reason, 'timeout');
  assert.equal(gravados.length, 0);
  assert.equal(host.pendentesCount(), 1, 'o diálogo não fechou: a proposta segue viva');
  assert.equal(encerradas.length, 0, 'prazo não manda cancelar o diálogo');
});

test('host: aprovar depois do prazo grava e o responder devolve items (B11)', async () => {
  const {host, gravados} = hostDeTeste();
  let cargaAberta = null;
  host.aoPropor((/** @type {any} */ carga) => { cargaAberta = carga; });
  const resultado = await host.propor({question: 'Quanto é 6 × 6?', attempt: '', difficulty: ''});
  assert.equal(resultado.reason, 'timeout');
  const resposta = await host.responder({
    id: cargaAberta.id, status: 'approved',
    item: {question: 'Quanto é 6 × 6?', attempt: '', difficulty: ''},
  });
  assert.equal(resposta.ok, true);
  assert.equal(resposta.saved, true);
  assert.deepEqual(resposta.items, [{question: 'Quanto é 6 × 6?', attempt: '', difficulty: ''}]);
  assert.equal(gravados.length, 1);
  assert.equal(host.pendentesCount(), 0);
});

test('host: troca de sessão cancela com pending/session e fechar depois não grava', async () => {
  const {host, gravados} = hostDeTeste({timeoutMs: 60000});
  let cargaAberta = null;
  host.aoPropor((/** @type {any} */ carga) => { cargaAberta = carga; });
  const promessa = host.propor({question: 'Quanto é 9 × 9?', attempt: '', difficulty: ''});
  await new Promise((resolver) => setTimeout(resolver, 20));
  host.cancelarTudo('session');
  const resultado = await promessa;
  assert.equal(resultado.status, 'pending');
  assert.equal(resultado.reason, 'session');
  const depois = await host.responder({
    id: cargaAberta.id, status: 'approved',
    item: {question: 'Quanto é 9 × 9?', attempt: '', difficulty: ''},
  });
  assert.equal(depois.stale, true);
  assert.equal(gravados.length, 0);
});

test('host: responder com escopo trocado devolve pending/session e não grava (B14)', async () => {
  const {host, gravados, escopoVivo} = hostDeTeste({timeoutMs: 60000});
  let cargaAberta = null;
  host.aoPropor((/** @type {any} */ carga) => { cargaAberta = carga; });
  const promessa = host.propor({question: 'Quanto é 5 × 5?', attempt: '', difficulty: ''});
  await new Promise((resolver) => setTimeout(resolver, 20));
  escopoVivo.geracao += 1;
  const resposta = await host.responder({
    id: cargaAberta.id, status: 'approved',
    item: {question: 'Quanto é 5 × 5?', attempt: '', difficulty: ''},
  });
  assert.equal(resposta.stale, true);
  const resultado = await promessa;
  assert.equal(resultado.status, 'pending');
  assert.equal(resultado.reason, 'session');
  assert.equal(gravados.length, 0);
});

test('host: sessão trocada durante a busca de turnos não abre diálogo fantasma (B12)', async () => {
  const {host, escopoVivo} = hostDeTeste({
    timeoutMs: 60000,
    turnosDoAluno: async () => {
      await new Promise((resolver) => setTimeout(resolver, 60));
      return ['eu achei que era 42'];
    },
  });
  let aberturas = 0;
  host.aoPropor(() => { aberturas += 1; });
  const promessa = host.propor({question: 'Quanto é 8 × 8?', attempt: '', difficulty: ''});
  await new Promise((resolver) => setTimeout(resolver, 15));
  escopoVivo.conversaId = 'outra-conversa';
  const resultado = await promessa;
  assert.equal(resultado.status, 'pending');
  assert.equal(resultado.reason, 'session');
  assert.equal(aberturas, 0, 'nada foi entregue à sessão nova');
});

test('host: prazo vencido durante a busca de turnos não abre diálogo fantasma (B12)', async () => {
  const {host, gravados} = hostDeTeste({
    timeoutMs: 40,
    turnosDoAluno: async () => {
      await new Promise((resolver) => setTimeout(resolver, 120));
      return ['eu achei que era 42'];
    },
  });
  let cargaAberta = null;
  host.aoPropor((/** @type {any} */ carga) => { cargaAberta = carga; });
  let resolveu = false;
  const promessa = host.propor({question: 'Quanto é 7 × 7?', attempt: '', difficulty: ''})
    .then((resultado) => { resolveu = true; return resultado; });
  await new Promise((resolver) => setTimeout(resolver, 80));
  assert.equal(resolveu, false, 'o prazo não corre durante a busca: o tutor espera a entrega');
  const ateAbrir = Date.now();
  while (!cargaAberta && Date.now() - ateAbrir < 3000) {
    await new Promise((resolver) => setTimeout(resolver, 5));
  }
  assert.ok(cargaAberta, 'o diálogo abriu quando os turnos chegaram');
  const resposta = await host.responder({id: cargaAberta.id, status: 'discarded'});
  assert.equal(resposta.ok, true);
  const resultado = await promessa;
  assert.equal(resultado.status, 'discarded', 'quem responde é o aluno, não o prazo fantasma');
  assert.equal(gravados.length, 0);
});

test('host: sem ouvinte para entregar, pending/window imediato (B13)', async () => {
  const {host} = hostDeTeste({timeoutMs: 60000, semOuvinteDeProposta: true});
  const inicio = Date.now();
  const resultado = await host.propor({question: 'Quanto é 2 × 3?', attempt: '', difficulty: ''});
  assert.equal(resultado.status, 'pending');
  assert.equal(resultado.reason, 'window');
  assert.ok(Date.now() - inicio < 1000, 'não esperou o prazo de 60 s');
  assert.equal(host.pendentesCount(), 0);
});

test('host: segunda proposta com diálogo aberto volta busy na hora', async () => {
  const {host} = hostDeTeste({timeoutMs: 60000});
  host.aoPropor(() => {});
  const primeira = host.propor({question: 'Primeira?', attempt: '', difficulty: ''});
  const segunda = await host.propor({question: 'Segunda?', attempt: '', difficulty: ''});
  assert.equal(segunda.status, 'busy');
  host.cancelarTudo('session');
  await primeira;
});

test('host: na aba Livre o host recusa sem abrir diálogo', async () => {
  const {host, gravados} = hostDeTeste({livre: () => true});
  await assert.rejects(host.propor({question: 'Quanto é 2 × 2?'}), /aba Livre/);
  assert.equal(gravados.length, 0);
});

test('host: textos do host saem no idioma da UI (B17)', async () => {
  const emIngles = hostDeTeste({livre: () => true, idioma: () => 'en'});
  await assert.rejects(emIngles.host.propor({question: 'Quanto é 2 × 2?'}), /Explore tab has no Notebook/);
  const {host} = hostDeTeste({timeoutMs: 60000, idioma: () => 'en'});
  host.aoPropor(() => {});
  const promessa = host.propor({question: 'Quanto é 2 × 2?', attempt: '', difficulty: ''});
  await new Promise((resolver) => setTimeout(resolver, 20));
  const carga = host.pendentesCount();
  assert.equal(carga, 1);
  host.cancelarTudo('session');
  await promessa;
  await assert.rejects(host.propor('não é objeto'), /Invalid review-proposal request: received/);
});

test('host: status inválido do renderer devolve discarded/status com o erro do catálogo', async () => {
  const {host, gravados} = hostDeTeste({timeoutMs: 60000});
  let cargaAberta = null;
  host.aoPropor((/** @type {any} */ carga) => { cargaAberta = carga; });
  const promessa = host.propor({question: 'Quanto é 1 × 1?', attempt: '', difficulty: ''});
  await new Promise((resolver) => setTimeout(resolver, 20));
  const resposta = await host.responder({id: cargaAberta.id, status: 'aprovado'});
  assert.equal(resposta.ok, false);
  assert.match(resposta.error, /Resposta da proposta inválida: recebido aprovado/);
  const resultado = await promessa;
  assert.equal(resultado.status, 'discarded');
  assert.equal(resultado.reason, 'status');
  assert.equal(gravados.length, 0);
});

test('host: o abort do cliente desanexa com cancelled e aprovar depois grava (B10)', async () => {
  const {host, gravados} = hostDeTeste({timeoutMs: 60000});
  let cargaAberta = null;
  host.aoPropor((/** @type {any} */ carga) => { cargaAberta = carga; });
  const controlador = new AbortController();
  const promessa = host.propor({question: 'Quanto é 6 × 1?', attempt: '', difficulty: ''}, {signal: controlador.signal});
  await new Promise((resolver) => setTimeout(resolver, 20));
  controlador.abort();
  const resultado = await promessa;
  assert.equal(resultado.status, 'pending');
  assert.equal(resultado.reason, 'cancelled');
  assert.equal(host.pendentesCount(), 1, 'o diálogo ficou aberto para o aluno');
  const resposta = await host.responder({
    id: cargaAberta.id, status: 'approved',
    item: {question: 'Quanto é 6 × 1?', attempt: '', difficulty: ''},
  });
  assert.equal(resposta.ok, true);
  assert.equal(gravados.length, 1);
});

test('host: tentativa que não é fala do aluno é descartada dos campos', async () => {
  const {host} = hostDeTeste({timeoutMs: 60000});
  let cargaAberta = null;
  host.aoPropor((/** @type {any} */ carga) => { cargaAberta = carga; });
  const promessa = host.propor({
    question: 'Quanto é 6 × 8?', attempt: 'o aluno disse 48 com certeza', difficulty: 'não entendi nada',
  });
  await new Promise((resolver) => setTimeout(resolver, 20));
  assert.equal(cargaAberta.attempt, '');
  assert.equal(cargaAberta.difficulty, '');
  host.cancelarTudo('session');
  await promessa;
});

test('host: tentativa que É fala do aluno sobrevive aos campos (B16 positivo)', async () => {
  const {host} = hostDeTeste({timeoutMs: 60000});
  let cargaAberta = null;
  host.aoPropor((/** @type {any} */ carga) => { cargaAberta = carga; });
  const promessa = host.propor({
    question: 'Quanto é 7 × 8?', attempt: 'eu achei que era 42', difficulty: '',
  });
  await new Promise((resolver) => setTimeout(resolver, 20));
  assert.equal(cargaAberta.attempt, 'eu achei que era 42');
  host.cancelarTudo('session');
  await promessa;
});

test('host: falha na busca de turnos é nomeada no log e a proposta segue (B16)', async () => {
  const {host, logs} = hostDeTeste({
    timeoutMs: 60000,
    turnosDoAluno: async () => { throw new Error('serve fora do ar (teste)'); },
  });
  let cargaAberta = null;
  host.aoPropor((/** @type {any} */ carga) => { cargaAberta = carga; });
  const promessa = host.propor({question: 'Quanto é 3 × 4?', attempt: 'resposta inventada', difficulty: ''});
  await new Promise((resolver) => setTimeout(resolver, 20));
  assert.ok(logs.some((linha) => linha.includes('turnos do aluno indisponíveis') && linha.includes('serve fora do ar')),
    `logs=${JSON.stringify(logs)}`);
  assert.ok(cargaAberta, 'o diálogo abriu mesmo sem os turnos');
  assert.equal(cargaAberta.attempt, '', 'sem turnos, tentativa não é fala do aluno');
  host.cancelarTudo('session');
  await promessa;
});

test('loja de turnos: últimos 5 por conversa, LRU de 5 conversas, sem vazio nem Livre (B16)', () => {
  const loja = criarLojaTurnosAluno();
  loja.lembrar('conv-a', 'fala 1');
  loja.lembrar('conv-a', '   ');
  loja.lembrar('conv-a', 42);
  loja.lembrar('conv-a', 'fala da livre', {revisaoPossivel: false});
  loja.lembrar('', 'sem conversa');
  for (const texto of ['fala 2', 'fala 3', 'fala 4', 'fala 5', 'fala 6']) loja.lembrar('conv-a', texto);
  assert.deepEqual(loja.turnos('conv-a'), ['fala 2', 'fala 3', 'fala 4', 'fala 5', 'fala 6']);
  assert.equal(loja.texto('conv-a'), 'fala 2\nfala 3\nfala 4\nfala 5\nfala 6');
  for (const conversa of ['c2', 'c3', 'c4', 'c5']) loja.lembrar(conversa, 'x');
  loja.turnos('conv-a');
  loja.lembrar('c6', 'x');
  assert.deepEqual(loja.turnos('c2'), [], 'a leitura tocou conv-a; quem saiu foi a menos usada');
  assert.equal(loja.turnos('conv-a').length, 5);
  loja.esquecer('conv-a');
  assert.deepEqual(loja.turnos('conv-a'), []);
});

test('host com loja: a fala guardada sobrevive à rede fora sem chamar a busca (B16)', async () => {
  const lojaTurnos = criarLojaTurnosAluno();
  lojaTurnos.lembrar('conversa-teste', 'eu achei que era 42, mas era 56');
  let buscas = 0;
  const {host, logs} = hostDeTeste({
    timeoutMs: 60000,
    lojaTurnos,
    turnosDoAluno: async () => { buscas += 1; throw new Error('serve fora do ar (teste)'); },
  });
  let cargaAberta = null;
  host.aoPropor((/** @type {any} */ carga) => { cargaAberta = carga; });
  const promessa = host.propor({
    question: 'Quanto é 7 × 8?', attempt: 'eu achei que era 42', difficulty: 'mas era 56',
  });
  await new Promise((resolver) => setTimeout(resolver, 20));
  assert.equal(buscas, 0, 'com a loja, o host não busca turnos no serve');
  assert.equal(cargaAberta.attempt, 'eu achei que era 42');
  assert.equal(cargaAberta.difficulty, 'mas era 56');
  assert.ok(!logs.some((linha) => linha.includes('indisponíveis')), `logs=${JSON.stringify(logs)}`);
  host.cancelarTudo('session');
  await promessa;
});

test('B16 dos dois lados: mesmo fluxo na loja e no host da 1.5.3', async (contexto) => {
  const desk153 = process.env.SUMMA_153_DESK || '/tmp/summa-nativo-ref/desk';
  if (!existsSync(path.join(desk153, 'review-proposal-host.cjs'))) {
    contexto.skip(`cópia 1.5.3 ausente em ${desk153}; o lado fiel pula`);
    return;
  }
  const requerFiel = createRequire(import.meta.url);
  const {createReviewProposalHost} = requerFiel(path.join(desk153, 'review-proposal-host.cjs'));
  const turnoFiel = requerFiel(path.join(desk153, 'src/student-turn.mts'));
  const falas = ['fala um', 'eu achei que era 42, mas era 56', 'e o sinal?', 'fala quatro', 'fala cinco', 'fala seis'];
  turnoFiel.forgetStudentTurn();
  const lojaTurnos = criarLojaTurnosAluno();
  for (const fala of falas) {
    turnoFiel.rememberStudentTurn('conv-b16', fala);
    lojaTurnos.lembrar('conv-b16', fala);
  }
  assert.deepEqual(lojaTurnos.turnos('conv-b16'), turnoFiel.studentTurns('conv-b16'),
    'a lista de turnos é a mesma dos dois lados');
  /* O host fiel lê os turnos da loja por padrão (`turnsOf` sem rede,
     review-proposal-host.cjs:128) e o porte lê da loja espelhada: o
     "serve fora" do teste anterior não existe nestes dois caminhos. */
  let cargaFiel = null;
  const hostFiel = createReviewProposalHost({
    window: () => ({on: () => {}, webContents: {send: () => {}}}),
    scopeIsCurrent: () => true,
    canReview: () => true,
    save: () => [],
    allowSender: () => true,
    deliver: (_win, payload) => { cargaFiel = payload; return true; },
    timeoutMs: 60000,
  });
  const escopoFiel = {courseId: 'curso-x', conversationId: 'conv-b16', freeSessionId: '', generation: 1};
  const promessaFiel = hostFiel.propose(escopoFiel, {
    question: 'Quanto é 7 × 8?', attempt: 'eu achei que era 42', difficulty: 'o sinal',
  });
  await new Promise((resolver) => setTimeout(resolver, 20));
  await hostFiel.respond({}, {id: cargaFiel.id, status: 'discarded', item: {question: 'Quanto é 7 × 8?'}});
  await promessaFiel;
  const lojaPorte = criarLojaTurnosAluno();
  for (const fala of falas) lojaPorte.lembrar('conversa-teste', fala);
  const {host: hostPorte} = hostDeTeste({timeoutMs: 60000, lojaTurnos: lojaPorte});
  let cargaPorte = null;
  hostPorte.aoPropor((/** @type {any} */ carga) => { cargaPorte = carga; });
  const promessaPorte = hostPorte.propor({
    question: 'Quanto é 7 × 8?', attempt: 'eu achei que era 42', difficulty: 'o sinal',
  });
  await new Promise((resolver) => setTimeout(resolver, 20));
  assert.deepEqual(
    {question: cargaPorte.question, attempt: cargaPorte.attempt, difficulty: cargaPorte.difficulty},
    {question: cargaFiel.question, attempt: cargaFiel.attempt, difficulty: cargaFiel.difficulty},
    'os campos da proposta são iguais dos dois lados',
  );
  assert.equal(cargaPorte.attempt, 'eu achei que era 42', 'a tentativa é fala do aluno nos dois lados');
  hostPorte.cancelarTudo('session');
  await promessaPorte;
});

test('escopo de revisão usa o curso aberto do estado, não a constante (B14)', async () => {
  lojaEstudo.clear();
  /* O curso aberto vem do estado carregado (`courseId`/`courseName`); o
     `save-state` fiel não os carrega (`desk-state-host.cjs:42`). */
  const carga = await abrirDialogoPeloExecutor({
    id: 'pedido-revisao-curso', kind: 'review-proposal',
    question: 'Quanto é 9 × 9?', attempt: '', difficulty: '',
  });
  await mesa.window.desk.reviewProposalRespond({
    id: carga.id, status: 'approved',
    item: {question: 'Quanto é 9 × 9?', attempt: '', difficulty: '', ref: {name: 'sintetico.pdf', page: 1}},
  });
  const resposta = await esperarRespostaMesa('pedido-revisao-curso');
  assert.equal(resposta.saved, true);
  const gravado = JSON.parse(String(lojaEstudo.get('review.json') || '{}'));
  const baldeCurso = gravado['curso-b14-teste'] || gravado.courses?.['curso-b14-teste'];
  assert.ok(
    Array.isArray(baldeCurso) && baldeCurso.some((/** @type {any} */ item) => item.question === 'Quanto é 9 × 9?'),
    `o item caiu no curso aberto; baldes=${JSON.stringify(Object.keys(gravado))}`,
  );
  const baldePadrao = gravado['curso-b1'] || gravado.courses?.['curso-b1'];
  assert.equal(baldePadrao, undefined, 'nada foi para o balde da constante antiga');
});

test('figura: validação fiel e nomes removidos do SVG', () => {
  assert.throws(
    () => validarPedidoFigura({kind: 'video', source: 'x'}),
    /^Error: kind inválido: recebido "video"; esperado "plot" ou "svg"/,
  );
  assert.throws(() => validarPedidoFigura({kind: 'plot', source: '  '}), /source inválido/);
  assert.throws(() => validarPedidoFigura({kind: 'plot', source: 'x'.repeat(8001)}), /source inválido/);
  const pedido = validarPedidoFigura({kind: 'plot', source: 'x', width: 99999});
  assert.equal(pedido.width, 1600);
  assert.equal(validarPedidoFigura({kind: 'plot', source: 'x', width: 10}).width, 240);
  assert.equal(validarPedidoFigura({kind: 'plot', source: 'x', width: 'abc'}).width, 560);
  assert.equal(validarPedidoFigura({kind: 'plot', source: 'x', theme: 'dark'}).theme, 'escuro');
  const nomes = nomesDeHtml('<svg onclick="x()"><script>1</script></svg>');
  assert.ok(nomes.includes('<script>'));
  assert.ok(nomes.includes('@onclick'));
});

test('figura: descreverRecebido é a notação fiel (C1)', () => {
  assert.equal(descreverRecebido('high'), '"high"');
  assert.equal(descreverRecebido('/Users/ana/x.pdf'), 'string(16)');
  assert.equal(descreverRecebido({a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8}), '{a, b, c, d, e, f, +2}');
  assert.equal(descreverRecebido({'/caminho/completo': 1}), '{?}');
  assert.equal(descreverRecebido(undefined), 'undefined');
});

test('figura: o CSS carrega o teto e as séries do tema fiel (B3)', () => {
  assert.ok(CSS_FIGURA.includes('max-width:min(100%,720px)'), 'teto de 720px da cerca plot');
  assert.ok(CSS_FIGURA.includes('--plot-1:light-dark(#2548c7,#8fa8ff)'));
  assert.ok(CSS_FIGURA.includes('--plot-6:light-dark(#a16207,#facc15)'));
  assert.ok(CSS_FIGURA.includes('margin:var(--space-3) 0'));
  assert.ok(CSS_FIGURA.includes('max-height:min(78vh,600px)'), 'teto do SVG solto');
});

test('casca.html: o bloco embutido compila como script clássico único (regressão esperarMs)', () => {
  /* Os shims viram UM script clássico concatenado: nome repetido entre
     módulos (const esperarMs em dois shims) é SyntaxError que mata o shim
     inteiro no app — os imports ESM dos testes não pegam isso. */
  const html = readFileSync(new URL('../casca.html', import.meta.url), 'utf8');
  const blocos = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const bloco = blocos.sort((a, b) => b.length - a.length)[0];
  assert.ok(bloco && bloco.length > 100000, 'o bloco do shim foi encontrado');
  assert.doesNotThrow(() => new vm.Script(bloco), 'compila sem declaração duplicada');
});

test('figura: contagens do corpo leem plot desenhado e aviso sem DOM (B4)', () => {
  const corpoPlot = plotFigure('x: -2..2\nfuncao: x^2').html;
  const contagem = contagensDoCorpo(corpoPlot);
  assert.equal(contagem.plots, 1);
  assert.equal(contagem.svgs, 0);
  assert.deepEqual(contagem.plotWarnings, []);
  const corpoAviso = plotFigure('x: abc').html;
  const aviso = contagensDoCorpo(corpoAviso);
  assert.equal(aviso.plots, 0);
  assert.ok(aviso.plotWarnings.length >= 1);
  assert.ok(aviso.plotWarnings[0].includes('abc'), `aviso=${aviso.plotWarnings[0]}`);
});
