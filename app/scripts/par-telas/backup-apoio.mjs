// @ts-check
/* Apoio das telas de Backup/Restaurar (backup-restaurar e backup-previa):
   metadados esperados da semente backupPrevia, fluxo CDP da fiel para abrir a
   aba Restaurar e disparar a prévia, e validação do despejo estrutural no
   escopo #mesa-backup-panel. A semente mora no módulo travado
   (scripts/estado-travado/nucleo.mjs); aqui só se lê o resumo dela. */
import {BACKUP_PREVIA_SNAPSHOTS, resumoSnapshotBackupPrevia} from '../estado-travado/nucleo.mjs';
import {MARCADOR_PADRAO, clicarSeletorFiel} from '../par-estrutural.mjs';
import {validarSemMarcadoresB7} from './sidechat-apoio.mjs';
import {congelarDataFiel} from './tutor-apoio.mjs';

export const OPCOES_BACKUP_PREVIA = Object.freeze({backupPrevia: true});
export const PRECISA_DESTINO_BACKUP = true;

const RESUMOS = Object.freeze(BACKUP_PREVIA_SNAPSHOTS.map((snapshot) => Object.freeze(resumoSnapshotBackupPrevia(snapshot))));
const RECENTE = RESUMOS[0];
const MATERIAL_PREVIA = RECENTE.materials[0];
/* O runtime já tem config.json e mesa-backup.json (escritos pelo config e pela
   semente): esses são substituídos; o resto (nota e matéria) é novo na prévia. */
const PRESENTES_NO_RUNTIME = new Set(['config.json', 'mesa-backup.json']);
const SUBSTITUIDOS_PREVIA = RECENTE.entries.filter((entrada) => PRESENTES_NO_RUNTIME.has(entrada.path)).length;
const NOVOS_PREVIA = RECENTE.count - SUBSTITUIDOS_PREVIA;
const TROCA_PREVIA = `${SUBSTITUIDOS_PREVIA} substituído(s) · ${NOVOS_PREVIA} novo(s)`;
const ARQUIVOS_DO_MATERIAL = RECENTE.entries.filter((entrada) => entrada.kind === 'material' && entrada.path.startsWith(`${MATERIAL_PREVIA.archiveBase}/`)).length;
const LEAD = 'Confira os arquivos e materiais antes de restaurar. A Summa preserva uma cópia do estado anterior.';

/** Mesmo formato de bytes da fiel (backup-panel.mjs:50-61). */
export function bytesDaTela(bytes) {
  const valor = Number(bytes) || 0;
  if (valor < 1024) return `${valor} B`;
  const unidades = ['KB', 'MB', 'GB', 'TB'];
  let escalado = valor / 1024;
  let indice = 0;
  while (escalado >= 1024 && indice < unidades.length - 1) {
    escalado /= 1024;
    indice += 1;
  }
  return `${escalado.toFixed(escalado >= 10 ? 0 : 1)} ${unidades[indice]}`;
}

export const SNAPSHOT_RECENTE_BACKUP = RECENTE.id;
export const ULTIMA_VERSAO_BACKUP = `${RECENTE.id} · ${bytesDaTela(RECENTE.bytes)}`;

const GIT_IDS = Object.freeze(['mesa-bkp-git', 'mesa-bkp-gitroot', 'mesa-bkp-gitremote']);
const GIT_ROTULOS = [
  {rotulo: 'rótulo "Versionar no Git"', re: /Versionar no Git/},
  {rotulo: 'campo de pasta do repositório de backup', re: /Pasta do repositório de backup/},
  {rotulo: 'botão "Enviar agora"', re: /Enviar agora/},
  {rotulo: 'remoto do Git', re: /Remoto do Git|Remoto \(opcional/},
  {rotulo: 'mapa do Git', re: /Repositório:/},
  {rotulo: 'status do Git', re: /Último envio/},
];

function textoDasLinhas(linhas) {
  return (Array.isArray(linhas) ? linhas : []).map((linha) => [
    linha?.texto, linha?.attrs?.title, linha?.attrs?.['aria-label'], linha?.attrs?.placeholder,
  ].filter((valor) => typeof valor === 'string' && valor !== '').join(' ')).join('\n');
}

/** Corte Git (18/12, Lucas): o porte remove os controles de Git do painel; a
 *  fiel 1.5.3 ainda emite o checkbox/rótulo "Versionar no Git". No porte,
 *  recusa qualquer controle de Git na aba Backup; no fiel, exige o controle
 *  da referência. */
function validarCorteGitBackup(lista, contexto, tela) {
  const lado = contexto?.lado ?? '?';
  const texto = textoDasLinhas(lista);
  const idGit = lista.find((linha) => GIT_IDS.includes(String(linha?.attrs?.id || '')));
  const achado = GIT_ROTULOS.map(({rotulo, re}) => ({rotulo, achado: re.exec(texto)})).find((item) => item.achado);
  if (lado === 'porte') {
    if (idGit) {
      throw new Error(`tela ${tela} (${lado}): recebido controle de Git #${idGit.attrs.id} no painel; esperado backup pós-corte Git sem controles de Git`);
    }
    if (achado) {
      throw new Error(`tela ${tela} (${lado}): recebido ${achado.rotulo} ${JSON.stringify(achado.achado[0])}; esperado backup pós-corte Git sem controles de Git`);
    }
    return;
  }
  if (lado === 'fiel' && (!idGit || !texto.includes('Versionar no Git'))) {
    throw new Error(`tela ${tela} (${lado}): recebido painel sem o controle "Versionar no Git" da referência 1.5.3; `
      + 'esperado o checkbox #mesa-bkp-git (o corte Git é só no porte)');
  }
}

/** Valida a aba Backup do painel (#mesa-backup-panel) pós-corte Git: campos
 *  próprios preservados (destino da semente, automático, intervalo/parado/
 *  guardar, Fazer backup agora), status "Último:" com a última versão da
 *  lista/ledger e abas Restaurar/Compartilhar presentes; recusa marcadores
 *  B.7 e, no porte, os controles de Git. */
export function validarBackupBase(linhas, contexto = {}) {
  const lista = Array.isArray(linhas) ? linhas : [];
  const lado = contexto?.lado ?? '?';
  const tela = 'backup';
  if (!lista.length) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem linhas no escopo #mesa-backup-panel; esperado painel Backup aberto na aba Backup`);
  }
  if (!lista.some((linha) => linha?.tag === 'section' && linha?.attrs?.['aria-label'] === 'Backup')) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem section aria-label "Backup"; esperado a aba Backup visível`);
  }
  const textos = lista.map((linha) => String(linha?.texto || '')).join('\n');
  for (const esperado of ['Backup e compartilhar', 'Backup local', 'Pasta de backup', 'Backup automático',
    'Escolher pasta…', 'Fazer backup agora', 'Último:', 'Cancelar', 'Salvar configurações']) {
    if (!textos.includes(esperado)) {
      throw new Error(`tela ${tela} (${lado}): recebido ${recebido({textos})}; esperado o texto ${JSON.stringify(esperado)} na aba Backup`);
    }
  }
  for (const rotulo of ['Restaurar', 'Compartilhar']) {
    if (!lista.some((linha) => linha?.tag === 'button' && String(linha?.texto || '').trim() === rotulo)) {
      throw new Error(`tela ${tela} (${lado}): recebido despejo sem o botão de aba ${JSON.stringify(rotulo)}; esperado as abas Restaurar/Compartilhar preservadas`);
    }
  }
  const dest = lista.find((linha) => linha?.attrs?.id === 'mesa-bkp-dest');
  if (!dest) {
    throw new Error(`tela ${tela} (${lado}): recebido campo #mesa-bkp-dest ausente; esperado o campo de pasta do backup visível`);
  }
  if (dest.attrs?.['aria-label'] !== 'Pasta de backup' || dest.attrs?.placeholder !== 'Nenhuma pasta escolhida') {
    throw new Error(`tela ${tela} (${lado}): recebido campo de destino ${JSON.stringify(dest.attrs ?? null)}; `
      + 'esperado aria-label "Pasta de backup" e placeholder "Nenhuma pasta escolhida"');
  }
  if (!String(dest.attrs?.value || '').replace(/\\/g, '/').endsWith('backup-destino')) {
    throw new Error(`tela ${tela} (${lado}): recebido valor ${JSON.stringify(dest.attrs?.value ?? null)} em #mesa-bkp-dest; `
      + 'esperado a pasta de destino da semente (…/backup-destino)');
  }
  const auto = lista.find((linha) => linha?.attrs?.id === 'mesa-bkp-auto');
  if (!auto || auto.tag !== 'input' || String(auto.attrs?.value ?? '') !== 'on') {
    throw new Error(`tela ${tela} (${lado}): recebido #mesa-bkp-auto ${JSON.stringify(auto ?? null)}; esperado o checkbox "Backup automático" preservado`);
  }
  for (const [id, rotulo, valor] of [
    ['mesa-bkp-intervalo', 'Intervalo em horas', '24'],
    ['mesa-bkp-parado', 'Minutos de inatividade', '30'],
    ['mesa-bkp-guardar', 'Versões guardadas', '10'],
  ]) {
    const campo = lista.find((linha) => linha?.attrs?.id === id);
    if (!campo || campo.attrs?.['aria-label'] !== rotulo || String(campo.attrs?.value ?? '') !== valor) {
      throw new Error(`tela ${tela} (${lado}): recebido #${id} ${JSON.stringify(campo?.attrs ?? null)}; `
        + `esperado o campo ${JSON.stringify(rotulo)} com valor ${JSON.stringify(valor)}`);
    }
  }
  const rodar = lista.find((linha) => linha?.tag === 'button' && String(linha?.texto || '').trim() === 'Fazer backup agora');
  if (!rodar) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem o botão "Fazer backup agora"; esperado o backup manual preservado`);
  }
  if (rodar.attrs?.title !== 'Até 10 versões antigas.') {
    throw new Error(`tela ${tela} (${lado}): recebido botão "Fazer backup agora" com title ${JSON.stringify(rodar.attrs?.title ?? null)}; `
      + 'esperado "Até 10 versões antigas."');
  }
  if (!lista.some((linha) => linha?.tag === 'strong' && String(linha?.texto || '').trim().startsWith('Último:'))) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem o status "Último:"; esperado o status do último backup`);
  }
  if (!textos.includes(ULTIMA_VERSAO_BACKUP)) {
    throw new Error(`tela ${tela} (${lado}): recebido ${recebido({textos})}; esperado a última versão ${JSON.stringify(ULTIMA_VERSAO_BACKUP)} `
      + '(lista/ledger do destino da semente preservados)');
  }
  validarCorteGitBackup(lista, contexto, tela);
  validarSemMarcadoresB7(contexto?.todas ?? lista, tela, lado);
}

function rotuloMotivoBackup(motivo) {
  if (motivo === 'manual') return 'manual';
  if (motivo === 'auto') return 'automático';
  if (motivo === 'pre-update') return 'antes de atualizar';
  if (motivo === 'import') return 'importação';
  return String(motivo || '—');
}

export function metaVersaoBackup(resumo) {
  const arquivos = resumo.count === 1 ? 'arquivo' : 'arquivos';
  return `${resumo.id} · ${rotuloMotivoBackup(resumo.reason)} · ${resumo.count} ${arquivos} · ${bytesDaTela(resumo.bytes)}`;
}

export function versoesBackupEsperadas() {
  return RESUMOS.map(metaVersaoBackup);
}

/* Abre o painel Backup pelo menu Estudar → Backup (fiel via CDP) e espera o
 *  destino carregado; reutilizado pelas abas Restaurar e Compartilhar.
 *  Congela `new Date()`/`Date.now()` da fiel no instante congelado do porte
 *  (`SUMMA_NATIVO_RELOGIO_PROVA`): `formatWhen(iso, now = new Date())`
 *  (desk/src/backup-panel.mjs:63) usa o relógio real no sufixo relativo. */
export async function abrirPainelBackupFiel(cdp) {
  await congelarDataFiel(cdp);
  await clicarSeletorFiel(cdp, '#study-menu .nav-trigger');
  await cdp.esperar('menu Estudar aberto', `document.querySelector('#study-menu')?.classList.contains('open') === true`, 5000);
  const clicou = await cdp.avaliar(`(() => {
    const b = [...document.querySelectorAll('#study-menu .nav-pop button')]
      .find((el) => (el.textContent || '').trim() === 'Backup' && !!(el.offsetWidth || el.offsetHeight));
    if (!b) return false;
    b.click();
    return true;
  })()`);
  if (!clicou) {
    throw new Error('tela backup (fiel): recebido item Backup ausente em #study-menu .nav-pop; esperado botão visível "Backup"');
  }
  await cdp.esperar('painel Backup aberto', `document.querySelector('#mesa-backup-panel')?.open === true`, 15000);
  await cdp.esperar('destino do Backup carregado', `(() => {
    const painel = document.querySelector('#mesa-backup-panel');
    const dest = painel?.querySelector('#mesa-bkp-dest');
    return !!painel && !!dest && (dest.value || '').length > 0;
  })()`, 15000);
}

export async function abrirBackupNaAbaRestaurarFiel(cdp) {
  await abrirPainelBackupFiel(cdp);
  await cdp.esperar('versões do Backup carregadas', `(() => {
    const painel = document.querySelector('#mesa-backup-panel');
    return !!painel && painel.querySelectorAll('[data-bkp-versions] li [data-bkp-act="previa"]').length === ${RESUMOS.length};
  })()`, 15000);
  await clicarSeletorFiel(cdp, '[data-bkp-nav="restaurar"]');
  await cdp.esperar('seção Restaurar com a lista de versões', `(() => {
    const sec = document.querySelector('[data-bkp-sec="restaurar"]');
    return !!sec && !sec.classList.contains('mesa-bkp-hidden')
      && sec.querySelectorAll('[data-bkp-versions] li [data-bkp-act="previa"]').length === ${RESUMOS.length};
  })()`, 10000);
}

export async function abrirBackupNaAbaCompartilharFiel(cdp) {
  await abrirPainelBackupFiel(cdp);
  await clicarSeletorFiel(cdp, '[data-bkp-nav="compartilhar"]');
  await cdp.esperar('seção Compartilhar com a matéria ativa', `(() => {
    const sec = document.querySelector('[data-bkp-sec="compartilhar"]');
    return !!sec && !sec.classList.contains('mesa-bkp-hidden')
      && !!sec.querySelector('#mesa-bkp-share-dest')
      && (sec.textContent || '').includes(${JSON.stringify(`Matéria ativa: ${MARCADOR_PADRAO}`)});
  })()`, 15000);
}

export async function abrirPreviaRestauracaoFiel(cdp) {
  await clicarSeletorFiel(cdp, '[data-bkp-versions] li [data-bkp-act="previa"]');
  await cdp.esperar('prévia da restauração aberta', `(() => {
    const caixa = document.querySelector('[data-bkp-preview]');
    return !!caixa && !caixa.classList.contains('mesa-bkp-hidden')
      && !!caixa.querySelector('[data-bkp-act="aplicar"]')
      && (caixa.textContent || '').includes('Prévia de');
  })()`, 15000);
}

function recebido(ctx) {
  return JSON.stringify(String(ctx?.textos ?? '').slice(0, 160));
}

function validarBaseBackup(linhas, contexto, tela) {
  const lista = Array.isArray(linhas) ? linhas : [];
  const lado = contexto?.lado ?? '?';
  if (!lista.length) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem linhas no escopo #mesa-backup-panel; esperado painel Backup na aba Restaurar`);
  }
  const textos = lista.map((linha) => String(linha.texto || '')).join('\n');
  if (!lista.some((linha) => linha.attrs?.['aria-label'] === 'Versões do backup')) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem a lista aria-label "Versões do backup"; esperado a lista de versões na aba Restaurar`);
  }
  for (const esperado of ['Backup e compartilhar', 'Restaurar uma versão', LEAD, 'Ver versões', 'Conferir', 'Prévia', ...versoesBackupEsperadas()]) {
    if (!textos.includes(esperado)) {
      throw new Error(`tela ${tela} (${lado}): recebido ${recebido({textos})}; esperado o texto ${JSON.stringify(esperado)} no painel #mesa-backup-panel`);
    }
  }
  return {lista, textos};
}

export function validarBackupRestaurar(linhas, contexto = {}) {
  const {lista} = validarBaseBackup(linhas, contexto, 'backup-restaurar');
  if (lista.some((linha) => linha.attrs?.['aria-label'] === 'Prévia da restauração')) {
    throw new Error(`tela backup-restaurar (${contexto?.lado ?? '?'}): recebido caixa de prévia visível; esperado só a lista de versões com a prévia oculta`);
  }
  validarSemMarcadoresB7(contexto?.todas ?? lista, 'backup-restaurar', contexto?.lado ?? '?');
}

export function validarBackupPrevia(linhas, contexto = {}) {
  const {lista, textos} = validarBaseBackup(linhas, contexto, 'backup-previa');
  const lado = contexto?.lado ?? '?';
  if (!lista.some((linha) => linha.attrs?.role === 'region' && linha.attrs?.['aria-label'] === 'Prévia da restauração')) {
    throw new Error(`tela backup-previa (${lado}): recebido despejo sem a região role="region" aria-label "Prévia da restauração"; esperado .mesa-bkp-preview aberta`);
  }
  for (const esperado of [
    'Prévia de ',
    `${RECENTE.count} arquivos · ${bytesDaTela(RECENTE.bytes)} · ${TROCA_PREVIA}`,
    'Materiais da versão (as pastas originais são preservadas):',
    MATERIAL_PREVIA.name,
    `${ARQUIVOS_DO_MATERIAL} arquivo`,
    'origem ausente',
    'Usar as cópias restauradas (a pasta original não é tocada)',
    'Detalhes', 'Restaurar agora', 'Confira a prévia antes de confirmar.',
  ]) {
    if (!textos.includes(esperado)) {
      throw new Error(`tela backup-previa (${lado}): recebido ${recebido({textos})}; esperado o texto ${JSON.stringify(esperado)} na prévia`);
    }
  }
  if (!lista.some((linha) => linha.attrs?.id === 'mesa-bkp-remap')) {
    throw new Error(`tela backup-previa (${lado}): recebido ${recebido({textos})}; esperado a caixa #mesa-bkp-remap ("Usar as cópias restauradas") na prévia`);
  }
  if (textos.includes('Restaurar também minhas configurações e matérias')) {
    throw new Error(`tela backup-previa (${lado}): recebido caixa de restaurar configurações; esperado sem configAvailable (config dentro do runtime na semente)`);
  }
  validarSemMarcadoresB7(contexto?.todas ?? lista, 'backup-previa', lado);
}

export function validarBackupCompartilhar(linhas, contexto = {}) {
  const lista = Array.isArray(linhas) ? linhas : [];
  const lado = contexto?.lado ?? '?';
  const tela = 'backup-compartilhar';
  if (!lista.length) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem linhas no escopo #mesa-backup-panel; esperado painel Backup na aba Compartilhar`);
  }
  const secao = lista.find((linha) => linha.tag === 'section' && linha.attrs?.['aria-label'] === 'Compartilhar');
  if (!secao) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem section aria-label "Compartilhar"; esperado a seção Compartilhar visível`);
  }
  const textos = lista.map((linha) => String(linha.texto || '')).join('\n');
  for (const esperado of [
    'Backup e compartilhar', 'Compartilhar matéria', `Matéria ativa: ${MARCADOR_PADRAO}`,
    'Pasta de exportação', 'Escolher pasta…', 'Incluir sessões no pacote',
    'Exportar matéria…', 'Importar arquivo…', 'Cancelar',
  ]) {
    if (!textos.includes(esperado)) {
      throw new Error(`tela ${tela} (${lado}): recebido ${recebido({textos})}; esperado o texto ${JSON.stringify(esperado)} na aba Compartilhar`);
    }
  }
  const dest = lista.find((linha) => linha.attrs?.id === 'mesa-bkp-share-dest');
  if (!dest) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem #mesa-bkp-share-dest; esperado o campo da pasta de exportação`);
  }
  if (dest.attrs?.['aria-label'] !== 'Pasta de exportação' || dest.attrs?.placeholder !== 'Nenhuma pasta escolhida') {
    throw new Error(`tela ${tela} (${lado}): recebido campo de exportação ${JSON.stringify(dest.attrs ?? null)}; esperado aria-label "Pasta de exportação" e placeholder "Nenhuma pasta escolhida"`);
  }
  if (!String(dest.attrs?.value || '').replace(/\\/g, '/').endsWith('backup-destino')) {
    throw new Error(`tela ${tela} (${lado}): recebido valor ${JSON.stringify(dest.attrs?.value ?? null)} em #mesa-bkp-share-dest; esperado a pasta de destino da semente (…/backup-destino)`);
  }
  if (!lista.some((linha) => linha.attrs?.id === 'mesa-bkp-conv')) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem #mesa-bkp-conv; esperado a caixa "Incluir sessões no pacote"`);
  }
  for (const texto of ['Exportar matéria…', 'Importar arquivo…']) {
    if (!lista.some((linha) => linha.tag === 'button' && String(linha.texto || '').trim() === texto)) {
      throw new Error(`tela ${tela} (${lado}): recebido despejo sem o botão ${JSON.stringify(texto)} na aba Compartilhar`);
    }
  }
  if (textos.includes('Prévia da importação')) {
    throw new Error(`tela ${tela} (${lado}): recebido caixa de prévia de importação visível; esperado sem pacote escolhido (prévia oculta)`);
  }
  validarSemMarcadoresB7(contexto?.todas ?? lista, tela, lado);
}
