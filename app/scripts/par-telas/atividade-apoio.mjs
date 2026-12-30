// @ts-check
/* Apoio das telas `atividade-chat` (atividade no chat pelo recoverActivitySlots)
   e `peca` (peça do roteiro em tela cheia) do runner `capturar-par-tela.mjs`.
   - Dados sintéticos das duas atividades (ids `act-...`, `toolCallId`
     `previa:prv-...` com `prv-[a-z0-9]{8,24}`, sem dado real), opções de
     semente `mesa-limpa` + `semRevisao` + `estudoStats` + `atividades` (a
     semente mora em scripts/estado-travado/nucleo.mjs; aqui só se lê e se
     valida).
   - O despejo estrutural NÃO guarda `class` (`despejarEstrutura` em
     shim-boot.mjs: guarda tag, texto próprio, attrs id/role/aria-label/title/
     placeholder/alt, rect e estilo): os validadores usam texto, attrs.title/
     aria-label, tag `iframe` e caixa, e o papel dos nós.
   - Rótulos reais em casca-real/src/locales/pt-BR.json: `activity.open` =
     "Abrir", `activity.openPiece` = "Abrir no quadro", `activity.bring` =
     "Levar ao tutor", `activity.exitFullscreen` = "Sair da tela cheia",
     `activity.frameTitle` = "Atividade: <título>". */
import {validarSemMarcadoresB7} from './sidechat-apoio.mjs';

export const ATIVIDADE_CHAT_PAR = Object.freeze({
  id: 'act-par-atividade01',
  toolCallId: 'previa:prv-paratividade01',
  spec: Object.freeze({
    title: 'Atividade sintética do par',
    objective: 'Conferir o cartão e o quadro da atividade no chat.',
    alternativeMarkdown: 'Descrição sintética da atividade.',
    html: '<p>Atividade sintética do par.</p>',
    css: '',
    js: '',
  }),
});

export const PECA_PAR = Object.freeze({
  kit: 'roteiro',
  titulo: 'Busca linear',
  arquivo: 'busca.js',
  linguagem: 'JavaScript',
  codigo: Object.freeze([
    'function busca(v, alvo) {',
    '  for (var i = 0; i < v.length; i++) {',
    '    if (v[i] === alvo) return i;',
    '  }',
    '  return -1;',
    '}',
  ]),
  entradas: Object.freeze({alvo: Object.freeze({valor: '5', rotulo: 'alvo'})}),
  roteiro: 'function (k, e) { var v = k.vetor("v", [3, 1, 4, 1, 5]); k.linha(1, "comeca no indice 0"); v.marcar(0, "atual"); k.linha(3, "achou o 5 no indice 4"); v.marcar(4, "achado"); }',
});

export const ATIVIDADE_PECA_PAR = Object.freeze({
  id: 'act-par-peca01',
  toolCallId: 'previa:prv-parpeca01',
  pieceCallId: 'previa:prv-parpeca01',
  spec: Object.freeze({
    title: 'Busca linear',
    objective: 'Achar o alvo no vetor passo a passo',
    alternativeMarkdown: 'Busca linear passo a passo',
    html: '',
    css: '',
    js: '',
    peca: PECA_PAR,
  }),
});

const SIDECHAT_BASE = Object.freeze({
  chatWidth: 390, pdfSplit: 0.5, passivityNotice: true, sidechatAlwaysOnTop: false, sidechatDetached: false,
});

/* Estado mesa-limpa sem semente B.7 (sem Plano · agora/Caderno 1/Simulado B.7),
   com o timer congelado que o boot regrava nos dois lados, mais a atividade
   `previa:prv-paratividade01` na loja `activities/` da sessão. */
export const OPCOES_ATIVIDADE_CHAT = Object.freeze({
  semRevisao: true, estudoStats: 'iniciado-congelado', kindCurso: 'course',
  pastaCurso: 'curso-atividade-chat', sidechat: SIDECHAT_BASE,
  atividades: Object.freeze([ATIVIDADE_CHAT_PAR]),
});

/* Estado limpo `caderno-vazio` (plano vazio, sem review, study-stats vazio)
   mais a peça `previa:prv-parpeca01` com `pieceCallId` igual ao toolCallId
   (cartão de matéria: "Abrir" abre em tela cheia e "Abrir no quadro" fica no
   rodapé). Mesma janela padrão 1100×700 dos demais pares. */
export const OPCOES_PECA = Object.freeze({
  pastaCurso: 'curso-peca-par', kindCurso: 'course', sidechat: SIDECHAT_BASE,
  atividades: Object.freeze([ATIVIDADE_PECA_PAR]),
});

/* Fração do botão "Abrir" do cartão em janela 1100×700 (barra de título de
   32 px; viewport 1100×668), MEDIDA nas primeiras capturas reais de 21/12/2026:
   - atividade-chat claro: o despejo do porte com o cartão inicial mostra o
     botão data-act="open" em rect [823,114,64,28] na viewport → centro
     (855,128) + 32 px da barra = (855,160) na janela 1100×700 → x=855/1100=
     0.77727, y=160/700=0.22857 (clique da fiel: (855,128)).
   - peca claro: o clique da fiel no botão (data-act="open", não "Abrir no
     quadro") foi (834,128) → (834,160) → x=834/1100=0.75818, y=0.22857.
   A 1ª tentativa do porte com a fração derivada (0.6873) errou o clique em
   atividade-chat (o pôster tem texto antes do botão); ajustadas SÓ estas
   frações (porte.ops), sem tocar produto/CSS. */
export const FRACAO_ABRIR_CARTAO = Object.freeze({x: '0.77727', y: '0.22857'});
export const FRACAO_ABRIR_CARTAO_PECA = Object.freeze({x: '0.75818', y: '0.22857'});

const TITULO_ATIVIDADE = ATIVIDADE_CHAT_PAR.spec.title;
const ALTERNATIVA_ATIVIDADE = ATIVIDADE_CHAT_PAR.spec.alternativeMarkdown;
const TITULO_PECA = ATIVIDADE_PECA_PAR.spec.title;
const ALTERNATIVA_PECA = ATIVIDADE_PECA_PAR.spec.alternativeMarkdown;

const ERROS_ATIVIDADE = Object.freeze([
  'A atividade encontrou um erro',
  'A atividade está corrompida',
  'Atividade não encontrada nesta sessão',
  'Não foi possível abrir a atividade',
  'A atividade demorou demais',
  'A atividade não foi publicada',
  'A sessão mudou; a atividade não foi publicada',
]);

function listaDe(linhas) {
  return Array.isArray(linhas) ? linhas : [];
}
function textoDe(lista) {
  return lista.map((linha) => String(linha?.texto ?? '')).join('\n');
}
function recorte(lista) {
  return JSON.stringify(textoDe(lista).slice(0, 160));
}
function erroTela(tela, lado, recebido, esperado) {
  return new Error(`tela ${tela} (${lado}): recebido ${recebido}; esperado ${esperado}`);
}
function exigir(condicao, tela, lado, recebido, esperado) {
  if (!condicao) throw erroTela(tela, lado, recebido, esperado);
}
function temCaixa(linha) {
  const rect = linha?.rect;
  if (!Array.isArray(rect)) return true;
  return Number(rect[2]) > 0 && Number(rect[3]) > 0;
}
function validarRaizMensagens(lista, tela, lado) {
  const mensagens = lista.find((linha) => linha?.attrs?.id === 'messages');
  exigir(!!mensagens && mensagens.tag === 'div', tela, lado,
    JSON.stringify({tag: mensagens?.tag ?? null, attrs: mensagens?.attrs ?? null}),
    'div#messages no escopo do despejo');
}
function temTitulo(lista, titulo) {
  const rotulo = `Atividade: ${titulo}`;
  return lista.some((linha) => {
    const attrs = linha?.attrs ?? {};
    const texto = String(linha?.texto ?? '').trim();
    return texto === titulo || texto.includes(rotulo)
      || String(attrs.title ?? '').includes(titulo)
      || String(attrs['aria-label'] ?? '').includes(titulo);
  });
}
function rotulosDeBotao(lista, botao) {
  const attrs = botao?.attrs ?? {};
  const rotulos = [botao?.texto, attrs.title, attrs['aria-label']]
    .filter((valor) => typeof valor === 'string').map((valor) => valor.trim()).filter(Boolean);
  const caminho = String(botao?.caminho ?? '');
  if (caminho) {
    const prefixo = `${caminho}>`;
    for (const linha of lista) {
      const outro = String(linha?.caminho ?? '');
      if (!outro.startsWith(prefixo)) continue;
      if (outro.slice(prefixo.length).includes('>')) continue;
      if (linha?.tag !== 'span') continue;
      const texto = String(linha?.texto ?? '').trim();
      if (texto) rotulos.push(texto);
    }
  }
  return rotulos;
}
function acharBotao(lista, rotulos) {
  return lista.find((linha) => linha?.tag === 'button' && temCaixa(linha)
    && rotulosDeBotao(lista, linha).some((rotulo) => rotulos.includes(rotulo))) || null;
}
function validarSemErroDeAtividade(lista, tela, lado) {
  const texto = textoDe(lista);
  for (const proibido of ERROS_ATIVIDADE) {
    if (texto.includes(proibido)) {
      throw erroTela(tela, lado, JSON.stringify(proibido),
        'cartão/quadro da atividade sem mensagem de erro (activity.error.*)');
    }
  }
}
function iframeVisivel(lista) {
  return lista.find((linha) => linha?.tag === 'iframe' && temCaixa(linha)) || null;
}

/** Validador de `atividade-chat`: escopo #messages com o cartão da atividade
    recuperado do store (`previa:prv-paratividade01`), título/descrição
    textual, botão visível do cartão e o iframe `mesa-activity://` aberto
    (o despejo não guarda src/class: o `src` é conferido por CDP na fiel e a
    aparência do iframe pela foto do par). */
export function validarAtividadeChat(linhas, contexto = {}) {
  const lista = listaDe(linhas);
  const lado = contexto?.lado ?? '?';
  const tela = 'atividade-chat';
  exigir(lista.length > 0, tela, lado, 'despejo sem linhas no escopo #messages',
    `o cartão da atividade ${JSON.stringify(TITULO_ATIVIDADE)} com o quadro aberto em #messages`);
  validarRaizMensagens(lista, tela, lado);
  exigir(temTitulo(lista, TITULO_ATIVIDADE), tela, lado, recorte(lista),
    `o título ${JSON.stringify(TITULO_ATIVIDADE)} no cartão/iframe da atividade`);
  exigir(textoDe(lista).includes(ALTERNATIVA_ATIVIDADE), tela, lado, recorte(lista),
    `a descrição textual ${JSON.stringify(ALTERNATIVA_ATIVIDADE)} no cartão da atividade`);
  const iframe = iframeVisivel(lista);
  exigir(!!iframe, tela, lado, JSON.stringify(lista.filter((l) => l?.tag === 'iframe').length),
    'iframe visível da atividade (mesa-activity://) no escopo #messages');
  const botoes = lista.filter((linha) => linha?.tag === 'button' && temCaixa(linha));
  exigir(botoes.length > 0, tela, lado, JSON.stringify(botoes.length),
    'ao menos um botão visível do cartão (ex.: "Levar ao tutor" ou "Abrir")');
  validarSemErroDeAtividade(lista, tela, lado);
  validarSemMarcadoresB7(contexto?.todas ?? lista, tela, lado);
}

/** Validador de `peca`: escopo #messages com a peça "Busca linear" aberta em
    tela cheia (o iframe `mesa-activity://` cobre a janela), botão "Abrir no
    quadro" (ou "Abrir") visível, descrição textual e sem erro. */
export function validarPeca(linhas, contexto = {}) {
  const lista = listaDe(linhas);
  const lado = contexto?.lado ?? '?';
  const tela = 'peca';
  exigir(lista.length > 0, tela, lado, 'despejo sem linhas no escopo #messages',
    `a peça ${JSON.stringify(TITULO_PECA)} com o quadro em tela cheia em #messages`);
  validarRaizMensagens(lista, tela, lado);
  exigir(temTitulo(lista, TITULO_PECA), tela, lado, recorte(lista),
    `o título ${JSON.stringify(TITULO_PECA)} no cartão/iframe da peça`);
  exigir(textoDe(lista).includes(ALTERNATIVA_PECA), tela, lado, recorte(lista),
    `a descrição textual ${JSON.stringify(ALTERNATIVA_PECA)} no cartão da peça`);
  const iframe = iframeVisivel(lista);
  exigir(!!iframe, tela, lado, JSON.stringify(lista.filter((l) => l?.tag === 'iframe').length),
    'iframe visível da peça (mesa-activity://) no escopo #messages');
  const abrir = acharBotao(lista, ['Abrir', 'Abrir no quadro']);
  exigir(!!abrir, tela, lado,
    JSON.stringify(lista.filter((l) => l?.tag === 'button').map((l) => rotulosDeBotao(lista, l))),
    'botão "Abrir no quadro" (ou "Abrir") visível no cartão da peça');
  validarSemErroDeAtividade(lista, tela, lado);
  validarSemMarcadoresB7(contexto?.todas ?? lista, tela, lado);
}
