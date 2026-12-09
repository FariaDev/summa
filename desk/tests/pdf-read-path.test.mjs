/* Caminho do `ler_pdf`: NFC/NFD, pasta da matéria, symlink que escapa e a
   recusa que diz o valor recebido. Sem biblioteca inteira no erro. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {tinyPdf} from './helpers.mjs';

const require = createRequire(import.meta.url);
const {resolveTutorPdf, isPdfPath, pdfReadDenied, stripDecorations, MAX_BYTES} = require('../pdf-read-path.cjs');

function withDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-pdf-path-'));
  return Promise.resolve(fn(dir)).finally(() => fs.rmSync(dir, {recursive: true, force: true}));
}

test('NFC pedido casa com o arquivo NFD da biblioteca, e o enfeite (p. N) sai', () => withDir((dir) => {
  const nfdName = 'Aula 6 - Lo\u0301gica Formal (Parte 5).pdf';
  const nfcName = nfdName.normalize('NFC');
  assert.notEqual(nfcName, nfdName);
  const stored = path.join(dir, nfdName);
  fs.writeFileSync(stored, tinyPdf('Lógica'));
  const allowed = new Set([stored]);
  const got = resolveTutorPdf(`${path.join(dir, nfcName)} (p. 3)`, allowed);
  assert.equal(fs.realpathSync.native(got), fs.realpathSync.native(stored));
  const url = pathToFileURL(stored).href;
  assert.equal(fs.realpathSync.native(resolveTutorPdf(`${url}#page=2`, allowed)), fs.realpathSync.native(stored));
}));

test('PDF na mesma pasta de um autorizado entra; symlink para fora e caminho arbitrário não', () => withDir((dir) => {
  const library = path.join(dir, 'Aula 5.pdf');
  const sibling = path.join(dir, 'Aula 6 - Lógica Formal (Parte 5).pdf');
  fs.writeFileSync(library, tinyPdf('parte 4'));
  fs.writeFileSync(sibling, tinyPdf('parte 5'));
  const allowed = new Set([library]);
  assert.equal(fs.realpathSync.native(resolveTutorPdf(sibling, allowed)), fs.realpathSync.native(sibling));

  const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-pdf-out-'));
  try {
    const secret = path.join(outsideDir, 'segredo.pdf');
    fs.writeFileSync(secret, tinyPdf('segredo'));
    const link = path.join(dir, 'atalho.pdf');
    fs.symlinkSync(secret, link);
    assert.throws(() => resolveTutorPdf(link, allowed), (error) => {
      assert.match(error.message, /PDF recusado: recebi/);
      assert.match(error.message, /atalho\.pdf/);
      assert.equal(error.message.includes('Aula 5.pdf'), false, 'a recusa não lista a biblioteca');
      assert.equal(error.message.includes(secret), false);
      return true;
    });
  } finally {
    fs.rmSync(outsideDir, {recursive: true, force: true});
  }

  assert.throws(() => resolveTutorPdf('/etc/hosts', allowed), /PDF recusado: recebi "\/etc\/hosts"/);
  assert.throws(() => resolveTutorPdf('', allowed), /PDF recusado: recebi ""/);
  assert.throws(() => resolveTutorPdf(null, allowed), /PDF recusado: recebi null/);
}));

test('no Windows a pasta compara sem caixa, e arquivo grande ou sem %PDF é recusado com o motivo', () => {
  const header = Buffer.from('%PDF-1.4');
  const files = new Map([
    ['C:\\Curso\\Aula 5.pdf', header],
    ['C:\\Curso\\Extra.PDF', header],
    ['C:\\Curso\\vazio.pdf', Buffer.alloc(0)],
    ['C:\\Curso\\nota.txt', Buffer.from('oi')],
  ]);
  const deps = {
    platform: 'win32',
    realpath(file) {
      const key = [...files.keys()].find((real) => real.toLowerCase() === String(file).toLowerCase());
      return key || '';
    },
    stat(file) {
      const bytes = files.get(file);
      if (!bytes) {
        const error = Error('ENOENT');
        error.code = 'ENOENT';
        throw error;
      }
      return {isFile: () => true, size: bytes.length};
    },
    readMagic(file) {
      return files.get(file).subarray(0, 5).toString('latin1');
    },
  };
  const allowed = ['C:\\Curso\\Aula 5.pdf'];
  assert.equal(resolveTutorPdf('c:\\curso\\extra.pdf', allowed, deps), 'C:\\Curso\\Extra.PDF');
  assert.throws(() => resolveTutorPdf('c:\\curso\\vazio.pdf', allowed, deps), /0 bytes/);
  assert.throws(() => resolveTutorPdf('c:\\curso\\nota.txt', allowed, deps), /PDF recusado: recebi "c:\\\\curso\\\\nota.txt"/);
  const huge = Buffer.alloc(5);
  files.set('C:\\Curso\\grande.pdf', huge);
  deps.stat = (file) => ({isFile: () => true, size: file.endsWith('grande.pdf') ? 80 * 1024 * 1024 + 1 : files.get(file).length});
  assert.throws(() => resolveTutorPdf('C:\\Curso\\grande.pdf', allowed, deps), /80 MB/);
});

test('nome com # ou ? é arquivo de verdade; só (p. N) e #page=N saem do caminho', () => withDir((dir) => {
  const hashName = path.join(dir, 'Aula #3.pdf');
  fs.writeFileSync(hashName, tinyPdf('hash'));
  const allowed = new Set([hashName]);
  assert.equal(isPdfPath(hashName), true, 'o # do nome não é fragmento');
  assert.equal(isPdfPath('Prova ?.pdf'), true, 'o ? do nome não é query');
  assert.equal(isPdfPath('/x/Aula.pdf?x=1'), false, 'query só sai em URL file:');
  assert.equal(fs.realpathSync.native(resolveTutorPdf(`${hashName}#page=3`, allowed)), fs.realpathSync.native(hashName));
  /* `?` é proibido em nome de arquivo no Windows; o caso de arquivo real fica
     no POSIX. A regra de não tratar `?` como query é a mesma e está acima. */
  if (process.platform !== 'win32') {
    const questionName = path.join(dir, 'Prova ?.pdf');
    fs.writeFileSync(questionName, tinyPdf('questao'));
    assert.equal(fs.realpathSync.native(resolveTutorPdf(questionName, allowed)), fs.realpathSync.native(questionName));
  }
  const url = `${pathToFileURL(hashName).href}#page=3`;
  assert.equal(isPdfPath(url), true);
  assert.equal(fs.realpathSync.native(resolveTutorPdf(url, allowed)), fs.realpathSync.native(hashName));
}));

test('o PDF é reconhecido pelo caminho e a recusa traz a ferramenta da Mesa', () => {
  assert.equal(isPdfPath('/Users/ana/Documents/Curso/Aula.pdf'), true);
  assert.equal(isPdfPath('/tmp/notas.txt'), false);
  assert.match(pdfReadDenied('mcp__mesa__ler_pdf'), /mcp__mesa__ler_pdf/);
});

test('PDF solto no chat (exact) libera só ele, não a pasta dele', () => withDir((dir) => {
  const dropped = path.join(dir, 'Lista solta.pdf');
  const neighbor = path.join(dir, 'Extrato.pdf');
  fs.writeFileSync(dropped, tinyPdf('lista'));
  fs.writeFileSync(neighbor, tinyPdf('extrato'));
  const got = resolveTutorPdf(dropped, [], {exact: [dropped]});
  assert.equal(fs.realpathSync.native(got), fs.realpathSync.native(dropped));
  assert.throws(() => resolveTutorPdf(neighbor, [], {exact: [dropped]}), /PDF recusado/);
  assert.equal(fs.realpathSync.native(resolveTutorPdf(neighbor, [dropped])), fs.realpathSync.native(neighbor), 'na biblioteca, a pasta irmã continua valendo');
}));

test('o enfeite (p. N) e #page=N só saem no fim, com os espaços do formato real', () => {
  assert.equal(isPdfPath('/x/Aula.pdf  (p.  3)'), true, 'dois espaços antes e depois do ponto');
  assert.equal(isPdfPath('/x/Aula.pdf (p.3)'), true, 'sem espaço depois do ponto');
  assert.equal(isPdfPath('/x/Aula.pdf (p. 3 )'), true, 'espaço antes de fechar o parêntese');
  assert.equal(isPdfPath('/x/Aula.pdf#page=23'), true, 'número de página com dois dígitos');
  assert.equal(isPdfPath('/x/Aula.pdf (p. 23)'), true, 'página com dois dígitos no enfeite');
  assert.equal(isPdfPath('/x/Aula.pdf (p. 3x)'), false, 'letra depois do número não é enfeite');
  assert.equal(isPdfPath('/x/Aula.pdf (p. 3)'), true);
  assert.equal(stripDecorations('/x/Aula.pdf (p. 3) lixo'), '/x/Aula.pdf (p. 3) lixo', 'enfeite no meio não sai');
  assert.equal(stripDecorations('  /x/Aula.pdf (p. 3)  '), '/x/Aula.pdf');
  const aulaURL = pathToFileURL('/x/Aula.pdf');
  assert.equal(stripDecorations(`${aulaURL.href}#page=2`), fileURLToPath(aulaURL.href), 'URL file: vira caminho');
  assert.equal(stripDecorations(pathToFileURL('/x/Aula.pdf (p. 3)').href), fileURLToPath(aulaURL.href), 'URL file: com enfeite também perde o enfeite');
});

test('isPdfPath aceita espaços nas bordas e recusa não-texto sem explodir', () => {
  assert.equal(isPdfPath('  /x/Aula.pdf  '), true);
  for (const value of [null, undefined, 42, {}]) assert.equal(isPdfPath(value), false, String(value));
  assert.equal(isPdfPath('C:\\Curso\\Aula.pdf\\'), false, 'barra no fim não é o nome do arquivo');
});

test('file: só é URL no começo; URL torta perde só o fragmento', () => {
  assert.equal(isPdfPath('Aula file: x#y.pdf'), true, 'file: no meio do nome é texto comum');
  assert.equal(stripDecorations('file://[::1/Aula.pdf#frag'), 'file://[::1/Aula.pdf');
  assert.equal(isPdfPath('file://[::1/Aula.pdf'), true);
});

test('arquivo mínimo de 5 bytes passa; PDF sem assinatura é recusado com o motivo', () => withDir((dir) => {
  const library = path.join(dir, 'Livro.pdf');
  fs.writeFileSync(library, tinyPdf('livro'));
  const minimal = path.join(dir, 'Minimo.pdf');
  fs.writeFileSync(minimal, '%PDF-');
  assert.equal(fs.realpathSync.native(resolveTutorPdf(minimal, [library])), fs.realpathSync.native(minimal));
  const fake = path.join(dir, 'Falso.pdf');
  fs.writeFileSync(fake, 'isto nao comeca em pdf nenhum');
  assert.throws(() => resolveTutorPdf(fake, [library]), (error) => {
    assert.match(error.message, /Esperado: o arquivo começar com %PDF\.$/);
    return true;
  });
  assert.throws(() => resolveTutorPdf(fake, [fake]), /começar com %PDF/, 'rejeitado na lista não volta como caminho válido');
  const siblingText = path.join(dir, 'Nota.txt');
  fs.writeFileSync(siblingText, '%PDF-1.4 resto');
  assert.throws(() => resolveTutorPdf(siblingText, [library]), /Para autorizar outro arquivo/, 'o nome sem .pdf não entra pela pasta irmã');
}));

test('stat que falha nomeia o código ou a mensagem; pasta e teto exato têm motivo próprio', () => {
  const deps = {
    realpath: (file) => file,
    readMagic: () => '%PDF-',
    stat(file) {
      if (file.endsWith('Falha.pdf')) throw Error('falha de disco');
      if (file.endsWith('Sumiu.pdf')) {
        const error = Error('ENOENT: sumiu');
        error.code = 'ENOENT';
        throw error;
      }
      if (file.endsWith('Pasta.pdf')) return {isFile: () => false, size: 0};
      return {isFile: () => true, size: MAX_BYTES};
    },
  };
  const allowed = ['/c/Aula.pdf'];
  assert.throws(() => resolveTutorPdf('/c/Falha.pdf', allowed, deps), /Não abri o arquivo \(falha de disco\)\./);
  assert.throws(() => resolveTutorPdf('/c/Sumiu.pdf', allowed, deps), /Não abri o arquivo \(ENOENT\)\./);
  assert.throws(() => resolveTutorPdf('/c/Pasta.pdf', allowed, deps), /Esperado: um arquivo, não uma pasta\./);
  assert.equal(resolveTutorPdf('/c/Teto.pdf', allowed, deps), '/c/Teto.pdf', 'tamanho exatamente no teto passa');
});

test('leitura que falha ao conferir a assinatura recusa o PDF', () => {
  const deps = {
    realpath: (file) => file,
    stat: () => ({isFile: () => true, size: 10}),
    readMagic: () => { throw Error('disco falhou'); },
  };
  assert.throws(() => resolveTutorPdf('/c/Bom.pdf', ['/c/Aula.pdf'], deps), /começar com %PDF/);
});

test('exact casa pela forma exata (nome fora de NFC e NFD) e ignora lixo das listas', () => withDir((dir) => {
  const ohmName = 'Ωcula.pdf'.replace('Ω', 'Ω');
  const stored = path.join(dir, ohmName);
  fs.writeFileSync(stored, tinyPdf('ohm'));
  assert.equal(
    fs.realpathSync.native(resolveTutorPdf(stored, [], {exact: [stored]})),
    fs.realpathSync.native(stored),
    'a forma como o disco guardou casa sem normalizar',
  );
  assert.equal(fs.realpathSync.native(resolveTutorPdf(stored, [null, '', 42, stored])), fs.realpathSync.native(stored));
  assert.equal(fs.realpathSync.native(resolveTutorPdf(stored, [], {exact: [null, '', 42, stored]})), fs.realpathSync.native(stored));
  const deps = {
    realpath: (file) => file,
    stat: () => ({isFile: () => true, size: 10}),
    readMagic: () => '%PDF-',
  };
  assert.equal(resolveTutorPdf(stored, [], {exact: [stored], ...deps}), stored, 'sem disco, a forma exata casa pela primeira forma guardada');
}));

test('exact libera o caminho real quando o pedido vem pela forma canônica do symlink', () => withDir((dir) => {
  const target = path.join(dir, 'Alvo.pdf');
  fs.writeFileSync(target, tinyPdf('alvo'));
  const link = path.join(dir, 'Atalho.pdf');
  fs.symlinkSync(target, link);
  const canonical = fs.realpathSync.native(target);
  assert.equal(resolveTutorPdf(canonical, [], {exact: [link]}), canonical);
  const deps = {
    realpath: (file) => (file === '/c/Atalho.pdf' ? '/c/Alvo.pdf' : file),
    stat: () => ({isFile: () => true, size: 10}),
    readMagic: () => '%PDF-',
  };
  assert.equal(resolveTutorPdf('/c/Alvo.pdf', [], {exact: ['/c/Atalho.pdf'], ...deps}), '/c/Alvo.pdf',
    'o caminho real do exact é lembrado, não só o atalho');
}));

test('o pedido pela string exata da lista resolve mesmo quando o realpath falha', () => {
  const deps = {
    realpath: () => '',
    stat: () => ({isFile: () => true, size: 10}),
    readMagic: () => '%PDF-',
  };
  assert.equal(resolveTutorPdf('/c/Aula.pdf', ['/c/Aula.pdf'], deps), '/c/Aula.pdf');
});

test('entrada da lista sem realpath não vira a pasta "." como irmã liberada', () => {
  const deps = {
    realpath: (file) => (file.endsWith('sumiu.pdf') ? '' : file),
    stat: () => ({isFile: () => true, size: 10}),
    readMagic: () => '%PDF-',
  };
  assert.throws(() => resolveTutorPdf('Extra.pdf', ['/c/sumiu.pdf'], deps), /Para autorizar outro arquivo/);
});

test('fora do Windows a pasta irmã com caixa diferente não entra (diretório é sensível à caixa)', () => {
  const deps = {
    platform: 'darwin',
    realpath: (file) => file,
    stat: () => ({isFile: () => true, size: 10}),
    readMagic: () => '%PDF-',
  };
  assert.throws(() => resolveTutorPdf('/c/aula/Extra.pdf', ['/c/Aula/Livro.pdf'], deps), /Para autorizar outro arquivo/);
  assert.equal(resolveTutorPdf('/c/Aula/Extra.pdf', ['/c/Aula/Livro.pdf'], deps), '/c/Aula/Extra.pdf');
});

test('no Windows a pasta compara sem caixa mesmo com o pedido em outra caixa', () => {
  const files = new Map([
    ['C:\\Curso\\Aula.pdf', Buffer.from('%PDF-1.4')],
    ['C:\\Curso\\Extra.PDF', Buffer.from('%PDF-1.4')],
  ]);
  const deps = {
    platform: 'win32',
    realpath(file) {
      const hit = [...files.keys()].find((real) => real.toLowerCase() === String(file).toLowerCase());
      return hit ? String(file) : '';
    },
    stat(file) {
      const hit = [...files.keys()].find((real) => real.toLowerCase() === String(file).toLowerCase());
      if (!hit) throw Error('ENOENT');
      return {isFile: () => true, size: files.get(hit).length};
    },
    readMagic: () => '%PDF-',
  };
  assert.equal(resolveTutorPdf('c:\\curso\\extra.pdf', ['C:\\CURSO\\Aula.pdf'], deps), 'c:\\curso\\extra.pdf');
});

test('PDF de outra pasta ou volume é recusado com a instrução de autorizar, sem o motivo interno', () => {
  const files = new Map([
    ['C:\\Curso\\Aula.pdf', Buffer.from('%PDF-1.4')],
    ['D:\\Outro\\Extra.pdf', Buffer.from('%PDF-1.4')],
  ]);
  const deps = {
    platform: 'win32',
    realpath(file) {
      return [...files.keys()].find((real) => real.toLowerCase() === String(file).toLowerCase()) || '';
    },
    stat: (file) => ({isFile: () => true, size: files.get(file).length}),
    readMagic: () => '%PDF-',
  };
  assert.throws(() => resolveTutorPdf('D:\\Outro\\Extra.pdf', ['C:\\Curso\\Aula.pdf'], deps), (error) => {
    assert.match(error.message, /Para autorizar outro arquivo, abra-o na Mesa\.$/);
    return true;
  });
  assert.throws(() => resolveTutorPdf('/etc/hosts', []), (error) => {
    assert.match(error.message, /Para autorizar outro arquivo, abra-o na Mesa\.$/);
    return true;
  });
});
