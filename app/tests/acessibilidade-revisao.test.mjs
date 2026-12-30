// @ts-check
/* Achados da revisão externa de acessibilidade (2026-12-24) que cabem em regra
   de folha e de texto; o foco no simulado está em `simulado-tempo.test.mjs`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const ler = (/** @type {string} */ nome) => readFileSync(new URL(`../${nome}`, import.meta.url), 'utf8');
const folha = ler('casca-real/style.css');

/** Contraste da WCAG entre duas cores `#rrggbb`. @param {string} a @param {string} b */
function contraste(a, b) {
  const luz = (/** @type {string} */ cor) => {
    const [r, g, z] = [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * z;
  };
  const [maior, menor] = [luz(a), luz(b)].sort((x, y) => y - x);
  return (maior + 0.05) / (menor + 0.05);
}

test('número e tipo no código passam de 4,5:1 no fundo claro do bloco', () => {
  for (const nome of ['--code-num', '--code-type']) {
    const cor = folha.match(new RegExp(`${nome}:light-dark\\((#[0-9a-f]{6})`))?.[1];
    assert.ok(cor, `${nome} não está mais em style.css`);
    assert.ok(contraste(cor, '#f1f1f1') >= 4.5, `${nome} ${cor}: ${contraste(cor, '#f1f1f1').toFixed(2)}`);
  }
});

test('texto de aviso, erro e apoio passa de 4,5:1 na linha escolhida', () => {
  const fundo = folha.match(/--selected:light-dark\((#[0-9a-f]{6})/)?.[1];
  assert.ok(fundo);
  for (const nome of ['--muted', '--faint', '--warn-text', '--danger-text', '--success-text']) {
    const cor = folha.match(new RegExp(`${nome}:light-dark\\((#[0-9a-f]{6})`))?.[1];
    assert.ok(cor, `${nome} não está mais em style.css`);
    assert.ok(contraste(cor, fundo) >= 4.5, `${nome} ${cor}: ${contraste(cor, fundo).toFixed(2)}`);
  }
});

test('mais contraste pedido no sistema usa as mesmas cores da opção da Summa', () => {
  const daOpcao = folha.match(/:root\[data-contrast=more\]\{([^}]+)\}/)?.[1];
  const doSistema = folha.match(/@media \(prefers-contrast:more\)\{:root\{([^}]+)\}/)?.[1];
  assert.ok(daOpcao);
  assert.equal(doSistema, daOpcao);
});

test('a fórmula na caixa de mensagem tem papel, para o leitor de tela ler o rótulo', () => {
  assert.match(ler('casca-real/src/composer/composer-math-view.mjs'), /setAttribute\('role','math'\)/);
});

test('trocar de aba aparece com Control: ⌘Tab é do sistema no Mac', () => {
  assert.match(ler('casca-real/src/keys.mjs'), /id:'tab-cycle'[^}]*combo:'Ctrl\+Tab'/);
  assert.match(ler('casca.html'), /data-key="tab-cycle"[^>]*><span class="guide-combo"><kbd>⌃<\/kbd>/);
});
