// @ts-check
/* Lista e corrente da conversa principal como a fiel 1.5.3
   (`course-state-host.cjs:63-80` `courseSessions`, `:76-81` `rememberSession`,
   `:82-96` `persist`, `:148-164` `applyCourse`; `tutor-engine-host.cjs:142-153`
   `newSessionPath`/`resumeSession`): os descritores em
   `conversations/opencode-<uuid>.json` são a loja e o `estado.json`
   (equivalente isolado do `desk.json`) guarda só `session` e
   `courseStates[curso].session`/`.sessions` = `[{path, started, preview}]`.
   Um dono por decisão: o descritor manda nos metadados da conversa; o estado
   manda na lista e na corrente. Nada aqui lê nem escreve `tutor-sessoes.json`. */
import {
  analisarConversaNativa, atualizarConversaNativa, criarConversaNativa, existeConversaNativa,
  gravarConversaNativa, lerConversaNativa, recuperarConversaNativa, versaoEscritaConversa,
} from './loja-conversa.mjs';
import sessionsCore from './src/generated/sessions.core.js';

const LS_DESCRITOR_RE = /^(opencode|claude)-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.json$/;
const LS_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const LS_LIVRE = 'mesa-free';
const LS_SEM_ARQUIVO = 'Sessão indisponível — arquivo preservado';
const LS_CONCORRENCIA_IO = 16;
const LS_CACHE_INFO_MAX = 512;
const LS_CACHE_ROTULO_MAX = 1024;
/** @type {Map<string, string>} */
const cacheRotuloSessao = new Map();

/** @param {string} caminho @returns {string} */
export function nomeDoCaminhoConversa(caminho) {
  return String(caminho || '').replace(/\\/g, '/').split('/').pop() || '';
}

/** @param {unknown} caminho @returns {string} UUID do descritor no caminho, ou '' */
export function uuidDoCaminhoConversa(caminho) {
  const casa = LS_DESCRITOR_RE.exec(nomeDoCaminhoConversa(String(caminho || '')));
  return casa ? casa[2] : '';
}

/** @param {unknown} caminho @returns {boolean} */
export function ehCaminhoDeConversaNativa(caminho) {
  return !!uuidDoCaminhoConversa(caminho);
}

/** @param {string} dirCasca @returns {string} */
function separadorDeCaminho(dirCasca) {
  return dirCasca.includes('\\') && !dirCasca.includes('/') ? '\\' : '/';
}

/** @param {string} dirCasca @param {string} id @param {string} [engine] @returns {string} */
export function caminhoDoDescritorConversa(dirCasca, id, engine = 'opencode') {
  const base = String(dirCasca || '').replace(/[\\/]+$/, '');
  const sep = separadorDeCaminho(base);
  const nome = `${engine}-${id}.json`;
  return base ? `${base}${sep}conversations${sep}${nome}` : `conversations/${nome}`;
}

/** @param {string} texto @returns {string} */
function cortarSufixosDaMesa(texto) {
  return sessionsCore.cutSuffixes(sessionsCore.mesaSuffix(), String(texto || ''));
}

/** @param {number} n @returns {string} */
function pad2Rotulo(n) {
  return String(n).padStart(2, '0');
}

/**
 * Degradação defensiva do `labelFallback` fiel (`desk/lib.cjs:107-111`):
 * só roda se o núcleo gerado falhar; o caminho normal é o núcleo.
 * @param {unknown} preview @param {boolean} valida @param {Date | null} data @returns {string}
 */
function rotuloDaSessaoFallback(preview, valida, data) {
  const quando = valida && data
    ? `${pad2Rotulo(data.getDate())}/${pad2Rotulo(data.getMonth() + 1)}, ${pad2Rotulo(data.getHours())}:${pad2Rotulo(data.getMinutes())}`
    : 'Sessão';
  const nota = String(preview || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  return nota ? `${quando} · ${nota}` : quando;
}

/**
 * `formatSessionLabel` fiel (`desk/lib.cjs:141-159`) sobre o mesmo núcleo
 * gerado `sessions.core.js`: `/conferir` vira "Conferir Xournal++", os blocos
 * da Mesa cortam em `\n\n`+marcador ou espaço+marcador, e `cleanText` colapsa
 * só os espaços ASCII do núcleo (NBSP não vira espaço).
 * @param {{started?: unknown, preview?: unknown, path?: unknown}} sessao @returns {string}
 */
export function rotuloDaSessao({started, preview, path} = {}) {
  const carimbo = started || sessionsCore.sessionStartedFromPath(String(path || ''));
  const data = carimbo ? new Date(/** @type {number} */ (carimbo)) : null;
  const valida = !!data && !Number.isNaN(data.getTime());
  const textoBruto = String(preview || '');
  const chaveQuando = valida && data
    ? `${data.getDate()}/${data.getMonth() + 1},${data.getHours()}:${data.getMinutes()}`
    : '';
  const chave = `${chaveQuando}\u0000${textoBruto}`;
  const guardado = cacheRotuloSessao.get(chave);
  if (guardado !== undefined) {
    cacheRotuloSessao.delete(chave);
    cacheRotuloSessao.set(chave, guardado);
    return guardado;
  }
  let visivel = textoBruto;
  try { visivel = sessionsCore.applyCuts(visivel, sessionsCore.mesaCuts()); } catch { /* o fallback abaixo cobre */ }
  let resultado;
  try {
    const rotulo = sessionsCore.formatSessionLabel('', cortarSufixosDaMesa(visivel), false, valida,
      valida && data ? data.getDate() : 0,
      valida && data ? data.getMonth() + 1 : 0,
      valida && data ? data.getHours() : 0,
      valida && data ? data.getMinutes() : 0);
    resultado = rotulo.startsWith('Conversa') ? `Sessão${rotulo.slice('Conversa'.length)}` : rotulo;
  } catch {
    resultado = rotuloDaSessaoFallback(visivel, valida, data);
  }
  if (cacheRotuloSessao.size >= LS_CACHE_ROTULO_MAX) {
    const maisAntigo = cacheRotuloSessao.keys().next().value;
    if (maisAntigo !== undefined) cacheRotuloSessao.delete(maisAntigo);
  }
  cacheRotuloSessao.set(chave, resultado);
  return resultado;
}

/**
 * O estado de curso saneado como `sanitizeCourseState` fiel
 * (`desk-state-sanitize.cjs:79-88`) nos campos de conversa.
 * @param {unknown} curso @returns {{session: string, sessions: Array<{path: string, started: number, preview: string}>, [chave: string]: any}}
 */
export function sessaoDoEstadoCurso(curso) {
  const origem = curso && typeof curso === 'object' && !Array.isArray(curso) ? /** @type {Record<string, any>} */ (curso) : {};
  const sessions = (Array.isArray(origem.sessions) ? origem.sessions : [])
    .filter((/** @type {any} */ item) => item && typeof item === 'object' && typeof item.path === 'string' && item.path)
    .map((/** @type {any} */ item) => ({
      path: item.path,
      started: Number.isFinite(Number(item.started)) ? Number(item.started) : 0,
      preview: typeof item.preview === 'string' ? item.preview : '',
    }));
  return {...origem, session: typeof origem.session === 'string' ? origem.session : '', sessions};
}

/** @param {unknown} origem @returns {unknown} origem sem o rótulo Pi antigo (cortado) */
function origemSemPiAntigo(origem) {
  if (!origem || typeof origem !== 'object' || Array.isArray(origem) || /** @type {any} */ (origem).engine !== 'pi') return origem;
  return {...origem, engine: ''};
}

/** @param {Record<string, any>} sessao @returns {Record<string, any>} */
export function sessaoPublica(sessao) {
  const caminho = typeof sessao?.path === 'string' ? sessao.path : '';
  const id = typeof sessao?.id === 'string' && sessao.id ? sessao.id : uuidDoCaminhoConversa(caminho);
  const started = Number.isFinite(Number(sessao?.started)) ? Number(sessao.started) : (Number(sessao?.at) || 0);
  const preview = typeof sessao?.preview === 'string' ? sessao.preview : '';
  const label = typeof sessao?.label === 'string' && sessao.label ? sessao.label : rotuloDaSessao({started, preview, path: caminho});
  const origem = sessao?.origin && typeof sessao.origin === 'object' ? sessao.origin : (sessao?.origin || 'mesa');
  return {
    id,
    nativeSessionId: sessao?.nativeSessionId ?? null,
    file: caminho,
    path: caminho,
    label,
    preview,
    at: started,
    started,
    engine: typeof sessao?.engine === 'string' && sessao.engine ? sessao.engine : 'opencode',
    origin: origemSemPiAntigo(origem),
    model: typeof sessao?.model === 'string' ? sessao.model : '',
    ...(sessao?.handoff ? {handoff: sessao.handoff} : {}),
  };
}

/**
 * Fábrica da lista/corrente da conversa principal sobre o estado vivo.
 * @param {{invoke: (comando: string, args?: Record<string, unknown>) => Promise<any>,
 *   dirCasca: () => string, lerEstado: () => any,
 *   aplicarEstado: (patch: Record<string, any>) => void,
 *   gravarEstado?: (origem?: string) => Promise<any>,
 *   cursoAtual?: () => string,
 *   registrarChamada?: (nome: string, detalhe: unknown) => void,
 *   registrarReal?: (nome: string, detalhe: unknown) => void,
 *   novoUuid?: () => string, agora?: () => number,
 *   idLivre?: string}} deps
 */
export function criarLojaDeSessoes(deps) {
  const {invoke} = deps;
  const idLivre = deps.idLivre || LS_LIVRE;
  const agora = deps.agora || (() => Date.now());
  const novoUuid = deps.novoUuid || (() => globalThis.crypto.randomUUID());

  /** @returns {string} */
  function cursoAtualId() {
    if (typeof deps.cursoAtual === 'function') return String(deps.cursoAtual() || '');
    const estado = deps.lerEstado() || {};
    return String(estado.activeCourseId || estado.courseId || 'curso-b1');
  }

  /** @param {unknown} caminhoOuId @returns {string} */
  function alvoDeDescritor(caminhoOuId) {
    if (typeof caminhoOuId !== 'string' || !caminhoOuId) return '';
    const base = nomeDoCaminhoConversa(caminhoOuId);
    if (LS_DESCRITOR_RE.test(base)) return base;
    return LS_UUID_RE.test(caminhoOuId) ? caminhoOuId : '';
  }

  /** Cache LRU de metadados de descritores por nome, validado por `(mtimeMs:tamanho)`
   *  via `casca_stat_simples` e pelo contador de gravação deste processo.
   * @type {Map<string, {sig: string, versao: number, info: Record<string, any>}>} */
  const cacheInfo = new Map();

  /** @param {Record<string, any>} registro @returns {Record<string, any>} */
  function extrairInfoDoRegistro(registro) {
    return {
      id: registro.id,
      nativeSessionId: registro.nativeSessionId ?? null,
      engine: registro.engine,
      started: registro.started,
      preview: registro.preview,
      ...(typeof registro.model === 'string' && registro.model ? {model: registro.model} : {}),
      ...(registro.origin ? {origin: origemSemPiAntigo(registro.origin)} : {}),
      ...(registro.handoff ? {handoff: registro.handoff} : {}),
    };
  }

  /** @param {string} nome @param {{sig: string, versao: number, info: Record<string, any>}} entrada */
  function guardarCacheInfo(nome, entrada) {
    cacheInfo.delete(nome);
    cacheInfo.set(nome, entrada);
    if (cacheInfo.size > LS_CACHE_INFO_MAX) {
      const maisAntigo = cacheInfo.keys().next().value;
      if (maisAntigo !== undefined) cacheInfo.delete(maisAntigo);
    }
  }

  /** Caminho completo do descritor para `casca_stat_simples`, quando disponível.
   * @param {unknown} caminhoOuId @param {string} nome @returns {string} */
  function caminhoParaStat(caminhoOuId, nome) {
    const bruto = typeof caminhoOuId === 'string' ? caminhoOuId : '';
    if (bruto && (bruto.includes('/') || bruto.includes('\\'))) return bruto;
    const casa = LS_DESCRITOR_RE.exec(nome);
    const dir = typeof deps.dirCasca === 'function' ? String(deps.dirCasca() || '') : '';
    if (casa && dir) return caminhoDoDescritorConversa(dir, casa[2], casa[1]);
    return '';
  }

  /** Stat leve do arquivo de descritor: devolve assinatura `mtimeMs:tamanho` só
   *  quando o arquivo regular existe; em ausência/mock devolve `''` e o chamador
   *  confirma por `casca_conversa_ler` (compatível com `ConversasNativasFake`).
   * @param {string} caminhoStat @returns {Promise<string>} */
  async function assinaturaStat(caminhoStat) {
    if (!caminhoStat) return '';
    try {
      const st = await invoke('casca_stat_simples', {caminho: caminhoStat});
      if (!st || typeof st !== 'object') return '';
      const ehArquivo = st.ehArquivo ?? st.eh_arquivo;
      if (ehArquivo === false) return '';
      const tamanho = Number(st.tamanho);
      const mtime = Number(st.mtimeMs ?? st.mtime_ms);
      if (!Number.isFinite(tamanho) || !Number.isFinite(mtime)) return '';
      return `${mtime}:${tamanho}`;
    } catch {
      return '';
    }
  }

  /** Inspeção combinada (existência + metadados) em uma única passada, sem ler
   *  o sidecar `.turn` (que nunca altera os campos de `infoDaSessao`).
   * @param {unknown} caminho @returns {Promise<{existe: boolean, info: Record<string, any> | null}>} */
  async function inspecionarSessao(caminho) {
    const nome = nomeDoCaminhoConversa(String(caminho || ''));
    const casa = LS_DESCRITOR_RE.exec(nome);
    if (!casa) return {existe: false, info: null};
    const caminhoStat = caminhoParaStat(caminho, nome);
    const sig = await assinaturaStat(caminhoStat);
    const versao = versaoEscritaConversa(nome);
    if (sig) {
      const hit = cacheInfo.get(nome);
      if (hit && hit.sig === sig && hit.versao === versao) {
        cacheInfo.delete(nome);
        cacheInfo.set(nome, hit);
        return {existe: true, info: {...hit.info}};
      }
    } else {
      cacheInfo.delete(nome);
    }
    let texto;
    try { texto = await invoke('casca_conversa_ler', {nome}); } catch { texto = null; }
    if (texto === null || texto === undefined) {
      cacheInfo.delete(nome);
      return {existe: false, info: {engine: casa[1], preview: LS_SEM_ARQUIVO}};
    }
    const registro = analisarConversaNativa(texto, nome);
    const info = registro ? extrairInfoDoRegistro(registro) : {engine: casa[1], preview: LS_SEM_ARQUIVO};
    if (sig) guardarCacheInfo(nome, {sig, versao: versaoEscritaConversa(nome), info});
    return {existe: true, info: {...info}};
  }

  /** @template T, R @param {T[]} itens @param {number} limite @param {(item: T) => Promise<R>} fn @returns {Promise<R[]>} */
  async function mapearComLimite(itens, limite, fn) {
    if (itens.length <= 1) return itens.length ? [await fn(itens[0])] : [];
    const saida = new Array(itens.length);
    let cursor = 0;
    const nWorkers = Math.min(limite, itens.length);
    const workers = new Array(nWorkers);
    for (let w = 0; w < nWorkers; w += 1) {
      workers[w] = (async () => {
        while (cursor < itens.length) {
          const i = cursor;
          cursor += 1;
          saida[i] = await fn(itens[i]);
        }
      })();
    }
    await Promise.all(workers);
    return saida;
  }

  /** @param {unknown} caminhoOuId @param {{recuperar?: boolean, propagarErro?: boolean}} [opcoes] */
  async function lerRegistro(caminhoOuId, {recuperar = false, propagarErro = false} = {}) {
    const alvo = alvoDeDescritor(String(caminhoOuId || ''));
    if (!alvo) return null;
    try {
      /* Recuperar é de quem abre a Mesa: na janela solta, o turno em curso é da
         principal, e marcá-lo como incerto regravaria o arquivo dela. */
      return recuperar && deps.soLeitura !== true
        ? await recuperarConversaNativa(invoke, alvo)
        : await lerConversaNativa(invoke, alvo);
    } catch (erro) {
      if (propagarErro) throw erro;
      deps.registrarChamada?.('sessaoDescritorLer', `${String(caminhoOuId)}: ${erro}`);
      return null;
    }
  }

  /** @param {unknown} caminhoOuId @returns {Promise<boolean>} */
  async function existeNoDisco(caminhoOuId) {
    const alvo = alvoDeDescritor(String(caminhoOuId || ''));
    if (!alvo) return false;
    const caminhoStat = caminhoParaStat(caminhoOuId, alvo);
    if (caminhoStat && await assinaturaStat(caminhoStat)) return true;
    try { return await existeConversaNativa(invoke, alvo); } catch { return false; }
  }

  /** @param {unknown} caminho @returns {Promise<Record<string, any> | null>} `sessionInfo` fiel */
  async function infoDaSessao(caminho) {
    return (await inspecionarSessao(caminho)).info;
  }

  /** @param {unknown} caminho @returns {Promise<string>} */
  async function previewDaSessao(caminho) {
    return String((await infoDaSessao(caminho))?.preview || '');
  }

  /** @param {string} cursoId @returns {Record<string, any>} */
  function estadoDoCurso(cursoId) {
    const estado = deps.lerEstado() || {};
    const mapa = estado.courseStates && typeof estado.courseStates === 'object' ? estado.courseStates : {};
    return sessaoDoEstadoCurso(mapa[cursoId]);
  }

  /** @param {string} cursoId @returns {string} */
  function sessaoSalvaDoCurso(cursoId) {
    return estadoDoCurso(cursoId).session;
  }

  /** @param {string} [cursoId] @returns {string} */
  function caminhoAtualDoCurso(cursoId = cursoAtualId()) {
    const estado = deps.lerEstado() || {};
    if (typeof estado.session === 'string' && estado.session) return estado.session;
    return cursoId && cursoId !== idLivre ? sessaoSalvaDoCurso(cursoId) : '';
  }

  /**
   * `courseSessions()` fiel: lista do curso (entradas existentes + corrente),
   * metadados do descritor, ordenada por início decrescente e rotulada.
   * @param {string} [cursoId]
   * @param {{sessaoAtual?: string, incluirAtual?: boolean}} [opcoes]
   * @returns {Promise<Array<Record<string, any>>>}
   */
  async function listaDoCurso(cursoId = cursoAtualId(), {sessaoAtual, incluirAtual = true} = {}) {
    if (!cursoId || cursoId === idLivre) return [];
    const estadoCurso = estadoDoCurso(cursoId);
    const corrente = typeof sessaoAtual === 'string' ? sessaoAtual : (incluirAtual ? caminhoAtualDoCurso(cursoId) : '');
    /** @type {Set<string>} */
    const caminhosUnicos = new Set();
    for (const salva of estadoCurso.sessions) {
      if (salva.path) caminhosUnicos.add(salva.path);
    }
    if (corrente && ehCaminhoDeConversaNativa(corrente)) caminhosUnicos.add(corrente);
    const listaCaminhos = [...caminhosUnicos];
    const resultados = await mapearComLimite(listaCaminhos, LS_CONCORRENCIA_IO, inspecionarSessao);
    /** @type {Map<string, {existe: boolean, info: Record<string, any> | null}>} */
    const inspecionados = new Map();
    for (let i = 0; i < listaCaminhos.length; i += 1) inspecionados.set(listaCaminhos[i], resultados[i]);

    /** @type {Map<string, {path: string, started: number, preview: string}>} */
    const mapa = new Map();
    for (const salva of estadoCurso.sessions) {
      if (!salva.path) continue;
      if (!inspecionados.get(salva.path)?.existe) continue;
      mapa.set(salva.path, {
        path: salva.path,
        started: Number(salva.started) || 0,
        preview: salva.preview || '',
      });
    }
    if (corrente && ehCaminhoDeConversaNativa(corrente)) {
      const anterior = mapa.get(corrente);
      const inspec = inspecionados.get(corrente);
      const info = inspec?.existe ? inspec.info : null;
      mapa.set(corrente, {
        path: corrente,
        started: anterior?.started || agora(),
        preview: anterior?.preview || String(info?.preview || ''),
      });
    }
    /** @type {Array<Record<string, any>>} */
    const lista = [];
    for (const salva of mapa.values()) {
      const info = inspecionados.get(salva.path)?.info ?? null;
      const fundida = {...salva, ...info, path: salva.path};
      if (!Number.isFinite(Number(fundida.started))) fundida.started = salva.started;
      if (typeof fundida.preview !== 'string') fundida.preview = salva.preview;
      fundida.label = rotuloDaSessao(fundida);
      lista.push(fundida);
    }
    lista.sort((a, b) => (Number(b.started) || 0) - (Number(a.started) || 0));
    return lista;
  }

  /**
   * Atualiza ou insere um único caminho numa lista já carregada do curso, sem
   * reler nem re-rotular as outras sessões.
   * @param {Array<Record<string, any>>} listaBase
   * @param {string} caminho
   * @param {Record<string, any> | null} [registroAtual]
   * @returns {Promise<Array<Record<string, any>>>}
   */
  async function atualizarItemNaLista(listaBase, caminho, registroAtual = null) {
    const lista = Array.isArray(listaBase) ? listaBase.slice() : [];
    if (!caminho || !ehCaminhoDeConversaNativa(caminho)) return lista;
    const indice = lista.findIndex((item) => item.path === caminho);
    const anterior = indice >= 0 ? lista[indice] : null;
    const info = registroAtual ? extrairInfoDoRegistro(registroAtual) : await infoDaSessao(caminho);
    const base = {
      path: caminho,
      started: Number(anterior?.started) || Number(info?.started) || agora(),
      preview: typeof anterior?.preview === 'string' && anterior.preview ? anterior.preview : String(info?.preview || ''),
    };
    const fundida = {...base, ...(info || {}), path: caminho};
    if (!Number.isFinite(Number(fundida.started))) fundida.started = base.started;
    if (typeof fundida.preview !== 'string') fundida.preview = base.preview;
    fundida.label = rotuloDaSessao(fundida);
    if (indice >= 0) lista[indice] = fundida;
    else lista.push(fundida);
    lista.sort((a, b) => (Number(b.started) || 0) - (Number(a.started) || 0));
    return lista;
  }

  /**
   * `rememberSession()` fiel em memória: garante a corrente na lista guardada
   * do curso sem trocar `session` do curso.
   * @param {string} [cursoId] @param {string} [sessaoAtual]
   */
  async function lembrarSessaoAtual(cursoId = cursoAtualId(), sessaoAtual = caminhoAtualDoCurso(cursoId)) {
    if (!cursoId || cursoId === idLivre || !sessaoAtual) return;
    const estado = deps.lerEstado() || {};
    const lista = await listaDoCurso(cursoId, {sessaoAtual});
    const mapa = estado.courseStates && typeof estado.courseStates === 'object' ? estado.courseStates : {};
    deps.aplicarEstado({
      courseStates: {
        ...mapa,
        [cursoId]: {
          ...(mapa[cursoId] && typeof mapa[cursoId] === 'object' ? mapa[cursoId] : {}),
          sessions: lista.map((s) => ({path: s.path, started: s.started, preview: s.preview})),
        },
      },
    });
  }

  /** A lista lida no começo da operação só pode ser gravada se o estado ainda
   *  tem as mesmas conversas: outra pode ter nascido (ou sido apagada) enquanto
   *  esta esperava o servidor.
   * @param {unknown} lista @param {string} cursoId @param {string} caminho @returns {boolean} */
  function listaAindaVale(lista, cursoId, caminho) {
    if (!Array.isArray(lista)) return false;
    const daLista = new Set(lista.map((s) => s.path).filter((p) => p !== caminho));
    const guardadas = new Set(estadoDoCurso(cursoId).sessions.map((s) => s.path).filter((p) => p && p !== caminho));
    return daLista.size === guardadas.size && [...daLista].every((p) => guardadas.has(p));
  }

  /**
   * `persist()` fiel nos campos da conversa: grava a corrente e a lista do
   * curso no estado (equivalente ao `desk.json`) e devolve a lista persistida.
   * @param {string} cursoId @param {string} caminho
   * @param {{gravar?: boolean, origem?: string, listaBase?: Array<Record<string, any>>, registroAtual?: Record<string, any> | null}} [opcoes]
   * @returns {Promise<Array<Record<string, any>>>}
   */
  async function gravarSessaoAtual(cursoId, caminho, {gravar = true, origem = 'sessao', listaBase, registroAtual = null} = {}) {
    const estado = deps.lerEstado() || {};
    const patch = {session: caminho};
    /** @type {Array<Record<string, any>>} */
    let lista = [];
    if (cursoId && cursoId !== idLivre) {
      lista = listaAindaVale(listaBase, cursoId, caminho)
        ? await atualizarItemNaLista(/** @type {any[]} */ (listaBase), caminho, registroAtual)
        : await listaDoCurso(cursoId, {sessaoAtual: caminho});
      const mapa = estado.courseStates && typeof estado.courseStates === 'object' ? estado.courseStates : {};
      patch.courseStates = {
        ...mapa,
        [cursoId]: {
          ...(mapa[cursoId] && typeof mapa[cursoId] === 'object' ? mapa[cursoId] : {}),
          session: caminho,
          sessions: lista.map((s) => ({path: s.path, started: s.started, preview: s.preview})),
        },
      };
    }
    deps.aplicarEstado(patch);
    if (gravar && typeof deps.gravarEstado === 'function') await deps.gravarEstado(origem);
    return lista;
  }

  /**
   * Troca a corrente do curso lembrando a anterior quando ela ainda não está
   * na lista guardada (o `persist(); rememberSession(); live.session=...; persist()`
   * fiel de `new-session`/`open-session`).
   * @param {string} cursoId @param {string} novoCaminho
   * @param {{gravar?: boolean, origem?: string, lembrarAnterior?: boolean, listaBase?: Array<Record<string, any>>, registroAtual?: Record<string, any> | null}} [opcoes]
   * @returns {Promise<Array<Record<string, any>>>}
   */
  async function definirCorrenteDoCurso(cursoId, novoCaminho, {gravar = true, origem = 'sessao', lembrarAnterior = true, listaBase, registroAtual = null} = {}) {
    const estado = deps.lerEstado() || {};
    const anterior = typeof estado.session === 'string' ? estado.session : '';
    let baseAtual = listaBase;
    if (lembrarAnterior && anterior && anterior !== novoCaminho && cursoId && cursoId !== idLivre) {
      const guardadas = estadoDoCurso(cursoId).sessions;
      const temAnterior = guardadas.some((s) => s.path === anterior);
      if (!temAnterior) {
        const inspec = await inspecionarSessao(anterior);
        if (inspec.existe) {
          const info = inspec.info;
          const lista = [...guardadas, {path: anterior, started: Number(info?.started) || agora(), preview: String(info?.preview || '')}];
          const mapa = estado.courseStates && typeof estado.courseStates === 'object' ? estado.courseStates : {};
          deps.aplicarEstado({
            courseStates: {
              ...mapa,
              [cursoId]: {
                ...(mapa[cursoId] && typeof mapa[cursoId] === 'object' ? mapa[cursoId] : {}),
                sessions: lista,
              },
            },
          });
          if (Array.isArray(baseAtual)) {
            baseAtual = await atualizarItemNaLista(baseAtual, anterior, info);
          }
        }
      }
    }
    return await gravarSessaoAtual(cursoId, novoCaminho, {gravar, origem, listaBase: baseAtual, registroAtual});
  }

  /** @returns {Promise<number>} próximo `ses_local_N` livre nos descritores guardados */
  async function proximoNumeroLocal() {
    const estado = deps.lerEstado() || {};
    const caminhos = new Set();
    if (typeof estado.session === 'string' && estado.session) caminhos.add(estado.session);
    for (const curso of Object.values(estado.courseStates && typeof estado.courseStates === 'object' ? estado.courseStates : {})) {
      for (const s of sessaoDoEstadoCurso(curso).sessions) caminhos.add(s.path);
    }
    let maior = 0;
    for (const caminho of caminhos) {
      const registro = await lerRegistro(caminho);
      const casa = /^ses_local_(\d+)$/.exec(String(registro?.nativeSessionId || ''));
      if (casa) maior = Math.max(maior, Number(casa[1]) || 0);
    }
    return maior + 1;
  }

  /** @param {Record<string, any>} estado @returns {{model: string, effort?: string} | null} */
  function escolhaPadraoDoEstado(estado) {
    const escolha = [estado?.modelDefault, estado?.modelLast].find((item) =>
      item && typeof item === 'object' && typeof item.provider === 'string' && item.provider
      && typeof item.id === 'string' && item.id);
    if (!escolha) return null;
    return {model: `${escolha.provider}/${escolha.id}`, ...(typeof escolha.effort === 'string' && escolha.effort ? {effort: escolha.effort} : {})};
  }

  /**
   * Cria um descritor novo como `createNativeConversation` +
   * `newSessionPath` fiel e devolve a sessão pública (sem tocá-la no estado).
   * @param {{cursoId?: string, engine?: string, modelo?: string, esforco?: string, extra?: Record<string, any>}} [opcoes]
   * @returns {Promise<Record<string, any>>}
   */
  async function novaSessao({cursoId = cursoAtualId(), engine = 'opencode', modelo, esforco, extra = {}} = {}) {
    const motor = engine === 'claude' ? 'claude' : engine;
    if (motor !== 'opencode' && motor !== 'claude') {
      throw Error(`conversa nativa: recebido engine ${JSON.stringify(engine)}; esperado "opencode" ou "claude".`);
    }
    const estado = deps.lerEstado() || {};
    const padrao = motor === 'opencode' ? escolhaPadraoDoEstado(estado) : null;
    const model = typeof modelo === 'string' && modelo ? modelo : padrao?.model;
    /* O esforço do padrão é do modelo do padrão. */
    const effort = typeof esforco === 'string' && esforco ? esforco : (modelo || extra.model ? undefined : padrao?.effort);
    const started = agora();
    const id = novoUuid();
    const descritor = criarConversaNativa({
      id, engine: motor, courseId: cursoId || '', started, preview: '',
      ...(model ? {model} : {}),
      ...(effort !== undefined ? {effort} : {}),
      ...extra,
    });
    const gravado = await gravarConversaNativa(invoke, descritor);
    const caminho = deps.dirCasca() ? caminhoDoDescritorConversa(deps.dirCasca(), id, motor)
      : (typeof gravado === 'string' && gravado ? gravado : caminhoDoDescritorConversa('', id, motor));
    return sessaoPublica({
      id, nativeSessionId: descritor.nativeSessionId, path: caminho,
      label: rotuloDaSessao({started, preview: ''}), preview: '', started,
      engine: motor, model: model || '', origin: descritor.origin || 'mesa',
      ...(descritor.handoff ? {handoff: descritor.handoff} : {}),
    });
  }

  /**
   * `resumeSession` fiel (`tutor-engine-host.cjs:149-153`): só volta a
   * conversa salva se o motor dela aparece neste release e é nativa; senão
   * cria uma nova pelo `newSessionPath`.
   * @param {unknown} file @param {string} [cursoId] @returns {Promise<string>} caminho escolhido
   */
  async function resumirSessao(file, cursoId = cursoAtualId()) {
    if (typeof file === 'string' && file) {
      if (file.startsWith('tutor/')) {
        const uuid = file.slice('tutor/'.length);
        if (LS_UUID_RE.test(uuid)) {
          const registro = await lerRegistro(uuid);
          if (registro && registro.engine === 'opencode' && registro.nativeSessionId !== undefined) {
            return caminhoDoDescritorConversa(deps.dirCasca(), uuid, 'opencode');
          }
        }
      }
      const nome = nomeDoCaminhoConversa(file);
      if (LS_DESCRITOR_RE.test(nome)) {
        const registro = await lerRegistro(file);
        if (registro && registro.engine === 'opencode') return file;
      }
    }
    const nova = await novaSessao({cursoId});
    return nova.path;
  }

  /** @param {unknown} caminho @returns {Promise<Record<string, any> | null>} descritor completo */
  async function registroDoCaminho(caminho) {
    return await lerRegistro(caminho);
  }

  /** @param {unknown} caminho @returns {Promise<Record<string, any> | null>} sessão pública lida do descritor */
  async function publicoDeCaminho(caminho) {
    if (!ehCaminhoDeConversaNativa(String(caminho || ''))) return null;
    const registro = await lerRegistro(caminho);
    const nome = nomeDoCaminhoConversa(String(caminho || ''));
    const casa = LS_DESCRITOR_RE.exec(nome);
    const info = registro ? extrairInfoDoRegistro(registro) : (casa ? {engine: casa[1], preview: LS_SEM_ARQUIVO} : null);
    return sessaoPublica({path: String(caminho || ''), ...(info || {}), ...(registro ? {id: registro.id} : {})});
  }

  /** @param {string} caminho @param {Record<string, unknown>} patch */
  async function atualizarDescritor(caminho, patch) {
    const nome = nomeDoCaminhoConversa(caminho);
    if (!LS_DESCRITOR_RE.test(nome)) {
      throw Error(`conversa nativa: recebido caminho ${JSON.stringify(caminho)}; esperado conversations/(opencode|claude)-<uuid>.json.`);
    }
    cacheInfo.delete(nome);
    const atualizado = await atualizarConversaNativa(invoke, nome, patch);
    cacheInfo.delete(nome);
    return atualizado;
  }

  return {
    soLeitura: deps.soLeitura === true,
    estado: () => deps.lerEstado() || {},
    cursoAtualId, sessaoSalvaDoCurso, caminhoAtualDoCurso, estadoDoCurso,
    listaDoCurso, atualizarItemNaLista, lembrarSessaoAtual, gravarSessaoAtual, definirCorrenteDoCurso,
    novaSessao, resumirSessao, proximoNumeroLocal, escolhaPadraoDoEstado,
    infoDaSessao, previewDaSessao, existeNoDisco, lerRegistro, registroDoCaminho,
    publicoDeCaminho, atualizarDescritor,
  };
}
