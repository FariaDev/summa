import Base
import ../modelchoice.bend as M

# ---------------------------------------------------------------------------
# Contrato da escolha de modelo do tutor (#528). Cenários concretos: o
# adaptador confere o catálogo na abertura, resolve a escolha ativa e o
# seletor mostra esse mesmo valor.
#
# O que se garante:
#   1. catálogo pendente (vazio/parcial) mantém a escolha salva;
#   2. catálogo assentado usa a escolha salva quando ela existe;
#   3. catálogo assentado sem a escolha usa o padrão do servidor;
#   4. sem padrão, a escolha fica vazia — nunca outro modelo inventado;
#   5. sem escolha salva, o padrão não vira escolha;
#   6. o aviso só aparece na troca comprovada (pronto + salvo + sumiu).
#
# Nada aqui prova a leitura HTTP do catálogo nem o tempo dos plugins: o host
# entrega `catalogReady`/`savedFound`; as frases ficam nos catálogos de idioma.
# ---------------------------------------------------------------------------

law modelchoice_pendente_mantem:
  {M.activeModel(False{}, True{}, False{}, "claude-agent/haiku", "opencode-go/deepseek") == "claude-agent/haiku" : String}

law modelchoice_pronto_encontrado:
  {M.activeModel(True{}, True{}, True{}, "claude-agent/haiku", "opencode-go/deepseek") == "claude-agent/haiku" : String}

law modelchoice_pronto_sumiu_usa_padrao:
  {M.activeModel(True{}, True{}, False{}, "claude-agent/haiku", "opencode-go/deepseek") == "opencode-go/deepseek" : String}

law modelchoice_pronto_sumiu_sem_padrao:
  {M.activeModel(True{}, True{}, False{}, "claude-agent/haiku", "") == "" : String}

law modelchoice_sem_escolha_nao_inventa:
  {M.activeModel(True{}, False{}, False{}, "", "opencode-go/deepseek") == "" : String}

law modelchoice_aviso_so_na_troca:
  {M.shouldNotice(True{}, True{}, False{}) == True{} : Bool}

law modelchoice_pendente_sem_aviso:
  {M.shouldNotice(False{}, True{}, False{}) == False{} : Bool}

law modelchoice_encontrado_sem_aviso:
  {M.shouldNotice(True{}, True{}, True{}) == False{} : Bool}

law modelchoice_sem_escolha_sem_aviso:
  {M.shouldNotice(True{}, False{}, False{}) == False{} : Bool}
