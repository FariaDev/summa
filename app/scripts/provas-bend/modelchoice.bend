import Base

# ---------------------------------------------------------------------------
# Escolha de modelo do tutor (#528). Módulo só da Mesa.
#
# O catálogo do OpenCode pode chegar vazio ou parcial enquanto os plugins de
# provedor assentam, então ele NÃO decide se o modelo salvo existe. A escolha
# é aplicada como está; só é trocada pelo padrão quando o motor RECUSA o
# modelo de fato NO TURNO (`provider.no-route` / `Model unavailable`). A
# escrita do modelo não valida a escolha. O aviso acompanha essa recusa.
#
# O valor devolvido é a escolha ATIVA — a mesma que o adaptador aplica à
# sessão e que o seletor mostra. Ativa de verdade: só é o padrão quando o
# padrão foi APLICADO à sessão (`applied`); sem aplicar, a sessão continua
# com o modelo salvo e a ativa continua sendo ele (#652 — o servidor não
# aceita limpar o modelo de uma sessão existente, medido no 2.4.6).
# ---------------------------------------------------------------------------

# `refused`: o motor recusou o modelo salvo no turno (provider.no-route).
# `saved`: a escolha salva; `fallback`: o padrão do servidor (vazio se
# desconhecido); `applied`: o padrão foi escrito na sessão e aceito.
def activeModel(refused: Bool, saved: String, fallback: String, applied: Bool) -> String:
  match refused:
    case True{}:
      match applied:
        case True{}:
          fallback
        case False{}:
          saved
    case False{}:
      saved

# Aviso só quando havia escolha salva e o motor a recusou.
def shouldNotice(refused: Bool, hasSaved: Bool) -> Bool:
  match refused:
    case True{}:
      hasSaved
    case False{}:
      False{}
