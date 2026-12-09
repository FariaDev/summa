import Base
import ../modelchoice.bend as M

# ---------------------------------------------------------------------------
# Contrato da escolha de modelo do tutor (#528, #652). Cenários concretos: o
# adaptador aplica a escolha salva como está; só a recusa comprovada do motor
# no turno a troca pelo padrão do servidor e gera o aviso. A troca só vira a
# escolha ativa quando o padrão foi aplicado à sessão: sem aplicar, a sessão
# continua com o modelo salvo — ele continua sendo a escolha ativa, visível,
# nunca um vazio que mente sobre a sessão.
#
# O que se garante:
#   1. sem recusa, a escolha salva continua;
#   2. com recusa e padrão aplicado, a escolha ativa é o padrão do servidor;
#   3. com recusa e padrão aplicado vazio, a escolha fica vazia — nunca outro
#      modelo inventado;
#   4. com recusa sem padrão aplicado, a escolha salva continua ativa;
#   5. o aviso só aparece com recusa de uma escolha que existia.
#
# Nada aqui prova o catálogo nem o HTTP: o host entrega `refused`/`applied`
# depois da resposta do motor; as frases ficam nos catálogos de idioma.
# ---------------------------------------------------------------------------

law modelchoice_sem_recusa_mantem:
  {M.activeModel(False{}, "claude-agent/haiku", "opencode-go/deepseek", True{}) == "claude-agent/haiku" : String}

law modelchoice_recusa_usa_padrao:
  {M.activeModel(True{}, "claude-agent/haiku", "opencode-go/deepseek", True{}) == "opencode-go/deepseek" : String}

law modelchoice_recusa_sem_padrao:
  {M.activeModel(True{}, "claude-agent/haiku", "", True{}) == "" : String}

law modelchoice_recusa_sem_aplicar_mantem:
  {M.activeModel(True{}, "claude-agent/haiku", "opencode-go/deepseek", False{}) == "claude-agent/haiku" : String}

law modelchoice_recusa_sem_padrao_sem_aplicar_mantem:
  {M.activeModel(True{}, "claude-agent/haiku", "", False{}) == "claude-agent/haiku" : String}

law modelchoice_aviso_so_na_recusa:
  {M.shouldNotice(True{}, True{}) == True{} : Bool}

law modelchoice_sem_recusa_sem_aviso:
  {M.shouldNotice(False{}, True{}) == False{} : Bool}

law modelchoice_sem_escolha_sem_aviso:
  {M.shouldNotice(True{}, False{}) == False{} : Bool}
