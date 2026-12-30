// B.11 D2/D3: gerar o PDF do material (janela escondida do porte no lugar
// do printToPDF fiel) e a transação de promoção/cópia para curso nos
// equivalentes do porte. As fakes nomeiam o disco que os comandos Rust
// fazem de verdade (tests em promocao.rs/promocao_diario.rs/livre.rs);
// aqui mora a orquestração JS: ordem das fases, rollback e recuperação.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

import {criarSessoesLivres} from '../casca-real/livre-metodos.mjs';
import {criarMateriaisLivres} from '../casca-real/livre-materiais.mjs';
import {criarPromocaoStoreLivre} from '../casca-real/livre-promocao-store.mjs';
import {createI18n} from '../casca-real/src/i18n.mjs';

function relogioFalso() {
  let segundo = 0;
  return () => new Date(Date.UTC(2026, 0, 1, 12, 0, segundo++)).toISOString();
}

function registroBruto(id, patch = {}) {
  return {
    version: 2, id, title: 'Sessão livre', draft: '', nativePath: `tutor/ses_local_${id}`,
    materials: [], promotion: null, rev: 1,
    createdAt: '2026-01-01T12:00:00.000Z', updatedAt: '2026-01-01T12:00:00.000Z',
    ...patch,
  };
}

const shaDe = (bytes) => createHash('sha256').update(bytes).digest('hex');
const b64De = (texto) => Buffer.from(texto, 'utf8').toString('base64');
const PDF_AULA = '%PDF-1.7 aula de óptica sintética';
const MD_AULA = '# Óptica geométrica\n\nConteúdo sintético da aula de física usado para gerar o PDF.';

test('D2 Linux: página de impressão mantém as linhas correntes sem o número fictício', () => {
  const ler = (relativo) => readFileSync(new URL(relativo, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const rust = ler('../src-tauri/src/material_pdf.rs');
  const html = ler('../material-print.html');
  assert.match(rust, /#\[cfg\(target_os = "linux"\)\]\s+let script = .*dataset\.margensNoFluxo/);
  assert.match(html, /@media print\s*\{\s*\[data-margens-no-fluxo\] \.pdf-doc \.pdf-run-head,\s*\[data-margens-no-fluxo\] \.pdf-doc :is\(\[data-model="lista"\], \[data-model="formulario"\]\) \.pdf-run-foot\s*\{\s*display: flex/);
  assert.match(html, /\[data-margens-no-fluxo\] \.pdf-doc \.pdf-run-foot \.pdf-run-r\s*\{\s*display: none/);
  /* Fatia pdf-escala: a escala da fonte impressa no Linux (degrau de
     22 px da entrelinha, ver RESULTADO-PDF-ESCALA.md) e o grupo
     título+bloco seguinte; o comportamento (quebra, título sozinho,
     escala) é provado no PDF de verdade pelo medidor no CI. */
  assert.match(html, /\[data-margens-no-fluxo\] \.pdf-doc\s*\{\s*font-size: 10\.64pt\s*\}/);
  /* Fatia pdf-linux-titulos: títulos h1-h3 com o inverso da escala
     impressa medida no Linux (×1,068) sobre os tamanhos do
     template; o comportamento (caixas em pt) é provado pelo
     medidor no CI nos 3 SOs. */
  assert.match(html, /\[data-margens-no-fluxo\] \.pdf-doc h1\s*\{\s*font-size: 18\.72pt\s*\}/);
  assert.match(html, /\[data-margens-no-fluxo\] \.pdf-doc h2\s*\{\s*font-size: 13\.43pt\s*\}/);
  assert.match(html, /\[data-margens-no-fluxo\] \.pdf-doc h3\s*\{\s*font-size: 11\.7pt\s*\}/);
  assert.match(html, /\[data-margens-no-fluxo\] \.pdf-keep\s*\{\s*break-inside: avoid/);
  const imprimir = ler('../casca-real/material-print.mjs');
  assert.match(imprimir, /'margensNoFluxo' in document\.documentElement\.dataset/);
  assert.match(imprimir, /grupo\.className = 'pdf-keep'/);
});

test('D2 macOS: página de impressão suprime barra de rolagem na captura de tela e mantém margem fiel à 1.5.3', () => {
  const ler = (relativo) => readFileSync(new URL(relativo, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const rust = ler('../src-tauri/src/material_pdf.rs');
  const html = ler('../material-print.html');
  const ref = JSON.parse(ler('../scripts/pdf-escala-referencia.json'));
  assert.match(rust, /dataset\.semBarraRolagem/);
  assert.match(html, /@media screen\s*\{[\s\S]*?\[data-sem-barra-rolagem\][\s\S]*?overflow:\s*hidden/);
  assert.ok(
    Math.abs(ref.porSO.macos.inicioXMedianoPt - ref.inicioXMedianoPt) <= 1,
    `referência macOS inicioXMedianoPt (${ref.porSO.macos.inicioXMedianoPt} pt) deve casar com a 1.5.3 (${ref.inicioXMedianoPt} pt ±1 pt)`,
  );
});

/** O disco falso dos dois fluxos: config/desk isolados, diário, palco/pasta. */
function discoFalsoD2D3() {
  const disco = {
    config: {courses: [{id: 'curso-existente', name: 'Curso existente', path: '/cursos/existente'}]},
    desk: {
      courseId: 'mesa-free', activeCourseId: 'mesa-free', activeSession: 'tutor/ses_local_s1',
      courseStates: {'mesa-free': {}}, pdfs: [],
    },
    diario: null,
    diarios: new Map(),
    concluidos: [],
    commitChamadas: 0,
    palcos: new Map(),
    pastas: new Map(),
    arquivosLoja: new Map(),
    arquivosCurso: new Map(),
    caminhosCursos: new Map([['curso-existente', '/cursos/existente']]),
    apagadasCurso: [],
    ordem: [],
    adotado: null,
    modeloLembrado: null,
    rascunhoLimpo: null,
    planos: new Map(),
    legados: new Map(),
    esquecidos: [],
    preparos: 0,
    logs: /** @type {Array<{area: string, level: string, msg: string}>} */ ([]),
  };
  const clonar = (valor) => JSON.parse(JSON.stringify(valor));
  const deps = {
    escolherPdf: async () => '/origem/Aula 1.pdf',
    lerBytesPdf: async () => new TextEncoder().encode(PDF_AULA),
    codificarB64: (bytes) => Buffer.from(bytes).toString('base64'),
    gravarMaterial: async ({sessaoId, nome, base64}) => {
      const caminho = `/casca-d2d3/free/${sessaoId}/materials/${nome}`;
      if (disco.arquivosLoja.has(caminho)) {
        throw new Error(`casca_free_material_gravar: material já existe: ${nome}; esperado nome livre.`);
      }
      const bytes = Buffer.from(base64, 'base64');
      disco.arquivosLoja.set(caminho, bytes);
      return {path: caminho, bytes: bytes.length};
    },
    apagarMaterial: async (caminho) => disco.arquivosLoja.delete(caminho),
    gravarMaterialCurso: async (pedido) => {
      assert.deepEqual(Object.keys(pedido).sort(), ['base64', 'cursoId', 'nome']);
      const dirCurso = disco.caminhosCursos.get(pedido.cursoId);
      assert.ok(dirCurso, `curso ${pedido.cursoId} no mapa falso`);
      const caminho = `${dirCurso}/Materiais da Mesa/${pedido.nome}`;
      if (disco.arquivosCurso.has(caminho)) {
        throw new Error(`casca_curso_material_gravar: material já existe: ${pedido.nome}; esperado nome livre.`);
      }
      const bytes = Buffer.from(pedido.base64, 'base64');
      disco.arquivosCurso.set(caminho, bytes);
      return {nome: pedido.nome, caminho, bytes: bytes.length, sha256: shaDe(bytes)};
    },
    apagarMaterialCurso: async (pedido) => {
      assert.deepEqual(Object.keys(pedido).sort(), ['caminho', 'cursoId']);
      const dirCurso = disco.caminhosCursos.get(pedido.cursoId);
      assert.ok(dirCurso, `curso ${pedido.cursoId} no mapa falso`);
      assert.ok(String(pedido.caminho).startsWith(`${dirCurso}/Materiais da Mesa/`), `caminho fora da pasta do curso: ${pedido.caminho}`);
      disco.apagadasCurso.push({cursoId: pedido.cursoId, caminho: pedido.caminho});
      return disco.arquivosCurso.delete(pedido.caminho);
    },
    copiarMaterialCurso: async (pedido) => {
      assert.deepEqual(Object.keys(pedido).sort(), ['cursoId', 'nomeOrigem', 'sessaoId']);
      const dirCurso = disco.caminhosCursos.get(pedido.cursoId);
      assert.ok(dirCurso, `curso ${pedido.cursoId} no mapa falso`);
      const origem = disco.arquivosLoja.get(`/casca-d2d3/free/${pedido.sessaoId}/materials/${pedido.nomeOrigem}`);
      assert.ok(origem, `origem ${pedido.nomeOrigem} na loja falsa`);
      const stem = pedido.nomeOrigem.replace(/\.pdf$/i, '');
      for (let tentativa = 0; tentativa < 200; tentativa++) {
        const nome = tentativa === 0 ? `${stem}.pdf` : `${stem}-${tentativa + 1}.pdf`;
        const caminho = `${dirCurso}/Materiais da Mesa/${nome}`;
        if (!disco.arquivosCurso.has(caminho)) {
          disco.arquivosCurso.set(caminho, origem);
          return {nome, caminho, relativo: `Materiais da Mesa/${nome}`, bytes: origem.length, sha256: shaDe(origem)};
        }
      }
      throw new Error('sem nome livre');
    },
    sha256Hex: async (bytes) => shaDe(Buffer.from(bytes)),
    novoId: () => 'abcdef0123456789abcdef0123456789',
    agoraIso: relogioFalso(),
    registrarReal: () => {},
    registrarChamada: () => {},
    registrarLogFiel: (/** @type {string} */ area, /** @type {string} */ level, /** @type {string} */ msg) => {
      disco.logs.push({area, level, msg});
    },
    gerarPdf: async () => ({ok: true, pdfBase64: b64De(PDF_AULA), modelo: 'livre', opcoes: null}),
    resolverCursoSalvar: async () => ({id: 'curso-existente', nome: 'Curso existente', name: 'Curso existente', path: '/cursos/existente'}),
    listarCursos: async () => [{id: 'curso-existente', nome: 'Curso existente', name: 'Curso existente', path: '/cursos/existente'}],
    lerConfigJson: async () => clonar(disco.config),
    gravarConfigJson: async (config) => { disco.ordem.push('config'); disco.config = clonar(config); },
    lerDesk: () => clonar(disco.desk),
    gravarDesk: async (desk) => { disco.ordem.push('desk'); disco.desk = clonar(desk); },
    limparRascunhoCurso: async (draftId) => { disco.rascunhoLimpo = draftId; },
    lembrarModeloPdf: async (escolha) => { disco.modeloLembrado = escolha; },
    aoMaterialLivreGerado: () => {},
    dadosCorrentes: async () => ({courses: clonar(disco.config.courses), courseId: disco.desk.courseId}),
    escolherPastaPromocao: async () => '/pai-escolhido',
    novoCursoId: () => 'curso-novo-1',
    prepararPromocao: async (pedido) => {
      /* O shim não manda token/dirCasca nem plano: o token nasce no host. */
      if (Object.hasOwn(pedido, 'sessaoId')) {
        assert.deepEqual(Object.keys(pedido).sort(), ['materiais', 'nomePastaBase', 'parentDir', 'sessaoId'],
          'prepararPromocao só recebe sessão, pai, nome e materiais');
      }
      const {parentDir, nomePastaBase, materiais} = pedido;
      let token = typeof pedido.token === 'string' && pedido.token ? pedido.token : '';
      if (!token) {
        token = String.fromCharCode(97 + (disco.preparos % 26)).repeat(32);
        disco.preparos += 1;
      }
      const nomePasta = disco.pastas.has(`${parentDir}/${nomePastaBase}`) ? `${nomePastaBase}-2` : nomePastaBase;
      const plano = {
        status: 'prepared', token, folderName: nomePasta,
        folderPath: `${parentDir}/${nomePasta}`, parentDir,
        stagingPath: `${parentDir}/.mesa-free-staging-${token}`,
        materials: clonar(materiais), at: '2026-01-01T12:00:00.000Z', courseId: '', courseName: '',
      };
      disco.palcos.set(plano.stagingPath, clonar(materiais));
      disco.planos.set(token, plano);
      disco.ordem.push('preparar');
      return clonar(plano);
    },
    conferirPlanoPromocao: async (token) => {
      assert.equal(typeof token, 'string', 'conferir recebe o token do plano');
      assert.ok(disco.planos.has(token), `conferir token desconhecido: ${token}`);
    },
    lerAlvoPromocao: async (caminho) => {
      const existe = disco.pastas.has(caminho) || disco.palcos.has(caminho);
      return {existe, pasta: existe};
    },
    devolverPalcoPromocao: async (token) => {
      assert.equal(typeof token, 'string', 'devolver recebe o token do plano');
      const plano = disco.planos.get(token);
      assert.ok(plano, `devolver token desconhecido: ${token}`);
      disco.ordem.push('devolver');
      disco.palcos.set(plano.stagingPath, disco.pastas.get(plano.folderPath));
      disco.pastas.delete(plano.folderPath);
    },
    commitPromocao: async (token) => {
      assert.equal(typeof token, 'string', 'commit recebe o token do plano');
      const plano = disco.planos.get(token);
      assert.ok(plano, `commit token desconhecido: ${token}`);
      disco.commitChamadas += 1;
      if (!disco.palcos.has(plano.stagingPath) && !disco.pastas.has(plano.folderPath)) {
        throw new Error('palco e pasta ausentes');
      }
      disco.pastas.set(plano.folderPath, clonar(plano.materials));
      disco.palcos.delete(plano.stagingPath);
      plano.status = 'promoted';
      disco.ordem.push('commit');
      return clonar(plano);
    },
    desfazerPromocaoDisco: async (token) => {
      assert.equal(typeof token, 'string', 'desfazer recebe o token do plano');
      const plano = disco.planos.get(token);
      if (!plano) {
        const legado = disco.legados.get(token);
        if (legado) {
          assert.ok(legado.invalido === true, `desfazer token desconhecido: ${token}`);
          disco.ordem.push('desfazer');
          return true;
        }
        if (disco.esquecidos.includes(token)) {
          throw new Error(`casca_livre_promover_desfazer: plano da promoção ${token} não encontrado no host.`);
        }
        assert.fail(`desfazer token desconhecido: ${token}`);
      }
      disco.ordem.push('desfazer');
      /* Plano legado nunca apaga pasta de destino/material; só o palco guardado. */
      if (!plano.legado && plano.status !== 'prepared') disco.pastas.delete(plano.folderPath);
      disco.palcos.delete(plano.stagingPath);
    },
    esquecerPlanoPromocao: async (token) => {
      assert.equal(typeof token, 'string', 'esquecer recebe o token do plano');
      disco.esquecidos.push(token);
      disco.planos.delete(token);
      disco.legados.delete(token);
    },
    migrarPlanoPromocaoLegado: async (token) => {
      assert.equal(typeof token, 'string', 'legado recebe o token do plano');
      if (disco.planos.has(token)) return {estado: 'existente'};
      const legado = disco.legados.get(token);
      if (!legado) return {estado: 'ausente'};
      disco.ordem.push('legado');
      if (legado.invalido) {
        const plano = legado.plano || {};
        const pai = String(plano.parentDir || '');
        const palco = String(plano.stagingPath || '');
        const base = palco.split('/').pop() || '';
        const guardado = !!pai && palco.startsWith(`${pai}/`) && palco.slice(pai.length + 1) === base
          && base.startsWith('.mesa-free-staging-') && base.length > '.mesa-free-staging-'.length;
        if (guardado) disco.palcos.delete(palco);
        return {estado: 'invalido'};
      }
      disco.planos.set(token, {...clonar(legado.plano), legado: true});
      return {estado: 'migrado'};
    },
    listarPlanosPromocao: async () => [...disco.planos.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([token, plano]) => (plano && plano.invalido === true
        ? {token, invalido: true}
        : {
            token,
            status: plano.status,
            palco: disco.palcos.has(plano.stagingPath),
            pasta: disco.pastas.has(plano.folderPath),
          })),
    abrirDiario: async ({token, arquivos, registro}) => {
      for (const arquivo of arquivos) {
        assert.deepEqual(Object.keys(arquivo), ['rotulo'], 'abrirDiario só recebe rótulo (sem caminho)');
        assert.ok(arquivo.rotulo === 'desk' || arquivo.rotulo === 'config', `rótulo do diário: ${arquivo.rotulo}`);
      }
      assert.deepEqual(Object.keys({token, arquivos, registro}).sort(), ['arquivos', 'registro', 'token']);
      const entrada = {
        token, fase: 'prepared', registro: clonar(registro),
        backups: arquivos.map((arquivo) => ({
          rotulo: arquivo.rotulo,
          conteudo: arquivo.rotulo === 'config' ? clonar(disco.config) : clonar(disco.desk),
        })),
      };
      disco.diarios.set(token, entrada);
      disco.diario = entrada;
      disco.ordem.push('diario:prepared');
    },
    marcarDiario: async (token, fase) => {
      const entrada = disco.diarios.get(token) || disco.diario;
      if (entrada) entrada.fase = fase;
      disco.ordem.push(`diario:${fase}`);
    },
    restaurarDiario: async (token) => {
      const entrada = disco.diarios.get(token) || disco.diario;
      if (!entrada) throw new Error('diário ausente');
      for (const backup of entrada.backups) {
        if (backup.rotulo === 'config') disco.config = clonar(backup.conteudo);
        if (backup.rotulo === 'desk') disco.desk = clonar(backup.conteudo);
      }
      disco.ordem.push('diario:restaurar');
    },
    concluirDiario: async (token) => {
      const entrada = disco.diarios.get(token) || disco.diario;
      if (entrada) disco.diarios.delete(entrada.token);
      if (disco.diario && (!token || disco.diario.token === token)) disco.diario = null;
      /* Gancho fiel do `concluir_em` do host: remove o plano do mesmo token. */
      disco.planos.delete(token);
      disco.concluidos.push(token);
      disco.ordem.push('diario:concluir');
    },
    listarDiarios: async () => [...disco.diarios.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([token, entrada]) => ({token, journal: {fase: entrada.fase, registro: clonar(entrada.registro)}})),
    adotarPromocao: async (alvo) => { disco.adotado = clonar(alvo); },
  };
  return {disco, deps};
}

function montarD2D3({patchRegistro = {}, ativo = true, sobrescreverDeps = {}, registros = null, sobrescreverDepsSessoes = {}} = {}) {
  let sequencia = 0;
  const {disco, deps: depsDisco} = discoFalsoD2D3();
  let ultimoBruto = null;
  const depsSessoes = {
    gravarEstado: async (bruto) => { ultimoBruto = bruto; },
    agoraIso: relogioFalso(),
    novoId: () => `sessao-d2d3-${++sequencia}`,
    novoCaminhoNativo: async (_engine, sessionId) => `free-session:${sessionId}`,
    enginePadrao: () => 'opencode',
    enginesVisiveis: () => ['opencode'],
    registrarReal: () => {},
    registrarChamada: () => {},
    ...sobrescreverDepsSessoes,
  };
  const sessoes = criarSessoesLivres(depsSessoes);
  const deps = {...depsDisco, ...sobrescreverDeps};
  deps.atualizarTitulo = async (nome) => { await sessoes.renomear(nome); };
  const materiais = criarMateriaisLivres(sessoes, deps);
  const workspaces = registros || {s1: registroBruto('s1', patchRegistro)};
  sessoes.restaurar(ativo
    ? {activeId: Object.keys(workspaces)[0] || 's1', sessions: {}, workspaces}
    : {activeId: null, sessions: {}, workspaces: {}});
  return {sessoes, materiais, disco, deps, ultimoBruto: () => ultimoBruto};
}

test('D2: gerar PDF na sessão livre grava, registra com sha e limpa o rascunho', async () => {
  const {materiais, sessoes, disco} = montarD2D3({
    patchRegistro: {pdfDraft: {id: 'd1', title: 'Aula', markdown: MD_AULA}},
  });
  const salvo = await materiais.salvarMaterial({title: 'Aula', markdown: MD_AULA, draftId: 'd1', model: 'livre'});
  assert.equal(salvo.saved, true);
  assert.equal(salvo.material.name, 'Aula.pdf');
  assert.equal(salvo.material.id, 'materials/Aula.pdf');
  assert.equal(salvo.material.bytes, Buffer.byteLength(PDF_AULA));
  assert.equal(salvo.material.sha256, shaDe(Buffer.from(PDF_AULA)));
  assert.equal(disco.arquivosLoja.get('/casca-d2d3/free/s1/materials/Aula.pdf').toString(), PDF_AULA);
  const registro = sessoes.ativo();
  assert.equal(registro.materials.length, 1);
  assert.equal(registro.pdfDraft, null);
  assert.deepEqual(disco.modeloLembrado, {model: 'livre', options: null});
});

test('D2: bloqueios da geração (MATH, OVERFLOW, bytes) recusam sem gravar nem registrar', async () => {
  const math = montarD2D3({
    sobrescreverDeps: {gerarPdf: async () => ({ok: false, codigo: 'MATH', mensagem: 'fórmula inválida de mentira'})},
  });
  await assert.rejects(
    math.materiais.salvarMaterial({title: 'Aula', markdown: '$x^$'}),
    (erro) => erro.code === 'MATH' && erro.message === 'fórmula inválida de mentira',
  );
  assert.equal(math.disco.arquivosLoja.size, 0);
  assert.equal(math.sessoes.ativo().materials.length, 0);

  const overflow = montarD2D3({
    sobrescreverDeps: {gerarPdf: async () => ({ok: false, codigo: 'OVERFLOW', transbordos: [{scale: 0.5}]})},
  });
  await assert.rejects(
    overflow.materiais.salvarMaterial({title: 'Aula', markdown: '$x$'}),
    (erro) => erro.code === 'OVERFLOW',
  );
  assert.equal(overflow.disco.arquivosLoja.size, 0);

  const gigante = montarD2D3({
    sobrescreverDeps: {gerarPdf: async () => ({ok: false, codigo: 'TOO_BIG'})},
  });
  await assert.rejects(
    gigante.materiais.salvarMaterial({title: 'Aula', markdown: 'oi'}),
    (erro) => erro.code === 'TOO_BIG',
  );
  assert.equal(gigante.disco.arquivosLoja.size, 0);
});

test('D2: um PDF válido pode ocupar mais que quatro vezes o Markdown', async () => {
  const {materiais, disco} = montarD2D3();
  const salvo = await materiais.salvarMaterial({title: 'Aula', markdown: 'oi'});
  assert.equal(salvo.saved, true);
  assert.ok(salvo.material.bytes > 8);
  assert.equal(disco.arquivosLoja.get(salvo.material.path).toString(), PDF_AULA);
});

test('D2: salvar na matéria grava em Materiais da Mesa, registra no estado e numera o repetido', async () => {
  const {materiais, disco} = montarD2D3({ativo: false});
  const salvo = await materiais.salvarMaterialCurso({title: 'Aula', markdown: MD_AULA, draftId: 'd9'});
  assert.equal(salvo.saved, true);
  assert.equal(salvo.material.name, 'Aula.pdf');
  assert.equal(salvo.material.courseName, 'Curso existente');
  assert.ok(disco.arquivosCurso.has('/cursos/existente/Materiais da Mesa/Aula.pdf'));
  assert.deepEqual(
    disco.desk.courseStates['curso-existente'].pdfs,
    [{id: 'Materiais da Mesa/Aula.pdf', path: 'Materiais da Mesa/Aula.pdf', page: 1, zoom: 1}],
  );
  assert.equal(disco.rascunhoLimpo, 'd9');
  const repetido = await materiais.salvarMaterialCurso({title: 'Aula', markdown: MD_AULA});
  assert.equal(repetido.material.name, 'Aula-2.pdf');
  assert.equal(disco.desk.courseStates['curso-existente'].pdfs.length, 2);
});

test('D2: salvar na matéria com a sessão livre ativa recusa como o fiel', async () => {
  const {materiais, disco} = montarD2D3({ativo: true});
  await assert.rejects(
    materiais.salvarMaterialCurso({title: 'Aula', markdown: MD_AULA}),
    (erro) => erro.code === 'err.free.pickCourseToSave',
  );
  assert.equal(disco.arquivosCurso.size, 0);
});

test('D2: rollback ao falhar a gravação do desk apaga o PDF do curso pelo cursoId', async () => {
  const {materiais, disco} = montarD2D3({
    ativo: false,
    sobrescreverDeps: {
      gravarDesk: async () => { throw new Error('desk travado'); },
    },
  });
  await assert.rejects(
    materiais.salvarMaterialCurso({title: 'Aula', markdown: MD_AULA}),
    /desk travado/,
  );
  assert.equal(disco.arquivosCurso.size, 0, 'o arquivo criado no curso sai no rollback');
  assert.deepEqual(disco.apagadasCurso, [
    {cursoId: 'curso-existente', caminho: '/cursos/existente/Materiais da Mesa/Aula.pdf'},
  ]);
  assert.equal(disco.rascunhoLimpo, null, 'falha antes de limpar o rascunho');
});

test('D3: promover cria a pasta, a config, o desk e o recibo, e adota a matéria', async () => {
  const {materiais, sessoes, disco} = montarD2D3();
  await materiais.salvarMaterial({title: 'Aula', markdown: MD_AULA});
  const resultado = await materiais.promover('Física Nova');
  assert.equal(resultado.created, true);
  assert.deepEqual(resultado.course, {id: 'curso-novo-1', name: 'Física Nova'});
  assert.deepEqual(disco.config.courses.map((curso) => curso.id), ['curso-existente', 'curso-novo-1']);
  assert.equal(disco.config.courses.length, 2);
  assert.equal(disco.config.courses[1].path, '/pai-escolhido/Física-Nova');
  assert.equal(disco.config.courses[0].id, 'curso-existente');
  assert.equal(disco.desk.courseId, 'curso-novo-1');
  assert.ok(Object.hasOwn(disco.desk.courseStates, 'curso-novo-1'));
  assert.deepEqual(disco.pastas.get('/pai-escolhido/Física-Nova').map((m) => m.name), ['Aula.pdf']);
  assert.equal(disco.palcos.size, 0);
  assert.equal(disco.diario, null);
  assert.equal(disco.adotado.cursoId, 'curso-novo-1');
  const registro = sessoes.buscar('s1');
  assert.equal(registro.promotion.status, 'promoted');
  assert.equal(registro.promotion.courseId, 'curso-novo-1');
  assert.equal(registro.promotion.folderName, 'Física-Nova');
  assert.equal(registro.title, 'Sessão livre', 'o nome é o da matéria; a conversa fica com o dela');
  assert.ok(disco.ordem.indexOf('diario:applying') < disco.ordem.indexOf('commit'), disco.ordem.join(','));
});

test('D3: promover grava as matérias ocultas só no formato {id, path} da 1.5.3', async () => {
  const {materiais, disco} = montarD2D3();
  disco.config.hiddenCourses = ['Fisica Legada', {id: 'Logica', path: '/v/Logica'}];
  await materiais.salvarMaterial({title: 'Aula', markdown: MD_AULA});
  await materiais.promover('Física Nova');
  assert.deepEqual(disco.config.hiddenCourses, [{id: 'Fisica Legada', path: ''}, {id: 'Logica', path: '/v/Logica'}]);
});

test('D3: falha no commit desfaz config, desk, pasta e registro (rollback fiel)', async () => {
  const {materiais, sessoes, disco} = montarD2D3({
    sobrescreverDeps: {
      commitPromocao: async () => { throw new Error('rename falhou de mentira'); },
    },
  });
  await materiais.salvarMaterial({title: 'Aula', markdown: MD_AULA});
  await assert.rejects(materiais.promover('Física Nova'), /rename falhou/);
  assert.deepEqual(disco.config.courses.map((curso) => curso.id), ['curso-existente']);
  assert.equal(disco.desk.courseId, 'mesa-free');
  assert.equal(disco.pastas.size, 0);
  assert.equal(disco.palcos.size, 0);
  assert.equal(disco.diario, null);
  assert.equal(sessoes.buscar('s1').promotion, null);
});

test('D3: promover sessão já promovida recusa antes do diálogo', async () => {
  let abriuPasta = false;
  const {materiais, sessoes} = montarD2D3({
    sobrescreverDeps: {escolherPastaPromocao: async () => { abriuPasta = true; return '/pai'; }},
  });
  sessoes.gravarRegistro(sessoes.ativo(), {
    promotion: {
      status: 'promoted', token: 'a'.repeat(32), folderName: 'Física Nova',
      folderPath: '/pai/Física Nova', parentDir: '/pai', stagingPath: '',
      materials: [], at: '2026-01-01T12:00:00.000Z', courseId: 'curso-novo-1', courseName: 'Física Nova',
    },
  });
  await assert.rejects(
    materiais.promover('Outra matéria'),
    (erro) => erro.code === 'err.promote.contentChanged',
  );
  assert.equal(abriuPasta, false);
});

test('D3: copiar material para o curso grava na pasta do curso e registra no estado', async () => {
  const {materiais, disco} = montarD2D3();
  const salvo = await materiais.salvarMaterial({title: 'Aula', markdown: MD_AULA});
  const resultado = await materiais.adicionarMaterialCurso({materialId: salvo.material.id, courseId: 'curso-existente'});
  assert.equal(resultado.added, true);
  assert.equal(resultado.material.name, 'Aula.pdf');
  assert.equal(resultado.material.courseName, 'Curso existente');
  assert.ok(disco.arquivosCurso.has('/cursos/existente/Materiais da Mesa/Aula.pdf'));
  assert.deepEqual(
    disco.desk.courseStates['curso-existente'].pdfs,
    [{id: 'Materiais da Mesa/Aula.pdf', path: 'Materiais da Mesa/Aula.pdf', page: 1, zoom: 1}],
  );
  await assert.rejects(
    materiais.adicionarMaterialCurso({materialId: 'materials/inexistente.pdf', courseId: 'curso-existente'}),
    (erro) => erro.code === 'MATERIAL_NOT_FOUND',
  );
  await assert.rejects(
    materiais.adicionarMaterialCurso({materialId: salvo.material.id, courseId: 'curso-que-nao-existe'}),
    (erro) => erro.code === 'err.free.targetNotFound',
  );
});

test('D3: recuperação desfaz diário em applying e conclui diário em committing', async () => {
  const aplicando = montarD2D3();
  const salvoA = await aplicando.materiais.salvarMaterial({title: 'Aula', markdown: MD_AULA});
  const planoA = await aplicando.deps.prepararPromocao({
    parentDir: '/pai-escolhido', nomePastaBase: 'Física Nova', token: 'b'.repeat(32),
    materiais: aplicando.sessoes.ativo().materials.map((m) => ({name: m.name, path: m.path, bytes: m.bytes, sha256: m.sha256})),
  });
  aplicando.sessoes.gravarRegistro(aplicando.sessoes.ativo(), {promotion: planoA});
  await aplicando.sessoes.persistir();
  await aplicando.deps.abrirDiario({
    token: 'b'.repeat(32),
    arquivos: [{rotulo: 'config'}, {rotulo: 'desk'}],
    registro: {courseId: 'curso-novo-1', plano: planoA, sessaoId: 's1'},
  });
  await aplicando.deps.marcarDiario('b'.repeat(32), 'applying');
  aplicando.disco.config.courses.unshift({id: 'curso-novo-1', name: 'Física Nova', path: planoA.caminhoPasta});
  aplicando.disco.desk.courseId = 'curso-novo-1';
  assert.equal(await aplicando.materiais.recuperarPromocoes(), 1);
  assert.deepEqual(aplicando.disco.config.courses.map((curso) => curso.id), ['curso-existente']);
  assert.equal(aplicando.disco.desk.courseId, 'mesa-free');
  assert.equal(aplicando.disco.palcos.size, 0);
  assert.equal(aplicando.disco.diario, null);
  assert.equal(aplicando.sessoes.buscar('s1').promotion, null);
  void salvoA;

  const cometendo = montarD2D3();
  await cometendo.materiais.salvarMaterial({title: 'Aula', markdown: MD_AULA});
  const planoC = await cometendo.deps.prepararPromocao({
    parentDir: '/pai-escolhido', nomePastaBase: 'Física Nova', token: 'c'.repeat(32),
    materiais: cometendo.sessoes.ativo().materials.map((m) => ({name: m.name, path: m.path, bytes: m.bytes, sha256: m.sha256})),
  });
  cometendo.sessoes.gravarRegistro(cometendo.sessoes.buscar('s1'), {promotion: {...planoC, status: 'committing'}});
  await cometendo.sessoes.persistir();
  await cometendo.deps.abrirDiario({
    token: 'c'.repeat(32),
    arquivos: [{rotulo: 'config'}, {rotulo: 'desk'}],
    registro: {
      courseId: 'curso-novo-1', courseName: 'Física Nova', courseState: {},
      courseEntry: {id: 'curso-novo-1', name: 'Física Nova', path: planoC.folderPath},
      configFile: 'config', deskFile: 'desk', activeCourseId: 'curso-novo-1',
      plano: planoC, sessaoId: 's1', nativePath: 'tutor/ses_local_s1',
    },
  });
  await cometendo.deps.marcarDiario('c'.repeat(32), 'committing');
  assert.equal(await cometendo.materiais.recuperarPromocoes(), 1);
  assert.deepEqual(cometendo.disco.config.courses.map((curso) => curso.id), ['curso-existente', 'curso-novo-1']);
  assert.equal(cometendo.disco.desk.courseId, 'curso-novo-1');
  assert.ok(cometendo.disco.pastas.has('/pai-escolhido/Física Nova'));
  assert.equal(cometendo.disco.diario, null);
  assert.equal(cometendo.sessoes.buscar('s1').promotion.status, 'promoted');
  assert.equal(cometendo.disco.adotado.cursoId, 'curso-novo-1');
});


/** Depois do commit nada volta atrás (`free-promotion-host.cjs:140-147`): o
 * rollback apagaria a pasta da matéria recém-criada.
 * @param {any} cena @param {any} feito */
function conferirPromocaoDePe(cena, feito) {
  assert.equal(feito.created, true);
  assert.equal(cena.sessoes.ativo().promotion.status, 'promoted', 'o recibo continua gravado');
  assert.equal(cena.disco.ordem.includes('diario:restaurar'), false, 'não restaura os backups depois do commit');
  assert.equal(cena.disco.ordem.includes('desfazer'), false, 'não apaga a pasta da matéria');
}

test('promoção: adoção que falha depois do commit não desfaz a matéria e grava free/info (free-promotion-host.cjs:169-171)', async () => {
  const cena = montarD2D3();
  await cena.materiais.salvarMaterial({title: 'Aula', markdown: MD_AULA});
  cena.deps.adotarPromocao = async () => { throw new Error('estado preso'); };
  const feito = await cena.materiais.promover('Física Nova');
  conferirPromocaoDePe(cena, feito);
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: 'promoção concluída; adoção parcial: estado preso'},
  ]);
});

test('logs 1.5.3 promoção: diário que não avança depois do commit grava free/info (free-promotion-host.cjs:146)', async () => {
  const cena = montarD2D3();
  await cena.materiais.salvarMaterial({title: 'Aula', markdown: MD_AULA});
  cena.deps.marcarDiario = async (token, fase) => {
    if (fase === 'committed') throw new Error('diário travado');
    cena.disco.diario.fase = fase;
    cena.disco.ordem.push(`diario:${fase}`);
  };
  const feito = await cena.materiais.promover('Física Nova');
  conferirPromocaoDePe(cena, feito);
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: `diário da promoção ${'a'.repeat(32)} não avançou: diário travado`},
  ]);
});

test('logs 1.5.3 promoção: diário que não é removido depois do commit grava free/info (free-promotion-host.cjs:147)', async () => {
  const cena = montarD2D3();
  await cena.materiais.salvarMaterial({title: 'Aula', markdown: MD_AULA});
  cena.deps.concluirDiario = async () => { throw new Error('arquivo preso'); };
  const feito = await cena.materiais.promover('Física Nova');
  conferirPromocaoDePe(cena, feito);
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: `diário da promoção ${'a'.repeat(32)} não foi removido: arquivo preso`},
  ]);
});

test('logs 1.5.3 promoção: rollback que falha ao restaurar o diário grava free/info (free-promotion-host.cjs:150)', async () => {
  const cena = montarD2D3({
    sobrescreverDeps: {
      commitPromocao: async () => { throw new Error('rename falhou'); },
      restaurarDiario: async () => { throw new Error('backup sumiu'); },
    },
  });
  await cena.materiais.salvarMaterial({title: 'Aula', markdown: MD_AULA});
  await assert.rejects(cena.materiais.promover('Física Nova'), /rename falhou/);
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: 'rollback da promoção falhou: backup sumiu'},
  ]);
});

test('logs 1.5.3 promoção: rollbackJournal engole falha do store sem logar e preserva o diário (free-promotion.cjs:236-244)', async () => {
  const cena = montarD2D3({
    sobrescreverDeps: {
      commitPromocao: async () => { throw new Error('rename falhou'); },
      desfazerPromocaoDisco: async () => { throw new Error('disco travou'); },
    },
  });
  await cena.materiais.salvarMaterial({title: 'Aula', markdown: MD_AULA});
  await assert.rejects(cena.materiais.promover('Física Nova'), /rename falhou/);
  assert.equal(cena.disco.diarios.size, 1, 'o diário fica para a recuperação do boot');
  assert.equal(cena.sessoes.buscar('s1').promotion.status, 'committing', 'o recibo não é apagado quando o store recusa');
  assert.deepEqual(cena.disco.logs, [], 'a 1.5.3 não loga nada nesse ramo do host');
});

test('logs 1.5.3 promoção: restauração que falha aborta o rollback sem apagar disco nem diário (free-promotion-host.cjs:149-152)', async () => {
  let desfezDisco = 0;
  let concluiuDiario = 0;
  const cena = montarD2D3({
    sobrescreverDeps: {
      commitPromocao: async () => { throw new Error('rename falhou'); },
      restaurarDiario: async () => { throw new Error('backup sumiu'); },
      desfazerPromocaoDisco: async () => { desfezDisco += 1; throw new Error('disco travou'); },
      concluirDiario: async () => { concluiuDiario += 1; },
    },
  });
  await cena.materiais.salvarMaterial({title: 'Aula', markdown: MD_AULA});
  await assert.rejects(cena.materiais.promover('Física Nova'), /rename falhou/);
  assert.equal(desfezDisco, 0, 'restaurar que falha interrompe o rollbackJournal');
  assert.equal(concluiuDiario, 0, 'o diário não é concluído quando a restauração falha');
  assert.equal(cena.disco.diarios.size, 1);
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: 'rollback da promoção falhou: backup sumiu'},
  ]);
});

test('logs 1.5.3 promoção: promoção bem-sucedida não grava linhas de falha do diário', async () => {
  const cena = montarD2D3();
  await cena.materiais.salvarMaterial({title: 'Aula', markdown: MD_AULA});
  await cena.materiais.promover('Física Nova');
  assert.deepEqual(cena.disco.logs, []);
});

test('logs 1.5.3 boot: recuperação de diário em applying grava free/info desfeita e action', async () => {
  const cena = montarD2D3();
  await cena.materiais.salvarMaterial({title: 'Aula', markdown: MD_AULA});
  const plano = await cena.deps.prepararPromocao({
    parentDir: '/pai-escolhido', nomePastaBase: 'Física Nova', token: 'b'.repeat(32),
    materiais: cena.sessoes.ativo().materials.map((m) => ({name: m.name, path: m.path, bytes: m.bytes, sha256: m.sha256})),
  });
  cena.sessoes.gravarRegistro(cena.sessoes.ativo(), {promotion: plano});
  await cena.sessoes.persistir();
  await cena.deps.abrirDiario({
    token: 'b'.repeat(32),
    arquivos: [{rotulo: 'config'}, {rotulo: 'desk'}],
    registro: {courseId: 'curso-novo-1', plano, sessaoId: 's1'},
  });
  await cena.deps.marcarDiario('b'.repeat(32), 'applying');
  assert.equal(await cena.materiais.recuperarPromocoes(), 1);
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: `promoção ${'b'.repeat(32)} desfeita (s1)`},
    {area: 'free', level: 'info', msg: JSON.stringify({token: 'b'.repeat(32), sessionId: 's1', action: 'rolled-back'})},
  ]);
});

test('logs 1.5.3 boot: recuperação em committing sem plano no registro desfaz e grava free/info', async () => {
  const cena = montarD2D3();
  await cena.materiais.salvarMaterial({title: 'Aula', markdown: MD_AULA});
  await cena.deps.abrirDiario({
    token: 'd'.repeat(32),
    arquivos: [{rotulo: 'config'}, {rotulo: 'desk'}],
    registro: {courseId: 'curso-novo-1', plano: {folderPath: '/pai/Física Nova', stagingPath: '/pai/.mesa-free-staging-x', materials: []}, sessaoId: 's1'},
  });
  await cena.deps.marcarDiario('d'.repeat(32), 'committing');
  assert.equal(await cena.materiais.recuperarPromocoes(), 1);
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: `promoção ${'d'.repeat(32)} desfeita (s1)`},
    {area: 'free', level: 'info', msg: JSON.stringify({token: 'd'.repeat(32), sessionId: 's1', action: 'rolled-back'})},
  ]);
});

test('logs 1.5.3 boot: recuperação em committing concluída com sucesso não grava linha free', async () => {
  const cena = montarD2D3();
  await cena.materiais.salvarMaterial({title: 'Aula', markdown: MD_AULA});
  const plano = await cena.deps.prepararPromocao({
    parentDir: '/pai-escolhido', nomePastaBase: 'Física Nova', token: 'e'.repeat(32),
    materiais: cena.sessoes.ativo().materials.map((m) => ({name: m.name, path: m.path, bytes: m.bytes, sha256: m.sha256})),
  });
  cena.sessoes.gravarRegistro(cena.sessoes.buscar('s1'), {promotion: {...plano, status: 'committing'}});
  await cena.sessoes.persistir();
  await cena.deps.abrirDiario({
    token: 'e'.repeat(32),
    arquivos: [{rotulo: 'config'}, {rotulo: 'desk'}],
    registro: {
      courseId: 'curso-novo-1', courseName: 'Física Nova', courseState: {},
      plano, sessaoId: 's1', nativePath: 'tutor/ses_local_s1',
    },
  });
  await cena.deps.marcarDiario('e'.repeat(32), 'committing');
  assert.equal(await cena.materiais.recuperarPromocoes(), 1);
  assert.deepEqual(cena.disco.logs, []);
});

test('logs 1.5.3 boot: conclusão recusada pelo store loga :334, desfaz o diário e loga rolled-back (free-promotion.cjs:333-341)', async () => {
  const token = 'f'.repeat(32);
  const cena = montarD2D3({
    sobrescreverDeps: {
      commitPromocao: async () => { throw new Error('store recusou'); },
    },
  });
  await cena.materiais.salvarMaterial({title: 'Aula', markdown: MD_AULA});
  const plano = await cena.deps.prepararPromocao({
    parentDir: '/pai-escolhido', nomePastaBase: 'Física Nova', token,
    materiais: cena.sessoes.ativo().materials.map((m) => ({name: m.name, path: m.path, bytes: m.bytes, sha256: m.sha256})),
  });
  const registro = cena.sessoes.buscar('s1');
  cena.sessoes.gravarRegistro(registro, {promotion: {...plano, status: 'committing'}}, registro.rev);
  await cena.sessoes.persistir();
  await cena.deps.abrirDiario({
    token,
    arquivos: [{rotulo: 'config'}, {rotulo: 'desk'}],
    registro: {
      courseId: 'curso-novo-1', courseName: 'Física Nova', courseState: {},
      plano, sessaoId: 's1', nativePath: 'tutor/ses_local_s1',
    },
  });
  await cena.deps.marcarDiario(token, 'committing');
  /* O diário foi aberto antes de aplicar; se o commit recusar, os backups voltam. */
  cena.disco.config = {...cena.disco.config, courses: [...cena.disco.config.courses, {id: 'curso-novo-1', name: 'Física Nova', path: plano.folderPath}]};
  cena.disco.desk = {...cena.disco.desk, courseId: 'curso-novo-1'};
  assert.equal(await cena.materiais.recuperarPromocoes(), 1);
  assert.equal(cena.disco.diarios.has(token), false, 'o diário é desfeito e removido');
  assert.deepEqual(cena.disco.config.courses.map((curso) => curso.id), ['curso-existente'], 'a config volta ao backup');
  assert.equal(cena.disco.desk.courseId, 'mesa-free', 'o desk volta ao backup');
  assert.equal(cena.sessoes.buscar('s1').promotion, null);
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: `conclusão do diário ${token} recusada pelo store: store recusou`},
    {area: 'free', level: 'info', msg: `promoção ${token} desfeita (s1)`},
    {area: 'free', level: 'info', msg: JSON.stringify({token, sessionId: 's1', action: 'rolled-back'})},
  ]);
});

test('logs 1.5.3 boot: destino do aluno antes do rename grava a chave crua err.freews.destAppeared (free-workspace-promotion.cjs:167; free-promotion.cjs:334)', async () => {
  const token = '9'.repeat(32);
  const cena = montarD2D3();
  const plano = await planoNoPalco(cena, token);
  cena.sessoes.gravarRegistro(cena.sessoes.buscar('s1'), {promotion: plano});
  await cena.sessoes.persistir();
  cena.disco.pastas.set(plano.folderPath, ['do aluno']);
  await cena.deps.abrirDiario({
    token, arquivos: arquivosDiarios(),
    registro: {
      courseId: 'curso-novo-1', courseName: 'Física Nova', courseState: {},
      plano, sessaoId: 's1', nativePath: 'tutor/ses_local_s1',
    },
  });
  await cena.deps.marcarDiario(token, 'committing');
  assert.equal(await cena.materiais.recuperarPromocoes(), 1);
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: `conclusão do diário ${token} recusada pelo store: \uE000err.freews.destAppeared`},
    {area: 'free', level: 'info', msg: `promoção ${token} desfeita (s1)`},
    {area: 'free', level: 'info', msg: JSON.stringify({token, sessionId: 's1', action: 'rolled-back'})},
  ]);
  assert.deepEqual(cena.disco.pastas.get(plano.folderPath), ['do aluno'], 'a pasta do aluno fica intacta');
  assert.equal(cena.sessoes.buscar('s1').promotion, null);
  const catalogs = {
    'pt-BR': JSON.parse(readFileSync(new URL('../casca-real/src/locales/pt-BR.json', import.meta.url), 'utf8')),
    en: JSON.parse(readFileSync(new URL('../casca-real/src/locales/en.json', import.meta.url), 'utf8')),
  };
  const tela = createI18n({catalogs, language: 'pt-BR'});
  const mensagem = '\uE000err.freews.destAppeared';
  assert.equal(tela.text(mensagem), 'a pasta de destino apareceu durante a operação; nada foi sobrescrito');
  tela.setLanguage('en');
  assert.equal(tela.text(mensagem), 'the destination folder appeared during the operation; nothing was overwritten');
});

test('logs 1.5.3 boot: falha na recuperação do diário grava :348, segue e loga a ação failed (free-promotion.cjs:347-350)', async () => {
  const token = '1'.repeat(32);
  const cena = montarD2D3({
    sobrescreverDeps: {
      lerDesk: () => { throw new Error('desk travado'); },
    },
  });
  await cena.materiais.salvarMaterial({title: 'Aula', markdown: MD_AULA});
  const plano = await cena.deps.prepararPromocao({
    parentDir: '/pai-escolhido', nomePastaBase: 'Física Nova', token,
    materiais: cena.sessoes.ativo().materials.map((m) => ({name: m.name, path: m.path, bytes: m.bytes, sha256: m.sha256})),
  });
  const registro = cena.sessoes.buscar('s1');
  cena.sessoes.gravarRegistro(registro, {promotion: {...plano, status: 'committing'}}, registro.rev);
  await cena.sessoes.persistir();
  await cena.deps.abrirDiario({
    token,
    arquivos: [{rotulo: 'config'}, {rotulo: 'desk'}],
    registro: {
      courseId: 'curso-novo-1', courseName: 'Física Nova', courseState: {},
      courseEntry: {id: 'curso-novo-1', name: 'Física Nova', path: plano.folderPath},
      configFile: 'config', deskFile: 'desk', activeCourseId: 'curso-novo-1',
      plano, sessaoId: 's1', nativePath: 'tutor/ses_local_s1',
    },
  });
  await cena.deps.marcarDiario(token, 'committing');
  assert.equal(await cena.materiais.recuperarPromocoes(), 0);
  assert.equal(cena.disco.diarios.has(token), true, 'o diário da falha fica para o próximo boot');
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: `recuperação do diário ${token} falhou: desk travado`},
    {area: 'free', level: 'info', msg: JSON.stringify({token, sessionId: 's1', action: 'failed', error: 'desk travado'})},
  ]);
});

/** Plano sintético com palco no disco falso (materiais vazios basta para a orquestração). */
async function planoNoPalco(cena, token, nome = 'Física Nova') {
  return await cena.deps.prepararPromocao({
    parentDir: '/pai-escolhido', nomePastaBase: nome, token, materiais: [],
  });
}

function arquivosDiarios() {
  return [{rotulo: 'config'}, {rotulo: 'desk'}];
}

test('recuperação: diário inválido é logado e preservado, e o próximo válido é recuperado na ordem (free-promotion.cjs:305-313)', async () => {
  const invalido = '0'.repeat(32);
  const token = 'b'.repeat(32);
  const cena = montarD2D3();
  const plano = await planoNoPalco(cena, token);
  cena.sessoes.gravarRegistro(cena.sessoes.buscar('s1'), {promotion: plano});
  await cena.deps.abrirDiario({token, arquivos: arquivosDiarios(), registro: {courseId: 'curso-novo-1', plano, sessaoId: 's1'}});
  await cena.deps.marcarDiario(token, 'applying');
  const listarBase = cena.deps.listarDiarios;
  cena.deps.listarDiarios = async () => [
    {token: invalido, invalido: true},
    ...(await listarBase()),
  ];
  assert.equal(await cena.materiais.recuperarPromocoes(), 1);
  assert.deepEqual(cena.disco.concluidos, [token], 'o inválido fica preservado; o válido é o único concluído');
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: `diário ${invalido} inválido; preservado`},
    {area: 'free', level: 'info', msg: `promoção ${token} desfeita (s1)`},
    {area: 'free', level: 'info', msg: JSON.stringify({token, sessionId: 's1', action: 'rolled-back'})},
  ]);
});

test('recuperação: falha em um diário grava :348 e segue para o próximo, com ações na ordem da 1.5.3 (free-promotion.cjs:347-350)', async () => {
  const tokenA = 'a'.repeat(32);
  const tokenB = 'b'.repeat(32);
  const cena = montarD2D3({registros: {s1: registroBruto('s1'), s2: registroBruto('s2')}});
  const planoA = await planoNoPalco(cena, tokenA);
  const planoB = await planoNoPalco(cena, tokenB);
  cena.sessoes.gravarRegistro(cena.sessoes.buscar('s1'), {promotion: planoA});
  cena.sessoes.gravarRegistro(cena.sessoes.buscar('s2'), {promotion: planoB});
  await cena.deps.abrirDiario({token: tokenA, arquivos: arquivosDiarios(), registro: {courseId: 'curso-novo-1', plano: planoA, sessaoId: 's1'}});
  await cena.deps.marcarDiario(tokenA, 'applying');
  await cena.deps.abrirDiario({token: tokenB, arquivos: arquivosDiarios(), registro: {courseId: 'curso-novo-1', plano: planoB, sessaoId: 's2'}});
  await cena.deps.marcarDiario(tokenB, 'applying');
  const restaurarBase = cena.deps.restaurarDiario;
  cena.deps.restaurarDiario = async (token) => {
    if (token === tokenA) throw new Error('backup sumiu');
    return await restaurarBase(token);
  };
  assert.equal(await cena.materiais.recuperarPromocoes(), 1);
  assert.equal(cena.disco.diarios.has(tokenA), true, 'o diário que falhou fica preservado');
  assert.equal(cena.disco.diarios.has(tokenB), false, 'o diário seguinte é recuperado');
  assert.equal(cena.sessoes.buscar('s2').promotion, null);
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: `recuperação do diário ${tokenA} falhou: backup sumiu`},
    {area: 'free', level: 'info', msg: `promoção ${tokenB} desfeita (s2)`},
    {area: 'free', level: 'info', msg: JSON.stringify({token: tokenA, sessionId: 's1', action: 'failed', error: 'backup sumiu'})},
    {area: 'free', level: 'info', msg: JSON.stringify({token: tokenB, sessionId: 's2', action: 'rolled-back'})},
  ]);
});

test('recuperação: plano já promoted com a pasta presente não comita de novo e conclui o diário (free-promotion.cjs:321-323)', async () => {
  const token = 'c'.repeat(32);
  const cena = montarD2D3({
    sobrescreverDeps: {
      commitPromocao: async () => { throw new Error('não podia comitar de novo'); },
    },
  });
  const plano = await planoNoPalco(cena, token);
  const promovido = {...plano, status: 'promoted', stagingPath: '', courseId: 'curso-novo-1', courseName: 'Física Nova', at: '2026-01-01T12:00:00.000Z'};
  const registro = cena.sessoes.buscar('s1');
  cena.sessoes.gravarRegistro(registro, {promotion: promovido}, registro.rev);
  await cena.sessoes.persistir();
  cena.disco.palcos.delete(plano.stagingPath);
  cena.disco.pastas.set(plano.folderPath, []);
  await cena.deps.abrirDiario({
    token, arquivos: arquivosDiarios(),
    registro: {
      courseId: 'curso-novo-1', courseName: 'Física Nova', courseState: {}, plano,
      sessaoId: 's1', nativePath: 'tutor/ses_local_s1',
      courseEntry: {id: 'curso-novo-1', name: 'Física Nova', path: plano.folderPath},
      configFile: 'config', deskFile: 'desk',
      activeCourseId: 'curso-novo-1', activeSession: 'tutor/ses_local_s1',
    },
  });
  await cena.deps.marcarDiario(token, 'committing');
  assert.equal(await cena.materiais.recuperarPromocoes(), 1);
  assert.equal(cena.disco.commitChamadas, 0, 'já promovido com pasta presente não passa pelo store');
  assert.equal(cena.disco.diarios.has(token), false);
  assert.equal(cena.disco.pastas.has(plano.folderPath), true, 'a pasta promovida fica intacta');
  assert.equal(cena.sessoes.buscar('s1').promotion.status, 'promoted');
  assert.deepEqual(cena.disco.config.courses.map((curso) => curso.id), ['curso-existente', 'curso-novo-1']);
  assert.equal(cena.disco.desk.courseId, 'curso-novo-1');
  assert.deepEqual(cena.disco.logs, [], 'conclusão não grava linha free');
});

test('recuperação: rollback do store que falha loga incomplete, mantém o diário e a ação rollback-failed (free-promotion.cjs:239-244)', async () => {
  const token = 'd'.repeat(32);
  const cena = montarD2D3({
    sobrescreverDeps: {
      desfazerPromocaoDisco: async () => { throw new Error('store recusou'); },
    },
  });
  const plano = await planoNoPalco(cena, token);
  cena.sessoes.gravarRegistro(cena.sessoes.buscar('s1'), {promotion: plano});
  await cena.deps.abrirDiario({token, arquivos: arquivosDiarios(), registro: {courseId: 'curso-novo-1', plano, sessaoId: 's1'}});
  await cena.deps.marcarDiario(token, 'applying');
  cena.disco.config = {...cena.disco.config, courses: [...cena.disco.config.courses, {id: 'curso-novo-1', name: 'Física Nova', path: plano.folderPath}]};
  cena.disco.desk = {...cena.disco.desk, courseId: 'curso-novo-1'};
  assert.equal(await cena.materiais.recuperarPromocoes(), 0);
  assert.equal(cena.disco.diarios.has(token), true, 'diário fica para tentativa humana');
  assert.deepEqual(cena.disco.config.courses.map((curso) => curso.id), ['curso-existente'], 'arquivos do host voltam mesmo com store recusando');
  assert.equal(cena.disco.desk.courseId, 'mesa-free');
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: `rollback do diário ${token} incompleto (store): store recusou`},
    {area: 'free', level: 'info', msg: JSON.stringify({token, sessionId: 's1', action: 'rollback-failed'})},
  ]);
});

test('boot: sessão sem nativePath ganha caminho nativo; falha grava free/info e segue (free-boot-recovery.cjs:26)', async () => {
  const cena = montarD2D3({patchRegistro: {nativePath: ''}});
  assert.equal(await cena.materiais.recuperarPromocoes(), 0);
  assert.equal(cena.sessoes.buscar('s1').nativePath, 'free-session:s1');
  assert.equal(cena.ultimoBruto()?.workspaces?.s1?.nativePath, 'free-session:s1');
  assert.deepEqual(cena.disco.logs, []);

  const falha = montarD2D3({
    patchRegistro: {nativePath: ''},
    sobrescreverDepsSessoes: {novoCaminhoNativo: async () => { throw new Error('sem caminho'); }},
  });
  assert.equal(await falha.materiais.recuperarPromocoes(), 0);
  assert.equal(falha.sessoes.buscar('s1').nativePath, '');
  assert.deepEqual(falha.disco.logs, [
    {area: 'free', level: 'info', msg: 'caminho nativo da sessão Livre não gravado: sem caminho'},
  ]);
});

test('boot: staging órfão em prepared é removido; falha preserva e loga (free-boot-recovery.cjs:29-31)', async () => {
  const token = 'e'.repeat(32);
  const cena = montarD2D3();
  const plano = await planoNoPalco(cena, token);
  cena.sessoes.gravarRegistro(cena.sessoes.buscar('s1'), {promotion: plano});
  assert.equal(await cena.materiais.recuperarPromocoes(), 0);
  assert.equal(cena.disco.palcos.has(plano.stagingPath), false);
  assert.equal(cena.sessoes.buscar('s1').promotion, null);
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: 'staging órfão removido: s1'},
  ]);

  const falha = montarD2D3({
    sobrescreverDeps: {desfazerPromocaoDisco: async () => { throw new Error('palco estranho'); }},
  });
  const planoF = await planoNoPalco(falha, token);
  falha.sessoes.gravarRegistro(falha.sessoes.buscar('s1'), {promotion: planoF});
  assert.equal(await falha.materiais.recuperarPromocoes(), 0);
  assert.equal(falha.disco.palcos.has(planoF.stagingPath), true);
  assert.equal(falha.sessoes.buscar('s1').promotion.status, 'prepared');
  assert.deepEqual(falha.disco.logs, [
    {area: 'free', level: 'info', msg: 'staging órfão preservado: palco estranho'},
  ]);
});

test('boot: promoção committing sem diário é recuperada; sem matéria conhecida desfaz; conflito preserva (free-boot-recovery.cjs:33-39)', async () => {
  const token = '2'.repeat(32);
  const cena = montarD2D3();
  const plano = await planoNoPalco(cena, token);
  const promocao = {...plano, status: 'committing', courseId: 'curso-novo-1', courseName: 'Física Nova'};
  cena.sessoes.gravarRegistro(cena.sessoes.buscar('s1'), {promotion: promocao});
  cena.disco.pastas.set(plano.folderPath, []);
  cena.disco.palcos.delete(plano.stagingPath);
  cena.disco.config = {...cena.disco.config, courses: [...cena.disco.config.courses, {id: 'curso-novo-1', name: 'Física Nova', path: plano.folderPath}]};
  // Sem courseId no plano do registro, como o port grava hoje; a matéria conhecida vem do config.
  assert.equal(await cena.materiais.recuperarPromocoes(), 0);
  assert.equal(cena.sessoes.buscar('s1').promotion.status, 'promoted');
  assert.equal(cena.sessoes.buscar('s1').promotion.courseId, 'curso-novo-1');
  assert.equal(cena.disco.pastas.has(plano.folderPath), true);
  assert.deepEqual(cena.disco.logs, []);

  const desconhecido = montarD2D3();
  const planoD = await planoNoPalco(desconhecido, token);
  const promocaoD = {...planoD, status: 'committing', courseId: 'curso-orfao'};
  desconhecido.sessoes.gravarRegistro(desconhecido.sessoes.buscar('s1'), {promotion: promocaoD});
  desconhecido.disco.pastas.set(planoD.folderPath, []);
  desconhecido.disco.palcos.delete(planoD.stagingPath);
  assert.equal(await desconhecido.materiais.recuperarPromocoes(), 0);
  assert.equal(desconhecido.sessoes.buscar('s1').promotion, null);
  assert.equal(desconhecido.disco.pastas.has(planoD.folderPath), false);
  assert.deepEqual(desconhecido.disco.logs, [
    {area: 'free', level: 'info', msg: 'promoção sem diário desfeita: s1'},
  ]);

  const conflito = montarD2D3();
  const planoC = await planoNoPalco(conflito, token);
  conflito.sessoes.gravarRegistro(conflito.sessoes.buscar('s1'), {promotion: {...planoC, status: 'committing'}});
  conflito.disco.pastas.set(planoC.folderPath, []);
  assert.equal(await conflito.materiais.recuperarPromocoes(), 0);
  assert.equal(conflito.sessoes.buscar('s1').promotion.status, 'committing');
  assert.equal(conflito.disco.pastas.has(planoC.folderPath), true);
  assert.equal(conflito.disco.palcos.has(planoC.stagingPath), true);
  assert.deepEqual(conflito.disco.logs, [
    {area: 'free', level: 'info', msg: 'promoção em conflito preservada: s1'},
  ]);
});

test('boot: sessão com diário aberto pendente não é tocada pela varredura de workspaces (free-boot-recovery.cjs:28)', async () => {
  const token = '3'.repeat(32);
  const cena = montarD2D3();
  const plano = await planoNoPalco(cena, token);
  cena.sessoes.gravarRegistro(cena.sessoes.buscar('s1'), {promotion: plano});
  await cena.deps.abrirDiario({token, arquivos: arquivosDiarios(), registro: {courseId: 'curso-novo-1', plano, sessaoId: 's1'}});
  await cena.deps.marcarDiario(token, 'applying');
  cena.deps.restaurarDiario = async () => { throw new Error('backup preso'); };
  assert.equal(await cena.materiais.recuperarPromocoes(), 0);
  assert.equal(cena.disco.palcos.has(plano.stagingPath), true, 'o staging da sessão com diário aberto fica intocado');
  assert.equal(cena.sessoes.buscar('s1').promotion.status, 'prepared');
  assert.equal(cena.disco.diarios.has(token), true);
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: `recuperação do diário ${token} falhou: backup preso`},
    {area: 'free', level: 'info', msg: JSON.stringify({token, sessionId: 's1', action: 'failed', error: 'backup preso'})},
  ]);
});

test('boot: erro na recuperação de committing sem diário desfaz o store e loga recuperação <id>: <erro> (free-boot-recovery.cjs:39)', async () => {
  const token = '4'.repeat(32);
  let recusarGravacao = false;
  const cena = montarD2D3({sobrescreverDepsSessoes: {gravarEstado: async () => {
    if (!recusarGravacao) return;
    recusarGravacao = false;
    throw new Error('registro travado');
  }}});
  const plano = await planoNoPalco(cena, token);
  const prestes = {...plano, status: 'committing', courseId: 'curso-novo-1', courseName: 'Física Nova'};
  cena.sessoes.gravarRegistro(cena.sessoes.buscar('s1'), {promotion: prestes});
  recusarGravacao = true;
  assert.equal(await cena.materiais.recuperarPromocoes(), 0);
  assert.equal(cena.sessoes.buscar('s1').promotion, null, 'o rollback do catch desfaz o plano');
  assert.equal(cena.disco.pastas.has(plano.folderPath), false);
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: 'recuperação s1: registro travado'},
  ]);
});

/** Diário em `committing` com o registro no estado pedido. @param {any} cena @param {string} token @param {any} patchPlano */
async function diarioEmCommitting(cena, token, patchPlano) {
  const plano = await planoNoPalco(cena, token);
  cena.sessoes.gravarRegistro(cena.sessoes.buscar('s1'), {promotion: {...plano, ...patchPlano}});
  await cena.deps.abrirDiario({
    token, arquivos: arquivosDiarios(),
    registro: {courseId: 'curso-novo-1', courseName: 'Física Nova', courseState: {}, plano, sessaoId: 's1', nativePath: 'tutor/ses_local_s1'},
  });
  await cena.deps.marcarDiario(token, 'committing');
  return plano;
}

test('recuperação: erro ao ler a pasta não vira ausência nem solta a promoção', async () => {
  const negado = async () => { throw new Error('permissão negada'); };
  const cena = montarD2D3({sobrescreverDeps: {lerAlvoPromocao: negado, desfazerPromocaoDisco: negado}});
  const token = '5'.repeat(32);
  await diarioEmCommitting(cena, token, {status: 'committing'});
  assert.equal(await cena.materiais.recuperarPromocoes(), 0);
  assert.equal(cena.sessoes.buscar('s1').promotion.status, 'committing', 'o vínculo com a pasta continua');
  assert.equal(cena.disco.diarios.has(token), true);
  assert.deepEqual(cena.disco.logs.map(({msg}) => msg), [
    `conclusão do diário ${token} recusada pelo store: permissão negada`,
    `rollback do diário ${token} incompleto (store): permissão negada`,
    JSON.stringify({token, sessionId: 's1', action: 'rollback-failed'}),
  ]);
});

test('recuperação: estado restaurado que não relê mantém o diário para o próximo boot', async () => {
  const cena = montarD2D3({sobrescreverDeps: {recarregarEstadoRestaurado: async () => { throw new Error('releitura falhou'); }}});
  const token = '6'.repeat(32);
  const plano = await diarioEmCommitting(cena, token, {});
  await cena.deps.marcarDiario(token, 'applying');
  assert.equal(await cena.materiais.recuperarPromocoes(), 0);
  assert.equal(cena.disco.diarios.has(token), true);
  assert.equal(cena.disco.palcos.has(plano.stagingPath), true);
  assert.equal(cena.disco.logs[0].msg, `recuperação do diário ${token} falhou: releitura falhou`);
});

test('recuperação: adoção que falha depois de concluir não vira falha do diário', async () => {
  const cena = montarD2D3({sobrescreverDeps: {adotarPromocao: async () => { throw new Error('estado preso'); }}});
  const token = '7'.repeat(32);
  await diarioEmCommitting(cena, token, {status: 'committing'});
  assert.equal(await cena.materiais.recuperarPromocoes(), 1);
  assert.equal(cena.disco.diarios.has(token), false);
  assert.equal(cena.sessoes.buscar('s1').promotion.status, 'promoted');
  assert.deepEqual(cena.disco.logs, [], 'a 1.5.3 não tem linha para isso');
});

test('store: matéria de outra sessão recusa antes de gravar (assertCourseOwnership)', async () => {
  const cena = montarD2D3({registros: {s1: registroBruto('s1'), s2: registroBruto('s2', {promotion: {
    status: 'promoted', token: '9'.repeat(32), folderName: 'Outra', folderPath: '/pai/Outra', parentDir: '/pai',
    stagingPath: '', materials: [], at: '2026-01-01T12:00:00.000Z', courseId: 'curso-novo-1', courseName: 'Outra',
  }})}});
  const token = '8'.repeat(32);
  const plano = await planoNoPalco(cena, token);
  cena.sessoes.gravarRegistro(cena.sessoes.buscar('s1'), {promotion: plano});
  const store = criarPromocaoStoreLivre(cena.sessoes, cena.deps);
  await assert.rejects(store.commitPromocaoStore('s1', {token, courseId: 'curso-novo-1'}), (erro) => erro.code === 'OWNED');
  assert.equal(cena.sessoes.buscar('s1').promotion.status, 'prepared');
  assert.equal(cena.disco.commitChamadas, 0);
});

test('store: recibo que não grava devolve a pasta ao palco e a memória ao disco', async () => {
  let gravacoes = 0;
  const cena = montarD2D3({sobrescreverDepsSessoes: {gravarEstado: async () => {
    gravacoes += 1;
    if (gravacoes === 2) throw new Error('disco cheio');
  }}});
  const token = '8'.repeat(32);
  const plano = await planoNoPalco(cena, token);
  cena.sessoes.gravarRegistro(cena.sessoes.buscar('s1'), {promotion: plano});
  const store = criarPromocaoStoreLivre(cena.sessoes, cena.deps);
  await assert.rejects(store.commitPromocaoStore('s1', {token, courseId: 'curso-novo-1'}), /disco cheio/);
  assert.equal(cena.sessoes.buscar('s1').promotion.status, 'committing');
  assert.equal(cena.disco.palcos.has(plano.stagingPath), true);
  assert.equal(cena.disco.pastas.has(plano.folderPath), false);
});

test('D3: pasta que aparece durante a promoção fica intacta e nada é sobrescrito', async () => {
  const cena = montarD2D3();
  const marcar = cena.deps.marcarDiario;
  cena.deps.marcarDiario = async (token, fase) => {
    if (fase === 'committing') cena.disco.pastas.set('/pai-escolhido/Física-Nova', ['do aluno']);
    await marcar(token, fase);
  };
  /** @type {any} */
  let erro = null;
  await assert.rejects(cena.materiais.promover('Física Nova'), (capturado) => {
    erro = capturado;
    return capturado.code === 'COLLISION';
  });
  assert.equal(erro.message, '\uE000err.freews.destAppeared', 'mensagem-cabo fiel (free-workspace-promotion.cjs:167)');
  assert.deepEqual(cena.disco.pastas.get('/pai-escolhido/Física-Nova'), ['do aluno']);
  assert.equal(cena.disco.palcos.size, 0);
  assert.equal(cena.disco.diarios.size, 0);
  assert.equal(cena.sessoes.buscar('s1').promotion, null);
  assert.equal(cena.disco.desk.courseId, 'mesa-free');
});

test('D3: diário que não abre desfaz o palco e o plano (free-promotion-host.cjs:149-151)', async () => {
  const cena = montarD2D3({sobrescreverDeps: {abrirDiario: async () => { throw new Error('sem espaço'); }}});
  await assert.rejects(cena.materiais.promover('Física Nova'), /sem espaço/);
  assert.equal(cena.disco.palcos.size, 0);
  assert.equal(cena.sessoes.buscar('s1').promotion, null);
  assert.deepEqual(cena.disco.logs, []);
});

test('D3: rollback que limpa promotion esquece o plano host pelo token do host', async () => {
  const cena = montarD2D3({sobrescreverDeps: {abrirDiario: async () => { throw new Error('sem espaço'); }}});
  await cena.materiais.salvarMaterial({title: 'Aula', markdown: MD_AULA});
  await assert.rejects(cena.materiais.promover('Física Nova'), /sem espaço/);
  const token = 'a'.repeat(32);
  assert.deepEqual(cena.disco.esquecidos, [token], 'esquecer chamado com o token gerado pelo host');
  assert.equal(cena.disco.planos.has(token), false, 'plano host removido ao limpar promotion');
  assert.equal(cena.disco.palcos.size, 0);
  assert.equal(cena.sessoes.buscar('s1').promotion, null);
});

test('F6b boot: plano host órfão prepared com palco é desfeito e esquecido; sem palco é limpo', async () => {
  const tokenComPalco = 'a1'.repeat(12);
  const tokenSemPalco = 'b2'.repeat(12);
  const cena = montarD2D3();
  const planoComPalco = await planoNoPalco(cena, tokenComPalco, 'ComPalco');
  const planoSemPalco = await planoNoPalco(cena, tokenSemPalco, 'SemPalco');
  cena.disco.palcos.delete(planoSemPalco.stagingPath);
  assert.equal(await cena.materiais.recuperarPromocoes(), 0);
  assert.equal(cena.disco.palcos.has(planoComPalco.stagingPath), false);
  assert.equal(cena.disco.planos.size, 0);
  assert.deepEqual(cena.disco.esquecidos, [tokenComPalco, tokenSemPalco]);
  assert.equal(cena.disco.ordem.filter((passo) => passo === 'desfazer').length, 1);
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: `plano de promoção órfão ${tokenComPalco} desfeito`},
    {area: 'free', level: 'info', msg: `plano de promoção órfão ${tokenSemPalco} limpo`},
  ]);
});

test('F6b boot: plano host órfão em conflito ou promoted é preservado e logado', async () => {
  const cena = montarD2D3();
  const tokenPasta = 'c1'.repeat(12);
  const tokenAmbos = 'c2'.repeat(12);
  const tokenCommitting = 'c3'.repeat(12);
  const tokenPromoted = 'c4'.repeat(12);
  const planoPasta = await planoNoPalco(cena, tokenPasta, 'SoPasta');
  cena.disco.palcos.delete(planoPasta.stagingPath);
  cena.disco.pastas.set(planoPasta.folderPath, ['do aluno']);
  const planoAmbos = await planoNoPalco(cena, tokenAmbos, 'Ambos');
  cena.disco.pastas.set(planoAmbos.folderPath, ['do aluno']);
  const planoCommitting = await planoNoPalco(cena, tokenCommitting, 'Committing');
  cena.disco.planos.get(tokenCommitting).status = 'committing';
  cena.disco.palcos.delete(planoCommitting.stagingPath);
  cena.disco.pastas.set(planoCommitting.folderPath, []);
  const planoPromoted = await planoNoPalco(cena, tokenPromoted, 'Promoted');
  cena.disco.planos.get(tokenPromoted).status = 'promoted';
  cena.disco.palcos.delete(planoPromoted.stagingPath);
  cena.disco.pastas.set(planoPromoted.folderPath, []);
  assert.equal(await cena.materiais.recuperarPromocoes(), 0);
  assert.equal(cena.disco.planos.size, 4, 'nenhum plano em conflito é esquecido');
  assert.deepEqual(cena.disco.esquecidos, []);
  assert.equal(cena.disco.ordem.includes('desfazer'), false);
  assert.equal(cena.disco.palcos.has(planoAmbos.stagingPath), true);
  assert.deepEqual(cena.disco.pastas.get(planoPasta.folderPath), ['do aluno']);
  assert.deepEqual(cena.disco.logs, [tokenPasta, tokenAmbos, tokenCommitting, tokenPromoted].map((token) => ({
    area: 'free', level: 'info', msg: `plano de promoção órfão ${token} em conflito; preservado`,
  })));
});

test('F6b boot: plano host órfão inválido é preservado e logado sem tocar disco', async () => {
  const tokenInvalido = 'd1'.repeat(12);
  const tokenMalformado = 'd2'.repeat(12);
  const cena = montarD2D3({
    sobrescreverDeps: {
      listarPlanosPromocao: async () => [
        {token: tokenInvalido, invalido: true},
        {token: tokenMalformado, status: 'prepared'},
      ],
    },
  });
  assert.equal(await cena.materiais.recuperarPromocoes(), 0);
  assert.deepEqual(cena.disco.esquecidos, []);
  assert.equal(cena.disco.ordem.includes('desfazer'), false);
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: `plano de promoção ${tokenInvalido} inválido; preservado`},
    {area: 'free', level: 'info', msg: `plano de promoção ${tokenMalformado} inválido; preservado`},
  ]);
});

test('F6b boot: token referenciado por sessão promovida ou diário inválido não é tocado pela varredura', async () => {
  const tokenSessao = 'e1'.repeat(12);
  const tokenDiario = 'e2'.repeat(12);
  const tokenOrfao = 'e3'.repeat(12);
  const cena = montarD2D3();
  const planoOrfao = await planoNoPalco(cena, tokenOrfao, 'Orfa');
  const planoSessao = await planoNoPalco(cena, tokenSessao, 'Promovida');
  const planoDiario = await planoNoPalco(cena, tokenDiario, 'Diario');
  const registro = cena.sessoes.buscar('s1');
  cena.sessoes.gravarRegistro(registro, {
    promotion: {...planoSessao, status: 'promoted', stagingPath: '', courseId: 'curso-novo-1', courseName: 'Física Nova'},
  }, registro.rev);
  cena.disco.planos.get(tokenSessao).status = 'promoted';
  cena.disco.palcos.delete(planoSessao.stagingPath);
  cena.disco.pastas.set(planoSessao.folderPath, []);
  const listarBase = cena.deps.listarDiarios;
  cena.deps.listarDiarios = async () => [{token: tokenDiario, invalido: true}, ...(await listarBase())];
  assert.equal(await cena.materiais.recuperarPromocoes(), 0);
  assert.equal(cena.disco.planos.has(tokenSessao), true, 'promovida referenciada fica intacta');
  assert.equal(cena.disco.planos.has(tokenDiario), true, 'diário inválido preserva o plano do token');
  assert.equal(cena.disco.planos.has(tokenOrfao), false, 'órfão sem referência é limpo');
  assert.equal(cena.disco.palcos.has(planoOrfao.stagingPath), false);
  assert.equal(cena.disco.palcos.has(planoDiario.stagingPath), true);
  assert.deepEqual(cena.disco.esquecidos, [tokenOrfao]);
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: `diário ${tokenDiario} inválido; preservado`},
    {area: 'free', level: 'info', msg: `plano de promoção órfão ${tokenOrfao} desfeito`},
  ]);
});

test('F6b boot: falha ao desfazer plano órfão preserva plano e palco com log', async () => {
  const token = 'f1'.repeat(12);
  const cena = montarD2D3({
    sobrescreverDeps: {desfazerPromocaoDisco: async () => { throw new Error('palco preso'); }},
  });
  const plano = await planoNoPalco(cena, token);
  assert.equal(await cena.materiais.recuperarPromocoes(), 0);
  assert.equal(cena.disco.planos.has(token), true);
  assert.equal(cena.disco.palcos.has(plano.stagingPath), true);
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: `plano de promoção órfão ${token} preservado: palco preso`},
  ]);
});

test('F6b lifecycle: falha ao gravar o registro da promoção desfaz palco e plano host', async () => {
  let gravacoes = 0;
  const cena = montarD2D3({
    sobrescreverDepsSessoes: {gravarEstado: async () => {
      gravacoes += 1;
      if (gravacoes === 2) throw new Error('disco cheio');
    }},
  });
  await assert.rejects(cena.materiais.promover('Física Nova'), /disco cheio/);
  const token = 'a'.repeat(32);
  assert.equal(cena.sessoes.buscar('s1').promotion, null);
  assert.equal(cena.disco.palcos.size, 0);
  assert.equal(cena.disco.planos.has(token), false);
  assert.deepEqual(cena.disco.esquecidos, [token]);
  assert.deepEqual(cena.disco.logs, []);
});

test('F6b lifecycle: se o palco não sai na falha da gravação, o plano fica para a varredura do boot', async () => {
  let gravacoes = 0;
  const cena = montarD2D3({
    sobrescreverDepsSessoes: {gravarEstado: async () => {
      gravacoes += 1;
      if (gravacoes === 1) throw new Error('disco cheio');
    }},
    sobrescreverDeps: {desfazerPromocaoDisco: async () => { throw new Error('palco preso'); }},
  });
  await assert.rejects(cena.materiais.promover('Física Nova'), /disco cheio/);
  const token = 'a'.repeat(32);
  assert.equal(cena.sessoes.buscar('s1').promotion, null);
  assert.equal(cena.disco.planos.has(token), true, 'plano fica para o boot tentar de novo');
  assert.equal(cena.disco.palcos.size, 1);
  assert.deepEqual(cena.disco.esquecidos, []);
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: 'rollback da promoção falhou: palco preso'},
  ]);
});

test('F6b legado: record prepared sem plano host é reconstruído no boot e desfeito sem tocar destino', async () => {
  const token = 'aa'.repeat(12);
  const cena = montarD2D3();
  const plano = await planoNoPalco(cena, token, 'Legado');
  cena.sessoes.gravarRegistro(cena.sessoes.buscar('s1'), {promotion: plano});
  await cena.sessoes.persistir();
  /* Versão anterior não gravava planos/<token>.json; o legado mora no estado. */
  cena.disco.planos.delete(token);
  cena.disco.legados.set(token, {plano});
  assert.equal(await cena.materiais.recuperarPromocoes(), 0);
  assert.equal(cena.disco.planos.has(token), false, 'plano migrado sai no desfazer');
  assert.equal(cena.disco.legados.has(token), false);
  assert.equal(cena.disco.palcos.has(plano.stagingPath), false);
  assert.equal(cena.sessoes.buscar('s1').promotion, null);
  assert.deepEqual(cena.disco.esquecidos, [token]);
  assert.equal(cena.disco.logs.some(({msg}) => msg.includes('plano de promoção órfão')), false);
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: 'staging órfão removido: s1'},
  ]);
});

test('F6b legado: committing sem plano host retoma commit nas quatro variações de palco/pasta', async () => {
  /** @param {{palco: boolean, pasta: boolean}} alvos */
  async function cenaCommittingLegado(alvos) {
    const token = 'bb'.repeat(12);
    const cena = montarD2D3();
    const plano = await planoNoPalco(cena, token, 'Legado');
    const promocao = {...plano, status: 'committing', courseId: 'curso-novo-1', courseName: 'Física Nova'};
    cena.sessoes.gravarRegistro(cena.sessoes.buscar('s1'), {promotion: promocao});
    await cena.sessoes.persistir();
    if (!alvos.palco) cena.disco.palcos.delete(plano.stagingPath);
    if (alvos.pasta) cena.disco.pastas.set(plano.folderPath, []);
    else cena.disco.pastas.delete(plano.folderPath);
    cena.disco.config = {...cena.disco.config, courses: [...cena.disco.config.courses, {id: 'curso-novo-1', name: 'Física Nova', path: plano.folderPath}]};
    /* Sem plano host: o legado (estado/journal) é a única fonte. */
    cena.disco.planos.delete(token);
    cena.disco.legados.set(token, {plano: promocao});
    return {cena, token, plano, promocao};
  }

  const pastaSo = await cenaCommittingLegado({palco: false, pasta: true});
  assert.equal(await pastaSo.cena.materiais.recuperarPromocoes(), 0);
  assert.equal(pastaSo.cena.disco.commitChamadas, 1, 'pasta presente sem palco é conferida e retomada');
  assert.equal(pastaSo.cena.sessoes.buscar('s1').promotion.status, 'promoted');
  assert.equal(pastaSo.cena.sessoes.buscar('s1').promotion.courseId, 'curso-novo-1');
  assert.equal(pastaSo.cena.disco.pastas.has(pastaSo.plano.folderPath), true);
  assert.equal(pastaSo.cena.disco.planos.has(pastaSo.token), false, 'plano esquecido após o recibo');
  assert.deepEqual(pastaSo.cena.disco.logs, []);
  assert.equal(pastaSo.cena.disco.logs.some(({msg}) => msg.includes('plano de promoção órfão')), false);

  const palcoSo = await cenaCommittingLegado({palco: true, pasta: false});
  assert.equal(await palcoSo.cena.materiais.recuperarPromocoes(), 0);
  assert.equal(palcoSo.cena.disco.commitChamadas, 1, 'palco presente sem pasta é renomeado e conferido');
  assert.equal(palcoSo.cena.sessoes.buscar('s1').promotion.status, 'promoted');
  assert.equal(palcoSo.cena.disco.pastas.has(palcoSo.plano.folderPath), true);
  assert.equal(palcoSo.cena.disco.palcos.has(palcoSo.plano.stagingPath), false);
  assert.deepEqual(palcoSo.cena.disco.logs, []);

  const ambos = await cenaCommittingLegado({palco: true, pasta: true});
  assert.equal(await ambos.cena.materiais.recuperarPromocoes(), 0);
  assert.equal(ambos.cena.disco.commitChamadas, 0, 'palco e pasta coexistentes não comitam');
  assert.equal(ambos.cena.sessoes.buscar('s1').promotion.status, 'committing');
  assert.equal(ambos.cena.disco.planos.has(ambos.token), true, 'plano referenciado pela sessão não é órfão');
  assert.deepEqual(ambos.cena.disco.logs, [
    {area: 'free', level: 'info', msg: 'promoção em conflito preservada: s1'},
  ]);
  assert.equal(ambos.cena.disco.logs.some(({msg}) => msg.includes('plano de promoção órfão')), false);

  const nenhum = await cenaCommittingLegado({palco: false, pasta: false});
  assert.equal(await nenhum.cena.materiais.recuperarPromocoes(), 0);
  assert.equal(nenhum.cena.sessoes.buscar('s1').promotion, null);
  assert.equal(nenhum.cena.disco.planos.has(nenhum.token), false);
  assert.deepEqual(nenhum.cena.disco.logs, [
    {area: 'free', level: 'info', msg: 'promoção sem diário desfeita: s1'},
  ]);
});

test('F6b legado: inválido desfaz só staging guardado, preserva pasta/material do usuário e loga', async () => {
  for (const status of ['prepared', 'committing']) {
    const token = 'cc'.repeat(12);
    const cena = montarD2D3();
    const plano = await planoNoPalco(cena, token, 'Legado Invalido');
    const promocao = {...plano, status, courseId: 'curso-novo-1'};
    cena.sessoes.gravarRegistro(cena.sessoes.buscar('s1'), {promotion: promocao});
    await cena.sessoes.persistir();
    const materialUsuario = '/casca-d2d3/free/s1/materials/Aula.pdf';
    cena.disco.arquivosLoja.set(materialUsuario, Buffer.from(PDF_AULA));
    cena.disco.pastas.set(plano.folderPath, ['do aluno']);
    const fora = `/fora/${'.mesa-free-staging-'}${token}`;
    cena.disco.planos.delete(token);
    /* Legado inválido: caminho de pasta escapa do pai; staging guardado é o do token. */
    cena.disco.legados.set(token, {
      plano: {...promocao, folderPath: `/pai-escolhido/../fora/${plano.folderName}`},
      invalido: true,
    });
    assert.equal(await cena.materiais.recuperarPromocoes(), 0);
    assert.equal(cena.disco.palcos.has(plano.stagingPath), false, 'só o staging guardado sai');
    assert.deepEqual(cena.disco.pastas.get(plano.folderPath), ['do aluno'], 'pasta do usuário preservada');
    assert.deepEqual(cena.disco.arquivosLoja.get(materialUsuario), Buffer.from(PDF_AULA), 'material preservado');
    assert.equal(cena.disco.planos.has(token), false, 'invalido não cria plano');
    assert.equal(cena.sessoes.buscar('s1').promotion, null);
    assert.equal(cena.disco.logs.some(({msg}) => msg.includes('plano de promoção órfão')), false);
    assert.deepEqual(cena.disco.logs, [
      {area: 'free', level: 'info', msg: `promoção legada ${token} inválida; desfazendo só o staging guardado`},
      {area: 'free', level: 'info', msg: `promoção legada ${token} desfeita (s1)`},
    ]);
    void fora;
  }

  /* Staging cujo caminho não é filho guardado do pai não é apagado. */
  const tokenFora = 'dd'.repeat(12);
  const cenaFora = montarD2D3();
  const planoFora = await planoNoPalco(cenaFora, tokenFora, 'Fora');
  const palcoFora = `/fora/.mesa-free-staging-${tokenFora}`;
  cenaFora.disco.palcos.delete(planoFora.stagingPath);
  cenaFora.disco.palcos.set(palcoFora, []);
  cenaFora.sessoes.gravarRegistro(cenaFora.sessoes.buscar('s1'), {promotion: planoFora});
  await cenaFora.sessoes.persistir();
  cenaFora.disco.planos.delete(tokenFora);
  cenaFora.disco.legados.set(tokenFora, {plano: {...planoFora, stagingPath: palcoFora}, invalido: true});
  assert.equal(await cenaFora.materiais.recuperarPromocoes(), 0);
  assert.equal(cenaFora.disco.palcos.has(palcoFora), true, 'palco fora do pai autorizado não é tocado');
  assert.equal(cenaFora.sessoes.buscar('s1').promotion, null);
  assert.equal(cenaFora.disco.logs.some(({msg}) => msg.includes('plano de promoção órfão')), false);
});

test('F6b legado: diário em committing inválido desfaz sem comitar e sem apagar a pasta do usuário', async () => {
  const token = 'ee'.repeat(12);
  const cena = montarD2D3();
  const plano = await planoNoPalco(cena, token, 'DiarioLegado');
  const promocao = {...plano, status: 'committing', courseId: 'curso-novo-1', courseName: 'Física Nova'};
  cena.sessoes.gravarRegistro(cena.sessoes.buscar('s1'), {promotion: promocao});
  await cena.sessoes.persistir();
  await cena.deps.abrirDiario({
    token, arquivos: arquivosDiarios(),
    registro: {courseId: 'curso-novo-1', courseName: 'Física Nova', courseState: {}, plano: promocao, sessaoId: 's1', nativePath: 'tutor/ses_local_s1'},
  });
  await cena.deps.marcarDiario(token, 'committing');
  cena.disco.pastas.set(plano.folderPath, ['do aluno']);
  cena.disco.planos.delete(token);
  cena.disco.legados.set(token, {plano: {...promocao, folderName: '../fora'}, invalido: true});
  assert.equal(await cena.materiais.recuperarPromocoes(), 1);
  assert.equal(cena.disco.commitChamadas, 0, 'legado inválido não comita');
  assert.equal(cena.disco.diarios.has(token), false, 'diário concluído após desfazer');
  assert.deepEqual(cena.disco.pastas.get(plano.folderPath), ['do aluno']);
  assert.equal(cena.disco.palcos.has(plano.stagingPath), false);
  assert.equal(cena.sessoes.buscar('s1').promotion, null);
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: `promoção legada ${token} inválida; desfazendo só o staging guardado`},
    {area: 'free', level: 'info', msg: `promoção ${token} desfeita (s1)`},
    {area: 'free', level: 'info', msg: JSON.stringify({token, sessionId: 's1', action: 'rolled-back'})},
  ]);
});

test('F6b legado: diário com plano só no journal (sem promotion no registro) limpa staging antes de concluir', async () => {
  const token = 'ff'.repeat(12);
  const cena = montarD2D3();
  const plano = await planoNoPalco(cena, token, 'SóJournal');
  /* Sem promotion no registro: a fonte legada é o journal.registro.plano. */
  await cena.deps.abrirDiario({
    token, arquivos: arquivosDiarios(),
    registro: {courseId: 'curso-novo-1', courseName: 'SóJournal', courseState: {}, plano, sessaoId: 's1', nativePath: 'tutor/ses_local_s1'},
  });
  await cena.deps.marcarDiario(token, 'applying');
  cena.disco.planos.delete(token);
  cena.disco.legados.set(token, {plano});
  assert.equal(await cena.materiais.recuperarPromocoes(), 1);
  assert.equal(cena.disco.diarios.has(token), false);
  assert.equal(cena.disco.palcos.has(plano.stagingPath), false, 'staging do plano migrado sai do disco');
  assert.equal(cena.disco.planos.has(token), false, 'concluirDiario remove o plano do token');
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: `promoção ${token} desfeita (s1)`},
    {area: 'free', level: 'info', msg: JSON.stringify({token, sessionId: 's1', action: 'rolled-back'})},
  ]);
});

test('F6b retry legado: segundo boot vê existente e ainda limpa palco antes de concluir o diário', async () => {
  for (const fase of ['applying', 'committing', 'committed']) {
    const token = (fase === 'applying' ? 'ab' : fase === 'committing' ? 'ac' : 'ad').repeat(12);
    const cena = montarD2D3();
    const plano = await planoNoPalco(cena, token, 'Retry');
    /* Plano host já migrado no boot 1 (legado), registro sem promotion. */
    cena.disco.planos.set(token, {...plano, legado: true});
    cena.disco.pastas.set(plano.folderPath, ['do aluno']);
    await cena.deps.abrirDiario({
      token, arquivos: arquivosDiarios(),
      registro: {courseId: 'curso-novo-1', courseName: 'Retry', courseState: {}, plano, sessaoId: 's1', nativePath: 'tutor/ses_local_s1'},
    });
    await cena.deps.marcarDiario(token, fase);
    assert.equal(await cena.materiais.recuperarPromocoes(), 1, fase);
    assert.equal(cena.disco.palcos.has(plano.stagingPath), false, `${fase}: fallback em existente limpa o palco`);
    assert.deepEqual(cena.disco.pastas.get(plano.folderPath), ['do aluno'], `${fase}: pasta preservada`);
    assert.equal(cena.disco.planos.has(token), false, `${fase}: plano esquecido`);
    assert.equal(cena.disco.diarios.has(token), false, `${fase}: diário concluído`);
    assert.equal(cena.disco.ordem.includes('desfazer'), true, `${fase}: chamou desfazer`);
    assert.deepEqual(cena.disco.logs, [
      {area: 'free', level: 'info', msg: `promoção ${token} desfeita (s1)`},
      {area: 'free', level: 'info', msg: JSON.stringify({token, sessionId: 's1', action: 'rolled-back'})},
    ]);
  }
});

test('F6b retry legado: falha no desfazer do boot 1 preserva diário/palco e boot 2 conclui e limpa', async () => {
  const token = 'ae'.repeat(12);
  const cena = montarD2D3();
  const plano = await planoNoPalco(cena, token, 'RetryFalha');
  cena.disco.planos.set(token, {...plano, legado: true});
  await cena.deps.abrirDiario({
    token, arquivos: arquivosDiarios(),
    registro: {courseId: 'curso-novo-1', courseName: 'RetryFalha', courseState: {}, plano, sessaoId: 's1', nativePath: 'tutor/ses_local_s1'},
  });
  await cena.deps.marcarDiario(token, 'applying');
  const desfazerBase = cena.deps.desfazerPromocaoDisco;
  cena.deps.desfazerPromocaoDisco = async () => { throw new Error('palco preso'); };
  assert.equal(await cena.materiais.recuperarPromocoes(), 0, 'boot 1 falha e preserva diário');
  assert.equal(cena.disco.diarios.has(token), true);
  assert.equal(cena.disco.palcos.has(plano.stagingPath), true);
  assert.equal(cena.disco.planos.has(token), true);
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: `rollback do diário ${token} incompleto (store): palco preso`},
    {area: 'free', level: 'info', msg: JSON.stringify({token, sessionId: 's1', action: 'rollback-failed'})},
  ]);
  /* Boot 2: host segue com `existente`; o fallback limpa o palco e conclui. */
  cena.deps.desfazerPromocaoDisco = desfazerBase;
  cena.disco.logs.length = 0;
  assert.equal(await cena.materiais.recuperarPromocoes(), 1);
  assert.equal(cena.disco.palcos.has(plano.stagingPath), false, 'retry em existente limpa o palco');
  assert.equal(cena.disco.planos.has(token), false);
  assert.equal(cena.disco.diarios.has(token), false);
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: `promoção ${token} desfeita (s1)`},
    {area: 'free', level: 'info', msg: JSON.stringify({token, sessionId: 's1', action: 'rolled-back'})},
  ]);
});

test('F6b legado: diário válido em committing/committed conclui sem comitar nem apagar a pasta do aluno', async () => {
  for (const [indice, fase] of ['committing', 'committed'].entries()) {
    const token = (indice === 0 ? 'ba' : 'bb').repeat(12);
    const cena = montarD2D3();
    const plano = await planoNoPalco(cena, token, 'LegDiario');
    const promocao = {...plano, status: fase === 'committing' ? 'committing' : 'prepared'};
    cena.disco.pastas.set(plano.folderPath, ['do aluno']);
    await cena.deps.abrirDiario({
      token, arquivos: arquivosDiarios(),
      registro: {courseId: 'curso-novo-1', courseName: 'LegDiario', courseState: {}, plano: promocao, sessaoId: 's1', nativePath: 'tutor/ses_local_s1'},
    });
    await cena.deps.marcarDiario(token, fase);
    cena.disco.planos.delete(token);
    cena.disco.legados.set(token, {plano: promocao});
    assert.equal(await cena.materiais.recuperarPromocoes(), 1, fase);
    assert.equal(cena.disco.commitChamadas, 0, `${fase}: legado não comita`);
    assert.equal(cena.disco.palcos.has(plano.stagingPath), false, `${fase}: palco limpo`);
    assert.deepEqual(cena.disco.pastas.get(plano.folderPath), ['do aluno'], `${fase}: pasta do aluno preservada`);
    assert.equal(cena.disco.diarios.has(token), false, `${fase}: diário concluído`);
    assert.equal(cena.disco.planos.has(token), false, `${fase}: plano esquecido`);
    assert.deepEqual(cena.disco.logs, [
      {area: 'free', level: 'info', msg: `promoção ${token} desfeita (s1)`},
      {area: 'free', level: 'info', msg: JSON.stringify({token, sessionId: 's1', action: 'rolled-back'})},
    ]);
  }
});

test('F6b legado: token inválido limpa a promoção sem chamar esquecer nem logar preservada', async () => {
  const token = '../fora';
  const cena = montarD2D3();
  const planoBase = await planoNoPalco(cena, 'bc'.repeat(12), 'TokenInvalido');
  const plano = {...planoBase, token};
  cena.sessoes.gravarRegistro(cena.sessoes.buscar('s1'), {promotion: {...plano, status: 'prepared'}});
  await cena.sessoes.persistir();
  cena.disco.planos.delete(planoBase.token);
  cena.disco.legados.set(token, {plano: {...plano, folderName: '../fora'}, invalido: true});
  assert.equal(await cena.materiais.recuperarPromocoes(), 0);
  assert.equal(cena.sessoes.buscar('s1').promotion, null);
  assert.deepEqual(cena.disco.esquecidos, [], 'token inválido não chama esquecer');
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: `promoção legada ${token} inválida; desfazendo só o staging guardado`},
    {area: 'free', level: 'info', msg: `promoção legada ${token} desfeita (s1)`},
  ]);
});

test('F6b legado forjado: promoção com pasta em free/fora não cria plano nem apaga pasta/material', async () => {
  const token = 'bd'.repeat(12);
  const cena = montarD2D3();
  const pasta = '/casca-d2d3/free/s1';
  cena.disco.pastas.set(pasta, ['do aluno']);
  cena.disco.arquivosLoja.set(`${pasta}/materials/Aula.pdf`, Buffer.from(PDF_AULA));
  const planoBase = await planoNoPalco(cena, token, 'Forjado');
  const plano = {
    ...planoBase, parentDir: '/casca-d2d3/free', folderPath: pasta,
    stagingPath: `/casca-d2d3/free/.mesa-free-staging-${token}`,
  };
  cena.sessoes.gravarRegistro(cena.sessoes.buscar('s1'), {promotion: {...plano, status: 'prepared'}});
  await cena.sessoes.persistir();
  cena.disco.planos.delete(token);
  cena.disco.legados.set(token, {plano: {...plano, folderName: '../../../fora'}, invalido: true});
  assert.equal(await cena.materiais.recuperarPromocoes(), 0);
  assert.equal(cena.disco.planos.has(token), false, 'legado inválido não cria plano');
  assert.deepEqual(cena.disco.pastas.get(pasta), ['do aluno'], 'pasta em free preservada');
  assert.deepEqual(cena.disco.arquivosLoja.get(`${pasta}/materials/Aula.pdf`), Buffer.from(PDF_AULA));
  assert.equal(cena.sessoes.buscar('s1').promotion, null);
});

test('F6b limitação: legado com pai fora da casca preservado não trava o boot nem o catálogo do Livre', async () => {
  const token = 'be'.repeat(12);
  const cena = montarD2D3({registros: {s1: registroBruto('s1'), s2: registroBruto('s2')}});
  const plano = await planoNoPalco(cena, token, 'ForaDaCasca');
  const fora = '/fora-da-casca';
  const legado = {
    ...plano, status: 'committing', parentDir: fora, folderPath: `${fora}/ForaDaCasca`,
    stagingPath: `${fora}/.mesa-free-staging-${token}`,
  };
  cena.disco.pastas.set(legado.folderPath, ['do aluno']);
  cena.disco.palcos.set(legado.stagingPath, true);
  cena.sessoes.gravarRegistro(cena.sessoes.buscar('s1'), {promotion: legado});
  await cena.sessoes.persistir();
  cena.disco.planos.delete(token);
  cena.disco.legados.set(token, {plano: legado, invalido: true});
  /* Host F6b: parentDir fora de <casca_host> é inválido/preservado e o
     desfazer devolve erro "preservado" sem apagar pasta/palco/material. */
  cena.deps.migrarPlanoPromocaoLegado = async (tok) => {
    assert.equal(tok, token);
    return {estado: 'invalido'};
  };
  cena.deps.desfazerPromocaoDisco = async (tok) => {
    assert.equal(tok, token);
    throw new Error(`casca_livre_promover_desfazer: plano legado da promoção ${tok} preservado; nada foi apagado`);
  };
  assert.equal(await cena.materiais.recuperarPromocoes(), 0, 'boot conclui sem lançar com legado fora preservado');
  assert.equal(cena.disco.planos.has(token), false, 'legado inválido não cria plano');
  assert.deepEqual(cena.disco.pastas.get(legado.folderPath), ['do aluno'], 'pasta/material preservados');
  assert.equal(cena.disco.palcos.get(legado.stagingPath), true, 'palco preservado');
  assert.equal(cena.sessoes.buscar('s1').promotion.status, 'committing', 'sessão segue PENDING/preservada');
  assert.equal(cena.sessoes.listar().length, 2, 'catálogo do Livre continua listando as sessões');
  assert.equal(cena.sessoes.buscar('s2').promotion, null, 'outra sessão Livre segue normal');
  assert.deepEqual(cena.disco.logs, [
    {area: 'free', level: 'info', msg: `promoção legada ${token} inválida; desfazendo só o staging guardado`},
    {
      area: 'free', level: 'info',
      msg: `promoção legada ${token} preservada: casca_livre_promover_desfazer: plano legado da promoção ${token} preservado; nada foi apagado`,
    },
  ]);
});
