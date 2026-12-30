// @ts-check
/* Gera o shim embutido da casca.html a partir de casca-real/shim-boot.mjs
   mais os módulos que ele importa dos irmãos (apoio-shim, tutor-fake e o
   reducer de provedores do renderer, nessa ordem): tira o `// @ts-check`,
   os `export` e os imports removidos, troca o import do Tauri pelo invoke
   dos internals (o script clássico roda antes dos módulos) e atualiza o
   hash SHA-256 do bloco no CSP. Idempotente: roda de novo só quando o shim
   ou um módulo embutido muda. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {gerarLibRoteiro} from './gerar-lib-roteiro.mjs';

/* Textos vendorizados do kit de roteiro (núcleo, folha, rótulos). */
gerarLibRoteiro();

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const fonte = path.join(RAIZ, 'casca-real', 'shim-boot.mjs');
const destino = path.join(RAIZ, 'casca.html');

/** Módulos irmãos embutidos antes do shim, na ordem das dependências. */
const MODULOS_EMBUTIDOS = [
  'fila-lojas.mjs',
  'turno-entre-janelas.mjs',
  'corte-git-backup.mjs',
  'backup-textos.mjs',
  'backup-regras.mjs',
  'backup-metodos-shim.mjs',
  'backup-shim.mjs',
  'src/opencode-providers-state.mjs',
  'src/study/study-plan.mjs',
  'src/tabs-model.mjs',
  'src/i18n.mjs',
  'src/error-detail.mjs',
  'tutor-falhas.mjs',
  'src/agents/tutor-prompt-text.mjs',
  'tutor-fake.mjs',
  'tutor-mcp-shim.mjs',
  'tutor-ociosidade.mjs',
  'tutor-sse-ferramentas.mjs',
  'loja-tutor.mjs',
  'ggb-shim.mjs',
  'ggb-cache.mjs',
  'ggb-capturas.mjs',
  'ggb-restauro-epoca.mjs',
  'protocolo-custom.mjs',
  'ggb-quadro.mjs',
  'phone-shim.mjs',
  'conferir-shim.mjs',
  'atalhos-shim.mjs',
  'config-shim.mjs',
  'config-metodos.mjs',
  'erro-detalhe.mjs',
  'provedores-shim.mjs',
  'activity-page-script.mjs',
  'activity-lockdown-script.mjs',
  'src/quadro/kit-roteiro/estruturas.mjs',
  'src/quadro/kit-roteiro/palco.mjs',
  'src/quadro/kit-roteiro/pergunta.mjs',
  'src/quadro/kit-roteiro/gravar.mjs',
  'src/quadro/kit-roteiro/inspecionar.mjs',
  'src/quadro/kit-roteiro/transporte.mjs',
  'peca-lib-gerada.mjs',
  'pedido-isolado.mjs',
  'livros-shim.mjs',
  'abrir-promovida-estudo.mjs',
  'busca-texto-caminhos.mjs',
  'busca-rotulos-fontes.mjs',
  'busca-extracao.mjs',
  'busca-consulta.mjs',
  'busca-resolucao.mjs',
  'busca-fontes-shim.mjs',
  'estudo-ciclo.mjs',
  'estudo-shim.mjs',
  'cartao-atividades-shim.mjs',
  'peca-shim.mjs',
  'pdfpagina-shim.mjs',
  'caderno-shim.mjs',
  'passividade-shim.mjs',
  'livre-shim.mjs',
  'quadro-abrir-shim.mjs',
  'livre-metodos.mjs',
  'livre-promocao-store.mjs',
  'livre-recuperacao.mjs',
  'livre-materiais.mjs',
  'xopp-shim.mjs',
  'pdf-grants-shim.mjs',
  'estado-shim.mjs',
  'conversa-lateral.mjs',
  'marcas-turno.mjs',
  'identidade-historico.mjs',
  'anexos-conversa.mjs',
  'fila-conversa.mjs',
  'turno-sidecar.mjs',
  'loja-conversa.mjs',
  'loja-sessoes.mjs',
  'turno-principal.mjs',
  'loja-lateral.mjs',
  'contexto-estudo.mjs',
  'sidechat-shim.mjs',
  'livro-conversa.mjs',
  'tutor-materia.mjs',
  'citacoes-tutor.mjs',
  'lateral-solta-shim.mjs',
  'previsao-shim.mjs',
  'impressao-shim.mjs',
  'figura-shim.mjs',
  'tutor-material-shim.mjs',
  'revisao-shim.mjs',
  'material-previa-shim.mjs',
  'instrucoes-tutor.mjs',
  'apoio-shim.mjs',
  'pre-mono-shim.mjs',
  'envio-foco-shim.mjs',
  'luzes-shim.mjs',
  'modelos-rolagem-shim.mjs',
  'mensagens-rolagem-shim.mjs',
  'mensagens-largura-shim.mjs',
  'biblioteca-shim.mjs',
  'leitor-mensagens.mjs',
  'adocao-pacote.mjs',
  'leitor-legado.mjs',
  'leitor-host.mjs',
  'mini-shim.mjs',
  'midia-shim.mjs',
  'ambitus-png.mjs',
  'ambitus-shim.mjs',
  'ambitus-rotas.mjs',
  'atualizador-componentes-shim.mjs',
  'relato-limpeza.mjs',
  'relato-saidas.mjs',
  'relato-shim.mjs',
  'menu-alt-shim.mjs',
];

/**
 * Lê um texto normalizando os finais de linha para LF: checkout no
 * Windows vem CRLF e as remoções abaixo procuram `\n` — sem isto o
 * `import` sobra no bloco embutido (falha medida no CI, job windows).
 * @param {string} caminho @returns {string}
 */
function lerNormalizado(caminho) {
  return fs.readFileSync(caminho, 'utf8').replace(/\r\n/g, '\n');
}

/** O catálogo pt-BR lido uma vez da fonte única (`src/locales/pt-BR.json`). */
let catalogoLogPtBrCache = '';
function catalogoLogPtBr() {
  if (!catalogoLogPtBrCache) {
    const origem = path.join(RAIZ, 'casca-real', 'src', 'locales', 'pt-BR.json');
    const catalogo = JSON.parse(lerNormalizado(origem));
    /* `/^import /m` no fim do gerador proíbe imports no bloco clássico; o
       mapa vira uma constante literal no ponto do import JSON do módulo. */
    catalogoLogPtBrCache = `const CATALOGO_LOG_PT_BR = ${JSON.stringify(catalogo)};\n`;
  }
  return catalogoLogPtBrCache;
}

/** @param {string} relativo caminho sob casca-real/ @returns {string} o corpo embutível */
function corpoEmbutivel(relativo) {
  let corpo = lerNormalizado(path.join(RAIZ, 'casca-real', relativo));
  if (relativo === 'tutor-falhas.mjs') {
    const importJson = /^import CATALOGO_LOG_PT_BR from '\.\/src\/locales\/pt-BR\.json' with \{type: 'json'\};\n/m;
    if (!importJson.test(corpo)) {
      throw new Error("gerar-shim-casca: import JSON do catálogo não encontrado em tutor-falhas.mjs; esperado `import CATALOGO_LOG_PT_BR from './src/locales/pt-BR.json' with {type: 'json'};`.");
    }
    corpo = corpo.replace(importJson, () => catalogoLogPtBr());
  }
  return corpo
    .replace(/^\/\/ @ts-check\n/, '')
    .replace(/^import \{[^}]*\} from '[^']+';\n/gm, '')
    .replace(/^import [A-Za-z_$][\w$]* from '\.\/src\/generated\/[^']+';\n/gm, '')
    .replace(/^export /gm, '');
}

/* Módulos fiéis que só emprestam funções puras ao estado-shim: vão em bloco
   próprio porque têm `const` de topo repetido entre si (`NAME_ORDER`/`byName`
   de model-picker e material-picker) e não podem colidir no escopo clássico. */
const MODULOS_EM_ESCOPO = [
  {relativo: 'src/model-picker.mjs', nomes: ['normalizeRecents', 'normalizeFavorites', 'foldSearch', 'stepActive']},
  {relativo: 'src/material-picker.mjs', nomes: ['normalizeMaterialFolders']},
  {relativo: 'src/model-default.mjs', nomes: ['normalizeModelDefault']},
  {relativo: 'src/composer/composer-pins.mjs', nomes: ['savedComposerPins', 'loadedComposerPins']},
  {relativo: 'src/settings/accessibility-preferences.mjs', nomes: ['normalizeAccessibility']},
  {relativo: 'src/settings/display-preferences.mjs', nomes: ['normalizeDisplayChoices']},
  {relativo: 'src/accent-state.mjs', nomes: ['normalizeAccent'], cores: {core: 'src/generated/accent.core.js'}},
  {relativo: 'src/study/quadro/quadro-state.mjs', nomes: ['sanitizeQuadro', 'restoreQuadro'], cores: {quadro: 'src/generated/quadroview.core.js'}},
  {relativo: 'src/passivity-calibration.mjs', nomes: ['cleanDismissals'], cores: {core: 'src/generated/passivity.core.js'}},
  {
    relativo: 'src/materials/model.mjs', nomes: ['isKnownModel', 'MODEL_IDS', 'modelId', 'normalizeOptions', 'sanitizeMemory', 'resolveModel', 'draftModel'],
    cores: {core: 'src/generated/materialmodel.core.js'},
    preludios: ['src/i18n.mjs', 'src/error-detail.mjs', 'src/bend-nat.mjs'],
  },
  {
    relativo: 'mesa-mcp-executor.mjs',
    nomes: ['listarFerramentasMcp', 'executarFerramentaMcp'],
    cores: {nucleo: '../src-tauri/src/contaconferida.core.mjs'},
    preludios: [
      '../src-tauri/src/expressao.mjs',
      '../src-tauri/src/conferir-conta.mjs',
      '../src-tauri/src/guia-conferir.mjs',
      '../src-tauri/src/mesa-guias.mjs',
    ],
  },
];

/** Núcleo gerado (`export { nome as default };`) vira IIFE que devolve o default. @param {string} relativo @returns {string} */
function corpoCoreEmbutivel(relativo) {
  const corpo = lerNormalizado(path.join(RAIZ, 'casca-real', relativo)).replace(/^\/\/ @ts-check\n/, '');
  const exportacao = corpo.match(/^export \{\s*([A-Za-z_$][\w$]*) as default\s*\};?\s*$/m);
  if (!exportacao) {
    throw new Error(`gerar-shim-casca: módulo de núcleo ${relativo} sem export default; esperado "export { <nome> as default };"`);
  }
  return corpo.replace(/^export \{\s*([A-Za-z_$][\w$]*) as default\s*\};?\s*$/m, `return ${exportacao[1]};`).replace(/^export /gm, '');
}

/**
 * @param {{relativo: string, nomes: string[], cores?: Record<string, string>, preludios?: string[]}} modulo
 * @returns {string}
 */
function moduloEmEscopo({relativo, nomes, cores = {}, preludios = []}) {
  const blocos = [];
  for (const [nome, arquivoCore] of Object.entries(cores)) {
    blocos.push(`const ${nome} = (() => {\n${corpoCoreEmbutivel(arquivoCore)}\n})();`);
  }
  for (const preludio of preludios) {
    let corpoPreludio = corpoEmbutivel(preludio);
    for (const nome of Object.keys(cores)) {
      corpoPreludio = corpoPreludio.replace(new RegExp(`^import ${nome} from '[^']+';\\n`, 'm'), '');
    }
    blocos.push(corpoPreludio);
  }
  let corpo = corpoEmbutivel(relativo);
  for (const nome of Object.keys(cores)) {
    corpo = corpo.replace(new RegExp(`^import ${nome} from '[^']+';\\n`, 'm'), '');
  }
  blocos.push(corpo);
  return `const {${nomes.join(', ')}} = (() => {\n${blocos.join('\n')}\nreturn {${nomes.join(', ')}};\n})();\n`;
}

/* `error-detail.mjs` compartilha o nome `describeReceived` com o
   `backup-regras.mjs` embutido (semânticas diferentes): o módulo fiel vai
   num escopo isolado e expõe a versão dele como `descreverRecebidoFiel`.
   @param {string} relativo @returns {string} */
function corpoEmbutivelIsolado(relativo) {
  if (relativo !== 'src/error-detail.mjs') return corpoEmbutivel(relativo);
  return `const {describeReceived: descreverRecebidoFiel} = (() => {\n${corpoEmbutivel(relativo)}\nreturn {describeReceived};\n})();`;
}

/* Núcleos gerados usados pelos módulos embutidos (`config-shim.mjs`,
   `loja-sessoes.mjs`): o import ESM é removido no corpo embutido; o artefato
   vira uma IIFE no mesmo escopo do shim, como `MODULOS_EM_ESCOPO` faz. */
const CORES_EMBUTIDOS = {
  configCore: 'src/generated/config.core.js',
  coursesCore: 'src/generated/courses.core.js',
  sessionsCore: 'src/generated/sessions.core.js',
};

/* Os imports somem do corpo embutido: um módulo novo fora da lista só falhava ao
   abrir o app, com "is not defined" (`turno-entre-janelas.mjs`, 23/12). */
for (const relativo of [...MODULOS_EMBUTIDOS, 'shim-boot.mjs']) {
  const texto = lerNormalizado(path.join(RAIZ, 'casca-real', relativo));
  for (const [, origem] of texto.matchAll(/^import [^;]*? from '(\.[^']+)';/gm)) {
    const alvo = path.posix.normalize(path.posix.join(path.posix.dirname(relativo), origem));
    const conhecido = MODULOS_EMBUTIDOS.includes(alvo) || MODULOS_EM_ESCOPO.some((modulo) => modulo.relativo === alvo)
      || Object.values(CORES_EMBUTIDOS).includes(alvo);
    if (!conhecido) throw new Error(`gerar-shim-casca: ${relativo} importa ${alvo}, que não está em MODULOS_EMBUTIDOS; acrescente-o antes de quem o usa.`);
  }
}

const prefixos = [
  ...Object.entries(CORES_EMBUTIDOS).map(([nome, relativo]) => `const ${nome} = (() => {\n${corpoCoreEmbutivel(relativo)}\n})();`),
  ...MODULOS_EMBUTIDOS.map(corpoEmbutivelIsolado),
  ...MODULOS_EM_ESCOPO.map(moduloEmEscopo),
];

const corpo = lerNormalizado(fonte)
  .replace(/^\/\/ @ts-check\n/, '')
  .replace(/^import \{[^}]*\} from '\.\/(fila-lojas|pedido-isolado|corte-git-backup|backup-textos|backup-regras|backup-metodos-shim|backup-shim|apoio-shim|pre-mono-shim|envio-foco-shim|luzes-shim|modelos-rolagem-shim|mensagens-rolagem-shim|mensagens-largura-shim|tutor-fake|tutor-falhas|tutor-material-shim|ggb-cache|protocolo-custom|ggb-quadro|conferir-shim|atalhos-shim|config-metodos|erro-detalhe|provedores-shim|livros-shim|abrir-promovida-estudo|busca-texto-caminhos|busca-rotulos-fontes|busca-extracao|busca-consulta|busca-resolucao|busca-fontes-shim|estudo-ciclo|estudo-shim|cartao-atividades-shim|peca-shim|pdfpagina-shim|caderno-shim|passividade-shim|livre-shim|livre-metodos|livre-promocao-store|livre-recuperacao|livre-materiais|xopp-shim|estado-shim|sidechat-shim|livro-conversa|tutor-materia|citacoes-tutor|lateral-solta-shim|previsao-shim|impressao-shim|figura-shim|revisao-shim|material-previa-shim|biblioteca-shim|leitor-mensagens|leitor-legado|leitor-host|link-confirm-shim|config-shim|quadro-abrir-shim|pdf-grants-shim|mini-shim|midia-shim|ambitus-png|ambitus-shim|ambitus-rotas|atualizador-componentes-shim|menu-alt-shim|phone-shim|tutor-mcp-shim|tutor-ociosidade|mesa-mcp-executor|tutor-sse-ferramentas|loja-tutor|fila-conversa|loja-conversa|loja-sessoes|identidade-historico|loja-lateral|turno-principal|adocao-pacote|relato-shim)\.mjs';\n/gm, '')
  .replace(/^import \{[^}]*\} from '\.\/src\/(agents\/tutor-prompt-text|opencode-providers-state|tabs-model|study\/study-plan|study\/quadro\/quadro-state|materials\/model)\.mjs';\n/gm, '')
  .replace(
    "import {invoke} from '@tauri-apps/api/core';",
    'const invoke = (comando, args) => window.__TAURI_INTERNALS__.invoke(comando, args || {});',
  );
if (!corpo.includes('window.__TAURI_INTERNALS__.invoke')) {
  throw new Error(`gerar-shim-casca: import do Tauri não encontrado em ${fonte}; esperado a linha de import de '@tauri-apps/api/core'.`);
}
const junta = [...prefixos, corpo].join('\n');
if (/^import /m.test(junta)) {
  throw new Error('gerar-shim-casca: sobrou `import` no bloco embutido; esperado só os imports removidos acima.');
}

/* O relógio de prova congela o `Date` do renderer (`relogio-prova-renderer.mjs`);
   o shim clássico e os módulos embutidos precisam continuar no relógio real
   (waits/sondas dependem dele): a primeira linha do IIFE captura o Date real
   num binding lexical que cobre o bloco inteiro. O shim também declara a linha
   para o import ESM direto (testes); aqui ela é movida para o topo do IIFE. */
const SOMBRA_DATA_REAL = 'const Date = globalThis.Date;';
if (!corpo.includes(`${SOMBRA_DATA_REAL}\n`)) {
  throw new Error(`gerar-shim-casca: sombra do Date real ausente em ${fonte}; esperado a linha ${SOMBRA_DATA_REAL};`);
}
const corpoSemSombra = corpo.replace(`${SOMBRA_DATA_REAL}\n`, '');
/* `<!--` seguido de `<script` dentro do inline põe o leitor de HTML em modo
   escapado: o `</script>` do shim deixa de fechar o bloco e o renderer some do
   dist. `\x3c` vale o mesmo em string, template e regex. */
const blocoEmbutido = [SOMBRA_DATA_REAL, ...prefixos, corpoSemSombra].join('\n').replaceAll('<!--', '\\x3c!--');

const cabeca = '<script>\n/* Shim da casca embutido (gerado de casca-real/shim-boot.mjs por scripts/gerar-shim-casca.mjs): clássico para garantir window.desk ANTES do módulo do renderer; Tauri via internals. */\n(() => {\n';
const bloco = cabeca + blocoEmbutido.replace(/\n?$/, '\n') + '})();\n</script>';
const hashNovo = crypto.createHash('sha256').update(bloco.slice(bloco.indexOf('>') + 1, bloco.indexOf('</script>'))).digest('base64');

let html = lerNormalizado(destino);
/* G1/AT1 Opção A: a gramática CSP não tem curinga de sufixo, então o host
   dinâmico do Windows passa a terminar em `.mesa-activity.localhost` e o
   frame-src admite só `http://*.mesa-activity.localhost/index.html`. O
   gerador migra as diretivas anteriores (base antiga e o frame-src estreito
   do Trem) e reprova se a final desaparecer — a política do app nunca volta
   ao curinga amplo de host HTTP nem fica sem as pontas http do wry. */
const FRAME_SRC_ATIVIDADE_FINAL = 'frame-src mesa-ggb: mesa-activity: http://mesa-ggb.app/ggb.html http://*.mesa-activity.localhost/index.html';
const FRAME_SRC_ATIVIDADE_ANTIGOS = [
  'frame-src mesa-ggb: mesa-activity: http://mesa-ggb.app/ggb.html http://*/index.html',
  "frame-src 'self' mesa-ggb: mesa-activity:",
];
for (const antigoFrameSrc of FRAME_SRC_ATIVIDADE_ANTIGOS) {
  if (html.includes(antigoFrameSrc)) {
    html = html.replace(antigoFrameSrc, FRAME_SRC_ATIVIDADE_FINAL);
  }
}
if (!html.includes(FRAME_SRC_ATIVIDADE_FINAL)) {
  throw new Error(`gerar-shim-casca: frame-src final ausente em casca.html; esperado ${FRAME_SRC_ATIVIDADE_FINAL}.`);
}
if (html.includes('http://*/index.html')) {
  throw new Error('gerar-shim-casca: casca.html ainda contém o curinga amplo http://*/index.html; esperado somente http://*.mesa-activity.localhost/index.html.');
}
const inicio = html.indexOf('<script>\n/* Shim');
/* O fim do bloco é o `</script>` em início de linha: literais internos ao
   JS embutido (strings) nunca começam a linha neste arquivo. */
const fim = html.indexOf('\n</script>', inicio);
if (inicio < 0 || fim < 0) {
  throw new Error(`gerar-shim-casca: bloco do shim não encontrado em ${destino}; esperado <script> com "Shim ... embutido".`);
}
const fimTag = fim + 1;
const antigo = html.slice(inicio, fimTag + '</script>'.length);
const hashAntigo = crypto.createHash('sha256').update(antigo.slice(antigo.indexOf('>') + 1, antigo.indexOf('</script>'))).digest('base64');
html = html.slice(0, inicio) + bloco + html.slice(fimTag + '</script>'.length);
if (hashAntigo !== hashNovo) {
  const ocorrencias = html.split(`'sha256-${hashAntigo}'`).length - 1;
  html = html.split(`'sha256-${hashAntigo}'`).join(`'sha256-${hashNovo}'`);
  console.log(`gerar-shim-casca: CSP sha256-${hashAntigo} -> sha256-${hashNovo} (${ocorrencias} ocorrências)`);
} else {
  console.log(`gerar-shim-casca: shim inalterado (sha256-${hashNovo})`);
}
fs.writeFileSync(destino, html);
