// @ts-check
/* Tela: Tutor real sessão/histórico com a lista "Sessões da matéria"
   (#conversations-pop) aberta pelo título `#session-title` — variante
   `tutor-sessao-clamp` que injeta uma pergunta longa determinística (>= 260
   caracteres, sem quebra manual) na sessão anterior para exercitar o clamp de
   duas linhas + reticências do `.conv-preview`. Mesma semente mesa-limpa +
   semRevisao + estudo + sidechat + historico com `anterior`, bounds 1190×763,
   sem semente B.7; só o `pastaCurso`, o `historico.anterior` e o `id` mudam. */
import {escopoId} from '../par-estrutural.mjs';
import {INSTANTE_CONGELADO_MS} from '../semente-estado-travado.mjs';
import {validarSemMarcadoresB7} from './sidechat-apoio.mjs';
import {OPCOES_TUTOR_SESSAO, abrirSessoesFiel, congelarDataFiel} from './tutor-apoio.mjs';

/* Texto determinístico numa linha só (264 chars, sem quebra manual nem
   marcador interno) cuja largura após `.slice(0, 200)` (`apoio-shim.mjs:1615`
   e `sidechat-store.cjs:249`) mede ~1.353 px em IBM Plex Sans 12 px — mais de
   2,55× os ~530 px úteis de `.conv-preview` (3 linhas com ~412 px na 3ª,
   forçando reticências no clamp de 2 linhas).

   Por que o único espaço duplo após `Calcule`? Nem a 1.5.3
   (`course-state-host.cjs:74` → `formatSessionLabel`) nem o porte
   (`loja-sessoes.mjs:264` → `rotuloDaSessao`) leem título customizado em
   `conversations/*.json`, `courseStates[curso].sessions` ou
   `chat-library.json` (a biblioteca só serve `library-chats` /
   "Organizar sessões…"). Os dois hosts derivam `lead` dos 40 primeiros chars
   de `preview` com espaços colapsados (`replace(/\s+/g, ' ').trim()` /
   `cleanText`), enquanto `displayUserText` (`casca-real/text.mjs:45-62`)
   preserva o espaço duplo; assim `entry.preview.startsWith(lead)` dá `false`
   nos dois lados e `<span class="conv-preview">` é criado no DOM com texto
   visual limpo (o HTML colapsa `'  '` em um espaço), custando só 1 char dos
   200. Sem alteração em `casca-real/` nem em `nucleo.mjs`. */
const PERGUNTA_ANTERIOR_CLAMP = 'Calcule  MW_MATRIZ_OMEGA(M,W,O,Q,G,D)=MW_m*w+OQ_MW+GD_mW e soma_MW_OQGD(M,W,m,w,O,Q,G,D)+norma_MW_OM(M,W,m,w,Q,G,D)+modulo_MW_QD(m,w,M,W,O,Q,G,D)+omega_MW_OG(m,w,M,W,O,Q,G,D): como provar a convergência uniforme no domínio compacto durante toda a revisão da prova?';
/* `apoio-shim.mjs:1615` e `sidechat-store.cjs:249` truncam `preview` em 200
   chars na lista; `textoProprio` do despejo estrutural (`shim-boot.mjs:7269`)
   colapsa espaços e trunca cada linha em 120 chars. */
const PREVIEW_TRUNCADO_CLAMP = PERGUNTA_ANTERIOR_CLAMP.slice(0, 200);
const PREVIEW_VISIVEL_CLAMP = PREVIEW_TRUNCADO_CLAMP.replace(/\s+/g, ' ').trim().slice(0, 120);
const TELA = 'tutor-sessao-clamp';
const PERGUNTA_ATUAL = 'o que é limite?';
const TEXTO_DESLIGADO = 'O tutor está desligado.';
const HINT_LIGADO = 'Pergunte…';
const MARCA_RESPOSTA = 'Limite de uma função';

function listaDe(linhas) {
  return Array.isArray(linhas) ? linhas : [];
}
function textoDe(lista) {
  return lista.map((linha) => String(linha?.texto || '')).join('\n');
}
function porId(lista, id) {
  return lista.find((linha) => linha?.attrs?.id === id) || null;
}
function recorte(lista) {
  return JSON.stringify(textoDe(lista).slice(0, 160));
}
function exigir(condicao, lado, recebido, esperado) {
  if (!condicao) throw new Error(`tela ${TELA} (${lado}): recebido ${recebido}; esperado ${esperado}`);
}
function exigirTextos(lista, esperados, lado) {
  const textos = textoDe(lista);
  for (const esperado of esperados) {
    exigir(textos.includes(esperado), lado, recorte(lista),
      `o texto ${JSON.stringify(esperado)} no despejo do escopo`);
  }
}
function rotuloSessaoDe(ms) {
  const formatador = new Intl.DateTimeFormat('pt-BR', {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'});
  return `Sessão de ${formatador.format(new Date(ms))}`;
}

/** Validador próprio de `tutor-sessao-clamp`: mantém as checagens estruturais
 *  da mesa e de `#conversations-pop` de `tutor-sessao`, mas não exige
 *  `'Nenhuma mensagem ainda'` e cobra o preview longo visível em `#conv-list`. */
export function validarSessaoClamp(linhas, contexto = {}) {
  const lista = listaDe(linhas);
  const lado = contexto?.lado ?? '?';
  exigir(lista.length > 0, lado, 'despejo sem linhas no escopo #chat', 'o bloco do Tutor real (#chat)');
  const chat = porId(lista, 'chat');
  exigir(!!chat && chat.tag === 'section', lado,
    JSON.stringify({tag: chat?.tag ?? null, attrs: chat?.attrs ?? null}), 'section#chat no escopo do despejo');
  const mensagens = porId(lista, 'messages');
  exigir(!!mensagens, lado, recorte(lista), '#messages com o histórico pintado');
  const titulo = porId(lista, 'session-title');
  const ariaTitulo = String(titulo?.attrs?.['aria-label'] || '');
  exigir(!!titulo && ariaTitulo.includes('Abrir a lista de sessões da matéria'), lado,
    JSON.stringify(titulo?.attrs ?? null), '#session-title button com aria-label "Sessão: … Abrir a lista de sessões da matéria"');
  exigir(lista.some((linha) => linha?.tag === 'math'), lado,
    JSON.stringify(lista.filter((l) => l?.tag === 'math').length), 'KaTeX (<math>) no corpo da resposta');
  exigir(lista.some((linha) => linha?.tag === 'code'), lado,
    JSON.stringify(lista.filter((l) => l?.tag === 'code').length), 'código (<code>) na resposta');
  exigirTextos(lista, ['Você', PERGUNTA_ATUAL, 'Tutor', MARCA_RESPOSTA, 'Para conferir:', 'quadrado(2)', 'const', '// 4'], lado);
  const campo = porId(lista, 'composer-field');
  exigir(!!campo && campo.attrs?.placeholder === HINT_LIGADO && campo.attrs?.['aria-label'] === 'Mensagem para o tutor',
    lado, JSON.stringify(campo?.attrs ?? null),
    `#composer-field com placeholder ${JSON.stringify(HINT_LIGADO)} e aria-label "Mensagem para o tutor"`);
  const chip = porId(lista, 'model-indicator');
  const ariaChip = String(chip?.attrs?.['aria-label'] || '');
  exigir(!!chip && ariaChip.includes('Tutor ligado') && /modelo e esforço\./i.test(ariaChip), lado,
    JSON.stringify(chip?.attrs ?? null), 'chip #model-indicator ligado ("Tutor ligado: … modelo e esforço.")');
  const enviar = porId(lista, 'send');
  exigir(!!enviar && enviar.attrs?.['aria-label'] === 'Enviar mensagem', lado,
    JSON.stringify(enviar?.attrs ?? null), '#send com aria-label "Enviar mensagem"');
  exigir(!textoDe(lista).includes(TEXTO_DESLIGADO), lado, recorte(lista),
    'estado ligado (sem "O tutor está desligado.")');
  validarSemMarcadoresB7(contexto?.todas ?? lista, TELA, lado);

  const pop = porId(lista, 'conversations-pop');
  exigir(!!pop && pop.tag === 'div' && pop.attrs?.role === 'dialog' && pop.attrs?.['aria-label'] === 'Sessões da matéria',
    lado, JSON.stringify(pop?.attrs ?? null), 'div#conversations-pop role="dialog" aria-label "Sessões da matéria" aberto');
  const busca = porId(lista, 'conv-search');
  exigir(!!busca && busca.tag === 'input' && busca.attrs?.role === 'combobox'
    && busca.attrs?.placeholder === 'Buscar sessões' && busca.attrs?.['aria-label'] === 'Buscar sessões',
  lado, JSON.stringify(busca?.attrs ?? null),
  '#conv-search input role="combobox" com placeholder e aria-label "Buscar sessões"');
  const listaSessoes = porId(lista, 'conv-list');
  exigir(!!listaSessoes && listaSessoes.attrs?.role === 'listbox' && listaSessoes.attrs?.['aria-label'] === 'Sessões da matéria',
    lado, JSON.stringify(listaSessoes?.attrs ?? null),
    '#conv-list role="listbox" aria-label "Sessões da matéria"');
  const prefixo = `${String(listaSessoes?.caminho || '')}>`;
  const linhasSessao = lista.filter((linha) => linha?.tag === 'button' && typeof linha?.caminho === 'string'
    && linha.caminho.startsWith(prefixo) && linha.caminho.slice(prefixo.length).split('>').length === 1);
  exigir(linhasSessao.length >= 2, lado, `${linhasSessao.length} linha(s) em #conv-list`,
    'ao menos 2 sessões (atual + anterior) em #conv-list');
  exigirTextos(lista, ['Sessões da matéria', 'Organizar sessões…', 'Trocar mantém rascunho, fila e anexos.',
    rotuloSessaoDe(INSTANTE_CONGELADO_MS), 'atual'], lado);
  const temPreviewLongo = lista.some((linha) => typeof linha?.caminho === 'string'
    && linha.caminho.startsWith(prefixo)
    && String(linha?.texto || '').replace(/\s+/g, ' ').trim().includes(PREVIEW_VISIVEL_CLAMP));
  exigir(temPreviewLongo, lado, recorte(lista.filter((linha) => typeof linha?.caminho === 'string' && linha.caminho.startsWith(prefixo))),
    `preview longo (${PREVIEW_VISIVEL_CLAMP.length}+ chars de ${PREVIEW_TRUNCADO_CLAMP.length} enviados) em #conv-list no lugar de "Nenhuma mensagem ainda"`);
  const biblioteca = porId(lista, 'conv-library');
  exigir(!!biblioteca && String(biblioteca.texto || '').trim() === 'Organizar sessões…', lado,
    JSON.stringify(biblioteca?.attrs ?? null), 'button#conv-library com o texto "Organizar sessões…"');
}

export const OPCOES_TUTOR_SESSAO_CLAMP = Object.freeze({
  ...OPCOES_TUTOR_SESSAO,
  pastaCurso: 'curso-tutor-sessao-clamp',
  historico: Object.freeze({
    pergunta: OPCOES_TUTOR_SESSAO.historico.pergunta,
    resposta: OPCOES_TUTOR_SESSAO.historico.resposta,
    anterior: Object.freeze({
      pergunta: PERGUNTA_ANTERIOR_CLAMP,
      resposta: OPCOES_TUTOR_SESSAO.historico.anterior.resposta,
      preview: PERGUNTA_ANTERIOR_CLAMP,
    }),
  }),
});

export default {
  id: TELA,
  nome: 'Tutor real sessão/histórico com .conv-preview longo na lista aberta (atual + anterior) para provar o clamp de 2 linhas',
  estado: 'mesa-limpa',
  opcoesEstado: OPCOES_TUTOR_SESSAO_CLAMP,
  escopo: escopoId('chat'),
  fiel: async ({cdp, aguardar}) => {
    await congelarDataFiel(cdp);
    await abrirSessoesFiel(cdp);
    await aguardar(800);
  },
  porte: {
    /* #session-title medido em [812,52,274,24] na viewport 1190×731; janela
       1190×763 com barra de título de 32 px → centro (949, 96) = 0.7975,0.1258. */
    ops: [
      'activate', 'click', '0.7975', '0.1258', 'wait', '1500',
    ],
  },
  validar: validarSessaoClamp,
};
