// @ts-check
/* A conversa do tutor de cada livro (porte de `desk/src/livros/tutor-host.cjs`
   da 1.5.3): uma sessão contínua por livro, separada das conversas da matéria.
   Na 1.5.3 ela passa pelo mesmo `connectSide` do chat lateral; aqui é o mesmo
   `criarLateral`, uma instância por conversa, com a loja nativa como única
   cópia. `livros/<id>/tutor.json` só aponta para o registro. */
import {criarLateral} from './sidechat-shim.mjs';
import {criarConversaNativa, existeConversaNativa, gravarConversaNativa, lerConversaNativa, recuperarConversaNativa} from './loja-conversa.mjs';
import {ehUuidConversa} from './conversa-lateral.mjs';
import {redigirDetalheDoErro} from './tutor-falhas.mjs';

const MARCA = '\u{E000}';
const LIMITE_PERGUNTA = 16000;

/** Os textos que vão ao tutor, os mesmos `livros.tutor.prompt*` do catálogo da 1.5.3. */
export const TEXTOS_LIVRO = {
  'pt-BR': {
    contexto: 'Livro desta conversa: {livro}. O aluno leu até a página {limite}, passo {passo}. Use mesa_ler_livro para consultar o trecho permitido; não antecipe conteúdo nem respostas.',
    trecho: 'Trecho selecionado (página {pagina}, passo {passo}; recorte em anexo):\n{trecho}',
  },
  en: {
    contexto: 'Book for this conversation: {livro}. The student has read through page {limite}, step {passo}. Use mesa_ler_livro to consult the allowed passage; do not reveal later material or answers.',
    trecho: 'Selected passage (page {pagina}, step {passo}; image crop attached):\n{trecho}',
  },
};

/** @param {string} idioma @param {'contexto' | 'trecho'} chave @param {Record<string, any>} args */
export function textoLivro(idioma, chave, args) {
  return TEXTOS_LIVRO[idioma === 'en' ? 'en' : 'pt-BR'][chave].replace(/\{(\w+)\}/g, (_todo, nome) => String(args[nome] ?? ''));
}

/** Frases do caminho do chat que, no painel do livro, não dizem o que fazer ou falam do chat lateral. */
const FRASE_DO_LIVRO = {
  'opencode.event.turnFailed': 'livros.tutor.semResposta',
  'opencode.permission.refused': 'livros.tutor.semResposta',
  'opencode.controls.turnUnavailable': 'livros.tutor.modeloFora',
  'err.sidechat.uncertain': 'tutor.uncertainDelivery',
  'err.sidechat.interrupted': 'tutor.uncertainDelivery',
  'err.sidechat.recordMissing': 'livros.tutor.naoEnviou',
  'err.sidechat.createFail': 'livros.tutor.naoEnviou',
};

const erroDoLivro = (/** @type {string} */ chave) => Error(`${MARCA}${chave}`);
const textoDaFala = (/** @type {any} */ m) => (Array.isArray(m?.content) ? m.content : [])
  .filter((/** @type {any} */ parte) => parte?.type === 'text').map((/** @type {any} */ parte) => parte.text).join('\n');

/** A última recusa sem resposta depois dela (#653 da 1.5.3). @param {any[]} lista */
/** Marcador de lista ou de fórmula que ficou sozinho na última linha quando a resposta parou. */
const ITEM_VAZIO_NO_FIM = /(?:^|\n)[ \t]*(?:[-*+]|\d{1,3}[.)]|\$\$?)[ \t]*$/;

function textoDaMarca(lista) {
  let marca = '';
  for (const m of lista) {
    if (m?.role === 'user') marca = '';
    else if (m?.turnMark?.text) marca = String(m.turnMark.text);
    else if (marca && m?.role === 'assistant' && textoDaFala(m).trim()) marca = '';
  }
  return marca;
}

/**
 * @param {{lateral: Record<string, any>, invoke: (c: string, a?: Record<string, unknown>) => Promise<any>,
 *   lerTutor: (id: string) => Promise<any>, gravarTutor: (id: string, valor: any) => Promise<any>,
 *   emitir: (id: string, estado: Record<string, any>) => void,
 *   terminou?: (fim: {livro: string, falhou: boolean}) => unknown,
 *   falaDoLivro: (texto: string) => Record<string, any>,
 *   selecaoPadrao: () => Promise<{model?: string | null, effort?: string | null} | null>,
 *   registrarFalha: (detalhe: string) => void}} deps `lateral` são as dependências do chat lateral desta janela
 * @returns {Record<string, any>}
 */
export function criarConversasLivro(deps) {
  /** Todas as conversas abertas nesta janela: a trocada ainda recebe os quadros dela. @type {any[]} */
  const abertas = [];
  /** @type {Map<string, any>} a conversa corrente de cada livro */
  const correntes = new Map();
  /** @type {Map<string, {cancelado: boolean, conversa: any}>} */
  const enviando = new Map();
  /** Sessões das conversas já soltas: um quadro atrasado delas continua sendo de um livro. @type {Set<string>} */
  const sessoesSoltas = new Set();
  let versao = 0;

  /** Só frase do catálogo chega à tela; o texto cru fica no desk.log. @param {unknown} erro @param {string} [reserva] */
  function frase(erro, reserva = 'livros.tutor.naoEnviou') {
    const texto = String(/** @type {any} */ (erro)?.message || erro || '');
    if (!texto.startsWith(MARCA)) {
      if (texto) deps.registrarFalha(redigirDetalheDoErro(`tutor do livro: ${texto}`));
      return `${MARCA}${reserva}`;
    }
    const chave = texto.slice(MARCA.length).split('\u{E001}')[0];
    const troca = FRASE_DO_LIVRO[/** @type {keyof typeof FRASE_DO_LIVRO} */ (chave)];
    return troca ? `${MARCA}${troca}` : texto;
  }

  /** @param {any[]} mensagens */
  function falas(mensagens) {
    return mensagens.filter((m) => m?.role === 'user' || m?.role === 'assistant').map((m) => {
      const fala = {role: m.role, text: textoDaFala(m), timestamp: m.timestamp};
      if (m.role !== 'user') return {...fala, text: fala.text.replace(ITEM_VAZIO_NO_FIM, '')};
      const {ponto, ...aluno} = deps.falaDoLivro(fala.text);
      const imagem = ponto && m.content.find((/** @type {any} */ parte) => parte?.type === 'image' && parte.data);
      return {...fala, ...aluno, ...(imagem ? {anexo: {...ponto, recorte: `data:${imagem.mimeType};base64,${imagem.data}`}} : {})};
    }).filter((m) => m.text);
  }

  /**
   * O que aparece antes das falas do registro corrente: as mensagens que o
   * porte gravava dentro do `tutor.json`, e que ficam lá como estão, ou a
   * conversa do Claude, motor que a 1.5.3 já não abre.
   * @param {any} salvo
   */
  async function antigasDe(salvo) {
    if (Array.isArray(salvo?.mensagens)) return salvo.mensagens;
    const claude = salvo?.engine === 'claude' ? salvo.id : salvo?.claude;
    return ehUuidConversa(claude) ? falas((await lerConversaNativa(deps.invoke, `claude-${claude}.json`))?.messages || []) : [];
  }

  /** @param {any} conversa */
  async function estado(conversa) {
    const lido = await conversa.lateral.metodos.sidechatRead({id: conversa.id});
    const marca = lido.busy ? '' : textoDaMarca(lido.messages);
    if (marca) conversa.falhou = true;
    return {
      engine: 'opencode', mensagens: [...conversa.antigas, ...comParadas(conversa, falas(lido.messages), lido.busy === true)],
      ocupado: lido.busy === true, incerto: lido.uncertain === true,
      modelo: lido.model || '', esforco: lido.effort || '',
      erro: conversa.erro || (lido.busy && conversa.semRede) || (marca && frase(marca)),
      parcial: lido.busy ? conversa.parcial : '',
    };
  }

  /**
   * "Você parou após…" acompanha a resposta interrompida enquanto o app está
   * aberto, como na conversa principal.
   * @param {any} conversa @param {any[]} lista @param {boolean} ocupada
   */
  function comParadas(conversa, lista, ocupada) {
    /* A hora sozinha não identifica a pergunta: duas podem ter a mesma. */
    const vezes = new Map();
    const chaves = lista.map((m) => {
      if (m.role !== 'user') return '';
      vezes.set(m.timestamp, (vezes.get(m.timestamp) || 0) + 1);
      return `${m.timestamp}#${vezes.get(m.timestamp)}`;
    });
    if (conversa.parou != null && !ocupada) {
      const pergunta = chaves.findLast(Boolean);
      if (pergunta) conversa.paradas.set(pergunta, conversa.parou);
      conversa.parou = null;
    }
    if (!conversa.paradas.size) return lista;
    return lista.flatMap((m, i) => {
      const daPergunta = m.role === 'assistant' && chaves[i - 1] ? conversa.paradas.get(chaves[i - 1]) : undefined;
      if (daPergunta !== undefined) return [{...m, parada: daPergunta}];
      const semResposta = chaves[i] && lista[i + 1]?.role !== 'assistant' ? conversa.paradas.get(chaves[i]) : undefined;
      return semResposta === undefined ? [m] : [m, {role: 'assistant', text: '', timestamp: m.timestamp, parada: semResposta}];
    });
  }

  /** A mesma pergunta, depois de uma resposta que falhou, toma o lugar da anterior. @param {any} conversa @param {string} texto */
  function repeteAFalha(conversa, texto) {
    const anterior = conversa.falhou ? conversa.ultimo?.mensagens.findLast((/** @type {any} */ m) => m.role === 'user') : null;
    if (!anterior) return false;
    const {ponto, text} = deps.falaDoLivro(texto);
    return anterior.text === text && anterior.anexo?.pagina === ponto?.pagina && anterior.anexo?.passo === ponto?.passo;
  }

  /** Lê o estado na vez dele: o do fim do turno nunca chega antes do anterior. @param {any} conversa */
  function proximoEstado(conversa) {
    const vez = conversa.fila.then(async () => {
      conversa.ultimo = {...await estado(conversa), versao: ++versao};
      return conversa.ultimo;
    });
    conversa.fila = vez.catch(() => {});
    return vez;
  }

  /**
   * A conversa trocada por outra sai da lista quando não tem mais nada a
   * receber. Ocupada ou incerta, fica: o fim do turno ainda é gravado nela.
   * @param {any} conversa
   */
  async function soltarTrocada(conversa) {
    const trocada = () => correntes.get(conversa.livro) !== conversa && enviando.get(conversa.livro)?.conversa !== conversa;
    if (!trocada()) return;
    const {ocupado, incerto} = await proximoEstado(conversa);
    const lugar = abertas.indexOf(conversa);
    if (ocupado || incerto || lugar < 0 || !trocada()) return;
    if (conversa.sessao) sessoesSoltas.add(conversa.sessao);
    abertas.splice(lugar, 1);
  }

  /** @param {any} conversa */
  function avisar(conversa) {
    if (correntes.get(conversa.livro) !== conversa) return;
    void proximoEstado(conversa).then((novo) => {
      if (correntes.get(conversa.livro) === conversa) deps.emitir(conversa.livro, novo);
    }).catch((erro) => deps.registrarFalha(redigirDetalheDoErro(`tutor do livro: ${erro?.message || erro}`)));
  }

  /** @param {any} conversa */
  function soltarSemFalhar(conversa) {
    void soltarTrocada(conversa).catch((erro) => deps.registrarFalha(redigirDetalheDoErro(`tutor do livro: soltar: ${erro?.message || erro}`)));
  }

  /** @param {any} conversa @param {any} evento */
  function aoEvento(conversa, evento) {
    const tipo = evento?.type;
    if (tipo === 'message_update') {
      if (evento.assistantMessageEvent?.type !== 'text_delta' || !conversa.lateral.tradutorOcupado()) return;
      conversa.parcial += evento.assistantMessageEvent.delta;
      if (conversa.semRede) { conversa.semRede = ''; avisar(conversa); return; }
      if (conversa.ultimo && correntes.get(conversa.livro) === conversa) {
        deps.emitir(conversa.livro, {...conversa.ultimo, ocupado: true, parcial: conversa.parcial});
      }
      return;
    }
    /* Sem internet o pedido continua tentando; só o aviso aparece. */
    if (tipo === 'desk_retry') { conversa.semRede = frase(evento.message); avisar(conversa); return; }
    if (tipo === 'agent_settled' || tipo === 'desk_error') conversa.semRede = '';
    if (tipo === 'message_start' || tipo === 'message_end' || tipo === 'agent_settled') conversa.parcial = '';
    const parada = conversa.pediuParar || evento?.cancelled === true;
    if (tipo === 'agent_settled' && conversa.pediuParar) {
      conversa.parou = Date.now() - conversa.inicio;
      conversa.pediuParar = false;
    } else if (tipo === 'desk_error' || tipo === 'turn_mark' || (tipo === 'agent_settled' && evento.isError === true)) conversa.falhou = true;
    if (tipo === 'desk_error' || tipo === 'turn_mark') conversa.erro = frase(evento.message);
    else if (tipo === 'agent_settled' && evento.isError === true && !conversa.erro) conversa.erro = `${MARCA}livros.tutor.semResposta`;
    if (['message_end', 'desk_error', 'turn_mark', 'agent_settled'].includes(tipo)) avisar(conversa);
    if (tipo === 'agent_settled') {
      soltarSemFalhar(conversa);
      if (!parada) {
        const falhou = conversa.falhou || evento.uncertain === true;
        void Promise.resolve(deps.terminou?.({livro: conversa.livro, falhou}))
          .catch((erro) => deps.registrarFalha(redigirDetalheDoErro(`tutor do livro: aviso: ${erro?.message || erro}`)));
      }
    }
  }

  /** @param {string} livro @param {any} registro @param {any[]} antigas */
  async function abrirConversa(livro, registro, antigas) {
    const atual = correntes.get(livro);
    if (atual?.registro === registro.id) return atual;
    const curso = `livro:${livro}`;
    const id = `sc-${registro.id}`;
    const recuperado = await recuperarConversaNativa(deps.invoke, registro.id) || registro;
    /* Voltar ao livro com a pergunta saindo abre a mesma conversa duas vezes: a
       segunda tomaria a tela, e a resposta chegaria à primeira. */
    const chegou = correntes.get(livro);
    if (chegou?.registro === registro.id) return chegou;
    /** @type {any} */
    const conversa = {livro, id, registro: registro.id, sessao: String(recuperado.nativeSessionId || ''), antigas, erro: '', parcial: '', fila: Promise.resolve(), ultimo: null,
      falhou: false, inicio: 0, pediuParar: false, parou: null, paradas: new Map()};
    conversa.lateral = criarLateral(/** @type {any} */ ({
      ...deps.lateral,
      livro,
      sessaoPrincipal: () => ({id: '', path: curso, courseId: curso}),
      cartao: () => ({metodos: {cardList: async () => []}}),
      definirSessaoCartaoForcada: () => {},
      registrarFalha: (/** @type {string} */ detalhe) => deps.registrarFalha(`tutor do livro: ${detalhe}`),
      emitirCarga: (/** @type {any} */ carga) => aoEvento(conversa, carga.event),
      lojaPropria: {
        ler: async () => ({mapping: {}, descriptors: {[id]: {
          id, engine: 'opencode', courseId: curso, mainSession: curso, draft: '', context: null, contextDeliveredKey: '',
          messages: Array.isArray(recuperado.messages) ? recuperado.messages.slice() : [],
          delivery: recuperado.delivery ? {...recuperado.delivery} : null, nativePath: `opencode-${registro.id}.json`,
        }}}),
      },
    }));
    abertas.push(conversa);
    correntes.set(livro, conversa);
    if (chegou) soltarSemFalhar(chegou);
    return conversa;
  }

  /** A conversa gravada do livro, sem criar nada. @param {string} livro @param {any} salvo */
  async function conversaGravada(livro, salvo) {
    if (salvo?.engine !== 'opencode' || !ehUuidConversa(salvo.id)) return null;
    const registro = await lerConversaNativa(deps.invoke, salvo.id);
    return registro?.courseId === `livro:${livro}` ? abrirConversa(livro, registro, await antigasDe(salvo)) : null;
  }

  /** @param {string} livro @param {{nova?: boolean}} [opcoes] */
  async function garantirConversa(livro, {nova = false} = {}) {
    const salvo = await deps.lerTutor(livro);
    const gravada = nova ? null : await conversaGravada(livro, salvo);
    if (gravada) return gravada;
    const padrao = await deps.selecaoPadrao().catch(() => null);
    /* Com o `tutor.json` do porte, o id dele ainda não tem registro: usá-lo
       deixa o arquivo como está. */
    const livre = !nova && salvo?.engine === 'opencode' && ehUuidConversa(salvo.id) && !await existeConversaNativa(deps.invoke, salvo.id);
    const registro = criarConversaNativa({
      ...(livre ? {id: salvo.id} : {}), courseId: `livro:${livro}`,
      ...(padrao?.model ? {model: padrao.model} : {}), ...(padrao?.effort ? {effort: padrao.effort} : {}),
    });
    await gravarConversaNativa(deps.invoke, registro);
    if (!livre) {
      const {id: _id, engine: motor, anterior, ...resto} = salvo && typeof salvo === 'object' ? salvo : {};
      /* A conversa nova também não apaga o que o porte tinha guardado aqui. */
      const antes = resto.mensagens?.length ? resto.mensagens : anterior;
      await deps.gravarTutor(livro, {
        id: registro.id, engine: 'opencode',
        ...(nova ? (antes ? {anterior: antes} : {}) : {...resto, ...(motor === 'claude' ? {claude: salvo.id} : {})}),
      });
    }
    return abrirConversa(livro, registro, nova ? [] : await antigasDe(salvo));
  }

  const ocupada = async (/** @type {any} */ conversa) => (await proximoEstado(conversa)).ocupado;

  return {
    /** @param {string} livro @param {{fresh?: boolean}} [opcoes] */
    async abrir(livro, opcoes) {
      if (opcoes?.fresh === true) {
        const atual = correntes.get(livro);
        if (enviando.has(livro) || (atual && await ocupada(atual))) throw erroDoLivro('livros.tutor.ocupado');
        return proximoEstado(await garantirConversa(livro, {nova: true}));
      }
      const salvo = await deps.lerTutor(livro);
      const gravada = await conversaGravada(livro, salvo);
      if (gravada) return proximoEstado(gravada);
      /* A conversa nasce no primeiro envio; até lá o painel mostra o padrão que ela vai receber. */
      const padrao = await deps.selecaoPadrao().catch(() => null);
      return {
        engine: 'opencode', mensagens: await antigasDe(salvo), ocupado: false, incerto: false,
        modelo: padrao?.model || '', esforco: padrao?.effort || '', erro: '', parcial: '', versao: ++versao,
      };
    },

    /**
     * `montar` confere a pergunta e devolve o turno com o contexto do livro.
     * @param {string} livro @param {() => Promise<{text: string, images: {dataUrl: string}[]}>} montar
     * @returns {Promise<Record<string, any> | null>} `null` quando parado antes de sair
     */
    async enviar(livro, montar) {
      if (enviando.has(livro)) throw erroDoLivro('livros.tutor.ocupado');
      const envio = {cancelado: false, conversa: /** @type {any} */ (null)};
      enviando.set(livro, envio);
      try {
        const turno = await montar();
        if (envio.cancelado) return null;
        const conversa = await garantirConversa(livro);
        if (await ocupada(conversa)) throw erroDoLivro('livros.tutor.ocupado');
        envio.conversa = conversa;
        const refazer = repeteAFalha(conversa, turno.text), falhou = conversa.falhou;
        Object.assign(conversa, {erro: '', parcial: '', falhou: false, pediuParar: false, inicio: Date.now()});
        /* O texto que chega só vai à tela sobre um histórico que já tem esta pergunta. */
        conversa.ultimo = null;
        const enviado = await conversa.lateral.metodos.sidechatPrompt({id: conversa.id, ...turno, refazer, cancelado: () => envio.cancelado});
        if (!enviado.sent) conversa.falhou = falhou;
        if (enviado.cancelado) return null;
        if (!enviado.sent) {
          conversa.erro = frase(enviado.error);
          if (enviado.uncertain) avisar(conversa);
          throw Error(conversa.erro);
        }
        /* O Parar que chegou antes do aceite não achou turno para interromper. */
        if (envio.cancelado) conversa.pediuParar = true;
        if (envio.cancelado) await conversa.lateral.metodos.sidechatAbort({id: conversa.id});
        const novo = await proximoEstado(conversa);
        /* Quem perguntou pode ter fechado e reaberto o livro: a tela de agora também precisa saber. */
        if (correntes.get(livro) === conversa) deps.emitir(livro, novo);
        return novo;
      } catch (erro) {
        throw Error(frase(erro));
      } finally {
        enviando.delete(livro);
      }
    },

    /** @param {string} livro */
    async parar(livro) {
      const envio = enviando.get(livro);
      if (envio) envio.cancelado = true;
      const conversa = envio ? envio.conversa : correntes.get(livro);
      if (!conversa) return;
      conversa.pediuParar = conversa.lateral.tradutorOcupado();
      const parada = await conversa.lateral.metodos.sidechatAbort({id: conversa.id});
      if (parada.error) {
        conversa.pediuParar = false;
        deps.registrarFalha(redigirDetalheDoErro(`tutor do livro: parar: ${parada.error}`));
        throw erroDoLivro('livros.tutor.naoParou');
      }
    },

    /** @param {string} livro @param {any} pedido `{model: {provider, id}}` ou `{level}` */
    async selecionar(livro, pedido) {
      if (enviando.has(livro)) throw erroDoLivro('livros.tutor.ocupado');
      const troca = pedido && typeof pedido === 'object' && !Array.isArray(pedido) ? pedido : {};
      const conversa = await garantirConversa(livro);
      if (await ocupada(conversa)) throw erroDoLivro('livros.tutor.ocupado');
      if (!Object.hasOwn(troca, 'model') && !Object.hasOwn(troca, 'level')) return proximoEstado(conversa);
      try {
        await conversa.lateral.metodos.sidechatSetModel({
          id: conversa.id, ...(Object.hasOwn(troca, 'model') ? {model: troca.model} : {}), ...(Object.hasOwn(troca, 'level') ? {level: troca.level} : {}),
        });
      } catch (erro) {
        conversa.erro = frase(erro, 'err.model.notInTutor');
        avisar(conversa);
        throw Error(conversa.erro);
      }
      conversa.erro = '';
      return proximoEstado(conversa);
    },

    /** @param {any} quadro @returns {boolean} o quadro é de um livro */
    rotaSse: (quadro) => {
      const sessao = String(quadro?.data?.sessionID || '');
      const dona = abertas.find((conversa) => conversa.lateral.rotaSseQuadro(quadro));
      if (dona && sessao) dona.sessao = sessao;
      return !!dona || sessoesSoltas.has(sessao);
    },
    /** Quantas conversas ainda escutam o servidor nesta janela. */
    abertas: () => abertas.length,
    tradutorOcupado: () => abertas.some((conversa) => conversa.lateral.tradutorOcupado()),
    respondendo: () => enviando.size > 0 || abertas.some((conversa) => conversa.lateral.respondendo?.() === true),
    reiniciarPonte: () => { for (const conversa of abertas) conversa.lateral.reiniciarPonte(); },
    fecharSse: () => { for (const conversa of abertas) conversa.lateral.fecharSse(); },
    limitePergunta: LIMITE_PERGUNTA,
  };
}
