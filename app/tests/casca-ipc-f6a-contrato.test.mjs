// F6a (A2): contrato curado da promoção Livre no host: só token depois do
// preparo, e preparo com estado e concessões.
// O que o shim manda é provado pelos gestos da mesa em
// `casca-contrato-shim-ipc.test.mjs`; aqui fica o que só se lê no Rust.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

const RAIZ = new URL('..', import.meta.url);
const ler = (relativo) => readFileSync(new URL(relativo, RAIZ), 'utf8').replace(/\r\n/g, '\n');

/* Nenhum gesto chega a `lerPlanoPromocao` (a promoção e a recuperação não o
   usam), então a forma do `invoke` dele só se confere lendo. */
test('F6a contrato: casca_livre_promover_plano leva só o token', () => {
  assert.ok(ler('casca-real/shim-boot.mjs').includes("invoke('casca_livre_promover_plano', {token}),"));
});

test('F6a contrato: Rust aceita só token nas operações e prepara com estado/concessões', () => {
  const promocao = ler('src-tauri/src/promocao.rs');
  const alvos = ler('src-tauri/src/promocao_alvos.rs');
  const lib = ler('src-tauri/src/lib.rs');
  const assinatura = (fonte, comando) => {
    const inicio = fonte.indexOf(`pub fn ${comando}(`);
    assert.ok(inicio >= 0, `${comando} ausente`);
    const fim = fonte.indexOf('{', inicio);
    return fonte.slice(inicio, fim);
  };
  const preparar = assinatura(promocao, 'casca_livre_promover_preparar');
  for (const obrigatorio of ['estado: tauri::State', 'concessoes: tauri::State', 'webview: tauri::Webview',
    'sessao_id: String', 'parent_dir: String', 'nome_pasta_base: String', 'materiais: Vec<MaterialPlano>']) {
    assert.ok(preparar.includes(obrigatorio), `preparar sem ${obrigatorio}: ${preparar}`);
  }
  for (const proibido of ['dir_casca', 'dirCasca', 'token', 'plano']) {
    assert.ok(!preparar.includes(proibido), `preparar aceita ${proibido}: ${preparar}`);
  }
  for (const [fonte, comando] of [
    [promocao, 'casca_livre_promover_plano'],
    [promocao, 'casca_livre_promover_commit'],
    [promocao, 'casca_livre_promover_desfazer'],
    [promocao, 'casca_livre_promover_esquecer'],
    [alvos, 'casca_livre_promover_conferir'],
    [alvos, 'casca_livre_promover_devolver'],
  ]) {
    const sig = assinatura(fonte, comando);
    for (const obrigatorio of ['estado: tauri::State', 'webview: tauri::Webview', 'token: String']) {
      assert.ok(sig.includes(obrigatorio), `${comando} sem ${obrigatorio}: ${sig}`);
    }
    for (const proibido of ['dir_casca', 'dirCasca', 'plano', 'parent_dir', 'parentDir', 'sessao_id', 'staging']) {
      assert.ok(!new RegExp(`\\b${proibido}\\b`).test(sig), `${comando} aceita ${proibido}: ${sig}`);
    }
  }
  assert.equal(
    assinatura(alvos, 'casca_livre_promover_alvo').replace(/\s+/g, ' ').trim(),
    'pub fn casca_livre_promover_alvo(caminho: String) -> Result<AlvoPromocao, String>',
    'casca_livre_promover_alvo (backlog 8 BAIXOS) não muda',
  );
  for (const registro of [
    'promocao::casca_livre_promover_preparar,',
    'promocao::casca_livre_promover_plano,',
    'promocao::casca_livre_promover_commit,',
    'promocao::casca_livre_promover_desfazer,',
    'promocao::casca_livre_promover_esquecer,',
    'promocao_alvos::casca_livre_promover_conferir,',
    'promocao_alvos::casca_livre_promover_devolver,',
  ]) {
    assert.ok(lib.includes(registro), `lib.rs sem registro ${registro}`);
  }
});
