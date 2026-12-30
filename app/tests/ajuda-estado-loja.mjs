// @ts-check
/* Apoio dos testes para a loja fiel da conversa principal: captura o
   `estado.json` gravado por `casca_gravar_estado` e monta a visão da lista
   corrente a partir de `session` + `courseStates[curso].sessions` e dos
   descritores (`conversations/opencode-<uuid>.json`). */

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;

/** @param {unknown} caminho @returns {string} */
export function uuidDoCaminhoTeste(caminho) {
  const casa = UUID_RE.exec(String(caminho || ''));
  return casa ? casa[0] : '';
}

/** @param {any} inicial estado inicial (objeto ou null) */
export function criarEstadoLojaFiel(inicial = null) {
  let estado = inicial && typeof inicial === 'object' ? JSON.parse(JSON.stringify(inicial)) : null;
  /** @param {unknown} texto */
  function carregar(texto) {
    if (typeof texto !== 'string' || !texto) { estado = null; return; }
    try { estado = JSON.parse(texto); } catch { estado = null; }
  }
  /**
   * Embrulha um invoke fake: lê o `estadoJson` inicial do `casca_config`,
   * captura `casca_gravar_estado` e devolve o estado corrente.
   * @param {(comando: string, args?: any) => Promise<any>} invokeOriginal
   */
  function embrulhar(invokeOriginal) {
    return async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (comando === 'casca_gravar_estado') {
        estado = JSON.parse(String(args?.estadoJson ?? '{}'));
        return undefined;
      }
      const resultado = await invokeOriginal(comando, args);
      if (comando === 'casca_config' && resultado && typeof resultado === 'object'
        && Object.prototype.hasOwnProperty.call(resultado, 'estadoJson')) {
        carregar(resultado.estadoJson);
      }
      return resultado;
    };
  }
  return {
    embrulhar,
    carregar,
    /** Intercepta os comandos do estado; `tratado: false` deixa seguir o fake. */
    interceptar(/** @type {string} */ comando, /** @type {any} */ args = {}) {
      if (comando === 'casca_gravar_estado') {
        estado = JSON.parse(String(args?.estadoJson ?? '{}'));
        return {tratado: true, valor: undefined};
      }
      return {tratado: false, valor: undefined};
    },
    aplicar(/** @type {Record<string, any>} */ patch) {
      estado = {...(estado || {}), ...patch};
      return estado;
    },
    texto: () => (estado ? JSON.stringify(estado) : null),
    estado: () => estado,
    sessao: () => (estado && typeof estado.session === 'string' ? estado.session : ''),
    curso: (/** @type {string} */ cursoId = 'curso-b1') => {
      const mapa = estado && estado.courseStates && typeof estado.courseStates === 'object' ? estado.courseStates : {};
      return mapa[cursoId] || {};
    },
  };
}

/**
 * Visão no formato antigo `{current, sessions}` para inspeções existentes:
 * `current` é o UUID do `state.session`; `sessions` vem de
 * `courseStates[curso].sessions` + corrente, enriquecida pelo descritor.
 * @param {ReturnType<typeof criarEstadoLojaFiel>} estadoFake
 * @param {(id: string) => any} lerDescritor
 * @param {string} [cursoPadrao]
 */
export function lojaTutorDaFila(estadoFake, lerDescritor, cursoPadrao = 'curso-b1') {
  const estado = estadoFake.estado() || {};
  const cursoId = estado.activeCourseId || estado.courseId || cursoPadrao;
  const curso = estadoFake.curso(cursoId) || estadoFake.curso(cursoPadrao) || {};
  const caminhoAtual = typeof estado.session === 'string' ? estado.session : '';
  const caminhos = [];
  for (const salva of Array.isArray(curso.sessions) ? curso.sessions : []) {
    if (typeof salva?.path === 'string' && salva.path && !caminhos.includes(salva.path)) caminhos.push(salva.path);
  }
  if (caminhoAtual && !caminhos.includes(caminhoAtual)) caminhos.push(caminhoAtual);
  const sessions = caminhos.map((caminho) => {
    const id = uuidDoCaminhoTeste(caminho);
    let registro = {};
    try { registro = (id && lerDescritor(id)) || {}; } catch { registro = {}; }
    return {
      id,
      path: caminho,
      nativeSessionId: registro.nativeSessionId ?? null,
      label: '',
      preview: typeof registro.preview === 'string' ? registro.preview : '',
      started: Number(registro.started) || 0,
      engine: registro.engine || 'opencode',
      origin: registro.origin || 'mesa',
      model: typeof registro.model === 'string' ? registro.model : '',
      ...registro,
    };
  });
  sessions.sort((a, b) => (Number(a.started) || 0) - (Number(b.started) || 0));
  return {current: uuidDoCaminhoTeste(caminhoAtual), sessions};
}
