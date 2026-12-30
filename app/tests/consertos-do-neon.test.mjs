// @ts-check
/* As sugestões do Neon que viraram conserto: a imagem do GeoGebra vai ao tutor,
   o ⌘Z desfaz o que a Summa insere no campo, uma cópia de backup por vez. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {EditorSelection, EditorState} from '@codemirror/state';
import {history, undo} from '@codemirror/commands';
import {addComposerText, replaceComposerRange} from '../casca-real/src/composer/composer-field.mjs';

const ler = (/** @type {string} */ p) => readFileSync(new URL(`../casca-real/src/${p}`, import.meta.url), 'utf8');

/** O campo sobre o histórico de verdade do CodeMirror, sem a tela. */
function campoComHistorico() {
  let state = EditorState.create({extensions: [history()]});
  const dispatch = (/** @type {any} */ tr) => { state = tr.state; };
  return /** @type {any} */ ({
    get value() { return state.doc.toString(); },
    set value(text) { state = EditorState.create({doc: text, extensions: [history()]}); },
    setSelectionRange(/** @type {number} */ a, /** @type {number} */ b) { dispatch(state.update({selection: EditorSelection.single(a, b)})); },
    insertText(/** @type {string} */ text) { dispatch(state.update(state.replaceSelection(text), {userEvent: 'input.paste'})); },
    desfazer() { return undo({state, dispatch}); },
  });
}

test('⌘Z tira a citação e depois o que a pessoa tinha digitado', () => {
  const campo = campoComHistorico();
  campo.insertText('minha dúvida');
  replaceComposerRange(campo, campo.value.length, campo.value.length, '\n\n> trecho\n\n');
  assert.equal(campo.value, 'minha dúvida\n\n> trecho\n\n');
  campo.desfazer();
  assert.equal(campo.value, 'minha dúvida');
  campo.desfazer();
  assert.equal(campo.value, '');
});

test('pedido pronto não zera o desfazer, e repetido não mexe no campo', () => {
  const campo = campoComHistorico(), doc = /** @type {any} */ ({getElementById: () => campo});
  campo.insertText('rascunho \n');
  assert.equal(addComposerText('Monte um plano', doc), 'rascunho\n\nMonte um plano');
  assert.equal(campo.value, 'rascunho\n\nMonte um plano');
  addComposerText('Monte um plano', doc);
  assert.equal(campo.value, 'rascunho\n\nMonte um plano');
  campo.desfazer();
  assert.equal(campo.value, 'rascunho \n');
});

test('citação, resposta da lateral e menu / entram pelo editor, sem trocar o value', () => {
  assert.doesNotMatch(ler('chat/chat-quote.mjs'), /prompt\.value\s*=[^=]/);
  assert.doesNotMatch(ler('composer/slash.mjs'), /field\.value\s*=[^=]/);
});

test('Conferir GeoGebra manda ao tutor a mesma imagem que a conversa mostra', () => {
  const fonte = ler('chat/chat.mjs');
  const corpo = fonte.slice(fonte.indexOf('export async function conferirGeogebra'));
  assert.match(corpo.slice(0, corpo.indexOf('\n}\n')), /promptWithPassivity\(\{text,refs:refs\(\),images:\[\{dataUrl:shot\.dataUrl\}\]\}/);
});

test('Fazer backup agora trava o botão até a cópia acabar, mesmo repintando no meio', () => {
  const fonte = ler('settings/settings-backup.mjs');
  assert.match(fonte, /running \? undefined : attempt\('cfg-bk-now'/);
  assert.match(fonte, /finally \{ lock\(false\); \}/);
  assert.equal(fonte.match(/#cfg-bk-run'\)\.disabled = (on|running) \|\| /g)?.length, 2);
});
