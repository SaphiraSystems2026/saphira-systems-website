/* Saphira Systems — shared scripts for sub-pages.
   Navigation, reveal, the hybrid day-cycle visual and the world map.
   The deployment canvas lives in assets/deploy.js (shared with index.html)
   and is loaded from here only when a page carries #deploy-canvas. */
(function() {
  'use strict';

  var nav = document.getElementById('nav');
  if (nav) {
    nav.classList.add('visible');
    window.addEventListener('scroll', function() {
      if (window.scrollY > 80) nav.classList.add('scrolled');
      else nav.classList.remove('scrolled');
    }, { passive: true });
  }

  // ───── REVEAL ─────
  var revealEls = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function(entries) {
      entries.forEach(function(e) {
        if (e.isIntersecting) e.target.classList.add('in');
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -60px 0px' });
    revealEls.forEach(function(el) { io.observe(el); });
  } else {
    revealEls.forEach(function(el) { el.classList.add('in'); });
  }

  // ───── MOUSE LIGHT ─────
  var mouseLight = document.getElementById('mouse-light');
  if (mouseLight) {
    window.addEventListener('mousemove', function(e) {
      mouseLight.style.opacity = '1';
      mouseLight.style.left = e.clientX + 'px';
      mouseLight.style.top = e.clientY + 'px';
    });
  }

  function whenVisible(canvas, onShow, onHide) {
    if (!('IntersectionObserver' in window)) { onShow(); return; }
    new IntersectionObserver(function(entries) {
      if (entries[0].isIntersecting) onShow(); else onHide();
    }, { rootMargin: '150px' }).observe(canvas);
  }

  // ───── DEPLOYMENT CANVAS ─────
  // The canvas code lives in /assets/deploy.js (shared with the home page).
  // Load it only on pages that carry the canvas.
  if (document.getElementById('deploy-canvas') && !document.querySelector('script[src*="deploy.js"]')) {
    var deployScript = document.createElement('script');
    deployScript.src = '/assets/deploy.js';
    document.head.appendChild(deployScript);
  }

  /* ─── Hybrid day cycle ───
     Nodes: Saphira Core, external battery, diesel genset, optional grid, site
     load — and a 24-hour clock. A small dispatch model decides, per quarter
     hour, which source carries the load:
       1. Saphira Core supplies the load directly while the sun is up.
       2. Surplus charges the battery; the battery discharges into a deficit
          (including short daytime peaks).
       3. Off-grid: the genset covers only what sun and battery cannot.
          Grid-connected: the grid does that and takes surplus once the battery
          is full; the genset runs only during a grid outage.
     All values are relative and unitless. The visual shows behaviour only —
     no percentages, energy or fuel figures are rendered anywhere.

     Markup hooks on the [data-hy] container:
       data-presets="off-grid,grid"   which presets get a chip (one → no chips)
       data-preset="off-grid"         which one is selected first
     Available presets: off-grid, grid, drilling-camp, relief-camp, pump-station. */
  (function() {
    var root = document.querySelector('[data-hy]');
    if (!root) return;
    var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var STEPS = 96, DT = 0.25, EPS = 0.025;

    function bump(h, c, s) { var d = (h - c) / s; return Math.exp(-0.5 * d * d); }
    function ramp(h, a, b) { return Math.max(0, Math.min(1, (h - a) / (b - a))); }
    function sun(h) { return h <= 6 || h >= 18 ? 0 : Math.pow(Math.sin(Math.PI * (h - 6) / 12), 1.3); }
    // Short daytime peaks (start-ups, kitchen, pump start) sit on top of the base
    // load. Solar alone does not cover them; the battery does. Battery size per
    // preset is set so that it is full only briefly, late in the charging window.
    function peaks(h, list, s) { var v = 0; for (var i = 0; i < list.length; i++) v += bump(h, list[i], s); return v; }
    function noCloud() { return 1; }

    var PRESETS = {
      'off-grid': {
        label: 'Off-grid site',
        desc: 'No grid. Saphira Core carries the daytime load and charges the battery, the battery covers peaks and the evening, the genset covers only what sun and battery cannot.',
        pk: [9.5, 13.0], pkS: 0.28, peakText: 'Short peak load.',
        load: function(h) { return 0.20 + 0.16 * ramp(h, 6, 7.5) * (1 - ramp(h, 20, 22)) + 0.10 * bump(h, 19, 1.0) + 0.75 * peaks(h, this.pk, 0.28); },
        cloud: noCloud, cap: 2.46, rate: 0.8,
        loadText: function(h) { return h >= 7 && h < 21 ? 'Daytime demand.' : 'Low night demand.'; }
      },
      'grid': {
        label: 'Grid-connected site',
        grid: true, outage: [4.0, 5.5],
        desc: 'With a grid connection. Saphira Core and the battery supply the site first; surplus is exported once the battery is full, the grid covers what is missing. The genset runs only during a grid outage.',
        pk: [9.0, 14.5], pkS: 0.28, peakText: 'Short peak load.',
        load: function(h) { return 0.20 + 0.28 * ramp(h, 6.5, 8) * (1 - ramp(h, 17, 19)) + 0.14 * bump(h, 19.5, 1.0) + 0.7 * peaks(h, this.pk, 0.28); },
        cloud: noCloud, cap: 0.8, rate: 0.6,
        loadText: function(h) { return h >= 7 && h < 18 ? 'Daytime demand.' : h >= 18 && h < 22 ? 'Evening demand.' : 'Low night demand.'; }
      },
      'drilling-camp': {
        label: '24/7 drilling camp',
        desc: 'Constant load day and night, with short peaks when equipment starts. Saphira Core covers the daytime base load, the battery covers peaks and the early evening, the genset runs at night.',
        pk: [9.5, 12.0, 14.25], pkS: 0.28, peakText: 'Equipment start-up. Short peak.',
        load: function(h) { return 0.60 + 0.10 * bump(h, 6.5, 0.6) + 0.10 * bump(h, 18.5, 0.6) + 0.6 * peaks(h, this.pk, 0.28); },
        cloud: noCloud, cap: 0.86, rate: 0.7,
        loadText: function(h) { return (bump(h, 6.5, 0.6) > 0.4 || bump(h, 18.5, 0.6) > 0.4) ? 'Shift change. Demand rises.' : 'Constant demand, day and night.'; }
      },
      'relief-camp': {
        label: 'Relief camp',
        desc: 'Moderate daytime load with kitchen peaks, evening peak for lighting and cooking. Saphira Core charges the battery by day; the battery covers the peaks, the evening and much of the night. The genset is backup.',
        pk: [7.5, 12.25], pkS: 0.3, peakText: 'Kitchen peak.',
        load: function(h) { return 0.10 + 0.24 * ramp(h, 6.5, 8) * (1 - ramp(h, 21, 22.5)) + 0.22 * bump(h, 19.6, 1.1) + 0.75 * bump(h, 7.5, 0.3) + 0.9 * bump(h, 12.25, 0.3); },
        cloud: noCloud, cap: 3.0, rate: 0.9,
        loadText: function(h) { return h >= 17.5 && h < 22 ? 'Evening peak: lighting and cooking.' : (h >= 7 && h < 17.5 ? 'Moderate daytime demand.' : 'Low night demand.'); }
      },
      'pump-station': {
        label: 'Pump station',
        desc: 'Pumps run in daylight only. Saphira Core drives them directly, the battery covers pump start-up and passing clouds, the genset stays on standby.',
        pk: [9.0, 12.25], pkS: 0.25, peakText: 'Pump start-up. Short peak.',
        load: function(h) { return 0.03 + 0.67 * ramp(h, 8.25, 8.75) * (1 - ramp(h, 15.5, 16)) + 0.55 * peaks(h, this.pk, 0.25); },
        cloud: function(h) { return 1 - 0.62 * bump(h, 10.6, 0.22) - 0.70 * bump(h, 13.9, 0.26); },
        cap: 0.68, rate: 0.9,
        loadText: function(h) { return h >= 8.5 && h < 15.75 ? 'Pumps running.' : 'Pumps off. Controls on standby.'; }
      }
    };
    function gridUp(p, h) { return !!p.grid && !(h >= p.outage[0] && h < p.outage[1]); }

    // Dispatch simulation → arrays of length STEPS
    function simulate(p) {
      var soc = 0, out = null;
      for (var day = 0; day < 3; day++) {
        out = { load: [], pv: [], chg: [], dis: [], gen: [], imp: [], exp: [], soc: [], cloud: [] };
        for (var i = 0; i < STEPS; i++) {
          var h = i * DT, load = p.load(h), cl = p.cloud(h), pv = sun(h) * cl, up = gridUp(p, h);
          var direct = Math.min(pv, load), surplus = pv - direct, deficit = load - direct;
          var chg = Math.min(surplus, p.rate, (p.cap - soc) / DT);
          var dis = Math.min(deficit, p.rate, soc / DT);
          var rest = deficit - dis; if (rest < 1e-4) rest = 0;
          soc += (chg - dis) * DT;
          out.load.push(load); out.pv.push(direct); out.chg.push(chg); out.dis.push(dis);
          out.gen.push(up ? 0 : rest); out.imp.push(up ? rest : 0); out.exp.push(up ? surplus - chg : 0);
          out.soc.push(soc / p.cap); out.cloud.push(cl);
        }
      }
      var max = 0;
      for (var j = 0; j < STEPS; j++) max = Math.max(max, out.load[j], out.pv[j] + out.chg[j] + out.exp[j]);
      out.max = max * 1.08;
      return out;
    }
    var sims = {};
    Object.keys(PRESETS).forEach(function(k) { sims[k] = simulate(PRESETS[k]); });

    // ── Elements ──
    function q(sel) { return root.querySelector(sel); }
    function qa(sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); }
    var playBtn = q('[data-hy-play]'), playLabel = q('[data-hy-play-label]'), chipRow = q('.hy-presets');
    var timeEl = q('[data-hy-time]'), dnEl = q('[data-hy-daynight]'), descEl = q('[data-hy-desc]');
    var sayEl = q('[data-hy-say]'), range = q('[data-hy-range]'), head = q('[data-hy-playhead]'), sunDot = q('[data-hy-sun]');
    var outageEl = q('[data-hy-outage]');
    var KEYS = ['core', 'batt', 'gen', 'grid', 'load'];
    var nodes = {}, lanes = {}, bus = {}, mix = {}, paths = {};
    KEYS.forEach(function(k) {
      var n = q('[data-node="' + k + '"]');
      nodes[k] = { el: n, status: n.querySelector('[data-status]'), meter: n.querySelector('[data-meter]') };
      lanes[k] = q('[data-lane="' + k + '"]');
    });
    qa('.hy-bus').forEach(function(b) { bus[b.getAttribute('data-bus')] = b; });
    qa('[data-mix]').forEach(function(m) { mix[m.getAttribute('data-mix')] = m; });
    qa('[data-area]').forEach(function(a) { paths[a.getAttribute('data-area')] = a; });
    var cells = qa('.hy-cells i');

    // Chips: built from data-presets, so a page can offer its own selection.
    var offered = (root.getAttribute('data-presets') || 'off-grid,grid').split(',')
      .map(function(k) { return k.trim(); }).filter(function(k) { return PRESETS[k]; });
    if (!offered.length) offered = ['off-grid', 'grid'];
    var preset = root.getAttribute('data-preset');
    if (!PRESETS[preset]) preset = offered[0];
    if (offered.indexOf(preset) < 0) offered.unshift(preset);
    var chips = [];
    qa('.hy-chip').forEach(function(c) { c.parentNode.removeChild(c); });
    offered.forEach(function(k) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'hy-chip';
      b.setAttribute('data-preset', k); b.setAttribute('aria-pressed', 'false');
      b.textContent = PRESETS[k].label;
      b.addEventListener('click', function() { setPreset(k); });
      chipRow.appendChild(b); chips.push(b);
    });
    if (offered.length < 2) chipRow.hidden = true;

    var sim = sims[preset];
    var t = reduced ? 12 : 5;      // hours, 0..24
    var playing = !reduced, visible = false, rafId = 0, lastTs = 0;
    var DAY_MS = 36000;

    // ── Chart ──
    function areaPath(lo, hi) {
      var d = '', i, y;
      for (i = 0; i <= STEPS; i++) { y = 100 - hi[i % STEPS] / sim.max * 100; d += (i ? 'L' : 'M') + i + ' ' + y.toFixed(2); }
      for (i = STEPS; i >= 0; i--) { y = 100 - lo[i % STEPS] / sim.max * 100; d += 'L' + i + ' ' + y.toFixed(2); }
      return d + 'Z';
    }
    function drawChart() {
      // stacked from the bottom: genset, grid import, battery, Saphira Core;
      // above the load line: surplus into the battery, then export
      var order = ['gen', 'imp', 'dis', 'pv', 'chg', 'exp'], names = ['gen', 'imp', 'batt', 'core', 'chg', 'exp'];
      var lo = [], i, k;
      for (i = 0; i < STEPS; i++) lo.push(0);
      for (k = 0; k < order.length; k++) {
        var hi = lo.map(function(v, idx) { return v + sim[order[k]][idx]; });
        paths[names[k]].setAttribute('d', areaPath(lo, hi));
        lo = hi;
      }
      var d = '';
      for (i = 0; i <= STEPS; i++) d += (i ? 'L' : 'M') + i + ' ' + (100 - sim.load[i % STEPS] / sim.max * 100).toFixed(2);
      paths.load.setAttribute('d', d);
    }

    // ── State at time t (linear interpolation between quarter-hour samples) ──
    function at(arr, tt) {
      var x = tt / DT, i = Math.floor(x) % STEPS, f = x - Math.floor(x);
      return arr[i] + (arr[(i + 1) % STEPS] - arr[i]) * f;
    }
    function level(v) { var r = v / sim.max; return r <= EPS ? 0 : r < 0.25 ? 1 : r < 0.55 ? 2 : 3; }
    function fmt(tt) {
      var m = Math.round(tt * 60 / 15) * 15, hh = Math.floor(m / 60), mm = m % 60;
      return (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
    }
    function setText(el, s) { if (el && el.textContent !== s) el.textContent = s; }
    function setAttr(el, k, v) { v = String(v); if (el && el.getAttribute(k) !== v) el.setAttribute(k, v); }
    function setLane(el, lvl, kind) { setAttr(el, 'data-level', lvl); setAttr(el, 'data-kind', kind || ''); }
    function meter(k, v) { nodes[k].meter.style.transform = 'scaleX(' + Math.min(1, v / sim.max).toFixed(3) + ')'; }

    function render() {
      var p = PRESETS[preset], tt = t % 24;
      var load = at(sim.load, tt), pv = at(sim.pv, tt), chg = at(sim.chg, tt), dis = at(sim.dis, tt),
          gen = at(sim.gen, tt), imp = at(sim.imp, tt), exp = at(sim.exp, tt), soc = at(sim.soc, tt), cloud = at(sim.cloud, tt);
      var e = EPS * sim.max;
      var sunUp = sun(tt) > 0.01, pvAll = pv + chg + exp, pvOn = pvAll > e, chgOn = chg > e, disOn = dis > e,
          genOn = gen > e, impOn = imp > e, expOn = exp > e;
      var covers = pv >= load - e;
      var peak = peaks(tt, p.pk, p.pkS) > 0.35;
      var hasGrid = !!p.grid, outage = hasGrid && !gridUp(p, tt);

      setText(timeEl, fmt(tt));
      setText(dnEl, sunUp ? 'Daylight' : 'Night');
      setAttr(root, 'data-sun', sunUp ? 'day' : 'night');
      var pct = (t / 24 * 100).toFixed(2) + '%';
      head.style.left = pct; sunDot.style.left = pct;

      // Saphira Core
      setText(nodes.core.status, !sunUp ? 'No sun. Field idle.'
        : cloud < 0.8 ? 'Cloud passing. Output reduced.'
        : !pvOn ? 'Sun low. Output starting.'
        : covers && expOn ? 'Carrying the load. Surplus goes to the grid.'
        : covers && chgOn ? 'Carrying the load. Surplus goes to the battery.'
        : peak ? 'At full output. The peak is above it.'
        : covers ? 'Carrying the load.'
        : 'Supplying part of the load.');
      setAttr(nodes.core.el, 'data-state', pvOn ? 'on' : 'off');
      meter('core', pvAll);
      setLane(lanes.core, level(pvAll), 'supply');

      // Battery
      var shared = genOn || impOn;
      setText(nodes.batt.status, chgOn ? 'Charging from solar surplus.'
        : disOn ? (sunUp && cloud < 0.8 ? 'Discharging. Filling the cloud dip.' : sunUp && peak ? 'Discharging. Covering the peak.' : sunUp ? 'Discharging. Filling the gap.' : shared ? 'Discharging. Sharing the load.' : 'Discharging. Carrying the load.')
        : soc > 0.95 ? 'Full. Holding charge.'
        : soc < 0.05 ? 'At reserve level. Waiting for sun.'
        : 'Idle. Holding charge.');
      setAttr(nodes.batt.el, 'data-state', chgOn ? 'charge' : disOn ? 'on' : 'off');
      var lit = (soc > 0.01 || disOn) ? Math.max(1, Math.round(soc * cells.length)) : 0;
      cells.forEach(function(c, i) { c.classList.toggle('on', i < lit); });
      setLane(lanes.batt, chgOn ? level(chg) : level(dis), chgOn ? 'charge' : 'supply');

      // Genset
      setText(nodes.gen.status, genOn ? (outage ? 'Running. Backup during the grid outage.' : pvOn || disOn ? 'Running. Covering the remainder.' : 'Running. Carrying the load.')
        : hasGrid ? 'Off. Backup for grid outages.' : 'Off. On standby.');
      setAttr(nodes.gen.el, 'data-state', genOn ? 'on' : 'off');
      meter('gen', gen);
      setLane(lanes.gen, level(gen), 'supply');

      // Grid
      if (hasGrid) {
        setText(nodes.grid.status, outage ? 'Outage. Grid unavailable.'
          : expOn ? 'Taking solar surplus.'
          : impOn ? (pvOn || disOn ? 'Supplying the remainder.' : 'Supplying the load.')
          : 'Connected. No exchange.');
        setAttr(nodes.grid.el, 'data-state', outage ? 'down' : expOn ? 'charge' : impOn ? 'on' : 'off');
        meter('grid', expOn ? exp : imp);
        setLane(lanes.grid, expOn ? level(exp) : level(imp), expOn ? 'charge' : 'supply');
      }

      // Load
      setText(nodes.load.status, peak ? p.peakText : p.loadText(tt));
      meter('load', load);
      setLane(lanes.load, level(load), 'supply');
      var tot = Math.max(1e-6, pv + dis + gen + imp);
      mix.core.style.flexGrow = (pv / tot).toFixed(3);
      mix.batt.style.flexGrow = (dis / tot).toFixed(3);
      mix.gen.style.flexGrow = (gen / tot).toFixed(3);
      mix.grid.style.flexGrow = (imp / tot).toFixed(3);

      // Bus segments light up where power passes
      setAttr(bus.a, 'data-on', pvOn ? 1 : 0);
      setAttr(bus.b, 'data-on', 1);
      setAttr(bus.c, 'data-on', genOn || impOn || expOn ? 1 : 0);
      setAttr(bus.c, 'data-src', genOn && !impOn && !expOn && !hasGrid ? 'gen' : '');
      setAttr(bus.g, 'data-on', impOn || expOn ? 1 : 0);

      // Narration
      var say;
      if (outage) {
        say = 'Grid outage. ' + (genOn ? (pvOn || disOn ? 'The genset covers the remainder.' : 'The genset carries the load as backup.')
          : disOn ? 'The battery carries the load.' : 'Saphira Core carries the load.');
      } else if (!pvOn) {
        say = (sunUp ? 'Sun low. ' : 'No sun. ') + (disOn && (genOn || impOn) ? 'Battery and ' + (impOn ? 'grid' : 'genset') + ' share the load.'
          : disOn ? 'The battery carries the load. Genset off.'
          : impOn ? 'Battery at reserve. The grid supplies the load. Genset off.'
          : 'Battery at reserve. The genset carries the load.');
      } else if (covers) {
        say = expOn ? 'Saphira Core carries the load. Battery full. Surplus goes to the grid.'
          : chgOn ? 'Saphira Core carries the load and charges the battery. Genset off.'
          : soc > 0.95 ? 'Saphira Core carries the load. Battery full. Genset off.'
          : 'Saphira Core carries the load. Genset off.';
      } else {
        var lead = cloud < 0.8 ? 'Cloud passing. ' : peak ? 'Peak load. ' : '';
        var third = impOn ? 'grid' : 'genset';
        say = lead + (disOn && (genOn || impOn) ? 'Saphira Core, battery and ' + third + ' share the load.'
          : disOn ? (peak ? 'The battery covers what Saphira Core cannot. Genset off.' : 'Saphira Core and the battery share the load. Genset off.')
          : 'Saphira Core and the ' + third + ' share the load.');
      }
      setText(sayEl, say);
      var v = Math.round(t / DT);
      if (document.activeElement !== range || playing) range.value = v;
      setAttr(range, 'aria-valuetext', fmt(tt) + '. ' + say);
    }

    // ── Controls ──
    function setPlaying(on) {
      playing = on && !reduced;
      setAttr(playBtn, 'aria-pressed', playing);
      setText(playLabel, playing ? 'Pause' : 'Play');
      setAttr(root, 'data-playing', playing ? 1 : 0);
      // Narrate to assistive tech only while the user is in control.
      setAttr(sayEl, 'aria-live', playing ? 'off' : 'polite');
      tick();
    }
    function setPreset(k) {
      if (!PRESETS[k]) return;
      preset = k; sim = sims[k];
      var p = PRESETS[k];
      chips.forEach(function(c) { setAttr(c, 'aria-pressed', c.getAttribute('data-preset') === k); });
      setText(descEl, p.desc);
      setAttr(root, 'data-grid', p.grid ? 1 : 0);
      if (outageEl) {
        if (p.grid) {
          outageEl.style.left = (p.outage[0] / 24 * 100) + '%';
          outageEl.style.width = ((p.outage[1] - p.outage[0]) / 24 * 100) + '%';
        }
        outageEl.hidden = !p.grid;
      }
      drawChart(); render();
    }
    playBtn.addEventListener('click', function() { setPlaying(!playing); });
    range.addEventListener('input', function() {
      if (playing) setPlaying(false);
      t = Math.min(24, parseInt(range.value, 10) * DT);
      render();
    });

    function frame(ts) {
      rafId = 0;
      if (!playing || !visible) return;
      var dt = lastTs ? Math.min(100, ts - lastTs) : 16;
      lastTs = ts;
      t = (t + dt / DAY_MS * 24) % 24;
      render();
      rafId = requestAnimationFrame(frame);
    }
    function tick() {
      lastTs = 0;
      if (playing && visible && !rafId) rafId = requestAnimationFrame(frame);
    }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function(entries) {
        visible = entries[entries.length - 1].isIntersecting;
        setAttr(root, 'data-visible', visible ? 1 : 0);
        tick();
      }, { rootMargin: '60px' }).observe(root);
    } else { visible = true; }
    document.addEventListener('visibilitychange', function() { if (!document.hidden) tick(); });

    if (reduced) { playBtn.disabled = true; playBtn.title = 'Auto-play is off because reduced motion is requested. Use the time slider.'; }
    setPreset(preset);
    setPlaying(playing);
  })();

  // ───── WORLD MAP — Saphira Global Solar Yield ─────
  (function() {
    var solarYieldData = [
      { city: 'Antofagasta', country: 'Chile', x: 304.4, y: 315.7, lon: -70.4, lat: -23.65, yield: 2500, role: 'pin' },
      { city: 'Los Angeles', country: 'USA', x: 171.6, y: 155.4, lon: -118.24, lat: 34.05, yield: 1950, role: 'pin' },
      { city: 'Kalgoorlie', country: 'Australia', x: 837.4, y: 335.4, lon: 121.47, lat: -30.75, yield: 2050, role: 'pin' },
      { city: 'Cape Town', country: 'South Africa', x: 551.2, y: 344.2, lon: 18.42, lat: -33.92, yield: 1900, role: 'pin' },
      { city: 'Nairobi', country: 'Kenya', x: 602.3, y: 253.6, lon: 36.82, lat: -1.29, yield: 2050, role: 'pin' },
      { city: 'Berlin', country: 'Germany', x: 537.2, y: 104.1, lon: 13.4, lat: 52.52, yield: 1000, role: 'pin' },
      { city: 'Manila', country: 'Philippines', x: 836.1, y: 209.4, lon: 120.98, lat: 14.6, yield: 1750, role: 'pin' },
      { city: 'Almaty', country: 'Kazakhstan', x: 713.8, y: 129.8, lon: 76.95, lat: 43.26, yield: 1700, role: 'pin' },
      { city: 'Honolulu', country: 'USA', x: 61.5, y: 190.8, lon: -157.85, lat: 21.31, yield: 1850, role: 'dot' },
      { city: 'Miami', country: 'USA', x: 277.2, y: 178.4, lon: -80.19, lat: 25.76, yield: 1700, role: 'dot' },
      { city: 'Mexico City', country: 'Mexico', x: 224.6, y: 196.0, lon: -99.13, lat: 19.43, yield: 1900, role: 'dot' },
      { city: 'Panama City', country: 'Panama', x: 279.1, y: 225.1, lon: -79.52, lat: 8.98, yield: 1750, role: 'dot' },
      { city: 'Sao Paulo', country: 'Brazil', x: 370.5, y: 315.4, lon: -46.63, lat: -23.55, yield: 1700, role: 'dot' },
      { city: 'Dakar', country: 'Senegal', x: 451.5, y: 209.2, lon: -17.45, lat: 14.69, yield: 2000, role: 'dot' },
      { city: 'Kinshasa', country: 'DR Congo', x: 542.4, y: 262.3, lon: 15.27, lat: -4.44, yield: 1700, role: 'dot' },
      { city: 'Cairo', country: 'Egypt', x: 586.8, y: 166.6, lon: 31.24, lat: 30.04, yield: 2100, role: 'dot' },
      { city: 'Mumbai', country: 'India', x: 702.3, y: 197.0, lon: 72.83, lat: 19.08, yield: 1750, role: 'dot' },
      { city: 'Singapore', country: 'Singapore', x: 788.4, y: 246.3, lon: 103.82, lat: 1.35, yield: 1600, role: 'dot' },
      { city: 'Kupang', country: 'Indonesia', x: 843.3, y: 278.3, lon: 123.6, lat: -10.18, yield: 1900, role: 'dot' },
      { city: 'Beijing', country: 'China', x: 823.4, y: 139.2, lon: 116.41, lat: 39.9, yield: 1450, role: 'dot' },
      { city: 'Tokyo', country: 'Japan', x: 888.0, y: 150.9, lon: 139.69, lat: 35.69, yield: 1250, role: 'dot' },
      { city: 'Brisbane', country: 'Australia', x: 925.1, y: 326.3, lon: 153.03, lat: -27.47, yield: 1750, role: 'dot' }
    ];

    var ns = 'http://www.w3.org/2000/svg';
    var markersG = document.getElementById('markers');
    var tooltip = document.getElementById('map-tooltip');
    if (!markersG) return;

    function yieldBand(y) {
      if (y >= 1900) return 'Very high irradiation · approx. 230–280 MWh/yr per unit';
      if (y >= 1650) return 'High irradiation · approx. 210–240 MWh/yr per unit';
      if (y >= 1450) return 'Medium irradiation · approx. 190–215 MWh/yr per unit';
      return 'Temperate · approx. 150–200 MWh/yr per unit';
    }
    function showTip(m, evt) {
      tooltip.querySelector('.t-name').textContent = m.city;
      tooltip.querySelector('.t-data').textContent = m.country;
      tooltip.querySelector('.t-yield').textContent = yieldBand(m.yield);
      tooltip.classList.add('show');
      if (evt) positionTip(evt);
    }
    function hideTip() { tooltip.classList.remove('show'); }
    function positionTip(e) {
      var wrap = document.querySelector('.map-wrap').getBoundingClientRect();
      var x = e.clientX - wrap.left;
      var y = e.clientY - wrap.top;
      // clamp inside
      x = Math.max(110, Math.min(wrap.width - 110, x));
      y = Math.max(80,  Math.min(wrap.height - 20,  y));
      tooltip.style.left = x + 'px';
      tooltip.style.top  = y + 'px';
    }

    solarYieldData.forEach(function(m, idx) {
      var g = document.createElementNS(ns, 'g');
      g.setAttribute('transform', 'translate(' + m.x + ', ' + m.y + ')');
      g.style.cursor = 'pointer';

      if (m.role === 'pin') {
        // Animated ring (pulse)
        var ring = document.createElementNS(ns, 'circle');
        ring.setAttribute('r', '4');
        ring.setAttribute('fill', 'none');
        ring.setAttribute('stroke', '#F2C63D');
        ring.setAttribute('stroke-width', '1');
        var aR = document.createElementNS(ns, 'animate');
        aR.setAttribute('attributeName', 'r');
        aR.setAttribute('from', '4'); aR.setAttribute('to', '16');
        aR.setAttribute('dur', '2.6s');
        aR.setAttribute('begin', (idx * 0.25) + 's');
        aR.setAttribute('repeatCount', 'indefinite');
        ring.appendChild(aR);
        var aO = document.createElementNS(ns, 'animate');
        aO.setAttribute('attributeName', 'opacity');
        aO.setAttribute('from', '0.7'); aO.setAttribute('to', '0');
        aO.setAttribute('dur', '2.6s');
        aO.setAttribute('begin', (idx * 0.25) + 's');
        aO.setAttribute('repeatCount', 'indefinite');
        ring.appendChild(aO);

        var halo = document.createElementNS(ns, 'circle');
        halo.setAttribute('r', '8');
        halo.setAttribute('fill', 'rgba(242,198,61,0.30)');

        var dot = document.createElementNS(ns, 'circle');
        dot.setAttribute('r', '3.2');
        dot.setAttribute('fill', '#F2C63D');

        var lbl = document.createElementNS(ns, 'text');
        lbl.setAttribute('y', m.y > 250 ? '20' : '-12');
        lbl.setAttribute('text-anchor', 'middle');
        lbl.setAttribute('fill', '#F2C63D');
        lbl.setAttribute('font-family', 'Inter');
        lbl.setAttribute('font-size', '13');
        lbl.setAttribute('font-weight', '800');
        lbl.setAttribute('letter-spacing', '-0.5');
        lbl.textContent = m.yield.toLocaleString();

        var sub = document.createElementNS(ns, 'text');
        sub.setAttribute('y', m.y > 250 ? '30' : '-22');
        sub.setAttribute('text-anchor', 'middle');
        sub.setAttribute('fill', 'rgba(255,255,255,0.60)');
        sub.setAttribute('font-family', 'Inter');
        sub.setAttribute('font-size', '7.5');
        sub.setAttribute('font-weight', '500');
        sub.setAttribute('letter-spacing', '1.2');
        sub.textContent = m.city.toUpperCase();

        g.appendChild(ring);
        g.appendChild(halo);
        g.appendChild(dot);
        g.appendChild(lbl);
        g.appendChild(sub);
      } else {
        // hover-only dot
        var hdot = document.createElementNS(ns, 'circle');
        hdot.setAttribute('r', '2.5');
        hdot.setAttribute('fill', '#F2C63D');
        hdot.setAttribute('opacity', '0.55');
        hdot.setAttribute('class', 'hover-dot');
        var aP = document.createElementNS(ns, 'animate');
        aP.setAttribute('attributeName', 'opacity');
        aP.setAttribute('values', '0.35;0.75;0.35');
        aP.setAttribute('dur', '3.2s');
        aP.setAttribute('begin', (idx * 0.4) + 's');
        aP.setAttribute('repeatCount', 'indefinite');
        hdot.appendChild(aP);
        g.appendChild(hdot);
      }

      // hit target (transparent, bigger for easier hover)
      var hit = document.createElementNS(ns, 'circle');
      hit.setAttribute('r', '14');
      hit.setAttribute('fill', 'transparent');
      g.appendChild(hit);

      g.addEventListener('mouseenter', function(e) { showTip(m, e); });
      g.addEventListener('mousemove', positionTip);
      g.addEventListener('mouseleave', hideTip);
      g.addEventListener('click', function(e) { showTip(m, e); });

      markersG.appendChild(g);
    });
  })();

})();
