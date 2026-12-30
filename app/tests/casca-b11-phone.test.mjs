// @ts-check
/* B.11 phone (DECISÃO D23 da R12-followup: o host de celular é função da
   1.5.3 e o porte 1:1 precisa dele): `desk.phoneStart/phoneStop/phoneStatus/
   onPhoneEvent` de `casca-real/phone-shim.mjs` sobre os comandos
   `casca_phone_*` do Rust (`src-tauri/src/phone.rs`, provado em cargo test
   com HTTP real em 127.0.0.1). Aqui só a fiação do shim: o fake nomeado do
   invoke guarda a máquina de estados como o Rust (off → waiting → stopped)
   e os eventos `phone-event` chegam ao ouvinte do renderer como no preload
   fiel (`desk/preload.cjs:554-555` da 1.5.3). Antes da fatia, o Proxy do
   boot resolvia `phoneStart` para stub que devolvia `undefined` e o
   popover nascia morto — este arquivo era vermelho nesse estado. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {extrairUrlSonda} from '../scripts/provar-tauri-b11d23phone.mjs';
import {modoDeProvaAceito} from './apoio-modos-prova.mjs';

/**
 * Fake nomeado do invoke para os comandos do host de celular: implementa o
 * contrato do `phone.rs` (snapshot `{state,count,seen,url,address,
 * candidates,qr}`) com token e porta sintéticos fixos.
 */
const invokePhoneFalso = {
  /** @type {Array<[string, any]>} */
  comandos: [],
  /** @type {Record<string, (carga: any) => void>} */
  ouvintesTauri: {},
  ligado: false,
  /** @type {string} */
  ultimoAddress: '__nenhum__',
  /** @returns {any} snapshot no formato do Rust */
  snapshot() {
    const base = {
      state: this.ligado ? 'waiting' : 'off', count: 0, seen: false,
      url: this.ligado ? 'http://127.0.0.1:54321/token-de-teste' : '',
      address: this.ligado ? '127.0.0.1' : '',
      candidates: [{name: 'test', address: '127.0.0.1'}],
      qr: this.ligado ? {size: 29, version: 3, mask: 2, rows: ['1111111']} : null,
    };
    if (!this.ligado && this.ultimoAddress !== '__nenhum__') base.state = 'stopped';
    return base;
  },
  /** @param {string} comando @param {any} args */
  async invoke(comando, args) {
    this.comandos.push([comando, args]);
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-teste-phone', estadoJson: null, pdf: null, medir: false, tutorFake: false, tutorBinario: '', capturarDisponivel: true};
    }
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_phone_start') {
      this.ultimoAddress = typeof args?.address === 'string' ? args.address : '';
      this.ligado = true;
      return this.snapshot();
    }
    if (comando === 'casca_phone_stop') {
      if (this.ligado) this.ultimoAddress = 'parou';
      this.ligado = false;
      return this.snapshot();
    }
    if (comando === 'casca_phone_status') return this.snapshot();
    return undefined;
  },
  /** Dispara um evento Tauri como o Rust faria (`phone-event` com payload). @param {string} canal @param {any} carga */
  dispararEvento(canal, carga) {
    this.ouvintesTauri[canal]?.(carga);
  },
  contarChamadas(/** @type {string} */ comando) {
    return this.comandos.filter(([nome]) => nome === comando).length;
  },
};

globalThis.window = globalThis;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI_INTERNALS__ = {invoke: (/** @type {string} */ comando, /** @type {any} */ args) => invokePhoneFalso.invoke(comando, args)};
globalThis.__TAURI__ = {
  event: {
    /** @param {string} canal @param {(evento: any) => void} cb */
    listen: async (canal, cb) => {
      invokePhoneFalso.ouvintesTauri[canal] = (/** @type {any} */ carga) => cb({payload: carga});
      return () => {};
    },
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;

test('phone: o boot desliga o host ao carregar (equivalente ao did-start-loading fiel)', () => {
  assert.ok(invokePhoneFalso.contarChamadas('casca_phone_stop') >= 1, 'o shim chamou casca_phone_stop no boot');
});

test('phoneStatus inicial é desligado e phoneStart devolve o snapshot waiting com QR', async () => {
  invokePhoneFalso.ligado = false;
  invokePhoneFalso.ultimoAddress = '__nenhum__';
  const antes = await desk.phoneStatus();
  assert.equal(antes.state, 'off');
  assert.equal(antes.qr, null);
  const ligado = await desk.phoneStart({address: '127.0.0.1'});
  assert.equal(ligado.state, 'waiting');
  assert.equal(ligado.address, '127.0.0.1');
  assert.match(ligado.url, /^http:\/\/127\.0\.0\.1:\d+\//);
  assert.equal(ligado.qr.size, 29);
  assert.deepEqual(ligado.candidates, [{name: 'test', address: '127.0.0.1'}]);
  const chamada = invokePhoneFalso.comandos.find(([nome]) => nome === 'casca_phone_start');
  assert.ok(chamada, 'o shim chamou casca_phone_start');
  assert.equal(chamada[1].address, '127.0.0.1');
  // O idioma inicial do boot segue o locale do sistema (en ou pt-BR).
  assert.match(chamada[1].lang, /^(pt-BR|en)$/);
});

test('phoneStart valida o endereço como o preload fiel (não-string vira vazio; longo rejeita)', async () => {
  await desk.phoneStart({address: 42});
  const ultima = [...invokePhoneFalso.comandos].reverse().find(([nome]) => nome === 'casca_phone_start');
  assert.equal(ultima[1].address, '');
  await assert.rejects(() => desk.phoneStart({address: 'x'.repeat(65)}), /64/);
  const volta = await desk.phoneStart();
  assert.equal(volta.state, 'waiting');
});

test('onPhoneEvent recebe status e foto do evento phone-event do Rust', async () => {
  /** @type {any[]} */
  const recebidos = [];
  desk.onPhoneEvent((/** @type {any} */ evento) => recebidos.push(evento));
  const status = {...invokePhoneFalso.snapshot(), state: 'received', count: 1, seen: true};
  invokePhoneFalso.dispararEvento('phone-event', {status});
  const foto = {bytes: [0xff, 0xd8, 0xff, 0xe0], mimeType: 'image/jpeg', name: 'foto do celular 1', orientation: 6};
  invokePhoneFalso.dispararEvento('phone-event', {photo: foto});
  assert.equal(recebidos.length, 2);
  assert.equal(recebidos[0].status.state, 'received');
  const fotoRecebida = recebidos[1].photo;
  const blob = new Blob([fotoRecebida.bytes], {type: fotoRecebida.mimeType});
  assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())], foto.bytes);
  assert.deepEqual(fotoRecebida, {...foto, bytes: Uint8Array.from(foto.bytes)});
});

test('onPhoneEvent repassa Uint8Array já pronto sem copiar e converte array vazio', () => {
  /** @type {any[]} */
  const recebidos = [];
  desk.onPhoneEvent((/** @type {any} */ evento) => recebidos.push(evento));
  const bytes = new Uint8Array([1, 2, 3]);
  const cargaPronta = {photo: {bytes, mimeType: 'image/png', name: 'pronta', orientation: 0}};
  invokePhoneFalso.dispararEvento('phone-event', cargaPronta);
  assert.equal(recebidos.length, 1);
  assert.equal(recebidos[0], cargaPronta, 'a carga com Uint8Array passa direto');
  assert.equal(recebidos[0].photo.bytes, bytes, 'os bytes já prontos mantêm a referência');
  const vazia = {bytes: [], mimeType: 'image/jpeg', name: 'vazia', orientation: 1};
  invokePhoneFalso.dispararEvento('phone-event', {photo: vazia});
  assert.equal(recebidos.length, 2);
  assert.ok(recebidos[1].photo.bytes instanceof Uint8Array, 'array vazio vira Uint8Array');
  assert.equal(recebidos[1].photo.bytes.length, 0);
});

test('sonda phonepop: o Rust aceita o modo e o shim clica o botão real do celular com guarda', () => {
  assert.ok(modoDeProvaAceito('phonepop'), 'lado_prova_de aceita phonepop');
  const shim = fs.readFileSync(new URL('../casca-real/shim-boot.mjs', import.meta.url), 'utf8');
  assert.match(shim, /modo === 'phonepop'/, 'o despacho chama a sonda do popover');
  assert.ok(shim.includes('sondaPhonePop'), 'a sonda se registra como sondaPhonePop');
  assert.ok(shim.includes("querySelector('#phone-photo')"), 'a sonda clica o botão real #phone-photo');
  assert.ok(shim.includes('guarda sintetica visivel='), 'a sonda guarda a matéria sintética antes de clicar');
  assert.ok(shim.includes('tentativa ${tentativa} sem QR'), 'a sonda reabre se o boot fechar o popover (desk-conversation-changed)');
});

test('captura phonepop: extrairUrlSonda não gruda o JSON do desk.log no token', () => {
  /* Forma real da linha no desk.log: a mensagem vai escapada em JSON e a
     URL é seguida da aspa de fechamento e de `","ts":"...Z"` sem espaço.
     Com `\S+` a fase página capturava `.../token","ts":...` e morria fora
     do loopback. */
  const linha = (/** @type {string} */ url) => JSON.stringify({
    area: 'casca', level: 'info',
    msg: `SUMMA_CASCA REAL desk.sondaPhonePop "popover qr=sim estado=\\"Esperando o celular…" url=${url}"`,
    ts: '2026-12-12T23:39:58.617Z',
  });
  assert.equal(
    extrairUrlSonda(linha('http://192.168.0.45:64256/R3rTwZih40nukCOcaDKY6X9T')),
    'http://192.168.0.45:64256/R3rTwZih40nukCOcaDKY6X9T');
  assert.equal(
    extrairUrlSonda(linha('http://127.0.0.1:51234/AbC123tokenFim')),
    'http://127.0.0.1:51234/AbC123tokenFim');
  assert.equal(extrairUrlSonda('popover qr=não estado="Parado"'), '');
});

test('sonda phonepare: allowlist, despacho e despejo do popover nas guardadas', () => {
  assert.ok(modoDeProvaAceito('phonepare'), 'lado_prova_de aceita phonepare');
  const shim = fs.readFileSync(new URL('../casca-real/shim-boot.mjs', import.meta.url), 'utf8');
  assert.match(shim, /modo === 'phonepare'/, 'o despacho chama a sonda do par');
  assert.match(shim, /sondaPhonePar/, 'a sonda do par se registra como sondaPhonePar');
  assert.ok(shim.includes("chave: 'sonda-phonepar'"), 'o despejo do par vai para a chave sonda-phonepar das guardadas');
  assert.match(shim, /phone-pop-assentado/, 'a sonda espera o popover assentar (opacity 1, sem transform) antes de despejar');
});

test('sonda phonepare: ramo sem QR do error e segundo despejo por pedido do harness', () => {
  const shim = fs.readFileSync(new URL('../casca-real/shim-boot.mjs', import.meta.url), 'utf8');
  assert.match(shim, /sem-qr estado-erro=/, 'o ramo sem QR registra o estado de erro');
  assert.match(shim, /phone-pop-assentado-sem-qr/, 'o ramo sem QR espera o popover assentar (error)');
  assert.match(shim, /sonda-phonepar-2-pedido/, 'o segundo despejo espera o pedido do harness na chave sonda-phonepar-2-pedido');
  assert.ok(shim.includes("chave: 'sonda-phonepar-2'"), 'o segundo despejo grava na chave sonda-phonepar-2');
  assert.match(shim, /gravado2 b64=/, 'o segundo despejo registra gravado2 no log da sonda');
  assert.match(shim, /estado-2=/, 'o segundo despejo registra o estado alcancado');
  assert.match(shim, /casca_phone_status/, 'a sonda consulta o status real do host (casca_phone_status)');
  const casca = fs.readFileSync(new URL('../casca.html', import.meta.url), 'utf8');
  assert.ok(casca.includes('sonda-phonepar-2-pedido'), 'casca.html regenerado embute o segundo despejo');
  assert.ok(casca.includes('phone-pop-assentado-sem-qr'), 'casca.html regenerado embute o ramo sem QR');
});

test('sonda phonepare: ociosidade do host pinta expired e o segundo despejo espera o estado', () => {
  const shim = fs.readFileSync(new URL('../casca-real/shim-boot.mjs', import.meta.url), 'utf8');
  assert.match(shim, /estadoPedido === 'expired'/, 'o segundo despejo trata o estado expired');
  assert.match(shim, /LIMITE_OCIOSIDADE_MS = 700000/, 'a espera longa cobre os 600 s de ociosidade sem flag nova');
  assert.match(shim, /status\?\.state === 'expired'/, 'confere o status real expired (casca_phone_status) depois do texto');
  assert.match(shim, /textoEsperado, LIMITE_OCIOSIDADE_MS/, 'espera o texto de #phone-state por até o teto de ociosidade');
  const casca = fs.readFileSync(new URL('../casca.html', import.meta.url), 'utf8');
  assert.ok(casca.includes("estadoPedido === 'expired'"), 'casca.html regenerado embute o ramo expired');
  assert.ok(casca.includes('LIMITE_OCIOSIDADE_MS = 700000'), 'casca.html regenerado embute a espera longa do expired');
});

test('phoneStop desliga e é idempotente (segunda chamada segue parada, sem erro)', async () => {
  const parado = await desk.phoneStop();
  assert.equal(parado.state, 'stopped');
  assert.equal(parado.qr, null);
  const deNovo = await desk.phoneStop();
  assert.equal(deNovo.state, 'stopped');
  const status = await desk.phoneStatus();
  assert.equal(status.state, 'stopped');
  assert.equal(status.url, '');
});
