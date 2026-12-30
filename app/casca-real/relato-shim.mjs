// @ts-check
/* "Relatar um problema" no host do porte: `triageReport` e `triageOpenIssue`
   da 1.5.3 (`triage-host.cjs`, `triage-report.mjs`, `triage-worker.mjs`).
   O Rust entrega os fatos da máquina (`relato.rs`); cada campo passa por
   `relato-limpeza.mjs` antes de virar texto. Nada aqui cria issue: o clique da
   pessoa abre a página do GitHub preenchida, e quem envia é ela. */
import {daListaDoRelato, linhasDoLog, modeloDoRelato, versaoDoRelato} from './relato-limpeza.mjs';
import {ENDERECO_DO_RELATO, comandoDoOpencode, enderecoDaIssue, lancadorDoOpencode, promptDoAgente} from './relato-saidas.mjs';

const TETO_DE_MATERIAS_RELATO = 30;

/**
 * @typedef {{versao: string, tauri: string, webview: string, sistema: string, sistemaVersao: string, arquitetura: string,
 *   vault: string, tutorMd: boolean, learnerMd: boolean, dadosGravaveis: boolean, temporarioGravavel: boolean,
 *   log: string, comandos: string[]}} FatosDoRust
 * @typedef {{invoke: (comando: string, args?: any) => Promise<any>, plataforma: () => string, versao: () => string,
 *   home: () => string, tutorBinario: () => string, contarPdfs: () => Promise<number[]>,
 *   gratisAoVivo: () => Promise<Array<{id: string, policy: string, policyKey: string}>>,
 *   catalogo: Record<string, string>, registrarFalha: (erro: unknown) => void}} DependenciasDoRelato
 */

/** Preferência da 1.5.3: DeepSeek Flash, MiniMax, o resto; na família, quem não guarda antes.
 * @param {Array<{id: string, policy: string, policyKey: string}>} gratis */
export function escolherGratisDoRelato(gratis) {
  const familia = (/** @type {string} */ id) => /deepseek.*flash/i.test(id) ? 0 : /minimax/i.test(id) ? 1 : 2;
  const melhor = gratis.filter((item) => /^[A-Za-z0-9._/-]+$/.test(item.id))
    .map((item, ordem) => ({...item, ordem, familia: familia(item.id), guarda: item.policy === 'zero' ? 0 : 1}))
    .sort((a, b) => a.familia - b.familia || a.guarda - b.guarda || a.ordem - b.ordem)[0];
  return melhor ? {model: `opencode/${melhor.id}`, policyKey: melhor.policyKey} : null;
}

/** As checagens do doctor que valem no porte. Só nome fixo e contagem.
 * @param {FatosDoRust} fatos @param {{instalado: boolean, versao: string}} opencode @param {number[]} pdfs */
function doctorDoRelato(fatos, opencode, pdfs) {
  const contrato = (/** @type {unknown} */ proprio) => proprio === true ? 'arquivo próprio' : 'modelo do app';
  const primeira = fatos.vault === 'nao-configurado' && !pdfs.length;
  const linhas = [
    [opencode.instalado, 'Tutor instalado', opencode.instalado ? 'OpenCode' : 'instale o OpenCode'],
    [fatos.vault === 'ok' || (primeira ? null : false), 'Vault / pasta de dados',
      fatos.vault === 'ok' ? 'existe' : fatos.vault === 'sumiu' ? 'configurado, mas não existe' : 'não configurado'],
    [true, 'Política TUTOR.md', contrato(fatos.tutorMd)],
    [true, 'Política LEARNER.md', contrato(fatos.learnerMd)],
    [pdfs.length > 0 || (primeira ? null : false), 'Matérias configuradas', `${pdfs.length} encontrada(s)`],
    ...pdfs.slice(0, TETO_DE_MATERIAS_RELATO).map((total, i) => [total > 0, `Fontes · <matéria ${i + 1}>`, `${total} PDF(s) acessível(is)`]),
    [fatos.dadosGravaveis === true, 'Persistência da Summa', fatos.dadosGravaveis === true ? 'grava' : 'não grava'],
    [fatos.temporarioGravavel === true, 'Diretório temporário', fatos.temporarioGravavel === true ? 'grava' : 'não grava'],
  ];
  const falhas = linhas.filter(([ok]) => ok === false).length;
  return [
    ...linhas.map(([ok, nome, detalhe]) => `${ok ? '✓' : ok === null ? '…' : '✗'} ${nome}: ${detalhe}`),
    '', falhas ? `${falhas} verificação(ões) precisa(m) de atenção.` : 'Setup learning pronto.',
  ];
}

/**
 * O relatório em Markdown, do jeito que a pessoa lê e que vai para a issue.
 * @param {{summa: string, fatos: FatosDoRust, opencode: {instalado: boolean, versao: string}, pdfs: number[],
 *   escolha: {engine: unknown, model: unknown} | null, catalogo: Record<string, string>}} entrada
 */
export function textoDoRelato({summa, fatos, opencode, pdfs, escolha, catalogo}) {
  const versao = (/** @type {unknown} */ valor) => versaoDoRelato(valor) || 'desconhecida';
  const log = linhasDoLog(fatos.log, {catalogo, comandos: fatos.comandos});
  const contagens = pdfs.map((total) => Number.isSafeInteger(total) && total > 0 ? total : 0);
  return [
    '## Ambiente',
    `- Summa: ${versao(summa)}`,
    `- Porte: ${versao(fatos.versao)}`,
    `- Tauri: ${versao(fatos.tauri)}`,
    `- WebView: ${versao(fatos.webview)}`,
    `- Sistema: ${daListaDoRelato(fatos.sistema, ['macOS', 'Windows', 'Linux'], 'outro')} ${versao(fatos.sistemaVersao)} (${daListaDoRelato(fatos.arquitetura, ['aarch64', 'x86_64', 'x86', 'arm'], 'outra')})`,
    '',
    '## Motores',
    `- OpenCode: ${opencode.instalado ? versaoDoRelato(opencode.versao) || 'não respondeu' : 'não instalado'}`,
    '',
    '## Motor e modelo em uso',
    escolha?.engine ? `- ${daListaDoRelato(escolha.engine, ['opencode'], 'outro')}: ${modeloDoRelato(escolha.model)}` : '- (nenhum registrado)',
    '',
    '## Doctor',
    '```',
    ...doctorDoRelato(fatos, opencode, contagens),
    '```',
    '',
    `## Últimos erros do desk.log (${log.length})`,
    '```',
    ...(log.length ? log : ['(sem erros recentes)']),
    '```',
  ].join('\n');
}

/**
 * Os dois métodos que o diálogo chama. Falha sai como `{ok: false}`, sem
 * texto: a frase da tela é do catálogo e o detalhe fica no `desk.log`.
 * @param {DependenciasDoRelato} deps
 */
export function criarRelato(deps) {
  /** O endereço do último relatório mostrado: é o único que o botão abre. */
  let mostrado = '';

  return {
    /** @param {{engine?: unknown, model?: unknown} | null} [escolha] */
    async triageReport(escolha) {
      try {
        const [fatos, detectado, pdfs, gratis] = await Promise.all([
          deps.invoke('casca_relato_fatos'),
          deps.invoke('casca_opencode_fatos').catch(() => null),
          deps.contarPdfs(),
          deps.gratisAoVivo().catch(() => []),
        ]);
        if (!fatos || typeof fatos !== 'object') throw new Error('casca_relato_fatos: resposta vazia');
        const plataforma = deps.plataforma();
        const binario = deps.tutorBinario();
        const opencode = {instalado: detectado?.encontrado === true || !!binario, versao: String(detectado?.versao || '')};
        const report = textoDoRelato({
          summa: deps.versao(), fatos, opencode, pdfs, catalogo: deps.catalogo,
          escolha: escolha?.engine ? {engine: escolha.engine, model: escolha.model} : null,
        });
        const issue = enderecoDaIssue(report, plataforma);
        mostrado = issue.url;
        return {ok: true, result: {
          report, issue,
          agentPrompt: promptDoAgente(report, versaoDoRelato(deps.versao()) || 'desconhecida'),
          opencode: comandoDoOpencode({
            instalado: opencode.instalado,
            lancador: lancadorDoOpencode(binario, deps.home(), plataforma),
            isolado: Number(versaoDoRelato(opencode.versao).split('.')[0]) >= 2,
            gratis: escolherGratisDoRelato(gratis),
          }, report, plataforma),
        }};
      } catch (erro) {
        mostrado = '';
        deps.registrarFalha(erro);
        return {ok: false};
      }
    },
    /** @param {unknown} url */
    async triageOpenIssue(url) {
      if (!mostrado || url !== mostrado) return {ok: false};
      try {
        await deps.invoke('casca_relato_abrir', {consulta: mostrado.slice(ENDERECO_DO_RELATO.length + 1)});
        return {ok: true};
      } catch (erro) {
        deps.registrarFalha(erro);
        return {ok: false};
      }
    },
  };
}
