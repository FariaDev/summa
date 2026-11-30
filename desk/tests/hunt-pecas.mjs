#!/usr/bin/env node
/* Banco de peças entre modelos (#229, estudo 221 §9): os seis pedidos fixos de
   `pecas-bench.mjs` em Claude (Sonnet) e no grátis padrão do OpenCode
   (`free-models.json`), cada um numa Mesa nova, na Livre, como o aluno pede.

   Para cada peça final confere as quatro regras de `julgarPeca` com a mesma
   `ver_peca` do app (janela escondida de `fixtures/pecas-inspect-main.cjs`) e
   guarda a folha de quadros-chave, a peça e o veredito em
   `.runtime/hunt-pecas/<data>/` (ou `SUMMA_HUNT_PECAS_OUT`), com a tabela em
   `resultado.md`. Reprova se alguma peça falhar.

   Gasta tokens: sem `SUMMA_HUNT_PECAS=1`, PULA (77), e o `npm run hunts` segue.
   Motores pelo ambiente, um ou os dois: `LEARNING_DESK_CLAUDE` (o `claude`
   logado; o login vem de `CLAUDE_CONFIG_DIR`, padrão `~/.claude`) e
   `LEARNING_DESK_OPENCODE` (binário 2.x). Sem nenhum, PULA. */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {_electron as electron} from '@playwright/test';
import {launchDesk, enterFree, seedCourse, sendEnabled, writeConfigJson, writeDeskJson} from './helpers.mjs';
import {testEnv} from './electron-env.mjs';
import {closeApp} from './proc-tree.mjs';
import {tempDir} from './temp-dir.mjs';
import {PEDIDOS_PECAS, julgarPeca, tabelaBanco} from './pecas-bench.mjs';

const require = createRequire(import.meta.url);
const {createActivityStore} = require('../activity-store.cjs');
const {preferredDefaults} = require('../opencode-host.cjs');

const DESK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TURNO_MS = 8 * 60_000;

function skip(reason) {
  console.log(`PULADO: ${reason}`);
  process.exit(77);
}

/** Motores achados no ambiente, cada um com o env da Mesa e o modelo do banco. */
function motoresDoAmbiente(env = process.env) {
  const motores = [];
  if (env.LEARNING_DESK_CLAUDE && fs.existsSync(env.LEARNING_DESK_CLAUDE)) {
    motores.push({motor: 'claude', modelo: 'sonnet', desk: {}, env: {
      LEARNING_DESK_CLAUDE: env.LEARNING_DESK_CLAUDE, LEARNING_DESK_CLAUDE_HOME: '', LEARNING_DESK_CLAUDE_DETECT: '1',
      LEARNING_DESK_VISIBLE_ENGINES: 'claude', ANTHROPIC_MODEL: 'sonnet',
      CLAUDE_CONFIG_DIR: env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'),
    }});
  }
  if (env.LEARNING_DESK_OPENCODE && fs.existsSync(env.LEARNING_DESK_OPENCODE)) {
    const [modelo] = preferredDefaults();
    motores.push({motor: 'opencode', modelo, desk: {modelDefault: {provider: 'opencode', id: modelo}}, env: {
      LEARNING_DESK_OPENCODE: env.LEARNING_DESK_OPENCODE, LEARNING_DESK_VISIBLE_ENGINES: 'opencode',
    }});
  }
  return motores;
}

/* O turno começa quando o enviar trava e acaba quando ele volta (`setBusy`). */
async function pedir(page, texto) {
  await sendEnabled(page, {timeout: 120_000});
  await page.locator('#prompt').fill(texto);
  await page.locator('#send').click();
  await page.waitForFunction(() => document.querySelector('#send').disabled, undefined, {timeout: 30_000});
  await sendEnabled(page, {timeout: TURNO_MS});
}

/** A versão mais nova da peça mais recente da conversa (a lista vem da mais nova). */
function pecaFinal(runtime, conversationId) {
  const store = createActivityStore({runtime});
  const item = store.list({conversationId}).find(entry => entry.pieceCallId);
  return item ? store.read({conversationId, id: item.id, version: item.version}).spec : null;
}

async function rodarPedido(motor, pedido) {
  const runtime = tempDir(`mesa-pecas-${motor.motor}`);
  const course = seedCourse(runtime, 'Algoritmos');
  writeConfigJson(runtime, {runtimePath: runtime, vaultPath: runtime, courses: [{id: 'Algoritmos', name: 'Algoritmos', path: course}]});
  writeDeskJson(runtime, {courseId: 'mesa-free', ...motor.desk});
  const app = await launchDesk({runtime, opencode: false, env: motor.env});
  try {
    const page = await app.firstWindow();
    await page.locator('#course-tabs button[data-id="mesa-free"]').click();
    await enterFree(page, {timeout: 120_000});
    await pedir(page, pedido.texto);
    const {conversationId} = await page.evaluate(() => window.desk.activityScope());
    return pecaFinal(runtime, conversationId);
  } finally {
    await closeApp(app);
  }
}

async function abrirInspetor() {
  const args = [...(process.platform === 'linux' ? ['--disable-gpu'] : []), path.join(DESK, 'tests', 'fixtures', 'pecas-inspect-main.cjs')];
  const app = await electron.launch({args, cwd: DESK, env: testEnv({})});
  await app.evaluate(() => new Promise(done => { const wait = () => (global.__inspectPiece ? done(true) : setTimeout(wait, 50)); wait(); }));
  return app;
}

async function inspecionar(inspetor, spec) {
  if (!spec?.peca) return {review: null, erro: ''};
  try {
    return {review: await inspetor.evaluate((_electron, peca) => global.__inspectPiece(peca), spec), erro: ''};
  } catch (error) {
    return {review: null, erro: String(error?.message || error).split('\n')[0]};
  }
}

function guardar(pasta, nome, {spec, review, veredito}) {
  const {screenshot, ...semImagem} = review || {};
  if (screenshot) fs.writeFileSync(path.join(pasta, `${nome}.png`), Buffer.from(screenshot.data, 'base64'));
  fs.writeFileSync(path.join(pasta, `${nome}.json`), JSON.stringify({peca: spec?.peca || null, review: review ? semImagem : null, veredito}, null, 2));
}

if (process.env.SUMMA_HUNT_PECAS !== '1') skip('banco de peças gasta tokens; rode com SUMMA_HUNT_PECAS=1 (docs/agents/portoes.md)');
const motores = motoresDoAmbiente();
if (!motores.length) skip('nenhum motor: aponte LEARNING_DESK_CLAUDE e/ou LEARNING_DESK_OPENCODE (2.x)');

const pasta = process.env.SUMMA_HUNT_PECAS_OUT || path.join(DESK, '.runtime', 'hunt-pecas', new Date().toISOString().replace(/[:.]/g, '-'));
fs.mkdirSync(pasta, {recursive: true});
const inspetor = await abrirInspetor();
const linhas = [];
try {
  for (const motor of motores) {
    for (const pedido of PEDIDOS_PECAS) {
      let spec = null, erroTurno = '';
      try { spec = await rodarPedido(motor, pedido); } catch (error) { erroTurno = String(error?.message || error).split('\n')[0]; }
      const {review, erro} = await inspecionar(inspetor, spec);
      const veredito = erroTurno && !spec ? {...julgarPeca({spec}), falhas: [`turno falhou: ${erroTurno}`]} : julgarPeca({spec, review, erro});
      guardar(pasta, `${motor.motor}-${pedido.id}`, {spec, review, veredito});
      linhas.push({motor: `${motor.motor} (${motor.modelo})`, pedido: pedido.id, passos: review?.passos ?? null, veredito});
      console.log(`hunt-pecas: ${veredito.ok ? 'PASS' : 'FALHA'} — ${motor.motor} ${pedido.id}${veredito.ok ? '' : `: ${veredito.falhas.join('; ')}`}`);
    }
  }
} finally {
  await inspetor.close().catch(() => {});
}

const tabela = tabelaBanco(linhas);
fs.writeFileSync(path.join(pasta, 'resultado.md'), `${tabela}\n`);
console.log(`\n${tabela}\n\nfolhas de quadros-chave e peças em ${pasta}`);
process.exit(linhas.every(linha => linha.veredito.ok) ? 0 : 1);
