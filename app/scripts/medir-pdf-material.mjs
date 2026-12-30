// @ts-check
/* Medidor do PDF do material (fatia pdf-escala): lê o PDF DE VERDADE
   com `pdftotext -bbox-layout` (poppler) e mede, por folha: último
   parágrafo numerado, título sozinho no pé, posição x de início,
   largura útil do texto e passo vertical de parágrafos por número
   de linhas; e no documento: marcadores faltando ou duplicados.
   Uso: node scripts/medir-pdf-material.mjs <pdf> [--ref <referencia.json>]
   Sem --ref imprime a medição JSON; com --ref falha (exit 1) com as
   violações nomeadas. As funções puras são testadas em
   tests/medir-pdf-material.test.mjs. */
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

/** @typedef {{texto: string, xMin: number, yMin: number, xMax: number, yMax: number}} PalavraPdf */
/** @typedef {{pagina: number, largura: number, altura: number, palavras: PalavraPdf[]}} PaginaPdf */
/** @typedef {{numero: number, pagina: number, linhas: number, topo: number, inicioX: number, fimXSemUltimaLinha: number | null, pitchInterno: number | null}} ParagrafoNumerado */

const MARCADOR = /^\((\d{1,3})\)$/;
const TITULO_PARTE = /^Parte \d+$/;
/* Níveis REAIS do HTML impresso: `prepareMaterialMarkdown` desloca todo
   heading Markdown em +1 (`# ...` vira <h2>, `## Parte N` vira <h3>) e o
   título do campo é o único <h1> ("Aula de óptica"). O medidor sempre
   reporta os três; `h1Titulo` ainda não tem baseline numérica versionada
   (ver titulosPendentes em scripts/pdf-escala-referencia.json) — medir no
   runner Linux e na fiel, sem inventar/extrapolar número. O `## Calibração
   de linhas` também é <h3> impresso, mas fica fora da caixa (como no antigo
   h2Parte) para preservar a baseline medida de "Parte N". */
const TITULO_MATERIA = 'Aula de óptica';
const TIPOS_TITULO = ['h1Titulo', 'h2', 'h3'];

/** @param {string} xml @returns {PaginaPdf[]} */
export function analisarBbox(xml) {
  const paginas = [];
  const padraoPagina = /<page width="([\d.]+)" height="([\d.]+)">([\s\S]*?)<\/page>/g;
  let casamento;
  while ((casamento = padraoPagina.exec(xml)) !== null) {
    const palavras = [];
    const padraoPalavra = /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g;
    let palavra;
    while ((palavra = padraoPalavra.exec(casamento[3])) !== null) {
      palavras.push({
        texto: palavra[5],
        xMin: Number(palavra[1]), yMin: Number(palavra[2]),
        xMax: Number(palavra[3]), yMax: Number(palavra[4]),
      });
    }
    paginas.push({
      pagina: paginas.length + 1,
      largura: Number(casamento[1]), altura: Number(casamento[2]),
      palavras,
    });
  }
  return paginas;
}

/** Agrupa palavras em linhas por proximidade vertical (centro a < metade da altura). @param {PalavraPdf[]} palavras @returns {PalavraPdf[][]} */
export function agruparLinhas(palavras) {
  const ordenadas = [...palavras].sort((a, b) => a.yMin - b.yMin || a.xMin - b.xMin);
  /** @type {PalavraPdf[][]} */
  const linhas = [];
  for (const palavra of ordenadas) {
    const centro = (palavra.yMin + palavra.yMax) / 2;
    const ultima = linhas[linhas.length - 1];
    if (ultima) {
      const topo = Math.min(...ultima.map((p) => p.yMin));
      const base = Math.max(...ultima.map((p) => p.yMax));
      if (centro >= topo - 1 && centro <= base + 1) {
        ultima.push(palavra);
        ultima.sort((a, b) => a.xMin - b.xMin);
        continue;
      }
    }
    linhas.push([palavra]);
  }
  return linhas;
}

/** @param {number[]} valores @returns {number | null} */
export function mediana(valores) {
  if (!valores.length) return null;
  const ordenados = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(ordenados.length / 2);
  return ordenados.length % 2 ? ordenados[meio] : (ordenados[meio - 1] + ordenados[meio]) / 2;
}

/** @param {number} valor @returns {number} */
const arredondar2 = (valor) => Math.round(valor * 100) / 100;

/**
 * Segmenta cada folha em parágrafos numerados pelo marcador `(n)`:
 * o segmento vai do fim do marcador anterior até o próximo marcador.
 * @param {PaginaPdf} pagina @returns {ParagrafoNumerado[]}
 */
export function paragrafosDaFolha(pagina) {
  const linhas = agruparLinhas(pagina.palavras);
  /** @type {ParagrafoNumerado[]} */
  const paragrafos = [];
  /** @type {PalavraPdf[][]} */
  let linhasDoSegmento = [];
  for (const linha of linhas) {
    const achou = linha.map((p) => MARCADOR.exec(p.texto)).find(Boolean);
    if (achou) {
      paragrafos.push(montarParagrafo(Number(achou[1]), pagina.pagina, [...linhasDoSegmento, linha]));
      linhasDoSegmento = [];
    } else {
      linhasDoSegmento.push(linha);
    }
  }
  return paragrafos;
}

const ROTULOS_TITULO = new Set(['Calibração de linhas']);

/** @param {PalavraPdf[]} linha @returns {boolean} */
function ehLinhaDeTitulo(linha) {
  const texto = linha.map((p) => p.texto).join(' ').normalize('NFC');
  return texto === TITULO_MATERIA || TITULO_PARTE.test(texto) || ROTULOS_TITULO.has(texto) || texto.startsWith('Aula de prova');
}

/** @param {number} numero @param {number} pagina @param {PalavraPdf[][]} linhas @returns {ParagrafoNumerado} */
function montarParagrafo(numeroOriginal, pagina, linhasOriginal) {
  const numero = numeroOriginal;
  const linhas = linhasOriginal.filter((linha) => !ehLinhaDeTitulo(linha));
  const topos = linhas.map((linha) => Math.min(...linha.map((p) => p.yMin)));
  const pitch = linhas.length > 1
    ? (topos[linhas.length - 1] - topos[0]) / (linhas.length - 1)
    : null;
  const finsSemUltima = linhas.slice(0, -1).map((linha) => Math.max(...linha.map((p) => p.xMax)));
  return {
    numero, pagina, linhas: linhas.length,
    topo: topos[0] ?? 0,
    inicioX: linhas[0] ? Math.min(...linhas[0].map((p) => p.xMin)) : 0,
    fimXSemUltimaLinha: finsSemUltima.length ? Math.max(...finsSemUltima) : null,
    pitchInterno: pitch,
  };
}

/**
 * Caixas dos títulos impressos por nível REAL do HTML, união bbox das
 * palavras da linha do título, em pt. O template
 * (`casca-real/src/materials/template.mjs`) desloca todo heading
 * Markdown em +1 nível, então o título do campo é o único <h1>
 * (`h1Titulo`, "Aula de óptica"), o `# ...` do Markdown vira <h2>
 * ("Aula de prova: óptica geométrica") e o `## Parte N` vira <h3>.
 * A largura mistura os avanços dos glifos e a altura é a tinta dos
 * glifos (ascendente a descendente) — é o que a correção pós-merge da
 * fatia pdf-escala mediu à mão (h2 217,54×22,80 pt e h3 "Parte"
 * 39,54×19,65 pt na fiel) e o Linux imprimiu ~6,8% maior. `h1Titulo`
 * é medido e reportado, mas ainda não tem baseline numérica
 * (titulosPendentes na referência): precisa da medição real no runner
 * Linux (CI testes (linux)) e na fiel.
 * @param {PaginaPdf[]} paginas
 * @returns {{tipo: string, texto: string, folha: number, larguraPt: number, alturaPt: number}[]}
 */
export function titulosDasFolhas(paginas) {
  /** @type {{tipo: string, texto: string, folha: number, larguraPt: number, alturaPt: number}[]} */
  const titulos = [];
  paginas.forEach((pagina) => {
    for (const linha of agruparLinhas(pagina.palavras)) {
      const texto = linha.map((p) => p.texto).join(' ');
      const normalizado = texto.normalize('NFC');
      const tipo = normalizado === TITULO_MATERIA ? 'h1Titulo'
        : normalizado.startsWith('Aula de prova') ? 'h2'
          : TITULO_PARTE.test(normalizado) ? 'h3' : null;
      if (!tipo) continue;
      titulos.push({
        tipo, texto, folha: pagina.pagina,
        larguraPt: arredondar2(Math.max(...linha.map((p) => p.xMax)) - Math.min(...linha.map((p) => p.xMin))),
        alturaPt: arredondar2(Math.max(...linha.map((p) => p.yMax)) - Math.min(...linha.map((p) => p.yMin))),
      });
    }
  });
  return titulos;
}

/** Mediana por tipo de título; tipo sem ocorrência fica ausente. @param {ReturnType<typeof titulosDasFolhas>} titulos @returns {Record<string, {ocorrencias: number, larguraPt: number, alturaPt: number}>} */
function resumirTitulos(titulos) {
  /** @type {Record<string, {ocorrencias: number, larguraPt: number, alturaPt: number}>} */
  const resumo = {};
  for (const tipo of TIPOS_TITULO) {
    const lista = titulos.filter((titulo) => titulo.tipo === tipo);
    if (!lista.length) continue;
    resumo[tipo] = {
      ocorrencias: lista.length,
      larguraPt: arredondar2(mediana(lista.map((t) => t.larguraPt)) ?? 0),
      alturaPt: arredondar2(mediana(lista.map((t) => t.alturaPt)) ?? 0),
    };
  }
  return resumo;
}

/** @param {PaginaPdf[]} paginas @param {number[]} esperados */
export function analisarMedicao(paginas, esperados) {
  const todos = paginas.flatMap(paragrafosDaFolha);
  const contagem = new Map();
  for (const paragrafo of todos) contagem.set(paragrafo.numero, (contagem.get(paragrafo.numero) || 0) + 1);
  const faltando = esperados.filter((n) => !contagem.has(n));
  const duplicados = esperados.filter((n) => (contagem.get(n) || 0) > 1);
  const ultimoPorFolha = paginas.map((pagina) => {
    const numeros = todos.filter((p) => p.pagina === pagina.pagina).map((p) => p.numero);
    return numeros.length ? Math.max(...numeros) : null;
  });
  /* Quebras dos 60 parágrafos originais (a sonda acrescenta a calibração
     101–112 depois do §60; o último número por folha do PDF inteiro passa
     a ser 107/112, mas os 60 originais continuam 1–15/16–32/33–49/50–60). */
  const quebrasDos60 = paginas
    .map((pagina) => {
      const numeros = todos.filter((p) => p.pagina === pagina.pagina && p.numero <= 60).map((p) => p.numero);
      return numeros.length ? Math.max(...numeros) : null;
    })
    .filter((numero) => numero !== null);
  const titulosSozinhos = [];
  paginas.forEach((pagina, indice) => {
    const linhas = agruparLinhas(pagina.palavras);
    const ultima = linhas[linhas.length - 1];
    if (!ultima) return;
    const texto = ultima.map((p) => p.texto).join(' ');
    if (TITULO_PARTE.test(texto) || texto === 'Calibração de linhas') {
      titulosSozinhos.push({folha: indice + 1, titulo: texto});
    }
  });
  const passosPorLinhas = classificarPassos(todos);
  const pitchesPorLinhas = classificarPitches(todos);
  const palavraReferencia = mediana(
    paginas.flatMap((pagina) => pagina.palavras)
      .filter((palavra) => palavra.texto === 'Óptica')
      .map((palavra) => palavra.xMax - palavra.xMin));
  const titulos = titulosDasFolhas(paginas);
  const inicioX = mediana(todos.map((p) => p.inicioX));
  const fimX = mediana(todos.map((p) => p.fimXSemUltimaLinha).filter((v) => v !== null));
  return {
    folhas: paginas.length,
    paginaLarguraPt: paginas[0]?.largura ?? null,
    paginaAlturaPt: paginas[0]?.altura ?? null,
    ultimoPorFolha,
    quebrasDos60,
    titulosSozinhosNoPe: titulosSozinhos,
    faltando, duplicados,
    inicioXMedianoPt: inicioX === null ? null : arredondar2(inicioX),
    fimXMedianoPt: fimX === null ? null : arredondar2(fimX),
    larguraUtilPt: inicioX === null || fimX === null ? null : arredondar2(fimX - inicioX),
    larguraPalavraReferenciaPt: palavraReferencia === null ? null : arredondar2(palavraReferencia),
    passosPorLinhasPt: passosPorLinhas,
    pitchInternoPorLinhasPt: pitchesPorLinhas,
    titulosMedidos: resumirTitulos(titulos),
    titulosOcorrencias: titulos,
  };
}

/** @param {ParagrafoNumerado[]} todos @returns {Record<string, number | null>} */
function classificarPassos(todos) {
  /** @type {Map<number, number[]>} */
  const grupos = new Map();
  for (let i = 0; i < todos.length - 1; i++) {
    const atual = todos[i];
    const proximo = todos[i + 1];
    if (atual.pagina !== proximo.pagina) continue;
    const lista = grupos.get(atual.linhas) || [];
    lista.push(proximo.topo - atual.topo);
    grupos.set(atual.linhas, lista);
  }
  /** @type {Record<string, number | null>} */
  const saida = {};
  for (const [linhas, passos] of grupos) {
    const valor = mediana(passos);
    saida[String(linhas)] = valor === null ? null : arredondar2(valor);
  }
  return saida;
}

/** @param {ParagrafoNumerado[]} todos @returns {Record<string, number | null>} */
function classificarPitches(todos) {
  /** @type {Map<number, number[]>} */
  const grupos = new Map();
  for (const paragrafo of todos) {
    if (paragrafo.pitchInterno === null) continue;
    const lista = grupos.get(paragrafo.linhas) || [];
    lista.push(paragrafo.pitchInterno);
    grupos.set(paragrafo.linhas, lista);
  }
  /** @type {Record<string, number | null>} */
  const saida = {};
  for (const [linhas, valores] of grupos) {
    const valor = mediana(valores);
    saida[String(linhas)] = valor === null ? null : arredondar2(valor);
  }
  return saida;
}

/**
 * Confere uma medição contra a referência versionada. Devolve as
 * violações nomeadas (vazio = dentro da referência).
 * @param {ReturnType<typeof analisarMedicao>} medicao
 * @param {{ultimoPorFolha: number[], toleranciaPassoRelativa: number, toleranciaLarguraPt: number, toleranciaInicioXPt: number, passosPorLinhasPt: Record<string, number>, pitchInternoPorLinhasPt: Record<string, number>, larguraUtilPt: number, inicioXMedianoPt: number, duplicadosAceitos?: number[], titulosPt?: Record<string, {larguraPt: number, alturaPt: number}>, titulosPendentes?: Record<string, string>, toleranciaTituloRelativa?: number, quebrasDos60?: number[]}} referencia
 * @returns {string[]}
 */
export function conferirContraReferencia(medicao, referencia) {
  const violacoes = [];
  const esperado = referencia.ultimoPorFolha;
  for (let i = 0; i < esperado.length; i++) {
    if (medicao.ultimoPorFolha[i] !== esperado[i]) {
      violacoes.push(`quebra folha ${i + 1}: ultimo=${medicao.ultimoPorFolha[i]} esperado=${esperado[i]}`);
    }
  }
  if (Array.isArray(referencia.quebrasDos60)) {
    const medido = medicao.quebrasDos60 ?? [];
    if (JSON.stringify(medido) !== JSON.stringify(referencia.quebrasDos60)) {
      violacoes.push(`quebras dos 60 paragrafos: ${medido.join('/')} esperado=${referencia.quebrasDos60.join('/')}`);
    }
  }
  for (const titulo of medicao.titulosSozinhosNoPe) {
    violacoes.push(`titulo sozinho no pe da folha ${titulo.folha}: ${titulo.titulo}`);
  }
  if (medicao.faltando.length) violacoes.push(`marcadores faltando: ${medicao.faltando.join(',')}`);
  const duplicadosAceitos = [...(referencia.duplicadosAceitos ?? [])].sort((a, b) => a - b);
  const duplicadosMedidos = [...medicao.duplicados].sort((a, b) => a - b);
  if (JSON.stringify(duplicadosMedidos) !== JSON.stringify(duplicadosAceitos)) {
    violacoes.push(`marcadores duplicados: ${duplicadosMedidos.join(',')} (aceitos: ${duplicadosAceitos.join(',')})`);
  }
  compararTolRelativa(violacoes, 'passo', medicao.passosPorLinhasPt, referencia.passosPorLinhasPt, referencia.toleranciaPassoRelativa);
  compararTolRelativa(violacoes, 'pitch interno', medicao.pitchInternoPorLinhasPt, referencia.pitchInternoPorLinhasPt, referencia.toleranciaPitchRelativa ?? referencia.toleranciaPassoRelativa);
  compararTolAbsoluta(violacoes, 'inicio X', medicao.inicioXMedianoPt, referencia.inicioXMedianoPt, referencia.toleranciaInicioXPt);
  for (const [tipo, motivo] of Object.entries(referencia.titulosPendentes ?? {})) {
    if (!medicao.titulosMedidos?.[tipo]) {
      violacoes.push(`titulo ${tipo}: ausente (medição real obrigatória; baseline pendente — ${motivo})`);
    }
  }
  for (const [tipo, esperado] of Object.entries(referencia.titulosPt ?? {})) {
    const medido = medicao.titulosMedidos?.[tipo];
    if (!medido) {
      violacoes.push(`titulo ${tipo}: ausente (esperado ~${esperado.larguraPt}×${esperado.alturaPt} pt)`);
      continue;
    }
    const tolerancia = referencia.toleranciaTituloRelativa ?? referencia.toleranciaPassoRelativa;
    for (const dimensao of ['larguraPt', 'alturaPt']) {
      const desvio = Math.abs(medido[dimensao] - esperado[dimensao]) / esperado[dimensao];
      if (desvio > tolerancia) {
        violacoes.push(`titulo ${tipo} ${dimensao === 'larguraPt' ? 'largura' : 'altura'}: ${medido[dimensao]} pt vs ~${esperado[dimensao]} pt (desvio ${(desvio * 100).toFixed(2)}% > ${(tolerancia * 100).toFixed(1)}%)`);
      }
    }
  }
  if (referencia.larguraPalavraReferenciaPt !== undefined) {
    compararTolRelativa(violacoes, 'palavra de referencia', {ref: medicao.larguraPalavraReferenciaPt},
      {ref: referencia.larguraPalavraReferenciaPt}, referencia.toleranciaPassoRelativa);
  }
  return violacoes;
}

/** @param {string[]} violacoes @param {string} rotulo @param {Record<string, number | null>} medido @param {Record<string, number>} esperado @param {number} tolerancia */
function compararTolRelativa(violacoes, rotulo, medido, esperado, tolerancia) {
  for (const [classe, referencia] of Object.entries(esperado)) {
    const valor = medido[classe];
    if (valor === null || valor === undefined) {
      violacoes.push(`${rotulo} ${classe} linhas: ausente (esperado ~${referencia} pt)`);
      continue;
    }
    const desvio = Math.abs(valor - referencia) / referencia;
    if (desvio > tolerancia) {
      const onde = classe === 'ref' ? '' : ` ${classe} linhas`;
      violacoes.push(`${rotulo}${onde}: ${valor} pt vs ~${referencia} pt (desvio ${(desvio * 100).toFixed(2)}% > ${(tolerancia * 100).toFixed(1)}%)`);
    }
  }
}

/** @param {string[]} violacoes @param {string} rotulo @param {number | null} medido @param {number} esperado @param {number} toleranciaPt */
function compararTolAbsoluta(violacoes, rotulo, medido, esperado, toleranciaPt) {
  if (medido === null) {
    violacoes.push(`${rotulo}: ausente (esperado ~${esperado} pt)`);
    return;
  }
  if (Math.abs(medido - esperado) > toleranciaPt) {
    violacoes.push(`${rotulo}: ${medido} pt vs ~${esperado} pt (desvio > ${toleranciaPt} pt)`);
  }
}

/**
 * Converte a saída do extrator pdfminer (scripts/medir-pdf-material-bbox.py)
 * para as páginas do medidor. O pdftotext do Chocolatey é o do Xpdf (sem
 * -bbox-layout); no Windows o medidor cai para este caminho.
 * @param {{paginas: {largura: number, altura: number, palavras: PalavraPdf[]}[]}} dados
 * @returns {PaginaPdf[]}
 */
export function paginasDoJsonBbox(dados) {
  return dados.paginas.map((pagina, indice) => ({
    pagina: indice + 1, largura: pagina.largura, altura: pagina.altura,
    palavras: pagina.palavras,
  }));
}

/** @param {string} caminhoPdf @returns {PaginaPdf[]} */
export function paginasDoPdf(caminhoPdf) {
  if (!process.env.SUMMA_MEDIR_SEM_PDFTOTEXT) {
    try {
      const xml = execFileSync('pdftotext', ['-bbox-layout', '-enc', 'UTF-8', caminhoPdf, '-'], {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024});
      return analisarBbox(xml);
    } catch { /* sem poppler (ex.: pdftotext do Xpdf): cai para o pdfminer */ }
  }
  const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'medir-pdf-material-bbox.py');
  const candidatos = process.platform === 'win32' ? ['python', 'py', 'python3'] : ['python3', 'python'];
  let ultimoErro = null;
  for (const candidato of candidatos) {
    try {
      const saida = execFileSync(candidato, [script, caminhoPdf], {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024});
      return paginasDoJsonBbox(JSON.parse(saida));
    } catch (erro) { ultimoErro = erro; }
  }
  throw new Error(`medir-pdf-material: sem extrator de bbox para ${caminhoPdf} (pdftotext do poppler falhou e pdfminer indisponível: ${ultimoErro instanceof Error ? ultimoErro.message : String(ultimoErro)})`);
}

const ehPrincipal = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (ehPrincipal) {
  const [, , pdf, ...resto] = process.argv;
  if (!pdf) {
    console.error('medir-pdf-material: recebido nenhum PDF; esperado node scripts/medir-pdf-material.mjs <pdf> [--ref <referencia.json>]');
    process.exit(2);
  }
  const indiceRef = resto.indexOf('--ref');
  const esperados = Array.from({length: 60}, (_, i) => i + 1)
    .concat(Array.from({length: 12}, (_, i) => 101 + i));
  const medicao = analisarMedicao(paginasDoPdf(pdf), esperados);
  console.log(JSON.stringify(medicao, null, 2));
  if (indiceRef >= 0) {
    const caminhoRef = resto[indiceRef + 1];
    const indiceSo = resto.indexOf('--so');
    const so = indiceSo >= 0 ? resto[indiceSo + 1]
      : process.platform === 'darwin' ? 'macos' : process.platform === 'win32' ? 'windows' : 'linux';
    const completa = JSON.parse(readFileSync(caminhoRef, 'utf8'));
    const referencia = completa.porSO?.[so] ?? completa;
    const violacoes = conferirContraReferencia(medicao, referencia);
    for (const violacao of violacoes) console.error(`VIOLACAO ${violacao}`);
    if (violacoes.length) process.exit(1);
    console.error('MEDICAO OK dentro da referência');
  }
}
