import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {registerFreeHost} = require('../free-host.cjs');
const {createWorkspace} = require('../free-workspaces.cjs');

function fakePdfPicker(runtime) {
  const {id} = createWorkspace(runtime, {sessionId: '123e4567-e89b-42d3-a456-426614174000'});
  const handlers = new Map();
  let file, focused;
  registerFreeHost({
    runtime, registrar: {handle: (name, handler) => handlers.set(name, handler)},
    win: () => null,
    dialog: {showOpenDialog: async () => ({canceled: false, filePaths: [file]})},
    isFree: () => true, freeSessionId: () => id, freeMutate: (_, fn) => fn(),
    assertIdle: async () => {}, persist() {},
    focusFreeMaterial: material => { focused = material; },
    initialData: () => ({material: focused}),
  });
  return source => {
    file = source;
    return handlers.get('free-open-pdf')();
  };
}

test('propriedade: importar da caixa de diálogo troca a extensão em vez de acrescentar outra (#299)', async t => {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-free-pdf-property-'));
  t.after(() => fs.rmSync(runtime, {recursive: true, force: true}));
  const open = fakePdfPicker(runtime);
  for (const [i, ext] of ['pdf', 'PDF', 'Pdf', 'pDf'].entries()) {
    for (const base of ['Aula', 'Mecânica I', 'exemplo.v2']) {
      const name = `${base} ${i}`;
      const source = path.join(runtime, `${name}.${ext}`);
      const bytes = Buffer.from(`%PDF-1.4\n${name}`);
      fs.writeFileSync(source, bytes);
      const {material} = await open(source);
      assert.equal(path.basename(material.path), `${name}.pdf`, path.basename(source));
      assert.equal(material.name, `${name}.pdf`);
      assert.deepEqual(fs.readFileSync(material.path), bytes);
    }
  }
});
