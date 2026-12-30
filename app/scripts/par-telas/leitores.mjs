// @ts-check
/* Tela 4: Configurações → Leitores (#cfg-layout) com dois leitores ligados
   pelo controle real da faixa (para o chip #cfg-layout-preview-toggle sair
   do painel oculto) e a legenda do editor visível. Estado sem semente B.7:
   caderno-vazio (plano vazio, sem revisão, sem Caderno 1). */
import {atalhoFiel, clicarSeletorFiel, escopoId} from '../par-estrutural.mjs';
import {validarSemMarcadoresB7} from './sidechat-apoio.mjs';

export default {
  id: 'leitores',
  nome: 'Configurações → Leitores (#cfg-layout, chip e legenda)',
  estado: 'caderno-vazio',
  opcoesEstado: {},
  escopo: escopoId('cfg-layout'),
  fiel: async ({cdp, aguardar}) => {
    await atalhoFiel(cdp, {key: ',', code: 'Comma', metaKey: true, shiftKey: false});
    await cdp.esperar('Configurações abertas',
      `document.querySelector('#settings-dialog')?.open === true`, 20000);
    await cdp.esperar('seção Leitores na navegação',
      `(() => { const b = document.querySelector('#settings-tabs button[data-sec="leitores"]'); return !!b && !!(b.offsetWidth || b.offsetHeight); })()`, 15000);
    await clicarSeletorFiel(cdp, '#settings-tabs button[data-sec="leitores"]');
    await cdp.esperar('seção Leitores visível',
      `(() => { const s = document.querySelector('#settings-sec-leitores'); return !!s && !s.hidden; })()`, 10000);
    await cdp.esperar('controle Dois leitores',
      `(() => { const b = document.querySelector('#cfg-layout-count-2'); return !!b && !!(b.offsetWidth || b.offsetHeight); })()`, 10000);
    await clicarSeletorFiel(cdp, '#cfg-layout-count-2');
    await cdp.esperar('chip da prévia visível',
      `(() => { const c = document.querySelector('#cfg-layout-preview-toggle'); return !!c && !!(c.offsetWidth || c.offsetHeight); })()`, 10000);
    await aguardar(800);
  },
  porte: {
    ops: [
      'activate', 'cmd', '43', 'wait', '1800',
      'click', '0.1305', '0.3086', 'wait', '1500',
      'click', '0.4241', '0.2971', 'wait', '1400',
    ],
  },
  validar(linhas, {lado, todas}) {
    const lista = Array.isArray(linhas) ? linhas : [];
    if (!lista.length) {
      throw new Error(`tela leitores (${lado}): recebido despejo sem linhas no escopo #cfg-layout; esperado editor visível`);
    }
    const textos = lista.map((l) => String(l.texto || '')).join('\n');
    const chip = lista.find((l) => l.attrs?.id === 'cfg-layout-preview-toggle');
    if (!chip) {
      throw new Error(`tela leitores (${lado}): recebido #cfg-layout sem #cfg-layout-preview-toggle; esperado o chip da prévia visível`);
    }
    if (!textos.includes('Leitores de PDF')) {
      throw new Error(`tela leitores (${lado}): recebido legenda ausente em ${JSON.stringify(textos.slice(0, 160))}; esperado a legenda "Leitores de PDF"`);
    }
    if (!textos.includes('Leitor 1') || !textos.includes('Leitor 2')) {
      throw new Error(`tela leitores (${lado}): recebido leitores ausentes em ${JSON.stringify(textos.slice(0, 160))}; esperado legendas Leitor 1 e Leitor 2`);
    }
    validarSemMarcadoresB7(todas ?? lista, 'leitores', lado);
  },
};
