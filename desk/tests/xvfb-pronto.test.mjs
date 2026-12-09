import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/* O wrapper desk/scripts/xvfb-pronto.sh sobe o Xvfb, espera o socket aceitar
   conexão e roda o comando com DISPLAY exportado (padrão da #738). Sem as
   ferramentas do Xvfb o teste pula — ele só roda de verdade no CI Linux,
   onde o pacote xvfb está instalado; no macOS/Windows de desenvolvimento
   não há servidor para subir. No lado da base do vermelho-sem-conserto o
   wrapper some da árvore e a primeira asserção falha, como deve ser: é o
   arquivo novo de produção que o teste novo cobra. */
const DESK = path.resolve(import.meta.dirname, '..');
const WRAPPER = path.join(DESK, 'scripts', 'xvfb-pronto.sh');
const temFerramentas = ['Xvfb', 'xauth', 'mcookie', 'python3'].every(
  (ferramenta) => spawnSync('sh', ['-c', `command -v ${ferramenta}`]).status === 0,
);
const PULAR =
  process.platform === 'win32'
    ? 'Xvfb é ferramenta de CI Linux; não existe neste runner'
    : temFerramentas
      ? false
      : 'Xvfb, xauth, mcookie ou python3 não encontrados neste runner';

// Sonde: imprime o DISPLAY herdado, tenta conectar no soquete dele (5 s de
// tolerância) e sai com 3 para provar que o wrapper propaga a saída.
const SONDA = `
const net = require('node:net');
console.log('DISPLAY=' + process.env.DISPLAY);
const soquete = '/tmp/.X11-unix/X' + String(process.env.DISPLAY).slice(1);
const cliente = net.createConnection(soquete);
cliente.on('connect', () => { console.log('soquete=ok'); cliente.destroy(); process.exit(3); });
cliente.on('error', (erro) => { console.log('soquete=erro ' + erro.message); process.exit(3); });
setTimeout(() => { console.log('soquete=timeout'); process.exit(3); }, 5000);
`;

test('xvfb-pronto espera o servidor, exporta DISPLAY e propaga a saída', {skip: PULAR, timeout: 90000}, () => {
  assert.ok(fs.existsSync(WRAPPER), `wrapper não existe: ${WRAPPER}`);
  const resultado = spawnSync('sh', [WRAPPER, 'node', '-e', SONDA], {
    encoding: 'utf8',
    timeout: 60000,
    env: {...process.env, XVFB_NUMERO_DISPLAY: '93'},
  });
  assert.equal(resultado.status, 3, resultado.stderr);
  assert.match(resultado.stdout, /DISPLAY=:93/);
  assert.match(resultado.stdout, /soquete=ok/);
});
