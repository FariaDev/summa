// @ts-check
/* Configurações na aba (redesenho, fatia 12): cada opção vale na hora, o que
   mexe na matéria espera o tutor acabar, e nada do que existia some. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const ler = (/** @type {string} */ rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

/** @param {any} desk */
async function comHost(desk) {
  Object.assign(globalThis, {window: Object.assign(new EventTarget(), {desk})});
  const {saveConfig, saveDesk, initSettingsSave} = await import('../casca-real/src/settings/settings-save.mjs');
  const r = {saveConfig, saveDesk, ocupado: false, adotadas: /** @type {any[]} */ ([]), mesas: /** @type {any[]} */ ([]), avisos: /** @type {string[]} */ ([])};
  initSettingsSave({busy: () => r.ocupado, adopt: async (_dados, fatos) => { r.adotadas.push(fatos); }, adoptDesk: (mesa) => { r.mesas.push(mesa); }, paintHint: (texto) => { r.avisos.push(texto); }});
  return r;
}

test('pasta trocada com o tutor respondendo espera, vale a última e grava uma vez', async () => {
  let config = /** @type {any} */ ({vaultPath: '/a', courses: [{id: 'x', name: 'X', path: '/x'}]});
  const gravadas = /** @type {any[]} */ ([]);
  const r = await comHost({
    getConfig: async () => ({config, visibleCourses: config.courses}),
    saveConfig: async (/** @type {any} */ nova) => { gravadas.push(nova); config = nova; return {config: nova}; },
    saveDesk: async (/** @type {any} */ mudanca) => mudanca,
  });
  r.ocupado = true;
  const primeira = r.saveConfig('vault', (c) => ({...c, vaultPath: '/b'}));
  const segunda = r.saveConfig('vault', (c) => ({...c, vaultPath: '/c'}));
  await r.saveDesk({calculator: false});
  assert.deepEqual(r.mesas, [{calculator: false}], 'chave da mesa vale mesmo durante a resposta');
  assert.deepEqual(gravadas, [], 'pasta não grava durante a resposta');
  assert.match(String(r.avisos.at(-1)), /settings\.hint\.busy/);
  r.ocupado = false;
  window.dispatchEvent(new Event('desk-busy'));
  assert.deepEqual(await Promise.all([primeira, segunda]), ['saved', 'saved']);
  assert.deepEqual(gravadas.map((c) => c.vaultPath), ['/c']);
  assert.deepEqual(r.adotadas, [{vaultChanged: true}]);
  assert.equal(r.avisos.at(-1), '');
});

test('recusa do host chega à linha e não trava a gravação seguinte', async () => {
  let recusa = true;
  const r = await comHost({
    getConfig: async () => ({config: {vaultPath: '/a', courses: []}}),
    saveConfig: async (/** @type {any} */ nova) => { if (recusa) throw Error('sem permissão'); return {config: nova}; },
  });
  await assert.rejects(r.saveConfig('vault', (c) => ({...c, vaultPath: '/z'})), /sem permissão/);
  recusa = false;
  assert.equal(await r.saveConfig('vault', (c) => ({...c, vaultPath: '/y'})), 'saved');
});

test('editar matéria: renomear a própria vale; nome de outra e pasta vazia, não', async () => {
  const {editCourseFacts} = await import('../casca-real/src/nova-materia-fatos.mjs');
  const courses = [{id: 'a', name: 'Cálculo I', path: '/a'}, {id: 'b', name: 'Física', path: '/b'}];
  assert.deepEqual(editCourseFacts({id: 'a', name: ' Cálculo II ', folder: '/a', courses}), {name: 'Cálculo II'});
  assert.deepEqual(editCourseFacts({id: 'a', name: 'física', folder: '/a', courses}), {error: 'settings.error.duplicate'});
  assert.deepEqual(editCourseFacts({id: 'a', name: '', folder: '/a', courses}), {error: 'newCourse.needName'});
  assert.deepEqual(editCourseFacts({id: 'a', name: 'Cálculo I', folder: '', courses}), {error: 'newCourse.needFolder'});
});

test('mostrar o nome padrão traduzido não é edição', async () => {
  const {savedPanelLabel} = await import('../casca-real/src/settings/layout-settings.mjs');
  assert.equal(savedPanelLabel('Problems', 'Enunciado', 0), 'Enunciado');
  assert.equal(savedPanelLabel('Enunciado', '', 0), '');
  assert.equal(savedPanelLabel('Listas', 'Enunciado', 0), 'Listas');
});

test('novidades da atualização: só os itens, com o nome separado', async () => {
  const {noteItems} = await import('../casca-real/src/update-notes.mjs');
  assert.deepEqual(noteItems('## 1.6\n\n- **Busca única**: ações e PDFs\n* Correções\ntexto solto'), [{title: 'Busca única', body: 'ações e PDFs'}, {title: '', body: 'Correções'}]);
  assert.deepEqual(noteItems(''), []);
});

/* A lista do antes, opção por opção: o id de hoje, no HTML ou em quem o cria. */
test('toda opção das Configurações antigas continua existindo', () => {
  const html = ler('casca.html').replace(/<script[\s\S]*?<\/script>/g, '');
  const js = ['settings/settings-pdfs.mjs', 'settings/settings-backup.mjs', 'nova-materia.mjs', 'opencode-providers.mjs', 'backup-panel.mjs'].map((f) => ler(`casca-real/src/${f}`)).join('\n') + ler('scripts/provas-bend/conferir.bend') + ler('scripts/provas-bend/shortcutview.bend');
  const noHtml = `cfg-add-course cfg-import-course cfg-desk-notebookTab cfg-desk-geogebraTab cfg-desk-booksTab cfg-desk-freeTab cfg-desk-planTab
    cfg-title cfg-desk-endDay cfg-desk-studyContext cfg-desk-calculator cfg-desk-xournal cfg-desk-conferir cfg-desk-refsToggle cfg-passivity-notice cfg-offline-notice cfg-web-search cfg-composer-along cfg-ambitus-ink
    ui-language tutor-language theme-mode nav-mode nav-all accent-mode density-mode notify-sound notify-desktop notify-focused reading-size reading-width code-size pdf-dark
    a11y-motion a11y-scale a11y-contrast a11y-underline a11y-spacing cfg-vault cfg-vault-browse cfg-xournal cfg-xournal-browse cfg-xournal-clear cfg-conferir cfg-conferir-global
    cfg-opencode-providers cfg-opencode-key cfg-opencode-save cfg-opencode-test cfg-opencode-create cfg-opencode-remove cfg-opencode-usefile
    layout-presets-open cfg-printed cfg-stats-erase about-news about-report about-update about-origin about-installer-switch about-notices component-rows about-credits cfg-opencode-log settings-search settings-notices`.split(/\s+/);
  for (const id of noHtml) assert.ok(html.includes(`id="${id}"`), id);
  for (const marca of ['cfg-layout-two', 'cfg-layout-label', 'cfg-layout-toggle', 'cfg-layout-prefer-input', 'cfg-layout-prefer-remove', 'new-course-name', 'new-course-folder', 'new-course-share', 'new-course-remove',
    'cfg-bk-auto', 'cfg-bk-folder', 'cfg-bk-hours', 'cfg-bk-idle', 'cfg-bk-count', 'cfg-bk-run', 'cfg-bk-restore', 'cfg-conferir-choose', 'cfg-conferir-back', 'keys-reset-all']) assert.ok(js.includes(marca), marca);
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], 'id repetido');
});

test('os nomes dos PDFs aparecem no idioma da tela e ficam guardados como estavam', async () => {
  const {translatedTerm, savedTerm} = await import('../casca-real/src/settings/layout-settings.mjs');
  const ui = await import('../casca-real/src/ui-text.mjs');
  Object.assign(globalThis, {document: Object.assign(new EventTarget(), {documentElement: {}, querySelectorAll: () => []})});
  await ui.setUiLanguage('en');
  try {
    assert.equal(translatedTerm('Limites', 0), 'Limits');
    assert.equal(savedTerm('Limits', ['Limites'], 0), 'Limites');
    assert.deepEqual([translatedTerm('Prova', 0), savedTerm('Prova', ['Limites'], 0), savedTerm('Limits', ['Prova'], 0)], ['Prova', 'Prova', 'Limits']);
  } finally { await ui.setUiLanguage('pt-BR'); }
  assert.equal(translatedTerm('Limites', 0), 'Limites');
});

test('o Guia usa os mesmos nomes de atalho das Configurações', () => {
  const casca = readFileSync(new URL('../casca.html', import.meta.url), 'utf8');
  const linhas = [...casca.matchAll(/class="guide-key" data-key="([\w-]+)"[^\n]*?data-i18n="([\w.-]+)">/g)];
  assert.equal(linhas.length, 21);
  for (const [, id, chave] of linhas) assert.equal(chave, `keys.action.${id}`);
});
