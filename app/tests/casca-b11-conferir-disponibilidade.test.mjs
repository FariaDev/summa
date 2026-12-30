// @ts-check
/* Regressão do achado Rust A1, atualizada pelas fatias capturar-Windows,
   xournal-disponivel-fiel e xournal-captura-fiel: no porte o botão fica
   disponível no macOS quando a captura nativa compilada funciona —
   equivalente ao helper `visual-check/windows` da fiel
   (`boot-host.mts:236,239`) —; Windows sempre pode; o resto não. A prova
   comportamental por ambiente fake roda no cargo
   (`decisao_pura_segue_a_regra_da_fiel`); aqui só se confere a fiação da
   fonte e o texto de plataforma. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const fonte = readFileSync(join(RAIZ, 'src-tauri/src/conferir.rs'), 'utf8');

test('xournal-captura-fiel: disponibilidade segue a captura nativa compilada por plataforma', () => {
  assert.match(fonte, /cfg!\(any\(target_os = "macos", target_os = "windows"\)\)/);
  assert.match(fonte, /"windows" => true,\s*"macos" => captura_nativa,/);
  assert.doesNotMatch(fonte, /helper_visual_check_em/);
  assert.doesNotMatch(fonte, /raizes_helper_visual_check/);
});

test('capturar-Windows: o texto de plataforma é o fiel nos dois idiomas', () => {
  assert.match(fonte, /ERRO_PLATAFORMA: &str = "Conferir está disponível no macOS e no Windows\."/);
  assert.match(fonte, /ERRO_PLATAFORMA_EN: &str = "Check is available on macOS and Windows\."/);
});
