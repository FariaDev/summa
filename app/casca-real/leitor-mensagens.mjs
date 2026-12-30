// @ts-check
/* Normalização de mensagens legadas para a forma do renderer (espelho de
   `src/agents/history.cjs` da 1.5.3): bruto do SDK/descritor/Pi → lista
   {role, content[], timestamp?, uuid?, serverId?, model?} na ordem de
   origem, com toolResult virando mensagem própria no ponto em que apareceu
   e imagem por referência `{attachment}` preservada para o leitor resolver
   os bytes. Lixo é pulado; nada lança. Módulo irmão de `leitor-legado.mjs`
   (que importa daqui), como `history.cjs` para `conversations.cjs`. */

const MAX_TEXTO = 400000;
const MAX_FERRAMENTA = 200;
const MAX_ARGUMENTOS = 262144;
const MAX_IMAGEM_BYTES = 8 * 1024 * 1024;
const MAX_IMAGEM_CHARS = Math.ceil(MAX_IMAGEM_BYTES / 3) * 4;
const MAX_FONTE = 2000;
const MAX_PARTES = 200;
const MAX_DETALHES = 20000;
const MAX_MODELO = 400;
const PAPEIS = {user: 'user', assistant: 'assistant', toolResult: 'toolResult', tool_result: 'toolResult', 'tool-result': 'toolResult', tool: 'toolResult'};

/** @param {unknown} valor @returns {boolean} objeto simples */
function ehObjetoLegado(valor) {
  return !!valor && typeof valor === 'object' && !Array.isArray(valor);
}

/** @param {unknown} valor @returns {string} texto ou vazio (número finito vira texto, como o fiel) */
function textoLegado(valor) {
  return typeof valor === 'string' ? valor : (typeof valor === 'number' && Number.isFinite(valor) ? String(valor) : '');
}

/** @param {string} texto @param {number} teto @returns {string} */
function cortar(texto, teto) {
  return texto.length > teto ? texto.slice(0, teto) : texto;
}

/** @param {unknown} valor @returns {{model: string, modelName: string} | null} campos do modelo (espelho `modelFields`) */
function camposModeloLegado(valor) {
  let completo = '';
  if (typeof valor === 'string') completo = valor.trim();
  else if (ehObjetoLegado(valor)) {
    const provedor = textoLegado(valor.providerID || valor.provider).trim();
    const id = textoLegado(valor.id || valor.modelID).trim();
    completo = provedor && id ? `${provedor}/${id}` : id;
  }
  if (!completo) return null;
  completo = cortar(completo, MAX_MODELO);
  const corte = completo.indexOf('/');
  const modelName = corte > 0 && corte < completo.length - 1 ? completo.slice(corte + 1) : completo;
  return {model: completo, modelName};
}

/** @param {unknown} valor @returns {unknown} detalhe JSON dentro do teto, ou undefined */
function detalheLimitado(valor) {
  if (valor === undefined) return undefined;
  try {
    const json = JSON.stringify(valor);
    if (typeof json !== 'string') return undefined;
    if (json.length > MAX_DETALHES) return {truncated: true, length: json.length};
    const lido = JSON.parse(json);
    return lido === null ? undefined : lido;
  } catch { return undefined; }
}

/** @param {Record<string, any>} bloco @returns {Record<string, any> | null} */
function parteImagemLegada(bloco) {
  const aninhada = ehObjetoLegado(bloco.source) ? bloco.source : null;
  let dados = textoLegado(aninhada ? aninhada.data : bloco.data);
  let mime = textoLegado(aninhada ? (aninhada.media_type || aninhada.mimeType) : (bloco.mimeType || bloco.mime));
  const anexo = textoLegado(bloco.attachment);
  const ref = typeof bloco.source === 'string' ? bloco.source : (typeof bloco.ref === 'string' ? bloco.ref : '');
  if (!dados && anexo && anexo.length <= 100) {
    const parte = {type: 'image', attachment: anexo, mimeType: cortar(mime || 'image/png', 100)};
    if (ref) parte.source = cortar(ref, MAX_FONTE);
    const tamanho = Number(bloco.bytes);
    if (Number.isInteger(tamanho) && tamanho > 0 && tamanho <= MAX_IMAGEM_BYTES) parte.bytes = tamanho;
    return parte;
  }
  if (!dados) return null;
  if (dados.startsWith('data:')) {
    const casa = /^data:([^;,]*);base64,([A-Za-z0-9+/=]*)$/.exec(dados);
    if (!casa) return null;
    mime = mime || casa[1];
    dados = casa[2];
    if (!dados) return null;
  }
  if (dados.length > MAX_IMAGEM_CHARS) return null;
  const parte = {type: 'image', data: dados, mimeType: cortar(mime || 'image/png', 100)};
  if (ref) parte.source = cortar(ref, MAX_FONTE);
  return parte;
}

/** @param {unknown} valor @returns {any} */
function argumentosLegados(valor) {
  if (valor == null) return {};
  if (typeof valor === 'string') {
    try { const lido = JSON.parse(valor); return lido == null ? {} : lido; } catch { return {}; }
  }
  return valor;
}

/** @param {Record<string, any>} bloco @returns {Record<string, any>} */
function parteChamadaLegada(bloco) {
  const parte = {type: 'toolCall'};
  const id = cortar(textoLegado(bloco.id), MAX_FERRAMENTA);
  const nome = cortar(textoLegado(bloco.name), MAX_FERRAMENTA);
  if (id) parte.id = id;
  if (nome) parte.name = nome;
  if (bloco.result !== undefined) parte.result = cortar(textoLegado(bloco.result), MAX_TEXTO);
  if (bloco.isError === true) parte.isError = true;
  const fim = Number(bloco.endedAt);
  if (Number.isFinite(fim) && fim > 0) parte.endedAt = fim;
  if (bloco.argumentsTruncated === true) {
    parte.arguments = {};
    parte.argumentsTruncated = true;
    return parte;
  }
  const args = argumentosLegados(bloco.arguments !== undefined ? bloco.arguments : bloco.input);
  let json = null;
  try { json = JSON.stringify(args); } catch { /* cai no truncado abaixo */ }
  if (json == null || json.length > MAX_ARGUMENTOS) {
    parte.arguments = {};
    parte.argumentsTruncated = true;
  } else {
    parte.arguments = args;
  }
  return parte;
}

/** @param {Record<string, any>} bloco @returns {Record<string, any>} */
function parteResultadoLegada(bloco) {
  const toolCallId = cortar(textoLegado(bloco.tool_use_id || bloco.toolCallId || bloco.id), MAX_FERRAMENTA);
  let texto = '';
  if (typeof bloco.content === 'string') texto = bloco.content;
  else if (Array.isArray(bloco.content)) {
    texto = bloco.content.map((item) => typeof item === 'string' ? item : textoLegado(item && item.text)).filter(Boolean).join('\n');
  } else if (typeof bloco.text === 'string') texto = bloco.text;
  return {
    type: 'toolResult', toolCallId,
    text: cortar(texto, MAX_TEXTO),
    isError: bloco.is_error === true || bloco.isError === true,
  };
}

/** @param {unknown} bloco @returns {Record<string, any> | null} */
function parteLegada(bloco) {
  if (typeof bloco === 'string') return {type: 'text', text: cortar(bloco, MAX_TEXTO)};
  if (!ehObjetoLegado(bloco)) return null;
  const tipo = textoLegado(bloco.type);
  if (tipo === 'text') return {type: 'text', text: cortar(textoLegado(bloco.text), MAX_TEXTO)};
  if (tipo === 'thinking') {
    const pensando = cortar(textoLegado(bloco.thinking !== undefined ? bloco.thinking : bloco.text), MAX_TEXTO);
    return pensando ? {type: 'thinking', thinking: pensando} : null;
  }
  if (tipo === 'image') return parteImagemLegada(bloco);
  if (tipo === 'tool_use' || tipo === 'toolCall') return parteChamadaLegada(bloco);
  if (tipo === 'tool_result' || tipo === 'toolResult') return parteResultadoLegada(bloco);
  return null;
}

/** @param {Record<string, any>} entrada @param {Record<string, any>} fonte @returns {number} */
function carimboLegado(entrada, fonte) {
  for (const valor of [fonte.timestamp, entrada.timestamp, fonte.createdAt, fonte.created_at, entrada.createdAt]) {
    const numero = Number(valor);
    if (Number.isFinite(numero) && numero > 0) return numero;
  }
  return 0;
}

/** @param {string} papel @param {Record<string, any>[]} partes @param {number} carimbo
 * @param {{model: string, modelName: string} | null} modelo @param {string} uuid @param {string} serverId
 * @returns {Record<string, any>} */
function mensagemLegada(papel, partes, carimbo, modelo, uuid, serverId) {
  const mensagem = {role: papel, content: partes.slice(0, MAX_PARTES)};
  if (carimbo) mensagem.timestamp = carimbo;
  if (uuid) mensagem.uuid = uuid;
  if (serverId) mensagem.serverId = serverId;
  if (modelo) Object.assign(mensagem, modelo);
  return mensagem;
}

/** @param {Record<string, any>} resultado @param {number} carimbo @param {unknown} detalhes
 * @returns {Record<string, any>} */
function mensagemResultadoLegada(resultado, carimbo, detalhes) {
  const mensagem = {role: 'toolResult', content: [{type: 'text', text: cortar(textoLegado(resultado.text), MAX_TEXTO)}]};
  if (carimbo) mensagem.timestamp = carimbo;
  if (textoLegado(resultado.toolCallId)) mensagem.toolCallId = cortar(textoLegado(resultado.toolCallId), MAX_FERRAMENTA);
  if (resultado.isError === true) mensagem.isError = true;
  const cap = detalhes !== undefined ? detalheLimitado(detalhes) : detalheLimitado(resultado.details);
  if (cap !== undefined) mensagem.details = cap;
  return mensagem;
}

/** @param {any} entrada @returns {Record<string, any>[]} */
function normalizarUmaLegada(entrada) {
  const fonte = ehObjetoLegado(entrada.message) ? entrada.message : entrada;
  const papel = PAPEIS[textoLegado(fonte.role || entrada.role)];
  if (!papel) return [];
  const carimbo = carimboLegado(entrada, fonte);
  const uuid = cortar(textoLegado(fonte.uuid || entrada.uuid), MAX_FERRAMENTA);
  const serverId = cortar(textoLegado(fonte.serverId || entrada.serverId), MAX_FERRAMENTA);
  const modelo = papel === 'assistant'
    ? camposModeloLegado(fonte.model !== undefined ? fonte.model : entrada.model) : null;
  const detalhesMensagem = detalheLimitado(fonte.details !== undefined ? fonte.details : entrada.details);
  const detalhes = detalhesMensagem !== undefined ? detalhesMensagem : detalheLimitado(entrada.tool_use_result);
  const blocos = typeof fonte.content === 'string'
    ? [{type: 'text', text: fonte.content}]
    : (Array.isArray(fonte.content) ? fonte.content : []);
  if (papel === 'toolResult') {
    const partes = [];
    const resultados = [];
    for (const bloco of blocos) {
      const parte = parteLegada(bloco);
      if (!parte) continue;
      if (parte.type === 'toolResult') resultados.push(parte);
      else partes.push(parte);
    }
    const id = cortar(textoLegado(fonte.toolCallId || entrada.toolCallId), MAX_FERRAMENTA);
    const texto = cortar(partes.filter((p) => p.type === 'text').map((p) => p.text).join('\n'), MAX_TEXTO);
    const erro = fonte.isError === true || entrada.isError === true || resultados.some((r) => r.isError === true);
    const saida = [];
    if (texto || id || erro || detalhes !== undefined) {
      saida.push(mensagemResultadoLegada({toolCallId: id, text: texto, isError: erro}, carimbo, detalhes));
    }
    const unico = resultados.length === 1;
    for (const resultado of resultados) saida.push(mensagemResultadoLegada(resultado, carimbo, unico ? detalhes : undefined));
    return saida;
  }
  const totalResultados = blocos.filter((b) => ehObjetoLegado(b) && parteLegada(b)?.type === 'toolResult').length;
  const saida = [];
  let pendentes = [];
  const despejar = () => {
    if (!pendentes.length) return;
    saida.push(mensagemLegada(papel, pendentes, carimbo, modelo, uuid, serverId));
    pendentes = [];
  };
  for (const bloco of blocos) {
    const parte = parteLegada(bloco);
    if (!parte) continue;
    if (parte.type === 'toolResult') {
      despejar();
      saida.push(mensagemResultadoLegada(parte, carimbo, totalResultados === 1 ? detalhes : undefined));
    } else {
      pendentes.push(parte);
    }
  }
  despejar();
  return saida;
}

/**
 * Mensagens cruas/normalizadas → forma do renderer (espelho de
 * `normalizeClaudeMessages`): ordem preservada, lixo pulado, nunca lança.
 * @param {unknown} bruto @returns {Record<string, any>[]}
 */
function normalizarMensagensLegadas(bruto) {
  /** @type {unknown[]} */
  let entradas = [];
  if (typeof bruto === 'string') {
    const texto = bruto.trim();
    if (!texto) return [];
    try {
      const lido = JSON.parse(texto);
      entradas = Array.isArray(lido) ? lido : (ehObjetoLegado(lido) ? (Array.isArray(lido.messages) && !lido.role ? lido.messages : [lido]) : []);
    } catch {
      entradas = [];
      for (const linha of texto.split('\n')) {
        if (!linha.trim()) continue;
        try { const lido = JSON.parse(linha); if (ehObjetoLegado(lido)) entradas.push(lido); } catch { /* linha fora */ }
      }
    }
  } else if (Array.isArray(bruto)) {
    entradas = bruto;
  } else if (ehObjetoLegado(bruto)) {
    entradas = Array.isArray(bruto.messages) && !bruto.role ? bruto.messages : [bruto];
  }
  const saida = [];
  for (const entrada of entradas) {
    if (!ehObjetoLegado(entrada)) continue;
    saida.push(...normalizarUmaLegada(entrada));
  }
  return saida;
}

export {MAX_ARGUMENTOS, MAX_DETALHES, MAX_FERRAMENTA, MAX_FONTE, MAX_IMAGEM_BYTES, MAX_IMAGEM_CHARS, MAX_MODELO, MAX_PARTES, MAX_TEXTO, camposModeloLegado, cortar, ehObjetoLegado, normalizarMensagensLegadas, textoLegado};
