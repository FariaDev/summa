// @ts-check
/* "Relatar um problema": porte de `triage-leak`, `triage-units` e
   `triage-host` da 1.5.3, com o que só existe no porte (o `desk.log` com o
   erro do tutor). Tudo aqui é inventado; o navegador é falso. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';

import {frasesDoRelato, linhasDoLog, modeloDoRelato, versaoDoRelato} from '../casca-real/relato-limpeza.mjs';
import {
  ENDERECO_DO_RELATO, PERMISSAO_DO_RELATO, aspasDoTerminal, comandoDoOpencode, enderecoDaIssue, lancadorDoOpencode, limiteDoEndereco,
  promptDoGratis,
} from '../casca-real/relato-saidas.mjs';
import {criarRelato, escolherGratisDoRelato} from '../casca-real/relato-shim.mjs';
import {CATALOGO_DO_LOG, redigirDetalheDoErro} from '../casca-real/tutor-falhas.mjs';
import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';

const CASA = '/Users/ana.secreta';
const SEGREDOS = {
  casa: CASA,
  usuario: 'ana.secreta',
  outraCasa: 'bia.oculta',
  runtime: 'MesaRuntimePrivada',
  vault: 'Cofre Particular da Ana',
  materia: 'Cálculo Sigiloso IV',
  materiaSolta: 'Física Confidencial',
  idMateria: 'calc-sigiloso',
  pdf: 'Prova Vazada do Professor Zé.pdf',
  pdfVirgula: 'Lista, Cálculo (1).pdf',
  caderno: 'estudo;a.xopp',
  captura: 'captura-do-caderno-da-ana.png',
  sessaoArquivo: '2026-10-21_abc',
  sessaoId: 'e7972879-610a-4ddf-b122-45dc3520cd4d',
  sessaoTitulo: 'Sessão sobre o divórcio dos meus pais',
  conversa: 'minha dúvida particular sobre a questão 7',
  resposta: 'a resposta do tutor fala da sua ansiedade',
  email: 'ana.secreta+usp@exemplo.invalid',
  chaveAnthropic: 'sk-ant-api03-VAZOUNOLOGabcdefghijklmnop',
  chaveGithub: 'ghp_VazamentoDoGithub1234567890abcdef',
  chaveCurta: 'oc-zen-CURTA42',
  bearer: 'tokenBearerVazado1234567890',
  jwt: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhbmEifQ.assinaturaVazada',
  senhaUrl: 'usuario:senhaVazada@proxy.interno.invalid',
  ip: '10.77.66.55',
  maquina: 'macbook-da-ana.local',
  empresa: 'empresa-secreta',
};
const s = SEGREDOS;

const linha = (/** @type {string} */ level, /** @type {string} */ area, /** @type {string} */ msg, /** @type {object} */ campos = {}) =>
  JSON.stringify({ts: '2026-12-23T10:00:00.000Z', level, area, msg, ...campos});

/** Cada segredo sozinho num erro do tutor, já com a redação que o porte aplica ao gravar. */
const LINHAS_DO_TUTOR = Object.values(s).flatMap((segredo) => [
  linha('warn', 'opencode', redigirDetalheDoErro(`tutor do livro: ${segredo}`)),
  linha('warn', 'opencode', redigirDetalheDoErro(`pedido isolado: simulado (grade): provider error HTTP 500 ${segredo}`)),
  linha('warn', 'opencode', redigirDetalheDoErro(`pedido isolado: pergunta do livro: ${segredo}: ${segredo}`)),
]);
const LINHAS_CRUAS = [
  linha('error', 'pdf', `não abriu ${CASA}/${s.vault}/${s.materia}/Sources/${s.pdf}: ENOENT`),
  linha('error', 'renderer', `TypeError: ${s.conversa} is not a function`),
  linha('error', 'renderer', `falhou com ${s.chaveAnthropic} e Authorization: Bearer ${s.bearer}`),
  linha('warn', 'rpc', `matéria ${s.materiaSolta} sem fonte; ${s.chaveGithub}; ${s.jwt}`),
  linha('error', 'session', `{"type":"message","role":"user","content":"${s.conversa}"}`),
  linha('error', s.materia, `área com nome`, {file: s.pdf, session: s.sessaoTitulo, [s.email]: s.email}),
  linha('error', 'desk', `casca_${s.idMateria}: ${s.empresa}`),
  linha('error', 'desk', `\uE000${s.materia}\uE001name\uE001${s.pdf}`),
  linha('error', 'desk', `\uE000study.saveFailed\uE001error\uE001${s.conversa}`),
  JSON.stringify({ts: s.sessaoTitulo, level: 'error', area: 'desk', msg: {texto: s.conversa}}),
  JSON.stringify({ts: '2026-12-23T10:00:00Z', level: s.usuario, area: 'desk', msg: s.conversa}),
  `Error: erro antigo em C:\\Users\\${s.outraCasa}\\Documents\\${s.pdfVirgula}`,
  `https://${s.senhaUrl}/ ${s.ip} ${s.maquina}`,
];

/** @param {Record<string, any>} [mudancas] */
function fatosDeProva(mudancas = {}) {
  return {
    versao: '0.9.1', tauri: '2.13.0', webview: '20618.1.15.10.2', sistema: 'macOS', sistemaVersao: '27.2', arquitetura: 'aarch64',
    vault: 'ok', tutorMd: true, learnerMd: false, dadosGravaveis: true, temporarioGravavel: true, log: '',
    comandos: ['casca_config_gravar'], ...mudancas,
  };
}

/** Relato com tudo falso em volta: o Rust, o navegador e a lista do Zen. @param {Record<string, any>} [opcoes] */
function montarRelato({fatos = fatosDeProva(), opencode = {encontrado: true, versao: '2.2.7'}, plataforma = 'darwin', pdfs = [3, 0], abrir = () => null, gratis = undefined} = {}) {
  /** @type {string[]} */
  const abertos = [];
  /** @type {string[]} */
  const falhas = [];
  const relato = criarRelato({
    invoke: async (comando, args) => {
      if (comando === 'casca_relato_fatos') { if (fatos instanceof Error) throw fatos; return fatos; }
      if (comando === 'casca_opencode_fatos') return opencode;
      if (comando === 'casca_relato_abrir') { abrir(); abertos.push(args.consulta); return null; }
      throw new Error(`comando inesperado: ${comando}`);
    },
    plataforma: () => plataforma, versao: () => '1.5.3', home: () => CASA, tutorBinario: () => `${CASA}/${s.runtime}/opencode/2.2.7/bin/opencode`,
    contarPdfs: async () => pdfs,
    gratisAoVivo: async () => gratis ?? [{id: 'big-pickle', policy: 'improve', policyKey: 'freeModels.policy.improve'}, {id: 'deepseek-v4.1-flash-free', policy: 'zero', policyKey: 'freeModels.policy.zero'}],
    catalogo: CATALOGO_DO_LOG, registrarFalha: (erro) => { falhas.push(String(erro)); },
  });
  return {relato, abertos, falhas};
}

/** Tudo o que sai, em todas as formas: texto, prompt, comando, base64 e endereço cru e decodificado. @param {any} result */
function todasAsFormas(result) {
  const {searchParams} = new URL(result.issue.url);
  const base64 = /FromBase64String\('([^']+)'\)/.exec(result.opencode.command || '')?.[1] || '';
  return [
    JSON.stringify(result), result.report, result.issue.url, decodeURIComponent(result.issue.url.replaceAll('+', ' ')),
    searchParams.get('title'), searchParams.get('body'), Buffer.from(base64, 'base64').toString('utf8'),
  ].join('\n');
}

/** @param {string} saida */
function semVazamento(saida) {
  const baixa = saida.toLowerCase();
  const formas = Object.entries(s).flatMap(([nome, valor]) => [
    [nome, valor], [nome, encodeURIComponent(valor)], [nome, new URLSearchParams({v: valor}).toString().slice(2)],
    [nome, JSON.stringify(valor).slice(1, -1)], [nome, valor.replace(/\.\w+$/, '')],
  ]);
  assert.deepEqual(formas.filter(([, valor]) => baixa.includes(valor.toLowerCase())).map(([nome]) => nome), []);
}

test('nenhum segredo do desk.log sai, sozinho ou no meio de um erro do tutor', async () => {
  const cruas = [...LINHAS_CRUAS, ...LINHAS_DO_TUTOR];
  assert.ok(cruas.join('\n').includes(s.email), 'a redação ao gravar deixa passar: a limpeza é a daqui');
  for (const plataforma of ['darwin', 'win32']) {
    for (let i = 0; i < cruas.length; i += 20) {
      const {relato} = montarRelato({plataforma, fatos: fatosDeProva({log: cruas.slice(i, i + 20).join('\n')})});
      const {ok, result} = await relato.triageReport({engine: 'opencode', model: 'opencode/big-pickle'});
      assert.equal(ok, true);
      assert.ok(result.opencode.command);
      semVazamento(todasAsFormas(result));
    }
  }
});

test('nenhum outro campo aceita texto livre', async () => {
  /* Um IP tem a forma de uma versão; os campos de versão vêm do Rust, não de texto. */
  for (const segredo of Object.values(s).filter((valor) => valor !== s.ip)) {
    const {relato} = montarRelato({
      fatos: fatosDeProva({
        versao: segredo, tauri: segredo, webview: segredo, sistema: segredo, sistemaVersao: segredo, arquitetura: segredo, vault: segredo,
        tutorMd: segredo, learnerMd: segredo, dadosGravaveis: segredo, temporarioGravavel: segredo, comandos: [segredo],
        log: linha('error', 'desk', `${segredo}: ${segredo}`),
      }),
      opencode: {encontrado: true, versao: `erro em ${segredo}`}, pdfs: /** @type {any} */ ([segredo, 2]),
    });
    for (const escolha of [{engine: segredo, model: segredo}, {engine: 'opencode', model: `${segredo}/gpt-5`}, {engine: 'opencode', model: `openai/${segredo}`}]) {
      const {ok, result} = await relato.triageReport(escolha);
      assert.equal(ok, true);
      semVazamento(todasAsFormas(result));
    }
  }
});

test('o relatório traz os campos previstos e só eles', async () => {
  const log = [
    linha('info', 'opencode', 'não entra'),
    linha('warn', 'opencode', `pedido isolado: simulado (pdf): HTTP 503 ${s.conversa}`),
    linha('error', 'renderer', 'casca_config_gravar: escrita falhou: No space left (os error 28) ENOSPC'),
  ].join('\n');
  const {result} = await montarRelato({fatos: fatosDeProva({log})}).relato.triageReport({engine: 'opencode', model: 'opencode/deepseek-v4.1-flash-free'});
  assert.equal(result.report, [
    '## Ambiente', '- Summa: 1.5.3', '- Porte: 0.9.1', '- Tauri: 2.13.0', '- WebView: 20618.1.15.10.2', '- Sistema: macOS 27.2 (aarch64)', '',
    '## Motores', '- OpenCode: 2.2.7', '', '## Motor e modelo em uso', '- opencode: opencode/deepseek-v4.1-flash-free', '',
    '## Doctor', '```', '✓ Tutor instalado: OpenCode', '✓ Vault / pasta de dados: existe', '✓ Política TUTOR.md: arquivo próprio',
    '✓ Política LEARNER.md: modelo do app', '✓ Matérias configuradas: 2 encontrada(s)', '✓ Fontes · <matéria 1>: 3 PDF(s) acessível(is)',
    '✗ Fontes · <matéria 2>: 0 PDF(s) acessível(is)', '✓ Persistência da Summa: grava', '✓ Diretório temporário: grava', '',
    '1 verificação(ões) precisa(m) de atenção.', '```', '', '## Últimos erros do desk.log (2)', '```',
    '2026-12-23T10:00:00.000Z warn [opencode] pedido isolado · simulado (pdf) · HTTP 503',
    '2026-12-23T10:00:00.000Z error [renderer] casca_config_gravar · os error 28 · ENOSPC', '```',
  ].join('\n'));
  assert.ok(new URL(result.issue.url).searchParams.get('body')?.endsWith(result.report), 'o endereço leva o texto que a pessoa viu');
});

test('a frase do app é reconhecida no log e sai sem o valor', () => {
  const [chave, bruto] = Object.entries(CATALOGO_DO_LOG).find(([nome, texto]) => /^err\./.test(nome) && /^[^{]{20,}\{\w+\}/.test(texto) && frasesDoRelato({[nome]: texto}).length) || [];
  assert.ok(chave && bruto);
  const mensagem = bruto.replace(/\{\w+(?::\w+)?\}/g, s.pdf);
  const [saida] = linhasDoLog(linha('error', 'rpc', mensagem), {catalogo: {[chave]: bruto}});
  assert.ok(saida.endsWith(bruto.replace(/\{\w+(?::\w+)?\}/g, '…')), saida);
  assert.match(linhasDoLog(linha('error', 'rpc', s.conversa), {catalogo: CATALOGO_DO_LOG})[0], /\(texto omitido\)$/);
  assert.equal(linhasDoLog(Array(50).fill(linha('error', 'rpc', 'x')).join('\n'), {catalogo: {}}).length, 20);
});

test('versão e modelo: o público passa, o próprio vira rótulo', () => {
  assert.deepEqual(['2.2.7', 'v1.19.5\n', 'opencode 2.3.0-beta', 'erro 1.2.3', ''].map(versaoDoRelato), ['2.2.7', '1.19.5', '2.3.0', '', '']);
  for (const publico of ['openai/gpt-5.5', 'openai/o3-mini', 'anthropic/claude-sonnet-5-5', 'xai/grok-4', 'opencode/minimax-m3-free', 'openrouter/qwen/qwen3-coder:free']) {
    assert.equal(modeloDoRelato(publico), publico);
  }
  assert.equal(modeloDoRelato('empresa-secreta/gpt-5'), '(modelo de provedor próprio)');
  assert.equal(modeloDoRelato('openai/gpt-empresa-secreta'), 'openai/(modelo fora da lista pública)');
  assert.equal(modeloDoRelato(`openai/${s.ip}`), 'openai/(modelo fora da lista pública)');
  assert.equal(modeloDoRelato(''), '(sem modelo escolhido)');
});

test('o corte do endereço não quebra caractere, %XX nem bloco de código', () => {
  for (const plataforma of ['darwin', 'win32']) {
    for (let desvio = 0; desvio < 12; desvio += 1) {
      const relatorio = `## Log\n\`\`\`\n${'a'.repeat(desvio)}${'🧮é漢'.repeat(3000)}`;
      const {url, truncated} = enderecoDaIssue(relatorio, plataforma);
      assert.equal(truncated, true);
      assert.ok(url.length <= limiteDoEndereco(plataforma) && url.length > limiteDoEndereco(plataforma) - 80, `${url.length}`);
      assert.doesNotMatch(url, /%(?![0-9A-F]{2})/);
      const corpo = decodeURIComponent(url.split('&body=')[1].replaceAll('+', ' '));
      assert.equal(corpo.isWellFormed(), true);
      assert.doesNotMatch(corpo, /\uFFFD/);
      const parte = corpo.slice(corpo.indexOf('## Log'), corpo.indexOf('\n```\n\n(relatório cortado'));
      assert.ok(parte.length > 20 && relatorio.startsWith(parte), 'o que ficou é o começo do que a pessoa viu');
    }
  }
  const linhas = enderecoDaIssue('linha longa de texto\n'.repeat(2000)).url;
  assert.match(new URL(linhas).searchParams.get('body') || '', /linha longa de texto\n\n\(relatório cortado/, 'corta em linha inteira');
  assert.equal(enderecoDaIssue('## Ambiente').truncated, false);
});

test('o botão só abre o endereço do relatório mostrado', async () => {
  const {relato, abertos} = montarRelato();
  assert.deepEqual(await relato.triageOpenIssue(`${ENDERECO_DO_RELATO}?title=a&body=b`), {ok: false}, 'sem relatório não abre nada');
  const {result} = await relato.triageReport({engine: 'opencode', model: ''});
  for (const outro of [`${ENDERECO_DO_RELATO}?title=a&body=b`, 'https://exemplo.invalid/issues/new?x', `${result.issue.url}&assignees=x`, null, {}]) {
    assert.deepEqual(await relato.triageOpenIssue(outro), {ok: false});
  }
  assert.deepEqual(abertos, []);
  assert.deepEqual(await relato.triageOpenIssue(result.issue.url), {ok: true});
  assert.equal(`https://github.com/FariaDev/summa/issues/new?${abertos[0]}`, result.issue.url);
  assert.match(abertos[0], /^title=[A-Za-z0-9*._+%-]+&body=[A-Za-z0-9*._+%-]+$/, 'o formato que o Rust aceita');
});

test('falha ao montar ou ao abrir volta sem texto de erro, e dá para repetir', async () => {
  const ruim = montarRelato({fatos: /** @type {any} */ (new Error(`falhou em ${CASA}`))});
  assert.deepEqual(await ruim.relato.triageReport(null), {ok: false});
  assert.equal(ruim.falhas.length, 1);
  let recusa = true;
  const {relato, abertos} = montarRelato({abrir: () => { if (recusa) throw new Error('sem navegador'); return null; }});
  const {result} = await relato.triageReport(null);
  assert.deepEqual(await relato.triageOpenIssue(result.issue.url), {ok: false});
  recusa = false;
  assert.deepEqual(await relato.triageOpenIssue(result.issue.url), {ok: true});
  assert.equal(abertos.length, 1);
});

test('o comando do OpenCode: grátis preferido, travas e aspas', {skip: process.platform === 'win32'}, () => {
  const gratis = (/** @type {string} */ id, policy = '') => ({id, policy, policyKey: 'k'});
  assert.equal(escolherGratisDoRelato([gratis('big-pickle'), gratis('minimax-m3-free'), gratis('deepseek-v5-flash-free')])?.model, 'opencode/deepseek-v5-flash-free');
  assert.equal(escolherGratisDoRelato([gratis('big-pickle'), gratis('glm-5.3-flash-free', 'zero')])?.model, 'opencode/glm-5.3-flash-free');
  assert.equal(escolherGratisDoRelato([gratis("x';touch y;'-free")]), null);
  const base = {instalado: true, lancador: 'opencode', isolado: true, gratis: {model: 'opencode/x-free', policyKey: 'k'}};
  assert.equal(/** @type {any} */ (comandoDoOpencode({...base, instalado: false}, 'r', 'darwin')).reason, 'triage.opencode.missing');
  assert.equal(/** @type {any} */ (comandoDoOpencode({...base, gratis: null}, 'r', 'darwin')).reason, 'triage.opencode.noFree');
  const {command} = comandoDoOpencode(base, "it's `x` $HOME", 'darwin');
  assert.equal(spawnSync('sh', ['-n', '-c', String(command)]).status, 0);
  /* Um `opencode` falso no lugar do real: só devolve o que recebeu. */
  const eco = spawnSync('sh', ['-c', `opencode(){ printf '%s\\n' "$OPENCODE_CONFIG_CONTENT" "$@"; }; ${command}`], {encoding: 'utf8'}).stdout;
  assert.deepEqual(JSON.parse(eco.split('\n')[0]).permission, JSON.parse(JSON.stringify(PERMISSAO_DO_RELATO)));
  assert.match(eco, /\nrun\n--standalone\n--model\nopencode\/x-free\n/);
  assert.ok(eco.includes("it's `x` $HOME"));
  assert.equal(PERMISSAO_DO_RELATO['*'], 'deny');
  const regras = Object.entries(PERMISSAO_DO_RELATO.shell);
  assert.deepEqual(regras.filter(([, efeito]) => efeito === 'allow').map(([regra]) => regra), [
    'npm run doctor', 'npm --prefix desk run doctor', 'cd desk', 'gh issue list --repo FariaDev/summa --state all --search "*"',
  ]);
  assert.ok(regras.slice(5).every(([, efeito]) => efeito === 'deny'), 'os deny vêm por último');
  const sorteios = ['aa', 'bb'];
  assert.match(promptDoGratis('texto aa', () => String(sorteios.shift())), /id bb\) ---\ntexto aa\n/);
  assert.equal(aspasDoTerminal("it's", 'win32'), "'it''s'");
});

test('o lançador nunca leva pasta com nome próprio', () => {
  assert.equal(lancadorDoOpencode(`${CASA}/.opencode/bin/opencode`, CASA, 'darwin'), '~/.opencode/bin/opencode');
  assert.equal(lancadorDoOpencode(`${CASA}/Library/Application Support/Summa Nativo/runtime/opencode/2.2.7/bin/opencode`, CASA, 'darwin'),
    "~/'Library/Application Support/Summa Nativo/runtime/opencode/2.2.7/bin/opencode'");
  assert.equal(lancadorDoOpencode(`${CASA}/${s.runtime}/opencode/2.2.7/bin/opencode`, CASA, 'darwin'), 'opencode');
  assert.equal(lancadorDoOpencode('C:\\Users\\ana.secreta\\.opencode\\bin\\opencode.exe', '', 'win32'), '& "$HOME\\.opencode\\bin\\opencode.exe"');
});

test('no app montado, desk.triageReport e desk.triageOpenIssue são os reais', async () => {
  /** @type {Array<[string, any]>} */
  const chamadas = [];
  const global = /** @type {any} */ (globalThis);
  global.window = globalThis;
  global.__summaB7 = {ajudantes, nucleos};
  global.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
  const pasta = `${CASA}/${s.vault}/${s.materia}`;
  global.__TAURI_INTERNALS__ = {invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    chamadas.push([comando, args]);
    if (comando === 'casca_config') return {dir: `${CASA}/${s.runtime}`, home: CASA, estadoJson: null, pdf: null, medir: false, tutorBinario: `${CASA}/.opencode/bin/opencode`};
    if (comando === 'casca_config_ler') return {config: {vaultPath: `${CASA}/${s.vault}`, courses: [{id: s.idMateria, name: s.materia, path: pasta}]}, existe: true, vault_existe: true, caminhos_cursos_existentes: [pasta]};
    if (comando === 'casca_listar_pdfs') return [{name: s.pdf, path: `${pasta}/${s.pdf}`, folder: ''}];
    if (comando === 'casca_zen_ao_vivo') return ['gpt-5.5', 'jev-1.13-free', 'big-pickle'];
    if (comando === 'casca_opencode_fatos') return {encontrado: true, versao: '2.2.7'};
    if (comando === 'casca_relato_fatos') return fatosDeProva({log: [...LINHAS_CRUAS, linha('warn', 'opencode', `tutor do livro: ${s.conversa}`)].join('\n')});
    return undefined;
  }};
  await import(`../casca-real/shim-boot.mjs?relato`);
  const {ok, result} = await global.window.desk.triageReport({engine: 'opencode', model: 'opencode/big-pickle'});
  assert.equal(ok, true);
  assert.match(result.report, /✓ Fontes · <matéria 1>: 1 PDF/);
  assert.equal(result.opencode.model, 'opencode/big-pickle', 'o pago e o excluído ficam fora');
  assert.equal(result.opencode.policyKey, 'freeModels.policy.improve');
  semVazamento(todasAsFormas(result));
  assert.deepEqual(await global.window.desk.triageOpenIssue(result.issue.url), {ok: true});
  assert.deepEqual(chamadas.filter(([comando]) => comando === 'casca_relato_abrir').map(([, args]) => Object.keys(args)), [['consulta']]);
  assert.ok(!chamadas.some(([comando]) => comando === 'casca_abrir_externo'));
});

test('as frases de falha não terminam em dois-pontos nem esperam detalhe', () => {
  for (const idioma of ['pt-BR', 'en']) {
    const catalogo = JSON.parse(readFileSync(new URL(`../casca-real/src/locales/${idioma}.json`, import.meta.url), 'utf8'));
    for (const chave of ['failed', 'copyFailed', 'openFailed']) assert.match(catalogo[`triage.${chave}`], /^[^:{]+\.$/, `${idioma} ${chave}`);
  }
});
