import Base
import ../rodadasemdicas.bend as R

law gabarito_fechado_antes_da_entrega:
  {R.gabaritoPermitido(R.Rodada.Tentando{}) == False{} : Bool}

law abandono_nao_libera:
  for captura: Bool
  {R.gabaritoPermitido(R.entregar(R.Rodada.Abandonada{}, captura)) == False{} : Bool}

law captura_invalida_nao_libera:
  {R.gabaritoPermitido(R.entregar(R.Rodada.Tentando{}, False{})) == False{} : Bool}

law entrega_libera:
  {R.gabaritoPermitido(R.entregar(R.Rodada.Tentando{}, True{})) == True{} : Bool}

law mensagem_recusada_antes_da_entrega:
  {R.recusaMensagem(R.Rodada.Tentando{}) == True{} : Bool}
