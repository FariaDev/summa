// @ts-check
/* Roteiros do par altura-linha por tela (`scripts/capturar-par-tela.mjs`):
   cada definicao monta o estado travado com a mesma semente nos dois lados
   (mesmo hash), o CLI recusa argumento invalido nomeando recebido e esperado,
   e os arquivos do roteiro ficam abaixo de 500 linhas. Nao abre o app. */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {VERSAO_INDICE} from '../casca-real/src/livros/indice-versao.mjs';
import {INSTANTE_CONGELADO_MS, NOMES_ESTADO_TRAVADO, conferirEstadoTravado, montarEstadoTravado} from '../scripts/semente-estado-travado.mjs';
import {escopoId} from '../scripts/par-estrutural.mjs';
import {TEXTO_FORM, escopoMarcasForm, escopoMarcasLista} from '../scripts/par-telas/livros-apoio.mjs';
import {NOMES_TELAS, TELAS} from '../scripts/par-telas/index.mjs';
import {prepararRuntimeVirgem} from '../scripts/par-telas/setup-virgem-apoio.mjs';

const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SCRIPTS = path.join(RAIZ_TAURI, 'scripts');
const CLI = path.join(SCRIPTS, 'capturar-par-tela.mjs');

const ESPERADAS = ['atividade-chat', 'backup', 'backup-compartilhar', 'backup-previa', 'backup-restaurar', 'busca', 'caderno-vazio', 'config-abas', 'config-aparencia', 'config-en', 'config-leitores', 'config-materias', 'config-pastas', 'config-recursos', 'leitores', 'livros-arxiv', 'livros-estante', 'livros-indice', 'livros-leitura', 'marcas', 'marcas-form', 'materias-cofre', 'menu-en', 'menu-pt', 'notas', 'opencode-chip', 'opencode-popover', 'opencode-provedores', 'opencode-provedores-conectado', 'peca', 'phone-stopped', 'plano-estudo', 'plano-vazio', 'revisoes', 'rodada-travada', 'setup-virgem', 'setup-virgem-1100', 'sidechat-chip', 'sidechat-lateral', 'tutor-desligado', 'tutor-desligado-foco', 'tutor-desligado-ligar', 'tutor-lado', 'tutor-mesa', 'tutor-sessao', 'tutor-sessao-clamp', 'tutor-state'];

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'par-telas-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

function opcoesDaTela(definicao, contexto = {tema: 'claro'}) {
  return typeof definicao.opcoesEstado === 'function' ? definicao.opcoesEstado(contexto) : {...(definicao.opcoesEstado || {})};
}

test('definicoes: cada tela esperada tem estado travado, escopo, fiel, porte num lancamento e validacao', () => {
  assert.deepEqual([...NOMES_TELAS].sort(), ESPERADAS);
  for (const nome of NOMES_TELAS) {
    const definicao = TELAS[nome];
    assert.equal(definicao.id, nome, `${nome}: id da definicao`);
    assert.equal(typeof definicao.nome, 'string', `${nome}: nome`);
    assert.ok(definicao.nome.length > 0, `${nome}: nome nao vazio`);
    if (definicao.virgem === true) {
      assert.equal(definicao.estado, undefined, `${nome}: tela virgem nao usa estado travado semeado`);
      assert.ok(definicao.bounds && Number.isFinite(definicao.bounds.width) && Number.isFinite(definicao.bounds.height),
        `${nome}: limites da janela do runtime virgem`);
    } else {
      assert.ok(NOMES_ESTADO_TRAVADO.includes(definicao.estado), `${nome}: estado ${definicao.estado} deve existir em NOMES_ESTADO_TRAVADO`);
      assert.ok(definicao.opcoesEstado === undefined || (definicao.opcoesEstado && typeof definicao.opcoesEstado === 'object') || typeof definicao.opcoesEstado === 'function',
        `${nome}: opcoesEstado deve ser objeto/funcao`);
    }
    assert.equal(typeof definicao.escopo?.descricao, 'string', `${nome}: escopo.descricao`);
    assert.equal(typeof definicao.escopo?.achar, 'function', `${nome}: escopo.achar`);
    assert.equal(typeof definicao.fiel, 'function', `${nome}: fluxo fiel`);
    assert.ok(Array.isArray(definicao.porte?.ops), `${nome}: porte.ops deve ser array (um lancamento de gestos)`);
    for (let i = 0; i < definicao.porte.ops.length; i++) {
      assert.notEqual(definicao.porte.ops[i], 'moveabs', `${nome}: o runner e quem move o ponteiro para fora no fim`);
      if (definicao.porte.ops[i] !== 'wait') continue;
      const ms = Number(definicao.porte.ops[i + 1]);
      assert.ok(Number.isFinite(ms) && ms > 0 && ms <= 2000, `${nome}: pausa ${definicao.porte.ops[i + 1]} ms antes de abrir a tela; esperado ate 2000 ms`);
    }
    assert.equal(typeof definicao.validar, 'function', `${nome}: validar`);
    assert.throws(() => definicao.validar([], {lado: 'fiel'}), (erro) => {
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      return true;
    }, `${nome}: validar recusa despejo vazio com recebido/esperado`);
  }
});

test('definicoes: arquivos do roteiro ficam abaixo de 500 linhas', () => {
  const dirDefinicoes = path.join(SCRIPTS, 'par-telas');
  const arquivos = [
    path.join(SCRIPTS, 'capturar-par-estatisticas-relogio.mjs'),
    path.join(SCRIPTS, 'capturar-par-tela.mjs'),
    path.join(SCRIPTS, 'par-estrutural.mjs'),
    ...(existsSync(dirDefinicoes) ? readdirSync(dirDefinicoes).filter((nome) => nome.endsWith('.mjs')).sort().map((nome) => path.join(dirDefinicoes, nome)) : []),
  ];
  for (const arquivo of arquivos) {
    const linhas = readFileSync(arquivo, 'utf8').split('\n');
    if (linhas.at(-1) === '') linhas.pop();
    assert.ok(linhas.length < 500, `${path.relative(RAIZ_TAURI, arquivo)} tem ${linhas.length} linhas; esperado menos de 500`);
  }
});

test('argumentos invalidos: erro nomeia o recebido e o esperado sem abrir app', () => {
  const casos = [
    {args: ['tela-inexistente', 'claro'], recebido: 'tela-inexistente', esperado: /esperado.*uma de/},
    {args: ['busca', 'medio'], recebido: 'medio', esperado: /esperado.*claro.*escuro/},
    {args: ['busca'], recebido: /tema|ausente|null/, esperado: /esperado.*claro.*escuro/},
    {args: [], recebido: /tela|ausente|null/, esperado: /esperado.*uma de/},
  ];
  for (const caso of casos) {
    const r = spawnSync(process.execPath, [CLI, ...caso.args], {encoding: 'utf8', env: {...process.env, SUMMA_PORTE_BIN: ''}});
    assert.equal(r.status, 1, `args=${JSON.stringify(caso.args)} deveria falhar: ${r.stderr}`);
    assert.match(r.stderr, /recebido/);
    assert.match(r.stderr, /esperado/);
    if (typeof caso.recebido === 'string') assert.ok(r.stderr.includes(caso.recebido), r.stderr);
    else assert.match(r.stderr, caso.recebido);
    assert.match(r.stderr, caso.esperado);
  }
});

test('semente: cada tela da o mesmo hash nos dois lados e confere no disco', () => {
  for (const nome of NOMES_TELAS) {
    const definicao = TELAS[nome];
    if (definicao.virgem === true) {
      comBase((base) => {
        const raizFiel = path.join(base, 'fiel');
        const raizPorte = path.join(base, 'porte');
        mkdirSync(raizFiel);
        mkdirSync(raizPorte);
        prepararRuntimeVirgem({lado: 'fiel', raiz: raizFiel, tema: 'claro', bounds: definicao.bounds});
        prepararRuntimeVirgem({lado: 'porte', raiz: raizPorte, tema: 'claro', bounds: definicao.bounds});
        assert.deepEqual(JSON.parse(readFileSync(path.join(raizFiel, 'desk.json'), 'utf8')),
          {theme: 'light', uiLanguage: 'pt-BR', bounds: definicao.bounds}, `${nome}: fiel so tema/idioma/limites`);
        assert.deepEqual(JSON.parse(readFileSync(path.join(raizPorte, 'estado.json'), 'utf8')),
          {theme: 'light', uiLanguage: 'pt-BR'}, `${nome}: porte so tema/idioma`);
        assert.deepEqual(JSON.parse(readFileSync(path.join(raizPorte, 'janela-limites.json'), 'utf8')),
          definicao.bounds, `${nome}: porte limites da janela`);
        assert.equal(existsSync(path.join(raizFiel, 'config.json')), false, `${nome}: fiel sem config/materia`);
        assert.equal(existsSync(path.join(raizPorte, 'config.json')), false, `${nome}: porte sem config/materia`);
      });
      continue;
    }
    comBase((base) => {
      const raizFiel = path.join(base, 'fiel');
      const raizPorte = path.join(base, 'porte');
      const fiel = montarEstadoTravado(definicao.estado, {
        ...opcoesDaTela(definicao, {tema: 'claro', lado: 'fiel', raiz: raizFiel}),
        lado: 'fiel', raiz: raizFiel, tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS,
      });
      const porte = montarEstadoTravado(definicao.estado, {
        ...opcoesDaTela(definicao, {tema: 'claro', lado: 'porte', raiz: raizPorte}),
        lado: 'porte', raiz: raizPorte, tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS,
      });
      assert.match(fiel.hash, /^[0-9a-f]{64}$/, `${nome}: hash fiel`);
      assert.equal(fiel.hash, porte.hash, `${nome}: hash fiel x porte`);
      const cf = conferirEstadoTravado({nome: definicao.estado, lado: 'fiel', raiz: fiel.raiz, hashDeclarado: fiel.hash});
      const cp = conferirEstadoTravado({nome: definicao.estado, lado: 'porte', raiz: porte.raiz, hashDeclarado: porte.hash});
      assert.equal(cf.ok, true, `${nome}: fiel confere (${cf.divergencias.join('; ')})`);
      assert.equal(cp.ok, true, `${nome}: porte confere (${cp.divergencias.join('; ')})`);
      const fielNotas = JSON.parse(readFileSync(path.join(fiel.raiz, 'pdf-notes.json'), 'utf8'));
      const porteNotas = JSON.parse(readFileSync(path.join(porte.raiz, 'estudo', 'pdf-notes.json'), 'utf8'));
      assert.deepEqual(fielNotas, porteNotas, `${nome}: pdf-notes.json igual nos dois lados`);
      if (nome === 'notas') {
        assert.ok(Array.isArray(fielNotas['curso-b1']) && fielNotas['curso-b1'].length >= 2, 'notas: semente de anotacoes tem cartoes');
      } else {
        assert.deepEqual(fielNotas, {}, `${nome}: sem pdfNotes (a semente e a do estado travado)`);
      }
      if (nome === 'marcas' || nome === 'marcas-form') {
        for (const raiz of [fiel.raiz, porte.raiz]) {
          const livros = readdirSync(path.join(raiz, 'livros')).filter((dir) => /^[a-f0-9]{64}$/.test(dir));
          assert.equal(livros.length, 1, `${nome}: fixture de livro copiada para ${raiz}`);
          assert.ok(existsSync(path.join(raiz, 'livros', livros[0], 'livro.pdf')), `${nome}: livro.pdf copiado`);
        }
      }
    });
  }
});

test('escopos das marcas acham o popover e o formulario e recusam despejo sem eles', () => {
  const pop = 'body>section:nth-of-type(1)>div:nth-of-type(1)';
  for (const texto of ['Marcar esta página', 'Desmarcar esta página']) {
    const linhas = [
      {caminho: 'body', tag: 'body', texto: '', attrs: {}},
      {caminho: pop, tag: 'div', texto: '', attrs: {}},
      {caminho: `${pop}>button:nth-of-type(1)`, tag: 'button', texto, attrs: {}},
    ];
    assert.equal(escopoMarcasLista().achar(linhas), pop, `lista com "${texto}" acha o popover`);
  }
  assert.throws(() => escopoMarcasLista().achar([{caminho: 'body', tag: 'body', texto: '', attrs: {}}]), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    return true;
  });
  const form = `${pop}>form:nth-of-type(1)`;
  const linhasForm = [
    {caminho: pop, tag: 'div', texto: '', attrs: {}},
    {caminho: form, tag: 'form', texto: '', attrs: {}},
    {caminho: `${form}>q:nth-of-type(1)`, tag: 'q', texto: `${TEXTO_FORM} ...`, attrs: {}},
  ];
  assert.equal(escopoMarcasForm().achar(linhasForm), form, 'formulario acha o <form> ancestral de <q>');
  assert.throws(() => escopoMarcasForm().achar([{caminho: pop, tag: 'div', texto: '', attrs: {}}]), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    return true;
  });
});

test('fixture de livros: indice na versao atual, tutor.json presente e somente dados sinteticos', () => {
  const dir = path.join(RAIZ_TAURI, 'fixtures-capturas', 'altura-linha', 'livros');
  const ids = readdirSync(dir).filter((nome) => /^[a-f0-9]{64}$/.test(nome));
  assert.equal(ids.length, 1, 'uma fixture de livro sintetica');
  const pasta = path.join(dir, ids[0]);
  const indice = JSON.parse(readFileSync(path.join(pasta, 'indice.json'), 'utf8'));
  assert.equal(indice.versao, VERSAO_INDICE,
    `indice.json com versao ${indice.versao} abriria o leitor e regravava indice.json (esperado ${VERSAO_INDICE})`);
  assert.match(indice.titulo, /sint[ée]tico/i, 'titulo sintetico');
  const pdfTexto = readFileSync(path.join(pasta, 'livro.pdf'), 'latin1');
  assert.ok(pdfTexto.includes('Livro sintetico B.7'), 'PDF sintetico da fixture');
  for (const [nome, texto] of [['indice.json', JSON.stringify(indice)], ['livro.pdf', pdfTexto],
    ['marcas.json', readFileSync(path.join(pasta, 'marcas.json'), 'utf8')],
    ['leitura.json', readFileSync(path.join(pasta, 'leitura.json'), 'utf8')],
    ['tutor.json', readFileSync(path.join(pasta, 'tutor.json'), 'utf8')]]) {
    const achado = /\/Users\/|\/Volumes\/|FariaDev/i.exec(texto);
    assert.equal(achado, null, `${nome}: recebido ${JSON.stringify(achado?.[0] ?? null)}; esperado fixture sem dado real`);
  }
  const tutor = JSON.parse(readFileSync(path.join(pasta, 'tutor.json'), 'utf8'));
  assert.equal(tutor.engine, 'opencode', 'tutor.json sintetico evita o tutor do livro gravar tutor.json no porte');
  assert.match(tutor.id, /^[a-f0-9-]{36}$/, 'id de sessao do tutor.json no formato esperado');
  const leitura = JSON.parse(readFileSync(path.join(pasta, 'leitura.json'), 'utf8'));
  assert.deepEqual(leitura.leuAte, {pagina: 1, passo: 1}, 'leitura sintetica com passo 1 lido');
  assert.equal(leitura.ativa, true, 'leitura sintetica ativa');
  const marcas = JSON.parse(readFileSync(path.join(pasta, 'marcas.json'), 'utf8'));
  assert.deepEqual(marcas.paginas, [{pagina: 1}], 'pagina 1 marcada');
  assert.equal(marcas.trechos.length, 1, 'um trecho marcado');
  assert.match(marcas.trechos[0].id, /^[a-f0-9-]{36}$/, 'id de trecho no formato esperado');
});

test('seleção: sete tempos, 28 fotos e validadores do par fiel/porte nos dois temas', async () => {
  const {ESTADOS_SELECAO, fotosSelecao, validarSelecaoAntes, validarTintaReaberta} = await import('../scripts/par-telas/selecao-apoio.mjs');
  assert.deepEqual([...ESTADOS_SELECAO], ['antes', 'selecao', 'citar', 'enviado', 'tinta-dialogo', 'tinta-salva', 'tinta-reaberta']);
  const todas = ['claro', 'escuro'].flatMap((tema) => ['fiel', 'porte'].flatMap((lado) => fotosSelecao(lado, tema)));
  assert.equal(todas.length, 28, 'sete tempos x dois lados x dois temas');
  assert.equal(new Set(todas).size, 28, 'nomes de foto únicos');
  assert.throws(() => validarSelecaoAntes([], {lado: 'fiel'}), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    return true;
  });
  assert.throws(() => validarTintaReaberta([], {lado: 'porte'}), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    return true;
  });
});

test('escopo por id acha o caminho e recusa ausente/duplicado nomeando recebido e esperado', () => {
  const linhas = [
    {caminho: 'body', tag: 'body', texto: '', attrs: {}},
    {caminho: 'body>dialog:nth-of-type(17)', tag: 'dialog', texto: '', attrs: {id: 'study-search-dialog'}},
  ];
  const escopo = escopoId('study-search-dialog');
  assert.equal(escopo.descricao, '#study-search-dialog');
  assert.equal(escopo.achar(linhas), 'body>dialog:nth-of-type(17)');
  assert.throws(() => escopoId('nao-existe').achar(linhas), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    return true;
  });
  const duplicado = [...linhas, {caminho: 'body>dialog:nth-of-type(18)', tag: 'dialog', texto: '', attrs: {id: 'study-search-dialog'}}];
  assert.throws(() => escopo.achar(duplicado), /recebido/);
});
