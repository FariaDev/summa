// @ts-check
/* Apoio das telas de Sidechat/passividade da recaptura sem semente B.7
   (sidechat-lateral = B.11 f5, sidechat-chip = B.11 f8, rodada-travada =
   B.11 f10): opções de semente (mesa-limpa + semRevisao + estudo/sidechat/
   lateral/rodada), fluxo CDP da fiel e validação do despejo estrutural nos
   escopos #sidechat/#exam-round por texto, aria-label e role. A semente mora
   no módulo travado (scripts/estado-travado/nucleo.mjs); aqui só se lê e se
   valida — nenhum dado real, nenhuma escrita. */
import {clicarSeletorFiel} from '../par-estrutural.mjs';

const ESTUDO = Object.freeze({title: 'Lista de teste — limites', xopp: ''});
const LATERAL = Object.freeze({pergunta: 'o que é limite?', resposta: 'Resposta sintética do chat lateral.'});
const SIDECHAT_BASE = Object.freeze({
  chatWidth: 390, pdfSplit: 0.5, passivityNotice: true, sidechatAlwaysOnTop: false, sidechatDetached: false,
});
const BOUNDS_B11 = Object.freeze({x: 40, y: 50, width: 1190, height: 763});
/* `study-stats.json` já com a sessão ligada no instante congelado: o boot
   (`show` + batimento; 1.5.3 desk/main.cjs:195,301, statistics.cjs:518-522)
   regrava a loja sem mudar a projeção travada nos dois lados — sem ela o
   declarado nasce sem `studyStats` e o disco pós-boot diverge (ou o fiel
   liga o cronômetro antes do porte). Mesmo recurso de `tutor-apoio.mjs:38`. */
const ESTUDO_STATS_BASE = Object.freeze({estudoStats: 'iniciado-congelado'});

export const OPCOES_SIDECHAT_LATERAL = Object.freeze({
  ...ESTUDO_STATS_BASE,
  semRevisao: true, kindCurso: 'course', pastaCurso: 'curso-b11f5',
  estudo: ESTUDO, sidechat: SIDECHAT_BASE, lateral: LATERAL, bounds: BOUNDS_B11,
});

export const OPCOES_SIDECHAT_CHIP = Object.freeze({
  ...ESTUDO_STATS_BASE,
  semRevisao: true, kindCurso: 'course', pastaCurso: 'curso-b11f8',
  estudo: ESTUDO, sidechat: {...SIDECHAT_BASE, sidechatAlwaysOnTop: true}, lateral: LATERAL, bounds: BOUNDS_B11,
});

export const OPCOES_RODADA_TRAVADA = Object.freeze({
  ...ESTUDO_STATS_BASE,
  semRevisao: true, kindCurso: 'course', pastaCurso: 'curso-b11f10',
  estudo: ESTUDO, sidechat: SIDECHAT_BASE,
  rodada: Object.freeze({phase: 'Tentando', exam: Object.freeze({id: 'simulado-b11', name: 'Simulado B.11'})}),
  bounds: BOUNDS_B11,
});

/** Abre o chat lateral na fiel (clique real no alternador) e espera o painel,
 *  a conversa entregue da semente e o chip do motor no cabeçalho. */
export async function abrirLateralFiel(cdp) {
  await cdp.esperar('alternador do chat lateral', `(() => {
    const b = document.querySelector('#sidechat-toggle');
    return !!b && !!(b.offsetWidth || b.offsetHeight) && getComputedStyle(b).visibility !== 'hidden';
  })()`, 20000);
  await clicarSeletorFiel(cdp, '#sidechat-toggle');
  await cdp.esperar('painel do chat lateral aberto', `(() => {
    const p = document.querySelector('#sidechat');
    return !!p && !p.hidden && p.getBoundingClientRect().width > 0;
  })()`, 20000);
  await cdp.esperar('conversa entregue pintada no lateral', `document.querySelectorAll('#sidechat-messages .sidechat-msg').length >= 2`, 20000);
  await cdp.esperar('chip OpenCode no cabeçalho do lateral', `(() => {
    const c = document.querySelector('#sidechat-engine');
    return !!c && !c.hidden && (c.textContent || '').trim() === 'OpenCode' && c.getBoundingClientRect().width > 0;
  })()`, 15000);
}

/** Espera o painel #exam-round pintado com o status travado e as ações. */
export async function esperarRodadaTravadaFiel(cdp) {
  await cdp.esperar('painel #exam-round travado', `(() => {
    const p = document.querySelector('#exam-round');
    return !!p && !p.hidden && (p.textContent || '').includes('Sem dicas até você entregar')
      && !!p.querySelector('button');
  })()`, 30000);
}

const B7_PROIBIDOS = [
  {rotulo: 'gatilho do Plano com "agora"', re: /·\s*agora/},
  {rotulo: 'selo do Caderno 1', re: /Caderno\s+1\b/},
  {rotulo: 'simulado B.7', re: /Simulado[^\n]*B\.7/},
  {rotulo: 'semente B.7', re: /B\.7/},
  {rotulo: 'nota do Plano B.7', re: /Plano sintético/},
  {rotulo: 'tarefa do Plano B.7', re: /Fazer o exercício 1\.2|Revisar limites e continuidade/},
];

function textoDasLinhas(linhas) {
  return (Array.isArray(linhas) ? linhas : []).map((linha) => [
    linha?.texto, linha?.attrs?.title, linha?.attrs?.['aria-label'], linha?.attrs?.placeholder,
  ].filter((valor) => typeof valor === 'string' && valor !== '').join(' ')).join('\n');
}

/** Recusa qualquer marcador da semente B.7 no despejo completo (todas as
 *  linhas, quando o runner fornece `contexto.todas`): Plano · agora, selo do
 *  Caderno 1, Simulado sintético B.7 e os textos do plano sintético antigo. */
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
  if (selo && String(selo.texto ?? '').trim() !== '0' && String(selo.texto ?? '').trim() !== '') {
    throw new Error(`tela ${tela} (${lado}): recebido selo do Caderno ${JSON.stringify(String(selo.texto ?? '').slice(0, 40))}; `
      + 'esperado Caderno sem contagem (sem Caderno 1)');
  }
  const aba = linhas.find((linha) => linha?.attrs?.id === 'review-tab');
  const rotuloAba = String(aba?.attrs?.['aria-label'] ?? aba?.attrs?.title ?? '');
  if (/\d/.test(rotuloAba)) {
    throw new Error(`tela ${tela} (${lado}): recebido rotulo do Caderno ${JSON.stringify(rotuloAba)}; `
      + 'esperado sem contagem (Caderno 1 ausente)');
  }
}

function validarBaseLateral(linhas, contexto, tela) {
  const lista = Array.isArray(linhas) ? linhas : [];
  const lado = contexto?.lado ?? '?';
  if (!lista.length) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem linhas no escopo #sidechat; esperado painel do chat lateral aberto`);
  }
  const porId = (id) => lista.find((linha) => linha?.attrs?.id === id);
  const painel = porId('sidechat');
  if (!painel || painel.attrs?.['aria-label'] !== 'Chat lateral') {
    throw new Error(`tela ${tela} (${lado}): recebido painel #sidechat ${JSON.stringify(painel?.attrs ?? null)}; esperado section#sidechat com aria-label "Chat lateral"`);
  }
  const titulo = porId('sidechat-title');
  if (!titulo || String(titulo.texto || '').trim() !== 'Chat lateral') {
    throw new Error(`tela ${tela} (${lado}): recebido #sidechat-title ${JSON.stringify(titulo?.texto ?? null)}; esperado o texto "Chat lateral"`);
  }
  const chip = porId('sidechat-engine');
  if (!chip || String(chip.texto || '').trim() !== 'OpenCode') {
    throw new Error(`tela ${tela} (${lado}): recebido chip ${JSON.stringify(chip?.texto ?? null)}; esperado span#sidechat-engine com o texto "OpenCode"`);
  }
  const pino = porId('sidechat-pin') || lista.find((linha) => linha?.attrs?.['aria-label'] === 'Sempre por cima ligado');
  if (pino) {
    throw new Error(`tela ${tela} (${lado}): recebido pino visivel ${JSON.stringify(pino.attrs ?? null)}; esperado pino oculto no lateral anexado (Sempre por cima so na janela solta)`);
  }
  const mensagens = porId('sidechat-messages');
  const artigos = lista.filter((linha) => linha?.tag === 'article' && linha?.attrs?.role === 'group');
  if (!mensagens || artigos.length < 2) {
    throw new Error(`tela ${tela} (${lado}): recebido ${artigos.length} cartao(oes) role="group" em #sidechat-messages; esperado ao menos 2 mensagens da conversa entregue`);
  }
  const textos = lista.map((linha) => String(linha?.texto || '')).join('\n');
  for (const esperado of ['o que é limite?', 'Resposta sintética do chat lateral.', 'Só aqui', 'Atualizar contexto']) {
    if (!textos.includes(esperado)) {
      throw new Error(`tela ${tela} (${lado}): recebido ${JSON.stringify(textos.slice(0, 160))}; esperado o texto ${JSON.stringify(esperado)} no painel #sidechat`);
    }
  }
  const campo = porId('sidechat-prompt');
  if (!campo || campo.attrs?.placeholder !== 'Pergunte no lateral…' || campo.attrs?.['aria-label'] !== 'Mensagem no chat lateral') {
    throw new Error(`tela ${tela} (${lado}): recebido campo do lateral ${JSON.stringify(campo?.attrs ?? null)}; esperado textarea#sidechat-prompt com placeholder "Pergunte no lateral…" e aria-label "Mensagem no chat lateral"`);
  }
  const enviar = porId('sidechat-send');
  if (!enviar || enviar.attrs?.['aria-label'] !== 'Enviar mensagem') {
    throw new Error(`tela ${tela} (${lado}): recebido botao enviar ${JSON.stringify(enviar?.attrs ?? null)}; esperado button#sidechat-send com aria-label "Enviar mensagem"`);
  }
  validarSemMarcadoresB7(contexto?.todas ?? lista, tela, lado);
}

export function validarSidechatLateral(linhas, contexto = {}) {
  validarBaseLateral(linhas, contexto, 'sidechat-lateral');
}

export function validarSidechatChip(linhas, contexto = {}) {
  validarBaseLateral(linhas, contexto, 'sidechat-chip');
}

export function validarRodadaTravada(linhas, contexto = {}) {
  const lista = Array.isArray(linhas) ? linhas : [];
  const lado = contexto?.lado ?? '?';
  if (!lista.length) {
    throw new Error(`tela rodada-travada (${lado}): recebido despejo sem linhas no escopo #exam-round; esperado painel da rodada travada`);
  }
  const painel = lista.find((linha) => linha?.attrs?.id === 'exam-round');
  if (!painel) {
    throw new Error(`tela rodada-travada (${lado}): recebido escopo sem section#exam-round; esperado o painel da rodada em Tentando`);
  }
  const textos = lista.map((linha) => String(linha?.texto || '')).join('\n');
  for (const esperado of ['Sem dicas até você entregar', 'Gerar simulado', 'Sair da rodada']) {
    if (!textos.includes(esperado)) {
      throw new Error(`tela rodada-travada (${lado}): recebido ${JSON.stringify(textos.slice(0, 160))}; esperado o texto ${JSON.stringify(esperado)} em #exam-round`);
    }
  }
  if (textos.includes('Rodada entregue')) {
    throw new Error(`tela rodada-travada (${lado}): recebido "Rodada entregue"; esperado rodada travada com "Sem dicas até você entregar"`);
  }
  if (Array.isArray(contexto?.todas)) {
    const resumo = contexto.todas.find((linha) => linha?.attrs?.id === 'context-summary');
    if (!resumo || !String(resumo.texto || '').includes('Sem dicas até você entregar')) {
      throw new Error(`tela rodada-travada (${lado}): recebido context-summary ${JSON.stringify(resumo?.texto ?? null)}; esperado "Sem dicas até você entregar" na linha do Contexto`);
    }
  }
  validarSemMarcadoresB7(contexto?.todas ?? lista, 'rodada-travada', lado);
}
