// @ts-check
/* Prova LOCAL de custo zero do catálogo vivo do OpenCode na CÓPIA isolada
   (fatia opencode-popover-rolagem): sobe `opencode serve` com XDG só para
   a cópia (nunca os dados reais), lê GET /api/model com o Basic auth do
   host e grava a prova do modelo grátis escolhido (custo zerado em
   input/output/cache). Nenhum prompt é enviado. Uso:
   node scripts/provar-custo-zero-opencode-rolagem.mjs --copia <dir xdg> \
     --saida <json> [--modelo provider/id]
   Fora do CI (rede + login copiado); nunca imprime token. */
import {randomBytes} from 'node:crypto';
import {existsSync, mkdirSync, writeFileSync} from 'node:fs';
import path from 'node:path';

import {
  lancarAppIsolado, ambienteIsolado, criarBaseIsolada,
  encerrarOpencodeServeDaBaseSincrono, exigirSemServeSobrevivente, registrarRaizDaProva,
} from './isolamento-captura.mjs';

const argv = process.argv.slice(2);
/** @param {string} nome @returns {string} */
const valor = (nome) => (argv.includes(nome) ? argv[argv.indexOf(nome) + 1] : '');
const copia = valor('--copia');
const saida = valor('--saida');
const preferido = valor('--modelo');
if (!copia || !saida) {
  throw new Error('uso: --copia <pasta xdg da cópia> --saida <json> [--modelo provider/id] (recebido: --copia ' + JSON.stringify(copia) + ' --saida ' + JSON.stringify(saida) + ')');
}
const BINARIO_OPENCODE_REAL = path.join(process.env.HOME || '', '.opencode/bin/opencode');
if (!existsSync(BINARIO_OPENCODE_REAL)) throw new Error(`OpenCode real não achado em ${BINARIO_OPENCODE_REAL}`);

const iso = criarBaseIsolada('custo-zero-rolagem');
const xdgDataCopia = path.join(copia, 'xdg-data');
const xdgConfigCopia = path.join(copia, 'xdg-config');
registrarRaizDaProva(iso, xdgDataCopia);
registrarRaizDaProva(iso, xdgConfigCopia);
mkdirSync(iso.runtimeDir, {recursive: true});
const senha = randomBytes(32).toString('base64url');
/** @type {Record<string, string>} */
const env = ambienteIsolado(iso, {
  OPENCODE_DISABLE_AUTOUPDATE: '1',
  OPENCODE_PASSWORD: senha,
});
env.XDG_DATA_HOME = xdgDataCopia;
env.XDG_CONFIG_HOME = xdgConfigCopia;
for (const k of Object.keys(env)) {
  if (/^(OPENAI_API_KEY|OPENCODE_(API_KEY|CONFIG|CONFIG_DIR|CONFIG_CONTENT|MODELS_PATH|MODELS_URL|SERVER_PASSWORD)|SUMMA_NATIVO_FAKE_OPENCODE)$/i.test(k)) delete env[k];
}

/** @param {any} item @returns {boolean} */
function custoZeroDe(item) {
  const faixa = Array.isArray(item?.cost) ? item.cost[0] : item?.cost;
  if (!faixa || typeof faixa !== 'object') return false;
  const cache = faixa.cache && typeof faixa.cache === 'object' ? faixa.cache : {};
  return [faixa.input, faixa.output, cache.read ?? 0, cache.write ?? 0]
    .every((valor) => typeof valor === 'number' && valor === 0);
}

/** @param {string} base @param {string} rota @returns {Promise<any>} */
async function lerApi(base, rota) {
  const resposta = await fetch(`${base}${rota}`, {
    headers: {Authorization: `Basic ${Buffer.from(`opencode:${senha}`).toString('base64')}`, Accept: 'application/json'},
    signal: AbortSignal.timeout(180000),
  });
  if (!resposta.ok) throw new Error(`GET ${rota}: HTTP ${resposta.status}`);
  return resposta.json();
}

let filho;
try {
  filho = lancarAppIsolado(iso, BINARIO_OPENCODE_REAL,
    ['serve', '--hostname', '127.0.0.1', '--port', '0'],
    {cwd: iso.runtimeDir, env, stdio: ['ignore', 'pipe', 'pipe']});
  const base = await new Promise((resolve, reject) => {
    let acumulado = '';
    const limite = setTimeout(() => reject(new Error(`serve não anunciou porta em 30 s; saída: ${acumulado.slice(-500)}`)), 30000);
    filho.stdout?.on('data', (/** @type {Buffer} */ pedaco) => {
      acumulado += String(pedaco);
      const achado = /listening on (http:\/\/127\.0\.0\.1:\d+)/.exec(acumulado);
      if (achado) { clearTimeout(limite); resolve(achado[1]); }
    });
    filho.once('exit', (codigo) => { clearTimeout(limite); reject(new Error(`serve fechou antes da porta (codigo ${codigo}): ${acumulado.slice(-500)}`)); });
  });
  console.log(`serve da cópia anunciou porta local (pid ${filho.pid})`);
  let payload = await lerApi(base, '/api/model');
  const listaDe = (/** @type {any} */ cru) => (Array.isArray(cru) ? cru : Array.isArray(cru?.data) ? cru.data : []);
  for (let tentativa = 0; tentativa < 8 && listaDe(payload).length === 0; tentativa++) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    payload = await lerApi(base, '/api/model');
  }
  const modelos = listaDe(payload);
  const porProvedor = /** @type {Record<string, number>} */ ({});
  for (const modelo of modelos) {
    const prov = String(modelo?.providerID || modelo?.provider || '');
    porProvedor[prov] = (porProvedor[prov] || 0) + 1;
  }
  const achar = (/** @type {any} */ modelo) => `${modelo?.providerID || modelo?.provider || ''}/${modelo?.id || modelo?.modelID || ''}`;
  const gratuitosZero = modelos.filter((/** @type {any} */ m) => achar(m).endsWith('-free') && custoZeroDe(m));
  /* Critério único: modelo `*-free` do /api/model da cópia com custo zero
     provado; prefere o aceito nos dois lados (`opencode-go/subq-savant-1.4-free`)
     e, se não estiver no catálogo, pega o primeiro grátis de custo zero. */
  const aceito = 'opencode-go/subq-savant-1.4-free';
  const escolhido = (preferido ? modelos.find((/** @type {any} */ m) => achar(m) === preferido) : null)
    || gratuitosZero.find((/** @type {any} */ m) => achar(m) === aceito)
    || gratuitosZero[0];
  if (!escolhido) {
    throw new Error(`nenhum modelo grátis de custo zero no catálogo (preferido ${JSON.stringify(preferido)}; ${modelos.length} modelos em ${Object.keys(porProvedor).length} provedores ${JSON.stringify(porProvedor)})`);
  }
  const faixa = Array.isArray(escolhido.cost) ? escolhido.cost[0] : escolhido.cost;
  const cache = faixa?.cache && typeof faixa.cache === 'object' ? faixa.cache : {};
  const prova = {
    modelo: achar(escolhido),
    provider: String(escolhido.providerID || escolhido.provider || ''),
    id: String(escolhido.id || escolhido.modelID || ''),
    name: String(escolhido.name || escolhido.id || ''),
    cost: {
      input: faixa?.input ?? null,
      output: faixa?.output ?? null,
      cache: {read: cache.read ?? 0, write: cache.write ?? 0},
    },
    custoZero: custoZeroDe(escolhido),
    via: 'GET /api/model (opencode serve isolado na cópia)',
    catalogo: {modelos: modelos.length, provedores: porProvedor},
  };
  mkdirSync(path.dirname(path.resolve(saida)), {recursive: true});
  writeFileSync(saida, `${JSON.stringify(prova, null, 2)}\n`);
  console.log(`catálogo: ${modelos.length} modelos em ${Object.keys(porProvedor).length} provedores ${JSON.stringify(porProvedor)}`);
  console.log(`modelo grátis: ${prova.modelo} custoZero=${prova.custoZero} -> ${saida}`);
  if (!prova.custoZero) throw new Error(`custo zero não provado para ${prova.modelo}: cost=${JSON.stringify(prova.cost)}; esperado input/output/cache 0`);
} finally {
  if (filho && filho.exitCode === null) {
    try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
  }
  const raizes = [iso.base, iso.homeIso, xdgDataCopia, xdgConfigCopia];
  try {
    encerrarOpencodeServeDaBaseSincrono(raizes);
    exigirSemServeSobrevivente(raizes);
  } catch (erro) {
    console.error(`AVISO limpeza: ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exitCode = 1;
  }
}
