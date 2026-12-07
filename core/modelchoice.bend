import Base

# ---------------------------------------------------------------------------
# Escolha de modelo do tutor (#528). Módulo só da Mesa.
#
# O catálogo do OpenCode pode chegar vazio ou parcial antes de os plugins de
# provedor assentarem. A escolha salva só cede ao padrão do servidor quando o
# catálogo já assentou e o modelo não está nele; catálogo pendente mantém a
# escolha, porque ausência de lista não é prova de ausência do modelo.
#
# O valor devolvido é a escolha ATIVA — a mesma que o adaptador aplica à
# sessão e que o seletor mostra. O aviso só existe na troca comprovada.
# ---------------------------------------------------------------------------

def activeWhenSaved(savedFound: Bool, saved: String, fallback: String) -> String:
  match savedFound:
    case True{}:
      saved
    case False{}:
      fallback

def activeWhenReady(hasSaved: Bool, savedFound: Bool, saved: String, fallback: String) -> String:
  match hasSaved:
    case False{}:
      saved
    case True{}:
      activeWhenSaved(savedFound, saved, fallback)

# `catalogReady`: a lista assentou (não vazia). `hasSaved`: há escolha salva.
# `savedFound`: o modelo salvo aparece no catálogo. `fallback`: o padrão do
# servidor (vazio quando desconhecido).
def activeModel(catalogReady: Bool, hasSaved: Bool, savedFound: Bool, saved: String, fallback: String) -> String:
  match catalogReady:
    case False{}:
      saved
    case True{}:
      activeWhenReady(hasSaved, savedFound, saved, fallback)

def shouldNoticeReady(hasSaved: Bool, savedFound: Bool) -> Bool:
  match hasSaved:
    case False{}:
      False{}
    case True{}:
      Bool.not(savedFound)

# Aviso só quando havia escolha salva, o catálogo assentou e ela sumiu.
def shouldNotice(catalogReady: Bool, hasSaved: Bool, savedFound: Bool) -> Bool:
  match catalogReady:
    case False{}:
      False{}
    case True{}:
      shouldNoticeReady(hasSaved, savedFound)
