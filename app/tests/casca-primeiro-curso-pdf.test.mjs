// @ts-check
import assert from 'node:assert/strict';
import test from 'node:test';

const pasta = '/iso/materia';
const pdf = {name: 'Aula.pdf', path: pasta + '/Aula.pdf', folder: pasta};
/** @type {any} */
let config = null;
const leituras = [];
const pastasAbertas = [];

globalThis.window = globalThis;
globalThis.location = {search: '', href: 'tauri://localhost/casca.html'};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    switch (comando) {
      case 'casca_config':
        return {dir: '/iso', virgem: true, estadoJson: null, pdf: null};
      case 'casca_config_ler':
        return {existe: !!config, config, vault_existe: !!config};
      case 'casca_config_gravar':
        config = JSON.parse(args.configJson);
        return;
      case 'casca_listar_pdfs':
        return args.dir === pasta ? [pdf] : [];
      case 'casca_curso_pasta_abrir':
        pastasAbertas.push(args.pasta);
        return;
      case 'ler_pdf':
        leituras.push(args.caminho);
        return 'JVBERg==';
    }
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;

test('primeira matéria abre o PDF da biblioteca antes de salvar o painel ou usar o seletor', async () => {
  const inicial = await desk.init();
  assert.equal(inicial.needsSetup, true);
  await desk.saveConfig({
    ...inicial.config,
    vaultPath: '/iso/cofre',
    courses: [{id: 'materia', name: 'Matéria', path: pasta}],
  });
  const dados = await desk.switchCourse('materia');
  const caminho = dados.state.pdfs?.[0]?.path || dados.preferred[0];
  assert.equal(caminho, pdf.path);
  assert.deepEqual(await desk.readPDF(caminho), new TextEncoder().encode('%PDF'));
  await assert.rejects(desk.readPDF(pasta + '/NaoListado.pdf'), /biblioteca|library/);
  assert.deepEqual(leituras, [pdf.path]);
});

test('revealCourseFolder abre somente a pasta da matéria ativa, nunca o runtime ou a Livre', async () => {
  const outra = {id: 'outra', name: 'Outra matéria', path: '/iso/outra matéria'};
  await desk.saveConfig({vaultPath: '/iso/cofre', courses: [{id: 'materia', name: 'Matéria', path: pasta}, outra]});
  await desk.switchCourse('materia');
  assert.deepEqual(await desk.revealCourseFolder(), {ok: true});
  await desk.switchCourse(outra.id);
  assert.deepEqual(await desk.revealCourseFolder(), {ok: true});
  await desk.switchCourse('mesa-free');
  await assert.rejects(desk.revealCourseFolder(), /pasta de PDFs|PDF folder/);
  assert.deepEqual(pastasAbertas, [pasta, outra.path]);
});
