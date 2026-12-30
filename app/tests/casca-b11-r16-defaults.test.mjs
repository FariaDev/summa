// @ts-check
/* B.11 R16 (defaults da transferência): o que o binário faz SEM nenhuma
   SUMMA_NATIVO_* precisa ser o comportamento de produção — casca real
   ligada e pasta virgem nascendo em needsSetup (o lado Rust é provado
   pelos testes puros de lib.rs/ggb.rs; aqui o caminho JS real do boot:
   `criarMetodosConfig` sobre o disco fake, sem config.json) e as chaves
   de teste do atualizador fora dos insumos do build normal (elas só
   podem viver no overlay `tauri.updater-teste.conf.json`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

import {criarMetodosConfig} from '../casca-real/config-metodos.mjs';

const RAIZ_TAURI = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Deps mínimas da fábrica sobre um `casca_config_ler` fake já decidido.
 *  @param {{config: unknown, existe: boolean, vault_existe: boolean}} lida
 *  @param {boolean|undefined} virgem valor do campo `virgem` da casca */
function depsBootVirgem(lida, virgem) {
  /** @type {Record<string, any>} */
  const estado = {};
  return {
    invoke: async (/** @type {string} */ comando) => {
      if (comando === 'casca_config_ler') return lida;
      if (comando === 'casca_listar_pdfs') return [];
      return undefined;
    },
    registrarReal: () => {}, registrarChamada: () => {},
    dirCasca: () => '/tmp/r16-boot',
    lerConfigCasca: async () => ({virgem, dir: '/tmp/r16-boot'}),
    lerEstado: () => estado,
    aplicarEstado: async (/** @type {Record<string, any>} */ patch) => { Object.assign(estado, patch); },
    idiomaAtual: () => 'pt-BR',
    definirIdioma: () => {},
    tutorLigado: () => false,
    relinkTutor: async () => ({relinked: false}),
    dadosLegados: async () => { throw new Error('legado não pode correr com casca_config_ler válido'); },
    comMetaTutor: async (/** @type {any} */ dados) => dados,
    fatosTutor: () => ({ligado: false, binario: ''}),
    capturarAtiva: () => false,
  };
}

test('R16 boot virgem: sem config.json (com ou sem a env virgem), nasce em needsSetup sem curso inventado', async () => {
  for (const virgem of [true, undefined]) {
    const deps = depsBootVirgem({config: null, existe: false, vault_existe: false}, virgem);
    const fabrica = criarMetodosConfig(deps);
    const inicial = await fabrica.metodos.getConfig();
    assert.equal(inicial.needsSetup, true, `virgem=${virgem}: needsSetup`);
    assert.deepEqual(inicial.courses.map((curso) => curso.id), ['mesa-free'], `virgem=${virgem}: nenhuma matéria real na semente (allCourses fiel só tem a Livre)`);
    assert.deepEqual(inicial.visibleCourses, [], `virgem=${virgem}: visibleCourses sem matéria real`);
  }
});

test('R16 boot com config gravada: o salvo manda (virgem não apaga)', async () => {
  const deps = depsBootVirgem({
    config: {
      vaultPath: '/tmp/r16-cofre', runtimePath: '/tmp/r16-boot', courses: [
        {id: 'calculo', name: 'Cálculo I', path: '/tmp/r16-mat'},
      ],
    },
    existe: true, vault_existe: true,
  }, true);
  const fabrica = criarMetodosConfig(deps);
  const inicial = await fabrica.metodos.getConfig();
  assert.equal(inicial.needsSetup, false);
  assert.deepEqual(inicial.courses.map((curso) => curso.id), ['mesa-free', 'calculo']);
});

/** Lê um arquivo do porte como texto (falha nomeada se sumir). @param {string} relativo */
function lerPorte(relativo) {
  return readFileSync(join(RAIZ_TAURI, relativo), 'utf8');
}

test('R16 atualizador: a chave e o endpoint de TESTE só vivem no overlay de teste', () => {
  const overlayTeste = JSON.parse(lerPorte('src-tauri/tauri.updater-teste.conf.json'));
  const credencialTeste = overlayTeste.plugins.updater.pubkey;
  const endpointTeste = overlayTeste.plugins.updater.endpoints[0];
  assert.equal(typeof credencialTeste, 'string');
  assert.ok(endpointTeste.includes('127.0.0.1'), `endpoint de teste esperado loopback: ${endpointTeste}`);

  const insumosNormais = [
    'src-tauri/tauri.conf.json',
    'src-tauri/Cargo.toml',
    'src/main.js',
    'src/leitor.js',
    'vite.config.js',
    'index.html',
  ];
  for (const relativo of insumosNormais) {
    const texto = lerPorte(relativo);
    assert.ok(!texto.includes(credencialTeste), `${relativo} não pode conter a chave de teste do atualizador`);
    assert.ok(!texto.includes(endpointTeste), `${relativo} não pode conter o endpoint de teste do atualizador`);
  }
  for (const arquivo of readdirSync(join(RAIZ_TAURI, 'src-tauri/src'))) {
    if (!arquivo.endsWith('.rs')) continue;
    const texto = lerPorte(`src-tauri/src/${arquivo}`);
    assert.ok(!texto.includes(credencialTeste), `src/${arquivo} não pode conter a chave de teste`);
    assert.ok(!texto.includes(endpointTeste), `src/${arquivo} não pode conter o endpoint de teste`);
  }
});

test('R16 atualizador: o build normal não declara feature de teste por default', () => {
  const cargo = lerPorte('src-tauri/Cargo.toml');
  assert.ok(!/^\s*default\s*=\s*\[.*atualizador/m.test(cargo),
    'nenhuma feature `default` pode ligar o atualizador (teste ou produção) no build normal');
  const base = JSON.parse(lerPorte('src-tauri/tauri.conf.json'));
  assert.equal(base.plugins?.updater, undefined,
    'o tauri.conf.json base não pode declarar endpoints/chave de updater (só os overlays nomeados)');
});
