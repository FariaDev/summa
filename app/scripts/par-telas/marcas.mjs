// @ts-check
/* Tela 5a: Livros → leitor → popover Marcas na lista (páginas e trechos com
   nota; cobre `.livros-marcas-ir q`). Estado travado `livros-recaptura`
   (sem semente B.7), com o livro sintético coerente gerado pelo módulo. */
import {clicarSeletorFiel} from '../par-estrutural.mjs';
import {
  ESTADO_LIVROS_RECAPTURA, OPCOES_LIVROS_RECAPTURA, TEXTO_LISTA, TEXTO_LISTA_DESPEJO, abrirLeitorFiel,
  escopoMarcasLista, validarSemMarcadoresB7,
} from './livros-apoio.mjs';

export default {
  id: 'marcas',
  nome: 'Livros → popover Marcas (lista: .livros-marcas-ir q)',
  estado: ESTADO_LIVROS_RECAPTURA,
  opcoesEstado: OPCOES_LIVROS_RECAPTURA,
  escopo: escopoMarcasLista(),
  fiel: async ({cdp, aguardar}) => {
    await abrirLeitorFiel(cdp);
    await clicarSeletorFiel(cdp, '.livros-marcas-btn');
    await cdp.esperar('popover Marcas com a lista', `(() => {
      const pop = document.querySelector('.livros-marcas');
      return !!pop && !pop.hidden && !!pop.querySelector('.livros-marcas-ir q');
    })()`, 15000);
    await aguardar(800);
  },
  porte: {
    ops: [
      'activate', 'click', '0.4164', '0.0771', 'wait', '1800',
      'click', '0.3018', '0.9071', 'wait', '1800',
      'click', '0.6273', '0.1400', 'wait', '1200',
    ],
  },
  validar(linhas, {lado, todas}) {
    const lista = Array.isArray(linhas) ? linhas : [];
    if (!lista.length) {
      throw new Error(`tela marcas (${lado}): recebido despejo sem linhas no escopo .livros-marcas; esperado popover de marcas aberto`);
    }
    const q = lista.find((l) => l.tag === 'q' && String(l.texto || '') === TEXTO_LISTA_DESPEJO);
    if (!q) {
      throw new Error(`tela marcas (${lado}): recebido popover sem <q> com o início ${JSON.stringify(TEXTO_LISTA_DESPEJO)}; esperado o trecho guardado na lista (contém ${JSON.stringify(TEXTO_LISTA)} no DOM; despejo limitado a 120 caracteres)`);
    }
    const textos = lista.map((l) => String(l.texto || '')).join('\n');
    for (const esperado of ['Páginas', 'Trechos', 'Rever antes da prova', 'p. 1']) {
      if (!textos.includes(esperado)) {
        throw new Error(`tela marcas (${lado}): recebido ${JSON.stringify(textos.slice(0, 160))}; esperado o texto ${JSON.stringify(esperado)} na lista de marcas`);
      }
    }
    validarSemMarcadoresB7(todas, 'marcas', lado);
  },
};
