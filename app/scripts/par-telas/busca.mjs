// @ts-check
/* Tela 1: diálogo de Busca de estudos (#study-search-dialog) aberto pelo
   atalho, com a consulta "teorema" e o resultado do Caderno da semente sem
   B.7 (plano-congelado + recaptura: "O que diz o teorema do valor
   intermediário?"; as anotações ficam fora desta semente: o host da fiel e o
   do porte titulam/recortam anotações em ordem diferente; ver o roteiro de
   Anotações para os cartões), filtros (Matéria/Conteúdo) e status com
   contagem. */
import {atalhoFiel, escopoId} from '../par-estrutural.mjs';
import {OPCOES_PLANO_RECAPTURA, validarCabecalho, validarSemMarcadoresB7} from './plano-apoio.mjs';

const TEXTO = 'teorema';

export default {
  id: 'busca',
  nome: 'Busca de estudos (#study-search-dialog) com resultados, filtros e status',
  estado: 'plano-congelado',
  opcoesEstado: OPCOES_PLANO_RECAPTURA,
  escopo: escopoId('study-search-dialog'),
  fiel: async ({cdp, aguardar}) => {
    await atalhoFiel(cdp, {key: 'F', code: 'KeyF', metaKey: true, shiftKey: true});
    await cdp.esperar('diálogo de busca aberto',
      `document.querySelector('#study-search-dialog')?.open === true`, 15000);
    await cdp.esperar('campo de busca focado',
      `document.activeElement?.id === 'study-search-input'`, 8000);
    await cdp.enviar('Input.insertText', {text: TEXTO}).catch(() => null);
    const valor = await cdp.avaliar(`document.querySelector('#study-search-input')?.value || ''`);
    if (valor !== TEXTO) {
      await cdp.avaliar(`(() => {
        const input = document.querySelector('#study-search-input');
        if (!input) return false;
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        setter ? setter.call(input, ${JSON.stringify(TEXTO)}) : (input.value = ${JSON.stringify(TEXTO)});
        input.dispatchEvent(new Event('input', {bubbles: true}));
        return true;
      })()`);
    }
    await cdp.esperar('resultados da busca de estudos', `(() => {
      const status = document.querySelector('#study-search-status');
      const itens = document.querySelectorAll('#study-search-results .study-search-result').length;
      return !!status && /resultado/.test(status.textContent || '') && itens > 0;
    })()`, 20000);
    await aguardar(800);
  },
  porte: {
    ops: [
      'activate', 'cmdshift', '3', 'wait', '1200',
      'typekey', TEXTO, 'wait', '1800',
    ],
  },
  validar(linhas, {lado, todas}) {
    const lista = Array.isArray(linhas) ? linhas : [];
    if (!lista.length) {
      throw new Error(`tela busca (${lado}): recebido despejo sem linhas no escopo #study-search-dialog; esperado diálogo aberto com resultados`);
    }
    const textos = lista.map((l) => String(l.texto || '')).join('\n');
    const input = lista.find((l) => l.attrs?.id === 'study-search-input');
    if (!input || input.attrs?.value !== TEXTO) {
      throw new Error(`tela busca (${lado}): recebido input ${JSON.stringify(input?.attrs?.value ?? null)}; esperado #study-search-input com ${JSON.stringify(TEXTO)}`);
    }
    if (!/resultado/.test(textos)) {
      throw new Error(`tela busca (${lado}): recebido status sem contagem (${JSON.stringify(textos.slice(0, 160))}); esperado "resultado" no status`);
    }
    if (!textos.includes('Matéria') || !textos.includes('Conteúdo')) {
      throw new Error(`tela busca (${lado}): recebido filtros ausentes em ${JSON.stringify(textos.slice(0, 160))}; esperado rótulos Matéria e Conteúdo`);
    }
    if (!textos.includes(TEXTO)) {
      throw new Error(`tela busca (${lado}): recebido resultados sem o termo ${JSON.stringify(TEXTO)}; esperado ao menos um resultado com o termo`);
    }
    if (Array.isArray(todas)) validarCabecalho(todas, 'busca', lado);
    validarSemMarcadoresB7(todas ?? lista, 'busca', lado);
  },
};
