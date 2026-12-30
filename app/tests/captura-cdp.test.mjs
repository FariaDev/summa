// @ts-check
/* Casca de captura multiplataforma (scripts/captura-cdp.mjs e
   capturar-tauri-webdriver.mjs): funções puras provadas nos três SOs
   pelo npm test — binário do Electron por plataforma, ambiente
   isolado por plataforma (Windows ganha APPDATA/LOCALAPPDATA/
   USERPROFILE; ELECTRON_RUN_AS_NODE sempre fora) e análise de
   argumentos com erro nomeado. Nenhum processo é lançado aqui. */

import assert from 'node:assert/strict';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {
  ambienteIsoladoCaptura, analisarArgumentosCaptura, caminhoBinarioElectron,
} from '../scripts/captura-cdp.mjs';
import {analisarArgumentosWebDriver} from '../scripts/capturar-tauri-webdriver.mjs';

const DESK = join('base', 'desk');

describe('caminhoBinarioElectron por plataforma', () => {
  it('macOS usa o executável dentro do Electron.app', () => {
    const caminho = caminhoBinarioElectron(DESK, 'darwin');
    assert.ok(caminho.endsWith(join('Electron.app', 'Contents', 'MacOS', 'Electron')), caminho);
  });

  it('Windows usa electron.exe solto no dist', () => {
    const caminho = caminhoBinarioElectron(DESK, 'win32');
    assert.ok(caminho.endsWith(join('node_modules', 'electron', 'dist', 'electron.exe')), caminho);
  });

  it('Linux usa o binário solto electron no dist', () => {
    const caminho = caminhoBinarioElectron(DESK, 'linux');
    assert.ok(caminho.endsWith(join('node_modules', 'electron', 'dist', 'electron')), caminho);
    assert.ok(!caminho.endsWith('.exe'), caminho);
  });
});

describe('ambienteIsoladoCaptura por plataforma', () => {
  it('Windows recebe APPDATA, LOCALAPPDATA e USERPROFILE dentro da base', () => {
    const ambiente = ambienteIsoladoCaptura('BASE', 'win32', {ELECTRON_RUN_AS_NODE: '1', PATH: 'x'});
    assert.equal(ambiente.APPDATA, join('BASE', 'roaming'));
    assert.equal(ambiente.LOCALAPPDATA, join('BASE', 'local'));
    assert.equal(ambiente.USERPROFILE, join('BASE', 'home'));
    assert.equal(ambiente.HOME, join('BASE', 'home'));
    assert.equal(ambiente.TEMP, join('BASE', 'tmp'));
    assert.ok(!('ELECTRON_RUN_AS_NODE' in ambiente));
    assert.equal(ambiente.PATH, 'x');
  });

  it('POSIX recebe HOME/TMPDIR e nenhum APPDATA', () => {
    const ambiente = ambienteIsoladoCaptura('BASE', 'linux', {});
    assert.equal(ambiente.HOME, join('BASE', 'home'));
    assert.equal(ambiente.TMPDIR, join('BASE', 'tmp'));
    assert.ok(!('APPDATA' in ambiente));
    assert.ok(!('LOCALAPPDATA' in ambiente));
  });

  it('darwin não recebe variáveis de Windows', () => {
    const ambiente = ambienteIsoladoCaptura('BASE', 'darwin', {});
    assert.ok(!('APPDATA' in ambiente));
    assert.equal(ambiente.HOME, join('BASE', 'home'));
  });
});

describe('analisarArgumentosCaptura', () => {
  it('parseia tema, desk, saída e viewport com defaults 1600x1020@1', () => {
    const argumentos = analisarArgumentosCaptura(['escuro', '--desk', 'D', '--saida', 's.png']);
    assert.equal(argumentos.tema, 'escuro');
    assert.equal(argumentos.desk, 'D');
    assert.equal(argumentos.saida, 's.png');
    assert.deepEqual(
      {largura: argumentos.largura, altura: argumentos.altura, dsf: argumentos.dsf},
      {largura: 1600, altura: 1020, dsf: 1},
    );
  });

  it('tema inválido vira ERRO_USO nomeando valor e formato', () => {
    assert.throws(
      () => analisarArgumentosCaptura(['AZUL', '--desk', 'D', '--saida', 's.png']),
      /ERRO_USO: tema=AZUL; esperado claro ou escuro/,
    );
  });

  it('--desk ausente vira ERRO_USO', () => {
    assert.throws(
      () => analisarArgumentosCaptura(['claro', '--saida', 's.png']),
      /ERRO_USO: --desk ausente/,
    );
  });

  it('--largura não numérica vira ERRO_USO', () => {
    assert.throws(
      () => analisarArgumentosCaptura(['claro', '--desk', 'D', '--saida', 's.png', '--largura', 'abc']),
      /ERRO_USO: --largura=abc; esperado número positivo/,
    );
  });
});

describe('analisarArgumentosWebDriver', () => {
  it('parseia binário, saída e porta com viewport padrão', () => {
    const argumentos = analisarArgumentosWebDriver(['--binario', 'app', '--saida', 's.png']);
    assert.equal(argumentos.binario, 'app');
    assert.equal(argumentos.porta, 4444);
    assert.equal(argumentos.largura, 1600);
    assert.equal(argumentos.altura, 1020);
  });

  it('--binario ausente vira ERRO_USO', () => {
    assert.throws(
      () => analisarArgumentosWebDriver(['--saida', 's.png']),
      /ERRO_USO: --binario ausente/,
    );
  });

  it('--porta zero vira ERRO_USO', () => {
    assert.throws(
      () => analisarArgumentosWebDriver(['--binario', 'app', '--saida', 's.png', '--porta', '0']),
      /ERRO_USO: --porta=0; esperado inteiro positivo/,
    );
  });
});
