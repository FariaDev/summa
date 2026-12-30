// @ts-check
/* Lote E (divida-sementes-e): o preset do roteiro fiel de rótulos OpenCode
   grava byte a byte a mesma árvore que o código antigo (fixture gerada do
   HEAD 61cfde5e antes da mudança), com o mesmo sha256 da árvore
   normalizada (fixture × preset). */
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {hashEstadoDados, presetOpencodeRotulosFiel} from '../scripts/semente-estado-travado.mjs';
import {normalizarCaminhoDeFixture} from './caminho-de-fixture.mjs';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const FIXTURE = JSON.parse(readFileSync(path.join(RAIZ, 'tests', 'fixtures', 'semente-estado-travado-e.json'), 'utf8'));

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'divida-sementes-e-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

function listar(raiz, rel = '') {
  const dirs = [];
  const arquivos = {};
  for (const entrada of readdirSync(raiz, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
    const item = rel ? `${rel}/${entrada.name}` : entrada.name;
    const abs = path.join(raiz, entrada.name);
    if (entrada.isDirectory()) {
      dirs.push(item);
      const sub = listar(abs, item);
      dirs.push(...sub.dirs);
      Object.assign(arquivos, sub.arquivos);
    } else if (entrada.isFile()) {
      arquivos[item] = readFileSync(abs, 'utf8');
    }
  }
  return {dirs, arquivos};
}

/* Caminho com `\\` (JSON no Windows) também vira marca + `/`: o
   `split(valor)` cru só casava o caminho posix. CI 50054627757 (Windows). */
function normalizar(texto, tokens) {
  return normalizarCaminhoDeFixture(texto, tokens);
}

function snapshot(raiz, tokens) {
  const bruto = listar(raiz);
  const dirs = bruto.dirs.map((d) => normalizar(d, tokens)).sort();
  const arquivos = {};
  for (const chave of Object.keys(bruto.arquivos).sort()) {
    arquivos[normalizar(chave, tokens)] = normalizar(bruto.arquivos[chave], tokens);
  }
  return {dirs, arquivos};
}

function hashSnapshot(snap) {
  return hashEstadoDados({
    dirs: snap.dirs,
    arquivos: Object.fromEntries(Object.keys(snap.arquivos).sort().map((k) => [k, snap.arquivos[k]])),
  });
}

function stubConversas(entrada) {
  /** @type {Record<string, any> | null} */
  let recebido = null;
  const criarSessao = (opcoes) => {
    recebido = opcoes;
    const dir = path.join(opcoes.runtime, 'conversations');
    mkdirSync(dir, {recursive: true});
    const arquivo = path.join(dir, `${opcoes.engine}-${entrada.idSessao}.json`);
    writeFileSync(arquivo, JSON.stringify({
      schemaVersion: 1, engine: opcoes.engine, id: entrada.idSessao,
      nativeSessionId: null, nativeEstablished: false, courseId: opcoes.courseId,
      started: entrada.inicioMs, preview: '',
    }));
    return arquivo;
  };
  return {criarSessao, recebido: () => recebido};
}

test('presetOpencodeRotulosFiel: grava byte a byte a fixture antiga e o mesmo sha256', () => {
  comBase((base) => {
    const runtime = path.join(base, 'runtime153');
    const fake = path.join(base, 'ref153', 'tests', 'fake-opencode.mjs');
    mkdirSync(path.dirname(fake), {recursive: true});
    writeFileSync(fake, '// fake fixture\n');
    const stub = stubConversas(FIXTURE.entrada);
    const sessao = presetOpencodeRotulosFiel({runtime, opencodePath: fake, criarSessao: stub.criarSessao});
    assert.equal(sessao, path.join(runtime, 'conversations', `opencode-${FIXTURE.entrada.idSessao}.json`));
    assert.deepEqual(stub.recebido(), {runtime, courseId: 'curso-rotulos-fiel', engine: 'opencode'});
    const tokens = [[runtime, '<RUNTIME>'], [fake, '<FAKE>'], [base, '<BASE>']];
    const obtido = snapshot(runtime, tokens);
    assert.deepEqual(obtido.dirs, FIXTURE.dirs, 'diretórios byte a byte');
    assert.deepEqual(obtido.arquivos, FIXTURE.arquivos, 'arquivos byte a byte');
    assert.equal(hashSnapshot(obtido), hashSnapshot({dirs: FIXTURE.dirs, arquivos: FIXTURE.arquivos}),
      'mesmo sha256 da árvore normalizada (fixture antiga × preset novo)');
  });
});

test('presetOpencodeRotulosFiel: opções inválidas falham nomeando recebido e esperado', () => {
  assert.throws(() => presetOpencodeRotulosFiel(/** @type {any} */ (null)),
    /presetOpencodeRotulosFiel: opções=null; esperado objeto com runtime, opencodePath, criarSessao/);
  assert.throws(() => presetOpencodeRotulosFiel({runtime: '', opencodePath: '/x', criarSessao: () => ''}),
    /presetOpencodeRotulosFiel: runtime=""; esperado caminho não vazio/);
  assert.throws(() => presetOpencodeRotulosFiel({runtime: '/tmp/x', opencodePath: '/x', criarSessao: 'nao-funcao'}),
    /presetOpencodeRotulosFiel: criarSessao="nao-funcao"; esperado função que cria a conversa nativa/);
});
