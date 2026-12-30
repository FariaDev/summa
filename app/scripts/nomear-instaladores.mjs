// @ts-check
/* Dá aos instaladores os nomes da 1.5.3, que o site e o atualizador dela
   procuram (`desk/updater-signature.cjs` do repo summa). O Tauri não deixa
   escolher o nome na configuração, então o CI renomeia depois das provas.
   A versão vem do tauri.conf.json. Uso:
     node scripts/nomear-instaladores.mjs macos|windows|linux [pasta-bundle] */

import {spawnSync} from 'node:child_process';
import {existsSync, readFileSync, readdirSync, renameSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const RAIZ_TAURI = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const INSTALADORES = {
  macos: {pasta: 'dmg', sufixo: (/** @type {string} */ v) => `_${v}_aarch64.dmg`, nome: (/** @type {string} */ v) => `Summa-${v}.dmg`},
  windows: {pasta: 'nsis', sufixo: (/** @type {string} */ v) => `_${v}_x64-setup.exe`, nome: (/** @type {string} */ v) => `Summa-Setup-${v}.exe`},
  linux: {pasta: 'appimage', sufixo: (/** @type {string} */ v) => `_${v}_amd64.AppImage`, nome: (/** @type {string} */ v) => `Summa-${v}-x86_64.AppImage`},
};

/**
 * Renomeia o instalador (e o `.sig` do atualizador, se houver).
 * @param {{plataforma: string, bundle: string, versao: string}} entrada
 * @returns {string} caminho final
 */
export function nomearInstalador({plataforma, bundle, versao}) {
  const alvo = INSTALADORES[/** @type {keyof typeof INSTALADORES} */ (plataforma)];
  if (!alvo) throw new Error(`plataforma recebida ${JSON.stringify(plataforma)}; esperado macos, windows ou linux`);
  const pasta = join(bundle, alvo.pasta);
  const destino = join(pasta, alvo.nome(versao));
  const achados = existsSync(pasta) ? readdirSync(pasta).filter((n) => n.endsWith(alvo.sufixo(versao))) : [];
  if (achados.length !== 1) {
    throw new Error(`em ${pasta}: ${achados.length} arquivo(s) terminado(s) em ${alvo.sufixo(versao)}; esperado exatamente 1`);
  }
  const origem = join(pasta, achados[0]);
  renameSync(origem, destino);
  if (existsSync(`${origem}.sig`)) renameSync(`${origem}.sig`, `${destino}.sig`);
  if (plataforma === 'macos') empacotarApp(join(bundle, 'macos'), versao);
  return destino;
}

/* O pacote que o atualizador do Mac baixa: o mesmo `.app` do dmg num tar.gz,
   sem os arquivos `._` que o tar do macOS criaria. */
function empacotarApp(pasta, versao) {
  const r = spawnSync('tar', ['-czf', `Summa-${versao}.app.tar.gz`, 'Summa.app'], {cwd: pasta, encoding: 'utf8', env: {...process.env, COPYFILE_DISABLE: '1'}});
  if (r.status !== 0) throw new Error(`tar do Summa.app em ${pasta} falhou: ${r.stderr ?? r.error?.message}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [plataforma, pasta] = process.argv.slice(2);
  const versao = JSON.parse(readFileSync(join(RAIZ_TAURI, 'src-tauri/tauri.conf.json'), 'utf8')).version;
  const alvo = process.env.CARGO_TARGET_DIR ?? join(RAIZ_TAURI, 'src-tauri/target');
  try {
    console.log(nomearInstalador({plataforma, versao, bundle: pasta ?? join(alvo, 'release/bundle')}));
  } catch (erro) {
    console.error(`nomear-instaladores: ${/** @type {Error} */ (erro).message}`);
    process.exitCode = 1;
  }
}
