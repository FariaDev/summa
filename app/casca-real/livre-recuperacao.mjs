// @ts-check
/* O diário da promoção Livre → matéria: desfazer e recuperar no boot
   (`free-promotion.cjs` e `free-boot-recovery.cjs` da 1.5.3). O diário do
   porte guarda os campos da 1.5.3 em `journal.registro`; o Rust só entrega
   diário válido (`promocao_diario.rs`), e marca os outros como `invalido`. */
import {causaTexto} from './erro-detalhe.mjs';

/**
 * @typedef {{courseId: string, courseName?: string, sessaoId: string, nativePath?: string,
 *   configFile?: string, deskFile?: string, activeCourseId?: string, activeSession?: string,
 *   courseEntry?: Record<string, any>, courseState?: Record<string, any>, plano: Record<string, any>}} RegistroDiario
 * @typedef {{token: string, sessionId: string, action: string, courseId?: string, error?: string}} AcaoRecuperacao
 */

/** @param {unknown} valor @returns {valor is Record<string, any>} */
const ehMapaDoDiario = (valor) => !!valor && typeof valor === 'object' && !Array.isArray(valor);

/**
 * @param {any} sessoes @param {any} deps
 * @param {ReturnType<typeof import('./livre-promocao-store.mjs').criarPromocaoStoreLivre>} store
 */
function criarRecuperacaoLivre(sessoes, deps, store) {
  const registrarLogFiel = typeof deps.registrarLogFiel === 'function' ? deps.registrarLogFiel : () => {};
  const logarLivre = (/** @type {string} */ linha) => registrarLogFiel('free', 'info', linha);
  const textoDoErro = (/** @type {unknown} */ erro) => erro instanceof Error ? erro.message : String(erro);
  /** Token de plano host do Rust: 16..64 hex minúsculos; fora disso não há plano para esquecer. */
  const tokenDePlanoValido = (/** @type {unknown} */ token) => typeof token === 'string' && /^[0-9a-f]{16,64}$/.test(token);

  /**
   * A parte do `rollbackJournal` (`free-promotion.cjs:226-245`) depois dos
   * arquivos restaurados: recusa do store mantém o diário. Quando o registro
   * não tem `promotion` (diário legado só no journal) e o host confirmou
   * plano/legado para o token (`migrado`, `existente` — inclusive retry após
   * falha/crash — ou `invalido`), o store não tem o que desfazer sozinho: o
   * host limpa palco (e destino, quando não é legado) pelo token antes do
   * `concluir` apagar o diário/plano. Nunca conclui sem essa limpeza.
   * @param {string} token @param {string} sessaoId @param {boolean} [legadoConfirmado]
   * @returns {Promise<{ok: boolean, error?: string}>}
   */
  async function desfazerStoreEConcluir(token, sessaoId, legadoConfirmado = false) {
    let desfeito = false;
    try { desfeito = Boolean((await store.desfazerPromocaoStore(sessaoId))?.rolledBack); }
    catch (erro) { return {ok: false, error: textoDoErro(erro)}; }
    if (!desfeito && legadoConfirmado) {
      try { await deps.desfazerPromocaoDisco(token); }
      catch (erro) {
        /* O store já pode ter limpado o palco e esquecido o plano antes de
           lançar (ex.: colisão de destino): host sem plano/legado é no-op. */
        if (!/não encontrado/.test(textoDoErro(erro))) return {ok: false, error: textoDoErro(erro)};
      }
    }
    await deps.concluirDiario(token);
    return {ok: true};
  }

  /**
   * O `txn.rollback` do fluxo normal. Na 1.5.3 o estado em memória nunca viu a
   * matéria nova; aqui ela já entrou nele e sai antes de restaurar os arquivos.
   * A falha do store não é registrada (a fiel não passa `log`).
   * @param {{token: string, sessaoId: string, deskAntes: Record<string, any>}} alvo
   */
  async function desfazerPromocao({token, sessaoId, deskAntes}) {
    deps.devolverEstadoVivo?.(deskAntes);
    await deps.restaurarDiario(token);
    return await desfazerStoreEConcluir(token, sessaoId);
  }

  /**
   * M10: restaurar antes de um desfazer que o host vai recusar apagaria, a cada
   * abertura, o que foi salvo desde a promoção.
   * @param {string} token @param {string} sessaoId @param {boolean} legadoConfirmado
   * @returns {Promise<string>} a recusa, ou vazio quando pode restaurar
   */
  async function recusaDoDesfazer(token, sessaoId, legadoConfirmado) {
    let alvo = legadoConfirmado ? token : '';
    try { alvo = store.exigirRegistro(sessaoId).promotion?.token || alvo; } catch { /* sem registro: vale o legado */ }
    if (!alvo) return '';
    try { await deps.conferirDesfazerPromocao?.(alvo); return ''; }
    catch (erro) { return textoDoErro(erro); }
  }

  /** @param {string} token @param {RegistroDiario} registro @returns {Promise<AcaoRecuperacao>} */
  async function desfazerNoBoot(token, registro) {
    const estadoLegado = legadoPorToken.get(token);
    const legadoConfirmado = estadoLegado === 'migrado' || estadoLegado === 'existente' || estadoLegado === 'invalido';
    const recusa = await recusaDoDesfazer(token, registro.sessaoId, legadoConfirmado);
    if (recusa) {
      logarLivre(`rollback do diário ${token} incompleto (store): ${recusa}`);
      return {token, sessionId: registro.sessaoId, action: 'rollback-failed'};
    }
    await deps.restaurarDiario(token);
    await deps.recarregarEstadoRestaurado?.();
    const resultado = await desfazerStoreEConcluir(token, registro.sessaoId, legadoConfirmado);
    logarLivre(resultado.ok
      ? `promoção ${token} desfeita (${registro.sessaoId})`
      : `rollback do diário ${token} incompleto (store): ${resultado.error}`);
    return {token, sessionId: registro.sessaoId, action: resultado.ok ? 'rolled-back' : 'rollback-failed'};
  }

  /** O `ensureConfigCourse` fiel (`free-promotion.cjs:249-260`). @param {RegistroDiario} registro */
  async function garantirMateriaNaConfig(registro) {
    if (!registro.configFile || !ehMapaDoDiario(registro.courseEntry)) return;
    const config = await deps.lerConfigJson();
    if (!ehMapaDoDiario(config)) return;
    const cursos = Array.isArray(config.courses) ? config.courses : [];
    if (cursos.some((/** @type {any} */ curso) => ehMapaDoDiario(curso) && curso.id === registro.courseId)) return;
    await deps.gravarConfigJson({...config, courses: [...cursos, registro.courseEntry]});
  }

  /** O `ensureDeskState` fiel (`free-promotion.cjs:273-295`). @param {RegistroDiario} registro
   *  @returns {Promise<boolean>} faltava alguma coisa no estado? */
  async function garantirMateriaNoEstado(registro) {
    if (!registro.deskFile || !ehMapaDoDiario(registro.courseState)) return false;
    const desk = await deps.lerDesk();
    if (!ehMapaDoDiario(desk)) return false;
    const estados = ehMapaDoDiario(desk.courseStates) ? desk.courseStates : {};
    /* A matéria e a troca para ela entram no estado na mesma gravação: se ela já
       está lá, a mesa aberta agora é outra porque o aluno mudou. A 1.5.3 o traz de
       volta (e tem o rascunho da outra em `courseStates` a cada save); aqui o campo
       que estava na tela passaria para a matéria errada. */
    if (ehMapaDoDiario(estados[registro.courseId]) && desk.courseId && desk.courseId !== registro.activeCourseId) return false;
    /** @type {Record<string, any>} */
    const falta = {};
    if (!ehMapaDoDiario(estados[registro.courseId])) falta.courseStates = {...estados, [registro.courseId]: registro.courseState};
    if (registro.activeCourseId && desk.courseId !== registro.activeCourseId) falta.courseId = registro.activeCourseId;
    if (registro.activeSession && desk.session !== registro.activeSession) falta.session = registro.activeSession;
    /* `activeCourseId`/`activeSession` só existem no estado do porte. */
    if (registro.activeCourseId && 'activeCourseId' in desk && desk.activeCourseId !== registro.activeCourseId) {
      falta.activeCourseId = registro.activeCourseId;
    }
    if (registro.activeSession && 'activeSession' in desk && desk.activeSession !== registro.activeSession) {
      falta.activeSession = registro.activeSession;
    }
    if (!Object.keys(falta).length) return false;
    await deps.gravarDesk({...desk, ...falta});
    return true;
  }

  /**
   * Conclui no store; recusa vai ao log e devolve `false`
   * (`free-promotion.cjs:319-336`).
   * @param {string} token @param {RegistroDiario} registro @returns {Promise<boolean>}
   */
  async function concluirNoStore(token, registro) {
    const plano = store.exigirRegistro(registro.sessaoId).promotion;
    if (!plano) return false;
    if (plano.status === 'promoted') return (await store.lerAlvo(registro.plano.folderPath)).existe;
    try {
      await store.commitPromocaoStore(registro.sessaoId, {
        token, courseId: registro.courseId, courseName: registro.courseName,
      });
      return true;
    } catch (erro) {
      logarLivre(`conclusão do diário ${token} recusada pelo store: ${causaTexto(erro)}`);
      return false;
    }
  }

  /**
   * A 1.5.3 lê o estado já concluído depois da varredura; o porte já o leu e
   * precisa adotá-lo. Só quando faltava algo, e com o estado do desk: o diário
   * que não saiu do disco guarda a matéria como ela nasceu, e adotá-lo apagava o
   * que o aluno fez depois.
   * Falha aqui não desfaz nada e não existe no log da fiel.
   * @param {RegistroDiario} registro
   */
  async function adotarConcluida(registro) {
    try {
      const desk = await deps.lerDesk();
      await deps.adotarPromocao({
        cursoId: registro.courseId, cursoNome: registro.courseName || registro.plano.folderName,
        courseState: desk?.courseStates?.[registro.courseId] || registro.courseState || {}, sessaoToken: registro.nativePath || '',
        configAtualizada: await deps.lerConfigJson(),
      });
    } catch (erro) {
      deps.registrarChamada?.('livre.recuperarPromocoes', `promoção concluída; adoção no boot falhou: ${textoDoErro(erro)}`);
    }
  }

  /** @param {string} token @param {string} fase @param {RegistroDiario} registro @returns {Promise<AcaoRecuperacao>} */
  async function recuperarDiario(token, fase, registro, legadoInvalido = false) {
    const interrompida = fase === 'prepared' || fase === 'applying';
    if (legadoInvalido || interrompida || !(await concluirNoStore(token, registro))) {
      return await desfazerNoBoot(token, registro);
    }
    await garantirMateriaNaConfig(registro);
    const faltava = await garantirMateriaNoEstado(registro);
    await deps.concluirDiario(token);
    if (faltava) await adotarConcluida(registro);
    return {token, sessionId: registro.sessaoId, action: 'completed', courseId: registro.courseId};
  }

  /** @type {Map<string, string | null>} */
  const legadoPorToken = new Map();

  /**
   * Migra/recupera um plano legado sem arquivo host (promoção em andamento
   * de versão anterior). O host decide pelo token: plano existente não é
   * sobrescrito (`existente`), legado válido é gravado (`migrado`) e legado
   * inválido limpa só o staging guardado (`invalido`), sem criar plano.
   * @param {unknown} token @returns {Promise<string | null>}
   */
  async function migrarLegado(token) {
    if (typeof token !== 'string' || !token) return null;
    if (legadoPorToken.has(token)) return legadoPorToken.get(token) ?? null;
    let estado = null;
    if (typeof deps.migrarPlanoPromocaoLegado === 'function') {
      try {
        const resposta = await deps.migrarPlanoPromocaoLegado(token);
        if (resposta && typeof resposta === 'object' && typeof resposta.estado === 'string') {
          estado = resposta.estado;
          if (estado === 'invalido') {
            logarLivre(`promoção legada ${token} inválida; desfazendo só o staging guardado`);
          }
        }
      } catch (erro) {
        logarLivre(`plano legado da promoção ${token} preservado: ${textoDoErro(erro)}`);
      }
    }
    legadoPorToken.set(token, estado);
    return estado;
  }

  /** O `recover` fiel (`free-promotion.cjs:300-353`). @returns {Promise<AcaoRecuperacao[]>} */
  async function recuperarDiarios() {
    /** @type {AcaoRecuperacao[]} */
    const acoes = [];
    for (const {token, invalido, journal} of await deps.listarDiarios()) {
      if (invalido) {
        logarLivre(`diário ${token} inválido; preservado`);
        continue;
      }
      const legadoInvalido = (await migrarLegado(token)) === 'invalido';
      try {
        acoes.push(await recuperarDiario(token, journal.fase, journal.registro, legadoInvalido));
      } catch (erro) {
        const error = causaTexto(erro);
        logarLivre(`recuperação do diário ${token} falhou: ${error}`);
        acoes.push({token, sessionId: journal.registro.sessaoId, action: 'failed', error});
      }
    }
    return acoes;
  }

  /** @param {Record<string, any>} registro */
  async function garantirCaminhoNativo(registro) {
    if (registro.nativePath) return;
    try {
      await sessoes.atribuirCaminhoNativo(registro);
      await sessoes.persistir();
    } catch (erro) {
      logarLivre(`caminho nativo da sessão Livre não gravado: ${textoDoErro(erro)}`);
    }
  }

  /** @param {string} id */
  async function removerStagingOrfao(id) {
    try {
      await store.desfazerPromocaoStore(id);
      logarLivre(`staging órfão removido: ${id}`);
    } catch (erro) {
      logarLivre(`staging órfão preservado: ${textoDoErro(erro)}`);
    }
  }

  /** @param {string} id @param {Set<string>} idsConhecidos matérias da config lida antes da varredura */
  async function recuperarSemDiario(id, idsConhecidos) {
    try {
      const {state, promotion} = await store.recuperarCommitSemDiario(id);
      if (state === 'conflict') {
        logarLivre(`promoção em conflito preservada: ${id}`);
        return;
      }
      if (state === 'committed' && idsConhecidos.has(promotion.courseId)) {
        if (tokenDePlanoValido(promotion.token)) {
          try { await deps.esquecerPlanoPromocao?.(promotion.token); }
          catch (erro) { logarLivre(`plano da promoção ${promotion.token} não esquecido: ${textoDoErro(erro)}`); }
        }
        return;
      }
      await store.desfazerPromocaoStore(id);
      logarLivre(`promoção sem diário desfeita: ${id}`);
    } catch (erro) {
      try { await store.desfazerPromocaoStore(id); } catch { /* 1.5.3: o erro original é registrado logo abaixo */ }
      logarLivre(`recuperação ${id}: ${textoDoErro(erro)}`);
    }
  }

  /**
   * Tokens de promoção ainda referenciados por alguma sessão (registros
   * correntes e promovidos que o modelo expõe, mais o bruto do estado) ou
   * por diário aberto/inválido: a varredura de órfãos não toca neles.
   * @param {Array<Record<string, any>>} abertos @returns {Promise<Set<string>>}
   */
  async function tokensReferenciados(abertos) {
    const tokens = new Set();
    for (const registro of sessoes.listar()) {
      const token = registro?.promotion?.token;
      if (typeof token === 'string' && token) tokens.add(token);
    }
    for (const item of abertos) {
      if (item && typeof item.token === 'string' && item.token) tokens.add(item.token);
    }
    try {
      if (typeof deps.lerDesk !== 'function') return tokens;
      const desk = await deps.lerDesk();
      const workspaces = desk && typeof desk === 'object' && desk.free && typeof desk.free === 'object'
        && desk.free.workspaces && typeof desk.free.workspaces === 'object' && !Array.isArray(desk.free.workspaces)
        ? desk.free.workspaces : {};
      for (const registro of Object.values(workspaces)) {
        const token = registro && typeof registro === 'object' && registro.promotion && typeof registro.promotion === 'object'
          ? registro.promotion.token : '';
        if (typeof token === 'string' && token) tokens.add(token);
      }
    } catch { /* sem estado bruto: vale o modelo de sessões */ }
    return tokens;
  }

  /**
   * Reconcilia planos host órfãos (nenhuma sessão/diário os referencia),
   * espelhando a decisão conservadora de `recoverPromotion`/`rollbackPromotion`
   * da 1.5.3: em `prepared` sem pasta de destino desfaz o palco e esquece o
   * plano (ou só esquece quando não há palco); pasta presente, status
   * `committing`/`promoted` sem registro, plano inválido ou falha ficam
   * preservados e logados. Só usa comandos por token, nunca caminho.
   * @param {Set<string>} referenciados
   */
  async function reconciliarPlanosOrfaos(referenciados) {
    let planos;
    try {
      planos = await deps.listarPlanosPromocao();
    } catch (erro) {
      logarLivre(`planos de promoção não varridos: ${textoDoErro(erro)}`);
      return;
    }
    if (!Array.isArray(planos)) return;
    for (const item of planos) {
      const token = item && typeof item.token === 'string' ? item.token : '';
      if (!token) continue;
      if (item.invalido === true) {
        logarLivre(`plano de promoção ${token} inválido; preservado`);
        continue;
      }
      if (typeof item.status !== 'string' || typeof item.palco !== 'boolean' || typeof item.pasta !== 'boolean') {
        logarLivre(`plano de promoção ${token} inválido; preservado`);
        continue;
      }
      if (referenciados.has(token)) continue;
      if (item.status !== 'prepared' || item.pasta) {
        logarLivre(`plano de promoção órfão ${token} em conflito; preservado`);
        continue;
      }
      try {
        if (item.palco) {
          await deps.desfazerPromocaoDisco(token);
          await deps.esquecerPlanoPromocao(token);
          logarLivre(`plano de promoção órfão ${token} desfeito`);
        } else {
          await deps.esquecerPlanoPromocao(token);
          logarLivre(`plano de promoção órfão ${token} limpo`);
        }
      } catch (erro) {
        logarLivre(`plano de promoção órfão ${token} preservado: ${textoDoErro(erro)}`);
      }
    }
  }

  /**
   * O `recoverFreePromotions` fiel (`free-boot-recovery.cjs:20-43`). Sessão com
   * diário ainda aberto não é tocada: o diário decide no próximo boot.
   * @returns {Promise<number>} diários resolvidos (concluídos ou desfeitos)
   */
  async function recuperarPromocoes() {
    const config = await deps.lerConfigJson();
    const cursos = Array.isArray(config?.courses) ? config.courses : [];
    const idsConhecidos = new Set(cursos.map((/** @type {any} */ curso) => curso?.id));
    const acoes = await recuperarDiarios();
    for (const acao of acoes) if (acao.action !== 'completed') logarLivre(JSON.stringify(acao));
    const abertos = await deps.listarDiarios();
    const pendentes = new Set(abertos.filter((/** @type {any} */ item) => !item.invalido)
      .map((/** @type {any} */ item) => item.journal.registro.sessaoId));
    for (const {id} of sessoes.listar()) {
      await garantirCaminhoNativo(sessoes.buscar(id));
      const registro = sessoes.buscar(id);
      const promocao = registro.promotion;
      const status = promocao?.status;
      if (pendentes.has(id)) continue;
      if ((status === 'prepared' || status === 'committing') && typeof promocao.token === 'string' && promocao.token) {
        if ((await migrarLegado(promocao.token)) === 'invalido') {
          try {
            await store.desfazerPromocaoStore(id);
            logarLivre(`promoção legada ${promocao.token} desfeita (${id})`);
          } catch (erro) {
            logarLivre(`promoção legada ${promocao.token} preservada: ${textoDoErro(erro)}`);
          }
          continue;
        }
      }
      if (status === 'prepared') await removerStagingOrfao(id);
      if (status === 'committing') await recuperarSemDiario(id, idsConhecidos);
    }
    await reconciliarPlanosOrfaos(await tokensReferenciados(abertos));
    return acoes.filter(({action}) => action === 'completed' || action === 'rolled-back').length;
  }

  return {desfazerPromocao, recuperarPromocoes};
}

export {criarRecuperacaoLivre};
