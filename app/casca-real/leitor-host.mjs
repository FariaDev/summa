// @ts-check
/* O leitor legado sobre o transporte: lista `conversations/`, `sidechats/`
   e `activities/` pelos comandos somente-leitura `casca_legado_*` do Rust,
   valida/normaliza com os parsers puros de `leitor-legado.mjs` e resolve
   anexos por referência (ausente vira marcador, como o `resolveMessages`
   fiel). Varreduras são memorizadas: o legado é somente-leitura e nada
   muda embaixo durante a sessão. Falha de transporte vira lista vazia
   logada — o porte sem pasta legada abre normal. */

import {
  PREFIXO_LEGADO, PREVISAO_INDISPONIVEL, RE_DESCRITOR_LEGADO, RE_ID_LATERAL_LEGADO, ehArquivoPiLegado,
  analisarDescritorLateral, analisarDescritorNativo, ehObjetoLegado, ehRetomavelLateralLegado,
  baseDeRelativo, montarAtividadesLegadas, normalizarMensagensLegadas, relativoDeToken, textoLegado, tokenDeRelativo,
} from './leitor-legado.mjs';

/**
 * @typedef {{session: string, rel: string, courseId: string, engine: string, preview: string,
 *   started: number, at: number, model: string, invalid: boolean, nativeSessionId: string}} LinhaLegada
 */

/**
 * O leitor sobre `invoke`: lista arquivos legados, valida, resolve anexos.
 * Varredura de conversas é memorizada (legado é somente-leitura; nada muda
 * embaixo durante a sessão). Falha de transporte vira lista vazia logada —
 * o porte sem pasta legada abre normal.
 * @param {{invoke: (comando: string, args?: Record<string, unknown>) => Promise<any>,
 *   registrar?: (nome: string, detalhe: unknown) => void,
 *   dirCasca?: () => string}} deps
 * @returns {{listarConversas: () => Promise<LinhaLegada[]>,
 *   abrirConversa: (token: string) => Promise<{engine: string, courseId: string, id: string, messages: Record<string, any>[], invalid: boolean, uncertain: boolean, nativeSessionId: string, nativeEstablished: boolean, model: string, started: number, preview: string, mensagensBase: Record<string, any>[]}>,
 *   listarLateral: () => Promise<{mapping: Record<string, string>, descriptors: Record<string, Record<string, any>>}>,
 *   listarAtividades: () => Promise<{items: Record<string, any>[], states: Record<string, any>}>}}
 */
function criarLeitorLegado(deps) {
  /** @type {Promise<LinhaLegada[]> | null} */
  let varreduraConversas = null;
  /** @type {Promise<{mapping: Record<string, string>, descriptors: Record<string, Record<string, any>>}> | null} */
  let varreduraLateral = null;

  /** @param {string} rel @returns {Promise<string | null>} */
  async function lerTexto(rel) {
    try {
      const texto = await deps.invoke('casca_legado_ler', {relativo: rel});
      return typeof texto === 'string' ? texto : null;
    } catch (erro) {
      deps.registrar?.('leitorLegadoLer', `${rel} ilegível: ${erro}`);
      return null;
    }
  }

  /** @param {string} pasta @returns {Promise<string[]>} */
  async function listarPasta(pasta) {
    try {
      const lista = await deps.invoke('casca_legado_listar', {pasta});
      return Array.isArray(lista) ? lista.filter((r) => typeof r === 'string') : [];
    } catch (erro) {
      deps.registrar?.('leitorLegadoListar', `${pasta} ilegível: ${erro}`);
      return [];
    }
  }

  /**
   * Registro migrado (`estado.json` do porte): basename do arquivo →
   * matéria/início. É a mesma fonte que o host fiel usa (`courseStates`)
   * para conhecer descritores corrompidos.
   * @returns {Promise<Map<string, {courseId: string, started: number}>>}
   */
  async function registroDeCursos() {
    const mapa = new Map();
    const texto = await lerTexto('estado.json');
    if (!texto) return mapa;
    /** @type {any} */
    let estado;
    try { estado = JSON.parse(texto); } catch { return mapa; }
    if (!ehObjetoLegado(estado) || !ehObjetoLegado(estado.courseStates)) return mapa;
    for (const [courseId, curso] of Object.entries(estado.courseStates)) {
      if (!ehObjetoLegado(curso) || !Array.isArray(curso.sessions)) continue;
      for (const sessao of curso.sessions) {
        if (!ehObjetoLegado(sessao) || typeof sessao.path !== 'string' || !sessao.path) continue;
        const base = sessao.path.replace(/\\/g, '/').split('/').pop() || '';
        if (base && !mapa.has(base)) {
          mapa.set(base, {courseId, started: Number(sessao.started) || 0});
        }
      }
    }
    return mapa;
  }

  /** Descritores nativos que pertencem a um chat lateral (loja própria ou
   *  `sidechats/` legado) não viram conversa principal no seletor. */
  async function nativosDeLaterais() {
    /** @type {Set<string>} */
    const nomes = new Set();
    const guardar = (/** @type {unknown} */ caminho) => {
      if (typeof caminho !== 'string' || !caminho) return;
      const base = baseDeRelativo(caminho.replace(/\\/g, '/'));
      if (RE_DESCRITOR_LEGADO.test(base)) nomes.add(base);
    };
    try {
      const texto = await deps.invoke('casca_lateral_antiga_ler');
      const loja = typeof texto === 'string' && texto ? JSON.parse(texto) : null;
      for (const descritor of Object.values(ehObjetoLegado(loja?.descriptors) ? loja.descriptors : {})) {
        if (!ehObjetoLegado(descritor)) continue;
        guardar(descritor.claude);
        guardar(descritor.nativePath);
        if (typeof descritor.nativeId === 'string' && RE_DESCRITOR_LEGADO.test(`opencode-${descritor.nativeId}.json`)) {
          nomes.add(`opencode-${descritor.nativeId}.json`);
        }
      }
    } catch { /* loja antiga ausente ou ilegível: segue só com o legado */ }
    for (const rel of await listarPasta('sidechats')) {
      if (rel.split('/').length !== 2 || !/^sc-[0-9a-f-]{36}\.json$/.test(baseDeRelativo(rel))) continue;
      const texto = await lerTexto(rel);
      if (!texto) continue;
      try {
        const lateral = JSON.parse(texto);
        if (ehObjetoLegado(lateral)) guardar(lateral.claude);
      } catch { /* lateral corrompido: listarLateral já o pula */ }
    }
    return nomes;
  }

  /** @returns {Promise<LinhaLegada[]>} */
  async function varrerConversas() {
    const [rels, registro, laterais] = await Promise.all([listarPasta('conversations'), registroDeCursos(), nativosDeLaterais()]);
    /** @type {LinhaLegada[]} */
    const linhas = [];
    for (const rel of rels) {
      if (rel.split('/').length !== 2) continue;
      const base = baseDeRelativo(rel);
      if (laterais.has(base)) continue;
      const nativo = RE_DESCRITOR_LEGADO.exec(base);
      if (nativo) {
        const registroNativo = analisarDescritorNativo(await lerTexto(rel), rel);
        if (registroNativo) {
          linhas.push({
            session: tokenDeRelativo(rel), rel, courseId: registroNativo.courseId,
            engine: nativo[1], preview: textoLegado(registroNativo.preview),
            started: Number(registroNativo.started) || 0, at: Number(registroNativo.started) || 0,
            model: textoLegado(registroNativo.model), invalid: false,
            nativeSessionId: typeof registroNativo.nativeSessionId === 'string' ? registroNativo.nativeSessionId : '',
          });
        } else {
          const conhecido = registro.get(base);
          if (conhecido) {
            linhas.push({
              session: tokenDeRelativo(rel), rel, courseId: conhecido.courseId,
              engine: nativo[1], preview: PREVISAO_INDISPONIVEL,
              started: conhecido.started, at: conhecido.started, model: '', invalid: true,
              nativeSessionId: '',
            });
          } else {
            deps.registrar?.('leitorLegadoConv', `${rel} corrompido sem registro: pulado`);
          }
        }
        continue;
      }
    }
    deps.registrar?.('leitorLegadoListar', `${linhas.length} conversa(s) legada(s)`);
    return linhas;
  }

  /**
   * Resolve anexos por referência (`resolveMessages` fiel): anexo lido vira
   * `data` base64; ausente/ilegível vira o marcador de texto.
   * @param {Record<string, any>[]} mensagens @param {string} rel do descritor
   * @returns {Promise<Record<string, any>[]>}
   */
  async function resolverAnexos(mensagens, rel) {
    const idConversa = baseDeRelativo(rel).replace(/\.json$/, '');
    const saida = [];
    for (const mensagem of mensagens) {
      if (!Array.isArray(mensagem.content)) { saida.push(mensagem); continue; }
      /** @type {Record<string, any>[]} */
      const content = [];
      for (const parte of mensagem.content) {
        if (!ehObjetoLegado(parte) || parte.type !== 'image' || typeof parte.data === 'string' && parte.data
          || typeof parte.attachment !== 'string' || !parte.attachment) {
          content.push(parte);
          continue;
        }
        const relAnexo = `conversations/attachments/${idConversa}/${parte.attachment}`;
        /** @type {string | null} */
        let base64 = null;
        try {
          const lido = await deps.invoke('casca_legado_ler_base64', {relativo: relAnexo});
          base64 = typeof lido === 'string' && lido ? lido : null;
        } catch { base64 = null; }
        if (base64) {
          content.push({
            type: 'image', data: base64,
            mimeType: textoLegado(parte.mimeType) || 'image/png',
            ...(typeof parte.source === 'string' && parte.source ? {source: parte.source} : {}),
          });
        } else {
          content.push({type: 'text', text: TEXTO_IMAGEM_AUSENTE});
        }
      }
      saida.push({...mensagem, content});
    }
    return saida;
  }

  /** @returns {Promise<LinhaLegada[]>} */
  const listarConversas = () => {
    if (!varreduraConversas) varreduraConversas = varrerConversas();
    return varreduraConversas;
  };

  return {
    listarConversas,
    abrirConversa: async (token) => {
      const rel = relativoDeToken(token);
      const base = baseDeRelativo(rel);
      const nativo = RE_DESCRITOR_LEGADO.exec(base);
      if (rel.split('/').length !== 2 || !nativo) {
        throw new Error(`Conversa legada inválida: recebido token ${JSON.stringify(token)}; esperado "${PREFIXO_LEGADO}conversations/<arquivo>".`);
      }
      const registro = analisarDescritorNativo(await lerTexto(rel), rel);
      if (!registro) {
        const rows = await listarConversas();
        const linha = rows.find((r) => r.rel === rel);
        return {
          engine: nativo[1], courseId: linha?.courseId || '', id: '', messages: [],
          invalid: true, uncertain: false, nativeSessionId: '', nativeEstablished: false,
          model: '', started: linha?.started || 0, preview: linha?.preview || '', mensagensBase: [],
        };
      }
      /* `mensagensBase` é o retrato normalizado SEM resolver anexos (referência
         `{attachment}` preservada): é ele que a retomada guarda na loja
         própria como histórico inicial — compacto e sem duplicar bytes. */
      const mensagensBase = normalizarMensagensLegadas(registro.messages || []);
      const mensagens = await resolverAnexos(mensagensBase, rel);
      return {
        engine: nativo[1], courseId: textoLegado(registro.courseId),
        /* O `record.id` fiel do descritor legado (UUID): chave da pasta da
           conversa em `opencode-workspaces/<uuid>`. */
        id: typeof registro.id === 'string' ? registro.id : '',
        messages: mensagens,
        invalid: false, uncertain: ehObjetoLegado(registro.delivery) && registro.delivery.status === 'uncertain',
        nativeSessionId: typeof registro.nativeSessionId === 'string' ? registro.nativeSessionId : '',
        nativeEstablished: registro.nativeEstablished === true,
        importedTranscript: typeof registro.importedTranscript === 'string' ? registro.importedTranscript : '',
        importedPrefixLength: Number.isInteger(registro.importedPrefixLength) ? registro.importedPrefixLength : 0,
        model: textoLegado(registro.model), started: Number(registro.started) || 0,
        preview: textoLegado(registro.preview), mensagensBase,
      };
    },
    listarLateral: () => {
      if (varreduraLateral) return varreduraLateral;
      varreduraLateral = (async () => {
        const rels = await listarPasta('sidechats');
        /** @type {Record<string, string>} */
        const mapping = {};
        const textoIndice = rels.includes('sidechats/index.json') ? await lerTexto('sidechats/index.json') : null;
        if (textoIndice) {
          try {
            const indice = JSON.parse(textoIndice);
            if (ehObjetoLegado(indice) && ehObjetoLegado(indice.mapping)) {
              for (const [sessao, id] of Object.entries(indice.mapping)) {
                if (typeof id === 'string' && RE_ID_LATERAL_LEGADO.test(id)) {
                  const base = sessao.replace(/\\/g, '/').split('/').pop() || '';
                  if (ehArquivoPiLegado(base)) continue;
                  const chave = RE_DESCRITOR_LEGADO.test(base) ? tokenDeRelativo(`conversations/${base}`) : sessao;
                  mapping[chave] = id;
                }
              }
            }
          } catch { deps.registrar?.('leitorLegadoLateral', 'sidechats/index.json ilegível: pulado'); }
        }
        /** @type {Record<string, Record<string, any>>} */
        const descriptors = {};
        const vivos = new Set();
        for (const rel of rels) {
          const base = baseDeRelativo(rel);
          if (rel.split('/').length !== 2 || !/^sc-[0-9a-f-]{36}\.json$/.test(base)) continue;
          const id = base.slice(0, -'.json'.length);
          const descritor = analisarDescritorLateral(await lerTexto(rel), id);
          if (!descritor) {
            deps.registrar?.('leitorLegadoLateral', `${rel} corrompido: pulado`);
            continue;
          }
          /* Loja viva do porte em `sidechats/` (mesmo caminho da fiel):
             `mainSession` é o caminho absoluto da conversa principal viva
             em `<dirCasca>/conversations/` (ou `tutor/...` em lojas antigas);
             só o caminho absoluto de outra raiz (1.5.3 copiada) fica para o
             leitor legado. */
          const mainLido = textoLegado(descritor.mainSession);
          const raiz = typeof deps.dirCasca === 'function'
            ? String(deps.dirCasca() || '').replace(/\\/g, '/').replace(/\/+$/, '') : '';
          const mainNorm = mainLido.replace(/\\/g, '/');
          const daLojaViva = !!raiz && mainNorm.startsWith(`${raiz}/conversations/`);
          if (daLojaViva || !/^(\/|[A-Za-z]:[\\/]|\\\\)/.test(mainLido)) {
            vivos.add(id);
            continue;
          }
          const reescrever = (/** @type {string} */ caminho) => {
            const b = caminho.replace(/\\/g, '/').split('/').pop() || '';
            return RE_DESCRITOR_LEGADO.test(b) ? tokenDeRelativo(`conversations/${b}`) : caminho;
          };
          descritor.mainSession = reescrever(textoLegado(descritor.mainSession));
          if (ehObjetoLegado(descritor.context)) descritor.context.mainSession = descritor.mainSession;
          /* O `ses_` do lateral mora no descritor nativo do `nativePath`
             (o `resume` do `connectSide` fiel): resolvê-lo aqui decide a
             retomada na fronteira — o shim só consome o campo pronto. */
          /** @type {{nativeSessionId: string, model: string, token: string} | null} */
          let retomadaLegada = null;
          const baseNativo = baseDeRelativo(textoLegado(descritor.nativePath).replace(/\\/g, '/'));
          if (RE_DESCRITOR_LEGADO.test(baseNativo)) {
            const relNativo = `conversations/${baseNativo}`;
            const registroNativo = analisarDescritorNativo(await lerTexto(relNativo), relNativo);
            if (registroNativo && ehRetomavelLateralLegado(descritor, registroNativo)) {
              retomadaLegada = {
                nativeSessionId: textoLegado(registroNativo.nativeSessionId),
                model: textoLegado(registroNativo.model), token: tokenDeRelativo(relNativo),
                nativeId: typeof registroNativo.id === 'string' ? registroNativo.id : '',
                nativeEstablished: registroNativo.nativeEstablished === true,
                started: Number(registroNativo.started) || 0,
                preview: textoLegado(registroNativo.preview),
              };
            }
          }
          descriptors[id] = {...descritor, legado: true, ...(retomadaLegada ? {retomadaLegada} : {})};
        }
        for (const [sessao, id] of Object.entries(mapping)) {
          if (vivos.has(id)) delete mapping[sessao];
        }
        return {mapping, descriptors};
      })();
      return varreduraLateral;
    },
    listarAtividades: async () => {
      const rels = await listarPasta('activities');
      /** @type {Map<string, string>} */
      const arquivos = new Map();
      for (const rel of rels) {
        if (!/^activities\/[^/]+\/(index\.json|state\.json)$/.test(rel)
          && !/^activities\/[^/]+\/docs\/[^/]+\.json$/.test(rel)) continue;
        const texto = await lerTexto(rel);
        if (texto !== null) arquivos.set(rel, texto);
      }
      /** @type {Map<string, string>} */
      const tokenPorUuid = new Map();
      for (const linha of await listarConversas()) {
        const casa = RE_DESCRITOR_LEGADO.exec(baseDeRelativo(linha.rel));
        if (casa) tokenPorUuid.set(casa[2].toLowerCase(), linha.rel);
      }
      return montarAtividadesLegadas(arquivos, tokenPorUuid);
    },
  };
}


export {criarLeitorLegado};
