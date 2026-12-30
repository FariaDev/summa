// @ts-check
/* Fatia notificacoes-instalador-win: o atalho que os instaladores Windows
   (NSIS/MSI) registram tem de carregar o AppUserModelID da fiel 1.5.3
   (WINDOWS_APP_ID em windows-shortcut.cjs:9), não o bundle identifier do
   porte — sem mudar o identifier (dados/updater). A prova viva roda no
   runner Windows (scripts/prova-instalador-windows.mjs); esta guarda
   reprova regressão de configuração/script em qualquer SO. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const RAIZ_TAURI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAIZ_REPO = path.resolve(RAIZ_TAURI, '..');
const SRC_TAURI = path.join(RAIZ_TAURI, 'src-tauri');
const AUMID_FIEL = 'br.com.fariadev.mesa-de-estudos';

const ler = (relativo) => fs.readFileSync(path.join(RAIZ_TAURI, relativo), 'utf8');
const lerSrc = (relativo) => fs.readFileSync(path.join(SRC_TAURI, relativo), 'utf8');
const lerConfig = () => JSON.parse(lerSrc('tauri.conf.json'));

test('identifier difere do AUMID fiel; hook NSIS, fragmento WiX e recurso apontam para arquivos reais', () => {
  const config = lerConfig();
  assert.notEqual(config.identifier, AUMID_FIEL, 'o AUMID fiel é outro: o script o grava no atalho');
  const hooks = config.bundle?.windows?.nsis?.installerHooks;
  assert.ok(hooks && fs.existsSync(path.join(SRC_TAURI, hooks)),
    `bundle.windows.nsis.installerHooks recebido: ${JSON.stringify(hooks)}; esperado caminho existente em src-tauri`);
  const fragmento = config.bundle?.windows?.wix?.fragmentPaths?.[0];
  assert.ok(fragmento && fs.existsSync(path.join(SRC_TAURI, fragmento)),
    `bundle.windows.wix.fragmentPaths recebido: ${JSON.stringify(config.bundle?.windows?.wix?.fragmentPaths)}; esperado caminho existente em src-tauri`);
  assert.ok((config.bundle?.resources || []).includes('resources/definir-aumid-atalho.ps1'),
    `bundle.resources recebido: ${JSON.stringify(config.bundle?.resources)}; esperado incluir resources/definir-aumid-atalho.ps1`);
});

test('script do recurso grava o AUMID fiel via System.AppUserModel.ID', () => {
  const script = lerSrc('resources/definir-aumid-atalho.ps1');
  assert.ok(script.includes(`'${AUMID_FIEL}'`),
    'definir-aumid-atalho.ps1 tem de gravar o WINDOWS_APP_ID da fiel');
  assert.ok(script.includes('9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3'),
    'definir-aumid-atalho.ps1 tem de usar a chave System.AppUserModel.ID (fmtid 9F4C2855)');
});

test('hook NSIS e fragmento WiX chamam o script do recurso após criar os atalhos', () => {
  const config = lerConfig();
  const hooks = lerSrc(config.bundle.windows.nsis.installerHooks);
  assert.ok(hooks.includes('NSIS_HOOK_POSTINSTALL') && hooks.includes('definir-aumid-atalho.ps1'),
    'instalador-hooks.nsh tem de rodar definir-aumid-atalho.ps1 no NSIS_HOOK_POSTINSTALL');
  const fragmento = lerSrc(config.bundle.windows.wix.fragmentPaths[0]);
  assert.ok(fragmento.includes('DefinirAumidAtalhoSumma') && fragmento.includes('definir-aumid-atalho.ps1'),
    'atalho-aumid.wxs tem de agendar a CustomAction que roda definir-aumid-atalho.ps1');
  assert.match(fragmento, /After="CreateShortcuts"/, 'antes de CreateShortcuts o MSI ainda não tem atalho para mudar');
});

test('runtime Windows garante o atalho do Iniciar com o AUMID fiel na abertura (opção A)', () => {
  const fonte = ler('src-tauri/src/notificacao.rs');
  assert.ok(fonte.includes(`pub const AUMID_FIEL: &str = "${AUMID_FIEL}"`),
    'notificacao.rs tem de definir AUMID_FIEL com o WINDOWS_APP_ID da fiel');
  assert.ok(fonte.includes('pub fn garantir_atalho_iniciar()'),
    'notificacao.rs tem de ter garantir_atalho_iniciar (equivalente ao ensureStartMenuShortcut fiel)');
  assert.ok(fonte.includes('garantir_atalho_iniciar();'),
    'instalar_foco tem de chamar garantir_atalho_iniciar na abertura');
  assert.ok(fonte.includes('caminho_atalho_iniciar') && fonte.includes('Summa.lnk'),
    'notificacao.rs tem de montar o caminho %APPDATA%\\...\\Programs\\Summa.lnk da fiel');
  // Decisão C: o runtime nunca toca atalho comum — atualizar o do MSI
  // em %ProgramData% crashou o app (0xC0000005, run 49690424096).
  assert.ok(!fonte.includes('achar_summa_lnk'),
    'notificacao.rs não pode varrer atalhos comuns (decisão C: só o do usuário)');
  assert.ok(!fonte.includes('var_os("ProgramData")'),
    'notificacao.rs não pode ler %ProgramData% (decisão C: nunca tocar atalho comum)');
});

test('prova do CI compara com o mesmo AUMID fiel e o workflow roda o passo no Windows', async () => {
  const {AUMID_FIEL: aumidDaProva} = await import('../scripts/prova-instalador-windows.mjs');
  assert.equal(aumidDaProva, AUMID_FIEL,
    `AUMID_FIEL da prova recebido: ${JSON.stringify(aumidDaProva)}; esperado ${AUMID_FIEL}`);
  const workflow = fs.readFileSync(
    path.join(RAIZ_REPO, '.github/workflows/app-instaladores.yml'), 'utf8');
  assert.ok(workflow.includes('Prova instalador Windows (atalho/AUMID + notificação)'),
    'o workflow tem de ter o passo permanente de prova do instalador');
  assert.ok(workflow.includes('scripts/prova-instalador-windows.mjs'),
    'o passo de prova do instalador tem de rodar scripts/prova-instalador-windows.mjs');
});

test('runtime não libera manualmente o buffer entregue ao PROPVARIANT do AUMID', () => {
  const fonte = ler('src-tauri/src/notificacao.rs');
  const gravarAtalho = fonte.slice(fonte.indexOf('fn gravar_atalho('), fonte.indexOf('static APP_NOTIFICACAO'));
  assert.ok(gravarAtalho.includes('loja.SetValue'), 'esperado escrever o AUMID no IPropertyStore');
  assert.ok(!gravarAtalho.includes('CoTaskMemFree'),
    'PROPVARIANT do windows-rs já libera o buffer VT_LPWSTR no Drop');
});
