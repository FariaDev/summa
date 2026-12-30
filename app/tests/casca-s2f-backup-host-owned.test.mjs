// @ts-check
/* S2-F (B1/C1): contrato host-owned do shim de backup. O renderer não
   escolhe destino, cursos nem janela de ociosidade: `destino`, `cursos` e
   `recentMs` não podem aparecer nos argumentos dos comandos casca_copia_*.
   O fake nomeado `fakeInvokeHostOwned` recusa qualquer payload com esses
   campos e confere que os comandos host-owned recebem `runtime`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {criarBackupShim} from '../casca-real/backup-shim.mjs';

const RUNTIME = '/tmp/casca-s2f-host-owned';
const DESTINO_CONFIG = '/tmp/destino-s2f-host-owned';
const DESTINO_PICKER = '/tmp/destino-s2f-picker';

/** Campos que deixaram de ser do renderer em B1/C1/M1. */
const PROIBIDOS = ['destino', 'cursos', 'recentMs', 'raizesApp'];

/** Comandos que passaram a exigir `runtime` para o host resolver o destino guardado. */
const COM_RUNTIME = new Set([
  'casca_copia_listar', 'casca_copia_conferir', 'casca_copia_podar',
  'casca_copia_status_ler', 'casca_copia_status_gravar',
  'casca_copia_criar', 'casca_copia_preparar', 'casca_copia_confirmar_restauracao',
  'casca_copia_aplicar', 'casca_copia_cancelar', 'casca_copia_guardar_destino',
]);

/**
 * Fake nomeado do invoke host-owned: registra as chamadas, recusa os campos
 * que não pertencem mais ao renderer e responde o contrato do shim.
 * @returns {{invoke: (comando: string, args?: any) => Promise<any>, chamadas: Array<[string, any]>, violacoes: string[]}}
 */
function fakeInvokeHostOwned() {
  /** @type {Array<[string, any]>} */
  const chamadas = [];
  /** @type {string[]} */
  const violacoes = [];

  /** @param {string} comando @param {any} args @returns {Promise<any>} */
  async function invoke(comando, args = {}) {
    chamadas.push([comando, args]);
    if (comando.startsWith('casca_copia_')) {
      for (const proibido of PROIBIDOS) {
        if (Object.prototype.hasOwnProperty.call(args, proibido)) {
          const erro = `contrato host-owned violado: ${comando} enviou ${proibido}`;
          violacoes.push(erro);
          throw new Error(erro);
        }
      }
      if (COM_RUNTIME.has(comando) && args.runtime !== RUNTIME) {
        const erro = `${comando} sem runtime host-owned (recebido ${JSON.stringify(args.runtime)})`;
        violacoes.push(erro);
        throw new Error(erro);
      }
    }
    switch (comando) {
      case 'casca_copia_config_ler':
        return {destination: DESTINO_CONFIG, keep: 3, auto: false};
      case 'casca_copia_config_gravar':
        return JSON.parse(args.texto);
      case 'casca_copia_guardar_destino':
        return args.alvo;
      case 'casca_copia_status_ler':
        return {
          available: true, lastBackupAt: '', lastSnapshotId: '', lastError: '', lastResult: null,
          auto: {attemptedAt: '', snapshotId: '', error: ''},
        };
      case 'casca_copia_status_gravar':
        return {...args.patch};
      case 'casca_copia_listar':
        return [];
      case 'casca_copia_criar':
        return {
          snapshotId: args.versaoId,
          path: `${DESTINO_CONFIG}/snapshots/${args.versaoId}`,
          created: args.criadoIso,
          entries: 1,
          bytes: 10,
          excluded: 0,
          skippedBinary: 0,
          warnings: [],
          ms: 1,
          manifest: {id: args.versaoId, format: 1, reason: args.motivo, label: args.rotulo, counts: {entries: 1, bytes: 10}},
        };
      case 'casca_copia_podar':
        return {removed: []};
      case 'casca_copia_conferir':
        return {okay: true, errors: [], missing: [], divergent: [], extras: [], checked: 1, bytes: 10};
      case 'casca_copia_preparar':
        return {
          planId: args.planId,
          snapshotId: args.versaoId,
          snapshotCreated: '2026-01-01T00:00:00.000Z',
          reason: 'manual',
          bytes: 10,
          entries: 1,
          replaced: [],
          created: ['a.txt'],
          external: [],
          binariesIncluded: true,
          excluded: [],
          preserved: [],
          materials: [],
          materialCourses: [],
          materialsChanges: [],
          warnings: [],
          relocation: {from: '', to: RUNTIME, files: [], stale: []},
        };
      case 'casca_copia_confirmar_restauracao':
        return true;
      case 'casca_copia_aplicar':
        return {
          applied: true, planId: args.planId, snapshotId: 'snap-20260101T000000000Z-abc123',
          written: 1, backupOfReplaced: '', external: [], materials: [],
          materialCourses: [], materialsRemapped: [],
        };
      case 'casca_copia_cancelar':
        return {cancelled: true, planId: args.planId};
      default:
        throw new Error(`comando fake inesperado: ${comando}`);
    }
  }

  return {invoke, chamadas, violacoes};
}

test('S2-F: o shim de backup não envia destino, cursos nem recentMs (contrato host-owned)', async () => {
  const fake = fakeInvokeHostOwned();
  const shim = criarBackupShim({
    invoke: fake.invoke,
    runtime: RUNTIME,
    escolherPasta: async () => DESTINO_PICKER,
    idioma: () => 'pt-BR',
    cursos: () => [{id: 'curso-renderer', name: 'Curso do renderer', path: '/tmp/curso-renderer'}],
    estatisticaSimples: async () => ({tamanho: 0, mtime_ms: 0, eh_arquivo: false}),
    recarregarAposRestaurar: async () => ({courses: []}),
  });

  const status = await shim.metodos.backupStatus();
  assert.equal(status.available, true);
  await shim.metodos.backupList();
  const criado = await shim.metodos.backupRun({label: 's2f'});
  assert.match(criado.snapshotId, /^snap-/);
  await shim.metodos.backupVerify('snap-20260101T000000000Z-abc123');
  const previa = await shim.metodos.backupRestorePreview('snap-20260101T000000000Z-abc123');
  const aplicado = await shim.metodos.backupRestoreApply(previa.planId, {materials: 'keep'});
  assert.equal(aplicado.applied, true);
  await shim.metodos.backupRestoreCancel(previa.planId);
  assert.equal(await shim.metodos.backupPickFolder(), DESTINO_PICKER);
  await shim.metodos.backupConfig({destination: DESTINO_PICKER, keep: 3});
  await shim.metodos.backupConfig({destination: DESTINO_PICKER, keep: 4});

  assert.deepEqual(fake.violacoes, [], 'nenhum comando pode receber destino/cursos/recentMs/raizesApp do renderer');

  const comandoChamado = (/** @type {string} */ nome) => fake.chamadas.find(([c]) => c === nome);
  for (const nome of [
    'casca_copia_listar', 'casca_copia_conferir', 'casca_copia_podar',
    'casca_copia_status_ler', 'casca_copia_status_gravar',
    'casca_copia_criar', 'casca_copia_preparar', 'casca_copia_confirmar_restauracao',
    'casca_copia_aplicar', 'casca_copia_cancelar', 'casca_copia_guardar_destino',
  ]) {
    const chamada = comandoChamado(nome);
    assert.ok(chamada, `${nome} foi chamado`);
    assert.equal(chamada[1].runtime, RUNTIME, `${nome} recebe o runtime do host`);
    for (const proibido of PROIBIDOS) {
      assert.equal(proibido in chamada[1], false, `${nome} não envia ${proibido}`);
    }
  }
  const criar = comandoChamado('casca_copia_criar');
  assert.equal('externos' in criar[1], true, 'externos segue transitório até Duet-2');
  const confirmar = comandoChamado('casca_copia_confirmar_restauracao');
  assert.deepEqual(Object.keys(confirmar[1]).sort(), ['planId', 'runtime']);
  assert.equal(confirmar[1].planId, previa.planId, 'diálogo nativo do host recebe o plan_id preparado');
  const indiceConfirmar = fake.chamadas.findIndex(([c]) => c === 'casca_copia_confirmar_restauracao');
  const indiceAplicar = fake.chamadas.findIndex(([c]) => c === 'casca_copia_aplicar');
  assert.ok(indiceConfirmar >= 0 && indiceConfirmar < indiceAplicar, 'confirmação do host antes do apply');
  const guardares = fake.chamadas.filter(([c, a]) => c === 'casca_copia_guardar_destino' && a.alvo === DESTINO_PICKER);
  assert.equal(guardares.length, 2, 'M1/BAIXO #2: todo backupConfig com destination chama guardar_destino, mesmo repetido');
  assert.ok(guardares[0], 'backupConfig do destino escolhido chama casca_copia_guardar_destino');
  assert.deepEqual(Object.keys(guardares[0][1]).sort(), ['alvo', 'runtime'], 'M1: guardar_destino sem raizesApp');
  assert.equal(guardares[0][1].alvo, DESTINO_PICKER);
  const aplicar = comandoChamado('casca_copia_aplicar');
  assert.deepEqual(Object.keys(aplicar[1]).sort(), ['materials', 'planId', 'restaurarConfig', 'runtime']);
});
