// @ts-check
/* B.11 MID-02 (retry da figura no executor de impressão): a fiel
   `figure-preview.cjs:57-76` tenta a captura 5 vezes no erro transitório
   do compositor (`UnknownVizError|CopyFromSurface|viz_main`), dormindo
   100, 200, 300, 400 ms entre tentativas e lançando o último erro
   verbatim; erro que não é transitório sai na hora. A prévia fiel
   (`activity-preview.cjs`) captura uma vez só — o retry é da figura.
   Aqui a captura nativa e o sono são falsos nomeados (Node não tem
   WKWebView): o `capturar` falso é o comando `casca_mesa_imprimir` do
   executor, e o `dormir` falso conta as pausas sem esperar. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {capturarComRetry, criarImpressora} from '../casca-real/impressao-shim.mjs';

const LARGURA_TESTE = 560;
const ALTURA_TESTE = 210;
const PNG_FALSO_BASE64 = 'UE5HLUZBUFNPLU1JRDAy';

/** A view falsa da impressão: o PNG decodifica já no tamanho alvo. */
function criarVisaoFalsaParaImpressao() {
  class ImagemFalsaParaImpressao {
    constructor() {
      this.naturalWidth = LARGURA_TESTE;
      this.naturalHeight = ALTURA_TESTE;
      this.onload = null;
      this.onerror = null;
      this._src = '';
    }

    /** @param {string} valor */
    set src(valor) {
      this._src = valor;
      queueMicrotask(() => this.onload?.());
    }

    /** @returns {string} */
    get src() {
      return this._src;
    }
  }
  class SerializadorFalsoParaImpressao {
    /** @returns {string} */
    serializeToString() {
      return '<html><body>documento falso da impressão</body></html>';
    }
  }
  return {Imagem: ImagemFalsaParaImpressao, Serializador: SerializadorFalsoParaImpressao};
}

/**
 * O documento falso nomeado da impressora (Node não monta iframe): o
 * quadro já nasce carregado, o filho está `complete` e o clone não tem
 * canvas, imagem nem script — só o caminho até a captura importa aqui.
 * @returns {any}
 */
function criarDocumentoFalsoParaImpressao() {
  const {Imagem, Serializador} = criarVisaoFalsaParaImpressao();
  /** @returns {any} */
  const criarNoCloneFalso = () => ({
    querySelectorAll: () => [],
    setAttribute: () => {},
    cloneNode: () => criarNoCloneFalso(),
  });
  const filho = {
    readyState: 'complete',
    defaultView: {
      XMLSerializer: Serializador,
      document: {fonts: {}},
      requestAnimationFrame: (/** @type {() => void} */ cb) => cb(),
    },
    documentElement: criarNoCloneFalso(),
    querySelectorAll: () => [],
    createTreeWalker: () => ({currentNode: null, nextNode: () => null}),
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
  return {
    createElement: () => quadro,
    body: {appendChild: () => {}},
    documentElement: criarNoCloneFalso(),
    defaultView: {Image: Imagem},
    querySelectorAll: () => [],
    createTreeWalker: () => ({currentNode: null, nextNode: () => null}),
  };
}

/** A captura nativa falsa nomeada: falha N vezes e depois devolve o PNG. */
class CapturaNativaFalsaParaFigura {
  constructor() {
    this.chamadas = 0;
    /** @type {number} quantas falhas antes do sucesso (Infinity = sempre) */
    this.falhasAntesDoSucesso = 0;
    /** @type {(chamada: number) => Error} */
    this.erroDaChamada = (chamada) => new Error(`UnknownVizError: CopyFromSurface (chamada ${chamada})`);
  }

  /** @returns {Promise<string>} */
  async capturar() {
    this.chamadas += 1;
    if (this.chamadas <= this.falhasAntesDoSucesso) throw this.erroDaChamada(this.chamadas);
    return PNG_FALSO_BASE64;
  }
}

/**
 * @param {CapturaNativaFalsaParaFigura} capturaFalsa
 * @param {number[]} atrasos pausas que o dormir falso registrou
 * @returns {any} a impressora real sobre os falsos nomeados
 */
function criarImpressoraDeTeste(capturaFalsa, atrasos) {
  return criarImpressora({
    documentoRef: criarDocumentoFalsoParaImpressao(),
    registrarReal: () => {},
    capturar: () => capturaFalsa.capturar(),
    dormir: async (ms) => { atrasos.push(ms); },
  });
}

/**
 * @param {any} impressora
 * @param {{figura?: boolean}} alvoExtra
 * @returns {Promise<any>}
 */
function imprimirDocumentoDeTeste(impressora, alvoExtra) {
  return impressora.imprimir('<html><body>figura de teste</body></html>', {
    largura: LARGURA_TESTE, altura: ALTURA_TESTE, tema: 'claro', ...alvoExtra,
  });
}

test('MID-02: figura com falha transitória tenta de novo e imprime o PNG', async () => {
  const capturaFalsa = new CapturaNativaFalsaParaFigura();
  capturaFalsa.falhasAntesDoSucesso = 2;
  const atrasos = [];
  const impressora = criarImpressoraDeTeste(capturaFalsa, atrasos);
  const impresso = await imprimirDocumentoDeTeste(impressora, {figura: true});
  assert.equal(impresso.data, PNG_FALSO_BASE64);
  assert.equal(impresso.mimeType, 'image/png');
  assert.equal(impresso.width, LARGURA_TESTE);
  assert.equal(impresso.height, ALTURA_TESTE);
  assert.equal(capturaFalsa.chamadas, 3, 'duas falhas transitórias e o sucesso');
  assert.deepEqual(atrasos, [100, 200]);
});

test('MID-02: figura com falha permanente esgota 5 tentativas e o erro final é verbatim', async () => {
  const capturaFalsa = new CapturaNativaFalsaParaFigura();
  capturaFalsa.falhasAntesDoSucesso = Infinity;
  const atrasos = [];
  const impressora = criarImpressoraDeTeste(capturaFalsa, atrasos);
  await assert.rejects(
    imprimirDocumentoDeTeste(impressora, {figura: true}),
    (/** @type {any} */ erro) => {
      assert.equal(erro?.message, 'UnknownVizError: CopyFromSurface (chamada 5)');
      return true;
    },
  );
  assert.equal(capturaFalsa.chamadas, 5);
  assert.deepEqual(atrasos, [100, 200, 300, 400], 'nada dorme depois da última tentativa');
});

test('MID-02: figura com erro não transitório sai na hora, verbatim, sem dormir', async () => {
  const capturaFalsa = new CapturaNativaFalsaParaFigura();
  capturaFalsa.falhasAntesDoSucesso = Infinity;
  capturaFalsa.erroDaChamada = () => new Error(
    'casca_mesa_imprimir: recebido 0x0; esperado largura e altura entre 1 e 4096.',
  );
  const atrasos = [];
  const impressora = criarImpressoraDeTeste(capturaFalsa, atrasos);
  await assert.rejects(
    imprimirDocumentoDeTeste(impressora, {figura: true}),
    (/** @type {any} */ erro) => {
      assert.equal(erro?.message, 'casca_mesa_imprimir: recebido 0x0; esperado largura e altura entre 1 e 4096.');
      return true;
    },
  );
  assert.equal(capturaFalsa.chamadas, 1);
  assert.deepEqual(atrasos, []);
});

test('MID-02: no helper, a falha rápida de snapshot do porte também é transitória', async () => {
  let chamadas = 0;
  const atrasos = [];
  const resultado = await capturarComRetry(async () => {
    chamadas += 1;
    if (chamadas < 3) throw new Error('casca_mesa_imprimir: o snapshot falhou (superfície indisponível).');
    return PNG_FALSO_BASE64;
  }, async (ms) => { atrasos.push(ms); });
  assert.equal(resultado, PNG_FALSO_BASE64);
  assert.equal(chamadas, 3);
  assert.deepEqual(atrasos, [100, 200]);
});

test('MID-02: no helper, rejeição em texto (forma do invoke) sai verbatim ao esgotar', async () => {
  let chamadas = 0;
  const atrasos = [];
  const mensagemFinal = 'casca_mesa_imprimir: o snapshot voltou sem imagem nem erro.';
  await assert.rejects(
    capturarComRetry(async () => {
      chamadas += 1;
      throw mensagemFinal;
    }, async (ms) => { atrasos.push(ms); }),
    (/** @type {any} */ erro) => {
      assert.equal(erro, mensagemFinal);
      return true;
    },
  );
  assert.equal(chamadas, 5);
  assert.deepEqual(atrasos, [100, 200, 300, 400]);
});

test('MID-02: prévia (sem figura) captura uma vez só, como a activity-preview fiel', async () => {
  const capturaFalsa = new CapturaNativaFalsaParaFigura();
  capturaFalsa.falhasAntesDoSucesso = Infinity;
  const atrasos = [];
  const impressora = criarImpressoraDeTeste(capturaFalsa, atrasos);
  await assert.rejects(
    imprimirDocumentoDeTeste(impressora, {}),
    /UnknownVizError: CopyFromSurface \(chamada 1\)/,
  );
  assert.equal(capturaFalsa.chamadas, 1);
  assert.deepEqual(atrasos, []);
});
