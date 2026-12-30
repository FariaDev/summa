// @ts-check
/* B.11 capturas-followup: os pares visuais pendentes de R1 (diálogo
   "Fim do dia"), R11 (cartão "Guardar") e R8 (imagem do histórico)
   ganham sondas do porte sob a env SUMMA_NATIVO_LADO_PROVA. Este teste
   prova a fiação fechada: o Rust aceita os quatro modos, o shim
   despacha cada um para a sua sonda sob a guarda sintética e o
   artefato gerado carrega as sondas. Em produção (sem a env) nada
   roda — o despacho só existe dentro do bloco da sonda inerte. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {criarMetodosCartaoAtividades} from '../casca-real/cartao-atividades-shim.mjs';
import {modoDeProvaAceito} from './apoio-modos-prova.mjs';

const shim = fs.readFileSync(new URL('../casca-real/shim-boot.mjs', import.meta.url), 'utf8');

test('followpar: lado_prova_de aceita fimpar/histpar/notaguard/notapar', () => {
  for (const modo of ['fimpar', 'histpar', 'notaguard', 'notapar']) {
    assert.ok(modoDeProvaAceito(modo), `os quatro modos entram na allowlist fechada do Rust: falta ${modo}`);
  }
});

test('followpar: o dispatch do shim chama as três sondas sob a guarda sintética', () => {
  assert.match(shim, /modo === 'fimpar'.*sondarProvaFimPar/s, 'fimpar despacha a sonda do diálogo');
  assert.match(shim, /modo === 'histpar'.*sondarProvaHistPar/s, 'histpar despacha a sonda do histórico');
  assert.match(shim, /modo === 'notaguard'.*sondarProvaNotaPar\(true\)/s, 'notaguard despacha clicando Guardar');
  assert.match(shim, /modo === 'notapar'.*sondarProvaNotaPar\(false\)/s, 'notapar despacha só esperando o pendente');
  assert.match(shim, /guardaSinteticaSonda/, 'as sondas compartilham a guarda da matéria sintética');
  assert.match(shim, /Estudo \(B\.1\)/, 'a guarda exige a matéria sintética visível');
});

test('followpar: as sondas clicam só elementos reais do renderer', () => {
  assert.match(shim, /#chat-more-pop button/, 'fimpar acha o item real do menu Mais opções');
  assert.match(shim, /#end-day-dialog/, 'fimpar espera o diálogo real aberto');
  assert.match(shim, /\.note-card \.note-save/, 'notapar/notaguard esperam e clicam o botão real Guardar');
  assert.match(shim, /history-media\[data-history-media-id\]/, 'histpar espera o marcador real do histórico');
  assert.match(shim, /naturalWidth > 0/, 'histpar só declara ok com a imagem pintada de verdade');
});

/* Regressão do par R11: a fábrica nascia na semente do boot com o
   fallback vazio (`nucleos={}`) e guardava esse objeto para sempre —
   `cartaoValido` estourava em `nucleos.tutornotes.maxTitle` e o cartão
   pendente nunca pintava no porte. Os núcleos passam a resolver
   preguiçosamente (mesmo padrão dos ajudantes, fatia 12). */
test('followpar: fábrica nascida com nucleos vazio resolve os núcleos publicados depois', async () => {
  const bucket = createHash('sha256').update('summa-nativo-b3').digest('hex').slice(0, 40);
  const cartaoBruto = {
    schemaVersion: 1, session: 'summa-nativo-b3',
    id: 'card-11111111-2222-3333-4444-555555555555', kind: 'note',
    title: 'Nota sintética da captura', content: 'Conteúdo sintético da nota de captura.',
    state: {$: 'NoteStatus.Pending'}, createdAt: 1700000000000,
  };
  const invoke = async (comando) => {
    if (comando === 'casca_estudo_ler') return JSON.stringify({sessions: {[bucket]: {session: 'summa-nativo-b3', cards: [cartaoBruto]}}});
    throw new Error(`comando inesperado: ${comando}`);
  };
  const nucleosVazio = {};
  const metodos = criarMetodosCartaoAtividades({
    invoke, nucleos: nucleosVazio, ajudantes: {},
    sessaoAtual: () => ({sessionId: 'summa-nativo-b3'}),
    cursoAtual: () => null,
    enviarTextoTutor: async () => undefined,
    gravarNotaCurso: async () => ({title: '', rel: '', path: ''}),
    temaAtual: () => 'claro',
  }).metodos;
  const anterior = globalThis.__summaB7;
  globalThis.__summaB7 = {
    nucleos: {
      tutornotes: {maxTitle: () => 120, maxContent: () => 10000},
      quizcard: {newCard: () => ({})},
      notesuggestion: {newSuggestion: () => ({})},
    },
    ajudantes: {publicCard: (cartao) => cartao},
  };
  try {
    const lista = await metodos.cardList();
    assert.equal(lista.length, 1, 'o cartão pendente semeado aparece apesar do nascimento com nucleos vazio');
    assert.equal(lista[0].kind, 'note');
  } finally {
    if (anterior === undefined) delete globalThis.__summaB7;
    else globalThis.__summaB7 = anterior;
  }
});

test('followpar: o artefato gerado carrega as sondas', () => {
  const cascaHtml = fs.readFileSync(new URL('../casca.html', import.meta.url), 'utf8');
  assert.match(cascaHtml, /sondaFimPar/, 'bloco embutido carrega a sonda do Fim do dia');
  assert.match(cascaHtml, /sondaNotaPar/, 'bloco embutido carrega a sonda do cartão');
  assert.match(cascaHtml, /sondaHistPar/, 'bloco embutido carrega a sonda do histórico');
});
