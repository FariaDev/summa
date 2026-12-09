/* O ponto do chip criado (`model-chip.mjs`, #623 item 6): os hosts dos chips
   criados (Livros, chat lateral) pintam sempre `online: true`, então
   `[data-state="off"] .mi-dot` nunca casava — regra morta removida. O texto
   apagado do composer (`[data-state="off"] .mi-text`) é outro chip (o do
   `index.html`, com `#status-dot`) e segue valendo. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const css = fs.readFileSync(path.join(import.meta.dirname, '../src/header.css'), 'utf8');

test('a regra do ponto apagado do chip criado não existe mais', () => {
  assert.doesNotMatch(css, /\[data-state="off"\]\s+\.mi-dot/, 'hosts dos chips criados nunca pintam offline');
  assert.match(css, /\.model-indicator \[data-state=|\[data-state="off"\] \.mi-text/, 'o composer segue com o texto apagado desligado');
});
