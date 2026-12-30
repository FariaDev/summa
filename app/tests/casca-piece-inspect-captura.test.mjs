// @ts-check
/* Captura da folha no `piece-inspect` do porte como a 1.5.3
   (`desk/activity-preview.cjs:174-223`; `desk/activity-host.cjs:198-214`):
   - regras puras de `inspectPiece`: `cleanWidth` (55-59; MIN/MAX 240/1600 em
     32-33; padrão 800 em 180), `cleanTheme` ('escuro'/'dark' → dark, resto
     claro; 61-63, padrão em 178) e a altura capturada
     `Math.min(MAX_CAPTURE, Math.max(120, contentHeight || 360))` (201);
   - `capture:false` do `checkPiece` (229-236) não chama a impressora nem
     devolve `screenshot`;
   - `viewPiece` (`:198-214`) devolve `screenshot: {mimeType:'image/png', data,
     width, height}` no tamanho largura × altura capturada, mais todo o resto
     do contrato (passos/avisos/quadros/entradas/bloqueante/pecaId);
   - a moldura `mesa-activity://` da análise pinta a folha
     (`desk/src/quadro/kit-roteiro/transporte.mjs:210-214`,
     `inspecionar.mjs:79-133`) só quando a captura pede (`folha: true`).
   Sem janela no Node: a impressora é o falso nomeado `__summaImpressora`
   (como `tests/casca-impressao-b11.test.mjs`); a pintura real da folha é
   exercitada pela sonda no WebView (a orquestradora roda). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarImpressora} from '../casca-real/impressao-shim.mjs';
import {
  alturaCapturaPeca, larguraVerPeca, montarCodigoAnalisePeca, montarLibRoteiro, temaVerPeca,
  urlDocumentoMesaActivity,
} from '../casca-real/peca-shim.mjs';
import {criarLojaAtividadesFake} from './apoio-loja-atividades-fake.mjs';
import {modoDeProvaAceito} from './apoio-modos-prova.mjs';
import {daTela} from './apoio-conversa-na-tela.mjs';

const PECA_OK = {
  kit: 'roteiro', titulo: 'Busca linear', arquivo: 'busca.js', linguagem: 'JavaScript',
  codigo: ['function busca(v, alvo) {', '  for (var i = 0; i < v.length; i++) {', '  }', '}'],
  entradas: {alvo: {valor: '5', rotulo: 'alvo'}},
  roteiro: 'function (k, e) { var v = k.vetor("v", [3, 1, 4]); k.linha(1, "comeca"); v.marcar(0, "atual"); k.linha(2, "compara com o alvo"); }',
  alternativeMarkdown: 'Busca linear passo a passo',
};
const PECA_BLOQUEANTE = {
  ...PECA_OK,
  codigo: ['x'],
  roteiro: 'function (k, e) { k.linha(9, "fora"); }',
};

test('regras da 1.5.3: cleanWidth 240..1600/padrão 800, cleanTheme e altura 120..4000/padrão 360', () => {
  /* desk/activity-preview.cjs:55-59 (cleanWidth), :180 (padrão 800), :32-33 */
  assert.equal(larguraVerPeca(undefined), 800);
  assert.equal(larguraVerPeca(null), 800);
  assert.equal(larguraVerPeca(0), 800);
  assert.equal(larguraVerPeca(-10), 800);
  assert.equal(larguraVerPeca(Number.NaN), 800);
  assert.equal(larguraVerPeca('abc'), 800);
  assert.equal(larguraVerPeca(500), 500);
  assert.equal(larguraVerPeca('500'), 500);
  assert.equal(larguraVerPeca(800.6), 801, 'Math.round fiel');
  assert.equal(larguraVerPeca(239), 240);
  assert.equal(larguraVerPeca(240), 240);
  assert.equal(larguraVerPeca(1601), 1600);
  assert.equal(larguraVerPeca(1600), 1600);
  assert.equal(larguraVerPeca(10000), 1600);
  assert.equal(larguraVerPeca(0, 360), 360, 'cleanWidth usa o fallback recebido');

  /* desk/activity-preview.cjs:61-63 (cleanTheme), :178 (padrão claro) */
  assert.equal(temaVerPeca('escuro'), 'dark');
  assert.equal(temaVerPeca('dark'), 'dark');
  assert.equal(temaVerPeca('claro'), 'light');
  assert.equal(temaVerPeca('light'), 'light');
  assert.equal(temaVerPeca(undefined), 'light');
  assert.equal(temaVerPeca('system'), 'light');

  /* desk/activity-preview.cjs:201: Math.min(MAX_CAPTURE 4000, Math.max(120, contentHeight || 360)) */
  assert.equal(alturaCapturaPeca(undefined), 360);
  assert.equal(alturaCapturaPeca(0), 360);
  assert.equal(alturaCapturaPeca(Number.NaN), 360);
  assert.equal(alturaCapturaPeca(1), 120);
  assert.equal(alturaCapturaPeca(120), 120);
  assert.equal(alturaCapturaPeca(222), 222);
  assert.equal(alturaCapturaPeca(4000), 4000);
  assert.equal(alturaCapturaPeca(5000), 4000);
});

test('regressão R4-12 Windows: a análise navega na origem de workaround do WebView2', () => {
  assert.equal(
    urlDocumentoMesaActivity('act-analise12-abc', 1, 'win32'),
    'http://mesa-activity.act-analise12-abc--v1.mesa-activity.localhost/index.html',
    'o wry intercepta http(s)://mesa-activity.<host>.mesa-activity.localhost no Windows e reverte ao protocolo',
  );
  assert.equal(
    urlDocumentoMesaActivity('act-analise12-abc', 1, 'linux'),
    'mesa-activity://act-analise12-abc--v1/index.html',
    'fora do Windows o esquema customizado navega direto',
  );
  const shim = readFileSync(path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'casca-real', 'shim-boot.mjs'), 'utf8');
  assert.ok(shim.includes('quadro.src = urlDocumentoMesaActivity(idAnalise, 1, plataformaAtual());'),
    'o iframe oculto da análise usa a origem da plataforma, não o esquema cru');
});

test('moldura de análise pinta a folha só com folha:true e leva arquivo no def (1.5.3 transporte.mjs:213)', () => {
  const comFolha = montarCodigoAnalisePeca(PECA_OK, {alvo: '9'}, 'pt-BR', {folha: true});
  assert.ok(comFolha.includes('"arquivo":"busca.js"'), 'def leva arquivo para o cabeçalho da folha (inspecionar.mjs:87)');
  assert.ok(comFolha.includes(', true)'), 'chama __summaAnalisarRoteiro com pintar=true');
  assert.ok(comFolha.includes('payload.folhaHtml'), 'devolve folhaHtml ao executor');
  assert.ok(comFolha.includes('peca-run-result'));

  const semFolha = montarCodigoAnalisePeca(PECA_OK, {alvo: '9'}, 'pt-BR', {folha: false});
  assert.ok(semFolha.includes(', false)'), 'checkPiece não pinta a folha (quadroSheet false)');
  assert.ok(!semFolha.includes('payload.folhaHtml'));

  const lib = montarLibRoteiro();
  assert.ok(lib.includes('pintarFolha('), 'lib pinta com inspecionar.pintarFolha (inspecionar.mjs:79)');
  assert.ok(lib.includes('folhaHtml'), 'lib devolve o HTML pintado da folha');
});

test('sonda peca-inspect: modo na allowlist do Rust, despacho no shim e embutido no casca.html', () => {
  assert.equal(modoDeProvaAceito('pecainspect'), true, 'janela.rs: MODOS_PROVA aceita pecainspect');
  const raiz = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const shim = readFileSync(path.join(raiz, 'casca-real', 'shim-boot.mjs'), 'utf8');
  const html = readFileSync(path.join(raiz, 'casca.html'), 'utf8');
  assert.ok(shim.includes("modo === 'pecainspect'"), 'ramo do modo no shim');
  assert.ok(shim.includes('sondaPI'), 'marcadores da sonda');
  assert.ok(html.includes('sondaPI') && html.includes("modo === 'pecainspect'"), 'casca.html regenerado embute a sonda');
});

test('medirFolha lê a altura como o measure do runtime (body + margens; scrollHeight maior) e falha nomeado sem janela', async () => {
  /* activity-page-script.mjs (measure): body.getBoundingClientRect().height +
     marginTop + marginBottom; se root.scrollHeight > root.clientHeight, o
     maior; math.ceil; 0 quando nada mede. */
  function documentoFalso({alturaBody = 321, margem = '0px', scrollHeight = 900, clientHeight = 900} = {}) {
    const filho = {
      readyState: 'complete',
      body: {getBoundingClientRect: () => ({height: alturaBody})},
      documentElement: {scrollHeight, clientHeight},
      defaultView: {
        document: {fonts: {}},
        getComputedStyle: () => ({marginTop: margem, marginBottom: margem}),
        requestAnimationFrame: (/** @type {() => void} */ cb) => cb(),
      },
    };
    const quadro = {
      style: {},
      title: '',
      setAttribute: () => {},
      addEventListener: (_evento, cb) => cb(),
      remove: () => {},
      contentDocument: filho,
      set srcdoc(_valor) {},
    };
    return {createElement: () => quadro, body: {appendChild: () => {}}, documentElement: {appendChild: () => {}}};
  }
  const impressora = criarImpressora({documentoRef: documentoFalso({alturaBody: 321}), registrarReal: () => {}, capturar: null});
  assert.equal(await impressora.medirFolha('<html></html>', 800), 321);
  const comMargem = criarImpressora({documentoRef: documentoFalso({alturaBody: 300, margem: '10px'}), registrarReal: () => {}, capturar: null});
  assert.equal(await comMargem.medirFolha('<html></html>', 800), 320, 'soma margens como o measure do runtime');
  const comOverflow = criarImpressora({documentoRef: documentoFalso({alturaBody: 300, scrollHeight: 1000}), registrarReal: () => {}, capturar: null});
  assert.equal(await comOverflow.medirFolha('<html></html>', 800), 1000, 'scrollHeight do root maior que o body');
  const semJanela = criarImpressora({documentoRef: null, registrarReal: () => {}, capturar: null});
  await assert.rejects(semJanela.medirFolha('<html></html>', 800), /impressão indisponível sem janela/);
});

test('medirFolha termina com a janela encoberta: requestAnimationFrame que nunca chama não prende a impressão', async () => {
  /* O macOS suspende os quadros da página encoberta ou minimizada; a janela
     de prévia da 1.5.3 captura com `backgroundThrottling: false`. */
  const filho = {
    readyState: 'complete',
    body: {getBoundingClientRect: () => ({height: 321})},
    documentElement: {scrollHeight: 900, clientHeight: 900},
    defaultView: {
      document: {fonts: {}},
      getComputedStyle: () => ({marginTop: '0px', marginBottom: '0px'}),
      requestAnimationFrame: () => 1,
    },
  };
  const quadro = {
    style: {}, title: '', setAttribute: () => {}, remove: () => {}, contentDocument: filho,
    addEventListener: (/** @type {string} */ _evento, /** @type {() => void} */ cb) => cb(),
    set srcdoc(/** @type {string} */ _valor) {},
  };
  const documentoRef = /** @type {any} */ ({createElement: () => quadro, body: {appendChild: () => {}}});
  const impressora = criarImpressora({documentoRef, registrarReal: () => {}, capturar: null});
  const prazo = new Promise((resolve) => setTimeout(() => resolve('preso'), 4000));
  assert.equal(await Promise.race([impressora.medirFolha('<html></html>', 800), prazo]), 321);
});

/** Medidor falso nomeado (Node não monta iframe): prévia/publicação. */
const medidorFalso = {
  consoleMessages: [],
  altura: 400,
  async medir() {
    return {previaId: 'prv-fake0123', height: this.altura, errors: [], consoleMessages: this.consoleMessages};
  },
  async medirAlturas() { return {heights: [[360, this.altura]], consoleMessages: this.consoleMessages}; },
  montarDocumento: () => '<html></html>',
  montarDocumentoEstatico: () => '<html></html>',
  specDaPrevia: () => null,
};

/** Impressora falsa nomeada: carimba as dimensões/tema no PNG falso. */
const impressoraFalsa = {
  /** @type {Array<{documentoHtml: string, largura: number}>} */
  medicao: [],
  /** @type {Array<{documentoHtml: string, alvo: any}>} */
  impressao: [],
  alturaConteudo: 222,
  /** @param {string} documentoHtml @param {number} largura */
  async medirFolha(documentoHtml, largura) {
    this.medicao.push({documentoHtml, largura});
    return this.alturaConteudo;
  },
  /** @param {string} documentoHtml @param {any} alvo */
  async imprimir(documentoHtml, alvo) {
    this.impressao.push({documentoHtml, alvo});
    const carimbo = `PNGFOLHA-${alvo.largura}x${alvo.altura}-${alvo.tema}`;
    return {data: Buffer.from(carimbo, 'utf8').toString('base64'), mimeType: 'image/png', width: alvo.largura, height: alvo.altura};
  },
  reiniciar(altura = 222) {
    this.medicao.length = 0;
    this.impressao.length = 0;
    this.alturaConteudo = altura;
  },
};

function estadoCurso() {
  return {
    courseId: 'curso-b1', activeCourseId: 'curso-b1', session: 'tutor/ses_local_1',
    draft: '', study: {title: '', xopp: ''}, pdfs: [], pdfRotations: {},
    referenceVisible: true, chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, ggbBase64: '',
    courseStates: {},
    free: {activeId: '', sessions: {}, workspaces: {}},
    quadro: {},
  };
}

test('shim-boot: piece-inspect devolve screenshot (largura/altura/tema como a 1.5.3) e checkPiece não captura', async () => {
  let estadoJson = JSON.stringify(estadoCurso());
  let configAtual = {courses: [{id: 'curso-b1', name: 'Básico', path: '/sintetico/b1'}]};
  const estudo = new Map();
  const lojaAtividades = criarLojaAtividadesFake({runtime: '/sintetico'});
  const documentos = [];
  const respostas = new Map();
  /** @type {Map<string, (evento: any) => void>} */
  const ouvintesTauri = new Map();
  globalThis.__summaB7 = {nucleos, ajudantes};
  globalThis.window = globalThis;
  globalThis.location = new URL('http://tauri.localhost/?lang=pt-BR');
  globalThis.__summaMedidorPrevia = medidorFalso;
  globalThis.__summaImpressora = impressoraFalsa;
  // @ts-ignore seam do teste: eventos Tauri
  globalThis.__TAURI__ = {
    event: {
      listen: (/** @type {string} */ canal, /** @type {(evento: any) => void} */ cb) => {
        ouvintesTauri.set(canal, cb);
        return Promise.resolve(() => {});
      },
    },
  };
  // @ts-ignore seam do teste: invoke dos comandos Rust
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (comando === 'casca_config') {
        return {dir: '/sintetico', platform: 'darwin', estadoJson, medir: false, pdf: null, livre: false,
          tutorFake: true, tutorReal: false, tutorBinario: 'fake-de-teste', capturarDisponivel: false, systemLocale: 'pt-BR'};
      }
      if (comando === 'casca_config_ler') return {existe: true, config: JSON.parse(JSON.stringify(configAtual)), vault_existe: false};
      if (comando === 'casca_config_gravar') { configAtual = JSON.parse(args.configJson); return {ok: true}; }
      if (comando === 'casca_barra_modo') return 'system';
      if (comando === 'casca_gravar_estado') { estadoJson = args.estadoJson; return null; }
      if (comando === 'casca_estudo_ler') return estudo.get(args.nome) ?? null;
      if (comando === 'casca_estudo_gravar') { estudo.set(args.nome, args.texto); return null; }
      if (comando === 'casca_atividade_doc_gravar') { documentos.push(`${args.id}-v${args.versao}`); return null; }
      if (comando && comando.startsWith('casca_atividade_loja_')) return lojaAtividades.invoke(comando, args);
      if (comando === 'casca_mesa_responder') { respostas.set(args.id, args.resultado); return null; }
      if (comando === 'casca_tutor_http') return {status: 200, payload: []};
      if (comando === 'casca_lado_prova') return '';
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_listar_pdfs' || comando === 'casca_curso_pdfs_listar' || comando === 'casca_curso_notas_listar' || comando === 'casca_livros_listar') return [];
      if (comando === 'casca_caminho_real') return args.caminho;
      return undefined;
    },
  };
  await import('../casca-real/shim-boot.mjs?piece-inspect-captura');
  const desk = globalThis.window.desk;
  await desk.init().catch(() => null);
  const config = {courses: [{id: 'curso-b1', name: 'Básico', path: '/sintetico/b1'}]};
  await desk.settings({}).catch(() => {});
  const ouvinte = ouvintesTauri.get('casca-mesa-pedido');
  assert.ok(ouvinte, 'o executor escutou casca-mesa-pedido no boot');

  async function despachar(/** @type {any} */ pedido) {
    respostas.delete(pedido.id);
    ouvinte({payload: await daTela(desk, pedido)});
    const inicio = Date.now();
    while (!respostas.has(pedido.id) && Date.now() - inicio < 8000) {
      await new Promise((resolver) => setTimeout(resolver, 10));
    }
    assert.ok(respostas.has(pedido.id), `o executor respondeu ao pedido ${pedido.id}`);
    return respostas.get(pedido.id);
  }

  /* checkPiece (piece-publish) roda com capture:false: não chama a impressora nem devolve screenshot. */
  impressoraFalsa.reiniciar(222);
  const publicado = await despachar({id: 'pedido-pi-publish', kind: 'piece-publish', ...PECA_OK, toolCallId: 'tc-pi-ok'});
  assert.equal(publicado.published, true, `publicou: ${JSON.stringify(publicado)}`);
  assert.match(String(publicado.id), /^act-/);
  assert.equal('screenshot' in publicado, false, 'publish não traz screenshot');
  assert.equal(impressoraFalsa.medicao.length, 0, 'checkPiece (capture:false) não mede a folha');
  assert.equal(impressoraFalsa.impressao.length, 0, 'checkPiece (capture:false) não imprime a folha');

  /* viewPiece inline: screenshot no tamanho largura × altura capturada, tema escuro → dark. */
  impressoraFalsa.reiniciar(222);
  const inline = await despachar({
    id: 'pedido-pi-inline', kind: 'piece-inspect', peca: PECA_OK,
    entradas: {alvo: '7'}, tema: 'escuro', largura: 500,
  });
  assert.equal(inline.viewed, true, `inspect inline: ${JSON.stringify(inline)}`);
  assert.equal(inline.passos, 2);
  assert.deepEqual(inline.avisos, []);
  assert.equal(inline.bloqueante, false);
  assert.equal(inline.quadros.length, 2);
  assert.equal(inline.entradas.alvo, '7');
  assert.equal('pecaId' in inline, false, 'inline não devolve pecaId (activity-host.cjs:213)');
  assert.deepEqual(inline.screenshot, {
    mimeType: 'image/png',
    data: Buffer.from('PNGFOLHA-500x222-dark', 'utf8').toString('base64'),
    width: 500, height: 222,
  }, 'screenshot: mimeType/data/width/height como activity-preview.cjs:205-209');
  assert.equal(impressoraFalsa.medicao.length, 1);
  assert.equal(impressoraFalsa.medicao[0].largura, 500, 'mede a folha na largura do pedido (cleanWidth :180)');
  const documentoFolha = impressoraFalsa.medicao[0].documentoHtml;
  assert.ok(documentoFolha.includes('data-theme="dark"'), 'documento da folha no tema limpo (:178)');
  assert.ok(documentoFolha.includes('mesa-activity-root'), 'documento estático da folha com a raiz do quadro');
  assert.ok(documentoFolha.includes('.qr-sheet-grid'), 'CSS do kit de roteiro no documento impresso');
  assert.deepEqual(impressoraFalsa.impressao[0].alvo, {largura: 500, altura: 222, tema: 'dark'},
    'imprime na largura e altura capturada (clamp :201)');

  /* viewPiece por pecaId preserva pecaId e captura de novo. */
  impressoraFalsa.reiniciar(100);
  const porId = await despachar({
    id: 'pedido-pi-id', kind: 'piece-inspect', pecaId: publicado.id, entradas: {alvo: '9'},
  });
  assert.equal(porId.viewed, true, `inspect por id: ${JSON.stringify(porId)}`);
  assert.equal(porId.pecaId, publicado.id);
  assert.equal(porId.passos, 2);
  assert.equal(porId.screenshot.width, 800, 'sem largura no pedido, padrão 800 (:180)');
  assert.equal(porId.screenshot.height, 120, 'altura mínima 120 (:201)');
  assert.equal(impressoraFalsa.impressao[0].alvo.tema, 'light', 'sem tema no pedido, claro (:178)');
  assert.ok(impressoraFalsa.medicao[0].documentoHtml.includes('data-theme="light"'));

  /* Limites de largura/altura: 100 → 240, 5000 → 4000; padrão de altura 360. */
  impressoraFalsa.reiniciar(5000);
  const grande = await despachar({
    id: 'pedido-pi-limites', kind: 'piece-inspect', peca: PECA_OK, largura: 100, tema: 'claro',
  });
  assert.equal(grande.screenshot.width, 240, 'largura mínima 240 (:32)');
  assert.equal(grande.screenshot.height, 4000, 'altura máxima MAX_CAPTURE 4000 (:34,:201)');

  impressoraFalsa.reiniciar(0);
  const vazia = await despachar({
    id: 'pedido-pi-padrao', kind: 'piece-inspect', peca: PECA_OK, largura: 99999,
  });
  assert.equal(vazia.screenshot.width, 1600, 'largura máxima 1600 (:33)');
  assert.equal(vazia.screenshot.height, 360, 'altura padrão 360 quando contentHeight é 0 (:201)');

  /* Bloqueante no ver_peca não lança (só checkPiece recusa): devolve aviso + screenshot. */
  impressoraFalsa.reiniciar(180);
  const bloqueada = await despachar({
    id: 'pedido-pi-bloqueio', kind: 'piece-inspect', peca: PECA_BLOQUEANTE,
  });
  assert.equal(bloqueada.error, undefined, 'ver_peca devolve avisos bloqueantes sem lançar');
  assert.equal(bloqueada.bloqueante, true);
  assert.ok(bloqueada.avisos.some((/** @type {any} */ a) => a.codigo === 'linhaFora' && a.bloqueante === true));
  assert.equal(bloqueada.screenshot.height, 180, 'folha capturada mesmo com aviso bloqueante');
});
