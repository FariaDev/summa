// @ts-check
/* O que a busca única (⌘K) acha no disco: sessões, conversas à parte, Livre,
   Caderno, anotações e materiais enquanto a pessoa digita; o texto dos PDFs de
   uma matéria só quando ela pede, porque ler PDF demora. Quem lê e autoriza é o
   host (`studySearch`); aqui só entram a espera, a ordem das respostas e as
   linhas. */
import {readableMath} from './readable-math.mjs';
import searchCore from './generated/studysearch.core.js';
import {currentLanguage, t, text} from './ui-text.mjs';
import {displayCourseName} from './study/free-names.mjs';
import {foldSearch} from './pdf/pdf-find.mjs';

const MIN_QUERY = Number(searchCore.minQueryChars());
const MAX_HITS = Number(searchCore.maxHits());
export const WAIT_MS = 180;
/** @type {Record<string, string>} */
const SECTION_OF = {conversa: 'sessions', lateral: 'sessions', livre: 'sessions', caderno: 'notes', nota: 'notes', materia: 'pdfs', pdf: 'pdfs'};
const STUDY_SOURCES = Object.keys(SECTION_OF).filter((source) => source !== 'pdf');

/** @typedef {{id: string, name: string}} Course */
/** @typedef {{id: string, source: string, title?: string, fileName?: string, courseId?: string, courseName?: string, topic?: string,
 *   favorite?: boolean, role?: string, page?: number, when?: number, snippet?: string, openable?: boolean}} Hit */
/** @typedef {{search: (payload: {query: string, scope: {sources: string[], courses?: string[]}}) => Promise<{hits?: Hit[], truncated?: boolean}>,
 *   cancel?: () => void,
 *   open: (hit: Hit, options?: {annotate?: boolean}) => Promise<any>, courses: () => Course[], currentCourseId: () => string,
 *   blocked: () => string, waitMs?: number}} StudiesHost */
/** @typedef {ReturnType<typeof createPaletteStudies>} PaletteStudies */

/** @param {number|undefined} when @returns {string} */
function dayOf(when) {
  const stamp = Number(when);
  if (!Number.isFinite(stamp) || stamp <= 0) return '';
  return new Date(stamp).toLocaleDateString(currentLanguage(), {day: '2-digit', month: '2-digit'});
}

/** @param {string|undefined} name @returns {string} */
export const pdfLabel = (name) => String(name || '').replace(/\.pdf$/i, '');

/** A conversa de um achado (`cv:<conversa>:<mensagem>`; `:t` é o título), ou '' se não é de conversa.
 * @param {Hit} hit @returns {string} */
const sessionOf = (hit) => (SECTION_OF[hit.source] === 'sessions' ? hit.id.slice(0, hit.id.lastIndexOf(':')) : '');

/** O trecho sem as marcas do Markdown e com a fórmula legível, como na conversa.
 * @param {string} said @returns {string} @example plainSnippet('a **soma** de $x^2$') // 'a soma de x²' */
export function plainSnippet(said) {
  return readableMath(said)
    .replace(/\*\*|__|`+/g, '')
    .replace(/(^|\n|…)[ \t]*(?:#{1,6}|[-*>])[ \t]+/g, '$1');
}

/** Um achado como linha da busca: o nome, o trecho e, à direita, de onde veio.
 * @param {Hit} hit @param {string} currentCourseId
 * @returns {{label: string, sub: string, when: string, section: string}}
 * @example hitRow({id: 'pd:a:2', source: 'pdf', fileName: 'Lista.pdf', page: 2, snippet: 'limite'}, 'calc');
 */
export function hitRow(hit, currentCourseId) {
  const course = hit.courseId && hit.courseId !== currentCourseId ? displayCourseName({id: hit.courseId, name: hit.courseName}) : '';
  const kind = hit.source === 'lateral' ? t('search.source.side') : hit.source === 'nota' ? t('search.source.note') : '';
  const role = hit.role === 'user' || hit.role === 'assistant' ? t(`search.role.${hit.role}`) : '';
  const material = hit.source === 'materia';
  const fallback = hit.source === 'nota' ? t('search.title.notes') : hit.source === 'caderno' ? t('search.title.review') : t('session.untitled');
  const facts = [
    hit.favorite ? t('search.favorite') : '',
    kind,
    course,
    hit.topic ? t('search.topic', {topic: hit.topic}) : '',
    role,
    hit.page ? t('palette.page', {page: hit.page}) : '',
    hit.source === 'pdf' || material ? '' : dayOf(hit.when),
  ];
  const label = pdfLabel(material ? hit.snippet : hit.source === 'pdf' || hit.source === 'nota' ? hit.fileName || hit.title : readableMath(hit.title || '') || hit.fileName) || fallback;
  /* Achado pelo título: o trecho seria o próprio título de novo. */
  /* O texto da anotação começa pelo nome do PDF, que já é o título da linha. */
  const lead = hit.source === 'nota' && hit.fileName ? hit.fileName : '';
  const said = String(hit.snippet || '');
  const snippet = plainSnippet(lead && said.startsWith(lead) ? said.slice(lead.length).trim() : said);
  const sub = material || foldSearch(snippet) === foldSearch(label) ? '' : snippet;
  return {
    label,
    sub,
    when: facts.filter(Boolean).join(' · '),
    section: SECTION_OF[hit.source] || 'sessions',
  };
}

/** Cria a parte da busca que fala com o disco.
 * @param {StudiesHost} host
 * @example const studies = createPaletteStudies({search, open, courses, currentCourseId, blocked});
 */
export function createPaletteStudies(host) {
  let query = '';
  /** @type {Hit[]} */
  let hits = [];
  let found = '';
  let busy = false;
  let truncated = false;
  let error = '';
  /** @type {Course|null} */
  let course = null;
  let section = '';
  let turn = 0;
  let paint = () => {};
  /** @type {ReturnType<typeof setTimeout>|undefined} */
  let timer;

  const sources = () => (course ? ['pdf'] : STUDY_SOURCES.filter((source) => !section || SECTION_OF[source] === section));

  async function run() {
    const mine = ++turn;
    const asked = query;
    try {
      const result = await host.search({query: asked, scope: course ? {sources: ['pdf'], courses: [course.id]} : {sources: sources()}});
      if (mine !== turn) return;
      hits = Array.isArray(result?.hits) ? result.hits.slice(0, MAX_HITS) : [];
      truncated = result?.truncated === true;
      found = asked;
    } catch (failure) {
      if (mine !== turn) return;
      hits = [];
      error = failure instanceof Error ? failure.message : t('search.error.failed');
    }
    busy = false;
    paint();
  }

  function schedule(wait = host.waitMs ?? WAIT_MS) {
    clearTimeout(timer);
    turn++;
    const wasBusy = busy;
    error = '';
    truncated = false;
    busy = query.length >= MIN_QUERY;
    if (!busy) {
      if (wasBusy) host.cancel?.();
      hits = [];
      return;
    }
    timer = setTimeout(run, wait);
  }

  function reset() {
    clearTimeout(timer);
    turn++;
    if (busy) host.cancel?.();
    query = '';
    hits = [];
    found = '';
    error = '';
    busy = false;
    truncated = false;
    course = null;
    section = '';
  }

  /** @param {Course|null} next */
  function searchInside(next) {
    course = next;
    section = '';
    hits = [];
    schedule(0);
    paint();
  }

  return {
    /** @param {() => void} onChange */
    start(onChange) { reset(); paint = onChange; },
    stop() { reset(); paint = () => {}; },
    /** @param {string} next */
    query(next) {
      if (next === query) return;
      query = next;
      section = '';
      schedule();
    },
    /** Só um tipo de achado; com a resposta cortada, busca de novo para trazer o resto. @param {string} next */
    only(next) {
      const cut = truncated || section !== '';
      section = next;
      if (cut) schedule(0);
    },
    leavePdfs() { searchInside(null); },
    busy: () => busy,
    truncated: () => truncated,
    pdfCourse: () => (course ? {id: course.id, name: displayCourseName(course)} : null),
    status() {
      if (error) return {text: text(error), error: true};
      if (course && busy) return {text: t('palette.status.inside', {course: displayCourseName(course)}), error: false};
      if (course && truncated) return {text: t('palette.status.truncated'), error: false};
      return {text: '', error: false};
    },
    /** @param {string} now */
    rows(now) {
      /* Enquanto a resposta nova não chega, só fica o achado que ainda contém o texto. */
      const needle = foldSearch(now);
      const live = found === now ? hits : hits.filter((hit) => foldSearch(`${hit.title || ''} ${hit.snippet || ''}`).includes(needle));
      const reason = host.blocked();
      /* A mesma página pode vir várias vezes, uma por trecho; todas abrem no mesmo lugar. */
      const single = new Map(live.filter((hit) => hit.openable !== false).toReversed().map((hit) => [hit.id, hit]));
      const said = new Set();
      const isNew = (/** @type {Hit} */ hit) => {
        const row = hitRow({...hit, role: ''}, host.currentCourseId());
        const face = [row.section, row.label, row.sub, row.when].join('\n');
        return !said.has(face) && !!said.add(face);
      };
      if (now.length < MIN_QUERY) return [];
      const kept = live.filter((hit) => single.get(hit.id) === hit && (sessionOf(hit) || isNew(hit)));
      const row = (/** @type {Hit} */ hit) => ({
        id: `hit-${hit.id}`,
        ...hitRow(hit, host.currentCourseId()),
        disabled: !!reason,
        reason,
        run: () => host.open(hit),
        annotate: hit.source === 'pdf' || hit.source === 'nota' ? () => host.open(hit, {annotate: true}) : null,
      });
      /* Cada trecho abre num ponto da conversa: a sessão aparece uma vez, com
         o título, e os outros trechos dela vêm logo abaixo, sem repetir o nome. */
      return [...Map.groupBy(kept, (hit) => sessionOf(hit) || hit.id)].flatMap(([key, group]) => {
        if (!sessionOf(group[0])) return group.map(row);
        const named = group.filter((hit) => hit.id === `${key}:t`);
        const here = !group[0].courseId || group[0].courseId === host.currentCourseId();
        return [...named, ...group.filter((hit) => !named.includes(hit))].map((hit, index) => {
          const one = row(hit);
          if (index > 0) return {...one, label: '', sub: plainSnippet(String(hit.snippet || '')), when: hit.role ? t(`search.role.${hit.role}`) : '', session: key, follows: true};
          return {...one, sub: named.length ? '' : one.sub, session: key, named: named.length > 0 && here};
        });
      });
    },
    /** As linhas do fim: procurar dentro dos PDFs desta matéria ou, já dentro, das outras. @param {string} now */
    scopeRows(now) {
      if (now.length < MIN_QUERY) return [];
      const all = host.courses();
      const current = all.find((one) => one.id === host.currentCourseId());
      const offered = course ? all.filter((one) => one.id !== course?.id) : current ? [current] : all;
      const rows = offered.map((one) => ({
        id: `inside-${one.id}`, icon: 'file', section: '', label: t('palette.inside', {query: now, course: displayCourseName(one)}), run: () => searchInside(one),
      }));
      return course ? [{id: 'scope-back', icon: 'chevronLeft', section: '', label: t('palette.scope.back'), run: () => searchInside(null)}, ...rows] : rows;
    },
  };
}
