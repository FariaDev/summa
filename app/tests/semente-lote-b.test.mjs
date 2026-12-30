// @ts-check
/* Lote B (divida-sementes-b): cada preset legado do módulo travado grava
   byte a byte o que o roteiro antigo gravava (fixture gerada do código
   antigo antes da migração, em tests/fixtures/sementes-lote-b/), com o
   mesmo sha256 da árvore normalizada (fixture × preset) e o mesmo hash
   entre presets que compartilham o mesmo dado (b11d23phone × exportwhere). */
import assert from 'node:assert/strict';
import {existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {normalizarCaminhoDeFixture} from './caminho-de-fixture.mjs';
import {
  INSTANTE_CONGELADO_MS, hashEstadoDados, montarEstadoTravado,
  definirTemaB11attachFiel, definirTemaB11attachPorte,
  definirTemaExportwhereFiel, definirTemaOpenimageFiel,
  prepararTemaR3parFiel, prepararTemaR3parPorte,
  presetB11attachFiel, presetB11attachPorte,
  presetB11d23phonePorte, presetB11d2d3Fiel,
  presetExportwhereFiel, presetExportwherePorte,
  presetOpenimageFiel, presetOpenimagePorte,
  presetR3parFiel, presetR3parPorte,
} from '../scripts/semente-estado-travado.mjs';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const FIXTURES = path.join(RAIZ, 'tests', 'fixtures', 'sementes-lote-b');
const FAKE = path.join(RAIZ, 'testes-fakes', 'fake-opencode.mjs');
const INICIO = 1797497820000;
const AGORA = '2026-12-17T12:00:00.000Z';
const SKIP = [/anexo-sintetico\/(aula-sintetica\.pdf|figura-sintetica\.png)$/, /(^|\/)saida\/figura-openimage\.png$/];

function fixture(slug) {
  return JSON.parse(readFileSync(path.join(FIXTURES, `${slug}.json`), 'utf8'));
}

function listarArquivos(raiz, rel = '') {
  const dirs = [];
  const arquivos = {};
  if (!existsSync(raiz)) return {dirs, arquivos};
  for (const ent of readdirSync(raiz, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
    const r = rel ? `${rel}/${ent.name}` : ent.name;
    const p = path.join(raiz, ent.name);
    if (ent.isDirectory()) {
      dirs.push(r);
      const sub = listarArquivos(p, r);
      dirs.push(...sub.dirs);
      Object.assign(arquivos, sub.arquivos);
    } else if (ent.isFile()) {
      if (SKIP.some((re) => re.test(r))) continue;
      arquivos[r] = readFileSync(p, 'utf8');
    }
  }
  return {dirs, arquivos};
}

function normalizar(texto, tokens) {
  let out = normalizarCaminhoDeFixture(texto, tokens);
  out = out.replace(/"label":"[^"]*"/g, '"label":"__ROTULO__"');
  out = out.replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z/g, '__AGORA__');
  out = out.replaceAll(String(INICIO), '__INICIO__');
  return out;
}

function snapshot(raiz, tokens) {
  const bruto = listarArquivos(raiz);
  const dirs = bruto.dirs.map((d) => normalizar(d, tokens)).sort();
  const arquivos = {};
  for (const [rel, conteudo] of Object.entries(bruto.arquivos)) {
    arquivos[normalizar(rel, tokens)] = normalizar(conteudo, tokens);
  }
  return {dirs, arquivos};
}

function hashSnapshot(snap) {
  const ordenado = {
    dirs: snap.dirs,
    arquivos: Object.fromEntries(Object.keys(snap.arquivos).sort().map((k) => [k, snap.arquivos[k]])),
  };
  return hashEstadoDados(ordenado);
}

function isoFake(base) {
  for (const d of ['', 'user-data', 'home', 'tmp', 'runtime', 'xdg-data', 'xdg-config']) {
    mkdirSync(path.join(base, d), {recursive: true});
  }
  return {
    base,
    userDataDir: path.join(base, 'user-data'),
    homeIso: path.join(base, 'home'),
    tmpDir: path.join(base, 'tmp'),
    runtimeDir: path.join(base, 'runtime'),
  };
}

function comRun(usar) {
  const runRoot = mkdtempSync(path.join(tmpdir(), 'lote-b-teste-'));
  try {
    return usar(runRoot);
  } finally {
    rmSync(runRoot, {recursive: true, force: true});
  }
}

function conferirPasso(actual, esperado, rotulo) {
  assert.deepEqual(actual, esperado, `${rotulo}: bytes/dirs divergem da fixture antiga`);
  assert.equal(hashSnapshot(actual), hashSnapshot(esperado), `${rotulo}: sha256 da árvore normalizada`);
}

function tokensBase(base, area) {
  const tokens = [[base, '__BASE__'], [RAIZ, '__REPO__']];
  if (area) tokens.push([area, '__AREA__']);
  return tokens;
}

test('capturar-153-b11attach: presetB11attachFiel + temas gravam a mesma árvore antiga', () => {
  comRun((runRoot) => {
    const base = path.join(runRoot, 'base');
    const iso = isoFake(base);
    const paths = presetB11attachFiel({...iso, opencodePath: FAKE, inicioSessao: INICIO, nomeAnexo: 'aula-sintetica.pdf'});
    const tokens = tokensBase(base);
    const esperado = fixture('capturar-153-b11attach').passos;
    conferirPasso(snapshot(base, tokens), esperado.seed, 'b11attach fiel seed');
    definirTemaB11attachFiel({runtimeDir: paths.runtime, inicioSessao: INICIO, tema: 'claro'});
    conferirPasso(snapshot(base, tokens), esperado['tema-claro'], 'b11attach fiel claro');
    definirTemaB11attachFiel({runtimeDir: paths.runtime, inicioSessao: INICIO, tema: 'escuro'});
    conferirPasso(snapshot(base, tokens), esperado['tema-escuro'], 'b11attach fiel escuro');
  });
});

test('provar-tauri-b11attach: presetB11attachPorte + temas gravam a mesma árvore antiga', () => {
  comRun((runRoot) => {
    const base = path.join(runRoot, 'base');
    const iso = isoFake(base);
    const paths = presetB11attachPorte({...iso, opencodePath: FAKE, inicioSessao: INICIO, nomeAnexo: 'aula-sintetica.pdf'});
    const tokens = tokensBase(base);
    const esperado = fixture('provar-tauri-b11attach').passos;
    conferirPasso(snapshot(base, tokens), esperado.seed, 'b11attach porte seed');
    definirTemaB11attachPorte({runtimeDir: paths.runtime, tema: 'claro'});
    conferirPasso(snapshot(base, tokens), esperado['tema-claro'], 'b11attach porte claro');
    definirTemaB11attachPorte({runtimeDir: paths.runtime, tema: 'escuro'});
    conferirPasso(snapshot(base, tokens), esperado['tema-escuro'], 'b11attach porte escuro');
  });
});

test('capturar-153-exportwhere: presetExportwhereFiel + temas gravam a mesma árvore antiga', () => {
  comRun((runRoot) => {
    const base = path.join(runRoot, 'base');
    const iso = isoFake(base);
    const paths = presetExportwhereFiel({...iso, opencodePath: FAKE, inicioSessao: INICIO});
    const tokens = tokensBase(base);
    const esperado = fixture('capturar-153-exportwhere').passos;
    conferirPasso(snapshot(base, tokens), esperado.seed, 'exportwhere fiel seed');
    definirTemaExportwhereFiel({runtimeDir: paths.runtime, inicioSessao: INICIO, tema: 'claro'});
    conferirPasso(snapshot(base, tokens), esperado['tema-claro'], 'exportwhere fiel claro');
    definirTemaExportwhereFiel({runtimeDir: paths.runtime, inicioSessao: INICIO, tema: 'escuro'});
    conferirPasso(snapshot(base, tokens), esperado['tema-escuro'], 'exportwhere fiel escuro');
  });
});

test('provar-tauri-exportwhere: presetExportwherePorte grava a mesma árvore antiga', () => {
  comRun((runRoot) => {
    const base = path.join(runRoot, 'base');
    const iso = isoFake(base);
    presetExportwherePorte({...iso, opencodePath: FAKE, inicioSessao: INICIO});
    conferirPasso(snapshot(base, tokensBase(base)), fixture('provar-tauri-exportwhere').passos.seed, 'exportwhere porte seed');
  });
});

test('capturar-153-openimage: presetOpenimageFiel + temas gravam a mesma árvore antiga', () => {
  comRun((runRoot) => {
    const base = path.join(runRoot, 'base');
    const iso = isoFake(base);
    const paths = presetOpenimageFiel({...iso, opencodePath: FAKE, inicioSessao: INICIO});
    const tokens = tokensBase(base);
    const esperado = fixture('capturar-153-openimage').passos;
    conferirPasso(snapshot(base, tokens), esperado.seed, 'openimage fiel seed');
    definirTemaOpenimageFiel({runtimeDir: paths.runtime, inicioSessao: INICIO, tema: 'claro'});
    conferirPasso(snapshot(base, tokens), esperado['tema-claro'], 'openimage fiel claro');
    definirTemaOpenimageFiel({runtimeDir: paths.runtime, inicioSessao: INICIO, tema: 'escuro'});
    conferirPasso(snapshot(base, tokens), esperado['tema-escuro'], 'openimage fiel escuro');
  });
});

test('provar-tauri-openimage: presetOpenimagePorte grava a mesma árvore antiga', () => {
  comRun((runRoot) => {
    const base = path.join(runRoot, 'base');
    const iso = isoFake(base);
    presetOpenimagePorte({...iso, opencodePath: FAKE, inicioSessao: INICIO});
    conferirPasso(snapshot(base, tokensBase(base)), fixture('provar-tauri-openimage').passos.seed, 'openimage porte seed');
  });
});

test('capturar-153-r3par: presetR3parFiel + temas gravam a mesma árvore antiga', () => {
  comRun((runRoot) => {
    const base = path.join(runRoot, 'base');
    const area = path.join(runRoot, 'area');
    mkdirSync(area, {recursive: true});
    const iso = isoFake(base);
    const paths = {...presetR3parFiel({...iso, opencodePath: FAKE, inicioSessao: INICIO, areaDestino: area}),
      importada: path.join(area, 'importada-sintetica')};
    const tokens = tokensBase(base, area);
    const esperado = fixture('capturar-153-r3par').passos;
    conferirPasso(snapshot(base, tokens), esperado.seed, 'r3par fiel seed');
    prepararTemaR3parFiel({runtimeDir: paths.runtime, destino: paths.destino, importada: paths.importada, inicioSessao: INICIO, tema: 'claro'});
    conferirPasso(snapshot(base, tokens), esperado['tema-claro'], 'r3par fiel claro');
    prepararTemaR3parFiel({runtimeDir: paths.runtime, destino: paths.destino, importada: paths.importada, inicioSessao: INICIO, tema: 'escuro'});
    conferirPasso(snapshot(base, tokens), esperado['tema-escuro'], 'r3par fiel escuro');
  });
});

test('provar-tauri-r3par: presetR3parPorte + temas gravam a mesma árvore antiga', () => {
  comRun((runRoot) => {
    const base = path.join(runRoot, 'base');
    const area = path.join(runRoot, 'area');
    mkdirSync(area, {recursive: true});
    const iso = isoFake(base);
    const paths = {...presetR3parPorte({...iso, opencodePath: FAKE, inicioSessao: INICIO, areaDestino: area}),
      importada: path.join(area, 'importada-sintetica')};
    const tokens = tokensBase(base, area);
    const esperado = fixture('provar-tauri-r3par').passos;
    conferirPasso(snapshot(base, tokens), esperado.seed, 'r3par porte seed');
    prepararTemaR3parPorte({runtimeDir: paths.runtime, destino: paths.destino, importada: paths.importada});
    conferirPasso(snapshot(base, tokens), esperado['tema-claro'], 'r3par porte claro');
    prepararTemaR3parPorte({runtimeDir: paths.runtime, destino: paths.destino, importada: paths.importada});
    conferirPasso(snapshot(base, tokens), esperado['tema-escuro'], 'r3par porte escuro');
  });
});

test('capturar-153-b11d2d3: presetB11d2d3Fiel grava a mesma árvore antiga', () => {
  comRun((runRoot) => {
    const runtime = path.join(runRoot, 'runtime');
    const homeIso = path.join(runRoot, 'home');
    const sessaoFixa = path.join(runtime, 'conversations', 'opencode-00000000-0000-4000-8000-000000000001.json');
    presetB11d2d3Fiel({
      runtime, homeIso, opencodePath: FAKE, tema: 'claro', agoraIso: AGORA,
      criarSessao: () => sessaoFixa,
    });
    const tokens = [[runtime, '__RUNTIME__'], [RAIZ, '__REPO__']];
    conferirPasso(snapshot(runtime, tokens), fixture('capturar-153-b11d2d3').passos.seed, 'b11d2d3 fiel seed');
  });
});

test('provar-tauri-b11d23phone: presetB11d23phonePorte grava a mesma árvore antiga e o mesmo hash do exportwhere', () => {
  comRun((runRoot) => {
    const base = path.join(runRoot, 'base');
    const iso = isoFake(base);
    presetB11d23phonePorte({...iso, opencodePath: FAKE, inicioSessao: INICIO});
    const actual = snapshot(base, tokensBase(base));
    conferirPasso(actual, fixture('provar-tauri-b11d23phone').passos.seed, 'b11d23phone porte seed');
    const baseExport = path.join(runRoot, 'base-export');
    const isoExport = isoFake(baseExport);
    presetExportwherePorte({...isoExport, opencodePath: FAKE, inicioSessao: INICIO});
    const outro = snapshot(baseExport, tokensBase(baseExport));
    assert.deepEqual(actual, outro, 'b11d23phone e exportwhere compartilham o mesmo preset/dado');
    assert.equal(hashSnapshot(actual), hashSnapshot(outro));
  });
});

test('presets de porte reutilizam os bytes de mesa-limpa (existing preset) e mudam com instante por parâmetro', () => {
  comRun((runRoot) => {
    const base = path.join(runRoot, 'base');
    const iso = isoFake(base);
    presetExportwherePorte({...iso, opencodePath: FAKE, inicioSessao: INICIO, instanteMs: INSTANTE_CONGELADO_MS});
    const reflexo = path.join(runRoot, 'reflexo');
    montarEstadoTravado('mesa-limpa', {lado: 'porte', raiz: reflexo, instanteMs: INSTANTE_CONGELADO_MS});
    for (const arquivo of ['review.json', 'review-schedule.json']) {
      assert.equal(
        readFileSync(path.join(base, 'runtime', 'estudo', arquivo), 'utf8'),
        readFileSync(path.join(reflexo, 'estudo', arquivo), 'utf8'),
        `${arquivo} igual ao preset mesa-limpa existente`,
      );
    }
    const outro = path.join(runRoot, 'outro');
    const isoOutro = isoFake(outro);
    const outroInstante = INSTANTE_CONGELADO_MS + 24 * 60 * 60 * 1000;
    presetExportwherePorte({...isoOutro, opencodePath: FAKE, inicioSessao: INICIO, instanteMs: outroInstante});
    assert.notEqual(
      readFileSync(path.join(base, 'runtime', 'estudo', 'review-schedule.json'), 'utf8'),
      readFileSync(path.join(outro, 'runtime', 'estudo', 'review-schedule.json'), 'utf8'),
      'instante por parâmetro muda a agenda',
    );
    const mesaPorte = JSON.parse(readFileSync(path.join(base, 'runtime', 'estado.json'), 'utf8'));
    const mesaReflexo = JSON.parse(readFileSync(path.join(reflexo, 'estado.json'), 'utf8'));
    assert.deepEqual(mesaPorte.studyPlan, mesaReflexo.studyPlan, 'plano limpo reutilizado');
  });
});
