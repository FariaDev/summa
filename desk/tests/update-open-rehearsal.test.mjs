/* Ensaio no Windows (runs 48357002831 e 48385152252): a imagem 20261207
   tirou o `unzip` do Git Bash (e o `tar` de lá é GNU, que não lê zip) e a
   1.5.2 (#735) passou a confirmar o update num diálogo nativo que o
   Playwright não clica. Este teste guarda os dois pontos de encaixe do
   driver: extrair a partida com o `Expand-Archive` do Windows e responder
   Confirmar ao diálogo antes do clique — sem isso o `ensaio` morre no
   primeiro passo e o `mesa-aberta` trava 120 s sem lock gravado, sem
   download e sem nenhuma linha `update:` no log. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const DESK = path.resolve(import.meta.dirname, '..');
const ROOT = path.resolve(DESK, '..');
const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/ensaio-windows.yml'), 'utf8');
const rehearsal = fs.readFileSync(path.join(DESK, 'scripts/update-open-rehearsal.mjs'), 'utf8');
/* A resposta ao diálogo mora no shared dos ensaios (fonte única com o ensaio
   nativo de macOS/Linux); o script do Windows a importa e a chama antes do clique. */
const sharedRehearsal = fs.readFileSync(path.join(DESK, 'scripts/update-rehearsal-shared.mts'), 'utf8');

test('ensaio não depende de unzip no Git Bash do runner', () => {
  assert.equal(/^\s*unzip\b/m.test(workflow), false);
  assert.match(workflow, /Expand-Archive -Path antiga\.zip -DestinationPath instalacao/);
});

test('mesa-aberta responde ao diálogo nativo antes de clicar em Atualizar', () => {
  assert.match(sharedRehearsal, /dialog\.showMessageBox = confirm/);
  assert.match(sharedRehearsal, /response: 1/);
  assert.match(rehearsal, /answerNativeUpdateConfirm\(app\)/);
  const answeredAt = rehearsal.indexOf('await answerNativeConfirm(app)');
  const clickedAt = rehearsal.indexOf('await clickUpdate(page, target)');
  assert.ok(answeredAt > -1 && clickedAt > answeredAt, `responder (${answeredAt}) antes do clique (${clickedAt})`);
});
