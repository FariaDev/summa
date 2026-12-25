/* npm run update — atualiza a Mesa pelo terminal (recuperação / quem prefere
   CLI). Mesma lógica do updater por clique (desk/updater.cjs): origem
   detectada como no app — clone (`git pull --ff-only` na branch de
   DESENVOLVIMENTO), bundle (`install-source.json` → atualiza o clone e
   re-sincroniza) ou zip da tag (só a lista explícita de código; caminhos
   protegidos nunca). Em todos os modos, só aplica release assinada (#80): o
   manifesto Ed25519 da Release é conferido com desk/update-signing-key.pub e
   o commit da tag/hash do zip tem de bater. `npm ci` só quando o
   package-lock.json mudou; no macOS re-roda o install-app (sync + codesign)
   e no Windows, a cópia por usuário (#181); no fim a Mesa reabre sozinha.
   Falhou = rollback e a versão anterior sobe de novo, com o motivo em
   .runtime/desk.log; rollback incompleto PRESERVA o backup (caminho no log).

   Modos e --versao (C5): no modo GIT (e BUNDLE) o update segue a branch de
   desenvolvimento do clone — `--versao` NÃO seleciona versão nenhuma (a
   checagem lê a tag pública, o pull não baixa a tag; a versão final é lida do
   package.json e divergência é avisada). Só o modo ZIP baixa a tag anunciada
   e a confere no zip antes de aplicar.

   Uso: npm run update                  (checa e aplica a versão nova)
        npm run update -- --versao X.Y.Z (aplica uma versão específica — modo zip)
        npm run update -- --sem-reabrir  (não reabre a Mesa no fim) */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {userDataDirectory} from '../user-data.cjs';

const require = createRequire(import.meta.url);
const updater = require('../updater.cjs');
const {reopenInstalled} = require('../install-location.cjs');
const {seedRuntimePath} = require('../config.cjs');
const {noteRuntimeInUse} = require('../src/runtime-in-use.mts');

const desk = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.dirname(desk);
const args = process.argv.slice(2);

/* O runtime guarda o desk.log e o cache do updater (nunca tocamos
   config.json, sessões, PDFs ou templates). */
const configDir = userDataDirectory();
let runtime = process.env.LEARNING_DESK_RUNTIME || '';
const configFile = path.join(configDir, 'config.json');
/* Sem config salva, os estudos do zip e do clone ficam em `desk/.runtime`, como no
   app; quem só atualiza pelo terminal também os deixa anotados para a Summa 2. */
const studies = runtime || fs.existsSync(configFile) ? '' : seedRuntimePath(desk);
if (studies && fs.existsSync(studies)) {
 runtime = studies;
 try {noteRuntimeInUse({configDir, runtime});}
 catch (error) {console.error(`pasta dos estudos não anotada: ${error.message}`);}
}
try {
 const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
 runtime = runtime || String(config.runtimePath || '');
} catch {}
runtime = runtime || path.join(configDir, 'runtime');
const cacheFile = path.join(runtime, 'update.json');
const log = (line) => {updater.appendLog(path.join(runtime, 'desk.log'), line); console.log(line);};

const pkg = JSON.parse(fs.readFileSync(path.join(desk, 'package.json'), 'utf8'));
let source = null;
try {source = JSON.parse(fs.readFileSync(path.join(desk, 'install-source.json'), 'utf8'));} catch {}
const mode = source && source.path ? 'bundle' : fs.existsSync(path.join(root, '.git')) ? 'git' : 'zip';
/* #190: o bundle pode ser o novo (`Summa.app`) ou o antigo, que o install-app
   troca durante a atualização — nos dois casos, reabrir é abrir o novo. */
const bundleFile = path.join(root, 'Summa.app');
const legacyBundleFile = path.join(root, 'Mesa de Estudos.app');
/* #181: reabrir pelo caminho da plataforma — no Windows o bundle é a pasta em
   %LOCALAPPDATA%\Programs, não o .app do macOS. */
const reopen = args.includes('--sem-reabrir') ? null
 : process.platform === 'darwin' && (fs.existsSync(bundleFile) || fs.existsSync(legacyBundleFile)) && !fs.existsSync(path.join(root, '.git'))
  /* #190: no fim, abre o bundle que existir — o novo depois do update, o
     antigo se o update falhar antes de o install-app trocar os dois. */
  ? () => updater.spawnReopen({cmd: 'open', args: [fs.existsSync(bundleFile) ? bundleFile : legacyBundleFile]}, process.env, (line) => console.error(line))
  : reopenInstalled({mode, deskDir: desk});

const versionArg = args.map((a) => /^--versao=(.+)$/.exec(a)?.[1] || (/^--versao$/.test(a) ? '' : null)).find(Boolean)
 || (args.includes('--versao') ? args[args.indexOf('--versao') + 1] : '');

/* Lock de atualização (A4): o mesmo do Sobre — CLI e app não atualizam juntos.
   O `main()` devolve o código de saída; o lock é solto no finally (sem
   `process.exit` no meio, que pularia o finally e deixaria o lock preso). */
const lock = updater.acquireLock(runtime);
if (!lock.ok) {
 console.error(`Atualização já em andamento — ${lock.reason}`);
 process.exit(1);
}

process.exitCode = await main();
updater.releaseLock(lock.file);

async function main() {
 let target = String(versionArg || '').replace(/^v/, '');
 if (!target) {
  const check = await updater.checkForUpdates({current: pkg.version, manual: true, cacheFile});
  if (check.status === 'current') {
   console.log(`Você está na última versão (v${pkg.version}).`);
   return 0;
  }
  if (check.status !== 'update') {
   console.error('Não foi possível verificar atualizações (sem rede?). Use --versao X.Y.Z para aplicar um pacote específico (modo zip).');
   return 1;
  }
  target = check.version;
  console.log(`v${target} disponível — aplicando (v${pkg.version} → v${target}).`);
 } else if (mode !== 'zip') {
  /* A3/C5: --versao só seleciona versão no modo zip. No git/bundle o update
     segue a branch de desenvolvimento — recusar com a explicação, sem
     fingir que aplicou a tag. */
  console.error(`--versao não seleciona versão no modo ${mode === 'bundle' ? 'bundle' : 'git'}: este update roda \`git pull --ff-only\` na branch de desenvolvimento do clone (a tag anunciada não é baixada). Para aplicar a tag vX.Y.Z exata, atualize a partir de um zip (sem clone git) ou rode git checkout v${target} à mão.`);
  return 1;
 } else {
  console.log(`Aplicando v${target} por pedido (--versao; instalado: v${pkg.version}).`);
  /* --versao é autoridade explícita do próprio usuário: só aqui a trava
     anti-rollback é ignorada (reinstalar ou voltar versão por pedido). Sem
     --versao o alvo veio da checagem (só sugere quando é mais nova) e a trava
     do applyUpdate continua valendo. */
  console.log('Aviso: --versao ignora a trava anti-rollback — confira a versão antes de confirmar.');
 }

 const publicKey = updater.readUpdatePublicKey(path.join(desk, 'update-signing-key.pub'));
 const result = await updater.applyUpdate({mode, rootDir: root, deskDir: desk, runtime, announcedVersion: target, sourceInfo: source, reopen, cacheFile, publicKey, allowOlder: Boolean(versionArg)});
 if (!result.ok && result.code === 'NATIVE_ONLY') {
  console.error(`Nada foi alterado. ${result.reason}`);
  return 1;
 }
 if (!result.ok) {
  console.error(`Atualização falhou (${result.reason}) — rollback aplicado; motivo em ${path.join(runtime, 'desk.log')}`);
  if (result.incomplete) console.error(`Atenção: recuperação incompleta — backup preservado em ${result.backup}`);
  return 1;
 }
 if (result.diverged) {
  console.error(`Aviso: o modo git atualizou a branch de desenvolvimento e o package.json ficou em v${result.version} — não a v${target} anunciada.`);
 }
 log(`update: CLI aplicou (instalada: v${result.version})`);
 console.log(`Pronto: v${result.version} no lugar.${result.diverged ? ' (divergente da tag anunciada — ver acima)' : ''}${reopen ? ' A Mesa está reabrindo.' : ''}`);
 return 0;
}
