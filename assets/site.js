/* Saphira Systems — shared scripts for sub-pages.
   The deployment canvas and the energy-flow diagram below are copied
   unchanged from index.html; only two hooks were added to the canvas:
   data-autoplay (play on a timer instead of scroll-scrubbing) and
   data-labels (stage captions as a JSON array). index.html is untouched. */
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
  (function() {
    var canvas = document.getElementById('deploy-canvas');
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    var W, H, dpr = window.devicePixelRatio || 1;
    var step = 0, targetStep = 0;
    // Mobile auto-play: the stage is too short to scroll-scrub, so play the
    // deploy sequence on a timer once it's on screen.
    var autoT0 = 0, autoManual = false, AUTO_MS = 9000;

    var S;
    function resize() {
      W = canvas.width = canvas.offsetWidth * dpr;
      H = canvas.height = canvas.offsetHeight * dpr;
      S = makeScene();
    }
    resize();
    window.addEventListener('resize', resize);

    var scrollTrack = document.querySelector('.deploy-scroll');
    var progressFill = document.querySelector('.deploy-progress-fill');
    var maxStep = 4;
    var mobileMQ = canvas.hasAttribute('data-autoplay')
      ? { matches: true }
      : window.matchMedia('(max-width: 900px)');

    // Reserve a small lead-in (5%) and tail (10%) of the scroll-track so step 0
    // and step 4 never align with the pin's enter/exit edges (which would visibly
    // shift the section).
    var SPAN_LEAD = 0.05;
    var SPAN_TAIL = 0.10;
    var SPAN_WIDTH = 1 - SPAN_LEAD - SPAN_TAIL; // 0.85

    // Per-transition weights (0→1, 1→2, 2→3, 3→4). Higher weight = more scroll
    // distance for that transition. PV unfold (3→4) gets more room so modules
    // open more slowly under scroll.
    var TRANSITION_WEIGHTS = [1, 1, 1, 3];
    var STEP_BOUNDS = (function() {
      var b = [0], sum = 0;
      for (var i = 0; i < TRANSITION_WEIGHTS.length; i++) {
        sum += TRANSITION_WEIGHTS[i];
        b.push(sum);
      }
      return b; // e.g. [0, 1, 2, 3, 6] for weights [1,1,1,3]
    })();
    var STEP_BOUNDS_TOTAL = STEP_BOUNDS[STEP_BOUNDS.length - 1];

    function progressToStep(p) {
      var sp = (p - SPAN_LEAD) / SPAN_WIDTH;
      sp = Math.max(0, Math.min(1, sp));
      var x = sp * STEP_BOUNDS_TOTAL;
      for (var i = 0; i < STEP_BOUNDS.length - 1; i++) {
        if (x <= STEP_BOUNDS[i + 1]) {
          var span = STEP_BOUNDS[i + 1] - STEP_BOUNDS[i];
          return i + (x - STEP_BOUNDS[i]) / span;
        }
      }
      return maxStep;
    }
    function stepToProgress(s) {
      var lower = Math.max(0, Math.min(STEP_BOUNDS.length - 2, Math.floor(s)));
      var frac = Math.max(0, Math.min(1, s - lower));
      var x = STEP_BOUNDS[lower] + frac * (STEP_BOUNDS[lower + 1] - STEP_BOUNDS[lower]);
      return SPAN_LEAD + (x / STEP_BOUNDS_TOTAL) * SPAN_WIDTH;
    }

    function setActiveStep(idx) {
      // Active = the step we're at or have just left (floor semantics: while supports
      // are still appearing during step 1→2, the "Ground preparation" button stays active).
      var i = Math.max(0, Math.min(maxStep, Math.floor(idx + 0.001)));
      document.querySelectorAll('.deploy-step').forEach(function(b) {
        b.classList.toggle('active', parseInt(b.dataset.step, 10) === i);
      });
    }

    function updateFromScroll() {
      if (!scrollTrack) return;
      if (mobileMQ.matches) {
        // Mobile uses time-based auto-play (see loop), not scroll-scrubbing.
        return;
      } else {
        var rect = scrollTrack.getBoundingClientRect();
        var vh2 = window.innerHeight;
        var maxScroll = scrollTrack.offsetHeight - vh2;
        var scrolled = -rect.top;
        var p2 = maxScroll > 0 ? scrolled / maxScroll : 0;
        p2 = Math.max(0, Math.min(1, p2));
        targetStep = progressToStep(p2);
      }
      setActiveStep(targetStep);
      if (progressFill) {
        progressFill.style.width = ((targetStep / maxStep) * 100).toFixed(2) + '%';
      }
    }

    // Click a step → smooth-scroll to the position that maps to it.
    document.querySelectorAll('.deploy-step').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var s = parseInt(btn.dataset.step, 10);
        if (mobileMQ.matches || !scrollTrack) {
          autoManual = true; // a tap pauses auto-play so the chosen step stays
          targetStep = s;
          setActiveStep(s);
          if (progressFill) progressFill.style.width = ((s / maxStep) * 100).toFixed(2) + '%';
          return;
        }
        var vh = window.innerHeight;
        var maxScroll = scrollTrack.offsetHeight - vh;
        var trackTop = scrollTrack.getBoundingClientRect().top + window.pageYOffset;
        var targetY = trackTop + stepToProgress(s) * maxScroll;
        window.scrollTo({ top: targetY, behavior: 'smooth' });
      });
    });

    window.addEventListener('scroll', updateFromScroll, { passive: true });
    window.addEventListener('resize', updateFromScroll);
    if (mobileMQ.addEventListener) mobileMQ.addEventListener('change', updateFromScroll);
    updateFromScroll();

    var prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // ── 3D isometric deployment scene (ported from deploy_3d.html) ──
    var OPEN_H = 0.30, FOLD_H = 2.00;
    var C_W = 0.96, C_LEN = 0.85, C_H = 1.40;   // 20ft HC 20'x8'x9'6" → length(2*C_W):width(C_LEN):height ≈ 2.5:1:1.19
    var ARR_W = 0.86;
    var LIFT_F = 0.055;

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
      if (!mobileMQ.matches) ctx.fillText('SAPHIRA  CORE', 0, 0);   // label omitted on phones (too large at small scale)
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
    function drawTent(a, tF){
      var hwk=0.12+0.88*tF, htk=FOLD_H+(OPEN_H-FOLD_H)*tF, depk=0.10+0.90*tF, d=S.DEP0*depk;
      function PT(da,b,h){ return S.P(a+da,b*hwk*ARR_W,h*htk); }
      var bfl=PT(-d,-1,0),bfr=PT(-d,1,0),ffl=PT(d,-1,0),ffr=PT(d,1,0),rl=PT(0,-1,1),rr=PT(0,1,1);
      ctx.fillStyle='#16273f'; ctx.strokeStyle='rgba(242,198,61,0.5)'; ctx.lineWidth=0.7*dpr; poly([bfl,bfr,rr,rl]); ctx.fill(); ctx.stroke();
      ctx.fillStyle='#274a78'; ctx.strokeStyle='rgba(242,198,61,0.85)'; poly([ffl,ffr,rr,rl]); ctx.fill(); ctx.stroke();
      ctx.fillStyle='#1d3050'; ctx.strokeStyle='rgba(242,198,61,0.7)'; poly([ffr,bfr,rr]); ctx.fill(); ctx.stroke();
      if(tF>0.45){ ctx.strokeStyle='rgba(170,200,240,'+(0.30*tF)+')'; ctx.lineWidth=0.4*dpr;
        for(var g=1;g<=3;g++){ var bb=-1+g*0.5; line(PT(d,bb,0), PT(0,bb,1)); } }
    }
    function drawModules(deployed){
      var N=S.N,emerge=deployed*N,full=Math.min(N,Math.floor(emerge)),sub=emerge-full,tents=[];
      for(var i=0;i<full;i++) tents.push({a:(full-1-i)+sub,t:1});
      if(full<N) tents.push({a:sub-1,t:sub});
      tents.sort(function(p,q){ return p.a-q.a; });
      tents.forEach(function(tt){ if(tt.a>-0.55) drawTent(tt.a,tt.t); });
    }
    function drawEnergyGlow(deployed){
      var alpha = deployed>0.9 ? (deployed-0.9)/0.1 : 0; if(alpha<=0.01) return;
      var mid=S.P(S.N*0.5*deployed,0,0.4);
      ctx.save(); ctx.globalAlpha=alpha; var r=H*0.32;
      var g=ctx.createRadialGradient(mid.x,mid.y,0,mid.x,mid.y,r);
      g.addColorStop(0,'rgba(242,198,61,0.22)'); g.addColorStop(1,'rgba(242,198,61,0)');
      ctx.fillStyle=g; ctx.beginPath(); ctx.arc(mid.x,mid.y,r,0,Math.PI*2); ctx.fill();
      ctx.restore();
    }

    function drawLabelAndBrackets(s) {
      var labels = [
        'TRANSPORT · 20 FT HC ON ROAD',
        'GROUND PREP · SUPPORTS DEPLOYING',
        'RAIL ALIGNMENT · LASER-GUIDED',
        'UNFOLDING · PV ARRAY DEPLOY (~25 MIN)',
        'POWER LIVE · 134 KWP NOMINAL'
      ];
      if (canvas.dataset.labels) {
        try { labels = JSON.parse(canvas.dataset.labels); } catch (e) {}
      }
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.font = '500 ' + (10*dpr) + 'px Inter';
      ctx.textAlign = 'left';
      ctx.fillText(labels[s] || '', 20*dpr, 30*dpr);

      ctx.strokeStyle = 'rgba(242,198,61,0.5)';
      ctx.lineWidth = 1*dpr;
      var cs = 16*dpr;
      [[0,0,1,1],[W,0,-1,1],[0,H,1,-1],[W,H,-1,-1]].forEach(function(c) {
        ctx.beginPath();
        ctx.moveTo(c[0], c[1] + c[3] * cs);
        ctx.lineTo(c[0], c[1]);
        ctx.lineTo(c[0] + c[2] * cs, c[1]);
        ctx.stroke();
      });
    }

    // 3D scene — homepage's 5 phases (0..4) mapped onto the 3D timeline (0..5):
    //   0→1 transport + crane set-down, 1→2 supports, 2→3 rails, 3→4 modules, 4 operation.
    function drawSceneContent(step) {
      var stepCont = (step <= 1) ? step * 2 : step + 1;
      var transportT=clamp01(stepCont), abladenT=clamp01(stepCont-1), supportT=clamp01(stepCont-2),
          railT=clamp01(stepCont-3), moduleT=clamp01(stepCont-4);
      if(stepCont>1.0) drawFoundations(abladenT);
      var PLAT=0.24*S.HT0, LIFTH=0.44*S.HT0;   // container rest/bed height as HT0 multiples (W-based, consistent)
      var craneT=clamp01(abladenT/0.7);
      var liftPx=PLAT + (LIFTH - PLAT)*(1-craneT);
      var legGrow=clamp01((abladenT-0.2)/0.5);
      var ENTER=3.6, EXIT=7.0;
      var contOffB=(1-transportT)*ENTER;
      var truckOffB = transportT<1 ? (1-transportT)*ENTER : (-clamp01((abladenT-0.15)/0.6)*EXIT);
      function ewT(o){ return {x:S.EWu.x*S.halfW*o, y:S.EWu.y*S.halfW*o}; }
      var ctp=ewT(contOffB), ttp=ewT(truckOffB);
      var truckAlpha = transportT<1 ? 1 : clamp01(1-(abladenT-0.55)/0.3);
      if(truckAlpha>0.01){ ctx.save(); ctx.translate(ttp.x, ttp.y); drawTruck(LIFTH, truckAlpha); ctx.restore(); }
      var doorOpen=Math.max(0,Math.min(1,(stepCont-1.65)/0.5));
      if(transportT>=1 && legGrow>0.01){ ctx.save(); ctx.translate(ctp.x, ctp.y); drawContainerLegs(liftPx, legGrow); ctx.restore(); }
      ctx.save(); ctx.translate(ctp.x, ctp.y); drawContainer(0, liftPx, doorOpen); ctx.restore();
      if(transportT>=1){
        var hookAlpha=Math.min(clamp01(abladenT/0.08), (abladenT<0.78?1:clamp01(1-(abladenT-0.78)/0.18)));
        if(hookAlpha>0.01){ var midA=-0.32-C_LEN/2; var tc=S.P(midA,0,C_H); drawCraneHook({x:tc.x+ctp.x, y:tc.y+ctp.y-liftPx}, hookAlpha); }
      }
      if(supportT>0) drawSupports(supportT);
      if(railT>0) drawRails(railT);
      if(moduleT>0) drawModules(moduleT);
      drawEnergyGlow(moduleT);
    }

    // Direct scroll-scrub animation loop (no lerp — step follows targetStep 1:1)
    function loop() {
      // On mobile the stage scrolls away before a scroll-scrubbed animation could
      // finish, so advance the deploy sequence on a timer while it's on screen.
      if (mobileMQ.matches && !autoManual) {
        if (!autoT0) autoT0 = Date.now();
        var prog = Math.min(1, (Date.now() - autoT0) / AUTO_MS);
        prog = 1 - Math.pow(1 - prog, 2); // ease-out
        targetStep = prog * maxStep;
        setActiveStep(targetStep);
        if (progressFill) progressFill.style.width = ((targetStep / maxStep) * 100).toFixed(2) + '%';
      }
      step = targetStep;
      ctx.clearRect(0, 0, W, H);
      var labelIdx = Math.max(0, Math.min(maxStep, Math.floor(step + 0.001)));
      // Render the scene uniformly scaled to a 1100px-wide virtual design. The
      // container/supports use fixed px sizes while the PV modules are derived
      // from canvas width, so on a narrow phone canvas the fixed parts looked
      // oversized next to tiny modules. Drawing into a constant 1100px-wide space
      // and scaling to fit keeps every element's proportion to the others exactly
      // as on desktop. Positions stay proportional; only the fixed sizes scale.
      var sc = 1;
      var rW = W, rH = H;
      ctx.save();
      if (sc !== 1) { ctx.scale(sc, sc); W = rW / sc; H = rH / sc; }
      drawGround();
      drawSceneContent(step);
      W = rW; H = rH;
      ctx.restore();
      // Labels/brackets stay at real scale so the caption is legible and the
      // corner brackets frame the actual canvas.
      drawLabelAndBrackets(labelIdx);
      if (running) rafId = requestAnimationFrame(loop);
    }
    var running = false, rafId = 0;
    whenVisible(canvas,
      function() { if (!running) { running = true; rafId = requestAnimationFrame(loop); } },
      function() { running = false; if (rafId) cancelAnimationFrame(rafId); autoT0 = 0; });

  })();

  /* ─── Interactive energy-flow diagram ───
     Energy flow model:
       - Solar  → bus  (one-way, generator)
       - Diesel → bus  (one-way, backup generator)
       - BESS   ↔ bus  (charges when generation > load, discharges when load > generation)
       - Grid   ↔ bus  (exports surplus, imports on deficit)
       - Bus → Hub → Load  (always, when net supply > 0)
       - EMS ↔ Hub control signal (bidirectional telemetry / command)
     Load factor ('low' | 'high') represents whether site demand sits below or
     above current local generation — it drives BESS / Grid direction.
  */
  (function() {
    var root = document.getElementById('energy-flow');
    if (!root) return;
    var svg       = root.querySelector('#ef-svg');
    var counter   = root.querySelector('[data-counter]');
    var statusEl  = root.querySelector('[data-status]');
    var resetBtn  = root.querySelector('[data-reset]');
    var loadText  = root.querySelector('[data-load-text]');
    var trunkIn   = root.querySelector('.ef-flow[data-flow="trunk-in"]');
    var trunkOut  = root.querySelector('.ef-flow[data-flow="trunk-out"]');

    var defaults = { solar: true, bess: true, diesel: false, grid: false, load: 'low' };
    var state    = Object.assign({}, defaults);

    // Realistic operating modes for a 134 kWp Saphira Core unit.
    // Power conservation: Σ supply = load + Σ sink (battery charge / grid export).
    var scenarios = {
      'day-surplus': {
        state:     { solar:true,  bess:true,  diesel:false, grid:false, load:'low'  },
        power:     { solar:134, bess:74,  diesel:0,   grid:0,   load:60  },
        direction: { bess:'charge', grid:null },
        soc:       'rising',
        balance:   '134 kW PV → 60 kW load + 74 kW into BESS'
      },
      'day-deficit': {
        state:     { solar:true,  bess:true,  diesel:false, grid:false, load:'high' },
        power:     { solar:134, bess:46,  diesel:0,   grid:0,   load:180 },
        direction: { bess:'discharge', grid:null },
        soc:       'falling',
        balance:   '134 kW PV + 46 kW BESS → 180 kW load'
      },
      'night': {
        state:     { solar:false, bess:true,  diesel:false, grid:false, load:'high' },
        power:     { solar:0,   bess:80,  diesel:0,   grid:0,   load:80  },
        direction: { bess:'discharge', grid:null },
        soc:       'falling',
        balance:   '80 kW BESS → 80 kW load (SOC depleting)'
      },
      'backup': {
        state:     { solar:false, bess:false, diesel:true,  grid:false, load:'high' },
        power:     { solar:0,   bess:0,   diesel:100, grid:0,   load:100 },
        direction: { bess:null, grid:null },
        soc:       'depleted',
        balance:   'BESS depleted (SOC <15%) → Diesel 100 kW → 100 kW load'
      },
      'grid-export': {
        state:     { solar:true,  bess:true,  diesel:false, grid:true,  load:'low'  },
        power:     { solar:134, bess:0,   diesel:0,   grid:84,  load:50  },
        direction: { bess:null, grid:'export' },
        soc:       'full',
        balance:   '134 kW PV → 50 kW load + 84 kW grid export (BESS full)'
      },
      'grid-import': {
        state:     { solar:false, bess:false, diesel:false, grid:true,  load:'high' },
        power:     { solar:0,   bess:0,   diesel:0,   grid:80,  load:80  },
        direction: { bess:null, grid:'import' },
        soc:       'depleted',
        balance:   'No local supply → 80 kW grid import → 80 kW load'
      }
    };

    var BASE_META = {
      solar:  '134 kWp · primary',
      bess:   'Battery storage · bidirectional',
      diesel: 'Backup generator',
      grid:   'Utility grid · when available'
    };

    function formatPower(key, sc) {
      if (!sc) return BASE_META[key];
      var p = sc.power[key];
      var d = sc.direction;
      switch (key) {
        case 'solar':  return p > 0 ? p + ' kW · Generating'  : '0 kW · No sun';
        case 'diesel': return p > 0 ? p + ' kW · Running'     : '0 kW · Standby';
        case 'bess':
          if (d.bess === 'charge')    return p + ' kW · Charging (SOC ↑)';
          if (d.bess === 'discharge') return p + ' kW · Discharging (SOC ↓)';
          if (sc.soc === 'full')      return '0 kW · SOC 100% (full)';
          if (sc.soc === 'depleted')  return '0 kW · SOC <15% (cut-off)';
          return '0 kW · Idle';
        case 'grid':
          if (d.grid === 'export') return p + ' kW · Exporting to grid';
          if (d.grid === 'import') return p + ' kW · Importing from grid';
          return '0 kW · Off-grid';
      }
      return BASE_META[key] || '';
    }

    function el(sel)  { return root.querySelector(sel); }
    function all(sel) { return root.querySelectorAll(sel); }
    function flowFor(k) { return el('.ef-flow[data-flow="' + k + '"]'); }
    function srcFor(k)  { return el('.ef-source[data-source="' + k + '"]'); }
    function dotFor(k)  { return el('.ef-bus-dot[data-dot="' + k + '"]'); }

    function setFlow(line, opts) {
      if (!line) return;
      line.classList.remove('off', 'reverse', 'charge', 'slow', 'fast');
      if (!opts || !opts.active) { line.classList.add('off'); return; }
      if (opts.reverse) line.classList.add('reverse');
      if (opts.charge)  line.classList.add('charge');
      if (opts.speed === 'slow') line.classList.add('slow');
      if (opts.speed === 'fast') line.classList.add('fast');
    }

    function updateStatus(text, mood) {
      if (!statusEl) return;
      statusEl.textContent = text;
      if (mood) statusEl.dataset.state = mood;
      else delete statusEl.dataset.state;
    }

    function markActiveScenario(id) {
      all('.ef-sc-btn').forEach(function(b) {
        b.classList.toggle('active', b.dataset.scenario === id);
      });
    }

    function findMatchingScenario() {
      for (var id in scenarios) {
        var s = scenarios[id].state;
        if (s.solar  === state.solar &&
            s.bess   === state.bess &&
            s.diesel === state.diesel &&
            s.grid   === state.grid &&
            s.load   === state.load) return id;
      }
      return null;
    }

    function setSrcMeta(key, text) {
      var src = svg ? svg.querySelector('.ef-source[data-source="' + key + '"]') : null;
      if (!src) return;
      var meta = src.querySelector('.src-meta');
      if (meta) meta.textContent = text;
    }

    function recompute() {
      // 1) Mirror state into source visuals
      ['solar','bess','diesel','grid'].forEach(function(k) {
        var s = srcFor(k);
        var d = dotFor(k);
        if (s) s.classList.toggle('off', !state[k]);
        if (d) d.classList.toggle('off', !state[k]);
      });

      // 2) Live power readouts (replaces static meta when a scenario matches)
      var matchedId = findMatchingScenario();
      var sc = matchedId ? scenarios[matchedId] : null;
      ['solar','bess','diesel','grid'].forEach(function(k) {
        setSrcMeta(k, formatPower(k, sc));
      });
      if (loadText) {
        var loadKw = sc ? sc.power.load : (state.load === 'high' ? 180 : 60);
        var loadDesc = state.load === 'high' ? 'high demand' : 'low demand';
        loadText.textContent = loadKw + ' kW · ' + loadDesc;
        loadText.dataset.level = state.load;
      }
      var balanceEl = root.querySelector('[data-balance]');
      if (balanceEl) {
        balanceEl.textContent = sc ? sc.balance : 'Toggle sources to explore custom modes — preset scenarios show real power balance.';
      }

      // 3) Compute energy direction.
      // Generation = solar + diesel (always TO bus).
      var hasGen   = state.solar || state.diesel;
      var loadHigh = state.load === 'high';

      // BESS charges only when generation is present AND load isn't pulling everything.
      // BESS discharges when there's no generation, or when load exceeds generation.
      var bessCharging = state.bess && hasGen && !loadHigh;
      var bessDisch    = state.bess && (!hasGen || loadHigh);

      // Grid mirrors: exports only on real surplus (gen present, load low),
      // imports otherwise.
      var gridExport   = state.grid && hasGen && !loadHigh;
      var gridImport   = state.grid && (!hasGen || loadHigh);

      setFlow(flowFor('solar'),  { active: state.solar });
      setFlow(flowFor('diesel'), { active: state.diesel });
      setFlow(flowFor('bess'), {
        active:  state.bess,
        reverse: bessCharging,
        charge:  bessCharging
      });
      setFlow(flowFor('grid'), {
        active:  state.grid,
        reverse: gridExport,
        charge:  gridExport
      });

      // 4) Trunk: flows when there is positive supply to the load.
      var supplyToLoad = hasGen || bessDisch || gridImport;
      var supplyCount =
          (state.solar ? 1 : 0) +
          (state.diesel ? 1 : 0) +
          (bessDisch ? 1 : 0) +
          (gridImport ? 1 : 0);
      var speed = supplyToLoad
          ? (supplyCount >= 3 || loadHigh ? 'fast' : (supplyCount === 1 ? 'slow' : null))
          : null;

      setFlow(trunkIn,  { active: supplyToLoad, speed: speed });
      setFlow(trunkOut, { active: supplyToLoad, speed: speed });

      // 5) Counter
      var activeCount = ['solar','bess','diesel','grid']
          .filter(function(k){ return state[k]; }).length;
      if (counter) counter.textContent = activeCount;

      // 6) Status pill
      if (!supplyToLoad) {
        updateStatus('No supply · load offline', 'off');
      } else {
        var parts = [];
        var mood = null;
        if (state.solar)  parts.push(loadHigh ? 'Solar contributing' : 'Solar surplus');
        if (bessCharging) parts.push('BESS charging');
        if (bessDisch)    parts.push('BESS discharging');
        if (state.diesel) { parts.push('Diesel backup'); mood = 'diesel'; }
        if (gridExport)   parts.push('Grid export');
        if (gridImport)   parts.push('Grid import');
        if (!state.grid)  parts.push('Off-grid');
        updateStatus(parts.join(' · '), mood);
      }

      // 7) Reflect matching scenario in the chip row
      markActiveScenario(findMatchingScenario());
    }

    // Sources are display-only — controlled via the scenario buttons (no direct toggle).
    all('.ef-source').forEach(function(src) {
      var key = src.dataset.source;
      src.addEventListener('mouseenter', function() {
        if (svg) svg.classList.add('hovering');
        src.classList.add('hover-active');
        var f = flowFor(key);
        if (f) f.classList.add('hover-active');
        if (trunkIn)  trunkIn.classList.add('hover-active');
        if (trunkOut) trunkOut.classList.add('hover-active');
      });
      src.addEventListener('mouseleave', function() {
        if (svg) svg.classList.remove('hovering');
        all('.hover-active').forEach(function(e){ e.classList.remove('hover-active'); });
      });
    });

    // Scenario chips
    all('.ef-sc-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var preset = scenarios[btn.dataset.scenario];
        if (!preset) return;
        state = Object.assign({}, preset.state);
        recompute();
      });
    });

    if (resetBtn) {
      resetBtn.addEventListener('click', function() {
        state = Object.assign({}, defaults);
        recompute();
      });
    }

    recompute();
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
