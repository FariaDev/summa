// @ts-check
/* Letra de mão em traços, para a cena em que a conta é escrita: cada letra é o
   caminho da caneta, na grade da fonte Summa Mao (160 de corpo). */

/** Largura e traços. @type {Record<string, [number, ...string[]]>} */
const LETRAS = {
  i:[34,'M34 71C31 84 30 100 34 110','M37 49L37.6 51'],
  g:[54.2,'M52 72C38 68 29 84 29 98C29 108 36 113 42 110C50 107 55 102 54 94C53 86 51 78 52 73C57 84 60 104 63 122C66 146 54 156 33 157'],
  '(':[49.6,'M58 40C45 52 38.5 72 38.5 90C38.5 108 45 122 57 131'],
  x:[61.1,'M29.5 68C42 76 58 98 72 110.5','M71 69L32 110.5'],
  ')':[44.8,'M33.5 41C48 44 54 56 53 74C52 96 45 118 37 134'],
  '=':[64,'M32 77.5C44 75 56 74 69 74','M32 101C48 101 62 100 75.5 97'],
  e:[56.2,'M36 84C48 85 62 82 63 75C64 69 57 67 50 67C38 67 31 76 31 87C31 99 39 107 50 107C58 107 63 102 67 97'],
  c:[57.9,'M61 75C59 67 48 68 42 73C34 80 31 91 32 98C34 107 42 110 50 108C59 106 66 102 72 98'],
  o:[64.6,'M59 71C52 64 44 66 39 74C33 84 32 96 35 104C39 113 49 115 57 111C67 106 73 96 73 87C73 78 69 71 61 69'],
  s:[54.2,'M60.5 70C59 60 47 60 39 66C31 72 31 80 38 85C46 91 66 99 65.5 111C65 121 45 123 28.5 123'],
  n:[67.8,'M31.5 65.5C36 75 37 95 38 109.5C44 98 52 69 61.5 69C71 69 76 88 79.5 103'],
  u:[65.6,'M35 70C31 84 28 112 40 112C52 112 66 92 69 72C69 88 72 104 76 116'],
  v:[64.6,'M30 71C36 78 42 97 47.5 109L75 60'],
  "'":[15.5,'M30.5 49.5L26 69'],
  '+':[68.8,'M55.5 59C54 76 56 96 58 112.5','M29.5 91C46 87 64 86 80.5 86'],
  '−':[64,'M32 90L53 85.5L75 88'],
  2:[62.4,'M29 63.5C38 57 57 53 57.5 65C58 78 42 94 33.5 105.5L78 100'],
};
const ESPACO = 44.8;

/**
 * Um texto em traços; `^x` sobe.
 * @param {string} texto @param {number} x @param {number} y a linha de base @param {number} corpo
 * @returns {string} o conteúdo de um `<g>`
 * @example tracos('u = e^x', 52, 131, 33)
 */
export function tracos(texto, x, y, corpo) {
  let saida = '', sobe = false;
  for (const letra of texto) {
    if (letra === '^') { sobe = true; continue; }
    const escala = (sobe ? 0.62 : 1) * corpo / 160, base = sobe ? y - corpo * 0.3 : y;
    const [largura, ...caminhos] = LETRAS[letra] || [ESPACO];
    for (const d of caminhos) {
      saida += `<path d="${d}" transform="translate(${(x - 20 * escala).toFixed(1)} ${(base - 140 * escala).toFixed(1)}) scale(${escala.toFixed(4)})" pathLength="1"/>`;
    }
    x += largura * escala;
    sobe = false;
  }
  return saida;
}
