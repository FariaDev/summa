/* Parte pura da varredura de captura da #549: a lista de telas da issue, o
   produto telas × temas × larguras, os nomes `<tela>-<tema>-<largura>.png` e o
   índice local. O script que abre o Electron fica em `captura-consistencia.mts`;
   esta parte roda sem app e é a que o teste cobre.

   As capturas não são publicadas: o script grava num diretório local pedido no
   `--out` (o padrão é `desk/.runtime/captura-consistencia/`). */

/** Tema como aparece no nome do arquivo, no vocabulário do índice. */
export type Tema = 'claro' | 'escuro';
/** Largura da janela em px. A altura acompanha o padrão dos testes (650 e 900). */
export type Largura = 900 | 1400;

export type Tela = {
  /** Prefixo do arquivo: minúsculas, números e hífen. */
  id: string;
  /** Nome curto para o índice. */
  titulo: string;
  /** Como o script chega nesta tela, no gesto da pessoa. */
  comoChegou: string;
};

export type CapturaPlanejada = {
  tela: Tela;
  tema: Tema;
  largura: Largura;
  arquivo: string;
};

export type TelaCapturada = {
  tela: Tela;
  arquivos: string[];
  /** Controles vistos fora do chat; o índice só lista, não julga. */
  controles: string[];
};

export type NaoCapturada = {
  id: string;
  motivo: string;
};

export type IndiceEntrada = {
  tela: Tela;
  arquivos: string[];
  controles: string[];
};

export const TEMAS: readonly Tema[] = ['claro', 'escuro'];
export const LARGURAS: readonly Largura[] = [900, 1400];

/** A lista da #549: Livre, matéria, os cinco estados do Livros, Plano, Quadro,
    as seis seções de Configurações, chat lateral, os dois avisos de limite, os
    dois diálogos e a primeira abertura. */
export const TELAS: readonly Tela[] = [
  {id: 'livre', titulo: 'Livre', comoChegou: 'aba Livre vazia, sem matéria'},
  {id: 'materia', titulo: 'Matéria', comoChegou: 'matéria Cálculo I com uma resposta do tutor'},
  {id: 'livros-biblioteca', titulo: 'Livros: biblioteca', comoChegou: 'aba Livros com um livro sintético na estante'},
  {id: 'livros-leitor', titulo: 'Livros: leitor', comoChegou: 'livro sintético aberto na página 2'},
  {id: 'livros-tutor', titulo: 'Livros: tutor', comoChegou: 'pergunta respondida no tutor do livro'},
  {id: 'livros-quiz', titulo: 'Livros: quiz', comoChegou: 'fim da seção 1; cartão do quiz aberto'},
  {id: 'livros-prova', titulo: 'Livros: prova', comoChegou: 'menu do livro → Prova do capítulo'},
  {id: 'plano', titulo: 'Plano', comoChegou: 'gatilho Plano da barra de cima'},
  {id: 'quadro', titulo: 'Quadro', comoChegou: 'peça criada pelo MCP falso na sessão Livre'},
  {id: 'configuracoes-materias', titulo: 'Configurações: Matérias', comoChegou: 'Ctrl+, → seção Matérias'},
  {id: 'configuracoes-leitores', titulo: 'Configurações: Leitores', comoChegou: 'Ctrl+, → seção Leitores'},
  {id: 'configuracoes-abas', titulo: 'Configurações: Abas', comoChegou: 'Ctrl+, → seção Abas'},
  {id: 'configuracoes-mesa', titulo: 'Configurações: Recursos da mesa', comoChegou: 'Ctrl+, → seção Recursos da mesa'},
  {id: 'configuracoes-avisos', titulo: 'Configurações: Aparência e avisos', comoChegou: 'Ctrl+, → seção Aparência e avisos'},
  {id: 'configuracoes-pastas', titulo: 'Configurações: Pastas e programas', comoChegou: 'Ctrl+, → seção Pastas e programas'},
  {id: 'chat-lateral', titulo: 'Chat lateral', comoChegou: 'botão Chat lateral no cabeçalho do tutor'},
  {id: 'aviso-limite', titulo: 'Aviso de limite', comoChegou: 'turno do modelo grátis recusado (free-limit)'},
  {id: 'aviso-limite-lateral', titulo: 'Aviso de limite no lateral', comoChegou: 'chat lateral com a chave do grátis; aviso com o seletor'},
  {id: 'dialogo-cartao-revisao', titulo: 'Diálogo: cartão de revisão', comoChegou: 'propor_revisao do MCP falso no chat da matéria'},
  {id: 'dialogo-adicionar-pdf', titulo: 'Diálogo: adicionar PDF', comoChegou: 'Livre → Mais opções → Adicionar à matéria'},
  {id: 'primeira-abertura', titulo: 'Primeira abertura', comoChegou: 'runtime sem matérias; boas-vindas da primeira abertura'},
];

const ID_DE_TELA = /^[a-z][a-z0-9-]*$/;

/**
 * Nome do arquivo de uma captura: `<tela>-<tema>-<largura>.png`.
 * Reprova tela/tema/largura fora do vocabulário em vez de gravar um nome torto.
 * @param tela id da tela (o prefixo do arquivo)
 * @param tema `claro` ou `escuro`
 * @param largura `900` ou `1400`
 * @returns o nome do PNG
 * @example nomeDaCaptura('livros-quiz', 'escuro', 1400) // 'livros-quiz-escuro-1400.png'
 */
export function nomeDaCaptura(tela: string, tema: Tema, largura: Largura): string {
  const id = String(tela ?? '').trim();
  if (!ID_DE_TELA.test(id)) {
    throw new Error(`tela inválida: "${tela}". Formato esperado: minúsculas, números e hífen (ex.: livros-quiz).`);
  }
  if (tema !== 'claro' && tema !== 'escuro') {
    throw new Error(`tema inválido: "${tema}". Formato esperado: claro ou escuro.`);
  }
  if (largura !== 900 && largura !== 1400) {
    throw new Error(`largura inválida: "${largura}". Formato esperado: 900 ou 1400.`);
  }
  return `${id}-${tema}-${largura}.png`;
}

/**
 * O produto telas × temas × larguras, na ordem em que o script captura.
 * @param telas telas a capturar (padrão: a lista da issue)
 * @returns uma entrada por arquivo, sem repetição
 * @example planoDeCaptura([TELAS[0]]).length // 4
 */
export function planoDeCaptura(telas: readonly Tela[] = TELAS): CapturaPlanejada[] {
  return telas.flatMap((tela) =>
    LARGURAS.flatMap((largura) =>
      TEMAS.map((tema) => ({tela, tema, largura, arquivo: nomeDaCaptura(tela.id, tema, largura)})),
    ),
  );
}

function celula(texto: string): string {
  return String(texto ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function listaDeArquivos(arquivos: readonly string[]): string {
  if (!arquivos.length) return '—';
  return arquivos.map((arquivo) => `[${celula(arquivo)}](${encodeURI(arquivo)})`).join('<br>');
}

function listaDeControles(controles: readonly string[]): string {
  if (!controles.length) return '—';
  return controles.map((controle) => celula(controle)).join('<br>');
}

/**
 * Índice local da varredura: tela, arquivos, como chegou e os controles que não
 * são do chat. Só lista; o julgamento é do orquestrador, na issue.
 * @param entradas telas capturadas
 * @param naoCapturadas telas que não deram para alcançar, com o motivo
 * @returns o conteúdo de `indice.md`
 * @example indiceMarkdown([{tela: TELAS[0], arquivos: ['livre-claro-900.png'], controles: []}])
 */
export function indiceMarkdown(entradas: readonly IndiceEntrada[], naoCapturadas: readonly NaoCapturada[] = []): string {
  const ordem = new Map(TELAS.map((tela, indice) => [tela.id, indice]));
  const ordenadas = [...entradas].sort((a, b) => (ordem.get(a.tela.id) ?? 999) - (ordem.get(b.tela.id) ?? 999));
  const linhas = [
    '# Varredura de captura da #549',
    '',
    'Capturas locais, não publicadas. Claro e escuro; 900 e 1400 px de largura (a altura segue a tela, 650 e 900 px quando couber).',
    '',
    '| Tela | Arquivos | Como chegou | Controles visíveis fora do chat |',
    '|---|---|---|---|',
    ...ordenadas.map((entrada) => `| ${celula(entrada.tela.id)} | ${listaDeArquivos(entrada.arquivos)} | ${celula(entrada.tela.comoChegou)} | ${listaDeControles(entrada.controles)} |`),
    '',
    '## Não capturadas',
    '',
  ];
  if (!naoCapturadas.length) {
    linhas.push('Nenhuma tela ficou de fora nesta rodada.');
  } else {
    linhas.push('| Tela | Motivo |', '|---|---|');
    for (const item of naoCapturadas) linhas.push(`| ${celula(item.id)} | ${celula(item.motivo)} |`);
  }
  linhas.push('');
  return linhas.join('\n');
}

export type ArgumentosCaptura = {
  out: string;
  help: boolean;
};

/**
 * Argumentos do script: `--out <pasta>` e `--help`. O resto é ignorado para o
 * `--` do npm passar sem virar argumento.
 * @param argv argumentos depois do nome do script
 * @returns a pasta pedida (vazia = padrão do script) e se pediu ajuda
 * @example parseCapturaArgs(['--', '--out', '/tmp/549']).out // '/tmp/549'
 */
export function parseCapturaArgs(argv: string[]): ArgumentosCaptura {
  const args = (argv ?? []).filter((arg) => arg !== '--');
  const indice = args.indexOf('--out');
  const out = indice >= 0 ? String(args[indice + 1] ?? '').trim() : '';
  return {out, help: args.includes('--help') || args.includes('-h')};
}

export type CenaDoPlano = {
  runtime: string;
  curso: string;
  apostila: string;
  session: string;
};

/**
 * O `desk.json` da cena principal da varredura: a matéria Cálculo I aberta na
 * apostila sintética, com o Plano semeado (duas tarefas, anotações e uma
 * prova). O plano mora nos DOIS espelhos que o persist do app grava — o de
 * cima (`studyPlan`), que o boot lê, e o de `courseStates.calc` — porque a
 * primeira troca de matéria persiste o estado vivo por cima do espelho por
 * matéria; sem o de cima, a semente era apagada antes do popover abrir.
 * @param cena runtime, pasta da matéria, apostila e sessão semeados
 * @returns o objeto do `desk.json` da cena
 * @example deskJsonDaCena({runtime: '/tmp/r', curso: '/tmp/r/c', apostila: '/tmp/r/c/a.pdf', session: '/tmp/r/s.jsonl'}).studyPlan.tasks.length // 2
 */
export function deskJsonDaCena({apostila, session}: CenaDoPlano) {
  const studyPlan = {
    tasks: [
      {id: 't1', text: 'Revisar limites', done: false, pdf: '', page: 0},
      {id: 't2', text: 'Lista 3', done: true, pdf: '', page: 0},
    ],
    notes: 'Anotações de captura.',
    exams: [{id: 'e1', name: 'Prova de Cálculo', date: '2099-08-21'}],
    examDismissedOn: '',
  };
  return {
    courseId: 'calc',
    theme: 'light',
    session,
    studyPlan,
    courseStates: {
      calc: {
        session,
        sessions: [{path: session, started: Date.now()}],
        pdfs: [{path: apostila, page: 1, zoom: 1}],
        study: {title: '', xopp: ''},
        studyPlan,
      },
    },
  };
}
