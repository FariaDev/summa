/* GeoGebra: teclado recolhido na abertura e cabeçalho na voz do aluno (#785).
   A aba abre o applet da web/offline em desk/ggb.html; a nota da barra é
   ggb.bar.note nos dois idiomas. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const deskDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (name) => JSON.parse(fs.readFileSync(path.join(deskDir, 'src', 'locales', name), 'utf8'));

test('o applet nasce com showKeyboardOnFocus desligado (teclado só pelo botão do aluno)', () => {
 const html = fs.readFileSync(path.join(deskDir, 'ggb.html'), 'utf8');
 assert.match(html, /showKeyboardOnFocus\s*:\s*false/, 'ggb.html deve criar o applet com showKeyboardOnFocus:false');
 assert.doesNotMatch(html, /showKeyboardOnFocus\s*:\s*true/, 'o teclado não pode voltar a abrir sozinho');
});

test('ggb.bar.note fala com o aluno, curto, nos dois idiomas (#785)', () => {
 const pt = readJson('pt-BR.json')['ggb.bar.note'];
 const en = readJson('en.json')['ggb.bar.note'];
 assert.equal(pt, 'Peça ao tutor para construir e conferir aqui.');
 assert.equal(en, 'Ask the tutor to build and check here.');
 assert.doesNotMatch(pt, /O tutor pode/, 'a nota não pode falar como o sistema');
 assert.doesNotMatch(en, /The tutor can/, 'the note must not speak as the system');
 assert.ok(pt.length < 'O tutor pode ler e comandar o applet pela ferramenta geogebra.'.length, 'pt-BR mais curto que o antigo');
 assert.ok(en.length < 'The tutor can read the applet and drive it through the geogebra tool.'.length, 'EN shorter than the old note');
 const index = fs.readFileSync(path.join(deskDir, 'index.html'), 'utf8');
 assert.ok(index.includes(`data-i18n="ggb.bar.note">${pt}<`), 'o texto estático do cabeçalho acompanha o catálogo pt-BR');
});
