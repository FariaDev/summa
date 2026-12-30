// @ts-check
/* Busca de estudos — consulta, índice incremental em memória, varredura e
   ordenação fiéis à 1.5.3 (`search.cjs:46-411`). A resolução de destino mora
   em `busca-resolucao.mjs`. */

/**
 * Cria o motor de busca (índice em memória, hits e catálogo).
 * @param {{caminhos: Record<string, any>,
 *   rotulosFontes: Record<string, any>,
 *   extracao: Record<string, any>,
 *   nucleos: Record<string, any>,
 *   agora: () => number}} entrada
 * @returns {{search: Function, catalog: Function}}
 */
export function criarBuscaConsulta({caminhos, rotulosFontes, extracao, nucleos, agora, deps = {}}) {
  const {
    MAX_DOCS,
    MAX_INDEX_BYTES,
    MAX_FILE_BYTES,
    text,
    whole,
    nomeBase,
    chaveArquivo,
    sha1Hex,
    fold,
    snippetOf,
    findMatches,
    clampLimit,
    estatisticaArquivo,
  } = caminhos;
  const {gather, cursosParaBusca} = rotulosFontes;
  const {extractCandidate} = extracao;
  const core = nucleos?.studysearch || {};
  const KNOWN = ['conversa', 'lateral', 'nota', 'caderno', 'livre', 'materia', 'pdf'];
  const TAGS = {
    conversa: {$: 'HsConv'},
    lateral: {$: 'HsSide'},
    nota: {$: 'HsNote'},
    caderno: {$: 'HsReview'},
    livre: {$: 'HsFree'},
    materia: {$: 'HsMaterial'},
    pdf: {$: 'HsPdf'},
  };
  const SOURCE_ORDER = new Map(KNOWN.map((key, index) => [key, index]));
  const RANK_NAMES = {
    RankTitle: 'titulo',
    RankStart: 'inicio',
    RankWord: 'palavra',
    RankAny: 'qualquer',
  };
  const rankName = (tag) => RANK_NAMES[tag?.$] || 'qualquer';
  const MAX_FOLDED_BYTES = Number(deps?.maxFoldedBytes) > 0 ? Number(deps.maxFoldedBytes) : 16 * 1024 * 1024;
  const SLICE_BUDGET_MS = Number(deps?.sliceBudgetMs) > 0 ? Number(deps.sliceBudgetMs) : 8;
  const nowHiRes = typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? () => performance.now()
    : () => agora();
  const yieldFrame = typeof deps?.yieldFrame === 'function'
    ? deps.yieldFrame
    : () => new Promise((resolve) => setTimeout(resolve, 0));

  let indice = {version: 3, files: {}};
  let indexBytes = 0;
  /** Cache LRU de texto dobrado por registro (`key -> {sig, titleFields, topic, docs, bytes}`). */
  const foldedCache = new Map();
  let foldedBytes = 0;
  /** Geração ativa por canal (`ui` ou `curso:<id>`) para cancelar busca obsoleta. @type {Map<string, number>} */
  const activeSeq = new Map();

  function estimateRecordBytes(record) {
    let bytes = 256
      + String(record.title || '').length
      + String(record.topic || '').length
      + String(record.file || '').length;
    for (const a of record.aliases || []) bytes += String(a || '').length + 8;
    for (const doc of record.docs || []) {
      bytes += 96 + String(doc.text || '').length + String(doc.title || '').length + String(doc.materialName || '').length;
    }
    return bytes;
  }

  function dropFolded(key) {
    const entry = foldedCache.get(key);
    if (!entry) return;
    foldedBytes = Math.max(0, foldedBytes - entry.bytes);
    foldedCache.delete(key);
  }

  function evictFolded(preserveKey) {
    if (foldedBytes <= MAX_FOLDED_BYTES) return;
    for (const key of foldedCache.keys()) {
      if (foldedBytes <= MAX_FOLDED_BYTES) break;
      if (key === preserveKey) continue;
      dropFolded(key);
    }
  }

  function getFoldedRecord(record) {
    const key = record.key;
    let entry = foldedCache.get(key);
    if (entry && entry.sig === record.sig) {
      foldedCache.delete(key);
      foldedCache.set(key, entry);
      return entry;
    }
    dropFolded(key);
    entry = {
      sig: record.sig,
      titleFields: null,
      topic: null,
      docs: new Array((record.docs || []).length),
      bytes: 64,
    };
    if (entry.bytes <= MAX_FOLDED_BYTES) {
      foldedCache.set(key, entry);
      foldedBytes += entry.bytes;
      evictFolded(key);
    }
    return entry;
  }

  function chargeFoldedBytes(key, entry, delta) {
    if (delta <= 0) return true;
    if (foldedCache.get(key) !== entry) return false;
    if (entry.bytes + delta > MAX_FOLDED_BYTES) {
      dropFolded(key);
      return false;
    }
    entry.bytes += delta;
    foldedBytes += delta;
    evictFolded(key);
    return foldedCache.get(key) === entry;
  }

  function consultarCacheArquivo(file, kind, fileSig) {
    const key = chaveArquivo(file);
    const cached = indice.files[key];
    if (cached && cached.kind === kind && cached.fileSig === fileSig) return cached;
    return null;
  }

  function putRecord(key, record) {
    const prev = indice.files[key];
    if (prev) indexBytes = Math.max(0, indexBytes - (prev._bytes || 0));
    record._bytes = estimateRecordBytes(record);
    indice.files[key] = record;
    indexBytes += record._bytes;
  }

  function removeRecord(key) {
    const prev = indice.files[key];
    if (!prev) return;
    indexBytes = Math.max(0, indexBytes - (prev._bytes || 0));
    delete indice.files[key];
    dropFolded(key);
  }

  const sourceLabel = (source) => {
    if (core.sourceLabel) return core.sourceLabel(TAGS[source] || TAGS.conversa);
    return source;
  };

  function sourceAllowed(candidate, {selectedCourses, sources, hasPdf, hasAnyCourses}) {
    if (!sources.has(candidate.source)) return false;
    const tag = TAGS[candidate.source];
    const fallback = (ok, courseOk, pdfOk) => {
      if (tag?.$ === 'HsPdf') return ok && courseOk && pdfOk;
      if (tag?.$ === 'HsMaterial') return courseOk;
      return ok;
    };
    const allowed = core.allowed
      ? (ok, courseOk, pdfOk) => core.allowed(tag, ok, courseOk, pdfOk)
      : fallback;
    if (candidate.source === 'pdf') {
      const courseOk = candidate.scope === 'free'
        ? hasPdf
        : hasAnyCourses && selectedCourses.has(candidate.courseId);
      return allowed(true, courseOk, hasPdf);
    }
    if (candidate.source === 'materia') {
      return allowed(true, selectedCourses.has(candidate.courseId), false);
    }
    return allowed(true, true, false);
  }

  function selectedCoursesOf(raw, courses) {
    const all = [...new Set([...courses.map((c) => c.id), 'mesa-free'])];
    if (!Array.isArray(raw)) return new Set(all);
    const validos = raw.map((id) => text(id, 200)).filter((id) => all.includes(id));
    return new Set(validos);
  }

  function selectedSourcesOf(raw) {
    if (!Array.isArray(raw)) return new Set(KNOWN);
    const validas = raw.map((key) => text(key, 40)).filter((key) => KNOWN.includes(key));
    return new Set(validas);
  }

  function docCourseAllowed(courseId, {selectedCourses, explicit, authorizedCourses}, strict = false) {
    const raw = text(courseId, 200);
    const scope = raw.startsWith('free:') ? 'mesa-free' : raw;
    if (!scope) return !explicit;
    if (strict && scope !== 'mesa-free') {
      if (!authorizedCourses || !authorizedCourses.has(scope)) return false;
    }
    return !explicit || selectedCourses.has(scope);
  }

  function hitId(record, doc) {
    const slot = whole(doc?.i) < 0 ? 't' : String(Math.max(0, whole(doc?.i)));
    switch (record.kind) {
      case 'claude':
        return `cv:${record.key}:${slot}`;
      case 'sidechat':
        return `sc:${record.key}:${slot}`;
      case 'pdf':
        return `pd:${record.key}:${Math.max(1, whole(doc.page))}`;
      case 'review':
        return `rv:${doc.reviewId}`;
      case 'free':
        return `fr:${record.sessionId}:${slot}`;
      case 'material':
        return `mt:${doc.materialId}`;
      case 'notes':
        return `nt:${doc.noteId}`;
      default:
        return `xx:${record.key}:${Math.max(0, whole(doc.i))}`;
    }
  }

  function matchOf(record, doc, match) {
    return {
      id: hitId(record, doc),
      source: record.source,
      sourceLabel: sourceLabel(record.source),
      kind: record.kind,
      title: text(record.title || doc.title || '', 160),
      topic: text(record.topic || '', 80),
      favorite: record.favorite === true,
      chatId: /^chat-[a-f0-9]{32}$/.test(String(record.chatId || '')) ? record.chatId : '',
      openable: record.kind !== 'material' || !!doc.materialPath,
      courseId: doc.courseId ?? record.courseId ?? '',
      courseName: record.courseName || '',
      role: doc.role || '',
      page: Math.max(0, whole(doc.page)),
      /* A anotação mora num arquivo só dela: o nome que diz algo é o do PDF anotado. */
      fileName: (record.kind === 'notes' ? doc.materialName : '') || record.materialName
        || (record.file && record.kind !== 'notes' && !record.file.startsWith('course:') ? nomeBase(record.file) : ''),
      path: record.kind === 'pdf' ? record.file : '',
      when: whole(doc.when) || whole(record.when) || 0,
      snippet: match.snippet,
      rank: match.rank,
      count: match.count || 1,
      _weight: Number(core.rankWeight ? core.rankWeight(match.rank) : 0),
      _order: SOURCE_ORDER.get(record.source) ?? 99,
    };
  }

  async function scanRecord(record, needle, {limit, selection, maybeYield}) {
    const out = [];
    const perFile = Number(core.maxPerFile?.() ?? 3);
    const strict = record.source === 'nota' || record.source === 'caderno';
    const allowedScope = (courseId) => docCourseAllowed(courseId, selection, strict);
    const fe = getFoldedRecord(record);
    if (fe.titleFields === null) {
      const aliases = Array.isArray(record.aliases) ? record.aliases : [];
      const rawFields = [...new Set([record.title, ...aliases].filter(Boolean))];
      let bytes = 0;
      const computed = rawFields.map((field) => {
        const foldedField = fold(field);
        bytes += foldedField.length * 2 + 32;
        return {field, folded: foldedField};
      });
      fe.titleFields = computed;
      chargeFoldedBytes(record.key, fe, bytes);
    }
    if (fe.topic === null) {
      const foldedTopic = record.topic ? fold(record.topic) : '';
      fe.topic = foldedTopic;
      chargeFoldedBytes(record.key, fe, foldedTopic.length * 2);
    }
    const scopeOk = allowedScope(record.courseId);
    let titleHit = null;
    if (scopeOk) {
      for (const item of fe.titleFields) {
        const at = item.folded.indexOf(needle);
        if (at >= 0) { titleHit = {field: item.field, at}; break; }
      }
    }
    const topicAt = scopeOk && fe.topic ? fe.topic.indexOf(needle) : -1;
    if (record.kind !== 'material' && (titleHit || topicAt >= 0)) {
      const field = titleHit ? titleHit.field : record.topic;
      const at = titleHit ? titleHit.at : topicAt;
      const best = core.best ? core.best(true, false, false) : {$: 'RankTitle'};
      out.push(matchOf(
        record,
        {i: -1, role: '', text: field, title: record.title || field, when: record.when},
        {snippet: snippetOf(field, at, at + needle.length), rank: best, count: 1},
      ));
    }
    const docs = record.docs || [];
    for (let d = 0; d < docs.length; d++) {
      if (out.length >= perFile) break;
      if ((d & 31) === 31 && maybeYield && (await maybeYield())) return null;
      const doc = docs[d];
      if (!allowedScope(doc.courseId ?? record.courseId)) continue;
      let fd = fe.docs[d];
      if (!fd) {
        const fTitle = doc.title ? fold(doc.title) : '';
        const fText = doc.text ? fold(doc.text) : '';
        fd = {title: fTitle, text: fText};
        const delta = (fTitle.length + fText.length) * 2 + 32;
        if (chargeFoldedBytes(record.key, fe, delta)) fe.docs[d] = fd;
      }
      const room = perFile - out.length;
      const titleAt = fd.title ? fd.title.indexOf(needle) : -1;
      const titleMatch = titleAt >= 0;
      const matches = fd.text && fd.text.indexOf(needle) !== -1
        ? findMatches(doc.text || '', needle, Math.max(1, room + 1), fd.text)
        : [];
      if (!matches.length) {
        if (titleMatch) {
          const best = core.best ? core.best(true, false, false) : {$: 'RankTitle'};
          out.push(matchOf(record, doc, {
            snippet: snippetOf(doc.title, titleAt, titleAt + needle.length),
            rank: best,
            count: 1,
          }));
        }
        continue;
      }
      const count = matches.length;
      for (const match of matches) {
        if (out.length >= perFile) break;
        const rank = core.best
          ? core.best(titleMatch, match.startHit, match.wordHit)
          : {$: 'RankAny'};
        out.push(matchOf(record, doc, {
          snippet: match.snippet,
          rank,
          count,
          index: match.index,
        }));
      }
    }
    return out.slice(0, limit);
  }

  function compareHits(a, b) {
    return (b._weight - a._weight)
      || (b.count - a.count)
      || ((b.when || 0) - (a.when || 0))
      || (a._order - b._order)
      || String(a.id).localeCompare(String(b.id));
  }

  function publicHit(hit) {
    const {_weight, _order, rank, ...rest} = hit;
    return {...rest, rank: rankName(rank)};
  }

  async function search(options = {}) {
    const clock = agora;
    const startedAt = clock();
    const maxQuery = Number(core.maxQueryChars?.() ?? 80);
    const query = text(options.query, maxQuery).trim();
    /* `soCurso` (o tutor): só a matéria da conversa entra na coleta, como o
       `courses: [course]` de `material-search.cjs:73-81`; as outras gastariam o
       teto de arquivos e o de tempo antes de chegar nela. */
    const soCurso = typeof options.soCurso === 'string' ? options.soCurso : '';
    const canal = soCurso ? `curso:${soCurso}` : 'ui';
    const seq = (activeSeq.get(canal) || 0) + 1;
    activeSeq.set(canal, seq);
    /* Na busca do tutor (`soCurso`) cada pedido é de uma ferramenta que espera a
       resposta: duas em paralelo valem as duas, sem cancelar a primeira. */
    const cancelada = () => !soCurso && activeSeq.get(canal) !== seq;
    let sliceStart = nowHiRes();
    const maybeYield = async () => {
      if (cancelada()) return true;
      if (nowHiRes() - sliceStart < SLICE_BUDGET_MS) return false;
      await yieldFrame();
      sliceStart = nowHiRes();
      return cancelada();
    };
    const courses = (await cursosParaBusca()).filter((c) => !soCurso || c.id === soCurso);
    const selectedCourses = selectedCoursesOf(options.scope?.courses, courses);
    const sources = selectedSourcesOf(options.scope?.sources);
    const limit = clampLimit(options.limit);
    const result = {
      query,
      limit,
      sources: [...sources],
      courses: courses.map((c) => ({id: c.id, name: c.name})),
      hits: [],
      truncated: false,
      skipped: {large: 0, errors: 0, files: 0},
      index: {reused: 0, added: 0, removed: 0, total: 0, incomplete: false},
      ms: 0,
    };
    if (query.length < Number(core.minQueryChars?.() ?? 2)) {
      result.short = true;
      result.ms = clock() - startedAt;
      return result;
    }
    if (cancelada()) {
      result.cancelled = true;
      result.ms = clock() - startedAt;
      return result;
    }
    const needle = fold(query);
    if (options.fresh) {
      indice = {version: 3, files: {}};
      indexBytes = 0;
      foldedCache.clear();
      foldedBytes = 0;
    }
    const {candidates} = await gather(courses, {
      soPdf: Boolean(soCurso),
      consultarCache: options.fresh ? null : consultarCacheArquivo,
      cancelada,
    });
    if (cancelada()) {
      result.cancelled = true;
      result.ms = clock() - startedAt;
      return result;
    }
    sliceStart = nowHiRes();
    const records = [];
    const presentKeys = new Set(candidates.map((c) =>
      c.kind === 'material' ? `material:${c.courseId}` : chaveArquivo(c.file)));
    let dirty = false;
    let stoppedByBudget = false;
    let inspected = 0;
    const deadline = startedAt + Number(core.timeBudgetMs?.() ?? 2500);
    const maxHitsN = Number(core.maxHits?.() ?? 200);
    const maxFilesN = Number(core.maxFiles?.() ?? 400);
    for (const candidate of candidates) {
      if (await maybeYield()) {
        result.cancelled = true;
        result.ms = clock() - startedAt;
        return result;
      }
      if (options.scope?.freeSessionId
        && candidate.scope === 'free'
        && candidate.sessionId !== text(options.scope.freeSessionId, 200)) continue;
      if (inspected >= maxFilesN) {
        result.truncated = true;
        break;
      }
      inspected++;
      const stats = candidate.kind === 'material' || candidate.virtual
        ? null
        : candidate.stats !== undefined
          ? candidate.stats
          : await estatisticaArquivo(candidate.file);
      if (candidate.kind !== 'material' && !candidate.virtual && !stats) continue;
      if (stats && stats.size > MAX_FILE_BYTES) {
        result.skipped.large++;
        result.truncated = true;
        continue;
      }
      const key = candidate.kind === 'material'
        ? `material:${candidate.courseId}`
        : chaveArquivo(candidate.file);
      const labelSig = candidate.chat
        ? sha1Hex([
          candidate.chat.id,
          candidate.chat.title,
          candidate.chat.topic,
          candidate.chat.favorite,
        ].join('\u0000')).slice(0, 12)
        : '';
      const fileSig = candidate.fileSig
        || (stats ? `${Math.round(stats.mtimeMs)}:${stats.size}:${candidate.sourceSig || ''}` : '');
      let sig;
      if (candidate.kind === 'material') {
        const names = (candidate.names || []).map((pdf) => [pdf.path, pdf.relativePath]);
        sig = sha1Hex(JSON.stringify([candidate.title, names])).slice(0, 16);
      } else if (candidate.virtual) {
        sig = `v:${candidate.sigExtra || ''}${labelSig}`;
      } else {
        sig = `${fileSig}${labelSig}`;
      }
      const cached = indice.files[key];
      if (cached && cached.kind === candidate.kind && (cached.sig === sig || (candidate.reusedFile && cached.fileSig === fileSig))) {
        const labelChanged = cached.sig !== sig;
        cached.at = clock();
        cached.courseId = candidate.courseId ?? cached.courseId;
        cached.courseName = candidate.courseName || cached.courseName;
        if (labelChanged) {
          cached.sig = sig;
          cached.title = text(candidate.chat?.title || cached.baseTitle || candidate.title || '', 160);
          cached.chatId = candidate.chat && /^chat-[a-f0-9]{32}$/.test(String(candidate.chat.id || '')) ? candidate.chat.id : '';
          cached.topic = candidate.chat ? text(candidate.chat.topic, 80) : '';
          cached.favorite = candidate.chat?.favorite === true;
          const fe = foldedCache.get(key);
          if (fe) {
            fe.sig = sig;
            fe.titleFields = null;
            fe.topic = null;
          }
          dirty = true;
        } else {
          cached.title = cached.docs?.length ? cached.title : candidate.title;
          if (candidate.chat) {
            cached.chatId = candidate.chat.id;
            cached.topic = candidate.chat.topic;
            cached.favorite = candidate.chat.favorite === true;
          }
        }
        cached.partial = cached.partial === true;
        records.push(cached);
        result.index.reused++;
        continue;
      }
      if (clock() > deadline) {
        result.truncated = true;
        stoppedByBudget = true;
        break;
      }
      try {
        if (candidate.reusedFile && typeof candidate.recarregar === 'function') {
          candidate.messages = await candidate.recarregar();
        }
        const extracted = await extractCandidate(candidate);
        const firstUser = (extracted.docs || []).find((d) => d.role === 'user' && String(d.text || '').trim());
        const fallbackTitle = candidate.title || (firstUser ? String(firstUser.text).replace(/\s+/g, ' ').trim() : '');
        const record = {
          key,
          sig,
          fileSig,
          kind: candidate.kind,
          source: candidate.source,
          scope: candidate.scope,
          file: candidate.kind === 'material' ? '' : candidate.file,
          courseId: candidate.courseId || '',
          courseName: candidate.courseName || '',
          baseTitle: text(fallbackTitle, 160),
          title: text(extracted.title, 160),
          aliases: Array.isArray(extracted.aliases)
            ? extracted.aliases.map((v) => text(v, 160)).filter(Boolean).slice(0, 4)
            : [],
          topic: text(extracted.topic, 80),
          favorite: extracted.favorite === true,
          chatId: /^chat-[a-f0-9]{32}$/.test(String(extracted.chatId || ''))
            ? extracted.chatId
            : '',
          partial: !!extracted.partial,
          when: whole(candidate.when),
          sessionId: candidate.sessionId || '',
          materialName: candidate.materialName || '',
          virtual: candidate.virtual === true,
          at: clock(),
          docs: extracted.docs.slice(0, MAX_DOCS),
        };
        dropFolded(key);
        putRecord(key, record);
        records.push(record);
        dirty = true;
        result.index.added++;
      } catch {
        result.skipped.errors++;
      }
    }
    const hits = [];
    const selection = {
      selectedCourses,
      explicit: Array.isArray(options.scope?.courses),
      authorizedCourses: new Set(courses.map((c) => c.id)),
    };
    let partialRecords = 0;
    for (const record of records) {
      if (await maybeYield()) {
        result.cancelled = true;
        result.ms = clock() - startedAt;
        return result;
      }
      const permitido = sourceAllowed(record, {
        selectedCourses,
        sources,
        hasPdf: sources.has('pdf'),
        hasAnyCourses: courses.length > 0,
      });
      if (!permitido) continue;
      if (record.partial) partialRecords++;
      const found = await scanRecord(record, needle, {limit: maxHitsN, selection, maybeYield});
      if (found === null) {
        result.cancelled = true;
        result.ms = clock() - startedAt;
        return result;
      }
      for (const hit of found) {
        hits.push(hit);
        if (hits.length >= maxHitsN) break;
      }
      if (hits.length >= maxHitsN) {
        result.truncated = true;
        break;
      }
    }
    if (partialRecords) result.truncated = true;
    result.partial = partialRecords;
    const seenKeys = new Set(records.map((r) => r.key));
    /* A coleta de uma matéria só não diz o que sumiu das outras. */
    for (const key of soCurso ? [] : Object.keys(indice.files)) {
      if (seenKeys.has(key)) continue;
      const record = indice.files[key];
      if (record.virtual) {
        if (presentKeys.has(key)) continue;
      } else {
        if (!record.file || (await estatisticaArquivo(record.file))) continue;
      }
      removeRecord(key);
      result.index.removed++;
      dirty = true;
    }
    if (dirty && indexBytes > MAX_INDEX_BYTES) {
      const keys = Object.keys(indice.files).sort((a, b) =>
        (indice.files[a]?.at || 0) - (indice.files[b]?.at || 0));
      for (const key of keys) {
        if (indexBytes <= MAX_INDEX_BYTES) break;
        removeRecord(key);
      }
    }
    result.index.total = Object.keys(indice.files).length;
    result.index.incomplete = stoppedByBudget;
    /* Conversa, Caderno e anotação só guardam o id da matéria; a linha mostra o nome. */
    const nomes = new Map(courses.filter((c) => c.id !== 'mesa-free').map((c) => [c.id, c.name]));
    for (const hit of hits) if (!hit.courseName) hit.courseName = nomes.get(hit.courseId) || '';
    hits.sort(compareHits);
    if (hits.length > limit) {
      result.truncated = true;
      hits.length = limit;
    }
    result.hits = hits.map(publicHit);
    result.ms = clock() - startedAt;
    return result;
  }

  async function catalog() {
    const courses = await cursosParaBusca();
    return {
      sources: KNOWN.map((key) => ({key, label: sourceLabel(key)})),
      courses: courses.map((c) => ({id: c.id, name: c.name})),
    };
  }
  return {
    search,
    catalog,
    foldedCacheStats: () => ({entries: foldedCache.size, bytes: foldedBytes, maxBytes: MAX_FOLDED_BYTES}),
  };
}
