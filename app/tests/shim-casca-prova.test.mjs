// @ts-check
/* Helper puro da §5.2: os blocos de harness saem do inline já embutido,
   sem reler shim-boot.mjs; o SHA-256 trocado no CSP é o hash real dos
   mesmos limites usados por gerar-shim-casca.mjs (depois do `>` até antes
   de `</script>`), em todas as ocorrências. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';

import {
  FIM_HARNESS_PROVA,
  INICIO_HARNESS_PROVA,
  minificarShimNoHtml,
  retirarBlocosProva,
  trocarShimNoHtml,
} from '../scripts/shim-casca-prova.mjs';

/** @param {string} texto @returns {string} */
function sha256Base64(texto) {
  return crypto.createHash('sha256').update(texto).digest('base64');
}

/** @param {string} texto @param {string} procurado @returns {number} */
function ocorrencias(texto, procurado) {
  return texto.split(procurado).length - 1;
}

/** @param {string} inline @param {string | null} [hashCsp] @returns {string} */
function htmlSintetico(inline, hashCsp = null) {
  const hash = hashCsp ?? sha256Base64(inline);
  return `<!doctype html><meta http-equiv="Content-Security-Policy" content="script-src 'sha256-${hash}' 'wasm-unsafe-eval' 'sha256-${hash}' 'sha256-${hash}'"><body><script>${inline}</script></body>`;
}

test('blocos balanceados são removidos inclusive os marcadores, sem apagar código de produção', () => {
  const texto = [
    'const producaoAntes = 1;',
    INICIO_HARNESS_PROVA,
    'const sonda = "casca_lado_prova";',
    FIM_HARNESS_PROVA,
    'const producaoDepois = 2;',
    INICIO_HARNESS_PROVA,
    'outraSonda();',
    FIM_HARNESS_PROVA,
    'exportada();',
    '',
  ].join('\n');
  const limpo = retirarBlocosProva(texto);
  assert.equal(limpo, 'const producaoAntes = 1;\nconst producaoDepois = 2;\nexportada();\n');
  assert.ok(!limpo.includes('INICIO-HARNESS-PROVA'));
  assert.ok(!limpo.includes('FIM-HARNESS-PROVA'));
  assert.ok(!limpo.includes('casca_lado_prova'));
});

test('marcador desbalanceado, invertido ou aninhado falha com o marcador e o formato esperado', () => {
  const casos = [
    [`${INICIO_HARNESS_PROVA}\nsonda();\n`, /FIM-HARNESS-PROVA.*ausente/],
    [`${FIM_HARNESS_PROVA}\nproducao();\n`, /FIM-HARNESS-PROVA.*sem.*INICIO-HARNESS-PROVA/],
    [`${INICIO_HARNESS_PROVA}\n${INICIO_HARNESS_PROVA}\n${FIM_HARNESS_PROVA}\n${FIM_HARNESS_PROVA}`, /aninhado/],
  ];
  for (const [texto, padrao] of casos) {
    assert.throws(() => retirarBlocosProva(texto), (erro) => {
      assert.ok(erro instanceof Error);
      assert.equal(erro.name, 'ErroShimCascaProva');
      assert.match(erro.message, padrao);
      assert.match(erro.message, /esperado pares .* balanceados, sem aninhamento/);
      return true;
    });
  }
});

test('hash CSP é recalculado em todas as ocorrências e igual ao SHA-256 real do script resultante', () => {
  const inlineOriginal = [
    '',
    '/* Shim sintético de teste */',
    '(() => {',
    'const producao = 1;',
    INICIO_HARNESS_PROVA,
    'const sonda = "casca_relogio_prova";',
    FIM_HARNESS_PROVA,
    'const continua = producao + 1;',
    '})();',
    '',
  ].join('\n');
  const hashAntigo = sha256Base64(inlineOriginal);
  const transformado = trocarShimNoHtml(htmlSintetico(inlineOriginal));

  const inicio = transformado.indexOf('<script>\n/* Shim');
  const fim = transformado.indexOf('\n</script>', inicio);
  assert.ok(inicio >= 0 && fim > inicio, 'script transformado não achado');
  const bloco = transformado.slice(inicio, fim + '\n</script>'.length);
  const inlineResultante = bloco.slice(bloco.indexOf('>') + 1, bloco.indexOf('</script>'));
  const hashNovo = sha256Base64(inlineResultante);

  assert.notEqual(hashNovo, hashAntigo);
  assert.equal(ocorrencias(transformado, `'sha256-${hashNovo}'`), 3);
  assert.equal(ocorrencias(transformado, `'sha256-${hashAntigo}'`), 0);
  assert.ok(!inlineResultante.includes('casca_relogio_prova'));
  assert.match(inlineResultante, /const continua = producao \+ 1;/);
});

test('zero ocorrências do hash antigo no CSP falha em vez de publicar HTML inconsistente', () => {
  const inlineOriginal = `\n/* Shim sintético */\n(() => {\n${INICIO_HARNESS_PROVA}\nsonda();\n${FIM_HARNESS_PROVA}\n})();\n`;
  const html = htmlSintetico(inlineOriginal, 'hash-csp-diferente');
  assert.throws(() => trocarShimNoHtml(html), (erro) => {
    assert.ok(erro instanceof Error);
    assert.equal(erro.name, 'ErroShimCascaProva');
    assert.match(erro.message, /recebido 0 ocorrências/);
    assert.match(erro.message, /esperado ao menos 1 ocorrência/);
    return true;
  });
});

test('shim-boot.mjs real: marcadores balanceados e nenhum token proibido fora dos blocos marcados', async () => {
  const {readFileSync} = await import('node:fs');
  const {fileURLToPath} = await import('node:url');
  const path = await import('node:path');
  const {ENVS_NATIVO_PROIBIDAS, SIMBOLOS_PROIBIDOS, MODOS_PROIBIDOS} = await import('../scripts/verificar-release-sem-harness.mjs');
  const shim = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'casca-real', 'shim-boot.mjs'), 'utf8');
  const inicios = shim.split(INICIO_HARNESS_PROVA).length - 1;
  const fims = shim.split(FIM_HARNESS_PROVA).length - 1;
  assert.ok(inicios > 0, 'shim-boot.mjs precisa ter blocos de harness demarcados');
  assert.equal(inicios, fims, 'marcadores INICIO/FIM balanceados em contagem');
  const limpo = retirarBlocosProva(shim);
  assert.ok(limpo.length < shim.length, 'strip remove conteúdo real');
  for (const token of [...ENVS_NATIVO_PROIBIDAS, ...SIMBOLOS_PROIBIDOS, ...MODOS_PROIBIDOS]) {
    assert.ok(!limpo.includes(token), `token proibido ${token} presente fora dos blocos marcados do shim-boot.mjs`);
  }
});

test('casca.html real: hash CSP confere, variante rastreada tem harness e a release transformada zera tokens proibidos', async () => {
  const {readFileSync} = await import('node:fs');
  const {fileURLToPath} = await import('node:url');
  const path = await import('node:path');
  const {ENVS_NATIVO_PROIBIDAS, SIMBOLOS_PROIBIDOS, MODOS_PROIBIDOS} = await import('../scripts/verificar-release-sem-harness.mjs');
  const html = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'casca.html'), 'utf8');
  const inlineDe = (/** @type {string} */ texto) => {
    const inicio = texto.indexOf('<script>\n/* Shim');
    const fim = texto.indexOf('\n</script>', inicio);
    assert.ok(inicio >= 0 && fim > inicio, 'inline do shim achado na casca.html');
    const bloco = texto.slice(inicio, fim + '\n</script>'.length);
    return bloco.slice(bloco.indexOf('>') + 1, bloco.indexOf('</script>'));
  };
  const inline = inlineDe(html);
  const hash = sha256Base64(inline);
  assert.equal(ocorrencias(html, `'sha256-${hash}'`), 1, 'hash CSP do inline real presente');
  assert.ok(inline.includes(INICIO_HARNESS_PROVA) && inline.includes('casca_lado_prova'),
    'casca.html rastreada é a variante harness com as sondas');
  const limpo = trocarShimNoHtml(html);
  const inlineLimpo = inlineDe(limpo);
  const hashLimpo = sha256Base64(inlineLimpo);
  assert.equal(ocorrencias(limpo, `'sha256-${hashLimpo}'`), 1, 'hash CSP da variante release presente');
  assert.equal(ocorrencias(limpo, `'sha256-${hash}'`), 0, 'hash antigo some da release');
  assert.ok(!inlineLimpo.includes(INICIO_HARNESS_PROVA) && !inlineLimpo.includes(FIM_HARNESS_PROVA));
  for (const token of [...ENVS_NATIVO_PROIBIDAS, ...SIMBOLOS_PROIBIDOS, ...MODOS_PROIBIDOS]) {
    assert.ok(!inlineLimpo.includes(token), `token proibido ${token} presente na variante release de casca.html`);
  }
  for (const token of ENVS_NATIVO_PROIBIDAS) {
    assert.ok(!limpo.includes(token), `env proibida ${token} presente na release de casca.html`);
  }
});

test('vite.config.js: strip do inline só em casca.html release e redirect do relógio só sem SUMMA_SHIM_PROVA=1', async () => {
  const {readFileSync} = await import('node:fs');
  const {fileURLToPath} = await import('node:url');
  const path = await import('node:path');
  const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const texto = readFileSync(path.join(raiz, 'vite.config.js'), 'utf8');
  assert.ok(texto.includes("import {trocarShimNoHtml} from './scripts/shim-casca-prova.mjs'"),
    'vite.config.js reutiliza o helper do strip em memória');
  const funcao = texto.indexOf('function cascaReleaseSemHarness');
  assert.ok(funcao >= 0, 'plugin cascaReleaseSemHarness declarado');
  assert.ok(texto.slice(funcao).includes("enforce: 'pre'"),
    'plugin precisa ser pre para o resolveId rodar antes do resolvedor nativo do Vite 8');
  const blocoHtml = texto.slice(texto.indexOf('transformIndexHtml', funcao), texto.indexOf('resolveId', funcao));
  assert.ok(blocoHtml.includes("arquivo !== 'casca.html' && !arquivo.endsWith('/casca.html')"),
    'transformIndexHtml só atua em casca.html');
  assert.ok(blocoHtml.includes("if (process.env.SUMMA_SHIM_PROVA === '1') return html;"),
    'harness devolve o HTML rastreado sem strip');
  assert.ok(blocoHtml.includes('return trocarShimNoHtml(html);'),
    'release aplica o strip em memória');
  const blocoResolve = texto.slice(texto.indexOf('resolveId', funcao), texto.indexOf('/* As pastas de dados do pdf.js', funcao));
  assert.ok(blocoResolve.includes("process.env.SUMMA_SHIM_PROVA === '1' || id !== './relogio-prova-renderer.mjs'"),
    'redirect do relógio só ocorre em produção para o import exato do renderer');
  assert.ok(blocoResolve.includes("origem.endsWith('casca-real/renderer.mjs')"),
    'redirect restrito ao importador casca-real/renderer.mjs');
  assert.ok(blocoResolve.includes("path.join(TAURI_DIR, 'casca-real', 'relogio-congelado-vazio.mjs')"),
    'redirect aponta para o módulo vazio');
  const vazio = readFileSync(path.join(raiz, 'casca-real', 'relogio-congelado-vazio.mjs'), 'utf8').trim();
  assert.equal(vazio, 'export {};', 'módulo vazio não carrega token nem código de prova');
});

test('minificarShimNoHtml: encolhe o inline release de casca.html, mantém JS válido e atualiza o hash CSP', async () => {
  const {readFileSync} = await import('node:fs');
  const {fileURLToPath} = await import('node:url');
  const path = await import('node:path');
  const vm = await import('node:vm');
  const {minifySync} = await import('vite');
  const html = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'casca.html'), 'utf8');
  const semHarness = trocarShimNoHtml(html);
  const minificado = minificarShimNoHtml(semHarness, (codigo) => {
    const res = minifySync('shim-casca.js', codigo);
    assert.equal(res.errors?.length || 0, 0, 'minificação sem erros');
    return res.code;
  });
  assert.ok(minificado.length < semHarness.length * 0.55,
    `esperado corte relevante no inline (${semHarness.length} -> ${minificado.length})`);
  const inicio = minificado.indexOf('<script>(()=>{');
  const fim = minificado.indexOf('</script>', inicio);
  assert.ok(inicio >= 0 && fim > inicio, 'script minificado presente');
  const inline = minificado.slice(inicio + '<script>'.length, fim);
  assert.doesNotThrow(() => new vm.Script(inline), 'inline minificado precisa ser JS sintaticamente válido');
  assert.ok(!inline.includes('<!--'), 'com `<!--` e `<script` no texto, o HTML ignora o `</script>` do shim');
  const hash = sha256Base64(inline);
  assert.equal(ocorrencias(minificado, `'sha256-${hash}'`), 1, 'hash CSP do inline minificado presente');
});
