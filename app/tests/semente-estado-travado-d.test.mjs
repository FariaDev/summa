// @ts-check
/* Lote D (divida-sementes-d): cada função/preset novo do módulo travado
   grava exatamente os bytes que o roteiro gravava antes da migração,
   comparados byte a byte com a fixture gerada do código antigo (HEAD
   04f5b62e) antes da mudança; o par B.11 editor tem o mesmo hash lógico
   dos dois lados. Fixtures em pasta temporária: nada toca dado real. */
import assert from 'node:assert/strict';
import {existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {normalizarCaminhoDeFixture} from './caminho-de-fixture.mjs';
import {
  NOTA_MARKDOWN_SEMENTE, copiarSementeDeOrigem, hashEstadoDados,
  semearRuntimeB11AmbitusGui, semearRuntimeB11Editor, semearRuntimeB11Porte,
  semearRuntimeCapturar153Cdp, semearRuntimeFatiaJanela153, semearRuntimeMediaboxN37,
  semearRuntimeNotaMarkdown, semearRuntimePdfEscala,
} from '../scripts/semente-estado-travado.mjs';
import {gerarPdfComOutline} from '../scripts/gerar-pdf-outline-b11f15.mjs';

const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const FIXTURE = JSON.parse(readFileSync(path.join(RAIZ_TAURI, 'tests', 'fixtures', 'semente-estado-travado-d.json'), 'utf8'));
const INSTANTE = FIXTURE.instanteMs;
const FAKE = '/tmp/fake-opencode-fixture.mjs';
const PACK938 = '/tmp/pack938-fixture';
const MARCADOR_AMBITUS = 'Curso Sintetico Ambitus B11';

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'estado-travado-d-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

function fotografia(raiz) {
  const dirs = [];
  const links = {};
  const arquivos = {};
  const visitar = (dir) => {
    for (const entrada of readdirSync(dir, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
      const abs = path.join(dir, entrada.name);
      const item = normalizarCaminhoDeFixture(path.relative(raiz, abs), [], {valorDeCaminho: true});
      const st = lstatSync(abs);
      if (st.isSymbolicLink()) {
        links[item] = normalizarCaminhoDeFixture(readlinkSync(abs), [[raiz, '{{RAIZ}}']], {valorDeCaminho: true});
      } else if (st.isDirectory()) {
        dirs.push(item);
        visitar(abs);
      } else if (st.isFile()) {
        arquivos[item] = readFileSync(abs);
      }
    }
  };
  visitar(raiz);
  return {dirs: dirs.sort(), links, arquivos};
}

function conferirCaso(nome, raiz, obterBase64) {
  const esperado = FIXTURE.casos[nome];
  const obtido = fotografia(raiz);
  assert.deepEqual(obtido.dirs, esperado.dirs, `${nome}: diretórios`);
  assert.deepEqual(obtido.links, esperado.links, `${nome}: links simbólicos`);
  assert.deepEqual(Object.keys(obtido.arquivos).sort(), Object.keys(esperado.arquivos).sort(), `${nome}: arquivos`);
  for (const [rel, info] of Object.entries(esperado.arquivos)) {
    const bytes = obtido.arquivos[rel];
    if (typeof info.texto === 'string') {
      const atual = normalizarCaminhoDeFixture(bytes.toString('utf8'), [[raiz, '{{RAIZ}}']]);
      assert.equal(atual, info.texto, `${nome}: ${rel} (texto byte a byte)`);
    } else {
      const alvo = Buffer.from(obterBase64(info.binario), 'base64');
      assert.equal(bytes.equals(alvo), true, `${nome}: ${rel} (binário byte a byte)`);
    }
  }
}

const obterBase64 = (chave) => FIXTURE.binarios[chave].base64;

test('B.11 editor fiel e porte: fixture antiga byte a byte nos dois temas', () => {
  for (const lado of ['fiel', 'porte']) {
    for (const tema of ['claro', 'escuro']) {
      comBase((base) => {
        const raiz = path.join(base, 'runtime');
        const home = path.join(base, 'home');
        mkdirSync(raiz, {recursive: true});
        mkdirSync(home, {recursive: true});
        writeFileSync(path.join(raiz, 'sobra.txt'), 'apagar');
        writeFileSync(path.join(home, 'sobra.txt'), 'apagar');
        semearRuntimeB11Editor({
          lado, raiz, tema, opencodePath: FAKE, homeProva: home, pdfAula: gerarPdfComOutline(),
        });
        conferirCaso(`b11editor-${lado}-${tema}`, base, obterBase64);
      });
    }
  }
});

test('B.11 editor: par fiel × porte tem o mesmo dado lógico (mesmo hash canônico)', () => {
  comBase((base) => {
    const fiel = path.join(base, 'fiel');
    const porte = path.join(base, 'porte');
    semearRuntimeB11Editor({lado: 'fiel', raiz: fiel, tema: 'claro', opencodePath: FAKE, homeProva: path.join(base, 'home-fiel'), pdfAula: gerarPdfComOutline()});
    semearRuntimeB11Editor({lado: 'porte', raiz: porte, tema: 'claro', opencodePath: FAKE, homeProva: path.join(base, 'home-porte'), pdfAula: gerarPdfComOutline()});
    const ler = (raiz) => {
      const config = JSON.parse(readFileSync(path.join(raiz, 'config.json'), 'utf8'));
      const estado = JSON.parse(readFileSync(path.join(raiz, 'estado.json'), 'utf8'));
      const desk = existsSync(path.join(raiz, 'desk.json')) ? JSON.parse(readFileSync(path.join(raiz, 'desk.json'), 'utf8')) : null;
      const offsetPdfNotes = existsSync(path.join(raiz, 'pdf-notes.json')) ? 'pdf-notes.json' : 'estudo/pdf-notes.json';
      const pdf = readFileSync(path.join(raiz, 'avulso/livro-outline.pdf'));
      return {
        cursoId: config.courses[0].id, nome: config.courses[0].name, opencodePath: config.opencodePath,
        theme: estado.theme, bounds: desk?.bounds ?? estado.bounds,
        chatWidth: estado.chatWidth, pdfSplit: estado.pdfSplit, passivityNotice: estado.passivityNotice,
        releaseNotesSeen: estado.releaseNotesSeen, pdfs: desk?.pdfs ?? estado.pdfs ?? [],
        pdfNotes: readFileSync(path.join(raiz, offsetPdfNotes), 'utf8'),
        pdfSha256: hashEstadoDados({base64: pdf.toString('base64')}),
      };
    };
    const hashFiel = hashEstadoDados(ler(fiel));
    const hashPorte = hashEstadoDados(ler(porte));
    assert.equal(hashFiel, hashPorte, 'mesmo dado lógico nos dois lados');
    assert.match(hashFiel, /^[0-9a-f]{64}$/);
  });
});

test('B.11 porte: fixture antiga byte a byte (export claro e mini escuro)', () => {
  for (const [frente, tema] of [['export', 'claro'], ['mini', 'escuro']]) {
    comBase((base) => {
      const raiz = path.join(base, 'casca');
      mkdirSync(raiz, {recursive: true});
      writeFileSync(path.join(raiz, 'sobra.txt'), 'apagar');
      semearRuntimeB11Porte({
        raiz, tema, opencodePath: FAKE,
        rotulo1: frente === 'mini' ? '12/12, 05:58' : '12/12, 05:57',
        rotulo2: frente === 'mini' ? '12/12, 06:03' : '12/12, 06:02',
        instante1Ms: frente === 'mini' ? 1797065880000 : 1797065820000,
        instante2Ms: (frente === 'mini' ? 1797065880000 : 1797065820000) + 300000,
      });
      conferirCaso(`b11porte-${frente}-${tema}`, base, obterBase64);
    });
  }
});

test('B.11 Ambitus GUI: fixture antiga byte a byte e retorno do .xopp', () => {
  for (const tema of ['claro', 'escuro']) {
    comBase((base) => {
      const raiz = path.join(base, 'runtime');
      const xopp = semearRuntimeB11AmbitusGui({raiz, tema, marcador: MARCADOR_AMBITUS, opencodePath: FAKE});
      assert.equal(xopp, path.join(raiz, 'caderno-sintetico-ambitus.xopp'));
      conferirCaso(`ambitus-gui-${tema}`, base, obterBase64);
    });
  }
});

test('B.11 cópia da semente B.7: inicial preserva sobra; reset limpa e copia', () => {
  for (const [caso, limparDestino] of [['copia-inicial', false], ['copia-reset', true]]) {
    comBase((base) => {
      const origem = path.join(base, 'origem');
      const destino = path.join(base, 'semente');
      mkdirSync(path.join(origem, 'estudo'), {recursive: true});
      mkdirSync(path.join(origem, 'livros', 'livro-1'), {recursive: true});
      writeFileSync(path.join(origem, 'config.json'), '{"vaultPath":"origem"}\n');
      writeFileSync(path.join(origem, 'estudo', 'review.json'), '{}\n');
      writeFileSync(path.join(origem, 'livros', 'livro-1', 'indice.json'), '{"titulo":"Sintetico"}\n');
      mkdirSync(destino, {recursive: true});
      writeFileSync(path.join(destino, 'sobra.txt'), 'apagar');
      copiarSementeDeOrigem({origem, destino, limparDestino});
      conferirCaso(`b11-${caso}`, destino, obterBase64);
    });
  }
});

test('capturar-153-cdp: fixture antiga byte a byte (com e sem fake do OpenCode)', () => {
  for (const tema of ['claro', 'escuro']) {
    comBase((base) => {
      const raiz = path.join(base, 'runtime');
      const fake = path.join(base, 'fake-opencode.mjs');
      writeFileSync(fake, '// fake fixture\n');
      semearRuntimeCapturar153Cdp({raiz, tema, opencodePath: fake});
      conferirCaso(`capturar-153-cdp-${tema}`, base, obterBase64);
    });
  }
  comBase((base) => {
    semearRuntimeCapturar153Cdp({raiz: path.join(base, 'runtime'), tema: 'claro', opencodePath: path.join(base, 'nao-existe.mjs')});
    conferirCaso('capturar-153-cdp-sem-fake', base, obterBase64);
  });
});

test('capturar-153-fatia-janela: fixture antiga byte a byte, link do pack e sessão', () => {
  for (const tema of ['claro', 'escuro']) {
    comBase((base) => {
      const raiz = path.join(base, 'runtime');
      const home = path.join(base, 'home');
      mkdirSync(raiz, {recursive: true});
      mkdirSync(home, {recursive: true});
      writeFileSync(path.join(raiz, 'sobra.txt'), 'apagar');
      writeFileSync(path.join(home, 'sobra.txt'), 'apagar');
      /** @type {Record<string, string> | null} */
      let recebido = null;
      semearRuntimeFatiaJanela153({
        raiz, tema, opencodePath: FAKE, pack938: PACK938, homeIso: home,
        criarSessao: (opcoes) => {
          recebido = opcoes;
          return path.join(opcoes.runtime, 'conversations', 'opencode-00000000-0000-4000-8000-000000000042.json');
        },
      });
      assert.deepEqual(recebido, {runtime: raiz, courseId: 'curso-sintetico', engine: 'opencode'});
      conferirCaso(`fatia-janela-${tema}`, base, obterBase64);
    });
  }
});

test('provar-tauri-nota-markdown: fixture antiga byte a byte e retorno da nota', () => {
  for (const tema of ['claro', 'escuro']) {
    comBase((base) => {
      const raiz = path.join(base, 'runtime');
      const nota = semearRuntimeNotaMarkdown({raiz, tema, instanteMs: INSTANTE});
      assert.equal(nota, path.join(raiz, 'curso-notas', 'Notas', `${NOTA_MARKDOWN_SEMENTE.titulo}.md`));
      conferirCaso(`nota-markdown-${tema}`, base, obterBase64);
    });
  }
});

test('provar-pdf-escala e provar-mediabox-n37: fixture antiga byte a byte', () => {
  comBase((base) => {
    const raiz = path.join(base, 'runtime');
    const dirMateriais = semearRuntimePdfEscala(raiz, INSTANTE);
    assert.equal(dirMateriais, path.join(raiz, 'free', 's1', 'materials'));
    conferirCaso('provar-pdf-escala', base, obterBase64);
  });
  comBase((base) => {
    const raiz = path.join(base, 'casca');
    mkdirSync(raiz, {recursive: true});
    writeFileSync(path.join(raiz, 'sobra.txt'), 'apagar');
    semearRuntimeMediaboxN37(raiz, INSTANTE);
    conferirCaso('provar-mediabox-n37', base, obterBase64);
  });
});
