// @ts-check
/* O papel de cada PDF (redesenho, nº 31): sem escolha, ele segue o tema; a
   escolha feita no menu da folha fica guardada por caminho. Só a exibição muda:
   o arquivo e o recorte que vai ao tutor continuam os mesmos. */
import {sanitizePdfPapers} from '../tabs-model.mjs';

/** @type {Map<string, 'dark'|'light'>} */
const papers = new Map();

/**
 * A matéria entrou. Sem o campo, o estado é da 1.5.3: `invert: true` foi escolha
 * do aluno e vira papel escuro. `invert: false` era o padrão dela, gravado mesmo
 * por quem nunca tocou no botão, então não conta como escolha.
 * @param {unknown} saved @param {({path?: string|null, invert?: boolean}|null|undefined)[]} [pdfs]
 * @returns {void}
 * @example restorePdfPapers(null, [{path: '/m/Lista.pdf', invert: true}]);
 */
export function restorePdfPapers(saved, pdfs = []) {
  papers.clear();
  const known = sanitizePdfPapers(saved);
  if (known) for (const [path, paper] of Object.entries(known)) papers.set(path, paper);
  else for (const pdf of pdfs) if (pdf?.path && pdf.invert === true) papers.set(pdf.path, 'dark');
}

/** @returns {Record<string, 'dark'|'light'>} */
export function pdfPapersSnapshot() {
  return Object.fromEntries(papers);
}

/** @param {string|null|undefined} path @param {boolean} darkTheme @returns {boolean}
 * @example pdfPaperDark('/m/Lista.pdf', true) // true, sem escolha guardada */
export function pdfPaperDark(path, darkTheme) {
  const chosen = path ? papers.get(path) : undefined;
  return chosen ? chosen === 'dark' : darkTheme;
}

/** Guarda a escolha. Escolher o mesmo que o tema já dá apaga a exceção: o PDF
 * volta a acompanhar o tema.
 * @param {string} path @param {boolean} dark @param {boolean} darkTheme @returns {void}
 * @example choosePdfPaper('/m/Lista.pdf', false, true); */
export function choosePdfPaper(path, dark, darkTheme) {
  if (dark === darkTheme) papers.delete(path);
  else papers.set(path, dark ? 'dark' : 'light');
}

/** O aluno pediu papel escuro neste PDF? É o que a 1.5.3 lê em `invert`.
 * @param {string|null|undefined} path @returns {boolean} */
export function pdfPaperChosenDark(path) {
  return !!path && papers.get(path) === 'dark';
}
