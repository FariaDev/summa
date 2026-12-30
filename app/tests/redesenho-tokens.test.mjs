// @ts-check
/* Tokens do redesenho: contraste nos dois temas, nada escrito fora dos tokens e
   a fonte da interface embutida com a licença. Vem dos testes contrast,
   css-tokens, radius-tokens e fonts da 1.5.3, com os valores aprovados. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const CASCA = path.resolve(import.meta.dirname, '..', 'casca-real');
const style = fs.readFileSync(path.join(CASCA, 'style.css'), 'utf8');
const TEMAS = /** @type {const} */ (['claro', 'escuro']);

/** Tom do token num tema, seguindo `var(--outro)`. @param {string} nome @param {'claro'|'escuro'} tema @returns {string} */
function tom(nome, tema) {
  const valor = style.match(new RegExp(`[ ;{]--${nome}:([^;]+);`))?.[1];
  assert.ok(valor, `style.css sem --${nome}`);
  const outro = valor.match(/^var\(--([\w-]+)\)$/);
  if (outro) return tom(outro[1], tema);
  const par = valor.match(/^light-dark\((#[0-9a-f]{6}),(#[0-9a-f]{6})\)$/);
  const cor = par ? par[tema === 'claro' ? 1 : 2] : valor;
  assert.match(cor, /^#[0-9a-f]{6}$/, `--${nome}: ${valor}`);
  return cor;
}

/** @param {string} hex */
function luminancia(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** @param {string} a @param {string} b */
function contraste(a, b) {
  const [maior, menor] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (maior + 0.05) / (menor + 0.05);
}

/** @param {string[]} frentes @param {string[]} fundos @param {number} piso */
function exigir(frentes, fundos, piso) {
  for (const tema of TEMAS) for (const frente of frentes) for (const fundo of fundos) {
    const razao = contraste(tom(frente, tema), tom(fundo, tema));
    assert.ok(razao >= piso, `${tema}: --${frente} em --${fundo} dá ${razao.toFixed(2)}:1, esperado ≥ ${piso}:1`);
  }
}

/** @param {(nome: string) => boolean} serve @param {string} [pasta] @returns {string[]} */
function arquivos(serve, pasta = 'src') {
  return fs.readdirSync(path.join(CASCA, pasta), {withFileTypes: true}).flatMap((item) => {
    const rel = `${pasta}/${item.name}`;
    /* O modelo de PDF tem medida de papel; `generated/` sai das leis. */
    if (item.isDirectory()) return ['materials', 'generated'].includes(item.name) ? [] : arquivos(serve, rel);
    return serve(item.name) ? [rel] : [];
  });
}
const folhas = arquivos((nome) => nome.endsWith('.css'));
/** @param {string} rel */
const lerSemComentario = (rel) => fs.readFileSync(path.join(CASCA, rel), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

test('texto passa AA em toda superfície e a borda de controle passa 3:1', () => {
  const fundos = ['bg', 'nav', 'surface', 'raised', 'hover', 'selected'];
  exigir(['fg', 'fg-strong', 'muted'], fundos, 4.5);
  exigir(['faint', 'danger-text', 'success-text', 'warn-text'], ['bg', 'nav', 'surface', 'raised', 'hover'], 4.5);
  exigir(['border-strong'], ['bg', 'nav', 'surface', 'raised', 'hover'], 3);
});

test('cor da matéria: texto a 5:1 sobre ela e 3:1 sobre as superfícies', () => {
  const materias = ['calc', 'fis', 'alg', 'comp', 'geo', 'est', 'qui', 'none'].map((id) => `sub-${id}`);
  for (const tema of TEMAS) {
    for (const materia of materias) {
      const cor = tom(materia, tema);
      /* Sem cor de matéria o fundo é grafite, com a letra dele. */
      const texto = contraste(materia === 'sub-none' ? tom('sub-none-fg', tema) : '#161616', cor);
      assert.ok(Math.round(texto * 100) / 100 >= 5, `texto sobre --${materia} no ${tema}: ${texto.toFixed(2)}`);
      for (const fundo of ['bg', 'nav', 'surface']) {
        const razao = contraste(cor, tom(fundo, tema));
        assert.ok(razao >= 3, `--${materia} sobre --${fundo} no ${tema}: ${razao.toFixed(2)}`);
      }
    }
  }
  for (const nota of ['again', 'hard', 'good', 'easy']) exigir([`grade-${nota}`], ['bg', 'surface'], 4.5);
});

test('com o mouse em cima, a cor da matéria clareia no claro: Conferir e botão principal', () => {
  assert.match(style, /--subject-hover:light-dark\(color-mix\(in oklab,var\(--subject\) 90%,white\),color-mix\(in oklab,var\(--subject\) 84%,var\(--fg\)\)\);/);
  assert.match(style, /--primary-hover:var\(--subject-hover\);/);
  for (const folha of ['header.css', 'help-about.css', 'dialogs.css', 'composer/composer.css']) {
    const css = fs.readFileSync(path.join(CASCA, 'src', folha), 'utf8');
    assert.doesNotMatch(css, /filter:brightness/, `${folha}: use --primary-hover`);
  }
});

test('nenhum texto abaixo de 13px', () => {
  const tamanhos = [...style.matchAll(/--(fs-[\w-]+)\s*:\s*([\d.]+)px/g)];
  assert.ok(tamanhos.length > 3);
  for (const [, nome, px] of tamanhos) {
    assert.ok(Number(px) >= 13, `--${nome}: ${px}px`);
  }
});

/* Desenho com caixa fixa, e não texto de interface; a página do celular não
   carrega o style.css. */
const LITERAIS_ACEITOS = ['src/phone/phone-page.css', 'src/mascote/trio.css', 'src/model-picker.css', 'src/quadro/kit-roteiro/roteiro.css', 'src/novidades/cenas.css'];

test('as folhas não escrevem tamanho de letra, cor, canto nem sombra por conta própria', () => {
  /** @type {string[]} */
  const fora = [];
  for (const rel of folhas) {
    if (LITERAIS_ACEITOS.includes(rel)) continue;
    const css = lerSemComentario(rel);
    for (const [achado, valor] of css.matchAll(/font-size\s*:\s*([^;}]+)/g)) {
      if (/\dpx/.test(valor) && !valor.startsWith('clamp(13px') && !(rel === 'src/header.css' && valor === '8px')) fora.push(`${rel}: ${achado}`);
    }
    for (const [achado] of css.matchAll(/#[0-9a-f]{3,8}\b(?=[^{}]*[;}])|rgba?\([^)]*\)/gi)) {
      if (!/^#(?:add|bed|fade|face|dead|beef|cafe|decade|facade)$/i.test(achado)) fora.push(`${rel}: ${achado}`);
    }
    for (const [achado, valor] of css.matchAll(/border-radius\s*:\s*([^;}]+)/g)) {
      if (valor.replace(/var\(--r-(?:mark|xs|inner|sm|seg|md|lg|card|dialog|xl|toast|round)\)|\b(?:0|inherit)\b|[\s/]|!important/g, '')) fora.push(`${rel}: ${achado}`);
    }
    for (const [achado, valor] of css.matchAll(/box-shadow\s*:\s*([^;}]+)/g)) {
      if (!/^(?:none|var\(--[\w-]+\)|(?:inset )?0 0 0 [\d.]+px var\(--[\w-]+\))$/.test(valor.trim())) fora.push(`${rel}: ${achado}`);
    }
  }
  assert.deepEqual(fora, []);
});

test('texto de status usa os tons -text', () => {
  for (const rel of arquivos((nome) => /\.(?:css|mjs)$/.test(nome))) {
    assert.doesNotMatch(lerSemComentario(rel), /(?<![-\w])color\s*:\s*var\(--(?:danger|success|warn)[,)]/, rel);
  }
});

test('a fonte da interface vem no app, com a licença, e o PDF gerado não a usa', () => {
  const fontes = lerSemComentario('src/fonts.css');
  assert.match(fontes, /--font-sans:"Wix Madefor Text"/);
  for (const [, arquivo] of fontes.matchAll(/url\("([^"]+)"\)/g)) {
    assert.equal(fs.readFileSync(path.join(CASCA, 'src', arquivo)).toString('ascii', 0, 4), 'wOF2', arquivo);
  }
  assert.match(fs.readFileSync(path.join(CASCA, 'src/fonts/OFL-WixMadefor.txt'), 'utf8'), /SIL Open Font License, Version 1\.1/);
  for (const nome of fs.readdirSync(path.join(CASCA, 'src/materials')).filter((item) => /\.(?:css|html)$/.test(item))) {
    assert.doesNotMatch(lerSemComentario(`src/materials/${nome}`), /--font-sans|Wix/, nome);
  }
});
