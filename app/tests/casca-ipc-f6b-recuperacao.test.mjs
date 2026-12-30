// F6b: recuperação no boot dos planos host órfãos da promoção Livre — o
// comando de listagem segura no host, a reconciliação conservadora no shim
// (só por token, sem caminho livre) e a limpeza do lifecycle.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

import {nucleos, ajudantes} from '../casca-real/nucleos-casca.mjs';

const RAIZ = new URL('..', import.meta.url);
const ler = (relativo) => readFileSync(new URL(relativo, RAIZ), 'utf8').replace(/\r\n/g, '\n');

const clonar = (valor) => JSON.parse(JSON.stringify(valor));

/** Sessão Livre única no estado isolado do boot. */
function estadoCom(promotion = null) {
  return {
    courseId: 'curso-b1', activeCourseId: 'curso-b1', draft: '',
    free: {
      activeId: 's1', sessions: {}, workspaces: {
        s1: {
          version: 2, id: 's1', title: 'Sessão livre', draft: '', nativePath: 'free-session:s1',
          materials: [], promotion, rev: 1,
          createdAt: '2026-01-01T12:00:00.000Z', updatedAt: '2026-01-01T12:00:00.000Z',
        },
      },
    },
  };
}

/**
 * Boot real do shim com invoke falso que valida o contrato estrito dos
 * comandos da promoção (só token ou nenhum argumento; nunca caminho/plano).
 */
async function subirBoot(sufixo, {estado, diarios = [], planos = [], legados = [], estadoRestaurado = null, recusaDoDesfazer = ''}) {
  let estadoJson = JSON.stringify(estado);
  let diariosAtuais = clonar(diarios);
  /** @type {Map<string, any>} */
  const planosPorToken = new Map(planos.map((item) => [item.token, {...item}]));
  /** @type {Map<string, any>} */
  const legadosPorToken = new Map(legados.map((item) => [item.token, {...item}]));
  /** @type {Set<string>} */
  const legadosInvalidos = new Set();
  /** @type {Array<{area: string, level: string, msg: string}>} */
  const logs = [];
  /** @type {Array<[string, any]>} */
  const invocacoes = [];
  const comandos = {
    casca_config: () => ({dir: '/iso', medir: false, pdf: null, livre: false, estadoJson}),
    casca_gravar_estado: ({estadoJson: novo}) => { estadoJson = novo; return null; },
    casca_desk_log: ({area, level, mensagem}) => {
      logs.push({area: String(area), level: String(level), msg: String(mensagem)});
      return null;
    },
    casca_livre_diarios_listar: (args) => {
      assert.deepEqual(Object.keys(args), [], 'listar diários não recebe argumento');
      return clonar(diariosAtuais);
    },
    casca_livre_diario_restaurar: (args) => {
      assert.deepEqual(Object.keys(args), ['token'], 'restaurar diário recebe só token');
      if (estadoRestaurado) estadoJson = JSON.stringify(estadoRestaurado);
      return null;
    },
    casca_livre_diario_concluir: (args) => {
      assert.deepEqual(Object.keys(args), ['token'], 'concluir diário recebe só token');
      diariosAtuais = diariosAtuais.filter((item) => item.token !== args.token);
      return null;
    },
    casca_livre_promover_listar: (args) => {
      assert.deepEqual(Object.keys(args), [], 'listar planos não recebe token nem caminho');
      return [...planosPorToken.values()].map((item) => ({...item}));
    },
    casca_livre_promover_legado: (args) => {
      assert.deepEqual(Object.keys(args), ['token'], 'legado recebe só token');
      assert.equal(typeof args.token, 'string', 'legado recebe token do host');
      if (planosPorToken.has(args.token)) return {estado: 'existente'};
      const legado = legadosPorToken.get(args.token);
      if (!legado) return {estado: 'ausente'};
      if (legado.invalido) {
        const plano = legado.plano || {};
        const pai = String(plano.parentDir || '');
        const palco = String(plano.stagingPath || '');
        const base = palco.split('/').pop() || '';
        const guardado = !!pai && palco.startsWith(`${pai}/`) && palco.slice(pai.length + 1) === base
          && base.startsWith('.mesa-free-staging-') && base.length > '.mesa-free-staging-'.length;
        legado.palcoLimpo = guardado;
        legadosInvalidos.add(args.token);
        return {estado: 'invalido'};
      }
      const plano = legado.plano || {};
      planosPorToken.set(args.token, {
        token: args.token, status: plano.status, palco: Boolean(legado.palco), pasta: Boolean(legado.pasta),
      });
      legadosPorToken.delete(args.token);
      return {estado: 'migrado'};
    },
    casca_livre_promover_desfazer: (args) => {
      /* `conferir` só pergunta se as guardas deixariam desfazer. */
      if (args.conferir) {
        if (recusaDoDesfazer) throw new Error(recusaDoDesfazer);
        return true;
      }
      assert.deepEqual(Object.keys(args), ['token'], 'desfazer plano recebe só token');
      assert.equal(typeof args.token, 'string', 'desfazer recebe token do host');
      const plano = planosPorToken.get(args.token);
      if (!plano) {
        assert.ok(legadosInvalidos.has(args.token), `desfazer token desconhecido: ${args.token}`);
        return true;
      }
      plano.palco = false;
      return true;
    },
    casca_livre_promover_esquecer: (args) => {
      assert.deepEqual(Object.keys(args), ['token'], 'esquecer plano recebe só token');
      assert.equal(typeof args.token, 'string', 'esquecer recebe token do host');
      if (planosPorToken.has(args.token)) planosPorToken.delete(args.token);
      else assert.ok(legadosInvalidos.has(args.token), `esquecer token desconhecido: ${args.token}`);
      legadosInvalidos.delete(args.token);
      return null;
    },
    casca_xopp_canonico: () => null,
    casca_caminho_real: ({caminho}) => caminho,
  };
  const global = /** @type {any} */ (globalThis);
  global.__summaB7 = {nucleos, ajudantes};
  global.window = globalThis;
  global.location = {search: '', href: 'tauri://localhost/casca.html'};
  global.__TAURI__ = {event: {listen: async () => () => {}}};
  global.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      invocacoes.push([comando, args]);
      if (comando.startsWith('casca_livre_diario')) {
        assert.ok(!('dirCasca' in args), `${comando}: dirCasca não existe no contrato`);
        assert.ok(!JSON.stringify(args).includes('"caminho"'), `${comando}: caminho livre não existe no contrato`);
      }
      if (comando.startsWith('casca_livre_promover')) {
        for (const proibida of ['dirCasca', 'caminho', 'plano', 'stagingPath', 'folderPath', 'parentDir']) {
          assert.ok(!(proibida in args), `${comando}: argumento livre ${proibida} não existe no contrato`);
        }
      }
      return comandos[comando]?.(args);
    },
  };
  await import(`../casca-real/shim-boot.mjs?f6b-${sufixo}`);
  await global.window.desk.init();
  return {
    logs,
    invocacoes,
    planosRestantes: () => [...planosPorToken.values()],
    estadoGravado: () => JSON.parse(estadoJson),
  };
}

test('F6b boot: plano órfão prepared com palco é desfeito e esquecido; sem palco é limpo', async () => {
  const tokenComPalco = 'a1'.repeat(12);
  const tokenSemPalco = 'b2'.repeat(12);
  const boot = await subirBoot('orfaos', {
    estado: estadoCom(null),
    planos: [
      {token: tokenComPalco, status: 'prepared', palco: true, pasta: false},
      {token: tokenSemPalco, status: 'prepared', palco: false, pasta: false},
    ],
  });
  assert.deepEqual(boot.logs, [
    {area: 'free', level: 'info', msg: `plano de promoção órfão ${tokenComPalco} desfeito`},
    {area: 'free', level: 'info', msg: `plano de promoção órfão ${tokenSemPalco} limpo`},
  ]);
  assert.deepEqual(boot.planosRestantes(), []);
  assert.deepEqual(
    boot.invocacoes
      .filter(([comando]) => comando.startsWith('casca_livre_promover'))
      .map(([comando, args]) => [comando, args]),
    [
      ['casca_livre_promover_listar', {}],
      ['casca_livre_promover_desfazer', {token: tokenComPalco}],
      ['casca_livre_promover_esquecer', {token: tokenComPalco}],
      ['casca_livre_promover_esquecer', {token: tokenSemPalco}],
    ],
  );
});

test('F6b boot: planos órfãos em conflito/promoted ficam preservados com log', async () => {
  const tokens = ['c1', 'c2', 'c3', 'c4'].map((prefixo) => prefixo.repeat(12));
  const planos = [
    {token: tokens[0], status: 'prepared', palco: true, pasta: true},
    {token: tokens[1], status: 'prepared', palco: false, pasta: true},
    {token: tokens[2], status: 'committing', palco: false, pasta: true},
    {token: tokens[3], status: 'promoted', palco: false, pasta: true},
  ];
  const boot = await subirBoot('conflitos', {estado: estadoCom(null), planos});
  assert.deepEqual(boot.logs, tokens.map((token) => ({
    area: 'free', level: 'info', msg: `plano de promoção órfão ${token} em conflito; preservado`,
  })));
  assert.deepEqual(boot.planosRestantes(), planos);
  assert.deepEqual(
    boot.invocacoes.filter(([comando]) => comando.startsWith('casca_livre_promover')),
    [['casca_livre_promover_listar', {}]],
  );
});

test('F6b boot: plano órfão inválido ou symlink fica preservado com log sem tocar disco', async () => {
  const tokenInvalido = 'd1'.repeat(12);
  const tokenSemFlags = 'd2'.repeat(12);
  const planos = [
    {token: tokenInvalido, invalido: true},
    {token: tokenSemFlags, status: 'prepared'},
  ];
  const boot = await subirBoot('invalidos', {estado: estadoCom(null), planos});
  assert.deepEqual(boot.logs, [
    {area: 'free', level: 'info', msg: `plano de promoção ${tokenInvalido} inválido; preservado`},
    {area: 'free', level: 'info', msg: `plano de promoção ${tokenSemFlags} inválido; preservado`},
  ]);
  assert.deepEqual(boot.planosRestantes(), planos);
  assert.equal(
    boot.invocacoes.some(([comando]) => comando === 'casca_livre_promover_desfazer'
      || comando === 'casca_livre_promover_esquecer'),
    false,
  );
});

test('F6b boot: token referenciado por sessão (mesmo promoted) não é tocado pela varredura de órfãos', async () => {
  const tokenSessao = 'e1'.repeat(12);
  const tokenOrfao = 'e2'.repeat(12);
  const promotion = {
    status: 'promoted', token: tokenSessao, folderName: 'Promovida', folderPath: '/pai/Promovida',
    parentDir: '/pai', stagingPath: '', materials: [], at: '2026-01-01T12:00:00.000Z',
    courseId: 'curso-novo-1', courseName: 'Promovida',
  };
  const planos = [
    {token: tokenSessao, status: 'promoted', palco: false, pasta: true},
    {token: tokenOrfao, status: 'prepared', palco: true, pasta: false},
  ];
  const boot = await subirBoot('referenciado', {estado: estadoCom(promotion), planos});
  assert.deepEqual(boot.logs, [
    {area: 'free', level: 'info', msg: `plano de promoção órfão ${tokenOrfao} desfeito`},
  ]);
  assert.deepEqual(boot.planosRestantes(), [planos[0]]);
  assert.deepEqual(
    boot.invocacoes.filter(([comando]) => comando.startsWith('casca_livre_promover')),
    [
      ['casca_livre_promover_listar', {}],
      ['casca_livre_promover_desfazer', {token: tokenOrfao}],
      ['casca_livre_promover_esquecer', {token: tokenOrfao}],
    ],
  );
});

test('F6b boot: diário em applying continua desfazendo pelo diário e o plano do token não é órfão', async () => {
  const token = 'f1'.repeat(12);
  const plano = {
    status: 'prepared', token, folderName: 'Fisica', folderPath: '/pai/Fisica', parentDir: '/pai',
    stagingPath: `/pai/.mesa-free-staging-${token}`, materials: [], at: '2026-01-01T12:00:00.000Z',
    courseId: '', courseName: '',
  };
  const backup = estadoCom(plano);
  backup.draft = 'antes';
  const boot = await subirBoot('diario', {
    estado: estadoCom(plano),
    diarios: [{token, journal: {fase: 'applying', registro: {sessaoId: 's1', courseId: 'curso-1', plano}}}],
    estadoRestaurado: backup,
    planos: [{token, status: 'prepared', palco: true, pasta: false}],
  });
  assert.deepEqual(boot.logs, [
    {area: 'free', level: 'info', msg: `promoção ${token} desfeita (s1)`},
    {area: 'free', level: 'info', msg: JSON.stringify({token, sessionId: 's1', action: 'rolled-back'})},
  ]);
  assert.deepEqual(boot.planosRestantes(), []);
  assert.equal(boot.estadoGravado().free.workspaces.s1.promotion, null);
  assert.equal(boot.estadoGravado().draft, 'antes');
  assert.deepEqual(
    boot.invocacoes.filter(([comando]) => comando === 'casca_livre_promover_desfazer'
      || comando === 'casca_livre_promover_esquecer'),
    [
      ['casca_livre_promover_desfazer', {token, conferir: true}],
      ['casca_livre_promover_desfazer', {token}],
      ['casca_livre_promover_esquecer', {token}],
    ],
  );
});

test('M10 boot: desfazer recusado não restaura o estado antigo a cada abertura', async () => {
  const token = 'f2'.repeat(12);
  const plano = {
    status: 'committing', token, folderName: 'Fisica', folderPath: '/pai/Fisica', parentDir: '/pai',
    stagingPath: `/pai/.mesa-free-staging-${token}`, materials: [], at: '2026-01-01T12:00:00.000Z',
    courseId: '', courseName: '',
  };
  const atual = estadoCom(plano);
  atual.draft = 'escrito depois da queda';
  const backup = estadoCom(plano);
  backup.draft = 'antes';
  const boot = await subirBoot('recusa', {
    estado: atual,
    diarios: [{token, journal: {fase: 'applying', registro: {sessaoId: 's1', courseId: 'curso-1', plano}}}],
    estadoRestaurado: backup,
    planos: [{token, status: 'committing', palco: false, pasta: true}],
    recusaDoDesfazer: 'a pasta de destino tem conteúdo inesperado; nada foi apagado',
  });
  const comandos = boot.invocacoes.map(([comando]) => comando);
  assert.ok(!comandos.includes('casca_livre_diario_restaurar'), 'o estado de agora fica');
  assert.ok(!comandos.includes('casca_livre_diario_concluir'), 'o diário fica para a próxima abertura');
  assert.equal(boot.estadoGravado().draft, 'escrito depois da queda');
  assert.ok(boot.logs.some(({msg}) => msg.includes(`rollback do diário ${token} incompleto (store): a pasta de destino tem conteúdo inesperado`)));
});

test('F6b contrato: shim e casca.html listam planos sem argumentos e recuperação só usa token', () => {
  for (const arquivo of ['casca-real/shim-boot.mjs', 'casca.html']) {
    const fonte = ler(arquivo);
    assert.ok(
      fonte.includes("listarPlanosPromocao: () => invoke('casca_livre_promover_listar'),"),
      `${arquivo}: listarPlanosPromocao deve invocar sem argumentos`,
    );
    assert.ok(
      !fonte.includes("invoke('casca_livre_promover_listar', {"),
      `${arquivo}: listarPlanosPromocao não pode mandar argumento`,
    );
  }
  const recuperacao = ler('casca-real/livre-recuperacao.mjs');
  assert.ok(recuperacao.includes('await deps.listarPlanosPromocao()'), 'varredura chama listarPlanosPromocao');
  const inicio = recuperacao.indexOf('async function reconciliarPlanosOrfaos(');
  assert.ok(inicio >= 0, 'reconciliarPlanosOrfaos presente');
  const fim = recuperacao.indexOf('\n  }\n', inicio);
  assert.ok(fim > inicio, 'fim de reconciliarPlanosOrfaos');
  const bloco = recuperacao.slice(inicio, fim);
  for (const proibido of ['folderPath', 'stagingPath', 'parentDir', 'caminho']) {
    assert.ok(!bloco.includes(proibido), `varredura de órfãos não pode usar caminho (${proibido}):\n${bloco}`);
  }
  for (const chamada of ['deps.desfazerPromocaoDisco(token)', 'deps.esquecerPlanoPromocao(token)']) {
    assert.ok(bloco.includes(chamada), `varredura sem ${chamada}`);
  }
  const materiais = ler('casca-real/livre-materiais.mjs');
  const inicioLimpeza = materiais.indexOf('sessoes.gravarRegistro(fresco, {promotion: plano}, fresco.rev);');
  assert.ok(inicioLimpeza >= 0, 'gravação do registro da promoção presente');
  const fimLimpeza = materiais.indexOf('/* Ponto de virada', inicioLimpeza);
  assert.ok(fimLimpeza > inicioLimpeza, 'fim do bloco de gravação da promoção');
  const blocoLimpeza = materiais.slice(inicioLimpeza, fimLimpeza);
  for (const chamada of ['deps.desfazerPromocaoDisco(token)', 'esquecerPlanoPromocao?.(token)']) {
    assert.ok(blocoLimpeza.includes(chamada), `limpeza pós-preparar sem ${chamada}`);
  }
});

test('F6b contrato: Rust expõe listagem validada, com remetente primeiro e registro em lib.rs', () => {
  const promocao = ler('src-tauri/src/promocao.rs');
  const lib = ler('src-tauri/src/lib.rs');
  const remetente = ler('src-tauri/src/remetente.rs');
  const inicio = promocao.indexOf('pub fn casca_livre_promover_listar(');
  assert.ok(inicio >= 0, 'comando casca_livre_promover_listar ausente');
  const corpoInicio = promocao.indexOf('{', inicio);
  const assinatura = promocao.slice(inicio, corpoInicio);
  for (const obrigatorio of ['estado: tauri::State', 'webview: tauri::Webview']) {
    assert.ok(assinatura.includes(obrigatorio), `listar sem ${obrigatorio}: ${assinatura}`);
  }
  for (const proibido of ['dir_casca', 'token', 'plano', 'caminho', 'parent_dir', 'sessao_id', 'staging']) {
    assert.ok(!assinatura.includes(proibido), `listar aceita ${proibido}: ${assinatura}`);
  }
  const corpoFim = promocao.indexOf('\n}', corpoInicio) + 2;
  const corpo = promocao.slice(corpoInicio, corpoFim);
  const posGuarda = corpo.indexOf('garantir_remetente(&webview, comando)?;');
  const posEstado = corpo.indexOf('casca_dir_do_estado(&estado, comando)?;');
  const posNucleo = corpo.indexOf('listar_planos_em(Path::new(&dir_host))');
  assert.ok(posGuarda > 0, 'listar sem garantir_remetente');
  assert.ok(posEstado > posGuarda, 'guarda de remetente deve vir antes do estado');
  assert.ok(posNucleo > posEstado, 'núcleo deve receber o diretório do estado');
  const inicioListar = promocao.indexOf('pub(crate) fn listar_planos_em(');
  const fimListar = promocao.indexOf('/// Lista os planos host da promoção', inicioListar);
  assert.ok(inicioListar >= 0 && fimListar > inicioListar, 'núcleo listar_planos_em presente');
  const listar = promocao.slice(inicioListar, fimListar);
  for (const trecho of ['strip_suffix(".json")', 'token_valido', 'lstat_ou_ausente', '"invalido": true']) {
    assert.ok(listar.includes(trecho), `listar_planos_em sem ${trecho}`);
  }
  assert.ok(lib.includes('promocao::casca_livre_promover_listar,'), 'lib.rs sem registro do comando');
  assert.ok(remetente.includes('casca_livre_promover_listar'), 'remetente.rs sem teste estrutural do comando');
});

test('F6b boot legado: sessão prepared sem plano host reconstrói pelo token e desfaz', async () => {
  const token = 'aa'.repeat(12);
  const promotion = {
    status: 'prepared', token, folderName: 'Legado', folderPath: '/pai/Legado', parentDir: '/pai',
    stagingPath: `/pai/.mesa-free-staging-${token}`, materials: [], at: '2026-01-01T12:00:00.000Z',
    courseId: '', courseName: '',
  };
  const boot = await subirBoot('legado-valido', {
    estado: estadoCom(promotion),
    planos: [],
    legados: [{token, plano: promotion, palco: true}],
  });
  assert.deepEqual(boot.logs, [
    {area: 'free', level: 'info', msg: 'staging órfão removido: s1'},
  ]);
  assert.equal(boot.estadoGravado().free.workspaces.s1.promotion, null);
  assert.deepEqual(boot.planosRestantes(), []);
  assert.deepEqual(
    boot.invocacoes.filter(([comando]) => comando.startsWith('casca_livre_promover')),
    [
      ['casca_livre_promover_legado', {token}],
      ['casca_livre_promover_desfazer', {token}],
      ['casca_livre_promover_esquecer', {token}],
      ['casca_livre_promover_listar', {}],
    ],
  );
});

test('F6b boot legado: inválido desfaz só staging guardado e loga, sem comitar nem criar plano', async () => {
  const token = 'bb'.repeat(12);
  const promotion = {
    status: 'committing', token, folderName: 'Legado', folderPath: '/pai/Legado', parentDir: '/pai',
    stagingPath: `/pai/.mesa-free-staging-${token}`, materials: [], at: '2026-01-01T12:00:00.000Z',
    courseId: 'curso-novo-1', courseName: 'Legado',
  };
  const boot = await subirBoot('legado-invalido', {
    estado: estadoCom(promotion),
    planos: [],
    legados: [{token, plano: {...promotion, folderPath: '/pai/../fora/Legado'}, invalido: true}],
  });
  assert.deepEqual(boot.logs, [
    {area: 'free', level: 'info', msg: `promoção legada ${token} inválida; desfazendo só o staging guardado`},
    {area: 'free', level: 'info', msg: `promoção legada ${token} desfeita (s1)`},
  ]);
  assert.equal(boot.estadoGravado().free.workspaces.s1.promotion, null);
  assert.deepEqual(boot.planosRestantes(), []);
  assert.deepEqual(
    boot.invocacoes.filter(([comando]) => comando.startsWith('casca_livre_promover')),
    [
      ['casca_livre_promover_legado', {token}],
      ['casca_livre_promover_desfazer', {token}],
      ['casca_livre_promover_esquecer', {token}],
      ['casca_livre_promover_listar', {}],
    ],
  );
  assert.equal(
    boot.invocacoes.some(([comando]) => comando === 'casca_livre_promover_commit'
      || comando === 'casca_livre_promover_conferir'),
    false,
    'legado inválido não tenta comitar/conferir',
  );
});

test('F6b contrato: shim e casca.html migram legado só com token; Rust expõe comando guardado', () => {
  for (const arquivo of ['casca-real/shim-boot.mjs', 'casca.html']) {
    const fonte = ler(arquivo);
    assert.ok(
      fonte.includes("migrarPlanoPromocaoLegado: (/** @type {string} */ token) => invoke('casca_livre_promover_legado', {token}),"),
      `${arquivo}: migrarPlanoPromocaoLegado deve invocar com só {token}`,
    );
    const inicio = fonte.indexOf("invoke('casca_livre_promover_legado'");
    assert.ok(inicio >= 0, `${arquivo}: invoke de casca_livre_promover_legado ausente`);
    const bloco = fonte.slice(inicio, fonte.indexOf(')', inicio) + 1);
    for (const proibido of ['dirCasca', 'caminho', 'plano', 'stagingPath', 'folderPath', 'parentDir', 'sessaoId']) {
      assert.ok(!bloco.includes(proibido), `${arquivo}: legado não pode mandar ${proibido}: ${bloco}`);
    }
  }
  const promocao = ler('src-tauri/src/promocao.rs');
  const lib = ler('src-tauri/src/lib.rs');
  const remetente = ler('src-tauri/src/remetente.rs');
  const inicio = promocao.indexOf('pub fn casca_livre_promover_legado(');
  assert.ok(inicio >= 0, 'comando casca_livre_promover_legado ausente');
  const corpoInicio = promocao.indexOf('{', inicio);
  const assinatura = promocao.slice(inicio, corpoInicio);
  for (const obrigatorio of ['estado: tauri::State', 'webview: tauri::Webview', 'token: String']) {
    assert.ok(assinatura.includes(obrigatorio), `legado sem ${obrigatorio}: ${assinatura}`);
  }
  for (const proibido of ['dir_casca', 'plano', 'caminho', 'parent_dir', 'sessao_id', 'staging']) {
    assert.ok(!assinatura.includes(proibido), `legado aceita ${proibido}: ${assinatura}`);
  }
  const corpo = promocao.slice(corpoInicio, promocao.indexOf('\n}', corpoInicio) + 2);
  const posGuarda = corpo.indexOf('garantir_remetente(&webview, comando)?;');
  const posEstado = corpo.indexOf('casca_dir_do_estado(&estado, comando)?;');
  const posNucleo = corpo.indexOf('legado_em(Path::new(&dir_host), &token)');
  assert.ok(posGuarda > 0, 'legado sem garantir_remetente');
  assert.ok(posEstado > posGuarda, 'guarda de remetente deve vir antes do estado');
  assert.ok(posNucleo > posEstado, 'legado_em deve receber o diretório do estado');
  assert.ok(lib.includes('promocao::casca_livre_promover_legado,'), 'lib.rs sem registro do legado');
  assert.ok(remetente.includes('casca_livre_promover_legado'), 'remetente.rs sem teste estrutural do legado');
});

test('F6b contrato: ler_plano_host é leitura pura e recuperação legada só grava no caminho explícito', () => {
  const promocao = ler('src-tauri/src/promocao.rs');
  const blocoDe = (assinatura) => {
    const inicio = promocao.indexOf(assinatura);
    assert.ok(inicio >= 0, `Rust sem ${assinatura}`);
    const fim = promocao.indexOf('\n}\n', inicio);
    assert.ok(fim > inicio, `Rust sem fim de ${assinatura}`);
    return promocao.slice(inicio, fim);
  };
  const lerHost = blocoDe('pub(crate) fn ler_plano_host(');
  assert.ok(!lerHost.includes('migrar_legado_interno'), 'ler_plano_host não pode migrar legado');
  assert.ok(!lerHost.includes('legado_em'), 'ler_plano_host não pode chamar legado_em');
  assert.ok(lerHost.includes('ler_plano_do_arquivo'), 'ler_plano_host lê só o plano do host');
  assert.ok(lerHost.includes('plano_nao_encontrado'), 'ler_plano_host devolve não encontrado');
  const legado = blocoDe('pub(crate) fn legado_em(');
  assert.ok(legado.includes('migrar_legado_interno_com_limpeza'), 'legado_em é o caminho explícito de migração');
  const tentar = blocoDe('fn tentar_limpar_legado_em(');
  assert.ok(!tentar.includes('gravar_plano_novo'), 'fallback de desfazer não grava plano');
  assert.ok(!tentar.includes('migrar_legado_interno'), 'fallback de desfazer não reconstrói plano');
  assert.ok(tentar.includes('limpar_staging_legado'), 'fallback de desfazer só limpa staging seguro');
  const inicioReservadas = promocao.indexOf('const PASTAS_RESERVADAS_HOST');
  assert.ok(inicioReservadas >= 0, 'lista de pastas reservadas do host presente');
  const fimReservadas = promocao.indexOf('];', inicioReservadas);
  assert.ok(fimReservadas > inicioReservadas, 'fim de PASTAS_RESERVADAS_HOST');
  const blocoReservadas = promocao.slice(inicioReservadas, fimReservadas);
  const reservadas = [...blocoReservadas.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...reservadas].sort(), [
    '.backup', 'activities', 'activity-docs', 'assets', 'backups', 'cache',
    'conversations', 'estudo', 'exported', 'free', 'free-promotions', 'geogebra',
    'ggb', 'ggb-kept', 'learning', 'livros', 'logs', 'opencode-workspaces',
    'runtime', 'saida', 'sidechats', 'snapshots', 'tmp', 'vault', 'xdg-data', 'xournalpp',
  ]);
  const validar = blocoDe('fn validar_legado_no_host(');
  for (const trecho of ['prepared', 'committing', 'pai_legado_no_host', 'conferir_filho_legado']) {
    assert.ok(validar.includes(trecho), `validar_legado_no_host sem ${trecho}`);
  }
  const rec = ler('casca-real/livre-recuperacao.mjs');
  for (const estado of ["estadoLegado === 'migrado'", "estadoLegado === 'existente'", "estadoLegado === 'invalido'"]) {
    assert.ok(rec.includes(estado), `fallback do boot deve confirmar ${estado}`);
  }
  assert.ok(
    rec.includes('if (!desfeito && legadoConfirmado)'),
    'fallback do boot roda também com existente/invalido quando o store não desfez nada',
  );
  const store = ler('casca-real/livre-promocao-store.mjs');
  assert.ok(
    (store.match(/if \(tokenDePlanoValido\(plano\.token\)\) await deps\.esquecerPlanoPromocao\?\.\(plano\.token\);/g) || []).length === 4,
    'esquecer plano só para token válido do host nos quatro pontos',
  );
});
