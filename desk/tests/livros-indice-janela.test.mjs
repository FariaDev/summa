/* Janela oculta do índice do livro (#742, revisão): só o frame principal
   dela lê o arquivo e reporta progresso; um subframe estranho, mesmo com o
   sender certo, é recusado. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {criarIndexador} = require('../src/livros/indice-janela.cjs');

test('só o frame principal da janela de índice lê e reporta progresso (#742)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'indice-janela-'));
  const arquivo = path.join(dir, 'livro.pdf');
  fs.writeFileSync(arquivo, 'conteúdo do livro');
  const registrados = new Map();
  const registrar = {
    handle(canal, fn, opts) { registrados.set(canal, {fn, opts}); },
    on(canal, fn, opts) { registrados.set(canal, {fn, opts}); },
  };
  let janela = null;
  let progressoVisto = null;
  class FakeJanelaIndice {
    constructor() {
      const quarto = this;
      this.webContents = {
        mainFrame: null,
        setWindowOpenHandler() {},
        on() {},
        async executeJavaScript() {
          const wc = quarto.webContents;
          const estranho = {sender: wc, senderFrame: {id: 'subframe'}};
          const principal = {sender: wc, senderFrame: wc.mainFrame};
          /* Leitura: o frame estranho é recusado, o principal lê. */
          assert.throws(() => registrados.get('livros-indice-ler').fn(estranho), /não autorizada/);
          assert.equal(registrados.get('livros-indice-ler').opts.allowSender(estranho), false);
          const lido = await registrados.get('livros-indice-ler').fn(principal);
          assert.equal(lido.toString(), 'conteúdo do livro');
          /* Progresso: o estranho não move a barra; o principal move. */
          registrados.get('livros-indice-progresso').fn(estranho, 9, 10);
          assert.equal(progressoVisto, null);
          registrados.get('livros-indice-progresso').fn(principal, 2, 10);
          assert.deepEqual(progressoVisto, [2, 10]);
          return {};
        },
      };
      this.webContents.mainFrame = this.webContents;
      janela = this;
    }
    loadFile() { return Promise.resolve(); }
    isDestroyed() { return true; }
    destroy() {}
  }
  try {
    const indexar = criarIndexador({BrowserWindow: FakeJanelaIndice, registrar});
    await indexar(arquivo, (pagina, total) => { progressoVisto = [pagina, total]; });
    assert.ok(janela, 'a janela falsa foi criada');
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});
