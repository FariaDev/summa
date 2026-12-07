// @ts-check
/* Palavra partida no fim da linha do PDF (#518): "illus-" + "trations" é
   "illustrations", não "illus-trations". Só se junta quando o pedaço de trás
   começa em minúscula; um prefixo que o idioma escreve sempre com hífen
   ("well-known", "non-linear") mantém o hífen. */
const COM_HIFEN=new Set(['non','self','well','cross','multi','semi','anti','state','real','long','short','high','low','least','large','small','ex','quasi','pseudo']);

/**
 * Une o fim de uma linha ao começo da seguinte.
 * @param {string} anterior @param {string} seguinte
 * @example unirLinhas('illus-','trations in the paper'); // 'illustrations in the paper'
 */
export function unirLinhas(anterior,seguinte) {
 const palavra=/(\p{L}{2,})-$/u.exec(anterior)?.[1];
 if(!palavra||!/^\p{Ll}/u.test(seguinte))return anterior+' '+seguinte;
 return COM_HIFEN.has(palavra.toLowerCase())?anterior+seguinte:anterior.slice(0,-1)+seguinte;
}

/**
 * Junta as linhas de um parágrafo em um texto só, unindo as palavras partidas.
 * @param {string[]} linhas
 * @example juntarLinhas(['for fur-','ther reading']); // 'for further reading'
 */
export function juntarLinhas(linhas) {
 return linhas.reduce((texto,linha,i)=>i?unirLinhas(texto,linha):linha,'');
}

/**
 * Corrige o texto que um índice antigo guardou ("illus- trations").
 * @param {string} texto
 * @example corrido('statistically sig- nificant'); // 'statistically significant'
 */
export function corrido(texto) {
 return texto.replace(/(\p{L}{2,}-) (\p{Ll})/gu,(_,antes,depois)=>unirLinhas(antes,depois));
}
