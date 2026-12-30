// @ts-check
/* Exportar o Caderno para o Anki: um arquivo de texto que o Anki importa sem
   complemento (Arquivo > Importar). Só lê os itens: não grava no Caderno e não
   leva data de revisão. */
import kindCore from './generated/errorkind.core.js';
import {kindOf} from './erros-resumo.mjs';
import {mathMatches} from './chat/stream-blocks.mjs';
import {t, text as uiText} from './ui-text.mjs';

/** @typedef {Record<string, any>} ItemDoCaderno o item da agenda, como o `studyReviewToday` entrega */

/* O modelo tem um nome por idioma do Anki; o que não existe lá é ignorado. As
   colunas do Anki vêm depois da frente e do verso, e sem `#columns`: com os
   identificadores na frente, o Anki 26.11 em inglês punha o identificador no
   campo da pergunta. */
const HEADER = ['#separator:Tab', '#html:true', '#notetype:Basic', '#notetype:Básico',
  '#deck column:3', '#tags column:4', '#guid column:5'];

const escapeHtml = (/** @type {string} */ value) => value
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const flat = (/** @type {string} */ value) => escapeHtml(value.trim()).replace(/\s+/g, ' ');
const prose = (/** @type {string} */ value) => escapeHtml(value.replace(/\\\$/g, () => '$'))
  .replace(/\t/g, ' ').replace(/\r\n?|\n/g, '<br>');

/** Um texto do Caderno como campo HTML do Anki: numa linha só, com as fórmulas
 * em `\(...\)` e `\[...\]`.
 * @param {unknown} source @returns {string}
 * @example ankiField('Se $x<1$') // 'Se \\(x&lt;1\\)'
 */
export function ankiField(source) {
  const value = String(source ?? '').trim();
  let out = '', end = 0;
  for (const match of mathMatches(value)) {
    const display = match[1] ?? match[2];
    const tex = flat(display ?? match[3] ?? match[4] ?? '');
    out += prose(value.slice(end, match.index)) + (display === undefined ? `\\(${tex}\\)` : `\\[${tex}\\]`);
    end = match.index + match[0].length;
  }
  /* Linha que começa com # é comentário para o Anki. */
  return (out + prose(value.slice(end))).replace(/^#/, '&#35;');
}

/* Baralho e etiqueta não são HTML: some o que quebraria a linha ou criaria um nível. */
const plain = (/** @type {string} */ value) => value.replace(/"/g, "'").replace(/:{2,}/g, ':').replace(/\s+/g, ' ').trim();
const tag = (/** @type {string} */ value) => plain(value).replace(/ /g, '_');

const fromBook = (/** @type {any} */ ref) => String(ref?.path || '').startsWith('livro:');

/** De onde a questão veio, sem o caminho no computador. @param {any} ref */
function sourceOf(ref) {
  /* O nome do livro é o título dele: a barra ali não é de caminho. */
  if (fromBook(ref) && ref.name) return t('review.ref.named', {name: ref.name, page: Number(ref.page) || 1});
  const name = String(ref?.name || '').split(/[\\/]/).at(-1) || '';
  if (!name) return '';
  if (String(ref.path || '').startsWith('note:')) return name.replace(/\.md$/i, '');
  return t('review.ref.named', {name: name.replace(/\.pdf$/i, ''), page: Number(ref.page) || 1});
}

/** @param {ItemDoCaderno} item */
function backOf(item) {
  const labelled = (/** @type {string} */ key, /** @type {unknown} */ value) =>
    (String(value || '').trim() ? `<b>${escapeHtml(t(key))}</b><br>${ankiField(value)}` : '');
  const answer = String(item.solution || '').trim()
    ? [ankiField(item.solution)]
    : [labelled('review.anki.tried', item.attempt), labelled('review.anki.stuck', item.difficulty)];
  const source = sourceOf(item.ref);
  return [...answer, source && `<small>${escapeHtml(source)}</small>`].filter(Boolean).join('<br><br>');
}

/** Os itens que viram cartão: os da matéria e os dos livros, como na vista "Todos".
 * @param {ItemDoCaderno[]|null} items @returns {ItemDoCaderno[]}
 * @example ankiItems([{question: ' '}]) // []
 */
export function ankiItems(items) {
  return (items || []).filter((item) => String(item.question || '').trim());
}

/** O arquivo inteiro: um baralho para a matéria e um para cada livro, que aparece
 * em todas as matérias e por isso não entra no baralho de nenhuma. O identificador do item vai na coluna do Anki que evita
 * repetir: importar de novo atualiza a nota.
 * @param {ItemDoCaderno[]} items @param {string} course o nome da matéria @returns {string}
 * @example ankiText([{id: 'a', question: 'Derive x²'}], 'Cálculo')
 */
export function ankiText(items, course) {
  const rows = items.map((item) => {
    const home = plain(fromBook(item.ref) && item.ref.name || course) || 'Summa';
    const kind = kindCore.kindFromTag(kindOf(item));
    const tags = [tag(home), kindCore.kindTag(kind) !== 'none' && tag(uiText(String(kindCore.kindLabel(kind))))];
    return [ankiField(item.question), backOf(item), `Summa::${home}`, tags.filter(Boolean).join(' '), `summa-${item.id}`].join('\t');
  });
  return [...HEADER, ...rows, ''].join('\n');
}

/** @param {string} course @example ankiFileName('Cálculo I') // 'Cálculo I, Anki.txt' */
export function ankiFileName(course) {
  const safe = course.replace(/[\\/:*?"<>|\s]+/g, ' ').replace(/^[ .]+|[ .]+$/g, '').slice(0, 60).trim();
  return `${safe || 'Summa'}, Anki.txt`;
}

let saving = false;

/** Põe o botão no fim da lista "Todos", se a matéria tem o que exportar.
 * @param {Element} view
 * @param {{items: ItemDoCaderno[]|null, course: string, save: (file: {name: string, text: string}) => Promise<{saved: boolean, file?: string}>, toast: (text: string) => void}} deps
 * @example offerAnki(view, {items, course: 'Cálculo', save: desk.reviewExport, toast});
 */
export function offerAnki(view, {items, course, save, toast}) {
  const cards = ankiItems(items);
  const list = view.querySelector('.review-all');
  if (!list || !cards.length) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'review-anki';
  button.textContent = t('review.anki.export');
  button.addEventListener('click', async () => {
    if (saving) return;
    saving = true;
    try {
      const result = await save({name: ankiFileName(course), text: ankiText(cards, course)});
      if (result?.saved) toast(t(cards.length === 1 ? 'review.anki.saved.one' : 'review.anki.saved.other', {count: cards.length}));
    } catch (error) {
      toast(/** @type {any} */ (error)?.message || String(error));
    } finally { saving = false; }
  });
  list.append(button);
}
