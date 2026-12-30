// @ts-check
/* As menções `@` da mensagem (`mentions-host.cjs` da 1.5.3): confere os ids que
   a janela mandou e monta a instrução que segue a fala. Quem vale, o teto e o
   cabeçalho são do núcleo (`core/toolmentions.bend`); o texto é o de
   `mention.<id>.instruction` do catálogo, no idioma do tutor. Chega ao shim
   embutido por `nucleos-casca.mjs`. */
import core from './src/generated/toolmentions.core.js';

/** @type {Record<string, Record<string, string>>} */
export const INSTRUCOES_MENCAO = {
  'pt-BR': {
    geogebra: 'O aluno pediu a ferramenta geogebra: use-a nesta resposta, em vez de só descrever a construção.',
    atividade: 'O aluno pediu uma atividade: use a ferramenta criar_atividade com kind "atividade" nesta resposta, para ele prever e conferir.',
    visualizar: 'O aluno pediu uma visualização: use a ferramenta criar_atividade com kind "visualizacao" nesta resposta.',
    pdf: 'O aluno pediu um PDF: use a ferramenta criar_pdf nesta resposta.',
  },
  en: {
    geogebra: 'The student asked for the geogebra tool: use it in this reply instead of only describing the construction.',
    atividade: 'The student asked for an activity: use the criar_atividade tool with kind "atividade" in this reply, so they can predict and check.',
    visualizar: 'The student asked for a visualization: use the criar_atividade tool with kind "visualizacao" in this reply.',
    pdf: 'The student asked for a PDF: use the criar_pdf tool in this reply.',
  },
};

const Nil = {$: 'Nil'};
const paraLista = (/** @type {any[]} */ itens) => itens.reduceRight((tail, head) => ({$: 'Con', head, tail}), Nil);
const daLista = (/** @type {any} */ no) => { const itens = []; for (let atual = no; atual?.$ === 'Con'; atual = atual.tail) itens.push(atual.head); return itens; };

/**
 * O bloco apenso à fala; vazio sem menção. Id que a Mesa não oferece recusa o
 * envio: a janela só manda o que a lista mostrou.
 * @param {unknown} bruto @param {string} idioma o do tutor
 * @returns {string}
 * @example blocoDeMencoes(['pdf'], 'pt-BR')
 *   // '\n\n[Ferramenta pedida na Mesa: pdf]\nO aluno pediu um PDF: use a ferramenta criar_pdf nesta resposta.'
 */
export function blocoDeMencoes(bruto, idioma) {
  if (bruto === undefined || bruto === null) return '';
  if (!Array.isArray(bruto)) throw new Error(`Menções inválidas: ${JSON.stringify(bruto)}; esperado uma lista de ids de ferramenta.`);
  const oferecidas = daLista(core.offered(true)).map((ferramenta) => ferramenta.id);
  /** @type {any} */
  let ids = Nil;
  for (const id of bruto) {
    if (typeof id !== 'string' || !oferecidas.includes(id)) throw new Error(`Ferramenta ${JSON.stringify(id)} desconhecida; esperado um de ${oferecidas.join(', ')}.`);
    ids = core.addId(ids, id);
  }
  const textos = INSTRUCOES_MENCAO[idioma === 'en' ? 'en' : 'pt-BR'];
  const validas = daLista(ids);
  return validas.length ? core.instructionBlock(ids, paraLista(validas.map((id) => textos[id]))) : '';
}
