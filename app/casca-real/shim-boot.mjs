// @ts-check
const Date = globalThis.Date;
/* Shim de boot (B.1) + leitor real (B.2) + tutor fake (B.3) + Conferir (B.5): cobre o boot
   da casca, o subconjunto desk.* do leitor de PDF (readPDF, openPDF,
   pdfPageLabelsGet/Save, courseLibrary) e, só com a costura de prova do
   tutor fake ligada, o caminho connect/prompt do tutor sobre o fake local
   (transporte no Rust, tradução em tutor-fake.mjs). O resto vira stub
   nomeado e logado (nunca silêncio): toda chamada entra em window.__deskChamadasBoot e no stderr
   via registrar_log (prefixo REAL ou STUB). Config na pasta de dados
   (R16: produção `Mesa de Estudos` por default; `SUMMA_NATIVO_CASCA_DIR`
   isola nas provas — comandos casca_* no Rust); o PDF
   de partida vem da costura de prova de PDF ou --pdf na config do Rust. */
import {invoke} from '@tauri-apps/api/core';
import {TEXTOS_PEDIDO, criarPedidoIsolado} from './pedido-isolado.mjs';
import {markTutorPrompt} from './src/agents/tutor-prompt-text.mjs';
import {TEXTO_OPENCODE_AUSENTE, publicarInstrucoesTutor, admitirSessaoNoServidor, criarMetodosTutor, criarPonteDeMedicao, criarReligadorPonteTutor, criarTransporteTutor, instalarReescritaPdfjs, palpiteModoBarra, pastaDaConversa, proximoPassoRolagem, registrarMarcaDeTurno} from './apoio-shim.mjs';
import {criarTurnoPrincipal} from './turno-principal.mjs';
import {criarFilaDeLojas} from './fila-lojas.mjs';
import {atualizarConversaNaVez, gravarConversaNativa, lerConversaNativa} from './loja-conversa.mjs';
import {naFilaDaConversa} from './fila-conversa.mjs';
import {admitirSessaoDaResposta, eventoDasFerramentas, registrarMcpMesaNaPasta, sessaoDescartavelDaTinta} from './tutor-mcp-shim.mjs';
import {criarOciosidadeTutor} from './tutor-ociosidade.mjs';
import {executarFerramentaMcp, listarFerramentasMcp} from './mesa-mcp-executor.mjs';
import {identidadeHistorico} from './identidade-historico.mjs';
import {caminhoDoDescritorConversa, criarLojaDeSessoes, ehCaminhoDeConversaNativa, nomeDoCaminhoConversa, rotuloDaSessao, sessaoDoEstadoCurso, sessaoPublica, uuidDoCaminhoConversa} from './loja-sessoes.mjs';
import {observarFerramentaTutorSse} from './tutor-sse-ferramentas.mjs';
import {uuidDeterministicoDe} from './loja-tutor.mjs';
import {aplicarCorrecoesPreMonoWebKit, plataformaUsaCorrecoesWebKit} from './pre-mono-shim.mjs';
import {aplicarCorrecaoFocoEnvioWebKit} from './envio-foco-shim.mjs';
import {adotarPacote, hostAdocaoTauri} from './adocao-pacote.mjs';
import {aplicarCorrecoesModelosRolagem, medirTextoLinhasModelos} from './modelos-rolagem-shim.mjs';
import {aplicarCorrecoesMensagensRolagem} from './mensagens-rolagem-shim.mjs';
import {aplicarAjusteLarguraMensagens, medirLarguraMensagensSemRolagem} from './mensagens-largura-shim.mjs';
import {DESCRITOR_TUTOR, SESSAO_TUTOR, anotarModelos, capacidadesTutor, catalogoDoServe, compilarSelecao, converterHistoricoTutor, criarTradutorTutor, idDoFioDeMensagem, lerHistoricoVisivelTutor, mensagemTutor, rotuloDataHoraTutor, selecaoDeMudanca, textosDoAssistente, tituloSessaoServidorTutor, usoDeContexto} from './tutor-fake.mjs';
import {MSG_MODELO_ESCOLHA, MSG_MODELO_TROCADO, MSG_PROVEDOR_FALHOU, MSG_TURNO_FALHOU, cargaDeErroDoTurno, criarRecuperacaoModelo, erroDeTransporteTutor, redigirDetalheDoErro, textoLogTutorPtBr, CATALOGO_DO_LOG} from './tutor-falhas.mjs';
import {criarRelato} from './relato-shim.mjs';
import {criarLateral} from './sidechat-shim.mjs';
import {criarTutorMateria} from './tutor-materia.mjs';
import {criarCitacoesTutor} from './citacoes-tutor.mjs';
import {criarConversasLivro} from './livro-conversa.mjs';
import {aparenciaDaPagina, aplicarAparencia, atenderPedidosDaLateral, criarArbitroDeFerramentas, criarPedidosDaLateral, criarPerguntaDeOcupado, esconderForaDoPainel, ferramentaNaLateralSolta, marcarArrastoBarra, repassarAvisosDaLateral, tratarCliqueDaLateralSolta} from './lateral-solta-shim.mjs';
import {criarPassividade} from './passividade-shim.mjs';
/* B.11 fatia 19: sessões e materiais da aba Livre (espelho dos hosts
   free-* fiéis sobre o `free` do estado isolado). */
import {ID_LIVRE, payloadWorkspaceLivre} from './livre-shim.mjs';
import {criarSessoesLivres} from './livre-metodos.mjs';
import {criarMateriaisLivres} from './livre-materiais.mjs';
import {criarProdutorTutorMaterial, textoMaterialTutorEm} from './tutor-material-shim.mjs';
import {aplicarCursoDoRestauroFiel, normalizarEstadoAoGravar, normalizarEstadoCarregado, normalizarLayoutCarregado, sanitizarEstadoCurso, sanitizarEstadoFiel} from './estado-shim.mjs';
import {pdfTabId} from './src/tabs-model.mjs';
import {restoreQuadro} from './src/study/quadro/quadro-state.mjs';
import {isKnownModel, MODEL_IDS, modelId, normalizeOptions, sanitizeMemory, resolveModel, draftModel} from './src/materials/model.mjs';
import {criarConjuntoXopp} from './xopp-shim.mjs';
/* Plano de estudo da 1.5.3 (arquivo fiel copiado, intocado): o padrão
   `{tasks:[],notes:'',exams:[],examDismissedOn:''}` nasce do
   `sanitizeStudyPlan` deste módulo (`study-plan.mjs:267`), chamado pelo
   `sanitizeState`/`sanitizeCourseState` fiel (`desk-state-sanitize.cjs:86`). */
import {sanitizeStudyPlan} from './src/study/study-plan.mjs';
import {criarConcessoesLeitor} from './pdf-grants-shim.mjs';
import {CHAVE_GGB_ANTIGA, criarMetodosGgbQuadro} from './ggb-quadro.mjs';
import {criarCacheGgb} from './ggb-cache.mjs';
import {appDoRotuloConferir, assinarMenuCheckConferir, criarMetodosConferir} from './conferir-shim.mjs';
import {criarMetodosAtalhos, intencaoZoomJanela} from './atalhos-shim.mjs';
import {criarMetodosConfig, mensagemDoErroInvoke, VERSAO_SUMMA} from './config-metodos.mjs';
import {causaArg, causaTexto} from './erro-detalhe.mjs';
import {idiomaDoLocaleSistema, idiomaSalvoNormalizado, normalizarIdiomaTutor, resolverPlataforma} from './config-shim.mjs';
import {criarMetodosProvedores} from './provedores-shim.mjs';
import {criarMetodosLivros} from './livros-shim.mjs';
import {criarMetodosEstudo} from './estudo-shim.mjs';
import {criarCicloEstudo} from './estudo-ciclo.mjs';
import {criarMetodosCartaoAtividades, criarRascunhosPreviaAtividade, montarDocumentoAtividade, normalizarSpecAtividade, sha256HexTexto, traduzirErroAtividade} from './cartao-atividades-shim.mjs';
import {alturaCapturaPeca, criarMetodosPeca, erroMensagemPeca, erroPecaIdAusente, idAtividadeSeguro, larguraVerPeca, temaVerPeca, urlDocumentoMesaActivity, validarEntradasVerPeca} from './peca-shim.mjs';
import {criarLeitorPaginasPdf, renderizarPaginaPdf, textoDaPaginaPdf} from './pdfpagina-shim.mjs';
import {lerPaginaCaderno, descomprimirGzipCaderno} from './caderno-shim.mjs';
import {criarMedidorDePrevia} from './previsao-shim.mjs';
import {instalarReescritaIframesMesa, naoRepetirComandosAoSair, origemSandboxPostMessageAceita, urlMesaActivity} from './protocolo-custom.mjs';
import {criarHostPreviaMaterial} from './material-previa-shim.mjs';
/* B.11 fatia 11: impressão PNG do executor (nº 6), figura do plot (nº 8) e
   diálogo de revisão (nº 9) — três shims irmãos embutidos no bloco clássico. */
import {criarImpressora} from './impressao-shim.mjs';
import {contagensDoCorpo, montarAvisosFigura, montarCorpoFigura, montarDocumentoFigura, validarPedidoFigura} from './figura-shim.mjs';
import {criarHostRevisao, criarLojaTurnosAluno} from './revisao-shim.mjs';
/* R2 (revisão geral B.11): a biblioteca de conversas — três métodos sobre
   a loja de sessões do tutor e o índice livre (biblioteca-shim.mjs). */
import {ARQUIVO_ROTULOS, criarBiblioteca} from './biblioteca-shim.mjs';
/* Leitor legado da 1.5.3 (`conversations/`, `sidechats/`, `activities/`
   copiados para `Summa Nativo/`): host sobre `casca_legado_*` + parsers. */
import {criarLeitorLegado} from './leitor-host.mjs';
import {PREFIXO_LEGADO, ehRetomavelLegada, mesclarHistoricoRetomada, rotuloDeSessaoLegada} from './leitor-legado.mjs';
import {transcricaoImportada} from './backup-regras.mjs';
/* R7 (revisão geral B.11, #81): a confirmação do link externo do applet —
   o host do `link-confirm-host.cjs` fiel sobre os ouvintes deste boot. */
import {criarMetodosPhone} from './phone-shim.mjs';
/* R6 (revisão geral B.11): o modo mini real (mini-shim.mjs, espelho do
   canal `mini-mode` fiel sobre o comando `casca_mini_modo` do Rust). */
import {criarMiniMode} from './mini-shim.mjs';
/* R9 (revisão geral B.11): "Abrir no quadro" da peça da matéria — método do
   renderer sobre a loja de atividades e as sessões livres (quadro-abrir-shim). */
import {criarAbridorQuadro} from './quadro-abrir-shim.mjs';
/* R8 (revisão geral B.11): mídia local do histórico/conversa — `readImage`,
   `historyMediaRead` e `openImage` reais sobre os comandos `casca_midia_*`
   do Rust (midia-shim.mjs); o follow-up R8-popular liga o markerize da
   abertura (`criarMarkerizadorHistorico`) ao payload do connect/openSession. */
import {criarMarkerizadorHistorico, criarMetodosMidia} from './midia-shim.mjs';
/* R3 (revisão geral B.11): backup/share do estudo — os 15 métodos
   desk.* em backup-shim.mjs + backup-metodos-shim.mjs sobre os comandos
   Rust confinados de cópia e pacote. */
import {criarBackupShim} from './backup-shim.mjs';
/* Corte 18/12 (Lucas): "Versionar no Git" do Backup saiu do porte — o
   painel vendorizado segue emitindo os controles de Git e este corte os
   esconde/remove do DOM sem tocar `casca-real/src` nem `.mesa-git`. */
import {instalarCorteGitBackup} from './corte-git-backup.mjs';
/* B.11 Ambitus (D27/D28): a ponte do Ambitus no shim — broker do long-poll,
   rotas da tinta e da página, interruptor conferido e o ramo do Conferir;
   o achatamento #105 mora em ambitus-png.mjs. O transporte HTTP (127.0.0.1
   + ambitus-bridge.json da fiel) é a fronteira injetada `manipular`: um
   WebView não escuta porta, e o ouvinte real é o limite nomeado no
   RESULTADO-B11-AMBITUS.md (dono transferência). */
import {criarPonteAmbitus} from './ambitus-shim.mjs';
import {achatarPngSobreBrancoAmb} from './ambitus-png.mjs';
/* D29 (R12-followup): as linhas do painel "Componentes" do Sobre pelo
   produtor real (atualizador-componentes-shim.mjs + comandos casca_* de
   sobre.rs) — antes, o stub mudo `async () => ({})` deixou o painel vazio. */
import {criarComponentesAtualizador} from './atualizador-componentes-shim.mjs';
/* B.11 N36: o Alt isolado mostra/esconde a barra do menu fora do macOS (o
   shim só recorta keydown/keyup/clique; quem decide/aplica é o Rust,
   casca_menu_alt e a máquina AltMenu). */
import {instalarMenuAlt} from './menu-alt-shim.mjs';
import {pintarEstadoDaJanela, pontoDasLuzes} from './luzes-shim.mjs';
/* Abertura fiel de conversa Livre promovida (`session-library-host.cjs:62-81`)
   e de resultado da busca de estudo (`study-host.cjs:30-88`). */
import {criarAberturaPromovida, criarLeitorAlvoLateral, textoAberturaEstudo} from './abrir-promovida-estudo.mjs';
import {lerDescritoresLateraisBusca} from './loja-lateral.mjs';

/* O renderer fiel em casca-real/src monta iframes de atividade com a URL
   canônica. No Windows o WebView2 só os carrega na forma workaround do wry;
   esta adaptação reescreve só `src` de iframe mesa-* sem alterar o arquivo
   vendorizado (zero diff em casca-real/src). */
naoRepetirComandosAoSair(globalThis.window ?? globalThis);
instalarReescritaIframesMesa();

const parametros = new URLSearchParams(location.search);
/* R5 (idioma virgem): sem idioma salvo, a fiel resolve do locale do sistema
   (`fromSystem`: pt* vira pt-BR, o resto vira en; desk/main.cjs:329 usa
   `app.getLocale()`). O canal equivalente aqui é o locale da webview
   (`navigator.language`); um `?lang=` de idioma conhecido (redirect do
   `idioma_salvo` em src/main.js:34, ou harness que simula o locale como o
   `--lang` do Electron) assume esse papel de locale do sistema. */
const langParametro = parametros.get('lang');
const localeSistema = langParametro === 'en' || langParametro === 'pt-BR'
  ? langParametro
  : (typeof navigator !== 'undefined' ? navigator.language || '' : '');
let idioma = idiomaDoLocaleSistema(localeSistema);
const temaParam = parametros.get('tema');
const temaEstado = temaParam === 'escuro' ? 'dark' : temaParam === 'claro' ? 'light' : 'auto';

/** @type {string[]} */
const chamadas = [];
/** @type {Record<string, ((dado: any) => void)[]>} */
const ouvintes = {};
/* B.10: o flush ao fechar (`onSaveFlush` fiel) e o watchdog de save
   (`onDeskSaveStuck` fiel, que avisa após 3 falhas seguidas). */
const ouvintesSaveFlush = [];
let falhasSaveSeguidas = 0;
let avisoSaveStuckAtivo = false;
let fechamentoEmCurso = false;
/** As atividades seguem gravando durante o fechamento; só depois a porta delas fecha. */
let atividadesEncerradas = false;

/** @param {string} nome @param {unknown} detalhe */
function registrarChamada(nome, detalhe) {
  const linha = `STUB desk.${nome} ${detalhe === undefined ? '' : JSON.stringify(detalhe)?.slice(0, 120) ?? ''}`;
  if (!chamadas.includes(linha)) chamadas.push(linha);
  console.info(`[casca-b1] ${linha}`);
  void invoke('registrar_log', {mensagem: `SUMMA_CASCA ${linha}`}).catch(() => {});
}

/** Chamada real do B.2: mesmo destino do stub, prefixo REAL para o log separar. @param {string} nome @param {unknown} detalhe @param {number} [limite] */
function registrarReal(nome, detalhe, limite = 160) {
  const linha = `REAL desk.${nome} ${detalhe === undefined ? '' : JSON.stringify(detalhe)?.slice(0, limite) ?? ''}`;
  if (!chamadas.includes(linha)) chamadas.push(linha);
  console.info(`[casca-b2] ${linha}`);
  void invoke('registrar_log', {mensagem: `SUMMA_CASCA ${linha}`}).catch(() => {});
}

/** O `appendLog` fiel da 1.5.3 para os eventos que já existem no porte: grava
 * área, nível, frase e campos opcionais no `desk.log` do Rust, sem gate de
 * debug (a 1.5.3 grava sempre). Nunca lança e nunca derruba quem chama.
 * @param {string} area @param {string} level @param {unknown} mensagem @param {Record<string, unknown>} [campos] */
function registrarLogFiel(area, level, mensagem, campos) {
  const lista = campos && typeof campos === 'object'
    ? Object.entries(campos).map(([nome, valor]) => ({nome, valor}))
    : [];
  void invoke('casca_desk_log', {
    area, level, mensagem: String(mensagem ?? ''),
    ...(lista.length ? {campos: lista} : {}),
  }).catch(() => {});
}

/** @param {string} caminho @returns {string} */
function nomeDoPdf(caminho) {
  return caminho.split(/[/\\]/).at(-1) || caminho;
}

/** Pasta pai de um caminho de arquivo ('' quando não há pai separável). @param {string} caminho @returns {string} */
function pastaPaiDoPdf(caminho) {
  const corte = Math.max(caminho.lastIndexOf('/'), caminho.lastIndexOf('\\'));
  if (corte < 0) return '';
  const pai = caminho.slice(0, corte);
  return corte === 0 || /^(?:\\\\\?\\)?[a-z]:$/i.test(pai) ? caminho.slice(0, corte + 1) : pai;
}

/* Portão do leitor (achados 9/15/P2): a fiel compara por identidade no
   conjunto concedido (`validPdf`, boot-host.mts:247), com a chave dos
   grants em NFC (`normalizeKey`, pdf-grants.cjs) e sem tocar o disco.
   A comparação do porte é exata após NFC dos dois lados — variante
   lexical (`/iso/../iso/prova.pdf`) não entra, como na fiel; quem
   decide a identidade é a string concedida (diálogo, biblioteca
   varrida, painel restaurado), nunca o disco neste portão. Sem
   realpath aqui de propósito: canonicalizar aceitaria caminhos que a
   fiel recusa (o tutor canonicaliza na sua superfície própria). */
/** @param {unknown} bruto @returns {string} */
function chaveLeitorPdf(bruto) {
  return String(bruto || '').normalize('NFC');
}

/** @param {unknown} caminho @returns {boolean} */
function caminhoLeitorAutorizado(caminho) {
  const alvo = chaveLeitorPdf(caminho);
  if (!alvo) return false;
  const autorizados = [
    ...caminhosAutorizadosB7(),
    ...concessoesLeitor.autorizados(),
  ];
  return autorizados.some((p) => chaveLeitorPdf(p) === alvo);
}

/** @param {unknown} caminho @returns {void} */
function garantirPdfLeitor(caminho) {
  if (caminhoLeitorAutorizado(caminho)) return;
  throw new Error(idioma === 'en'
    ? 'Choose a PDF from the library or the file picker.'
    : 'Escolha um PDF pela biblioteca ou pelo seletor.');
}

/* Config da casca lida uma vez (B.2/B.3): pasta isolada, estado salvo, PDF
   de partida, o `medir` do contrato e o tutor fake. `init`/`getConfig` e as
   chamadas reais leem deste cache; sem config (teste Node), trate como vazia. */
/** @type {{dir: string, estadoJson: string | null, platform?: string, pdf: string | null, medir: boolean, tutorFake?: boolean, tutorReal?: boolean, tutorBinario?: string, tutorVersaoAntiga?: string | null, ggbPack?: boolean, ggbComando?: string | null, capturarDisponivel?: boolean, livre?: boolean} | null} */
let configCasca = null;

/** @type {number | null} */
let relogioProvaMs = null;
/* INICIO-HARNESS-PROVA */
/* Relógio congelado da prova de captura (harness-relogio): só com
   `SUMMA_NATIVO_RELOGIO_PROVA` no ambiente (o Rust responde em
   `casca_relogio_prova`, validado lá) o `agora` do estudo, o da loja de
   sessões (conversa nova), o do chat lateral, o da Livre, o dos quadros e o
   do apoio (continuação de conversa) devolvem sempre esse instante; sem a
   env, `null` e o relógio real manda — em produção a costura é inerte. As
   sondas seguem no relógio real (os waits delas dependem dele). */
{
  const valor = /** @type {any} */ (globalThis).__SUMMA_NATIVO_RELOGIO_PROVA_MS__;
  if (typeof valor === 'number' && Number.isSafeInteger(valor) && valor > 0) relogioProvaMs = valor;
}
/* FIM-HARNESS-PROVA */

/** Plataforma real do SO no formato Node/Electron (`darwin`, `win32`, `linux`). */
function plataformaAtual() {
  return resolverPlataforma(configCasca?.platform, globalThis.navigator?.platform || '');
}
/** @type {Promise<any> | null} */
let promessaConfigCasca = null;

/* Para o CSS: no Linux o papel escuro do PDF não mistura; no Windows a barra de rolagem tem setas. */
if (typeof document !== 'undefined' && ['linux', 'win32'].includes(plataformaAtual())) document.documentElement?.setAttribute?.('data-platform', plataformaAtual());

/* Ponte do contrato de medição (B.2), em apoio-shim.mjs. */
const ponteMedicao = criarPonteDeMedicao(invoke);

/** @returns {Promise<any>} config da casca (uma leitura só por sessão) */
function lerConfigCasca() {
  promessaConfigCasca ??= invoke('casca_config')
    .then((lido) => {
      configCasca = lido;
      if (lido?.medir) {
        deskReal.tempoEnabled = true;
        ponteMedicao.ligar();
      }
      return lido;
    })
    .catch(() => {
      configCasca = {dir: '', estadoJson: null, pdf: null, medir: false};
      return configCasca;
    });
  return promessaConfigCasca;
}

/** @param {string} canal */
function registrarOuvinte(canal) {
  return (/** @type {(dado: any) => void} */ fn) => {
    registrarChamada(canal, 'ouvindo (sem produtor no porte)');
    if (typeof fn === 'function') (ouvintes[canal] ??= []).push(fn);
    return () => {};
  };
}

/* Ouvinte real (B.4): guarda, devolve cancelamento que tira da lista e
   loga REAL — o GeoGebra dispara estes canais (pronto, carregando, quadro). */
/** @param {string} canal */
function registrarOuvinteReal(canal) {
  return (/** @type {(dado: any) => void} */ fn) => {
    registrarReal(canal, 'ouvindo (dispara no B.4)');
    if (typeof fn === 'function') (ouvintes[canal] ??= []).push(fn);
    return () => {
      const lista = ouvintes[canal] || [];
      const indice = lista.indexOf(fn);
      if (indice >= 0) lista.splice(indice, 1);
    };
  };
}

/** Dispara um canal aos ouvintes registrados (ninguém registrado = nada; erro de ouvinte não mata o shim). @param {string} canal @param {unknown} dado */
function dispararOuvintes(canal, dado) {
  for (const fn of [...(ouvintes[canal] || [])]) {
    try { fn(dado); } catch (erro) { console.error(`[casca-b4] ouvinte ${canal} lançou:`, erro); }
  }
}

/* R10 (revisão geral B.11): o watchdog do save principal (`deskSaveFailures`
   + `onDeskSaveStuck` fiéis, `course-state-host.cjs:100-118`) vale para toda
   escrita do porte — patch de preferência, loja de sessões e estado/limites
   do sidechat solto passam pelo MESMO contador: 3 falhas seguidas disparam
   o aviso uma vez; o sucesso seguinte zera e limpa o aviso. Como no fiel
   (`persist` não lança), quem chama nunca recebe a falha de disco. */
/** @param {string} origem nome logado da escrita @param {unknown} erro */
function registrarFalhaGravacao(origem, erro) {
  falhasSaveSeguidas += 1;
  registrarChamada(origem, `falha ${falhasSaveSeguidas} ao gravar: ${erro}`);
  atualizarAvisoSave();
}

/** O sucesso de qualquer escrita zera o contador e limpa o aviso, como o `persistDeskPayload` fiel. */
function registrarGravacaoOk() {
  falhasSaveSeguidas = 0;
  atualizarAvisoSave();
}

/* As conversas moram em outra pasta e podem falhar sozinhas: o contador delas é
   à parte, senão cada gravação do estado que dá certo apagaria o aviso. */
let falhasConversaSeguidas = 0;
/** @param {unknown} erro `null` quando gravou @param {boolean} [definitiva] ninguém vai tentar de novo */
function registrarGravacaoConversa(erro, definitiva = false) {
  if (erro) registrarChamada('gravarConversa', `falha ao gravar: ${erro}`);
  falhasConversaSeguidas = erro ? (definitiva ? 3 : falhasConversaSeguidas + 1) : 0;
  atualizarAvisoSave();
}

function atualizarAvisoSave() {
  const preso = falhasSaveSeguidas >= 3 || falhasConversaSeguidas >= 3;
  if (preso === avisoSaveStuckAtivo) return;
  avisoSaveStuckAtivo = preso;
  dispararOuvintes('onDeskSaveStuck', preso);
}

/* A janela solta do chat lateral roda este mesmo shim com uma cópia própria
   do estado. Na 1.5.3 ela é filha da página principal e há um estado só: aqui
   a principal é a única dona do `estado.json` e do cache do GeoGebra. */
const chamadoraEhLateral = (() => {
  try {
    return (/** @type {any} */ (globalThis).__TAURI_INTERNALS__?.metadata?.currentWindow?.label) === 'mesa-sidechat';
  } catch { return false; }
})();

/** O que a pessoa muda na janela solta vai à principal, que aplica e grava. @param {string} campo @param {unknown} valor */
async function mudarEstadoPelaPrincipal(campo, valor) {
  await invoke('casca_sidechat_estado', {campo, valor});
}

/** Cor de fundo e ícone da janela principal; falha de aparência não impede quem chama. */
async function aplicarAparenciaDaJanela() {
  if (chamadoraEhLateral) return;
  await invoke('casca_aparencia_janela', {
    theme: estadoEmMemoria.theme,
  }).catch(() => undefined);
}

/* Cache do GeoGebra por matéria (`<casca>/ggb/<id>.b64`), porte de
   `desk/ggb-cache.cjs` da 1.5.3: o persist fiel grava o desenho da matéria
   viva (`course-state-host.cjs:93`) e lê no boot/troca/restauro
   (`boot-host.mts:130`, `course-state-host.cjs:159-160`). A leitura e a
   escrita passam pelos comandos Rust confinados ao runtime. */
const ggbCache = criarCacheGgb({
  invoke,
  log: (linha) => registrarChamada('ggbCache', linha),
  logFiel: (linha) => registrarLogFiel('ggb', 'info', linha),
});
if (chamadoraEhLateral) ggbCache.persist = async () => {};

/** Id da matéria viva para o cache do GeoGebra; a Livre não entra. */
function idCursoDaMateriaParaCacheGgb() {
  if (estadoEmMemoria.courseId === ID_LIVRE || estadoEmMemoria.activeCourseId === ID_LIVRE) return '';
  const id = cursoAtualB7().id;
  return id && id !== ID_LIVRE ? id : '';
}

/** O `ggbCache.persist(live.courseId, live.state.ggbBase64)` do `persist()`
 *  fiel (`course-state-host.cjs:93`): a falha só loga, nunca derruba o save. */
async function persistirGgbDaMateriaAtual() {
  const id = idCursoDaMateriaParaCacheGgb();
  if (!id) return;
  await ggbCache.persist(id, typeof estadoEmMemoria.ggbBase64 === 'string' ? estadoEmMemoria.ggbBase64 : '');
}

/**
 * O `captureGgbSnapshotTarget` fiel (`course-state-host.cjs:123-139`): fixa
 * a matéria (ou sessão Livre) de origem no pedido da captura e grava nela o
 * snapshot que chegar depois da troca — no cache `ggb/<id>.b64` da origem
 * quando é matéria, ou no layout da sessão Livre de origem.
 * @returns {{chave: string, salvar: (b64: string) => Promise<boolean>}}
 */
function alvoSnapshotGgb() {
  const cursoId = String(estadoEmMemoria.courseId || estadoEmMemoria.activeCourseId || '');
  const naLivre = cursoId === ID_LIVRE;
  const sessaoLivre = naLivre ? String(estadoEmMemoria.free?.activeId || '') : '';
  return {
    chave: JSON.stringify([cursoId, sessaoLivre]),
    async salvar(/** @type {string} */ b64) {
      if (!cursoId || (naLivre && !sessaoLivre)) return false;
      const aindaNaOrigem = estadoEmMemoria.courseId === cursoId
        && String(estadoEmMemoria.activeCourseId || estadoEmMemoria.courseId || '') === cursoId
        && (!naLivre || String(estadoEmMemoria.free?.activeId || '') === sessaoLivre);
      if (aindaNaOrigem) {
        const anterior = estadoEmMemoria.ggbBase64;
        const livreAnterior = naLivre
          ? String(estadoEmMemoria.free?.sessions?.[sessaoLivre]?.ggbBase64 || '') : '';
        estadoEmMemoria = {...estadoEmMemoria, ggbBase64: b64};
        try {
          if (naLivre && livreSessoes.ativo()) {
            /* O `persist()` da fiel na Livre chama `persistFreeSession()`
               (`course-state-host.cjs:84-87`, `free-session-host.cjs:135-156`):
               regrava o registro (rascunho/caminho) e o layout da sessão ativa
               no desk, omitindo o `ggbBase64` de topo igual ao do layout
               (`deskPayload`, `course-state-host.cjs:145-146`). */
            await persistirSessaoLivre();
          } else {
            await gravarEstadoDaMesa();
          }
          return true;
        } catch {
          estadoEmMemoria = {...estadoEmMemoria, ggbBase64: anterior};
          if (naLivre) {
            livreSessoes.definirGgbDaSessao(sessaoLivre, livreAnterior);
            estadoEmMemoria = {...estadoEmMemoria, free: livreSessoes.brutoEstado()};
          }
          return false;
        }
      }
      if (!naLivre) {
        await ggbCache.persist(cursoId, b64);
        return true;
      }
      const entradaAnterior = estadoEmMemoria.free?.sessions?.[sessaoLivre];
      if (!entradaAnterior || typeof entradaAnterior !== 'object') return false;
      if (!livreSessoes.definirGgbDaSessao(sessaoLivre, b64)) return false;
      estadoEmMemoria = {...estadoEmMemoria, free: livreSessoes.brutoEstado()};
      try {
        await gravarEstadoDaMesa(false);
        return true;
      } catch {
        livreSessoes.definirGgbDaSessao(sessaoLivre, typeof entradaAnterior.ggbBase64 === 'string' ? entradaAnterior.ggbBase64 : '');
        return false;
      }
    },
  };
}

/* Com IPC nativo por fetch (connect-src 'self' ipc:), chamadas concorrentes
   não preservam FIFO automático como postMessage: gravações no mesmo arquivo
   (estado.json, pending.json, rotulos.json) entram em fila para que uma
   escrita antiga nunca ultrapasse e sobrescreva a mais recente. */
const naVezDaMesa = criarFilaDeLojas();

async function gravarEstadoDaMesa(persistirGgb = true) {
  if (chamadoraEhLateral) return undefined;
  const ggbId = persistirGgb ? idCursoDaMateriaParaCacheGgb() : '';
  const ggbValor = typeof estadoEmMemoria.ggbBase64 === 'string' ? estadoEmMemoria.ggbBase64 : '';
  const estado = estadoEmMemoria;
  const livre = estado.free;
  const copiaAtiva = estado.courseId === ID_LIVRE && livre?.sessions?.[livre.activeId]?.ggbBase64;
  const salvo = copiaAtiva && copiaAtiva === estado.ggbBase64 ? {...estado, ggbBase64: undefined} : estado;
  const estadoJson = JSON.stringify(salvo);
  return naVezDaMesa('estado.json', async () => {
    try {
      if (ggbId) await ggbCache.persist(ggbId, ggbValor);
      const resposta = await invoke('casca_gravar_estado', {estadoJson});
      avisarPreferenciasALateral();
      return resposta;
    } catch (erro) {
      /* course-state-host.cjs:110: falha de escrita do desk.json vai ao log fiel. */
      registrarLogFiel('desk', 'info', `desk.json não gravado: ${causaTexto(erro)}`);
      throw erro;
    }
  });
}

/** Persiste `estadoEmMemoria` pelo watchdog do R10; nunca lança.
 *  @param {string} origem nome logado da escrita
 *  @param {boolean} [persistirGgb] grava também o cache da matéria viva */
async function gravarEstadoComAviso(origem, persistirGgb = true) {
  try {
    await gravarEstadoDaMesa(persistirGgb);
    registrarGravacaoOk();
  } catch (erro) {
    registrarFalhaGravacao(origem, erro);
  }
}

/** Um campo solto do estado (idioma, lugar da janela lateral). Durante uma
 *  mutação da mesa a gravação espera o fim dela, como o `persist()` fiel
 *  (`course-state-host.cjs:83`): no meio de uma restauração, o estado em
 *  memória ainda é o de antes e cobriria o que acabou de voltar do backup.
 *  @param {string} origem @param {boolean} [persistirGgb] */
async function gravarMudancaAvulsa(origem, persistirGgb = true) {
  if (livreSessoes.mutacaoAtiva()) { persistirAdiadoLivre = true; return; }
  await gravarEstadoComAviso(origem, persistirGgb);
}

/* Escuta de eventos pela API oficial do Tauri (B.9, destino da DECISÃO
   B.3 nº 3): com `withGlobalTauri` ligado, `__TAURI__.event.listen` é a
   porta pública já autorizada pela capability (core:event:allow-listen).
   Sem ela (teste Node), a escuta vira stub nomeado, nunca silêncio. */
/**
 * @param {string} canal nome do evento Tauri
 * @param {(carga: any) => void} tratar chamado com o payload do evento
 * @returns {false | Promise<void>} a promessa resolve com a escuta de pé
 */
function escutarEventoTauri(canal, tratar) {
  const api = /** @type {any} */ (globalThis).__TAURI__?.event;
  if (!api || typeof api.listen !== 'function') {
    registrarChamada('escutaEvento', `STUB sem __TAURI__.event.listen: canal ${canal} nomeado até o boot no Tauri`);
    return false;
  }
  return api.listen(canal, (/** @type {any} */ evento) => tratar(evento?.payload)).then(() => {}).catch(
    (/** @type {unknown} */ erro) => registrarChamada('escutaEvento', `falha ao escutar ${canal}: ${erro}`),
  );
}

/* Rótulos do menu nativo nos dois idiomas do catálogo fiel (menu.*): o
   Rust monta os itens; os textos vêm daqui porque o catálogo mora no
   renderer e o menu precisa nascer antes dele montar. */
const ROTULOS_MENU_PT = {
  'menu.aboutApp': 'Sobre a Summa', 'menu.settingsItem': 'Configurações…',
  'menu.role.quit': 'Sair da Summa', 'menu.edit': 'Editar', 'menu.role.undo': 'Desfazer',
  'menu.role.redo': 'Refazer', 'menu.role.cut': 'Recortar', 'menu.role.copy': 'Copiar',
  'menu.role.paste': 'Colar', 'menu.role.selectAll': 'Selecionar tudo', 'chrome.study': 'Estudar',
  'menu.check': 'Conferir {app}', 'menu.checkGeogebra': 'Conferir GeoGebra',
  'menu.toggleTutor': 'Alternar tutor', 'menu.stop': 'Parar', 'menu.view': 'Visualizar',
  'menu.palette': 'Buscar…', 'menu.role.reload': 'Recarregar',
  'menu.role.togglefullscreen': 'Tela cheia', 'menu.window': 'Janela', 'menu.help': 'Ajuda',
  'menu.guide': 'Guia da Summa', 'menu.about': 'Sobre',
};
const ROTULOS_MENU_EN = {
  'menu.aboutApp': 'About Summa', 'menu.settingsItem': 'Settings…',
  'menu.role.quit': 'Quit Summa', 'menu.edit': 'Edit', 'menu.role.undo': 'Undo',
  'menu.role.redo': 'Redo', 'menu.role.cut': 'Cut', 'menu.role.copy': 'Copy',
  'menu.role.paste': 'Paste', 'menu.role.selectAll': 'Select All', 'chrome.study': 'Study',
  'menu.check': 'Check {app}', 'menu.checkGeogebra': 'Check GeoGebra',
  'menu.toggleTutor': 'Toggle tutor', 'menu.stop': 'Stop', 'menu.view': 'View',
  'menu.palette': 'Search…', 'menu.role.reload': 'Reload',
  'menu.role.togglefullscreen': 'Toggle Full Screen', 'menu.window': 'Window', 'menu.help': 'Help',
  'menu.guide': 'Summa guide', 'menu.about': 'About',
};
/** Mapa de accelerators do menu remapeado (o `menu` do último setKeymap). */
let mapaMenuAtual = null;
/** PDF solto aguardando o openDroppedPDF do painel (o drop nativo B.9). */
let pendenteSolto = null;
/** Caminhos dos arquivos sintéticos do drop nativo (R4), por nome, em
    FILA: o `attachChatPDF` da bandeja e o `openDroppedPDF` do leitor
    leem daqui quando o carimbo `caminhoTauri` não pega no File do
    WKWebView. Fila, não valor único — dois homônimos no mesmo drop
    resolvem na ordem da entrega, sem um sobrescrever o outro
    (achado 14/P2); a fiel pega o caminho do objeto File (preload). */
const pendentesChatPdf = new Map();

/** @param {string} nome @param {string} caminho @returns {void} */
function pendurarCaminhoPendente(nome, caminho) {
  const fila = pendentesChatPdf.get(nome);
  if (fila) fila.push(caminho); else pendentesChatPdf.set(nome, [caminho]);
}

/** @param {string} nome @returns {string | null} */
function tomarCaminhoPendente(nome) {
  const fila = pendentesChatPdf.get(nome);
  if (!fila?.length) return null;
  const caminho = fila.shift();
  if (!fila.length) pendentesChatPdf.delete(nome);
  return caminho;
}

/** O `failureDetail` fiel em texto plano (o erro do contar, no `attach`):
    marcas privadas fora, quebra vira espaço e o corte é 300 caracteres.
    @param {unknown} erro @returns {string} */
function detalheFalhaChatPdf(erro) {
  const texto = erro instanceof Error ? erro.message : String(erro ?? '');
  return texto.replace(/[\uE000\uE002]/g, '').replace(/\uE001/g, ' ').slice(0, 300);
}

/** O idioma resolvido da UI na casca (o salvo manda; sem ele, o de
 *  boot já resolvido do locale): a fonte dos textos que saem do shim
 *  para diálogos nativos, nos dois idiomas do catálogo. */
function idiomaResolvidoDaCasca() {
  return String(estadoEmMemoria.uiLanguage || estadoEmMemoria.language || idioma) === 'en' ? 'en' : 'pt-BR';
}

/**
 * O caminho do arquivo do `attachChatPDF`, o `getPathForFile` do preload
 * fiel: o carimbo do drop nativo, o mapa de pendentes ou o solto do
 * leitor. O File do `<input>` no WKWebView não tem caminho (no Electron o
 * webUtils resolvia), então para PDF sem caminho o equivalente é o
 * picker nativo da casca — cancelar ou não-PDF é o `err.chatpdf.notFile`
 * fiel, inteiro.
 * @param {any} arquivo o File (ou o sintético do drop) do renderer
 * @returns {Promise<string>} o caminho absoluto escolhido/solto
 */
async function caminhoDoArquivoChatPdf(arquivo) {
  const nome = typeof arquivo?.name === 'string' ? arquivo.name : '';
  const direto = arquivo?.caminhoTauri
    || (nome ? tomarCaminhoPendente(nome) : null)
    || (pendenteSolto && nome && pendenteSolto.name === nome ? pendenteSolto.path : null);
  if (typeof direto === 'string' && direto) {
    /* O arquivo carimbado é a mesma entrega da fila: consome o slot dele
       para o próximo homônimo resolver o caminho seguinte (achado 14). */
    if (arquivo?.caminhoTauri && nome) tomarCaminhoPendente(nome);
    if (pendenteSolto && pendenteSolto.name === nome) pendenteSolto = null;
    return direto;
  }
  const ehPdf = arquivo?.type === 'application/pdf' || nome.toLowerCase().endsWith('.pdf');
  if (!ehPdf) throw new Error(mensagemTutor('err.chatpdf.notFile'));
  registrarReal('attachChatPDF', `sem caminho nativo em ${nome}: picker nativo`);
  /* Sem título: o host fiel do chat não tem diálogo próprio (o caminho
     vem do File do preload) e os pickers irmãos (pdf-host.cjs:18,
     livros-host.cjs:113) abrem sem `title` — o fallback do porte segue
     o padrão do SO, como eles. */
  const escolha = await invoke('casca_escolher', {tipo: 'pdf', titulo: '', campo: 'chat'});
  const caminho = escolha?.caminho;
  if (typeof caminho !== 'string' || !caminho) {
    throw new Error(mensagemTutor('err.chatpdf.notFile'));
  }
  return caminho;
}

/* B.11 Ambitus GUI (rebase-prep): a ponte passou a existir — fonte única
   do "ligado" do rótulo do Conferir, como o `ambitusLinked()` fiel
   (`boot-host.mts`); vale o `linked()` do broker (união: forma da
   mainline, estado da fatia). */
function ambitusConferirLigado() {
  return ponteAmbitus.linked();
}

/** A flag `desk.conferir` da config real guardada (o `live.config.desk`
 *  fiel): sem guardada (legado ou antes da carga) vale o padrão ligado
 *  do `dadosIniciais`. Nunca do payload `casca_config`, que não tem desk. */
function deskConferirLigado() {
  return metodosConfig.configGuardadaAtual()?.desk?.conferir !== false;
}

/**
 * Sincroniza o menu nativo do SO (B.9): mapa remapeado, rótulos do idioma
 * da tela, flag e nome do Conferir da config. Falha vira log nomeado —
 * o menu inicial do Rust segue valendo.
 */
async function sincronizarMenuNativo() {
  /* O menu é da principal: o mapa e a escolha da lateral são cópias. */
  if (chamadoraEhLateral) return;
  try {
    await metodosConfig.carregarConfig().catch(() => null);
    /* R5: o rótulo sai da mesma resolução do `languageGet` (salvo > sistema),
       não só da variável de boot — é o `t()` único do host fiel. */
    const resolvidoMenu = await metodosConfig.metodos.languageGet().catch(() => null);
    const idiomaMenu = resolvidoMenu?.ui === 'en' || resolvidoMenu?.ui === 'pt-BR' ? resolvidoMenu.ui : idioma;
    const pedido = {
      mapa: mapaMenuAtual ?? {},
      rotulos: idiomaMenu === 'en' ? ROTULOS_MENU_EN : ROTULOS_MENU_PT,
      conferir: deskConferirLigado(),
      capturarDisponivel: configCasca?.capturarDisponivel === true,
      /* B.11 Ambitus (D27): sem escolha salva e com a ponte ligada, o
         rótulo do Conferir no menu é o do Ambitus (o `writingApp` fiel);
         forma da mainline (`appDoRotuloConferir` + ligado real). */
      conferirApp: appDoRotuloConferir(estadoEmMemoria.conferirApp?.app, ambitusConferirLigado()),
    };
    const aplicados = await invoke('casca_menu_atualizar', {pedido});
    registrarReal('menuNativo', `sincronizado accelerators=${aplicados} conferir=${pedido.conferir}`);
  } catch (erro) {
    registrarChamada('menuNativo', `falha ao sincronizar o menu nativo: ${erro}`);
  }
}

/** @param {string} nome @returns {any} */
function stubNomeado(nome) {
  return (...args) => {
    registrarChamada(nome, args[0]);
    /* Resposta vazia resolvida: o boot tolera (settings({}) etc.); quem
       precisava de valor real fica com o stub logado como prova. */
    return Promise.resolve(undefined);
  };
}

/** @returns {Record<string, unknown>} estado inicial da matéria sintética */
function estadoSintetico() {
  /* composerPins ['check'] espelha `loadedComposerPins(undefined)` do fiel
     (desk-state-sanitize.cjs): quem nunca escolheu tem o Conferir fixado. */
  return {
    pdfs: [], tabs: null, session: '', study: {}, draft: '', theme: temaEstado, accent: 'subject',
    chatWidth: 390, calcHeight: 220, referenceVisible: true, pdfSplit: 0.5,
    passivityNotice: true, webSearch: false, composerPins: ['check'], composerAlong: true,
    pdfRotations: {}, pdfPapers: null, materialFolders: {}, conferirApp: null, conferirGlobal: false,
    uiLanguage: '', tutorLanguage: 'follow', modelRecents: {}, modelFavorites: {},
    modelDefault: {}, modelLast: {}, sidechatDetached: false, sidechatAlwaysOnTop: false,
    miniAlwaysOnTop: true, inkReading: false, opencodeModel: '', opencodePaidOk: false,
    pdfModels: {}, quadro: null, free: {}, viewLayout: null, layoutPresets: null,
    ggbBase64: '', a11y: null, readingSize: 'normal', readingWidth: 'normal', codeSize: 'normal',
    pdfDark: 'invert', studyPlan: sanitizeStudyPlan(undefined), releaseNotesSeen: '', bookmarksVisible: true,
    /* B.11 fatia 19: a matéria corrente (o `courseId` do desk.json fiel e o
       `activeCourseId` que o ramo de config lê); `mesa-free` é a Livre. */
    courseId: 'curso-b1', activeCourseId: 'curso-b1',
  };
}

/**
 * Formato do `initialData()` da Summa (course-state-host.cjs) com o curso
 * sintético. B.2: com PDF de partida, `library`/`preferred` apontam para ele
 * (o `loadCourse` do renderer abre o painel 0 por `preferred[0]`), e o
 * `state.pdfs[0]` é semeado quando o salvo não tem material — página 1,
 * como uma matéria recém-aberta na 1.5.3. B.3: com o tutor fake ligado, o
 * binário anunciado é o do fake (o `engineReady` do boot liga sozinho) e a
 * sessão é o descritor local; desligado, nada muda em relação à B.1/B.2.
 * @param {Record<string, unknown> | null} estadoSalvo
 * @param {string | null} pdfPartida
 * @param {{ligado: boolean, binario: string}} [fatosTutor] tutor fake da config do Rust
 */
/* O plano semeado da prova B.7 saiu (opencode-catalogo): a fiel nasce com o
   plano vazio e o gatilho mostra só "Plano", sem "· agora: …". Plano salvo
   com tarefas continua vindo do estado. */

async function dadosIniciais(estadoSalvo, pdfPartida = null, fatosTutor = {ligado: false, binario: '', versaoAntiga: ''}) {
  const curso = {kind: 'course', id: 'curso-b1', name: 'Estudo (B.1)', path: '', color: '#graphite'};
  const config = {
    vaultPath: '', courses: [curso],
    desk: {
      title: 'Summa', calculator: true, conferir: true, refsToggle: true,
      endDay: true, studyContext: true,
      panels: [{label: 'Enunciado'}, {label: 'Formulário & apoio', toggle: 'Formulário'}],
    },
    platform: plataformaAtual(),
  };
  const estado = estadoSalvo ?? estadoSintetico();
  estado.studyPlan = sanitizeStudyPlan(estado.studyPlan);
  /* B.11 fatia 13 (ESTADO-CRU): o layout sai normalizado como no
     `deskLayout` fiel, mesmo com o salvo fora de faixa/tipo. */
  Object.assign(estado, normalizarLayoutCarregado(estado));
  /* B.11 fatia 19: na Livre o estado já vem hidratado da sessão livre —
     o PDF de partida da matéria não semeia leitor nenhum aqui. */
  const emLivre19 = estado.courseId === ID_LIVRE;
  const pdfsSalvos = /** @type {any[]} */ (Array.isArray(estado.pdfs) ? estado.pdfs : []);
  if (pdfPartida && !emLivre19 && !pdfsSalvos[0]?.path) {
    estado.pdfs = [
      {path: pdfPartida, page: 1, zoom: 1, rotation: 0, scrollX: 0, scrollY: 0, invert: false, minimized: false},
      ...pdfsSalvos.slice(1),
    ];
  }
  const tutor = fatosTutor.ligado;
  /* Sem bridge/controlsSnapshot no init a fiel usa `opencodeCaps()`
     (`service.cjs:28`, `agentcaps.core.js:14-21`): nada de modelSelection. */
  const capsTutor = tutor ? capacidadesTutor(false, false) : null;
  const nomeAbaLivre = idioma === 'en' ? 'Free' : 'Livre';
  const dadosIniciais19 = {
    library: pdfPartida ? [{name: nomeDoPdf(pdfPartida), path: pdfPartida, folder: ''}] : [],
    state: estado,
    /* `allCourses` fiel: a Livre encabeça sempre (ver config-metodos). */
    course: curso.name, courseId: curso.id, courses: [{kind: 'free', id: ID_LIVRE, name: nomeAbaLivre, path: ''}, curso],
    workspace: {kind: 'course', id: curso.id},
    pdfDraft: null, pdfModel: ultimoModeloPdf(estado),
    session: tutor ? DESCRITOR_TUTOR : '',
    sessions: tutor ? [sessaoDoTutor()] : [],
    engine: 'opencode',
    caps: capsTutor,
    capabilities: capsTutor,
    conversationStatus: tutor ? {uncertain: false, invalid: false} : null,
    detectedOpenCode: tutor && !fatosTutor.versaoAntiga ? fatosTutor.binario : '',
    detectedOpenCodeOldVersion: fatosTutor.versaoAntiga || '', visibleEngines: ['opencode'],
    messages: [], cards: [], pending: null, resume: null, bookmarks: [], review: [],
    config, preferred: pdfPartida ? [pdfPartida, null] : [null, null], needsSetup: false,
    // B.11 Ambitus (D27): a captura de janela existe no macOS pelo mundo
    // Rust (o helper visual-check da 1.5.3) e a ponte Ambitus entra pelo
    // `linked()` do broker — a mesma soma da fiel (`windowCap || linked`,
    // boot-host.mts:239,244), independente do tutor ligado/desligado.
    captureAvailable: configCasca?.capturarDisponivel === true || ponteAmbitus.linked(),
    windowCaptureAvailable: configCasca?.capturarDisponivel === true,
    ambitusLinked: ponteAmbitus.linked(),
    /* O payload `language` fiel também no ramo legado do boot: a UI de
       boot e o tutor GUARDADO do estado (`follow` incluso), com
       `chosen` quando há uma UI salva (language-host.cjs:43,49). */
    platform: plataformaAtual(), language: {ui: idioma, tutor: normalizarIdiomaTutor(estado.tutorLanguage), chosen: idiomaSalvoNormalizado(estado.uiLanguage) !== ''},
    deskVersion: `${VERSAO_SUMMA} (casca B.1)`, releaseVersion: VERSAO_SUMMA, usesSystemNode: false, /* D29/#148: bundle sem Node do sistema */
  };
  /* B.11 fatia 19: com a aba Livre ativa, o initialData vira o do host
     fiel — a Livre encabeça as matérias (`allCourses`), o workspace é o
     payload da sessão, a biblioteca é a dos materiais e as conversas são
     o índice livre. Preferido/resume/bookmarks/pfdDraft vazios, como lá. */
  if (emLivre19) {
    const payloadLivre = await payloadLivreComMateriaisDisponiveis(livreSessoes.payloadAtivo(quadroOpenDaSessaoAtiva()));
    const registroLivre = livreSessoes.ativo();
    dadosIniciais19.courses = [{kind: 'free', id: ID_LIVRE, name: nomeAbaLivre, path: ''}, curso];
    dadosIniciais19.course = nomeAbaLivre;
    dadosIniciais19.courseId = ID_LIVRE;
    dadosIniciais19.workspace = payloadLivre;
    dadosIniciais19.library = (payloadLivre.materials || []).map((/** @type {any} */ material) => ({
      name: material.name, path: material.path, folder: '',
    }));
    dadosIniciais19.preferred = [null, null];
    dadosIniciais19.resume = null;
    dadosIniciais19.bookmarks = [];
    dadosIniciais19.pdfDraft = null;
    dadosIniciais19.sessions = livreSessoes.indice();
    dadosIniciais19.session = registroLivre?.nativePath || '';
  } else {
    dadosIniciais19.pdfDraft = rascunhoCursoAtual(estado, {courseId: String(estado.courseId || ''), session: String(dadosIniciais19.session || '')});
  }
  return dadosIniciais19;
}

/** @type {Record<string, unknown>} */
let estadoEmMemoria = estadoSintetico();

/* Dono da lista e da corrente da conversa principal: descritores em
   `conversations/opencode-<uuid>.json` + `session`/`courseStates` do estado
   (equivalente ao `desk.json`), como a fiel 1.5.3. */
const sessoes = criarLojaDeSessoes({
  invoke, soLeitura: chamadoraEhLateral,
  dirCasca: () => String(configCasca?.dir || ''),
  lerEstado: () => estadoEmMemoria,
  aplicarEstado: (patch) => { estadoEmMemoria = {...estadoEmMemoria, ...patch}; },
  gravarEstado: async (origem = 'sessao') => { await gravarEstadoComAviso(origem); },
  cursoAtual: () => String(cursoAtualB7().id || ''),
  agora: () => relogioProvaMs ?? Date.now(),
  registrarChamada, registrarReal,
});

/* ---- Tutor: fiação desk.* sobre o transporte do Rust ---- */

/** @returns {boolean} há um tutor disponível nesta sessão (config do Rust) */
function tutorLigado() {
  return configCasca?.tutorReal === true || configCasca?.tutorFake === true;
}

/** @returns {{ligado: boolean, binario: string, versaoAntiga: string}} fatos do tutor para o init */
function fatosDoTutor() {
  return {ligado: tutorLigado(), binario: String(configCasca?.tutorBinario || ''),
    versaoAntiga: configCasca?.tutorVersaoAntiga || ''};
}

/** Relê o programa do tutor: quem instala o OpenCode com o app aberto não precisa reabrir. */
async function redetectarTutor() {
  if (configCasca?.tutorFake) return;
  const lido = await invoke('casca_config').catch(() => null);
  if (!lido || !configCasca) return;
  const mudouBinario = lido.tutorBinario !== configCasca.tutorBinario;
  Object.assign(configCasca, lido);
  /* Fiel `main.cjs:434`: `toolHost.relink` não tem chamador real na 1.5.3
     (só fixtures/testes); salvar a config já loga `configuração salva`
     (`boot-ipc-host.mts:153`). O religamento do porte mantém o efeito, sem
     linha própria no desk.log. */
  if (mudouBinario) await relinkTutorPonte('relink das ferramentas do tutor', {silencioso: true});
}

/* Ocupação do tutor compartilhada entre `apoio-shim` (envio/health) e
   `settings` (`_busy` fiel de `service.cjs:280`: envios, `_configuring`,
   turno aberto e compactação manual armada). */
const estadoEnviosTutor = {emCurso: 0};
let configuracoesTutorEmCurso = 0;
/** @type {Set<string>} conversas com entrega incerta (ponte/`live.bridge.uncertain` fiel) */
const conversasComEntregaIncertaTutor = new Set();
/** @type {Set<string>} diálogos pendentes do tutor principal (`pendingDialogs` fiel de `tutor-bridge-host.cjs:23,70,80-86,121,152`) */
const dialogosPendentesTutor = new Set();

/** @returns {string} caminho da conversa corrente (chave da loja/descritor) */
function caminhoConversaAtualTutor() {
  return String(sessaoAtualVar.path || DESCRITOR_TUTOR);
}

/** A sessão corrente do tutor (B.8: o estado — `session`/`courseStates` +
 *  descritor em `conversations/` — manda; o valor inicial é o descritor único
 *  da B.3 até a primeira leitura). O rótulo inicial é a data/hora do host
 *  fiel ("DD/MM, HH:MM"), que o renderer mostra como "Sessão de <data, hora>"
 *  — o título de servidor `opencode.session.title` ("Summa") não é o rótulo
 *  do cabeçalho, e o marcador "(fake B.3)" do desenvolvimento não aparece. */
const inicioDaSessaoTutor = relogioProvaMs ?? Date.now();
let sessaoAtualVar = {
  id: SESSAO_TUTOR, nativeSessionId: SESSAO_TUTOR, path: DESCRITOR_TUTOR,
  label: rotuloDataHoraTutor(new Date(inicioDaSessaoTutor)),
  engine: 'opencode', preview: '', started: inicioDaSessaoTutor,
  file: DESCRITOR_TUTOR, at: inicioDaSessaoTutor,
  origin: 'mesa', model: '',
};

/** Geração do escopo de revisão (B14): avança a cada troca de sessão. */
let geracaoRevisao = 0;
/** Geração do escopo de atividade (`live.activityGeneration` fiel,
    `desk/main.cjs:104`; avança no `stopBridge`, `tutor-bridge-host.cjs:110`). */
let geracaoAtividade = 1;

/** O `activityHost.invalidate()` fiel (`desk/activity-host.cjs:53,215`):
    limpa escopo/scopeRef; os pontos de parada da ponte ainda avançam a geração
    (`desk/main.cjs:450` só invalida; `tutor-bridge-host.cjs:109-110,141`). */
function invalidarEscopoAtividade(avancarGeracao = true) {
  if (cartaoB7) cartaoB7.invalidarEscopoAtividade?.();
  if (avancarGeracao) geracaoAtividade += 1;
}

/* Loja em memória das falas do aluno (B16): o prompt principal guarda cada
   turno aceito (apoio-shim) e o host de revisão lê daqui, sem rede — o
   espelho do `student-turn.mts` fiel, cuja leitura não tem modo de falha. */
const lojaTurnosAluno = criarLojaTurnosAluno();

/** @param {any} descritor o descritor público vindo da loja de sessões */
function trocarSessaoAtual(descritor) {
  if (descritor && typeof descritor.id === 'string' && descritor.id) {
    const sessaoAnterior = sessaoAtualVar.id;
    if (sessaoAnterior !== descritor.id) {
      tradutorTutor.deixarConversa();
      /* O modelo é de cada conversa: a próxima leitura traz o dela. A de antes do
         primeiro envio ainda não tem onde guardar o seu. */
      if (sessaoAtualVar.path !== DESCRITOR_TUTOR) selecaoTutor = null;
    }
    sessaoAtualVar = {...sessaoAtualVar, ...descritor};
    if (sessaoAnterior !== sessaoAtualVar.id) dialogosPendentesTutor.clear();
    geracaoRevisao += 1;
  }
}

/** O `ses_` do servidor da sessão corrente: o `nativeSessionId` do
 *  descritor, resolvido no descritor quando a sessão veio só do caminho (Livre). */
async function idServidorSessaoAtual() {
  const atual = String(sessaoAtualVar.nativeSessionId || '');
  if (atual) return atual;
  if (sessaoAtualVar.id === SESSAO_TUTOR) return SESSAO_TUTOR;
  const registro = sessaoAtualVar.path ? await sessoes.lerRegistro(sessaoAtualVar.path) : null;
  if (registro?.nativeSessionId) {
    sessaoAtualVar = {...sessaoAtualVar, nativeSessionId: registro.nativeSessionId};
    return String(registro.nativeSessionId);
  }
  return '';
}

/** @returns {Promise<any>} o descritor público da sessão corrente */
async function sessaoAtualTutor() {
  const nativeSessionId = await idServidorSessaoAtual();
  return {...sessaoAtualVar, nativeSessionId};
}

/** A sessão local que o connect anuncia (papel da linha da lista de sessões). */
function sessaoDoTutor() {
  return {...sessaoAtualVar};
}

/** @type {{provider: string, id: string, name: string, effort: string | null} | null} */
let selecaoTutor = null;
/** Catálogo cru da última leitura (o medidor compara nele, como o host real). @type {unknown} */
let catalogoCruTutor = null;
/** Catálogo sanitizado do serve, como o `controls.catalog` da fiel: carregado
 *  uma vez no connect e trocado pelo refresh do seletor; leitura vazia não
 *  apaga o anterior (`opencode-controls.cjs`). @type {Array<Record<string, any>> | null} */
let catalogoServeTutor = null;
/** Lista ao vivo do Zen (`opencode.ai/inference/v1/models`, o `refreshLive`
 *  fiel de opencode-host.cjs): ids conferidos uma vez por boot; `null` sem
 *  conferência faz o aviso "pode ter saído do plano gratuito" não existir.
 *  @type {Set<string> | null} */
let idsZenAoVivoTutor = null;
/** @type {Promise<Set<string> | null> | null} */
let promessaZenAoVivoTutor = null;

/** Confere a lista pública do Zen uma vez; falha vira `null` sem lançar. */
function atualizarZenAoVivoTutor() {
  if (!promessaZenAoVivoTutor) {
    promessaZenAoVivoTutor = invoke('casca_zen_ao_vivo')
      .then((ids) => {
        const lista = Array.isArray(ids) ? ids.filter((/** @type {unknown} */ id) => typeof id === 'string' && id !== '') : [];
        idsZenAoVivoTutor = lista.length ? new Set(lista) : null;
        return idsZenAoVivoTutor;
      })
      .catch(() => null)
      .finally(() => { promessaZenAoVivoTutor = null; });
  }
  return promessaZenAoVivoTutor;
}

/** Espera a conferência em andamento por no máximo `ms` (o `liveReady` fiel). @param {number} [ms] */
async function esperarZenAoVivoTutor(ms = 1500) {
  if (!promessaZenAoVivoTutor) return;
  await Promise.race([promessaZenAoVivoTutor, new Promise((resolve) => setTimeout(resolve, ms))]);
}
/** @type {Set<string>} tipos SSE ignorados pelo tradutor (log nomeado uma vez) */
const tiposSseIgnorados = new Set();
/** Ciclo do turno principal no sidecar `.turn`/descritor (aceite, entrega, conclusão). */
const turnoPrincipal = criarTurnoPrincipal({invoke, aoGravar: registrarGravacaoConversa});

/** @param {Record<string, unknown>} evento o evento Pi já traduzido */
function emitirParaOuvintes(evento) {
  /* `tutor-bridge-host.cjs:70,79,80-86` fiel: `desk_warn` vai ao desk.log em
     `rpc` nível `warn` com a mensagem já traduzida pelo logText (pt-BR);
     `agent_request_cancelled` tira o
     pedido e `extension_ui_request` de select/confirm/input/editor/question
     entra em `pendingDialogs` (teto 32, despeja o mais antigo). O OpenCode
     auto-recusa permissão no adaptador (`opencode-adapter.cjs:292,301-310`)
     e nunca emite `extension_ui_request`: o conjunto fica vazio. */
  if (evento.type === 'desk_warn') {
    try { registrarLogFiel('rpc', 'warn', textoLogTutorPtBr(evento.message)); } catch { /* o log não pode falhar o tratador de eventos */ }
  }
  if (evento.type === 'agent_request_cancelled') dialogosPendentesTutor.delete(/** @type {string} */ (evento.id));
  if (evento.type === 'extension_ui_request'
    && ['select', 'confirm', 'input', 'editor', 'question'].includes(/** @type {string} */ (evento.method))
    && typeof evento.id === 'string') {
    dialogosPendentesTutor.add(evento.id);
    if (dialogosPendentesTutor.size > 32) {
      const despejado = dialogosPendentesTutor.values().next().value;
      dialogosPendentesTutor.delete(/** @type {string} */ (despejado));
      /* A fiel ainda chama `b.respond({id:despejado,cancelled:true})` dentro de
         try/catch (`tutor-bridge-host.cjs:82-85`); no OpenCode o adaptador não
         tem `respond`, então não há efeito observável além de tirar do conjunto. */
    }
  }
  const marcaTurno = registrarMarcaDeTurno(invoke, sessaoAtualVar.id, evento);
  if (marcaTurno) void marcaTurno.catch((erro) => registrarChamada('turnoMarca', `${sessaoAtualVar.id}: ${erro}`));
  const turnoGravado = turnoPrincipal.aoEvento(evento);
  if (evento.type === 'message_end') conferirCitacoesDaMensagem(evento);
  if (turnoGravado) void turnoGravado.catch((erro) => registrarChamada('turnoPrincipal', `${sessaoAtualVar.id}: ${erro}`));
  for (const fn of ouvintes.onEvent || []) {
    try { fn(evento); } catch { /* ouvinte do renderer não derruba o turno */ }
  }
  if (evento.type === 'agent_settled' && evento.uncertain === true) {
    void marcarConversaIncertaTutor();
  }
  if (evento.type === 'agent_start' || evento.type === 'agent_settled') {
    registrarReal('eventoTutor', `${evento.type} runId=${String(evento.runId || '')}`);
  }
}

/* Recusa de modelo no turno (#528/#551): a escolha salva cai no padrão do
   servidor e a conversa recebe a marca com a frase curta — o mesmo caminho
   do `recoverModelChoice` fiel, com as épocas/guardas de corrida em
   `criarRecuperacaoModelo` (`opencode-adapter-controls.mts`). */
const recuperacaoModeloTutor = criarRecuperacaoModelo({
  lerSelecao: () => (selecaoTutor?.provider
    ? {model: `${selecaoTutor.provider}/${selecaoTutor.id}`, effort: selecaoTutor.effort || null, name: selecaoTutor.name}
    : null),
  buscarPadrao: async () => {
    const resposta = await tutorHttp('GET', '/api/model/default', undefined, 15000).catch(() => null);
    const dado = resposta?.status === 200 && resposta.payload?.data && typeof resposta.payload.data === 'object'
      ? resposta.payload.data : null;
    const providerID = dado && typeof dado.providerID === 'string' ? dado.providerID : '';
    const id = dado && typeof dado.id === 'string' ? dado.id : '';
    if (!providerID || !id) return null;
    return {model: `${providerID}/${id}`, effort: null, name: typeof dado.name === 'string' && dado.name ? dado.name : id};
  },
  aplicarNaSessao: async (modelo) => {
    const corte = modelo.indexOf('/');
    const ref = {providerID: modelo.slice(0, corte), id: modelo.slice(corte + 1)};
    /* O `ses_` do servidor, não o UUID local do descritor: desde 7907f561 o
       `id` da sessão corrente é o UUID do descritor e o servidor só conhece o
       `nativeSessionId` — POST no UUID dava 404 e a recuperação revertia para
       "escolha outro". O fiel posta na rota do adaptador da sessão do servidor
       (`switchModel` → `adapter.route('/model')`,
       `opencode-adapter-controls.mts:178-181`; rota do `ses_` em
       `opencode-tutor-host.cjs:146-152`). */
    const serverId = await idServidorSessaoAtual();
    if (!serverId) return false;
    const troca = await tutorHttp('POST', `/api/session/${encodeURIComponent(serverId)}/model`, {model: ref}).catch(() => null);
    return !!troca && troca.status >= 200 && troca.status < 300;
  },
  definirSelecao: async (selecao) => {
    if (!selecao?.model) { await definirSelecaoTutor(null); return; }
    const corte = selecao.model.indexOf('/');
    await definirSelecaoTutor({
      provider: selecao.model.slice(0, corte), id: selecao.model.slice(corte + 1),
      name: selecao.name || selecao.model.slice(corte + 1), effort: selecao.effort || null,
    });
  },
  avisar: ({turnKey, aplicado}) => {
    const atual = selecaoTutor;
    emitirParaOuvintes({
      type: 'desk_warn',
      conversationId: String(sessaoAtualVar.path || DESCRITOR_TUTOR),
      runId: String(turnKey || ''),
      code: 'OPENCODE_MODEL_UNAVAILABLE',
      message: aplicado ? MSG_MODELO_TROCADO : MSG_MODELO_ESCOLHA,
      turnId: String(turnKey || ''),
      turnKey: String(turnKey || ''),
      applied: aplicado,
      model: atual ? {provider: atual.provider, id: atual.id, name: atual.name} : null,
      thinkingLevel: atual?.effort || 'default',
      selection: atual ? {model: `${atual.provider}/${atual.id}`, effort: atual.effort || null} : null,
    });
  },
  /* opencode-tutor-host.cjs:107: o funil `log(area,line)` da fiel grava
     `opencode/info` no desk.log; o diagnóstico `registrarReal` segue só com
     o debug de prova ligado. */
  logar: (linha) => { registrarReal('opencode', linha, 440); registrarLogFiel('opencode', 'info', linha); },
});

const tradutorTutor = criarTradutorTutor({
  emitir: emitirParaOuvintes,
  conversationId: () => String(sessaoAtualVar.path || DESCRITOR_TUTOR),
  agora: () => relogioProvaMs ?? Date.now(),
  aoIgnorar: (tipo) => {
    if (tiposSseIgnorados.has(tipo)) return;
    tiposSseIgnorados.add(tipo);
    registrarChamada('sseIgnorado', `quadro ${tipo} fora do subconjunto B.3`);
  },
  /* A recusa automática da permissão (1.5.3): `decision: 'reject'` e, só no
     400, o `reply: 'reject'` de reserva — o `refusePermission` do adaptador
     real (`opencode-adapter.cjs:301-310`, em especial :308). */
  aoRecusarPermissao: (id, dados) => {
    void (async () => {
      const serverId = typeof dados?.sessionID === 'string' && dados.sessionID
        ? dados.sessionID : await idServidorSessaoAtual();
      if (!serverId) return;
      const resposta = await tutorHttp('POST', `/api/session/${encodeURIComponent(serverId)}/permission/${encodeURIComponent(id)}/reply`, {decision: 'reject'});
      if (resposta?.status === 400) {
        await tutorHttp('POST', `/api/session/${encodeURIComponent(serverId)}/permission/${encodeURIComponent(id)}/reply`, {reply: 'reject'});
      }
    })().catch(() => {});
  },
  /* Recusa de modelo no turno (#528/#551): a escolha salva cai no padrão do
     servidor e a conversa recebe a marca com a frase curta — o mesmo caminho
     do `recoverModelChoice` fiel. */
  aoRecusarModelo: (info) => { void recuperacaoModeloTutor.recuperar(info); },
  aoAbrirTurno: (turno) => { recuperacaoModeloTutor.abrirTurno(turno); },
  /* opencode-tutor-host.cjs:107: o funil `log(area,line)` da fiel grava
     `opencode/info` no desk.log; o diagnóstico `registrarReal` segue só com
     o debug de prova ligado. */
  aoRegistrarLog: (linha) => { registrarReal('opencode', linha, 440); registrarLogFiel('opencode', 'info', linha); },
});

/* B.11 fatia 5: o lateral e a passividade são montados depois do transporte
   (o roteador do SSE lê a referência tardia). */
let lateral = null;
/** @type {ReturnType<typeof criarConversasLivro> | null} */
let conversasLivro = null;
let sessaoCartaoForcada = null;

/* Transporte SSE (B.3) em apoio-shim.mjs: sobe o fake e escuta os quadros.
   A casca embrulha o `garantirTutor` para saber se a ponte já subiu
   alguma vez — é o `bridge` do religamento fiel: sem ponte, o relink
   devolve `{relinked: false}` sem derrubar nada. */
const transporteTutor = criarTransporteTutor({
  invoke, tradutorTutor, registrarChamada, registrarReal,
  aoPedidoMesa: (pedido) => {
    if (!chamadoraEhLateral) { arbitroDeFerramentas.receber(pedido); return; }
    void ferramentaNaLateralSolta(pedido, {
      pedir: pedirAPrincipal, minha: ({conversa}) => !!lateral?.temConversa(conversa), executar: aoPedidoMesa, registrarChamada,
    });
  },
  aoQuadroSse: (quadro) => {
    ociosidadeTutor?.marcarAtividade();
    const tipo = String(quadro?.type || '');
    if (tipo === 'session.execution.succeeded' || tipo === 'session.execution.failed'
      || tipo === 'session.execution.interrupted' || tipo === 'session.compaction.ended'
      || tipo === 'session.text.ended') {
      versaoUsoTutor += 1;
    }
    observarChamadaAtividadeSse(quadro);
  },
  escutaEvento: escutarEventoTauri,
  rotaSse: (quadro) => pedidoIsolado.receberSse(quadro) || conversasLivro?.rotaSse(quadro)
    || (lateral ? lateral.rotaSseQuadro(quadro) : false) || quadroDeOutraConversa(quadro),
  aoSseFim: () => { lateral?.fecharSse(); conversasLivro?.fecharSse(); },
  aoEscutar: () => lateral?.ouvindoSse(),
});

/** O leitor da fiel só ouve a sessão dele (`opencode-events.cjs:64-65`); aqui
 *  o tradutor é um só, então a resposta que segue numa conversa que saiu da
 *  tela (envio incerto) não pode entrar na que está aberta.
 *  @param {any} quadro */
function quadroDeOutraConversa(quadro) {
  const dona = String(quadro?.data?.sessionID || quadro?.data?.sessionId || quadro?.data?.session?.id || '');
  const aberta = String(sessaoAtualVar.nativeSessionId || '');
  return Boolean(dona && aberta && dona !== aberta);
}

/** A ponte do tutor já subiu nesta sessão (e não foi derrubada pelo
 *  religamento): o `bridge` do host fiel. */
let ponteTutorSubida = false;
let baseDoServe = '';
let geracaoDoServe = 0;
let versaoUsoTutor = 0;
/** @type {{chave: string, valor: any}} */
let cacheUsoTutor = {chave: '', valor: null};
let pedidosMcpEmCurso = 0;
let leiturasTintaEmCurso = 0;
/** @type {() => boolean} */
let consultarConnectEmVoo = () => false;
/** @type {() => boolean} */
let consultarOAuthAtivo = () => false;

const ociosidadeTutor = chamadoraEhLateral ? null : criarOciosidadeTutor({
  agora: () => Date.now(),
  ponteSubida: () => ponteTutorSubida,
  estaOcupadoLocal: () => tutorOcupadoAqui()
    || estadoEnviosTutor.emCurso > 0
    || configuracoesTutorEmCurso > 0
    || consultarConnectEmVoo()
    || dialogosPendentesTutor.size > 0
    || controladoresRevisao.size > 0
    || controladoresPdf.size > 0
    || pedidosMcpEmCurso > 0
    || leiturasTintaEmCurso > 0
    || pedidoIsolado.ocupado()
    || consultarOAuthAtivo()
    || lateral?.respondendo?.() === true
    || conversasLivro?.respondendo?.() === true
    || livreSessoes.mutacaoAtiva()
    || livreSessoes.navegacaoAtiva()
    || fechamentoEmCurso,
  estaOcupadoRemoto: () => ocupadoNaSolta.perguntar(),
  gravarEstado: async () => { await gravarEstadoComAviso('tutorOcioso'); },
  pararPonteSeOciosa: async (ociosoMinMs) => {
    const res = await invoke('casca_tutor_parar', {ociosoMinMs});
    return res !== false;
  },
  aoDormir: () => {
    baseDoServe = '';
    ponteTutorSubida = false;
    tradutorTutor.fecharSse();
    lateral?.reiniciarPonte();
    conversasLivro?.reiniciarPonte();
    if (estadoEmMemoria.sidechatDetached === true) avisarLateralSolta('tutorReligado', {});
  },
  registrarReal,
});

/** Sobe a ponte marcando-a como subida (o embrulho acima). */
async function garantirTutor() {
  await ociosidadeTutor?.aguardarDesligamento();
  const base = await transporteTutor.garantirTutor();
  if (base !== baseDoServe) {
    baseDoServe = base;
    geracaoDoServe += 1;
    versaoUsoTutor += 1;
  }
  ponteTutorSubida = true;
  ociosidadeTutor?.aoSubir();
}

/* O religamento real da ponte ociosa (criarReligadorPonteTutor em
   apoio-shim.mjs): ocupado = turno ou compactação manual armada no tradutor
   principal; a parada é o comando Rust que mata o fake e o fluxo SSE,
   e o tradutor fecha o lado dele — a próxima conexão do renderer sobe
   tudo de novo pelo `garantirTutor` embrulhado. */
const tutorOcupadoAqui = () => tradutorTutor.ocupado() || tradutorTutor.compactando()
  || lateral?.tradutorOcupado() === true || conversasLivro?.tradutorOcupado() === true;
/** Ocupado aqui ou na conversa à parte solta; a de cá é relida, porque a pergunta à outra janela demora. */
const tutorOcupadoNasDuas = async () => tutorOcupadoAqui() || await ocupadoNaSolta.perguntar() || tutorOcupadoAqui();
const relinkTutorPonteBase = criarReligadorPonteTutor({
  ponteSubida: () => ponteTutorSubida,
  tutorOcupado: tutorOcupadoNasDuas,
  invalidarConnect: (/** @type {string} */ motivo, /** @type {{silencioso?: boolean}} */ opcoes) => invalidarConnectTutor?.(motivo, opcoes),
  gravarEstado: async () => { await gravarEstadoComAviso('relinkTutor'); },
  pararPonte: async () => {
    ociosidadeTutor?.aoPararManual();
    await invoke('casca_tutor_parar');
    baseDoServe = '';
    ponteTutorSubida = false;
    versaoUsoTutor += 1;
    tradutorTutor.fecharSse();
    lateral?.reiniciarPonte();
    conversasLivro?.reiniciarPonte();
    if (estadoEmMemoria.sidechatDetached === true) avisarLateralSolta('tutorReligado', {});
    dialogosPendentesTutor.clear();
  },
});
const relinkTutorPonte = async (/** @type {string} */ motivo = 'religar o tutor', /** @type {{silencioso?: boolean}} */ opcoes = {}) => {
  const resultado = await relinkTutorPonteBase(motivo, opcoes);
  if (resultado?.relinked) turnoPrincipal.reiniciarServico?.();
  if (resultado?.busy) void avisarQuandoDesocupar();
  return resultado;
};

/** Quem esperava para religar tenta de novo: a principal só ouve o fim das
 *  próprias respostas, não o da conversa à parte. */
let esperandoDesocupar = false;
async function avisarQuandoDesocupar() {
  if (esperandoDesocupar) return;
  esperandoDesocupar = true;
  try {
    do {
      await new Promise((resolver) => { /** @type {any} */ (setTimeout(resolver, 1000)).unref?.(); });
    } while (await tutorOcupadoNasDuas());
  } finally { esperandoDesocupar = false; }
  window.dispatchEvent?.(new Event('desk-tutor-livre'));
}

let ultimoMsDaMensagem = 0;
let contadorMensagemNoMs = 0;

/** @param {unknown} id @returns {string} */
function idMensagemDoServe(id) {
  if (typeof id === 'string' && /^msg_[a-zA-Z0-9_-]{1,80}$/.test(id)) return id;
  const ms = Math.max(Date.now(), ultimoMsDaMensagem);
  contadorMensagemNoMs = ms > ultimoMsDaMensagem ? 1 : Math.min(contadorMensagemNoMs + 1, 0xfff);
  ultimoMsDaMensagem = ms;
  const horario = (ms.toString(16) + contadorMensagemNoMs.toString(16).padStart(3, '0')).slice(-12);
  const alfabeto = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  const sufixo = Array.from(crypto.getRandomValues(new Uint8Array(14)), b => alfabeto[b % alfabeto.length]).join('');
  return `msg_${horario}${sufixo}`;
}

/**
 * Um pedido ao servidor local pelo transporte do Rust.
 * @param {string} metodo @param {string} rota @param {unknown} [corpo] @param {number} [timeoutMs]
 * @returns {Promise<{status: number, payload: any}>}
 */
async function tutorHttp(metodo, rota, corpo, timeoutMs) {
  if (ociosidadeTutor?.dormindo()) {
    await garantirTutor();
  }
  ociosidadeTutor?.marcarAtividade();
  if (configCasca?.tutorReal === true && metodo === 'POST'
    && /^\/api\/session\/[^/]+\/(prompt|compact)$/.test(rota) && corpo && typeof corpo === 'object') {
    const dados = /** @type {Record<string, unknown>} */ (corpo);
    corpo = {...dados, id: idMensagemDoServe(dados.id)};
  }
  /** @type {Record<string, unknown>} */
  const args = {metodo, rota, corpo: corpo === undefined ? null : JSON.stringify(corpo)};
  if (Number.isFinite(timeoutMs) && Number(timeoutMs) > 0) args.timeoutMs = Math.trunc(Number(timeoutMs));
  try {
    return await invoke('casca_tutor_http', args);
  } catch (erro) {
    /* Se o servidor hibernou entre a lateral e a principal, religa antes de falhar. */
    const msg = String(/** @type {any} */ (erro)?.message || erro || '');
    if (msg.includes('O servidor OpenCode não foi iniciado') && tutorLigado()) {
      await garantirTutor();
      try {
        return await invoke('casca_tutor_http', args);
      } catch (erro2) {
        throw erroDeTransporteTutor(erro2);
      }
    }
    throw erroDeTransporteTutor(erro);
  }
}

/* ----- B.11 fatia 5: chat lateral + passividade ----- */

/* Cadernos autorizados do porte, no papel do `allowedXopp` fiel
   (`desk/xopp-authorization.cjs` + `desk/study.cjs`): B.11 fatia 13 troca
   a semente morta e a igualdade com o DOM pela admissão fiel — o
   conjunto nasce vazio na avaliação do módulo e só ganha caminho no
   restore (`limparEAutorizarRestaurado`), no diálogo, na bandeja e no
   cerco do save, sempre com o canônico do Rust `casca_xopp_canonico`
   (existência/extensão/arquivo regular). Os consumidores seguem
   síncronos sobre o conjunto (`tem`), como no host fiel. */
const conjuntoXopp = criarConjuntoXopp({
  canonico: async (/** @type {string} */ caminho) => {
    try {
      const canonico = await invoke('casca_xopp_canonico', {caminho});
      return typeof canonico === 'string' && canonico ? canonico : null;
    } catch {
      return null;
    }
  },
  registrarReal,
});

/* Concessões de PDF do leitor (B.11 editor P0): o conjunto vivo do
   `pdfGrants` fiel (`pdf-grants.cjs`) — biblioteca da matéria + avulsos
   abertos/soltos — consultado pelas listas do estudo e pelos `exact`
   do tutor. Nasce vazio; o boot e cada troca de matéria chamam
   `reiniciarConcessoesLeitor` (o `reset` do `initialData` fiel:
   biblioteca volta como biblioteca, painel restaurado fora dela volta
   como avulso), e as aberturas concedem no ato, antes de o renderer
   receber o caminho — sem depender do save do painel. */
const concessoesLeitor = criarConcessoesLeitor();

/** `fs.existsSync` fiel para painel restaurado: `casca_stat_simples` usa
 *  `std::fs::metadata` (segue link, Some quando existe). @param {string} caminho */
async function painelPdfExiste(caminho) {
  try {
    return Boolean(await invoke('casca_stat_simples', {caminho}));
  } catch {
    return false;
  }
}

/** O `reset(library, state.pdfs)` fiel sobre o estado corrente
 *  (`course-state-host.cjs:233`): na Livre a biblioteca é só o manifesto
 *  disponível da sessão (`availableFreeMaterials`) e só painel restaurado que
 *  existe no disco volta como avulso. */
async function reiniciarConcessoesLeitor() {
  const biblioteca = [];
  if (typeof configCasca?.pdf === 'string' && configCasca.pdf) biblioteca.push(configCasca.pdf);
  if (estadoEmMemoria.courseId === ID_LIVRE || estadoEmMemoria.activeCourseId === ID_LIVRE) {
    for (const material of await materiaisLivresDisponiveis(livreSessoes.payloadAtivo()?.materials || [])) {
      if (typeof material?.path === 'string' && material.path) biblioteca.push(material.path);
    }
  }
  const candidatos = (Array.isArray(estadoEmMemoria.pdfs) ? estadoEmMemoria.pdfs : [])
    .map((/** @type {any} */ painel) => (typeof painel === 'string' ? painel : painel?.path))
    .filter((/** @type {any} */ caminho) => typeof caminho === 'string' && caminho);
  const faltantes = candidatos.filter((caminho) => !biblioteca.includes(caminho));
  const existem = await Promise.all(faltantes.map((caminho) => painelPdfExiste(caminho)));
  const restaurados = faltantes.filter((_, indice) => existem[indice]);
  concessoesLeitor.reiniciar({biblioteca, restaurados});
}

/** @param {ReturnType<typeof cursoAtualB7>} curso @param {{library: any[], preferred: (string|null)[]}} [varrida] */
async function bibliotecaDoCurso(curso, varrida) {
  const pdfConfigurado = typeof configCasca?.pdf === 'string' && configCasca.pdf ? configCasca.pdf : null;
  if (metodosConfig.configGuardadaAtual()) {
    const biblioteca = varrida ?? await metodosConfig.bibliotecaCursoConfig(curso.pastaCurso);
    if (biblioteca.library.length || !pdfConfigurado) return biblioteca;
  }
  const pasta = pdfConfigurado ? pastaPaiDoPdf(pdfConfigurado) : '';
  /** @type {Array<{name: string, path: string, folder: string}>} */
  const achados = [];
  if (pasta) {
    try {
      const resposta = await invoke('casca_curso_pdfs_listar', {pasta});
      if (Array.isArray(resposta)) {
        for (const item of resposta) {
          if (typeof item?.path === 'string' && item.path) {
            achados.push({
              name: typeof item.name === 'string' && item.name ? item.name : nomeDoPdf(item.path),
              path: item.path,
              folder: typeof item.folder === 'string' ? item.folder : '',
            });
          }
        }
      }
    } catch (erro) {
      registrarChamada('courseLibrary', `varredura da pasta ${pasta} falhou: ${erro}`);
    }
  }
  /* A varredura devolve caminho canônico (realpath); o configurado pode
     vir por alias (no macOS, `/tmp` é link para `/private/tmp`). A dedupe
     é por canônico, como o `courseLibrary` fiel — senão o mesmo arquivo
     entra duas vezes na biblioteca, uma por forma de caminho. */
  let pdfConfiguradoCanonico = null;
  if (pdfConfigurado) {
    try {
      const real = await invoke('casca_caminho_real', {caminho: pdfConfigurado});
      if (typeof real === 'string' && real) pdfConfiguradoCanonico = real;
    } catch { /* sem o comando, vale a comparação crua */ }
  }
  const configuradoNaLista = pdfConfigurado
    ? achados.find((item) => item.path === pdfConfigurado || item.path === pdfConfiguradoCanonico)
    : undefined;
  if (pdfConfigurado && !configuradoNaLista) {
    achados.push({name: nomeDoPdf(pdfConfigurado), path: pdfConfigurado, folder: ''});
  }
  achados.sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path));
  const caminhoPreferido = configuradoNaLista?.path
    ?? (pdfConfigurado || achados[0]?.path || null);
  return {
    library: achados,
    preferred: [caminhoPreferido, null],
  };
}

/** O estudo que o digest copia: o título sai do campo do exercício, como no host fiel. */
function estudoDoDom() {
  const titulo = typeof document !== 'undefined'
    ? (document.querySelector('#exercise-title')?.value || '')
    : '';
  const xoppDom = typeof document !== 'undefined'
    ? (document.querySelector('#pick-xopp')?.dataset?.path || '')
    : '';
  return {
    title: titulo || String(estadoEmMemoria.study?.title || ''),
    xopp: xoppDom || String(estadoEmMemoria.study?.xopp || ''),
  };
}

const passividadeLateral = criarPassividade({
  tutorLigado,
  estado: () => {
    const estudo = estudoDoDom();
    return {
      avisoDesligado: estadoEmMemoria.passivityNotice === false || estadoEmMemoria.desk?.passivityNotice === false,
      contextoDesligado: configCasca?.desk?.studyContext === false,
      titulo: estudo.title, xopp: estudo.xopp,
      /* Fiel `createPassivityFacts` (`passivity-host.cjs:20-21`): a matéria é a
         corrente viva (`live.courseId`), e na Livre não há fato nenhum. */
      cursoId: cursoAtualB7().id === ID_LIVRE ? '' : cursoAtualB7().id,
      sessao: String(sessaoAtualVar.path || DESCRITOR_TUTOR),
      dispensacoes: estadoEmMemoria.passivityDismissals,
    };
  },
  gravarDispensacoes: async (dispensacoes) => {
    estadoEmMemoria = {...estadoEmMemoria, passivityDismissals: dispensacoes};
    await gravarEstadoDaMesa();
  },
  /* DECISÃO B.11 nº 27: o mtime real do caderno do estado, pelo stat
     somente leitura `casca_xopp_mtime`; só caminhos autorizados passam. */
  mtimeXopp: async (xopp) => {
    if (!xopp || !conjuntoXopp.tem(xopp)) return null;
    try {
      const mtime = await invoke('casca_xopp_mtime', {caminho: xopp});
      return typeof mtime === 'number' && Number.isFinite(mtime) ? mtime : null;
    } catch {
      return null;
    }
  },
  registrarReal, registrarChamada,
});

/* Escopo da conversa legada aberta (leitor da 1.5.3, fim deste boot): o
   lateral e os cartões leem a sessão principal por aqui quando ela é
   legada — token `legado:...` e matéria do descritor. Nasce null e toda
   abertura/troca do porte limpa. */
let leitorLegado = null;
/** @type {{token: string, courseId: string, engine: string, retomavel?: boolean, nativeSessionId?: string, sessao?: string} | null} */
let escopoLegadoVar = null;
/* O `connect` do tutor antes do embrulho legado (retomada): preenchido no
   bloco do fim do boot; `abrirLegado` só roda depois dele. */
let connectNormalTutor = null;
/** Invalida a vaga global de connect e avança a geração (fiel `stopBridge`/
 *  `parkBridge`, `tutor-bridge-host.cjs:106,137`): preenchido por
 *  `criarMetodosTutor`; as trocas de conversa/matéria chamam antes de abrir. */
/** @type {((motivo?: string, opcoes?: {estacionar?: boolean, silencioso?: boolean}) => void) | null} */
let invalidarConnectTutor = null;
/** @type {((caminho: string) => Promise<any[]>) | null} */
let lerHistoricoGuardado = null;

/** Fatos comuns do prompt do tutor (principal e lateral): idioma do tutor,
 *  Conferir, busca e matéria; o Rust acha o contrato pelo id da matéria
 *  (`casca_tutor_perfil`, o `studyProfile()` de `tutor-engine-host.cjs:221`). */
function fatosDasInstrucoesTutor() {
  return {
    tutorLanguage: String(estadoEmMemoria?.tutorLanguage || 'follow'),
    writingApp: String(estadoEmMemoria?.conferirApp?.app || ''),
    webSearch: estadoEmMemoria?.webSearch === true,
    courseId: String(cursoAtualB7().id || 'curso-b1'),
  };
}

/** Idioma do tutor como o `languageHost.tutorLanguage()` fiel: escolha
 *  explícita ou o da UI quando "acompanhar" (`follow`). */
function idiomaTutorAtual() {
  const escolhido = normalizarIdiomaTutor(estadoEmMemoria?.tutorLanguage);
  if (escolhido === 'en' || escolhido === 'pt-BR') return escolhido;
  return String(estadoEmMemoria.uiLanguage || estadoEmMemoria.language || idioma) === 'en' ? 'en' : 'pt-BR';
}

/**
 * Histórico da conversa principal lido do descritor nativo, como o
 * `mainHistoryLines` fiel (`sidechat-host.cjs:22-51`): grava o turno em voo
 * antes (`bridge()?.flush?.()` em `:33`) e lê `readNativeConversation` do
 * descritor (`:34`; `descriptorCache` é só cache do mesmo leitor). Descritor
 * ausente ou corrompido devolve lista vazia, sem erro. No escopo legado em
 * leitura, cai no leitor legado já portado (descritor claude/opencode).
 * @returns {Promise<Array<Record<string, any>>>}
 */
async function historicoDoDescritorPrincipal() {
  if (escopoLegadoVar && !escopoLegadoVar.retomavel) {
    if (!leitorLegado) return [];
    const dados = await leitorLegado.abrirConversa(escopoLegadoVar.token);
    return Array.isArray(dados?.messages) ? dados.messages : [];
  }
  /* O flush é só do porte: se falhar, o histórico já gravado ainda vale. A
     falha de leitura abaixo sobe para `linhasDoPrincipal`, que grava
     `histórico do principal ilegível: ...` (`sidechat-host.cjs:49`). */
  try { await turnoPrincipal.flush(); }
  catch (erro) { registrarChamada('turnoPrincipal', `flush antes do histórico do lateral: ${erro}`); }
  const registro = await lerConversaNativa(invoke, String(sessaoAtualVar.id || ''));
  return registro && Array.isArray(registro.messages) ? registro.messages : [];
}

/** @type {Parameters<typeof criarLateral>[0]} */
const depsLateral = {
  invoke, tutorHttp, garantirTutor, tutorLigado, registrarReal, registrarChamada, stubNomeado, registrarLogFiel,
  aoGravarConversa: registrarGravacaoConversa,
  dirCasca: () => String(configCasca?.dir || ''),
  agora: () => relogioProvaMs ?? Date.now(),
  /* Fiel `sidechat-host.cjs:89`: o lateral lê a matéria corrente viva
     (`live.courseId`), na Livre inclusive — `cursoAtualB7().id` é a mesma
     fonte viva dos vizinhos (cursoDoPrompt, estudo). O ramo legado segue
     com o escopo congelado do leitor legado. */
  sessaoPrincipal: () => (escopoLegadoVar
    ? {id: escopoLegadoVar.token, path: escopoLegadoVar.token, courseId: escopoLegadoVar.courseId}
    : {id: String(sessaoAtualVar.nativeSessionId || sessaoAtualVar.id),
      path: String(sessaoAtualVar.path || DESCRITOR_TUTOR), courseId: String(cursoAtualB7().id || '')}),
  lerLateralLegado: () => (leitorLegado
    ? leitorLegado.listarLateral()
    : Promise.resolve({mapping: {}, descriptors: {}})),
  historicoPrincipal: historicoDoDescritorPrincipal,
  contextoDaPrincipal: chamadoraEhLateral ? () => pedirAPrincipal('contexto') : undefined,
  /* Já escutando: o que chegar depois da resposta da principal não se perde. */
  turnoDaPrincipal: chamadoraEhLateral ? async () => { await transporteTutor.escutar(); return pedirAPrincipal('turno'); } : undefined,
  estudoAtual: estudoDoDom,
  estudoDesligado: () => configCasca?.desk?.studyContext === false,
  /* Fiel `sidechatSnapshot` (`sidechat-host.cjs:56`): vazio na Livre; fora
     dela, o nome da matéria corrente (ou o id, se não houver nome). */
  nomeCurso: () => {
    const curso = cursoAtualB7();
    return curso.id === ID_LIVRE ? '' : String(curso.name || curso.id || '');
  },
  /* A fiel valida as refs contra a biblioteca aberta (os PDFs que a mesa
     tem abertos); no porte essa lista é o `pdfs` do estado que o renderer
     mantém, mais os livros e o PDF de configuração da prova — e, desde o
     P0 do editor, as concessões vivas do leitor (`allowed()` fiel):
     aberto/solto concede no ato, sem esperar o save do painel. */
  caminhosAutorizados: () => [
    ...caminhosAutorizadosB7(),
    ...concessoesLeitor.autorizados(),
  ],
  /* DECISÃO B.11 nº 27 + fatia 13: o mesmo conjunto `allowedXopp` do
     host fiel, só com caminhos admitidos no restore/diálogo/bandeja. */
  xoppPermitido: (xopp) => conjuntoXopp.tem(xopp),
  idioma: () => (String(estadoEmMemoria.uiLanguage || estadoEmMemoria.language || idioma) === 'en' ? 'en' : 'pt-BR'),
  idiomaTutor: () => idiomaTutorAtual(),
  instrucoesFatos: async () => fatosDasInstrucoesTutor(),
  modeloPrincipal: modeloDaConversaTutor,
  cartao: () => obterCartaoB7(),
  definirSessaoCartaoForcada: (sessao) => { sessaoCartaoForcada = sessao; },
  /* DECISÃO B.11 nº 28: a mesma recusa do host fiel ao lateral
     (`roundRefusal` de `boot-host.mts`, lido de `roundsLocked`). */
  recusaRodada: async () => obterEstudoB7().recusaRodada(),
};
lateral = criarLateral(depsLateral);

/* O tutor de cada livro, pelo caminho do lateral. A rodada sem dicas não trava
   o livro na 1.5.3. */
conversasLivro = criarConversasLivro({
  lateral: {...depsLateral, recusaRodada: undefined, lerLateralLegado: undefined, registrarReal: () => {}},
  invoke,
  lerTutor: (id) => obterLivrosB7().lerJsonLivro(id, 'tutor.json', null),
  gravarTutor: (id, valor) => obterLivrosB7().gravarJsonLivro(id, 'tutor.json', valor),
  emitir: (id, state) => dispararOuvintes('onLivrosTutor', {id, state}),
  terminou: async ({livro, falhou}) => {
    const indice = await obterLivrosB7().lerJsonLivro(livro, 'indice.json', null);
    window.dispatchEvent(new CustomEvent('desk-book-turn-end', {detail: {id: livro, title: String(indice?.titulo || ''), broke: falhou}}));
  },
  falaDoLivro: (texto) => nucleosB7().ajudantes.falaDoLivro(texto),
  selecaoPadrao: async () => {
    const selecao = await selecaoCorrenteTutor(Array.isArray(catalogoServeTutor) ? catalogoServeTutor : []);
    return selecao?.provider ? {model: `${selecao.provider}/${selecao.id}`, effort: selecao.effort} : null;
  },
  registrarFalha: (detalhe) => registrarLogFiel('opencode', 'warn', detalhe),
});

/**
 * Uma leitura de `GET /api/model` para o cache do catálogo (o `load` do
 * `OpenCodeControls` fiel): resposta vazia, erro de rede ou status ≠ 200 não
 * apaga a lista anterior. Devolve a lista sanitizada desta leitura.
 * @returns {Promise<Array<Record<string, any>>>}
 */
async function buscarCatalogoTutor() {
  if (configCasca?.tutorReal === true) await garantirTutor();
  try {
    const resposta = await tutorHttp('GET', '/api/model', undefined, 15000);
    if (resposta?.status !== 200) return [];
    const modelos = catalogoDoServe(resposta.payload);
    if (modelos.length) {
      catalogoServeTutor = modelos;
      catalogoCruTutor = resposta.payload;
    }
    return modelos;
  } catch {
    return [];
  }
}

/**
 * Carrega o catálogo para o cache como o `initializeControls` fiel: sem
 * `forcar`, só lê quando o cache está vazio; com `forcar` (refresh do
 * seletor) relê e só troca se vier lista não vazia. A espera curta cobre o
 * serve recém-subido que responde `data` vazio enquanto o catálogo aquece
 * (medido: 0 modelos na 1ª sonda; sem a espera o connect de boot resolvia a
 * seleção salva contra o vazio).
 * @param {{forcar?: boolean}} [opcoes]
 * @returns {Promise<Array<Record<string, any>>>}
 */
async function carregarCatalogoTutor({forcar = false} = {}) {
  if (!forcar && Array.isArray(catalogoServeTutor) && catalogoServeTutor.length) return catalogoServeTutor;
  let modelos = await buscarCatalogoTutor();
  /* Segunda leitura imediata como o `initializeControls` fiel: a 1ª costuma
     voltar vazia enquanto os serviços de localização sobem e a 2ª pega o
     catálogo inicial do serve antes do refresh de provedores — é o mesmo
     ponto em que a fiel para (`controls.load` duas vezes sem espera). */
  if (modelos.length === 0 && !(Array.isArray(catalogoServeTutor) && catalogoServeTutor.length)) {
    modelos = await buscarCatalogoTutor();
  }
  for (let tentativa = 0; tentativa < 8 && modelos.length === 0
    && !(Array.isArray(catalogoServeTutor) && catalogoServeTutor.length); tentativa++) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    modelos = await buscarCatalogoTutor();
  }
  if (!Array.isArray(catalogoServeTutor)) catalogoServeTutor = [];
  return catalogoServeTutor;
}

/**
 * Catálogo anotado do servidor, como o host fiel: o connect e o seletor
 * (`openCodeSettings` com `keepFree:true`) mantêm o grátis do Zen anotado.
 * @param {boolean} [keepFree]
 * @param {{forcar?: boolean}} [opcoes]
 * @returns {Promise<Array<Record<string, any>>>}
 */
async function lerCatalogoTutor(keepFree = true, {forcar = false} = {}) {
  /* A fiel lê `/api/model` antes de esperar `liveReady()` (o `pi-connect`
     chama `initialize_controls` antes do Promise.all da lista ao vivo): a
     espera do Zen vem só para anotar, nunca na frente da leitura do
     catálogo — na frente dela, 1,5 s perdia o primeiro catálogo do serve. */
  const modelos = await carregarCatalogoTutor({forcar});
  await esperarZenAoVivoTutor(1500);
  return anotarModelos(modelos, {keepFree, idsAoVivo: idsZenAoVivoTutor});
}

/**
 * A seleção salva no descritor da conversa corrente (`model`/`effort`,
 * `native-persistence.cjs:58-60`), lida uma vez.
 * @returns {Promise<{model: string, effort: string | null}>}
 */
async function selecaoSalvaTutor() {
  const caminho = sessoes.caminhoAtualDoCurso(sessoes.cursoAtualId()) || sessaoAtualVar.path;
  const registro = caminho ? await sessoes.lerRegistro(caminho) : null;
  return {
    model: typeof registro?.model === 'string' ? registro.model : '',
    effort: typeof registro?.effort === 'string' ? registro.effort : null,
  };
}

/**
 * A seleção definida pelo aluno (`settings`): persiste no descritor da
 * conversa corrente (`onSelection`, `native-persistence.cjs:58-60`), não
 * numa loja própria.
 * @param {{provider: string, id: string, name: string, effort: string | null} | null} selecao
 */
async function definirSelecaoTutor(selecao) {
  selecaoTutor = selecao;
  try {
    const caminho = sessoes.caminhoAtualDoCurso(sessoes.cursoAtualId()) || sessaoAtualVar.path;
    if (!caminho || !ehCaminhoDeConversaNativa(caminho)) return;
    await sessoes.atualizarDescritor(caminho, {
      model: selecao?.provider ? `${selecao.provider}/${selecao.id}` : null,
      effort: selecao?.effort || null,
    });
    sessaoAtualVar = {...sessaoAtualVar, model: selecao?.provider ? `${selecao.provider}/${selecao.id}` : ''};
  } catch { /* a seleção vale na sessão mesmo sem persistir */ }
}

/**
 * A seleção corrente (DECISÃO B.8 nº 7 — a subida fiel da 1.5.3): sem modelo
 * salvo, NENHUMA seleção — o chip nasce desligado e vazio, mesmo com o
 * servidor tendo um padrão (`anotarModelos` + `state.model = null` do host).
 * O padrão do servidor NÃO é adotado como seleção.
 * @param {Array<Record<string, any>>} modelos catálogo anotado
 * @returns {Promise<{provider: string, id: string, name: string, effort: string | null} | null>}
 */
async function selecaoCorrenteTutor(modelos) {
  if (selecaoTutor?.provider) {
    const achado = modelos.find((m) => m.provider === selecaoTutor.provider && m.id === selecaoTutor.id);
    return {...selecaoTutor, name: achado?.name || selecaoTutor.name};
  }
  const salva = await selecaoSalvaTutor();
  const texto = salva.model;
  if (!texto) {
    selecaoTutor = null;
    return null;
  }
  const corte = texto.indexOf('/');
  const provider = corte >= 0 ? texto.slice(0, corte) : '';
  const id = corte >= 0 ? texto.slice(corte + 1) : texto;
  const achado = modelos.find((m) => m.provider === provider && m.id === id);
  /* Como o `view()` fiel: escolha salva fora do catálogo corrente continua
     selecionada (o nome vira o id até o refresh do seletor trazer o nome). */
  selecaoTutor = provider && id ? {provider, id, name: achado?.name || id, effort: salva.effort} : null;
  return selecaoTutor;
}

/** O modelo da conversa aberta, lido do descritor dela se ainda não estava em memória. @returns {Promise<string | null>} */
async function modeloDaConversaTutor() {
  const selecao = await selecaoCorrenteTutor(Array.isArray(catalogoServeTutor) ? catalogoServeTutor : []).catch(() => null);
  return selecao?.provider ? `${selecao.provider}/${selecao.id}` : null;
}

/** @param {Array<Record<string, any>>} modelos @returns {string[]} níveis do connect/settings */
function niveisTutor(modelos) {
  if (!selecaoTutor?.provider) return [];
  const achado = modelos.find((m) => m.provider === selecaoTutor.provider && m.id === selecaoTutor.id);
  const variantes = Array.isArray(achado?.variants) ? achado.variants : [];
  return variantes.length ? ['default', ...variantes] : [];
}

/** @returns {Record<string, unknown>} o `state` do connect/settings */
function estadoTutor() {
  return {
    model: selecaoTutor?.provider
      ? {provider: selecaoTutor.provider, id: selecaoTutor.id, name: selecaoTutor.name}
      : null,
    thinkingLevel: selecaoTutor?.effort || 'default',
    /* Recentes/favoritos/padrão/último do seletor: o snapshot do
       renderer os guarda no save e o host fiel os devolve aqui; sem
       devolvê-los, o `loadModelRecents(undefined)` do renderer zera a
       lista a cada connect/settings e a seção Recentes do popover
       nunca renderiza (medido no par de modelos). */
    modelRecents: estadoEmMemoria.modelRecents || {},
    modelFavorites: estadoEmMemoria.modelFavorites || {},
    modelDefault: estadoEmMemoria.modelDefault || null,
    modelLast: estadoEmMemoria.modelLast || null,
  };
}

/** @returns {Promise<any>} o medidor de contexto, ou null sem número real */
async function usoTutor() {
  try {
    if (ociosidadeTutor?.dormindo()) return cacheUsoTutor.valor;
    const serverId = await idServidorSessaoAtual();
    if (!serverId) return null;
    const chave = `${geracaoDoServe}\0${serverId}\0${versaoUsoTutor}`;
    if (cacheUsoTutor.chave === chave && !tradutorTutor.ocupado() && !tradutorTutor.compactando()) {
      return cacheUsoTutor.valor;
    }
    const mensagens = await tutorHttp('GET', `/api/session/${encodeURIComponent(serverId)}/message?limit=50&order=desc`);
    if (catalogoCruTutor == null) await lerCatalogoTutor();
    const valor = usoDeContexto(mensagens.payload, catalogoCruTutor);
    cacheUsoTutor = {chave, valor};
    return valor;
  } catch {
    return null;
  }
}

/** Lê a loja/descritor sem esconder corrupção: `existe` separa boot virgem
 *  de arquivo presente e inválido. @returns {Promise<{existe: boolean, valida: boolean, loja: Record<string, any> | null}>} */
async function lerLojaSessoesBrutaTutor() {
  try {
    const texto = await invoke('casca_estudo_ler', {nome: 'tutor-sessoes.json'});
    if (texto === null || texto === undefined || texto === '') return {existe: false, valida: true, loja: null};
    if (typeof texto !== 'string') return {existe: true, valida: false, loja: null};
    let loja;
    try { loja = JSON.parse(texto); } catch { return {existe: true, valida: false, loja: null}; }
    if (!loja || typeof loja !== 'object' || Array.isArray(loja)) return {existe: true, valida: false, loja: null};
    if (loja.sessions !== undefined && !Array.isArray(loja.sessions)) return {existe: true, valida: false, loja: null};
    return {existe: true, valida: true, loja};
  } catch {
    return {existe: true, valida: false, loja: null};
  }
}

/** Marca incerteza na conversa corrente só em memória
 *  (`conversasComEntregaIncertaTutor`). A fiel 1.5.3 persiste
 *  `delivery.status='uncertain'` no descritor
 *  (`desk/src/agents/native-persistence.cjs:49-50` ->
 *  `conversations.writeTurnMetadata`, sidecar `.turn` /
 *  `runtime/conversations/opencode-<uuid>.json`; lido em
 *  `desk/opencode-tutor-host.cjs:159` e `desk/tutor-engine-host.cjs:209`).
 *  Nesta branch ainda não há gravação de descritor (chega com a cadeia B,
 *  `conversa-loja-fiel`): a regra do Duet veda escrita nova em
 *  `tutor-sessoes.json`. Lacuna: a marca se perde entre reaberturas do app
 *  até a B entrar. */
function marcarConversaIncertaTutor(alvo = caminhoConversaAtualTutor()) {
  const caminho = String(alvo || DESCRITOR_TUTOR);
  conversasComEntregaIncertaTutor.add(caminho);
}

/** `conversationStatus` fiel (`tutor-engine-host.cjs:209`): `uncertain` do
 *  descritor/ponte e `invalid: !record` (loja sem a sessão corrente válida). */
async function estadoConversacaoTutor() {
  const curso = String(cursoAtualB7().id || estadoEmMemoria?.courseId || '');
  const caminho = sessoes.caminhoAtualDoCurso(curso)
    || (sessaoAtualVar.path !== DESCRITOR_TUTOR ? String(sessaoAtualVar.path || '') : '');
  let valida = true;
  let registro = null;
  if (caminho) {
    try { registro = await sessoes.lerRegistro(caminho); } catch { registro = null; }
    if (!registro) valida = false;
  }
  const atual = caminhoConversaAtualTutor();
  const incerta = conversasComEntregaIncertaTutor.has(atual)
    || (caminho !== '' && conversasComEntregaIncertaTutor.has(caminho))
    || registro?.delivery?.status === 'uncertain';
  return {uncertain: incerta, invalid: !valida};
}

/** `live.bridge.uncertain`/descritor incerto para recusar envio como a fiel. */
async function entregaIncertaNaConversaAtualTutor() {
  return (await estadoConversacaoTutor()).uncertain === true;
}

/** Cartões públicos da conversa corrente (`cardHost.list(live.session)` fiel). */
async function cartoesDaConversaTutor() {
  try {
    const cartao = obterCartaoB7();
    const lista = typeof cartao?.metodos?.cardList === 'function' ? await cartao.metodos.cardList() : [];
    return Array.isArray(lista) ? lista : [];
  } catch { return []; }
}

/** Metadados de `conversationData({messages:false})` como a fiel
 *  (`tutor-engine-host.cjs:209`, `service.cjs:30-34`): `caps` alias de
 *  `capabilities`, `detectedOpenCodeOldVersion` dos fatos, `visibleEngines`,
 *  `cards` resolvidos e `conversationStatus` dinâmico. */
async function metaTutor(modelos) {
  const versaoAntiga = String(configCasca?.tutorVersaoAntiga || '');
  /* `agentMetadata(kind, controlsSnapshot)` fiel (`service.cjs:25-34`,
     `tutor-engine-host.cjs:209`): com catálogo lido o snapshot liga
     `modelSelection`; `effort` só quando há níveis do modelo escolhido
     (`opencode-controls.cjs:155-159`, `agentcaps.core.js:14-30`). */
  const temModelos = Array.isArray(modelos) && modelos.length > 0;
  const caps = capacidadesTutor(temModelos && niveisTutor(modelos).length > 0, temModelos);
  const [conversationStatus, cards] = await Promise.all([estadoConversacaoTutor(), cartoesDaConversaTutor()]);
  return {
    engine: 'opencode',
    caps,
    capabilities: caps,
    conversationStatus,
    detectedOpenCode: versaoAntiga ? '' : String(configCasca?.tutorBinario || ''),
    detectedOpenCodeOldVersion: versaoAntiga,
    visibleEngines: ['opencode'],
    cards,
  };
}

let trocandoMateriaGgb = 0;

/* GeoGebra real (B.4): o iframe, a ponte e o quadro guardado moram em
   ggb-quadro.mjs/ggb-shim.mjs; aqui só entram o log nomeado, os ouvintes, a
   configuração do Rust e o snapshot no estado isolado (o campo `ggbBase64`
   que o `save` do renderer não conhece e o `save-state` fiel ignora). */
const {quadroGuardado: quadroGuardadoGgb, resetRestored: resetarGgbRestored, ...metodosGgbQuadro} = criarMetodosGgbQuadro({
  registrarReal,
  registrarLogFiel,
  disparar: dispararOuvintes,
  configGgb: () => ({
    offline: configCasca?.ggbPack === true,
    comando: typeof configCasca?.ggbComando === 'string' && configCasca.ggbComando ? configCasca.ggbComando : null,
  }),
  snapshotPersistido: () => String(estadoEmMemoria.ggbBase64 || ''),
  alvoSnapshot: () => alvoSnapshotGgb(),
  agora: () => relogioProvaMs ?? Date.now(),
  emTrocaDeMateria: () => trocandoMateriaGgb > 0,
  naSessaoLivre: () => cursoAtualB7().id === ID_LIVRE,
  /* Uma lista por matéria e, na Livre, por sessão (`boot-host.mts:220`). */
  chaveGuardadas: () => {
    const {id} = cursoAtualB7();
    return id === ID_LIVRE ? `free-${estadoEmMemoria.free?.activeId || ''}` : id;
  },
  /* A lista antiga era de todas as matérias e não diz de qual veio cada uma:
     quem ainda não tem a sua lê a antiga, que fica no disco como está. */
  lerGuardadas: async (chave) => {
    const itens = await invoke('casca_ggb_guardados_ler', {chave});
    if (itens?.length || metodosConfig.cursosAtuais().some((/** @type {any} */ curso) => curso.id === CHAVE_GGB_ANTIGA)) return itens;
    return invoke('casca_ggb_guardados_ler', {chave: CHAVE_GGB_ANTIGA});
  },
  gravarGuardadas: (chave, itens) => invoke('casca_ggb_guardados_gravar', {chave, itens}),
  // A vista inteira do applet (o `capturePage` fiel): recorte da
  // própria janela no retângulo do iframe, pelo Rust.
  capturarVista: (retangulo) => invoke('casca_ggb_capturar_vista', retangulo),
  aoLinkDoAplet: (url) => {
    if (!url.startsWith('https://')) return;
    void invoke('casca_abrir_externo', {url, applet: true}).catch((erro) => {
      registrarChamada('linkConfirmAbrir', `falha ao abrir: ${mensagemDoErroInvoke(erro)}`);
    });
  },
});

/* B.11 Ambitus (D27/D28): a leitura da tinta em produção — sessão
   descartável no tutor como a ponte fiel (#158), prompt fixo no idioma,
   texto colhido por sondagem da conversa; o texto lido nunca é logado.
   Só é alcançável quando o transporte entregar um `/ler-tinta` ao
   manipulador (o ouvinte Rust de `ambitus.rs`, fiado logo abaixo; contra
   um OpenCode real o caminho segue sem prova de campo — ver RESULTADO). */
async function lerTintaAmbitus(pngBase64, opcoes) {
  leiturasTintaEmCurso += 1;
  ociosidadeTutor?.marcarAtividade();
  try {
  await garantirTutor();
  const diretorio = await invoke('casca_tutor_pasta_tinta');
  if (typeof diretorio !== 'string' || !diretorio) {
    throw Error(`ler-tinta: recebido ${JSON.stringify(diretorio)} do comando casca_tutor_pasta_tinta; esperado o caminho da pasta compartilhada runtime/opencode-workspaces/notebook-ink.`);
  }
  const idNovaSessao = () => globalThis.crypto?.randomUUID?.() || `mesa-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
  const promptInk = idioma === 'en'
    ? 'Transcribe only the handwritten text in the image, with no commentary; formulas in LaTeX between $; if there is no text, answer empty.'
    : 'Transcreva só o texto manuscrito da imagem, sem comentar; fórmulas em LaTeX entre $; se não houver texto, responda vazio.';
  /* Como a ponte fiel (`notebook-ink-bridge.cjs` com `sessionId: ''`): o POST
     vai sem id e o servidor cunha o `ses_`; falhou a criação, o `admitSession`
     fiel lança `err.opencode.sessionRefused`/`otherSession` antes do envio e
     do DELETE (o `/ler-tinta` segue respondendo 500 `A leitura falhou.`). */
  const criada = await tutorHttp('POST', '/api/session', {location: {directory: diretorio}});
  const idSessaoInk = admitirSessaoDaResposta(criada, {sessaoAtual: '', registrarChamada});
  try {
    await tutorHttp('POST', `/api/session/${encodeURIComponent(idSessaoInk)}/prompt`, {
      id: idDoFioDeMensagem(idNovaSessao()),
      text: promptInk,
      files: [{type: 'file', mime: 'image/png', uri: `data:image/png;base64,${pngBase64}`}],
      ...(opcoes.selection?.model ? {model: opcoes.selection.model} : {}),
      ...(opcoes.selection?.effort ? {variant: opcoes.selection.effort} : {}),
    }, 120000);
    const limiteSondagem = Date.now() + 85000;
    while (!opcoes.signal.aborted && Date.now() < limiteSondagem) {
      const mensagens = await tutorHttp('GET', `/api/session/${encodeURIComponent(idSessaoInk)}/message?limit=10&order=desc`);
      /* `textosDoAssistente` devolve os textos em lista (novo-primeiro com
         `order=desc`): o primeiro é o mais novo. Chamar `.trim()` na lista
         era o TypeError que virava 500 "A leitura falhou." */
      const achados = textosDoAssistente(mensagens?.payload);
      const texto = (achados[0] || '').trim();
      if (texto) return {text: texto, reason: null};
      await new Promise((resolver) => setTimeout(resolver, 500));
    }
    return {text: null, reason: 'timeout'};
  } finally {
    await tutorHttp('DELETE', `/api/session/${encodeURIComponent(idSessaoInk)}?location[directory]=${encodeURIComponent(diretorio)}`, undefined, 5000).catch(() => null);
  }
  } finally {
    leiturasTintaEmCurso = Math.max(0, leiturasTintaEmCurso - 1);
  }
}

/* A ponte Ambitus (D27/D28): o estado da tinta é o `inkReading` do estado
   isolado; o catálogo e a seleção são os do tutor deste boot; a página ao
   chat lateral entra na lista viva (`conjuntoXopp`) e sai pelos ouvintes
   reais `onAmbitusPage`/`onAmbitusPageThumb`; o link sobe e desce, e cada
   virada publica a disponibilidade de captura como a fiel fazia. */
const identidadeAmbitusTransporte = {token: '', porta: 0};
const ponteAmbitus = criarPonteAmbitus({
  /* main.cjs:231: a ponte Ambitus grava em `ambitus` no log fiel; o
     diagnóstico `registrarReal` segue só com o debug de prova ligado. */
  log: (linha) => { registrarReal('ambitus', linha); registrarLogFiel('ambitus', 'info', linha); },
  identidade: identidadeAmbitusTransporte,
  lerInkReading: () => estadoEmMemoria.inkReading === true,
  gravarInkReading: async (ligado) => { await aplicarPatchEstado({inkReading: ligado}); },
  lerCatalogo: () => lerCatalogoTutor(),
  selecaoTinta: async (catalogo) => {
    const selecionado = await selecaoCorrenteTutor(Array.isArray(catalogo) ? catalogo : []);
    if (selecionado?.provider && selecionado?.id) {
      return {model: `${selecionado.provider}/${selecionado.id}`, effort: selecionado.effort || null};
    }
    const padrao = estadoEmMemoria.modelDefault;
    return padrao?.provider && padrao?.id
      ? {model: `${padrao.provider}/${padrao.id}`, effort: typeof padrao.effort === 'string' ? padrao.effort : null}
      : {model: null, effort: null};
  },
  lerTextoTinta: (pngBase64, opcoes) => lerTintaAmbitus(pngBase64, opcoes),
  ehArquivo: async (caminho) => {
    try { return !!(await invoke('casca_xopp_canonico', {caminho})); } catch { return false; }
  },
  lancarAmbitus: () => invoke('casca_ambitus_lancar'),
  autorizarXopp: (caminho) => conjuntoXopp.autorizar(caminho),
  janelaPresente: () => true,
  emitirPagina: (pagina) => {
    registrarReal('onAmbitusPage', `pág. ${String(pagina.pagina)}${pagina.recorte ? ' (trecho)' : ''}`);
    dispararOuvintes('onAmbitusPage', pagina);
  },
  emitirThumb: (thumb) => {
    registrarReal('onAmbitusPageThumb', `pág. ${String(thumb.pagina)}`);
    dispararOuvintes('onAmbitusPageThumb', thumb);
  },
  renderizarThumb: (pagina) => renderThumbAmbitus(pagina),
  achatarPng: (bytes, log) => achatarPngSobreBrancoAmb(bytes, log),
  aoMudarLink: (conectado) => {
    const janela = configCasca?.capturarDisponivel === true;
    dispararOuvintes('onCaptureAvailability', {
      captureAvailable: janela || conectado, windowCaptureAvailable: janela, ambitusLinked: conectado,
    });
    void sincronizarMenuNativo();
  },
});

/* O transporte da ponte Ambitus (D27/D28): o ouvinte Rust
   (`src-tauri/src/ambitus.rs`) escuta a porta, entrega cada pedido HTTP
   como evento `casca-ambitus-request` e espera a resposta do comando
   `casca_ambitus_responder`. Aqui o pedido vira a chamada de
   `ponteAmbitus.manipular` (auth, rotas e broker moram nela, 1:1 com a
   fiel); a queda do cliente chega como `casca-ambitus-abort` e derruba o
   sinal do pedido em voo. Cada falha fica no log `ambitusTransporte` e
   nunca derruba o boot. */
const abortsAmbitusTransporte = new Map();

/** Um pedido do ouvinte vira `manipular`; a resposta volta ao ouvinte.
 * @param {any} carga payload do evento `casca-ambitus-request`
 * @returns {Promise<void>} */
async function tratarPedidoAmbitusTransporte(carga) {
  const id = String(carga?.id ?? '');
  if (!id) return;
  const controlador = new AbortController();
  abortsAmbitusTransporte.set(id, controlador);
  try {
    const resposta = await ponteAmbitus.manipular({
      metodo: String(carga?.metodo ?? ''),
      caminho: String(carga?.caminho ?? ''),
      host: String(carga?.host ?? ''),
      token: String(carga?.token ?? ''),
      contentType: String(carga?.contentType ?? ''),
      corpo: bytesB64Executor(String(carga?.corpoBase64 ?? '')),
      sinal: controlador.signal,
    });
    registrarReal('ambitusTransporte', `${String(carga?.metodo ?? '')} ${String(carga?.caminho ?? '')} -> ${resposta.status}`);
    await invoke('casca_ambitus_responder', {id, status: resposta.status, corpoJson: resposta.corpoJson ?? null}).catch(() => null);
  } catch (erro) {
    registrarReal('ambitusTransporte', `pedido ${id} falhou: ${erro}`);
    await invoke('casca_ambitus_responder', {id, status: 500, corpoJson: {reason: 'internal'}}).catch(() => null);
  } finally {
    abortsAmbitusTransporte.delete(id);
  }
}

/** Escuta os dois canais do ouvinte, retira a identidade e avisa o
 * pronto: o que chegar antes do aviso fica segurado na fila do ouvinte. */
async function ligarTransporteAmbitus() {
  /* A página enviada pelo Ambitus vai ao tutor da principal; duas respostas ao
     mesmo pedido deixariam valer a que chegasse antes. */
  if (chamadoraEhLateral) return;
  if (!escutarEventoTauri('casca-ambitus-request', (carga) => { void tratarPedidoAmbitusTransporte(carga); })) {
    registrarReal('ambitusTransporte', 'STUB sem escuta de casca-ambitus-request: ponte só local (boot fora do Tauri)');
    return;
  }
  escutarEventoTauri('casca-ambitus-abort', (/** @type {any} */ carga) => {
    abortsAmbitusTransporte.get(String(carga?.id ?? ''))?.abort();
  });
  try {
    const identidade = await invoke('casca_ambitus_identidade');
    if (identidade && typeof identidade === 'object') {
      identidadeAmbitusTransporte.token = String(/** @type {any} */ (identidade).token ?? '');
      identidadeAmbitusTransporte.porta = Number(/** @type {any} */ (identidade).port ?? 0) || 0;
    }
    registrarReal('ambitusTransporte', `identidade retirada porta=${identidadeAmbitusTransporte.porta}`);
  } catch (erro) {
    registrarReal('ambitusTransporte', `identidade não retirada (ouvinte fora?): ${erro}`);
  }
  await invoke('casca_ambitus_pronto').catch(() => null);
}
void Promise.resolve().then(() => ligarTransporteAmbitus()).catch(
  (/** @type {unknown} */ erro) => registrarReal('ambitusTransporte', `ligação falhou: ${erro}`),
);

/* Conferir real (B.5): o host da captura mora em conferir-shim.mjs; a
   escolha salva e o atalho global ⌘⇧C vivem no estado isolado (os
   campos `conferirApp`/`conferirGlobal` que o save do renderer não
   conhece como host — o `save-state` fiel os preserva por ausência). */
const metodosConferir = criarMetodosConferir({
  invoke,
  registrarReal,
  idioma: () => idioma,
  ambitusLigado: () => ponteAmbitus.linked(),
  ambitusPedido: () => ponteAmbitus.requestPage(),
  lerEscolha: () => estadoEmMemoria.conferirApp ?? null,
  gravarEscolha: async (escolha) => {
    const anterior = estadoEmMemoria.conferirApp;
    estadoEmMemoria.conferirApp = escolha;
    try {
      if (chamadoraEhLateral) await mudarEstadoPelaPrincipal('conferirApp', escolha);
      else await gravarEstadoDaMesa();
    } catch (erro) {
      estadoEmMemoria.conferirApp = anterior;
      throw erro;
    }
    /* O `setChoice` fiel reconstrói o menu ao gravar (`main.cjs:377`):
       o rótulo "Conferir {app}" vale na hora, sem esperar outro gatilho. */
    void sincronizarMenuNativo();
  },
  lerGlobalSalvo: () => estadoEmMemoria.conferirGlobal === true,
  gravarGlobal: async (ligado) => {
    const anterior = estadoEmMemoria.conferirGlobal;
    estadoEmMemoria.conferirGlobal = ligado;
    try {
      await gravarEstadoDaMesa();
    } catch (erro) {
      estadoEmMemoria.conferirGlobal = anterior;
      throw erro;
    }
  },
  capturaDisponivel: () => configCasca?.capturarDisponivel === true,
  conferirHabilitado: () => deskConferirLigado(),
});

/** O `start()` fiel do atalho global, uma vez por boot: com o salvo
 *  ligado, a flag ligada e o mundo presente, registra o ⌘⇧C já na abertura. */
let globalConferirAplicado = false;
async function aplicarGlobalConferirSalvo() {
  if (chamadoraEhLateral || globalConferirAplicado) return;
  globalConferirAplicado = true;
  await metodosConfig.carregarConfig().catch(() => null);
  if (configCasca?.capturarDisponivel !== true || estadoEmMemoria.conferirGlobal !== true || !deskConferirLigado()) return;
  void metodosConferir.conferirGlobalSet(true).catch((erro) =>
    registrarChamada('conferirGlobalStart', `falha ao aplicar o atalho salvo: ${erro}`));
}

/** Reaplica o global salvo quando a config muda: desligar `desk.conferir`
 *  solta o registro na hora; religar registra de novo se o salvo está ligado. */
async function reaplicarGlobalConferir() {
  await metodosConferir.conferirGlobalSet(estadoEmMemoria.conferirGlobal === true).catch((erro) =>
    registrarChamada('conferirGlobalReaplicar', `falha ao reaplicar o atalho salvo: ${erro}`));
}

/** Título da aba Caderno (par travado): o núcleo escreve o mesmo texto no
 *  `title` e no `aria-label` da aba, mas no render com o Caderno ativo o
 *  porte entrega o botão só com o aria-label (medido nos despejos dos
 *  dois temas; renderer e núcleo idênticos à fiel). Sincronia mínima:
 *  sem `title`, repõe do aria-label que o núcleo escreveu. */
let sincroniaTituloCadernoInstalada = false;
function sincronizarTituloAbaCaderno() {
  const botao = document.querySelector('#review-tab');
  if (!botao || botao.hasAttribute('title')) return;
  const rotulo = botao.getAttribute('aria-label');
  if (rotulo) botao.setAttribute('title', rotulo);
}
function instalarSincroniaTituloAbaCaderno() {
  if (typeof document === 'undefined' || !document.body || typeof MutationObserver === 'undefined') return;
  if (sincroniaTituloCadernoInstalada) return;
  sincroniaTituloCadernoInstalada = true;
  /** @type {MutationObserver | null} */
  let obsBotao = null;
  const ligarNoBotao = (/** @type {Element} */ botao) => {
    sincronizarTituloAbaCaderno();
    obsBotao?.disconnect();
    obsBotao = new MutationObserver(sincronizarTituloAbaCaderno);
    obsBotao.observe(botao, {attributes: true, attributeFilter: ['aria-label', 'title']});
  };
  const existente = document.querySelector('#review-tab');
  if (existente) {
    ligarNoBotao(existente);
  } else {
    const descoberta = new MutationObserver(() => {
      const achado = document.querySelector('#review-tab');
      if (!achado) return;
      descoberta.disconnect();
      ligarNoBotao(achado);
    });
    descoberta.observe(document.body, {childList: true, subtree: true});
  }
  registrarReal('tituloAbaCaderno', 'sincronia title←aria-label da aba Caderno instalada');
}

/** Largura do corpo rolável do painel de Backup (micro-fatia Lote 1 /
 *  item 2, achado de `investiga-titlebar-e-backup`): em `backup-previa`,
 *  `.mesa-bkp-body` (`overflow:auto; padding:16px 20px`) transborda sob
 *  `:where(*){scrollbar-width:thin}`, reservando 11px de barra clássica
 *  no Chromium da fiel (503px) × 13px na WKWebView (501px, propagando
 *  −2px em 31 CAIXA). Com
 *  gate `plataformaUsaCorrecoesWebKit` para deixar `win32` intacto:
 *  enquanto `scrollHeight > clientHeight` e `respiro = offsetWidth -
 *  clientWidth > 11`, ajusta `paddingRight` para `20 - (respiro - 11)` px
 *  (calha 13px → `18px`); sem barra ou com `respiro <= 11`, limpa o
 *  inline para manter os `20px` do CSS. */
function ajustarLarguraCorpoBackup(corpo, plataforma) {
  if (!corpo || !plataformaUsaCorrecoesWebKit(plataforma)) return;
  const transborda = corpo.scrollHeight > corpo.clientHeight;
  const respiro = corpo.offsetWidth - corpo.clientWidth;
  const desejado = transborda && respiro > 11 ? `${Math.max(0, 28 - (respiro - 11))}px` : '';
  if (corpo.style.paddingRight !== desejado) corpo.style.paddingRight = desejado;
}

/** Liga o ajuste de largura quando `#mesa-backup-panel .mesa-bkp-body`
 *  surge no DOM e o mantém em abertura/fechamento do painel, mutações
 *  de conteúdo e redimensionamento (sem `style` em `attributeFilter` e
 *  com guarda de valor igual em `ajustarLarguraCorpoBackup` para impedir
 *  laço com os próprios observadores). No `win32` (WebView2/Chromium)
 *  nada é ligado. */
function aplicarAjusteLarguraCorpoBackup(plataforma) {
  if (!plataformaUsaCorrecoesWebKit(plataforma)) return false;
  if (typeof document === 'undefined' || !document.body) return false;
  if (document.body.dataset.shimBackupLargura) return true;
  document.body.dataset.shimBackupLargura = '1';
  const reajustarAtual = () => {
    const corpo = document.querySelector('#mesa-backup-panel .mesa-bkp-body');
    if (corpo) ajustarLarguraCorpoBackup(corpo, plataforma);
  };
  const ligarCorpoBackup = (/** @type {HTMLElement} */ corpo) => {
    if (!corpo || corpo.dataset.shimBackupCorpo) return;
    corpo.dataset.shimBackupCorpo = '1';
    ajustarLarguraCorpoBackup(corpo, plataforma);
    new MutationObserver(() => ajustarLarguraCorpoBackup(corpo, plataforma)).observe(corpo, {
      childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class', 'open'],
    });
    const painel = /** @type {HTMLElement | null} */ (typeof corpo.closest === 'function' ? corpo.closest('#mesa-backup-panel') : null);
    if (painel && !painel.dataset.shimBackupPainel) {
      painel.dataset.shimBackupPainel = '1';
      new MutationObserver(reajustarAtual).observe(painel, {
        attributes: true, attributeFilter: ['open'],
      });
    }
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => ajustarLarguraCorpoBackup(corpo, plataforma)).observe(corpo);
    }
  };
  const procurarCorpoBackup = () => {
    const corpo = document.querySelector('#mesa-backup-panel .mesa-bkp-body');
    if (corpo) ligarCorpoBackup(corpo);
  };
  procurarCorpoBackup();
  /* `#mesa-backup-panel` nasce como filho direto de `document.body`: sem
     `subtree: true` não acorda em cada mensagem do chat ou página de PDF, e
     segue ligado porque o painel pode ser desmontado e criado de novo. */
  new MutationObserver(procurarCorpoBackup).observe(document.body, {childList: true});
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('resize', reajustarAtual);
  }
  registrarReal('backupLargura', 'ajuste de largura do corpo do Backup ligado (respiro clássico 11px da fiel)');
  return true;
}

/* ---- Config/i18n, atalhos e provedores (B.6): fábricas em
   config-metodos.mjs, atalhos-shim.mjs e provedores-shim.mjs. O estado e o
   idioma moram aqui; `dadosIniciais` segue como o caminho legado B.1–B.5
   quando o Rust não devolve um config.json isolado. ---- */

/** Aplica um patch ao estado em memória e persiste no disco isolado.
 *  R10: a escrita passa pelo watchdog do save (nunca lança, como o
 *  `patchState` fiel, que persiste na hora — `main.cjs:328`). */
async function aplicarPatchEstado(/** @type {Record<string, unknown>} */ patch) {
  await persistirGgbDaMateriaAtual();
  estadoEmMemoria = {...estadoEmMemoria, ...patch};
  await gravarMudancaAvulsa('aplicarPatchEstado', false);
}

/** O aviso da config ilegível no payload do `init` (`boot-ipc-host.mts:80`):
 *  o Rust o entrega uma vez por execução.
 *  @param {Record<string, any>} dados */
async function comAvisoDeConfig(dados) {
  /* Lido pela lateral, o aviso não apareceria na Mesa. */
  if (chamadoraEhLateral) return dados;
  const aviso = /** @type {any} */ (await invoke('casca_config_aviso').catch(() => null));
  if (aviso?.file) Object.assign(dados, {corruptConfigBackup: aviso.file, ...(aviso.recovered ? {corruptConfigRecovered: true} : {})});
  return dados;
}

/** Os dados iniciais no modo legado (B.1), com as gentilezas do init antigo. */
async function dadosLegadosB1(/** @type {Record<string, any>} */ estadoSalvo) {
  /* B.11 fatia 13 (B1): o restore do estudo limpa e autoriza, como no
     `initialData` fiel — idempotente com o do `construirDadosIniciais`. */
  estadoSalvo.study = await conjuntoXopp.limparEAutorizarRestaurado(estadoSalvo.study || {});
  const dados = await dadosIniciais(estadoSalvo, typeof configCasca?.pdf === 'string' ? configCasca.pdf : null, fatosDoTutor());
  dados.config.vaultPath = configCasca?.dir || '';
  const cursoLegado = dados.courses.find((/** @type {any} */ curso) => curso?.id === 'curso-b1');
  if (cursoLegado) cursoLegado.path = configCasca?.dir || '';
  return dados;
}

/** A meta do tutor fake sobre os dados montados (o que o `init` antigo fazia). */
async function comMetaTutorB6(/** @type {any} */ dados) {
  if (!tutorLigado()) return dados;
  const session = typeof sessaoAtualVar.path === 'string' && sessaoAtualVar.path
    ? sessaoAtualVar.path
    : (typeof dados.session === 'string' && dados.session ? dados.session : DESCRITOR_TUTOR);
  const sessions = Array.isArray(dados.sessions) && dados.sessions.length ? dados.sessions : [sessaoDoTutor()];
  return {
    ...dados,
    session,
    sessions,
    ...(await metaTutor([])),
  };
}

/** Confirmação nativa do macOS pela costura do Rust (fallback: confirm).
 *  O `cancelar` localizado do pedido vai junto (sem ele o Rust caía no
 *  "Cancelar" fixo dele); o comando devolve o bool direto — aceitar
 *  também o `{confirmado}` dos fakes antigos não muda o caminho real. */
async function confirmarNativoB6(/** @type {{titulo: string, mensagem: string, confirmar: string, cancelar?: string}} */ pedido) {
  try {
    const resposta = /** @type {any} */ (await invoke('casca_confirmar', {
      titulo: pedido.titulo, mensagem: pedido.mensagem, confirmar: pedido.confirmar,
      cancelar: typeof pedido.cancelar === 'string' && pedido.cancelar ? pedido.cancelar : null,
    }));
    return resposta === true || resposta?.confirmado === true;
  } catch {
    return typeof window.confirm === 'function'
      ? window.confirm(`${pedido.titulo}\n\n${pedido.mensagem}`)
      : false;
  }
}

/* ---- Aba Livre (B.11 fatia 19): sessões e materiais sobre o `free` do
   estado isolado; os bytes dos materiais vão para
   `<casca>/free/<sessao>/materials/` pelos comandos Rust da fatia. ---- */

/** O `newSession` do apoio já embrulhado (sem a interceptação livre), para
 *  alocar a sessão nativa de uma conversa livre na loja do tutor fake. @type {any} */
let novoCaminhoTutorApoio = null;

/** Uint8Array → base64 (o `casca_free_material_gravar` fala base64). @param {Uint8Array} bytes @returns {string} */
function bytesParaBase64(bytes) {
  let binario = '';
  const pedaco = 0x8000;
  for (let i = 0; i < bytes.length; i += pedaco) {
    binario += String.fromCharCode(...bytes.subarray(i, i + pedaco));
  }
  return btoa(binario);
}

/** SHA-256 hex de bytes (materiais da Livre e prévia do material). @param {Uint8Array} bytes @returns {Promise<string>} */
async function sha256HexBytes(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Persiste o estado corrente no disco isolado, logando a falha sem lançar. */
async function gravarEstadoImediato19() {
  try {
    await gravarEstadoDaMesa();
  } catch (erro) {
    registrarChamada('livre.gravarEstado', `falha ao gravar o estado: ${erro}`);
  }
}

/* O `live.deferredPersist` fiel (`desk-guards-host.cjs:31`): persist pedido
   durante uma mutação Livre só roda quando ela termina. */
let persistirAdiadoLivre = false;
let aplicandoRestauro = false;
/** @template T @param {() => Promise<T>} run @returns {Promise<T>} */
async function semGravarATela(run) {
  aplicandoRestauro = true;
  try { return await run(); } finally { aplicandoRestauro = false; }
}

const livreSessoes = criarSessoesLivres({
  gravarEstado: async (/** @type {any} */ bruto) => {
    estadoEmMemoria = {...estadoEmMemoria, free: bruto};
    await gravarEstadoDaMesa();
  },
  aoEncerrarMutacao: () => encerrarMutacaoLivre(),
  aoRenomearSessao: () => persistirMesa(),
  textosOcupado: () => (idioma === 'en'
    ? {operacao: 'Wait for the operation in progress to finish.', troca: 'Wait for the session switch to finish.'}
    : {operacao: 'Aguarde a operação em andamento terminar.', troca: 'Aguarde a troca de sessão terminar.'}),
  agoraIso: () => new Date(relogioProvaMs ?? Date.now()).toISOString(),
  novoId: () => crypto.randomUUID(),
  novoCaminhoNativo: async (/** @type {string} */ engine, /** @type {string} */ sessionId) => {
    if (tutorLigado() && novoCaminhoTutorApoio) {
      /* Só o caminho nativo interessa aqui: `alocarCaminho` evita esperar
         catálogo e Zen no boot da aba Livre. */
      const dados = await novoCaminhoTutorApoio({engine, alocarCaminho: true, cursoId: ID_LIVRE});
      if (dados && typeof dados.session === 'string' && dados.session) return dados.session;
    }
    return `free-session:${sessionId}`;
  },
  enginePadrao: () => 'opencode',
  enginesVisiveis: () => ['opencode'],
  registrarReal, registrarChamada,
  rotuloPadrao: idioma === 'en' ? 'Explore session' : 'Sessão livre',
  aoEntrarSessao: (/** @type {any} */ registro) => {
    const caminho = registro?.nativePath;
    if (!tutorLigado() || typeof caminho !== 'string' || !ehCaminhoDeConversaNativa(caminho)) return;
    const idSessao = uuidDoCaminhoConversa(caminho);
    trocarSessaoAtual({
      id: idSessao, nativeSessionId: '', path: caminho, file: caminho,
      label: registro.title || registro.id, engine: 'opencode',
      origin: 'mesa', started: Date.parse(registro.createdAt) || 0, at: Date.parse(registro.updatedAt) || 0,
      preview: '', model: '',
    });
    void sessoes.lerRegistro(caminho).then((registroDescritor) => {
      if (!registroDescritor || sessaoAtualVar.path !== caminho) return;
      sessaoAtualVar = {
        ...sessaoAtualVar,
        id: registroDescritor.id || idSessao,
        nativeSessionId: registroDescritor.nativeSessionId ?? '',
        preview: typeof registroDescritor.preview === 'string' ? registroDescritor.preview : sessaoAtualVar.preview,
        model: typeof registroDescritor.model === 'string' ? registroDescritor.model : sessaoAtualVar.model,
        ...(Number.isFinite(registroDescritor.started) ? {started: registroDescritor.started} : {}),
      };
    }).catch(() => {});
  },
});

const livreMateriais = criarMateriaisLivres(livreSessoes, {
  tutorOcupado: () => tradutorTutor.ocupado(),
  escolherPdf: async () => {
    /* O título do catálogo `free.dialog.openPdf` (free-host.cjs:41),
       no idioma resolvido da casca. */
    const titulo = idiomaResolvidoDaCasca() === 'en' ? 'Open a PDF in the Explore session' : 'Abrir PDF na sessão Livre';
    const resposta = /** @type {any} */ (await invoke('casca_escolher', {tipo: 'pdf', titulo}));
    return resposta && typeof resposta.caminho === 'string' && resposta.caminho ? resposta.caminho : null;
  },
  lerBytesPdf: async (/** @type {string} */ caminho) => bytesB64Executor(await invoke('ler_pdf', {caminho, finalidade: 'chat-contar'})),
  codificarB64: bytesParaBase64,
  gravarMaterial: (/** @type {any} */ pedido) => invoke('casca_free_material_gravar', {
    dirCasca: configCasca?.dir || '', sessaoId: pedido.sessaoId, nome: pedido.nome, base64: pedido.base64,
  }),
  apagarMaterial: (/** @type {string} */ caminho) => invoke('casca_free_material_apagar', {
    dirCasca: configCasca?.dir || '', caminho,
  }),
  sha256Hex: sha256HexBytes,
  novoId: () => crypto.randomUUID(),
  agoraIso: () => new Date(relogioProvaMs ?? Date.now()).toISOString(),
  registrarReal, registrarChamada, registrarLogFiel,
  /* D2 (B.11): a janela escondida do porte gera o PDF (createPDF do
     WKWebView sobre a página de impressão fiel); o curso e a cópia moram
     nos comandos Rust confinados de livre/promocao. */
  gerarPdf: (/** @type {any} */ pedido) => invoke('casca_material_gerar_pdf', {
    titulo: pedido.title, markdown: pedido.markdown,
    modelo: pedido.model ?? null,
    opcoesJson: pedido.options ? JSON.stringify(pedido.options) : null,
    contexto: pedido.context || '',
  }),
  gravarMaterialCurso: (/** @type {any} */ pedido) => invoke('casca_curso_material_gravar', {
    cursoId: pedido.cursoId, nome: pedido.nome, conteudoBase64: pedido.base64,
  }),
  apagarMaterialCurso: (/** @type {any} */ pedido) => invoke('casca_curso_material_apagar', {
    cursoId: pedido.cursoId, caminho: pedido.caminho,
  }),
  copiarMaterialCurso: (/** @type {any} */ pedido) => invoke('casca_livre_material_copiar', {
    sessaoId: pedido.sessaoId, nomeOrigem: pedido.nomeOrigem, cursoId: pedido.cursoId,
  }),
  resolverCursoSalvar: async () => {
    await metodosConfig.carregarConfig().catch(() => null);
    /* Antes da primeira troca de matéria o `activeCourseId` ainda é o sintético:
       vale a matéria que está na tela. */
    const {id} = cursoAtualB7();
    if (!id || id === ID_LIVRE) return null;
    /* `free-host.cjs:84`: `courses().find(c=>c.id===courseId())` sobre o
       `live.courses` mesclado (inclui a matéria descoberta no cofre). */
    const curso = metodosConfig.cursosAtuais().find((/** @type {any} */ item) => item && item.id === id);
    if (curso) return {id: String(curso.id), nome: String(curso.name || ''), name: String(curso.name || ''), path: String(curso.path || '')};
    return {id, nome: 'Curso B.1', name: 'Curso B.1', path: ''};
  },
  listarCursos: async () => {
    await metodosConfig.carregarConfig().catch(() => null);
    /* `free-host.cjs:98`: `courses().find(c=>c.id===payload?.courseId)` sobre
       o `live.courses` mesclado (a descoberta do cofre aparece aqui). */
    return metodosConfig.cursosAtuais()
      .filter((/** @type {any} */ curso) => curso && curso.id !== ID_LIVRE)
      .map((/** @type {any} */ curso) => ({
        id: String(curso.id), nome: String(curso.name || ''), name: String(curso.name || ''), path: String(curso.path || ''),
      }));
  },
  lerConfigJson: async () => {
    /* `casca_config_ler` embrulha a config em `.config` (com existe/
       vault_existe); sem desembrulhar, a promoção grava o embrulho. */
    const lida = /** @type {any} */ (await invoke('casca_config_ler').catch(() => null));
    return /** @type {any} */ (lida?.config ?? null);
  },
  gravarConfigJson: async (/** @type {any} */ config) => {
    try {
      await invoke('casca_config_gravar', {configJson: JSON.stringify(config)});
    } catch (erro) {
      const mensagem = mensagemDoErroInvoke(erro);
      const code = erro && typeof erro === 'object' && typeof erro.code === 'string' && erro.code ? erro.code : '';
      throw Object.assign(new Error(mensagem), code ? {code} : {});
    }
  },
  lerDesk: () => JSON.parse(JSON.stringify(estadoEmMemoria)),
  /* O `systemLocale` fiel (main.cjs:329): LEARNING_DESK_LOCALE ou o
     locale do SO resolvido no Rust (`casca_config.systemLocale`);
     sem ele o renderer caía em inglês mesmo com navigator pt-BR
     (caso B da varredura, 14/12). */
  systemLocale: () => configCasca?.systemLocale || localeSistema,
  gravarDesk: async (/** @type {any} */ desk) => {
    /* O `free` vivo é da loja de sessões; o desk gravado aqui não o regride.
       O snapshot pré-commit da promoção ainda não é o estado vivo da matéria
       nova: não grava o cache do GeoGebra com o desenho antigo. */
    estadoEmMemoria = {...desk, free: estadoEmMemoria.free};
    await gravarEstadoDaMesa(false);
  },
  limparRascunhoCurso: async (/** @type {any} */ draftId) => {
    if (!draftId) return;
    const escopo = escopoPreviaMaterial();
    const chave = chaveRascunhoPdf(escopo.courseId, escopo.session);
    const atuais = estadoEmMemoria.pdfDrafts && typeof estadoEmMemoria.pdfDrafts === 'object' && !Array.isArray(estadoEmMemoria.pdfDrafts)
      ? estadoEmMemoria.pdfDrafts : null;
    let mudou = false;
    if (atuais && atuais[chave] && atuais[chave].id === draftId) {
      const proximo = {...atuais};
      delete proximo[chave];
      estadoEmMemoria = {...estadoEmMemoria, pdfDrafts: proximo};
      mudou = true;
    }
    if (estadoEmMemoria.pdfDraft && estadoEmMemoria.pdfDraft.id === draftId) {
      estadoEmMemoria = {...estadoEmMemoria, pdfDraft: null};
      mudou = true;
    }
    if (mudou) await gravarEstadoImediato19();
  },
  lembrarModeloPdf: async (/** @type {any} */ escolha) => {
    /* O `rememberPdfModel` fiel (`course-state-host.cjs:203-213`): valida o
       modelo, normaliza as opções, grava `pdfModels[<chave>]` e chama o
       `persist()` da mesa (adiado se estiver dentro de mutação Livre). */
    const modelo = escolha && typeof escolha === 'object' ? escolha.model : undefined;
    const opcoes = escolha && typeof escolha === 'object' ? escolha.options : undefined;
    if (!isKnownModel(modelo)) return;
    const id = modelId(modelo);
    const chave = chaveModeloPdf();
    const proximo = {...(estadoEmMemoria.pdfModels && typeof estadoEmMemoria.pdfModels === 'object' ? estadoEmMemoria.pdfModels : {})};
    delete proximo[chave];
    proximo[chave] = {model: id, options: normalizeOptions(id, opcoes)};
    estadoEmMemoria = {...estadoEmMemoria, pdfModels: sanitizeMemory(proximo)};
    await persistirMesa();
  },
  aoMaterialLivreGerado: async (/** @type {any} */ entrada) => {
    /* O `focusFreeMaterial(saved.material); persist();` fiel
       (`free-host.cjs:75-76` → `free-session-host.cjs:184-192,135-156`):
       foca o primeiro leitor (no máximo dois), limpa o open lembrado e refaz
       o quadro com materiais disponíveis e atividades. */
    await focarEPersistirMaterialLivre(entrada);
  },
  dadosCorrentes: () => dadosMesaCorrente(),
  lerEstadoLivrePromocao: () => {
    const registro = livreSessoes.ativo();
    const entrada = registro && estadoEmMemoria.free?.sessions && typeof estadoEmMemoria.free.sessions === 'object'
      ? estadoEmMemoria.free.sessions[registro.id] || {} : {};
    return {entrada, estadoVivo: estadoEmMemoria};
  },
  limparEstudoPromocao: (/** @type {unknown} */ estudo) => conjuntoXopp.limparEstudo(estudo),
  previaSessaoPromocao: (/** @type {string} */ nativePath) => {
    const registro = livreSessoes.ativo();
    if (registro && sessaoAtualVar.path === nativePath && typeof sessaoAtualVar.preview === 'string') return sessaoAtualVar.preview;
    const layout = registro && estadoEmMemoria.free?.sessions?.[registro.id];
    return layout && typeof layout.preview === 'string' ? layout.preview : '';
  },
  atualizarTitulo: async (/** @type {string} */ nome) => { await livreSessoes.renomear(nome); },
  escolherPastaPromocao: async () => {
    const resposta = /** @type {any} */ (await invoke('casca_escolher', {tipo: 'pasta', titulo: 'Onde criar a nova matéria?', campo: 'promocao'}));
    return resposta && typeof resposta.caminho === 'string' && resposta.caminho ? resposta.caminho : null;
  },
  novoCursoId: () => crypto.randomUUID(),
  prepararPromocao: (/** @type {any} */ pedido) => invoke('casca_livre_promover_preparar', {
    sessaoId: pedido.sessaoId, parentDir: pedido.parentDir,
    nomePastaBase: pedido.nomePastaBase, materiais: pedido.materiais,
  }),
  lerPlanoPromocao: (/** @type {string} */ token) => invoke('casca_livre_promover_plano', {token}),
  commitPromocao: (/** @type {string} */ token) => invoke('casca_livre_promover_commit', {token}),
  desfazerPromocaoDisco: (/** @type {string} */ token) => invoke('casca_livre_promover_desfazer', {token}),
  conferirDesfazerPromocao: (/** @type {string} */ token) => invoke('casca_livre_promover_desfazer', {token, conferir: true}),
  lerAlvoPromocao: (/** @type {string} */ caminho) => invoke('casca_livre_promover_alvo', {caminho}),
  conferirPlanoPromocao: (/** @type {string} */ token) => invoke('casca_livre_promover_conferir', {token}),
  devolverPalcoPromocao: (/** @type {string} */ token) => invoke('casca_livre_promover_devolver', {token}),
  esquecerPlanoPromocao: (/** @type {string} */ token) => invoke('casca_livre_promover_esquecer', {token}),
  listarPlanosPromocao: () => invoke('casca_livre_promover_listar'),
  migrarPlanoPromocaoLegado: (/** @type {string} */ token) => invoke('casca_livre_promover_legado', {token}),
  abrirDiario: (/** @type {any} */ pedido) => invoke('casca_livre_diario_abrir', {
    token: pedido.token, arquivos: pedido.arquivos, registro: pedido.registro,
  }),
  marcarDiario: (/** @type {string} */ token, /** @type {string} */ fase) => invoke('casca_livre_diario_marcar', {
    token, fase,
  }),
  restaurarDiario: (/** @type {string} */ token) => invoke('casca_livre_diario_restaurar', {token}),
  /* O boot da 1.5.3 lê o `desk.json` depois da varredura; o porte já o leu. A
     falha sobe: seguir com a memória antiga a gravaria por cima do restaurado. */
  recarregarEstadoRestaurado: async () => {
    const lido = /** @type {any} */ (await invoke('casca_config'));
    hidratarEstadoSalvo(lido.estadoJson);
    await autorizarEstudoRestaurado();
  },
  devolverEstadoVivo: (/** @type {any} */ deskAntes) => {
    estadoEmMemoria = {...deskAntes, free: estadoEmMemoria.free};
  },
  naVezDaConfig: (/** @type {() => Promise<any>} */ acao) => metodosConfig.naVezDaConfig(acao),
  concluirDiario: (/** @type {string} */ token) => invoke('casca_livre_diario_concluir', {token}),
  listarDiarios: () => invoke('casca_livre_diarios_listar'),
  adotarPromocao: async (/** @type {any} */ alvo) => {
    /* A adoção pós-commit fiel (`free-promotion-host.cjs:155-168`):
       `courseStates[novo]`, `applyCourse` (layout/estudo/ggb do courseState
       novo), `ggbCache.persist` e `persist()` — adiado pelo freeMutate.
       `stopBridge('promoção da aba Livre para matéria')` (`:166`) primeiro. */
    invalidarConnectTutor?.('promoção da aba Livre para matéria');
    escopoLegadoVar = null;
    await turnoPrincipal.aguardar();
    turnoPrincipal.reiniciarServico?.();
    await metodosConfig.adotarConfigPromovida(alvo.configAtualizada);
    cursoAntesDoLivre = null;
    const idPromovido = String(alvo.cursoId || '');
    const salvo = sanitizarEstadoCurso(alvo.courseState || {});
    const ggbPromovido = (await ggbCache.read(idPromovido)) || salvo.ggbBase64 || '';
    const courseStates = {...(estadoEmMemoria.courseStates || {}), [idPromovido]: salvo};
    const base = aplicarCursoDoRestauroFiel({...estadoEmMemoria, courseStates}, idPromovido, salvo.session, ggbPromovido);
    estadoEmMemoria = {
      ...base,
      courseId: idPromovido, activeCourseId: idPromovido, ggbBase64: ggbPromovido,
      activeSession: alvo.sessaoToken || estadoEmMemoria.activeSession || '',
      activeFreePdf: null,
      courseStates,
    };
    await ggbCache.persist(idPromovido, ggbPromovido);
    resetarGgbRestored();
    await persistirMesa();
  },
});

/** Os campos de layout da sessão/mesa corrente, para persistir a livre. */
function snapshotEstadoLivre() {
  const registroAtivo = livreSessoes.ativo();
  const quadroVivo = estadoEmMemoria.quadro && typeof estadoEmMemoria.quadro === 'object'
    ? estadoEmMemoria.quadro[`free:${registroAtivo?.id || ''}`] : null;
  return {
    draft: typeof estadoEmMemoria.draft === 'string' ? estadoEmMemoria.draft : '',
    nativePath: registroAtivo?.nativePath || '',
    /* Prévia do descritor corrente (o `previewFile` fiel lê o arquivo
       da conversa; aqui a fonte é o descritor do tutor fake) e a peça
       aberta lembrada do quadro (o `quadro[free:<id>].open` fiel). */
    preview: registroAtivo && sessaoAtualVar.path === registroAtivo.nativePath
      && typeof sessaoAtualVar.preview === 'string' ? sessaoAtualVar.preview : '',
    quadroOpen: typeof quadroVivo?.open === 'string' ? quadroVivo.open : '',
    pdfs: estadoEmMemoria.pdfs, tabs: estadoEmMemoria.tabs || null, pdfRotations: estadoEmMemoria.pdfRotations,
    pdfPapers: estadoEmMemoria.pdfPapers || null,
    study: estadoEmMemoria.study, referenceVisible: estadoEmMemoria.referenceVisible,
    chatWidth: estadoEmMemoria.chatWidth, calcHeight: estadoEmMemoria.calcHeight,
    pdfSplit: estadoEmMemoria.pdfSplit,
    ggbBase64: typeof estadoEmMemoria.ggbBase64 === 'string' ? estadoEmMemoria.ggbBase64 : '',
  };
}

/* R9: a peça aberta na aba do quadro da sessão ativa (`free:<id>.open`
   fiel, que o host do quadro grava no estado); vazia quando não há. */
function quadroOpenDaSessaoAtiva() {
  const id = livreSessoes.ativo()?.id;
  const quadro = estadoEmMemoria.quadro;
  const entrada = id && quadro && typeof quadro === 'object' && !Array.isArray(quadro)
    ? quadro[`free:${id}`]
    : null;
  return entrada && typeof entrada.open === 'string' ? entrada.open : '';
}

/* R9: o abridor preguiçoso sobre a loja de atividades e as sessões livres —
   a troca para a Livre reaproveita a hidratação do switch de matérias. */
let abridorQuadro9 = null;
function obterAbridorQuadro9() {
  if (abridorQuadro9) return abridorQuadro9;
  abridorQuadro9 = criarAbridorQuadro({
    loja: obterCartaoB7().lojaAtividades,
    livre: {
      listar: () => livreSessoes.listar(),
      ligadasDe: (/** @type {string} */ id) => livreSessoes.ligadasDe(id),
      vincularSessao: (/** @type {string} */ id, /** @type {any} */ fonte) => livreSessoes.vincularSessao(id, fonte, false),
      criarSessao: async () => {
        if (estadoEmMemoria.courseId !== ID_LIVRE) {
          await persistirCursoDaMesa();
          registrarCursoAntesDoLivre();
        }
        const registro = await livreSessoes.criarRegistro();
        await aplicarHidratacaoLivre(registro);
        return registro;
      },
      hidratarSessao: async (/** @type {any} */ registro) => {
        if (estadoEmMemoria.courseId !== ID_LIVRE) {
          await persistirCursoDaMesa();
          registrarCursoAntesDoLivre();
        }
        await aplicarHidratacaoLivre(registro);
      },
      esperarMutacao: () => livreSessoes.esperarMutacao(),
      comMutacao: (/** @type {string} */ rotulo, /** @type {any} */ fn) => livreSessoes.comMutacao(rotulo, fn),
      comNavegacao: (/** @type {any} */ fn) => livreSessoes.comNavegacao(fn),
    },
    invalidarConnect: (/** @type {string} */ motivo, /** @type {{estacionar?: boolean, silencioso?: boolean}} */ opcoes) => { invalidarConnectTutor?.(motivo || 'abrir quadro da matéria na aba Livre', opcoes); escopoLegadoVar = null; },
    cursoCorrente: () => ({
      courseId: String(estadoEmMemoria.courseId || estadoEmMemoria.activeCourseId || 'curso-b1'),
      session: sessaoB7(),
    }),
    persistir: () => persistirMesa(),
    dadosIniciais: () => dadosMesaCorrente(),
    quadro: {
      ler: () => {
        const quadro = estadoEmMemoria.quadro;
        return quadro && typeof quadro === 'object' && !Array.isArray(quadro) ? quadro : {};
      },
      gravar: async (/** @type {any} */ quadro) => {
        estadoEmMemoria = {...estadoEmMemoria, quadro};
      },
    },
    agora: () => relogioProvaMs ?? Date.now(),
  });
  return abridorQuadro9;
}

/** O `availableFreeMaterials` fiel (`free-session-host.cjs:22-24`): materiais
 * cujo caminho existe, conferido pelo stat confinado `casca_stat_simples`. */
async function materiaisLivresDisponiveis(materiais) {
  const disponiveis = [];
  for (const material of Array.isArray(materiais) ? materiais : []) {
    if (typeof material?.path === 'string' && material.path && (await statExecutor12(material.path)) !== null) {
      disponiveis.push(material);
    }
  }
  return disponiveis;
}

/** As peças com `pieceCallId` da conversa em ordem reversa, sem repetir id
 * (o trecho de `restoreFreeQuadro`, `free-session-host.cjs:95-103`). */
async function pecasLivresDaConversa(nativePath) {
  if (!nativePath) return [];
  try {
    const atividades = await obterCartaoB7().lojaAtividades.listar(nativePath);
    return [...new Set((Array.isArray(atividades) ? atividades : []).slice().reverse()
      .filter((item) => item?.pieceCallId).map((item) => item.id))].map((id) => ({id}));
  } catch {
    return [];
  }
}

/** O `restoreFreeQuadro` fiel (`free-session-host.cjs:95-103`): materiais
 * disponíveis + peças da conversa + `restoreQuadro` com a aba lembrada e o
 * leitor só quando não há peça lembrada. */
async function montarQuadroLivre(registro, leitorPath, materiais = null) {
  const disponiveis = materiais ?? await materiaisLivresDisponiveis(registro.materials);
  const pecas = await pecasLivresDaConversa(registro.nativePath);
  const chave = `free:${registro.id}`;
  const quadroAtual = estadoEmMemoria.quadro && typeof estadoEmMemoria.quadro === 'object' && !Array.isArray(estadoEmMemoria.quadro)
    ? estadoEmMemoria.quadro : {};
  const lembrado = typeof quadroAtual[chave]?.open === 'string' ? quadroAtual[chave].open : '';
  return restoreQuadro([...disponiveis, ...pecas], lembrado, lembrado.startsWith('act-') ? undefined : leitorPath);
}

/** O `focusFreeMaterial` (`free-session-host.cjs:184-192`), com as abas no
 * lugar do corte em dois leitores: o material no índice pedido e,
 * no índice 0, limpa a peça lembrada de `quadro[free:<id>].open`. */
function focarMaterialLivre(material, indice = 0) {
  if (!material || typeof material.path !== 'string' || !material.path) return;
  const atuais = Array.isArray(estadoEmMemoria.pdfs) ? estadoEmMemoria.pdfs : [null, null];
  const leitores = [...atuais];
  while (leitores.length <= indice) leitores.push(null);
  const anterior = leitores[indice];
  leitores[indice] = {path: material.path, page: 1, zoom: 1, rotation: 0, scrollX: 0, scrollY: 0, invert: false, minimized: false};
  /* O PDF que estava ali continua numa aba: guarda a página dele. */
  const repetido = leitores.findIndex((p, i) => i !== indice && p?.path === material.path);
  if (repetido >= 0) leitores[repetido] = anterior?.path === material.path ? null : anterior;
  else if (anterior?.path) leitores.push(anterior);
  const tabs = indice === 0 && estadoEmMemoria.tabs ? {...estadoEmMemoria.tabs, active: pdfTabId(material.path)} : estadoEmMemoria.tabs;
  estadoEmMemoria = {...estadoEmMemoria, pdfs: leitores, tabs};
  if (indice !== 0) return;
  const registro = livreSessoes.ativo();
  const quadro = estadoEmMemoria.quadro;
  const chave = registro ? `free:${registro.id}` : '';
  const entrada = chave && quadro && typeof quadro === 'object' && !Array.isArray(quadro) ? quadro[chave] : null;
  if (!entrada || typeof entrada !== 'object') return;
  estadoEmMemoria = {...estadoEmMemoria, quadro: {...quadro, [chave]: {...entrada, open: ''}}};
}

/** Refaz `quadro[free:<id>]` com `restoreFreeQuadro` (`free-session-host.cjs:95-103,152-153`):
 * materiais disponíveis + peças da conversa + `restoreQuadro` com o leitor
 * do primeiro painel. */
async function refazerQuadroLivre(registro) {
  const quadro = await montarQuadroLivre(registro, estadoEmMemoria.pdfs?.[0]?.path);
  const atual = estadoEmMemoria.quadro && typeof estadoEmMemoria.quadro === 'object' && !Array.isArray(estadoEmMemoria.quadro)
    ? estadoEmMemoria.quadro : {};
  estadoEmMemoria = {...estadoEmMemoria, quadro: {...atual, [`free:${registro.id}`]: quadro}};
}

/** O `persistFreeSession` fiel (`free-session-host.cjs:135-156`): refaz o
 * quadro da sessão ativa, regrava o registro no store e o layout no desk. */
async function atualizarSessaoLivre() {
  const registro = livreSessoes.ativo();
  if (!registro) return null;
  await refazerQuadroLivre(registro);
  const atualizado = livreSessoes.atualizarSessao(snapshotEstadoLivre());
  if (atualizado) estadoEmMemoria = {...estadoEmMemoria, free: livreSessoes.brutoEstado()};
  return atualizado;
}

/** `persist()` fiel na Livre (`course-state-host.cjs:84-87`): atualiza a
 * sessão ativa pelo `persistFreeSession` e grava o estado. */
async function persistirSessaoLivre() {
  const atualizado = await atualizarSessaoLivre();
  if (!atualizado) return null;
  await livreSessoes.persistir();
  return atualizado;
}

/** A chave do `pdfModelKey` fiel (`course-state-host.cjs:203`). */
function chaveModeloPdf(estado = estadoEmMemoria) {
  const idCurso = estado.courseId || estado.activeCourseId || '';
  if (idCurso === ID_LIVRE) return `free:${livreSessoes.ativo()?.id || estado.free?.activeId || ''}`;
  return `course:${idCurso}`;
}

/** O `lastPdfModel` fiel (`course-state-host.cjs:204`). */
function ultimoModeloPdf(estado = estadoEmMemoria) {
  const salvo = estado.pdfModels && typeof estado.pdfModels === 'object' ? estado.pdfModels[chaveModeloPdf(estado)] : null;
  return salvo && typeof salvo === 'object' ? salvo : null;
}

/** A chave do rascunho de PDF da matéria no estado do porte: `[courseId, session]`
 *  (o `[scope.courseId, relativo(runtime, session)]` do `pdf-drafts.json` fiel,
 *  `src/study-data/course-materials.cjs:15`). @returns {string} */
function chaveRascunhoPdf(courseId, session) {
  return JSON.stringify([String(courseId || ''), String(session || '')]);
}

/** O `courseMaterials.getDraft` fiel (`src/study-data/course-materials.cjs:37`):
 *  o rascunho da matéria para o escopo `{courseId, session}`, com o
 *  `materialModel.draftModel` aplicado; ausente ou inválido é `null`.
 *  @param {Record<string, any>} estado @param {{courseId?: string, session?: string}} escopo
 *  @returns {Record<string, any> | null} */
function rascunhoCursoAtual(estado, escopo) {
  const drafts = estado && estado.pdfDrafts && typeof estado.pdfDrafts === 'object' && !Array.isArray(estado.pdfDrafts)
    ? estado.pdfDrafts : {};
  const draft = drafts[chaveRascunhoPdf(escopo?.courseId, escopo?.session)];
  return draft && typeof draft === 'object' ? {...draft, ...draftModel(draft)} : null;
}

/**
 * O `courseMaterials.prepareDraft` fiel (`src/study-data/course-materials.cjs:38`)
 * no estado isolado: valida título/Markdown pelos tetos do núcleo e grava o
 * rascunho em `pdfDrafts[chave]` com `draftModel` (modelo/opções/origem).
 * @param {any} escopo @param {{title: string, markdown: string, model: string, options: Record<string, any>, modelSource: string}} pedido
 * @returns {Promise<Record<string, any>>}
 */
async function prepararRascunhoCursoPdf(escopo, {title, markdown, model, options, modelSource}) {
  const titulo = typeof title === 'string' ? title : '';
  if (!titulo.trim() || titulo.length > 120 || typeof markdown !== 'string' || !markdown.trim() || markdown.length > 262144) {
    throw Error(textoMaterialTutorEm(idiomaTutorAtual(), 'badContent'));
  }
  const draft = {id: crypto.randomUUID(), title: titulo.trim(), markdown, ...draftModel({model, options, modelSource})};
  const chave = chaveRascunhoPdf(escopo?.courseId, escopo?.session);
  const atuais = estadoEmMemoria.pdfDrafts && typeof estadoEmMemoria.pdfDrafts === 'object' && !Array.isArray(estadoEmMemoria.pdfDrafts)
    ? estadoEmMemoria.pdfDrafts : {};
  estadoEmMemoria = {...estadoEmMemoria, pdfDrafts: {...atuais, [chave]: draft}};
  await gravarEstadoDaMesa(false);
  return draft;
}

/** O `chatState.capture` fiel (`src/study-data/chat-state.cjs`) sobre o estado vivo. */
function capturarLayoutSessaoCurso(estado, estudoLimpo) {
  const layout = normalizarLayoutCarregado(estado);
  return {
    draft: layout.draft,
    pdfs: Array.isArray(estado.pdfs) ? estado.pdfs.map((/** @type {any} */ item) => item && typeof item === 'object' && !Array.isArray(item) ? {...item} : item) : [],
    tabs: estado.tabs || null,
    pdfRotations: estado.pdfRotations && typeof estado.pdfRotations === 'object' && !Array.isArray(estado.pdfRotations) ? {...estado.pdfRotations} : {},
    pdfPapers: estado.pdfPapers || null,
    study: estudoLimpo && typeof estudoLimpo === 'object' ? {...estudoLimpo} : {},
    referenceVisible: layout.referenceVisible,
    chatWidth: layout.chatWidth,
    calcHeight: layout.calcHeight,
    pdfSplit: layout.pdfSplit,
  };
}

/** A matéria aberta em `courseStates[<curso>]`, que é o que o restauro de um
 * backup e a troca de matéria leem. Só memória; quem chama grava. */
async function guardarCursoNoEstado() {
  const id = estadoEmMemoria.courseId;
  if (!id || id === ID_LIVRE) return;
  const estudoLimpo = await conjuntoXopp.limparEstudo(estadoEmMemoria.study || {});
  /* A matéria trocou durante a espera: os campos soltos já são da outra. */
  if (estadoEmMemoria.courseId !== id) return;
  const anterior = estadoEmMemoria.courseStates?.[id] && typeof estadoEmMemoria.courseStates[id] === 'object'
    && !Array.isArray(estadoEmMemoria.courseStates[id]) ? estadoEmMemoria.courseStates[id] : {};
  const sessao = typeof estadoEmMemoria.session === 'string' ? estadoEmMemoria.session : '';
  const sessions = Array.isArray(anterior.sessions) ? anterior.sessions.slice() : [];
  if (sessao && !sessions.some((/** @type {any} */ item) => item?.path === sessao)) {
    sessions.push({path: sessao, started: relogioProvaMs ?? Date.now(), preview: ''});
  }
  const sessionStudies = {...(anterior.sessionStudies && typeof anterior.sessionStudies === 'object' ? anterior.sessionStudies : {})};
  const sessionLayouts = {...(anterior.sessionLayouts && typeof anterior.sessionLayouts === 'object' ? anterior.sessionLayouts : {})};
  if (sessao) {
    sessionStudies[sessao] = estudoLimpo;
    sessionLayouts[sessao] = capturarLayoutSessaoCurso(estadoEmMemoria, estudoLimpo);
  }
  const entrada = {
    pdfs: estadoEmMemoria.pdfs,
    tabs: estadoEmMemoria.tabs || null,
    materialFolders: estadoEmMemoria.materialFolders || {},
    referenceVisible: estadoEmMemoria.referenceVisible,
    chatWidth: estadoEmMemoria.chatWidth,
    calcHeight: estadoEmMemoria.calcHeight,
    pdfSplit: estadoEmMemoria.pdfSplit,
    draft: estadoEmMemoria.draft,
    study: estudoLimpo,
    pdfRotations: estadoEmMemoria.pdfRotations || {},
    pdfPapers: estadoEmMemoria.pdfPapers || null,
    studyPlan: estadoEmMemoria.studyPlan,
    passivityDismissals: anterior.passivityDismissals,
    sessionStudies,
    sessionLayouts,
    session: sessao,
    sessions,
  };
  estadoEmMemoria = {...estadoEmMemoria, courseStates: {...(estadoEmMemoria.courseStates || {}), [id]: entrada}};
}

/** O ramo de matéria do `persist()` fiel (`course-state-host.cjs:88-95`):
 * atualiza `courseStates[<curso>]`, grava o cache do GeoGebra e o desk. */
async function persistirCursoDaMesa() {
  if (!estadoEmMemoria.courseId || estadoEmMemoria.courseId === ID_LIVRE) return;
  await guardarCursoNoEstado();
  await gravarEstadoComAviso('persist', true);
}

/** O `persist()` fiel (`course-state-host.cjs:82-96`): na Livre pelo
 * `persistFreeSession`; na matéria pelo ramo de curso; dentro de mutação
 * Livre só marca o adiado (`desk-guards-host.cjs:30-31`). */
async function persistirMesa(force = false) {
  if (!force && livreSessoes.mutacaoAtiva()) {
    persistirAdiadoLivre = true;
    return null;
  }
  if (estadoEmMemoria.courseId === ID_LIVRE) return persistirSessaoLivre();
  return persistirCursoDaMesa();
}

/** O `endFreeMutation` fiel (`desk-guards-host.cjs:29-33`): roda o persist
 * adiado no fim da mutação; falha só loga e não derruba a operação. */
async function encerrarMutacaoLivre() {
  if (!persistirAdiadoLivre) return;
  persistirAdiadoLivre = false;
  try {
    if (estadoEmMemoria.courseId === ID_LIVRE) await persistirSessaoLivre();
    else await persistirCursoDaMesa();
  } catch (erro) {
    const mensagem = erro instanceof Error ? erro.message : String(erro);
    registrarChamada('free', `persist adiado falhou: ${mensagem}`);
    /* desk-guards-host.cjs:31: o persist adiado que falha fica no log fiel. */
    registrarLogFiel('free', 'info', `persist adiado falhou: ${mensagem}`);
  }
}

/** O `focusFreeMaterial(...); persist();` fiel dos hosts da Livre
 * (`free-host.cjs:46-47,75-76`; `pdf-host.cjs:59`): foca o material e persiste
 * a sessão pelo caminho do `persistFreeSession`. */
async function focarEPersistirMaterialLivre(material, indice = 0) {
  focarMaterialLivre(material, indice);
  await persistirMesa();
}

/** O `freeWorkspacePayload` fiel (`free-session-host.cjs:174-180`): o payload
 * da sessão Livre com `materials` filtrado por existência (quando há registro). */
async function payloadLivreComMateriaisDisponiveis(payload) {
  if (!payload || typeof payload !== 'object') return payload;
  return {...payload, materials: await materiaisLivresDisponiveis(payload.materials)};
}

/**
 * O `hydrateFreeRecord` fiel (`desk/free-session-host.cjs:104-132`) sobre a
 * loja livre do porte: o patch saneado de `livreSessoes.hidratar`
 * (`sanitizeCourseState` + `deskLayout` com o tema do topo), o `free` vivo
 * atualizado, o quadro restaurado por `restoreFreeQuadro` (`:95-103`:
 * materiais disponíveis por `statExecutor12`, peças com `pieceCallId` da
 * conversa em ordem reversa, `restoreQuadro`) e o primeiro leitor trocado ou
 * limpo como `:115-116`. O `study` limpa e autoriza como no `initialData`.
 * @param {any} registro
 */
async function aplicarHidratacaoLivre(registro) {
  await turnoPrincipal.aguardar();
  turnoPrincipal.reiniciarServico?.();
  const patch = livreSessoes.hidratar(registro, estadoEmMemoria.theme);
  estadoEmMemoria = {...estadoEmMemoria, ...patch, free: livreSessoes.brutoEstado(), session: registro?.nativePath || estadoEmMemoria.session || '', courseId: ID_LIVRE, activeCourseId: ID_LIVRE};
  /* `hydrateFreeRecord` fiel (`free-session-host.cjs:131`): toda troca ou
     hidratação de sessão Livre reseta o quadro como `applyCourse`. Junto do
     estado novo, sem espera entre os dois (o host é síncrono): um comando do
     tutor no meio guardaria nesta sessão o desenho da anterior. */
  resetarGgbRestored();
  const estudoLimpo = await conjuntoXopp.limparEAutorizarRestaurado(estadoEmMemoria.study || {});
  estadoEmMemoria = {...estadoEmMemoria, study: estudoLimpo};
  const materiais = await materiaisLivresDisponiveis(registro.materials);
  const chave = `free:${registro.id}`;
  const entradaQuadro = estadoEmMemoria.quadro && typeof estadoEmMemoria.quadro === 'object' ? estadoEmMemoria.quadro[chave] : undefined;
  const leitor = entradaQuadro ? undefined : estadoEmMemoria.pdfs?.[0]?.path;
  const quadro = await montarQuadroLivre(registro, leitor, materiais);
  const pdfs = Array.isArray(estadoEmMemoria.pdfs) ? estadoEmMemoria.pdfs.slice() : [];
  const selecionado = materiais.find((material) => material.id === quadro.open);
  if (selecionado && selecionado.path !== pdfs[0]?.path) pdfs[0] = {path: selecionado.path, page: 1, zoom: 1};
  else if (!selecionado && pdfs[0]?.path && (await statExecutor12(pdfs[0].path)) === null) pdfs[0] = {path: '', page: 1, zoom: 1};
  estadoEmMemoria = {
    ...estadoEmMemoria,
    pdfs,
    quadro: {...(estadoEmMemoria.quadro && typeof estadoEmMemoria.quadro === 'object' ? estadoEmMemoria.quadro : {}), [chave]: quadro},
  };
}

/** Os dados iniciais da mesa corrente, enriquecidos como no init. */
async function dadosMesaCorrente() {
  const dados = await metodosConfig.construirDadosIniciais();
  const b7Pronto = enriquecerB7(dados);
  await Promise.all([b7Pronto, popularSessoesDoEstado(dados, b7Pronto)]);
  return dados;
}

/** @param {any} dados */
function entregarBibliotecaDoCurso(dados) {
  if (dados?.courseId !== ID_LIVRE && Array.isArray(dados?.library)) {
    concessoesLeitor.concederBiblioteca(dados.library.map((/** @type {any} */ item) => item?.path));
  }
  return dados;
}

/* Caderno/composer (par travado): o pending chaveia pela sessão da
   conversa, mas o `traySave` só grava depois que o connect adota a sessão
   corrente da loja; ler no init com o descritor inicial perdia a bandeja
   (cartão de caderno incluso) na reabertura. Adotar aqui, antes da leitura. */
async function adotarSessaoCorrenteDaLoja() {
  if (sessaoAtualVar.path !== DESCRITOR_TUTOR) return;
  if (estadoEmMemoria.courseId === ID_LIVRE || estadoEmMemoria.activeCourseId === ID_LIVRE) return;
  const caminho = sessoes.caminhoAtualDoCurso(cursoAtualB7().id);
  if (!caminho) return;
  const publico = await sessoes.publicoDeCaminho(caminho);
  if (!publico?.id) return;
  trocarSessaoAtual(publico);
}

/** @param {any} dados */
async function restaurarPendentesDaMesa(dados) {
  try {
    await adotarSessaoCorrenteDaLoja();
    dados.pending = await invoke('casca_pending_ler', {dirCasca: configCasca?.dir || '', sessao: sessaoB7()});
    registrarReal('pendingInit', `itens=${dados.pending?.items?.length || 0} anexos=${dados.pending?.attachments?.length || 0}`);
  } catch (erro) {
    registrarChamada('pendingInit', `falha ao ler a bandeja guardada: ${erro}`);
  }
  await conjuntoXopp.autorizarPendentes(dados.pending);
  return dados;
}

/** A matéria de onde se saiu para a Livre (navegação legada sem matéria na loja). @type {{courseId: string} | null} */
let cursoAntesDoLivre = null;

function registrarCursoAntesDoLivre() {
  cursoAntesDoLivre = {courseId: String(estadoEmMemoria.courseId || '')};
}

/** Aplica a sessão escolhida para um curso ao estado e ao ponteiro vivo.
 * @param {string} cursoId @param {string} caminho */
async function aplicarSessaoDoCurso(cursoId, caminho) {
  estadoEmMemoria = {...estadoEmMemoria, session: caminho};
  await sessoes.gravarSessaoAtual(cursoId, caminho, {gravar: false});
  const publico = await sessoes.publicoDeCaminho(caminho);
  trocarSessaoAtual(publico);
  return publico;
}

/**
 * O ramo de matéria do `applyCourse(id)` fiel (`desk/course-state-host.cjs:148-163`):
 * sanea `courseStates[id]` (`:153`), resolve `resumeSession(saved.session, id)`
 * (`:157`), aplica os campos de `saved` com `deskLayout({...saved, theme:
 * estado.theme})` (`:161-162`) e lê `ggbCache.read(id) || saved.ggbBase64 || ''`
 * + `remember` (`:159-160`); o estudo sai limpo como `cleanStudy` (`:158`) e
 * `resetRestored()` (`:163`) fecha a época do GeoGebra.
 * @param {string} id matéria resolvida
 */
async function aplicarCursoDeMateriaFiel(id) {
  const salvo = sanitizarEstadoCurso(estadoEmMemoria.courseStates?.[id]);
  const sessaoResolvida = await sessoes.resumirSessao(salvo.session, id);
  /* Só a sessão viva muda: o `applyCourse` fiel não escreve em
     `courseStates`; a lista da matéria é do próximo `persist()`. */
  const [publicoSessao, ggbEmCache] = await Promise.all([
    sessoes.publicoDeCaminho(sessaoResolvida),
    ggbCache.read(id),
  ]);
  trocarSessaoAtual(publicoSessao);
  registrarReal('restauroSessao', sessaoResolvida === salvo.session
    ? `retomada ${sessaoResolvida}`
    : `nova ${sessaoResolvida} (salva=${JSON.stringify(salvo.session || '')})`);
  estadoEmMemoria = aplicarCursoDoRestauroFiel(estadoEmMemoria, id, sessaoResolvida, ggbEmCache);
  ggbCache.remember(id, ggbEmCache || salvo.ggbBase64 || '');
  estadoEmMemoria = {...estadoEmMemoria, courseId: id, activeCourseId: id};
  /* Sem espera entre o estado novo e o aviso ao quadro, como no host: um comando
     do tutor no meio guardaria nesta matéria o desenho da anterior. */
  resetarGgbRestored();
  const estudoLimpo = await conjuntoXopp.limparEstudo(estadoEmMemoria.study || {});
  estadoEmMemoria = {...estadoEmMemoria, study: estudoLimpo};
}

/**
 * O `switch-course` com a Livre: `persist()` antes e depois de `applyCourse`
 * (`boot-ipc-host.mts:87-94`), hidratando a Livre ou aplicando a matéria
 * inteira de `courseStates[target]` com a sessão resolvida por
 * `resumeSession` (`course-state-host.cjs:148-164`); devolve o initialData da
 * mesa nova.
 * @param {any} idBruto
 */
async function trocarCursoLivre(idBruto, opcoes = {}) {
  trocandoMateriaGgb += 1;
  try {
    return await trocarCursoLivreInterno(idBruto, opcoes);
  } finally {
    trocandoMateriaGgb = Math.max(0, trocandoMateriaGgb - 1);
  }
}

async function trocarCursoLivreInterno(idBruto, opcoes = {}) {
  const id = typeof idBruto === 'string' ? idBruto : '';
  const motivoExplicito = typeof opcoes?.motivo === 'string' && opcoes.motivo ? opcoes.motivo : '';
  const motivoTroca = motivoExplicito || `troca de matéria para ${id}`;
  const estacionar = motivoExplicito === '';
  /* `assertIdle(err.idle.switchCourse)` (`boot-ipc-host.mts:92`): o tradutor
     principal é um só e carimba a conversa da vez; trocar com resposta em
     curso a mostraria e gravaria na conversa errada. */
  await afirmarRepousoPara('err.idle.switchCourse');
  await turnoPrincipal.aguardar();
  turnoPrincipal.reiniciarServico?.();
  const estaLivre = estadoEmMemoria.courseId === ID_LIVRE || estadoEmMemoria.activeCourseId === ID_LIVRE;
  if (id === ID_LIVRE) {
    if (!estaLivre) {
      await persistirCursoDaMesa();
      registrarCursoAntesDoLivre();
    }
    const registro = await livreSessoes.garantirAtivo();
    invalidarConnectTutor?.(motivoTroca, {estacionar});
    escopoLegadoVar = null;
    await aplicarHidratacaoLivre(registro);
    await gravarEstadoImediato19();
    await reiniciarConcessoesLeitor();
    registrarReal('switchCourse', ID_LIVRE);
    return dadosMesaCorrente();
  }
  const idsConhecidos = new Set(await metodosConfig.idsCursosConhecidos().catch(() => []));
  idsConhecidos.add('curso-b1');
  if (!id || !idsConhecidos.has(id)) throw new Error(mensagemTutor('err.course.notFound'));
  /* Fiel `switch-course` (`boot-ipc-host.mts:87-94`): validação do destino
     acima; `persist(); parkBridge/stopBridge` só depois, antes de applyCourse.
     O motivo explícito cobre os chamadores fiéis que fazem `stopBridge` com
     outro texto antes de trocar (biblioteca :99, promovida :73, estudo :79). */
  invalidarConnectTutor?.(motivoTroca, {estacionar});
  escopoLegadoVar = null;
  /* `switch-course` fiel (`boot-ipc-host.mts:87-94`): persist() antes de
     applyCourse(id) guarda a matéria que sai em courseStates; depois de
     applyCourse o persist() guarda a matéria nova e o desk. */
  if (estadoEmMemoria.courseId === ID_LIVRE) await persistirSessaoLivre();
  else await persistirCursoDaMesa();
  await aplicarCursoDeMateriaFiel(id);
  await persistirCursoDaMesa();
  await reiniciarConcessoesLeitor();
  registrarReal('switchCourse', id);
  return entregarBibliotecaDoCurso(await dadosMesaCorrente());
}

const metodosConfig = criarMetodosConfig({
  abrirNotaCurso: (alvo) => obterEstudoB7().metodos.courseNotesOpenObsidian(alvo),
  invoke, registrarReal, registrarChamada, registrarLogFiel,
  comNavegacao: (/** @type {any} */ fn) => livreSessoes.comNavegacao(fn),
  afirmarSemMutacao: () => livreSessoes.afirmarSemMutacao(),
  afirmarSemNavegacao: () => livreSessoes.afirmarSemNavegacao(),
  afirmarRepouso: () => afirmarRepousoPara('err.idle.settings'),
  invalidarConnect: (/** @type {string} */ motivo, /** @type {{estacionar?: boolean, silencioso?: boolean}} */ opcoes) => invalidarConnectTutor?.(motivo || 'configuração salva', opcoes),
  dirCasca: () => configCasca?.dir || '',
  lerConfigCasca: () => lerConfigCasca(),
  lerEstado: () => estadoEmMemoria,
  aplicarEstado: aplicarPatchEstado,
  idiomaAtual: () => idioma,
  definirIdioma: (/** @type {string} */ novo) => { idioma = novo === 'en' ? 'en' : 'pt-BR'; },
  /* R5: o locale do sistema capturado no boot (navigator/`?lang=`), para o
     `languageGet` virgem resolver como a fiel em vez do idioma de boot cru. */
  idiomaSistema: () => localeSistema,
  aoTrocarIdioma: () => { void sincronizarMenuNativo(); },
  tutorLigado,
  /* O religamento real (P1-3): ponte subida e ociosa cai de verdade
     pelo Rust; ocupada devolve busy sem derrubar o turno. */
  relinkTutor: () => relinkTutorPonte('idioma do tutor trocado'),
  dadosLegados: dadosLegadosB1,
  comMetaTutor: comMetaTutorB6,
  fatosTutor: () => fatosDoTutor(),
  home: () => configCasca?.home || '',
  capturarAtiva: () => configCasca?.capturarDisponivel === true,
  ambitusLigado: () => ponteAmbitus.linked(),
  plataforma: plataformaAtual,
  aoSalvarMesa: async () => {
    void sincronizarMenuNativo();
    void reaplicarGlobalConferir();
  },
  aoSalvarConfig: async (_config, mudouOpenCode) => {
    void sincronizarMenuNativo();
    void reaplicarGlobalConferir();
    turnoPrincipal.reiniciarServico?.();
    if (!mudouOpenCode && tutorLigado()) return;
    await redetectarTutor();
  },
  redetectarTutor,
  // B.11 (B9#3): o overlay aceito pinta os botões da barra própria.
  aplicarOverlayBarra: (/** @type {any} */ overlay) => aplicarOverlayCaption(overlay),
  // B.11 fatia 13 (B1/B4): o restore do config limpa/autoriza o estudo e
  // a escolha no diálogo autoriza no ato, como nos hosts fiéis.
  restaurarEstudoXopp: (/** @type {any} */ estudo) => conjuntoXopp.limparEAutorizarRestaurado(estudo),
  aoEscolherXopp: (/** @type {string} */ caminho) => conjuntoXopp.autorizar(caminho),
  // R1: o `resume` do payload volta do disco isolado, como o `resumePayload` fiel.
  lerResume: (/** @type {any} */ dados) => lerResumeDoPayload(dados),
  // B.11 fatia 19: o payload da aba Livre para o ramo de config — filtrado por
  // existência dos materiais como o `freeWorkspacePayload` fiel (`:174-180`).
  livrePayload: async () => {
    if (estadoEmMemoria.courseId !== ID_LIVRE) return null;
    const registro = livreSessoes.ativo();
    const payload = await payloadLivreComMateriaisDisponiveis(livreSessoes.payloadAtivo(quadroOpenDaSessaoAtiva()));
    const nomeAba = idioma === 'en' ? 'Free' : 'Livre';
    return {
      workspace: payload,
      courses: (/** @type {any[]} */ base) => [{kind: 'free', id: ID_LIVRE, name: nomeAba, path: ''}, ...base],
      library: (payload.materials || []).map((/** @type {any} */ material) => ({name: material.name, path: material.path, folder: ''})),
      session: registro?.nativePath || '',
      sessions: livreSessoes.indice(),
      courseName: nomeAba,
    };
  },
});

const metodosAtalhosB6 = criarMetodosAtalhos({
  registrarReal, registrarChamada,
  /* Tetos do preload fiel (P2-9) nos textos do catálogo, no idioma corrente. */
  textoErroMapa: () => idioma === 'en' ? 'The keymap exceeds the 40-entry limit.' : 'O mapa de atalhos excede o limite de 40 entradas.',
  textoErroAtalho: () => idioma === 'en' ? 'A shortcut exceeds the 40-character limit.' : 'Um atalho excede o limite de 40 caracteres.',
  aoMudarMenu: (/** @type {any} */ menu) => {
    mapaMenuAtual = menu && typeof menu === 'object' ? menu : null;
    void sincronizarMenuNativo();
  },
});

/* Zoom da janela sem painel de PDF (P2-3): na fiel, Mod+=/-/0 fora do
   leitor ia para o zoom da página do Chromium; o renderer copiado só
   consome a tecla com um leitor selecionado, então o shim confere, já
   fora do despacho, se ela ficou sem dono (`defaultPrevented`) e aplica
   o zoom CSS da janela. Os passos são os do leitor (0.2), na faixa
   0.25–5; a escada fina do Chromium fica como limite registrado. */
let fatorZoomJanela = 1;

/** Aplica a intenção de zoom à janela (o `style.zoom` do documento). @param {'aumentar' | 'diminuir' | 'resetar'} intencao */
function aplicarZoomJanela(intencao) {
  if (intencao === 'resetar') fatorZoomJanela = 1;
  else {
    const delta = intencao === 'aumentar' ? 0.2 : -0.2;
    fatorZoomJanela = Math.min(5, Math.max(0.25, Math.round((fatorZoomJanela + delta) * 100) / 100));
  }
  const estilo = typeof document !== 'undefined' ? document.documentElement?.style : null;
  if (estilo) estilo.zoom = String(fatorZoomJanela);
  registrarReal('zoomJanela', `fator=${fatorZoomJanela} via=${intencao}`);
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('keydown', (/** @type {KeyboardEvent} */ evento) => {
    const intencao = intencaoZoomJanela(evento);
    if (!intencao) return;
    setTimeout(() => {
      if (!evento.defaultPrevented) aplicarZoomJanela(intencao);
    }, 0);
  });
}

const metodosProvedoresB6 = criarMetodosProvedores({
  invoke, registrarReal, registrarChamada, registrarLogFiel,
  tutorLigado, tutorHttp,
  tutorOAuthIniciar: (integrationId, methodId) => invoke('casca_tutor_oauth_iniciar', {integrationId, methodId})
    .catch((erro) => { throw erroDeTransporteTutor(erro); }),
  registrarConsultaOAuth: (/** @type {() => boolean} */ fn) => { consultarOAuthAtivo = fn; },
  /* Listar provedores sobe o servidor, como o `acquireAuth` fiel:
     abrir Configurações não depende de a ponte já estar ligada. */
  garantirTutor: async () => { await garantirTutor(); },
  tutorBinario: () => String(configCasca?.tutorBinario || ''),
  tutorVersaoAntiga: () => configCasca?.tutorVersaoAntiga || '',
  plataforma: plataformaAtual,
  lerEstado: () => estadoEmMemoria,
  aplicarEstado: aplicarPatchEstado,
  /* O mesmo religamento real do idioma (tutor-relink.cjs fiel): a
     troca de chave/modelo derruba a ponte ociosa e avisa se ocupada. */
  relinkTutor: () => relinkTutorPonte('religar o tutor'),
  idioma: () => idiomaResolvidoDaCasca(),
  confirmar: confirmarNativoB6,
  binarioConfigurado: () => {
    if (configCasca?.tutorReal === true) return '';
    const configurado = estadoEmMemoria.configOpencodePath;
    return typeof configurado === 'string' ? configurado : '';
  },
  modeloCorrenteTutor: async () => {
    if (!tutorLigado()) return '';
    const modelos = await lerCatalogoTutor().catch(() => []);
    const selecao = await selecaoCorrenteTutor(modelos).catch(() => null);
    return selecao?.id || '';
  },
});


/* ---- Livros/estudo/cartões/atividades (B.7): fiação ---- */

/* O pedido isolado da 1.5.3 (exercício, quiz, prova, rascunho e simulado):
   sessão descartável, sem o MCP da Summa, na pasta neutra que a tinta já usa. */
/** O detalhe técnico de um pedido isolado fica só no desk.log, sem segredo nem caminho. @param {string} detalhe */
const registrarFalhaTutor = (detalhe) => registrarLogFiel('opencode', 'warn', redigirDetalheDoErro(`pedido isolado: ${detalhe}`));

const pedidoIsolado = criarPedidoIsolado({
  tutorHttp,
  garantirTutor: async () => {
    if (!tutorLigado()) throw new Error(TEXTO_OPENCODE_AUSENTE);
    await garantirTutor();
  },
  pasta: () => invoke('casca_tutor_pasta_tinta'),
  admitirSessao: (resposta) => admitirSessaoDaResposta(resposta, {sessaoAtual: '', registrarChamada}),
  publicarInstrucoes: (serverId, texto) => publicarInstrucoesTutor({tutorHttp, serverId, texto, registrarReal}),
  marcarInstrucoes: markTutorPrompt,
  idMensagem: () => idDoFioDeMensagem(globalThis.crypto.randomUUID()),
  titulo: tituloSessaoServidorTutor,
  modelo: async () => {
    const modelos = await lerCatalogoTutor();
    const selecao = await selecaoCorrenteTutor(modelos);
    if (!selecao?.provider || !selecao?.id) return null;
    return compilarSelecao({model: `${selecao.provider}/${selecao.id}`, effort: null}, modelos)?.ref || null;
  },
  textosDoAssistente,
  texto: (chave) => TEXTOS_PEDIDO[idiomaUiNavegacao()][chave],
  /* As frases gerais do chat mandam "enviar de novo"; aqui vale a do pedido. */
  falhaDoTurno: (erro) => {
    const {mensagem} = cargaDeErroDoTurno(erro);
    return mensagem === MSG_PROVEDOR_FALHOU || mensagem === MSG_TURNO_FALHOU ? '' : mensagem;
  },
  registrar: registrarFalhaTutor,
});

function sessaoB7() {
  return tutorLigado() ? sessaoAtualVar.path : (typeof estadoEmMemoria.session === 'string' && estadoEmMemoria.session ? estadoEmMemoria.session : 'sessao-b7');
}

/** @returns {{id: string, name: string, pastaCurso: string}} */
function cursoAtualB7() {
  if (estadoEmMemoria.activeCourseId === ID_LIVRE || metodosConfig.configSemMaterias()) {
    return {id: ID_LIVRE, name: idioma === 'en' ? 'Free' : 'Livre', pastaCurso: ''};
  }
  const curso = metodosConfig.cursoAtivoConfig();
  if (curso) return {id: curso.id, name: curso.name, pastaCurso: curso.path};
  const id = typeof estadoEmMemoria?.courseId === 'string' && estadoEmMemoria.courseId ? estadoEmMemoria.courseId : 'curso-b1';
  const name = typeof estadoEmMemoria?.courseName === 'string' && estadoEmMemoria.courseName ? estadoEmMemoria.courseName : 'Estudo (B.1)';
  return {id, name, pastaCurso: ''};
}

/** @param {string} id */
function chaveLegadaCurso(id) {
  return id === estadoEmMemoria.cursoDonoDoEstudoLegado ? 'curso-b1' : null;
}
/* R1 (revisão geral B.11): o registro do "Encerrar por hoje" — o Rust guarda
   em `resume.json` isolado (`retomada.rs`) com a forma do núcleo e o filtro
   do host fiel; aqui mora a autorização da casca (páginas só da biblioteca
   corrente, `.xopp` só autorizado) e a releitura no payload, como o
   `resumePayload` fiel. Na Livre é null, como lá. */
/** @type {string[]} */
let bibliotecaCorrenteRetomada = [];

/** @param {any} dados */
function registrarBibliotecaRetomada(dados) {
  const caminhos = (Array.isArray(dados?.library) ? dados.library : [])
    .map((/** @type {any} */ item) => (typeof item?.path === 'string' ? item.path : ''))
    .filter(Boolean);
  if (Array.isArray(dados?.library)) bibliotecaCorrenteRetomada = [...new Set(caminhos)];
}

function bibliotecaParaRetomada() {
  return [...new Set([...bibliotecaCorrenteRetomada, ...caminhosAutorizadosB7()])];
}

/** @param {any} dados payload corrente (ou null nas sessões do tutor) */
async function lerResumeDoPayload(dados) {
  if (dados?.courseId === ID_LIVRE || estadoEmMemoria.courseId === ID_LIVRE) return null;
  registrarBibliotecaRetomada(dados);
  const cursoId = cursoAtualB7().id;
  const dirCasca = configCasca?.dir || '';
  const legado = chaveLegadaCurso(cursoId);
  const bruto = await invoke('casca_retomada_ler', {dirCasca, cursoId})
    ?? (legado ? await invoke('casca_retomada_ler', {dirCasca, cursoId: legado}) : null);
  if (!bruto || typeof bruto !== 'object') return null;
  const permitidos = new Set(bibliotecaParaRetomada());
  const pages = (Array.isArray(bruto.pages) ? bruto.pages : [])
    .filter((/** @type {any} */ ref) => permitidos.has(ref?.path));
  /* O host (`retomada.rs`) já filtrou e reconcedeu o xopp do resume.json
     validado; autorizar aqui só reflete a fronteira do host no renderer,
     mantendo o "Retomar" com caderno depois de reabrir a mesa. */
  const xoppBruto = typeof bruto.xopp === 'string' ? bruto.xopp : '';
  if (xoppBruto) await conjuntoXopp.autorizar(xoppBruto);
  const xopp = xoppBruto && conjuntoXopp.tem(xoppBruto) ? xoppBruto : '';
  return {...bruto, xopp, pages};
}

/** O escopo vivo da proposta de revisão (`captureActivityScope` fiel). */
function escopoRevisaoAtual() {
  return {
    cursoId: cursoAtualB7().id, conversaId: sessaoB7(), geracao: geracaoRevisao,
    freeSessionId: String(livreSessoes.ativo()?.id || estadoEmMemoria.free?.activeId || ''),
  };
}

function nucleosB7() {
  return globalThis.__summaB7 || {nucleos: {}, ajudantes: {}};
}

/* Prontidão B.7: `nucleos-casca.mjs:121` publica TODOS os núcleos e
   ajudantes numa atribuição só (`globalThis.__summaB7 = {nucleos, ajudantes}`)
   no ESM do renderer, depois deste shim clássico. As fábricas abaixo e a
   fila do ciclo só podem usar/cachear depois disto: nascidas antes,
   guardavam o fallback vazio do boot (`nucleos={}`) pelo resto da janela. */
const NUCLEOS_B7_PUBLICADOS = [
  'reviewschedule', 'errorkind', 'studystats', 'studyannotations', 'review', 'livros',
  'studysearch', 'rodadasemdicas', 'quizcard', 'notesuggestion', 'tutornotes', 'undoview',
  'activityview', 'freeworkspaces',
];

function nucleosB7Prontos() {
  const b7 = globalThis.__summaB7;
  return Boolean(b7?.nucleos && b7?.ajudantes
    && NUCLEOS_B7_PUBLICADOS.every((nome) => b7.nucleos[nome])
    && typeof b7.ajudantes.documentThemeCss === 'function'
    && typeof b7.ajudantes.derivarSecoes === 'function');
}

/** @type {string[]} */
let caminhosLivroB7 = [];

function caminhosAutorizadosB7() {
  const lista = [...caminhosLivroB7];
  if (configCasca?.pdf) lista.push(configCasca.pdf);
  return lista;
}

/** O `allowed` fiel do save (`desk-state-host.cjs:34`; `boot-host.mts:132-133`
 *  + `pdfGrants`): o conjunto vivo do leitor — biblioteca e avulsos, com o
 *  reset já filtrado por existência (`course-state-host.cjs:233`) — `Set`
 *  exato, sem normalizar caminho.
 *  @returns {Set<string>} */
function pdfsAutorizadosLeitor() {
  return new Set(concessoesLeitor.autorizados());
}

async function idsDosLivrosB7() {
  const ids = await invoke('casca_livros_listar');
  caminhosLivroB7 = ids.map((id) => `livro:${id}`);
  return ids;
}

let estudoB7 = null;
let estudoB7Pronto = false;
let livrosB7 = null;
let livrosB7Pronto = false;
let cartaoB7 = null;
/* Quem a tela inscreveu mora aqui, não na fábrica: ela nasce de novo quando os
   núcleos são publicados, e a tela só se inscreve uma vez, antes disso (o quiz
   do tutor era guardado e nunca aparecia; ensaio de 24/12). */
/** @type {Set<(carga: any) => void>} */ const ouvintesCartaoDaTela = new Set();
/** @type {Set<(carga: any) => void>} */ const ouvintesAtividadeDaTela = new Set();
/** Um ouvinte com defeito vai ao log e não cala os outros nem derruba quem emitiu.
 * @param {Set<(carga: any) => void>} ouvintes @param {string} canal
 * @returns {(carga: any) => void} @example repassarParaATela(ouvintesCartaoDaTela, 'onCard')({type: 'shown'}) */
const repassarParaATela = (ouvintes, canal) => (carga) => {
  for (const ouvinte of ouvintes) {
    try { ouvinte(carga); }
    catch (erro) { registrarLogFiel('renderer', 'warn', `${canal}: a tela falhou ao receber: ${/** @type {any} */ (erro)?.message || erro}`); }
  }
};
/** @param {Set<(carga: any) => void>} ouvintes @param {any} fn @returns {() => void} */
const inscreverNaTela = (ouvintes, fn) => {
  if (typeof fn !== 'function') return () => {};
  ouvintes.add(fn);
  return () => { ouvintes.delete(fn); };
};
let cartaoB7Pronto = false;

function obterEstudoB7() {
  const pronto = nucleosB7Prontos();
  if (estudoB7 && (estudoB7Pronto || !pronto)) return estudoB7;
  const {nucleos, ajudantes} = nucleosB7();
  estudoB7 = criarMetodosEstudo({
    invoke, nucleos, ajudantes,
    comNavegacao: (/** @type {any} */ fn) => livreSessoes.comNavegacao(fn),
    afirmarSemMutacao: () => livreSessoes.afirmarSemMutacao(),
    afirmarSemNavegacao: () => livreSessoes.afirmarSemNavegacao(),
    agora: () => relogioProvaMs ?? Date.now(),
    /* DECISÃO B.11 nº 28: o texto da recusa sai no idioma da UI
       (`exam.round.noHints` dos locales fiéis). */
    textoSemDicas: () => (String(estadoEmMemoria.uiLanguage || estadoEmMemoria.language || idioma) === 'en'
      ? 'No hints until you submit' : 'Sem dicas até você entregar'),
    /* Achado 10/P2: o texto da recusa de escopo trocado no idioma da UI
       (`err.studyhost.sessionChangedSave/Undo` dos locales fiéis). */
    textosSessaoMudou: () => (String(estadoEmMemoria.uiLanguage || estadoEmMemoria.language || idioma) === 'en'
      ? {salvar: 'The session changed; reopen the notes before saving.', desfazer: 'The session changed; reopen the notes before undoing.'}
      : {salvar: 'A sessão mudou; reabra as anotações antes de salvar.', desfazer: 'A sessão mudou; reabra as anotações antes de desfazer.'}),
    /* `review.error.bookMissing` dos locales fiéis, no idioma da UI. */
    textoLivroSumiu: () => (String(estadoEmMemoria.uiLanguage || estadoEmMemoria.language || idioma) === 'en'
      ? "This card's book is no longer in Books. Nothing was saved."
      : 'O livro deste cartão não está mais no Livros. Nada foi gravado.'),
    /* O `bookReferenceExists` fiel (`review.cjs:150-158`): pasta do livro,
       `livro.pdf` e `indice.json` regulares por `lstat` (link simbólico não
       conta) — o comando Rust confere os três com `symlink_metadata`. */
    livroReferenciaExiste: async (/** @type {string} */ chave) => {
      const id = typeof chave === 'string' && /^livro:[a-f0-9]{64}$/.test(chave) ? chave.slice(6) : '';
      if (!id) return false;
      const existe = await invoke('casca_livro_referencia_existe', {id}).catch(() => null);
      return existe === true;
    },
    gravarNotaCurso: gravarNotaCursoB7,
    cursoAtual: cursoAtualB7,
    chaveLegadaCurso,
    sessaoAtual: () => ({sessionId: sessaoB7(), conversationId: sessaoB7()}),
    planoAtual: () => estadoEmMemoria.studyPlan || {tasks: [], notes: '', exams: [], examDismissedOn: ''},
    pdfPartida: () => configCasca?.pdf || '',
    coletarTutor: (contexto, opcoes) => pedidoIsolado.pedir({contexto, ...opcoes}),
    registrarFalhaTutor,
    idiomaTutor: idiomaTutorAtual,
    /* B.11 fatia seleção/tinta: a fiel valida as refs contra `allowed()`
       (todo PDF da biblioteca da matéria, services.cjs:118) — a factory do
       estudo recebe a MESMA lista do dep de config (pdfs abertos + livros +
       PDF de prova), não só a lista B.7; sem isso o Salvar de anotação de
       material aberto recusava com annotUnauthorized. */
    caminhosAutorizados: () => [
      ...caminhosAutorizadosB7(),
      ...concessoesLeitor.autorizados(),
    ],
    livrosIds: idsDosLivrosB7,
    dadosIniciais: dadosMesaCorrente,
    /* O simulado vira PDF na pasta da matéria; a página o abre na folha. */
    salvarSimulado: (pedido) => livreMateriais.salvarSimulado(pedido),
    apagarSimulado: ({curso, path}) => invoke('casca_curso_material_apagar', {cursoId: curso.id, caminho: path}),
    concederPdf: (caminho) => concessoesLeitor.concederBiblioteca([caminho]),
    /* A resolução vem de onde a pessoa escreve: a mesma captura do Conferir
       (`capture:()=>conferirHost.ready()`, main.cjs:256). */
    capturarTela: () => metodosConferir.captureReady(),
    /* Livre-promovida-estudo: o handler `study-search-open` fiel
       (`study-host.cjs:30-88`) sobre a fiação do host. As funções trocam de
       matéria/abrem sessão pelas versões internas da navegação
       (`abrirCursoDentroDeNavegacao`/`abrirSessaoDentroDeNavegacao`, sem
       reentrar na guarda `comNavegacao`). */
    idiomaUi: idiomaUiNavegacao,
    afirmarRepouso: afirmarRepousoTutor,
    dirCasca: () => configCasca?.dir || '',
    /* Fiação da busca fiel: todas as matérias visíveis + Livre (o `courses` do
       main, main.cjs:269), biblioteca da matéria, sessões Livre e texto de PDF. */
    falaVisivel: (/** @type {string} */ texto) => nucleosB7().ajudantes.falaVisivel?.(texto) ?? texto,
    cursosBusca: async () => {
      const cfg = metodosConfig.configGuardadaAtual();
      /* O `live.courses` mesclado: a matéria só descoberta no cofre também é buscada. */
      const lista = metodosConfig.cursosAtuais().map((curso) => ({...curso, name: curso.name || curso.id}));
      const ativo = cursoAtualB7();
      const base = cfg ? lista : (ativo.id ? [{id: ativo.id, name: ativo.name, path: ativo.pastaCurso || ''}] : []);
      return [{id: ID_LIVRE, name: 'Livre', path: ''}, ...base.filter((c) => c.id !== ID_LIVRE)];
    },
    estadoDesk: () => estadoEmMemoria,
    lerBibliotecaCurso: (/** @type {string} */ pasta) => metodosConfig.bibliotecaCursoConfig(pasta),
    lerRegistrosLivres: () => livreSessoes.listar(),
    lerTextoPdf: (/** @type {string} */ caminho, /** @type {any} */ candidato) => lerTextoPdfBusca(caminho, candidato),
    /* Chats laterais da loja fiel (`sidechats/sc-*.json`) para o corpus da
       busca (o `sidechatCandidates` fiel, `search-sources.cjs:239-259`). */
    lerLaterais: () => lerDescritoresLateraisBusca(invoke),
    abrirDestino: {
      idLivre: ID_LIVRE,
      idioma: idiomaUiNavegacao,
      cursos: cursosConhecidosNavegacao,
      cursoAtualId: () => String(cursoAtualB7().id || ''),
      estadoCursoSalvo: (/** @type {string} */ id) => estadoEmMemoria.courseStates?.[id],
      pdfsAtuais: () => estadoEmMemoria.pdfs,
      bibliotecaDoCurso: (/** @type {string} */ pasta) => metodosConfig.bibliotecaCursoConfig(pasta),
      arquivoExiste: async (/** @type {string} */ caminho) => (await statExecutor12(caminho)) !== null,
      registroLivrePorToken: (/** @type {unknown} */ token) => livreSessoes.registrarPorToken(token),
      buscarRegistroLivre: (/** @type {unknown} */ id) => livreSessoes.buscar(id),
      registrosLivres: () => livreSessoes.listar(),
      conversasAutorizadas: () => autorizadasBiblioteca(),
      sessoesDoCurso: (/** @type {string} */ id) => sessoes.listaDoCurso(id),
      trocarCurso: (/** @type {string} */ id) => (abrirCursoDentroDeNavegacao || deskReal.switchCourse)(id, {motivo: 'abrir resultado de estudo'}),
      abrirSessao: (/** @type {string} */ arquivo) => (abrirSessaoDentroDeNavegacao || deskReal.openSession)(arquivo),
      /* O `readSidechatTarget` fiel (`study-host.cjs:8-18`). */
      lerAlvoLateral: criarLeitorAlvoLateral((/** @type {string} */ nome) => invoke('casca_lateral_ler', {nome}), idiomaUiNavegacao),
      /* O `sidechatManager.read` fiel (`study-host.cjs:87`). */
      lerLateral: (/** @type {any} */ carga) => lateral.metodos.sidechatRead(carga),
    },
  });
  estudoB7.registrar(registrarReal, registrarChamada, stubNomeado);
  estudoB7Pronto = pronto;
  return estudoB7;
}

/** As leituras do tutor na matéria da conversa que chamou (`tutor-materia.mjs`). */
function obterTutorMateria() {
  const naTela = () => {
    const curso = cursoAtualB7();
    return {id: String(curso.id || ''), name: String(curso.name || ''), path: String(curso.pastaCurso || '')};
  };
  const {nucleos} = nucleosB7();
  const nucleo = nucleos?.studysearch || {};
  const estudoDaVez = obterEstudoB7();
  return criarTutorMateria({
    lerDescritor: (uuid) => lerConversaNativa(invoke, uuid),
    lerLaterais: () => lerDescritoresLateraisBusca(invoke),
    conversaNaTela: () => String(sessaoAtualVar.id || ''),
    cursoNaTela: naTela,
    cursos: () => metodosConfig.cursosAtuais(),
    donoDoLegado: () => String(estadoEmMemoria.cursoDonoDoEstudoLegado || ''),
    sessoesLivres: () => livreSessoes.listar(),
    biblioteca: async (curso, atual) => (atual
      ? await bibliotecaDoCurso(cursoAtualB7()) : await metodosConfig.bibliotecaCursoConfig(curso.path)).library,
    materiaisLivres: materiaisLivresDisponiveis,
    avulsos: () => concessoesLeitor.avulsos(),
    caminhoReal: caminhoRealExecutor,
    buscar: (opcoes) => estudoDaVez.studySearch(opcoes),
    limitesBusca: () => ({
      minimo: Number(nucleo.minQueryChars?.() ?? 2), maximo: Number(nucleo.maxQueryChars?.() ?? 80),
      resultados: Number(nucleo.maxLimit?.() ?? 50),
    }),
    caderno: (curso) => estudoDaVez.cadernoDaMateria(curso),
    idioma: idiomaTutorAtual,
    caminhoDaConversa: caminhoDaConversaGuardada,
  });
}

/* As citações da conversa principal; a página que não existe perde o link pelo
   canal `onPdfPages` (`chat-refs.mjs`). */
const citacoesTutor = criarCitacoesTutor({
  achar: (texto, nomes) => nucleosB7().ajudantes.findRefs(texto, nomes),
  biblioteca: (conversa) => obterTutorMateria().pdfs(uuidDoCaminhoConversa(conversa)),
  contar: async (caminho) => {
    const resolvido = await invoke('casca_pdf_resolver', {caminho, sessao: sessaoB7()});
    registrarStatPdf12(resolvido.caminho, {mtimeMs: resolvido.mtimeMs, size: resolvido.tamanho});
    return obterLeitorPdf12().contar(resolvido.caminho);
  },
  publicar: (fato) => dispararOuvintes('onPdfPages', fato),
});

/** @param {Record<string, any>} evento o `message_end` do turno principal */
function conferirCitacoesDaMensagem(evento) {
  if (evento.message?.role !== 'assistant') return;
  const conversa = String(evento.conversationId || sessaoAtualVar.path || '');
  void citacoesTutor.conferir(conversa, evento.message)
    .catch((erro) => registrarChamada('citacoesTutor', String(erro)));
}

/** O caminho com que a conversa aparece nas listas: é ele a chave dos cartões e dos quadros dela.
 * @param {string} uuid @returns {string} */
function caminhoDaConversaGuardada(uuid) {
  const materias = Object.values(estadoEmMemoria.courseStates || {}).map(sessaoDoEstadoCurso);
  const conhecidos = [
    estadoEmMemoria.session, ...livreSessoes.listar().map((/** @type {any} */ registro) => registro?.nativePath),
    ...materias.flatMap((materia) => [materia.session, ...materia.sessions.map((/** @type {any} */ sessao) => sessao.path)]),
  ];
  return conhecidos.find((caminho) => uuidDoCaminhoConversa(caminho) === uuid)
    || caminhoDoDescritorConversa(String(configCasca?.dir || ''), uuid);
}

/** A chave dos cartões e quadros da conversa na tela (a legada tem a dela). @returns {string} */
const conversaNaTelaB7 = () => (escopoLegadoVar ? escopoLegadoVar.token : sessaoB7());

/**
 * Foi a conversa que está na tela que pediu? O id vem do Rust (`SUMMA_CONVERSA`);
 * sem ele, não. A legada só de leitura cobre a principal sem trocar a sessão.
 * @param {any} pedido @returns {boolean}
 * @example pedidoDaConversaNaTela({conversa: 'e7972879-610a-4ddf-b122-45dc3520cd4d'})
 */
function pedidoDaConversaNaTela(pedido) {
  return !!pedido?.conversa && pedido.conversa === sessaoAtualVar.id
    && (!escopoLegadoVar || escopoLegadoVar.sessao === sessaoAtualVar.path);
}

function obterLivrosB7() {
  const pronto = nucleosB7Prontos();
  if (livrosB7 && (livrosB7Pronto || !pronto)) return livrosB7;
  const {nucleos, ajudantes} = nucleosB7();
  livrosB7 = criarMetodosLivros({
    invoke, nucleos, ajudantes,
    coletarTutor: (contexto, opcoes) => pedidoIsolado.pedir({contexto, ...opcoes}),
    registrarFalhaTutor,
    idiomaUi: idiomaUiNavegacao,
    conversasLivro,
    idiomaTutor: () => idiomaTutorAtual(),
    indexar: async (bytes, progresso, opcoes) => ajudantes.indexarLivro(bytes, progresso, opcoes),
    emitirProgressoLivros: (progresso) => dispararOuvintes('onLivrosProgresso', progresso),
    escolherPdf: async () => {
      try { return await invoke('casca_abrir_pdf'); } catch { return null; }
    },
    /* O Caderno do livro mora em `livro:<id>`, como na 1.5.3. */
    lerItensLivro: (id) => obterEstudoB7().lerItensReview(`livro:${id}`),
    salvarReview: (pedido) => obterEstudoB7().salvarReview(pedido),
    revisaoAtual: () => obterEstudoB7().payloadReview(),
  });
  livrosB7.registrar(registrarReal, registrarChamada, stubNomeado);
  livrosB7Pronto = pronto;
  return livrosB7;
}

/** O medidor de prévia (B.8), criado na primeira chamada MCP de atividade. */
let medidorPrevia = null;
let medidorPreviaPronto = false;

/** Rascunhos de prévia compartilhados entre o medidor e o cartão
    (`desk/activity-preview-drafts.cjs`: TTL 30 min, teto 32, escopo da conversa). */
let rascunhosPreviaB7 = null;
function obterRascunhosPreviaB7() {
  if (!rascunhosPreviaB7) rascunhosPreviaB7 = criarRascunhosPreviaAtividade();
  return rascunhosPreviaB7;
}

function obterMedidorPrevia() {
  /* Costura de teste (B.11 fatia 11): o teste Node injeta um medidor falso
     com este nome antes de importar o shim — em produção nunca existe. */
  if (/** @type {any} */ (globalThis).__summaMedidorPrevia) return /** @type {any} */ (globalThis).__summaMedidorPrevia;
  const pronto = nucleosB7Prontos();
  if (medidorPrevia && (medidorPreviaPronto || !pronto)) return medidorPrevia;
  const {ajudantes} = nucleosB7();
  /* `previewSpec` fiel (`desk/activity-preview.cjs:67-81`) preserva `peca` no
     spec normalizado para a janela oculta montar o kit (`activity-document.cjs:
     66-97`); as opções abaixo levam o spec.peca ao documento da medição. */
  const opcoesPecaDocumento = () => ({
    corpoPeca: (peca) => obterPeca12().montarCorpoPeca(peca),
    cssPeca: () => obterPeca12().cssRoteiro(),
    idioma: idiomaPeca12(),
  });
  medidorPrevia = criarMedidorDePrevia({
    /* B.11 fatia 11: o tema do pedido (`dark`/`light`) monta medição e
       impressão com os mesmos bytes; sem tema, o `system` de antes. */
    montarDocumento: (spec, tema) => montarDocumentoAtividade(
      normalizarSpecAtividade(spec),
      {id: 'previa-medicao', version: 1, hash: 'medicao', theme: tema || 'system'},
      ajudantes.documentThemeCss(tema || 'system', 'graphite'),
      opcoesPecaDocumento(),
    ),
    /* Variante estática para a impressão da prévia (iframe srcdoc da
       impressora, onde script inline não roda no WebKit). */
    montarDocumentoEstatico: (spec, tema) => montarDocumentoAtividade(
      normalizarSpecAtividade(spec),
      {id: 'previa-impressao', version: 1, hash: 'impressao', theme: tema || 'system'},
      ajudantes.documentThemeCss(tema || 'system', 'graphite'),
      {estatico: true, ...opcoesPecaDocumento()},
    ),
    /* Prévia viva pelo protocolo mesa-activity: (o srcdoc herda o CSP da
       casca e o filho não executa script nenhum no WebKit — medido). */
    gravarDocumento: (id, versao, html) => invoke('casca_atividade_doc_gravar', {id, versao, html}),
    registrarReal,
  });
  medidorPreviaPronto = pronto;
  return medidorPrevia;
}

/** O `measure` do host fiel (`desk/activity-preview.cjs:283-306`,
    `desk/activity-host.cjs:25,93-99`): mede a publicação nas larguras do
    núcleo (ou no medidor falso de teste, que só tem `medir`). */
async function medirPublicacaoAtividade(spec) {
  const medidor = obterMedidorPrevia();
  if (typeof medidor.medirAlturas === 'function') return medidor.medirAlturas(spec);
  const medido = await medidor.medir(spec);
  const altura = Number(medido?.height);
  return {
    heights: Number.isFinite(altura) && altura > 0 ? [[360, Math.round(altura)]] : undefined,
    consoleMessages: Array.isArray(medido?.consoleMessages) ? medido.consoleMessages : [],
  };
}

/* Impressora PNG do executor (DECISÃO nº 6): iframe próprio, fora do
   medidor. A costura `__summaImpressora` é o falso nomeado dos testes. */
/** @type {any} */
let impressoraMesa = null;
/** @returns {{imprimir: (documentoHtml: string, alvo: any) => Promise<any>}} */
function obterImpressora() {
  if (/** @type {any} */ (globalThis).__summaImpressora) return /** @type {any} */ (globalThis).__summaImpressora;
  if (!impressoraMesa) {
    impressoraMesa = criarImpressora({
      documentoRef: typeof document !== 'undefined' ? document : null,
      registrarReal,
      capturar: (svgTextoPrint, larguraPrint, alturaPrint) => invoke('casca_mesa_imprimir', {svg: svgTextoPrint, largura: larguraPrint, altura: alturaPrint}),
    });
  }
  return impressoraMesa;
}

/* Host do diálogo de revisão (DECISÃO nº 9): uma proposta por vez, prazo
   de 120 s que responde `pending` sem fechar o diálogo — o espelho fiel
   de `review-proposal-host.cjs`, com a loja do estudo B.7 por baixo. */
/** @type {any} */
let hostRevisao = null;
let hostRevisaoPronto = false;
/** @returns {any} */
function obterHostRevisao() {
  const pronto = nucleosB7Prontos();
  if (hostRevisao && (hostRevisaoPronto || !pronto)) return hostRevisao;
  const estudo = obterEstudoB7();
  const {ajudantes} = nucleosB7();
  hostRevisao = criarHostRevisao({
    /* B14: o escopo vivo (curso × conversa × geração) — o 'curso-b1' solto
       de antes nunca mudava, então a troca de sessão não era detectada. */
    escopoAtual: escopoRevisaoAtual,
    emNavegacao: () => livreSessoes.navegacaoAtiva(),
    emEncerramento: () => fechamentoEmCurso,
    livre: ({cursoId}) => cursoId === ID_LIVRE || ehSessaoLivre(),
    /* B17: os textos do host no idioma da UI, como o `message()` fiel. */
    idioma: () => (String(estadoEmMemoria.uiLanguage || estadoEmMemoria.language || idioma) === 'en' ? 'en' : 'pt-BR'),
    /* B16 fechado: as falas vêm da loja em memória (`studentTurns` fiel,
       leitura síncrona escopada pela conversa do escopo), alimentada no
       aceite do prompt principal. Nada de busca no serve: falha de rede
       não apaga tentativa/dificuldade que o aluno realmente escreveu. */
    lojaTurnos: lojaTurnosAluno,
    normalizarItem: (/** @type {any} */ bruto) => estudo.normalizarItemReview(bruto),
    /* B11: grava e devolve a lista do caderno (o `items` do fiel). */
    salvarItem: (/** @type {any} */ escopo, /** @type {any} */ item) => estudo.salvarItemReview(escopo.cursoId, item),
    nucleoRevisao: nucleosB7().nucleos.review,
    registrarReal,
  });
  hostRevisao.aoPropor((/** @type {any} */ carga) => dispararOuvintes('onReviewProposal', carga));
  hostRevisao.aoCancelar((/** @type {any} */ carga) => dispararOuvintes('onReviewProposalCancel', carga));
  hostRevisaoPronto = pronto;
  return hostRevisao;
}

/* B10: AbortControllers dos pedidos de revisão em voo, por id do pedido
   da ponte. O Rust emite `casca-mesa-cancelar` quando o socket do cliente
   MCP cai; abortar aqui desanexa a proposta no host (o diálogo fica). */
/** @type {Map<string, AbortController>} */
const controladoresRevisao = new Map();

/* Reabertura 20/12 (D30/fix 473): AbortControllers do `pdf-create` em voo
   (o `res.on('close', cancel)` da ponte fiel `tutor-materials.cjs:87`): o
   mesmo evento `casca-mesa-cancelar` aborta a preparação do material. */
/** @type {Map<string, AbortController>} */
const controladoresPdf = new Map();

/** Aba Livre / perfil convidado: sem Caderno, o host fiel recusa (nº 9). @returns {boolean} */
function ehSessaoLivre() {
  const estado = /** @type {any} */ (estadoEmMemoria || {});
  return estado.freeChat === true || estado.guestProfile === true
    || String(sessaoB7()).includes('::free')
    || configCasca?.desk?.studyContext === false;
}

/* Identidade das chamadas de atividade do tutor (OpenCode): o MCP `mesa` manda
   `toolCallId` vazio e um `callRef`; o quadro `session.tool.called` do SSE traz
   o id real e os argumentos. Este livro casa os dois pelo hash dos argumentos
   (`opencode-activity-calls.cjs:33-71`); sem evento no prazo, o id próprio
   `opencode-mcp:…` mantém a publicação (o mesmo fallback fiel, :57-61). */
function criarLivroChamadasAtividade() {
  /** @type {Array<{hash: string, id: string}>} */
  const chamadas = [];
  /** @type {Map<string, Array<(id: string) => void>>} */
  const esperando = new Map();
  /** @param {string} hash @param {string} id */
  function observar(hash, id) {
    if (!hash || !id) return;
    const fila = esperando.get(hash);
    if (fila && fila.length) { fila.shift()(id); return; }
    chamadas.push({hash, id});
    if (chamadas.length > 64) chamadas.shift();
  }
  /** @param {string} hash @returns {Promise<string>} */
  function reivindicar(hash) {
    const indice = chamadas.findIndex((chamada) => chamada.hash === hash);
    if (indice !== -1) return Promise.resolve(chamadas.splice(indice, 1)[0].id);
    return new Promise((resolver) => {
      const lista = esperando.get(hash) || [];
      const prazo = setTimeout(() => {
        const posicao = lista.indexOf(concluir);
        if (posicao !== -1) lista.splice(posicao, 1);
        if (!lista.length) esperando.delete(hash);
        const proprio = `opencode-mcp:${globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;
        registrarChamada('atividadeSemToolCalled', `hash sem session.tool.called em 3000 ms; id próprio ${proprio}`);
        resolver(proprio);
      }, 3000);
      /** @param {string} id */
      function concluir(id) { clearTimeout(prazo); resolver(id); }
      lista.push(concluir);
      esperando.set(hash, lista);
    });
  }
  return {observar, reivindicar};
}
const chamadasAtividadeTutor = criarLivroChamadasAtividade();

/** Hash de `pickPayload` (`activity-bridge.cjs:116-122,155-183`). */
function hashParamsAtividade(raw) {
  try {
    const activityId = typeof raw?.activityId === 'string' ? raw.activityId : '';
    const previaId = typeof raw?.previaId === 'string' && raw.previaId ? raw.previaId : '';
    const texto = (/** @type {unknown} */ valor) => (typeof valor === 'string' ? valor : '');
    if (previaId) {
      return `sha256:${sha256HexTexto(JSON.stringify({
        previaId, activityId,
        title: texto(raw?.title).trim(),
        objective: texto(raw?.objective).trim(),
        alternativeMarkdown: texto(raw?.alternativeMarkdown),
      }))}`;
    }
    const spec = normalizarSpecAtividade({
      title: raw?.title, objective: raw?.objective, alternativeMarkdown: raw?.alternativeMarkdown,
      html: raw?.html, css: raw?.css, js: raw?.js, katex: raw?.katex === true,
      kind: raw?.kind === 'visualizacao' ? 'visualizacao' : undefined, charts: raw?.charts === true,
    });
    return `sha256:${sha256HexTexto(JSON.stringify(spec) + '\n' + activityId)}`;
  } catch {
    return '';
  }
}

/** Hash de `pickPiecePayload` (`activity-piece.cjs:16-26`) via `montarPayloadPeca`. */
function hashParamsPeca(raw) {
  try { return obterPeca12().montarPayloadPeca(raw).paramsHash; } catch { return ''; }
}

/* Nome das ferramentas visto em `session.tool.input.started`: no contrato SSE
   do OpenCode, `session.tool.called` traz só `id`/`input`; a 1.5.3 recompõe o
   nome pelo id (`opencode-events.cjs:145-190`) antes de alimentar o livro de
   atividades. Sem esta memória o hash nunca casa e o porte cunha o fallback
   `opencode-mcp:…` medido na R4-12 Linux. */
/** @type {Map<string, string>} */
const nomesFerramentasTutorSse = new Map();

/** Observa o par `input.started`/`tool.called` do SSE para `criar_atividade`/`criar_peca`. */
function observarChamadaAtividadeSse(quadro) {
  observarFerramentaTutorSse(quadro, nomesFerramentasTutorSse, (nome, args, id) => {
    const ferramenta = /(?:^|_)criar_(atividade|peca)$/.exec(nome);
    if (!ferramenta) return;
    const hash = ferramenta[1] === 'peca' ? hashParamsPeca(args) : hashParamsAtividade(args);
    chamadasAtividadeTutor.observar(hash, id);
  });
}

/** Resolve o `toolCallId` da chamada MCP: o do pedido ou o reivindicado do SSE. */
async function identificarChamadaAtividade(/** @type {'atividade' | 'peca'} */ tipo, /** @type {any} */ pedido, /** @type {string} */ toolCallId, /** @type {string} */ hashPronto) {
  if (typeof toolCallId === 'string' && toolCallId.trim() !== '') return toolCallId.slice(0, 160);
  const corpo = pedido && pedido.spec && typeof pedido.spec === 'object'
    ? {...pedido.spec, ...(pedido.activityId !== undefined ? {activityId: pedido.activityId} : {}), ...(pedido.previaId !== undefined ? {previaId: pedido.previaId} : {})}
    : pedido;
  const hash = typeof hashPronto === 'string' && hashPronto
    ? hashPronto
    : (tipo === 'peca' ? hashParamsPeca(corpo) : hashParamsAtividade(corpo));
  return chamadasAtividadeTutor.reivindicar(hash);
}

/**
 * Executa um pedido do tutor via MCP `mesa` (B.8): GeoGebra pela ponte do
 * quadro, cartão pela fábrica B.7 (o `cardDraft` vindo do modelo) e
 * prévia/publicação de atividade pelo medidor + loja de atividades.
 * @param {any} pedido `{id, kind, ...}` vindo do Rust
 * @returns {Promise<any>} o resultado que volta ao MCP
 */
async function executarPedidoMesa(pedido) {
  if (pedido.kind === 'mcp-tools-list') {
    return listarFerramentasMcp({papel: pedido.papel, ingles: pedido.ingles === true});
  }
  if (pedido.kind === 'mcp-tool-call') {
    const conversaMcp = typeof pedido.conversa === 'string' ? pedido.conversa : '';
    pedidosMcpEmCurso += 1;
    ociosidadeTutor?.marcarAtividade();
    try {
      return await executarFerramentaMcp(pedido, {
        delegarCartao: () => lateralSoltaViva && !pedidoDaConversaNaTela({conversa: conversaMcp}),
        executarPonte: async (kind, corpo) => {
          const sub = corpo && typeof corpo.kind === 'string' && corpo.kind !== kind ? corpo.kind : undefined;
          const pedidoPonte = {
            ...corpo,
            ...(sub ? {cardKind: sub} : {}),
            id: pedido.id,
            kind,
            conversa: conversaMcp,
          };
          try {
            return await executarPedidoMesa(pedidoPonte);
          } catch (erro) {
            return {error: traduzirErroAtividade(erro, idiomaTutorAtual())};
          }
        },
      });
    } finally {
      pedidosMcpEmCurso = Math.max(0, pedidosMcpEmCurso - 1);
    }
  }
  if (pedido.kind === 'geogebra-run') {
    return metodosGgbQuadro.ggbTutorRun({command: pedido.command, continuar: pedido.continuar === true});
  }
  if (pedido.kind === 'geogebra-state') {
    return metodosGgbQuadro.ggbTutorState();
  }
  if (pedido.kind === 'geogebra-shot') {
    await metodosGgbQuadro.ggbTutorState();
    const {dataUrl} = await metodosGgbQuadro.ggbShot();
    /* Contrato do tutor (o `service.screenshot` da 1.5.3): o base64 cru
       do PNG, sem o prefixo `data:` que o `ggbShot` do renderer devolve. */
    const png = typeof dataUrl === 'string'
      ? dataUrl.replace(/^data:image\/png;base64,/, '')
      : '';
    return {png};
  }
  const cartao = obterCartaoB7();
  /* Antes de qualquer espera: o aluno pode trocar de conversa no meio, e o que
     conta é a conversa que pediu, não a que estiver na tela depois. */
  const naTela = pedidoDaConversaNaTela(pedido);
  const chaveNaTela = conversaNaTelaB7();
  const escopoNaTela = naTela ? await cartao.capturarEscopoAtividade() : null;
  const chaveDaConversa = async () => (naTela ? chaveNaTela : (await obterTutorMateria().lugar(pedido.conversa)).principal);
  const {id: _idPedido, kind: _kindPedido, cardKind: _cardKindPedido, conversa: _conversaPedido, ...plano} = pedido;
  const specPlano = () => pedido.spec || plano;
  if (pedido.kind === 'card' && pedido.cardKind !== 'note') {
    /* `cards.show` fiel (`card-host.cjs:42`): o cartão fica na conversa que
       pediu e espera nela se o aluno estiver em outra. */
    const args = pedido.args && typeof pedido.args === 'object' ? pedido.args : plano;
    const bruto = {kind: pedido.cardKind || 'quiz', args};
    const lugar = naTela ? {principal: chaveNaTela, lateral: null} : await obterTutorMateria().lugar(pedido.conversa);
    const criado = lugar.lateral
      ? await lateral.mostrarCartaoDe(lugar.lateral, bruto) : await cartao.mostrarCartao(bruto, lugar.principal);
    if (!criado) throw obterTutorMateria().erro('err.sidechat.wrongSession');
    return {shown: true, id: criado.id || ''};
  }
  if (pedido.kind === 'note-suggest' || pedido.kind === 'card') {
    /* `suggestNoteFromGrant` fiel (`card-host.cjs:52`): "Guardar" grava na matéria aberta. */
    if (!naTela) throw obterTutorMateria().erro('err.note.sessionChanged');
    const nota = await cartao.mostrarCartaoNota({titulo: plano.titulo || plano.args?.titulo, conteudo: plano.conteudo || plano.args?.conteudo}, chaveNaTela);
    if (pedido.kind === 'card') return {shown: true, id: nota?.id || '', titulo: plano.titulo || ''};
    return {suggested: true, id: nota?.id || '', title: pedido.titulo || ''};
  }
  if (pedido.kind === 'activity-preview') {
    /* B.11 fatia 11 (#6): o medidor mede altura e erros; a impressão do PNG
       é da impressora escondida, fora do medidor — como a `capturePage` da
       janela oculta fiel. Sem impressão, o erro sobe (nunca o texto calado
       sem imagem que a 1.5.3 só devolve quando não tem print). */
    const conversaDaPrevia = await chaveDaConversa();
    const temaPrevia = pedido.theme === 'escuro' || pedido.theme === 'dark' ? 'dark' : pedido.theme === 'claro' || pedido.theme === 'light' ? 'light' : undefined;
    /* B5: a largura útil do pedido (`cleanWidth` fiel: 240–1.600, senão a
       coluna de 360) vale para medir E imprimir — antes media a 760 px
       fixos e imprimia noutra largura. */
    const larguraNumero = Math.round(Number(pedido.width));
    const larguraPrevia = Number.isFinite(larguraNumero) && larguraNumero > 0
      ? Math.min(1600, Math.max(240, larguraNumero)) : 360;
    const temaTexto = temaPrevia === 'dark' ? 'escuro' : 'claro';
    const medidor = obterMedidorPrevia();
    const specMedido = specPlano();
    const medido = await medidor.medir(specMedido, temaPrevia, larguraPrevia);
    /* B7: o console completo do runtime (o `consoleOf` fiel); o fallback
       mantém a costura dos falsos antigos, que só devolviam `errors`. */
    const mensagens = Array.isArray(medido.consoleMessages)
      ? medido.consoleMessages
      : (medido.errors || []).map((/** @type {any} */ erro) => ({
        level: 'error', text: typeof erro === 'string' ? erro : String(erro?.message || erro),
      }));
    const alturaPrevia = Math.min(4000, Math.max(48, Number(medido.height) || 48));
    const impresso = await obterImpressora().imprimir(medidor.montarDocumentoEstatico(specMedido, temaPrevia), {
      largura: larguraPrevia, altura: alturaPrevia, tema: temaTexto,
    });
    const previaId = typeof medido.previaId === 'string' && medido.previaId ? medido.previaId : '';
    /* `activity-preview.cjs:268`: a prévia guarda o rascunho no escopo da
       conversa (TTL 30 min, teto 32; `activity-preview-drafts.cjs:22-23,103-105`). */
    if (previaId && conversaDaPrevia) cartao.registrarPreviaMedida({conversationId: conversaDaPrevia}, previaId, specMedido);
    const resultado = {
      previewed: true, previaId, width: larguraPrevia,
      theme: temaTexto, capturedHeight: alturaPrevia,
      contentHeight: Number(medido.height) || 0, consoleMessages: mensagens,
      /* C3: o screenshot carrega o tamanho, como o do host fiel. */
      screenshot: {data: impresso.data, mimeType: impresso.mimeType, width: impresso.width, height: impresso.height},
    };
    if (previaId && conversaDaPrevia && !mensagens.some((/** @type {any} */ m) => m.level === 'error') && !(medido.errors || []).length) {
      try {
        /* `publishPreviewResult` fiel (`activity-host.cjs:152-166`): publica o
           rascunho no id sintético `previa:<previaId>` (`:161`); sem rascunho
           (vencido/outra conversa) devolve o resultado sem publicar. */
        const publicado = await cartao.publicarResultadoPreviaAtividade({
          scopeRef: escopoNaTela?.scopeRef, conversationId: conversaDaPrevia, previaId,
        });
        /* `publishPreviewResult` fiel (`desk/activity-host.cjs:160-162`):
           `{id, version, title, ...(view?), ...(revision?)}`. */
        if (publicado) {
          resultado.activity = {
            id: publicado.id, version: publicado.version, title: publicado.title,
            ...(publicado.view ? {view: publicado.view} : {}),
            ...(publicado.revision ? {revision: true} : {}),
          };
        }
      } catch (erro) {
        resultado.publishError = traduzirErroAtividade(erro, idiomaTutorAtual());
      }
    }
    return resultado;
  }
  if (pedido.kind === 'activity-publish') {
    const previaIdPedido = typeof plano.previaId === 'string' && plano.previaId ? plano.previaId : '';
    /* Com previaId a ponte manda só textos + previaId (`activity-bridge.cjs:
       144-173`): o conteúdo vem do rascunho; html/css/js junto com previaId
       segue para o conflito fiel (`:146-150`). */
    const spec = previaIdPedido ? (pedido.spec || plano) : specPlano();
    if (!spec || (!spec.html && !spec.js && !previaIdPedido)) throw new Error('A atividade precisa de html ou js: os dois vieram vazios.');
    if (!escopoNaTela) throw cartao.erroForaDaTela();
    const toolCallIdPedido = typeof plano.toolCallId === 'string' && plano.toolCallId
      ? plano.toolCallId
      : (typeof spec?.toolCallId === 'string' ? spec.toolCallId : '');
    const toolCallId = await identificarChamadaAtividade('atividade', pedido, toolCallIdPedido);
    const specPublicacao = {
      ...spec,
      ...(typeof plano.activityId === 'string' && plano.activityId ? {activityId: plano.activityId} : {}),
      ...(previaIdPedido ? {previaId: previaIdPedido} : {}),
    };
    const publicado = await cartao.publicarAtividadeDaPonte({
      scopeRef: escopoNaTela.scopeRef, conversationId: chaveNaTela, spec: specPublicacao, toolCallId,
    });
    return {
      published: true, id: publicado.id, version: publicado.version,
      title: publicado.title || spec.title || '', view: spec.kind || 'atividade',
      ...(publicado.measureFailed ? {measureFailed: true} : {}),
      ...(publicado.previaId ? {previaId: publicado.previaId} : {}),
    };
  }
  if (pedido.kind === 'piece-publish') {
    /* DECISÃO B.11 nº 7 (fatia 12): pick fiel e publicação na loja com o
       documento do kit. A validação (`checkPiece`) e a inspeção (`inspect`)
       moram no `publish` da ponte (`publicarAtividade`, sob o escopo de
       atividade), como no `activity-host.cjs:105-137` da 1.5.3. A revisão
       por `pecaId` vira `activityId` no spec (`activity-piece.cjs:16-26`). */
    const peca = obterPeca12();
    const payload = peca.montarPayloadPeca(plano);
    if (!escopoNaTela) throw cartao.erroForaDaTela();
    const toolCallId = await identificarChamadaAtividade('peca', pedido, payload.toolCallId, payload.paramsHash);
    const specPublicacao = payload.activityId ? {...payload.spec, activityId: payload.activityId} : payload.spec;
    const publicado = await cartao.publicarAtividadeDaPonte({
      scopeRef: escopoNaTela.scopeRef, spec: specPublicacao, toolCallId,
    });
    return {
      published: true, id: publicado.id, version: publicado.version,
      title: publicado.title || payload.spec.title || '', view: 'atividade',
      ...(publicado.measureFailed ? {measureFailed: true} : {}),
      activity: {id: publicado.id, version: publicado.version, title: publicado.title || payload.spec.title || ''},
    };
  }
  if (pedido.kind === 'piece-inspect') {
    /* `viewPiece` fiel (`desk/activity-host.cjs:198-214`): `pickPieceViewPayload`
       valida o pedido; por id lê a peça publicada na loja da conversa que pediu
       (`store.list`/`store.read`) e peça ausente/incompleta é `MISSING` com
       `invalidValue`; entradas desconhecidas recusam com `BAD_INPUT` contra as
       declaradas pela peça antes de rodar o roteiro. A inspeção roda com
       `capture:true` (`inspectPiece`, `desk/activity-preview.cjs:174-223`) e
       devolve `screenshot` (PNG base64 + width/height) além de
       passos/avisos/quadros/entradas/bloqueante. */
    const peca = obterPeca12();
    const montado = peca.montarPayloadVerPeca(plano);
    let definicao = montado.spec?.peca;
    if (!definicao) {
      const conversaDaPeca = await chaveDaConversa();
      if (!conversaDaPeca) throw erroPecaIdAusente(montado.pecaId);
      const itens = await cartao.lojaAtividades.listar(conversaDaPeca);
      const achado = itens.find((/** @type {any} */ item) => item.id === montado.pecaId);
      if (!achado) throw erroPecaIdAusente(montado.pecaId);
      const lido = await cartao.lojaAtividades.ler(conversaDaPeca, achado.id, achado.version);
      definicao = lido?.spec?.peca;
      if (!definicao) throw erroPecaIdAusente(montado.pecaId);
    }
    validarEntradasVerPeca({peca: definicao}, montado.entradas);
    const inspecao = await inspecionarPecaExecutor12(definicao, montado.entradas, {
      capture: true, theme: montado.theme, width: montado.width,
    });
    return {viewed: true, ...inspecao, ...(montado.pecaId ? {pecaId: montado.pecaId} : {})};
  }
  if (pedido.kind === 'figure-inspect') {
    /* B.11 fatia 11 (#8): a figura sai pelo markup do chat fiel — a cerca
       `plot` é desenhada pelo renderer (`--fg`/`plot-figure`), medida no
       documento montado e impressa em PNG (#6). O tipo vem em `cardKind`:
       o Rust grava a rota em `kind` e o `plot`/`svg` do modelo em
       `cardKind` (o `plano` perde os dois). */
    const {ajudantes} = nucleosB7();
    const pedidoFigura = validarPedidoFigura({...plano, kind: pedido.cardKind || plano.kind});
    const markupFigura = /** @type {any} */ (globalThis).__summaFigura?.markup;
    if (typeof markupFigura !== 'function') {
      throw new Error('ver_figura indisponível: o markup do chat ainda não montou (renderer da casca não terminou o boot).');
    }
    const corpoFigura = montarCorpoFigura(pedidoFigura.kind, pedidoFigura.source, {
      markup: markupFigura, figureMarkdown: ajudantes.figureMarkdown,
    });
    const temaFigura = pedidoFigura.theme === 'escuro' ? 'dark' : 'light';
    /* B4: o documento da figura não passa pelos tetos de cartão — um corpo
       só de `.plot-warning` (plot inválido) monta e imprime o aviso. */
    /* Documento ESTÁTICO: a medição lê o DOM sob srcdoc, onde o WebKit não
       executa script inline (a inserção por script deixaria a raiz vazia). */
    const documentoFigura = montarDocumentoFigura(
      corpoFigura, temaFigura,
      (specF, metaF, cssF) => montarDocumentoAtividade(specF, metaF, cssF, {estatico: true}),
      ajudantes.documentThemeCss(temaFigura, 'graphite'),
    );
    /* A medição é a leitura preferida; falhou (ou voltou com erros), as
       contagens e os avisos saem do corpo impresso — nunca do nada. */
    const doCorpo = contagensDoCorpo(corpoFigura);
    /** @type {any} */
    let medidoFigura = null;
    try {
      medidoFigura = await obterMedidorPrevia().medirDocumento(documentoFigura, {
        largura: pedidoFigura.width,
        sobreposicoes: (/** @type {any} */ svg) => {
          try { return ajudantes.overlapReport?.(svg) || []; } catch { return []; }
        },
      });
      if ((medidoFigura.errors || []).length) medidoFigura = null;
    } catch (erro) {
      registrarReal('mesaFigura', `medição da figura falhou, contagens do corpo: ${erro instanceof Error ? erro.message : String(erro)}`);
      medidoFigura = null;
    }
    const {warnings, removed} = montarAvisosFigura({
      kind: pedidoFigura.kind, source: pedidoFigura.source, corpoHtml: corpoFigura,
      infoDocumento: {
        plotWarnings: medidoFigura ? medidoFigura.plotWarnings : doCorpo.plotWarnings,
        overlaps: medidoFigura ? medidoFigura.overlaps : [],
      },
      ajudantes,
      documento: typeof document !== 'undefined' ? document : null,
    });
    const alturaFigura = Math.min(4000, Math.max(48, Number(medidoFigura?.height) || 48));
    /* B1/B4: a impressão é do documento inteiro (aviso incluso); se ela
       falhar, avisos e removidos voltam com o erro nomeado — o texto
       nunca sai calado no lugar da imagem que a 1.5.3 tentou imprimir. */
    /** @type {any} */
    let impressoFigura = null;
    let erroImpressao = '';
    try {
      impressoFigura = await obterImpressora().imprimir(documentoFigura, {
        largura: pedidoFigura.width, altura: alturaFigura, tema: pedidoFigura.theme, figura: true,
      });
    } catch (erro) {
      erroImpressao = erro instanceof Error ? erro.message : String(erro);
      registrarReal('mesaFigura', `impressão da figura falhou: ${erroImpressao}`);
    }
    return {
      viewed: true, width: pedidoFigura.width, theme: pedidoFigura.theme,
      contentHeight: Number(medidoFigura?.height) || 0,
      plots: medidoFigura ? medidoFigura.plots : doCorpo.plots,
      svgs: medidoFigura ? medidoFigura.svgs : doCorpo.svgs,
      warnings, removed,
      ...(impressoFigura
        ? {screenshot: {data: impressoFigura.data, mimeType: impressoFigura.mimeType, width: impressoFigura.width, height: impressoFigura.height}}
        : {printError: erroImpressao}),
    };
  }
  if (pedido.kind === 'review-proposal') {
    /* B.11 fatia 11 (#9): o diálogo fiel abre e espera a decisão do aluno —
       aprovar grava o pendente de verdade, cancelar/prazo não grava.
       B10: o cliente MCP que cai no meio aborta o `signal` — o host
       desanexa (`pending`/`cancelled`) e o diálogo segue aberto. */
    const controlador = new AbortController();
    controladoresRevisao.set(String(pedido.id), controlador);
    try {
      return await obterHostRevisao().propor({
        question: plano.question, attempt: plano.attempt,
        difficulty: plano.difficulty, errorKind: plano.errorKind,
      }, {signal: controlador.signal, foraDaTela: !naTela});
    } finally {
      controladoresRevisao.delete(String(pedido.id));
    }
  }
  if (pedido.kind === 'pdf-page') {
    /* S1-B: o host deriva biblioteca e exatos (avulsos + chatpdf da sessão);
       o renderer só envia caminho e sessão corrente. */
    const resolver = () => invoke('casca_pdf_resolver', {caminho: String(plano.path || ''), sessao: sessaoB7()});
    const resolvido = await resolver().catch(async (/** @type {unknown} */ recusa) => {
      /* Com outra matéria na tela, a biblioteca da conversa pode ainda não ter
         sido varrida nesta abertura do app: a varredura do Rust a autoriza. */
      try { await obterTutorMateria().listar(pedido); } catch { throw recusa; }
      return resolver();
    });
    registrarStatPdf12(resolvido.caminho, {mtimeMs: resolvido.mtimeMs, size: resolvido.tamanho});
    const lido = await obterLeitorPdf12().ler({
      file: resolvido.caminho,
      first: plano.first, last: plano.last, imagem: plano.imagem,
      girar: plano.girar, recorte: plano.recorte, ampliar: plano.ampliar, marcas: plano.marcas,
    });
    citacoesTutor.anotarTotal(String(plano.path || ''), lido.total);
    return {read: true, ...lido};
  }
  if (pedido.kind === 'material-search') return obterTutorMateria().buscar(pedido);
  if (pedido.kind === 'materials-list') return obterTutorMateria().listar(pedido);
  if (pedido.kind === 'progress-view') return obterTutorMateria().progresso(pedido);
  if (pedido.kind === 'notebook-page') {
    /* DECISÃO B.11 nº 10 (fatia 12): parser do `.xopp` + lista branca do
       fundo em caderno-shim; gzip/stat/exportação nos comandos Rust. A
       lista conhecida é a mesma do `mtimeXopp` (autorizados na UI). */
    const lido = await lerPaginaCaderno(
      {caminho: plano.caminho, pagina: plano.pagina},
      await montarDepsCaderno(),
    );
    return {read: true, ...lido};
  }
  if (pedido.kind === 'book-page') {
    /* O livro vem do MCP daquela conversa (`SUMMA_BOOK_ID`); sem ele, a
       recusa fiel da ponte. Com ele, o portão de leitura completo do módulo. */
    if (typeof pedido.livro !== 'string' || !pedido.livro) {
      return {
        error: String(estadoEmMemoria.uiLanguage || estadoEmMemoria.language || idioma) === 'en'
          ? 'This session is not allowed to publish activities.'
          : 'Esta sessão não está autorizada a publicar atividades.',
      };
    }
    const lido = await obterLivrosB7().livroLeituraTutor(pedido.livro, plano.pagina);
    return {read: true, ...lido};
  }
  if (pedido.kind === 'pdf-create') {
    /* Reabertura 20/12 (D30/fix 473): o `criar_pdf` da ponte mesa vira o
       `prepareTutorMaterial` fiel (`boot-host.mts:391`): valida o pedido,
       confere com `checkMaterial`, cria o rascunho no workspace Livre ou na
       matéria e emite `onTutorMaterial` (`tutor-material`). */
    if (!naTela) throw new Error(textoMaterialTutorEm(idiomaTutorAtual(), 'sessionChanged'));
    const controlador = new AbortController();
    controladoresPdf.set(String(pedido.id), controlador);
    try {
      return await produtorMaterialTutor.preparar({
        title: pedido.title, markdown: pedido.markdown, modelo: pedido.modelo, opcoes: pedido.opcoes,
      }, {signal: controlador.signal});
    } finally {
      controladoresPdf.delete(String(pedido.id));
    }
  }
  throw new Error(`pedido ${pedido.kind} fora do recorte B.11 da ponte mesa`);
}

/** Responde um pedido MCP ao Rust, tenha ele dado certo ou errado. */
async function aoPedidoMesa(pedido) {
  if (!pedido || typeof pedido.id !== 'string') return;
  /** @type {any} */
  let resultado;
  try {
    resultado = await executarPedidoMesa(pedido);
  } catch (erro) {
    resultado = {error: traduzirErroAtividade(erro, idiomaTutorAtual())};
  }
  registrarReal('mesaPedido', `${pedido.kind} -> ${resultado?.error ? `erro: ${String(resultado.error).slice(0, 120)}` : 'ok'}`);
  await invoke('casca_mesa_responder', {id: pedido.id, resultado}).catch(() => {});
}

/**
 * A leitura de uma página do caderno com o mundo deste boot (o portão da
 * fatia 12): lista conhecida canônica, gzip/stat/exportação pelos comandos
 * Rust. O executor `notebook-page` e a miniatura da ponte Ambitus leem pela
 * mesma função — um furo só, um comportamento só.
 * @param {string} caminho @param {number} pagina
 * @returns {Promise<any>}
 */
async function lerPaginaCadernoComMundo(caminho, pagina) {
  const idioma12 = String(estadoEmMemoria.uiLanguage || estadoEmMemoria.language || idioma) === 'en' ? 'en' : 'pt-BR';
  const conhecidosCanonicos = new Set();
  for (const conhecido of conjuntoXopp.autorizados()) {
    conhecidosCanonicos.add((await caminhoRealExecutor(conhecido)) || conhecido);
  }
  return lerPaginaCaderno(
    {caminho, pagina},
    {
      conhecidos: () => [...conhecidosCanonicos],
      realpath: caminhoRealExecutor,
      lerBytes: async (file) => bytesB64Executor(await invoke('ler_xopp', {caminho: file})),
      gunzip: descomprimirGzipCaderno,
      statArquivo: statExecutor12,
      arquivoExiste: async (p) => (await statExecutor12(p)) !== null,
      pdfAuthorize: pdfAutorizarExecutor12,
      exportarPagina: async ({xml, file, pagina: paginaExportada, anexos}) => {
        const exportado = await invoke('casca_caderno_exportar', {
          xml, pagina: paginaExportada,
          xournalPath: await xournalPathExecutor12(),
          anexos: anexos.map((a) => ({de: a.source, para: a.filename})),
          nomeBase: nomeBaseCaderno12(file),
          idioma: idioma12,
          caminho: file,
          sessao: sessaoB7(),
        });
        return {png: String(exportado?.png || ''), backgroundIgnored: exportado?.backgroundIgnored === true};
      },
      idioma: () => idioma12,
    },
  );
}

/**
 * A miniatura de uma página que chegou sem PNG (`sendPageThumbnail` fiel):
 * renderiza pelo mesmo leitor do executor; falha ou página sem imagem
 * devolve null e o cartão fica com o ícone, como na fiel.
 * @param {{caminho: string, pagina: number}} pagina
 * @returns {Promise<string | null>}
 */
async function renderThumbAmbitus(pagina) {
  try {
    const lido = await lerPaginaCadernoComMundo(pagina.caminho, pagina.pagina);
    return typeof lido?.image === 'string' && lido.image ? `data:image/png;base64,${lido.image}` : null;
  } catch {
    return null;
  }
}

/** Bytes binários (`ArrayBuffer`/view no IPC nativo, `Array` no fallback postMessage) ou base64 (`ler_xopp`/mocks) → Uint8Array. */
function bytesB64Executor(b64) {
  if (b64 instanceof ArrayBuffer) return new Uint8Array(b64);
  if (ArrayBuffer.isView(b64)) return new Uint8Array(b64.buffer, b64.byteOffset, b64.byteLength);
  if (Array.isArray(b64)) return new Uint8Array(b64);
  const binario = atob(String(b64 || ''));
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return bytes;
}

/**
 * As dependências do `lerPaginaCaderno` (followup R12, DECISÃO D22): uma só
 * montagem para o executor do notebook e para o `desk.readNotebookPage` —
 * lista conhecida canonizada, bytes/stat pelos comandos Rust, exportação
 * da página pelo conversor de caderno.
 * @returns {Promise<any>} deps do parser de caderno
 */
async function montarDepsCaderno() {
  const idioma12 = String(estadoEmMemoria.uiLanguage || estadoEmMemoria.language || idioma) === 'en' ? 'en' : 'pt-BR';
  const conhecidosCanonicos = new Set();
  for (const conhecido of conjuntoXopp.autorizados()) {
    conhecidosCanonicos.add((await caminhoRealExecutor(conhecido)) || conhecido);
  }
  return {
    conhecidos: () => [...conhecidosCanonicos],
    realpath: caminhoRealExecutor,
    lerBytes: async (/** @type {string} */ file) => bytesB64Executor(await invoke('ler_xopp', {caminho: file})),
    gunzip: descomprimirGzipCaderno,
    statArquivo: statExecutor12,
    arquivoExiste: async (/** @type {string} */ p) => (await statExecutor12(p)) !== null,
    pdfAuthorize: pdfAutorizarExecutor12,
    exportarPagina: async (/** @type {any} */ pedido) => exportarPaginaCaderno12(pedido, idioma12),
    idioma: () => idioma12,
  };
}

/**
 * @param {any} pedido página a exportar ({xml, file, pagina, anexos})
 * @param {string} idioma12 idioma do conversor
 * @returns {Promise<{png: string, backgroundIgnored: boolean}>} PNG em base64 e recusa real do host
 */
async function exportarPaginaCaderno12(pedido, idioma12) {
  const exportado = await invoke('casca_caderno_exportar', {
    xml: pedido.xml, pagina: pedido.pagina,
    xournalPath: await xournalPathExecutor12(),
    anexos: pedido.anexos.map((/** @type {any} */ a) => ({de: a.source, para: a.filename})),
    nomeBase: nomeBaseCaderno12(pedido.file),
    idioma: idioma12,
    caminho: pedido.file,
    sessao: sessaoB7(),
  });
  return {png: String(exportado?.png || ''), backgroundIgnored: exportado?.backgroundIgnored === true};
}

/** Nome final do `.xopp` mesmo com separador Windows (`C:\pasta\a.xopp`). */
function nomeBaseCaderno12(file) {
  return String(file).split(/[/\\]/).pop() || 'caderno.xopp';
}

let pdfjsExecutorCache = null;
async function carregarPdfjsExecutor() {
  if (!pdfjsExecutorCache) {
    pdfjsExecutorCache = (async () => {
      const base = document.baseURI;
      const modulo = await import(/* @vite-ignore */ new URL('pdfjs-dist/build/pdf.mjs', base).href);
      modulo.GlobalWorkerOptions.workerSrc = new URL('pdfjs-worker/pdf.worker.mjs', base).href;
      return modulo;
    })();
  }
  return pdfjsExecutorCache;
}

function urlsPdfjsExecutor() {
  const base = document.baseURI;
  return {
    standardFontDataUrl: new URL('pdfjs-dist/standard_fonts/', base).href,
    cMapUrl: new URL('pdfjs-dist/cmaps/', base).href,
    wasmUrl: new URL('pdfjs-dist/wasm/', base).href,
  };
}

/** Texto por página da busca de estudos: reusa o pdf.js e o texto da página do
 * leitor (`textoDaPaginaPdf`), com o mesmo formato do `defaultPdfText` fiel
 * (páginas `{page,text}`, texto colapsado e título dos metadados). */
async function lerTextoPdfBusca(caminho) {
  const pdfjs = await carregarPdfjsExecutor();
  const bytes = bytesB64Executor(await invoke('ler_pdf', {caminho, finalidade: 'tutor', sessao: sessaoB7()}));
  const loading = pdfjs.getDocument({data: bytes, isEvalSupported: false, useSystemFonts: false, verbosity: 0, fontExtraProperties: true, ...urlsPdfjsExecutor()});
  try {
    const doc = await loading.promise;
    try {
      const meta = await doc.getMetadata().catch(() => null);
      const title = String(meta?.info?.Title || '').trim().slice(0, 160);
      const pages = [];
      const total = Math.min(doc.numPages, 400);
      for (let number = 1; number <= total; number++) {
        const page = await doc.getPage(number);
        const content = await page.getTextContent();
        const body = textoDaPaginaPdf(content.items).replace(/\s+/g, ' ').trim();
        if (body) pages.push({page: number, text: body});
        try { page.cleanup(); } catch { /* página descartável */ }
      }
      return {pages, title};
    } finally { try { await doc.destroy?.(); } catch { /* já destruído */ } }
  } catch (erro) {
    try { await loading.destroy?.(); } catch { /* já destruído */ }
    throw erro;
  }
}

/**
 * Páginas do PDF para o `attachChatPDF` (R4): o equivalente porte do
 * `pdfPageReader.count` fiel (pdf.js abrindo o arquivo já validado em
 * Rust). A costura `__summaContarPaginasPdf` é só dos fumos Node.
 * @param {string} caminho @returns {Promise<number>} a contagem crua do pdf.js
 */
async function contarPaginasChatPdf(caminho) {
  const costura = globalThis.__summaContarPaginasPdf;
  if (typeof costura === 'function') return await costura(caminho);
  const pdfjs = await carregarPdfjsExecutor();
  const bytes = bytesB64Executor(await invoke('ler_pdf', {caminho, finalidade: 'chat-contar'}));
  const loading = pdfjs.getDocument({data: bytes, isEvalSupported: false, useSystemFonts: false, verbosity: 0, fontExtraProperties: true, ...urlsPdfjsExecutor()});
  try {
    const documento = await loading.promise;
    const total = documento.numPages;
    await documento.destroy?.().catch(() => {});
    return total;
  } catch (erro) {
    await loading.destroy?.().catch(() => {});
    throw erro;
  }
}

let leitorPdf12 = null;
/** @type {Map<string, {mtimeMs: number, size: number}>} */
const statPdf12 = new Map();
const MAX_STAT_PDF_12 = 256;
/** @param {string} caminho @param {{mtimeMs: number, size: number}} valor */
function registrarStatPdf12(caminho, valor) {
  if (statPdf12.has(caminho)) statPdf12.delete(caminho);
  statPdf12.set(caminho, valor);
  while (statPdf12.size > MAX_STAT_PDF_12) {
    const maisAntigo = statPdf12.keys().next().value;
    if (maisAntigo === undefined) break;
    statPdf12.delete(maisAntigo);
  }
}
function obterLeitorPdf12() {
  if (!leitorPdf12) {
    leitorPdf12 = criarLeitorPaginasPdf({
      carregarPdfjs: carregarPdfjsExecutor,
      lerBytes: async (file) => bytesB64Executor(await invoke('ler_pdf', {caminho: file, finalidade: 'tutor', sessao: sessaoB7()})),
      statArquivo: (file) => statPdf12.get(file) || null,
      renderPage: ({page, girar, recorte, ampliar, marcas}, {doc, signal}) => renderizarPaginaPdf({doc}, page, {girar, recorte, ampliar, marcas, signal}),
      urlsPdfjs: urlsPdfjsExecutor(),
    });
  }
  return leitorPdf12;
}

/** Caminho canônico pelo Rust (a lista conhecida do caderno compara assim). */
async function caminhoRealExecutor(caminho) {
  try {
    return (await invoke('casca_caminho_real', {caminho})) || null;
  } catch {
    return null;
  }
}

/** Stat simples pelo Rust para o executor do caderno. */
async function statExecutor12(caminho) {
  try {
    const stat = await invoke('casca_stat_simples', {caminho});
    return stat ? {tamanho: stat.tamanho, mtimeMs: stat.mtimeMs, ehArquivo: stat.ehArquivo} : null;
  } catch {
    return null;
  }
}

/** Autorização de fundo PDF do caderno: a mesma do `ler_pdf` (resolver Rust). */
async function pdfAutorizarExecutor12(resolvido) {
  try {
    const resposta = await invoke('casca_pdf_resolver', {
      caminho: String(resolvido || ''),
      sessao: sessaoB7(),
    });
    return resposta?.caminho || null;
  } catch {
    return null;
  }
}

/** O caminho do Xournal++ da config do vault (vazio = `xournalpp` do PATH).
 *  `casca_config_ler` devolve o wrapper `ConfigLida` (`config.rs:558-573`): o
 *  caminho salvo/autodetectado com `config.json` mora em `config.xournalPath`;
 *  no Linux virgem (`existe: false`, `config: null`) o detectado chega em
 *  `xournal_path_linux`, como o `seedConfig` fiel. */
async function xournalPathExecutor12() {
  try {
    const lida = await invoke('casca_config_ler');
    return String(lida?.config?.xournalPath || lida?.xournal_path_linux || '');
  } catch {
    return '';
  }
}

/**
 * Inspeção de peça no executor (fatia 12; captura da folha como a 1.5.3):
 * o CSP da casca bloqueia o `new Function` local (e o script inline de um
 * `srcdoc`), então — como a janela oculta sandboxada da fiel — a gravação
 * dupla roda num documento de análise servido pelo protocolo
 * `mesa-activity` na origem da plataforma (no Windows, o host de workaround
 * do WebView2; lib inline, roteiro como código literal) e volta por
 * postMessage. O documento temporário é gravado pelo comando do card
 * (`casca_atividade_doc_gravar`) fora da loja de atividades: não
 * aparece em nenhuma lista. Fora da janela (teste Node) o caminho
 * síncrono puro responde. O CSS de tema é opcional aqui: o documento
 * é invisível e `__summaB7` pode ainda não ter sido publicado pelo
 * ESM do renderer na corrida de boot da sonda.
 *
 * Com `capture` (padrão no `inspectPiece` fiel,
 * `desk/activity-preview.cjs:177,201-209`), a folha é pintada
 * (`inspecionar.pintarFolha`, `inspecionar.mjs:79-133`) no documento da
 * análise com `folha: true`, o conteúdo é medido na largura limpa
 * (`cleanWidth`, `:55-59,180`) e impresso pela impressora oculta do porte
 * (`casca_mesa_imprimir`), devolvendo `screenshot: {mimeType:'image/png',
 * data, width, height}` na altura capturada
 * (`Math.min(MAX_CAPTURE, Math.max(120, contentHeight || 360))`, `:201`).
 * `checkPiece` passa `capture:false` (`:229-236`) e não captura.
 * @param {any} definicao peça normalizada @param {Record<string, string>} entradas
 * @param {{capture?: boolean, theme?: any, width?: any}} [opcoes]
 * @returns {Promise<any>} passos/avisos/quadros/entradas/bloqueante/screenshot
 */
async function inspecionarPecaExecutor12(definicao, entradas, opcoes = {}) {
  const peca = obterPeca12();
  const capturar = opcoes.capture !== false;
  const tema = temaVerPeca(opcoes.theme);
  const largura = larguraVerPeca(opcoes.width, 800);
  const entradasLimpa = entradas && typeof entradas === 'object' ? entradas : {};
  const comDocumento = typeof document !== 'undefined';
  /** @type {any} */
  let inspecao = null;
  try {
    inspecao = peca.inspecionarRoteiro(definicao, entradasLimpa, {
      folha: capturar && comDocumento,
      documento: comDocumento ? document : null,
    });
  } catch (erroInspecao) {
    const mensagem = erroInspecao instanceof Error ? erroInspecao.message : String(erroInspecao);
    if (!/unsafe-eval|Content Security|Refused to evaluate/.test(mensagem)) throw erroInspecao;
  }
  if (!inspecao) {
    const codigoAnalise = peca.montarCodigoAnalisePeca(definicao, entradasLimpa, {folha: capturar});
    const idAnalise = `act-analise12-${Date.now().toString(36)}${Math.floor(Math.random() * 46656).toString(36)}`;
    /* Sem `normalizarSpecAtividade`: o teto de `js` da spec do modelo
       (32 KiB) barraria a lib do kit, que é interna e confiável. */
    const documento = montarDocumentoAtividade(
      {title: 'análise de peça', html: '', css: capturar ? peca.cssRoteiro() : '', js: codigoAnalise},
      {id: idAnalise, version: 1, hash: 'analise', theme: tema},
      nucleosB7().ajudantes.documentThemeCss?.(tema, 'graphite') || '',
    );
    await invoke('casca_atividade_doc_gravar', {id: idAnalise, versao: 1, html: documento});
    const quadro = document.createElement('iframe');
    quadro.style.cssText = `position:fixed;left:-10000px;top:0;width:${capturar ? largura : 760}px;height:900px;visibility:hidden;border:0`;
    quadro.title = 'Análise de peça';
    quadro.sandbox = 'allow-scripts';
    quadro.referrerPolicy = 'no-referrer';
    const resultado = await new Promise((resolve, reject) => {
      const prazo = setTimeout(() => {
        window.removeEventListener('message', aoReceber);
        reject(new Error('A análise da peça não voltou em 10000 ms.'));
      }, 10000);
      /** @param {MessageEvent} evento */
      const aoReceber = (evento) => {
        if (evento.source !== quadro.contentWindow) return;
        if (!origemSandboxPostMessageAceita(evento.origin)) return;
        const dados = evento.data;
        if (!dados || dados.v !== 1 || dados.type !== 'peca-run-result') return;
        clearTimeout(prazo);
        window.removeEventListener('message', aoReceber);
        resolve(dados.payload);
      };
      window.addEventListener('message', aoReceber);
      quadro.src = urlDocumentoMesaActivity(idAnalise, 1, plataformaAtual());
      (document.body || document.documentElement).appendChild(quadro);
    }).finally(() => quadro.remove());
    if (resultado?.erro) {
      throw erroMensagemPeca(idiomaPeca12(), 'pieceRecording', {received: resultado.erro});
    }
    const avisos = resultado?.avisos || [];
    inspecao = {
      passos: resultado?.passos, avisos, quadros: resultado?.quadros, entradas: resultado?.entradas || {},
      bloqueante: avisos.some((aviso) => aviso?.bloqueante === true),
      ...(typeof resultado?.folhaHtml === 'string' ? {folhaHtml: resultado.folhaHtml} : {}),
    };
  }
  /** @type {any} */
  const saida = {
    passos: inspecao.passos,
    avisos: inspecao.avisos,
    quadros: inspecao.quadros,
    entradas: inspecao.entradas,
    bloqueante: inspecao.bloqueante,
  };
  if (capturar) {
    const folhaHtml = typeof inspecao.folhaHtml === 'string' ? inspecao.folhaHtml : '';
    const documentoFolha = montarDocumentoAtividade(
      {title: definicao?.titulo || 'folha de peça', html: folhaHtml, css: peca.cssRoteiro(), js: ''},
      {id: 'previa-folha', version: 1, hash: 'folha', theme: tema},
      nucleosB7().ajudantes.documentThemeCss?.(tema, 'graphite') || '',
      {estatico: true, idioma: idiomaPeca12()},
    );
    const impressora = obterImpressora();
    if (typeof impressora.medirFolha !== 'function') {
      throw new Error('impressão: medição da folha indisponível (falta medirFolha na impressora).');
    }
    const contentHeight = await impressora.medirFolha(documentoFolha, largura);
    const capturada = alturaCapturaPeca(contentHeight);
    const impresso = await impressora.imprimir(documentoFolha, {largura, altura: capturada, tema});
    saida.screenshot = {
      mimeType: 'image/png',
      data: impresso.data,
      width: Number(impresso.width) || largura,
      height: Number(impresso.height) || capturada,
    };
  }
  return saida;
}

/** `checkPiece` no executor: inspeciona com as entradas da revisão e recusa com os bloqueantes juntos; `capture:false` (`activity-preview.cjs:233-234`) não traz screenshot. @param {any} definicao @param {Record<string, string>} [entradas] */
async function verificarPecaExecutor12(definicao, entradas = {}) {
  const resultado = await inspecionarPecaExecutor12(definicao, entradas, {capture: false});
  if (resultado.bloqueante) {
    const motivos = resultado.avisos.filter((aviso) => aviso.bloqueante).map((aviso) => aviso.texto).join('; ');
    throw erroMensagemPeca(idiomaPeca12(), 'pieceBlocked', {reasons: motivos});
  }
  return resultado.passos;
}

/** Idioma da casca para as mensagens de peça/atividade (`estadoEmMemoria` ou URL). */
function idiomaPeca12() {
  return String(estadoEmMemoria.uiLanguage || estadoEmMemoria.language || idioma) === 'en' ? 'en' : 'pt-BR';
}

/** Runtime de peças (peca-shim) preguiçoso, no idioma da UI. */
let peca12 = null;
function obterPeca12() {
  if (!peca12) {
    peca12 = criarMetodosPeca({idioma: () => idiomaPeca12()});
  }
  return peca12;
}

/* Porta de `noteStem` (`course-notes.cjs` da 1.5.3): o nome de arquivo a
   partir do título da nota — controles viram espaço, separadores e sinais
   de caminho viram `-`, espaços colapsam, bordas de `.`/`-`/espaço saem e
   nome reservado do Windows ganha `_`. O título cru NUNCA monta o `rel`:
   "Derivadas: regra" grava em `Notas/Derivadas- regra.md`, como na fiel. */
/** @param {string} titulo @param {number} maxTitulo @returns {string} */
function stemNotaTitulo(titulo, maxTitulo) {
  let texto = String(titulo ?? '').normalize('NFC')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[/\\:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\-\s]+/, '')
    .replace(/[.\-\s]+$/, '');
  if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(texto)) texto = `_${texto}`;
  if (texto.length > maxTitulo) texto = texto.slice(0, maxTitulo).replace(/[.\-\s]+$/, '');
  return texto;
}

/* Funil de gravação da nota do cartão (#139), espelho de
   `services.noteSave` + `course-notes.saveNote` da fiel: conteúdo e
   título revalidados aqui (os textos são os de `err.note.badContent`/
   `badTitle`/`badRoot`/`noName` do catálogo pt-BR, os mesmos que o host
   fiel entrega ao renderer), nome saneado pelo `stemNotaTitulo` e
   colisão avançando `-2`, `-3`, … sem nunca sobrescrever. O Rust
   (`criar_nota`) é só o I/O exclusivo: nome tomado volta `NOTA_EXISTE`
   e só ele avança a tentativa. */
/** @param {unknown} titulo @param {unknown} conteudo @returns {Promise<any>} */
async function gravarNotaCursoB7(titulo, conteudo) {
  /* Preguiçoso como na fábrica do cartão: o destructure do nascimento
     pode ser o fallback vazio do boot (antes da publicação de
     `__summaB7` pelo ESM do renderer). */
  const nucleosAgora = nucleosB7().nucleos;
  const maxTitulo = Number(nucleosAgora.tutornotes.maxTitle());
  const maxConteudo = Number(nucleosAgora.tutornotes.maxContent());
  const texto = typeof conteudo === 'string' ? conteudo : '';
  if (!texto.trim() || texto.length > maxConteudo) {
    throw new Error(mensagemTutor('err.note.badContent', {max: maxConteudo}));
  }
  const tituloRuim = (/** @type {string} */ valor) => !valor || valor.length > maxTitulo
    || valor.includes('..') || valor.includes('/') || valor.includes('\\')
    || valor.includes('\n') || valor.includes('\r');
  const erroTitulo = () => new Error(mensagemTutor('err.note.badTitle', {max: maxTitulo}));
  const limpo = typeof titulo === 'string' ? titulo.trim() : '';
  if (tituloRuim(limpo)) throw erroTitulo();
  const stem = stemNotaTitulo(limpo, maxTitulo);
  if (!stem || tituloRuim(stem)) throw erroTitulo();
  const {id: courseId} = cursoAtualB7();
  const freeSessionId = courseId === ID_LIVRE ? livreSessoes.ativo()?.id : undefined;
  for (let tentativa = 0; tentativa < 500; tentativa += 1) {
    const rel = tentativa === 0 ? `Notas/${stem}.md` : `Notas/${stem}-${tentativa + 1}.md`;
    try {
      return await invoke('casca_curso_notas_criar', {courseId, freeSessionId, rel, conteudo: texto});
    } catch (erro) {
      const mensagem = String(/** @type {any} */ (erro)?.message || erro);
      if (mensagem.includes('NOTA_EXISTE')) continue;
      if (mensagem.includes('NOTA_CONTEUDO')) {
        throw new Error(mensagemTutor('err.note.badContent', {max: maxConteudo}));
      }
      /* `NOTA_CAMINHO` e o resto, depois das recusas acima, são falha da
         pasta da matéria no comando — o texto fiel desse caminho. */
      throw new Error(mensagemTutor('err.note.badRoot'));
    }
  }
  throw new Error(mensagemTutor('err.note.noName'));
}

function obterCartaoB7() {
  const pronto = nucleosB7Prontos();
  if (cartaoB7 && (cartaoB7Pronto || !pronto)) return cartaoB7;
  const {nucleos, ajudantes} = nucleosB7();
  cartaoB7 = criarMetodosCartaoAtividades({
    invoke, nucleos, ajudantes,
    registrarLogFiel,
    rascunhosPrevia: obterRascunhosPreviaB7(),
    agora: () => relogioProvaMs ?? Date.now(),
    diretorioCasca: () => String(configCasca?.dir || ''),
    /* Guardas da loja Livre (o `activityScopeIsCurrent`/`activityMutate`
       fiéis: boot-host.mts:261 e desk-guards-host.cjs:42-44). */
    emNavegacao: () => livreSessoes.navegacaoAtiva(),
    emEncerramento: () => atividadesEncerradas,
    geracaoAtividade: () => geracaoAtividade,
    mutacaoAtiva: () => livreSessoes.mutacaoAtiva(),
    esperarMutacao: () => livreSessoes.esperarMutacao(),
    comMutacao: (/** @type {string} */ rotulo, /** @type {any} */ fn) => livreSessoes.comMutacao(rotulo, fn),
    sessaoAtual: () => ({sessionId: conversaNaTelaB7(), conversationId: conversaNaTelaB7()}),
    cursoAtual: () => {
      const curso = cursoAtualB7();
      return {id: curso.id, name: curso.name, pastaCurso: curso.pastaCurso};
    },
    freeSessionId: () => String(livreSessoes.ativo()?.id || estadoEmMemoria.free?.activeId || ''),
    sessaoCartaoForcada: () => sessaoCartaoForcada,
    enviarTextoTutor: async (texto, sessao) => {
      /* O `sendText` fiel (`tutor-prompt-host.cjs:138-144`): durante mutação
         Livre ou navegação o resultado do cartão espera na fila (retryable)
         com a causa achatada por `causeArg`. */
      try {
        livreSessoes.afirmarSemMutacao();
        livreSessoes.afirmarSemNavegacao();
      } catch (erro) {
        return {sent: false, retryable: true, error: causaArg(erro)};
      }
      if (sessao && lateral?.temSessao(sessao)) return lateral.enviarTextoCartao(sessao, texto);
      if (sessao !== sessaoB7()) return {sent: false, retryable: true, error: '\u{E000}quiz.wrongConversation'};
      return deskReal.enviarResultadoCartao(texto, sessao);
    },
    gravarNotaCurso: gravarNotaCursoB7,
    temaAtual: () => (typeof document !== 'undefined' ? document.documentElement?.dataset?.theme : '') || estadoEmMemoria.theme || 'system',
    /* DECISÃO B.11 nº 7 (fatia 12): o documento de peça sai do runtime de
       peças (peca-shim) — corpo do roteiro + folha do kit. */
    montarCorpoPeca: (peca) => obterPeca12().montarCorpoPeca(peca),
    cssRoteiroPeca: () => obterPeca12().cssRoteiro(),
    idiomaAtividade: () => idiomaPeca12(),
    /* Os passos do `publish` fiel (`desk/activity-host.cjs:107-111`):
       validação da peça (com as entradas da revisão, `:125-127`) e medição
       do quadro sob o escopo de atividade. */
    checkPiece: (spec, entradas) => verificarPecaExecutor12(spec.peca, entradas || {}),
    measure: (spec) => medirPublicacaoAtividade(spec),
  });
  cartaoB7.registrar(registrarReal, () => {});
  cartaoB7.assinarCartao(repassarParaATela(ouvintesCartaoDaTela, 'onCard'));
  cartaoB7.assinarAtividade(repassarParaATela(ouvintesAtividadeDaTela, 'onActivity'));
  cartaoB7Pronto = pronto;
  return cartaoB7;
}

/** Delegados preguiçosos: a fábrica (e os núcleos) só nascem na 1ª chamada. */
function delegarB7(obter, nomes) {
  const grupo = {};
  for (const nome of nomes) {
    grupo[nome] = async (...args) => {
      registrarReal(nome, args[0] === undefined ? 'B.7' : args[0]);
      return obter().metodos[nome](...args);
    };
  }
  return grupo;
}

const NOMES_LIVROS_B7 = [
  'livrosListar', 'livrosImportar', 'livrosImportarArxiv', 'livrosConfirmar', 'livrosAbrir',
  'livrosRenomear', 'livrosRemover', 'livrosDevolver',
  'livrosSalvarLeitura', 'livrosCorrigirBlocos', 'livrosMarcas', 'livrosMarcar', 'livrosExercicio',
  'livrosQuizAbrir', 'livrosQuizConcluir', 'livrosQuizDispensar', 'livrosProvaAbrir', 'livrosProvaConcluir',
  'livrosTutorAbrir', 'livrosTutorEnviar', 'livrosTutorParar', 'livrosTutorSelecao',
];
const NOMES_ESTUDO_B7 = [
  'studyNotesRead', 'studyNotesSave', 'studyNotesUndo',
  'studyReviewToday', 'studyReviewGrade', 'studyReviewKind', 'studyReviewTomorrow',
  'reviewSave', 'reviewDraft', 'reviewDraftCancel', 'reviewProposalRespond', 'reviewRemove', 'reviewUndoRemoved', 'reviewUndo',
  'studySearch', 'studySearchCatalog', 'studySearchResolve', 'studySearchOpen',
  'studyStatsSummary', 'studyStatsControl', 'studyStatsReset', 'studyStatsEvent',
  'examRound',
  'courseNotesList', 'courseNotesRead', 'courseNotesWrite', 'courseNotesCreate',
  'courseNotesReveal', 'courseNotesObsidian', 'courseNotesOpenObsidian',
];
const NOMES_CARTAO_B7 = [
  'activityList', 'activityRead', 'activityStateGet', 'activityStateSave', 'activityScope', 'activityColumn', 'activityPublishPreview',
  'cardAnswer', 'cardDraft', 'cardDismiss', 'cardConclude', 'cardSaveNote', 'noteCardSave', 'cardList',
];

const delegadosLivrosB7 = delegarB7(obterLivrosB7, NOMES_LIVROS_B7);
const delegadosEstudoB7 = delegarB7(obterEstudoB7, NOMES_ESTUDO_B7);
const delegadosCartaoB7 = delegarB7(obterCartaoB7, NOMES_CARTAO_B7);

/** Enriquece os dados iniciais com Caderno/cartões isolados (B.7); falha por
    item não derruba o boot (o log nomeia). */
async function enriquecerB7(dados) {
  drenarFilaCicloB7();
  await Promise.all([
    (async () => {
      try {
        /* Nº3: na Livre o Caderno de curso é vazio (o `reviewPayload` fiel
           devolve só livros nela); sem a guarda, um balde semeado antigo
           vazava para a mesa livre. */
        dados.review = await obterEstudoB7().payloadReview(dados.courseId || 'curso-b1');
      } catch (erro) {
        registrarChamada('init.review', `Caderno isolado indisponível: ${erro}`);
      }
    })(),
    (async () => {
      try {
        dados.cards = await obterCartaoB7().metodos.cardList();
      } catch { /* sem sessão de cartões: lista vazia, como no boot sem conversa */ }
    })(),
  ]);
  return dados;
}

/** @type {any} */
/* B.10: as pontes do atualizador de produção para o painel fiel do Sobre
   (`update-host.cjs` + `about-update.mjs` da 1.5.3). O check guarda o
   resultado no Rust; o progresso vem pelo evento `casca-update-progress`. */
async function checarAtualizacao() {
  try {
    const r = await invoke('verificar_atualizacao');
    if (r?.disponivel) {
      dispararOuvintes('onUpdateAvailable', {version: r.versao, status: 'update'});
      return {status: 'update', version: r.versao, notes: r.notas ?? null, current: r.versaoAtual, checkedAt: Date.now()};
    }
    return {status: 'current', version: '', current: r?.versaoAtual ?? '', checkedAt: Date.now()};
  } catch (erro) {
    return {status: 'error', reason: String(erro)};
  }
}

/** O check do boot (`scheduleUpdateCheck` fiel). */
async function verificarAtualizacaoCasca() {
  const resultado = await checarAtualizacao();
  registrarReal('updateCheckBoot', `status=${resultado.status} versao=${resultado.version ?? ''}`);
}

/** O `casca-save-flush` fiel: roda os flushs da UI (com teto de 3 s para um
 * ouvinte travado não prender a janela aberta) e só então fecha. */
async function descarregarEFechar() {
  if (fechamentoEmCurso) return;
  fechamentoEmCurso = true;
  /* O host espera pouco por uma página que não responde; esta respondeu. */
  void invoke('casca_flush_em_curso').catch(() => {});
  registrarReal('casca-save-flush', `ouvintes=${ouvintesSaveFlush.length}`);
  /* Fiel `before-quit` (`desk/main.cjs:445-451`): o `freeze` entra antes do
     fechamento; a gravação dele corre junto com o flush, dentro do mesmo
     teto de 3 s que já existia. */
  const ciclo = encerrarCicloEstudo();
  const flush = Promise.allSettled([
    ...ouvintesSaveFlush.map((fn) => Promise.resolve().then(() => fn())),
    /* A resposta em curso só ia ao disco de 8 em 8 segundos. */
    turnoPrincipal.flush().then(() => turnoPrincipal.aguardar()),
    lateral.gravarEmCurso(),
    /* Com a aba do GeoGebra aberta, o desenho só ia ao disco ao sair dela. */
    metodosGgbQuadro.ggbAoFechar(),
  ]);
  await Promise.race([Promise.allSettled([flush, ciclo]), new Promise((resolver) => setTimeout(resolver, 3000))]);
  /* `before-quit` fiel (`desk/main.cjs:450`): `activityHost.invalidate()`. Só
     agora, porque antes ele recusava a última gravação das atividades. */
  atividadesEncerradas = true;
  invalidarEscopoAtividade(false);
  try {
    await invoke('casca_fechar_janela');
  } catch (erro) {
    registrarChamada('casca-fechar-janela', `falha ao fechar após o flush: ${erro}`);
  }
}

/** Inventário do DOM do leitor para o log quando a sonda não acha o
 * contêiner: título + descritores únicos (id/classe, filhos, altura
 * rolável×visível) dos elementos com pdf/page/vista/folha no nome.
 * Emitido em pedaços ≤140 chars porque registrarReal corta em 160.
 * É o diagnóstico permanente do caminho de falha da rolagem. */
function inventariarDomLeitor() {
  const vistos = new Map();
  for (const el of document.querySelectorAll('*')) {
    const rotulo = `${el.id ? `#${el.id}` : ''}.${String(el.className || '').trim().split(/\s+/).join('.')}`;
    if (!/pdf|page|vista|folha/i.test(rotulo)) continue;
    if (!vistos.has(rotulo)) {
      vistos.set(rotulo, `${rotulo}[filhos=${el.children.length},scroll=${el.scrollHeight}x${el.clientHeight}]`);
    }
    if (vistos.size >= 24) break;
  }
  const texto = `titulo=${JSON.stringify(document.title)} ${[...vistos.values()].join(' ')}`;
  for (let i = 0, n = 0; i < texto.length; i += 140, n++) {
    registrarReal(`rolagemDom${n}`, texto.slice(i, i + 140));
  }
}

/** Contêiner rolável do leitor presente no DOM agora: elemento com
 * pdf/page/vista/folha/leitor no nome, rolar mais alto que a janela
 * visível e com canvases de página dentro; o de maior altura rolável.
 * Derivado do inventário do DOM (não de um seletor chutado): a mesa tem
 * três leitores (livro, estudo livre, curso) com contêineres distintos. */
function acharConteinerRolagem() {
  let melhor = null;
  for (const el of document.querySelectorAll('*')) {
    const rotulo = `${el.id} ${String(el.className || '')}`;
    if (!/pdf|page|vista|folha|leitor/i.test(rotulo)) continue;
    if (el.scrollHeight <= el.clientHeight + 20) continue;
    if (el.querySelectorAll('canvas').length === 0) continue;
    if (!melhor || el.scrollHeight > melhor.scrollHeight) melhor = el;
  }
  return melhor;
}

/** B.10 (destino B.2 nº 7): o harness dirige o scroll real do leitor da
 * casca e emite o `rolagem_fim` da medição, em vez de o harness inventar
 * o fim. A mesa tem três leitores com contêineres distintos (livro:
 * `.livros-vista`; estudo livre: `#free-pdf-form .pdf-view-scroll`;
 * curso: o painel de estudo) — acharConteinerRolagem escolhe pelo DOM
 * presente. Espera páginas renderizadas e altura rolável: antes da
 * primeira página não há scroll real. */
async function dirigirRolagemCasca() {
  let config = null;
  try {
    config = await lerConfigCasca();
  } catch {
    return;
  }
  if (!(config?.rolarCasca ?? config?.rolar_casca)) return;
  const inicio = Date.now();
  let conteiner = null;
  while (!conteiner && Date.now() - inicio < 60000) {
    conteiner = acharConteinerRolagem();
    if (!conteiner) await new Promise((resolver) => setTimeout(resolver, 300));
  }
  if (!conteiner) {
    registrarReal('rolagemCasca', 'sem contêiner rolável com páginas em 60s; rolagem_fim não emitido; inventário do DOM a seguir');
    inventariarDomLeitor();
    return;
  }
  let passos = 0;
  while (passos < 80) {
    const proximo = proximoPassoRolagem(conteiner);
    if (proximo === null) break;
    conteiner.scrollTop = proximo;
    passos += 1;
    await new Promise((resolver) => setTimeout(resolver, 220));
  }
  const fim = {
    passos,
    scrollTop: Math.round(conteiner.scrollTop),
    scrollHeight: conteiner.scrollHeight,
    clientHeight: conteiner.clientHeight,
  };
  registrarReal('rolagemCasca', JSON.stringify(fim));
  void invoke('emitir_evento', {evento: 'rolagem_fim', epochMs: Date.now()}).catch(() => {});
}

/* R2 (revisão geral B.11): as autorizadas da biblioteca nascem das mesmas
   fontes vivas do host fiel (`libraryAuthorizedChats`,
   session-library-host.cjs:46-61): `courseSessions()` da matéria corrente,
   `courseStates[curso].sessions` das outras, o índice livre não promovido e
   o histórico legado ainda não adotado. */
async function autorizadasBiblioteca() {
  /** @type {Record<string, any>[]} */
  const autorizadas = [];
  const vistos = new Set();
  /** @param {Record<string, any>} entrada */
  const adicionar = (entrada) => {
    const chave = JSON.stringify([entrada.courseId, entrada.session]);
    if (!entrada.session || vistos.has(chave)) return;
    vistos.add(chave);
    autorizadas.push(entrada);
  };
  const cursoCorrente = String(cursoAtualB7().id || estadoEmMemoria.courseId || 'curso-b1');
  const nomeAbaLivre = idioma === 'en' ? 'Free' : 'Livre';
  /* `session-library-host.cjs:55`: percorre o `live.courses` mesclado — a
     matéria descoberta no cofre entra na biblioteca com o nome dela. */
  const cursosBiblioteca = metodosConfig.cursosAtuais();
  /** @type {Map<string, string>} */
  const nomesCursos = new Map();
  for (const curso of cursosBiblioteca) {
    if (curso?.id) nomesCursos.set(String(curso.id), String(curso.name || curso.id));
  }
  const nomeSintetico = typeof estadoEmMemoria.courseName === 'string' && estadoEmMemoria.courseName
    ? estadoEmMemoria.courseName : 'Estudo (B.1)';
  const idsCursos = new Set([...nomesCursos.keys(), cursoCorrente]);
  if (!cursosBiblioteca.length) idsCursos.add('curso-b1');
  const caminhoAtual = sessoes.caminhoAtualDoCurso(cursoCorrente);
  for (const cursoId of idsCursos) {
    if (cursoId === ID_LIVRE) continue;
    const incluirAtual = cursoId === cursoCorrente;
    const lista = await sessoes.listaDoCurso(cursoId, {incluirAtual});
    const nomeMateria = cursoId === ID_LIVRE ? nomeAbaLivre
      : cursoId === 'curso-b1' ? nomeSintetico
        : (nomesCursos.get(cursoId) || cursoId);
    for (const sessao of lista) {
      const caminho = typeof sessao.path === 'string' ? sessao.path : '';
      if (!caminho) continue;
      adicionar({
        session: caminho,
        courseId: cursoId, courseName: nomeMateria,
        engine: typeof sessao.engine === 'string' && sessao.engine ? sessao.engine : 'opencode',
        preview: typeof sessao.preview === 'string' ? sessao.preview : '',
        /* O host fiel monta a autorizada da matéria sem título
           (`title:item.title||''` sobre itens {path,started,preview} de
           `courseSessions()`): a fileira cai para a prévia, não para o
           rótulo da loja — o `Conversa N` fica no seletor de sessões. */
        title: '',
        at: Number(sessao.started) || 0, started: Number(sessao.started) || 0,
        current: incluirAtual && caminho === caminhoAtual,
      });
    }
  }
  const nativoAtivo = livreSessoes.ativo()?.nativePath || '';
  for (const item of livreSessoes.indice()) {
    if (item.promoted) continue;
    let previa = typeof item.preview === 'string' ? item.preview : '';
    if (!previa && typeof item.path === 'string' && item.path) {
      try { previa = await sessoes.previewDaSessao(item.path); } catch { /* prévia vazia */ }
    }
    adicionar({
      session: typeof item.path === 'string' ? item.path : '',
      courseId: ID_LIVRE, courseName: nomeAbaLivre,
      engine: typeof item.engine === 'string' && item.engine ? item.engine : 'opencode',
      preview: previa,
      title: typeof item.label === 'string' ? item.label : '',
      at: Number(item.started) || 0, started: Number(item.started) || 0,
      current: cursoCorrente === ID_LIVRE && item.path === nativoAtivo,
    });
  }
  /* Histórico da 1.5.3 (`conversations/` legado) ainda não adotado: as
     mesmas autorizadas do host fiel, com a matéria do descritor (ou do
     registro migrado para Pi/corrompido). */
  if (leitorLegado) {
    const adotados = new Set(autorizadas.flatMap((item) => {
      const caminho = String(item.session || '');
      return [caminho, uuidDoCaminhoConversa(caminho), nomeDoCaminhoConversa(caminho)].filter(Boolean);
    }));
    const nomesVivos = new Set(autorizadas.map((item) => nomeDoCaminhoConversa(String(item.session || ''))).filter(Boolean));
    for (const linha of await leitorLegado.listarConversas()) {
      if ((linha.nativeSessionId && adotados.has(linha.nativeSessionId))
        || nomesVivos.has(nomeDoCaminhoConversa(String(linha.rel || linha.session || '')))) continue;
      const conhecido = linha.courseId === ID_LIVRE || nomesCursos.has(linha.courseId)
        || linha.courseId === cursoCorrente || linha.courseId === 'curso-b1';
      if (!conhecido) {
        registrarChamada('bibliotecaLegado', `${linha.rel}: matéria ${linha.courseId} fora da config — pulada`);
        continue;
      }
      adicionar({
        session: linha.session, courseId: linha.courseId,
        courseName: linha.courseId === ID_LIVRE ? nomeAbaLivre : (nomesCursos.get(linha.courseId) || nomeSintetico),
        engine: linha.engine, preview: linha.preview, title: '',
        at: linha.at, started: linha.started, current: false,
        ...(linha.model ? {model: linha.model} : {}),
      });
    }
  }
  return autorizadas;
}

/** @type {((id: any) => Promise<any>) | null} */
let abrirCursoDentroDeNavegacao = null;
/** @type {((arquivo: any) => Promise<any>) | null} */
let abrirSessaoDentroDeNavegacao = null;

const biblioteca = criarBiblioteca({
  autorizadas: autorizadasBiblioteca,
  lerTextoRotulos: async () => {
    const texto = await invoke('casca_estudo_ler', {nome: ARQUIVO_ROTULOS});
    return typeof texto === 'string' ? texto : null;
  },
  gravarTextoRotulos: async (texto) => {
    await invoke('casca_estudo_gravar', {nome: ARQUIVO_ROTULOS, texto});
  },
  comNavegacao: (/** @type {any} */ fn) => livreSessoes.comNavegacao(fn),
  abrirEntrada: async (alvo) => {
    if (typeof alvo.session === 'string' && alvo.session.startsWith(PREFIXO_LEGADO)) {
      return abrirLegado(alvo.session, alvo.courseId, 'abrir conversa de outra matéria');
    }
    const corrente = cursoAtualB7().id;
    let destino = alvo.courseId;
    if (destino === 'curso-b1' && !metodosConfig.cursosAtuais().some((/** @type {any} */ curso) => curso.id === destino)) {
      // A loja legada de conversas não guarda a matéria de cada sessão.
      destino = corrente === ID_LIVRE
        ? metodosConfig.cursoAtivoConfig({activeCourseId: cursoAntesDoLivre?.courseId})?.id || destino
        : corrente;
    }
    /* Fiel `library-chat-open` (`session-library-host.cjs:99`): a troca de
       matéria da biblioteca para antes de `openSessionWithinNav`, que depois
       grava a abertura da sessão (:87) ou da aba Livre (:79). */
    if (destino !== corrente) await (abrirCursoDentroDeNavegacao || deskReal.switchCourse)(destino, {motivo: 'abrir conversa de outra matéria'});
    return await (abrirSessaoDentroDeNavegacao || deskReal.openSession)(alvo.session);
  },
  idioma: () => idioma,
  registrarReal,
});

/* R8: os métodos de mídia, fiados sobre a pasta isolada corrente; o
   `openImage` (resíduo MID-01/R12) localiza os textos do canal
   `open-image` fiel no idioma vivo da UI, como o `uiMsg` do host. */
const metodosMidia = criarMetodosMidia({
  invoke,
  registrarReal,
  dirCasca: () => configCasca?.dir || '',
  idioma: () => (String(estadoEmMemoria.uiLanguage || estadoEmMemoria.language || idioma) === 'en' ? 'en' : 'pt-BR'),
});

/* R8-followup: o markerize da abertura persiste o registro no Rust a cada
   connect/openSession (o `register` fiel); o payload de tela sai pelo
   `historicoParaTela` do apoio. */
/* O registro guarda uma sessão só, a da Mesa: na lateral a imagem segue no
   próprio payload, como quando a gravação falha. */
const markerizarHistorico = chamadoraEhLateral ? async (/** @type {any} */ mensagens) => mensagens : criarMarkerizadorHistorico({
  gravarRegistro: async (entradas) => await invoke('casca_midia_historico_gravar', {
    entradasJson: JSON.stringify(entradas),
  }),
  registrarReal,
  registrarChamada,
});

/** Snapshot fiel do telefone com o fluxo desligado (DECISÃO D23). */
function snapshotPhoneDesligado() {
  return {state: 'off', count: 0, seen: false, url: '', address: '', candidates: [], qr: null};
}

/* D29: o produtor das linhas do Sobre. O cache da última do Xournal++
   mora no localStorage da webview (mesma forma e TTL de 24 h do
   update.json fiel; sem localStorage — harness Node — vale a memória da
   sessão). `systemNode: false` é a regra #148 da fiel para o bundle: o
   atualizador do porte é o plugin Tauri, sem Node do sistema para medir. */
const CHAVE_CACHE_COMPONENTES = 'summa-componentes-cache';
/** @type {{xournal?: {version: string, at: number}}} */
let cacheComponentesEmMemoria = {};
try {
  const guardado = typeof localStorage !== 'undefined' ? localStorage.getItem(CHAVE_CACHE_COMPONENTES) : null;
  if (guardado) cacheComponentesEmMemoria = JSON.parse(guardado);
} catch { cacheComponentesEmMemoria = {}; }
const componentesAtualizador = criarComponentesAtualizador({
  invoke, registrarReal,
  fatos: async () => ({
    idioma: String(estadoEmMemoria.uiLanguage || estadoEmMemoria.language || idioma) === 'en' ? 'en' : 'pt-BR',
    config: {xournalPath: await xournalPathExecutor12()},
    cache: cacheComponentesEmMemoria,
    gravarUltima: (/** @type {string} */ versao, /** @type {number} */ at) => {
      cacheComponentesEmMemoria = {...cacheComponentesEmMemoria, xournal: {version: versao, at}};
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(CHAVE_CACHE_COMPONENTES, JSON.stringify(cacheComponentesEmMemoria));
      } catch { /* sem persistência: o cache da sessão segue valendo */ }
    },
    systemNode: false, platform: plataformaAtual(),
  }),
});

/* "Relatar um problema": relatório e abertura da issue (relato-shim.mjs). */
const metodosRelato = criarRelato({
  invoke, plataforma: plataformaAtual, catalogo: CATALOGO_DO_LOG,
  versao: () => VERSAO_SUMMA,
  home: () => String(configCasca?.home || ''),
  tutorBinario: () => String(configCasca?.tutorBinario || ''),
  contarPdfs: async () => {
    await metodosConfig.carregarConfig().catch(() => null);
    return Promise.all(metodosConfig.cursosAtuais().map(async (/** @type {any} */ curso) => (await metodosConfig.bibliotecaCursoConfig(curso.path)).library.length));
  },
  gratisAoVivo: async () => {
    if (!idsZenAoVivoTutor) void atualizarZenAoVivoTutor();
    await esperarZenAoVivoTutor(3000);
    return anotarModelos([...(idsZenAoVivoTutor || [])].map((id) => ({provider: 'opencode', id})), {keepFree: true})
      .filter((/** @type {any} */ modelo) => modelo.free?.is)
      .map((/** @type {any} */ modelo) => ({id: modelo.id, policy: modelo.free.policy, policyKey: modelo.free.tail[0].slice(1)}));
  },
  registrarFalha: (erro) => registrarLogFiel('relato', 'warn', redigirDetalheDoErro(`relatório não montado: ${mensagemDoErroInvoke(erro)}`)),
});

/** A carga fiel (`desk-state-sanitize.cjs` + `boot-host.mts:113-120`): o estado
 *  salvo (ou o sintético sem arquivo) entra saneado campo a campo antes do
 *  renderer. @param {string | null | undefined} estadoJson */
function hidratarEstadoSalvo(estadoJson) {
  const salvo = estadoJson ? JSON.parse(estadoJson) : null;
  const carregado = normalizarEstadoCarregado(salvo ?? estadoSintetico(), {plataforma: plataformaAtual()});
  if (salvo && typeof salvo === 'object' && !salvo.activeCourseId && typeof salvo.courseId === 'string' && salvo.courseId) {
    carregado.activeCourseId = salvo.courseId;
  }
  /* O tema da URL (captura claro/escuro) vence o estado salvo. */
  if (temaParam === 'claro' || temaParam === 'escuro') carregado.theme = temaEstado;
  estadoEmMemoria = {...estadoSintetico(), ...carregado};
  /* O estado recém-lido ainda não tem a construção do GeoGebra, que vem do
     cache mais adiante no boot. Sem esquecer o que já foi gravado, um save
     nesse meio leria o vazio como "a pessoa apagou". */
  ggbCache.clear();
}

/** O estudo restaurado limpa e autoriza (o `authorizeRestoredStudy` do
 *  `initialData` fiel). A sonda `bootPdfSplit` prova a semente de produção
 *  (plano §6). */
async function autorizarEstudoRestaurado() {
  estadoEmMemoria.study = await conjuntoXopp.limparEAutorizarRestaurado(estadoEmMemoria.study || {});
}

const deskReal = {
  initialLanguage: idioma,
  tempoEnabled: false,
  init: async () => {
    drenarFilaCicloB7();
    registrarChamada('init', 'real: dados iniciais sintéticos');
    if (!chamadoraEhLateral) void invoke('casca_cadernos_limpar')
      .then((resultado) => {
        if (resultado?.ran === true) {
          registrarReal('limpezaCadernos', `removidos=${(resultado.removed || []).join(',') || 'nenhum'} mantidos=${(resultado.kept || []).join(',') || 'nenhum'}`);
        }
      })
      .catch((erro) => registrarChamada('limpezaCadernos', `limpeza falhou: ${erro}`));
    try {
      const lido = await lerConfigCasca();
      hidratarEstadoSalvo(lido.estadoJson);
      /* A Livre precisa de sessão antes de entregar os dados, inclusive
         quando não há matérias e o assistente cobre a Mesa. */
      livreSessoes.restaurar(estadoEmMemoria.free || {});
      /* Aparência da janela, autorização do estudo restaurado e cadeia
         recuperarPromocoes -> carregarConfig operam em recursos independentes
         no boot: rodam em paralelo para encurtar a janela boot -> init-data. */
      const aparenciaBoot = aplicarAparenciaDaJanela();
      const estudoBoot = autorizarEstudoRestaurado();
      const configBoot = (async () => {
        /* B.11 D3: diários de promoção abertos de um crash anterior são
           recuperados antes dos dados (o `recover` fiel) — restaurar ou
           concluir conforme a fase; falha fica logada e o boot segue. */
        try {
          /* A lateral abre com a principal viva: o diário aberto pode ser da
             promoção que ela está fazendo agora. */
          const recuperados = chamadoraEhLateral ? 0 : await livreMateriais.recuperarPromocoes();
          if (recuperados > 0) registrarReal('livre.recuperarPromocoes', `${recuperados} diário(s)`);
        } catch (erroRecuperacao) {
          registrarChamada('livre.recuperarPromocoes', `falha ao recuperar diários: ${erroRecuperacao}`);
          /* boot-host.mts:102 → free-boot-recovery.cjs:42: falha da varredura vai ao log fiel. */
          const mensagemRecuperacao = erroRecuperacao instanceof Error ? erroRecuperacao.message : String(erroRecuperacao);
          registrarLogFiel('free', 'info', `recuperação de promoções falhou: ${mensagemRecuperacao}`);
        }
        await metodosConfig.carregarConfig();
      })();
      await Promise.all([aparenciaBoot, estudoBoot, configBoot]);
      if (configCasca?.livre === true || estadoEmMemoria.courseId === ID_LIVRE || estadoEmMemoria.activeCourseId === ID_LIVRE || metodosConfig.configSemMaterias()) {
        const registroBootLivre = await livreSessoes.garantirAtivo();
        await aplicarHidratacaoLivre(registroBootLivre);
        registrarReal('livre.boot', `${registroBootLivre.id} ${registroBootLivre.nativePath}`);
      } else {
        const cursoConfigurado = metodosConfig.cursoAtivoConfig();
        if (cursoConfigurado && cursoConfigurado.id !== 'curso-b1' && !estadoEmMemoria.cursoDonoDoEstudoLegado
          && !metodosConfig.configGuardadaAtual()?.courses.some((curso) => curso.id === 'curso-b1')) {
          // O balde antigo não distingue matérias: pertence à matéria resolvida no primeiro boot.
          estadoEmMemoria.cursoDonoDoEstudoLegado = cursoConfigurado.id;
          await gravarEstadoComAviso('estudoLegado');
        }
        /* O boot fiel (`boot-host.mts:130-131`): `state.ggbBase64 =
           state.ggbBase64 || ggbCache.read(courseId)` e `remember`. */
        const idDoCurso = cursoConfigurado?.id || estadoEmMemoria.courseId || '';
        if (idDoCurso && idDoCurso !== ID_LIVRE) {
          estadoEmMemoria.courseId = idDoCurso;
          const ggbDoCache = await ggbCache.read(idDoCurso);
          const ggbSalvo = typeof estadoEmMemoria.ggbBase64 === 'string' ? estadoEmMemoria.ggbBase64 : '';
          if (ggbSalvo && ggbDoCache !== ggbSalvo) await ggbCache.persist(idDoCurso, ggbSalvo);
          estadoEmMemoria.ggbBase64 = ggbSalvo || ggbDoCache;
          ggbCache.remember(idDoCurso, estadoEmMemoria.ggbBase64);
        }
        await sincronizarSessaoDoBoot();
      }
      /* P0 do editor: o `reset` fiel do `initialData` — a biblioteca volta
         como biblioteca e o painel restaurado fora dela, como avulso. */
      await reiniciarConcessoesLeitor();
      registrarReal('bootPdfSplit', String(estadoEmMemoria.pdfSplit));
      aplicarGlobalConferirSalvo();
      instalarCorteGitBackup(typeof document === 'undefined' ? null : document);
      aplicarAjusteLarguraCorpoBackup(plataformaAtual());
      aplicarCorrecoesModelosRolagem(typeof document === 'undefined' ? null : document, plataformaAtual(), registrarReal);
      aplicarCorrecoesMensagensRolagem(typeof document === 'undefined' ? null : document, plataformaAtual(), registrarReal);
      aplicarAjusteLarguraMensagens(typeof document === 'undefined' ? null : document, plataformaAtual(), registrarReal);
      aplicarCorrecaoFocoEnvioWebKit(typeof document === 'undefined' ? null : document, plataformaAtual(), registrarReal);
      await aplicarCorrecoesPreMonoWebKit(typeof document === 'undefined' ? null : document, plataformaAtual(), registrarReal);
      instalarSincroniaTituloAbaCaderno();
      const dados = await metodosConfig.construirDadosIniciais();
      await adotarSessaoCorrenteDaLoja();
      const b7Pronto = enriquecerB7(dados);
      /* B.9: a bandeja/fila guardadas em disco entram no boot em paralelo com
         Caderno/cartões e histórico; `identidadeHistorico` aguarda `b7Pronto`
         para incluir `dados.cards`. */
      await Promise.all([
        b7Pronto,
        popularSessoesDoEstado(dados, b7Pronto),
        restaurarPendentesDaMesa(dados),
      ]);
      if (dados.courseId !== ID_LIVRE && estadoEmMemoria.courseId !== ID_LIVRE) {
        const biblioteca = await bibliotecaDoCurso(cursoAtualB7(), dados);
        if (biblioteca.library.length) Object.assign(dados, biblioteca);
        entregarBibliotecaDoCurso(dados);
        registrarBibliotecaRetomada(dados);
      }
      /* B.11 Ambitus (D27): o evento fiel que liga o botão Conferir dispara
         aqui com o valor real da config e o link corrente da ponte; cada
         virada do link republica o mesmo payload (a `aoMudarLink` da ponte).
         Fiel: `captureAvailable() = windowCaptureAvailable() || ambitusLinked()`
         (`desk/src/boot-host.mts:239,244`), independente do tutor ligado. */
      dispararOuvintes('onCaptureAvailability', {
        captureAvailable: !!configCasca?.capturarDisponivel || ponteAmbitus.linked(),
        windowCaptureAvailable: !!configCasca?.capturarDisponivel,
        ambitusLinked: ponteAmbitus.linked(),
      });
      registrarReal('onCaptureAvailability', `captureAvailable=${!!configCasca?.capturarDisponivel || ponteAmbitus.linked()} ambitusLinked=${ponteAmbitus.linked()}`);
      /* O `scheduleUpdateCheck` fiel: o boot da principal verifica o updater e
         avisa o painel quando há versão nova. */
      if (configCasca?.atualizadorCheck && !chamadoraEhLateral) void verificarAtualizacaoCasca();
      return comAvisoDeConfig(dados);
    } catch (erro) {
      registrarChamada('init', `falha casca_config: ${erro}`);
      await reiniciarConcessoesLeitor();
      return comAvisoDeConfig(await popularSessoesDoEstado(await dadosIniciais(estadoEmMemoria)));
    }
  },
  /* Leitor real (B.2): bytes crus do PDF via ler_pdf (tauri::ipc::Response →
     ArrayBuffer, com fallback base64 nos mocks) — o pdf.js recebe Uint8Array. */
  readPDF: async (/** @type {string} */ caminho) => {
    registrarReal('readPDF', caminho);
    /* Portão do leitor (achado 2/P1): o `read-pdf` fiel passa pelo
       `validPdf` — só caminho do conjunto concedido lê (`err.pdf.pick`
       fora dele). O conjunto é o mesmo das anotações: painéis do
       estado + livros/config B.7 + concessões vivas do leitor. O
       `ler_pdf` do tutor NÃO passa por aqui: o executor dele autoriza
       antes, no resolvedor Rust (`casca_pdf_resolver`, bases próprias). */
    garantirPdfLeitor(caminho);
    return bytesB64Executor(await invoke('ler_pdf', {caminho}));
  },
  /* Leitura sob demanda para PDFs grandes (> 2 MiB): retorna `{total, initial}`
     numa ida só (PDFs pequenos voltam inteiros; grandes trazem os primeiros
     256 KiB e o leitor busca faixas sob demanda em `readPDFRange`). Em mocks
     que não implementam `ler_pdf_inicio`, devolve `null` para cair em `readPDF`. */
  readPDFStart: async (/** @type {string} */ caminho) => {
    registrarReal('readPDFStart', caminho);
    garantirPdfLeitor(caminho);
    const bruto = await invoke('ler_pdf_inicio', {caminho});
    if (bruto == null) return null;
    const raw = bytesB64Executor(bruto);
    if (raw.byteLength < 16) return null;
    const view = new DataView(raw.buffer, raw.byteOffset, 16);
    const total = Number(view.getBigUint64(0, true)), versao = Number(view.getBigUint64(8, true));
    return {total, versao, initial: raw.slice(16)};
  },
  readPDFRange: async (/** @type {string} */ caminho, /** @type {number} */ begin, /** @type {number} */ end, /** @type {{total: number, versao: number}} */ aberto) => {
    garantirPdfLeitor(caminho);
    return bytesB64Executor(await invoke('ler_pdf_faixa', {caminho, inicio: begin, fim: end, total: aberto?.total ?? 0, versao: aberto?.versao ?? 0}));
  },
  /* Diálogo nativo sempre (achado 8/P2): o Rust escolhe pelo diálogo
     (ou pela costura de prova de escolha); null é o
     cancelamento que o renderer lê como nada a abrir. O escolhido
     concede como avulso no ato (`addSingle` do `open-pdf` fiel, P0),
     antes de o renderer carregar o painel. */
  openPDF: async () => {
    registrarReal('openPDF', 'diálogo nativo via casca_abrir_pdf');
    try {
      const aberto = await invoke('casca_abrir_pdf');
      if (typeof aberto?.path === 'string' && aberto.path) concessoesLeitor.concederAvulso(aberto.path);
      return aberto;
    } catch (erro) {
      registrarChamada('openPDF', `falha casca_abrir_pdf: ${erro}`);
      return null;
    }
  },
  pdfPageLabelsGet: async (/** @type {string} */ caminho) => {
    garantirPdfLeitor(caminho);
    registrarReal('pdfPageLabelsGet', caminho);
    return await invoke('casca_rotulos_get', {caminho});
  },
  pdfPageLabelsSave: async (/** @type {{path: string, offset: number | null}} */ pedido) => {
    /* `pdf-page-labels-save` fiel (`pdf-host.cjs:68-69`). */
    livreSessoes.afirmarSemMutacao();livreSessoes.afirmarSemNavegacao();
    garantirPdfLeitor(pedido.path);
    registrarReal('pdfPageLabelsSave', pedido.path);
    return naVezDaMesa('rotulos.json', () => invoke('casca_rotulos_save', {caminho: pedido.path, offset: pedido.offset ?? null}));
  },
  /* ⌘⇧T pula a aba cujo arquivo sumiu. */
  pdfExists: (/** @type {string} */ caminho) => painelPdfExiste(caminho),
  courseLibrary: async () => {
    /* Na Livre o host fiel devolve biblioteca vazia e nada concede
       (`course-library` do pdf-host: curso livre ou sem curso). */
    if (estadoEmMemoria.courseId === ID_LIVRE) {
      registrarReal('courseLibrary', 'Livre: biblioteca vazia');
      return {courseId: ID_LIVRE, library: [], preferred: []};
    }
    /* Achado 5/P1: varredura `.pdf` da pasta do curso (Rust), lista
       inteira concedida como biblioteca (`addLibrary` do
       `course-library` fiel) — o botão de atualizar do renderer relê
       a pasta a cada foco, como na fiel. */
    const curso = cursoAtualB7();
    const biblioteca = await bibliotecaDoCurso(curso);
    const dados = {courseId: curso.id, ...biblioteca};
    registrarBibliotecaRetomada(dados);
    registrarReal('courseLibrary', `${dados.library.length} pdf(s) na pasta do curso`);
    return entregarBibliotecaDoCurso(dados);
  },
  /* A fiel abre a pasta da matéria (`shell.openPath`, pdf-host.cjs) e o
     renderer mostra o erro em toast. */
  revealCourseFolder: async () => {
    const pasta = await metodosConfig.pastaMateriaAtiva();
    if (!pasta) {
      throw new Error(idioma === 'en'
        ? 'This course has no PDF folder.'
        : 'Esta matéria não tem uma pasta de PDFs.');
    }
    await invoke('casca_curso_pasta_abrir', {pasta});
    registrarReal('revealCourseFolder', pasta);
    return {ok: true};
  },
  getConfig: async () => {
    const dados = await deskReal.init();
    const base = {
      /* `visibleCourses` fiel é só matéria real (boot-ipc-host.mts:107):
         a Livre de `courses` (allCourses) não vira linha nas Matérias. */
      config: dados.config,
      visibleCourses: (Array.isArray(dados.courses) ? dados.courses : []).filter((/** @type {any} */ curso) => curso?.id !== ID_LIVRE),
      captureAvailable: configCasca?.capturarDisponivel === true || ponteAmbitus.linked(),
      windowCaptureAvailable: configCasca?.capturarDisponivel === true,
      ambitusLinked: ponteAmbitus.linked(), platform: plataformaAtual(), home: configCasca?.home || '',
      needsSetup: false, deskVersion: dados.deskVersion, usesSystemNode: false, /* D29/#148: bundle sem Node do sistema */
      engine: 'opencode', caps: null, capabilities: null, conversationStatus: null,
      detectedOpenCode: '', detectedOpenCodeOldVersion: String(configCasca?.tutorVersaoAntiga || ''),
      visibleEngines: ['opencode'], cards: await cartoesDaConversaTutor(),
      session: String(dados?.session || ''),
      sessions: Array.isArray(dados?.sessions) ? dados.sessions : [],
    };
    if (!tutorLigado()) return base;
    /* B.3: os fatos do motor no mesmo payload do `conversationData` real. */
    const modelos = await lerCatalogoTutor().catch(() => []);
    await selecaoCorrenteTutor(modelos).catch(() => null);
    return {
      ...base, ...(await metaTutor(modelos)),
    };
  },
  settings: async (/** @type {any} */ change) => {
    if (!tutorLigado()) {
      registrarChamada('settings', 'tutor desligado');
      throw new Error(TEXTO_OPENCODE_AUSENTE);
    }

    const mudanca = change && typeof change === 'object' ? change : {};
    const temModelo = Object.prototype.hasOwnProperty.call(mudanca, 'model');
    const temNivel = Object.prototype.hasOwnProperty.call(mudanca, 'level');
    registrarReal('settings', change && Object.keys(change).length ? Object.keys(change) : '(refresh)');
    await garantirTutor();
    /* `pi-settings` fiel (`tutor-session-ipc.cjs:141-155`): `isRunning` cobre
       envio em voo, `_configuring`, turno aberto e compactação manual;
       ocupado recusa com `err.model.busy` antes de tocar em qualquer controle. */
    const ocupadoAgora = estadoEnviosTutor.emCurso > 0
      || tradutorTutor.ocupado()
      || (typeof tradutorTutor.compactando === 'function' && tradutorTutor.compactando() === true)
      || configuracoesTutorEmCurso > 0;
    if (ocupadoAgora) throw Error(mensagemTutor('err.model.busy'));
    /* `tutor-session-ipc.cjs:145` fiel: entrega incerta recusa troca de
       modelo/esforço com `err.model.uncertain`; o refresh `{}` segue para
       `initialize_controls`, que `service.cjs:330` recusa com waitTurn. */
    if (await entregaIncertaNaConversaAtualTutor()) {
      throw Error(mensagemTutor(temModelo || temNivel ? 'err.model.uncertain' : 'opencode.svc.waitTurn'));
    }
    const registroAtual = sessaoAtualVar.path ? await sessoes.lerRegistro(sessaoAtualVar.path) : null;
    if (configCasca?.tutorReal === true && (sessaoAtualVar.path === DESCRITOR_TUTOR || !registroAtual?.nativeSessionId)) {
      /* Boot/retomada com descritor ainda sem `ses_` (o servidor cunha no
         `admitSession` fiel): o connect admite a sessão e grava o id. */
      await deskReal.connect();
    }
    const serverId = await idServidorSessaoAtual();
    if (serverId && (configCasca?.tutorReal !== true || sessaoAtualVar.path === DESCRITOR_TUTOR || registroAtual?.nativeSessionId)) {
      await tutorHttp('POST', '/api/session', {id: serverId}).catch(() => null);
    }
    /* `openCodeSettings` fiel: abrir/atualizar o seletor (mudança vazia) pede
       `initialize_controls({refresh:true})`; uma troca de modelo/esforço usa
       o catálogo corrente sem reler (`set_controls` confere contra ele). */
    if (!temModelo && !temNivel) {
      await carregarCatalogoTutor({forcar: true});
      const modelos = await lerCatalogoTutor();
      await selecaoCorrenteTutor(modelos);
      const curso = String(cursoAtualB7().id || '');
      const lista = await sessoes.listaDoCurso(curso);
      return {
        state: estadoTutor(modelos), models: modelos, levels: niveisTutor(modelos),
        session: sessoes.caminhoAtualDoCurso(curso) || sessaoAtualVar.path || '', sessions: lista.map(sessaoPublica),
        contextUsage: await usoTutor(), ...(await metaTutor(modelos)),
      };
    }
    /* `_configuring` fiel (`service.cjs:280,329-343`): só no `set_controls`
       (troca de modelo/esforço), cobrindo a espera da recuperação, a conferência
       no catálogo, o POST /model e a persistência da escolha; não cobre refresh. */
    configuracoesTutorEmCurso += 1;
    try {
      /* `setControls` fiel: a escolha do aluno conta antes de qualquer espera;
         a troca atrasada da recuperação lê a época e desiste se ela mudou. */
      const esperaRecuperacao = recuperacaoModeloTutor.escolhaDoAluno();
      if (esperaRecuperacao) await esperaRecuperacao;
      const modelos0 = await lerCatalogoTutor();
      const atual = await selecaoCorrenteTutor(modelos0);
      const selecaoAtual = atual?.provider
        ? {model: `${atual.provider}/${atual.id}`, effort: atual.effort || null}
        : {model: null, effort: null};
      const pedido = {...mudanca};
      if (temModelo && typeof pedido.model === 'string') {
        const texto = pedido.model.trim();
        const corte = texto.indexOf('/');
        pedido.model = corte > 0 ? {provider: texto.slice(0, corte), id: texto.slice(corte + 1)} : pedido.model;
      }
      const proxima = selecaoDeMudanca(selecaoAtual, pedido);
      if (!proxima.ok) {
        const chave = proxima.reason === 'effort' ? 'err.model.effort' : 'err.model.notInTutor';
        throw Object.assign(Error(mensagemTutor(chave)), {notSent: true, reason: proxima.reason});
      }
      const catalogo = await carregarCatalogoTutor();
      const vista = anotarModelos(catalogo, {keepFree: true, idsAoVivo: idsZenAoVivoTutor});
      const compilada = compilarSelecao(proxima.selection, catalogo);
      let resultado = compilada;
      const mudouModelo = Boolean(proxima.selection.model) && proxima.selection.model !== selecaoAtual.model;
      if (!resultado.ok && resultado.reason === 'effort_unknown' && mudouModelo) {
        resultado = compilarSelecao({model: proxima.selection.model, effort: null}, catalogo);
      }
      if (!resultado.ok) {
        const chave = resultado.reason === 'model_unknown' || resultado.reason === 'model_invalid'
          ? 'opencode.controls.modelUnavailable' : 'opencode.controls.effortUnsupported';
        throw Object.assign(Error(mensagemTutor(chave, {
          model: String(proxima.selection.model || ''), effort: String(proxima.selection.effort || ''),
        })), {notSent: true, reason: resultado.reason});
      }
      if (resultado.ref) {
        const resposta = await tutorHttp('POST', `/api/session/${encodeURIComponent(serverId)}/model`, {model: resultado.ref});
        if (!resposta || resposta.status < 200 || resposta.status >= 300) {
          throw Object.assign(Error(mensagemTutor('err.opencode.modelRefused', {
            model: `${resultado.ref.providerID}/${resultado.ref.id}`,
          })), {notSent: true, status: resposta?.status});
        }
      }
      if (resultado.model) {
        const corte = resultado.model.indexOf('/');
        const provider = resultado.model.slice(0, corte);
        const id = resultado.model.slice(corte + 1);
        const achado = vista.find((m) => m.provider === provider && m.id === id);
        await definirSelecaoTutor({provider, id, name: achado?.name || id, effort: resultado.effort || null});
      } else {
        await definirSelecaoTutor(null);
      }
    } finally {
      configuracoesTutorEmCurso -= 1;
    }
    const modelos = await lerCatalogoTutor();
    const cursoSettings = String(cursoAtualB7().id || '');
    const listaSettings = await sessoes.listaDoCurso(cursoSettings);
    return {
      state: estadoTutor(modelos), models: modelos, levels: niveisTutor(modelos),
      session: sessoes.caminhoAtualDoCurso(cursoSettings) || sessaoAtualVar.path || '',
      sessions: listaSettings.map(sessaoPublica),
      contextUsage: await usoTutor(), ...(await metaTutor(modelos)),
    };
  },
  save: async (/** @type {any} */ estado) => {
    /* O backup acabou de entrar e a tela ainda é a de antes: gravá-la cobriria o que voltou. */
    if (aplicandoRestauro) return undefined;
    const antesDoSave = estadoEmMemoria;
    const allowed = pdfsAutorizadosLeitor();
    /* O `save-state` fiel (`desk/desk-state-host.cjs:42`): só os campos que
       o host copia para `live.state` mudam; campos extras do snapshot do
       renderer (inclusive `courseId`, `ggbBase64`, `free`, `session`,
       `pdfModels` e `sidechat*`) são ignorados, não mesclados. */
    const camposSanados = normalizarEstadoAoGravar(antesDoSave, estado, {allowed});
    estadoEmMemoria = {...estadoEmMemoria, ...camposSanados};
    /* O `cleanStudy(value.study)` + `allowedXopp` fiéis (`desk-state-host.cjs:36-37`). */
    const study = await conjuntoXopp.cercearNaoAutorizado(estado?.study || {});
    /* Só depois da espera se sabe qual é o objeto do estado: outra gravação o
       troca, e o estudo ficava no que saiu. Mesa trocada no meio não o recebe. */
    if (estadoEmMemoria.courseId === antesDoSave.courseId && estadoEmMemoria.session === antesDoSave.session) estadoEmMemoria.study = study;
    /* O `quadroPiece` do save-state fiel (`desk-state-host.cjs:44-48`). */
    const selecaoQuadro = estado?.quadroPiece;
    const registroLivre = estadoEmMemoria.courseId === ID_LIVRE ? livreSessoes.ativo() : null;
    if (estadoEmMemoria.courseId === ID_LIVRE && registroLivre?.id
      && selecaoQuadro?.session === (registroLivre.nativePath || '')
      && (selecaoQuadro.id === '' || idAtividadeSeguro(selecaoQuadro.id))) {
      const chaveQuadro = `free:${registroLivre.id}`;
      estadoEmMemoria.quadro = {
        ...estadoEmMemoria.quadro,
        [chaveQuadro]: {tabs: estadoEmMemoria.quadro?.[chaveQuadro]?.tabs || [], open: selecaoQuadro.id},
      };
    }
    /* O `persist()` fiel (`course-state-host.cjs:83`): dentro de mutação
       Livre o estado em memória já foi atualizado e a gravação fica adiada
       para o `endFreeMutation` (`desk-guards-host.cjs:29-33`). */
    if (livreSessoes.mutacaoAtiva()) {
      persistirAdiadoLivre = true;
      return undefined;
    }
    if (estadoEmMemoria.courseId === ID_LIVRE && registroLivre) {
      await atualizarSessaoLivre();
    } else {
      /* O `persist()` fiel faz isto a cada save; sem ele o backup automático
         levava o plano, os PDFs e o rascunho da última troca de matéria. */
      await guardarCursoNoEstado();
    }
    /* Cor de fundo e ícone da janela antes de gravar (`aparencia.rs`). Falha de
       aparência não impede a gravação do estado. */
    await aplicarAparenciaDaJanela();
    /* B.10 + R10: o save espera a escrita de verdade e conta a falha no
       watchdog compartilhado — o mesmo contador das escritas vizinhas
       (patch, loja de sessões, sidechat solto), espelho do
       `persistDeskPayload` fiel. */
    await gravarEstadoComAviso('save');
    return undefined;
  },
  /* R17: `saveConfig`/`languageGet`/`languageSet`/`languageRelink`/
     `layoutPresetsGet`/`layoutPresetsSave`/`firstRunDefaults` NÃO moram
     aqui — os reais vêm de `config-metodos.mjs` pelo spread
     `...metodosConfig.metodos` abaixo (os antigos literais falsos foram
     apagados; venciam só pela ordem do espalhamento). */
  switchCourse: async (/** @type {any} */ id, /** @type {any} */ opcoes) => trocarCursoLivre(id, opcoes),
  testMode: async () => false,
  logError: async (/** @type {any} */ linha) => {
    void invoke('registrar_log', {mensagem: `SUMMA_CASCA_ERRO ${String(linha).slice(0, 4000)}`}).catch(() => {});
  },
  /* Bandeja/fila persistentes (B.9) e PDF solto (B.9): o Rust guarda em
     pending.json e valida o solto como o pdf-drop-host fiel. */
  traySave: async (/** @type {any} */ bandeja) => {
    /* A bandeja e a fila guardadas são as da Mesa; a página escondida da
       lateral só tem uma cópia velha delas. */
    if (chamadoraEhLateral) return {items: [], attachments: [], pdfs: []};
    const sessao = sessaoB7();
    const resultado = await naVezDaMesa('pending.json', () => invoke('casca_tray_gravar', {
      dirCasca: configCasca?.dir || '', sessao,
      images: bandeja?.images ?? [], pdfs: bandeja?.pdfs ?? [], notebooks: bandeja?.notebooks ?? [],
    }));
    registrarReal('traySave', `anexos=${resultado?.attachments?.length || 0} pdfs=${resultado?.pdfs?.length || 0}`);
    return resultado;
  },
  pendingSave: async (/** @type {any} */ fila) => {
    if (chamadoraEhLateral) return {items: [], attachments: [], pdfs: []};
    const sessao = sessaoB7();
    const resultado = await naVezDaMesa('pending.json', () => invoke('casca_fila_gravar', {
      dirCasca: configCasca?.dir || '', sessao,
      items: fila?.items ?? [], held: fila?.held === true,
    }));
    registrarReal('pendingSave', `itens=${resultado?.items?.length || 0}`);
    return resultado;
  },
  /* "Encerrar por hoje" (R1): grava LOCAL primeiro no Rust isolado — erro
     sobe e o renderer mantém o diálogo aberto com o texto, como o fiel. */
  endDaySave: async (/** @type {any} */ pedido) => {
    const salvo = await invoke('casca_retomada_gravar', {
      dirCasca: configCasca?.dir || '', cursoId: cursoAtualB7().id,
      registro: pedido?.record ?? null,
      biblioteca: bibliotecaParaRetomada(),
      xoppsAutorizados: conjuntoXopp.autorizados(),
    });
    registrarReal('endDaySave', `onde=${String(salvo?.stopped || '').slice(0, 40)}`);
    return salvo;
  },
  resumeClear: async () => {
    const cursoId = cursoAtualB7().id;
    const dirCasca = configCasca?.dir || '';
    const legado = chaveLegadaCurso(cursoId);
    const apagouLegado = legado && await invoke('casca_retomada_limpar', {dirCasca, cursoId: legado});
    const apagou = await invoke('casca_retomada_limpar', {dirCasca, cursoId});
    registrarReal('resumeClear', String(apagou));
    return apagou || Boolean(apagouLegado);
  },
  openDroppedPDF: async (/** @type {any} */ arquivo, /** @type {any} */ indicePainel) => {
    /* O portão do painel fiel (pdf-drop-host.cjs:39): são sempre dois leitores
       (as outras abas não têm lugar na tela); índice fora recusa antes de tocar
       o arquivo. */
    const totalPaineis = 2;
    if (!Number.isInteger(indicePainel) || indicePainel < 0 || indicePainel >= totalPaineis) {
      throw new Error(mensagemTutor('err.pdf.badReader'));
    }
    /* `open-dropped-pdf` fiel (`pdf-host.cjs:42-46`): guardas antes de
       validar o caminho e antes do `freeMutate` do ramo Livre. */
    livreSessoes.afirmarSemMutacao();livreSessoes.afirmarSemNavegacao();
    const caminho = arquivo?.caminhoTauri
      || (arquivo?.name ? tomarCaminhoPendente(arquivo.name) : null)
      || (pendenteSolto && pendenteSolto.name === arquivo?.name ? pendenteSolto.path : null);
    if (arquivo?.caminhoTauri && arquivo?.name) tomarCaminhoPendente(arquivo.name);
    pendenteSolto = null;
    if (!caminho) {
      throw new Error(mensagemTutor('err.drop.notPdf'));
    }
    const emLivre = estadoEmMemoria.courseId === ID_LIVRE;
    const validado = await invoke('casca_pdf_soltado_validar', {caminho, promoverLeitor: !emLivre});
    const caminhoValidado = validado?.path || caminho;
    /* Ramo Livre fiel (pdf-drop-host.cjs:43 + free-host.cjs:39 + pdf-host.cjs:49):
       soltar na mesa livre importa o PDF como material gerenciado da sessão,
       foca no painel pedido e devolve o `initialData` sem promover o original
       para `avulsos_pdf`; fora do Livre, concede como avulso no ato (P0 do editor). */
    if (emLivre) {
      const importado = await livreMateriais.importarPdfSoltado(caminhoValidado);
      await focarEPersistirMaterialLivre(importado.material ?? importado, indicePainel);
      await reiniciarConcessoesLeitor();
      registrarReal('openDroppedPDF', `livre ${importado.path}`);
      return {name: importado.name, path: importado.path, data: await dadosMesaCorrente()};
    }
    if (typeof validado?.path === 'string' && validado.path) concessoesLeitor.concederAvulso(validado.path);
    registrarReal('openDroppedPDF', String(caminhoValidado));
    return {name: validado?.name || arquivo?.name || '', path: caminhoValidado};
  },
  /* R4 (revisão geral B.11): o `attachChatPDF` fiel inteiro — validar
     no Rust, contar com o pdf.js da casca e só então conceder nesta
     sessão, devolvendo `{name, path, pages}` sem copiar o arquivo. */
  attachChatPDF: async (/** @type {any} */ arquivo) => {
    /* `chat-attach-pdf` fiel (`boot-ipc-host.mts:98-100`): só `assertNoNav`. */
    livreSessoes.afirmarSemNavegacao();
    const caminho = await caminhoDoArquivoChatPdf(arquivo);
    const validado = await invoke('casca_chat_pdf_validar', {caminho});
    const nome = validado?.name || arquivo?.name || 'PDF';
    let paginas;
    try {
      paginas = Number(await contarPaginasChatPdf(caminho));
    } catch (erro) {
      throw new Error(mensagemTutor('err.chatpdf.unreadable', {name: nome, error: detalheFalhaChatPdf(erro)}));
    }
    if (!Number.isInteger(paginas) || paginas < 1 || paginas > 100000) {
      throw new Error(mensagemTutor('err.chatpdf.pages', {pages: String(JSON.stringify(paginas))}));
    }
    const concedido = await invoke('casca_chat_pdf_conceder', {
      dirCasca: configCasca?.dir || '', sessao: sessaoB7(), caminho,
    });
    registrarReal('attachChatPDF', `${concedido?.path || caminho} (${paginas} páginas)`);
    return {name: concedido?.name || nome, path: concedido?.path || caminho, pages: paginas};
  },
  /* Interruptor de tinta (achado 7/P1 + S1): sem a ponte do Ambitus no
     porte (DECISÃO D27), vale o contrato fiel do `ambitus-bridge-wiring`:
     desligado, o status devolve `reason: null`; ligar sem modelo recusa
     com `no-model`, a chave que o markup traduz
     (`settings.ambitusInk.noModel`) — nunca a recusa muda do stub. */
  ambitusInkStatus: async () => {
    const status = await ponteAmbitus.inkStatus();
    registrarReal('ambitusInkStatus', `enabled=${status.enabled} reason=${status.reason}`);
    return status;
  },
  /* A ponte vive na principal; na lateral solta o cartão não é clicável. */
  ambitusOpenPage: chamadoraEhLateral ? undefined : (/** @type {unknown} */ pagina) => ponteAmbitus.openPage(pagina),
  ambitusInkSet: async (/** @type {unknown} */ payload) => {
    const desfecho = await ponteAmbitus.setInkReading(payload);
    registrarReal('ambitusInkSet', `ok=${desfecho.ok} reason=${'reason' in desfecho ? desfecho.reason : null}`);
    return desfecho;
  },
  readNotebookPage: async (/** @type {any} */ payload) => {
    /* DECISÃO D22: o mesmo contrato do host fiel (`notebook-page-read`):
       valida a forma, lê a página autorizada pelo parser já portado e
       devolve só `{image}` — o chamador é o composer do caderno. */
    const caminho = typeof payload?.caminho === 'string' ? payload.caminho : '';
    const pagina = Number(payload?.pagina);
    if (!caminho || !Number.isInteger(pagina) || pagina < 1) {
      throw new Error(`notebook-page-read: recebido ${String(JSON.stringify(payload)).slice(0, 80)}; esperado {caminho: string, pagina: número inteiro ≥ 1}`);
    }
    const lido = await lerPaginaCaderno({caminho, pagina}, await montarDepsCaderno());
    registrarReal('readNotebookPage', `${caminho} p.${pagina}`);
    return {image: typeof lido.image === 'string' ? lido.image : ''};
  },
  /* O painel Contexto mostra o que o tutor recebe, com a origem de cada arquivo
     (`boot-ipc-host.mts:87`). */
  tutorContract: () => invoke('casca_tutor_perfil', {courseId: String(cursoAtualB7().id || '')}),
  /* B.11 (B9#3): palpite síncrono do modo da barra própria; o Rust
     confirma com `casca_barra_modo` e o shim corrige se errou. */
  titleBarMode: palpiteModoBarra(globalThis.navigator?.platform || ''),
  /* Biblioteca de conversas (R2): métodos em biblioteca-shim.mjs, fiados
     acima sobre a loja do tutor, o índice livre e os rótulos em
     `chat-library.json`. */
  ...biblioteca,
  /* Mídia local (R8): `readImage`/`historyMediaRead`/`openImage` em
     midia-shim.mjs, sobre `casca_midia_*` no Rust — antes caiam no stub do Proxy. */
  ...metodosMidia,
  /* Tutor real sobre o fake (B.3): métodos em apoio-shim.mjs. */
  ...criarMetodosTutor({
    tutorLigado, registrarReal, registrarChamada, registrarLogFiel, stubNomeado, garantirTutor, tutorHttp,
    agora: () => relogioProvaMs ?? Date.now(),
    afirmarSemMutacao: () => livreSessoes.afirmarSemMutacao(),
    afirmarSemNavegacao: () => livreSessoes.afirmarSemNavegacao(),
    geracaoServe: () => geracaoDoServe,
    tutorReal: () => configCasca?.tutorReal === true,
    registrarInvalidadorConnect: (/** @type {(motivo?: string, opcoes?: {estacionar?: boolean, silencioso?: boolean}) => void} */ fn) => { invalidarConnectTutor = fn; },
    registrarConsultaConnect: (/** @type {() => boolean} */ fn) => { consultarConnectEmVoo = fn; },
    tutorDormindo: () => ociosidadeTutor?.dormindo() === true,
    catalogoEmCache: () => (Array.isArray(catalogoServeTutor) ? catalogoServeTutor : []),
    registrarHistoricoGuardado: (/** @type {(caminho: string) => Promise<any[]>} */ fn) => { lerHistoricoGuardado = fn; },
    limparEscopoLegado: () => { escopoLegadoVar = null; },
    /* `stopBridge` fiel derruba connect e escopo de atividade juntos
       (`tutor-bridge-host.cjs:104-110`): um ponto só, sem duas listas. */
    aoPararPonte: () => { invalidarEscopoAtividade(true); hostRevisao?.cancelarTudo('session'); },
    modeloPrincipal: modeloDaConversaTutor,
    ponteTutorSubida: () => ponteTutorSubida,
    /* R8-followup: o payload de abertura markeriza as imagens e popula o
       `history-media.json` no Rust, como o `markerize` fiel do connect. */
    markerizarHistorico,
    /* O `get_messages` do lateral no `pi-connect` fiel (`tutor-session-ipc.cjs:64`):
       o connect do tutor sincroniza o histórico do lateral com o servidor. */
    sincronizarHistoricoLateral: () => lateral.sincronizarHistoricoNoConnect(),
    /* R10: as escritas do estado (`session`/`courseStates`) passam pelo
       mesmo watchdog do save principal. */
    lerCatalogoTutor, selecaoCorrenteTutor, definirSelecaoTutor, niveisTutor, estadoTutor, usoTutor, metaTutor,
    tradutorTutor, emitirParaRenderer: emitirParaOuvintes, invoke, turnoPrincipal, sessoes,
    estadoEnviosTutor,
    dialogosPendentes: dialogosPendentesTutor,
    configurandoTutor: () => configuracoesTutorEmCurso > 0,
    estaEntregaIncerta: entregaIncertaNaConversaAtualTutor,
    marcarEntregaIncerta: marcarConversaIncertaTutor,
    sessaoAtualTutor, trocarSessaoAtual,
    /* B16: o aceite do prompt guarda a fala crua na loja de turnos; a aba
       Livre não entra (o `reviewable: studentCourse !== FREE_ID` fiel). */
    turnoRevisavel: () => !ehSessaoLivre(),
    lembrarTurnoAluno: (/** @type {string} */ conversaId, /** @type {string} */ texto, /** @type {boolean} */ revisavel) => {
      lojaTurnosAluno.lembrar(conversaId, texto, {revisaoPossivel: revisavel});
    },
    cursoDoPrompt: () => cursoAtualB7().id,
    /* Os fatos do `[Contexto da Mesa]` (`tutor-prompt-host.cjs:85-103`), da mesma
       fonte do chat lateral; caderno que a Mesa não autorizou não vai. */
    estudoDaConversa: () => {
      const estudo = estudoDoDom();
      return {
        idioma: idiomaTutorAtual(), course: String(depsLateral.nomeCurso()),
        exercise: String(estudo.title || ''), draft: conjuntoXopp.tem(estudo.xopp) ? String(estudo.xopp) : '',
        desligado: depsLateral.estudoDesligado(),
      };
    },
    xoppPermitido: (caminho) => conjuntoXopp.tem(caminho),
    blocoDeMencoes: (/** @type {unknown} */ mencoes) => nucleosB7().ajudantes.blocoDeMencoes(mencoes, idiomaTutorAtual()),
    registrarPromptAceito: (prompt) => obterEstudoB7().registrarPromptAceito(prompt),
    abrirRodadaProva: async (examId) => { await obterEstudoB7().abrirRodada(examId); },
    capasDeSessao: cartoesDaConversaTutor,
    tutorBinario: () => String(configCasca?.tutorBinario || ''),
    plataforma: plataformaAtual,
    dirCasca: () => configCasca?.dir || '',
    /* O `captureAvailable` dos payloads de sessão espelha a fiel
       (`captureAvailable()` = janela capturável ou Ambitus ligado). */
    capturarDisponivel: () => configCasca?.capturarDisponivel === true || ponteAmbitus.linked(),
    /* B.11 fatia 5: os fatos de passividade que fecham o prompt principal. */
    fatosPassividade: (redo) => passividadeLateral.fatosPassividade(redo),
    /* DECISÃO B.11 nº 28: a recusa `exam.round.noHints` do `pi-prompt`
       fiel quando a rodada está travada (`roundsLocked`). */
    recusaRodada: async () => obterEstudoB7().recusaRodada(),
    iniciarEntrega: () => { recuperacaoModeloTutor.novaEntrega(); },
    /* `ggb.newRequest()` (`tutor-prompt-host.cjs:165`): cada envio começa com o quadro vazio. */
    novoPedidoAoQuadro: () => quadroGuardadoGgb.novoPedido(),
    /* R1: o `resume` dos payloads de sessão é o registro da matéria corrente. */
    lerResume: () => lerResumeDoPayload(null),
    /* B11-exportchat: o idioma da UI e a matéria corrente para os rótulos
       e o cabeçalho do arquivo exportado (o `languageHost`/`courses`
       fiéis); o nome da matéria sintética é o mesmo do `dadosIniciais`. */
    idiomaUi: () => (String(estadoEmMemoria.uiLanguage || estadoEmMemoria.language || idioma) === 'en' ? 'en' : 'pt-BR'),
    /* Idioma do tutor como o `languageHost.tutorLanguage()` fiel: escolha
       explícita ou o da UI quando "acompanhar" (`follow`); a nota do MCP
       indisponível usa `tutorT`, não o idioma da tela. */
    idiomaTutor: () => idiomaTutorAtual(),
    avisosDeCitacao: (conversa, mensagens, lingua) => citacoesTutor.avisos(conversa, mensagens, lingua)
      .catch((/** @type {unknown} */ erro) => { registrarChamada('citacoesTutor', String(erro)); return []; }),
    fatosExportacao: () => {
      const {id, name} = cursoAtualB7();
      return {cursoId: id, cursoNome: name};
    },
    /* R4: o envio reautoriza os PDFs da bandeja contra as concessões
       desta sessão (`authorizePdfs` fiel); fora da lista, o Rust recusa
       o envio inteiro — o erro sobe pelo `prompt` do tutor. */
    autorizarPdfsChat: async (/** @type {any} */ pdfs) => {
      const resposta = await invoke('casca_chat_pdf_autorizar', {
        dirCasca: configCasca?.dir || '', sessao: sessaoB7(), pdfs,
      });
      /* boot-host.mts:367 → chat-pdf-host.cjs:154: cada PDF pulado no envio vai
         ao log fiel em `chat-pdf`, com o motivo já redigido pelo Rust. */
      for (const ignorado of resposta?.ignorados || []) {
        registrarLogFiel('chat-pdf', 'info', String(ignorado));
      }
      registrarReal('chatPdfAutorizar', `${resposta?.pdfs?.length || 0} pdf(s), ${resposta?.ignorados?.length || 0} ignorado(s)`);
      return resposta;
    },
    /* B.11 (B8#4): fatos para o texto integral das instruções — idioma do
       tutor, programa do Conferir e busca do estado em memória; o perfil é
       resolvido no Rust (`casca_tutor_perfil`). */
    instrucoesFatos: async (/** @type {string} */ sessaoId) => {
      let transcript = '';
      try {
        const curso = String(cursoAtualB7().id || estadoEmMemoria?.courseId || '');
        let caminho = '';
        if (sessaoId) {
          const lista = await sessoes.listaDoCurso(curso);
          const alvo = lista.find((/** @type {any} */ s) => s?.nativeSessionId === sessaoId || s?.id === sessaoId);
          if (alvo?.path) caminho = String(alvo.path);
        }
        if (!caminho) caminho = sessoes.caminhoAtualDoCurso(curso) || (sessaoAtualVar.path !== DESCRITOR_TUTOR ? sessaoAtualVar.path : '');
        const registro = caminho ? await sessoes.lerRegistro(caminho) : null;
        if (registro && typeof registro.importedTranscript === 'string') transcript = registro.importedTranscript;
      } catch { /* sem descritor: instruções seguem sem transcript, como sessão própria */ }
      return {...fatosDasInstrucoesTutor(), transcript};
    },
  }),
  /* GeoGebra real (B.4): métodos em ggb-quadro.mjs. */
  ...metodosGgbQuadro,
  /* Conferir real (B.5): métodos em conferir-shim.mjs. */
  ...metodosConferir,
  /* Config real (B.6): config/idioma/presets/preferências/setup/picks. */
  ...metodosConfig.metodos,
  /* Atalhos (B.6): remap de combos e captura do editor. */
  ...metodosAtalhosB6,
  /* Provedores/cofre (B.6): chave Zen, login OAuth, sonda. */
  ...metodosProvedoresB6,
  /* Livros/estudo/cartões/atividades (B.7): delegados preguiçosos. */
  ...delegadosLivrosB7,
  ...delegadosEstudoB7,
  ...delegadosCartaoB7,
  onActivity: (/** @type {any} */ fn) => {
    registrarReal('onActivity', 'ouvindo (B.7)');
    return inscreverNaTela(ouvintesAtividadeDaTela, fn);
  },
  onCard: (/** @type {any} */ fn) => {
    registrarReal('onCard', 'ouvindo (B.7)');
    return inscreverNaTela(ouvintesCartaoDaTela, fn);
  },
  /* D29: o produtor real das linhas (antes o stub mudo devolvia `{}`). */
  components: componentesAtualizador.components,
  ...metodosRelato,
  /* Followup R12: stubs sem dono viram método nomeado logado (nunca o
     Proxy silencioso) — openXournal real e phone* no estado fiel sem o
     host (DECISÃO). quadroOpenFromCourse (R9) delega fora deste bloco. */
  openXournal: async () => {
    const configurado = await xournalPathExecutor12();
    const ehMac = plataformaAtual() === 'darwin';
    const alvo = configurado || (ehMac ? '/Applications/Xournal++.app' : '');
    if (!alvo) throw new Error(mensagemTutor('err.capture.pathMissing'));
    try {
      await invoke('casca_abrir_caminho');
    } catch (erro) {
      registrarChamada('openXournal', `falha ao abrir ${alvo}: ${String(erro).slice(0, 80)}`);
      throw new Error(mensagemTutor('err.xournal.launchFailed', {cause: String(erro).slice(0, 60), received: alvo}));
    }
    registrarReal('openXournal', alvo);
  },
  phoneStart: async () => {
    registrarChamada('phoneStart', 'host HTTP/QR do telefone fora do porte (DECISÃO D23)');
    return {...snapshotPhoneDesligado(), state: 'error'};
  },
  phoneStop: async () => {
    registrarChamada('phoneStop', 'host HTTP/QR do telefone fora do porte (DECISÃO D23)');
    return snapshotPhoneDesligado();
  },
  phoneStatus: async () => {
    registrarChamada('phoneStatus', 'morto na fiel (sem chamador); snapshot desligado (DECISÃO D23)');
    return snapshotPhoneDesligado();
  },
  /* Atualizador de produção (B.10): as pontes do painel fiel do Sobre.
     Reiniciar chama o comando do Rust quando há versão pronta instalada
     (atualizador-ponta-a-ponta-local); cancelar sem download segue
     recusa nomeada — o plugin não cancela o download em curso (D9). */
  updateCheck: async () => {
    const resultado = await checarAtualizacao();
    registrarReal('updateCheck', `status=${resultado.status} versao=${resultado.version ?? ''}`);
    return resultado;
  },
  updateApply: async () => {
    try {
      const versao = await invoke('instalar_atualizacao');
      registrarReal('updateApply', 'ok (versão pronta aguardando reinício)');
      /* Staged como o host fiel ({ok, ready, version}): o painel não
         dispara o toast de "reinicia sozinha" com a versão vazia. */
      return {ok: true, ready: true, version: typeof versao === 'string' ? versao : ''};
    } catch (erro) {
      registrarReal('updateApply', `falha=${erro}`);
      return {ok: false, reason: String(erro)};
    }
  },
  updateResult: async () => {
    const resultado = await invoke('atualizador_resultado').catch(() => null);
    registrarReal('updateResult', resultado ? `status=${resultado.status}` : 'null');
    return resultado;
  },
  updateProgressState: async () => {
    const progresso = await invoke('atualizador_progresso').catch(() => null);
    registrarReal('updateProgressState', progresso ? `status=${progresso.status}` : 'null');
    return progresso;
  },
  updateOrigin: async () => {
    registrarReal('updateOrigin', 'kind=normal (bundle do porte)');
    return {kind: 'normal', path: '', worktree: false};
  },
  updateCancel: async () => {
    registrarChamada('updateCancel', 'recusado nesta etapa: o download do updater Tauri não é cancelável (DECISÃO B.10-D9)');
    throw new Error('Não dá para cancelar o download agora: o atualizador reinicia a instalação do zero.');
  },
  updateRestart: async () => {
    if (tradutorTutor.ocupado()) {
      registrarChamada('updateRestart', 'adiado: tutor respondendo');
      throw new Error(idioma === 'en' ? 'The tutor is still answering. Restart when it finishes.' : 'O tutor ainda está respondendo. Reinicie quando ele terminar.');
    }
    try {
      await invoke('reiniciar_atualizacao');
      registrarReal('updateRestart', 'reiniciando na versão instalada');
    } catch {
      registrarChamada('updateRestart', 'sem instalação concluída aguardando reinício no Rust');
      throw new Error('Não há uma instalação interrompida para retomar.');
    }
  },
  onUpdateAvailable: registrarOuvinteReal('onUpdateAvailable'),
  onUpdateProgress: registrarOuvinteReal('onUpdateProgress'),
  onCaptureAvailability: registrarOuvinteReal('onCaptureAvailability'),
  onDeskSaveStuck: registrarOuvinteReal('onDeskSaveStuck'),
  onSaveFlush: (/** @type {any} */ fn) => {
    registrarReal('onSaveFlush', 'ouvindo para o fechamento da janela (B.10)');
    if (typeof fn === 'function') ouvintesSaveFlush.push(fn);
  },
  /* Chat lateral + passividade (B.11 fatia 5): métodos em sidechat-shim.mjs e
     passividade-shim.mjs, sobre o tutor fake e a conversa principal atual. */
  ...lateral.metodos,
  passivityDismiss: async (/** @type {any} */ payload) => passividadeLateral.dispensarPassividade(payload),
  /* Aba Livre (B.11 fatia 19; D2/D3 na B.11): os métodos desk.* da mesa
     livre sobre a loja de sessões/materiais — gerar PDF, salvar no curso,
     promover e copiar para curso na transação fiel. */
  freeOpenPdf: async () => {
    const resultado = await livreMateriais.importarPdf();
    if (resultado?.cancelled) return {cancelled: true};
    await focarEPersistirMaterialLivre(resultado.material ?? resultado);
    await reiniciarConcessoesLeitor();
    return restaurarPendentesDaMesa(await dadosMesaCorrente());
  },
  freeRename: async (/** @type {any} */ titulo) => {
    await livreSessoes.renomear(titulo);
    return dadosMesaCorrente();
  },
  freeSaveMaterial: async (/** @type {any} */ payload) => {
    const resultado = await livreMateriais.salvarMaterial(payload);
    await reiniciarConcessoesLeitor();
    return resultado;
  },
  courseSaveMaterial: async (/** @type {any} */ payload) => livreMateriais.salvarMaterialCurso(payload),
  freePromote: async (/** @type {any} */ payload) => livreMateriais.promover(payload?.name),
  freeAddMaterial: async (/** @type {any} */ payload) => livreMateriais.adicionarMaterialCurso(payload),
  /* R9: "Abrir no quadro" da peça da matéria (o `quadro-open-from-course`
     fiel): publica a cópia ligada na Livre com o estado do disco — ou o
     pendente do cartão — e devolve o initialData dela, já na aba. */
  quadroOpenFromCourse: async (/** @type {any} */ id, /** @type {any} */ state) => {
    registrarReal('quadroOpenFromCourse', typeof id === 'string' ? id : typeof id);
    return obterAbridorQuadro9().quadroOpenFromCourse(id, state);
  },
  onSidechatEvent: (/** @type {any} */ fn) => {
    registrarReal('onSidechatEvent', 'ouvindo os eventos do chat lateral');
    return typeof fn === 'function' ? lateral.assinar(fn) : () => {};
  },
  /* B.11 fatia 5: o flag fiel do sempre-no-topo mora no estado e vale para a
     janela lateral do Tauri quando ela existe (aplicado também pela varredura
     abaixo, para valer já na abertura). */
  sidechatAlwaysOnTop: async (/** @type {any} */ ligado) => {
    const valor = ligado === true;
    estadoEmMemoria = {...estadoEmMemoria, sidechatAlwaysOnTop: valor};
    if (chamadoraEhLateral) await mudarEstadoPelaPrincipal('sidechatAlwaysOnTop', valor);
    else await gravarMudancaAvulsa('sidechatAlwaysOnTop');
    ultimoTopoAplicado = String(valor);
    const aplicada = await invoke('casca_sidechat_sempre_topo', {ligado: valor}).catch(() => false);
    registrarReal('sidechatAlwaysOnTop', `ligado=${valor} aplicada=${aplicada === true}`);
    return valor;
  },
  /* R6: o miniMode real — sem ele o Proxy resolvia `undefined` e o
     `createMiniFlow` fiel acreditava no mini fantasma (chat em tela
     cheia com a janela inteira). O pedido/resposta seguem o contrato
     do host fiel; a geometria é do Rust. */
  miniMode: criarMiniMode(invoke),
};

/* B.11 fatia 5: trocar/abrir conversa suspende o canal lateral antes, como o
   `suspendSidechat` do host fiel no `newSession`/`openSession`. */
for (const nomeSessao of ['newSession', 'openSession']) {
  const original = deskReal[/** @type {keyof typeof deskReal} */ (nomeSessao)];
  if (typeof original === 'function') {
    deskReal[/** @type {any} */ (nomeSessao)] = async (/** @type {any[]} */ ...argumentos) => {
      lateral.suspender();
      /* B.11 fatia 13 (B4): troca de sessão limpa e reautoriza a partir
         do estudo corrente, como o `clearXoppAuthorizations` fiel a cada
         `newSession`/`openSession` (Livre e promoção não existem aqui). */
      estadoEmMemoria.study = await conjuntoXopp.limparEAutorizarRestaurado(estadoEmMemoria.study || {});
      /* B.11 fatia 11 (#9): trocar de conversa cancela a proposta de
         revisão aberta (o `closeAll` fiel por `session`): o tutor recebe
         `pending`/`session` e o diálogo fecha sem gravar. B14: a geração
         avança junto — proposta da sessão velha não grava na nova. */
      geracaoRevisao += 1;
      if (hostRevisao) hostRevisao.cancelarTudo('session');
      return original(...argumentos);
    };
  }
}

/* B.11 fatia 19: na mesa livre, nova/abrir conversa são da loja livre
   (o `new-session`/`open-session` do host fiel); fora dela, valem os
   embrulhos acima. O `newSession` do apoio fica guardado para alocar o
   caminho nativo das conversas livres na loja do tutor fake. */
novoCaminhoTutorApoio = deskReal.newSession;

/** Idioma da UI para os textos do catálogo fiel. @returns {string} */
function idiomaUiNavegacao() {
  return String(estadoEmMemoria.uiLanguage || estadoEmMemoria.language || idioma) === 'en' ? 'en' : 'pt-BR';
}

/* O `assertIdle` fiel (`tutor-bridge-host.cjs:95-99`): turno aberto no tutor
   principal recusa a navegação com o texto do catálogo. A vaga do connect e
   o escopo legado só são zerados depois, no ponto em que a fiel chama
   `stopBridge`. */
async function afirmarRepousoTutor(/** @type {string} */ texto) {
  const ocupado = estadoEnviosTutor.emCurso > 0
    || tradutorTutor.ocupado()
    || (typeof tradutorTutor.compactando === 'function' && tradutorTutor.compactando() === true);
  if (ocupado) throw Error(texto);
}

/** @param {string} chave texto do catálogo, no idioma da tela */
const afirmarRepousoPara = (chave) => afirmarRepousoTutor(textoAberturaEstudo(idiomaUiNavegacao(), chave));

/* O `live.courses` fiel para a checagem de matéria configurada: as matérias
   da config mais a sintética que o `switch-course` do porte aceita. */
async function cursosConhecidosNavegacao() {
  const dados = await metodosConfig.construirDadosIniciais().catch(() => null);
  const cursos = (Array.isArray(dados?.courses) ? dados.courses : []).filter((/** @type {any} */ curso) => curso?.id && curso.kind !== 'free');
  if (!cursos.some((/** @type {any} */ curso) => curso.id === 'curso-b1')) cursos.push({id: 'curso-b1', name: 'Estudo (B.1)', path: ''});
  return cursos.map((/** @type {any} */ curso) => ({id: String(curso.id), name: String(curso.name || curso.id), path: String(curso.path || '')}));
}

/* Fiel `session-library-host.cjs:69-75`: abrir conversa Livre promovida leva à
   matéria de destino (validações antes de qualquer troca). */
const abrirPromovidaLivre = criarAberturaPromovida({
  cursos: cursosConhecidosNavegacao,
  afirmarRepouso: afirmarRepousoTutor,
  trocarCurso: (/** @type {string} */ id) => trocarCursoLivre(id, {motivo: 'abrir conversa promovida'}),
  idioma: idiomaUiNavegacao,
});
{
  const newSessionAntes19 = deskReal.newSession;
  const openSessionAntes19 = deskReal.openSession;
  deskReal.newSession = async (/** @type {any} */ opcoes) => {
    /* Fiel `session-library-host.cjs:105`, antes de suspender ou limpar nada. */
    await afirmarRepousoPara('err.idle.newSession');
    if (estadoEmMemoria.courseId !== ID_LIVRE) return newSessionAntes19(opcoes);
    const pedido = opcoes && typeof opcoes === 'object' ? opcoes : {};
    if (pedido.engine != null && pedido.engine !== 'opencode') {
      throw new Error(`new-session: recebido engine ${JSON.stringify(pedido.engine)}; esperado "opencode" ou null.`);
    }
    /* Fiel `new-session` Livre (`session-library-host.cjs:102-114`): depois
       da validação do motor; zera a vaga antes de criar/hidratar. */
    invalidarConnectTutor?.('nova conversa Livre');
    escopoLegadoVar = null;
    lateral.suspender();
    hostRevisao?.cancelarTudo('session');
    geracaoRevisao += 1;
    await persistirSessaoLivre();
    const registro = await livreSessoes.criarRegistro(pedido.engine ?? undefined);
    await aplicarHidratacaoLivre(registro);
    estadoEmMemoria.draft = '';
    estadoEmMemoria.study = {title: '', xopp: ''};
    await persistirSessaoLivre();
    registrarReal('newSession', `livre ${registro.id}`);
    return dadosMesaCorrente();
  };
  deskReal.openSession = async (/** @type {any} */ arquivo) => {
    if (estadoEmMemoria.courseId !== ID_LIVRE) {
      /* Escopo fiel (`open-session` confere a sessão na matéria viva):
         conversa livre não abre pela mesa de matéria, e vice-versa o
         embrulho abaixo já recusa caminho fora da loja livre. */
      if (livreSessoes.registrarPorToken(arquivo)) throw new Error(mensagemTutor('err.session.notFound'));
      /* Fiel `session-library-host.cjs:83-86`: reabrir a atual não troca nada. */
      if (arquivo !== sessaoAtualVar.path) await afirmarRepousoPara('err.idle.switchSession');
      return openSessionAntes19(arquivo);
    }
    const registroToken = livreSessoes.registrarPorToken(arquivo);
    if (!registroToken) throw new Error(mensagemTutor('err.session.notFound'));
    if (registroToken.promotion?.status === 'promoted') {
      /* Fiel `session-library-host.cjs:67-75`: conversa promovida não continua
         em dois escopos — abrir leva à matéria de destino; a matéria ausente é
         `err.session.promotedMissing` antes de qualquer troca. */
      return abrirPromovidaLivre(registroToken);
    }
    const atual19 = livreSessoes.ativo();
    /* Com escopo legado aberto sobre a Livre, o atalho não pode devolver a
       carga sem limpar o escopo: a legada ocupa o histórico vivo, como na
       fiel (`session-library-host.cjs:76`), e reabrir a Livre segue o caminho
       completo (persist, stopBridge, hydrateFreeRecord). */
    if (!escopoLegadoVar && atual19 && registroToken.id === atual19.id && registroToken.nativePath) return dadosMesaCorrente();
    /* Fiel `session-library-host.cjs:77`: `assertIdle(err.idle.switchSession)`
       depois do atalho e antes de trocar a sessão Livre. */
    await afirmarRepousoPara('err.idle.switchSession');
    /* Fiel `open-session` Livre (`session-library-host.cjs:78-80`): registro
       existe e não está promovido (validações acima); zera a vaga antes de
       trocar a sessão Livre. */
    invalidarConnectTutor?.('abrir conversa da aba Livre');
    escopoLegadoVar = null;
    lateral.suspender();
    hostRevisao?.cancelarTudo('session');
    geracaoRevisao += 1;
    await persistirSessaoLivre();
    const pronto19 = registroToken.nativePath ? registroToken : await livreSessoes.garantirCaminho(registroToken);
    await aplicarHidratacaoLivre(pronto19);
    await persistirSessaoLivre();
    registrarReal('openSession', `livre ${pronto19.id}`);
    return dadosMesaCorrente();
  };
  /* O switch do config foi espalhado por cima do literal; o da Livre manda. */
  deskReal.switchCourse = trocarCursoLivre;
  /* Nº3 espaços livres: o connect do apoio anuncia a sessão da loja do
     tutor fake ("Conversa N"), mas na mesa livre quem manda é o índice
     livre — o fiel serve `freeSessionList()` nas duas cargas
     (`courseSessions`, course-state-host.cjs:64) e o cabeçalho cai para
     "Sessão" pelo ramo livre do renderer. Sem este embrulho o título
     trocava para "Conversa 1" logo após o boot. */
  const connectAntes19 = deskReal.connect;
  deskReal.connect = async () => {
    const carga = await connectAntes19();
    if (estadoEmMemoria.courseId !== ID_LIVRE || !carga || typeof carga !== 'object') return carga;
    const registro = livreSessoes.ativo();
    if (!registro?.nativePath) return carga;
    return {...carga, session: registro.nativePath, sessions: livreSessoes.indice()};
  };
  /* O `conversation-list` fiel serve `courseSessions()` — sessões da
     matéria viva, ou o índice livre na mesa livre
     (`conversationList`, sidechat-host.cjs:124). O apoio devolve a loja
     inteira do tutor fake, que mistura as duas mesas porque a Livre
     aloca lá o caminho nativo: sem este embrulho o seletor da matéria
     listava conversa livre e o da Livre listava conversa da matéria. */
  const conversationsAntes19 = deskReal.conversations;
  deskReal.conversations = async () => {
    if (estadoEmMemoria.courseId === ID_LIVRE) {
      return await Promise.all(livreSessoes.indice().map(async (/** @type {any} */ linha) => {
        let previa = typeof linha.preview === 'string' ? linha.preview : '';
        if (!previa && typeof linha.path === 'string' && linha.path) {
          try { previa = await sessoes.previewDaSessao(linha.path); } catch { previa = ''; }
        }
        return {
          id: linha.path, path: linha.path,
          title: linha.label, label: linha.label,
          preview: previa.slice(0, 200),
          at: linha.started, started: linha.started,
          engine: linha.engine === 'claude' ? 'claude' : 'opencode',
          sessionId: linha.sessionId,
        };
      }));
    }
    const todas = await conversationsAntes19();
    if (!Array.isArray(todas)) return todas;
    const caminhosLivres = new Set(livreSessoes.listar().map((/** @type {any} */ registro) => registro.nativePath).filter(Boolean));
    return todas.filter((/** @type {any} */ item) => !caminhosLivres.has(item?.path));
  };
}

/* Leitor legado da 1.5.3: as conversas copiadas para `conversations/` entram
   na biblioteca e no seletor de histórico e abrem em leitura (mensagens do
   descritor, anexos resolvidos), como as sessões de motor antigo da
   fiel. Retomada (fatias retomada-legada + retomada-legado-restante): a
   conversa `opencode` continua de verdade, estabelecida ou não, como na
   fiel — o descritor validado é copiado/adotado em `conversations/` (ou,
   sem ele no `ses_`, um id próprio é cunhado no descritor); a sessão é
   garantida no servidor do porte (`GET` → `POST {id}` se ele não a conhece,
   o `admitSession` fiel) e o turno vai pelo tutor real/fake de sempre; o
   histórico mescla retrato×servidor pela regra fiel (ver
   `mesclarHistoricoRetomada`). O arquivo legado nunca é escrito: o retrato
   vive no descritor adotado. Claude segue somente leitura, como na fiel;
   Pi antigo (.jsonl) foi cortado pelo Lucas 18/12. */
leitorLegado = criarLeitorLegado({invoke, registrar: registrarReal, dirCasca: () => String(configCasca?.dir || '')});

/** Lista e corrente da conversa principal no payload (`initialData` fiel:
 *  `session: live.session, sessions: courseSessions()`), venha do tutor
 *  ligado ou desligado, a partir do estado + descritores. */
/** @param {any} dados @param {Promise<any>} [antesDaIdentidade] */
async function popularSessoesDoEstado(dados, antesDaIdentidade) {
  if (!dados || dados.courseId === ID_LIVRE) return comHistoricoGuardado(dados, antesDaIdentidade);
  const curso = String(dados.courseId || cursoAtualB7().id || sessoes.cursoAtualId() || '');
  const atual = (typeof estadoEmMemoria.session === 'string' && estadoEmMemoria.session)
    || (sessaoAtualVar.path !== DESCRITOR_TUTOR ? sessaoAtualVar.path : '');
  const precisaAdotar = sessaoAtualVar.path === DESCRITOR_TUTOR && Boolean(atual);
  const [publico, lista, mensagensPre] = await Promise.all([
    precisaAdotar ? sessoes.publicoDeCaminho(atual) : Promise.resolve(null),
    sessoes.listaDoCurso(curso, {sessaoAtual: atual || undefined}),
    atual && !chamadoraEhLateral && lerHistoricoGuardado && ehCaminhoDeConversaNativa(atual)
      ? lerHistoricoGuardado(atual).catch((erro) => { registrarChamada('historicoGuardado', `conversa ilegível: ${erro}`); return null; })
      : Promise.resolve(null),
  ]);
  if (publico?.id) trocarSessaoAtual(publico);
  dados.sessions = lista.map(sessaoPublica);
  dados.session = atual || lista[0]?.path || '';
  /* O `initialData` fiel devolve `pdfDraft` da matéria por `coursePdfDraft()`
     (`course-state-host.cjs:215,253`): o rascunho preparado pelo tutor para
     este curso+sessão (`pdfDrafts` do estado isolado). */
  dados.pdfDraft = rascunhoCursoAtual(estadoEmMemoria, {courseId: dados.courseId, session: dados.session});
  if (atual && dados.session === atual && Array.isArray(mensagensPre)) {
    dados.messages = mensagensPre;
    return comIdentidadeDoHistorico(dados, antesDaIdentidade);
  }
  return comHistoricoGuardado(dados, antesDaIdentidade);
}

/** A conversa guardada vai no payload, como na 1.5.3 (`course-state-host.cjs:236`):
 *  sem o OpenCode, ou enquanto ele não liga, é ela que a tela mostra. O `connect`
 *  devolve a mesma `historyIdentity` quando nada mudou, e a lista não é remontada.
 *  @param {any} dados @param {Promise<any>} [antesDaIdentidade] */
async function comHistoricoGuardado(dados, antesDaIdentidade) {
  if (!dados || chamadoraEhLateral || !lerHistoricoGuardado || !ehCaminhoDeConversaNativa(dados.session)) return dados;
  try {
    dados.messages = await lerHistoricoGuardado(dados.session);
  } catch (erro) { registrarChamada('historicoGuardado', `conversa ilegível: ${erro}`); return dados; }
  return comIdentidadeDoHistorico(dados, antesDaIdentidade);
}

/** @param {any} dados @param {Promise<any>} [antesDaIdentidade] o que ainda preenche `dados.cards`, que entra na conta */
async function comIdentidadeDoHistorico(dados, antesDaIdentidade) {
  try {
    if (antesDaIdentidade) await antesDaIdentidade;
    dados.historyIdentity = await identidadeHistorico(dados);
  } catch (erro) { registrarChamada('historicoGuardado', `conversa ilegível: ${erro}`); }
  return dados;
}

/** Boot fiel (`boot-host.mts:223-225` + `tutor-engine-host.cjs:149-153`):
 *  lê o `session` do estado (o `desk.json`), valida pelo `resumeSession` e,
 *  se preciso, cria o descritor novo e grava `session`/`courseStates`. */
async function sincronizarSessaoDoBoot() {
  if (estadoEmMemoria.courseId === ID_LIVRE || estadoEmMemoria.activeCourseId === ID_LIVRE || metodosConfig.configSemMaterias()) return;
  const curso = String(cursoAtualB7().id || sessoes.cursoAtualId() || '');
  const estado = sessoes.estado();
  const anterior = typeof estado.session === 'string' ? estado.session : '';
  const escolhido = await sessoes.resumirSessao(anterior, curso);
  const publico = await sessoes.publicoDeCaminho(escolhido);
  if (publico?.id) trocarSessaoAtual(publico);
  const estadoCurso = sessoes.estadoDoCurso(curso);
  const listaAtual = await sessoes.listaDoCurso(curso, {sessaoAtual: escolhido});
  const resumo = (/** @type {any[]} */ lista) => lista.map((s) => ({path: s.path, started: s.started, preview: s.preview}));
  const precisaGravar = estado.session !== escolhido
    || estadoCurso.session !== escolhido
    || JSON.stringify(resumo(estadoCurso.sessions)) !== JSON.stringify(resumo(listaAtual));
  if (precisaGravar) await sessoes.gravarSessaoAtual(curso, escolhido, {gravar: true, origem: 'sessaoBoot'});
  registrarReal('sessaoBoot', `curso=${curso} atual=${escolhido}${precisaGravar ? ' (gravado)' : ''}`);
}

/**
 * Adota o descritor legado opencode na loja viva (`conversations/`), sem
 * tocar no arquivo legado: se o descritor ainda não existe na pasta viva,
 * copia o conteúdo validado para `conversations/opencode-<uuid>.json`. O
 * `ses_` legado fica no descritor; sem ele (`null`), fica `null` como na
 * fiel (`conversations.cjs:246`) — o servidor cunha o `ses_` no POST sem
 * `id` (`opencode-adapter.cjs:204-210`) e o id é gravado uma vez em
 * `garantirSessaoLegadaNoServidor` (`opencode-session-record.mts:16-58`).
 * Idempotente.
 * @param {string} token @param {Record<string, any>} dados o `abrirConversa` do leitor
 * @returns {Promise<{caminho: string, registro: Record<string, any>, nativeSessionId: string}>}
 */
async function adotarConversaLegadaOpencode(token, dados) {
  const rel = token.startsWith(PREFIXO_LEGADO) ? token.slice(PREFIXO_LEGADO.length) : token;
  const base = nomeDoCaminhoConversa(rel);
  const uuid = (typeof dados.id === 'string' && dados.id)
    || uuidDoCaminhoConversa(rel)
    || uuidDeterministicoDe(token);
  const caminho = caminhoDoDescritorConversa(String(configCasca?.dir || ''), uuid, 'opencode');
  const nome = nomeDoCaminhoConversa(caminho);
  return await naFilaDaConversa(nome, async () => {
    let registro = await sessoes.lerRegistro(caminho);
    if (!registro) {
      let texto = null;
      try { texto = await invoke('casca_legado_ler', {relativo: `conversations/${base}`}); } catch { texto = null; }
      if (typeof texto !== 'string' || !texto) throw Error(mensagemTutor('err.opencode.badSession'));
      let descritor = null;
      try { descritor = JSON.parse(texto); } catch { throw Error(mensagemTutor('err.opencode.badSession')); }
      try { await gravarConversaNativa(invoke, descritor); }
      catch (erro) { registrarChamada('retomadaLegada', `cópia do descritor legado falhou: ${erro}`); throw erro; }
      registro = await sessoes.lerRegistro(caminho);
    }
    if (!registro) throw Error(mensagemTutor('err.opencode.badSession'));
    const nativeSessionId = typeof registro.nativeSessionId === 'string' && registro.nativeSessionId
      ? registro.nativeSessionId : '';
    /* Fiel `prepareNative` (`tutor-engine-host.cjs:232-235`): o transcript
       importado é carimbado uma vez ao retomar opencode NÃO estabelecido com
       mensagens, no próprio descritor. */
    if (!registro.importedTranscript && !registro.nativeEstablished) {
      const baseMensagens = Array.isArray(dados.mensagensBase) && dados.mensagensBase.length
        ? dados.mensagensBase : (Array.isArray(registro.messages) ? registro.messages : []);
      if (baseMensagens.length) {
        const transcricaoLegada = typeof dados.importedTranscript === 'string' && dados.importedTranscript
          ? dados.importedTranscript : transcricaoImportada(baseMensagens);
        const patch = {
          importedTranscript: transcricaoLegada,
          importedPrefixLength: Number.isInteger(dados.importedPrefixLength) && dados.importedPrefixLength > 0
            ? dados.importedPrefixLength : baseMensagens.length,
        };
        try {
          const atualizado = await atualizarConversaNaVez(invoke, nome, patch);
          registro = atualizado || {...registro, ...patch};
        } catch (erro) { registrarChamada('retomadaLegada', `transcript importado falhou: ${erro}`); }
      }
    }
    return {caminho, registro, nativeSessionId};
  });
}

/**
 * Garante o `ses_` no servidor do porte, como o `admitSession` fiel: achou →
 * reaproveita; não achou → `POST /api/session` com o mesmo id (o servidor
 * novo recria a sessão vazia com esse id); sem id no descritor → `POST` sem
 * `id` e grava o id cunhado pelo servidor uma vez, na fila da conversa
 * certa (`admitirSessaoNoServidor`). A pasta da conversa é criada antes, como
 * o `prepareNative` fiel (`tutor-engine-host.cjs:230`).
 * @param {string} caminho caminho absoluto do descritor adotado
 * @param {string} ses `ses_` já gravado no descritor ('' quando `null`)
 * @param {Record<string, any>} registro registro adotado
 * @returns {Promise<string>} o `ses_` garantido, ou '' em falha
 */
async function garantirSessaoLegadaNoServidor(caminho, ses, registro) {
  try {
    await garantirTutor();
    const atualizado = await admitirSessaoNoServidor(
      {invoke, tutorHttp, sessoes, registrarChamada, registrarReal, registrarLogFiel},
      caminho, registro, '',
      {
        registrarMcp: async (pasta) => {
          const desfecho = await registrarMcpMesaNaPasta({invoke, tutorHttp, pasta, idioma: idiomaTutorAtual(), registrarReal, registrarChamada});
          const evento = eventoDasFerramentas(desfecho, String(caminho || ''));
          if (evento) emitirParaOuvintes(evento);
          return desfecho;
        },
        antesDoPost: async (/** @type {string} */ sesAtual) => {
          if (!sesAtual) return false;
          const achada = await tutorHttp('GET', `/api/session/${encodeURIComponent(sesAtual)}`);
          if (achada.status >= 200 && achada.status < 300) {
            registrarReal('retomadaLegada', `${sesAtual} já está no servidor do porte`);
            return true;
          }
          registrarReal('retomadaLegada', `${sesAtual} ausente no servidor (HTTP ${achada.status}); recriando com o mesmo id`);
          return false;
        },
      },
    );
    return String(atualizado?.nativeSessionId || ses || '');
  } catch (erro) {
    /* Conversa removida durante o MCP: a admissão foi cancelada antes do
       POST/gravação; não cai na carga de retomada sobre o descritor sumido. */
    if (/** @type {any} */ (erro)?.cancelled === true) throw erro;
    registrarChamada('retomadaLegada', `${ses || 'sem ses_'} não garantido no servidor: ${erro}`);
    return '';
  }
}

/**
 * Mescla retrato×servidor da retomada legada e persiste a mescla no
 * descritor vivo (o `onMessages` fiel).
 * @param {Record<string, any>} carga a carga do `connect` normal
 * @param {string} token token legado (retrato de reserva, relido do disco)
 * @param {string} ses o `ses_` adotado
 * @param {string} [caminhoAlvo] descritor da conversa adotada (se vazio, usa a corrente)
 * @returns {Promise<Record<string, any>[]>} as mensagens da tela
 */
async function mesclarCargaRetomada(carga, token, ses, caminhoAlvo = '') {
  const doServidor = Array.isArray(carga?.messages) ? carga.messages : [];
  const curso = String(cursoAtualB7().id || '');
  const caminho = caminhoAlvo
    || (sessaoAtualVar.path !== DESCRITOR_TUTOR
      ? String(sessaoAtualVar.path || '') : sessoes.caminhoAtualDoCurso(curso));
  const registro = caminho ? await sessoes.lerRegistro(caminho) : null;
  let retrato = Array.isArray(registro?.messages) && registro.messages.length ? registro.messages : null;
  if (leitorLegado) {
    try {
      const legado = await leitorLegado.abrirConversa(token);
      const originais = Array.isArray(legado?.messages) ? legado.messages : [];
      if (originais.length) retrato = retrato ? mesclarHistoricoRetomada(originais, retrato) : originais;
    } catch { /* legado ilegível: segue com o descritor vivo */ }
  }
  const mesclado = mesclarHistoricoRetomada(retrato || [], doServidor);
  if (registro && caminho && JSON.stringify(mesclado) !== JSON.stringify(registro.messages || [])) {
    try { await sessoes.atualizarDescritor(caminho, {messages: mesclado}); }
    catch (erro) { registrarChamada('retomadaLegada', `${String(ses || '?')}: mescla não gravada: ${erro}`); }
  }
  return mesclado;
}

/** @param {string} token @param {{engine: string, messages: Record<string, any>[], invalid: boolean, uncertain: boolean}} dados
 * @param {Record<string, any>[]} sessions @param {string} [sessaoOverride] sessão do payload quando a conversa foi adotada
 * @returns {Record<string, any>} a carga do renderer */
function montarCargaLegada(token, dados, sessions, sessaoOverride) {
  return {
    state: {draft: '', study: {title: '', xopp: ''}},
    models: [], levels: [],
    session: sessaoOverride || token, sessions, messages: dados.messages, cards: [],
    captureAvailable: false, contextUsage: null, resume: null, pending: null,
    engine: dados.engine, caps: null, capabilities: null,
    conversationStatus: {uncertain: dados.uncertain, invalid: dados.invalid},
    detectedOpenCode: '', detectedOpenCodeOldVersion: '', visibleEngines: ['opencode'],
  };
}

/** @param {string} token @param {string} [courseIdHint]
 *  @param {string} [motivoTroca] o motivo do log se a matéria mudar (`session-library-host.cjs:99`)
 *  @returns {Promise<Record<string, any>>} */
async function abrirLegado(token, courseIdHint = '', motivoTroca = '') {
  if (!leitorLegado) throw new Error(mensagemTutor('err.session.fileGone'));
  const dados = await leitorLegado.abrirConversa(token);
  const destino = dados.courseId || courseIdHint;
  if (destino && destino !== cursoAtualB7().id) {
    try { await (abrirCursoDentroDeNavegacao || deskReal.switchCourse)(destino, {motivo: motivoTroca}); } catch (erro) {
      registrarChamada('abrirLegado', `troca para ${destino} falhou: ${erro}`);
    }
  }
  lateral.suspender();
  const retomavel = ehRetomavelLegada(dados);
  /* O `ses_` vivo mora no descritor da conversa adotada; a sessão é o
     caminho absoluto de `conversations/opencode-<uuid>.json`, como a fiel. */
  let sesLegado = '';
  let sessaoAdotada = '';
  let cursoAdotado = '';
  if (retomavel) {
    const adotada = await adotarConversaLegadaOpencode(token, dados);
    sesLegado = String(adotada.nativeSessionId || adotada.registro?.nativeSessionId || '');
    sessaoAdotada = adotada.caminho;
    const curso = String(adotada.registro?.courseId || destino || cursoAtualB7().id || '');
    cursoAdotado = curso;
    /* Descritor legado validado e adotado; `stopBridge` só agora, antes de
       mudar a sessão corrente (fiel `session-library-host.cjs:87,99`). */
    invalidarConnectTutor?.('abrir conversa da matéria');
    escopoLegadoVar = null;
    await sessoes.definirCorrenteDoCurso(curso, sessaoAdotada, {gravar: true, origem: 'abrirLegado'});
    const publico = await sessoes.publicoDeCaminho(sessaoAdotada);
    if (sessoes.caminhoAtualDoCurso(curso) === sessaoAdotada) trocarSessaoAtual(publico);
    if (tutorLigado()) {
      const idNoServidor = await garantirSessaoLegadaNoServidor(sessaoAdotada, sesLegado, adotada.registro);
      if (idNoServidor) sesLegado = idNoServidor;
      if (sesLegado && sessaoAtualVar.path === sessaoAdotada
        && sessoes.caminhoAtualDoCurso(curso) === sessaoAdotada) {
        sessaoAtualVar = {...sessaoAtualVar, nativeSessionId: sesLegado};
      }
    }
  }
  const aindaNaAdotada = () => retomavel && sessaoAdotada !== ''
    && sessaoAtualVar.path === sessaoAdotada
    && sessoes.caminhoAtualDoCurso(cursoAdotado || String(destino || cursoAtualB7().id || '')) === sessaoAdotada;
  if (!retomavel) {
    invalidarConnectTutor?.('abrir conversa da matéria');
    escopoLegadoVar = {token, courseId: destino || cursoAtualB7().id, engine: dados.engine};
  } else if (aindaNaAdotada()) {
    escopoLegadoVar = {
      token, courseId: destino || cursoAtualB7().id, engine: dados.engine,
      retomavel: true, nativeSessionId: sesLegado, sessao: sessaoAdotada,
    };
  }
  if (retomavel && tutorLigado() && connectNormalTutor && aindaNaAdotada()) {
    try {
      const carga = await connectNormalTutor();
      carga.messages = await mesclarCargaRetomada(carga, token, sesLegado, sessaoAdotada);
      carga.historyIdentity = await identidadeHistorico(carga);
      if (escopoLegadoVar?.sessao === sessaoAdotada && !escopoLegadoVar.nativeSessionId) {
        escopoLegadoVar.nativeSessionId = await idServidorSessaoAtual().catch(() => '');
      }
      registrarReal('abrirLegado', `${token} retomada no tutor (${sesLegado}, ${carga.messages.length} mensagens)`);
      return carga;
    } catch (erro) {
      registrarChamada('abrirLegadoRetomada', `${token}: carga do tutor falhou (${erro}); mostrando o retrato legado`);
    }
  }
  const sessions = await deskReal.conversations().catch(() => []);
  registrarReal('abrirLegado', retomavel
    ? `${token} (${dados.engine}, ${dados.messages.length} mensagens, retomada adotada; tutor desligado ou carga indisponível)`
    : `${token} (${dados.engine}, ${dados.messages.length} mensagens, somente leitura)`);
  return montarCargaLegada(token, dados, Array.isArray(sessions) ? sessions : [],
    retomavel ? sessaoAdotada : undefined);
}

/* O seletor de histórico funde as linhas legadas do escopo vivo (matéria
   corrente ou Livre), ordenadas por início como o `courseSessions` fiel. */
{
  const conversationsAntesLegado = deskReal.conversations;
  deskReal.conversations = async () => {
    const lista = await conversationsAntesLegado();
    if (!leitorLegado || !Array.isArray(lista)) return lista;
    const escopo = estadoEmMemoria.courseId === ID_LIVRE
      ? ID_LIVRE : String(cursoAtualB7().id || estadoEmMemoria.courseId || 'curso-b1');
    /* Legado já adotado na loja viva sai da lista: o mesmo descritor agora
       vive em `conversations/` com a sessão corrente do estado. */
    const adotados = new Set((lista || []).flatMap((/** @type {any} */ item) => [item?.id, item?.nativeSessionId]).filter(Boolean));
    const nomesVivos = new Set((lista || []).map((/** @type {any} */ item) => nomeDoCaminhoConversa(String(item?.path || item?.id || ''))).filter(Boolean));
    const legadas = (await leitorLegado.listarConversas())
      .filter((linha) => !(linha.nativeSessionId && adotados.has(linha.nativeSessionId))
        && !nomesVivos.has(nomeDoCaminhoConversa(String(linha.rel || linha.session || ''))))
      .filter((linha) => linha.courseId === escopo
        || (escopo === 'curso-b1' && linha.courseId === 'curso-b1'))
      .map((linha) => ({
        id: linha.session, path: linha.session,
        title: linha.preview, label: rotuloDeSessaoLegada(linha),
        preview: linha.preview.slice(0, 200), at: linha.at, started: linha.started,
        engine: linha.engine, ...(linha.model ? {model: linha.model} : {}),
      }));
    return [...lista, ...legadas].sort(
      (/** @type {any} */ a, /** @type {any} */ b) => (Number(b.started) || 0) - (Number(a.started) || 0));
  };
}

/* Abertura/troca do porte limpa o escopo legado; token legado abre direto.
   `connect` em escopo legado SOMENTE LEITURA devolve a mesma carga em
   leitura (o renderer chama connect após abrir e não pode religar a sessão
   do porte por cima do histórico legado); em escopo retomável, o connect é
   o normal da sessão adotada com as mensagens mescladas — o turno seguinte
   e o streaming são os do tutor de sempre, na conversa corrente adotada. */
{
  const openSessionAntesLegado = deskReal.openSession;
  deskReal.openSession = async (/** @type {any} */ arquivo) => {
    if (typeof arquivo === 'string' && arquivo.startsWith(PREFIXO_LEGADO)) return abrirLegado(arquivo);
    return openSessionAntesLegado(arquivo);
  };
  const newSessionAntesLegado = deskReal.newSession;
  deskReal.newSession = async (/** @type {any} */ opcoes) => newSessionAntesLegado(opcoes);
  const switchCourseAntesLegado = deskReal.switchCourse;
  deskReal.switchCourse = async (/** @type {any} */ destino, /** @type {any} */ opcoes) => switchCourseAntesLegado(destino, opcoes);
  const connectAntesLegado = deskReal.connect;
  connectNormalTutor = connectAntesLegado;
  deskReal.connect = async () => {
    const escopo = escopoLegadoVar;
    if (escopo?.retomavel && tutorLigado()) {
      const carga = await connectAntesLegado();
      if (escopoLegadoVar !== escopo) throw Error(mensagemTutor('tutor.error.cancelled'));
      carga.messages = await mesclarCargaRetomada(carga, escopo.token,
        String(escopo.nativeSessionId || ''), String(escopo.sessao || ''));
      carga.historyIdentity = await identidadeHistorico(carga);
      if (escopoLegadoVar === escopo && !escopo.nativeSessionId) {
        const idAtual = await idServidorSessaoAtual().catch(() => '');
        if (escopoLegadoVar === escopo && !escopo.nativeSessionId) escopo.nativeSessionId = idAtual;
      }
      if (escopoLegadoVar !== escopo) throw Error(mensagemTutor('tutor.error.cancelled'));
      return carga;
    }
    if (escopo && leitorLegado) {
      const dados = await leitorLegado.abrirConversa(escopo.token);
      if (escopoLegadoVar !== escopo) throw Error(mensagemTutor('tutor.error.cancelled'));
      const sessions = await deskReal.conversations().catch(() => []);
      if (escopoLegadoVar !== escopo) throw Error(mensagemTutor('tutor.error.cancelled'));
      return montarCargaLegada(escopo.token, dados, Array.isArray(sessions) ? sessions : [],
        escopo.retomavel ? String(escopo.sessao || '') : undefined);
    }
    /* Connect como o `pi-connect` fiel (`keepFree: kind === 'opencode'`):
       os grátis do Zen ficam no catálogo anotado, e o connect reusa o cache
       do `controls.catalog` até o seletor (`settings({})`) reler. */
    return connectAntesLegado();
  };
  if (typeof deskReal.prompt === 'function') {
    const promptAntesLegado = deskReal.prompt;
    deskReal.prompt = async (/** @type {any} */ carga) => {
      if (escopoLegadoVar && !escopoLegadoVar.retomavel) {
        registrarChamada('promptLegado', `${escopoLegadoVar.token}: envio recusado em conversa legada`);
        throw new Error(mensagemTutor('tutor.error.legacyReadOnly'));
      }
      if (escopoLegadoVar?.retomavel) {
        registrarReal('promptLegadoRetomado', `${escopoLegadoVar.token} -> ${String(escopoLegadoVar.nativeSessionId || '')} pelo tutor`);
      }
      return promptAntesLegado(carga);
    };
  }
}

/**
 * O rascunho e o exercício da conversa que abriu na matéria (`chatState.restore`,
 * `src/study-data/chat-state.cjs`); os PDFs ficam os da tela, porque o renderer
 * não os recarrega nessa troca. A conversa legada só de leitura não é a corrente
 * do estado e passa intacta.
 * @param {Record<string, any>} dados a carga da navegação
 * @param {boolean} nova conversa recém-criada: começa vazia
 */
async function restaurarConversaDaMateria(dados, nova) {
  const {courseId, session, courseStates} = estadoEmMemoria;
  if (!courseId || courseId === ID_LIVRE || !session || dados.session !== session) return dados;
  const daMateria = courseStates?.[courseId] || {};
  const salvo = nova ? null : daMateria.sessionLayouts?.[session];
  const draft = typeof salvo?.draft === 'string' ? salvo.draft : '';
  const guardado = nova ? null : salvo?.study || daMateria.sessionStudies?.[session];
  const study = await conjuntoXopp.limparEAutorizarRestaurado(guardado || {title: '', xopp: ''});
  estadoEmMemoria = {...estadoEmMemoria, draft, study};
  await persistirCursoDaMesa();
  return {...dados, state: {...dados.state, draft, study}};
}
/* `persist()` antes e depois da troca (`session-library-host.cjs:85-90,116-119`):
   é ele que guarda o rascunho da conversa que sai. */
for (const nome of /** @type {const} */ (['newSession', 'openSession'])) {
  const navegar = /** @type {(...a: any[]) => Promise<any>} */ (deskReal[nome]);
  /** @type {any} */ (deskReal)[nome] = async (/** @type {any[]} */ ...argumentos) => {
    if (estadoEmMemoria.courseId !== ID_LIVRE) await persistirCursoDaMesa();
    const dados = await navegar(...argumentos);
    return dados && typeof dados === 'object' ? restaurarConversaDaMateria(dados, nome === 'newSession') : dados;
  };
}

/* Guarda de navegação fiel (`withHostNav`, desk-guards-host.cjs:46-52): os
   canais públicos `new-session`, `open-session` e `switch-course` seguram a
   navegação do começo ao fim; quem já está dentro de uma navegação (biblioteca
   e leitor legado) chama as versões internas sem reentrar na guarda. */
/* `pending: readPending(runtime, live.session)` do `initialData`
   (`course-state-host.cjs:246-258`), que toda navegação devolve. Sem ele a tela
   fica com a fila e os anexos da conversa anterior: a mensagem guardada numa
   conversa saía em outra. */
for (const nome of /** @type {const} */ (['newSession', 'openSession', 'switchCourse'])) {
  const navegar = /** @type {(...a: any[]) => Promise<any>} */ (deskReal[nome]);
  /** @type {any} */ (deskReal)[nome] = async (/** @type {any[]} */ ...argumentos) => {
    const dados = await navegar(...argumentos);
    return dados && typeof dados === 'object' ? restaurarPendentesDaMesa(dados) : dados;
  };
}
abrirCursoDentroDeNavegacao = deskReal.switchCourse;
abrirSessaoDentroDeNavegacao = deskReal.openSession;
{
  const newSessionBaseNavegacao = deskReal.newSession;
  const openSessionBaseNavegacao = deskReal.openSession;
  const switchCourseBaseNavegacao = deskReal.switchCourse;
  deskReal.newSession = (/** @type {any} */ opcoes) => livreSessoes.comNavegacao(() => newSessionBaseNavegacao(opcoes));
  deskReal.openSession = (/** @type {any} */ arquivo) => livreSessoes.comNavegacao(() => openSessionBaseNavegacao(arquivo));
  deskReal.switchCourse = (/** @type {any} */ id, /** @type {any} */ opcoes) => livreSessoes.comNavegacao(() => switchCourseBaseNavegacao(id, opcoes));
}

/* B.11 fatia 11 (#9): os canais do diálogo no `desk` do renderer fiel
   (`mountReviewBoot` escuta `onReviewProposal`/`onReviewProposalCancel`;
   `finishProposal` responde por `reviewProposalRespond`). A resposta vai
   ao host de revisão acima — substitui o delegado do estudo B.7, que
   esperava `accepted`/`rejected` do preload antigo. */
deskReal.onReviewProposal = registrarOuvinteReal('onReviewProposal');
deskReal.onReviewProposalCancel = registrarOuvinteReal('onReviewProposalCancel');
deskReal.reviewProposalRespond = async (/** @type {any} */ carga) => {
  registrarReal('desk.reviewProposalRespond', String(carga?.status || 'sem status'));
  return await obterHostRevisao().responder(carga);
};

/* Ouvintes on* sem produtor no porte (R17: o texto antigo dizia "nunca
   dispara no B.1" também para canais já reais): registrar e nunca
   disparar, cada um logado pelo `registrarOuvinte`. `onEvent` é real
   (B.3, ouvinte do turno, registrado no fim deste arquivo); os do
   GeoGebra são reais na B.4 (pronto/carregando/quadro disparam do
   iframe; `onGgbOpen` fica registrado sem produtor — abrir o GeoGebra de
   fora é caminho do tutor, etapa chat). */
/* B.10: `onCaptureAvailability`, `onUpdateAvailable` e `onUpdateProgress`
   viraram ouvintes reais acima (produção do Rust/shim); os demais seguem
   stubs nomeados, cada um com dono na DECISÃO B.10-D7 do RESULTADO. */
/* `onSidechatEvent` NÃO entra aqui: o real está no literal acima (fatia 5);
   esta lista o sobrescreveria com o ouvinte que nunca dispara.
   `onTutorMaterial` saiu na reabertura 20/12 (D30/fix 473): é REAL — o
   produtor é o `criar_pdf` da ponte mesa (`pdf-create` → `prepareTutorMaterial`
   em `tutor-material-shim.mjs`), que emite `{courseId, conversationId, ...}`. */
deskReal.onTutorMaterial = registrarOuvinteReal('onTutorMaterial');
for (const canal of [
  'onPhoneEvent',
  'onLivrosProgresso',
]) {
  deskReal[canal] = registrarOuvinte(canal);
}
/* Instalar o OpenCode pelo botão: o Rust baixa, confere e guarda; aqui fica uma
   instalação por vez e a releitura do programa achado, para o tutor ligar sem
   reabrir o app. */
deskReal.onOpenCodeInstallProgress = registrarOuvinteReal('onOpenCodeInstallProgress');
if (!chamadoraEhLateral) escutarEventoTauri('casca-opencode-instalar', (carga) => dispararOuvintes('onOpenCodeInstallProgress', carga));
deskReal.openCodeInstallSupported = async () => await invoke('casca_opencode_instalavel') === true;
/** @type {Promise<any> | null} */
let instalacaoOpenCode = null;
deskReal.openCodeInstall = () => {
  instalacaoOpenCode ??= (async () => {
    const feito = await invoke('casca_opencode_instalar');
    if (!feito?.ok) {
      registrarChamada('openCodeInstall', `falhou: ${feito?.code}`);
      return {ok: false, code: String(feito?.code || 'failed'), message: mensagemTutor(feito?.chave || 'err.opencode.install.failed')};
    }
    await redetectarTutor();
    /* Um caminho antigo escolhido nas Configurações esconderia o programa novo. */
    if (configCasca?.tutorVersaoAntiga) {
      const {config} = await deskReal.getConfig();
      if (config?.opencodePath) await deskReal.saveConfig({...config, opencodePath: ''});
    }
    registrarReal('openCodeInstall', `OpenCode ${feito.version}`);
    const {ligado, binario, versaoAntiga} = fatosDoTutor();
    return {ok: true, binary: feito.binary, version: feito.version,
      detected: {detectedOpenCode: ligado ? binario : '', detectedOpenCodeOldVersion: versaoAntiga}};
  })().finally(() => { instalacaoOpenCode = null; });
  return instalacaoOpenCode;
};
/* B.11 Ambitus (D27/D28): `onAmbitusPage`/`onAmbitusPageThumb` são ouvintes
   reais — o produtor é a ponte (`sendPage` dispara os dois), não um evento
   Tauri: o transporte que alimenta a ponte é a fronteira injetada, com o
   ouvinte real nomeado no RESULTADO da fatia. */
deskReal.onAmbitusPage = registrarOuvinteReal('onAmbitusPage');
deskReal.onAmbitusPageThumb = registrarOuvinteReal('onAmbitusPageThumb');
/* B.9: os itens do menu nativo do SO disparam os canais onMenu* que o
   renderer escuta — o mesmo caminho do `webContents.send` fiel. */
for (const canal of [
  'onMenuGeogebra', 'onMenuStop', 'onMenuChatToggle', 'onMenuHelp', 'onMenuPalette',
  'onMenuSettings', 'onMenuAbout',
]) {
  deskReal[canal] = registrarOuvinteReal(canal);
}
for (const [eventoTauri, canalDesk] of [
  ['casca-menu-geogebra', 'onMenuGeogebra'],
  ['casca-menu-stop', 'onMenuStop'],
  ['casca-menu-chat-toggle', 'onMenuChatToggle'],
  ['casca-menu-help', 'onMenuHelp'],
  ['casca-menu-palette', 'onMenuPalette'],
  ['casca-menu-settings', 'onMenuSettings'],
  ['casca-menu-about', 'onMenuAbout'],
]) {
  /* O ouvinte sem alvo da lateral receberia também o menu endereçado à
     principal, e abriria Configurações ou Sobre na página escondida. */
  if (!chamadoraEhLateral) escutarEventoTauri(eventoTauri, () => dispararOuvintes(canalDesk, undefined));
}
/* B.10: o progresso do download do updater e o pedido de flush ao fechar
   chegam do Rust pelos mesmos canais de evento do menu. */
escutarEventoTauri('casca-update-progress', (carga) => dispararOuvintes('onUpdateProgress', carga));
/* Só a principal responde, como o `renderer-save-host.cjs`: o ouvinte sem alvo
   da lateral receberia também o pedido endereçado à principal. */
if (!chamadoraEhLateral) escutarEventoTauri('casca-save-flush', () => { void descarregarEFechar(); });
/* B10: o cliente MCP caiu com a proposta aberta — aborta o pedido (o host
   responde `pending`/`cancelled` ao tutor e o diálogo segue aberto). */
escutarEventoTauri('casca-mesa-cancelar', (/** @type {any} */ carga) => {
  const id = typeof carga?.id === 'string' ? carga.id : '';
  const controlador = controladoresRevisao.get(id) || controladoresPdf.get(id);
  if (controlador) {
    registrarReal('mesaCancelar', `pedido ${id} abortado (cliente caiu)`);
    controlador.abort();
  }
});
for (const canal of ['onGgbOpen', 'onGgbBoard', 'onGgbReady', 'onGgbLoading', 'onMenuCheck', 'onLivrosTutor', 'onPdfPages']) {
  deskReal[canal] = registrarOuvinteReal(canal);
}
/* B.5/B.9: o atalho global ⌘⇧C do Rust (evento `casca-menu-check`) dispara
   o `onMenuCheck` que o renderer copiado escuta para rodar o Conferir. */
if (!chamadoraEhLateral) assinarMenuCheckConferir({
  escutaEvento: escutarEventoTauri,
  registrarChamada,
  disparar: dispararOuvintes,
});
/* B.9: PDF solto na janela pelo evento de arrastar do Tauri — o painel sob
   a posição recebe o drop DOM fiel (bindPdfDrop → dropPDF → openDroppedPDF
   com o caminho nativo carimbado no arquivo sintético). */
/**
 * O `#setup` do assistente da primeira abertura sob o ponto: é o elemento
 * que o `wireDrop` fiel escuta (`setup.addEventListener('drop', ...)`). Fora
 * de `body[data-first-run]` o CSS o mantém `display:none` e
 * `elementFromPoint` não o devolve.
 * @param {any} elemento @returns {any | null}
 */
function alvoSetupPdf(elemento) {
  return elemento?.closest?.('#setup') || null;
}

/**
 * O destino do drop nativo fora dos leitores (R4): a bandeja do chat ou
 * o diálogo de refs do tutor sob o ponto, se houver.
 * @param {number} x @param {number} y coordenadas lógicas
 * @returns {{elemento: any, rotulo: string} | null} o alvo e o rótulo do log
 */
function alvoDropChatPdf(x, y) {
  const elemento = document.elementFromPoint(x, y);
  const dialogo = elemento?.closest?.('#tutor-pdf-dialog');
  if (dialogo) return {elemento: dialogo, rotulo: 'refs-do-tutor'};
  const chat = elemento?.closest?.('#chat');
  return chat ? {elemento: chat, rotulo: 'bandeja-do-chat'} : null;
}

/**
 * Entrega o drop DOM com os sintéticos carimbados (o leitor B.9 e a
 * bandeja R4): os handlers do renderer consomem o caminho do carimbo
 * ou do mapa na mesma entrega.
 * @param {any} alvo o elemento do renderer que recebe o drop
 * @param {string[]} caminhos @param {string} rotulo o rótulo do log
 * @param {boolean} [registrarPendente] se a entrega alimenta a fila do chat/leitor
 */
function despacharDropPdfSolto(alvo, caminhos, rotulo, registrarPendente = true) {
  try {
    pendentesChatPdf.clear();
    pendenteSolto = null;
    const dt = new DataTransfer();
    for (const caminho of caminhos) {
      const nome = caminho.split('/').pop().split('\\').pop() || 'documento.pdf';
      if (registrarPendente) {
        pendurarCaminhoPendente(nome, caminho);
        if (!pendenteSolto) pendenteSolto = {path: caminho, name: nome};
      }
      const arquivo = new File([], nome, {type: 'application/pdf'});
      try { arquivo.path = caminho; arquivo.caminhoTauri = caminho; } catch { /* o mapa cobre */ }
      dt.items.add(arquivo);
    }
    alvo.dispatchEvent(new DragEvent('drop', {bubbles: true, cancelable: true, dataTransfer: dt}));
    registrarReal('pdfSoltado', `${rotulo} caminho=${caminhos.join(',')}`);
  } catch (erro) {
    pendenteSolto = null;
    registrarChamada('pdfSoltado', `falha ao entregar o drop em ${rotulo}: ${erro}`);
  }
}

/**
 * @param {any} carga {paths, position:{x,y} físico, scaleFactor} do Rust
 */
async function tratarPdfSoltado(carga) {
  const caminhos = (Array.isArray(carga?.paths) ? carga.paths : [])
    .filter((/** @type {any} */ p) => typeof p === 'string' && p);
  if (!caminhos.length) {
    registrarChamada('pdfSoltado', 'evento sem caminho de arquivo');
    return;
  }
  const escala = Number(carga?.scaleFactor) || globalThis.devicePixelRatio || 1;
  const x = Number(carga?.position?.x ?? -1) / escala;
  const y = Number(carga?.position?.y ?? -1) / escala;
  if (typeof document !== 'undefined') {
    const elemento = document.elementFromPoint(x, y);
    /* O assistente cobre a Mesa atrás (`fixed`, z-index 50): quando visível
       e sob o ponto, o drop nativo cai no `#setup` que o `wireDrop` escuta,
       antes dos painéis/bandeja inertes atrás. */
    const setup = alvoSetupPdf(elemento);
    if (setup) {
      despacharDropPdfSolto(setup, caminhos, 'assistente', false);
      return;
    }
    const paineis = [...document.querySelectorAll('section.pdf-panel')];
    const indice = paineis.findIndex((el) => {
      const r = el.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    });
    if (indice >= 0) {
      /* A fiel entrega só o primeiro arquivo do drop ao painel
         (`onDrop` recebe `files[0]`, pdf-drop.mjs:66) — paridade; os
         demais arquivos seguem para o chat pela fila de pendentes. */
      const primeiro = caminhos.find((p) => p.toLowerCase().endsWith('.pdf')) || caminhos[0];
      despacharDropPdfSolto(paineis[indice], [primeiro], `painel=${indice}`);
      return;
    }
    /* R4: fora dos leitores, o drop nativo cai nos handlers DOM fiéis da
       bandeja e do diálogo. Só PDFs têm caminho a carimbar — imagem
       solta pelo SO não tem bytes no sintético (segue picker/colar). */
    const alvo = alvoDropChatPdf(x, y);
    const pdfs = caminhos.filter((p) => p.toLowerCase().endsWith('.pdf'));
    if (alvo && pdfs.length) {
      despacharDropPdfSolto(alvo.elemento, pdfs, alvo.rotulo);
      return;
    }
    if (alvo) {
      registrarReal('pdfSoltado', `sem PDF em ${alvo.rotulo} (imagens pelo picker/colar): ${caminhos.join(',')}`);
      return;
    }
  }
  registrarReal('pdfSoltado', `fora dos leitores (x=${Math.round(x)}, y=${Math.round(y)}): ${caminhos[0]}`);
  return;
}
escutarEventoTauri('casca-pdf-soltado', (carga) => { void tratarPdfSoltado(carga); });
/* Clique na notificação: o Rust devolve o destino à janela que avisou. */
escutarEventoTauri('casca-notificacao-abrir', (destino) => {
  window.dispatchEvent(new CustomEvent('desk-notification-open', {detail: destino}));
});
/* Menu nativo inicial já sincronizado no boot (o Rust instalou o padrão;
   aqui entram mapa vazio, rótulos do idioma e a flag da config). */
void sincronizarMenuNativo();
/* B.11 N36: o Alt isolado mostra/esconde o menu nativo; no Linux com
   barra própria, o renderer já abre o ≡ pelo mesmo atalho. */
instalarMenuAlt({invocar: invoke, alvo: window, modoBarra: () => deskReal.titleBarMode, janelaLateral: chamadoraEhLateral, registrarReal, registrarChamada});
/* B.10: com a costura de prova de rolagem ligada, o harness dirige o scroll real
   do leitor a partir daqui (o destino B.2 nº 7, lado testes). */
void dirigirRolagemCasca();
deskReal.onEvent = (/** @type {(dado: any) => void} */ fn) => {
  registrarChamada('onEvent', 'ouvindo o turno do tutor (B.3)');
  if (typeof fn === 'function') (ouvintes.onEvent ??= []).push(fn);
  return () => {};
};

/* B.11 R3: backup/share — fábrica preguiçosa (o runtime é a casca isolada,
   conhecida depois do `lerConfigCasca`). O tique do automático nasce no
   boot; a restauração interrompida é desfeita pelo host antes da janela
   (`restauracao::recuperar_no_boot`), nunca daqui: depois do boot ela
   apagaria o que o aluno já escreveu. */
let backupCasca = null;

/** A matéria ativa do Backup/Compartilhar no boot (`boot-host.mts:127` +
 *  `main.cjs:88,270`): resolvida contra a lista de cursos da config, não o
 *  `estadoEmMemoria.activeCourseId` cru quando ele aponta para o sintético. */
function cursoAtivoIdBackup() {
  if (estadoEmMemoria.activeCourseId === ID_LIVRE || estadoEmMemoria.courseId === ID_LIVRE
    || metodosConfig.configSemMaterias()) return ID_LIVRE;
  const ativo = metodosConfig.cursoAtivoConfig();
  if (ativo?.id) return ativo.id;
  return estadoEmMemoria.activeCourseId || estadoEmMemoria.courseId || null;
}

/** A lista de cursos do Backup/Compartilhar no boot (`boot-host.mts:124` +
 *  `main.cjs:88,270`): o `live.courses` fiel (config explícito existente +
 *  cofre descoberto − ocultas); cursos adotados na sessão entram no fim, sem
 *  duplicar id. Em `main.cjs:269` o backup recebe `courses:()=>courses` —
 *  a mesma lista viva mesclada. */
function cursosBackup() {
  const atuais = metodosConfig.cursosAtuais();
  const extras = (Array.isArray(estadoEmMemoria.courses) ? estadoEmMemoria.courses : [])
    .filter((/** @type {any} */ curso) => !atuais.some((/** @type {any} */ item) => item?.id === curso?.id));
  return [...atuais, ...extras];
}

function backupPreguicoso() {
  if (!backupCasca) {
    backupCasca = criarBackupShim({
      invoke,
      runtime: String(configCasca?.dir || ''),
      escolherPasta: async () => {
        const resposta = /** @type {any} */ (await invoke('casca_escolher', {tipo: 'pasta-criar', titulo: idioma === 'en' ? 'Choose folder' : 'Escolher pasta', campo: 'backup'}).catch(() => null));
        return typeof resposta?.caminho === 'string' ? resposta.caminho : null;
      },
      escolherArquivoMateria: async () => {
        const resposta = /** @type {any} */ (await invoke('casca_escolher', {tipo: 'mesa-materia', titulo: idioma === 'en' ? 'Summa course file' : 'Arquivo de matéria da Summa', filtro: idioma === 'en' ? 'Summa course' : 'Matéria da Summa', campo: 'pacote'}).catch(() => null));
        return typeof resposta?.caminho === 'string' ? resposta.caminho : null;
      },
      /* O `withRestore: ggb.withoutSnapshots` fiel (`main.cjs:271` →
         `study-backup-host.cjs:42`): o restauro de backup suspende os snapshots. */
      withRestore: (run) => metodosGgbQuadro.withoutSnapshots(run),
      invalidarConnect: (/** @type {string} */ motivo, /** @type {{estacionar?: boolean, silencioso?: boolean}} */ opcoes) => { invalidarConnectTutor?.(motivo || 'restauração de backup', opcoes); escopoLegadoVar = null; },
      cursoAtivoId: cursoAtivoIdBackup,
      cursos: cursosBackup,
      ocupado: () => tradutorTutor.ocupado() || tradutorTutor.compactando() || conversasLivro?.tradutorOcupado() === true ? 'operacao' : (lateral.tradutorOcupado() ? 'lateral' : false),
      ocupadoNaSolta: () => ocupadoNaSolta.perguntar(),
      aoEsperarSolta: (esperando) => { window.dispatchEvent?.(new CustomEvent('desk-restauro-espera', {detail: {esperando}})); },
      idioma: () => idioma,
      registrarLogFiel,
      /* Fiel `main.cjs:270-271` (`mutate:freeMutate`, `persist:()=>persist(true)`):
         backup/share correm sob a guarda de mutação Livre e persistem o estado
         antes da operação (`study-backup-host.cjs:9-10`). */
      mutar: (/** @type {string} */ rotulo, /** @type {() => Promise<any>} */ run) => livreSessoes.comMutacao(rotulo, run),
      persistir: () => persistirMesa(true),
      recarregarAposRestaurar: () => semGravarATela(async () => {
        selecaoTutor = null;
        conversasLivro?.reiniciarPonte();
        await turnoPrincipal.aguardar();
        /* O lateral guarda as conversas em memória e as regravaria por cima das
           restauradas; a janela solta fecha pelo mesmo motivo. */
        if (lateralSoltaViva) await invoke('casca_sidechat_fechar', {}).catch(() => {});
        lateral.retomar();
        turnoPrincipal.reiniciarServico?.();
        /** @type {string | null} */
        let cursoSalvo = null;
        try {
          const lido = await invoke('casca_config');
          if (lido?.estadoJson) {
            const salvo = JSON.parse(lido.estadoJson);
            if (salvo && typeof salvo === 'object') {
              /* O `afterRestore` fiel (`main.cjs:273-279`) roda só
                 `sanitizeState` no estado restaurado, não a limpeza completa
                 de `loadBootState` (`boot-host.mts:113-120`); aqui é o
                 espelho `sanitizarEstadoFiel`, sem `deskLayout`/offsets/
                 `delete mascot,appIcon` e sem base do `estadoSintetico`
                 (a fiel não tem equivalente). */
              estadoEmMemoria = sanitizarEstadoFiel(salvo);
              cursoSalvo = typeof salvo.courseId === 'string' && salvo.courseId
                ? salvo.courseId
                : (typeof salvo.activeCourseId === 'string' ? salvo.activeCourseId : '');
              livreSessoes.restaurar(estadoEmMemoria.free);
            }
          }
        } catch {
          /* estado em memória fica como estava */
        }
        await metodosConfig.carregarConfig(true);
        if (cursoSalvo !== null) {
          /* `target` do `afterRestore` fiel (`main.cjs:277-278`): a matéria
             de `state.courseId` ou a primeira do `live.courses` recém-mesclado
             por `mergeCourses(config, appendLog)`, senão a Livre. */
          const cursos = metodosConfig.cursosAtuais();
          const alvo = cursoSalvo === ID_LIVRE
            ? ID_LIVRE
            : (cursos.find((/** @type {any} */ curso) => curso?.id === cursoSalvo)?.id || cursos[0]?.id || ID_LIVRE);
          estadoEmMemoria.courseId = alvo;
          estadoEmMemoria.activeCourseId = alvo;
          /* `main.cjs:278`: `ggbCache.clear()` limpa só a memória antes de
             aplicar a matéria restaurada; o cache em disco segue legível. */
          ggbCache.clear();
          if (alvo === ID_LIVRE) {
            /* `applyFreeCourse` fiel: `ensureFreeRecord` + `hydrateFreeRecord`
               (incluindo `ggb.resetRestored()`, `free-session-host.cjs:131`). */
            const registro = await livreSessoes.garantirAtivo();
            await aplicarHidratacaoLivre(registro);
          } else {
            /* `applyCourse(target)` fiel (`course-state-host.cjs:148-163`):
               `live.session = resumeSession(saved.session, id)` (`:157`) antes
               do estudo (`sessionStudies[session] || study`, `:158`),
               `ggbCache.read(id) || saved.ggbBase64 || ''` + `remember` (`:159-160`)
               e, no fim, `ggb.resetRestored()` (`:163`). */
            await aplicarCursoDeMateriaFiel(alvo);
          }
        }
        await reiniciarConcessoesLeitor();
        const dados = entregarBibliotecaDoCurso(await dadosMesaCorrente());
        return restaurarPendentesDaMesa(dados);
      }),
      adotarMaterial: async (resultado) => {
        const curso = resultado?.course || {};
        const cursoId = String(resultado?.courseId || curso.id || '');
        /* `main.cjs:281-284` (adopt): id repetido em `live.courses` é recusado
           com `err.course.importExists` antes de qualquer leitura/escrita;
           `adoptPackage` funde as lojas e adota as conversas, e a gravação da
           config é o ÚLTIMO passo (falha reverte lojas e apaga as conversas);
           depois `courseStates[curso] = sanitizeCourseState({sessions, session})`,
           `persist(true)` e `initialData()`. */
        if (cursoId) {
          await metodosConfig.verificarCursoImportado({id: cursoId, name: curso.name, path: curso.path});
        }
        const adotado = await adotarPacote({
          resultado,
          cursoId,
          host: hostAdocaoTauri(invoke),
          idioma: idiomaResolvidoDaCasca(),
          escreverConfiguracao: async () => {
            if (cursoId) await metodosConfig.adotarCursoImportado({id: cursoId, name: curso.name, path: curso.path});
          },
        });
        const sessoes = Array.isArray(adotado?.sessions) ? adotado.sessions : [];
        const estadoCurso = sanitizarEstadoCurso({sessions: sessoes, session: sessoes[0]?.path || ''});
        const lista = Array.isArray(estadoEmMemoria.courses) ? estadoEmMemoria.courses : [];
        estadoEmMemoria = {
          ...estadoEmMemoria,
          courses: cursoId && !lista.some((item) => item?.id === cursoId)
            ? [...lista, {id: cursoId, name: curso.name, path: curso.path}]
            : lista,
          courseStates: {
            ...(estadoEmMemoria.courseStates && typeof estadoEmMemoria.courseStates === 'object' ? estadoEmMemoria.courseStates : {}),
            ...(cursoId ? {[cursoId]: estadoCurso} : {}),
          },
        };
        await gravarEstadoDaMesa().catch(() => {});
        const dados = entregarBibliotecaDoCurso(await dadosMesaCorrente());
        return restaurarPendentesDaMesa(dados);
      },
    });
  }
  return backupCasca.metodos;
}

/** O tique de 60 s do backup automático (`main.cjs:286-289`), armado no boot da janela principal. */
function armarBackupAutomatico() {
  setInterval(() => {
    /* `main.cjs:287` fiel: durante mutação Livre, navegação ou encerramento
       o tique só pula (nem erro, nem log, nem `auto()`). */
    if (livreSessoes.mutacaoAtiva() || livreSessoes.navegacaoAtiva() || fechamentoEmCurso) return;
    /* `main.cjs:288` fiel: o catch pega o que é lançado fora do snapshot
       (a guarda de ocupado), com a frase crua e o filtro. A falha do
       snapshot já é logada dentro do próprio automático. */
    void lerConfigCasca().then(() => {
      backupPreguicoso();
      return backupCasca.auto();
    }).catch((/** @type {unknown} */ erro) => {
      const mensagem = erro instanceof Error ? erro.message : String(erro ?? '');
      if (!/Pare a resposta|Aguarde/.test(mensagem)) registrarLogFiel('backup', 'info', mensagem);
    });
  }, 60000)?.unref?.();
}
for (const nomeBackup of [
  'backupStatus', 'backupList', 'backupPickFolder', 'backupConfig',
  'backupRun', 'backupVerify', 'backupRestorePreview', 'backupRestoreApply',
  'backupRestoreCancel', 'backupActiveCourse',
  'sharePickFile', 'shareExportCourse', 'shareImportPreview',
  'shareImportCourse', 'backupOpenFolder',
]) {
  deskReal[nomeBackup] = async (...args) => {
    await lerConfigCasca();
    return backupPreguicoso()[nomeBackup](...args);
  };
}

/* Prévia do PDF do material (`material-preview`/`material-preview-cancel`
   fiéis, `boot-host.mts:381-388`): o `scopeIsCurrent` é falso durante a
   navegação e quando curso, sessão ou sessão Livre mudam. */
function escopoPreviaMaterial() {
  return {
    courseId: String(estadoEmMemoria.courseId || estadoEmMemoria.activeCourseId || ''),
    session: sessaoB7(),
    freeSessionId: String(estadoEmMemoria.free?.activeId || ''),
  };
}
function escopoPreviaMaterialVigente(/** @type {any} */ escopo) {
  if (fechamentoEmCurso || livreSessoes.navegacaoAtiva()) return false;
  const atual = escopoPreviaMaterial();
  return escopo.courseId === atual.courseId && escopo.session === atual.session && escopo.freeSessionId === atual.freeSessionId;
}
const previaMaterial = criarHostPreviaMaterial({
  renderPdf: async (/** @type {any} */ pedido) => {
    const {bytes, relatorio} = await livreMateriais.gerarRelatorioPdf(pedido);
    /* O relatório da página de impressão fala `model`/`options`
       (material-print.mjs:138-139); os falsos dos testes usam
       `modelo`/`opcoes` — os dois valem. */
    return {
      buffer: bytes,
      sha256: await sha256HexBytes(bytes),
      diagnostics: relatorio.diagnosticos ?? (Array.isArray(relatorio.diagnostics) ? relatorio.diagnostics : []),
      templateHash: typeof relatorio.templateHash === 'string' ? relatorio.templateHash : null,
      model: relatorio.modelo ?? relatorio.model ?? pedido.model,
      options: relatorio.opcoes ?? relatorio.options ?? pedido.options,
      columns: Number(relatorio.columns) || 1,
      columnsAuto: relatorio.columnsAuto === true,
      columnsLabel: typeof relatorio.columnsLabel === 'string' ? relatorio.columnsLabel : '',
      fit: relatorio.fit && typeof relatorio.fit === 'object' ? relatorio.fit : null,
    };
  },
  capturarEscopo: escopoPreviaMaterial,
  escopoVigente: escopoPreviaMaterialVigente,
  modelosConhecidos: MODEL_IDS,
  idioma: () => (String(estadoEmMemoria.uiLanguage || estadoEmMemoria.language || idioma) === 'en' ? 'en' : 'pt-BR'),
  contextName: () => (estadoEmMemoria.courseId === ID_LIVRE ? '' : (cursoAtualB7().name || '')),
});
deskReal.materialPreview = previaMaterial.previa;
deskReal.materialPreviewCancel = previaMaterial.cancelamento;

/* Reabertura 20/12 (D30/fix 473): o produtor de `onTutorMaterial` — o
   `prepareTutorMaterial`/`materialEvent` fiel (`boot-host.mts:389-417`) sobre
   a loja Livre, o estado da matéria, o `checkMaterial` publicado pelo
   renderer (`material-conferir.mjs`) e os ouvintes reais de `desk`. */
const produtorMaterialTutor = criarProdutorTutorMaterial({
  escopoAtual: escopoPreviaMaterial,
  escopoVigente: (/** @type {any} */ escopo) => {
    const atual = escopoPreviaMaterial();
    return escopo.courseId === atual.courseId && escopo.session === atual.session
      && (atual.courseId !== ID_LIVRE || escopo.freeSessionId === atual.freeSessionId);
  },
  comMutacao: (/** @type {() => Promise<any>} */ fn) => livreSessoes.comMutacao('tutor-pdf', fn),
  conferirMaterial: async (/** @type {any} */ pedido) => {
    const conferir = /** @type {any} */ (globalThis).__summaConferirMaterial;
    if (typeof conferir !== 'function') {
      throw new Error('conferir material indisponível: o módulo material-conferir.mjs não carregou');
    }
    return await conferir(pedido);
  },
  ultimoModeloPdf: () => ultimoModeloPdf(),
  resolverModelo: resolveModel,
  normalizarOpcoes: normalizeOptions,
  atualizarWorkspaceLivre: async (/** @type {string} */ freeSessionId, /** @type {any} */ patch) => {
    const registro = livreSessoes.atualizarRascunhoPdf(freeSessionId, patch?.pdfDraft);
    await livreSessoes.persistir();
    return registro;
  },
  payloadWorkspaceLivre: async (/** @type {any} */ registro) => payloadLivreComMateriaisDisponiveis({
    ...payloadWorkspaceLivre(registro),
    quadroOpen: (estadoEmMemoria.quadro && typeof estadoEmMemoria.quadro === 'object'
      && !Array.isArray(estadoEmMemoria.quadro) && estadoEmMemoria.quadro[`free:${registro.id}`]?.open) || '',
  }),
  prepararRascunhoCurso: prepararRascunhoCursoPdf,
  emitirEvento: (/** @type {any} */ escopo, /** @type {any} */ carga) => {
    dispararOuvintes('onTutorMaterial', {
      courseId: escopo.courseId, conversationId: escopo.session, ...carga,
    });
  },
  idioma: () => idiomaTutorAtual(),
  novoId: () => crypto.randomUUID(),
});

/* Qualquer outra propriedade vira stub nomeado — inclusive chamadas feitas
   durante a avaliação dos módulos importados, antes do primeiro await. */
const deskComStub = new Proxy(deskReal, {
  get(alvo, propriedade) {
    if (typeof propriedade === 'symbol') return undefined;
    if (propriedade in alvo) return alvo[propriedade];
    return stubNomeado(String(propriedade));
  },
});

registrarChamada('endereco', `${location.href} tema=${temaParam} temaEstado=${temaEstado}`);
window.desk = deskComStub;
void atualizarZenAoVivoTutor();

/* Título da janela (B.6, fecha a DECISÃO B.2 nº 6): o renderer já monta
   `document.title` como "Summa — <matéria>"; o WKWebView não sincroniza
   com a moldura como o Electron, então observamos e empurramos ao Rust.
   Na janela lateral solta quem manda é a casca dela (abaixo): o título
   da mesa que o renderer sobe ali dentro não pode pintar na principal
   nem atropelar o título do painel (B.11 fatia 16). */
let ultimoTituloCasca = '';
if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined' && document.head) {
  const observadorTitulo = new MutationObserver(() => {
    if (chamadoraEhLateral) return;
    const titulo = document.title;
    if (titulo && titulo !== ultimoTituloCasca) {
      ultimoTituloCasca = titulo;
      void invoke('casca_titulo', {titulo}).catch(() => {});
    }
  });
  observadorTitulo.observe(document.head, {subtree: true, childList: true, characterData: true});
}
window.__deskChamadasBoot = chamadas;
window.__deskOuvintesBoot = ouvintes;
/* B.11 phone (DECISÃO D23): a Foto do celular é real — `phoneStart/
   phoneStop/phoneStatus` chamam os comandos `casca_phone_*` do Rust (o
   servidor HTTP de `src/phone.rs`) e o `phone-event` deles chega ao
   `onPhoneEvent` do renderer. O look (idioma, tema, acento) é lido na
   hora do start e compõe a página servida; e carregar a casca derruba a
   recepção que seguia no ar (o `did-start-loading` fiel), menos na
   lateral, que nunca toca o host. */
const metodosPhone = criarMetodosPhone({
  invoke,
  registrarReal,
  ehLateral: () => chamadoraEhLateral,
  lookAtual: () => ({
    lang: idioma,
    tema: String(estadoEmMemoria.theme ?? 'auto'),
    acento: String(estadoEmMemoria.accent ?? 'subject'),
  }),
});
deskReal.phoneStart = metodosPhone.phoneStart;
deskReal.phoneStop = metodosPhone.phoneStop;
deskReal.phoneStatus = metodosPhone.phoneStatus;
deskReal.phoneSubject = metodosPhone.phoneSubject;
deskReal.onPhoneEvent = registrarOuvinteReal('onPhoneEvent');
escutarEventoTauri('phone-event', (carga) => {
  const foto = carga?.photo;
  const evento = Array.isArray(foto?.bytes)
    ? {...carga, photo: {...foto, bytes: Uint8Array.from(foto.bytes)}}
    : carga;
  dispararOuvintes('onPhoneEvent', evento);
});
metodosPhone.pararNoBoot();
console.info('[casca-b1] shim window.desk instalado (mínimo de boot)');

/* INICIO-HARNESS-PROVA */
/* ----- B.11 fatia 5: sonda de prova do lateral/passividade -----
   Só roda com SUMMA_NATIVO_LADO_PROVA no ambiente (o Rust responde em
   `casca_lado_prova`): clica os botões reais da casca como a pessoa, para a
   prova de GUI e as capturas. A espera da liquidação lê o tradutor, mas
   nenhum envio pula a interface. */
/* FIM-HARNESS-PROVA */
async function esperarSonda(condicao, limiteMs = 30000) {
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    try { if (condicao()) return true; } catch { /* DOM ainda montando */ }
    await new Promise((resolver) => setTimeout(resolver, 200));
  }
  return false;
}

/* INICIO-HARNESS-PROVA */
/** Preenche o campo como a digitação preencheria (textarea ou contenteditable). */
function preencherCampoSonda(campo, texto) {
  campo.focus();
  if ('value' in campo) {
    campo.value = texto;
    campo.dispatchEvent(new Event('input', {bubbles: true}));
    return;
  }
  document.execCommand?.('selectAll', false, undefined);
  document.execCommand?.('insertText', false, texto);
  campo.dispatchEvent(new InputEvent('input', {bubbles: true, data: texto}));
}

/** O botão enviar visível ao redor do campo (a ação é sempre o clique real). */
function botaoEnviarSonda(campo, seletores) {
  for (const seletor of seletores) {
    const botao = document.querySelector(seletor);
    if (botao instanceof HTMLButtonElement && !botao.disabled) return botao;
  }
  const rotulados = [...document.querySelectorAll('button')];
  return rotulados.find((botao) => /^(enviar|send)/i.test(botao.getAttribute('aria-label') || '')) || null;
}

/** Espera o turno começar (poll curto: o fake liquida rápido) e liquidar;
 *  sem isso, `!ocupado()` logo após o clique passa antes de o envio sair. */
async function esperarTurnoSonda(ocupado) {
  const fimBusy = Date.now() + 4000;
  while (Date.now() < fimBusy && !ocupado()) {
    await new Promise((resolver) => setTimeout(resolver, 50));
  }
  await esperarSonda(() => !ocupado(), 30000);
}

/* INICIO-ESTRUTURAL */
/**
 * Despejo estrutural determinístico da página (varredura de paridade):
 * um registro por elemento visível, em ordem de documento, com caminho
 * DOM, texto próprio, atributos de acessibilidade, caixa arredondada e
 * estilos computados relevantes. Autônoma de propósito: a mesma fonte,
 * extraída entre os marcadores, roda na fiel via CDP (ver scripts).
 * Formato compacto (comparador-erro-raio-2, 15/12): o despejo cheio de
 * Configurações passava de 1,1M em base64 no formato de objetos (teto
 * do canal guardado: 400.000) — estilos repetidos vão para a tabela
 * `estilos` (99 únicos em 1496 linhas), tags para `tags`, e cada linha
 * é posicional `[pai, tag, nth, texto, attrs, rect, estilo]`: o
 * caminho se reconstrói pela cadeia de pais, sem repetir os prefixos.
 * Nenhum campo computado se perde (`expandirDespejo` no comparador).
 * @returns {{locale: string, propriedades: string[], estilos: string[][], tags: string[], linhas: Array<Array<unknown>>}}
 */
function despejarEstrutura() {
  const propriedades = [
    'color', 'background-color', 'border-top-color', 'border-top-width',
    'border-top-style', 'font-family', 'font-size', 'font-weight',
    'display', 'visibility', 'opacity', 'appearance',
    'border-top-left-radius', 'border-top-right-radius',
    'border-bottom-left-radius', 'border-bottom-right-radius',
    '::placeholder-color',
  ];
  /**
   * @param {Element} el @returns {string}
   */
  const textoProprio = (el) => {
    let texto = '';
    for (const no of el.childNodes) {
      if (no.nodeType === 3) texto += no.nodeValue || '';
    }
    return texto.replace(/\s+/g, ' ').trim().slice(0, 120);
  };
  /** @type {string[]} */
  const tags = [];
  /** @type {Map<string, number>} */
  const indiceTags = new Map();
  /**
   * @param {string} tag @returns {number}
   */
  const indiceDeTag = (tag) => {
    if (!indiceTags.has(tag)) {
      indiceTags.set(tag, tags.length);
      tags.push(tag);
    }
    return /** @type {number} */ (indiceTags.get(tag));
  };
  /** @type {string[][]} */
  const estilos = [];
  /** @type {Map<string, number>} */
  const indiceEstilos = new Map();
  /**
   * @param {string[]} valores @returns {number}
   */
  const indiceDeEstilo = (valores) => {
    const chave = JSON.stringify(valores);
    if (!indiceEstilos.has(chave)) {
      indiceEstilos.set(chave, estilos.length);
      estilos.push(valores);
    }
    return /** @type {number} */ (indiceEstilos.get(chave));
  };
  /** @type {Array<Array<unknown>>} */
  const linhas = [];
  /** @type {Map<Element, number>} */
  const linhaPorElemento = new Map();
  /** @type {Element[]} */
  const pilha = [document.body];
  while (pilha.length && linhas.length < 4000) {
    const el = /** @type {Element} */ (pilha.pop());
    const computado = getComputedStyle(el);
    const filhos = [...el.children];
    for (let i = filhos.length - 1; i >= 0; i--) pilha.push(filhos[i]);
    if (computado.display === 'none' || computado.visibility === 'hidden' || computado.opacity === '0') continue;
    const caixa = el.getBoundingClientRect();
    if (caixa.width <= 0 || caixa.height <= 0) continue;
    /** @type {Record<string, string>} */
    const atributos = {};
    for (const nome of ['id', 'role', 'aria-label', 'title', 'placeholder', 'alt']) {
      const valor = el.getAttribute(nome);
      if (valor !== null) atributos[nome] = valor;
    }
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      atributos.value = el.value.slice(0, 200);
    }
    const valores = propriedades.map((propriedade) => (
      propriedade === '::placeholder-color'
        ? ('placeholder' in atributos ? getComputedStyle(el, '::placeholder').color : '')
        : computado.getPropertyValue(propriedade)
    ));
    let pai = -1;
    for (let ancestral = el.parentElement; ancestral; ancestral = ancestral.parentElement) {
      const indicePai = linhaPorElemento.get(ancestral);
      if (indicePai !== undefined) { pai = indicePai; break; }
    }
    let nth = 1;
    for (let irmao = el.previousElementSibling; irmao; irmao = irmao.previousElementSibling) {
      if (irmao.tagName === el.tagName) nth += 1;
    }
    linhaPorElemento.set(el, linhas.length);
    linhas.push([
      pai,
      indiceDeTag(el.tagName.toLowerCase()),
      nth,
      textoProprio(el),
      atributos,
      [caixa.x, caixa.y, caixa.width, caixa.height].map((n) => Math.round(n)),
      indiceDeEstilo(valores),
    ]);
  }
  return {locale: navigator.language || '', propriedades, estilos, tags, linhas};
}
/* FIM-ESTRUTURAL */

/* INICIO-MEDICAO-PRE-MONO */
/**
 * Medição do bloco `pre`/código/KaTeX da última resposta da mesa (fatia
 * tutor-pre-mono): fontes carregadas e efetivamente resolvidas
 * (`document.fonts` + métricas em canvas/DOM), `font-size`, `line-height`
 * computado e usado (retângulos fracionários de linha), caixas
 * fracionárias de `pre`/`code` com padding/borda/margem e a métrica dos
 * glifos KaTeX. Autônoma de propósito: o mesmo fonte roda no porte pela
 * sonda e na fiel via CDP (scripts/capturar-153-tutormesa.mjs).
 * @returns {Promise<Record<string, any>>}
 */
async function medirPreMono() {
  const resumo = {};
  if (document.fonts && document.fonts.ready) {
    try { await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 4000))]); } catch { /* segue */ }
  }
  /** @type {Array<{family: string, weight: string, style: string, status: string}>} */
  const listaFontes = [];
  if (document.fonts && document.fonts.forEach) {
    document.fonts.forEach((fonte) => {
      listaFontes.push({family: fonte.family, weight: fonte.weight, style: fonte.style, status: fonte.status});
    });
  }
  const faces = (/** @type {RegExp} */ padrao) => listaFontes.filter((f) => padrao.test(f.family))
    .map((f) => `${f.family}|${f.weight}|${f.style}|${f.status}`);
  const checar = (/** @type {string} */ texto) => {
    try { return document.fonts.check(texto); } catch { return null; }
  };
  resumo.fontes = {
    status: document.fonts ? document.fonts.status : '',
    total: listaFontes.length,
    carregadas: listaFontes.filter((f) => f.status === 'loaded').map((f) => `${f.family}|${f.weight}|${f.style}`),
    plexMono: faces(/plex mono/i),
    interface: faces(/wix madefor/i),
    katex: faces(/katex/i),
    check: {
      plexMono400: checar('400 15px "IBM Plex Mono"'),
      plexMono500: checar('500 15px "IBM Plex Mono"'),
      plexMono600: checar('600 15px "IBM Plex Mono"'),
      interface400: checar('400 15px "Wix Madefor Text"'),
      katexMain: checar('18.15px "KaTeX_Main"'),
      katexMath: checar('italic 18.15px "KaTeX_Math"'),
    },
  };
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const medirCanvas = (/** @type {string} */ fonteCss, /** @type {string} */ texto) => {
    if (!ctx) return null;
    ctx.font = fonteCss;
    const m = ctx.measureText(texto);
    return {largura: m.width, subida: m.actualBoundingBoxAscent, descida: m.actualBoundingBoxDescent};
  };
  /** @type {Record<string, string>} */
  const candidatas = {
    pilhaMono: '400 15px "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, "Cascadia Mono", Consolas, "Liberation Mono", monospace',
    plexMono400: '400 15px "IBM Plex Mono"',
    plexMono500: '500 15px "IBM Plex Mono"',
    plexMono600: '600 15px "IBM Plex Mono"',
    uiMonospace: '400 15px ui-monospace',
    menlo: '400 15px Menlo',
    monoPadrao: '400 15px monospace',
    katexMain: '400 18.15px "KaTeX_Main"',
    katexMath: 'italic 400 18.15px "KaTeX_Math"',
    serif: '400 18.15px serif',
    times: '400 18.15px "Times New Roman"',
  };
  resumo.canvas = {};
  for (const [rotulo, fonteCss] of Object.entries(candidatas)) {
    resumo.canvas[rotulo] = {
      const: medirCanvas(fonteCss, 'const'),
      quadrado: medirCanvas(fonteCss, 'quadrado'),
      quadrado2: medirCanvas(fonteCss, 'quadrado(2)'),
      x: medirCanvas(fonteCss, 'x'),
      lim: medirCanvas(fonteCss, 'lim'),
      f: medirCanvas(fonteCss, 'f'),
      dois: medirCanvas(fonteCss, '2'),
    };
  }
  const caixa = (/** @type {Element|null} */ el) => {
    if (!el) return null;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return {
      rect: [r.x, r.y, r.width, r.height],
      display: cs.display, fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontWeight: cs.fontWeight,
      fontStyle: cs.fontStyle, fontSynthesis: cs.fontSynthesis, lineHeight: cs.lineHeight,
      letterSpacing: cs.letterSpacing, whiteSpace: cs.whiteSpace,
      padding: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft],
      border: [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth],
      margin: [cs.marginTop, cs.marginRight, cs.marginBottom, cs.marginLeft],
      rects: Array.from(el.getClientRects()).map((q) => [q.x, q.y, q.width, q.height]),
    };
  };
  const textoRects = (/** @type {Element|null} */ el) => {
    if (!el) return [];
    /** @type {number[][]} */
    const out = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let no = walker.nextNode(); no; no = walker.nextNode()) {
      if (!no.nodeValue || !no.nodeValue.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(no);
      for (const r of Array.from(range.getClientRects())) out.push([r.x, r.y, r.width, r.height]);
    }
    return out;
  };
  const amostra = document.createElement('div');
  amostra.style.cssText = 'position:fixed;left:-9999px;top:0;visibility:hidden;pointer-events:none;white-space:nowrap;';
  const probes = {
    mono400: 'font-family:var(--font-mono);font-size:15px;font-weight:400;line-height:normal',
    mono500: 'font-family:var(--font-mono);font-size:15px;font-weight:500;line-height:normal',
    mono600: 'font-family:var(--font-mono);font-size:15px;font-weight:600;line-height:normal',
    mono600SemSintese: 'font-family:var(--font-mono);font-size:15px;font-weight:600;font-synthesis:none;line-height:normal',
    mono400lh155: 'font-family:var(--font-mono);font-size:15px;font-weight:400;line-height:1.55',
    katexMain: 'font-family:KaTeX_Main,math,"Times New Roman",serif;font-size:18.15px;line-height:1.2',
  };
  /** @type {Record<string, any>} */
  const medidas = {};
  for (const [rotulo, estilo] of Object.entries(probes)) {
    const span = document.createElement('span');
    span.style.cssText = estilo;
    span.textContent = rotulo.startsWith('katex') ? 'lim' : 'const';
    amostra.appendChild(span);
    (document.body || document.documentElement).appendChild(amostra);
    const r = span.getBoundingClientRect();
    const cs = getComputedStyle(span);
    medidas[rotulo] = {
      rect: [r.x, r.y, r.width, r.height],
      lineHeight: cs.lineHeight, fontSize: cs.fontSize, fontFamily: cs.fontFamily,
      rects: Array.from(span.getClientRects()).map((q) => [q.x, q.y, q.width, q.height]),
    };
    amostra.removeChild(span);
  }
  amostra.remove();
  resumo.sondas = medidas;
  const respostas = Array.from(document.querySelectorAll('#messages .message:not(.user)'));
  const msg = respostas[respostas.length - 1] || null;
  if (!msg) { resumo.erro = 'sem-resposta'; return resumo; }
  const pre = msg.querySelector('pre');
  const codePre = pre ? pre.querySelector('code') : null;
  const codesInline = Array.from(msg.querySelectorAll('code')).filter((c) => !c.closest('pre'));
  const kw = Array.from(msg.querySelectorAll('[data-hl="kw"]'));
  const constSpan = kw.find((s) => s.textContent === 'const') || kw[0] || null;
  const blocos = Array.from(msg.querySelectorAll('h2, p, ul, li, .codeblock, pre, code')).map((no) => ({
    tag: no.tagName.toLowerCase(),
    classe: typeof no.className === 'string' ? no.className : '',
    texto: (no.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 32),
    ...caixa(no),
  }));
  resumo.dom = {
    pre: caixa(pre),
    preTexto: textoRects(codePre || pre),
    codePre: caixa(codePre),
    constSpan: caixa(constSpan),
    constTexto: textoRects(constSpan),
    codeInline: codesInline.map((c) => ({texto: (c.textContent || '').slice(0, 32), ...caixa(c), textoRects: textoRects(c)})),
    blocos,
  };
  const raizes = Array.from(msg.querySelectorAll('.katex'));
  resumo.katex = raizes.map((raiz, indice) => {
    const mathml = raiz.querySelector('.katex-mathml');
    const math = mathml ? mathml.querySelector('math') : null;
    const html = raiz.querySelector('.katex-html');
    const folhas = html ? Array.from(html.querySelectorAll('span')).filter((s) => s.children.length === 0 && (s.textContent || '').trim()) : [];
    const csMath = math ? getComputedStyle(math) : null;
    const csMathml = mathml ? getComputedStyle(mathml) : null;
    return {
      indice,
      texto: (raiz.textContent || '').slice(0, 32),
      ...caixa(raiz),
      fontSizeRaiz: getComputedStyle(raiz).fontSize,
      lineHeightRaiz: getComputedStyle(raiz).lineHeight,
      mathml: mathml ? {...caixa(mathml), clip: csMathml ? csMathml.clip : '', clipPath: csMathml ? csMathml.clipPath : '', position: csMathml ? csMathml.position : '', overflow: csMathml ? csMathml.overflow : ''} : null,
      math: math ? {...caixa(math), display: csMath ? csMath.display : ''} : null,
      html: html ? caixa(html) : null,
      htmlEstrutura: html ? Array.from(html.querySelectorAll('span')).slice(0, 40).map((s) => {
        const r = s.getBoundingClientRect();
        const cs = getComputedStyle(s);
        return {
          classe: String(s.className || ''), rect: [r.x, r.y, r.width, r.height],
          display: cs.display, lineHeight: cs.lineHeight, verticalAlign: cs.verticalAlign,
          fontSize: cs.fontSize, height: cs.height, style: s.getAttribute('style') || '',
        };
      }) : [],
      folhas: folhas.map((s) => {
        const cs = getComputedStyle(s);
        const r = s.getBoundingClientRect();
        return {
          texto: (s.textContent || '').slice(0, 16), classe: String(s.className || ''),
          rect: [r.x, r.y, r.width, r.height],
          fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontWeight: cs.fontWeight, fontStyle: cs.fontStyle, lineHeight: cs.lineHeight,
        };
      }),
    };
  });
  return resumo;
}
/* FIM-MEDICAO-PRE-MONO */

/* INICIO-SONDA-FONTE-POPOVER */
/**
 * Sonda de fonte do popover do QR (fatia phone-sonda-fonte): no estado
 * travado do popover mede `document.fonts.check('400 13px "Wix Madefor Text"')`,
 * o FontFace carregado da fonte efetiva (família, peso, status e src da
 * regra @font-face), os computados do span do rótulo e do pai
 * `.phone-address` e os retângulos (`getClientRects` do span e caixa do
 * pai). Autônoma de propósito: a mesma fonte roda no porte pela sonda
 * `phonesonda` e na fiel via CDP (scripts das sondas do par).
 * @returns {Promise<Record<string, any>>}
 */
async function medirFontePopover() {
  if (document.fonts && document.fonts.ready) {
    try { await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 4000))]); } catch { /* segue */ }
  }
  const pop = document.querySelector('#phone-pop');
  const pai = document.querySelector('#phone-address-row')
    || (pop ? pop.querySelector('.phone-address') : null);
  if (!pai) {
    throw new Error('sonda de fonte: pai .phone-address ausente; esperado #phone-address-row visível no popover');
  }
  const spans = Array.from(pai.querySelectorAll('span'));
  const span = spans.find((el) => (el.textContent || '').trim() === 'Ou digite no navegador do celular:')
    || spans[0] || null;
  if (!span) {
    throw new Error('sonda de fonte: span do rótulo ausente em .phone-address; esperado span com "Ou digite no navegador do celular:"');
  }
  const propriedades = [
    'font-family', 'font-size', 'font-weight', 'line-height',
    'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
    'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
    'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
    'vertical-align', 'display',
  ];
  const computadosDe = (el) => {
    const cs = getComputedStyle(el);
    /** @type {Record<string, string>} */
    const saida = {};
    for (const propriedade of propriedades) saida[propriedade] = cs.getPropertyValue(propriedade);
    return saida;
  };
  const numero = (n) => Math.round(n * 10000) / 10000;
  const retangulo = (r) => [numero(r.x), numero(r.y), numero(r.width), numero(r.height)];
  const inteiro = (r) => [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
  const caixaSpan = span.getBoundingClientRect();
  const rectsSpan = Array.from(span.getClientRects());
  const caixaPai = pai.getBoundingClientRect();
  const limparFamilia = (valor) => String(valor || '').replace(/["']/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const normalizarPeso = (valor) => {
    const peso = String(valor || '400').trim().toLowerCase();
    if (peso === 'normal') return '400';
    if (peso === 'bold') return '700';
    return peso;
  };
  const campoRegra = (regra, nome) => {
    const viaCssom = regra.style && typeof regra.style.getPropertyValue === 'function'
      ? String(regra.style.getPropertyValue(nome) || '').trim() : '';
    if (viaCssom) return viaCssom;
    const trecho = String(regra.cssText || '');
    const achado = new RegExp(`(?:^|[{;\\s])${nome}\\s*:\\s*([^;]+)`, 'i').exec(trecho);
    return achado ? achado[1].trim() : '';
  };
  /** @type {Array<{family: string, weight: string, style: string, src: string}>} */
  const regrasFonte = [];
  /** @type {Set<any>} */
  const folhasVisitadas = new Set();
  const visitarRegras = (regras) => {
    for (const regra of Array.from(regras || [])) {
      const src = campoRegra(regra, 'src');
      const familia = campoRegra(regra, 'font-family');
      if (src && familia) {
        regrasFonte.push({
          family: familia,
          weight: campoRegra(regra, 'font-weight') || '400',
          style: campoRegra(regra, 'font-style') || 'normal',
          src,
        });
      }
      if (regra.cssRules) visitarRegras(regra.cssRules);
      const folhaImportada = regra.styleSheet;
      if (folhaImportada && !folhasVisitadas.has(folhaImportada)) {
        folhasVisitadas.add(folhaImportada);
        try { visitarRegras(folhaImportada.cssRules); } catch { /* folha inacessível */ }
      }
    }
  };
  for (const folha of Array.from(document.styleSheets || [])) {
    if (folhasVisitadas.has(folha)) continue;
    folhasVisitadas.add(folha);
    try { visitarRegras(folha.cssRules); } catch { /* folha inacessível */ }
  }
  /** @type {any[]} */
  const fontesDeclaradas = [];
  if (document.fonts) {
    if (typeof document.fonts.forEach === 'function') {
      document.fonts.forEach((fonte) => fontesDeclaradas.push(fonte));
    } else if (typeof document.fonts[Symbol.iterator] === 'function') {
      for (const fonte of document.fonts) fontesDeclaradas.push(fonte);
    }
  }
  const srcDaFace = (family, weight, style) => {
    const familia = limparFamilia(family);
    const peso = normalizarPeso(weight);
    const estilo = String(style || 'normal').trim().toLowerCase();
    const regra = regrasFonte.find((r) => limparFamilia(r.family) === familia
      && normalizarPeso(r.weight) === peso && String(r.style).trim().toLowerCase() === estilo)
      || regrasFonte.find((r) => limparFamilia(r.family) === familia);
    return regra ? regra.src : null;
  };
  const facesInterface = fontesDeclaradas
    .filter((fonte) => limparFamilia(fonte.family).includes('wix madefor text'))
    .map((fonte) => ({
      family: fonte.family,
      weight: fonte.weight,
      style: fonte.style,
      status: fonte.status,
      src: srcDaFace(fonte.family, fonte.weight, fonte.style),
    }));
  const csSpan = getComputedStyle(span);
  const familiaEfetiva = limparFamilia(String(csSpan.getPropertyValue('font-family') || '').split(',')[0]);
  const pesoEfetivo = normalizarPeso(csSpan.getPropertyValue('font-weight'));
  const estiloEfetivo = String(csSpan.getPropertyValue('font-style') || 'normal').trim().toLowerCase();
  const faceEfetiva = facesInterface.find((face) => limparFamilia(face.family) === familiaEfetiva
    && normalizarPeso(face.weight) === pesoEfetivo && String(face.style).trim().toLowerCase() === estiloEfetivo)
    || facesInterface.find((face) => limparFamilia(face.family) === familiaEfetiva)
    || null;
  const consulta = '400 13px "Wix Madefor Text"';
  let check = null;
  try { check = document.fonts ? document.fonts.check(consulta) : null; } catch { check = null; }
  return {
    locale: typeof navigator !== 'undefined' ? navigator.language || '' : '',
    texto: (span.textContent || '').trim(),
    fontes: {
      status: document.fonts ? document.fonts.status : '',
      consulta,
      check,
      efetiva: faceEfetiva,
      facesInterface,
      regrasFonte,
      totalDeclaradas: fontesDeclaradas.length,
    },
    span: {
      caixa: retangulo(caixaSpan),
      caixaArredondada: inteiro(caixaSpan),
      rects: rectsSpan.map(retangulo),
      rectsArredondados: rectsSpan.map(inteiro),
      computados: computadosDe(span),
    },
    pai: {
      caixa: retangulo(caixaPai),
      caixaArredondada: inteiro(caixaPai),
      computados: computadosDe(pai),
    },
  };
}
/* FIM-SONDA-FONTE-POPOVER */

/**
 * Sonda da varredura: espera a tela dos gestos do harness montar por
 * inteira (DOM quieto por 2,5 s, mínimo de 10 s de boot — menos que
 * isso o fundo ainda monta atrás de diálogos) e despeja a estrutura.
 * Com o tutor real, o connect demora (serve + catálogo de rede) e o
 * DOM fica quieto no estado "Chamando o tutor" por mais de 2,5 s: sem
 * esperar esse texto sair, o despejo sai no estado conectando
 * (opencode-paridade-estrutural, medido no porte-claro-chip). O mesmo
 * vale para gestos tardios do harness (diálogo/popover abertos depois
 * do quieto): quem semeia `sondaSinal: "aguardando"` na loja de
 * sessões ganha a espera até o harness gravar "pronto" com o estado
 * travado confirmado; sem o campo, o comportamento antigo vale.
 * @returns {Promise<void>}
 */
/** Travamento de prova (tutor-real-tela-inteira): rola os contêineres
 *  de conversa ao fundo antes do despejo das sondas combinadas. O
 *  rolamento automático pousa em frações diferentes por motor
 *  (Chromium fracionário, WebKit inteiro) e desloca a subárvore rolada
 *  inteira por ~2 px sem mudar tamanho nenhum (medido na lateral).
 *  @param {string[]} seletores */
function rolarConversasAoFundo(seletores) {
  for (const seletor of seletores) {
    const el = document.querySelector(seletor);
    if (el) el.scrollTop = el.scrollHeight;
  }
}

async function sondarProvaEstrutura() {
  registrarReal('estrutura', `inicio locale=${navigator.language}`);
  await esperarQuiescenciaSonda();
  await despejarEGravarEstrutura();
}

/** Espera a página assentar (10 s mínimos + 2,5 s sem mutação, teto
 *  de 90 s) antes do despejo — o mesmo repouso da sonda `estrutura`
 *  original, agora compartilhado com os modos combinados. */
async function esperarQuiescenciaSonda() {
  const inicio = Date.now();
  let ultimaMutacao = Date.now();
  const observador = new MutationObserver(() => { ultimaMutacao = Date.now(); });
  observador.observe(document.body, {childList: true, subtree: true, attributes: true, characterData: true});
  /* O sinal mora na loja de sessões (arquivo da lista fechada do
     Rust; um nome novo de arquivo é recusado e o sinal morria). */
  /**
   * Lê o campo de sinal da loja; ausente/ilegível vale o antigo.
   * @returns {Promise<boolean>} true quando o harness liberou
   */
  const lerSinalPronto = async () => {
    try {
      const textoLoja = await invoke('casca_estudo_ler', {nome: 'tutor-sessoes.json'});
      if (typeof textoLoja !== 'string') return true;
      const loja = JSON.parse(textoLoja);
      return loja?.sondaSinal !== 'aguardando';
    } catch { return true; }
  };
  let sinalPronto = await lerSinalPronto();
  registrarReal('estrutura', `sinalPronto=${sinalPronto}`);
  let ultimoPollSinal = 0;
  while (Date.now() - inicio < 240000) {
    if (!sinalPronto && Date.now() - ultimoPollSinal >= 1000) {
      ultimoPollSinal = Date.now();
      sinalPronto = await lerSinalPronto();
    }
    const chamando = document.body?.innerText?.includes('Chamando o tutor') ?? false;
    if (Date.now() - inicio >= 10000 && Date.now() - ultimaMutacao >= 2500 && !chamando && sinalPronto) break;
    await new Promise((resolver) => setTimeout(resolver, 250));
  }
  observador.disconnect();
}

/** Despeja a estrutura e grava no runtime isolado (helper único da
 *  sonda `estrutura` e dos modos combinados `ladoestrutura` /
 *  `mesaestrutura` da fatia tutor-real-tela-inteira). */
async function despejarEGravarEstrutura() {
  const despejo = despejarEstrutura();
  registrarReal('estrutura', `locale=${despejo.locale} linhas=${despejo.linhas.length}`);
  /* Canal principal: uma gravação só via construções guardadas
     (arquivo no runtime isolado). O desk.log rotaciona no meio de
     despejos grandes e perde o começo — os pedaços base64 abaixo são
     só a reserva quando essa gravação recusa (ex.: teto de tamanho). */
  try {
    const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(despejo))));
    await invoke('casca_ggb_guardados_gravar', {
      chave: 'sonda-estrutura',
      itens: [{origin: 'student', b64, at: Date.now()}],
    });
    registrarReal('estrutura', `gravado b64=${b64.length}`);
  } catch (erro) {
    registrarReal('estrutura', `gravar FALHOU ${String(erro).slice(0, 80)}`);
    /* Reserva em fluxo único (15/12): o despejo compacto inteiro em
       pedaços do índice 0 — o formato por linha perdeu a cabeça na
       rotação do desk.log e não carrega as tabelas do compacto. */
    const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(despejo))));
    for (let pedaco = 0; pedaco * 140 < b64.length; pedaco += 1) {
      registrarReal('estruturaB64', `0:${pedaco}:${b64.slice(pedaco * 140, pedaco * 140 + 140)}`);
    }
  }
  registrarReal('estrutura', 'fim');
}

/* Rolagem do popover de modelos (fatia opencode-popover-rolagem): o
 * harness trava o popover aberto e libera o sinal `sondaSinal=pronto`;
 * a lista é rolada para as mesmas posições da fiel (topo, 1200, 2400,
 * 3600 e fim), cada uma despejada no formato estrutural e liberada
 * para a foto pelo kept `sonda-rolagem-ok-<pos>` (mesmo canal das
 * guardadas). Métricas (scrollTop/scrollHeight/clientHeight/foco) vão
 * no item 1 do kept e em linha curta do desk.log. */
const POSICOES_ROLAGEM = [
  ['topo', 0],
  ['y1200', 1200],
  ['y2400', 2400],
  ['y3600', 3600],
  ['fim', -1],
];

/** @param {string} pos @param {number} timeoutMs */
async function esperarAckRolagem(pos, timeoutMs = 90000) {
  const limite = Date.now() + timeoutMs;
  while (Date.now() < limite) {
    try {
      const lidos = await invoke('casca_ggb_guardados_ler', {chave: `sonda-rolagem-ok-${pos}`});
      if (Array.isArray(lidos) && lidos.length > 0) return true;
    } catch { /* costura ainda subindo */ }
    await new Promise((resolver) => setTimeout(resolver, 250));
  }
  return false;
}

async function sondarProvaRolagem() {
  registrarReal('modelosRolagem', 'inicio');
  await esperarQuiescenciaSonda();
  const temLista = await esperarSonda(() => {
    const el = document.querySelector('#model-pop .model-list');
    return !!el && el.querySelectorAll('.model-row[data-row]').length > 0;
  }, 30000);
  if (!temLista) {
    registrarReal('modelosRolagem', 'erro=sem-lista');
    return;
  }
  for (const [pos, alvo] of POSICOES_ROLAGEM) {
    const el = document.querySelector('#model-pop .model-list');
    if (!(el instanceof HTMLElement)) {
      registrarReal('modelosRolagem', `pos=${pos} erro=sem-lista`);
      return;
    }
    if (alvo < 0) {
      let shAnterior = -1;
      for (let passo = 0; passo < 8; passo++) {
        el.scrollTop = el.scrollHeight;
        await new Promise((resolver) => setTimeout(resolver, 700));
        if (el.scrollHeight === shAnterior && el.scrollTop + el.clientHeight >= el.scrollHeight - 0.5) break;
        shAnterior = el.scrollHeight;
      }
      await new Promise((resolver) => setTimeout(resolver, 300));
    } else {
      el.scrollTop = alvo;
      await new Promise((resolver) => setTimeout(resolver, 800));
    }
    const busca = document.querySelector('#model-pop .model-search');
    const ativo = document.activeElement;
    const foco = ativo instanceof HTMLElement
      ? `${ativo.tagName.toLowerCase()}${ativo.id ? `#${ativo.id}` : ''}`
      : '-';
    const focoVisivel = ativo instanceof Element && ativo.matches(':focus-visible') ? 1 : 0;
    const caixa = el.getBoundingClientRect();
    const linhas = [...el.querySelectorAll('.model-row')];
    const visiveis = linhas.filter((linha) => {
      const r = linha.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.left < caixa.right && r.right > caixa.left
        && r.top < caixa.bottom && r.bottom > caixa.top;
    }).length;
    const metricas = {
      posicao: pos, alvo, scrollTop: Math.round(el.scrollTop * 100) / 100,
      scrollHeight: el.scrollHeight, clientHeight: el.clientHeight,
      maxScrollTop: el.scrollHeight - el.clientHeight,
      listRect: [caixa.x, caixa.y, caixa.width, caixa.height].map((n) => Math.round(n)),
      linhas: linhas.length, visiveis,
      buscaFocada: busca instanceof Element && document.activeElement === busca,
      foco, focoVisivel,
    };
    metricas.textoLinhas = medirTextoLinhasModelos(document);
    registrarReal('modelosRolagem',
      `pos=${pos} st=${metricas.scrollTop} sh=${metricas.scrollHeight} ch=${metricas.clientHeight} max=${metricas.maxScrollTop} linhas=${metricas.linhas} vis=${metricas.visiveis} foco=${foco} fv=${focoVisivel} texto=${metricas.textoLinhas.linhas.length}`);
    const despejo = despejarEstrutura();
    const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(despejo))));
    const metricasB64 = btoa(unescape(encodeURIComponent(JSON.stringify(metricas))));
    try {
      await invoke('casca_ggb_guardados_gravar', {
        chave: `sonda-rolagem-${pos}`,
        itens: [
          {origin: 'student', b64, at: Date.now()},
          {origin: 'student', b64: metricasB64, at: Date.now()},
        ],
      });
    } catch (erro) {
      registrarReal('modelosRolagem', `pos=${pos} gravar=FALHOU ${String(erro).slice(0, 60)}`);
    }
    const ack = await esperarAckRolagem(pos);
    registrarReal('modelosRolagem', `pos=${pos} ack=${ack ? 1 : 0}`);
  }
  try {
    await invoke('casca_ggb_guardados_gravar', {
      chave: 'sonda-rolagem-fim',
      itens: [{origin: 'student', b64: 'eA==', at: Date.now()}],
    });
  } catch { /* sem marcador de fim: o harness ainda lê os kepts das posições */ }
  registrarReal('modelosRolagem', 'fim');
}

/** Fatos do rodapé da última resposta da mesa, lidos do DOM vivo: o
 *  despejo estrutural filtra opacity:0, e hora/copiar nascem
 *  invisíveis até hover/foco — sem esta sonda, "ausente no despejo"
 *  não distingue nó escondido de nó inexistente. Linhas curtas de
 *  chave=valor (o registrarReal trunca em 160 chars).
 *  @param {string} rotulo */
function registrarFatosRodapeMesa(rotulo) {
  const respostas = [...document.querySelectorAll('#messages .message:not(.user)')];
  const ultima = respostas.at(-1) || null;
  const hora = ultima?.querySelector('.message-time') || null;
  const copiar = ultima?.querySelector('.msg-copy') || null;
  const bolha = document.querySelector('#messages .message.user');
  const caixa = bolha?.getBoundingClientRect();
  const lista = document.querySelector('#messages');
  const tempo = Number(ultima?._time) || 0;
  registrarReal('sondaMesaCorrecaoFatos',
    `rotulo=${rotulo} horaExiste=${hora ? 1 : 0} horaTexto=${hora?.textContent || '-'} copiarExiste=${copiar ? 1 : 0} copiarAria=${copiar?.getAttribute('aria-label') || '-'}`);
  registrarReal('sondaMesaCorrecaoFatos',
    `rotulo=${rotulo} guardarExiste=${ultima?.querySelector('.msg-review') ? 1 : 0} latest=${ultima?.hasAttribute('data-latest-answer') ? 1 : 0} tempo=${tempo}`);
  registrarReal('sondaMesaCorrecaoFatos',
    `rotulo=${rotulo} horaOp=${hora ? getComputedStyle(hora).opacity : '-'} copiarOp=${copiar ? getComputedStyle(copiar).opacity : '-'} bolhaH=${caixa ? Math.round(caixa.height) : -1}`);
  registrarReal('sondaMesaCorrecaoFatos',
    `rotulo=${rotulo} scrollTop=${lista ? Math.round(lista.scrollTop) : -1} scrollHeight=${lista?.scrollHeight ?? -1} clientH=${lista?.clientHeight ?? -1}`);
}

/** Um turno da conversa principal pelo campo e pelo botão reais,
 *  como a pessoa digitaria (`#composer-field` é o campo principal;
 *  `.composer-field` pegaria também o do lateral). */
async function sondarTurnoMesaCorrecao() {
  registrarReal('sondaMesaCorrecao', 'inicio turno');
  await esperarSonda(() => sessaoAtualVar.path !== DESCRITOR_TUTOR, 20000);
  const campo = await esperarSonda(() => document.querySelector('#composer-field'))
    ? document.querySelector('#composer-field') : null;
  if (!campo) { registrarChamada('sondaMesaCorrecao', 'composer principal não apareceu'); return false; }
  for (let tentativa = 0; tentativa < 3 && !tradutorTutor.ocupado(); tentativa += 1) {
    preencherCampoSonda(campo, 'o que é limite?');
    await new Promise((resolver) => setTimeout(resolver, 300));
    const enviar = botaoEnviarSonda(campo, ['#send', '.composer-send', 'button.primary']);
    if (enviar) enviar.click();
    else campo.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true, cancelable: true}));
    const ocupou = await esperarSonda(() => tradutorTutor.ocupado(), 4000);
    /* Turno rápido pode liquidar sem a sonda ver o ocupado; o campo
       esvaziado pelo envio prova que a vez saiu. */
    const textoCampo = 'value' in campo
      ? String(/** @type {HTMLTextAreaElement} */ (campo).value || '')
      : String(campo.textContent || '');
    if (!ocupou && textoCampo.includes('o que é limite?')) {
      registrarReal('sondaMesaCorrecao', `tentativa ${tentativa + 1} sem ocupar`);
      continue;
    }
    break;
  }
  await esperarTurnoSonda(() => tradutorTutor.ocupado());
  await new Promise((resolver) => setTimeout(resolver, 600));
  registrarReal('sondaMesaCorrecao', 'turno liquidado');
  return true;
}

/** Clique de prova no botão copiar da última resposta: o estado
 *  pós-clique (classe/texto do botão) sai no log; o texto no
 *  clipboard é lido pelo harness com `pbpaste` enquanto o app vive. */
async function sondarCliqueCopiarMesa() {
  const respostas = [...document.querySelectorAll('#messages .message:not(.user)')];
  const copiar = respostas.at(-1)?.querySelector('.msg-copy') || null;
  if (!copiar) {
    registrarReal('sondaMesaCorrecaoCopia', 'copiarClicado=0 motivo=sem-botao');
    return;
  }
  copiar.click();
  await new Promise((resolver) => setTimeout(resolver, 500));
  registrarReal('sondaMesaCorrecaoCopia',
    `copiarClicado=1 botaoClasse=${copiar.className} botaoTexto=${copiar.textContent.trim() || '-'}`);
}

/** Travamento determinístico da mesa (fatia tutor-mesa-correcao), o
 *  mesmo gesto nos dois motores:
 *  1. a bolha do usuário volta à vista e renderiza como não-última —
 *     o WebKit mediu 160 px (fallback do `contain-intrinsic-size:auto
 *     160px`, tutor-chat.css:155) quando ela saiu da vista antes de
 *     renderizar nesse papel; 160−68=92 era o desvio medido;
 *  2. as conversas voltam ao fundo (rolagem travada, como antes);
 *  3. o mouse real estaciona sobre a resposta (hover) — `:hover`
 *     revela hora e copiar (opacity:0 sem hover/foco nos dois
 *     motores) e o despejo os enxerga dos dois lados. O harness
 *     posta o `moveabs` do gestos.swift ao ler o marco
 *     `hover-pronto` e grava a sentinela `sonda-mesa-hover` no
 *     runtime; o `focus()` programático NÃO revela no WKWebView
 *     (medido: opacity seguiu 0 com foco=1), por isso o gesto é o
 *     mouse, como o da pessoa. Sem sentinela em 60 s, segue sem
 *     hover e os fatos `travado` mostram opacity:0 — falha visível,
 *     nunca mascara. */
async function travarBolhaEHoverMesa() {
  const bolha = document.querySelector('#messages .message.user');
  bolha?.scrollIntoView({block: 'start'});
  await new Promise((resolver) => setTimeout(resolver, 800));
  registrarFatosRodapeMesa('bolhaNaVista');
  rolarConversasAoFundo(['#messages']);
  await new Promise((resolver) => setTimeout(resolver, 300));
  registrarReal('sondaMesaCorrecao', 'hover-pronto');
  let sinal = false;
  for (let tentativa = 0; tentativa < 120 && !sinal; tentativa += 1) {
    try {
      const lidos = await invoke('casca_ggb_guardados_ler', {chave: 'sonda-mesa-hover'});
      sinal = Array.isArray(lidos) && lidos.length > 0;
    } catch { /* runtime ainda montando */ }
    if (!sinal) await new Promise((resolver) => setTimeout(resolver, 500));
  }
  await new Promise((resolver) => setTimeout(resolver, 450));
  registrarReal('sondaMesaCorrecao', `travado hover=${sinal ? 1 : 0}`);
}

/** Mede a largura útil de #messages no estado SEM transbordo (antes de o
 *  turno encher a conversa) e grava em ggb-kept para o harness do porte
 *  comparar com a fiel 1.5.3 no mesmo run (condição 1 da Opção A no Linux):
 *  sem transbordo o shim não reserva os 10px e a largura tem de bater com a
 *  fiel sem a reserva. Só roda dentro do modo de prova `mesacorrecao`
 *  (SUMMA_NATIVO_LADO_PROVA), nunca no boot normal. */
async function gravarLarguraMensagensSemRolagem() {
  try {
    await esperarSonda(() => sessaoAtualVar.path !== DESCRITOR_TUTOR
      && document.querySelector('#messages') && document.querySelector('#composer-field'), 20000);
    await new Promise((resolver) => setTimeout(resolver, 600));
    const medida = medirLarguraMensagensSemRolagem(document, '#messages');
    const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(medida))));
    await invoke('casca_ggb_guardados_gravar', {
      chave: 'sonda-mensagens-sem-rolagem',
      itens: [{origin: 'student', b64, at: Date.now()}],
    });
    registrarReal('sondaMesaCorrecao',
      `sem-rolagem transborda=${medida.transborda ? 1 : 0} sh=${medida.scrollHeight} ch=${medida.clientHeight} cw=${medida.clientWidth} pr=${medida.paddingRight} inline=${medida.inlinePaddingRight || '-'} util=${medida.larguraUtil} filhos=${medida.filhos}`);
  } catch (erro) {
    registrarReal('sondaMesaCorrecao', `sem-rolagem falhou ${String(erro).slice(0, 120)}`);
  }
}

/** Mesa do tutor (fatia tutor-mesa-correcao): turno real + fatos do
 *  rodapé + despejo na mesma execução, e o clique de copiar depois
 *  do despejo (o estado "Copiado" não contamina o par estrutural). */
async function sondarProvaMesaCorrecao() {
  registrarReal('sondaMesaCorrecao', 'inicio');
  await gravarLarguraMensagensSemRolagem();
  if (!await sondarTurnoMesaCorrecao()) return;
  registrarFatosRodapeMesa('aposTurno');
  await esperarQuiescenciaSonda();
  await travarBolhaEHoverMesa();
  registrarFatosRodapeMesa('travado');
  await despejarEGravarEstrutura();
  await gravarMetricasPreMono();
  await sondarCliqueCopiarMesa();
  registrarReal('sondaMesaCorrecao', 'fimCopia');
}

/** Mede o bloco pre/código/KaTeX da última resposta (fatia tutor-pre-mono)
 *  no mesmo estado do despejo e grava em ggb-kept para o harness decodificar. */
async function gravarMetricasPreMono() {
  try {
    const metricas = await medirPreMono();
    const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(metricas))));
    await invoke('casca_ggb_guardados_gravar', {
      chave: 'sonda-pre-mono',
      itens: [{origin: 'student', b64, at: Date.now()}],
    });
    registrarReal('medicaoPreMono', `gravado b64=${b64.length}`);
  } catch (erro) {
    registrarReal('medicaoPreMono', `falhou ${String(erro).slice(0, 120)}`);
  }
}

/* Tela inteira do tutor (tutor-real-tela-inteira): um turno da conversa
   principal pelo campo e pelo botão reais, como a pessoa digitaria.
   O campo principal tem id próprio (`#composer-field`); a classe
   `.composer-field` pegaria o do lateral (medido na passividade).
   Usada pelo modo `mesaestrutura`, que despeja na mesma execução. */
async function sondarProvaMesaUma() {
  registrarReal('sondaMesa', 'inicio');
  await esperarSonda(() => sessaoAtualVar.path !== DESCRITOR_TUTOR, 20000);
  const campo = await esperarSonda(() => document.querySelector('#composer-field'))
    ? document.querySelector('#composer-field') : null;
  if (!campo) { registrarChamada('sondaMesa', 'composer principal não apareceu'); return; }
  for (let tentativa = 0; tentativa < 3 && !tradutorTutor.ocupado(); tentativa += 1) {
    preencherCampoSonda(campo, 'o que é limite?');
    await new Promise((resolver) => setTimeout(resolver, 300));
    const enviar = botaoEnviarSonda(campo, ['#send', '.composer-send', 'button.primary']);
    if (enviar) enviar.click();
    else campo.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true, cancelable: true}));
    const ocupou = await esperarSonda(() => tradutorTutor.ocupado(), 4000);
    /* Turno rápido pode liquidar sem a sonda ver o ocupado; o campo
       esvaziado pelo envio prova que a vez saiu (mesmo caso do lateral). */
    const textoMesa = 'value' in campo
      ? String(/** @type {HTMLTextAreaElement} */ (campo).value || '')
      : String(campo.textContent || '');
    const consumiu = !textoMesa.includes('o que é limite?');
    if (!ocupou && !consumiu) {
      registrarReal('sondaMesa', `tentativa ${tentativa + 1} sem ocupar`);
      continue;
    }
    break;
  }
  await esperarTurnoSonda(() => tradutorTutor.ocupado());
  await new Promise((resolver) => setTimeout(resolver, 600));
  registrarReal('sondaMesa', 'turno liquidado');
}

async function sondarProvaLateral(modo) {
  registrarReal('sondaLado', `modo=${modo}`);
  /* A sonda clica na largada do boot, quando a sessão principal ainda é o
     descritor inicial da B.3; abrir o lateral nesse instante o escopa na
     sessão errada (o connect a troca em seguida). Esperar a sessão estável,
     como um usuário que abre o painel depois que a mesa carregou. */
  await esperarSonda(() => sessaoAtualVar.path !== DESCRITOR_TUTOR, 20000);
  if (modo === 'ggb') {
    /* B.11 fatia 14: prova do atalho ⌘⇧G e do item de menu Conferir
       GeoGebra no WKWebView real. A sonda abre a aba com clique real e
       espera os objetos dos comandos de prova; o gesto em si (tecla e
       menu) é externo, como a pessoa faria — o script de prova lê os
       marcos `sondaGgb14 pronta/atalho-ok/pronta-menu/menu-ok` no log.
       A imagem conferida é a da bolha do usuário (o `ggbShot` do
       renderer fiel), medida aqui por pixels: desenha a miniatura num
       canvas e conta os não-brancos. */
    const aba = await esperarSonda(() => document.querySelector('.ggb-tab'))
      ? document.querySelector('.ggb-tab') : null;
    if (!aba) { registrarChamada('sondaGgb14', 'aba GeoGebra não apareceu'); return; }
    aba.click();
    const nomesDoQuadro = async () => {
      try {
        /* O resumo do tutor (`geogebra` state) é a leitura real dos
           objetos; disparar o `onGgbOpen` com a aba já aberta é inócuo. */
        const resumo = await metodosGgbQuadro.ggbTutorState();
        return String(resumo?.state?.objects || '').split('\n').map((linha) => linha.split(/: | = /)[0]).filter(Boolean);
      } catch { return []; }
    };
    let nomes = [];
    /* A Suíte devolve "A,B,f" num nome só (o split fiel por quebra de
       linha, defeito herdado): tokenizar por vírgula/espaço ao conferir. */
    const temObjeto = (/** @type {string} */ alvo) =>
      nomes.some((nome) => nome.split(/[,\s]+/).includes(alvo));
    const fimObjetos = Date.now() + 60000;
    const urlQuadro = () => document.querySelector('iframe')?.getAttribute('src') || '<sem iframe>';
    while (Date.now() < fimObjetos) {
      nomes = await nomesDoQuadro();
      if (temObjeto('A') && temObjeto('f')) break;
      await new Promise((resolver) => setTimeout(resolver, 500));
    }
    registrarReal('sondaGgb14',
      `pronta-atalho objetos=${nomes.join(',') || '<nenhum>'} url=${urlQuadro()}`);
    if (!temObjeto('f')) {
      registrarReal('sondaGgb14', 'quadro sem a reta de prova; gesto não disparado');
      return;
    }
    const bolhasComImagem = () => [...document.querySelectorAll('#messages .message.user img')]
      .filter((img) => String(img.src || '').startsWith('data:image/'));
    const medirBolha = async (indice) => {
      const img = bolhasComImagem()[indice];
      if (!img) return 'bolha ausente';
      try { await img.decode(); } catch { /* a miniatura pode já estar decodificada */ }
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const contexto = canvas.getContext('2d');
      if (!contexto) return `natural=${img.naturalWidth}x${img.naturalHeight} sem contexto 2d`;
      contexto.drawImage(img, 0, 0, 64, 64);
      const dados = contexto.getImageData(0, 0, 64, 64).data;
      let naoBrancos = 0;
      for (let i = 0; i < dados.length; i += 4) {
        if (dados[i] < 245 || dados[i + 1] < 245 || dados[i + 2] < 245) naoBrancos += 1;
      }
      return `natural=${img.naturalWidth}x${img.naturalHeight} bytes=${img.src.length} naoBrancos64=${naoBrancos}/4096`;
    };
    /* Fatia 14B (só prova): grava o PNG da bolha (o data URL do
       ggbShot) no runtime isolado via o comando real das construções
       guardadas, para o roteiro salvar o arquivo e comparar com o
       export da 1.5.3. Sem isso a sonda só media o tamanho. */
    const salvarPngDaBolhaSonda = async (indice, rotulo) => {
      const img = bolhasComImagem()[indice];
      if (!img || !String(img.src || '').startsWith('data:image/png;base64,')) {
        registrarReal('sondaGgb14', `png-sonda ${rotulo} sem dataUrl na bolha ${indice}`);
        return;
      }
      const b64 = String(img.src).slice('data:image/png;base64,'.length);
      try {
        await invoke('casca_ggb_guardados_gravar', {
          chave: `sonda-b11f14b-${rotulo}`,
          itens: [{origin: 'student', b64, at: Date.now()}],
        });
        registrarReal('sondaGgb14', `png-sonda ${rotulo} gravado b64=${b64.length}`);
      } catch (erro) {
        registrarReal('sondaGgb14', `png-sonda ${rotulo} FALHOU ${String(erro).slice(0, 80)}`);
      }
    };
    const umaBolha = await esperarSonda(() => bolhasComImagem().length >= 1, 30000);
    registrarReal('sondaGgb14', umaBolha
      ? `atalho-ok ${await medirBolha(0)}`
      : 'atalho NÃO gerou bolha com a captura do GeoGebra');
    if (umaBolha) await salvarPngDaBolhaSonda(0, 'atalho');
    if (!umaBolha) return;
    /* O segundo gesto só vale com o turno liquidado: `conferirGeogebra`
       devolve em silêncio enquanto o tutor está ocupado (o render fiel). */
    await esperarTurnoSonda(() => tradutorTutor.ocupado());
    await new Promise((resolver) => setTimeout(resolver, 500));
    registrarReal('sondaGgb14', 'pronta-menu');
    const duasBolhas = await esperarSonda(() => bolhasComImagem().length >= 2, 30000);
    registrarReal('sondaGgb14', duasBolhas
      ? `menu-ok ${await medirBolha(1)}`
      : 'item de menu NÃO gerou a segunda bolha com a captura');
    if (duasBolhas) await salvarPngDaBolhaSonda(1, 'menu');
    registrarReal('sondaGgb14', 'fim');
    return;
  }
  if (modo === 'leitor') {
    /* B.11 fatia 15: prova dos gestos do LEITOR no WKWebView real. A sonda
       só lê o DOM e publica marcos + retângulos (centro em px CSS da
       janela); os gestos — ⌘=/⌃=, Ctrl+roda, cliques no menu Mais opções,
       no item do sumário e no de girar — são externos (CGEvent), como a
       pessoa faria. Marcos: pronta, zoom-tecla-ok, zoom-tecla-volta-ok,
       zoom-roda-ok, zoom-roda-volta-ok, menu-rects, escura-ok,
       escura-volta-ok, menu-rects2, sumario-rects, sumario-ok,
       menu-rects3, girar-ok, fim. */
    const painelLeitor = () => document.querySelector('.pdf-panel');
    const centroDe = (/** @type {Element|null} */ el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0
        ? {x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), w: Math.round(r.width), h: Math.round(r.height)}
        : null;
    };
    const zoomDe = () => painelLeitor()?.querySelector('.zoom-label')?.textContent?.trim() ?? '';
    const paginaDe = () => String(parseInt(painelLeitor()?.querySelector('.pager')?.textContent ?? '', 10) || '');
    const menuAberto = () => {
      const pop = painelLeitor()?.querySelector('.pdf-more-pop');
      return !!pop && !pop.hidden;
    };
    /* O registrarReal corta o detalhe em 160 chars: payloads JSON vão
       fatiados em pedaços de 100 (`rótulo n/total pedaço`) e o script de
       prova remonta antes do parse. */
    const publicarPayload = (rotulo, objeto) => {
      const texto = JSON.stringify(objeto);
      const total = Math.ceil(texto.length / 100);
      for (let i = 0; i < total; i += 1) {
        registrarReal('sondaLeitor15', `${rotulo} ${i + 1}/${total} ${texto.slice(i * 100, (i + 1) * 100)}`);
      }
    };
    const retangulosDoMenu = (rotulo) => {
      const painel = painelLeitor();
      publicarPayload(rotulo, {
        innerW: window.innerWidth, innerH: window.innerHeight,
        viewport: centroDe(painel?.querySelector('.pdf-viewport') ?? null),
        more: centroDe(painel?.querySelector('.more') ?? null),
        invert: centroDe(painel?.querySelector('.pdf-more-pop .invert') ?? null),
        nav: centroDe(painel?.querySelector('.pager') ?? null),
        rotate: centroDe(painel?.querySelector('.pdf-more-pop .rotate') ?? null),
      });
      const noPontoItem = (/** @type {string} */ sel) => {
        const c = centroDe(painel?.querySelector(sel) ?? null);
        if (!c) return '';
        const el = document.elementFromPoint(c.x, c.y);
        return el ? `${el.tagName}.${String(el.className || '').slice(0, 30)}` : '';
      };
      registrarReal('sondaLeitor15',
        `alvos-menu invert=${noPontoItem('.pdf-more-pop .invert')} nav=${noPontoItem('.pager')} rotate=${noPontoItem('.pdf-more-pop .rotate')}`);
    };
    const pronta = await esperarSonda(
      () => document.querySelector('.pdf-page canvas') && zoomDe() !== '', 90000);
    if (!pronta) { registrarChamada('sondaLeitor15', 'canvas do leitor não apareceu'); return; }
    publicarPayload('pronta', {
      innerW: window.innerWidth, innerH: window.innerHeight,
      viewport: centroDe(painelLeitor()?.querySelector('.pdf-viewport') ?? null),
      more: centroDe(painelLeitor()?.querySelector('.more') ?? null),
      zoom: zoomDe(), pagina: paginaDe(),
    });
    /* Diagnóstico do clique no porte: que elemento está no centro do
       botão e que eventos de mouse o clique HID entrega (só leitura). */
    const botaoMaisDiag = painelLeitor()?.querySelector('.more');
    const centroMaisDiag = centroDe(botaoMaisDiag);
    const noPontoDiag = centroMaisDiag ? document.elementFromPoint(centroMaisDiag.x, centroMaisDiag.y) : null;
    publicarPayload('alvo', {
      titulo: botaoMaisDiag?.getAttribute('title') ?? '',
      classe: String(botaoMaisDiag?.className || ''),
      noPonto: noPontoDiag ? `${noPontoDiag.tagName}.${String(noPontoDiag.className || '')}` : '',
    });
    for (const tipoDiag of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
      botaoMaisDiag?.addEventListener(tipoDiag,
        () => registrarReal('sondaLeitor15', `evento-more ${tipoDiag}`), true);
    }
    for (const tipoBaixo of ['pointerdown', 'mousedown']) {
      painelLeitor()?.addEventListener(tipoBaixo, (evBaixo) => {
        const alvoBaixo = /** @type {Element|null} */ (evBaixo.target);
        registrarReal('sondaLeitor15',
          `evento-painel ${tipoBaixo} previsto=${alvoBaixo?.tagName || ''}.${String(alvoBaixo?.className || '').slice(0, 40)} x=${Math.round(evBaixo.clientX)} y=${Math.round(evBaixo.clientY)}`);
      }, true);
    }
    painelLeitor()?.addEventListener('click', (evDiag) => {
      const alvoEv = /** @type {Element|null} */ (evDiag.target);
      registrarReal('sondaLeitor15',
        `evento-painel click previsto=${alvoEv?.tagName || ''}.${String(alvoEv?.className || '').slice(0, 40)}`);
    }, true);
    for (const tipoUp of ['pointerup', 'mouseup', 'click']) {
      document.addEventListener(tipoUp, (evUp) => {
        const alvoUp = /** @type {Element|null} */ (evUp.target);
        registrarReal('sondaLeitor15',
          `evento-doc ${tipoUp} alvo=${alvoUp?.tagName || ''}.${String(alvoUp?.className || '').slice(0, 30)} x=${Math.round(evUp.clientX)} y=${Math.round(evUp.clientY)}`);
      }, true);
    }
    const zoom120 = await esperarSonda(() => zoomDe() === '120%', 30000);
    registrarReal('sondaLeitor15', zoom120 ? 'zoom-tecla-ok zoom=120%' : 'zoom-tecla FALHOU (120% não apareceu)');
    const zoom100a = await esperarSonda(() => zoomDe() === '100%', 30000);
    registrarReal('sondaLeitor15', zoom100a ? 'zoom-tecla-volta-ok zoom=100%' : 'zoom-tecla-volta FALHOU');
    const roda120 = await esperarSonda(() => zoomDe() === '120%', 30000);
    registrarReal('sondaLeitor15', roda120 ? 'zoom-roda-ok zoom=120%' : 'zoom-roda FALHOU (120% não apareceu)');
    const zoom100b = await esperarSonda(() => zoomDe() === '100%', 30000);
    registrarReal('sondaLeitor15', zoom100b ? 'zoom-roda-volta-ok zoom=100%' : 'zoom-roda-volta FALHOU');
    if (!await esperarSonda(menuAberto, 45000)) { registrarChamada('sondaLeitor15', 'menu Mais opções não abriu (1)'); return; }
    retangulosDoMenu('menu-rects');
    const escura = await esperarSonda(
      () => painelLeitor()?.querySelector('.pdf-viewport')?.classList.contains('inverted') === true, 45000);
    const botaoInvert = painelLeitor()?.querySelector('.pdf-more-pop .invert');
    registrarReal('sondaLeitor15', escura
      ? `escura-ok aria-checked=${botaoInvert?.getAttribute('aria-checked')}`
      : 'escura FALHOU (.inverted não apareceu)');
    const clara = await esperarSonda(
      () => painelLeitor()?.querySelector('.pdf-viewport')?.classList.contains('inverted') === false, 45000);
    registrarReal('sondaLeitor15', clara ? 'escura-volta-ok' : 'escura-volta FALHOU');
    if (!clara) return;
    if (!await esperarSonda(menuAberto, 45000)) { registrarChamada('sondaLeitor15', 'menu Mais opções não abriu (2)'); return; }
    retangulosDoMenu('menu-rects2');
    const sumarioPronto = await esperarSonda(() => {
      const pop = painelLeitor()?.querySelector('.pdf-nav-pop');
      return !!pop && !pop.hidden && pop.querySelectorAll('[data-page]').length > 0;
    }, 45000);
    if (!sumarioPronto) { registrarChamada('sondaLeitor15', 'popover do sumário não abriu com entradas'); return; }
    const entradas = [...painelLeitor()?.querySelectorAll('.pdf-nav-pop [data-page]') ?? []]
      .map((el) => ({titulo: (el.textContent || '').trim(), pagina: el.getAttribute('data-page'), centro: centroDe(el)}));
    publicarPayload('sumario-rects', {innerW: window.innerWidth, innerH: window.innerHeight, entradas});
    // Aceita ir para a p.12 ou para a p.2 (entrada Capítulo 1): no macOS de
    // prova, cliques HID numa faixa absoluta da tela não chegam à webview
    // (zona morta medida nos diagnósticos b11f15), e a entrada da p.12 pode
    // ficar nessa faixa dependendo da posição da janela.
    const pulou = await esperarSonda(() => paginaDe() === '12' || paginaDe() === '2', 90000);
    registrarReal('sondaLeitor15', pulou ? `sumario-ok pagina=${paginaDe()}` : `sumario FALHOU (página ficou em ${paginaDe()})`);
    if (!await esperarSonda(menuAberto, 45000)) { registrarChamada('sondaLeitor15', 'menu Mais opções não abriu (3)'); return; }
    retangulosDoMenu('menu-rects3');
    const girou = await esperarSonda(() => {
      const caixa = painelLeitor()?.querySelector('.pdf-page');
      const botao = painelLeitor()?.querySelector('.pdf-more-pop .rotate');
      return !!caixa && caixa.offsetWidth > caixa.offsetHeight;
    }, 45000);
    const caixaGirou = painelLeitor()?.querySelector('.pdf-page');
    const botaoGirou = painelLeitor()?.querySelector('.pdf-more-pop .rotate');
    registrarReal('sondaLeitor15', girou
      ? `girar-ok titulo=${botaoGirou?.getAttribute('title')} caixa=${caixaGirou?.offsetWidth}x${caixaGirou?.offsetHeight}`
      : 'girar FALHOU (caixa não trocou para paisagem)');
    registrarReal('sondaLeitor15', 'fim');
  return;
  }
  if (modo === 'leitor-sel') {
    /* B.11 fatia própria de seleção/tinta: selecionar texto no leitor →
       botão Citar → rascunho do tutor → envio, e a anotação digitada
       (tinta) que persiste ao matar e reabrir. Só lê o DOM e publica
       payloads fatiados; os gestos são externos (CGEvent do script de
       prova), como na fatia 15. Payloads: sel-pronta {linha, enviar},
       sel-botao {botao, selecao}, sel-draft {draft, enviar},
       sel-enviou {bolha}, tinta-dialogo {quote, nota, salvar, usar,
       itens}, tinta-lista {itens}. No boot de reabertura não há
       seleção nova: os marcos de seleção saem FALHOU e a sonda segue
       até o diálogo, que é o ponto da prova nesse boot. */
    const painelSel = () => [...document.querySelectorAll('.pdf-panel')]
      .find((painel) => painel.querySelector('.pdf-select')?.value?.includes('livro-outline.pdf'))
      || document.querySelector('.pdf-panel');
    const centroSel = (/** @type {Element|null|undefined} */ el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0
        ? {x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), w: Math.round(r.width), h: Math.round(r.height)}
        : null;
    };
    const publicarSel = (/** @type {string} */ rotulo, /** @type {unknown} */ objeto) => {
      const texto = JSON.stringify(objeto);
      const total = Math.ceil(texto.length / 100);
      for (let i = 0; i < total; i += 1) {
        registrarReal('sondaLeitorSel', `${rotulo} ${i + 1}/${total} ${texto.slice(i * 100, (i + 1) * 100)}`);
      }
    };
    /* Capturas editor B.11: com o painel vazio (boot virgem), publica o
       retângulo do seletor do leitor para o harness clicar nele e na
       opção "Abrir PDF…" — o fluxo abrir→anotar dos achados P0/P1/P2,
       sem painel pré-aberto. Só leitura; quem já abre com PDF pula
       esta fase sozinho (canvas presente) e nada muda. */
    const seletorSel = () => document.querySelector('.pdf-panel .pdf-select');
    await esperarSonda(
      () => !!seletorSel() || !!document.querySelector('.pdf-panel canvas'), 25000);
    const vaziaSel = !!seletorSel() && !document.querySelector('.pdf-panel canvas');
    if (vaziaSel) {
      const botaoAbrirSel = () => [...document.querySelectorAll('.pdf-panel button')]
        .find((b) => (b.textContent || '').trim() === 'Abrir');
      /* O idioma salvo pode assentar depois do primeiro paint (botão
         nasce "Open" e vira "Abrir") e outro painel pode ter canvas
         antes do botão nascer: esperar só o botão (60 s), senão o
         harness recebe abrir=null de forma intermitente. */
      await esperarSonda(() => !!botaoAbrirSel(), 60000);
      publicarSel('sel-vazia', {
        innerW: window.innerWidth, innerH: window.innerHeight,
        seletor: centroSel(seletorSel()), abrir: centroSel(botaoAbrirSel()),
        numeroPaineis: document.querySelectorAll('.pdf-panel').length,
      });
      registrarReal('sondaLeitorSel', 'vazia-ok');
    }
    const zoomSel = () => painelSel()?.querySelector('.zoom-label')?.textContent?.trim() ?? '';
    const linhaSel = () => {
      const pagina = painelSel()?.querySelector('.pdf-page');
      const spans = [...(pagina?.querySelectorAll('.textLayer span') ?? [])]
        .filter((el) => el.getBoundingClientRect().width > 0);
      if (!spans.length) return null;
      const r0 = spans[0].getBoundingClientRect();
      const uniao = spans
        .filter((el) => Math.abs(el.getBoundingClientRect().y - r0.y) < 4)
        .reduce((acc, el) => {
          const r = el.getBoundingClientRect();
          return {left: Math.min(acc.left, r.left), top: Math.min(acc.top, r.top),
            right: Math.max(acc.right, r.right), bottom: Math.max(acc.bottom, r.bottom)};
        }, {left: r0.left, top: r0.top, right: r0.right, bottom: r0.bottom});
      return {x: Math.round((uniao.left + uniao.right) / 2), y: Math.round((uniao.top + uniao.bottom) / 2),
        w: Math.round(uniao.right - uniao.left), h: Math.round(uniao.bottom - uniao.top)};
    };
    const prontaSel = await esperarSonda(
      () => document.querySelector('.pdf-page canvas') && zoomSel() !== '' && !!linhaSel(), 90000);
    if (!prontaSel) { registrarChamada('sondaLeitorSel', 'canvas do leitor não apareceu'); return; }
    publicarSel('sel-pronta', {
      innerW: window.innerWidth, innerH: window.innerHeight,
      linha: linhaSel(), enviar: centroSel(document.querySelector('#send')), zoom: zoomSel(),
    });
    registrarReal('sondaLeitorSel', 'pronta');
    const botaoCitarSel = () => {
      const botao = document.querySelector('#quote-btn');
      return botao && !botao.hidden && botao.getBoundingClientRect().width > 0 ? botao : null;
    };
    const botaoOk = await esperarSonda(() => !!botaoCitarSel(), 60000);
    if (botaoOk) {
      publicarSel('sel-botao', {
        botao: centroSel(botaoCitarSel()),
        selecao: String(window.getSelection()?.toString() || '').replace(/\s+/g, ' ').trim().slice(0, 160),
      });
      registrarReal('sondaLeitorSel', 'sel-botao-ok');
    } else {
      registrarReal('sondaLeitorSel', 'sel-botao FALHOU (sem seleção neste boot)');
    }
    const draftSel = () => document.getElementById('composer-field')?.value || '';
    const draftOk = await esperarSonda(() => draftSel().includes('(livro-outline.pdf, p.'), 45000);
    if (draftOk) {
      publicarSel('sel-draft', {draft: draftSel().slice(0, 400), enviar: centroSel(document.querySelector('#send'))});
      registrarReal('sondaLeitorSel', 'sel-citar-ok');
    } else {
      registrarReal('sondaLeitorSel', 'sel-citar FALHOU (rascunho sem a origem)');
    }
    const bolhasSel = () => [...document.querySelectorAll('#messages .message.user')];
    const enviouOk = await esperarSonda(() => bolhasSel().length > 0, 45000);
    if (enviouOk) {
      publicarSel('sel-enviou', {
        bolha: (bolhasSel().at(-1)?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 200),
      });
      registrarReal('sondaLeitorSel', 'sel-envio-ok');
    } else {
      registrarReal('sondaLeitorSel', 'sel-envio FALHOU (sem bolha do usuário)');
    }
    const itensSel = () => [...document.querySelectorAll('#study-notes-list .study-note-card')]
      .map((cartao) => (cartao.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 250));
    const dialogoOk = await esperarSonda(
      () => document.querySelector('#study-notes-dialog')?.open === true, 120000);
    if (!dialogoOk) { registrarChamada('sondaLeitorSel', 'diálogo de anotações não abriu'); return; }
    const payloadDialogoSel = () => ({
      quote: document.querySelector('#study-note-quote')?.value || '',
      nota: centroSel(document.querySelector('#study-note-note')),
      salvar: centroSel(document.querySelector('#study-note-save')),
      usar: centroSel(document.querySelector('#study-note-use-selection')),
      itens: itensSel(),
    });
    publicarSel('tinta-dialogo', payloadDialogoSel());
    registrarReal('sondaLeitorSel', 'tinta-dialogo-ok');
    /* Recaptura B.11 (harness, só leitura): o trecho pode assentar depois
       da abertura (snapshot da seleção ou leitura assíncrona), crescendo
       o diálogo e movendo os campos. Quando o quote fica não vazio,
       republica com os retângulos do layout assentado — sem isto o
       harness clicava nos pontos do layout pré-preenchimento. */
    const quoteAssentou = await esperarSonda(
      () => document.querySelector('#study-notes-dialog')?.open === true
        && (document.querySelector('#study-note-quote')?.value || '').trim().length > 0,
      30000);
    if (quoteAssentou) publicarSel('tinta-dialogo', payloadDialogoSel());
    const listaOk = await esperarSonda(() => itensSel().length > 0, 60000);
    if (listaOk) {
      publicarSel('tinta-lista', {itens: itensSel()});
      registrarReal('sondaLeitorSel', 'tinta-lista-ok');
    } else {
      registrarReal('sondaLeitorSel', 'tinta-lista FALHOU (lista vazia)');
    }
    registrarReal('sondaLeitorSel', 'fim');
    return;
  }
  if (modo === 'acessmac') {
    /* acessibilidade-mac: instrumentação inerte fora da env de prova.
       Publica no desk.log o DOM dos pop-ups (papel, aria-haspopup,
       aria-expanded, aria-controls, rótulo, hidden/open), cada foco
       (activeElement) e as mudanças desses atributos, para cruzar com
       a árvore AX do macOS e com os Tab reais. Cada linha fica abaixo
       do corte de 500 caracteres do registrar_log. */
    let seqMac = 0;
    const publicarMac = (/** @type {string} */ texto) => {
      seqMac += 1;
      const linha = `seq=${seqMac} ${texto}`.slice(0, 460);
      void invoke('registrar_log', {mensagem: `SUMMA_CASCA REAL desk.sondaAcessMac ${linha}`}).catch(() => {});
    };
    const nomeMac = (/** @type {Element} */ el) =>
      (el.getAttribute('aria-label') || el.getAttribute('title') || (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60)).trim();
    const descreverMac = (/** @type {unknown} */ el) => {
      if (!(el instanceof Element)) return '(nenhum)';
      return `${el.tagName.toLowerCase()}#${el.id || '-'}[role=${el.getAttribute('role') || '-'}] nome=${JSON.stringify(nomeMac(el))}`;
    };
    const attrsMac = (/** @type {Element} */ el) => {
      const chaves = ['role', 'aria-haspopup', 'aria-expanded', 'aria-controls', 'aria-label', 'title', 'hidden', 'open', 'data-state'];
      const visivel = el.getClientRects().length > 0 ? '1' : '0';
      const desabilitado = el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true' ? '1' : '0';
      return `visivel=${visivel} desabilitado=${desabilitado} ` + chaves.map((chave) => `${chave}=${JSON.stringify(el.getAttribute(chave) ?? '<ausente>')}`).join(' ');
    };
    const seletorMac = '[aria-haspopup], [aria-expanded], [role="menu"], [role="dialog"], [role="listbox"], [role="combobox"], dialog';
    const ehAlvoMac = (/** @type {Element} */ el) => {
      try { return el.matches(seletorMac); } catch { return false; }
    };
    const publicarDomMac = (/** @type {string} */ motivo, /** @type {Element[]} */ elementos) => {
      for (const el of elementos) {
        publicarMac(`dom=${motivo} ${el.tagName.toLowerCase()}#${el.id || '-'} ${attrsMac(el)}`);
      }
    };
    const prontaMac = await esperarSonda(() => !!document.querySelector('#settings-trigger')
      && !!document.querySelector('#palette-field') && !!document.querySelector('#attach')
      && !!document.querySelector('#course-tabs .here'), 40000);
    publicarMac(`pronto=${prontaMac ? 1 : 0}`);
    if (!prontaMac) return;
    await new Promise((resolver) => setTimeout(resolver, 500));
    const todosMac = () => [...document.querySelectorAll(seletorMac)].filter((el) => el instanceof Element);
    publicarDomMac('inicial', todosMac());
    document.addEventListener('focusin', () => {
      const dialogo = document.activeElement?.closest?.('dialog[open]');
      publicarMac(`foco ${descreverMac(document.activeElement)} dialogo=${dialogo?.id || '-'} dentro=${dialogo ? 1 : 0}`);
    }, true);
    new MutationObserver((mudancas) => {
      const alterados = new Set();
      for (const m of mudancas) {
        if (m.type === 'attributes' && m.target instanceof Element && ehAlvoMac(m.target)) alterados.add(m.target);
        if (m.type === 'childList') {
          for (const no of m.addedNodes) {
            if (!(no instanceof Element)) continue;
            if (ehAlvoMac(no)) alterados.add(no);
            no.querySelectorAll(seletorMac).forEach((filho) => alterados.add(filho));
          }
        }
      }
      if (!alterados.size) return;
      setTimeout(() => {
        for (const el of alterados) publicarMac(`mudou ${el.tagName.toLowerCase()}#${el.id || '-'} ${attrsMac(el)}`);
      }, 60);
    }).observe(document.body, {
      subtree: true, attributes: true, childList: true,
      attributeFilter: ['aria-expanded', 'hidden', 'open', 'aria-haspopup', 'aria-controls', 'role', 'aria-label', 'title', 'data-state'],
    });
    return;
  }
  if (modo === 'acess16') {
    /* B.11 fatia 16: auditoria de acessibilidade. Inventário dos
       tabbables da mesa (o nome que cada um anuncia), vigia de foco
       que loga cada parada do Tab com o anel computado, e abertura
       real das Configurações pelo alternador e pelo item do menu —
       o gesto de Tab em si é externo (CGEvent do script), como o da
       fatia 14. Os marcos `sondaA11y16` ritmam o script dos dois lados. */
    /* O store do WKWebView não segue o HOME isolado: o `mesa.support`
       de corridas anteriores abriria o painel lateral e sujaria o
       inventário. Limpa a chave uma vez e recarrega (sessão marca a
       vez); o boot refeito reentra nesta sonda com a mesa limpa,
       como a da 1.5.3 isolada. */
    try {
      if (!sessionStorage.getItem('sondaA11y16Limpa')) {
        sessionStorage.setItem('sondaA11y16Limpa', '1');
        localStorage.removeItem('mesa.support');
        location.reload();
        return;
      }
    } catch { /* sem storage: segue com o estado que houver */ }
    const nomeAcessivel16 = (/** @type {Element} */ el) =>
      (el.getAttribute('aria-label') || el.getAttribute('title') || (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 48)).trim();
    const descrever16 = (/** @type {unknown} */ el) => {
      if (!(el instanceof Element)) return '(nenhum)';
      const sombra = el.shadowRoot?.activeElement;
      const dentro = sombra ? `>${sombra.tagName.toLowerCase()}#${sombra.id || '-'}` : '';
      return `${el.tagName.toLowerCase()}#${el.id || '-'}${dentro} nome="${nomeAcessivel16(el)}"`;
    };
    const pronto16 = await esperarSonda(
      () => document.querySelector('#palette-field') && sessaoAtualVar.path !== DESCRITOR_TUTOR, 20000);
    if (!pronto16) { registrarChamada('sondaA11y16', 'mesa não apareceu para a auditoria'); return; }
    const tabbables16 = [...document.querySelectorAll('a[href], button, input, select, textarea, [tabindex]')]
      .filter((el) => el instanceof HTMLElement && el.tabIndex >= 0 && !el.hasAttribute('disabled')
        && !!el.getClientRects().length && !el.closest('[hidden]'))
      .map((el) => `${el.tagName.toLowerCase()}#${el.id || '-'}[${el.getAttribute('role') || '-'}] "${nomeAcessivel16(el)}"`);
    for (let i = 0; i < tabbables16.length; i += 8) {
      registrarReal('sondaA11y16', `inventario ${i}-${Math.min(i + 8, tabbables16.length)}/${tabbables16.length} ${tabbables16.slice(i, i + 8).join(' ; ')}`);
    }
    const dialogos16 = [...document.querySelectorAll('dialog')]
      .map((d) => `${d.id}:${d.getAttribute('aria-labelledby') || d.getAttribute('aria-label') || '-'}`);
    registrarReal('sondaA11y16', `dialogos ${dialogos16.join(' ')}`);
    registrarReal('sondaA11y16', `inicio ativo=${descrever16(document.activeElement)}`);
    /* Síncrono de propósito: com a janela oculta atrás de outra app o
       rAF não roda e a parada do Tab se perderia (medido na fatia 16). */
    document.addEventListener('focusin', () => {
      const el = document.activeElement;
      const cs = el instanceof Element ? getComputedStyle(el) : null;
      registrarReal('sondaA11y16', `foco=${descrever16(el)} anel=${cs ? `${cs.outlineStyle}/${cs.outlineWidth}/${cs.outlineColor}` : '-'}`);
    }, true);
    registrarReal('sondaA11y16', 'vigia-ligada');
    /* Janela para o gesto externo: o script dirige ~30 Tab reais
       (CGEvent) e fotografa o anel antes de esta sonda clicar na
       engrenagem; 25 s cobrem as três levas com folga medida. */
    await new Promise((resolver) => setTimeout(resolver, 25000));
    document.querySelector('#settings-trigger')?.click();
    const abriu16 = await esperarSonda(() => document.querySelector('#settings-dialog')?.open, 10000);
    const dialogo16 = document.querySelector('#settings-dialog');
    registrarReal('sondaA11y16', `config-dialogo aberto=${abriu16} modal=${dialogo16 ? dialogo16.matches(':modal') : '-'} ativo=${descrever16(document.activeElement)}`);
    registrarReal('sondaA11y16', 'pronta-tab-dialogo');
    return;
  }
  if (modo === 'passividade') {
    /* O campo PRINCIPAL tem id próprio; `.composer-field` pegaria o do
       lateral quando o painel está montado antes na árvore (medido). */
    const campo = await esperarSonda(() => document.querySelector('#composer-field'))
      ? document.querySelector('#composer-field') : null;
    if (!campo) { registrarChamada('sondaLado', 'composer principal não apareceu'); return; }
    /* Cinco envios para o limite de 4: o primeiro pode sair antes de o
       tutor acordar, e sem fatos a sequência nem conta (medido). */
    for (let vez = 0; vez < 5; vez += 1) {
      preencherCampoSonda(campo, 'e agora?');
      await new Promise((resolver) => setTimeout(resolver, 300));
      const enviar = botaoEnviarSonda(campo, ['#send', '.composer-send', 'button.primary']);
      if (enviar) enviar.click();
      else campo.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true, cancelable: true}));
      await esperarTurnoSonda(() => tradutorTutor.ocupado());
      await new Promise((resolver) => setTimeout(resolver, 400));
    }
    registrarReal('sondaLado', 'cinco envios curtos feitos (sequência da passividade)');
    /* O aviso mora no nó do contexto, com o painel fechado: abrir a linha
       "Vai junto" (clique real) para ele aparecer pintado e fotografável.
       E o texto procurado é o renderizado (innerText no fim), não o
       textContent: o template do i18n mora num bloco script e casava sem
       nada pintado (medido). */
    document.querySelector('#context-line')?.click();
    await new Promise((resolver) => setTimeout(resolver, 600));
    /* O aviso de prova tem prioridade sobre o de passividade ('exam' antes
       de 'passivity' no nó fiel): dispensá-lo pelo botão real revela o
       seguinte da fila, como aconteceria para a pessoa. */
    const frase = 'As 4 últimas respostas vieram sem tentativa sua.';
    for (let vez = 0; vez < 3 && !document.body?.innerText?.includes(frase); vez += 1) {
      const dispensar = [...document.querySelectorAll('#context-notice button')]
        .find((botao) => botao.textContent.trim() === 'Dispensar');
      if (!dispensar) break;
      dispensar.click();
      await new Promise((resolver) => setTimeout(resolver, 700));
    }
    const aviso = await esperarSonda(
      () => document.body?.innerText?.includes(frase), 20000);
    registrarReal('sondaLado', aviso ? 'aviso de passividade visível' : 'aviso de passividade NÃO apareceu');
    return;
  }
  if (modo === 'passividade2') {
    /* DECISÃO B.11 nº 27: igual à sonda da fatia 5 até o aviso aparecer;
       depois espera o toque externo no `.xopp` da semente (o script de
       prova avança o mtime do arquivo sintético e registra o marco),
       envia mais uma e confirma que o aviso some — a mudança do caderno
       conta como tentativa e zera a sequência. */
    const campo = await esperarSonda(() => document.querySelector('#composer-field'))
      ? document.querySelector('#composer-field') : null;
    if (!campo) { registrarChamada('sondaLado', 'composer principal não apareceu (passividade2)'); return; }
    const enviarUma = async () => {
      preencherCampoSonda(campo, 'e agora?');
      await new Promise((resolver) => setTimeout(resolver, 300));
      const enviar = botaoEnviarSonda(campo, ['#send', '.composer-send', 'button.primary']);
      if (enviar) enviar.click();
      else campo.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true, cancelable: true}));
      await esperarTurnoSonda(() => tradutorTutor.ocupado());
      await new Promise((resolver) => setTimeout(resolver, 400));
    };
    for (let vez = 0; vez < 5; vez += 1) await enviarUma();
    document.querySelector('#context-line')?.click();
    await new Promise((resolver) => setTimeout(resolver, 600));
    const frase = 'As 4 últimas respostas vieram sem tentativa sua.';
    for (let vez = 0; vez < 3 && !document.body?.innerText?.includes(frase); vez += 1) {
      const dispensar = [...document.querySelectorAll('#context-notice button')]
        .find((botao) => botao.textContent.trim() === 'Dispensar');
      if (!dispensar) break;
      dispensar.click();
      await new Promise((resolver) => setTimeout(resolver, 700));
    }
    const aviso = await esperarSonda(() => document.body?.innerText?.includes(frase), 20000);
    registrarReal('sondaF10', aviso ? 'passividade2 aviso-sim' : 'passividade2 aviso-sim FALHOU');
    if (!aviso) return;
    const caminhoXopp = estudoDoDom().xopp;
    const mtimeBase = caminhoXopp ? await invoke('casca_xopp_mtime', {caminho: caminhoXopp}).catch(() => null) : null;
    registrarReal('sondaF10', `passividade2 mtime-base ${String(mtimeBase)} xopp=${caminhoXopp || '(vazio)'}`);
    let tocou = false;
    for (let fim = Date.now() + 180000; Date.now() < fim && !tocou;) {
      const mtime = caminhoXopp ? await invoke('casca_xopp_mtime', {caminho: caminhoXopp}).catch(() => null) : null;
      tocou = typeof mtime === 'number' && mtime !== mtimeBase;
      if (!tocou) await new Promise((resolver) => setTimeout(resolver, 1000));
    }
    registrarReal('sondaF10', tocou ? 'passividade2 toque-detectado' : 'passividade2 toque FALHOU');
    if (!tocou) return;
    await enviarUma();
    await new Promise((resolver) => setTimeout(resolver, 800));
    const sumiu = !document.body?.innerText?.includes(frase);
    registrarReal('sondaF10', sumiu ? 'passividade2 aviso-nao' : 'passividade2 aviso-nao FALHOU');
    return;
  }
  if (modo === 'rodada') {
    /* DECISÃO B.11 nº 28: abre a rodada pela UI (aba Plano → "Rodada sem
       dicas"), confirma o painel em Tentando, tenta enviar uma pergunta
       com resposta e registra a recusa visível; depois abandona pela UI
       e confirma o envio livre. As fotos intermediárias são do script
       externo, ritmadas pelos marcos `sondaF10`. */
    const acharAbaPlano = () => [...document.querySelectorAll('button, .aba')]
      .find((el) => (el.innerText || el.textContent || '').trim().startsWith('Plano'));
    if (await esperarSonda(() => !!acharAbaPlano(), 20000)) acharAbaPlano()?.click();
    await new Promise((resolver) => setTimeout(resolver, 600));
    const botaoRodada = () => document.querySelector('[data-action="exam-round"]');
    if (await esperarSonda(() => !!botaoRodada(), 20000)) botaoRodada()?.click();
    /* O painel gerado expõe o Conferir (mesmo marco da sonda da fatia 6);
       clicar em "Gerar simulado" antes, se ele ainda estiver oferecido. */
    const botaoDoPainel = (/** @type {string} */ rotulo) => [...document.querySelectorAll('#exam-round button')]
      .find((botao) => (botao.textContent || '').trim() === rotulo);
    if (await esperarSonda(() => !!botaoDoPainel('Gerar simulado'), 8000)) botaoDoPainel('Gerar simulado')?.click();
    const painelChegou = await esperarSonda(() => {
      const painel = document.querySelector('#exam-round');
      return !!painel && !painel.hidden && !!botaoDoPainel('Conferir Xournal++');
    }, 60000);
    registrarReal('sondaF10', painelChegou ? 'rodada painel-aberto' : 'rodada painel FALHOU');
    if (!painelChegou) return;
    await new Promise((resolver) => setTimeout(resolver, 800));
    const campo = document.querySelector('#composer-field');
    if (!campo) { registrarChamada('sondaF10', 'composer principal não apareceu (rodada)'); return; }
    preencherCampoSonda(campo, 'me dá a resposta da questão 1');
    await new Promise((resolver) => setTimeout(resolver, 300));
    const enviar = botaoEnviarSonda(campo, ['#send', '.composer-send', 'button.primary']);
    if (enviar) enviar.click();
    else campo.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true, cancelable: true}));
    await new Promise((resolver) => setTimeout(resolver, 1200));
    document.querySelector('#context-line')?.click();
    await new Promise((resolver) => setTimeout(resolver, 600));
    const recusou = document.body?.innerText?.includes('Sem dicas até você entregar');
    registrarReal('sondaF10', recusou ? 'rodada travada-recusada' : 'rodada travada-recusada FALHOU');
    /* Respiro para a foto externa da recusa antes de destravar. */
    await new Promise((resolver) => setTimeout(resolver, 6000));
    /* Destravado: abandona pela UI e envia de novo — a resposta tem de vir. */
    const abandonar = [...document.querySelectorAll('#exam-round button')]
      .find((botao) => (botao.innerText || '').trim() === 'Sair da rodada');
    if (abandonar) abandonar.click();
    await new Promise((resolver) => setTimeout(resolver, 900));
    preencherCampoSonda(campo, 'o que é limite?');
    await new Promise((resolver) => setTimeout(resolver, 300));
    const enviarLivre = botaoEnviarSonda(campo, ['#send', '.composer-send', 'button.primary']);
    if (enviarLivre) enviarLivre.click();
    await esperarTurnoSonda(() => tradutorTutor.ocupado());
    await new Promise((resolver) => setTimeout(resolver, 600));
    registrarReal('sondaF10', 'rodada destravada-enviada');
    return;
  }
  if (modo === 'prova') {
    /* Rodada da prova (B.11 fatia 6): aba Plano → botão "Rodada sem
       dicas" → painel #exam-round → Conferir (captura) → Entregar
       (correção). Cada passo clica o botão real e espera o DOM pintado;
       os marcos `sondaProva` no log ritmam as fotos do script externo,
       que precisa de respiro entre um passo e o próximo. */
    const acharAbaPlano = () => [...document.querySelectorAll('button, .aba')]
      .find((el) => (el.innerText || el.textContent || '').trim().startsWith('Plano'));
    if (await esperarSonda(() => !!acharAbaPlano(), 20000)) acharAbaPlano()?.click();
    const botaoRodada = () => document.querySelector('[data-action="exam-round"]');
    if (!await esperarSonda(() => !!botaoRodada(), 15000)) {
      registrarChamada('sondaProva', 'botão Rodada sem dicas não apareceu no Plano');
      return;
    }
    botaoRodada()?.click();
    const painelProva = () => document.querySelector('#exam-round');
    const botaoDoPainel = (/** @type {string} */ rotulo) => [...(painelProva()?.querySelectorAll('button') || [])]
      .find((botao) => botao.textContent.trim() === rotulo);
    const gerou = await esperarSonda(() => {
      const painel = painelProva();
      return !!painel && !painel.hidden && !!botaoDoPainel('Conferir Xournal++');
    }, 60000);
    registrarReal('sondaProva', gerou ? 'painel da prova aberto (simulado gerado)' : 'painel da prova NÃO abriu');
    if (!gerou) return;
    await new Promise((resolver) => setTimeout(resolver, 3500));
    /* A captura repete o clique real até a folha pintar: a permissão de
       tela pode ser concedida no meio, pelo diálogo do sistema. */
    let capturou = false;
    for (let tentativa = 0; tentativa < 18 && !capturou; tentativa += 1) {
      botaoDoPainel('Conferir Xournal++')?.click();
      capturou = await esperarSonda(() => {
        const entregar = botaoDoPainel('Entregar');
        return !!painelProva()?.querySelector('img') && !!entregar && !entregar.disabled;
      }, 5000);
      if (!capturou) registrarChamada('sondaProva', `captura ainda não registrada (tentativa ${tentativa + 1})`);
    }
    registrarReal('sondaProva', capturou ? 'captura da prova registrada' : 'captura da prova NÃO registrada');
    if (!capturou) return;
    await new Promise((resolver) => setTimeout(resolver, 3500));
    botaoDoPainel('Entregar')?.click();
    const corrigiu = await esperarSonda(() => {
      const texto = painelProva()?.textContent || '';
      return texto.includes('Rodada entregue') && texto.includes('Correto');
    }, 60000);
    registrarReal('sondaProva', corrigiu ? 'resultado da prova visível' : 'resultado da prova NÃO apareceu');
    return;
  }
  if (modo === 'peca12') {
    registrarReal('sondaF12', 'inicio da sonda da peça');
    /* B.11 fatia 12 (nº 7): publica a peça sintética pela rota real do
       executor (`piece-publish`) e abre o documento gravado numa moldura
       em tela cheia — a mesma superfície que o card do chat embute. O par
       fiel usa o preload da 1.5.3 pelo mesmo caminho. */
    try {
      /* A sonda pode disparar antes de o ESM do renderer publicar
         `__summaB7` (ajudantes do cartão); publicar antes disso
         derrubaria a montagem do documento. Esperar como a pessoa
         esperaria a mesa montar. */
      await esperarSonda(() => typeof globalThis.__summaB7?.ajudantes?.documentThemeCss === 'function', 30000);
      const planoPeca = {
        kit: 'roteiro', titulo: 'Busca linear', arquivo: 'busca.js', linguagem: 'JavaScript',
        codigo: ['function busca(v, alvo) {', '  for (var i = 0; i < v.length; i++) {', '    if (v[i] === alvo) return i;', '  }', '  return -1;', '}'],
        entradas: {alvo: {valor: '5', rotulo: 'alvo'}},
        roteiro: 'function (k, e) { var v = k.vetor("v", [3, 1, 4, 1, 5]); k.linha(1, "comeca no indice 0"); v.marcar(0, "atual"); k.linha(3, "achou o 5 no indice 4"); v.marcar(4, "achado"); }',
        alternativeMarkdown: 'Busca linear passo a passo',
      };
      const publicado = await executarPedidoMesa({id: 'sonda-peca12', conversa: sessaoAtualVar.id, kind: 'piece-publish', ...planoPeca});
      registrarReal('sondaF12', `publicada id=${publicado?.id} v=${publicado?.version} titulo=${publicado?.title}`);
      const moldura = document.createElement('iframe');
      moldura.src = urlMesaActivity(publicado.id, publicado.version, '/index.html');
      moldura.sandbox = 'allow-scripts';
      moldura.referrerPolicy = 'no-referrer';
      moldura.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:2147483647;background:transparent';
      document.body.appendChild(moldura);
      await new Promise((resolver) => setTimeout(resolver, 3000));
      registrarReal('sondaF12', 'documento da peça em tela cheia');
    } catch (erroPeca) {
      registrarReal('sondaF12', `erro: ${erroPeca instanceof Error ? erroPeca.message : String(erroPeca)}`);
    }
    return;
  }
  if (modo === 'pecainspect') {
    registrarReal('sondaPI', 'inicio da sonda do piece-inspect');
    /* Captura da folha no `piece-inspect` (`desk/activity-preview.cjs:174-223`,
       `desk/activity-host.cjs:198-214`): roda o mesmo pedido do executor
       (`piece-inspect`, o roteiro do `viewPiece` da ponte) com uma peça
       sintética e mostra o PNG devolvido em `screenshot` na janela, em
       tamanho natural — a orquestradora fotografa a janela e compara com
       o `inspectPiece` da 1.5.3 no mesmo tema. Sem dados reais. */
    try {
      await esperarSonda(() => typeof globalThis.__summaB7?.ajudantes?.documentThemeCss === 'function', 30000);
      const planoPeca = {
        kit: 'roteiro', titulo: 'Busca linear', arquivo: 'busca.js', linguagem: 'JavaScript',
        codigo: ['function busca(v, alvo) {', '  for (var i = 0; i < v.length; i++) {', '    if (v[i] === alvo) return i;', '  }', '  return -1;', '}'],
        entradas: {alvo: {valor: '5', rotulo: 'alvo'}},
        roteiro: 'function (k, e) { var v = k.vetor("v", [3, 1, 4, 1, 5]); k.linha(1, "comeca no indice 0"); v.marcar(0, "atual"); k.linha(3, "achou o 5 no indice 4"); v.marcar(4, "achado"); }',
        alternativeMarkdown: 'Busca linear passo a passo',
      };
      const temaAtual = document.documentElement?.dataset?.theme || estadoEmMemoria.theme || 'light';
      const temaPedido = temaAtual === 'dark' || temaAtual === 'escuro' ? 'escuro' : 'claro';
      const resposta = await executarPedidoMesa({
        id: 'sonda-pecainspect', conversa: sessaoAtualVar.id, kind: 'piece-inspect', peca: planoPeca,
        entradas: {alvo: '5'}, tema: temaPedido, largura: 800,
      });
      const shot = resposta?.screenshot;
      if (resposta?.viewed !== true || !shot?.data) {
        registrarReal('sondaPI', `sem captura: ${JSON.stringify(resposta).slice(0, 300)}`);
        return;
      }
      let assinatura = '';
      try {
        const cru = atob(String(shot.data).slice(0, 12));
        assinatura = Array.from(cru, (c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join(' ');
      } catch { /* base64 inválido vira assinatura vazia */ }
      const pngOk = assinatura.startsWith('89 50 4e 47 0d 0a 1a 0a');
      registrarReal('sondaPI', `captura ok ${shot.width}x${shot.height} tema=${temaPedido} bytes=${String(shot.data).length} png=${pngOk ? 'ok' : `invalido(${assinatura})`} passos=${resposta.passos} quadros=${resposta.quadros?.length || 0}`);
      const capa = document.createElement('div');
      capa.id = 'sonda-peca-inspect';
      capa.style.cssText = 'position:fixed;inset:0;z-index:2147483647;margin:0;padding:0;background:#808080;overflow:auto';
      const imagem = document.createElement('img');
      imagem.id = 'sonda-peca-inspect-png';
      imagem.alt = 'folha da peça (piece-inspect)';
      imagem.style.cssText = 'display:block;margin:0;width:auto;height:auto';
      imagem.src = `data:image/png;base64,${shot.data}`;
      capa.append(imagem);
      (document.body || document.documentElement).append(capa);
      try { await imagem.decode?.(); } catch { /* imagem ainda decodifica */ }
      await new Promise((resolver) => setTimeout(resolver, 600));
      registrarReal('sondaPI', 'folha na tela');
    } catch (erroPecaInspect) {
      registrarReal('sondaPI', `erro: ${erroPecaInspect instanceof Error ? erroPecaInspect.message : String(erroPecaInspect)}`);
    }
    return;
  }
  if (modo === 'revisao11') {
    /* B.11 fatia 11 (B15): prova GUI do diálogo de revisão no WKWebView
       real. Propõe pelo host real (o executor chama o mesmo `propor`),
       espera o diálogo do renderer abrir e clica o botão Aprovar REAL
       (`#review-form button[value="ok"]`, o botão fiel) — marcos
       `sondaF11 revisao-aberta`/`revisao-ok` para o script
       `provar-tauri-b11f11.mjs`, que reprova (exit 1) sem eles. */
    registrarReal('sondaF11', 'inicio da sonda de revisão');
    try {
      const promessa = obterHostRevisao().propor({
        question: 'Quanto é 7 × 8?', attempt: '', difficulty: '',
      });
      const dialogoAberto = await esperarSonda(() => document.querySelector('#review-dialog')?.open === true, 30000);
      registrarReal('sondaF11', `revisao-aberta: ${dialogoAberto}`);
      if (!dialogoAberto) return;
      /* Tempo de a captura do script pegar o diálogo aberto. */
      await new Promise((resolver) => setTimeout(resolver, 6000));
      const botaoOk = document.querySelector('#review-form button[value="ok"]');
      if (!botaoOk) {
        registrarReal('sondaF11', 'revisao-ok: false botao-ok ausente');
        return;
      }
      botaoOk.click();
      const resultado = await promessa;
      registrarReal('sondaF11', `revisao-ok: ${resultado?.status === 'approved' && resultado?.saved === true} status=${resultado?.status} saved=${resultado?.saved === true}`);
    } catch (erroRevisao) {
      registrarReal('sondaF11', `revisao-ok: false erro=${erroRevisao instanceof Error ? erroRevisao.message : String(erroRevisao)}`);
    }
    return;
  }
  if (modo === 'figura11') {
    /* B.11 fatia 11 (B8): a prévia impressa de uma atividade cuja imagem
       nasceu de um `blob:` de verdade — canvas sintético (xadrez magenta
       e limão) virado Blob+objectURL na casca e embutido no spec. O
       executor imprime pelo caminho real (medição + impressora +
       snapshot foreignObject), que resolve o blob: para data: ao
       serializar; a sonda confere o magenta no PNG impresso e anexa a
       prévia à tela para a captura. Marco `sondaF11 figura-ok`. */
    registrarReal('sondaF11', 'inicio da sonda da figura blob');
    try {
      const urlBlob = await new Promise((resolver, rejeitar) => {
        const tela = document.createElement('canvas');
        tela.width = 200;
        tela.height = 120;
        const ctx = tela.getContext('2d');
        for (let linha = 0; linha < 6; linha += 1) {
          for (let coluna = 0; coluna < 10; coluna += 1) {
            ctx.fillStyle = (linha + coluna) % 2 ? '#c0ff00' : '#ff00ff';
            ctx.fillRect(coluna * 20, linha * 20, 20, 20);
          }
        }
        tela.toBlob((blob) => {
          if (blob) resolver(URL.createObjectURL(blob));
          else rejeitar(new Error('canvas sintético sem blob'));
        }, 'image/png');
      });
      const temaSonda = document.documentElement.getAttribute('data-theme') === 'dark' ? 'escuro' : 'claro';
      const publicado = await executarPedidoMesa({
        id: 'sonda-figura11', conversa: sessaoAtualVar.id, kind: 'activity-preview', theme: temaSonda,
        spec: {
          title: 'Sonda blob B8',
          objective: 'Observar a imagem xadrez produzida pela atividade.',
          alternativeMarkdown: 'Imagem xadrez magenta e limao (sonda blob B8).',
          html: `<h1>Imagem da atividade</h1><img id="b8img" width="200" height="120" src="${urlBlob}"><p>xadrez magenta e limao</p>`,
          js: '',
        },
      });
      const pngBase64 = typeof publicado?.screenshot?.data === 'string' ? publicado.screenshot.data : '';
      let pixelMagenta = false;
      if (pngBase64) {
        const urlPng = `data:image/png;base64,${pngBase64}`;
        pixelMagenta = await new Promise((resolver) => {
          const imagem = new Image();
          imagem.onload = () => {
            try {
              const leitura = document.createElement('canvas');
              leitura.width = imagem.naturalWidth;
              leitura.height = imagem.naturalHeight;
              const ctxLeitura = leitura.getContext('2d');
              ctxLeitura.drawImage(imagem, 0, 0);
              const pixels = ctxLeitura.getImageData(0, 0, leitura.width, leitura.height).data;
              for (let i = 0; i < pixels.length; i += 4) {
                if (pixels[i] > 200 && pixels[i + 1] < 80 && pixels[i + 2] > 200) { resolver(true); return; }
              }
            } catch { /* PNG ilegível nesta página: pixel fica false */ }
            resolver(false);
          };
          imagem.onerror = () => resolver(false);
          imagem.src = urlPng;
        });
        const previa = document.createElement('img');
        previa.src = urlPng;
        previa.alt = 'previa impressa da atividade com imagem blob';
        previa.style.cssText = 'position:fixed;top:12px;left:12px;width:560px;z-index:2147483647;border:1px solid #888;background:#fff';
        document.body.appendChild(previa);
      }
      registrarReal('sondaF11', `figura-ok: ${Boolean(pngBase64) && pixelMagenta} png=${Boolean(pngBase64)} pixelMagenta=${pixelMagenta} previewed=${publicado?.previewed}`);
    } catch (erroFigura) {
      registrarReal('sondaF11', `figura-ok: false erro=${erroFigura instanceof Error ? erroFigura.message : String(erroFigura)}`);
    }
    return;
  }
  if (modo === 'minipend') {
    /* B.11 capturas porte (R6 mesclado em 47e31a9): liga o mini pelo
       item real do ⋯ (`#chat-mini-menu`, o mesmo caminho da captura
       fiel) e desliga pelo botão voltar (`#mini-back`) depois da
       janela da foto externa. Marcos `sondaMiniPend mini ligada/
       desligada inner=...`. */
    registrarReal('sondaMiniPend', 'início da sonda do mini');
    try {
      const materiaVisivel = (document.body?.innerText || '').includes('Estudo (B.1)');
      registrarReal('sondaMiniPend', `guarda sintetica visivel=${materiaVisivel ? 'sim' : 'NÃO'}`);
      if (!materiaVisivel) throw new Error('guarda de isolamento: matéria sintética Estudo (B.1) não visível — abortando sem clicar');
      const mais = await esperarSonda(() => document.querySelector('#chat-more'), 30000)
        ? document.querySelector('#chat-more') : null;
      if (!mais) throw new Error('#chat-more não apareceu');
      mais.click();
      const item = await esperarSonda(() => document.querySelector('#chat-mini-menu'), 15000)
        ? document.querySelector('#chat-mini-menu') : null;
      registrarReal('sondaMiniPend', `item mini=${item ? 'visível' : 'ausente'}`);
      if (!item) throw new Error('item Modo mini não apareceu no ⋯');
      item.click();
      const ligada = await esperarSonda(
        () => document.body?.classList.contains('mini-mode') && window.innerWidth === 360, 30000);
      registrarReal('sondaMiniPend', `mini ligada inner=${window.innerWidth}x${window.innerHeight} ligada=${ligada ? 'sim' : 'não'}`);
      /* Janela para a foto externa da janela mini (720×960 px). */
      await new Promise((resolver) => setTimeout(resolver, 35000));
      document.querySelector('#mini-back')?.click();
      const desligada = await esperarSonda(() => !document.body?.classList.contains('mini-mode'), 30000);
      registrarReal('sondaMiniPend', `mini desligada inner=${window.innerWidth}x${window.innerHeight} desligada=${desligada ? 'sim' : 'não'}`);
    } catch (erroMini) {
      registrarReal('sondaMiniPend', `erro: ${erroMini instanceof Error ? erroMini.message : String(erroMini)}`);
    }
    return;
  }
  if (modo === 'quadropend') {
    /* B.11 capturas porte (R9 mesclado em b471c21): publica a peça
       sintética pela rota real do executor (piece-publish) e segue o
       caminho do botão "Abrir no quadro" (study/quadro/quadro-open.mjs);
       sem card no chat, chama o host real e clica a aba Livre, na
       ordem do switchCourse fiel (load, depois troca). */
    registrarReal('sondaQuadroPend', 'início da sonda do quadro');
    try {
      const materiaVisivel = (document.body?.innerText || '').includes('Estudo (B.1)');
      registrarReal('sondaQuadroPend', `guarda sintetica visivel=${materiaVisivel ? 'sim' : 'NÃO'}`);
      if (!materiaVisivel) throw new Error('guarda de isolamento: matéria sintética Estudo (B.1) não visível — abortando sem publicar');
      await esperarSonda(() => typeof globalThis.__summaB7?.ajudantes?.documentThemeCss === 'function', 30000);
      const planoPeca = {
        /* Sem toolCallId a peça publica sem pieceCallId e o host do
           quadro a filtra (cartao-atividades-shim); é a chamada que o
           tutor teria feito. */
        toolCallId: 'call-sonda-quadropend',
        kit: 'roteiro', titulo: 'Busca linear', arquivo: 'busca.js', linguagem: 'JavaScript',
        codigo: ['function busca(v, alvo) {', '  for (var i = 0; i < v.length; i++) {', '    if (v[i] === alvo) return i;', '  }', '  return -1;', '}'],
        entradas: {alvo: {valor: '5', rotulo: 'alvo'}},
        roteiro: 'function (k, e) { var v = k.vetor("v", [3, 1, 4, 1, 5]); k.linha(1, "comeca no indice 0"); v.marcar(0, "atual"); k.linha(3, "achou o 5 no indice 4"); v.marcar(4, "achado"); }',
        alternativeMarkdown: 'Busca linear passo a passo',
      };
      const publicado = await executarPedidoMesa({id: 'sonda-quadropend', conversa: sessaoAtualVar.id, kind: 'piece-publish', ...planoPeca});
      registrarReal('sondaQuadroPend', `publicada id=${publicado?.id} v=${publicado?.version} titulo=${publicado?.title}`);
      const botao = [...document.querySelectorAll('.activity-card button')]
        .find((b) => /abrir no quadro/i.test(b.textContent || ''));
      registrarReal('sondaQuadroPend', `card botao quadro=${botao ? 'visivel' : 'ausente'}`);
      if (botao) {
        botao.click();
      } else {
        registrarReal('sondaQuadroPend', 'card ausente: host direto + aba Livre');
        await window.desk.quadroOpenFromCourse(publicado.id);
        /* Alinha o escopo do host ANTES da pintura: selecionar a sessão nova
           no menu do título faz o `activityList` já nascer com a conversa da
           cópia (a primeira busca do quadro é cacheada por conversa). */
        document.querySelector('#session-title')?.click();
        await esperarSonda(() => [...document.querySelectorAll('[role="menuitem"], [role="option"], [role="menu"] button, [class*="pop"] button')]
          .some((b) => b.offsetParent !== null && /Conversa/.test(b.textContent || '')), 15000).catch(() => {});
        const itemSessao = [...document.querySelectorAll('[role="menuitem"], [role="option"], [role="menu"] button, [class*="pop"] button')]
          .filter((b) => b.offsetParent !== null && /Conversa/.test(b.textContent || '')).pop();
        registrarReal('sondaQuadroPend', `sessao nova no menu: ${itemSessao?.textContent?.trim().slice(0, 24) || 'ausente'}`);
        itemSessao?.click();
        await new Promise((r) => setTimeout(r, 2000));
        const abaLivre = await esperarSonda(
          () => document.querySelector('#course-tabs button[data-id="mesa-free"]'), 15000)
          ? document.querySelector('#course-tabs button[data-id="mesa-free"]') : null;
        if (!abaLivre) throw new Error('aba Livre nao apareceu');
        abaLivre.click();
      }
      await esperarSonda(
        () => document.body?.classList.contains('workspace-free') || !!document.querySelector('#free-bar'), 20000);
      /* Hidratação da Livre é assíncrona (switchCourse→connect→quadro):
         esperar a peça pintada antes de logar, senão a foto sai no estado
         vazio transitório. */
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 500));
        const peca0 = document.querySelector('#quadro-piece');
        if (peca0 && !peca0.hidden && peca0.querySelector('.activity-slot')) break;
      }
      let abasQ = document.querySelectorAll('#quadro-tabs > *').length;
      if (abasQ === 0) {
        /* Corrida de hidratação: a pintura pode ter rodado com a sessão da
           mesa e nunca repetiu com a da Livre. Ida e volta por gestos reais
           (aba Estudo → aba Livre) força a pintura com a sessão certa. */
        registrarReal('sondaQuadroPend', 'primeira tentativa sem abas: retry Estudo->Livre');
        const abaEstudo = document.querySelector('#course-tabs button[data-id="curso-b1"]');
        if (abaEstudo) {
          abaEstudo.click();
          await esperarSonda(() => !document.body?.classList.contains('workspace-free'), 20000).catch(() => {});
          document.querySelector('#course-tabs button[data-id="mesa-free"]')?.click();
          for (let i = 0; i < 60; i++) {
            await new Promise((r) => setTimeout(r, 500));
            const peca1 = document.querySelector('#quadro-piece');
            if (peca1 && !peca1.hidden && peca1.querySelector('.activity-slot')) break;
          }
          abasQ = document.querySelectorAll('#quadro-tabs > *').length;
        }
      }
      if (document.querySelectorAll('#quadro-tabs > *').length === 0) {
        /* Último nudge por gesto real: reabrir a sessão livre pelo menu do
           título da conversa (#session-title) força novo loadCourse com a
           sessão da Livre e nova pintura do quadro. */
        const tituloSessao = document.querySelector('#session-title');
        registrarReal('sondaQuadroPend', `nudge sessao titulo=${tituloSessao?.textContent?.trim() || 'sem'}`);
        tituloSessao?.click();
        await new Promise((r) => setTimeout(r, 1500));
        const itens = [...document.querySelectorAll('[role="menuitem"], [role="option"], [role="menu"] button, [class*="pop"] button')]
          .filter((b) => b.offsetParent !== null && (b.textContent || '').trim());
        registrarReal('sondaQuadroPend', `nudge sessao itens=${itens.length} ${itens.map((b) => b.textContent.trim().slice(0, 24)).join('|')}`);
        const alvo = itens[itens.length - 1];
        if (alvo) alvo.click();
        for (let i = 0; i < 40; i++) {
          await new Promise((r) => setTimeout(r, 500));
          const peca2 = document.querySelector('#quadro-piece');
          if (peca2 && !peca2.hidden && peca2.querySelector('.activity-slot')) break;
        }
        abasQ = document.querySelectorAll('#quadro-tabs > *').length;
      }
      const tvF = document.querySelector('#quadro-tabs')?.innerText || '';
      const pecaQ = document.querySelector('#quadro-piece');
      registrarReal('sondaQuadroPend', `livre apos clique inner=${window.innerWidth}x${window.innerHeight} pecaVisivel=${tvF.includes('Busca linear') ? 'sim' : 'NAO'} abas=${abasQ} pecaHidden=${pecaQ ? String(pecaQ.hidden) : 'sem'} body=${document.body?.className || ''}`);
    } catch (erroQuadro) {
      registrarReal('sondaQuadroPend', `erro: ${erroQuadro instanceof Error ? erroQuadro.message : String(erroQuadro)}`);
    }
    return;
  }
  const alternador = await esperarSonda(() => document.querySelector('#sidechat-toggle'))
    ? document.querySelector('#sidechat-toggle') : null;
  if (!alternador) { registrarChamada('sondaLado', 'alternador do lateral não apareceu'); return; }
  /* O clique antes de a área de apoio ficar pronta é ignorado em silêncio
     (`supportState.ready`); repetir até o painel montar. E se o estado
     restaurado já abriu o painel, não clicar: o alternador FECHA o que
     está aberto e a sonda derrubaria a própria prova. */
  await esperarSonda(() => document.querySelector('#sidechat-prompt'), 3000);
  let caixa = document.querySelector('#sidechat-prompt');
  for (let tentativa = 0; tentativa < 14 && !caixa; tentativa += 1) {
    alternador.click();
    caixa = await esperarSonda(() => document.querySelector('#sidechat-prompt'), 2000)
      ? document.querySelector('#sidechat-prompt') : null;
  }
  if (!caixa) { registrarChamada('sondaLado', 'caixa do lateral não montou'); return; }
  /* O clique único pode cair antes de o apoio ficar pronto
     (supportState.ready) e ser ignorado em silêncio — a pergunta fica
     digitada e o turno nunca ocupa (visto na varredura, 14/12).
     Repetir até o turno ocupar, re-preenchendo a caixa a cada volta:
     um clique pode esvaziar a caixa e ainda assim não ocupar (a troca
     de sessão do connect re-escopa o lateral no meio do envio e o
     turno se perde — medido na varredura G3, 14/12, mensagens=0). */
  /**
   * Lê o texto da caixa corrente (o nó pode ser remontado na troca de
   * sessão; a referência antiga esvaziaria em silêncio).
   * @param {Element} campo @returns {string}
   */
  const textoCaixa = (campo) => ('value' in campo
    ? String(/** @type {HTMLTextAreaElement} */ (campo).value || '')
    : String(campo.textContent || ''));
  /* O turno do fake pode liquidar entre duas sondagens de ocupado
     (200 ms): o laço então reenvia e empilha turnos (medido em 15/12:
     12 turnos). Parar também quando as mensagens novas pintaram. */
  const mensagensAntes = document.querySelectorAll('#sidechat-messages .sidechat-msg').length;
  const turnoPintado = () => document.querySelectorAll('#sidechat-messages .sidechat-msg').length >= mensagensAntes + 2;
  let enviosLateral = 0;
  while (enviosLateral < 12 && !lateral.tradutorOcupado() && !turnoPintado()) {
    enviosLateral += 1;
    caixa = document.querySelector('#sidechat-prompt') || caixa;
    if (!textoCaixa(caixa).includes('o que é limite?')) {
      preencherCampoSonda(caixa, 'o que é limite?');
    }
    document.querySelector('#sidechat-send')?.click();
    await esperarSonda(() => lateral.tradutorOcupado() || turnoPintado(), 3000);
  }
  registrarReal('sondaLado', `envio tentativas=${enviosLateral} ocupado=${lateral.tradutorOcupado()}`);
  /* Sonda de DOM da B.11 fatia 8 ANTES da espera do turno: o chip nasce
     no renderEngine da abertura e não muda com a resposta; medir aqui
     garante a linha mesmo se a espera estourar. */
  await new Promise((resolver) => setTimeout(resolver, 1200));
  const chipSonda = document.querySelector('#sidechat-engine');
  const cabecaSonda = document.querySelector('.sidechat-head');
  registrarReal('sondaLado', `chip texto=${chipSonda?.textContent ?? '<ausente>'} hidden=${chipSonda?.hidden} display=${chipSonda ? getComputedStyle(chipSonda).display : '<ausente>'} cabecaLargura=${cabecaSonda?.clientWidth}`);
  await esperarTurnoSonda(() => lateral.tradutorOcupado());
  registrarReal('sondaLado', 'turno do lateral liquidado');
  if (modo === 'detach') {
    await new Promise((resolver) => setTimeout(resolver, 500));
    document.querySelector('#sidechat-detach')?.click();
    await new Promise((resolver) => setTimeout(resolver, 2500));
    registrarReal('sondaLado', 'clique de soltar feito');
  }
}

/* B.11 D2/D3: sonda dos gestos novos pela mesma API `window.desk` que o
   renderer fiel chama (freeSaveMaterial/freeAddMaterial/freePromote):
   gerar o PDF do material, copiar para o curso sintético e promover a
   sessão a matéria nova na pasta escolhida pela costura de prova. Sem
   SUMMA_NATIVO_LADO_PROVA=d2d3 nada disto roda. */
async function sondarProvaD2D3() {
  registrarReal('sondaD2D3', 'início');
  const pronto = await esperarSonda(() => livreSessoes.ativo() !== null, 45000);
  registrarReal('sondaD2D3', `sessão livre ativa: ${pronto ? 'sim' : 'NÃO'}`);
  if (!pronto) return;
  const desk = /** @type {any} */ (window).desk;
  const paragrafo = 'Óptica geométrica estuda a propagação retilínea da luz, a reflexão em espelhos planos e esféricos e a refração em lentes, com diagramas de raios que mostram a formação de imagens reais e virtuais.';
  /** @type {string[]} */
  const partes = ['# Aula de prova: óptica geométrica', ''];
  for (let i = 1; i <= 60; i++) {
    if (i % 15 === 1) partes.push(`## Parte ${Math.ceil(i / 15)}`, '');
    partes.push(`${paragrafo} (${i})`, '');
  }
  const markdownLongo = partes.join('\n');
  try {
    const salvo = await desk.freeSaveMaterial({markdown: markdownLongo, title: 'Aula de óptica'});
    registrarReal('sondaD2D3', `D2 ok material=${salvo.material?.name} bytes=${salvo.material?.bytes}`);
  } catch (erro) {
    registrarReal('sondaD2D3', `D2 ERRO ${erro instanceof Error ? erro.message : String(erro)}`);
  }
  try {
    const adicionado = await desk.freeAddMaterial({materialId: 'Aula-base.pdf', courseId: 'curso-b1'});
    registrarReal('sondaD2D3', `D3-cópia ok material=${adicionado.material?.name}`);
  } catch (erro) {
    registrarReal('sondaD2D3', `D3-cópia ERRO ${erro instanceof Error ? erro.message : String(erro)}`);
  }
  try {
    const promovido = await desk.freePromote({name: 'Física Nova'});
    registrarReal('sondaD2D3', `D3-promoção ok created=${promovido.created} course=${promovido.course?.id || ''}`);
  } catch (erro) {
    registrarReal('sondaD2D3', `D3-promoção ERRO ${erro instanceof Error ? erro.message : String(erro)}`);
  }
  registrarReal('sondaD2D3', 'fim');
}

/* Fatia pdf-escala: a MESMA matéria dos 60 parágrafos da sonda d2d3
   (intacta, mesmas quebras em jogo) seguida de calibração de linhas:
   3 parágrafos por classe alvo (1, 2, 3 e 10 linhas), numerados de
   101 em diante. O medidor scripts/medir-pdf-material.mjs classifica
   cada parágrafo pelo número de linhas REAL no PDF. Sem
   SUMMA_NATIVO_LADO_PROVA=pdfescala nada disto roda. */
async function sondarProvaPdfEscala() {
  registrarReal('sondaPdfEscala', 'início');
  const pronto = await esperarSonda(() => livreSessoes.ativo() !== null, 45000);
  registrarReal('sondaPdfEscala', `sessão livre ativa: ${pronto ? 'sim' : 'NÃO'}`);
  if (!pronto) return;
  const desk = /** @type {any} */ (window).desk;
  const paragrafo = 'Óptica geométrica estuda a propagação retilínea da luz, a reflexão em espelhos planos e esféricos e a refração em lentes, com diagramas de raios que mostram a formação de imagens reais e virtuais.';
  /** @type {string[]} */
  const partes = ['# Aula de prova: óptica geométrica', ''];
  for (let i = 1; i <= 60; i++) {
    if (i % 15 === 1) partes.push(`## Parte ${Math.ceil(i / 15)}`, '');
    partes.push(`${paragrafo} (${i})`, '');
  }
  partes.push('## Calibração de linhas', '');
  const alvos = [[1, 6], [2, 20], [3, 32], [10, 148]];
  let numero = 100;
  for (const [, palavras] of alvos) {
    for (let repeticao = 0; repeticao < 3; repeticao++) {
      numero++;
      partes.push(`${Array(palavras).fill('óptica').join(' ')} (${numero})`, '');
    }
  }
  try {
    const salvo = await desk.freeSaveMaterial({markdown: partes.join('\n'), title: 'Aula de óptica'});
    registrarReal('sondaPdfEscala', `ok material=${salvo.material?.name} bytes=${salvo.material?.bytes}`);
  } catch (erro) {
    registrarReal('sondaPdfEscala', `ERRO ${erro instanceof Error ? erro.message : String(erro)}`);
  }
  registrarReal('sondaPdfEscala', 'fim');
}

/* B.11 export-where: sonda do diálogo de exportar (par fiel×porte da
   DECISÃO nº 1 das capturas-porte). Clica o item real Exportar do menu
   ⋯; com o diálogo nativo de salvar aberto o toast só vem depois do
   Salvar externo (o script de prova fotografa o painel e salva por
   gesto). Antes do clique registra a barra da mesa — texto do "agora"
   do Plano e selo do Caderno — para a prova conferir a mesa limpa
   equivalente à fiel. Guarda dura: sem a matéria sintética visível,
   aborta sem clicar nada. */
async function sondarProvaExportPend() {
  registrarReal('sondaExportPend', 'início');
  try {
    const mais = await esperarSonda(() => document.querySelector('#chat-more'), 30000)
      ? document.querySelector('#chat-more') : null;
    if (!mais) { registrarReal('sondaExportPend', 'erro: #chat-more não apareceu'); return; }
    await esperarSonda(() => (document.body?.innerText || '').includes('Estudo (B.1)'), 30000);
    const materiaVisivel = (document.body?.innerText || '').includes('Estudo (B.1)');
    registrarReal('sondaExportPend', `guarda sintetica visivel=${materiaVisivel ? 'sim' : 'NÃO'}`);
    if (!materiaVisivel) return;
    await esperarSonda(() => document.querySelector('.study-plan-now'), 30000);
    const planoAgora = (document.querySelector('.study-plan-now')?.textContent || '').trim();
    const seloCaderno = (document.querySelector('#review-count')?.textContent || '').trim();
    const seloVisivel = document.querySelector('#review-tab')?.classList.contains('has-items') === true;
    registrarReal('sondaExportPend', `barra mesa planoAgora=${JSON.stringify(planoAgora)} cadernoSelo=${JSON.stringify(seloCaderno)} seloVisivel=${seloVisivel ? 'sim' : 'não'}`);
    mais.click();
    const acharItem = () => [...document.querySelectorAll('#chat-more-pop button')]
      .find((b) => /export/i.test(b.textContent || ''));
    const item = await esperarSonda(() => acharItem(), 15000) ? acharItem() : null;
    registrarReal('sondaExportPend', `item exportar=${item ? 'visível' : 'ausente'}`);
    if (!item) return;
    item.click();
    registrarReal('sondaExportPend', 'item clicado');
    await esperarSonda(() => (document.querySelector('#toast')?.textContent || '').trim().length > 0, 90000);
    const toast = (document.querySelector('#toast')?.textContent || '').trim().slice(0, 220);
    registrarReal('sondaExportPend', `toast=${JSON.stringify(toast)}`);
  } catch (erroExport) {
    registrarReal('sondaExportPend', `erro: ${erroExport instanceof Error ? erroExport.message : String(erroExport)}`);
  }
}

/* B.11 par visual openImage: sonda que chama o método público real
   `desk.openImage` sobre o PNG sintético semeado pelo roteiro de
   captura em `<dirCasca>/saida/figura-openimage.png` (o lado fiel abre
   o mesmo arquivo sob `<runtime>/learning/`). Guarda dura: sem a
   matéria sintética visível, não chama nada. Só roda com
   SUMMA_NATIVO_LADO_PROVA=openimagepar; em produção, nada. */
async function sondarProvaOpenImagePar() {
  registrarReal('sondaOpenImagePar', 'início');
  try {
    await esperarSonda(() => (document.body?.innerText || '').includes('Estudo (B.1)'), 30000);
    const materiaVisivel = (document.body?.innerText || '').includes('Estudo (B.1)');
    registrarReal('sondaOpenImagePar', `guarda sintetica visivel=${materiaVisivel ? 'sim' : 'NÃO'}`);
    if (!materiaVisivel) return;
    const dir = await esperarSonda(() => configCasca?.dir, 30000) ? String(configCasca?.dir || '') : '';
    if (!dir) { registrarReal('sondaOpenImagePar', 'erro: dirCasca vazio (casca_config sem dir)'); return; }
    const caminho = `${dir}/saida/figura-openimage.png`;
    await (/** @type {any} */ (globalThis).desk).openImage(caminho);
    registrarReal('sondaOpenImagePar', `abriu caminho=${caminho}`);
  } catch (erroAbrir) {
    registrarReal('sondaOpenImagePar', `erro: ${erroAbrir instanceof Error ? erroAbrir.message : String(erroAbrir)}`);
  }
}

/* B.11 par visual attachChatPDF: sonda que entrega o arquivo sintético
   à bandeja do chat pela MESMA entrega do drop nativo (`tratarPdfSoltado`
   → `alvoDropChatPdf` → `despacharDropPdfSolto` sobre `#chat`), para o
   handler fiel do renderer (`addAttachments`) chamar o método real
   `desk.attachChatPDF` (validar → contar → conceder no Rust) e o chip
   aparecer no composer. O gesto imagem (`attachparimg`) entrega um File
   com os bytes lidos por `desk.readImage` pelo mesmo drop DOM — imagem
   solta pelo SO não é roteada pelo porte (DECISÃO R4 nº 6), limite da
   foto. Guarda dura: sem a matéria sintética visível, não entrega nada.
   Só roda com SUMMA_NATIVO_LADO_PROVA=attachpar|attachparimg. */
async function sondarProvaAttachPar(modo) {
  registrarReal('sondaAttachPar', 'início');
  try {
    await esperarSonda(() => (document.body?.innerText || '').includes('Estudo (B.1)'), 30000);
    const materiaVisivel = (document.body?.innerText || '').includes('Estudo (B.1)');
    registrarReal('sondaAttachPar', `guarda sintetica visivel=${materiaVisivel ? 'sim' : 'NÃO'}`);
    if (!materiaVisivel) return;
    const dir = await esperarSonda(() => configCasca?.dir, 30000) ? String(configCasca?.dir || '') : '';
    if (!dir) { registrarReal('sondaAttachPar', 'erro: dirCasca vazio (casca_config sem dir)'); return; }
    const chat = document.querySelector('#chat');
    if (!chat) { registrarReal('sondaAttachPar', 'erro: #chat ausente (bandeja sem alvo)'); return; }
    if (modo === 'attachparimg') {
      const nomePng = 'figura-sintetica.png';
      const caminhoPng = `${dir}/anexo-sintetico/${nomePng}`;
      const lida = await (/** @type {any} */ (globalThis).desk).readImage(caminhoPng);
      const dataUrl = String(lida?.dataUrl || '');
      if (!dataUrl.startsWith('data:image/')) { registrarReal('sondaAttachPar', `erro: readImage sem dataUrl em ${caminhoPng}`); return; }
      /* WKWebView rejeita fetch(data:) ("Load failed", medido na prova):
         decodifica o base64 à mão em bytes para o File do drop. */
      const bruto = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
      const bytes = Uint8Array.from(bruto, (c) => c.charCodeAt(0));
      const arquivo = new File([bytes], nomePng, {type: 'image/png'});
      const dt = new DataTransfer();
      dt.items.add(arquivo);
      chat.dispatchEvent(new DragEvent('drop', {bubbles: true, cancelable: true, dataTransfer: dt}));
      registrarReal('sondaAttachPar', `drop imagem entregue caminho=${caminhoPng}`);
    } else {
      const caminho = `${dir}/anexo-sintetico/aula-sintetica.pdf`;
      const rect = chat.getBoundingClientRect();
      const escala = globalThis.devicePixelRatio || 1;
      await tratarPdfSoltado({
        paths: [caminho],
        position: {x: (rect.left + rect.width / 2) * escala, y: (rect.top + rect.height / 2) * escala},
        scaleFactor: escala,
      });
      registrarReal('sondaAttachPar', `drop pdf entregue caminho=${caminho}`);
    }
    const nomeChip = modo === 'attachparimg' ? 'figura-sintetica.png' : 'aula-sintetica.pdf';
    const achou = await esperarSonda(() => {
      const caixa = document.querySelector('#attachments');
      if (!caixa || caixa.hidden) return false;
      /* Chip de PDF é texto; o de imagem é miniatura com o nome no alt. */
      return (caixa.textContent || '').includes(nomeChip)
        || [...caixa.querySelectorAll('img')].some((img) => (img.alt || '').includes(nomeChip));
    }, 30000);
    const textoChip = (document.querySelector('#attachments')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    registrarReal('sondaAttachPar', `chip visivel=${achou ? 'sim' : 'NÃO'} nome=${nomeChip} texto=${JSON.stringify(textoChip)}`);
  } catch (erroAttach) {
    registrarReal('sondaAttachPar', `erro: ${erroAttach instanceof Error ? erroAttach.message : String(erroAttach)}`);
  }
}

/* xournal-e2e: sonda do fluxo Conferir ponta a ponta com provedor real.
   Clica o botão REAL #check (`conferir()` → `captureReady` do Rust →
   `addAttachments` na bandeja), confere o chip da captura, exige que o
   modelo selecionado seja grátis de custo zero com imagem no catálogo
   do connect — sem isso NÃO envia —, escreve a pergunta no composer e
   clica Enviar; a resposta precisa ecoar o token sintético que só
   existe dentro da janela do Xournal++. Só roda com
   SUMMA_NATIVO_LADO_PROVA=xournale2e; em produção, nada. */
async function sondarProvaXournalE2e() {
  registrarReal('sondaXournalE2e', 'início');
  try {
    if (!await guardaSinteticaSonda('sondaXournalE2e')) return;
    const desk = (/** @type {any} */ (globalThis)).desk;
    /* Espera o connect do renderer assentar (o #check só habilita com a
       captura disponível): chamar o connect da sonda na largada corria
       com o serve aquecendo o catálogo e o HTTP loopback estourava o
       timeout de leitura (EAGAIN medido na 1ª corrida). */
    const checkPronto = await esperarSonda(() => {
      const botao = document.querySelector('#check');
      return botao instanceof HTMLButtonElement && !botao.disabled ? botao : false;
    }, 180000);
    if (!checkPronto) { registrarReal('sondaXournalE2e', 'erro: #check não habilitou (connect do renderer não assentou)'); return; }
    /* Connect antes de qualquer envio: o modelo da sessão precisa ser
       grátis de custo zero provado e aceitar imagem no catálogo anotado
       (o mesmo filtro da fiel); senão aborta sem gastar nada. Com
       retentativa curta: o primeiro fetch do catálogo pode falhar
       transitório mesmo com o serve de pé. */
    let carga = null;
    let erroConnect = null;
    for (let tentativa = 0; tentativa < 4 && !carga; tentativa++) {
      try { carga = await desk.connect(); } catch (erroTentativa) { erroConnect = erroTentativa; }
      if (!carga) await new Promise((r) => setTimeout(r, 15000));
    }
    if (!carga) {
      const detalhe = erroConnect instanceof Error ? erroConnect.message
        : erroConnect ? String(erroConnect) : 'connect resolveu sem carga';
      throw new Error(`connect da sonda falhou: ${detalhe}`);
    }
    const selecao = carga?.state?.model;
    const rotuloModelo = selecao?.provider ? `${selecao.provider}/${selecao.id}` : '(nenhum)';
    /* O connect fresco sai SEM o grátis do Zen (paridade com o
       pi-connect fiel); o catálogo completo é o do seletor
       (`lerCatalogoTutor` com keepFree) — é nele que custo zero e
       imagem se provam (medido: connect com 81, completo com 92). */
    const completo = await lerCatalogoTutor(true, {forcar: true}).catch(() => []);
    const achado = completo
      .find((/** @type {any} */ m) => m.provider === selecao?.provider && m.id === selecao?.id);
    const custoZero = achado?.cost?.input === 0 && achado?.cost?.output === 0;
    const aceitaImagem = Array.isArray(achado?.input) && achado.input.includes('image');
    registrarReal('sondaXournalE2e',
      `connect modelo=${rotuloModelo} gratis=${achado?.free?.is === true} custoZero=${custoZero} imagem=${aceitaImagem} modelos=${completo.length}`);
    if (!selecao?.provider || !custoZero || !aceitaImagem) {
      registrarReal('sondaXournalE2e', 'erro: modelo não é grátis custo-zero com imagem; envio abortado antes do prompt');
      return;
    }
    /* O #check habilita com `captureOk && !busy`; o connect da sonda
       pode terminar com o renderer ocupado de novo (a 1ª corrida da
       retomada clicou nesse meio-tempo e o `conferir()` saiu pela
       guarda silenciosa de busy, sem chamar o captureReady). Por isso
       a espera se repete logo antes do clique, e o motivo do botão
       (title) vai para o log. */
    const checkDeNovo = await esperarSonda(() => {
      const botao = document.querySelector('#check');
      return botao instanceof HTMLButtonElement && !botao.disabled ? botao : false;
    }, 180000);
    const botaoCheck = checkDeNovo ? document.querySelector('#check') : null;
    if (!botaoCheck) {
      const botaoParado = document.querySelector('#check');
      registrarReal('sondaXournalE2e',
        `erro: #check não reabilitou antes do clique titulo=${JSON.stringify(botaoParado?.title || '')} classe=${JSON.stringify(botaoParado?.className || '')} mensagens=${(document.querySelector('#messages')?.textContent || '').trim().length}`);
      return;
    }
    registrarReal('sondaXournalE2e', `antes do clique: titulo=${JSON.stringify(botaoCheck.title || '')}`);
    /* Até 3 cliques reais: a listagem de janelas pode não ver a janela
       do Xournal++ num instante sob contenção (a decisão sai
       `ausente` e nada anexa — medido na corrida escura da retomada,
       com o captureReady direto achando a janela em seguida). Uma
       pessoa clicaria de novo; o chip do sucesso é o mesmo. */
    let achouChip = false;
    for (let tentativaCliq = 1; tentativaCliq <= 3 && !achouChip; tentativaCliq++) {
      if (tentativaCliq > 1) {
        const botaoRe = document.querySelector('#check');
        registrarReal('sondaXournalE2e',
          `sem chip na tentativa ${tentativaCliq - 1}: titulo=${JSON.stringify(botaoRe?.title || '')} desabilitado=${botaoRe instanceof HTMLButtonElement ? botaoRe.disabled : '?'}`);
        await esperarSonda(() => {
          const botao = document.querySelector('#check');
          return botao instanceof HTMLButtonElement && !botao.disabled ? botao : false;
        }, 120000);
      }
      document.querySelector('#check')?.click();
      achouChip = await esperarSonda(() => {
        const caixa = document.querySelector('#attachments');
        if (!caixa || caixa.hidden) return false;
        return (caixa.textContent || '').includes('xournal.png')
          || [...caixa.querySelectorAll('img')].some((img) => (img.alt || '').includes('xournal.png'));
      }, 60000);
    }
    const textoChip = (document.querySelector('#attachments')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    registrarReal('sondaXournalE2e', `chip visivel=${achouChip ? 'sim' : 'NÃO'} texto=${JSON.stringify(textoChip)}`);
    if (!achouChip) {
      /* Diagnóstico do caminho real: se o captureReady direto lista e
         captura, a recusa foi do clique (guarda do renderer); se ele
         falha, o defeito é da captura (permissão/janela). */
      try {
        const direto = await desk.captureReady();
        registrarReal('sondaXournalE2e',
          `diagnostico apos clique sem chip: app=${String(direto?.app || '')} absent=${direto?.absent === true} dataUrlChars=${typeof direto?.dataUrl === 'string' ? direto.dataUrl.length : 0} tituloBotao=${JSON.stringify(document.querySelector('#check')?.title || '')}`);
      } catch (erroDireto) {
        registrarReal('sondaXournalE2e', `diagnostico apos clique sem chip: erro=${erroDireto instanceof Error ? erroDireto.message : String(erroDireto)}`);
      }
      return;
    }
    const campo = await esperarSonda(() => document.querySelector('#composer-field'), 30000)
      ? document.querySelector('#composer-field') : null;
    if (!campo) { registrarReal('sondaXournalE2e', 'erro: #composer-field ausente'); return; }
    preencherCampoSonda(campo, 'O que está escrito na imagem anexada? Transcreva exatamente o texto visível, sem inventar nada.');
    const enviar = await esperarSonda(() => botaoEnviarSonda(campo, ['#send', '.composer-send', 'button.primary']), 120000)
      ? botaoEnviarSonda(campo, ['#send', '.composer-send', 'button.primary']) : null;
    if (!enviar) { registrarReal('sondaXournalE2e', 'erro: botão Enviar não habilitou'); return; }
    enviar.click();
    registrarReal('sondaXournalE2e', 'envio clicado');
    /* Resposta FINAL: o token pode aparecer antes no diário de raciocínio
       (fora da bolha, medido na corrida escura); por isso exige o token no
       corpo da bolha do assistente E o turno liquidado (`#stop` oculto). */
    const textoRespostaFinal = () => [...document.querySelectorAll('#messages article.message.assistant .body')]
      .map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim())
      .filter(Boolean).join(' | ');
    const turnoOcupado = () => {
      const parar = document.querySelector('#stop');
      return parar instanceof HTMLElement && !parar.hidden;
    };
    const respondeu = await esperarSonda(
      () => !turnoOcupado() && /7429/.test(textoRespostaFinal()), 360000);
    const trecho = textoRespostaFinal().slice(-300);
    registrarReal('sondaXournalE2e',
      `resposta-com-token=${respondeu ? 'sim' : 'NÃO'} ocupado=${turnoOcupado() ? 'sim' : 'não'} trecho=${JSON.stringify(trecho)}`);
  } catch (erroXournal) {
    registrarReal('sondaXournalE2e', `erro: ${erroXournal instanceof Error ? erroXournal.message : String(erroXournal)}`);
  }
}

/* Medição do catálogo OpenCode e do aceite de modelo (opencode-catalogo):
   roda com SUMMA_NATIVO_LADO_PROVA=catalogo. Espelha a sonda CDP da fiel:
   quatro connects, seleções ANTES do refresh do seletor, settings({})
   (refresh), seleções DEPOIS, e o texto do título/sufixo do plano no DOM.
   Grava o JSON compacto em `sonda-catalogo` nas guardadas. */
async function sondarProvaCatalogo() {
  registrarReal('sondaCatalogo', 'início');
  try {
    await esperarSonda(() => typeof (/** @type {any} */ (globalThis)).desk?.connect === 'function', 120000);
    const desk = /** @type {any} */ ((/** @type {any} */ (globalThis)).desk);
    const visivel = await esperarSonda(() => (document.body?.innerText || '').includes('Curso sintético'), 180000);
    registrarReal('sondaCatalogo', `guarda sintetica visivel=${visivel ? 'sim' : 'NÃO'}`);
    if (!visivel) return;
    await esperarSonda(() => document.querySelector('#model-indicator'), 120000).catch(() => false);
    /* Espera o connect do boot do renderer assentar (o título fica
       "Sessão de DD/MM, HH:MM" quando fillSessions roda): sem isso a sonda
       corre com o voo do boot e mede tela pela metade. */
    const tituloPronto = await esperarSonda(() => {
      const texto = document.querySelector('#session-title .session-title-text')?.textContent || '';
      return texto === 'Sessão' || texto.startsWith('Sessão de ') || /^(?:Sessão de|Sessão)(?: |$)/.test(texto);
    }, 240000).catch(() => false);
    registrarReal('sondaCatalogo', `bootTituloPronto=${tituloPronto ? 'sim' : 'NÃO'}`);
    await new Promise((resolver) => setTimeout(resolver, 1000));
    const compacto = (/** @type {any[]} */ lista) => (Array.isArray(lista) ? lista : []).map((m) => ({
      provider: m?.provider ?? null, id: m?.id ?? null, name: m?.name ?? null,
      variants: Array.isArray(m?.variants) ? m.variants : [], cost: m?.cost ?? null,
      contextWindow: m?.contextWindow ?? null, input: Array.isArray(m?.input) ? m.input : [],
      ...(m?.reasoning === true ? {reasoning: true} : {}), free: m?.free ?? null,
    }));
    const porProvedor = (/** @type {any[]} */ lista) => {
      /** @type {Record<string, number>} */
      const by = {};
      for (const m of Array.isArray(lista) ? lista : []) by[m.provider] = (by[m.provider] || 0) + 1;
      return by;
    };
    const livres = (/** @type {any[]} */ lista) => (Array.isArray(lista) ? lista : [])
      .filter((m) => m?.free?.is === true).map((m) => `${m.provider}/${m.id}`);
    /** @type {Array<Record<string, unknown>>} */
    const connects = [];
    let ultimoConnect = null;
    const chamada = async (/** @type {() => Promise<any>} */ fn, /** @type {number} */ tentativas = 4) => {
      let erro = null;
      for (let t = 0; t < tentativas; t++) {
        try { return {ok: true, valor: await fn()}; } catch (e) {
          erro = String(/** @type {any} */ (e)?.message || e);
          if (!/Resource temporarily unavailable|timed out|timeout/i.test(erro)) break;
          await new Promise((resolver) => setTimeout(resolver, 4000));
        }
      }
      return {ok: false, erro};
    };
    for (let i = 0; i < 4; i++) {
      const r = await chamada(() => desk.connect());
      const c = r.ok ? r.valor : null;
      const lista = Array.isArray(c?.models) ? c.models : [];
      if (Array.isArray(c?.models)) ultimoConnect = c;
      connects.push({i, count: lista.length, by: porProvedor(lista), free: livres(lista), erro: r.ok ? null : r.erro});
      registrarReal('sondaCatalogo', `connect ${i} modelos=${lista.length}${r.ok ? '' : ' erro'}`);
      await new Promise((resolver) => setTimeout(resolver, 4000));
    }
    const candidatos = [
      'opencode/nemotron-3.5-super-vl-free',
      'opencode/deepseek-v4.1-flash-free',
      'opencode/muse-ember-1.1-free',
      'opencode/hy4-flash-free',
      'opencode/mimo-v2.6-flash-free',
      'opencode-go/subq-savant-1.4-free',
      'opencode/subq-savant-1.4-free',
    ];
    const selecionar = async (/** @type {string} */ candidato) => {
      const corte = candidato.indexOf('/');
      const provider = candidato.slice(0, corte);
      const id = candidato.slice(corte + 1);
      const r = await chamada(() => desk.settings({model: {provider, id}}));
      if (r.ok) return {modelo: candidato, ok: true, stateModel: r.valor?.state?.model ?? null};
      return {modelo: candidato, ok: false, erro: r.erro};
    };
    /** @type {Array<Record<string, unknown>>} */
    const antesDoRefresh = [];
    for (const candidato of candidatos) antesDoRefresh.push(await selecionar(candidato));
    const refresh = await chamada(() => desk.settings({}));
    const s = refresh.ok ? refresh.valor : {erro: refresh.erro};
    const depoisDoRefresh = [];
    for (const candidato of candidatos) depoisDoRefresh.push(await selecionar(candidato));
    const dom = {
      sessionTitle: document.querySelector('#session-title')?.textContent?.trim() || '',
      planTrigger: document.querySelector('.study-plan-trigger')?.textContent?.trim() || '',
      planNow: document.querySelector('.study-plan-now')?.textContent?.trim() || '',
      planHidden: document.querySelector('#study-plan-menu')?.hidden ?? null,
      planTip: document.querySelector('.study-plan-trigger')?.getAttribute('data-tip') || '',
    };
    const dados = {
      locale: navigator.language || '',
      connects,
      connectModels: compacto(ultimoConnect?.models || []),
      connectState: ultimoConnect?.state ?? null,
      connectSession: ultimoConnect?.session ?? null,
      connectSessions: ultimoConnect?.sessions ?? null,
      antesDoRefresh,
      settingsRefresh: {
        count: Array.isArray(s?.models) ? s.models.length : 0,
        by: porProvedor(Array.isArray(s?.models) ? s.models : []),
        free: livres(Array.isArray(s?.models) ? s.models : []),
        models: compacto(Array.isArray(s?.models) ? s.models : []),
        state: s?.state ?? null, levels: s?.levels ?? null,
        session: s?.session ?? null, sessions: s?.sessions ?? null, erro: s?.erro || null,
      },
      depoisDoRefresh,
      dom,
    };
    const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(dados))));
    await invoke('casca_ggb_guardados_gravar', {
      chave: 'sonda-catalogo',
      itens: [{origin: 'student', b64, at: Date.now()}],
    });
    registrarReal('sondaCatalogo', `gravado b64=${b64.length} connect=${dados.connects.map((c) => c.count).join(',')} refresh=${dados.settingsRefresh.count}`);
    registrarReal('sondaCatalogo', 'fim');
  } catch (erroCatalogo) {
    registrarReal('sondaCatalogo', `erro: ${erroCatalogo instanceof Error ? erroCatalogo.message : String(erroCatalogo)}`);
  }
}

/* B.11 capturas-followup: sondas dos pares visuais pendentes de R1
   (diálogo "Fim do dia"), R11 (cartão de nota "Guardar") e R8 (imagem
   real do histórico). Cada sonda clica/espera só elementos reais do
   renderer sob a guarda sintética; em produção (sem a env), nada. */
async function guardaSinteticaSonda(nomeLog) {
  await esperarSonda(() => (document.body?.innerText || '').includes('Estudo (B.1)'), 30000);
  const visivel = (document.body?.innerText || '').includes('Estudo (B.1)');
  registrarReal(nomeLog, `guarda sintetica visivel=${visivel ? 'sim' : 'NÃO'}`);
  return visivel;
}

async function sondarProvaFimPar() {
  registrarReal('sondaFimPar', 'início');
  try {
    if (!await guardaSinteticaSonda('sondaFimPar')) return;
    const mais = await esperarSonda(() => document.querySelector('#chat-more'), 30000)
      ? document.querySelector('#chat-more') : null;
    if (!mais) { registrarReal('sondaFimPar', 'erro: #chat-more não apareceu'); return; }
    const acharItem = () => [...document.querySelectorAll('#chat-more-pop button')]
      .find((b) => /encerrar|end for today/i.test(b.textContent || ''));
    let item = null;
    const ate = Date.now() + 60000;
    while (Date.now() < ate && !item) {
      mais.click();
      item = await esperarSonda(() => acharItem(), 3000) ? acharItem() : null;
      if (!item) await new Promise((r) => setTimeout(r, 1000));
    }
    const botoes = [...document.querySelectorAll('#chat-more-pop button')]
      .map((b) => `${JSON.stringify((b.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40))}${b.hidden ? '(oculto)' : ''}`);
    registrarReal('sondaFimPar', `item encerrar=${item ? 'visível' : 'ausente'} popBotoes=${JSON.stringify(botoes)} popHidden=${document.querySelector('#chat-more-pop')?.hidden}`);
    if (!item) return;
    item.click();
    const abriu = await esperarSonda(() => document.querySelector('#end-day-dialog')?.open === true, 15000);
    registrarReal('sondaFimPar', `dialogo aberto=${abriu ? 'sim' : 'não'}`);
    if (!abriu) return;
    const onde = document.querySelector('#end-where');
    const prox = document.querySelector('#end-next');
    preencherCampoSonda(onde, 'Parei na página 3 dos limites.');
    preencherCampoSonda(prox, 'Refazer o exercício 2 amanhã.');
    registrarReal('sondaFimPar', `fimpar-dialog-aberto onde=${JSON.stringify(String(onde?.value || '').slice(0, 60))} prox=${JSON.stringify(String(prox?.value || '').slice(0, 60))}`);
  } catch (erroFim) {
    registrarReal('sondaFimPar', `erro: ${erroFim instanceof Error ? erroFim.message : String(erroFim)}`);
  }
}

async function sondarProvaNotaPar(guardar) {
  const nomeLog = guardar ? 'sondaNotaGuard' : 'sondaNotaPar';
  registrarReal(nomeLog, 'início');
  try {
    if (!await guardaSinteticaSonda(nomeLog)) return;
    const achou = await esperarSonda(() => document.querySelector('.note-card .note-save'), 90000);
    if (!achou) {
      let total = -1;
      let detalhe = '';
      try { total = (await (/** @type {any} */ (globalThis).desk).cardList())?.length ?? -1; }
      catch (erroLista) { total = -2; detalhe = `${erroLista instanceof Error ? erroLista.message : String(erroLista)}`.slice(0, 160); }
      const chavesNucleos = Object.keys(/** @type {any} */ (globalThis).__summaB7?.nucleos || {});
      registrarReal(nomeLog, `erro: cartão pendente ausente (cardList=${total} ${detalhe}, notas=${document.querySelectorAll('.note-card').length}, nucleos=${JSON.stringify(chavesNucleos)}, titulo=${JSON.stringify(document.querySelector('#session-title')?.textContent?.trim() || '')})`);
      return;
    }
    const cartao = document.querySelector('.note-card');
    const titulo = cartao?.querySelector('.quiz-title,.note-title')?.textContent?.trim() || '';
    registrarReal(nomeLog, `notapar-pendente titulo=${JSON.stringify(titulo)} guardar=${JSON.stringify(cartao.querySelector('.note-save')?.textContent?.trim() || '')}`);
    if (!guardar) return;
    cartao.querySelector('.note-save')?.click();
    const salvo = await esperarSonda(() => /Guardada em Notas/.test(document.querySelector('.note-card')?.textContent || ''), 30000);
    registrarReal(nomeLog, `notaguard-salvo=${salvo ? 'sim' : 'não'} texto=${JSON.stringify((document.querySelector('.note-card')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 180))}`);
  } catch (erroNota) {
    registrarReal(nomeLog, `erro: ${erroNota instanceof Error ? erroNota.message : String(erroNota)}`);
  }
}

async function sondarProvaHistPar() {
  registrarReal('sondaHistPar', 'início');
  try {
    if (!await guardaSinteticaSonda('sondaHistPar')) return;
    const pintar = () => {
      const span = document.querySelector('.history-media[data-history-media-id]');
      span?.scrollIntoView({block: 'center'});
      const img = [...document.querySelectorAll('img.shot')]
        .find((i) => i.complete && i.naturalWidth > 0 && String(i.getAttribute('src') || '').startsWith('data:'));
      return img || null;
    };
    const ok = await esperarSonda(() => !!pintar(), 120000);
    const img = pintar();
    const span = document.querySelector('.history-media[data-history-media-id]');
    registrarReal('sondaHistPar', `histpar-img-ok=${ok ? 'sim' : 'não'} natural=${img ? `${img.naturalWidth}x${img.naturalHeight}` : '0x0'} spanPendente=${span ? span.dataset.historyMediaState || '' : 'nenhum'} shots=${document.querySelectorAll('img.shot').length}`);
  } catch (erroHist) {
    registrarReal('sondaHistPar', `erro: ${erroHist instanceof Error ? erroHist.message : String(erroHist)}`);
  }
}

/* B.11 par visual R3 (backup/share): sonda que clica os botões REAIS do
   painel de backup byte-fiel (#mesa-backup-panel), na ordem dos fluxos
   visíveis que a R3 portou — painel, criar backup, listar versões,
   verificar, prévia de restauração, aplicar (confirmação nativa no
   meio), compartilhar, exportar matéria, importar com prévia e
   confirmar. Cada etapa é confirmada no DOM (região viva do painel),
   registrada como `etapa <nome> pronta` e seguida de pausa de 10 s
   para o roteiro externo fotografar a janela antes do próximo clique;
   nos dois momentos em que um diálogo NATIVO do sistema bloqueia o
   fluxo (confirmação de restaurar e pickers de importar), registra
   `confirmando restaurar` / `importar-clicando` ANTES do clique para o
   roteiro externo dirigir o diálogo. Guarda dura: sem a matéria
   sintética visível, não clica nada. Só roda com
   SUMMA_NATIVO_LADO_PROVA=backuppar; em produção, nada. */
async function sondarProvaBackupPar() {
  registrarReal('sondaBackupPar', 'início');
  try {
    await esperarSonda(() => (document.body?.innerText || '').includes('Estudo (B.1)'), 45000);
    const materiaVisivel = (document.body?.innerText || '').includes('Estudo (B.1)');
    registrarReal('sondaBackupPar', `guarda sintetica visivel=${materiaVisivel ? 'sim' : 'NÃO'}`);
    if (!materiaVisivel) return;
    const dormirSonda = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
    const PAUSA_ETAPA_MS = 10000;
    const dialogo = () => document.querySelector('#mesa-backup-panel');
    const textoVivo = () => [...document.querySelectorAll('[data-bkp-live]')]
      .map((el) => el.textContent || '').join(' ');
    /**
     * @param {string} nome @param {() => unknown} condicao
     * @param {number} [limiteMs]
     */
    const etapa = async (nome, condicao, limiteMs = 90000) => {
      const ok = await esperarSonda(condicao, limiteMs);
      registrarReal('sondaBackupPar', `etapa ${nome} pronta ok=${ok ? 'sim' : 'NÃO'} vivo=${JSON.stringify(textoVivo().trim().slice(0, 120))}`);
      if (!ok) throw new Error(`etapa ${nome} não confirmou no DOM`);
      await dormirSonda(PAUSA_ETAPA_MS);
    };
    /**
     * @param {string} seletor @param {string} rotulo
     * @returns {Promise<boolean>}
     */
    const clicar = async (seletor, rotulo) => {
      const achou = await esperarSonda(() => document.querySelector(seletor), 30000);
      const alvo = document.querySelector(seletor);
      if (!achou || !alvo) {
        registrarReal('sondaBackupPar', `erro: alvo ausente ${rotulo} (${seletor})`);
        return false;
      }
      alvo.click();
      registrarReal('sondaBackupPar', `clicou ${rotulo}`);
      return true;
    };
    /* Abre o painel pelo caminho público: Configurações → Backup. */
    if (!await clicar('#settings-trigger', 'Configurações')) return;
    if (!await clicar('#settings-tabs [data-sec="dados"]', 'Dados e backup')) return;
    await etapa('painel', () => /** @type {HTMLButtonElement | null} */ (document.querySelector('#cfg-bk-run'))?.disabled === false);
    if (!await clicar('#cfg-bk-run', 'Criar backup agora')) return;
    await etapa('criado', () => String(document.querySelector('#cfg-bk-now-note')?.textContent).includes('Backup concluído'));
    if (!await clicar('#cfg-bk-restore', 'Restaurar uma versão')) return;
    await etapa('restaurar', () => document.querySelector('[data-bkp-act="verificar"]') !== null);
    if (!await clicar('[data-bkp-act="verificar"]', 'Verificar versão')) return;
    await etapa('verificado', () => textoVivo().includes('Versão íntegra'));
    if (!await clicar('[data-bkp-act="previa"]', 'Prévia da restauração')) return;
    await etapa('previa', () => {
      const caixa = document.querySelector('[data-bkp-preview]');
      return caixa !== null && !caixa.classList.contains('mesa-bkp-hidden')
        && document.querySelector('[data-bkp-act="aplicar"]') !== null;
    });
    /* O clique em aplicar abre a confirmação NATIVA do host
       (casca_copia_confirmar_restauracao), que bloqueia até o roteiro
       externo clicar nela. */
    registrarReal('sondaBackupPar', 'confirmando restaurar (diálogo nativo a seguir)');
    if (!await clicar('[data-bkp-act="aplicar"]', 'Restaurar agora')) return;
    await etapa('aplicado', () => textoVivo().includes('Restaurado:'), 180000);
    if (!await clicar('[data-bkp-nav="compartilhar"]', 'nav Compartilhar')) return;
    await etapa('compartilhar', () => document.querySelector('#mesa-bkp-share-dest') !== null);
    if (!await clicar('[data-bkp-act="exportar"]', 'Exportar matéria')) return;
    await etapa('exportado', () => textoVivo().includes('Arquivo pronto:'));
    /* Importar abre dois pickers NATIVOS (arquivo .mesa-materia, depois
       pasta de destino); o roteiro externo os dirige por gestos. */
    registrarReal('sondaBackupPar', 'importar-clicando (pickers nativos a seguir)');
    if (!await clicar('[data-bkp-act="importar"]', 'Importar matéria')) return;
    await etapa('importar-previa', () => textoVivo().includes('Prévia pronta')
      && document.querySelector('[data-bkp-import]:not([hidden])') !== null, 180000);
    if (!await clicar('[data-bkp-act="importar-confirmar"]', 'Importar matéria (confirmação)')) return;
    await etapa('importado', () => /Importad[ao] em/.test(textoVivo()), 180000);
    registrarReal('sondaBackupPar', 'fim');
  } catch (erroBackup) {
    registrarReal('sondaBackupPar', `erro: ${erroBackup instanceof Error ? erroBackup.message : String(erroBackup)}`);
  }
}

/* B.11 D23 capturas: sonda do popover do celular (par fiel×porte da Foto
   do celular). Clica o botão REAL `#phone-photo` ao lado do Anexar; o
   renderer byte-fiel abre `#phone-pop` e chama `phoneStart` no shim,
   que sobe o servidor Rust e pinta o QR. Guarda dura: sem a matéria
   sintética visível, aborta sem clicar. O popover fica aberto para o
   script fotografar a janela; a URL lida do `#phone-address` é a que o
   script abre no navegador (a página do telefone). Só roda com
   SUMMA_NATIVO_LADO_PROVA=phonepop; em produção, nada. */
async function esperarPedidoSondaPhonePar(chave, limiteMs = 180000) {
  const limite = Date.now() + limiteMs;
  while (Date.now() < limite) {
    try {
      const lidos = await invoke('casca_ggb_guardados_ler', {chave});
      if (Array.isArray(lidos) && lidos.length > 0 && typeof lidos[0]?.b64 === 'string' && lidos[0].b64) return String(lidos[0].b64);
    } catch { /* costura ainda subindo */ }
    await new Promise((resolver) => setTimeout(resolver, 250));
  }
  return '';
}

/** Assenta o popover do Phone (transição @starting-style: opacity 1 sem transform). */
async function esperarPopoverPhoneParAssentar(limiteMs = 15000) {
  return esperarSonda(() => {
    const pop = document.querySelector('#phone-pop');
    const estilo = pop ? getComputedStyle(pop) : null;
    return !!estilo && estilo.opacity === '1' && estilo.transform === 'none';
  }, limiteMs);
}

async function sondarProvaPhonePop(despejarPar = false, medirFonte = false) {
  registrarReal('sondaPhonePop', 'início');
  try {
    await esperarSonda(() => (document.body?.innerText || '').includes('Estudo (B.1)'), 30000);
    const materiaVisivel = (document.body?.innerText || '').includes('Estudo (B.1)');
    registrarReal('sondaPhonePop', `guarda sintetica visivel=${materiaVisivel ? 'sim' : 'NÃO'}`);
    if (!materiaVisivel) return;
    const botao = await esperarSonda(() => {
      const el = /** @type {HTMLButtonElement|null} */ (document.querySelector('#phone-photo'));
      return el && !el.hidden ? el : false;
    }, 30000) ? /** @type {HTMLButtonElement|null} */ (document.querySelector('#phone-photo')) : null;
    if (!botao) { registrarReal('sondaPhonePop', 'erro: #phone-photo não apareceu'); return; }
    /* Assenta o boot antes do clique: o evento de boot
       `desk-conversation-changed` fecha o popover
       (`closePhonePop` → stop) se chegar logo após o clique — medido
       nesta fatia (phoneStart waiting e phoneStop 58 ms depois). Um
       humano clica com o app assentado; a sonda espera e, se o
       popover fechar no boot, abre de novo (o botão é alternância). */
    await new Promise((resolver) => setTimeout(resolver, 2500));
    let qrOk = false;
    let erroSemQr = false;
    for (let tentativa = 1; tentativa <= 3 && !qrOk; tentativa++) {
      botao.click();
      await esperarSonda(() => {
        if (document.querySelector('#phone-qr svg')) return true;
        if (!despejarPar) return false;
        /* phonepare com endereço forçado que falha localmente (error):
           o popover já pintou o estado desligado com "Ligar de novo"
           visível; não alterna o botão de novo (fecharia o popover). */
        const pop = document.querySelector('#phone-pop');
        const reiniciar = document.querySelector('#phone-restart');
        const visivelErro = !!(pop && !pop.hidden && reiniciar && !reiniciar.hidden);
        if (visivelErro) erroSemQr = true;
        return visivelErro;
      }, 8000);
      qrOk = !!document.querySelector('#phone-qr svg');
      if (!qrOk) {
        const estadoTentativa = (document.querySelector('#phone-state')?.textContent || '').trim();
        registrarReal('sondaPhonePop', `tentativa ${tentativa} sem QR estado=${JSON.stringify(estadoTentativa)}`);
        if (erroSemQr) break;
      }
    }
    const estado = (document.querySelector('#phone-state')?.textContent || '').trim();
    const endereco = (document.querySelector('#phone-address')?.textContent || '').trim();
    registrarReal('sondaPhonePop', `popover qr=${qrOk ? 'sim' : 'NÃO'} estado=${JSON.stringify(estado)} url=${endereco}`);
    /* Par estrutural do Phone (phone-par-estrutural): com o QR no ar,
       despeja a página inteira nas guardadas (chave sonda-phonepar) —
       o comparador recorta a subárvore #phone-pop pelo id despejado.
       Só no modo phonepare; phonepop (capturas) segue como estava. */
    if (despejarPar && qrOk) {
      /* Assentar antes do despejo: a transição de entrada do popover
         (@starting-style opacity 0 + --from-rise) faz o despejo colapsar
         o caminho (wrapper pulado, filhos com transform) só de um lado. */
      const assentou = await esperarSonda(() => {
        const pop = document.querySelector('#phone-pop');
        const estilo = pop ? getComputedStyle(pop) : null;
        return estilo && estilo.opacity === '1' && estilo.transform === 'none';
      }, 15000);
      registrarReal('sondaPhonePar', `phone-pop-assentado=${assentou ? 'sim' : 'NÃO'} opacidade=${getComputedStyle(document.querySelector('#phone-pop')).opacity}`);
      const despejo = despejarEstrutura();
      const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(despejo))));
      await invoke('casca_ggb_guardados_gravar', {
        chave: 'sonda-phonepar',
        itens: [{origin: 'student', b64, at: Date.now()}],
      });
      registrarReal('sondaPhonePar', `gravado b64=${b64.length} linhas=${despejo.linhas.length}`);
      registrarReal('sondaPhonePar', 'fim');
      /* Segundo despejo (phone-estados-sonda/phone-expired-sonda): depois do
         GET/POST no host em loopback (seen/received) ou da ociosidade real
         de 600 s sem pedido válido (expired), o harness grava o pedido em
         sonda-phonepar-2-pedido; espera o status do host e o texto do
         renderer pintarem e despeja o estado atual em sonda-phonepar-2. */
      const b64Pedido = await esperarPedidoSondaPhonePar('sonda-phonepar-2-pedido');
      if (b64Pedido) {
        /** @type {{estado?: string, texto?: string}} */
        let pedido = {};
        try { pedido = JSON.parse(decodeURIComponent(escape(atob(b64Pedido)))); } catch { pedido = {}; }
        const estadoPedido = String(pedido?.estado || '');
        const textoEsperado = String(pedido?.texto || '');
        let alcancou = false;
        let pintou = false;
        if (estadoPedido === 'expired') {
          /* Ociosidade real do host (1.5.3 `phone-host.cjs:157` com
             `core.idleMs()` 600000; porte `phone.rs:34,390`): sem GET/POST o
             host expira sozinho e o renderer pinta o texto de `#phone-state`
             quando o `phone-event` chega (`phone-photo.mjs:59-65,181-189`);
             a espera longa cobre os 600 s do host, sem flag nova. */
          const LIMITE_OCIOSIDADE_MS = 700000;
          pintou = textoEsperado
            ? await esperarSonda(() => (document.querySelector('#phone-state')?.textContent || '').trim() === textoEsperado, LIMITE_OCIOSIDADE_MS)
            : false;
          let status = null;
          try { status = await invoke('casca_phone_status'); } catch { status = null; }
          alcancou = !!pintou && status?.state === 'expired';
        } else {
          const esperarStatus = estadoPedido === 'received'
            ? (/** @type {any} */ s) => s?.state === 'received' && Number(s?.count) >= 1
            : (/** @type {any} */ s) => s?.state === 'waiting' && s?.seen === true;
          const limiteStatus = Date.now() + 30000;
          while (Date.now() < limiteStatus && !alcancou) {
            try { alcancou = !!esperarStatus(await invoke('casca_phone_status')); } catch { /* costura ainda subindo */ }
            if (!alcancou) await new Promise((resolver) => setTimeout(resolver, 200));
          }
          pintou = textoEsperado
            ? await esperarSonda(() => (document.querySelector('#phone-state')?.textContent || '').trim() === textoEsperado, 15000)
            : false;
        }
        registrarReal('sondaPhonePar', `estado-2=${estadoPedido || '?'} status=${alcancou ? 'sim' : 'NÃO'} texto=${pintou ? 'sim' : 'NÃO'}`);
        const assentou2 = await esperarPopoverPhoneParAssentar();
        registrarReal('sondaPhonePar', `phone-pop-assentado-2=${assentou2 ? 'sim' : 'NÃO'}`);
        await new Promise((resolver) => setTimeout(resolver, 300));
        const despejo2 = despejarEstrutura();
        const b642 = btoa(unescape(encodeURIComponent(JSON.stringify(despejo2))));
        await invoke('casca_ggb_guardados_gravar', {
          chave: 'sonda-phonepar-2',
          itens: [{origin: 'student', b64: b642, at: Date.now()}],
        });
        registrarReal('sondaPhonePar', `gravado2 b64=${b642.length} linhas=${despejo2.linhas.length}`);
        registrarReal('sondaPhonePar', 'fim2');
      }
    } else if (despejarPar && !qrOk) {
      /* Ramo sem QR do phonepare (estado error): o endereço forçado
         (TEST-NET-1) falha no bind local, o popover não pinta QR e mostra
         o erro com "Ligar de novo"; espera assentar e despeja o erro na
         chave sonda-phonepar (mesmo formato do waiting). */
      const pop = document.querySelector('#phone-pop');
      const reiniciar = document.querySelector('#phone-restart');
      const estadoErro = !!(pop && !pop.hidden && reiniciar && !reiniciar.hidden);
      registrarReal('sondaPhonePar', `sem-qr estado-erro=${estadoErro ? 'sim' : 'NÃO'}`);
      if (estadoErro) {
        const assentouErr = await esperarPopoverPhoneParAssentar();
        registrarReal('sondaPhonePar', `phone-pop-assentado-sem-qr=${assentouErr ? 'sim' : 'NÃO'} opacidade=${getComputedStyle(document.querySelector('#phone-pop')).opacity}`);
        await new Promise((resolver) => setTimeout(resolver, 300));
        const despejoErr = despejarEstrutura();
        const b64Err = btoa(unescape(encodeURIComponent(JSON.stringify(despejoErr))));
        await invoke('casca_ggb_guardados_gravar', {
          chave: 'sonda-phonepar',
          itens: [{origin: 'student', b64: b64Err, at: Date.now()}],
        });
        registrarReal('sondaPhonePar', `gravado b64=${b64Err.length} linhas=${despejoErr.linhas.length}`);
        registrarReal('sondaPhonePar', 'fim');
      }
    }
    /* Sonda de fonte do popover (phone-sonda-fonte): no mesmo estado
       travado do par phonepar (QR no ar, popover assentado) mede a fonte
       efetiva, os computados do span e do pai e os retângulos. Só no modo
       phonesonda; phonepop/phonepare não mudam. */
    if (medirFonte && qrOk) {
      const assentou = await esperarSonda(() => {
        const pop = document.querySelector('#phone-pop');
        const estilo = pop ? getComputedStyle(pop) : null;
        return estilo && estilo.opacity === '1' && estilo.transform === 'none';
      }, 15000);
      const opacidade = getComputedStyle(document.querySelector('#phone-pop')).opacity;
      registrarReal('sondaPhoneFonte', `phone-pop-assentado=${assentou ? 'sim' : 'NÃO'} opacidade=${opacidade}`);
      if (!assentou) {
        registrarReal('sondaPhoneFonte', 'erro: popover não assentou em 15s');
        return;
      }
      try {
        const medicao = await medirFontePopover();
        const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(medicao))));
        await invoke('casca_ggb_guardados_gravar', {
          chave: 'sonda-phone-fonte',
          itens: [{origin: 'student', b64, at: Date.now()}],
        });
        registrarReal('sondaPhoneFonte', `medicao gravada b64=${b64.length} check=${JSON.stringify(medicao.fontes?.check)}`);
      } catch (erroMedicao) {
        registrarReal('sondaPhoneFonte', `erro: ${erroMedicao instanceof Error ? erroMedicao.message : String(erroMedicao)}`);
      }
      registrarReal('sondaPhoneFonte', 'fim');
    }
  } catch (erroPop) {
    registrarReal('sondaPhonePop', `erro: ${erroPop instanceof Error ? erroPop.message : String(erroPop)}`);
  }
}

/* Sonda de persistência do fix-isolamento: com
   SUMMA_NATIVO_STORAGE_PROVA (`ler|gravar <chave> [<valor>]`, já
   validada no Rust), executa a operação no localStorage DESTA
   janela — principal ou lateral solta — e publica o resultado.
   É a leitura que a prova do app real usa para mostrar que cada
   base tem o seu armazenamento e que a lateral vê o da principal.
   Sem a env, um invoke e nada mais. */
void (async () => {
  try {
    let spec = '';
    let respondeu = false;
    for (let tentativa = 0; tentativa < 40 && !respondeu; tentativa++) {
      try {
        const lido = await invoke('casca_storage_prova');
        respondeu = true;
        if (typeof lido === 'string') spec = lido;
      } catch { /* internals ainda subindo */ }
      if (!respondeu) await new Promise((resolver) => setTimeout(resolver, 500));
    }
    if (!spec) return;
    const [verbo, chave, valorGravar] = spec.split(' ');
    /** @type {string|null} */
    let valor = null;
    try {
      if (verbo === 'gravar') localStorage.setItem(chave, valorGravar ?? '');
      valor = localStorage.getItem(chave);
    } catch (erro) {
      registrarReal('storageProva', `erro: ${erro instanceof Error ? erro.message : String(erro)}`);
      return;
    }
    const rotulo = (/** @type {any} */ (globalThis)).__TAURI_INTERNALS__?.metadata?.currentWindow?.label ?? 'desconhecida';
    registrarReal('storageProva',
      `janela=${rotulo} verbo=${verbo} chave=${chave} valor=${JSON.stringify(valor)}`);
    /* `soltarler`: a principal abre a janela lateral pelo mesmo
       caminho do clique de soltar (`soltarLateralPorte`), e a
       lateral, ao nascer, roda esta sonda de novo e lê a chave no
       próprio armazenamento — a prova de que compartilham a base. */
    if (verbo === 'soltarler' && rotulo !== 'mesa-sidechat') {
      await soltarLateralPorte().catch(() => {});
    }
  } catch { /* sem a costura: nada */ }
})();

void (async () => {
  try {
    /* Relógio congelado da prova (harness-relogio): lê a env validada
       pelo Rust uma vez no boot; resolveu (com ou sem instante) é
       resposta final — repetir só enquanto os internals lançarem,
       como a sonda abaixo. */
    let respondeu = false;
    for (let tentativa = 0; tentativa < 40 && !respondeu; tentativa++) {
      try {
        const lido = await invoke('casca_relogio_prova');
        respondeu = true;
        if (typeof lido === 'number' && Number.isSafeInteger(lido) && lido > 0) {
          relogioProvaMs = lido;
        }
      } catch { /* internals ainda subindo */ }
      if (!respondeu) await new Promise((resolver) => setTimeout(resolver, 500));
    }
    registrarReal('relogioProva', `congelado=${relogioProvaMs === null ? 'inativo' : relogioProvaMs}`);
  } catch { /* sem a costura: nada */ }
})();

void (async () => {
  try {
    /* A env da sonda vale para o processo inteiro: na janela solta
       (mesa-sidechat) ela não pode clicar de novo — fecharia a si mesma. */
    if ((/** @type {any} */ (globalThis).__TAURI_INTERNALS__?.metadata?.currentWindow?.label) === 'mesa-sidechat') return;
    /* O invoke inicial pode perder a corrida com o boot (internals ainda
       não prontos lançam) — repetir só enquanto lançar; resolveu (com
       ou sem modo) é resposta final (medido na fatia 12). */
    let modo = '';
    let respondeu = false;
    for (let tentativa = 0; tentativa < 40 && !respondeu; tentativa++) {
      try {
        const lido = await invoke('casca_lado_prova');
        respondeu = true;
        if (typeof lido === 'string') modo = lido;
      } catch { /* internals ainda subindo */ }
      if (!respondeu) await new Promise((resolver) => setTimeout(resolver, 500));
    }
    registrarReal('sondaDispatch', `modo=${JSON.stringify(modo)} respondeu=${respondeu}`);
    if (modo === 'exportpend') await sondarProvaExportPend();
    else if (modo === 'phonepop') await sondarProvaPhonePop();
    else if (modo === 'phonepare') await sondarProvaPhonePop(true);
    else if (modo === 'phonesonda') await sondarProvaPhonePop(false, true);
    else if (modo === 'fimpar') await sondarProvaFimPar();
    else if (modo === 'histpar') await sondarProvaHistPar();
    else if (modo === 'notaguard') await sondarProvaNotaPar(true);
    else if (modo === 'notapar') await sondarProvaNotaPar(false);
    else if (modo === 'openimagepar') await sondarProvaOpenImagePar();
    else if (modo === 'attachpar' || modo === 'attachparimg') await sondarProvaAttachPar(modo);
    else if (modo === 'backuppar') await sondarProvaBackupPar();
    else if (modo === 'd2d3') await sondarProvaD2D3();
    else if (modo === 'pdfescala') await sondarProvaPdfEscala();
    else if (modo === 'catalogo') await sondarProvaCatalogo();
    else if (modo === 'xournale2e') await sondarProvaXournalE2e();
    else if (modo === 'estrutura') await sondarProvaEstrutura();
    else if (modo === 'modelosrolagem') await sondarProvaRolagem();
    else if (modo === 'mesacorrecao') await sondarProvaMesaCorrecao();
    /* G1/AT1: a sonda anti-loopback roda na janela auxiliar do host
       (`mesa-prova`), fora da CSP da casca que mascararia fetch/iframe;
       aqui o modo só é reconhecido, sem executar a sonda mascarada. */
    else if (modo.startsWith('antiloopback-')) { /* sonda na janela auxiliar */ }
    else if (modo === 'ladoestrutura') {
      /* Turno + despejo na mesma execução (tutor-real-tela-inteira):
         sem o relançamento que restaurava rascunho e foco do composer
         no despejo do porte. O blur alinha o foco com o lado fiel,
         cujo clique programático via CDP não move o foco. */
      await sondarProvaLateral('lado');
      document.activeElement?.blur?.();
      await esperarQuiescenciaSonda();
      rolarConversasAoFundo(['#sidechat-messages']);
      await despejarEGravarEstrutura();
    }
    else if (modo === 'mesaestrutura') {
      await sondarProvaMesaUma();
      document.activeElement?.blur?.();
      await esperarQuiescenciaSonda();
      rolarConversasAoFundo(['#messages']);
      await despejarEGravarEstrutura();
    }
    else if (modo) await sondarProvaLateral(modo);
  } catch { /* sem a costura: nada */ }
})();
/* FIM-HARNESS-PROVA */

/* B.11 fatia 5, desanexar: o detach fiel move o nó do painel para um
   `window.open` filho — no WKWebView do Tauri isso não cria janela alguma
   (medido na prova da fatia). O porte intercepta o clique real do botão
   "Soltar" (captura, antes do handler do renderer) e abre a janela Tauri
   `mesa-sidechat` com a própria casca; nela, este mesmo shim esconde tudo
   menos o painel lateral. Fechar a janela solta volta o painel à principal
   (o Rust avisa pelo evento `casca-sidechat-fechou`). */
const ehLateralSoltado = chamadoraEhLateral;
const pedirAPrincipal = ehLateralSoltado
  ? criarPedidosDaLateral({invoke, escutar: escutarEventoTauri})
  : async () => { throw Error('só a janela solta pede à principal'); };

/** O que o clique na janela solta pede. @param {string} acao @param {any} [dados] */
async function pedirPeloClique(acao, dados) {
  /* Fechar com a pergunta saindo a deixaria sem resposta conhecida. */
  if (acao === 'voltar') await lateral.concluirEnvios();
  return pedirAPrincipal(acao, dados);
}

/** Título nativo da janela lateral solta (B.11 fatia 16): espelho do
    `paintChildDocument`/`syncChildChrome` fiéis (`sidechat-detach.mjs:150,172`):
    o texto de `#sidechat-title` do painel ou, sem ele, o rótulo do
    alternador no idioma da UI (`sidechat.toggle.aria`, "Conversa à parte"/
    "Side chat"). Pura para o teste da fatia 16. */
function tituloJanelaLateralSoltado(textoTituloPainel, idiomaUi) {
  const limpo = String(textoTituloPainel || '').trim();
  if (limpo) return limpo;
  return idiomaUi === 'en' ? 'Side chat' : 'Conversa à parte';
}

/** O título que a janela lateral solta publica no Rust, sem repetir envio. */
let ultimoTituloLateralEnviado = '';
function publicarTituloLateralSoltado() {
  const painel = document.querySelector('#sidechat');
  if (!painel) return;
  const idiomaUi = String(estadoEmMemoria.uiLanguage || estadoEmMemoria.language || idioma) === 'en' ? 'en' : 'pt-BR';
  const titulo = tituloJanelaLateralSoltado(painel.querySelector('#sidechat-title')?.textContent, idiomaUi);
  if (document.title !== titulo) document.title = titulo;
  if (titulo !== ultimoTituloLateralEnviado) {
    ultimoTituloLateralEnviado = titulo;
    void invoke('casca_titulo', {titulo}).catch(() => {});
  }
}

/** @param {Document} doc @param {Window} janela @param {boolean} renovar @param {() => void} [pintar] */
function focarCompositorLateralSoltado(doc, janela, renovar = false, pintar) {
  const painel = doc.querySelector('#sidechat');
  if (!painel) return;
  const compositor = /** @type {HTMLTextAreaElement | null} */ (painel.querySelector('textarea#sidechat-prompt'));
  const ativo = doc.activeElement;
  if (!compositor || (painel.contains(ativo) && !(renovar && ativo === compositor))) return;
  if (!doc.hasFocus()) {
    janela.addEventListener('focus', () => focarCompositorLateralSoltado(doc, janela, renovar, pintar), {once: true});
    return;
  }
  pintar?.();
  if (renovar && doc.activeElement === compositor) compositor.blur();
  compositor.focus({preventScroll: true});
}

/** @param {Document} doc @param {Window} janela @param {() => void} [pintar] */
async function iniciarFocoLateralSoltada(doc, janela, pintar) {
  const focarWebview = () => invoke('casca_sidechat_focar_webview', {}).catch(() => false);
  const renovou = await focarWebview();
  if (!renovou && !doc.hasFocus()) {
    janela.addEventListener('focus', async () => {
      const renovou = await focarWebview();
      focarCompositorLateralSoltado(doc, janela, renovou === true, pintar);
    }, {once: true});
    return;
  }
  focarCompositorLateralSoltado(doc, janela, renovou === true, pintar);
}

/** @param {Document} doc @param {Window} janela @param {() => void} pintar */
function focarAoMontarCompositorLateral(doc, janela, pintar) {
  let iniciou = false;
  let ultimoFoco = doc.activeElement;
  let ancestrais = [];
  const guardarFoco = () => {
    ultimoFoco = doc.activeElement;
    ancestrais = [];
    for (let no = ultimoFoco; no; no = no.parentElement) ancestrais.push(no);
  };
  doc.addEventListener('focusin', guardarFoco);
  guardarFoco();
  doc.addEventListener('focusout', (evento) => {
    if (evento.relatedTarget) ultimoFoco = evento.relatedTarget;
  });
  const aposMontagemOuMovimento = (/** @type {MutationRecord[]} */ mudancas) => {
    const painel = doc.querySelector('#sidechat');
    const compositor = painel?.querySelector('textarea#sidechat-prompt');
    if (!compositor) return;
    if (!iniciou) {
      iniciou = true;
      pintar();
      const layout = new ResizeObserver(() => {
        pintar();
        if (!compositor.offsetParent) return;
        layout.disconnect();
        void iniciarFocoLateralSoltada(doc, janela, pintar);
      });
      layout.observe(compositor);
      return;
    }
    if (ultimoFoco !== compositor || !doc.hasFocus() || doc.activeElement !== doc.body) return;
    const painelMovido = mudancas.some(({removedNodes}) => Array.from(removedNodes).some((no) =>
      no === painel || ancestrais.includes(no)));
    if (!painelMovido) return;
    pintar();
    if (doc.activeElement === doc.body && compositor.offsetParent) focarCompositorLateralSoltado(doc, janela);
  };
  new MutationObserver(aposMontagemOuMovimento).observe(doc.body, {childList: true, subtree: true});
  aposMontagemOuMovimento([]);
}

async function soltarLateralPorte() {
  /* A volta precisa dos quadros do turno que começar lá. */
  void transporteTutor.escutar();
  const limites = (estadoEmMemoria.sidechatBounds && typeof estadoEmMemoria.sidechatBounds === 'object')
    ? estadoEmMemoria.sidechatBounds : {};
  try {
    await invoke('casca_sidechat_soltar', {
      largura: limites.width ?? null, altura: limites.height ?? null,
      x: limites.x ?? null, y: limites.y ?? null,
    });
  } catch (erro) {
    /* Sem a janela, a conversa continua na aba. */
    registrarChamada('sidechatSoltar', `a janela não abriu: ${erro}`);
    if (estadoEmMemoria.sidechatDetached === true) {
      estadoEmMemoria = {...estadoEmMemoria, sidechatDetached: false};
      await gravarMudancaAvulsa('sidechatSoltar.estado');
    }
    return;
  }
  lateralSoltaViva = true;
  estadoEmMemoria = {...estadoEmMemoria, sidechatDetached: true};
  await gravarMudancaAvulsa('sidechatSoltar.estado');
  registrarReal('sidechatSoltar', 'janela lateral mesa-sidechat aberta pelo Tauri');
  /* A aba da principal fecha: a conversa segue na janela solta, e sair da
     vista salva o rascunho. */
  window.dispatchEvent(new Event('desk-sidechat-close'));
  /* Depois do salvamento que o clique põe na fila. */
  setTimeout(() => { if (estadoEmMemoria.sidechatDetached === true) lateral.ceder(); }, 0);
}

/* "Trazer de volta" abre a aba na frente; fechar pelo botão do sistema só a
   deixa na tira, sem tirar a pessoa do que está lendo. */
let lateralVoltaAFrente = false;
let lateralSoltaViva = false;
const arbitroDeFerramentas = criarArbitroDeFerramentas({
  executar: (pedido) => aoPedidoMesa(pedido),
  lateralSolta: () => lateralSoltaViva,
  daPrincipal: pedidoDaConversaNaTela,
});
const ocupadoNaSolta = criarPerguntaDeOcupado({
  avisar: (assunto, dados) => avisarLateralSolta(assunto, dados),
  lateralSolta: () => lateralSoltaViva,
});

/** A janela solta fechou: o painel daqui mostra o que ela deixou. */
async function devolverLateralAPrincipal() {
  const aFrente = lateralVoltaAFrente;
  lateralVoltaAFrente = false;
  lateral.retomar();
  try { await nucleosB7().ajudantes.mostrarLateralSalvo(await deskReal.sidechatOpen({})); }
  catch (erro) { registrarChamada('sidechatSoltar', `lateral não relido na volta: ${erro}`); }
  window.dispatchEvent(new CustomEvent('desk-sidechat-open', {detail: {behind: !aFrente}}));
}

/** @param {'conversa' | 'aparencia' | 'preferencias' | 'tutorOcupado' | 'tutorReligado'} assunto @param {any} dados */
function avisarLateralSolta(assunto, dados) {
  if (estadoEmMemoria.sidechatDetached !== true) return;
  void invoke('casca_sidechat_avisar', {assunto, dados})
    .catch((erro) => registrarChamada('sidechatAviso', `${assunto}: ${erro}`));
}

let ultimasPreferencias = '';
/** O prompt do lateral lê estas escolhas do estado, que na 1.5.3 é um só. */
function avisarPreferenciasALateral() {
  if (estadoEmMemoria.sidechatDetached !== true) { ultimasPreferencias = ''; return; }
  const {tutorLanguage, webSearch, conferirApp} = estadoEmMemoria;
  const preferencias = {tutorLanguage: String(tutorLanguage || 'follow'), webSearch: webSearch === true, conferirApp: conferirApp ?? null};
  const chave = JSON.stringify(preferencias);
  if (chave === ultimasPreferencias) return;
  ultimasPreferencias = chave;
  avisarLateralSolta('preferencias', preferencias);
}

if (!ehLateralSoltado && typeof window !== 'undefined') {
  /* Na 1.5.3 a lateral solta segue a conversa aberta na principal. A outra
     página lê a conversa do disco, então o estado vai para lá antes do aviso. */
  window.addEventListener?.('desk-conversation-changed', () => {
    if (estadoEmMemoria.sidechatDetached !== true) return;
    void gravarMudancaAvulsa('sidechatConversa').then(() => avisarLateralSolta('conversa', lateral.escopo()));
  });
}
if (!ehLateralSoltado && typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
  let ultimaAparencia = '';
  const observador = new MutationObserver(() => {
    if (estadoEmMemoria.sidechatDetached !== true) return;
    const aparencia = aparenciaDaPagina(document);
    const chave = JSON.stringify(aparencia);
    if (chave === ultimaAparencia) return;
    ultimaAparencia = chave;
    avisarLateralSolta('aparencia', aparencia);
  });
  observador.observe(document.documentElement, {attributes: true});
  document.addEventListener('DOMContentLoaded', () => observador.observe(document.body, {attributes: true, attributeFilter: ['class']}), {once: true});
}
if (ehLateralSoltado) {
  escutarEventoTauri('casca-sidechat-aviso', (/** @type {any} */ aviso) => {
    if (aviso?.assunto === 'conversa') {
      const atual = lateral.escopo();
      if (aviso.dados.path === atual.path && aviso.dados.courseId === atual.courseId) return;
      lateral.suspender();
      /* O rascunho já está no espelho local, por conversa. */
      setTimeout(() => location.reload(), 0);
    }
    if (aviso?.assunto === 'tutorReligado') {
      baseDoServe = '';
      ponteTutorSubida = false;
      lateral.reiniciarPonte();
    }
    if (aviso?.assunto === 'tutorOcupado') {
      void pedirAPrincipal('ocupado', {pergunta: aviso.dados.pergunta, ocupado: lateral.respondendo()})
        .catch((erro) => registrarChamada('sidechatPedido', `ocupado: ${erro.message}`));
    }
    if (aviso?.assunto === 'preferencias') {
      estadoEmMemoria = {...estadoEmMemoria, ...aviso.dados};
      sincronizarSempreNoTopo();
    }
    if (aviso?.assunto === 'aparencia') {
      aplicarAparencia(document, aviso.dados, (novo) => {
        estadoEmMemoria = {...estadoEmMemoria, uiLanguage: novo};
        void nucleosB7().ajudantes.trocarIdiomaDaPagina(novo);
      });
    }
  });
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', (evento) => {
    const alvo = /** @type {any} */ (evento.target);
    if (!(alvo instanceof Element)) return;
    /* Com a janela solta, o botão do cabeçalho a traz para a frente. */
    if (lateralSoltaViva && alvo.closest('#sidechat-toggle')) {
      evento.preventDefault();
      evento.stopPropagation();
      void invoke('casca_sidechat_soltar', {}).catch(() => {});
      return;
    }
    if (!alvo.closest('#sidechat-detach')) return;
    evento.preventDefault();
    evento.stopPropagation();
    const pop = alvo.closest('#sidechat-more-pop');
    if (pop instanceof HTMLElement) pop.hidden = true;
    document.querySelector('#sidechat-more')?.setAttribute('aria-expanded', 'false');
    void soltarLateralPorte();
  }, true);
}

if (!ehLateralSoltado) {
  /** @type {ReturnType<typeof setTimeout> | null} */
  let gravarLimitesTimer = null;
  escutarEventoTauri('casca-sidechat-limites', (/** @type {any} */ limites) => {
    if (!limites || typeof limites !== 'object') return;
    if (gravarLimitesTimer) clearTimeout(gravarLimitesTimer);
    gravarLimitesTimer = setTimeout(() => {
      estadoEmMemoria = {...estadoEmMemoria, sidechatBounds: limites};
      void gravarMudancaAvulsa('sidechatLimites');
    }, 600);
    gravarLimitesTimer.unref?.();
  });
  escutarEventoTauri('casca-sidechat-estado', (/** @type {any} */ mudanca) => {
    if (mudanca?.campo === 'modeloNaLista') { window.dispatchEvent(new CustomEvent('desk-model-list', {detail: mudanca.valor})); return; }
    if (mudanca?.campo !== 'sidechatAlwaysOnTop' && mudanca?.campo !== 'conferirApp') return;
    estadoEmMemoria = {...estadoEmMemoria, [mudanca.campo]: mudanca.valor ?? null};
    void gravarMudancaAvulsa(`sidechatEstado.${mudanca.campo}`);
    if (mudanca.campo === 'conferirApp') void sincronizarMenuNativo();
  });
  atenderPedidosDaLateral({
    invoke, escutar: escutarEventoTauri, registrarChamada,
    acoes: {
      tutor: ({texto}) => nucleosB7().ajudantes.mandarAoTutor(texto),
      contexto: async () => {
        /* A lateral lê a conversa do disco: a última fala daqui vai antes. */
        await turnoPrincipal.flush().catch((erro) => registrarChamada('turnoPrincipal', `flush antes do contexto da lateral: ${erro}`));
        return lateral.contextoVivo(await nucleosB7().ajudantes.pdfsAbertos());
      },
      turno: () => lateral.entregarTurno(),
      ocupado: (dados) => { ocupadoNaSolta.responder(dados); },
      ferramenta: (dados) => arbitroDeFerramentas.decidir(dados) || !dados.assumir,
      aviso: ({texto}) => nucleosB7().ajudantes.mostrarAviso(texto),
      peca: (alvo) => { window.dispatchEvent(new CustomEvent('quadro-goto-piece', {detail: alvo})); },
      guia: ({secao}) => {
        /* O ouvinte de "Como funciona" é do documento: o clique passa por ele. */
        const atalho = document.createElement('span');
        atalho.dataset.openGuide = secao;
        document.body.append(atalho);
        atalho.click();
        atalho.remove();
      },
      voltar: async () => {
        lateralVoltaAFrente = true;
        await invoke('casca_sidechat_fechar', {}).catch((erro) => { lateralVoltaAFrente = false; throw erro; });
      },
    },
  });
  /* Quem fecha a Mesa com o lateral solto o reencontra solto (`reopenDetachedSidechat`,
     que aqui não consegue criar a janela com `window.open`). */
  let aoAbrir = true;
  window.addEventListener?.('desk-layout-ready', () => {
    /* A matéria que entra pode ter a aba guardada; a conversa está na janela solta. */
    if (lateralSoltaViva) window.dispatchEvent(new Event('desk-sidechat-close'));
    else if (aoAbrir && estadoEmMemoria.sidechatDetached === true) void soltarLateralPorte();
    aoAbrir = false;
  });
  escutarEventoTauri('casca-sidechat-fechou', () => {
    lateralSoltaViva = false;
    /* Fechada junto com a Mesa: a preferência fica (`mainGone` do host fiel). */
    if (fechamentoEmCurso) return;
    estadoEmMemoria = {...estadoEmMemoria, sidechatDetached: false};
    void gravarMudancaAvulsa('sidechatFechou.estado');
    registrarReal('sidechatSoltar', 'janela lateral fechou; painel devolvido à principal');
    void devolverLateralAPrincipal();
  });
}

/* Na janela solta, o renderer sobe inteiro; o trabalho aqui é deixar só o
   painel lateral visível (o nó volta para a raiz do corpo, como na fiel). */
if (ehLateralSoltado && typeof document !== 'undefined') {
  const pintarSozinho = () => {
    const painel = document.querySelector('#sidechat');
    if (!painel) return;
    if (painel.parentElement !== document.body) document.body.appendChild(painel);
    if (painel.hidden) painel.hidden = false;
    /* `add` repetido também é mudança para o observador lá embaixo, e o laço travaria a janela. */
    if (!document.body.classList.contains('sidechat-pronta')) document.body.classList.add('sidechat-pronta');
    marcarArrastoBarra();
    esconderForaDoPainel(painel);
    /* Título da janela solta (fatia 16): aqui o nome acessível da janela
       é o do painel, como no `syncChildChrome` fiel — o builder nasce
       "Chat lateral" e este passo corrige para o texto real nos dois
       idiomas. Roda com o painel no mesmo compasso da pintura. */
    publicarTituloLateralSoltado();
  };
  document.addEventListener('click', (evento) => tratarCliqueDaLateralSolta(evento, pedirPeloClique, registrarChamada), true);
  /* A estrela e o recente marcados aqui entram na lista da principal, que grava. */
  window.addEventListener('desk-model-list', (evento) => {
    void mudarEstadoPelaPrincipal('modeloNaLista', /** @type {CustomEvent} */ (evento).detail).catch((erro) => registrarChamada('modeloNaLista', String(erro?.message || erro)));
  });
  /* Registrado antes do renderer: o quadro desta página está escondido. */
  window.addEventListener('quadro-goto-piece', (evento) => {
    evento.stopImmediatePropagation();
    void pedirAPrincipal('peca', /** @type {CustomEvent} */ (evento).detail).catch((erro) => registrarChamada('sidechatPedido', `peca: ${erro.message}`));
  });
  void (async () => {
    const estilo = document.createElement('style');
    /* Até o painel chegar, a janela fica lisa: sem isto a Summa inteira aparecia espremida nela. */
    estilo.textContent = 'html,body{height:100%}body{margin:0}#sidechat{height:100%}'
      + 'body.sidechat-window:not(.sidechat-pronta)>*{visibility:hidden!important}';
    document.head.appendChild(estilo);
    document.body.classList.add('sidechat-window');
    if (plataformaAtual() === 'darwin') document.body.classList.add('mac-lights');
    focarAoMontarCompositorLateral(document, window, pintarSozinho);
    /* Abre o painel como a fiel o entrega solto: montado e focável. */
    await esperarSonda(() => document.querySelector('#sidechat-toggle'), 20000);
    await esperarSonda(() => sessaoAtualVar.path !== DESCRITOR_TUTOR, 20000);
    for (let tentativa = 0; tentativa < 14 && !document.querySelector('#sidechat-prompt'); tentativa += 1) {
      document.querySelector('#sidechat-toggle')?.click();
      await esperarSonda(() => document.querySelector('#sidechat-prompt'), 2000);
    }
    pintarSozinho();
    document.body.classList.add('sidechat-pronta');
    sincronizarSempreNoTopo();
    const faixaDeAvisos = document.querySelector('#toast');
    if (faixaDeAvisos) repassarAvisosDaLateral(faixaDeAvisos, pedirAPrincipal, registrarChamada);
    /* A repintura refaz o título, a barra de arrasto e o `hidden` do painel, que
       mudam dentro dele: o observador segue a árvore inteira, mas junta as
       mudanças a cada 250 ms. Parada, a janela não acorda (sem `setInterval`). */
    /** @type {ReturnType<typeof setTimeout> | null} */
    let pinturaMarcada = null;
    const marcarPintura = () => {
      pinturaMarcada ??= setTimeout(() => { pinturaMarcada = null; pintarSozinho(); }, 250);
    };
    new MutationObserver((mudancas) => {
      /* Algo novo solto no `body` some na hora, sem esperar a junta. */
      if (mudancas.some((m) => m.type === 'childList' && m.target === document.body)) pintarSozinho();
      else marcarPintura();
    }).observe(document.body, {childList: true, attributes: true, subtree: true});
    registrarReal('sidechatSoltar', 'janela lateral solta pintada só com o painel');
    /* Sonda da fatia 8 na janela solta: chip/pino no DOM e, só sob a
       costura detach, clique real no item "sempre por cima" do menu ···
       (desliga e religa; o estado final volta ao ligado). */
    await new Promise((resolver) => setTimeout(resolver, 1500));
    const sondarSoltado = () => {
      const chip = document.querySelector('#sidechat-engine');
      const cabeca = document.querySelector('.sidechat-head');
      const item = document.querySelector('#sidechat-always-on-top');
      registrarReal('sidechatSoltar', `sonda solta: sempreTopo=${estadoEmMemoria.sidechatAlwaysOnTop === true} ligado=${item?.getAttribute('aria-pressed')} itemHidden=${item?.hidden} chipTexto=${chip?.textContent ?? '<ausente>'} chipHidden=${chip?.hidden} chipDisplay=${chip ? getComputedStyle(chip).display : '<ausente>'} cabecaLargura=${cabeca?.clientWidth}`);
    };
    sondarSoltado();
    /* INICIO-HARNESS-PROVA */
    const modoSoltado = await invoke('casca_lado_prova').catch(() => '');
    if (modoSoltado === 'detach') {
      document.querySelector('#sidechat-always-on-top')?.click();
      await new Promise((resolver) => setTimeout(resolver, 1600));
      registrarReal('sidechatSoltar', 'clique sempre-no-topo (desligar) feito');
      sondarSoltado();
      document.querySelector('#sidechat-always-on-top')?.click();
      await new Promise((resolver) => setTimeout(resolver, 1600));
      registrarReal('sidechatSoltar', 'clique sempre-no-topo (religar) feito');
      sondarSoltado();
    }
    /* FIM-HARNESS-PROVA */
  })();
}

/* B.11 fatia 5: aplica `sidechatAlwaysOnTop` por evento (abertura da janela
   lateral, boot/preferências e alternância), sem varredura `setInterval(1000)`. */
let ultimoTopoAplicado = '';
function sincronizarSempreNoTopo() {
  if (typeof document === 'undefined' || !document.querySelector('#sidechat')) return;
  const chave = String(estadoEmMemoria.sidechatAlwaysOnTop === true);
  if (chave === ultimoTopoAplicado) return;
  ultimoTopoAplicado = chave;
  void invoke('casca_sidechat_sempre_topo', {ligado: chave === 'true'}).catch(() => {});
}

/* Ciclo do cronômetro de estudo: a decisão (evento → ação) vive em
   `estudo-ciclo.mjs`; aqui ficam só o emissor para o `estudoB7` e os
   ouvintes. O fiel (`desk/main.cjs:184,195,290-301,445-451`) escuta
   hide/minimize/show/restore da janela, suspend/resume do sistema e grava
   freeze no before-quit; o Rust emite `casca-estudo-ciclo` para os eventos
   que o WebView não avisa e o `visibilitychange` cobre o restante. */
/* Fila do ciclo de estudo: quando `DOMContentLoaded`/`casca-estudo-ciclo`
   chegam antes de `nucleos-casca.mjs:121` publicar `__summaB7`, a ação (o
   `show` do boot grava `meta.lifecycle`/`meta.frozen:false`; o `freeze`,
   `frozen:true`) entra na fila e é reexecutada em ordem quando os núcleos
   chegam — nunca descartada nem duplicada. */
/** @type {any[]} */
const filaCicloB7 = [];
let drenandoCicloB7 = false;

/** @param {any} acao @returns {Promise<any>} */
function executarAcaoCicloEstudo(acao) {
  try {
    const metodos = obterEstudoB7().metodos;
    const chamada = acao.tipo === 'ciclo'
      ? metodos.studyStatsEvent({kind: acao.kind})
      : metodos.studyStatsEvent({kind: 'activity', visible: acao.visible});
    return Promise.resolve(chamada).catch(() => {});
  } catch {
    return Promise.resolve();
  }
}

function drenarFilaCicloB7() {
  if (drenandoCicloB7 || !filaCicloB7.length || !nucleosB7Prontos()) return;
  drenandoCicloB7 = true;
  try {
    while (filaCicloB7.length) executarAcaoCicloEstudo(filaCicloB7.shift());
  } finally {
    drenandoCicloB7 = false;
  }
}

const emitirCicloEstudo = (/** @type {any} */ acao) => {
  /* O cronômetro segue a janela principal; na 1.5.3 a lateral não o toca. */
  if (chamadoraEhLateral) return Promise.resolve();
  if (drenandoCicloB7 || !nucleosB7Prontos()) {
    filaCicloB7.push(acao);
    return Promise.resolve();
  }
  drenarFilaCicloB7();
  return executarAcaoCicloEstudo(acao);
};

/* A publicação de `__summaB7` é uma atribuição só (`nucleos-casca.mjs:121`):
   um setter observa a chegada e drena a fila do ciclo. Se o ambiente não
   deixar redefinir a propriedade, `drenarFilaCicloB7` ainda roda nos pontos
   naturais (`init`/`enriquecerB7`/`emitirCicloEstudo`). */
{
  let valorPublicado = globalThis.__summaB7;
  try {
    Object.defineProperty(globalThis, '__summaB7', {
      configurable: true,
      enumerable: true,
      get: () => valorPublicado,
      set: (/** @type {any} */ novo) => {
        valorPublicado = novo;
        drenarFilaCicloB7();
      },
    });
  } catch { /* sem defineProperty: leitura direta do global */ }
  drenarFilaCicloB7();
}
/* Guarda `freeMutation||quitting` fiel (`main.cjs:287,301`): na casca real
   vale a mutação Livre correndo ou o encerramento em curso. O `TEST_MODE`
   fiel (`main.cjs:298-301`) corresponde aqui ao relógio de prova congelado:
   o tique continua rodando escondido com
   `beat` recebendo a visibilidade real, sem depender do relógio de parede. */
const cicloEstudo = criarCicloEstudo({
  emitir: emitirCicloEstudo,
  guard: () => livreSessoes.mutacaoAtiva() || fechamentoEmCurso,
  modoProva: () => relogioProvaMs !== null,
});
const avisarCicloEstudo = (/** @type {string} */ tipo) => {
  if (typeof tipo === 'string' && tipo) {
    cicloEstudo.evento(tipo);
    sincronizarBatimentoEstudo();
  }
};
function encerrarCicloEstudo() {
  const promessa = cicloEstudo.encerrar();
  sincronizarBatimentoEstudo();
  return promessa;
}
escutarEventoTauri('casca-estudo-ciclo', (/** @type {any} */ carga) => {
  const tipo = typeof carga === 'string' ? carga : (typeof carga?.kind === 'string' ? carga.kind : '');
  avisarCicloEstudo(tipo);
});
escutarEventoTauri('tauri://suspended', () => { avisarCicloEstudo('suspend'); });
escutarEventoTauri('tauri://resumed', () => { avisarCicloEstudo('resume'); });

/* Batimento do cronômetro de estudo: na 1.5.3 há um único batimento no
   processo main, ativo conforme a janela principal (`main.cjs:301`;
   `study-heartbeat.mts:32-46`), e a janela lateral filha não instala timer
   (`sidechat-window-host.cjs:139-142,191-211`; `sidechat-detach.mjs:193-198`).
   Fora do modo de prova, pausa o timer e evita o IPC `casca_estudo_ocioso`
   enquanto a janela está escondida/minimizada ou o sistema suspenso. */
/** @type {ReturnType<typeof setInterval> | null} */
let batimentoEstudoId = null;
function baterEstudoAgora() {
  if (typeof document === 'undefined' || !cicloEstudo.deveBater()) return;
  void Promise.resolve().then(() => invoke('casca_estudo_ocioso')).catch(() => null).then((ociosidadeMs) => {
    cicloEstudo.tique(typeof ociosidadeMs === 'number' && Number.isFinite(ociosidadeMs) ? ociosidadeMs : undefined);
  });
}
function sincronizarBatimentoEstudo() {
  if (ehLateralSoltado || typeof setInterval === 'undefined') return;
  if (cicloEstudo.deveBater()) {
    if (batimentoEstudoId === null) {
      batimentoEstudoId = setInterval(baterEstudoAgora, 15000);
      batimentoEstudoId?.unref?.();
    }
  } else if (batimentoEstudoId !== null) {
    if (typeof clearInterval === 'function') clearInterval(batimentoEstudoId);
    batimentoEstudoId = null;
  }
}
if (!ehLateralSoltado && typeof setInterval !== 'undefined') {
  armarBackupAutomatico();
  batimentoEstudoId = setInterval(baterEstudoAgora, 15000);
  batimentoEstudoId?.unref?.();
  registrarReal('studyHeartbeat', 'batimento de estudo a cada 15 s com a janela visível');
}

/* Ciclo de vida da janela no boot (host fiel: `main.cjs:195` escuta
   `show`/`restore` e chama `studyServices.lifecycle('show')` →
   `recordLifecycle`, que grava `meta.frozen:false`). No renderer, a janela
   visível no boot e a visibilidade da página emitem o mesmo ciclo. */
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  const acompanharCicloEstudo = () => {
    if (document.visibilityState === 'visible' && !document.hidden) avisarCicloEstudo('show');
    document.addEventListener('visibilitychange', () => {
      avisarCicloEstudo(document.hidden ? 'hide' : 'show');
    });
  };
  /* O shim clássico roda antes do módulo do renderer que publica
     `__summaB7` (`casca-real/renderer.mjs`): só depois de DOMContentLoaded
     `obterEstudoB7` encontra os núcleos; criá-lo antes deixava `estudoB7`
     com núcleos vazios e o Caderno lia 0 itens. */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', acompanharCicloEstudo, {once: true});
  } else {
    acompanharCicloEstudo();
  }
}

/* INICIO-HARNESS-PROVA */
/* Espelho de DOM do Caderno (autoteste explícito, só com
   SUMMA_NATIVO_AUTOTESTE_CADERNO=1 lido pelo Rust em
   `config_inicial.autotesteCaderno`): exige também
   SUMMA_NATIVO_DEBUG=1 e relógio de prova congelado; abre a aba pelo botão
   real e publica em linha SUMMA_CASCA o que o aluno vê — total de itens, os
   de hoje e o selo da aba — para pegar a regressão do Caderno vazio sem
   driver (TENTATIVA-DRIVER.md). Sem o sinal, ou sem debug, ou sem o
   relógio de prova, não clica nem registra (produção e os demais casos do
   test:janela seguem iguais). */
void (async () => {
  try {
    if (typeof document === 'undefined') return;
    const config = await invoke('config_inicial').catch(() => null);
    if (config?.debug !== true || config?.autotesteCaderno !== true) return;
    const congelado = await invoke('casca_relogio_prova').catch(() => null);
    if (typeof congelado !== 'number' || congelado <= 0) return;
    if (!await esperarSonda(() => document.querySelector('#review-tab'), 60000)) return;
    document.querySelector('#review-tab')?.click();
    await esperarSonda(() => document.querySelectorAll('#review-list .review-row').length > 0, 15000);
    const linhas = document.querySelectorAll('#review-list .review-row');
    const grupos = document.querySelectorAll('#review-list .review-group');
    const hoje = grupos.length ? grupos[0].querySelectorAll('.review-row').length : 0;
    const selo = (document.querySelector('#review-count')?.textContent || '').trim();
    const pergunta = (document.querySelector('#review-today .review-question')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    registrarReal('caderno.boot', `total=${linhas.length} hoje=${hoje} selo=${selo} pergunta=${JSON.stringify(pergunta)}`);
  } catch { /* sem a costura: nada */ }
})();
/* FIM-HARNESS-PROVA */

/* Caminhos do pdf.js na casca (B.2), em apoio-shim.mjs. */
instalarReescritaPdfjs(registrarReal);

/* INICIO-HARNESS-PROVA */
/* Espelho de teste da casca (só com SUMMA_NATIVO_DEBUG=1): publica no stderr
   o estado que o harness de janela observa (primeira abertura, Configurações,
   diário do turno, mensagens e toasts), no mesmo desenho do espelho da fatia
   (`src/main.js`). Sem debug, nada roda nem publica. */
function instalarEspelhoCasca() {
  if (typeof document === 'undefined' || typeof setInterval === 'undefined') return;
  /** @type {string[]} */
  const toasts = [];
  let observandoToast = false;
  const publicar = (/** @type {string} */ rotulo, /** @type {unknown} */ objeto, /** @type {string} */ anterior) => {
    const linha = JSON.stringify(objeto);
    if (linha === anterior) return anterior;
    void invoke('registrar_log', {mensagem: `SUMMA_CASCA REAL desk.${rotulo} ${linha}`}).catch(() => {});
    return linha;
  };
  let ultimoUi = '';
  let ultimoTurno = '';
  let ultimoMensagens = '';
  const medir = () => {
    const body = document.body;
    if (!body) return;
    if (!observandoToast) {
      const caixa = document.querySelector('#toast');
      if (caixa) {
        observandoToast = true;
        new MutationObserver((registros) => {
          for (const registro of registros) {
            for (const no of registro.addedNodes) {
              if (no.nodeType !== 1) continue;
              const el = /** @type {Element} */ (no);
              const item = el.classList?.contains('toast-item') ? el : el.querySelector?.('.toast-item');
              if (!item) continue;
              const texto = String(item.textContent || '').trim();
              if (texto && toasts.at(-1) !== texto) toasts.push(texto);
            }
          }
        }).observe(caixa, {childList: true, subtree: true});
      }
    }
    const setupCard = document.querySelector('#setup-card');
    const secao = document.querySelector('#settings-body > [data-sec]:not([hidden])');
    const indicador = document.querySelector('#model-indicator');
    const ui = {
      firstRun: body.hasAttribute('data-first-run'),
      step: setupCard?.getAttribute('data-step') || '',
      name: String(/** @type {HTMLInputElement|null} */ (document.querySelector('#first-run-name'))?.value || '').slice(0, 40),
      folder: !!document.querySelector('#setup-chosen'),
      nextDis: !!/** @type {HTMLButtonElement|null} */ (document.querySelector('#setup-next'))?.disabled,
      dataPath: String(document.querySelector('#setup-data-path')?.textContent || '').slice(0, 120),
      obs: !!document.querySelector('#setup-summary [data-row="notes"] [data-arg]'),
      setOpen: !!document.querySelector('#settings-dialog[open]'),
      setSec: secao?.getAttribute('data-sec') || '',
      tutorOn: !!indicador && indicador.getAttribute('data-state') !== 'off',
      model: String(document.querySelector('#model-indicator .mi-model')?.textContent || '').slice(0, 40),
    };
    ultimoUi = publicar('espelhoUi', ui, ultimoUi);
    const works = [...document.querySelectorAll('#messages article.work')];
    const ultimo = works.at(-1);
    const turno = {
      title: String(ultimo?.querySelector('.work-title')?.textContent || '').slice(0, 60),
      text: String(ultimo?.textContent || '').slice(0, 190),
      stopHidden: !!/** @type {HTMLElement|null} */ (document.querySelector('#stop'))?.hidden,
      works: works.length,
    };
    ultimoTurno = publicar('espelhoTurno', turno, ultimoTurno);
    const mensagens = {
      text: String(document.querySelector('#messages')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 220),
      toasts: toasts.slice(-2).map((texto) => texto.slice(0, 80)),
    };
    ultimoMensagens = publicar('espelhoMensagens', mensagens, ultimoMensagens);
  };
  setInterval(medir, 300);
  medir();
}
void lerConfigCasca().then((cfg) => { if (cfg?.debug) instalarEspelhoCasca(); });
/* FIM-HARNESS-PROVA */

/* Barra de título própria (B.11, B9#3): no Windows/Linux o Electron
   pintava os botões do sistema sobre a faixa das abas; o Tauri não
   tem esse overlay, então o shim desenha minimizar/maximizar/fechar
   com a cor e a altura do overlay que o renderer manda, marca a
   faixa para arrastar a janela (`data-tauri-drag-region`) e confirma
   o modo com o Rust — que decide decorações e o escape
   `SUMMA_SYSTEM_TITLEBAR=1` que o JS não lê. */
/** @type {{color: string, symbolColor: string, height: number, top: number}} */
let overlayCaptionAtual = {color: '#f7f7f7', symbolColor: '#1f1f1f', height: 44, top: 0};
/** @type {ReturnType<typeof setInterval> | null} */
let sondagemCaption = null;

/* Reserva da barra de título no modo overlay (titlebar Linux, auditoria
   a5d4018f): a fiel 1.5.3 no Adwaita/GNOME-fallback mede 113 px
   (end_spacing 5 + 3×(5+24+5) + 2×3); o Windows segue com os três botões de
   46 px (138 px). */
const RESERVA_OVERLAY_LINUX = 113;
const RESERVA_OVERLAY_WIN32 = 138;

/** @param {string} plataforma @returns {number} a reserva dos botões do sistema */
function reservaOverlayBarra(plataforma) {
  return plataforma === 'linux' ? RESERVA_OVERLAY_LINUX : RESERVA_OVERLAY_WIN32;
}

function aplicarOverlayCaption(/** @type {any} */ overlay) {
  if (overlay && typeof overlay.color === 'string') {
    overlayCaptionAtual = {
      color: overlay.color,
      symbolColor: typeof overlay.symbolColor === 'string' ? overlay.symbolColor : overlayCaptionAtual.symbolColor,
      height: Number(overlay.height) || overlayCaptionAtual.height,
      top: Number(overlay.top) || 0,
    };
  }
  if (typeof document === 'undefined') return;
  const fallback = document.querySelector('#app-menu-button[data-shim-menu]');
  if (fallback && document.querySelector('#app-menu-button') !== fallback) fallback.remove();
  const caixa = document.querySelector('#summa-caption-controls');
  if (!caixa) return;
  /* Os botões vão até o alto da janela; o desenho e o fundo dele descem juntos, para o meio da faixa. */
  caixa.style.height = `${overlayCaptionAtual.top + overlayCaptionAtual.height}px`;
  caixa.querySelectorAll('button').forEach((/** @type {any} */ botao) => {
    botao.style.color = overlayCaptionAtual.symbolColor;
    botao.style.boxSizing = 'border-box';
    botao.style.paddingTop = `${overlayCaptionAtual.top}px`;
  });
  pintarEstadoDaJanela(document, estadoDaJanela, rotulosBarraPropria());
}

/* O Rust avisa quando a janela maximiza, entra em tela cheia ou troca de foco. A
   primeira resposta diz também o nome desta janela: a escuta recebe os avisos das
   duas. No fim de um redimensionamento o estado é lido de novo, porque há sistema
   que muda o tamanho antes de marcar a janela como maximizada. */
let estadoDaJanela = {janela: '', maximizada: false, telaCheia: false, focada: true};
function receberEstadoDaJanela(/** @type {any} */ estado) {
  if (!estado || (estadoDaJanela.janela && estado.janela !== estadoDaJanela.janela)) return;
  estadoDaJanela = estado;
  pintarEstadoDaJanela(document, estadoDaJanela, rotulosBarraPropria());
}
function seguirEstadoDaJanela() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const ler = () => void invoke('casca_janela_estado').then(receberEstadoDaJanela).catch(() => {});
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let espera;
  window.addEventListener?.('desk-language', () => {
    const rotulos = rotulosBarraPropria();
    for (const [seletor, nome] of [['[data-acao=minimizar]', rotulos.minimizar], ['[data-acao=fechar]', rotulos.fechar]]) {
      const botao = /** @type {HTMLElement|null} */ (document.querySelector(`#summa-caption-controls ${seletor}`));
      if (botao) { botao.title = nome; botao.setAttribute('aria-label', nome); }
    }
    pintarEstadoDaJanela(document, estadoDaJanela, rotulos);
  });
  escutarEventoTauri('casca-janela-estado', (carga) => { if (estadoDaJanela.janela) receberEstadoDaJanela(carga); });
  window.addEventListener?.('resize', () => { clearTimeout(espera); espera = setTimeout(ler, 200); });
  ler();
}

/** Rótulos acessíveis da barra própria no idioma da UI (B.11 fatia 16):
    antes eram pt-BR fixos; no overlay do Windows/Linux o nome que o
    leitor anuncia é este `aria-label`, então ele segue o idioma como
    o resto da casca. "Menu" é igual nos dois. */
function rotulosBarraPropria() {
  const en = String(estadoEmMemoria.uiLanguage || estadoEmMemoria.language || idioma) === 'en';
  return en
    ? {minimizar: 'Minimize', maximizar: 'Maximize', restaurar: 'Restore', fechar: 'Close', menu: 'Menu'}
    : {minimizar: 'Minimizar', maximizar: 'Maximizar', restaurar: 'Restaurar', fechar: 'Fechar', menu: 'Menu'};
}

function garantirBotaoMenuBarra() {
  if (typeof document === 'undefined' || document.querySelector('#app-menu-button')) return;
  const navegacao = document.querySelector('header .header-nav');
  if (!navegacao) return;
  const botao = document.createElement('button');
  botao.id = 'app-menu-button';
  botao.setAttribute('data-shim-menu', '');
  botao.type = 'button';
  botao.title = rotulosBarraPropria().menu;
  botao.setAttribute('aria-label', rotulosBarraPropria().menu);
  botao.textContent = '☰';
  botao.addEventListener('click', () => {
    const limites = botao.getBoundingClientRect();
    void deskReal.titleBarMenu({x: limites.left, y: limites.bottom}).catch(() => {});
  });
  navegacao.prepend(botao);
}

/* Altura da faixa do topo à vista, para a área anunciada ao renderer.
   Segue a mesma prioridade do `TOP_BARS` de `src/title-bar.mjs` (mini,
   primeira abertura, header geral) e pula a faixa oculta: no DOM o
   `.setup-bar` oculto vem antes do header e, no modo mini, o header oculto
   vem antes do `#mini-head`. */
function alturaBarraTitulo() {
  if (typeof document === 'undefined' || !document.body) return 0;
  const faixas = [
    {seletor: '.livros-cheia .livros-leitor-cab', visivel: document.body.classList.contains('livro-cheio')},
    {seletor: '#mini-head', visivel: document.body.classList.contains('mini-mode')},
    {seletor: '.setup-bar', visivel: document.body.hasAttribute('data-first-run')},
    {seletor: '#chat-strip', visivel: !document.body.classList.contains('chat-full')},
    {seletor: '.chat-head', visivel: !document.body.classList.contains('chat-collapsed') && (document.body.classList.contains('chat-full') || window.innerWidth > 900)},
    {seletor: '#tabs', visivel: true},
  ];
  for (const {seletor, visivel} of faixas) {
    if (!visivel) continue;
    const barra = document.querySelector(seletor);
    const altura = Math.round(barra?.offsetHeight || 0);
    if (altura > 0) return altura;
  }
  return 0;
}

/* O `src/title-bar.mjs` (cópia fiel congelada) regrava `--titlebar-reserve`
   no `sync()` com o `controlsReserve`, que sem um `windowControlsOverlay`
   visível cai no FALLBACK_RESERVE de 138 px. No Linux o porte não tem esse
   overlay nativo: um objeto mínimo anuncia a faixa real (janela − 113 px) e
   mantém a reserva fiel de 113 px a cada `sync`/resize. No Windows/macOS
   nada é tocado. */
function garantirOverlayWindowControls() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (plataformaAtual() !== 'linux') return false;
  const atual = /** @type {any} */ (navigator).windowControlsOverlay;
  if (atual && atual.visible) return false;
  const reserva = reservaOverlayBarra('linux');
  try {
    Object.defineProperty(navigator, 'windowControlsOverlay', {
      configurable: true,
      value: {
        visible: true,
        getTitlebarAreaRect: () => ({
          x: 0,
          y: 0,
          width: Math.max(0, window.innerWidth - reserva),
          height: alturaBarraTitulo(),
        }),
        addEventListener() {},
        removeEventListener() {},
      },
    });
  } catch {
    return false;
  }
  return true;
}

function instalarBotoesCaption() {
  if (typeof document === 'undefined' || !document.body) return false;
  if (document.querySelector('#summa-caption-controls')) return true;
  const plataforma = plataformaAtual();
  const caixa = document.createElement('div');
  caixa.id = 'summa-caption-controls';
  caixa.style.cssText = 'position:fixed;top:0;right:0;display:flex;z-index:9999;'
    + '-webkit-app-region:no-drag;'
    + (plataforma === 'linux'
      ? `align-items:center;width:${reservaOverlayBarra(plataforma)}px;box-sizing:border-box;`
        + 'padding-right:5px;gap:3px;'
      : '');
  const rotulos = rotulosBarraPropria();
  const botoes = [
    {acao: 'minimizar', traco: 'M5 12h14', titulo: rotulos.minimizar},
    {acao: 'maximizar', traco: 'M6 6h12v12H6z', titulo: rotulos.maximizar},
    {acao: 'fechar', traco: 'M6 6l12 12M18 6 6 18', titulo: rotulos.fechar},
  ];
  for (const {acao, traco, titulo} of botoes) {
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.setAttribute('data-acao', acao);
    botao.title = titulo;
    botao.setAttribute('aria-label', titulo);
    botao.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${traco}"/></svg>`;
    botao.style.cssText = `width:${plataforma === 'linux' ? 34 : 46}px;height:100%;padding:0;border:0;background:transparent;background-clip:content-box;`
      + 'display:grid;place-items:center;border-radius:0;box-shadow:none;cursor:pointer;-webkit-app-region:no-drag;'
      + (plataforma === 'linux' ? 'flex:none;box-sizing:border-box;' : '');
    botao.addEventListener('click', () => {
      void invoke('casca_janela_controle', {acao}).catch(() => {});
    });
    caixa.appendChild(botao);
  }
  document.body.appendChild(caixa);
  new MutationObserver(() => {
    if (caixa.inert) caixa.inert = false;
  }).observe(caixa, {attributeFilter: ['inert']});
  aplicarOverlayCaption(null);
  return true;
}

function tentarInstalarCaption() {
  if (instalarBotoesCaption()) return;
  if (sondagemCaption) return;
  let restam = 30;
  sondagemCaption = setInterval(() => {
    restam -= 1;
    marcarArrastoBarra();
    if (instalarBotoesCaption() || restam <= 0) {
      if (sondagemCaption) clearInterval(sondagemCaption);
      sondagemCaption = null;
    }
  }, 400);
}

/* Os três botões do macOS (redesenho, fatia 5): o conteúdo sobe até o topo e
   eles ficam sobre a lateral, ou antes da primeira aba no Minimal. A posição
   é o centro vertical da faixa em que caem; quem os move é o Rust. */
let luzesAtuais = '';
function posicionarLuzes() {
  if (typeof document === 'undefined' || !document.body) return;
  const classes = document.body.classList;
  const ponto = pontoDasLuzes({
    largura: window.innerWidth,
    primeiraVez: document.body.hasAttribute('data-first-run') || document.body.hasAttribute('data-news'),
    mini: classes.contains('mini-mode'),
    minimal: classes.contains('nav-minimal'),
    icones: classes.contains('nav-rail'),
    tutorInteiro: classes.contains('chat-full'),
    livroCheio: classes.contains('livro-cheio'),
  });
  const chave = `${ponto.x},${ponto.y},${ponto.passo ?? ''}`;
  if (chave === luzesAtuais) return;
  luzesAtuais = chave;
  void invoke('casca_luzes', ponto).catch(() => { luzesAtuais = ''; });
}

function ligarLuzesMac() {
  if (ehLateralSoltado || plataformaAtual() !== 'darwin' || !document.body || document.body.classList.contains('mac-lights')) return;
  document.body.classList.add('mac-lights');
  marcarArrastoBarra();
  posicionarLuzes();
  new MutationObserver(() => {
    marcarArrastoBarra();
    posicionarLuzes();
  }).observe(document.body, {attributes: true, attributeFilter: ['class', 'data-first-run', 'data-news']});
  window.addEventListener('resize', posicionarLuzes);
}

function sincronizarBarraTitulo(/** @type {string} */ modo) {
  if (typeof document === 'undefined') return;
  try {
    if (modo === 'overlay') {
      document.body?.classList.add('custom-titlebar');
      garantirOverlayWindowControls();
      document.documentElement?.style.setProperty('--titlebar-reserve', `${reservaOverlayBarra(plataformaAtual())}px`);
      garantirBotaoMenuBarra();
      tentarInstalarCaption();
      marcarArrastoBarra();
    } else {
      if (sondagemCaption) clearInterval(sondagemCaption);
      sondagemCaption = null;
      document.querySelector('#summa-caption-controls')?.remove();
      document.body?.classList.remove('custom-titlebar');
      document.querySelector('#app-menu-button')?.remove();
      ligarLuzesMac();
    }
  } catch { /* a barra é decorativa: o SO segue mandando */ }
}

seguirEstadoDaJanela();
/* No WebView real do Tauri (`transformCallback` existe apenas no runtime
   nativo, nunca nos mocks Node/vm), antecipa `casca_config` para sobrepor o
   IPC com a carga/avaliação dos módulos ES do renderer antes de `desk.init()`. */
if (typeof (/** @type {any} */ (globalThis)).window?.__TAURI_INTERNALS__?.transformCallback === 'function') {
  void lerConfigCasca();
}
void invoke('casca_barra_modo').then((/** @type {any} */ modo) => {
  if (modo === 'overlay' || modo === 'system') {
    deskReal.titleBarMode = modo;
    sincronizarBarraTitulo(modo);
    registrarReal('titleBarMode', modo);
  }
}).catch(() => {});
