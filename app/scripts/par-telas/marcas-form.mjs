// @ts-check
/* Tela 5b: Livros → leitor → Guardar trecho → popover Marcas no formulário
   (cita o passo lido em `.livros-marcas-form q` e mostra a nota opcional).
   Estado travado `livros-recaptura` (sem semente B.7). */
import {clicarSeletorFiel} from '../par-estrutural.mjs';
import {
  ESTADO_LIVROS_RECAPTURA, OPCOES_LIVROS_RECAPTURA, TEXTO_FORM, abrirLeitorFiel,
  escopoMarcasForm, validarSemMarcadoresB7,
} from './livros-apoio.mjs';

export default {
  id: 'marcas-form',
  nome: 'Livros → popover Marcas (formulário: .livros-marcas-form q)',
  estado: ESTADO_LIVROS_RECAPTURA,
  opcoesEstado: OPCOES_LIVROS_RECAPTURA,
  escopo: escopoMarcasForm(),
  fiel: async ({cdp, aguardar}) => {
    await abrirLeitorFiel(cdp);
    await clicarSeletorFiel(cdp, '.livros-guardar');
    await cdp.esperar('formulário de trecho das Marcas', `(() => {
      const pop = document.querySelector('.livros-marcas');
      return !!pop && !pop.hidden && !!pop.querySelector('.livros-marcas-form q');
    })()`, 15000);
    await cdp.esperar('nota do trecho focada',
      `document.activeElement === document.querySelector('.livros-marcas-form textarea')`, 8000);
    await aguardar(800);
  },
  porte: {
    ops: [
      'activate', 'click', '0.4164', '0.0771', 'wait', '1800',
      'click', '0.3018', '0.9071', 'wait', '1800',
      'click', '0.5064', '0.9543', 'wait', '1400',
    ],
  },
  validar(linhas, {lado, todas}) {
    const lista = Array.isArray(linhas) ? linhas : [];
    if (!lista.length) {
      throw new Error(`tela marcas-form (${lado}): recebido despejo sem linhas no escopo .livros-marcas-form; esperado formulário de trecho aberto`);
    }
    const q = lista.find((l) => l.tag === 'q' && String(l.texto || '').includes(TEXTO_FORM));
    if (!q) {
      throw new Error(`tela marcas-form (${lado}): recebido formulário sem <q> com ${JSON.stringify(TEXTO_FORM)}; esperado o trecho citado no formulário`);
    }
    const textarea = lista.find((l) => l.tag === 'textarea');
    if (!textarea || textarea.attrs?.placeholder !== 'Nota (opcional)') {
      throw new Error(`tela marcas-form (${lado}): recebido textarea ${JSON.stringify(textarea?.attrs ?? null)}; esperado placeholder "Nota (opcional)"`);
    }
    const textos = lista.map((l) => String(l.texto || '')).join('\n');
    for (const esperado of ['Cancelar', 'Guardar']) {
      if (!textos.includes(esperado)) {
        throw new Error(`tela marcas-form (${lado}): recebido ${JSON.stringify(textos.slice(0, 160))}; esperado o botão ${JSON.stringify(esperado)}`);
      }
    }
    validarSemMarcadoresB7(todas, 'marcas-form', lado);
  },
};
