// @ts-check
/* Busca de estudos — resolução de destino fiel à 1.5.3 (`search.cjs:387-459`):
   relê Caderno e anotações do disco e redescobre conversas, materiais, PDFs e
   laterais pelo corpus vivo. */

/**
 * Cria o resolvedor de IDs da busca de estudos.
 * @param {{caminhos: Record<string, any>,
 *   rotulosFontes: Record<string, any>,
 *   erros: Record<string, string>,
 *   normalizarNotas?: (itens: unknown[]) => any[]}} entrada
 * @returns {{resolve: Function}}
 */
export function criarBuscaResolucao({
  caminhos,
  rotulosFontes,
  erros,
  normalizarNotas,
}) {
  const {
    plain,
    text,
    whole,
    nomeBase,
    chaveArquivo,
    chaveMaterial,
    chaveRevisao,
    lerEstudo,
  } = caminhos;
  const {gather, cursosParaBusca} = rotulosFontes;
  const FREE = 'mesa-free';

  function parseId(id) {
    const parts = text(id, 400).split(':');
    if (parts.length < 2 || !parts[1]) return null;
    return {
      prefix: parts[0],
      key: parts[1],
      index: whole(parts[2]),
      page: whole(parts[2]),
    };
  }

  function courseScopeAuthorized(scope, courses) {
    const id = text(scope, 200);
    if (!id || id.startsWith('free:') || id === 'mesa-free') return true;
    return new Set(courses.map((c) => c.id)).has(id);
  }

  async function resolverNota(parsed, courses) {
    const texto = await lerEstudo('pdf-notes.json');
    let store = {};
    try {
      const v = JSON.parse(texto || '{}');
      if (plain(v)) store = v;
    } catch {
      store = {};
    }
    for (const [scope, items] of Object.entries(store)) {
      const lista = normalizarNotas ? normalizarNotas(items) : Array.isArray(items) ? items : [];
      for (const one of lista) {
        if (!plain(one) || one.id !== parsed.key) continue;
        if (!courseScopeAuthorized(scope, courses)) {
          return {ok: false, error: erros.searchUnauthorized || 'O resultado saiu da biblioteca autorizada.'};
        }
        const ref = plain(one.ref) ? one.ref : {};
        return {
          ok: true,
          kind: 'note',
          id: one.id,
          scope,
          page: whole(ref.page),
          name: text(ref.name, 4096),
          path: text(ref.path, 4096),
          quote: text(one.quote, 4096),
          note: text(one.note, 4096),
          noteKind: one.kind === 'duvida' ? 'duvida' : 'nota',
        };
      }
    }
    return {ok: false, error: erros.searchNoteMissing || 'Anotação não encontrada.'};
  }

  async function resolverReview(parsed, courses) {
    const texto = await lerEstudo('review.json');
    let store = null;
    try {
      store = JSON.parse(texto || 'null');
      if (!plain(store)) store = null;
    } catch {
      store = null;
    }
    for (const [courseId, items] of Object.entries(store || {})) {
      for (const item of Array.isArray(items) ? items : []) {
        const question = text(item?.question, 400);
        const ref = plain(item?.ref) ? item.ref : {};
        const page = Math.max(1, whole(ref.page));
        const file = text(ref.path, 4096);
        if (chaveRevisao(courseId, question, file, page) !== parsed.key) continue;
        if (!courseScopeAuthorized(courseId, courses)) {
          return {ok: false, error: erros.searchUnauthorized || 'O resultado saiu da biblioteca autorizada.'};
        }
        return {
          ok: true,
          kind: 'review',
          courseId,
          page,
          name: text(ref.name, 200),
          path: file,
          question,
        };
      }
    }
    return {ok: false, error: erros.searchReviewMissing || 'Item do Caderno não encontrado.'};
  }

  async function resolve(id) {
    const parsed = parseId(id);
    const unknown = erros.searchUnknown || 'Resultado não reconhecido.';
    const unauthorized = erros.searchUnauthorized || 'O resultado saiu da biblioteca autorizada.';
    if (!parsed) return {ok: false, error: unknown};
    const courses = await cursosParaBusca();
    if (parsed.prefix === 'nt') return resolverNota(parsed, courses);
    if (parsed.prefix === 'rv') return resolverReview(parsed, courses);
    const {candidates} = await gather(courses);
    for (const candidate of candidates) {
      if (parsed.prefix === 'fr' && candidate.kind === 'free' && candidate.sessionId === parsed.key) {
        return {
          ok: true,
          kind: 'free',
          sessionId: candidate.sessionId,
          title: candidate.title,
          chatId: candidate.chat?.id || '',
        };
      }
      if (candidate.kind === 'material') {
        if (chaveMaterial(candidate.courseId, candidate.title) === parsed.key) {
          return {
            ok: true,
            kind: 'material',
            courseId: candidate.courseId,
            courseName: candidate.courseName,
            name: candidate.title,
            path: '',
          };
        }
        const names = candidate.names || [];
        const pdf = names.find((one) => chaveMaterial(candidate.courseId, one.relativePath) === parsed.key);
        const legacy = names.filter((one) => chaveMaterial(candidate.courseId, one.name) === parsed.key);
        const target = pdf || (legacy.length === 1 ? legacy[0] : null);
        if (target) {
          return {
            ok: true,
            kind: 'material',
            courseId: candidate.courseId,
            courseName: candidate.courseName,
            name: target.name,
            path: target.path,
          };
        }
        continue;
      }
      if (chaveArquivo(candidate.file) !== parsed.key) continue;
      if (parsed.prefix === 'pd' && candidate.kind === 'pdf') {
        return {
          ok: true,
          kind: 'pdf',
          path: candidate.file,
          name: candidate.materialName || nomeBase(candidate.file),
          page: Math.max(1, parsed.page),
          courseId: candidate.courseId,
          scope: candidate.scope,
        };
      }
      if (parsed.prefix === 'cv' && candidate.kind === 'claude') {
        return {
          ok: true,
          kind: 'conversation',
          engine: 'claude',
          sessionPath: candidate.file,
          courseId: candidate.courseId,
          scope: candidate.scope,
          messageIndex: Math.max(0, parsed.index),
          title: candidate.title,
          chatId: candidate.chat?.id || '',
        };
      }
      if (parsed.prefix === 'sc' && candidate.kind === 'sidechat') {
        return {
          ok: true,
          kind: 'sidechat',
          sessionPath: candidate.file,
          courseId: candidate.courseId,
          messageIndex: Math.max(0, parsed.index),
          title: candidate.title,
        };
      }
    }
    return {ok: false, error: unauthorized};
  }

  return {resolve};
}
