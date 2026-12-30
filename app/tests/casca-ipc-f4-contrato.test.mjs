// F4 (A4+M1+A5 + guarda de casca_copia_config_gravar): assinaturas curadas e
// guardas dos comandos de pacote e cópia no host.
// O que o shim manda é provado pelos gestos da mesa em
// `casca-contrato-shim-ipc.test.mjs` e `casca-adocao-pacote-fiel.test.mjs`;
// aqui fica o que só se lê no Rust.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

const RAIZ = new URL('..', import.meta.url);
const ler = (relativo) => readFileSync(new URL(relativo, RAIZ), 'utf8').replace(/\r\n/g, '\n');

function assinaturaRust(fonte, comando) {
  const marca = `pub fn ${comando}(`;
  const inicio = fonte.indexOf(marca);
  assert.ok(inicio >= 0, `Rust sem comando ${comando}`);
  const fim = fonte.indexOf('{', inicio);
  assert.ok(fim > inicio, `Rust sem assinatura de ${comando}`);
  return fonte.slice(inicio, fim);
}

test('F4 contrato Rust: comandos com guarda, assinaturas curadas e EstadoPacote gerenciado', () => {
  const pacote = ler('src-tauri/src/pacote.rs');
  const copia = ler('src-tauri/src/copia.rs');
  const lib = ler('src-tauri/src/lib.rs');
  const concessoes = ler('src-tauri/src/concessoes.rs');
  const janela = ler('src-tauri/src/janela.rs');

  for (const [comando, proibidos] of [
    ['casca_pacote_preparar', ['runtime', 'materiais_dir', 'estudo_dir', 'curso_nome']],
    ['casca_pacote_importar', ['runtime', 'materiais_dir', 'estudo_dir', 'curso_nome']],
    ['casca_pacote_exportar', ['runtime', 'materiais_dir', 'estudo_dir', 'curso_nome']],
  ]) {
    const assinatura = assinaturaRust(pacote, comando);
    assert.ok(assinatura.includes('webview'), `${comando}: sem webview`);
    assert.ok(assinatura.includes('concessoes'), `${comando}: sem EstadoConcessoes`);
    assert.ok(assinatura.includes('estado'), `${comando}: sem EstadoConfig`);
    if (comando === 'casca_pacote_importar') assert.ok(assinatura.includes('estado_pacote'));
    if (comando === 'casca_pacote_exportar') assert.ok(assinatura.includes('curso_id'));
    for (const proibido of proibidos) {
      assert.ok(!assinatura.includes(`${proibido}:`), `${comando}: assinatura aceita ${proibido}`);
    }
    const inicio = pacote.indexOf(`pub fn ${comando}(`);
    const corpo = pacote.slice(inicio, pacote.indexOf('\n}', inicio));
    assert.ok(corpo.includes(`garantir_remetente(&webview, "${comando}")`), `${comando}: sem garantir_remetente`);
  }
  for (const trecho of ['EstadoPacote', 'preparar_pacote_em', 'importar_pacote_em', 'exportar_pacote_em', 'estudo_dir_do_curso']) {
    assert.ok(pacote.includes(trecho), `pacote.rs sem ${trecho}`);
  }
  assert.ok(pacote.includes('registrar_import') && pacote.includes('importId'));
  assert.ok(lib.includes('.manage(pacote::EstadoPacote::novo())'), 'lib.rs sem manage(EstadoPacote)');
  assert.ok(copia.includes('pub(crate) fn gravar_config_em'));
  assert.ok(copia.includes('pub(crate) fn pasta_backup_autorizada'));
  const assinaturaConfig = assinaturaRust(copia, 'casca_copia_config_gravar');
  assert.ok(assinaturaConfig.includes('webview') && assinaturaConfig.includes('concessoes'));
  const inicioConfig = copia.indexOf('pub fn casca_copia_config_gravar(');
  const corpoConfig = copia.slice(inicioConfig, copia.indexOf('\n}', inicioConfig));
  assert.ok(corpoConfig.includes('garantir_remetente(&webview, "casca_copia_config_gravar")'));
  assert.ok(concessoes.includes('conceder_pasta_fluxo') && concessoes.includes('conceder_pacote'));
  assert.ok(janela.includes('campo == Some("backup")') && janela.includes('campo == Some("pacote")'));
});
