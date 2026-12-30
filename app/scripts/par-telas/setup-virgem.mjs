// @ts-check
/* Tela: Setup de primeira abertura em runtime virgem, janela 1200×700
   (PNG 2400×1400). Só tema, idioma pt-BR e limites da janela travados;
   nenhuma matéria, PDF ou sessão semeada — a tela aparece por ser primeira
   abertura (`needsSetup`, desk/config.cjs:340-343; porte
   casca-real/config-metodos.mjs:269-273 com R16 default em
   src-tauri/src/lib.rs:468-471,1605-1609). A prova de isolamento própria e o
   validador moram em setup-virgem-apoio.mjs. */
import {
  BOUNDS_SETUP_1200, ESCOPO_SETUP, JANELA_SETUP_1200, validarSetupVirgem,
} from './setup-virgem-apoio.mjs';

export default {
  id: 'setup-virgem',
  nome: 'Setup de primeira abertura em runtime virgem (1200×700, pt-BR)',
  virgem: true,
  localeSistema: 'pt-BR',
  bounds: BOUNDS_SETUP_1200,
  escopo: ESCOPO_SETUP,
  janela: JANELA_SETUP_1200,
  fiel: async ({aguardar}) => {
    await aguardar(800);
  },
  porte: {ops: []},
  validar: (linhas, contexto) => validarSetupVirgem(linhas, contexto, 'setup-virgem'),
};
