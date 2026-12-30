// @ts-check
/* O script da página do celular mora numa string crua do Rust: uma barra
   dobrada ali já o impediu de carregar, e nenhuma foto saía. Aqui ele roda. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// O checkout do Windows vem com CRLF; o Rust lê LF nos textos do fonte.
const rs = fs.readFileSync(new URL('../src-tauri/src/phone/pagina.rs', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const cru = (/** @type {string} */ nome) => rs.split(`const ${nome}: &str = r#"`)[1].split('"#;')[0];

test('o script da página do celular carrega e escreve o endereço e os textos certos', () => {
  const script = cru('SCRIPT_JS').replace('__UPLOADER__', () => cru('UPLOADER_JS'));
  assert.doesNotThrow(() => new Function(script.replace(/__[A-Z]+__/g, '{}')));
  const preencher = script.match(/const fill=.*?;\n/)?.[0] || '';
  assert.equal(new Function(`${preencher}return fill('Enviando {n} de {total}…',{n:1,total:3})`)(), 'Enviando 1 de 3…');
  const barra = script.match(/location\.pathname\.replace\([^)]*\)\+'\/photo'/)?.[0] || '';
  assert.equal(new Function('location', `return ${barra}`)({pathname: '/codigo/'}), '/codigo/photo');
});
