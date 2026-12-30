// @ts-check
/* Relógio fixo dos presets: o mesmo instante congelado do módulo em duas
   execuções grava o mesmo dado byte a byte (nota Markdown, pdf-escala,
   MediaBox n.37 e revisão B7a). Fixtures em pasta temporária: nada toca
   dado real. */
import assert from 'node:assert/strict';
import {mkdtempSync, readdirSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  INSTANTE_CONGELADO_MS, montarEstadoTravado, semearRuntimeMediaboxN37,
  semearRuntimeNotaMarkdown, semearRuntimePdfEscala,
} from '../scripts/semente-estado-travado.mjs';

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'semente-relogio-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

function fotografia(raiz) {
  const arquivos = {};
  const visitar = (dir, rel) => {
    for (const entrada of readdirSync(dir, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
      const abs = path.join(dir, entrada.name);
      const item = rel ? `${rel}/${entrada.name}` : entrada.name;
      if (entrada.isDirectory()) visitar(abs, item);
      else if (entrada.isFile()) arquivos[item] = readFileSync(abs).toString('base64');
    }
  };
  visitar(raiz, '');
  return arquivos;
}

test('presets de nota, pdf-escala e MediaBox n.37: mesmo instante congelado em duas execuções dá bytes iguais', () => {
  /** @type {[string, (raiz: string) => void][]} */
  const casos = [
    ['nota-markdown', (raiz) => { semearRuntimeNotaMarkdown({raiz, tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS}); }],
    ['pdf-escala', (raiz) => { semearRuntimePdfEscala(raiz, INSTANTE_CONGELADO_MS); }],
    ['mediabox-n37', (raiz) => { semearRuntimeMediaboxN37(raiz, INSTANTE_CONGELADO_MS); }],
  ];
  for (const [nome, semear] of casos) {
    comBase((base) => {
      const raiz = path.join(base, 'runtime');
      rmSync(raiz, {recursive: true, force: true});
      semear(raiz);
      const primeira = fotografia(raiz);
      assert.ok(Object.keys(primeira).length > 0, `${nome}: primeira execução deveria gravar arquivos`);
      rmSync(raiz, {recursive: true, force: true});
      semear(raiz);
      const segunda = fotografia(raiz);
      assert.deepEqual(segunda, primeira, `${nome}: dado gravado divergiu entre duas execuções com o mesmo instante`);
    });
  }
});

test('presets sem instante explícito usam INSTANTE_CONGELADO_MS (mesmos bytes do instante passado)', () => {
  /** @type {[string, (raiz: string, instanteMs?: number) => void][]} */
  const casos = [
    ['nota-markdown', (raiz, instanteMs) => { semearRuntimeNotaMarkdown({raiz, tema: 'claro', instanteMs}); }],
    ['pdf-escala', (raiz, instanteMs) => { semearRuntimePdfEscala(raiz, instanteMs); }],
    ['mediabox-n37', (raiz, instanteMs) => { semearRuntimeMediaboxN37(raiz, instanteMs); }],
  ];
  for (const [nome, semear] of casos) {
    comBase((base) => {
      const raiz = path.join(base, 'runtime');
      rmSync(raiz, {recursive: true, force: true});
      semear(raiz, INSTANTE_CONGELADO_MS);
      const comInstante = fotografia(raiz);
      rmSync(raiz, {recursive: true, force: true});
      semear(raiz);
      const semInstante = fotografia(raiz);
      assert.deepEqual(semInstante, comInstante, `${nome}: default deveria ser o instante congelado do módulo`);
    });
  }
});

test('revisao-b7a (fiel e porte): mesmo instante congelado em duas execuções dá os mesmos bytes e hash', () => {
  for (const lado of ['fiel', 'porte']) {
    comBase((base) => {
      const raiz = path.join(base, 'runtime');
      const opcoes = {lado, raiz, tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS};
      rmSync(raiz, {recursive: true, force: true});
      const primeiro = montarEstadoTravado('revisao-b7a', opcoes);
      const primeiraFoto = fotografia(raiz);
      rmSync(raiz, {recursive: true, force: true});
      const segundo = montarEstadoTravado('revisao-b7a', opcoes);
      const segundaFoto = fotografia(raiz);
      assert.deepEqual(segundaFoto, primeiraFoto, `${lado}: dado gravado divergiu entre duas execuções com o mesmo instante`);
      assert.equal(segundo.hash, primeiro.hash, `${lado}: hash divergiu entre duas execuções`);
    });
  }
});
