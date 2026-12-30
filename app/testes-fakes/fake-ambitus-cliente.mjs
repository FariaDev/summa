#!/usr/bin/env node
// @ts-check
/* Cliente Ambitus SINTÉTICO nomeado (B.11 GUI): fala o protocolo fiel da
   ponte 1.5.3 (`desk/ambitus-bridge-host.cjs` + `ambitus-page-broker.cjs`
   da cópia de consulta) contra qualquer host que escreva o
   `ambitus-bridge.json` — o ouvinte Rust do porte
   (`src-tauri/src/ambitus.rs`) ou o host Electron da 1.5.3. Não é o app
   Ambitus real: é o produtor fake de protocolo, com nome, para provar a
   composição no app lançado (webview real + ouvinte real + leitura de
   tinta pelo `lerTintaAmbitus` do shim).

   Contrato fiel que este cliente exercita:
   - descoberta: ler `{version, port, token, pid}` do arquivo da ponte
     (modo 0600 conferido antes de usar o token);
   - auth: cabeçalho `x-summa-token` + Host loopback na porta da ponte;
   - `GET /pedido-pagina`: long-poll → 200 `{pedido}` | 204 | 409; com
     `?sabe=abrir`, também 200 `{pedido, abrir}` (abrir uma página);
   - `POST /pagina-atual`: JSON `{pedido, caminho, pagina, nome, png}`;
   - `POST /mandar-pagina`: JSON `{caminho, pagina, nome, png}`;
   - `POST /ler-tinta`: corpo `image/png` → `{text}` ou `{reason}`.

   Uso (CLI): node fake-ambitus-cliente.mjs --ponte <ambitus-bridge.json>
     --xopp <caderno.xopp> [--saida <jsonl>] [--esperar-ms N]
   Cada marco vira uma linha JSON em stdout (e no arquivo --saida). */
import {existsSync, readFileSync, statSync, appendFileSync, realpathSync} from 'node:fs';
import {deflateSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

/** Erro nomeado do cliente fake (o chamador mostra recebido × esperado). */
export class ErroClienteAmbitusFake extends Error {
  /**
   * @param {string} codigo @param {string} detalhe
   */
  constructor(codigo, detalhe) {
    super(`${codigo}: ${detalhe}`);
    this.codigo = codigo;
  }
}

/* CRC32 mínimo para montar o PNG sintético (o `zlib.crc32` não é uniforme
   entre as versões de Node que rodam a prova). */
/** @param {Uint8Array} bytes @returns {number} */
function crc32Ambitus(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** @param {string} tipo @param {Uint8Array} dados @returns {Uint8Array} chunk PNG completo */
function chunkPngAmbitus(tipo, dados) {
  const tipoBytes = new TextEncoder().encode(tipo);
  const corpo = new Uint8Array(tipoBytes.length + dados.length);
  corpo.set(tipoBytes);
  corpo.set(dados, tipoBytes.length);
  const saida = new Uint8Array(12 + dados.length);
  const vista = new DataView(saida.buffer);
  vista.setUint32(0, dados.length);
  saida.set(corpo, 4);
  vista.setUint32(8 + dados.length, crc32Ambitus(corpo));
  return saida;
}

/** PNG RGBA 4×4 sintético (traço semitransparente: exercita o achatamento
 *  #105 do lado do host antes da leitura). @returns {Uint8Array} */
export function pngSinteticoAmbitus() {
  const assinatura = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = new Uint8Array(13);
  const vista = new DataView(ihdr.buffer);
  vista.setUint32(0, 4);
  vista.setUint32(4, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const linhas = [];
  for (let y = 0; y < 4; y += 1) {
    const linha = new Uint8Array(1 + 4 * 4);
    linha[0] = 0;
    for (let x = 0; x < 4; x += 1) {
      const base = 1 + x * 4;
      linha[base] = 255;
      linha[base + 1] = 0;
      linha[base + 2] = 0;
      linha[base + 3] = 128;
    }
    linhas.push(linha);
  }
  const idat = deflateSync(Buffer.concat(linhas.map((l) => Buffer.from(l))));
  return Buffer.concat([
    assinatura,
    chunkPngAmbitus('IHDR', ihdr),
    chunkPngAmbitus('IDAT', new Uint8Array(idat)),
    chunkPngAmbitus('IEND', new Uint8Array(0)),
  ]);
}

/**
 * @typedef {{porta: number, token: string, pid: number}} IdentidadePonteAmbitusFake
 */

/**
 * Lê e confere o arquivo da ponte como o cliente real (`SummaBridge`):
 * JSON `{version:1, port, token, pid}` com modo 0600 (dono lê/escreve só).
 * @param {string} caminhoPonte @returns {IdentidadePonteAmbitusFake}
 */
export function lerIdentidadePonteAmbitusFake(caminhoPonte) {
  if (!existsSync(caminhoPonte)) {
    throw new ErroClienteAmbitusFake('ERRO_PONTE_AUSENTE',
      `ponte=${caminhoPonte}; esperado ambitus-bridge.json escrito pelo host (ouvinte fora do ar?)`);
  }
  const modo = statSync(caminhoPonte).mode & 0o777;
  /* No Windows o modo POSIX não vale (o host da fiel registra o mesmo:
     `catch { /* no Windows o modo não vale *\/ }` — e o Node reporta 0666
     para qualquer arquivo gravável; exigir 0600 ali recusaria sempre. */
  if (process.platform !== 'win32' && modo !== 0o600) {
    throw new ErroClienteAmbitusFake('ERRO_PONTE_MODO',
      `modo=${modo.toString(8)} em ${caminhoPonte}; esperado 600`);
  }
  let bruto;
  try {
    bruto = JSON.parse(readFileSync(caminhoPonte, 'utf8'));
  } catch (erro) {
    throw new ErroClienteAmbitusFake('ERRO_PONTE_JSON',
      `ponte=${caminhoPonte}; esperado JSON {version,port,token,pid}: ${erro instanceof Error ? erro.message : String(erro)}`);
  }
  const porta = Number(bruto?.port);
  const token = typeof bruto?.token === 'string' ? bruto.token : '';
  if (!Number.isInteger(porta) || porta <= 0 || !token) {
    throw new ErroClienteAmbitusFake('ERRO_PONTE_IDENTIDADE',
      `porta=${String(bruto?.port)} token=${token ? 'presente' : 'ausente'}; esperado porta positiva e token não vazio`);
  }
  return {porta, token, pid: Number(bruto?.pid) || 0};
}

/** Espera o arquivo da ponte aparecer (o host sobe depois da janela). */
export async function esperarPonteAmbitusFake(caminhoPonte, limiteMs = 60000) {
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    if (existsSync(caminhoPonte)) return lerIdentidadePonteAmbitusFake(caminhoPonte);
    await new Promise((resolver) => setTimeout(resolver, 250));
  }
  throw new ErroClienteAmbitusFake('ERRO_PONTE_TEMPO',
    `ponte=${caminhoPonte}; esperado arquivo em ${limiteMs} ms`);
}

/**
 * O cliente fake diante da ponte: um fetch por rota, com o token fiel.
 * @param {{identidade: IdentidadePonteAmbitusFake, sinal?: AbortSignal}} deps
 */
export function criarClienteAmbitusFake({identidade, sinal}) {
  const base = `http://127.0.0.1:${identidade.porta}`;
  /**
   * @param {string} caminhoRota @param {RequestInit} init @returns {Promise<{status: number, corpo: any}>}
   */
  async function chamar(caminhoRota, init) {
    const resposta = await fetch(`${base}${caminhoRota}`, {
      ...init,
      headers: {'x-summa-token': identidade.token, ...(init.headers || {})},
      signal: sinal,
    });
    const texto = await resposta.text();
    let corpo = null;
    try { corpo = texto ? JSON.parse(texto) : null; } catch { corpo = {bruto: texto}; }
    return {status: resposta.status, corpo};
  }

  return {
    /** Long-poll fiel: segura até o host pedir a página (ou 204/409). */
    async pedidoPagina({sabeAbrir = false} = {}) {
      const {status, corpo} = await chamar(sabeAbrir ? '/pedido-pagina?sabe=abrir' : '/pedido-pagina', {method: 'GET'});
      if (status === 204) return {tipo: 'vazio'};
      if (status === 409) return {tipo: 'substituido'};
      if (status !== 200 || typeof corpo?.pedido !== 'string') {
        throw new ErroClienteAmbitusFake('ERRO_PEDIDO_PAGINA',
          `status=${status} corpo=${JSON.stringify(corpo)}; esperado 200 {pedido}, 204 ou 409`);
      }
      return 'abrir' in corpo ? {tipo: 'abrir', pedido: corpo.pedido, abrir: corpo.abrir} : {tipo: 'pedido', pedido: corpo.pedido};
    },

    /**
     * Conta como foi a abertura da página (`openAnswerJson` do Ambitus).
     * @param {string} pedido @param {Record<string, unknown>} desfecho `{aberto, caminho, pagina, exata}` ou `{erro}`
     */
    async responderAbertura(pedido, desfecho) {
      return chamar('/pagina-atual', {
        method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({pedido, ...desfecho}),
      });
    },

    /**
     * Entrega a página pedida (`/pagina-atual` fiel): o PNG sintético com o
     * caminho absoluto do `.xopp` sintético.
     * @param {{pedido: string, caminho: string, pagina?: number, nome?: string, png: Uint8Array}} pagina
     */
    async responderPagina({pedido, caminho, pagina = 1, nome = 'Caderno Sintético', png}) {
      const {status, corpo} = await chamar('/pagina-atual', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({pedido, caminho, pagina, nome, png: Buffer.from(png).toString('base64')}),
      });
      if (status !== 200) {
        throw new ErroClienteAmbitusFake('ERRO_PAGINA_ATUAL',
          `status=${status} corpo=${JSON.stringify(corpo)}; esperado 200 {ok:true} para pedido=${pedido}`);
      }
      return corpo;
    },

    /**
     * Manda a página ao chat lateral (`/mandar-pagina` fiel).
     * @param {{caminho: string, pagina?: number, nome?: string, png?: Uint8Array, paginaId?: string, recorte?: Record<string, number>}} pagina
     */
    async mandarPagina({caminho, pagina = 1, nome = 'Caderno Sintético', png, paginaId, recorte}) {
      const {status, corpo} = await chamar('/mandar-pagina', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({
          caminho, pagina, nome, paginaId, recorte,
          ...(png ? {png: Buffer.from(png).toString('base64')} : {}),
        }),
      });
      if (status !== 200) {
        throw new ErroClienteAmbitusFake('ERRO_MANDAR_PAGINA',
          `status=${status} corpo=${JSON.stringify(corpo)}; esperado 200 {ok:true}`);
      }
      return corpo;
    },

    /**
     * Lê a tinta (`/ler-tinta` fiel): traços sintéticos em PNG.
     * @param {Uint8Array} png @param {{token?: string}} [opcoes]
     */
    async lerTinta(png, opcoes = {}) {
      const resposta = await fetch(`${base}/ler-tinta`, {
        method: 'POST',
        headers: {
          'x-summa-token': opcoes.token ?? identidade.token,
          'content-type': 'image/png',
        },
        body: Buffer.from(png),
        signal: sinal,
      });
      const texto = await resposta.text();
      let corpo = null;
      try { corpo = texto ? JSON.parse(texto) : null; } catch { corpo = {bruto: texto}; }
      return {status: resposta.status, corpo};
    },
  };
}

/**
 * O roteiro completo da prova (CLI e teste): identidade → token errado
 * recusado → tinta lida → página mandada → laço de poll/resposta.
 * @param {{caminhoPonte: string, caminhoXopp: string, registrarMarco: (marco: Record<string, unknown>) => void, sinal?: AbortSignal, aoReceberPedido?: (pedido: string) => void}} opcoes
 */
export async function roteiroClienteAmbitusFake({caminhoPonte, caminhoXopp, registrarMarco, sinal, aoReceberPedido}) {
  const identidade = await esperarPonteAmbitusFake(caminhoPonte);
  registrarMarco({evento: 'ponte', porta: identidade.porta, pid: identidade.pid});
  const cliente = criarClienteAmbitusFake({identidade, sinal});
  /* O executor do porte canonicaliza o `caminho` da página; postar o
     caminho-real faz cartão e miniatura casarem na mesma chave mesmo sob
     diretório com symlink (TMPDIR do macOS). */
  let caminhoReal = caminhoXopp;
  try { caminhoReal = realpathSync(caminhoXopp); } catch { /* mantém o recebido */ }
  registrarMarco({evento: 'caminho', recebido: caminhoXopp, postado: caminhoReal});
  const png = pngSinteticoAmbitus();

  const recusado = await cliente.lerTinta(png, {token: 'token-errado-do-cliente-fake'});
  registrarMarco({evento: 'token-errado', status: recusado.status, reason: recusado.corpo?.reason ?? null});
  if (recusado.status !== 403) {
    throw new ErroClienteAmbitusFake('ERRO_TOKEN_ACEITO',
      `status=${recusado.status}; esperado 403 para token errado`);
  }

  const leitura = await cliente.lerTinta(png);
  registrarMarco({evento: 'ler-tinta', status: leitura.status, texto: leitura.corpo?.text ?? null, reason: leitura.corpo?.reason ?? null});
  if (leitura.status !== 200 || typeof leitura.corpo?.text !== 'string' || !leitura.corpo.text) {
    throw new ErroClienteAmbitusFake('ERRO_LEITURA_TINTA',
      `status=${leitura.status} corpo=${JSON.stringify(leitura.corpo)}; esperado 200 {text} do lerTintaAmbitus da webview`);
  }

  const envio = await cliente.mandarPagina({caminho: caminhoReal, pagina: 1, png});
  registrarMarco({evento: 'mandar-pagina', status: 200, ok: envio?.ok === true, reason: envio?.reason ?? null});
  if (envio?.ok !== true) {
    throw new ErroClienteAmbitusFake('ERRO_MANDAR_PAGINA',
      `corpo=${JSON.stringify(envio)}; esperado {ok:true}`);
  }

  /* Laço do poller fiel: cada pedido do Conferir é respondido com a página
     sintética até o chamador abortar (SIGTERM da prova). */
  for (;;) {
    if (sinal?.aborted) return;
    const desfecho = await cliente.pedidoPagina().catch((erro) => {
      if (sinal?.aborted) return null;
      throw erro;
    });
    if (!desfecho || sinal?.aborted) return;
    if (desfecho.tipo !== 'pedido') {
      registrarMarco({evento: 'poll-fim', tipo: desfecho.tipo});
      continue;
    }
    registrarMarco({evento: 'passo-pedido-recebido', pedido: desfecho.pedido});
    aoReceberPedido?.(desfecho.pedido);
    await cliente.responderPagina({pedido: desfecho.pedido, caminho: caminhoReal, png});
    registrarMarco({evento: 'pagina-atual-enviada', pedido: desfecho.pedido});
  }
}

/** CLI: argumentos nomeados; uso errado vira erro com recebido × esperado. */
async function principal(argv) {
  /** @type {Record<string, string>} */
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const valor = argv[i + 1];
    if (!flag.startsWith('--') || valor === undefined || valor.startsWith('--')) {
      throw new ErroClienteAmbitusFake('ERRO_USO',
        `args=${argv.join(' ')}; esperado --ponte <ambitus-bridge.json> --xopp <caderno.xopp> [--saida <jsonl>]`);
    }
    args[flag.slice(2)] = valor;
    i += 1;
  }
  if (!args.ponte || !args.xopp) {
    throw new ErroClienteAmbitusFake('ERRO_USO',
      `ponte=${args.ponte ?? '(ausente)'} xopp=${args.xopp ?? '(ausente)'}; esperado --ponte e --xopp`);
  }
  const controlador = new AbortController();
  process.on('SIGTERM', () => controlador.abort());
  process.on('SIGINT', () => controlador.abort());
  /** @param {Record<string, unknown>} marco */
  const registrarMarco = (marco) => {
    const linha = JSON.stringify({...marco, em: new Date().toISOString()});
    process.stdout.write(`${linha}\n`);
    if (args.saida) appendFileSync(args.saida, `${linha}\n`);
  };
  await roteiroClienteAmbitusFake({
    caminhoPonte: path.resolve(args.ponte),
    caminhoXopp: path.resolve(args.xopp),
    registrarMarco,
    sinal: controlador.signal,
  });
}

const caminhoDesteArquivo = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === caminhoDesteArquivo) {
  principal(process.argv.slice(2)).then(
    () => { process.exitCode = 0; },
    (erro) => {
      console.error(erro instanceof Error ? erro.message : String(erro));
      process.exitCode = 1;
    },
  );
}
