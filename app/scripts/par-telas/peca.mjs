// @ts-check
/* Tela: peça "Busca linear" do roteiro em tela cheia no chat (#messages) —
   estado limpo `caderno-vazio` sem B.7 + opção `atividades` (`act-par-peca01`,
   toolCallId/pieceCallId `previa:prv-parpeca01`); o cartão de matéria mostra
   "Abrir" e "Abrir no quadro" e o clique em "Abrir" (data-act="open", não o
   "Abrir no quadro"/data-act="board") monta o iframe `mesa-activity://` e liga
   `.activity-card.activity-fullscreen` (activity-card-dom.mjs:162-176). O
   documento do porte é o `activity-docs/act-par-peca01-v1.html` semeado
   (`montarDocumentoAtividade` com corpo/CSS do roteiro); o `piece-inspect`
   (`SUMMA_NATIVO_LADO_PROVA=pecainspect`) fica registrado como captura/execução
   isolada no relatório e nos testes de contrato já existentes
   (tests/casca-piece-inspect-captura.test.mjs:116-160,211-351) — não roda aqui.
   Escopo #messages (o palco em tela cheia continua descendente de #messages). */
import {clicarSeletorFiel, escopoId} from '../par-estrutural.mjs';
import {
  ATIVIDADE_PECA_PAR, FRACAO_ABRIR_CARTAO_PECA, OPCOES_PECA, validarPeca,
} from './atividade-apoio.mjs';

const SELETOR_CARD = `.activity-slot[data-activity-call="${ATIVIDADE_PECA_PAR.toolCallId}"] .activity-card`;

export default {
  id: 'peca',
  nome: 'Peça Busca linear em tela cheia (#messages): cartão da matéria e iframe do roteiro',
  estado: 'caderno-vazio',
  opcoesEstado: OPCOES_PECA,
  escopo: escopoId('messages'),
  fiel: async ({cdp, aguardar}) => {
    await cdp.esperar('cartão da peça no chat', `(() => {
      const slot = document.querySelector('.activity-slot[data-activity-call=${JSON.stringify(ATIVIDADE_PECA_PAR.toolCallId)}]');
      const card = slot && slot.querySelector('.activity-card');
      return !!card && (card.textContent || '').includes(${JSON.stringify(ATIVIDADE_PECA_PAR.spec.title)});
    })()`, 30000);
    await clicarSeletorFiel(cdp, `${SELETOR_CARD} button[data-act="open"]`);
    await cdp.esperar('peça em tela cheia com iframe mesa-activity://', `(() => {
      const card = document.querySelector(${JSON.stringify(SELETOR_CARD)});
      if (!card || !card.classList.contains('activity-fullscreen')) return false;
      const iframe = card.querySelector('iframe.activity-iframe');
      if (!iframe) return false;
      const src = iframe.getAttribute('src') || '';
      if (!/^(mesa-activity:\\/\\/|https?:\\/\\/mesa-activity\\.)/.test(src)) return false;
      const r = iframe.getBoundingClientRect();
      const err = card.querySelector('.activity-error');
      return r.width > 0 && r.height > 0 && (!err || err.hidden || !(err.textContent || '').trim());
    })()`, 15000);
    await aguardar(800);
  },
  porte: {
    /* Clique em "Abrir" do cartão da peça (não em "Abrir no quadro") com a
       fração MEDIDA na 1ª captura real (FRACAO_ABRIR_CARTAO_PECA, centro
       (834,160) na janela 1100×700), sem tocar produto/CSS. */
    ops: [
      'activate', 'click', FRACAO_ABRIR_CARTAO_PECA.x, FRACAO_ABRIR_CARTAO_PECA.y, 'wait', '2000',
    ],
  },
  validar: validarPeca,
};
