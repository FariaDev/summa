// @ts-check
/* Prova de paridade visível entre a fiel 1.5.3 (`desk/ggb-cache.cjs`, cópia
   byte a byte em testes-fakes/fiel-1.5.3/ggb-cache.cjs) e o porte
   (`casca-real/ggb-cache.mjs` + regra Rust espelhada no fake em disco) para
   ids com `:`, pontos, espaços, nome de dispositivo, separadores e acentos.
   Cada id roda num processo filho isolado (no Windows `con`/ADS podem
   bloquear ou escrever no console) e emite uma linha JSON com o resultado
   visível: grava, relê o mesmo valor, onde os arquivos ficaram e o log.
   O teste afirma igualdade de gravação/leitura/valor e de arquivos criados
   por plataforma; só a fuga do diretório `<casca>/ggb` fica recusada no porte. */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {CacheGgbRustDiscoFake} from '../testes-fakes/fake-ggb-cache.mjs';

const AQUI = fileURLToPath(import.meta.url);
const RAIZ = path.dirname(path.dirname(AQUI));
const FIXTURE = path.join(RAIZ, 'testes-fakes', 'fiel-1.5.3', 'ggb-cache.cjs');
const MD5_FIEL = '29fd181741d650a92f5aff7af6058401';
const VALOR = 'QUJD';
const IDS = ['a:b', 'a.', 'a. ', 'a..', ' a', 'con', 'a/b', 'a\\b', '..', '.', 'Cálculo I'];

/** Lista recursiva de arquivos (caminho relativo, tamanho e conteúdo curto). @param {string} raiz @returns {Array<{relativo:string,tamanho:number,conteudo:string}>} */
function listarArquivos(raiz) {
  /** @type {Array<{relativo:string,tamanho:number,conteudo:string}>} */
  const saida = [];
  if (!fs.existsSync(raiz)) return saida;
  /** @param {string} atual */
  const andar = (atual) => {
    for (const entrada of fs.readdirSync(atual, {withFileTypes: true})) {
      const absoluto = path.join(atual, entrada.name);
      if (entrada.isDirectory()) {
        andar(absoluto);
      } else if (entrada.isFile()) {
        const dados = fs.readFileSync(absoluto);
        saida.push({
          relativo: path.relative(raiz, absoluto).split(path.sep).join('/'),
          tamanho: dados.length,
          conteudo: dados.length <= 200 ? dados.toString('utf8') : `<${dados.length} bytes>`,
        });
      }
    }
  };
  andar(raiz);
  return saida.sort((a, b) => a.relativo.localeCompare(b.relativo));
}

/**
 * Sonda um id numa camada (`fiel` ou `porte`) em diretório temporário novo.
 * @param {'fiel'|'porte'} camada @param {string} id
 */
async function sondar(camada, id) {
  const antesDoTmp = new Set(fs.readdirSync(os.tmpdir()));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `summa-ggb-sonda-${camada}-`));
  const casca = path.join(tmp, 'casca');
  const dirGgb = path.join(casca, 'ggb');
  /** @type {string[]} */
  const logs = [];
  try {
    /** @type {{persist:(id:string,value:string)=>any, read:(id:string)=>any}} */
    let cache;
    if (camada === 'fiel') {
      const require = createRequire(AQUI);
      const {createGgbCache} = require(FIXTURE);
      cache = createGgbCache({dir: dirGgb, log: (/** @type {string} */ area, /** @type {string} */ linha) => logs.push(`${area}: ${linha}`)});
    } else {
      const {criarCacheGgb} = await import('../casca-real/ggb-cache.mjs');
      const fake = new CacheGgbRustDiscoFake(casca);
      cache = criarCacheGgb({invoke: fake.invoke.bind(fake), log: (/** @type {string} */ linha) => logs.push(`ggb: ${linha}`)});
    }
    await cache.persist(id, VALOR);
    const valorLido = await cache.read(id);
    const arquivos = listarArquivos(tmp);
    const paiGgb = listarArquivos(casca);
    const novosForaDoTmp = fs.readdirSync(os.tmpdir()).filter((nome) => !antesDoTmp.has(nome) && nome !== path.basename(tmp));
    return {
      camada,
      plataforma: process.platform,
      id,
      gravou: !logs.some((linha) => linha.includes('não gravado')),
      releu: valorLido === VALOR,
      valorLido,
      arquivos,
      paiGgb,
      novosForaDoTmp,
      logs,
    };
  } finally {
    fs.rmSync(tmp, {recursive: true, force: true});
  }
}

if (process.argv[2] === '--sondar') {
  const registro = await sondar(/** @type {'fiel'|'porte'} */ (process.argv[3]), process.argv[4] ?? '');
  console.log(`PROVA_GGB_CACHE_JSON ${JSON.stringify(registro)}`);
  process.exit(0);
}

/** @param {'fiel'|'porte'} camada @param {string} id @returns {any} */
function rodarSonda(camada, id) {
  /* Cada sonda ganha um tmp só dela: no tmp comum, as pastas que outros testes
     criam no mesmo instante contavam como fuga do porte. */
  const tmpDaSonda = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-ggb-pai-'));
  try {
    return lerSonda(camada, id, tmpDaSonda);
  } finally {
    fs.rmSync(tmpDaSonda, {recursive: true, force: true});
  }
}

/** @param {'fiel'|'porte'} camada @param {string} id @param {string} tmpDaSonda @returns {any} */
function lerSonda(camada, id, tmpDaSonda) {
  const r = spawnSync(process.execPath, [AQUI, '--sondar', camada, id], {
    encoding: 'utf8',
    timeout: 15000,
    env: {...process.env, SUMMA_GGB_SONDA: '1', TMPDIR: tmpDaSonda, TEMP: tmpDaSonda, TMP: tmpDaSonda},
  });
  const linha = (r.stdout || '').split(/\r?\n/).find((l) => l.startsWith('PROVA_GGB_CACHE_JSON '));
  if (!linha) {
    return {
      camada, plataforma: process.platform, id, gravou: false, releu: false, valorLido: '',
      arquivos: [], paiGgb: [], novosForaDoTmp: [], logs: [`sonda sem JSON (status=${r.status} sinal=${r.signal} erro=${r.error?.message || ''})`],
      timeout: r.error?.code === 'ETIMEDOUT' || r.signal === 'SIGTERM',
    };
  }
  return JSON.parse(linha.slice('PROVA_GGB_CACHE_JSON '.length));
}

test('fixture fiel 1.5.3 é cópia byte a byte com o md5 registrado', () => {
  const md5 = crypto.createHash('md5').update(fs.readFileSync(FIXTURE)).digest('hex');
  assert.equal(md5, MD5_FIEL, 'testes-fakes/fiel-1.5.3/ggb-cache.cjs deve ser a cópia byte a byte da fiel 1.5.3');
});

test('cache GGB: ids com :, ., espaço, con, separadores e acento têm o mesmo resultado visível da 1.5.3', () => {
  /** @type {string[]} */
  const diferencas = [];
  for (const id of IDS) {
    const fiel = rodarSonda('fiel', id);
    const porte = rodarSonda('porte', id);
    console.log(`PROVA_GGB_CACHE_JSON ${JSON.stringify(fiel)}`);
    console.log(`PROVA_GGB_CACHE_JSON ${JSON.stringify(porte)}`);
    const contexto = `id ${JSON.stringify(id)} em ${process.platform}`;
    try {
      assert.equal(porte.gravou, fiel.gravou, `gravação difere da 1.5.3 (${contexto}); porte=${JSON.stringify(porte)}`);
      assert.equal(porte.releu, fiel.releu, `releitura difere da 1.5.3 (${contexto}); porte=${JSON.stringify(porte)}`);
      assert.equal(porte.valorLido, fiel.valorLido, `valor lido difere da 1.5.3 (${contexto}); porte=${JSON.stringify(porte)}`);
      assert.deepEqual(
        porte.arquivos.map((a) => [a.relativo, a.tamanho]),
        fiel.arquivos.map((a) => [a.relativo, a.tamanho]),
        `arquivos criados diferem da 1.5.3 (${contexto})`,
      );
      assert.deepEqual(porte.novosForaDoTmp, [], `porte não pode criar nada fora do tmp (${contexto})`);
    } catch (erro) {
      diferencas.push(erro instanceof Error ? erro.message : String(erro));
    }
  }
  assert.deepEqual(diferencas, [], `divergências com a 1.5.3:\n${diferencas.join('\n')}`);
});

test('cache GGB: "../x" é fuga da 1.5.3 e fica recusado no porte com recebido e esperado', () => {
  const fiel = rodarSonda('fiel', '../x');
  const porte = rodarSonda('porte', '../x');
  console.log(`PROVA_GGB_CACHE_JSON ${JSON.stringify(fiel)}`);
  console.log(`PROVA_GGB_CACHE_JSON ${JSON.stringify(porte)}`);
  assert.ok(fiel.arquivos.some((a) => a.relativo === 'casca/x.b64'),
    'a 1.5.3 deixa "../x" escapar de <casca>/ggb para <casca>/x.b64');
  assert.equal(porte.gravou, false, 'o porte recusa a fuga');
  assert.equal(porte.releu, false, 'o porte não lê a fuga');
  assert.deepEqual(porte.arquivos, [], 'o porte não cria nada para a fuga');
  assert.ok(porte.logs.some((linha) => linha.includes('"../x"') && linha.includes('esperado id')
    && linha.includes('sem NUL') && linha.includes('sem ".." que saia de <casca>/ggb')),
  `o log nomeia o recebido e o formato esperado: ${JSON.stringify(porte.logs)}`);
});
