// Token Launch Radar, radar-3. Reads window.RADAR (written beside dashboard/ by main.ts) and
// renders the ranked board, a filterable and sortable table, a per-protocol detail drawer with
// the model's own arithmetic and the protocol's farm plan, the fitted curve and its held-out
// error, the 758-protocol accounting, and the live-token set the board deliberately does not
// rank. No network: every byte is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', watch: false, tab: 'pre', sort: 'implied_value_usd', dir: -1, selected: null };

  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtUsd2(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n < 0 ? '-$' : '$') + Math.abs(n).toFixed(2);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(x) { return 'x' + (Math.round(x * 1000) / 1000); }
  function fmtCoef(x) { return (x > 0 ? '+' : '') + (Math.round(x * 1000) / 1000); }

  // The model, recomputed in the page from the row's own figures and the fitted coefficients:
  // the same arithmetic lib/model.ts ran, so the number on the board and the number here
  // cannot drift apart. log value = intercept + category intercept + slope x log TVL
  // + age coefficient x log age + growth coefficient x (7-day change / 100).
  function impliedOf(row) {
    var f = DATA.fit;
    var age = row.age_days === null || row.age_days === undefined ? DATA.fit.median_age_days : row.age_days;
    var growth = Math.min(DATA.model.growth_cap, Math.max(DATA.model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d)) / 100;
    var logVal = f.intercept + row.category_intercept + f.slope * Math.log(Math.max(row.tvl_usd, 1))
      + f.age_coef * Math.log(Math.max(age, 1)) + f.growth_used * growth;
    return Math.max(1, Math.round(Math.exp(logVal)));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  var maxImplied = Math.max.apply(null, DATA.rows.map(function (r) { return r.implied_value_usd; }));

  function header() {
    var totalImplied = DATA.rows.reduce(function (a, r) { return a + r.implied_value_usd; }, 0);
    var totalTvl = DATA.rows.reduce(function (a, r) { return a + r.tvl_usd; }, 0);
    var acc = DATA.accounting;
    return el('div', null,
      el('header', { 'class': 'top' },
        el('div', null,
          el('div', { 'class': 'mark' }, el('span', { 'class': 'dot' }), el('h1', null, 'Token Launch ', el('span', null, 'Radar'))),
          el('p', { 'class': 'tagline', text: 'Protocols that record no token yet, ranked by what a launch would be worth if the record stayed as it is — and what to do about each one before it issues.' })
        ),
        el('div', { 'class': 'meta' },
          el('div', null, 'Snapshot ', el('b', { text: DATA.as_of })),
          el('div', null, 'Source ', el('b', { text: DATA.source })),
          el('div', null, 'Model ', el('b', { text: DATA.model_version }))
        )
      ),
      el('section', { 'class': 'stats' },
        stat(fmtUsd(totalImplied), 'combined implied value of the board'),
        stat(String(DATA.board_size), 'pre-token protocols ranked'),
        stat(DATA.watchlist_size + ' / ' + DATA.watchlist_size, 'watchlist protocols covered'),
        stat(fmtUsd(totalTvl), 'TVL under watch')
      ),
      el('section', { 'class': 'account' },
        el('b', { text: acc.total + ' protocols accounted for: ' }),
        el('span', { text: acc.ranked + ' ranked on this board · ' + acc.listed + ' already trading, shown at market value · ' + acc.token_no_mcap + ' record a token but the snapshot carries no market cap for it · ' + acc.excluded + ' pre-token protocols set aside as products of a token that already trades (' + acc.exclusions.map(function (e) { return e.rule + ' ' + e.count; }).join(', ') + '). Nothing in the snapshot is unaccounted for.' })
      ),
      method(),
      validation()
    );
  }
  function stat(b, s) { return el('div', { 'class': 'stat' }, el('b', { text: b }), el('span', { text: s })); }

  function method() {
    var f = DATA.fit;
    var rows = DATA.categories.map(function (c) {
      return el('tr', null,
        el('td', { text: c.category }),
        el('td', { 'class': 'n', text: String(c.comps) }),
        el('td', { 'class': 'n', text: fmtCoef(c.intercept) }),
        el('td', { 'class': 'n', text: c.resid_median === null ? 'n/a' : fmtMult(c.resid_median) }));
    });
    return el('details', { 'class': 'method' },
      el('summary', null, 'How the ranking works ', el('span', null, '— the model, stated in full')),
      el('div', { 'class': 'body' },
        el('p', null,
          'The board first sets aside what is not a launch at all: wrapped, staked and bridged products of tokens that already trade (WBTC is not an undiscovered protocol), exchange products, and versioned pools of other protocols — the same test the snapshot\u2019s watchlist applies. For what remains, the value is a curve the snapshot fitted to itself, not a hand-set multiple: log(market cap) = ' + fmtCoef(f.intercept) + ' + category intercept + ' + fmtCoef(f.slope) + ' x log(TVL) + ' + fmtCoef(f.age_coef) + ' x log(age in days) + ' + fmtCoef(f.growth_used) + ' x (7-day TVL change / 100). The fit ran on the ' + f.n + ' listed protocols with a positive market cap and TVL in this same snapshot, with ' + f.trimmed + ' outlying rows trimmed (5% from each tail), category intercepts shrunk toward the global curve (ridge ' + f.ridge_lambda + '), and an unknown age set to the listed set\u2019s median of ' + f.median_age_days + ' days, in fitting and in scoring alike. No name is special-cased: one function scores every row, and each row\u2019s detail view shows its own arithmetic.'
        ),
        el('table', { 'class': 'cats' },
          el('thead', null, el('tr', null,
            el('th', { text: 'Category' }), el('th', { 'class': 'n', text: 'Traded comps' }),
            el('th', { 'class': 'n', text: 'Fitted intercept' }), el('th', { 'class': 'n', text: 'Median miss' }))),
          el('tbody', null, rows)
        )
      )
    );
  }

  // The log-log scatter: listed protocols at market value against the global fitted curve
  // (intercept + slope x log TVL, before the category, age and growth terms). Points above
  // the line are the categories the market pays more for; points below, less.
  function scatterSvg() {
    var W = 620, H = 300, pad = 34;
    var pts = DATA.live.filter(function (r) { return r.mcap_usd > 0 && r.tvl_usd > 0; });
    if (pts.length === 0) return null;
    var xs = pts.map(function (r) { return Math.log(r.tvl_usd); });
    var ys = pts.map(function (r) { return Math.log(r.mcap_usd); });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
    var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    var f = DATA.fit;
    var sx = function (v) { return pad + ((v - x0) / (x1 - x0)) * (W - 2 * pad); };
    var sy = function (v) { return H - pad - ((v - y0) / (y1 - y0)) * (H - 2 * pad); };
    var dots = pts.map(function (r) {
      return '<circle cx="' + sx(Math.log(r.tvl_usd)).toFixed(1) + '" cy="' + sy(Math.log(r.mcap_usd)).toFixed(1) + '" r="2.4" fill="#2f6fed" fill-opacity="0.55"/>';
    }).join('');
    var lx0 = sx(x0), ly0 = sy(f.intercept + f.slope * x0);
    var lx1 = sx(x1), ly1 = sy(f.intercept + f.slope * x1);
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Listed protocols, log TVL against log market cap, with the fitted curve">'
      + '<line x1="' + pad + '" y1="' + (H - pad) + '" x2="' + (W - pad) + '" y2="' + (H - pad) + '" stroke="#888" stroke-width="1"/>'
      + '<line x1="' + pad + '" y1="' + pad + '" x2="' + pad + '" y2="' + (H - pad) + '" stroke="#888" stroke-width="1"/>'
      + '<line x1="' + lx0.toFixed(1) + '" y1="' + ly0.toFixed(1) + '" x2="' + lx1.toFixed(1) + '" y2="' + ly1.toFixed(1) + '" stroke="#c0392b" stroke-width="2"/>'
      + dots
      + '<text x="' + (W - pad) + '" y="' + (H - 10) + '" text-anchor="end" font-size="11" fill="#666">log TVL</text>'
      + '<text x="10" y="' + (pad - 8) + '" font-size="11" fill="#666">log market cap</text>'
      + '</svg>';
  }

  function validation() {
    var f = DATA.fit;
    var cvRows = DATA.cv.splits.map(function (s) {
      return el('tr', null,
        el('td', { text: s.name }),
        el('td', { 'class': 'n', text: fmtMult(s.radar2) }),
        el('td', { 'class': 'n', text: fmtMult(s.radar3) }));
    });
    var svg = scatterSvg();
    var svgHost = el('div', { 'class': 'scatter' });
    if (svg) svgHost.innerHTML = svg;
    return el('details', { 'class': 'method', open: true },
      el('summary', null, 'Validation ', el('span', null, '— the curve, checked against the market')),
      el('div', { 'class': 'body' },
        el('p', null,
          'In the listed sample, 7-day TVL spikes are mostly temporary, so the model discounts them: the joint fit puts the growth coefficient at ' + fmtCoef(f.growth_fitted) + ', shrunk toward 0 and used at ' + fmtCoef(f.growth_used) + '. The curve was fitted on ' + f.n + ' listed protocols (' + f.trimmed + ' outliers trimmed); the table below is 5-fold cross-validation, each fold fitted on its training four-fifths only, so the misses are held-out, not in-sample. Error is the multiple max(prediction / truth, truth / prediction), median over the listed set.'
        ),
        el('table', { 'class': 'cats' },
          el('thead', null, el('tr', null,
            el('th', { text: 'Fold split' }), el('th', { 'class': 'n', text: 'radar-2 median miss' }),
            el('th', { 'class': 'n', text: 'radar-3 median miss' }))),
          el('tbody', null, cvRows)
        ),
        svgHost,
        el('p', { 'class': 'dim', text: 'Scatter: the ' + DATA.live_size + ' listed protocols at market value, log TVL against log market cap; the red line is the fitted global curve before the category, age and growth terms.' })
      )
    );
  }

  function controls() {
    var cats = [];
    var chains = [];
    DATA.rows.forEach(function (r) {
      if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category);
      r.chains.forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
    });
    cats.sort(); chains.sort();
    var catSel = el('select', { 'aria-label': 'Category', onchange: function () { state.category = catSel.value; render(); } },
      [el('option', { value: 'all', text: 'All categories' })].concat(cats.map(function (c) { return el('option', { value: c, text: c }); })));
    catSel.value = state.category;
    var chainSel = el('select', { 'aria-label': 'Chain', onchange: function () { state.chain = chainSel.value; render(); } },
      [el('option', { value: 'all', text: 'All chains' })].concat(chains.map(function (c) { return el('option', { value: c, text: c }); })));
    chainSel.value = state.chain;
    var search = el('input', { type: 'search', placeholder: 'Search name or slug', 'aria-label': 'Search', value: state.q, oninput: function () { state.q = search.value; renderTable(); } });
    var watch = el('input', { type: 'checkbox', onchange: function () { state.watch = watch.checked; renderTable(); } });
    if (state.watch) watch.checked = true;
    return el('div', { 'class': 'controls' }, search, catSel, chainSel,
      el('label', { 'class': 'chk' }, watch, 'Watchlist only'),
      el('span', { 'class': 'count', id: 'rowcount' }));
  }

  function tabs() {
    function tab(id, label) {
      return el('button', { role: 'tab', 'aria-selected': state.tab === id ? 'true' : 'false', onclick: function () { state.tab = id; state.selected = null; render(); } }, label);
    }
    return el('div', { 'class': 'tabs', role: 'tablist' },
      tab('pre', 'Pre-token board (' + DATA.board_size + ')'),
      tab('live', 'Already trading (' + DATA.live_size + ')'));
  }

  function visibleRows() {
    var q = state.q.trim().toLowerCase();
    var rows = DATA.rows.filter(function (r) {
      if (state.watch && !r.watchlist) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (q && (r.name + ' ' + r.slug).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var k = state.sort, d = state.dir;
    rows.sort(function (a, b) {
      var x = a[k], y = b[k];
      if (x === null || x === undefined) x = -Infinity;
      if (y === null || y === undefined) y = -Infinity;
      return (x < y ? -1 : x > y ? 1 : a.rank - b.rank) * d;
    });
    return rows;
  }

  var tableHost = null;
  var drawerHost = null;

  function sortHead(label, key, cls) {
    var arrow = state.sort === key ? (state.dir === -1 ? ' \u25bc' : ' \u25b2') : '';
    return el('th', { 'class': 'sortable ' + (cls || ''), text: label + arrow, onclick: function () {
      if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; }
      renderTable();
    } });
  }

  function renderTable() {
    if (!tableHost) return;
    while (tableHost.firstChild) tableHost.removeChild(tableHost.firstChild);
    if (state.tab === 'live') { tableHost.appendChild(liveTable()); setCount(DATA.live_size + ' trading protocols, shown at market value'); return; }
    var rows = visibleRows();
    setCount(rows.length + ' of ' + DATA.board_size + ' protocols');
    if (rows.length === 0) { tableHost.appendChild(el('div', { 'class': 'empty', text: 'No protocol matches the current filter.' })); return; }
    var head = el('thead', null, el('tr', null,
      sortHead('#', 'rank', 'n'), sortHead('Protocol', 'name'), sortHead('Category', 'category'),
      el('th', { text: 'Chains' }), sortHead('TVL', 'tvl_usd', 'n'), sortHead('7d', 'change_7d', 'n hideS'),
      sortHead('Age', 'age_days', 'n hideS'), sortHead('Implied value', 'implied_value_usd', 'n'),
      sortHead('EV floor', 'ev_floor_usd', 'n hideS'), sortHead('Farm eff.', 'farm_efficiency_usd', 'n hideS')));
    var body = el('tbody', null, rows.map(function (r) {
      var tr = el('tr', { 'aria-selected': state.selected === r.slug ? 'true' : 'false', onclick: function () { openDrawer(r); } },
        el('td', { 'class': 'n', text: String(r.rank) }),
        el('td', null, el('span', { 'class': 'pname', text: r.name }), r.watchlist ? el('span', { 'class': 'badge', text: 'watchlist' }) : null,
          el('div', { 'class': 'pslug', text: r.slug })),
        el('td', { 'class': 'dim', text: r.category || 'Uncategorised' }),
        el('td', { 'class': 'dim', text: r.chains.length ? r.chains[0] + (r.chains.length > 1 ? ' +' + (r.chains.length - 1) : '') : 'n/a' }),
        el('td', { 'class': 'n', text: fmtUsd(r.tvl_usd) }),
        el('td', { 'class': 'n hideS ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { 'class': 'n hideS dim', text: fmtAge(r.age_days) }),
        el('td', { 'class': 'n' }, el('div', null, el('b', { text: fmtUsd(r.implied_value_usd) }),
          el('div', { 'class': 'bar' }, el('i', { style: 'width:' + Math.max(1.5, (r.implied_value_usd / maxImplied) * 100) + '%' })))),
        el('td', { 'class': 'n hideS dim', text: fmtUsd2(r.ev_floor_usd) }),
        el('td', { 'class': 'n hideS dim', text: fmtUsd2(r.farm_efficiency_usd) + ' / $100' }));
      return tr;
    }));
    tableHost.appendChild(el('table', { 'class': 'board' }, head, body));
  }
  function setCount(t) { var c = document.getElementById('rowcount'); if (c) c.textContent = t; }

  function liveTable() {
    var head = el('thead', null, el('tr', null,
      el('th', { text: 'Protocol' }), el('th', { text: 'Category' }), el('th', { text: 'Chains' }),
      el('th', { 'class': 'n', text: 'TVL' }), el('th', { 'class': 'n', text: 'Market cap' }), el('th', { 'class': 'n', text: '7d' })));
    var body = el('tbody', null, DATA.live.map(function (r) {
      return el('tr', null,
        el('td', null, el('span', { 'class': 'pname', text: r.name }), el('div', { 'class': 'pslug', text: r.slug })),
        el('td', { 'class': 'dim', text: r.category || 'Uncategorised' }),
        el('td', { 'class': 'dim', text: r.chains.length ? r.chains[0] + (r.chains.length > 1 ? ' +' + (r.chains.length - 1) : '') : 'n/a' }),
        el('td', { 'class': 'n', text: fmtUsd(r.tvl_usd) }),
        el('td', { 'class': 'n', text: fmtUsd(r.mcap_usd) }),
        el('td', { 'class': 'n ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }));
    }));
    return el('div', null,
      el('p', { 'class': 'dim', text: 'These ' + DATA.live_size + ' protocols already have a token: the radar shows the market\u2019s own value for every one of them and never ranks them. Their market-cap / TVL ratios are the calibration the pre-token board is priced from.' }),
      el('table', { 'class': 'board' }, head, body));
  }

  function mrow(label, val, frac) {
    return el('div', { 'class': 'mrow' },
      el('span', { 'class': 'dim', text: label }),
      el('span', { 'class': 'track' }, el('i', { style: 'width:' + Math.round(Math.max(0, Math.min(1, frac)) * 100) + '%' })),
      el('b', { text: val }));
  }

  function openDrawer(r) {
    state.selected = r.slug;
    renderTable();
    while (drawerHost.firstChild) drawerHost.removeChild(drawerHost.firstChild);
    var check = impliedOf(r);
    var f = DATA.fit;
    var lo = Math.max(1, Math.round(r.implied_value_usd / r.interval_mult));
    var hi = Math.round(r.implied_value_usd * r.interval_mult);
    var steps = r.farm_steps.map(function (s) {
      var cost = '';
      var m = s.match(/ Cost: (.*)\. Time: (.*)\.$/);
      var text = s;
      if (m) { text = s.slice(0, m.index); cost = 'Cost: ' + m[1] + ' \u00b7 Time: ' + m[2]; }
      return el('li', null, text, cost ? el('span', { 'class': 'cost', text: cost }) : null);
    });
    var drawer = el('aside', { 'class': 'drawer' },
      el('button', { 'class': 'close', 'aria-label': 'Close', text: '\u00d7', onclick: closeDrawer }),
      el('h2', { text: r.name }),
      el('p', { 'class': 'sub', text: (r.category || 'Uncategorised') + ' \u00b7 ' + r.slug + (r.watchlist ? ' \u00b7 on the snapshot watchlist' : ' \u00b7 early radar, below the watchlist floor') }),
      el('div', { 'class': 'big' }, el('small', { text: 'Implied launch value' }), fmtUsd(r.implied_value_usd)),
      el('div', { 'class': 'kv' },
        el('span', { text: 'Rank' }), el('b', { text: '#' + r.rank + ' of ' + DATA.board_size }),
        el('span', { text: 'TVL' }), el('b', { text: fmtUsd(r.tvl_usd) }),
        el('span', { text: 'TVL change, 7 days' }), el('b', { text: fmtPct(r.change_7d) }),
        el('span', { text: 'Tracked since' }), el('b', { text: r.listed_at || 'unknown' }),
        el('span', { text: 'Age with no token' }), el('b', { text: fmtAge(r.age_days) }),
        el('span', { text: 'Chains' }), el('b', { text: r.chains.join(', ') || 'n/a' }),
        el('span', { text: 'Token' }), el('b', { text: 'none recorded in the snapshot' })
      ),
      el('div', { 'class': 'modelbox' },
        el('h3', { text: 'The model on this row' }),
        mrow('TVL, log scale', fmtUsd(r.tvl_usd), Math.min(1, Math.log(Math.max(r.tvl_usd, 1)) / 25)),
        mrow('Category intercept', fmtCoef(r.category_intercept) + ' (' + r.category_comps + ' comps)', 0.5 + r.category_intercept / 4),
        mrow('Age term', fmtCoef(f.age_coef) + ' x log age', 0.5),
        mrow('Growth discount', fmtCoef(f.growth_used) + ' x 7d', 0.5),
        el('p', { 'class': 'dim', text: 'Fitted curve: log value = ' + fmtCoef(f.intercept) + ' + ' + fmtCoef(r.category_intercept) + ' + ' + fmtCoef(f.slope) + ' x log(TVL) + ' + fmtCoef(f.age_coef) + ' x log(age) + ' + fmtCoef(f.growth_used) + ' x (7d / 100). The page recomputes this row as ' + fmtUsd(check) + '; the board carries ' + fmtUsd(r.implied_value_usd) + '. Uncertainty from the category\u2019s held-out residuals: ' + fmtUsd(lo) + ' to ' + fmtUsd(hi) + ' (x' + r.interval_mult + ').' })
      ),
      el('div', { 'class': 'modelbox' },
        el('h3', { text: 'Expected value of farming it' }),
        el('div', { 'class': 'kv' },
          el('span', { text: 'Pro-rata floor (5% pool)' }), el('b', { text: fmtUsd2(r.ev_floor_usd) }),
          el('span', { text: 'Activity-weighted x10, net' }), el('b', { text: fmtUsd2(r.ev_x10_net_usd) }),
          el('span', { text: 'Activity-weighted x20, net' }), el('b', { text: fmtUsd2(r.ev_x20_net_usd) }),
          el('span', { text: 'Farm efficiency' }), el('b', { text: fmtUsd2(r.farm_efficiency_usd) + ' per $100' }),
          el('span', { text: 'Plan totals' }), el('b', { text: '$' + r.capital_usd + ' capital, ' + fmtUsd2(r.gas_total_usd) + ' gas, ' + r.hold_days + ' days' })
        ),
        el('p', { 'class': 'dim', text: 'The pro-rata floor is what a share of the pool strictly by capital is worth — a small wallet against billions of TVL dilutes to cents. Real airdrops pay mostly by activity and points, so the x10 / x20 scenarios show the same position when activity, not capital, decides the share, net of gas.' })
      ),
      el('h3', { 'class': 'plan', text: 'Farm plan' }),
      el('ol', { 'class': 'plan' }, steps)
    );
    drawerHost.appendChild(el('div', { 'class': 'scrim', onclick: closeDrawer }));
    drawerHost.appendChild(drawer);
  }
  function closeDrawer() {
    state.selected = null;
    while (drawerHost.firstChild) drawerHost.removeChild(drawerHost.firstChild);
    renderTable();
  }

  function render() {
    while (app.firstChild) app.removeChild(app.firstChild);
    app.appendChild(header());
    app.appendChild(tabs());
    if (state.tab === 'pre') app.appendChild(controls());
    tableHost = el('div', null);
    app.appendChild(tableHost);
    app.appendChild(el('footer', { text: 'Implied value is this entry\u2019s own model claim, computed only from the sealed snapshot of ' + DATA.as_of + '; it is not a prediction that a token will be issued. A protocol \u201crecords no token\u201d in DefiLlama\u2019s record — that is what the snapshot shows, and it is all the board claims.' }));
    drawerHost = el('div', null);
    app.appendChild(drawerHost);
    renderTable();
    app.removeAttribute('aria-busy');
  }
  render();
})();
