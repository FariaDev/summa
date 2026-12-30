// @ts-check
/* Altura das páginas do leitor na grade do Chromium 2× (item 213): sem o ajuste,
   a página 1000 de um PDF A4 fica 7,8 px acima da 1.5.3 com o leitor em 452 px. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import viteConfig from '../vite.config.js';
import {viewportForPage} from '../casca-real/src/pdf/pdf-layout.mjs';
import {alturaNaGradeDoChromium, precisaDaGradeDoChromium, usarGradeDoChromium} from '../casca-real/pdf-altura-grade.mjs';

const PAGINAS = 1000;
const A4 = {largura: 595, altura: 842};
const SAFARI = 'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 (KHTML, like Gecko)';

const naGrade = (altura, passo) => Math.floor(altura * passo) / passo;

/** Maior distância entre o topo de cada página no porte (1/64) e na 1.5.3 (1/128). */
function maiorDesvio(alturaDe, ajustar) {
  let porte = 0;
  let referencia = 0;
  let maior = 0;
  for (let n = 1; n <= PAGINAS; n++) {
    const altura = alturaDe(n);
    porte += naGrade(ajustar(altura, n), 64);
    referencia += naGrade(altura, 128);
    maior = Math.max(maior, Math.abs(porte - referencia));
  }
  return maior;
}

/** Documento de mentira com a forma que o leitor usa; `getPage` repete a página. */
function documentoFalso() {
  const paginas = new Map();
  const criar = () => ({rotate: 0, getViewport: ({scale}) => ({width: A4.largura * scale, height: A4.altura * scale})});
  return {
    getPage: async (n) => {
      if (!paginas.has(n)) paginas.set(n, criar());
      return paginas.get(n);
    },
  };
}

test('a soma de 1000 páginas A4 segue a 1.5.3 em toda largura do leitor', () => {
  const alturaEm = (largura) => largura / A4.largura * A4.altura;
  assert.ok(maiorDesvio(() => alturaEm(452), (altura) => altura) > 7, 'sem ajuste o desvio do item 213 existe');
  for (let largura = 300; largura <= 1200; largura++) {
    const desvio = maiorDesvio(() => alturaEm(largura), alturaNaGradeDoChromium);
    assert.ok(desvio <= 1 / 32, `largura ${largura}: desvio ${desvio} px, esperado até 0,03125`);
  }
});

test('PDF que alterna dois tamanhos de página também fica abaixo de 1 px', () => {
  for (let largura = 300; largura <= 1200; largura++) {
    const alturas = [largura / 612 * 792, largura / A4.largura * A4.altura];
    const desvio = maiorDesvio((n) => alturas[n % 2], alturaNaGradeDoChromium);
    assert.ok(desvio < 1, `largura ${largura}: desvio ${desvio} px, esperado menos de 1`);
  }
});

test('a altura nunca muda mais de 1/64 px', () => {
  for (let n = 1; n <= 500; n++) {
    const altura = 600 + n * 0.0137;
    const ajuste = alturaNaGradeDoChromium(altura, n) - altura;
    assert.ok(ajuste >= 0 && ajuste <= 1 / 64, `página ${n}: ajuste ${ajuste}`);
  }
});

test('só o WebKit em tela 2× precisa do ajuste', () => {
  const janela = (userAgent, devicePixelRatio) => ({navigator: {userAgent}, devicePixelRatio});
  assert.equal(precisaDaGradeDoChromium(janela(SAFARI, 2)), true);
  assert.equal(precisaDaGradeDoChromium(janela(SAFARI, 1)), false);
  assert.equal(precisaDaGradeDoChromium(janela(`${SAFARI} Chrome/140.0 Safari/537.36 Edg/140.0`, 2)), false);
  assert.equal(precisaDaGradeDoChromium({}), false);
});

test('o leitor recebe a altura ajustada; Livros e motor igual ao da 1.5.3, não', async () => {
  const doc = documentoFalso();
  let ativa = true;
  usarGradeDoChromium(doc, () => ativa);
  const pagina = await doc.getPage(1);
  assert.equal(await doc.getPage(1), pagina);
  const crua = 452 / A4.largura * A4.altura;
  const escala = 452 / A4.largura;
  assert.equal(viewportForPage(pagina, 452, 0, 1).height, alturaNaGradeDoChromium(crua, 1));
  assert.notEqual(viewportForPage(pagina, 452, 0, 1).height, A4.altura * escala);
  assert.equal(pagina.getViewport({scale: escala}).height, A4.altura * escala);
  ativa = false;
  assert.equal(viewportForPage(pagina, 452, 0, 1).height, A4.altura * escala);
});

test('o build troca o pdf.js só no carregador do leitor', async () => {
  const plugin = viteConfig.plugins.flat().find((p) => p.name === 'summa-nativo-pdfjs-do-porte');
  const pdfjs = '../../node_modules/pdfjs-dist/build/pdf.mjs';
  const porte = plugin.resolveId(pdfjs, '/x/casca-real/src/pdf/pdfjs-loader.mjs');
  assert.ok(fs.existsSync(porte), `módulo do porte não existe: ${porte}`);
  assert.equal(plugin.resolveId(pdfjs, '/x/casca-real/pdfjs-porte.mjs'), null);
  assert.equal(plugin.resolveId('./pdf.css', '/x/casca-real/src/pdf/pdfjs-loader.mjs'), null);
});

test('as páginas do pdf.js de verdade aceitam o ajuste', async () => {
  const pdfjs = await import(pathToFileURL(createRequire(import.meta.url).resolve('pdfjs-dist/legacy/build/pdf.mjs')).href);
  const texto = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\ntrailer<</Root 1 0 R>>';
  const carregamento = pdfjs.getDocument({data: new TextEncoder().encode(texto), verbosity: 0});
  const doc = await carregamento.promise;
  const crua = viewportForPage(await doc.getPage(1), 452, 0, 1).height;
  usarGradeDoChromium(doc, () => true);
  assert.equal(viewportForPage(await doc.getPage(1), 452, 0, 1).height, alturaNaGradeDoChromium(crua, 1));
  assert.notEqual(alturaNaGradeDoChromium(crua, 1), crua);
  await carregamento.destroy();
});
