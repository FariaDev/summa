/* Medidor de prompts (auditoria M5): ele precisa montar as MESMAS ferramentas
   que o OpenCode registra de verdade, do `mesaTools` real. Sem rede, login
   ou modelo. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {measure, openCodeTools} from '../scripts/measure-prompts.mjs';

const OPENCODE_TOOLS = [
  'buscar_material', 'calcular', 'criar_atividade', 'criar_pdf', 'criar_peca', 'geogebra', 'ler_caderno', 'ler_pdf', 'listar_materiais', 'perguntar', 'previsualizar_atividade', 'propor_revisao', 'quiz', 'salvar_nota', 'ver_figura', 'ver_peca', 'ver_progresso',
];

test('M5: o OpenCode é medido no principal (dezessete) e no lateral (sete, com quiz e perguntar)', async () => {
  const tools = await openCodeTools();
  assert.deepEqual(tools.main.map((tool) => tool.name).sort(), OPENCODE_TOOLS);
  assert.deepEqual(tools.side.map((tool) => tool.name), ['calcular', 'ler_pdf', 'buscar_material', 'listar_materiais', 'ler_caderno', 'quiz', 'perguntar']);
});

test('M5: o relatório mede a seção OpenCode', async () => {
  const data = await measure();
  assert.deepEqual(Object.keys(data.opencode.tools).sort(), OPENCODE_TOOLS);
  assert.deepEqual(Object.keys(data.opencode.sideTools), ['calcular', 'ler_pdf', 'buscar_material', 'listar_materiais', 'ler_caderno', 'quiz', 'perguntar']);
  assert.ok(data.opencode.prefixCourse.tokens > data.opencode.toolsTotal.tokens);
  assert.ok(data.opencode.prefixSidechat.tokens > data.opencode.sideToolsTotal.tokens);
});
