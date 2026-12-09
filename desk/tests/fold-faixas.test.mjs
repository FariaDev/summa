// @ts-check
/* Matriz completa da dobra grego/cirílica no artefato gerado (#662, revisão):
   para toda letra casada dos blocos que o wordChar aceita, maiúscula e
   minúscula dobram para o mesmo valor em NFC e em NFD. As faixas espelham
   desk/scripts/gerar-casos-dobra.mts (fonte da tabela em core/fold.bend). */
import test from 'node:test';
import assert from 'node:assert/strict';
import reviewCore from '../src/generated/review.core.js';

const normalize = reviewCore['fold:normalize'];
const proposalNote = reviewCore.proposalNote;
const BLOCOS = [[880, 1023], [1024, 1279]];

/* Só pares recíprocos de caixa (toLowerCase da maiúscula é a minúscula):
   as variantes-símbolo ϐϑϕϖϰϱϵ o JS maiuscula para a capital plain, mas são
   glifos, não pares de caixa — ficam fora da matriz de propósito. */
/** @param {number} cp */
function parDeCaixa(cp) {
  if (cp === 962) return ['Σ', 'ς'];
  const char = String.fromCodePoint(cp);
  const lower = char.toLowerCase();
  const upper = char.toUpperCase();
  if (lower !== char && upper === char && [...lower].length === 1) return [char, lower];
  if (upper !== char && lower === char && [...upper].length === 1 && upper.toLowerCase() === char) return [upper, char];
  return null;
}

test('toda letra grego/cirílica dobra igual em maiúscula/minúscula, NFC e NFD', () => {
  let pares = 0;
  for (const [lo, hi] of BLOCOS) {
    for (let cp = lo; cp <= hi; cp++) {
      const par = parDeCaixa(cp);
      if (!par) continue;
      pares++;
      const [upper, lower] = par;
      const esperado = normalize(lower.normalize('NFC'));
      for (const forma of ['NFC', 'NFD']) {
        assert.equal(normalize(upper.normalize(forma)), esperado, `U+${cp.toString(16).toUpperCase()} maiúscula em ${forma}`);
        assert.equal(normalize(lower.normalize(forma)), esperado, `U+${cp.toString(16).toUpperCase()} minúscula em ${forma}`);
      }
    }
  }
  assert.ok(pares > 200, `esperava >200 pares casados, vieram ${pares}`);
});

/* Caso provado na revisão: Ё≠ё, Й≠й, Ώ≠ώ e a nota com й em NFD voltando vazia. */
test('casos provados da revisão dobram e a nota com й em NFD volta inteira', () => {
  for (const [upper, lower] of [['Ё', 'ё'], ['Й', 'й'], ['Ώ', 'ώ']]) {
    assert.equal(normalize(upper), normalize(lower), `${upper}≠${lower}`);
    assert.equal(normalize(upper.normalize('NFD')), normalize(lower.normalize('NFD')), `${upper}≠${lower} em NFD`);
  }
  const talk = `ontem eu tentei ${'й'.normalize('NFD')} e parei`;
  assert.equal(proposalNote('eu tentei й', talk), 'eu tentei й');
});
