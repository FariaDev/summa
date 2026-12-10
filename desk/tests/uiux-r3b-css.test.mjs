import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/* Rodada 3 de UI/UX, letra B (achados 6 e 9): o número da página apagado pela
   opacidade, o "pensando" apagado pelo piso da máscara do brilho, os
   metadados do modelo cortados numa linha só e a seleção que sumia no escuro
   (o fundo --selected escuro é igual ao --raised do popover). */
const desk = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(desk, rel), 'utf8');
const style = read('style.css');
const readers = read('src/readers.css');
const tutorChat = read('src/tutor/tutor-chat.css');
const modelPicker = read('src/model-picker.css');
const pdfTemplate = read('src/materials/pdf-template.css');

/**
 * Lê `--nome:light-dark(#claro,#escuro)` do style.css.
 * @param {string} name token sem os dois traços
 * @returns {{light: string, dark: string}}
 */
function themeToken(name) {
  const match = style.match(new RegExp(`--${name}:light-dark\\((#[0-9a-f]{6}),(#[0-9a-f]{6})\\)`));
  assert.ok(match, `--${name}: esperado light-dark(#rrggbb,#rrggbb) no style.css`);
  return {light: match[1], dark: match[2]};
}

/** @param {string} hex */
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** @param {string} a @param {string} b */
function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Mistura `fg` sobre `bg` com alfa `alpha` (o piso da máscara / a opacidade). */
function blend(fg, bg, alpha) {
  return '#' + [1, 3, 5].map((i) => Math.round(
    parseInt(fg.slice(i, i + 2), 16) * alpha + parseInt(bg.slice(i, i + 2), 16) * (1 - alpha),
  ).toString(16).padStart(2, '0')).join('');
}

test('achado 6: o número da página usa o --muted dos rótulos, sem opacidade que apaga', () => {
  const rule = readers.match(/\.pdf-page::before\{([^}]*)\}/);
  assert.ok(rule, 'readers.css: esperado .pdf-page::before');
  assert.match(rule[1], /color:var\(--muted\)/, `o número da página sai do token dos rótulos de Configurações: ${rule[1]}`);
  const opacity = /opacity:([\d.]+)/.exec(rule[1]);
  assert.ok(!opacity || Number(opacity[1]) >= 1, `opacity ${opacity?.[1]} apagava o número (3,23:1 com .65)`);
  /* A página é sempre branca e o template do material redefine --muted nela
     (#5c6670); os dois tons precisam passar AA sobre o branco. */
  const bg = '#ffffff';
  const muted = themeToken('muted').light;
  assert.ok(contrastRatio(muted, bg) >= 4.5, `--muted claro ${muted} sobre a página dá ${contrastRatio(muted, bg).toFixed(2)}:1, esperado ≥ 4,5:1`);
  const templateMuted = pdfTemplate.match(/--muted:(#[0-9a-f]{6})/)?.[1];
  assert.ok(templateMuted, 'pdf-template.css: esperado --muted do template');
  assert.ok(contrastRatio(templateMuted, bg) >= 4.5, `--muted do template ${templateMuted} sobre a página dá ${contrastRatio(templateMuted, bg).toFixed(2)}:1, esperado ≥ 4,5:1`);
});

test('achado 6: no ponto mais apagado do brilho, "O tutor está pensando…" ainda passa AA nos dois temas', () => {
  const shine = tutorChat.match(/\.work-shine\{([^}]*)\}/);
  assert.ok(shine, 'tutor-chat.css: esperado .work-shine');
  const floors = [...shine[1].matchAll(/color-mix\(in srgb,var\(--mix-black\)\s+([\d.]+)%/g)].map((m) => Number(m[1]) / 100);
  assert.ok(floors.length >= 2, `a máscara do brilho tem piso nos dois lados do gradiente: ${shine[1]}`);
  const floor = Math.min(...floors);
  const title = tutorChat.match(/\.work\[data-live=true\] \.work-title\{([^}]*)\}/);
  assert.ok(title, 'tutor-chat.css: esperado o título do turno vivo');
  assert.match(title[1], /color:var\(--fg\)/, 'o título já sai do --fg, mais forte que o --muted; quem clareava era a máscara');
  /* Pior caso: o texto inteiro sob o piso da máscara, sobre o fundo do tema. */
  for (const theme of ['light', 'dark']) {
    const fg = themeToken('fg')[theme];
    const bg = themeToken('bg')[theme];
    const worst = blend(fg, bg, floor);
    const ratio = contrastRatio(worst, bg);
    assert.ok(ratio >= 4.5, `${theme}: --fg sob o piso ${floor} da máscara (${worst} sobre ${bg}) dá ${ratio.toFixed(2)}:1, esperado ≥ 4,5:1`);
  }
});

test('achado 9: os metadados do modelo quebram em até duas linhas no popover largo', () => {
  const rule = modelPicker.match(/(?:^|\n)\.model-row-note\{([^}]*)\}/);
  assert.ok(rule, 'model-picker.css: esperado .model-row-note');
  assert.doesNotMatch(rule[1], /white-space:\s*nowrap/, `a nota não pode cortar numa linha só: ${rule[1]}`);
  assert.doesNotMatch(rule[1], /text-overflow:\s*ellipsis/, `a nota não pode terminar em reticências: ${rule[1]}`);
  assert.match(rule[1], /-webkit-line-clamp:\s*2/, `a nota quebra em no máximo duas linhas: ${rule[1]}`);
  assert.match(rule[1], /overflow-wrap:\s*anywhere/, `palavra longa quebra em vez de estourar a linha: ${rule[1]}`);
});

test('achado 9: a linha selecionada se destaca do popover no escuro (não é o --selected sobre o --raised)', () => {
  const rule = modelPicker.match(/\.model-row\[aria-selected="true"\]\{([^}]*)\}/);
  assert.ok(rule, 'model-picker.css: esperado .model-row[aria-selected="true"]');
  assert.match(rule[1], /background:light-dark\(var\(--selected\),var\(--active\)\)/, `a seleção usa --selected no claro e --active no escuro: ${rule[1]}`);
  const raisedDark = themeToken('raised').dark;
  const activeDark = themeToken('active').dark;
  assert.notEqual(activeDark, raisedDark, 'no escuro o fundo da seleção não pode ser o mesmo do popover (--raised)');
  const hoverRowDark = themeToken('hover-row').dark;
  assert.ok(luminance(hoverRowDark) > luminance(activeDark), `no escuro a linha sob o mouse (${hoverRowDark}) segue mais clara que a selecionada (${activeDark})`);
  const selectedLight = themeToken('selected').light;
  assert.ok(contrastRatio(selectedLight, '#ffffff') > 1.3, `no claro a seleção ${selectedLight} se destaca do popover branco`);
});
