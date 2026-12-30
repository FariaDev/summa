// @ts-check
/* Apoio das telas do Tutor real no runner `capturar-par-tela.mjs`:
   - sementes sem B.7 (mesa-limpa + semRevisao + estudo + sidechat + bounds
     1190×763) para desligado, turno/streaming (histórico sintético com a
     resposta de `tutor-real-tela-inteira/resposta-markdown.md`), sessão com
     duas sessões (`historico.anterior`) e o estado vazio (#tutor-state);
   - ambiente do estado desligado (sem binário opencode e sem fake);
   - fluxo CDP da fiel (relógio de data congelado, esperas de estado).
   A semente mora no módulo travado (scripts/estado-travado/nucleo.mjs) e os
   validadores em tutor-validar.mjs; aqui só se lê e se espera — nenhum dado
   real, nenhuma escrita. */
import {readFileSync} from 'node:fs';

import {clicarSeletorFiel} from '../par-estrutural.mjs';
import {INSTANTE_CONGELADO_MS} from '../semente-estado-travado.mjs';

const RESPOSTA_MARKDOWN = readFileSync(
  new URL('../../tests/fixtures/resposta-markdown.md', import.meta.url),
  'utf8',
).trim();

export const PERGUNTA_TUTOR = 'o que é limite?';
export const RESPOSTA_TUTOR = RESPOSTA_MARKDOWN;
export const TEXTO_DESLIGADO = 'O tutor está desligado.';
export const TEXTO_VAZIO = 'Pergunte aqui.';
/* Estado de erro quando o OpenCode não está instalado (`pt-BR.json`:
   `tutor.failed.lead`, `err.opencode.notFound`; `tutorstate.core.js:474-535`
   escolhe `opencodeMissingView` pelo fio i18n `err.opencode.notFound` e monta
   estes 3 botões, sem `connect`). */
export const TEXTO_ERRO_TUTOR = 'O tutor não atendeu.';
export const TEXTO_OPENCODE_NAO_INSTALADO = 'O OpenCode não está instalado.';
export const BOTOES_ERRO_OPENCODE = Object.freeze([
  Object.freeze({
    id: 'state-opencode-install', texto: 'Instalar o OpenCode',
    title: 'A Summa baixa e confere o programa para você',
  }),
  Object.freeze({
    id: 'state-log', texto: 'Ver o log',
    title: 'Abre o registro de erros da Summa',
  }),
  Object.freeze({
    id: 'state-tutor-settings', texto: 'Configurações do tutor',
    title: 'Abre as Configurações para escolher o programa do tutor e o executável',
  }),
]);
/* Frações na janela 1190×763 (barra de título ~32 px; viewport 1190×731) do
   estado desligado, medidas no despejo do artefato existente
   `tutor-desligado-claro-fiel.json` (mesmo padrão de config-apoio.mjs):
   - #composer-field rect [821,538,352,72] no viewport → centro (997,574) +
     32 px de barra = (997,606) → 997/1190 = 0.8378, 606/763 = 0.7942 (mesmo
     rect em tutor-mesa/sessao/lado da recaptura de 20/12);
   - #connect rect [937,312,116,30] no viewport → centro (995,327) + 32 px =
     (995,359) → 995/1190 = 0.8361, 359/763 = 0.4705.
   Ponto de conferência na 1ª captura: o clique do porte precisa cair no
   composer/#connect ainda no estado desligado e o despejo final precisa sair
   em `#tutor-state[data-state=error]` com os 3 botões; se a geometria do
   estado desligado tiver mudado, ajustar só estas frações. */
export const FRACAO_COMPOSER = Object.freeze({x: '0.8378', y: '0.7942'});
export const FRACAO_CONECTAR = Object.freeze({x: '0.8361', y: '0.4705'});
/** Mesmo PATH sem opencode de `capturar-153-tutorreal.mjs` (HOME isolado pelo
 *  `ambienteIsolado`): o binário real do Lucas vive em `~/.opencode/bin`. */
export const PATH_SEM_OPENCODE = '/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin';

const ESTUDO_TUTOR = Object.freeze({title: 'Lista de teste — limites', xopp: ''});
const BOUNDS_TUTOR = Object.freeze({x: 40, y: 50, width: 1190, height: 763});
/* Flags de layout/aviso idênticas no desk.json fiel e no estado.json do porte
   (mesmo bloco de sidechat-recaptura, sem `alwaysOnTop`/`detached`). */
const SIDECHAT_TUTOR = Object.freeze({
  chatWidth: 390, pdfSplit: 0.5, passivityNotice: true, sidechatAlwaysOnTop: false, sidechatDetached: false,
});
const BASE_TUTOR = Object.freeze({
  semRevisao: true, estudoStats: 'iniciado-congelado', kindCurso: 'course', estudo: ESTUDO_TUTOR, sidechat: SIDECHAT_TUTOR, bounds: BOUNDS_TUTOR,
});

export const OPCOES_TUTOR_ESTADO = Object.freeze({...BASE_TUTOR, pastaCurso: 'curso-tutor-state'});
export const OPCOES_TUTOR_DESLIGADO = Object.freeze({
  ...BASE_TUTOR, pastaCurso: 'curso-tutor-desligado', estudo: Object.freeze({title: '', xopp: ''}),
});
export const OPCOES_TUTOR_MESA = Object.freeze({
  ...BASE_TUTOR, pastaCurso: 'curso-tutor-mesa',
  historico: Object.freeze({pergunta: PERGUNTA_TUTOR, resposta: RESPOSTA_TUTOR}),
});
export const OPCOES_TUTOR_SESSAO = Object.freeze({
  ...BASE_TUTOR, pastaCurso: 'curso-tutor-sessao',
  historico: Object.freeze({
    pergunta: PERGUNTA_TUTOR, resposta: RESPOSTA_TUTOR,
    anterior: Object.freeze({
      pergunta: 'O que é uma derivada?',
      resposta: 'A derivada mede a taxa de variação instantânea de uma função.',
    }),
  }),
});
export const OPCOES_TUTOR_LADO = Object.freeze({
  ...BASE_TUTOR, pastaCurso: 'curso-tutor-lado',
  lateral: Object.freeze({pergunta: PERGUNTA_TUTOR, resposta: RESPOSTA_TUTOR}),
});

/* Estado desligado (followup R12/DECISÃO D21): o fiel detecta o binário por
   `LEARNING_DESK_OPENCODE` (vazio), pelos candidatos fixos do HOME isolado e
   pelo shell de login do HOME isolado; o porte lê `SUMMA_NATIVO_TUTOR_FAKE`
   (Rust só liga com "1", tutor.rs:20-22) e o mesmo caminho do OpenCode. */
export const AMBIENTE_DESLIGADO_FIEL = Object.freeze({
  LEARNING_DESK_OPENCODE: '', LEARNING_DESK_OPENCODE_SHELL: '', PATH: PATH_SEM_OPENCODE,
});
export const AMBIENTE_DESLIGADO_PORTE = Object.freeze({
  ...AMBIENTE_DESLIGADO_FIEL, SUMMA_NATIVO_TUTOR_FAKE: '0',
});

/** Congela `new Date()` e `Date.now()` no renderer da fiel no mesmo instante
 *  do porte (`prova-harness`, que inclui a leaf `prova-relogio`): o `capturar-par-tela` já patcheia `Date.now`,
 *  mas a lista de sessões compara `new Date()` com o início da sessão
 *  (`course-conversations.mjs:113` `conversationWhen`). */
export async function congelarDataFiel(cdp, instanteMs = INSTANTE_CONGELADO_MS) {
  if (!Number.isFinite(instanteMs)) {
    throw new Error(`congelarDataFiel: instanteMs=${JSON.stringify(instanteMs)}; esperado número finito`);
  }
  const fixo = Number(instanteMs);
  const valor = await cdp.avaliar(`(() => {
    const fixo = ${fixo};
    if (window.__summaParTelaDataFixa === fixo) return window.Date.now();
    const Real = window.Date;
    const Fixa = class extends Real {
      constructor(...args) { if (args.length === 0) super(fixo); else super(...args); }
      static now() { return fixo; }
    };
    window.Date = Fixa;
    window.__summaParTelaDataFixa = fixo;
    return new window.Date().getTime();
  })()`);
  if (valor !== fixo) {
    throw new Error(`congelamento de new Date() da fiel falhou (recebido: ${JSON.stringify(valor)}; esperado: ${fixo})`);
  }
  return valor;
}

/** Espera a mesa pintar o histórico sintético e o cabeçalho destravado. */
export async function esperarMensagensMesaFiel(cdp) {
  await cdp.esperar('histórico da mesa pintado (título, pergunta e sessão destravada)', `(() => {
    const mensagens = document.querySelector('#messages');
    const titulo = document.querySelector('#session-title');
    if (!mensagens || !titulo || titulo.disabled) return false;
    const texto = mensagens.textContent || '';
    return texto.includes('Limite de uma função') && texto.includes(${JSON.stringify(PERGUNTA_TUTOR)});
  })()`, 60000);
}

/** Abre a lista de sessões da matéria e espera as duas linhas (atual + anterior). */
export async function abrirSessoesFiel(cdp, minimo = 2) {
  await esperarMensagensMesaFiel(cdp);
  await clicarSeletorFiel(cdp, '#session-title');
  await cdp.esperar('lista de sessões da matéria aberta', `(() => {
    const pop = document.querySelector('#conversations-pop');
    if (!pop || pop.hidden) return false;
    const linhas = pop.querySelectorAll('#conv-list .conv-row').length;
    return linhas >= ${Number(minimo)} && (pop.textContent || '').includes('atual');
  })()`, 15000);
}

/** Espera o estado desligado na coluna (convite + ação). */
export async function esperarDesligadoFiel(cdp) {
  await cdp.esperar('estado desligado na coluna', `(() => {
    const bloco = document.querySelector('#tutor-state');
    if (!bloco || bloco.hidden) return false;
    const texto = bloco.textContent || '';
    return texto.includes(${JSON.stringify(TEXTO_DESLIGADO)})
      && [...bloco.querySelectorAll('button')].some((botao) => (botao.textContent || '').trim() === 'Chamar o tutor');
  })()`, 30000);
}

/** Espera o estado de erro do OpenCode ausente na coluna: `#tutor-state` em
 *  `error` visível com os textos do lead/motivo e os 3 botões (instalar, log,
 *  configurações do tutor). */
export async function esperarErroOpenCodeFiel(cdp) {
  await cdp.esperar('estado de erro do OpenCode ausente na coluna', `(() => {
    const bloco = document.querySelector('#tutor-state');
    if (!bloco || bloco.hidden || bloco.dataset.state !== 'error') return false;
    const texto = bloco.textContent || '';
    if (!texto.includes(${JSON.stringify(TEXTO_ERRO_TUTOR)})
      || !texto.includes(${JSON.stringify(TEXTO_OPENCODE_NAO_INSTALADO)})) return false;
    const botoes = ${JSON.stringify(BOTOES_ERRO_OPENCODE)};
    return botoes.every((esperado) => {
      const botao = bloco.querySelector('button#' + esperado.id);
      const dica = botao && (botao.getAttribute('title') ?? botao.getAttribute('data-tip'));
      return !!botao && (botao.textContent || '').trim() === esperado.texto
        && dica === esperado.title;
    });
  })()`, 30000);
}

/** Espera o estado vazio ligado (#tutor-state com p.chat-empty). */
export async function esperarEstadoVazioFiel(cdp) {
  await cdp.esperar('tutor-state com a conversa vazia', `(() => {
    const bloco = document.querySelector('#tutor-state');
    if (!bloco || bloco.hidden) return false;
    const convite = bloco.querySelector('p.chat-empty');
    return !!convite && (convite.textContent || '').trim() === ${JSON.stringify(TEXTO_VAZIO)};
  })()`, 30000);
}
