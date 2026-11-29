import Base
import ../errorkind.bend as K

law errorkind_order:
  {K.kindsOrder() == [K.KindConcept{}, K.KindMethod{}, K.KindExecution{}, K.KindReading{}, K.KindRecall{}, K.KindNone{}] : List<&2, K.ErrorKind>}

law errorkind_concept:
  {K.kindFromTag(K.kindTag(K.KindConcept{})) == K.KindConcept{} : K.ErrorKind}

law errorkind_method:
  {K.kindFromTag(K.kindTag(K.KindMethod{})) == K.KindMethod{} : K.ErrorKind}

law errorkind_execution:
  {K.kindFromTag(K.kindTag(K.KindExecution{})) == K.KindExecution{} : K.ErrorKind}

law errorkind_reading:
  {K.kindFromTag(K.kindTag(K.KindReading{})) == K.KindReading{} : K.ErrorKind}

law errorkind_recall:
  {K.kindFromTag(K.kindTag(K.KindRecall{})) == K.KindRecall{} : K.ErrorKind}

law errorkind_none:
  {K.kindFromTag(K.kindTag(K.KindNone{})) == K.KindNone{} : K.ErrorKind}

law errorkind_unknown:
  {K.kindFromTag("other") == K.KindNone{} : K.ErrorKind}
