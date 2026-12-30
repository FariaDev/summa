// @ts-check
/* Fatia JANELA (B.11): o `ggbShot` pede a vista inteira do applet
   (painel Álgebra incluído, como o `capturePage` fiel) e cai no canvas
   quando a captura da vista falha; e os contratos dos dois lados —
   bounds no estado (`geometria.rs`), recorte pela janela própria
   (`conferir/mundo.rs`) e o comando registrado. A prova visual com as
   duas janelas nos dois temas roda nos roteiros
   `provar-tauri-fatia-janela.mjs`/`capturar-153-fatia-janela.mjs`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {criarMetodosGgbQuadro} from '../casca-real/ggb-quadro.mjs';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const LER = (/** @type {string} */ relativo) => readFileSync(path.join(RAIZ, relativo), 'utf8');

const RETANGULO = {x: 600, y: 120, width: 1192, height: 763};
const CANVAS = 'data:image/png;base64,Q0FOVkFT';
const VISTA = 'data:image/png;base64,VklTVEF';

/** A página fake do applet: responde estado/resumo/comando/captura e conta os comandos. */
class PaginaFake {
  constructor() {
    /** @type {string[]} */
    this.comandos = [];
  }
  /** @param {Record<string, any>} mensagem @returns {Record<string, any> | null} */
  atender(mensagem) {
    if (mensagem.origem !== 'summa-ggb-pai') return null;
    this.comandos.push(mensagem.comando);
    const responder = (/** @type {any} */ resultado) => ({
      origem: 'summa-ggb', tipo: 'summa-ggb-resposta', id: mensagem.id, ok: true, resultado,
    });
    switch (mensagem.comando) {
      case 'estado': return responder({pronto: true});
      case 'resumo': return responder({objects: [], count: 0});
      case 'comando': return responder(true);
      case 'captura': return responder({dataUrl: CANVAS});
      default: return responder(null);
    }
  }
}

/**
 * Monta os métodos com DOM fake mínimo (iframe + janela de mensagens),
 * dispara o load e o pronto da página, e devolve os métodos com os
 * logs e a página fake para inspeção.
 * @param {any} capturarVista
 */
async function montar(capturarVista) {
  const pagina = new PaginaFake();
  /** @type {Array<[string, unknown]>} */
  const logs = [];
  /** @type {((evento: any) => void) | null} */
  let handlerMensagem = null;
  const janelaFake = {
    innerHeight: 763,
    innerWidth: 1100,
    location: {href: 'http://tauri.localhost/casca.html'},
    addEventListener: (/** @type {string} */ _tipo, /** @type {(evento: any) => void} */ fn) => {
      handlerMensagem = fn;
    },
  };
  const conteudoFake = {
    postMessage: (/** @type {Record<string, any>} */ mensagem) => {
      const resposta = pagina.atender(mensagem);
      if (resposta && handlerMensagem) handlerMensagem({origin: 'mesa-ggb://app', data: resposta, source: conteudoFake});
    },
  };
  /** @type {((evento: any) => void) | null} */
  let handlerLoad = null;
  const iframeFake = {
    id: '', title: '', src: '', style: {}, contentWindow: conteudoFake,
    addEventListener: (/** @type {string} */ _tipo, /** @type {(evento: any) => void} */ fn) => {
      handlerLoad = fn;
    },
    getBoundingClientRect: () => ({...RETANGULO, top: RETANGULO.y, left: RETANGULO.x}),
  };
  const documentoFake = {
    createElement: () => iframeFake,
    body: {appendChild: () => {}},
    documentElement: {appendChild: () => {}},
  };
  const docAnterior = globalThis.document;
  const winAnterior = globalThis.window;
  globalThis.document = documentoFake;
  globalThis.window = janelaFake;
  try {
    const metodos = criarMetodosGgbQuadro({
      registrarReal: (/** @type {string} */ metodo, /** @type {unknown} */ detalhe) => {
        logs.push([metodo, detalhe]);
      },
      disparar: () => {},
      configGgb: () => ({offline: true, comando: null}),
      snapshotPersistido: () => '',
      alvoSnapshot: () => ({chave: 'curso-b1', salvar: async () => false}),
      chaveGuardadas: () => 'curso-b1', lerGuardadas: async () => [],
      gravarGuardadas: async () => {},
      capturarVista,
    });
    // ggbRetry cria o quadro (como o boot faria no primeiro uso).
    await metodos.ggbRetry();
    handlerLoad?.({});
    handlerMensagem?.({origin: 'mesa-ggb://app', data: {origem: 'summa-ggb', tipo: 'summa-ggb-pronto'}, source: conteudoFake});
    return {
      metodos, logs, pagina,
      restaurar: () => {
        globalThis.document = docAnterior;
        globalThis.window = winAnterior;
      },
    };
  } finally {
    // A restauração roda quando o chamador pede (o ggbShot lê
    // window.innerHeight na chamada, já depois deste montar).
  }
}

test('ggbShot usa a vista inteira quando a captura da vista responde', async () => {
  const rects = [];
  const {metodos, logs, pagina, restaurar} = await montar(async (/** @type {any} */ rect) => {
    rects.push(rect);
    return VISTA;
  });
  const foto = await metodos.ggbShot();
  assert.equal(foto.dataUrl, VISTA, 'a bolha recebe a vista inteira');
  assert.deepEqual(rects, [{...RETANGULO, viewportHeight: 763, viewportWidth: 1100}], 'o recorte é o retângulo do iframe com o viewport (altura p/ SCK, largura p/ o zoom do snapshot)');
  assert.equal(pagina.comandos.filter((c) => c === 'captura').length, 0, 'o canvas nem é chamado');
  assert.ok(logs.some(([m]) => m === 'ggbShot-vista'), 'o caminho da vista fica no log nomeado');
  restaurar();
});

test('ggbShot cai no canvas quando a captura da vista rejeita', async () => {
  const {metodos, logs, restaurar} = await montar(async () => {
    throw new Error('sem permissão de gravação de tela');
  });
  const foto = await metodos.ggbShot();
  assert.equal(foto.dataUrl, CANVAS, 'a reserva é o maior canvas, como antes');
  assert.ok(logs.some(([m, d]) => m === 'ggbShot-vista-falhou' && String(d).includes('sem permissão')),
    'a falha da vista fica nomeada no log');
  restaurar();
});

test('ggbShot sem a dependência da vista usa o canvas direto', async () => {
  const {metodos, pagina, restaurar} = await montar(undefined);
  const foto = await metodos.ggbShot();
  assert.equal(foto.dataUrl, CANVAS);
  assert.equal(pagina.comandos.filter((c) => c === 'captura').length, 1);
  restaurar();
});

test('fechar após o flush persiste os bounds mesmo sem save do renderer', () => {
  const lib = LER('src-tauri/src/lib.rs');
  const fechar = lib.slice(lib.indexOf('fn fechar_principal('), lib.indexOf('fn info_pdf('));
  const persistir = fechar.match(/if let Some\(limites\) = limites_atuais_da_janela\(app\)[\s\S]*?geometria::gravar_bounds_no_estado\(&dir_casca\(\), limites\)/);
  assert.ok(persistir, 'o fechamento lê e grava os bounds atuais sem depender do save da UI');
  assert.ok(persistir.index < fechar.indexOf('if SAINDO_PELO_MENU.load'), 'vale também ao sair pelo menu');
});

test('a geometria persistida usa posição externa e, no macOS, tamanho de moldura', () => {
  const lib = LER('src-tauri/src/lib.rs');
  const leitura = lib.match(/fn limites_logicos_da_janela\([^\n]+\n([\s\S]*?)\n\}/)?.[1];
  assert.match(leitura ?? '', /janela\.outer_position\(\)/);
  // No macOS a moldura pode ser maior que o conteúdo; persiste o tamanho externo (o
  // `getBounds` fiel); a restauração desconta `delta_da_moldura`.
  assert.match(leitura ?? '', /barra_titulo::moldura_do_sistema\(std::env::consts::OS\)/);
  assert.match(leitura ?? '', /janela\.outer_size\(\)/);
  assert.match(leitura ?? '', /janela\.inner_size\(\)/);
  assert.ok(lib.includes('limites_logicos_da_janela(&janela)'));
  assert.ok(lib.includes('let Some(atuais) = limites_logicos_da_janela(janela)'));
});

test('estados transitórios não substituem os últimos bounds normais', () => {
  const lib = LER('src-tauri/src/lib.rs');
  const guarda = lib.match(/fn janela_em_estado_transitorio\([^\n]+\n([\s\S]*?)\n\}/)?.[1] ?? '';
  for (const estado of ['minimized', 'maximized', 'fullscreen']) {
    assert.ok(guarda.includes(`janela.is_${estado}()`), estado);
  }
  const atual = lib.slice(lib.indexOf('fn limites_atuais_da_janela('), lib.indexOf('fn limites_logicos_da_janela('));
  // A decisão mora na pura `bounds_para_salvar` (matriz em teste Rust):
  // transitório sinalizado aqui, espelho só nesse ramo, resto delegado.
  assert.match(atual, /let transiente = janela_em_estado_transitorio\(&janela\);/);
  assert.match(atual, /geometria::bounds_para_salvar\(transiente, mini_normais, atuais, espelho\)/);
  assert.match(lib, /if !casca_real_ligada\(\) \|\| janela_em_estado_transitorio\(janela\)/);
  assert.match(lib, /limites_atuais_da_janela\(&app\)\s*\.or_else\(\|\| anterior_valor\.as_ref\(\)\.and_then\(geometria::bounds_do_valor\)\)/);
});

test('fechar em estado transitório restaura os últimos bounds do espelho normal', () => {
  const lib = LER('src-tauri/src/lib.rs');
  const atual = lib.slice(lib.indexOf('fn limites_atuais_da_janela('), lib.indexOf('fn limites_logicos_da_janela('));
  assert.match(atual, /if transiente \{\s*geometria::ler_guardados\(&dir_casca\(\)\)/);
});

test('contratos da fatia: estado, comando registrado e recorte da própria janela', () => {
  const geometria = LER('src-tauri/src/geometria.rs');
  assert.ok(geometria.includes('pub fn ler_guardados_do_estado'), 'bounds lidos do estado.json');
  assert.ok(geometria.includes('pub fn mesclar_bounds_no_estado'), 'bounds fundidos a cada save');
  assert.ok(geometria.includes('fn bounds_do_estado_exige_xy_e_tamanho_positivo'), 'teste da regra asBounds');

  const lib = LER('src-tauri/src/lib.rs');
  assert.match(lib, /estado_boot\.as_ref\(\)\.and_then\(geometria::bounds_do_valor\)/, 'startup lê os bounds do estado');
  assert.ok(lib.includes('janela::casca_ggb_capturar_vista'), 'comando da vista registrado');
  assert.ok(lib.includes('mesclar_bounds_no_valor(&mut valor, limites)'), 'save injeta os bounds atuais');

  const mundo = LER('src-tauri/src/conferir/mundo.rs');
  assert.ok(mundo.includes('CGImageCreateWithImageInRect'), 'o recorte recorta a imagem da janela');
  assert.ok(mundo.includes('pub fn capturar_recorte_proprio'), 'captura da própria janela exposta');
  assert.ok(mundo.includes('pub fn permissao_ja_concedida'), 'GGB-03: a reserva SCK relê a permissão sem pedir');

  const janela = LER('src-tauri/src/janela.rs');
  assert.ok(janela.indexOf('capturar_snapshot_vista') < janela.indexOf('capturar_via_sck_se_autorizado'),
    'GGB-03: o snapshot sem permissão vem antes da reserva ScreenCaptureKit');
  const vista = LER('src-tauri/src/vista.rs');
  assert.ok(vista.includes('takeSnapshotWithConfiguration_completionHandler'), 'GGB-03: snapshot WKWebView');
  assert.ok(vista.includes('CapturePreview'), 'GGB-03: CapturePreview do WebView2');
  assert.ok(vista.includes('SnapshotRegion::Visible'), 'GGB-03: snapshot do WebKitGTK');
  assert.ok(vista.includes('pub fn retangulo_em_pixels'), 'GGB-03: geometria pura do recorte');

  const boot = LER('casca-real/shim-boot.mjs');
  assert.ok(boot.includes("invoke('casca_ggb_capturar_vista', retangulo)"), 'shim-boot liga a dependência');

  const cascaHtml = LER('casca.html');
  assert.ok(cascaHtml.includes('casca_ggb_capturar_vista'), 'casca.html regerado com o shim novo');
});
