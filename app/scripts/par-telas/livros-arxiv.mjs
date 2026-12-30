// @ts-check
/* Tela: Aba Livros → formulário Paper do arXiv na estante, com o rótulo
   "Paper do arXiv", o campo #livros-arxiv-link vazio e o placeholder inteiro
   "Link ou número, como 1706.03762" (fatia livros-placeholder-arxiv) e o
   botão Baixar, sem erro visível. Estado travado `livros-recaptura` (sem
   semente B.7). Escopo: form.livros-arxiv. */
import {
  ESTADO_LIVROS_RECAPTURA, OPCOES_LIVROS_RECAPTURA, PLACEHOLDER_ARXIV, abrirEstanteFiel,
  escopoFormArxivLivro, validarArxivLivros,
} from './livros-apoio.mjs';

export default {
  id: 'livros-arxiv',
  nome: 'Livros — formulário Paper do arXiv (placeholder completo e campo vazio)',
  estado: ESTADO_LIVROS_RECAPTURA,
  opcoesEstado: OPCOES_LIVROS_RECAPTURA,
  escopo: escopoFormArxivLivro(),
  fiel: async ({cdp, aguardar}) => {
    await abrirEstanteFiel(cdp);
    await cdp.esperar('campo do arXiv com o placeholder esperado', `(() => {
      const c = document.querySelector('#livros-arxiv-link');
      return !!c && c.placeholder === ${JSON.stringify(PLACEHOLDER_ARXIV)};
    })()`, 10000);
    await aguardar(800);
  },
  porte: {
    ops: ['activate', 'click', '0.4164', '0.0771', 'wait', '1800'],
  },
  validar(linhas, contexto) {
    validarArxivLivros(linhas, contexto);
  },
};
