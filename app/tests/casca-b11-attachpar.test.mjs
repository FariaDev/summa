// @ts-check
/* B.11 par visual attachChatPDF: a sonda `attachpar` entrega o PDF
   sintético à bandeja pela entrega real do drop nativo
   (`tratarPdfSoltado`) e a `attachparimg` entrega a imagem pelo mesmo
   drop DOM; as duas guardam a matéria sintética antes. Aqui só a
   fiação (allowlist Rust + dispatch + artefato + roteiros com a guarda
   de isolamento); o gesto em janela é provado pelas capturas do par
   (`capturar-153-b11attach.mjs` / `provar-tauri-b11attach.mjs`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {modoDeProvaAceito} from './apoio-modos-prova.mjs';

test('sonda attachpar: Rust aceita os modos, shim despacha e o artefato carrega a sonda', () => {
  assert.ok(modoDeProvaAceito('attachpar'), 'lado_prova_de aceita attachpar');
  assert.ok(modoDeProvaAceito('attachparimg'), 'lado_prova_de aceita attachparimg');
  const shim = fs.readFileSync(new URL('../casca-real/shim-boot.mjs', import.meta.url), 'utf8');
  assert.match(shim, /modo === 'attachpar' \| \| modo === 'attachparimg'|modo === 'attachpar' \|\| modo === 'attachparimg'/, 'o dispatch chama a sonda attachpar');
  assert.match(shim, /sondarProvaAttachPar/, 'a sonda existe no shim');
  assert.match(shim, /tratarPdfSoltado\(\{/, 'a sonda entrega pela entrega do drop nativo');
  assert.match(shim, /guarda sintetica visivel=/, 'a sonda guarda a matéria sintética antes de entregar');
  const cascaHtml = fs.readFileSync(new URL('../casca.html', import.meta.url), 'utf8');
  assert.match(cascaHtml, /sondaAttachPar/, 'bloco embutido carrega a sonda attachpar');
});

test('roteiros do par attach: isolamento obrigatório nos dois lados', () => {
  for (const nome of ['capturar-153-b11attach.mjs', 'provar-tauri-b11attach.mjs']) {
    const roteiro = fs.readFileSync(new URL(`../scripts/${nome}`, import.meta.url), 'utf8');
    assert.match(roteiro, /criarBaseIsolada/, `${nome} cria a base isolada`);
    assert.match(roteiro, /exigirMateriaSintetica|conferirSementeSintetica/, `${nome} exige a matéria sintética`);
    assert.match(roteiro, /aula-sintetica\.pdf/, `${nome} usa o PDF sintético da fatia`);
  }
  const fiel = fs.readFileSync(new URL('../scripts/capturar-153-b11attach.mjs', import.meta.url), 'utf8');
  assert.match(fiel, /argumentosElectronIsolados/, 'fiel lança com --user-data-dir da base isolada');
  assert.match(fiel, /setFileInputFiles/, 'fiel anexa pelo <input> real do composer via CDP');
  const porte = fs.readFileSync(new URL('../scripts/provar-tauri-b11attach.mjs', import.meta.url), 'utf8');
  assert.match(porte, /attachparimg/, 'porte aceita o gesto imagem da sonda');
  assert.match(porte, /2382|1191/, 'porte semeia bounds 1191×763 (=2382×1526)');
});
