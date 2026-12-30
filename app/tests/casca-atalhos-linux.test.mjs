import {test} from 'node:test';
import assert from 'node:assert/strict';

import {criarMetodosAtalhos} from '../casca-real/atalhos-shim.mjs';

function janelaTecladoFalsa(t, plataforma = 'Linux x86_64') {
  const ouvintes = [];
  const ouvintesCaptura = [];
  const anterior = globalThis.window;
  globalThis.window = {
    navigator: {platform: plataforma},
    addEventListener(tipo, ouvinte, captura) {
      if (tipo === 'keydown') (captura ? ouvintesCaptura : ouvintes).push(ouvinte);
    },
  };
  t.after(() => {
    if (anterior === undefined) delete globalThis.window;
    else globalThis.window = anterior;
  });
  criarMetodosAtalhos({registrarReal() {}, registrarChamada() {}});
  return (target, props = {}) => {
    const evento = {
      key: 'Escape', target, defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
      ...props,
    };
    ouvintesCaptura.forEach(ouvinte => ouvinte(evento));
    ouvintes.forEach(ouvinte => ouvinte(evento));
    return evento;
  };
}

function campoEmDialogoFalso({tipo = 'search', valor = '', modal = true, comEdicao = false} = {}) {
  const dialogo = new EventTarget();
  dialogo.open = true;
  dialogo.pedidos = 0;
  dialogo.requestClose = () => {
    dialogo.pedidos++;
    if (dialogo.dispatchEvent(new Event('cancel', {cancelable: true}))) dialogo.open = false;
  };
  if (comEdicao) dialogo.addEventListener('cancel', evento => evento.preventDefault());
  const campo = {
    value: valor,
    matches: seletor => tipo === 'search' && seletor === 'input[type="search"]',
    closest: seletor => modal && seletor === 'dialog:modal' ? dialogo : null,
  };
  return {campo, dialogo};
}

test('Linux: Esc na busca do diálogo cancela o modal em vez de limpar a busca', t => {
  const pressionar = janelaTecladoFalsa(t);
  const {campo, dialogo} = campoEmDialogoFalso();
  assert.equal(pressionar(campo).defaultPrevented, true);
  assert.equal(dialogo.open, false);
  assert.equal(dialogo.pedidos, 1);
});

test('Linux sem requestClose: Esc na busca ainda fecha o diálogo e respeita o veto', t => {
  const pressionar = janelaTecladoFalsa(t);
  for (const comEdicao of [false, true]) {
    const {campo, dialogo} = campoEmDialogoFalso({comEdicao});
    delete dialogo.requestClose;
    dialogo.close = () => { dialogo.open = false; };
    assert.equal(pressionar(campo).defaultPrevented, true);
    assert.equal(dialogo.open, comEdicao);
  }
});

test('Linux: Configurações pode vetar o cancelamento com edição pendente', t => {
  const pressionar = janelaTecladoFalsa(t);
  const {campo, dialogo} = campoEmDialogoFalso({comEdicao: true});
  assert.equal(pressionar(campo).defaultPrevented, true);
  assert.equal(dialogo.open, true);
  assert.equal(dialogo.pedidos, 1);
});

test('Linux: Esc mantém o caminho normal fora da busca modal ou já consumido', t => {
  const pressionar = janelaTecladoFalsa(t);
  const notas = campoEmDialogoFalso({tipo: 'textarea'});
  const naoModal = campoEmDialogoFalso({modal: false});
  const buscaPreenchida = campoEmDialogoFalso({valor: 'sintético'});
  const {campo, dialogo} = campoEmDialogoFalso();
  for (const alvo of [notas, naoModal, buscaPreenchida]) {
    assert.equal(pressionar(alvo.campo).defaultPrevented, false);
    assert.equal(alvo.dialogo.pedidos, 0);
  }
  assert.equal(pressionar(null).defaultPrevented, false);
  assert.equal(pressionar(campo, {isComposing: true}).defaultPrevented, false);
  assert.equal(pressionar(campo, {defaultPrevented: true}).defaultPrevented, true);
  assert.equal(pressionar(campo, {key: 'Enter'}).defaultPrevented, false);
  assert.equal(dialogo.pedidos, 0);
});

test('Windows e macOS: Esc na busca modal fica com o webview', async t => {
  for (const plataforma of ['Win32', 'MacIntel']) {
    await t.test(plataforma, t => {
      const pressionar = janelaTecladoFalsa(t, plataforma);
      const {campo, dialogo} = campoEmDialogoFalso();
      assert.equal(pressionar(campo).defaultPrevented, false);
      assert.equal(dialogo.pedidos, 0);
    });
  }
});

const tabInversoWebKit = {key: 'Unidentified', code: 'Tab', ctrlKey: true, shiftKey: true};

test('Linux: Ctrl+Shift+Tab chega ao renderer como Tab no evento original', t => {
  const pressionar = janelaTecladoFalsa(t);
  const evento = pressionar(null, {...tabInversoWebKit, repeat: true, isTrusted: true});
  assert.equal(evento.key, 'Tab');
  assert.equal(evento.code, 'Tab');
  assert.equal(evento.ctrlKey && evento.shiftKey, true);
  assert.equal(evento.repeat && evento.isTrusted, true);
  assert.equal(evento.defaultPrevented, false);
});

test('Linux: normalização não altera Ctrl+Tab, Shift+Tab ou combinações não reconhecidas', t => {
  const pressionar = janelaTecladoFalsa(t);
  const outros = [
    {key: 'Tab', shiftKey: false},
    {ctrlKey: false},
    {shiftKey: false},
    {altKey: true},
    {metaKey: true},
    {code: 'KeyQ'},
    {key: 'ArrowLeft'},
    {isComposing: true},
    {defaultPrevented: true},
  ];
  for (const outro of outros) {
    const props = {...tabInversoWebKit, ...outro};
    assert.equal(pressionar(null, props).key, props.key);
  }
});

test('Windows e macOS: não normaliza o Tab inverso', async t => {
  for (const plataforma of ['Win32', 'MacIntel']) {
    await t.test(plataforma, t => {
      const pressionar = janelaTecladoFalsa(t, plataforma);
      assert.equal(pressionar(null, tabInversoWebKit).key, 'Unidentified');
    });
  }
});
