// @ts-check
/* Tela: Aba Livros — estante com o livro sintético coerente da recaptura sem
   semente B.7 (1 cartão, progresso 1/26 = 4%, "Cap. 1 · Capítulo 1 — Funções",
   Páginas 12/Capítulos 3, Continuar, 0 no Caderno) e o cartão Adicionar livro
   com o formulário Paper do arXiv (placeholder completo). Estado travado
   `livros-recaptura`. Escopo: #livros-shelf. */
import {escopoId} from '../par-estrutural.mjs';
import {
  ESTADO_LIVROS_RECAPTURA, OPCOES_LIVROS_RECAPTURA, abrirEstanteFiel, validarEstanteLivros,
} from './livros-apoio.mjs';

export default {
  id: 'livros-estante',
  nome: 'Livros — estante (Aba Livros com o livro sintético e o cartão do arXiv)',
  estado: ESTADO_LIVROS_RECAPTURA,
  opcoesEstado: OPCOES_LIVROS_RECAPTURA,
  escopo: escopoId('livros-shelf'),
  fiel: async ({cdp, aguardar}) => {
    await abrirEstanteFiel(cdp);
    await aguardar(800);
  },
  porte: {
    ops: ['activate', 'click', '0.4164', '0.0771', 'wait', '1800'],
  },
  validar(linhas, contexto) {
    validarEstanteLivros(linhas, contexto);
  },
};
