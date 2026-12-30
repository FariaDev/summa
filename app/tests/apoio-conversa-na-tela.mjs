// @ts-check
import {SESSAO_TUTOR} from '../casca-real/tutor-fake.mjs';
import {uuidDoCaminhoConversa} from '../casca-real/loja-sessoes.mjs';

let ultima = SESSAO_TUTOR;
/** O pedido como o Rust o entrega quando quem chama é a conversa que está na tela.
 * @param {any} desk @param {any} pedido */
export async function daTela(desk, pedido) {
  try { ultima = uuidDoCaminhoConversa((await desk.activityScope()).conversationId) || SESSAO_TUTOR; } catch { /* navegando: segue a de antes */ }
  return {conversa: ultima, ...pedido};
}
