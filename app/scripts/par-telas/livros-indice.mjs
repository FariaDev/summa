// @ts-check
/* Tela: Livros → leitor → Sumário (o índice.json do livro): 7 seções com
   marcador de capítulo (2 e 3), título e página, a primeira com ● e o
   título "Leu até a página 1, passo 1". Estado travado `livros-recaptura`
   (sem semente B.7). Escopo: popover role=region "Sumário". */
import {clicarSeletorFiel} from '../par-estrutural.mjs';
import {
  ESTADO_LIVROS_RECAPTURA, OPCOES_LIVROS_RECAPTURA, abrirLeitorFiel,
  escopoSumarioLivro, validarIndiceLivros,
} from './livros-apoio.mjs';

export default {
  id: 'livros-indice',
  nome: 'Livros — leitor → Sumário (índice do livro: seções, marcadores e páginas)',
  estado: ESTADO_LIVROS_RECAPTURA,
  opcoesEstado: OPCOES_LIVROS_RECAPTURA,
  escopo: escopoSumarioLivro(),
  fiel: async ({cdp, aguardar}) => {
    await abrirLeitorFiel(cdp);
    await clicarSeletorFiel(cdp, '.livros-titulo-livro');
    await cdp.esperar('sumário do livro aberto', `(() => {
      const pop = document.querySelector('.livros-sumario');
      return !!pop && !pop.hidden && pop.querySelectorAll('button').length === 7;
    })()`, 10000);
    await aguardar(800);
  },
  porte: {
    ops: [
      'activate', 'click', '0.4164', '0.0771', 'wait', '1800',
      'click', '0.3018', '0.9071', 'wait', '1800',
      'click', '0.1209', '0.1400', 'wait', '1200',
    ],
  },
  validar(linhas, contexto) {
    validarIndiceLivros(linhas, contexto);
  },
};
