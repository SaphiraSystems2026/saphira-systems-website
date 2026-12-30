/* Saphira Systems — deployment canvas (#deploy-canvas).
   Single source for the home page and any sub-page that carries the canvas
   (assets/site.js loads this file on demand).

   Sequence: first setup (transport, ground preparation, rail alignment), the
   field extending out of the container gable by gable, then the daily
   operations loop: the field retracts and extends again, triggered in turn by
   the wind sensor, a schedule and the weather forecast.

   Hooks on the canvas element:
     data-autoplay  play on a timer at every width (without it, wide screens
                    scroll-scrub the setup and narrow screens play on a timer)
     data-labels    JSON array overriding the readout captions, by index:
                    0 transport, 1 ground prep, 2 rail alignment, 3 extending,
                    4 extended; then four per retraction trigger (announce,
                    retracting, secured, extending): 5-8 wind sensor,
                    9-12 schedule, 13-16 weather forecast
   Step buttons (.deploy-step[data-step]) and .deploy-progress-fill are driven
   as before. With prefers-reduced-motion a static frame is drawn instead. */
(function() {
  'use strict';
  var canvas = document.getElementById('deploy-canvas');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');
  var stage = canvas.parentNode;
  var W = 0, H = 0, dpr = 1, narrow = false, S;

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var isAuto = canvas.hasAttribute('data-autoplay');
  var mobileMQ = isAuto ? { matches: true } : window.matchMedia('(max-width: 900px)');
  var scrollTrack = document.querySelector('.deploy-scroll');
  var progressFill = document.querySelector('.deploy-progress-fill');
  var stepBtns = Array.prototype.slice.call(document.querySelectorAll('.deploy-step'));
  var maxStep = 4;

  // ── Captions ──
  var LABELS = [
    'Transport · 20 ft HC container on road',
    'Ground preparation · supports and levelling',
    'Rail alignment · laser-guided',
    'Extending',
    'Field extended · 134 kWp nominal',
    // wind sensor
    'Wind rising · sensor monitoring',
    'Wind threshold reached — retracting',
    'Field secured',
    'Wind below threshold — extending',
    // schedule
    'Scheduled retraction — 20:00',
    'Scheduled retraction — retracting',
    'Field secured overnight',
    'Scheduled extension — 06:00',
    // weather forecast
    'Forecast: snow expected',
    'Forecast: snow — retracting',
    'Field secured',
    'Forecast clear — extending'
  ];
  var AUTO = 'Automatic · about 25 min in real time';
  var SUBS = [
    'One-time · about 8 h with a crew of four',
    'One-time · no concrete foundation',
    'One-time · rails on strip supports',
    'Time-lapse · about 25 min in real time',
    'Retracts by wind sensor, schedule or forecast',
    'Trigger: wind sensor · live threshold',
    AUTO,
    'Trigger: wind sensor · extends once the wind allows',
    AUTO,
    'Trigger: schedule · vandalism and theft protection',
    AUTO,
    'Trigger: schedule · locked inside the container',
    AUTO,
    'Trigger: weather forecast · storm or snow',
    AUTO,
    'Trigger: weather forecast · no snow load on the field',
    AUTO
  ];
  try {
    var custom = JSON.parse(canvas.getAttribute('data-labels') || 'null');
    if (custom && custom.length) {
      for (var ci = 0; ci < custom.length && ci < LABELS.length; ci++) {
        if (typeof custom[ci] === 'string' && custom[ci]) LABELS[ci] = custom[ci];
      }
    }
  } catch (e) { /* malformed data-labels: keep defaults */ }
  var SEGMENTS = 100;   // 200 modules, two per segment

  // ── Readout (Saphi-style status line, overlaid on the stage) ──
  var readout = document.createElement('div');
  readout.className = 'deploy-readout';
  readout.setAttribute('aria-hidden', 'true');
  readout.innerHTML =
    '<svg class="dr-mark" viewBox="5 7 102 28" aria-hidden="true">' +
      '<polyline points="7.4,32.3 11.7,10.1 17.2,32.3 39.4,26.2 61.5,32.3 67.5,30.7"/>' +
      '<polyline class="dr-mark-accent" points="67.5,30.7 83.4,26.2"/>' +
      '<polyline points="83.4,26.2 105.5,32.3"/>' +
    '</svg>' +
    '<div class="dr-body"><div class="dr-line"><span class="dr-tag"></span><span class="dr-text"></span><span class="dr-count"></span></div>' +
    '<div class="dr-sub"></div></div>';
  if (stage) stage.appendChild(readout);
  var drText = readout.querySelector('.dr-text');
  var drCount = readout.querySelector('.dr-count');
  var drSub = readout.querySelector('.dr-sub');
  var drTag = readout.querySelector('.dr-tag');
  var phaseEls = Array.prototype.slice.call(document.querySelectorAll('.deploy-phase'));
  var lastText = null, lastCount = null, lastSub = null, lastState = null, lastTag = null;
  function setReadout(idx, count, state, tag) {
    var t = LABELS[idx] || '', s = SUBS[idx] || '';
    var c = count == null ? '' : ' · ' + Math.round(count / SEGMENTS * 100) + ' %';
    if (t !== lastText) { drText.textContent = t; lastText = t; }
    if (c !== lastCount) { drCount.textContent = c; lastCount = c; }
    if (s !== lastSub) { drSub.textContent = s; lastSub = s; }
    if (state !== lastState) { readout.setAttribute('data-state', state); lastState = state; }
    if (tag !== lastTag) {
      lastTag = tag;
      drTag.textContent = tag;
      readout.setAttribute('data-phase', tag.toLowerCase());
      phaseEls.forEach(function(el) {
        el.classList.toggle('is-current', el.classList.contains(tag === 'Setup' ? 'phase-1' : 'phase-2'));
      });
    }
  }
  if (!canvas.hasAttribute('aria-label')) {
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Animation: the container is set down, the solar field extends out of it on rails, then retracts and extends again in daily operation, triggered by the wind sensor, a schedule or the weather forecast.');
  }

  // ── Sizing ──
  function resize() {
    var cw = canvas.clientWidth, ch = canvas.clientHeight;
    if (!cw || !ch) return;
    var ratio = Math.min(window.devicePixelRatio || 1, 2);
    narrow = cw < 600;
    // dpr is the scene's pixel unit: device pixels, scaled down on small stages
    // so posts, feet and line weights stay in proportion to the field.
    dpr = ratio * Math.max(0.5, Math.min(1, cw / 900));
    var nw = Math.round(cw * ratio), nh = Math.round(ch * ratio);
    if (nw === W && nh === H) return;
    W = canvas.width = nw;
    H = canvas.height = nh;
    S = makeScene();
    if (!running) drawFrame();
  }

  // ── Scroll-scrub mapping (used only without data-autoplay on wide screens) ──
  var SPAN_LEAD = 0.05, SPAN_TAIL = 0.10, SPAN_WIDTH = 1 - SPAN_LEAD - SPAN_TAIL;
  var STEP_BOUNDS = [0, 1, 2, 3, 6], STEP_BOUNDS_TOTAL = 6;   // extension gets three times the scroll distance
  function progressToStep(p) {
    var sp = Math.max(0, Math.min(1, (p - SPAN_LEAD) / SPAN_WIDTH));
    var x = sp * STEP_BOUNDS_TOTAL;
    for (var i = 0; i < STEP_BOUNDS.length - 1; i++) {
      if (x <= STEP_BOUNDS[i + 1]) return i + (x - STEP_BOUNDS[i]) / (STEP_BOUNDS[i + 1] - STEP_BOUNDS[i]);
    }
    return maxStep;
  }
  function stepToProgress(s) {
    var lower = Math.max(0, Math.min(STEP_BOUNDS.length - 2, Math.floor(s)));
    var frac = Math.max(0, Math.min(1, s - lower));
    var x = STEP_BOUNDS[lower] + frac * (STEP_BOUNDS[lower + 1] - STEP_BOUNDS[lower]);
    return SPAN_LEAD + (x / STEP_BOUNDS_TOTAL) * SPAN_WIDTH;
  }
  var scrubStep = 0;
  // Timer mode unless a tall scroll track exists to scrub against.
  var timerMode = true;
  function updateFromScroll() {
    var maxScroll = scrollTrack ? scrollTrack.offsetHeight - window.innerHeight : 0;
    timerMode = mobileMQ.matches || maxScroll < 200;
    if (timerMode) return;
    var rect = scrollTrack.getBoundingClientRect();
    var p = maxScroll > 0 ? -rect.top / maxScroll : 0;
    scrubStep = progressToStep(Math.max(0, Math.min(1, p)));
    if (!running) drawFrame();
  }

  var lastActive = -1, lastFill = '';
  function setActiveStep(idx) {
    var i = Math.max(0, Math.min(maxStep, Math.floor(idx + 0.001)));
    if (i !== lastActive) {
      lastActive = i;
      stepBtns.forEach(function(b) { b.classList.toggle('active', parseInt(b.dataset.step, 10) === i); });
    }
    if (progressFill) {
      var w = ((Math.max(0, Math.min(maxStep, idx)) / maxStep) * 100).toFixed(1) + '%';
      if (w !== lastFill) { progressFill.style.width = w; lastFill = w; }
    }
  }

  // ── Timeline ──
  // Setup plays once (steps 0→4), then the wind cycle loops.
  var SETUP_A = 5600, SETUP_B = 5200, SETUP_MS = SETUP_A + SETUP_B;
  var CY_OP = 2800, CY_GUST = 1700, CY_RETRACT = 3400, CY_SECURED = 2600, CY_EXTEND = 3800;
  var CYCLE_MS = CY_OP + CY_GUST + CY_RETRACT + CY_SECURED + CY_EXTEND;
  var HOLD_MS = 3500;
  var tl = 0;          // timeline position in ms (timer mode)
  var cycTl = 0;       // wind-cycle clock in scrub mode
  var hold = 0;        // ms left to hold after a step button was pressed
  var clock = 0;       // free-running ms, drives wind streaks and the sensor
  var spin = 0;        // anemometer angle

  function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function setupStep(t) {
    if (t <= SETUP_A) return 3 * (t / SETUP_A);
    return 3 + ease(Math.min(1, (t - SETUP_A) / SETUP_B));
  }
  function stepToTl(s) { return s >= 4 ? SETUP_MS : s >= 3 ? SETUP_A : (s / 3) * SETUP_A; }
  // Operations loop. Each pass uses the next retraction trigger:
  //   0 wind sensor, 1 schedule (evening), 2 weather forecast (snow).
  // → { ext: field extension 0..1, door: 0..1, stage: 0 operating / 1 announce /
  //     2 retracting / 3 secured / 4 extending, trig, fx: effect strength 0..1 }
  function cycleState(ct) {
    var trig = Math.floor(ct / CYCLE_MS) % 3, t = ct % CYCLE_MS;
    function st(stage, ext, door, fx) {
      return { ext: ext, door: door, stage: stage, trig: trig, fx: fx,
               wind: trig === 0 ? fx : 0, dusk: trig === 1 ? fx : 0, snow: trig === 2 ? fx : 0,
               phase: stage === 0 ? 4 : 5 + trig * 4 + (stage - 1) };
    }
    if (t < CY_OP) return st(0, 1, 1, 0);
    t -= CY_OP;
    if (t < CY_GUST) return st(1, 1, 1, ease(t / CY_GUST) * (trig === 2 ? 0.35 : 1));
    t -= CY_GUST;
    if (t < CY_RETRACT) { var r = t / CY_RETRACT; return st(2, 1 - ease(r), 1, trig === 2 ? 0.35 + 0.65 * r : 1); }
    t -= CY_RETRACT;
    if (t < CY_SECURED) {
      var f = t / CY_SECURED;
      var door = f < 0.22 ? 1 - f / 0.22 : f > 0.80 ? (f - 0.80) / 0.20 : 0;
      return st(3, 0, door, 1 - 0.85 * ease(Math.max(0, (f - 0.45) / 0.55)));
    }
    t -= CY_SECURED;
    var g = t / CY_EXTEND;
    return st(4, ease(g), 1, 0.15 * (1 - Math.min(1, g * 3)));
  }

  stepBtns.forEach(function(btn) {
    btn.addEventListener('click', function() {
      var s = parseInt(btn.dataset.step, 10);
      if (timerMode) {
        // Jump to the chosen step, hold it briefly, then carry on from there.
        tl = stepToTl(s);
        hold = HOLD_MS;
        if (!running) drawFrame();
        return;
      }
      var maxScroll = scrollTrack.offsetHeight - window.innerHeight;
      var trackTop = scrollTrack.getBoundingClientRect().top + window.pageYOffset;
      window.scrollTo({ top: trackTop + stepToProgress(s) * maxScroll, behavior: 'smooth' });
    });
  });

  // ── 3D isometric deployment scene (ported from deploy_3d.html) ──
  var C_W = 0.96, C_LEN = 0.85, C_H = 1.40;   // 20ft HC 20'x8'x9'6" → length(2*C_W):width(C_LEN):height ≈ 2.5:1:1.19
  var ARR_W = 0.68;   // field half-width: four modules across, narrower than the container's side opening (C_W)

  function makeScene() {
    var k = Math.min(1, H / (W * (9/40)));   // only shrink on extremely flat stages; scene tuned to fill the wide homepage stage
    var O = { x: 0.120*W, y: 0.400*H }, step = 0.0450*W*k;   // container further left, longer array fills the width
    var EX = { x: 0.900*step, y: 0.140*step };               // flatter depth tilt (less "downhill")
    var EWx = 0.86, EWy = -0.52, EWl = Math.hypot(EWx, EWy), EWu = { x: EWx/EWl, y: EWy/EWl };
    var halfW = 0.0450*W*k, HT0 = 0.0296*W*k, N = 12, growth = 0.06, sizeGrowth = 0.35, DEP0 = 0.46;   // HT0 W-based so container/tent height stays proportional at any stage aspect
    function EX_len(a){ return a + 0.5*growth*a*a; }
    function rowScale(a){ return 1 + sizeGrowth*Math.max(0,a)/N; }
    function P(a,b,h){ var sc=rowScale(a),ua=EX_len(a),x=O.x+EX.x*ua,y=O.y+EX.y*ua,w=halfW*sc;
      x+=EWu.x*(b*w); y+=EWu.y*(b*w); y+=-(h*HT0*sc); return {x:x,y:y}; }
    return { O:O,EX:EX,EWu:EWu,halfW:halfW,HT0:HT0,N:N,DEP0:DEP0,rowScale:rowScale,EX_len:EX_len,P:P, k:k };
  }

  function poly(p){ ctx.beginPath(); ctx.moveTo(p[0].x,p[0].y); for(var i=1;i<p.length;i++) ctx.lineTo(p[i].x,p[i].y); ctx.closePath(); }
  function line(a,b){ ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.stroke(); }
  function lerpP(p,q,f){ return {x:p.x+(q.x-p.x)*f, y:p.y+(q.y-p.y)*f}; }
  function clamp01(v){ return Math.max(0,Math.min(1,v)); }
  function ellipse(cx,cy,rx,ry){ var pts=[]; for(var i=0;i<14;i++){ var an=i/14*Math.PI*2; pts.push({x:cx+Math.cos(an)*rx,y:cy+Math.sin(an)*ry}); } poly(pts); }

  function drawSun(){
    var sx=W*0.84, sy=H*0.17;
    var g=ctx.createRadialGradient(sx,sy,0,sx,sy,H*0.62);   // contained ambient glow
    g.addColorStop(0,'rgba(242,198,61,0.13)'); g.addColorStop(0.4,'rgba(242,198,61,0.04)'); g.addColorStop(1,'rgba(242,198,61,0)');
    ctx.fillStyle=g; ctx.fillRect(0,0,W,H);
    var c=ctx.createRadialGradient(sx,sy,0,sx,sy,H*0.085);  // smaller, crisper disc
    c.addColorStop(0,'rgba(247,247,245,0.9)'); c.addColorStop(0.55,'rgba(242,198,61,0.55)'); c.addColorStop(1,'rgba(242,198,61,0)');
    ctx.fillStyle=c; ctx.beginPath(); ctx.arc(sx,sy,H*0.085,0,Math.PI*2); ctx.fill();
  }
  function drawGroundGrid(){
    ctx.strokeStyle='rgba(255,255,255,0.05)'; ctx.lineWidth=1*dpr;
    for(var a=-1;a<=S.N+1;a++) line(S.P(a,-1.3,0), S.P(a,1.3,0));
    for(var bi=-3;bi<=3;bi++){ var b=bi/2.3; line(S.P(-1,b,0), S.P(S.N+1,b,0)); }
  }
  function drawGround(){ drawSun(); drawGroundGrid(); }

  function drawFoundations(alpha){
    if(alpha<=0.01) return; ctx.save(); ctx.globalAlpha=alpha;
    var aF=-0.32, aB=aF-C_LEN, bh=12*dpr, dd=0.085, hw=0.085;
    function blk(a,b){
      var g00=S.P(a-dd,b-hw,0), g10=S.P(a+dd,b-hw,0), g11=S.P(a+dd,b+hw,0), g01=S.P(a-dd,b+hw,0);
      function up(p){ return {x:p.x,y:p.y-bh}; }
      ctx.strokeStyle='rgba(0,0,0,0.4)'; ctx.lineWidth=0.6*dpr;
      ctx.fillStyle='#5d5d56'; poly([g00,g10,up(g10),up(g00)]); ctx.fill(); ctx.stroke();
      ctx.fillStyle='#51514b'; poly([g10,g11,up(g11),up(g10)]); ctx.fill(); ctx.stroke();
      ctx.fillStyle='#92928a'; poly([up(g00),up(g10),up(g11),up(g01)]); ctx.fill(); ctx.stroke();
      ctx.strokeStyle='rgba(0,0,0,0.18)'; ctx.lineWidth=0.5*dpr;
      line(lerpP(up(g00),up(g11),0.5), lerpP(up(g10),up(g01),0.5));
    }
    [[aF,-1],[aF,1],[aB,-1]].forEach(function(c){ blk(c[0], c[1]*C_W); });
    ctx.restore();
  }
  function drawContainerLegs(liftPx, grow){
    grow = clamp01(grow); if(grow<=0.01) return;
    var aF=-0.32, aB=aF-C_LEN;
    [[aF,1],[aF,-1],[aB,-1]].forEach(function(c){
      var g=S.P(c[0], c[1]*C_W, 0);
      var topY=g.y - liftPx*grow;
      ctx.strokeStyle='#F2C63D'; ctx.lineWidth=1.7*dpr; ctx.lineCap='round';
      ctx.beginPath(); ctx.moveTo(g.x, g.y-9*dpr); ctx.lineTo(g.x, topY); ctx.stroke(); ctx.lineCap='butt';
    });
  }
  function drawCraneHook(tc, alpha){
    ctx.save(); ctx.globalAlpha=alpha;
    var hookY=tc.y-11*dpr;
    ctx.strokeStyle='rgba(242,198,61,0.6)'; ctx.lineWidth=1.3*dpr;
    ctx.beginPath(); ctx.moveTo(tc.x,0); ctx.lineTo(tc.x,hookY); ctx.stroke();
    ctx.fillStyle='#2b2f39'; ctx.strokeStyle='#F2C63D'; ctx.lineWidth=1*dpr;
    ctx.fillRect(tc.x-5*dpr,hookY-7*dpr,10*dpr,9*dpr); ctx.strokeRect(tc.x-5*dpr,hookY-7*dpr,10*dpr,9*dpr);
    ctx.strokeStyle='rgba(242,198,61,0.5)'; ctx.lineWidth=0.8*dpr;
    ctx.beginPath(); ctx.moveTo(tc.x,hookY+2*dpr); ctx.lineTo(tc.x-16*dpr,tc.y+4*dpr); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(tc.x,hookY+2*dpr); ctx.lineTo(tc.x+16*dpr,tc.y+4*dpr); ctx.stroke();
    ctx.restore();
  }
  function drawContainer(aShift, liftPx, doorOpen){
    doorOpen = doorOpen || 0;
    var aF=-0.32+aShift, aB=aF-C_LEN, bW=C_W, hT=C_H;
    function C(a,b,h){ var p=S.P(a,b*bW,h*hT); return {x:p.x,y:p.y-liftPx}; }
    function D(a,B,h){ var p=S.P(a,B,h*hT); return {x:p.x,y:p.y-liftPx}; }
    var bfl=C(aF,-1,0),bfr=C(aF,1,0),bbl=C(aB,-1,0),bbr=C(aB,1,0);
    var tfl=C(aF,-1,1),tfr=C(aF,1,1),tbl=C(aB,-1,1),tbr=C(aB,1,1);
    ctx.save(); ctx.globalAlpha=0.4; ctx.fillStyle='rgba(0,0,0,0.4)';
    poly([S.P(aB,-bW,0),S.P(aB,bW,0),S.P(aF,bW,0),S.P(aF,-bW,0)]); ctx.fill(); ctx.restore();
    ctx.lineWidth=1*dpr;
    ctx.fillStyle='#2b2f39'; ctx.strokeStyle='#F2C63D'; poly([tbl,tbr,tfr,tfl]); ctx.fill(); ctx.stroke();
    ctx.fillStyle='#20242c'; poly([bfl,bbl,tbl,tfl]); ctx.fill(); ctx.stroke();
    ctx.strokeStyle='rgba(255,255,255,0.07)'; ctx.lineWidth=0.6*dpr;
    for(var k=1;k<5;k++){ var f=k/5; line(lerpP(bfl,bbl,f), lerpP(tfl,tbl,f)); }
    var topC=lerpP(lerpP(tfl,tbl,0.5), lerpP(tfr,tbr,0.5), 0.5);
    var topAng=Math.atan2(lerpP(tfr,tbr,0.5).y-lerpP(tfl,tbl,0.5).y, lerpP(tfr,tbr,0.5).x-lerpP(tfl,tbl,0.5).x);
    ctx.save(); ctx.translate(topC.x, topC.y); ctx.rotate(topAng);
    ctx.fillStyle='#F2C63D'; ctx.font='700 '+(7*dpr)+'px Inter'; ctx.textAlign='center'; ctx.textBaseline='middle';
    if (!narrow) ctx.fillText('SAPHIRA  CORE', 0, 0);   // label omitted on narrow canvases (too large at small scale)
    ctx.restore();
    ctx.fillStyle='#0e1014'; poly([bfl,bfr,tfr,tfl]); ctx.fill(); ctx.strokeStyle='#F2C63D'; ctx.lineWidth=1*dpr; ctx.stroke();
    var HAP=0.58;
    function seg(p0,p1,fill){
      var b0=D(p0[0],p0[1],0),t0=D(p0[0],p0[1],1),b1=D(p1[0],p1[1],0),t1=D(p1[0],p1[1],1);
      ctx.fillStyle=fill; ctx.strokeStyle='#F2C63D'; ctx.lineWidth=0.9*dpr;
      poly([b0,b1,t1,t0]); ctx.fill(); ctx.stroke();
      ctx.strokeStyle='rgba(242,198,61,0.32)'; ctx.lineWidth=0.7*dpr;
      [0.34,0.66].forEach(function(f){ line(lerpP(b0,b1,f), lerpP(t0,t1,f)); });
      ctx.strokeStyle='rgba(255,255,255,0.10)'; ctx.lineWidth=0.5*dpr;
      line(lerpP(b0,t0,0.16), lerpP(b1,t1,0.16));
      line(lerpP(b0,t0,0.84), lerpP(b1,t1,0.84));
    }
    function leaf(sign,fillA,fillB,opt){
      opt=opt||{};
      var Lb=bW*0.40, t=doorOpen;
      var hap=(opt.hap!==undefined?opt.hap:HAP), fold=(opt.fold!==undefined?opt.fold:0.96);
      var P0=[aF, sign*bW];
      var PAc=[aF, sign*bW*0.5];
      var PAo=[aF+Lb*0.92, sign*bW + sign*hap];
      var PA=[PAc[0]+(PAo[0]-PAc[0])*t, PAc[1]+(PAo[1]-PAc[1])*t];
      var dirInb=PA[1]-P0[1], dirIna=PA[0]-P0[0];
      var PBc=[aF, 0];
      var segLen=Math.hypot(dirIna,dirInb), baseAng=Math.atan2(dirInb,dirIna);
      var foldAng=baseAng + sign*fold*1.9;
      var PBo=[PA[0]+Math.cos(foldAng)*segLen, PA[1]+Math.sin(foldAng)*segLen];
      var PB=[PBc[0]+(PBo[0]-PBc[0])*t, PBc[1]+(PBo[1]-PBc[1])*t];
      seg(P0,PA,fillA);
      seg(PA,PB,fillB);
    }
    ctx.fillStyle='#F2C63D';
    [bfl,bfr,tfl,tfr].forEach(function(p){ ctx.fillRect(p.x-1.6*dpr,p.y-1.6*dpr,3.2*dpr,3.2*dpr); });
    leaf(1, '#46505e', '#3a4450', {hap:0.45, fold:0.96});
    leaf(-1,'#414b58', '#353f4a');
  }
  function drawTruck(liftPx, alpha){
    if(alpha<=0.01) return; ctx.save(); ctx.globalAlpha=alpha;
    var aF=-0.32, aB=aF-C_LEN, bW=C_W, trH=liftPx;
    function up(p,h){ return {x:p.x,y:p.y-h}; }
    var fa1=aF+0.06, fa0=aB-0.06, fb0=-bW-0.06, fb1=bW+0.06;
    function wheel(bb,r){ var p=S.P(fa1,bb,0),cx=p.x,cy=p.y-r;
      ctx.fillStyle='#0b0d11'; ctx.strokeStyle='rgba(242,198,61,0.7)'; ctx.lineWidth=1.4*dpr;
      ellipse(cx,cy,r*0.72,r); ctx.fill(); ctx.stroke();
      ctx.strokeStyle='rgba(242,198,61,0.5)'; ctx.lineWidth=1.0*dpr; ellipse(cx,cy,r*0.40,r*0.56); ctx.stroke();
      ctx.fillStyle='#F2C63D'; ellipse(cx,cy,r*0.12,r*0.18); ctx.fill(); }
    var R=8.5*dpr;
    var FL=S.P(fa1,fb0,0),FR=S.P(fa1,fb1,0),BL=S.P(fa0,fb0,0),BR=S.P(fa0,fb1,0);
    ctx.fillStyle='#1a1e25'; ctx.strokeStyle='rgba(242,198,61,0.5)'; ctx.lineWidth=0.9*dpr;
    poly([up(FL,trH),up(FR,trH),up(BR,trH),up(BL,trH)]); ctx.fill(); ctx.stroke();
    ctx.fillStyle='#0f1116';
    poly([up(FL,trH),up(FR,trH),up(FR,trH*0.45),up(FL,trH*0.45)]); ctx.fill(); ctx.stroke();
    [bW-0.2,bW-0.72,bW-1.24].forEach(function(bb){ wheel(bb,R); });
    var gap=0.6, bCabBk=-bW-gap, bCabFr=bCabBk-0.78, bHoodFr=bCabFr-0.50;
    var cabH=1.88*S.HT0, hoodH=0.92*S.HT0, deckH=0.36*S.HT0;   // W-based (via HT0) so the truck matches the container at any aspect
    function CC(a,b,hpx){ var p=S.P(a,b,0); return {x:p.x,y:p.y-hpx}; }
    function box(bFr,bBk,hBase,hTop,topC,leadC,sideC){
      function P(a,b,h){ return CC(a,b,h); }
      ctx.lineWidth=1.0*dpr; ctx.strokeStyle='#F2C63D';
      ctx.fillStyle=topC;  poly([P(aF,bFr,hTop),P(aB,bFr,hTop),P(aB,bBk,hTop),P(aF,bBk,hTop)]); ctx.fill(); ctx.stroke();
      ctx.fillStyle=sideC; poly([P(aF,bFr,hBase),P(aF,bBk,hBase),P(aF,bBk,hTop),P(aF,bFr,hTop)]); ctx.fill(); ctx.stroke();
      ctx.fillStyle=leadC; poly([P(aF,bFr,hBase),P(aB,bFr,hBase),P(aB,bFr,hTop),P(aF,bFr,hTop)]); ctx.fill(); ctx.stroke();
      return {lf:P(aF,bFr,hBase),lb:P(aB,bFr,hBase),tlf:P(aF,bFr,hTop),tlb:P(aB,bFr,hTop),
              nf:P(aF,bFr,hBase),nb:P(aF,bBk,hBase),tnf:P(aF,bFr,hTop),tnb:P(aF,bBk,hTop)};
    }
    box(bHoodFr,bCabBk,0,deckH,'#15181e','#101318','#0f1217');
    var cab=box(bCabFr,bCabBk,deckH,deckH+cabH,'#414b59','#333c48','#3a4350');
    var hood=box(bHoodFr,bCabFr,deckH,deckH+hoodH,'#333c48','#283039','#2e3640');
    var wsB=lerpP(cab.lf,cab.tlf,0.50), wsT=lerpP(cab.lf,cab.tlf,0.90);
    var wsB2=lerpP(cab.lb,cab.tlb,0.50), wsT2=lerpP(cab.lb,cab.tlb,0.90);
    ctx.fillStyle='rgba(180,210,248,0.30)'; poly([wsB,wsB2,wsT2,wsT]); ctx.fill();
    ctx.strokeStyle='rgba(242,198,61,0.5)'; ctx.lineWidth=0.7*dpr; poly([wsB,wsB2,wsT2,wsT]); ctx.stroke();
    ctx.strokeStyle='rgba(255,255,255,0.25)'; ctx.lineWidth=0.5*dpr; line(lerpP(wsB,wsB2,0.5),lerpP(wsT,wsT2,0.5));
    ctx.fillStyle='rgba(180,210,248,0.20)';
    poly([lerpP(cab.nf,cab.tnf,0.50),lerpP(cab.nb,cab.tnb,0.50),lerpP(cab.nb,cab.tnb,0.86),lerpP(cab.nf,cab.tnf,0.86)]); ctx.fill();
    ctx.fillStyle='#F2C63D';
    [0.30,0.70].forEach(function(f){ var p=lerpP(lerpP(hood.lf,hood.lb,f),lerpP(hood.tlf,hood.tlb,f),0.30); ctx.beginPath(); ctx.arc(p.x,p.y,2.0*dpr,0,Math.PI*2); ctx.fill(); });
    ctx.strokeStyle='rgba(242,198,61,0.4)'; ctx.lineWidth=0.5*dpr;
    [0.55,0.72].forEach(function(f){ line(lerpP(hood.lf,hood.tlf,f),lerpP(hood.lb,hood.tlb,f)); });
    var ex0=CC(aF, bCabBk+0.02, deckH), ex1=CC(aF, bCabBk+0.02, deckH+cabH+0.48*S.HT0);
    ctx.lineCap='round';
    ctx.strokeStyle='#727680'; ctx.lineWidth=2.6*dpr; line(ex0,ex1);
    ctx.strokeStyle='rgba(255,255,255,0.22)'; ctx.lineWidth=0.8*dpr; line(ex0,ex1);
    ctx.lineCap='butt';
    var mArm=CC(aF, bCabFr, deckH+cabH*0.70), mGl=CC(aF, bCabFr-0.05, deckH+cabH*0.62);
    ctx.strokeStyle='rgba(242,198,61,0.7)'; ctx.lineWidth=1.0*dpr; line(mArm, mGl);
    ctx.fillStyle='#1a1e25'; ctx.strokeStyle='rgba(242,198,61,0.6)'; ctx.lineWidth=0.6*dpr;
    ctx.fillRect(mGl.x-2*dpr, mGl.y-5*dpr, 3.6*dpr, 10*dpr); ctx.strokeRect(mGl.x-2*dpr, mGl.y-5*dpr, 3.6*dpr, 10*dpr);
    wheel(bHoodFr+0.30,R*0.92); wheel(bCabBk-0.15,R*0.92);
    ctx.restore();
  }
  function drawSupports(revealT){
    var n=S.N+1, show=Math.ceil(n*clamp01(revealT));
    ctx.strokeStyle='#F2C63D'; ctx.lineWidth=1.0*dpr;
    for(var i=0;i<show;i++){ var a=i;
      [-0.85*ARR_W,0.85*ARR_W].forEach(function(bb){ var top=S.P(a,bb,0);
        ctx.beginPath(); ctx.moveTo(top.x,top.y); ctx.lineTo(top.x,top.y+12*dpr*S.rowScale(a)); ctx.stroke();
        ctx.fillStyle='#F2C63D'; ctx.fillRect(top.x-3*dpr,top.y+12*dpr*S.rowScale(a)-1.5*dpr,6*dpr,3*dpr); }); }
  }
  function drawRails(revealT){
    var maxA=S.N*clamp01(revealT);
    ctx.strokeStyle='rgba(242,198,61,0.8)'; ctx.lineWidth=1.3*dpr;
    [-0.85*ARR_W,0.85*ARR_W].forEach(function(bb){ line(S.P(0,bb,0), S.P(maxA,bb,0)); });
  }
  // ── PV field: a concertina of gables on the rails ──
  // 200 modules in 25 gables: four modules side by side on each of the two
  // slopes. A slope has constant length and is hinged at the ridge. Folded,
  // the slopes stand almost upright inside the container; pulled out along
  // the rails they open into a gable. The field is narrower than the
  // container's side opening, and its width never changes.
  var GABLES = 25;
  var PITCH = 31 * Math.PI / 180;               // drawn pitch; the row is foreshortened, so steeper than nominal to read as on site
  var A2H = 1.386;                              // ground unit → height unit (container: 0.85 ≙ 2.44 m, 1.40 ≙ 2.90 m)
  var BASE_H = 0.11;                            // module lower edge above the rails
  var MOUTH_A = -0.24;                          // where the field leaves the container
  var GABLE_U, GABLE_D0, SLOPE_L;
  function gableDims() {
    GABLE_U = S.N / GABLES; GABLE_D0 = GABLE_U * 0.46;   // small valley gap between gables
    SLOPE_L = GABLE_D0 / Math.cos(PITCH);
  }

  function drawGable(a, t) {
    var d = GABLE_D0 * (0.12 + 0.88 * t);
    var hgt = Math.sqrt(Math.max(0, SLOPE_L * SLOPE_L - d * d)) * A2H;
    function PT(da, b, h) { return S.P(a + da, b * ARR_W, BASE_H + h); }
    var bl = PT(-d, -1, 0), br = PT(-d, 1, 0), fl = PT(d, -1, 0), fr = PT(d, 1, 0), rl = PT(0, -1, hgt), rr = PT(0, 1, hgt);
    var edge = 0.30 + 0.25 * t;
    ctx.lineWidth = 0.7 * dpr;
    ctx.lineJoin = 'round';
    // slope facing away from the viewer
    ctx.fillStyle = '#1a2f4d'; ctx.strokeStyle = 'rgba(242,198,61,' + edge + ')';
    poly([bl, br, rr, rl]); ctx.fill(); ctx.stroke();
    // open gable end, near side
    ctx.fillStyle = '#0e1622'; poly([bl, fl, rl]); ctx.fill();
    // slope facing the viewer
    ctx.fillStyle = '#2a4f80'; ctx.strokeStyle = 'rgba(242,198,61,' + (edge + 0.2) + ')';
    poly([fl, fr, rr, rl]); ctx.fill(); ctx.stroke();
    if (t > 0.5) {
      // module seams: four modules side by side on each slope
      ctx.lineWidth = 0.5 * dpr;
      for (var m = -0.5; m <= 0.5; m += 0.5) {
        ctx.strokeStyle = 'rgba(190,212,245,' + (0.38 * t) + ')';
        line(PT(d, m, 0), PT(0, m, hgt));
        ctx.strokeStyle = 'rgba(190,212,245,' + (0.18 * t) + ')';
        line(PT(-d, m, 0), PT(0, m, hgt));
      }
    }
    // ridge
    ctx.strokeStyle = 'rgba(242,198,61,' + (0.55 + 0.35 * t) + ')'; ctx.lineWidth = 0.9 * dpr;
    line(rl, rr);
  }
  function drawModules(ext) {
    gableDims();
    var NT = GABLES, e = clamp01(ext) * NT, k = Math.min(NT, Math.floor(e + 1e-6)), sub = e - k;
    var lead = MOUTH_A;
    if (k < NT && sub > 0.02) {
      var dk = GABLE_D0 * (0.12 + 0.88 * sub);
      drawGable(MOUTH_A + dk, sub);
      lead = MOUTH_A + 2 * dk;
    }
    for (var i = k - 1; i >= 0; i--) drawGable(lead + (k - 1 - i) * GABLE_U + GABLE_U / 2, 1);
    // carriage at the head of the field, running on the rails
    if (e > 0.05) {
      var head = lead + k * GABLE_U;
      ctx.strokeStyle = '#F2C63D'; ctx.lineWidth = 1.6 * dpr; ctx.lineCap = 'round';
      line(S.P(head, -0.85 * ARR_W, 0), S.P(head, -0.85 * ARR_W, BASE_H));
      line(S.P(head, 0.85 * ARR_W, 0), S.P(head, 0.85 * ARR_W, BASE_H));
      ctx.lineCap = 'butt';
    }
  }
  function drawEnergyGlow(alpha) {
    if (alpha <= 0.01) return;
    var mid = S.P(S.N * 0.5, 0, 0.4);
    ctx.save(); ctx.globalAlpha = alpha; var r = H * 0.32;
    var g = ctx.createRadialGradient(mid.x, mid.y, 0, mid.x, mid.y, r);
    g.addColorStop(0, 'rgba(242,198,61,0.09)'); g.addColorStop(1, 'rgba(242,198,61,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(mid.x, mid.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // ── Wind ──
  function rnd(i) { var x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function drawWind(wind) {
    if (wind <= 0.02) return;
    ctx.save();
    ctx.lineCap = 'round';
    var n = narrow ? 12 : 22;
    for (var i = 0; i < n; i++) {
      var sp = 0.00050 + 0.00045 * rnd(i + 3);
      var x = ((rnd(i) + clock * sp) % 1.4 - 0.2) * W;
      var y = (0.08 + 0.84 * rnd(i + 11)) * H;
      var len = (0.05 + 0.09 * rnd(i + 23)) * W * (0.5 + 0.5 * wind);
      var g = ctx.createLinearGradient(x - len, 0, x, 0);
      g.addColorStop(0, 'rgba(247,247,245,0)');
      g.addColorStop(1, 'rgba(247,247,245,' + (0.55 * wind * (0.4 + 0.6 * rnd(i + 31))).toFixed(3) + ')');
      ctx.strokeStyle = g; ctx.lineWidth = (0.7 + 0.8 * rnd(i + 5)) * dpr;
      ctx.beginPath(); ctx.moveTo(x - len, y - len * 0.10); ctx.lineTo(x, y); ctx.stroke();
    }
    ctx.restore();
  }
  // Wind sensor: a small cup anemometer on the container roof.
  function drawSensor(liftPx, wind, alpha, alert) {
    if (alpha <= 0.01) return;
    var aF = -0.32, aB = aF - C_LEN;
    var base = S.P(aB + 0.10, C_W * 0.86, C_H); base = { x: base.x, y: base.y - liftPx };
    var mh = 15 * dpr, top = { x: base.x, y: base.y - mh };
    ctx.save(); ctx.globalAlpha = alpha;
    if (alert > 0.01) {
      var pr = (6 + 10 * ((clock % 900) / 900)) * dpr;
      ctx.strokeStyle = 'rgba(242,198,61,' + (0.7 * alert * (1 - (clock % 900) / 900)).toFixed(3) + ')';
      ctx.lineWidth = 1 * dpr; ctx.beginPath(); ctx.arc(top.x, top.y, pr, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.strokeStyle = '#F2C63D'; ctx.lineWidth = 1.2 * dpr; ctx.lineCap = 'round';
    line(base, top);
    var rx = 6.5 * dpr, ry = 2.4 * dpr;
    for (var i = 0; i < 3; i++) {
      var an = spin + i * Math.PI * 2 / 3;
      var c = { x: top.x + Math.cos(an) * rx, y: top.y + Math.sin(an) * ry };
      ctx.strokeStyle = 'rgba(242,198,61,0.75)'; ctx.lineWidth = 0.8 * dpr; line(top, c);
      ctx.fillStyle = '#F7F7F5'; ctx.beginPath(); ctx.arc(c.x, c.y, 1.7 * dpr, 0, Math.PI * 2); ctx.fill();
    }
    ctx.lineCap = 'butt';
    if (!narrow && wind > 0.25) {
      ctx.globalAlpha = alpha * clamp01((wind - 0.25) / 0.3);
      ctx.fillStyle = 'rgba(255,255,255,0.62)'; ctx.font = '600 ' + (8.5 * dpr) + 'px Inter, sans-serif';
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText('WIND SENSOR', top.x + 14 * dpr, top.y - 9 * dpr);
      ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 0.6 * dpr;
      line({ x: top.x + 4 * dpr, y: top.y - 3 * dpr }, { x: top.x + 11 * dpr, y: top.y - 8 * dpr });
    }
    ctx.restore();
  }

  // Evening (scheduled retraction): a few stars fade in while the sun fades out.
  function drawStars(a) {
    if (a <= 0.02) return;
    ctx.fillStyle = '#F7F7F5';
    for (var i = 0; i < 26; i++) {
      ctx.globalAlpha = a * (0.25 + 0.6 * rnd(i + 70));
      var r = (0.5 + 0.7 * rnd(i + 90)) * dpr;
      ctx.beginPath(); ctx.arc((0.30 + 0.68 * rnd(i + 50)) * W, (0.04 + 0.30 * rnd(i + 60)) * H, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // Snow (forecast retraction).
  function drawSnow(a) {
    if (a <= 0.02) return;
    ctx.fillStyle = '#F7F7F5';
    var n = narrow ? 40 : 90;
    for (var i = 0; i < n; i++) {
      var sp = 0.00006 + 0.00008 * rnd(i + 7);
      var y = ((rnd(i + 13) + clock * sp) % 1) * H;
      var x = ((rnd(i + 29) + 1 + 0.04 * Math.sin(clock * 0.0006 + i)) % 1) * W;
      ctx.globalAlpha = a * (0.25 + 0.55 * rnd(i + 41));
      ctx.beginPath(); ctx.arc(x, y, (0.7 + 1.0 * rnd(i + 3)) * dpr, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawBrackets() {
    ctx.strokeStyle = 'rgba(242,198,61,0.5)';
    ctx.lineWidth = 1 * dpr;
    var cs = 16 * dpr;
    [[0,0,1,1],[W,0,-1,1],[0,H,1,-1],[W,H,-1,-1]].forEach(function(c) {
      ctx.beginPath();
      ctx.moveTo(c[0], c[1] + c[3] * cs);
      ctx.lineTo(c[0], c[1]);
      ctx.lineTo(c[0] + c[2] * cs, c[1]);
      ctx.stroke();
    });
  }

  // Scene: the 5 steps (0..4) mapped onto the setup timeline (0..5):
  //   0→1 transport + crane set-down, 1→2 supports, 2→3 rails, 3→4 field, 4 operation.
  // cyc (optional) overrides the field state once the setup is complete.
  function drawSceneContent(step, cyc) {
    var stepCont = (step <= 1) ? step * 2 : step + 1;
    var transportT = clamp01(stepCont), abladenT = clamp01(stepCont - 1), supportT = clamp01(stepCont - 2),
        railT = clamp01(stepCont - 3), moduleT = cyc ? cyc.ext : clamp01(stepCont - 4);
    if (stepCont > 1.0) drawFoundations(abladenT);
    var PLAT = 0.24 * S.HT0, LIFTH = 0.44 * S.HT0;
    var craneT = clamp01(abladenT / 0.7);
    var liftPx = PLAT + (LIFTH - PLAT) * (1 - craneT);
    var legGrow = clamp01((abladenT - 0.2) / 0.5);
    var ENTER = 3.6, EXIT = 7.0;
    var contOffB = (1 - transportT) * ENTER;
    var truckOffB = transportT < 1 ? (1 - transportT) * ENTER : (-clamp01((abladenT - 0.15) / 0.6) * EXIT);
    function ewT(o) { return { x: S.EWu.x * S.halfW * o, y: S.EWu.y * S.halfW * o }; }
    var ctp = ewT(contOffB), ttp = ewT(truckOffB);
    var truckAlpha = transportT < 1 ? 1 : clamp01(1 - (abladenT - 0.55) / 0.3);
    if (truckAlpha > 0.01) { ctx.save(); ctx.translate(ttp.x, ttp.y); drawTruck(LIFTH, truckAlpha); ctx.restore(); }
    var doorOpen = cyc ? cyc.door : Math.max(0, Math.min(1, (stepCont - 1.65) / 0.5));
    if (transportT >= 1 && legGrow > 0.01) { ctx.save(); ctx.translate(ctp.x, ctp.y); drawContainerLegs(liftPx, legGrow); ctx.restore(); }
    ctx.save(); ctx.translate(ctp.x, ctp.y); drawContainer(0, liftPx, doorOpen); ctx.restore();
    if (transportT >= 1) {
      var hookAlpha = Math.min(clamp01(abladenT / 0.08), (abladenT < 0.78 ? 1 : clamp01(1 - (abladenT - 0.78) / 0.18)));
      if (hookAlpha > 0.01) { var midA = -0.32 - C_LEN / 2; var tc = S.P(midA, 0, C_H); drawCraneHook({ x: tc.x + ctp.x, y: tc.y + ctp.y - liftPx }, hookAlpha); }
    }
    var wind = cyc ? cyc.wind : 0;
    drawSensor(liftPx, wind, clamp01((stepCont - 2.2) / 0.5), cyc && cyc.trig === 0 && (cyc.stage === 1 || cyc.stage === 2) ? wind : 0);
    if (supportT > 0) drawSupports(supportT);
    if (railT > 0) drawRails(railT);
    if (moduleT > 0) drawModules(moduleT);
    drawEnergyGlow(clamp01((moduleT - 0.9) / 0.1) * (cyc ? 1 - cyc.fx : 1));
    drawWind(wind);
    if (cyc) drawSnow(cyc.snow);
  }

  // ── Frame ──
  function currentState() {
    if (reduced) return { step: reducedStep, cyc: null };
    if (timerMode) {
      if (tl < SETUP_MS) return { step: setupStep(tl), cyc: null };
      return { step: 4, cyc: cycleState(tl - SETUP_MS) };
    }
    if (scrubStep >= 3.995) return { step: 4, cyc: cycleState(cycTl) };
    return { step: scrubStep, cyc: null };
  }
  var reducedStep = 4;
  function drawFrame() {
    if (!W || !H) return;
    var st = currentState(), step = st.step, cyc = st.cyc;
    var ext = cyc ? cyc.ext : clamp01(step - 3);
    var shown = cyc ? 3 + cyc.ext : step;
    setActiveStep(shown);
    var count = Math.round(ext * SEGMENTS);
    if (cyc) {
      setReadout(cyc.phase, (cyc.stage === 2 || cyc.stage === 4) ? count : null,
        cyc.stage === 1 || cyc.stage === 2 ? 'alert' : cyc.stage === 3 ? 'secured' : 'ok', 'Operations');
    } else {
      var idx = Math.max(0, Math.min(maxStep, Math.floor(step + 0.001)));
      setReadout(idx, idx === 3 ? count : null, 'ok', idx >= 3 ? 'Operations' : 'Setup');
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (cyc) ctx.globalAlpha = Math.max(0.06, 1 - 0.45 * cyc.wind - 0.94 * cyc.dusk - 0.7 * cyc.snow);
    drawSun();
    ctx.restore();
    if (cyc) drawStars(cyc.dusk);
    drawGroundGrid();
    drawSceneContent(step, cyc);
    drawBrackets();
  }

  var running = false, rafId = 0, lastTs = 0;
  function loop(ts) {
    if (!running) return;
    var dt = lastTs ? Math.min(64, ts - lastTs) : 16;
    lastTs = ts;
    clock += dt;
    if (hold > 0) hold -= dt;
    else if (timerMode) tl += dt;
    if (!timerMode && scrubStep >= 3.995) cycTl += dt; else cycTl = 0;
    var st = currentState();
    spin += dt * (0.0016 + 0.02 * (st.cyc ? st.cyc.wind : 0));
    drawFrame();
    rafId = requestAnimationFrame(loop);
  }
  function start() {
    if (reduced || running) return;
    running = true; lastTs = 0;
    rafId = requestAnimationFrame(loop);
  }
  function stop() {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
  }

  if (reduced) {
    // Static frame: field extended. Step buttons switch the still image.
    stepBtns.forEach(function(btn) {
      btn.addEventListener('click', function() {
        reducedStep = parseInt(btn.dataset.step, 10); drawFrame();
      });
    });
  }

  resize();
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(canvas);
  else window.addEventListener('resize', resize);
  window.addEventListener('scroll', updateFromScroll, { passive: true });
  window.addEventListener('resize', updateFromScroll);
  if (mobileMQ.addEventListener) mobileMQ.addEventListener('change', updateFromScroll);
  updateFromScroll();
  document.addEventListener('visibilitychange', function() {
    if (document.hidden) stop(); else if (onScreen) start();
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function() { if (!running) drawFrame(); });

  var onScreen = false;
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function(entries) {
      onScreen = entries[entries.length - 1].isIntersecting;
      if (onScreen) start(); else stop();
    }, { rootMargin: '100px' }).observe(canvas);
  } else { onScreen = true; start(); }
  drawFrame();
})();
