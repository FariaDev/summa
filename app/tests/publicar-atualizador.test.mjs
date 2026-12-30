// @ts-check
/* Passo final do Lucas (item 15 da PARIDADE, fatia atualizador-ponta-a-
   ponta-local): a lógica pura do `npm run publicar-atualizador` —
   validação do ambiente por placeholders, overlay de produção montado na
   hora e o `latest.json` estático do plugin 2.14.1. Sem build, sem rede:
   o comando real assina e copia; aqui só o plano. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  montarLatestPublicacao,
  montarOverlayPublicacao,
  validarAmbientePublicacao,
} from '../scripts/publicar-atualizador.mjs';

test('ambiente completo passa; cada ausência vira erro nomeado com o formato esperado', () => {
  const completo = {
    endpoint: 'https://exemplo.invalid/summa-nativo/latest.json',
    destinoDir: '/tmp/destino-teste',
    chavePrivada: '/tmp/chave.key',
    pubkeyFile: '/tmp/chave.pub',
  };
  assert.deepEqual(validarAmbientePublicacao(completo), []);
  assert.match(validarAmbientePublicacao({...completo, endpoint: ''}).join('; '), /SUMMA_ATUALIZADOR_ENDPOINT/);
  assert.match(validarAmbientePublicacao({...completo, endpoint: 'http://exemplo.invalid/latest.json'}).join('; '), /https/);
  assert.match(validarAmbientePublicacao({...completo, destinoDir: ' '}).join('; '), /SUMMA_ATUALIZADOR_DESTINO_DIR/);
  assert.match(validarAmbientePublicacao({...completo, chavePrivada: ''}).join('; '), /TAURI_SIGNING_PRIVATE_KEY/);
  assert.match(validarAmbientePublicacao({...completo, pubkeyFile: ''}).join('; '), /SUMMA_ATUALIZADOR_PUBKEY_FILE/);
});

test('overlay de produção carrega endpoint e pubkey recebidos, sem flag insegura', () => {
  const overlay = montarOverlayPublicacao({
    endpoint: 'https://exemplo.invalid/summa-nativo/latest.json',
    pubkey: 'PUBKEY-DE-TESTE',
  });
  assert.deepEqual(overlay.plugins.updater.endpoints, ['https://exemplo.invalid/summa-nativo/latest.json']);
  assert.equal(overlay.plugins.updater.pubkey, 'PUBKEY-DE-TESTE');
  assert.equal(overlay.plugins.updater.dangerousInsecureTransportProtocol, undefined);
  assert.equal(overlay.bundle.createUpdaterArtifacts, true);
});

test('latest.json estático amarra versão, data, url e assinatura nos dois alvos darwin', () => {
  const latest = montarLatestPublicacao({
    versao: '0.2.0',
    notas: 'Notas de teste.',
    pubDateIso: '2026-12-15T20:00:00Z',
    urlTar: 'https://exemplo.invalid/summa-nativo/summa-nativo-tauri_0.2.0_aarch64.app.tar.gz',
    assinatura: 'ASSINATURA-DE-TESTE',
  });
  assert.equal(latest.version, '0.2.0');
  assert.equal(latest.notes, 'Notas de teste.');
  assert.equal(latest.pub_date, '2026-12-15T20:00:00Z');
  for (const alvo of ['darwin-aarch64', 'darwin-aarch64-app']) {
    assert.equal(latest.platforms[alvo].signature, 'ASSINATURA-DE-TESTE');
    assert.match(latest.platforms[alvo].url, /0\.2\.0_aarch64\.app\.tar\.gz$/);
  }
});
