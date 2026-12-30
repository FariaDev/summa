// @ts-check
/* A pasta de backup serve à 1.5.3 e à nova. O Rust devolve as versões das duas
   (`daNova`, `appVersion`); aqui se confere o que a tela faz com elas. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {criarBackupShim} from '../casca-real/backup-shim.mjs';
import {buildBackupPanelView, renderBackupPanelView} from '../casca-real/src/backup-panel.mjs';

const ID = 'snap-20260105T000000000Z-abcdef';
const versao = (/** @type {any} */ extra) => ({
  snapshotId: ID, created: '2026-01-05T00:00:00.000Z', reason: 'manual', label: '', valid: true, entries: 1, bytes: 10,
  daNova: true, appVersion: '', ...extra,
});
const DA_153 = versao({snapshotId: `snapshots/${ID}`, daNova: false, appVersion: '1.5.3', created: '2026-01-06T00:00:00.000Z'});

/** @param {any[]} versoes */
function montar(versoes) {
  /** @type {Array<[string, any]>} */
  const chamadas = [];
  const shim = criarBackupShim({
    runtime: '/sintetico/runtime',
    invoke: async (comando, args) => {
      chamadas.push([comando, args]);
      switch (comando) {
        case 'casca_copia_config_ler': return {destination: '/sintetico/backup'};
        case 'casca_copia_guardar_destino': return args?.alvo;
        case 'casca_copia_status_ler':
          return {available: false, lastBackupAt: '', lastSnapshotId: '', lastError: '', lastResult: null, auto: {}};
        case 'casca_copia_listar': return versoes;
        case 'casca_copia_conferir': return {okay: true, errors: [], checked: 1, bytes: 10};
        case 'casca_copia_preparar': return {planId: args?.planId, snapshotId: args?.versaoId, materials: [], external: []};
        default: throw new Error(`comando inesperado: ${comando}`);
      }
    },
  });
  return {metodos: shim.metodos, chamadas};
}

test('"Último backup" é o último feito pela nova; o da 1.5.3 continua na lista', async () => {
  const comNova = await montar([DA_153, versao({})]).metodos.backupStatus();
  assert.equal(comNova.last.id, ID);
  assert.equal(comNova.versions.length, 2);

  const soDa153 = await montar([DA_153]).metodos.backupStatus();
  assert.equal(soDa153.last, null, 'backup da 1.5.3 não protege o que foi feito na nova');
  assert.deepEqual(soDa153.versions, [DA_153]);
});

test('mesmo id nas duas pastas: a tela confere e prepara a versão clicada', async () => {
  const {metodos, chamadas} = montar([versao({}), DA_153]);
  const html = renderBackupPanelView(buildBackupPanelView({versions: await metodos.backupList(), section: 'restaurar'})).sections;
  const ids = [...html.matchAll(/data-bkp-act="previa" data-bkp-id="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, [ID, `snapshots/${ID}`]);
  for (const id of ids) {
    assert.equal((await metodos.backupVerify(id)).snapshotId, id);
    assert.equal((await metodos.backupRestorePreview(id)).snapshotId, id);
  }
  const pedidas = chamadas.filter(([c]) => c === 'casca_copia_conferir' || c === 'casca_copia_preparar').map(([, a]) => a.versaoId);
  assert.deepEqual(pedidas, [ID, ID, `snapshots/${ID}`, `snapshots/${ID}`]);
});

test('a linha da versão diz quando ela veio da 1.5.3', () => {
  const linha = (/** @type {any} */ v) => renderBackupPanelView(buildBackupPanelView({versions: [v], section: 'restaurar'})).sections
    .split('data-bkp-versions')[1].split('</li>')[0];
  assert.match(linha(DA_153), /10 B · Summa 1\.5\.3</);
  assert.doesNotMatch(linha(versao({})), /Summa/);
});
