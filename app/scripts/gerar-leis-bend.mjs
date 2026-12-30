// @ts-check
/* Compila as leis em Bend (`scripts/provas-bend/`) para
   `casca-real/src/generated/`, como o `core/build.mjs` da 1.5.3, com a mesma
   toolchain fixada (`provas-bend/toolchain.json`).
     node scripts/gerar-leis-bend.mjs             grava os artefatos que mudaram
     node scripts/gerar-leis-bend.mjs --conferir  falha se fonte e gerado diferem
   Lei sem mudança sai byte a byte igual à 1.5.3; por isso o cabeçalho ainda
   diz `core/`. As provas são outro comando: `npm run test:proof`.
   `--provas <dir>` e `--gerado <dir>` trocam as pastas, para o teste.
   O Bend entra como plugin do bundler do bun: chamado pelo node, o script se
   reabre no bun. `BUN_BIN`, `BEND_BIN` (o `bend2/main.ts`, como no CI) e
   `BEND_HOME` mudam onde procurar. */
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const ESTE = fileURLToPath(import.meta.url);
const RAIZ = path.dirname(path.dirname(ESTE));
const PROVAS = path.resolve(opcao('--provas') ?? path.join(RAIZ, 'scripts', 'provas-bend'));
const GERADO = path.resolve(opcao('--gerado') ?? path.join(RAIZ, 'casca-real', 'src', 'generated'));
const CONFERIR = process.argv.includes('--conferir');
/** Fontes que não viram artefato: índices das provas e leis só usadas por outras. */
const SEM_ARTEFATO = new Set(['LAWS', 'PROOF', 'fold', 'search']);
/** Lei usada pelo servidor MCP, que o Rust copia para a pasta da casca: sai ao
 * lado dele, em `.mjs`, porque naquela pasta não há `package.json` que diga que é módulo. */
const NO_MCP = new Set(['contaconferida']);

/** @param {string} modulo @returns {{destino: string, nome: string}} */
function destinoDe(modulo) {
  return NO_MCP.has(modulo) && !opcao('--gerado')
    ? {destino: path.join(RAIZ, 'src-tauri', 'src', `${modulo}.core.mjs`), nome: `src-tauri/src/${modulo}.core.mjs`}
    : {destino: path.join(GERADO, `${modulo}.core.js`), nome: `generated/${modulo}.core.js`};
}

/** @param {string} nome @returns {string | undefined} */
function opcao(nome) {
  const indice = process.argv.indexOf(nome);
  return indice < 0 ? undefined : process.argv[indice + 1];
}

/** @param {string} mensagem @returns {never} */
function reprovar(mensagem) {
  console.error(`leis: ${mensagem}`);
  process.exit(1);
}

/** Reabre este script no bun e sai com o status dele. @returns {never} */
function reabrirNoBun() {
  const candidatos = process.env.BUN_BIN ? [process.env.BUN_BIN] : [path.join(os.homedir(), '.bun', 'bin', 'bun'), 'bun'];
  for (const bun of candidatos) {
    const r = spawnSync(bun, [ESTE, ...process.argv.slice(2)], {stdio: 'inherit', env: {...process.env, BEND_NO_TELEMETRY: '1'}});
    if (/** @type {NodeJS.ErrnoException | undefined} */ (r.error)?.code === 'ENOENT') continue;
    if (r.error) reprovar(`o bun não abriu (${bun}): ${r.error.message}`);
    process.exit(r.status ?? 1);
  }
  reprovar(`bun não encontrado; procurei em ${candidatos.join(', ')}. Aponte BUN_BIN.`);
}

/** Confere bun e plugin contra a fixação. @returns {string} caminho do `bend2/main.ts` */
function toolchainFixada() {
  const fixada = JSON.parse(fs.readFileSync(path.join(RAIZ, 'scripts', 'provas-bend', 'toolchain.json'), 'utf8'));
  const doBin = process.env.BEND_BIN?.endsWith('.ts') ? process.env.BEND_BIN : null;
  const plugin = doBin ?? path.join(process.env.BEND_HOME || path.join(os.homedir(), '.bend'), 'current', 'bend2', 'main.ts');
  if (!fs.existsSync(plugin)) reprovar(`Bend não encontrado em ${plugin}; esperado ${fixada.bend.source}`);
  const sha = createHash('sha256').update(fs.readFileSync(plugin)).digest('hex');
  if (sha !== fixada.bend.pluginSha256) reprovar(`Bend diferente do fixado: sha256 ${sha.slice(0, 12)}, esperado ${fixada.bend.pluginSha256.slice(0, 12)} (${fixada.bend.source})`);
  if (process.versions.bun !== fixada.bun) reprovar(`bun ${process.versions.bun}, esperado ${fixada.bun}`);
  return plugin;
}

/** @param {any} plugin @param {string} modulo @returns {Promise<string>} */
async function compilar(plugin, modulo) {
  const resultado = await /** @type {any} */ (globalThis).Bun.build({
    entrypoints: [path.join(PROVAS, `${modulo}.bend`)],
    target: 'browser',
    format: 'esm',
    minify: false,
    plugins: [plugin],
  });
  if (!resultado.success) reprovar([`${modulo}.bend não compilou:`, ...resultado.logs.map(String)].join('\n'));
  /** @type {string} */
  const texto = await resultado.outputs[0].text();
  // O bun anota o caminho da fonte relativo à pasta atual; o da 1.5.3 é fixo.
  const corpo = texto.replace(/^\/\/ [^\n]*\.bend(?=\n)/, `// core/${modulo}.bend`);
  return `// GERADO de core/${modulo}.bend por \`bun core/build.mjs\` — não editar à mão.\n${corpo}`;
}

async function principal() {
  const {default: plugin} = await import(pathToFileURL(toolchainFixada()).href);
  const modulos = fs.readdirSync(PROVAS)
    .filter((nome) => nome.endsWith('.bend'))
    .map((nome) => nome.slice(0, -'.bend'.length))
    .filter((modulo) => !SEM_ARTEFATO.has(modulo))
    .sort();
  if (!modulos.length) reprovar(`nenhuma fonte .bend em ${PROVAS}`);
  const diferentes = [];
  for (const modulo of modulos) {
    const {destino, nome} = destinoDe(modulo);
    const novo = await compilar(plugin, modulo);
    const atual = fs.existsSync(destino) ? fs.readFileSync(destino, 'utf8') : null;
    if (novo === atual) continue;
    diferentes.push(nome);
    if (!CONFERIR) fs.writeFileSync(destino, novo);
  }
  if (CONFERIR && diferentes.length) {
    reprovar(`${diferentes.length} artefato(s) não batem com a fonte: ${diferentes.join(', ')}. Rode npm run leis:gerar.`);
  }
  console.log(`leis: ok — ${modulos.length} módulos, ${diferentes.length ? `gravados: ${diferentes.join(', ')}` : 'gerado e fonte batem'}.`);
  if (diferentes.some((nome) => nome.startsWith('generated/'))) console.log('leis: falta liberar esses arquivos em scripts/liberados-redesenho.json, rodar node scripts/gerar-shim-casca.mjs e npm run test:proof.');
}

if (process.versions.bun) await principal();
else reabrirNoBun();
