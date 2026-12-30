// @ts-check
import {loadImageAttachment, MAX_ATTACH} from '../chat/chat-attachments.mjs';
import {MAX_CHAT_PDFS} from '../chat/chat-pdf.mjs';
import {isPdfFile} from '../pdf/pdf-drop.mjs';
import {toast} from '../state.mjs';
import {t} from '../ui-text.mjs';
import {icon} from '../../icons.mjs';

/* Referências do "PDF pelo tutor" (pedido do Lucas, 2026-12-04): imagens e
   PDFs que o tutor usa como base do material (a foto de uma lista, a página de
   um livro, o PDF da aula). Ficam só no diálogo, fora da bandeja do composer,
   e vão junto com o pedido pelo mesmo caminho dos anexos do chat: imagem como
   data URL (a mesma leitura e redução da bandeja) e PDF registrado pelo main
   (`attachChatPDF`). O markup nasce aqui porque o `index.html` só encolhe. */

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

/** @type {{images: Array<{dataUrl: string, mimeType: string, name: string}>, pdfs: Array<{name: string, path: string, pages: number}>}} */
let refs = {images: [], pdfs: []};
let generation = 0;

const MARKUP = `
<div class="tutor-pdf-refs" id="tutor-pdf-refs">
 <div class="tutor-pdf-refs-head">
  <span id="tutor-pdf-refs-label" data-i18n="free.tutorPdf.refs">Referências (opcional)</span>
  <button type="button" id="tutor-pdf-attach" aria-describedby="tutor-pdf-refs-hint"></button>
 </div>
 <p class="fine" id="tutor-pdf-refs-hint" data-i18n="free.tutorPdf.refsHint">O tutor usa como base: a foto de uma lista, a página de um livro, o PDF da aula.</p>
 <ul class="tutor-pdf-ref-list" id="tutor-pdf-ref-list" aria-labelledby="tutor-pdf-refs-label" hidden></ul>
 <input type="file" id="tutor-pdf-ref-input" accept="${IMAGE_TYPES.join(',')},application/pdf,.pdf" multiple hidden>
</div>`;

function paint() {
  const button = document.getElementById('tutor-pdf-attach');
  if (button) button.innerHTML = `${icon('paperclip')}<span>${t('free.tutorPdf.refsAdd')}</span>`;
  const list = document.getElementById('tutor-pdf-ref-list');
  if (!list) return;
  const items = [
    ...refs.images.map((item, index) => ({key: `img-${index}`, name: item.name, kind: 'image', thumb: item.dataUrl})),
    ...refs.pdfs.map((item, index) => ({key: `pdf-${index}`, name: item.name, kind: 'pdf', thumb: ''})),
  ];
  list.hidden = !items.length;
  list.replaceChildren(...items.map((item) => {
    const row = document.createElement('li');
    row.className = 'tutor-pdf-ref';
    const mark = document.createElement('span');
    mark.className = 'tutor-pdf-ref-thumb';
    mark.setAttribute('aria-hidden', 'true');
    if (item.thumb) {
      const img = document.createElement('img');
      img.src = item.thumb;
      img.alt = '';
      mark.append(img);
    } else mark.innerHTML = icon('file');
    const name = document.createElement('span');
    name.className = 'tutor-pdf-ref-name';
    name.textContent = item.name;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'icon-btn tutor-pdf-ref-remove';
    remove.dataset.ref = item.key;
    remove.textContent = '×';
    remove.setAttribute('aria-label', t('free.tutorPdf.refsRemove', {name: item.name}));
    remove.title = remove.getAttribute('aria-label') || '';
    row.append(mark, name, remove);
    return row;
  }));
}

/** @param {FileList|File[]|null} list */
async function addFiles(list) {
  const gen = generation;
  const files = [...(list || [])];
  for (const file of files) {
    if (gen !== generation) return;
    if (IMAGE_TYPES.includes(file.type)) {
      if (refs.images.length >= MAX_ATTACH) { toast(t('pdf.attach.max', {max: MAX_ATTACH})); continue; }
      const item = await loadImageAttachment(file, () => gen !== generation);
      if (item) refs.images.push(item);
    } else if (isPdfFile(file)) {
      if (refs.pdfs.length >= MAX_CHAT_PDFS) { toast(t('chatpdf.max', {max: MAX_CHAT_PDFS})); continue; }
      try {
        const info = await /** @type {any} */ (window).desk.attachChatPDF(file);
        if (gen !== generation) return;
        if (!info?.path) { toast(t('chatpdf.unreadable', {name: file.name || 'PDF'})); continue; }
        if (!refs.pdfs.some((item) => item.path === info.path)) refs.pdfs.push({name: info.name || file.name || 'PDF', path: info.path, pages: Math.max(1, Math.trunc(Number(info.pages)) || 1)});
      } catch (error) { toast(/** @type {Error} */ (error)?.message || t('chatpdf.unreadable', {name: file.name || 'PDF'})); }
    } else toast(t('chatpdf.onlyPdfOrImage'));
  }
  if (gen === generation) paint();
}

/**
 * Monta o bloco de referências no diálogo, uma vez só.
 * @returns {boolean} true quando o markup entrou agora
 * @example mountTutorPdfRefs();
 */
export function mountTutorPdfRefs() {
  const request = document.getElementById('tutor-pdf-request')?.closest('label');
  if (!request || document.getElementById('tutor-pdf-refs')) return false;
  request.insertAdjacentHTML('afterend', MARKUP);
  const input = /** @type {HTMLInputElement|null} */ (document.getElementById('tutor-pdf-ref-input'));
  document.getElementById('tutor-pdf-attach')?.addEventListener('click', () => input?.click());
  input?.addEventListener('change', () => { void addFiles(input.files ? [...input.files] : []); input.value = ''; });
  document.getElementById('tutor-pdf-ref-list')?.addEventListener('click', (event) => {
    const button = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (event.target).closest?.('[data-ref]'));
    if (!button) return;
    const [kind, at] = String(button.dataset.ref).split('-');
    if (kind === 'img') refs.images.splice(Number(at), 1);
    else refs.pdfs.splice(Number(at), 1);
    paint();
    document.getElementById('tutor-pdf-attach')?.focus();
  });
  /* Soltar arquivos no diálogo também anexa. */
  const dialog = document.getElementById('tutor-pdf-dialog');
  dialog?.addEventListener('dragover', (event) => { if (event.dataTransfer?.types?.includes('Files')) event.preventDefault(); });
  dialog?.addEventListener('drop', (event) => {
    if (!event.dataTransfer?.files?.length) return;
    event.preventDefault();
    event.stopPropagation();
    void addFiles([...event.dataTransfer.files]);
  });
  paint();
  return true;
}

/**
 * Esvazia as referências (ao abrir o diálogo de novo).
 * @returns {void}
 * @example resetTutorPdfRefs();
 */
export function resetTutorPdfRefs() {
  generation += 1;
  refs = {images: [], pdfs: []};
  paint();
}

/**
 * As referências de agora, para o envio.
 * @returns {{images: Array<{dataUrl: string, mimeType: string, name: string}>, pdfs: Array<{name: string, path: string, pages: number}>}}
 * @example const {images, pdfs} = tutorPdfRefs();
 */
export function tutorPdfRefs() {
  return {images: [...refs.images], pdfs: [...refs.pdfs]};
}

/** Repinta os rótulos na troca de idioma. @returns {void} */
export function paintTutorPdfRefs() { paint(); }
