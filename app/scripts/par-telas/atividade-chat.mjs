// @ts-check
/* Tela: atividade no chat (#messages) recuperada pelo recoverActivitySlots —
   estado mesa-limpa sem B.7 + opção `atividades` (`act-par-atividade01`,
   toolCallId `previa:prv-paratividade01`); o cartão aparece sem transcript e
   o clique em "Abrir" monta o iframe `mesa-activity://` (activity.mjs:219-295;
   activity-card-dom.mjs:162-176; activity-frame.mjs:324-349). Escopo #messages. */
import {clicarSeletorFiel, escopoId} from '../par-estrutural.mjs';
import {
  ATIVIDADE_CHAT_PAR, FRACAO_ABRIR_CARTAO, OPCOES_ATIVIDADE_CHAT, validarAtividadeChat,
} from './atividade-apoio.mjs';

const SELETOR_CARD = `.activity-slot[data-activity-call="${ATIVIDADE_CHAT_PAR.toolCallId}"] .activity-card`;

export default {
  id: 'atividade-chat',
  nome: 'Atividade no chat (#messages pelo recoverActivitySlots): cartão e quadro em iframe',
  estado: 'mesa-limpa',
  opcoesEstado: OPCOES_ATIVIDADE_CHAT,
  escopo: escopoId('messages'),
  fiel: async ({cdp, aguardar}) => {
    await cdp.esperar('cartão da atividade recuperado no histórico', `(() => {
      const slot = document.querySelector('.activity-slot[data-activity-call=${JSON.stringify(ATIVIDADE_CHAT_PAR.toolCallId)}]');
      const card = slot && slot.querySelector('.activity-card');
      if (!card) return false;
      return (card.textContent || '').includes(${JSON.stringify(ATIVIDADE_CHAT_PAR.spec.title)})
        || !!card.querySelector('.activity-title');
    })()`, 30000);
    await clicarSeletorFiel(cdp, `${SELETOR_CARD} button[data-act="open"]`);
    await cdp.esperar('quadro da atividade aberto em iframe mesa-activity://', `(() => {
      const card = document.querySelector(${JSON.stringify(SELETOR_CARD)});
      const iframe = card && card.querySelector('iframe.activity-iframe');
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
    /* Clique em "Abrir" com fração MEDIDA na 1ª captura real (ver
       FRACAO_ABRIR_CARTAO em atividade-apoio.mjs; centro (855,160) na janela
       1100×700), sem tocar produto/CSS. */
    ops: [
      'activate', 'click', FRACAO_ABRIR_CARTAO.x, FRACAO_ABRIR_CARTAO.y, 'wait', '2000',
    ],
  },
  validar: validarAtividadeChat,
};
