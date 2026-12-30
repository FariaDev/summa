// @ts-check
/* A matéria de quem chamou a ferramenta. O MCP `mesa` é um processo por
   conversa e o Rust põe o id dela no ambiente dele (`SUMMA_CONVERSA`); o
   pedido volta com esse id, nunca com algo escrito pelo modelo. Daqui sai a
   matéria gravada na conversa, e não a que está na tela: o aluno pode trocar
   de matéria com o tutor da outra ainda respondendo. `lugar` diz onde fica o
   que ela mostra ou guarda.
   Porta de `material-search.cjs` e de `materialList`/`progressSummary`
   (`services.cjs:78-143`) da 1.5.3. */
import {describeReceived as descreverRecebidoFiel} from './src/error-detail.mjs';

const ID_LIVRE_TUTOR = 'mesa-free';
const RESULTADOS_PADRAO_BUSCA = 5;
const MAX_MATERIAIS_LISTADOS = 200;
const MAX_ITENS_PROGRESSO = 5;
const UUID_CONVERSA_TUTOR = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Frases que o tutor lê. As `err.*` são as do catálogo da 1.5.3. */
export const TEXTOS_TUTOR_MATERIA = {
  'pt-BR': {
    'err.note.sessionChanged': 'A sessão mudou; salve a nota na sessão atual.',
    'err.sidechat.wrongSession': 'Esta conversa à parte não pertence à sessão atual.',
    'err.searchTool.course': 'Busca no material: a matéria {received} não está autorizada nesta sessão.',
    'err.searchTool.limit': 'Busca no material: `limite` recebeu {received}; esperado um inteiro de {min} a {max}.',
    'err.searchTool.queryLong': 'Busca no material: a consulta tem {length} caracteres; o máximo é {max}.',
    'err.searchTool.queryShort': 'Busca no material: a consulta tem {length} caractere(s); esperado pelo menos {min}.',
    'err.searchTool.queryType': 'Busca no material: `consulta` recebeu {received}; esperado texto de {min} a {max} caracteres.',
    semConversa: 'A Summa não identificou de qual matéria é esta conversa. Peça ao aluno para reabrir a conversa e tente de novo.',
    semMateria: 'A matéria {received} desta conversa não está mais na Summa. Peça ao aluno para conferir as matérias em Ajustes.',
  },
  en: {
    'err.note.sessionChanged': 'The session changed; save the note in the current session.',
    'err.sidechat.wrongSession': 'This side chat does not belong to the current session.',
    'err.searchTool.course': 'Material search: course {received} is not authorized in this session.',
    'err.searchTool.limit': 'Material search: `limite` received {received}; expected an integer from {min} to {max}.',
    'err.searchTool.queryLong': 'Material search: the query has {length} characters; the maximum is {max}.',
    'err.searchTool.queryShort': 'Material search: the query has {length} character(s); expected at least {min}.',
    'err.searchTool.queryType': 'Material search: `consulta` received {received}; expected text from {min} to {max} characters.',
    semConversa: 'Summa could not tell which course this conversation belongs to. Ask the student to reopen the conversation and try again.',
    semMateria: 'The course {received} of this conversation is no longer in Summa. Ask the student to check the courses in Settings.',
  },
};

/** @typedef {{id: string, name: string, path: string}} MateriaTutor */
/** @typedef {{curso: MateriaTutor, livre: Record<string, any> | null}} DonaDaConversa */
/** @typedef {{principal: string, lateral: null} | {principal: '', lateral: Record<string, any>}} LugarDaConversa */

/**
 * Fábrica das leituras de material do tutor, sempre na matéria da conversa.
 * @param {{
 *   lerDescritor: (uuid: string) => Promise<Record<string, any> | null>,
 *   lerLaterais: () => Promise<Array<Record<string, any>>>,
 *   conversaNaTela: () => string, cursoNaTela: () => MateriaTutor, cursos: () => MateriaTutor[],
 *   donoDoLegado: () => string, sessoesLivres: () => Array<Record<string, any>>,
 *   biblioteca: (curso: MateriaTutor, naTela: boolean) => Promise<Array<{name?: string, path: string}>>,
 *   materiaisLivres: (materiais: any[]) => Promise<Array<{name?: string, path: string}>>,
 *   avulsos: () => string[], caminhoReal: (caminho: string) => Promise<string | null>,
 *   buscar: (opcoes: Record<string, any>) => Promise<any>, limitesBusca: () => {minimo: number, maximo: number, resultados: number},
 *   caderno: (curso: MateriaTutor) => Promise<any>, idioma: () => string, caminhoDaConversa: (uuid: string) => string}} deps
 * @returns {{dona: (uuid: unknown) => Promise<DonaDaConversa>, lugar: (uuid: unknown) => Promise<LugarDaConversa>,
 *   erro: (chave: string, args?: Record<string, unknown>) => Error, buscar: (pedido: any) => Promise<any>,
 *   pdfs: (conversa: unknown) => Promise<Array<{name: string, path: string}>>,
 *   listar: (pedido: any) => Promise<any>, progresso: (pedido: any) => Promise<any>}}
 * @example await criarTutorMateria(deps).listar({conversa: 'e7972879-610a-4ddf-b122-45dc3520cd4d'})
 */
export function criarTutorMateria(deps) {
  const erro = (/** @type {string} */ chave, /** @type {Record<string, unknown>} */ args = {}) => {
    const textos = /** @type {Record<string, string>} */ (TEXTOS_TUTOR_MATERIA[deps.idioma() === 'en' ? 'en' : 'pt-BR']);
    return Error(textos[chave].replace(/\{(\w+)\}/g, (_tudo, nome) => String(args[nome] ?? '')));
  };
  const nomeDe = (/** @type {string} */ caminho) => String(caminho || '').split(/[\\/]/).pop() || '';
  const ehDaConversa = (/** @type {unknown} */ caminho, /** @type {string} */ uuid) => (
    typeof caminho === 'string' && nomeDe(caminho).replace(/^(?:opencode|claude)-/, '').replace(/\.json$/, '') === uuid
  );

  const uuidDe = (/** @type {unknown} */ conversa) => {
    if (typeof conversa !== 'string' || !UUID_CONVERSA_TUTOR.test(conversa)) throw erro('semConversa');
    return conversa;
  };
  const lateralDe = async (/** @type {string} */ uuid) => (
    (await deps.lerLaterais()).find((um) => ehDaConversa(um?.nativePath || um?.claude, uuid))
  );

  /** A sessão Livre dona da conversa; o lateral responde pela principal dele. @param {string} uuid */
  async function sessaoLivreDe(uuid) {
    const sessoes = deps.sessoesLivres();
    const direta = sessoes.find((registro) => ehDaConversa(registro?.nativePath, uuid));
    if (direta) return direta;
    const lateral = await lateralDe(uuid);
    return (lateral && sessoes.find((registro) => registro?.nativePath && registro.nativePath === lateral.mainSession)) || null;
  }

  /**
   * Onde mora o que a conversa mostra ou guarda: o descritor do lateral ou o
   * caminho da principal, a chave dos cartões e dos quadros. O livro não tem.
   * @param {unknown} conversa @returns {Promise<LugarDaConversa>}
   * @example await lugar(uuid) // {principal: '/…/opencode-<uuid>.json', lateral: null}
   */
  async function lugar(conversa) {
    const uuid = uuidDe(conversa);
    const lateral = await lateralDe(uuid);
    if (lateral) return {principal: '', lateral};
    const descritor = await deps.lerDescritor(uuid).catch(() => null);
    if (!descritor || String(descritor.courseId || '').startsWith('livro:')) throw erro('semConversa');
    return {principal: deps.caminhoDaConversa(uuid), lateral: null};
  }

  /** @param {unknown} conversa @returns {Promise<DonaDaConversa>} */
  async function dona(conversa) {
    const uuid = uuidDe(conversa);
    const descritor = await deps.lerDescritor(uuid).catch(() => null);
    const naTela = deps.cursoNaTela();
    let id = typeof descritor?.courseId === 'string' ? descritor.courseId : '';
    /* Sem matéria gravada, a da tela só vale para a conversa que está na tela. */
    if (!id && deps.conversaNaTela() === uuid) id = naTela.id;
    if (!id || id.startsWith('livro:')) throw erro('semConversa');
    if (id === ID_LIVRE_TUTOR) {
      const livre = await sessaoLivreDe(uuid);
      if (!livre) throw erro('semConversa');
      return {curso: {id, name: '', path: ''}, livre};
    }
    const conhecidas = deps.cursos();
    /* Conversa de antes de haver matérias: é da que herdou os dados antigos. */
    if (id === 'curso-b1' && !conhecidas.some((um) => um.id === id)) id = deps.donoDoLegado() || id;
    const curso = conhecidas.find((um) => um.id === id) || (naTela.id === id ? naTela : null);
    if (!curso) throw erro('semMateria', {received: descreverRecebidoFiel(id)});
    return {curso, livre: null};
  }

  /** @param {any} pedido @returns {{query: string, limit: number}} */
  function argumentosDaBusca(pedido) {
    const {minimo, maximo, resultados} = deps.limitesBusca();
    const {consulta, limite} = pedido || {};
    if (typeof consulta !== 'string') throw erro('err.searchTool.queryType', {received: descreverRecebidoFiel(consulta), min: minimo, max: maximo});
    const query = consulta.trim();
    if (query.length < minimo) throw erro('err.searchTool.queryShort', {length: query.length, min: minimo});
    if (query.length > maximo) throw erro('err.searchTool.queryLong', {length: query.length, max: maximo});
    if (limite === undefined || limite === null) return {query, limit: RESULTADOS_PADRAO_BUSCA};
    if (typeof limite !== 'number' || !Number.isInteger(limite) || limite < 1 || limite > resultados) {
      throw erro('err.searchTool.limit', {received: descreverRecebidoFiel(limite), min: 1, max: resultados});
    }
    return {query, limit: limite};
  }

  /** `buscar_material`: só o texto dos PDFs da matéria (na Livre, da sessão). @param {any} pedido */
  async function buscar(pedido) {
    const {query, limit} = argumentosDaBusca(pedido);
    const {curso, livre} = await dona(pedido?.conversa);
    const achado = await deps.buscar({
      query, limit, soCurso: curso.id,
      scope: {sources: ['pdf'], courses: [curso.id], freeSessionId: String(livre?.id || '')},
    });
    return {
      searched: true, query: achado.query, limit: achado.limit,
      short: achado.short === true, truncated: achado.truncated === true,
      indexing: achado.index?.incomplete === true,
      hits: (achado.hits || []).map((/** @type {any} */ hit) => ({
        path: hit.path || '', name: hit.fileName || '', page: Math.max(1, hit.page || 0), snippet: hit.snippet || '',
      })),
    };
  }

  /** Os PDFs da matéria da conversa, com o nome e o caminho que a tela usa. @param {unknown} conversa @returns {Promise<Array<{name: string, path: string}>>} */
  async function pdfs(conversa) {
    const {curso, livre} = await dona(conversa);
    const achados = livre ? await deps.materiaisLivres(livre.materials || [])
      : await deps.biblioteca(curso, deps.cursoNaTela().id === curso.id);
    return achados.map(({name, path}) => ({name: String(name || ''), path})).filter(({name}) => name);
  }

  /** `listar_materiais`: os PDFs que `ler_pdf` abre, por nome e caminho. @param {any} pedido */
  async function listar(pedido) {
    const {curso, livre} = await dona(pedido?.conversa);
    const naTela = !livre && deps.cursoNaTela().id === curso.id;
    const achados = livre
      ? await deps.materiaisLivres(livre.materials || [])
      : await deps.biblioteca(curso, naTela);
    const caminhos = achados.map((um) => um?.path);
    /* O PDF solto na mesa é da matéria que está na tela, não da conversa de outra. */
    if (naTela || (livre && deps.cursoNaTela().id === ID_LIVRE_TUTOR && ehDaConversa(livre.nativePath, deps.conversaNaTela()))) {
      caminhos.push(...deps.avulsos());
    }
    /** @type {Map<string, {name: string, path: string}>} */
    const porCaminho = new Map();
    for (const caminho of caminhos) {
      if (typeof caminho !== 'string' || !/\.pdf$/i.test(caminho)) continue;
      const real = await deps.caminhoReal(caminho);
      if (real && !porCaminho.has(real)) porCaminho.set(real, {name: nomeDe(real), path: real});
    }
    const materials = [...porCaminho.values()].sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path));
    return {listed: true, materials: materials.slice(0, MAX_MATERIAIS_LISTADOS), truncated: materials.length > MAX_MATERIAIS_LISTADOS};
  }

  /** `ver_progresso`: a conta que o Caderno mostra, com os vencidos mais antigos. @param {any} pedido */
  async function progresso(pedido) {
    const {curso} = await dona(pedido?.conversa);
    const {summary, items} = await deps.caderno(curso);
    return {
      progress: true, due: summary.due, active: summary.active, inactive: summary.inactive,
      items: items.slice(0, MAX_ITENS_PROGRESSO).map((/** @type {any} */ item) => ({
        question: String(item.question).slice(0, 160), name: item.ref?.name || '', page: item.ref?.page || 0,
      })),
    };
  }

  return {dona, lugar, erro, buscar, pdfs, listar, progresso};
}
