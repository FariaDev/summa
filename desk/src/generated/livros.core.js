// GERADO de core/livros.bend por `bun core/build.mjs` — não editar à mão.
// core/livros.bend
function run_loop(r) {
  while (r !== null && typeof r === "object" && r.$ === "$JMP") {
    r = r.f(r.x);
  }
  return r;
}
function run_lib(f, n) {
  return (...a) => a.length < n ? run_lib((...b) => f(...a, ...b), n - a.length) : run_loop(f(...a));
}
var $0eff = Object.create(null);
var io_file_append = new Set;
function $podeLerAntesDoLimite(_depois_0, _resposta_0, _tentou_0) {
  if (!_depois_0) {
    if (_resposta_0) {
      if (_tentou_0) {
        return true;
      } else {
        return false;
      }
    } else {
      return true;
    }
  } else {
    return false;
  }
}
function $podeLer(_pagina_0, _leuAte_0, _resposta_0, _tentou_0) {
  const _limite_0 = _leuAte_0["pagina"];
  return $podeLerAntesDoLimite(_pagina_0 > _limite_0, _resposta_0, _tentou_0);
}
function $depois_posicao(_p_0, _q_0, _s_0, _t_0) {
  const _x_0 = _p_0 > _q_0;
  const _x_1 = $$Bool_and(_p_0 === _q_0, _s_0 > _t_0);
  return _x_0 || _x_1;
}
function $depois(_novo_0, _anterior_0) {
  const _p_0 = _novo_0["pagina"];
  const _s_0 = _novo_0["passo"];
  const _q_0 = _anterior_0["pagina"];
  const _t_0 = _anterior_0["passo"];
  return $depois_posicao(_p_0, _q_0, _s_0, _t_0);
}
function $avancar_quando(_muda_0, _anterior_0, _novo_0) {
  if (_muda_0) {
    return _novo_0;
  } else {
    return _anterior_0;
  }
}
function $avancar(_anterior_0, _novo_0) {
  return $avancar_quando($$depois(_novo_0, _anterior_0), _anterior_0, _novo_0);
}
function $pontoDoChip(_exibido_0) {
  return _exibido_0;
}
function $portaoDaSecao(_alem_0, _fim_0, _alvo_0) {
  if (_alem_0) {
    return _fim_0;
  } else {
    return _alvo_0;
  }
}
function $revelarNaSecao(_pendente_0, _fim_0, _alvo_0) {
  if (_pendente_0) {
    return $portaoDaSecao($$depois(_alvo_0, _fim_0), _fim_0, _alvo_0);
  } else {
    return _alvo_0;
  }
}
function $revisaSecao(_resultado_0) {
  if (_resultado_0.$ === "Secao.Acerto") {
    return false;
  } else {
    return true;
  }
}
function $Bool_and(_a_0, _b_0) {
  if (!_a_0) {
    return false;
  } else {
    return _b_0;
  }
}
var $$Bool_and = $Bool_and;
var $$depois = $depois;
var livros_default = {
  podeLerAntesDoLimite: run_lib((a0, a1, a2) => run_loop($podeLerAntesDoLimite(a0, a1, a2)), 3),
  podeLer: run_lib((a0, a1, a2, a3) => run_loop($podeLer(a0, a1, a2, a3)), 4),
  "depois.posicao": run_lib((a0, a1, a2, a3) => run_loop($depois_posicao(a0, a1, a2, a3)), 4),
  depois: run_lib((a0, a1) => run_loop($depois(a0, a1)), 2),
  "avancar.quando": run_lib((a0, a1, a2) => run_loop($avancar_quando(a0, a1, a2)), 3),
  avancar: run_lib((a0, a1) => run_loop($avancar(a0, a1)), 2),
  pontoDoChip: run_lib((a0) => run_loop($pontoDoChip(a0)), 1),
  portaoDaSecao: run_lib((a0, a1, a2) => run_loop($portaoDaSecao(a0, a1, a2)), 3),
  revelarNaSecao: run_lib((a0, a1, a2) => run_loop($revelarNaSecao(a0, a1, a2)), 3),
  revisaSecao: run_lib((a0) => run_loop($revisaSecao(a0)), 1)
};
export {
  livros_default as default
};
