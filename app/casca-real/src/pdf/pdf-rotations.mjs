// @ts-check
import pdfPage from '../generated/pdfpageview.core.js';
import {toNat} from '../bend-nat.mjs';

// Orientação por documento (voltas do USUÁRIO, 90° cada): o mapa fica no
// runtime/per-curso e sobrevive à troca de leitor e de matéria; o `docMemo`
// cobre o retorno ao mesmo PDF na mesma sessão. A normalização/validação mora
// no núcleo (`core/pdfpageview.bend`): aqui só entra o que o ciclo aceita.
/** @type {Map<string, number>} */
const pdfRotations=new Map();

// Mesmo contrato estrito do main (`sanitizeRotation`): só número inteiro do
// ciclo entra; string ("90"), fração (90.5) ou qualquer lixo vira 0, sem
// exceção — o snapshot legado de `pdfs[]` chega cru aqui (o main não o sanea).
/** @param {unknown} value ângulo recebido do leitor ou do snapshot
 * @example normalizeRotation(90) // 90
 */
export function normalizeRotation(value){
 if(typeof value!=='number'||!Number.isInteger(value)||value<0||value>270)return 0;
 try{return Number(pdfPage.rotationNormalize(toNat(value)));}catch{return 0;}
}

/** Copia a orientação por caminho para salvar junto do layout.
 * @returns {Record<string, number>}
 * @example const rotations = pdfRotationsSnapshot();
 */
export function pdfRotationsSnapshot(){
 const out={};
 for(const [path,rotation] of pdfRotations)out[path]=rotation;
 return out;
}

/** Substitui o mapa ao restaurar o layout de uma matéria.
 * @param {unknown} value snapshot persistido
 * @example restorePdfRotations({'/lista.pdf': 90});
 */
export function restorePdfRotations(value){
 pdfRotations.clear();
 if(!value||typeof value!=='object'||Array.isArray(value))return;
 for(const [path,rotation] of Object.entries(value)){
  if(!path||path==='__proto__')continue;
  const r=normalizeRotation(rotation);
  if(r)pdfRotations.set(path,r);
 }
}

/** Guarda a volta do usuário; zero remove o caminho do snapshot.
 * @param {string} path caminho do PDF
 * @param {number} rotation ângulo em graus
 * @example rememberPdfRotation('/lista.pdf', 90);
 */
export function rememberPdfRotation(path,rotation){
 if(!path)return;
 const r=normalizeRotation(rotation);
 if(r)pdfRotations.set(path,r);else pdfRotations.delete(path);
}

/** Recupera a volta lembrada ou a orientação padrão.
 * @param {string} path caminho do PDF
 * @example pdfRotationFor('/lista.pdf') // 0 se ainda não foi girado
 */
export function pdfRotationFor(path){return pdfRotations.get(path)??0;}
