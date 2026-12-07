/* Símbolos que o texto extraído de uma fórmula costuma deixar: operadores e
   letras gregas, mais os caracteres privados e o de substituição que as fontes
   matemáticas viram quando o PDF não traz o mapeamento. */
const SIMBOLOS=/[∑∏∫∮√∞≈≠≤≥±∓×÷∂∇∈∉⊂⊆∪∩→⇒⇔∀∃αβγδεζηθλμνξπρσφχψωΔΘΛΞΠΣΦΨΩ-�]/g;
const IGUAIS=/=/g;

/**
 * Diz se o texto lido de uma página mostra sinais de fórmula, onde o texto
 * extraído pode vir embaralhado. Falso positivo só acrescenta um aviso.
 * @example temSinaisDeFormula('x = ∑ a_i') // false: um símbolo só não basta
 */
export function temSinaisDeFormula(texto: unknown): boolean{
 if(typeof texto!=='string'||!texto)return false;
 const simbolos=(texto.match(SIMBOLOS)||[]).length;
 const iguais=(texto.match(IGUAIS)||[]).length;
 return simbolos>=3||iguais>=4||(simbolos>=1&&iguais>=2);
}
