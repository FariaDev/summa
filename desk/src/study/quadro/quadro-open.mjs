// @ts-check
import {switchCourse} from '../../state.mjs';
import {FREE_COURSE_ID} from '../free-study-base.mjs';

/**
 * Abre a peça da matéria ativa no Quadro da Livre (#228): o host acha a sessão
 * ligada que já tem a cópia (ou cria uma) e a troca passa pelo mesmo caminho da
 * aba Livre, que invalida o connect e monta a sessão nova.
 * @param {string} pieceId id `act-…` da peça na conversa da matéria
 * @param {{navigate?: typeof switchCourse, desk?: {quadroOpenFromCourse: (id: string, state?: object) => Promise<any>}, pendingState?: object}} [deps]
 *   `pendingState`: o estado que o card não conseguiu gravar antes de abrir.
 * @returns {Promise<void>}
 * @example openPieceInQuadro('act-1a2b3c', {pendingState: {values: {passo: 9}, attempt: null}})
 */
export function openPieceInQuadro(pieceId,{navigate=switchCourse,desk=window.desk,pendingState}={}){
 return navigate(FREE_COURSE_ID,{load:()=>pendingState===undefined?desk.quadroOpenFromCourse(pieceId):desk.quadroOpenFromCourse(pieceId,pendingState)});
}
