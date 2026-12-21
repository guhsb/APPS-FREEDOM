/**
 * Transporte (acompanhamento de entregas do site): busca e guarda os dados no aparelho.
 * Usado pela aba Transporte (dash-transporte.html) e pela página de início (helpdesk.html),
 * que atualiza por trás a cada 15 min para a aba já abrir pronta (a busca no site é pesada).
 *
 * Vendedor (até 800 em aberto): guarda TODAS as entregas em aberto dele e as contas são feitas no aparelho.
 * Quem vê tudo: guarda só os números de cada caixa (o site conta) e a lista vem do site.
 */
(function () {
  var MAX_LOCAL = 4000, VELHO = 15 * 60000, VELHO_GRANDE = 30 * 60000, GRANDE = 800, TRAVA = 8 * 60000;
  var CAMPOS = ['record_kind', 'order_number', 'sale_number', 'customer_name', 'invoice_number', 'invoice_date', 'order_date', 'carrier_code', 'carrier_name', 'internal_stage', 'internal_stage_at',
    'operational_group', 'operational_alerts', 'tracking_state', 'tracking_expected_at', 'tracking_delivered_at', 'tracking_collected_at', 'tracking_last_movement_at', 'tracking_shared',
    'tracking_main_invoice_number', 'seller_commercial_name', 'seller_name', 'network_name', 'customer_city', 'customer_uf', 'company_name',
    'company', 'customer_code', 'network_code', 'state'];   // códigos usados pelos filtros
  function grupo(g) { return function (x) { return x.operational_group === g; }; }
  /** Já tem NF = está no faturamento, mesmo que o site ainda diga "Conferido" (ele só muda depois da validação fiscal). */
  function faturado(x) { return !!(x.invoice_number || x.invoice_date); }
  /** Já está com a transportadora (coletado em diante). */
  var NA_TRANSP = ['in_transit', 'out_for_delivery', 'active_occurrence', 'overdue', 'stalled', 'delivered'];
  function naTransp(x) { return NA_TRANSP.indexOf(x.operational_group) >= 0; }
  function etapa(s) { return function (x) { return !faturado(x) && x.internal_stage === s; }; }
  /** Caixas do andamento: [id, rótulo, explicação, parâmetros do site, teste no aparelho]. Igual ao painel de rastreio. */
  var FLUXO = [
    ['1 · Pedido', 'violeta', [
      ['nimp', 'Não impresso', 'aguardando impressão', { stage: 'not_printed' }, etapa('not_printed')],
      ['imp', 'Impresso', 'aguardando separação', { stage: 'printed' }, etapa('printed')],
      ['sep', 'Em separação', 'separando agora', { stage: 'separating' }, etapa('separating')],
      ['conf', 'Em conferência', 'conferindo no WMC', { stage: 'conference' }, etapa('conference')],
      ['confd', 'Conferido', 'aguardando faturar', { stage: 'conferred' }, etapa('conferred')]]],
    ['2 · Faturamento', 'laranja', [
      ['fat', 'Faturado', 'aguardando coleta', { group: 'invoiced' }, function (x) { return faturado(x) && !naTransp(x); }]]],
    ['3 · Transportadora', 'azul', [
      ['tran', 'Em trânsito', 'coletado, na estrada', { group: 'in_transit' }, grupo('in_transit')],
      ['saiu', 'Saiu p/ entrega', 'chega hoje/amanhã', { group: 'out_for_delivery' }, grupo('out_for_delivery')],
      ['ent', 'Entregue', 'já entregues', { show: 'delivered' }, null]]]
  ];
  var CARTOES = [
    ['aberto', 'Em aberto', 'todos os pedidos não entregues', 'tx', {}, function () { return true; }],
    ['oco', 'Com ocorrência', 'recusa, avaria, ausente…', 'rosa', { group: 'active_occurrence' }, grupo('active_occurrence')],
    ['atr', 'Atrasadas', 'passaram da previsão', 'rosa', { group: 'overdue' }, grupo('overdue')],
    ['par', 'Paradas', 'sem movimento há 3+ dias', 'laranja', { group: 'stalled' }, grupo('stalled')]
  ];
  var EXTRAS = [
    ['srast', 'Faturado sem rastreio', { group: 'without_tracking' }, grupo('without_tracking')],
    ['stransp', 'Sem transportadora na NF', { group: 'without_carrier' }, function (x) { return faturado(x) && x.operational_group === 'without_carrier'; }],
    ['vinc', 'Pendência de vínculo', { group: 'pending_link' }, grupo('pending_link')]
  ];
  // guardado no formato antigo (sem os códigos dos filtros): apaga para liberar espaço
  try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf('tr_dados|') === 0 || k === 'tr_transps') localStorage.removeItem(k); }); } catch (e) { }
  var TODAS = {};
  FLUXO.forEach(function (g) { g[2].forEach(function (b) { TODAS[b[0]] = { rot: b[1], p: b[3], t: b[4] }; }); });
  CARTOES.forEach(function (b) { TODAS[b[0]] = { rot: b[1], p: b[4], t: b[5] }; });
  EXTRAS.forEach(function (b) { TODAS[b[0]] = { rot: b[1], p: b[2], t: b[3] }; });

  // ---------- guardar no aparelho ----------
  function ler(k) { try { var s = localStorage.getItem(k); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
  function gravar(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; }
    catch (e) {   // armazenamento cheio: abre espaço apagando as telas guardadas mais antigas e tenta de novo
      try { var idx = JSON.parse(localStorage.getItem('dcidx') || '[]'); idx.slice(10).forEach(function (x) { localStorage.removeItem('dc_' + x); }); localStorage.setItem('dcidx', JSON.stringify(idx.slice(0, 10))); localStorage.setItem(k, JSON.stringify(v)); return true; } catch (x) { return false; }
    }
  }

  // ---------- site ----------
  function get(caminho, _tent) {
    return F.api('GET', caminho).then(function (r) {
      if (r.status === 200 || r.status === 204) return r.json || {};
      // o site às vezes responde 503 quando chegam várias consultas juntas: espera um pouco e tenta de novo (até 2 vezes)
      // (transport_read_unavailable = "consulta temporariamente indisponível": também passa sozinho)
      var dt = r.json && r.json.detail, cod = dt && typeof dt === 'object' ? dt.code : '';
      if (r.status >= 502 && r.status <= 504 && cod !== 'transport_data_not_published' && (_tent || 0) < 3) return new Promise(function (ok) { setTimeout(ok, 2000 * ((_tent || 0) + 1)); }).then(function () { return get(caminho, (_tent || 0) + 1); });
      var e = new Error(cod === 'transport_data_not_published' ? 'O site ainda não liberou as entregas. Assim que os dados forem publicados, esta tela mostra tudo.' :
        cod === 'transport_read_unavailable' ? 'O site de entregas está ocupado agora. Tente de novo em alguns minutos.' :
        cod === 'transport_access_denied' ? 'Seu login não tem acesso às entregas.' : F.erroApi(r, 'Não consegui carregar as entregas'));
      e.code = cod; e.status = r.status; throw e;
    });
  }
  /** Quem é o login: vê tudo (transport:view_all) ou só as suas; tem o módulo Transporte? Guardado por 6 h. */
  function quem(forcar) {
    var g = ler('tr_me');
    if (g && !forcar && Date.now() - g.em < 6 * 3600000 && g.email === email()) return Promise.resolve(g);
    return get('/auth/me').then(function (me) {
      var o = { esc: (me.permissions || []).indexOf('transport:view_all') >= 0 ? 'all' : 'own', mod: (me.modules || []).indexOf('transport') >= 0, em: Date.now(), email: email() };
      gravar('tr_me', o); return o;
    }).catch(function () { return g || { esc: 'own', mod: true, em: 0 }; });
  }
  function email() { try { return JSON.parse((window.App && App.shell && App.shell()) || '{}').email || ''; } catch (e) { return ''; } }
  function url(esc, p, o) {
    o = o || {};
    var q = { scope: esc, show: 'open', page: o.pag || 1, page_size: o.tam || 30, carrier: o.transp || '', search: o.busca || '' };
    for (var k in o.f || {}) q[k] = o.f[k];   // filtros da tela, já no formato do site
    for (var k2 in p) q[k2] = p[k2];
    return '/transport/tracking-records' + Dash0.q(q);
  }
  function enxuto(x) { var o = {}; CAMPOS.forEach(function (c) { if (x[c] != null) o[c] = x[c]; }); return o; }
  /** Um guardado por login: quem entrar depois no mesmo aparelho não vê as entregas de quem saiu. */
  function chave(esc) { return 'tr_dados2|' + (email() || '?').toLowerCase() + '|' + esc; }
  function guardado(esc) { return ler(chave(esc)); }

  /**
   * Busca tudo de novo e guarda. op: { transp, aviso(base, texto) }.
   * Só uma atualização por vez em todo o app (outra página atualizando → espera ela e usa o resultado).
   */
  function atualizar(op) {
    op = op || {};
    var aviso = op.aviso || function () { }, transp = op.transp || '';
    var tr = +localStorage.getItem('tr_trava') || 0;
    if (!op.forcar && Date.now() - tr < TRAVA) return Promise.resolve(null);
    try { localStorage.setItem('tr_trava', String(Date.now())); } catch (e) { }
    var meu = {};
    return quem().then(function (q) {
      meu.esc = q.esc;
      return get(url(q.esc, {}, { pag: 1, tam: 100 })).then(function (j) {
        var total = F.n(j.total), itens = (j.items || []).map(enxuto);
        if (total <= MAX_LOCAL) return todas(q.esc, itens, total, aviso);
        // quem vê tudo: a lista "Em aberto" (1ª página) também fica pronta
        var k = url(q.esc, {}, { tam: 30, transp: transp });
        if (!transp) gravar('tr_l|' + k, { k: k, it: itens.slice(0, 30), pag: 1, total: total });
        return contar(q.esc, total, transp, aviso);
      });
    }).then(function (b) { try { localStorage.removeItem('tr_trava'); } catch (e) { } return b; },
      function (e) { try { localStorage.removeItem('tr_trava'); } catch (x) { } throw e; });
  }
  /** Vendedor: as outras páginas (100 por vez), uma de cada vez; depois só o total de entregues. */
  function todas(esc, itens, total, aviso) {
    var pags = Math.ceil(total / 100), p = 1, ant = guardado(esc);
    function prox() {
      if (p >= pags) return fim();
      p++; aviso(ant && ant.modo === 'local' ? null : { modo: 'local', esc: esc, parcial: true, quando: new Date().toISOString(), itens: itens, total: total, cont: {} }, 'Buscando as entregas… ' + Math.min(p * 100, total) + ' de ' + total);
      return get(url(esc, {}, { pag: p, tam: 100 })).then(function (k) { itens = itens.concat((k.items || []).map(enxuto)); return prox(); });
    }
    function fim() {
      var b = { modo: 'local', esc: esc, quando: new Date().toISOString(), itens: itens, total: total, cont: { ent: ant && ant.cont ? ant.cont.ent : null } };
      gravar(chave(esc), b); aviso(b, '');
      return get(url(esc, { show: 'delivered' }, { tam: 1 })).then(function (k) { b.cont.ent = F.n(k.total); gravar(chave(esc), b); aviso(b, ''); return b; }, function () { return b; });
    }
    return prox();
  }
  /** Quem vê tudo: o site conta cada caixa (1 linha cada), uma consulta de cada vez. */
  function contar(esc, total, transp, aviso) {
    var ant = guardado(esc), cont = ant && ant.modo === 'site' && (ant.transp || '') === transp ? ant.cont || {} : {};
    var b = { modo: 'site', esc: esc, transp: transp, quando: new Date().toISOString(), total: total, cont: cont };
    if (!transp) cont.aberto = total;
    gravar(chave(esc), b); aviso(b, '');
    var ids = transp ? ['aberto'] : []; Object.keys(TODAS).forEach(function (id) { if (id !== 'aberto') ids.push(id); });
    return ids.reduce(function (fila, id) {
      return fila.then(function () {
        return get(url(esc, TODAS[id].p, { tam: 1, transp: transp })).then(function (j) { cont[id] = F.n(j.total); gravar(chave(esc), b); aviso(b, ''); }, function () { });
      });
    }, Promise.resolve()).then(function () { return b; });
  }
  /** Página de início: mantém os dados de transporte em dia por trás (a cada 15 min), só para quem tem o módulo. */
  function fundo() {
    function passo() {
      if (!window.F || !F.api) return;
      quem().then(function (q) {
        if (!q.mod) return;
        var b = guardado(q.esc);
        if (b && (b.transp || '') === '' && Date.now() - new Date(b.quando).getTime() < (b.total > GRANDE ? VELHO_GRANDE : VELHO)) return;
        return atualizar({});
      }).then(function () {
        // quem vê tudo: deixa pronta (1×/dia) a lista de vendedores de cada gestor, que o site leva minutos para montar
        return quem().then(function (q) { if (q.esc !== 'all' || +localStorage.getItem('tr_trava')) return;
          return filtros().then(function (d) { if ((d.managers || []).length > 1) return gestores(d.managers, q.esc); }); });
      }).catch(function () { });
    }
    setTimeout(passo, 15000);   // deixa a página de início carregar primeiro
    setInterval(passo, 5 * 60000);
  }
  /** Listas dos filtros do site (transportadoras, empresas, redes, clientes, cidades, UFs, vendedores, gestores). Guardado 6 h por login. */
  function filtros(forcar) {
    var k = 'tr_filt|' + (email() || '?').toLowerCase(), g = ler(k);
    if (g && !forcar && Date.now() - g.em < 6 * 3600000) return Promise.resolve(g.d);
    return get('/transport/filters').then(function (d) { delete d.customers; gravar(k, { em: Date.now(), d: d }); return d; }, function (e) { if (g) return g.d; throw e; });
  }
  /**
   * Gestor → vendedores. O pedido não diz o gestor, então pergunta ao site uma vez por dia (uma consulta por vez)
   * quais vendedores aparecem em cada gestor. Resultado: { 'manager:X': ['VENDEDOR', …] }.
   */
  var gestBusca = null;
  function gestores(lista, esc) {
    var k = 'tr_gest|' + (email() || '?').toLowerCase(), g = ler(k);
    if (g && Date.now() - g.em < 24 * 3600000) return Promise.resolve(g.d);
    if (gestBusca) return gestBusca;
    var mapa = {};
    gestBusca = (lista || []).reduce(function (fila, m) {
      return fila.then(function () {
        var vs = {}, pag = 1;
        function passo() {
          return get(url(esc, { manager: m.code }, { pag: pag, tam: 100 })).then(function (j) {
            (j.items || []).forEach(function (x) { if (x.seller_commercial_name) vs[x.seller_commercial_name] = 1; });
            if (pag * 100 < F.n(j.total) && pag < 40) { pag++; return passo(); }
          });
        }
        return passo().then(function () { mapa[m.code] = Object.keys(vs); });
      });
    }, Promise.resolve()).then(function () { gravar(k, { em: Date.now(), d: mapa }); gestBusca = null; return mapa; },
      function (e) { gestBusca = null; if (g) return g.d; throw e; });
    return gestBusca;
  }
  // X.q do dash.js, para funcionar também na página de início (que não carrega o dash.js)
  var Dash0 = { q: function (o) { var p = []; Object.keys(o).forEach(function (k) { var v = o[k]; if (v == null || v === '') return; p.push(encodeURIComponent(k) + '=' + encodeURIComponent(v)); }); return p.length ? '?' + p.join('&') : ''; } };

  window.TR = { filtros: filtros, gestores: gestores, faturado: faturado, naTransp: naTransp, GRANDE: GRANDE, VELHO_GRANDE: VELHO_GRANDE, FLUXO: FLUXO, CARTOES: CARTOES, EXTRAS: EXTRAS, TODAS: TODAS, get: get, quem: quem, url: url, guardado: guardado, atualizar: atualizar, fundo: fundo, chave: chave, ler: ler, gravar: gravar, VELHO: VELHO };
})();
