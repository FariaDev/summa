// @ts-check
/* Tela: Livros → leitor aberto na página 1 (passo 1 lido): cabeçalho com
   capítulo, p. 1 / 12, zoom 100%, Leitura ativa, Marcas e mais opções; vista
   com canvas e barra de passos (1 / 2, Revelar, Guardar trecho, Perguntar
   aqui). Estado travado `livros-recaptura` (livro sintético coerente, sem
   semente B.7). Escopo: section.livros-leitor. */
import {
  ESTADO_LIVROS_RECAPTURA, OPCOES_LIVROS_RECAPTURA, abrirLeitorFiel,
  escopoLeitorLivro, validarLeituraLivros,
} from './livros-apoio.mjs';

export default {
  id: 'livros-leitura',
  nome: 'Livros — leitor na página 1 passo 1 (cabeçalho, página e barra de passos)',
  estado: ESTADO_LIVROS_RECAPTURA,
  opcoesEstado: OPCOES_LIVROS_RECAPTURA,
  escopo: escopoLeitorLivro(),
  fiel: async ({cdp, aguardar}) => {
    await abrirLeitorFiel(cdp);
    await cdp.esperar('página 1 de 12 no cabeçalho do leitor', `(() => {
      const n = document.querySelector('.livros-numero');
      return !!n && (n.textContent || '').trim() === 'p. 1 / 12';
    })()`, 10000);
    await cdp.esperar('contagem da seção na barra', `(() => {
      const c = document.querySelector('.livros-contagem');
      return !!c && (c.textContent || '').trim() === '1 / 2';
    })()`, 10000);
    await aguardar(800);
  },
  porte: {
    ops: [
      'activate', 'click', '0.4164', '0.0771', 'wait', '1800',
      'click', '0.3018', '0.9071', 'wait', '1800',
    ],
  },
  validar(linhas, contexto) {
    validarLeituraLivros(linhas, contexto);
  },
};
