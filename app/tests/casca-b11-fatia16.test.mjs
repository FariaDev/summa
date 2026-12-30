// @ts-check
/* B.11 fatia 16 — auditoria de acessibilidade do porte contra a 1.5.3.
   O renderer é byte-fiel (verificado por verificar-fidelidade), então
   a superfície estática é provada sobre os arquivos do porte
   (casca.html gerado + casca-real/style.css, idêntico ao fiel) e as
   costuras do porte (shim/Rust) nos pontos onde a auditoria achou
   divergência: título/zoom por janela e rótulos da barra própria.
   A prova viva (ordem de Tab, anel, modal, árvore AX) está em
   RESULTADO-B11-FATIA16.md com capturas dos dois lados. */
import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const RAIZ_PORT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const lerPort = (rel) => readFileSync(path.join(RAIZ_PORT, rel), 'utf8');

const cascaHtml = lerPort('casca.html');
const styleCss = lerPort('casca-real/style.css');
const shimBoot = lerPort('casca-real/shim-boot.mjs');
const janelaRs = lerPort('src-tauri/src/janela.rs');

/** O HTML sem os blocos de script (mesmo corte do gerador da casca):
    o bloco do shim tem o `</script>` na própria linha de fechamento. */
function htmlSemScripts(html) {
  return html.replace(/<script[\s\S]*?(?:\n<\/script>|<\/script>)/g, '<script></script>');
}

/** As tags do HTML estático com os atributos (ordem do documento). */
function tagsEstaticas(html) {
  const limpo = htmlSemScripts(html);
  const achadas = [];
  const reTag = /<([a-zA-Z][\w-]*)((?:\s+[\w-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'))?)*)\s*\/?>/g;
  let m;
  while ((m = reTag.exec(limpo)) !== null) {
    const attrs = {};
    const reAttr = /([\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?/g;
    let a;
    while ((a = reAttr.exec(m[2] || '')) !== null) attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? '';
    achadas.push({tag: m[1].toLowerCase(), attrs});
  }
  return achadas;
}

const tags = tagsEstaticas(cascaHtml);
/** @type {Map<string, {tag: string, attrs: Record<string, string>}>} */
const porId = new Map();
for (const t of tags) if (t.attrs.id) porId.set(t.attrs.id, t);

describe('superfície estática (o renderer fiel, sem retoque do porte)', () => {
  test('link de salto é o primeiro focável e aponta para #chat (tabindex -1)', () => {
    const primeiroFocavel = tags.find((t) =>
      (t.tag === 'a' && t.attrs.href !== undefined) || t.tag === 'button' || t.tag === 'input' || t.attrs.tabindex !== undefined);
    assert.ok(primeiroFocavel, 'nenhum focável estático na casca');
    assert.equal(primeiroFocavel.tag, 'a');
    assert.equal(primeiroFocavel.attrs.href, '#chat');
    assert.match(primeiroFocavel.attrs.class || '', /skip-link/);
    assert.equal(porId.get('chat')?.attrs.tabindex, '-1');
  });

  test('nenhum tabindex positivo (a ordem de Tab é a ordem do DOM)', () => {
    const positivos = tags
      .filter((t) => Number(t.attrs.tabindex) > 0)
      .map((t) => t.attrs.id || t.tag);
    assert.deepEqual(positivos, []);
  });

  test('nomes acessíveis dos controles principais (abas, composer, ações, leitor)', () => {
    const esperado = new Map([
      ['palette-field', {'aria-label': 'Buscar', 'aria-haspopup': 'dialog'}],
      ['settings-trigger', {title: 'Configurações'}],
      ['side-new-session', {'aria-label': 'Nova sessão'}],
      ['side-help', {'aria-label': 'Guia'}],
      ['course-tabs', {role: 'tablist', 'aria-label': 'Matérias'}],
      ['composer-field', {'aria-label': 'Mensagem para o tutor'}],
      ['send', {'aria-label': 'Enviar mensagem'}],
      /* O chat lateral virou item do ⋯ (redesenho, fatia 7), montado pelo `tutor-header.mjs`. */
      ['chat-more', {'aria-label': 'Mais opções do tutor', 'aria-haspopup': 'menu'}],
      ['calc-open', {'aria-haspopup': 'dialog', 'aria-expanded': 'false'}],
    ]);
    for (const [id, attrs] of esperado) {
      const achado = porId.get(id);
      assert.ok(achado, `controle #${id} ausente da casca`);
      for (const [chave, valor] of Object.entries(attrs)) {
        assert.equal(achado.attrs[chave], valor, `#${id} ${chave}`);
      }
    }
  });

  test('todo <dialog> nomeia por aria-labelledby que resolve no documento', () => {
    const dialogos = tags.filter((t) => t.tag === 'dialog');
    /* No redesenho, Configurações e Guia são abas e o Sobre é uma seção; a foto
       pelo celular e a atualização são diálogos. */
    assert.equal(dialogos.length, 12);
    /* Um alvo (#review-dialog-title) é montado pelo renderer fiel em
       tempo de execução (view gerada): conta como resolvido se ele
       nasce em casca-real/src via attrId, igual nos dois lados. */
    const idsDoRenderer = new Set();
    const dirSrc = path.join(RAIZ_PORT, 'casca-real/src');
    for (const entrada of readdirSync(dirSrc, {recursive: true})) {
      if (!String(entrada).endsWith('.js') && !String(entrada).endsWith('.mjs')) continue;
      const fonte = readFileSync(path.join(dirSrc, String(entrada)), 'utf8');
      for (const m of fonte.matchAll(/attrId\("([^"]+)"\)/g)) idsDoRenderer.add(m[1]);
    }
    for (const d of dialogos) {
      const rotulo = d.attrs['aria-labelledby'] || d.attrs['aria-label'];
      assert.ok(rotulo, `dialog #${d.attrs.id} sem nome acessível`);
      if (d.attrs['aria-labelledby']) {
        for (const alvo of d.attrs['aria-labelledby'].split(/\s+/)) {
          assert.ok(porId.has(alvo) || idsDoRenderer.has(alvo),
            `dialog #${d.attrs.id} aponta para #${alvo} inexistente`);
        }
      }
    }
  });
});

/** Parseia os tokens `--nome: valor;` do CSS (a primeira definição vale). */
function tokensCss(css) {
  const mapa = new Map();
  const re = /--([\w-]+)\s*:\s*([^;]+);/g;
  let m;
  while ((m = re.exec(css)) !== null) {
    if (!mapa.has(m[1])) mapa.set(m[1], m[2].trim());
  }
  return mapa;
}

const tokens = tokensCss(styleCss);

/** Resolve um valor de token num tema: light-dark, var() e hex. */
function resolverTema(valor, temaClaro, profundidade = 0) {
  assert.ok(profundidade < 8, `cadeia de var() longa demais em ${valor}`);
  const v = valor.trim();
  const ld = v.match(/^light-dark\((.+)\)$/);
  if (ld) {
    const partes = [];
    let nivel = 0;
    let atual = '';
    for (const ch of ld[1]) {
      if (ch === '(') nivel += 1;
      if (ch === ')') nivel -= 1;
      if (ch === ',' && nivel === 0) { partes.push(atual); atual = ''; } else atual += ch;
    }
    partes.push(atual);
    assert.equal(partes.length, 2, `light-dark de duas cores esperado em ${v}`);
    return resolverTema(temaClaro ? partes[0] : partes[1], temaClaro, profundidade + 1);
  }
  const ref = v.match(/^var\(--([\w-]+)\)$/);
  if (ref) {
    const alvo = tokens.get(ref[1]);
    assert.ok(alvo, `token --${ref[1]} referenciado mas não definido`);
    return resolverTema(alvo || '', temaClaro, profundidade + 1);
  }
  assert.match(v, /^#[\da-f]{3}([\da-f]{3})?$/i, `cor esperada em hex, veio ${v}`);
  return v;
}

/** Razão de contraste WCAG entre dois hex (sRGB). */
function razaoContraste(hexA, hexB) {
  const lum = (/** @type {string} */ hex) => {
    const corpo = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join('') : hex.slice(1);
    const canal = (/** @type {number} */ i) => {
      const c = parseInt(corpo.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * canal(0) + 0.7152 * canal(2) + 0.0722 * canal(4);
  };
  const [maior, menor] = [lum(hexA), lum(hexB)].sort((x, y) => y - x);
  return (maior + 0.05) / (menor + 0.05);
}

describe('anel de foco nos dois temas', () => {
  test('a regra é outline de 2px na cor --ring (= --fg)', () => {
    assert.match(styleCss, /:focus-visible\{outline:2px solid var\(--ring\);outline-offset:-1px\}/);
    assert.equal(tokens.get('ring'), 'var(--fg)');
  });

  test('contraste do anel >= 3:1 sobre cada superfície grande, nos dois temas', () => {
    const superficies = ['bg', 'surface', 'side', 'stage', 'raised'];
    for (const claro of [true, false]) {
      const anel = resolverTema(`var(--ring)`, claro);
      for (const sup of superficies) {
        const fundo = resolverTema(`var(--${sup})`, claro);
        const razao = razaoContraste(anel, fundo);
        assert.ok(razao >= 3, `anel ${claro ? 'claro' : 'escuro'} (${anel}) sobre --${sup} (${fundo}): contraste ${razao.toFixed(2)} < 3`);
      }
    }
  });

  test('o texto --fg sobre --bg mantém contraste >= 4.5 nos dois temas', () => {
    for (const claro of [true, false]) {
      const razao = razaoContraste(resolverTema('var(--fg)', claro), resolverTema('var(--bg)', claro));
      assert.ok(razao >= 4.5, `--fg/${claro ? 'claro' : 'escuro'} contraste ${razao.toFixed(2)} < 4.5`);
    }
  });
});

/** Extrai uma função do shim pelo nome e a devolve executável com os
    nomes livres ligados aos valores de teste (o corpo é o real). */
function funcaoDoShim(nome, ligacoes) {
  const re = new RegExp(`(?:async )?function ${nome}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`);
  const achado = shimBoot.match(re);
  assert.ok(achado, `função ${nome} não encontrada no shim-boot`);
  const nomes = Object.keys(ligacoes);
  const fabrica = new Function(...nomes, `${achado[0]}\nreturn ${nome};`);
  return fabrica(...nomes.map((n) => ligacoes[n]));
}

describe('costuras do porte achadas na auditoria', () => {
  test('título da lateral solta: texto do painel ou o rótulo do idioma', () => {
    const titulo = funcaoDoShim('tituloJanelaLateralSoltado', {});
    assert.equal(titulo('Matéria X', 'pt-BR'), 'Matéria X');
    assert.equal(titulo('  ', 'pt-BR'), 'Conversa à parte');
    assert.equal(titulo('', 'en'), 'Side chat');
    assert.equal(titulo(null, 'en'), 'Side chat');
    assert.equal(titulo(undefined, 'pt-BR'), 'Conversa à parte');
  });

  test('o observador de título ignora a lateral e a pintura publica o título dela', () => {
    assert.match(shimBoot, /chamadoraEhLateral\) return;/);
    assert.match(shimBoot, /publicarTituloLateralSoltado\(\);\n  \};/);
    assert.match(shimBoot, /invoke\('casca_titulo', \{titulo\}\)/);
  });

  test('a janela lateral foca o compositor após pintar, sem roubar foco do painel', () => {
    const focar = funcaoDoShim('focarCompositorLateralSoltado', {});
    const chamadas = [];
    const botaoDoPainel = {};
    let compositor = null;
    const painel = {
      contains: (el) => el === botaoDoPainel,
      querySelector: (seletor) => seletor === 'textarea#sidechat-prompt' ? compositor : null,
    };
    const doc = {
      activeElement: {},
      hasFocus: () => true,
      querySelector: (seletor) => seletor === '#sidechat' ? painel : null,
    };
    const janela = new EventTarget();
    focar(doc, janela);
    assert.deepEqual(chamadas, []);
    compositor = {focus: (opcoes) => chamadas.push(opcoes)};
    focar(doc, janela);
    doc.activeElement = botaoDoPainel;
    focar(doc, janela);
    assert.deepEqual(chamadas, [{preventScroll: true}]);
    assert.match(shimBoot, /pintar\(\);\s+if \(!compositor.offsetParent\) return;\s+layout.disconnect\(\);\s+void iniciarFocoLateralSoltada\(doc, janela, pintar\)/);
    assert.ok(cascaHtml.includes('focarAoMontarCompositorLateral(document, window, pintarSozinho);'));
  });

  test('a lateral espera o layout, não a sessão, e recupera o foco após mover o painel', () => {
    const chamadas = [];
    const body = {};
    const apoio = {};
    const painel = {parentElement: apoio, querySelector: (seletor) => {
      assert.equal(seletor, 'textarea#sidechat-prompt');
      return compositor;
    }};
    const compositor = {parentElement: painel, offsetParent: null};
    let montou = false;
    let avisarMudanca;
    let avisarLayout;
    const doc = Object.assign(new EventTarget(), {
      body, activeElement: body, hasFocus: () => true,
      querySelector: (seletor) => {
        assert.equal(seletor, '#sidechat');
        return montou ? painel : null;
      },
    });
    const janela = new EventTarget();
    const focarCompositor = (documento) => {
      assert.equal(painel.parentElement, body);
      documento.activeElement = compositor;
      documento.dispatchEvent(new Event('focusin'));
    };
    const focar = funcaoDoShim('focarAoMontarCompositorLateral', {
      MutationObserver: class {
        constructor(avisar) { avisarMudanca = avisar; }
        observe(alvo, opcoes) {
          assert.equal(alvo, body);
          assert.deepEqual(opcoes, {childList: true, subtree: true});
        }
      },
      ResizeObserver: class {
        constructor(avisar) { avisarLayout = avisar; }
        observe(alvo) { assert.equal(alvo, compositor); }
        disconnect() { chamadas.push('layout'); }
      },
      iniciarFocoLateralSoltada: (documento, alvo) => {
        chamadas.push([documento, alvo]);
        focarCompositor(documento);
      },
      focarCompositorLateralSoltado: (documento) => {
        chamadas.push('refocou');
        focarCompositor(documento);
      },
    });
    const bootLateral = shimBoot.slice(shimBoot.indexOf('if (ehLateralSoltado && typeof document'));
    assert.match(bootLateral, /focarAoMontarCompositorLateral\(document, window, pintarSozinho\);[\s\S]*?await esperarSonda\(\(\) => sessaoAtualVar.path !== DESCRITOR_TUTOR, 20000\)/);
    focar(doc, janela, () => {
      painel.parentElement = body;
      chamadas.push('pintou');
    });
    assert.deepEqual(chamadas, []);
    montou = true;
    avisarMudanca([{removedNodes: []}]);
    assert.deepEqual(chamadas, ['pintou']);
    avisarLayout();
    assert.deepEqual(chamadas, ['pintou', 'pintou']);
    assert.equal(doc.activeElement, body);
    painel.parentElement = apoio;
    compositor.offsetParent = painel;
    avisarLayout();
    assert.deepEqual(chamadas, ['pintou', 'pintou', 'pintou', 'layout', [doc, janela]]);
    assert.equal(doc.activeElement, compositor);

    doc.activeElement = body;
    avisarMudanca([{removedNodes: [{}]}]);
    assert.equal(doc.activeElement, body);
    painel.parentElement = apoio;
    avisarMudanca([{removedNodes: [painel]}, {removedNodes: [painel]}]);
    assert.equal(doc.activeElement, compositor);
    assert.deepEqual(chamadas.slice(5), ['pintou', 'refocou']);

    const gradeAnterior = {};
    painel.parentElement = gradeAnterior;
    doc.dispatchEvent(new Event('focusin'));
    doc.activeElement = body;
    painel.parentElement = apoio;
    avisarMudanca([{removedNodes: [gradeAnterior]}]);
    assert.equal(doc.activeElement, compositor);
    assert.deepEqual(chamadas.slice(7), ['pintou', 'refocou']);

    const outroControle = {};
    doc.activeElement = outroControle;
    doc.dispatchEvent(new Event('focusin'));
    avisarMudanca([{removedNodes: [painel]}]);
    doc.activeElement = body;
    avisarMudanca([{removedNodes: [painel]}]);
    assert.equal(doc.activeElement, body);
    assert.equal(chamadas.length, 9);
  });

  test('a lateral espera o foco do documento e não refoca a cada reativação', () => {
    const focar = funcaoDoShim('focarCompositorLateralSoltado', {});
    const janela = new EventTarget();
    const chamadas = [];
    const compositor = {focus: (opcoes) => chamadas.push(opcoes)};
    const moverFocoNoPainel = {};
    const painel = {
      contains: (el) => el === moverFocoNoPainel,
      querySelector: () => compositor,
    };
    let temFoco = false;
    const doc = {activeElement: {}, hasFocus: () => temFoco, querySelector: () => painel};
    focar(doc, janela);
    assert.deepEqual(chamadas, []);
    temFoco = true;
    janela.dispatchEvent(new Event('focus'));
    janela.dispatchEvent(new Event('focus'));
    assert.deepEqual(chamadas, [{preventScroll: true}]);

    temFoco = false;
    focar(doc, janela);
    doc.activeElement = moverFocoNoPainel;
    temFoco = true;
    janela.dispatchEvent(new Event('focus'));
    assert.deepEqual(chamadas, [{preventScroll: true}]);
  });

  test('a lateral renova o foco do compositor só após a tentativa nativa', () => {
    const focar = funcaoDoShim('focarCompositorLateralSoltado', {});
    const ordem = [];
    const compositor = {blur: () => ordem.push('blur'), focus: () => ordem.push('focus')};
    const botao = {};
    const painel = {contains: (el) => el === compositor || el === botao, querySelector: () => compositor};
    const janela = new EventTarget();
    let temFoco = false;
    const doc = {activeElement: compositor, hasFocus: () => temFoco, querySelector: () => painel};
    focar(doc, janela, true);
    assert.deepEqual(ordem, []);
    temFoco = true;
    janela.dispatchEvent(new Event('focus'));
    assert.deepEqual(ordem, ['blur', 'focus']);
    focar(doc, janela);
    doc.activeElement = botao;
    focar(doc, janela, true);
    janela.dispatchEvent(new Event('focus'));
    assert.deepEqual(ordem, ['blur', 'focus']);
  });

  test('a lateral pede foco à webview em qualquer plataforma antes de renovar o foco DOM', async () => {
    const ordem = [];
    const janela = new EventTarget();
    let emFoco = false;
    let responder;
    const doc = {hasFocus: () => emFoco};
    const iniciar = funcaoDoShim('iniciarFocoLateralSoltada', {
      invoke: (comando) => {
        ordem.push(comando);
        return new Promise((resolve) => { responder = resolve; });
      },
      focarCompositorLateralSoltado: (documento, alvo, renovar) => {
        assert.equal(documento, doc);
        assert.equal(alvo, janela);
        ordem.push(renovar);
      },
    });
    const comando = 'casca_sidechat_focar_webview';
    const iniciada = iniciar(doc, janela);
    assert.deepEqual(ordem, [comando]);
    responder(false);
    await iniciada;
    assert.deepEqual(ordem, [comando]);
    emFoco = true;
    janela.dispatchEvent(new Event('focus'));
    assert.deepEqual(ordem, [comando, comando]);
    responder(true);
    await Promise.resolve();
    await Promise.resolve();
    janela.dispatchEvent(new Event('focus'));
    assert.deepEqual(ordem, [comando, comando, true]);
  });

  test('rótulos da barra própria (minimizar/maximizar/fechar/menu) seguem o idioma', () => {
    const rotulos = funcaoDoShim('rotulosBarraPropria', {});
    const bind = (/** @type {unknown} */ estado, /** @type {string} */ idioma) => {
      const fab = funcaoDoShim('rotulosBarraPropria', {estadoEmMemoria: estado, idioma});
      return fab();
    };
    assert.deepEqual(bind({uiLanguage: ''}, 'pt-BR'), {
      minimizar: 'Minimizar', maximizar: 'Maximizar', restaurar: 'Restaurar', fechar: 'Fechar', menu: 'Menu',
    });
    assert.deepEqual(bind({uiLanguage: 'en'}, 'pt-BR'), {
      minimizar: 'Minimize', maximizar: 'Maximize', restaurar: 'Restore', fechar: 'Close', menu: 'Menu',
    });
    // Os botões da barra consomem a tabela (não há literal pt-BR neles).
    assert.match(shimBoot, /titulo: rotulos\.minimizar/);
    assert.match(shimBoot, /titulo: rotulos\.maximizar/);
    assert.match(shimBoot, /titulo: rotulos\.fechar/);
    assert.match(shimBoot, /rotulosBarraPropria\(\)\.menu/);
  });

  test('nenhum focável injetado pelo shim além da barra própria, e toda injeção nomeia', () => {
    const botoesPorArquivo = [];
    for (const rel of ['shim-boot.mjs', 'sidechat-shim.mjs', 'estudo-shim.mjs', 'pdfpagina-shim.mjs', 'previsao-shim.mjs', 'ggb-quadro.mjs']) {
      const fonte = lerPort(`casca-real/${rel}`);
      const quantos = [...fonte.matchAll(/createElement\('button'\)/g)].length;
      if (quantos) botoesPorArquivo.push([rel, quantos]);
    }
    assert.deepEqual(botoesPorArquivo, [['shim-boot.mjs', 2]]);
    const nomeacoes = [...shimBoot.matchAll(/setAttribute\('aria-label',/g)].length;
    assert.ok(nomeacoes >= 2, 'os dois botões injetados precisam de aria-label');
  });

  test('a sonda acess16 existe no shim e no Rust, e o Rust roteia por janela', () => {
    assert.match(shimBoot, /modo === 'acess16'/);
    assert.match(shimBoot, /sondaA11y16/);
    assert.match(janelaRs, /"acess16"/);
    assert.match(janelaRs, /pub fn rotulo_para_comando\(/);
    assert.match(janelaRs, /comando_de_titulo_e_zoom_respeita_a_janela_chamadora/);
    assert.match(janelaRs, /pub fn casca_titulo\(app: AppHandle, janela: tauri::Window,/);
    assert.match(janelaRs, /pub fn casca_zoom\(app: AppHandle, janela: tauri::Window,/);
  });
});
