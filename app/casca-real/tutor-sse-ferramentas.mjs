// @ts-check
/* Nome das ferramentas do SSE do tutor, separado do boot para ser provado em
   Node: `session.tool.called` chega sem nome e o fallback `message.part.*`
   segue a leitura da 1.5.3 (`opencode-events.cjs:271`). Ids não-string nunca
   são convertidos — `String(objeto)` cunhava a chave falsa "[object Object]".
   O id para no teto de 160 do `toolCallId` (`shim-boot.mjs:4199`); nomes
   acima de 128 são ignorados sem descartar o id, porque a 1.5.3 não trunca
   nomes e um fallback errado é pior que o nome real anterior. */

const ID_FERRAMENTA_MAX = 160;
const NOME_FERRAMENTA_MAX = 128;
const IDS_AVISADOS_MAX = 256;

/* O mesmo início pode chegar por `message.part.*` e `session.tool.called`;
   a memória passada pelo chamador é a chave natural do conjunto, sem estado
   global vazando entre testes ou sessões. */
/** @type {WeakMap<Map<string, string>, Map<string, {nomeReal: boolean, temEntrada: boolean}>>} */
const chamadasAvisadasPorMemoria = new WeakMap();

/** @param {unknown} valor @returns {Record<string, unknown> | null} */
function registroSseDe(valor) {
  return valor && typeof valor === 'object' && !Array.isArray(valor)
    ? /** @type {Record<string, unknown>} */ (valor)
    : null;
}

/** @param {unknown} valor @returns {string} */
function textoFerramentaSse(valor) {
  return typeof valor === 'string' && valor !== '' ? valor : '';
}

/** Nome aceito na memória; fora do teto é ignorado, nunca truncado. @param {unknown} valor @returns {string} */
function nomeFerramentaSse(valor) {
  const texto = textoFerramentaSse(valor);
  return texto.length <= NOME_FERRAMENTA_MAX ? texto : '';
}

/**
 * Fonte normalizada do evento: `session.tool.*` usa o próprio `data`;
 * `message.part.updated|delta` usa `data.part` (ou o próprio `data`, como o
 * leitor fiel) e só quando a parte é de ferramenta.
 * @param {unknown} quadro
 * @returns {{fase: 'inicio' | 'chamada', fonte: Record<string, unknown>, nomeDaParte?: boolean, estado?: Record<string, unknown>} | null}
 */
function ferramentaDoQuadroSse(quadro) {
  const envelope = registroSseDe(quadro);
  if (!envelope || typeof envelope.type !== 'string') return null;
  const dados = registroSseDe(envelope.data) || {};
  if (envelope.type === 'session.tool.input.started') return {fase: 'inicio', fonte: dados, nomeDaParte: false};
  if (envelope.type === 'session.tool.called') return {fase: 'chamada', fonte: dados};
  if (envelope.type !== 'message.part.updated' && envelope.type !== 'message.part.delta') return null;
  const parte = registroSseDe(dados.part) || dados;
  if (parte.type !== 'tool') return null;
  return {fase: 'inicio', fonte: parte, nomeDaParte: true, estado: registroSseDe(parte.state) || {}};
}

/** @param {Record<string, unknown>} parte @param {Record<string, unknown>} estado @returns {string} */
function statusDaParte(parte, estado) {
  const status = estado.status || parte.status;
  return typeof status === 'string' ? status : '';
}

/** Mantém no máximo 256 ids, removendo o mais antigo primeiro. @param {Map<string, string>} nomesFerramentas */
function podarNomesFerramentas(nomesFerramentas) {
  if (nomesFerramentas.size <= 256) return;
  const maisAntigo = nomesFerramentas.keys().next().value;
  if (maisAntigo) nomesFerramentas.delete(maisAntigo);
}

/**
 * Avisa uma vez por id nesta memória, mas permite reaviso se um quadro
 * anterior chegou incompleto (`'tool'` ou `{}`) e o seguinte trouxe nome
 * real ou entrada preenchida; duplicar a mesma invocação completa continua
 * bloqueado para não fazer outra peça herdar o id.
 * @param {Map<string, string>} nomesFerramentas
 * @param {(nome: string, entrada: Record<string, unknown>, id: string) => void} aoChamada
 * @param {string} nome @param {Record<string, unknown>} entrada @param {string} id
 */
function avisarChamadaUmaVez(nomesFerramentas, aoChamada, nome, entrada, id) {
  let avisados = chamadasAvisadasPorMemoria.get(nomesFerramentas);
  if (!avisados) {
    avisados = new Map();
    chamadasAvisadasPorMemoria.set(nomesFerramentas, avisados);
  }
  const nomeReal = nome !== 'tool';
  const temEntrada = Object.keys(entrada).length > 0;
  const anterior = avisados.get(id);
  const melhoraNome = !anterior || (!anterior.nomeReal && nomeReal);
  const melhoraEntrada = !anterior || (!anterior.temEntrada && temEntrada);
  if (!melhoraNome && !melhoraEntrada) return;
  avisados.set(id, {
    nomeReal: Boolean(anterior?.nomeReal) || nomeReal,
    temEntrada: Boolean(anterior?.temEntrada) || temEntrada,
  });
  if (avisados.size > IDS_AVISADOS_MAX) {
    const maisAntigo = avisados.keys().next().value;
    if (maisAntigo) avisados.delete(maisAntigo);
  }
  aoChamada(nome, entrada, id);
}

/** @param {{fase: 'inicio' | 'chamada', fonte: Record<string, unknown>, nomeDaParte?: boolean}} alvo @param {Record<string, unknown>} fonte @returns {string} */
function nomeVistoDoAlvo(alvo, fonte) {
  return alvo.nomeDaParte
    ? nomeFerramentaSse(fonte.tool) || nomeFerramentaSse(fonte.name)
    : nomeFerramentaSse(fonte.name) || nomeFerramentaSse(fonte.tool);
}

/** @param {Map<string, string>} nomesFerramentas @param {string} id @param {boolean} nomeDaParte @param {string} nomeVisto @returns {string} */
function memorizarNomeFerramenta(nomesFerramentas, id, nomeDaParte, nomeVisto) {
  const anterior = nomesFerramentas.get(id) || '';
  const anteriorPreservado = nomeDaParte ? anterior : '';
  const nome = nomeVisto || anteriorPreservado || 'tool';
  nomesFerramentas.set(id, nome);
  podarNomesFerramentas(nomesFerramentas);
  return nome;
}

/** @param {Map<string, string>} nomesFerramentas @param {(nome: string, entrada: Record<string, unknown>, id: string) => void} aoChamada @param {Record<string, unknown>} fonte @param {Record<string, unknown>} estado @param {string} id @param {string} nome */
function observarParteFerramenta(nomesFerramentas, aoChamada, fonte, estado, id, nome) {
  const status = statusDaParte(fonte, estado);
  if (status === 'completed' || status === 'error') {
    nomesFerramentas.delete(id);
    return;
  }
  if (status !== 'running' && status !== 'pending') return;
  const entrada = registroSseDe(estado.input ?? fonte.input) || {};
  avisarChamadaUmaVez(nomesFerramentas, aoChamada, nome, entrada, id);
}

/** @param {Map<string, string>} nomesFerramentas @param {(nome: string, entrada: Record<string, unknown>, id: string) => void} aoChamada @param {Record<string, unknown>} fonte @param {string} id */
function observarChamadaDireta(nomesFerramentas, aoChamada, fonte, id) {
  const nome = nomeFerramentaSse(fonte.name) || nomeFerramentaSse(fonte.tool) || nomesFerramentas.get(id) || '';
  nomesFerramentas.delete(id);
  if (!nome) return;
  avisarChamadaUmaVez(nomesFerramentas, aoChamada, nome, registroSseDe(fonte.input) || {}, id);
}

/**
 * Atualiza a memória id → nome e avisa a chamada consumida. Em parte de
 * ferramenta, `running`/`pending` já é a chamada da 1.5.3; `completed`/`error`
 * encerra o id para que a memória não cresça com parte final repetida.
 * @param {unknown} quadro quadro SSE `{type,data}`
 * @param {Map<string, string>} nomesFerramentas memória id → nome
 * @param {(nome: string, entrada: Record<string, unknown>, id: string) => void} aoChamada
 */
export function observarFerramentaTutorSse(quadro, nomesFerramentas, aoChamada) {
  const alvo = ferramentaDoQuadroSse(quadro);
  if (!alvo) return;
  const {fonte} = alvo;
  const id = alvo.nomeDaParte === true ? fonte.id || fonte.callID : fonte.id;
  if (typeof id !== 'string' || id === '' || id.length > ID_FERRAMENTA_MAX) return;
  if (alvo.fase !== 'inicio') return observarChamadaDireta(nomesFerramentas, aoChamada, fonte, id);
  const nome = memorizarNomeFerramenta(nomesFerramentas, id, alvo.nomeDaParte === true, nomeVistoDoAlvo(alvo, fonte));
  if (alvo.nomeDaParte === true) observarParteFerramenta(nomesFerramentas, aoChamada, fonte, alvo.estado || {}, id, nome);
}
