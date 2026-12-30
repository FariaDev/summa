// @ts-check
/* Par estrutural fiel 1.5.3 × porte Tauri dos cartões da conversa no boot:
   estado travado `mesa-limpa` com os mesmos cartões nos dois lados
   (`cards/<sha256(sessão)[:40]>.json` na fiel, `estudo/cards.json` no porte)
   exercitando `.note-heading` e `.quiz-sent` (e as variantes do cartão:
   `.quiz-pending`, `.quiz-dismissed`, `.quiz-note`, `.quiz-explain`,
   `.quiz-details`, `.quiz-question-block .cq-header` e `p.quiz-sent.note-status`).
   Reusa o runner `capturar-par-tela.mjs` (lançamento isolado, relógio
   congelado, despejo estrutural na fiel por `extrairFonteDespejo` e no porte
   por `SUMMA_NATIVO_LADO_PROVA=estrutura`, comparação escopada em `#messages`
   pelo `estrutural-comparar.mjs`) e imprime se `.note-heading` / `.quiz-sent`
   tiveram `0 CAIXA / 0 TEXTO`. Binários por `SUMMA153_REF_DESK` e
   `SUMMA_PORTE_BIN` (via par-estrutural.mjs/semente-estado-travado.mjs).
   Uso: node scripts/capturar-par-cartoes.mjs <claro|escuro> [--seco] [--saida <dir>]
   Sem `--saida`, grava em capturas-par-cartoes/. `--seco` monta os dois lados
   em pasta temporária (ou sob `<saida>/seco-<tema>/`) sem lançar app. */
import {createHash} from 'node:crypto';
import {existsSync, mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {executar} from './capturar-par-tela.mjs';
import {expandirDespejo} from './estrutural.mjs';
import {RAIZ_TAURI, escopoId} from './par-estrutural.mjs';
import {
  INSTANTE_CONGELADO_MS, conferirEstadoTravado, montarEstadoTravado,
} from './semente-estado-travado.mjs';

export const SAIDA_PADRAO = path.join(RAIZ_TAURI, 'capturas-par-cartoes');
export const ESTADO_CARTOES = 'mesa-limpa';
export const TEXTO_NOTA_HEADING = 'Nota sugerida';
export const TEXTO_QUIZ_SENT = 'Resultado do quiz enviado ao tutor.';
export const TEXTO_NOTA_TITULO = 'Nota sintética da captura';
export const TEXTO_NOTA_CONTEUDO = 'Resumo sintético para o par estrutural do cartão de nota.';
export const TEXTO_NOTA_SALVA_TITULO = 'Nota sintética guardada';
export const TEXTO_NOTA_SALVA_CONTEUDO = 'Resumo sintético da nota já guardada.';
export const TEXTO_NOTA_SALVA_REL = 'Notas/Nota sintética guardada.md';
export const TEXTO_NOTA_SALVA = `Guardada em ${TEXTO_NOTA_SALVA_REL}.`;
export const TEXTO_QUIZ_PERGUNTA = 'Quanto é 2+2?';
export const TEXTO_QUIZ_DETALHES = 'Detalhe sintético do quiz.';
export const TEXTO_QUIZ_NOTA = 'Observação sintética do quiz.';
export const TEXTO_QUIZ_EXPLICACAO = 'Explicação sintética da resposta.';
export const TEXTO_QUIZ_ENVIANDO_PERGUNTA = 'Quanto é 3+3?';
export const TEXTO_QUIZ_DISPENSADO_PERGUNTA = 'Quanto é 4+4?';
export const TEXTO_QUIZ_PENDENTE = 'Enviando ao tutor…';
export const TEXTO_QUIZ_DISPENSADO = 'Dispensado.';
export const TEXTO_PERGUNTA_CABECALHO = 'Cabeçalho sintético';
export const TEXTO_PERGUNTA_ENUNCIADO = 'Como você resolveu a questão sintética?';

export const ID_CARTAO_NOTA_PENDENTE = 'card-11111111-2222-4333-8444-555555555555';
export const ID_CARTAO_QUIZ_ENVIADO = 'card-22222222-2222-4333-8444-555555555555';
export const ID_CARTAO_QUIZ_ENVIANDO = 'card-33333333-2222-4333-8444-555555555555';
export const ID_CARTAO_QUIZ_DISPENSADO = 'card-44444444-2222-4333-8444-555555555555';
export const ID_CARTAO_NOTA_SALVA = 'card-55555555-2222-4333-8444-555555555555';
export const ID_CARTAO_PERGUNTA = 'card-66666666-2222-4333-8444-555555555555';

/** Cartões crus do par (sem `session`): o módulo travado injeta a sessão de
 *  cada lado e grava os arquivos equivalentes (`cards/*.json` / `estudo/cards.json`).
 *  `createdAt` cresce na ordem fixa e o quiz enviado usa o estado cru do
 *  `quizcard.core` (`SendState.Sent`, `choice` JSON) e `answer.selected: [2]`. */
export function cartoesDoPar(instanteMs = INSTANTE_CONGELADO_MS) {
  if (!Number.isFinite(instanteMs)) {
    throw new Error(`cartoesDoPar: instanteMs=${JSON.stringify(instanteMs)}; esperado número finito`);
  }
  const base = Number(instanteMs);
  return [
    {
      schemaVersion: 1, id: ID_CARTAO_NOTA_PENDENTE, kind: 'note', createdAt: base + 1000,
      state: {$: 'NoteStatus.Pending'}, answer: {},
      title: TEXTO_NOTA_TITULO, content: TEXTO_NOTA_CONTEUDO,
    },
    {
      schemaVersion: 1, id: ID_CARTAO_QUIZ_ENVIADO, kind: 'quiz', createdAt: base + 2000,
      question: TEXTO_QUIZ_PERGUNTA, details: TEXTO_QUIZ_DETALHES, note: TEXTO_QUIZ_NOTA,
      explanation: TEXTO_QUIZ_EXPLICACAO, options: [{label: '3'}, {label: '4'}],
      correctValues: ['2'], multiSelect: false,
      state: {
        $: 'Card', answered: true, correct: true, dismissed: false,
        send: {$: 'SendState.Sent'}, choice: '{"selected":[2]}',
      },
      answer: {selected: [2], text: ''},
    },
    {
      schemaVersion: 1, id: ID_CARTAO_QUIZ_ENVIANDO, kind: 'quiz', createdAt: base + 3000,
      question: TEXTO_QUIZ_ENVIANDO_PERGUNTA, options: [{label: '5'}, {label: '6'}],
      correctValues: ['2'], multiSelect: false,
      state: {
        $: 'Card', answered: true, correct: false, dismissed: false,
        send: {$: 'SendState.Sending'}, choice: '{"selected":[1]}',
      },
      answer: {selected: [1], text: ''},
    },
    {
      schemaVersion: 1, id: ID_CARTAO_QUIZ_DISPENSADO, kind: 'quiz', createdAt: base + 4000,
      question: TEXTO_QUIZ_DISPENSADO_PERGUNTA, options: [{label: '7'}, {label: '8'}],
      correctValues: ['2'], multiSelect: false,
      state: {
        $: 'Card', answered: false, correct: false, dismissed: true,
        send: {$: 'SendState.NotSent'}, choice: '',
      },
      answer: {},
    },
    {
      schemaVersion: 1, id: ID_CARTAO_NOTA_SALVA, kind: 'note', createdAt: base + 5000,
      state: {$: 'NoteStatus.Saved'}, answer: {},
      title: TEXTO_NOTA_SALVA_TITULO, content: TEXTO_NOTA_SALVA_CONTEUDO,
      saved: {
        title: TEXTO_NOTA_SALVA_TITULO, rel: TEXTO_NOTA_SALVA_REL,
        path: `/sintetico/${TEXTO_NOTA_SALVA_REL}`,
      },
    },
    {
      schemaVersion: 1, id: ID_CARTAO_PERGUNTA, kind: 'ask', createdAt: base + 6000,
      questions: [{
        header: TEXTO_PERGUNTA_CABECALHO,
        question: TEXTO_PERGUNTA_ENUNCIADO,
        multiSelect: false,
        options: [
          {label: 'Por partes', description: 'Somei as partes.'},
          {label: 'Direto', description: 'Usei a fórmula.'},
        ],
      }],
      answer: {},
      state: {
        $: 'Card', answered: false, correct: false, dismissed: false,
        send: {$: 'SendState.NotSent'}, choice: '',
      },
    },
  ];
}

/** Opções de estado do par: `mesa-limpa` sem revisão B.7, com o timer
 *  iniciado/congelado (o boot cria `freshStore` e o 1º batimento liga a
 *  sessão do curso; sem isso o hash diverge entre os lados) e os cartões. */
export function opcoesEstadoDosCartoes(instanteMs = INSTANTE_CONGELADO_MS) {
  return {
    semRevisao: true, estudoStats: 'iniciado-congelado', kindCurso: 'course',
    estudo: {title: '', xopp: ''}, pastaCurso: 'curso-cartoes', cartoes: cartoesDoPar(instanteMs),
  };
}

/** Marcadores obrigatórios no escopo #messages: tag + texto próprio (o
 *  despejo não guarda class; `.note-heading` é o div "Nota sugerida" e
 *  `.quiz-sent` do quiz é o span "Resultado do quiz enviado ao tutor."). */
export const MARCADORES_OBRIGATORIOS = Object.freeze([
  Object.freeze({seletor: '.note-heading', tag: 'div', texto: TEXTO_NOTA_HEADING}),
  Object.freeze({seletor: '.quiz-sent', tag: 'span', texto: TEXTO_QUIZ_SENT}),
]);

/** Demais textos dos cartões semeados (provam que cada variante renderizou). */
export const TEXTOS_DOS_CARTOES = Object.freeze([
  TEXTO_NOTA_TITULO, TEXTO_NOTA_CONTEUDO,
  TEXTO_QUIZ_DETALHES, TEXTO_QUIZ_NOTA, TEXTO_QUIZ_EXPLICACAO,
  TEXTO_QUIZ_PENDENTE, TEXTO_QUIZ_DISPENSADO,
  TEXTO_NOTA_SALVA, TEXTO_PERGUNTA_CABECALHO, TEXTO_PERGUNTA_ENUNCIADO,
]);

/** Valida o despejo escopado em #messages: exige os marcadores de
 *  `.note-heading` / `.quiz-sent` e os textos das variantes dos cartões. */
export function validarCartoes(linhas, lado = 'fiel') {
  const lista = Array.isArray(linhas) ? linhas : [];
  if (!lista.length) {
    throw new Error(`definição cartoes (${lado}): recebido despejo sem linhas no escopo #messages; esperado os cartões do par (${JSON.stringify(TEXTO_NOTA_HEADING)} e ${JSON.stringify(TEXTO_QUIZ_SENT)})`);
  }
  const textos = lista.map((linha) => String(linha?.texto ?? '').trim());
  const recebido = `recebido textos=${JSON.stringify(textos.filter(Boolean).slice(0, 24))}`;
  for (const marcador of MARCADORES_OBRIGATORIOS) {
    const achado = lista.some((linha) => String(linha?.tag ?? '') === marcador.tag
      && String(linha?.texto ?? '').trim() === marcador.texto);
    if (!achado) {
      throw new Error(`definição cartoes (${lado}): ${recebido} sem ${marcador.seletor}; esperado ${marcador.tag} com texto ${JSON.stringify(marcador.texto)} no escopo #messages`);
    }
  }
  for (const texto of TEXTOS_DOS_CARTOES) {
    if (!textos.some((linha) => linha.includes(texto))) {
      throw new Error(`definição cartoes (${lado}): ${recebido} sem ${JSON.stringify(texto)}; esperado o texto do cartão semeado no escopo #messages`);
    }
  }
  const rotuloNota = lista.some((linha) => String(/** @type {any} */ (linha?.attrs)?.['aria-label'] ?? '') === 'Nota sugerida pelo tutor');
  if (!rotuloNota) {
    throw new Error(`definição cartoes (${lado}): ${recebido} sem article aria-label="Nota sugerida pelo tutor"; esperado o cartão de nota visível no escopo #messages`);
  }
  return lista.length;
}

/** Definição consumida por `capturar-par-tela.mjs`: sem gesto (o boot já
 *  pinta os cartões pelo `flushCards()`), escopo `#messages`. */
export const DEFINICAO = Object.freeze({
  id: 'cartoes',
  nome: 'Cartões da conversa no boot (.note-heading/.quiz-sent)',
  estado: ESTADO_CARTOES,
  opcoesEstado: () => opcoesEstadoDosCartoes(),
  escopo: escopoId('messages'),
  fiel: async ({cdp, aguardar}) => {
    await cdp.esperar('cartões da conversa pintados no boot (Nota sugerida e Resultado do quiz enviado ao tutor.)', `(() => {
      const root = document.querySelector('#messages');
      if (!root) return false;
      const texto = root.textContent || '';
      return texto.includes(${JSON.stringify(TEXTO_NOTA_HEADING)})
        && texto.includes(${JSON.stringify(TEXTO_QUIZ_SENT)});
    })()`, 45000);
    await aguardar(800);
  },
  porte: {ops: []},
  validar: (linhas, {lado}) => validarCartoes(linhas, lado),
});

/** Uso: `capturar-par-cartoes.mjs <claro|escuro> [--seco] [--saida <dir>]`. */
export function analisarArgumentos(argv) {
  const argumentos = Array.isArray(argv) ? argv : [];
  let tema = '';
  let seco = false;
  let saida = '';
  for (let i = 0; i < argumentos.length; i += 1) {
    const arg = argumentos[i];
    if (arg === '--seco') {
      if (seco) throw new Error(`uso: capturar-par-cartoes.mjs <claro|escuro> [--seco] [--saida <dir>]; --seco recebido repetido; esperado uma vez`);
      seco = true;
      continue;
    }
    if (arg === '--saida') {
      const valor = argumentos[i + 1];
      if (typeof valor !== 'string' || valor === '' || valor.startsWith('--')) {
        throw new Error(`uso: capturar-par-cartoes.mjs <claro|escuro> [--seco] [--saida <dir>]; --saida recebido ${JSON.stringify(valor ?? null)}; esperado pasta de saída não vazia`);
      }
      if (saida !== '') throw new Error(`uso: capturar-par-cartoes.mjs <claro|escuro> [--seco] [--saida <dir>]; --saida recebido repetido; esperado uma vez`);
      saida = path.resolve(valor);
      i += 1;
      continue;
    }
    if (arg.startsWith('--')) {
      throw new Error(`uso: capturar-par-cartoes.mjs <claro|escuro> [--seco] [--saida <dir>]; recebido ${JSON.stringify(arg)}; esperado --seco ou --saida`);
    }
    if (tema !== '') {
      throw new Error(`uso: capturar-par-cartoes.mjs <claro|escuro> [--seco] [--saida <dir>]; argumento extra recebido ${JSON.stringify(arg)}; esperado nenhum posicional extra`);
    }
    if (arg !== 'claro' && arg !== 'escuro') {
      throw new Error(`uso: capturar-par-cartoes.mjs <claro|escuro> [--seco] [--saida <dir>]; tema recebido ${JSON.stringify(arg)}; esperado "claro" ou "escuro"`);
    }
    tema = arg;
  }
  if (tema === '') {
    throw new Error(`uso: capturar-par-cartoes.mjs <claro|escuro> [--seco] [--saida <dir>]; tema recebido ${JSON.stringify(null)}; esperado "claro" ou "escuro"`);
  }
  if (saida === '' && !seco) saida = SAIDA_PADRAO;
  return {tema, seco, saida};
}

function chaveDaSessao(sessao) {
  return createHash('sha256').update(sessao).digest('hex').slice(0, 40);
}

function cartoesDaLojaFiel(raiz) {
  const desk = JSON.parse(readFileSync(path.join(raiz, 'desk.json'), 'utf8'));
  const sessao = String(desk?.session || '');
  if (!sessao) throw new Error(`cartoesDaLojaFiel: desk.json sem session em ${JSON.stringify(raiz)}; esperado sessão sintética do preset`);
  const arquivo = JSON.parse(readFileSync(path.join(raiz, 'cards', `${chaveDaSessao(sessao)}.json`), 'utf8'));
  if (arquivo?.session !== sessao) throw new Error(`cartoesDaLojaFiel: session=${JSON.stringify(arquivo?.session)}; esperado ${JSON.stringify(sessao)}`);
  return Array.isArray(arquivo.cards) ? arquivo.cards : [];
}

function cartoesDaLojaPorte(raiz) {
  const estado = JSON.parse(readFileSync(path.join(raiz, 'estado.json'), 'utf8'));
  const sessao = String(estado?.session || '');
  if (!sessao) throw new Error(`cartoesDaLojaPorte: estado.json sem session em ${JSON.stringify(raiz)}; esperado sessão sintética do preset`);
  const arquivo = JSON.parse(readFileSync(path.join(raiz, 'estudo', 'cards.json'), 'utf8'));
  const balde = arquivo?.sessions?.[chaveDaSessao(sessao)];
  if (!balde || balde.session !== sessao) throw new Error(`cartoesDaLojaPorte: balde da sessão ${JSON.stringify(sessao)} ausente em estudo/cards.json; esperado {sessions:{<chave>:{session,cards}}}`);
  return Array.isArray(balde.cards) ? balde.cards : [];
}

/** Análise do relatório do `estrutural-comparar.mjs`: conta, para os nós
 *  `.note-heading` (div "Nota sugerida") e `.quiz-sent` (span "Resultado do
 *  quiz enviado ao tutor.") achados no despejo fiel, as falhas CAIXA e TEXTO
 *  (e FALTA-NO-PORTE) do relatório. Devolve as linhas prontas para imprimir. */
export function analisarRelatorioDosAlvos({caminhoFiel, caminhoRelatorio}) {
  if (typeof caminhoFiel !== 'string' || !existsSync(caminhoFiel)) {
    throw new Error(`analisarRelatorioDosAlvos: despejo fiel ausente em ${JSON.stringify(caminhoFiel ?? null)}; esperado JSON do despejo fiel`);
  }
  if (typeof caminhoRelatorio !== 'string' || !existsSync(caminhoRelatorio)) {
    throw new Error(`analisarRelatorioDosAlvos: relatório ausente em ${JSON.stringify(caminhoRelatorio ?? null)}; esperado relatório do estrutural-comparar.mjs`);
  }
  const despejo = expandirDespejo(JSON.parse(readFileSync(caminhoFiel, 'utf8')));
  const linhas = Array.isArray(despejo.linhas) ? despejo.linhas : [];
  const alvos = MARCADORES_OBRIGATORIOS.map((marcador) => ({
    seletor: marcador.seletor,
    texto: marcador.texto,
    caminhos: linhas
      .filter((linha) => String(linha?.tag ?? '') === marcador.tag
        && String(linha?.texto ?? '').trim() === marcador.texto)
      .map((linha) => String(linha.caminho)),
    caixa: 0,
    textoDivergente: 0,
    falta: 0,
  }));
  const relatorio = readFileSync(caminhoRelatorio, 'utf8').split('\n');
  let emFalhas = false;
  for (const linha of relatorio) {
    if (/^falhas: \d+$/.test(linha)) { emFalhas = true; continue; }
    if (/^avisos de métrica: \d+$/.test(linha)) { emFalhas = false; continue; }
    if (!emFalhas) continue;
    const caixa = /^CAIXA (.+?): /.exec(linha);
    const texto = /^TEXTO (.+?): /.exec(linha);
    const falta = /^FALTA-NO-PORTE (.+?) </.exec(linha);
    if (!caixa && !texto && !falta) continue;
    const caminho = (caixa || texto || falta)[1];
    for (const alvo of alvos) {
      if (!alvo.caminhos.includes(caminho)) continue;
      if (caixa) alvo.caixa += 1;
      else if (texto) alvo.textoDivergente += 1;
      else alvo.falta += 1;
    }
  }
  const linhasResumo = alvos.map((alvo) => {
    const extra = alvo.falta ? ` / ${alvo.falta} FALTA-NO-PORTE` : '';
    return `${alvo.seletor} (${JSON.stringify(alvo.texto)}): ${alvo.caixa} CAIXA / ${alvo.textoDivergente} TEXTO${extra} (${alvo.caminhos.length} nó(s) na fiel)`;
  });
  return {alvos, linhas: linhasResumo, ok: alvos.every((alvo) => alvo.caminhos.length > 0 && alvo.caixa === 0 && alvo.textoDivergente === 0 && alvo.falta === 0)};
}

/** Modo seco: monta o estado `mesa-limpa` com os cartões nos dois lados, sem
 *  app, confere o hash e a forma dos arquivos (fiel `cards/<hash>.json` ×
 *  porte `estudo/cards.json`); com `saida`, preserva as árvores em
 *  `<saida>/seco-<tema>/{fiel,porte}` para inspeção. */
export function executarModoSeco({tema, saida = ''}) {
  if (tema !== 'claro' && tema !== 'escuro') {
    throw new Error(`executarModoSeco: tema=${JSON.stringify(tema)}; esperado "claro" ou "escuro"`);
  }
  const preservar = typeof saida === 'string' && saida !== '';
  const raizSaida = preservar ? path.join(saida, `seco-${tema}`) : mkdtempSync(path.join(tmpdir(), `capturar-par-cartoes-seco-${tema}-`));
  if (preservar) rmSync(raizSaida, {recursive: true, force: true});
  try {
    const montar = (/** @type {'fiel'|'porte'} */ lado) => montarEstadoTravado(ESTADO_CARTOES, {
      ...opcoesEstadoDosCartoes(), lado, raiz: path.join(raizSaida, lado), tema, instanteMs: INSTANTE_CONGELADO_MS,
    });
    const fiel = montar('fiel');
    const porte = montar('porte');
    if (fiel.hash !== porte.hash) {
      throw new Error(`SECO cartoes: hash fiel=${fiel.hash} ≠ porte=${porte.hash}; esperado o mesmo hash nos dois lados`);
    }
    for (const [lado, montado] of [['fiel', fiel], ['porte', porte]]) {
      const conferido = conferirEstadoTravado({nome: ESTADO_CARTOES, lado, raiz: montado.raiz, hashDeclarado: montado.hash});
      if (!conferido.ok) {
        throw new Error(`SECO cartoes: ${lado} não confere (${conferido.divergencias.join('; ')}); esperado hash igual ao declarado`);
      }
    }
    const cartoesFiel = cartoesDaLojaFiel(fiel.raiz);
    const cartoesPorte = cartoesDaLojaPorte(porte.raiz);
    const semSessao = (cartao) => {
      const {session: _session, ...resto} = cartao;
      return resto;
    };
    const canonicaFiel = JSON.stringify(cartoesFiel.map(semSessao));
    const canonicaPorte = JSON.stringify(cartoesPorte.map(semSessao));
    if (canonicaFiel !== canonicaPorte) {
      throw new Error(`SECO cartoes: cartões divergem entre fiel e porte (fiel=${cartoesFiel.length}, porte=${cartoesPorte.length}); esperado a mesma lista canônica sem session`);
    }
    const notaPendente = cartoesFiel.some((cartao) => cartao.kind === 'note' && cartao.state?.$ === 'NoteStatus.Pending');
    const quizEnviado = cartoesFiel.some((cartao) => cartao.kind === 'quiz'
      && cartao.state?.send?.$ === 'SendState.Sent' && cartao.state?.answered === true && cartao.state?.correct === true);
    if (!notaPendente || !quizEnviado) {
      throw new Error(`SECO cartoes: notaPendente=${notaPendente} quizEnviado=${quizEnviado}; esperado cartão note pendente e cartão quiz enviado`);
    }
    const contagem = (kind) => cartoesFiel.filter((cartao) => cartao.kind === kind).length;
    console.log(`SECO cartoes tema=${tema} estado=${ESTADO_CARTOES} hash=${fiel.hash} fiel=${fiel.raiz} porte=${porte.raiz} cartoes=${JSON.stringify({note: contagem('note'), quiz: contagem('quiz'), ask: contagem('ask')})} notaPendente=${notaPendente} quizEnviado=${quizEnviado}`);
    return {tema, hash: fiel.hash, fiel: fiel.raiz, porte: porte.raiz, cartoes: cartoesFiel, notaPendente, quizEnviado};
  } finally {
    if (!preservar) rmSync(raizSaida, {recursive: true, force: true});
  }
}

async function principal() {
  const {tema, seco, saida} = analisarArgumentos(process.argv.slice(2));
  if (seco) {
    executarModoSeco({tema, saida});
    return;
  }
  const arquivos = [`${DEFINICAO.id}-${tema}-fiel.json`, `${DEFINICAO.id}-${tema}-porte.json`,
    `${DEFINICAO.id}-${tema}-porte-renorm.json`, `${DEFINICAO.id}-${tema}-estrutural.txt`,
    `${DEFINICAO.id}-${tema}-estado.json`];
  for (const nome of arquivos) rmSync(path.join(saida, nome), {force: true});
  let falha = null;
  try {
    await executar({definicao: DEFINICAO, tema, saida});
  } catch (erro) {
    falha = erro;
  }
  const caminhoFiel = path.join(saida, `${DEFINICAO.id}-${tema}-fiel.json`);
  const caminhoRelatorio = path.join(saida, `${DEFINICAO.id}-${tema}-estrutural.txt`);
  if (!existsSync(caminhoFiel) || !existsSync(caminhoRelatorio)) {
    if (falha) throw falha;
    throw new Error(`captura sem despejo/relatório para resumir .note-heading/.quiz-sent em ${saida} (recebido: arquivo ausente; esperado ${caminhoFiel} e ${caminhoRelatorio})`);
  }
  let analise;
  try {
    analise = analisarRelatorioDosAlvos({caminhoFiel, caminhoRelatorio});
  } catch (erro) {
    if (falha) throw falha;
    throw erro;
  }
  for (const linha of analise.linhas) console.log(linha);
  if (falha) throw falha;
  if (!analise.ok) {
    throw new Error(`alvos .note-heading/.quiz-sent com divergência: ${analise.linhas.join(' | ')}; esperado 0 CAIXA / 0 TEXTO`);
  }
  console.log(`par de cartões (${tema}) ok: escopo #messages com .note-heading e .quiz-sent em 0 CAIXA / 0 TEXTO`);
}

const ehPrincipal = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (ehPrincipal) {
  principal().catch((erro) => {
    console.error(`ERRO capturar-par-cartoes: ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exitCode = 1;
  });
}
