// @ts-check
/* GeoGebra da casca (Etapa B.4): a ponte por postMessage com a página do
   applet (`public/ggb.html`), o quadro guardado do tutor (porte das regras
   Bend de `core/ggbboard.bend` no `ggb-board.cjs` da 1.5.3) e a validação
   do snapshot. Sem DOM e sem Tauri aqui: o transporte entra por parâmetro,
   o iframe mora em `ggb-quadro.mjs` e o disco em comandos Rust — assim o
   módulo se prova em Node contra fakes com nome. */

/** Marca que o pai põe em cada mensagem à página do applet. */
export const GGB_ORIGEM_PAI = 'summa-ggb-pai';
/** Marca que a página do applet põe em cada mensagem ao pai. */
export const GGB_ORIGEM_PAGINA = 'summa-ggb';
/** Teto do snapshot guardado (`MAX_GGB_CHARS` do `ggb-cache.cjs`). */
export const GGB_TETO_SNAPSHOT = 400000;
/** Quantas construções o histórico guarda (`keptLimit` do Bend). */
export const GGB_LIMITE_GUARDADAS = 3;

/**
 * Um snapshot restaurável: base64 não vazio até o teto (`ggb-cache.read`).
 * @param {unknown} b64 valor recebido
 * @returns {boolean}
 */
export function snapshotValido(b64) {
  return typeof b64 === 'string' && b64.length > 0 && b64.length <= GGB_TETO_SNAPSHOT
    && /^[A-Za-z0-9+/=\r\n]+$/.test(b64);
}

/**
 * Nota do quadro no fio de mensagens do catálogo (MARK U+E000 + chave, sem
 * argumentos): o `text()` do renderer decodifica para a frase no idioma da
 * interface, como as notas que o núcleo Bend devolve na 1.5.3.
 * @param {string} chave chave do catálogo (`ggb.board.*` / `ggb.bar.saveFailed`)
 * @returns {string}
 */
export function notaDoQuadro(chave) {
  return '\uE000' + chave;
}

/**
 * O texto do log de recusa de rede, fiel ao `appendLog('ggb', …)` do host
 * (`rede recusada no GeoGebra online|offline: <url>`): as primeiras 200
 * unidades da URL pedida, como o `String(url).slice(0, 200)` fiel.
 * @param {unknown} url valor recebido da página do applet
 * @param {boolean} offline o documento do applet é o do pacote (mesa-ggb:)
 * @returns {string}
 */
export function textoRedeRecusadaGgb(url, offline) {
  return `rede recusada no GeoGebra ${offline === true ? 'offline' : 'online'}: ${String(url ?? '').slice(0, 200)}`;
}

/**
 * Ponte pai↔página do applet: cada comando leva um id e a resposta volta
 * com o mesmo id; sem resposta no prazo, o comando rejeita com o comando e
 * o prazo recebidos. Quem posta e quem escuta entram por parâmetro.
 * `aoRedeRecusada` é o aviso da guarda de rede da página (GGB-05): a URL
 * pedida e o modo do documento (`offline` do pacote em mesa-ggb:).
 * @param {{enviar: (mensagem: Record<string, unknown>) => void,
 *   aoPronto?: () => void, aoQuaseSaindo?: (b64: string) => void,
 *   aoLinkDoAplet?: (url: string) => void,
 *   aoRedeRecusada?: (url: string, offline: boolean) => void}} opcoes
 * @returns {{chamar: (comando: string, argumentos?: Record<string, unknown>, timeoutMs?: number) => Promise<any>,
 *   receber: (dado: unknown) => boolean, rejeitarTodas: (erro: Error) => void, pendentes: () => number}}
 */
export function criarPonteQuadro({enviar, aoPronto = () => {}, aoQuaseSaindo = () => {}, aoLinkDoAplet = () => {}, aoRedeRecusada = () => {}}) {
  let sequencia = 0;
  /** @type {Map<string, {resolve: (v: any) => void, reject: (e: Error) => void, timer: ReturnType<typeof setTimeout>}>} */
  const pendentes = new Map();

  /**
   * @param {string} comando
   * @param {Record<string, unknown>} [argumentos]
   * @param {number} [timeoutMs]
   * @returns {Promise<any>}
   */
  function chamar(comando, argumentos = {}, timeoutMs = 10000) {
    const id = `ggb-${++sequencia}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (pendentes.delete(id)) {
          reject(new Error(`ponte do GeoGebra sem resposta ao comando ${JSON.stringify(comando)} em ${timeoutMs} ms; esperado resposta da página do applet`));
        }
      }, timeoutMs);
      pendentes.set(id, {resolve, reject, timer});
      try {
        enviar({origem: GGB_ORIGEM_PAI, tipo: 'comando', id, comando, argumentos});
      } catch (erro) {
        clearTimeout(timer);
        pendentes.delete(id);
        reject(erro instanceof Error ? erro : new Error(String(erro)));
      }
    });
  }

  /** @param {unknown} dado @returns {boolean} true quando a mensagem é da ponte */
  function receber(dado) {
    if (!dado || typeof dado !== 'object') return false;
    const mensagem = /** @type {Record<string, any>} */ (dado);
    if (mensagem.origem !== GGB_ORIGEM_PAGINA) return false;
    if (mensagem.tipo === 'summa-ggb-pronto') { aoPronto(); return true; }
    if (mensagem.tipo === 'summa-ggb-quase-saindo') {
      if (typeof mensagem.b64 === 'string') aoQuaseSaindo(mensagem.b64);
      return true;
    }
    /* Link externo clicado no applet (R7/#81): a página só pede;
       o host confirma antes de abrir no navegador. */
    if (mensagem.tipo === 'summa-ggb-link-externo') {
      if (typeof mensagem.url === 'string' && mensagem.url) aoLinkDoAplet(mensagem.url);
      return true;
    }
    /* Recusa da guarda de rede da página (GGB-05): a página já barrou o
       pedido; aqui só o aviso sobe, para o log fiel com teto por documento. */
    if (mensagem.tipo === 'summa-ggb-rede-recusada') {
      if (typeof mensagem.url === 'string' && mensagem.url) aoRedeRecusada(mensagem.url, mensagem.offline === true);
      return true;
    }
    if (mensagem.tipo !== 'summa-ggb-resposta' || typeof mensagem.id !== 'string') return false;
    const pendente = pendentes.get(mensagem.id);
    if (!pendente) return false;
    pendentes.delete(mensagem.id);
    clearTimeout(pendente.timer);
    if (mensagem.ok === true) pendente.resolve(mensagem.resultado);
    else {
      /* `motivo` é o texto do applet, sem o nosso prefixo: é o que o tutor lê. */
      const motivo = String(mensagem.erro ?? 'erro sem detalhe');
      pendente.reject(Object.assign(new Error(`página do applet recusou o comando: ${motivo}`), {motivo}));
    }
    return true;
  }

  /** @param {Error} erro */
  function rejeitarTodas(erro) {
    for (const [id, pendente] of pendentes) {
      clearTimeout(pendente.timer);
      pendente.reject(erro);
    }
    pendentes.clear();
  }

  return {chamar, receber, rejeitarTodas, pendentes: () => pendentes.size};
}

/* ---- As regras do Bend (`core/ggbboard.bend`), sem o invólucro de dados ---- */

/**
 * Quando limpar o quadro antes do tutor usar: só um `run` limpa, e nem ele
 * quando o tutor continua a construção, quando já limpou nesta resposta ou
 * quando o quadro está vazio (`boardPlan`/`runPlan`).
 * @param {boolean} ehExecucao kind run (false = read)
 * @param {boolean} continua o tutor pediu para continuar a construção
 * @param {boolean} mesmaResposta o quadro já foi limpo/usado nesta resposta
 * @param {boolean} vazio o quadro está vazio
 * @returns {'keep' | 'fresh'}
 */
export function planoDoQuadro(ehExecucao, continua, mesmaResposta, vazio) {
  if (!ehExecucao) return 'keep';
  return continua || mesmaResposta || vazio ? 'keep' : 'fresh';
}

/**
 * Origem do que sai do quadro: do tutor só quando ele desenhou aqui e a
 * assinatura do desenho não mudou desde então (`originOf`).
 * @param {boolean} desenhouTutor há assinatura do último desenho do tutor
 * @param {boolean} inalterado a assinatura atual é a mesma
 * @returns {'tutor' | 'student'}
 */
export function origemDaGuardada(desenhouTutor, inalterado) {
  return desenhouTutor && inalterado ? 'tutor' : 'student';
}

/** Há construção guardada para voltar? (`canGoBack`) @param {number} quantidade @returns {boolean} */
export function podeVoltar(quantidade) {
  return quantidade > 0;
}

/**
 * O que "voltar" faz com o quadro atual: sem guardadas, nada; com o quadro
 * vazio, só a restaurada sai do histórico; com algo nele, troca
 * (`restorePlan`/`restoreWith`).
 * @param {number} quantidade guardadas no histórico
 * @param {boolean} atualVazio o quadro está vazio
 * @returns {'none' | 'only' | 'swap'}
 */
export function planoDeVolta(quantidade, atualVazio) {
  if (!(quantidade > 0)) return 'none';
  return atualVazio ? 'only' : 'swap';
}

/**
 * @typedef {{b64: string, origin: 'tutor' | 'student', at: number}} ConstrucaoGuardada
 * @typedef {{objects: string, count: number}} ResumoQuadro
 * @typedef {{resumo: () => Promise<ResumoQuadro>, capturar: () => Promise<string>,
 *   carregar: (b64: string) => Promise<void>, limpar: () => Promise<void>}} ApletDoQuadro
 * @typedef {{ler: (chave: string) => Promise<ConstrucaoGuardada[]>,
 *   gravar: (chave: string, itens: ConstrucaoGuardada[]) => Promise<void>}} LojaDeGuardadas
 * @typedef {{kept: number, canGoBack: boolean, note?: string}} EstadoDoQuadro
 */

/**
 * O quadro guardado do tutor (`createGgbBoard` da 1.5.3 sobre estas regras):
 * a lista é da mais recente à mais antiga, teto de 3; cada mudança avisa o
 * renderer pelo `aoMudar` com a nota no fio do catálogo. A loja em disco
 * entra por parâmetro e, como a do host, não lança: gravou errado vira a
 * nota `ggb.bar.saveFailed` na troca — quem chama decide engolir o erro do
 * transporte (o `ggb-quadro.mjs` loga nomeado).
 * @param {{applet: ApletDoQuadro, loja: LojaDeGuardadas, chave: () => string,
 *   aoMudar?: (estado: EstadoDoQuadro) => void, agora?: () => number}} opcoes
 */
export function criarQuadroGuardado({applet, loja, chave, aoMudar = () => {}, agora = () => Date.now()}) {
  let pedido = 0;
  let pedidoUsado = -1;
  /** @type {string | undefined} assinatura do desenho logo após o tutor */
  let assinaturaTutor;

  /** @returns {Promise<EstadoDoQuadro>} */
  async function estado() {
    const guardadas = await loja.ler(chave());
    return {kept: guardadas.length, canGoBack: podeVoltar(guardadas.length)};
  }

  /** @param {string} [nota] */
  async function emitir(nota) {
    const atual = await estado();
    aoMudar(nota ? {...atual, note: nota} : atual);
  }

  /** @param {ResumoQuadro} resumo @param {string} dona @returns {Promise<'tutor' | 'student'>} */
  async function guardarESairDoQuadro(resumo, dona) {
    const origem = origemDaGuardada(assinaturaTutor !== undefined, assinaturaTutor === resumo.objects);
    const item = {b64: await applet.capturar(), origin: origem, at: agora()};
    await loja.gravar(dona, [item, ...await loja.ler(dona)].slice(0, GGB_LIMITE_GUARDADAS));
    await applet.limpar();
    assinaturaTutor = undefined;
    return origem;
  }

  return {
    /** Uma mensagem nova do aluno chegou: a próxima execução do tutor pode limpar de novo. */
    novoPedido() { pedido += 1; },

    /**
     * Antes de o tutor usar o applet. Só `kind: 'run'` mexe no quadro; ler
     * nunca limpa.
     * @param {{kind: 'run' | 'read', continua?: boolean}} uso
     * @returns {Promise<{cleared: boolean, origin?: 'tutor' | 'student'}>}
     */
    async antesDeUsar({kind, continua = false}) {
      /* A chave é a de quando o pedido começou: a matéria pode trocar no meio. */
      const dona = chave();
      const resumo = await applet.resumo();
      const ehExecucao = kind === 'run';
      const plano = planoDoQuadro(ehExecucao, continua === true, pedidoUsado === pedido, resumo.count === 0);
      if (ehExecucao) pedidoUsado = pedido;
      if (plano !== 'fresh') return {cleared: false};
      const origem = await guardarESairDoQuadro(resumo, dona);
      await emitir(notaDoQuadro(origem === 'student' ? 'ggb.board.freshStudent' : 'ggb.board.freshTutor'));
      return {cleared: true, origin: origem};
    },

    /** Depois de um comando do tutor: a lista de objetos vira a assinatura "do tutor". */
    /** @param {ResumoQuadro} resumo */
    depoisDeExecutar(resumo) { assinaturaTutor = String(resumo?.objects ?? ''); },

    /**
     * "Voltar à construção anterior": restaura a mais recente; o que estava
     * no quadro toma o lugar dela (troca), então voltar também se desfaz.
     * @returns {Promise<{restored: boolean, kept: number, canGoBack: boolean}>}
     */
    async voltar() {
      const dona = chave();
      const guardadas = await loja.ler(dona);
      const resumo = await applet.resumo();
      const plano = planoDeVolta(guardadas.length, resumo.count === 0);
      if (plano === 'none') return {restored: false, ...(await estado())};
      const [anterior, ...resto] = guardadas;
      const trocadas = plano === 'swap'
        ? [{
            b64: await applet.capturar(),
            origin: origemDaGuardada(assinaturaTutor !== undefined, assinaturaTutor === resumo.objects),
            at: agora(),
          }, ...resto]
        : resto;
      await applet.carregar(anterior.b64);
      await loja.gravar(dona, trocadas);
      if (anterior.origin === 'tutor') assinaturaTutor = (await applet.resumo()).objects;
      else assinaturaTutor = undefined;
      await emitir(notaDoQuadro('ggb.board.restored'));
      return {restored: true, ...(await estado())};
    },

    /** A matéria mudou: os marcadores de resposta e de desenho do tutor não valem. */
    resetar() { pedidoUsado = -1; assinaturaTutor = undefined; },

    estado,
    emitir,
  };
}
