// @ts-check
/* Gera as fixtures PNG minúsculas do comparador de capturas em
   app/fixtures-capturas/ (determinísticas, sem depender
   de ~/Library/Caches): mesmos pixels em qualquer SO; só a compressão
   PNG pode variar entre versões do zlib — os testes comparam pixels,
   nunca bytes.
   Uso: node scripts/gerar-fixtures-capturas.mjs [pasta-destino]
   Padrão 10x10: fundo 250,250,250, coluna x=0 e linha y=0 pretas.
   dif-b acrescenta um bloco preto 2x2 em (3,2),(4,2),(3,3),(4,3):
   4 pixels de 100 = 4,000%, bbox 3,2..4,3. */

import {mkdirSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {PNG} from 'pngjs';

const DIR_TAURI = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DESTINO_PADRAO = join(DIR_TAURI, 'fixtures-capturas');
const LARGURA = 10;
const ALTURA = 10;

/**
 * PNG base 10x10: fundo cinza-claro com primeira coluna/linha pretas.
 * @returns {InstanceType<typeof PNG>}
 */
function pngBase() {
  const img = new PNG({width: LARGURA, height: ALTURA});
  for (let y = 0; y < ALTURA; y++) {
    for (let x = 0; x < LARGURA; x++) {
      const pos = (y * LARGURA + x) * 4;
      const preto = x === 0 || y === 0;
      img.data[pos] = preto ? 0 : 250;
      img.data[pos + 1] = preto ? 0 : 250;
      img.data[pos + 2] = preto ? 0 : 250;
      img.data[pos + 3] = 255;
    }
  }
  return img;
}

/** @param {InstanceType<typeof PNG>} img @param {number} x @param {number} y */
function pintarPreto(img, x, y) {
  const pos = (y * img.width + x) * 4;
  img.data[pos] = 0;
  img.data[pos + 1] = 0;
  img.data[pos + 2] = 0;
  img.data[pos + 3] = 255;
}

/** @param {string} destino @param {InstanceType<typeof PNG>} img */
function escreverPng(destino, img) {
  writeFileSync(destino, PNG.sync.write(img));
  console.log(`${destino} ${img.width}x${img.height}`);
}

/** @param {string} destinoDir */
function principal(destinoDir) {
  mkdirSync(destinoDir, {recursive: true});
  const iguaisA = pngBase();
  const iguaisB = pngBase();
  const difA = pngBase();
  const difB = pngBase();
  pintarPreto(difB, 3, 2);
  pintarPreto(difB, 4, 2);
  pintarPreto(difB, 3, 3);
  pintarPreto(difB, 4, 3);
  const menor = new PNG({width: 5, height: 5});
  for (let i = 0; i < menor.data.length; i++) menor.data[i] = 255;
  escreverPng(join(destinoDir, 'iguais-a.png'), iguaisA);
  escreverPng(join(destinoDir, 'iguais-b.png'), iguaisB);
  escreverPng(join(destinoDir, 'dif-a.png'), difA);
  escreverPng(join(destinoDir, 'dif-b.png'), difB);
  escreverPng(join(destinoDir, 'tamanho-menor.png'), menor);
}

principal(process.argv[2] ?? DESTINO_PADRAO);
