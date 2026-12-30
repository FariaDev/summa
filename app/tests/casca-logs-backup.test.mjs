// @ts-check
/* Backup automático fiel à 1.5.3:
   - falha do snapshot dentro do runAutoBackup grava `backup automático falhou:
     ${error.message}` (backup-schedule.cjs:109; área backup em
     backup-services.cjs:440), mesmo que a mensagem contenha "Aguarde";
   - se gravar o status da falha também falhar, grava antes `estado da falha do
     backup automático não gravado: ${statusError.message}` (:107) e segue sem
     lançar;
   - recusa de ocupado (guarda do guarded) sai pelo catch do main.cjs:288, com
     a frase crua e o filtro /Pare a resposta|Aguarde/ — não grava;
   - sucesso não grava linha de falha. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {criarBackupShim} from '../casca-real/backup-shim.mjs';

/**
 * @param {{ocupado?: false | 'operacao' | 'lateral', falharCriar?: string | null, falharStatus?: boolean}} [opcoes]
 */
function montarBackup(opcoes = {}) {
  const config = {destination: '/tmp/backup-logs', auto: true, keep: 10, capacityGb: 0};
  const status = {
    available: true, lastBackupAt: '', lastSnapshotId: '', lastError: '', lastResult: null,
    auto: {attemptedAt: '', snapshotId: '', error: ''}, gitError: '', gitAt: '',
  };
  /** @type {Array<{area: string, level: string, msg: string}>} */
  const logs = [];
  const backup = criarBackupShim({
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (comando === 'casca_copia_config_ler') return {...config};
      if (comando === 'casca_copia_guardar_destino') return args.alvo;
      if (comando === 'casca_copia_status_ler') return {...status, auto: {...status.auto}};
      if (comando === 'casca_copia_status_gravar') {
        if (opcoes.falharStatus) throw new Error('status sem escrita');
        Object.assign(status, args.patch);
        return {...status};
      }
      if (comando === 'casca_copia_listar') return [];
      if (comando === 'casca_copia_atividade') return 0;
      if (comando === 'casca_copia_criar') {
        if (opcoes.falharCriar) throw new Error(opcoes.falharCriar);
        return {
          snapshotId: args.versaoId, path: `/tmp/backup-logs/snapshots/${args.versaoId}`,
          created: args.criadoIso, entries: 1, bytes: 10, excluded: 0, skippedBinary: 0,
          warnings: [], ms: 1,
          manifest: {id: args.versaoId, format: 1, reason: args.motivo, label: args.rotulo, counts: {entries: 1, bytes: 10}},
        };
      }
      if (comando === 'casca_copia_podar') return {removed: []};
      return undefined;
    },
    runtime: '/tmp/casca-logs-backup',
    ocupado: () => opcoes.ocupado || false,
    idioma: () => 'pt-BR',
    registrarLogFiel: (/** @type {string} */ area, /** @type {string} */ level, /** @type {string} */ msg) => {
      logs.push({area, level, msg});
    },
  });
  return {backup, logs, status};
}

test('logs 1.5.3 backup: falha de snapshot com "Aguarde" grava backup/info sem filtro', async () => {
  const cena = montarBackup({falharCriar: 'Aguarde o disco terminar'});
  const resultado = await cena.backup.auto();
  assert.equal(resultado.ran, true);
  assert.equal(resultado.ok, false);
  assert.equal(resultado.error, 'Aguarde o disco terminar');
  assert.deepEqual(cena.logs, [
    {area: 'backup', level: 'info', msg: 'backup automático falhou: Aguarde o disco terminar'},
  ]);
});

test('logs 1.5.3 backup: falha do snapshot + falha ao gravar o status grava as duas linhas e não lança', async () => {
  const cena = montarBackup({falharCriar: 'falha do snapshot', falharStatus: true});
  const resultado = await cena.backup.auto();
  assert.equal(resultado.ran, true);
  assert.equal(resultado.ok, false);
  assert.equal(resultado.error, 'falha do snapshot');
  assert.deepEqual(cena.logs, [
    {area: 'backup', level: 'info', msg: 'estado da falha do backup automático não gravado: status sem escrita'},
    {area: 'backup', level: 'info', msg: 'backup automático falhou: falha do snapshot'},
  ]);
});

test('logs 1.5.3 backup: recusa de ocupado rejeita com a frase da guarda e não grava', async () => {
  const cena = montarBackup({ocupado: 'operacao'});
  await assert.rejects(cena.backup.auto(), /Pare a resposta antes desta operação\./);
  assert.deepEqual(cena.logs, []);
});

test('logs 1.5.3 backup: sucesso do automático não grava linha de falha', async () => {
  const cena = montarBackup();
  const resultado = await cena.backup.auto();
  assert.equal(resultado.ran, true);
  assert.equal(resultado.ok, true);
  assert.deepEqual(cena.logs, []);
});
