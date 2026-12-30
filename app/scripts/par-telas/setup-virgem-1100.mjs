// @ts-check
/* Tela: Setup de primeira abertura em runtime virgem, janela 1100×700
   (PNG 2200×1400; viewport 1100×668 @2x, o breakpoint que empilha hero+card
   em @media (max-width:1100px) — ver RESULTADO-B11-PAR1100-SETUP.md). Só
   tema, idioma pt-BR e limites da janela travados; nenhuma matéria, PDF ou
   sessão semeada — a tela aparece por ser primeira abertura (`needsSetup`,
   desk/config.cjs:340-343; porte casca-real/config-metodos.mjs:269-273 com
   R16 default em src-tauri/src/lib.rs:468-471,1605-1609). A prova de
   isolamento própria e o validador moram em setup-virgem-apoio.mjs. */
import {
  BOUNDS_SETUP_1100, ESCOPO_SETUP, JANELA_SETUP_1100, validarSetupVirgem,
} from './setup-virgem-apoio.mjs';

export default {
  id: 'setup-virgem-1100',
  nome: 'Setup de primeira abertura em runtime virgem (1100×700, pt-BR)',
  virgem: true,
  localeSistema: 'pt-BR',
  bounds: BOUNDS_SETUP_1100,
  escopo: ESCOPO_SETUP,
  janela: JANELA_SETUP_1100,
  fiel: async ({aguardar}) => {
    await aguardar(800);
  },
  porte: {ops: []},
  validar: (linhas, contexto) => validarSetupVirgem(linhas, contexto, 'setup-virgem-1100'),
};
