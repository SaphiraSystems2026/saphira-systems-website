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
     Four nodes (Saphira Core, external battery, diesel genset, site load) and a
     24-hour clock. A small dispatch model decides, per quarter hour, which
     source carries the load:
       1. Saphira Core supplies the load directly while the sun is up.
       2. Surplus charges the battery; the battery discharges into a deficit.
       3. The genset covers only what sun and battery cannot.
     All values are relative and unitless. The visual shows behaviour only —
     no percentages, energy or fuel figures are rendered anywhere. */
  (function() {
    var root = document.querySelector('[data-hy]');
    if (!root) return;
    var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var STEPS = 96, DT = 0.25, EPS = 0.025;

    function bump(h, c, s) { var d = (h - c) / s; return Math.exp(-0.5 * d * d); }
    function ramp(h, a, b) { return Math.max(0, Math.min(1, (h - a) / (b - a))); }
    function sun(h) { return h <= 6 || h >= 18 ? 0 : Math.pow(Math.sin(Math.PI * (h - 6) / 12), 1.3); }

    var PRESETS = {
      drill: {
        desc: 'Constant load day and night. Saphira Core covers part of the day, the battery takes the early evening, the genset runs at night and supports peaks.',
        load: function(h) { return 0.62 + 0.12 * bump(h, 6.5, 0.6) + 0.12 * bump(h, 18.5, 0.6); },
        cloud: function() { return 1; },
        cap: 1.6, rate: 0.55,
        loadText: function(h) { return (bump(h, 6.5, 0.6) > 0.4 || bump(h, 18.5, 0.6) > 0.4) ? 'Shift change. Demand peaks.' : 'Constant demand, day and night.'; }
      },
      relief: {
        desc: 'Moderate daytime load, evening peak for lighting and cooking. Saphira Core charges the battery by day; the battery carries the evening and much of the night. The genset is backup.',
        load: function(h) { return 0.14 + 0.16 * ramp(h, 6.5, 8) * (1 - ramp(h, 21.5, 23)) + 0.27 * bump(h, 19.5, 1.1); },
        cloud: function() { return 1; },
        cap: 2.7, rate: 0.6,
        loadText: function(h) { return h >= 17.5 && h < 22 ? 'Evening peak: lighting and cooking.' : (h >= 7 && h < 17.5 ? 'Moderate daytime demand.' : 'Low night demand.'); }
      },
      pump: {
        desc: 'Pumps run in daylight only. Saphira Core drives them directly, the battery smooths passing clouds, the genset stays on standby.',
        load: function(h) { return 0.04 + 0.58 * ramp(h, 8, 8.5) * (1 - ramp(h, 15.5, 16)); },
        cloud: function(h) { return 1 - 0.62 * bump(h, 10.6, 0.22) - 0.70 * bump(h, 13.9, 0.26); },
        cap: 1.0, rate: 0.7,
        loadText: function(h) { return h >= 8.25 && h < 15.75 ? 'Pumps running.' : 'Pumps off. Controls on standby.'; }
      }
    };

    // Dispatch simulation → arrays of length STEPS (+ wrap sample)
    function simulate(p) {
      var soc = 0, out = null;
      for (var day = 0; day < 3; day++) {
        out = { load: [], pv: [], chg: [], dis: [], gen: [], soc: [], cloud: [] };
        for (var i = 0; i < STEPS; i++) {
          var h = i * DT, load = p.load(h), cl = p.cloud(h), pv = sun(h) * cl;
          var direct = Math.min(pv, load), surplus = pv - direct, deficit = load - direct;
          var chg = Math.min(surplus, p.rate, (p.cap - soc) / DT);
          var dis = Math.min(deficit, p.rate, soc / DT);
          var gen = deficit - dis;
          soc += (chg - dis) * DT;
          out.load.push(load); out.pv.push(direct); out.chg.push(chg); out.dis.push(dis);
          out.gen.push(gen < 1e-4 ? 0 : gen); out.soc.push(soc / p.cap); out.cloud.push(cl);
        }
      }
      var max = 0;
      for (var j = 0; j < STEPS; j++) max = Math.max(max, out.load[j], out.pv[j] + out.chg[j]);
      out.max = max * 1.08;
      return out;
    }
    var sims = {};
    Object.keys(PRESETS).forEach(function(k) { sims[k] = simulate(PRESETS[k]); });

    // ── Elements ──
    function q(sel) { return root.querySelector(sel); }
    function qa(sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); }
    var chips = qa('.hy-chip'), playBtn = q('[data-hy-play]'), playLabel = q('[data-hy-play-label]');
    var timeEl = q('[data-hy-time]'), dnEl = q('[data-hy-daynight]'), descEl = q('[data-hy-desc]');
    var sayEl = q('[data-hy-say]'), range = q('[data-hy-range]'), head = q('[data-hy-playhead]'), sunDot = q('[data-hy-sun]');
    var nodes = {}, lanes = {};
    ['core', 'batt', 'gen', 'load'].forEach(function(k) {
      var n = q('[data-node="' + k + '"]');
      nodes[k] = { el: n, status: n.querySelector('[data-status]'), meter: n.querySelector('[data-meter]') };
      lanes[k] = q('[data-lane="' + k + '"]');
    });
    var busSegs = qa('.hy-bus');
    var mix = { core: q('[data-mix="core"]'), batt: q('[data-mix="batt"]'), gen: q('[data-mix="gen"]') };
    var cells = qa('.hy-cells i');
    var paths = { gen: q('[data-area="gen"]'), batt: q('[data-area="batt"]'), core: q('[data-area="core"]'), chg: q('[data-area="chg"]'), load: q('[data-area="load"]') };

    var preset = 'drill', sim = sims[preset];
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
      var z = [], a = [], b = [], c = [], e = [], i;
      for (i = 0; i < STEPS; i++) {
        z.push(0); a.push(sim.gen[i]); b.push(a[i] + sim.dis[i]); c.push(b[i] + sim.pv[i]); e.push(c[i] + sim.chg[i]);
      }
      paths.gen.setAttribute('d', areaPath(z, a));
      paths.batt.setAttribute('d', areaPath(a, b));
      paths.core.setAttribute('d', areaPath(b, c));
      paths.chg.setAttribute('d', areaPath(c, e));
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
    function setLane(el, lvl, kind) {
      setAttr(el, 'data-level', lvl);
      setAttr(el, 'data-kind', kind || '');
    }

    function render() {
      var p = PRESETS[preset], tt = t % 24;
      var load = at(sim.load, tt), pv = at(sim.pv, tt), chg = at(sim.chg, tt), dis = at(sim.dis, tt),
          gen = at(sim.gen, tt), soc = at(sim.soc, tt), cloud = at(sim.cloud, tt);
      var e = EPS * sim.max;
      var sunUp = sun(tt) > 0.01, pvOn = pv + chg > e, chgOn = chg > e, disOn = dis > e, genOn = gen > e;
      var covers = pv >= load - e;

      setText(timeEl, fmt(tt));
      setText(dnEl, sunUp ? 'Daylight' : 'Night');
      setAttr(root, 'data-sun', sunUp ? 'day' : 'night');
      var pct = (t / 24 * 100).toFixed(2) + '%';
      head.style.left = pct; sunDot.style.left = pct;

      // Saphira Core
      var coreS = !sunUp ? 'No sun. Field idle.'
        : cloud < 0.8 ? 'Cloud passing. Output reduced.'
        : !pvOn ? 'Sun low. Output starting.'
        : covers && chgOn ? 'Carrying the load. Surplus goes to the battery.'
        : covers ? 'Carrying the load.'
        : 'Supplying part of the load.';
      setText(nodes.core.status, coreS);
      setAttr(nodes.core.el, 'data-state', pvOn ? 'on' : 'off');
      nodes.core.meter.style.transform = 'scaleX(' + Math.min(1, (pv + chg) / sim.max).toFixed(3) + ')';
      setLane(lanes.core, level(pv + chg), 'supply');

      // Battery
      var battS = chgOn ? 'Charging from solar surplus.'
        : disOn ? (sunUp && cloud < 0.8 ? 'Discharging. Filling the cloud dip.' : sunUp ? 'Discharging. Filling the gap.' : 'Discharging. Carrying the load.')
        : soc > 0.95 ? 'Full. Holding charge.'
        : soc < 0.05 ? 'At reserve level. Waiting for sun.'
        : 'Idle. Holding charge.';
      setText(nodes.batt.status, battS);
      setAttr(nodes.batt.el, 'data-state', chgOn ? 'charge' : disOn ? 'on' : 'off');
      var lit = soc > 0.01 ? Math.max(1, Math.round(soc * cells.length)) : 0;
      cells.forEach(function(c, i) { c.classList.toggle('on', i < lit); });
      setLane(lanes.batt, chgOn ? level(chg) : level(dis), chgOn ? 'charge' : 'supply');

      // Genset
      var genS = genOn ? (pvOn || disOn ? 'Running. Covering the remainder.' : 'Running. Carrying the load.')
        : 'Off. On standby.';
      setText(nodes.gen.status, genS);
      setAttr(nodes.gen.el, 'data-state', genOn ? 'on' : 'off');
      nodes.gen.meter.style.transform = 'scaleX(' + Math.min(1, gen / sim.max).toFixed(3) + ')';
      setLane(lanes.gen, level(gen), 'supply');

      // Load
      setText(nodes.load.status, p.loadText(tt));
      nodes.load.meter.style.transform = 'scaleX(' + Math.min(1, load / sim.max).toFixed(3) + ')';
      setLane(lanes.load, level(load), 'supply');
      var tot = Math.max(1e-6, pv + dis + gen);
      mix.core.style.flexGrow = (pv / tot).toFixed(3);
      mix.batt.style.flexGrow = (dis / tot).toFixed(3);
      mix.gen.style.flexGrow = (gen / tot).toFixed(3);

      // Bus segments: [core↔batt] [batt↔genset] [genset↔load on narrow layout] [to load]
      setAttr(busSegs[0], 'data-on', pvOn ? 1 : 0);
      setAttr(busSegs[1], 'data-on', 1);
      setAttr(busSegs[2], 'data-on', genOn ? 1 : 0);
      if (busSegs[3]) setAttr(busSegs[3], 'data-on', 1);

      // Narration
      var say;
      if (!pvOn) {
        say = (sunUp ? 'Sun low. ' : 'No sun. ') + (disOn && genOn ? 'Battery and genset share the load.'
          : disOn ? 'The battery carries the load. Genset off.'
          : 'Battery at reserve. The genset carries the load.');
      } else if (covers) {
        say = chgOn ? 'Saphira Core carries the load and charges the battery. Genset off.'
          : soc > 0.95 ? 'Saphira Core carries the load. Battery full. Genset off.'
          : 'Saphira Core carries the load. Genset off.';
      } else {
        var lead = cloud < 0.8 ? 'Cloud passing. ' : '';
        say = lead + (disOn && genOn ? 'Saphira Core, battery and genset share the load.'
          : disOn ? 'Saphira Core and the battery share the load. Genset off.'
          : 'Saphira Core and the genset share the load.');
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
      chips.forEach(function(c) { setAttr(c, 'aria-pressed', c.getAttribute('data-preset') === k); });
      setText(descEl, PRESETS[k].desc);
      drawChart(); render();
    }
    chips.forEach(function(c) {
      c.addEventListener('click', function() { setPreset(c.getAttribute('data-preset')); });
    });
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
      { city: 'Riyadh', country: 'Saudi Arabia', x: 629.8, y: 181.6, lon: 46.72, lat: 24.63, yield: 2150, role: 'pin' },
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

    function showTip(m, evt) {
      tooltip.querySelector('.t-name').textContent = m.city;
      tooltip.querySelector('.t-data').textContent = m.country;
      tooltip.querySelector('.t-yield').textContent = m.yield.toLocaleString() + ' kWh/kWp/yr';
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
