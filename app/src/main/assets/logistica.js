/* ============================================================
   Freedom · Logística completa (igual ao site, dentro do app).
   Pedidos, PEND, Valor Pedido, Consulta, Standby, Relatório, Faturamento e Conferência.
   Lê e grava com os MESMOS endereços do site e com o login da pessoa: o que muda aqui
   muda no site (e o site recusa quem não tem acesso).
   ============================================================ */
var LG = (function () {
  var X = Dash, S = {}, seq = 0;
  var CLS = { PENDENCIA: 'Pendência', EQUIPE: 'Equipe', FINALIZADO: 'Finalizado' };
  var CONF = { FINALIZADA: 'Finalizada', EM_ANDAMENTO: 'Em conferência', SEM_REGISTRO: 'Sem registro', OUTRA: 'Outra situação' };
  var FATS = { FATURADO: 'Faturado', NAO_FATURADO: 'Não faturado' };
  var SITP = { PENDENTE: 'Pendente', EM_ROMANEIO: 'Em romaneio', FATURADO: 'Faturado', CANCELADO: 'Cancelado', NAO_INFORMADO: 'Não informado' };
  var STATUS_NF = { FATURADO: 'Faturado', PENDENTE: 'Pendente', CANCELADO: 'Cancelado', OUTRO: 'Outro' };
  var CATS = [['NETWORK', 'Redes', 'rede'], ['PRODUCT', 'Produtos', 'produto'], ['FAMILY', 'Famílias', 'família'], ['CUSTOMER', 'Clientes', 'cliente']];
  var RELST = { IN_PRODUCTION: 'Em produção', OUT_OF_STOCK: 'Sem estoque' };

  function st(k) { return S[k] || (S[k] = {}); }
  // filtros de cada aba ficam guardados no aparelho (abre do jeito que a pessoa deixou)
  var FILTROS = ['busca', 'ord', 'dir', 'fx', 'f', 'cat', 'rede', 'modo', 'sub', 'prod', 'per', 'fam', 'cls'];   // ('ex' não: são as regras do site, não filtro)
  try {
    var fs0 = JSON.parse(X.lembrar('log_filtros') || '{}');
    Object.keys(fs0).forEach(function (k) { var o = fs0[k] || {}; delete o.ex; S[k] = o; });
    // período por atalho ("Hoje", "Este mês"…): recalcula as datas para hoje, não as do dia em que foi guardado
    var sd = S.dia, h0 = X.hoje();
    if (sd && sd.per && sd.f) {
      if (sd.per === 'hoje') { sd.f.ini = h0; sd.f.fim = h0; }
      else if (sd.per === '7') { sd.f.ini = X.iso(new Date(X.de(h0).getTime() - 6 * 864e5)); sd.f.fim = h0; }
      else if (sd.per === 'mes') { sd.f.ini = X.mes(h0, 0)[0]; sd.f.fim = h0; }
      else if (sd.per === 'ant') { var m0 = X.mes(h0, -1); sd.f.ini = m0[0]; sd.f.fim = m0[1]; }
    }
  } catch (e) { }
  var tmFiltros = 0;
  function guardarFiltros() {
    clearTimeout(tmFiltros);
    tmFiltros = setTimeout(function () {
      var o = {};
      Object.keys(S).forEach(function (k) { var a = {}, tem = false; FILTROS.forEach(function (f) { if (S[k][f] != null && S[k][f] !== '') { a[f] = S[k][f]; tem = true; } }); if (tem) o[k] = a; });
      try { X.lembrar('log_filtros', JSON.stringify(o)); } catch (e) { }
    }, 500);
  }
  function redesenhar() { guardarFiltros(); if (window.desenharMantendo) desenharMantendo(); }
  /** Busca e guarda em alvo[campo]; só a última chamada vale. */
  function buscar(alvo, campo, url) {
    var meu = ++seq; alvo['_s' + campo] = meu; alvo['_c' + campo] = true; alvo['_e' + campo] = null;
    // abre na hora com o que veio da última vez (mesmo endereço) e troca quando o site responder
    if (alvo[campo] == null) { var salvo = X.cache('l|' + url); if (salvo && salvo.d != null) alvo[campo] = salvo.d; }
    return X.get(url).then(function (j) { if (alvo['_s' + campo] !== meu) return; alvo[campo] = j; X.cache('l|' + url, j); })
      .catch(function (e) { if (alvo['_s' + campo] !== meu) return; alvo['_e' + campo] = e.message || 'Não consegui carregar'; })
      .then(function () { if (alvo['_s' + campo] !== meu) return; alvo['_c' + campo] = false; redesenhar(); });
  }
  /** Mostra carregando / erro / conteúdo. */
  function bloco(alvo, campo, fn) {
    if (alvo['_e' + campo]) return '<div class="aviso">' + F.ic('alerta') + '<span>' + F.esc(alvo['_e' + campo]) + '</span></div>';
    if (alvo[campo] == null) return X.carregando();
    return fn(alvo[campo]);
  }
  function brl(v) { return F.brl(v); }
  function qtd(v) { var n = F.n(v); return (Math.round(n) === n ? n.toLocaleString('pt-BR') : n.toLocaleString('pt-BR', { maximumFractionDigits: 3 })); }
  function lista(arr) { return Array.isArray(arr) ? arr : []; }
  function sel(id, ops, atual, vazio, extra) { return '<select class="sel" id="' + id + '"' + (extra || '') + '>' + X.opcoes(ops, atual, vazio) + '</select>'; }
  function inp(id, valor, ph, tipo) { return '<input class="inp" id="' + id + '" type="' + (tipo || 'text') + '" value="' + F.esc(valor || '') + '" placeholder="' + F.esc(ph || '') + '">'; }
  function falhou(e) { F.toast(e.message || 'Não foi possível concluir a operação.'); }

  // ---- escolher vários de uma vez (adicionar) e marcar vários para remover ----
  var MULTI = { nfExCli: 'nf', nfExTipo: 'nf', diaAddCli: 'dia', diaAddTipo: 'dia' };
  function marcados(sx, id) { sx.mc = sx.mc || {}; return (sx.mc[id] = sx.mc[id] || []); }
  /** Seleção da lista vai para os "escolhidos" (chips) e o campo limpa para escolher o próximo. */
  function escolheu(id, v) {
    if (!v) return; var sx = st(MULTI[id]), l = marcados(sx, id), el = document.getElementById(id);
    var txt = el && el.selectedOptions && el.selectedOptions[0] ? el.selectedOptions[0].textContent : v;
    if (!l.some(function (x) { return x[0] === v; })) l.push([v, txt]);
    redesenhar();
    var foco = function () { var i = document.getElementById(id + '_q'); if (i && i !== document.activeElement) i.focus(); };
    foco(); setTimeout(foco, 30);
  }
  function chipsMulti(sx, id) {
    var l = marcados(sx, id); if (!l.length) return '';
    return '<div class="escolhidos">' + l.map(function (x) { return '<span class="chip ro">' + F.esc(x[1]) + '<button class="lnk" data-act="desmarcar" data-v="' + F.esc(id + '|' + x[0]) + '" aria-label="Tirar">×</button></span>'; }).join('') +
      '<button class="lnk" data-act="desmarcarTodos" data-v="' + id + '">Limpar</button></div>';
  }
  function rotMulti(sx, id, um, varios) { var n = marcados(sx, id).length; return n > 1 ? varios + ' (' + n + ')' : um; }
  /** Valores a enviar: os escolhidos ou, se nenhum, o que está na lista. */
  function valoresMulti(id) { var l = marcados(st(MULTI[id]), id); if (l.length) return l.map(function (x) { return x[0]; }); var v = X.val(id); return v ? [v] : []; }
  /** Envia um por um (o site recebe um item por vez) e conta as falhas. */
  function emSerie(vals, fn) {
    var ok = 0, erros = [];
    return vals.reduce(function (p, v) { return p.then(function () { return fn(v).then(function () { ok++; }, function (e) { erros.push(v + ': ' + (e.message || 'falhou')); }); }); }, Promise.resolve())
      .then(function () { return { ok: ok, erros: erros }; });
  }
  function msgSerie(r, feito) { return r.erros.length ? r.ok + ' ' + feito + ', ' + r.erros.length + ' com erro (' + r.erros.slice(0, 2).join(' · ') + ')' : (r.ok === 1 ? '1 item ' : r.ok + ' itens ') + feito; }
  // remover vários: chave = 'nf:customers', 'dia:order-types'…
  function mr(sx, k) { sx.mr = sx.mr || {}; return (sx.mr[k] = sx.mr[k] || {}); }
  function ckRem(sx, k, v) { if (((sx.mrAll || {})[k] || []).length < 2) return ''; return '<input type="checkbox" class="ckRem" data-act="mrMarca" data-v="' + F.esc(k + '|' + v) + '"' + (mr(sx, k)[v] ? ' checked' : '') + ' aria-label="Marcar para remover">'; }
  function barraRem(sx, k, vals) {
    sx.mrAll = sx.mrAll || {}; sx.mrAll[k] = vals; if (vals.length < 2) return '';
    var m = mr(sx, k), n = vals.filter(function (v) { return m[v]; }).length;
    return '<div class="barraRem"><button class="lnk" data-act="mrTodos" data-v="' + k + '">' + (n === vals.length ? 'Desmarcar todos' : 'Marcar todos') + '</button>' +
      (n ? '<button class="btn ro" data-act="mrRem" data-v="' + k + '">Remover selecionados (' + n + ')</button>' : '<span class="cs">marque para remover vários</span>') + '</div>';
  }

  // =====================================================================
  // Pedidos (Controle de Pedidos)
  // =====================================================================
  function urlPed() { var s = st('ped'); return '/logistics/pending/orders' + X.q({ search: (s.busca || '').trim(), network: s.rede, classification: s.cls }); }
  function carregarPed() { var s = st('ped'); return buscar(s, 'd', urlPed()).then(function () { lista(s.d && s.d.items).forEach(function (i) { s.redes = s.redes || {}; if (i.network) s.redes[i.network] = 1; }); }); }
  /** Classificações que o pedido pode receber: as do site + qualquer nova que já apareça nos pedidos (entra sozinha). */
  function opcoesCls() {
    var l = ['PENDENCIA', 'EQUIPE'], d = st('ped').d;
    lista(d && d.items).forEach(function (i) { [i.operational_classification, i.classification].forEach(function (c) { if (c && c !== 'FINALIZADO' && l.indexOf(c) < 0) l.push(c); }); });
    return l;
  }
  function nomeCls(c) { return CLS[c] || X.cap(String(c || '').toLowerCase().replace(/_/g, ' ')); }
  /** Motivos já usados (nos pedidos de agora e nos que você salvou), do mais usado para o menos. */
  function motivosUsados() {
    var cont = {}, d = st('ped').d;
    lista(d && d.items).forEach(function (i) { var m = (i.reason || '').trim(); if (m) cont[m] = (cont[m] || 0) + 1; });
    try { JSON.parse(localStorage.getItem('log_motivos') || '[]').forEach(function (m) { cont[m] = (cont[m] || 0) + 0.5; }); } catch (e) { }
    return Object.keys(cont).sort(function (a, b) { return cont[b] - cont[a]; }).slice(0, 12);
  }
  function lembrarMotivo(m) {
    if (!m) return;
    try { var l = JSON.parse(localStorage.getItem('log_motivos') || '[]').filter(function (x) { return x !== m; }); l.unshift(m); localStorage.setItem('log_motivos', JSON.stringify(l.slice(0, 20))); } catch (e) { }
  }
  /** Filtros a mais do app (data, motivo, conferência, valor): aplicados nos pedidos que o site devolveu. */
  function fxAtivo(fx) { return Object.keys(fx || {}).some(function (k) { return fx[k] !== '' && fx[k] != null; }); }
  function filtraPed(items) {
    var fx = st('ped').fx || {}, vmin = fx.vmin !== '' && fx.vmin != null ? F.n(fx.vmin) : null, vmax = fx.vmax !== '' && fx.vmax != null ? F.n(fx.vmax) : null;
    return lista(items).filter(function (p) {
      var dt = String(p.order_date || '').slice(0, 10), m = (p.reason || '').trim(), v = F.n(p.value);
      if (fx.ini && dt < fx.ini) return false; if (fx.fim && dt > fx.fim) return false;
      if (fx.mot === 'com' && !m) return false; if (fx.mot === 'sem' && m) return false;
      if (fx.mot && fx.mot !== 'com' && fx.mot !== 'sem' && m.toLowerCase() !== fx.mot.toLowerCase()) return false;
      if (fx.conf === 'nenhuma' && p.conference_status) return false; if (fx.conf && fx.conf !== 'nenhuma' && p.conference_status !== fx.conf) return false;
      if (vmin != null && v < vmin) return false; if (vmax != null && v > vmax) return false;
      return true;
    });
  }
  function filtrosPed(s) {
    var fx = s.fx || {}, ativo = fxAtivo(fx);
    return '<details class="card"' + (s.abreF || ativo ? ' open' : '') + ' id="pedFx"><summary class="ct" style="cursor:pointer">Mais filtros' + (ativo ? ' <span class="chip ro" style="display:inline-flex;margin-left:6px">ativos</span>' : '') + '</summary>' +
      '<div class="sub2" style="margin-top:10px">' + X.campo('Data inicial', '<input type="date" id="pedFxIni" value="' + F.esc(fx.ini || '') + '">') + X.campo('Data final', '<input type="date" id="pedFxFim" value="' + F.esc(fx.fim || '') + '">') + '</div>' +
      '<div class="sub2">' + X.campo('Motivo', '<select id="pedFxMot">' + X.opcoes([['com', 'Com motivo'], ['sem', 'Sem motivo']].concat(motivosUsados().map(function (m) { return [m, m]; })), fx.mot, 'Todos') + '</select>') +
      X.campo('Conferência', '<select id="pedFxConf">' + X.opcoes(Object.keys(CONF).map(function (k) { return [k, CONF[k]]; }).concat([['nenhuma', 'Sem conferência']]), fx.conf, 'Todas') + '</select>') + '</div>' +
      '<div class="sub2">' + X.campo('Valor mínimo (R$)', '<input type="number" inputmode="decimal" id="pedFxMin" value="' + F.esc(fx.vmin || '') + '" placeholder="0">') + X.campo('Valor máximo (R$)', '<input type="number" inputmode="decimal" id="pedFxMax" value="' + F.esc(fx.vmax || '') + '" placeholder="sem limite">') + '</div>' +
      '<div class="acoes" style="justify-content:flex-start;margin-top:4px"><button class="btn cl mini" data-act="pedFxLimpar">Limpar filtros</button></div></details>';
  }
  function telaPed() {
    var s = st('ped'); if (s.d == null && !s._cd) carregarPed();
    s.marc = s.marc || {};
    var h = '';
    var sm = s.d && s.d.summary || {};
    h += '<div class="k4" style="grid-template-columns:1fr 1fr 1fr">' + [['PENDENCIA', 'Pendência', sm.pending_value, sm.pending_orders, 'lar'], ['EQUIPE', 'Equipe', sm.team_value, sm.team_orders, ''], ['FINALIZADO', 'Finalizado', sm.finalized_value, sm.finalized_orders, 'pos']].map(function (c) {
      return '<div class="k" data-act="pedCls" data-v="' + c[0] + '" style="cursor:pointer' + (s.cls === c[0] ? ';outline:2px solid var(--rosa)' : '') + '"><span>' + c[1] + '</span><b class="' + c[4] + '" style="font-size:16px">' + (s.d ? X.k(c[2]) : '…') + '</b><em>' + (s.d ? X.int(c[3]) + ' pedido(s)' : '') + '</em></div>';
    }).join('') + '</div>';
    var redes = Object.keys(s.redes || {}).sort(function (a, b) { return a.localeCompare(b, 'pt-BR'); });
    h += '<input class="busca" id="pedBusca" placeholder="Buscar cliente, rede ou pedido" value="' + F.esc(s.busca || '') + '">';
    h += '<div class="sub2">' + sel('pedRede', redes, s.rede, 'Todas as redes') + sel('pedCls', opcoesCls().concat(['FINALIZADO']).map(function (c) { return [c, nomeCls(c)]; }), s.cls, 'Todas as classificações') + '</div>';
    h += filtrosPed(s);
    var nMarc = Object.keys(s.marc).length;
    h += '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:-2px 0 10px"><button class="btn cl mini" data-act="pedPng">' + F.ic('imagem') + ' Gerar imagem (PNG)</button>' + (s.varios ? '<button class="btn cl mini" data-act="pedVarios">Cancelar seleção</button><button class="btn az mini" data-act="pedTodos">Marcar os mostrados</button>' :
      '<button class="btn az mini" data-act="pedVarios">☑ Selecionar vários</button>') + '<span class="cs" style="margin:0">Toque em Pendência/Equipe no pedido para trocar na hora</span></div>';
    h += bloco(s, 'd', function (d) {
      var it = filtraPed(d.items), n = s.n || 40;
      if (!it.length) return '<div class="vazio">Nenhum pedido encontrado' + (fxAtivo(s.fx) ? ' com esses filtros' : '') + '.</div>';
      return X.card(it.length + ' pedido(s)' + (fxAtivo(s.fx) ? ' · ' + X.k(it.reduce(function (a, p) { return a + F.n(p.value); }, 0)) : ''), s.varios ? 'Marque os pedidos e use a barra de baixo para classificar todos de uma vez' : 'Classificação e motivo gravam direto no site', it.slice(0, n).map(linhaPed).join('') +
        (it.length > n ? '<button class="mais" data-act="pedMais">Ver mais (' + (it.length - n) + ')</button>' : ''));
    });
    if (s.varios && nMarc) h += '<div style="height:70px"></div><div class="barraLote"><span><b>' + nMarc + '</b> pedido' + (nMarc > 1 ? 's' : '') + ' marcado' + (nMarc > 1 ? 's' : '') + '</span><button class="btn ro" data-act="pedLote">Classificar / motivo</button></div>';
    return h;
  }
  function linhaPed(p) {
    var s = st('ped'), ef = p.effective_classification, ab = s.ab && s.ab[p.order_number], pr = s.prods && s.prods[p.order_number];
    var cor = ef === 'FINALIZADO' ? 'vd' : ef === 'EQUIPE' ? 'az' : 'la', fin = ef === 'FINALIZADO', atual = p.operational_classification || p.classification;
    var trocando = s.trocando === p.order_number;
    var h = '<div class="lin' + (p.reason ? ' temMot' : '') + '">' + (s.varios && !fin ? '<input type="checkbox" class="chkPed" data-act="pedMarca" data-v="' + F.esc(p.order_number) + '"' + (s.marc[p.order_number] ? ' checked' : '') + ' style="width:20px;height:20px;margin-top:2px;accent-color:var(--rosa)">' : '') +
      '<div class="c"><b>' + F.esc(p.customer || '—') + '</b><span>Pedido ' + F.esc(p.order_number) + ' · ' + F.dataBR(p.order_date) + ' · ' + F.esc(p.network || 'SEM REDE') + '</span>';
    if (fin) h += '<span class="bdg vd">Finalizado</span>';
    else h += '<div class="segm">' + opcoesCls().map(function (c) {
      return '<button data-act="pedTroca" data-v="' + F.esc(p.order_number) + '" data-c="' + F.esc(c) + '" class="' + (c === atual ? 'on ' + (c === 'EQUIPE' ? 'az' : 'la') : '') + '"' + (trocando ? ' disabled' : '') + '>' + F.esc(nomeCls(c)) + '</button>'; }).join('') + '</div>';
    h += (p.conference_status ? '<span class="bdg">' + F.esc(CONF[p.conference_status] || p.conference_status) + '</span>' : '') +

      '<div class="ac2"><button class="lnk" data-act="pedItens" data-v="' + F.esc(p.order_number) + '">' + (ab ? 'Ocultar itens' : 'Ver ' + F.n(p.item_count) + ' itens') + '</button>' +
      (!fin ? '<button class="lnk ro" data-act="pedEditar" data-v="' + F.esc(p.order_number) + '">' + (p.reason ? 'Trocar motivo' : '+ Motivo') + '</button>' : '<span style="font-size:12px;color:var(--tx3)" title="Classificação definida pela conferência concluída.">Definido pela conferência</span>') + '</div>';
    if (ab) h += '<div class="itens2">' + (pr === undefined || pr === 'c' ? '<div class="vazio2">Carregando produtos…</div>' : pr === 'e' ? '<div class="vazio2">Não consegui abrir os produtos.</div>' :
      lista(pr.products).map(function (x) { return '<div class="row"><span>' + F.esc(x.product) + (x.product_code ? ' <small style="color:var(--tx3)">' + F.esc(x.product_code) + '</small>' : '') + '<br><small style="color:var(--tx3)">' + F.esc(x.family || '') + ' · ' + qtd(x.quantity) + ' un</small></span><b>' + brl(x.value) + '</b></div>'; }).join('')) + '</div>';
    // motivo embaixo do valor (à direita), como pediram
    // (no celular não cabe ao lado: vai numa linha inteira embaixo do pedido)
    var mot = p.reason ? 'Motivo: <b>' + F.esc(p.reason) + '</b>' : '';
    return h + '</div><div class="v">' + brl(p.value) + (mot ? '<small class="motV">' + mot + '</small>' : '') + '</div>' + (mot ? '<div class="motL">' + mot + '</div>' : '') + '</div>';
  }
  function pedPorNumero(n) { var d = st('ped').d; return lista(d && d.items).filter(function (x) { return x.order_number === n; })[0]; }
  /** Grava no site; devolve a promessa. */
  function gravarPed(n, cls, motivo) {
    return X.enviar('PUT', '/logistics/pending/orders/' + encodeURIComponent(n) + '/control', { classification: cls, reason: motivo || null }, 'Este pedido não está mais disponível na lista de pendências.')
      .then(function (j) { var p = pedPorNumero(n); if (p) { p.operational_classification = cls; p.classification = cls; p.effective_classification = cls; p.reason = motivo || null; st('motVp').mapa = null; } return j; });
  }
  /** Um toque em Pendência/Equipe: troca na hora, mantendo o motivo. */
  function trocarPed(n, cls) {
    var s = st('ped'), p = pedPorNumero(n); if (!p || (p.operational_classification || p.classification) === cls || s.trocando) return;
    s.trocando = n; redesenhar();
    gravarPed(n, cls, (p.reason || '').trim()).then(function () { F.toast('Pedido ' + n + ' → ' + nomeCls(cls)); })
      .catch(function (e) { F.toast(e.message); if (e.status === 409) carregarPed(); })
      .then(function () { s.trocando = null; redesenhar(); if (window.carregar) carregar(true); });
  }
  /** Janela de classificação + motivo (um pedido ou vários marcados). */
  function formPed(titulo, sub, cls, motivo, alvo) {
    var sug = motivosUsados();
    X.modal(titulo, sub,
      '<div class="campo"><span>Classificação</span><div class="segm grande" id="mSeg">' + opcoesCls().map(function (c) { return '<button type="button" data-cls="' + F.esc(c) + '" class="' + (c === cls ? 'on ' + (c === 'EQUIPE' ? 'az' : 'la') : '') + '">' + F.esc(nomeCls(c)) + '</button>'; }).join('') + '</div></div>' +
      '<div class="campo"><span>Motivo</span>' + (sug.length ? '<div class="sugs">' + sug.map(function (m) { return '<button type="button" data-sug="' + F.esc(m) + '">' + F.esc(m) + '</button>'; }).join('') + '</div>' : '') +
      '<textarea id="mMot" maxlength="1000" rows="3" placeholder="Escreva ou toque num motivo acima">' + F.esc(motivo || '') + '</textarea></div>',
      [['cancelar', 'Cancelar', 'cl'], ['salvarPed', 'Salvar', 'ro']]).setAttribute('data-n', alvo);
    var m = document.getElementById('mfundo');
    m.setAttribute('data-cls', cls);
    m.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-cls],[data-sug]'); if (!b) return;
      if (b.hasAttribute('data-cls')) { var c = b.getAttribute('data-cls'); m.setAttribute('data-cls', c); [].forEach.call(m.querySelectorAll('[data-cls]'), function (x) { x.className = x === b ? 'on ' + (c === 'EQUIPE' ? 'az' : 'la') : ''; }); }
      else { var t = document.getElementById('mMot'); t.value = b.getAttribute('data-sug'); t.focus(); }
    });
  }
  function editarPed(n) {
    var p = pedPorNumero(n); if (!p) return;
    formPed('Pedido ' + F.esc(n), F.esc(p.customer || '') + ' · ' + brl(p.value), p.operational_classification || 'PENDENCIA', p.reason || '', n);
  }
  function salvarPed() {
    var m = document.getElementById('mfundo'), alvo = m.getAttribute('data-n'), cls = m.getAttribute('data-cls'), mot = X.val('mMot').trim(), s = st('ped');
    X.ocupado('salvarPed', true); X.erroModal('');
    if (alvo !== '*') {
      gravarPed(alvo, cls, mot).then(function () { lembrarMotivo(mot); X.fechar(); F.toast('Pedido ' + alvo + ' atualizado no site'); redesenhar(); if (window.carregar) carregar(true); })
        .catch(function (e) { if (e.status === 409) { X.fechar(); F.toast(e.message); carregarPed(); return; } X.ocupado('salvarPed', false); X.erroModal(e.message); });
      return;
    }
    // vários pedidos: um de cada vez, mostrando o andamento
    var nums = Object.keys(s.marc), ok = 0, falhas = [], i = 0;
    function prox() {
      if (i >= nums.length) {
        lembrarMotivo(mot); X.fechar(); s.marc = {}; s.varios = false;
        F.toast(ok + ' pedido(s) atualizados' + (falhas.length ? ' · ' + falhas.length + ' não deu (' + falhas.slice(0, 3).join(', ') + ')' : ''));
        carregarPed(); if (window.carregar) carregar(true); return;
      }
      var n = nums[i++]; X.ocupado('salvarPed', false); X.ocupado('salvarPed', true, 'Salvando ' + i + ' de ' + nums.length + '…');
      gravarPed(n, cls, mot).then(function () { ok++; }).catch(function () { falhas.push(n); }).then(prox);
    }
    prox();
  }
  function lotePed() {
    var s = st('ped'), nums = Object.keys(s.marc); if (!nums.length) return;
    var tot = nums.reduce(function (a, n) { var p = pedPorNumero(n); return a + F.n(p && p.value); }, 0);
    formPed(nums.length + ' pedidos marcados', 'Total ' + brl(tot) + ' · a mesma classificação e o mesmo motivo para todos', 'EQUIPE', '', '*');
  }
  function itensPed(n) {
    var s = st('ped'); s.ab = s.ab || {}; s.prods = s.prods || {};
    s.ab[n] = !s.ab[n]; redesenhar();
    if (s.ab[n] && (s.prods[n] === undefined || s.prods[n] === 'e')) {
      s.prods[n] = 'c';
      X.get('/logistics/pending/orders/' + encodeURIComponent(n)).then(function (j) { s.prods[n] = j; }).catch(function () { s.prods[n] = 'e'; }).then(redesenhar);
    }
  }

  // =====================================================================
  // PEND (itens pendentes)
  // =====================================================================
  var ORD_PEND = [['order_date', 'Data'], ['family', 'Família'], ['order_number', 'Pedido'], ['customer', 'Cliente'], ['network', 'Rede'], ['product', 'Produto'], ['quantity', 'Qtde'], ['value', 'Valor']];
  function carregarPend() {
    var s = st('pend');
    return buscar(s, 'd', '/logistics/pending/items' + X.q({ page: s.pag || 1, page_size: 50, sort_by: s.ord || 'order_date', sort_direction: s.dir || 'asc', search: (s.busca || '').trim(), network: s.rede, family: s.fam }));
  }
  function telaPend() {
    var s = st('pend'); if (s.d == null && !s._cd) carregarPend();
    var d = s.d || {}, sm = d.summary || {}, h = '';
    h += X.k4([['Valor total pendente', s.d ? X.k(sm.pending_value) : '…', s.d ? X.int(sm.item_rows) + ' linhas' : ''], ['Pedidos distintos', s.d ? X.int(sm.distinct_orders) : '…'], ['Redes envolvidas', s.d ? X.int(sm.distinct_networks) : '…'], ['Produtos distintos', s.d ? X.int(sm.distinct_products) : '…']]);
    h += '<input class="busca" id="pendBusca" placeholder="Buscar cliente, produto, pedido, rede ou família" value="' + F.esc(s.busca || '') + '">';
    h += '<div class="sub2">' + sel('pendRede', lista(d.networks), s.rede, 'Todas as redes') + sel('pendFam', lista(d.families), s.fam, 'Todas as famílias') + '</div>';
    h += '<div class="sub2">' + sel('pendOrd', ORD_PEND, s.ord || 'order_date') + sel('pendDir', [['asc', 'Crescente'], ['desc', 'Decrescente']], s.dir || 'asc') + '</div>';
    h += bloco(s, 'd', function (d) {
      var it = lista(d.items);
      if (!it.length) return '<div class="vazio">Nenhum item pendente encontrado.</div>';
      return X.card('', '', it.map(function (i) {
        return '<div class="lin"><div class="c"><b>' + F.esc(i.product) + '</b><span>Pedido ' + F.esc(i.order_number) + ' · ' + F.dataBR(i.order_date) + ' · ' + F.esc(i.customer || '—') + '</span><span>' + F.esc(i.network || 'SEM REDE') + (i.family ? ' · ' + F.esc(i.family) : '') + '</span><span class="bdg la">Pendente</span></div>' +
          '<div class="v">' + brl(i.value) + '<small>' + qtd(i.quantity) + ' un</small></div></div>';
      }).join('') + X.pag('pend', d.page, d.total_pages, X.int(d.total_items) + ' linhas'));
    });
    return h;
  }

  // =====================================================================
  // Valor Pedido
  // =====================================================================
  /** Todos os pedidos (todas as páginas) da busca/ordem atual: para filtrar por data/valor e para a imagem. */
  function vpTodos() {
    var s = st('vp'), ch = JSON.stringify([s.busca || '', s.ord || 'order_date', s.dir || 'desc']);
    if (s.todos && s.todosCh === ch) return Promise.resolve(s.todos);
    if (s.todosP && s.todosCh === ch) return s.todosP;
    s.todosCh = ch;
    var url = function (p) { return '/logistics/pending/order-values' + X.q({ page: p, page_size: 50, sort_by: s.ord || 'order_date', sort_direction: s.dir || 'desc', search: (s.busca || '').trim() }); };
    s.todosP = X.get(url(1)).then(function (j) {
      var tot = Math.min(60, F.n(j.total_pages) || 1), pags = [], itens = lista(j.items);
      for (var p = 2; p <= tot; p++) pags.push(p);
      var lote = function () { if (!pags.length) return Promise.resolve(); return Promise.all(pags.splice(0, 4).map(function (p) { return X.get(url(p)).then(function (r) { return lista(r.items); }); })).then(function (rs) { rs.forEach(function (l) { itens = itens.concat(l); }); return lote(); }); };
      return lote().then(function () { if (s.todosCh === ch) { s.todos = itens; s.todosP = null; } return itens; });
    }).catch(function (e) { s.todosP = null; s.todosCh = ''; throw e; });
    return s.todosP;
  }
  function filtraVp(items) {
    var fx = st('vp').fx || {}, vmin = fx.vmin !== '' && fx.vmin != null ? F.n(fx.vmin) : null, vmax = fx.vmax !== '' && fx.vmax != null ? F.n(fx.vmax) : null;
    return lista(items).filter(function (i) { var dt = String(i.order_date || '').slice(0, 10), v = F.n(i.value);
      return !(fx.ini && dt < fx.ini) && !(fx.fim && dt > fx.fim) && !(vmin != null && v < vmin) && !(vmax != null && v > vmax); });
  }
  function carregarVp() { var s = st('vp'); s.todos = null; if (fxAtivo(s.fx)) vpTodos().then(redesenhar, falhou); return buscar(s, 'd', '/logistics/pending/order-values' + X.q({ page: s.pag || 1, page_size: 50, sort_by: s.ord || 'order_date', sort_direction: s.dir || 'desc', search: (s.busca || '').trim() })); }
  /** Dias desde a data do pedido (pendente há quanto tempo). */
  function diasPend(i) {
    if (i.pending_days != null) return F.n(i.pending_days);
    if (!i.order_date || !/^\d{4}-\d\d-\d\d/.test(String(i.order_date))) return null;
    return X.idade(String(i.order_date).slice(0, 10));   // dias de calendário (horário de São Paulo)
  }
  function produtosPed(pr) {
    return '<div class="itens2">' + (pr === undefined || pr === 'c' ? '<div class="vazio2">Carregando produtos…</div>' : pr === 'e' ? '<div class="vazio2">Não consegui abrir os produtos.</div>' :
      (lista(pr.products).map(function (x) { return '<div class="row"><span>' + F.esc(x.product) + (x.product_code ? ' <small style="color:var(--tx3)">' + F.esc(x.product_code) + '</small>' : '') + '<br><small style="color:var(--tx3)">' + F.esc(x.family || '') + ' · ' + qtd(x.quantity) + ' un</small></span><b>' + brl(x.value) + '</b></div>'; }).join('') || '<div class="vazio2">Nenhum produto neste pedido.</div>')) + '</div>';
  }
  /** Valor Pedido: igual ao de Pedidos (rede, dias pendente e os itens do pedido). */
  /** Motivo de cada pedido, pego da lista de Pedidos (mesmo número). Carrega uma vez sem filtro e usa o cache. */
  function motivosVp() {
    var m = st('motVp'); if (!m._ja) { m._ja = 1; buscar(m, 'd', '/logistics/pending/orders'); }   // uma vez (o Atualizar busca de novo)
    var pd = st('ped').d; if (m.mapa && m.de === m.d && m.dp === pd) return m.mapa;   // só remonta quando os dados mudam
    var r = {}; [m.d, pd].forEach(function (d) { lista(d && d.items).forEach(function (p) { if (p.order_number != null) r[p.order_number] = (p.reason || '').trim(); }); });
    m.mapa = r; m.de = m.d; m.dp = pd; return r;
  }
  function motivoVp(i) { var r = motivosVp()[i.order_number]; return r || (i.reason || '').trim(); }
  function linhaVp(i) {
    var s = st('vp'), ab = s.ab && s.ab[i.order_number], dd = diasPend(i), mt = motivoVp(i), mot = mt ? 'Motivo: <b>' + F.esc(mt) + '</b>' : '';
    var corD = dd == null ? '' : dd > 30 ? 'var(--tx-vermelho)' : dd > 15 ? 'var(--tx-laranja)' : 'var(--tx3)';
    var nIt = F.n(i.item_count || i.items_count || i.product_count);
    return '<div class="lin' + (mot ? ' temMot' : '') + '"><div class="c"><b>' + F.esc(i.customer || '—') + '</b><span>Pedido ' + F.esc(i.order_number) + ' · ' + F.dataBR(i.order_date) + (i.network ? ' · ' + F.esc(i.network) : '') + '</span>' +
      '<span class="bdg la">Pendente</span>' +
      '<div class="ac2"><button class="lnk" data-act="vpItens" data-v="' + F.esc(i.order_number) + '">' + (ab ? 'Ocultar itens' : nIt ? 'Ver ' + nIt + ' ite' + (nIt === 1 ? 'm' : 'ns') : 'Ver itens') + '</button></div>' +
      (ab ? produtosPed(s.prods && s.prods[i.order_number]) : '') +
      '</div><div class="v">' + brl(i.value) + (dd != null ? '<small style="display:block;font-size:12px;font-weight:700;margin-top:3px;color:' + corD + '">' + dd + (dd === 1 ? ' dia' : ' dias') + ' pendente</small>' : '') + (mot ? '<small class="motV">' + mot + '</small>' : '') + '</div>' + (mot ? '<div class="motL">' + mot + '</div>' : '') + '</div>';
  }
  function itensVp(n) {
    var s = st('vp'); s.ab = s.ab || {}; s.prods = s.prods || {};
    s.ab[n] = !s.ab[n]; redesenhar();
    if (s.ab[n] && (s.prods[n] === undefined || s.prods[n] === 'e')) {
      s.prods[n] = 'c';
      X.get('/logistics/pending/orders/' + encodeURIComponent(n)).then(function (j) { s.prods[n] = j; }).catch(function () { s.prods[n] = 'e'; }).then(redesenhar);
    }
  }
  function telaVp() {
    var s = st('vp'); if (s.d == null && !s._cd) carregarVp();
    var sm = s.d && s.d.summary || {}, h = '';
    h += '<div class="k4" style="grid-template-columns:1fr 1fr 1fr">' + [['Valor total', X.k(sm.total_value)], ['Nº de pedidos', X.int(sm.order_count)], ['Ticket médio', X.k(sm.average_ticket)]].map(function (k) { return '<div class="k"><span>' + k[0] + '</span><b style="font-size:16px">' + (s.d ? k[1] : '…') + '</b></div>'; }).join('') + '</div>';
    h += '<input class="busca" id="vpBusca" placeholder="Buscar pedido ou cliente" value="' + F.esc(s.busca || '') + '">';
    h += '<div class="sub2">' + sel('vpOrd', [['order_date', 'Data'], ['order_number', 'Pedido'], ['customer', 'Cliente'], ['value', 'Valor']], s.ord || 'order_date') + sel('vpDir', [['desc', 'Decrescente'], ['asc', 'Crescente']], s.dir || 'desc') + '</div>';
    var fx = s.fx || {}, ativo = fxAtivo(fx);
    h += '<details class="card"' + (s.abreF || ativo ? ' open' : '') + ' id="vpFx"><summary class="ct" style="cursor:pointer">Filtros' + (ativo ? ' <span class="chip ro" style="display:inline-flex;margin-left:6px">ativos</span>' : '') + '</summary>' +
      '<div class="sub2" style="margin-top:10px">' + X.campo('Data inicial', '<input type="date" id="vpFxIni" value="' + F.esc(fx.ini || '') + '">') + X.campo('Data final', '<input type="date" id="vpFxFim" value="' + F.esc(fx.fim || '') + '">') + '</div>' +
      '<div class="sub2">' + X.campo('Valor mínimo (R$)', '<input type="number" inputmode="decimal" id="vpFxMin" value="' + F.esc(fx.vmin || '') + '" placeholder="0">') + X.campo('Valor máximo (R$)', '<input type="number" inputmode="decimal" id="vpFxMax" value="' + F.esc(fx.vmax || '') + '" placeholder="sem limite">') + '</div>' +
      '<div class="acoes" style="justify-content:flex-start;margin-top:4px"><button class="btn cl mini" data-act="vpFxLimpar">Limpar filtros</button></div></details>';
    h += '<div style="margin:-2px 0 10px"><button class="btn cl mini" data-act="vpPng">' + F.ic('imagem') + ' Gerar imagem (PNG)</button></div>';
    if (ativo) {
      if (!s.todos) return h + X.carregando('Juntando todos os pedidos para filtrar…');
      var fl = filtraVp(s.todos), pg = s.pagF || 1, tp = Math.max(1, Math.ceil(fl.length / 50)), soma = fl.reduce(function (a, i) { return a + F.n(i.value); }, 0);
      if (pg > tp) pg = tp;
      h = h.replace(/<div class="k4"[\s\S]*?<\/div><\/div>/, '<div class="k4" style="grid-template-columns:1fr 1fr 1fr">' + [['Valor filtrado', X.k(soma)], ['Nº de pedidos', X.int(fl.length)], ['Ticket médio', fl.length ? X.k(soma / fl.length) : '—']].map(function (k) { return '<div class="k"><span>' + k[0] + '</span><b style="font-size:16px">' + k[1] + '</b></div>'; }).join('') + '</div>');
      if (!fl.length) return h + '<div class="vazio">Nenhum pedido com esses filtros.</div>';
      return h + X.card('', '', fl.slice((pg - 1) * 50, pg * 50).map(linhaVp).join('') + X.pag('vpF', pg, tp, X.int(fl.length) + ' pedidos'));
    }
    h += bloco(s, 'd', function (d) {
      var it = lista(d.items); if (!it.length) return '<div class="vazio">Nenhum pedido encontrado.</div>';
      return X.card('', '', it.map(linhaVp).join('') +
        X.pag('vp', d.page, d.total_pages, X.int(d.total_items) + ' pedidos'));
    });
    return h;
  }

  // =====================================================================
  // Consulta Produto / Rede
  // =====================================================================
  function rankTab(items, act) {
    items = lista(items); if (!items.length) return '<div class="vazio2">Nenhum resultado encontrado.</div>';
    var ps = st('cons').prod;
    return items.map(function (r, i) { return '<div class="lin"' + (act ? ' data-act="' + act + '" data-v="' + F.esc(r.product) + '" style="cursor:pointer' + (r.product === ps ? ';background:var(--rosa-s);border-radius:10px' : '') + '"' : '') + '><div class="c"><b><span style="color:var(--tx3)">' + (i + 1) + '.</span> ' + F.esc(r.product) + '</b><span>' + qtd(r.quantity) + ' un · ' + X.int(r.distinct_orders) + ' pedidos</span></div><div class="v">' + brl(r.value) + '</div></div>'; }).join('');
  }
  function telaCons() {
    var s = st('cons'), h = '';
    s.modo = s.modo || 'prod';
    // voltou com produto/rede guardados: busca de novo (senão fica "Carregando…" para sempre)
    if (s.modo === 'prod' && s.prod && s.res == null && !s._cres) { buscar(s, 'res', '/logistics/analysis/product' + X.q({ product: s.prod })); consPedidos(); }
    if (s.modo === 'rede' && s.rede && s.rres == null && !s._crres) { buscar(s, 'rres', '/logistics/analysis/network' + X.q({ network: s.rede })); buscar(s, 'rprods', '/logistics/analysis/network/products' + X.q({ network: s.rede })); }
    h += '<div class="seg"><b data-act="consModo" data-v="prod"' + (s.modo === 'prod' ? ' class="on"' : '') + '>Produto</b><b data-act="consModo" data-v="rede"' + (s.modo === 'rede' ? ' class="on"' : '') + '>Rede</b></div>';
    if (s.modo === 'prod') {
      if (s.sug == null && !s._csug) buscar(s, 'sug', '/logistics/analysis/products' + X.q({ search: (s.busca || '').trim() }));
      h += '<input class="busca" id="consBusca" placeholder="Buscar produto" value="' + F.esc(s.busca || '') + '">';
      h += bloco(s, 'sug', function (sg) { var it = lista(sg.items); return it.length ? sel('consProd', it.slice(0, 200), s.prod, 'Selecione um produto') : '<div class="vazio2">Nenhuma sugestão encontrada.</div>'; });
      if (s.prod) {
        h += bloco(s, 'res', function (r) { return '<div class="k4" style="grid-template-columns:1fr 1fr 1fr;margin-top:10px">' + [['Quantidade total', qtd(r.quantity) + ' un'], ['Valor total', X.k(r.value)], ['Nº de pedidos', X.int(r.distinct_orders)]].map(function (k) { return '<div class="k"><span>' + k[0] + '</span><b style="font-size:16px">' + k[1] + '</b></div>'; }).join('') + '</div>'; });
        h += cardLote();
        h += bloco(s, 'peds', function (p) {
          return X.card('Todos os pedidos com este produto', 'Histórico (pendentes e já faturados)', (lista(p.items).map(function (o) { return '<div class="lin"><div class="c"><b>' + F.esc(o.customer || '—') + '</b><span>Pedido ' + F.esc(o.order_number) + ' · ' + F.dataBR(o.order_date) + ' · ' + F.esc(o.network || '') + '</span></div><div class="v">' + brl(o.value) + '<small>' + qtd(o.quantity) + ' un</small></div></div>'; }).join('') || '<div class="vazio2">Nenhum pedido.</div>') +
            X.pag('consPed', p.page, p.total_pages));
        });
      }
      s.rk = s.rk || { ord: 'value', lim: 15 };
      if (s.rank == null && !s._crank) buscar(s, 'rank', '/logistics/analysis/products/ranking' + X.q({ sort_by: s.rk.ord, limit: s.rk.lim }));
      h += X.card('Top produtos', '', '<div class="sub2">' + sel('rkOrd', [['value', 'Valor'], ['quantity', 'Quantidade'], ['orders', 'Pedidos']], s.rk.ord) + sel('rkLim', [5, 15, 20, 50], s.rk.lim) + '</div>' + bloco(s, 'rank', function (r) { return rankTab(r.items, 'consIrProd'); }));
    } else {
      if (s.redes == null && !s._credes) buscar(s, 'redes', '/logistics/analysis/networks');
      h += bloco(s, 'redes', function (r) { return sel('consRede', lista(r.items), s.rede, 'Selecione uma rede'); });
      if (s.rede) {
        h += bloco(s, 'rres', function (r) { return '<div class="k4" style="grid-template-columns:1fr 1fr 1fr;margin-top:10px">' + [['Nº de pedidos', X.int(r.distinct_orders)], ['Valor total', X.k(r.value)], ['Clientes distintos', X.int(r.distinct_customers)]].map(function (k) { return '<div class="k"><span>' + k[0] + '</span><b style="font-size:16px">' + k[1] + '</b></div>'; }).join('') + '</div>'; });
        h += cardLote();
        h += X.card('Produtos mais vendidos na rede', '', bloco(s, 'rprods', function (r) { return rankTab(r.items); }));
      }
      h += cardTopRedes();
    }
    return h;
  }
  function consPedidos() { var s = st('cons'); buscar(s, 'peds', '/logistics/analysis/product/orders' + X.q({ product: s.prod, page: s.pagPed || 1, page_size: 50 })); }

  // ---- Consulta: motivo em lote nos pedidos pendentes (por produto ou por rede) ----
  // Guarda no aparelho o que foi colocado (e o motivo que cada pedido tinha antes) para poder tirar depois.
  function lotes() { try { return JSON.parse(localStorage.getItem('log_lotes') || '{}'); } catch (e) { return {}; } }
  function guardarLotes(l) { try { localStorage.setItem('log_lotes', JSON.stringify(l)); } catch (e) { } }
  function loteAtual() { var s = st('cons'); return s.modo === 'rede' ? (s.rede ? ['rede', s.rede] : null) : (s.prod ? ['prod', s.prod] : null); }
  function clsDe(p) { return p.operational_classification || p.classification || 'PENDENCIA'; }
  /** Pedidos pendentes (sem finalizados) que têm o produto / são da rede. Produto: varre os itens pendentes. */
  function carregarLote() {
    var s = st('cons'), a = loteAtual(); if (!a) return;
    var k = a.join('|'), L = s.lote = { k: k, c: true, marc: {}, itens: null };
    var nums = a[0] === 'prod' ? itensDoProduto(a[1]) : Promise.resolve(null);
    Promise.all([X.get('/logistics/pending/orders'), nums]).then(function (r) {
      if (s.lote !== L) return;
      var set = r[1], alvo = a[1].trim().toLowerCase();
      L.itens = lista(r[0] && r[0].items).filter(function (p) {
        if (p.effective_classification === 'FINALIZADO') return false;
        return set ? !!set[p.order_number] : (p.network || '').trim().toLowerCase() === alvo;
      }).sort(function (x, y) { return F.n(y.value) - F.n(x.value); });
      L.itens.forEach(function (p) { L.marc[p.order_number] = 1; });   // começa com todos marcados
    }).catch(function (e) { if (s.lote === L) L.e = e.message || 'Não consegui carregar'; })
      .then(function () { if (s.lote === L) { L.c = false; redesenhar(); } });
  }
  function itensDoProduto(prod) {
    var achou = {}, alvo = prod.trim().toLowerCase();
    function pag(n) {
      return X.get('/logistics/pending/items' + X.q({ search: prod, page: n, page_size: 100 })).then(function (d) {
        lista(d && d.items).forEach(function (i) { if ((i.product || '').trim().toLowerCase() === alvo) achou[i.order_number] = 1; });
        if (d && d.total_pages > n && n < 30) return pag(n + 1);
      });
    }
    return pag(1).then(function () { return achou; });
  }
  function cardLote() {
    var s = st('cons'), a = loteAtual(); if (!a) return '';
    var k = a.join('|'), L = s.lote, rede = a[0] === 'rede';
    if (!L || L.k !== k) { carregarLote(); L = s.lote; }
    var tit = rede ? 'Pedidos pendentes desta rede' : 'Pedidos pendentes com este produto';
    if (L.e) return X.card(tit, '', '<div class="aviso">' + F.ic('alerta') + '<span>' + F.esc(L.e) + '</span></div>');
    if (L.c || !L.itens) return X.card(tit, '', X.carregando());
    var it = L.itens; if (!it.length) return X.card(tit, '', '<div class="vazio2">Nenhum pedido pendente ' + (rede ? 'nesta rede' : 'com este produto') + '.</div>');
    var lt = lotes()[k], marc = it.filter(function (p) { return L.marc[p.order_number]; }), n = marc.length;
    var comTexto = lt ? marc.filter(function (p) { return (p.reason || '').trim() === lt.texto; }) : [], nPor = n - comTexto.length;
    var tot = it.reduce(function (x, p) { return x + F.n(p.value); }, 0), nv = L.n || 30;
    var h = (lt && lt.qtd ? '<div class="loteInfo' + (rede ? ' bloq' : '') + '">' + (rede ? '⛔ ' : '🏷️ ') + 'Motivo colocado: <b>' + F.esc(lt.texto) + '</b><span>em ' + lt.qtd + ' pedido' + (lt.qtd > 1 ? 's' : '') + ' · ' + F.esc(lt.data || '') + '</span></div>' : '') +
      '<div class="acoes loteAc">' + (nPor ? '<button class="btn ro" data-act="lotePor">' + (rede ? '⛔ Bloquear: motivo nos ' : 'Colocar motivo nos ') + nPor + ' selecionado' + (nPor > 1 ? 's' : '') + '</button>' : '') +
      (comTexto.length ? '<button class="btn cl" data-act="loteTirar">' + (rede ? 'Desbloquear: tirar dos ' : 'Tirar este motivo dos ') + comTexto.length + '</button>' : '') + '</div>' +
      '<div class="barraRem"><button class="lnk" data-act="loteTodos">' + (n === it.length ? 'Desmarcar todos' : 'Marcar todos') + '</button><span class="cs" style="margin:0">' + n + ' de ' + it.length + ' selecionado' + (n === 1 ? '' : 's') + '</span></div>' +
      it.slice(0, nv).map(function (p) {
        var m = (p.reason || '').trim(), mot = m ? 'Motivo: <b>' + F.esc(m) + '</b>' : '';
        return '<div class="lin' + (mot ? ' temMot' : '') + '"><input type="checkbox" class="ckRem" data-act="loteMarca" data-v="' + F.esc(p.order_number) + '"' + (L.marc[p.order_number] ? ' checked' : '') + '>' +
          '<div class="c"><b>' + F.esc(p.customer || '—') + '</b><span>Pedido ' + F.esc(p.order_number) + ' · ' + F.dataBR(p.order_date) + (rede ? '' : ' · ' + F.esc(p.network || 'SEM REDE')) + '</span></div>' +
          '<div class="v">' + brl(p.value) + (mot ? '<small class="motV">' + mot + '</small>' : '') + '</div>' + (mot ? '<div class="motL">' + mot + '</div>' : '') + '</div>';
      }).join('') + (it.length > nv ? '<button class="mais" data-act="loteMais">Ver mais (' + (it.length - nv) + ')</button>' : '');
    return X.card(tit, it.length + ' pedido' + (it.length > 1 ? 's' : '') + ' · ' + X.k(tot) + ' · marque quais vão receber o motivo', h);
  }
  function lotePor() {
    var s = st('cons'), a = loteAtual(), L = s.lote; if (!a || !L) return;
    var lt = lotes()[a.join('|')], marc = L.itens.filter(function (p) { return L.marc[p.order_number] && !(lt && (p.reason || '').trim() === lt.texto); }); if (!marc.length) return;
    var pad = lt ? lt.texto : (a[0] === 'rede' ? 'Rede bloqueada: ' : 'Falta: ') + a[1];
    var outros = marc.filter(function (p) { var m = (p.reason || '').trim(); return m && m !== pad; }).length;
    var sug = motivosUsados().filter(function (m) { return m !== pad; }).slice(0, 6);
    X.modal(a[0] === 'rede' ? 'Bloquear a rede ' + F.esc(a[1]) : 'Motivo em ' + marc.length + ' pedido' + (marc.length > 1 ? 's' : ''),
      marc.length + ' pedido' + (marc.length > 1 ? 's' : '') + ' · ' + X.k(marc.reduce(function (x, p) { return x + F.n(p.value); }, 0)) + ' · a classificação de cada um não muda',
      '<div class="campo"><span>Motivo</span>' + (sug.length ? '<div class="sugs">' + sug.map(function (m) { return '<button type="button" data-sug="' + F.esc(m) + '">' + F.esc(m) + '</button>'; }).join('') + '</div>' : '') +
      '<textarea id="mLote" maxlength="1000" rows="2">' + F.esc(pad) + '</textarea></div>' +
      (outros ? '<div class="aviso" style="margin-top:8px">' + F.ic('alerta') + '<span>' + outros + ' já ' + (outros > 1 ? 'têm' : 'tem') + ' outro motivo. Ele é trocado agora e volta quando você tirar este.</span></div>' : ''),
      [['cancelar', 'Cancelar', 'cl'], ['loteOk', 'Colocar em ' + marc.length, 'ro']]);
    var m = document.getElementById('mfundo');
    m.addEventListener('click', function (ev) { var b = ev.target.closest('[data-sug]'); if (b) { var t = document.getElementById('mLote'); t.value = b.getAttribute('data-sug'); t.focus(); } });
  }
  function agora() { var d = new Date(), z = function (x) { return (x < 10 ? '0' : '') + x; }; return z(d.getDate()) + '/' + z(d.getMonth() + 1) + ' ' + z(d.getHours()) + ':' + z(d.getMinutes()); }
  /** Grava um pedido da Consulta (mantém a classificação) e atualiza a lista daqui. */
  function gravarLote(p, motivo) { return gravarPed(p.order_number, clsDe(p), motivo).then(function () { p.reason = motivo || null; }); }
  function loteOk() {
    var s = st('cons'), a = loteAtual(), L = s.lote, txt = X.val('mLote').trim(); if (!a || !L) return;
    if (!txt) { X.erroModal('Escreva o motivo.'); return; }
    var k = a.join('|'), all = lotes(), lt = all[k] && all[k].texto === txt ? all[k] : { texto: txt, pedidos: {} };
    if (all[k] && all[k].texto !== txt) lt.pedidos = all[k].pedidos;   // trocou o texto: guarda o "antes" que já tinha
    var marc = L.itens.filter(function (p) { return L.marc[p.order_number] && (p.reason || '').trim() !== txt; }), i = 0, ok = 0, falhas = [];
    function prox() {
      if (i >= marc.length) {
        lt.data = agora(); lt.qtd = Object.keys(lt.pedidos).length; all[k] = lt; guardarLotes(all); lembrarMotivo(txt); X.fechar();
        F.toast(ok + ' pedido(s) com o motivo' + (falhas.length ? ' · ' + falhas.length + ' não deu (' + falhas.slice(0, 3).join(', ') + ')' : ''));
        st('motVp').mapa = null; redesenhar(); return;
      }
      var p = marc[i++], antes = (p.reason || '').trim(); X.ocupado('loteOk', false); X.ocupado('loteOk', true, 'Colocando ' + i + ' de ' + marc.length + '…');
      gravarLote(p, txt).then(function () { ok++; if (!(p.order_number in lt.pedidos)) lt.pedidos[p.order_number] = antes; }).catch(function () { falhas.push(p.order_number); }).then(prox);
    }
    X.erroModal(''); prox();
  }
  function loteTirar() {
    var s = st('cons'), a = loteAtual(), L = s.lote; if (!a || !L) return;
    var lt = lotes()[a.join('|')]; if (!lt) return;
    var alvo = L.itens.filter(function (p) { return L.marc[p.order_number] && (p.reason || '').trim() === lt.texto; }); if (!alvo.length) return;
    var volta = alvo.filter(function (p) { return lt.pedidos[p.order_number]; }).length;
    X.modal(a[0] === 'rede' ? 'Desbloquear a rede ' + F.esc(a[1]) + '?' : 'Tirar o motivo de ' + alvo.length + ' pedido' + (alvo.length > 1 ? 's' : '') + '?', 'Motivo: ' + F.esc(lt.texto),
      '<div class="det">' + (volta ? volta + ' pedido' + (volta > 1 ? 's voltam' : ' volta') + ' para o motivo que tinha antes; ' + (alvo.length - volta) + ' fica' + (alvo.length - volta === 1 ? '' : 'm') + ' sem motivo.' : 'Os ' + alvo.length + ' ficam sem motivo (não tinham outro antes).') + '</div>',
      [['cancelar', 'Cancelar', 'cl'], ['loteTirarOk', a[0] === 'rede' ? 'Desbloquear' : 'Tirar motivo', 'ro']]);
  }
  function loteTirarOk() {
    var s = st('cons'), a = loteAtual(), L = s.lote; if (!a || !L) return;
    var k = a.join('|'), all = lotes(), lt = all[k]; if (!lt) return;
    var alvo = L.itens.filter(function (p) { return L.marc[p.order_number] && (p.reason || '').trim() === lt.texto; }), i = 0, ok = 0, falhas = [];
    function prox() {
      if (i >= alvo.length) {
        lt.qtd = Object.keys(lt.pedidos).length; if (!lt.qtd) delete all[k]; guardarLotes(all); X.fechar();
        F.toast('Motivo tirado de ' + ok + ' pedido(s)' + (falhas.length ? ' · ' + falhas.length + ' não deu' : '')); st('motVp').mapa = null; redesenhar(); return;
      }
      var p = alvo[i++]; X.ocupado('loteTirarOk', false); X.ocupado('loteTirarOk', true, 'Tirando ' + i + ' de ' + alvo.length + '…');
      gravarLote(p, lt.pedidos[p.order_number] || '').then(function () { ok++; delete lt.pedidos[p.order_number]; }).catch(function () { falhas.push(p.order_number); }).then(prox);
    }
    prox();
  }

  // ---- Top redes: usa o ranking do site se existir; senão monta somando rede por rede (guarda no aparelho) ----
  function topRedes() {
    var s = st('cons'); s.tr = s.tr || { ord: 'value', lim: 15 };
    if (s.trd == null) { var c = X.cache('l|topredes'); if (c && c.d) s.trd = c.d; }
    if (s._ctr || (s._trOk && s.trd)) return;
    s._ctr = true;
    var nomes = lista(s.redes && s.redes.items).map(function (r) { return Array.isArray(r) ? r[0] : (r && r.network) || r; }).filter(Boolean);
    var fila = nomes.slice(), out = [];
    function um() {
      var n = fila.shift(); if (n == null) return Promise.resolve();
      return X.get('/logistics/analysis/network' + X.q({ network: n })).then(function (r) { out.push({ network: n, value: F.n(r && r.value), orders: F.n(r && r.distinct_orders), customers: F.n(r && r.distinct_customers) }); }, function () { }).then(um);
    }
    Promise.all([um(), um(), um(), um()]).then(function () {
      s._ctr = false; if (!out.length) return; s.trd = out; s._trOk = true; X.cache('l|topredes', out); redesenhar();
    });
  }
  function cardTopRedes() {
    var s = st('cons'); if (s.redes == null) return '';
    topRedes();
    var o = s.tr.ord, l = (s.trd || []).slice().sort(function (a, b) { return b[o] - a[o]; }).slice(0, F.n(s.tr.lim));
    var corpo = !s.trd ? X.carregando() + '<div class="cs" style="text-align:center">Somando as redes…</div>' : !l.length ? '<div class="vazio2">Nenhum resultado encontrado.</div>' :
      l.map(function (r, i) {
        return '<div class="lin" data-act="consIrRede" data-v="' + F.esc(r.network) + '" style="cursor:pointer' + (r.network === s.rede ? ';background:var(--rosa-s);border-radius:10px' : '') + '"><div class="c"><b><span style="color:var(--tx3)">' + (i + 1) + '.</span> ' + F.esc(r.network) + '</b><span>' + X.int(r.orders) + ' pedidos · ' + X.int(r.customers) + ' clientes</span></div><div class="v">' + brl(r.value) + '</div></div>';
      }).join('');
    return X.card('Top redes', s.trd && s._ctr ? 'Atualizando…' : 'Toque numa rede para abrir', '<div class="sub2">' + sel('trOrd', [['value', 'Valor'], ['orders', 'Pedidos'], ['customers', 'Clientes']], o) + sel('trLim', [5, 15, 20, 50], s.tr.lim) + '</div>' + corpo);
  }

  // =====================================================================
  // Standby (seleções que compõem o valor em standby)
  // =====================================================================
  function carregarSb() {
    var s = st('sb');
    buscar(s, 'sel', '/logistics/standby/selections'); buscar(s, 'sum', '/logistics/standby/summary');
  }
  function opcoesSb() { var s = st('sb'), c = s.cat || 'NETWORK'; buscar(s, 'op', '/logistics/standby/options' + X.q({ category: c, limit: 50, search: ((s.busca || {})[c] || '').trim() })); }
  function telaSb() {
    var s = st('sb'); if (s.sel == null && !s._csel) carregarSb();
    s.cat = s.cat || 'NETWORK'; s.busca = s.busca || {};
    if (s.op == null && !s._cop) opcoesSb();
    var sm = s.sum || {}, h = '';
    h += '<div class="card hero"><div class="lb">Total combinado (sem duplicar)</div><div class="v">' + (s.sum ? X.brl0(sm.combined_value) : '…') + '</div><div class="s"><b>' + X.int(sm.distinct_orders) + '</b> pedidos · <b>' + X.int(sm.active_selections) + '</b> seleções ativas' + (F.n(sm.inactive_selections) ? ' · ' + X.int(sm.inactive_selections) + ' inativas' : '') + '</div>' +
      '<div class="acoes" style="justify-content:flex-start"><button class="btn ro" data-act="sbEnviar">Enviar soma para Relatório</button><button class="btn cl" data-act="sbPng">' + F.ic('imagem') + ' Imagem (PNG)</button></div></div>';
    var sels = lista(s.sel && s.sel.items);
    h += X.abas(CATS.map(function (c) { var n = sels.filter(function (x) { return x.category === c[0]; }).length; return [c[0], c[1] + (n ? ' <small>' + n + '</small>' : '')]; }), s.cat, 'sbcat').replace(/data-sbcat=/g, 'data-act="sbCat" data-v=');
    var cat = CATS.filter(function (c) { return c[0] === s.cat; })[0];
    var ja = {}; sels.forEach(function (x) { if (x.category === s.cat) ja[x.item_value] = 1; });
    h += '<div class="card inteiro"><p class="ct">Adicionar ' + cat[2] + '</p><input class="inp" id="sbBusca" placeholder="Buscar ' + cat[2] + '" value="' + F.esc(s.busca[s.cat] || '') + '" style="margin:6px 0 8px">' +
      bloco(s, 'op', function (o) { var it = lista(o.items).filter(function (v) { return !ja[v]; }); return it.length ? sel('sbAdd', it, '', 'Selecione para adicionar') : '<div class="vazio2">Nenhuma sugestão encontrada.</div>'; }) + '</div>';
    h += bloco(s, 'sel', function () {
      var l = sels.filter(function (x) { return x.category === s.cat; });
      return X.card(cat[1] + ' selecionad' + (cat[0] === 'FAMILY' ? 'as' : 'os'), 'O motivo é salvo quando você sai do campo', l.length ? l.map(function (x) {
        return '<div class="lin"><div class="c"><b>' + F.esc(x.item_value) + '</b><span>' + X.int(x.matching_orders) + ' pedidos' + (x.is_active ? '' : ' · <b style="color:var(--tx-laranja)">Sem correspondência na PEND atual</b>') + '</span>' +
          '<input class="inp" data-sbmot="' + x.id + '" id="sbMot' + x.id + '" maxlength="500" placeholder="Motivo" value="' + F.esc(x.reason || '') + '" style="margin-top:6px;padding:7px 10px;font-size:13px"></div>' +
          '<div class="v">' + X.k(x.value) + '<br><button class="lnk ro" data-act="sbRem" data-v="' + x.id + '" style="margin-top:6px">Remover</button></div></div>';
      }).join('') : '<div class="vazio2">Nenhuma seleção.</div>', 'duas inteiro');
    });
    if (window.standbyEvolucao) h += standbyEvolucao();
    return h;
  }
  function sbPorId(id) { return lista(st('sb').sel && st('sb').sel.items).filter(function (x) { return String(x.id) === String(id); })[0]; }
  function sbDepois(msg) { var s = st('sb'); if (msg) F.toast(msg); carregarSb(); s.op = null; opcoesSb(); if (window.carregar) carregar(true); }
  function sbAdd(v) {
    var s = st('sb'); if (!v) return;
    X.enviar('POST', '/logistics/standby/selections', { category: s.cat, item_value: v, reason: null }, 'A seleção foi alterada por outro usuário. Atualize a página.')
      .then(function () { sbDepois('Adicionado ao standby'); }).catch(function (e) { falhou(e); redesenhar(); });
  }
  function sbMotivo(id, txt) {
    var x = sbPorId(id); if (!x || (x.reason || '') === txt) return;
    X.enviar('PUT', '/logistics/standby/selections/' + id, { reason: txt, updated_at: x.updated_at }, 'A seleção foi alterada por outro usuário. Atualize a página.')
      .then(function (j) { if (j) { x.reason = j.reason; x.updated_at = j.updated_at; } F.toast('Motivo salvo'); }).catch(function (e) { falhou(e); carregarSb(); });
  }
  function sbRem(id) {
    var x = sbPorId(id); if (!x) return;
    X.modal('Remover do standby?', F.esc(x.item_value) + ' · ' + X.k(x.value), '', [['cancelar', 'Cancelar', 'cl'], ['sbRemOk', 'Remover', 'ro']]).setAttribute('data-n', id);
  }
  function sbRemOk() {
    var id = document.getElementById('mfundo').getAttribute('data-n'); X.ocupado('sbRemOk', true, 'Removendo…');
    X.enviar('DELETE', '/logistics/standby/selections/' + id).then(function () { X.fechar(); sbDepois('Removido do standby'); }).catch(function (e) { X.ocupado('sbRemOk', false); X.erroModal(e.message); });
  }
  function sbEnviar() {
    var sm = st('sb').sum || {};
    X.modal('Enviar soma para o Relatório?', 'Cria uma foto (snapshot) do standby de agora no Relatório do site.', '<div class="det">Standby: <b>' + F.brl(sm.combined_value) + '</b> · ' + X.int(sm.distinct_orders) + ' pedidos</div>',
      [['cancelar', 'Cancelar', 'cl'], ['sbEnviarOk', 'Enviar', 'ro']]);
  }
  function sbEnviarOk() {
    X.ocupado('sbEnviarOk', true, 'Enviando…');
    X.enviar('POST', '/logistics/report/snapshots').then(function (j) { X.fechar(); F.toast('Snapshot #' + (j && j.id != null ? j.id : '') + ' enviado ao Relatório.'); st('rel').snaps = null; if (window.carregar) carregar(true); })
      .catch(function (e) { X.ocupado('sbEnviarOk', false); X.erroModal(e.message); });
  }

  // =====================================================================
  // Relatório (snapshots e listas de produtos em produção / sem estoque)
  // =====================================================================
  function carregarRel() { var s = st('rel'); buscar(s, 'snaps', '/logistics/report/snapshots'); buscar(s, 'prods', '/logistics/report/products'); }
  function opcoesRel() { var s = st('rel'); buscar(s, 'op', '/logistics/report/products/options' + X.q({ limit: 50, search: (s.busca || '').trim() })); }
  function telaRel() {
    var s = st('rel'); if (s.snaps == null && !s._csnaps) carregarRel();
    if (s.op == null && !s._cop) opcoesRel();
    var h = '';
    h += bloco(s, 'snaps', function (sn) {
      var it = lista(sn.items); if (!it.length) return '<div class="vazio">Nenhum snapshot disponível. <button class="lnk" data-act="irAba" data-v="sb">Ir para Standby</button></div>';
      var atual = it.filter(function (x) { return String(x.id) === String(s.snap); })[0] || it[0];
      return '<label class="campo"><span>Histórico de snapshots</span>' + sel('relSnap', it.map(function (x) { return [x.id, '#' + x.id + ' · ' + X.dh(x.created_at)]; }), atual.id) + '</label>' +
        X.k4([['PEND no snapshot', X.k(atual.pending_total_at_snapshot)], ['Standby', X.k(atual.standby_value), '', 'lar'], ['PEND da equipe', X.k(atual.team_pending)], ['Pedidos no Standby', X.int(atual.standby_distinct_orders)]]) +
        '<p class="cs" style="margin:-4px 0 8px">Enviado em ' + X.dh(atual.created_at) + ' por ' + F.esc(atual.created_by || '—') + '. Snapshot imutável.</p>' +
        '<button class="btn cl" data-act="relPng" style="width:100%;margin-bottom:12px">' + F.ic('imagem') + ' Gerar imagem do Relatório (PNG)</button>';
    });
    h += '<div class="card inteiro"><p class="ct">Listas operacionais de produtos</p><p class="cs">Adicione um produto da PEND em "Em produção" ou "Sem estoque"</p><input class="inp" id="relBusca" placeholder="Buscar produto" value="' + F.esc(s.busca || '') + '" style="margin-bottom:8px">' +
      bloco(s, 'op', function (o) { var it = lista(o.items); return it.length ? sel('relProd', it, s.prodSel, 'Selecione para adicionar') : '<div class="vazio2">Nenhuma sugestão encontrada.</div>'; }) +
      '<div class="acoes" style="justify-content:flex-start"><button class="btn az" data-act="relAdd" data-v="IN_PRODUCTION">＋ Em produção</button><button class="btn pe" data-act="relAdd" data-v="OUT_OF_STOCK">＋ Sem estoque</button></div></div>';
    h += bloco(s, 'prods', function (p) {
      var it = lista(p.items), sub = {}; lista(p.subtotals).forEach(function (x) { sub[x.status] = x; });
      return ['IN_PRODUCTION', 'OUT_OF_STOCK'].map(function (stt) {
        var l = it.filter(function (x) { return x.status === stt; }), sb = sub[stt] || {};
        return X.card(RELST[stt], 'Subtotal atual: ' + F.brl(sb.value) + ' · ' + X.int(sb.distinct_products) + ' produtos', l.length ? l.map(function (x) {
          return '<div class="lin"><div class="c"><b>' + F.esc(x.product) + '</b><span>' + qtd(x.quantity) + ' un · ' + X.k(x.value) + ' · ' + X.int(x.distinct_orders) + ' pedidos</span>' + (x.unit_value != null ? '<span>Valor unitário: ' + F.brl(x.unit_value) + '</span>' : '') +
            (x.is_active ? '' : '<span style="color:var(--tx-laranja);font-weight:600">Fora da PEND atual</span>') +
            '<div class="ac2"><button class="lnk" data-act="relMover" data-v="' + x.id + '">Mover para ' + RELST[stt === 'IN_PRODUCTION' ? 'OUT_OF_STOCK' : 'IN_PRODUCTION'] + '</button><button class="lnk ro" data-act="relRem" data-v="' + x.id + '">Remover</button></div></div></div>';
        }).join('') : '<div class="vazio2">Nenhum produto classificado.</div>');
      }).join('');
    });
    return h;
  }
  function relPorId(id) { return lista(st('rel').prods && st('rel').prods.items).filter(function (x) { return String(x.id) === String(id); })[0]; }
  function relDepois(m) { F.toast(m); var s = st('rel'); buscar(s, 'prods', '/logistics/report/products'); s.op = null; opcoesRel(); }
  function relAdd(status) {
    var p = X.val('relProd'); if (!p) { F.toast('Escolha um produto na lista'); return; }
    X.enviar('POST', '/logistics/report/products', { product: p, status: status }).then(function () { st('rel').prodSel = ''; relDepois('Adicionado em ' + RELST[status]); }).catch(falhou);
  }
  function relMover(id) {
    var x = relPorId(id); if (!x) return; var novo = x.status === 'IN_PRODUCTION' ? 'OUT_OF_STOCK' : 'IN_PRODUCTION';
    X.enviar('PUT', '/logistics/report/products/' + id, { status: novo, updated_at: x.updated_at }).then(function () { relDepois('Movido para ' + RELST[novo]); }).catch(function (e) { falhou(e); relDepois(''); });
  }
  function relRem(id) {
    var x = relPorId(id); if (!x) return;
    X.modal('Remover da lista?', F.esc(x.product) + ' · ' + RELST[x.status], '', [['cancelar', 'Cancelar', 'cl'], ['relRemOk', 'Remover', 'ro']]).setAttribute('data-n', id);
  }
  function relRemOk() {
    var id = document.getElementById('mfundo').getAttribute('data-n'); X.ocupado('relRemOk', true, 'Removendo…');
    X.enviar('DELETE', '/logistics/report/products/' + id).then(function () { X.fechar(); relDepois('Removido da lista'); }).catch(function (e) { X.ocupado('relRemOk', false); X.erroModal(e.message); });
  }

  // =====================================================================
  // Faturamento: Diário (com regras próprias) e Relatório pedido → NF (com exclusões)
  // =====================================================================
  function telaFat() {
    var s = st('fat'); s.sub = s.sub || 'dia';
    var h = X.abas([['dia', 'Faturamento Diário'], ['nf', 'Relatório (pedido → NF)']], s.sub, 'fsub').replace(/data-fsub=/g, 'data-act="fatSub" data-v=');
    return h + (s.sub === 'dia' ? telaDia() : telaNf());
  }
  // ---- Diário ----
  function urlDia() {
    var s = st('dia'), f = s.f || {};
    return '/logistics/billing/daily' + X.q({ start_date: f.ini, end_date: f.fim, customer_code: f.cli, city: f.cid, seller: f.ven, order_type: f.tipo, selected_date: s.dia });
  }
  function carregarDia() { var s = st('dia'); return buscar(s, 'd', urlDia()); }
  function telaDia() {
    var s = st('dia'); s.f = s.f || {};
    if (s.op == null && !s._cop) buscar(s, 'op', '/logistics/billing/daily/options');
    if (s.d == null && !s._cd) carregarDia();
    if (s.ex == null && !s._cex) buscar(s, 'ex', '/logistics/billing/daily/exclusions');
    var h = '', op = s.op || {}, f = s.f;
    if (window.faturamentoHoje) h += faturamentoHoje();
    if (!h) h += '<div class="acoes" style="justify-content:flex-start;margin:0 0 10px"><button class="btn ro" data-act="diaPng">' + F.ic('imagem') + ' Gerar imagem do faturamento (PNG)</button></div>';
    h += '<details class="card"' + (s.abreF ? ' open' : '') + ' id="diaFiltros"><summary class="ct" style="cursor:pointer">Filtros</summary>' +
      '<div class="sugs" style="margin-top:10px">' + [['hoje', 'Hoje'], ['7', 'Últimos 7 dias'], ['mes', 'Este mês'], ['ant', 'Mês passado']].map(function (p) { return '<button data-act="diaPer" data-v="' + p[0] + '"' + (s.per === p[0] ? ' class="on"' : '') + '>' + p[1] + '</button>'; }).join('') + '</div><div class="sub2">' +
      X.campo('Data inicial', '<input type="date" id="diaIni" value="' + F.esc(f.ini || '') + '"' + (op.minimum_date ? ' min="' + op.minimum_date + '"' : '') + (op.maximum_date ? ' max="' + op.maximum_date + '"' : '') + '>') +
      X.campo('Data final', '<input type="date" id="diaFim" value="' + F.esc(f.fim || '') + '"' + (op.minimum_date ? ' min="' + op.minimum_date + '"' : '') + (op.maximum_date ? ' max="' + op.maximum_date + '"' : '') + '>') + '</div>' +
      X.campo('Cliente', '<select id="diaCli">' + X.opcoes(lista(op.customers).map(function (c) { return [c.customer_code, (c.customer_name || 'Sem nome') + ' · cód. ' + c.customer_code]; }), f.cli, 'Todos') + '</select>') +
      '<div class="sub2 t3">' + X.campo('Cidade', '<select id="diaCid">' + X.opcoes(lista(op.cities), f.cid, 'Todas') + '</select>') + X.campo('Vendedor', '<select id="diaVen">' + X.opcoes(lista(op.sellers), f.ven, 'Todos') + '</select>') +
      X.campo('Tipo de operação', '<select id="diaTipo">' + X.opcoes(lista(op.order_types), f.tipo, 'Todos') + '</select>') + '</div>' +
      '<button class="btn cl mini" data-act="diaLimpar">Limpar filtros</button></details>';
    h += bloco(s, 'd', function (d) {
      var dias = lista(d.days).slice().sort(function (a, b) { return a.invoice_date < b.invoice_date ? -1 : 1; }), dia = d.selected_day || d.latest_day, r = '';
      // quanto faturou nas datas escolhidas (soma dos dias do período filtrado)
      var somaP = dias.reduce(function (a, x) { return a + F.n(x.total_value); }, 0), pedP = dias.reduce(function (a, x) { return a + F.n(x.order_count); }, 0), fp = s.f || {};
      var ini = fp.ini || (dias[0] && dias[0].invoice_date), fim = fp.fim || (dias.length && dias[dias.length - 1].invoice_date);
      r += '<div class="card hero"><div class="lb">Faturado no período' + (ini ? ' · ' + F.dataBR(ini) + ' a ' + F.dataBR(fim) : '') + '</div><div class="v">' + X.brl0(somaP) + '</div><div class="s"><b>' + X.int(pedP) + '</b> pedidos em <b>' + dias.length + '</b> dia' + (dias.length === 1 ? '' : 's') + ' com faturamento</div></div>';
      r += X.k4([['Média diária faturada', X.k(d.daily_average)], ['Dia mais recente', d.latest_day ? X.k(d.latest_day.total_value) : '—', d.latest_day ? F.dataBR(d.latest_day.invoice_date) + ' · ' + X.int(d.latest_day.order_count) + ' pedidos' : ''],
        ['Regras ativas', X.int(d.active_exclusion_rules), 'só deste indicador'], ['Pedidos excluídos', X.int(d.excluded_orders_count)]]);
      var ult = dias.slice(-30);
      if (ult.length) r += X.card('Faturamento diário (R$)', 'Últimos ' + ult.length + ' dias com faturamento · toque num dia abaixo para ver o detalhe', X.colunas(ult.map(function (x) { return F.n(x.total_value); }), function (i) { return i % 5 === 0 || i === ult.length - 1 ? X.dm(ult[i].invoice_date) : ''; },
        F.n(d.daily_average), 'média ' + X.k(d.daily_average) + '/dia', ult.map(function (x) { return dia && x.invoice_date === dia.invoice_date ? 'var(--rosa)' : 'var(--azul)'; }),
        ult.map(function (x) { return '<b>' + F.dataBR(x.invoice_date) + '</b><br>' + F.brl(x.total_value) + (x.order_count != null ? '<br>' + X.int(x.order_count) + ' pedidos' : ''); })));
      if (dia) {
        var idx = dias.map(function (x) { return x.invoice_date; }).indexOf(dia.invoice_date);
        r += '<div class="card"><div style="display:flex;gap:8px;align-items:center"><button class="btn cl mini" data-act="diaIr" data-v="' + (idx > 0 ? dias[idx - 1].invoice_date : '') + '"' + (idx > 0 ? '' : ' disabled') + '>‹</button>' +
          sel('diaSel', dias.slice().reverse().map(function (x) { return [x.invoice_date, F.dataBR(x.invoice_date) + ' · ' + X.k(x.total_value)]; }), dia.invoice_date) +
          '<button class="btn cl mini" data-act="diaIr" data-v="' + (idx >= 0 && idx < dias.length - 1 ? dias[idx + 1].invoice_date : '') + '"' + (idx >= 0 && idx < dias.length - 1 ? '' : ' disabled') + '>›</button></div>' +
          '<div class="hero" style="margin-top:12px"><div class="lb">Dia selecionado · ' + F.dataBR(dia.invoice_date) + '</div><div class="v">' + X.brl0(dia.total_value) + '</div><div class="s"><b>' + X.int(dia.order_count) + '</b> pedidos faturados · ' + lista(dia.types).length + ' tipos</div></div>' +
          '<p class="ct" style="margin-top:14px">Resumo por tipo de operação</p>' + lista(dia.types).map(function (t, i) {
            var k = dia.invoice_date + '|' + i, ab = s.abT && s.abT[k];
            return '<div class="lin" data-act="diaTipoAb" data-v="' + F.esc(k) + '" style="cursor:pointer"><div class="c"><b>' + F.esc(t.order_type_label) + '</b><span>' + X.int(t.order_count) + ' pedidos · ' + Math.round(F.n(t.day_percentage)) + '% do dia · ' + (ab ? 'ocultar' : 'ver pedidos') + '</span>' +
              (ab ? '<div class="itens2">' + lista(t.orders).map(function (o) { return '<div class="row"><span>' + F.esc(o.customer_name || '—') + '<br><small style="color:var(--tx3)">Pedido ' + F.esc(o.order_number) + ' · NF ' + F.esc(o.invoice_number) + (o.city_name ? ' · ' + F.esc(o.city_name) : '') + (o.carrier_name ? ' · ' + F.esc(o.carrier_name) : '') + '</small></span><b>' + brl(o.order_value) + '</b></div>'; }).join('') + '</div>' : '') +
              '</div><div class="v">' + X.k(t.value) + '</div></div>';
          }).join('') + '</div>';
      } else r += '<div class="vazio">Nenhum faturamento encontrado.</div>';
      return r;
    });
    // regras deste indicador
    h += bloco(s, 'ex', function (ex) {
      var exc = {}; lista(ex.excluded_order_types).forEach(function (t) { exc[t.order_type_code] = 1; });
      var buscaC = (s.buscaCli || '').trim().toLowerCase(), clis = lista(op.customers).filter(function (c) { return !buscaC || ((c.customer_name || '') + ' ' + c.customer_code).toLowerCase().indexOf(buscaC) >= 0; }).slice(0, 80);
      return X.card('Regras de inclusão/exclusão', 'Só deste indicador (não mexe no Relatório Faturamento)',
        '<p class="ct" style="font-size:13.5px;margin-top:6px">Clientes excluídos aqui</p><input class="inp" id="diaBuscaCli" placeholder="Busque por nome ou código" value="' + F.esc(s.buscaCli || '') + '" style="margin:6px 0">' +
        '<div style="display:flex;gap:8px">' + sel('diaAddCli', clis.map(function (c) { return [c.customer_code, (c.customer_name || 'Sem nome') + ' · cód. ' + c.customer_code]; }), '', 'Selecione...') + '<button class="btn ro" data-act="diaAddCli">' + rotMulti(s, 'diaAddCli', 'Adicionar', 'Adicionar') + '</button></div>' + chipsMulti(s, 'diaAddCli') +
        barraRem(s, 'dia:customers', lista(ex.excluded_customers).map(function (c) { return String(c.customer_code); })) +
        lista(ex.excluded_customers).map(function (c) { return '<div class="x" style="display:flex;align-items:center;gap:8px;padding:8px 0;border-top:1px solid var(--ln);font-size:13px">' + ckRem(s, 'dia:customers', c.customer_code) + '<span style="flex:1">' + F.esc(c.customer_name || 'Sem nome') + ' · cód. ' + F.esc(c.customer_code) + '</span><button class="lnk ro" data-act="diaRem" data-t="customers" data-v="' + F.esc(c.customer_code) + '">Remover</button></div>'; }).join('') +
        '<p class="ct" style="font-size:13.5px;margin-top:14px">Tipos incluídos/excluídos aqui</p>' +
        '<div style="display:flex;gap:8px;margin-top:6px">' + sel('diaAddTipo', lista(op.exclusion_order_types).filter(function (t) { return !exc[t.order_type_code]; }).map(function (t) { return [t.order_type_code, t.order_type_label]; }), '', 'Selecione...') + '<button class="btn ro" data-act="diaAddTipo">' + rotMulti(s, 'diaAddTipo', 'Adicionar', 'Adicionar') + '</button></div>' + chipsMulti(s, 'diaAddTipo') +
        barraRem(s, 'dia:order-types', lista(ex.excluded_order_types).map(function (t) { return String(t.order_type_code); })) +
        lista(ex.excluded_order_types).map(function (t) { return '<div style="display:flex;align-items:center;gap:8px;padding:8px 0;border-top:1px solid var(--ln);font-size:13px">' + ckRem(s, 'dia:order-types', t.order_type_code) + '<span style="flex:1">' + F.esc(t.order_type_label) + '</span><button class="lnk ro" data-act="diaRem" data-t="order-types" data-v="' + F.esc(t.order_type_code) + '">Remover</button></div>'; }).join(''));
    });
    return h;
  }
  function diaDepois(m) { var s = st('dia'); F.toast(m); buscar(s, 'ex', '/logistics/billing/daily/exclusions'); carregarDia(); }
  function diaAdd(tipo) {
    var id = tipo === 'customers' ? 'diaAddCli' : 'diaAddTipo', vals = valoresMulti(id); if (!vals.length) { F.toast('Escolha na lista primeiro'); return; }
    emSerie(vals, function (v) { return X.enviar('POST', '/logistics/billing/daily/exclusions/' + tipo, tipo === 'customers' ? { customer_code: v } : { order_type_code: v }); })
      .then(function (r) { st('dia').mc[id] = []; diaDepois(vals.length === 1 && r.ok ? 'Regra adicionada' : msgSerie(r, 'adicionados')); });
  }
  function diaRem(tipo, v) { X.enviar('DELETE', '/logistics/billing/daily/exclusions/' + tipo + '/' + encodeURIComponent(v)).then(function () { diaDepois('Regra removida'); }).catch(falhou); }
  function diaFiltro() {
    var s = st('dia'); s.f = { ini: X.val('diaIni'), fim: X.val('diaFim'), cli: X.val('diaCli'), cid: X.val('diaCid'), ven: X.val('diaVen'), tipo: X.val('diaTipo') };
    if (s.f.ini && s.f.fim && s.f.ini > s.f.fim) { F.toast('A data inicial é depois da final'); return; }
    s.dia = ''; s.per = ''; s.abreF = true; carregarDia();
  }
  // ---- Relatório pedido → NF ----
  var ORD_NF = [['order_date', 'Data'], ['order_number', 'Pedido'], ['customer', 'Cliente'], ['city', 'Cidade'], ['order_type', 'Tipo'], ['order_value', 'Valor'], ['pending_days', 'Dias em pendência']];
  function urlNf() {
    var s = st('nf'), f = s.f || {};
    return '/logistics/billing/report' + X.q({ page: s.pag || 1, page_size: 50, sort_by: s.ord || 'order_date', sort_direction: s.dir || 'asc', start_date: f.ini, end_date: f.fim, customer: f.cli, city: f.cid, seller: f.ven, order_type: f.tipo, analytical_status: f.st, search: (s.busca || '').trim() });
  }
  function carregarNf() { buscar(st('nf'), 'd', urlNf()); }
  function telaNf() {
    var s = st('nf'); s.f = s.f || {};
    if (s.op == null && !s._cop) buscar(s, 'op', '/logistics/billing/report/options');
    if (s.d == null && !s._cd) carregarNf();
    if (s.ex == null && !s._cex) buscar(s, 'ex', '/logistics/billing/report/exclusions');
    var op = s.op || {}, f = s.f, h = '';
    h += '<details class="card"' + (s.abreF ? ' open' : '') + '><summary class="ct" style="cursor:pointer">Filtros</summary><div class="sub2" style="margin-top:10px">' +
      X.campo('Data inicial', '<input type="date" id="nfIni" value="' + F.esc(f.ini || '') + '">') + X.campo('Data final', '<input type="date" id="nfFim" value="' + F.esc(f.fim || '') + '">') + '</div>' +
      '<div class="sub2">' + X.campo('Cliente', '<select id="nfCli">' + X.opcoes(lista(op.customers), f.cli, 'Todos') + '</select>') + X.campo('Cidade', '<select id="nfCid">' + X.opcoes(lista(op.cities), f.cid, 'Todas') + '</select>') + '</div>' +
      '<div class="sub2 t3">' + X.campo('Vendedor', '<select id="nfVen">' + X.opcoes(lista(op.sellers), f.ven, 'Todos') + '</select>') + X.campo('Tipo', '<select id="nfTipo">' + X.opcoes(lista(op.order_types), f.tipo, 'Todos') + '</select>') +
      X.campo('Status', '<select id="nfSt">' + X.opcoes(lista(op.analytical_statuses).map(function (x) { return [x, STATUS_NF[x] || x]; }), f.st, 'Todos') + '</select>') + '</div>' +
      '<button class="btn cl mini" data-act="nfLimpar">Limpar filtros</button></details>';
    // regras de exclusão
    h += bloco(s, 'ex', function (ex) {
      var sug = lista(s.sug && s.sug.items);
      return '<details class="card"' + (s.abreEx ? ' open' : '') + ' id="nfEx"><summary class="ct" style="cursor:pointer">Regras de exclusão <span class="cs" style="font-weight:500">· ' + X.int(s.d && s.d.summary && s.d.summary.active_exclusion_rules) + ' regras ativas · ' + X.int(s.d && s.d.summary && s.d.summary.excluded_orders_count) + ' pedidos excluídos</span></summary>' +
        '<p class="ct" style="font-size:13.5px;margin-top:10px">Pedido específico</p><input class="inp" id="nfPedBusca" placeholder="Digite o pedido" value="' + F.esc(s.pedBusca || '') + '" style="margin:6px 0">' +
        (sug.length ? sel('nfPedSel', sug.map(function (o) { return [o.order_number, o.order_number + (o.customer_name ? ' · ' + o.customer_name : '')]; }), s.pedSel, 'Escolha o pedido') : (s.pedBusca ? '<div class="vazio2">Nenhum pedido encontrado.</div>' : '')) +
        '<input class="inp" id="nfPedMot" placeholder="Motivo" value="' + F.esc(s.pedMot || '') + '" style="margin:6px 0"><button class="btn ro" data-act="nfExPed">Excluir pedido</button>' +
        '<p class="ct" style="font-size:13.5px;margin-top:14px">Cliente</p><div style="display:flex;gap:8px;margin-top:6px">' + sel('nfExCli', lista(op.exclusion_customers).map(function (c) { return [c.customer_code, (c.customer_name || 'Sem nome') + ' · cód. ' + c.customer_code]; }), '', 'Selecione') + '<button class="btn ro" data-act="nfExCli">' + rotMulti(s, 'nfExCli', 'Excluir cliente', 'Excluir clientes') + '</button></div>' + chipsMulti(s, 'nfExCli') +
        '<p class="ct" style="font-size:13.5px;margin-top:14px">Tipo de operação</p><div style="display:flex;gap:8px;margin-top:6px">' + sel('nfExTipo', lista(op.exclusion_order_types).map(function (t) { return [t.order_type_code, t.order_type_label]; }), '', 'Selecione') + '<button class="btn ro" data-act="nfExTipo">' + rotMulti(s, 'nfExTipo', 'Excluir tipo', 'Excluir tipos') + '</button></div>' + chipsMulti(s, 'nfExTipo') +
        '<p class="ct" style="font-size:13.5px;margin-top:16px">Pedidos excluídos</p>' + barraRem(s, 'nf:orders', lista(ex.excluded_orders).map(function (o) { return String(o.order_number); })) + (lista(ex.excluded_orders).map(function (o) { return '<div class="lin">' + ckRem(s, 'nf:orders', o.order_number) + '<div class="c"><b>' + F.esc(o.order_number) + ' · ' + F.esc(o.customer_name || '—') + '</b><span>' + F.esc(o.reason) + ' · Atualizado em ' + X.dh(o.updated_at) + '</span></div><button class="lnk ro" data-act="nfRem" data-t="orders" data-v="' + F.esc(o.order_number) + '">Remover</button></div>'; }).join('') || '<div class="vazio2">Nenhum.</div>') +
        '<p class="ct" style="font-size:13.5px;margin-top:12px">Clientes excluídos</p>' + barraRem(s, 'nf:customers', lista(ex.excluded_customers).map(function (c) { return String(c.customer_code); })) + (lista(ex.excluded_customers).map(function (c) { return '<div class="lin">' + ckRem(s, 'nf:customers', c.customer_code) + '<div class="c"><b>' + F.esc(c.customer_name || 'Sem nome') + '</b><span>cód. ' + F.esc(c.customer_code) + '</span></div><button class="lnk ro" data-act="nfRem" data-t="customers" data-v="' + F.esc(c.customer_code) + '">Remover</button></div>'; }).join('') || '<div class="vazio2">Nenhum.</div>') +
        '<p class="ct" style="font-size:13.5px;margin-top:12px">Tipos excluídos</p>' + barraRem(s, 'nf:order-types', lista(ex.excluded_order_types).map(function (t) { return String(t.order_type_code); })) + (lista(ex.excluded_order_types).map(function (t) { return '<div class="lin">' + ckRem(s, 'nf:order-types', t.order_type_code) + '<div class="c"><b>' + F.esc(t.order_type_label) + '</b></div><button class="lnk ro" data-act="nfRem" data-t="order-types" data-v="' + F.esc(t.order_type_code) + '">Remover</button></div>'; }).join('') || '<div class="vazio2">Nenhum.</div>') +
        '</details>';
    });
    h += bloco(s, 'd', function (d) {
      var sm = d.summary || {}, r = '', velho = sm.oldest_pending_order;
      r += X.k4([['Total pedidos', X.int(sm.total_orders)], ['Faturados', X.int(sm.billed_orders), '', 'pos'], ['Pendentes', X.int(sm.pending_orders), '', 'lar'], ['Taxa de faturamento', F.um(F.n(sm.billing_rate) * 100, 1) + '%', X.int(sm.cancelled_orders) + ' cancelados']]);
      r += X.k4([['Tempo médio até faturar', sm.average_billing_days_calendar != null ? F.um(F.n(sm.average_billing_days_calendar), 1) + ' dias' : '—', 'dias corridos'], ['Tempo máximo até faturar', sm.maximum_billing_days_calendar != null ? sm.maximum_billing_days_calendar + ' dias' : '—', 'dias corridos'],
        ['Tempo médio em pendência', sm.average_pending_days != null ? F.um(F.n(sm.average_pending_days), 1) + ' dias' : '—', 'dias corridos'], ['Pendente mais antigo', velho ? velho.pending_days + ' dias' : '—', velho ? 'Pedido ' + F.esc(velho.order_number) + ' · ' + F.esc(velho.customer_name || '') : '', velho ? 'neg' : '']]);
      var sd = lista(d.status_distribution), td = lista(d.order_type_distribution);
      if (sd.length) r += X.card('Status dos pedidos', '', X.barras(sd.map(function (x) { return [x.label, x.count]; }), 'var(--azul)', X.int));
      if (td.length) r += X.card('Por tipo de operação', '', X.barras(td.map(function (x) { return [x.label, x.count]; }), 'var(--violeta)', X.int));
      r += '<div class="card"><p class="ct">Pedidos pendentes há mais tempo</p><p class="cs">Pedidos mais antigos primeiro</p><input class="inp" id="nfBusca" placeholder="Buscar pedido ou cliente" value="' + F.esc(s.busca || '') + '" style="margin-bottom:8px">' +
        '<div class="sub2">' + sel('nfOrd', ORD_NF, s.ord || 'order_date') + sel('nfDir', [['asc', 'Crescente'], ['desc', 'Decrescente']], s.dir || 'asc') + '</div>' +
        (lista(d.pending_items).map(function (o) { return '<div class="lin"><div class="c"><b>' + F.esc(o.customer_name || '—') + '</b><span>Pedido ' + F.esc(o.order_number) + ' · ' + F.dataBR(o.order_date) + (o.city_name ? ' · ' + F.esc(o.city_name) : '') + '</span><span>' + F.esc(o.order_type_label) + '</span></div><div class="v">' + (o.order_value != null ? brl(o.order_value) : '—') + '<small>' + (o.pending_days != null ? o.pending_days + ' dias' : '') + '</small></div></div>'; }).join('') || '<div class="vazio2">Nenhum pedido pendente.</div>') +
        X.pag('nf', d.page, d.total_pending_pages, X.int(d.total_pending_items) + ' pedidos') + '</div>';
      return r;
    });
    return h;
  }
  function nfDepois(m) { var s = st('nf'); F.toast(m); s.abreEx = true; buscar(s, 'ex', '/logistics/billing/report/exclusions'); carregarNf(); }
  function nfEx(tipo) {
    var s = st('nf'), corpo;
    if (tipo === 'orders') {
      var n = X.val('nfPedSel'), mot = X.val('nfPedMot').trim();
      if (!n) { F.toast('Escolha o pedido na lista'); return; } if (!mot) { F.toast('Informe o motivo da exclusão do pedido.'); return; }
      corpo = { order_number: n, reason: mot };
    } else {
      var id = tipo === 'customers' ? 'nfExCli' : 'nfExTipo', vals = valoresMulti(id);
      if (!vals.length) { F.toast(tipo === 'customers' ? 'Escolha o cliente' : 'Escolha o tipo'); return; }
      emSerie(vals, function (v) { return X.enviar('POST', '/logistics/billing/report/exclusions/' + tipo, tipo === 'customers' ? { customer_code: v } : { order_type_code: v }); })
        .then(function (r) { s.mc[id] = []; nfDepois(vals.length === 1 && r.ok ? 'Exclusão salva no site' : msgSerie(r, 'excluídos')); });
      return;
    }
    X.enviar('POST', '/logistics/billing/report/exclusions/' + tipo, corpo).then(function () { if (tipo === 'orders') { s.pedBusca = ''; s.pedMot = ''; s.pedSel = ''; s.sug = null; } nfDepois('Exclusão salva no site'); }).catch(falhou);
  }
  function nfRem(tipo, v) { X.enviar('DELETE', '/logistics/billing/report/exclusions/' + tipo + '/' + encodeURIComponent(v)).then(function () { nfDepois('Exclusão removida'); }).catch(falhou); }
  function nfFiltro() {
    var s = st('nf'); s.f = { ini: X.val('nfIni'), fim: X.val('nfFim'), cli: X.val('nfCli'), cid: X.val('nfCid'), ven: X.val('nfVen'), tipo: X.val('nfTipo'), st: X.val('nfSt') };
    s.pag = 1; s.abreF = true; carregarNf();
  }

  // =====================================================================
  // Conferência
  // =====================================================================
  function urlConf() { var s = st('conf'), f = s.f || {}; return '/logistics/conference' + X.q({ start_date: f.ini, end_date: f.fim, conference_user: f.us, conference_status: f.cs, billing_status: f.bs, order_status: f.os, include_cancelled_in_indicators: f.canc === false ? 'false' : 'true', search: (s.busca || '').trim(), page: s.pag || 1, page_size: 50 }); }
  function carregarConf() { buscar(st('conf'), 'd', urlConf()); }
  function telaConf() {
    var s = st('conf'); s.f = s.f || {};
    if (s.op == null && !s._cop) buscar(s, 'op', '/logistics/conference/options');
    if (s.d == null && !s._cd) carregarConf();
    var op = s.op || {}, f = s.f, h = '', mn = op.minimum_date ? String(op.minimum_date).slice(0, 10) : '', mx = op.maximum_date ? String(op.maximum_date).slice(0, 10) : '';
    h += '<details class="card"' + (s.abreF ? ' open' : '') + '><summary class="ct" style="cursor:pointer">Filtros</summary><div class="sub2" style="margin-top:10px">' +
      X.campo('Data inicial', '<input type="date" id="cfIni" value="' + F.esc(f.ini || '') + '"' + (mn ? ' min="' + mn + '"' : '') + (mx ? ' max="' + mx + '"' : '') + '>') +
      X.campo('Data final', '<input type="date" id="cfFim" value="' + F.esc(f.fim || '') + '"' + (mn ? ' min="' + mn + '"' : '') + (mx ? ' max="' + mx + '"' : '') + '>') + '</div>' +
      '<div class="sub2 t3">' + X.campo('Conferente', '<select id="cfUs">' + X.opcoes(lista(op.conference_users).map(String), f.us, 'Todos') + '</select>') +
      X.campo('Conferência', '<select id="cfCs">' + X.opcoes(lista(op.conference_statuses).map(function (x) { return [x, CONF[x] || x]; }), f.cs, 'Todos') + '</select>') +
      X.campo('Faturamento', '<select id="cfBs">' + X.opcoes(lista(op.billing_statuses).map(function (x) { return [x, FATS[x] || x]; }), f.bs, 'Todos') + '</select>') + '</div>' +
      '<div class="sub2">' + X.campo('Situação do pedido', '<select id="cfOs">' + X.opcoes(lista(op.order_statuses).map(function (x) { return [x, SITP[x] || x]; }), f.os, 'Todos') + '</select>') +
      '<label style="display:flex;flex-direction:row;align-items:center;gap:8px;align-self:end;padding:0 0 12px;font-size:13px;font-weight:600;color:var(--tx2);cursor:pointer"><input type="checkbox" id="cfCanc"' + (f.canc === false ? '' : ' checked') + ' style="width:18px;height:18px;flex:0 0 auto;margin:0"><span>Incluir pedidos cancelados nos indicadores</span></label></div>' +
      '<p class="cs">O período considera a data do pedido.</p><button class="btn cl mini" data-act="cfLimpar">Limpar filtros</button></details>';
    h += '<input class="busca" id="cfBusca" placeholder="Pedido, cliente ou código" value="' + F.esc(s.busca || '') + '">';
    h += bloco(s, 'd', function (d) {
      var o = d.overview || {}, r = '';
      r += X.k4([['Conferências finalizadas', X.int(o.finalized), '', 'pos'], ['Em conferência', X.int(o.in_progress), '', 'lar'], ['Conferidos não faturados', X.int(o.finalized_not_billed), '', F.n(o.finalized_not_billed) ? 'neg' : ''], ['Sem registro de conferência', X.int(o.without_conference_record)],
        ['Tempo médio', X.tempo(o.average_duration_seconds)], ['Tempo mediano', X.tempo(o.median_duration_seconds)]]);
      var pr = lista(d.productivity);
      if (pr.length) r += X.card('Produtividade por conferente', 'Pedidos finalizados · tempo médio · mediana', X.barras(pr.map(function (p) { return [p.conference_user_name || p.conference_user_code || '—', F.n(p.finalized_orders), null, X.tempo(p.average_duration_seconds) + ' · med. ' + X.tempo(p.median_duration_seconds)]; }), 'var(--verde)', X.int));
      r += X.card('Pedidos', X.int(d.total_orders) + ' pedidos', (lista(d.orders).map(function (p) {
        var cs = p.conference_status, bs = p.billing_status;
        return '<div class="lin"><div class="c"><b>' + F.esc(p.customer_name || '—') + '</b><span>Pedido ' + F.esc(p.order_number) + ' · ' + F.dataBR(p.order_date) + (p.conference_lot ? ' · lote ' + F.esc(p.conference_lot) : '') + '</span>' +
          '<span>' + F.esc(p.conference_user_name || '') + (p.conference_start_at ? ' · ' + X.dh(p.conference_start_at) + (p.conference_end_at ? ' → ' + X.dh(p.conference_end_at) : '') : '') + '</span>' +
          (p.order_status ? '<span class="bdg' + (p.order_status === 'CANCELADO' ? ' ro' : '') + '">' + F.esc(p.order_status_label || SITP[p.order_status] || p.order_status) + '</span>' : '') + (cs ? '<span class="bdg ' + (cs === 'FINALIZADA' ? 'vd' : cs === 'EM_ANDAMENTO' ? 'la' : '') + '">' + F.esc(CONF[cs] || cs) + '</span>' : '') + (bs ? '<span class="bdg ' + (bs === 'FATURADO' ? 'az' : 'ro') + '">' + F.esc(FATS[bs] || bs) + (p.invoice_number ? ' · NF ' + F.esc(p.invoice_number) : '') + '</span>' : '') +
          '</div><div class="v">' + X.tempo(p.conference_duration_seconds) + '</div></div>';
      }).join('') || '<div class="vazio2">Nenhum pedido encontrado.</div>') + X.pag('conf', d.page, d.total_pages));
      return r;
    });
    return h;
  }


  // =====================================================================
  // Impressão de pedidos (separação) — igual ao site (/logistics/printing):
  // painel geral, pedidos por etapa, selecionar e imprimir as folhas, agrupar, bloquear item, liberar e "não imprimir" rede.
  // O site demora ~40 s para montar a lista: abre com a última e troca quando chega.
  // =====================================================================
  var ETAPAS = { imprimir: ['Para imprimir', 'ro'], travado: ['Item parado', 'ro'], impresso: ['Impresso', 'az'], conferencia: ['Em conferência', 'la'], conferido: ['Conferido', 'vi'], faturado: ['Faturado', 'vd'] };
  // Passo a passo do pedido: junta a Impressão com a Separação de Pedidos (quem está separando, parado ou já separou).
  var PASSOS = [['imprimir', 'Para impressão', 'ro'], ['impresso', 'Impresso', 'az'], ['sep', 'Em separação', 'vi'], ['parado', 'Parado', 'ro'], ['separado', 'Separado · falta conferir', 'la'], ['fim', 'Conferido ou faturado', 'vd']];
  /** Última separação (não cancelada) de cada pedido. */
  function runsPorPedido() {
    var s = st('imp'), r = s.runs; if (!r) return {};
    if (s._rpp && s._rppDe === r) return s._rpp;
    var m = {}; lista(r.runs).forEach(function (x) { if (x.status === 'cancelado') return; lista(x.order_numbers).forEach(function (n) { n = String(n); if (!m[n] || String(x.started_at) > String(m[n].started_at)) m[n] = x; }); });
    s._rpp = m; s._rppDe = r; return m;
  }
  function passo(o, rp) {
    if (o.st === 'conferido' || o.st === 'faturado') return 'fim';
    var r = (rp || runsPorPedido())[o.n];
    if (r && r.status === 'separando') return 'sep';
    if (r && r.status === 'parado') return 'parado';
    if ((r && r.status === 'conferencia') || o.st === 'conferencia') return 'separado';
    return o.st === 'impresso' ? 'impresso' : 'imprimir';
  }
  function noPasso(et) { var rp = runsPorPedido(); return function (o) { return passo(o, rp) === et; }; }
  // com a Impressão aberta, confere a Separação a cada 1 min (quem começou, parou ou terminou)
  setInterval(function () { if (impNaTela() && st('imp').d && !document.hidden && !(X.siteSobrecarregado && X.siteSobrecarregado(180000))) carregarRuns(); }, 3 * 60000);   // de 3 em 3 min e não quando o site está sobrecarregado
  // com a Impressão aberta, a lista se atualiza sozinha quando passa de 5 min (evita confirmar em cima de lista velha)
  setInterval(function () {
    var s = st('imp'); if (!impNaTela() || document.hidden || s._c || !s.d || Date.now() - (s.d.em || 0) < 5 * 60000) return;
    if (X.siteSobrecarregado && X.siteSobrecarregado(180000)) return;
    carregarImp();
  }, 30000);
  function carregarRuns() {   // a Separação também é lenta no site: guarda a última e atualiza por trás
    var s = st('imp'); if (s._cr) return; if (!s.runs) { try { s.runs = JSON.parse(localStorage.getItem('imp_runs_v1') || 'null'); } catch (e) { } }
    var de = new Date(Date.now() - 20 * 864e5).toISOString().slice(0, 10);
    s._cr = true;
    X.get('/separation/runs' + X.q({ all: 'true', de: de, ate: X.hoje() })).then(function (j) {
      s.runs = { em: Date.now(), runs: lista(j && j.runs).map(function (x) { return { id: x.id, order_numbers: lista(x.order_numbers).map(String), status: x.status, worker_name: x.worker_name, started_at: x.started_at, ended_at: x.ended_at, reason_code: x.reason_code, reason_text: x.reason_text }; }) };
      try { localStorage.setItem('imp_runs_v1', JSON.stringify(s.runs)); } catch (e) { }
    }).catch(function () { }).then(function () { s._cr = false; if (impNaTela()) redesenhar(); });
  }
  function itemC(i) { return [i.code, i.description, i.quantity, i.unit, i.location || '', i.barcode || '', F.n(i.price), F.n(i.total)]; }
  // CNPJ/CPF do cliente e pedido interno/externo: o site ainda não manda; aparecem sozinhos quando vierem
  function docCli(o) { var d = String(o.customer_document || o.customer_cnpj || o.cnpj || o.cpf_cnpj || o.document || '').replace(/\D/g, ''); return d; }
  function fmtDoc(d) { d = String(d || ''); if (d.length === 14) return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5'); if (d.length === 11) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4'); return d; }
  function canalPed(o) {
    var v = o.sale_channel || o.channel || o.origin || o.sale_origin || o.seller_type || o.internal_external || (o.internal === true ? 'interno' : o.internal === false ? 'externo' : '');
    v = X._sa(String(v || '')); return v.indexOf('intern') >= 0 ? 'Interno' : v.indexOf('extern') >= 0 ? 'Externo' : '';
  }
  function quandoImp(t) { var d = new Date(t); if (isNaN(d)) return F.esc(F.dataBR(t)); var p = function (x) { return (x < 10 ? '0' : '') + x; }; return p(d.getDate()) + '/' + p(d.getMonth() + 1) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); }
  function compactarImp(j) {   // guarda só o necessário (os faturados sem os itens) para caber no aparelho
    return { em: Date.now(), blocks: lista(j && j.blocks), releases: lista(j && j.releases), groups: lista(j && j.groups), orders: lista(j && j.orders).map(function (o) {
      var aberto = o.stage !== 'faturado';
      return { n: String(o.number), dt: o.date, h: o.time, st: o.stage, sto: o.stage, sts: o.status, tp: o.type, cli: o.customer, cod: String(o.customer_code || ''), cid: o.city, uf: o.uf, rede: o.network, emp: o.company, vend: o.seller, conf: o.conference,
        doc: docCli(o), canal: canalPed(o), pb: o.printed_by || '', pa: o.printed_at || '',
        v: F.n(o.total), nit: lista(o.items).length, troca: lista(o.exchanges).length, bloq: lista(o.blocked_by), so: !!o.alone, obs: o.observation || '', oc: o.oc || '', ent: o.delivery, car: o.carrier || '', rel: lista(o.related_printed),
        it: aberto ? lista(o.items).map(itemC) : null,
        tr: aberto ? lista(o.exchanges).map(itemC) : null };
    }) };
  }
  // Guarda a lista fora do cache comum (que só fica com as 40 telas mais recentes e some quando enche):
  // localStorage para abrir na hora; IndexedDB de reserva quando o localStorage não comporta.
  var IMP_K = 'imp_lista_v2';
  function idbImp(modo, valor) {
    return new Promise(function (ok) {
      try {
        var r = indexedDB.open('freedom_imp', 1);
        r.onupgradeneeded = function () { r.result.createObjectStore('c'); };
        r.onerror = function () { ok(null); };
        r.onsuccess = function () {
          try {
            var t = r.result.transaction('c', modo === 'ler' ? 'readonly' : 'readwrite'), o = t.objectStore('c');
            if (modo === 'ler') { var g = o.get('imp'); g.onsuccess = function () { ok(g.result || null); }; g.onerror = function () { ok(null); }; }
            else { o.put(valor, 'imp'); t.oncomplete = function () { ok(true); }; t.onerror = function () { ok(null); }; }
          } catch (e) { ok(null); }
        };
      } catch (e) { ok(null); }
    });
  }
  function impGuardar(d) {
    var txt; try { txt = JSON.stringify(d); } catch (e) { return; }
    idbImp('gravar', txt);
    try { localStorage.removeItem('dc_imp'); } catch (e) { }
    try { localStorage.setItem(IMP_K, txt); } catch (e) {
      // sem espaço: libera as telas antigas do cache comum e tenta de novo
      try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf('dc_') === 0) localStorage.removeItem(k); }); localStorage.removeItem('dcidx'); localStorage.setItem(IMP_K, txt); }
      catch (x) { try { localStorage.removeItem(IMP_K); } catch (y) { } }
    }
  }
  function impGuardado() { try { var t = localStorage.getItem(IMP_K); return t ? JSON.parse(t) : null; } catch (e) { return null; } }
  function impNaTela() { return window.aba === 'imp'; }
  function carregarImp(forcar) {
    var s = st('imp'); if (s._c && !forcar) return;
    if (!s.d) s.d = impGuardado();
    if (!s.d && !s._idb) { s._idb = true; idbImp('ler').then(function (t) { if (t && !st('imp').d) { try { st('imp').d = JSON.parse(t); } catch (e) { } if (impNaTela()) redesenhar(); } }); }
    carregarRuns();
    s._c = true; s._e = null; if (impNaTela()) redesenhar();
    var seq = s._seq = (s._seq || 0) + 1;
    return ((forcar ? null : impPegarVoo()) || impBuscar())
      .then(function (j) { if (seq !== s._seq) return; s.d = aplicarFeitos(compactarImp(j)); impGuardar(s.d); })
      .catch(function (e) { s._e = e.message || 'Não consegui carregar'; }).then(function () { if (seq !== s._seq) return; s._c = false; impVoo(null); if (impNaTela()) redesenhar(); if (window.aoImpPronto) window.aoImpPronto(); });
  }
  // A busca leva ~40 s. Se a pessoa sai da Logística e volta antes disso, a tela nova "pega carona" na busca que já
  // estava em andamento (o app entrega a resposta para a tela de painel aberta) em vez de começar outra do zero.
  function impVoo(v) { try { if (v) localStorage.setItem('imp_voo', JSON.stringify(v)); else localStorage.removeItem('imp_voo'); } catch (e) { } }
  function impBuscar() { var p = X.get('/logistics/printing/orders'); impVoo({ id: F._req, t: Date.now(), pg: location.pathname }); return p; }
  function impPegarVoo() {
    var v = null; try { v = JSON.parse(localStorage.getItem('imp_voo') || 'null'); } catch (e) { }
    var idade = v ? Date.now() - v.t : 1e9;
    // só a mesma tela recebe a resposta (o app entrega para quem pediu): busca de outra tela (ex.: Separação) não serve
    if (!v || idade > 70000 || F._pend[v.id] || (v.pg && v.pg !== location.pathname)) return null;
    return new Promise(function (ok, falha) {
      var fim = setTimeout(function () { delete F._pend[v.id]; ok(null); }, Math.max(5000, 80000 - idade));
      F._pend[v.id] = function (r) { clearTimeout(fim); ok(r); };
    }).then(function (r) {
      if (r && r.status === 200) return r.json || {};
      return impBuscar();   // a resposta se perdeu ou deu erro: busca de novo
    });
  }
  /** Chamado quando a Logística abre: já busca a impressão por trás, para a aba abrir pronta. */
  function preImp() { var s = st('imp'); if (!s.d) s.d = impGuardado(); if (!s.runs) { try { s.runs = JSON.parse(localStorage.getItem('imp_runs_v1') || 'null'); } catch (e) { } } if (!s._c && (!s.d || Date.now() - (s.d.em || 0) > 60000)) carregarImp(); }
  function pedImp(n) { var d = st('imp').d; return d ? d.orders.filter(function (o) { return o.n === String(n); })[0] : null; }
  function grupoDe(n) {   // grupos de transporte: aceita [números] ou { order_numbers: [...] }
    var d = st('imp').d; if (!d) return null;
    for (var i = 0; i < d.groups.length; i++) { var g = d.groups[i], l = Array.isArray(g) ? g : lista(g && (g.order_numbers || g.orders)); l = l.map(function (x) { return String(x && x.number != null ? x.number : x); }); if (l.indexOf(String(n)) >= 0) return l; }
    return null;
  }
  function filtraImp(l) {
    var s = st('imp'), f = s.f || {}, b = X._sa((s.busca || '').trim());
    return l.filter(function (o) {
      if (f.rede && o.rede !== f.rede) return false; if (f.uf && o.uf !== f.uf) return false; if (f.tp && o.tp !== f.tp) return false;
      if (f.vend && o.vend !== f.vend) return false; if (f.emp && o.emp !== f.emp) return false; if (f.troca === 'sim' && !o.troca) return false; if (f.troca === 'nao' && o.troca) return false;
      if (f.conf && o.conf !== f.conf) return false; if (f.ini && o.dt < f.ini) return false; if (f.fim && o.dt > f.fim) return false;
      if (b && X._sa([o.n, o.cli, o.cod, o.rede, o.cid].join(' ')).indexOf(b) < 0) return false;
      if (s.soBloq && o.bloq.indexOf(s.soBloq) < 0) return false;
      return true;
    });
  }
  function diasDe(o) { return o.dt ? X.idade(o.dt) : 0; }
  function telaImp() {
    var s = st('imp'); s.sub = s.sub || 'dash'; s.et = s.et || 'imprimir'; s.marc = s.marc || {}; if (s.juntar == null) s.juntar = true;
    if (!s._c && (!s.d || Date.now() - (s.d.em || 0) > 120000)) carregarImp();   // abre com a última lista e atualiza por trás
    var h = '<div class="seg"><b data-act="impSub" data-v="dash"' + (s.sub === 'dash' ? ' class="on"' : '') + '>Painel geral</b><b data-act="impSub" data-v="lista"' + (s.sub === 'lista' ? ' class="on"' : '') + '>Pedidos</b></div>';
    if (s._e) h += '<div class="aviso">' + F.ic('alerta') + '<span>' + F.esc(s._e) + '</span></div>';
    h += cfAvisos();   // confirmação que não foi para o site: aviso + botão "Confirmar impressão"
    if (!s.d) return h + X.carregando('Buscando os pedidos no site pela primeira vez… (uns 40 segundos; das próximas vezes abre na hora)');
    h += '<p class="cs" style="margin:-2px 0 10px">' + (s._c ? 'Atualizando… ' : '') + 'Dados do WMC · lista de ' + X.dh(s.d.em) + ' · últimos 15 dias para pedidos fechados</p>';
    return h + (s.sub === 'dash' ? impPainel(s) : impLista(s));
  }
  function passosHtml(s, cont) {
    var temSep = !!st('imp').runs;
    return '<div class="passos">' + PASSOS.filter(function (p) { return temSep || ['sep', 'parado'].indexOf(p[0]) < 0; }).map(function (p, i, a) {
      var n = cont(p[0]);
      return '<b data-act="impEt" data-v="' + p[0] + '" class="' + p[2] + (s.et === p[0] ? ' on' : '') + (p[0] === 'parado' && n ? ' alerta' : '') + '"><i>' + (i + 1) + '</i><span>' + p[1] + '</span><em>' + X.int(n) + '</em></b>' + (i < a.length - 1 ? '<u>›</u>' : '');
    }).join('') + '</div>' + (st('imp')._cr ? '<p class="cs" style="margin:-4px 0 8px">Atualizando a separação…</p>' : '');
  }
  /** Linha da Separação de Pedidos dentro do pedido (quem separa, desde quando, motivo da parada). */
  function linhaSep(o) {
    var r = runsPorPedido()[o.n]; if (!r) return '';
    var hm = function (t) { return t ? F.hhmm(t) + (String(t).slice(0, 10) !== X.hoje() ? ' de ' + F.dataBR(String(t).slice(0, 10)) : '') : ''; };
    if (r.status === 'separando') return '<span class="bdg vi">separando · ' + F.esc(r.worker_name || '') + ' desde ' + hm(r.started_at) + '</span>';
    if (r.status === 'parado') return '<span class="bdg ro">parado · ' + F.esc(r.worker_name || '') + (r.reason_code || r.reason_text ? ' · ' + F.esc([r.reason_code, r.reason_text].filter(Boolean).join(' – ')) : '') + '</span>';
    if (r.status === 'conferencia') return '<span class="bdg la">separado por ' + F.esc(r.worker_name || '') + (r.ended_at ? ' às ' + hm(r.ended_at) : '') + '</span>';
    return '';
  }
  /** Redes que não vão para impressão (várias; fica guardado no aparelho). */
  function semRedes() { var s = st('imp'); if (!s.semRedes) { try { s.semRedes = JSON.parse(localStorage.getItem('imp_semredes') || '[]'); } catch (e) { s.semRedes = []; } } return s.semRedes; }
  function guardaSemRedes() { try { localStorage.setItem('imp_semredes', JSON.stringify(semRedes())); } catch (e) { } }
  // cliente e pedido fora da impressão: o site não tem bloqueio para eles, então o app guarda (neste aparelho) e não deixa imprimir
  function listaLocal(k) { var s = st('imp'); if (!s[k]) { try { s[k] = JSON.parse(localStorage.getItem('imp_' + k) || '[]'); } catch (e) { s[k] = []; } } return s[k]; }
  function guardaLocal(k) { try { localStorage.setItem('imp_' + k, JSON.stringify(listaLocal(k))); } catch (e) { } }
  function foraImp(o) { return semRedes().indexOf(o.rede || 'SEM REDE') >= 0 || listaLocal('semcli').indexOf(String(o.cod)) >= 0 || listaLocal('semped').indexOf(String(o.n)) >= 0; }
  function motivoFora(o) { return listaLocal('semped').indexOf(String(o.n)) >= 0 ? 'pedido fora da impressão' : listaLocal('semcli').indexOf(String(o.cod)) >= 0 ? 'cliente fora da impressão' : 'rede fora da impressão'; }
  function imprimivel(o) { return !foraImp(o) && !o.bloq.length; }
  /** Aviso "Antes de imprimir": redes fora, produtos bloqueados (e quantos pedidos cada um segura) e liberações. */
  function avisoImp(s) {
    var l = s.d.orders.filter(function (o) { return o.st === 'imprimir' || o.st === 'travado'; }), soma = function (a) { return a.reduce(function (x, o) { return x + o.v; }, 0); };
    var lin = [];
    semRedes().forEach(function (r) {
      var ps = l.filter(function (o) { return (o.rede || 'SEM REDE') === r; });
      lin.push([1e6 + ps.length, '<div class="avL ro"><i>' + F.ic('alerta') + '</i><p><b>Rede ' + F.esc(r) + ' fora da impressão</b><span>' + (ps.length ? ps.length + ' pedido' + (ps.length > 1 ? 's' : '') + ' esperando · ' + X.k(soma(ps)) : 'nenhum pedido para imprimir agora') + '</span></p><div class="avA"><button class="btn cl mini" data-act="impRedeVolta" data-v="' + F.esc(r) + '">Voltar a imprimir</button></div></div>']);
    });
    listaLocal('semcli').forEach(function (c) {
      var ps = l.filter(function (o) { return String(o.cod) === c; }), nome = (lista(s.d.orders).filter(function (o) { return String(o.cod) === c; })[0] || {}).cli || '';
      lin.push([1e6 + ps.length, '<div class="avL ro"><i>' + F.ic('alerta') + '</i><p><b>Cliente ' + F.esc(c) + (nome ? ' / ' + F.esc(nome) : '') + ' fora da impressão</b><span>' + (ps.length ? ps.length + ' pedido' + (ps.length > 1 ? 's' : '') + ' esperando · ' + X.k(soma(ps)) : 'nenhum pedido para imprimir agora') + '</span></p><div class="avA"><button class="btn cl mini" data-act="impLocalVolta" data-v="semcli|' + F.esc(c) + '">Voltar a imprimir</button></div></div>']);
    });
    listaLocal('semped').forEach(function (n) {
      var o = lista(s.d.orders).filter(function (x) { return x.n === n; })[0];
      if (o && o.st !== 'imprimir' && o.st !== 'travado') return;
      lin.push([1e6, '<div class="avL ro"><i>' + F.ic('alerta') + '</i><p><b>Pedido #' + F.esc(n) + ' fora da impressão</b><span>' + (o ? F.esc(o.cod) + ' / ' + F.esc(o.cli || '') + ' · ' + X.k(o.v) : 'não está na lista agora') + '</span></p><div class="avA"><button class="btn cl mini" data-act="impLocalVolta" data-v="semped|' + F.esc(n) + '">Voltar a imprimir</button></div></div>']);
    });
    lista(s.d.blocks).forEach(function (b) {
      var ps = l.filter(function (o) { return o.bloq.indexOf(b.code) >= 0; });
      lin.push([ps.length, '<div class="avL la"><i>⛔</i><p><b>' + F.esc(b.code) + ' · ' + F.esc(b.description || '') + '</b><span>Produto bloqueado' + (b.reason ? ' · ' + F.esc(b.reason) : '') + ' · ' + (ps.length ? 'segura ' + ps.length + ' pedido' + (ps.length > 1 ? 's' : '') + ' (' + X.k(soma(ps)) + ')' : 'nenhum pedido parado') + '</span></p><div class="avA">' +
        (ps.length ? '<button class="btn cl mini" data-act="impVerBloq" data-v="' + F.esc(b.code) + '">Ver pedidos</button>' : '') + '<button class="btn cl mini" data-act="impDesbloq" data-v="' + F.esc(b.code) + '">Desbloquear</button></div></div>']);
    });
    var nl = lista(s.d.releases).length;
    if (!lin.length) return '';
    // muitos avisos: mostra os 3 que mais seguram pedidos e um resumo; o resto abre no "Ver todos"
    lin.sort(function (a, b) { return b[0] - a[0]; });
    var nr = semRedes().length, nc = listaLocal('semcli').length, np = listaLocal('semped').length, nb = lista(s.d.blocks).length, presos = l.filter(function (o) { return foraImp(o) || o.bloq.length; }).length, MAX = 3, ver = s.avTodos ? lin.length : MAX;
    var resumo = [nr ? nr + (nr > 1 ? ' redes fora' : ' rede fora') : '', nc ? nc + (nc > 1 ? ' clientes fora' : ' cliente fora') : '', np ? np + (np > 1 ? ' pedidos fora' : ' pedido fora') : '', nb ? nb + (nb > 1 ? ' produtos bloqueados' : ' produto bloqueado') : '', nl ? nl + ' liberaç' + (nl > 1 ? 'ões' : 'ão') : ''].filter(Boolean).join(' · ');
    return '<div class="card avImp"><div class="avT"><b>Antes de imprimir</b><span>' + resumo + '</span></div>' +
      (presos ? '<p class="avR">' + presos + ' pedido' + (presos > 1 ? 's' : '') + ' para imprimir ' + (presos > 1 ? 'estão segurados' : 'está segurado') + ' por esses avisos</p>' : '') +
      lin.slice(0, ver).map(function (x) { return x[1]; }).join('') +
      (lin.length > MAX ? '<button class="mais" data-act="impAvTodos">' + (s.avTodos ? 'Mostrar menos' : 'Ver todos os avisos (+' + (lin.length - MAX) + ')') + '</button>' : '') + '</div>';
  }
  /** Produtos dos pedidos para imprimir (para bloquear pela lista): mais pedidos primeiro; os já bloqueados ficam de fora. */
  function foraLocal(k, v, nome) {
    if (!v) return; var l = listaLocal(k); if (l.indexOf(String(v)) < 0) l.push(String(v)); guardaLocal(k);
    var s = st('imp'); Object.keys(s.marc).forEach(function (n) { var o = pedImp(n); if (o && foraImp(o)) delete s.marc[n]; });
    F.toast(nome + ' fora da impressão'); redesenhar();
  }
  function clisImprimir() {
    var m = {}, fora = listaLocal('semcli');
    lista(st('imp').d && st('imp').d.orders).forEach(function (o) { if ((o.st === 'imprimir' || o.st === 'travado') && fora.indexOf(String(o.cod)) < 0) { var x = m[o.cod] = m[o.cod] || { c: o.cli, n: 0 }; x.n++; } });
    return Object.keys(m).sort(function (a, b) { return String(m[a].c).localeCompare(String(m[b].c), 'pt-BR'); }).map(function (c) { return [c, c + ' / ' + m[c].c + ' (' + m[c].n + ' ped.)']; });
  }
  function pedsImprimir() {
    var fora = listaLocal('semped');
    return lista(st('imp').d && st('imp').d.orders).filter(function (o) { return (o.st === 'imprimir' || o.st === 'travado') && fora.indexOf(o.n) < 0; })
      .map(function (o) { return [o.n, '#' + o.n + ' · ' + o.cod + ' / ' + (o.cli || '')]; });
  }
  function prodsImprimir() {
    var s = st('imp'), m = {}, bl = {}; lista(s.d && s.d.blocks).forEach(function (b) { bl[b.code] = 1; });
    lista(s.d && s.d.orders).forEach(function (o) { if (o.st !== 'imprimir' && o.st !== 'travado') return; lista(o.it).forEach(function (i) { if (bl[i[0]]) return; var x = m[i[0]] = m[i[0]] || { d: i[1], n: 0 }; x.n++; }); });
    return Object.keys(m).sort(function (a, b) { return m[b].n - m[a].n || a.localeCompare(b); }).map(function (c) { return [c, c + ' · ' + m[c].d + ' (' + m[c].n + ' ped.)']; });
  }
  function impPainel(s) {
    var l = s.d.orders, por = {}, h = '';
    h += avisoImp(s) + '<div class="sec"><h2>Passo a passo dos pedidos</h2><span>toque para ver</span></div>' + passosHtml({ et: '' }, function (g) { return l.filter(noPasso(g)).length; });
    Object.keys(ETAPAS).forEach(function (k) { por[k] = l.filter(function (o) { return o.st === k; }); });
    var soma = function (a) { return a.reduce(function (x, o) { return x + o.v; }, 0); };
    h += X.k4(Object.keys(ETAPAS).map(function (k) { return [ETAPAS[k][0], X.int(por[k].length), X.k(soma(por[k])), (k === 'imprimir' || k === 'travado') && por[k].length ? 'neg' : '', '<span class="bdg ' + ETAPAS[k][1] + '" data-act="impEtapa" data-v="' + k + '" style="cursor:pointer">ver pedidos</span>']; }));
    var abertos = l.filter(function (o) { return o.st !== 'faturado'; }), clis = {}; abertos.forEach(function (o) { clis[o.cod] = 1; });
    var troca = abertos.filter(function (o) { return o.troca; }), velhos = por.imprimir.filter(function (o) { return diasDe(o) >= 7; });
    h += X.k4([['Clientes em aberto', X.int(Object.keys(clis).length), 'com pedido não faturado'], ['Pedidos com troca', X.int(troca.length), 'separar a troca também'], ['Grupos de transporte', X.int(s.d.groups.length), 'pedidos agrupados']]);
    var ins = [];
    if (velhos.length) ins.push(X.ins('rosa', '⏱', velhos.length + (velhos.length > 1 ? ' pedidos há 7 dias ou mais sem imprimir' : ' pedido há 7 dias ou mais sem imprimir'), 'O mais antigo: #' + F.esc(velhos.sort(function (a, b) { return a.dt < b.dt ? -1 : 1; })[0].n) + ' · ' + diasDe(velhos[0]) + ' dias · ' + X.k(soma(velhos))));
    var trImp = troca.filter(function (o) { return o.st === 'imprimir' || o.st === 'impresso'; });
    if (trImp.length) ins.push(X.ins('laranja', '⇄', trImp.length + (trImp.length > 1 ? ' pedidos com troca para separar' : ' pedido com troca para separar'), 'Confira os itens de troca junto com o pedido'));
    if (por.travado.length) ins.push(X.ins('rosa', '⛔', por.travado.length + ' pedido(s) parados por item bloqueado', 'Libere o pedido ou o cliente, ou desbloqueie o item'));
    if (por.conferido.length) ins.push(X.ins('violeta', '✓', por.conferido.length + ' conferidos esperando faturar', X.k(soma(por.conferido))));
    h += X.atencao(ins);
    // itens bloqueados (não imprimir) e liberações
    h += X.card('Itens bloqueados', 'Pedidos com esses itens não vão para impressão · bloqueie pelo item dentro do pedido', s.d.blocks.length ? s.d.blocks.map(function (b) {
      var af = l.filter(function (o) { return o.bloq.indexOf(b.code) >= 0; });
      return '<div class="lin"><div class="c"><b>' + F.esc(b.code) + ' · ' + F.esc(b.description || '') + '</b><span>' + F.esc(b.reason || 'Sem motivo') + (b.actor ? ' · ' + F.esc(b.actor) : '') + ' · ' + af.length + ' pedido(s) afetado(s)</span>' +
        (af.length ? '<span>' + af.slice(0, 8).map(function (o) { return '#' + F.esc(o.n); }).join(', ') + (af.length > 8 ? '…' : '') + '</span>' : '') + '</div><button class="btn cl mini" data-act="impDesbloq" data-v="' + F.esc(b.code) + '">Desbloquear</button></div>';
    }).join('') : '<div class="vazio2">Nenhum item bloqueado.</div>');
    if (s.d.releases.length) h += X.card('Liberações', 'Itens bloqueados liberados para um pedido ou para o cliente', s.d.releases.map(function (r) {
      return '<div class="lin"><div class="c"><b>' + F.esc(r.code || '') + ' · ' + (r.kind === 'customer' ? 'cliente ' + F.esc(r.customer_code || '') : 'pedido(s) ' + lista(r.order_numbers).map(F.esc).join(', ')) + '</b><span>' + F.esc(r.reason || 'Sem motivo') + (r.actor ? ' · ' + F.esc(r.actor) : '') + '</span></div>' +
        '<button class="btn cl mini" data-act="impRemLib" data-v="' + F.esc(r.id) + '">Remover</button></div>';
    }).join(''));
    var redes = {}; por.imprimir.forEach(function (o) { var k = o.rede || 'SEM REDE'; redes[k] = redes[k] || [0, 0]; redes[k][0] += o.v; redes[k][1]++; });
    var rl = Object.keys(redes).map(function (k) { return [k, redes[k][0], redes[k][1]]; }).sort(function (a, b) { return b[2] - a[2] || b[1] - a[1]; });
    if (rl.length) h += X.card('Quebras por rede', 'Para imprimir · toque numa rede para ver os pedidos', X.barras(rl.slice(0, s.redesTodas ? 200 : 10).map(function (r) { return [r[0], r[1], null, r[2] + ' ped.', 'rede:' + r[0]]; })).replace(/class="hb" data-v="rede:/g, 'class="hb" style="cursor:pointer" data-act="impRedeIr" data-v="') +
      (!s.redesTodas && rl.length > 10 ? '<button class="mais" data-act="impRedes">Ver todas (' + rl.length + ')</button>' : ''));
    return h;
  }
  function impLista(s) {
    var l = s.d.orders, f = s.f || {}, h = '';
    var cont = function (g) { return l.filter(noPasso(g)).length; };
    var uniq = function (k) { var m = {}; l.forEach(function (o) { if (o[k]) m[o[k]] = 1; }); return Object.keys(m).sort(); };
    // selecionar pelo número (cola vários de uma vez) + juntar os outros pedidos do cliente
    h += '<div class="card" style="padding:12px 14px"><div style="display:flex;gap:8px"><input class="inp" id="impNums" placeholder="Nº dos pedidos · ex.: 123040 123041" value="' + F.esc(s.nums || '') + '" style="flex:1"><button class="btn ro mini" data-act="impSelNums">Selecionar</button></div>' +
      '<label style="display:flex;gap:8px;align-items:center;margin-top:10px;font-size:13px;color:var(--tx2);cursor:pointer"><input type="checkbox" id="impJuntar"' + (s.juntar ? ' checked' : '') + ' style="width:18px;height:18px;margin:0">Juntar os outros pedidos em aberto do mesmo cliente</label>' +
      '<div style="display:flex;gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap"><span class="cs" style="margin:0">Não imprimir rede:</span>' + sel('impSemRede', uniq('rede').filter(function (r) { return semRedes().indexOf(r) < 0; }), '', semRedes().length ? 'Adicionar outra rede' : 'Escolha a rede', ' style="flex:1;min-width:160px"') + '</div>' +
      '<div style="display:flex;gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap"><span class="cs" style="margin:0">Bloquear produto:</span>' + sel('impBloqProd', prodsImprimir(), '', 'Escolha o produto', ' style="flex:1;min-width:160px"') + '</div>' +
      '<div style="display:flex;gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap"><span class="cs" style="margin:0">Não imprimir cliente:</span>' + sel('impSemCli', clisImprimir(), '', 'Escolha o cliente', ' style="flex:1;min-width:160px"') + '</div>' +
      '<div style="display:flex;gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap"><span class="cs" style="margin:0">Não imprimir pedido:</span>' + sel('impSemPed', pedsImprimir(), '', 'Escolha o pedido', ' style="flex:1;min-width:160px"') + '</div></div>';
    if (s.et === 'imprimir') h += avisoImp(s);
    if (s.soBloq) h += '<div class="aviso" style="margin-bottom:10px">' + F.ic('alerta') + '<span style="flex:1">Só os pedidos parados por <b>' + F.esc(s.soBloq) + '</b></span><button class="btn cl mini" data-act="impSoBloqX">Mostrar todos</button></div>';
    h += passosHtml(s, cont);
    var ativo = ['rede', 'uf', 'tp', 'vend', 'emp', 'troca', 'conf', 'ini', 'fim'].some(function (k) { return f[k]; });
    h += '<input class="busca" id="impBusca" placeholder="Cliente, código, pedido ou rede" value="' + F.esc(s.busca || '') + '">';
    h += '<details class="card"' + (s.abreF || ativo ? ' open' : '') + ' id="impFx"><summary class="ct" style="cursor:pointer">Filtros' + (ativo ? ' <span class="chip ro" style="display:inline-flex;padding:3px 8px;font-size:11px">ativos</span>' : '') + '</summary>' +
      '<div class="sub2" style="margin-top:10px">' + X.campo('Lançado de', '<input type="date" id="impIni" value="' + F.esc(f.ini || '') + '">') + X.campo('até', '<input type="date" id="impFim" value="' + F.esc(f.fim || '') + '">') + '</div>' +
      '<div class="sub2 t3">' + X.campo('Rede', sel('impRede', uniq('rede'), f.rede, 'Todas')) + X.campo('UF', sel('impUf', uniq('uf'), f.uf, 'Todas')) + X.campo('Tipo', sel('impTp', uniq('tp'), f.tp, 'Todos')) + '</div>' +
      '<div class="sub2 t3">' + X.campo('Empresa', sel('impEmp', uniq('emp'), f.emp, 'Todas')) + X.campo('Vendedor', sel('impVend', uniq('vend'), f.vend, 'Todos')) + X.campo('Conferência', sel('impConf', uniq('conf'), f.conf, 'Todas')) + '</div>' +
      '<div class="sub2">' + X.campo('Troca', sel('impTroca', [['sim', 'Com troca'], ['nao', 'Sem troca']], f.troca, 'Todos')) + '</div>' +
      '<button class="btn cl mini" data-act="impLimpar">Limpar filtros</button></details>';
    var it = filtraImp(l.filter(noPasso(s.et))), cl = {}, ord = [];
    it.forEach(function (o) { var k = o.cod + '|' + o.cli; if (!cl[k]) { cl[k] = []; ord.push(k); } cl[k].push(o); });
    var velho = function (k) { return cl[k].reduce(function (m, o) { return o.dt < m ? o.dt : m; }, '9'); };
    ord.sort(function (a, b) { var x = velho(a), y = velho(b); return x < y ? -1 : x > y ? 1 : 0; });
    var nv = s.n || 25, tot = it.reduce(function (x, o) { return x + o.v; }, 0), nMarc = Object.keys(s.marc).length;
    h += '<div style="display:flex;gap:8px;align-items:center;justify-content:space-between;margin:0 0 8px;flex-wrap:wrap"><span class="cs" style="margin:0">' + it.length + ' pedido(s) de ' + ord.length + ' cliente(s) · ' + X.k(tot) + ' · mais antigo primeiro</span>' +
      '<button class="lnk" data-act="impTodos">Selecionar todos da lista</button></div>';
    h += ord.slice(0, nv).map(function (k) {
      var ps = cl[k], o0 = ps[0], v = ps.reduce(function (x, o) { return x + o.v; }, 0), ni = ps.reduce(function (x, o) { return x + o.nit; }, 0), todos = ps.every(function (o) { return s.marc[o.n]; });
      return '<div class="card fixo" style="padding:12px 14px"><div class="lin" style="padding-top:0"><input type="checkbox" class="ckRem" data-act="impMarcaCli" data-v="' + F.esc(k) + '"' + (todos ? ' checked' : '') + '><div class="c"><b>' + F.esc(o0.cod) + ' / ' + F.esc(o0.cli || '—') + '</b><span>' + F.esc(o0.cid || '') + (o0.uf ? ' - ' + F.esc(o0.uf) : '') + (o0.rede ? ' · ' + F.esc(o0.rede) : '') + (function () { var cs = []; ps.forEach(function (o) { if (o.canal && cs.indexOf(o.canal) < 0) cs.push(o.canal); }); return cs.length ? ' · <b style="color:var(--tx)">' + cs.join(' / ') + '</b>' : ''; })() + '</span></div>' +
        '<div class="v">' + brl(v) + '<small>' + ps.length + ' ped. · ' + ni + ' itens</small></div></div>' + ps.map(impPedido).join('') + '</div>';
    }).join('') + (ord.length > nv ? '<button class="mais" data-act="impMais">Ver mais (' + (ord.length - nv) + ' clientes)</button>' : '') + (!it.length ? '<div class="vazio">Nenhum pedido nessa etapa' + (s.busca || ativo ? ' com esses filtros' : '') + '.</div>' : '');
    if (nMarc) h += '<div style="height:76px"></div><div class="barraLote"><span><b>' + nMarc + '</b> selecionado' + (nMarc > 1 ? 's' : '') + '</span><div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">' +
      '<button class="btn cl mini" data-act="impLimparSel">Limpar</button><button class="btn cl mini" data-act="impFolhas" data-v="ver">Ver folhas</button>' + (nMarc > 1 ? '<button class="btn cl mini" data-act="impAgrupar">Agrupar</button>' : '') + '<button class="btn ro mini" data-act="impFolhas" data-v="imprimir">Imprimir</button></div></div>';
    return h;
  }
  function impPedido(o) {
    var s = st('imp'), ab = s.ab && s.ab[o.n], dd = diasDe(o), e = ETAPAS[o.st] || [o.st, ''], g = grupoDe(o.n);
    var h = '<div class="lin"><input type="checkbox" class="ckRem" data-act="impMarca" data-v="' + F.esc(o.n) + '"' + (s.marc[o.n] ? ' checked' : '') + '><div class="c" data-act="impAbre" data-v="' + F.esc(o.n) + '" style="cursor:pointer"><b>#' + F.esc(o.n) + '</b><span>' + F.dataBR(o.dt) + (o.h ? ' ' + F.esc(o.h) : '') + ' · ' + o.nit + ' itens · ' + F.esc(o.vend || '') + '</span>' +
      (linhaSep(o) ? '' : '<span class="bdg ' + e[1] + '">' + e[0] + '</span>') + cfSelo(o.n) + '<span class="bdg">' + F.esc(o.tp || '') + '</span>' + '<span class="bdg">' + F.esc(o.emp || '') + '</span>' + (o.doc ? '<span class="bdg">' + (o.doc.length === 11 ? 'CPF ' : 'CNPJ ') + fmtDoc(o.doc) + '</span>' : '') + (o.pb && o.st !== 'imprimir' ? '<span class="bdg">impresso por ' + F.esc(o.pb) + (o.pa ? ' · ' + quandoImp(o.pa) : '') + '</span>' : '') + (o.troca ? '<span class="bdg la">troca</span>' : '') + (o.bloq.length ? '<span class="bdg ro">⛔ parado por ' + o.bloq.map(function (c) { var b = lista(st('imp').d.blocks).filter(function (x) { return x.code === c; })[0]; return F.esc(c) + (b && b.description ? ' ' + F.esc(String(b.description).slice(0, 28)) : ''); }).join(', ') + '</span>' : '') + (foraImp(o) && (o.st === 'imprimir' || o.st === 'travado') ? '<span class="bdg ro">' + motivoFora(o) + '</span>' : '') +
      linhaSep(o) + (o.so ? '<span class="bdg vi">sai sozinho</span>' : '') + (g ? '<span class="bdg az">agrupado (' + g.length + ')</span>' : '') + (o.st === 'imprimir' && dd >= 7 ? '<span class="bdg ro">' + dd + ' dias</span>' : '') + '</div><div class="v" data-act="impAbre" data-v="' + F.esc(o.n) + '" style="cursor:pointer">' + brl(o.v) + '<small>' + F.esc(o.conf || '') + '</small></div></div>';
    if (ab) {
      var linhaIt = function (i, troca) {
        var b = o.bloq.indexOf(i[0]) >= 0, jaBloq = (st('imp').d.blocks || []).some(function (x) { return x.code === i[0]; });
        return '<div class="row"' + (b ? ' style="background:var(--rosa-s);margin:0 -10px;padding:7px 10px"' : '') + '><span>' + F.esc(i[1]) + '<br><small style="color:var(--tx3)">' + F.esc(i[0]) + (i[4] ? ' · local ' + F.esc(i[4]) : '') + '</small>' +
          (troca ? '' : '<br>' + (b ? '<button class="lnk" data-act="impLib" data-v="' + F.esc(o.n + '|' + i[0] + '|order') + '">Liberar só este pedido</button> · <button class="lnk" data-act="impLib" data-v="' + F.esc(o.n + '|' + i[0] + '|customer') + '">Liberar o cliente</button>' :
            jaBloq ? '<span class="cs" style="margin:0">liberado</span>' : '<button class="lnk ro" data-act="impBloq" data-v="' + F.esc(o.n + '|' + i[0]) + '">Bloquear item</button>')) + '</span><b>' + qtd(i[2]) + ' ' + F.esc(i[3] || '') + '</b></div>';
      };
      h += '<div class="itens2">' + (o.obs || o.oc ? '<div class="row"><span>' + (o.oc ? 'OC ' + F.esc(o.oc) + ' · ' : '') + F.esc(o.obs) + '</span></div>' : '') +
        (g ? '<div class="row"><span>Agrupado com ' + g.filter(function (x) { return x !== o.n; }).map(function (x) { return '#' + F.esc(x); }).join(', ') + '</span><button class="lnk ro" data-act="impDesagrupar" data-v="' + F.esc(o.n) + '">Desagrupar</button></div>' : '') +
        (o.it ? o.it.map(function (i) { return linhaIt(i); }).join('') : '<div class="row"><span>Itens não guardados para pedidos faturados.</span></div>') +
        (o.tr && o.tr.length ? '<div class="row"><b style="color:var(--tx-laranja)">Troca (separar também)</b></div>' + o.tr.map(function (i) { return linhaIt(i, true); }).join('') : '') + '</div>';
    }
    return '<div class="pedBox' + (s.marc[o.n] ? ' on' : '') + (ab ? ' ab' : '') + '">' + h + '</div>';   // cada pedido no seu quadro
  }
  // ---- ações (gravam no site, como lá) ----
  function impDepois(msg) { if (msg) F.toast(msg); carregarImp(true); }
  function impMotivo(titulo, sub, botao, fn) {
    X.modal(titulo, sub, '<div class="campo"><span>Motivo</span><textarea id="mImp" rows="2" maxlength="500" placeholder="Opcional"></textarea></div>', [['cancelar', 'Cancelar', 'cl'], ['impOk', botao, 'ro']]);
    impOkFn = function () { X.ocupado('impOk', true); X.erroModal(''); fn(X.val('mImp').trim()).then(function () { X.fechar(); }, function (e) { X.ocupado('impOk', false); X.erroModal(e.message); }); };
  }
  var impOkFn = null;
  function impBloq(v) {
    var p = v.split('|'), o = pedImp(p[0]), i = o && lista(o.it).filter(function (x) { return x[0] === p[1]; })[0]; if (!i) return;
    impMotivo('Bloquear ' + F.esc(i[0]) + '?', F.esc(i[1]) + ' · pedidos com este item não vão para impressão', 'Bloquear', function (m) {
      return X.enviar('POST', '/logistics/printing/blocks', { code: i[0], description: i[1], reason: m }).then(function () { impDepois('Item ' + i[0] + ' bloqueado'); });
    });
  }
  function impLib(v) {
    var p = v.split('|'), o = pedImp(p[0]), cod = p[1], kind = p[2]; if (!o) return;
    var nums = kind === 'order' ? [o.n] : st('imp').d.orders.filter(function (x) { return x.cod === o.cod && x.sts !== 3 && lista(x.it).concat(lista(x.tr)).some(function (i) { return i[0] === cod; }); }).map(function (x) { return x.n; });
    impMotivo(kind === 'order' ? 'Liberar só o pedido #' + F.esc(o.n) + '?' : 'Liberar o cliente?', F.esc(cod) + ' · ' + (kind === 'order' ? 'só este pedido' : F.esc(o.cli) + ' · ' + nums.length + ' pedido(s)'), 'Liberar', function (m) {
      return X.enviar('POST', '/logistics/printing/releases', { code: cod, customer_code: o.cod, order_numbers: nums, kind: kind, reason: m }).then(function () { impDepois('Item ' + cod + ' liberado'); });
    });
  }
  function impConfirma(titulo, sub, botao, fn) { X.modal(titulo, sub, '', [['cancelar', 'Cancelar', 'cl'], ['impOk', botao, 'ro']]); impOkFn = function () { X.ocupado('impOk', true); fn().then(function () { X.fechar(); }, function (e) { X.ocupado('impOk', false); X.erroModal(e.message); }); }; }
  function impSelecionarNums() {
    var s = st('imp'), d = s.d; if (!d) return;
    var pedidos = (X.val('impNums') || '').split(/[^0-9]+/).filter(Boolean); s.nums = X.val('impNums');
    var achou = pedidos.map(pedImp).filter(Boolean), fora = achou.filter(foraImp), extra = []; achou = achou.filter(function (o) { return !foraImp(o); }); if (fora.length) F.toast(fora.length + ' pedido(s) fora da impressão ficaram de fora');
    if (s.juntar) achou.forEach(function (o) { d.orders.forEach(function (x) { if (x.cod === o.cod && (x.st === 'imprimir') && !x.so && !o.so && !foraImp(x) && !x.bloq.length) extra.push(x); }); });
    achou.concat(extra).forEach(function (o) { s.marc[o.n] = 1; });
    F.toast(achou.length + ' pedido(s) encontrado(s)' + (pedidos.length > achou.length ? ' · ' + (pedidos.length - achou.length) + ' indisponível(is)' : '') + (extra.length ? ' · +' + extra.length + ' do mesmo cliente' : ''));
    redesenhar();
  }
  // ---- folhas de separação (iguais às do site) ----
  /** Código de barras Code 128 (B) em SVG, para o leitor do estoque ler o número do pedido. */
  var C128 = ['212222','222122','222221','121223','121322','131222','122213','122312','132212','221213','221312','231212','112232','122132','122231','113222','123122','123221','223211','221132','221231','213212','223112','312131','311222','321122','321221','312212','322112','322211','212123','212321','232121','111323','131123','131321','112313','132113','132311','211313','231113','231311','112133','112331','132131','113123','113321','133121','313121','211331','231131','213113','213311','213131','311123','311321','331121','312113','312311','332111','314111','221411','431111','111224','111422','121124','121421','141122','141221','112214','112412','122114','122411','142112','142211','241211','221114','413111','241112','134111','111242','121142','121241','114212','124112','124211','411212','421112','421211','212141','214121','412121','111143','111341','131141','114113','114311','411113','411311','113141','114131','311141','411131','211412','211214','211232','2331112'];
  function barras(txt) {
    txt = String(txt); var cods = [104], soma = 104;
    for (var i = 0; i < txt.length; i++) { var c = txt.charCodeAt(i) - 32; if (c < 0 || c > 95) c = 0; cods.push(c); soma += c * (i + 1); }
    cods.push(soma % 103); cods.push(106);
    var x = 10, r = '';
    cods.forEach(function (c) { var p = C128[c]; for (var k = 0; k < p.length; k++) { var w = +p[k]; if (k % 2 === 0) r += '<rect x="' + x + '" y="0" width="' + w + '" height="50"/>'; x += w; } });
    return '<svg viewBox="0 0 ' + (x + 10) + ' 50" preserveAspectRatio="none" style="width:' + Math.round((x + 10) * 1.5) + 'px;max-width:100%;height:40px">' + r + '</svg>';   // largura natural (não estica)
  }
  function folhaItens(titulo, itens, troca) {
    if (!itens || !itens.length) return '';
    var l = itens.slice().sort(function (a, b) { return Number(!a.location) - Number(!b.location) || String(a.location || '').localeCompare(String(b.location || ''), 'pt-BR', { numeric: true }) || String(a.description).localeCompare(String(b.description), 'pt-BR'); });
    return '<section' + (troca ? ' class="fSecTroca"' : '') + '><h3>' + (troca ? '⇄ ' : '') + F.esc(titulo) + '</h3><table><thead><tr><th></th><th>Localização</th><th>Código</th><th>Descrição</th><th>Cód. barras</th><th>Qtde</th>' + (troca ? '' : '<th>Preço un.</th><th>Total</th>') + '</tr></thead><tbody>' +
      l.map(function (i) { return '<tr><td class="ck"></td><td>' + F.esc(i.location || '') + '</td><td>' + F.esc(i.code) + '</td><td>' + F.esc(i.description) + '</td><td>' + F.esc(i.barcode || '') + '</td><td>' + F.esc(i.quantity) + ' ' + F.esc(i.unit || '') + '</td>' + (troca ? '' : '<td>' + F.brl(i.price) + '</td><td>' + F.brl(i.total) + '</td>') + '</tr>'; }).join('') +
      '</tbody></table><p class="fTot"><span>' + l.length + ' itens · ' + l.reduce(function (x, i) { return x + F.n(i.quantity); }, 0) + ' unidades</span>' + (troca ? '' : '<span>Valor total: <b>' + F.brl(l.reduce(function (x, i) { return x + F.n(i.total); }, 0)) + '</b></span>') + '</p></section>';
  }
  function folhas(grupos, quando, rodape) {
    var etq = { imprimir: 'Para imprimir', impresso: 'Impresso', travado: 'Item parado', conferencia: 'Em conferência', conferido: 'Conferido', faturado: 'Faturado' };
    return grupos.map(function (g) {
      return g.map(function (t, n) {
        var al = [];
        if (['impresso', 'conferido', 'faturado'].indexOf(t.stage) >= 0) al.push('REIMPRESSÃO · ' + String(etq[t.stage] || t.stage).toUpperCase());
        if (t.alone) al.push('SAI SOZINHO · não juntar com outros pedidos deste cliente.');
        else if (g.length > 1) al.push('Pedido ' + (n + 1) + ' de ' + g.length + ' deste cliente · Juntar com: ' + g.filter(function (x) { return x.number !== t.number; }).map(function (x) { return x.number + ' (' + x.type + ' · ' + x.company + ')'; }).join(', '));
        if (lista(t.related_printed).length && !t.alone) al.push('Juntar com pedido já impresso: ' + lista(t.related_printed).join(', ') + '.');
        if (!t.alone && g.some(function (x) { return x.company !== t.company; })) al.push('Empresas diferentes: cada pedido deve ser faturado na sua empresa.');
        return '<section class="folha"><div class="fH"><div><small>PEDIDO</small><strong>' + F.esc(t.number) + '</strong></div><div class="fBar">' + barras(t.number) + '<small>' + F.esc(t.number) + '</small></div><img src="' + (F.LOGO || 'logo.png') + '" alt="Freedom"></div>' +
          '<div class="fFat"><span>FATURAR POR</span><strong>' + F.esc(t.company || '—') + '</strong></div>' +
          (lista(t.exchanges).length ? '<div class="fTroca"><b>⇄ TEM TROCA</b><span>' + lista(t.exchanges).length + ' ite' + (lista(t.exchanges).length > 1 ? 'ns' : 'm') + ' de troca · separar também</span></div>' : '') + al.map(function (a) { return '<p class="fAl">' + F.esc(a) + '</p>'; }).join('') +
          '<div class="fCli"><div class="fCliT"><div class="fCod"><small>CÓD. CLIENTE</small><strong>' + F.esc(t.customer_code) + '</strong></div><div class="fNome"><small>CLIENTE</small><h2>' + F.esc(t.customer) + '</h2></div>' + '</div><div><span><b>Cidade:</b> ' + F.esc(t.city || '') + ' - ' + F.esc(t.uf || '') + '</span><span><b>Rede:</b> ' + F.esc(t.network || '') + '</span>' + (canalPed(t) ? '<span><b>' + canalPed(t) + '</b></span>' : '') + '<span><b>Vendedor:</b> ' + F.esc(t.seller || '') + '</span><span><b>Tipo:</b> ' + F.esc(t.type || '') + '</span>' +
          '<span><b>Data:</b> ' + F.dataBR(t.date) + ' ' + F.esc(t.time || '') + '</span>' + (docCli(t) ? '<span><b>' + (docCli(t).length === 11 ? 'CPF' : 'CNPJ') + ':</b> ' + fmtDoc(docCli(t)) + '</span>' : '') + (t.oc ? '<span><b>OC:</b> ' + F.esc(t.oc) + '</span>' : '') + (t.carrier ? '<span><b>Transportadora:</b> ' + F.esc(t.carrier) + '</span>' : '') + '</div></div>' +
          (t.observation && t.observation !== t.oc ? '<p class="fObs"><b>Obs.: ' + F.esc(t.observation) + '</b></p>' : '') +
          folhaItens('Pedido ' + t.number, lista(t.items)) + folhaItens('TROCA DO PEDIDO ' + t.number + ' · SEPARAR TAMBÉM', lista(t.exchanges), true) +
          '<footer>Impresso em ' + F.esc(quando) + ' · ' + F.esc(rodape || 'Estado do WMC consultado no momento da impressão') + '</footer></section>';
      }).join('');
    }).join('');
  }
  /** Pedidos preparados já aparecem em "Impresso" na hora; a lista do site confirma por trás (leva ~40 s). */
  function impFeitos() { try { return JSON.parse(localStorage.getItem('imp_feitos') || '{}') || {}; } catch (e) { return {}; } }
  /** Aplica na lista: o que foi impresso pelo nosso sistema continua em "Impresso" mesmo sem o WMC marcar; quando o pedido anda no WMC, sai da lista. */
  function aplicarFeitos(d) {
    if (!d) return d; var f = impFeitos(), agora = Date.now(), mudou = false;
    d.orders.forEach(function (o) {
      var t = f[o.n]; if (!t) return;
      if (o.st !== 'imprimir' && o.st !== 'travado') { delete f[o.n]; mudou = true; return; }
      if (agora - t < 30 * 864e5) o.st = 'impresso'; else { delete f[o.n]; mudou = true; }   // impresso pelo nosso sistema: vale até o pedido andar (máx. 30 dias)
    });
    if (mudou) try { localStorage.setItem('imp_feitos', JSON.stringify(f)); } catch (e) { }
    return d;
  }
  /** Põe os pedidos em "Impresso" na tela na hora (sem esperar o site). recarregar=true busca a lista do site depois. */
  function impMarcarImpressos(lst, recarregar) {
    var s = st('imp'), nums = {}, n = 0, f = impFeitos(); lst.forEach(function (x) { x = String(x); nums[x] = 1; f[x] = Date.now(); });
    try { localStorage.setItem('imp_feitos', JSON.stringify(f)); } catch (e) { }
    s.marc = {};
    if (s.d) { s.d.orders.forEach(function (o) { if (nums[o.n] && (o.st === 'imprimir' || o.st === 'travado')) { o.st = 'impresso'; n++; } }); impGuardar(s.d); }
    if (n) F.toast(n + ' pedido' + (n > 1 ? 's foram' : ' foi') + ' para Impresso');
    if (recarregar) carregarImp(true); else if (impNaTela()) redesenhar();
  }

  // ---- confirmação da impressão em segundo plano ----
  // Ao "Confirmar impressão" a janela fecha na hora e o registro vai para esta fila (guardada no aparelho).
  // A fila tenta sozinha até o site aceitar, mesmo se a pessoa sair da tela (continua quando a Logística abrir de novo).
  // Se o site disser que o estado mudou (ex.: a 1ª tentativa gravou mas a resposta se perdeu), busca a lista e
  // reenvia só o que ainda está "para imprimir"; se já está tudo impresso, dá como registrado.
  var CF_K = 'imp_conf_fila';
  function cfLer() { try { return JSON.parse(localStorage.getItem(CF_K) || '[]') || []; } catch (e) { return []; } }
  function cfGravar(l) { try { if (l.length) localStorage.setItem(CF_K, JSON.stringify(l)); else localStorage.removeItem(CF_K); } catch (e) { } }
  function cfAchar(id) { return cfLer().filter(function (x) { return x.id === id; })[0] || null; }
  function cfAtualizar(id, mud) { var l = cfLer(); l.forEach(function (x) { if (x.id === id) Object.keys(mud).forEach(function (k) { x[k] = mud[k]; }); }); cfGravar(l); }
  function cfTirar(id) { cfGravar(cfLer().filter(function (x) { return x.id !== id; })); }
  function cfNovoId() { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'app-' + Date.now() + '-' + Math.random().toString(16).slice(2); }
  /** Selo ⚠ no pedido que está em Impresso mas o site ainda não registrou (guardado sem internet ou recusado). */
  var _cfM = { raw: null, m: {} };
  function cfSelo(nn) {
    var raw = null; try { raw = localStorage.getItem(CF_K); } catch (e) { }
    if (raw !== _cfM.raw) { _cfM = { raw: raw, m: {} }; cfLer().forEach(function (x) { lista(x.nums).forEach(function (k) { _cfM.m[String(k)] = x.falhou ? 'f' : 'e'; }); }); }
    var v = _cfM.m[String(nn)]; if (!v) return '';
    return v === 'f' ? '<span class="bdg ro">⚠ site não registrou a impressão</span>' : '<span class="bdg la">⚠ falta registrar no site</span>';
  }
  function cfLista(l) { return l.map(function (n) { return '#' + F.esc(n); }).join(', '); }
  /** Números, reimpressões e grupos de transporte a partir das folhas do site. */
  function cfDeGrupos(gs) {
    var todos = [], re = [], jun = [];
    gs.forEach(function (g) {
      g.forEach(function (t) { var nn = String(t.number); if (todos.indexOf(nn) < 0) todos.push(nn); if (['impresso', 'conferido', 'faturado'].indexOf(t.stage) >= 0 && re.indexOf(nn) < 0) re.push(nn); });
      if (g.length > 1 && g.every(function (x) { return !x.alone; })) jun.push(g.map(function (x) { return String(x.number); }));
    });
    return { nums: todos, re: re, jun: jun };
  }
  // Regra: até 3 tentativas sozinho. Não foi: o pedido volta para "Para impressão" com aviso e botão "Confirmar impressão".
  // Sem internet NÃO conta tentativa: a confirmação fica guardada no aparelho e vai quando a internet voltar (até 7 dias).
  var CF_MAX = 3, cfOcupado = false;
  function semNet() { return navigator.onLine === false; }
  function cfRodar() {
    if (cfOcupado || semNet()) return; var agora = Date.now();
    var it = cfLer().filter(function (x) { return !x.falhou && (x.pronto || agora - x.em > 3 * 60000) && (x.prox || 0) <= agora && !(x.rodando && agora - x.rodando < 120000); })[0];
    if (!it) return;
    cfOcupado = true; cfAtualizar(it.id, { rodando: agora });
    var tent = (it.tent || 0) + 1;
    var fim = function (mud) { if (mud) cfAtualizar(it.id, Object.assign({ rodando: 0 }, mud)); cfOcupado = false; };
    var deNovo = function (msg, mud) {   // falhou esta tentativa: tenta de novo ou, na 3ª, desiste e avisa
      if (tent >= CF_MAX) { fim({ tent: tent }); cfFalhou(Object.assign({}, it, mud || {}), msg); return; }
      fim(Object.assign({ tent: tent, prox: Date.now() + 15000 * tent }, mud || {}));   // 15 s, depois 30 s
    };
    X.enviar('POST', '/logistics/printing/confirm', { order_numbers: it.nums, reprint_order_numbers: it.re || [], request_id: it.rid || it.id }).then(function () {
      cfTirar(it.id); cfOcupado = false; cfOk(it, '');
    }).catch(function (e) {
      var s = e.status;
      if (!s) {   // sem conexão com o site (internet caiu): não conta tentativa, fica guardada e tenta de novo
        if (Date.now() - it.em > 7 * 864e5) { fim({ tent: CF_MAX }); cfFalhou(it, 'sem conexão com o site há 7 dias'); return; }
        var primeira = !it.semNet; fim({ semNet: true, prox: Date.now() + 30000 });
        if (primeira) { F.toast('Sem internet · a impressão ficou guardada e será registrada quando a conexão voltar'); if (impNaTela()) redesenhar(); }
        return;
      }
      if (s >= 500 || s === 429 || s === 401) { deNovo(e.message || 'o site não respondeu'); return; }   // site fora do ar ou sessão caiu
      if (s === 403) { tent = CF_MAX; deNovo(e.message); return; }   // sem permissão: não adianta repetir
      cfConferir(it, e, deNovo, fim);   // 409 "estado de impressão alterado" e outros: confere com a lista do site
    });
  }
  /** Busca a lista do site e vê o que de fato falta registrar. */
  function cfConferir(it, e, deNovo, fim) {
    var p = carregarImp(true);
    if (!p) { deNovo(e.message); return; }
    p.then(function () {
      var s = st('imp'); if (!s.d || s._e || Date.now() - (s.d.em || 0) > 120000) { deNovo(e.message); return; }
      var falta = it.nums.filter(function (n) { var o = pedImp(n), e0 = o && (o.sto || o.st); return e0 === 'imprimir' || e0 === 'travado'; });
      if (!falta.length) { cfTirar(it.id); cfOcupado = false; cfOk(it, 'já estava registrada'); return; }
      // reenvia só o que falta, com um código de envio novo (o site recusou o anterior)
      deNovo(e.message, { nums: falta, re: [], rid: cfNovoId() });
    });
  }
  /** Botão "Confirmar impressão" do aviso: começa outra rodada de 3 tentativas. */
  function cfTentarDeNovo(id) {
    var it = cfAchar(id); X.fechar(); if (!it) return;
    cfAtualizar(id, { falhou: false, msg: '', tent: 0, rid: cfNovoId(), prox: 0, rodando: 0, pronto: true });
    impMarcarImpressos(it.nums, false);
    F.toast('Enviando a confirmação de novo…');
    cfRodar();
  }
  /** "Não foram impressas": tira o aviso e deixa os pedidos em Para impressão. */
  function cfDescartar(id) {
    var it = cfAchar(id); cfTirar(id); X.fechar();
    if (it) {   // volta para Para impressão (o que o site diz)
      var f = impFeitos(); lista(it.nums).forEach(function (n) { delete f[String(n)]; }); try { localStorage.setItem('imp_feitos', JSON.stringify(f)); } catch (e) { }
      var s = st('imp'); if (s.d) { s.d.orders.forEach(function (o) { if (it.nums.indexOf(o.n) >= 0 && o.st === 'impresso' && (o.sto === 'imprimir' || o.sto === 'travado')) o.st = o.sto; }); impGuardar(s.d); }
    }
    F.toast('Os pedidos voltaram para Para impressão'); redesenhar();
  }
  /** Aviso no topo da Impressão: confirmações que não foram para o site, com o botão para tentar de novo. */
  function cfAvisos() {
    var esp = cfLer().filter(function (x) { return !x.falhou && (x.semNet || semNet()); });
    var hEsp = esp.length ? '<div class="card avImp"><div class="avT"><b>Impressões guardadas no aparelho</b><span>' + (semNet() ? 'sem internet agora' : 'aguardando o site') + '</span></div>' +
      esp.map(function (x) {
        return '<div class="avL la"><i>⏳</i><p><b>Pedidos ' + cfLista(x.nums) + '</b><span>Impresso em ' + X.dh(new Date(x.em).toISOString()) + ' · será registrado no site sozinho quando a internet voltar.</span></p>' +
          (semNet() ? '' : '<div class="avA"><button class="btn cl mini" data-act="cfDeNovo" data-v="' + F.esc(x.id) + '">Enviar agora</button></div>') + '</div>';
      }).join('') + '</div>' : '';
    var l = cfLer().filter(function (x) { return x.falhou; }); if (!l.length) return hEsp;
    return hEsp + cfAvisosFalhou(l);
  }
  function cfAvisosFalhou(l) {
    return '<div class="card avImp"><div class="avT"><b>Impressão não registrada no site</b><span>' + l.length + ' envio' + (l.length > 1 ? 's' : '') + '</span></div>' +
      l.map(function (x) {
        return '<div class="avL ro"><i>' + F.ic('alerta') + '</i><p><b>Pedidos ' + cfLista(x.nums) + '</b><span>Tentei ' + CF_MAX + ' vezes e o site não registrou' + (x.msg ? ' (' + F.esc(x.msg) + ')' : '') + '. As folhas <b>podem já ter sido impressas</b>.</span></p>' +
          '<div class="avA"><button class="btn cl mini" data-act="cfDescartar" data-v="' + F.esc(x.id) + '">Não foram impressas</button><button class="btn ro mini" data-act="cfDeNovo" data-v="' + F.esc(x.id) + '">Confirmar impressão</button></div></div>';
      }).join('') + '</div>';
  }
  function cfOk(it, obs) {
    F.toast('Impressão registrada no site' + (obs ? ' (' + obs + ')' : '') + ' · ' + it.nums.length + ' pedido' + (it.nums.length > 1 ? 's' : ''));
    lista(it.jun).forEach(function (g) { X.enviar('POST', '/logistics/printing/groups', { order_numbers: g }).catch(function (e) { F.toast(e.message || 'Falha ao agrupar pedidos'); }); });
    if (impNaTela() && !st('imp')._c) carregarImp(true);
  }
  function cfFalhou(it, msg) {
    // o pedido CONTINUA em Impresso (decisão do usuário), com o selo ⚠ e o aviso no topo com os botões
    cfAtualizar(it.id, { falhou: true, msg: msg || '', nums: it.nums, re: it.re || [], rid: it.rid || it.id });
    cfDeNovoFn = function () { cfTentarDeNovo(it.id); }; cfDescFn = function () { cfDescartar(it.id); };
    X.modal('Impressão não registrada no site', 'Tentei ' + CF_MAX + ' vezes registrar a impressão de ' + cfLista(it.nums) + (msg ? ': ' + F.esc(msg) : '') + '.',
      '<p class="cs" style="margin:0">Os pedidos ficaram em <b>Impresso</b> com o sinal ⚠. Toque em <b>Confirmar impressão</b> para enviar de novo, ou em <b>Não foram impressas</b> se as folhas não saíram.</p>',
      [['cfDesc', 'Não foram impressas', 'cl'], ['cfDeNovo', 'Confirmar impressão', 'ro']]);
    if (impNaTela()) redesenhar();
  }
  var cfDeNovoFn = null, cfDescFn = null;
  setInterval(cfRodar, 15000);
  setTimeout(cfRodar, 3000);   // abriu a Logística com confirmação pendente: continua de onde parou
  // a internet voltou: manda na hora o que ficou guardado
  window.addEventListener('online', function () { var l = cfLer(); l.forEach(function (x) { if (!x.falhou) x.prox = 0; }); cfGravar(l); setTimeout(cfRodar, 1500); if (impNaTela()) redesenhar(); });
  window.addEventListener('offline', function () { if (impNaTela()) redesenhar(); });
  // ---- imprimir: as folhas saem na hora com a lista que o app já tem; o site confirma por trás ----
  // (o site leva vários segundos para "preparar"; antes a pessoa esperava isso para ver e imprimir)
  function itemObj(i) { return { code: i[0], description: i[1], quantity: i[2], unit: i[3], location: i[4], barcode: i[5], price: i[6], total: i[7] }; }
  function ticketDe(o) {
    return { number: o.n, stage: o.st, alone: o.so, type: o.tp, company: o.emp, related_printed: o.rel || [], customer: o.cli, customer_code: o.cod, customer_document: o.doc, internal_external: o.canal, city: o.cid, uf: o.uf, network: o.rede,
      seller: o.vend, date: o.dt, time: o.h, delivery: o.ent, oc: o.oc, carrier: o.car, observation: o.obs, items: lista(o.it).map(itemObj), exchanges: lista(o.tr).map(itemObj) };
  }
  /** Monta as folhas com os dados do app, se der para confiar: lista recente, todos os pedidos achados, sem item bloqueado. */
  function gruposLocais(nums, qualquerIdade) {   // qualquerIdade: sem internet, vale a última lista guardada, mesmo antiga
    var d = st('imp').d; if (!d || (!qualquerIdade && Date.now() - (d.em || 0) > 15 * 60000)) return null;
    var ps = nums.map(pedImp); if (ps.some(function (o) { return !o || !o.it || o.bloq.length || o.it.some(function (i) { return i.length < 8; }); })) return null;
    var g = {}, ordem = [];
    ps.forEach(function (o) { var k = o.so ? 'so:' + o.n : 'c:' + o.cod; if (!g[k]) { g[k] = []; ordem.push(k); } g[k].push(o); });
    return ordem.map(function (k) { return g[k].sort(function (a, b) { return (a.dt + a.h) < (b.dt + b.h) ? -1 : 1; }).map(ticketDe); });
  }
  function assinatura(t) { return lista(t.items).concat(lista(t.exchanges)).map(function (i) { return i.code + ':' + F.n(i.quantity); }).sort().join(','); }
  function abrirFolhas(grupos, quando, aviso, rodape) {
    var velho = document.getElementById('folhas'); if (velho) velho.remove();
    var ov = document.createElement('div'); ov.id = 'folhas'; ov.className = 'folhasOv';
    var nf = grupos.reduce(function (x, g) { return x + g.length; }, 0);
    ov.innerHTML = '<div class="fTopo"><b>' + nf + ' folha' + (nf > 1 ? 's' : '') + ' de separação</b><span id="fEstado" class="cs" style="margin:0">' + (aviso || '') + '</span><span style="flex:1"></span><button class="btn cl mini" id="fFechar">Fechar</button><button class="btn ro mini" id="fImprimir">Imprimir</button></div><div class="fPags">' + folhas(grupos, quando, rodape) + '</div>';
    document.body.appendChild(ov); document.documentElement.classList.add('comFolhas');
    document.getElementById('fFechar').onclick = function () { ov.remove(); document.documentElement.classList.remove('comFolhas'); };
    return ov;
  }
  function imprimirJa(titulo) { try { if (window.App && App.imprimir) App.imprimir(titulo); else window.print(); } catch (e) { window.print(); } }
  function impFolhas(modo) {
    var s = st('imp'), nums = Object.keys(s.marc); if (!nums.length) return;
    var quando = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }), off = semNet(), locais = gruposLocais(nums) || (off ? gruposLocais(nums, true) : null), impresso = false, oficiais = null, semSite = off;
    if (off && !locais) { X.modal('Sem internet', 'Não dá para montar estas folhas agora.', '<p class="cs" style="margin:0">A lista guardada no aparelho não tem todos os itens destes pedidos (ou algum tem produto bloqueado). Quando a internet voltar, imprima de novo.</p>', [['cancelar', 'Entendi', 'ro']]); return; }
    var b = document.querySelector('[data-act="impFolhas"][data-v="' + modo + '"]'); if (b && !locais) { b.disabled = true; b.textContent = 'Preparando as folhas…'; }
    // ---- igual ao site: depois de imprimir, pergunta se as folhas saíram; só "Confirmar impressão" registra no site ----
    // Confirmar fecha tudo NA HORA: os pedidos vão para Impresso na tela e o registro no site segue pela fila (cfRodar).
    var reqId = cfNovoId(), jaConfirmou = false;
    var depoisDeImprimir = function () {
      impresso = true;
      setTimeout(function () {
        X.modal('As folhas foram impressas?', 'Confirme apenas após verificar a saída da impressora. Cancelar mantém os pedidos na fila.', '', [['impNaoImp', 'Não foram impressas', 'cl'], ['impConf', 'Confirmar impressão', 'ro']]);
        impConfFn = confirmarJa;
        impNaoImpFn = function () { X.fechar(); F.toast('Os pedidos continuam em Para impressão'); };
      }, 400);
    };
    var confirmarJa = function () {
      X.fechar(); var ov = document.getElementById('folhas'); if (ov) { ov.remove(); document.documentElement.classList.remove('comFolhas'); }
      if (jaConfirmou) return;   // reimpressão das folhas que mudaram: o registro já está na fila
      jaConfirmou = true;
      var base = cfDeGrupos(oficiais || locais || nums.map(function (n) { return [{ number: n }]; }));
      // sem o site (internet caiu): vai com os pedidos que saíram nas folhas, sem esperar o "preparar"
      var l = cfLer(); l.push({ id: reqId, rid: reqId, nums: base.nums, re: base.re, jun: base.jun, pronto: !!oficiais || semSite, semNet: semSite || undefined, em: Date.now(), tent: 0, c409: 0, prox: 0 }); cfGravar(l);
      if (semSite) F.toast('Sem internet · a impressão ficou guardada e será registrada quando a conexão voltar');
      impMarcarImpressos(base.nums, false);
      cfRodar();
    };
    var ligar = function (ov) { ov.querySelector('#fImprimir').onclick = function () { imprimirJa('Separacao_' + nums[0]); depoisDeImprimir(); }; };
    if (locais) {   // na hora, sem esperar o site
      ligar(abrirFolhas(locais, quando, off ? 'Sem internet · lista guardada de ' + X.dh(st('imp').d.em) : 'Conferindo com o site…', 'Estado do WMC da lista de ' + X.dh(st('imp').d.em) + (off ? ' · impresso sem internet' : ' · conferido com o site ao imprimir')));
      if (modo === 'imprimir') setTimeout(function () { imprimirJa('Separacao_' + nums[0]); depoisDeImprimir(); }, 60);
    }
    if (off) { if (b) b.disabled = false; return; }   // sem internet: não pede ao site; a confirmação fica guardada na fila
    var corpoPrep = { order_numbers: nums, join_open_orders: !!s.juntar, excluded_networks: semRedes() }, tent = 0;
    var preparar = function () {
      return X.enviar('POST', '/logistics/printing/prepare', corpoPrep).catch(function (e) {
        var lentoE = !e.status || e.status >= 500;
        if (lentoE && tent < 5) {   // site lento/sobrecarregado: não desiste, tenta de novo
          tent++; var est = document.getElementById('fEstado'); if (est) est.textContent = 'Site lento · tentando de novo (' + tent + ')…';
          if (b && !locais) b.textContent = 'Site lento · tentando de novo…';
          return new Promise(function (ok) { setTimeout(ok, 15000); }).then(preparar);
        }
        throw e;
      });
    };
    preparar().then(function (r) {
      var grupos = lista(r && r.groups).map(function (g) { return lista(g).filter(function (t) { var o = pedImp(t.number); return !(o && foraImp(o) && nums.indexOf(String(t.number)) < 0); }); }).filter(function (g) { return g && g.length; });
      if (!grupos.length) { var e0 = document.getElementById('fEstado'); if (e0) e0.textContent = ''; F.toast('Nenhum pedido disponível para imprimir'); if (jaConfirmou) cfTirar(reqId); return; }
      oficiais = grupos;
      if (jaConfirmou && cfAchar(reqId)) {   // já confirmou antes do site preparar: completa a fila com os pedidos oficiais (inclui os que o site juntou)
        var of = cfDeGrupos(grupos); cfAtualizar(reqId, { nums: of.nums, re: of.re, jun: of.jun, pronto: true, prox: 0 }); impMarcarImpressos(of.nums, false); cfRodar();
      }
      if (!locais) { ligar(abrirFolhas(grupos, quando)); if (modo === 'imprimir') { setTimeout(function () { imprimirJa('Separacao_' + nums[0]); depoisDeImprimir(); }, 60); } return; }
      // confere com o que já saiu: pedido a mais (juntou outro do cliente) ou itens diferentes no WMC
      var ja = {}; locais.forEach(function (g) { g.forEach(function (t) { ja[t.number] = assinatura(t); }); });
      var dif = []; grupos.forEach(function (g) { g.forEach(function (t) { if (ja[String(t.number)] !== assinatura(t)) dif.push(t); }); });
      var est = document.getElementById('fEstado');
      if (!dif.length) { if (est) est.textContent = 'Conferido com o site'; return; }
      if (est) est.textContent = 'Conferido com o site · ' + dif.length + ' folha' + (dif.length > 1 ? 's mudaram' : ' mudou');
      var difG = grupos.map(function (g) { return g.filter(function (t) { return dif.indexOf(t) >= 0; }); }).filter(function (g) { return g.length; });
      X.modal('Folhas atualizadas pelo site', dif.length + ' folha' + (dif.length > 1 ? 's mudaram' : ' mudou') + ' no WMC (' + dif.map(function (t) { return '#' + F.esc(t.number); }).join(', ') + '). Imprima de novo só ' + (dif.length > 1 ? 'essas' : 'essa') + '.', '', [['cancelar', 'Depois', 'cl'], ['impDif', 'Ver e imprimir', 'ro']]);
      impDifFn = function () { X.fechar(); ligar(abrirFolhas(difG, quando, 'Atualizadas pelo site')); };
    }).catch(function (e) {
      var est = document.getElementById('fEstado'); if (est) est.textContent = '';
      var conexao = !e.status;   // não chegou no site (internet ou site fora)
      if (jaConfirmou) { cfAtualizar(reqId, { pronto: true, semNet: conexao || undefined }); cfRodar(); return; }   // já confirmou: a fila tenta registrar mesmo assim e avisa se o site recusar
      if (conexao && locais) { semSite = true; if (est) est.textContent = 'Sem conexão com o site · a confirmação fica guardada e vai quando voltar'; return; }
      if (conexao && !locais) {   // o site não respondeu e a lista não era recente: oferece imprimir com a lista guardada
        var velhos = gruposLocais(nums, true);
        if (velhos) {
          var d0 = st('imp').d;
          X.modal('Sem conexão com o site', 'Dá para imprimir com a lista guardada no aparelho (de ' + X.dh(d0.em) + ').', '<p class="cs" style="margin:0">A confirmação fica guardada e é enviada sozinha quando a conexão voltar.</p>', [['cancelar', 'Agora não', 'cl'], ['impOff', 'Imprimir com a lista guardada', 'ro']]);
          impOffFn = function () { X.fechar(); semSite = true; locais = velhos; ligar(abrirFolhas(velhos, quando, 'Sem conexão · lista guardada de ' + X.dh(d0.em), 'Estado do WMC da lista de ' + X.dh(d0.em) + ' · impresso sem conexão com o site')); if (modo === 'imprimir') setTimeout(function () { imprimirJa('Separacao_' + nums[0]); depoisDeImprimir(); }, 60); };
          return;
        }
      }
      if (locais) X.modal('O site não preparou a impressão', F.esc(e.message || 'O site não respondeu'), '<p class="cs" style="margin:0">Os pedidos continuam em <b>Para impressão</b>. Tente imprimir de novo daqui a pouco.</p>', [['cancelar', 'Entendi', 'ro']]);
      else F.toast(e.message || 'Não consegui preparar as folhas');
    }).then(function () { if (b) { b.disabled = false; } redesenhar(); });
  }
  var impDifFn = null, impConfFn = null, impNaoImpFn = null, impOffFn = null;

  // =====================================================================
  // Imagens (PNG) iguais às do site: Standby e Relatório de Pendências
  // =====================================================================
  function quandoImg() { var d = new Date(); return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  function pngStandby() {
    var s = st('sb'); if (!s.sel || !s.sum) { F.toast('Espere o Standby carregar'); return; }
    var sels = lista(s.sel.items), bl = [{ tipo: 'card', blocos: [{ tipo: 'hero', rot: 'Total combinado (sem duplicar)', valor: F.n(s.sum.combined_value), pill: X.int(s.sum.distinct_orders) + ' pedidos', sub: X.int(s.sum.active_selections) + ' seleções ativas' }] }];
    CATS.forEach(function (c) {
      var l = sels.filter(function (x) { return x.category === c[0]; });
      bl.push({ tipo: 'tabela', titulo: c[1], d: l.length ? l.length + ' item(ns)' : '', cols: [[X.cap(c[2]), 'l', 0.46], ['Motivo', 'l', 0.3], ['Valor', 'r', 0.24, 1]],
        linhas: l.map(function (x) { return [x.item_value, (x.reason || '').trim() || '—', F.brl(x.value)]; }) });
    });
    F.gerarImagem({ titulo: 'Standby', sub: 'Painel de Pendências · ' + quandoImg(), arquivo: 'freedom-logistica-standby', blocos: bl });
  }
  function pngRelatorio() {
    var s = st('rel'), it = lista(s.snaps && s.snaps.items); if (!it.length || !s.prods) { F.toast('Espere o Relatório carregar'); return; }
    var sn = it.filter(function (x) { return String(x.id) === String(s.snap); })[0] || it[0], pr = lista(s.prods.items);
    var bl = [{ tipo: 'card', blocos: [{ tipo: 'linha', r: 'TOTAL PENDENTE', v: F.brl(sn.pending_total_at_snapshot), c: 'vermelho' }, { tipo: 'linha', r: 'STANDBY', v: F.brl(sn.standby_value), c: 'azul' }, { tipo: 'linha', r: 'EQUIPE TEM PENDENTE', v: F.brl(sn.team_pending), c: 'verde' }] }];
    [['IN_PRODUCTION', 'Itens em Produção', 'azul'], ['OUT_OF_STOCK', 'Itens sem estoque', 'rosa']].forEach(function (g) {
      var l = pr.filter(function (x) { return x.status === g[0]; });
      bl.push({ tipo: 'tabela', titulo: g[1], cor: g[2], d: l.length + ' produto(s)', cols: [['Produto', 'l', 0.36], ['Valor un.', 'r', 0.15], ['Valor Total', 'r', 0.19, 1], ['Qtd Vend.', 'r', 0.15], ['Nº Ped.', 'r', 0.15]],
        linhas: l.map(function (x) { return [x.product, x.unit_value != null ? F.brl(x.unit_value) : '—', F.brl(x.value), qtd(x.quantity), X.int(x.distinct_orders)]; }) });
    });
    F.gerarImagem({ titulo: 'Relatório de Pendências', sub: 'Painel de Pendências · snapshot #' + sn.id + ' de ' + X.dh(sn.created_at), arquivo: 'freedom-logistica-pendencias', blocos: bl });
  }

  function descFiltros(partes) { partes = partes.filter(Boolean); return partes.length ? [{ tipo: 'nota', t: 'Filtros: ' + partes.join(' · ') }] : []; }
  function faixa(fx) { return [fx.ini || fx.fim ? 'de ' + (fx.ini ? F.dataBR(fx.ini) : 'início') + ' até ' + (fx.fim ? F.dataBR(fx.fim) : 'hoje') : '', fx.vmin ? 'valor ≥ ' + F.brl(fx.vmin) : '', fx.vmax ? 'valor ≤ ' + F.brl(fx.vmax) : '']; }
  function pngPed() {
    var s = st('ped'); if (!s.d) { F.toast('Espere os pedidos carregarem'); return; }
    var it = filtraPed(s.d.items), fx = s.fx || {}, tot = it.reduce(function (a, p) { return a + F.n(p.value); }, 0), por = {};
    it.forEach(function (p) { var c = p.effective_classification || 'PENDENCIA'; por[c] = por[c] || [0, 0]; por[c][0] += F.n(p.value); por[c][1]++; });
    var linhas = [['PENDENCIA', 'Pendência', 'laranja'], ['EQUIPE', 'Equipe', 'azul'], ['FINALIZADO', 'Finalizado', 'verde']].map(function (c) { var v = por[c[0]] || [0, 0]; return { tipo: 'linha', r: c[1] + ' · ' + v[1] + (v[1] === 1 ? ' pedido' : ' pedidos'), v: F.brl(v[0]), c: c[2] }; });
    var bl = [{ tipo: 'card', blocos: [{ tipo: 'hero', rot: 'Pedidos pendentes', valor: tot, pill: it.length + (it.length === 1 ? ' pedido' : ' pedidos') }].concat(linhas) }];
    bl = bl.concat(descFiltros([s.busca ? 'busca "' + s.busca.trim() + '"' : '', s.rede ? 'rede ' + s.rede : '', s.cls ? nomeCls(s.cls) : '', fx.mot === 'com' ? 'com motivo' : fx.mot === 'sem' ? 'sem motivo' : fx.mot ? 'motivo "' + fx.mot + '"' : '', fx.conf ? (fx.conf === 'nenhuma' ? 'sem conferência' : 'conferência ' + (CONF[fx.conf] || fx.conf)) : ''].concat(faixa(fx))));
    bl.push({ tipo: 'tabela', titulo: 'Pedidos', d: it.length + ' pedido(s)', lim: 250, cols: [['Cliente', 'l', 0.39], ['Pedido', 'l', 0.14], ['Data', 'l', 0.12], ['Class.', 'l', 0.15], ['Valor', 'r', 0.2, 1]],
      linhas: it.map(function (p) { var r = [p.customer || '—', p.order_number, X.dm(p.order_date), nomeCls(p.effective_classification), F.brl(p.value)], m = (p.reason || '').trim(); if (m) r.sub = 'Motivo: ' + m; return r; }) });
    F.gerarImagem({ titulo: 'Controle de Pedidos', sub: 'Logística · ' + quandoImg(), arquivo: 'freedom-logistica-pedidos', blocos: bl });
  }
  function pngVp(b) {
    var s = st('vp'); if (b) { b.disabled = true; b.lastChild.textContent = ' Juntando os pedidos…'; }
    vpTodos().then(function (todos) {
      if (b) { b.disabled = false; b.lastChild.textContent = ' Gerar imagem (PNG)'; }
      var it = filtraVp(todos), fx = s.fx || {}, tot = it.reduce(function (a, i) { return a + F.n(i.value); }, 0);
      var bl = [{ tipo: 'card', blocos: [{ tipo: 'hero', rot: 'Valor dos pedidos pendentes', valor: tot, pill: it.length + (it.length === 1 ? ' pedido' : ' pedidos'), sub: it.length ? 'Ticket médio ' + F.brl(tot / it.length) : '' }] }];
      bl = bl.concat(descFiltros([s.busca ? 'busca "' + s.busca.trim() + '"' : ''].concat(faixa(fx))));
      bl.push({ tipo: 'tabela', titulo: 'Pedidos', d: it.length + ' pedido(s)', lim: 250, cols: [['Cliente', 'l', 0.38], ['Pedido', 'l', 0.13], ['Data', 'l', 0.17], ['Dias', 'r', 0.1], ['Valor', 'r', 0.22, 1]],
        linhas: it.map(function (i) { var dd = diasPend(i), r = [i.customer || '—', i.order_number, F.dataBR(i.order_date), dd == null ? '—' : String(dd), F.brl(i.value)], m = motivoVp(i); if (m) r.sub = 'Motivo: ' + m; return r; }) });
      F.gerarImagem({ titulo: 'Valor Pedido', sub: 'Logística · ' + quandoImg(), arquivo: 'freedom-logistica-valor-pedido', blocos: bl });
    }).catch(function (e) { if (b) { b.disabled = false; b.lastChild.textContent = ' Gerar imagem (PNG)'; } falhou(e); });
  }
  var CORES_TIPO = { V: '#1fbf8f', C: '#8b6cf0', '1': '#4f7cff', B: '#f0a53a', P: '#2bb673', O: '#e5484d', D: '#3b82f6', Q: '#f59e0b', M: '#10b981', T: '#f97316', '5': '#a855f7', '7': '#ef4444', '6': '#7c3aed', A: '#60a5fa' };
  /** Imagem do Faturamento Diário (dia escolhido + período), sem sair da tela. */
  function pngDia() {
    var s = st('dia'), d = s.d;
    if (!d) { F.toast('Carregando o faturamento…'); carregarDia().then(function () { if (st('dia').d) pngDia(); }); return; }
    var dias = lista(d.days).slice().sort(function (a, b) { return a.invoice_date < b.invoice_date ? -1 : 1; }), dia = d.selected_day || d.latest_day;
    if (!dia) { F.toast('Sem faturamento no período'); return; }
    var tot = F.n(dia.total_value), tipos = lista(dia.types).slice().sort(function (a, b) { return F.n(b.value) - F.n(a.value); }), f = s.f || {};
    var idx = dias.map(function (x) { return x.invoice_date; }).indexOf(dia.invoice_date), ant = idx > 0 ? dias[idx - 1] : null, cmp = [];
    var pv = function (a, b) { if (!b) return ''; var v = a / b - 1; return (v >= 0 ? '+' : '') + F.um(v * 100, 1) + '%'; };
    if (ant && F.n(ant.total_value)) cmp.push(pv(tot, F.n(ant.total_value)) + ' vs ' + X.dm(ant.invoice_date));
    if (F.n(d.daily_average)) cmp.push(pv(tot, F.n(d.daily_average)) + ' vs média');
    var PAL = ['#4f7cff', '#f0a53a', '#1fbf8f', '#8b6cf0', '#e84b8a', '#3b82f6', '#f97316', '#10b981'];
    var cor = function (t) { return CORES_TIPO[t.order_type_code] || PAL[Math.max(0, tipos.indexOf(t)) % PAL.length]; };
    var hero = [{ tipo: 'hero', rot: 'Faturamento do dia ' + F.dataBR(dia.invoice_date), valor: tot, pill: X.int(dia.order_count) + (F.n(dia.order_count) === 1 ? ' pedido' : ' pedidos'), sub: cmp.join('  ·  ') }];
    if (tot > 0 && tipos.length) hero.push({ tipo: 'dist', partes: tipos.map(function (t) { return { frac: Math.max(0.005, F.n(t.value) / tot), cor: cor(t) }; }) });
    var bl = [{ tipo: 'card', blocos: hero }];
    if (tipos.length) { bl.push({ tipo: 'secao', t: 'Por tipo de operação', d: String(tipos.length) });
      bl.push({ tipo: 'tipos', itens: tipos.map(function (t) { var np = F.n(t.order_count); return { nome: t.order_type_label, valor: F.brl(t.value), sub: np + (np === 1 ? ' pedido' : ' pedidos'), pct: F.um(F.n(t.day_percentage), 1) + '%', cor: cor(t) }; }) }); }
    var ult = dias.slice(-22), somaP = dias.reduce(function (a, x) { return a + F.n(x.total_value); }, 0);
    bl.push({ tipo: 'card', blocos: [{ tipo: 'colunas', titulo: 'Faturamento por dia', d: ult.length + ' dias', media: F.n(d.daily_average), txtMedia: 'média ' + X.k(d.daily_average),
      dados: ult.map(function (x, i) { return { v: F.n(x.total_value), on: x.invoice_date === dia.invoice_date, r: i % 4 === 0 || i === ult.length - 1 ? X.dm(x.invoice_date) : '' }; }) },
      { tipo: 'linha', r: 'Total no período (' + dias.length + ' dias)', v: F.brl(somaP) }, { tipo: 'linha', r: 'Média diária', v: F.brl(d.daily_average) }] });
    var op = s.op || {}, nomeCli = '';
    if (f.cli) lista(op.customers).forEach(function (c) { if (String(c.customer_code) === String(f.cli)) nomeCli = c.customer_name || f.cli; });
    bl = bl.concat(descFiltros([f.ini || f.fim ? (f.ini ? F.dataBR(f.ini) : '…') + ' a ' + (f.fim ? F.dataBR(f.fim) : '…') : '', f.cli ? 'cliente ' + (nomeCli || f.cli) : '', f.cid ? 'cidade ' + f.cid : '', f.ven ? 'vendedor ' + f.ven : '', f.tipo ? 'tipo ' + f.tipo : '']));
    tipos.forEach(function (t) {
      var os = lista(t.orders); if (!os.length) return;
      bl.push({ tipo: 'tabela', titulo: t.order_type_label + ' · ' + F.brl(t.value), cor: cor(t), d: os.length + ' pedido(s)', lim: 120, cols: [['Cliente', 'l', 0.44], ['Pedido', 'l', 0.15], ['NF', 'l', 0.15], ['Valor', 'r', 0.26, 1]],
        linhas: os.map(function (o) { return [o.customer_name || '—', o.order_number, o.invoice_number, F.brl(o.order_value)]; }) });
    });
    F.gerarImagem({ titulo: 'Faturamento Diário', sub: 'Dia ' + F.dataBR(dia.invoice_date) + ' · ' + quandoImg(), arquivo: 'Faturamento-' + X.dm(dia.invoice_date).replace('/', '-'), blocos: bl });
  }
  function periodoDia(v) {
    var h = X.hoje(), s = st('dia'); s.f = s.f || {};
    if (v === 'hoje') { s.f.ini = h; s.f.fim = h; }
    else if (v === '7') { s.f.ini = X.iso(new Date(X.de(h).getTime() - 6 * 864e5)); s.f.fim = h; }
    else if (v === 'mes') { s.f.ini = X.mes(h, 0)[0]; s.f.fim = h; }
    else if (v === 'ant') { var m = X.mes(h, -1); s.f.ini = m[0]; s.f.fim = m[1]; }
    s.per = v; s.dia = ''; s.abreF = true; carregarDia();
  }

  // =====================================================================
  // Toques e campos
  // =====================================================================
  var ACT = {
    pedCls: function (v) { var s = st('ped'); s.cls = s.cls === v ? '' : v; s.n = 40; carregarPed(); },
    pedMais: function () { st('ped').n = (st('ped').n || 40) + 60; redesenhar(); },
    pedItens: itensPed, vpItens: itensVp, pedEditar: editarPed,
    pedTroca: function (v, t) { trocarPed(v, t.getAttribute('data-c')); },
    pedVarios: function () { var s = st('ped'); s.varios = !s.varios; s.marc = {}; redesenhar(); },
    pedMarca: function (v, t) { var s = st('ped'); if (t.checked) s.marc[v] = 1; else delete s.marc[v]; redesenhar(); },
    pedTodos: function () { var s = st('ped'); filtraPed(s.d && s.d.items).slice(0, s.n || 40).forEach(function (p) { if (p.effective_classification !== 'FINALIZADO') s.marc[p.order_number] = 1; }); redesenhar(); },
    pedLote: lotePed,
    consModo: function (v) { st('cons').modo = v; redesenhar(); },
    impSub: function (v) { st('imp').sub = v; redesenhar(); window.scrollTo(0, 0); },
    impAvTodos: function () { var s = st('imp'); s.avTodos = !s.avTodos; redesenhar(); },
    cfDeNovo: function (v) { cfTentarDeNovo(v); }, cfDescartar: function (v) { cfDescartar(v); },
    impSoBloqX: function () { st('imp').soBloq = null; redesenhar(); },
    impEt: function (v) { var s = st('imp'); s.et = v; s.soBloq = null; s.sub = 'lista'; s.n = 25; redesenhar(); },
    impEtapa: function (v) { var s = st('imp'); s.sub = 'lista'; s.et = v === 'imprimir' || v === 'travado' ? 'imprimir' : v === 'impresso' ? 'impresso' : v === 'conferencia' ? 'separado' : PASSOS.some(function (p) { return p[0] === v; }) ? v : 'fim'; s.n = 25; redesenhar(); window.scrollTo(0, 0); },
    impMais: function () { var s = st('imp'); s.n = (s.n || 25) + 40; redesenhar(); },
    impRedes: function () { st('imp').redesTodas = true; redesenhar(); },
    impRedeIr: function (v) { var s = st('imp'); s.sub = 'lista'; s.et = 'imprimir'; s.f = { rede: v }; s.n = 25; redesenhar(); window.scrollTo(0, 0); },
    impAbre: function (v) { var s = st('imp'); s.ab = s.ab || {}; s.ab[v] = !s.ab[v]; redesenhar(); },
    impLocalVolta: function (v) { var p = v.split('|'), s = st('imp'); s[p[0]] = listaLocal(p[0]).filter(function (x) { return x !== p[1]; }); guardaLocal(p[0]); F.toast((p[0] === 'semcli' ? 'Cliente ' : 'Pedido #') + p[1] + ' voltou para a impressão'); redesenhar(); },
    impRedeVolta: function (v) { var s = st('imp'); s.semRedes = semRedes().filter(function (r) { return r !== v; }); guardaSemRedes(); F.toast('Rede ' + v + ' voltou para a impressão'); redesenhar(); },
    impVerBloq: function (v) { var s = st('imp'); s.sub = 'lista'; s.et = 'imprimir'; s.busca = ''; s.soBloq = v; s.n = 25; redesenhar(); window.scrollTo(0, 0); },
    impMarca: function (v, t) { var s = st('imp'); if (t.checked) s.marc[v] = 1; else delete s.marc[v]; redesenhar(); },
    impMarcaCli: function (v, t) { var s = st('imp'), i = v.indexOf('|'), cod = v.slice(0, i); var pul = 0; filtraImp(s.d.orders.filter(function (o) { return noPasso(s.et)(o) && o.cod === cod; })).forEach(function (o) { if (t.checked) { if (s.et === 'imprimir' && !imprimivel(o)) pul++; else s.marc[o.n] = 1; } else delete s.marc[o.n]; }); if (pul) F.toast(pul + ' pedido(s) não marcados: rede fora da impressão ou produto bloqueado'); redesenhar(); },
    impTodos: function () { var s = st('imp'), pul = 0; filtraImp(s.d.orders.filter(noPasso(s.et))).forEach(function (o) { if (s.et === 'imprimir' && !imprimivel(o)) pul++; else s.marc[o.n] = 1; }); if (pul) F.toast(pul + ' pedido(s) ficaram de fora: rede fora da impressão ou produto bloqueado'); redesenhar(); },
    impLimparSel: function () { st('imp').marc = {}; redesenhar(); },
    impSelNums: impSelecionarNums,
    impFolhas: impFolhas,
    impAgrupar: function () { var s = st('imp'), nums = Object.keys(s.marc); impConfirma('Agrupar ' + nums.length + ' pedidos?', 'Viram um grupo de transporte: ' + nums.map(function (n) { return '#' + n; }).join(', '), 'Agrupar', function () { return X.enviar('POST', '/logistics/printing/groups', { order_numbers: nums }).then(function () { s.marc = {}; impDepois('Pedidos agrupados'); }); }); },
    impDesagrupar: function (v) { impConfirma('Desagrupar o pedido #' + F.esc(v) + '?', 'Ele sai do grupo de transporte', 'Desagrupar', function () { return X.enviar('DELETE', '/logistics/printing/groups/' + encodeURIComponent(v)).then(function () { impDepois('Pedido desagrupado'); }); }); },
    impBloq: impBloq, impLib: impLib,
    impDesbloq: function (v) { impConfirma('Desbloquear ' + F.esc(v) + '?', 'Os pedidos com este item voltam para impressão', 'Desbloquear', function () { return X.enviar('DELETE', '/logistics/printing/blocks/' + encodeURIComponent(v)).then(function () { impDepois('Item ' + v + ' desbloqueado'); }); }); },
    impRemLib: function (v) { impConfirma('Remover esta liberação?', 'O item volta a bloquear esses pedidos', 'Remover', function () { return X.enviar('DELETE', '/logistics/printing/releases/' + encodeURIComponent(v)).then(function () { impDepois('Liberação removida'); }); }); },
    impLimpar: function () { var s = st('imp'); s.f = {}; s.n = 25; redesenhar(); },
    loteMarca: function (v, t) { var L = st('cons').lote; if (!L) return; if (t.checked) L.marc[v] = 1; else delete L.marc[v]; redesenhar(); },
    loteTodos: function () { var L = st('cons').lote; if (!L || !L.itens) return; var todos = L.itens.every(function (p) { return L.marc[p.order_number]; }); L.marc = {}; if (!todos) L.itens.forEach(function (p) { L.marc[p.order_number] = 1; }); redesenhar(); },
    loteMais: function () { var L = st('cons').lote; if (L) { L.n = (L.n || 30) + 60; redesenhar(); } },
    lotePor: lotePor, loteTirar: loteTirar,
    consIrProd: function (v) { var s = st('cons'); s.busca = v; buscar(s, 'sug', '/logistics/analysis/products' + X.q({ search: v.trim() })); mudou.consProd(v); window.scrollTo(0, 0); },
    consIrRede: function (v) { mudou.consRede(v); window.scrollTo(0, 0); },
    sbCat: function (v) { var s = st('sb'); s.cat = v; s.op = null; opcoesSb(); redesenhar(); },
    sbRem: sbRem, sbEnviar: sbEnviar, sbPng: pngStandby, relPng: pngRelatorio,
    relAdd: relAdd, relMover: relMover, relRem: relRem,
    irAba: function (v) { if (window.irAba) irAba(v); },
    fatSub: function (v) { st('fat').sub = v; redesenhar(); },
    diaLimpar: function () { var s = st('dia'); s.f = {}; s.dia = ''; s.per = ''; carregarDia(); },
    diaIr: function (v) { if (!v) return; st('dia').dia = v; carregarDia(); },
    diaTipoAb: function (v) { var s = st('dia'); s.abT = s.abT || {}; s.abT[v] = !s.abT[v]; redesenhar(); },
    diaAddCli: function () { diaAdd('customers'); }, diaAddTipo: function () { diaAdd('order-types'); },
    nfLimpar: function () { var s = st('nf'); s.f = {}; s.pag = 1; carregarNf(); },
    desmarcar: function (v) { var i = v.indexOf('|'), id = v.slice(0, i), val = v.slice(i + 1), sx = st(MULTI[id]); sx.mc[id] = marcados(sx, id).filter(function (x) { return x[0] !== val; }); redesenhar(); },
    desmarcarTodos: function (id) { st(MULTI[id]).mc[id] = []; redesenhar(); },
    mrMarca: function (v, t) { var i = v.indexOf('|'), k = v.slice(0, i); mr(st(k.split(':')[0]), k)[v.slice(i + 1)] = !!t.checked; redesenhar(); },
    mrTodos: function (k) { var sx = st(k.split(':')[0]), vals = (sx.mrAll || {})[k] || [], m = mr(sx, k), todos = vals.every(function (v) { return m[v]; }); vals.forEach(function (v) { m[v] = !todos; }); redesenhar(); },
    mrRem: function (k, b) {
      var tela = k.split(':')[0], tipo = k.split(':')[1], sx = st(tela), m = mr(sx, k), vals = ((sx.mrAll || {})[k] || []).filter(function (v) { return m[v]; });
      if (!vals.length) return;
      if (b) { b.disabled = true; b.textContent = 'Removendo…'; }
      var base = tela === 'nf' ? '/logistics/billing/report/exclusions/' : '/logistics/billing/daily/exclusions/';
      emSerie(vals, function (v) { return X.enviar('DELETE', base + tipo + '/' + encodeURIComponent(v)); }).then(function (r) {
        sx.mr[k] = {}; (tela === 'nf' ? nfDepois : diaDepois)(msgSerie(r, 'removidos'));
      });
    },
    pedPng: pngPed, vpPng: function (v, b) { pngVp(b); }, diaPng: pngDia, diaPer: periodoDia,
    pedFxLimpar: function () { st('ped').fx = {}; redesenhar(); },
    vpFxLimpar: function () { var s = st('vp'); s.fx = {}; s.pagF = 1; redesenhar(); },
    nfExPed: function () { nfEx('orders'); }, nfExCli: function () { nfEx('customers'); }, nfExTipo: function () { nfEx('order-types'); },
    cfLimpar: function () { var s = st('conf'); s.f = {}; s.pag = 1; carregarConf(); }
  };
  var MBOT = { cancelar: X.fechar, impOk: function () { if (impOkFn) impOkFn(); }, impDif: function () { if (impDifFn) impDifFn(); }, impConf: function () { if (impConfFn) impConfFn(); }, impNaoImp: function () { if (impNaoImpFn) impNaoImpFn(); }, cfDeNovo: function () { if (cfDeNovoFn) cfDeNovoFn(); }, impOff: function () { if (impOffFn) impOffFn(); }, cfDesc: function () { if (cfDescFn) cfDescFn(); }, loteOk: loteOk, loteTirarOk: loteTirarOk, salvarPed: salvarPed, sbRemOk: sbRemOk, sbEnviarOk: sbEnviarOk, relRemOk: relRemOk };
  var PAG = { vpF: [function () { var s = st('vp'); return { set pag(v) { s.pagF = v; } }; }, redesenhar], pend: [st.bind(null, 'pend'), carregarPend], vp: [st.bind(null, 'vp'), carregarVp], nf: [st.bind(null, 'nf'), carregarNf], conf: [st.bind(null, 'conf'), carregarConf],
    consPed: [function () { var s = st('cons'); return { set pag(v) { s.pagPed = v; } }; }, consPedidos] };

  document.addEventListener('click', function (ev) {
    var t = ev.target.closest ? ev.target.closest('[data-act],[data-m],[data-pag]') : null; if (!t || t.disabled) return;
    if (t.hasAttribute('data-m')) { var f = MBOT[t.getAttribute('data-m')]; if (f) f(); return; }
    if (t.hasAttribute('data-pag')) { var p = PAG[t.getAttribute('data-pag')]; if (p) { p[0]().pag = F.n(t.getAttribute('data-ir')); p[1](); window.scrollTo(0, 0); } return; }
    var a = t.getAttribute('data-act');
    if (a === 'diaRem') { diaRem(t.getAttribute('data-t'), t.getAttribute('data-v')); return; }
    if (a === 'nfRem') { nfRem(t.getAttribute('data-t'), t.getAttribute('data-v')); return; }
    if (ACT[a]) { if (t.type !== 'checkbox') ev.preventDefault(); ACT[a](t.getAttribute('data-v'), t); }
  });
  var digitou = {
    pedBusca: X.espera(function (v) { st('ped').busca = v; carregarPed(); }),
    pendBusca: X.espera(function (v) { var s = st('pend'); s.busca = v; s.pag = 1; carregarPend(); }),
    vpBusca: X.espera(function (v) { var s = st('vp'); s.busca = v; s.pag = 1; carregarVp(); }),
    consBusca: X.espera(function (v) { var s = st('cons'); s.busca = v; buscar(s, 'sug', '/logistics/analysis/products' + X.q({ search: v.trim() })); }),
    sbBusca: X.espera(function (v) { var s = st('sb'); s.busca[s.cat] = v; opcoesSb(); }),
    relBusca: X.espera(function (v) { st('rel').busca = v; opcoesRel(); }),
    diaBuscaCli: function (v) { st('dia').buscaCli = v; redesenhar(); },
    nfBusca: X.espera(function (v) { var s = st('nf'); s.busca = v; s.pag = 1; carregarNf(); }),
    nfPedBusca: X.espera(function (v) { var s = st('nf'); s.pedBusca = v; s.abreEx = true; if (v.trim()) buscar(s, 'sug', '/logistics/billing/report/order-options' + X.q({ q: v.trim(), limit: 20 })); else { s.sug = null; redesenhar(); } }),
    nfPedMot: function (v) { st('nf').pedMot = v; },
    impNums: function (v) { st('imp').nums = v; },
    impBusca: X.espera(function (v) { var s = st('imp'); s.busca = v; s.n = 25; redesenhar(); }, 250),
    cfBusca: X.espera(function (v) { var s = st('conf'); s.busca = v; s.pag = 1; carregarConf(); })
  };
  var mudou = {
    pedRede: function (v) { st('ped').rede = v; carregarPed(); }, pedCls: function (v) { st('ped').cls = v; carregarPed(); },
    pendRede: function (v) { var s = st('pend'); s.rede = v; s.pag = 1; carregarPend(); }, pendFam: function (v) { var s = st('pend'); s.fam = v; s.pag = 1; carregarPend(); },
    pendOrd: function (v) { var s = st('pend'); s.ord = v; s.pag = 1; carregarPend(); }, pendDir: function (v) { var s = st('pend'); s.dir = v; s.pag = 1; carregarPend(); },
    vpOrd: function (v) { var s = st('vp'); s.ord = v; s.pag = 1; carregarVp(); }, vpDir: function (v) { var s = st('vp'); s.dir = v; s.pag = 1; carregarVp(); },
    consProd: function (v) { var s = st('cons'); s.prod = v; s.pagPed = 1; s.res = null; s.peds = null; if (v) { buscar(s, 'res', '/logistics/analysis/product' + X.q({ product: v })); consPedidos(); } redesenhar(); },
    rkOrd: function (v) { var s = st('cons'); s.rk.ord = v; buscar(s, 'rank', '/logistics/analysis/products/ranking' + X.q({ sort_by: s.rk.ord, limit: s.rk.lim })); },
    trOrd: function (v) { st('cons').tr.ord = v; redesenhar(); }, trLim: function (v) { st('cons').tr.lim = v; redesenhar(); },
    rkLim: function (v) { var s = st('cons'); s.rk.lim = v; buscar(s, 'rank', '/logistics/analysis/products/ranking' + X.q({ sort_by: s.rk.ord, limit: s.rk.lim })); },
    consRede: function (v) { var s = st('cons'); s.rede = v; s.rres = null; s.rprods = null; if (v) { buscar(s, 'rres', '/logistics/analysis/network' + X.q({ network: v })); buscar(s, 'rprods', '/logistics/analysis/network/products' + X.q({ network: v })); } redesenhar(); },
    sbAdd: sbAdd,
    relSnap: function (v) { st('rel').snap = v; redesenhar(); }, relProd: function (v) { st('rel').prodSel = v; },
    diaSel: function (v) { st('dia').dia = v; carregarDia(); },
    diaIni: diaFiltro, diaFim: diaFiltro, diaCli: diaFiltro, diaCid: diaFiltro, diaVen: diaFiltro, diaTipo: diaFiltro,
    nfIni: nfFiltro, nfFim: nfFiltro, nfCli: nfFiltro, nfCid: nfFiltro, nfVen: nfFiltro, nfTipo: nfFiltro, nfSt: nfFiltro,
    nfOrd: function (v) { var s = st('nf'); s.ord = v; s.pag = 1; carregarNf(); }, nfDir: function (v) { var s = st('nf'); s.dir = v; s.pag = 1; carregarNf(); },
    nfPedSel: function (v) { st('nf').pedSel = v; },
    pedFxIni: pedFx, pedFxFim: pedFx, pedFxMot: pedFx, pedFxConf: pedFx, pedFxMin: pedFx, pedFxMax: pedFx,
    vpFxIni: vpFx, vpFxFim: vpFx, vpFxMin: vpFx, vpFxMax: vpFx,
    nfExCli: function (v) { escolheu('nfExCli', v); }, nfExTipo: function (v) { escolheu('nfExTipo', v); },
    diaAddCli: function (v) { escolheu('diaAddCli', v); }, diaAddTipo: function (v) { escolheu('diaAddTipo', v); },
    cfIni: confFiltro, cfFim: confFiltro, cfUs: confFiltro, cfCs: confFiltro, cfBs: confFiltro, cfOs: confFiltro, cfCanc: confFiltro,
    impRede: impFx, impUf: impFx, impTp: impFx, impEmp: impFx, impVend: impFx, impConf: impFx, impTroca: impFx, impIni: impFx, impFim: impFx,
    impBloqProd: function (v) {
      if (!v) return; var d = st('imp').d, desc = '';
      lista(d && d.orders).some(function (o) { return lista(o.it).some(function (i) { if (i[0] === v) { desc = i[1]; return true; } }); });
      var ps = lista(d && d.orders).filter(function (o) { return (o.st === 'imprimir' || o.st === 'travado') && lista(o.it).some(function (i) { return i[0] === v; }); });
      impMotivo('Bloquear ' + F.esc(v) + '?', F.esc(desc) + ' · ' + ps.length + ' pedido(s) para imprimir têm esse produto e não vão para impressão', 'Bloquear', function (m) {
        return X.enviar('POST', '/logistics/printing/blocks', { code: v, description: desc, reason: m }).then(function () { if (d) { d.blocks = lista(d.blocks).concat([{ code: v, description: desc, reason: m }]); ps.forEach(function (o) { if (o.bloq.indexOf(v) < 0) o.bloq.push(v); if (o.st === 'imprimir') o.st = 'travado'; }); impGuardar(d); } impDepois('Produto ' + v + ' bloqueado'); });
      });
    },
    impSemCli: function (v) { foraLocal('semcli', v, 'Cliente ' + v); },
    impSemPed: function (v) { foraLocal('semped', v, 'Pedido #' + v); },
    impSemRede: function (v) { if (!v) return; var r = semRedes(); if (r.indexOf(v) < 0) r.push(v); guardaSemRedes(); Object.keys(st('imp').marc).forEach(function (n) { var o = pedImp(n); if (o && foraImp(o)) delete st('imp').marc[n]; }); F.toast('Rede ' + v + ' fora da impressão'); redesenhar(); },
    impJuntar: function () { var c = document.getElementById('impJuntar'); st('imp').juntar = !!(c && c.checked); }
  };
  function pedFx() { var s = st('ped'); s.fx = { ini: X.val('pedFxIni'), fim: X.val('pedFxFim'), mot: X.val('pedFxMot'), conf: X.val('pedFxConf'), vmin: X.val('pedFxMin'), vmax: X.val('pedFxMax') }; s.abreF = true; s.n = 40; redesenhar(); }
  function vpFx() { var s = st('vp'); s.fx = { ini: X.val('vpFxIni'), fim: X.val('vpFxFim'), vmin: X.val('vpFxMin'), vmax: X.val('vpFxMax') }; s.abreF = true; s.pagF = 1; if (fxAtivo(s.fx) && !s.todos) vpTodos().then(redesenhar, falhou); redesenhar(); }
  function impFx() { var s = st('imp'); s.f = { rede: X.val('impRede'), uf: X.val('impUf'), tp: X.val('impTp'), emp: X.val('impEmp'), vend: X.val('impVend'), conf: X.val('impConf'), troca: X.val('impTroca'), ini: X.val('impIni'), fim: X.val('impFim') }; s.abreF = true; s.n = 25; redesenhar(); }
  function confFiltro() { var s = st('conf'), ck = document.getElementById('cfCanc'); s.f = { ini: X.val('cfIni'), fim: X.val('cfFim'), us: X.val('cfUs'), cs: X.val('cfCs'), bs: X.val('cfBs'), os: X.val('cfOs'), canc: ck ? ck.checked : true }; s.pag = 1; s.abreF = true; carregarConf(); }
  document.addEventListener('input', function (ev) { var id = ev.target.id; if (digitou[id]) digitou[id](ev.target.value); });
  document.addEventListener('change', function (ev) { var id = ev.target.id; if (mudou[id]) mudou[id](ev.target.value); });
  document.addEventListener('focusout', function (ev) { var m = ev.target.getAttribute && ev.target.getAttribute('data-sbmot'); if (m) sbMotivo(m, ev.target.value); });
  document.addEventListener('toggle', function (ev) { if (ev.target.id === 'nfEx') st('nf').abreEx = ev.target.open; }, true);

  /** Atualizar (botão do topo): recarrega a aba aberta. */
  function recarregar(aba) {
    if (aba === 'ped') carregarPed(); if (aba === 'pend') carregarPend(); if (aba === 'vp') { st('motVp')._ja = 0; carregarVp(); }
    if (aba === 'cons') { var c = st('cons'); c.sug = null; c.rank = null; c.redes = null; c.lote = null; c._trOk = false; if (c.prod) mudou.consProd(c.prod); if (c.rede) mudou.consRede(c.rede); }
    if (aba === 'sb') { carregarSb(); st('sb').op = null; opcoesSb(); }
    if (aba === 'rel') { carregarRel(); st('rel').op = null; opcoesRel(); }
    if (aba === 'fat') { var f = st('fat').sub || 'dia'; if (f === 'dia') { carregarDia(); buscar(st('dia'), 'ex', '/logistics/billing/daily/exclusions'); } else { carregarNf(); buscar(st('nf'), 'ex', '/logistics/billing/report/exclusions'); } }
    if (aba === 'conf') carregarConf();
    if (aba === 'imp') carregarImp(true);
  }
  return { ped: telaPed, pend: telaPend, vp: telaVp, cons: telaCons, sb: telaSb, rel: telaRel, fat: telaFat, conf: telaConf, imp: telaImp, preImp: preImp, dadosImp: function () { var s = st('imp'); if (!s.d) s.d = impGuardado(); return s.d; }, folhas: folhas, recarregar: recarregar, S: S, pngDia: pngDia };
})();
