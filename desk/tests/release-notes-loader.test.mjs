import test from 'node:test';
import assert from 'node:assert/strict';
import {createReleaseNotesLoader} from '../src/release-notes-loader.mjs';
import {RELEASE_NOTES, loadReleaseNotesSeen} from '../src/release-notes.mjs';

/* Janela de novidades sob demanda (#640): sem pendência, o aplicador nem é
   importado; com pendência, a folha entra antes do módulo. */

function fakeUi(calls) {
  return {
    showPendingReleaseNotes: async () => { calls.push('showPending'); },
    openReleaseNotes: async () => { calls.push('open'); },
  };
}

test('sem versão atual, showPending não importa o aplicador', async () => {
  loadReleaseNotesSeen('');
  let imported = false;
  const notes = createReleaseNotesLoader({
    importModule: async () => { imported = true; return fakeUi([]); },
    loadStylesheet: async () => {},
  });
  await notes.showPendingReleaseNotes({releaseVersion: ''});
  assert.equal(imported, false);
});

test('com pendência, a folha carrega antes do import e o aplicador abre', async () => {
  loadReleaseNotesSeen('');
  const order = [];
  const calls = [];
  const notes = createReleaseNotesLoader({
    importModule: async () => { order.push('import'); return fakeUi(calls); },
    loadStylesheet: async (href) => { order.push(`css:${href}`); },
  });
  const current = RELEASE_NOTES[0].version;
  await notes.showPendingReleaseNotes({releaseVersion: current});
  assert.deepEqual(order, ['css:src/release-notes.css', 'import']);
  assert.deepEqual(calls, ['showPending']);
});

test('openReleaseNotes carrega a folha antes do import', async () => {
  const order = [];
  const calls = [];
  const notes = createReleaseNotesLoader({
    importModule: async () => { order.push('import'); return fakeUi(calls); },
    loadStylesheet: async (href) => { order.push(`css:${href}`); },
  });
  await notes.openReleaseNotes();
  assert.deepEqual(order, ['css:src/release-notes.css', 'import']);
  assert.deepEqual(calls, ['open']);
});
