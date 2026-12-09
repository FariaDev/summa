/* Caderno vazio nomeia o lugar de guardar (#787): quem guarda a resposta é o
   ícone de marcador, não um botão "Guardar" com esse nome. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const localesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'locales');
const readJson = (name) => JSON.parse(fs.readFileSync(path.join(localesDir, name), 'utf8'));

test('review.empty.body manda clicar no marcador da resposta (pt-BR e EN)', () => {
 const pt = readJson('pt-BR.json')['review.empty.body'];
 const en = readJson('en.json')['review.empty.body'];
 assert.equal(pt, 'Quando o tutor der uma boa resposta, clique no marcador dela para revisar.');
 assert.equal(en, 'When the tutor gives a good answer, click its bookmark to save it for review.');
 assert.ok(pt.length <= 80 && en.length <= 80, 'as duas frases cabem no teto de 80 de ui-text-length');
 assert.doesNotMatch(pt, /clique em Guardar para revisar/, 'não existe botão com esse nome na resposta');
 assert.doesNotMatch(en, /press “Save for review”/, 'there is no button with that name on the answer');
});
