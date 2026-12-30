// @ts-check
/* Gera `tests/fixtures/materias-ocultas/backup-153.json` com o código REAL da
   1.5.3 (`backup-services.cjs`, `restore-config.cjs`): um backup com matérias
   ocultas no formato `{id, path}` e a config que a própria 1.5.3 deixa depois
   de restaurá-lo. O teste em `src-tauri/src/restauracao.rs` restaura o mesmo
   backup pelo porte e compara os bytes.
   Só dados sintéticos, numa pasta temporária apagada no fim. O conteúdo dos
   arquivos vai dentro do JSON para o git não mexer nas quebras de linha e
   invalidar os hashes do manifesto no Windows.
   Uso: node scripts/gerar-backup-153.mjs <pasta-extraida-da-1.5.3> */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const dir153 = process.argv[2];
const servicos153 = dir153 ? path.resolve(dir153, 'desk/src/study-data/backup-services.cjs') : '';
if (!servicos153 || !fs.existsSync(servicos153)) {
  console.error(`1.5.3: recebido "${dir153 ?? ''}"; esperado a pasta de: git -C ~/Developer/summa archive v1.5.3 desk | tar -x -C <pasta>`);
  process.exit(2);
}
const require153 = createRequire(servicos153);
const {createBackupServices} = require153(servicos153);
const {restoreConfiguration} = require153('./restore-config.cjs');

const SAIDA = fileURLToPath(new URL('../tests/fixtures/materias-ocultas/backup-153.json', import.meta.url));
const MARCA_RUNTIME = '@RUNTIME@';
const curso = (/** @type {string} */ id) => ({id, name: id, path: `/sintetico/cofre/Courses/${id}`});

const CONFIG_DO_BACKUP = {
  vaultPath: '/sintetico/cofre', runtimePath: '', claudePath: '/origem/claude', xournalPath: '', opencodePath: '/origem/opencode',
  courses: [curso('Calculo Sintetico')],
  hiddenCourses: [
    {id: 'Fisica Sintetica', path: '/sintetico/cofre/Courses/Fisica Sintetica'},
    {id: 'Logica Sintetica', path: '/sintetico/cofre/Courses/Logica Sintetica'},
  ],
  desk: {theme: 'dark'},
  preferenciaExtra: 'fica',
};
const CONFIG_ATUAL = {
  vaultPath: '/destino/cofre', runtimePath: '', claudePath: '/destino/claude', xournalPath: '', opencodePath: '/destino/opencode',
  courses: [curso('Quimica Sintetica')],
  hiddenCourses: [{id: 'Historia Sintetica', path: '/destino/cofre/Courses/Historia Sintetica'}],
};

/** @param {string} raiz @param {string} [prefixo] @returns {Record<string, string>} */
function lerArvore(raiz, prefixo = '') {
  /** @type {Record<string, string>} */
  const arquivos = {};
  for (const item of fs.readdirSync(path.join(raiz, prefixo), {withFileTypes: true}).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const rel = prefixo ? `${prefixo}/${item.name}` : item.name;
    if (item.isDirectory()) Object.assign(arquivos, lerArvore(raiz, rel));
    else arquivos[rel] = fs.readFileSync(path.join(raiz, rel), 'utf8');
  }
  return arquivos;
}

/** @param {string} raiz @param {string} nome @param {Record<string, unknown>} config */
function montarInstalacao(raiz, nome, config) {
  const runtime = path.join(raiz, nome, 'runtime');
  const configFile = path.join(raiz, nome, 'config', 'config.json');
  fs.mkdirSync(runtime, {recursive: true});
  fs.mkdirSync(path.dirname(configFile), {recursive: true});
  fs.writeFileSync(configFile, `${JSON.stringify(config, null, 2)}\n`);
  const servicos = createBackupServices({
    runtime: () => runtime,
    settingsFile: path.join(runtime, 'mesa-backup.json'),
    backupRoot: () => path.join(raiz, 'backups'),
    external: () => [{path: configFile, ref: 'mesa-config.json', resume: 'preferences'}],
  });
  return {runtime, configFile, servicos};
}

const raiz = fs.realpathSync(fs.mkdtempSync(path.join(os.platform() === 'win32' ? os.tmpdir() : '/tmp', 'summa-sintetico-backup-')));
try {
  const origem = montarInstalacao(raiz, 'origem', CONFIG_DO_BACKUP);
  const {snapshotId, path: pastaVersao} = await origem.servicos.run({label: 'sintetico'});
  const arquivos = lerArvore(pastaVersao);

  const destino = montarInstalacao(raiz, 'destino', CONFIG_ATUAL);
  const plano = await destino.servicos.previewRestore(snapshotId);
  const aplicado = await destino.servicos.applyRestore(plano.planId, {materials: 'auto'});
  const resultado = {...aplicado, restoreConfig: true};
  restoreConfiguration({configFile: destino.configFile, runtime: destino.runtime, result: resultado, services: destino.servicos});
  if (resultado.restoreWarnings.length) throw new Error(`a 1.5.3 avisou na restauração: ${resultado.restoreWarnings.join('; ')}`);

  const configRestaurada = fs.readFileSync(destino.configFile, 'utf8').replaceAll(destino.runtime, MARCA_RUNTIME);
  if (configRestaurada.includes(raiz)) throw new Error('sobrou caminho temporário na config restaurada');
  fs.writeFileSync(SAIDA, `${JSON.stringify({
    geradoPor: 'scripts/gerar-backup-153.mjs com desk v1.5.3',
    snapshotId, arquivos, configAntes: JSON.stringify(CONFIG_ATUAL), configRestaurada,
  }, null, 2)}\n`);
  console.log(`gravado ${path.relative(process.cwd(), SAIDA)}: versão ${snapshotId}, ${Object.keys(arquivos).length} arquivos`);
  console.log(configRestaurada);
} finally {
  fs.rmSync(raiz, {recursive: true, force: true});
}
