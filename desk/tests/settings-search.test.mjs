import assert from 'node:assert/strict';
import test from 'node:test';

const makeClassList = () => {
  const names = new Set();
  return {
    add: (...xs) => xs.forEach((x) => names.add(x)),
    remove: (...xs) => xs.forEach((x) => names.delete(x)),
    contains: (x) => names.has(x),
    toggle: (x, force) => (force === undefined ? (names.has(x) ? (names.delete(x), false) : (names.add(x), true)) : (force ? (names.add(x), true) : (names.delete(x), false))),
  };
};

function makeNode({id = '', tag = 'div', classes = [], dataset = {}, hidden = false, text = ''} = {}) {
  const node = {
    id,
    tagName: tag.toUpperCase(),
    dataset,
    hidden,
    children: [],
    parentElement: null,
    classList: makeClassList(),
    get textContent() {
      return text || this.children.map((c) => c.textContent).join(' ');
    },
    get previousElementSibling() {
      if (!this.parentElement) return null;
      const idx = this.parentElement.children.indexOf(this);
      return idx > 0 ? this.parentElement.children[idx - 1] : null;
    },
    append(...kids) {
      for (const kid of kids) {
        kid.parentElement = this;
        this.children.push(kid);
      }
      return this;
    },
    closest(selector) {
      const cls = selector.startsWith('.') ? selector.slice(1) : '';
      for (let cur = this; cur; cur = cur.parentElement) {
        if (cls && cur.classList.contains(cls)) return cur;
      }
      return null;
    },
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] ?? null;
    },
    querySelectorAll(selector) {
      const parts = selector.split(',').map((s) => s.trim());
      const out = [];
      const walk = (root, directOnly) => {
        for (const child of root.children) {
          if (parts.some((p) => matches(child, p, this))) out.push(child);
          if (!directOnly) walk(child, false);
        }
      };
      walk(this, false);
      return out;
    },
  };
  for (const c of classes) node.classList.add(c);
  return node;
}

function matches(node, selector, scope) {
  if (selector === ':scope > [data-sec]') return node.parentElement === scope && 'sec' in node.dataset;
  if (selector === ':scope > .set-group-label') return node.parentElement === scope && node.classList.contains('set-group-label');
  if (selector === '.set-group') return node.classList.contains('set-group');
  if (selector === '.set-group-label') return node.classList.contains('set-group-label');
  if (selector === '.set-link') return node.classList.contains('set-link');
  if (selector === '.fine') return node.classList.contains('fine');
  if (selector === '.set-head h3') return node.tagName === 'H3' && node.parentElement?.classList.contains('set-head');
  if (selector === '#settings-sec-pastas > .set-group > label') {
    return node.tagName === 'LABEL'
      && node.parentElement?.classList.contains('set-group')
      && node.parentElement?.parentElement?.id === 'settings-sec-pastas';
  }
  if (selector === '#settings-sec-pastas #cfg-free-models') return node.id === 'cfg-free-models';
  return false;
}

function buildPastasFixture({sectionHidden = false, claudeHidden = true, pathsHidden = false} = {}) {
  const body = makeNode({id: 'settings-body'});
  const navTab = makeNode({tag: 'button', dataset: {sec: 'pastas'}, text: 'Pastas e programas'});
  const section = makeNode({id: 'settings-sec-pastas', tag: 'section', dataset: {sec: 'pastas'}, hidden: sectionHidden});
  const head = makeNode({classes: ['set-head']}).append(makeNode({tag: 'h3', text: 'Pastas e programas'}));

  const pathsGroup = makeNode({classes: ['set-group'], hidden: pathsHidden});
  const pathsLabel = makeNode({classes: ['set-group-label'], text: 'Caminhos'});
  const vaultRow = makeNode({tag: 'label', text: 'Pasta do vault / dados'});
  const claudeRow = makeNode({tag: 'label', hidden: claudeHidden, text: 'Executável do Claude Code'});
  const xournalRow = makeNode({tag: 'label', text: 'Xournal++'});
  pathsGroup.append(pathsLabel, vaultRow, claudeRow, xournalRow);

  const enginesGroup = makeNode({classes: ['set-group']});
  const enginesLabel = makeNode({classes: ['set-group-label'], text: 'Programas do tutor'});
  const freeModels = makeNode({id: 'cfg-free-models', text: 'Modelos gratuitos (OpenCode Zen)'});
  enginesGroup.append(enginesLabel, freeModels);

  section.append(head, pathsGroup, enginesGroup);
  body.append(section);
  return {body, navTab, section, pathsGroup, enginesGroup, vaultRow, claudeRow, xournalRow, freeModels};
}

test('busca ignora controle oculto por política (Claude Code) sem quebrar seções inativas', async () => {
  const prevDoc = globalThis.document;
  const fixture = buildPastasFixture({sectionHidden: true, claudeHidden: true});
  globalThis.document = /** @type {any} */ ({
    documentElement: {lang: 'pt-BR'},
    querySelector: (sel) => (sel === '#settings-tabs [data-sec="pastas"]' ? fixture.navTab : null),
    querySelectorAll: () => [],
  });
  try {
    const {settingsSectionMatches, filterSettingsSection, matchingSettingsSections} = await import('../src/settings/settings-search.mjs');

    assert.equal(settingsSectionMatches(/** @type {any} */ (fixture.section), 'Claude Code'), false, 'linha oculta do Claude Code não casa');
    assert.deepEqual(matchingSettingsSections(/** @type {any} */ (fixture.body), 'Claude Code'), [], 'seção não entra nos resultados por linha oculta');

    assert.equal(settingsSectionMatches(/** @type {any} */ (fixture.section), 'Xournal++'), true, 'seção inativa (section.hidden) continua casando linha visível');
    assert.deepEqual(matchingSettingsSections(/** @type {any} */ (fixture.body), 'Xournal++'), ['pastas']);

    assert.equal(filterSettingsSection(/** @type {any} */ (fixture.section), 'Programas do tutor'), true);
    assert.equal(fixture.pathsGroup.classList.contains('settings-filtered'), true, 'grupo Caminhos some mesmo contendo linha oculta do Claude Code');
    assert.equal(fixture.enginesGroup.classList.contains('settings-filtered'), false, 'grupo Programas do tutor continua à vista');

    fixture.pathsGroup.hidden = true;
    assert.equal(settingsSectionMatches(/** @type {any} */ (fixture.section), 'Caminhos'), false, 'rótulo dentro de grupo oculto não casa');
    assert.equal(settingsSectionMatches(/** @type {any} */ (fixture.section), 'Xournal++'), false, 'linha dentro de grupo oculto não casa');
  } finally {
    globalThis.document = prevDoc;
  }
});
