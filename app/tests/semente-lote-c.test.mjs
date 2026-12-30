// @ts-check
/* Lote C (divida-sementes-c): cada preset legado do módulo travado grava
   byte a byte o que o roteiro antigo gravava (fixture gerada do código
   antigo antes da migração, em tests/fixtures/sementes-lote-c/), com o
   mesmo sha256 da árvore normalizada (fixture × preset), instantes só por
   parâmetro e o mesmo dado compartilhado entre os lados do par. */
import assert from 'node:assert/strict';
import {existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {normalizarCaminhoDeFixture} from './caminho-de-fixture.mjs';
import {
  hashEstadoDados, conferirEstadoTravado,
  presetB11followFiel, presetB11followPorte,
  presetB11f14Fiel, presetB11f15Fiel, presetB11f16Fiel, presetB11f19Fiel,
  presetB11pendFiel, presetB11pendPorte,
  presetB11r2Fiel, presetB11r2Porte,
  escreverSementeServidorB11follow,
} from '../scripts/semente-estado-travado.mjs';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const FIXTURES = path.join(RAIZ, 'tests', 'fixtures', 'sementes-lote-c');
const FAKE = path.join(RAIZ, 'testes-fakes', 'fake-opencode.mjs');
const INICIO = 1797497820000;
const T1 = 1780000000000;
const T2 = 1780086400000;
const PNG_B64 = 'cG5nLXNpbnRldGljb3M=';

function fixture(slug) {
  return JSON.parse(readFileSync(path.join(FIXTURES, `${slug}.json`), 'utf8'));
}

function criarStubConversations() {
  let n = 0;
  return {
    /** @param {{runtime: string, courseId: string, engine: string}} opcoes */
    createNativeConversation({runtime, courseId, engine}) {
      n += 1;
      const id = `00000000-0000-4000-8000-00000000000${n}`;
      const dir = path.join(runtime, 'conversations');
      mkdirSync(dir, {recursive: true});
      const file = path.join(dir, `${engine}-${id}.json`);
      writeFileSync(file, JSON.stringify({
        schemaVersion: 1, engine, id, nativeSessionId: null, nativeEstablished: false,
        courseId, started: INICIO, preview: '',
      }));
      return file;
    },
  };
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
      arquivos[r] = readFileSync(p, 'utf8');
    }
  }
  return {dirs, arquivos};
}

function normalizar(texto, tokens) {
  let out = normalizarCaminhoDeFixture(texto, tokens);
  /* Chave do chat-library é caminho RELATIVO nativo (fiel
     `chat-library.cjs:16`, `path.relative`): no Windows sai
     `conversations\\opencode-…` (JSON dentro de JSON), sem raiz para o
     auxiliar ancorar. CI 50035473478 (b11r2 no Windows). */
  out = out.replace(/conversations\\+(?=opencode-)/g, 'conversations/');
  out = out.replaceAll(String(INICIO), '__INICIO__');
  out = out.replaceAll(String(T1), '__T1__');
  out = out.replaceAll(String(T2), '__T2__');
  out = out.replace(/[0-9a-f]{40}/g, '__CHAVE__');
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

function comRun(usar) {
  const runRoot = mkdtempSync(path.join(tmpdir(), 'lote-c-teste-'));
  try {
    return usar(runRoot);
  } finally {
    rmSync(runRoot, {recursive: true, force: true});
  }
}

function tokensBase(base) {
  return [[base, '__BASE__'], [RAIZ, '__REPO__']];
}

function conferir(actual, esperado, rotulo) {
  assert.deepEqual(actual, esperado, `${rotulo}: bytes/dirs divergem da fixture antiga`);
  assert.equal(hashSnapshot(actual), hashSnapshot(esperado), `${rotulo}: sha256 da árvore normalizada`);
}

function prepararPack(runRoot) {
  const pack = path.join(runRoot, 'pack938');
  mkdirSync(path.join(pack, 'sub'), {recursive: true});
  writeFileSync(path.join(pack, 'pack.json'), '{"pack":"sintetico"}\n');
  writeFileSync(path.join(pack, 'sub', 'a.js'), 'console.log(1);\n');
  return pack;
}

test('capturar-153-b11f14/b11f16/b11f19: presets fieis gravam a mesma árvore antiga nos dois temas', () => {
  for (const [slug, preset, bounds] of [
    ['capturar-153-b11f14', presetB11f14Fiel, 'pack'],
    ['capturar-153-b11f16', presetB11f16Fiel, 'comum'],
    ['capturar-153-b11f19', presetB11f19Fiel, 'comum'],
  ]) {
    for (const tema of ['claro', 'escuro']) {
      comRun((runRoot) => {
        const base = path.join(runRoot, 'base');
        const stub = criarStubConversations();
        const args = {
          runtime: path.join(base, 'runtime'), homeIso: path.join(base, 'home'), tema,
          opencodePath: FAKE, criarSessao: (/** @type {any} */ o) => stub.createNativeConversation(o),
          ...(bounds === 'pack' ? {pack938: prepararPack(runRoot)} : {}),
        };
        preset(args);
        conferir(snapshot(base, tokensBase(base)), fixture(slug).passos[tema], `${slug} ${tema}`);
      });
    }
  }
});

test('capturar-153-b11f15: preset fiel grava o mesmo estado.json e desk.json antigos', () => {
  for (const tema of ['claro', 'escuro']) {
    comRun((runRoot) => {
      const base = path.join(runRoot, 'base');
      const runtime = path.join(base, 'runtime');
      mkdirSync(runtime, {recursive: true});
      presetB11f15Fiel({runtime, tema, pdfPath: path.join(runtime, 'curso-b1', 'livro-outline.pdf')});
      conferir(snapshot(base, tokensBase(base)), fixture('capturar-153-b11f15').passos[tema], `b11f15 ${tema}`);
      assert.equal(readFileSync(path.join(runtime, 'estado.json'), 'utf8'), readFileSync(path.join(runtime, 'desk.json'), 'utf8'));
    });
  }
});

test('capturar-153-b11follow: preset fiel cobre nota, histórico, fim do dia e a semente do servidor', () => {
  for (const [passo, tema, fluxo] of [
    ['fiel-nota-claro', 'claro', 'nota'],
    ['fiel-nota-escuro', 'escuro', 'nota'],
    ['fiel-historico-claro', 'claro', 'historico'],
    ['fiel-fimdia-claro', 'claro', 'fimdia'],
  ]) {
    comRun((runRoot) => {
      const base = path.join(runRoot, 'base');
      const stub = criarStubConversations();
      presetB11followFiel({
        runtime: path.join(base, 'runtime'), homeIso: path.join(base, 'home'), tema, opencodePath: FAKE,
        fluxo, pngBase64: PNG_B64, instanteMs: T1,
        criarSessao: (/** @type {any} */ o) => stub.createNativeConversation(o),
      });
      conferir(snapshot(base, tokensBase(base)), fixture('capturar-153-b11follow').passos[passo], `b11follow ${passo}`);
    });
  }
  comRun((runRoot) => {
    const base = path.join(runRoot, 'base');
    mkdirSync(base, {recursive: true});
    escreverSementeServidorB11follow(path.join(base, 'fake-seed-historico.json'), {
      sessaoId: 'ses_b11follow01', instanteMs: T1, pngBase64: PNG_B64,
    });
    conferir(snapshot(base, tokensBase(base)), fixture('capturar-153-b11follow').passos['servidor-historico'], 'b11follow servidor');
  });
});

test('provar-tauri-b11follow: preset porte cobre fimpar, notapar, notaguard e histpar', () => {
  for (const [passo, tema, modo] of [
    ['fimpar-claro', 'claro', 'fimpar'],
    ['notapar-claro', 'claro', 'notapar'],
    ['notaguard-escuro', 'escuro', 'notaguard'],
    ['histpar-claro', 'claro', 'histpar'],
  ]) {
    comRun((runRoot) => {
      const base = path.join(runRoot, 'base');
      mkdirSync(base, {recursive: true});
      const saida = presetB11followPorte({
        base, runtime: path.join(base, 'casca'), tema, opencodePath: FAKE, modo, instanteMs: T1,
        pngBase64: modo === 'histpar' ? PNG_B64 : '',
      });
      assert.equal(saida.caminhoSeed, modo === 'histpar' ? path.join(base, 'fake-seed.json') : '');
      conferir(snapshot(base, tokensBase(base)), fixture('provar-tauri-b11follow').passos[passo], `b11follow porte ${modo}`);
    });
  }
});

test('b11follow: notaguard e notapar gravam a mesma árvore e o mesmo hash; fiel e porte compartilham o dado', () => {
  comRun((runRoot) => {
    const a = path.join(runRoot, 'a');
    const b = path.join(runRoot, 'b');
    mkdirSync(a, {recursive: true});
    mkdirSync(b, {recursive: true});
    presetB11followPorte({base: a, runtime: path.join(a, 'casca'), tema: 'claro', opencodePath: FAKE, modo: 'notapar', instanteMs: T1, pngBase64: ''});
    presetB11followPorte({base: b, runtime: path.join(b, 'casca'), tema: 'claro', opencodePath: FAKE, modo: 'notaguard', instanteMs: T1, pngBase64: ''});
    const da = snapshot(a, tokensBase(a));
    const db = snapshot(b, tokensBase(b));
    assert.deepEqual(da, db);
    assert.equal(hashSnapshot(da), hashSnapshot(db));
  });
  comRun((runRoot) => {
    const baseFiel = path.join(runRoot, 'fiel');
    const basePorte = path.join(runRoot, 'porte');
    mkdirSync(baseFiel, {recursive: true});
    mkdirSync(basePorte, {recursive: true});
    const stub = criarStubConversations();
    presetB11followFiel({
      runtime: path.join(baseFiel, 'runtime'), homeIso: path.join(baseFiel, 'home'), tema: 'claro', opencodePath: FAKE,
      fluxo: 'historico', pngBase64: PNG_B64, instanteMs: T1,
      criarSessao: (/** @type {any} */ o) => stub.createNativeConversation(o),
    });
    escreverSementeServidorB11follow(path.join(baseFiel, 'servidor.json'), {sessaoId: 'ses_b11follow01', instanteMs: T1, pngBase64: PNG_B64});
    presetB11followPorte({
      base: basePorte, runtime: path.join(basePorte, 'casca'), tema: 'claro', opencodePath: FAKE, modo: 'histpar', instanteMs: T1, pngBase64: PNG_B64,
    });
    const fiel = JSON.parse(readFileSync(path.join(baseFiel, 'servidor.json'), 'utf8')).sessions.ses_b11follow01.messages;
    const porte = JSON.parse(readFileSync(path.join(basePorte, 'fake-seed.json'), 'utf8')).sessions.ses_local_1.messages;
    assert.deepEqual(fiel, porte, 'mensagens do servidor fake idênticas nos dois lados');
  });
});

test('b11follow fimpar/histpar: a projeção de dados dos dois lados dá o mesmo hash', () => {
  for (const [fluxo, modo] of [['fimdia', 'fimpar'], ['historico', 'histpar']]) {
    comRun((runRoot) => {
      const baseFiel = path.join(runRoot, 'fiel');
      const basePorte = path.join(runRoot, 'porte');
      const stub = criarStubConversations();
      presetB11followFiel({
        runtime: path.join(baseFiel, 'runtime'), homeIso: path.join(baseFiel, 'home'), tema: 'claro', opencodePath: FAKE,
        fluxo, pngBase64: PNG_B64, instanteMs: T1,
        criarSessao: (/** @type {any} */ o) => stub.createNativeConversation(o),
      });
      presetB11followPorte({
        base: basePorte, runtime: path.join(basePorte, 'casca'), tema: 'claro', opencodePath: FAKE, modo, instanteMs: T1, pngBase64: PNG_B64,
      });
      /* O preset legado do porte preserva byte a byte a árvore antiga (só
         estudo/tutor-sessoes.json); a projeção lê a loja atual conversations/,
         então aqui o teste grava o descritor equivalente ao da fiel para
         comparar o mesmo dado lógico nos dois lados. */
      const dirConversasFiel = path.join(baseFiel, 'runtime', 'conversations');
      const dirConversasPorte = path.join(basePorte, 'casca', 'conversations');
      mkdirSync(dirConversasPorte, {recursive: true});
      for (const nome of readdirSync(dirConversasFiel)) {
        writeFileSync(path.join(dirConversasPorte, nome), readFileSync(path.join(dirConversasFiel, nome)));
      }
      const hf = conferirEstadoTravado({nome: 'mesa-limpa', lado: 'fiel', raiz: path.join(baseFiel, 'runtime'), hashDeclarado: 'x'}).hash;
      const hp = conferirEstadoTravado({nome: 'mesa-limpa', lado: 'porte', raiz: path.join(basePorte, 'casca'), hashDeclarado: 'x'}).hash;
      assert.equal(hf, hp, `b11follow ${modo}: hash da projeção fiel x porte`);
    });
  }
});

test('capturar-153-b11pend: preset fiel grava a mesma árvore antiga com e sem diálogo nos dois temas', () => {
  for (const [passo, tema, dialogo] of [
    ['sem-dialogo-claro', 'claro', false],
    ['sem-dialogo-escuro', 'escuro', false],
    ['dialogo-claro', 'claro', true],
    ['dialogo-escuro', 'escuro', true],
  ]) {
    comRun((runRoot) => {
      const base = path.join(runRoot, 'base');
      const stub = criarStubConversations();
      presetB11pendFiel({
        runtime: path.join(base, 'runtime'), homeIso: path.join(base, 'home'), vault: path.join(base, 'vault-sintetico'),
        base, tema, opencodePath: FAKE, dialogo, instanteMs: T1,
        criarSessao: (/** @type {any} */ o) => stub.createNativeConversation(o),
      });
      conferir(snapshot(base, tokensBase(base)), fixture('capturar-153-b11pend').passos[passo], `b11pend ${passo}`);
    });
  }
});

test('provar-tauri-b11pend e provar-tauri-b11r2: presets porte gravam a mesma árvore antiga', () => {
  for (const tema of ['claro', 'escuro']) {
    comRun((runRoot) => {
      const base = path.join(runRoot, 'base');
      presetB11pendPorte({runtime: path.join(base, 'casca'), tema, opencodePath: FAKE, instanteMs: T1, instante2Ms: T2});
      conferir(snapshot(base, tokensBase(base)), fixture('provar-tauri-b11pend').passos[tema], `b11pend porte ${tema}`);
    });
    comRun((runRoot) => {
      const base = path.join(runRoot, 'base');
      presetB11r2Porte({runtime: path.join(base, 'casca'), tema, opencodePath: FAKE, instanteMs: T1, instante2Ms: T2});
      conferir(snapshot(base, tokensBase(base)), fixture('provar-tauri-b11r2').passos[tema], `b11r2 porte ${tema}`);
    });
  }
});

test('capturar-153-b11r2: preset fiel grava a mesma árvore antiga (claro e escuro)', () => {
  for (const tema of ['claro', 'escuro']) {
    comRun((runRoot) => {
      const base = path.join(runRoot, 'base');
      const stub = criarStubConversations();
      presetB11r2Fiel({
        runtime: path.join(base, 'runtime'), homeIso: path.join(base, 'home'), tema, opencodePath: FAKE,
        instanteMs: T1, instante2Ms: T2,
        criarSessao: (/** @type {any} */ o) => stub.createNativeConversation(o),
      });
      conferir(snapshot(base, tokensBase(base)), fixture('capturar-153-b11r2').passos[tema], `b11r2 fiel ${tema}`);
    });
  }
});

test('instantes entram por parâmetro e mudam o estado gravado (sem Date.now no módulo)', () => {
  comRun((runRoot) => {
    const base = path.join(runRoot, 'base');
    const stub = criarStubConversations();
    const instante = T1 + 24 * 60 * 60 * 1000;
    presetB11followFiel({
      runtime: path.join(base, 'runtime'), homeIso: path.join(base, 'home'), tema: 'claro', opencodePath: FAKE,
      fluxo: 'historico', pngBase64: PNG_B64, instanteMs: instante,
      criarSessao: (/** @type {any} */ o) => stub.createNativeConversation(o),
    });
    const atual = snapshot(base, tokensBase(base));
    assert.notEqual(hashSnapshot(atual), hashSnapshot(fixture('capturar-153-b11follow').passos['fiel-historico-claro']));
    const desk = JSON.parse(readFileSync(path.join(base, 'runtime', 'desk.json'), 'utf8'));
    assert.equal(desk.courseStates['curso-b1'].sessions[0].started, instante);
  });
  comRun((runRoot) => {
    const base = path.join(runRoot, 'base');
    presetB11r2Porte({runtime: path.join(base, 'casca'), tema: 'claro', opencodePath: FAKE, instanteMs: T1, instante2Ms: T2 + 1000});
    const atual = snapshot(base, tokensBase(base));
    assert.notEqual(hashSnapshot(atual), hashSnapshot(fixture('provar-tauri-b11r2').passos.claro));
    const tutor = JSON.parse(readFileSync(path.join(base, 'casca', 'estudo', 'tutor-sessoes.json'), 'utf8'));
    assert.equal(tutor.sessions[1].started, T2 + 1000);
  });
  comRun((runRoot) => {
    const base = path.join(runRoot, 'base');
    const stub = criarStubConversations();
    const baseArgs = {
      runtime: path.join(base, 'runtime'), homeIso: path.join(base, 'home'), vault: path.join(base, 'vault-sintetico'),
      base, tema: 'claro', opencodePath: FAKE, dialogo: false,
      criarSessao: (/** @type {any} */ o) => stub.createNativeConversation(o),
    };
    presetB11pendFiel({...baseArgs, instanteMs: T1});
    const a = snapshot(base, tokensBase(base));
    rmSync(base, {recursive: true, force: true});
    const stub2 = criarStubConversations();
    presetB11pendFiel({...baseArgs, instanteMs: T1 + 1000, criarSessao: (/** @type {any} */ o) => stub2.createNativeConversation(o)});
    const b = snapshot(base, tokensBase(base));
    assert.notEqual(hashSnapshot(a), hashSnapshot(b));
  });
});

test('b11pend e b11r2 porte compartilham o mesmo tutor-sessoes.json e o follow fiel/porte o mesmo cartão de nota', () => {
  comRun((runRoot) => {
    const pend = path.join(runRoot, 'pend');
    const r2 = path.join(runRoot, 'r2');
    presetB11pendPorte({runtime: path.join(pend, 'casca'), tema: 'claro', opencodePath: FAKE, instanteMs: T1, instante2Ms: T2});
    presetB11r2Porte({runtime: path.join(r2, 'casca'), tema: 'claro', opencodePath: FAKE, instanteMs: T1, instante2Ms: T2});
    const a = readFileSync(path.join(pend, 'casca', 'estudo', 'tutor-sessoes.json'), 'utf8');
    const b = readFileSync(path.join(r2, 'casca', 'estudo', 'tutor-sessoes.json'), 'utf8');
    assert.equal(a, b);
  });
  comRun((runRoot) => {
    const baseFiel = path.join(runRoot, 'fiel');
    const basePorte = path.join(runRoot, 'porte');
    mkdirSync(baseFiel, {recursive: true});
    mkdirSync(basePorte, {recursive: true});
    const stub = criarStubConversations();
    presetB11followFiel({
      runtime: path.join(baseFiel, 'runtime'), homeIso: path.join(baseFiel, 'home'), tema: 'claro', opencodePath: FAKE,
      fluxo: 'nota', pngBase64: PNG_B64, instanteMs: T1,
      criarSessao: (/** @type {any} */ o) => stub.createNativeConversation(o),
    });
    presetB11followPorte({base: basePorte, runtime: path.join(basePorte, 'casca'), tema: 'claro', opencodePath: FAKE, modo: 'notapar', instanteMs: T1, pngBase64: ''});
    const dirCartoes = path.join(baseFiel, 'runtime', 'cards');
    const arquivo = path.join(dirCartoes, readdirSync(dirCartoes)[0]);
    const cartaoFiel = JSON.parse(readFileSync(arquivo, 'utf8')).cards[0];
    const cartaoPorte = JSON.parse(readFileSync(path.join(basePorte, 'casca', 'estudo', 'cards.json'), 'utf8')).sessions[Object.keys(JSON.parse(readFileSync(path.join(basePorte, 'casca', 'estudo', 'cards.json'), 'utf8')).sessions)[0]].cards[0];
    for (const campo of ['schemaVersion', 'id', 'kind', 'createdAt', 'state', 'answer', 'title', 'content']) {
      assert.deepEqual(cartaoFiel[campo], cartaoPorte[campo], `cartão campo ${campo}`);
    }
  });
});
