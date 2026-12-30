// @ts-check
/* Decisão do ciclo da janela e do sistema para o cronômetro de estudo.
   Espelha o host da 1.5.3: `win.on('hide'|'minimize')` e `win.on('show'|
   'restore')` -> `studyServices.lifecycle('hide'|'show')`
   (`desk/main.cjs:184,195`); `powerMonitor` `suspend`/`resume` ->
   `lifecycle('suspend'|'resume')` e `systemAwake` (`desk/main.cjs:290-294`);
   `before-quit` -> `lifecycle('freeze')` (`desk/main.cjs:445-451`); batimento
   de 15 s só com a janela à vista/descansada e `visible` falso com ociosidade
   >= 120 s ou leitura ausente (`desk/main.cjs:301`; `desk/src/study-heartbeat.mts:32-46`;
   `desk/src/study-data/services.cjs:157-158`). No `TEST_MODE` o tique roda com
   a janela existente mesmo escondida/minimizada/dormindo, mas `beat` recebe a
   visibilidade real (`desk/main.cjs:298-301`); a guarda
   (`freeMutation||quitting`, `main.cjs:287,301`) segura o tique antes de tudo.

   A decisão é pura (`decidirCicloEstudo`): recebe o estado e um evento e
   devolve o estado novo e as ações (`{tipo:'ciclo', kind}` ou
   `{tipo:'atividade', visible}`). `criarCicloEstudo` só liga o emissor, o
   relógio, a guarda e o modo de prova injetados; evento repetido (ou o mesmo
   gesto chegando pelo Rust e pelo `visibilitychange`) não gera uma segunda ação. */

/** Teto de ociosidade do batimento: `getSystemIdleTime() < 120` (`main.cjs:301`). */
export const TETO_OCIOSIDADE_MS = 120000;

/** Estado inicial: janela ainda não mostrada; sistema acordado; sem encerrar. */
export function estadoInicialCicloEstudo() {
  return {
    janelaVisivel: false,
    minimizada: false,
    sistemaAcordado: true,
    encerrando: false,
  };
}

/**
 * Evento -> ação, sem efeito colateral.
 * Eventos: `show`, `restore`, `hide`, `minimize`, `suspend`, `resume`,
 * `freeze` e `tique` (`ociosidadeMs`).
 * @param {ReturnType<typeof estadoInicialCicloEstudo>} estado
 * @param {{tipo?: string, ociosidadeMs?: number}} evento
 * @param {{modoProva?: boolean, guarda?: boolean}} [opcoes]
 * @returns {{estado: ReturnType<typeof estadoInicialCicloEstudo>, acoes: Array<{tipo: string, kind?: string, visible?: boolean}>}}
 */
export function decidirCicloEstudo(estado, evento = {}, {modoProva = false, guarda = false} = {}) {
  const atual = {...estadoInicialCicloEstudo(), ...estado};
  /** @type {Array<{tipo: string, kind?: string, visible?: boolean}>} */
  const acoes = [];
  const tipo = typeof evento?.tipo === 'string' ? evento.tipo : '';
  /* `freeze` do before-quit é terminal (`main.cjs:445-451`): a 1.5.3 para o
     batimento com `quitting` e não volta a gravar ciclo depois. */
  if (atual.encerrando) return {estado: atual, acoes};
  switch (tipo) {
    case 'show':
      /* `win.on('show')` (`main.cjs:195`): só mostra o que não está minimizado. */
      if (!atual.minimizada && !atual.janelaVisivel) {
        atual.janelaVisivel = true;
        acoes.push({tipo: 'ciclo', kind: 'show'});
      }
      break;
    case 'restore':
      /* `win.on('restore')` (`main.cjs:195`): desminimiza mesmo se o WebView
         ainda reporta a página escondida. */
      atual.minimizada = false;
      if (!atual.janelaVisivel) {
        atual.janelaVisivel = true;
        acoes.push({tipo: 'ciclo', kind: 'show'});
      }
      break;
    case 'hide':
      /* `win.on('hide')` (`main.cjs:184`). */
      if (atual.janelaVisivel) {
        atual.janelaVisivel = false;
        acoes.push({tipo: 'ciclo', kind: 'hide'});
      }
      break;
    case 'minimize':
      /* `win.on('minimize')` (`main.cjs:184`). */
      atual.minimizada = true;
      if (atual.janelaVisivel) {
        atual.janelaVisivel = false;
        acoes.push({tipo: 'ciclo', kind: 'hide'});
      }
      break;
    case 'suspend':
      /* `powerMonitor.on('suspend')` (`main.cjs:292`). */
      if (atual.sistemaAcordado) {
        atual.sistemaAcordado = false;
        acoes.push({tipo: 'ciclo', kind: 'suspend'});
      }
      break;
    case 'resume':
      /* `powerMonitor.on('resume')` (`main.cjs:293`). */
      if (!atual.sistemaAcordado) {
        atual.sistemaAcordado = true;
        acoes.push({tipo: 'ciclo', kind: 'resume'});
      }
      break;
    case 'freeze':
      atual.encerrando = true;
      acoes.push({tipo: 'ciclo', kind: 'freeze'});
      break;
    case 'tique': {
      /* `createStudyHeartbeat.tick` (`study-heartbeat.mts:40-43`,
         `main.cjs:301`): a guarda (`freeMutation||quitting`) segura o tique
         antes de tudo. `active`: fora do TEST_MODE só com sistema acordado,
         janela visível e não minimizada; no TEST_MODE o timer roda com a
         janela existente mesmo escondida/minimizada/dormindo, mas `beat` recebe
         `systemAwake&&isVisible&&!minimized&&(getSystemIdleTime?.()??Infinity)<120`.
         Leitura ausente/NaN é `Infinity`: não conta. */
      if (guarda) break;
      const ativa = atual.sistemaAcordado && atual.janelaVisivel && !atual.minimizada;
      if (!modoProva && !ativa) break;
      const ociosidade = evento.ociosidadeMs;
      const visivel = ativa && typeof ociosidade === 'number' && Number.isFinite(ociosidade)
        && ociosidade < TETO_OCIOSIDADE_MS;
      acoes.push({tipo: 'atividade', visible: visivel});
      break;
    }
    default:
      break;
  }
  return {estado: atual, acoes};
}

/**
 * Controlador com emissor, relógio, guarda e modo de prova injetados.
 * @param {{
 *   emitir?: (acao: any, contexto: {agora: number, evento: any}) => any,
 *   agora?: () => number,
 *   guard?: () => boolean,
 *   modoProva?: () => boolean,
 * }} opcoes
 */
export function criarCicloEstudo({
  emitir = () => {},
  agora = () => Date.now(),
  guard = () => false,
  modoProva = () => false,
} = {}) {
  let estado = estadoInicialCicloEstudo();
  /** @type {Promise<void> | null} */
  let promessaFreeze = null;

  const despachar = (evento, opcoesDecisao = {}) => {
    const decisao = decidirCicloEstudo(estado, evento, opcoesDecisao);
    estado = decisao.estado;
    const saidas = [];
    for (const acao of decisao.acoes) {
      let saida;
      try {
        saida = emitir(acao, {agora: agora(), evento});
      } catch {
        saida = undefined;
      }
      saidas.push(saida);
      if (acao.tipo === 'ciclo' && acao.kind === 'freeze') {
        promessaFreeze = Promise.resolve(saida).catch(() => {});
      }
    }
    return saidas;
  };

  return {
    evento(eventoOuTipo, dados = {}) {
      const evento = typeof eventoOuTipo === 'string'
        ? {...dados, tipo: eventoOuTipo}
        : {...(eventoOuTipo || {})};
      return despachar(evento);
    },
    tique(ociosidadeMs) {
      return despachar(
        {tipo: 'tique', ociosidadeMs},
        {modoProva: !!modoProva(), guarda: !!guard()},
      );
    },
    /* Indica se um tique agora chegaria a consultar a ociosidade do sistema:
       fora do modo de prova, janela escondida/minimizada ou sistema suspenso
       não precisa acordar timer nem chamar IPC no Rust. */
    deveBater() {
      if (estado.encerrando || guard()) return false;
      if (modoProva()) return true;
      return estado.sistemaAcordado && estado.janelaVisivel && !estado.minimizada;
    },
    /* Chamado também pelo `casca-save-flush` (before-quit): idempotente e
       devolve a promessa da gravação do freeze para o fechamento esperar
       dentro do teto que já existe. */
    encerrar() {
      despachar({tipo: 'freeze'});
      return promessaFreeze || Promise.resolve();
    },
    estado() {
      return {...estado};
    },
  };
}
