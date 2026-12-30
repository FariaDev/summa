// @ts-check
/* Apoio das telas de Livros (recaptura sem semente B.7 e marcas): o estado
   travado `livros-recaptura` mora no módulo compartilhado
   (scripts/estado-travado/nucleo.mjs) e gera o livro sintético coerente
   (PDF, índice, leitura, marcas, tutor e capa) nos dois lados; aqui ficam os
   fluxos CDP da fiel, os escopos do despejo e os validadores por texto/aria/
   role. Nenhum dado real, nenhuma escrita. */
import {
  FRASES_LIVRO_RECAPTURA, SECOES_LIVRO_RECAPTURA, TITULO_LIVRO_RECAPTURA,
  indiceLivroRecaptura, leituraLivroRecaptura, marcasLivroRecaptura,
} from '../estado-travado/nucleo.mjs';
import {clicarSeletorFiel} from '../par-estrutural.mjs';

export const ESTADO_LIVROS_RECAPTURA = 'livros-recaptura';
export const OPCOES_LIVROS_RECAPTURA = Object.freeze({});
export const TITULO_LIVRO = TITULO_LIVRO_RECAPTURA;
export const TEXTO_LISTA = FRASES_LIVRO_RECAPTURA[1];
/* O despejo estrutural guarda só os primeiros 120 caracteres do texto
   próprio de cada nó (`despejarEstrutura`/`textoProprio`, `casca-real/shim-boot.mjs:7330`).
   A lista de Marcas renderiza o trecho inteiro no `<q>` (1.5.3
   `desk/src/livros/marcas-view.mjs:68-70`); o trecho semeado é a página 1
   inteira (`linhasPaginaLivroRecaptura(1).join(' ')`), cuja cauda não chega ao
   despejo. A validação exige exatamente esse início de 120 caracteres. */
export const LIMITE_TEXTO_DESPEJO = 120;
export const TEXTO_LISTA_DESPEJO = marcasLivroRecaptura().trechos[0].texto.slice(0, LIMITE_TEXTO_DESPEJO);
export const TEXTO_FORM = FRASES_LIVRO_RECAPTURA[3];
export const ROTULO_ARXIV = 'Paper do arXiv';
export const PLACEHOLDER_ARXIV = 'Link ou número, como 1706.03762';

function percentualEstante() {
  const indice = indiceLivroRecaptura();
  const leitura = leituraLivroRecaptura();
  const passos = new Map();
  for (const bloco of indice.blocos) passos.set(bloco.pagina, Math.max(passos.get(bloco.pagina) || 0, bloco.passo));
  let total = 0;
  for (const n of passos.values()) total += n;
  let lidos = leitura.leuAte.passo;
  for (const [pagina, n] of passos) if (pagina < leitura.leuAte.pagina) lidos += n;
  return new Intl.NumberFormat('pt-BR', {style: 'percent'}).format(lidos / (total || 1));
}

const INDICE_RECAPTURA = indiceLivroRecaptura();

export const DADOS_ESTANTE = Object.freeze({
  secao: `Cap. 1 · ${SECOES_LIVRO_RECAPTURA[0].titulo}`,
  percentual: percentualEstante(),
  paginas: String(INDICE_RECAPTURA.paginas),
  capitulos: String(INDICE_RECAPTURA.capitulos),
  progresso: 'Progresso de leitura',
  continuar: 'Continuar',
  caderno: '0 no Caderno',
  adicionar: 'Adicionar livro',
  baixar: 'Baixar',
});
export const TITULO_CAPITULO_LEITOR = `1 · ${SECOES_LIVRO_RECAPTURA[0].titulo}`;

/** Abre a Aba Livros na fiel e espera a estante com o livro sintético (título
 *  do índice), o botão do livro e o campo do arXiv. @param {any} cdp */
export async function abrirEstanteFiel(cdp) {
  await clicarSeletorFiel(cdp, '#livros-tab');
  await cdp.esperar('estante de Livros visível', `(() => {
    const shelf = document.querySelector('#livros-shelf');
    const grid = document.querySelector('#livros-grid');
    return !!shelf && !shelf.hidden && !!grid && !grid.hidden && !!grid.querySelector('button[data-livro-id]');
  })()`, 15000);
  await cdp.esperar('livro sintético na estante', `(() => {
    const h = document.querySelector('#livros-grid article h2');
    return !!h && (h.textContent || '').trim() === ${JSON.stringify(TITULO_LIVRO)};
  })()`, 15000);
  await cdp.esperar('formulário do arXiv na estante', `!!document.querySelector('#livros-arxiv-link')`, 10000);
  console.log('fiel: estante de Livros com o livro sintético e o campo do arXiv');
}

/** Abre o leitor do livro sintético na fiel (página 1, passo 1 lido). @param {any} cdp */
export async function abrirLeitorFiel(cdp) {
  await clicarSeletorFiel(cdp, '#livros-tab');
  await cdp.esperar('estante de Livros visível', `(() => {
    const shelf = document.querySelector('#livros-shelf');
    return !!shelf && !shelf.hidden && !!shelf.querySelector('button[data-livro-id]');
  })()`, 15000);
  await clicarSeletorFiel(cdp, '#livros-shelf button[data-livro-id]');
  await cdp.esperar('leitor de Livros aberto', `(() => {
    const leitor = document.querySelector('#livros-shelf .livros-leitor');
    return !!leitor && !!leitor.querySelector('.livros-marcas-btn');
  })()`, 15000);
  await cdp.esperar('página do livro renderizada', `(() => {
    const vista = document.querySelector('.livros-vista');
    const canvas = vista?.querySelector('canvas');
    return !!vista && !vista.hasAttribute('aria-busy') && !!canvas && canvas.width > 0;
  })()`, 30000);
  await cdp.esperar('botão Guardar trecho habilitado', `(() => {
    const b = document.querySelector('.livros-guardar');
    return !!b && b.getAttribute('aria-disabled') === 'false';
  })()`, 10000);
  console.log('fiel: leitor de Livros aberto na página 1 com passo 1 lido');
}

export function escopoMarcasLista() {
  return {
    descricao: '.livros-marcas (lista)',
    achar(linhas) {
      const btn = (Array.isArray(linhas) ? linhas : []).find((l) => l.tag === 'button'
        && /^(Des)?marcar esta página$/i.test(String(l.texto || '').trim()));
      if (!btn) {
        throw new Error('escopo .livros-marcas (lista): recebido popover sem botão "Marcar/Desmarcar esta página"; esperado lista de marcas aberta');
      }
      return String(btn.caminho).slice(0, String(btn.caminho).lastIndexOf('>'));
    },
  };
}

export function escopoMarcasForm() {
  return {
    descricao: '.livros-marcas (formulário)',
    achar(linhas) {
      const q = (Array.isArray(linhas) ? linhas : []).find((l) => l.tag === 'q'
        && String(l.texto || '').includes(TEXTO_FORM));
      if (!q) {
        throw new Error(`escopo .livros-marcas-form: recebido popover sem <q> com ${JSON.stringify(TEXTO_FORM)}; esperado formulário de trecho aberto`);
      }
      const caminho = String(q.caminho);
      const corte = caminho.lastIndexOf('>q:');
      if (corte < 0) {
        throw new Error(`escopo .livros-marcas-form: recebido caminho ${caminho}; esperado <form> ancestral de <q>`);
      }
      return caminho.slice(0, corte);
    },
  };
}

/** Escopo do leitor aberto: a section.livros-leitor (irmã da coluna do tutor). */
export function escopoLeitorLivro() {
  return {
    descricao: 'Leitor de Livros (.livros-leitor)',
    achar(linhas) {
      const lista = Array.isArray(linhas) ? linhas : [];
      const voltar = lista.find((l) => l?.attrs?.['aria-label'] === 'Voltar à estante');
      if (!voltar) {
        throw new Error('escopo .livros-leitor: recebido despejo sem botão "Voltar à estante"; esperado o leitor de Livros aberto');
      }
      let caminho = String(voltar.caminho);
      for (;;) {
        const corte = caminho.lastIndexOf('>');
        if (corte < 0) break;
        caminho = caminho.slice(0, corte);
        const pai = lista.find((l) => String(l?.caminho || '') === caminho);
        if (pai?.tag === 'section') return caminho;
      }
      throw new Error(`escopo .livros-leitor: recebido botão ${JSON.stringify(voltar.caminho)} sem <section> ancestral; esperado a section do leitor`);
    },
  };
}

/** Escopo do índice aberto: o popover role=region "Sumário" (índice.json). */
export function escopoSumarioLivro() {
  return {
    descricao: 'Sumário (.livros-pop.livros-sumario)',
    achar(linhas) {
      const lista = Array.isArray(linhas) ? linhas : [];
      const pop = lista.find((l) => l?.tag === 'div' && l?.attrs?.role === 'region'
        && l?.attrs?.['aria-label'] === 'Sumário');
      if (!pop) {
        throw new Error('escopo .livros-pop.livros-sumario: recebido despejo sem popover role=region "Sumário"; esperado o sumário do livro aberto');
      }
      return String(pop.caminho);
    },
  };
}

/** Escopo do formulário do arXiv: o <form> ancestral de #livros-arxiv-link. */
export function escopoFormArxivLivro() {
  return {
    descricao: 'Paper do arXiv (form.livros-arxiv)',
    achar(linhas) {
      const lista = Array.isArray(linhas) ? linhas : [];
      const campo = lista.find((l) => l?.attrs?.id === 'livros-arxiv-link');
      if (!campo) {
        throw new Error('escopo form.livros-arxiv: recebido despejo sem input#livros-arxiv-link; esperado o formulário Paper do arXiv na estante');
      }
      let caminho = String(campo.caminho);
      for (;;) {
        const corte = caminho.lastIndexOf('>');
        if (corte < 0) break;
        caminho = caminho.slice(0, corte);
        const pai = lista.find((l) => String(l?.caminho || '') === caminho);
        if (pai?.tag === 'form') return caminho;
      }
      throw new Error(`escopo form.livros-arxiv: recebido campo ${JSON.stringify(campo.caminho)} sem <form> ancestral; esperado o form do arXiv`);
    },
  };
}

function textosDe(lista) {
  return lista.map((l) => String(l?.texto ?? '').trim()).filter(Boolean);
}

function exigirTextos(lista, esperados, tela, lado, rotulo) {
  const textos = textosDe(lista);
  for (const esperado of esperados) {
    if (textos.includes(esperado)) continue;
    throw new Error(`tela ${tela} (${lado}): recebido ${JSON.stringify(textos.slice(0, 160))}; esperado ${rotulo} ${JSON.stringify(esperado)}`);
  }
}

function exigirAria(lista, rotulo, tela, lado) {
  const achado = lista.find((l) => l?.attrs?.['aria-label'] === rotulo);
  if (!achado) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem aria-label ${JSON.stringify(rotulo)} em ${JSON.stringify(textosDe(lista).slice(0, 120))}; esperado o elemento ${JSON.stringify(rotulo)}`);
  }
  return achado;
}

/** Recusa qualquer marcador da semente B.7 e confere o cabeçalho da semente
 *  sem B.7: gatilho só "Plano" (sem `· agora`), Caderno sem contagem/selo,
 *  sem Simulado ... B.7 nem textos do plano/revisão antigos. */
export function validarSemMarcadoresB7(todas, tela, lado) {
  if (!Array.isArray(todas)) return;
  const texto = todas.map((l) => [l?.texto, l?.attrs?.title, l?.attrs?.['aria-label'], l?.attrs?.placeholder]
    .filter((valor) => typeof valor === 'string' && valor !== '').join(' ')).join('\n');
  const proibidos = [
    {rotulo: 'gatilho do Plano com "agora"', re: /·\s*agora/},
    {rotulo: 'semente B.7', re: /B\.7/},
    {rotulo: 'nota do Plano B.7', re: /Plano sintético/},
    {rotulo: 'tarefa do Plano B.7', re: /Fazer o exercício 1\.2|Revisar limites e continuidade/},
    {rotulo: 'prova B.7', re: /Simulado sintético/},
    {rotulo: 'id semente-b7', re: /semente-b7/i},
  ];
  for (const {rotulo, re} of proibidos) {
    const achado = re.exec(texto);
    if (!achado) continue;
    throw new Error(`tela ${tela} (${lado}): recebido ${rotulo} ${JSON.stringify(achado[0])}; `
      + 'esperado estado sem semente B.7 (sem Plano · agora, Caderno 1 nem Simulado ... B.7)');
  }
  const selo = todas.find((l) => l?.attrs?.id === 'review-count');
  if (selo) {
    const valor = String(selo.texto ?? '').trim();
    if (valor !== '' && valor !== '0') {
      throw new Error(`tela ${tela} (${lado}): recebido selo do Caderno ${JSON.stringify(valor)}; esperado Caderno sem contagem (sem Caderno 1)`);
    }
  }
  const aba = todas.find((l) => l?.attrs?.id === 'review-tab');
  const rotuloAba = String(aba?.attrs?.['aria-label'] ?? aba?.attrs?.title ?? '');
  if (aba && /\d/.test(rotuloAba)) {
    throw new Error(`tela ${tela} (${lado}): recebido rotulo do Caderno ${JSON.stringify(rotuloAba)}; esperado sem contagem (Caderno 1 ausente)`);
  }
  const menu = todas.find((l) => l?.attrs?.id === 'study-plan-menu');
  if (menu) {
    const textosMenu = todas
      .filter((l) => l?.caminho === menu.caminho || String(l?.caminho || '').startsWith(`${menu.caminho}>`))
      .map((l) => String(l?.texto ?? '').trim()).filter(Boolean);
    if (!textosMenu.includes('Plano')) {
      throw new Error(`tela ${tela} (${lado}): recebido gatilho do Plano ${JSON.stringify(textosMenu.slice(0, 8))}; esperado o texto "Plano"`);
    }
    if (textosMenu.some((t) => t.includes('·'))) {
      throw new Error(`tela ${tela} (${lado}): recebido gatilho do Plano com "agora" ${JSON.stringify(textosMenu.slice(0, 8))}; esperado só "Plano" (sem Plano · agora)`);
    }
  }
}

/** Valida a estante da Aba Livros (escopo #livros-shelf, sem leitor aberto). */
export function validarEstanteLivros(linhas, contexto = {}) {
  const lista = Array.isArray(linhas) ? linhas : [];
  const lado = contexto?.lado ?? '?';
  const tela = 'livros-estante';
  if (!lista.length) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem linhas no escopo #livros-shelf; esperado a estante de Livros com o livro sintético`);
  }
  if (!lista.some((l) => l?.attrs?.id === 'livros-grid')) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem #livros-grid; esperado a grade da estante`);
  }
  const artigos = lista.filter((l) => l?.tag === 'article');
  if (artigos.length !== 1) {
    throw new Error(`tela ${tela} (${lado}): recebido ${artigos.length} article(s) na estante; esperado 1 cartão de livro`);
  }
  if (lista.some((l) => l?.attrs?.['aria-label'] === 'Voltar à estante')) {
    throw new Error(`tela ${tela} (${lado}): recebido leitor aberto ("Voltar à estante") no escopo da estante; esperado só a estante`);
  }
  if (lista.some((l) => String(l?.texto || '').includes('Nenhum livro ainda'))) {
    throw new Error(`tela ${tela} (${lado}): recebido estado vazio "Nenhum livro ainda"; esperado a estante com o livro sintético`);
  }
  const titulo = lista.find((l) => l?.tag === 'h2' && String(l?.texto || '').trim() === TITULO_LIVRO);
  if (!titulo) {
    throw new Error(`tela ${tela} (${lado}): recebido cartão sem h2 ${JSON.stringify(TITULO_LIVRO)}; esperado o título do livro sintético`);
  }
  exigirTextos(lista, [DADOS_ESTANTE.secao, DADOS_ESTANTE.percentual, 'Páginas', DADOS_ESTANTE.paginas,
    'Capítulos', DADOS_ESTANTE.capitulos, DADOS_ESTANTE.continuar, DADOS_ESTANTE.caderno,
    DADOS_ESTANTE.adicionar, ROTULO_ARXIV, DADOS_ESTANTE.baixar], tela, lado, 'a estante');
  exigirAria(lista, DADOS_ESTANTE.progresso, tela, lado);
  const campo = lista.find((l) => l?.attrs?.id === 'livros-arxiv-link');
  if (!campo) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem input#livros-arxiv-link; esperado o campo do Paper do arXiv`);
  }
  if (campo.attrs?.placeholder !== PLACEHOLDER_ARXIV) {
    throw new Error(`tela ${tela} (${lado}): recebido placeholder ${JSON.stringify(campo.attrs?.placeholder ?? null)}; esperado ${JSON.stringify(PLACEHOLDER_ARXIV)}`);
  }
  if (campo.attrs?.value !== '') {
    throw new Error(`tela ${tela} (${lado}): recebido valor ${JSON.stringify(campo.attrs?.value ?? null)} no campo arXiv; esperado campo vazio`);
  }
  validarSemMarcadoresB7(contexto?.todas, tela, lado);
}

/** Valida o leitor aberto (escopo #livros-shelf): página 1 passo 1, barra e tutor. */
export function validarLeituraLivros(linhas, contexto = {}) {
  const lista = Array.isArray(linhas) ? linhas : [];
  const lado = contexto?.lado ?? '?';
  const tela = 'livros-leitura';
  if (!lista.length) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem linhas no escopo #livros-shelf; esperado o leitor de Livros aberto`);
  }
  for (const rotulo of ['Voltar à estante', 'Página anterior', 'Próxima página', 'Diminuir o zoom',
    'Aumentar o zoom', 'Zoom em 100%. Voltar a 100%', 'Marcas', 'Mais opções do livro', 'Seções do capítulo']) {
    exigirAria(lista, rotulo, tela, lado);
  }
  const titulo = lista.find((l) => l?.tag === 'button' && String(l?.texto || '').trim() === TITULO_CAPITULO_LEITOR);
  if (!titulo || titulo.attrs?.title !== TITULO_CAPITULO_LEITOR) {
    throw new Error(`tela ${tela} (${lado}): recebido botão do capítulo ${JSON.stringify(titulo?.texto ?? null)}; esperado ${JSON.stringify(TITULO_CAPITULO_LEITOR)}`);
  }
  const numero = lista.find((l) => l?.tag === 'span' && String(l?.texto || '').trim() === 'p. 1 / 12'
    && l?.attrs?.title === 'Página 1 de 12');
  if (!numero) {
    throw new Error(`tela ${tela} (${lado}): recebido cabeçalho sem "p. 1 / 12" (título "Página 1 de 12"); esperado a página 1 do livro`);
  }
  if (!lista.some((l) => l?.tag === 'canvas')) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem canvas; esperado a página pintada do livro`);
  }
  if (!lista.some((l) => l?.attrs?.role === 'group' && l?.attrs?.['aria-label'] === 'Zoom da página')) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem grupo "Zoom da página"; esperado o controle de zoom do leitor`);
  }
  const contagem = lista.find((l) => l?.tag === 'span' && l?.attrs?.title === 'Passo 1 de 2 nesta seção');
  if (!contagem) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem a contagem "1 / 2" ("Passo 1 de 2 nesta seção"); esperado a barra de passos do leitor`);
  }
  exigirTextos(lista, ['Leitura ativa', '100%', 'Revelar', '1 / 2', 'Guardar trecho', 'Perguntar aqui'], tela, lado, 'o leitor');
  validarSemMarcadoresB7(contexto?.todas, tela, lado);
}

/** Valida o sumário aberto (índice.json): 7 seções com marcador e página. */
export function validarIndiceLivros(linhas, contexto = {}) {
  const lista = Array.isArray(linhas) ? linhas : [];
  const lado = contexto?.lado ?? '?';
  const tela = 'livros-indice';
  if (!lista.length) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem linhas no escopo .livros-pop.livros-sumario; esperado o sumário do livro aberto`);
  }
  if (!lista.some((l) => l?.tag === 'div' && l?.attrs?.role === 'region' && l?.attrs?.['aria-label'] === 'Sumário')) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem popover role=region "Sumário"; esperado o índice do livro aberto`);
  }
  const botoes = lista.filter((l) => l?.tag === 'button');
  if (botoes.length !== SECOES_LIVRO_RECAPTURA.length) {
    throw new Error(`tela ${tela} (${lado}): recebido ${botoes.length} entrada(s) no sumário; esperado ${SECOES_LIVRO_RECAPTURA.length} seções do índice`);
  }
  const esperadas = [
    ['●', SECOES_LIVRO_RECAPTURA[0].titulo, String(SECOES_LIVRO_RECAPTURA[0].pagina)],
    [SECOES_LIVRO_RECAPTURA[1].titulo, String(SECOES_LIVRO_RECAPTURA[1].pagina)],
    [SECOES_LIVRO_RECAPTURA[2].titulo, String(SECOES_LIVRO_RECAPTURA[2].pagina)],
    ['2', SECOES_LIVRO_RECAPTURA[3].titulo, String(SECOES_LIVRO_RECAPTURA[3].pagina)],
    [SECOES_LIVRO_RECAPTURA[4].titulo, String(SECOES_LIVRO_RECAPTURA[4].pagina)],
    ['3', SECOES_LIVRO_RECAPTURA[5].titulo, String(SECOES_LIVRO_RECAPTURA[5].pagina)],
    [SECOES_LIVRO_RECAPTURA[6].titulo, String(SECOES_LIVRO_RECAPTURA[6].pagina)],
  ];
  botoes.forEach((botao, i) => {
    const prefixo = `${botao.caminho}>`;
    const textos = lista
      .filter((l) => l?.tag === 'span' && String(l?.caminho || '').startsWith(prefixo))
      .map((l) => String(l?.texto ?? '').trim()).filter(Boolean);
    if (JSON.stringify(textos) !== JSON.stringify(esperadas[i])) {
      throw new Error(`tela ${tela} (${lado}): recebido entrada ${i + 1} ${JSON.stringify(textos)}; esperado ${JSON.stringify(esperadas[i])}`);
    }
  });
  if (botoes[0].attrs?.title !== 'Leu até a página 1, passo 1') {
    throw new Error(`tela ${tela} (${lado}): recebido título da primeira entrada ${JSON.stringify(botoes[0].attrs?.title ?? null)}; esperado "Leu até a página 1, passo 1"`);
  }
  validarSemMarcadoresB7(contexto?.todas, tela, lado);
}

/** Valida o formulário Paper do arXiv (escopo form.livros-arxiv). */
export function validarArxivLivros(linhas, contexto = {}) {
  const lista = Array.isArray(linhas) ? linhas : [];
  const lado = contexto?.lado ?? '?';
  const tela = 'livros-arxiv';
  if (!lista.length) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem linhas no escopo form.livros-arxiv; esperado o formulário Paper do arXiv`);
  }
  const campo = lista.find((l) => l?.attrs?.id === 'livros-arxiv-link');
  if (!campo) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem input#livros-arxiv-link; esperado o campo do Paper do arXiv`);
  }
  if (campo.attrs?.placeholder !== PLACEHOLDER_ARXIV) {
    throw new Error(`tela ${tela} (${lado}): recebido placeholder ${JSON.stringify(campo.attrs?.placeholder ?? null)}; esperado ${JSON.stringify(PLACEHOLDER_ARXIV)}`);
  }
  if (campo.attrs?.value !== '') {
    throw new Error(`tela ${tela} (${lado}): recebido valor ${JSON.stringify(campo.attrs?.value ?? null)} no campo arXiv; esperado campo vazio`);
  }
  exigirTextos(lista, [ROTULO_ARXIV, DADOS_ESTANTE.baixar], tela, lado, 'o formulário');
  const textos = textosDe(lista).join('\n');
  for (const erro of ['Não é um link do arXiv', 'Não deu para baixar o paper']) {
    if (textos.includes(erro)) {
      throw new Error(`tela ${tela} (${lado}): recebido erro visível ${JSON.stringify(erro)} no formulário; esperado o formulário sem erro`);
    }
  }
  validarSemMarcadoresB7(contexto?.todas, tela, lado);
}
