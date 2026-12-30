// @ts-check
/* Fix Pastas (só fixture de captura): a costura
   SUMMA_NATIVO_CAPTURA_FIXTURE do Rust e a semente '0' do harness G4.
   Limite honesto deste arquivo: o comportamento ("0" força
   indisponível, "1" força disponível, o resto vale a plataforma) é
   provado pelo teste Rust fixture_forca_o_estado_anunciado em
   conferir.rs (cargo test conferir); aqui só se confere a fiação
   (harness semeia, Rust lê a env e delega, teste Rust cobre os três
   valores). Teste que só busca texto não conta como prova de
   comportamento — por isso a prova comportamental fica no cargo. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const conferir = readFileSync(join(RAIZ, 'src-tauri/src/conferir.rs'), 'utf8');
const provaEnvs = readFileSync(join(RAIZ, 'src-tauri/src/prova_envs.rs'), 'utf8');
const harness = readFileSync(join(RAIZ, 'scripts/provar-tauri-g4.mjs'), 'utf8');
const provedores = readFileSync(join(RAIZ, 'casca-real/provedores-shim.mjs'), 'utf8');

test('fix-pastas-fixture: capturar_disponivel delega à env SUMMA_NATIVO_CAPTURA_FIXTURE via prova_envs', () => {
  assert.match(
    conferir,
    /pub fn capturar_disponivel\(\) -> bool \{\s*capturar_disponivel_de\(crate::prova_envs::captura_fixture\(\)\.as_deref\(\)\)/,
  );
  assert.match(
    provaEnvs,
    /costura_texto!\(captura_fixture, "SUMMA_NATIVO_CAPTURA_FIXTURE", any\(feature = "prova-dispositivo", debug_assertions\)\)/,
    'acessor positivo de CAPTURA_FIXTURE fica sob prova-dispositivo/debug com o literal na fronteira',
  );
});

test('fix-pastas-fixture: _de delega à regra pura com a plataforma e a captura nativa', () => {
  assert.match(conferir, /pub fn capturar_disponivel_de\(fixture: Option<&str>\) -> bool \{/);
  assert.match(conferir, /capturar_disponivel_em\(plataforma, fixture, captura_nativa\)/);
  assert.match(conferir, /Some\("0"\) => false,/);
  assert.match(conferir, /Some\("1"\) => true,/);
});

test('fix-pastas-fixture: o teste Rust comportamental cobre "0", "1" e valor estranho', () => {
  const inicio = conferir.indexOf('fn fixture_forca_o_estado_anunciado');
  assert.notEqual(inicio, -1, 'teste Rust fixture_forca_o_estado_anunciado ausente em conferir.rs');
  const corpo = conferir.slice(inicio, inicio + 1200);
  assert.match(corpo, /capturar_disponivel_de\(Some\("0"\)\)/);
  assert.match(corpo, /capturar_disponivel_de\(Some\("1"\)\)/);
  assert.match(corpo, /capturar_disponivel_em\("macos", Some\("sim"\), false\)/);
});

test("fix-pastas-fixture: o harness G4 semeia SUMMA_NATIVO_CAPTURA_FIXTURE '0' no filho", () => {
  assert.match(harness, /SUMMA_NATIVO_CAPTURA_FIXTURE: '0'/);
  assert.match(harness, /lancarAppIsolado\(iso, BINARIO/);
});

test('fix-pastas-fixture: provedores segue sem o stub ready inventado (decisão do Duet)', () => {
  assert.doesNotMatch(provedores, /INTEGRACOES_SEM_SERVE/);
});
