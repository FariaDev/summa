// @ts-check
/* Tela: Foto do celular no estado `stopped` (#phone-pop desligado pelo Parar).
   Mesmo estado travado dos dois lados: caderno-vazio (sem semente B.7: plano
   vazio, sem revisão, sem Caderno 1) com o viewport do phonepar
   (20/40/1191×763, o medido na par estrutural). A fiel abre o menu
   Anexar e clica os botões reais por CDP; o porte faz o mesmo roteiro com
   gestos HID (Anexar, seta, Enter, Parar) e a sonda `estrutura` despeja o
   estado já parado. O bloqueio dos demais estados está em phone-apoio.mjs. */
import {clicarSeletorFiel, escopoId, esperarMarcadorDeskLog} from '../par-estrutural.mjs';
import {TEXTO_ESTADO_PHONE, validarPhoneEstado} from './phone-apoio.mjs';
import {validarSemMarcadoresB7} from './sidechat-apoio.mjs';

export default {
  id: 'phone-stopped',
  nome: 'Foto do celular — popover parado (phone-stop)',
  estado: 'caderno-vazio',
  opcoesEstado: {bounds: {x: 20, y: 40, width: 1191, height: 763}},
  escopo: escopoId('phone-pop'),
  fiel: async ({cdp, aguardar}) => {
    await cdp.esperar('botão Anexar visível',
      `(() => { const b = document.querySelector('#attach'); return !!b && !!(b.offsetWidth || b.offsetHeight); })()`, 20000);
    await clicarSeletorFiel(cdp, '#attach');
    await cdp.esperar('menu Anexar com a Foto do celular',
      `(() => { const p = document.querySelector('#attach-pop'); const b = document.querySelector('#phone-photo'); return !!p && !p.hidden && !!b && !b.hidden && !!(b.offsetWidth || b.offsetHeight); })()`, 12000);
    await clicarSeletorFiel(cdp, '#phone-photo');
    try {
      await cdp.esperar('popover com QR', `!!document.querySelector('#phone-qr svg')`, 12000);
    } catch {
      /* O evento de boot `desk-conversation-changed` fecha o popover
         (`phone-photo.mjs` `closePhonePop`); um humano clica assentado, a
         fiel reabre pelo mesmo botão (o listener alterna). */
      await cdp.avaliar(`(() => { document.querySelector('#phone-photo')?.click(); return true; })()`);
      await cdp.esperar('popover com QR (reaberto)', `!!document.querySelector('#phone-qr svg')`, 12000);
    }
    await cdp.esperar('estado waiting pintado',
      `(document.querySelector('#phone-state')?.textContent || '').trim() === ${JSON.stringify(TEXTO_ESTADO_PHONE.waiting)}`, 10000);
    await clicarSeletorFiel(cdp, '#phone-stop');
    await cdp.esperar('estado stopped pintado',
      `(document.querySelector('#phone-state')?.textContent || '').trim() === ${JSON.stringify(TEXTO_ESTADO_PHONE.stopped)}`, 12000);
    await aguardar(800);
  },
  porte: {
    /* O boot do porte tem de estar assentado antes do primeiro gesto: com o
       renderer ainda no boot o clique no Anexar e as teclas do menu chegavam
       fora de ordem (lote P: phoneStart nem era chamado). O menu Anexar abre
       focado no primeiro item (`desk/src/chat/chat-attachments.mjs:232-241`);
       a seta vai para a Foto do celular e o Espaço a clica (o WKWebView não
       dispara click de botão com Return; sonda 19/12 mediu `typekey ' '` →
       phoneStart waiting). O item fecha o menu e abre o popover; reativa o app
       antes do clique em Parar, que fica em (1082+25,5, 575+15) da janela
       (medido na par estrutural do popover). Anexar em (822+16, 618+16) do
       viewport 1191×731, +32 da faixa de título no CGWindow: x=838/1191,
       y=(32+634)/763. */
    antes: async ({casca}) => {
      await esperarMarcadorDeskLog({casca, padrao: /desk\.midiaHistorico/, rotulo: 'boot do porte (midiaHistorico)'});
    },
    ops: [
      'activate', 'click', '0.7036', '0.8729', 'wait', '1500',
      'key', 'down', 'wait', '350', 'typekey', ' ', 'wait', '1800',
      'activate', 'click', '0.9295', '0.8152', 'wait', '1600',
    ],
  },
  validar(linhas, {lado, todas}) {
    validarPhoneEstado('stopped', linhas, {lado});
    validarSemMarcadoresB7(todas ?? linhas, 'phone-stopped', lado);
  },
};
