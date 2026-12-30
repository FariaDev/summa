// @ts-check
/* Contrato curado do shim com o host (F2, F3, F4 e F6a), pelos gestos da mesa:
   o shim inteiro roda na Mesa simulada e cada `invoke` que sai dele tem de
   levar exatamente estes campos. Um campo a mais (um caminho ou um token que o
   renderer voltou a escolher) ou a menos reprova. A adoção de pacote (F5) e os
   seletores de backup e pacote estão em `casca-adocao-pacote-fiel.test.mjs`. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {CURSOS, LIVRE, criarMesaSimulada, criarTela} from './apoio-mesa-simulada.mjs';

/** Comando → os conjuntos de campos aceitos. */
const CONTRATO = /** @type {Record<string, string[][]>} */ ({
  casca_curso_material_gravar: [['conteudoBase64', 'cursoId', 'nome']],
  casca_curso_material_apagar: [['caminho', 'cursoId']],
  casca_livre_material_copiar: [['cursoId', 'nomeOrigem', 'sessaoId']],
  casca_livre_diario_abrir: [['arquivos', 'registro', 'token']],
  casca_livre_diario_marcar: [['fase', 'token']],
  casca_livre_diario_restaurar: [['token']],
  casca_livre_diario_concluir: [['token']],
  casca_livre_diarios_listar: [[]],
  casca_livre_promover_preparar: [['materiais', 'nomePastaBase', 'parentDir', 'sessaoId']],
  casca_livre_promover_commit: [['token']],
  casca_livre_promover_conferir: [['token']],
  casca_livre_promover_desfazer: [['token'], ['conferir', 'token']],
  casca_livre_promover_devolver: [['token']],
  casca_livre_promover_esquecer: [['token']],
  casca_livre_promover_alvo: [['caminho']],
  casca_pacote_exportar: [['cursoId', 'incluirConversas', 'nomeArquivo', 'pastaDestino']],
  casca_copia_config_gravar: [['runtime', 'texto']],
});
/** Comandos do contrato que algum teste daqui fez o shim chamar. @type {Set<string>} */
const vistos = new Set();
const PASTA = '/iso/novas';

/** @param {ReturnType<typeof criarMesaSimulada>} mesa */
function conferirContrato(mesa) {
  for (const [comando, args] of mesa.chamadas) {
    const aceitos = CONTRATO[comando];
    if (!aceitos) continue;
    vistos.add(comando);
    const campos = Object.keys(args).sort().join();
    assert.ok(aceitos.some((lista) => [...lista].sort().join() === campos),
      `${comando}: mandou {${campos}}; o contrato aceita ${aceitos.map((l) => `{${l.join()}}`).join(' ou ')}`);
  }
}
/** @param {ReturnType<typeof criarMesaSimulada>} mesa @param {string} comando */
const pedidos = (mesa, comando) => mesa.chamadas.filter(([c]) => c === comando).map(([, a]) => a);

async function abrir() {
  const mesa = criarMesaSimulada();
  Object.assign(mesa.extras, {
    casca_material_gerar_pdf: () => ({ok: true, pdfBase64: Buffer.from('%PDF-1.7 aula').toString('base64'), modelo: 'livre', opcoes: null}),
    casca_escolher: () => ({caminho: PASTA}),
    casca_livre_material_copiar: (/** @type {any} */ a) => ({nome: a.nomeOrigem, relativo: `Materiais da Mesa/${a.nomeOrigem}`, caminho: `${CURSOS[0].path}/Materiais da Mesa/${a.nomeOrigem}`, bytes: 1, sha256: ''}),
  });
  /** @type {any} */ const m = {mesa};
  m.abrirJanela = async () => {
    const janela = await mesa.abrirJanela();
    m.janela = janela;
    m.desk = () => janela.g.desk;
    m.tela = criarTela(mesa, janela);
    await mesa.esperar(m.tela.abrir());
  };
  await m.abrirJanela();
  return m;
}

/** Na Livre, com um PDF gerado nela. */
async function naLivreComMaterial() {
  const m = await abrir();
  await m.mesa.esperar(m.tela.trocarCurso(LIVRE));
  const {material} = await m.mesa.esperar(m.desk().freeSaveMaterial({title: 'Aula', markdown: '# Aula'}));
  m.material = material;
  m.promover = () => m.mesa.esperar(m.desk().freePromote({name: 'Óptica'}));
  return m;
}

const registroLivre = (/** @type {any} */ mesa) => /** @type {any} */ (Object.values(JSON.parse(mesa.disco.estadoJson).free.workspaces)[0]);
/** O token que o host deu no preparo é o único que as operações seguintes usam. */
function conferirToken(/** @type {any} */ mesa, /** @type {string[]} */ comandos) {
  const token = String(mesa.chamadas.filter(([c]) => c === 'casca_livre_promover_preparar').length).padStart(32, 'a');
  for (const comando of comandos) {
    const lista = pedidos(mesa, comando);
    assert.ok(lista.length, `o shim não chamou ${comando}`);
    for (const a of lista) assert.equal(a.token, token, `${comando}: token que não veio do host`);
  }
}

test('salvar PDF na matéria e desfazer quando o estado não grava mandam só cursoId', async () => {
  const m = await abrir();
  await m.mesa.esperar(m.desk().courseSaveMaterial({title: 'Aula', markdown: '# Aula'}));
  m.mesa.falhar('casca_gravar_estado');
  await m.mesa.esperar(m.desk().courseSaveMaterial({title: 'Outra', markdown: '# Outra'})).catch(() => {});
  assert.equal(pedidos(m.mesa, 'casca_curso_material_gravar').length, 2);
  assert.equal(pedidos(m.mesa, 'casca_curso_material_apagar').length, 1);
  conferirContrato(m.mesa);
});

test('copiar material da Livre para uma matéria manda sessão, nome e cursoId', async () => {
  const m = await naLivreComMaterial();
  await m.mesa.esperar(m.desk().freeAddMaterial({materialId: m.material.id, courseId: 'calculo'}));
  assert.equal(pedidos(m.mesa, 'casca_livre_material_copiar').length, 1);
  conferirContrato(m.mesa);
});

test('promover: o host dá o token, o diário leva só rótulos e o material vai sem caminho', async () => {
  const m = await naLivreComMaterial();
  await m.promover();
  assert.deepEqual(pedidos(m.mesa, 'casca_escolher'), [{tipo: 'pasta', titulo: 'Onde criar a nova matéria?', campo: 'promocao'}]);
  const [preparo] = pedidos(m.mesa, 'casca_livre_promover_preparar');
  assert.deepEqual(preparo.materiais.map((/** @type {any} */ x) => Object.keys(x).sort()), [['bytes', 'name', 'sha256']]);
  const [diario] = pedidos(m.mesa, 'casca_livre_diario_abrir');
  assert.deepEqual(diario.arquivos, [{rotulo: 'desk'}, {rotulo: 'config'}]);
  assert.deepEqual([diario.registro.configFile, diario.registro.deskFile, diario.registro.descriptorFile], ['config', 'desk', '']);
  conferirToken(m.mesa, ['casca_livre_promover_conferir', 'casca_livre_promover_commit',
    'casca_livre_diario_abrir', 'casca_livre_diario_marcar', 'casca_livre_diario_concluir']);
  conferirContrato(m.mesa);
});

test('com o tutor respondendo, a Livre não vira matéria e nem a pasta é pedida', async () => {
  const m = await naLivreComMaterial();
  const resposta = m.tela.escrever('Explique lentes');
  await m.mesa.relogio.andar(2000);
  await assert.rejects(m.promover(), /free\.promote\.waitTutor/);
  assert.equal(pedidos(m.mesa, 'casca_escolher').length, 0);
  assert.equal(pedidos(m.mesa, 'casca_livre_promover_preparar').length, 0);
  await Promise.resolve(resposta).catch(() => {});
});

test('commit recusado desfaz por token e esquece o plano', async () => {
  const m = await naLivreComMaterial();
  m.mesa.falhar('casca_livre_promover_commit');
  await assert.rejects(m.promover());
  conferirToken(m.mesa, ['casca_livre_diario_restaurar', 'casca_livre_promover_desfazer', 'casca_livre_promover_esquecer']);
  assert.equal(m.mesa.disco.planos.size, 0);
  conferirContrato(m.mesa);
});

test('destino que aparece antes do commit: o plano é esquecido', async () => {
  const m = await naLivreComMaterial();
  m.mesa.segurar('casca_livre_promover_conferir');
  const promessa = m.desk().freePromote({name: 'Óptica'});
  promessa.catch(() => {});
  await m.mesa.relogio.andar(2000);
  const [plano] = [...m.mesa.disco.planos.values()];
  m.mesa.disco.pastas.set(plano.folderPath, []);
  m.mesa.soltar('casca_livre_promover_conferir');
  await assert.rejects(m.mesa.esperar(promessa), /destAppeared/);
  conferirToken(m.mesa, ['casca_livre_promover_esquecer']);
  conferirContrato(m.mesa);
});

test('recibo que não grava devolve a pasta ao palco por token', async () => {
  const m = await naLivreComMaterial();
  m.mesa.segurar('casca_livre_promover_commit');
  const promessa = m.desk().freePromote({name: 'Óptica'});
  promessa.catch(() => {});
  await m.mesa.relogio.andar(2000);
  m.mesa.falhar('casca_gravar_estado');
  m.mesa.soltar('casca_livre_promover_commit');
  await assert.rejects(m.mesa.esperar(promessa));
  conferirToken(m.mesa, ['casca_livre_promover_devolver']);
  conferirContrato(m.mesa);
});

/* Palco e pasta somem com o app fechado no meio do commit: com o diário quem
   decide é a retomada do commit; sem ele, a varredura do registro. */
for (const [caso, semDiario] of /** @type {const} */ ([['com diário', false], ['sem diário', true]])) {
  test(`commit interrompido ${caso}, sem palco nem pasta: o plano é esquecido na abertura`, async () => {
    const m = await naLivreComMaterial();
    m.mesa.segurar('casca_livre_promover_commit');
    m.desk().freePromote({name: 'Óptica'}).catch(() => {});
    await m.mesa.relogio.andar(2000);
    assert.equal(registroLivre(m.mesa).promotion.status, 'committing');
    m.janela.matar();
    m.mesa.soltar('casca_livre_promover_commit');
    m.mesa.disco.pastas.clear();
    if (semDiario) m.mesa.disco.diarios.clear();
    /* A varredura de planos órfãos esquece um `prepared` sozinha e esconderia a
       falta: em `committing` ela preserva, e só a promoção pode esquecer. */
    for (const plano of m.mesa.disco.planos.values()) plano.status = 'committing';
    m.mesa.chamadas.splice(0, m.mesa.chamadas.findIndex(([c]) => c === 'casca_livre_promover_preparar'));
    await m.abrirJanela();
    await m.mesa.relogio.andar(2000);
    conferirToken(m.mesa, ['casca_livre_promover_esquecer']);
    assert.equal(registroLivre(m.mesa).promotion, null);
    conferirContrato(m.mesa);
  });
}

test('backup grava só runtime e texto, e a exportação só o cursoId', async () => {
  const m = await abrir();
  Object.assign(m.mesa.extras, {
    casca_copia_config_ler: () => (m.config || {}),
    casca_copia_config_gravar: (/** @type {any} */ a) => { m.config = JSON.parse(a.texto); return m.config; },
    casca_copia_guardar_destino: (/** @type {any} */ a) => a.alvo,
    casca_stat_simples: () => ({ehArquivo: false, tamanho: 0, mtimeMs: 0}),
    casca_pacote_exportar: () => ({file: `${PASTA}/c.mesa-materia`}),
  });
  await m.mesa.esperar(m.desk().backupPickFolder());
  await m.mesa.esperar(m.desk().backupConfig({destination: PASTA}));
  await m.mesa.esperar(m.desk().shareExportCourse({directory: PASTA, conversations: true}));
  const [{texto}] = pedidos(m.mesa, 'casca_copia_config_gravar');
  assert.equal(JSON.parse(texto).destination, PASTA, 'o destino vai só dentro do texto');
  assert.equal(pedidos(m.mesa, 'casca_pacote_exportar')[0].cursoId, 'calculo');
  conferirContrato(m.mesa);
});

test('todo comando do contrato foi exercitado por algum gesto', () => {
  const faltam = Object.keys(CONTRATO).filter((comando) => !vistos.has(comando));
  assert.deepEqual(faltam, [], 'comandos do contrato que nenhum gesto exercitou');
});
