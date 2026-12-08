import Base
import ../modelchoice.bend as M

# ---------------------------------------------------------------------------
# Contrato da escolha de modelo do tutor (#528). Cenários concretos: o
# adaptador aplica a escolha salva como está; só a recusa comprovada do motor
# no turno a troca pelo padrão do servidor e gera o aviso. Sem padrão, a
# escolha fica vazia e o aviso continua.
#
# O que se garante:
#   1. sem recusa, a escolha salva continua;
#   2. com recusa, a escolha ativa é o padrão do servidor;
#   3. sem padrão, a escolha fica vazia — nunca outro modelo inventado;
#   4. o aviso só aparece com recusa de uma escolha que existia.
#
# Nada aqui prova o catálogo nem o HTTP: o host entrega `refused` depois da
# resposta do motor; as frases ficam nos catálogos de idioma.
# ---------------------------------------------------------------------------

law modelchoice_sem_recusa_mantem:
  {M.activeModel(False{}, "claude-agent/haiku", "opencode-go/deepseek") == "claude-agent/haiku" : String}

law modelchoice_recusa_usa_padrao:
  {M.activeModel(True{}, "claude-agent/haiku", "opencode-go/deepseek") == "opencode-go/deepseek" : String}

law modelchoice_recusa_sem_padrao:
  {M.activeModel(True{}, "claude-agent/haiku", "") == "" : String}

law modelchoice_aviso_so_na_recusa:
  {M.shouldNotice(True{}, True{}) == True{} : Bool}

law modelchoice_sem_recusa_sem_aviso:
  {M.shouldNotice(False{}, True{}) == False{} : Bool}

law modelchoice_sem_escolha_sem_aviso:
  {M.shouldNotice(True{}, False{}) == False{} : Bool}
