// Gera os casos explícitos da dobra grego/cirílico do núcleo (#662, revisão):
// para cada code point das faixas cobertas, a dobragem é
// `toLowerCase().normalize('NFD')` do próprio JavaScript; os casos são só os
// que o ramo +32 (maiúsculas gregas/cirílicas plain) e a passagem direta não
// cobrem. Uso (em desk/): node scripts/gerar-casos-dobra.mts
// A saída vai para o match de foldChar.latin em core/fold.bend, entre o caso
// 255 e o caso _ — regenerar, nunca editar à mão.

/* +32 só onde a minúscula é a maiúscula+32 em um code point: Й (1049) fica de
   fora porque й decompõe (и+breve) — o caso explícito dele sai na geração. */
const PLUS32: ReadonlyArray<readonly [number, number]> = [[913, 929], [931, 937], [1040, 1048], [1050, 1071]];
const BLOCOS: ReadonlyArray<readonly [number, number]> = [[880, 1023], [1024, 1279]];

/** @param {number} cp @param {ReadonlyArray<readonly [number, number]>} faixas */
function emFaixa(cp: number, faixas: ReadonlyArray<readonly [number, number]>): boolean {
  return faixas.some(([lo, hi]) => cp >= lo && cp <= hi);
}

/** Conteúdo da string Bend: combining marks e não-imprimíveis escapados. */
function escapado(texto: string): string {
  return [...texto].map((char) => {
    const cp = char.codePointAt(0) ?? 0;
    return /[\p{M}\p{C}"]/u.test(char) || char === '\\' || cp < 32 ? `\\u{${cp.toString(16).toUpperCase().padStart(4, '0')}}` : char;
  }).join('');
}

/** Casos explícitos (maiúscula fora do +32 e minúscula que decompõe), por cp. */
function casosExplicitos(): Array<{cp: number, texto: string}> {
  const casos = new Map<number, string>();
  /* Sigma final (962) dobra para σ: o contexto de fim de palavra que o
     toLowerCase do JS usa por string o Bend não vê por caractere — é o
     case folding do Unicode (03C2 → 03C3). */
  casos.set(962, 'σ');
  for (const [lo, hi] of BLOCOS) {
    for (let cp = lo; cp <= hi; cp++) {
      const char = String.fromCodePoint(cp);
      const lower = char.toLowerCase();
      const dobrado = lower.normalize('NFD');
      const maiuscula = lower !== char && char.toUpperCase() === char;
      const minuscula = char.toUpperCase() !== char && lower === char;
      if (maiuscula && !(emFaixa(cp, PLUS32) && dobrado === String.fromCodePoint(cp + 32))) casos.set(cp, dobrado);
      if (minuscula && char.normalize('NFD') !== char) casos.set(cp, char.normalize('NFD'));
    }
  }
  return [...casos.entries()].map(([cp, texto]) => ({cp, texto})).sort((a, b) => a.cp - b.cp);
}

for (const {cp, texto} of casosExplicitos()) {
  process.stdout.write(`    case ${cp}:\n      "${escapado(texto)}"\n`);
}
