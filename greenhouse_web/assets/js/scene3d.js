/* ============================================================
 * 智慧大棚 · 多节点 3D 仿真场景（scene3d.js）
 * 依赖：three.min.js (r128) + OrbitControls.js + mqtt-lite.js
 *
 * 内容：
 *  1) Three.js 大棚场景：拱棚骨架 / 覆盖膜 / 3 条种植畦 + 作物 / 蓄水箱 + 加热棒 /
 *     水泵 + 滴灌管路 / 风扇 / 补光灯 / 遮阳卷帘 / 主控柜 GW-01 / 棚外气象站 / 云平台
 *  2) 多节点传感器部署（9 个节点）与实时标签
 *  3) 多节点仿真引擎：昼夜节律、棚内温湿度/光照/CO₂/土壤/水位动力学、自动控制与告警
 *  4) 演示脚本：自动演示 6 个典型场景（清晨 / 正午高温 / 傍晚补光 / 夜间低温 / 缺水灌溉 / 水位告警）
 *  5) 可选接入实机：通过 MqttLite 只读订阅 dev/greenhouse/status，把主控真实数据映射到节点
 * ============================================================ */
(function (global) {
  'use strict';

  var GH = global.GH = global.GH || {};

  // ---------------- 基础工具 ----------------
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function fmt1(v) { return (Math.round(v * 10) / 10).toFixed(1); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function fmtLux(v) { var n = Math.round(v); return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function byId(id) { return document.getElementById(id); }
  function setText(el, txt) { if (el && el._t !== txt) { el._t = txt; el.textContent = txt; } }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function hexCss(h) { return '#' + ('000000' + (h & 0xffffff).toString(16)).slice(-6); }
  function mixHex(a, b, t) {
    var ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
    var br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
    return (Math.round(lerp(ar, br, t)) << 16) | (Math.round(lerp(ag, bg, t)) << 8) | Math.round(lerp(ab, bb, t));
  }

  // ---------------- 固件阈值（与 config.h / 主平台默认参数一致） ----------------
  var P = {
    TEMP_HI: 32, TEMP_LO: 12, HUMI_HI: 80, HUMI_LO: 40,
    SOIL_HI: 70, SOIL_LO: 45, WATER_HI: 95, WATER_LO: 30,
    LIGHT_HI: 20000, LIGHT_LO: 2000, HEAT_HI: 22, HEAT_LO: 14
  };

  // ---------------- 节点部署定义 ----------------
  // pos: 地面坐标 [x, 0, z]；anchorH: 标签锚点离地高度；ringY/ringScale: 地面标记环
  var NODE_DEFS = [
    {
      id: 'GW-01', kind: 'gateway', name: '主控网关', role: 'STC8G2K64S4 + ESP-01S',
      place: '入口控制柜', short: '入口控制柜', pos: [-3.45, 0, 6.55], anchorH: 2.24, ringY: 0.025, ringScale: 1.15,
      focus: [-3.45, 1.1, 6.55], dist: 6.4, baseHex: 0x3ce69c,
      path: 'ESP-01S → WiFi → EMQX 云 → 小程序 / 网站 / 小智'
    },
    {
      id: 'TH-01', kind: 'th', name: '空气温湿度', role: '温湿度传感器（百叶箱防辐射）',
      place: '棚内中部 · 离地 1.6m', short: '棚内中部 · 1.6m', pos: [1.35, 0, 0.8], anchorH: 1.8, ringY: 0.03, labelUp: 34,
      focus: [1.35, 1.25, 0.8], dist: 5.2, baseHex: 0x3ce69c, path: 'TH-01 → 无线汇聚 → GW-01 → EMQX 云'
    },
    {
      id: 'LX-01', kind: 'lux', name: '光照强度', role: '光照传感器（球罩）',
      place: '冠层顶部 · 离地 2.35m', short: '冠层顶部 · 2.35m', pos: [-1.35, 0, 2.4], anchorH: 2.54, ringY: 0.03,
      focus: [-1.35, 2.05, 2.4], dist: 5.4, baseHex: 0xf5b942, path: 'LX-01 → 无线汇聚 → GW-01 → EMQX 云'
    },
    {
      id: 'AQ-01', kind: 'air', name: '空气质量', role: 'CO₂ / TVOC / 甲醛 / AQI 多合一',
      place: '棚内中部 · 离地 1.45m', short: '棚内中部 · 1.45m', pos: [1.35, 0, -2.8], anchorH: 1.78, ringY: 0.03,
      focus: [1.35, 1.2, -2.8], dist: 5.2, baseHex: 0x8f9dff, path: 'AQ-01 → 无线汇聚 → GW-01 → EMQX 云'
    },
    {
      id: 'SM-01', kind: 'soil', name: '土壤温湿度 #1', role: '三针式土壤探头 + 温度',
      place: '1 号畦 · 埋深 20cm', short: '1 号畦 · 埋深 20cm', pos: [-2.7, 0, -4.2], anchorH: 0.72, ringY: 0.392, ringScale: 0.8,
      focus: [-2.7, 0.7, -4.2], dist: 5.2, baseHex: 0xc58c5a, path: 'SM-01 → 无线汇聚 → GW-01 → EMQX 云'
    },
    {
      id: 'SM-02', kind: 'soil', name: '土壤温湿度 #2', role: '三针式土壤探头 + 温度',
      place: '2 号畦 · 埋深 20cm', short: '2 号畦 · 埋深 20cm', pos: [0, 0, -1.4], anchorH: 0.72, ringY: 0.392, ringScale: 0.8,
      focus: [0, 0.7, -1.4], dist: 5.2, baseHex: 0xc58c5a, path: 'SM-02 → 无线汇聚 → GW-01 → EMQX 云'
    },
    {
      id: 'SM-03', kind: 'soil', name: '土壤温湿度 #3', role: '三针式土壤探头 + 温度',
      place: '3 号畦 · 埋深 20cm', short: '3 号畦 · 埋深 20cm', pos: [2.7, 0, 4.3], anchorH: 0.72, ringY: 0.392, ringScale: 0.8,
      focus: [2.7, 0.7, 4.3], dist: 5.2, baseHex: 0xc58c5a, path: 'SM-03 → 无线汇聚 → GW-01 → EMQX 云'
    },
    {
      id: 'WL-01', kind: 'water', name: '水位 / 水温', role: '投入式液位计 + 水温探头',
      place: '蓄水箱顶部', short: '蓄水箱顶部', pos: [3.3, 0, 6.8], anchorH: 2.34, ringY: 1.905, ringScale: 0.82,
      focus: [3.3, 1.25, 6.8], dist: 6.0, baseHex: 0x22b8e6, path: 'WL-01 → 无线汇聚 → GW-01 → EMQX 云'
    },
    {
      id: 'WX-01', kind: 'weather', name: '棚外气象站', role: '外温 / 外湿 / 外光照 / 风速',
      place: '棚外西北角 · 立杆 3.1m', short: '棚外西北角 · 3.1m', pos: [-6.3, 0, -5.4], anchorH: 3.34, ringY: 0.03,
      focus: [-6.3, 2.3, -5.4], dist: 8.4, baseHex: 0xa78bfa, path: 'WX-01 → 无线汇聚 → GW-01 → EMQX 云'
    }
  ];
  var NODE_MAP = {};
  NODE_DEFS.forEach(function (d) { NODE_MAP[d.id] = d; });
  var CLOUD_ANCHOR = new THREE.Vector3(4.0, 7.3, -5.4);

  // ---------------- 场景脚本 ----------------
  var SCENES = {
    morning: {
      name: '清晨', time: '07:10', hour: 7.17, dur: 10,
      desc: '日出后温度回升、光照适中，各节点正常，执行器全部待机。',
      init: { th: [16.2, 68], lx: 6580, aq: [430, 0.08, 0.012, 0.12, 22], sm: [[19.2, 62], [19.5, 68], [18.8, 55]], wl: [78, 17.0], act: { pump: 0, fan: 0, heat: 0, light: 0, curtain: 0 } }
    },
    noon: {
      name: '正午高温', time: '13:30', hour: 13.5, dur: 13,
      desc: '棚内升温到 32℃ 以上、光照超过 20000 lx：自动展开遮阳帘 + 启动风扇降温。',
      init: { th: [36.8, 44], lx: 28400, aq: [398, 0.06, 0.010, 0.10, 20], sm: [[26.5, 57], [26.8, 61], [26.2, 52]], wl: [72, 23.0], act: { pump: 0, fan: 0, heat: 0, light: 0, curtain: 0 } }
    },
    dusk: {
      name: '傍晚补光', time: '18:20', hour: 18.33, dur: 12,
      desc: '日落光照跌破 2000 lx：补光灯自动开启（80%），棚内照度回到目标区间后告警解除。',
      init: { th: [26.5, 50], lx: 0, aq: [520, 0.09, 0.013, 0.14, 25], sm: [[22.0, 55], [22.3, 60], [21.6, 50]], wl: [70, 20.5], act: { pump: 0, fan: 0, heat: 0, light: 0, curtain: 0 } }
    },
    night: {
      name: '夜间低温', time: '02:00', hour: 2.0, dur: 13,
      desc: '凌晨棚温跌破 12℃：加热棒自动启动（水温上升），温度回到安全区间后告警解除。',
      init: { th: [9.4, 74], lx: 0, aq: [610, 0.10, 0.014, 0.15, 26], sm: [[15.5, 58], [15.8, 62], [15.2, 54]], wl: [75, 15.5], act: { pump: 0, fan: 0, heat: 0, light: 0, curtain: 0 } }
    },
    dry: {
      name: '缺水灌溉', time: '08:40', hour: 8.67, dur: 17,
      desc: '3 个土壤节点都跌破 45%：水泵自动启动滴灌补水，土壤回到 67% 停泵，水箱水位随之下降。',
      init: { th: [23.6, 56], lx: 17730, aq: [440, 0.08, 0.012, 0.13, 23], sm: [[20.0, 43], [20.3, 47], [19.7, 41]], wl: [68, 19.0], act: { pump: 0, fan: 0, heat: 0, light: 0, curtain: 0 } }
    },
    lowwater: {
      name: '水位告警', time: '08:40', hour: 8.67, dur: 12,
      desc: '蓄水箱水位 24% 低于下限 30%：停泵保护并触发告警，提示人工补水。',
      init: { th: [23.0, 56], lx: 17730, aq: [440, 0.08, 0.012, 0.13, 23], sm: [[20.0, 52], [20.3, 58], [19.7, 50]], wl: [24, 19.0], act: { pump: 0, fan: 0, heat: 0, light: 0, curtain: 0 } }
    }
  };
  var AUTO_ORDER = ['morning', 'noon', 'dusk', 'night', 'dry', 'lowwater'];

  // ============================================================
  //  仿真状态
  // ============================================================
  var sim = {
    hour: 7.17, day: 1, speed: 1, paused: false, mode: 'sim',
    preset: 'auto', sceneId: 'morning', autoIdx: 0, autoT: 0,
    nodes: {
      th: { temp: 16.2, humi: 68 }, lx: { lux: 6580 },
      aq: { co2: 430, tvoc: 0.08, hcho: 0.012, voc: 0.12, aqi: 22 },
      sm1: { soil: 62, temp: 19.2 }, sm2: { soil: 68, temp: 19.5 }, sm3: { soil: 55, temp: 18.8 },
      wl: { water: 78, temp: 17.0 }
    },
    act: { pump: 0, fan: 0, heat: 0, light: 0, curtain: 0 },
    ctrl: { fan: false, heat: false, pump: false, light: 0, curtain: 0 },
    env: { solar: 0, outTemp: 14, outHumi: 88, outLux: 0, wind: 1.2 },
    events: [], eventsDirty: true, prevAlarms: {}, prevAct: null, suppressAct: false
  };
  var real = { mq: null, connected: false, status: null, at: 0, error: '' };
  var selectedId = null;
  var hudForce = false;
  var lastDisp = null;

  function clockHM() {
    var h = ((sim.hour % 24) + 24) % 24;
    var hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
    return pad2(hh) + ':' + pad2(mm);
  }
  function pushEvent(type, text) {
    sim.events.unshift({ type: type, text: text, clock: clockHM(), t: Date.now() });
    if (sim.events.length > 30) sim.events.length = 30;
    sim.eventsDirty = true;
  }

  function computeEnv() {
    var h = sim.hour;
    var solar = Math.max(0, Math.sin((h - 6) / 12 * Math.PI));
    var outTemp = 18 + 12 * Math.sin((h - 8.5) * Math.PI / 12);
    var outHumi = clamp(75 - 22 * Math.sin((h - 9.5) * Math.PI / 12), 30, 96);
    var outLux = 90000 * Math.pow(solar, 1.3);
    var wind = clamp(1.3 + 0.9 * Math.sin(h * 0.9) + 0.4 * Math.sin(h * 2.3 + 1), 0.3, 4.5);
    sim.env = { solar: solar, outTemp: outTemp, outHumi: outHumi, outLux: outLux, wind: wind };
  }

  function dynamics(dtSim) {
    var n = sim.nodes, a = sim.act, env = sim.env, s = env.solar;
    // 空气温度：室外 + 温室效应（遮阳帘削减） - 风扇降温 + 加热棒
    var gain = s > 0.02 ? 8 * s * (1 - 0.45 * a.curtain / 100) : 2.5;
    var tT = env.outTemp + gain - 1.3 * a.fan + 11 * a.heat;
    n.th.temp += (tT - n.th.temp) * (1 - Math.exp(-dtSim / 80));
    // 湿度
    var hT = clamp(env.outHumi * 0.78 + 2 + (n.th.temp > 28 ? 6 : 0) - 9 * a.fan - 4 * a.heat, 26, 95);
    n.th.humi += (hT - n.th.humi) * (1 - Math.exp(-dtSim / 70));
    // 光照：室外透光 35% ×（遮阳帘削减 70%） + 补光灯（每 1% 约 30 lx）
    var lT = env.outLux * 0.35 * (1 - 0.7 * a.curtain / 100) + 30 * a.light;
    n.lx.lux += (lT - n.lx.lux) * (1 - Math.exp(-dtSim / 70));
    // CO₂
    var cT;
    if (s > 0.08 || a.light > 20) cT = a.light > 20 ? 385 : 425;
    else cT = 420 + 190;
    cT = 420 + (cT - 420) * (1 - 0.72 * a.fan);
    n.aq.co2 += (cT - n.aq.co2) * (1 - Math.exp(-dtSim / 150));
    var wob = 0.5 + 0.5 * Math.sin(sim.hour * 1.7 + sim.day);
    n.aq.tvoc = 0.07 + 0.05 * wob;
    n.aq.hcho = 0.011 + 0.006 * wob;
    n.aq.voc = 0.12 + 0.06 * wob;
    n.aq.aqi = clamp(18 + (n.aq.co2 - 380) * 0.035 + n.aq.tvoc * 22, 8, 160);
    // 土壤：蒸散下降，滴灌上升（只补低于上限-3% 的畦）
    var decay = 0.0006 * (1 + 1.6 * s + 0.025 * Math.max(0, n.th.temp - 18));
    ['sm1', 'sm2', 'sm3'].forEach(function (k) {
      var b = n[k];
      if (a.pump > 0.5 && b.soil < P.SOIL_HI - 3) b.soil += 0.03 * dtSim;
      b.soil = clamp(b.soil - decay * dtSim, 22, 88);
      b.temp += (12 + 0.45 * n.th.temp - b.temp) * (1 - Math.exp(-dtSim / 420));
    });
    // 水位：水泵抽水
    if (a.pump > 0.5) n.wl.water = Math.max(5, n.wl.water - 0.008 * dtSim);
    // 水温：受棚温与加热棒影响
    var wT = 15 + 0.35 * (n.th.temp - 20) + 7 * a.heat;
    n.wl.temp += (wT - n.wl.temp) * (1 - Math.exp(-dtSim / 120));
  }

  function autoControl() {
    var a = sim.act, c = sim.ctrl, n = sim.nodes;
    var minSoil = Math.min(n.sm1.soil, n.sm2.soil, n.sm3.soil);
    // 风扇（温度 / 湿度 / CO₂）
    if (n.th.temp > P.TEMP_HI - 0.3 || n.th.humi > P.HUMI_HI || n.aq.co2 > 1500) c.fan = true;
    else if (n.th.temp < P.TEMP_HI - 1.2 && n.th.humi < P.HUMI_HI - 5 && n.aq.co2 < 1350) c.fan = false;
    // 加热棒
    if (n.th.temp < P.TEMP_LO + 0.3) c.heat = true;
    else if (n.th.temp > P.TEMP_LO + 8.5) c.heat = false;
    // 补光灯（滞回：< 2100 lx 开 80%，> 3200 lx 关）
    if (n.lx.lux < P.LIGHT_LO * 1.05 && c.light < 5) c.light = 80;
    else if (n.lx.lux > P.LIGHT_LO * 1.6) c.light = 0;
    // 水泵（缺水开，全部回到 67% 停；水位过低强制停泵）
    if (n.wl.water < P.WATER_LO) c.pump = false;
    else if (minSoil < P.SOIL_LO && !c.pump) c.pump = true;
    else if (minSoil > P.SOIL_HI - 3 && c.pump) c.pump = false;
    // 遮阳帘
    if (n.lx.lux > P.LIGHT_HI || (n.th.temp > P.TEMP_HI + 1.0 && c.curtain < 50)) c.curtain = 100;
    else if (n.lx.lux < 600 || n.th.temp < P.TEMP_LO + 1.0) c.curtain = 0;
  }

  function applyAct(dtSim) {
    var a = sim.act, c = sim.ctrl;
    function approach(cur, tgt, rate) {
      var d = tgt - cur, m = rate * dtSim;
      return cur + (Math.abs(d) <= m ? d : (d > 0 ? m : -m));
    }
    a.fan = approach(a.fan, c.fan ? 1 : 0, 0.02);
    a.heat = approach(a.heat, c.heat ? 1 : 0, 0.02);
    a.pump = approach(a.pump, c.pump ? 1 : 0, 0.02);
    a.light = approach(a.light, c.light, 0.5);
    a.curtain = approach(a.curtain, c.curtain, 0.7);
  }

  // ---------------- 告警计算 ----------------
  function computeAlarms(n) {
    var list = [];
    function add(node, key, level, short, text) { list.push({ node: node, key: node + '_' + key, level: level, short: short, text: text }); }
    if (n.th.temp > P.TEMP_HI) add('TH-01', 'TEMP_HI', 'critical', '温度过高', '空气温度 ' + fmt1(n.th.temp) + '℃ > 上限 ' + P.TEMP_HI + '℃');
    if (n.th.temp < P.TEMP_LO) add('TH-01', 'TEMP_LO', 'major', '温度过低', '空气温度 ' + fmt1(n.th.temp) + '℃ < 下限 ' + P.TEMP_LO + '℃');
    if (n.th.humi > P.HUMI_HI) add('TH-01', 'HUMI_HI', 'minor', '湿度过高', '空气湿度 ' + Math.round(n.th.humi) + '% > 上限 ' + P.HUMI_HI + '%');
    if (n.th.humi < P.HUMI_LO) add('TH-01', 'HUMI_LO', 'minor', '湿度过低', '空气湿度 ' + Math.round(n.th.humi) + '% < 下限 ' + P.HUMI_LO + '%');
    if (n.lx.lux < P.LIGHT_LO) add('LX-01', 'LIGHT_LO', 'minor', '光照不足', '光照 ' + fmtLux(n.lx.lux) + ' lx < 下限 ' + P.LIGHT_LO + ' lx');
    if (n.lx.lux > P.LIGHT_HI) add('LX-01', 'LIGHT_HI', 'minor', '光照过强', '光照 ' + fmtLux(n.lx.lux) + ' lx > 上限 ' + P.LIGHT_HI + ' lx');
    if (n.aq.co2 > 1500) add('AQ-01', 'CO2_HI', 'minor', 'CO₂ 偏高', 'CO₂ ' + Math.round(n.aq.co2) + ' ppm > 1500 ppm');
    if (n.aq.aqi > 100) add('AQ-01', 'AQI_HI', 'minor', '空气质量异常', 'AQI ' + Math.round(n.aq.aqi) + ' > 100');
    if (n.aq.tvoc > 0.6) add('AQ-01', 'TVOC_HI', 'minor', 'TVOC 偏高', 'TVOC ' + fmt1(n.aq.tvoc) + ' mg/m³ > 0.6');
    [['sm1', 'SM-01'], ['sm2', 'SM-02'], ['sm3', 'SM-03']].forEach(function (p) {
      var b = n[p[0]], id = p[1];
      if (b.soil < P.SOIL_LO) add(id, 'SOIL_LO', 'major', '土壤缺水', '土壤湿度 ' + Math.round(b.soil) + '% < 下限 ' + P.SOIL_LO + '%');
      if (b.soil > P.SOIL_HI) add(id, 'SOIL_HI', 'minor', '土壤过湿', '土壤湿度 ' + Math.round(b.soil) + '% > 上限 ' + P.SOIL_HI + '%');
    });
    if (n.wl.water < P.WATER_LO) add('WL-01', 'WATER_LO', 'major', '水位过低', '水位 ' + Math.round(n.wl.water) + '% < 下限 ' + P.WATER_LO + '%');
    if (n.wl.water > P.WATER_HI) add('WL-01', 'WATER_HI', 'minor', '水位过高', '水位 ' + Math.round(n.wl.water) + '% > 上限 ' + P.WATER_HI + '%');
    return list;
  }

  // ---------------- 实机状态解析 ----------------
  function parseStatusText(raw) {
    if (!raw || raw.indexOf('temp=') !== 0) return null;
    var map = {};
    String(raw).split(',').forEach(function (p) {
      var i = p.indexOf('=');
      if (i > 0) map[p.slice(0, i).trim()] = p.slice(i + 1).trim();
    });
    function num(k) { var v = Number(map[k]); return (map[k] === undefined || map[k] === '' || isNaN(v)) ? null : v; }
    return {
      temp: num('temp'), humi: num('humi'), lux: num('lux'), tvoc: num('tvoc'), co2: num('co2'),
      hcho: num('hcho'), voc: num('voc'), aqi: num('aqi'), soil: num('soil'), water: num('water'),
      pump: num('pump') || 0, fan: num('fan') || 0, heat: num('heat') || 0, light: num('light') || 0,
      lbri: num('lbri') || 0, curtain: num('curtain') || 0, mode: map.mode || '', alarm: num('alarm') || 0
    };
  }
  function realFresh() {
    return !!(sim.mode === 'real' && real.status && (Date.now() - real.at) < 12000);
  }
  function ensureMqtt() {
    if (real.mq) return;
    if (!GH.MqttLite) { real.error = 'MQTT 库未加载'; return; }
    var c = { host: '101.132.249.184', port: 8083, path: '/mqtt', username: 'manager', password: '123456789Bqh', keepalive: 60 };
    try {
      var saved = JSON.parse(global.localStorage.getItem('gh_web_cfg_v1') || 'null');
      if (saved && saved.host) {
        c.host = saved.host; c.port = saved.port || c.port; c.path = saved.path || c.path;
        if (saved.username) c.username = saved.username;
        if (saved.password) c.password = saved.password;
      }
    } catch (e) { /* ignore */ }
    var mq = new GH.MqttLite(c);
    real.mq = mq;
    mq.on('state', function (s, err) {
      real.connected = (s === 'online');
      if (s === 'online') real.error = '';
      else if (s === 'offline' && err) real.error = err;
    });
    mq.on('message', function (topic, payload) {
      if (topic !== 'dev/greenhouse/status') return;
      var st = parseStatusText(payload);
      if (st) { real.status = st; real.at = Date.now(); real.error = ''; }
    });
    mq.subscribe(['dev/greenhouse/status']);
    mq.connect();
  }

  // ---------------- 显示状态合成（仿真 / 实机） ----------------
  function composeDisplay() {
    var n = sim.nodes, env = sim.env;
    var nodes = {
      th: { temp: n.th.temp, humi: n.th.humi },
      lx: { lux: n.lx.lux },
      aq: { co2: n.aq.co2, tvoc: n.aq.tvoc, hcho: n.aq.hcho, voc: n.aq.voc, aqi: n.aq.aqi },
      sm1: { soil: n.sm1.soil, temp: n.sm1.temp },
      sm2: { soil: n.sm2.soil, temp: n.sm2.temp },
      sm3: { soil: n.sm3.soil, temp: n.sm3.temp },
      wl: { water: n.wl.water, temp: n.wl.temp },
      wx: { temp: env.outTemp, humi: env.outHumi, lux: env.outLux, wind: env.wind }
    };
    var act = { pump: sim.act.pump, fan: sim.act.fan, heat: sim.act.heat, light: sim.act.light, curtain: sim.act.curtain };
    var fresh = realFresh(), realNodes = {};
    if (sim.mode === 'real' && fresh && real.status) {
      var st = real.status;
      if (st.temp !== null) nodes.th.temp = st.temp;
      if (st.humi !== null) nodes.th.humi = st.humi;
      if (st.lux !== null) nodes.lx.lux = st.lux;
      if (st.co2 !== null) nodes.aq.co2 = st.co2;
      if (st.tvoc !== null) nodes.aq.tvoc = st.tvoc;
      if (st.hcho !== null) nodes.aq.hcho = st.hcho;
      if (st.voc !== null) nodes.aq.voc = st.voc;
      if (st.aqi !== null) nodes.aq.aqi = st.aqi;
      if (st.soil !== null) {
        nodes.sm2.soil = st.soil;
        nodes.sm1.soil = clamp(st.soil - 3, 10, 100);
        nodes.sm3.soil = clamp(st.soil + 2, 10, 100);
      }
      if (st.water !== null) nodes.wl.water = st.water;
      act.pump = st.pump ? 1 : 0;
      act.fan = st.fan ? 1 : 0;
      act.heat = st.heat ? 1 : 0;
      act.light = st.light ? (st.lbri || 80) : 0;
      act.curtain = st.curtain || 0;
      realNodes = { 'GW-01': 1, 'TH-01': 1, 'LX-01': 1, 'AQ-01': 1, 'SM-02': 1, 'WL-01': 1 };
    }
    var alarms = computeAlarms(nodes);
    var byNode = {}, alarmText = {};
    alarms.forEach(function (a) {
      var cur = byNode[a.node];
      if (a.level === 'minor') { if (!cur) byNode[a.node] = 'warn'; }
      else byNode[a.node] = 'alarm';
      if (!alarmText[a.node]) alarmText[a.node] = [];
      alarmText[a.node].push(a.short);
    });
    var gwOnline = sim.mode === 'sim' ? true : fresh;
    if (sim.mode === 'real' && !fresh) { byNode['GW-01'] = 'warn'; alarmText['GW-01'] = ['等待实机上报']; }
    return {
      nodes: nodes, act: act, alarms: alarms, byNode: byNode, alarmText: alarmText,
      realFresh: fresh, realNodes: realNodes, gwOnline: gwOnline, env: env, hour: sim.hour
    };
  }

  // ---------------- 事件记录（告警 / 恢复 / 自动控制动作） ----------------
  function logTransitions(d) {
    var prevA = sim.prevAlarms || {}, curA = {};
    d.alarms.forEach(function (a) {
      curA[a.key] = a;
      if (!prevA[a.key]) pushEvent('alarm', a.short + ' · ' + a.node + '：' + a.text);
    });
    Object.keys(prevA).forEach(function (k) {
      if (!curA[k]) pushEvent('ok', '恢复正常 · ' + prevA[k].node + '：' + prevA[k].short + '已解除');
    });
    sim.prevAlarms = curA;

    var now = {
      pump: d.act.pump > 0.5, fan: d.act.fan > 0.5, heat: d.act.heat > 0.5,
      light: d.act.light > 3, curtain: d.act.curtain > 50
    };
    if (sim.suppressAct) { sim.suppressAct = false; sim.prevAct = now; return; }
    var pa = sim.prevAct || { pump: false, fan: false, heat: false, light: false, curtain: false };
    var n = d.nodes;
    var minSoil = Math.min(n.sm1.soil, n.sm2.soil, n.sm3.soil);
    if (!pa.pump && now.pump) pushEvent('act', '自动控制：土壤湿度 ' + Math.round(minSoil) + '% < 下限 ' + P.SOIL_LO + '% → 启动水泵滴灌补水');
    if (pa.pump && !now.pump) {
      pushEvent('act', '自动控制：各畦土壤湿度回升至 ' + Math.round(minSoil) + '% → 停止灌溉');
    }
    if (!pa.fan && now.fan) {
      var cause = n.th.temp > P.TEMP_HI - 0.3
        ? '棚内温度 ' + fmt1(n.th.temp) + '℃ 达到通风阈值（上限 ' + P.TEMP_HI + '℃）'
        : (n.th.humi > P.HUMI_HI ? '空气湿度 ' + Math.round(n.th.humi) + '% > 上限 ' + P.HUMI_HI + '%' : 'CO₂ ' + Math.round(n.aq.co2) + ' ppm 偏高');
      pushEvent('act', '自动控制：' + cause + ' → 启动风扇通风降温');
    }
    if (pa.fan && !now.fan) pushEvent('act', '自动控制：棚内温度回落至 ' + fmt1(n.th.temp) + '℃ → 关闭风扇');
    if (!pa.heat && now.heat) pushEvent('act', '自动控制：空气温度 ' + fmt1(n.th.temp) + '℃ < 下限 ' + P.TEMP_LO + '℃ → 启动加热棒保温');
    if (pa.heat && !now.heat) pushEvent('act', '自动控制：温度回升至 ' + fmt1(n.th.temp) + '℃ → 关闭加热棒');
    if (!pa.light && now.light) pushEvent('act', '自动控制：光照 ' + fmtLux(n.lx.lux) + ' lx < 下限 ' + P.LIGHT_LO + ' lx → 开启补光灯 80%');
    if (pa.light && !now.light) pushEvent('act', '自动控制：光照恢复至 ' + fmtLux(n.lx.lux) + ' lx → 关闭补光灯');
    if (!pa.curtain && now.curtain) {
      var why = n.th.temp > P.TEMP_HI + 1.0 && n.lx.lux <= P.LIGHT_HI ? ('棚内温度 ' + fmt1(n.th.temp) + '℃ 超过上限') : ('光照 ' + fmtLux(n.lx.lux) + ' lx > 上限 ' + P.LIGHT_HI + ' lx');
      pushEvent('act', '自动控制：' + why + ' → 展开遮阳帘遮阳降温');
    }
    if (pa.curtain && !now.curtain) pushEvent('act', '自动控制：光照 / 温度回落 → 收起遮阳帘');
    sim.prevAct = now;
  }

  function buildDisplay() {
    var d = composeDisplay();
    if (sim.mode === 'sim') logTransitions(d);
    return d;
  }

  // ---------------- 场景切换 ----------------
  function applyScene(id, fromAuto) {
    var sc = SCENES[id];
    if (!sc) return;
    sim.sceneId = id;
    sim.preset = fromAuto ? 'auto' : id;
    sim.autoT = 0;
    sim.paused = false;
    sim.hour = sc.hour;
    var i = sc.init;
    sim.nodes.th = { temp: i.th[0], humi: i.th[1] };
    sim.nodes.lx = { lux: i.lx };
    sim.nodes.aq = { co2: i.aq[0], tvoc: i.aq[1], hcho: i.aq[2], voc: i.aq[3], aqi: i.aq[4] };
    sim.nodes.sm1 = { soil: i.sm[0][1], temp: i.sm[0][0] };
    sim.nodes.sm2 = { soil: i.sm[1][1], temp: i.sm[1][0] };
    sim.nodes.sm3 = { soil: i.sm[2][1], temp: i.sm[2][0] };
    sim.nodes.wl = { water: i.wl[0], temp: i.wl[1] };
    sim.act = { pump: i.act.pump, fan: i.act.fan, heat: i.act.heat, light: i.act.light, curtain: i.act.curtain };
    sim.ctrl = { fan: false, heat: false, pump: false, light: 0, curtain: 0 };
    sim.suppressAct = true;
    sim.prevAlarms = {};
    if (sim.mode === 'real') setMode('sim', true);
    computeEnv();
    pushEvent('scene', (fromAuto ? '自动演示 ' + (sim.autoIdx + 1) + '/' + AUTO_ORDER.length + ' · ' : '切换场景 · ') + sc.name + '（' + sc.time + '）：' + sc.desc);
    if (!fromAuto) resetCamera(false);
    syncHudNow();
  }

  // ============================================================
  //  Three.js 场景
  // ============================================================
  var renderer, scene, camera, controls, canvasEl, labelLayer;
  var world = {};
  var labelsOn = true, linksOn = true;
  var camAnim = null;
  var pickables = [];
  var labelDefs = [];
  var _v = null, _mouse = null, _ray = null;

  function init3d() {
    try { _v = new THREE.Vector3(); _mouse = new THREE.Vector2(); _ray = new THREE.Raycaster(); } catch (e) { showFallback('Three.js 未加载：请确认 assets/vendor/three.min.js 存在'); return false; }
    canvasEl = byId('gl');
    labelLayer = byId('labels');
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    } catch (e) {
      showFallback('WebGL 初始化失败：' + (e && e.message ? e.message : e));
      return false;
    }
    if (!renderer) { showFallback('当前环境不支持 WebGL'); return false; }
    renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
    renderer.setSize(global.innerWidth, global.innerHeight, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x081a14, 0.0062);

    camera = new THREE.PerspectiveCamera(40, global.innerWidth / global.innerHeight, 0.1, 420);
    camera.position.set(8.8, 10.2, 21.0);

    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.target.set(-0.5, 1.35, 0.4);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 4.0;
    controls.maxDistance = 48;
    controls.minPolarAngle = 0.12;
    controls.maxPolarAngle = Math.PI * 0.492;
    controls.rotateSpeed = 0.75;
    controls.zoomSpeed = 0.85;
    controls.panSpeed = 0.7;
    controls.update();
    controls.addEventListener('start', function () { camAnim = null; });

    buildWorld();
    global.addEventListener('resize', onResize);
    bindCanvasPick();
    return true;
  }

  function showFallback(msg) {
    var el = byId('fallback');
    if (!el) return;
    el.hidden = false;
    if (msg) byId('fallback-msg').textContent = msg + '（请使用 Chrome / Edge 打开，或在浏览器设置中开启硬件加速后重试。）';
  }

  function onResize() {
    if (!renderer) return;
    var w = global.innerWidth, h = global.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }

  // ---------------- 几何 / 材质小工具 ----------------
  function cyl(rt, rb, h, seg, mat, x, y, z) {
    var m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
    m.position.set(x, y, z); m.castShadow = true;
    return m;
  }
  function box(w, h, d, mat, x, y, z) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.castShadow = true;
    return m;
  }
  function pipeBetween(p1, p2, r, mat, seg) {
    var dir = new THREE.Vector3().subVectors(p2, p1);
    var len = dir.length();
    var mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg || 7), mat);
    mesh.position.copy(p1).add(p2).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    mesh.castShadow = true;
    return mesh;
  }
  function archShellGeometry(a, b, y0, z0, z1, segT, segZ) {
    segT = segT || 36; segZ = segZ || 1;
    var pos = [], uv = [], idx = [];
    for (var iz = 0; iz <= segZ; iz++) {
      var z = z0 + (z1 - z0) * iz / segZ;
      for (var it = 0; it <= segT; it++) {
        var th = Math.PI * it / segT;
        pos.push(a * Math.cos(th), y0 + b * Math.sin(th), z);
        uv.push(it / segT, iz / segZ);
      }
    }
    var row = segT + 1;
    for (var j = 0; j < segZ; j++) {
      for (var i = 0; i < segT; i++) {
        var a0 = j * row + i, b0 = a0 + 1, c0 = a0 + row, d0 = c0 + 1;
        idx.push(a0, c0, b0, b0, c0, d0);
      }
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
  function gableGeometry(a, b, y0) {
    var s = new THREE.Shape();
    s.moveTo(-a, 0);
    s.lineTo(-a, y0);
    for (var i = 0; i <= 24; i++) {
      var th = Math.PI - Math.PI * i / 24;
      s.lineTo(a * Math.cos(th), y0 + b * Math.sin(th));
    }
    s.lineTo(a, 0);
    s.lineTo(-a, 0);
    return new THREE.ShapeGeometry(s);
  }

  function soilTexture() {
    var c = document.createElement('canvas'); c.width = 128; c.height = 128;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#d6d6d6'; ctx.fillRect(0, 0, 128, 128);
    for (var i = 0; i < 900; i++) {
      var x = Math.random() * 128, y = Math.random() * 128, r = Math.random() * 2.2 + 0.4;
      ctx.fillStyle = Math.random() < 0.55 ? 'rgba(20,14,8,' + (0.10 + Math.random() * 0.28) + ')' : 'rgba(255,255,255,' + (0.06 + Math.random() * 0.18) + ')';
      ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
    }
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 10);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }
  function glowTexture() {
    var c = document.createElement('canvas'); c.width = 64; c.height = 64;
    var ctx = c.getContext('2d');
    var g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.5)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }

  var MAT = {};
  function initMaterials() {
    MAT.metal = new THREE.MeshStandardMaterial({ color: 0x9db4ac, roughness: 0.38, metalness: 0.72 });
    MAT.metalDark = new THREE.MeshStandardMaterial({ color: 0x31453f, roughness: 0.55, metalness: 0.55 });
    MAT.glass = new THREE.MeshStandardMaterial({ color: 0xa6dccf, roughness: 0.18, metalness: 0, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false, emissive: 0x0c352c, emissiveIntensity: 0.3 });
    MAT.glassPanel = new THREE.MeshStandardMaterial({ color: 0xa6dccf, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false });
    MAT.glassSide = new THREE.MeshStandardMaterial({ color: 0xa6dccf, roughness: 0.2, metalness: 0, transparent: true, opacity: 0.045, side: THREE.DoubleSide, depthWrite: false });
    MAT.white = new THREE.MeshStandardMaterial({ color: 0xe9f2ee, roughness: 0.55, metalness: 0.05 });
    MAT.dark = new THREE.MeshStandardMaterial({ color: 0x1b2b26, roughness: 0.7, metalness: 0.2 });
    MAT.soilTex = soilTexture();
    MAT.bedFrame = new THREE.MeshStandardMaterial({ color: 0x8ea49c, roughness: 0.85, metalness: 0.1 });
    MAT.leaf = new THREE.MeshStandardMaterial({ color: 0x2fa867, roughness: 0.55, metalness: 0.02, emissive: 0x0b3d26, emissiveIntensity: 0.26 });
    MAT.stem = new THREE.MeshStandardMaterial({ color: 0x2d7a52, roughness: 0.8 });
    MAT.tankFrame = new THREE.MeshStandardMaterial({ color: 0x8aa4ad, roughness: 0.4, metalness: 0.65 });
    MAT.tankGlass = new THREE.MeshStandardMaterial({ color: 0xa8d8e4, roughness: 0.1, metalness: 0, transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false });
    MAT.water = new THREE.MeshStandardMaterial({ color: 0x0fb0e6, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.86, emissive: 0x0a5872, emissiveIntensity: 0.5, depthWrite: false });
    MAT.leaf.receiveShadow = false;
  }

  // ---------------- 场景构建 ----------------
  function buildWorld() {
    initMaterials();
    buildLightsSky();
    buildGround();
    buildGreenhouse();
    buildBeds();
    buildTank();
    buildGateway();
    buildTH();
    buildLux();
    buildAir();
    buildSoilProbes();
    buildWaterNode();
    buildWeather();
    buildFan();
    buildGrowLights();
    buildCurtain();
    buildPumpAndPipes();
    buildCloudAndLinks();
    buildTrees();
    buildMarkers();
  }

  function buildLightsSky() {
    world.hemi = new THREE.HemisphereLight(0xa6d9ff, 0x15342a, 0.62);
    scene.add(world.hemi);

    var sun = new THREE.DirectionalLight(0xfff0cf, 1.2);
    sun.position.set(-8, 20, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -16; sun.shadow.camera.right = 16;
    sun.shadow.camera.top = 16; sun.shadow.camera.bottom = -16;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 70;
    sun.shadow.bias = -0.0007;
    sun.shadow.normalBias = 0.02;
    scene.add(sun);
    scene.add(sun.target);
    world.sun = sun;

    // 太阳光晕
    var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffe6b0, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }));
    sp.scale.set(9, 9, 1);
    scene.add(sp);
    world.sunSprite = sp;

    // 天空球（Canvas 渐变）
    var c = document.createElement('canvas'); c.width = 16; c.height = 256;
    var tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    var sky = new THREE.Mesh(new THREE.SphereGeometry(160, 32, 20), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false }));
    sky.renderOrder = -10;
    scene.add(sky);
    world.skyTex = tex; world.skyCanvas = c; world.skyCtx = c.getContext('2d'); world.lastDay = -1;

    // 星空
    var sN = 480, sPos = new Float32Array(sN * 3);
    var rng = mulberry32(424242);
    for (var i = 0; i < sN; i++) {
      var az = rng() * Math.PI * 2, el = Math.asin(rng() * 0.92 + 0.02);
      var r = 140;
      sPos[i * 3] = r * Math.cos(el) * Math.cos(az);
      sPos[i * 3 + 1] = r * Math.sin(el);
      sPos[i * 3 + 2] = r * Math.cos(el) * Math.sin(az);
    }
    var sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    var stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xd6ecff, size: 0.55, transparent: true, opacity: 0.5, depthWrite: false, fog: false, sizeAttenuation: true }));
    stars.renderOrder = -9;
    scene.add(stars);
    world.stars = stars;
    updateSky(0.9);
  }

  function updateSky(day) {
    var top = mixHex(0x02060f, 0x0a2838, day);
    var mid = mixHex(0x040d15, 0x0d3634, day);
    var bot = mixHex(0x07140f, 0x184a3e, day);
    var ctx = world.skyCtx, c = world.skyCanvas;
    var grd = ctx.createLinearGradient(0, 0, 0, c.height);
    grd.addColorStop(0, hexCss(top));
    grd.addColorStop(0.55, hexCss(mid));
    grd.addColorStop(1, hexCss(bot));
    ctx.fillStyle = grd; ctx.fillRect(0, 0, c.width, c.height);
    world.skyTex.needsUpdate = true;
    if (scene.fog) scene.fog.color.setHex(mixHex(0x04110d, 0x123c32, day));
    if (world.shade) world.shade.material.color.setHex(mixHex(0x0f1a17, 0x1c2e28, day));
  }

  function buildGround() {
    var ground = new THREE.Mesh(
      new THREE.PlaneGeometry(180, 180),
      new THREE.MeshStandardMaterial({ color: 0x081712, roughness: 1, metalness: 0 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    ground.receiveShadow = true;
    scene.add(ground);

    var grid = new THREE.GridHelper(180, 90, 0x246650, 0x123528);
    grid.position.y = -0.03;
    grid.material.transparent = true;
    grid.material.opacity = 0.36;
    grid.material.depthWrite = false;
    scene.add(grid);
  }

  function buildGreenhouse() {
    var W = 4.5, WALL = 2.4, B = 2.8;
    var g = new THREE.Group();
    scene.add(g);

    // 地坪与走道
    var slab = box(9.7, 0.06, 17.8, new THREE.MeshStandardMaterial({ color: 0x18271f, roughness: 0.95 }), 0, -0.03, 0);
    slab.receiveShadow = true; g.add(slab);
    var aisleMat = new THREE.MeshStandardMaterial({ color: 0x2a3d35, roughness: 0.9 });
    [-1.35, 1.35].forEach(function (x) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.02, 15.4), aisleMat);
      m.position.set(x, 0.012, 0); m.receiveShadow = true; g.add(m);
    });
    [-4.02, 4.02].forEach(function (x) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.02, 15.8), aisleMat);
      m.position.set(x, 0.012, 0); m.receiveShadow = true; g.add(m);
    });

    // 拱架（7 榀）
    [-8.5, -5.667, -2.833, 0, 2.833, 5.667, 8.5].forEach(function (z) {
      [-W, W].forEach(function (x) { g.add(cyl(0.055, 0.065, WALL, 8, MAT.metal, x, WALL / 2, z)); });
      var pts = [];
      for (var i = 0; i <= 28; i++) {
        var th = Math.PI * i / 28;
        pts.push(new THREE.Vector3(W * Math.cos(th), WALL + B * Math.sin(th), z));
      }
      var rib = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 44, 0.055, 6, false), MAT.metal);
      rib.castShadow = true; g.add(rib);
    });

    // 纵向拉杆（拱顶 3 道 + 檐口 + 地梁）
    [Math.PI * 0.25, Math.PI * 0.5, Math.PI * 0.75].forEach(function (th) {
      var x = W * Math.cos(th), y = WALL + B * Math.sin(th);
      g.add(pipeBetween(new THREE.Vector3(x, y, -8.5), new THREE.Vector3(x, y, 8.5), 0.036, MAT.metal));
    });
    [-W, W].forEach(function (x) {
      g.add(pipeBetween(new THREE.Vector3(x, WALL, -8.5), new THREE.Vector3(x, WALL, 8.5), 0.05, MAT.metal));
      g.add(pipeBetween(new THREE.Vector3(x, 0.07, -8.5), new THREE.Vector3(x, 0.07, 8.5), 0.055, MAT.metal));
    });

    // 覆盖膜（拱面 + 侧墙 + 山墙）
    var cover = new THREE.Mesh(archShellGeometry(W, B, WALL, -8.5, 8.5, 40, 1), MAT.glass);
    cover.renderOrder = 2; g.add(cover);
    var sideGeo = new THREE.PlaneGeometry(17, WALL);
    [W, -W].forEach(function (x) {
      var m = new THREE.Mesh(sideGeo, MAT.glassSide);
      m.rotation.y = Math.PI / 2; m.position.set(x, WALL / 2, 0); m.renderOrder = 2; g.add(m);
    });
    var gableGeo = gableGeometry(W, B, WALL);
    [-8.5, 8.5].forEach(function (z) {
      var m = new THREE.Mesh(gableGeo, MAT.glassSide);
      m.position.z = z; m.renderOrder = 2; g.add(m);
    });

    // 前门门框（+z）
    var dx = 2.9;
    g.add(box(0.07, 2.06, 0.07, MAT.metalDark, dx - 0.52, 1.03, 8.52));
    g.add(box(0.07, 2.06, 0.07, MAT.metalDark, dx + 0.52, 1.03, 8.52));
    g.add(box(1.11, 0.07, 0.07, MAT.metalDark, dx, 2.06, 8.52));
    var door = new THREE.Mesh(new THREE.PlaneGeometry(0.97, 1.99), MAT.glassPanel);
    door.position.set(dx, 1.0, 8.515); door.renderOrder = 2; g.add(door);

    // 棚内小告示牌（地面标识线）——略
  }

  function buildBeds() {
    world.beds = [];
    var bedGeo = new THREE.BoxGeometry(1.75, 0.34, 13);
    [-2.7, 0, 2.7].forEach(function (bx) {
      var frame = new THREE.Mesh(bedGeo, MAT.bedFrame);
      frame.position.set(bx, 0.17, 0);
      frame.castShadow = true; frame.receiveShadow = true;
      scene.add(frame);
      var sm = new THREE.MeshStandardMaterial({ color: 0x6f5034, map: MAT.soilTex, roughness: 1, metalness: 0 });
      var soil = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.07, 12.86), sm);
      soil.position.set(bx, 0.345, 0);
      soil.receiveShadow = true;
      scene.add(soil);
      world.beds.push({ mat: sm, soil: soil });
    });

    // 作物（InstancedMesh：茎 + 叶片）
    var rng = mulberry32(20261228);
    var plants = [];
    [-2.7, 0, 2.7].forEach(function (bx) {
      [-0.52, 0, 0.52].forEach(function (dx) {
        for (var i = 0; i < 15; i++) {
          plants.push({
            x: bx + dx + (rng() - 0.5) * 0.1,
            z: -6.02 + i * 0.86 + (rng() - 0.5) * 0.16,
            h: 0.24 + rng() * 0.16,
            seed: rng()
          });
        }
      });
    });
    var leavesPer = 5;
    var stemMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.016, 0.026, 1, 5), MAT.stem, plants.length);
    var leafMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 4), MAT.leaf, plants.length * leavesPer);
    var dummy = new THREE.Object3D();
    var yBase = 0.385;
    var li = 0;
    var upY = new THREE.Vector3(0, 1, 0), zAxis = new THREE.Vector3(0, 0, 1);
    plants.forEach(function (p, pi) {
      dummy.position.set(p.x, yBase + p.h / 2, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, p.h, 1);
      dummy.updateMatrix();
      stemMesh.setMatrixAt(pi, dummy.matrix);
      for (var k = 0; k < leavesPer; k++) {
        var ang = k * 2.513 + p.seed * 6.28 + rng() * 0.5;
        var tilt = 0.5 + rng() * 0.55;
        var len = 0.24 + rng() * 0.14;
        var dir = new THREE.Vector3(Math.cos(ang) * Math.cos(tilt), Math.sin(tilt), Math.sin(ang) * Math.cos(tilt));
        var q = new THREE.Quaternion().setFromAxisAngle(upY, -ang)
          .multiply(new THREE.Quaternion().setFromAxisAngle(zAxis, tilt));
        dummy.position.set(p.x + dir.x * len * 0.8, yBase + p.h + dir.y * len * 0.8, p.z + dir.z * len * 0.8);
        dummy.quaternion.copy(q);
        dummy.scale.set(len, 0.032, len * 0.46);
        dummy.updateMatrix();
        leafMesh.setMatrixAt(li++, dummy.matrix);
      }
    });
    stemMesh.instanceMatrix.needsUpdate = true;
    leafMesh.instanceMatrix.needsUpdate = true;
    stemMesh.castShadow = false; leafMesh.castShadow = false;
    scene.add(stemMesh); scene.add(leafMesh);
  }

  function buildTank() {
    var cx = 3.3, cz = 6.8, w = 1.04, d = 1.04, H = 1.78;
    // 底座与立柱
    scene.add(box(w + 0.12, 0.08, d + 0.12, MAT.metalDark, cx, 0.04, cz));
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (s) {
      scene.add(box(0.055, H, 0.055, MAT.tankFrame, cx + s[0] * w / 2, 0.08 + H / 2, cz + s[1] * d / 2));
    });
    [0.11, 0.08 + H - 0.03].forEach(function (y) {
      scene.add(box(w, 0.05, 0.05, MAT.tankFrame, cx, y, cz - d / 2));
      scene.add(box(w, 0.05, 0.05, MAT.tankFrame, cx, y, cz + d / 2));
      scene.add(box(0.05, 0.05, d, MAT.tankFrame, cx - w / 2, y, cz));
      scene.add(box(0.05, 0.05, d, MAT.tankFrame, cx + w / 2, y, cz));
    });
    // 透明侧板
    var pg = new THREE.PlaneGeometry(w - 0.06, H - 0.05);
    [[cx, cz + d / 2, 0], [cx, cz - d / 2, 0], [cx - w / 2, cz, Math.PI / 2], [cx + w / 2, cz, Math.PI / 2]].forEach(function (p) {
      var m = new THREE.Mesh(pg, MAT.tankGlass);
      m.position.set(p[0], 0.08 + H / 2, p[1]);
      m.rotation.y = p[2]; m.renderOrder = 2; scene.add(m);
    });
    // 顶盖
    scene.add(box(w + 0.08, 0.05, d + 0.08, MAT.tankFrame, cx, 0.08 + H + 0.02, cz));

    // 水体（单位高度，按水位缩放）
    var y0 = 0.11, range = 1.5;
    var water = new THREE.Mesh(new THREE.BoxGeometry(w - 0.14, 1, d - 0.14), MAT.water);
    water.position.set(cx, y0 + range * 0.35, cz);
    water.scale.y = range * 0.7;
    water.renderOrder = 1;
    scene.add(water);
    world.water = water; world.waterBaseY = y0; world.waterRange = range;

    // 刻度线
    [0.25, 0.5, 0.75].forEach(function (f) {
      var tick = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.014, 0.014), new THREE.MeshBasicMaterial({ color: 0xd8f0f5, transparent: true, opacity: 0.6 }));
      tick.position.set(cx + 0.36, y0 + range * f, cz + d / 2 + 0.03);
      scene.add(tick);
    });

    // 加热棒（水中）
    var heaterMat = new THREE.MeshStandardMaterial({ color: 0x6a3530, roughness: 0.35, metalness: 0.6, emissive: 0xff4a2a, emissiveIntensity: 0.12 });
    var heater = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.72, 10), heaterMat);
    heater.position.set(cx + 0.28, 0.5, cz - 0.26);
    scene.add(heater);
    scene.add(pipeBetween(new THREE.Vector3(cx + 0.28, 0.86, cz - 0.26), new THREE.Vector3(cx + 0.28, 1.86, cz - 0.26), 0.015, MAT.metalDark));
    world.heaterMat = heaterMat;

    // 气泡粒子
    var bN = 30, bPos = new Float32Array(bN * 3), bSpd = [];
    for (var i = 0; i < bN; i++) {
      bPos[i * 3] = cx + (Math.random() - 0.5) * 0.8;
      bPos[i * 3 + 1] = 0.14 + Math.random() * 0.9;
      bPos[i * 3 + 2] = cz + (Math.random() - 0.5) * 0.8;
      bSpd.push(0.25 + Math.random() * 0.45);
    }
    var bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
    var bubbles = new THREE.Points(bg, new THREE.PointsMaterial({ color: 0xffb199, size: 0.06, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    bubbles.visible = false;
    scene.add(bubbles);
    world.bubbles = bubbles; world.bubbleSpeed = bSpd;
  }

  function buildGateway() {
    var gx = -3.45, gz = 6.55;
    scene.add(box(1.18, 0.06, 0.7, MAT.metalDark, gx, 0.03, gz));
    var bodyMat = new THREE.MeshStandardMaterial({ color: 0xccd9d3, roughness: 0.45, metalness: 0.3 });
    scene.add(box(0.96, 1.5, 0.5, bodyMat, gx, 0.81, gz));
    // 前面板（+z）
    var fz = gz + 0.251;
    scene.add(box(0.8, 0.92, 0.02, new THREE.MeshStandardMaterial({ color: 0x14241f, roughness: 0.5, metalness: 0.3 }), gx, 1.06, fz));
    var screenMat = new THREE.MeshStandardMaterial({ color: 0x0a1b20, roughness: 0.25, metalness: 0.2, emissive: 0x35c9e8, emissiveIntensity: 0.85 });
    var screen = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.26, 0.014), screenMat);
    screen.position.set(gx, 1.32, fz + 0.014);
    scene.add(screen);
    world.screenMat = screenMat;
    // LED
    world.gwLeds = [];
    [0x3ce69c, 0x3ce69c, 0xf5b942, 0x35c9e8].forEach(function (c, i) {
      var m = new THREE.MeshStandardMaterial({ color: 0x0c211a, emissive: c, emissiveIntensity: 0.8 });
      var led = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), m);
      led.position.set(gx - 0.27 + i * 0.115, 0.76, fz + 0.02);
      scene.add(led);
      world.gwLeds.push(m);
    });
    // 散热栅格
    for (var k = 0; k < 3; k++) {
      var vent = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.018, 0.012), new THREE.MeshBasicMaterial({ color: 0x5f7d71, transparent: true, opacity: 0.6 }));
      vent.position.set(gx, 0.42 + k * 0.05, fz + 0.012);
      scene.add(vent);
    }
    // 天线 + 顶灯
    [-3.72, -3.2].forEach(function (ax, i) {
      scene.add(cyl(0.013, 0.016, 0.6, 6, MAT.metalDark, ax, 1.86, gz));
      var tipMat = new THREE.MeshStandardMaterial({ color: 0x0d2a20, emissive: i ? 0x35c9e8 : 0x3ce69c, emissiveIntensity: 1.2 });
      var tip = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), tipMat);
      tip.position.set(ax, 2.17, gz);
      scene.add(tip);
      world.gwLeds.push(tipMat);
    });
    // ESP-01S 模块小盒（侧面）
    scene.add(box(0.2, 0.14, 0.06, new THREE.MeshStandardMaterial({ color: 0x1d2f3a, roughness: 0.5, metalness: 0.3 }), gx - 0.36, 1.46, fz + 0.03));
  }

  function buildTH() {
    var x = 1.35, z = 0.8;
    scene.add(cyl(0.16, 0.2, 0.05, 14, MAT.metalDark, x, 0.025, z));
    scene.add(cyl(0.035, 0.045, 1.5, 8, MAT.metal, x, 0.75, z));
    for (var i = 0; i < 5; i++) {
      var r = 0.135 - i * 0.008;
      scene.add(cyl(r, r * 0.82, 0.028, 16, MAT.white, x, 1.38 + i * 0.055, z));
    }
    scene.add(cyl(0.06, 0.11, 0.05, 14, MAT.white, x, 1.67, z));
    scene.add(box(0.1, 0.025, 0.05, MAT.metal, x - 0.09, 1.42, z));
  }

  function buildLux() {
    var x = -1.35, z = 2.4;
    scene.add(cyl(0.14, 0.18, 0.05, 14, MAT.metalDark, x, 0.025, z));
    scene.add(cyl(0.03, 0.04, 2.3, 8, MAT.metal, x, 1.15, z));
    scene.add(cyl(0.11, 0.13, 0.05, 14, MAT.white, x, 2.32, z));
    var domeMat = new THREE.MeshStandardMaterial({ color: 0xe8fbff, roughness: 0.15, metalness: 0.05, emissive: 0x9fe8ff, emissiveIntensity: 0.55 });
    var dome = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
    dome.position.set(x, 2.345, z); dome.castShadow = true;
    scene.add(dome);
    scene.add(cyl(0.115, 0.115, 0.02, 16, MAT.metal, x, 2.348, z));
  }

  function buildAir() {
    var x = 1.35, z = -2.8;
    scene.add(cyl(0.12, 0.15, 0.04, 14, MAT.metalDark, x, 0.02, z));
    scene.add(cyl(0.025, 0.035, 1.42, 8, MAT.metal, x, 0.71, z));
    scene.add(box(0.22, 0.26, 0.13, new THREE.MeshStandardMaterial({ color: 0x24352f, roughness: 0.5, metalness: 0.3 }), x, 1.5, z));
    for (var k = 0; k < 3; k++) {
      var gr = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.014, 0.012), new THREE.MeshBasicMaterial({ color: 0x9fd8c4, transparent: true, opacity: 0.6 }));
      gr.position.set(x, 1.43 + k * 0.048, z + 0.072);
      scene.add(gr);
    }
    var led = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), new THREE.MeshStandardMaterial({ color: 0x0d2a20, emissive: 0x3ce69c, emissiveIntensity: 1.2 }));
    led.position.set(x + 0.075, 1.585, z + 0.07);
    scene.add(led);
  }

  function buildSoilProbes() {
    [[-2.7, -4.2], [0, -1.4], [2.7, 4.3]].forEach(function (p) {
      var x = p[0], z = p[1];
      scene.add(cyl(0.075, 0.085, 0.03, 12, MAT.metalDark, x, 0.392, z));
      scene.add(cyl(0.055, 0.065, 0.17, 12, MAT.white, x, 0.485, z));
      scene.add(cyl(0.062, 0.062, 0.025, 12, MAT.metal, x, 0.585, z));
      for (var k = -1; k <= 1; k++) {
        var pr = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.004, 0.26, 5), MAT.metal);
        pr.position.set(x + k * 0.038, 0.36, z + 0.07);
        pr.rotation.x = 0.5;
        pr.castShadow = false;
        scene.add(pr);
      }
      // 信号线沿畦面回到前端
      scene.add(pipeBetween(new THREE.Vector3(x + 0.05, 0.47, z), new THREE.Vector3(x + 0.05, 0.41, z + 0.4), 0.012, MAT.metalDark, 5));
      scene.add(pipeBetween(new THREE.Vector3(x + 0.05, 0.41, z + 0.4), new THREE.Vector3(x + 0.05, 0.41, 6.55), 0.012, MAT.metalDark, 5));
    });
  }

  function buildWaterNode() {
    var x = 3.3, z = 6.8, y = 1.985;
    scene.add(box(0.22, 0.16, 0.18, MAT.white, x, y, z));
    scene.add(cyl(0.01, 0.012, 0.26, 6, MAT.metalDark, x + 0.07, y + 0.19, z - 0.05));
    var led = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), new THREE.MeshStandardMaterial({ color: 0x0d2a20, emissive: 0x35c9e8, emissiveIntensity: 1.2 }));
    led.position.set(x - 0.07, y + 0.095, z + 0.06);
    scene.add(led);
    // 液位探头线：沿箱顶翻到前侧进入水中
    scene.add(pipeBetween(new THREE.Vector3(x - 0.09, y - 0.05, z + 0.1), new THREE.Vector3(x - 0.09, 1.93, z + 0.46), 0.012, MAT.metalDark, 5));
    scene.add(pipeBetween(new THREE.Vector3(x - 0.09, 1.93, z + 0.46), new THREE.Vector3(x - 0.09, 0.9, z + 0.46), 0.012, MAT.metalDark, 5));
    scene.add(pipeBetween(new THREE.Vector3(x - 0.09, 0.9, z + 0.46), new THREE.Vector3(x - 0.09, 0.7, z + 0.36), 0.012, MAT.metalDark, 5));
  }

  function buildWeather() {
    var x = -6.3, z = -5.4;
    scene.add(cyl(0.2, 0.25, 0.06, 14, MAT.metalDark, x, 0.03, z));
    scene.add(cyl(0.05, 0.065, 3.1, 8, MAT.metal, x, 1.55, z));
    scene.add(box(1.05, 0.045, 0.05, MAT.metal, x, 2.9, z));

    // 风杯（左端，可旋转）
    var cups = new THREE.Group();
    cups.position.set(x - 0.42, 2.98, z);
    cups.add(cyl(0.028, 0.028, 0.12, 8, MAT.metal, 0, -0.03, 0));
    for (var k = 0; k < 3; k++) {
      var a = k * 2.094;
      var arm = box(0.26, 0.024, 0.014, MAT.metal, Math.cos(a) * 0.13, 0.045, Math.sin(a) * 0.13);
      arm.rotation.y = -a; arm.castShadow = false;
      cups.add(arm);
      var cup = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), MAT.white);
      cup.position.set(Math.cos(a) * 0.27, 0.045, Math.sin(a) * 0.27);
      cup.rotation.y = -a;
      cups.add(cup);
    }
    scene.add(cups);
    world.cups = cups;

    // 百叶防辐射罩
    for (var i = 0; i < 4; i++) scene.add(cyl(0.135 - i * 0.008, 0.115 - i * 0.008, 0.03, 16, MAT.white, x, 2.12 + i * 0.055, z));
    // 小太阳能板
    var panel = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.03, 0.38), new THREE.MeshStandardMaterial({ color: 0x123a5e, roughness: 0.25, metalness: 0.5, emissive: 0x0a2a4a, emissiveIntensity: 0.45 }));
    panel.position.set(x + 0.42, 3.02, z); panel.rotation.z = 0.32; panel.castShadow = true;
    scene.add(panel);
    // 温湿度盒
    scene.add(box(0.14, 0.18, 0.1, MAT.white, x, 1.46, z));
    // 风速支杆
    scene.add(cyl(0.015, 0.015, 0.12, 6, MAT.metalDark, x - 0.42, 2.92, z));
  }

  function buildFan() {
    var g = new THREE.Group();
    g.position.set(0, 3.05, -8.3);
    scene.add(g);
    var frame = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.055, 10, 28), MAT.metalDark);
    frame.castShadow = true; g.add(frame);
    var inner = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.014, 6, 28), MAT.metal);
    g.add(inner);
    g.add(box(0.95, 0.05, 0.07, MAT.metalDark, 0, 0.5, -0.03));
    var blades = new THREE.Group();
    g.add(blades);
    var bladeMat = new THREE.MeshStandardMaterial({ color: 0xcfe0da, roughness: 0.45, metalness: 0.35, side: THREE.DoubleSide });
    for (var k = 0; k < 4; k++) {
      var a = k * Math.PI / 2;
      var b = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.11, 0.016), bladeMat);
      b.position.set(Math.cos(a) * 0.21, Math.sin(a) * 0.21, 0);
      b.rotation.z = a + 0.45;
      blades.add(b);
    }
    var hub = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.1, 12), MAT.metalDark);
    hub.rotation.x = Math.PI / 2;
    blades.add(hub);
    var motor = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.28, 12), MAT.metalDark);
    motor.rotation.x = Math.PI / 2; motor.position.set(0, 0, -0.2); motor.castShadow = true;
    g.add(motor);
    world.fanBlades = blades;
  }

  function buildGrowLights() {
    var barMat = new THREE.MeshStandardMaterial({ color: 0xcfd8d4, roughness: 0.4, metalness: 0.5, emissive: 0xffcf7a, emissiveIntensity: 0.06 });
    var glowMat = new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xffd58a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    world.barMat = barMat; world.glowMat = glowMat;
    [-2.7, 0, 2.7].forEach(function (x) {
      var bar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.045, 11.6), barMat);
      bar.position.set(x, 2.88, 0);
      scene.add(bar);
      [-5.3, 5.3].forEach(function (z) {
        var wire = pipeBetween(new THREE.Vector3(x, 2.9, z), new THREE.Vector3(x, 4.15, z * 0.82), 0.006, MAT.metalDark, 5);
        wire.castShadow = false;
        scene.add(wire);
      });
      var glow = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 12.2), glowMat);
      glow.rotation.x = -Math.PI / 2;
      glow.position.set(x, 2.8, 0);
      glow.renderOrder = 1;
      scene.add(glow);
    });
    var lb = new THREE.DirectionalLight(0xffd9a0, 0);
    lb.position.set(0, 6, 0.5);
    scene.add(lb); scene.add(lb.target);
    world.lightBoost = lb;
  }

  function buildCurtain() {
    var mat = new THREE.MeshStandardMaterial({ color: 0x1a2b26, roughness: 1, metalness: 0, transparent: true, opacity: 0.84, side: THREE.DoubleSide, depthWrite: false });
    var shade = new THREE.Mesh(archShellGeometry(4.62, 2.92, 2.4, -8.5, 8.5, 36, 1), mat);
    shade.renderOrder = 3;
    shade.visible = false;
    scene.add(shade);
    world.shade = shade;
  }

  function buildPumpAndPipes() {
    // 水泵（水箱左前方）
    var px = 2.3, pz = 7.0;
    scene.add(box(0.5, 0.07, 0.42, MAT.metalDark, px, 0.035, pz));
    scene.add(box(0.42, 0.36, 0.34, new THREE.MeshStandardMaterial({ color: 0x2e6f8c, roughness: 0.4, metalness: 0.35 }), px, 0.25, pz));
    var pumpHead = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.3, 14), MAT.tankFrame);
    pumpHead.rotation.z = Math.PI / 2; pumpHead.position.set(px, 0.42, pz); pumpHead.castShadow = true;
    scene.add(pumpHead);
    var pumpLedMat = new THREE.MeshStandardMaterial({ color: 0x0c211a, emissive: 0x35c9e8, emissiveIntensity: 0.15 });
    var led = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), pumpLedMat);
    led.position.set(px, 0.46, pz + 0.185);
    scene.add(led);
    world.pumpLedMat = pumpLedMat;

    // 滴灌管路（共用发光材质）
    var pipeMat = new THREE.MeshStandardMaterial({ color: 0x3a5a55, roughness: 0.5, metalness: 0.35, emissive: 0x22d6ff, emissiveIntensity: 0 });
    world.pipeMat = pipeMat;
    var addP = function (a, b, r) { scene.add(pipeBetween(a, b, r || 0.028, pipeMat, 7)); };
    // 水箱 → 水泵
    addP(new THREE.Vector3(2.78, 0.24, 6.9), new THREE.Vector3(2.52, 0.24, 6.95), 0.032);
    // 水泵 → 主管（到畦前端 z=6.55）
    addP(new THREE.Vector3(px, 0.46, 6.9), new THREE.Vector3(px, 0.44, 6.55), 0.03);
    addP(new THREE.Vector3(px, 0.44, 6.55), new THREE.Vector3(-2.7, 0.44, 6.55), 0.03);
    // 三条支管沿各畦中心延伸
    [-2.7, 0, 2.7].forEach(function (bx) {
      addP(new THREE.Vector3(bx, 0.44, 6.55), new THREE.Vector3(bx, 0.44, -6.05), 0.024);
    });

    // 水流脉冲
    world.flowPulses = [];
    var pulseMat = new THREE.MeshBasicMaterial({ color: 0x86ecff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    var pulseGeo = new THREE.SphereGeometry(0.05, 8, 6);
    [-2.7, 0, 2.7].forEach(function (bx) {
      var curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(2.9, 0.3, 6.85),
        new THREE.Vector3(2.42, 0.46, 6.95),
        new THREE.Vector3(2.3, 0.46, 6.62),
        new THREE.Vector3(bx, 0.47, 6.55),
        new THREE.Vector3(bx, 0.47, -5.9)
      ]);
      for (var k = 0; k < 2; k++) {
        var m = new THREE.Mesh(pulseGeo, pulseMat);
        m.visible = false;
        scene.add(m);
        world.flowPulses.push({ curve: curve, mesh: m, off: k * 0.5 + (bx + 2.7) * 0.04 });
      }
    });

    // 滴灌水滴粒子
    var dN = 130, dPos = new Float32Array(dN * 3), dSpd = [];
    for (var i = 0; i < dN; i++) {
      var bx = [-2.7, 0, 2.7][i % 3];
      dPos[i * 3] = bx + (Math.random() - 0.5) * 1.2;
      dPos[i * 3 + 1] = 0.6 + Math.random() * 0.7;
      dPos[i * 3 + 2] = -6 + Math.random() * 12;
      dSpd.push(Math.random() * 0.7);
    }
    var dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    var drops = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0x86ecff, size: 0.055, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    drops.visible = false;
    scene.add(drops);
    world.droplets = drops; world.dropSpeed = dSpd;
  }

  function buildCloudAndLinks() {
    var links = new THREE.Group();
    scene.add(links);
    world.linkGroup = links;

    // 云平台图标
    var cloudMat = new THREE.MeshStandardMaterial({ color: 0xdfeef5, roughness: 0.6, metalness: 0.05, emissive: 0x4aa7c4, emissiveIntensity: 0.4, transparent: true, opacity: 0.97 });
    var cloud = new THREE.Group();
    cloud.position.copy(CLOUD_ANCHOR).add(new THREE.Vector3(0, -0.85, 0));
    [[0, 0, 0, 0.72], [-0.72, 0.1, 0.04, 0.52], [0.72, 0.06, 0, 0.55], [0.3, 0.42, 0.02, 0.48], [-0.32, 0.36, 0.05, 0.5]].forEach(function (s) {
      var m = new THREE.Mesh(new THREE.SphereGeometry(s[3], 16, 12), cloudMat);
      m.position.set(s[0], s[1], s[2]);
      cloud.add(m);
    });
    scene.add(cloud);
    world.cloud = cloud;

    var ringMat = new THREE.MeshBasicMaterial({ color: 0x35c9e8, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    var ring = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.018, 6, 64), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, -0.28, 0);
    cloud.add(ring);
    world.cloudRing = ring;

    // 网关 → 云 链路
    var gwTop = new THREE.Vector3(-3.45, 2.2, 6.55);
    var cloudPt = CLOUD_ANCHOR.clone().add(new THREE.Vector3(0, -0.9, 0));
    var ctrl = gwTop.clone().add(cloudPt).multiplyScalar(0.5).add(new THREE.Vector3(0, 2.6, 0));
    var upCurve = new THREE.QuadraticBezierCurve3(gwTop, ctrl, cloudPt);
    var upPts = upCurve.getPoints(32);
    var upLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(upPts), new THREE.LineBasicMaterial({ color: 0x35c9e8, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    links.add(upLine);
    world.cloudLine = upLine;
    world.signalPulses = [];
    var upMat = new THREE.MeshBasicMaterial({ color: 0x9ff0ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    var pulseGeo = new THREE.SphereGeometry(0.06, 8, 6);
    [0, 0.5].forEach(function (off) {
      var m = new THREE.Mesh(pulseGeo, upMat);
      links.add(m);
      world.signalPulses.push({ curve: upCurve, mesh: m, off: off, speed: 0.26 });
    });

    // 节点 → 网关 链路
    var nodeLineMat = new THREE.LineBasicMaterial({ color: 0x3ce69c, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    var nodePulseMat = new THREE.MeshBasicMaterial({ color: 0x9dffd4, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    NODE_DEFS.forEach(function (def, idx) {
      if (def.kind === 'gateway') return;
      var a = anchorVec(def);
      var b = gwTop.clone();
      var mid = a.clone().add(b).multiplyScalar(0.5);
      mid.y += 0.9 + a.distanceTo(b) * 0.07;
      var curve = new THREE.QuadraticBezierCurve3(a, mid, b);
      var line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(28)), nodeLineMat);
      links.add(line);
      var m = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), nodePulseMat);
      links.add(m);
      world.signalPulses.push({ curve: curve, mesh: m, off: (idx * 0.13) % 1, speed: 0.2 });
    });
  }

  function anchorVec(def) {
    return new THREE.Vector3(def.pos[0], def.anchorH - 0.06, def.pos[2]);
  }

  function buildTrees() {
    [[-10.6, -8.4, 1.25, 0x1d6547], [-9.4, 4.2, 0.95, 0x247a56], [10.6, -9.6, 1.15, 0x1d6547], [8.2, -12.0, 0.9, 0x247a56]].forEach(function (t) {
      var x = t[0], z = t[1], s = t[2];
      scene.add(cyl(0.1 * s, 0.16 * s, 1.4 * s, 7, new THREE.MeshStandardMaterial({ color: 0x403326, roughness: 0.9 }), x, 0.7 * s, z));
      var leafMat = new THREE.MeshStandardMaterial({ color: t[3], roughness: 0.85, emissive: 0x082418, emissiveIntensity: 0.5 });
      [[1.65, 1.55, 1.3], [2.55, 1.25, 1.05], [3.3, 0.95, 0.8]].forEach(function (c) {
        var cone = new THREE.Mesh(new THREE.ConeGeometry(c[1] * s, c[2] * s * 1.5, 7), leafMat);
        cone.position.set(x, c[0] * s, z);
        cone.castShadow = true;
        scene.add(cone);
      });
    });
  }

  function buildMarkers() {
    world.markers = [];
    var ringGeo = new THREE.RingGeometry(0.34, 0.46, 36);
    var beamGeo = new THREE.CylinderGeometry(0.013, 0.013, 1, 6);
    NODE_DEFS.forEach(function (def, i) {
      var ringMat = new THREE.MeshBasicMaterial({ color: def.baseHex, transparent: true, opacity: 0.6, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      var ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(def.pos[0], def.ringY, def.pos[2]);
      ring.renderOrder = 4;
      scene.add(ring);

      var beamH = Math.max(0.12, def.anchorH - 0.08 - def.ringY);
      var beamMat = new THREE.MeshBasicMaterial({ color: def.baseHex, transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      var beam = new THREE.Mesh(beamGeo, beamMat);
      beam.scale.y = beamH;
      beam.position.set(def.pos[0], def.ringY + beamH / 2, def.pos[2]);
      beam.renderOrder = 4;
      scene.add(beam);

      world.markers.push({
        id: def.id, ring: ring, ringMat: ringMat, beamMat: beamMat, beam: beam,
        baseHex: def.baseHex, ringScale: def.ringScale || 1, phase: i * 0.9
      });

      // 拾取球
      var pickMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
      var pick = new THREE.Mesh(new THREE.SphereGeometry(def.kind === 'gateway' ? 0.95 : 0.62, 8, 6), pickMat);
      var fy = def.kind === 'gateway' ? 1.1 : (def.kind === 'soil' ? 0.5 : Math.min(def.anchorH * 0.8, 1.9));
      pick.position.set(def.pos[0], fy, def.pos[2]);
      pick.userData.nodeId = def.id;
      scene.add(pick);
      pickables.push(pick);
    });
  }

  // ---------------- 场景动态更新 ----------------
  function updateScene(dt, d, t) {
    var env = d.env;
    var day = clamp(env.solar * 1.15, 0, 1);
    if (Math.abs(day - world.lastDay) > 0.015) { world.lastDay = day; updateSky(day); }

    // 太阳 / 光照
    var ang = (d.hour - 6) / 12 * Math.PI;
    var sinA = Math.sin(ang);
    if (sinA > -0.02) world.sun.position.set(-16 * Math.cos(ang), 2.5 + 21 * Math.max(0.02, sinA), 7.5);
    else world.sun.position.set(9, 14, -9);
    world.sun.intensity = 0.2 + 1.05 * env.solar;
    world.sun.color.setHex(mixHex(0x8fb0ff, 0xfff0cf, day));
    world.hemi.intensity = 0.2 + 0.42 * day;
    world.sunSprite.position.copy(world.sun.position);
    world.sunSprite.material.opacity = 0.12 + 0.5 * Math.min(1, env.solar * 4);
    world.sunSprite.visible = sinA > -0.05;
    world.stars.material.opacity = 0.72 * (1 - day);

    // 风扇、风杯
    world.fanBlades.rotation.z += dt * (0.35 + 26 * d.act.fan);
    world.cups.rotation.y += dt * (1.2 + env.wind * 3.2);

    // 水体
    var lvl = clamp(d.nodes.wl.water / 100, 0.02, 1);
    world.water.scale.y = world.waterRange * lvl;
    world.water.position.y = world.waterBaseY + world.waterRange * lvl * 0.5;

    // 加热棒 + 气泡
    var heat = d.act.heat;
    world.heaterMat.emissiveIntensity = 0.1 + heat * (1.7 + 0.45 * Math.sin(t * 9));
    var bub = world.bubbles;
    if (heat > 0.25) {
      bub.visible = true;
      var bp = bub.geometry.attributes.position;
      var topY = world.waterBaseY + world.waterRange * lvl;
      for (var i = 0; i < bp.count; i++) {
        var y = bp.getY(i) + world.bubbleSpeed[i] * dt * (0.5 + heat);
        if (y > topY) y = 0.12 + Math.random() * 0.1;
        bp.setY(i, y);
      }
      bp.needsUpdate = true;
    } else bub.visible = false;

    // 补光灯
    var lp = clamp(d.act.light / 100, 0, 1);
    world.barMat.emissiveIntensity = 0.06 + lp * 3.0;
    world.glowMat.opacity = lp * 0.2;
    world.lightBoost.intensity = lp * 0.5;

    // 遮阳帘
    var cp = clamp(d.act.curtain / 100, 0, 1);
    world.shade.visible = cp > 0.015;
    if (cp > 0.015) {
      world.shade.scale.z = Math.max(0.002, cp);
      world.shade.position.z = 8.5 * (1 - cp);
    }

    // 水泵 / 管路 / 水滴
    var pump = d.act.pump;
    world.pipeMat.emissiveIntensity = pump * (1.0 + 0.6 * Math.sin(t * 7));
    world.pumpLedMat.emissiveIntensity = pump > 0.4 ? (1.4 + 0.9 * Math.sin(t * 8)) : 0.15;
    world.flowPulses.forEach(function (fp) {
      fp.mesh.visible = pump > 0.25;
      if (fp.mesh.visible) {
        var pos = fp.curve.getPoint(((t * 0.4 + fp.off) % 1 + 1) % 1);
        fp.mesh.position.copy(pos);
      }
    });
    var drops = world.droplets;
    if (pump > 0.35) {
      drops.visible = true;
      var dp = drops.geometry.attributes.position;
      for (var j = 0; j < dp.count; j++) {
        var yy = dp.getY(j) - dt * (1.0 + world.dropSpeed[j]);
        if (yy < 0.42) yy = 0.72 + Math.random() * 0.55;
        dp.setY(j, yy);
      }
      dp.needsUpdate = true;
    } else drops.visible = false;

    // 土壤干湿颜色
    var soils = [d.nodes.sm1.soil, d.nodes.sm2.soil, d.nodes.sm3.soil];
    for (var b = 0; b < 3; b++) {
      var wet = clamp((soils[b] - 42) / 26, 0, 1);
      world.beds[b].mat.color.setHex(mixHex(0x7c5a3c, 0x34241a, wet));
    }

    // 节点标记
    world.markers.forEach(function (m) {
      var st = d.byNode[m.id] || 'ok';
      var col = st === 'alarm' ? 0xff5c73 : (st === 'warn' ? 0xf5b942 : m.baseHex);
      var sel = selectedId === m.id;
      if (sel) col = 0x35c9e8;
      m.ringMat.color.setHex(col);
      m.beamMat.color.setHex(col);
      var pulse = Math.sin(t * 2.6 + m.phase);
      m.ringMat.opacity = sel ? 0.95 : 0.48 + 0.22 * pulse;
      var sc = m.ringScale * (1 + (sel ? 0.16 : 0.07) * pulse);
      m.ring.scale.set(sc, sc, 1);
      m.beamMat.opacity = sel ? 0.42 : 0.18 + 0.12 * Math.sin(t * 2.2 + m.phase);
    });

    // 网关指示灯
    world.gwLeds.forEach(function (mat, i) {
      mat.emissiveIntensity = 0.35 + 0.85 * (0.5 + 0.5 * Math.sin(t * 4.5 + i * 1.9));
    });
    world.screenMat.emissiveIntensity = 0.65 + 0.3 * Math.sin(t * 2.1);

    // 云端
    world.cloudRing.rotation.z += dt * 0.45;
    world.cloud.position.y = CLOUD_ANCHOR.y - 0.85 + Math.sin(t * 0.9) * 0.12;
    world.signalPulses.forEach(function (sp) {
      var vis = d.gwOnline;
      sp.mesh.visible = vis;
      if (vis) sp.mesh.position.copy(sp.curve.getPoint(((t * sp.speed + sp.off) % 1 + 1) % 1));
    });
    world.cloudLine.material.opacity = d.gwOnline ? 0.42 : 0.12;
  }

  // ============================================================
  //  HUD（DOM）
  // ============================================================
  var hud = { items: {}, labels: {}, acts: {} };
  var ACT_KEYS = ['pump', 'fan', 'heat', 'light', 'curtain'];
  var ACT_LABEL = { pump: '水泵', fan: '风扇', heat: '加热棒', light: '补光灯', curtain: '遮阳帘' };

  function labelValue(id, d) {
    var n = d.nodes;
    switch (id) {
      case 'GW-01': return d.realFresh ? '实机在线' : (sim.mode === 'real' ? '等待实机…' : '8 节点 · 在线');
      case 'TH-01': return fmt1(n.th.temp) + '℃ · ' + Math.round(n.th.humi) + '%';
      case 'LX-01': return fmtLux(n.lx.lux) + ' lx';
      case 'AQ-01': return 'CO₂ ' + Math.round(n.aq.co2) + ' · AQI ' + Math.round(n.aq.aqi);
      case 'SM-01': return Math.round(n.sm1.soil) + '%';
      case 'SM-02': return Math.round(n.sm2.soil) + '%';
      case 'SM-03': return Math.round(n.sm3.soil) + '%';
      case 'WL-01': return Math.round(n.wl.water) + '% · ' + fmt1(n.wl.temp) + '℃';
      case 'WX-01': return fmt1(n.wx.temp) + '℃ · 风 ' + fmt1(n.wx.wind);
    }
    return '--';
  }

  function nodeValue(id, d) {
    var n = d.nodes, txt = (d.alarmText && d.alarmText[id]) ? d.alarmText[id].join(' / ') : '';
    switch (id) {
      case 'GW-01':
        return {
          val: d.gwOnline ? (d.realFresh ? '实机在线' : '在线') : '等待实机',
          state: d.gwOnline ? '8 节点汇聚' : '未收到实机状态'
        };
      case 'TH-01': return { val: fmt1(n.th.temp) + '℃ / ' + Math.round(n.th.humi) + '%', state: txt || '正常' };
      case 'LX-01': return { val: fmtLux(n.lx.lux) + ' lx', state: txt || '正常' };
      case 'AQ-01': return { val: Math.round(n.aq.co2) + 'ppm / ' + Math.round(n.aq.aqi), state: txt || '正常' };
      case 'SM-01': return { val: Math.round(n.sm1.soil) + '% / ' + fmt1(n.sm1.temp) + '℃', state: txt || '正常' };
      case 'SM-02': return { val: Math.round(n.sm2.soil) + '% / ' + fmt1(n.sm2.temp) + '℃', state: txt || '正常' };
      case 'SM-03': return { val: Math.round(n.sm3.soil) + '% / ' + fmt1(n.sm3.temp) + '℃', state: txt || '正常' };
      case 'WL-01': return { val: Math.round(n.wl.water) + '% / ' + fmt1(n.wl.temp) + '℃', state: txt || '正常' };
      case 'WX-01': return { val: fmt1(n.wx.temp) + '℃ / ' + fmt1(n.wx.wind) + 'm/s', state: '参考站' };
    }
    return { val: '--', state: '' };
  }

  function actValue(key, d) {
    var a = d.act;
    switch (key) {
      case 'pump': return { on: a.pump > 0.5, pct: Math.round(clamp(a.pump, 0, 1) * 100), text: a.pump > 0.5 ? '运行中' : '已停止' };
      case 'fan': return { on: a.fan > 0.5, pct: Math.round(clamp(a.fan, 0, 1) * 100), text: a.fan > 0.5 ? '运行中' : '已停止' };
      case 'heat': return { on: a.heat > 0.5, pct: Math.round(clamp(a.heat, 0, 1) * 100), text: a.heat > 0.5 ? '加热中' : '已停止' };
      case 'light': return { on: a.light > 2, pct: Math.round(clamp(a.light, 0, 100)), text: a.light > 2 ? '亮度 ' + Math.round(a.light) + '%' : '已关闭' };
      case 'curtain': return { on: a.curtain > 0.5, pct: Math.round(clamp(a.curtain, 0, 100)), text: a.curtain > 0.5 ? '展开 ' + Math.round(a.curtain) + '%' : '收起' };
    }
    return { on: false, pct: 0, text: '--' };
  }

  function detailVals(id, d) {
    var n = d.nodes, out = [];
    function v(k, val, s) { out.push({ k: k, v: val, s: s || '' }); }
    switch (id) {
      case 'GW-01':
        v('节点', '8 / 8 在线');
        v('固件', 'GH-2026.12.28');
        v('接入', d.realFresh ? '实机 MQTT' : '仿真数据', d.realFresh ? '' : '');
        v('控制模式', '自动');
        break;
      case 'TH-01':
        v('空气温度', fmt1(n.th.temp) + '℃', n.th.temp > P.TEMP_HI || n.th.temp < P.TEMP_LO ? 'bad' : '');
        v('空气湿度', Math.round(n.th.humi) + '%RH', n.th.humi > P.HUMI_HI || n.th.humi < P.HUMI_LO ? 'warn' : '');
        break;
      case 'LX-01':
        v('棚内光照', fmtLux(n.lx.lux) + ' lx', n.lx.lux < P.LIGHT_LO || n.lx.lux > P.LIGHT_HI ? 'warn' : '');
        v('棚外光照', fmtLux(n.wx.lux) + ' lx');
        break;
      case 'AQ-01':
        v('CO₂', Math.round(n.aq.co2) + ' ppm', n.aq.co2 > 1500 ? 'warn' : '');
        v('AQI', String(Math.round(n.aq.aqi)), n.aq.aqi > 100 ? 'warn' : '');
        v('TVOC', fmt1(n.aq.tvoc) + ' mg/m³', n.aq.tvoc > 0.6 ? 'warn' : '');
        v('甲醛', (Math.round(n.aq.hcho * 100) / 100).toFixed(2) + ' mg/m³');
        break;
      case 'SM-01': case 'SM-02': case 'SM-03':
        var key = id === 'SM-01' ? 'sm1' : (id === 'SM-02' ? 'sm2' : 'sm3');
        var b = n[key];
        v('土壤湿度', Math.round(b.soil) + '%', b.soil < P.SOIL_LO ? 'bad' : (b.soil > P.SOIL_HI ? 'warn' : ''));
        v('土壤温度', fmt1(b.temp) + '℃');
        v('埋设深度', '20 cm');
        break;
      case 'WL-01':
        v('水箱水位', Math.round(n.wl.water) + '%', n.wl.water < P.WATER_LO ? 'bad' : (n.wl.water > P.WATER_HI ? 'warn' : ''));
        v('水体温度', fmt1(n.wl.temp) + '℃', n.wl.temp > P.HEAT_HI ? 'warn' : '');
        v('加热棒', d.act.heat > 0.5 ? '加热中' : '停止');
        break;
      case 'WX-01':
        v('室外温度', fmt1(n.wx.temp) + '℃');
        v('室外湿度', Math.round(n.wx.humi) + '%RH');
        v('室外光照', fmtLux(n.wx.lux) + ' lx');
        v('风速', fmt1(n.wx.wind) + ' m/s');
        break;
    }
    return out;
  }

  function initHud() {
    // 节点列表
    var listEl = byId('node-list');
    NODE_DEFS.forEach(function (def) {
      var el = document.createElement('div');
      el.className = 'node-item';
      el.dataset.id = def.id;
      el.innerHTML = '<i class="ndot"></i>' +
        '<div class="ni-main"><div class="ni-top"><span class="ni-id">' + def.id + '</span><span class="ni-name">' + def.name + '</span><span class="ni-flag">实时</span></div>' +
        '<div class="ni-meta">' + def.place + '</div></div>' +
        '<div class="ni-right"><div class="ni-val">--</div><div class="ni-state">正常</div></div>';
      listEl.appendChild(el);
      hud.items[def.id] = { el: el, valEl: el.querySelector('.ni-val'), stateEl: el.querySelector('.ni-state') };
      el.addEventListener('click', function () { selectNode(def.id, true); });
    });
    setText(byId('node-count'), (NODE_DEFS.length - 1) + ' 节点 + 网关');

    // 3D 标签
    NODE_DEFS.forEach(function (def) {
      var el = document.createElement('div');
      el.className = 'node-label ok';
      el.dataset.id = def.id;
      el.innerHTML = '<div class="nl-box"><div class="nl-top"><i class="nl-dot"></i><span class="nl-id">' + def.id + '</span><span class="nl-flag">实时</span></div>' +
        '<div class="nl-val">--</div></div><div class="nl-stem"></div>';
      labelLayer.appendChild(el);
      var anchor = new THREE.Vector3(def.pos[0], def.anchorH, def.pos[2]);
      labelDefs.push({ id: def.id, el: el, valEl: el.querySelector('.nl-val'), anchor: anchor, shown: null, up: def.labelUp || 0 });
      hud.labels[def.id] = { el: el, valEl: el.querySelector('.nl-val') };
      el.addEventListener('click', function () { selectNode(def.id, true); });
    });
    // 云平台标签
    var cloudEl = document.createElement('div');
    cloudEl.className = 'node-label cloud';
    cloudEl.innerHTML = '<div class="nl-box"><div class="nl-top"><i class="nl-dot"></i><span class="nl-id">EMQX 云</span></div>' +
      '<div class="nl-val">在线</div></div><div class="nl-stem"></div>';
    labelLayer.appendChild(cloudEl);
    labelDefs.push({ id: 'CLOUD', el: cloudEl, valEl: cloudEl.querySelector('.nl-val'), anchor: CLOUD_ANCHOR.clone(), shown: null });
    hud.cloudLabel = cloudEl; hud.cloudVal = cloudEl.querySelector('.nl-val');

    // 预设按钮
    var gridEl = byId('preset-grid');
    var autoBtn = document.createElement('button');
    autoBtn.className = 'preset wide';
    autoBtn.dataset.preset = 'auto';
    autoBtn.innerHTML = '<span class="preset-name">▶ 自动演示 · 6 场景循环</span><span class="preset-sub">每段 10~17 秒</span>';
    gridEl.appendChild(autoBtn);
    Object.keys(SCENES).forEach(function (id) {
      var sc = SCENES[id];
      var b = document.createElement('button');
      b.className = 'preset';
      b.dataset.preset = id;
      b.innerHTML = '<span class="preset-name">' + sc.name + '</span><span class="preset-sub">' + sc.time + ' · ' + sc.dur + 's</span>';
      gridEl.appendChild(b);
    });
    gridEl.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.preset') : null;
      if (!btn) return;
      var id = btn.dataset.preset;
      if (id === 'auto') { sim.autoIdx = 0; applyScene(AUTO_ORDER[0], true); resetCamera(false); }
      else applyScene(id, false);
      updatePresetUI();
    });

    // 执行器行
    var actEl = byId('act-list');
    var actColor = { pump: '#35c9e8', fan: '#3ce69c', heat: '#ff7b5c', light: '#f5c542', curtain: '#a78bfa' };
    ACT_KEYS.forEach(function (k) {
      var row = document.createElement('div');
      row.className = 'act-row';
      row.style.setProperty('--c', actColor[k]);
      row.innerHTML = '<span class="act-name"><i></i>' + ACT_LABEL[k] + '</span><div class="act-bar"><i></i></div><span class="act-state">--</span>';
      actEl.appendChild(row);
      hud.acts[k] = { el: row, bar: row.querySelector('.act-bar i'), stateEl: row.querySelector('.act-state') };
    });

    // 其它引用
    hud.clockHm = byId('clock-hm');
    hud.clockS = byId('clock-s');
    hud.weather = byId('clock-weather');
    hud.sceneName = byId('scene-name');
    hud.sceneTime = byId('scene-time');
    hud.sceneDesc = byId('scene-desc');
    hud.sceneBar = byId('scene-bar');
    hud.sceneTag = byId('scene-tag');
    hud.playBtn = byId('btn-play');
    hud.actMode = byId('act-mode');
    hud.alarmCount = byId('alarm-count');
    hud.actMode = byId('act-mode');
    hud.detail = byId('node-detail');
    hud.detailId = byId('detail-id');
    hud.detailName = byId('detail-name');
    hud.detailPlace = byId('detail-place');
    hud.detailRole = byId('detail-role');
    hud.detailPath = byId('detail-path');
    hud.detailVals = byId('detail-vals');
    hud.events = byId('event-list');
    hud.realBanner = byId('real-banner');
    hud.presetBtns = Array.prototype.slice.call(gridEl.querySelectorAll('.preset'));
  }

  function renderEvents() {
    sim.eventsDirty = false;
    var tags = { alarm: '告警', ok: '恢复', act: '动作', scene: '场景', sys: '系统' };
    var list = sim.events.slice(0, 6);
    if (!list.length) { hud.events.innerHTML = '<div class="ev-item"><span class="ev-text">暂无事件</span></div>'; return; }
    hud.events.innerHTML = list.map(function (ev) {
      return '<div class="ev-item"><span class="ev-time">' + ev.clock + '</span><span class="ev-tag ' + ev.type + '">' + (tags[ev.type] || ev.type) + '</span><span class="ev-text">' + esc(ev.text) + '</span></div>';
    }).join('');
  }

  function updatePresetUI() {
    if (!hud.presetBtns) return;
    hud.presetBtns.forEach(function (b) { b.classList.toggle('on', b.dataset.preset === sim.preset); });
  }

  function renderDetail(d) {
    var def = NODE_MAP[selectedId];
    if (!def) { hud.detail.hidden = true; return; }
    hud.detail.hidden = false;
    setText(hud.detailId, def.id);
    setText(hud.detailName, def.name);
    setText(hud.detailPlace, def.place);
    setText(hud.detailRole, def.role);
    setText(hud.detailPath, def.path);
    var vals = detailVals(def.id, d);
    hud.detailVals.innerHTML = vals.map(function (v) {
      return '<span class="detail-val ' + (v.s || '') + '">' + v.k + '<b>' + v.v + '</b></span>';
    }).join('');
  }

  function updateBanner() {
    var el = hud.realBanner;
    if (sim.mode !== 'real') { if (!el.hidden) el.hidden = true; return; }
    el.hidden = false;
    if (realFresh()) {
      el.className = 's3-banner ok';
      el.textContent = '实机在线 · 主控数据实时同步（GW-01 / TH-01 / LX-01 / AQ-01 / SM-02 / WL-01 为实机数据，其余节点为仿真推算）';
    } else if (real.connected) {
      el.className = 's3-banner';
      el.textContent = '实机接入：MQTT 已连接，等待主控上报状态…（当前仍显示仿真数据）';
    } else {
      el.className = 's3-banner warn';
      el.textContent = '实机接入：' + (real.error || '正在连接 EMQX…') + '（当前仍显示仿真数据）';
    }
  }

  function updateHud(d) {
    setText(hud.clockHm, clockHM());
    setText(hud.clockS, '第 ' + sim.day + ' 天');
    setText(hud.weather, '棚外 ' + fmt1(d.nodes.wx.temp) + '℃ · ' + fmtLux(d.nodes.wx.lux) + ' lx · 风 ' + fmt1(d.nodes.wx.wind) + ' m/s');

    NODE_DEFS.forEach(function (def) {
      var id = def.id, st = d.byNode[id] || 'ok', isReal = !!d.realNodes[id];
      var it = hud.items[id], nv = nodeValue(id, d);
      it.el.className = 'node-item ' + (st !== 'ok' ? st : '') + (selectedId === id ? ' sel' : '') + (isReal ? ' real' : '');
      setText(it.valEl, nv.val);
      setText(it.stateEl, nv.state);
      var lb = hud.labels[id];
      lb.el.className = 'node-label ' + st + (selectedId === id ? ' sel' : '') + (isReal ? ' real' : '');
      setText(lb.valEl, labelValue(id, d));
    });

    // 云平台标签
    var cTxt, cCls = 'node-label cloud';
    if (sim.mode === 'real') {
      if (realFresh()) cTxt = 'EMQX 云 · 实机同步';
      else if (real.connected) { cTxt = 'EMQX 云 · 等待上报'; cCls += ' warn'; }
      else { cTxt = 'EMQX 云 · 连接中'; cCls += ' warn'; }
    } else cTxt = 'EMQX 云 · 在线';
    hud.cloudLabel.className = cCls;
    setText(hud.cloudVal, cTxt);

    ACT_KEYS.forEach(function (k) {
      var av = actValue(k, d), row = hud.acts[k];
      row.el.className = 'act-row' + (av.on ? ' on' : '');
      row.bar.style.width = av.pct + '%';
      setText(row.stateEl, av.text);
    });

    var sc = SCENES[sim.sceneId];
    setText(hud.sceneName, sc.name);
    setText(hud.sceneTime, '起始 ' + sc.time);
    setText(hud.sceneDesc, sc.desc);
    setText(hud.sceneTag, sim.preset === 'auto' ? ('自动演示 ' + (sim.autoIdx + 1) + '/' + AUTO_ORDER.length) : '手动场景');
    var frac = (sim.preset === 'auto' && sim.mode === 'sim') ? clamp(sim.autoT / (sc.dur || 10), 0, 1) : 0;
    hud.sceneBar.style.width = (frac * 100).toFixed(1) + '%';
    setText(hud.playBtn, sim.paused ? '继续' : '暂停');
    setText(hud.actMode, d.realFresh ? '实机回传' : '自动控制');

    var nAlarm = d.alarms.length;
    var hasMajor = d.alarms.some(function (a) { return a.level !== 'minor'; });
    hud.alarmCount.className = 'p-tag' + (nAlarm ? (hasMajor ? ' alarm' : ' warn') : '');
    setText(hud.alarmCount, nAlarm + ' 条告警');

    if (selectedId) renderDetail(d);
    updateBanner();
    updatePresetUI();
    if (sim.eventsDirty) renderEvents();
  }

  function syncHudNow() {
    var d = composeDisplay();
    lastDisp = d;
    hudForce = true;
    updateHud(d);
    renderEvents();
  }

  // ---------------- 交互 ----------------
  function selectNode(id, focus) {
    if (!NODE_MAP[id]) return;
    selectedId = id;
    hudForce = true;
    if (lastDisp) updateHud(lastDisp);
    if (focus) focusNode(id);
  }

  function focusNode(id) {
    var def = NODE_MAP[id];
    if (!def) return;
    var target = new THREE.Vector3(def.focus[0], def.focus[1], def.focus[2]);
    var curDir = new THREE.Vector3().subVectors(camera.position, controls.target).normalize();
    var want = new THREE.Vector3(0.85, 0.55, 1.5).normalize();
    var dir = curDir.clone().lerp(want, 0.6).normalize();
    var dist = def.dist || 5.5;
    camAnim = {
      t: 0, dur: 0.9,
      p0: camera.position.clone(),
      p1: target.clone().add(dir.multiplyScalar(dist)),
      g0: controls.target.clone(),
      g1: target
    };
  }

  function resetCamera(immediate) {
    var p = new THREE.Vector3(8.8, 10.2, 21.0);
    var g = new THREE.Vector3(-0.5, 1.35, 0.4);
    selectedId = null;
    hudForce = true;
    if (immediate) {
      camera.position.copy(p); controls.target.copy(g); controls.update(); camAnim = null;
    } else {
      camAnim = { t: 0, dur: 0.9, p0: camera.position.clone(), p1: p, g0: controls.target.clone(), g1: g };
    }
  }

  function setMode(mode, silent) {
    sim.mode = mode;
    Array.prototype.forEach.call(document.querySelectorAll('#mode-seg button'), function (b) {
      b.classList.toggle('on', b.dataset.mode === mode);
    });
    if (mode === 'real') ensureMqtt();
    sim.suppressAct = true;
    sim.prevAlarms = {};
    updateBanner();
    if (!silent) pushEvent('sys', mode === 'real' ? '切换数据源：接入实机（MQTT 只读同步主控状态）' : '切换数据源：仿真演示');
    if (lastDisp) updateHud(lastDisp);
    sim.eventsDirty = true;
  }

  function togglePlay() {
    sim.paused = !sim.paused;
    setText(hud.playBtn, sim.paused ? '继续' : '暂停');
  }

  function toggleFull() {
    var el = document.documentElement;
    if (!document.fullscreenElement) {
      if (el.requestFullscreen) el.requestFullscreen();
    } else if (document.exitFullscreen) document.exitFullscreen();
  }

  var downX = 0, downY = 0, downT = 0;
  function bindCanvasPick() {
    var el = renderer.domElement;
    el.addEventListener('pointerdown', function (e) { downX = e.clientX; downY = e.clientY; downT = Date.now(); });
    el.addEventListener('pointerup', function (e) {
      if (Math.abs(e.clientX - downX) > 6 || Math.abs(e.clientY - downY) > 6 || Date.now() - downT > 450) return;
      var rect = el.getBoundingClientRect();
      _mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      _ray.setFromCamera(_mouse, camera);
      var hits = _ray.intersectObjects(pickables, false);
      if (hits.length) selectNode(hits[0].object.userData.nodeId, true);
      else { selectedId = null; hudForce = true; }
    });
  }

  function bindHud() {
    var modeSeg = byId('mode-seg');
    modeSeg.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button') : null;
      if (!b) return;
      setMode(b.dataset.mode, false);
    });
    var speedSeg = byId('speed-seg');
    speedSeg.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button') : null;
      if (!b) return;
      sim.speed = Number(b.dataset.speed) || 1;
      Array.prototype.forEach.call(speedSeg.querySelectorAll('button'), function (x) { x.classList.toggle('on', x === b); });
    });
    byId('btn-play').addEventListener('click', togglePlay);
    byId('btn-reset').addEventListener('click', function () { resetCamera(false); });
    byId('btn-full').addEventListener('click', toggleFull);
    var btnLabels = byId('btn-labels');
    btnLabels.addEventListener('click', function () {
      labelsOn = !labelsOn;
      labelLayer.style.display = labelsOn ? '' : 'none';
      btnLabels.classList.toggle('on', labelsOn);
    });
    var btnLinks = byId('btn-links');
    btnLinks.addEventListener('click', function () {
      linksOn = !linksOn;
      world.linkGroup.visible = linksOn;
      btnLinks.classList.toggle('on', linksOn);
    });
    var btnPanels = byId('btn-panels');
    btnPanels.classList.add('on');
    btnPanels.addEventListener('click', function () {
      var hidden = document.body.classList.toggle('no-panels');
      btnPanels.classList.toggle('on', !hidden);
    });
    document.addEventListener('keydown', function (e) {
      if (e.code === 'Space' && !/INPUT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName)) {
        e.preventDefault(); togglePlay();
      }
    });
  }

  // ---------------- 主循环 ----------------
  var lastNow = 0, hudT = 0;

  function stepSim(dt) {
    computeEnv();
    var fresh = realFresh();
    if (sim.paused) return;
    // 自动演示脚本推进
    if (sim.preset === 'auto' && sim.mode === 'sim') {
      sim.autoT += dt;
      var dur = SCENES[sim.sceneId].dur || 10;
      if (sim.autoT >= dur) {
        sim.autoIdx = (sim.autoIdx + 1) % AUTO_ORDER.length;
        applyScene(AUTO_ORDER[sim.autoIdx], true);
        return;
      }
    }
    var dtSim = dt * 60 * sim.speed;
    if (!fresh) {
      sim.hour += dtSim / 3600;
      if (sim.hour >= 24) { sim.hour -= 24; sim.day++; }
      computeEnv();
      dynamics(dtSim);
      autoControl();
      applyAct(dtSim);
    }
  }

  function updateLabels() {
    if (!labelsOn) return;
    var w = global.innerWidth, h = global.innerHeight;
    for (var i = 0; i < labelDefs.length; i++) {
      var L = labelDefs[i];
      _v.copy(L.anchor).project(camera);
      if (_v.z > 1 || _v.x < -1.15 || _v.x > 1.15 || _v.y < -1.12 || _v.y > 1.15) {
        if (L.shown !== false) { L.el.style.display = 'none'; L.shown = false; }
        continue;
      }
      if (L.shown === false) { L.el.style.display = ''; L.shown = true; }
      var sx = (_v.x * 0.5 + 0.5) * w;
      var sy = (-_v.y * 0.5 + 0.5) * h - (L.up || 0);
      L.el.style.transform = 'translate(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px) translate(-50%, -100%)';
    }
  }

  function frame(now) {
    global.requestAnimationFrame(frame);
    var dt = lastNow ? Math.min(0.05, (now - lastNow) / 1000) : 0.016;
    lastNow = now;
    var t = now / 1000;

    stepSim(dt);
    var d = buildDisplay();
    lastDisp = d;

    updateScene(dt, d, t);

    if (camAnim) {
      camAnim.t += dt;
      var k = Math.min(1, camAnim.t / camAnim.dur);
      var e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      camera.position.lerpVectors(camAnim.p0, camAnim.p1, e);
      controls.target.lerpVectors(camAnim.g0, camAnim.g1, e);
      if (k >= 1) camAnim = null;
    }
    controls.update();

    hudT += dt;
    if (hudT >= 0.2 || hudForce) {
      hudT = 0; hudForce = false;
      updateHud(d);
    }

    renderer.render(scene, camera);
    updateLabels();
  }

  // ---------------- 启动 ----------------
  function initSim() {
    computeEnv();
    sim.events = [];
    sim.eventsDirty = true;
    sim.prevAlarms = {};
    sim.prevAct = null;
    sim.suppressAct = true;
    sim.preset = 'auto';
    sim.autoIdx = 0;
    sim.sceneId = AUTO_ORDER[0];
    sim.autoT = 0;
  }

  function readQuery() {
    var q = {};
    try {
      var s = String(global.location.search || '').replace(/^\?/, '');
      if (s) s.split('&').forEach(function (kv) {
        var i = kv.indexOf('=');
        if (i > 0) q[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1));
      });
    } catch (e) { /* ignore */ }
    return q;
  }

  function syncSpeedUI() {
    Array.prototype.forEach.call(document.querySelectorAll('#speed-seg button'), function (b) {
      b.classList.toggle('on', Number(b.dataset.speed) === sim.speed);
    });
  }

  function init() {
    if (!global.THREE) { showFallback('Three.js 未加载：请确认 assets/vendor/three.min.js 存在'); return; }
    if (!init3d()) return;
    initSim();
    initHud();
    bindHud();
    applyScene(AUTO_ORDER[0], true);
    resetCamera(true);

    // 支持 URL 参数直接进入某个演示场景：?scene=noon&warp=6&speed=4&panels=0&mode=real
    var q = readQuery();
    if (q.speed && /^[0-9]+$/.test(q.speed)) { sim.speed = Number(q.speed) || 1; syncSpeedUI(); }
    if (q.scene && SCENES[q.scene]) applyScene(q.scene, false);
    else if (q.scene === 'auto') { sim.autoIdx = 0; applyScene(AUTO_ORDER[0], true); }
    if (q.panels === '0') { document.body.classList.add('no-panels'); byId('btn-panels').classList.remove('on'); }
    if (q.labels === '0') { labelsOn = false; labelLayer.style.display = 'none'; byId('btn-labels').classList.remove('on'); }
    if (q.links === '0') { linksOn = false; world.linkGroup.visible = false; byId('btn-links').classList.remove('on'); }
    if (q.mode === 'real') setMode('real', true);
    var warp = Math.max(0, Math.min(120, Number(q.warp) || 0));
    if (warp > 0) {
      var step = 1 / 30;
      for (var wi = 0; wi < warp * 30; wi++) {
        stepSim(step);
        var dd = buildDisplay();
        lastDisp = dd;
        updateScene(step, dd, wi * step);
      }
    }
    if (q.node && NODE_MAP[q.node]) selectNode(q.node, true);

    global.__scene3d = { sim: sim, applyScene: applyScene, setMode: setMode, real: real, camera: camera, controls: controls, scene: scene, world: world, renderer: renderer };
    global.requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

})(window);
