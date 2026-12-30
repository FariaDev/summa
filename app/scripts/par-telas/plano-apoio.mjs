// @ts-check
/* Apoio das telas do Plano de estudo e do Caderno de revisão da recaptura
   sem semente B.7 (plano-estudo, plano-vazio, revisoes): opções da semente
   (`recaptura: true` no preset plano-congelado/plano-congelado-vazio),
   fluxo CDP da fiel (Caderno → Plano) e validação do despejo estrutural por
   texto/aria/role. A semente mora no módulo travado
   (scripts/estado-travado/nucleo.mjs); aqui só se lê e se valida — nenhum
   dado real, nenhuma escrita. */
import {
  INSTANTE_CONGELADO_MS, NOME_PROVA_RECAPTURA, NOTAS_PLANO_RECAPTURA, PERGUNTAS_REVISAO_RECAPTURA,
  TAREFAS_PLANO_RECAPTURA, planoEstudoRecaptura,
} from '../estado-travado/nucleo.mjs';
import {clicarSeletorFiel} from '../par-estrutural.mjs';

export const OPCOES_PLANO_RECAPTURA = Object.freeze({recaptura: true});

const DATA_PROVA_BR = planoEstudoRecaptura('normal', INSTANTE_CONGELADO_MS).exams[0].date.split('-').reverse().join('/');
const TEXTO_VAZIO = 'Escreva o que você vai estudar agora.';
const ROTULO_CADERNO = 'Abrir o Caderno de revisão — 2 itens';

/** Escopo do Caderno aberto: a barra (#review-bar) e a visão (#review-view)
 *  ficam na mesma section de main; devolve o caminho do container comum. */
export function escopoRevisoes() {
  return {
    descricao: '#review-bar + #review-view',
    achar(linhas) {
      const lista = Array.isArray(linhas) ? linhas : [];
      const barra = lista.find((l) => String(l?.attrs?.id || '') === 'review-bar');
      const visao = lista.find((l) => String(l?.attrs?.id || '') === 'review-view');
      if (!barra || !visao) {
        throw new Error(`escopo #review-bar + #review-view: recebido barra=${barra ? 'presente' : 'ausente'} visão=${visao ? 'presente' : 'ausente'}; esperado os dois no despejo do Caderno aberto`);
      }
      const pai = String(barra.caminho || '').replace(/>[^>]+$/, '');
      const paiVisao = String(visao.caminho || '').replace(/>[^>]+$/, '');
      if (!pai || pai !== paiVisao || !pai.startsWith('body>main')) {
        throw new Error(`escopo #review-bar + #review-view: recebido pais ${JSON.stringify([pai, paiVisao])}; esperado o mesmo container de main`);
      }
      return pai;
    },
  };
}

/** Espera o gatilho do Plano no cabeçalho com só "Plano" (sem `· agora`). */
export async function esperarGatilhoPlanoFiel(cdp) {
  await cdp.esperar('gatilho do Plano no cabeçalho', `(() => {
    const b = document.querySelector('#study-plan-menu .study-plan-trigger');
    const texto = b ? (b.textContent || '') : '';
    return !!b && !!(b.offsetWidth || b.offsetHeight) && texto.includes('Plano') && !texto.includes('agora');
  })()`, 20000);
}

/** Abre o Caderno de revisão na fiel (clique real na aba) e espera 2 para
 *  hoje · 4 no Caderno, o cartão de hoje e os 4 itens em Todos os itens. */
export async function abrirCadernoFiel(cdp) {
  await cdp.esperar('aba Caderno no cabeçalho', `(() => {
    const b = document.querySelector('#review-tab');
    return !!b && !!(b.offsetWidth || b.offsetHeight) && (b.textContent || '').includes('Caderno');
  })()`, 20000);
  await clicarSeletorFiel(cdp, '#review-tab');
  await cdp.esperar('Caderno de revisão com 2 para hoje e 4 no Caderno', `(() => {
    const barra = document.querySelector('#review-bar');
    const hoje = document.querySelector('#review-today');
    const lista = document.querySelector('#review-list');
    const texto = barra ? (barra.textContent || '') : '';
    return !!barra && texto.includes('Caderno de revisão') && texto.includes('2 para hoje · 4 no Caderno')
      && !!hoje && !!hoje.querySelector('.review-card .review-question')
      && !!lista && lista.querySelectorAll('.review-row').length === 4;
  })()`, 20000);
}

/** Abre o popover do Plano de estudo (3 tarefas feitas, notas e prova). */
export async function abrirPlanoFiel(cdp) {
  await esperarGatilhoPlanoFiel(cdp);
  await clicarSeletorFiel(cdp, '#study-plan-menu .study-plan-trigger');
  await cdp.esperar('popover do Plano aberto', `(() => {
    const pop = document.querySelector('#study-plan-pop');
    const texto = pop ? (pop.textContent || '') : '';
    return !!pop && pop.getBoundingClientRect().width > 0 && texto.includes('Plano de estudo')
      && pop.querySelectorAll('.study-plan-row>input[type=checkbox]').length === ${TAREFAS_PLANO_RECAPTURA.length}
      && texto.includes(${JSON.stringify(NOME_PROVA_RECAPTURA)});
  })()`, 15000);
}

/** Abre o popover do Plano no estado vazio puro (convite .study-plan-empty). */
export async function abrirPlanoVazioFiel(cdp) {
  await esperarGatilhoPlanoFiel(cdp);
  await clicarSeletorFiel(cdp, '#study-plan-menu .study-plan-trigger');
  await cdp.esperar('popover do Plano vazio aberto', `(() => {
    const pop = document.querySelector('#study-plan-pop');
    const texto = pop ? (pop.textContent || '') : '';
    return !!pop && pop.getBoundingClientRect().width > 0 && texto.includes('Plano de estudo')
      && pop.querySelectorAll('.study-plan-row').length === 0
      && texto.includes(${JSON.stringify(TEXTO_VAZIO)});
  })()`, 15000);
}

function textoDaLinha(linha) {
  return [linha?.texto, linha?.attrs?.title, linha?.attrs?.['aria-label'], linha?.attrs?.placeholder]
    .filter((valor) => typeof valor === 'string' && valor !== '').join(' ');
}

function textoDasLinhas(linhas) {
  return (Array.isArray(linhas) ? linhas : []).map(textoDaLinha).join('\n');
}

const B7_PROIBIDOS = [
  {rotulo: 'gatilho do Plano com "agora"', re: /·\s*agora/},
  {rotulo: 'semente B.7', re: /B\.7/},
  {rotulo: 'nota do Plano B.7', re: /Plano sintético/},
  {rotulo: 'tarefa do Plano B.7', re: /Fazer o exercício 1\.2|Revisar limites e continuidade/},
  {rotulo: 'prova B.7', re: /Simulado sintético/},
];

/** Recusa marcadores da semente B.7 no despejo completo: Plano · agora,
 *  Caderno 1, Simulado ... B.7 e os textos do plano sintético antigo. */
export function validarSemMarcadoresB7(todas, tela, lado) {
  const linhas = Array.isArray(todas) ? todas : [];
  const texto = textoDasLinhas(linhas);
  for (const {rotulo, re} of B7_PROIBIDOS) {
    const achado = re.exec(texto);
    if (!achado) continue;
    throw new Error(`tela ${tela} (${lado}): recebido ${rotulo} ${JSON.stringify(achado[0])}; `
      + 'esperado estado sem semente B.7 (sem Plano · agora, Caderno 1 nem Simulado ... B.7)');
  }
  const selo = linhas.find((linha) => linha?.attrs?.id === 'review-count');
  if (selo && String(selo.texto ?? '').trim() === '1') {
    throw new Error(`tela ${tela} (${lado}): recebido selo do Caderno "Caderno 1"; esperado "2" (2 para hoje, 4 no Caderno)`);
  }
  const aba = linhas.find((linha) => linha?.attrs?.id === 'review-tab');
  const rotuloAba = String(aba?.attrs?.['aria-label'] ?? aba?.attrs?.title ?? '');
  if (/—\s*1 item\b/.test(rotuloAba)) {
    throw new Error(`tela ${tela} (${lado}): recebido rotulo do Caderno ${JSON.stringify(rotuloAba)}; esperado sem Caderno 1`);
  }
}

/** Confere o cabeçalho no despejo completo: aba Caderno com selo 2 (sem
 *  Caderno 1) e gatilho do Plano só "Plano" (sem `· agora`). */
export function validarCabecalho(todas, tela, lado) {
  const linhas = Array.isArray(todas) ? todas : [];
  const texto = (linha) => String(linha?.texto ?? '').trim();
  const aba = linhas.find((linha) => linha?.attrs?.id === 'review-tab');
  if (!aba || texto(aba) !== 'Caderno') {
    throw new Error(`tela ${tela} (${lado}): recebido aba do Caderno ${JSON.stringify(aba?.texto ?? null)}; esperado "Caderno" no cabeçalho`);
  }
  if (aba.attrs?.['aria-label'] !== ROTULO_CADERNO || aba.attrs?.title !== ROTULO_CADERNO) {
    throw new Error(`tela ${tela} (${lado}): recebido rotulo do Caderno ${JSON.stringify(aba.attrs?.['aria-label'] ?? null)}; `
      + `esperado ${JSON.stringify(ROTULO_CADERNO)} (2 para hoje, sem Caderno 1)`);
  }
  const selo = linhas.find((linha) => linha?.attrs?.id === 'review-count');
  if (!selo) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem #review-count; esperado o selo "2" (2 para hoje, 4 no Caderno)`);
  }
  if (texto(selo) === '1') {
    throw new Error(`tela ${tela} (${lado}): recebido selo do Caderno "1" (Caderno 1); esperado "2" (2 para hoje, sem Caderno 1)`);
  }
  if (texto(selo) !== '2') {
    throw new Error(`tela ${tela} (${lado}): recebido selo do Caderno ${JSON.stringify(texto(selo))}; esperado "2" (2 para hoje, 4 no Caderno)`);
  }
  const menu = linhas.find((linha) => linha?.attrs?.id === 'study-plan-menu');
  if (!menu) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem #study-plan-menu; esperado o gatilho "Plano" no cabeçalho`);
  }
  const textosMenu = linhas
    .filter((linha) => linha?.caminho === menu.caminho || String(linha?.caminho || '').startsWith(`${menu.caminho}>`))
    .map(texto).filter(Boolean);
  if (!textosMenu.includes('Plano')) {
    throw new Error(`tela ${tela} (${lado}): recebido gatilho do Plano ${JSON.stringify(textosMenu.slice(0, 8))}; esperado o texto "Plano"`);
  }
  if (textosMenu.some((t) => t.startsWith('·'))) {
    throw new Error(`tela ${tela} (${lado}): recebido gatilho do Plano com "agora" ${JSON.stringify(textosMenu.slice(0, 8))}; `
      + 'esperado só "Plano" (sem Plano · agora)');
  }
  validarSemMarcadoresB7(linhas, tela, lado);
}

/** Valida o popover do Plano de estudo (3 tarefas feitas, notas, prova). */
export function validarPlanoEstudo(linhas, contexto = {}) {
  const lista = Array.isArray(linhas) ? linhas : [];
  const lado = contexto?.lado ?? '?';
  if (!lista.length) {
    throw new Error(`tela plano-estudo (${lado}): recebido despejo sem linhas no escopo #study-plan-menu; esperado popover do Plano de estudo aberto`);
  }
  const porId = (id) => lista.find((linha) => linha?.attrs?.id === id) ?? null;
  if (!porId('study-plan-pop')) {
    throw new Error(`tela plano-estudo (${lado}): recebido escopo sem #study-plan-pop; esperado o popover do Plano aberto`);
  }
  const textos = lista.map((linha) => String(linha?.texto || '').trim());
  for (const esperado of ['Plano', 'Plano de estudo', '3 de 3', 'Nova tarefa', 'Observações', 'Provas',
    NOME_PROVA_RECAPTURA, DATA_PROVA_BR, 'Montar plano para a prova', 'Pedir simulado', 'Rodada sem dicas', 'Adicionar prova']) {
    if (!textos.includes(esperado)) {
      throw new Error(`tela plano-estudo (${lado}): recebido ${JSON.stringify(textos.slice(0, 160))}; `
        + `esperado o texto ${JSON.stringify(esperado)} no Plano de estudo`);
    }
  }
  const notas = porId('study-plan-notes');
  if (!notas || notas.attrs?.value !== NOTAS_PLANO_RECAPTURA) {
    throw new Error(`tela plano-estudo (${lado}): recebido #study-plan-notes ${JSON.stringify(notas?.attrs?.value ?? null)}; `
      + `esperado ${JSON.stringify(NOTAS_PLANO_RECAPTURA)}`);
  }
  const tarefas = lista.filter((linha) => linha?.tag === 'textarea' && linha?.attrs?.['aria-label'] === 'Tarefa')
    .map((linha) => String(linha.attrs?.value ?? ''));
  if (JSON.stringify(tarefas) !== JSON.stringify([...TAREFAS_PLANO_RECAPTURA])) {
    throw new Error(`tela plano-estudo (${lado}): recebido tarefas ${JSON.stringify(tarefas)}; `
      + `esperado ${JSON.stringify([...TAREFAS_PLANO_RECAPTURA])}`);
  }
  const caixas = lista.filter((linha) => linha?.tag === 'input' && linha?.attrs?.['aria-label'] === 'Feita');
  if (caixas.length !== TAREFAS_PLANO_RECAPTURA.length) {
    throw new Error(`tela plano-estudo (${lado}): recebido ${caixas.length} checkbox "Feita"; esperado ${TAREFAS_PLANO_RECAPTURA.length} tarefas`);
  }
  if (!lista.some((linha) => linha?.tag === 'span' && String(linha?.texto || '') === 'Plano')) {
    throw new Error(`tela plano-estudo (${lado}): recebido gatilho sem o texto "Plano"; esperado o gatilho no cabeçalho`);
  }
  if (Array.isArray(contexto?.todas)) validarCabecalho(contexto.todas, 'plano-estudo', lado);
  validarSemMarcadoresB7(contexto?.todas ?? lista, 'plano-estudo', lado);
}

/** Valida o popover do Plano vazio puro (convite .study-plan-empty). */
export function validarPlanoVazio(linhas, contexto = {}) {
  const lista = Array.isArray(linhas) ? linhas : [];
  const lado = contexto?.lado ?? '?';
  if (!lista.length) {
    throw new Error(`tela plano-vazio (${lado}): recebido despejo sem linhas no escopo #study-plan-menu; esperado popover do Plano vazio aberto`);
  }
  const porId = (id) => lista.find((linha) => linha?.attrs?.id === id) ?? null;
  if (!porId('study-plan-pop')) {
    throw new Error(`tela plano-vazio (${lado}): recebido escopo sem #study-plan-pop; esperado o popover do Plano aberto`);
  }
  const textos = lista.map((linha) => String(linha?.texto || '').trim());
  for (const esperado of ['Plano', 'Plano de estudo', TEXTO_VAZIO, 'Nova tarefa', 'Observações', 'Provas', 'Adicionar prova']) {
    if (!textos.includes(esperado)) {
      throw new Error(`tela plano-vazio (${lado}): recebido ${JSON.stringify(textos.slice(0, 160))}; `
        + `esperado o texto ${JSON.stringify(esperado)} no Plano vazio`);
    }
  }
  const tarefas = lista.filter((linha) => (linha?.tag === 'textarea' && linha?.attrs?.['aria-label'] === 'Tarefa')
    || (linha?.tag === 'input' && linha?.attrs?.['aria-label'] === 'Feita'));
  if (tarefas.length) {
    throw new Error(`tela plano-vazio (${lado}): recebido ${tarefas.length} tarefa(s) no plano vazio; `
      + 'esperado plano sem tarefas (convite .study-plan-empty)');
  }
  const notas = porId('study-plan-notes');
  if (!notas || notas.attrs?.value !== '') {
    throw new Error(`tela plano-vazio (${lado}): recebido #study-plan-notes ${JSON.stringify(notas?.attrs?.value ?? null)}; esperado notas vazias`);
  }
  if (textos.includes('3 de 3') || textos.includes(NOME_PROVA_RECAPTURA) || textos.some((t) => /\bSimulado\b/.test(t))) {
    throw new Error(`tela plano-vazio (${lado}): recebido contagem/prova no plano vazio; esperado vazio puro sem prova`);
  }
  if (Array.isArray(contexto?.todas)) validarCabecalho(contexto.todas, 'plano-vazio', lado);
  validarSemMarcadoresB7(contexto?.todas ?? lista, 'plano-vazio', lado);
}

/** Valida o Caderno de revisão: visão geral (barra), hoje (cartão e "Como
 *  foi?") e revisões agendadas (Todos os itens: Vence hoje/Próximos). */
export function validarRevisoes(linhas, contexto = {}) {
  const lista = Array.isArray(linhas) ? linhas : [];
  const lado = contexto?.lado ?? '?';
  if (!lista.length) {
    throw new Error(`tela revisoes (${lado}): recebido despejo sem linhas no escopo #review-bar + #review-view; esperado o Caderno de revisão aberto`);
  }
  const porId = (id) => lista.find((linha) => linha?.attrs?.id === id) ?? null;
  for (const id of ['review-bar', 'review-view', 'review-today', 'review-list']) {
    if (!porId(id)) {
      throw new Error(`tela revisoes (${lado}): recebido escopo sem #${id}; esperado a barra, a visão de hoje e a lista de todos os itens`);
    }
  }
  const textos = lista.map((linha) => String(linha?.texto || '').trim()).filter(Boolean);
  const esperados = [
    'Caderno de revisão', 'Estudo (B.1)', '2 para hoje · 4 no Caderno', 'Revisão', 'Notas', 'Fechar o Caderno',
    'Para hoje', '1 de 2', PERGUNTAS_REVISAO_RECAPTURA[0].question, 'Tentar de novo', 'Pedir um parecido', 'Editar', 'Remover',
    'Como foi?', 'Errei', 'Volta amanhã', 'Difícil', 'Bom', 'Volta em 2 dias', 'Fácil', 'Volta em 3 dias',
    'Todos os itens', 'Vence hoje', PERGUNTAS_REVISAO_RECAPTURA[1].question, 'Próximos',
    PERGUNTAS_REVISAO_RECAPTURA[2].question, 'amanhã', PERGUNTAS_REVISAO_RECAPTURA[3].question, 'em 3 dias',
  ];
  for (const esperado of esperados) {
    if (!textos.includes(esperado)) {
      throw new Error(`tela revisoes (${lado}): recebido ${JSON.stringify(textos.slice(0, 160))}; `
        + `esperado o texto ${JSON.stringify(esperado)} no Caderno de revisão`);
    }
  }
  if (Array.isArray(contexto?.todas)) validarCabecalho(contexto.todas, 'revisoes', lado);
  validarSemMarcadoresB7(contexto?.todas ?? lista, 'revisoes', lado);
}
