// @ts-check
/* O store da promoção Livre (`free-workspace-promotion.cjs` da 1.5.3) sobre a
   loja de sessões do porte: confirmar, desfazer e recuperar o plano gravado no
   registro. O disco (palco, pasta, rename) fica nos comandos Rust de
   `promocao.rs`, recebidos em deps. */
import {ErroLivre, ID_LIVRE, mensagemLivre} from './livre-shim.mjs';

/** @typedef {{existe: boolean, pasta: boolean}} AlvoPromocao `pasta` só é verdadeiro para pasta comum, sem link */

/**
 * Deps de I/O por token do host: `lerAlvoPromocao` (lança quando a leitura
 * falha: só "não existe" vira ausência), `conferirPlanoPromocao`,
 * `commitPromocao`, `devolverPalcoPromocao`, `desfazerPromocaoDisco`,
 * `esquecerPlanoPromocao` e `agoraIso`.
 * @param {any} sessoes @param {any} deps
 */
function criarPromocaoStoreLivre(sessoes, deps) {
  const textoDoErro = (/** @type {unknown} */ erro) => erro instanceof Error ? erro.message : String(erro);
  /** Token de plano host do Rust: 16..64 hex minúsculos; fora disso não há plano para esquecer. */
  const tokenDePlanoValido = (/** @type {unknown} */ token) => typeof token === 'string' && /^[0-9a-f]{16,64}$/.test(token);

  /** O `mustLoad` do store. @param {unknown} sessaoId @returns {Record<string, any>} */
  function exigirRegistro(sessaoId) {
    if (typeof sessaoId !== 'string' || !sessaoId) throw new ErroLivre('BAD_ID', 'id de sessão livre inválido');
    const registro = sessoes.buscar(sessaoId);
    if (!registro) throw new ErroLivre('NOT_FOUND', mensagemLivre('err.freews.notFound'));
    return registro;
  }

  /** @param {unknown} caminho @returns {Promise<AlvoPromocao>} */
  async function lerAlvo(caminho) {
    if (typeof caminho !== 'string' || !caminho) return {existe: false, pasta: false};
    return await deps.lerAlvoPromocao(caminho);
  }

  /** @param {Record<string, any>} plano @returns {Promise<{palco: AlvoPromocao, pasta: AlvoPromocao}>} */
  async function lerAlvosDoPlano(plano) {
    return {palco: await lerAlvo(plano.stagingPath), pasta: await lerAlvo(plano.folderPath)};
  }

  /** O `assertCourseOwnership` fiel. @param {string} sessaoId @param {string} cursoId */
  function conferirDonoDaMateria(sessaoId, cursoId) {
    if (!cursoId) return;
    if (cursoId === ID_LIVRE) throw new ErroLivre('BAD_ID', 'mesa-free não pode ser matéria de destino da promoção');
    const dono = sessoes.listar().find((/** @type {any} */ registro) => registro.promotion?.status === 'promoted'
      && registro.promotion.courseId === cursoId);
    if (dono && dono.id !== sessaoId) throw new ErroLivre('OWNED', mensagemLivre('err.freews.owned'));
  }

  /**
   * `prepared` → `committing`. Destino que apareceu no meio não é nosso: só o
   * palco sai (`free-workspace-promotion.cjs:158-174`).
   * @param {string} sessaoId @param {Record<string, any>} plano
   * @param {{cursoId: string, nomeCurso: string}} materia
   */
  async function abrirCommit(sessaoId, plano, materia) {
    const {palco, pasta} = await lerAlvosDoPlano(plano);
    if (pasta.existe) {
      try { await deps.desfazerPromocaoDisco(plano.token); } catch { /* 1.5.3: mantém o staging se não puder apagar */ }
      await sessoes.gravarPromocao(sessaoId, null);
      if (tokenDePlanoValido(plano.token)) await deps.esquecerPlanoPromocao?.(plano.token);
      throw new ErroLivre('COLLISION', mensagemLivre('err.freews.destAppeared'));
    }
    if (!palco.pasta) throw new ErroLivre('NOT_PREPARED', mensagemLivre('err.freews.stagingGone'));
    const registro = await sessoes.gravarPromocao(sessaoId, {
      ...plano, status: 'committing', courseId: materia.cursoId, courseName: materia.nomeCurso, at: deps.agoraIso(),
    });
    return registro.promotion;
  }

  /** Retoma um `committing` interrompido. @param {string} sessaoId @param {Record<string, any>} plano */
  async function retomarCommit(sessaoId, plano) {
    const {palco, pasta} = await lerAlvosDoPlano(plano);
    if (palco.existe && pasta.existe) {
      throw new ErroLivre('CONFLICT', 'staging e pasta de destino existem ao mesmo tempo; resolva antes de confirmar');
    }
    if (palco.existe || pasta.existe) return plano;
    await sessoes.gravarPromocao(sessaoId, null);
    if (tokenDePlanoValido(plano.token)) await deps.esquecerPlanoPromocao?.(plano.token);
    throw new ErroLivre('NOT_PREPARED', mensagemLivre('err.freews.noStagingNoDest'));
  }

  /**
   * Grava o recibo `promoted`. Se o recibo não grava, a pasta volta a ser
   * palco (`free-workspace-promotion.cjs:198-206`).
   * @param {string} sessaoId @param {Record<string, any>} plano
   */
  async function gravarRecibo(sessaoId, plano) {
    const recibo = {...plano, status: 'promoted', stagingPath: '', at: deps.agoraIso()};
    delete recibo.receipt;
    try {
      await sessoes.gravarPromocao(sessaoId, recibo);
    } catch (erro) {
      try { await deps.devolverPalcoPromocao(plano.token); }
      catch (volta) {
        throw new ErroLivre('ROLLBACK', `falha ao gravar o recibo e ao devolver a pasta: ${textoDoErro(volta)}`);
      }
      throw erro;
    }
    return recibo;
  }

  /**
   * O `commitPromotion` fiel (`free-workspace-promotion.cjs:145-215`).
   * @param {string} sessaoId
   * @param {{token?: string, courseId?: string, courseName?: string}} [dados]
   * @returns {Promise<Record<string, any>>} o recibo gravado
   */
  async function commitPromocaoStore(sessaoId, {token = '', courseId = '', courseName = ''} = {}) {
    const plano = exigirRegistro(sessaoId).promotion;
    if (!plano || (plano.status !== 'prepared' && plano.status !== 'committing')) {
      throw new ErroLivre('NOT_PREPARED', mensagemLivre('err.freews.notPrepared'));
    }
    if (token && token !== plano.token) throw new ErroLivre('BAD_TOKEN', 'promoção preparada é de outra operação');
    conferirDonoDaMateria(sessaoId, courseId);
    await deps.conferirPlanoPromocao(plano.token);
    const materia = {cursoId: courseId || plano.courseId || '', nomeCurso: courseName.trim() || plano.courseName || ''};
    const aberto = plano.status === 'prepared'
      ? await abrirCommit(sessaoId, plano, materia)
      : await retomarCommit(sessaoId, plano);
    await deps.commitPromocao(aberto.token);
    return await gravarRecibo(sessaoId, aberto);
  }

  /**
   * O `rollbackPromotion` fiel (`free-workspace-promotion.cjs:233-250`): as
   * guardas do Rust decidem o que sai do disco e só então o plano é limpo.
   * @param {string} sessaoId @returns {Promise<{rolledBack: boolean, reason?: string}>}
   */
  async function desfazerPromocaoStore(sessaoId) {
    const plano = exigirRegistro(sessaoId).promotion;
    if (!plano) return {rolledBack: false, reason: 'nothing-to-undo'};
    await deps.desfazerPromocaoDisco(plano.token);
    await sessoes.gravarPromocao(sessaoId, null);
    if (tokenDePlanoValido(plano.token)) await deps.esquecerPlanoPromocao?.(plano.token);
    return {rolledBack: true};
  }

  /**
   * O ramo `committing` do `recoverPromotion` fiel
   * (`free-workspace-promotion.cjs:259-296`), o único que a varredura do boot
   * chama: conclui a pasta conferida, e incoerência vira `conflict` sem apagar.
   * @param {string} sessaoId
   * @returns {Promise<{state: 'conflict' | 'cancelled' | 'committed', promotion: Record<string, any>}>}
   */
  async function recuperarCommitSemDiario(sessaoId) {
    const plano = exigirRegistro(sessaoId).promotion;
    const {palco, pasta} = await lerAlvosDoPlano(plano);
    if (palco.existe && (pasta.existe || !palco.pasta)) return {state: 'conflict', promotion: plano};
    if (!palco.existe && !pasta.existe) {
      await sessoes.gravarPromocao(sessaoId, null);
      if (tokenDePlanoValido(plano.token)) await deps.esquecerPlanoPromocao?.(plano.token);
      return {state: 'cancelled', promotion: plano};
    }
    try { await deps.commitPromocao(plano.token); }
    catch { return {state: 'conflict', promotion: plano}; }
    const registro = await sessoes.gravarPromocao(sessaoId, {
      ...plano, status: 'promoted', stagingPath: '', at: deps.agoraIso(),
    });
    return {state: 'committed', promotion: registro.promotion};
  }

  return {exigirRegistro, lerAlvo, commitPromocaoStore, desfazerPromocaoStore, recuperarCommitSemDiario};
}

export {criarPromocaoStoreLivre};
