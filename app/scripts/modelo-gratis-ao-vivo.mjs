// @ts-check
/* Modelo grátis escolhido AO VIVO (regra do projeto de 16/12: nada do
   mundo externo fixo no script — o `opencode/muse-ember-1.1-free`
   deixou de ser grátis e travou capturas por horas). O módulo recebe
   o JSON do `GET /api/model` da cópia do login e devolve o modelo
   custo-zero a usar: input, output e cache (leitura e escrita) = 0, o
   mesmo critério do custo-zero.json das fatias opencode; ordem
   determinística (provider/id por código de caractere — a ordem crua
   do serve varia entre processos, medido na fatia opencode-catalogo);
   sem custo zero, erro nomeado com o valor recebido e o formato
   esperado, sem contorno de recuperação (lista vazia se reporta, não
   se contorna). Filtro opcional de imagem (`{imagem: true}`): exige
   `capabilities.input` incluindo 'image' (o xournal-e2e envia a
   captura) — o filtro que vivia duplicado em xournal-sintetico.mjs
   foi unificado aqui. `modeloGratisDaCopia` sobe um `opencode serve`
   efêmero com XDG_* apontando só para a cópia, lê o /api/model e
   aplica a mesma escolha. Nenhum prompt é enviado; a senha do serve
   só existe no ambiente do filho, nunca impressa. */
import {randomBytes} from 'node:crypto';
import {existsSync, mkdirSync, mkdtempSync, rmSync} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';

import {ambienteIsolado, criarBaseIsolada, lancarAppIsolado, registrarRaizDaProva} from './isolamento-captura.mjs';

/** Erro nomeado: o /api/model recebido não tem nenhum modelo custo-zero. */
export class ErroSemModeloGratis extends Error {
  /**
   * @param {string} mensagem corpo com o valor recebido e o formato esperado
   */
  constructor(mensagem) {
    super(`ERRO_SEM_MODELO_GRATIS: ${mensagem}`);
    this.codigo = 'ERRO_SEM_MODELO_GRATIS';
  }
}

/**
 * Faixa de custo corrente de um modelo do /api/model (`cost` vem como
 * objeto ou como array de faixas; a primeira é a corrente). Número
 * ausente ou não numérico vira null: custo desconhecido nunca conta
 * como zero.
 * @param {{cost?: unknown}} bruto
 * @returns {{input: number|null, output: number|null, cacheLeitura: number|null, cacheEscrita: number|null}}
 */
function faixaDeCusto(bruto) {
  const custo = Array.isArray(bruto?.cost) ? bruto.cost[0] : bruto?.cost;
  const numeroOuNulo = (valor) => (typeof valor === 'number' && Number.isFinite(valor) ? valor : null);
  return {
    input: numeroOuNulo(custo?.input),
    output: numeroOuNulo(custo?.output),
    cacheLeitura: numeroOuNulo(custo?.cache?.read),
    cacheEscrita: numeroOuNulo(custo?.cache?.write),
  };
}

/**
 * Custo zero é o critério do custo-zero.json das fatias opencode:
 * input, output e cache (leitura e escrita) todos 0. Cache ausente
 * conta como 0; input/output ausente é custo desconhecido e reprova.
 * @param {ReturnType<faixaDeCusto>} faixa @returns {boolean}
 */
const custoZero = (faixa) => [faixa.input, faixa.output, faixa.cacheLeitura ?? 0, faixa.cacheEscrita ?? 0]
  .every((numero) => numero === 0);

/**
 * O modelo declara entrada de imagem nas capacidades
 * (`capabilities.input` inclui 'image')?
 * @param {{capabilities?: unknown}} bruto @returns {boolean}
 */
function temEntradaImagem(bruto) {
  const capacidades = /** @type {{input?: unknown}} */ (bruto?.capabilities);
  return Array.isArray(capacidades?.input) && capacidades.input.includes('image');
}

/**
 * A lista `data` do /api/model (aceita o corpo completo ou a lista
 * direto). Fora do formato, erro com o valor recebido e o esperado.
 * @param {unknown} catalogo @returns {unknown[]}
 */
function listaDoCatalogo(catalogo) {
  const recebido = /** @type {{data?: unknown}|null} */ (catalogo);
  const dados = Array.isArray(recebido?.data) ? recebido.data : (Array.isArray(catalogo) ? catalogo : null);
  if (dados === null) {
    throw new Error(`ERRO_CATALOGO_MODELO: /api/model recebido ${JSON.stringify(catalogo)?.slice(0, 300) ?? '(ilegível)'}`
      + '; esperado JSON {data: [{providerID, id, name, cost: {input, output, cache: {read, write}}}]} ou a lista data direto');
  }
  return dados;
}

/**
 * Os modelos custo-zero do /api/model em ordem determinística
 * (provider/id por código de caractere): a ordem crua do serve varia
 * entre processos, a escolha não pode variar com ela. Com
 * `exigirImagem`, só entram os que declaram entrada de imagem.
 * @param {unknown[]} dados @param {boolean} exigirImagem
 * @returns {{provider: string, id: string, name: string, idCompleto: string}[]}
 */
function listarCandidatos(dados, exigirImagem) {
  /** @type {{provider: string, id: string, name: string, idCompleto: string}[]} */
  const candidatos = [];
  for (const bruto of dados) {
    const modelo = /** @type {{providerID?: unknown, id?: unknown, modelID?: unknown, name?: unknown, capabilities?: unknown}} */ (bruto);
    const provider = typeof modelo?.providerID === 'string' ? modelo.providerID : '';
    const id = typeof modelo?.id === 'string' ? modelo.id : (typeof modelo?.modelID === 'string' ? modelo.modelID : '');
    if (!provider || !id || !custoZero(faixaDeCusto(modelo))) continue;
    if (exigirImagem && !temEntradaImagem(modelo)) continue;
    const nome = typeof modelo?.name === 'string' && modelo.name !== '' ? modelo.name : id;
    candidatos.push({provider, id, name: nome, idCompleto: `${provider}/${id}`});
  }
  candidatos.sort((a, b) => (a.idCompleto < b.idCompleto ? -1 : a.idCompleto > b.idCompleto ? 1 : 0));
  return candidatos;
}

/**
 * Resumo compacto do catálogo recebido para a mensagem de erro: cada
 * modelo com os custos que o reprovaram como grátis (e, com filtro de
 * imagem, se declara entrada de imagem).
 * @param {unknown[]} dados @param {boolean} exigirImagem @returns {string}
 */
function resumoDeCustos(dados, exigirImagem) {
  if (dados.length === 0) return 'lista vazia (data: [])';
  const porModelo = dados.map((bruto) => {
    const modelo = /** @type {{providerID?: unknown, id?: unknown, modelID?: unknown, capabilities?: unknown}} */ (bruto);
    const provider = typeof modelo?.providerID === 'string' ? modelo.providerID : '(?)';
    const id = typeof modelo?.id === 'string' ? modelo.id : (typeof modelo?.modelID === 'string' ? modelo.modelID : '(?)');
    const faixa = faixaDeCusto(modelo);
    const imagem = exigirImagem ? `,imagem=${temEntradaImagem(modelo)}` : '';
    return `${provider}/${id}(input=${faixa.input ?? '?'},output=${faixa.output ?? '?'}`
      + `,cacheLeitura=${faixa.cacheLeitura ?? '?'},cacheEscrita=${faixa.cacheEscrita ?? '?'}${imagem})`;
  });
  return `${dados.length} modelos: ${porModelo.join(', ')}`;
}

/**
 * Exige ao menos um candidato; sem nenhum, erro nomeado com o valor
 * recebido e o formato esperado — a regra é parar e reportar, não recorrer.
 * @param {{provider: string, id: string, name: string, idCompleto: string}[]} candidatos
 * @param {unknown[]} dados @param {boolean} exigirImagem
 */
function exigirCandidato(candidatos, dados, exigirImagem) {
  if (candidatos.length > 0) return;
  const filtro = exigirImagem ? " e entrada de imagem (capabilities.input inclui 'image')" : '';
  throw new ErroSemModeloGratis(`nenhum modelo com custo zero (input/output/cache = 0)${filtro} no /api/model;`
    + ` recebido: ${resumoDeCustos(dados, exigirImagem)}`
    + '; esperado: ao menos um modelo com cost {input: 0, output: 0, cache: {read: 0, write: 0}}'
    + (exigirImagem ? " e capabilities.input incluindo 'image'" : ''));
}

/**
 * Os modelos custo-zero do /api/model em ordem determinística.
 * @param {unknown} catalogo JSON do /api/model (corpo completo ou lista data)
 * @param {{imagem?: boolean}} [opcoes] `imagem: true` exige entrada de imagem
 * @returns {{provider: string, id: string, name: string, idCompleto: string}[]}
 */
export function modelosCustoZeroDoCatalogo(catalogo, opcoes = {}) {
  return listarCandidatos(listaDoCatalogo(catalogo), opcoes.imagem === true);
}

/**
 * O modelo grátis a usar: o primeiro custo-zero do /api/model em ordem
 * determinística (com `imagem: true`, só os que aceitam imagem). Sem
 * nenhum, erro nomeado com o valor recebido e o formato esperado.
 * @param {unknown} catalogo JSON do /api/model (corpo completo ou lista data)
 * @param {{imagem?: boolean}} [opcoes] `imagem: true` exige entrada de imagem
 * @returns {{provider: string, id: string, name: string, idCompleto: string}}
 */
export function escolherModeloGratis(catalogo, opcoes = {}) {
  const exigirImagem = opcoes.imagem === true;
  const dados = listaDoCatalogo(catalogo);
  const candidatos = listarCandidatos(dados, exigirImagem);
  exigirCandidato(candidatos, dados, exigirImagem);
  return candidatos[0];
}

/**
 * O modelo grátis ao vivo NA CÓPIA: sobe um `opencode serve` efêmero
 * com XDG_* da cópia (nunca os dados reais), lê o /api/model com
 * retentativa (o catálogo do serve nasce vazio no aquecimento e enche
 * em ~1 s — medido na fatia opencode-catalogo) e aplica a mesma
 * escolha pura. Devolve o modelo a usar e todos os custo-zero em ordem
 * determinística (para a cadeia de fallback dos scripts). Nenhum
 * prompt é enviado — é o portão antes de qualquer envio.
 * @param {string} copia pasta com xdg-data/xdg-config da cópia do login
 * @param {{binario?: string, imagem?: boolean}} [opcoes] binário do opencode (padrão ~/.opencode/bin/opencode; testes passam um fake); `imagem: true` exige entrada de imagem
 * @returns {Promise<{modelo: {provider: string, id: string, name: string, idCompleto: string}, candidatos: {provider: string, id: string, name: string, idCompleto: string}[]}>}
 */
export async function modeloGratisDaCopia(copia, opcoes = {}) {
  const exigirImagem = opcoes.imagem === true;
  const binario = typeof opcoes.binario === 'string' && opcoes.binario !== ''
    ? opcoes.binario : path.join(homedir(), '.opencode/bin/opencode');
  if (typeof copia !== 'string' || copia.trim() === '') {
    throw new Error(`ERRO_USO: copia=${JSON.stringify(copia)}; esperado caminho da pasta com xdg-data/xdg-config da cópia do login`);
  }
  if (!existsSync(binario)) throw new Error(`opencode não achado em ${binario} (binario=${JSON.stringify(opcoes.binario ?? null)})`);
  const baseServe = mkdtempSync(path.join(copia, 'iso-modelo-gratis-'));
  const iso = criarBaseIsolada('modelo-gratis-ao-vivo', baseServe);
  registrarRaizDaProva(iso, copia);
  const workspace = path.join(iso.base, 'workspace');
  mkdirSync(workspace, {recursive: true});
  const senha = randomBytes(32).toString('base64url');
  const env = ambienteIsolado(iso, {OPENCODE_DISABLE_AUTOUPDATE: '1'});
  env.XDG_DATA_HOME = path.join(copia, 'xdg-data');
  env.XDG_CONFIG_HOME = path.join(copia, 'xdg-config');
  for (const k of Object.keys(env)) {
    if (/^(OPENAI_API_KEY|OPENCODE_(API_KEY|CONFIG|CONFIG_DIR|CONFIG_CONTENT|MODELS_PATH|MODELS_URL|SERVER_PASSWORD)|SUMMA_NATIVO_FAKE_OPENCODE|LEARNING_DESK_(OPENCODE|RUNTIME))$/i.test(k)) delete env[k];
  }
  env.OPENCODE_PASSWORD = senha;
  const filho = lancarAppIsolado(iso, binario, ['serve', '--hostname', '127.0.0.1', '--port', '0'],
    {cwd: workspace, env, stdio: ['ignore', 'pipe', 'pipe']});
  let saida = '';
  const basePromessa = new Promise((resolve, rejeitar) => {
    const limite = setTimeout(() => rejeitar(new Error(`serve da cópia não anunciou a porta; saída=${saida.slice(-300)}`)), 45000);
    filho.stdout?.on('data', (pedaco) => {
      saida += String(pedaco);
      const achado = /listening on (http:\/\/127\.0\.0\.1:\d+)/.exec(saida);
      if (achado) { clearTimeout(limite); resolve(achado[1]); }
    });
  });
  try {
    const base = /** @type {string} */ (await basePromessa);
    const cred = Buffer.from(`opencode:${senha}`).toString('base64');
    let corpo = null;
    for (let tentativa = 0; tentativa < 30 && corpo === null; tentativa++) {
      const resp = await fetch(`${base}/api/model`, {headers: {Authorization: `Basic ${cred}`}});
      const lido = await resp.json().catch(() => null);
      if (Array.isArray(lido?.data) && lido.data.length > 0) corpo = lido;
      else await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    if (corpo === null) {
      throw new ErroSemModeloGratis(`/api/model da cópia não devolveu modelos em 30 leituras (base=${base});`
        + ' recebido: lista vazia (aquecimento); esperado: {data: [...]} com ao menos um custo zero'
        + (exigirImagem ? " e capabilities.input incluindo 'image'" : ''));
    }
    const dados = /** @type {unknown[]} */ (corpo.data);
    const candidatos = listarCandidatos(dados, exigirImagem);
    exigirCandidato(candidatos, dados, exigirImagem);
    return {modelo: candidatos[0], candidatos};
  } finally {
    try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
    await new Promise((resolve) => setTimeout(resolve, 1500));
    if (filho.exitCode === null) { try { filho.kill('SIGKILL'); } catch { /* já saiu */ } }
    await new Promise((resolve) => setTimeout(resolve, 500));
    rmSync(iso.base, {recursive: true, force: true});
  }
}
