// @ts-check
/* Linha de contexto do cabeçalho do tutor (r2, "Cabeçalho e Contexto"): o PDF
   que vai com a mensagem e a página, mais a questão ativa. A matéria e a
   contagem de referências saíram — a aba já diz a matéria e o nome do PDF já
   diz quantos materiais vão. Puro: quem lê o DOM e o estado é o
   `context-dock.mjs`; este módulo só decide o texto. ADR 0003: apresentação em
   JS com teste, sem lei no núcleo. */
import {t} from './ui-text.mjs';

/**
 * Lista dos PDFs que vão juntos, um por nome com a página, no mesmo padrão
 * do rodapé do chat lateral ("Limites.pdf p. 1, Formulario.pdf p. 1", #789):
 * cada arquivo nomeado em vez de escondido num "+N". Página ausente não vira
 * "p. 0"; nome vazio sai da lista. Quem corta com reticências é o CSS do
 * rodapé (o `title` guarda a linha completa).
 * @param {Array<{name?: string, page?: number}>} pdfs
 * @returns {string}
 * @example pdfGoesList([{name: 'Limites.pdf', page: 1}, {name: 'Formulario.pdf', page: 2}]) // 'Limites.pdf p. 1, Formulario.pdf p. 2'
 */
export function pdfGoesList(pdfs = []) {
  const list = Array.isArray(pdfs) ? pdfs : [];
  return list
    .map((pdf) => {
      const file = String(pdf?.name || '').trim().replace(/\.pdf$/i, '');
      if (!file) return '';
      const at = Math.max(0, Math.trunc(Number(pdf?.page) || 0));
      return at > 0 ? `${file}, ${t('session.context.page', {page: at})}` : file;
    })
    .filter(Boolean)
    .join(' · ');
}

/**
 * Texto da linha de baixo do cabeçalho: os PDFs que vão juntos (nomeados,
 * como no lateral) e a questão ativa, separados por " · "; vazio quando não
 * há nenhum dos dois.
 * @param {{pdfs?: Array<{name?: string, page?: number}>, exercise?: string}} facts
 * @returns {string}
 * @example sessionContextLine({pdfs: [{name: 'Limites.pdf', page: 1}], exercise: 'Lista 3, questão 2'}) // 'Limites.pdf p. 1 · Lista 3, questão 2'
 */
export function sessionContextLine({pdfs = [], exercise = ''} = {}) {
  const list = Array.isArray(pdfs) ? pdfs.filter((pdf) => pdf && String(pdf.name || '').trim()) : [];
  const parts = [];
  if (list.length) parts.push(list.length > 1 ? t('session.context.pdfs', {count: list.length}) : pdfGoesList(list));
  const title = String(exercise || '').trim();
  if (title) parts.push(title);
  return parts.filter(Boolean).join(' · ');
}
