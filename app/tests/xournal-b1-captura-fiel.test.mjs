// @ts-check
/* xournal-B1 (harness-only, sem credencial): o roteiro `provar-fiel-xournal-e2e.mjs`
   usa o caminho real da fiel — helper `visual-check/windows` irmão do ref153
   (`desk/src/boot-host.mts:236`) e `screencapture -l` (`desk/main.cjs:395`) —
   e ganha um modo `--so-captura` que para no #check habilitado e no chip
   `xournal.png` sem `--copia`, sem connect/settings/prompt e sem OpenCode.
   A fixture de captura (`DESK_TEST` + `LEARNING_DESK_CAPTURE_FIXTURE`) foi
   removida deste roteiro. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const DAQUI = path.dirname(fileURLToPath(import.meta.url));
const ROTEIRO = readFileSync(path.join(DAQUI, '..', 'scripts', 'provar-fiel-xournal-e2e.mjs'), 'utf8');

test('xournal-B1: roteiro fiel sem fixture usa o helper real e o screencapture -l', () => {
  for (const marcador of ['LEARNING_DESK_CAPTURE_FIXTURE', 'FIXTURE_CAPTURA', 'captura-prova.json', 'DESK_TEST']) {
    assert.ok(!ROTEIRO.includes(marcador), `provar-fiel-xournal-e2e: fixture removida (${marcador} não aparece)`);
  }
  assert.match(ROTEIRO, /visual-check/, 'procura o helper visual-check/windows do pai do ref153');
  assert.match(ROTEIRO, /preparar-fiel-cdp\.mjs/, 'aponta a montagem do ref153 que copia o helper');
  assert.match(ROTEIRO, /fotografarJanela\(/, 'mantém a foto real da janela do Xournal++ isolado (screencapture -l)');
  assert.match(ROTEIRO, /document\.querySelector\('#check'\)/, 'clica o #check real da fiel');
  assert.match(ROTEIRO, /#attachments/, 'espera o chip na bandeja real');
  assert.match(ROTEIRO, /xournal\.png/, 'confere o chip xournal.png');
});

test('xournal-B1: --so-captura isola a prova sem credencial (sem copia, sem modelo, sem envio)', () => {
  assert.match(ROTEIRO, /argv\.includes\('--so-captura'\)/, 'o modo sem credencial é a flag --so-captura');
  assert.match(ROTEIRO, /if \(!saida \|\| \(!soCaptura && !copia\)\)/, '--copia só é exigida fora do modo sem credencial');
  assert.match(ROTEIRO, /if \(soCaptura && copia\)/, '--so-captura recusa --copia');
  assert.match(ROTEIRO, /if \(soCaptura && modeloPedido\)/, '--so-captura recusa --modelo');
  assert.match(ROTEIRO, /helper real ausente/, 'o modo sem credencial falha nomeado se o helper não foi montado');

  const iModelo = ROTEIRO.indexOf('modeloGratisDaCopia(copia, {imagem: true})');
  const iSubir = ROTEIRO.indexOf('atual = await subir()');
  const iGate = ROTEIRO.lastIndexOf('if (!soCaptura) {', iModelo);
  assert.ok(iGate > 0 && iGate < iModelo, 'portão de custo zero fica dentro de if (!soCaptura)');
  assert.ok(iModelo < iSubir, 'portão continua antes de subir o app (varredura do modelo grátis)');

  const iEscolher = ROTEIRO.indexOf('escolherModeloGratis(atual.cdp');
  const iGateEscolher = ROTEIRO.lastIndexOf('if (!soCaptura) {', iEscolher);
  assert.ok(iGateEscolher > iSubir && iGateEscolher < iEscolher, 'connect/settings ficam dentro de if (!soCaptura)');

  const iEnvio = ROTEIRO.indexOf('const envio = await atual.cdp.avaliar');
  const iGateEnvio = ROTEIRO.lastIndexOf('if (!soCaptura) {', iEnvio);
  assert.ok(iGateEnvio > iEscolher && iGateEnvio < iEnvio, 'pergunta/Enviar/resposta ficam dentro de if (!soCaptura)');

  assert.match(ROTEIRO, /const xdgDataCopia = copia \? path\.join\(copia, 'xdg-data'\) : '';/, 'XDG da cópia é vazio sem --copia');
  assert.match(ROTEIRO, /if \(!soCaptura\) \{\s*ambiente\.XDG_DATA_HOME = xdgDataCopia;\s*ambiente\.XDG_CONFIG_HOME = xdgConfigCopia;\s*\}/,
    'XDG da cópia do login só é usado fora do modo sem credencial');
});
