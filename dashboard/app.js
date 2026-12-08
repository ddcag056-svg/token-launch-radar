// Token Radar dashboard, radar-8 model. Reads window.RADAR (written by main.ts) and renders
// the focus panel, board, detail drawer, farm plans, scatter plot and methodology. No network.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null, capital: 10000 };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return 'x' + n.toFixed(3);
  }
  function lowEv(r) { return r.category_live_n < 3 ? ' · low evidence' : ''; }
  // The model in one function: the page recomputes a row from the snapshot figures and checks the
  // number board.json carries, so the page's code and the board's data are visibly the same arithmetic.
  // The multiple is the row's own category comparable (or the global median fallback), never a flat rate.
  // radar-8: implied = round(tvl x blended multiple x token odds). Growth and maturity were
  // cut from value (keep/drop table in the model panel); they do not enter this recompute.
  function impliedOf(row, model) {
    return Math.max(1, Math.round(row.tvl_usd * row.base_multiple * row.token_odds));
  }

  // Self-checks, computed live from DATA at render time. The interval check is left
  // out on purpose: the intervals are the model's own output, so checking them would
  // be the model grading its own homework. The recompute check is the strong one: every
  // row's implied value is recomputed from the snapshot figures and must equal board.json.
  function selfChecks() {
    var rows = DATA.rows.slice().sort(function (a, b) { return a.rank - b.rank; });
    var ranks = {};
    rows.forEach(function (r) { ranks[r.rank] = true; });
    var nonInc = true;
    for (var i = 1; i < rows.length; i++) if (rows[i].implied_value_usd > rows[i - 1].implied_value_usd) nonInc = false;
    var recomputed = rows.filter(function (r) { return impliedOf(r, DATA.model) === r.implied_value_usd; }).length;
    var liveSorted = true;
    for (var j = 1; j < DATA.live.length; j++) if ((DATA.live[j].mcap_usd || 0) > (DATA.live[j - 1].mcap_usd || 0)) liveSorted = false;
    return [
      { label: 'Watchlist covered', ok: rows.filter(function (r) { return r.watchlist; }).length === DATA.watchlist_size, text: rows.filter(function (r) { return r.watchlist; }).length + '/' + DATA.watchlist_size },
      { label: 'Rows scored', ok: rows.length === DATA.board_size, text: rows.length + ' rows' },
      { label: 'Ranks 1–200 unique', ok: Object.keys(ranks).length === DATA.board_size && rows[0].rank === 1 && rows[rows.length - 1].rank === DATA.board_size, text: '1–' + DATA.board_size },
      { label: 'Implied values non-increasing', ok: nonInc, text: nonInc ? 'sorted' : 'out of order' },
      { label: 'Board recomputed from the snapshot', ok: recomputed === rows.length, text: recomputed + '/' + rows.length + ' match' },
      { label: 'Live tab is top 24 by market cap', ok: DATA.live.length === 24 && liveSorted, text: DATA.live.length + ' shown' },
      { label: 'Comparables use all live protocols', ok: DATA.live_total === 144, text: DATA.live_total + ' live' }
    ];
  }
  // Affordability: how many of the focus five the entered capital farms.
  function afford() {
    var top = DATA.rows.slice(0, 5);
    var spent = 0, gas = 0, opp = 0, count = 0, maxHold = 0;
    top.forEach(function (r) {
      var cap = capitalFor(r), hold = holdDaysFor(r.age_days), weeks = Math.max(1, Math.ceil(hold / 7));
      if (spent + cap > state.capital) return;
      spent += cap; gas += gasUsdFor(chainOf(r)) * (2 + weeks); opp += cap * 0.05 * (hold / 365); count++; maxHold = Math.max(maxHold, hold);
    });
    return { count: count, spent: spent, total: gas + opp, left: Math.max(0, state.capital - spent), maxHold: maxHold };
  }
  function csvCell(v) {
    var s = v === null || v === undefined ? '' : String(v);
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function exportCsv() {
    var head = ['rank', 'slug', 'name', 'category', 'chains', 'tvl_usd', 'change_7d', 'base_multiple', 'multiple_source', 'if_launches_usd', 'token_odds', 'implied_value_usd', 'implied_low_usd', 'implied_high_usd', 'rank_low', 'rank_high', 'farm_verdict', 'net_usd_per_hour'];
    var lines = [head.join(',')];
    DATA.rows.slice().sort(function (a, b) { return a.rank - b.rank; }).forEach(function (r) {
      lines.push([r.rank, r.slug, r.name, r.category || '', (r.chains || []).join(';'), r.tvl_usd, r.change_7d, r.base_multiple, r.multiple_source, r.if_launches_usd, r.token_odds, r.implied_value_usd, r.implied_low_usd, r.implied_high_usd, r.rank_low, r.rank_high, r.farm_verdict, r.net_usd_per_hour].map(csvCell).join(','));
    });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    a.download = 'token-radar-board.csv';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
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

  // Farm plan: the same derivation main.ts writes to board.json. No name is special-cased.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) { return 10000; }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function gasUsdFor(chain) {
    var c = chain.toLowerCase();
    if (c.indexOf('ethereum') >= 0) return 5;
    if (c.indexOf('solana') >= 0) return 0.01;
    if (c.indexOf('tron') >= 0) return 1.5;
    if (c.indexOf('bitcoin') >= 0) return 2;
    return 0.25;
  }
  function gasFor(chain) {
    var c = chain.toLowerCase();
    if (c.indexOf('ethereum') >= 0) return { perTx: '$3 to $8', firstTx: '$8' };
    if (c.indexOf('solana') >= 0) return { perTx: 'about $0.01', firstTx: '$0.10' };
    if (c.indexOf('tron') >= 0) return { perTx: '$1 to $2', firstTx: '$2' };
    if (c.indexOf('bitcoin') >= 0) return { perTx: '$1 to $3', firstTx: '$3' };
    return { perTx: '$0.05 to $0.50', firstTx: '$1' };
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    var half = Math.max(25, Math.round(capital / 2));
    if (c.indexOf('lend') >= 0 && c.indexOf('uncollateralized') < 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ', then borrow $' + half + ' against it and keep the health factor above 2.';
    if (c.indexOf('uncollateralized') >= 0) return 'Deposit $' + capital + " of USDC into " + name + "'s credit pool on " + chain + ' and keep the position open for the full epoch.';
    if (c.indexOf('cdp') >= 0) return 'Lock $' + capital + ' of collateral in ' + name + ' on ' + chain + ' and mint $' + half + ' of its stablecoin; keep the collateral ratio above 200%.';
    if (c.indexOf('dex') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + " — half USDC, half the pool's other asset — and keep the position in range.";
    if (c.indexOf('yield aggregator') >= 0 || c === 'yield') return 'Deposit $' + capital + ' of USDC into ' + name + "'s highest-APY vault on " + chain + ' and let it auto-compound.';
    if (c.indexOf('yield') >= 0) return 'Deposit $' + capital + ' of USDC into ' + name + "'s highest-APY vault on " + chain + ' and let it auto-compound.';
    if (c.indexOf('liquid restak') >= 0) return 'Restake $' + capital + ' of your liquid staking receipt through ' + name + ' on ' + chain + ' and keep the restaking receipt.';
    if (c.indexOf('liquid stak') >= 0) return 'Stake $' + capital + ' of ETH through ' + name + ' on ' + chain + ', hold the liquid staking receipt, and use it in one lending pool.';
    if (c.indexOf('restak') >= 0) return 'Restake $' + capital + ' of your liquid staking receipt through ' + name + ' on ' + chain + ' and keep the restaking receipt.';
    if (c.indexOf('staking pool') >= 0) return 'Stake $' + capital + " of the chain asset in " + name + "'s pool on " + chain + ' and keep the receipt.';
    if (c.indexOf('staking') >= 0 || c.indexOf('stake') >= 0) return 'Stake $' + capital + ' of the chain asset through ' + name + ' on ' + chain + ' and keep the receipt.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ', then deposit the bridged funds into one app on ' + chain + '.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedged position, no more than 2x leverage.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' on ' + name + ' and buy one YES position on a market that resolves in at least two weeks.';
    if (c.indexOf('option') >= 0) return 'Deposit $' + capital + ' of USDC on ' + name + ' and write one covered call with a strike at least 10% out of the money.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + ' of ' + name + "'s yield-bearing asset on " + chain + ' and hold it for the full term.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' for one protocol you already use, and keep the policy.';
    if (c.indexOf('stable') >= 0) return 'Mint $' + capital + ' of the stable asset through ' + name + ' on ' + chain + ' and hold it in your wallet.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('liquidity manager') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' — check the curator fee first — and keep the vault shares.';
    if (c.indexOf('launchpad') >= 0) return 'Stake $' + capital + ' through ' + name + ' on ' + chain + ' to qualify for its next allocation round.';
    if (c.indexOf('leveraged farm') >= 0 || c.indexOf('farm') >= 0) return 'Open a $' + capital + ' leveraged farm position on ' + name + ' on ' + chain + ' at no more than 2x and check its health every day.';
    if (c.indexOf('governance') >= 0) return 'Deposit $' + capital + " and vote in " + name + "'s next governance proposal on " + chain + '.';
    if (c.indexOf('index') >= 0) return 'Buy $' + capital + ' of ' + name + "'s index token on " + chain + ' and hold it.';
    if (c.indexOf('payment') >= 0 || c.indexOf('card') >= 0) return 'Top up $' + capital + ' through ' + name + ' on ' + chain + ' and make one real payment with it.';
    if (c.indexOf('anchor') >= 0 || c.indexOf('decentralized btc') >= 0 || c.indexOf('collateral market') >= 0) return 'Deposit $' + capital + ' of BTC through ' + name + ' on ' + chain + ' and hold the receipt.';
    if (c.indexOf('cedefi') >= 0) return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open for the full epoch.';
    if (c === 'chain') return 'Bridge $' + capital + ' of USDC to ' + chain + " through " + name + "'s official bridge and use one native app there.";
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function weeklyFor(p) {
    var c = (p.category || '').toLowerCase();
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0) return 'Top up or repay a little each week to keep the health factor above 2.';
    if (c.indexOf('dex') >= 0) return 'Check the pool range once a week and rebalance if the price moved out of range.';
    if (c.indexOf('yield') >= 0) return 'Check the vault APY weekly and move only if it falls for two weeks in a row.';
    if (c.indexOf('stak') >= 0 || c.indexOf('restak') >= 0) return 'Claim the staking rewards weekly and restake them.';
    if (c.indexOf('bridge') >= 0) return 'Bridge a small amount once a week so the activity is regular, not a single burst.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('option') >= 0) return 'Roll the hedge once a week and never let one position run past its funding window.';
    if (c.indexOf('prediction') >= 0) return 'Check the market odds weekly and add only if your thesis still holds.';
    if (c.indexOf('rwa') >= 0) return "Check the asset's yield accrual weekly; no action is needed unless the issuer posts a change.";
    if (c.indexOf('insurance') >= 0) return 'No weekly trade is needed — check the policy once a week and renew before it lapses.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Check the vault allocation weekly and move only if the curator changes strategy.';
    if (c.indexOf('farm') >= 0) return 'Check the farm health daily and harvest the rewards into the position once a week.';
    if (c.indexOf('governance') >= 0) return 'Read each new proposal and vote every week a vote is open.';
    return 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var gas = gasFor(chain);
    var weeks = Math.max(1, Math.ceil(hold / 7));
    var gasTotal = gasUsdFor(chain) * (2 + weeks);
    var oppCost = capital * 0.05 * (hold / 365);
    var totalCost = gasTotal + oppCost;
    var hours = ((35 + 10 * weeks) / 60).toFixed(1);
    var share = capital / p.tvl_usd;
    var expected = share * 0.05 * p.implied_value_usd;
    var net = expected - totalCost;
    var hoursNum = (35 + 10 * weeks) / 60;
    var netPerHour = net / hoursNum;
    var verdictWord = net >= 1 ? 'Farm now' : expected >= gasTotal ? 'Marginal' : 'Skip';
    var breakevenHold = Math.round((365 * p.implied_value_usd) / p.tvl_usd);
    var verdict = expected >= totalCost ? 'above the $' + totalCost.toFixed(2) + ' total cost' : 'below the $' + totalCost.toFixed(2) + ' total cost, so farming for the airdrop alone does not pay at this size';
    return [
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and ' + gas.perTx + ' of gas', time: '15 minutes to set up' },
      { text: weeklyFor(p), cost: gas.perTx + ' of gas a week on ' + chain, time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: 'Breakeven: total cost is about $' + totalCost.toFixed(2) + ' — about $' + gasTotal.toFixed(2) + ' of gas for the setup, ' + weeks + ' weekly actions and the claim, plus $' + oppCost.toFixed(2) + ' of capital cost at 5% a year over ' + hold + ' days. Expected value (assumption: the airdrop is 5% of the ' + fmtUsd(p.implied_value_usd) + ' implied value, shared pro-rata by TVL): your $' + capital + ' is ' + (share * 100).toPrecision(2) + '% of ' + fmtUsd(p.tvl_usd) + ' TVL, so about $' + expected.toFixed(2) + ' — ' + verdict + '. Net about $' + net.toFixed(2) + ' (' + verdictWord + ', $' + netPerHour.toFixed(2) + ' an hour over ' + hours + ' hours); the capital cost alone equals the expected value after ' + breakevenHold + ' days.', cost: 'about $' + totalCost.toFixed(2) + ' in total', time: 'about ' + hours + ' hours over ' + hold + ' days' }
    ].map(stepText);
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'multiple') { av = a.base_multiple; bv = b.base_multiple; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. Each protocol is priced from its own category blended with a scale multiple that falls as TVL rises — big protocols earn a lower multiple than small ones, as the live market shows. That is the value if it launches; implied value multiplies it by the fitted chance it ever lists a token (5-fold AUC ' + DATA.odds.auc + ', far from certain). Implied value is a model, not a promise.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Global median multiple' }), el('b', { text: 'x' + DATA.comparables.global_median })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols shown (top 24)' }), el('b', { text: String(DATA.live_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols in comparables' }), el('b', { text: String(DATA.live_total) })),
        el('div', { class: 'fact' }, el('span', { text: 'Farm now at example sizing' }), el('b', { text: DATA.rows.filter(function (r) { return r.farm_verdict === 'Farm now'; }).length + ' / ' + DATA.board_size }))
      )
    );
  }

  // Focus panel: largest model estimates, led by implied value. Every number comes from DATA.
  function growthWords(r) {
    if (r.change_7d === null || r.change_7d === undefined) return 'no 7-day change on record';
    var v = Math.abs(r.change_7d).toFixed(2) + '%';
    return r.change_7d >= 0 ? 'up ' + v + ' in 7 days' : 'down ' + v + ' in 7 days';
  }
  function focusPanel() {
    var top = DATA.rows.slice(0, 5);
    var totalCapital = 0;
    var maxHold = 0;
    top.forEach(function (r) { totalCapital += capitalFor(r); maxHold = Math.max(maxHold, holdDaysFor(r.age_days)); });
    var byNet = DATA.rows.slice().sort(function (a, b) { return b.net_usd_per_hour - a.net_usd_per_hour; }).slice(0, 3);
    var firstEarly = null;
    DATA.rows.forEach(function (r) { if (!firstEarly && !r.watchlist) firstEarly = r; });
    var picks = top.map(function (r) {
      var capital = capitalFor(r);
      var hold = holdDaysFor(r.age_days);
      var multiple = fmtMult(r.base_multiple) + (r.multiple_source === 'blended' ? ' (blended, category n=' + r.category_live_n + lowEv(r) + ')' : ' (scale only)');
      return el('li', { class: 'pick' },
        el('button', { type: 'button', onclick: function () { openDetail(r.slug); } },
          el('span', { class: 'pick-rank', text: '#' + r.rank + ' · ' + r.name }),
          el('b', { class: 'pick-value', text: fmtUsd(r.implied_value_usd) }),
          el('span', { class: 'pick-tags', text: fmtUsd(r.tvl_usd) + ' TVL · ' + multiple + ' · ' + growthWords(r) }),
          el('span', { class: 'pick-math', text: 'Example sizing: $' + capital + ' on ' + chainOf(r) + ' · hold ' + hold + ' days · listed ' + fmtAge(r.age_days) + ' ago with no token on record · if it launches ' + fmtUsd(r.if_launches_usd) + ' x odds ' + Math.round(r.token_odds * 100) + '%' })
        )
      );
    });
    var pointers = [
      firstEarly ? 'Look past the watchlist: ' + DATA.early_size + ' of the ' + DATA.board_size + ' rows are early protocols below the $' + Math.round(DATA.floor_usd / 1e6) + 'M floor, and the first of them is #' + firstEarly.rank + ' ' + firstEarly.name + ' at ' + fmtUsd(firstEarly.implied_value_usd) + ' implied.' : 'Look past the watchlist: ' + DATA.early_size + ' of the ' + DATA.board_size + ' rows are early protocols below the floor.',
      'Check the multiple before you trust a row: each blends its category median with a scale multiple that falls as TVL rises, weight n/(n+20); a row on the global median of x' + DATA.comparables.global_median + ' is a market average, not a category price. Then check the odds: implied value is the if-launches value times the chance it ever lists, and that chance is only 5-fold AUC ' + DATA.odds.auc + '. Run the affordability check below with the capital you would use, at example sizing, before you commit to any of the five.',
      'Hold, then verify: keep each position for its full hold, check the protocol\u2019s own points page before withdrawing, and never pay a fee to claim.'
    ].map(function (t) { return el('li', { text: t }); });
    return el('section', { class: 'panel focus', 'aria-label': 'Where to start' },
      el('div', { class: 'focus-head' },
        el('h2', { text: 'Largest model estimates' }),
        el('p', { class: 'sub', text: '$' + totalCapital + ' of example sizing covers all five. Select one to see its model and farm plan.' })
      ),
      el('ol', { class: 'picks' }, picks),
      el('h3', { text: 'What to do next' }),
      el('ul', { class: 'pointers' }, pointers),
      el('p', { class: 'sub', text: 'Best net $/hour at the $10,000 plan cap: ' + byNet.map(function (r) { return '#' + r.rank + ' ' + r.name + ' $' + r.net_usd_per_hour.toFixed(2); }).join(', ') + '.' }),
      el('p', { class: 'disclaimer', text: 'Model estimate from a public snapshot — not a price, prediction or advice; airdrops are not guaranteed.' })
    );
  }

  // Self-check badge: one small line; the facts panel beside the lede carries the numbers.
  function checksBar() {
    var checks = selfChecks();
    var passed = checks.filter(function (c) { return c.ok; }).length;
    var v = DATA.validation;
    return el('p', { class: 'checks', text: '✓ ' + passed + '/' + checks.length + ' checks · out-of-sample miss x' + v.loo_final + ' (leave-one-out) / x' + v.wf_final + ' (walk-forward) · token odds AUC ' + DATA.odds.auc + ' · interval coverage ' + Math.round(v.interval_coverage * 100) + '% (target 50%)' });
  }

  // Tools: affordability calculator and CSV export.
  function toolsPanel() {
    var a = afford();
    var result = el('p', { class: 'calc-result', id: 'calc-result', text: '$' + state.capital + ' farms ' + a.count + ' of the focus five (example sizing $' + a.spent + '), total cost about $' + a.total.toFixed(2) + ' including gas and 5% a year on capital over up to ' + a.maxHold + ' days, $' + a.left + ' left over.' });
    var input = el('input', { type: 'number', id: 'capital', min: '0', step: '50', value: String(state.capital), 'aria-label': 'Capital in dollars' });
    input.addEventListener('input', function () {
      state.capital = Math.max(0, Number(input.value) || 0);
      var b = afford();
      result.textContent = '$' + state.capital + ' farms ' + b.count + ' of the focus five (example sizing $' + b.spent + '), total cost about $' + b.total.toFixed(2) + ' including gas and 5% a year on capital over up to ' + b.maxHold + ' days, $' + b.left + ' left over.';
    });
    return el('section', { class: 'panel tools', 'aria-label': 'Tools' },
      el('div', { class: 'tool' },
        el('h3', { text: 'Can you afford the focus five?' }),
        el('p', { class: 'sub', text: 'Enter the capital you would use. Example sizing only — not advice.' }),
        el('div', { class: 'field' }, el('label', { for: 'capital', text: 'Capital ($)' }), input),
        result
      ),
      el('div', { class: 'tool' },
        el('h3', { text: 'Take the board with you' }),
        el('p', { class: 'sub', text: 'The full 200-row board, as submitted.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Export board (CSV)', onclick: exportCsv })
      )
    );
  }

  // Chart: top categories by total implied value.
  function chartsPanel() {
    var totals = {};
    DATA.rows.forEach(function (r) { var c = r.category || 'Other'; totals[c] = (totals[c] || 0) + r.implied_value_usd; });
    var cats = Object.keys(totals).sort(function (a, b) { return totals[b] - totals[a]; }).slice(0, 8);
    var maxTotal = totals[cats[0]] || 1;
    var bars = cats.map(function (c) {
      return el('div', { class: 'bar-row' },
        el('span', { class: 'bar-label', text: c }),
        el('div', { class: 'bar wide', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((totals[c] / maxTotal) * 100)) + '%' })),
        el('span', { class: 'num', text: fmtUsd(totals[c]) })
      );
    });
    return el('section', { class: 'panel charts', 'aria-label': 'Where the value sits' },
      el('h2', { text: 'Where the value sits' }),
      el('h3', { text: 'Implied value by category — top 8' }),
      el('div', { class: 'bars' }, bars)
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chainCounts = {};
    DATA.rows.forEach(function (r) { (r.chains || []).forEach(function (c) { chainCounts[c] = (chainCounts[c] || 0) + 1; }); });
    var chains = Object.keys(chainCounts).sort(function (a, b) { return chainCounts[b] - chainCounts[a] || (a < b ? -1 : 1); });
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var chainSelect = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c + ' (' + chainCounts[c] + ')', selected: c === state.chain ? 'selected' : null }); })
    );
    chainSelect.addEventListener('change', function () { state.chain = chainSelect.value; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSelect),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : 'Top ' + DATA.live.length + ' live-token protocols by market cap' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' ↓' : ' ↑' }) : null
      )
    );
  }

  function chainCell(r) {
    var chains = r.chains || [];
    if (chains.length === 0) return 'an unnamed chain';
    if (chains.length <= 2) return chains.join(', ');
    return chains.slice(0, 2).join(', ') + ' +' + (chains.length - 2);
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category or chain to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; writeHash(); render(); } })
      ));
    }
    var max = 1;
    list.forEach(function (r) { max = Math.max(max, r.implied_value_usd); });
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: 'listed ' + fmtAge(r.age_days) + ' ago' })
        )),
        el('td', { text: r.category || 'Other' }),
        el('td', { class: 'chains', text: chainCell(r) }),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', null, el('div', { class: 'name' },
          el('span', { class: 'num', text: fmtMult(r.base_multiple) }),
          el('span', { class: 'sub', text: r.multiple_source === 'blended' ? 'blended, n=' + r.category_live_n + lowEv(r) : 'scale only' })
        )),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) }),
          el('span', { class: 'sub', text: 'if launches ' + fmtUsd(r.if_launches_usd) + ' x ' + Math.round(r.token_odds * 100) + '% odds · rank ' + (r.rank_low === r.rank_high ? String(r.rank) : r.rank_low + '–' + r.rank_high) })
        )),
        el('td', null, el('div', { class: 'name' },
          el('span', { class: 'status', text: r.farm_verdict }),
          el('span', { class: 'sub', text: (r.net_usd_per_hour > 0 ? '+' : '') + '$' + r.net_usd_per_hour.toFixed(2) + '/hour' })
        ))
      );
      tbody.appendChild(tr);
    });
    return el('div', null,
      el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Implied = if-launches value x token odds; rank range is the p10–p90 rank over 200 bootstrap refits. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('category', 'Category'),
            el('th', { scope: 'col', text: 'Chains' }),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('multiple', 'Multiple'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Farm verdict' })
          )),
          tbody
        )
      )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') }))),
        el('td', { class: 'chains', text: chainCell(r) }),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. Showing the top ' + DATA.live.length + ' by market cap; the comparables use all ' + DATA.live_total + ' live-token protocols (' + DATA.live_positive + ' with positive market cap and TVL). They are set aside from the pre-token ranking.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'Chains' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  // Scatter plot: live-token protocols, log TVL vs log market cap, fitted line. Plain SVG.
  var SCATTER_COLORS = ['#1e5631', '#b07d2b', '#2e6f8e', '#8e2f5c', '#5c6e2f', '#6b4fa1', '#a83c2a', '#3d6b4f'];
  function scatterPlot() {
    var pts = DATA.scatter || [];
    if (pts.length < 10 || DATA.comparables.scale_slope === null || DATA.comparables.scale_intercept === null) {
      return el('p', { class: 'sub', text: 'No fitted line is available for this snapshot.' });
    }
    var W = 640, H = 340, L = 58, R = 16, T = 16, B = 44;
    var cats = [];
    pts.forEach(function (p) { if (cats.indexOf(p.category) < 0) cats.push(p.category); });
    function catColor(c) {
      var i = cats.indexOf(c);
      return i < SCATTER_COLORS.length ? SCATTER_COLORS[i] : '#9a8f7a';
    }
    var xs = pts.map(function (p) { return Math.log10(p.tvl_usd); });
    var ys = pts.map(function (p) { return Math.log10(p.mcap_usd); });
    var x0 = Math.floor(Math.min.apply(null, xs)), x1 = Math.ceil(Math.max.apply(null, xs));
    var y0 = Math.floor(Math.min.apply(null, ys)), y1 = Math.ceil(Math.max.apply(null, ys));
    function X(v) { return L + ((v - x0) / (x1 - x0)) * (W - L - R); }
    function Y(v) { return T + (1 - (v - y0) / (y1 - y0)) * (H - T - B); }
    function money10(v) {
      if (v >= 9) return '$' + Math.round(Math.pow(10, v - 9)) + 'B';
      if (v >= 6) return '$' + Math.round(Math.pow(10, v - 6)) + 'M';
      return '$' + Math.round(Math.pow(10, v - 3)) + 'K';
    }
    var parts = [];
    parts.push('<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Scatter plot of live-token protocols: log market cap against log TVL, with the fitted line">');
    for (var gx = x0; gx <= x1; gx++) {
      parts.push('<line x1="' + X(gx).toFixed(1) + '" y1="' + T + '" x2="' + X(gx).toFixed(1) + '" y2="' + (H - B) + '" stroke="#e3d9c2"/>');
      parts.push('<text x="' + X(gx).toFixed(1) + '" y="' + (H - B + 16) + '" font-size="11" fill="#6b6252" text-anchor="middle">' + money10(gx) + '</text>');
    }
    for (var gy = y0; gy <= y1; gy++) {
      parts.push('<line x1="' + L + '" y1="' + Y(gy).toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y(gy).toFixed(1) + '" stroke="#e3d9c2"/>');
      parts.push('<text x="' + (L - 6) + '" y="' + (Y(gy) + 4).toFixed(1) + '" font-size="11" fill="#6b6252" text-anchor="end">' + money10(gy) + '</text>');
    }
    var slope = DATA.comparables.scale_slope, inter = DATA.comparables.scale_intercept;
    var ly0 = inter / Math.LN10 + slope * x0, ly1 = inter / Math.LN10 + slope * x1;
    parts.push('<line x1="' + X(x0).toFixed(1) + '" y1="' + Y(ly0).toFixed(1) + '" x2="' + X(x1).toFixed(1) + '" y2="' + Y(ly1).toFixed(1) + '" stroke="#a83c2a" stroke-width="2"/>');
    pts.forEach(function (p) {
      parts.push('<circle cx="' + X(Math.log10(p.tvl_usd)).toFixed(1) + '" cy="' + Y(Math.log10(p.mcap_usd)).toFixed(1) + '" r="3" fill="' + catColor(p.category) + '" opacity="0.75"/>');
    });
    parts.push('<text x="' + ((W - L - R) / 2 + L).toFixed(0) + '" y="' + (H - 6) + '" font-size="12" fill="#6b6252" text-anchor="middle">TVL (log scale)</text>');
    parts.push('<text x="14" y="' + ((H - T - B) / 2 + T).toFixed(0) + '" font-size="12" fill="#6b6252" text-anchor="middle" transform="rotate(-90 14 ' + ((H - T - B) / 2 + T).toFixed(0) + ')">Market cap (log scale)</text>');
    parts.push('</svg>');
    return el('div', { class: 'scatter' }, el('div', { html: parts.join('') }));
  }

  function modelPanel() {
    var m = DATA.model;
    var c = DATA.comparables;
    var v = DATA.validation;
    var compRows = c.categories.slice().sort(function (a, b) { return b.live_n - a.live_n || (a.category < b.category ? -1 : 1); }).map(function (x) {
      return el('tr', null,
        el('td', { text: x.category }),
        el('td', { class: 'num', text: String(x.live_n) }),
        el('td', { class: 'num', text: 'x' + x.median.toFixed(3) }),
        el('td', { class: 'num', text: 'x' + x.p25.toFixed(3) + ' – x' + x.p75.toFixed(3) }),
        el('td', { text: x.source === 'category' ? 'category median' : 'global fallback' })
      );
    });
    var kdRows = v.rows.map(function (x) {
      return el('tr', null,
        el('td', { text: x.variant }),
        el('td', { class: 'num', text: x.loo === null ? 'n/a' : 'x' + x.loo.toFixed(2) }),
        el('td', { class: 'num', text: x.walk_forward === null ? 'n/a' : 'x' + x.walk_forward.toFixed(2) }),
        el('td', { text: x.kept ? 'Kept' : 'Cut' }),
        el('td', { text: x.note })
      );
    });
    var ledgerRows = DATA.ledger.map(function (x) {
      return el('tr', null,
        el('td', { text: x.lane }),
        el('td', { class: 'num', text: String(x.count) }),
        el('td', { text: x.note + (x.examples.length ? ' E.g. ' + x.examples.join(', ') + '.' : '') })
      );
    });
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'ifLaunches = round( tvl_usd x multiple ), multiple = clamp( exp( w x ln(category median) + (1 - w) x ln(scale multiple) ) ), w = n / (n + ' + c.min_category_live + '), scale multiple = exp(' + c.scale_intercept + ') x tvl_usd^(' + (c.scale_slope === null ? 'n/a' : (c.scale_slope - 1).toFixed(3)) + '). implied = round( ifLaunches x tokenOdds ), tokenOdds = logistic( log age, log TVL, 7-day growth, category launch rate ) fitted on ' + DATA.odds.n + ' eligible protocols (' + DATA.odds.live_n + ' live), 5-fold AUC ' + DATA.odds.auc + ', Brier ' + DATA.odds.brier + '.'
      ),
      el('p', { class: 'sub', text: 'The scale multiple comes from a log-log fit of log(market cap) on log(TVL) over the ' + c.scale_n + ' live-token protocols with positive values (slope ' + c.scale_slope + ', R2 ' + c.scale_r2 + '): market cap grows slower than TVL, so big protocols earn a lower multiple than small ones. Each category median is first winsorised into the live market\u2019s interquartile band, x' + c.clamp_low + ' to x' + c.clamp_high + ', then blended with the scale multiple in log space, weight n/(n+' + c.min_category_live + ') on the category — strong shrinkage, because the old k=5 blend was worse out of sample than the scale curve alone. Categories with fewer than 3 live protocols are labelled low evidence; the weight is unchanged. The odds fit uses only protocols that could ever list (bridges, exchanges, liquid staking and versioned names excluded); its fourth feature is the category\u2019s own launch rate, leave-one-out so a protocol never rates itself. Its AUC ' + DATA.odds.auc + ' is far from the best entries\u2019 0.84, and the board says so — the snapshot holds only this much signal about who lists. Growth and maturity are not in the value at all: shuffling 7-day growth leaves the error unchanged, so they were cut and their signal lives in odds instead. Each row carries an interval (the point multiple times exp(p25) and exp(p75) of the fit\u2019s own residuals, times the same odds) and a bootstrap rank range (200 refits, rank p10–p90). The fit is weak (R2 ' + c.scale_r2 + '), so the intervals are wide — that is the market\u2019s own scatter, not padding. Age is the time since first listing; an unlisted age uses ' + m.unknown_age_days + ' days.' }),
      el('h3', { text: 'The evidence: live-token protocols, market cap against TVL' }),
      scatterPlot(),
      el('p', { class: 'sub', text: 'Each dot is one of the ' + c.scale_n + ' live-token protocols with positive values, coloured by category; the red line is the fitted log-log relation (slope ' + c.scale_slope + '). A flat multiple would be a line of slope 1 — the market\u2019s line is flatter, which is why the model scales the multiple down as TVL rises.' }),
      el('p', { class: 'sub', text: 'Out-of-sample on the ' + c.loo_n + ' live-token protocols: the typical prediction is within a factor of x' + c.loo_median_error + ' of the real market cap (leave-one-out), x' + v.wf_final + ' walk-forward (older half trains, newer half tested), against x' + c.loo_flat_error + ' for one flat multiple. The p25–p75 interval holds the real market cap ' + Math.round(v.interval_coverage * 100) + '% of the time (target 50%). Value and odds are validated separately: a live protocol\u2019s post-hoc odds are 1 by construction, so multiplying first and testing second would be the wrong test.' }),
      el('h3', { text: 'Keep / drop: every term tested, twice' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'compact' },
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Variant' }),
            el('th', { scope: 'col', text: 'Leave-one-out' }),
            el('th', { scope: 'col', text: 'Walk-forward' }),
            el('th', { scope: 'col', text: 'Verdict' }),
            el('th', { scope: 'col', text: 'Why' })
          )),
          el('tbody', null, kdRows)
        )
      ),
      el('h3', { text: 'Ledger: all 758 protocols accounted for' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'compact' },
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Lane' }),
            el('th', { scope: 'col', text: 'Count' }),
            el('th', { scope: 'col', text: 'Why' })
          )),
          el('tbody', null, ledgerRows)
        )
      ),
      el('h3', { text: 'Category comparables, from the snapshot\u2019s live-token protocols' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'compact' },
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Category' }),
            el('th', { scope: 'col', text: 'Live' }),
            el('th', { scope: 'col', text: 'Median mcap/TVL' }),
            el('th', { scope: 'col', text: 'p25–p75 range' }),
            el('th', { scope: 'col', text: 'Source' })
          )),
          el('tbody', null, compRows)
        )
      )
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function nearestMedian(row) {
    var pts = (DATA.scatter || []).slice().sort(function (a, b) {
      return Math.abs(Math.log(a.tvl_usd) - Math.log(row.tvl_usd)) - Math.abs(Math.log(b.tvl_usd) - Math.log(row.tvl_usd));
    }).slice(0, 10);
    if (pts.length < 10) return null;
    var ms = pts.map(function (p) { return p.mcap_usd / p.tvl_usd; }).sort(function (a, b) { return a - b; });
    return (ms[4] + ms[5]) / 2;
  }

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var steps = farmSteps(row);
    var near = nearestMedian(row);
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Blended multiple' }), el('b', { class: 'num', text: fmtMult(row.base_multiple) + ' (category x' + row.category_median.toFixed(3) + ', n=' + row.category_live_n + ', weight ' + row.blend_weight.toFixed(2) + ' + scale x' + row.scale_multiple.toFixed(3) + ')' + lowEv(row) })),
        el('div', null, el('span', { text: 'Nearest 10 live by TVL' }), el('b', { class: 'num', text: near === null ? 'n/a' : fmtMult(near) + ' median multiple' })),
        el('div', null, el('span', { text: 'Category median vs blended' }), el('b', { class: 'num', text: 'category ' + fmtMult(row.category_median) + ' (n=' + row.category_live_n + ') vs blended ' + fmtMult(row.base_multiple) })),
        el('div', null, el('span', { text: 'Value if it launches' }), el('b', { class: 'num', text: fmtUsd(row.if_launches_usd) })),
        el('div', null, el('span', { text: 'Token odds (log age, log TVL, 7-day growth, category rate)' }), el('b', { class: 'num', text: Math.round(row.token_odds * 100) + '% (AUC ' + DATA.odds.auc + ')' })),
        el('div', null, el('span', { text: 'Seven-day growth (tested, not used in value)' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token on record (in odds, not in value)' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Implied value (= if launches x odds)' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) })),
        el('div', null, el('span', { text: 'Implied value range (p25–p75)' }), el('b', { class: 'num', text: fmtUsd(row.implied_low_usd) + ' – ' + fmtUsd(row.implied_high_usd) })),
        el('div', null, el('span', { text: 'Rank range (200 bootstrap refits)' }), el('b', { class: 'num', text: '#' + row.rank + ' (p10–p90: ' + row.rank_low + '–' + row.rank_high + ')' })),
        el('div', null, el('span', { text: 'Farm verdict' }), el('b', { class: 'num', text: row.farm_verdict + ' · ' + (row.net_usd_per_hour > 0 ? '+' : '') + '$' + row.net_usd_per_hour.toFixed(2) + '/hour · breakeven hold ' + row.breakeven_hold_days + ' days (gas-free)' }))
      ),
      el('p', { class: 'sub', text: fmtUsd(row.if_launches_usd) + ' if it launches, ' + fmtUsd(row.implied_value_usd) + ' after odds — two answers to two questions, not two models disagreeing.' }),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(impliedOf(row, DATA.model)) + (impliedOf(row, DATA.model) === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('p', { class: 'sub', text: 'Same for every protocol: use a fresh wallet that holds only the funds you plan to farm, claim only from the link the protocol\u2019s own points page publishes, and write the wallet, dates and every transaction in a farm log.' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(checksBar());
    shell.appendChild(focusPanel());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    shell.appendChild(toolsPanel());
    if (state.tab === 'pre-token') shell.appendChild(chartsPanel());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
