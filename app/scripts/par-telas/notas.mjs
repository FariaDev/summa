// @ts-check
/* Tela 2: diálogo de Anotações de PDF (#study-notes-dialog) com dois cartões
   (meta, ações, barra, filtros de página e material) e a composição aberta
   pela edição do primeiro cartão, com citação e observação preenchidas.
   Estado sem semente B.7: caderno-vazio + pdfNotes com os dois cartões. */
import {INSTANTE_CONGELADO_MS} from '../semente-estado-travado.mjs';
import {atalhoFiel, clicarSeletorFiel, escopoId, esperarMarcadorDeskLog} from '../par-estrutural.mjs';
import {validarSemMarcadoresB7} from './sidechat-apoio.mjs';

const QUOTE_1 = 'Trecho sintetico citado no cartao.';
const NOTE_1 = 'Observacao sintetica sobre o teorema.';
const QUOTE_2 = 'Segundo trecho sintetico da pagina dois.';
const NOTE_2 = 'Duvida sintetica sobre a derivada.';

const NOTAS_PDF = {
  'curso-b1': [
    {
      id: 'n-altura-1', kind: 'nota', quote: QUOTE_1, note: NOTE_1,
      ref: {name: 'sintetico-a.pdf', rel: 'sintetico-a.pdf', path: '', page: 1},
      createdAt: INSTANTE_CONGELADO_MS, updatedAt: INSTANTE_CONGELADO_MS,
    },
    {
      id: 'n-altura-2', kind: 'duvida', quote: QUOTE_2, note: NOTE_2,
      ref: {name: 'sintetico-b.pdf', rel: 'sintetico-b.pdf', path: '', page: 2},
      createdAt: INSTANTE_CONGELADO_MS, updatedAt: INSTANTE_CONGELADO_MS,
    },
  ],
};

export default {
  id: 'notas',
  nome: 'Anotações de PDF (#study-notes-dialog) com cartões e composição',
  estado: 'caderno-vazio',
  opcoesEstado: {pdfNotes: `${JSON.stringify(NOTAS_PDF)}\n`},
  escopo: escopoId('study-notes-dialog'),
  fiel: async ({cdp, aguardar}) => {
    await atalhoFiel(cdp, {key: 'N', code: 'KeyN', metaKey: true, shiftKey: true});
    await cdp.esperar('diálogo de anotações aberto',
      `document.querySelector('#study-notes-dialog')?.open === true`, 15000);
    await cdp.esperar('dois cartões de anotação',
      `document.querySelectorAll('#study-notes-list .study-note-card').length === 2`, 15000);
    await cdp.esperar('foco em Nova anotação',
      `document.activeElement?.id === 'study-note-new'`, 8000);
    await clicarSeletorFiel(cdp, '#study-notes-list .study-note-edit');
    await cdp.esperar('composição aberta com a citação do cartão', `(() => {
      const compose = document.querySelector('.study-notes-compose');
      const quote = document.querySelector('#study-note-quote');
      const note = document.querySelector('#study-note-note');
      return !!compose && !compose.hidden && !!quote && !quote.hidden && (quote.value || '').includes(${JSON.stringify(QUOTE_1)})
        && !!note && (note.value || '').includes(${JSON.stringify(NOTE_1)});
    })()`, 10000);
    await aguardar(800);
  },
  porte: {
    /* O boot do porte (midiaHistorico, emitido no boot; courseLibrary/badge
       só saem depois de ativar/focar o app) termina antes do gesto; o diálogo
       abre pelo ⌘⇧N (`desk/src/pdf/pdf-notes.mjs:537-544`) e o cartão é
       editado por clique real no primeiro "Editar" (`:201`), o mesmo
       `editItem` da fiel. Medido no diálogo sem composição (1100×700, barra
       32 px): "Editar" em [667,307,46,24] → centro (690,319) da viewport →
       (690,351) da janela → 0.6273, 0.5014. */
    antes: async ({casca}) => {
      await esperarMarcadorDeskLog({casca, padrao: /desk\.midiaHistorico/, rotulo: 'boot do porte (midiaHistorico)'});
    },
    ops: [
      'activate', 'cmdshift', '45', 'wait', '2000',
      'activate', 'click', '0.6273', '0.5014', 'wait', '1600',
    ],
  },
  validar(linhas, {lado, todas}) {
    const lista = Array.isArray(linhas) ? linhas : [];
    if (!lista.length) {
      throw new Error(`tela notas (${lado}): recebido despejo sem linhas no escopo #study-notes-dialog; esperado diálogo aberto com cartões e composição`);
    }
    const textos = lista.map((l) => String(l.texto || '')).join('\n');
    const quote = lista.find((l) => l.attrs?.id === 'study-note-quote');
    if (!quote || !String(quote.attrs?.value || '').includes(QUOTE_1)) {
      throw new Error(`tela notas (${lado}): recebido citação ${JSON.stringify(quote?.attrs?.value ?? null)}; esperado #study-note-quote visível com ${JSON.stringify(QUOTE_1)}`);
    }
    const note = lista.find((l) => l.attrs?.id === 'study-note-note');
    if (!note || !String(note.attrs?.value || '').includes(NOTE_1)) {
      throw new Error(`tela notas (${lado}): recebido observação ${JSON.stringify(note?.attrs?.value ?? null)}; esperado #study-note-note com ${JSON.stringify(NOTE_1)}`);
    }
    for (const id of ['study-notes-status', 'study-notes-list', 'study-note-compose-title', 'study-note-kind', 'study-note-page', 'study-note-cancel-edit', 'study-note-save']) {
      if (!lista.some((l) => l.attrs?.id === id)) {
        throw new Error(`tela notas (${lado}): recebido diálogo sem #${id}; esperado a barra, a lista e a composição montadas`);
      }
    }
    const textosLimpos = lista.map((l) => String(l.texto || '').trim());
    for (const texto of [QUOTE_2, NOTE_2, 'Observação', 'Dúvida', 'p. 1', 'p. 2', 'sintetico-a.pdf', 'sintetico-b.pdf',
      'Editando uma anotação — salve ou cancele.', 'Página', 'Material', 'Editar', 'Remover', 'Editar a anotação', 'Cancelar', 'Salvar anotação']) {
      if (!textos.includes(texto) && !textosLimpos.includes(texto)) {
        throw new Error(`tela notas (${lado}): recebido ${JSON.stringify(textos.slice(0, 160))}; esperado o texto ${JSON.stringify(texto)} no diálogo`);
      }
    }
    validarSemMarcadoresB7(todas ?? lista, 'notas', lado);
  },
};
