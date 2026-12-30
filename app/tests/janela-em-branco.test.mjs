// @ts-check
/* Foto de janela em branco reprova no comparador de capturas, pelo caminho
   público (processo Node). Origem: Novidades em branco nos dois temas na
   recaptura de 19/12 em `ea239543`; o comparador media e saía 0. */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {PNG} from 'pngjs';

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'comparar-capturas.mjs');
const LARGURA = 1120;
const ALTURA = 800;
const ALTURA_BARRA = 16;

/**
 * Janela sintética: barra de título sempre desenhada e listras de "texto"
 * só até `linhasPintadas` (0 = WebView em branco sob a barra).
 * @param {{linhasPintadas: number, fundo: number}} opcoes @returns {Buffer}
 */
function criarJanelaPng({linhasPintadas, fundo}) {
  const png = new PNG({width: LARGURA, height: ALTURA});
  for (let i = 0; i < LARGURA * ALTURA; i++) {
    const y = Math.floor(i / LARGURA);
    const x = i % LARGURA;
    const naBarra = y < ALTURA_BARRA && x < 48;
    const noTexto = y >= ALTURA_BARRA && y < ALTURA_BARRA + linhasPintadas && y % 8 < 3;
    png.data.fill(naBarra || noTexto ? (x % 6 < 3 ? 255 - fundo : fundo) : fundo, i * 4, i * 4 + 3);
    png.data[i * 4 + 3] = 255;
  }
  return PNG.sync.write(png);
}

/**
 * @param {Buffer} fiel @param {Buffer} porte @param {{pastas?: boolean}} [opcoes]
 * @returns {{status: number|null, stdout: string, stderr: string}}
 */
function comparar(fiel, porte, {pastas = false} = {}) {
  const base = mkdtempSync(join(tmpdir(), 'summa-janela-branca-'));
  try {
    const hash = 'a'.repeat(64);
    const estado = join(base, 'estado.json');
    writeFileSync(estado, JSON.stringify({
      estado: 'plano-congelado', hashDeclarado: hash, hashFiel: hash, hashPorte: hash, valido: true,
    }));
    const caminhos = ['fiel', 'porte'].map((lado) => join(base, lado));
    caminhos.forEach((pasta, i) => {
      mkdirSync(pasta);
      writeFileSync(join(pasta, 'janela.png'), i === 0 ? fiel : porte);
    });
    const alvos = pastas ? caminhos : caminhos.map((pasta) => join(pasta, 'janela.png'));
    const filho = spawnSync(process.execPath, [SCRIPT, ...alvos, '--estado', estado], {encoding: 'utf8'});
    return {status: filho.status, stdout: filho.stdout, stderr: filho.stderr};
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

const CHEIA = ALTURA - ALTURA_BARRA;

for (const [tema, fundo] of /** @type {[string, number][]} */ ([['claro', 247], ['escuro', 22]])) {
  test(`porte em branco sob a barra de título reprova (${tema})`, () => {
    const r = comparar(criarJanelaPng({linhasPintadas: CHEIA, fundo}), criarJanelaPng({linhasPintadas: 0, fundo}));
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, /^ERRO_JANELA_EM_BRANCO: porte .*janela\.png/);
    assert.equal(r.stdout, '', 'par em branco não gera percentual');
  });
}

test('modo pastas também reprova a janela em branco', () => {
  const r = comparar(criarJanelaPng({linhasPintadas: CHEIA, fundo: 247}),
    criarJanelaPng({linhasPintadas: 0, fundo: 247}), {pastas: true});
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /^ERRO_JANELA_EM_BRANCO: porte /);
});

test('1.5.3 em branco também invalida o par', () => {
  const r = comparar(criarJanelaPng({linhasPintadas: 0, fundo: 247}), criarJanelaPng({linhasPintadas: CHEIA, fundo: 247}));
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /^ERRO_JANELA_EM_BRANCO: fiel /);
});

test('janela pintada com diferença real continua medida, sem virar "em branco"', () => {
  const r = comparar(criarJanelaPng({linhasPintadas: CHEIA, fundo: 247}),
    criarJanelaPng({linhasPintadas: Math.round(CHEIA * 0.7), fundo: 247}));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /diferentes=[1-9]/);
});

for (const [tema, fundo] of /** @type {[string, number][]} */ ([['claro', 247], ['escuro', 22]])) {
  test(`os dois lados em branco reprovam, mesmo idênticos (${tema})`, () => {
    const branca = criarJanelaPng({linhasPintadas: 0, fundo});
    const r = comparar(branca, branca);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, /^ERRO_JANELA_EM_BRANCO: ambos /);
    assert.equal(r.stdout, '', 'par em branco não gera percentual');
  });
}

test('tela legítima pouco preenchida (10% dos blocos, como o Caderno vazio) não vira "em branco"', () => {
  const vazia = criarJanelaPng({linhasPintadas: Math.round(ALTURA * 0.1), fundo: 247});
  const r = comparar(vazia, vazia);
  assert.equal(r.status, 0, r.stderr);
});
