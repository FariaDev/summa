// @ts-check
/* Host OpenCode — estado "Conectado" dos provedores curados no painel
   `#cfg-opencode-providers` pelo fake/semente existentes (item 11): `connections`
   sintéticas em `fake-seed.json` (`FAKE_OPENCODE_SEED`), sem credencial real, e
   a tela `opencode-provedores-conectado` no runner `capturar-par-tela`/`par-telas`.
   Não abre app nem roda captura; o fake sobe só em processo/CLI de teste.

   Citações 1.5.3 (arquivo:linha):
   - `GET /api/integration` lido pelo host (desk/opencode-providers-host.cjs:82,103);
   - `statusOf` marca `type: 'credential'`/`'env'` como `connected`
     (desk/src/opencode-providers-state.mjs:90-96,115-123); `providerView`
     (desk/src/opencode-providers-state.mjs:216-223);
   - texto "Conectado" (desk/src/locales/pt-BR.json:3300) e linha conectada sem
     botão "Entrar" (desk/src/opencode-providers.mjs:71-75,318,323-329);
   - painel em `#cfg-opencode-providers` com lista role=list
     (desk/index.html:604,634; desk/src/opencode-providers.mjs:403). */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {providerView} from '../casca-real/src/opencode-providers-state.mjs';
import {opcoesAmbienteDaTela} from '../scripts/capturar-par-tela.mjs';
import {NOMES_TELAS, TELAS} from '../scripts/par-telas/index.mjs';
import {
  INSTANTE_CONGELADO_MS, conferirEstadoTravado, montarEstadoTravado,
} from '../scripts/semente-estado-travado.mjs';

const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const FAKE = path.join(RAIZ_TAURI, 'testes-fakes', 'fake-opencode.mjs');
const INSTANTE = INSTANTE_CONGELADO_MS;
const CONEXOES = Object.freeze({
  openai: Object.freeze([Object.freeze({type: 'credential', id: 'cred_sintetica_openai', label: 'Conta sintética', method: 'oauth'})]),
  xai: Object.freeze([Object.freeze({type: 'credential', id: 'cred_sintetica_xai', label: 'Conta sintética', method: 'oauth'})]),
});
const PASTA_COFRE = 'cofre-sintetico-do-par';

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'opencode-host-conectado-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

async function comBaseAsync(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'opencode-host-conectado-'));
  try {
    return await usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

function linha(caminho, tag, texto, attrs = {}) {
  return {caminho, tag, texto, attrs, rect: [0, 0, 10, 10], estilo: {}};
}

function esperaErro(fn, padroes, rotulo) {
  assert.throws(fn, (erro) => {
    for (const padrao of padroes) assert.match(erro.message, padrao, `${rotulo}: ${erro.message}`);
    return true;
  }, rotulo);
}

function encerrarFilho(filho) {
  return new Promise((resolve) => {
    if (filho.exitCode !== null || filho.signalCode !== null) { resolve(); return; }
    filho.once('exit', () => resolve());
    filho.kill('SIGTERM');
    const forca = setTimeout(() => {
      try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
    }, 2000);
    forca.unref?.();
  });
}

test('semente opencode-host conectados: fake-seed.json com connections sintéticas nos dois lados, mesmo hash e fora da projeção', () => {
  for (const tema of ['claro', 'escuro']) {
    comBase((base) => {
      const fiel = montarEstadoTravado('opencode-host', {lado: 'fiel', raiz: path.join(base, 'fiel'), tema, instanteMs: INSTANTE, conectados: ['openai', 'xai']});
      const porte = montarEstadoTravado('opencode-host', {lado: 'porte', raiz: path.join(base, 'porte'), tema, instanteMs: INSTANTE, conectados: ['openai', 'xai']});
      const padrao = montarEstadoTravado('opencode-host', {lado: 'fiel', raiz: path.join(base, 'padrao'), tema, instanteMs: INSTANTE});
      assert.equal(fiel.hash, porte.hash, 'mesmo hash lógico fiel x porte com connections');
      assert.equal(fiel.hash, padrao.hash, 'connections fica fora da projeção (hash igual ao default)');
      for (const montado of [fiel, porte]) {
        const config = JSON.parse(readFileSync(path.join(montado.raiz, 'config.json'), 'utf8'));
        const vault = path.join(montado.raiz, PASTA_COFRE);
        assert.equal(config.vaultPath, vault, `${montado.lado}: vaultPath na pasta final determinística do cofre (sem o sufixo mkdtemp)`);
        assert.equal(existsSync(vault), true, `${montado.lado}: pasta do cofre dentro da base isolada`);
      }
      assert.equal(conferirEstadoTravado({nome: 'opencode-host', lado: 'fiel', raiz: fiel.raiz, hashDeclarado: fiel.hash}).ok, true, 'fiel confere no disco');
      assert.equal(conferirEstadoTravado({nome: 'opencode-host', lado: 'porte', raiz: porte.raiz, hashDeclarado: porte.hash}).ok, true, 'porte confere no disco');
      for (const lado of [fiel, porte]) {
        const caminho = path.join(lado.raiz, 'fake-seed.json');
        assert.equal(existsSync(caminho), true, `${lado.lado}: fake-seed.json escrito na raiz`);
        const texto = readFileSync(caminho, 'utf8');
        assert.deepEqual(JSON.parse(texto), {connections: CONEXOES}, `${lado.lado}: connections dos dois curados`);
        assert.doesNotMatch(texto, /sk-|Bearer|access_token|refresh_token|secret/i, `${lado.lado}: sem credencial real`);
      }
      assert.equal(existsSync(path.join(padrao.raiz, 'fake-seed.json')), false, 'sem conectados o fake-seed.json não é escrito');
    });
  }
});

test('semente opencode-host conectados: provedor fora dos curados, valor não-lista e lista vazia nomeiam recebido e esperado', () => {
  comBase((base) => {
    esperaErro(() => montarEstadoTravado('opencode-host', {lado: 'fiel', raiz: path.join(base, 'a'), instanteMs: INSTANTE, conectados: ['anthropic']}),
      [/conectados=\["anthropic"\]/, /recebido inválido/, /esperado.*openai.*xai/], 'provedor fora dos curados');
    esperaErro(() => montarEstadoTravado('opencode-host', {lado: 'porte', raiz: path.join(base, 'b'), instanteMs: INSTANTE, conectados: 'openai'}),
      [/conectados="openai"/, /recebido inválido/, /esperado/], 'valor não-lista');
    esperaErro(() => montarEstadoTravado('opencode-host', {lado: 'fiel', raiz: path.join(base, 'c'), instanteMs: INSTANTE, conectados: []}),
      [/conectados=\[\]/, /recebido inválido/, /esperado/], 'lista vazia');
  });
});

test('tela opencode-provedores-conectado: registrada com conectados, escopo e FAKE_OPENCODE_SEED nos dois lados', () => {
  assert.ok(NOMES_TELAS.includes('opencode-provedores-conectado'), 'tela registrada em par-telas/index.mjs');
  const definicao = TELAS['opencode-provedores-conectado'];
  assert.equal(definicao.id, 'opencode-provedores-conectado', 'id da definição');
  assert.equal(definicao.estado, 'opencode-host', 'estado travado opencode-host');
  assert.deepEqual(definicao.opcoesEstado.conectados, ['openai', 'xai'], 'opções semânticas conectados');
  assert.equal(definicao.escopo.descricao, '#cfg-opencode-providers', 'escopo do painel');
  assert.equal(typeof definicao.fiel, 'function', 'fluxo fiel');
  assert.ok(Array.isArray(definicao.porte.ops), 'porte.ops');
  esperaErro(() => definicao.validar([], {lado: 'fiel'}), [/recebido/, /esperado/], 'validador recusa despejo vazio');
  comBase((base) => {
    const fiel = montarEstadoTravado('opencode-host', {...definicao.opcoesEstado, lado: 'fiel', raiz: path.join(base, 'fiel'), tema: 'claro', instanteMs: INSTANTE});
    const porte = montarEstadoTravado('opencode-host', {...definicao.opcoesEstado, lado: 'porte', raiz: path.join(base, 'porte'), tema: 'claro', instanteMs: INSTANTE});
    assert.equal(fiel.hash, porte.hash, 'hash fiel x porte com as opções da tela');
    for (const [lado, montado] of [['fiel', fiel], ['porte', porte]]) {
      const ambiente = opcoesAmbienteDaTela(definicao, lado, {tema: 'claro', raiz: montado.raiz});
      assert.equal(ambiente.FAKE_OPENCODE_SEED, path.join(montado.raiz, 'fake-seed.json'), `${lado}: FAKE_OPENCODE_SEED aponta o fake-seed`);
      assert.equal(existsSync(path.join(montado.raiz, 'fake-seed.json')), true, `${lado}: fake-seed.json presente`);
    }
  });
});

test('fake executável lê connections do FAKE_OPENCODE_SEED e providerView 1.5.3 dá os curados "connected"', async () => {
  await comBaseAsync(async (base) => {
    const raiz = path.join(base, 'fiel');
    montarEstadoTravado('opencode-host', {lado: 'fiel', raiz, tema: 'claro', instanteMs: INSTANTE, conectados: ['openai', 'xai']});
    const env = {PATH: process.env.PATH || '', HOME: base, TMPDIR: base, FAKE_OPENCODE_SEED: path.join(raiz, 'fake-seed.json')};
    const filho = spawn(process.execPath, [FAKE, 'serve'], {env, stdio: ['ignore', 'pipe', 'pipe']});
    let saida = '';
    let erro = '';
    filho.stderr.on('data', (pedaco) => { erro += String(pedaco); });
    let url = '';
    try {
      url = await new Promise((resolve, reject) => {
        const limite = setTimeout(() => reject(new Error(`fake serve não anunciou a URL em 10 s (saída: ${saida.slice(-200)}; erro: ${erro.slice(-200)})`)), 10000);
        let anunciou = false;
        filho.stdout.on('data', (pedaco) => {
          saida += String(pedaco);
          const achado = /server listening on (http:\/\/\S+)/.exec(saida);
          if (achado && !anunciou) { anunciou = true; clearTimeout(limite); resolve(achado[1]); }
        });
        filho.on('error', (falha) => { clearTimeout(limite); reject(falha); });
        filho.on('exit', (codigo) => {
          if (!anunciou) { clearTimeout(limite); reject(new Error(`fake serve saiu antes de anunciar (código ${codigo}; erro: ${erro.slice(-200)})`)); }
        });
      });
      const resposta = await fetch(`${url}/api/integration`);
      assert.equal(resposta.status, 200, 'GET /api/integration responde 200 sem senha');
      const payload = await resposta.json();
      const porId = new Map((payload.data || []).map((item) => [item.id, item]));
      assert.deepEqual(porId.get('openai')?.connections, CONEXOES.openai, 'openai com a connection sintética semeada');
      assert.deepEqual(porId.get('xai')?.connections, CONEXOES.xai, 'xai com a connection sintética semeada');
      assert.deepEqual(porId.get('opencode-go')?.connections, [], 'provedor não semeado segue sem connections');
      const vista = providerView(payload);
      assert.deepEqual(vista.providers.map((p) => [p.id, p.status]), [['openai', 'connected'], ['xai', 'connected']], 'providerView 1.5.3 marca os curados como connected');
      assert.equal(vista.providers.every((p) => p.environment === false), true, 'credential sintética não vira variável de ambiente');
    } finally {
      await encerrarFilho(filho);
    }
  });
});

test('validador opencode-provedores-conectado: exige painel, role=list, 2× "Conectado" e nenhum "Não conectado"/"Entrar"', () => {
  const validar = TELAS['opencode-provedores-conectado'].validar;
  const raiz = 'body>dialog:nth-of-type(1)>form>section>div:nth-of-type(3)>div';
  const bom = [
    linha('body>dialog:nth-of-type(1)>form>section>div:nth-of-type(3)', 'div', '', {id: 'cfg-opencode-providers'}),
    linha(`${raiz}>div:nth-of-type(1)`, 'div', ''),
    linha(`${raiz}>div:nth-of-type(1)>span`, 'span', 'Entrar com uma conta'),
    linha(`${raiz}>div:nth-of-type(1)>button`, 'button', 'Verificar de novo'),
    linha(`${raiz}>p`, 'p', 'As contas ficam no OpenCode, nunca na Summa.'),
    linha(`${raiz}>div:nth-of-type(2)`, 'div', '', {role: 'list'}),
    linha(`${raiz}>div:nth-of-type(2)>div:nth-of-type(1)`, 'div', ''),
    linha(`${raiz}>div:nth-of-type(2)>div:nth-of-type(1)>div>span:nth-of-type(1)`, 'span', 'ChatGPT'),
    linha(`${raiz}>div:nth-of-type(2)>div:nth-of-type(1)>div>span:nth-of-type(2)`, 'span', 'OpenAI'),
    linha(`${raiz}>div:nth-of-type(2)>div:nth-of-type(1)>div>span:nth-of-type(3)>span:nth-of-type(1)`, 'span', 'Conectado'),
    linha(`${raiz}>div:nth-of-type(2)>div:nth-of-type(2)`, 'div', ''),
    linha(`${raiz}>div:nth-of-type(2)>div:nth-of-type(2)>div>span:nth-of-type(1)`, 'span', 'Grok'),
    linha(`${raiz}>div:nth-of-type(2)>div:nth-of-type(2)>div>span:nth-of-type(2)`, 'span', 'xAI'),
    linha(`${raiz}>div:nth-of-type(2)>div:nth-of-type(2)>div>span:nth-of-type(3)>span:nth-of-type(1)`, 'span', 'Conectado'),
    linha(`${raiz}>details>summary`, 'summary', 'Outro serviço (navegador ou chave de API)'),
  ];
  assert.doesNotThrow(() => validar(bom, {lado: 'fiel'}), 'despejo bom passa');
  const semRaiz = bom.filter((l) => l.attrs?.id !== 'cfg-opencode-providers');
  esperaErro(() => validar(semRaiz, {lado: 'fiel'}), [/recebido/, /esperado/, /cfg-opencode-providers/], 'sem #cfg-opencode-providers');
  const semLista = bom.filter((l) => l.attrs?.role !== 'list');
  esperaErro(() => validar(semLista, {lado: 'porte'}), [/recebido/, /esperado/, /role=list/], 'sem role=list');
  const semXai = bom.filter((l) => l.texto !== 'Grok' && l.texto !== 'xAI');
  esperaErro(() => validar(semXai, {lado: 'fiel'}), [/recebido/, /esperado/, /Grok/, /xAI/], 'sem o curado xAI');
  let removidos = 0;
  const umConectado = bom.filter((l) => l.texto !== 'Conectado' || (++removidos > 1));
  assert.equal(umConectado.filter((l) => l.texto === 'Conectado').length, 1, 'recorte com um só status Conectado');
  esperaErro(() => validar(umConectado, {lado: 'fiel'}), [/recebido 1 status "Conectado"/, /esperado 2/], 'só um Conectado');
  const comNaoConectado = [...bom, linha(`${raiz}>div:nth-of-type(2)>div:nth-of-type(1)>div>span:nth-of-type(3)>span:nth-of-type(1)`, 'span', 'Não conectado')];
  esperaErro(() => validar(comNaoConectado, {lado: 'fiel'}), [/recebido.*Não conectado/, /esperado nenhum/], 'status Não conectado junto');
  const comEntrar = [...bom, linha(`${raiz}>div:nth-of-type(2)>div:nth-of-type(1)>button`, 'button', 'Entrar')];
  esperaErro(() => validar(comEntrar, {lado: 'porte'}), [/recebido.*Entrar/, /esperado nenhum/, /status.*connected|conectad/], 'botão Entrar em linha conectada');
});
