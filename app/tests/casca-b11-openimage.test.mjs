// @ts-check
/* Resíduo MID-01/R12 (recheck GeoGebra/mídia): `desk.openImage` caía no
   stub do Proxy — o chamador fiel (`chat-assets.mjs:119`) nunca abria a
   imagem no SO. Aqui a raiz isolada é fixture nomeada com PNG e SVG
   sintéticos gerados neste teste; o invoke fake (`InvokeMidiaAbrirFake`)
   resolve como o Rust (`midia.rs`, provado no `cargo test`) e registra a
   abertura em vez de lançar o aplicativo padrão — nenhum app sobe. A
   fábrica do shim é provada nos dois idiomas e o `window.desk` inteiro
   (shim-boot) na fiação. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {ligarNodeModulesDaCasca} from './apoio-node-modules.mjs';
import {criarMetodosMidia} from '../casca-real/midia-shim.mjs';
import {modoDeProvaAceito} from './apoio-modos-prova.mjs';

/* O renderer importa `../node_modules/...` (alias do Vite no build). */
ligarNodeModulesDaCasca();

/* ---- Fixture nomeada: raiz isolada + PNG/SVG sintéticos ---- */

const RAIZ = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-openimage-'));
/** Assinatura PNG 1×1 sintética: para abrir, só extensão/teto/caminho importam. */
const PNG_BYTES = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CAMINHO_PNG = path.join(RAIZ, 'saida', 'figura-openimage.png');
const CAMINHO_SVG = path.join(RAIZ, 'saida', 'figura.svg');
fs.mkdirSync(path.dirname(CAMINHO_PNG), {recursive: true});
fs.writeFileSync(CAMINHO_PNG, PNG_BYTES);
fs.writeFileSync(CAMINHO_SVG, '<svg xmlns="http://www.w3.org/2000/svg"></svg>');

/* ---- Invoke fake nomeado: resolve como o `midia.rs`, registra a abertura ---- */

const MIME_POR_EXTENSAO = {png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml'};

/** @param {string} bruto @returns {boolean} o prefixo/extensão do `entrada_de_imagem` fiel */
function entradaEhImagemFake(bruto) {
  if (!/\.(png|jpe?g|gif|webp|svg)$/i.test(bruto)) return false;
  return bruto.startsWith('file://') || bruto.startsWith('./') || bruto.startsWith('../')
    || bruto.startsWith('/') || bruto.startsWith('\\') || /^desk[/\\]/i.test(bruto)
    || /^[a-z]:[/\\]/i.test(bruto);
}

/**
 * Espelho do `resolver_imagem` do Rust: candidatos sob a raiz isolada,
 * arquivo real dentro do teto de 25 MiB, senão null.
 * @param {string} caminho @returns {{real: string, mime: string} | null}
 */
function resolverImagemFake(caminho) {
  if (typeof caminho !== 'string' || caminho.length > 4096) return null;
  let bruto = caminho.trim();
  if (bruto.startsWith('<') && bruto.endsWith('>')) bruto = bruto.slice(1, -1);
  if (/^file:\/\//i.test(bruto)) bruto = bruto.slice(7).split(/[?#]/)[0];
  if (!bruto || !entradaEhImagemFake(bruto)) return null;
  const raizReal = fs.realpathSync(RAIZ);
  const candidatos = path.isAbsolute(bruto)
    ? [path.resolve(bruto)]
    : [path.resolve(path.dirname(RAIZ), bruto), path.resolve(RAIZ, bruto)];
  for (const candidato of candidatos) {
    let real;
    try {
      real = fs.realpathSync(candidato);
    } catch {
      continue;
    }
    if (real === raizReal || !real.startsWith(raizReal + path.sep)) continue;
    const stat = fs.statSync(real);
    if (!stat.isFile() || stat.size > 25 * 1024 * 1024) continue;
    const mime = MIME_POR_EXTENSAO[path.extname(real).slice(1).toLowerCase()];
    if (mime) return {real, mime};
  }
  return null;
}

/** Invoke fake do canal `casca_midia_imagem_abrir`: nunca lança app, registra a abertura. */
class InvokeMidiaAbrirFake {
  constructor() {
    /** @type {Array<[string, any]>} */
    this.comandos = [];
    /** @type {string[]} */
    this.aberturas = [];
    /** @type {Error | null} falha do SO encenada, quando o teste pede */
    this.falhaSo = null;
  }

  /** @param {string} comando @param {any} args @returns {Promise<any>} */
  async invoke(comando, args) {
    this.comandos.push([comando, args]);
    if (comando === 'casca_config') return {dir: RAIZ, estadoJson: null, pdf: null, medir: false, tutorFake: false, tutorBinario: '', capturarDisponivel: true};
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando !== 'casca_midia_imagem_abrir') return undefined;
    const hit = resolverImagemFake(args?.caminho);
    if (!hit) {
      throw new Error(`IMAGEM_NAO_ENCONTRADA: recebido caminho ${JSON.stringify(args?.caminho)}; esperado arquivo de imagem sob a raiz isolada.`);
    }
    if (hit.mime === 'image/svg+xml') {
      throw new Error(`IMAGEM_SVG: recebido caminho ${JSON.stringify(args?.caminho)}; esperado imagem não-SVG.`);
    }
    if (this.falhaSo) throw this.falhaSo;
    this.aberturas.push(hit.real);
    return undefined;
  }
}

/**
 * @param {string} idioma @param {InvokeMidiaAbrirFake} fake
 * @returns {ReturnType<typeof criarMetodosMidia>}
 */
function montarMetodosMidiaFake(idioma, fake) {
  return criarMetodosMidia({
    invoke: (comando, args) => fake.invoke(comando, args),
    registrarReal: () => {},
    dirCasca: () => RAIZ,
    idioma: () => idioma,
  });
}

test('openImage: PNG absoluto sob a raiz resolve undefined e abre o caminho real uma vez', async () => {
  const fake = new InvokeMidiaAbrirFake();
  const midia = montarMetodosMidiaFake('pt-BR', fake);
  assert.equal(await midia.openImage(CAMINHO_PNG), undefined, 'o host fiel devolve nada');
  assert.deepEqual(fake.aberturas, [fs.realpathSync(CAMINHO_PNG)]);
  const chamada = fake.comandos.find(([c]) => c === 'casca_midia_imagem_abrir');
  assert.ok(chamada, 'o comando do Rust foi chamado');
  assert.equal('dirCasca' in chamada[1], false, 'a pasta é a do host, não a que a janela manda');
  assert.equal(chamada[1].caminho, CAMINHO_PNG);
});

test('openImage: caminho relativo ./ sob a raiz também abre (candidatos fiéis)', async () => {
  const fake = new InvokeMidiaAbrirFake();
  const midia = montarMetodosMidiaFake('pt-BR', fake);
  await midia.openImage('./saida/figura-openimage.png');
  assert.deepEqual(fake.aberturas, [fs.realpathSync(CAMINHO_PNG)]);
});

test('openImage: SVG recusa com o texto fiel de svgOnly em pt-BR e nada abre', async () => {
  const fake = new InvokeMidiaAbrirFake();
  const midia = montarMetodosMidiaFake('pt-BR', fake);
  await assert.rejects(() => midia.openImage(CAMINHO_SVG), (erro) => {
    assert.equal(/** @type {Error} */ (erro).message, 'SVG fica só dentro da Summa; use PNG, JPEG, WebP ou GIF para abrir no Preview.');
    return true;
  });
  assert.deepEqual(fake.aberturas, [], 'SVG fica só dentro da Summa: nenhum lançamento');
});

test('openImage: ausente ou fora da raiz recusa com o texto fiel de imageGone em pt-BR', async () => {
  const fake = new InvokeMidiaAbrirFake();
  const midia = montarMetodosMidiaFake('pt-BR', fake);
  for (const caminho of [path.join(RAIZ, 'saida', 'ausente.png'), path.join(path.dirname(RAIZ), 'fora-da-raiz.png'), 'figura-openimage.png']) {
    await assert.rejects(() => midia.openImage(caminho), (erro) => {
      assert.equal(/** @type {Error} */ (erro).message, 'Imagem não encontrada na área da mesa.');
      return true;
    });
  }
  assert.deepEqual(fake.aberturas, []);
});

test('openImage: não-string recusa com imageGone sem chamar o Rust, como o host fiel', async () => {
  const fake = new InvokeMidiaAbrirFake();
  const midia = montarMetodosMidiaFake('pt-BR', fake);
  for (const caminho of [42, null, undefined]) {
    await assert.rejects(() => midia.openImage(caminho), /Imagem não encontrada na área da mesa\./);
  }
  assert.equal(fake.comandos.filter(([c]) => c === 'casca_midia_imagem_abrir').length, 0, 'não-string nem chama o Rust');
});

test('openImage: em inglês os textos saem das locales en (imageGone e svgOnly verbatim)', async () => {
  const fake = new InvokeMidiaAbrirFake();
  const midia = montarMetodosMidiaFake('en', fake);
  await assert.rejects(() => midia.openImage(CAMINHO_SVG), (erro) => {
    assert.equal(/** @type {Error} */ (erro).message, 'SVG stays inside Summa; use PNG, JPEG, WebP or GIF to open in Preview.');
    return true;
  });
  await assert.rejects(() => midia.openImage(path.join(RAIZ, 'saida', 'ausente.png')), (erro) => {
    assert.equal(/** @type {Error} */ (erro).message, 'Image not found in the desk area.');
    return true;
  });
  assert.deepEqual(fake.aberturas, []);
});

test('openImage: falha do aplicativo padrão atravessa com o texto do Rust intacto', async () => {
  const fake = new InvokeMidiaAbrirFake();
  fake.falhaSo = new Error('open-image: recebido caminho "/tmp/x.png"; esperado abertura no aplicativo padrão do sistema: /usr/bin/open falhou ao lançar: ENOENT.');
  const midia = montarMetodosMidiaFake('pt-BR', fake);
  await assert.rejects(() => midia.openImage(CAMINHO_PNG), (erro) => {
    assert.equal(/** @type {Error} */ (erro).message, fake.falhaSo?.message);
    return true;
  });
  assert.deepEqual(fake.aberturas, [], 'a falha encenada não vira abertura registrada');
});

/* ---- Fiação inteira: window.desk do shim-boot sobre o mesmo fake ---- */

const fakeBoot = new InvokeMidiaAbrirFake();
globalThis.window = globalThis;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI_INTERNALS__ = {
  invoke: (/** @type {string} */ comando, /** @type {any} */ args) => fakeBoot.invoke(comando, args),
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;
await desk.init();

test('openImage fiado no shim-boot: desk.openImage abre o PNG da fixture (sem stub do Proxy)', async () => {
  fakeBoot.aberturas.length = 0;
  assert.equal(typeof desk.openImage, 'function');
  await desk.openImage(CAMINHO_PNG);
  assert.deepEqual(fakeBoot.aberturas, [fs.realpathSync(CAMINHO_PNG)]);
  const chamada = fakeBoot.comandos.find(([c]) => c === 'casca_midia_imagem_abrir');
  assert.ok(chamada, 'o caminho do chamador `chat-assets.mjs:119` chega ao comando do Rust');
  assert.equal('dirCasca' in chamada[1], false);
});

test('openImage fiado no shim-boot: SVG e ausente recusam com texto localizado (toast do chamador)', async () => {
  fakeBoot.aberturas.length = 0;
  await assert.rejects(() => desk.openImage(CAMINHO_SVG), /SVG (fica só dentro da Summa|stays inside Summa)/);
  await assert.rejects(() => desk.openImage(path.join(RAIZ, 'saida', 'ausente.png')), /(Imagem não encontrada|Image not found)/);
  assert.deepEqual(fakeBoot.aberturas, []);
});

test('sonda openimagepar: Rust aceita o modo, shim despacha e o artefato carrega a sonda (par visual B.11)', () => {
  assert.ok(modoDeProvaAceito('openimagepar'), 'lado_prova_de aceita openimagepar');
  const shim = fs.readFileSync(new URL('../casca-real/shim-boot.mjs', import.meta.url), 'utf8');
  assert.match(shim, /modo === 'openimagepar'/, 'o dispatch chama a sonda');
  assert.match(shim, /sondarProvaOpenImagePar/, 'a sonda chama desk.openImage sob guarda');
  const cascaHtml = fs.readFileSync(new URL('../casca.html', import.meta.url), 'utf8');
  assert.match(cascaHtml, /sondaOpenImagePar/, 'bloco embutido carrega a sonda');
});

test('openImage: fixture encerrada limpa a raiz isolada', () => {
  fs.rmSync(RAIZ, {recursive: true, force: true});
  assert.equal(fs.existsSync(RAIZ), false);
});
