// @ts-check
/* Fatia runner-linux-notificacao: o parser do log real do dbus-monitor
   (fixtures capturadas com dbus-monitor + chamada Notify da assinatura
   susssasa{sv}i do tauri-plugin-notification 2.8.1) extrai app_name,
   summary e body, ignora sinais de outros membros e reprova Notify
   ausente ou divergente com o valor recebido e o esperado da fiel. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {
  APP_NAME_FIEL, CORPO_ESPERADO, ErroProvaNotificacao, MENSAGEM_CRUA,
  NOTIFY_ESPERADO, TITULO_FIEL, conferirLog, conferirNotify,
  normalizarCorpoFiel, parsearLogDbusMonitor, parsearNotifies,
} from '../scripts/prova-notificacao-linux.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const lerFixture = (nome) => readFileSync(path.join(AQUI, 'fixtures', nome), 'utf8');

test('parser extrai o Notify real do dbus-monitor e ignora os sinais do barramento', () => {
  const texto = lerFixture('dbus-monitor-notify-fiel.txt');
  const mensagens = parsearLogDbusMonitor(texto);
  assert.ok(mensagens.length >= 3, `recebido ${mensagens.length} mensagens; esperado ao menos os 2 sinais e o Notify`);
  assert.ok(mensagens.some((m) => m.tipo === 'signal' && m.membro === 'NameAcquired'));
  const notifies = parsearNotifies(texto);
  assert.equal(notifies.length, 1);
  const [notify] = notifies;
  assert.equal(notify.appName, 'Summa');
  assert.equal(notify.appIcon, 'Summa');
  assert.equal(notify.summary, 'Summa');
  assert.equal(notify.body, 'Resumo da matéria pronto para revisar.');
  assert.equal(notify.replacesId, 0);
  assert.equal(notify.timeout, -1);
  assert.equal(notify.quantidadeArgumentos, 8);
  assert.equal(notify.mensagem.destino, 'org.freedesktop.Notifications');
  assert.equal(notify.mensagem.caminho, '/org/freedesktop/Notifications');
  assert.equal(notify.mensagem.interface, 'org.freedesktop.Notifications');
});

test('esperado da fiel bate com a fixture real: app_name, summary e body', () => {
  const {observado} = conferirLog(lerFixture('dbus-monitor-notify-fiel.txt'));
  assert.deepEqual(observado, {
    appName: APP_NAME_FIEL,
    summary: TITULO_FIEL,
    body: CORPO_ESPERADO,
  });
  assert.equal(APP_NAME_FIEL, 'Summa');
  assert.equal(TITULO_FIEL, 'Summa');
  assert.equal(normalizarCorpoFiel(MENSAGEM_CRUA), CORPO_ESPERADO);
});

test('saída real do plugin (app_name = executável) diverge da fiel com recebido e esperado', () => {
  const texto = lerFixture('dbus-monitor-notify-porte.txt');
  const notifies = parsearNotifies(texto);
  assert.equal(notifies.length, 1);
  assert.equal(notifies[0].appName, 'summa-nativo-tauri');
  assert.equal(notifies[0].summary, 'Summa');
  assert.equal(notifies[0].body, 'Resumo da matéria pronto para revisar.');
  assert.throws(() => conferirNotify(notifies), (erro) => {
    assert.ok(erro instanceof ErroProvaNotificacao);
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    assert.match(erro.message, /summa-nativo-tauri/);
    assert.match(erro.message, /"appName"/);
    return true;
  });
});

test('Notify ausente ou summary/body divergente reprova com o valor recebido e o esperado', () => {
  assert.throws(() => conferirNotify([]), (erro) => {
    assert.ok(erro instanceof ErroProvaNotificacao);
    assert.match(erro.message, /Notify ausente/);
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    return true;
  });
  const texto = lerFixture('dbus-monitor-notify-fiel.txt');
  const notifies = parsearNotifies(texto);
  assert.throws(() => conferirNotify(notifies, {
    appName: APP_NAME_FIEL,
    summary: 'Outro título',
    body: CORPO_ESPERADO,
  }), (erro) => {
    assert.ok(erro instanceof ErroProvaNotificacao);
    assert.match(erro.message, /summary/);
    assert.match(erro.message, /"Summa"/);
    assert.match(erro.message, /"Outro título"/);
    return true;
  });
  assert.throws(() => conferirNotify(notifies, {
    appName: APP_NAME_FIEL,
    summary: TITULO_FIEL,
    body: 'Outro corpo',
  }), (erro) => {
    assert.ok(erro instanceof ErroProvaNotificacao);
    assert.match(erro.message, /body/);
    assert.match(erro.message, /Resumo da matéria pronto para revisar\./);
    assert.match(erro.message, /Outro corpo/);
    return true;
  });
});

test('normalizarCorpoFiel colapsa espaços, apara as pontas e corta em 200', () => {
  assert.equal(normalizarCorpoFiel('  oi\n\t mundo  '), 'oi mundo');
  assert.equal(normalizarCorpoFiel(MENSAGEM_CRUA), CORPO_ESPERADO);
  const longo = normalizarCorpoFiel('a'.repeat(300));
  assert.equal(longo.length, 200);
  assert.equal(normalizarCorpoFiel(''), '');
});

test('parser tolera log vazio e entradas sem Notify', () => {
  assert.deepEqual(parsearLogDbusMonitor(''), []);
  assert.deepEqual(parsearNotifies(''), []);
  assert.deepEqual(parsearNotifies('method call time=1 sender=:1.0 -> destination=org.freedesktop.DBus serial=1 path=/org/freedesktop/DBus; interface=org.freedesktop.DBus; member=Hello\n   string "x"\n'), []);
});
