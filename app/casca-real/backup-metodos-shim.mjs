// @ts-check
// B.11 R3: os 15 métodos desk.* de backup/share (objeto `metodos` da
// fábrica em backup-shim.mjs). A lógica compartilhada chega pelo contexto
// injetado; este módulo monta as assinaturas fiéis do host + services.
// Corte 18/12 (Lucas): "Versionar no Git" do Backup saiu do porte.

/** @param {any} previa @returns {any} prévia sem conversas Pi antigas (cortado 18/12) */
function filtrarPreviaSemPi(previa) {
  if (!previa || typeof previa !== 'object' || !Array.isArray(previa.conversations)) return previa;
  const conversations = previa.conversations.filter((/** @type {any} */ entrada) => !(entrada && typeof entrada === 'object' && entrada.engine === 'pi'));
  const counts = previa.counts && typeof previa.counts === 'object' && typeof previa.counts.conversations === 'number'
    ? {...previa.counts, conversations: conversations.length}
    : previa.counts;
  return {...previa, conversations, ...(counts ? {counts} : {})};
}

/** @param {any} ctx */
export function montarMetodosBackup(ctx) {
  const {
    invoke, runtime, t, guarded, verificar, previaRestauracao,
    aplicarRestauracao, cancelarRestauracao, materiaAtiva,
    cursoParaExportar, argumentosImportacao, pastaAutorizada,
    estatisticaSimples, escolherPasta,
    escolherArquivoMateria, abrirPasta, cursoAtivoId, ajustesAgora,
    destinoGuardado, rodar, idioma, pastasEscolhidas, pacotesEscolhidos,
    lerConfigBruto, ajustesDe, gravarConfigLimpo, guardarDestino,
    statusBase,
  } = ctx;

  async function status() {
    const bruto = await lerConfigBruto();
    const ajustes = ajustesDe(bruto);
    const destino = ajustes.destination || '';
    const base = await statusBase(destino);
    const versions = destino
      ? await invoke('casca_copia_listar', {runtime}).catch(() => [])
      : [];
    /* A pasta também traz as versões da 1.5.3. Elas não guardam o que foi feito
       aqui, então não valem como "último backup". */
    const ultimaVersao = versions.find((/** @type {any} */ versao) => versao.daNova !== false) || null;
    const ultimoResultado = base.lastResult && typeof base.lastResult === 'object' ? base.lastResult : null;
    const last = ultimaVersao
      ? {
          id: ultimaVersao.snapshotId,
          created: ultimaVersao.created,
          bytes: ultimaVersao.bytes,
          entries: ultimaVersao.entries,
          reason: ultimaVersao.reason,
        }
      : ultimoResultado;
    const autoBase = base.auto && typeof base.auto === 'object'
      ? base.auto
      : {attemptedAt: '', snapshotId: '', error: ''};
    const baseSemGit = {...base};
    delete baseSemGit.gitError;
    delete baseSemGit.gitAt;
    return {
      ...baseSemGit,
      available: Boolean(destino),
      destination: destino,
      settings: {
        auto: ajustes.auto,
        intervalHours: ajustes.intervalHours,
        idleMinutes: ajustes.idleMinutes,
        keep: ajustes.keep,
        binaries: ajustes.binaries,
      },
      versions,
      last,
      lastError: typeof base.lastError === 'string' ? base.lastError : '',
      auto: autoBase,
    };
  }

  /** @param {any} patch */
  async function configurar(patch) {
    const ajustesAtuais = await ajustesAgora();
    const validos = [ajustesAtuais.destination].filter(Boolean);
    const limpo = {};
    for (const chave of ['auto', 'intervalHours', 'idleMinutes', 'keep', 'binaries']) {
      if (Object.prototype.hasOwnProperty.call(patch, chave)) limpo[chave] = patch[chave];
    }
    if (patch.destination) {
      const pasta = pastaAutorizada(patch.destination, validos);
      /* M1: todo destino passa pelo host (`casca_copia_guardar_destino`),
         inclusive ao revalidar o destino já guardado: o host consome o
         token de uso único do picker nativo se existir e só aceita caminho
         novo vindo do picker (BAIXO #2). */
      limpo.destination = await guardarDestino(pasta);
      pastasEscolhidas.add(limpo.destination);
    }
    const sanitizado = {};
    if (typeof limpo.destination === 'string') sanitizado.destination = limpo.destination;
    if (typeof limpo.auto === 'boolean') sanitizado.auto = limpo.auto;
    if (Number(limpo.intervalHours) > 0) sanitizado.intervalHours = Number(limpo.intervalHours);
    if (Number(limpo.idleMinutes) > 0) sanitizado.idleMinutes = Number(limpo.idleMinutes);
    if (Number(limpo.keep) > 0) sanitizado.keep = Number(limpo.keep);
    if (limpo.binaries === 'include' || limpo.binaries === 'exclude') sanitizado.binaries = limpo.binaries;
    if (Object.keys(sanitizado).length > 0) await gravarConfigLimpo(sanitizado);
    return ajustesAgora();
  }

  return {
    backupStatus: () => status(),
    backupList: async () => {
      const ajustes = await ajustesAgora();
      if (!ajustes.destination) return [];
      return invoke('casca_copia_listar', {runtime}).catch(() => []);
    },
    backupPickFolder: async () => {
      const escolhida = await escolherPasta();
      if (escolhida) pastasEscolhidas.add(escolhida);
      return escolhida || null;
    },
    backupConfig: async (patch) => {
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
        throw new Error(t('err.backup.badConfig'));
      }
      return configurar(patch);
    },
    backupRun: async (payload) => guarded(() => rodar({
      reason: 'manual', label: String(payload?.label || '').slice(0, 160),
    })),
    backupVerify: (id) => verificar(id),
    backupRestorePreview: (id) => guarded(() => previaRestauracao(id)),
    backupRestoreApply: (id, opcoes) => aplicarRestauracao(id, opcoes || {}),
    backupRestoreCancel: (id) => cancelarRestauracao(id),
    backupActiveCourse: async () => materiaAtiva() || {
      id: cursoAtivoId() || '',
      name: idioma() === 'en' ? 'Free' : 'Livre',
      path: '',
    },
    sharePickFile: async () => {
      const escolhido = await escolherArquivoMateria();
      if (escolhido) pacotesEscolhidos.add(escolhido);
      return escolhido || null;
    },
    shareExportCourse: (payload) => guarded(async () => {
      const curso = await cursoParaExportar();
      const ajustes = await ajustesAgora();
      const validos = [ajustes.destination].filter(Boolean);
      const directory = pastaAutorizada(payload?.directory, validos);
      const info = await estatisticaSimples(directory).catch(() => null);
      if (!info || info.eh_arquivo !== false) throw new Error(t('err.backup.folderMissing', {dir: directory}));
      return invoke('casca_pacote_exportar', {
        pastaDestino: directory,
        nomeArquivo: String(curso.name || curso.id || 'materia'),
        cursoId: String(curso.id || ''),
        incluirConversas: payload?.conversations === true,
      });
    }),
    shareImportPreview: async (payload) => {
      const args = await argumentosImportacao(payload);
      const info = await estatisticaSimples(args.file).catch(() => null);
      if (!info || info.eh_arquivo !== true) throw new Error(t('err.backup.fileMissing', {source: args.file}));
      return filtrarPreviaSemPi(await invoke('casca_pacote_preparar', {arquivo: args.file, pastaDestino: args.directory, nome: args.name}));
    },
    shareImportCourse: (payload) => guarded(async () => {
      const args = await argumentosImportacao(payload);
      const info = await estatisticaSimples(args.file).catch(() => null);
      if (!info || info.eh_arquivo !== true) throw new Error(t('err.backup.fileMissing', {source: args.file}));
      const previa = filtrarPreviaSemPi(await invoke('casca_pacote_preparar', {arquivo: args.file, pastaDestino: args.directory, nome: args.name}));
      const resultado = await invoke('casca_pacote_importar', {
        arquivo: args.file,
        pastaDestino: args.directory,
        nome: args.name,
      });
      const completo = {
        ...resultado,
        course: {id: resultado.courseId, name: previa.destination?.name || args.name, path: resultado.materialsDir},
        preview: {counts: previa.counts, conversations: previa.conversations},
      };
      const dados = await ctx.adotarMaterial(completo);
      return {...completo, data: dados};
    }),
    backupOpenFolder: async (valor) => {
      const ajustes = await ajustesAgora();
      const validos = [ajustes.destination].filter(Boolean);
      const pasta = pastaAutorizada(valor, validos);
      const info = await estatisticaSimples(pasta).catch(() => null);
      if (!info || info.eh_arquivo !== false) throw new Error(t('err.backup.folderMissing', {dir: pasta}));
      return abrirPasta(pasta);
    },
  };
}
