// @ts-check
/* Regressões do fechamento ocioso do iframe do GeoGebra (`ggb-quadro.mjs`):
   - Fecha após o prazo ocioso escondido, salvando antes; reabre restaurando o
     mesmo desenho e sem acumular ouvintes `message` no `window`.
   - Recusa fechar quando: captura falha/vazia/recusada/grande demais,
     `covered: true`, pedido do tutor em curso (`umPorVez`), restauro pendente,
     applet carregando, troca de matéria, sessão Livre, `withoutSnapshots`, ou
     retorno do usuário no meio da captura.
   - `ggbShot`, `ggbTutorState` e `ggbTutorRun` reabrem o quadro hibernado e
     respondem normalmente (e `ggbShot` em quadro nunca aberto continua dando
     `ggb.err.openFirst`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

import {criarMetodosGgbQuadro, GGB_PRAZO_OCIOSO_MS} from '../casca-real/ggb-quadro.mjs';
import {GGB_TETO_SNAPSHOT, notaDoQuadro} from '../casca-real/ggb-shim.mjs';

const espera = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

/** Monta um ambiente isolado de `criarMetodosGgbQuadro` com DOM e applet fakes. */
function montarAmbienteGgb(opcoes = {}) {
  const {
    prazoOciosoMs = 45,
    desenhoInicial = 'QUFBQQ==',
    salvarAceito = () => true,
    emTrocaDeMateria = () => false,
    naSessaoLivre = () => false,
  } = opcoes;

  let persistido = desenhoInicial;
  /** @type {string[]} */
  const salvamentos = [];
  /** @type {Array<{metodo: string, detalhe: unknown}>} */
  const logs = [];
  /** @type {Array<{canal: string, dado: unknown}>} */
  const eventos = [];
  /** @type {Set<Function>} */
  const ouvintesMessage = new Set();
  /** @type {any[]} */
  const iframesCriados = [];
  /** @type {any[]} */
  const iframesNoDom = [];

  const pagina = {
    desenho: desenhoInicial,
    /** @type {number | undefined} */
    epoca: undefined,
    falharBase64: false,
    base64Vazio: false,
    segurarBase64: false,
    /** @type {Array<() => void>} */
    pendentesBase64: [],
    segurarRestaurar: false,
    /** @type {Array<() => void>} */
    pendentesRestaurar: [],
    segurarComando: false,
    /** @type {Array<() => void>} */
    pendentesComando: [],
    /** @type {string[]} */
    restaurados: [],
    /** @type {string[]} */
    comandos: [],
    objetos: [{name: 'A', command: 'A=(1, 2)', definition: 'A=(1, 2)', value: '(1, 2)'}],
  };

  function criarIframeFake() {
    /** @type {Map<string, Set<Function>>} */
    const loadListeners = new Map();
    const contentWindow = {
      postMessage(/** @type {any} */ mensagem) {
        if (mensagem?.origem !== 'summa-ggb-pai') return;
        const entregar = (/** @type {any} */ resposta) => {
          queueMicrotask(() => {
            for (const fn of [...ouvintesMessage]) {
              fn({origin: 'mesa-ggb://app', data: resposta, source: contentWindow});
            }
          });
        };
        const responder = (/** @type {any} */ resultado) => ({
          origem: 'summa-ggb', tipo: 'summa-ggb-resposta', id: mensagem.id, ok: true, resultado,
        });
        const recusar = (/** @type {string} */ erro) => ({
          origem: 'summa-ggb', tipo: 'summa-ggb-resposta', id: mensagem.id, ok: false, erro,
        });
        switch (mensagem.comando) {
          case 'estado':
            entregar(responder({pronto: true}));
            return;
          case 'base64': {
            const executar = () => {
              if (pagina.falharBase64) { entregar(recusar('falha sintética')); return; }
              if (pagina.epoca === undefined) pagina.epoca = mensagem.argumentos?.epoca;
              entregar(responder({data: pagina.base64Vazio ? '' : pagina.desenho, epoch: pagina.epoca}));
            };
            if (pagina.segurarBase64) pagina.pendentesBase64.push(executar);
            else executar();
            return;
          }
          case 'restaurar': {
            const executar = () => {
              if (typeof mensagem.argumentos?.epoca === 'number') pagina.epoca = mensagem.argumentos.epoca;
              pagina.desenho = mensagem.argumentos.b64;
              pagina.restaurados.push(mensagem.argumentos.b64);
              entregar(responder({ok: true}));
            };
            if (pagina.segurarRestaurar) pagina.pendentesRestaurar.push(executar);
            else executar();
            return;
          }
          case 'epoca':
            pagina.epoca = mensagem.argumentos.epoca;
            entregar(responder({ok: true}));
            return;
          case 'resumo':
            entregar(responder({objects: pagina.objetos, count: pagina.objetos.length}));
            return;
          case 'comando': {
            const executar = () => {
              pagina.comandos.push(mensagem.argumentos.comando);
              entregar(responder({ok: true}));
            };
            if (pagina.segurarComando) pagina.pendentesComando.push(executar);
            else executar();
            return;
          }
          case 'limpar':
            pagina.objetos = [];
            entregar(responder({ok: true}));
            return;
          case 'captura':
            entregar(responder({dataUrl: 'data:image/png;base64,QUJD'}));
            return;
          default:
            entregar(recusar(`desconhecido: ${mensagem.comando}`));
        }
      },
    };
    const iframe = {
      id: '',
      title: '',
      sandbox: '',
      src: '',
      style: /** @type {Record<string, string>} */ ({}),
      contentWindow,
      removido: false,
      addEventListener(/** @type {string} */ tipo, /** @type {Function} */ fn) {
        if (!loadListeners.has(tipo)) loadListeners.set(tipo, new Set());
        loadListeners.get(tipo)?.add(fn);
      },
      removeEventListener(/** @type {string} */ tipo, /** @type {Function} */ fn) {
        loadListeners.get(tipo)?.delete(fn);
      },
      dispararLoad() {
        for (const fn of [...(loadListeners.get('load') || [])]) fn({type: 'load'});
      },
      anunciarPronto() {
        for (const fn of [...ouvintesMessage]) {
          fn({origin: 'mesa-ggb://app', data: {origem: 'summa-ggb', tipo: 'summa-ggb-pronto'}, source: contentWindow});
        }
      },
      remove() {
        iframe.removido = true;
        const idx = iframesNoDom.indexOf(iframe);
        if (idx >= 0) iframesNoDom.splice(idx, 1);
      },
      getBoundingClientRect: () => ({x: 0, y: 0, width: 0, height: 0, top: 0, left: 0}),
    };
    iframesCriados.push(iframe);
    return iframe;
  }

  const origDoc = globalThis.document;
  const origWin = globalThis.window;
  const origAdd = globalThis.addEventListener;
  const origRemove = globalThis.removeEventListener;

  const docFake = {
    createElement: () => criarIframeFake(),
    body: {
      appendChild(/** @type {any} */ el) { iframesNoDom.push(el); return el; },
      removeChild(/** @type {any} */ el) { el.remove(); return el; },
    },
    documentElement: {
      appendChild(/** @type {any} */ el) { iframesNoDom.push(el); return el; },
    },
  };

  globalThis.document = /** @type {any} */ (docFake);
  globalThis.window = /** @type {any} */ (globalThis);
  globalThis.addEventListener = /** @type {any} */ ((/** @type {string} */ tipo, /** @type {Function} */ fn) => {
    if (tipo === 'message') ouvintesMessage.add(fn);
  });
  globalThis.removeEventListener = /** @type {any} */ ((/** @type {string} */ tipo, /** @type {Function} */ fn) => {
    if (tipo === 'message') ouvintesMessage.delete(fn);
  });

  const ggb = criarMetodosGgbQuadro({
    registrarReal: (metodo, detalhe) => logs.push({metodo, detalhe}),
    disparar: (canal, dado) => eventos.push({canal, dado}),
    configGgb: () => ({offline: true, comando: null}),
    snapshotPersistido: () => persistido,
    alvoSnapshot: () => ({
      chave: '["materia-a",""]',
      salvar: async (b64) => {
        if (!salvarAceito(b64)) return false;
        persistido = b64;
        salvamentos.push(b64);
        return true;
      },
    }),
    chaveGuardadas: () => 'materia-a',
    lerGuardadas: async () => [],
    gravarGuardadas: async () => {},
    prazoOciosoMs,
    emTrocaDeMateria,
    naSessaoLivre,
  });

  async function abrirEPronto() {
    await ggb.ggbShow({visible: true, rect: {x: 10, y: 20, width: 640, height: 480}});
    const atual = iframesCriados.at(-1);
    atual.dispararLoad();
    atual.anunciarPronto();
    await espera(10);
    return atual;
  }

  function restaurarGlobais() {
    globalThis.document = origDoc;
    globalThis.window = origWin;
    globalThis.addEventListener = origAdd;
    globalThis.removeEventListener = origRemove;
  }

  return {
    ggb, pagina, salvamentos, logs, eventos, ouvintesMessage, iframesCriados, iframesNoDom,
    abrirEPronto, persistidoAtual: () => persistido, restaurarGlobais,
  };
}

test('constante nomeada GGB_PRAZO_OCIOSO_MS existe e vale 10 min', () => {
  assert.equal(GGB_PRAZO_OCIOSO_MS, 600000);
});

test('fecha após o prazo ocioso salvando antes, limpa ouvinte message e reabre com o mesmo desenho', async () => {
  const amb = montarAmbienteGgb({prazoOciosoMs: 40});
  try {
    const primeiro = await amb.abrirEPronto();
    assert.equal(amb.iframesNoDom.length, 1);
    assert.equal(amb.ouvintesMessage.size, 1);

    /* Aluno desenha algo novo antes de sair da aba. */
    amb.pagina.desenho = 'REVTRU5IT19OT1ZP';
    await amb.ggb.ggbShow({visible: false});
    await espera(90);

    assert.equal(primeiro.removido, true, 'iframe removido do DOM após ociosidade');
    assert.equal(primeiro.src, 'about:blank', 'iframe descarregado com about:blank');
    assert.equal(amb.iframesNoDom.length, 0);
    assert.equal(amb.ouvintesMessage.size, 0, 'ouvinte message removido ao fechar');
    assert.equal(amb.persistidoAtual(), 'REVTRU5IT19OT1ZP', 'desenho salvo antes de fechar');

    /* Reabrir várias vezes não acumula ouvintes message e restaura o desenho salvo. */
    for (let i = 0; i < 3; i += 1) {
      amb.pagina.desenho = 'VkFaSU8=';
      const reaberto = await amb.abrirEPronto();
      assert.equal(amb.iframesNoDom.length, 1);
      assert.equal(amb.ouvintesMessage.size, 1, 'sempre apenas 1 ouvinte message ativo');
      assert.equal(amb.pagina.desenho, 'REVTRU5IT19OT1ZP', 'desenho salvo restaurado na volta');
      assert.equal(reaberto.style.visibility, 'visible');
      await amb.ggb.ggbShow({visible: false});
      await espera(90);
      assert.equal(amb.iframesNoDom.length, 0);
      assert.equal(amb.ouvintesMessage.size, 0);
    }
  } finally {
    amb.restaurarGlobais();
  }
});

test('não fecha se captura falhar, vier vazia, passar do teto ou gravar for recusado', async () => {
  for (const modo of ['falha', 'vazio', 'recusado', 'tooBig']) {
    const amb = montarAmbienteGgb({
      prazoOciosoMs: 30,
      salvarAceito: () => modo !== 'recusado',
    });
    try {
      await amb.abrirEPronto();
      if (modo === 'falha') amb.pagina.falharBase64 = true;
      if (modo === 'vazio') amb.pagina.base64Vazio = true;
      if (modo === 'tooBig') amb.pagina.desenho = 'A'.repeat(GGB_TETO_SNAPSHOT + 4);

      await amb.ggb.ggbShow({visible: false});
      await espera(80);
      assert.equal(amb.iframesNoDom.length, 1, `não deve fechar no modo ${modo}`);
      assert.equal(amb.ouvintesMessage.size, 1);
    } finally {
      amb.restaurarGlobais();
    }
  }
});

test('covered (diálogo por cima) não é sair da aba e não fecha o quadro', async () => {
  const amb = montarAmbienteGgb({prazoOciosoMs: 30});
  try {
    await amb.abrirEPronto();
    await amb.ggb.ggbShow({visible: true, covered: true, rect: {x: 10, y: 20, width: 640, height: 480}});
    await espera(80);
    assert.equal(amb.iframesNoDom.length, 1, 'covered não fecha o quadro');
    assert.equal(amb.iframesCriados[0].style.visibility, 'hidden');
  } finally {
    amb.restaurarGlobais();
  }
});

test('não fecha com pedido do tutor em curso (umPorVez) e volta a agendar quando termina', async () => {
  const amb = montarAmbienteGgb({prazoOciosoMs: 35});
  try {
    await amb.abrirEPronto();
    amb.pagina.segurarComando = true;
    const promessaTutor = amb.ggb.ggbTutorRun({command: 'B=(2,3)', continuar: true});
    await espera(10);
    await amb.ggb.ggbShow({visible: false});
    await espera(80);
    assert.equal(amb.iframesNoDom.length, 1, 'não fecha com ggbTutorRun em voo');

    /* Libera o comando do tutor: agora escondido e livre, fecha após o prazo. */
    amb.pagina.pendentesComando.shift()?.();
    const res = await promessaTutor;
    assert.equal(res.ok, true);
    await espera(80);
    assert.equal(amb.iframesNoDom.length, 0, 'fecha após o pedido do tutor encerrar e cumprir o prazo');
  } finally {
    amb.restaurarGlobais();
  }
});

test('não fecha com restauro pendente, applet carregando, troca de matéria, Livre ou withoutSnapshots', async () => {
  /* 1) Applet ainda carregando (!pronto). */
  {
    const amb = montarAmbienteGgb({prazoOciosoMs: 30});
    try {
      await amb.ggb.ggbShow({visible: true, rect: {x: 0, y: 0, width: 500, height: 400}});
      amb.iframesCriados[0].dispararLoad();
      await amb.ggb.ggbShow({visible: false});
      await espera(80);
      assert.equal(amb.iframesNoDom.length, 1, 'não fecha enquanto applet carrega');
    } finally { amb.restaurarGlobais(); }
  }

  /* 2) Restauro pendente (resetRestored sem restaurar). */
  {
    const amb = montarAmbienteGgb({prazoOciosoMs: 30});
    try {
      await amb.abrirEPronto();
      amb.ggb.resetRestored();
      await amb.ggb.ggbShow({visible: false});
      await espera(80);
      assert.equal(amb.iframesNoDom.length, 1, 'não fecha com restauro pendente');
    } finally { amb.restaurarGlobais(); }
  }

  /* 3) Restauro em voo (segurarRestaurar). */
  {
    const amb = montarAmbienteGgb({prazoOciosoMs: 30});
    try {
      amb.pagina.segurarRestaurar = true;
      await amb.ggb.ggbShow({visible: true, rect: {x: 0, y: 0, width: 500, height: 400}});
      amb.iframesCriados[0].dispararLoad();
      amb.iframesCriados[0].anunciarPronto();
      await espera(10);
      await amb.ggb.ggbShow({visible: false});
      await espera(80);
      assert.equal(amb.iframesNoDom.length, 1, 'não fecha com restauro em voo');
      amb.pagina.pendentesRestaurar.shift()?.();
    } finally { amb.restaurarGlobais(); }
  }

  /* 4) Durante troca de matéria. */
  {
    let trocando = true;
    const amb = montarAmbienteGgb({prazoOciosoMs: 30, emTrocaDeMateria: () => trocando});
    try {
      await amb.abrirEPronto();
      await amb.ggb.ggbShow({visible: false});
      await espera(80);
      assert.equal(amb.iframesNoDom.length, 1, 'não fecha durante troca de matéria');
      trocando = false;
    } finally { amb.restaurarGlobais(); }
  }

  /* 5) Sessão Livre. */
  {
    const amb = montarAmbienteGgb({prazoOciosoMs: 30, naSessaoLivre: () => true});
    try {
      await amb.abrirEPronto();
      await amb.ggb.ggbShow({visible: false});
      await espera(80);
      assert.equal(amb.iframesNoDom.length, 1, 'não fecha na sessão Livre');
    } finally { amb.restaurarGlobais(); }
  }

  /* 6) within withoutSnapshots (restauro de backup). */
  {
    const amb = montarAmbienteGgb({prazoOciosoMs: 30});
    try {
      await amb.abrirEPronto();
      await amb.ggb.withoutSnapshots(async () => {
        await amb.ggb.ggbShow({visible: false});
        await espera(80);
        assert.equal(amb.iframesNoDom.length, 1, 'não fecha durante withoutSnapshots');
      });
    } finally { amb.restaurarGlobais(); }
  }
});

test('voltar à aba no meio da captura de fechamento cancela o fechamento', async () => {
  const amb = montarAmbienteGgb({prazoOciosoMs: 30});
  try {
    await amb.abrirEPronto();
    amb.pagina.segurarBase64 = true;
    await amb.ggb.ggbShow({visible: false});
    await espera(55);
    assert.equal(amb.pagina.pendentesBase64.length, 1, 'captura de fechamento em andamento');

    /* Usuário volta à aba antes da captura terminar. */
    await amb.ggb.ggbShow({visible: true, rect: {x: 0, y: 0, width: 640, height: 480}});
    amb.pagina.pendentesBase64.shift()?.();
    await espera(30);
    assert.equal(amb.iframesNoDom.length, 1, 'fechamento cancelado porque o usuário voltou');
    assert.equal(amb.iframesCriados[0].removido, false);
    assert.equal(amb.iframesCriados[0].style.visibility, 'visible');
  } finally {
    amb.restaurarGlobais();
  }
});

test('ggbShot, ggbTutorState e ggbTutorRun reabrem o quadro fechado por ociosidade e respondem normalmente', async () => {
  /* Quadro nunca aberto: ggbShot continua recusando com openFirst. */
  {
    const amb = montarAmbienteGgb({prazoOciosoMs: 30});
    try {
      await assert.rejects(() => amb.ggb.ggbShot(), (/** @type {Error} */ e) => e.message === notaDoQuadro('ggb.err.openFirst'));
    } finally { amb.restaurarGlobais(); }
  }

  /* Quadro hibernado: ggbShot, ggbTutorState e ggbTutorRun reabrem e funcionam. */
  const amb = montarAmbienteGgb({prazoOciosoMs: 30});
  try {
    await amb.abrirEPronto();
    amb.pagina.desenho = 'U0FMVk9fT0NJT1NP';
    await amb.ggb.ggbShow({visible: false});
    await espera(80);
    assert.equal(amb.iframesNoDom.length, 0);

    /* 1) ggbShot com quadro hibernado reabre e captura. */
    const promessaShot = amb.ggb.ggbShot();
    await espera(5);
    const reaberto1 = amb.iframesCriados.at(-1);
    reaberto1.dispararLoad();
    reaberto1.anunciarPronto();
    const shot = await promessaShot;
    assert.equal(shot.dataUrl, 'data:image/png;base64,QUJD');
    assert.equal(amb.pagina.desenho, 'U0FMVk9fT0NJT1NP');

    /* Deixa hibernar de novo (ggbShot reagendou pois segue fora da aba). */
    await espera(80);
    assert.equal(amb.iframesNoDom.length, 0);

    /* 2) ggbTutorState com quadro hibernado reabre e devolve resumo. */
    const promessaState = amb.ggb.ggbTutorState();
    await espera(5);
    const reaberto2 = amb.iframesCriados.at(-1);
    reaberto2.dispararLoad();
    reaberto2.anunciarPronto();
    const stateRes = await promessaState;
    assert.equal(stateRes.ok, true);
    assert.equal(stateRes.state.count, 1);

    /* Deixa hibernar de novo. */
    await espera(80);
    assert.equal(amb.iframesNoDom.length, 0);

    /* 3) ggbTutorRun com quadro hibernado reabre e executa o comando. */
    const promessaRun = amb.ggb.ggbTutorRun({command: 'f(x)=x^2', continuar: true});
    await espera(5);
    const reaberto3 = amb.iframesCriados.at(-1);
    reaberto3.dispararLoad();
    reaberto3.anunciarPronto();
    const runRes = await promessaRun;
    assert.equal(runRes.ok, true);
    assert.ok(amb.pagina.comandos.includes('f(x)=x^2'));
  } finally {
    amb.restaurarGlobais();
  }
});

test('fechar o app com a aba do GeoGebra aberta guarda o desenho', async () => {
  const amb = montarAmbienteGgb();
  try {
    await amb.abrirEPronto();
    amb.pagina.desenho = 'REVTRU5IT19OT1ZP';
    await amb.ggb.ggbAoFechar();
    assert.equal(amb.persistidoAtual(), 'REVTRU5IT19OT1ZP');
  } finally {
    amb.restaurarGlobais();
  }
});

test('fechar o app antes de o desenho guardado voltar não grava o quadro em branco por cima', async () => {
  const amb = montarAmbienteGgb({desenhoInicial: 'REVTRU5IT19OT1ZP'});
  try {
    amb.pagina.segurarRestaurar = true;
    amb.pagina.desenho = 'VkFaSU8=';
    await amb.abrirEPronto();
    await amb.ggb.ggbAoFechar();
    assert.deepEqual(amb.salvamentos, []);
    assert.equal(amb.persistidoAtual(), 'REVTRU5IT19OT1ZP');
  } finally {
    amb.restaurarGlobais();
  }
});

test('fechar o app fora da aba do GeoGebra não captura de novo, e sem quadro não espera nada', async () => {
  const amb = montarAmbienteGgb({prazoOciosoMs: 60000});
  try {
    await amb.ggb.ggbAoFechar();
    await amb.abrirEPronto();
    await amb.ggb.ggbShow({visible: false});
    await amb.ggb.ggbAoFechar();
    assert.deepEqual(amb.salvamentos, []);
  } finally {
    amb.restaurarGlobais();
  }
});

test('o fechamento da casca espera a construção do GeoGebra', () => {
  const fonte = readFileSync(new URL('../casca-real/shim-boot.mjs', import.meta.url), 'utf8');
  const corpo = fonte.slice(fonte.indexOf('async function descarregarEFechar()'));
  const captura = corpo.indexOf('metodosGgbQuadro.ggbAoFechar()');
  assert.ok(captura > 0 && captura < corpo.indexOf("invoke('casca_fechar_janela')"));
});
