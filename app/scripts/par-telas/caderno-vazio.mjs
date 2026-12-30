// @ts-check
/* Tela: Caderno de revisão aberto no estado vazio puro (sem revisão, notas
   nem plano) — recaptura sem semente B.7 do item 9. Estado `caderno-vazio`:
   plano sem tarefas/notas/provas, sem review.json/review-schedule.json, sem
   study-stats.json e pdf-notes.json vazio; a barra mostra "Caderno de
   revisão", a matéria, Revisão 0 / Notas 0 e "Fechar o Caderno", e o quadro
   mostra o bloco vazio ("Nada guardado ainda" + corpo). Escopo: #references. */
import {clicarSeletorFiel, escopoId} from '../par-estrutural.mjs';
import {validarSemMarcadoresB7} from './sidechat-apoio.mjs';

const VAZIO_TITULO = 'Nada guardado ainda';
const VAZIO_CORPO = 'Quando o tutor der uma boa resposta, clique no marcador dela para revisar.';

/** @param {any[]} linhas @param {any} [contexto] */
export function validarCadernoVazio(linhas, contexto = {}) {
  const lista = Array.isArray(linhas) ? linhas : [];
  const lado = contexto?.lado ?? '?';
  if (!lista.length) {
    throw new Error(`tela caderno-vazio (${lado}): recebido despejo sem linhas no escopo #references; esperado Caderno aberto no estado vazio puro`);
  }
  const porId = (id) => lista.find((linha) => linha?.attrs?.id === id);
  for (const [id, rotulo] of [['review-bar', 'barra #review-bar'], ['review-view', 'quadro #review-view']]) {
    if (!porId(id)) {
      throw new Error(`tela caderno-vazio (${lado}): recebido despejo sem ${rotulo}; esperado o Caderno aberto`);
    }
  }
  const textos = lista.map((linha) => String(linha?.texto || '').trim()).filter(Boolean);
  const todo = textos.join('\n');
  for (const esperado of ['Caderno de revisão', 'Estudo (B.1)', 'Fechar o Caderno', 'Revisão', 'Notas', VAZIO_TITULO, VAZIO_CORPO]) {
    if (!todo.includes(esperado)) {
      throw new Error(`tela caderno-vazio (${lado}): recebido ${JSON.stringify(todo.slice(0, 160))}; esperado o texto ${JSON.stringify(esperado)} no Caderno`);
    }
  }
  const fechar = lista.find((linha) => linha?.tag === 'button' && (linha?.attrs?.['aria-label'] === 'Fechar o Caderno' || linha?.attrs?.title === 'Fechar o Caderno'));
  if (!fechar) {
    throw new Error(`tela caderno-vazio (${lado}): recebido botão fechar sem aria-label/title "Fechar o Caderno"; esperado o botão do cabeçalho do Caderno`);
  }
  const zeros = textos.filter((texto) => texto === '0').length;
  if (zeros < 2) {
    throw new Error(`tela caderno-vazio (${lado}): recebido ${zeros} contagem(ns) "0"; esperado as contagens de Revisão e Notas zeradas`);
  }
  for (const [id, rotulo] of [['review-today', 'cartão de hoje'], ['review-list', 'lista Todos os itens'], ['notebook-notes', 'vista de notas']]) {
    if (porId(id)) {
      throw new Error(`tela caderno-vazio (${lado}): recebido ${rotulo} (#${id}); esperado estado vazio puro sem itens nem notas`);
    }
  }
  for (const proibido of ['Todos os itens', 'Nada para hoje', 'Para hoje', 'Vence hoje', 'Próximos']) {
    if (todo.includes(proibido)) {
      throw new Error(`tela caderno-vazio (${lado}): recebido ${JSON.stringify(proibido)}; esperado estado vazio puro do Caderno`);
    }
  }
  validarSemMarcadoresB7(contexto?.todas ?? lista, 'caderno-vazio', lado);
}

export default {
  id: 'caderno-vazio',
  nome: 'Caderno de revisão no estado vazio puro (sem revisão, notas e plano)',
  estado: 'caderno-vazio',
  opcoesEstado: {},
  escopo: escopoId('references'),
  fiel: async ({cdp, aguardar}) => {
    await cdp.esperar('aba Caderno visível', `(() => {
      const b = document.querySelector('#review-tab');
      return !!b && !!(b.offsetWidth || b.offsetHeight);
    })()`, 30000);
    await clicarSeletorFiel(cdp, '#review-tab');
    await cdp.esperar('Caderno aberto no estado vazio puro', `(() => {
      const v = document.querySelector('#review-view');
      const b = document.querySelector('#review-bar');
      if (!v || v.hidden || !b || b.hidden) return false;
      const barra = b.textContent || '';
      const quadro = v.textContent || '';
      const contagens = [...b.querySelectorAll('.notebook-count')].map((el) => (el.textContent || '').trim());
      return barra.includes('Caderno de revisão')
        && barra.includes(${JSON.stringify('Estudo (B.1)')})
        && barra.includes('Fechar o Caderno')
        && !barra.includes('itens')
        && contagens.length === 2 && contagens.every((valor) => valor === '0')
        && quadro.includes(${JSON.stringify(VAZIO_TITULO)})
        && quadro.includes(${JSON.stringify(VAZIO_CORPO)})
        && !v.querySelector('#review-today') && !v.querySelector('#review-list');
    })()`, 30000);
    await aguardar(800);
  },
  porte: {
    /* Clique real na aba Caderno: fração medida em janela 1100×700 no roteiro
       provar-tauri-b7/caderno-anotacoes (0.243, 0.075). Se o WebKit medir
       outra aba, ajustar só porte.ops. */
    ops: [
      'activate', 'click', '0.243', '0.075', 'wait', '2000',
    ],
  },
  validar: validarCadernoVazio,
};
