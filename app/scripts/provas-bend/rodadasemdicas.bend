import Base
import ./livros.bend as L

type Rodada is Data:
  Rodada.Tentando{}
  Rodada.Entregue{}
  Rodada.Abandonada{}

def tentativas(rodada: Rodada) -> U32:
  match rodada:
    case Rodada.Entregue{}: 1
    case Rodada.Tentando{}: 0
    case Rodada.Abandonada{}: 0

def gabaritoPermitido(rodada: Rodada) -> Bool:
  L.respostaVisivel(tentativas(rodada))

def entregar(rodada: Rodada, capturaValida: Bool) -> Rodada:
  match rodada capturaValida:
    case Rodada.Tentando{} True{}: Rodada.Entregue{}
    case _ _: rodada

def recusaMensagem(rodada: Rodada) -> Bool:
  match rodada:
    case Rodada.Tentando{}: True{}
    case Rodada.Entregue{}: False{}
    case Rodada.Abandonada{}: False{}
