// @ts-check
/* Regressão B.7: o bloco clássico embutido no casca.html concatena os
   módulos do shim num escopo só — declaração duplicada no topo (const/let)
   é SyntaxError em tempo de parse e derruba o window.desk inteiro em
   silêncio no WKWebView (casca estática sem renderer). Este teste compila
   o bloco gerado e falha se ele não compilar, em vez de deixar a tela
   morta só aparecer na prova visual. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('bloco do shim no casca.html compila como script clássico', () => {
  // Checkout Windows vem CRLF (sem .gitattributes no repo): normalizar antes
  // de procurar o marcador, como o gerador faz em lerNormalizado.
  const html = fs.readFileSync(path.join(RAIZ, 'casca.html'), 'utf8').replace(/\r\n/g, '\n');
  const inicio = html.indexOf('<script>\n/* Shim');
  const fim = html.indexOf('\n</script>', inicio);
  assert.ok(inicio >= 0 && fim > inicio, 'bloco do shim não achado no casca.html');
  const bloco = html.slice(inicio, fim);
  const corpo = bloco.slice(bloco.indexOf('>') + 1);
  assert.doesNotThrow(() => new Function(corpo), 'bloco embutido com erro de sintaxe (duplicado no escopo?)');
});
