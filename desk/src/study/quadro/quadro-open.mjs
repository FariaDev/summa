// @ts-check
import {switchCourse} from '../../state.mjs';
import {FREE_COURSE_ID} from '../free-study-base.mjs';

/**
 * Abre a peça da matéria ativa no Quadro da Livre (#228): o host acha a sessão
 * ligada que já tem a cópia (ou cria uma) e a troca passa pelo mesmo caminho da
 * aba Livre, que invalida o connect e monta a sessão nova.
 * @param {string} pieceId id `act-…` da peça na conversa da matéria
 * @param {{navigate?: typeof switchCourse, desk?: {quadroOpenFromCourse: (id: string) => Promise<any>}}} [deps]
 * @returns {Promise<void>}
 * @example openPieceInQuadro('act-1a2b3c')
 */
export function openPieceInQuadro(pieceId,{navigate=switchCourse,desk=window.desk}={}){
 return navigate(FREE_COURSE_ID,{load:()=>desk.quadroOpenFromCourse(pieceId)});
}
