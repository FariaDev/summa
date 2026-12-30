// @ts-check
/* Comparador multiplataforma de capturas PNG (camada de medição):
   conta pixels diferentes (pixelmatch), caixa envolvente das diferenças
   e heatmap opcional, em macOS/Windows/Linux com Node ≥ 22 — sem
   binário nativo além do `node`. Substitui o ImageMagick dos scripts
   comparar-export-geogebra.py/analisar-export-geogebra.py e a leitura
   manual de dimensões com `sips` nos caminhos de medição (a camada de
   captura de GUI segue só-macOS; ver CAPTURAS-MULTIPLATAFORMA.md).

   Uso:
     node scripts/comparar-capturas.mjs A.png B.png [--limiar 0..1]
         [--incluir-aa] [--heatmap saida.png] [--json]
     node scripts/comparar-capturas.mjs PASTA_FIEL PASTA_PORTE [--json]
   Pastas: compara cada PNG de nome igual nos dois lados; nome sem par
   reprova com ERRO_ARQUIVO_SEM_PAR. Contagem/bbox: pixelmatch com o
   limiar dado (padrão 0.1) e AA excluído salvo --incluir-aa. Heatmap:
   fundo = A achatado sobre branco e esmaecido; vermelho = delta > 32;
   magenta = delta 1..32 (delta = maior diferença entre canais RGB
   achatados, como nas evidências). Bbox inclusiva: x0,y0..x1,y1.
   Aceita metadado marcado origem="fixture-ci" só para as fixtures da CI;
   evidência de paridade ([x]/relatório estrutural) usa validarMetadadoPar,
   que recusa essa origem. */

import {readdirSync, readFileSync, realpathSync, statSync, writeFileSync} from 'node:fs';
import {dirname, join, relative, isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import pixelmatch from 'pixelmatch';
import {PNG} from 'pngjs';

import {validarMetadadoParComparador} from './estado-par-captura.mjs';
import {acharLadoEmBranco} from './janela-em-branco.mjs';

const LIMIAR_PADRAO = 0.1;
/* Única pasta onde um par origem="fixture-ci" é aceito (Duet 17/12:
   fixture nunca vira evidência de paridade fora das PNGs sintéticas). */
const PASTA_FIXTURES_CI = join(dirname(dirname(fileURLToPath(import.meta.url))), 'fixtures-capturas');

/** @param {string} caminho @returns {boolean} */
function dentroDasFixturesCi(caminho) {
  let real;
  try { real = realpathSync(caminho); } catch { return false; }
  const rel = relative(realpathSync(PASTA_FIXTURES_CI), real);
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}
const USO = 'uso: comparar-capturas.mjs A.png B.png [--limiar 0..1] [--incluir-aa] '
  + '[--heatmap saida.png] [--json] [--estado estado.json]  |  PASTA_FIEL PASTA_PORTE [--json] [--estado estado.json]';

/** @type {Record<'fiel'|'porte'|'ambos', (fiel: string, porte: string) => string>} */
const CAMINHOS_DO_LADO = {
  fiel: (fiel) => fiel,
  porte: (_fiel, porte) => porte,
  ambos: (fiel, porte) => `${fiel} e ${porte}`,
};

/** Erro com código nomeado na primeira linha (stderr, saída 1). */
class ErroNomeado extends Error {
  /** @param {string} codigo @param {string} detalhe */
  constructor(codigo, detalhe) {
    super(`${codigo}: ${detalhe}`);
    this.codigo = codigo;
  }
}

/** @typedef {{a: string, b: string, limiar: number, incluirAa: boolean, heatmap: string|null, json: boolean, estado: string}} Opcoes */
/** @typedef {{x0: number, y0: number, x1: number, y1: number, largura: number, altura: number}} CaixaEnvolvente */
/** @typedef {{arquivo: string, a: string, b: string, largura: number, altura: number, total: number, diferentes: number, percentual: number, bbox: CaixaEnvolvente|null}} ResultadoPar */

/**
 * Lê um PNG; arquivo ausente ou conteúdo inválido vira erro nomeado com
 * o caminho recebido e o formato esperado.
 * @param {string} caminho @returns {InstanceType<typeof PNG>}
 */
function lerPng(caminho) {
  let bytes;
  try {
    bytes = readFileSync(caminho);
  } catch {
    throw new ErroNomeado('ERRO_ARQUIVO_NAO_ACHADO',
      `${caminho}; esperado caminho de arquivo PNG legível existente`);
  }
  try {
    return PNG.sync.read(bytes);
  } catch (erro) {
    const detalhe = erro instanceof Error ? erro.message : String(erro);
    throw new ErroNomeado('ERRO_PNG_INVALIDO',
      `${caminho}: ${detalhe}; esperado PNG válido`);
  }
}

/**
 * Converte os argumentos posicionais/flags; qualquer desvio reprova
 * com ERRO_USO nomeando o valor recebido e o formato esperado.
 * @param {string[]} argv @returns {Opcoes}
 */
function analisarArgumentos(argv) {
  /** @type {string[]} */
  const posicionais = [];
  let limiar = LIMIAR_PADRAO;
  let incluirAa = false;
  let heatmap = null;
  let json = false;
  let estado = '';
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') { json = true; continue; }
    if (arg === '--incluir-aa') { incluirAa = true; continue; }
    if (arg === '--limiar' || arg === '--heatmap' || arg === '--estado') {
      const valor = argv[++i];
      if (valor === undefined) {
        throw new ErroNomeado('ERRO_USO', `${arg} sem valor; ${USO}`);
      }
      if (arg === '--limiar') {
        limiar = Number(valor);
        if (!Number.isFinite(limiar) || limiar < 0 || limiar > 1) {
          throw new ErroNomeado('ERRO_USO',
            `--limiar=${valor}; esperado número entre 0 e 1`);
        }
      } else if (arg === '--heatmap') {
        heatmap = valor;
      } else {
        estado = valor;
      }
      continue;
    }
    if (arg.startsWith('-')) {
      throw new ErroNomeado('ERRO_USO', `flag desconhecida ${arg}; ${USO}`);
    }
    posicionais.push(arg);
  }
  if (posicionais.length !== 2) {
    throw new ErroNomeado('ERRO_USO',
      `recebidos ${posicionais.length} caminhos posicionais (${posicionais.join(' ')}); ${USO}`);
  }
  return {a: posicionais[0], b: posicionais[1], limiar, incluirAa, heatmap, json, estado};
}

/**
 * Caixa envolvente inclusiva dos pixels marcados na máscara do
 * pixelmatch (alpha 255 = pixel contado como diferente).
 * @param {Uint8Array} pixelsMascara @param {number} largura @param {number} altura
 * @returns {CaixaEnvolvente|null}
 */
function caixaEnvolvente(pixelsMascara, largura, altura) {
  let x0 = largura;
  let y0 = altura;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < altura; y++) {
    for (let x = 0; x < largura; x++) {
      if (pixelsMascara[(y * largura + x) * 4 + 3] === 0) continue;
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return null;
  return {x0, y0, x1, y1, largura: x1 - x0 + 1, altura: y1 - y0 + 1};
}

/**
 * Compara dois PNGs já decodificados: pixelmatch conta e marca; a
 * caixa sai da varredura da máscara, então contagem e caixa são a
 * mesma regra de "diferente".
 * @param {string} arquivo @param {string} caminhoA @param {string} caminhoB
 * @param {InstanceType<typeof PNG>} imgA @param {InstanceType<typeof PNG>} imgB
 * @param {Opcoes} opcoes @returns {ResultadoPar}
 */
function compararImagens(arquivo, caminhoA, caminhoB, imgA, imgB, opcoes) {
  if (imgA.width !== imgB.width || imgA.height !== imgB.height) {
    throw new ErroNomeado('ERRO_TAMANHOS_DIFERENTES',
      `${caminhoA} ${imgA.width}x${imgA.height} != ${caminhoB} ${imgB.width}x${imgB.height}; `
      + 'esperado mesmo tamanho nos dois lados');
  }
  const branco = acharLadoEmBranco(imgA, imgB);
  if (branco) {
    throw new ErroNomeado('ERRO_JANELA_EM_BRANCO',
      `${branco.lado} ${CAMINHOS_DO_LADO[branco.lado](caminhoA, caminhoB)}: blocos com detalhe fiel=${branco.blocosFiel} `
      + `porte=${branco.blocosPorte}; esperado conteúdo pintado nos dois lados`);
  }
  const mascara = new PNG({width: imgA.width, height: imgA.height});
  const diferentes = pixelmatch(imgA.data, imgB.data, mascara.data,
    imgA.width, imgA.height,
    {threshold: opcoes.limiar, includeAA: opcoes.incluirAa, diffMask: true});
  const total = imgA.width * imgA.height;
  return {
    arquivo,
    a: caminhoA,
    b: caminhoB,
    largura: imgA.width,
    altura: imgA.height,
    total,
    diferentes,
    percentual: total === 0 ? 0 : (diferentes * 100) / total,
    bbox: caixaEnvolvente(mascara.data, imgA.width, imgA.height),
  };
}

/**
 * Canal achatado sobre branco (como o `-flatten` do ImageMagick):
 * compõe o RGBA sobre fundo branco antes de medir o delta.
 * @param {InstanceType<typeof PNG>} img @param {number} pos @param {number} canal
 * @returns {number}
 */
function canalSobreBranco(img, pos, canal) {
  const alfa = img.data[pos + 3] / 255;
  return Math.round(img.data[pos + canal] * alfa + 255 * (1 - alfa));
}

/**
 * Heatmap visual no método das evidências: fundo = A esmaecido sobre
 * branco; vermelho onde delta > 32; magenta onde delta 1..32.
 * @param {InstanceType<typeof PNG>} imgA @param {InstanceType<typeof PNG>} imgB
 * @param {string} destino
 */
function escreverHeatmap(imgA, imgB, destino) {
  const saida = new PNG({width: imgA.width, height: imgA.height});
  const total = imgA.width * imgA.height;
  for (let i = 0; i < total; i++) {
    const pos = i * 4;
    let delta = 0;
    for (let canal = 0; canal < 3; canal++) {
      const diferenca = Math.abs(
        canalSobreBranco(imgA, pos, canal) - canalSobreBranco(imgB, pos, canal));
      if (diferenca > delta) delta = diferenca;
    }
    if (delta > 32) {
      saida.data[pos] = 255; saida.data[pos + 1] = 0; saida.data[pos + 2] = 0;
    } else if (delta > 0) {
      saida.data[pos] = 255; saida.data[pos + 1] = 0; saida.data[pos + 2] = 255;
    } else {
      for (let canal = 0; canal < 3; canal++) {
        saida.data[pos + canal] = Math.floor(canalSobreBranco(imgA, pos, canal) / 2) + 127;
      }
    }
    saida.data[pos + 3] = 255;
  }
  writeFileSync(destino, PNG.sync.write(saida));
}

/**
 * Modo par único: dois arquivos PNG (heatmap só neste modo).
 * @param {Opcoes} opcoes @returns {ResultadoPar}
 */
function compararParUnico(opcoes) {
  const imgA = lerPng(opcoes.a);
  const imgB = lerPng(opcoes.b);
  const resultado = compararImagens(opcoes.a, opcoes.a, opcoes.b, imgA, imgB, opcoes);
  if (opcoes.heatmap) escreverHeatmap(imgA, imgB, opcoes.heatmap);
  return resultado;
}

/**
 * Nomes dos PNGs de uma pasta (extensão .png, sem recursão), em ordem.
 * @param {string} pasta @returns {string[]}
 */
function listarPngs(pasta) {
  let entradas;
  try {
    entradas = readdirSync(pasta, {withFileTypes: true});
  } catch {
    throw new ErroNomeado('ERRO_ARQUIVO_NAO_ACHADO',
      `${pasta}; esperado caminho de pasta legível existente`);
  }
  return entradas
    .filter((entrada) => entrada.isFile() && entrada.name.toLowerCase().endsWith('.png'))
    .map((entrada) => entrada.name)
    .sort();
}

/**
 * Modo pastas: cada PNG casa pelo nome entre fiel e porte; nome sem
 * par ou pasta sem PNG reprova com erro nomeado.
 * @param {Opcoes} opcoes @returns {{pares: ResultadoPar[], totalPixels: number, totalDiferentes: number, percentualTotal: number}}
 */
function compararPastas(opcoes) {
  if (opcoes.heatmap) {
    throw new ErroNomeado('ERRO_HEATMAP_PASTAS',
      `--heatmap=${opcoes.heatmap} com duas pastas; esperado par único de arquivos`);
  }
  const nomesA = listarPngs(opcoes.a);
  const nomesB = listarPngs(opcoes.b);
  if (nomesA.length === 0 && nomesB.length === 0) {
    throw new ErroNomeado('ERRO_SEM_PNGS',
      `${opcoes.a} e ${opcoes.b}; esperado ao menos um PNG em cada pasta`);
  }
  const nomes = [...new Set([...nomesA, ...nomesB])].sort();
  /** @type {ResultadoPar[]} */
  const pares = [];
  let totalPixels = 0;
  let totalDiferentes = 0;
  for (const nome of nomes) {
    const caminhoA = join(opcoes.a, nome);
    const caminhoB = join(opcoes.b, nome);
    if (!nomesA.includes(nome)) {
      throw new ErroNomeado('ERRO_ARQUIVO_SEM_PAR',
        `${nome} só em ${opcoes.b}; esperado PNG de mesmo nome nas duas pastas`);
    }
    if (!nomesB.includes(nome)) {
      throw new ErroNomeado('ERRO_ARQUIVO_SEM_PAR',
        `${nome} só em ${opcoes.a}; esperado PNG de mesmo nome nas duas pastas`);
    }
    const resultado = compararImagens(nome, caminhoA, caminhoB,
      lerPng(caminhoA), lerPng(caminhoB), opcoes);
    pares.push(resultado);
    totalPixels += resultado.total;
    totalDiferentes += resultado.diferentes;
  }
  return {
    pares,
    totalPixels,
    totalDiferentes,
    percentualTotal: totalPixels === 0 ? 0 : (totalDiferentes * 100) / totalPixels,
  };
}

/**
 * Decide par único × pastas pela natureza dos dois caminhos; mistura
 * reprova com ERRO_TIPOS_DIFERENTES.
 * @param {string} caminho @returns {'arquivo'|'pasta'}
 */
function tipoDeCaminho(caminho) {
  let stats;
  try {
    stats = statSync(caminho);
  } catch {
    throw new ErroNomeado('ERRO_ARQUIVO_NAO_ACHADO',
      `${caminho}; esperado caminho existente (arquivo PNG ou pasta)`);
  }
  return stats.isDirectory() ? 'pasta' : 'arquivo';
}

/**
 * Linha de texto de um par, no formato das evidências.
 * @param {ResultadoPar} resultado @returns {string}
 */
function linhaDePar(resultado) {
  const caixa = resultado.bbox
    ? `${resultado.bbox.x0},${resultado.bbox.y0}..${resultado.bbox.x1},${resultado.bbox.y1}`
      + ` (${resultado.bbox.largura}x${resultado.bbox.altura})`
    : 'nenhuma';
  return `A=${resultado.a} B=${resultado.b} ${resultado.largura}x${resultado.altura} total=${resultado.total}\n`
    + `diferentes=${resultado.diferentes} (${resultado.percentual.toFixed(3)}%) `
    + `identicos=${resultado.total - resultado.diferentes} `
    + `(${((resultado.total - resultado.diferentes) * 100 / Math.max(1, resultado.total)).toFixed(3)}%) bbox=${caixa}`;
}

/**
 * Ponto de entrada: analisa, escolhe o modo, imprime texto ou JSON.
 * Erro nomeado sai no stderr com código 1; sucesso sai 0.
 * @param {string[]} argv @returns {number}
 */
function principal(argv) {
  const opcoes = analisarArgumentos(argv);
  const caminhoEstado = opcoes.estado || process.env.ESTADO_PAR_METADADOS || '';
  const validado = validarMetadadoParComparador(caminhoEstado);
  if (!validado.ok) {
    console.error(`ERRO_ESTADO_TRAVADO: ${validado.mensagem}`);
    return 1;
  }
  if (validado.origem && !(dentroDasFixturesCi(opcoes.a) && dentroDasFixturesCi(opcoes.b))) {
    console.error(`ERRO_ESTADO_TRAVADO: origem="${validado.origem}" com ${opcoes.a} x ${opcoes.b}; `
      + `esperado as duas imagens dentro de ${PASTA_FIXTURES_CI} (par fixture-ci não compara capturas reais)`);
    return 1;
  }
  const cabecalho = {
    ...(validado.origem ? {origem: validado.origem} : {}),
    estado: validado.estado,
    hashEstado: validado.hashDeclarado,
    hashFiel: validado.hashFiel,
    hashPorte: validado.hashPorte,
    ...(validado.tipo === 'pos-gesto' ? {
      tipo: validado.tipo,
      roteiro: validado.roteiro.id,
      hashRoteiro: validado.roteiro.hash,
      hashAntesFiel: validado.antes.fiel,
      hashAntesPorte: validado.antes.porte,
      hashDepoisFiel: validado.depois.fiel,
      hashDepoisPorte: validado.depois.porte,
    } : {}),
  };
  const tipoA = tipoDeCaminho(opcoes.a);
  const tipoB = tipoDeCaminho(opcoes.b);
  if (tipoA !== tipoB) {
    throw new ErroNomeado('ERRO_TIPOS_DIFERENTES',
      `${opcoes.a} (${tipoA}) x ${opcoes.b} (${tipoB}); esperado dois arquivos ou duas pastas`);
  }
  if (tipoA === 'arquivo') {
    const resultado = compararParUnico(opcoes);
    if (opcoes.json) {
      console.log(JSON.stringify({
        modo: 'par', ...cabecalho, limiar: opcoes.limiar, incluirAa: opcoes.incluirAa,
        heatmap: opcoes.heatmap, ...resultado,
      }, null, 2));
    } else {
      if (cabecalho.origem) console.log(`origem: ${cabecalho.origem}`);
      console.log(`estado: ${cabecalho.estado}`);
      console.log(`hashEstado: ${cabecalho.hashEstado}`);
      console.log(`hashFiel: ${cabecalho.hashFiel}`);
      console.log(`hashPorte: ${cabecalho.hashPorte}`);
      console.log(linhaDePar(resultado));
      console.log(`limiar=${opcoes.limiar} incluir-aa=${opcoes.incluirAa}`);
      if (opcoes.heatmap) console.log(`heatmap=${opcoes.heatmap}`);
    }
    return 0;
  }
  const agregado = compararPastas(opcoes);
  if (opcoes.json) {
    console.log(JSON.stringify({
      modo: 'pastas', ...cabecalho, limiar: opcoes.limiar, incluirAa: opcoes.incluirAa, ...agregado,
    }, null, 2));
  } else {
    if (cabecalho.origem) console.log(`origem: ${cabecalho.origem}`);
    console.log(`estado: ${cabecalho.estado}`);
    console.log(`hashEstado: ${cabecalho.hashEstado}`);
    console.log(`hashFiel: ${cabecalho.hashFiel}`);
    console.log(`hashPorte: ${cabecalho.hashPorte}`);
    for (const resultado of agregado.pares) console.log(linhaDePar(resultado));
    console.log(`TOTAL pastas: diferentes=${agregado.totalDiferentes} `
      + `(${agregado.percentualTotal.toFixed(3)}%) total=${agregado.totalPixels} `
      + `limiar=${opcoes.limiar} incluir-aa=${opcoes.incluirAa}`);
  }
  return 0;
}

try {
  process.exitCode = principal(process.argv.slice(2));
} catch (erro) {
  if (erro instanceof ErroNomeado) {
    console.error(erro.message);
  } else {
    const detalhe = erro instanceof Error ? erro.message : String(erro);
    console.error(`ERRO_INESPERADO: ${detalhe}; esperado par de PNGs/pastas válido (ver ${USO})`);
  }
  process.exitCode = 1;
}
