// F3 (A1): contrato curado do diário da promoção no host: rótulos fechados,
// caminho derivado do estado e guarda de remetente.
// O que o shim manda é provado pelos gestos da mesa em
// `casca-contrato-shim-ipc.test.mjs`; aqui fica o que só se lê no Rust.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

const RAIZ = new URL('..', import.meta.url);
const ler = (relativo) => readFileSync(new URL(relativo, RAIZ), 'utf8').replace(/\r\n/g, '\n');

test('F3 contrato: Rust do diário só aceita rótulos fechados e deriva estado/config do host', () => {
  const fonte = ler('src-tauri/src/promocao_diario.rs');
  for (const proibido of ['dir_casca', 'ArquivoDiario']) {
    assert.ok(!fonte.includes(proibido), `promocao_diario.rs ainda contém ${proibido}`);
  }
  assert.ok(fonte.includes('fn arquivo_do_rotulo(rotulo: &str)') && fonte.includes('"desk" => Some("estado.json")')
    && fonte.includes('"config" => Some("config.json")'), 'rótulos fechados devem derivar estado.json/config.json');
  assert.ok(fonte.includes('fn backup_do_rotulo(rotulo: &str)') && fonte.includes('format!("backups/{rotulo}")'),
    'backup derivado deve ser backups/<rotulo>');
  assert.ok(fonte.includes('fn caminho_do_journal_confere') && fonte.includes('normalizar_lexico'),
    'journal deve reconferir caminho normalizado contra o derivado do host');
  for (const comando of ['casca_livre_diario_abrir', 'casca_livre_diario_marcar',
    'casca_livre_diario_restaurar', 'casca_livre_diario_concluir', 'casca_livre_diarios_listar']) {
    const pos = fonte.indexOf(`pub fn ${comando}(`);
    assert.ok(pos >= 0, `comando ${comando} ausente`);
    const fim = fonte.indexOf('\n}\n', pos);
    const corpo = fonte.slice(pos, fim);
    assert.ok(corpo.includes('garantir_remetente(&webview, comando)'), `${comando} sem guarda de remetente`);
    assert.ok(corpo.includes('casca_dir_do_estado(&estado, comando)'), `${comando} sem diretório do estado do host`);
    const assinatura = fonte.slice(pos, fonte.indexOf('{', pos));
    assert.ok(!assinatura.includes('dir_casca') && !assinatura.includes('dirCasca')
      && !assinatura.includes('caminho'), `${comando} aceita caminho livre`);
  }
});
