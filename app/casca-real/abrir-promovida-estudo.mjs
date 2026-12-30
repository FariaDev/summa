// @ts-check
/* Navegação que abre conversa Livre já promovida e resultado da busca de
   estudo, fiéis a `desk/session-library-host.cjs:62-81` (openSessionWithinNav
   no escopo Livre) e `desk/study-host.cjs:30-88` (study-search-open). Toda
   validação vem antes de trocar matéria ou sessão; a vaga do connect
   (`invalidarConnectTutor`) e o `escopoLegadoVar` são zerados no ponto em que
   a fiel chama `stopBridge` — depois das validações, nunca antes. */

/** Textos do catálogo fiel (`desk/src/locales/pt-BR.json` e `en.json`). */
const TEXTOS = {
  'pt-BR': {
    'err.session.promotedMissing': 'Esta sessão já foi promovida para uma matéria que não está configurada.',
    'err.idle.switchSession': 'Pare a resposta antes de trocar de sessão.',
    'err.idle.openStudy': 'Pare a resposta antes de abrir outro estudo.',
    'err.idle.switchCourse': 'Pare a resposta antes de trocar de matéria.',
    'err.idle.newSession': 'Pare a resposta antes de começar outra sessão.',
    'err.idle.settings': 'Pare a resposta antes de mudar as configurações.',
    'err.studyhost.courseUnset': 'A matéria deste estudo não está configurada.',
    'err.studyhost.freeGone': 'Esta sessão Livre não está mais disponível.',
    'err.studyhost.freePdfGone': 'O PDF saiu da biblioteca do Livre.',
    'err.studyhost.pdfUnauthorized': 'O PDF saiu da biblioteca autorizada.',
    'err.studyhost.sessionGone': 'A sessão não está disponível nesta matéria.',
    'err.studyhost.sideUnreadable': 'Esta conversa à parte está ilegível; o arquivo foi preservado.',
  },
  en: {
    'err.session.promotedMissing': 'This session was already promoted to a course that is not set up.',
    'err.idle.switchSession': 'Stop the reply before switching session.',
    'err.idle.openStudy': 'Stop the reply before opening another Study.',
    'err.idle.switchCourse': 'Stop the reply before switching course.',
    'err.idle.newSession': 'Stop the reply before starting another session.',
    'err.idle.settings': 'Stop the reply before changing the settings.',
    'err.studyhost.courseUnset': 'This study’s course is not configured.',
    'err.studyhost.freeGone': 'This Explore session is no longer available.',
    'err.studyhost.freePdfGone': 'The PDF left the Explore library.',
    'err.studyhost.pdfUnauthorized': 'The PDF left the authorized library.',
    'err.studyhost.sessionGone': 'The session is not available in this course.',
    'err.studyhost.sideUnreadable': 'This side chat is unreadable; the file was preserved.',
  },
};

/**
 * Texto do catálogo de abertura no idioma da UI.
 * @param {unknown} idioma `'en'` ou `'pt-BR'`
 * @param {string} chave
 * @returns {string}
 */
export function textoAberturaEstudo(idioma, chave) {
  const tabela = idioma === 'en' ? TEXTOS.en : TEXTOS['pt-BR'];
  return tabela[chave] || TEXTOS['pt-BR'][chave] || chave;
}

/**
 * O `readSidechatTarget` fiel (`study-host.cjs:8-18`): lê o descritor do chat
 * lateral pelo nome e devolve `{id, courseId, mainSession}`; qualquer falha
 * ou campo ausente vira `err.studyhost.sideUnreadable`.
 * @param {(nome: string) => Promise<unknown>} lerTexto leitura do descritor pelo nome (`sc-<uuid>.json`)
 * @param {() => string} idioma
 * @returns {(sessionPath: unknown) => Promise<{id: string, courseId: string, mainSession: string}>}
 */
export function criarLeitorAlvoLateral(lerTexto, idioma) {
  return async function lerAlvoLateral(sessionPath) {
    try {
      const nome = String(sessionPath || '').replace(/\\/g, '/').split('/').pop() || '';
      const texto = nome ? await lerTexto(nome) : null;
      if (typeof texto !== 'string' || !texto) throw new Error('sem descritor');
      const record = JSON.parse(texto);
      if (record && typeof record === 'object'
        && 'id' in record && typeof record.id === 'string' && record.id
        && 'courseId' in record && typeof record.courseId === 'string'
        && 'mainSession' in record && typeof record.mainSession === 'string' && record.mainSession) {
        return {id: record.id, courseId: record.courseId, mainSession: record.mainSession};
      }
    } catch { /* o descritor pode ter mudado desde a busca */ }
    throw new Error(textoAberturaEstudo(typeof idioma === 'function' ? idioma() : 'pt-BR', 'err.studyhost.sideUnreadable'));
  };
}

/**
 * Abre uma conversa Livre promovida: acha a matéria de destino (ausente é
 * `err.session.promotedMissing`), confere o repouso do tutor
 * (`err.idle.switchSession`) e só então troca de matéria pelo caminho do
 * `switch-course` (persist, zera a vaga do connect e o escopo legado,
 * applyCourse, persist, initialData). Fiel `session-library-host.cjs:69-75`.
 * @param {{cursos: () => Promise<Array<{id: string}>>, afirmarRepouso: (texto: string) => Promise<void>,
 *   trocarCurso: (id: string) => Promise<any>, idioma?: () => string}} deps
 * @returns {(registro: Record<string, any>) => Promise<any>}
 */
export function criarAberturaPromovida(deps) {
  const idioma = () => (typeof deps.idioma === 'function' ? deps.idioma() : 'pt-BR');
  return async function abrirPromovida(registro) {
    const cursoId = String(registro?.promotion?.courseId || '');
    const promovida = (await deps.cursos()).find((curso) => curso?.id === cursoId);
    if (!promovida) throw new Error(textoAberturaEstudo(idioma(), 'err.session.promotedMissing'));
    await deps.afirmarRepouso(textoAberturaEstudo(idioma(), 'err.idle.switchSession'));
    return deps.trocarCurso(promovida.id);
  };
}

/**
 * O handler `study-search-open` fiel (`study-host.cjs:30-88`): resolve o
 * destino (o chamador já resolveu), valida TUDO antes de mexer na matéria,
 * troca de matéria pelo caminho do `switch-course` (persist, zera a vaga do
 * connect e o escopo legado, applyCourse), abre a conversa (Livre ou da
 * matéria) e devolve `{destination, data, sidechat?}`.
 * @param {Record<string, any>} deps fiação do shim (ver `obterEstudoB7` no shim-boot)
 * @returns {(destination: Record<string, any>) => Promise<{destination: Record<string, any>, data: any, sidechat?: any}>}
 */
export function criarAberturaResultadoBusca(deps) {
  const idioma = () => (typeof deps.idioma === 'function' ? deps.idioma() : 'pt-BR');
  const t = (/** @type {string} */ chave) => textoAberturaEstudo(idioma(), chave);
  return async function abrirResultado(destination) {
    const idLivre = deps.idLivre;
    let targetId = typeof destination.courseId === 'string' ? destination.courseId : '';
    /** @type {Record<string, any> | null} */
    let freeRecord = null;
    /** @type {{id: string, courseId: string, mainSession: string} | null} */
    let sideRecord = null;
    if (destination.kind === 'free') {
      freeRecord = deps.buscarRegistroLivre(destination.sessionId) || null;
      if (!freeRecord) throw new Error(t('err.studyhost.freeGone'));
    }
    if (typeof destination.scope === 'string' && destination.scope.startsWith('free:')) {
      freeRecord = deps.buscarRegistroLivre(destination.scope.slice(5)) || null;
      if (!freeRecord) throw new Error(t('err.studyhost.freeGone'));
    }
    if ((destination.scope === idLivre || destination.scope === 'free') && destination.path && ['pdf', 'material'].includes(destination.kind)) {
      freeRecord = deps.registrosLivres().find((/** @type {any} */ record) => (record.materials || []).some((/** @type {any} */ material) => material.path === destination.path)) || null;
      if (!freeRecord) throw new Error(t('err.studyhost.freePdfGone'));
    }
    if (destination.kind === 'conversation') {
      freeRecord = deps.registroLivrePorToken(destination.sessionPath) || null;
      const known = (await deps.conversasAutorizadas()).find((/** @type {any} */ row) => row.session === destination.sessionPath);
      if (known) targetId = known.courseId;
    }
    if (destination.kind === 'note' && !targetId && !freeRecord) targetId = typeof destination.scope === 'string' ? destination.scope : '';
    /* Escopo Livre do porte: as anotações da aba Livre moram na chave
       `mesa-free` (o `free:<sessão>` fiel não existe aqui); a sessão dona do
       PDF é a que tem o material na biblioteca. */
    if (destination.kind === 'note' && destination.scope === idLivre && destination.path && !freeRecord) {
      freeRecord = deps.registrosLivres().find((/** @type {any} */ record) => (record.materials || []).some((/** @type {any} */ material) => material.path === destination.path)) || null;
    }
    if (destination.kind === 'sidechat') {
      sideRecord = await deps.lerAlvoLateral(destination.sessionPath);
      targetId = sideRecord.courseId;
      freeRecord = deps.registroLivrePorToken(sideRecord.mainSession) || null;
    }
    if (freeRecord) targetId = idLivre;
    if (destination.scope === idLivre || destination.scope === 'free') targetId = idLivre;
    const cursos = await deps.cursos();
    if (targetId && targetId !== idLivre && !cursos.some((/** @type {any} */ curso) => curso?.id === targetId)) {
      throw new Error(t('err.studyhost.courseUnset'));
    }
    /* Todas as validações acontecem antes de mudar a matéria do host. Uma
       referência que sumiu não deve deixar renderer e host em matérias
       distintas (`study-host.cjs:63-64`). */
    const targetCourse = cursos.find((/** @type {any} */ curso) => curso?.id === targetId);
    const cursoAtualId = deps.cursoAtualId();
    const targetSaved = targetId === cursoAtualId ? {pdfs: deps.pdfsAtuais()} : deps.estadoCursoSalvo(targetId);
    /** @type {Set<string>} */
    const targetPaths = new Set();
    if (targetId === idLivre) {
      for (const item of freeRecord?.materials || []) if (item?.path) targetPaths.add(item.path);
    } else {
      const biblioteca = targetCourse?.path ? await deps.bibliotecaDoCurso(targetCourse.path) : null;
      for (const item of biblioteca?.library || []) if (item?.path) targetPaths.add(item.path);
      for (const item of Array.isArray(targetSaved?.pdfs) ? targetSaved.pdfs : []) {
        if (item?.path && await deps.arquivoExiste(item.path)) targetPaths.add(item.path);
      }
    }
    if (['pdf', 'material'].includes(destination.kind)
      && (!destination.path || !targetPaths.has(destination.path) || !(await deps.arquivoExiste(destination.path)))) {
      throw new Error(t('err.studyhost.pdfUnauthorized'));
    }
    if (destination.kind === 'note' || destination.kind === 'review') {
      if (destination.path && (!targetPaths.has(destination.path) || !(await deps.arquivoExiste(destination.path)))) destination.unavailable = true;
    }
    if (!freeRecord && (destination.kind === 'conversation' || sideRecord)) {
      const file = sideRecord?.mainSession || destination.sessionPath;
      const autorizadas = await deps.conversasAutorizadas();
      if (!autorizadas.some((/** @type {any} */ row) => row.courseId === targetId && row.session === file)) {
        throw new Error(t('err.studyhost.sessionGone'));
      }
    }
    /* Só agora a matéria muda: `persist(); stopBridge(...); applyCourse(targetId)`
       (`study-host.cjs:79`), que no porte é o caminho do `switch-course`. */
    if (targetId && targetId !== cursoAtualId) await deps.trocarCurso(targetId);
    if (freeRecord) {
      const token = freeRecord.nativePath || `free-session:${freeRecord.id}`;
      await deps.abrirSessao(token);
    } else if (destination.kind === 'conversation' || sideRecord) {
      const file = sideRecord?.mainSession || destination.sessionPath;
      const sessoes = await deps.sessoesDoCurso(targetId);
      if (!sessoes.some((/** @type {any} */ sessao) => sessao?.path === file)) throw new Error(t('err.studyhost.sessionGone'));
      await deps.abrirSessao(file);
    }
    const data = await deps.dadosIniciais();
    return {destination, data, ...(sideRecord ? {sidechat: await deps.lerLateral({id: sideRecord.id})} : {})};
  };
}
