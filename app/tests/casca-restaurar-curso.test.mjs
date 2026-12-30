import assert from 'node:assert/strict';
import {test} from 'node:test';

test('restaurar backup devolve a matéria ativa ao renderer sem reabrir o app', async () => {
  const atual = {id: 'atual', name: 'Matéria sintética atual', path: '/sintetico/atual'};
  const restaurada = {id: 'restaurada', name: 'Matéria sintética restaurada', path: '/sintetico/restaurada'};
  let courses = [atual];
  let estado = {courseId: atual.id, activeCourseId: atual.id, draft: 'Antes da restauração'};
  globalThis.window = globalThis;
  globalThis.location = new URL('http://tauri.localhost/');
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (comando, args) => {
      if (comando === 'casca_config') return {dir: '/sintetico', estadoJson: JSON.stringify(estado)};
      if (comando === 'casca_config_ler') return {existe: true, config: {courses}, vault_existe: false};
      if (comando === 'casca_copia_config_ler') return {destination: '/sintetico/backup'};
      if (comando === 'casca_copia_guardar_destino') return args.alvo;
      if (comando === 'casca_copia_preparar') return {planId: args.planId, materials: []};
      if (comando === 'casca_copia_confirmar_restauracao') return true;
      if (comando === 'casca_copia_aplicar') {
        assert.equal(args.restaurarConfig, true);
        courses = [atual, restaurada];
        estado = {courseId: restaurada.id, draft: 'Rascunho no backup', courseStates: {[restaurada.id]: {draft: 'Rascunho no backup'}}};
        return {applied: true};
      }
      return undefined;
    },
  };

  await import('../casca-real/shim-boot.mjs');
  const desk = window.desk;
  assert.equal((await desk.init()).courseId, atual.id);
  const previa = await desk.backupRestorePreview('snap-sintetico');
  const {applied, data} = await desk.backupRestoreApply(previa.planId, {restoreConfig: true});

  assert.equal(applied, true);
  assert.equal(data.courseId, restaurada.id);
  assert.equal(data.course, restaurada.name);
  assert.deepEqual(data.workspace, {kind: 'course', id: restaurada.id});
  assert.ok(data.courses.some(({id, kind}) => id === restaurada.id && kind === 'course'));
  assert.equal(data.needsSetup, false);
  assert.equal(data.state.draft, 'Rascunho no backup');
});
