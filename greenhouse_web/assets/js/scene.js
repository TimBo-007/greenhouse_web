/* 中央数字孪生场景：轴测智慧农业园区（SVG 插画 + 设备动画元素）
 * 通过给 .scene-stage 加类控制动画：fan-on / light-on / heat-on / pump-on / is-day / is-night
 * sceneUpdate(st) 负责水位、遮阳开度、光照强弱等连续量。
 */
(function (global) {
  'use strict';
  var GH = global.GH = global.GH || {};

  var CX = 500, CY = 352, AU = 48, AV = 24;

  function P(u, v) { return [CX + (u - v) * AU, CY + (u + v) * AV]; }
  function f(n) { return n.toFixed(1); }
  function pt(p) { return f(p[0]) + ' ' + f(p[1]); }
  function pathOf(pts, close) {
    var s = 'M ' + pt(pts[0]);
    for (var i = 1; i < pts.length; i++) s += ' L ' + pt(pts[i]);
    return s + (close ? ' Z' : '');
  }
  function quad(u0, u1, v0, v1) { return [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)]; }
  // 三次贝塞尔拱弧（从 from 到 to，向上拱高 h）
  function arch(from, to, h) {
    var c1 = [from[0], from[1] - h * 1.35];
    var c2 = [to[0], to[1] - h * 1.35];
    return 'C ' + f(c1[0]) + ' ' + f(c1[1]) + ' ' + f(c2[0]) + ' ' + f(c2[1]) + ' ' + f(to[0]) + ' ' + f(to[1]);
  }

  function ridges(u0, u1, v0, v1, count, color, width, opacity) {
    var s = '';
    for (var i = 1; i < count; i++) {
      var u = u0 + (u1 - u0) * i / count;
      var p0 = P(u, v0 + 0.05), p1 = P(u, v1 - 0.05);
      s += '<path d="M ' + pt(p0) + ' ' + arch(p0, p1, (p1[1] - p0[1]) * 0.36) + '" fill="none" stroke="' + color + '" stroke-width="' + width + '" stroke-opacity="' + opacity + '"/>';
    }
    return s;
  }

  function shed(u0, u1, v0, v1, h, id) {
    var a = P(u0, v0), b = P(u1, v0), c = P(u1, v1), d = P(u0, v1);
    var T0 = [(a[0] + d[0]) / 2, (a[1] + d[1]) / 2 - h];
    var T1 = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2 - h];
    var outer = 'M ' + pt(a) + ' ' + arch(a, d, h) + ' L ' + pt(c) + ' ' + arch(c, b, h) + ' Z';
    var endFace = 'M ' + pt(b) + ' L ' + pt(c) + ' ' + arch(c, b, h) + ' Z';
    var s = '';

    // 1) 内部地面
    s += '<path d="' + pathOf(quad(u0, u1, v0, v1), true) + '" fill="rgba(5,30,22,.9)"/>';
    // 2) 作物行
    var rows = '';
    for (var r = 0; r < 5; r++) {
      var vr = v0 + (v1 - v0) * (0.16 + r * 0.17);
      var s0 = P(u0 + 0.2, vr), s1 = P(u1 - 0.2, vr);
      rows += '<path d="M ' + pt(s0) + ' L ' + pt(s1) + '" stroke="rgba(80,202,124,.72)" stroke-width="3.6" stroke-linecap="round" fill="none"/>';
      rows += '<path d="M ' + pt(s0) + ' L ' + pt(s1) + '" stroke="rgba(180,255,200,.35)" stroke-width="1.2" stroke-linecap="round" fill="none" stroke-dasharray="2 7"/>';
    }
    s += rows;
    // 3) 加热棒（棚内底部红光）
    s += '<g class="sc-heat">' +
      '<ellipse cx="' + f((a[0] + c[0]) / 2) + '" cy="' + f((a[1] + c[1]) / 2 + 6) + '" rx="72" ry="26" fill="url(#gHeat)"/>' +
      '<path d="M ' + pt(P(u0 + 0.5, v0 + (v1 - v0) * 0.82)) + ' L ' + pt(P(u1 - 0.5, v0 + (v1 - v0) * 0.82)) + '" stroke="#ff7a59" stroke-width="3" stroke-linecap="round" stroke-dasharray="10 4" fill="none"/>' +
      '</g>';
    // 4) 补光灯
    var vmid = (v0 + v1) / 2;
    var lights = '';
    for (var m = 0; m < 3; m++) {
      var um = u0 + (u1 - u0) * (0.22 + m * 0.28);
      var lp = P(um, vmid);
      var ly = lp[1] - h * 0.8;
      lights += '<g class="sc-light">' +
        '<circle cx="' + f(lp[0]) + '" cy="' + f(ly) + '" r="26" fill="url(#gLamp)"/>' +
        '<circle cx="' + f(lp[0]) + '" cy="' + f(ly) + '" r="3.6" fill="#fff6c2"/>' +
        '</g>';
    }
    s += lights;
    // 5) 隧道玻璃外壳
    s += '<path d="' + outer + '" fill="url(#gGlass)" stroke="rgba(158,246,214,.55)" stroke-width="1.4"/>';
    // 6) 端面玻璃（更亮，面向观察者）
    s += '<path d="' + endFace + '" fill="url(#gGlassEnd)" stroke="rgba(176,250,222,.7)" stroke-width="1.4"/>';
    // 7) 拱肋
    s += ridges(u0, u1, v0, v1, 6, 'rgba(160,244,214,.42)', 1.3, 0.9);
    // 8) 纵向经线（棚顶经线：沿 u 方向）
    var meri = '';
    for (var k = 1; k <= 4; k++) {
      var vk = v0 + (v1 - v0) * k / 5;
      var lift = h * Math.sin(Math.PI * k / 5) * 1.05;
      var q0 = P(u0 + 0.02, vk), q1 = P(u1 - 0.02, vk);
      meri += '<path d="M ' + f(q0[0]) + ' ' + f(q0[1] - lift) + ' L ' + f(q1[0]) + ' ' + f(q1[1] - lift) + '" stroke="rgba(170,246,218,.2)" stroke-width="1" fill="none"/>';
    }
    s += meri;
    // 9) 脊线与高光
    s += '<path d="M ' + pt(T0) + ' L ' + pt(T1) + '" stroke="rgba(214,255,240,.75)" stroke-width="1.6" fill="none"/>';
    // 10) 遮阳卷帘（沿脊线覆盖，长度由 stroke-dashoffset 控制）
    s += '<path class="sc-curtain" d="M ' + pt(T0) + ' L ' + pt(T1) + '" pathLength="100" stroke-dasharray="100" stroke-dashoffset="60" stroke="#04231c" stroke-opacity=".72" stroke-width="30" stroke-linecap="butt" fill="none"/>';
    s += '<path class="sc-curtain" d="M ' + pt(T0) + ' L ' + pt(T1) + '" pathLength="100" stroke-dasharray="100" stroke-dashoffset="60" stroke="rgba(120,230,190,.45)" stroke-width="1.4" fill="none"/>';
    // 11) 风扇（棚右端面）
    var fc = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2 - 16];
    s += '<g class="sc-fan" transform="translate(' + f(fc[0]) + ' ' + f(fc[1]) + ')">' +
      '<circle r="14" fill="rgba(3,24,18,.85)" stroke="rgba(150,240,210,.6)" stroke-width="1.2"/>' +
      '<g class="sc-fan-blades">' +
      '<path d="M 0 0 C 4 -4 8 -8 3 -11 C -1 -10 -2 -5 0 0 Z" fill="rgba(170,246,222,.9)"/>' +
      '<path d="M 0 0 C 4 -4 8 -8 3 -11 C -1 -10 -2 -5 0 0 Z" fill="rgba(170,246,222,.9)" transform="rotate(120)"/>' +
      '<path d="M 0 0 C 4 -4 8 -8 3 -11 C -1 -10 -2 -5 0 0 Z" fill="rgba(170,246,222,.9)" transform="rotate(240)"/>' +
      '</g><circle r="2.4" fill="#eafff6"/></g>';
    return s;
  }

  function field(u0, u1, v0, v1, gradId, lines) {
    var q = quad(u0, u1, v0, v1);
    var s = '<path d="' + pathOf(q, true) + '" fill="url(#' + (gradId || 'gFieldA') + ')" stroke="rgba(190,255,210,.22)" stroke-width="1"/>';
    // 垄：沿 u 方向
    var n = lines || 6;
    for (var i = 1; i < n; i++) {
      var vv = v0 + (v1 - v0) * i / n;
      s += '<path d="M ' + pt(P(u0 + 0.08, vv)) + ' L ' + pt(P(u1 - 0.08, vv)) + '" stroke="rgba(8,44,28,.55)" stroke-width="2.2" fill="none"/>';
      s += '<path d="M ' + pt(P(u0 + 0.08, vv + 0.05)) + ' L ' + pt(P(u1 - 0.08, vv + 0.05)) + '" stroke="rgba(190,255,200,.2)" stroke-width="1" fill="none"/>';
    }
    return s;
  }

  function tree(x, y, s) {
    return '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')">' +
      '<ellipse cx="0" cy="2" rx="14" ry="5" fill="rgba(0,0,0,.35)"/>' +
      '<rect x="-2" y="-12" width="4" height="14" rx="1.5" fill="#0d3524"/>' +
      '<circle cx="0" cy="-22" r="13" fill="#145236"/>' +
      '<circle cx="-7" cy="-16" r="9" fill="#186040"/>' +
      '<circle cx="7" cy="-15" r="8" fill="#1c6e49"/>' +
      '<circle cx="2" cy="-28" r="8" fill="#248a57"/>' +
      '<circle cx="-3" cy="-24" r="4" fill="rgba(170,255,200,.35)"/>' +
      '</g>';
  }

  function buildSvg() {
    var s = '';
    // 随机星尘
    var dust = '';
    for (var i = 0; i < 46; i++) {
      var dx = (Math.sin(i * 12.7) * 0.5 + 0.5) * 1000;
      var dy = (Math.sin(i * 7.3 + 1.7) * 0.5 + 0.5) * 600;
      var dr = 0.6 + ((i * 37) % 10) / 10;
      var dly = (i % 7) * 0.6;
      dust += '<circle class="sc-dust" cx="' + f(dx) + '" cy="' + f(dy) + '" r="' + f(dr) + '" fill="#8effc8" opacity=".5" style="animation-delay:' + f(dly) + 's"/>';
    }

    // 远景地面网格（平台之外的装饰）
    var grid = '';
    for (var gi = -3; gi <= 3; gi++) {
      var gy = 590 + gi * 22;
      grid += '<path d="M 20 ' + gy + ' L 980 ' + gy + '" stroke="rgba(64,224,152,.07)" stroke-width="1"/>';
    }

    s += '<svg class="scene-svg" viewBox="0 0 1000 620" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">';
    s += '<defs>' +
      '<radialGradient id="gAura" cx="50%" cy="42%" r="58%"><stop offset="0%" stop-color="#1a7a55" stop-opacity=".42"/><stop offset="55%" stop-color="#0c3d2c" stop-opacity=".18"/><stop offset="100%" stop-color="#04120e" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="gGround" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#0f4632"/><stop offset="55%" stop-color="#0a3123"/><stop offset="100%" stop-color="#061c14"/></linearGradient>' +
      '<linearGradient id="gSideL" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#03100c"/><stop offset="100%" stop-color="#082a1e"/></linearGradient>' +
      '<linearGradient id="gSideR" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#0a2e21"/><stop offset="100%" stop-color="#04150f"/></linearGradient>' +
      '<linearGradient id="gGlass" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#9df5d4" stop-opacity=".34"/><stop offset="45%" stop-color="#3fd39c" stop-opacity=".16"/><stop offset="100%" stop-color="#0e5a40" stop-opacity=".22"/></linearGradient>' +
      '<linearGradient id="gGlassEnd" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#c8fff0" stop-opacity=".42"/><stop offset="100%" stop-color="#2ab884" stop-opacity=".2"/></linearGradient>' +
      '<linearGradient id="gFieldA" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#2f9152"/><stop offset="100%" stop-color="#145533"/></linearGradient>' +
      '<linearGradient id="gFieldB" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#78a13c"/><stop offset="100%" stop-color="#3c6427"/></linearGradient>' +
      '<linearGradient id="gFieldC" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#27946c"/><stop offset="100%" stop-color="#0e553c"/></linearGradient>' +
      '<linearGradient id="gRoad" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#31584a"/><stop offset="100%" stop-color="#1b3a2f"/></linearGradient>' +
      '<radialGradient id="gPond" cx="42%" cy="38%" r="70%"><stop offset="0%" stop-color="#4fd8e8" stop-opacity=".9"/><stop offset="45%" stop-color="#1d8fb0"/><stop offset="100%" stop-color="#0a3f55"/></radialGradient>' +
      '<radialGradient id="gLamp"><stop offset="0%" stop-color="#ffe89a" stop-opacity=".95"/><stop offset="35%" stop-color="#ffcf5c" stop-opacity=".45"/><stop offset="100%" stop-color="#ffcf5c" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="gHeat"><stop offset="0%" stop-color="#ff6a4d" stop-opacity=".6"/><stop offset="100%" stop-color="#ff6a4d" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="gSun"><stop offset="0%" stop-color="#fff3b8" stop-opacity=".95"/><stop offset="30%" stop-color="#ffd166" stop-opacity=".55"/><stop offset="100%" stop-color="#ffd166" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="gMoon"><stop offset="0%" stop-color="#cfe6ff" stop-opacity=".8"/><stop offset="45%" stop-color="#9cc4ff" stop-opacity=".25"/><stop offset="100%" stop-color="#9cc4ff" stop-opacity="0"/></radialGradient>' +
      '<filter id="fBlur" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="7"/></filter>' +
      '<filter id="fGlow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
      '</defs>';

    // 背景光晕 + 底部网格
    s += '<rect x="0" y="0" width="1000" height="620" fill="url(#gAura)"/>';
    s += '<g opacity=".8">' + grid + '</g>';
    s += dust;

    // 太阳 / 月亮
    s += '<g class="sc-sun"><circle cx="886" cy="86" r="70" fill="url(#gSun)"/><circle cx="886" cy="86" r="19" fill="#ffe28a"/></g>';
    s += '<g class="sc-moon"><circle cx="886" cy="86" r="58" fill="url(#gMoon)"/><path d="M 894 72 A 16 16 0 1 0 894 100 A 12.5 12.5 0 1 1 894 72 Z" fill="#dcecff"/></g>';

    // 平台底部阴影
    s += '<ellipse cx="500" cy="590" rx="420" ry="34" fill="rgba(0,0,0,.45)" filter="url(#fBlur)"/>';

    // 平台侧面厚度（左、右）
    var A0 = P(-5.1, 5.1), A1 = P(5.1, 5.1), A2 = P(5.1, -5.1), A3 = P(-5.1, -5.1);
    var TH = 15;
    s += '<path d="' + pathOf([[A0[0], A0[1]], [A1[0], A1[1]], [A1[0], A1[1] + TH], [A0[0], A0[1] + TH]], true) + '" fill="url(#gSideL)"/>';
    s += '<path d="' + pathOf([[A1[0], A1[1]], [A2[0], A2[1]], [A2[0], A2[1] + TH], [A1[0], A1[1] + TH]], true) + '" fill="url(#gSideR)"/>';
    // 平台顶面
    s += '<path d="' + pathOf([A3, A2, A1, A0], true) + '" fill="url(#gGround)" stroke="rgba(120,245,190,.35)" stroke-width="1.6"/>';
    // 平台顶面内圈装饰线
    s += '<path d="' + pathOf([P(-4.85, 4.85), P(4.85, 4.85), P(4.85, -4.85), P(-4.85, -4.85)], true) + '" fill="none" stroke="rgba(120,245,190,.12)" stroke-width="1" stroke-dasharray="6 6"/>';

    // 主棚区硬化地面
    s += '<path d="' + pathOf(quad(-4.5, -0.3, -4.6, -0.35), true) + '" fill="rgba(16,62,46,.65)" stroke="rgba(120,245,190,.18)" stroke-width="1"/>';

    // 水塘（右上）
    s += '<g class="sc-pond">' +
      '<ellipse cx="766" cy="330" rx="96" ry="42" fill="rgba(126,224,255,.12)" stroke="rgba(140,230,255,.35)" stroke-width="1.5"/>' +
      '<ellipse cx="766" cy="330" rx="82" ry="34" fill="url(#gPond)"/>' +
      '<g class="sc-water"><path d="M 716 322 Q 740 314 764 322 T 812 320" fill="none" stroke="rgba(210,250,255,.55)" stroke-width="2" stroke-linecap="round" stroke-dasharray="14 10"/>' +
      '<path d="M 726 338 Q 750 331 774 338 T 820 336" fill="none" stroke="rgba(190,245,255,.32)" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="10 12"/></g>' +
      '<text x="766" y="386" text-anchor="middle" font-size="11" fill="rgba(170,235,255,.65)" letter-spacing="2">蓄水池</text>' +
      '</g>';

    // 露天田块
    s += field(0.8, 2.4, -1.2, 1.2, 'gFieldA', 7);
    s += field(2.7, 4.2, -1.2, 1.2, 'gFieldB', 7);
    s += field(0.8, 2.4, 1.7, 3.7, 'gFieldC', 7);
    s += field(2.7, 4.2, 1.7, 3.7, 'gFieldA', 7);
    // 田块文字
    s += '<text x="' + f(P(1.6, 0)[0]) + '" y="' + f(P(1.6, 0)[1] + 4) + '" text-anchor="middle" font-size="11" fill="rgba(235,255,240,.72)" letter-spacing="3">番茄种植区</text>';
    s += '<text x="' + f(P(3.45, 0)[0]) + '" y="' + f(P(3.45, 0)[1] + 4) + '" text-anchor="middle" font-size="11" fill="rgba(235,255,240,.72)" letter-spacing="3">叶菜种植区</text>';
    s += '<text x="' + f(P(1.6, 2.7)[0]) + '" y="' + f(P(1.6, 2.7)[1] + 4) + '" text-anchor="middle" font-size="11" fill="rgba(235,255,240,.65)" letter-spacing="3">育苗区</text>';
    s += '<text x="' + f(P(3.45, 2.7)[0]) + '" y="' + f(P(3.45, 2.7)[1] + 4) + '" text-anchor="middle" font-size="11" fill="rgba(235,255,240,.65)" letter-spacing="3">草莓种植区</text>';

    // 道路（横穿下方）
    s += '<path d="' + pathOf(quad(-4.7, 4.3, 4.0, 4.62), true) + '" fill="url(#gRoad)" stroke="rgba(190,255,220,.14)" stroke-width="1"/>';
    s += '<path d="M ' + pt(P(-4.5, 4.31)) + ' L ' + pt(P(4.1, 4.31)) + '" stroke="rgba(220,255,235,.28)" stroke-width="1.4" stroke-dasharray="10 10" fill="none"/>';

    // 左下草地树
    s += tree(96, 292, 0.95) + tree(150, 254, 0.8) + tree(70, 350, 0.8) + tree(300, 520, 0.85) + tree(250, 560, 0.75);
    // 右侧树
    s += tree(900, 450, 0.9) + tree(936, 512, 0.75) + tree(840, 570, 0.8);

    // 两座玻璃拱棚（远的先画）
    s += '<g class="sc-shed-a">' + shed(-4.2, -0.6, -4.36, -2.78, 44, 'A') + '</g>';
    s += '<g class="sc-shed-b">' + shed(-4.2, -0.6, -2.3, -0.72, 44, 'B') + '</g>';

    // 控制小屋（左侧）
    var hb = quad(-4.5, -2.95, 0.55, 2.1);
    var h0 = P(-4.5, 0.55), h1 = P(-2.95, 0.55), h2 = P(-2.95, 2.1), h3 = P(-4.5, 2.1);
    var wallH = 46;
    var up = function (p) { return [p[0], p[1] - wallH]; };
    // 左前面（v=2.1 侧）
    s += '<path d="' + pathOf([h3, h2, up(h2), up(h3)], true) + '" fill="#0f3d2e" stroke="rgba(160,245,210,.35)" stroke-width="1"/>';
    // 右前面（u=-2.95 侧）
    s += '<path d="' + pathOf([h2, h1, up(h1), up(h2)], true) + '" fill="#0a2c21" stroke="rgba(160,245,210,.3)" stroke-width="1"/>';
    // 屋顶
    s += '<path d="' + pathOf([up(h0), up(h1), up(h2), up(h3)], true) + '" fill="#155542" stroke="rgba(190,255,225,.55)" stroke-width="1.2"/>';
    // 屋顶内线
    s += '<path d="' + pathOf([up(P(-4.28, 0.78)), up(P(-3.17, 0.78)), up(P(-3.17, 1.87)), up(P(-4.28, 1.87))], true) + '" fill="rgba(80,220,170,.16)" stroke="rgba(160,245,210,.25)" stroke-width="1"/>';
    // 窗（发光）
    var wc = [(h2[0] + h1[0]) / 2 + 4, (h2[1] + h1[1]) / 2 - 22];
    s += '<rect class="sc-window" x="' + f(wc[0] - 9) + '" y="' + f(wc[1] - 8) + '" width="18" height="15" rx="2" fill="#9dffd6" opacity=".85"/>';
    // 门
    var dc = [(h3[0] + h2[0]) / 2, (h3[1] + h2[1]) / 2 - 10];
    s += '<rect x="' + f(dc[0] - 6) + '" y="' + f(dc[1] - 8) + '" width="12" height="20" rx="1.5" fill="#06362a" stroke="rgba(160,245,210,.4)" stroke-width="1"/>';
    // 天线 + 信号
    var ant = up(P(-3.72, 1.32));
    s += '<g class="sc-signal">' +
      '<line x1="' + f(ant[0]) + '" y1="' + f(ant[1]) + '" x2="' + f(ant[0]) + '" y2="' + f(ant[1] - 34) + '" stroke="rgba(170,250,220,.8)" stroke-width="1.6"/>' +
      '<circle cx="' + f(ant[0]) + '" cy="' + f(ant[1] - 36) + '" r="3.2" fill="#7dffc8"/>' +
      '<path class="sc-wave w1" d="M ' + f(ant[0] - 12) + ' ' + f(ant[1] - 36) + ' A 12 12 0 0 1 ' + f(ant[0] + 12) + ' ' + f(ant[1] - 36) + '" fill="none" stroke="rgba(125,255,200,.8)" stroke-width="1.6"/>' +
      '<path class="sc-wave w2" d="M ' + f(ant[0] - 22) + ' ' + f(ant[1] - 36) + ' A 22 22 0 0 1 ' + f(ant[0] + 22) + ' ' + f(ant[1] - 36) + '" fill="none" stroke="rgba(125,255,200,.5)" stroke-width="1.4"/>' +
      '<path class="sc-wave w3" d="M ' + f(ant[0] - 32) + ' ' + f(ant[1] - 36) + ' A 32 32 0 0 1 ' + f(ant[0] + 32) + ' ' + f(ant[1] - 36) + '" fill="none" stroke="rgba(125,255,200,.28)" stroke-width="1.2"/>' +
      '</g>';
    s += '<text x="' + f((h0[0] + h2[0]) / 2 - 6) + '" y="' + f(up(h2)[1] + 64) + '" text-anchor="middle" font-size="11" fill="rgba(190,255,225,.7)" letter-spacing="2">控制中心</text>';

    // 水管（水塘 → 棚），水泵运行时流动
    s += '<path class="sc-pipe sc-water" d="M 690 356 C 650 372 620 352 596 338 C 574 326 562 320 548 312" fill="none" stroke="rgba(96,220,255,.75)" stroke-width="3" stroke-linecap="round" stroke-dasharray="10 8"/>';
    s += '<circle cx="690" cy="356" r="5" fill="#0e5a70" stroke="rgba(130,235,255,.8)" stroke-width="1.5"/>';

    // 水箱（右侧，水位随 water 变化）
    var tx = 806, ty = 392, tw = 40, th = 50;
    s += '<g class="sc-tank">' +
      '<ellipse cx="' + (tx + tw / 2) + '" cy="' + (ty + th) + '" rx="' + (tw / 2 + 4) + '" ry="7" fill="rgba(0,0,0,.4)"/>' +
      '<rect x="' + tx + '" y="' + ty + '" width="' + tw + '" height="' + th + '" rx="5" fill="rgba(8,40,34,.85)" stroke="rgba(130,235,255,.55)" stroke-width="1.5"/>' +
      '<rect class="sc-tank-water" x="' + (tx + 4) + '" y="' + (ty + 8) + '" width="' + (tw - 8) + '" height="' + (th - 12) + '" rx="3" fill="url(#gPond)" opacity=".85"/>' +
      '<ellipse cx="' + (tx + tw / 2) + '" cy="' + ty + '" rx="' + (tw / 2) + '" ry="5" fill="#0d3f38" stroke="rgba(130,235,255,.55)" stroke-width="1.3"/>' +
      '<line x1="' + (tx + tw - 7) + '" y1="' + (ty + 14) + '" x2="' + (tx + tw - 7) + '" y2="' + (ty + th - 8) + '" stroke="rgba(255,255,255,.25)" stroke-width="1" stroke-dasharray="2 4"/>' +
      '</g>';
    s += '<text x="' + (tx + tw / 2) + '" y="' + (ty + th + 20) + '" text-anchor="middle" font-size="11" fill="rgba(170,235,255,.72)" letter-spacing="2">水箱</text>';

    // 前景光雾
    s += '<ellipse cx="500" cy="612" rx="430" ry="22" fill="rgba(40,180,130,.12)" filter="url(#fBlur)"/>';
    s += '</svg>';
    return s;
  }

  // HTML 悬浮标签的锚点（viewBox 坐标 → 百分比）
  var ANCHORS = {
    lux: [40, 22],
    temp: [49, 33],
    humi: [66, 36],
    water: [77, 53],
    soil: [58, 62],
    air: [24, 44]
  };

  function sceneSvg() { return buildSvg(); }

  function applyStage(st, stage) {
    if (!stage) return;
    var cls = stage.classList;
    // 设备状态类
    cls.toggle('fan-on', !!st.fan);
    cls.toggle('light-on', !!st.light);
    cls.toggle('heat-on', !!st.heat);
    cls.toggle('pump-on', !!st.pump);
    cls.toggle('alarm-on', !!st.alarm);
    cls.toggle('mode-manual', st.mode === 'MANUAL');
    // 昼夜：光照 > 800 视为白天
    var isDay = (st.lux === null || st.lux === undefined) ? true : st.lux > 800;
    cls.toggle('is-day', isDay);
    cls.toggle('is-night', !isDay);

    // 遮阳卷帘开度（0=收拢 100=全展开）
    var cur = Math.max(0, Math.min(100, st.curtain || 0));
    var covers = stage.querySelectorAll('.sc-curtain');
    for (var i = 0; i < covers.length; i++) {
      covers[i].setAttribute('stroke-dashoffset', String(100 - cur));
    }
    // 水箱水位
    var t = stage.querySelector('.sc-tank');
    if (t) {
      var wr = t.querySelector('.sc-tank-water');
      if (wr) {
        var h = 38, w = Math.max(0, Math.min(100, st.water === null || st.water === undefined ? 0 : st.water));
        var hh = Math.max(1, h * w / 100);
        wr.setAttribute('y', String(400 + (h - hh)));
        wr.setAttribute('height', String(hh));
      }
    }
    // 补光灯强度（亮度百分比 → 光晕透明度）
    var bri = st.light ? Math.max(30, st.lbri || 60) : 0;
    var lamp = stage.querySelectorAll('.sc-light');
    for (var j = 0; j < lamp.length; j++) {
      lamp[j].style.opacity = st.light ? String((0.45 + bri / 100 * 0.55).toFixed(2)) : '0.16';
    }
  }

  // 支持同时更新所有 .scene-stage（或指定 stage）
  function sceneUpdate(st, stage) {
    if (!st) return;
    if (stage) { applyStage(st, stage); return; }
    var list = document.querySelectorAll('.scene-stage');
    for (var i = 0; i < list.length; i++) applyStage(st, list[i]);
  }

  GH.sceneSvg = sceneSvg;
  GH.sceneUpdate = sceneUpdate;
  GH.sceneAnchors = ANCHORS;
})(window);
