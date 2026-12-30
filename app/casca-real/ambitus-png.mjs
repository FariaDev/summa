// @ts-check
/* O PNG da página do Ambitus (#105) no shim: achata sobre branco antes de
   qualquer uso na ponte (motor, miniatura, disco), como o
   `desk/png-flatten.cjs` da 1.5.3. O Node fiel usa `zlib` síncrono; no
   WebView o equivalente são os `DecompressionStream`/`CompressionStream`
   (`deflate` é o zlib dos chunks IDAT), então aqui o achatamento é assíncrono
   — a mesma matemática, o mesmo desfecho para formato não tratado (o
   original volta, com uma linha de log). Nomes com prefixo `pngAmb` porque o
   bloco embutido da casca.html é um único escopo clássico. */

/** Assinatura PNG (#105). */
const ASSIN_PNG_AMB = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const COR_RGB_AMB = 2;
const COR_RGBA_AMB = 6;
/** Mesmo teto de imagem decodificada do host fiel, com folga. */
const MAX_CRU_AMB = 256 * 1024 * 1024;

const TABELA_CRC_AMB = (() => {
  const tabela = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tabela[n] = c;
  }
  return tabela;
})();

/** CRC-32 (IEEE) dos bytes, como o PNG pede no fim de cada pedaço. @param {Uint8Array} bytes @returns {number} */
function crcAmb(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = TABELA_CRC_AMB[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** @param {Uint8Array} bytes @param {number} at @returns {number} */
function lerU32Amb(bytes, at) {
  return ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;
}

/** @param {Uint8Array} destino @param {number} at @param {number} valor */
function gravarU32Amb(destino, at, valor) {
  destino[at] = (valor >>> 24) & 0xff;
  destino[at + 1] = (valor >>> 16) & 0xff;
  destino[at + 2] = (valor >>> 8) & 0xff;
  destino[at + 3] = valor & 0xff;
}

/** @param {number} a @param {number} b @returns {Uint8Array} */
function juntarAmb(a, b) {
  const tudo = new Uint8Array(a.length + b.length);
  tudo.set(a, 0);
  tudo.set(b, a.length);
  return tudo;
}

/** Um pedaço do PNG: tamanho + tipo + dados + CRC. @param {string} tipo @param {Uint8Array} dados @returns {Uint8Array} */
function blocoPngAmb(tipo, dados) {
  const cabeca = new Uint8Array(8);
  gravarU32Amb(cabeca, 0, dados.length);
  for (let i = 0; i < 4; i += 1) cabeca[4 + i] = tipo.charCodeAt(i) & 0xff;
  const corpo = juntarAmb(cabeca.subarray(0, 8), dados);
  const crc = new Uint8Array(4);
  /* O CRC do PNG cobre tipo+data; os 4 bytes de comprimento ficam fora
     (1:1 com `pngChunk` fiel, desk/png-flatten.cjs:43). */
  gravarU32Amb(crc, 0, crcAmb(corpo.subarray(4)));
  return juntarAmb(corpo, crc);
}

/** Descomprime o zlib dos IDAT com o teto de saída do fiel. @param {Uint8Array} bytes @param {number} teto @returns {Promise<Uint8Array>} */
async function descomprimirZlibAmb(bytes, teto) {
  if (typeof DecompressionStream !== 'function') throw Error('DecompressionStream indisponível nesta casca');
  const copia = new Uint8Array(bytes);
  const fluxo = new Blob([copia.buffer]).stream().pipeThrough(new DecompressionStream('deflate'));
  const leitor = fluxo.getReader();
  /** @type {Uint8Array[]} */
  const partes = [];
  let total = 0;
  for (;;) {
    const {done, value} = await leitor.read();
    if (done) break;
    total += value.length;
    if (total > teto) throw Error(`dados passam do teto de ${teto} bytes`);
    partes.push(value);
  }
  const tudo = new Uint8Array(total);
  let at = 0;
  for (const parte of partes) { tudo.set(parte, at); at += parte.length; }
  return tudo;
}

/** Comprime no formato zlib dos IDAT. @param {Uint8Array} bytes @returns {Promise<Uint8Array>} */
async function comprimirZlibAmb(bytes) {
  if (typeof CompressionStream !== 'function') throw Error('CompressionStream indisponível nesta casca');
  const copia = new Uint8Array(bytes);
  const fluxo = new Blob([copia.buffer]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(fluxo).arrayBuffer());
}

/** @param {number} esq @param {number} cima @param {number} diagCima @returns {number} */
function paethAmb(esq, cima, diagCima) {
  const estimativa = esq + cima - diagCima;
  const paraEsq = Math.abs(estimativa - esq);
  const paraCima = Math.abs(estimativa - cima);
  const paraDiag = Math.abs(estimativa - diagCima);
  if (paraEsq <= paraCima && paraEsq <= paraDiag) return esq;
  return paraCima <= paraDiag ? cima : diagCima;
}

/**
 * Desfaz o filtro de uma linha (os cinco filtros do PNG, como no fiel).
 * @param {number} filtro @param {number} valor @param {number} indice
 * @param {Uint8Array} saida @param {Uint8Array | null} cima @param {number} canais @returns {number}
 */
function desfazerByteFiltroAmb(filtro, valor, indice, saida, cima, canais) {
  const esq = indice >= canais ? saida[indice - canais] : 0;
  const acima = cima ? cima[indice] : 0;
  const diag = cima && indice >= canais ? cima[indice - canais] : 0;
  switch (filtro) {
    case 0: return valor;
    case 1: return (valor + esq) & 0xff;
    case 2: return (valor + acima) & 0xff;
    case 3: return (valor + Math.floor((esq + acima) / 2)) & 0xff;
    case 4: return (valor + paethAmb(esq, acima, diag)) & 0xff;
    default: throw Error(`filtro de linha ${filtro}; esperado de 0 a 4`);
  }
}

/** Os pixels crus de um PNG RGB/RGBA de 8 bits sem entrelaçamento. @param {Uint8Array} cru @param {number} largura @param {number} altura @param {number} canais @returns {Uint8Array} */
function desfazerFiltrosAmb(cru, largura, altura, canais) {
  const passo = largura * canais;
  const pixels = new Uint8Array(altura * passo);
  for (let linha = 0, at = 0; linha < altura; linha += 1) {
    const filtro = cru[at];
    at += 1;
    const bruta = cru.subarray(at, at + passo);
    at += passo;
    const saida = pixels.subarray(linha * passo, (linha + 1) * passo);
    if (filtro === 0) { saida.set(bruta); continue; }
    const cima = linha > 0 ? pixels.subarray((linha - 1) * passo, linha * passo) : null;
    for (let indice = 0; indice < passo; indice += 1) {
      saida[indice] = desfazerByteFiltroAmb(filtro, bruta[indice], indice, saida, cima, canais);
    }
  }
  return pixels;
}

/** O PNG 8 bits RGB/RGBA já desfiltrado; lança quando o formato não é tratado. @param {Uint8Array} bytes @returns {Promise<{largura: number, altura: number, tipoCor: number, pixels: Uint8Array}>} */
async function decodificarPngAmb(bytes) {
  if (bytes.length < 33 || bytes.subarray(0, 8).some((byte, i) => byte !== ASSIN_PNG_AMB[i])) throw Error('não é um PNG');
  /** @type {{largura: number, altura: number, profundidade: number, tipoCor: number, entrelacado: number} | null} */
  let cabeca = null;
  /** @type {Uint8Array[]} */
  const idat = [];
  let acabou = false;
  for (let at = 8; at + 12 <= bytes.length;) {
    const tamanho = lerU32Amb(bytes, at);
    const tipo = String.fromCharCode(bytes[at + 4], bytes[at + 5], bytes[at + 6], bytes[at + 7]);
    const fim = at + 12 + tamanho;
    if (fim > bytes.length) throw Error(`bloco ${tipo} com ${tamanho} bytes passa do fim`);
    const dados = bytes.subarray(at + 8, at + 8 + tamanho);
    if (tipo === 'IHDR') {
      if (dados.length !== 13) throw Error(`IHDR com ${dados.length} bytes; esperado 13`);
      cabeca = {
        largura: lerU32Amb(dados, 0), altura: lerU32Amb(dados, 4),
        profundidade: dados[8], tipoCor: dados[9], entrelacado: dados[12],
      };
    } else if (tipo === 'IDAT') idat.push(new Uint8Array(dados));
    else if (tipo === 'IEND') { acabou = true; break; }
    at = fim;
  }
  if (!cabeca) throw Error('PNG sem o bloco IHDR');
  if (!idat.length) throw Error('PNG sem o bloco IDAT');
  if (!acabou) throw Error('PNG sem o bloco IEND');
  if (cabeca.profundidade !== 8) throw Error(`profundidade ${cabeca.profundidade} bits; esperado 8`);
  if (cabeca.tipoCor !== COR_RGB_AMB && cabeca.tipoCor !== COR_RGBA_AMB) {
    throw Error(`tipo de cor ${cabeca.tipoCor}; esperado 2 (RGB) ou 6 (RGBA)`);
  }
  if (cabeca.entrelacado !== 0) throw Error(`entrelaçamento ${cabeca.entrelacado}; esperado 0`);
  const canais = cabeca.tipoCor === COR_RGBA_AMB ? 4 : 3;
  const passo = cabeca.largura * canais;
  const esperado = cabeca.altura * (passo + 1);
  if (!cabeca.largura || !cabeca.altura || esperado > MAX_CRU_AMB) {
    throw Error(`dimensões ${cabeca.largura}x${cabeca.altura} fora do teto`);
  }
  let comprimido = new Uint8Array(0);
  for (const parte of idat) comprimido = juntarAmb(comprimido, parte);
  const cru = await descomprimirZlibAmb(comprimido, esperado);
  if (cru.length !== esperado) throw Error(`dados com ${cru.length} bytes; esperado ${esperado}`);
  return {
    largura: cabeca.largura, altura: cabeca.altura, tipoCor: cabeca.tipoCor,
    pixels: desfazerFiltrosAmb(cru, cabeca.largura, cabeca.altura, canais),
  };
}

/** Compõe cada pixel RGBA sobre branco; `opaco` diz se algum alpha era menor que 255. @param {Uint8Array} pixels @returns {{rgb: Uint8Array, opaco: boolean}} */
function comporSobreBrancoAmb(pixels) {
  const rgb = new Uint8Array(pixels.length / 4 * 3);
  let opaco = true;
  for (let fonte = 0, destino = 0; fonte < pixels.length; fonte += 4, destino += 3) {
    const alfa = pixels[fonte + 3];
    if (alfa !== 255) opaco = false;
    const sobre = alfa / 255;
    rgb[destino] = Math.round(pixels[fonte] * sobre + 255 * (1 - sobre));
    rgb[destino + 1] = Math.round(pixels[fonte + 1] * sobre + 255 * (1 - sobre));
    rgb[destino + 2] = Math.round(pixels[fonte + 2] * sobre + 255 * (1 - sobre));
  }
  return {rgb, opaco};
}

/** Um PNG RGB 8 bits opaco, com linhas sem filtro. @param {number} largura @param {number} altura @param {Uint8Array} pixels @returns {Promise<Uint8Array>} */
async function codificarRgbAmb(largura, altura, pixels) {
  const passo = largura * 3;
  const cru = new Uint8Array(altura * (passo + 1));
  for (let linha = 0; linha < altura; linha += 1) {
    cru.set(pixels.subarray(linha * passo, (linha + 1) * passo), linha * (passo + 1) + 1);
  }
  const ihdr = new Uint8Array(13);
  gravarU32Amb(ihdr, 0, largura);
  gravarU32Amb(ihdr, 4, altura);
  ihdr[8] = 8;
  ihdr[9] = COR_RGB_AMB;
  let saida = new Uint8Array(ASSIN_PNG_AMB);
  saida = juntarAmb(saida, blocoPngAmb('IHDR', ihdr));
  saida = juntarAmb(saida, blocoPngAmb('IDAT', await comprimirZlibAmb(cru)));
  saida = juntarAmb(saida, blocoPngAmb('IEND', new Uint8Array(0)));
  return saida;
}

/**
 * Achata um PNG 8 bits RGB/RGBA sobre branco (#105): cada pixel vira
 * `cor*alfa + branco*(1-alfa)`, e a saída é um PNG RGB sem transparência.
 * PNG já opaco volta como veio; paleta, 16 bits e entrelaçado também, com uma
 * linha de log, porque o objetivo é não derrubar a página por causa do formato.
 * @param {Uint8Array} bytes o PNG que chegou pela ponte
 * @param {(linha: string) => void} [log] uma linha quando o PNG não é achatado
 * @returns {Promise<Uint8Array>} o PNG achatado em RGB 8 bits, ou o original
 */
export async function achatarPngSobreBrancoAmb(bytes, log = () => {}) {
  let png;
  try {
    png = await decodificarPngAmb(bytes);
  } catch (erro) {
    log(`PNG não achatado (${erro instanceof Error ? erro.message : String(erro)}); mantido o original`);
    return bytes;
  }
  if (png.tipoCor === COR_RGB_AMB) return bytes;
  const {rgb, opaco} = comporSobreBrancoAmb(png.pixels);
  if (opaco) return bytes;
  return codificarRgbAmb(png.largura, png.altura, rgb);
}
