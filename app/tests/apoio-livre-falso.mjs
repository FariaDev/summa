// @ts-check
/* O disco da Livre na Mesa simulada: materiais, palco, pasta da matéria nova,
   plano e diário da promoção, com as recusas de `promocao.rs`,
   `promocao_alvos.rs`, `promocao_diario.rs` e `livre.rs`. */

const LIVRE_DIR = '/iso/free';

/**
 * @param {any} disco o disco da Mesa simulada
 * @returns {Record<string, (a: any, janela: any) => any>} os comandos
 * @example Object.assign(comandos, criarLivreFalso(disco));
 */
export function criarLivreFalso(disco) {
  /** Arquivos soltos: caminho → base64. @type {Map<string, string>} */ disco.arquivos = new Map();
  /** Pastas de palco e de matéria: caminho → nomes dos materiais. @type {Map<string, string[]>} */ disco.pastas = new Map();
  /** @type {Map<string, any>} */ disco.planos = new Map();
  /** @type {Map<string, any>} */ disco.diarios = new Map();
  let serie = 0;
  const material = (/** @type {string} */ sessao, /** @type {string} */ nome) => `${LIVRE_DIR}/${sessao}/materials/${nome}`;
  const plano = (/** @type {string} */ token) => {
    const p = disco.planos.get(token);
    if (!p) throw `plano da promoção ${token} não encontrado`;
    return p;
  };
  /* `verificar_pasta_promovida`: pasta com conteúdo que não é do plano não sai. */
  const conferirPasta = (/** @type {any} */ p) => {
    if (disco.pastas.get(p.folderPath).join() !== p.materials.map((/** @type {any} */ m) => m.name).join()) throw 'a pasta de destino tem conteúdo inesperado; nada foi apagado';
  };
  return {
    casca_free_material_gravar: (a) => {
      const path = material(a.sessaoId, a.nome);
      if (disco.arquivos.has(path)) throw `casca_free_material_gravar: material já existe: ${a.nome}; esperado nome livre.`;
      disco.arquivos.set(path, a.base64);
      return {path, bytes: Buffer.from(a.base64, 'base64').length};
    },
    casca_free_material_apagar: (a) => disco.arquivos.delete(a.caminho),
    casca_curso_material_gravar: (a) => {
      const curso = disco.config.courses.find((/** @type {any} */ c) => c.id === a.cursoId);
      const caminho = `${curso.path}/Materiais da Mesa/${a.nome}`;
      if (disco.arquivos.has(caminho)) throw `casca_curso_material_gravar: material já existe: ${a.nome}; esperado nome livre.`;
      disco.arquivos.set(caminho, a.conteudoBase64);
      return {nome: a.nome, caminho, bytes: Buffer.from(a.conteudoBase64, 'base64').length, sha256: ''};
    },
    casca_curso_material_apagar: (a) => disco.arquivos.delete(a.caminho),
    casca_livre_promover_preparar: (a) => {
      for (const m of a.materiais) if (!disco.arquivos.has(material(a.sessaoId, m.name))) throw `material ausente: ${m.name}`;
      const token = String(++serie).padStart(32, 'a');
      let folderName = a.nomePastaBase;
      for (let n = 2; disco.pastas.has(`${a.parentDir}/${folderName}`); n += 1) folderName = `${a.nomePastaBase}-${n}`;
      const p = {status: 'prepared', token, folderName, folderPath: `${a.parentDir}/${folderName}`, parentDir: a.parentDir,
        stagingPath: `${a.parentDir}/.mesa-free-staging-${token}`, materials: a.materiais, at: '', courseId: '', courseName: ''};
      disco.pastas.set(p.stagingPath, a.materiais.map((/** @type {any} */ m) => m.name));
      disco.planos.set(token, p);
      return structuredClone(p);
    },
    casca_livre_promover_plano: (a) => plano(a.token),
    casca_livre_promover_alvo: (a) => ({existe: disco.pastas.has(a.caminho), pasta: disco.pastas.has(a.caminho)}),
    casca_livre_promover_conferir: (a) => { plano(a.token); return null; },
    casca_livre_promover_commit: (a) => {
      const p = plano(a.token);
      const [palco, pasta] = [disco.pastas.has(p.stagingPath), disco.pastas.has(p.folderPath)];
      if (palco && pasta) throw 'staging e pasta de destino existem ao mesmo tempo; resolva antes de confirmar';
      if (!palco && !pasta) throw 'staging da promoção sumiu; desfaça e prepare de novo';
      if (palco) { disco.pastas.set(p.folderPath, disco.pastas.get(p.stagingPath)); disco.pastas.delete(p.stagingPath); }
      p.status = 'promoted';
      return structuredClone(p);
    },
    casca_livre_promover_devolver: (a) => {
      const p = plano(a.token);
      conferirPasta(p);
      disco.pastas.set(p.stagingPath, disco.pastas.get(p.folderPath)); disco.pastas.delete(p.folderPath);
      p.status = 'prepared';
      return null;
    },
    casca_livre_promover_desfazer: (a) => {
      const p = plano(a.token);
      if (p.status !== 'prepared' && disco.pastas.has(p.folderPath)) { conferirPasta(p); if (!a.conferir) disco.pastas.delete(p.folderPath); }
      if (!a.conferir) disco.pastas.delete(p.stagingPath);
      return true;
    },
    casca_livre_promover_esquecer: (a) => { disco.planos.delete(a.token); return null; },
    casca_livre_promover_listar: () => [...disco.planos.values()].map((p) => ({token: p.token, status: p.status, palco: disco.pastas.has(p.stagingPath), pasta: disco.pastas.has(p.folderPath)})),
    casca_livre_promover_legado: () => ({estado: 'existente'}),
    casca_livre_diario_abrir: (a) => {
      disco.diarios.set(a.token, {fase: 'prepared', registro: a.registro, desk: disco.estadoJson, config: JSON.stringify(disco.config)});
      return null;
    },
    casca_livre_diario_marcar: (a) => { disco.diarios.get(a.token).fase = a.fase; return null; },
    casca_livre_diario_restaurar: (a) => {
      const d = disco.diarios.get(a.token);
      /* `estado_com_registros_atuais`: os registros da Livre são os de agora. */
      const desk = JSON.parse(d.desk);
      const agora = JSON.parse(disco.estadoJson)?.free?.workspaces;
      if (agora && desk.free?.workspaces) desk.free.workspaces = agora;
      disco.estadoJson = JSON.stringify(desk);
      disco.config = JSON.parse(d.config);
      return null;
    },
    casca_livre_diario_concluir: (a) => { disco.diarios.delete(a.token); disco.planos.delete(a.token); return null; },
    casca_livre_diarios_listar: () => [...disco.diarios].map(([token, d]) => ({token, journal: {fase: d.fase, registro: d.registro}})),
  };
}
